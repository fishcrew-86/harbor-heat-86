import type { Site } from '../data/sites';
import type { AgentState, ItemEntity, Vec3 } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import { castRay, type RayWorld } from './ballistics';
import type { SimFeatureModule } from './featureModule';
import {
  bagHeistLoot, completeHeistExtraction, createBigScoreHeist, jamHeistAlarm, seededPick, stepHeistBreach, stepHeistEngine,
  triggerHeistDetection, type HeistEscalation, type HeistRunState, type HeistStage,
} from './heistEngine';
import { createItem } from './itemSystem';
import { distXZ } from './math';
import type { SearchZone } from './perception';
import type { GameSimulation } from './simulation';

/**
 * Harbor Credit Bank Big Score (#594): the bank's run on `heistEngine.ts` (#439) in place of the old 12 s timer.
 *
 * Fixed layout, shifting nodes: each run's seed picks 2 or 3 objectives from the bank's Site nodes. The vault drill is
 * always one; looping the cameras (console in the security office or the CCTV relay by the back door) and lifting the
 * vault keycard (teller counter, security desk or a guard post) come and go. Fail-forward, never a hard fail: a camera that
 * sees you masked starts a 12 s warning, the alarm then opens a Search Zone at the bank (#365: Heat only if police see you),
 * and forcing the vault without its keycard or shooting inside goes loud with today's Heat. Each bag beyond the first is a
 * physical duffel that weighs you down more. Getting 60 m from the getaway with bags pays a clean-run bonus on them.
 */
export const BANK_SITE_ID = 'bldg_clearing_bank';

/** Placeholder balance, signed off in the PR table */
export const BANK_HEIST = {
  /** Engine breach time: the drill runs it at 1.5x (18 s), the vault keycard at 3x (9 s) */
  breachSec: 27,
  minBags: 1,
  totalBags: 4,
  payPerBag: 8000,
  /** Engine CLEAN_GHOST_BONUS, applied to the bags you get away with when no alarm rang */
  cleanBonus: 1.2,
  /** Heat for going loud (the old timer heist gave 3) */
  loudHeat: 3,
  /** A Search Zone opened by the alarm: level and radius as perception's escalated zones */
  zoneLevel: 2,
  zoneRadius: 75,
  cameraRange: 22,
  cameraHalfAngle: (55 * Math.PI) / 180,
  /** Seconds a camera must hold you before the warning starts */
  spotSec: 0.8,
  reach: 1.9,
  getawayRadius: 60,
  abandonRange: 200,
  abandonSec: 90,
  cooldownSec: 120,
} as const;

/** On-foot speed with this many bulk items in hand: one bag is today's 0.78, each greed bag after it weighs more */
export function bulkCarryPenalty(bulkCount: number): number {
  return [1, 0.78, 0.64, 0.52][Math.max(0, Math.min(3, bulkCount))];
}

export type BankObjectiveId = 'cameras' | 'keycard' | 'drill';

export interface BankObjective {
  id: BankObjectiveId;
  label: string;
  /** The Site node it was picked from */
  nodeId: string;
  /** Where the thing is (render and reach) */
  pos: Vec3;
  /** Where you stand to use it */
  stand: Vec3;
  yaw: number;
  done: boolean;
}

export interface BankCamera {
  nodeId: string;
  pos: Vec3;
  yaw: number;
}

export interface BankHeistView {
  seed: number;
  stage: HeistStage;
  escalation: HeistEscalation;
  alarmSec: number;
  objectives: BankObjective[];
  cameras: BankCamera[];
  /** Cameras watch this run (not looped, not down for maintenance) */
  camerasLive: boolean;
  /** The camera that sees you right now, if any */
  watching: string | null;
  drill: { progress: number; running: boolean } | null;
  vaultOpen: boolean;
  /** Seconds since the vault door opened (it swings open over the first one or two) */
  vaultOpenSec: number;
  bagsTaken: number;
  bagsTotal: number;
  forced: boolean;
  searchZone: boolean;
  cooldownSec: number;
  /** Objective card for the HUD while you are at the bank or carrying its bags */
  card: { kicker: string; main: string; sub: string } | null;
}

interface Run {
  engine: HeistRunState;
  objectives: BankObjective[];
  hasKey: boolean;
  camerasLooped: boolean;
  drilling: boolean;
  forced: boolean;
  jamUsed: boolean;
  seenSec: number;
  watching: string | null;
  bagIds: string[];
  counted: Set<string>;
  away: number;
  extracted: boolean;
  openSec: number;
}

const fwd = (yaw: number) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
const right = (yaw: number) => ({ x: -Math.cos(yaw), z: Math.sin(yaw) });
/** The one alarm countdown every label shows */
export const alarmSecLeft = (e: HeistRunState) => Math.ceil(e.alarmGraceSec);
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

export class BankHeist {
  private run: Run | null = null;
  private cooldown = 0;
  /** Bags still lying about when a run ended: cleared when the bank reopens */
  private leftovers: string[] = [];

  constructor(private sim: GameSimulation, private world: () => RayWorld) {}

  private get site(): Site | undefined {
    return this.sim.city.sites.find((s) => s.id === BANK_SITE_ID);
  }

  private node(id: string): Vec3 & { yaw: number } {
    const n = this.site!.nodes[id];
    return { x: n.x, y: n.baseY, z: n.z, yaw: n.yaw ?? 0 };
  }

  /** Offset from a node along its facing and its right-hand side */
  private at(id: string, ahead: number, side = 0, up = 0): Vec3 & { yaw: number } {
    const n = this.node(id);
    const f = fwd(n.yaw), r = right(n.yaw);
    return { x: n.x + f.x * ahead + r.x * side, y: n.y + up, z: n.z + f.z * ahead + r.z * side, yaw: n.yaw };
  }

  get active(): boolean {
    return this.run !== null;
  }

  get engine(): HeistRunState | null {
    return this.run?.engine ?? null;
  }

  /** Lay out a run from a seed: same seed, same objectives at the same nodes */
  public plan(seed: number): void {
    if (!this.site) return;
    this.clearLeftovers();
    this.cooldown = 0;
    const engine = createBigScoreHeist({
      siteId: BANK_SITE_ID, seed, breachSec: BANK_HEIST.breachSec, minBags: BANK_HEIST.minBags,
      totalBags: BANK_HEIST.totalBags, payPerBag: BANK_HEIST.payPerBag,
    });
    const mix = seededPick(seed, 4, ['cameras', 'keycard', 'both'] as const);
    const objectives: BankObjective[] = [];
    const hub = engine.microNodes.cameraHubNode === 'back_entry' ? 'cctv_relay' : 'security_office';
    const keyNode = engine.microNodes.keycardNode === 'guard'
      ? seededPick(seed, 5, ['guard_lobby', 'guard_vault'] as const) : engine.microNodes.keycardNode;
    if (mix !== 'keycard') {
      const desk = hub === 'security_office';
      const thing = desk ? this.at(hub, 1.35, 0, 1.1) : this.at(hub, -0.4, 0, 1.3);
      objectives.push({ id: 'cameras', label: desk ? 'Loop the cameras at the security desk' : 'Loop the cameras at the CCTV relay on the back wall',
        nodeId: hub, pos: thing, stand: this.at(hub, desk ? 0.3 : 0.6), yaw: thing.yaw, done: false });
    }
    if (mix !== 'cameras') {
      const where = { counter: 'on the teller counter', security_office: 'on the security desk', guard_lobby: "at the lobby guard's post", guard_vault: "at the vault guard's post" }[keyNode];
      // on the security desk it lies beside the console, not on top of it
      const thing = keyNode === 'counter' ? this.at(keyNode, 1.55, 0.7, 1.29)
        : keyNode === 'security_office' ? this.at(keyNode, 1.35, 1.2, 1.12) : this.at(keyNode, 0, 0, 1.12);
      const stand = keyNode === 'counter' ? this.at(keyNode, 0.6, 0.7) : keyNode === 'security_office' ? this.at(keyNode, 0.35, 1.2) : this.at(keyNode, 0.9);
      objectives.push({ id: 'keycard', label: `Lift the vault keycard ${where}`, nodeId: keyNode, pos: thing, stand, yaw: thing.yaw, done: false });
    }
    const door = this.at('vault_door', 0.55, 0, 1.0);
    objectives.push({ id: 'drill', label: 'Drill the vault door', nodeId: 'vault_door', pos: door, stand: this.at('vault_door', 0), yaw: door.yaw, done: false });
    this.run = {
      engine, objectives, hasKey: false, camerasLooped: false, drilling: false, forced: false, jamUsed: false, seenSec: 0,
      watching: null, bagIds: [], counted: new Set(), away: 0, extracted: false, openSec: 0,
    };
  }

  private objective(id: BankObjectiveId): BankObjective | undefined {
    return this.run?.objectives.find((o) => o.id === id);
  }

  public cameras(): BankCamera[] {
    if (!this.site) return [];
    return Object.keys(this.site.nodes).filter((id) => id.startsWith('camera_')).map((id) => {
      const n = this.node(id);
      return { nodeId: id, pos: { x: n.x, y: n.y, z: n.z }, yaw: n.yaw };
    });
  }

  private get camerasLive(): boolean {
    const run = this.run;
    return Boolean(run && this.objective('cameras') && !run.camerasLooped && run.engine.stage !== 'complete');
  }

  private sees(cam: BankCamera, me: AgentState, world: RayWorld): boolean {
    const target = { x: me.pos.x, y: me.pos.y + 1.2, z: me.pos.z };
    const dx = target.x - cam.pos.x, dy = target.y - cam.pos.y, dz = target.z - cam.pos.z;
    const flat = Math.hypot(dx, dz), d = Math.hypot(dx, dy, dz);
    if (d > BANK_HEIST.cameraRange || flat < 0.5) return false;
    const f = fwd(cam.yaw);
    if ((dx * f.x + dz * f.z) / flat < Math.cos(BANK_HEIST.cameraHalfAngle)) return false;
    return castRay(world, cam.pos, { x: dx / d, y: dy / d, z: dz / d }, d, 0.3).kind === 'none';
  }

  private say(text: string, tone: 'info' | 'gold' | 'alert' | 'success' = 'info'): void {
    this.sim.sandbox.pushEvent(text, tone);
  }

  private goLoud(reason: string): void {
    const run = this.run;
    if (!run || run.forced || run.engine.stage === 'complete') return;
    run.forced = true;
    triggerHeistDetection(run.engine, 'loud');
    this.sim.addCrimeHeat(BANK_HEIST.loudHeat, reason);
  }

  /** The alarm rings: police search around the bank, knowing nobody's face yet (#365) */
  private openSearchZone(): void {
    const v = this.node('vault');
    const pos = { x: v.x, y: v.y, z: v.z };
    const zones: SearchZone[] = this.sim.perception.zones;
    const zone = zones.find((z) => Math.hypot(z.pos.x - pos.x, z.pos.z - pos.z) <= z.radius);
    if (zone) {
      // already searched (going loud raised one at the bank): it stays at least an alarm's size
      zone.quiet = 0;
      if (zone.level < BANK_HEIST.zoneLevel) {
        zone.radius += (BANK_HEIST.zoneLevel - zone.level) * 15;
        zone.level = BANK_HEIST.zoneLevel;
      }
    } else zones.push({ pos, level: BANK_HEIST.zoneLevel, radius: BANK_HEIST.zoneRadius, quiet: 0 });
    this.say('ALARM! Harbor Credit Bank is ringing: police are searching the area. They know your face only if they see you.', 'alert');
  }

  private carriedBags(me: AgentState): ItemEntity[] {
    const run = this.run;
    if (!run) return [];
    const car = this.sim.getLocalVehicle();
    return this.sim.items.filter((i) => run.bagIds.includes(i.id) && !i.consumed
      && (i.holderId === me.id || (car !== null && i.inVehicleTrunkId === car.id)));
  }

  private spawnBags(): void {
    const run = this.run!;
    const base = this.node('vault_loot');
    const r = right(base.yaw);
    for (let n = 0; n < run.engine.totalBags; n++) {
      const along = (n - (run.engine.totalBags - 1) / 2) * 0.72;
      const bag = createItem('vault_duffel', { x: base.x - r.x * along, y: base.y + 0.2, z: base.z - r.z * along });
      bag.value = run.engine.payPerBag;
      bag.label = 'Harbor Credit Gold Duffel (BULK)';
      bag.yaw = base.yaw + Math.PI / 2;
      this.sim.items.push(bag);
      run.bagIds.push(bag.id);
    }
  }

  private end(): void {
    const run = this.run;
    if (!run) return;
    this.leftovers = run.bagIds.slice();
    this.run = null;
    this.cooldown = BANK_HEIST.cooldownSec;
  }

  private clearLeftovers(): void {
    for (const id of this.leftovers) {
      const it = this.sim.items.find((i) => i.id === id);
      if (it && !it.holderId && !it.inVehicleTrunkId) it.consumed = true;
    }
    this.leftovers = [];
  }

  public tick(seed: () => number, dt: number): void {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
      if (this.cooldown === 0) this.clearLeftovers();
      return;
    }
    const me = this.sim.getLocalAgent();
    if (!this.run) {
      // the plan is there to case as soon as you walk in, masked or not
      if (me.insideBuildingId !== BANK_SITE_ID) return;
      this.plan(seed());
    }
    const run = this.run!;
    const e = run.engine;

    // CCTV: a camera holding you masked starts the warning; a jammer on your belt eats the first one
    run.watching = null;
    if (this.camerasLive && me.alive && me.masked && !me.vehicleId && (e.escalation === 'quiet' || e.escalation === 'suspicion')) {
      const world = this.world();
      run.watching = this.cameras().find((c) => this.sees(c, me, world))?.nodeId ?? null;
      run.seenSec = run.watching ? run.seenSec + dt : Math.max(0, run.seenSec - dt);
      if (run.watching && e.escalation === 'quiet') {
        triggerHeistDetection(e, 'suspicion');
        this.say('A security camera swings toward you…', 'alert');
      }
      if (run.seenSec >= BANK_HEIST.spotSec) {
        run.seenSec = 0;
        triggerHeistDetection(e, 'spotted');
        if (me.utilityBelt.jammer && !run.jamUsed) {
          run.jamUsed = true;
          jamHeistAlarm(e);
          this.say('Spotted on camera, but your Alarm Jammer kills the signal. It only works once.', 'gold');
        } else this.say('Spotted on camera! The alarm countdown has started: loop the cameras to stop it.', 'alert');
      }
    }

    if (run.drilling && e.stage === 'approach' && stepHeistBreach(e, dt, { hasKeycard: run.hasKey, hasDrill: true }).opened) {
      run.drilling = false;
      this.objective('drill')!.done = true;
      this.spawnBags();
      this.say(`VAULT OPEN! ${e.totalBags} gold duffels inside, ${usd(e.payPerBag)} each. One gets you out; every extra one slows you down.`, 'success');
    }

    if (e.stage !== 'approach') run.openSec += dt;
    if (stepHeistEngine(e, dt).openedSearchZone) this.openSearchZone();

    for (const id of run.bagIds) {
      const bag = this.sim.items.find((i) => i.id === id);
      if (bag && bag.holderId === me.id && !run.counted.has(id)) {
        run.counted.add(id);
        const { bagsCollected, remaining } = bagHeistLoot(e);
        this.say(bagsCollected === 1
          ? `Bag 1 of ${e.totalBags}. Heavy: load it in a van, or go back for more (${remaining} left).`
          : `Bag ${bagsCollected} of ${e.totalBags}: the more you carry, the slower you go.`, 'gold');
      }
    }

    const carried = this.carriedBags(me);
    if (e.stage === 'getaway' && carried.length && distXZ(me.pos, this.node('getaway')) >= BANK_HEIST.getawayRadius) {
      const { cleanBonus } = completeHeistExtraction(e);
      const each = cleanBonus ? Math.round(e.payPerBag * BANK_HEIST.cleanBonus) : e.payPerBag;
      for (const bag of carried) bag.value = each;
      run.extracted = true;
      saveCareerToStorage(this.sim.career);
      this.say(`GOT AWAY with ${carried.length} gold duffel${carried.length > 1 ? 's' : ''} (${usd(each * carried.length)})${cleanBonus ? ', a clean job: +20%' : ''}. Unload them at your Hideout.`, 'success');
      this.end();
      return;
    }

    // walked away from a run you started and left the bags behind
    const started = run.drilling || e.stage !== 'approach' || e.escalation !== 'quiet' || run.objectives.some((o) => o.done);
    const far = distXZ(me.pos, this.node('vault')) > BANK_HEIST.abandonRange && !carried.length;
    run.away = started && far ? run.away + dt : 0;
    if (run.away >= BANK_HEIST.abandonSec) {
      this.say('Harbor Credit Bank has locked down its vault after the break-in.', 'info');
      this.end();
    }
  }

  /** The nearest thing [E] works on here, if any */
  private target(me: AgentState): BankObjective | null {
    const run = this.run;
    if (!run || me.vehicleId || !me.alive) return null;
    let best: BankObjective | null = null;
    let bestD: number = BANK_HEIST.reach;
    for (const o of run.objectives) {
      if (o.id === 'cameras' || o.done || Math.abs(me.pos.y - this.node(o.nodeId).y) > 1.6) continue;
      if (o.id === 'drill' && (run.drilling || run.engine.stage !== 'approach')) continue;
      const d = distXZ(me.pos, o.pos);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    // the console beside it on the same desk wins when it is the nearer of the two
    const cctv = this.console();
    return best && cctv && !run.camerasLooped && distXZ(me.pos, cctv.pos) < bestD ? null : best;
  }

  /** [E]: take the keycard or set the drill. True when the bank used the press. */
  public press(me: AgentState): boolean {
    const run = this.run;
    const o = this.target(me);
    if (!run || !o) return false;
    if (o.id === 'keycard') {
      run.hasKey = true;
      o.done = true;
      this.say('Got the vault keycard: the drill will swipe it and go three times faster.', 'gold');
      return true;
    }
    if (!me.masked) {
      this.say('Hold [X] to put on your mask first.', 'info');
      return true;
    }
    if (!me.utilityBelt.drill) {
      this.say('The vault needs a Thermal Vault Drill on your belt. Order one on your laptop.', 'alert');
      return true;
    }
    run.drilling = true;
    const needsKey = Boolean(this.objective('keycard'));
    if (needsKey && !run.hasKey) {
      this.say('No keycard: the drill chews through the gate lock. LOUD!', 'alert');
      this.goLoud('Harbor Credit vault forced!');
    } else {
      this.say(`Drill set on the vault door${run.hasKey ? ', keycard swiped' : ''}. It runs by itself: ${Math.round(this.drillSecLeft())}s.`, 'gold');
    }
    return true;
  }

  private drillSecLeft(): number {
    const e = this.run!.engine;
    return ((1 - e.breachProgress) * e.breachSec) / (this.run!.hasKey ? 3 : 1.5);
  }

  /** Unsuppressed gunfire inside the bank during a run is loud */
  public heardShot(muzzle: Vec3, suppressed: boolean): void {
    const bank = this.sim.city.buildings.find((b) => b.id === BANK_SITE_ID);
    if (!this.run || suppressed || !bank) return;
    if (Math.abs(muzzle.x - bank.x) < bank.width / 2 && Math.abs(muzzle.z - bank.z) < bank.depth / 2) this.goLoud('Shots fired in Harbor Credit Bank!');
  }

  public prompt(me: AgentState): string | null {
    const run = this.run;
    const o = this.target(me);
    if (!run || !o) {
      if (run?.drilling && !me.vehicleId && distXZ(me.pos, this.node('vault_door')) < 4) {
        return `DRILLING the vault: ${Math.round(run.engine.breachProgress * 100)}% · ${Math.ceil(this.drillSecLeft())}s to go${run.engine.escalation === 'alarm_delay' ? ` · ALARM IN ${alarmSecLeft(run.engine)}s` : ''}`;
      }
      return null;
    }
    if (o.id === 'keycard') return '[E] Take the vault keycard';
    if (!me.masked) return 'Vault door · Hold [X] Mask up to drill it';
    if (!me.utilityBelt.drill) return 'Vault door · needs a Thermal Vault Drill';
    if (this.objective('keycard') && !run.hasKey) return '[E] Drill the vault · no keycard: LOUD';
    return `[E] Drill the vault (${Math.round(this.drillSecLeft())}s)`;
  }

  // --- the Security Console Item Screen (ADR-026): [E] opens it, [E] again loops the cameras ------------------------

  /** Where the console is, while this run has one to use */
  public console(): BankObjective | null {
    const o = this.objective('cameras');
    return o && this.run?.engine.stage !== 'complete' ? o : null;
  }

  public consoleMain(): { label: string; blocked?: string } {
    const run = this.run;
    if (!run) return { label: 'Loop the cameras', blocked: 'No feed' };
    return run.camerasLooped ? { label: 'Cameras looping', blocked: 'The cameras already show an empty bank' } : { label: 'Loop the cameras' };
  }

  public loopCameras(): void {
    const run = this.run;
    const o = this.objective('cameras');
    if (!run || !o || run.camerasLooped) return;
    run.camerasLooped = true;
    o.done = true;
    if (jamHeistAlarm(run.engine)) this.say('Cameras looped in time: the alarm never rings.', 'success');
    else this.say('Cameras looped: they show an empty bank now.', 'success');
  }

  public view(me: AgentState): BankHeistView | null {
    const run = this.run;
    if (!run) return this.cooldown > 0 ? {
      seed: 0, stage: 'complete', escalation: 'quiet', alarmSec: 0, objectives: [], cameras: this.cameras(), camerasLive: false, watching: null,
      drill: null, vaultOpen: true, vaultOpenSec: 99, bagsTaken: 0, bagsTotal: 0, forced: false, searchZone: false, cooldownSec: this.cooldown, card: null,
    } : null;
    const e = run.engine;
    return {
      seed: e.seed, stage: e.stage, escalation: e.escalation, alarmSec: e.alarmGraceSec, objectives: run.objectives.map((o) => ({ ...o })),
      cameras: this.cameras(), camerasLive: this.camerasLive, watching: run.watching,
      drill: run.drilling || e.breachProgress > 0 ? { progress: e.breachProgress, running: run.drilling } : null,
      vaultOpen: e.stage !== 'approach', vaultOpenSec: run.openSec, bagsTaken: e.bagsCollected, bagsTotal: e.totalBags, forced: run.forced,
      searchZone: e.searchZoneOpened, cooldownSec: 0, card: this.card(me),
    };
  }

  private card(me: AgentState): BankHeistView['card'] {
    const run = this.run!;
    const e = run.engine;
    const near = me.insideBuildingId === BANK_SITE_ID || distXZ(me.pos, this.node('vault')) < 40;
    const started = run.drilling || e.stage !== 'approach' || run.objectives.some((o) => o.done);
    if (!near && !this.carriedBags(me).length) return null;
    if (!started && !me.masked) return null;
    const status = run.forced ? 'LOUD' : e.escalation === 'loud' ? 'ALARM' : e.escalation === 'alarm_delay' ? `ALARM IN ${alarmSecLeft(e)}s`
      : e.escalation === 'suspicion' ? 'SUSPICION' : 'QUIET';
    const next = run.objectives.find((o) => !o.done && !(o.id === 'drill' && run.drilling));
    let main: string;
    const loopFirst = e.escalation === 'alarm_delay' && run.objectives.some((o) => o.id === 'cameras' && !o.done);
    if (loopFirst) main = 'Loop the cameras first: stop the alarm';
    else if (e.stage === 'approach') main = run.drilling ? `Drill: ${Math.ceil(this.drillSecLeft())}s to the vault` : next?.label ?? 'Drill the vault door';
    else if (e.bagsCollected === 0) main = 'Grab a gold duffel from the vault';
    else main = `Get ${BANK_HEIST.getawayRadius} m from the getaway with the bags`;
    const ticks = run.objectives.map((o) => `${o.done ? '✓' : '·'} ${o.id === 'cameras' ? 'Cameras' : o.id === 'keycard' ? 'Keycard' : 'Vault'}`).join('  ');
    const bags = e.stage === 'approach' ? '' : `  ·  Bags ${e.bagsCollected}/${e.totalBags} (${usd(e.payPerBag)} each)`;
    return { kicker: `BIG SCORE · ${status}`, main, sub: `${ticks}${bags}` };
  }

  public reset(): void {
    this.run = null;
    this.cooldown = 0;
    this.leftovers = [];
  }
}

export function createBankHeistModule(bank: BankHeist): SimFeatureModule {
  return {
    id: 'bank_heist',
    tick(ctx, dt) {
      bank.tick(() => ctx.rng.int(0x7fffffff), dt);
    },
    reset() {
      bank.reset();
    },
  };
}
