import { registerAt } from '../data/shopRegisters';
import { HOLD_UP, CIVILIAN_TUNING } from '../data/civilianConfig';
import { CLERK_MOODS, STICK_UP, type ClerkMood } from '../data/shopPeople';
import type { Site } from '../data/sites';
import type { BuildingDef, CityConfig, Vec3 } from '../data/types';
import { castRay } from './ballistics';
import { bagHeistLoot, createQuickStopHeist, stepHeistBreach, triggerHeistDetection, type HeistRunState } from './heistEngine';
import { distXZ, type SolidBox } from './math';
import type { LockSpot } from './lockPick';
import type { Pedestrian } from './pedestrians';
import { createSimRng } from './simClock';

/**
 * Quick Stop stick-ups (#564): one robbery that works in every shop. Point a gun at the clerk and their hands go up,
 * hold [E] at the till, leave with the cash. Anybody in the shop who isn't covered goes for the alarm or the phone.
 */

/** A shop's till: seconds until it can be robbed again, how often it has been, and by whom last */
export interface TillRecord { readyIn: number; visit: number; by?: string }
export type Tills = Record<string, TillRecord>;

/** Someone masked with a gun in their hand */
export interface Gunman { pos: Vec3; yaw: number; aiming: boolean; isLocal: boolean }

/** What a shop is like this time, the same for everyone in the room */
export interface ShopVisit { cash: number; mood: ClerkMood; customer: boolean }

export interface StickUpTools {
  hasLockpick: boolean;
  hasCrowbar: boolean;
}

export interface StickUpWorld {
  pos: Vec3;
  gunmen: readonly Gunman[];
  interactHeld: boolean;
  walls: readonly SolidBox[];
  tills: Tills;
  tools?: StickUpTools;
}

export interface StickUpHooks {
  peerId(): string;
  isHost(): boolean;
  /** Ask the host for this till; it answers with the room's tills */
  claim(shopId: string, visit: number): void;
  /** Tell the room about the tills */
  share(tills: Tills): void;
  pay(cash: number): void;
  heat(amount: number, reason: string): void;
  /** A jammer covers this spot: no button or phone works there */
  jammed?(at: Vec3): boolean;
  say(text: string, tone: 'info' | 'gold' | 'alert'): void;
}

interface Shop { index: number; building: BuildingDef; clerk: Site['nodes'][string]; till: Vec3; customer: Site['nodes'][string] }
interface Person { body: Pedestrian; hp: number; isClerk: boolean; homeYaw: number; alarmSec: number; left: number; cover: number }
interface Scene {
  shop: Shop;
  visit: number;
  mood: ClerkMood;
  run: HeistRunState;
  people: Person[];
  /** A gun has been out in front of them */
  scared: boolean;
  /** ...and it was yours, so the alarm is about you */
  mine: boolean;
  greeted: boolean;
  /** Seconds since a gun was last out in here */
  calm: number;
}

const ACTIVE_RANGE = 45;
const CLAIM_EVERY = 0.5;
const CLAIM_GIVE_UP = 10;
const FIRST_ID = 100_000; // far above any pedestrian's
const BRIGHT = [2, 4, 1];

/** Drawn from the shop and how often it has been robbed, so friends see the same clerk and walking out never rerolls it */
export function shopVisit(index: number, visit: number): ShopVisit {
  const rng = createSimRng((index + 1) * 7919 + visit * 104_729);
  const S = STICK_UP;
  const cash = rng.int(S.fatOneIn) === 0 ? S.fatTill : S.tillMin + 10 * rng.int((S.tillMax - S.tillMin) / 10 + 1);
  const moods = Object.keys(CLERK_MOODS) as ClerkMood[];
  return { cash, mood: moods[rng.int(moods.length)], customer: rng.int(S.customerOneIn) === 0 };
}

/** Tills from a save or another player: anything that makes no sense is left out */
export function readTills(raw: unknown): Tills {
  const out: Tills = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, r] of Object.entries(raw as Record<string, Partial<TillRecord> | null>)) {
    if (!r || !Number.isFinite(r.readyIn) || !Number.isInteger(r.visit) || r.visit! < 0) continue;
    out[id] = { readyIn: Math.min(STICK_UP.refillSec, Math.max(0, r.readyIn!)), visit: r.visit!, by: typeof r.by === 'string' ? r.by : undefined };
  }
  return out;
}

/** From the middle of a cash register's foot to the lock in the side that faces the clerk (m) */
const REGISTER_BACK = 0.22, LOCK_UP = 0.16;

/** At the till on the clerk's side of the counter, never across it (#882) */
function behind({ till, clerk }: Shop, pos: Vec3, slack = 0): boolean {
  const x = clerk.x - till.x, z = clerk.z - till.z;
  const past = ((pos.x - till.x) * x + (pos.z - till.z) * z) / Math.hypot(x, z);
  return distXZ(pos, till) <= STICK_UP.reach + slack && past >= STICK_UP.behind - slack;
}

export class StickUps {
  private readonly shops = new Map<string, Shop>();
  private readonly scenes = new Map<string, Scene>();
  private hold: Scene | null = null;
  /** Levering started from the lock, which nobody has to hold */
  private prying = false;
  private pending: { scene: Scene; sinceAsked: number; age: number } | null = null;

  constructor(city: CityConfig, private readonly hooks: StickUpHooks) {
    for (const building of city.buildings) {
      if (building.interior?.role !== 'quick_stop') continue;
      const nodes = city.sites.find((s) => s.id === building.id)?.nodes;
      if (!nodes?.clerk || !nodes.till || !nodes.customer) continue;
      const { x, baseY, z } = nodes.till;
      this.shops.set(building.id, { index: this.shops.size, building, clerk: nodes.clerk, till: { x, y: baseY, z }, customer: nodes.customer });
    }
  }

  get shopIds(): string[] { return [...this.shops.keys()]; }

  reset(): void {
    this.scenes.clear();
    this.hold = this.pending = null;
  }

  /** The till being emptied or forced, in seconds */
  get holding(): { sec: number; need: number; label: string } | null {
    if (!this.hold) return null;
    const { run, people } = this.hold;
    return { sec: run.breachProgress * run.breachSec, need: run.breachSec, label: people[0].body.state === 'dead' ? 'Forcing the register' : 'Emptying the till' };
  }

  /** Clerks and customers near enough to be seen, for drawing */
  people(): Pedestrian[] {
    return [...this.scenes.values()].flatMap((s) => s.people.map((p) => p.body));
  }

  step(dt: number, world: StickUpWorld): void {
    for (const till of Object.values(world.tills)) till.readyIn = Math.max(0, till.readyIn - dt);
    for (const [id, shop] of this.shops) {
      const far = distXZ(shop.till, world.pos);
      let scene = this.scenes.get(id);
      if (scene) scene.calm += dt;
      const till = world.tills[id];
      const visit = till?.visit ?? 0;
      if (far > ACTIVE_RANGE) {
        // an alarm raised here a moment ago still counts if you drive round the block
        const fresh = scene && scene.scared && scene.calm <= STICK_UP.calmSec && scene.visit === visit;
        if (!fresh && this.pending?.scene !== scene) this.scenes.delete(id);
        continue;
      }
      const stale = scene && !(till && till.readyIn > 0) && far > STICK_UP.freshRange
        && (scene.visit !== visit || (scene.scared && scene.calm > STICK_UP.calmSec));
      // a shop robbed before you came near shows the visit that emptied it
      if (!scene || stale) this.scenes.set(id, scene = this.open(shop, till && till.readyIn > 0 ? Math.max(0, visit - 1) : visit));
      this.stepScene(scene, dt, world);
    }
    this.stepHold(dt, world);
    this.stepClaim(dt, world);
  }

  /** Whether a shop has someone to sell to you: not once its clerk is shot */
  clerkAlive(buildingId: string): boolean {
    return ![...this.scenes.values()].some((s) => s.shop.building.id === buildingId && s.people[0].body.state === 'dead');
  }

  /** 100_000+ IDs belong to shop clerks/customers so simulation routes gunshots here (#712) */
  isShopPerson(id: number): boolean {
    return id >= FIRST_ID;
  }

  /** Shoot a Quick Stop clerk or customer (#712). Killing them triggers loud alarm & leaves till locked until forced. */
  hitPerson(id: number, damage: number): boolean {
    for (const scene of this.scenes.values()) {
      const p = scene.people.find((x) => x.body.id === id);
      if (!p || p.body.state === 'dead') continue;
      p.hp = Math.max(0, p.hp - damage);
      scene.scared = true;
      scene.mine = true;
      if (p.hp <= 0) {
        p.body.state = 'dead';
        p.body.call = undefined;
        this.raiseAlarm(scene, p.isClerk);
        this.hooks.heat(2, p.isClerk ? 'Shot a shop clerk!' : 'Shot a shop customer!');
        this.hooks.say(p.isClerk ? 'Clerk down — use a Lockpick (silent) or Crowbar (loud) to force the register.' : 'Customer down!', 'alert');
        return true;
      }
      p.body.state = 'heldUp';
      return false;
    }
    return false;
  }

  /** [E] pressed: true if it starts emptying/forcing a till */
  press(gunmen: readonly Gunman[], tills: Tills, tools?: StickUpTools): boolean {
    const scene = this.atTill(gunmen);
    if (!scene || !this.full(scene, tills) || this.pending) return false;
    const clerkDead = scene.people[0].body.state === 'dead';
    if (clerkDead) {
      if (!tools?.hasLockpick && !tools?.hasCrowbar) {
        this.hooks.say('Register locked — need a Lockpick (silent) or Crowbar (fast, loud) to force it.', 'alert');
        return true;
      }
      if (!tools.hasCrowbar) return false; // a lockpick opens it another way: see lockedTill
      this.pryLoud(scene);
    }
    scene.run.breachProgress = 0;
    this.hold = scene;
    this.prying = false;
    return true;
  }

  /** Crowbar is fast (1.2s) and loud enough for bystanders outside to hear (#712) */
  private pryLoud(scene: Scene): void {
    scene.run.breachSec = 1.2;
    scene.mine = true;
    this.raiseAlarm(scene, false);
    this.hooks.heat(2, 'Prying open a shop register with a crowbar!');
    this.hooks.say('Crowbar pry — loud alarm triggered!', 'alert');
  }

  tillAt(shopId: string): Vec3 | null { return this.shops.get(shopId)?.till ?? null; }

  /** The cash register's lock, on the side that faces the clerk */
  tillLock(shopId: string): LockSpot | null {
    const shop = this.shops.get(shopId);
    if (!shop) return null;
    const { till, clerk, building } = shop, far = Math.hypot(till.x - clerk.x, till.z - clerk.z) || 1;
    const into = { x: (till.x - clerk.x) / far, z: (till.z - clerk.z) / far };
    const { x, y, z } = registerAt(building, into) ?? { ...till, y: clerk.baseY + 1.11 };
    return { at: { x: x - into.x * REGISTER_BACK, y: y + LOCK_UP, z: z - into.z * REGISTER_BACK }, into, kind: 'till' };
  }

  /** The locked till you stand at, if its clerk is dead and it is still full (#885) */
  lockedTill(gunmen: readonly Gunman[], tills: Tills, slack = 0): string | null {
    const scene = this.pending ? null : this.atTill(gunmen, slack);
    return scene && this.full(scene, tills) && scene.people[0].body.state === 'dead' ? scene.shop.building.id : null;
  }

  /** Its lock has been picked: the till is yours, without a sound */
  unlock(gunmen: readonly Gunman[], tills: Tills): void {
    const scene = this.lockedTill(gunmen, tills, 0.4) ? this.atTill(gunmen, 0.4) : null;
    if (scene) this.take(scene);
  }

  /** Give up on the lock and lever it open. It finishes by itself: nothing has to be held. */
  pry(gunmen: readonly Gunman[], tills: Tills): void {
    const scene = this.lockedTill(gunmen, tills, 0.4) ? this.atTill(gunmen, 0.4) : null;
    if (!scene) return;
    this.pryLoud(scene);
    scene.run.breachProgress = 0;
    this.hold = scene;
    this.prying = true;
  }

  private take(scene: Scene): void {
    this.hold = null;
    // picked open, it was never worked through as a hold
    stepHeistBreach(scene.run, scene.run.breachSec);
    this.pending = { scene, sinceAsked: CLAIM_EVERY, age: 0 };
  }

  /** `loot`: something lies in reach that [E] is about once the till is empty, such as its cash when your hands were full */
  prompt(gunmen: readonly Gunman[], tills: Tills, loot = false, tools?: StickUpTools): string | null {
    if (this.hold) return this.hold.people[0].body.state === 'dead' ? this.prying ? 'Levering the register open…' : 'Forcing the register… keep holding [E]' : 'Emptying the till… keep holding [E]';
    const me = gunmen.find((g) => g.isLocal);
    if (!me) return null;
    const scene = [...this.scenes.values()].find((s) => inside(s.shop.building, me.pos));
    if (!scene) return null;
    const clerkState = scene.people[0].body.state;
    if (clerkState === 'dead') {
      if (!this.full(scene, tills)) return loot ? null : 'This till is empty · let it fill up again';
      if (!behind(scene.shop, me.pos)) return 'Clerk is dead · get behind the counter to force the till';
      if (tools?.hasLockpick) return '[E] Pick the register lock (silent)';
      if (tools?.hasCrowbar) return '[E] Hold to pry register with Crowbar (fast, LOUD)';
      return 'Clerk is dead · need a Lockpick (silent) or Crowbar (loud)';
    }
    if (clerkState !== 'heldUp') return null;
    if (!this.full(scene, tills)) return loot ? null : 'This till is empty · let it fill up again';
    return this.atTill(gunmen) ? '[E] Hold to empty the till' : 'Keep the clerk covered · get behind the counter and hold [E]';
  }

  /** Standing at a full till without what it takes: what is still missing. `gunSlot`: 1 to 3, or 0 without a gun on you. */
  hint(me: { pos: Vec3; masked: boolean; hasMask: boolean; gunOut: boolean; gunSlot: number }, tills: Tills): string | null {
    const scene = [...this.scenes.values()].find((s) => inside(s.shop.building, me.pos) && distXZ(me.pos, s.shop.till) <= STICK_UP.reach);
    if (!scene || !this.full(scene, tills) || (me.masked && me.gunOut)) return null;
    if (!me.gunSlot || !(me.masked || me.hasMask)) return 'This till can be robbed with a mask and a gun';
    // the mask comes first: guns stay hidden without it (ADR-027)
    return !me.masked ? 'Hold [X] Mask up to rob the till' : `[${me.gunSlot}] Take out your gun to rob the till`;
  }

  /** Host only: the first to ask for a full till gets it, and everyone hears who. Asking again only repeats the answer. */
  grant(tills: Tills, shopId: string, visit: number, by: string): void {
    if (!this.shops.has(shopId)) return;
    const till = tills[shopId];
    if (!till || till.readyIn <= 0) {
      tills[shopId] = { readyIn: STICK_UP.refillSec, visit: Math.max(till?.visit ?? 0, visit) + 1, by };
    }
    this.hooks.share(tills);
  }

  /** What another player knows about the tills. An emptied till wins over a full one, so nobody can miss a robbery. */
  merge(tills: Tills, raw: unknown): void {
    for (const [id, theirs] of Object.entries(readTills(raw))) {
      if (!this.shops.has(id)) continue;
      const mine = tills[id];
      // one second apart is only the time it took to arrive
      if (mine && theirs.readyIn <= mine.readyIn + 1) mine.visit = Math.max(mine.visit, theirs.visit);
      else tills[id] = { ...theirs, visit: Math.max(mine?.visit ?? 0, theirs.visit) };
    }
  }

  /** Full, and still the same till as when this visit began */
  private full(scene: Scene, tills: Tills): boolean {
    const till = tills[scene.shop.building.id];
    return !till || (till.readyIn <= 0 && till.visit === scene.visit);
  }

  private atTill(gunmen: readonly Gunman[], slack = 0): Scene | null {
    const me = gunmen.find((g) => g.isLocal);
    if (!me) return null;
    for (const s of this.scenes.values()) {
      const state = s.people[0].body.state;
      if ((state === 'heldUp' || state === 'dead') && inside(s.shop.building, me.pos) && behind(s.shop, me.pos, slack)) return s;
    }
    return null;
  }

  private open(shop: Shop, visit: number): Scene {
    const { cash, mood, customer } = shopVisit(shop.index, visit);
    const id = FIRST_ID + shop.index * 100;
    // pedestrianMeshes.ts dresses people by id: clerks get the bright jackets, to stand out from their shelves
    const jacket = BRIGHT[shop.index % BRIGHT.length], clerk = id + ((jacket - (id % 7) + 7) % 7);
    const people: Person[] = [{ ...person(clerk, shop.clerk, true, CLERK_MOODS[mood].alarmSec), hp: 100 }];
    if (customer) people.push({ ...person(id + 10 + (visit % 90), shop.customer, false, STICK_UP.customerSec), hp: 100 });
    const run = createQuickStopHeist({ siteId: shop.building.id, payDirty: cash, grabSec: CLERK_MOODS[mood].tillSec });
    return { shop, visit, mood, run, people, scared: false, mine: false, greeted: false, calm: 0 };
  }

  private stepScene(scene: Scene, dt: number, { gunmen, walls, tills }: StickUpWorld): void {
    const here = gunmen.filter((g) => inside(scene.shop.building, g.pos));
    if (here.length) scene.calm = 0;
    for (const g of here) {
      if ((scene.scared && (scene.mine || !g.isLocal)) || !scene.people.some((p) => clear(walls, g.pos, p.body.pos))) continue;
      scene.scared = true;
      if (g.isLocal) scene.mine = true;
    }
    // once the till is gone or the alarm has rung there is nothing left to raise
    const alert = scene.scared && scene.run.escalation !== 'loud' && this.full(scene, tills) && this.pending?.scene !== scene;
    for (const p of scene.people) {
      const { body } = p;
      if (body.state === 'dead') { body.call = undefined; continue; }
      const cover = here.find((g) => (g.aiming && aimedAt(g, p.body.pos) && clear(walls, g.pos, p.body.pos))
        || (p.isClerk && distXZ(g.pos, scene.shop.till) <= STICK_UP.reach));
      if (cover) {
        p.cover = HOLD_UP.coverSec;
        p.left = p.alarmSec;
        body.state = 'heldUp';
        body.yaw = Math.atan2(cover.pos.x - body.pos.x, cover.pos.z - body.pos.z);
        if (p.isClerk && cover.isLocal && !scene.greeted && this.full(scene, tills)) {
          scene.greeted = true;
          this.hooks.say(CLERK_MOODS[scene.mood].line, 'info');
        }
      } else p.cover = Math.max(0, p.cover - dt);
      if (p.cover > 0) {
        body.call = undefined;
        continue;
      }
      // with nothing left to raise, a customer keeps their hands up until the guns have left
      body.state = !alert && scene.scared && here.length && !p.isClerk ? 'heldUp' : 'idle';
      if (!alert) {
        body.call = undefined;
        if (!here.length) body.yaw = p.homeYaw;
        continue;
      }
      if (p.left === p.alarmSec && here.some((g) => g.isLocal)) {
        this.hooks.say(p.isClerk ? 'The clerk is going for the alarm! Aim at them to stop it.' : 'A customer is calling the police! Aim at them to stop it.', 'alert');
      }
      // on a dead line they get no further than reaching for it
      p.left = this.hooks.jammed?.(body.pos) ? Math.min(p.left, p.alarmSec - dt) : p.left - dt;
      // the clerk reaches under the counter; a customer picks up the phone
      body.call = { source: { ...body.pos }, identifies: true, run: p.isClerk ? 1 : 0, remaining: Math.max(0, 10 * p.left / p.alarmSec) };
      if (p.left > 0) continue;
      this.raiseAlarm(scene, p.isClerk);
      break;
    }
  }

  private raiseAlarm(scene: Scene, byClerk: boolean): void {
    triggerHeistDetection(scene.run, 'loud');
    for (const p of scene.people) p.body.call = undefined;
    if (!scene.mine) return;
    this.hooks.heat(STICK_UP.alarmHeat, byClerk ? 'The clerk hit the silent alarm!' : 'A customer called the police!');
  }

  /** Letting go of [E], putting the gun away or walking off starts the till over */
  private stepHold(dt: number, { gunmen, interactHeld, tills }: StickUpWorld): void {
    const scene = this.hold;
    if (!scene) return;
    if (!(interactHeld || this.prying) || !this.full(scene, tills) || this.atTill(gunmen, 0.4) !== scene) {
      scene.run.breachProgress = 0;
      this.hold = null;
      return;
    }
    if (stepHeistBreach(scene.run, dt).opened) this.take(scene);
  }

  /** The host decides who emptied it, so two friends at one till are never both paid */
  private stepClaim(dt: number, { tills }: StickUpWorld): void {
    const claim = this.pending;
    if (!claim) return;
    const { scene } = claim, id = scene.shop.building.id;
    claim.age += dt;
    claim.sinceAsked += dt;
    if (claim.sinceAsked >= CLAIM_EVERY) {
      claim.sinceAsked = 0;
      if (this.hooks.isHost()) this.grant(tills, id, scene.visit, this.hooks.peerId());
      else this.hooks.claim(id, scene.visit);
    }
    const till = tills[id];
    if (till && till.readyIn > 0) {
      this.pending = null;
      if (till.by !== this.hooks.peerId() || till.visit <= scene.visit) {
        this.hooks.say('Someone else got to that till first.', 'info');
        return;
      }
      bagHeistLoot(scene.run);
      this.hooks.pay(scene.run.payPerBag);
      this.hooks.heat(STICK_UP.heat, `Stick-up at ${scene.shop.building.name}!`);
    } else if (claim.age > CLAIM_GIVE_UP) {
      this.pending = null;
      Object.assign(scene.run, { stage: 'approach', breachProgress: 0 });
    }
  }
}

function person(id: number, node: Site['nodes'][string], isClerk: boolean, alarmSec: number): Person {
  const body: Pedestrian = {
    id, pos: { x: node.x, y: node.baseY, z: node.z }, yaw: node.yaw, speed: 0, near: true, state: 'idle',
    health: CIVILIAN_TUNING.health, scale: 0.96 + (id % 7) / 100, rise: 0, faceUp: false, fade: 1, indoors: true,
  };
  return { body, hp: 100, isClerk, homeYaw: node.yaw, alarmSec, left: alarmSec, cover: 0 };
}

const inside = (b: BuildingDef, p: Vec3) =>
  Math.abs(p.x - b.x) < b.width / 2 && Math.abs(p.z - b.z) < b.depth / 2 && Math.abs(p.y - b.baseY) < 2;

/** On their aim, as in a street hold-up; indoors nobody is out of range */
function aimedAt(g: Gunman, p: Vec3): boolean {
  const dx = p.x - g.pos.x, dz = p.z - g.pos.z, d = Math.hypot(dx, dz);
  return d < 0.3 || (dx * Math.sin(g.yaw) + dz * Math.cos(g.yaw)) / d > HOLD_UP.aimCos;
}

/** Nothing between a gunman's eyes and someone's chest */
function clear(walls: readonly SolidBox[], from: Vec3, to: Vec3): boolean {
  const dx = to.x - from.x, dy = to.y + 1.2 - (from.y + 1.4), dz = to.z - from.z, far = Math.hypot(dx, dy, dz);
  if (far < 0.3) return true;
  return castRay({ colliders: walls, vehicles: [], agents: [], ignoreAgentId: null },
    { x: from.x, y: from.y + 1.4, z: from.z }, { x: dx / far, y: dy / far, z: dz / far }, far).kind === 'none';
}
