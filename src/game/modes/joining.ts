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

const CODE_KEY = 'hh-crew-code';
const CREW_KEY = 'hh-crew-key';
const CODE_MAX = 12;

export const cleanCode = (raw: string): string => raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, CODE_MAX);

const invitedCode = (hash: string): string => cleanCode(new URLSearchParams(hash.replace(/^#/, '')).get('code') ?? '');

/** The crew code from an invite link (`#code=...`, which browsers never send to a server), or the one used last time */
export const knownCode = (hash: string): string => invitedCode(hash) || savedCode();

function savedCode(): string {
  try {
    return cleanCode(localStorage.getItem(CODE_KEY) ?? '');
  } catch {
    return '';
  }
}

/**
 * The other code to try once when the server didn't know `code`: an old invite link must not lock out a browser that
 * still has the right one. Null when `code` isn't the link's, so a mistyped code is just wrong.
 */
export function spareCode(code: string, hash: string): string | null {
  const saved = savedCode();
  return code === invitedCode(hash) && saved.length >= 4 && saved !== code ? saved : null;
}

export function saveCode(code: string): void {
  try {
    localStorage.setItem(CODE_KEY, code);
  } catch {
    // they can type it again
  }
}

/**
 * How the crew server knows this browser again: a secret only it ever sees. `player` tells two players in one browser
 * apart, for testing (`?bay=2`).
 */
export function crewKey(player = ''): string {
  const name = player ? `${CREW_KEY}-${player}` : CREW_KEY;
  try {
    const kept = localStorage.getItem(name);
    if (kept && /^[a-f0-9]{32}$/.test(kept)) return kept;
  } catch {
    // no storage: a new player on every visit
  }
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    localStorage.setItem(name, key);
  } catch {
    // as above
  }
  return key;
}

/** Whether the address is a crew server: null when it still hasn't said after a few tries (a slow line, or it is just starting) */
export async function findCrewServer(ask: () => Promise<Pick<Response, 'ok' | 'status' | 'text'>>, pauseMs = 1000): Promise<boolean | null> {
  for (let tries = 0; tries < 3; tries++) {
    if (tries) await new Promise((done) => setTimeout(done, pauseMs));
    try {
      const answer = await ask();
      if (answer.status >= 500) continue;
      const said = await answer.text();
      return answer.ok && isCrewServer(said);
    } catch {
      // no answer: ask again
    }
  }
  return null;
}

function isCrewServer(said: string): boolean {
  try {
    return Number(JSON.parse(said)?.crew) > 0;
  } catch {
    return false; // a page: only the game's files live here
  }
}
