import type { GunItemKind } from '../data/types';
import type { SfxDef } from './sfxBank';

/**
 * Gun sounds (#369): short files cut from public-domain recordings by art/sounds/guns.py. Each has a few takes;
 * a play picks one at random, never the last one, at a slightly different pitch, so a burst never loops.
 */
const FILES = import.meta.glob<string>('../../assets/sounds/guns/*.ogg', { eager: true, query: '?url', import: 'default' });

const SOUNDS: Record<string, [description: string, durationSec: number]> = {
  shot_sidearm: ['9mm pistol: a sharp crack with a short slap off the street', 0.75],
  shot_smg: ['Compact SMG: a light, bright crack', 0.5],
  shot_bolt_rifle: ['Bolt-action rifle: a hard crack and a long roll down the street', 2.1],
  shot_shotgun: ['Pump shotgun: a wide, heavy boom', 1.5],
  shot_assault_rifle: ['Assault rifle: a loud crack with weight behind it', 0.75],
  shot_machine_gun: ['Belt-fed machine gun: a deep pounding shot', 0.8],
  quiet_sidearm: ['Suppressed 9mm: a crisp, tight shot, then the slide as a second hit', 0.34],
  quiet_smg: ['Suppressed SMG: one hushed breath of gas, the action far below', 0.22],
  quiet_bolt_rifle: ['Suppressed bolt-action rifle: a crisp, dense snap with little echo', 0.6],
  gun_dry: ['Empty gun: one dry click', 0.12],
  gun_mag_out: ['Magazine released and pulled out', 0.36],
  gun_mag_in: ['Magazine pushed home until it locks', 0.42],
  gun_slide: ['Slide or charging handle pulled back and let go', 0.45],
  gun_bolt_open: ['Rifle bolt lifted and drawn back', 0.5],
  gun_bolt_close: ['Rifle bolt pushed forward and turned down', 0.5],
  gun_pump: ['Shotgun pump racked back and forward', 0.55],
  gun_round_in: ['One round or shell pressed in with the thumb', 0.22],
  gun_cover: ['Machine gun feed cover slapped open or shut', 0.4],
  gun_belt: ['A belt of rounds laid into the machine gun', 0.65],
  gun_suppressor_on: ['Suppressor screwed on', 0.65],
  gun_suppressor_off: ['Suppressor unscrewed', 0.62],
};

const takes = new Map<string, AudioBuffer[]>();
const played = new Map<string, number>();

async function load(ctx: BaseAudioContext, id: string): Promise<void> {
  const urls = Object.keys(FILES).filter((path) => path.replace(/_\d+\.ogg$/, '').endsWith(`/${id}`)).map((path) => FILES[path]);
  takes.set(id, await Promise.all(urls.map(async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()))));
}

export const GUN_SFX: Record<string, SfxDef> = Object.fromEntries(
  Object.entries(SOUNDS).map(([id, [description, durationSec]]): [string, SfxDef] => [id, {
    description,
    durationSec,
    load: (ctx) => load(ctx, id),
    render: (ctx, out, t0) => {
      const buffers = takes.get(id);
      if (!buffers?.length) return; // still loading: silent rather than late
      const take = ((played.get(id) ?? 0) + 1 + Math.floor(Math.random() * (buffers.length - 1))) % buffers.length;
      played.set(id, take);
      const src = ctx.createBufferSource();
      src.buffer = buffers[take];
      src.playbackRate.value = 0.97 + Math.random() * 0.06;
      src.connect(out);
      src.start(t0);
    },
  }])
);

export const shotSfx = (gun: GunItemKind, suppressed: boolean): string => `${suppressed ? 'quiet' : 'shot'}_${gun}`;

/** A sound at a moment, in seconds from the shot or from the start of the reload */
export type GunCue = [sec: number, sfx: string];

/** Working the action by hand after a shot; it has to be over before the gun can fire again */
export const ACTION_CUES: Partial<Record<GunItemKind, GunCue[]>> = {
  bolt_rifle: [[0.42, 'gun_bolt_open'], [0.82, 'gun_bolt_close']],
  shotgun: [[0.3, 'gun_pump']],
};

/** Timed to each gun's `reloadSec`, ending as the gun is ready */
export const RELOAD_CUES: Record<GunItemKind, GunCue[]> = {
  sidearm: [[0.05, 'gun_mag_out'], [0.45, 'gun_mag_in'], [0.8, 'gun_slide']],
  smg: [[0.1, 'gun_mag_out'], [0.8, 'gun_mag_in'], [1.35, 'gun_slide']],
  bolt_rifle: [[0.1, 'gun_bolt_open'], [0.6, 'gun_round_in'], [0.85, 'gun_round_in'], [1.1, 'gun_round_in'], [1.35, 'gun_round_in'], [1.6, 'gun_round_in'], [1.9, 'gun_bolt_close']],
  shotgun: [[0.1, 'gun_round_in'], [0.43, 'gun_round_in'], [0.76, 'gun_round_in'], [1.09, 'gun_round_in'], [1.42, 'gun_round_in'], [1.75, 'gun_round_in'], [2.1, 'gun_pump']],
  assault_rifle: [[0.15, 'gun_mag_out'], [1.1, 'gun_mag_in'], [1.7, 'gun_slide']],
  machine_gun: [[0.2, 'gun_cover'], [0.9, 'gun_mag_out'], [1.7, 'gun_mag_in'], [2.3, 'gun_belt'], [3.3, 'gun_cover'], [3.95, 'gun_slide']],
};
