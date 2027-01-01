import { validateClientMessage } from '../../../server/validators';
import { accessoryOf, fittingParts, GRIP_KICK, GUN_ITEM_KINDS, gunAmmoText, GUNS, kickOf, magazineOf } from '../data/gunConfig';
import type { GunItemKind, GunPart, ItemEntity } from '../data/types';
import { mendCareer } from '../modes/saveGuard';
import { createInitialCareerState } from '../modes/economy';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { offers } from '../sim/storefront';
import { parcelName } from '../sim/storeParcel';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { deliverFixture } from './storeFixture';

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

const PARTS: GunPart[] = ['magazine', 'sight', 'grip'];

/** On foot and masked with nothing but this gun in hand */
function armed(h: AgentHarness, kind: GunItemKind): ItemEntity {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  const me = h.sim.getLocalAgent();
  if (!me.masked) h.press('toggle_mask');
  for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
  h.sim.career.cleanCash = 100_000;
  deliverFixture(h.sim, kind);
  const gun = h.sim.items.find((i) => i.kind === kind && !i.consumed && i.holderId === me.id);
  expect(gun, `should be carrying the ${kind}`);
  me.activeSlot = me.slots.indexOf(gun.id);
  h.wait(1);
  return gun;
}

export const gunPartScenarios: { name: string; run: () => void }[] = [
  {
    name: 'gun parts (#955): each is ordered for a gun you carry, fits once, and only where it belongs',
    run: () => {
      const h = new AgentHarness(), { sim } = h;
      const gun = armed(h, 'smg'), cash = sim.career.cleanCash;
      const rows = () => offers(sim.career, [gun], false).filter((o) => accessoryOf(o.product));
      expect(rows().map((o) => o.product).join() === 'suppressor:smg,magazine:smg,sight:smg,grip:smg', `on sale: ${rows().map((o) => o.product)}`);
      expect(rows().every((o) => !o.blocked && !o.dirty), 'and none of it is locked');
      for (const part of PARTS) deliverFixture(sim, `${part}:smg`);
      expect(gun.gunParts?.join() === PARTS.join(), `fitted: ${gun.gunParts}`);
      expect(cash - sim.career.cleanCash === Object.values(GUNS.smg.parts).reduce((a, b) => a + b, 0), 'at their price');
      expect(rows().filter((o) => o.blocked === 'Already fitted').length === 3, 'no second of the same');
      deliverFixture(sim, 'sight:bolt_rifle');
      expect(!sim.career.order && rows().length === 4, 'no part for a gun you do not carry');
      expect(!GUNS.bolt_rifle.parts.sight && !GUNS.machine_gun.parts.magazine, 'the rifle has its scope, the machine gun its box');
      expect(parcelName({ product: 'sight:smg', label: '', refill: false }) === 'SMG Sight parcel', parcelName({ product: 'sight:smg', label: '', refill: false }));
    },
  },
  {
    name: 'gun parts (#955): a bigger magazine holds more before a reload, and takes it from the same spare rounds',
    run: () => {
      for (const kind of GUN_ITEM_KINDS.filter((k) => GUNS[k].bigMagazine)) {
        expect(GUNS[kind].bigMagazine! > GUNS[kind].magazine && GUNS[kind].parts.magazine, `${kind}: bigger, and for sale`);
      }
      const h = new AgentHarness(), me = h.sim.getLocalAgent();
      const gun = armed(h, 'sidearm');
      gun.ammo = 2;
      const spare = gun.spareAmmo!;
      deliverFixture(h.sim, 'magazine:sidearm');
      expect(gun.ammo === 2, 'the part itself brings no rounds');
      h.press('recover');
      h.wait(GUNS.sidearm.reloadSec + 0.2);
      expect(gunAmmoText(gun) === `18/${spare - 16}`, `reloaded to ${gunAmmoText(gun)}`);
      h.press('recover');
      expect(!me.reload, 'full');
      deliverFixture(h.sim, 'sidearm'); // ammo
      expect(gunAmmoText(gun) === `18/${spare}`, `an ammo order fills it too: ${gunAmmoText(gun)}`);
    },
  },
  {
    name: 'gun parts (#955): the sight tightens aimed fire, the grip takes off kick, and no part adds damage',
    run: () => {
      const stray = (parts: GunPart[], aim: boolean) => {
        const h = new AgentHarness({ seed: 3 }), me = h.sim.getLocalAgent();
        const gun = armed(h, 'smg');
        gun.gunParts = parts;
        h.cheatTeleport(0, 80, 0, 0);
        h.hold({ aim }, 0.3);
        const seen = h.sim.shotEvents.length;
        for (let i = 0; i < 12; i++) {
          Object.assign(me, { yaw: 0, pitch: 0.3 });
          h.hold({ fire: true, aim }, 0.1);
        }
        const shots = h.sim.shotEvents.slice(seen).filter((e) => e.kind === 'shot');
        expect(shots.length > 5, `only ${shots.length} shots`);
        // how wide they land, as a slope
        return shots.reduce((sum, e) => sum + Math.abs(Math.atan2(e.to.x - me.pos.x, e.to.z - me.pos.z)), 0) / shots.length;
      };
      const bare = stray([], true), sighted = stray(['sight'], true);
      expect(sighted < bare * 0.75, `aimed, the sight should land shots closer: ${bare} to ${sighted}`);
      expect(Math.abs(stray(['sight'], false) - stray([], false)) < 1e-9, 'from the hip it does nothing');
      for (const kind of GUN_ITEM_KINDS) {
        expect(kickOf(kind, { gunParts: ['grip'] }) === GUNS[kind].kick * GRIP_KICK && kickOf(kind, undefined) === GUNS[kind].kick, `${kind}: kick`);
      }
      const wound = (parts: GunPart[]) => {
        const h = new AgentHarness({ seed: 3 }), me = h.sim.getLocalAgent();
        const gun = armed(h, 'sidearm');
        gun.gunParts = parts;
        h.cheatTeleport(0, 80, 0, 0);
        const bot = h.sim.agents.find((a) => a.isBot && !a.isPolice)!;
        Object.assign(bot, { vehicleId: null, alive: true, health: 100, pos: { x: me.pos.x, y: me.pos.y, z: me.pos.z + 4 } });
        me.pitch = 0;
        h.press('fire');
        return 100 - bot.health;
      };
      expect(wound([]) === GUNS.sidearm.damage && wound(PARTS) === GUNS.sidearm.damage, `damage ${wound([])} and ${wound(PARTS)}`);
    },
  },
  {
    name: 'gun parts (#955): they stay on through a save and the Tool Locker, and unknown ones fall off',
    run: () => {
      const h = new AgentHarness(), { sim } = h;
      const gun = armed(h, 'assault_rifle');
      for (const part of PARTS) deliverFixture(sim, `${part}:assault_rifle`);
      h.wait(0.1);
      const saved = sim.career.guns!.find((g) => g.kind === 'assault_rifle');
      expect(saved?.gunParts?.join() === PARTS.join(), `saved: ${JSON.stringify(saved)}`);
      const mended = mendCareer(JSON.parse(JSON.stringify({ ...sim.career, guns: [{ ...saved, gunParts: ['grip', 'laser', 'grip'] }, { kind: 'machine_gun', ammo: 5, spareAmmo: 0, gunParts: 'sight' }, { kind: 'smg', ammo: 1, spareAmmo: 0 }] })), createInitialCareerState()) as { guns: { gunParts?: string[] }[] };
      expect(mended.guns.length === 3 && mended.guns[0].gunParts?.join() === 'grip' && !mended.guns[1].gunParts?.length && !mended.guns[2].gunParts, `mended: ${JSON.stringify(mended.guns)}`);
      expect(fittingParts('bolt_rifle', PARTS).join() === 'magazine', 'only what the gun takes');
      expect(magazineOf('assault_rifle', gun) === 45, 'and it still counts');
    },
  },
  {
    name: 'gun parts (#955): friends see them on your gun, and a gun passed on keeps them',
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const me = a.sim.getLocalAgent(), car = a.sim.getLocalVehicle();
      if (car) car.driverId = null;
      Object.assign(me, { vehicleId: null, masked: true, slots: [null, null, null], activeSlot: 0 });
      const gun = createItem('smg', me.pos);
      a.sim.items.push(gun);
      giveItemToAgent(me, gun);
      gun.gunParts = ['sight', 'grip'];
      earned(a, 0, ['smg']);
      room.tick(0.5);
      const seen = () => b.sim.getSnapshot().peers[0];
      expect(seen().heldKind === 'smg' && seen().heldParts?.join() === 'sight,grip', `b sees ${JSON.stringify(seen().heldParts)}`);
      me.masked = false;
      room.tick(0.5);
      expect(!seen().heldParts, 'a gun under a coat shows nothing');
      const drop = (gunParts: unknown) => {
        const item = createItem('smg', { x: 1, y: 0, z: 1 }); // synthetic fixture
        const said = validateClientMessage({ type: 'loot_drop', item: { id: 'a-1-1', kind: 'smg', label: item.label, value: 1, pos: item.pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, ammo: 4, gunParts } });
        return said.ok && said.msg.type === 'loot_drop' ? said.msg.item.gunParts?.join() : 'refused';
      };
      expect(drop(['grip', 'grip', 'nuke', 'sight']) === 'sight,grip' && drop('sight') === undefined, `the server passes on only real parts: ${drop(['grip', 'nuke'])}`);
    }),
  },
];
