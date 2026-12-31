import type { Listener } from './engineSound';
import type { SfxDef } from './sfxBank';

/** Burst tyres (#47), all worked out here: the bang of one going, and a car rolling on its bare rims */

const RATE = 24000;
const LOOP_SEC = 2;
/** The loop is made for this road speed (m/s) and played faster or slower */
const LOOP_SPEED = 10;
/** Heard from this close (m) */
const REACH = 60;

function random(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
}

/** Air bursting out, then the casing slapping round */
function burst(ctx: BaseAudioContext, out: AudioNode, t0: number): void {
  const n = Math.floor(RATE * 0.7), buffer = ctx.createBuffer(1, n, RATE), data = buffer.getChannelData(0), hiss = random(77);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, w = hiss();
    low += (w - low) * 0.12;
    const bang = (w * 0.55 + low * 2.4) * Math.exp(-t * 34) * Math.min(1, t * 1800);
    const air = (w - low) * 0.2 * Math.exp(-t * 9);
    let slap = 0;
    for (const at of [0.13, 0.225, 0.33, 0.45]) if (t > at) slap += low * 2.2 * Math.exp(-(t - at) * 60) * (1 - at);
    data[i] = Math.tanh((bang + air + slap) * 1.7) * 0.5;
  }
  const source = ctx.createBufferSource(), thump = ctx.createOscillator(), body = ctx.createGain();
  source.buffer = buffer;
  source.connect(out);
  source.start(t0);
  thump.frequency.setValueAtTime(130, t0);
  thump.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
  body.gain.setValueAtTime(0.35, t0);
  body.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
  thump.connect(body).connect(out);
  thump.start(t0);
  thump.stop(t0 + 0.24);
}

/** Steel scraping on asphalt with the torn rubber flapping round: a loop that joins up with itself */
function rimLoop(): Float32Array<ArrayBuffer> {
  const n = RATE * LOOP_SEC, out = new Float32Array(n), grit = random(4242);
  const rings = [[610, 0.996], [1370, 0.994], [2230, 0.99], [3640, 0.985]].map(([hz, keep]) => ({ a: 2 * keep * Math.cos((2 * Math.PI * hz) / RATE), b: keep * keep, y1: 0, y2: 0 }));
  let low = 0;
  const turns = 10; // turns of the wheel in the loop
  for (let pass = 0; pass < 2; pass++) // the first lap only gets the ringing going, so the ends meet
    for (let i = 0; i < n; i++) {
      const turn = ((i / n) * turns) % 1;
      const w = grit();
      low += (w - low) * 0.07;
      const bite = 0.45 + 0.35 * Math.sin(turn * 2 * Math.PI) + (Math.abs(w) > 0.985 ? 5 : 0);
      let ring = 0;
      for (const r of rings) {
        const y = w * bite * 0.02 + r.a * r.y1 - r.b * r.y2;
        r.y2 = r.y1;
        r.y1 = y;
        ring += y;
      }
      const flap = [0.08, 0.55].reduce((sum, at) => sum + (turn > at ? Math.exp(-(turn - at) * 26) : 0), 0);
      out[i] = Math.tanh(ring * 0.3 + (w - low) * bite * 0.09 + low * (0.5 + flap * 3.2)) * 0.8;
    }
  return out;
}

export interface RollingOnRims {
  id: string;
  pos: { x: number; y: number; z: number };
  speed: number;
  /** how many of its tyres are gone */
  flats: number;
}

/** The nearest car on its rims */
export class RimAudio {
  private playing?: { source: AudioBufferSourceNode; volume: GainNode; pan: StereoPannerNode };
  private buffer?: AudioBuffer;
  constructor(private ctx: BaseAudioContext, private out: AudioNode) {}

  update(cars: readonly RollingOnRims[], ear: Listener, time = this.ctx.currentTime): void {
    const far = (c: RollingOnRims) => Math.hypot(c.pos.x - ear.position.x, c.pos.y - ear.position.y, c.pos.z - ear.position.z);
    const [car] = cars.filter((c) => c.flats && Math.abs(c.speed) > 0.5 && far(c) < REACH).sort((a, b) => far(a) - far(b));
    if (!car) return this.stop(time);
    this.playing ??= this.start(time);
    const { source, volume, pan } = this.playing;
    const speed = Math.abs(car.speed), away = far(car);
    source.playbackRate.setTargetAtTime(Math.max(0.35, Math.min(1.5, speed / LOOP_SPEED)), time, 0.08);
    volume.gain.setTargetAtTime(Math.min(1, speed / 9) * (0.3 + 0.08 * car.flats) * ((1 - away / REACH) / (1 + (away / 14) ** 2)), time, 0.07);
    const side = ((car.pos.x - ear.position.x) * ear.rightX + (car.pos.z - ear.position.z) * ear.rightZ) / Math.max(6, away);
    pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, side)), time, 0.05);
  }

  stop(time = this.ctx.currentTime): void {
    if (!this.playing) return;
    const { source, volume } = this.playing;
    volume.gain.cancelScheduledValues(time);
    volume.gain.setTargetAtTime(0, time, 0.05);
    source.stop(time + 0.4);
    this.playing = undefined;
  }

  private start(time: number) {
    if (!this.buffer) {
      const samples = rimLoop();
      this.buffer = this.ctx.createBuffer(1, samples.length, RATE);
      this.buffer.copyToChannel(samples, 0);
    }
    const source = this.ctx.createBufferSource(), volume = this.ctx.createGain(), pan = this.ctx.createStereoPanner();
    source.buffer = this.buffer;
    source.loop = true;
    volume.gain.value = 0;
    source.connect(volume).connect(pan).connect(this.out);
    source.start(time);
    return { source, volume, pan };
  }
}
/** Over the strip at speed: front pair, rear pair, then slowing to a stop on the rims */
function previewRims(ctx: BaseAudioContext, out: AudioNode, t: number): void {
  burst(ctx, out, t);
  burst(ctx, out, t + 0.16);
  const rims = new RimAudio(ctx, out), here = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 6.4 * 60; i++) {
    const s = i / 60;
    const speed = s < 3.5 ? 14 : Math.max(0, 14 - (s - 3.5) * 5);
    rims.update([{ id: 'x', pos: here, speed, flats: s < 0.16 ? 2 : 4 }], { position: here, rightX: 1, rightZ: 0 }, t + s);
  }
  rims.stop(t + 6.4);
}

export const TYRE_SFX: Record<string, SfxDef> = {
  tyre_burst: { description: 'A tyre bursting on a spike strip', durationSec: 0.8, render: burst },
  tyre_rims: { description: 'Spike strip: two bursts, then the car on its rims, slowing to a stop', durationSec: 7, render: previewRims },
};
