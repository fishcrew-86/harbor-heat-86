import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { allCollectableLitter } from '../sim/garbageHustle';
import { litterBagHint, nearestLitter } from '../sim/litter';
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
        c.cleanCash = 1000;
        const clerk = sim.stickUps.people().filter((q) => Math.hypot(q.pos.x - till.x, q.pos.z - till.z) < 5).sort((p, q) => p.id - q.id)[0];
        sim.stickUps.hitPerson(clerk.id, 100);
        h.press('interact');
        expect(!me.utilityBelt.rod && !prompt(h).includes('Harbor Rod'), `nobody left to sell it: ${prompt(h)}`);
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
  {
    name: 'first-time leftovers (#648): a hangar says where smuggling runs come from, on foot and in the parked plane',
    run: (h) => {
      const { sim } = h, me = onFoot(h);
      const hangar = sim.city.buildings.find((b) => b.interior?.role === 'hangar' && sim.city.sites.some((s) => s.id === b.id && s.nodes.office))!;
      const nodes = sim.city.sites.find((s) => s.id === hangar.id)!.nodes;
      h.cheatTeleport(nodes.hangar_door.x - 1.5, nodes.hangar_door.z, 0);
      h.wait(0.2);
      expect(prompt(h).startsWith('Smuggling flights'), `inside the door: ${prompt(h)}`);
      h.cheatTeleport(nodes.office.x, nodes.office.z, 0);
      h.wait(0.2);
      expect(prompt(h).startsWith('[E] Take a smuggling run'), `at the office: ${prompt(h)}`);
      const plane = sim.vehicles.find((v) => v.archetype === 'plane' && Math.hypot(v.pos.x - hangar.x, v.pos.z - hangar.z) < 10)!;
      me.vehicleId = plane.id;
      plane.driverId = me.id;
      h.wait(0.1);
      expect(prompt(h).endsWith('back corner first'), `in the plane: ${prompt(h)}`);
      me.vehicleId = plane.driverId = null;
      h.cheatTeleport(nodes.office.x, nodes.office.z, 0);
      h.press('interact');
      expect(sim.career.activeSmuggleRun, 'the office hands out the run');
      h.cheatTeleport(nodes.hangar_door.x - 1.5, nodes.hangar_door.z, 0);
      expect(!prompt(h).includes('Smuggling flights'), `with a run on, no more hint: ${prompt(h)}`);
      sim.career.activeSmuggleRun = null;
      const bare = sim.city.buildings.find((b) => b.interior?.role === 'hangar' && !sim.city.sites.some((s) => s.id === b.id && s.nodes.office))!;
      h.cheatTeleport(bare.x, bare.z - bare.depth / 2 + 2, 0);
      h.wait(0.2);
      expect(prompt(h).endsWith('a County Airstrip hangar office'), `a hangar without an office: ${prompt(h)}`);
    },
  },
  {
    name: 'first-time leftovers (#648): the litter bag says what it pays and where the nearest litter is',
    run: (h) => {
      const { sim } = h, me = onFoot(h);
      const desk = sim.city.freightNodes.find((n) => n.kind === 'recycling')!;
      h.cheatTeleport(desk.x, desk.z, desk.baseY);
      expect(prompt(h).startsWith('[E] Take Community Service Bag · $600'), `before you take it: ${prompt(h)}`);
      h.press('interact');
      expect(events(h)[0].endsWith('bring it to City Hall or the Recycling Plant.'), events(h)[0]);
      const litter = allCollectableLitter(sim.city);
      const one = litter.find((p) => litter.every((q) => q === p || Math.hypot(q.x - p.x, q.z - p.z) > 45))!;
      expect(nearestLitter(sim.city, { x: one.x + 20, y: 0, z: one.z }, new Set()) === '20 m west', 'west is towards smaller x');
      expect(nearestLitter(sim.city, { x: one.x, y: 0, z: one.z + 20 }, new Set()) === '20 m north', 'north is towards smaller z');
      expect(nearestLitter(sim.city, one as never, new Set(litter.map((p) => p.id))) === null, 'none left');
      const bag = sim.items.find((i) => i.id === me.slots[me.activeSlot])!;
      expect(litterBagHint(sim.city, bag, me.pos, new Set())?.startsWith('Nearest litter ·'), 'with room left');
      bag.trashCount = 5;
      expect(litterBagHint(sim.city, bag, me.pos, new Set()) === 'Bag full · City Hall or the Recycling Plant pays $3,000 Clean', 'when full');
      for (const node of sim.city.freightNodes.filter((n) => n.kind === 'recycling')) {
        h.cheatTeleport(node.x, node.z, node.baseY);
        const before = sim.career.cleanCash;
        const id = h.cheatGiveItem('garbage_bag');
        me.activeSlot = me.slots.indexOf(id);
        sim.items.find((i) => i.id === id)!.trashCount = 2;
        h.press('interact');
        expect(sim.career.cleanCash === before + 1200, `${node.name} takes the bag`);
      }
    },
  },
];
