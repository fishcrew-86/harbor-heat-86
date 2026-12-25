import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { journal } from '../render/burnerPhone';
import type { AgentHarness } from './agentHarness';

/** Jobs from start to payout: the next step is always clear, and what the game says is true. Run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const entry = (h: AgentHarness, title: string) => journal(h.sim.getSnapshot(), h.sim.city).find((e) => e.title === title);
const said = (h: AgentHarness, words: string) => h.sim.sandbox.eventLog.filter((e) => e.text.includes(words)).length;

/** On foot, with the bank vault's duffel in your hands */
function crackVault(h: AgentHarness): void {
  const { sim } = h, node = sim.city.heistNodes.find((n) => n.id === 'heist_bank_vault')!;
  if (sim.getLocalVehicle()) h.press('enter_exit');
  h.cheatGiveTool('drill');
  h.cheatTeleport(node.x, node.z, node.baseY);
  sim.getLocalAgent().masked = true;
  h.press('interact');
  h.wait(node.durationSec + 0.3);
}

/** On foot behind one of your vehicles on an open street, with its doors open */
function behind(h: AgentHarness, archetype: 'sedan' | 'van'): string {
  const { sim } = h, id = h.cheatGiveVehicle(archetype), car = sim.vehicles.find((v) => v.id === id)!;
  const street = sim.city.freightNodes.find((n) => n.kind === 'taxi_stand')!;
  Object.assign(car, { pos: { x: street.x, y: street.baseY, z: street.z }, yaw: 0, trunkOpen: true });
  h.cheatTeleport(street.x, street.z - VEHICLE_ARCHETYPES[archetype].length / 2 - 0.8, street.baseY, 0);
  return id;
}

/** Something bought earlier and already standing in your Hideout */
function placeAtHome(h: AgentHarness, kind: 'shoebox'): void {
  const { career: c } = h.sim, desk = c.placedHideoutItems.find((p) => p.kind === 'laptop')!;
  c.placedHideoutItems.push({ ...desk, id: `test_${kind}`, kind, y: 0, z: desk.z - 4 });
}

export const jobPayoutScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'job payout: with a Tech Crate on you the game says who buys it, until it is sold',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.wait(0.1);
      expect(!entry(h, 'Loot') && !said(h, 'The Fence buys'), 'nothing to sell yet');
      const cash = h.sim.career.dirtyCash;
      h.cheatGiveItem('cyber_stash');
      h.wait(0.5);
      expect(said(h, 'The Fence buys') === 1, 'you should be told once who buys it');
      const loot = entry(h, 'Loot');
      expect(loot && loot.detail.includes('$9,500'), `the Journal should keep it: ${loot?.detail}`);
      const { x, z } = loot.point!;
      h.cheatStation('fence');
      const { pos } = h.sim.getLocalAgent();
      expect(Math.hypot(pos.x - x, pos.z - z) < 3, 'the pin should lead to the Fence');
      h.press('interact');
      expect(h.sim.career.dirtyCash === cash + 9500 && !entry(h, 'Loot'), 'and the entry goes once it is sold');
    },
  },
  {
    name: 'job payout: the vault duffel is sent home from your hands and from your van, and pays there',
    run: (h) => {
      crackVault(h);
      const { sim } = h;
      expect(said(h, 'pickup, van or truck') && said(h, 'inside your Hideout'), `should say how and where to: ${sim.sandbox.eventLog.slice(0, 5).map((e) => e.text).join(' | ')}`);
      expect(entry(h, 'Loot')?.detail.includes('$26,000'), 'the Journal should have it while you carry it');
      const vanId = behind(h, 'van');
      h.press('interact');
      expect(sim.items.some((i) => i.kind === 'vault_duffel' && i.inVehicleTrunkId === vanId), 'the van should take it');
      expect(entry(h, 'Loot')?.point, 'and still when it lies in your van');
      h.press('interact');
      const cash = sim.career.dirtyCash, { x, z } = entry(h, 'Loot')!.point!;
      h.cheatTeleport(x, z);
      h.goto('hideout', { timeoutSec: 15 });
      expect(sim.career.dirtyCash === cash + 26000 && !entry(h, 'Loot'), `the pin should be where it pays: +${sim.career.dirtyCash - cash}`);
    },
  },
  {
    name: 'job payout: with till cash and no Cash Stash yet you are told to get one, and then to use it',
    run: (h) => {
      const { sim } = h;
      if (sim.getLocalVehicle()) h.press('enter_exit');
      sim['takeTillCash'](900);
      expect(said(h, 'Till emptied') && said(h, 'order a Shoebox'), `a new Hideout has no Cash Stash: ${sim.sandbox.eventLog[0].text}`);
      expect(entry(h, 'Dirty Cash')?.detail.includes('order a Shoebox'), `nor should the Journal send you to one: ${entry(h, 'Dirty Cash')?.detail}`);
      placeAtHome(h, 'shoebox');
      expect(!entry(h, 'Dirty Cash')?.detail.includes('order'), 'with one at home, that is where it goes');
      const mine = () => sim.career.dirtyCash + sim.career.hideoutDirtyCash;
      const before = mine();
      h.cheatStation('cash_stash');
      h.press('interact');
      expect(mine() === before + 900 && !entry(h, 'Dirty Cash'), `the cash should be counted once: +${mine() - before}`);
    },
  },
  {
    name: 'job payout: behind a car that cannot take your load, the prompt says why instead of offering to load it',
    run: (h) => {
      const { sim } = h;
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const carId = behind(h, 'sedan'), car = sim.vehicles.find((v) => v.id === carId)!;
      h.cheatGiveItem('vault_duffel');
      const me = sim.getLocalAgent();
      me.activeSlot = me.slots.indexOf(sim.items.find((i) => i.kind === 'vault_duffel' && i.holderId === me.id)!.id);
      h.wait(0.1);
      const prompt = h.observe().prompt ?? '';
      expect(!prompt.includes('[E]') && prompt.includes("won't fit"), `a sedan can't take a duffel: ${prompt}`);
      h.press('interact');
      expect(car.trunkSlots.length === 0 && said(h, "won't fit"), '[E] should say the same');
      h.press('enter_exit');
      expect(!sim.getLocalVehicle() && said(h, 'Find a pickup, van, truck or plane'), 'and getting in should name what can carry it');
      const vanId = behind(h, 'van'), van = sim.vehicles.find((v) => v.id === vanId)!;
      sim.vehicles.splice(sim.vehicles.indexOf(car), 1);
      h.wait(0.1);
      expect(h.observe().prompt?.startsWith('[E] Load'), `a van takes it: ${h.observe().prompt}`);
      const room = VEHICLE_ARCHETYPES.van.trunkCapacity;
      van.trunkSlots = Array.from({ length: room }, (_, i) => `full_${i}`);
      h.wait(0.1);
      expect(h.observe().prompt?.includes('trunk is full'), `a full van should say so: ${h.observe().prompt}`);
    },
  },
  {
    name: 'job payout: getting into a parked burner says what the chop shop pays and pins it, but never over another pin',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent();
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const car = sim.vehicles.find((v) => v.isStolen && !v.driverId)!;
      const chop = sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      const getIn = () => {
        h.cheatTeleport(car.pos.x + 2, car.pos.z, car.pos.y);
        h.press('enter_exit');
        expect(me.vehicleId === car.id, `should be in the burner: ${h.observe().prompt}`);
      };
      const mine = { label: 'Somewhere else', x: car.pos.x, z: car.pos.z };
      sim.career.pinnedWaypoint = mine;
      getIn();
      expect(sim.career.pinnedWaypoint === mine, 'your own pin stays');
      h.press('enter_exit');
      sim.career.pinnedWaypoint = null;
      getIn();
      const pin = sim.career.pinnedWaypoint as { x: number; z: number } | null;
      expect(pin?.x === chop.x && pin.z === chop.z, 'the chop shop should be pinned');
      expect(said(h, 'The chop shop in the Outskirts pays $'), `and named: ${sim.sandbox.eventLog[0].text}`);
    },
  },
];
