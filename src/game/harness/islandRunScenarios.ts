import type { ItemEntity } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { saveCareerToStorage } from '../modes/economy';
import { createEmptyPlayerInput } from '../sim/botAI';
import { querySupportSurface } from '../sim/math';
import type { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** What goes wrong on a run out to the islands. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const HANGAR = 'private_hangar_2';
const office = (h: AgentHarness) => h.sim.city.sites.find(({ id }) => id === HANGAR)!.nodes.office;
const crates = (h: AgentHarness) => h.sim.items.filter((it) => it.kind === 'smuggle_crate' && !it.consumed);

function atOffice(h: AgentHarness): void {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const { x, z, baseY } = office(h);
  h.cheatTeleport(x, z, baseY);
  h.wait(0.2);
  h.press('interact');
}

/** Fly over a spot with a crate in the hold, kick it out with [G], and set the plane down once it has landed */
function dropOver(h: AgentHarness, crate: ItemEntity, x: number, z: number): void {
  const { sim } = h;
  const me = sim.getLocalAgent();
  const plane = sim.vehicles.find((v) => v.id === `spawn_${HANGAR}_plane`)!;
  crate.inVehicleTrunkId = plane.id;
  plane.trunkSlots = [crate.id];
  me.vehicleId = plane.id;
  plane.driverId = me.id;
  plane.pos = { x, y: 40, z };
  plane.speed = 30;
  plane.power = 0.5;
  plane.pitch = plane.roll = 0;
  plane.grounded = false;
  h.press('drop');
  expect(!plane.trunkSlots.length, 'the crate should leave the hold');
  // straight down, so the test picks the spot and not the drift
  crate.pos = { ...crate.pos, x, z };
  crate.vel = { x: 0, y: -1, z: 0 };
  for (let i = 0; i < 60 * 20 && !crate.grounded; i++) sim.step(createEmptyPlayerInput(), 1 / 60);
  h.wait(0.1);
}

export const islandRunScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'island run: running off the end of the strip costs one crash, not the whole plane',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const plane = sim.vehicles.find((v) => v.id === `spawn_${HANGAR}_plane`)!;
      const strips = sim.city.landingStrips!.filter(({ id }) => id !== 'public_airstrip');
      expect(strips.length === 3, 'should find the three island strips');
      for (const strip of strips) for (const yaw of [0, Math.PI]) {
        me.vehicleId = plane.id;
        plane.driverId = me.id;
        plane.disabled = false;
        plane.health = plane.maxHealth;
        plane.pos = { x: strip.x, y: 0, z: strip.z };
        plane.yaw = yaw;
        plane.pitch = plane.roll = 0;
        // landed too far along, and still rolling
        plane.speed = 24;
        plane.power = 0.2;
        plane.grounded = true;
                for (let i = 0; i < 60 * 20 && plane.health === plane.maxHealth; i++) sim.step({ ...createEmptyPlayerInput(), throttle: 0 }, 1 / 60);
        const where = `${strip.name} heading ${yaw ? 'north' : 'south'}`;
        const after = plane.health;
        expect(after < plane.maxHealth && !plane.disabled, `${where}: should have run off the end once`);
        // a player takes a moment to let go of [W], then brakes
        h.hold({ throttle: 1 }, 1.2);
        h.hold({ throttle: -1, handbrake: true }, 3);
        expect(plane.health === after, `${where}: crashed again straight after being put back: ${plane.health}`);
      }
    },
  },
  {
    name: 'island run: a crate dropped on an island roof slides down to where you can pick it up',
    run: (h) => {
      const { sim } = h;
      atOffice(h);
      const [crate] = crates(h);
      const roofs = sim.city.buildings.filter((b) => /^(lighthouse_station|cay_sheds|rocky_bunkers)_unit_/.test(b.id));
      expect(roofs.length === 9, `should find the island sheds, got ${roofs.length}`);
      for (const roof of roofs) {
        dropOver(h, crate, roof.x, roof.z);
        expect(crate.pos.y < 2, `${roof.id}: the crate is still up on the roof at ${crate.pos.y.toFixed(1)} m`);
        expect(sim.sandbox.eventLog.some((e) => e.text.includes('slid off a roof')), `${roof.id}: should say it slid off`);
        const { x, y, z } = crate.pos;
        const plane = sim.getLocalVehicle()!;
        plane.driverId = null;
        const me = sim.getLocalAgent();
        me.vehicleId = null;
        h.cheatTeleport(x, z, querySupportSurface(sim.city, x, z, y).y);
        h.wait(0.1);
        h.press('interact');
        expect(crate.holderId === me.id, `${roof.id}: should be able to pick it up: ${h.observe().prompt}`);
        me.slots = [null, null, null];
        crate.holderId = null;
      }
    },
  },
  {
    name: 'island run: with every crate lost, the run sends you back to a hangar office for new ones',
    run: (h) => withSavedCareer(() => {
      const { sim } = h;
      sim.career.cleanCash = Math.max(sim.career.cleanCash, 10_000);
      const pin = () => sim.career.pinnedWaypoint!;
      const pinnedToOffice = () => sim.city.sites.some(({ nodes }) => nodes.office && Math.hypot(nodes.office.x - pin().x, nodes.office.z - pin().z) < 1);
      atOffice(h);
      h.wait(0.1);
      expect(!sim.getSnapshot().smuggleCratesGone && !pinnedToOffice(), 'with crates in the hangar the run points to the drop');
      const drop = sim.city.sites.find(({ id }) => id === sim.career.activeSmuggleRun!.dropSiteId)!.nodes.drop;
      const [one, two] = crates(h);
      dropOver(h, one, drop.x + 100, drop.z);
      expect(one.consumed && !sim.getSnapshot().smuggleCratesGone, 'one lost at sea: the other can still be flown');
      dropOver(h, two, drop.x + 100, drop.z);
      expect(two.consumed && sim.getSnapshot().smuggleCratesGone, 'both lost: the run should know it has none left');
      expect(pinnedToOffice(), `the pin should point to a hangar office, not ${pin().label}`);
      expect(sim.sandbox.eventLog.some((e) => e.text.startsWith('No crates left')), 'and it should say so');
      sim.getLocalVehicle()!.driverId = null;
      sim.getLocalAgent().vehicleId = null;
      atOffice(h);
      h.wait(0.1);
      expect(crates(h).length === 2 && !sim.getSnapshot().smuggleCratesGone && !pinnedToOffice(), 'new crates: back to the drop');
      // a reload keeps the run but not its crates
      sim.resetWorld();
      h.wait(0.1);
      expect(sim.getSnapshot().smuggleCratesGone && pinnedToOffice(), `after a reload it should send you for new crates, not to ${pin().label}`);
      // a pin of your own is never moved
      atOffice(h);
      sim.setPinnedWaypoint({ label: 'MY PIN', x: drop.x, z: drop.z });
      saveCareerToStorage(sim.career);
      sim.resetWorld();
      h.wait(0.1);
      expect(pin().label === 'MY PIN', 'your own pin should stay');
    }),
  },
  {
    name: "island run: a speedboat's hold opens from every dock it ties up at",
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      h.press('enter_exit');
      const boats = sim.vehicles.filter((v) => VEHICLE_ARCHETYPES[v.archetype].water);
      expect(boats.length === 4, `should find four boats, got ${boats.length}`);
      for (const boat of boats) {
        // the deck closest to the stern
        const stern = VEHICLE_ARCHETYPES.boat.length / 2 + 0.55;
        const at = { x: boat.pos.x - Math.sin(boat.yaw) * stern, z: boat.pos.z - Math.cos(boat.yaw) * stern };
        const decks = sim.city.decks.filter((d) => d.topY > sim.city.waterY && d.topY < 1).map((d) => ({
          y: d.topY,
          x: Math.max(d.x - d.width / 2 + 0.2, Math.min(d.x + d.width / 2 - 0.2, at.x)),
          z: Math.max(d.z - d.depth / 2 + 0.2, Math.min(d.z + d.depth / 2 - 0.2, at.z)),
        }));
        const [deck] = decks.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
        me.slots = [null, null, null];
        h.cheatTeleport(deck.x, deck.z, deck.y);
        h.wait(0.2);
        expect(h.observe().prompt?.includes(`Open ${boat.label} Trunk`), `${boat.label}: the dock should offer its hold: ${h.observe().prompt}`);
        h.cheatGiveItem('cyber_stash');
        me.activeSlot = 0;
        if (!boat.trunkOpen) h.press('interact');
        h.press('interact');
        expect(boat.trunkSlots.length === 1 && !me.slots[0], `${boat.label}: the crate should go in`);
        h.press('interact');
        expect(!boat.trunkSlots.length && me.slots[0], `${boat.label}: and come back out`);
      }
    },
  },
  {
    name: 'island run: something dropped at sea floats on the water, and you can pull it aboard your boat',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      const boat = sim.vehicles.find((v) => VEHICLE_ARCHETYPES[v.archetype].water)!;
      h.press('enter_exit');
      boat.driverId = me.id;
      me.vehicleId = boat.id;
      // far out, where no shore is in reach
      boat.pos = { x: sim.city.worldHalfX - 60, y: sim.city.waterY, z: 0 };
      h.wait(0.1);
      me.slots = [null, null, null];
      h.cheatGiveItem('cyber_stash');
      me.activeSlot = 0;
      const item = sim.items.find((it) => it.id === me.slots[0])!;
      h.press('drop');
      h.wait(3);
      expect(!item.holderId && item.grounded, 'it should be in the water');
      expect(Math.abs(item.pos.y - sim.city.waterY) < 0.3, `it should float on the water, not ${(item.pos.y - sim.city.waterY).toFixed(1)} m above it`);
      const dx = item.pos.x - boat.pos.x;
      const dz = item.pos.z - boat.pos.z;
      const side = Math.abs(dx * Math.cos(boat.yaw) - dz * Math.sin(boat.yaw));
      expect(side > VEHICLE_ARCHETYPES.boat.width / 2 + 0.3, `it should land clear of the hull, not ${side.toFixed(1)} m from its middle`);
      expect(h.observe().prompt?.includes(`Pull ${item.label} aboard`), `should offer it: ${h.observe().prompt}`);
      h.press('interact');
      expect(item.holderId === me.id && me.slots[me.activeSlot] === item.id && me.vehicleId === boat.id, 'and [E] takes it back');
    },
  },
  {
    name: 'island run: at the edge of the map a boat and a plane are told so, once',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      h.press('enter_exit');
      const boat = sim.vehicles.find((v) => VEHICLE_ARCHETYPES[v.archetype].water)!;
      const plane = sim.vehicles.find((v) => v.id === `spawn_${HANGAR}_plane`)!;
      for (const v of [boat, plane]) {
        sim.sandbox.eventLog = [];
        const old = sim.getLocalVehicle();
        if (old) old.driverId = null;
        me.vehicleId = v.id;
        v.driverId = me.id;
        const flying = v === plane;
        v.pos = { x: sim.city.worldHalfX - 40, y: flying ? 60 : sim.city.waterY, z: 0 };
        v.yaw = Math.PI / 2;
        v.grounded = !flying;
        v.speed = flying ? 40 : 0;
        v.power = flying ? 0.6 : 0;
        h.hold({ throttle: 1 }, 9);
        const said = sim.sandbox.eventLog.filter((e) => e.text.startsWith('Edge of the map')).length;
        expect(said === 1, `${v.label}: should say it once, said it ${said} times`);
        h.wait(10);
      }
    },
  },
];
