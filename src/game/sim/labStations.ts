import { LAB_ID, LAB_STATIONS, type LabStation } from '../data/synchemLab';
import type { AgentState, CareerEconomyState } from '../data/types';

/**
 * The SynChem lab's stations: what [E] does at the microscope, the centrifuge, the freezers and the rest. Scouting is
 * free and needs no mask. A spare badge is hidden in one of three places, a different one each day; it opens the
 * keycard doors, but not the vault. Sample cases sell to the fence, and each can be taken once a day.
 */
const REACH = 1.9;
const RELEASE_SEC = 60;
const HIDING_PLACES = ['reception', 'lockers', 'director'] as const;
const PLACE_NAMES: Record<(typeof HIDING_PLACES)[number], string> = {
  reception: 'the reception drawer', lockers: 'the gowning lockers', director: "the director's desk",
};

type Career = Pick<CareerEconomyState, 'day' | 'labVisit'>;
/** What the simulation should do about a press of [E] */
export interface LabResult {
  text: string;
  tone: 'info' | 'success' | 'gold' | 'alert';
  /** A sample case to put in the player's hands; `taken` is called once it is */
  sample?: boolean;
  firstTheft?: boolean;
  /** Seconds to hold the keycard doors open */
  releaseSec?: number;
  saved?: boolean;
}

export const badgePlace = (day: number): (typeof HIDING_PLACES)[number] => HIDING_PLACES[(((day * 7 + 2) % 3) + 3) % 3];

/** Today's visit; yesterday's thefts are restocked and yesterday's badge is cancelled */
export function labVisit(career: Career): NonNullable<Career['labVisit']> {
  if (career.labVisit?.day !== career.day) career.labVisit = { day: career.day, taken: [], badge: false };
  return career.labVisit!;
}

export class LabStations {
  /** When each running machine stops, in simulation seconds */
  public readonly until: Record<string, number> = {};

  public running(id: string, now: number): boolean {
    return (this.until[id] ?? 0) > now;
  }

  /** The station the player is standing at and looking towards */
  public inReach(local: AgentState): LabStation | null {
    if (local.insideBuildingId !== LAB_ID || local.vehicleId || !local.alive) return null;
    let best: LabStation | null = null;
    let bestScore = Infinity;
    for (const s of LAB_STATIONS) {
      if (Math.abs(local.pos.y - s.pos.y) > 1.5) continue;
      const dx = s.pos.x - local.pos.x;
      const dz = s.pos.z - local.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > REACH) continue;
      const ahead = d < 0.05 ? 1 : (dx * Math.sin(local.yaw) + dz * Math.cos(local.yaw)) / d;
      if (ahead < 0.55) continue;
      const score = d * (2 - ahead);
      if (score < bestScore) [best, bestScore] = [s, score];
    }
    return best;
  }

  public prompt(local: AgentState, career: Career, now: number): string | null {
    const s = this.inReach(local);
    if (!s) return null;
    if (s.kind === 'run' && this.running(s.id, now)) return null;
    if (s.kind === 'sample') {
      if (labVisit(career).taken.includes(s.id)) return 'Empty: restocked tomorrow';
      return local.masked ? `[E] ${s.action}` : 'Hold [X] Mask up to take the sample case';
    }
    return `[E] ${s.action}`;
  }

  /** What pressing [E] here does, or null when no station is in reach (or the machine is already running) */
  public use(local: AgentState, career: Career, now: number): LabResult | null {
    const s = this.inReach(local);
    if (!s) return null;
    const visit = labVisit(career);
    switch (s.kind) {
      case 'run':
        if (this.running(s.id, now)) return null;
        this.until[s.id] = now + (s.runSec ?? 8);
        return { text: RUN_TEXT[s.id], tone: 'info' };
      case 'release':
        this.until[s.id] = now + RELEASE_SEC;
        return { text: `LAB DOORS RELEASED for ${RELEASE_SEC} seconds. The vault stays shut.`, tone: 'success', releaseSec: RELEASE_SEC };
      case 'search': {
        if (s.id !== badgePlace(career.day)) return { text: SEARCH_TEXT[s.id], tone: 'info' };
        if (visit.badge) return { text: 'Nothing else in here. You already have the spare badge.', tone: 'info' };
        visit.badge = true;
        return { text: "SPARE BADGE FOUND: it opens the lab's keycard doors today. The vault needs a Cloned Keycard.", tone: 'gold', saved: true };
      }
      case 'sample':
        if (visit.taken.includes(s.id)) return { text: 'Empty: restocked tomorrow.', tone: 'info' };
        if (!local.masked) return { text: 'Mask up first: hold [X].', tone: 'info' };
        return { text: 'Took a SynChem sample case. The fence buys these.', tone: 'gold', sample: true, firstTheft: visit.taken.length === 0 };
      default: {
        if (s.id === 'visitor_log') {
          return { text: `VISITOR LOG: "Spare badge is back in ${PLACE_NAMES[badgePlace(career.day)]}. Stop losing it. - Marge"`, tone: 'info' };
        }
        if (s.id === 'terminal') {
          const left = LAB_STATIONS.filter((x) => x.kind === 'sample' && !visit.taken.includes(x.id));
          const vault = left.filter((x) => x.id.startsWith('vault')).length;
          return { text: `STOCK TERMINAL: sample cases: ${left.length - vault} in the freezers, ${vault} in the vault.`, tone: 'info' };
        }
        return { text: READ_TEXT[s.id], tone: 'info' };
      }
    }
  }

  public take(local: AgentState, career: Career): void {
    const s = this.inReach(local);
    if (s?.kind === 'sample') labVisit(career).taken.push(s.id);
  }
}

const RUN_TEXT: Record<string, string> = {
  coffee: 'The machine wheezes. It smells like coffee, mostly.',
  burner: 'The burner lights with a pop.',
  centrifuge: 'The centrifuge winds up to speed.',
  chromatograph: 'The pen starts scratching out a trace.',
  hood: 'The flask turns from blue to orange and starts to fizz.',
  shower: 'Cold water, everywhere. At least your eyes are clean.',
  reactor: 'The agitators grind into motion in both vessels.',
  monitors: 'The camera feeds are looping the same empty corridor.',
};
const SEARCH_TEXT: Record<string, string> = {
  reception: 'Paper clips, mints and a parking fine. No badge.',
  lockers: 'Lab coats, a squash racket and an old sandwich. No badge.',
  director: 'Golf tees and a resignation letter, unsigned. No badge.',
};
const READ_TEXT: Record<string, string> = {
  files: 'BATCH 86-C: "Not for release. Move all remaining cases to the vault."',
  microscope: 'Something small and green is looking back at you.',
};
