import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { ItemKind } from '../data/types';
import { OPEN_GUARD_SEC, type StationId } from '../sim/itemScreens';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** A furnished Bay 1: each thing on its own free spot, straight into the save (no shopping) */
function furnish(h: AgentHarness, ...kinds: ItemKind[]) {
  const c = h.sim.career;
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  const home = h.sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
  const spots = getHideoutPlacementSlots(home).filter((s) => !c.placedHideoutItems.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 1.65));
  kinds.forEach((kind, i) => {
    const s = spots[i];
    c.placedHideoutItems.push({ id: `t_${kind}`, kind, value: 0, hideoutId: home.id, x: s.x, y: s.y, z: s.z, yaw: 0 });
  });
  return home;
}

const screen = (h: AgentHarness) => h.sim.getSnapshot().screen;

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'item screens (#542): every usable thing opens its own screen with one [E], and only one at a time',
    run: (h) => {
      h.sim.wakeAtBed(); // the starter mattress
      furnish(h, 'fleet_screen', 'key_rack', 'lockbox', 'tool_locker');
      h.cheatCash(20000, 20000);
      const ids: StationId[] = ['laptop', 'tool_locker', 'key_rack', 'cash_stash', 'hidden_safe', 'bed', 'fleet_screen', 'front', 'bank', 'fence', 'precinct', 'keypad', 'loan_shark', 'bait_shop'];
      for (const id of ids) {
        h.cheatStation(id);
        // stand where the cheat put you and open it for real
        h.screen('close');
        expect(!screen(h), `${id} should close`);
        expect(h.observe().prompt?.startsWith('[E]'), `${id} should have an [E] prompt: ${h.observe().prompt}`);
        h.press('interact');
        expect(screen(h)?.id === id, `[E] should open ${id}, got ${screen(h)?.id}`);
        expect(!h.observe().prompt, `${id}: no prompt behind an open screen: ${h.observe().prompt}`);
      }
    },
  },
  {
    name: 'item screens (#542): a double tap opens without buying; the next [E] does the main action',
    run: (h) => {
      const c = h.sim.career;
      furnish(h);
      h.cheatCash(50000, 0);
      const owned = () => c.ownedFrontIds.length;
      h.cheatStation('front_laundromat');
      h.screen('close');
      h.press('interact');
      h.press('interact');
      expect(screen(h)?.main?.action === 'buy' && owned() === 0, 'a double tap must not buy a Front');
      h.wait(OPEN_GUARD_SEC);
      h.press('interact');
      expect(owned() === 1 && screen(h)?.main?.action === 'launder', '[E] buys it, and the screen moves on to laundering');
    },
  },
  {
    name: 'item screens (#542): walking off, getting in a car or dying closes the screen, and the world never pauses',
    run: (h) => {
      const me = () => h.sim.getLocalAgent();
      furnish(h);
      h.cheatStation('laptop');
      const at = h.sim.elapsedSec;
      h.wait(2);
      expect(h.sim.elapsedSec > at + 1.9 && screen(h)?.id === 'laptop', 'time keeps going behind an open screen');
      h.cheatTeleport(me().pos.x + 40, me().pos.z);
      h.wait(0.1);
      expect(!screen(h), 'walking off should close it');
      h.sim.screens.act('order', 'drill');
      expect(!h.sim.career.order, 'a closed screen takes no orders');
      h.cheatStation('laptop');
      me().alive = false;
      h.wait(1 / 60);
      expect(!screen(h), 'it should not stay open over a dead player');
    },
  },
  {
    name: 'item screens (#542): [E] never takes back out what you just put in',
    run: (h) => {
      const c = h.sim.career;
      furnish(h, 'lockbox');
      const cash = () => c.dirtyCash;
      h.cheatCash(3000, 4000);
      h.cheatStation('cash_stash');
      h.use();
      h.use();
      expect(cash() === 0 && c.hideoutDirtyCash === 4000, 'the Cash Stash keeps it');
      h.screen('take');
      expect(cash() === 4000, 'taking it out is its own button');

      h.cheatStation('hidden_safe');
      h.use();
      h.use();
      expect(cash() === 0 && c.safeDirtyCash === 4000, 'the Hidden Safe keeps it');
      h.screen('take_cash');
      expect(cash() === 4000 && Number(c.safeDirtyCash) === 0, 'and gives it back when asked');

      furnish(h, 'key_rack');
      const s = h.sim, key = c.roadKey, car = s.vehicles.find((v) => v.id === key)!;
      Object.assign(car.pos, resolveCityPlacementVec3(s.city, 'hideout_vehicle_return'));
      h.wait(0.1);
      h.cheatStation('key_rack');
      h.use();
      h.use();
      expect(key && !c.roadKey && !s.vehicles.includes(car), 'the Key Rack keeps the key');
      h.screen('close');
      h.use();
      expect(c.roadKey === key && s.vehicles.includes(car), 'opened fresh, [E] takes it');

      h.cheatStation('bank');
      h.use();
      h.use();
      expect(c.cleanCash === 0 && c.bankCash === 3000, 'the Bank keeps the deposit');
      // opening it fresh with an empty Wallet, [E] withdraws
      h.screen('close');
      h.use();
      expect(Number(c.cleanCash) === 1000, 'with nothing to deposit, [E] withdraws');
    },
  },
  {
    name: 'item screens (#542): each button works only at its own thing',
    run: (h) => {
      const s = h.sim, c = s.career;
      furnish(h, 'lockbox');
      h.cheatCash(50000, 50000);
      s.vehicles.find((v) => v.ownerId === s.getLocalAgent().id && v.archetype === 'sedan')!.health = 40;
      h.cheatStation('cash_stash');
      const before = JSON.stringify([c.cleanCash, c.bankCash, c.dirtyCash, c.ownedFrontIds, c.aiFleetCount]);
      const foreign: [string, string][] = [['order', 'drill'], ['hire', ''], ['buy', ''], ['repair', ''], ['bumper', ''], ['deposit', ''], ['withdraw', '1000'], ['launder', ''], ['hide_cash', ''], ['pay', 'x'], ['sell', '']];
      for (const [action, key] of foreign) h.screen(action, key);
      expect(JSON.stringify([c.cleanCash, c.bankCash, c.dirtyCash, c.ownedFrontIds, c.aiFleetCount]) === before && !c.order,
        'a Cash Stash must not shop, hire, repair or bank');
    },
  },
  {
    name: 'item screens (#542): loot at your feet and a car you face still come before the screen',
    run: (h) => {
      const s = h.sim, me = s.getLocalAgent();
      furnish(h, 'lockbox');
      h.cheatStation('cash_stash');
      h.screen('close');
      const crate = createItem('cyber_stash', { ...me.pos });
      crate.grounded = true;
      me.activeSlot = me.slots.indexOf(null); // an empty hand
      s.items.push(crate);
      h.press('interact');
      expect(crate.holderId === me.id && !screen(h), '[E] should pick up what lies at your feet');
      h.press('interact');
      expect(screen(h)?.id === 'cash_stash', 'then it opens the stash');
      expect(giveItemToAgent(me, createItem('garbage_bag', { ...me.pos })), 'hands still work with a screen open');
    },
  },
  {
    name: 'item screens (#542): with a job on, the Fleet Screen stays open for the second press that swaps it',
    run: (h) => {
      h.sim.wakeAtBed();
      furnish(h, 'fleet_screen');
      const job = () => h.sim.career.activeFreightJob?.id;
      h.cheatStation('fleet_screen');
      h.press('interact');
      const first = job();
      expect(first && !screen(h), 'with no job yet, one [E] takes it and closes the screen');
      h.cheatStation('fleet_screen');
      h.press('interact');
      expect(job() === first && h.observe().events.some((e) => e.includes('Press again')), 'the first [E] only asks');
      expect(screen(h)?.id === 'fleet_screen', 'the screen should stay open for the answer');
      h.press('interact');
      expect(job() && job() !== first && !screen(h), 'the second [E] swaps the job and closes the screen');
    },
  },
];
