import { compareVaults } from '../../../server/vaultRank';
import { DRILL, VAULT, VAULTS, WAYS_IN, vaultPlaces, type DoorId, type LootDef, type Spot, type VaultDef, type VaultId, type VaultPlaces, type WayIn } from '../data/vaultHeist';
import { CASE_PARTS, drillRates, JAM_HEARD, partOf, type PartId } from '../data/benchParts';
import { breakerLabel, BreakerWatch, type Breaker } from './breaker';
import { DrillPush, drillHeard, drillSpeed, freeDrill, warmDrill } from './drillPush';
import type { CityConfig, Vec3 } from '../data/types';
import { createBigScoreHeist, stepHeistEngine, triggerHeistDetection } from './heistEngine';
import { alarmWaits, applyJam, JOB_RANGE, jamOn, loseJammer, nearJammer, jammerAt, stepJam, wipeWarning, type JamAct } from './jammer';
import type { HeistJob, HostedHeist } from './robberyBase';
import { member, StoreCrew, type CrewMember, type CrewWorld } from './storeCrew';
import { roll, type StoreGrant } from './storeHeist';
import { boxLabel, openLid, snipWire, type AlarmWires } from './wirePanel';

/**
 * Robbing a vault: the casino's and the precinct's evidence cage, both described in data/vaultHeist.ts. Like the Gem
 * Exchange (storeHeist.ts), one plain `VaultState` holds the whole robbery, only the host changes it, everyone asks with a
 * `VaultAct`, and whoever gets something is told by a numbered grant.
 *
 * The building never changes; `VaultPlan` is what does, picked from a seed for every visit. Nothing ends the robbery early:
 * being seen starts the alarm's countdown, and the key, the drilling and the bags so far all still count.
 *
 * Two doors (ADR-037). The casino's outer one stands open in business hours until an alarm slams it; after that, and at
 * night, it has to be drilled. The bar door is always locked: one guard has its key, on the days they are on duty, and a
 * drill does without. The precinct's cage has only the bar door. Whoever is inside when the outer door slams pulls the
 * emergency release, waits for a friend's drill, or is arrested when the police open it.
 */
export interface VaultPlan {
  /** The guard with the bar door's key, on the days they are on duty */
  keeper: string | null;
  alarm: number;
  /** The way in that is chained today */
  chained: WayIn;
  /** Which of the building's rounds the guards are on */
  round: number;
  /** For each bag, the shelf it stands on */
  shelves: number[];
}

export interface VaultState {
  id: VaultId;
  /** Which session's robbery this is: grants and bags are numbered within it */
  epoch: number;
  rev: number;
  /** Counts restocks */
  visit: number;
  seed: number;
  plan: VaultPlan;
  /** The town's day this was set out for: a place nobody has touched is another one the next day */
  day: number;
  /** Somebody in the crew has the bar door's key */
  key: boolean;
  chainOff: boolean;
  outer: OuterDoor | null;
  gate: Bore & { open: boolean };
  drill: { by: string; on: DoorId; jammed: boolean; part?: PartId; /** Pushed, and how hot it is (sim/drillPush.ts) */ push?: true; heat?: number } | null;
  alarm: AlarmWires & { /** Seconds the bell has rung */ rung: number; /** What gave you away */ why: VaultClue };
  /** For each bag, whether it is off its shelf */
  taken: boolean[];
  /** The case of Precision Parts is gone from its shelf */
  partsTaken?: boolean;
  /** Bags set down in the building or its yard */
  bags: { id: number; loot: number; pos: Vec3 }[];
  nextBag: number;
  crew: CrewMember[];
  closed: number;
  empty: number;
  grants: VaultGrant[];
  nextGrant: number;
  /** Left out until somebody has tripped it */
  breaker?: Breaker;
  /** Friends have been in this one together for a while, so a newcomer's own robbery gives way to it */
  shared?: boolean;
}

/** How far a drill has got: seconds drilled, and where it still jams */
interface Bore { drilled: number; jams: number[] }
export interface OuterDoor extends Bore {
  /** `ajar`: a release or the police have opened it enough to slip through */
  way: 'open' | 'shut' | 'ajar';
  /** Drilled through: it can't lock any more */
  broken: boolean;
  /** Somebody nearby has called the police */
  called: boolean;
  /** Seconds since it slammed; null while it hasn't */
  slam: number | null;
  /** Seconds since somebody inside pulled the emergency release */
  release: number | null;
  /** The police opened it, and threw in a flashbang */
  raided: boolean;
}

export type VaultClue = 'seen' | 'door' | 'drill' | 'noise' | 'called' | 'wire' | 'box';
export type VaultGrant = StoreGrant | { seq: number; to: string; value: number; kind: 'loot' | 'told' | 'out' | 'flash' };

export type VaultAct =
  | { do: 'lift' | 'open' | 'fix' | 'lid' | 'chain' | 'release' | 'called' }
  /** `value`: the part in the drill (data/benchParts.ts) */
  | { do: 'fitOuter' | 'fitGate'; value?: number }
  | JamAct
  /** Taking the bag after the last one means the case of Precision Parts */
  | { do: 'take' | 'snip'; i: number }
  | { do: 'drop'; i: number; pos: Vec3 }
  | { do: 'bag'; i: number }
  | { do: 'cover' | 'tie'; npc: string }
  | { do: 'hurt'; npc: string; value: number }
  | { do: 'noise'; pos: Vec3 }
  /** Lean on the drill, or let go; trip the breaker */
  | { do: 'push'; value: number }
  | { do: 'flip' };

export type VaultJob = HeistJob<VaultAct>;

/** On a bag in the world: which robbery it is from. `rang` once that robbery's alarm has gone out, which ends its clean bonus */
export interface HeistLoot { heist: VaultId; epoch: number; visit: number; loot: number; rang?: boolean }

/** In the career: every robbery as it stood, whose drill is on it, and the bags already turned into money */
export interface VaultSave { states: Partial<Record<VaultId, { state: VaultState; drill: boolean; jammer?: boolean }>>; paid: string[] }

const KEEP_GRANTS = 24;
/** How often the guard with the key is on duty */
const KEY_DAYS = 0.55;
const pick = (seed: number, salt: number, n: number) => Math.floor(roll(seed, salt) * n);

export function planFor(def: VaultDef, seed: number, last?: VaultPlan): VaultPlan {
  // the key guard is never off two days running, so a day's wait always helps
  const onDuty = last?.keeper === null || roll(seed, 1) < KEY_DAYS;
  const shelves = Array.from({ length: def.shelves }, (_, i) => ({ i, at: roll(seed, 20 + i) })).sort((a, b) => a.at - b.at).slice(0, def.loot.length).map(({ i }) => i);
  return {
    keeper: onDuty ? guardId(def, 1 + pick(seed, 2, 2)) : null,
    alarm: pick(seed, 3, def.alarms.length), chained: WAYS_IN[pick(seed, 4, WAYS_IN.length)], round: pick(seed, 5, def.rounds.length), shelves,
  };
}

const guardId = (def: VaultDef, n: number) => `${def.id}_guard_${n}`;

export function newVault(def: VaultDef, places: VaultPlaces | null, seed: number, epoch = seed, visit = 0, last?: VaultPlan, rev = 0, day = 0): VaultState {
  const plan = planFor(def, seed, last);
  return {
    id: def.id, epoch, rev, visit, seed, plan, day, key: false, chainOff: false,
    outer: def.outer ? shutDoor(seed) : null,
    gate: { open: false, drilled: 0, jams: newJams(DRILL.gate.sec, roll(seed, 6), roll(seed, 7)) },
    drill: null,
    alarm: { run: createBigScoreHeist({ siteId: def.buildingId, seed, minBags: 1, totalBags: def.loot.length }), cut: false, rung: 0, why: 'seen' },
    taken: def.loot.map(() => false), bags: [], nextBag: 1,
    crew: places ? def.rounds[plan.round].map((round, i) => ({
      ...member(guardId(def, i + 1), 'guard', places.walk.nodes[round[pick(seed, 8 + i, round.length)]]),
      ...(plan.keeper === guardId(def, i + 1) ? { name: def.keyGuard, keys: true as const } : { name: def.guard }), ...(def.cops ? { cop: true as const } : {}),
    })) : [],
    closed: 0, empty: 0, grants: [], nextGrant: 1,
  };
}

/** The drill always jams once, and half the time twice */
const newJams = (sec: number, a: number, b: number) => [(0.16 + a * 0.28) * sec, ...(b < 0.5 ? [(0.6 + b * 0.48) * sec] : [])];
const shutDoor = (seed: number): OuterDoor => ({ way: 'shut', broken: false, called: false, slam: null, release: null, raided: false, drilled: 0, jams: newJams(DRILL.outer.sec, roll(seed, 9), roll(seed, 10)) });

/** What the robbery needs to know of the town and the players */
export interface VaultWorld extends CrewWorld { hour: number; day: number }

export class VaultHeist implements HostedHeist<VaultState, VaultAct> {
  readonly def: VaultDef;
  readonly places: VaultPlaces | null;
  state: VaultState;
  readonly crew: StoreCrew;
  dirty = false;
  private readonly push = new DrillPush();
  private readonly breaker = new BreakerWatch();
  /** Seconds until the drill's noise next carries to the guards */
  private noiseSec = 0;
  /** Somebody is behind the slammed door (host only) */
  private trapped = false;
  private day = 0;
  /** Which stop of their round each guard is on (host only) */
  private readonly stops = new Map<string, number>();
  readonly officers;

  constructor(id: VaultId, city: CityConfig, private readonly random: () => number) {
    this.def = VAULTS[id];
    this.places = vaultPlaces(city, this.def);
    this.state = newVault(this.def, this.places, this.newSeed());
    this.officers = {
      ids: (wave: number) => Array.from({ length: VAULT.waves[Math.min(wave, VAULT.waves.length) - 1] }, (_, i) => `${id}_officer_${i + 1}`),
      firstSec: VAULT.officersSec, nextSec: VAULT.nextOfficersSec, from: this.def.officersFrom, sweep: this.def.sweep,
    };
    this.crew = new StoreCrew(this);
  }

  private newSeed() { return Math.floor(this.random() * 2 ** 31); }

  get bounds() { return this.places?.bounds ?? null; }
  loot(i: number): LootDef { return this.def.loot[i]; }
  shelf(i: number): Spot { return this.places!.shelves[this.state.plan.shelves[i]]; }
  /** The shelf no bag stands on, where the case of Precision Parts is */
  get caseShelf(): Spot {
    const { shelves } = this.places!, i = shelves.findIndex((_, k) => !this.state.plan.shelves.includes(k));
    const s = shelves[i], rack = shelves.slice(i < 3 ? 0 : 3, i < 3 ? 3 : 6);
    // clear of the rack's own steel: in front of the evidence cage's rail, and beside the casino's posts, towards the rack's middle
    if (this.def.id === 'lockup') return { ...s, x: s.x + Math.sin(s.yaw) * 0.27, z: s.z + Math.cos(s.yaw) * 0.27 };
    const side = (p: Spot) => p.x * Math.cos(s.yaw) - p.z * Math.sin(s.yaw);
    const by = 0.21 * Math.sign(rack.reduce((sum, p) => sum + side(p), 0) / 3 - side(s));
    return { ...s, x: s.x + Math.cos(s.yaw) * by, z: s.z - Math.sin(s.yaw) * by };
  }

  /** Which day it is in town, for a place set out before its first step */
  today(day: number): void { this.day = day; }

  /** Another day: fresh bags, and everything that can move somewhere else */
  restock(): void {
    const { state: s } = this;
    this.replace({ ...newVault(this.def, this.places, this.newSeed(), s.epoch, s.visit + 1, s.plan, s.rev, this.day), grants: s.grants, nextGrant: s.nextGrant, shared: s.shared });
    this.dirty = true;
  }

  private replace(next: VaultState): void {
    this.state = next;
    this.crew.reset();
    this.stops.clear();
  }

  /**
   * The host's word, or the room's when joining. Of two sessions' robberies one stands,
   * and both sides pick the same (`compareVaults`). Within one, the newer state wins and
   * whatever either side saw taken stays taken. Returns false when ours is the newer and the sender should hear it.
   */
  receive(next: VaultState): boolean {
    const old = this.state, newer = compareVaults(next, old) >= 0;
    if (next.epoch !== old.epoch || next.visit !== old.visit) {
      if (!newer) return false;
      this.replace(next);
      return true;
    }
    const [to, other] = newer ? [next, old] : [old, next];
    to.taken = to.taken.map((t, i) => t || other.taken[i]);
    if (other.partsTaken) to.partsTaken = true;
    to.key ||= other.key;
    to.gate.open ||= other.gate.open;
    to.gate.drilled = Math.max(to.gate.drilled, other.gate.drilled);
    if (to.outer && other.outer) {
      to.outer.drilled = Math.max(to.outer.drilled, other.outer.drilled);
      if (other.outer.broken && !to.outer.broken) Object.assign(to.outer, { broken: true, way: 'open' });
    }
    to.chainOff ||= other.chainOff;
    to.alarm.rung = Math.max(to.alarm.rung, other.alarm.rung);
    to.nextGrant = Math.max(to.nextGrant, other.nextGrant);
    this.state = to;
    return newer;
  }

  /** Picks a saved robbery up again after a reload. `mine` when the drill on the door is the player's own. */
  restore(saved: VaultState, me: string, mine: boolean, myJammer = false): void {
    this.replace({ ...structuredClone(saved), grants: [], shared: false });
    if (this.state.drill && mine) this.state.drill.by = me;
    const { alarm } = this.state;
    // a friend's jammer went home with them
    if (alarm.jam) alarm.jam = myJammer ? { ...alarm.jam, by: me } : null;
  }

  get stage() { return this.state.alarm.run.escalation; }
  get ringing() { return this.stage === 'loud'; }
  /** The bell has rung on this visit */
  get rang() { return this.state.alarm.rung > 0; }
  /** The chain is on its door right now */
  get chainOn() { return !this.state.chainOff && this.state.closed <= 0; }
  /** Anything a robber did, so the place has to close and restock. Having the key is not one yet. */
  get robbed(): boolean {
    const s = this.state;
    return s.gate.open || s.gate.drilled > 0 || (s.outer?.drilled ?? 0) > 0 || s.drill !== null || s.alarm.cut || Boolean(s.alarm.jam) || this.rang || this.stage !== 'quiet' || s.chainOff || s.taken.includes(true)
      || s.crew.some((n) => n.pose === 'tied' || n.pose === 'down');
  }
  /** Seconds still to drill */
  get drillLeft(): number { const { drill } = this.state; return drill ? Math.ceil((DRILL[drill.on].sec - this.state[drill.on]!.drilled) * drillRates(drill.part).time) : 0; }
  /** Seconds until the emergency release has opened the door */
  get releaseLeft(): number { return Math.ceil(VAULT.releaseSec - (this.state.outer?.release ?? 0)); }
  /** Bags still on their shelves */
  get left(): number { return this.state.taken.filter((t) => !t).length; }

  inside(p: Vec3): boolean {
    const b = this.bounds;
    return Boolean(b && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y > -1 && p.y < 8.8);
  }

  /** In the room behind the outer door */
  inVault(p: Vec3): boolean {
    const { outer } = this.def;
    return Boolean(outer && p.y < 3.5 && this.inArea(p, outer.room));
  }
  /** Nobody gets through the outer door */
  get outerShut(): boolean { return this.state.outer?.way === 'shut'; }

  private inArea(p: Vec3, r: { minX: number; maxX: number; minZ: number; maxZ: number }): boolean {
    const c = this.places?.center;
    return Boolean(c && p.x > c.x + r.minX && p.x < c.x + r.maxX && p.z > c.z + r.minZ && p.z < c.z + r.maxZ);
  }

  offLimits(p: Vec3): boolean {
    return this.state.closed <= 0 && this.inside(p) && !this.def.open.some((r) => this.inArea(p, r) && p.y < r.maxY);
  }

  /** Where loose bags belong to the crew: inside, and in the yard by the getaway spot */
  holdsBag(p: Vec3): boolean { return this.inside(p) || (p.y < 2 && this.inArea(p, this.def.yard)); }

  nearby(p: Vec3, range = 90): boolean {
    const c = this.places?.center;
    return Boolean(c && Math.hypot(p.x - c.x, p.z - c.z) < range);
  }

  tellOff(id: string, out: boolean): void { this.grant(id, { kind: out ? 'out' : 'told', value: 0 }); }

  grant(to: string, g: { kind: 'seen' | 'loot' | 'parts' | 'told' | 'out' | 'flash' | 'jammer' | 'jammer_lost'; value: number } | { kind: 'hit'; value: number; from: Vec3 }): void {
    const s = this.state;
    s.grants.push({ ...g, seq: s.nextGrant++, to } as VaultGrant);
    if (s.grants.length > KEEP_GRANTS) s.grants.shift();
    this.dirty = true;
  }

  /** The robbery has been noticed: the warning starts, unless the alarm's wires are cut */
  warn(why: VaultClue = 'seen'): void {
    const { alarm, closed } = this.state;
    if (alarm.cut || this.stage !== 'quiet' || closed > 0) return;
    triggerHeistDetection(alarm.run, 'spotted');
    alarm.run.alarmGraceSec = VAULT.warningSec;
    alarm.why = why;
    this.dirty = true;
  }

  nextStop(n: CrewMember): string {
    const round = this.def.rounds[this.state.plan.round][Number(n.id.slice(-1)) - 1];
    // there and back again, from wherever on it they start
    const lap = [...round, ...round.slice(1, -1).reverse()];
    const { nodes } = this.places!.walk;
    const nearest = () => lap.reduce((best, id, i) => (dist(nodes[id], n.pos) < dist(nodes[lap[best]], n.pos) ? i : best), 0);
    const stop = ((this.stops.get(n.id) ?? nearest()) + 1) % lap.length;
    this.stops.set(n.id, stop);
    return lap[stop];
  }

  jobs(): { key: string; pos: Vec3; sec: number }[] {
    const s = this.state;
    return [
      ...(this.outerShut && this.trapped ? [{ key: 'raid', pos: this.places!.locks.outer!, sec: 3 }] : []),
      ...(s.drill && !(s.drill.on === 'gate' && this.outerShut) ? [{ key: 'drill', pos: this.places!.locks[s.drill.on]!, sec: VAULT.pullSec }] : []),
      ...s.bags.filter((b) => !(this.outerShut && this.inVault(b.pos))).map((b) => ({ key: `bag:${b.id}`, pos: b.pos, sec: VAULT.seizeSec })),
    ];
  }

  /** What the drill has cut stays cut when they pull it off */
  finish(key: string): void {
    const s = this.state;
    if (key === 'raid') this.raid();
    else if (key === 'drill') s.drill = null;
    else s.bags = s.bags.filter((x) => `bag:${x.id}` !== key);
  }

  /** Officers who have stood at the slammed door long enough open it, throw in a flashbang and arrest whoever it finds */
  private raid(): void {
    const { outer } = this.state;
    if (!outer || outer.way !== 'shut' || (outer.slam ?? 0) < VAULT.policeOpenSec) return; // still working on it
    Object.assign(outer, { way: 'ajar', raided: true });
    if (this.state.drill?.on === 'outer') this.state.drill = null;
    for (const p of this.players) if (this.inVault(p.pos)) this.grant(p.id, { kind: 'flash', value: 0 });
    this.dirty = true;
  }

  /** Host only: does what a player asked, if it can still be done. True when it was. */
  act(from: string, act: VaultAct): boolean {
    if (!this.places || (this.state.closed > 0 && act.do !== 'bag')) return false;
    const done = this.apply(from, act, this.state, this.places);
    this.dirty ||= done;
    return done;
  }

  private apply(from: string, act: VaultAct, s: VaultState, places: VaultPlaces): boolean {
    switch (act.do) {
      case 'lift':
        if (s.key || !s.plan.keeper) return false;
        return s.key = true;
      case 'open':
        if (!s.key || s.gate.open || s.drill?.on === 'gate') return false;
        return s.gate.open = true;
      case 'fitOuter':
      case 'fitGate': {
        const on = act.do === 'fitGate' ? 'gate' : 'outer';
        if (s.drill || (on === 'gate' ? s.gate.open : !this.outerShut)) return false;
        const part = partOf(act.value, 'drill');
        s.drill = { by: from, on, jammed: false, ...(part ? { part } : {}) };
        this.noiseSec = 0;
        return true;
      }
      case 'release':
        if (!s.outer || !this.outerShut || s.outer.release !== null) return false;
        s.outer.release = 0;
        return true;
      case 'called':
        if (!s.outer || s.outer.called || s.outer.way !== 'open' || s.outer.broken) return false;
        return s.outer.called = true;
      case 'fix':
        if (!s.drill?.jammed) return false;
        freeDrill(s.drill);
        return true;
      case 'push': return this.push.ask(s.drill, act.value > 0);
      case 'flip': return !this.ringing && this.breaker.flip(s);
      case 'take':
        if (act.i === this.def.loot.length) {
          if (!s.gate.open || s.partsTaken) return false;
          this.grant(from, { kind: 'parts', value: CASE_PARTS[this.def.id] });
          return s.partsTaken = true;
        }
        if (!s.gate.open || s.taken[act.i] !== false) return false;
        s.taken[act.i] = true;
        this.grant(from, { kind: 'loot', value: act.i });
        return true;
      case 'lid': return openLid(s.alarm, () => this.warn('box'));
      case 'snip': return snipWire(s.alarm, s.seed, this.def.id, act.i, () => this.warn('wire')) !== null;
      case 'jam': return applyJam(this, from, act, this.players);
      case 'chain':
        if (s.chainOff) return false;
        return s.chainOff = true;
      case 'drop':
        // only a bag that left its shelf, and only once: a copy of one already lying here buys nothing
        if (s.taken[act.i] !== true || s.bags.some((b) => b.loot === act.i)) return false;
        s.bags.push({ id: s.nextBag++, loot: act.i, pos: { ...act.pos } });
        return true;
      case 'bag': {
        const i = s.bags.findIndex((b) => b.id === act.i);
        if (i < 0) return false;
        this.grant(from, { kind: 'loot', value: s.bags[i].loot });
        s.bags.splice(i, 1);
        return true;
      }
      case 'cover': return this.crew.cover(act.npc, from);
      case 'tie': return this.crew.tie(act.npc);
      case 'hurt': return this.crew.hurt(act.npc, act.value, from);
      case 'noise':
        if (Math.hypot(act.pos.x - places.center.x, act.pos.z - places.center.z) > 30 || !this.crew.hear(act.pos)) return false;
        this.warn('noise');
        return true;
    }
  }

  /** The clocks everyone runs, so the drill's screen and the countdowns stay smooth between messages */
  private tick(dt: number): void {
    const { outer, drill, alarm } = this.state;
    if (drill) warmDrill(drill, dt);
    if (drill && !drill.jammed) {
      const bore = this.state[drill.on]!;
      bore.drilled = Math.min(bore.jams[0] ?? DRILL[drill.on].sec, bore.drilled + dt * drillSpeed(drill));
    }
    stepJam(alarm, dt);
    if (this.ringing) alarm.rung += dt;
    if (outer && outer.slam !== null) outer.slam += dt;
    if (outer && outer.release !== null) outer.release = Math.min(VAULT.releaseSec, outer.release + dt);
    if (this.state.closed > 0) this.state.closed = Math.max(0.01, this.state.closed - dt);
  }

  /** A guest only runs the clocks; the host's messages decide what they lead to */
  follow(dt: number): void {
    this.tick(dt);
    const { run } = this.state.alarm;
    if (run.escalation === 'alarm_delay' && !jamOn(this.state.alarm)) run.alarmGraceSec = Math.max(0, run.alarmGraceSec - dt);
  }

  /** Host only. Returns true on the tick the bell starts. */
  step(dt: number, world: VaultWorld): boolean {
    if (!this.places) return false;
    this.players = world.players;
    this.day = world.day;
    // a new day, with nobody about and nothing touched: other guards, other shelves
    if (this.state.day !== world.day && !this.robbed && this.state.closed <= 0 && !world.players.some((p) => this.nearby(p.pos))) this.restock();
    const s = this.state, { drill } = s, held = jamOn(s.alarm);
    this.tick(dt);
    if (held && !jamOn(s.alarm) && wipeWarning(s.alarm)) this.dirty = true;
    if (s.closed > 0) {
      if (s.closed <= 0.01) this.restock();
      else this.crew.step(dt, world); // officers still on their way out
      return false;
    }
    const ran = drill && !drill.jammed;
    if (drill && this.push.step(drill, dt, world.random, s[drill.on]!.jams)) this.dirty = true;
    if (drill && !drill.jammed) {
      const bore = s[drill.on]!;
      if (bore.jams.length && bore.drilled >= bore.jams[0]) {
        bore.jams.splice(0, drillRates(drill.part).oneJam ? bore.jams.length : 1);
        drill.jammed = true;
        this.dirty = true;
      } else if (bore.drilled >= DRILL[drill.on].sec) {
        if (drill.on === 'gate') s.gate.open = true;
        else Object.assign(s.outer!, { way: 'open', broken: true });
        s.drill = null;
        this.dirty = true;
      }
    }
    // a screech, unless a foot of steel is between
    if (ran && drill.jammed && !drillRates(drill.part).quietJam && !(drill.on === 'gate' && this.outerShut)) this.crew.hear(this.places.locks[drill.on]!, JAM_HEARD.vault);
    this.noticed(dt);
    this.breaker.step(s, this.places.breaker, this.crew, dt);
    if (s.outer) this.stepOuter(s.outer, world);
    const bell = !alarmWaits(s.alarm) && stepHeistEngine(s.alarm.run, dt).openedSearchZone;
    if (bell) {
      s.chainOff = true; // every way out is thrown open
      this.dirty = true;
    }
    this.crew.step(dt, world);
    s.empty = world.players.some((p) => this.inside(p.pos) || this.holdsBag(p.pos) || nearJammer(this, p.pos)) ? 0 : s.empty + dt;
    const swept = this.ringing && this.crew.cleared || s.empty >= VAULT.emptySec && !this.crew.policed || s.empty >= VAULT.abandonedSec;
    if (s.empty > 0 && this.robbed && swept) this.close();
    return bell;
  }

  /** The door that stands open in business hours: an alarm or a call to the police slams it, and then only a drill, the
   *  release inside or the police open it */
  private stepOuter(outer: OuterDoor, world: VaultWorld): void {
    const set = (to: Partial<OuterDoor>) => { Object.assign(outer, to); this.dirty = true; };
    const inside = world.players.filter((p) => this.inVault(p.pos)), { x, z } = this.places!.locks.outer!;
    if (outer.way === 'open' && outer.slam === null && !outer.broken && (this.ringing || outer.called)) {
      // it waits for whoever is in the doorway
      if (world.players.some((p) => Math.hypot(p.pos.x - x, p.pos.z - z - 0.6) < 1.1)) return;
      set({ way: 'shut', slam: 0 });
      // they were called to a robbery: they come in
      if (!this.ringing && (this.robbed || inside.some((p) => p.masked))) {
        triggerHeistDetection(this.state.alarm.run, 'loud');
        this.state.alarm.why = 'called';
      }
    } else if (outer.way === 'shut' && outer.release !== null && outer.release >= VAULT.releaseSec) {
      set({ way: 'ajar' });
      if (this.state.drill?.on === 'outer') this.state.drill = null;
    } else if (!this.robbed && !inside.length) {
      const { opens, shuts } = this.def.outer!, day = world.hour >= opens && world.hour < shuts;
      if (outer.slam !== null && outer.slam < VAULT.calmSec) return;
      if (outer.slam !== null) set({ ...shutDoor(this.state.seed) }); // a false alarm
      if (day !== (outer.way === 'open')) set({ way: day ? 'open' : 'shut' });
    }
    this.trapped = this.ringing && outer.way === 'shut' && outer.slam !== null && inside.length > 0;
  }

  private players: VaultWorld['players'] = [];

  /** Guards come to the drill's noise, and know a drill or an open vault for what it is when they are close to it */
  private noticed(dt: number): void {
    const { drill, gate, crew } = this.state, running = drill !== null && !drill.jammed;
    if (!running && !gate.open) return;
    const on = running ? drill.on : 'gate', lock = this.places!.locks[on]!;
    if (on === 'gate' && this.outerShut) return; // a foot of steel between
    if (running && (this.noiseSec -= dt) <= 0) {
      this.noiseSec = 4;
      this.crew.hear(lock, DRILL[on].heard * (running ? drillHeard(drill) : 1));
    }
    if (this.stage !== 'quiet' || this.state.alarm.cut) return;
    const range = running ? VAULT.drillSeen : VAULT.openSeen;
    if (crew.some((n) => n.role === 'guard' && !n.pose && Math.abs(n.pos.y - lock.y) < 2 && dist(n.pos, lock) < range)) this.warn(running ? 'drill' : 'door');
  }

  private close(): void {
    const s = this.state;
    loseJammer(this);
    s.closed = VAULT.reopenSec;
    s.bags = s.bags.filter((b) => !this.inside(b.pos)); // what you got out to the yard is still yours to fetch
    s.drill = null;
    s.gate = { ...s.gate, open: false };
    if (s.outer) s.outer = { ...s.outer, way: 'shut', slam: null, release: null };
    s.alarm.run.escalation = 'quiet';
    s.crew = s.crew.filter((n) => n.role === 'officer' && !n.pose);
    this.dirty = true;
  }

  takeUpdate(crewMoving: boolean): VaultState | null {
    if (!this.dirty && !crewMoving) return null;
    this.dirty = false;
    this.state.rev++;
    return this.state;
  }

  /** What [E] does for someone standing here. A jammer at their feet waits until there is nothing else to do */
  jobAt(me: Parameters<VaultHeist['jobBeside']>[0]): VaultJob | null {
    const job = this.jobBeside(me);
    return job?.act ? job : jammerAt(this.state.alarm, me) ?? job;
  }

  /** The nearest thing they are looking at */
  jobBeside(me: { pos: Vec3; yaw: number; masked: boolean; belt: { drill: boolean; cutters: boolean }; handsFull: boolean }): VaultJob | null {
    const places = this.places, s = this.state, { plan, outer, gate } = s;
    if (!places || !this.nearby(me.pos, JOB_RANGE)) return null;
    let best: VaultJob | null = null, bestD = Infinity;
    /** `front`: only from the side it faces, so nothing is reached through its wall */
    const offer = (at: Vec3 & { yaw?: number }, reach: number, front: boolean, job: () => VaultJob | null) => {
      const dx = at.x - me.pos.x, dz = at.z - me.pos.z, d = Math.hypot(dx, dz);
      if (d > reach || d >= bestD || Math.abs(at.y - me.pos.y) > 1.8) return;
      if (front && dx * Math.sin(at.yaw!) + dz * Math.cos(at.yaw!) > 0.05) return;
      if (d > 0.35 && (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)) / d < 0.5) return;
      const found = job();
      if (found) [best, bestD] = [found, d];
    };
    const masked = (job: VaultJob): VaultJob => me.masked ? job : { key: 'mask', label: 'Put on your mask [X] to rob this place', sec: 0 };
    for (const n of s.crew) {
      if (n.pose === 'handsUp') offer(n.pos, 1.9, false, () => ({ key: `tie:${n.id}`, label: 'Hold to tie them up', sec: 2, act: { do: 'tie', npc: n.id } }));
      if (n.id !== plan.keeper || s.key || n.pose === 'handsUp') continue;
      // off a belt: from behind while they are on their feet, from anywhere once they are not
      const behind = (me.pos.x - n.pos.x) * Math.sin(n.yaw) + (me.pos.z - n.pos.z) * Math.cos(n.yaw) < 0;
      offer(n.pos, 1.9, false, () => n.pose || (behind && !n.alert)
        ? { key: 'lift', label: n.pose ? 'Hold to take the bar door key off their belt' : 'Hold to lift the bar door key off their belt', sec: VAULT.liftSec, act: { do: 'lift' } } : null);
    }
    for (const b of s.bags) offer(b.pos, 1.8, false, () => {
      const { name } = this.loot(b.loot);
      return { key: `bag:${b.id}`, label: me.handsFull ? 'Your hands are full' : `Hold to pick up: ${name}`, sec: me.handsFull ? 0 : VAULT.looseSec, act: me.handsFull ? undefined : { do: 'bag', i: b.id } };
    });
    if (s.closed > 0) return best;
    offer({ ...places.alarms[plan.alarm], y: places.alarms[plan.alarm].y - 1.5 }, 1.8, true, () => {
      if (s.alarm.cut) return null;
      if (this.ringing) return { key: 'late', label: 'Too late: the alarm has gone out', sec: 0 };
      return masked({ key: 'wires', label: boxLabel(this.state.alarm, !me.belt.cutters), sec: 0, act: { do: 'lid' }, wires: { at: places.alarms[plan.alarm], site: this.def.id, byHand: !me.belt.cutters } });
    });
    offer({ ...places.breaker, y: places.breaker.y - 1.5 }, 1.8, true, () => {
      const { label, flips } = breakerLabel(s.breaker);
      return this.ringing ? null : { key: 'breaker', label, sec: 0, ...(flips ? { act: { do: 'flip' } } : {}) };
    });
    if (this.chainOn) offer(places.chains[plan.chained], plan.chained === 'roof' ? 2.4 : 2, plan.chained !== 'roof', () => me.belt.cutters
      ? masked({ key: 'chain', label: 'Hold to cut the chain', sec: VAULT.chainSec, act: { do: 'chain' } })
      : { key: 'nochain', label: `The ${this.def.chains[plan.chained].name} is chained shut: try another way in, or bring Wire Cutters`, sec: 0 });
    /** The drill at this door: at work, or the one on your belt */
    const drill = (on: DoorId, name: string): VaultJob | null => {
      if (s.drill?.on === on) return s.drill.jammed ? masked({ key: 'fix', label: 'Hold to restart the drill', sec: VAULT.fixSec, act: { do: 'fix' } })
        : { key: 'drilling', label: `Drilling: ${this.drillLeft} s left`, sec: 0, ...(me.masked ? { push: true as const } : {}) };
      if (s.drill || !me.belt.drill) return null;
      return masked({ key: 'fit', label: `Hold to fix the drill to the ${name}`, sec: VAULT.fitSec, act: { do: on === 'gate' ? 'fitGate' : 'fitOuter' } });
    };
    if (outer && places.release && this.outerShut && this.inVault(me.pos)) offer(places.release, 1.9, true, () => outer.release === null
      ? { key: 'release', label: 'Hold to pull the emergency release', sec: VAULT.pullReleaseSec, act: { do: 'release' } }
      : { key: 'releasing', label: `The door opens in ${this.releaseLeft} s`, sec: 0 });
    if (outer && places.locks.outer && this.outerShut) offer(places.locks.outer, 2.4, true, () => drill('outer', `${this.def.room} door`)
      ?? { key: 'locked', label: outer.slam !== null ? 'Slammed shut: only a Thermal Vault Drill opens it from here' : `Shut until ${clock12(this.def.outer!.opens)}: come back then, or bring a Thermal Vault Drill`, sec: 0 });
    if (!gate.open) offer(places.locks.gate, 2, true, () => (s.drill?.on !== 'gate' && s.key
      ? masked({ key: 'open', label: 'Hold to unlock the bar door', sec: VAULT.openSec, act: { do: 'open' } })
      : drill('gate', 'bar door') ?? { key: 'locked', label: `Locked bar door: a guard has the key on some days, or bring a Thermal Vault Drill`, sec: 0 }));
    if (gate.open) s.taken.forEach((gone, i) => {
      if (!gone) offer(this.shelf(i), 1.7, false, () => {
        const { name, value, heavy } = this.loot(i);
        if (me.handsFull) return { key: 'full', label: 'Your hands are full: take that to your car first', sec: 0 };
        return masked({ key: `take:${i}`, label: `Hold to take: ${name}, $${value.toLocaleString()}${heavy ? ' (heavy)' : ''}`, sec: heavy ? VAULT.heavySec : VAULT.lightSec, act: { do: 'take', i } });
      });
    });
    if (gate.open && !s.partsTaken) offer(this.caseShelf, 1.7, false, () => masked({ key: 'parts', label: 'Hold to take: Precision Parts', sec: VAULT.lightSec, act: { do: 'take', i: s.taken.length } }));
    return best;
  }
}

/** 22 is 10 PM */
export const clock12 = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 4;
