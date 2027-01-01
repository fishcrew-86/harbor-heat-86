import type { VehicleArchetypeId } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { PULL_FADE } from '../sim/vehiclePhysics';
import { audibleEngines, engineLoop, engineOf, layerRpms, revsAtSpeed, type EngineSpec, type HeardEngine, type Listener, type RunningEngine } from './engineSound';

type Layers = { rpm: number; buffer: AudioBuffer }[];

function voice(ctx: BaseAudioContext, out: AudioNode, spec: EngineSpec, layers: Layers, t: number) {
  const tone = ctx.createBiquadFilter(), volume = ctx.createGain(), pan = ctx.createStereoPanner();
  tone.type = 'lowpass';
  tone.frequency.value = 500;
  tone.Q.value = 0.5;
  volume.gain.value = 0;
  tone.connect(volume).connect(pan).connect(out);
  const loops = layers.map(({ rpm, buffer }) => {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(tone);
    source.start(t);
    return { rpm, source, gain };
  });
  const born = t;
  let speed: number | null = null, load = 0, last = t;
  return {
    update({ engine, level, pan: side, doppler }: HeardEngine, muffled: boolean, time: number) {
      const dt = Math.max(1 / 240, time - last);
      last = time;
      // the foot on the throttle shows as the speed it gains, or holding a high one
      const gain = speed === null ? 0 : (engine.speed - speed) * Math.sign(engine.speed || 1) / dt;
      speed = engine.speed;
      // a friend's throttle comes with their car (#782): their speed only changes when a packet lands
      const pull = Math.max(0, Math.min(1, engine.throttle === undefined
        ? gain / 7 + (gain > -1.5 ? (engine.revs - 0.15) * 0.75 : 0)
        : Math.max(0, engine.throttle) * 0.7 + (engine.throttle > -0.05 ? (engine.revs - 0.15) * 0.75 : 0)));
      load += (pull - load) * Math.min(1, dt * 7);
      const since = time - born;
      const flare = since < 0.7 ? 0.22 * Math.sin((Math.PI * since) / 0.7) : 0; // it catches, then settles
      const revs = Math.max(0, Math.min(1, (engine.revs - 0.15) / 0.85 + flare));
      const rpm = spec.idle + (spec.redline - spec.idle) * revs;
      for (let i = 0; i < loops.length; i++) {
        const { rpm: at, source, gain: g } = loops[i];
        source.playbackRate.setTargetAtTime((rpm / at) * doppler, time, 0.055);
        // each layer fades out towards its neighbours, keeping the loudness even
        const lo = i ? Math.log(rpm / loops[i - 1].rpm) / Math.log(at / loops[i - 1].rpm) : 1;
        const hi = i < loops.length - 1 ? Math.log(loops[i + 1].rpm / rpm) / Math.log(loops[i + 1].rpm / at) : 1;
        g.gain.setTargetAtTime(Math.sin((Math.PI / 2) * Math.max(0, Math.min(1, lo, hi))), time, 0.05);
      }
      const open = 420 + 1500 * revs + 3800 * load * (0.35 + 0.65 * revs);
      tone.frequency.setTargetAtTime(muffled ? Math.min(open * 0.45, 1300) : open, time, 0.07);
      volume.gain.setTargetAtTime(level * spec.level * (0.17 + 0.13 * revs + 0.24 * load) * (muffled ? 1.15 : 1), time, 0.06);
      pan.pan.setTargetAtTime(side, time, 0.05);
    },
    stop(time: number) {
      volume.gain.cancelScheduledValues(time);
      volume.gain.setTargetAtTime(0, time, 0.09);
      for (const { source } of loops) {
        source.playbackRate.setTargetAtTime(0.35, time, 0.25); // runs down
        source.stop(time + 0.7);
      }
    },
  };
}

/** The engines of the players' own vehicles (#238): the one you drive or ride in, and friends' close by */
export class EngineAudio {
  private readonly voices = new Map<string, { kind: string; sound: ReturnType<typeof voice> }>();
  private readonly layers = new Map<string, Layers[number]>();
  constructor(private ctx: BaseAudioContext, private out: AudioNode) {}

  /** `muffled`: heard from inside the cabin */
  update(engines: readonly RunningEngine[], listener: Listener, muffled = false, time = this.ctx.currentTime): void {
    const heard = audibleEngines(engines, listener);
    for (const [id, { kind, sound }] of this.voices) {
      if (heard.some(({ engine }) => engine.id === id && engine.kind === kind)) continue;
      sound.stop(time);
      this.voices.delete(id);
    }
    for (const h of heard) {
      const { id, kind } = h.engine;
      let v = this.voices.get(id);
      if (!v) this.voices.set(id, (v = { kind, sound: voice(this.ctx, this.out, engineOf(kind), this.layersOf(kind), time) }));
      v.sound.update(h, muffled && h.engine.own, time);
    }
  }

  stop(time = this.ctx.currentTime): void {
    for (const { sound } of this.voices.values()) sound.stop(time);
    this.voices.clear();
  }

  /** Works the sounds out ahead of time, a little in each idle moment, so getting in never stutters */
  warm(kinds: readonly string[]): void {
    const todo = kinds.flatMap((kind) => [0, 1, 2].map((i) => [kind, i] as const));
    const next = () => {
      const [kind, i] = todo.shift() ?? [];
      if (kind === undefined || i === undefined) return;
      this.layer(kind, i);
      later(next);
    };
    later(next);
  }

  private layersOf(kind: string): Layers {
    return [0, 1, 2].map((i) => this.layer(kind, i));
  }

  private layer(kind: string, i: number): Layers[number] {
    const key = `${kind}:${i}`;
    let layer = this.layers.get(key);
    if (!layer) {
      const spec = engineOf(kind), rpm = layerRpms(spec)[i];
      const samples = engineLoop(spec, rpm, LOOP_RATE);
      const buffer = this.ctx.createBuffer(1, samples.length, LOOP_RATE);
      buffer.copyToChannel(samples, 0);
      this.layers.set(key, (layer = { rpm, buffer }));
    }
    return layer;
  }
}

/** Plenty for a sound whose filter never opens past 6 kHz, and half the work */
const LOOP_RATE = 24000;
const later = (run: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(run) : setTimeout(run, 60));

export const PREVIEW_SEC = 13;
/** Starts up, idles, pulls away through the gears, lifts off, brakes and idles again */
export function previewEngine(kind: VehicleArchetypeId, maxSpeed: number, muffled = false) {
  const { accelForce } = VEHICLE_ARCHETYPES[kind];
  return (ctx: BaseAudioContext, out: AudioNode, t: number) => {
    const audio = new EngineAudio(ctx, out);
    let speed = 0;
    for (let i = 0; i < (PREVIEW_SEC - 1) * 60; i++) {
      const s = i / 60;
      speed = Math.max(0, Math.min(maxSpeed, speed + (s < 2.2 ? 0 : s < 8 ? accelForce * (1 - PULL_FADE * (speed / maxSpeed) ** 2) : s < 9.2 ? -3.2 : -maxSpeed * 0.5) / 60));
      audio.update([{ id: 'x', kind, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, speed, revs: revsAtSpeed(kind, speed), own: true }], { position: { x: 0, y: 0, z: 0 }, rightX: 1, rightZ: 0 }, muffled, t + s);
    }
    audio.stop(t + PREVIEW_SEC - 1);
  };
}
