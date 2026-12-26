/** The radio's stations and their playlists (ADR-031). Prompts, seeds and model version per track: art/radio/tracks.json. */

export type StationId = 'synthwave' | 'mix' | 'rock';
/** What a vehicle's radio is set to */
export type RadioSetting = StationId | 'off';

export interface RadioTrack {
  /** File name under the radio address: see RADIO_URL in audio/radioPlayer.ts */
  file: string;
  title: string;
  /** Exact length: everyone works out what is playing from it */
  sec: number;
}

export interface RadioStation {
  name: string;
  freq: string;
  tracks: readonly RadioTrack[];
}

export const RADIO_STATIONS: Record<StationId, RadioStation> = {
  synthwave: { name: 'Neon Tide', freq: '88.6', tracks: [
      { file: 'sw01.ogg', title: "Causeway Lights", sec: 113.906 },
      { file: 'sw03.ogg', title: "Pier 86", sec: 114.507 },
      { file: 'sw07.ogg', title: "Lighthouse Keeper", sec: 115.952 },
      { file: 'sw15.ogg', title: "Glass Harbor", sec: 115.199 },
      { file: 'sw10.ogg', title: "Fog Signal", sec: 113.348 },
      { file: 'sw11.ogg', title: "Chrome Alley", sec: 118.406 },
    ] },
  mix: { name: 'Hot Dock', freq: '96.2', tracks: [
      { file: 'sp02.ogg', title: "Second Glance", sec: 114.806 },
      { file: 'fk02.ogg', title: "Velvet Rope", sec: 115.106 },
      { file: 'it01.ogg', title: "Notte Marina", sec: 114.207 },
      { file: 'sp03.ogg', title: "Wrong Number", sec: 113.881 },
      { file: 'fk03.ogg', title: "After Midnight Special", sec: 118.906 },
      { file: 'it03.ogg', title: "Cuore di Neon", sec: 116.406 },
      { file: 'sp04.ogg', title: "Black Tie Affair", sec: 114.951 },
      { file: 'fk04.ogg', title: "Silk Shirt", sec: 114.707 },
      { file: 'it04.ogg', title: "Last Dance in Rimini", sec: 118.902 },
      { file: 'sp05.ogg', title: "Cold Champagne", sec: 114.767 },
      { file: 'fk05.ogg', title: "Corner Booth", sec: 117.507 },
      { file: 'it05.ogg', title: "Midnight Regatta", sec: 114.51 },
    ] },
  rock: { name: 'Breaker', freq: '103.9', tracks: [
      { file: 'rk01.ogg', title: "Breaker", sec: 113.306 },
      { file: 'rk04.ogg', title: "Long Way Home", sec: 115.94 },
      { file: 'rk05.ogg', title: "Dry Dock", sec: 118.806 },
      { file: 'rk14.ogg', title: "Golden Hour Getaway", sec: 118.782 },
      { file: 'rk07.ogg', title: "Storm Warning", sec: 116.566 },
      { file: 'rk11.ogg', title: "Night Shift", sec: 115.5 },
    ] },
};

/** The order [,] and [.] step through */
export const RADIO_DIAL: readonly RadioSetting[] = ['synthwave', 'mix', 'rock', 'off'];

export const isRadioSetting = (v: unknown): v is RadioSetting => RADIO_DIAL.includes(v as RadioSetting);
