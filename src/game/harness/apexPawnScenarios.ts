import { resolveCityPlacementVec3 } from '../data/sites';
import { saveCareerToStorage } from '../modes/economy';
import { OPEN_GUARD_SEC, SETTLE_SEC } from '../sim/itemScreens';
import { getContainingInteriorBuilding } from '../sim/math';
import { validateCitySpatialInvariants } from '../sim/spatialValidator';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

const ID = 'front_pawn';
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const screen = (h: AgentHarness) => h.sim.getSnapshot().screen;
/** Outside the street door, in the middle of the +x wall */
const pavement = (shop: { x: number; z: number; width: number }) => ({ x: shop.x + shop.width / 2 + 3, z: shop.z });
const frontOf = (h: AgentHarness) => h.sim.city.frontBusinesses.find((f) => f.id === ID)!;

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'apex pawn (#661): walk in off the street, buy the shop at its till, then launder there',
    run: (h) => {
      const { city, career: c } = h.sim, front = frontOf(h);
      Object.assign(c, { ownedFrontIds: [], cleanCash: 0, bankCash: front.costClean, dirtyCash: 0, heat: 0 });
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.goto(front.buildingId, { timeoutSec: 240 }); // the autopilot knows a building's door, then the till is a straight walk
      const trip = h.goto(ID, { timeoutSec: 30 });
      const me = h.sim.getLocalAgent();
      expect(trip.status === 'arrived' && me.insideBuildingId === front.buildingId, `should walk in to the till: ${JSON.stringify(trip)}, inside ${me.insideBuildingId}`);
      Object.assign(c, { cleanCash: 0, bankCash: front.costClean, dirtyCash: 2000, heat: 0 });
      expect(h.observe().prompt?.includes('for sale'), `prompt: ${h.observe().prompt}`);

      h.press('interact');
      expect(screen(h)?.front?.def.id === ID && !screen(h)!.front!.owned, '[E] should open the till, for sale');
      h.wait(OPEN_GUARD_SEC);
      h.press('interact');
      const money = () => [c.bankCash, c.dirtyCash].join(' ');
      expect(c.ownedFrontIds.includes(ID) && money() === '0 2000', `bought from the Bank alone: ${c.ownedFrontIds} ${money()}`);
      h.wait(SETTLE_SEC + 0.1);
      h.press('interact');
      expect(money() === '0 0' && c.frontSafes[ID]?.dirty === 2000, `the same till should launder: ${JSON.stringify(c.frontSafes)}`);
      h.screen('close');
      expect(h.observe().prompt?.includes('launder'), `prompt once owned: ${h.observe().prompt}`);
    },
  },
  {
    name: 'apex pawn (#661): nothing to buy on the pavement or from the loan shark, and the way in stays clear',
    run: (h) => {
      const { city } = h.sim, front = frontOf(h), me = h.sim.getLocalAgent();
      const shop = city.buildings.find((b) => b.id === front.buildingId)!;
      expect(getContainingInteriorBuilding(city, { x: front.x, y: front.baseY, z: front.z })?.id === shop.id, 'the till should be indoors, so it has no ring');
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const till = () => h.sim.screens.stations(me).some((s) => s.ref === ID);
      const door = pavement(shop);
      for (const along of [-9, -4, 0, 4, 9]) {
        h.cheatTeleport(door.x, door.z + along);
        expect(!till(), `not from the pavement, ${along} m along`);
      }
      for (const side of [-1, 1]) {
        h.cheatTeleport(shop.x, shop.z + side * (shop.depth / 2 + 1));
        expect(!till(), 'not through a side wall');
      }
      const desk = resolveCityPlacementVec3(city, 'loan_shark');
      h.cheatTeleport(desk.x, desk.z);
      expect(!till(), 'the loan shark has a desk of their own');
    },
  },
  {
    name: 'apex pawn (#661): a save that already owns it keeps it, its safe and its waypoint',
    run: (h) => withSavedCareer(() => {
      const front = frontOf(h), c = h.sim.career;
      Object.assign(c, { ownedFrontIds: [ID], frontSafes: { [ID]: { dirty: 1500, loadSec: 0, paid: 0 } }, dirtyCash: 500, heat: 0 });
      // pinned back when the spot was out on the pavement
      c.pinnedWaypoint = { label: front.name, ...pavement(h.sim.city.buildings.find((b) => b.id === front.buildingId)!) };
      saveCareerToStorage(c);
      const again = new AgentHarness({ seed: 7 }), d = again.sim.career;
      expect(d.ownedFrontIds.includes(ID) && d.frontSafes[ID]?.dirty > 0, `front and safe after a reload: ${d.ownedFrontIds} ${JSON.stringify(d.frontSafes)}`);
      expect(d.pinnedWaypoint?.x === front.x && d.pinnedWaypoint.z === front.z, `the pin should move to the till: ${JSON.stringify(d.pinnedWaypoint)}`);
      again.cheatStation(ID);
      expect(screen(again)?.front?.owned && screen(again)?.main?.action === 'launder', 'the till should be ready to launder');
      again.dispose();
    }),
  },
  {
    name: 'apex pawn: a front is never a heist target, so the shakedown is at Canal Flowers',
    run: (h) => {
      const { city } = h.sim, front = frontOf(h), me = h.sim.getLocalAgent();
      const errors = (c: typeof city) => validateCitySpatialInvariants(c).issues.filter((i) => i.code === 'FRONT_IS_TARGET').map((i) => i.entityId).join();
      const florist = city.placements.heist_shop_extort.siteId;
      const bought = { ...city, frontBusinesses: [...city.frontBusinesses, { ...front, id: 'front_flowers', buildingId: florist }] };
      const refused = errors(bought);
      expect(refused === 'front_flowers', `the map check should refuse only a front in the shaken-down shop, got "${refused}"`);

      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const node = city.heistNodes.find((n) => n.id === 'heist_shop_extort')!;
      me.masked = true;
      const spot = pavement(city.buildings.find((b) => b.id === front.buildingId)!);
      h.cheatTeleport(spot.x, spot.z);
      h.press('interact');
      const robbing = () => h.sim.activeHeist?.nodeId;
      expect(!robbing(), 'nothing to shake down outside Apex Pawn');
      h.cheatTeleport(node.x, node.z + 9); // across the pavement, in the road
      const trip = h.goto(node.id, { timeoutSec: 120 });
      expect(trip.status === 'arrived', `should walk up to the florist: ${JSON.stringify(trip)}`);
      me.masked = true;
      const before = h.sim.career.dirtyCash;
      h.press('interact');
      expect(robbing() === node.id, `the shakedown should start: ${h.observe().prompt}`);
      h.wait(node.durationSec + 0.3);
      expect(h.sim.career.dirtyCash === before + node.rewardValue, `paid ${h.sim.career.dirtyCash - before}`);
    },
  },
];
