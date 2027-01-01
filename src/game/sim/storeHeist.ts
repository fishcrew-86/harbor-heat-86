import { BOX_SPOTS, CASE_SIZE, GEM, GEM_ID, gemPlaces, type GemPlaces } from '../data/jewelryHeist';
import { CASE_PARTS, drillRates, JAM_HEARD, partOf, type PartId } from '../data/benchParts';
import { breakerLabel, BreakerWatch, type Breaker } from './breaker';
import { DrillPush, drillSpeed, freeDrill, warmDrill } from './drillPush';
import type { CityConfig, Vec3 } from '../data/types';
import { compareStores } from '../../../server/storeRank';
import { createBigScoreHeist, stepHeistEngine, triggerHeistDetection } from './heistEngine';
import { alarmWaits, applyJam, JOB_RANGE, jamOn, loseJammer, nearJammer, jammerAt, stepJam, wipeWarning, type JamAct } from './jammer';
import type { HeistJob, HostedHeist } from './robberyBase';
import { member, StoreCrew, type CrewMember, type CrewWorld } from './storeCrew';
import { boxLabel, openLid, snipWire, type AlarmWires } from './wirePanel';

/**
 * Robbing the Harbor Gem Exchange (#558). One plain `StoreState` holds the whole robbery. Only the host changes it:
 * everyone, the host included, asks with a `StoreAct`, and whoever gets something is told by a numbered grant in the state,
 * so two people can never take the same piece. The state is sent whole (net/roomSync.ts) and drawn as it is
 * (render/storeHeistFx.ts).
 */
export interface StoreState {
  /** Which session's robbery this is: grants are numbered within it */
  epoch: number;
  rev: number;
  /** Counts restocks; everything picked at random for a visit comes from `seed` */
  visit: number;
  seed: number;
  /** Which of BOX_SPOTS the alarm box hangs at */
  box: number;
  cases: { broken: boolean; small: boolean; tray: boolean }[];
  safe: { open: boolean; loot: boolean; /** Seconds drilled */ drilled: number; /** Where the drill still jams */ jams: number[] };
  /** The case of Precision Parts is gone from the safe */
  partsTaken?: boolean;
  drill: { by: string; jammed: boolean; part?: PartId; /** Pushed, and how hot it is (sim/drillPush.ts) */ push?: true; heat?: number } | null;
  alarm: AlarmWires & { /** Seconds the bell has rung */ rung: number };
  /** Loose loot inside or in the alley */
  bags: { id: number; value: number; pos: Vec3 }[];
  nextBag: number;
  crew: CrewMember[];
  /** Seconds until it reopens, or 0 while it is open */
  closed: number;
  /** Seconds with nobody inside */
  empty: number;
  grants: StoreGrant[];
  nextGrant: number;
  /** Left out until somebody has tripped it */
  breaker?: Breaker;
  /** Friends have been in this one together for a while, so a newcomer's own robbery gives way to it */
  shared: boolean;
}

export type StoreGrant = { seq: number; to: string; value: number } & (
  | { kind: 'cash' } | { kind: 'bag' } | { kind: 'hit'; from: Vec3 } | { kind: 'seen' } | { kind: 'parts' | 'jammer' | 'jammer_lost' }
);

export type StoreAct =
  | { do: 'smash' | 'small' | 'tray'; i: number }
  | { do: 'fix' | 'lid' }
  /** `i: 1`: the case of Precision Parts in it */
  | { do: 'safe'; i?: number }
  /** `value`: the part in the drill (data/benchParts.ts) */
  | { do: 'fit'; value?: number }
  | JamAct
  | { do: 'snip'; i: number }
  | { do: 'drop'; pos: Vec3; value: number }
  | { do: 'bag'; i: number }
  | { do: 'cover' | 'tie'; npc: string }
  | { do: 'hurt'; npc: string; value: number }
  | { do: 'noise'; pos: Vec3 }
  /** Lean on the drill, or let go; trip the breaker */
  | { do: 'push'; value: number }
  | { do: 'flip' };

/** A player as the store sees them */
export interface StorePlayer {
  id: string;
  pos: Vec3;
  masked: boolean;
  heat: number;
  /** On their feet and able to be shot at */
  onFoot: boolean;
}

export type StoreJob = HeistJob<StoreAct>;

export const roll = (seed: number, salt: number) => {
  let x = Math.imul((seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const KEEP_GRANTS = 24;
/** Not from the town's own dice: those fall the same in every game, and friends' robberies must be told apart */
const newEpoch = () => Math.floor(Math.random() * 2 ** 31);

/** The rounds of the two guards */
const BEATS = {
  gem_guard_1: ['lobby', 'floor_w', 'floor_m', 'floor_e', 'aisle_w', 'aisle_1', 'aisle_2', 'aisle_e'],
  gem_guard_2: ['corridor', 'corridor_e', 'staff_door', 'offices', 'offices_w', 'gallery', 'manager_s', 'balcony'],
} as Record<string, string[]>;

function newCrew(seed: number, places: GemPlaces): CrewMember[] {
  return Object.entries(BEATS).map(([id, beat], i) => member(id, 'guard', places.walk.nodes[beat[(seed >> (i * 4)) % beat.length]]));
}

export function newStore(seed: number, epoch = seed, visit = 0, lastBox = -1, rev = 0): StoreState {
  // never the same spot twice running
  const spots = BOX_SPOTS.map((_, i) => i).filter((i) => i !== lastBox);
  const first = Math.floor(roll(seed, 2) * 6);
  const second = (first + 1 + Math.floor(roll(seed, 3) * 5)) % 6;
  const jams = [8 + roll(seed, 4) * 22, ...(roll(seed, 5) < 0.5 ? [36 + roll(seed, 6) * 18] : [])];
  return {
    epoch, rev, visit, seed, box: spots[Math.floor(roll(seed, 1) * spots.length)],
    cases: Array.from({ length: 6 }, (_, i) => ({ broken: false, small: true, tray: i === first || i === second })),
    safe: { open: false, loot: true, drilled: 0, jams },
    drill: null,
    alarm: { run: createBigScoreHeist({ siteId: GEM_ID, seed }), cut: false, rung: 0 },
    bags: [], nextBag: 1, crew: [], closed: 0, empty: 0, grants: [], nextGrant: 1, shared: false,
  };
}

export class StoreHeist implements HostedHeist<StoreState, StoreAct> {
  readonly places: GemPlaces | null;
  state: StoreState;
  readonly crew: StoreCrew;
  /** Set whenever something other than a running clock changed: time to tell the others */
  dirty = false;
  private readonly push = new DrillPush();
  private readonly breaker = new BreakerWatch();

  constructor(city: CityConfig, private readonly random: () => number) {
    this.places = gemPlaces(city);
    this.state = newStore(Math.floor(random() * 2 ** 31), newEpoch());
    this.crew = new StoreCrew(this);
    if (this.places) this.state.crew = newCrew(this.state.seed, this.places);
  }

  /** Fresh stock, fresh guards, and a new place for the alarm box */
  restock(): void {
    const { state: s } = this;
    this.state = { ...newStore(Math.floor(this.random() * 2 ** 31), s.epoch, s.visit + 1, s.box, s.rev), grants: s.grants, nextGrant: s.nextGrant, shared: s.shared, bags: s.bags.filter((b) => !this.holdsBag(b.pos)), nextBag: s.nextBag };
    if (this.places) this.state.crew = newCrew(this.state.seed, this.places);
    this.crew.reset();
    this.dirty = true;
  }

  /**
   * Another player's store: the host's word, or the room's when joining. Of two robberies or visits one stands, and both
   * sides pick the same (`compareStores`). Within one, the newer state wins and whatever either side saw taken stays taken,
   * so two halves of a dropped connection can't both leave the same tray for later. Returns false when ours stands and the
   * sender should hear it.
   */
  receive(next: StoreState): boolean {
    const old = this.state, newer = compareStores(next, old) >= 0;
    if (next.epoch !== old.epoch || next.visit !== old.visit) {
      if (!newer) return false;
      this.crew.reset();
      this.state = next;
      return true;
    }
    const [to, other] = newer ? [next, old] : [old, next];
    to.cases.forEach((c, i) => {
      const o = other.cases[i];
      c.broken ||= o.broken;
      c.small &&= o.small;
      c.tray &&= o.tray;
    });
    to.safe.loot &&= other.safe.loot;
    if (other.partsTaken) to.partsTaken = true;
    to.nextGrant = Math.max(to.nextGrant, other.nextGrant);
    this.state = to;
    return newer;
  }

  /** Picks a saved robbery up again after a reload. `mine` when the drill on the safe is the player's own. */
  restore(saved: StoreState, me: string, mine: boolean, myJammer = false): void {
    this.state = structuredClone(saved);
    this.state.grants = [];
    // saves from before `shared` all have one and the same epoch
    if (this.state.shared === undefined) this.state.epoch = newEpoch();
    this.state.shared = false;
    if (this.state.drill && mine) this.state.drill.by = me;
    const { alarm } = this.state;
    // a friend's jammer went home with them
    if (alarm.jam) alarm.jam = myJammer ? { ...alarm.jam, by: me } : null;
    this.crew.reset();
  }

  get bounds() { return this.places?.bounds ?? null; }

  readonly officers = {
    ids: () => ['gem_officer_1', 'gem_officer_2'], firstSec: GEM.officersSec, nextSec: GEM.nextOfficersSec, from: ['street', 'far_alley'], sweep: 'floor_m',
  };

  nextStop(n: CrewMember, random: () => number): string {
    const { nodes } = this.places!.walk;
    const beat = BEATS[n.id].filter((id) => Math.hypot(nodes[id].x - n.pos.x, nodes[id].z - n.pos.z) > 1.5 || Math.abs(nodes[id].y - n.pos.y) > 1);
    return beat[Math.floor(random() * beat.length)];
  }

  jobs(): { key: string; pos: Vec3; sec: number }[] {
    const s = this.state, safe = this.places!.safe;
    return [
      ...(s.drill ? [{ key: 'drill', pos: safe, sec: GEM.pullSec }] : []),
      ...(s.safe.open && (s.safe.loot || !s.partsTaken) ? [{ key: 'safe', pos: safe, sec: GEM.shutSec }] : []),
      ...s.bags.filter((b) => this.holdsBag(b.pos)).map((b) => ({ key: `bag:${b.id}`, pos: b.pos, sec: GEM.seizeSec })),
    ];
  }

  finish(key: string, random: () => number): void {
    const s = this.state;
    if (key === 'drill') s.drill = null;
    else if (key === 'safe') s.safe = { ...s.safe, open: false, drilled: 0, jams: [10 + random() * 40] };
    else s.bags = s.bags.filter((x) => `bag:${x.id}` !== key);
  }

  get stage() { return this.state.alarm.run.escalation; }
  get ringing() { return this.stage === 'loud'; }
  /** Anything a robber did, so the store has to close and restock */
  get robbed(): boolean {
    const s = this.state;
    return s.cases.some((c) => c.broken) || s.drill !== null || s.safe.drilled > 0 || s.alarm.cut || Boolean(s.alarm.jam) || this.stage !== 'quiet' || s.crew.some((n) => n.pose === 'tied' || n.pose === 'down');
  }

  /** Seconds still to drill */
  get drillLeft(): number { const { drill, safe } = this.state; return Math.max(0, Math.ceil((GEM.drillSec - safe.drilled) * drillRates(drill?.part).time)); }

  /** What has left the store so far, by anybody's hand: loose bags in it or its alley don't count (#793) */
  get haul(): number {
    const { cases, safe, bags } = this.state;
    return cases.reduce((n, c) => n + (c.small ? 0 : GEM.smallPay), 0) + (GEM.trays - cases.filter((c) => c.tray).length) * GEM.trayPay
      + (safe.loot ? 0 : GEM.safePay) - bags.filter((b) => this.holdsBag(b.pos)).reduce((n, b) => n + b.value, 0);
  }

  inside(p: Vec3): boolean {
    const b = this.places?.bounds;
    return Boolean(b && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y > -1 && p.y < 8);
  }

  /** Out front and round about: a bag set down here is the crew's to pick up, though it has left the store (#939) */
  sharesBag(p: Vec3): boolean {
    return this.holdsBag(p) || (p.y < 1.5 && this.nearby(p, GEM.nearM));
  }

  /** Where loose bags belong to the store: inside, and in the alley behind it */
  holdsBag(p: Vec3): boolean {
    const b = this.places?.bounds;
    return this.inside(p) || Boolean(b && p.x > b.minX && p.x < b.maxX && p.z <= b.minZ && p.z > b.minZ - 9 && p.y < 1.5);
  }

  nearby(p: Vec3, range = 90): boolean {
    const b = this.places?.bounds;
    return Boolean(b && Math.hypot(p.x - (b.minX + b.maxX) / 2, p.z - (b.minZ + b.maxZ) / 2) < range);
  }

  grant(to: string, g: { kind: 'cash' | 'bag' | 'parts' | 'seen' | 'jammer' | 'jammer_lost'; value: number } | { kind: 'hit'; value: number; from: Vec3 }): void {
    const s = this.state;
    s.grants.push({ ...g, seq: s.nextGrant++, to } as StoreGrant);
    if (s.grants.length > KEEP_GRANTS) s.grants.shift();
    this.dirty = true;
  }

  /** Someone saw or heard the robbery: the warning starts, unless its wires are cut */
  warn(): void {
    const { alarm } = this.state;
    if (alarm.cut || this.stage !== 'quiet') return;
    triggerHeistDetection(alarm.run, 'spotted');
    alarm.run.alarmGraceSec = GEM.warningSec;
    this.dirty = true;
  }

  /** Host only: does what a player asked, if it can still be done. True when it was. */
  act(from: string, act: StoreAct): boolean {
    const s = this.state, places = this.places;
    if (!places || (s.closed > 0 && act.do !== 'bag')) return false;
    const done = this.apply(from, act, s, places);
    this.dirty ||= done;
    return done;
  }

  private apply(from: string, act: StoreAct, s: StoreState, places: GemPlaces): boolean {
    switch (act.do) {
      case 'smash': {
        const c = s.cases[act.i];
        if (!c || c.broken) return false;
        c.broken = true;
        this.warn();
        this.crew.hear(places.cases[act.i]);
        return true;
      }
      case 'small': {
        const c = s.cases[act.i];
        if (!c?.broken || !c.small) return false;
        c.small = false;
        this.grant(from, { kind: 'cash', value: GEM.smallPay });
        return true;
      }
      case 'tray': {
        const c = s.cases[act.i];
        if (!c?.broken || !c.tray) return false;
        c.tray = false;
        this.grant(from, { kind: 'bag', value: GEM.trayPay });
        return true;
      }
      case 'fit': {
        if (s.drill || s.safe.open) return false;
        const part = partOf(act.value, 'drill');
        s.drill = { by: from, jammed: false, ...(part ? { part } : {}) };
        return true;
      }
      case 'fix':
        if (!s.drill?.jammed) return false;
        freeDrill(s.drill);
        return true;
      case 'push': return this.push.ask(s.drill, act.value > 0);
      case 'flip': return !this.ringing && this.breaker.flip(s);
      case 'safe':
        if (act.i === 1) {
          if (!s.safe.open || s.partsTaken) return false;
          this.grant(from, { kind: 'parts', value: CASE_PARTS.gem });
          return s.partsTaken = true;
        }
        if (!s.safe.open || !s.safe.loot) return false;
        s.safe.loot = false;
        this.grant(from, { kind: 'bag', value: GEM.safePay });
        return true;
      case 'lid': return openLid(s.alarm, () => this.warn());
      case 'snip': return snipWire(s.alarm, s.seed, 'gem', act.i, () => this.warn()) !== null;
      case 'jam': return applyJam(this, from, act, this.players);
      case 'drop':
        s.bags.push({ id: s.nextBag++, value: act.value, pos: { ...act.pos } });
        return true;
      case 'bag': {
        const i = s.bags.findIndex((b) => b.id === act.i);
        if (i < 0) return false;
        this.grant(from, { kind: 'bag', value: s.bags[i].value });
        s.bags.splice(i, 1);
        return true;
      }
      case 'cover': return this.crew.cover(act.npc, from);
      case 'tie': return this.crew.tie(act.npc);
      case 'hurt': return this.crew.hurt(act.npc, act.value, from);
      case 'noise':
        if (!this.nearby(act.pos, 30) || !this.crew.hear(act.pos)) return false;
        this.warn();
        return true;
    }
  }

  /** The clocks everyone runs, so the drill's screen and the countdown stay smooth between messages */
  private tick(dt: number): void {
    const s = this.state;
    if (s.drill) warmDrill(s.drill, dt);
    if (s.drill && !s.drill.jammed) s.safe.drilled = Math.min(s.safe.jams[0] ?? GEM.drillSec, s.safe.drilled + dt * drillSpeed(s.drill));
    stepJam(s.alarm, dt);
    if (this.ringing) s.alarm.rung += dt;
    if (s.closed > 0) s.closed = Math.max(0.01, s.closed - dt);
  }

  /** A guest only runs the clocks; the host's messages decide what they lead to */
  follow(dt: number): void {
    this.tick(dt);
    const { run } = this.state.alarm;
    if (run.escalation === 'alarm_delay' && !jamOn(this.state.alarm)) run.alarmGraceSec = Math.max(0, run.alarmGraceSec - dt);
  }

  /** Host only. Returns true on the tick the bell starts. */
  step(dt: number, world: CrewWorld): boolean {
    if (!this.places) return false;
    const s = this.state;
    this.players = world.players;
    const held = jamOn(s.alarm);
    this.tick(dt);
    if (held && !jamOn(s.alarm) && wipeWarning(s.alarm)) this.dirty = true;
    if (s.closed > 0) {
      if (s.closed <= 0.01) this.restock();
      else this.crew.step(dt, world); // officers still on their way out
      return false;
    }
    const { drill, safe } = s;
    const ran = drill && !drill.jammed;
    if (drill && this.push.step(drill, dt, world.random, safe.jams)) this.dirty = true;
    this.heard(dt);
    this.breaker.step(s, this.places.breaker, this.crew, dt);
    if (drill && !drill.jammed) {
      if (safe.jams.length && safe.drilled >= safe.jams[0]) {
        safe.jams.splice(0, drillRates(drill.part).oneJam ? safe.jams.length : 1);
        drill.jammed = true;
        this.dirty = true;
      } else if (safe.drilled >= GEM.drillSec) {
        safe.open = true;
        s.drill = null;
        this.dirty = true;
      }
    }
    if (ran && drill.jammed && !drillRates(drill.part).quietJam) this.crew.hear(this.places.safe, JAM_HEARD.gem);
    const bell = !alarmWaits(s.alarm) && stepHeistEngine(s.alarm.run, dt).openedSearchZone;
    if (bell) this.dirty = true;
    this.crew.step(dt, world);
    // it stays open while any of the crew is still about, not just indoors (#939)
    s.empty = world.players.some((p) => this.inside(p.pos) || this.nearby(p.pos, GEM.nearM) || nearJammer(this, p.pos)) ? 0 : s.empty + dt;
    // after a bell the police clear up first; the clock closes it if they were driven off or can't finish
    const swept = this.ringing && this.crew.cleared || s.empty >= GEM.emptySec && !this.crew.policed || s.empty >= GEM.abandonedSec;
    if (s.empty > 0 && this.robbed && swept) this.close();
    return bell;
  }

  private players: readonly StorePlayer[] = [];
  private noiseSec = 0;

  /** Behind the manager's door a drill left alone is heard by nobody; a pushed one is */
  private heard(dt: number): void {
    const { drill } = this.state;
    if (!drill?.heat || drill.jammed || (this.noiseSec -= dt) > 0) return;
    this.noiseSec = 4;
    this.crew.hear(this.places!.safe, GEM.pushHeard * drill.heat * drillRates(drill.part).heard);
  }

  private close(): void {
    const s = this.state;
    loseJammer(this);
    s.closed = GEM.reopenSec;
    s.bags = s.bags.filter((b) => !this.holdsBag(b.pos)); // the ones out front are still the crew's
    s.drill = null;
    s.alarm.run.escalation = 'quiet';
    s.crew = s.crew.filter((n) => n.role === 'officer' && !n.pose);
    this.dirty = true;
  }

  /** Whether it is time to send the state: on any change, and often enough for the crew to move smoothly */
  takeUpdate(crewMoving: boolean): StoreState | null {
    if (!this.dirty && !crewMoving) return null;
    this.dirty = false;
    this.state.rev++;
    return this.state;
  }

  /** The case whose glass a point is on or in, for bullets */
  caseAt(p: Vec3): number {
    return this.places?.cases.findIndex((c) => Math.abs(p.x - c.x) < CASE_SIZE.width / 2 + 0.08 && Math.abs(p.z - c.z) < CASE_SIZE.depth / 2 + 0.08
      && p.y > c.y + 0.55 && p.y < c.y + CASE_SIZE.height + 0.08) ?? -1;
  }

  /** What [E] does for someone standing here. A jammer at their feet waits until there is nothing else to do */
  jobAt(me: Parameters<StoreHeist['jobBeside']>[0]): StoreJob | null {
    const job = this.jobBeside(me);
    return job?.act ? job : jammerAt(this.state.alarm, me) ?? job;
  }

  /** The nearest thing they are looking at */
  jobBeside(me: { pos: Vec3; yaw: number; masked: boolean; belt: { drill: boolean; cutters: boolean }; handsFull: boolean }): StoreJob | null {
    const places = this.places, s = this.state;
    if (!places || !this.nearby(me.pos, JOB_RANGE)) return null;
    let best: StoreJob | null = null, bestD = Infinity;
    const offer = (at: Vec3, reach: number, job: () => StoreJob | null, half = { x: 0, z: 0 }) => {
      const dx = at.x + Math.max(-half.x, Math.min(half.x, me.pos.x - at.x)) - me.pos.x;
      const dz = at.z + Math.max(-half.z, Math.min(half.z, me.pos.z - at.z)) - me.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || d >= bestD || Math.abs(at.y - me.pos.y) > 1.8) return;
      if (d > 0.35 && (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)) / d < 0.5) return;
      const found = job();
      if (found) [best, bestD] = [found, d];
    };
    for (const n of s.crew) if (n.pose === 'handsUp') offer(n.pos, 1.9, () => ({ key: `tie:${n.id}`, label: 'Hold to tie them up', sec: GEM.tieSec, act: { do: 'tie', npc: n.id } }));
    for (const b of s.bags) offer(b.pos, 1.8, () => ({ key: `bag:${b.id}`, label: me.handsFull ? 'Your hands are full' : 'Pick up the Jewelry Bag', sec: 0, act: me.handsFull ? undefined : { do: 'bag', i: b.id } }));
    if (s.closed > 0) return best;
    const masked = (job: StoreJob): StoreJob => me.masked ? job : { key: 'mask', label: 'Put on your mask [X] to rob this place', sec: 0 };
    places.cases.forEach((at, i) => offer(at, 1.2, () => {
      const c = s.cases[i];
      if (!c.broken) return masked({ key: `smash:${i}`, label: 'Smash the glass', sec: 0, act: { do: 'smash', i } });
      if (c.small) return masked({ key: `small:${i}`, label: 'Take the small pieces', sec: 0, act: { do: 'small', i } });
      if (!c.tray) return null;
      return me.handsFull ? { key: 'full', label: 'Free your hands to bag the big tray', sec: 0 }
        : masked({ key: `tray:${i}`, label: 'Hold to bag the big tray', sec: GEM.traySec, act: { do: 'tray', i } });
    }, { x: CASE_SIZE.width / 2, z: CASE_SIZE.depth / 2 }));
    offer(places.safe, 1.8, () => {
      if (s.safe.open) {
        if (!s.partsTaken && (me.handsFull || !s.safe.loot)) return masked({ key: 'parts', label: 'Take the Precision Parts', sec: 0, act: { do: 'safe', i: 1 } });
        if (!s.safe.loot) return null;
        return me.handsFull ? { key: 'full', label: 'Free your hands to take the diamonds', sec: 0 } : masked({ key: 'safe', label: 'Take the bag of diamonds', sec: 0, act: { do: 'safe' } });
      }
      if (s.drill?.jammed) return masked({ key: 'fix', label: 'Hold to restart the drill', sec: GEM.fixSec, act: { do: 'fix' } });
      if (s.drill) return { key: 'drilling', label: `Drilling: ${this.drillLeft} s left`, sec: 0, ...(me.masked ? { push: true as const } : {}) };
      if (!me.belt.drill) return { key: 'nodrill', label: 'Locked safe: bring a Thermal Vault Drill', sec: 0 };
      return masked({ key: 'fit', label: 'Hold to fix the drill to the safe', sec: GEM.fitSec, act: { do: 'fit' } });
    });
    offer({ ...places.breaker, y: places.breaker.y - 1.5 }, 1.8, () => {
      const { label, flips } = breakerLabel(s.breaker);
      return this.ringing ? null : { key: 'breaker', label, sec: 0, ...(flips ? { act: { do: 'flip' } } : {}) };
    });
    offer({ ...places.boxes[s.box], y: places.boxes[s.box].y - 1.5 }, 1.8, () => {
      if (s.alarm.cut) return null;
      if (this.ringing) return { key: 'late', label: 'Too late: the alarm has gone out', sec: 0 };
      if (!me.belt.cutters) return { key: 'nocut', label: 'Alarm box: bring Wire Cutters', sec: 0 };
      return masked({ key: 'wires', label: boxLabel(s.alarm, false), sec: 0, act: { do: 'lid' }, wires: { at: places.boxes[s.box], site: 'gem', byHand: false } });
    });
    return best;
  }
}
