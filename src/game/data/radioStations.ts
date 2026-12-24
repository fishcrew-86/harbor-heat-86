/** The radio's stations and their playlists (ADR-031). Prompts, seeds and model version per track: art/radio/tracks.json. */

export type StationId = 'synthwave' | 'freestyle' | 'rock';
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
  synthwave: { name: 'Neon Tide', freq: '88.6', tracks: [] },
  freestyle: { name: 'Hot Dock', freq: '96.2', tracks: [] },
  rock: { name: 'Breaker', freq: '103.9', tracks: [] },
};

/** The order [,] and [.] step through */
export const RADIO_DIAL: readonly RadioSetting[] = ['synthwave', 'freestyle', 'rock', 'off'];

export const isRadioSetting = (v: unknown): v is RadioSetting => RADIO_DIAL.includes(v as RadioSetting);
