import { LITTER_BAG } from '../data/litterConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import { GARBAGE_TRUCK_CAPACITY, garbageDumpPayout } from '../sim/garbageHustle';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

/** Litter bags are paid at City Hall's Community Service counter, truck loads at the Recycling Plant, and never the other way round (#648) */

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const at = (h: AgentHarness, placement: string) => {
  const { x, y, z } = resolveCityPlacementVec3(h.sim.city, placement);
  h.cheatTeleport(x, z, y);
  h.wait(0.2);
};
const onFoot = (h: AgentHarness) => {
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  h.wait(0.2);
  return h.sim.getLocalAgent();
};
const prompt = (h: AgentHarness) => h.sim.getSnapshot().contextPrompt ?? '';
const said = (h: AgentHarness) => h.sim.sandbox.eventLog[0]?.text ?? '';
/** A bag in your hand with this much in it */
function hold(h: AgentHarness, trashCount: number) {
  const me = h.sim.getLocalAgent(), id = h.cheatGiveItem('garbage_bag');
  me.activeSlot = me.slots.indexOf(id);
  const bag = h.sim.items.find((i) => i.id === id)!;
  bag.trashCount = trashCount;
  return bag;
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'community service (#648): the counter is a short walk from City Hall\'s front door, and only its own side of the lobby pays',
    run: (h) => {
      onFoot(h);
      at(h, 'city_hall_front');
      const r = h.goto('city_hall', { timeoutSec: 20 });
      expect(r.status === 'arrived' && h.sim.getLocalAgent().insideBuildingId === 'bldg_city_hall', `walking in: ${r.status}`);
      expect(prompt(h) === '[E] Take Community Service Bag · $600 Clean when full (10 pieces)', prompt(h));
      const counter = h.sim.city.props.find((p) => p.id === 'ch_service_counter')!, me = h.sim.getLocalAgent();
      expect(counter.solid && Math.abs(counter.z - me.pos.z) < 3, 'a real counter in front of you');
      at(h, 'city_hall_clerk');
      expect(!prompt(h).includes('Community Service Bag'), `the City Clerk has none: ${prompt(h)}`);
    },
  },
  {
    name: 'community service (#648): a full bag pays $600 once, a part-filled one stays yours with what is in it',
    run: (h) => {
      const me = onFoot(h), c = h.sim.career;
      at(h, 'community_service');
      const bag = hold(h, LITTER_BAG - 1), cash = c.cleanCash;
      c.heat = 2;
      expect(prompt(h).startsWith('Bag 9/10 · Only full bags are paid'), prompt(h));
      h.press('interact');
      expect(c.cleanCash === cash && c.heat === 2 && me.slots.includes(bag.id) && bag.trashCount === 9, 'nothing is paid, nothing is taken');
      expect(said(h).includes('pick up 1 more piece.'), said(h));
      bag.trashCount = LITTER_BAG;
      me.activeSlot = me.slots.indexOf(null);
      expect(prompt(h) === '[E] Hand in your full bag · $600 Clean & -1 Heat', `also from another hand: ${prompt(h)}`);
      h.press('interact');
      expect(c.cleanCash === cash + 600 && (c.heat as number) === 1 && !me.slots.includes(bag.id), `paid $${c.cleanCash - cash}`);
      h.press('interact');
      expect(c.cleanCash === cash + 600, 'the next press only hands out an empty bag');
    },
  },
  {
    name: 'community service (#648): a bag from an older save keeps its five pieces and has room for five more',
    run: (h) => {
      onFoot(h);
      at(h, 'community_service');
      hold(h, 5);
      expect(prompt(h).startsWith('Bag 5/10 · Only full bags are paid'), prompt(h));
    },
  },
  {
    name: 'recycling plant (#648): it takes truck loads and no bags, City Hall takes bags and no truck loads',
    run: (h) => {
      const { sim } = h, c = sim.career, me = onFoot(h);
      at(h, 'recycling_plant_bay');
      const bag = hold(h, LITTER_BAG);
      let cash = c.cleanCash;
      expect(prompt(h) === 'Garbage trucks only · City Hall pays $600 Clean for a full litter bag', prompt(h));
      h.press('interact');
      expect(c.cleanCash === cash && me.slots.includes(bag.id) && !bag.consumed, 'the plant took a bag');

      c.cleanCash = 15000;
      const truck = sim.buyGarbageTruck().vehicle!;
      truck.garbageLoad = 0;
      const beside = () => { h.cheatTeleport(truck.pos.x + 3, truck.pos.z, truck.pos.y); h.wait(0.1); };
      const from = { ...truck.pos };
      truck.pos = { ...from, z: from.z - 12 }; // off the plant's yard
      bag.trashCount = 1;
      me.activeSlot = me.slots.indexOf(bag.id);
      beside();
      expect(!prompt(h).includes('Toss bag'), `one piece is no load for the truck: ${prompt(h)}`);

      me.slots[me.slots.indexOf(bag.id)] = null;
      bag.consumed = true;
      truck.garbageLoad = GARBAGE_TRUCK_CAPACITY;
      me.vehicleId = truck.id;
      truck.driverId = me.id;
      const front = resolveCityPlacementVec3(sim.city, 'city_hall_front');
      truck.pos = { ...front };
      truck.speed = 0;
      cash = c.cleanCash;
      expect(!prompt(h).includes('Dump'), `at City Hall: ${prompt(h)}`);
      h.press('interact');
      expect(c.cleanCash === cash && truck.garbageLoad === GARBAGE_TRUCK_CAPACITY, 'City Hall took a truck load');
      me.vehicleId = truck.id;
      truck.driverId = me.id;
      const bay = resolveCityPlacementVec3(sim.city, 'recycling_plant_bay');
      truck.pos = { ...bay };
      truck.vel = { x: 0, y: 0, z: 0 };
      expect(prompt(h).startsWith('[E] Dump Garbage Load 8/8 (+$1,840'), prompt(h));
      h.press('interact');
      expect(c.cleanCash === cash + garbageDumpPayout(GARBAGE_TRUCK_CAPACITY).total && !truck.garbageLoad, 'the plant pays for the load');
    },
  },
  {
    name: 'community service (#648): a friend can fill a bag for you, and whoever hands it in is paid, once',
    run: coop('server', (room, earned) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(1);
      for (const [h, dx] of [[a, 0], [b, 1.5]] as const) {
        const me = h.sim.getLocalAgent(), car = h.sim.getLocalVehicle();
        if (car) car.driverId = null;
        me.vehicleId = null;
        const { x, y, z } = resolveCityPlacementVec3(h.sim.city, 'city_hall_front');
        h.cheatTeleport(x + dx, z, y);
      }
      const bag = hold(b, LITTER_BAG);
      room.tick(0.5);
      b.press('drop');
      room.tick(1);
      const lying = a.sim.items.find((i) => i.kind === 'garbage_bag' && !i.consumed);
      expect(lying?.trashCount === LITTER_BAG, `a should see the full bag: ${lying?.trashCount}`);
      a.cheatTeleport(lying.pos.x, lying.pos.z, a.sim.getLocalAgent().pos.y);
      a.press('interact');
      room.tick(1);
      at(a, 'community_service');
      at(b, 'community_service');
      expect(prompt(a).startsWith('[E] Hand in your full bag'), prompt(a));
      expect(prompt(b).startsWith('[E] Take Community Service Bag'), prompt(b));
      a.press('interact');
      room.tick(0.5);
      earned(a, 600);
      earned(b, 0);
      expect(!b.sim.items.some((i) => i.id === bag.id && !i.consumed), 'the bag is gone for b too');
    }) as () => void,
  },
];
