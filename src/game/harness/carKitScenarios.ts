import { validateClientMessage } from '../../../server/validators';
import { createItem } from '../sim/itemSystem';
import { HIDDEN_SPACE, toggleTuck, tuckedIn } from '../sim/hiddenSpace';
import { PoliceScanner, SCANNER, patrolsNear, type ScannerWorld } from '../sim/policeScanner';
import type { ItemKind, VehicleState } from '../data/types';
import { SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { withSavedCareer } from './saveFixture';

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** In the sedan, parked outside the Auto Bay with money in hand */
function atBay(cash = 20_000) {
  const h = new AgentHarness({ seed: 7 });
  const car = h.sim.getLocalVehicle()!;
  const bay = h.sim.city.frontBusinesses.find((f) => f.kind === 'auto_respray')!;
  h.cheatTeleport(bay.x, bay.z, bay.baseY);
  h.cheatCash(cash, 0);
  return { h, car };
}

function load(h: AgentHarness, car: VehicleState, kind: ItemKind) {
  const item = createItem(kind, car.pos);
  item.inVehicleTrunkId = car.id;
  h.sim.items.push(item);
  car.trunkSlots.push(item.id);
  return item;
}

const events = (h: AgentHarness) => h.observe().events.join(' | ');

/** Pulled over at the wheel and searched to the end */
function searched(h: AgentHarness, roll: number): void {
  const { sim } = h, me = sim.getLocalAgent();
  me.slots.fill(null);
  sim.career.dirtyCash = 0;
  sim.stopRoll = () => roll;
  sim.policeStop = { carId: me.vehicleId, anchor: null, pullOverSec: 4, progress: 0, rate: 1 };
  h.wait(6);
  expect(!sim.policeStop, 'the search should be over');
}

const quiet: ScannerWorld = { car: null, heat: 0, zones: [], bridgesShut: 0, helicopterUp: false, raidAt: null, me: { x: 0, y: 0, z: 0 }, patrols: [] };

export const carKitScenarios: { name: string; run: () => void }[] = [
  {
    name: 'car kit (#954): the Auto Bay fits a scanner and a hidden space to one car, for Clean Cash, once',
    run: () => {
      const { h, car } = atBay();
      const { career } = h.sim;
      h.sim.fitCarKit('scanner');
      expect(car.scanner && career.cleanCash === 20_000 - SCANNER.cost, `a scanner costs $${SCANNER.cost}: ${career.cleanCash}`);
      h.sim.fitCarKit('scanner');
      expect(career.cleanCash === 20_000 - SCANNER.cost, 'the second is refused');
      h.sim.fitCarKit('hiddenSpace');
      expect(car.hiddenSpace && career.cleanCash === 20_000 - SCANNER.cost - HIDDEN_SPACE.cost, 'and the hidden space');
      expect(h.sim.vehicles.every((v) => v === car || (!v.scanner && !v.hiddenSpace)), 'no other car gets them');
      const poor = atBay(SCANNER.cost - 1);
      poor.h.sim.fitCarKit('scanner');
      expect(!poor.car.scanner && poor.h.sim.career.cleanCash === SCANNER.cost - 1, 'not without the money');
    },
  },
  {
    name: 'car kit (#954): both stay with the car through a reload and the next day, and so does what is hidden',
    run: () => withSavedCareer(() => {
      let clock = Date.UTC(1986, 5, 1);
      const open = () => {
        const h = new AgentHarness({ seed: 7 });
        new SavedSession(h.sim, () => clock).start();
        return h;
      };
      let h = open();
      const id = h.sim.vehicles.find((v) => v.isPersonalOwned && v.archetype === 'sedan')!.id;
      const find = () => h.sim.vehicles.find((v) => v.id === id)!;
      Object.assign(find(), { scanner: true, hiddenSpace: true });
      toggleTuck(find(), load(h, find(), 'cyber_stash'));
      load(h, find(), 'cyber_stash');
      h.wait(0.2);
      for (const away of [3000, 26 * 3600_000]) {
        h.sim.session!.leave();
        h.dispose();
        clock += away;
        h = open();
        h.wait(0.2);
        expect(find().scanner && find().hiddenSpace, `after ${away / 1000} s the car kept its kit`);
        if (away === 3000) expect(find().trunkSlots.length === 2 && tuckedIn(find()).length === 1, `one of two things is still hidden: ${tuckedIn(find()).length} of ${find().trunkSlots.length}`);
      }
    }),
  },
  {
    name: 'car kit (#954): the hidden space holds two small items and adds no room to the trunk',
    run: () => {
      const { h, car } = atBay();
      const items = [1, 2, 3].map(() => load(h, car, 'cyber_stash'));
      expect(!toggleTuck(car, items[0]), 'not in a car without one');
      car.hiddenSpace = true;
      const bulk = { ...items[2], category: 'bulk' as const };
      expect(!toggleTuck(car, bulk), 'nothing big');
      expect(toggleTuck(car, items[0]) && toggleTuck(car, items[1]) && !toggleTuck(car, items[2]), 'two fit, not three');
      expect(car.trunkSlots.length === 3, 'hidden things keep their trunk slots');
      car.trunkSlots = car.trunkSlots.filter((id) => id !== items[0].id);
      expect(tuckedIn(car).length === 1, 'what leaves the trunk is not hidden any more');
      expect(toggleTuck(car, items[2]), 'and makes room');
      expect(toggleTuck(car, items[2]) && !tuckedIn(car).includes(items[2].id), 'and out it comes again');
    },
  },
  {
    name: 'car kit (#954): the trunk loads from pockets and Backpack, and gives back to the place you choose',
    run: () => {
      const { h, car } = atBay(), { sim } = h, me = sim.getLocalAgent();
      h.cheatStation('trunk');
      const trunk = sim.nearTrunkVehicle(me, car.id)!;
      expect(trunk === car, 'standing at the trunk');
      me.slots.fill(null);
      me.packed = [];
      me.backpack = true;
      car.hiddenSpace = true;
      const gun = createItem('sidearm', me.pos);
      gun.holderId = me.id;
      sim.items.push(gun);
      me.packed.push({ id: gun.id, space: 'backpack', cell: 3, rotated: false });
      const total = () => Number(me.slots.includes(gun.id)) + me.packed!.filter((p) => p.id === gun.id).length + car.trunkSlots.filter((id) => id === gun.id).length;

      expect(sim.transferTrunkItem(car.id, 'load', gun.id) && car.trunkSlots.includes(gun.id), 'loaded straight from the Backpack');
      expect(total() === 1 && gun.holderId === null, `in one place: ${total()}`);
      expect(sim.tuckTrunkItem(car.id, gun.id) && tuckedIn(car).length === 1, 'hidden');
      const crate = createItem('cyber_stash', me.pos);
      crate.holderId = me.id;
      sim.items.push(crate);
      me.packed.push({ id: crate.id, space: 'pockets', cell: 0, rotated: false });
      expect(!sim.transferTrunkItem(car.id, 'unload', gun.id, { space: 'pockets', cell: 0, rotated: false }), 'not on top of something else');
      expect(total() === 1 && car.trunkSlots.includes(gun.id) && tuckedIn(car).length === 1, 'and it stays hidden where it was');
      expect(sim.transferTrunkItem(car.id, 'unload', gun.id, { space: 'backpack', cell: 0, rotated: false }), 'taken out into the Backpack');
      expect(total() === 1 && gun.holderId === me.id && me.packed.some((p) => p.id === gun.id && p.space === 'backpack' && p.cell === 0), 'at the place asked for');
      expect(sim.transferTrunkItem(car.id, 'load', gun.id) && !tuckedIn(car).length, 'loaded again, it lies in the open');

      me.slots = [1, 2, 3].map(() => {
        const it = createItem('cyber_stash', me.pos);
        it.holderId = me.id;
        sim.items.push(it);
        return it.id;
      });
      expect(sim.transferTrunkItem(car.id, 'unload', gun.id) && me.packed.some((p) => p.id === gun.id), 'with full hands it goes in a pocket');
      expect(!sim.transferTrunkItem(car.id, 'load', 'nothing'), 'nothing to load');
    },
  },
  {
    name: 'car kit (#954): a Police Stop can miss the hidden space, can find it, and finds it all if anything lies in the open',
    run: () => {
      for (const [name, roll, open] of [['missed', 0.9, false], ['found', 0.1, false], ['in the open', 0.9, true]] as const) {
        const { h, car } = atBay();
        car.hiddenSpace = true;
        const item = load(h, car, 'cyber_stash');
        toggleTuck(car, item);
        if (open) load(h, car, 'cyber_stash');
        searched(h, roll);
        const lost = Boolean(item.consumed);
        expect(lost === (name !== 'missed'), `${name}: the hidden goods were ${lost ? 'taken' : 'left'}`);
        expect(name !== 'missed' || (events(h).includes('missed the hidden space') && car.trunkSlots.length === 1 && !h.sim.career.exposure), `${name}: ${events(h)}`);
        expect(name === 'missed' || h.sim.bust?.car?.includes('found the hidden space'), `${name}: ${JSON.stringify(h.sim.bust)}`);
      }
      // the same goods with no hidden space are always found
      const { h, car } = atBay();
      const item = load(h, car, 'cyber_stash');
      searched(h, 0.9);
      expect(item.consumed, 'a plain trunk hides nothing');
    },
  },
  {
    name: 'car kit (#954): an arrest finds what is hidden, whatever the luck',
    run: () => {
      const { h, car } = atBay();
      car.hiddenSpace = true;
      const item = load(h, car, 'cyber_stash');
      toggleTuck(car, item);
      h.sim.stopRoll = () => 1;
      h.sim['triggerBusted'](h.sim.getLocalAgent());
      expect(item.consumed, 'a hidden space is no free protection');
    },
  },
  {
    name: 'car kit (#954): the scanner shows police in reach, cars and officers on foot, and only from a car that has one',
    run: () => {
      const { h, car } = atBay();
      const { sim } = h, cop = sim.agents.find((a) => a.isPolice)!;
      const cruiser = sim.vehicles.find((v) => v.archetype === 'police')!;
      const place = (d: number) => patrolsNear({ x: 0, y: 0, z: 0 }, [{ ...cruiser, driverId: cop.id, pos: { x: d, y: 0, z: 0 } }], [], [{ ...cop, alive: true, vehicleId: cruiser.id }]);
      expect(place(SCANNER.range - 1).length === 1 && place(SCANNER.range - 1)[0].car && !place(SCANNER.range + 1).length, 'a cruiser in reach, and not one further off');
      expect(!patrolsNear(cruiser.pos, [{ ...cruiser, driverId: null }], [], []).length, 'an empty cruiser is no patrol');
      Object.assign(cop, { vehicleId: null, isBot: false, pos: { ...car.pos, x: car.pos.x + 20 } });
      expect(!sim.scannerOn && !sim.scannedPatrols.length, 'nothing without a scanner');
      car.scanner = true;
      expect(sim.scannedPatrols.some((p) => !p.car && p.x === cop.pos.x), 'the officer on foot is on it');
      h.press('enter_exit');
      expect(!sim.scannerOn && !sim.scannedPatrols.length, 'and it stays behind in the car');
    },
  },
  {
    name: 'car kit (#954): dispatch calls follow what the police do, one at a time, and the quiet ones wait',
    run: () => {
      const { car, h } = atBay();
      const { city } = h.sim;
      const radio = new PoliceScanner();
      let world: ScannerWorld = { ...quiet, car: { ...car, scanner: true }, me: car.pos };
      const calls: string[] = [];
      let last = 0;
      const run = (sec: number, change: Partial<ScannerWorld> = {}) => {
        world = { ...world, ...change };
        for (let t = 0; t < sec; t += 0.1) {
          radio.step(world, 0.1);
          const line = radio.line(city);
          if (line && line.n !== last) calls.push(line.call);
          last = line?.n ?? last;
        }
        return calls.splice(0).join();
      };
      expect(run(40) === '', 'no police about, no calls');
      const patrols = [{ x: car.pos.x + 30, z: car.pos.z, yaw: 0, car: true, siren: false }];
      expect(run(SCANNER.routineSec * 2, { patrols }) === 'patrol,patrol', 'a patrol reports in now and then');
      const zone = { pos: { ...car.pos } };
      expect(run(20, { zones: [zone] }) === 'search', 'a search zone');
      expect(run(30, { heat: 3, bridgesShut: 2, helicopterUp: true }) === 'seen,roadblock,air', 'a chase: sightings, roadblocks, the helicopter');
      expect(run(8, { heat: 0, bridgesShut: 0, helicopterUp: false, zones: [] }) === 'lost', 'and the all clear');
      expect(run(8, { raidAt: { x: car.pos.x, z: car.pos.z } }) === 'raid', 'a raid on a front');
      run(2, { car: null, zones: [] });
      run(5, { zones: [zone] });
      expect(run(4, { car: { ...car, scanner: true } }) !== 'search', 'old news does not come in when you get in');
      const wrecked = new PoliceScanner();
      wrecked.step({ ...world, car: { ...car, scanner: true, disabled: true } }, 0.1);
      expect(!wrecked.news, 'a wreck has no power for it');
    },
  },
  {
    name: 'car kit (#954): a passenger hears the same calls and sees the patrols, and the server drops bad ones',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const car = a.sim.getLocalVehicle()!;
      const me = b.sim.getLocalAgent(), own = b.sim.getLocalVehicle();
      if (own) own.driverId = null;
      Object.assign(me, { vehicleId: null, insideBuildingId: null, pos: { ...car.pos, x: car.pos.x + 1.8 } });
      for (const v of b.sim.vehicles) if (!v.driverId) v.pos = { ...v.pos, x: v.pos.x + 60 };
      room.tick(0.3);
      b.press('interact');
      room.tick(0.3);
      expect(b.sim.rideAlong.ride && !b.sim.scannerOn, 'aboard a car with no scanner');
      car.scanner = true;
      room.tick(0.5);
      expect(b.sim.scannerOn && !b.sim.getSnapshot().scannerLine, 'b can hear it, and nothing has come in');
      a.sim.perception.zones.push({ pos: { ...car.pos }, radius: 40, level: 1, quiet: 0 });
      room.tick(0.6);
      const [mine, theirs] = [a, b].map((h) => h.sim.getSnapshot().scannerLine);
      expect(mine && theirs && mine.text === theirs.text && mine.call === 'search', `both hear it: ${mine?.text} / ${theirs?.text}`);
      b.press('enter_exit');
      room.tick(0.5);
      expect(!b.sim.scannerOn && !b.sim.getSnapshot().scannerLine, 'and not once out of the car');

      const state = room.sent.filter(({ from, msg }) => from === 'a' && msg.type === 'state').at(-1)!.msg.payload as Record<string, unknown> & { car: Record<string, unknown> };
      const through = (scanner: unknown) => {
        const res = validateClientMessage({ type: 'state', payload: { ...state, car: { ...state.car, scanner } } });
        expect(res.ok, 'the packet is still taken');
        return (res as unknown as { msg: { payload: { car: { scanner?: unknown } } } }).msg.payload.car.scanner;
      };
      const good = { n: 3, call: 'air', x: 10, z: -4 }; // synthetic fixture
      expect(JSON.stringify(through(good)) === JSON.stringify(good), 'a good call passes');
      for (const bad of [{ ...good, n: -1 }, { ...good, n: 1.5 }, { ...good, call: 'free money' }, { ...good, x: Number.NaN }, { ...good, z: 1e6 }, 'x', null]) expect(through(bad) === undefined, `let through ${JSON.stringify(bad)}`);
    }),
  },
];
