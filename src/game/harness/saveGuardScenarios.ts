import type { CareerEconomyState } from '../data/types';
import { advanceWorkDay, createInitialCareerState, migrateCareerForCity, migrateCareerSave, purchaseHideout, saveCareerToStorage } from '../modes/economy';
import { distXZ } from '../sim/math';
import { RESUME_WITHIN_MS, SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Loading a save that is damaged, or that another version of the game wrote: never a crash, never a lost career. */

const KEY = 'harbor_heat_save_v1';
type Save = Record<string, any>;

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Opens the page, long enough after the last time that it starts at home */
function open(visit: number): AgentHarness {
  const h = new AgentHarness({ seed: 7 });
  new SavedSession(h.sim, () => visit * RESUME_WITHIN_MS * 2).start();
  return h;
}

/** Closes the page, changes the save and opens it again */
function reopen(h: AgentHarness, visit: number, change: (save: Save) => void): AgentHarness {
  h.sim.session!.leave();
  h.dispose();
  const save = JSON.parse(localStorage.getItem(KEY)!);
  change(save);
  localStorage.setItem(KEY, JSON.stringify(save));
  return open(visit);
}

const placed = (h: AgentHarness, id: string) => h.sim.items.filter((i) => i.placedHideoutItemId === id && !i.consumed);

export const saveGuardScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'saves: things from another version wait in the save, and come back once',
    run: () => withSavedCareer(() => {
      const gadget = 'gadget_from_a_branch';
      let h = open(1);
      h.sim.career.bankCash = 7777;
      h = reopen(h, 2, (save) => {
        const spot = { ...save.placedHideoutItems.find((p: Save) => p.kind === 'laptop') };
        save.placedHideoutItems.push({ ...spot, id: 'g1', kind: gadget, value: 40, x: spot.x + 1, wheels: 4 });
        save.placeableInventory.push({ id: 'g2', kind: gadget, value: 0 });
        save.hiddenItems.push({ kind: gadget, value: 5 });
        save.storedGear.push({ tool: gadget });
        save.utilityBelt[gadget] = true;
        save.guns = [{ kind: 'sidearm', ammo: 5, spareAmmo: 0 }, { kind: gadget, ammo: 1, spareAmmo: 1 }];
        save.ownedFrontIds.push(gadget);
        save.order = { product: gadget, label: 'Gadget', refill: false, bulky: false, illicit: false, remaining: 3, carrier: null, drop: 'x' };
      });
      h.wait(1);
      expect(h.sim.career.bankCash === 7777, 'the rest of the save should be untouched');
      expect(h.sim.laptopStatus().placed, 'the laptop should still stand there');
      expect(!JSON.stringify({ ...h.sim.career, kept: null }).includes(gadget), 'the game should not see things it does not know');
      // played and saved again by this version, then loaded by one that knows the thing
      h = reopen(h, 3, () => {});
      h.wait(1);
      h = reopen(h, 4, (save) => {
        const { kept } = save;
        expect(kept.placedHideoutItems.length === 1 && kept.placedHideoutItems[0].wheels === 4, 'the placed thing should be kept whole');
        expect(kept.placeableInventory.length === 1 && kept.hiddenItems.length === 1 && kept.guns.length === 1 && kept.order.length === 1, 'every unknown thing should be kept once');
        expect(kept.storedGear.length === 2 && kept.ownedFrontIds.length === 1, 'tools and fronts should be kept');
        kept.placedHideoutItems[0].kind = 'power_cooler';
        kept.ownedFrontIds[0] = 'front_laundromat';
      });
      expect(placed(h, 'g1').length === 1, `the thing should stand where it was, once, not ${placed(h, 'g1').length} times`);
      expect(h.sim.career.ownedFrontIds.includes('front_laundromat'), 'the front should be yours again');
      h = reopen(h, 5, () => {});
      expect(placed(h, 'g1').length === 1 && !h.sim.career.kept?.placedHideoutItems, 'and it should not come back a second time');
      h.dispose();
    }),
  },
  {
    name: 'saves: goods from another version, carried, in a trunk or on the ground, wait in the save and come back once',
    run: () => {
      const gadget = 'gadget_from_a_branch';
      const known = 'lab_sample';
      for (const [away, strangeCar] of [[false, false], [true, false], [false, true]]) withSavedCareer(() => {
        let ms = 1e12;
        const load = () => {
          const h = new AgentHarness({ seed: 7 });
          return { h, resumed: new SavedSession(h.sim, () => ms).start() };
        };
        const leave = (h: AgentHarness, change: (save: Save) => void) => {
          h.sim.session!.leave();
          h.dispose();
          const save = JSON.parse(localStorage.getItem(KEY)!);
          change(save);
          localStorage.setItem(KEY, JSON.stringify(save));
        };
        const count = (h: AgentHarness) => h.sim.items.filter((i) => i.kind === known && !i.consumed).length;
        let { h } = load();
        if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
        const me = h.sim.getLocalAgent();
        const car = h.sim.vehicles.find((v) => v.isPersonalOwned)!;
        const before = count(h);
        for (const where of ['hand', 'ground', 'trunk']) {
          const id = h.cheatGiveItem(known);
          const item = h.sim.items.find((i) => i.id === id)!;
          if (where === 'hand') continue;
          me.slots[me.slots.indexOf(item.id)] = null;
          item.holderId = null;
          if (where !== 'trunk') continue;
          item.inVehicleTrunkId = car.id;
          car.trunkSlots.push(item.id);
        }
        h.wait(0.2);
        expect(count(h) === before + 3, 'three of them to begin with');
        h.cheatGiveItem('cash_dirty');
        const cash = () => h.sim.items.filter((i) => i.kind === 'cash_dirty' && !i.consumed).length;
        leave(h, (save) => {
          for (const item of save.session.items) if (item.kind === known) Object.assign(item, { kind: gadget, wheels: 4 });
          // a gun is in the career's own list as well: kept there, and not a second time
          save.guns.push({ kind: 'gun_from_a_branch', ammo: 1, spareAmmo: 1 });
          save.session.items.push({ ...save.session.items[0], id: 'branch_gun', kind: 'gun_from_a_branch' });
          if (strangeCar) save.session.cars.find((c: Save) => c.id === car.id).archetype = gadget;
        });

        // this version can't show them, but plays on and saves
        if (away) ms += RESUME_WITHIN_MS * 2;
        let next = load();
        h = next.h;
        expect(next.resumed === !away, `the session should ${away ? 'be over' : 'go on'}${strangeCar ? ', without the car nobody knows' : ''}`);
        expect(away || cash() === 1, 'what this version does know should still be in your hands');
        h.wait(6);
        for (let i = 0; i < 2; i++) {
          leave(h, (save) => {
            const { goods, guns } = save.kept;
            expect(guns.length === 1, `the gun should be kept once, not ${guns.length} times`);
            expect(goods.length === before + 3 && goods.every((g: Save) => g.kind === gadget && g.wheels === 4), `all kept whole and once: ${JSON.stringify(goods)}`);
          });
          h = load().h;
          h.wait(1);
        }

        // and a version that knows them hands them back
        leave(h, (save) => { for (const item of save.kept.goods) item.kind = known; });
        for (let i = 0; i < 2; i++) {
          h = load().h;
          h.wait(1);
          expect(count(h) === before + 3 && !h.sim.career.kept?.goods, `visit ${i + 1}: ${count(h)} of ${before + 3} came back`);
          leave(h, () => {});
        }
      });
    },
  },
  {
    name: 'saves: any damaged field is mended on its own and never makes you rich',
    run: () => withSavedCareer(() => {
      let h = open(1);
      const { city } = h.sim;
      const fields = Object.keys(createInitialCareerState()).concat('moving', 'order', 'welcome', 'townClock', 'activeSmuggleRun', 'paidSecretIds', 'foundShortcutIds', 'takenSecretCrateIds', 'kept', 'cashGifts');
      const worth = (c: CareerEconomyState) => c.cleanCash + c.bankCash + c.dirtyCash + c.hideoutDirtyCash + c.safeDirtyCash;
      const good = JSON.stringify({ ...h.sim.career, bankCash: 1000 });
      const before = worth(JSON.parse(good));
      const damage = [null, 'x', -5, 1e300, {}, [null, 5, {}], { a: null }];
      for (const field of fields) {
        for (const value of damage) {
          const career = migrateCareerSave({ ...JSON.parse(good), [field]: value });
          migrateCareerForCity(career, city);
          expect(worth(career) >= 0 && worth(career) <= before, `${field} = ${JSON.stringify(value)}: $${before} became $${worth(career)}`);
        }
      }
      // and the game really starts and runs on them, also when everything is damaged at once
      let visit = 2;
      for (const broken of [['placedHideoutItems', 'loosePrinters'], fields]) {
        for (const value of damage) {
          h = reopen(h, visit++, (save) => { for (const field of broken) save[field] = value; });
          h.wait(0.2);
          expect(Number.isFinite(worth(h.sim.career)), `money should be a number after ${JSON.stringify(value)}`);
        }
      }
      h.dispose();
    }),
  },
  {
    name: 'saves: a debt left to grow past a billion is not forgiven by a reload',
    run: () => withSavedCareer(() => {
      let h = open(1);
      h.sim.career.loanSharkDebt = 2_356_230_078;
      h = reopen(h, 2, () => {});
      expect(h.sim.career.loanSharkDebt === 1e9, `a debt of $2.4 billion became $${h.sim.career.loanSharkDebt}`);
      advanceWorkDay(h.sim.career, h.sim.city, () => {});
      expect(h.sim.career.loanSharkDebt === 1e9, `and it stops there while you play, not at $${h.sim.career.loanSharkDebt}`);
      h.dispose();
    }),
  },
  {
    name: 'saves: furniture whose spot is lost goes back to the inventory',
    run: () => withSavedCareer(() => {
      const h = reopen(open(1), 2, (save) => { save.placedHideoutItems.find((p: Save) => p.kind === 'laptop').x = null; });
      expect(h.sim.career.placeableInventory.filter((i) => i.kind === 'laptop').length === 1, 'the laptop should be in the inventory');
      expect(!h.sim.laptopStatus().placed, 'and nowhere else');
      h.dispose();
    }),
  },
  {
    name: 'saves: a save that cannot be read is set aside before the new game replaces it',
    run: () => withSavedCareer(() => {
      open(1).dispose();
      const torn = localStorage.getItem(KEY)!.slice(0, 900);
      localStorage.setItem(KEY, torn);
      const h = open(2);
      h.wait(0.5);
      expect(localStorage.getItem(`${KEY}:unreadable`) === torn, 'a copy of the torn save should be there');
      h.dispose();
    }),
  },
  {
    name: 'saves: the player is told that the save could not be read, and whether the old one was kept',
    run: () => withSavedCareer(() => {
      const told = (h: AgentHarness) => h.sim.sandbox.eventLog.filter((e) => e.text.includes("couldn't be read")).map((e) => e.text);
      const enter = (visit: number) => {
        const h = open(visit);
        h.wait(20); // the town runs on behind the join screen
        h.sim.session!.entered();
        h.wait(15);
        return h;
      };
      let h = enter(1);
      expect(!told(h).length, 'a new player has lost nothing');
      h.dispose();
      const tear = () => localStorage.setItem(KEY, localStorage.getItem(KEY)!.slice(0, 900));
      tear();
      h = enter(2);
      expect(told(h).length === 1 && told(h)[0].includes('The old save was kept'), `should be told once, 15 s in: ${told(h)}`);
      h.sim.session!.leave();
      h.dispose();
      h = enter(3);
      expect(!told(h).length, 'the new game reads fine: nothing to tell');
      h.dispose();
      tear();
      const { setItem } = localStorage;
      localStorage.setItem = (key, value) => {
        if (key.endsWith(':unreadable')) throw new Error('QuotaExceededError');
        setItem(key, value);
      };
      h = enter(4);
      expect(told(h).length === 1 && told(h)[0].includes('no room'), `should not claim that a copy was kept: ${told(h)}`);
      h.dispose();
    }),
  },
  {
    name: 'saves: with storage full or blocked the game runs and says that it is not being saved',
    run: () => withSavedCareer(() => {
      const warned = (h: AgentHarness) => h.sim.sandbox.eventLog.filter((e) => e.text.includes("isn't being saved")).length;
      let h = open(1);
      expect(warned(h) === 0, 'no warning while saving works');
      h.dispose();
      localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
      h = open(2);
      h.wait(1);
      expect(warned(h) === 1, `one warning when storage is full, not ${warned(h)}`);
      h.dispose();
      // a browser that blocks storage throws as soon as anybody looks at it
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError'); } });
      h = open(3);
      h.wait(1);
      expect(warned(h) === 1, `one warning when storage is blocked, not ${warned(h)}`);
      h.dispose();
    }),
  },
  {
    name: 'saves: after moving home without a bed you start in the new home, not in the car at the old garage',
    run: () => {
      for (const id of ['motel_annex_unit_1', 'marsh_boathouse_unit_1', 'rooftop_loft_unit_1', 'salvage_shed_unit_1']) {
        withSavedCareer(() => {
          let h = open(1);
          const { career, city } = h.sim;
          const home = city.buildings.find((b) => b.id === id);
          expect(home, `no home ${id}`);
          career.bankCash = 1e6;
          expect(purchaseHideout(career, home).ok, `should buy ${id}`);
          saveCareerToStorage(career);
          h.dispose();
          h = open(9);
          const me = h.sim.getLocalAgent();
          h.wait(0.5);
          expect(!me.vehicleId, `${id}: you should not sit in a car`);
          expect(h.sim.career.activeHideoutId === id && me.insideBuildingId === id, `${id}: you should be inside, not at ${Math.round(me.pos.x)}, ${Math.round(me.pos.z)}`);
          const start = { ...me.pos };
          h.hold({ throttle: 1 }, 1);
          const ahead = distXZ(me.pos, start);
          h.hold({ throttle: -1 }, 1);
          expect(ahead > 0.5 || distXZ(me.pos, start) > 0.5, `${id}: you should be free to walk`);
          h.dispose();
        });
      }
    },
  },
];
