import { VAULT, VAULTS, WAYS_IN, vaultPlaces, type LootDef, type Spot, type VaultDef, type VaultId, type VaultPlaces, type WayIn } from '../data/vaultHeist';
import type { CityConfig, Vec3 } from '../data/types';
import { createBigScoreHeist, stepHeistEngine, triggerHeistDetection, type HeistRunState } from './heistEngine';
import type { HeistJob, HostedHeist } from './robberyBase';
import { member, StoreCrew, type CrewMember, type CrewWorld } from './storeCrew';
import { roll, type StoreGrant } from './storeHeist';

/**
 * Robbing a vault: the casino's and the precinct's evidence cage, both described in data/vaultHeist.ts. Like the Gem
 * Exchange (storeHeist.ts), one plain `VaultState` holds the whole robbery, only the host changes it, everyone asks with a
 * `VaultAct`, and whoever gets something is told by a numbered grant.
 *
 * The building never changes; `VaultPlan` is what does, picked from a seed for every visit. Nothing ends the robbery early:
 * being seen starts the alarm's countdown, and the card, the drilling and the bags so far all still count.
 */
export interface VaultPlan {
  /** Which of the building's card spots, or -1 when a guard has it on their belt */
  card: number;
  /** The guard with the card, when one has it */
  holder: string | null;
  alarm: number;
  /** The way in that is chained tonight */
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
  /** Somebody in the crew has the keycard */
  card: boolean;
  chainOff: boolean;
  door: { open: boolean; /** Seconds drilled */ drilled: number; /** Where the drill still jams */ jams: number[];
    /** The time lock's clock, once it is running */ left: number | null; /** The time lock has shut it: the card is no use now */ sealed: boolean };
  drill: { by: string; jammed: boolean } | null;
  alarm: { run: HeistRunState; cut: boolean; jammed: boolean; /** Seconds the bell has rung */ rung: number; /** What gave you away */ why: VaultClue };
  /** For each bag, whether it is off its shelf */
  taken: boolean[];
  /** Bags set down in the building or its yard */
  bags: { id: number; loot: number; pos: Vec3 }[];
  nextBag: number;
  crew: CrewMember[];
  closed: number;
  empty: number;
  grants: VaultGrant[];
  nextGrant: number;
  /** Friends have been in this one together for a while, so a newcomer's own robbery gives way to it */
  shared?: boolean;
}

export type VaultClue = 'seen' | 'door' | 'drill' | 'noise';
export type VaultGrant = StoreGrant | { seq: number; to: string; value: number; kind: 'loot' | 'told' | 'out' };

export type VaultAct =
  | { do: 'card' | 'lift' | 'open' | 'fit' | 'fix' | 'cut' | 'jam' | 'chain' }
  | { do: 'take'; i: number }
  | { do: 'drop'; i: number; pos: Vec3 }
  | { do: 'bag'; i: number }
  | { do: 'cover' | 'tie'; npc: string }
  | { do: 'hurt'; npc: string; value: number }
  | { do: 'noise'; pos: Vec3 };

export type VaultJob = HeistJob<VaultAct>;

/** On a bag in the world: which robbery it is from. `rang` once that robbery's alarm has gone out, which ends its clean bonus */
export interface HeistLoot { heist: VaultId; epoch: number; visit: number; loot: number; rang?: boolean }

/** In the career: every robbery as it stood, whose drill is on it, and the bags already turned into money */
export interface VaultSave { states: Partial<Record<VaultId, { state: VaultState; drill: boolean }>>; paid: string[] }

const KEEP_GRANTS = 24;
const pick = (seed: number, salt: number, n: number) => Math.floor(roll(seed, salt) * n);

export function planFor(def: VaultDef, seed: number, last?: VaultPlan): VaultPlan {
  // the card is never in the same place twice running, so no two visits in a row are alike
  const spots = [-1, ...def.cards.map((_, i) => i)].filter((i) => i !== last?.card);
  const card = spots[pick(seed, 1, spots.length)];
  const shelves = Array.from({ length: def.shelves }, (_, i) => ({ i, at: roll(seed, 20 + i) })).sort((a, b) => a.at - b.at).slice(0, def.loot.length).map(({ i }) => i);
  return {
    card, holder: card < 0 ? guardId(def, 1 + pick(seed, 2, 2)) : null,
    alarm: pick(seed, 3, def.alarms.length), chained: WAYS_IN[pick(seed, 4, WAYS_IN.length)], round: pick(seed, 5, def.rounds.length), shelves,
  };
}

const guardId = (def: VaultDef, n: number) => `${def.id}_guard_${n}`;

export function newVault(def: VaultDef, places: VaultPlaces | null, seed: number, epoch = seed, visit = 0, last?: VaultPlan, rev = 0): VaultState {
  const plan = planFor(def, seed, last);
  return {
    id: def.id, epoch, rev, visit, seed, plan, card: false, chainOff: false,
    door: { open: false, drilled: 0, jams: newJams(roll(seed, 6), roll(seed, 7)), left: null, sealed: false },
    drill: null,
    alarm: { run: createBigScoreHeist({ siteId: def.buildingId, seed, minBags: 1, totalBags: def.loot.length }), cut: false, jammed: false, rung: 0, why: 'seen' },
    taken: def.loot.map(() => false), bags: [], nextBag: 1,
    crew: places ? def.rounds[plan.round].map((round, i) => ({
      ...member(guardId(def, i + 1), 'guard', places.walk.nodes[round[pick(seed, 8 + i, round.length)]]), name: def.guard, ...(def.cops ? { cop: true as const } : {}),
    })) : [],
    closed: 0, empty: 0, grants: [], nextGrant: 1,
  };
}

/** The drill always jams once, and half the time twice */
const newJams = (a: number, b: number) => [8 + a * 14, ...(b < 0.5 ? [30 + b * 24] : [])];

export class VaultHeist implements HostedHeist<VaultState, VaultAct> {
  readonly def: VaultDef;
  readonly places: VaultPlaces | null;
  state: VaultState;
  readonly crew: StoreCrew;
  dirty = false;
  /** Seconds until the drill's noise next carries to the guards */
  private noiseSec = 0;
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

  /** A new night: fresh bags, and everything that can move somewhere else */
  restock(): void {
    const { state: s } = this;
    this.replace({ ...newVault(this.def, this.places, this.newSeed(), s.epoch, s.visit + 1, s.plan, s.rev), grants: s.grants, nextGrant: s.nextGrant });
    this.dirty = true;
  }

  private replace(next: VaultState): void {
    this.state = next;
    this.crew.reset();
    this.stops.clear();
  }

  /**
   * The host's word, or the room's when joining. Of two sessions' robberies one stands,
   * and both sides pick the same (`outranks`). Within one, the newer state wins and
   * whatever either side saw taken stays taken. Returns false when ours is the newer and the sender should hear it.
   */
  receive(next: VaultState): boolean {
    const old = this.state;
    if (next.epoch === old.epoch ? next.visit < old.visit : outranks(old, next)) return false;
    if (next.epoch !== old.epoch || next.visit !== old.visit) {
      this.replace(next);
      return true;
    }
    const newer = next.rev >= old.rev, [to, other] = newer ? [next, old] : [old, next];
    to.taken = to.taken.map((t, i) => t || other.taken[i]);
    to.card ||= other.card;
    to.chainOff ||= other.chainOff;
    to.alarm.rung = Math.max(to.alarm.rung, other.alarm.rung);
    to.nextGrant = Math.max(to.nextGrant, other.nextGrant);
    this.state = to;
    return newer;
  }

  /** Picks a saved robbery up again after a reload. `mine` when the drill on the door is the player's own. */
  restore(saved: VaultState, me: string, mine: boolean): void {
    this.replace({ ...structuredClone(saved), grants: [] });
    if (this.state.drill && mine) this.state.drill.by = me;
  }

  get stage() { return this.state.alarm.run.escalation; }
  get ringing() { return this.stage === 'loud'; }
  /** The bell has rung on this visit */
  get rang() { return this.state.alarm.rung > 0; }
  /** The chain is on its door right now */
  get chainOn() { return !this.state.chainOff && this.state.closed <= 0; }
  /** Anything a robber did, so the place has to close and restock. Finding the card is only looking around. */
  get robbed(): boolean {
    const s = this.state;
    return s.door.open || s.door.drilled > 0 || s.drill !== null || s.alarm.cut || this.rang || this.stage !== 'quiet' || s.chainOff || s.taken.includes(true)
      || s.crew.some((n) => n.pose === 'tied' || n.pose === 'down');
  }
  /** Bags still on their shelves */
  get left(): number { return this.state.taken.filter((t) => !t).length; }

  inside(p: Vec3): boolean {
    const b = this.bounds;
    return Boolean(b && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y > -1 && p.y < 8.8);
  }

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

  grant(to: string, g: { kind: 'seen' | 'loot' | 'told' | 'out'; value: number } | { kind: 'hit'; value: number; from: Vec3 }): void {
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
    // there and back again, from wherever on it tonight starts them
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
      ...(s.drill ? [{ key: 'drill', pos: this.places!.lock, sec: VAULT.pullSec }] : []),
      ...s.bags.map((b) => ({ key: `bag:${b.id}`, pos: b.pos, sec: VAULT.seizeSec })),
    ];
  }

  /** What the drill has cut stays cut when they pull it off */
  finish(key: string): void {
    const s = this.state;
    if (key === 'drill') s.drill = null;
    else s.bags = s.bags.filter((x) => `bag:${x.id}` !== key);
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
      case 'card':
        if (s.card || s.plan.card < 0) return false;
        return s.card = true;
      case 'lift':
        if (s.card || !s.plan.holder) return false;
        return s.card = true;
      case 'open':
        if (!s.card || s.door.open || s.door.sealed || s.drill) return false;
        return s.door.open = true;
      case 'fit':
        if (s.drill || s.door.open) return false;
        s.drill = { by: from, jammed: false };
        this.noiseSec = 0;
        return true;
      case 'fix':
        if (!s.drill?.jammed) return false;
        s.drill.jammed = false;
        return true;
      case 'take':
        if (!s.door.open || s.taken[act.i] !== false) return false;
        s.taken[act.i] = true;
        this.grant(from, { kind: 'loot', value: act.i });
        return true;
      case 'cut':
        if (s.alarm.cut || this.ringing) return false;
        s.alarm.cut = true;
        s.alarm.run.escalation = 'quiet';
        s.alarm.run.alarmGraceSec = 0;
        return true;
      case 'jam':
        if (s.alarm.jammed || this.stage !== 'alarm_delay') return false;
        s.alarm.jammed = true;
        s.alarm.run.alarmGraceSec += VAULT.jammerSec;
        return true;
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
    const { door, drill, alarm } = this.state;
    if (drill && !drill.jammed) door.drilled = Math.min(door.jams[0] ?? VAULT.drillSec, door.drilled + dt);
    if (this.ringing) alarm.rung += dt;
    if (this.ringing && door.open) door.left = Math.max(0.01, (door.left ?? VAULT.timeLockSec) - dt);
    if (this.state.closed > 0) this.state.closed = Math.max(0.01, this.state.closed - dt);
  }

  /** A guest only runs the clocks; the host's messages decide what they lead to */
  follow(dt: number): void {
    this.tick(dt);
    const { run } = this.state.alarm;
    if (run.escalation === 'alarm_delay') run.alarmGraceSec = Math.max(0, run.alarmGraceSec - dt);
  }

  /** Host only. Returns true on the tick the bell starts. */
  step(dt: number, world: CrewWorld): boolean {
    if (!this.places) return false;
    const s = this.state, { door, drill } = s;
    this.tick(dt);
    if (s.closed > 0) {
      if (s.closed <= 0.01) this.restock();
      else this.crew.step(dt, world); // officers still on their way out
      return false;
    }
    if (drill && !drill.jammed) {
      if (door.jams.length && door.drilled >= door.jams[0]) {
        door.jams.shift();
        drill.jammed = true;
        this.dirty = true;
      } else if (door.drilled >= VAULT.drillSec) {
        door.open = true;
        s.drill = null;
        this.dirty = true;
      }
    }
    if (door.left !== null && door.left <= 0.01) {
      s.door = { open: false, drilled: 0, jams: newJams(world.random(), world.random()), left: null, sealed: true };
      this.dirty = true;
    }
    this.noticed(dt);
    const bell = stepHeistEngine(s.alarm.run, dt).openedSearchZone;
    if (bell) {
      s.chainOff = true; // every way out is thrown open
      this.dirty = true;
    }
    this.crew.step(dt, world);
    s.empty = world.players.some((p) => this.inside(p.pos) || this.holdsBag(p.pos)) ? 0 : s.empty + dt;
    const swept = this.ringing && this.crew.cleared || s.empty >= VAULT.emptySec && !this.crew.policed || s.empty >= VAULT.abandonedSec;
    if (s.empty > 0 && this.robbed && swept) this.close();
    return bell;
  }

  /** Guards come to the drill's noise, and know a drill or an open vault for what it is when they are close to it */
  private noticed(dt: number): void {
    const { drill, door, crew } = this.state, { lock } = this.places!;
    const running = drill !== null && !drill.jammed;
    if (!running && !door.open) return;
    if (running && (this.noiseSec -= dt) <= 0) {
      this.noiseSec = 4;
      this.crew.hear(lock, VAULT.drillHeard);
    }
    if (this.stage !== 'quiet' || this.state.alarm.cut) return;
    const range = running ? VAULT.drillSeen : VAULT.openSeen;
    if (crew.some((n) => n.role === 'guard' && !n.pose && Math.abs(n.pos.y - lock.y) < 2 && dist(n.pos, lock) < range)) this.warn(running ? 'drill' : 'door');
  }

  private close(): void {
    const s = this.state;
    s.closed = VAULT.reopenSec;
    s.bags = s.bags.filter((b) => !this.inside(b.pos)); // what you got out to the yard is still yours to fetch
    s.drill = null;
    s.door = { ...s.door, open: false, left: null };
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

  /** What [E] does for someone standing here: the nearest thing they are looking at */
  jobAt(me: { pos: Vec3; yaw: number; masked: boolean; belt: { drill: boolean; cutters: boolean }; handsFull: boolean }): VaultJob | null {
    const places = this.places, s = this.state, { plan, door } = s;
    if (!places || !this.nearby(me.pos, 40)) return null;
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
      if (n.id !== plan.holder || s.card || n.pose === 'handsUp') continue;
      // off a belt: from behind while they are on their feet, from anywhere once they are not
      const behind = (me.pos.x - n.pos.x) * Math.sin(n.yaw) + (me.pos.z - n.pos.z) * Math.cos(n.yaw) < 0;
      offer(n.pos, 1.9, false, () => n.pose || (behind && !n.alert)
        ? { key: 'lift', label: n.pose ? `Hold to take the ${this.def.room} keycard off their belt` : `Hold to lift the ${this.def.room} keycard off their belt`, sec: VAULT.liftSec, act: { do: 'lift' } } : null);
    }
    for (const b of s.bags) offer(b.pos, 1.8, false, () => {
      const { name } = this.loot(b.loot);
      return { key: `bag:${b.id}`, label: me.handsFull ? 'Your hands are full' : `Pick up: ${name}`, sec: 0, act: me.handsFull ? undefined : { do: 'bag', i: b.id } };
    });
    if (s.closed > 0) return best;
    if (!s.card && plan.card >= 0) offer(places.cards[plan.card], 1.8, false, () => ({ key: 'card', label: `Hold to take the ${this.def.room} keycard`, sec: VAULT.cardSec, act: { do: 'card' } }));
    offer({ ...places.alarms[plan.alarm], y: places.alarms[plan.alarm].y - 1.5 }, 1.8, true, () => {
      if (s.alarm.cut) return null;
      if (this.ringing) return { key: 'late', label: 'Too late: the alarm has gone out', sec: 0 };
      return masked(me.belt.cutters ? { key: 'cut', label: 'Hold to cut the alarm wires', sec: VAULT.cutSec, act: { do: 'cut' } }
        : { key: 'cut', label: 'Hold to pull the alarm wires out by hand (faster with Wire Cutters)', sec: VAULT.handCutSec, act: { do: 'cut' } });
    });
    if (this.chainOn) offer(places.chains[plan.chained], plan.chained === 'roof' ? 2.4 : 2, plan.chained !== 'roof', () => me.belt.cutters
      ? masked({ key: 'chain', label: 'Hold to cut the chain', sec: VAULT.chainSec, act: { do: 'chain' } })
      : { key: 'nochain', label: `The ${this.def.chains[plan.chained].name} is chained shut tonight: try another way in, or bring Wire Cutters`, sec: 0 });
    offer(places.lock, 2, true, () => {
      if (door.open) return null;
      if (s.drill?.jammed) return masked({ key: 'fix', label: 'Hold to restart the drill', sec: VAULT.fixSec, act: { do: 'fix' } });
      if (s.drill) return { key: 'drilling', label: `Drilling: ${Math.ceil(VAULT.drillSec - door.drilled)} s left`, sec: 0 };
      if (s.card && !door.sealed) return masked({ key: 'open', label: `Hold to open the ${this.def.room} with the keycard`, sec: VAULT.openSec, act: { do: 'open' } });
      if (me.belt.drill) return masked({ key: 'fit', label: `Hold to fix the drill to the ${this.def.room} door`, sec: VAULT.fitSec, act: { do: 'fit' } });
      return { key: 'locked', label: door.sealed ? 'The time lock has shut it: only a Thermal Vault Drill opens it now' : `Locked ${this.def.room}: find its keycard, or bring a Thermal Vault Drill`, sec: 0 };
    });
    if (door.open) s.taken.forEach((gone, i) => {
      if (!gone) offer(this.shelf(i), 1.7, false, () => {
        const { name, value, heavy } = this.loot(i);
        if (me.handsFull) return { key: 'full', label: 'Your hands are full: take that to your car first', sec: 0 };
        return masked({ key: `take:${i}`, label: `Hold to take: ${name}, $${value.toLocaleString()}${heavy ? ' (heavy)' : ''}`, sec: heavy ? VAULT.heavySec : VAULT.lightSec, act: { do: 'take', i } });
      });
    });
    return best;
  }
}

/** Of two different robberies, the room's stands over a newcomer's, then the one further along */
const rank = (s: VaultState) => [Number(Boolean(s.shared)), s.taken.filter(Boolean).length, Number(s.card), s.epoch];
function outranks(a: VaultState, b: VaultState): boolean {
  const [x, y] = [rank(a), rank(b)], i = x.findIndex((v, k) => v !== y[k]);
  return i >= 0 && x[i] > y[i];
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 4;
