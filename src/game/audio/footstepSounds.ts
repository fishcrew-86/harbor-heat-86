import type { SfxDef } from './sfxBank';
import { previewPass } from './trafficAudio';
import { FOOT_SURFACES, FootstepTracker, GAITS, landSfx, stepSfx, type FootSurface, type Gait } from './footsteps';

/**
 * Footstep sounds (#593): single steps cut from earshot's new takes of public-domain recordings by
 * art/sounds/footsteps.py: ten to twelve clearly different steps to a surface and four landings, each surface with its
 * own character (gritty dry pavement, bright tile in a room, dull wood, hollow boardwalk planks, steel, soft grass).
 * Steps are dealt from a shuffled bag, never one of the last six again, at a slightly different pitch and level, so a
 * walk never sounds like one sample on repeat.
 */
const FILES = import.meta.glob<string>('../../assets/sounds/steps/*.ogg', { eager: true, query: '?url', import: 'default' });

/**
 * How each gait treads: its level, its pitch range and its band. A slow step is a light one: much quieter, with the
 * weight (lows) and the snap (highs) taken out. A walk is rolled off over 6.5 kHz, so a car passing close covers it
 * for a moment, highs and all.
 */
const TREAD: Record<Gait, { gain: number; rate: [number, number]; highpass: number; lowpass: number }> = {
  slow: { gain: 0.0365, rate: [0.97, 1.02], highpass: 220, lowpass: 2600 },
  walk: { gain: 0.095, rate: [0.97, 1.03], highpass: 20, lowpass: 6500 },
  sprint: { gain: 0.134, rate: [1.0, 1.06], highpass: 20, lowpass: 11000 },
};
/** Under a door, a reload or a car going by; a gunshot is far over all of it */
const LAND_GAIN = 0.35;

const takes = new Map<string, AudioBuffer[]>();
const loading = new Map<string, Promise<void>>();
const bags = new Map<string, { next: number[]; last: number[] }>();

/** The next take from a shuffled bag of them all, never one of the last six played (no A-B-A, no pair coming straight back) */
function deal(name: string, count: number): number {
  let bag = bags.get(name);
  if (!bag) bags.set(name, (bag = { next: [], last: [] }));
  if (!bag.next.length) {
    const order = [...Array(count).keys()];
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    // a fresh bag must not open with what the old one just played, so a take never comes back within six steps
    const recent = bag.last;
    order.sort((a, b) => Number(recent.includes(a)) - Number(recent.includes(b)));
    bag.next = order;
  }
  const take = bag.next.shift()!;
  bag.last = [take, ...bag.last].slice(0, Math.min(6, count - 2));
  return take;
}

function load(ctx: BaseAudioContext, name: string): Promise<void> {
  let job = loading.get(name);
  if (!job) {
    const urls = Object.keys(FILES).filter((path) => path.replace(/_\d+\.ogg$/, '').endsWith(`/${name}`)).sort().map((path) => FILES[path]);
    job = Promise.all(urls.map(async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()))).then((buffers) => {
      takes.set(name, buffers);
    });
    loading.set(name, job);
  }
  return job;
}

/** One take of `name` from its bag, through a level and a band */
function play(ctx: BaseAudioContext, out: AudioNode, t0: number, name: string, gain: number, rate: [number, number], highpass: number, lowpass: number): void {
  const buffers = takes.get(name);
  if (!buffers?.length) return; // still loading: silent rather than late
  const take = deal(name, buffers.length);
  const src = ctx.createBufferSource();
  src.buffer = buffers[take];
  src.playbackRate.value = rate[0] + Math.random() * (rate[1] - rate[0]);
  const level = ctx.createGain();
  level.gain.value = gain * 10 ** ((Math.random() - 0.5) * 3 / 20); // +-1.5 dB
  const low = ctx.createBiquadFilter();
  low.type = 'highpass';
  low.frequency.value = highpass;
  const top = ctx.createBiquadFilter();
  top.type = 'lowpass';
  top.frequency.value = lowpass;
  src.connect(low).connect(top).connect(level).connect(out);
  src.start(t0);
}

const steps: Record<string, SfxDef> = {};
for (const surface of FOOT_SURFACES) {
  for (const gait of GAITS) {
    // grass is all swish and no thud, so a slow step there keeps its highs (or it is gone) and loses its weight instead
    const tread = surface === 'grass' && gait === 'slow' ? { ...TREAD.slow, highpass: 400, lowpass: 7000 } : TREAD[gait];
    const { gain, highpass, lowpass } = tread;
    // steel rings at a pitch: spread it +-5% so no two steps ring the same note
    const mid = (tread.rate[0] + tread.rate[1]) / 2;
    const rate: [number, number] = surface === 'metal' ? [mid * 0.95, mid * 1.05] : tread.rate;
    steps[stepSfx(surface, gait)] = {
      description: `One ${gait === 'slow' ? 'slow, light' : gait === 'walk' ? 'walking' : 'sprinting'} footstep on ${surface}`,
      durationSec: 0.65,
      load: (ctx) => load(ctx, surface),
      render: (ctx, out, t0) => play(ctx, out, t0, surface, gain, rate, highpass, lowpass),
    };
  }
}
const lands: Record<string, SfxDef> = Object.fromEntries(FOOT_SURFACES.map((surface) => [landSfx(surface), {
  description: `Feet landing on ${surface} after a jump or a fall`,
  durationSec: 0.85,
  load: (ctx: BaseAudioContext) => load(ctx, landSfx(surface)),
  render: (ctx: BaseAudioContext, out: AudioNode, t0: number) => play(ctx, out, t0, landSfx(surface), LAND_GAIN, [0.96, 1.02], 20, 16000),
}]));

export const FOOTSTEP_SFX: Record<string, SfxDef> = { ...steps, ...lands };

// ---------------------------------------------------------------- previews for `npm run look -- sound`

/** The speeds (m/s) the game moves at in each gait: aiming, walking, sprinting */
const SPEED: Record<Gait, number> = { slow: 5.4 * 0.55, walk: 5.4, sprint: 8.6 };

/**
 * A walk at `speed` for `sec` seconds, timed by the game's own tracker with the walk cycle of agentPhysics.ts
 * (walkPhase grows by 2.2 a metre), then optionally a jump: up at 7 m/s, down again under 22 m/s^2.
 */
export function walkCues(segments: { surface: FootSurface; gait: Gait | 'stand'; sec: number }[], jumpAtEnd = false): [sec: number, sfx: string[]][] {
  const tracker = new FootstepTracker();
  const cues: [number, string[]][] = [];
  const dt = 1 / 60;
  let t = 0, walkPhase = 0;
  for (const seg of segments) {
    const speed = seg.gait === 'stand' ? 0 : SPEED[seg.gait];
    for (let s = 0; s < seg.sec; s += dt, t += dt) {
      if (speed > 0.3) walkPhase += speed * dt * 2.2;
      for (const e of tracker.update({ walkPhase, speed, onFoot: true, grounded: true, velY: 0 })) {
        if (e.kind === 'step') cues.push([t, [stepSfx(seg.surface, e.gait)]]);
      }
    }
  }
  if (jumpAtEnd) {
    const last = segments[segments.length - 1];
    tracker.update({ walkPhase, speed: 5.4, onFoot: true, grounded: false, velY: 7 });
    t += 2 * 7 / 22; // up and down again
    tracker.update({ walkPhase, speed: 5.4, onFoot: true, grounded: false, velY: -7 });
    const land = tracker.update({ walkPhase, speed: 5.4, onFoot: true, grounded: true, velY: 0 })[0];
    if (land?.kind === 'land') cues.push([t, [landSfx(last.surface)]]);
  }
  return cues;
}

function preview(description: string, durationSec: number, cues: [number, string[]][], under?: SfxDef['render']): SfxDef {
  const ids = [...new Set(cues.flatMap(([, list]) => list))];
  return {
    description,
    durationSec,
    load: async (ctx) => {
      await Promise.all(ids.map((id) => FOOTSTEP_SFX[id].load?.(ctx)));
    },
    render: (ctx, out, t0) => {
      under?.(ctx, out, t0);
      for (const [at, list] of cues) for (const id of list) FOOTSTEP_SFX[id].render(ctx, out, t0 + 0.05 + at);
    },
  };
}

/** `preview_steps_<surface>`: 3 s each of a slow walk, a walk and a sprint, then a jump and its landing */
export const FOOTSTEP_PREVIEWS: Record<string, SfxDef> = Object.fromEntries(FOOT_SURFACES.map((surface) => [
  `preview_steps_${surface}`,
  preview(`Preview: slow walk, walk and sprint on ${surface} (3 s each), then a jump and the landing`, 10.6,
    walkCues(GAITS.map((gait) => ({ surface, gait, sec: 3 })), true)),
]));

/** For judging the mix: walking along the pavement as a car pulls away past you, at the game's own levels */
FOOTSTEP_PREVIEWS.preview_steps_over_traffic = preview('Preview: walking on pavement while a sedan accelerates past, both at in-game level', 8.2,
  walkCues([{ surface: 'pavement', gait: 'walk', sec: 4 }, { surface: 'pavement', gait: 'sprint', sec: 4 }]), previewPass);
