import { GEM } from './jewelryHeist';

/** Big Scores whose cameras are watched (#801). The Gem Exchange has an alarm of its own (#558). */
export const CCTV_SITES = ['bldg_art_gallery', 'bldg_armored_depot', 'bldg_pierlight_casino', 'bldg_evidence_lockup'] as const;

export const CCTV = {
  /** How far a camera sees (m), and how far to each side of where it points (rad) */
  range: 14,
  halfAngle: (35 * Math.PI) / 180,
  /** Seconds in view until the operator calls the police, and until they forget again */
  fillSec: 2.5,
  drainSec: 4,
  /** The next call about the same building comes no sooner */
  callAgainSec: 30,
  /** Right below a camera, this close to its wall, it can't see you (m). That is where you loop it from, masked: hold [E] */
  blindSpot: 1.7,
  loopHoldSec: 2.5,
  loopSec: 45,
  /** Cutting the relay behind the building */
  cutHoldSec: 4,
  relayReach: 1.8,
  /** The operator: how long they take to reach the phone once they see a mask, and how a gun stops them */
  phoneSec: 5,
  operatorSight: 9,
  coverRange: GEM.holdUpRange,
  coverSec: 4,
  tieSec: GEM.tieSec,
  operatorHealth: GEM.guardHealth,
  /**
   * A guard on their round who sees a broken camera stops for `noticeSec` (?), walks over and looks up at it for
   * `checkSec`. Then, or as soon as they see a mask, they are sure for `alertSec` (!) and call it in (☎), `radioSec` in all.
   */
  guardSight: 11,
  noticeSec: 1,
  checkSec: 2,
  alertSec: 1,
  /** How fast staff turn round (rad/s) */
  turnRate: 4.5,
  radioSec: 5,
  /** How far each camera may be turned from where it was hung (rad); which way is up to the day */
  turns: [0, -0.24, 0.24, -0.46, 0.46],
  /** Broken cameras, cut relays and tied operators are put right after this long */
  repairSec: 600,
  /** Bullets this close to a camera hit it (m) */
  hitRadius: 0.4,
} as const;
