import { getItemWeightKg, handLabel } from '../data/itemConfig';
import { leaveCell } from './leaveCell';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, ItemEntity, StoreOrder, StoreProduct, VehicleState } from '../data/types';
import { ownMarkers } from '../render/ownMarkers';
import { computeCargoMassKg } from '../sim/cargoWeight';
import { createItem, giveItemToAgent, handOffActiveItem, tryPickupNearestItem, unloadItemFromVehicleTrunk } from '../sim/itemSystem';
import { querySupportSurface } from '../sim/math';
import { SavedSession } from '../sim/savedSession';
import { isParcel, parcelStep } from '../sim/storeParcel';
import { DROP_LABEL } from '../sim/storefront';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';
import { backUp, collectParcel, giveParcel, loadParcel } from './storeFixture';

/** Laptop orders are real parcels, carried, loaded and never lost or doubled (#672). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const live = (h: AgentHarness) => h.sim.items.filter((i) => isParcel(i) && !i.consumed);
const said = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text).join(' | ');
const money = ({ sim: { career: c } }: AgentHarness) => c.cleanCash + c.bankCash + c.dirtyCash;
const step = (h: AgentHarness) => parcelStep(h.sim.getSnapshot());
const pin = (h: AgentHarness) => h.sim.career.pinnedWaypoint;
const DRILL = { product: 'drill', label: 'Thermal Vault Drill', refill: false, bulky: false, illicit: true, price: 5500, dirty: true, drop: 'drop_chrome' } as const;
const ROD = { product: 'rod', label: 'Harbor Rod', refill: false, bulky: false, illicit: false, price: 600, dirty: false, drop: 'drop_chrome' } as const;
const PRINTER = { product: 'printer_medium', label: 'Medium Printer', refill: false, bulky: true, illicit: true, price: 10000, dirty: true, drop: 'drop_chrome' } as const;
const LOCKER = { product: 'tool_locker', label: 'Tool Locker', refill: false, bulky: true, illicit: false, price: 600, dirty: false, drop: 'drop_chrome' } as const;

/** Buy it on the laptop and wait until it lands */
function order(h: AgentHarness, product: StoreProduct): StoreOrder {
  h.cheatCash(60000, 60000);
  h.cheatStation('laptop');
  h.screen('order', product);
  h.screen('close');
  h.wait(16);
  expect(h.sim.career.order?.product === product && !h.sim.career.order.remaining, `${product} should wait at the Dead-Drop: ${said(h)}`);
  return h.sim.career.order;
}

function emptyHands(h: AgentHarness): AgentState {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  for (const item of h.sim.items) if (item.holderId === me.id) Object.assign(item, { consumed: true, holderId: null });
  me.slots = [null, null, null];
  return me;
}

const mine = (h: AgentHarness, archetype: VehicleState['archetype']): VehicleState => {
  const known = h.sim.vehicles.find((v) => v.archetype === archetype && v.ownerId === h.sim.getLocalAgent().id);
  if (known) return known;
  const id = h.cheatGiveVehicle(archetype);
  return h.sim.vehicles.find((v) => v.id === id)!;
};

const homeOf = (h: AgentHarness) => h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;

function goInside(h: AgentHarness): void {
  const home = homeOf(h);
  h.cheatTeleport(home.x, home.z, home.baseY);
}

/** Park at your home with you at the wheel */
function driveHome(h: AgentHarness, car: VehicleState): void {
  const me = h.sim.getLocalAgent();
  me.vehicleId = car.id;
  car.driverId = me.id;
  const spot = findPlacement(h.sim.city.sites, { siteId: homeOf(h).id, nodeId: 'return_parking' })!.node;
  h.cheatTeleport(spot.x, spot.z, spot.baseY);
}

/** It waits at the Dead-Drop once more, nothing of it is left in the world and it cost nothing */
function backAtDrop(h: AgentHarness, cash: number, why: string): void {
  const o = h.sim.career.order;
  expect(o && !o.carrier && !o.remaining, `${why}: it should wait at the Dead-Drop: ${JSON.stringify(o)}`);
  expect(!live(h).length, `${why}: a parcel is still in the world`);
  expect(!h.sim.vehicles.some((v) => v.trunkSlots.some((id) => !h.sim.items.some((i) => i.id === id && !i.consumed))), `${why}: an empty place is left in a trunk`);
  expect(money(h) === cash, `${why}: money went from $${cash} to $${money(h)}`);
  expect(pin(h)?.label === DROP_LABEL, `${why}: the GPS says ${pin(h)?.label}`);
}

const scenario = (name: string, run: (h: AgentHarness) => void) => ({ name: `parcel (#672): ${name}`, run });

/** The browser's game: closed and opened again */
function reloading(play: (open: (awayMs?: number, change?: (save: Record<string, any>) => void) => AgentHarness) => void): () => void {
  return () => withSavedCareer(() => {
    let clock = Date.UTC(1986, 5, 1);
    let h: AgentHarness | null = null, session: SavedSession | null = null;
    play((awayMs = 3000, change) => {
      if (h) {
        session!.leave();
        h.dispose();
        clock += awayMs;
        if (change) {
          const key = 'harbor_heat_save_v1';
          const save = JSON.parse(localStorage.getItem(key)!);
          change(save);
          localStorage.setItem(key, JSON.stringify(save));
        }
      }
      h = new AgentHarness({ seed: 7 });
      session = new SavedSession(h.sim, () => clock);
      session.start();
      return h;
    });
    h!.dispose();
  });
}

export const storeParcelScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  scenario('a small order goes in your hand by its name, and home on foot', (h) => {
    const me = emptyHands(h);
    order(h, 'drill');
    expect(step(h)?.at === 'drop', 'it should be at the Dead-Drop');
    const parcel = collectParcel(h);
    expect(live(h).length === 1 && parcel.category === 'compact', 'one small parcel');
    expect(parcel.label === 'Drill parcel' && handLabel(parcel) === 'Drill parcel', `the hand slot says "${handLabel(parcel)}"`);
    expect(me.slots[me.activeSlot] === parcel.id, 'it should be the thing you hold out');
    expect(said(h).includes('Got the Drill parcel.'), said(h));
    expect(step(h)?.at === 'hands' && step(h)?.spot === 'Hideout', `next: ${JSON.stringify(step(h))}`);
    expect(pin(h)?.label === 'DELIVERY · Hideout', `GPS: ${pin(h)?.label}`);
    goInside(h);
    expect(h.observe().prompt?.startsWith('[E] Unpack Thermal Vault Drill'), `at home: ${h.observe().prompt}`);
    h.press('interact');
    expect(!h.sim.career.order && me.utilityBelt.drill && !live(h).length && !me.slots.includes(parcel.id) && !pin(h), 'unpacked, and nothing left of it');
  }),
  scenario('with no free hand it stays at the Dead-Drop and says why', (h) => {
    const me = emptyHands(h);
    order(h, 'drill');
    for (let i = 0; i < 3; i++) h.cheatGiveItem('garbage_bag');
    const drop = resolveCityPlacementVec3(h.sim.city, 'drop_chrome');
    h.cheatTeleport(drop.x, drop.z, drop.y);
    expect(h.observe().prompt?.includes('free a hand for the Drill parcel [G]'), `prompt: ${h.observe().prompt}`);
    h.press('interact');
    expect(!h.sim.career.order!.carrier && !live(h).length, 'the parcel should stay');
    h.press('drop');
    h.wait(1);
    collectParcel(h);
    expect(me.slots.every(Boolean), 'and it takes the hand you freed');
  }),
  scenario('at home it says the parcel is still out in the van', (h) => {
    emptyHands(h);
    order(h, 'printer_medium');
    collectParcel(h);
    loadParcel(h, mine(h, 'van'));
    expect(step(h)?.text === 'Drive it to your', `on the way: ${JSON.stringify(step(h))}`);
    goInside(h);
    expect(step(h)?.text === 'Bring it in from' && step(h)?.spot === 'your van', `at home: ${JSON.stringify(step(h))}`);
  }),
  scenario('it weighs as much as what is in it', (h) => {
    emptyHands(h);
    order(h, 'printer_medium');
    expect(computeCargoMassKg({ trunkSlots: [collectParcel(h).id] }, h.sim.items) === getItemWeightKg('printer_medium'), 'as heavy as the printer');
  }),
  scenario('from the wheel [E] gets you out at the Dead-Drop and takes nothing', (h) => {
    emptyHands(h);
    order(h, 'drill');
    const sedan = mine(h, 'sedan'), me = h.sim.getLocalAgent();
    me.vehicleId = sedan.id;
    sedan.driverId = me.id;
    const drop = resolveCityPlacementVec3(h.sim.city, 'drop_chrome');
    h.cheatTeleport(drop.x, drop.z, drop.y);
    expect(h.observe().prompt === 'Dead-Drop · [E] Get out to collect the Drill parcel', `prompt: ${h.observe().prompt}`);
    h.press('interact');
    expect(!me.vehicleId && !h.sim.career.order!.carrier, 'out of the car, parcel still there');
  }),
  scenario('a big order fills both arms, fits a van and not a sedan, and is unpacked from the wheel at home', (h) => {
    const me = emptyHands(h);
    order(h, 'printer_medium');
    const parcel = collectParcel(h);
    expect(parcel.category === 'bulk' && /Printer parcel$/.test(parcel.label), `${parcel.category} "${parcel.label}"`);
    expect(step(h)?.spot === 'pickup, van or truck', `next: ${JSON.stringify(step(h))}`);
    const sedan = mine(h, 'sedan');
    backUp(h, sedan);
    h.press('interact');
    h.press('interact');
    expect(parcel.holderId === me.id && !sedan.trunkSlots.length, 'it should not go in the sedan');
    sedan.pos = resolveCityPlacementVec3(h.sim.city, 'hideout_vehicle_return');
    const van = mine(h, 'van');
    loadParcel(h, van);
    expect(step(h)?.at === 'trunk' && step(h)?.car === 'van', `next: ${JSON.stringify(step(h))}`);
    me.vehicleId = sedan.id;
    sedan.driverId = me.id;
    h.cheatTeleport(sedan.pos.x, sedan.pos.z, sedan.pos.y);
    expect(!h.sim.interactOrder() && h.sim.career.order, 'another car has nothing to unpack');
    sedan.driverId = null;
    driveHome(h, van);
    const had = h.sim.career.placeableInventory.length;
    expect(h.observe().prompt?.startsWith('[E] Unpack'), `at home: ${h.observe().prompt}`);
    h.press('interact');
    expect(!h.sim.career.order && h.sim.career.placeableInventory.length === had + 1 && !van.trunkSlots.length && !live(h).length, `unpacked once: ${said(h)}`);
  }),
  scenario('a big order can also be carried in by hand', (h) => {
    emptyHands(h);
    giveParcel(h.sim, PRINTER, mine(h, 'truck').id);
    const truck = mine(h, 'truck');
    const { x, y, z } = truck.pos;
    h.cheatTeleport(x - Math.sin(truck.yaw) * 4, z - Math.cos(truck.yaw) * 4, y);
    backUp(h, truck);
    h.press('interact');
    h.press('interact');
    expect(live(h)[0].holderId === h.sim.getLocalAgent().id, `it should come out of the truck: ${said(h)}`);
    goInside(h);
    h.press('interact');
    expect(!h.sim.career.order && !live(h).length && h.sim.career.placeableInventory.some((i) => i.kind === 'printer_medium'), `unpacked: ${said(h)}`);
  }),
  scenario('a small order rides in a sedan trunk and is unpacked at home from the wheel', (h) => {
    const me = emptyHands(h);
    order(h, 'rod');
    collectParcel(h);
    const sedan = mine(h, 'sedan');
    loadParcel(h, sedan);
    driveHome(h, sedan);
    h.press('interact');
    expect(me.utilityBelt.rod && !h.sim.career.order && !sedan.trunkSlots.length, `the rod should be yours: ${said(h)}`);
  }),
  scenario('a new gun waits in the trunk until you have a hand for it', (h) => {
    const me = emptyHands(h);
    const sedan = mine(h, 'sedan');
    order(h, 'smg');
    collectParcel(h);
    loadParcel(h, sedan);
    for (let i = 0; i < 3; i++) h.cheatGiveItem('garbage_bag');
    driveHome(h, sedan);
    h.sim.interactOrder();
    expect(h.sim.career.order && live(h).length === 1 && said(h).includes('Free a hand to unpack'), `it should wait: ${said(h)}`);
    h.sim.items.find((i) => i.id === me.slots[0])!.consumed = true;
    me.slots[0] = null;
    h.sim.interactOrder();
    expect(!h.sim.career.order && h.sim.items.some((i) => i.kind === 'smg' && i.holderId === me.id), 'now it is in your hand');
  }),
  scenario('put down it lies there, marked on the map, and you can pick it up again', (h) => {
    const me = emptyHands(h);
    order(h, 'drill');
    const parcel = collectParcel(h);
    h.press('drop');
    h.wait(1.5);
    const { x, z } = parcel.pos;
    expect(!parcel.holderId && live(h).length === 1 && h.sim.career.order?.carrier, 'it should lie on the ground');
    expect(step(h)?.at === 'ground' && pin(h)?.label === 'YOUR PARCEL' && Math.hypot(pin(h)!.x - x, pin(h)!.z - z) < 1, `GPS: ${JSON.stringify(pin(h))}`);
    expect(ownMarkers(h.sim.city, h.sim.getSnapshot()).some((m) => m.label === 'YOUR PARCEL'), 'the map should show it');
    h.cheatTeleport(x, z, parcel.pos.y);
    expect(h.observe().prompt === '[E] Pick up Drill parcel', `prompt: ${h.observe().prompt}`);
    h.press('interact');
    expect(parcel.holderId === me.id && pin(h)?.label === 'DELIVERY · Hideout' && live(h).length === 1, 'back in hand, and home is next');
  }),
  scenario('a pin you set yourself stays while the parcel moves', (h) => {
    emptyHands(h);
    order(h, 'drill');
    collectParcel(h);
    const fence = resolveCityPlacementVec3(h.sim.city, 'fence');
    h.sim.setPinnedWaypoint({ label: 'Mine', x: fence.x, z: fence.z });
    h.press('drop');
    h.wait(1.5);
    expect(pin(h)?.label === 'Mine', `GPS: ${pin(h)?.label}`);
  }),
  scenario('in the harbor it goes back to the Dead-Drop for free', (h) => {
    emptyHands(h);
    const parcel = giveParcel(h.sim, ROD);
    const cash = money(h);
    const { city } = h.sim;
    const boat = city.spawns.find((s) => s.archetype === 'boat')!;
    expect(querySupportSurface(city, boat.x, boat.z, boat.baseY).isWater, 'a boat should be moored in the water');
    h.sim.getLocalAgent().slots = [null, null, null];
    Object.assign(parcel, { holderId: null, grounded: false, pos: { x: boat.x, y: boat.baseY + 1, z: boat.z } });
    h.wait(3);
    backAtDrop(h, cash, 'in the water');
  }),
  scenario('impounded, wrecked or gone, its vehicle gives it back to the Dead-Drop for free', (h) => {
    const { sim } = h;
    for (const [what, lose] of [
      ['impounded', (v: VehicleState) => { v.impounded = true; }],
      ['wrecked', (v: VehicleState) => { v.disabled = true; }],
      ['gone', (v: VehicleState) => { sim.vehicles = sim.vehicles.filter((x) => x !== v); }],
    ] as const) {
      emptyHands(h);
      const vanId = h.cheatGiveVehicle('van');
      const van = sim.vehicles.find((v) => v.id === vanId)!;
      giveParcel(sim, LOCKER, van.id);
      const cash = money(h);
      h.wait(0.2);
      expect(sim.career.order?.carrier === van.id, 'it starts aboard');
      lose(van);
      h.wait(0.2);
      backAtDrop(h, cash, what);
    }
    emptyHands(h);
    collectParcel(h);
    expect(live(h).length === 1, 'and it can be collected again');
  }),
  scenario('selling the car leaves it on the ground', (h) => {
    emptyHands(h);
    const sedan = mine(h, 'sedan');
    giveParcel(h.sim, ROD);
    loadParcel(h, sedan);
    h.sim['unloadOntoGround'](sedan);
    h.wait(1);
    expect(live(h).length === 1 && step(h)?.at === 'ground' && !sedan.trunkSlots.length, `next: ${JSON.stringify(step(h))}`);
  }),
  scenario('it hangs on the Key Rack with its truck, also when you take a freight job', (h) => {
    const { sim } = h, c = sim.career, me = emptyHands(h), home = homeOf(h);
    const truck = sim.vehicles.find((v) => v.id === 'spawn_freight_truck')!;
    truck.ownerId = me.id;
    c.placedHideoutItems.push({ id: 'rack', kind: 'key_rack', value: 0, hideoutId: home.id, x: home.x, y: home.baseY, z: home.z, yaw: 0 });
    giveParcel(sim, LOCKER, truck.id);
    truck.pos = resolveCityPlacementVec3(sim.city, 'hideout_vehicle_return');
    goInside(h);
    const cash = money(h);
    sim.rackAction(truck.id);
    h.wait(0.5);
    expect(c.storedRoadCars[truck.id]?.length === 1 && c.order?.carrier && step(h)?.at === 'rack', `on the rack: ${said(h)}`);
    sim.hideoutAcceptFreightJob(0);
    h.wait(0.2);
    expect(c.storedRoadCars[truck.id].length === 1, 'a freight job should not empty the truck');
    sim.vehicles.filter((v) => v !== truck).forEach((v) => { if (v.ownerId === me.id) v.pos = resolveCityPlacementVec3(sim.city, 'impound_lot'); });
    c.roadKey = null;
    sim.rackAction(truck.id);
    h.wait(0.2);
    expect(live(h).length === 1 && live(h)[0].inVehicleTrunkId === truck.id && c.order?.carrier === truck.id && money(h) === cash, `parked again with its load: ${said(h)}`);
  }),
  scenario('an arrest takes an illicit one from hand or trunk with the order, and no money comes back', (h) => {
    const { sim } = h;
    for (const inTrunk of [false, true]) {
      const me = emptyHands(h);
      sim.career.dirtyCash = 0;
      sim.career.cleanCash = 5000;
      giveParcel(sim, DRILL);
      const sedan = mine(h, 'sedan');
      sedan.impounded = false;
      if (inTrunk) {
        sedan.pos = resolveCityPlacementVec3(sim.city, 'hideout_vehicle_return');
        h.cheatTeleport(sedan.pos.x, sedan.pos.z, sedan.pos.y);
        loadParcel(h, sedan);
        me.vehicleId = sedan.id;
        sedan.driverId = me.id;
      }
      const cash = money(h);
      sim['triggerBusted'](me);
      leaveCell(h);
      expect(!sim.career.order && !live(h).length && !sedan.trunkSlots.length && !me.slots.some(Boolean), `the drill should be gone: ${said(h)}`);
      expect(said(h).includes('Lost: Drill parcel'), said(h));
      expect(money(h) <= cash && !me.utilityBelt.drill, 'nothing comes back');
      expect(pin(h)?.label.startsWith('IMPOUND ·') || pin(h)?.label === sedan.label, `GPS: ${pin(h)?.label}`);
    }
  }),
  scenario('an arrest leaves a legal one: in your hands, or at the Dead-Drop when its car is impounded', (h) => {
    const { sim } = h, me = emptyHands(h);
    const parcel = giveParcel(sim, ROD);
    sim['triggerBusted'](me);
    h.wait(0.2);
    expect(parcel.holderId === me.id && sim.career.order?.carrier === me.id, 'still in hand');
    leaveCell(h);
    const sedan = mine(h, 'sedan');
    h.cheatTeleport(sedan.pos.x, sedan.pos.z, sedan.pos.y);
    loadParcel(h, sedan);
    me.vehicleId = sedan.id;
    sedan.driverId = me.id;
    sim.career.dirtyCash = 0; // the police take it (#804)
    const cash = money(h);
    sim['triggerBusted'](me);
    h.wait(0.2);
    expect(sedan.impounded, 'the car should be impounded');
    leaveCell(h);
    backAtDrop(h, cash, 'impounded in an arrest');
  }),
  scenario('a police search finds an illicit one and lets a legal one go', (h) => {
    const { sim } = h, me = emptyHands(h);
    sim.career.dirtyCash = 0;
    const street = resolveCityPlacementVec3(sim.city, 'drop_chrome'); // no searches in the Outskirts
    for (const what of [ROD, DRILL]) {
      h.cheatTeleport(street.x, street.z, street.y);
      const parcel = giveParcel(sim, what);
      sim.policeStop = { carId: null, anchor: { ...me.pos }, pullOverSec: 4, progress: 0.9999, rate: 1 };
      sim['advanceStop'](me, 1);
      expect(Boolean(sim.career.order) === !what.illicit && parcel.consumed === what.illicit, `${what.product}: ${said(h)}`);
      sim.storeParcel.clear();
      emptyHands(h);
    }
  }),
  scenario('police don’t stop you for holding one, the way they do for loot', (h) => {
    const { sim } = h, me = emptyHands(h);
    const street = resolveCityPlacementVec3(sim.city, 'drop_chrome');
    sim.stopRoll = () => 1; // no random checks
    const cop = sim.agents.find((a) => a.isPolice && a.alive)!;
    const watched = () => {
      h.cheatTeleport(street.x, street.z, street.y);
      for (let i = 0; i < 20 && !sim.policeStop; i++) {
        const car = sim.vehicles.find((v) => v.id === cop.vehicleId);
        if (car) Object.assign(car, { pos: { x: street.x + 6, y: street.y, z: street.z }, yaw: -Math.PI / 2, speed: 0, vel: { x: 0, y: 0, z: 0 } });
        Object.assign(cop, { pos: { x: street.x + 6, y: street.y, z: street.z }, yaw: -Math.PI / 2 });
        h.wait(0.1);
      }
      return Boolean(sim.policeStop);
    };
    const parcel = giveParcel(sim, DRILL);
    me.activeSlot = me.slots.indexOf(parcel.id);
    expect(!watched(), 'a taped box is no reason to search you');
    sim.storeParcel.clear();
    h.cheatGiveItem('cyber_stash');
    me.activeSlot = me.slots.findIndex(Boolean);
    expect(watched(), 'loot is');
  }),
  scenario('a Hideout Raid takes an illicit one left on the floor, with its order', (h) => {
    const { sim } = h;
    emptyHands(h);
    goInside(h);
    const parcel = giveParcel(sim, DRILL);
    h.press('drop');
    h.wait(1.5);
    expect(!parcel.holderId && parcel.grounded, 'on the floor');
    sim['runHideoutRaid']();
    h.wait(0.2);
    expect(!sim.career.order && !live(h).length && said(h).includes('Seized: Drill parcel'), said(h));
  }),
  scenario('going down leaves your order with you', (h) => {
    const { sim } = h, me = emptyHands(h);
    const parcel = giveParcel(sim, DRILL);
    const gang = sim.agents.find((a) => a.gang)!;
    sim['gangKnockdown'](me, gang);
    h.wait(0.2);
    expect(parcel.holderId === me.id && sim.career.order?.carrier === me.id && live(h).length === 1, 'you paid for it and still have it');
  }),
  scenario('friends can’t take your order', (h) => {
    const { sim } = h, me = emptyHands(h);
    const parcel = giveParcel(sim, DRILL);
    me.activeSlot = me.slots.indexOf(parcel.id);
    const friend: AgentState = { ...me, id: 'friend', name: 'Friend', isLocal: false, slots: [null, null, null], pos: { ...me.pos } };
    sim.agents.push(friend);
    expect(!handOffActiveItem(me, friend, sim.items).ok && parcel.holderId === me.id, 'not by hand');
    const sedan = mine(h, 'sedan');
    loadParcel(h, sedan);
    expect(!unloadItemFromVehicleTrunk(friend, sedan, sim.items, parcel.id).ok, 'not out of a trunk');
    h.sim['unloadOntoGround'](sedan);
    h.wait(1);
    friend.pos = { ...parcel.pos };
    expect(!tryPickupNearestItem(friend, [parcel]) && !parcel.holderId, 'not off the ground');
    expect(tryPickupNearestItem({ ...me, pos: { ...parcel.pos } }, [parcel]), 'but you can');
  }),
  scenario('moving to an island turns a big one into a small one, where it is', (h) => {
    const { sim } = h, c = sim.career;
    emptyHands(h);
    const truck = mine(h, 'truck');
    giveParcel(sim, PRINTER, truck.id);
    c.activeHideoutId = 'cay_sheds_unit_1';
    h.wait(0.2);
    expect(live(h).length === 1 && live(h)[0].category === 'compact' && live(h)[0].inVehicleTrunkId === truck.id, 'one small parcel in the truck');
    expect(truck.trunkSlots.length === 1 && truck.trunkSlots[0] === live(h)[0].id && !c.order!.bulky, 'and the truck holds that one');
    h.cheatTeleport(truck.pos.x - Math.sin(truck.yaw) * 4, truck.pos.z - Math.cos(truck.yaw) * 4, truck.pos.y);
    backUp(h, truck);
    h.press('interact');
    h.press('interact');
    goInside(h);
    h.press('interact');
    expect(!c.order && c.placeableInventory.some((i) => i.kind === 'printer_medium'), `unpacked on the island: ${said(h)}`);
  }),
  scenario('it is no furniture, no loot and nothing to hide', (h) => {
    const { sim } = h, me = emptyHands(h);
    const parcel = giveParcel(sim, DRILL);
    me.activeSlot = me.slots.indexOf(parcel.id);
    const home = homeOf(h);
    me.insideBuildingId = home.id;
    me.pos = { x: home.x, y: home.baseY, z: home.z };
    expect(!sim.hideoutTogglePlacementMode() && !sim.hideableInHands(me), 'not placed, not hidden');
    h.press('drop');
    h.wait(1.5);
    expect(!sim.career.placedHideoutItems.some((p) => isParcel(p)), 'not saved as something you placed');
    expect(parcel.value === 0, 'worth nothing to anyone else');
  }),
  scenario('a leftover without its order disappears', (h) => {
    const me = emptyHands(h);
    const stray: ItemEntity = createItem('order_parcel', me.pos);
    h.sim.items.push(stray);
    giveItemToAgent(me, stray);
    h.wait(0.1);
    expect(stray.consumed && !me.slots.some(Boolean), 'it should be gone from your hand');
  }),
  {
    name: 'parcel (#672): a reload keeps one parcel, in your hand, in the trunk or where it lies',
    run: reloading((open) => {
      let h = open();
      emptyHands(h);
      giveParcel(h.sim, DRILL);
      h = open();
      expect(live(h).length === 1 && live(h)[0].holderId === h.sim.getLocalAgent().id && live(h)[0].label === 'Drill parcel', 'in hand');
      h.press('drop');
      h.wait(1.5);
      const lay = { ...live(h)[0].pos };
      h = open();
      h.wait(0.2);
      expect(live(h).length === 1 && Math.hypot(live(h)[0].pos.x - lay.x, live(h)[0].pos.z - lay.z) < 0.5 && step(h)?.at === 'ground', 'on the ground');
      h.sim.storeParcel.clear();
      const truck = h.sim.vehicles.find((v) => v.id === 'spawn_freight_truck')!;
      giveParcel(h.sim, PRINTER, truck.id);
      h = open();
      h.wait(0.2);
      expect(live(h).length === 1 && live(h)[0].category === 'bulk' && live(h)[0].inVehicleTrunkId === 'spawn_freight_truck' && h.sim.career.order?.carrier === 'spawn_freight_truck', 'in the truck');
    }),
  },
  {
    name: 'parcel (#672): after a long break a big one is back at the Dead-Drop and a small one is on you',
    run: reloading((open) => {
      let h = open();
      emptyHands(h);
      giveParcel(h.sim, PRINTER, 'spawn_freight_truck');
      const cash = money(h);
      h = open(3 * 60 * 60 * 1000);
      h.wait(0.2);
      backAtDrop(h, cash, 'a big one');
      h.sim.storeParcel.clear();
      emptyHands(h);
      giveParcel(h.sim, ROD);
      h = open(3 * 60 * 60 * 1000);
      h.wait(0.2);
      expect(live(h).length === 1 && live(h)[0].holderId === h.sim.getLocalAgent().id, 'a small one');
    }),
  },
  {
    name: 'parcel (#672): a save from before, with an order under way, gets its parcel',
    run: reloading((open) => {
      const before = (save: Record<string, any>) => {
        const gone = new Set(save.session.items.filter(isParcel).map((i: ItemEntity) => i.id));
        save.session.items = save.session.items.filter((i: ItemEntity) => !gone.has(i.id));
        save.session.me.slots = save.session.me.slots.map((id: string | null) => (id && gone.has(id) ? null : id));
        for (const car of save.session.cars) car.trunkSlots = car.trunkSlots.filter((id: string) => !gone.has(id));
      };
      let h = open();
      emptyHands(h);
      giveParcel(h.sim, DRILL);
      h = open(3000, before);
      h.wait(0.2);
      expect(live(h).length === 1 && live(h)[0].holderId === h.sim.getLocalAgent().id, 'a small one is in your hand');
      h.sim.storeParcel.clear();
      giveParcel(h.sim, PRINTER, 'spawn_freight_truck');
      h = open(3000, before);
      h.wait(0.2);
      expect(live(h).length === 1 && live(h)[0].inVehicleTrunkId === 'spawn_freight_truck', 'a big one is in the truck');
    }),
  },
];
