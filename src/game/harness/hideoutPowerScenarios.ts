import { HIDEOUT_AREAS } from '../data/hideoutAreas';
import { getHideoutFuseBoxWorldPos, getHideoutListing, getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { BATTERY_POWER, RIG_NOISE_RAID_CHANCE, VENT_RANGE } from '../data/powerGear';
import type { ItemKind, PlacedHideoutItem } from '../data/types';
import { cutBy, fuseRows, poweredItems, powerLimit, rigRaidChance, ventBusy } from '../modes/coolerPower';
import { hideoutRaidChance } from '../modes/economy';
import { offers } from '../sim/storefront';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';
import { deliverFixture } from './storeFixture';

/** Hideout power (#806): the fuse box, the Battery Bank and the Vent Filter. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const home = (h: AgentHarness) => h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
const states = (h: AgentHarness) => fuseRows(h.sim.career).map((r) => `${r.id}:${r.state}`).join(' ');

/** Stands something in the hideout, `away` metres along from its middle */
function stand(h: AgentHarness, id: string, kind: ItemKind, away = 0): PlacedHideoutItem {
  const b = home(h);
  const item: PlacedHideoutItem = { id, hideoutId: b.id, kind, value: 0, x: b.x + away, y: b.baseY, z: b.z, yaw: 0 };
  h.sim.career.placedHideoutItems.push(item);
  return item;
}

/** Buys one on the laptop and puts it on a floor slot with Placement Mode */
function buyAndPlace(h: AgentHarness, kind: 'battery_bank' | 'vent_filter', slotId: string): void {
  deliverFixture(h.sim, kind);
  const b = home(h), slot = getHideoutPlacementSlots(b).find((s) => s.id === slotId)!;
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  h.cheatTeleport(slot.x, slot.z - 2.2, b.baseY, 0);
  const stored = h.sim.career.placeableInventory.find((i) => i.kind === kind);
  expect(stored, `${kind} should be in storage`);
  expect(h.sim.hideoutStartPlacementFromInventory(stored.id), `${kind} can be placed`);
  if (kind === 'vent_filter') expect(h.sim.placementPreview?.rangeRadiusM === VENT_RANGE, 'its ring shows how far it reaches');
  expect(h.sim.hideoutConfirmPlacement(), `${kind} should fit on ${slotId}: ${h.observe().events}`);
  h.wait(0.1);
}

export const hideoutPowerScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'hideout power (#806): a Battery Bank bought and placed adds power, and a second one adds nothing',
    run: (h) => {
      const c = h.sim.career;
      h.cheatCash(20000, 0);
      const base = powerLimit(c);
      for (let i = 0; i < base + BATTERY_POWER + 1; i++) stand(h, `t_${i}`, 'printer_small');
      expect(poweredItems(c).used === base, `${base} run without a bank`);
      buyAndPlace(h, 'battery_bank', 'floor_1');
      expect(powerLimit(c) === base + BATTERY_POWER && c.powerUsed === base + BATTERY_POWER, `${c.powerUsed} of ${powerLimit(c)} used`);
      const offer = offers(c, [], false).find((o) => o.product === 'battery_bank')!;
      expect(offer.blocked === 'Already owned' && !offer.illicit, 'one is all you can buy, and it is legal');
      stand(h, 't_second', 'battery_bank');
      expect(powerLimit(c) === base + BATTERY_POWER, 'banks do not stack');
      c.placedHideoutItems = c.placedHideoutItems.filter((p) => p.kind !== 'battery_bank');
      h.wait(0.1);
      expect(powerLimit(c) === base && c.powerUsed === base, 'its power leaves with it');
    },
  },
  {
    name: 'hideout power (#806): the fuse box decides who runs, by switch and by order, and a reload keeps it',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness();
      const c = h.sim.career;
      c.powerCapacity = 3;
      stand(h, 't_a', 'printer_medium');
      stand(h, 't_b', 'power_cooler');
      stand(h, 't_c', 'printer_medium');
      h.cheatStation('fuse_box');
      expect(h.sim.getSnapshot().screen?.id === 'fuse_box', '[E] opens it');
      expect(states(h) === 't_a:on t_b:on t_c:no_room', states(h));
      const alarms = () => h.sim.sandbox.eventLog.filter((e) => e.text.includes('no power')).length;
      h.wait(0.2);
      const before = alarms();
      h.screen('flip', 't_a');
      expect(states(h) === 't_a:off t_b:on t_c:on', `switching one off feeds the next: ${states(h)}`);
      h.wait(0.2);
      expect(c.powerUsed === 3 && alarms() === before, `no alarm for one you switched off: ${h.observe().events}`);
      h.screen('flip', 't_a');
      h.screen('up', 't_c');
      expect(states(h) === 't_a:on t_c:no_room t_b:on', `one step up: ${states(h)}`);
      expect(cutBy(c, 't_c').join() === 'Medium Printer 1', `it says what goes dark: ${cutBy(c, 't_c')}`);
      h.screen('power', 't_c');
      expect(states(h) === 't_c:on t_a:no_room t_b:on', `"Power this" moves it up until it runs: ${states(h)}`);
      expect(fuseRows(c).map((r) => r.label).join() === 'Medium Printer 2,Medium Printer 1,Power Cooler', `names stay put: ${fuseRows(c).map((r) => r.label)}`);
      h.screen('flip', 't_b');
      h.screen('close');
      const again = new AgentHarness();
      again.sim.career.powerCapacity = 3; // a load sets it from the hideout's tier
      expect(states(again) === 't_c:on t_a:no_room t_b:off', `after a reload: ${states(again)}`);
    }),
  },
  {
    name: 'hideout power (#806): running printers raise the raid chance once you have Exposure, and a Vent Filter in reach hides them',
    run: (h) => {
      const c = h.sim.career;
      c.powerCapacity = 8;
      c.heat = 0;
      stand(h, 't_near', 'printer_medium');
      stand(h, 't_far', 'printer_small', VENT_RANGE + 1.5);
      stand(h, 't_rats', 'rat_pen');
      c.exposure = 0;
      expect(hideoutRaidChance(c) === 0, 'no Exposure, no raids, however loud');
      c.exposure = 1;
      const is = (power: number, why: string) => expect(Math.abs(rigRaidChance(c) - power * RIG_NOISE_RAID_CHANCE) < 1e-9, `${why}: ${rigRaidChance(c)}`);
      is(3, 'both printers count, rats are quiet');
      const quiet = hideoutRaidChance({ ...c, placedHideoutItems: [] });
      expect(Math.abs(hideoutRaidChance(c) - quiet - 3 * RIG_NOISE_RAID_CHANCE) < 1e-9, 'it is part of the chance you see');
      const vent = stand(h, 't_vent', 'vent_filter', -(VENT_RANGE - 0.1));
      is(1, `within ${VENT_RANGE} m is hidden, farther is not`);
      expect(ventBusy(c, 't_vent'), 'its fan turns');
      vent.x -= 0.2;
      is(3, 'just out of reach does nothing');
      expect(!ventBusy(c, 't_vent'), 'and its fan stops');
      c.placedHideoutItems.find((p) => p.id === 't_near')!.powerOff = true;
      is(1, 'a printer switched off is silent');
    },
  },
  {
    name: 'hideout power (#806): a Vent Filter is bought, placed and picked up again like a Power Cooler',
    run: (h) => {
      const c = h.sim.career;
      h.cheatCash(20000, 0);
      buyAndPlace(h, 'vent_filter', 'floor_3');
      const placed = c.placedHideoutItems.find((p) => p.kind === 'vent_filter')!;
      expect(placed && c.powerUsed === 0, 'it needs no power');
      h.cheatTeleport(placed.x, placed.z - 1.2, placed.y, 0);
      h.press('interact');
      h.wait(0.2);
      const me = h.sim.getLocalAgent();
      expect(!c.placedHideoutItems.some((p) => p.kind === 'vent_filter') && h.sim.items.some((i) => i.kind === 'vent_filter' && me.slots.includes(i.id)), `in your hands: ${h.observe().prompt}`);
      expect(h.sim.hideoutStowHeldItem() && c.placeableInventory.some((i) => i.kind === 'vent_filter'), 'and back into storage');
    },
  },
  {
    name: 'hideout power (#806): the fuse box can be reached and opened in every kind of hideout',
    run: (h) => {
      const c = h.sim.career;
      h.press('enter_exit');
      const homes = h.sim.city.buildings.filter((b) => getHideoutListing(b));
      expect(homes.length > HIDEOUT_AREAS.length / 2, `${homes.length} hideouts`);
      for (const b of homes) {
        c.activeHideoutId = b.id;
        c.placedHideoutItems = [];
        const at = getHideoutFuseBoxWorldPos(b);
        const dx = b.x - at.x, dz = b.z - at.z, d = Math.hypot(dx, dz);
        h.cheatTeleport(at.x + (dx / d) * 1.1, at.z + (dz / d) * 1.1, b.baseY, Math.atan2(-dx, -dz));
        h.wait(0.1);
        expect(h.observe().prompt?.startsWith('[E] Fuse Box'), `${b.id}: ${h.observe().prompt}`);
      }
    },
  },
];
