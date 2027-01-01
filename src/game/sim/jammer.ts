import { JAMMER_RADIUS, jammerRates, partCode, partOf, type PartId } from '../data/benchParts';
import type { AgentState, Vec3 } from '../data/types';
import type { HeistRunState } from './heistEngine';

/**
 * The Alarm Jammer (#24): set down by a place that is being robbed, it covers a circle around itself. While it is on, nobody
 * in the circle can call the police and that place's tripped alarm waits. It stands in the robbery's shared state until
 * somebody picks it up, or the police do when the place closes.
 */
export interface JamState {
  /** Whose it is */
  by: string;
  part?: PartId;
  pos: Vec3;
  /** Seconds until it starts working */
  warm: number;
  /** Seconds it still works, once it has started */
  on: number;
  /** Calls to the police it has swallowed in this hold, and how long it still had to go at the last one */
  calls?: number;
  last?: number;
}
/** What a robbery's alarm keeps of it */
export interface JammedAlarm {
  jam?: JamState | null;
  /** How often one was switched on in this visit, whoever's it was */
  jams?: number;
  /** How many of those had been used when it was picked up and recharged */
  charged?: number;
}

export const JAM_SEC = 1;
export const jamOn = (a: JammedAlarm): boolean => Boolean(a.jam && a.jam.warm <= 0 && a.jam.on > 0);
/** Switched on and not finished yet */
export const jamBusy = (a: JammedAlarm): boolean => Boolean(a.jam && a.jam.on > 0);
export const inJam = (jam: JamState, at: { x: number; z: number }): boolean => Math.hypot(at.x - jam.pos.x, at.z - jam.pos.z) < JAMMER_RADIUS;
export function holdsLeft(a: JammedAlarm, part?: PartId): number {
  const { holds, recharges } = jammerRates(part);
  return Math.max(0, holds - (a.jams ?? 0) + (recharges ? a.charged ?? 0 : 0));
}

/** Host only: sets one down and switches it on, or switches on again the one they left standing */
export function setJam(a: JammedAlarm, by: string, pos: Vec3, part?: PartId): boolean {
  const { jam } = a;
  if (jam && (jam.by !== by || jamBusy(a))) return false;
  const fitted = jam ? jam.part : part;
  if (holdsLeft(a, fitted) <= 0) return false;
  const { warmSec, holdSec } = jammerRates(fitted);
  a.jam = { by, ...(fitted ? { part: fitted } : {}), pos: jam ? jam.pos : { ...pos }, warm: warmSec, on: holdSec };
  a.jams = (a.jams ?? 0) + 1;
  return true;
}

/** Runs its clocks, in everyone's game */
export function stepJam({ jam }: JammedAlarm, dt: number): void {
  if (!jam || jam.on <= 0) return;
  const late = dt - jam.warm;
  jam.warm = Math.max(0, jam.warm - dt);
  if (late > 0) jam.on = Math.max(0, jam.on - late);
}

/** People keep trying a dead line: it makes itself heard once in so many seconds */
export const CALL_GAP = 4;

/** `pos` sets one down, or switches yours on again; `i: 1` picks it up, `i: 2` tells of a call it blocked. `value` is the part in it. */
export type JamAct = { do: 'jam'; pos?: Vec3; value?: number; i?: number };
interface JamHost {
  readonly state: { alarm: JammedAlarm & { run: HeistRunState } };
  readonly ringing: boolean;
  nearby(p: Vec3, range?: number): boolean;
  grant(to: string, g: { kind: 'jammer' | 'jammer_lost'; value: number }): void;
}

/** Host only */
export function applyJam(place: JamHost, from: string, act: JamAct, players: readonly { id: string }[]): boolean {
  const { alarm } = place.state, { jam } = alarm;
  if (act.i === 1) {
    if (!jam) return false;
    alarm.jam = null;
    if (jammerRates(jam.part).recharges) alarm.charged ??= alarm.jams;
    // a friend who fetches it hands it back; with its owner gone it is the finder's
    place.grant(players.some((p) => p.id === jam.by) ? jam.by : from, { kind: 'jammer', value: partCode(jam.part) });
    return true;
  }
  if (act.i === 2) {
    if (!jam || !jamOn(alarm) || (jam.last !== undefined && jam.last - jam.on < CALL_GAP)) return false;
    jam.calls = (jam.calls ?? 0) + 1;
    jam.last = jam.on;
    return true;
  }
  return Boolean(act.pos) && !place.ringing && place.nearby(act.pos!, JAMMER_RADIUS) && setJam(alarm, from, act.pos!, partOf(act.value, 'jammer'));
}

/** The place closes with it still there: the police have it */
export function loseJammer(place: JamHost): void {
  const { alarm } = place.state;
  if (alarm.jam) place.grant(alarm.jam.by, { kind: 'jammer_lost', value: partCode(alarm.jam.part) });
  alarm.jam = null;
}

/** Host only, on the tick a hold runs out: some parts wipe the warning that has waited for it. True when one was. */
export function wipeWarning({ jam, run }: JammedAlarm & { run: HeistRunState }): boolean {
  if (!jam || !jammerRates(jam.part).wipes || run.escalation !== 'alarm_delay') return false;
  run.escalation = 'quiet';
  run.alarmGraceSec = 0;
  return true;
}

/** The countdown stands still */
export const alarmWaits = (a: JammedAlarm & { run: HeistRunState }): boolean => jamOn(a) && a.run.escalation === 'alarm_delay';
/** Somebody is still about to fetch it. Once the bell rings that no longer keeps the place open. */
export const nearJammer = (place: JamHost, at: Vec3): boolean => Boolean(place.state.alarm.jam && !place.ringing && inJam(place.state.alarm.jam, at));
/** How far out a robbery has anything for you to do: the jammer may stand at the edge of its reach */
export const JOB_RANGE = JAMMER_RADIUS + 3;
const PICK_UP = { key: 'jammer', label: 'Hold to pick up the Alarm Jammer', sec: 0.5, act: { do: 'jam' as const, i: 1 } };
export function jammerAt({ jam }: JammedAlarm, me: { pos: Vec3; yaw: number }): typeof PICK_UP | null {
  if (!jam || Math.abs(jam.pos.y - me.pos.y) > 1.8) return null;
  const dx = jam.pos.x - me.pos.x, dz = jam.pos.z - me.pos.z, d = Math.hypot(dx, dz);
  return d <= 1.8 && (d <= 0.35 || (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)) / d >= 0.5) ? PICK_UP : null;
}

/** A place the jammer can be used at, as the player's hand sees it */
export interface JamSpot {
  /** How far its middle is, and what [J] would do there */
  jamHere(me: AgentState): { away: number; label: string; blocked?: string } | null;
  useJammer(me: AgentState): void;
}

/** Holding [J]: sets your jammer down at the nearest place, or switches it on again */
export class JammerHand {
  private sec = 0;
  private label = '';
  /** They have to let go before the next one */
  private spent = false;

  constructor(private readonly say: (text: string) => void) {}

  get holding(): { sec: number; need: number; label: string } | null { return this.sec > 0 ? { sec: this.sec, need: JAM_SEC, label: this.label } : null; }

  step(me: AgentState, held: boolean, dt: number, spots: readonly JamSpot[]): void {
    if (!held || this.spent) {
      this.sec = 0;
      this.spent &&= held;
      return;
    }
    const found = spots.flatMap((spot) => { const here = spot.jamHere(me); return here ? [{ spot, ...here }] : []; }).sort((a, b) => Number(Boolean(a.blocked)) - Number(Boolean(b.blocked)) || a.away - b.away)[0];
    if (!found || found.blocked) {
      if (found?.blocked || me.utilityBelt.jammer) this.say(found?.blocked ?? `Too far from anything with an alarm to jam: get within ${JAMMER_RADIUS} m.`);
      this.sec = 0;
      this.spent = true;
      return;
    }
    this.label = found.label;
    if ((this.sec += dt) < JAM_SEC) return;
    this.sec = 0;
    this.spent = true;
    found.spot.useJammer(me);
  }
}
