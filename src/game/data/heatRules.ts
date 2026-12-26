/**
 * The police heat ladder (#47). Each level adds to what the levels below it already do:
 *   1 Detain    officers walk up to detain you on suspicion
 *   2 Pursue    PIT manoeuvres on your car, blockades across the road ahead
 *   3 Armed     officers shoot, spike strips go down ahead of you
 *   4 Lockdown  two of the three exit bridges lock (green gantry on the third), the police helicopter tracks you
 *   5 Citywide  every exit bridge locks, officers shoot on sight from their cruisers, hideout raids get likelier
 * Shared with the burner's risk guide.
 */
export const HEAT = {
  chase: 1,
  detain: 1,
  aggressive: 2,
  pit: 2,
  blockade: 2,
  shoot: 3,
  spikes: 3,
  /** elevators stop taking you up (ADR, verticality spec) */
  elevatorLockdown: 3,
  /** owned fronts in town risk raids */
  frontRaid: 3,
  /** two exit bridges lock */
  lockdown: 4,
  helicopter: 4,
  /** every exit bridge locks and cruisers shoot on sight */
  citywide: 5,
  hideoutRisk: 5,
  max: 5,
} as const;

/** Police tactics on the road, by Heat */
export const POLICE_TACTICS = {
  /** at most this many blockades stand at once, indexed by Heat */
  blockades: [0, 0, 1, 2, 2, 3],
  /** at most this many spike strips lie at once, indexed by Heat */
  spikes: [0, 0, 0, 1, 1, 2],
  /** a blockade or spike strip goes down this far ahead of you (m) */
  blockadeAheadM: 75,
  spikesAheadM: 50,
  /** seconds between two deployments */
  deployEverySec: 10,
  /** a roadblock is cleared after this long (s) */
  roadblockSec: 45,
  /** top speed on shredded tyres (m/s) */
  flatTyreMaxSpeed: 9,
  /** a PIT spins your car this fast (rad/s) for this long (s); one cruiser tries again after the cooldown */
  pitSpinRate: 3.4,
  pitSpinSec: 0.9,
  pitCooldownSec: 8,
  /** cruisers shoot on sight at Citywide Heat from this close (m), one shot per interval (s) */
  cruiserShotRangeM: 24,
  cruiserShotEverySec: 1.4,
  cruiserShotDamage: 8,
  /** a shot that hits your car dents it this much */
  carShotDamage: 3,
} as const;
