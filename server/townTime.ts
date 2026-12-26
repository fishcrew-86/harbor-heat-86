import type { CrewRoomSave } from './types';

const DAY = 24 * 3600;
/** A new day starts at 06:00, as in the games */
const DAWN = 6 * 3600;
/** Real seconds a day in town lasts, as in the games (career `dayLengthSec`) */
export const TOWN_DAY_SEC = 360;
/** A server that is back this soon was only restarting: the town's time ran on, as it did in everyone's game */
const RESTART_MS = 10 * 60_000;

/**
 * The town's own clock (ADR-025): it runs as long as the server does, with or without players. It lives in the save as
 * `townClockSec`, the time of day in seconds since midnight, and `dayNumber`.
 */
export class TownTime {
  private at: number;

  constructor(private readonly save: Pick<CrewRoomSave, 'townClockSec' | 'dayNumber' | 'updatedAtMs'>, private readonly now: () => number) {
    if (!(save.townClockSec >= 0 && save.townClockSec < DAY)) save.townClockSec = DAY / 2;
    if (!(Number.isInteger(save.dayNumber) && save.dayNumber >= 1)) save.dayNumber = 1;
    const away = now() - save.updatedAtMs;
    this.at = away >= 0 && away < RESTART_MS ? save.updatedAtMs : now();
  }

  /** Brings the clock up to now. `stopped` is about the time since the last call. */
  advance(stopped: boolean): void {
    const now = this.now();
    const ms = Math.max(0, now - this.at);
    this.at = now;
    if (stopped) return;
    const sinceDawn = ((this.save.townClockSec - DAWN + DAY) % DAY) + (ms / 1000) * (DAY / TOWN_DAY_SEC);
    this.save.dayNumber += Math.floor(sinceDawn / DAY);
    this.save.townClockSec = ((sinceDawn % DAY) + DAWN) % DAY;
  }
}
