/** The player's own settings (#563): kept in this browser, never sent to anyone, and read live by the game. */
export interface GameSettings {
  /** 0..1 */
  volume: number;
  muted: boolean;
  /** Mouse speed, 1 = normal */
  mouseSpeed: number;
  invertY: boolean;
  /** Camera shake intensity, 0..1 (1 = full shake) */
  screenShake: number;
}

const KEY = 'hh-settings';
const DEFAULTS: GameSettings = { volume: 1, muted: false, mouseSpeed: 1, invertY: false, screenShake: 1 };
/** As far below normal as above it, so normal is the middle of the slider */
export const MOUSE_SPEED = { min: 1 / 3, max: 3 };

const within = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;

/** Anything missing or broken in the save falls back to its default */
export function loadSettings(): GameSettings {
  let raw: Partial<Record<keyof GameSettings, unknown>> = {};
  try {
    raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {};
  } catch {
    // unreadable: defaults
  }
  return {
    volume: within(raw.volume, 0, 1, DEFAULTS.volume),
    muted: raw.muted === true,
    mouseSpeed: within(raw.mouseSpeed, MOUSE_SPEED.min, MOUSE_SPEED.max, DEFAULTS.mouseSpeed),
    invertY: raw.invertY === true,
    screenShake: within(raw.screenShake, 0, 1, DEFAULTS.screenShake),
  };
}

export function saveSettings(settings: GameSettings): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(settings));
  } catch {
    // private browsing or a full disk: the setting still works until the page closes
  }
}
