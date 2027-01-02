/**
 * Procedural Sound Effect Bank
 * ----------------------------
 * Every game sound is registered here by id. A sound is a small Web Audio graph rendered
 * into any BaseAudioContext, so the same definition plays live in the game (AudioContext)
 * and renders offline for the agent Look & Listen harness (OfflineAudioContext):
 *
 *   npm run look -- sound sfx:cash_in
 *
 * File-based sounds (.wav/.mp3/.ogg) can be checked the same way: `npm run look -- sound path/to/file.wav`.
 * The gun sounds are files, cut from public-domain recordings: see gunSounds.ts and art/sounds/guns.py.
 *
 * Live gameplay plays them through src/game/audio/sfxPlayer.ts (pickup, trunk load, payout).
 */

import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { crash, loadCarSounds, previewFriendPass, previewOwn, previewScrape } from './carNoiseAudio';
import { whoosh } from './drivingSounds';
import { SfxBus } from './sfxBus';
import { PREVIEW_SEC, previewEngine } from './engineAudio';
import { CANVAS_SFX } from './canvasSounds';
import { LOCK_SFX } from './lockSounds';
import { FISHING_SFX } from './fishingSounds';
import { ROULETTE_SFX } from './rouletteSounds';
import { FOOTSTEP_PREVIEWS, FOOTSTEP_SFX } from './footstepSounds';
import { FRIEND_STEP_PREVIEWS } from './friendStepPreviews';
import { GUN_SFX } from './gunSounds';
import { HEIST_SFX } from './heistSounds';
import { BENCH_SFX } from './benchSounds';
import { TOW_SFX } from './towSounds';
import { PANEL_SFX } from './panelSounds';
import { TERMINAL_SFX } from './terminalSounds';
import { MASK_SFX } from './maskSounds';
import { horn, previewPass } from './trafficAudio';
import { TYRE_SFX } from './tyreSounds';

const FEEDBACK_FILES = import.meta.glob<string>('../../assets/sounds/feedback/*.ogg', { eager: true, query: '?url', import: 'default' });

function sampleOrFallback(
  id: string,
  fallback: (ctx: BaseAudioContext, out: AudioNode, t0: number) => void,
  gain = 0.8,
): Pick<SfxDef, 'load' | 'render'> {
  const url = FEEDBACK_FILES[`../../assets/sounds/feedback/${id}.ogg`];
  let buffer: AudioBuffer | undefined;
  return {
    load: url
      ? async (ctx) => {
          try {
            const res = await fetch(url);
            if (!res.ok) return;
            buffer = await ctx.decodeAudioData(await res.arrayBuffer());
          } catch {
            buffer = undefined; // keep procedural fallback if decode fails
          }
        }
      : undefined,
    render: (ctx, out, t0) => {
      if (!buffer) {
        fallback(ctx, out, t0);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.97 + Math.random() * 0.06;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g).connect(out);
      src.start(t0);
    },
  };
}

export interface SfxDef {
  description: string;
  /** Total length including tail, used to size offline renders */
  durationSec: number;
  render: (ctx: BaseAudioContext, out: AudioNode, t0: number) => void;
  /** For sounds kept in files: fetches them. `render` is silent until this is done. */
  load?: (ctx: BaseAudioContext) => Promise<void>;
}

function envGain(ctx: BaseAudioContext, out: AudioNode, t0: number, attack: number, peak: number, release: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + release);
  g.connect(out);
  return g;
}

function tone(ctx: BaseAudioContext, out: AudioNode, type: OscillatorType, freq: number, t0: number, attack: number, peak: number, release: number): OscillatorNode {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  osc.connect(envGain(ctx, out, t0, attack, peak, release));
  osc.start(t0);
  osc.stop(t0 + attack + release + 0.02);
  return osc;
}

const loadChase = (ctx: BaseAudioContext) => Promise.all([loadCarSounds(ctx), SFX_BANK.gem_bell.load?.(ctx)]).then(() => undefined);
/** What the two-way bus does (#805): the same noisy chase, with the alarm pushing it down or not */
function alarmOverChase(ducked: boolean) {
  return (ctx: BaseAudioContext, out: AudioNode, t0: number) => {
    const bus = new SfxBus(ctx, out);
    for (const [at, id] of [[0.9, 'car_scrape'], [3.3, 'car_skid'], [5.2, 'car_crash']] as const) SFX_BANK[id].render(ctx, bus.effects, t0 + at);
    SFX_BANK.gem_bell.render(ctx, bus.critical, t0 + 2);
    if (ducked) bus.duck(SFX_BANK.gem_bell.durationSec, 0.8, t0 + 2);
  };
}

/** Short burst of filtered white noise (thuds, scuffs, cash-drawer rattle). */
function noise(ctx: BaseAudioContext, out: AudioNode, t0: number, dur: number, filter: BiquadFilterType, freq: number, peak: number, q = 0.8): void {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 1234567;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (seed / 0x3fffffff - 1) * (1 - i / len);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f).connect(envGain(ctx, out, t0, 0.003, peak, dur));
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/** A roll-up door's run: motor, one rattle per slat (quickening as it opens, slowing as it shuts) and the end stop. */
function rollupDoor(ctx: BaseAudioContext, out: AudioNode, t0: number, run: number, dir: 1 | -1): void {
  const motor = ctx.createGain(); // steady while it runs, then cuts out at the stop
  motor.gain.setValueAtTime(0, t0);
  motor.gain.linearRampToValueAtTime(1, t0 + 0.1);
  motor.gain.setValueAtTime(1, t0 + run - 0.05);
  motor.gain.linearRampToValueAtTime(0, t0 + run + 0.05);
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = 520;
  motor.connect(muffle).connect(out);
  for (const [f, g] of [[58, 0.12], [117, 0.07]]) {
    const osc = ctx.createOscillator();
    const level = ctx.createGain();
    level.gain.value = g;
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f, t0);
    osc.frequency.linearRampToValueAtTime(f * (dir > 0 ? 1.25 : 0.85), t0 + run);
    osc.connect(level).connect(motor);
    osc.start(t0);
    osc.stop(t0 + run + 0.06);
  }
  const slats = 15;
  for (let i = 0; i < slats; i++) {
    const t = t0 + run * (i / slats) ** (dir > 0 ? 0.85 : 1.1);
    noise(ctx, out, t, 0.11, 'bandpass', 900 + ((i * 7) % 5) * 170, 0.7, 1.4);
    noise(ctx, out, t + 0.02, 0.05, 'bandpass', 2700 + ((i * 3) % 4) * 220, 0.4, 2.5);
  }
  const thud = tone(ctx, out, 'sine', dir > 0 ? 120 : 92, t0 + run, 0.004, dir > 0 ? 0.3 : 0.5, 0.3);
  thud.frequency.exponentialRampToValueAtTime(44, t0 + run + 0.2);
  noise(ctx, out, t0 + run, 0.14, 'lowpass', dir > 0 ? 1300 : 700, 0.4);
}

/** A hand on a push bar and the leaf giving way: a soft clunk, a hinge creak and the air moving */
function pushDoor(ctx: BaseAudioContext, out: AudioNode, t0: number, weight: number): void {
  noise(ctx, out, t0, 0.05, 'bandpass', 1500 / weight, 0.5, 1.2); // bar going in
  const clunk = tone(ctx, out, 'sine', 170 / weight, t0 + 0.01, 0.003, 0.32 * weight, 0.12);
  clunk.frequency.exponentialRampToValueAtTime(80 / weight, t0 + 0.1);
  noise(ctx, out, t0 + 0.05, 0.4, 'lowpass', 520, 0.16 * weight); // air
  const creak = tone(ctx, out, 'triangle', 310 / weight, t0 + 0.09, 0.05, 0.035, 0.24);
  creak.frequency.linearRampToValueAtTime(390 / weight, t0 + 0.3);
}

/** Weight landing, shoulders a moment after hips, and one drag of cloth. Muffled, or it turns into a drum. */
function bodyThud(ctx: BaseAudioContext, out: AudioNode, t0: number, level: number): void {
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = 900;
  muffle.Q.value = 0.5;
  muffle.connect(out);
  tone(ctx, muffle, 'sine', 74, t0, 0.012, 0.5 * level, 0.2).frequency.linearRampToValueAtTime(62, t0 + 0.2);
  noise(ctx, muffle, t0, 0.2, 'lowpass', 260, 1.5 * level, 0.6);
  noise(ctx, muffle, t0 + 0.06, 0.22, 'lowpass', 180, 1.3 * level, 0.6);
  noise(ctx, muffle, t0 + 0.02, 0.34, 'bandpass', 620, 0.5 * level, 0.5);
}

/** Each vehicle's engine from starting up to pulling away and stopping, for listening; the game runs them live (engineAudio.ts) */
const ENGINE_PREVIEWS: Record<string, SfxDef> = Object.fromEntries(Object.values(VEHICLE_ARCHETYPES).map(({ id, name, maxSpeed }) => [`engine_${id}`, {
  description: `${name}: starts, idles, pulls away through the gears, lifts off and stops`,
  durationSec: PREVIEW_SEC,
  render: previewEngine(id, maxSpeed),
}]));

export const SFX_BANK: Record<string, SfxDef> = {
  ...CANVAS_SFX,
  ...LOCK_SFX,
  ...FISHING_SFX,
  ...ROULETTE_SFX,
  ...TYRE_SFX,
  traffic_pass: { description: 'Civilian sedan accelerating past the listener', durationSec: 8.2, render: previewPass },
  traffic_horn: { description: 'Short two-tone civilian horn', durationSec: 0.3, render: horn },
  car_horn: { description: 'Your own car horn held at [F]: a short toot, then a long one (#782)', durationSec: 1.8, load: loadCarSounds, render: previewOwn('horn') },
  car_skid: { description: 'Your tyres sliding, from a hard slide dying away (#782)', durationSec: 2.0, load: loadCarSounds, render: previewOwn('skid') },
  car_crash: { description: 'A hard crash into a wall: thump, crumpling metal, bits falling (#782)', durationSec: 1.6, load: loadCarSounds, render: (ctx, out, t0) => crash(ctx, out, t0, 0.9) },
  car_crash_light: { description: 'A light knock into a wall (#782)', durationSec: 0.9, load: loadCarSounds, render: (ctx, out, t0) => crash(ctx, out, t0, 0.2) },
  car_scrape: { description: 'Your car grinding along a wall for two seconds, after a light knock (#805)', durationSec: 2.8, load: loadCarSounds, render: previewScrape },
  near_miss: { description: 'The rush of air as you shoot past a car without touching it (#805)', durationSec: 0.65, render: whoosh },
  alarm_over_chase: { description: 'Preview: a scrape, a skid and a crash, with an alarm bell from 2 to 4.3 s that pushes them down 4 dB (#805)', durationSec: 6.5, load: loadChase, render: alarmOverChase(true) },
  alarm_over_chase_flat: { description: 'Preview: the same without the push (#805)', durationSec: 6.5, load: loadChase, render: alarmOverChase(false) },
  friend_car_pass: { description: "A friend's car 6 m away: honks coming in, slides past and hits a wall 30 m off (#782)", durationSec: 7.6, load: loadCarSounds, render: previewFriendPass() },
  friend_car_pass_far: { description: 'The same friend, 40 m away (#782)', durationSec: 7.6, load: loadCarSounds, render: previewFriendPass(40) },
  ui_click: {
    description: 'Short neon UI blip for HUD buttons and phone menus',
    durationSec: 0.12,
    render: (ctx, out, t0) => {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      lp.connect(out);
      tone(ctx, lp, 'square', 1760, t0, 0.002, 0.25, 0.06);
    },
  },
  // The menu sounds (render/menuFeel.ts) are one family: a dry plastic key with a low body, all on G. Opening goes up, closing comes back down.
  ui_open: {
    description: 'A menu opens: plastic click, then a soft step up',
    durationSec: 0.2,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.018, 'bandpass', 2400, 0.3, 1.2);
      tone(ctx, out, 'triangle', 392, t0, 0.003, 0.22, 0.06); // G4
      tone(ctx, out, 'triangle', 587.3, t0 + 0.045, 0.004, 0.22, 0.12); // D5
    },
  },
  ui_close: {
    description: 'A menu closes: the same step, down',
    durationSec: 0.17,
    render: (ctx, out, t0) => {
      tone(ctx, out, 'triangle', 587.3, t0, 0.003, 0.18, 0.05);
      tone(ctx, out, 'triangle', 392, t0 + 0.04, 0.004, 0.2, 0.1);
      noise(ctx, out, t0 + 0.04, 0.02, 'bandpass', 1500, 0.26, 1.2);
    },
  },
  ui_tap: {
    description: 'A menu button goes down: short dry key, never quite the same pitch twice',
    durationSec: 0.07,
    render: (ctx, out, t0) => {
      const vary = 0.96 + Math.random() * 0.08;
      noise(ctx, out, t0, 0.014, 'bandpass', 3000 * vary, 0.34, 1.4);
      const body = tone(ctx, out, 'sine', 392 * vary, t0, 0.002, 0.26, 0.045);
      body.frequency.exponentialRampToValueAtTime(262 * vary, t0 + 0.04);
    },
  },
  ui_deny: {
    description: 'A menu says no: two low dull knocks',
    durationSec: 0.24,
    render: (ctx, out, t0) => {
      for (const at of [0, 0.09]) {
        tone(ctx, out, 'triangle', 147, t0 + at, 0.003, 0.4, 0.08); // D3
        noise(ctx, out, t0 + at, 0.03, 'lowpass', 500, 0.3);
      }
    },
  },
  ui_paid: {
    description: 'Money paid from a menu: a note counted off, then a settled low G',
    durationSec: 0.3,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.05, 'bandpass', 3800, 0.24, 0.8);
      noise(ctx, out, t0 + 0.06, 0.05, 'bandpass', 3200, 0.2, 0.8);
      tone(ctx, out, 'triangle', 784, t0 + 0.1, 0.004, 0.2, 0.07); // G5
      tone(ctx, out, 'triangle', 392, t0 + 0.1, 0.004, 0.24, 0.16); // G4
    },
  },
  cash_in: {
    description: 'Two-note coin chime when dirty or clean cash lands in the wallet',
    durationSec: 0.75,
    render: (ctx, out, t0) => {
      tone(ctx, out, 'triangle', 1318.5, t0, 0.004, 0.45, 0.22); // E6
      tone(ctx, out, 'triangle', 1975.5, t0 + 0.09, 0.004, 0.4, 0.55); // B6
      tone(ctx, out, 'sine', 3951, t0 + 0.09, 0.002, 0.08, 0.3); // shimmer overtone
    },
  },
  item_pickup: {
    description: 'Soft grab when the player lifts an item: cardboard scuff plus a short rising blip',
    durationSec: 0.3,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.12, 'bandpass', 1400, 0.32, 0.9);
      const osc = tone(ctx, out, 'triangle', 520, t0 + 0.02, 0.006, 0.16, 0.12);
      osc.frequency.exponentialRampToValueAtTime(880, t0 + 0.12);
    },
  },
  trunk_load: {
    description: 'Heavy cargo thump as a crate lands in a trunk or van hold',
    durationSec: 0.45,
    render: (ctx, out, t0) => {
      const osc = tone(ctx, out, 'sine', 140, t0, 0.004, 0.75, 0.3);
      osc.frequency.exponentialRampToValueAtTime(52, t0 + 0.22);
      noise(ctx, out, t0, 0.16, 'lowpass', 700, 0.5);
      noise(ctx, out, t0 + 0.05, 0.09, 'bandpass', 2600, 0.08, 1.4); // wood creak tick
    },
  },
  payout_register: {
    description: 'Cash-register ka-ching for a job payout: drawer rattle, bell and a bright two-note chime',
    durationSec: 1.3,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.09, 'bandpass', 3200, 0.22, 1.2); // key clack
      noise(ctx, out, t0 + 0.08, 0.18, 'lowpass', 900, 0.3); // drawer slide
      tone(ctx, out, 'triangle', 2093, t0 + 0.12, 0.003, 0.32, 0.9); // bell C7
      tone(ctx, out, 'sine', 4186, t0 + 0.12, 0.002, 0.1, 0.5);
      tone(ctx, out, 'triangle', 1318.5, t0 + 0.26, 0.004, 0.34, 0.35); // E6
      tone(ctx, out, 'triangle', 1975.5, t0 + 0.35, 0.004, 0.3, 0.8); // B6
    },
  },
  elevator_ride: {
    description: 'Elevator under way: a relay clunk, a low motor hum that rises and settles, and a tick for each floor passed',
    durationSec: 1.6,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.07, 'lowpass', 520, 0.45);
      for (const [f, g] of [[58, 0.3], [116, 0.12], [174, 0.05]]) {
        const osc = tone(ctx, out, 'sine', f, t0 + 0.03, 0.3, g, 1.15);
        osc.frequency.linearRampToValueAtTime(f * 1.25, t0 + 0.55);
        osc.frequency.linearRampToValueAtTime(f, t0 + 1.4);
      }
      for (let i = 0; i < 6; i++) noise(ctx, out, t0 + 0.25 + i * 0.19, 0.02, 'bandpass', 1900, 0.09, 2);
    },
  },
  elevator_chime: {
    description: 'Elevator arrival: one soft, round bell, then the doors rolling back',
    durationSec: 1.6,
    render: (ctx, out, t0) => {
      tone(ctx, out, 'sine', 880, t0, 0.004, 0.26, 1.2);
      tone(ctx, out, 'sine', 1760, t0, 0.003, 0.07, 0.6);
      tone(ctx, out, 'sine', 2427, t0, 0.002, 0.03, 0.25);
      noise(ctx, out, t0 + 0.3, 0.65, 'lowpass', 620, 0.16);
      noise(ctx, out, t0 + 0.93, 0.06, 'lowpass', 380, 0.35);
    },
  },
  garage_door_open: {
    description: 'Roll-up garage door opening: a real motor and rattling panels, then the same thud as the closing as it stops at the top',
    durationSec: 2.5,
    ...sampleOrFallback('garage_door_open', (ctx, out, t0) => rollupDoor(ctx, out, t0, 1.55, 1), 0.75),
  },
  garage_door_close: {
    description: 'Roll-up garage door closing: a real motor and rattling panels, then a thud on the concrete',
    durationSec: 3.1,
    ...sampleOrFallback('garage_door_close', (ctx, out, t0) => rollupDoor(ctx, out, t0, 2.15, -1), 0.75),
  },
  shop_glass: {
    description: 'Shop pane breaking, followed by shards scattering on paving',
    durationSec: 1.6,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.09, 'bandpass', 980, 0.82);
      noise(ctx, out, t0+0.012, 0.39, 'highpass', 3200, 0.41);
      for (let i=0; i<44; i++) {
        const f = 1350 + i*2381%5900;
        const at = t0 + 0.018 + (i/44)**2 * 1.12;
        const gain = 0.105 * (1-i/50);
        tone(ctx, out, 'sine', f, at, 0.001, gain, 0.13+i%5*0.04);
        tone(ctx, out, 'sine', f*1.51, at, 0.001, gain*0.37, 0.08);
        if (i%3 === 0) noise(ctx, out, at, 0.033, 'bandpass', f, gain*2);
      }
    },
  },
  shop_door_push: {
    description: 'Pushing through a glass shop door: the bar clunks, the hinge gives and a small brass bell jingles overhead',
    durationSec: 1.3,
    render: (ctx, out, t0) => {
      pushDoor(ctx, out, t0, 1);
      for (const [at, f, g] of [[0.1, 2350, 0.11], [0.24, 2420, 0.08], [0.41, 2350, 0.045]]) {
        tone(ctx, out, 'sine', f, t0 + at, 0.002, g, 0.75);
        tone(ctx, out, 'sine', f * 2.76, t0 + at, 0.001, g * 0.35, 0.22); // a bell's clang is not a whole multiple
      }
    },
  },
  swing_door_push: {
    description: 'Pushing through a heavy public-building door: a deep bar clunk, a low creak and a push of air',
    durationSec: 0.55,
    render: (ctx, out, t0) => pushDoor(ctx, out, t0, 1.5),
  },
  swing_door_shut: {
    description: 'A sprung door settling shut: a soft double bump of rubber against the frame',
    durationSec: 0.35,
    render: (ctx, out, t0) => {
      for (const [at, g] of [[0, 0.3], [0.11, 0.13]]) {
        const bump = tone(ctx, out, 'sine', 130, t0 + at, 0.003, g, 0.12);
        bump.frequency.exponentialRampToValueAtTime(62, t0 + at + 0.09);
        noise(ctx, out, t0 + at, 0.07, 'lowpass', 800, g * 0.9);
      }
    },
  },
  hangar_door_slide: {
    description: 'Heavy hangar door panels rolling along a steel track, ending in a low boom against the stops',
    durationSec: 3.7,
    render: (ctx, out, t0) => {
      for (let i = 0; i < 22; i++) noise(ctx, out, t0 + i * 0.135, 0.2, 'lowpass', 320 + (i % 3) * 80, 0.75); // rollers
      for (let i = 0; i < 9; i++) noise(ctx, out, t0 + 0.1 + i * 0.33, 0.07, 'bandpass', 1500 + (i % 4) * 260, 0.6, 3); // rail joints
      const boom = tone(ctx, out, 'sine', 96, t0 + 3, 0.005, 0.5, 0.55);
      boom.frequency.exponentialRampToValueAtTime(38, t0 + 3.4);
      noise(ctx, out, t0 + 3, 0.3, 'lowpass', 600, 0.4);
    },
  },
  ...GUN_SFX,
  ...ENGINE_PREVIEWS,
  ...HEIST_SFX,
  ...BENCH_SFX,
  ...TOW_SFX,
  ...PANEL_SFX,
  ...TERMINAL_SFX,
  ...MASK_SFX,
  ...FOOTSTEP_SFX,
  ...FOOTSTEP_PREVIEWS,
  ...FRIEND_STEP_PREVIEWS,
  hit_marker: {
    description: 'Hit confirmation tick when a shot lands on a person',
    durationSec: 0.12,
    render: (ctx, out, t0) => {
      tone(ctx, out, 'triangle', 1900, t0, 0.001, 0.28, 0.06);
      noise(ctx, out, t0, 0.03, 'bandpass', 3400, 0.18, 2);
    },
  },
  body_thud: {
    description: 'A body hitting the ground: a dull low thump with a scuff of cloth',
    durationSec: 0.4,
    render: (ctx, out, t0) => bodyThud(ctx, out, t0, 1),
  },
  body_hit_car: {
    description: 'A car striking someone: a dull thump with a short hollow knock of the bonnet panel',
    durationSec: 0.4,
    render: (ctx, out, t0) => {
      bodyThud(ctx, out, t0, 0.85);
      noise(ctx, out, t0, 0.03, 'bandpass', 950, 0.4, 0.9); // the panel giving
      for (const [f, level, ring] of [[188, 0.26, 0.24], [317, 0.15, 0.17], [521, 0.07, 0.11]]) {
        const panel = tone(ctx, out, 'triangle', f, t0 + 0.004, 0.003, level, ring);
        panel.frequency.exponentialRampToValueAtTime(f * 0.86, t0 + 0.1);
      }
    },
  },
  siren_wail: {
    description: 'Harbor police siren wail (one up-down sweep) heard when heat rises',
    durationSec: 1.7,
    render: (ctx, out, t0) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, t0);
      osc.frequency.linearRampToValueAtTime(1380, t0 + 0.75);
      osc.frequency.linearRampToValueAtTime(620, t0 + 1.5);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.08);
      g.gain.setValueAtTime(0.35, t0 + 1.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.65);
      osc.connect(bp).connect(g).connect(out);
      osc.start(t0);
      osc.stop(t0 + 1.7);
    },
  },
  glass_rattle: {
    description: 'Glass vials rattling inside an organ cooler on a bumpy turn or knock',
    durationSec: 0.36,
    ...sampleOrFallback('glass_rattle', (ctx, out, t0) => {
      noise(ctx, out, t0, 0.14, 'bandpass', 3600, 0.22, 1.8);
      for (const [at, f, g] of [[0, 2900, 0.18], [0.045, 3450, 0.14], [0.095, 2680, 0.11], [0.155, 3720, 0.08]]) {
        tone(ctx, out, 'sine', f, t0 + at, 0.001, g, 0.09);
        tone(ctx, out, 'sine', f * 1.48, t0 + at, 0.001, g * 0.35, 0.05);
      }
    }, 0.8),
  },
  cargo_thud: {
    description: 'Heavy freight pallet shifting and thumping inside a truck bed on impact',
    durationSec: 0.32,
    ...sampleOrFallback('cargo_thud', (ctx, out, t0) => {
      const thump = tone(ctx, out, 'sine', 112, t0, 0.003, 0.38, 0.16);
      thump.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
      noise(ctx, out, t0, 0.11, 'lowpass', 540, 0.28, 0.9);
      noise(ctx, out, t0 + 0.04, 0.08, 'bandpass', 1180, 0.14, 1.5);
    }, 0.85),
  },
  cctv_break: {
    description: 'A security camera shot out: the lens breaks, its circuits fizzle and the power dies away',
    durationSec: 1.75,
    ...sampleOrFallback('cctv_break', (ctx, out, t0) => {
      noise(ctx, out, t0, 0.12, 'highpass', 3200, 0.5);
      for (const at of [0.05, 0.13, 0.2, 0.34, 0.41, 0.6]) noise(ctx, out, t0 + at, 0.05, 'bandpass', 2400, 0.35, 1.2);
      tone(ctx, out, 'sawtooth', 120, t0 + 0.04, 0.004, 0.12, 0.7);
    }, 1),
  },
  trial_light: {
    description: 'A start light comes on: a heavy relay and a short low buzzer',
    durationSec: 0.32,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.02, 'bandpass', 1800, 0.4, 1.4);
      tone(ctx, out, 'square', 220, t0, 0.004, 0.13, 0.22);
      tone(ctx, out, 'triangle', 440, t0, 0.004, 0.2, 0.2);
    },
  },
  trial_go: {
    description: 'Lights out: the same buzzer an octave up, and longer',
    durationSec: 0.75,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.02, 'bandpass', 2400, 0.4, 1.4);
      tone(ctx, out, 'square', 440, t0, 0.004, 0.15, 0.6);
      tone(ctx, out, 'triangle', 880, t0, 0.004, 0.22, 0.55);
    },
  },
  trial_gate: {
    description: 'Through a gate: a flag snaps past and a small bright bell',
    durationSec: 0.4,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.07, 'bandpass', 900, 0.34, 0.7);
      tone(ctx, out, 'sine', 1046.5, t0 + 0.02, 0.003, 0.22, 0.3);
      tone(ctx, out, 'sine', 2093, t0 + 0.02, 0.003, 0.07, 0.16);
    },
  },
  trial_medal: {
    description: 'A medal: three rising brass notes, the last one held',
    durationSec: 1.3,
    render: (ctx, out, t0) => {
      for (const [at, f, hold] of [[0, 392, 0.13], [0.13, 523.25, 0.13], [0.26, 784, 0.85]]) {
        tone(ctx, out, 'sawtooth', f, t0 + at, 0.012, 0.09, hold);
        tone(ctx, out, 'triangle', f, t0 + at, 0.01, 0.2, hold);
        tone(ctx, out, 'triangle', f * 1.5, t0 + at, 0.014, 0.05, hold);
      }
    },
  },
  smooth_chime: {
    description: 'Warm two-note chime confirming a clean, undamaged, on-time delivery',
    durationSec: 0.65,
    ...sampleOrFallback('smooth_chime', (ctx, out, t0) => {
      // C5 -> E5 major third with soft electric-piano harmonic
      for (const [at, f, g, tail] of [[0, 523.25, 0.2, 0.28], [0.11, 659.25, 0.22, 0.32]]) {
        tone(ctx, out, 'sine', f, t0 + at, 0.004, g, tail);
        tone(ctx, out, 'triangle', f * 2, t0 + at, 0.003, g * 0.28, tail * 0.6);
      }
    }, 0.8),
  },
  taxi_jolt: {
    description: 'A cab passenger jolted: the seat springs knock, then two muted notes fall',
    durationSec: 0.45,
    render: (ctx, out, t0) => {
      const seat = tone(ctx, out, 'sine', 150, t0, 0.003, 0.55, 0.12);
      seat.frequency.exponentialRampToValueAtTime(62, t0 + 0.1);
      noise(ctx, out, t0, 0.05, 'bandpass', 700, 0.3, 1.2);
      // A4 down to E flat 4, an uneasy interval
      for (const [at, f, g] of [[0.05, 440, 0.46], [0.18, 311.1, 0.52]]) {
        const note = tone(ctx, out, 'triangle', f, t0 + at, 0.004, g, 0.21);
        note.frequency.exponentialRampToValueAtTime(f * 0.94, t0 + at + 0.13);
        for (const [k, level] of [[2, 0.35], [4, 0.3]]) tone(ctx, out, 'sine', f * k, t0 + at, 0.003, g * level, 0.12); // to be heard over an engine
      }
    },
  },
  taxi_smooth_fare: {
    description: 'A comfortable fare paid: a warm electric-piano run up to a held, ringing top note',
    durationSec: 1.2,
    render: (ctx, out, t0) => {
      // F4 A4 C5 F5 over a soft low F
      tone(ctx, out, 'sine', 174.6, t0, 0.02, 0.24, 0.8);
      for (const [at, f, g, tail] of [[0, 349.2, 0.25, 0.45], [0.09, 440, 0.25, 0.5], [0.18, 523.25, 0.25, 0.6], [0.29, 698.5, 0.31, 0.85]]) {
        tone(ctx, out, 'sine', f, t0 + at, 0.006, g, tail);
        tone(ctx, out, 'triangle', f * 2, t0 + at, 0.004, g * 0.22, tail * 0.45);
        tone(ctx, out, 'sine', f * 4, t0 + at, 0.002, g * 0.1, 0.09); // the tine being struck
      }
    },
  },
  order_handoff: {
    description: 'A street order handed over: a latch click and two crisp pager pips',
    durationSec: 0.4,
    render: (ctx, out, t0) => {
      noise(ctx, out, t0, 0.018, 'highpass', 2400, 0.3, 0.8);
      for (const [at, f, tail] of [[0.05, 1567.98, 0.07], [0.15, 2093, 0.19]]) {
        tone(ctx, out, 'triangle', f, t0 + at, 0.002, 0.52, tail);
        tone(ctx, out, 'sine', f * 2, t0 + at, 0.002, 0.08, tail * 0.7);
      }
    },
  },
};

/** Play a registered sound live (for gameplay wiring) */
export function playSfx(ctx: AudioContext, id: keyof typeof SFX_BANK | string, out: AudioNode = ctx.destination): void {
  const def = SFX_BANK[id];
  if (!def) throw new Error(`Unknown sfx id: ${id}`);
  def.render(ctx, out, ctx.currentTime + 0.005);
}
