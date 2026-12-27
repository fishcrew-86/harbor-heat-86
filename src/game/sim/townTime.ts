import type { RoomSyncAdapter } from '../net/roomSync';
import { tickTownClock, type TownClock } from './simClock';

/**
 * One time for everyone in town (ADR-025). Through a crew server it is the server's. Between tabs or over a relay it is
 * the clock of the game that hosts, unless that game only just came in: then it takes over the town's time first.
 * Times travel as days: 3.25 is a quarter through day 3, which began at 06:00.
 */
export interface TownTimeNews {
  days: number;
  /** Seconds this town has been played in: who joins takes it over, so it tells the town's time from a newcomer's */
  age: number;
}

/** Closer than this is the same time (real seconds) */
const SAME_SEC = 0.1;
/** Further off than this isn't drift: you just came in, or the page was asleep */
const JUMP_SEC = 4;
/** Games this close in `age` were in town together, and the host's clock counts */
const TOGETHER_SEC = 2;
/** After this long without a step, friends have forgotten this game (RoomSyncAdapter) */
const GONE_MS = 4000;

const validDays = (days: unknown): days is number => Number.isFinite(days) && (days as number) >= 1 && (days as number) < 1e7;

export class TownTime {
  /** What the crew server's clock said, and when */
  private server: { days: number; at: number } | null = null;
  private age = 0;
  private steppedAt: number | null = null;
  private paused = false;
  /** Captures pick their own hour */
  detached = false;

  constructor(private readonly room: Pick<RoomSyncAdapter, 'peerId' | 'peers' | 'sendPause'>) {}

  /** The crew server says what time it is */
  hear(days: number): void {
    if (validDays(days)) this.server = { days, at: Date.now() };
  }

  /** The menu stops the town for someone who is alone in it (ADR-034). Call it as often as you like. */
  pause(on: boolean): void {
    if (on === this.paused) return;
    this.paused = on;
    this.room.sendPause(on);
    this.server = null; // it stands still too, so what it said last is no guide
    this.steppedAt = null;
  }

  news(clock: TownClock): TownTimeNews {
    return { days: clock.day + clock.timeSec / clock.dayLengthSec, age: this.age };
  }

  step(clock: TownClock, dt: number): void {
    const now = Date.now();
    if (this.steppedAt !== null && now - this.steppedAt > GONE_MS) this.age = 0;
    this.steppedAt = now;
    this.age += dt;
    const lead = this.detached ? null : this.server ?? this.leader(now);
    let step = dt;
    if (lead) {
      const days = lead.days + (now - lead.at) / 1000 / clock.dayLengthSec;
      const behind = (days - clock.day) * clock.dayLengthSec - clock.timeSec - dt;
      if (Math.abs(behind) > JUMP_SEC) {
        clock.day = Math.floor(days);
        clock.timeSec = (days - clock.day) * clock.dayLengthSec;
        return;
      }
      // twice or half as fast until it is right: nobody sees that in the light, and it never goes back
      if (Math.abs(behind) > SAME_SEC) step += Math.max(-dt / 2, Math.min(dt, behind));
    }
    tickTownClock(clock, step);
  }

  /** The friend whose clock counts, or null when it is this game's own */
  private leader(now: number): { days: number; at: number } | null {
    const games = [{ id: this.room.peerId, age: this.age, days: 0, at: now }];
    for (const { peerId, town, ts } of this.room.peers.values()) {
      if (town && validDays(town.days) && Number.isFinite(town.age)) games.push({ id: peerId, age: town.age + (now - ts) / 1000, days: town.days, at: ts });
    }
    const oldest = Math.max(...games.map((g) => g.age));
    const first = games.filter((g) => g.age >= oldest - TOGETHER_SEC).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    if (first.id === this.room.peerId) return null;
    this.age = first.age;
    return first;
  }
}
