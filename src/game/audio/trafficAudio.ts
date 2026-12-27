import type { Vec3 } from '../data/types';
import type { TrafficFleet } from '../sim/traffic';

type Car = Pick<TrafficFleet['cars'][number], 'id' | 'pos' | 'speed' | 'vel' | 'obstructed'>;
/** `through`: how much of a sound at a place gets to the ear, 1 when left out (a street heard from a tunnel, #643) */
type Listener = { position: Vec3; rightX: number; rightZ: number; through?: (pos: Vec3) => number };

export function audibleTraffic(cars: readonly Car[], listener: Listener) {
  const nearby = [];
  for (const car of cars) {
    const x = car.pos.x-listener.position.x, z = car.pos.z-listener.position.z;
    const d = Math.hypot(x, car.pos.y-listener.position.y, z);
    if (d >= 55) continue;
    const range = Math.max(3, d);
    nearby.push({ car, d, level: (1-d/55) / (1+(d/12)**2) * (listener.through?.(car.pos) ?? 1),
      pan: 0.85*(x*listener.rightX+z*listener.rightZ)/range,
      doppler: 343/(343+(x*car.vel.x+z*car.vel.z)/range) });
  }
  return nearby.sort((a,b) => a.d-b.d).slice(0, 5);
}

// A brief paired diaphragm horn with a soft release.
export function horn(ctx: BaseAudioContext, out: AudioNode, time: number) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, time);
  env.gain.linearRampToValueAtTime(0.09, time+0.018);
  env.gain.setValueAtTime(0.08, time+0.19);
  env.gain.exponentialRampToValueAtTime(0.0001, time+0.28);
  env.connect(out);
  for (const hz of [395, 494]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(hz, time);
    osc.frequency.linearRampToValueAtTime(hz*0.985, time+0.26);
    osc.connect(env);
    osc.start(time);
    osc.stop(time+0.29);
  }
}

// One second of exhaust pulses and filtered tyre noise shared by all voices.
// Integer harmonics and periodic modulation keep the engine loop seamless.
function buffers(ctx: BaseAudioContext) {
  const engine = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const road = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const e = engine.getChannelData(0), r = road.getChannelData(0);
  let seed = 304;
  for (let i=0; i<e.length; i++) {
    const t = i*2*Math.PI/e.length;
    const p = 40*t + 0.12*Math.sin(3*t) + 0.05*Math.sin(7*t);
    e[i] = (0.8+0.16*Math.sin(p/2)) * (0.4*Math.sin(p)+0.28*Math.sin(2*p)+
      0.15*Math.sin(3*p)+0.09*Math.sin(5*p)+0.04*Math.sin(8*p));
    seed = (Math.imul(seed, 1664525)+1013904223) >>> 0;
    r[i] = seed/2147483648-1;
  }
  return { engine, road };
}

function voice(ctx: BaseAudioContext, out: AudioNode, loops: ReturnType<typeof buffers>, id: number, t: number) {
  const pan = ctx.createStereoPanner(), volume = ctx.createGain();
  volume.gain.value = 0;
  volume.connect(pan).connect(out);
  const motor = ctx.createGain(), tyres = ctx.createGain(), filter = ctx.createBiquadFilter();
  motor.gain.value = tyres.gain.value = 0;
  filter.type = 'bandpass';
  filter.frequency.value = 950;
  filter.Q.value = 0.55;
  motor.connect(volume);
  filter.connect(tyres).connect(volume);
  const loop = (buffer: AudioBuffer, target: AudioNode) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(target);
    source.start(t, (id*0.371)%1);
    return source;
  };
  const engine = loop(loops.engine, motor), road = loop(loops.road, filter);
  return {
    update(sample: ReturnType<typeof audibleTraffic>[number], time: number, accelerating: boolean) {
      const speed = sample.car.speed/12;
      volume.gain.setTargetAtTime(sample.level, time, 0.05);
      pan.pan.setTargetAtTime(sample.pan, time, 0.045);
      const pitch = (id%3 === 0 ? 1.12 : 0.94) + speed*1.35 + (accelerating ? 0.28 : 0);
      engine.playbackRate.setTargetAtTime(pitch*sample.doppler, time, 0.09);
      motor.gain.setTargetAtTime(0.075+speed*0.06+(accelerating ? 0.07 : 0), time, 0.07);
      tyres.gain.setTargetAtTime(speed*0.18, time, 0.08);
      road.playbackRate.setTargetAtTime(0.65+speed*0.55, time, 0.1);
    },
    honk(time: number) { horn(ctx, volume, time); },
    stop(time: number) {
      volume.gain.setTargetAtTime(0, time, 0.02);
      engine.stop(time+0.15);
      road.stop(time+0.15);
    },
  };
}

export class TrafficAudio {
  private readonly voices = new Map<number, ReturnType<typeof voice>>();
  private readonly loops;
  private readonly speeds = new Map<number, number>();
  private nextHorn = 0;
  constructor(private ctx: BaseAudioContext, private out: AudioNode) {
    this.loops = buffers(ctx);
  }

  update(cars: readonly Car[], listener: Listener, time = this.ctx.currentTime) {
    const nearby = audibleTraffic(cars, listener);
    for (const [id, sound] of this.voices) {
      if (nearby.some(s => s.car.id === id)) continue;
      sound.stop(time);
      this.voices.delete(id);
      this.speeds.delete(id);
    }
    for (const sample of nearby) {
      const { car } = sample;
      let sound = this.voices.get(car.id);
      if (!sound) {
        sound = voice(this.ctx, this.out, this.loops, car.id, time);
        this.voices.set(car.id, sound);
      }
      sound.update(sample, time, car.speed > (this.speeds.get(car.id) ?? car.speed));
      this.speeds.set(car.id, car.speed);
      if (car.obstructed >= 4 && car.obstructed < 4.25 && time >= this.nextHorn) {
        sound.honk(time);
        this.nextHorn = time+12;
      }
    }
  }

  stop(time = this.ctx.currentTime) {
    for (const sound of this.voices.values()) sound.stop(time);
    this.voices.clear();
    this.speeds.clear();
  }
}

export function previewPass(ctx: BaseAudioContext, out: AudioNode, t: number) {
  const audio = new TrafficAudio(ctx, out);
  for (let i=0; i<480; i++) {
    const s = i/60, speed = Math.min(12, 3*s);
    const x = s < 4 ? -24+1.5*s*s : 12*(s-4);
    audio.update([{ id: 1, pos: { x, y: 0, z: 4 }, vel: { x: speed, y: 0, z: 0 }, speed, obstructed: 0 }],
      { position: { x: 0, y: 1, z: 0 }, rightX: 1, rightZ: 0 }, t+s);
  }
  audio.stop(t+8);
}
