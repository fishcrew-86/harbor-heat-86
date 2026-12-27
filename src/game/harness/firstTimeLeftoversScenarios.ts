import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { MEDALLION_PRICE } from '../sim/taxi';
import type { AgentHarness } from './agentHarness';

/** The last gaps a first-time player walked into (#648) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const onFoot = (h: AgentHarness) => {
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  h.wait(0.2);
  return h.sim.getLocalAgent();
};
const prompt = (h: AgentHarness) => h.sim.getSnapshot().contextPrompt ?? '';
const events = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text);

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'first-time leftovers (#648): a cab stand says how to become a cabbie, and [E] in your car there starts a fare',
    run: (h) => {
      const { sim } = h, c = sim.career, car = sim.getLocalVehicle()!;
      const stands = sim.city.freightNodes.filter((n) => n.kind === 'taxi_stand');
      expect(stands.length === 4 && stands.every((n) => sim.city.wayfindingSigns!.some((s) => s.label === 'TAXI' && Math.hypot(s.pos.x - n.x, s.pos.z - n.z) < n.radius)), 'every stand needs its sign');
      const stand = stands.find((n) => n.id === 'taxi_credit')!;
      const park = () => { car.pos = { x: stand.x, y: stand.baseY, z: stand.z }; car.vel = { x: 0, y: 0, z: 0 }; car.speed = 0; h.wait(0.1); };
      park();
      expect(prompt(h).includes('Jobly') && prompt(h).includes(`$${MEDALLION_PRICE}`), `without a license: ${prompt(h)}`);
      h.press('interact');
      expect(!sim.taxi && !sim.getLocalAgent().vehicleId, 'without a license [E] still gets you out');
      sim.taxiAction('buy');
      h.cheatTeleport(stand.x + 3.5, stand.z + 3.5, stand.baseY);
      const me = onFoot(h);
      car.pos.x += 30;
      expect(prompt(h).startsWith('Cab stand · Drive up'), `on foot: ${prompt(h)}`);
      me.vehicleId = car.id;
      car.driverId = me.id;
      park();
      expect(prompt(h) === '[E] Pick up a cab fare', `in the car: ${prompt(h)}`);
      h.press('interact');
      expect(sim.taxi && c.activeFreightJob?.kind === 'taxi' && me.vehicleId === car.id, 'the fare starts and you stay in the car');
      expect(!prompt(h).includes('cab fare'), 'nothing more to start');
    },
  },
  {
    name: 'first-time leftovers (#648): both bait shops sell the rod and buy the catch, once each, and not from a masked robber',
    run: (h) => {
      const { sim } = h, c = sim.career, me = onFoot(h);
      h.cheatCash(1000, 0);
      for (const id of ['docks_bait', 'marsh_bait']) {
        me.utilityBelt.rod = false;
        c.cleanCash = 1000;
        c.bankCash = 0;
        const { till, customer } = sim.city.sites.find((s) => s.id === id)!.nodes;
        const d = Math.hypot(customer.x - till.x, customer.z - till.z);
        h.cheatTeleport(till.x + ((customer.x - till.x) / d) * 1.8, till.z + ((customer.z - till.z) / d) * 1.8, till.baseY);
        h.wait(0.2);
        expect(me.insideBuildingId === id && prompt(h) === '[E] Buy a Harbor Rod · $600 Clean', `${id}: ${prompt(h)}`);
        h.press('interact');
        expect(me.utilityBelt.rod && c.cleanCash === 400, `${id}: the rod is yours for $600: ${c.cleanCash}`);
        h.press('interact');
        expect(c.cleanCash === 400 && !prompt(h).includes('Harbor Rod'), 'one rod is enough');
        c.catches.push({ fish: 'mullet', lb: 2 }, { fish: 'bass', lb: 9 });
        expect(prompt(h) === '[E] Sell 2 fish · $270 Clean', `${id}: ${prompt(h)}`);
        h.press('interact');
        expect((c.cleanCash as number) === 670 && !c.catches.length, 'paid once');
        me.utilityBelt.rod = false;
        me.masked = true;
        expect(!prompt(h).includes('Harbor Rod'), `no shopping in a mask: ${prompt(h)}`);
        me.masked = false;
        c.cleanCash = 100;
        h.press('interact');
        expect(!me.utilityBelt.rod && c.cleanCash === 100 && events(h)[0].startsWith('Not enough Clean Cash'), 'no credit');
      }
    },
  },
  {
    name: 'first-time leftovers (#648): [E] on the Fleet Screen hires a van, one per press, and driving yourself is the other button',
    run: (h) => {
      const { sim } = h, c = sim.career, home = sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      onFoot(h);
      const at = getHideoutPlacementSlots(home).find((s) => s.id === 'floor_3')!;
      c.placedHideoutItems.push({ id: 't_fleet', kind: 'fleet_screen', value: 0, hideoutId: home.id, x: at.x, y: at.y, z: at.z, yaw: 0 });
      c.realEstateTier = 2; // room for three vans
      h.cheatCash(20000, 0);
      h.cheatStation('fleet_screen');
      h.press('interact');
      h.press('interact');
      expect(c.aiFleetCount === 1 && c.cleanCash === 16500, `a double press hires one van: ${c.aiFleetCount}, $${c.cleanCash}`);
      expect(!c.activeFreightJob && sim.screens.open, 'no job for you, and the screen stays open to pick a route');
      h.wait(1);
      h.press('interact');
      expect((c.aiFleetCount as number) === 2, 'a later press hires the next one');
      h.wait(1);
      h.press('interact');
      expect((c.aiFleetCount as number) === 3 && (c.cleanCash as number) === 3500, `three vans: ${c.aiFleetCount}`);
      expect(sim.screens.view()?.main?.blocked?.startsWith('No room for more'), 'full');
      h.screen('job');
      expect(c.activeFreightJob, 'the other button gives you a load to drive');
    },
  },
];
