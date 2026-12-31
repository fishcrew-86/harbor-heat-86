import { readFileSync } from 'node:fs';
import { CONTROL_GROUPS, QUICK_CARD } from '../data/controls';
import { resolveCityPlacementVec3 } from '../data/sites';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { formatMinimalPrompt } from '../render/hudMinimal';
import { getHideoutStorageWorldPos } from '../data/hideoutCatalog';
import { lootEntries, paidAtHideout } from '../sim/lootAdvice';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { getDistrictAt } from '../sim/math';
import { Perception } from '../sim/perception';
import { CRASH_DAMAGE } from '../sim/planePhysics';
import type { AgentState } from '../data/types';
import type { AgentHarness } from './agentHarness';
import { runCommand } from './commands';

/** Words that sent a first-time player the wrong way (#648) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const onFoot = (h: AgentHarness) => {
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  h.wait(0.2);
  return h.sim.getLocalAgent();
};
const events = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text);

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'first-time QA (#648): without a rod the fishing spot only says where to get one',
    run: (h) => {
      const me = onFoot(h);
      me.activeSlot = me.slots.indexOf(null);
      const spot = h.sim.fishing.spots[0];
      h.cheatTeleport(spot.x, spot.z, spot.y);
      const prompt = h.observe().prompt ?? '';
      expect(prompt.includes('free rod outside a bait shop') && prompt.includes('Harbor Rod'), `the spot should name both rods: ${prompt}`);
      const shown = formatMinimalPrompt(prompt, false);
      expect(!/Reel|Cancel/.test(shown), `no line is out, so nothing to reel in: ${shown}`);
    },
  },
  {
    name: 'first-time QA (#648): every message sends you to the impound window you can really use',
    run: (h) => {
      const me = onFoot(h);
      const car = h.sim.vehicles.find((v) => v.ownerId === me.id && v.archetype === 'sedan')!;
      car.impounded = true;
      const where = 'impound window, left of the precinct doors';
      const back = VEHICLE_ARCHETYPES[car.archetype].length / 2 + 0.8;
      h.cheatTeleport(car.pos.x - Math.sin(car.yaw) * back, car.pos.z - Math.cos(car.yaw) * back, car.pos.y, car.yaw);
      expect(h.observe().prompt?.includes(where), `at the trunk: ${h.observe().prompt}`);
      const at = resolveCityPlacementVec3(h.sim.city, 'impound_counter');
      h.cheatTeleport(at.x, at.z, at.y);
      expect(h.observe().prompt?.startsWith('[E] Impound window'), `at the window: ${h.observe().prompt}`);
    },
  },
  {
    name: 'first-time QA (#648): on foot at a dead-drop, a bulky order can be collected beside a parked van, and not from its seat',
    run: (h) => {
      const me = onFoot(h);
      h.sim.career.order = { product: 'printer_small', label: 'Small Printer', price: 1500, dirty: true, bulky: true, illicit: true, drop: 'drop_chrome', remaining: 0, carrier: null } as never;
      const drop = resolveCityPlacementVec3(h.sim.city, 'drop_chrome');
      h.cheatGiveVehicle('van');
      const van = h.sim.vehicles.find((v) => v.archetype === 'van' && v.ownerId === me.id)!;
      if (me.vehicleId) h.press('enter_exit');
      h.cheatTeleport(drop.x, drop.z, drop.y);
      van.pos = { x: drop.x + 3.5, y: drop.y, z: drop.z };
      const prompt = h.observe().prompt;
      expect(prompt?.startsWith('[E] Collect Small Printer parcel'), `beside a parked van: ${prompt}`);
      van.driverId = me.id;
      me.vehicleId = van.id;
      expect(!h.observe().prompt?.startsWith('[E] Collect'), `from the seat it takes stepping out first: ${h.observe().prompt}`);
    },
  },
  {
    name: 'first-time QA (#648): loot the Fence refuses says it is paid at your Hideout, with the way there in the Journal',
    run: (h) => {
      const me = onFoot(h);
      for (const kind of ['vault_duffel', 'jewelry_bag'] as const) {
        expect(paidAtHideout(kind), `${kind} is paid at the Hideout`);
        const item = createItem(kind, { ...me.pos });
        h.sim.items.push(item);
        expect(giveItemToAgent(me, item), `take the ${kind}`);
        expect(lootEntries(h.sim.city, me, [], [item])[0]?.point.label === 'Your Hideout', `${kind} should have a Journal entry`);
      }
      expect(!paidAtHideout('cyber_stash') && !paidAtHideout('sidearm'), 'crates go to the Fence, and nobody buys a gun');
      const screen = readFileSync(new URL('../render/itemScreens.ts', import.meta.url), 'utf8');
      expect(screen.includes("paidAtHideout(it.kind) ? 'Paid at your Hideout'"), 'the Fence screen says it');
    },
  },
  {
    name: 'first-time QA (#648): the [H] card names every key on the Controls page, and the stunt jump where the map has it',
    run: ({ sim: { city } }) => {
      const card = QUICK_CARD.flatMap((r) => [...r.keys, r.does]).join(' ');
      const words = new Set(card.split(/[^\w[\]↑↓]+/).filter(Boolean).concat([...',.'].filter((k) => QUICK_CARD.some((r) => r.keys.includes(k)))));
      for (const { name, rows } of CONTROL_GROUPS) {
        for (const key of rows.flatMap((r) => r.keys).filter((k) => k !== 'H')) { // [H] is on its Close button
          const bare = key.replace(/^Hold /, '').replace(/ click$/, '');
          expect(words.has(bare), `${name}: [${key}] is missing from the [H] card`);
        }
      }
      const ramp = city.ramps.find((r) => r.id === 'ramp_canal_stunt')!;
      expect(getDistrictAt(city, ramp.x, ramp.z) === 'NEON PIER DOCKS', 'the jump is in Neon Pier Docks');
      const hud = readFileSync(new URL('../render/hud.ts', import.meta.url), 'utf8');
      expect(hud.includes('Stunt Crossing (Neon Pier Docks'), 'the tip names that district');
    },
  },
  {
    name: 'first-time QA (#648): Heat from a witness says what they saw you do',
    run: () => {
      const world = { colliders: [], ramps: [], agents: [], vehicles: [], ignoreAgentId: null };
      const cop = { id: 'cop', isPolice: true, alive: true, vehicleId: null, pos: { x: 0, y: 0, z: 0 }, yaw: 0 } as unknown as AgentState;
      const you = { id: 'you', alive: true, vehicleId: null, pos: { ...cop.pos, z: cop.pos.z + 6 }, yaw: 0 } as unknown as AgentState;
      const seen = (kind: 'mask' | 'shot' | 'crime', what?: string) => {
        const sense = new Perception();
        let heat = 0;
        for (let i = 0; i < 150 && !heat; i++) {
          sense.notice(kind, { ...you.pos, y: 1.5 }, what);
          sense.step(1 / 60, [cop], [], 12, world);
          heat = sense.track(1 / 60, you, [cop], 12, world, 0, false);
        }
        expect(heat === 1, `${kind} in plain sight should raise Heat`);
        return sense.seenDoing;
      };
      expect(seen('mask') === 'You were seen in a mask', seen('mask'));
      expect(seen('shot') === 'You were seen firing a gun', seen('shot'));
      expect(seen('crime', 'You were seen stealing a car') === 'You were seen stealing a car', 'a witnessed crime keeps its own words');
    },
  },
  {
    name: 'first-time QA (#648): a plane crash states the same loss as the ARMOR bar',
    run: (h) => {
      onFoot(h);
      const plane = h.sim.vehicles.find((v) => v.id === 'spawn_private_hangar_2_plane')!;
      const strip = h.sim.city.landingStrips!.find((s) => s.id === 'lighthouse_strip')!;
      h.cheatTeleport(plane.pos.x - 3, plane.pos.z + 2, plane.pos.y);
      h.press('enter_exit');
      expect(h.sim.getLocalVehicle() === plane, 'should be in the plane');
      plane.pos = { x: strip.x, y: 0, z: strip.z };
      h.wait(0.3);
      const before = plane.health;
      Object.assign(plane, { grounded: false, speed: 40, pitch: 0.6 });
      plane.pos.y += 10;
      h.wait(3);
      expect(before - plane.health === CRASH_DAMAGE, `one crash: ${before} to ${plane.health}`);
      const drop = Math.round(((before - plane.health) / plane.maxHealth) * 100);
      expect(events(h).some((e) => e.startsWith('CRASHED') && e.includes(`(-${drop}% armor)`)), `${events(h)[0]} should say ${drop}%`);
    },
  },
  {
    name: 'first-time QA (#648): moving cargo names a vehicle that can hold it',
    run: (h) => {
      const me = onFoot(h);
      for (const [kind, ride] of [['moving_box', 'any car or boat'], ['moving_crate', 'a pickup, van or truck']] as const) {
        me.slots = [null, null, null];
        const box = createItem(kind, { ...me.pos });
        Object.assign(box, { movingOwner: me.id, movingOrigin: 'old_home' });
        h.sim.items.push(box);
        h.sim.career.moving = [{ origin: 'old_home', kind, cash: 0, furniture: [], hidden: [], gear: [] }];
        h.press('interact');
        expect(box.holderId === me.id, `pick up the ${kind}`);
        expect(events(h).some((e) => e.startsWith(box.label) && e.includes(ride)), `${kind}: ${events(h)[0]}`);
        box.consumed = true;
      }
    },
  },
  {
    name: 'first-time QA (#648): standing on the mattress, [E] opens the safe you face, and the bed when nothing else is there',
    run: (h) => {
      const me = onFoot(h), c = h.sim.career, home = c.activeHideoutId;
      const safe = () => h.sim.screens.stations(me).find((s) => s.id === 'hidden_safe');
      const building = h.sim.city.buildings.find((b) => b.id === home)!, at = getHideoutStorageWorldPos(building);
      const toRoom = Math.atan2(building.x - at.x, building.z - at.z), x = at.x + Math.sin(toRoom) * 1.3, z = at.z + Math.cos(toRoom) * 1.3;
      c.placedHideoutItems.push({ id: 'qa_bed', kind: 'bed_mattress', x, y: building.baseY, z, yaw: 0, hideoutId: home } as (typeof c.placedHideoutItems)[number]);
      h.cheatTeleport(x, z, building.baseY, toRoom + Math.PI);
      expect(safe() && h.sim.screens.stations(me).some((s) => s.id === 'bed'), 'both are in reach');
      expect(h.sim.screens.stations(me)[0].id === 'hidden_safe', `facing the safe: ${h.observe().prompt}`);
      me.yaw = toRoom;
      expect(h.sim.screens.stations(me)[0].id === 'bed', `facing away from it: ${h.observe().prompt}`);
    },
  },
  {
    name: 'first-time QA (#648): a Hideout Raid says the Dirty Cash on you is safe, and says nothing when you carry none',
    run: (h) => {
      const c = h.sim.career;
      onFoot(h);
      for (const cash of [5000, 0]) {
        c.dirtyCash = cash;
        h.sim.sandbox.eventLog.length = 0;
        runCommand(h, { cmd: 'cheat', raidAtSec: 0 });
        h.wait(3);
        const raid = events(h).find((t) => t.includes('HIDEOUT RAIDED'));
        expect(raid && raid.includes('cash on you is safe') === cash > 0 && c.dirtyCash === cash, `$${cash} on you: ${raid}`);
      }
    },
  },
  {
    name: 'first-time QA (#648): carrying a pallet by hand says once that it wears the cargo',
    run: (h) => {
      const me = onFoot(h);
      me.slots.fill(null);
      const pallet = createItem('freight_pallet', me.pos);
      h.sim.items.push(pallet);
      giveItemToAgent(me, pallet);
      h.hold({ throttle: 1 }, 8);
      h.hold({ throttle: -1 }, 8);
      expect((pallet.freightIntegrity ?? 100) < 98, `it wears: ${pallet.freightIntegrity}`);
      expect(events(h).filter((t) => t.includes('Carrying it by hand')).length === 1, `once: ${events(h)}`);
    },
  },
  {
    name: 'first-time QA (#648): the laptop only talks about guns when you order a gun part',
    run: (h) => {
      const me = onFoot(h), desk = h.sim.career.placedHideoutItems.find((p) => p.kind === 'laptop')!;
      h.cheatTeleport(desk.x, desk.z + 1.2, desk.y, Math.PI);
      me.slots.fill(null);
      const said = (product: string) => { h.sim.sandbox.eventLog.length = 0; h.sim.placeOrder(product); return events(h).join(); };
      expect(said('suppressor:sidearm').includes('matching gun'), said('suppressor:sidearm'));
      expect(said('nothing_like_it') === 'The darkweb does not sell that.', said('nothing_like_it'));
    },
  },
  {
    name: 'first-time QA (#648): the test tool names an item it does not know instead of crashing',
    run: (h) => {
      const { ok, error } = runCommand(h, { cmd: 'cheat', giveItem: 'rod' as never });
      expect(!ok && error?.includes('Unknown item: rod'), `${error}`);
    },
  },
];
