import { revsAtSpeed, type Listener } from './engineSound';
import { EngineAudio } from './engineAudio';
import { audibleCarNoises, BumpEar, unit, type HeardCar, type NoisyCar } from './carNoiseSound';


/** Notes of each kind's horn: a pickup's or a van's is lower, a truck's an air horn */
const HORNS: Record<string, [number, number]> = { truck: [196, 247], van: [330, 415], pickup: [349, 440], boat: [147, 185], coupe: [440, 554], exotic: [466, 587] };
const hornNotes = (kind: string): [number, number] => HORNS[kind] ?? [392, 494];

/**
 * The tyres and crashes are files made with earshot from public-domain recordings (art/sounds/cars.py): a skid that
 * loops, three hard crashes and two light knocks. The game loads them once (SfxDef.load); until then they are silent.
 */
const FILES = import.meta.glob<string>('../../assets/sounds/cars/*.ogg', { eager: true, query: '?url', import: 'default' });
const sounds = new Map<string, AudioBuffer>();
let loading: Promise<void> | null = null;
export function loadCarSounds(ctx: BaseAudioContext): Promise<void> {
  loading ??= Promise.all(Object.entries(FILES).map(async ([path, url]) => {
    sounds.set(path.replace(/^.*\//, '').replace(/\.ogg$/, ''), await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()));
  })).then(() => undefined, () => { loading = null; });
  return loading;
}
const takes = (stem: string) => [...sounds.keys()].filter((k) => k.startsWith(stem)).sort().map((k) => sounds.get(k)!);

/** One crash, `power` 0..1: a light knock below 0.45, a hard crash above. `seed` picks the take. */
export function crash(ctx: BaseAudioContext, out: AudioNode, time: number, power: number, seed = 0) {
  const p = unit(power), light = p < 0.45;
  const all = takes(light ? 'car_bump_' : 'car_crash_');
  if (!all.length) return;
  const src = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = all[Math.abs(Math.round(seed)) % all.length];
  src.playbackRate.value = 0.94 + 0.12 * ((Math.abs(seed) * 0.618) % 1);
  tone.type = 'lowpass';
  tone.frequency.value = light ? 1800 + 6000 * p : 9000;
  gain.gain.value = light ? 0.28 + 0.8 * p : 0.38 + 0.4 * p;
  src.connect(tone).connect(gain).connect(out);
  src.start(time);
}

function voice(ctx: BaseAudioContext, out: AudioNode, kind: string, t: number) {
  const pan = ctx.createStereoPanner(), volume = ctx.createGain();
  volume.gain.value = 1;
  volume.connect(pan).connect(out);
  // the horn: two reeds, always running, opened by its own gain
  const horn = ctx.createGain(), hornTone = ctx.createBiquadFilter();
  horn.gain.value = 0;
  hornTone.type = 'lowpass';
  hornTone.frequency.value = 2600;
  hornTone.connect(horn).connect(volume);
  const reeds = hornNotes(kind).map((hz) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz;
    o.connect(hornTone);
    o.start(t);
    return { o, hz };
  });
  // the tyres: started the first time they slide, then looped and opened by their gain
  const tyres = ctx.createGain(), tyreTone = ctx.createBiquadFilter();
  tyres.gain.value = 0;
  tyreTone.type = 'lowpass';
  tyreTone.frequency.value = 9000;
  tyreTone.connect(tyres).connect(volume);
  let skid: AudioBufferSourceNode | null = null;
  const bumps = new BumpEar();
  return {
    update({ car, level, pan: side, doppler }: HeardCar, time: number) {
      volume.gain.setTargetAtTime(level, time, 0.04);
      pan.pan.setTargetAtTime(side, time, 0.04);
      horn.gain.setTargetAtTime(car.horn ? 0.085 : 0, time, car.horn ? 0.012 : 0.03);
      for (const { o, hz } of reeds) o.frequency.setTargetAtTime(hz * doppler, time, 0.05);
      const slide = unit(car.skid);
      if (slide > 0.02 && !skid) {
        const loop = sounds.get('car_skid');
        if (loop) {
          skid = ctx.createBufferSource();
          skid.buffer = loop;
          skid.loop = true;
          skid.connect(tyreTone);
          skid.start(time, (time * 0.37) % loop.duration);
        }
      }
      tyres.gain.setTargetAtTime(0.4 * slide ** 1.2, time, slide > 0.02 ? 0.03 : 0.08);
      // a harder slide is higher and brighter
      skid?.playbackRate.setTargetAtTime((0.94 + 0.1 * slide) * doppler, time, 0.08);
      tyreTone.frequency.setTargetAtTime(4000 + 9000 * slide, time, 0.08);
      if (bumps.heard(car.bump?.n)) crash(ctx, volume, time, car.bump?.power ?? 0, car.bump?.n);
    },
    stop(time: number) {
      volume.gain.setTargetAtTime(0, time, 0.03);
      for (const { o } of reeds) o.stop(time + 0.3);
      skid?.stop(time + 0.3);
    },
  };
}

/** Horns, tyres and crashes of the players' own vehicles (#782): yours around you, friends' from where they are */
export class CarNoiseAudio {
  private readonly voices = new Map<string, { kind: string; sound: ReturnType<typeof voice> }>();
  constructor(private ctx: BaseAudioContext, private out: AudioNode) {}

  update(cars: readonly NoisyCar[], listener: Listener, time = this.ctx.currentTime): void {
    const heard = audibleCarNoises(cars, listener);
    for (const [id, { kind, sound }] of this.voices) {
      if (heard.some(({ car }) => car.id === id && car.kind === kind)) continue;
      sound.stop(time);
      this.voices.delete(id);
    }
    for (const h of heard) {
      let v = this.voices.get(h.car.id);
      if (!v) this.voices.set(h.car.id, (v = { kind: h.car.kind, sound: voice(this.ctx, this.out, h.car.kind, time) }));
      v.sound.update(h, time);
    }
  }

  stop(time = this.ctx.currentTime): void {
    for (const { sound } of this.voices.values()) sound.stop(time);
    this.voices.clear();
  }
}

const ORIGIN = { x: 0, y: 0, z: 0 };
const STILL = { x: 0, y: 0, z: 0 };
const EAR = { position: { x: 0, y: 1, z: 0 }, rightX: 1, rightZ: 0 };

/** For `npm run look -- sound`: your own horn, tyres or a crash, as you hear them in your seat */
export function previewOwn(what: 'horn' | 'skid' | 'crash') {
  return (ctx: BaseAudioContext, out: AudioNode, t: number) => {
    const audio = new CarNoiseAudio(ctx, out);
    for (let i = 0; i <= 150; i++) {
      const s = i / 60;
      const skid = what === 'skid' ? Math.max(0, Math.min(1, s < 0.2 ? s * 5 : s < 1.6 ? 1 - (s - 0.2) * 0.35 : 0)) : 0;
      audio.update([{ id: 'me', kind: 'sedan', pos: ORIGIN, vel: STILL, skid, horn: what === 'horn' && (s < 0.35 || (s > 0.55 && s < 1.5)),
        bump: { n: what === 'crash' && s >= 0.2 ? 1 : 0, power: 0.9 }, own: true }], EAR, t + s);
    }
    audio.stop(t + 2.5);
  };
}

/**
 * A friend's sedan drives past `lane` m away at 20 m/s with its engine running: it honks coming in, slides across in
 * front and hits a wall 30 m off, while the listener stands still. `noises: false` is how it sounded before #782.
 */
export function previewFriendPass(lane = 6, noises = true) {
  return (ctx: BaseAudioContext, out: AudioNode, t: number) => {
    const audio = new CarNoiseAudio(ctx, out), engine = new EngineAudio(ctx, out);
    for (let i = 0; i <= 7 * 60; i++) {
      const s = i / 60, x = -60 + 20 * Math.min(s, 4.5), speed = s < 2.6 ? Math.min(20, 8 + 6 * s) : s < 4.5 ? 20 - 4 * (s - 2.6) : 0;
      const car = { id: 'friend', kind: 'sedan', pos: { x, y: 0, z: lane }, vel: { x: s < 4.5 ? 20 : 0, y: 0, z: 0 }, own: false };
      engine.update([{ ...car, speed, revs: revsAtSpeed('sedan', speed), throttle: s < 2.6 ? 1 : 0 }], EAR, false, t + s);
      if (noises) audio.update([{ ...car, skid: s > 2.6 && s < 4.4 ? 0.9 : 0, horn: (s > 1 && s < 1.25) || (s > 1.45 && s < 2.1), bump: { n: s >= 4.5 ? 1 : 0, power: 1 } }], EAR, t + s);
    }
    audio.stop(t + 7);
    engine.stop(t + 7);
  };
}
