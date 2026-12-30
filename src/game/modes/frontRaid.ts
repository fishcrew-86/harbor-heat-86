import type { ActiveRaidState, CareerEconomyState, FrontBusinessDef } from '../data/types';
import { FRONT_DAILY_LAUNDER_CAP, cashInFrontSafe, launderTimeLeft, seizeFrontSafe } from './frontSafe';

/**
 * Front Raids (#517): police drive to one of your Fronts, walk in, and an officer works on the safe. If nobody stops
 * them they take the Dirty Cash that isn't laundered yet. This file is the money side; the officers and their cruiser
 * are sim/frontRaidTeam.ts.
 */

/** How long an officer works on the safe before they get it open */
export const RAID_SAFE_SEC = 120;
/** Empty the safe, then get this far from the Front, and the raid is beaten */
export const RAID_GETAWAY_M = 40;

type PushEvent = (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void;
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

export function newFrontRaid(front: FrontBusinessDef, fromDrop = false): ActiveRaidState {
  return {
    frontId: front.id, frontName: front.name, x: front.x, z: front.z, timeRemainingSec: RAID_SAFE_SEC, active: true, stage: 'coming',
    ...(fromDrop ? { fromDrop: true } : {}),
  };
}

/** The player takes what's in the safe before the police get it */
export function emptyRaidedSafe(state: CareerEconomyState, pushEvent: PushEvent): number {
  const raid = state.activeRaid;
  if (!raid) return 0;
  const taken = seizeFrontSafe(state, raid.frontId);
  if (taken <= 0) return 0;
  state.dirtyCash += taken;
  raid.emptied = true;
  pushEvent(`You emptied the safe: ${usd(taken)} Dirty Cash on you. Get away from ${raid.frontName}!`, 'gold');
  return taken;
}

/** The officer got the safe open: they take what's in it. Returns what they took. */
export function loseFrontRaid(state: CareerEconomyState, pushEvent: PushEvent): number {
  const raid = state.activeRaid;
  if (!raid) return 0;
  const seized = seizeFrontSafe(state, raid.frontId);
  if (seized > 0 && raid.fromDrop) state.launderedTodayByFront[raid.frontId] = FRONT_DAILY_LAUNDER_CAP;
  pushEvent(seized > 0
    ? `RAID LOST at ${raid.frontName}: police seized ${usd(seized)} from the safe${raid.fromDrop ? ' · counter shut for today' : ''}.`
    : `RAID OVER at ${raid.frontName}: police opened the safe and found it empty.`, seized > 0 ? 'alert' : 'success');
  state.activeRaid = null;
  return seized;
}

/** Beaten: the officers are down, or you got away with the cash */
export function winFrontRaid(state: CareerEconomyState, how: 'officers' | 'getaway', pushEvent: PushEvent): void {
  const raid = state.activeRaid;
  if (!raid) return;
  const kept = cashInFrontSafe(state, raid.frontId);
  pushEvent(how === 'officers'
    ? `RAID BEATEN at ${raid.frontName}: the raiding officers are down${kept > 0 ? `, and ${usd(kept)} is still in the safe` : ''}.`
    : `RAID BEATEN: you got away from ${raid.frontName} with the cash.`, 'success');
  state.activeRaid = null;
}

/** One line for the HUD and the phone: what the police are doing and what's at stake */
export function raidStatus(raid: ActiveRaidState, state: CareerEconomyState): string {
  const name = raid.frontName.toUpperCase();
  const stake = cashInFrontSafe(state, raid.frontId);
  if (raid.emptied) return `RAID ON ${name} · SAFE EMPTIED · GET AWAY`;
  if (raid.stage === 'at_safe') {
    const left = launderTimeLeft(raid.timeRemainingSec);
    return raid.working ? `POLICE AT THE SAFE · ${name} · ${left} · ${usd(stake)} AT STAKE` : `SAFE TIMER STOPPED · ${name} · ${left} · ${usd(stake)} AT STAKE`;
  }
  if (raid.stage === 'inside') return `POLICE GOING IN · ${name} · ${usd(stake)} IN THE SAFE`;
  return `POLICE ON THE WAY · ${name} · ${usd(stake)} IN THE SAFE`;
}
