/**
 * How big the HUD and menus are drawn. Their sizes are written for a 720p window. On a bigger one they used to stay that
 * many pixels, so on a 1440p screen the HUD's 10 px labels were half the size they are at 720p.
 */
export const INTERFACE_SIZES = [
  { value: '0.85', label: 'Small' },
  { value: '1', label: 'Normal' },
  { value: '1.2', label: 'Large' },
  { value: '1.4', label: 'Huge' },
] as const;
/** Up to this height the HUD keeps its compact 720p size (#648) */
const FULL_SIZE_H = 900;
const FULL_SIZE_W = 1600;
const MAX_SCALE = 2.4;
/** Narrower than this (after scaling) and the compass runs into the panels beside it */
const MIN_ROOM_W = 914;

/** The zoom for a window of this size, times the player's own setting */
export function interfaceScale(width: number, height: number, setting = 1): number {
  const auto = Math.max(1, Math.min(height / FULL_SIZE_H, width / FULL_SIZE_W, 2));
  const room = Math.max(1, width / MIN_ROOM_W);
  return Math.round(Math.min(auto * setting, room, MAX_SCALE) * 1000) / 1000;
}

let current = 1;
/** The zoom in use now, for code that places things in screen pixels */
export const currentInterfaceScale = (): number => current;

/** Sets the zoom that the HUD's and menus' styles read from --hh-scale */
export function applyInterfaceScale(setting: number): void {
  current = interfaceScale(window.innerWidth, window.innerHeight, setting);
  document.documentElement.style.setProperty('--hh-scale', String(current));
}
