import { besideTraffic } from './carTheftScenarios';
import { readFileSync } from 'node:fs';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { ItemEntity, ItemKind, Vec3 } from '../data/types';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { GARBAGE_BINS, GARBAGE_TRUCK_COST_CLEAN } from '../data/garbageRoute';
import { pedestrianCrossings } from '../data/streetLayout';
import { LAB_ID } from '../data/synchemLab';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { saveCareerToStorage } from '../modes/economy';
import { FRONT_DAILY_LAUNDER_CAP, putInFrontSafe } from '../modes/frontSafe';
import { isRaidCrew } from '../sim/frontRaidTeam';
import { moveItem, stow, togglePack } from '../sim/inventory';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { distXZ, querySupportSurface } from '../sim/math';
import { createPopulation } from '../sim/pedestrians';
import { TYRE_COST } from '../sim/flatTyres';
import { repairCost } from '../sim/simulation';
import { RESUME_WITHIN_MS, SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { giveParcel } from './storeFixture';
import { withSavedCareer } from './saveFixture';

/** Reloading within two hours puts the player back where they were, and never makes a copy of anything (#565). */

const KEY = 'harbor_heat_save_v1';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** One player's browser: a page that is open, and what happens to it */
class Page {
  clock = Date.UTC(1986, 5, 1);
  h!: AgentHarness;
  session!: SavedSession;
  resumed = false;

  constructor() {
    this.open();
  }

  open(): void {
    this.h = new AgentHarness({ seed: 7 });
    this.session = new SavedSession(this.h.sim, () => this.clock);
    this.resumed = this.session.start();
  }

  /** Close the page and open it again. `killed`: the browser crashed, so the page never got to say goodbye. */
  reload({ awayMs = 3000, killed = false } = {}): void {
    if (!killed) this.session.leave();
    this.h.dispose();
    this.clock += awayMs;
    this.open();
  }

  get sim() { return this.h.sim; }
  get me() { return this.sim.getLocalAgent(); }
  get car() { return this.sim.getLocalVehicle(); }
  get career() { return this.sim.career; }
  get heat(): number { return this.sim.career.heat; }

  /** On foot at a spot */
  walkTo(p: { x: number; z: number; y?: number; baseY?: number }): void {
    if (this.me.vehicleId) this.h.press('enter_exit');
    this.h.cheatTeleport(p.x, p.z, p.y ?? p.baseY ?? 0);
    this.h.wait(0.3);
  }

  /** At the wheel of one of the player's cars */
  drive(id: string) {
    const car = this.sim.vehicles.find((v) => v.id === id)!;
    if (this.me.vehicleId && this.me.vehicleId !== id) this.h.press('enter_exit');
    if (this.car) this.car.driverId = null;
    this.me.vehicleId = car.id;
    car.driverId = this.me.id;
    this.h.wait(0.1);
    return car;
  }

  hold(kind: ItemKind, value?: number): ItemEntity {
    const item = createItem(kind, this.me.pos);
    if (value !== undefined) item.value = value;
    this.sim.items.push(item);
    expect(giveItemToAgent(this.me, item), `a hand should be free for ${kind}`);
    this.me.activeSlot = this.me.slots.indexOf(item.id);
    return item;
  }

  load(kind: ItemKind, carId: string): ItemEntity {
    const item = createItem(kind, this.me.pos);
    item.inVehicleTrunkId = carId;
    this.sim.items.push(item);
    this.sim.vehicles.find((v) => v.id === carId)!.trunkSlots.push(item.id);
    return item;
  }

  live(kind: ItemKind): ItemEntity[] {
    return this.sim.items.filter((i) => i.kind === kind && !i.consumed);
  }

  inHands(): string[] {
    return this.me.slots.flatMap((id) => this.sim.items.find((i) => i.id === id)?.kind ?? []);
  }

  site(id: string): Vec3 {
    return resolveCityPlacementVec3(this.sim.city, id);
  }

  home() {
    return this.sim.city.buildings.find((b) => b.id === this.career.activeHideoutId)!;
  }

  events(): string {
    return this.sim.sandbox.eventLog.map((e) => e.text).join(' | ');
  }
}

const near = (a: Vec3, b: Vec3, m: number) => distXZ(a, b) <= m && Math.abs(a.y - b.y) <= m;
const show = (p: Vec3) => `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;

/** Changes the save in storage, as damage or another build would */
function edit(change: (save: { session: Record<string, any>; [key: string]: any }) => void): void {
  const save = JSON.parse(localStorage.getItem(KEY)!);
  change(save);
  localStorage.setItem(KEY, JSON.stringify(save));
}

function atBed(p: Page): boolean {
  return p.me.insideBuildingId === p.career.activeHideoutId && p.me.vehicleId === null;
}

const scenario = (name: string, play: (p: Page) => void) => ({
  name: `resume (#565): ${name}`,
  run: () => withSavedCareer(() => {
    const p = new Page();
    try {
      play(p);
    } finally {
      p.h.dispose();
    }
  }),
});

const LAUNDROMAT = 'front_laundromat', PAWN = 'front_pawn';
const HOUR = 60 * 60 * 1000;
const raidCrew = (p: Page) => ({ cars: p.sim.vehicles.filter((v) => isRaidCrew(v.id)).length, officers: p.sim.agents.filter((a) => isRaidCrew(a.id)).length });

/** A raid on the laundromat with $5,000 in its safe, and $3,000 in the pawn shop's. The player is far away. */
function raidOn(p: Page, stage: 'coming' | 'at_safe', secLeft = 120): void {
  p.sim.frontRaid.clear();
  p.sim.agents = p.sim.agents.filter((a) => !isRaidCrew(a.id));
  p.sim.vehicles = p.sim.vehicles.filter((v) => !isRaidCrew(v.id));
  Object.assign(p.career, { ownedFrontIds: [LAUNDROMAT, PAWN], frontSafes: {}, launderedTodayByFront: {}, dirtyCash: 700, bankCash: 0 });
  putInFrontSafe(p.career, PAWN, 3000);
  p.h.cheatFrontRaid(LAUNDROMAT, 5000);
  Object.assign(p.career.activeRaid!, { stage, timeRemainingSec: secLeft });
  p.h.wait(0.5);
}

/** The police have been: the raided safe is empty, nothing else was touched, and nobody is there any more */
function expectRaidLost(p: Page, when: string): void {
  const c = p.career;
  expect(!c.activeRaid && !c.frontSafes[LAUNDROMAT], `${when}: the safe should be empty and the raid over: ${JSON.stringify([c.activeRaid, c.frontSafes])}`);
  expect(c.frontSafes[PAWN]?.dirty === 3000 && c.dirtyCash === 700 && c.bankCash === 0, `${when}: only that safe: ${JSON.stringify(c.frontSafes)}, $${c.dirtyCash} on you, $${c.bankCash} banked`);
  expect(p.sim.frontRaid.seized.get(LAUNDROMAT) === 5000 && p.sim.sandbox.eventLog.some((e) => /^RAID LOST .*seized \$5,000/.test(e.text)), `${when}: you are told, and the counter shows it`);
  p.h.wait(1);
  expect(raidCrew(p).cars === 0 && raidCrew(p).officers === 0, `${when}: no police left`);
}

export const savedSessionScenarios = [
  scenario('inventory (#896): full grid is atomic, bulk stays out and a bust checks both grids and weapons', p => {
    if (p.me.vehicleId) p.h.press('enter_exit');
    for (let i = 0; i < 4; i++) {
      const gun = p.hold('shotgun');
      expect(stow(p.me, p.sim.items, gun.id), 'long gun fits');
    }
    const pistol = p.hold('sidearm');
    expect(!stow(p.me, p.sim.items, pistol.id) && p.me.slots.includes(pistol.id), 'failed transfer preserves original slot');
    expect(moveItem(p.me, p.sim.items, pistol.id, { space: 'holster', cell: 0, rotated: false }), 'holster');
    const pallet = p.hold('freight_pallet');
    togglePack(p.me);
    expect(!stow(p.me, p.sim.items, pallet.id) && p.me.slots.includes(pallet.id), 'pallet stays in hand');
    for (const kind of ['bat', 'lab_sample'] as const) {
      const item = p.hold(kind);
      expect(stow(p.me, p.sim.items, item.id), 'overflow into backpack');
    }
    p.sim['triggerBusted'](p.me);
    expect(p.me.backpack && p.me.packed?.length === 1 && p.me.slots.includes(pallet.id), 'legal possessions remain');
    expect(p.sim.items.find(i => i.id === p.me.packed![0].id)?.kind === 'bat', 'legal bat retained');
    expect(pistol.consumed, 'holster searched');
  }),
  scenario('inventory (#896): legacy save preserves active hand and balances', p => {
    p.hold('lab_sample');
    const before = p.inHands(), slot = p.me.activeSlot;
    const { cleanCash, dirtyCash } = p.career;
    p.session.leave();
    edit(save => { delete save.session.me.packed; delete save.session.me.backpack; });
    p.reload({ killed: true });
    expect(p.resumed && p.me.activeSlot === slot && p.inHands().join() === before.join(), 'legacy hand loadout');
    expect(p.career.cleanCash === cleanCash && p.career.dirtyCash === dirtyCash, 'legacy balances');
  }),
  scenario('inventory (#896): stacks retain individual IDs, rotation and backpack survive reload', p => {
    if (p.me.vehicleId) p.h.press('enter_exit');
    p.me.slots = [null, null, null];
    const gun = p.hold('shotgun');
    expect(!moveItem(p.me, p.sim.items, gun.id, { space: 'pockets', cell: 10, rotated: true }), 'no row wrapping');
    expect(togglePack(p.me), 'equip');
    expect(moveItem(p.me, p.sim.items, gun.id, { space: 'backpack', cell: 17, rotated: true }), 'rotate into last row');
    expect(!togglePack(p.me), 'full pack cannot come off');
    for (let j = 0; j < 6; j++) {
      const sample = p.hold('lab_sample');
      expect(stow(p.me, p.sim.items, sample.id), 'pack sample');
    }
    expect(p.me.packed?.filter(x => x.cell === 0).length === 5, 'five per stack');
    p.reload();
    expect(p.resumed && p.me.backpack && p.me.packed?.length === 7, 'all seven objects resume');
    const saved = p.me.packed!.find(x => x.space === 'backpack')!;
    expect(saved.rotated && saved.cell === 17, 'orientation retained');
    expect(moveItem(p.me, p.sim.items, saved.id, { space: 'holster', cell: 1, rotated: false }), 'holster weapon');
    expect(togglePack(p.me), 'empty pack comes off');
    expect(moveItem(p.me, p.sim.items, saved.id, { space: 'quick', cell: 2 }), 'equip weapon');
    p.sim.dropInventoryItem(saved.id);
    expect(!p.me.slots[2] && !p.sim.items.find(i => i.id === saved.id)?.holderId, 'drop weapon');
    const legal = p.hold('bat');
    expect(stow(p.me, p.sim.items, legal.id), 'legal item fits');
    p.sim.wakeAtHospital(p.me, null);
    expect(p.me.packed?.slice().length === 1 && p.me.packed[0].id === legal.id, 'only legal items stay');
  }),
  scenario('time away counts against a Front Raid: a quick reload finds the officer that much further (#517)', (p) => {
    raidOn(p, 'at_safe', 100);
    const left = p.career.activeRaid!.timeRemainingSec;
    p.reload({ awayMs: 30_000 });
    const now = p.career.activeRaid!;
    expect(now?.stage === 'at_safe' && Math.abs(left - 30 - now.timeRemainingSec) < 0.1, `30 s away should be 30 s less, ${left} -> ${now?.timeRemainingSec}`);
    p.h.wait(1);
    expect(now.working && p.career.frontSafes[LAUNDROMAT]?.dirty === 5000 && raidCrew(p).officers === 2, 'both back at the safe, nothing taken yet');
    p.h.wait(now.timeRemainingSec + 0.5);
    expect(!p.career.activeRaid && !p.career.frontSafes[LAUNDROMAT], 'and it ends on that clock');
  }),
  scenario('gone longer than the officers need: back to an emptied safe and no police, once (#517)', (p) => {
    for (const awayMs of [60_000, 3 * HOUR]) {
      raidOn(p, 'at_safe', 50);
      p.career.activeRaid!.fromDrop = true;
      p.reload({ awayMs });
      expect(p.resumed === awayMs < RESUME_WITHIN_MS, 'the rest of the session as ever');
      expectRaidLost(p, `${awayMs / 1000} s away`);
      expect(p.career.launderedTodayByFront[LAUNDROMAT] === FRONT_DAILY_LAUNDER_CAP, 'a raid from a drop shuts the counter');
      // what goes in afterwards is not taken again, and what was taken doesn't come back
      putInFrontSafe(p.career, LAUNDROMAT, 400);
      p.reload({ awayMs });
      expect(p.career.frontSafes[LAUNDROMAT]?.dirty === 400 && p.career.dirtyCash === 700, `taken once: ${JSON.stringify(p.career.frontSafes)}`);
    }
  }),
  scenario('a Front Raid saved before the officers were in: they come closer while you are away, and get the safe if it is long enough (#517)', (p) => {
    const secToSafe = (reloads: boolean) => {
      raidOn(p, 'coming');
      let sec = 0.5;
      while (p.career.activeRaid!.stage !== 'at_safe' && sec < 90) {
        p.h.wait(1.5);
        sec += 1.5;
        if (!reloads) continue;
        p.reload({ awayMs: 1500 });
        sec += 1.5;
        expect(p.career.activeRaid, 'still on');
      }
      return sec;
    };
    const straight = secToSafe(false), stalled = secToSafe(true);
    expect(Math.abs(stalled - straight) < 8, `reloading again and again doesn't hold them up: ${stalled} s, ${straight} s without`);
    raidOn(p, 'coming');
    p.reload({ awayMs: straight * 1000 + 40_000 });
    const raid = p.career.activeRaid;
    expect(raid?.stage === 'at_safe' && Math.abs(raid.timeRemainingSec - 80) < 8, `about 40 s at the safe by now: ${JSON.stringify(raid)}`);
    raidOn(p, 'coming');
    p.reload({ awayMs: (straight + 110) * 1000 });
    expect(p.career.activeRaid && p.career.frontSafes[LAUNDROMAT]?.dirty === 5000, 'not in the safe yet');
    raidOn(p, 'coming');
    p.reload({ awayMs: (straight + 130) * 1000 });
    expectRaidLost(p, 'long enough to drive up, walk in and open it');
  }),
  scenario('a Front Raid and a clock that went back: it goes on where it was, the cash neither saved nor taken (#517)', (p) => {
    for (const awayMs of [-HOUR, -3 * HOUR]) {
      raidOn(p, 'at_safe', 50);
      const left = p.career.activeRaid!.timeRemainingSec;
      p.reload({ awayMs });
      expect(p.career.activeRaid?.timeRemainingSec === left && p.career.frontSafes[LAUNDROMAT]?.dirty === 5000, `${awayMs / HOUR} h: ${JSON.stringify(p.career.activeRaid)}`);
      p.h.wait(left + 1);
      expect(!p.career.activeRaid && !p.career.frontSafes[LAUNDROMAT], 'the police still get there');
    }
  }),
  scenario('a Front Raid in an older save: with a time in it it counts, without one the raid goes on where it was (#517)', (p) => {
    raidOn(p, 'coming');
    p.session.leave();
    edit((save) => delete save.activeRaid.toSafeSec);
    p.reload({ awayMs: 3 * HOUR, killed: true });
    expectRaidLost(p, 'saved under the two-hour rule');
    raidOn(p, 'at_safe', 50);
    p.session.leave();
    edit((save) => delete (save as { session?: unknown }).session);
    p.reload({ awayMs: 3 * HOUR, killed: true });
    expect(!p.resumed && p.career.activeRaid?.stage === 'at_safe' && p.career.frontSafes[LAUNDROMAT]?.dirty === 5000, `no session: ${JSON.stringify(p.career.activeRaid)}`);
    // a session nobody can read, but with its time
    raidOn(p, 'at_safe', 50);
    p.session.leave();
    edit((save) => { save.session.me.pos = null; });
    p.reload({ awayMs: 60_000, killed: true });
    expect(!p.resumed, 'that session is void');
    expectRaidLost(p, 'an unreadable session');
  }),
  scenario('leaving a Front Raid with the safe emptied, with one officer down, or the moment it starts (#517)', (p) => {
    raidOn(p, 'at_safe', 50);
    p.walkTo(p.sim.city.frontBusinesses.find((f) => f.id === LAUNDROMAT)!);
    p.career.dirtyCash += 5000;
    delete p.career.frontSafes[LAUNDROMAT];
    p.career.activeRaid!.emptied = true;
    p.reload({ awayMs: 60_000 });
    expect(!p.career.activeRaid && p.career.dirtyCash === 5700 && !p.career.frontSafes[LAUNDROMAT], `cash you took out stays on you, once: $${p.career.dirtyCash}`);

    raidOn(p, 'at_safe', 50);
    Object.assign(p.sim.agents.find((a) => isRaidCrew(a.id))!, { alive: false, health: 0 });
    p.h.wait(3);
    p.reload();
    p.h.wait(1);
    const raidWorking = () => p.career.activeRaid?.working;
    expect(raidWorking() && raidCrew(p).officers === 1, `the one you took down stays down: ${raidCrew(p).officers} officers`);

    raidOn(p, 'coming');
    p.career.activeRaid = null;
    p.h.wait(1);
    p.session.leave();
    p.h.cheatFrontRaid(LAUNDROMAT, 0);
    p.h.wait(1 / 60);
    p.reload({ killed: true });
    expect(p.career.activeRaid, 'killing the page as a raid starts does not call it off');
  }),
  scenario('a Front Raid goes on with one cruiser and two officers, and they still drive off when it is over (#517)', (p) => {
    const crew = () => ({ cars: p.sim.vehicles.filter((v) => isRaidCrew(v.id)), officers: p.sim.agents.filter((a) => isRaidCrew(a.id)) });
    const start = (stage: 'coming' | 'inside' | 'at_safe') => {
      p.sim.frontRaid.clear();
      p.sim.agents = p.sim.agents.filter((a) => !isRaidCrew(a.id));
      p.sim.vehicles = p.sim.vehicles.filter((v) => !isRaidCrew(v.id));
      p.h.cheatFrontRaid('front_laundromat', 5000);
      p.career.activeRaid!.stage = stage;
      p.h.wait(1);
    };
    for (const stage of ['coming', 'inside', 'at_safe'] as const) {
      start(stage);
      expect(crew().cars.length === 1 && crew().officers.length === 2, `a raid is on (${stage})`);
      p.reload();
      expect(p.resumed, 'the session should resume');
      p.h.wait(1);
      expect(p.career.activeRaid?.stage === stage, `the raid goes on where it was: ${JSON.stringify(p.career.activeRaid)}`);
      const { cars, officers } = crew();
      expect(cars.length === 1 && officers.length === 2, `${stage}: ${cars.length} cruisers and ${officers.length} officers after a reload`);
      expect(cars[0].id === p.sim.frontRaid.carId, "the cruiser is the raid's own");
    }
    // over, with the officers on their way out: a reload leaves nobody behind
    p.career.activeRaid!.timeRemainingSec = 0.5;
    p.h.wait(3);
    expect(!p.career.activeRaid && crew().cars.length === 1, 'they are leaving');
    p.reload();
    p.h.wait(1);
    expect(!crew().cars.length && !crew().officers.length, `${crew().cars.length} cruisers and ${crew().officers.length} officers left behind`);
  }),
  scenario('garbage route keeps its load and emptied bins after a reload', (p) => {
    p.career.cleanCash = GARBAGE_TRUCK_COST_CLEAN;
    const truck = p.sim.buyGarbageTruck().vehicle;
    expect(truck, 'truck purchase should succeed');
    const bin = GARBAGE_BINS[0];
    p.drive(truck.id);
    p.h.cheatTeleport(bin.x + 2.5, bin.z, 0);
    p.h.press('interact');
    expect(truck.garbageLoad === bin.fillValue, 'the bin should fill the hopper');
    p.reload();
    expect(p.resumed && p.car?.garbageLoad === bin.fillValue, 'the load should survive a reload');
    expect(p.sim.getSnapshot().collectedBinIds.includes(bin.id), 'the bin should stay empty until tomorrow');
  }),
  scenario('burst tyres (#47) survive a reload, even the next day, until the garage fits new ones', (p) => {
    const car = p.sim.vehicles.find((v) => v.ownerId === p.me.id && !VEHICLE_ARCHETYPES[v.archetype].air && !VEHICLE_ARCHETYPES[v.archetype].water)!;
    const again = () => p.sim.vehicles.find((v) => v.id === car.id)!;
    car.flats = 0b0011;
    expect(repairCost(car) === 2 * TYRE_COST, `two tyres on an undamaged car cost ${repairCost(car)}`);
    p.h.wait(0.2);
    p.reload();
    expect(p.resumed && again().flats === 0b0011, `back within two hours (${again().flats})`);
    p.reload({ awayMs: RESUME_WITHIN_MS * 12 });
    expect(!p.resumed && again().flats === 0b0011, `and the next day (${again().flats})`);
    p.drive(car.id);
    const bay = p.sim.city.frontBusinesses.find((f) => f.kind === 'auto_respray')!;
    p.h.cheatTeleport(bay.x, bay.z, 0);
    p.career.cleanCash = 1000;
    p.sim.hideoutRepairAndRespray();
    expect(!again().flats && p.career.cleanCash === 1000 - 2 * TYRE_COST, `Quick-Spray fits new ones (${again().flats}, $${p.career.cleanCash})`);
    p.reload();
    expect(!again().flats, 'and they stay fitted');
    edit((save) => { for (const c of Object.values<any>(save.vehicleCondition)) c.flats = 'x'; });
    p.reload({ awayMs: RESUME_WITHIN_MS * 12, killed: true });
    expect(!again().flats, 'a damaged save has whole tyres');
  }),
  scenario('on foot with goods in hand: same spot, same hands, nothing twice', (p) => {
    expect(!p.resumed && atBed(p), 'a new player wakes up in bed');
    p.walkTo(p.site('fence'));
    p.me.yaw = 1.2;
    p.hold('cyber_stash', 4321);
    const gun = p.live('sidearm')[0];
    gun.ammo = 3;
    const spot = { ...p.me.pos };
    for (let round = 1; round <= 3; round++) {
      p.reload();
      expect(p.resumed && near(p.me.pos, spot, 0.05), `round ${round}: back at ${show(p.me.pos)}, not ${show(spot)}`);
      expect(Math.abs(p.me.yaw - 1.2) < 1e-6, 'facing the same way');
      expect(p.inHands().join() === 'sidearm,cyber_stash', `round ${round}: in hand: ${p.inHands()}`);
      const carried = p.live('cyber_stash').filter((i) => !i.secretStashId);
      expect(carried.length === 1 && carried[0].value === 4321, `round ${round}: ${carried.length} crates`);
      expect(p.live('sidearm').length === 1 && p.live('sidearm')[0].ammo === 3 && p.career.guns?.length === 1, 'one pistol, as loaded as it was');
      expect(new Set(p.sim.items.map((i) => i.id)).size === p.sim.items.length, 'item ids must not clash');
    }
    p.h.wait(1);
    expect(near(p.me.pos, spot, 0.3), 'and you stay there');
  }),

  scenario('a stolen traffic car and a recently emptied till survive a reload', (p) => {
    besideTraffic(p.h);
    p.h.press('interact');
    const car = p.sim.getLocalVehicle();
    expect(car?.isStolen, 'expected to be driving a stolen car');
    const shop = p.sim.city.buildings.find(b => b.interior?.role === 'quick_stop')!.id;
    (p.career.tills ??= {})[shop] = { visit: 2, readyIn: 60 };
    p.reload();
    const restored = p.sim.getLocalVehicle();
    expect(p.resumed && restored?.isStolen && restored.id === car.id, 'resume should keep the stolen car and driver');
    const till = p.career.tills?.[shop];
    expect(till?.visit === 2 && till.readyIn === 60, 'resume should preserve the till visit and cooldown');
  }),

  scenario('driving with cargo: the car is parked where it was, cargo aboard, you at the wheel', (p) => {
    const van = p.drive('spawn_freight_truck');
    p.load('cyber_stash', van.id);
    p.load('vault_duffel', van.id);
    const road = p.sim.city.freightNodes.find((n) => n.id === FREIGHT_JOBS[0].pickupNodeId)!;
    p.h.cheatTeleport(road.x, road.z, road.baseY);
    p.h.hold({ throttle: 1 }, 1.5);
    expect(van.speed > 3, 'the van should be moving');
    const spot = { ...van.pos };
    van.health = 61;
    p.reload();
    const after = p.car!;
    expect(p.resumed && after.id === van.id && near(after.pos, spot, 0.5), `the van is at ${after && show(after.pos)}, not ${show(spot)}`);
    expect(after.speed === 0 && after.driverId === p.me.id && after.health === 61, 'at rest, with the same damage');
    const cargo = after.trunkSlots.map((id) => p.sim.items.find((i) => i.id === id)?.kind);
    expect(cargo.join() === 'cyber_stash,vault_duffel', `cargo: ${cargo}`);
    expect(p.live('vault_duffel').length === 1, 'one duffel');
    p.h.press('enter_exit');
    expect(!p.me.vehicleId, 'and you can get out');
    p.reload();
    expect(!p.me.vehicleId && near(p.sim.vehicles.find((v) => v.id === van.id)!.pos, spot, 1), 'a car you just left is still beside you');
  }),

  scenario('inside a building: back in the same room', (p) => {
    const lab = p.sim.city.buildings.find((b) => b.id === LAB_ID)!;
    p.walkTo({ x: lab.x, z: lab.z, y: lab.baseY });
    const spot = { ...p.me.pos };
    expect(p.me.insideBuildingId === LAB_ID, 'should be in the lab');
    p.reload();
    expect(p.me.insideBuildingId === LAB_ID && near(p.me.pos, spot, 0.6), `back at ${show(p.me.pos)}, not ${show(spot)}`);
  }),

  scenario('two hours: resumed just before, in bed from then on, as before for everything else', (p) => {
    p.walkTo(p.site('fence'));
    p.hold('cyber_stash');
    p.sim.addHeat(3);
    const spot = { ...p.me.pos };
    p.reload({ awayMs: RESUME_WITHIN_MS - 1000 });
    expect(p.resumed && near(p.me.pos, spot, 0.1) && p.career.heat === 3, 'a second short of two hours still counts');
    p.reload({ awayMs: RESUME_WITHIN_MS });
    expect(!p.resumed && atBed(p) && p.heat === 0, 'two hours later you wake up in bed');
    expect(p.inHands().join() === 'sidearm' && !p.live('cyber_stash').some((i) => !i.secretStashId), 'your gun comes back, loot in hand does not');
    // without a session in the save (every old save), and for a simulation nobody resumes
    p.walkTo(p.site('fence'));
    p.session.leave();
    edit((save) => delete (save as { session?: unknown }).session);
    p.reload({ killed: true });
    expect(!p.resumed && atBed(p), 'an old save wakes up in bed');
    p.walkTo(p.site('fence'));
    p.session.leave();
    const plain = new AgentHarness({ seed: 7 });
    expect(plain.sim.getLocalVehicle() && !('session' in plain.sim.career), 'headless tools start in the car, as they always did');
    plain.dispose();
  }),

  scenario('spots that are gone: in a wall, in the sea and in mid-air all end up on dry ground', (p) => {
    const { city } = p.sim;
    p.walkTo(p.site('fence'));
    const wall = p.sim.staticColliders.find((b) => b.maxY - b.minY > 2 && b.minY < 1 && b.maxX - b.minX > 2 && b.maxZ - b.minZ > 2
      && !querySupportSurface(city, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, b.minY).isWater)!;
    const boat = p.sim.vehicles.find((v) => VEHICLE_ARCHETYPES[v.archetype].water)!;
    const street = { ...p.me.pos };
    const spots: [string, Vec3, number][] = [
      ['wall', { x: (wall.minX + wall.maxX) / 2, y: wall.minY, z: (wall.minZ + wall.maxZ) / 2 }, Math.max(wall.maxX - wall.minX, wall.maxZ - wall.minZ)],
      ['sea', { ...boat.pos }, 200],
      ['air', { ...street, y: street.y + 60 }, 2],
    ];
    for (const [what, pos, within] of spots) {
      p.session.leave();
      edit((save) => { save.session.me.pos = pos; });
      p.reload({ killed: true });
      expect(p.resumed, `${what}: should still resume`);
      const surface = querySupportSurface(city, p.me.pos.x, p.me.pos.z, p.me.pos.y);
      expect(!surface.isWater && Math.abs(surface.y - p.me.pos.y) < 0.1, `${what}: standing at ${show(p.me.pos)}`);
      expect(distXZ(p.me.pos, pos) <= within, `${what}: ${distXZ(p.me.pos, pos).toFixed(0)} m away`);
      const before = { ...p.me.pos };
      p.h.hold({ throttle: 1 }, 0.5);
      p.h.hold({ throttle: -1 }, 0.5);
      expect(distXZ(p.me.pos, before) < 6 && p.me.pos.y > city.waterY, `${what}: thrown to ${show(p.me.pos)}`);
    }
    p.reload();
    expect(p.live('sidearm').length === 1, 'and your things came along');
  }),

  scenario('an unreadable session: awake in bed, with the career untouched', (p) => {
    const damage: [string, (save: any) => void][] = [
      ['no position', (save) => { save.session.me.pos = null; }],
      ['not a number', (save) => { save.session.me.pos.x = 'NaN'; }],
      ['cars missing', (save) => { delete save.session.cars; }],
      ['search missing', (save) => { delete save.session.search; }],
      ['newer version', (save) => { save.session.v = 99; }],
      ['not a session', (save) => { save.session = 'hello'; }],
      ['played on in an older build', (save) => { save.townClock.timeSec += 5; }],
    ];
    const { warn } = console;
    for (const [what, change] of damage) {
      p.walkTo(p.site('fence'));
      p.career.bankCash += 10;
      const bank = p.career.bankCash;
      p.session.leave();
      edit(change);
      console.warn = () => {}; // it says why; that's not news here
      try {
        p.reload({ killed: true });
      } finally {
        console.warn = warn;
      }
      expect(!p.resumed && atBed(p), `${what}: should wake up in bed`);
      expect(p.career.bankCash === bank && p.live('sidearm').length === 1 && p.sim.items.every((i) => !i.consumed), `${what}: the career should be whole`);
      p.h.wait(0.5);
    }
  }),

  scenario('Heat, the search and the officers on your tail survive a reload', (p) => {
    const cop = p.sim.agents.find((a) => a.isPolice)!;
    const cruiser = p.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
    const street = p.sim.city.freightNodes.find((n) => n.id === FREIGHT_JOBS[0].pickupNodeId)!;
    p.walkTo(street);
    p.sim.addHeat(4);
    cruiser.pos = { x: p.me.pos.x + 6, y: p.me.pos.y, z: p.me.pos.z };
    p.h.wait(1);
    const { bustedTimer, blockedBridgeIds } = p.career;
    expect(p.career.heat === 4 && bustedTimer > 0 && blockedBridgeIds.length === 2, 'an arrest should be under way');
    const distance = distXZ(cruiser.pos, p.me.pos);
    p.reload();
    expect(p.career.heat === 4 && p.career.bustedTimer === bustedTimer, `Heat ${p.career.heat}, arrest at ${p.career.bustedTimer}`);
    expect(p.career.blockedBridgeIds.join() === blockedBridgeIds.join(), 'the same bridges stay shut');
    expect(p.sim.perception.tracked && p.sim.perception.zones.length === 1, 'they still know where to look');
    const again = p.sim.vehicles.find((v) => v.id === cruiser.id)!;
    expect(Math.abs(distXZ(again.pos, p.me.pos) - distance) < 1.5 && again.driverId === cop.id, 'the cruiser is still beside you');
    const dirty = p.career.dirtyCash;
    for (let i = 0; i < 6 && p.heat; i++) {
      p.h.wait(1);
      p.reload();
    }
    expect(dirty > 0 && p.heat === 0 && p.events().length > 0 && p.career.dirtyCash === 0, 'reloading over and over does not stop the arrest');
  }),

  scenario('a witness on the phone still gets through, and nobody can be robbed again', (p) => {
    const nav = JSON.parse(readFileSync(new URL('../../../public/pedestrians.json', import.meta.url), 'utf8'));
    const crowd = () => (p.sim.population = createPopulation(nav, pedestrianCrossings(p.sim.city)));
    const [victim, ...others] = crowd().people;
    p.walkTo(victim.pos);
    victim.robbed = true;
    // two people saw the same thing
    const source = { ...p.me.pos };
    for (const w of others.slice(0, 2)) w.call = { source, identifies: true, run: 0, remaining: 3 };
    p.reload();
    p.reload(); // again before the crowd is there
    expect(p.sim.perception.save().calls.length === 1, 'one event, one call');
    const again = crowd().people;
    p.h.wait(1);
    expect(again.find((w) => w.id === victim.id)?.robbed && again.filter((w) => w.robbed).length === 1, 'their wallet is still gone');
    expect(p.heat === 0, 'the call takes its time');
    p.h.wait(3);
    expect(p.career.heat === 1 && p.sim.perception.zones.length === 1, `then you are wanted (Heat ${p.heat})`);
  }),

  scenario('killing the tab right after a crime does not lose the Heat, and a bust stays a bust', (p) => {
    p.walkTo(p.site('fence'));
    p.h.wait(6);
    p.sim.addHeat(3);
    p.h.wait(1 / 60);
    p.reload({ killed: true });
    expect(p.resumed && p.career.heat === 3, `Heat ${p.career.heat} after a kill`);
    p.hold('cyber_stash');
    p.h.wait(1 / 60);
    const dirty = p.career.dirtyCash;
    p.sim['triggerBusted'](p.me);
    p.reload({ killed: true });
    expect(dirty > 0 && p.career.dirtyCash === 0 && p.career.custody?.cell && !p.inHands().includes('cyber_stash') && !p.inHands().includes('sidearm'), `$${p.career.dirtyCash} of $${dirty} left, still in hand: ${p.inHands()}`);
  }),

  scenario('a police stop, a front raid and an impounded car wait for you', (p) => {
    const front = p.sim.city.frontBusinesses[0];
    p.walkTo(p.site('fence'));
    p.career.ownedFrontIds = [front.id];
    p.career.activeRaid = { frontId: front.id, frontName: front.name, x: front.x, z: front.z, timeRemainingSec: 30, active: true };
    p.sim.policeStop = { carId: null, anchor: { ...p.me.pos }, pullOverSec: 4, progress: 0.4, rate: 1 };
    p.career.impoundedVehicleIds = ['spawn_player_sedan'];
    p.sim['parkInImpoundLot'](p.sim.vehicles.find((v) => v.id === 'spawn_player_sedan')!);
    p.reload({ awayMs: 10_000 });
    expect(p.sim.policeStop?.progress === 0.4, 'the search goes on');
    expect(p.career.activeRaid?.timeRemainingSec === 30, 'the raid goes on: ten seconds is not enough for the drive');
    const car = p.sim.vehicles.find((v) => v.id === 'spawn_player_sedan')!;
    expect(car.impounded && distXZ(car.pos, p.site('impound_lot')) < 30, 'the car is still in the lot');
    p.h.wait(1);
    expect(p.career.heat === 0 && p.sim.policeStop, 'coming back is not running away');
  }),

  scenario('freight: half-way there with a damaged pallet, then paid once', (p) => {
    const job = () => p.career.activeFreightJob;
    p.sim.hideoutAcceptFreightJob(0);
    const van = p.drive('spawn_freight_truck');
    const pallet = p.live('freight_pallet')[0];
    pallet.inVehicleTrunkId = van.id;
    van.trunkSlots.push(pallet.id);
    p.h.wait(1);
    expect(job()?.pickedUp, 'the pallet is aboard');
    pallet.freightIntegrity = 70;
    const { transitSec, id } = job()!;
    const pin = p.career.pinnedWaypoint!.label;
    p.reload({ awayMs: 60 * 60 * 1000 });
    expect(job()?.id === id && job()?.pickedUp && job()!.transitSec === transitSec, 'same job, and its clock stood still');
    expect(p.live('freight_pallet').length === 1 && p.live('freight_pallet')[0].freightIntegrity === 70, 'the same pallet, still damaged');
    expect(p.career.pinnedWaypoint?.label === pin, `pinned: ${p.career.pinnedWaypoint?.label}`);
    const cash = p.career.cleanCash;
    const drop = p.sim.city.freightNodes.find((n) => n.id === job()!.dropoffNodeId)!;
    p.h.cheatTeleport(drop.x, drop.z, drop.baseY);
    p.h.wait(1);
    const paid = p.career.cleanCash - cash;
    expect(paid > 0 && !job(), 'delivered');
    for (const killed of [false, true]) {
      p.reload({ killed });
      p.h.wait(1);
      expect(p.career.cleanCash === cash + paid && !job() && !p.live('freight_pallet').length, 'paid once, and the pallet is gone');
    }
  }),

  scenario('freight: a pallet that got lost goes back to the depot instead of blocking the job', (p) => {
    p.sim.hideoutAcceptFreightJob(0);
    p.session.leave();
    edit((save) => { save.session.items = save.session.items.filter((i: ItemEntity) => i.kind !== 'freight_pallet'); });
    p.reload({ killed: true });
    expect(p.resumed && p.live('freight_pallet').length === 1 && p.career.activeFreightJob?.pickedUp === false, 'one pallet at the depot');
  }),

  scenario('a plane in flight is back on the ground it left, crates aboard, and drops pay once', (p) => {
    const hangar = p.sim.city.sites.find(({ id }) => id === 'private_hangar_2')!;
    const plane = p.sim.vehicles.find(({ id }) => id === 'spawn_private_hangar_2_plane')!;
    p.walkTo(hangar.nodes.office);
    p.h.press('interact');
    const run = () => p.career.activeSmuggleRun;
    expect(run()?.crates === 2, 'a run should be taken');
    for (const crate of p.live('smuggle_crate')) {
      crate.inVehicleTrunkId = plane.id;
      plane.trunkSlots.push(crate.id);
    }
    p.drive(plane.id);
    p.h.wait(0.5);
    const ground = { ...plane.lastSafePos };
    const drop = p.sim.city.sites.find(({ id }) => id === run()!.dropSiteId)!.nodes.drop;
    Object.assign(plane, { grounded: false, pos: { x: drop.x, y: 40, z: drop.z - 64 }, yaw: 0, speed: 34, power: 0.45 });
    plane.vel.z = plane.speed;
    p.h.press('drop');
    const falling = p.live('smuggle_crate').find((i) => i.chute);
    expect(falling, 'a crate should be under its parachute');
    p.reload();
    expect(p.car?.id === plane.id && p.car.grounded && p.car.speed === 0 && near(p.car.pos, ground, 0.5), `the plane is at ${p.car && show(p.car.pos)}`);
    expect(p.live('smuggle_crate').length === 2 && p.car.trunkSlots.length === 1, 'one crate aboard, one still falling');
    expect(p.events().includes('your plane is back where it last stood') && !p.events().includes("where you left off"), `the message should say so (${p.events()})`);
    const cash = p.career.cleanCash;
    p.h.wait(20);
    const paid = p.career.cleanCash - cash;
    expect(run()?.delivered === 1 && paid > 0, `the falling crate lands and pays (${p.events()})`);
    p.reload();
    expect(p.events().includes('where you left off'), `on the ground nothing has moved (${p.events()})`);
    p.h.wait(1);
    expect(run()?.delivered === 1 && p.career.cleanCash === cash + paid && p.live('smuggle_crate').length === 1, 'and never again');
  }),

  scenario('a cab fare and a fishing line carry on; a fare without its cab is cancelled for free', (p) => {
    const car = p.drive('spawn_player_sedan');
    p.sim.taxiAction('buy');
    p.sim.taxiAction('start');
    const { pickup } = p.sim.taxi!;
    p.h.cheatTeleport(pickup.x, pickup.z, pickup.baseY);
    p.h.wait(1);
    expect(p.career.activeFreightJob?.pickedUp, 'the passenger is aboard');
    const { patience, destination } = p.sim.taxi!;
    p.reload({ awayMs: 60 * 60 * 1000 });
    expect(p.sim.taxi?.carId === car.id && p.sim.taxi.patience === patience && p.career.activeFreightJob?.pickedUp, 'the passenger waited');
    expect(p.career.pinnedWaypoint?.x === destination.x, 'the destination is still pinned');
    const cash = p.career.cleanCash;
    p.h.cheatTeleport(destination.x, destination.z, destination.baseY);
    p.h.wait(1);
    const paid = p.career.cleanCash - cash;
    expect(paid > 0 && p.career.taxiFares === 1, 'the fare pays');
    p.reload();
    p.h.wait(1);
    expect(p.career.cleanCash === cash + paid && !p.sim.taxi && !p.career.activeFreightJob, 'once');

    p.sim.taxiAction('start');
    p.session.leave();
    edit((save) => { save.session.taxi.pickup = 'closed'; });
    p.reload({ killed: true });
    expect(p.resumed && !p.sim.taxi && !p.career.activeFreightJob && !p.career.pinnedWaypoint, 'no half a fare');
    expect(p.career.cleanCash === cash + paid && p.events().includes('cab fare was cancelled'), 'no cost, and you are told');

    p.career.utilityBelt.rod = true;
    const spot = p.sim.fishing.spots[0];
    p.walkTo(spot);
    p.me.yaw = 0; // facing the water
    p.me.activeSlot = p.me.slots.indexOf(null);
    p.h.press('interact');
    p.h.wait(1);
    const take = p.sim.fishing.line!.take;
    p.reload();
    expect(p.sim.fishing.line?.take === take, 'the line is still out');
  }),

  scenario('a heist goes on where it was, and its cooldown is not reset', (p) => {
    const node = p.sim.city.heistNodes.find((n) => n.kind === 'lab_vault')!;
    p.walkTo(node);
    p.sim.activeHeist = { nodeId: node.id, label: node.name, progress: 0.5, durationSec: node.durationSec, jammed: false };
    p.reload();
    expect(p.sim.activeHeist?.progress === 0.5, 'half-way through');
    const crates = p.live('cyber_stash').length;
    p.h.wait(node.durationSec / 2 + 0.5);
    expect(p.live('cyber_stash').length === crates + 1 && p.inHands().includes('cyber_stash') && !p.sim.activeHeist, 'finished and paid');
    p.reload();
    p.h.wait(1);
    expect(p.live('cyber_stash').length === crates + 1 && p.inHands().includes('cyber_stash') && !p.sim.activeHeist, 'paid once');
    expect(p.sim.sharedHeists.lockdown(node.id) > 40, 'and still locked down');
  }),

  scenario('every save holds each thing once, wherever you carry it', (p) => {
    // cash in a bundle, moved through every place that can hold it: whatever moment the browser dies, it is worth the same
    const BUNDLE = 777;
    const { setItem } = localStorage;
    const worth: number[] = [];
    const count = (raw: string) => {
      const { session, ...c } = JSON.parse(raw);
      const bundles = [...session.items, ...c.placedHideoutItems, ...c.hiddenItems, ...Object.values(c.storedRoadCars).flat()] as ItemEntity[];
      return c.dirtyCash + c.hideoutDirtyCash + c.safeDirtyCash + bundles.reduce((sum, i) => sum + (i.kind === 'cash_dirty' || i.kind === 'vault_duffel' ? i.value : 0), 0);
    };
    const home = p.home();
    p.walkTo({ x: home.x, z: home.z, y: home.baseY });
    p.career.dirtyCash = 0;
    p.hold('cash_dirty', BUNDLE);
    localStorage.setItem = (k: string, v: string) => {
      setItem(k, v);
      if (JSON.parse(v).session) worth.push(count(v));
    };
    const steps: [string, () => void][] = [
      ['set down at home', () => p.h.press('drop')],
      ['lying there', () => p.h.wait(1.5)],
      ['picked up again', () => {
        const [cash] = p.live('cash_dirty');
        p.walkTo(cash.pos);
        p.me.activeSlot = p.me.slots.indexOf(null);
        p.h.press('interact');
        expect(cash.holderId === p.me.id, 'the bundle should be in hand');
      }],
      ['a duffel cashed in at home', () => {
        p.hold('vault_duffel', 1000);
        p.h.wait(0.1);
        expect(p.career.dirtyCash === 1000, 'the duffel should pay');
        worth.splice(0, Infinity, ...worth.map((w) => (w === BUNDLE ? BUNDLE + 1000 : w)));
      }],
      ['taken outside and dropped', () => {
        p.walkTo(p.site('fence'));
        p.me.activeSlot = p.me.slots.indexOf(p.live('cash_dirty')[0].id);
        p.h.press('drop');
        p.h.wait(1);
      }],
      ['stashed at home', () => {
        p.walkTo(p.live('cash_dirty')[0].pos);
        p.h.press('interact');
        p.walkTo({ x: home.x, z: home.z, y: home.baseY });
        p.career.placedHideoutItems.push({ id: 'box', hideoutId: home.id, kind: 'strongbox', value: 0, x: p.me.pos.x + 1, y: p.me.pos.y, z: p.me.pos.z, yaw: 0 });
        p.sim.stashCashOnYou();
        expect(p.career.hideoutDirtyCash === BUNDLE + 1000, `the stash should take it all (${p.events()})`);
      }],
    ];
    let expected = BUNDLE;
    for (const [what, act] of steps) {
      act();
      if (what.startsWith('a duffel')) expected += 1000;
      for (const killed of [true, false]) {
        p.reload({ killed });
        expect(count(localStorage.getItem(KEY)!) === expected, `${what}: worth ${count(localStorage.getItem(KEY)!)}, not ${expected}`);
        expect(p.live('cash_dirty').length === (what.startsWith('stashed') ? 0 : 1), `${what}: ${p.live('cash_dirty').length} bundles`);
      }
    }
    expect(worth.length > 10 && worth.every((w) => w === BUNDLE + 1000 || w === BUNDLE), `saves were worth ${[...new Set(worth)]}`);
  }),

  scenario('fence (#886) keeps a negotiated offer on the goods across a reload', (p) => {
    p.walkTo(p.site('fence'));
    p.hold('cyber_stash', 2000);
    p.h.cheatStation('fence');
    p.h.wait(1);
    p.sim.screens.act('push');
    const bid = p.sim.screens.fenceNews()!.cash;
    expect(bid !== 2000, 'the price changed');
    p.reload({ killed: true });
    p.h.cheatStation('fence');
    expect(p.sim.screens.fenceNews()?.cash === bid, 'the deal survived reloading');
  }),

  scenario('sold loot, a taken secret crate, a printer, a parcel and a moving box never come back twice', (p) => {
    // sold at the fence
    p.walkTo(p.site('fence'));
    p.hold('cyber_stash', 2000);
    p.h.wait(6);
    const before = p.career.cleanCash;
    p.h.cheatStation('fence');
    p.h.wait(0.1);
    p.sim.screens.pressMain();
    p.h.wait(0.1);
    const sold = p.career.cleanCash;
    expect(sold > before, `the fence should buy it (${p.events()})`);
    p.reload({ killed: true });
    expect(p.career.cleanCash === sold && !p.inHands().includes('cyber_stash'), 'sold means sold, even if the browser dies at once');

    // a secret crate, taken and left in the street
    const secret = p.live('cyber_stash').find((i) => i.secretStashId)!;
    const { secretStashId } = secret;
    p.walkTo(secret.pos);
    p.me.activeSlot = p.me.slots.indexOf(null);
    p.h.press('interact');
    expect(secret.holderId === p.me.id, 'the secret crate should be in hand');
    const crates = p.live('cyber_stash').length;
    p.reload();
    expect(p.live('cyber_stash').length === crates && !p.live('cyber_stash').some((i) => i.secretStashId === secretStashId), 'no second secret crate');

    // a printer in hand, and a moving box on the ground
    p.me.slots = [null, null, null];
    p.sim.items = p.sim.items.filter((i) => i.placedHideoutItemId);
    const printer = p.hold('printer_small');
    printer.printer!.stored = 55;
    p.h.wait(0.1);
    p.reload();
    expect(p.live('printer_small').length === 1 && p.live('printer_small')[0].printer?.stored === 55, 'one printer, with its cash');
    expect(!p.career.placeableInventory.some((i) => i.kind === 'printer_small') && p.career.loosePrinters.length === 1, 'and none in storage');
    p.career.moving = [{ kind: 'moving_box', origin: p.career.activeHideoutId!, furniture: [], hidden: [], gear: [], cash: 50 }];
    p.reload();
    expect(p.live('moving_box').length === 1, 'a box missing from the world is put back');
    p.reload();
    expect(p.live('moving_box').length === 1, 'once');

    // a big parcel in the truck stays in the truck
    const truck = p.sim.vehicles.find((v) => v.id === 'spawn_freight_truck')!;
    giveParcel(p.sim, { product: 'printer_medium', label: 'Printer', refill: false, bulky: true, illicit: true, drop: 'drop_chrome' }, truck.id);
    p.reload();
    expect(p.career.order?.carrier === truck.id, 'the parcel is still aboard');
  }),

  scenario('cargo in a car on the Key Rack stays on the rack', (p) => {
    const crate = createItem('freight_pallet', p.me.pos);
    p.sim.hideoutAcceptFreightJob(0);
    const job = p.career.activeFreightJob!;
    p.sim.items = p.sim.items.filter((i) => i.freightJobId !== job.id);
    crate.freightJobId = job.id;
    p.career.storedRoadCars.spawn_freight_truck = [crate];
    p.career.roadKey = null;
    p.sim.vehicles = p.sim.vehicles.filter((v) => v.id !== 'spawn_freight_truck');
    p.reload();
    expect(!p.sim.vehicles.some((v) => v.id === 'spawn_freight_truck'), 'the truck is still put away');
    expect(p.career.storedRoadCars.spawn_freight_truck.length === 1 && !p.live('freight_pallet').length, 'with its pallet, and no other');
  }),

  scenario('a police car you took stays yours, and its officer is on foot', (p) => {
    const cop = p.sim.agents.find((a) => a.isPolice)!;
    const cruiser = p.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
    cop.vehicleId = null;
    p.drive(cruiser.id);
    p.reload();
    const again = p.sim.agents.find((a) => a.id === cop.id)!;
    expect(p.car?.id === cruiser.id && p.car.driverId === p.me.id && again.vehicleId === null, 'you drive, they walk');
    expect(p.sim.vehicles.filter((v) => v.driverId === p.me.id).length === 1, 'one driver, one car');
    p.h.wait(2);
    expect(p.car?.id === cruiser.id, 'and it stays that way');
  }),

  scenario('a car standing where yours was: you are parked beside it', (p) => {
    const car = p.drive('spawn_player_sedan');
    const other = p.sim.vehicles.find((v) => v.id.startsWith('spawn_burner_'))!;
    const spot = { ...other.pos };
    p.session.leave();
    edit((save) => {
      const saved = save.session.cars.find((c: { id: string }) => c.id === car.id);
      saved.pos = saved.lastSafePos = spot;
    });
    p.reload({ killed: true });
    const d = distXZ(p.car!.pos, spot);
    expect(p.resumed && d > 1.5 && d < 25, `parked ${d.toFixed(1)} m away`);
  }),

  scenario('an old tab never puts its own game back over a newer one, and an erased save stays erased', (p) => {
    p.walkTo(p.site('fence'));
    p.session.leave();
    const old = { h: p.h, session: p.session };
    p.open();
    p.career.bankCash = 5555;
    saveCareerToStorage(p.career);
    p.h.wait(0.1);
    old.h.wait(12);
    old.session.leave();
    old.h.dispose();
    expect(JSON.parse(localStorage.getItem(KEY)!).bankCash === 5555, 'the old tab must not write over the new one');
    localStorage.setItem(KEY, '');
    p.h.wait(12);
    p.session.leave();
    expect(!localStorage.getItem(KEY), 'an erased save must not come back on its own');
  }),
];
