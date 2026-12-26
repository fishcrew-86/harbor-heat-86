/** Who sees the join screen, and the name they pick on it (#563). Kept free of game code: it runs before the game has loaded. */

/**
 * Automated pages (captures, recordings, tests) go straight into the game. `?join=1` shows the join screen anyway,
 * `?join=0` always skips it.
 */
export function wantsJoinScreen(params: URLSearchParams, automated: boolean): boolean {
  const join = params.get('join');
  if (join !== null) return join === '1';
  return !automated && !['paused', 'hideHud', 'verifyTarget'].some((p) => params.has(p));
}

export const NAME_MAX = 16;
/** What the join screen says you'll be called if you leave the name empty */
export const NO_NAME = 'Runner';
const NAME_KEY = 'hh-name';

/** One line of plain text, or '' for no name */
export function cleanName(raw: string): string {
  return Array.from(raw.replace(/[\p{C}\s]+/gu, ' ').trim()).slice(0, NAME_MAX).join('').trim();
}

export function savedName(): string {
  try {
    return cleanName(localStorage.getItem(NAME_KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // the name still counts for this visit
  }
}

/** They have been in the game in this browser before (the HUD counts visits) */
export function hasPlayed(): boolean {
  try {
    return Number(localStorage.getItem('hh-sessions')) > 0;
  } catch {
    return false;
  }
}
