import { validateClientMessage } from '../../../server/validators';
import { finishesOf, lookOfCar, MAX_FINISH, PAINTS, paintPrice, withPaint } from '../data/carPaint';
import { saveCareerToStorage } from '../modes/economy';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { withSavedCareer } from './saveFixture';

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** In the sedan outside the Auto Bay, with its screen open */
function atBay(cash = 20_000) {
  const h = new AgentHarness({ seed: 7 }), { sim } = h;
  const car = sim.getLocalVehicle()!;
  const bay = sim.city.frontBusinesses.find((f) => f.kind === 'auto_respray')!;
  h.cheatTeleport(bay.x, bay.z, bay.baseY);
  h.cheatCash(cash, 0);
  sim.screens.openStation({ id: 'auto_bay', ref: bay.id, name: bay.name, d: 0, aim: 1, home: false });
  return { h, sim, car };
}
const PINK = PAINTS.findIndex((p) => p.name === 'Hot Pink'), BLACK = PAINTS.findIndex((p) => p.name === 'Midnight Black');

export const carPaintScenarios: { name: string; run: () => void }[] = [
  {
    name: 'car paint (#949): body and stripe are tried on, paid once in Clean Cash, and kept',
    run: () => {
      const { h, sim, car } = atBay(), stock = { color: car.color, accentColor: car.accentColor };
      sim.screens.act('paint', '');
      expect(sim.screens.open?.id === 'car_paint', 'the shop opens the paint screen');
      sim.screens.act('color', String(PINK));
      sim.screens.act('finish', '3');
      sim.screens.act('part', 'stripe');
      sim.screens.act('color', String(BLACK));
      expect(car.color === stock.color && lookOfCar(car).color === PAINTS[PINK].hex, 'tried on, not yet its own');
      const price = sim.screens.view()!.paint!.price;
      expect(price === 1200 + 150, `a pearl body and a gloss stripe: ${price}`);
      sim.career.dirtyCash = 50_000;
      h.wait(0.6); // past the guard against a double press
      sim.screens.act('pay', '');
      expect(sim.career.cleanCash === 20_000 - price && sim.career.dirtyCash === 50_000, 'paid once, in Clean Cash');
      expect(car.color === PAINTS[PINK].hex && car.accentColor === PAINTS[BLACK].hex && finishesOf(car.finish).body === 3 && !car.tryOn, 'and now it is the car\'s own');
      sim.screens.act('pay', '');
      expect(sim.career.cleanCash === 20_000 - price, 'a second press buys nothing');
    },
  },
  {
    name: 'car paint (#949): leaving, or not having the money, puts the old paint back',
    run: () => {
      const { h, sim, car } = atBay(100), was = JSON.stringify(lookOfCar(car));
      sim.screens.act('paint', '');
      sim.screens.act('color', String(PINK));
      h.wait(0.6);
      sim.screens.act('pay', '');
      expect(sim.career.cleanCash === 100 && car.tryOn, 'too little Clean Cash buys nothing');
      h.wait(0.5);
      expect(!Object.values(sim.career.vehicleCondition).some((c) => c.paint), 'a colour being tried on is never saved');
      sim.screens.close();
      expect(!car.tryOn && JSON.stringify(lookOfCar(car)) === was, 'closing takes it off');
      sim.screens.openPaint();
      sim.screens.act('color', String(PINK));
      h.cheatTeleport(0, 0);
      sim.getLocalAgent().alive = false;
      sim.screens.step(sim.getLocalAgent());
      expect(!car.tryOn && !sim.screens.open, 'so does anything else that ends the visit');
    },
  },
  {
    name: 'car paint (#949): a hurt car, a hot one and one that is not yours are refused',
    run: () => {
      const { sim, car } = atBay();
      const refused = (why: string) => {
        sim.screens.openPaint();
        expect(sim.screens.open?.id !== 'car_paint', why);
      };
      car.health -= 10;
      refused('repair it first');
      car.health = car.maxHealth;
      sim.career.heat = 5;
      refused('not with the police about');
      sim.career.heat = 0;
      car.ownerId = 'someone';
      expect(!sim.takesPaint(car), 'not somebody else\'s');
      car.ownerId = sim.getLocalAgent().id;
      sim.screens.openPaint();
      expect(sim.screens.open?.id as string === 'car_paint', 'your own, whole and cool, is fine');
    },
  },
  {
    name: 'car paint (#949): only what changes costs money',
    run: () => {
      const from = { color: 1, accentColor: 2, finish: 0 };
      expect(paintPrice(from, from) === 0, 'nothing for nothing');
      expect(paintPrice(from, withPaint(from, 'stripe', { finish: 2 })) === 350, 'a metallic stripe alone');
      expect(!finishesOf(withPaint(from, 'body', { color: 9 }).finish).striped && finishesOf(withPaint(from, 'stripe', { color: 9 }).finish).striped, 'painting the body adds no stripe');
      expect(paintPrice(from, withPaint(withPaint(from, 'body', { color: 9 }), 'body', { color: 1 })) === 0, 'back to the start is free');
    },
  },
  {
    name: 'car paint (#949): survives a reload, older saves keep their colours, and broken paint does no harm',
    run: () => withSavedCareer(() => {
      let { h, sim, car } = atBay();
      const { id, color: stock } = car;
      sim.screens.openPaint();
      sim.screens.act('color', String(PINK));
      sim.screens.act('finish', '1');
      h.wait(0.6);
      sim.screens.act('pay', '');
      const reload = (change?: (paints: { paint?: unknown }[]) => void) => {
        change?.(Object.values(sim.career.vehicleCondition));
        saveCareerToStorage(sim.career);
        h.dispose();
        h = new AgentHarness({ seed: 7 });
        sim = h.sim;
        h.wait(0.2);
        return sim.vehicles.find((v) => v.id === id)!;
      };
      for (let i = 0; i < 2; i++) {
        car = reload();
        expect(car.color === PAINTS[PINK].hex && finishesOf(car.finish).body === 1, `the paint is back after reload ${i + 1}`);
      }
      car = reload((all) => { for (const c of all) if (c.paint) c.paint = { color: 'red', accentColor: -4, finish: 99 }; });
      expect(Number.isInteger(car.color) && car.color >= 0 && car.accentColor >= 0 && (car.finish ?? 0) <= MAX_FINISH, `broken paint was loaded: ${JSON.stringify(lookOfCar(car))}`);
      car = reload((all) => { for (const c of all) delete c.paint; });
      expect(car.color === stock && !car.finish, 'an older save looks as it did');
    }),
  },
  {
    name: 'car paint (#949): a friend sees the paint, tried on or bought, driven or parked, and the server drops bad ones',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const car = a.sim.getLocalVehicle()!, seen = () => [...b.sim.roomSync.peers.values()][0];
      car.tryOn = { color: PAINTS[PINK].hex, accentColor: car.accentColor, finish: 12 };
      room.tick(0.5);
      expect(seen().car?.color === PAINTS[PINK].hex && seen().car?.finish === 12, `what is being tried on: ${JSON.stringify(seen().car)}`);
      delete car.tryOn;
      Object.assign(car, { color: PAINTS[BLACK].hex, finish: 4 });
      room.tick(0.5);
      expect(seen().car?.color === PAINTS[BLACK].hex && seen().car?.finish === 4, 'then what was paid for');
      const state = room.sent.filter(({ from, msg }) => from === 'a' && msg.type === 'state').at(-1)!.msg.payload as Record<string, unknown> & { car: Record<string, unknown> };
      for (const finish of [-1, 32, 1.5, 'pearl', null]) {
        const res = validateClientMessage({ type: 'state', payload: { ...state, car: { ...state.car, finish } } });
        expect(res.ok && (res as unknown as { msg: { payload: { car: { finish?: number } } } }).msg.payload.car.finish === undefined, `let through ${finish}`);
      }
      a.press('enter_exit');
      for (const v of b.sim.vehicles) if (!v.driverId) v.pos = { ...v.pos, x: v.pos.x + 60 };
      room.tick(1);
      const parked = b.sim.friendCars.cars[0];
      expect(parked?.color === PAINTS[BLACK].hex && parked.finish === 4, `and parked: ${parked?.color} ${parked?.finish}`);
    }),
  },
];
