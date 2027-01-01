import type { SfxDef } from './sfxBank';
import { previewPass } from './trafficAudio';
import { finishStep, PER_FOOT } from './footstepCharacter';
import { FEET, FOOT_SURFACES, FootstepTracker, footPan, GAITS, landSfx, stepSfx, type Foot, type FootSurface, type Gait } from './footsteps';

/**
 * Footstep sounds (#593, #611): single steps cut from earshot's new takes of public-domain recordings by
 * art/sounds/footsteps.py, then finished for their ground by footstepCharacter.ts when they load. Each foot has its own
 * recordings and its own shuffled bag of finished steps, so left and right differ and a walk never sounds like one
 * sample on repeat.
 */
const FILES = import.meta.glob<string>('../../assets/sounds/steps/*.ogg', { eager: true, query: '?url', import: 'default' });

/**
 * How each gait treads: its level, its pitch range, its band, how much weight (dB of lows) goes into it, and how long
 * (s) the foot stays down before the sound is cut short. A slow step is a light one: much quieter, with the weight and
 * the snap (highs) taken out. A walk is rolled off over 6.5 kHz, so a car passing close covers it for a moment, highs
 * and all. A sprint lands harder and lifts off sooner.
 */
const TREAD: Record<Gait, { gain: number; rate: [number, number]; highpass: number; lowpass: number; weight: number; down: number }> = {
  slow: { gain: 0.041, rate: [0.97, 1.02], highpass: 220, lowpass: 2600, weight: 0, down: 0.4 },
  walk: { gain: 0.107, rate: [0.97, 1.03], highpass: 20, lowpass: 6500, weight: 0, down: 0.4 },
  sprint: { gain: 0.15, rate: [1.0, 1.06], highpass: 20, lowpass: 11000, weight: 2.5, down: 0.09 },
};
type Tread = (typeof TREAD)[Gait];
/** Under a door, a reload or a car going by; a gunshot is far over all of it */
const LAND_GAIN = 0.35;
/** What is left to even out between the grounds once a gait's band has taken its share */
const TRIM: Record<FootSurface, number> = { pavement: 1, wood: 1.1, boardwalk: 1, tile: 1.1, metal: 1, grass: 1.1, sand: 1 };

/** A sound ready to play, and the recording it was made from */
interface Take { buffer: AudioBuffer; from: number }
const takes = new Map<string, Take[]>();
const loading = new Map<string, Promise<void>>();
const bags = new Map<string, { next: Take[]; last: number[]; lately: Take[] }>();

/** The next take from a shuffled bag of them all, never from a recording heard in the last few */
function deal(name: string, all: Take[]): Take {
  let bag = bags.get(name);
  if (!bag) bags.set(name, (bag = { next: [], last: [], lately: [] }));
  if (!bag.next.length) {
    bag.next = [...all];
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag.next[i], bag.next[j]] = [bag.next[j], bag.next[i]];
    }
    bag.next.sort((a, b) => Number(bag.lately.includes(a)) - Number(bag.lately.includes(b))); // what just played waits at the back
    bag.lately = [];
  }
  const { next, last } = bag;
  // the bag's end can hold only recordings just heard: then the one heard longest ago
  const age = (t: Take) => (last.includes(t.from) ? last.indexOf(t.from) : Infinity);
  const take = next.reduce((best, t) => (age(t) > age(best) ? t : best));
  next.splice(next.indexOf(take), 1);
  if (next.length < all.length / 2) bag.lately.push(take);
  // only half the recordings wait their turn: with all but one waiting, they would come round in the same order for ever
  bag.last = [take.from, ...last].slice(0, Math.floor(new Set(all.map((t) => t.from)).size / 2));
  return take;
}

/** The recordings of `name`, decoded */
async function recordings(ctx: BaseAudioContext, name: string): Promise<AudioBuffer[]> {
  const urls = Object.keys(FILES).filter((path) => path.replace(/_\d+\.ogg$/, '').endsWith(`/${name}`)).sort().map((path) => FILES[path]);
  return Promise.all(urls.map(async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())));
}

function once(name: string, job: () => Promise<void>): Promise<void> {
  let running = loading.get(name);
  if (!running) loading.set(name, (running = job()));
  return running;
}

/** Sand has no recordings of its own: the soft landings on grass give it its press */
const recordedAs = (surface: FootSurface): string => (surface === 'sand' ? 'land_grass' : surface);
const bagOf = (surface: FootSurface, foot: Foot): string => `${surface}_${foot}`;

/** A surface's steps: its recordings shared out between the feet, each finished in several ways */
const loadSteps = (ctx: BaseAudioContext, surface: FootSurface): Promise<void> => once(surface, async () => {
  const recorded = (await recordings(ctx, recordedAs(surface))).map((r, from) => ({ r, from }));
  FEET.forEach((foot, side) => {
    const own = recorded.filter(({ from }) => from % 2 === side);
    const ways = [...Array(Math.ceil(PER_FOOT / own.length)).keys()];
    takes.set(bagOf(surface, foot), own.flatMap(({ r, from }) => ways.map((v) => {
      const made = finishStep(surface, r.getChannelData(0), r.sampleRate, from, v);
      const buffer = new AudioBuffer({ length: made.length, sampleRate: r.sampleRate });
      buffer.getChannelData(0).set(made);
      return { buffer, from };
    })));
  });
});

const loadLanding = (ctx: BaseAudioContext, surface: FootSurface): Promise<void> => once(landSfx(surface), async () => {
  takes.set(landSfx(surface), (await recordings(ctx, landSfx(surface === 'sand' ? 'grass' : surface))).map((buffer, from) => ({ buffer, from })));
});

/** One take of `name` from its bag, through a level and a band */
function play(ctx: BaseAudioContext, out: AudioNode, t0: number, name: string, { gain, rate, highpass, lowpass, weight, down }: Tread): void {
  const all = takes.get(name);
  if (!all?.length) return; // still loading: silent rather than late
  const src = ctx.createBufferSource();
  src.buffer = deal(name, all).buffer;
  src.playbackRate.value = rate[0] + Math.random() * (rate[1] - rate[0]);
  const level = ctx.createGain();
  const loud = gain * 10 ** ((Math.random() - 0.5) * 3 / 20); // +-1.5 dB
  level.gain.setValueAtTime(loud, t0);
  level.gain.setTargetAtTime(0, t0 + down, 0.05);
  const low = ctx.createBiquadFilter();
  low.type = 'highpass';
  low.frequency.value = highpass;
  const heavy = ctx.createBiquadFilter();
  heavy.type = 'lowshelf';
  heavy.frequency.value = 220;
  heavy.gain.value = weight;
  const top = ctx.createBiquadFilter();
  top.type = 'lowpass';
  top.frequency.value = lowpass;
  src.connect(low).connect(heavy).connect(top).connect(level).connect(out);
  src.start(t0);
}

const steps: Record<string, SfxDef> = {};
for (const surface of FOOT_SURFACES) {
  for (const gait of GAITS) {
    // grass is all swish and no thud, so a slow step there keeps its highs (or it is gone) and loses its weight instead
    const tread = surface === 'grass' && gait === 'slow' ? { ...TREAD.slow, highpass: 400, lowpass: 7000 } : TREAD[gait];
    for (const foot of FEET) {
      steps[stepSfx(surface, gait, foot)] = {
        description: `One ${gait === 'slow' ? 'slow, light' : gait === 'walk' ? 'walking' : 'sprinting'} footstep on ${surface}, ${foot} foot`,
        durationSec: 0.65,
        load: (ctx) => loadSteps(ctx, surface),
        render: (ctx, out, t0) => play(ctx, out, t0, bagOf(surface, foot), { ...tread, gain: tread.gain * TRIM[surface] }),
      };
    }
  }
}
/** The recorded landings evened out */
const LAND_TRIM: Record<FootSurface, number> = { pavement: 1.22, wood: 1, boardwalk: 1, tile: 0.82, metal: 0.85, grass: 1.22, sand: 1.22 };
const LANDING: Tread = { gain: LAND_GAIN, rate: [0.96, 1.02], highpass: 20, lowpass: 16000, weight: 0, down: 0.8 };
const lands: Record<string, SfxDef> = Object.fromEntries(FOOT_SURFACES.map((surface) => [landSfx(surface), {
  description: `Feet landing on ${surface} after a jump or a fall`,
  durationSec: 0.85,
  load: (ctx: BaseAudioContext) => loadLanding(ctx, surface),
  render: (ctx: BaseAudioContext, out: AudioNode, t0: number) => play(ctx, out, t0, landSfx(surface), { ...LANDING, gain: LAND_GAIN * LAND_TRIM[surface] }),
}]));

export const FOOTSTEP_SFX: Record<string, SfxDef> = { ...steps, ...lands };

// ---------------------------------------------------------------- previews for `npm run look -- sound`

/** The speeds (m/s) the game moves at in each gait: aiming, walking, sprinting */
const SPEED: Record<Gait, number> = { slow: 5.4 * 0.55, walk: 5.4, sprint: 8.6 };

type Cue = [sec: number, sfx: string[], pan?: number];

/**
 * A walk at `speed` for `sec` seconds, timed by the game's own tracker with the walk cycle of agentPhysics.ts
 * (walkPhase grows by 2.2 a metre), then optionally a jump: up at 7 m/s, down again under 22 m/s^2.
 */
export function walkCues(segments: { surface: FootSurface; gait: Gait | 'stand'; sec: number }[], jumpAtEnd = false): Cue[] {
  const tracker = new FootstepTracker();
  const cues: Cue[] = [];
  const dt = 1 / 60;
  let t = 0, walkPhase = 0;
  for (const seg of segments) {
    const speed = seg.gait === 'stand' ? 0 : SPEED[seg.gait];
    for (let s = 0; s < seg.sec; s += dt, t += dt) {
      if (speed > 0.3) walkPhase += speed * dt * 2.2;
      for (const e of tracker.update({ walkPhase, speed, onFoot: true, grounded: true, velY: 0 })) {
        if (e.kind === 'step') cues.push([t, [stepSfx(seg.surface, e.gait, e.foot)], footPan(e.foot)]);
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

function preview(description: string, durationSec: number, cues: Cue[], under?: SfxDef['render']): SfxDef {
  const ids = [...new Set(cues.flatMap(([, list]) => list))];
  return {
    description,
    durationSec,
    load: async (ctx) => {
      await Promise.all(ids.map((id) => FOOTSTEP_SFX[id].load?.(ctx)));
    },
    render: (ctx, out, t0) => {
      under?.(ctx, out, t0);
      for (const [at, list, pan = 0] of cues) {
        const side = new StereoPannerNode(ctx, { pan });
        side.connect(out);
        for (const id of list) FOOTSTEP_SFX[id].render(ctx, side, t0 + 0.05 + at);
      }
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
