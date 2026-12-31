import { fightFish, FISH, fishPrice, lbText, LOANER_ROD, pickFish, rollWeight, type CaughtFish } from '../data/fishConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import { rodRacks, type WayfindingSpot } from '../data/wayfindingPosts';
import type { AgentState, CareerEconomyState, CityConfig, PlayerInput, Vec3 } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import { biteWaitScale } from './coopLoops';
import { recordFishSupply } from './townSupply';
import { FishFight, ROAM_M, type FightEnd } from './fishFight';
import { distXZ, querySupportSurface } from './math';

export function fishingSpots(city: CityConfig) {
  return ['pier_fishing', 'dock_fishing', 'bank_fishing']
    .filter(id => city.placements[id])
    .map(id => ({ ...resolveCityPlacementVec3(city, id), id, direction: id === 'bank_fishing' ? -1 : 1 }));
}

export const saleValue = (c: CareerEconomyState) => c.catches.reduce((sum, f) => sum + fishPrice(f), 0);

const CAST_MIN = 6;
const CAST_MAX = 22;
const CHARGE_SEC = 1.1;
export const FLIGHT_SEC = 0.8;
/** The float goes under for this long */
export const TAKE_SEC = 1.3;
const SPOT_M = 3;
const RACK_M = 1.8;
/** The shore slopes: following a fish stops this far below the fishing spot, or at the water */
const SLOPE_M = 1.2;
const JUNK = 0.08;

type Report = (text: string, tone: 'info' | 'success' | 'alert') => void;
type Spot = ReturnType<typeof fishingSpots>[number];
export type FishingCue = 'cast' | 'plop' | 'nibble' | 'take' | 'snap' | 'lost' | 'landed' | 'record';

export interface FishingLine {
  phase: 'charge' | 'wait' | 'fight' | 'show';
  spot: Spot;
  /** Seconds in this phase */
  age: number;
  /** How far back the rod is drawn, 0 to 1 */
  charge: number;
  /** Where the player stood and faced when casting */
  from: Vec3;
  yaw: number;
  distance: number;
  /** Null: junk */
  fish: CaughtFish | null;
  /** When each nibble comes, then the real take */
  nibbles: number[];
  take: number;
  fight: FishFight | null;
  record: boolean;
}

export class Fishing {
  readonly spots: Spot[];
  /** Where free loaner rods are taken and put back (#811) */
  readonly racks: WayfindingSpot[];
  line: FishingLine | null = null;
  roll = Math.random;
  /** Sounds and splashes for the renderer to play and clear */
  cues: FishingCue[] = [];
  /** The optional tension bar ([Q]), for players who can't hear or read the line */
  showTension = false;
  private dt = 0;

  constructor(private city: CityConfig) {
    this.spots = fishingSpots(city);
    this.racks = rodRacks(city);
  }

  private atRack(a: AgentState) {
    return a.alive && !a.vehicleId && !a.masked && this.racks.some((r) => Math.abs(a.pos.y - r.baseY) < 1.5 && Math.hypot(a.pos.x - r.x, a.pos.z - r.z) < RACK_M);
  }

  near(a: AgentState, reach = SPOT_M) {
    if (a.alive && !a.vehicleId && !a.masked)
      return this.spots.find(p => Math.abs(a.pos.y - p.y) < 1.5 && distXZ(a.pos, p) < reach);
  }

  /** Still close enough to hold the line. Height doesn't count: the shore slopes down beside the spots. */
  private holding(a: AgentState, spot: Spot, reach: number) {
    return a.alive && !a.vehicleId && !a.masked && distXZ(a.pos, spot) < reach;
  }

  /** Which way along the dock there is nowhere left to walk: -1 left, 1 right, 0 neither */
  private blocked(a: AgentState, way: number): number {
    const { yaw, spot } = this.line!;
    if (!way) return 0;
    const side = Math.sign(way);
    if (this.walked(a) * side >= ROAM_M) return side;
    const ahead = querySupportSurface(this.city, a.pos.x - Math.cos(yaw) * side * 0.6, a.pos.z + Math.sin(yaw) * side * 0.6, a.pos.y);
    return ahead.isWater || ahead.y < spot.y - SLOPE_M ? side : 0;
  }

  /** The float is under: strike now */
  get biting() {
    const l = this.line;
    return l?.phase === 'wait' && l.age >= l.take;
  }

  prompt(a: AgentState, c: CareerEconomyState, buddyCount = 0) {
    const l = this.line;
    const boost = buddyCount > 0 ? ' · schooling boost' : '';
    if (l?.phase === 'charge') return 'Release to cast';
    if (l?.phase === 'wait') return (this.biting ? '[E] Strike!' : 'Watch the float · [E] Strike or reel in') + boost;
    if (l?.phase === 'fight') return 'Hold click or [E] to reel · Mouse swings the rod · [W] [S] Drag';
    if (l?.phase === 'show') return '[E] Keep it';
    if (this.atRack(a)) {
      if (c.loanerRod) return `[E] Put the ${LOANER_ROD.label} back`;
      return a.utilityBelt.rod ? null : `[E] Take a free ${LOANER_ROD.label} (slow reel, up to ${LOANER_ROD.maxLb} lb)`;
    }
    if (!this.near(a)) return null;
    if (a.slots[a.activeSlot]) {
      const free = a.slots.indexOf(null);
      return free < 0 ? 'Fishing · Free a hand to cast' : `[${free + 1}] Free hand for fishing`;
    }
    const value = saleValue(c);
    const sell = value ? ` · [G] Sell all $${value.toLocaleString()} Clean` : '';
    const cast = a.utilityBelt.rod ? '[E] Hold to cast · Harbor Rod'
      : c.loanerRod ? `[E] Hold to cast · ${LOANER_ROD.label} (slow reel, up to ${LOANER_ROD.maxLb} lb)`
        : 'Fishing · Take a free rod outside a bait shop, or buy a Harbor Rod there or on your laptop';
    return cast + boost + sell;
  }

  /** What the rest of the game may still do with the player's input while a line is out. */
  steer(a: AgentState, input: PlayerInput): PlayerInput {
    const l = this.line;
    if (!l) return input;
    const quiet = { ...input, interact: false, drop: false, trade: false, fireSidearm: false, fireHeld: false, jump: false };
    if (l.phase !== 'fight') return quiet;
    // the mouse and W/S belong to the rod now; A and D still walk the dock
    const strafe = this.blocked(a, input.strafe) ? 0 : input.strafe;
    return { ...quiet, throttle: 0, steer: 0, strafe, sprint: false, lookDeltaX: 0, lookDeltaY: 0 };
  }

  /** Walked off, took something in hand or got knocked down */
  letGo(report: Report): void {
    const phase = this.line?.phase;
    if (phase && phase !== 'show') report(phase === 'fight' ? 'You let go of the rod · the fish is gone' : 'Line reeled in', phase === 'fight' ? 'alert' : 'info');
    this.line = null;
  }

  /** True while fishing has a use for [E] and [G]. */
  step(a: AgentState, c: CareerEconomyState, hour: number, dt: number, input: PlayerInput, report: Report, buddyCount = 0): boolean {
    const l = this.line;
    this.dt = dt;
    const held = Boolean(input.interactHeld || input.fireHeld);
    const pressed = input.interact || input.fireSidearm;
    if (l) {
      const reach = l.phase === 'fight' ? SPOT_M + ROAM_M + 1 : SPOT_M + 2;
      if (a.slots[a.activeSlot] || !this.holding(a, l.spot, reach)) {
        this.letGo(report);
        return false;
      }
      l.age += dt;
      if (l.phase === 'charge') this.stepCharge(l, a, held, hour, dt, report, buddyCount);
      else if (l.phase === 'wait') this.stepWait(l, a, pressed, report);
      else if (l.phase === 'fight') this.stepFight(l, a, c, held, dt, input, report);
      else if (l.age > 0.5 && (pressed || l.age > 8 || Math.abs(input.throttle) > 0.1)) this.line = null;
      return true;
    }

    if (input.interact && this.atRack(a) && (c.loanerRod || !a.utilityBelt.rod)) {
      c.loanerRod = !c.loanerRod;
      saveCareerToStorage(c);
      report(c.loanerRod ? `${LOANER_ROD.label} taken · Fish at the pier, the docks or the canal bank` : `${LOANER_ROD.label} back on the rack`, 'success');
      return true;
    }
    const spot = a.slots[a.activeSlot] ? undefined : this.near(a);
    if (!spot) return false;
    if (input.drop && saleValue(c)) {
      const total = saleValue(c);
      c.cleanCash += total;
      c.catches = [];
      const sup = recordFishSupply(c.townSupply, total, c.day);
      c.townSupply = sup.next;
      saveCareerToStorage(c);
      report(`Catch sold · +$${total.toLocaleString()} Clean Cash`, 'success');
      if (sup.newlyStocked && sup.message) report(sup.message, 'success');
      return true;
    }
    if (!pressed || !(a.utilityBelt.rod || c.loanerRod)) return false;
    this.line = {
      phase: 'charge', spot, age: 0, charge: 0, from: { ...a.pos }, yaw: a.yaw, distance: 0,
      fish: null, nibbles: [], take: Infinity, fight: null, record: false,
    };
    return true;
  }

  private walked(a: AgentState) {
    const { from, yaw } = this.line!;
    return -(a.pos.x - from.x) * Math.cos(yaw) + (a.pos.z - from.z) * Math.sin(yaw);
  }

  private stepCharge(l: FishingLine, a: AgentState, held: boolean, hour: number, dt: number, report: Report, buddyCount = 0) {
    if (held) {
      l.charge = Math.min(1, l.charge + dt / CHARGE_SEC);
      return;
    }
    const distance = castDistance(l.charge);
    const x = a.pos.x + Math.sin(a.yaw) * distance;
    const z = a.pos.z + Math.cos(a.yaw) * distance;
    if (!querySupportSurface(this.city, x, z, a.pos.y).isWater) {
      report('No water there. Face the harbor to cast.', 'info');
      this.line = null;
      return;
    }
    Object.assign(l, { phase: 'wait', age: 0, from: { ...a.pos }, yaw: a.yaw, distance });
    this.cue('cast');
    this.nextBite(l, hour, FLIGHT_SEC, a.utilityBelt.rod ? Infinity : LOANER_ROD.maxLb, buddyCount);
  }

  /** Something new finds the bait. */
  private nextBite(l: FishingLine, hour: number, after: number, maxLb: number, buddyCount = 0) {
    const junk = this.roll() < JUNK;
    const id = pickFish(hour, l.spot.id, this.roll);
    l.fish = junk ? null : { fish: id, lb: rollWeight(id, this.roll, maxLb) };
    let t = after + (2.2 + this.roll() * 5.5) * biteWaitScale(buddyCount);
    l.nibbles = (junk ? [] : FISH[id].nibbles).map(gap => (t += gap) - gap);
    l.take = t;
  }

  private stepWait(l: FishingLine, a: AgentState, pressed: boolean, report: Report) {
    if (l.age < FLIGHT_SEC) return;
    if (this.crossed(l, FLIGHT_SEC)) this.cue('plop');
    if (l.nibbles.some(t => this.crossed(l, t))) this.cue('nibble');
    if (this.crossed(l, l.take)) this.cue('take');
    if (pressed && this.biting) {
      const spec = l.fish ? fightFish(l.fish) : { power: 0.38, stamina: 1, moves: [], softMouth: 0.6 };
      Object.assign(l, { phase: 'fight', age: 0, fight: new FishFight(spec, l.distance, this.roll, a.utilityBelt.rod ? 1 : LOANER_ROD.reel) });
    } else if (pressed) {
      const spooked = l.nibbles.length > 0 && l.age >= l.nibbles[0];
      report(spooked ? 'Too early · it spooked. Wait for the float to go under.' : 'Line reeled in', 'info');
      this.line = null;
    } else if (l.age > l.take + TAKE_SEC) {
      report('It took the bait and left', 'info');
      this.cue('lost');
      this.line = null;
    }
  }

  /** The line reached this moment during the current step */
  private crossed(l: FishingLine, t: number) {
    return l.age >= t && l.age - this.dt < t;
  }

  private stepFight(l: FishingLine, a: AgentState, c: CareerEconomyState, held: boolean, dt: number, input: PlayerInput, report: Report) {
    const fight = l.fight!;
    if (input.toggleSuppressor) this.showTension = !this.showTension;
    a.yaw = l.yaw;
    fight.step({
      // the press that struck isn't also a pull on the reel
      reel: held && l.age > 0.25,
      swing: input.lookDeltaX * 0.007 || -fight.rod * 0.6 * dt,
      drag: input.throttle * 0.8 * dt + (input.wheel ?? 0) * 0.08,
      walked: this.walked(a),
      blocked: this.blocked(a, input.strafe),
    }, dt);
    if (!fight.end) return;
    if (fight.end !== 'landed') {
      const big = l.fish && l.fish.lb > FISH[l.fish.fish].lb[1] * 1.8;
      report(`${lossText(fight.end, fight)}${big ? ' · That was a big one.' : ''}`, 'alert');
      this.cue(fight.end === 'snapped' ? 'snap' : 'lost');
      this.line = null;
      return;
    }
    if (!l.fish) {
      report('Old tin can · recycled at the dock', 'info');
      this.cue('landed');
      this.line = null;
      return;
    }
    const best = c.fishRecords[l.fish.fish] ?? 0;
    l.record = l.fish.lb > best;
    if (l.record) c.fishRecords[l.fish.fish] = l.fish.lb;
    c.catches.push(l.fish);
    saveCareerToStorage(c);
    report(`${FISH[l.fish.fish].label} · ${lbText(l.fish.lb)} · $${fishPrice(l.fish)}`, l.record ? 'success' : 'info');
    this.cue(l.record && best > 0 ? 'record' : 'landed');
    Object.assign(l, { phase: 'show', age: 0 });
  }

  private cue(kind: FishingCue) {
    this.cues.push(kind);
    if (this.cues.length > 12) this.cues.shift(); // nothing plays them in the headless harness
  }
}

/** How far a cast held this long goes, in metres */
export const castDistance = (charge: number) => CAST_MIN + (CAST_MAX - CAST_MIN) * charge;

function lossText(end: FightEnd, fight: FishFight): string {
  if (end === 'snapped') return fight.move?.kind === 'wrap' ? 'The line wore through on the post' : fight.reeling ? 'Line snapped · you were reeling against it' : 'Line snapped · the drag was too tight';
  if (end === 'threw') return fight.move?.kind === 'headShake' ? 'It shook the hook loose' : fight.tension > 0.5 ? 'The hook tore out · you pulled too hard' : 'The line went slack and the hook fell out';
  if (end === 'spooled') return 'It took every metre of line you had';
  return 'It dived into the rocks and broke you off';
}
