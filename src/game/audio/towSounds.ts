import type { SfxDef } from './sfxBank';

/**
 * The tow truck's winch (#865): each sound is one or two of the recordings already in the game, slowed down for the
 * weight of a steel hook or a truck's winch and dulled. No synthesis.
 */
const FILES = import.meta.glob<string>([
  '../../assets/sounds/bench/*.ogg', '../../assets/sounds/heist/{gem_drill,gem_drill_fit,gem_drill_jam,gem_safe_shut}.ogg', '../../assets/sounds/guns/gun_belt_1.ogg',
  '../../assets/sounds/steps/land_metal_{2,3}.ogg', '../../assets/sounds/escape/*.ogg', '../../assets/sounds/canvas/rip.ogg',
  '../../assets/sounds/guns/{gun_bolt_open_2,quiet_sidearm_2,shot_shotgun_1,shot_bolt_rifle_2}.ogg', '../../assets/sounds/cars/car_knock.ogg',
], { eager: true, query: '?url', import: 'default' });

/** `steady`: always at the same pitch, for takes that overlap into one long sound */
interface Layer { file: string; rate: number; gain: number; low?: number; at?: number; steady?: boolean }
const SOUNDS: Record<string, [description: string, durationSec: number, layers: Layer[]]> = {
  tow_take: ['The tow hook lifted off its boom', 1, [{ file: 'guns/gun_belt_1', rate: 0.62, gain: 0.8 }, { file: 'steps/land_metal_2', rate: 1.25, gain: 0.35, at: 0.04 }]],
  tow_hook: ['The hook clanking home on a tow point', 1.3, [{ file: 'heist/gem_drill_fit', rate: 0.72, gain: 0.9 }, { file: 'steps/land_metal_3', rate: 1.1, gain: 0.5, at: 0.05 }]],
  tow_lifted: ['A car settling on the wheel-lift', 1.6, [{ file: 'heist/gem_safe_shut', rate: 0.78, gain: 0.9, low: 3200 }, { file: 'cars/car_knock', rate: 0.8, gain: 0.35, low: 2500, at: 0.12 }]],
  tow_release: ['The hook knocked loose', 1, [{ file: 'steps/land_metal_3', rate: 0.9, gain: 0.6 }, { file: 'guns/gun_belt_1', rate: 0.8, gain: 0.7, at: 0.07 }]],
  tow_snap: ['The cable letting go under load', 1.6, [{ file: 'cars/car_knock', rate: 1.25, gain: 0.9 }, { file: 'heist/gem_drill_jam', rate: 0.8, gain: 0.55, low: 4000, at: 0.03 }]],
  tow_home: ['The hook wound up against the boom', 0.8, [{ file: 'heist/gem_drill_fit', rate: 0.9, gain: 0.45, low: 5000 }]],
};

const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<void>>();
const load = (file: string) => async (ctx: BaseAudioContext) => {
  const url = FILES[`../../assets/sounds/${file}.ogg`];
  if (!url || buffers.has(file)) return;
  if (!loading.has(file)) loading.set(file, (async () => { buffers.set(file, await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())); })());
  await loading.get(file);
};

function lay(ctx: BaseAudioContext, out: AudioNode, t0: number, { file, rate, gain, low, at = 0, steady }: Layer): void {
  const buffer = buffers.get(file);
  if (!buffer) return; // still loading: silent rather than late
  const src = ctx.createBufferSource(), level = ctx.createGain(), tone = ctx.createBiquadFilter();
  src.buffer = buffer;
  src.playbackRate.value = steady ? rate : rate * (0.97 + Math.random() * 0.06);
  tone.type = 'lowpass';
  tone.frequency.value = low ?? 14000;
  level.gain.value = gain;
  src.connect(tone).connect(level).connect(out);
  src.start(t0 + at);
}

/** Length of one piece of the motor, and how often to play the next one so that they run together (s) */
const PIECE = 0.5;
export const MOTOR_EVERY = 0.38;
/** The winch motor turning: a short piece of a drill running at half speed. `rate` 1 is an easy pull; it labours below that. */
function motor(ctx: BaseAudioContext, out: AudioNode, t0: number, rate: number): void {
  const buffer = buffers.get('heist/gem_drill');
  if (!buffer) return;
  const src = ctx.createBufferSource(), level = ctx.createGain(), tone = ctx.createBiquadFilter();
  src.buffer = buffer;
  src.playbackRate.value = 0.5 * rate;
  tone.type = 'lowpass';
  tone.frequency.value = 1900;
  const edge = PIECE - MOTOR_EVERY;
  level.gain.setValueAtTime(0, t0);
  level.gain.linearRampToValueAtTime(0.75, t0 + edge);
  level.gain.setValueAtTime(0.75, t0 + PIECE - edge);
  level.gain.linearRampToValueAtTime(0, t0 + PIECE);
  src.connect(tone).connect(level).connect(out);
  const spare = Math.max(0, buffer.duration - 0.6 - PIECE);
  src.start(t0, 0.3 + Math.random() * spare, PIECE);
  src.stop(t0 + PIECE);
}

const all = (files: string[]) => async (ctx: BaseAudioContext) => { await Promise.all(files.map((f) => load(f)(ctx))); };
/** Sounds made of recordings already in the game, each at its own speed, level and dullness */
export const layered = (sounds: typeof SOUNDS): Record<string, SfxDef> => Object.fromEntries(Object.entries(sounds).map(([id, [description, durationSec, layers]]): [string, SfxDef] => [id, {
  description, durationSec, load: all(layers.map((l) => l.file)), render: (ctx, out, t0) => { for (const l of layers) lay(ctx, out, t0, l); },
}]));
export const TOW_SFX: Record<string, SfxDef> = {
  ...layered(SOUNDS),
  tow_motor: { description: 'The winch motor: overlapping pieces make it continuous', durationSec: PIECE, load: all(['heist/gem_drill']), render: (ctx, out, t0) => motor(ctx, out, t0, 1) },
  tow_motor_strain: { description: 'The winch motor labouring under a heavy load', durationSec: PIECE, load: all(['heist/gem_drill']), render: (ctx, out, t0) => motor(ctx, out, t0, 0.76) },
  tow_job: {
    description: 'Preview: take the hook, hook a car, reel it in and lift it', durationSec: 9.5, load: all(['heist/gem_drill', ...Object.values(SOUNDS).flatMap(([, , l]) => l.map((x) => x.file))]),
    render: (ctx, out, t0) => {
      const play = (id: string, at: number) => { for (const l of SOUNDS[id][2]) lay(ctx, out, t0 + at, l); };
      play('tow_take', 0.1);
      play('tow_hook', 1.6);
      for (let t = 3; t < 7.4; t += MOTOR_EVERY) motor(ctx, out, t0 + t, t > 5.6 ? 0.76 : 1);
      play('tow_lifted', 7.7);
    },
  },
};
