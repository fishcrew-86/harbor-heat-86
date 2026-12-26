import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import type { AgentHarness } from './agentHarness';

/** The driver of a wrecked car is told what happened and where it can be fixed. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const prompt = (h: AgentHarness): string => String(h.observe().prompt ?? '');

/** Drive the car you sit in into the bank's wall with hardly any armor left */
function crashIntoTheBank(h: AgentHarness) {
  const car = h.sim.getLocalVehicle()!;
  const bank = h.sim.city.buildings.find((b) => b.id === 'bldg_clearing_bank')!;
  h.cheatTeleport(bank.x + bank.width / 2 + 30, bank.z, bank.baseY, -Math.PI / 2);
  car.health = 2;
  h.hold({ throttle: 1 }, 6);
  expect(car.disabled, `the crash should wreck the car (health ${car.health}, at ${car.pos.x.toFixed(0)}, ${car.pos.z.toFixed(0)})`);
  return car;
}

export const wreckedCarScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'wrecked car: the driver is told it is dead, and the Key Rack then brings it home at the price it said',
    run: (h) => {
      const { sim } = h, c = sim.career;
      expect(!prompt(h).includes('Wrecked'), 'a sound car should not say it is wrecked');
      const car = crashIntoTheBank(h);
      expect(prompt(h).includes('Wrecked') && prompt(h).includes('Get a Key Rack on your Laptop'), `no Key Rack yet: say where to get one, not "${prompt(h)}"`);
      const home = sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      const spot = getHideoutPlacementSlots(home).find((s) => !c.placedHideoutItems.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 1.65))!;
      c.placedHideoutItems.push({ id: 't_rack', kind: 'key_rack', value: 0, hideoutId: home.id, x: spot.x, y: spot.y, z: spot.z, yaw: 0 });
      const fee = Number(/\$([\d,]+)/.exec(prompt(h))?.[1].replace(',', ''));
      expect(prompt(h).includes("your Hideout's Key Rack") && fee > 0, `with a Key Rack at home: "${prompt(h)}"`);
      h.press('interact');
      expect(!sim.getLocalAgent().vehicleId, '[E] should let you out');
      h.cheatCash(5000, 0);
      const before = c.cleanCash + c.bankCash;
      h.cheatStation('key_rack');
      h.screen('key', car.id);
      expect(!car.disabled && !sim.vehicles.includes(car), `the Key Rack should take the car: ${h.observe().events}`);
      expect(before - c.cleanCash - c.bankCash === fee, `it should cost the $${fee} the prompt said, not $${before - c.cleanCash - c.bankCash}`);
    },
  },
  {
    name: 'wrecked car: one the Key Rack does not take only says to get out',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      h.press('enter_exit');
      const id = h.cheatGiveVehicle('sedan');
      const car = h.sim.vehicles.find((v) => v.id === id)!;
      h.cheatTeleport(car.pos.x + 1.5, car.pos.z, car.pos.y);
      h.press('enter_exit');
      expect(me.vehicleId === id, `should be in the other car: ${h.observe().events}`);
      crashIntoTheBank(h);
      expect(prompt(h) === 'Wrecked · [E] Get out', `no tow for it, so none is offered: "${prompt(h)}"`);
    },
  },
];
