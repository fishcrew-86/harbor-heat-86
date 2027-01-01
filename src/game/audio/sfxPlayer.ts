import { playSfx, SFX_BANK } from './sfxBank';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { DrillVoice } from './drillSound';
import { DrillSounds } from './drillVoice';
import { drillRecording } from './heistSounds';
import { CarNoiseAudio } from './carNoiseAudio';
import { EngineAudio } from './engineAudio';
import { RadioPlayer } from './radioPlayer';
import { TrafficAudio } from './trafficAudio';
import { RimAudio } from './tyreSounds';

export function createTrafficAudio() {
  return ctx?.state === 'running' && master ? new TrafficAudio(ctx, master) : undefined;
}

export function createEngineAudio() {
  if (ctx?.state !== 'running' || !master) return undefined;
  const audio = new EngineAudio(ctx, master);
  audio.warm(Object.keys(VEHICLE_ARCHETYPES));
  return audio;
}

export function createRimAudio() {
  return ctx?.state === 'running' && master ? new RimAudio(ctx, master) : undefined;
}

/** Horns, tyres and crashes of the players' vehicles (#782) */
export function createCarNoiseAudio() {
  return ctx?.state === 'running' && master ? new CarNoiseAudio(ctx, master) : undefined;
}

/** One drill's running sound (#798); silent until the player's first key or click */
export function createDrillVoice(): DrillVoice {
  let voice: DrillSounds | undefined;
  return (tone, loud) => {
    if (!voice && tone && ctx?.state === 'running' && master) voice = new DrillSounds(ctx, master, drillRecording);
    voice?.set(tone, loud);
  };
}

export function createRadioPlayer() {
  return ctx?.state === 'running' ? new RadioPlayer(ctx) : undefined;
}

/**
 * Live SFX output for gameplay cues. One lazily created AudioContext behind a master gain; browsers start it
 * suspended until the first key or click, so it is resumed on the first user gesture. Every call is
 * best-effort: no audio device (headless harness, blocked autoplay) simply means no sound.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let unlockBound = false;
const FULL_GAIN = 0.55;
let volume = 1;

function ensureContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = typeof window !== 'undefined' ? window.AudioContext : undefined;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = FULL_GAIN * volume;
    master.connect(ctx.destination);
    const loaders = Object.values(SFX_BANK)
      .map((def) => def.load)
      .filter((fn): fn is (c: BaseAudioContext) => Promise<void> => Boolean(fn));
    const audioCtx = ctx;
    const loadBatch = (offset: number) => {
      if (offset >= loaders.length) return;
      const slice = loaders.slice(offset, offset + 2);
      void Promise.allSettled(slice.map((fn) => fn(audioCtx))).then(() => {
        if (offset + 2 < loaders.length) setTimeout(() => loadBatch(offset + 2), 30);
      });
    };
    loadBatch(0);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** The player's own volume for everything behind the master gain, 0..1 (#563) */
export function setMasterVolume(level: number): void {
  volume = level;
  if (master && ctx) master.gain.setTargetAtTime(FULL_GAIN * level, ctx.currentTime, 0.02);
}

/** Resume audio on the first user gesture (autoplay policy). Safe to call more than once. */
export function bindAudioUnlock(): void {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    const c = ensureContext();
    if (c && c.state === 'suspended') void c.resume().catch(() => {});
  };
  window.addEventListener('keydown', unlock, { once: true });
  window.addEventListener('pointerdown', unlock, { once: true });
}

/** Play a registered sfx id now (no-op if audio is unavailable or still locked). `volume` fades distant sounds, `pan` puts them left (-1) or right (1). */
export function playGameSfx(id: string, volume = 1, pan = 0): void {
  // The context is only created by a user gesture, so nothing nags about autoplay before the player acts.
  const c = ctx;
  if (!c || !master || c.state !== 'running') return;
  try {
    const out = c.createGain();
    out.gain.value = volume;
    if (pan) out.connect(new StereoPannerNode(c, { pan })).connect(master);
    else out.connect(master);
    playSfx(c, id, out);
  } catch {
    /* unknown id or audio failure: never break gameplay over a sound */
  }
}
