import { validateClientMessage } from '../../../server/validators';
import { deliveryPay } from '../data/curfew';
import { payRate } from '../data/essentials';
import type { ItemEntity, VehicleState } from '../data/types';
import { freightQuote } from '../sim/freight';
import { townHours } from '../sim/simClock';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/**
 * Co-op freight (#733): a friend loads your pallet into your van, and whoever helped and is at the drop-off splits the
 * pay evenly with you. The job owner's game decides, and `coop` checks that the crew's money adds up to one delivery.
 */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const me = (h: AgentHarness) => h.sim.getLocalAgent();
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const cash = (h: AgentHarness) => h.sim.career.cleanCash;
const nameOf = (h: AgentHarness) => me(h).name;

/** On foot at a spot, with any car left where it was */
function stand(h: AgentHarness, pos: { x: number; y: number; z: number }): void {
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  Object.assign(me(h), { vehicleId: null, insideBuildingId: null, pos: { ...pos }, vel: { x: 0, y: 0, z: 0 } });
}

/** `a` takes the first freight job, and parks their van beside its pallet with the rear doors shut */
function takeJob(room: CoopRoom, a: AgentHarness) {
  // the pallet is gone again once delivered, so it never shows in the books
  expect(room.click(a, (sim) => sim.hideoutAcceptFreightJob(0)), 'a takes a job');
  const job = a.sim.career.activeFreightJob!;
  const pallet = a.sim.items.find((i) => i.freightJobId === job.id && !i.consumed)!;
  const van = a.sim.vehicles.find((v) => v.archetype === 'truck' && v.ownerId === me(a).id)!;
  expect(pallet && van, 'a has a pallet and a box truck');
  stand(a, { ...pallet.pos, x: pallet.pos.x - 3 });
  Object.assign(van, { pos: { ...pallet.pos, x: pallet.pos.x + 3, y: pallet.pos.y - 0.35 }, speed: 0, vel: { x: 0, y: 0, z: 0 }, driverId: null, trunkOpen: false });
  return { job, pallet, van };
}

/** `a` climbs in and drives the van onto the drop-off; `crew` walk up beside it */
function deliver(room: CoopRoom, a: AgentHarness, van: VehicleState, crew: AgentHarness[] = []): void {
  me(a).vehicleId = van.id;
  van.driverId = me(a).id;
  room.tick(0.3);
  const job = a.sim.career.activeFreightJob!;
  expect(job.pickedUp, 'a should be on the way with the load');
  const drop = a.sim.city.freightNodes.find((n) => n.id === job.dropoffNodeId)!;
  for (const h of crew) stand(h, { x: drop.x + 3, y: drop.baseY, z: drop.z });
  room.tick(0.3); // so a's game knows they are there
  a.cheatTeleport(drop.x, drop.z, drop.baseY);
  room.tick(0.5);
  expect(!a.sim.career.activeFreightJob, 'the load should be delivered');
}

/** What the whole delivery pays, as a solo player would get it */
function wholePay(a: AgentHarness, pallet: ItemEntity): number {
  const job = a.sim.career.activeFreightJob!;
  return deliveryPay(freightQuote(job, [pallet]).amount * payRate(a.sim.career), townHours(a.sim.townClock));
}

const cuts = (room: CoopRoom) => room.sent.filter((s) => s.msg.type === 'freight' && (s.msg.act as { do: string }).do === 'cut');

export const coopFreightScenarios: { name: string; run: () => void }[] = [
  {
    name: 'co-op freight (#733): a friend loads your pallet, and the pay splits evenly once, however often they ask or hear',
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.4);
      const { pallet, van } = takeJob(room, a);
      stand(b, { ...pallet.pos, z: pallet.pos.z + 1.2 });
      room.tick(0.4);
      expect(b.observe().prompt?.includes(`Help ${nameOf(a)} load`), `b should be offered the pallet, prompt "${b.observe().prompt}"`);
      b.press('interact');
      room.tick(0.5);
      expect(pallet.inVehicleTrunkId === van.id && van.trunkSlots.includes(pallet.id), "the pallet should be in a's van");
      expect(said(a, `${nameOf(b)} loaded the`), 'a is told who loaded it');
      expect(!b.sim.items.some((i) => i.kind === 'freight_pallet'), "a's pallet never enters b's game");
      // a second ask, and one that comes after the pallet is in: neither loads anything twice
      room.tick(0.7);
      b.press('interact');
      room.tick(0.5);
      expect(van.trunkSlots.filter((id) => id === pallet.id).length === 1, 'the pallet is in the van once');

      const whole = wholePay(a, pallet);
      const share = Math.floor(whole / 2);
      const [a0, b0] = [cash(a), cash(b)];
      deliver(room, a, van, [b]);
      expect(cash(b) - b0 === share && cash(a) - a0 === whole - share, `a got $${cash(a) - a0}, b got $${cash(b) - b0}, of $${whole}`);
      expect(cuts(room).length === 1, `one cut is sent, not ${cuts(room).length}`);
      expect(said(a, `split with ${nameOf(b)}`) && said(b, `Your cut of ${nameOf(a)}'s delivery`), 'both are told about the split');
      earned(a, whole - share);
      earned(b, share);

      // the cut comes again (a resend, a second line): it pays once
      const again = cuts(room)[0].msg as unknown as { to: string; act: Parameters<typeof a.sim.roomSync.sendFreight>[1] };
      room.click(a, (sim) => sim.roomSync.sendFreight(again.to, again.act));
      room.tick(0.4);
      expect(cash(b) - b0 === share, `b was paid twice: $${cash(b) - b0}`);
    }),
  },
  {
    name: 'co-op freight (#733): a solo delivery pays in full, with a friend online who did not help',
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.4);
      const { pallet, van } = takeJob(room, a);
      stand(b, { ...pallet.pos, z: pallet.pos.z + 40 });
      pallet.inVehicleTrunkId = van.id;
      van.trunkSlots.push(pallet.id);
      const whole = wholePay(a, pallet);
      const [a0, b0] = [cash(a), cash(b)];
      const drop = a.sim.city.freightNodes.find((n) => n.id === a.sim.career.activeFreightJob!.dropoffNodeId)!;
      deliver(room, a, van);
      stand(b, { x: drop.x + 3, y: drop.baseY, z: drop.z }); // came by afterwards: too late for a cut
      room.tick(0.4);
      expect(cash(a) - a0 === whole && cash(b) === b0, `a got $${cash(a) - a0} of $${whole}, b got $${cash(b) - b0}`);
      expect(!cuts(room).length && !said(a, 'split with'), 'nothing is split');
      earned(a, whole);
    }),
  },
  {
    name: 'co-op freight (#733): a friend riding along shares the pay; one who loaded and left does not',
    run: coop('server', (room, earned) => {
      const a = room.join('a'), b = room.join('b'), c = room.join('c');
      room.tick(0.4);
      const { pallet, van } = takeJob(room, a);
      stand(c, { ...pallet.pos, z: pallet.pos.z + 1.2 });
      stand(b, { ...van.pos, z: van.pos.z + 40 });
      room.tick(0.4);
      c.press('interact');
      room.tick(0.5);
      expect(pallet.inVehicleTrunkId === van.id, 'c loaded it');
      stand(c, { ...van.pos, z: van.pos.z + 200 }); // and wandered off
      me(a).vehicleId = van.id;
      van.driverId = me(a).id;
      room.tick(0.4);
      stand(b, { ...van.pos, x: van.pos.x + 2 });
      room.tick(0.3);
      b.press('interact');
      room.tick(0.5);
      expect(b.sim.rideAlong.ride?.driverId === 'a', `b rides with a, prompt "${b.observe().prompt}"`);
      const whole = wholePay(a, pallet);
      const share = Math.floor(whole / 2);
      const [a0, b0, c0] = [cash(a), cash(b), cash(c)];
      const job = a.sim.career.activeFreightJob!;
      const drop = a.sim.city.freightNodes.find((n) => n.id === job.dropoffNodeId)!;
      a.cheatTeleport(drop.x, drop.z, drop.baseY);
      room.tick(0.8);
      expect(!a.sim.career.activeFreightJob, 'delivered');
      expect(cash(b) - b0 === share && cash(a) - a0 === whole - share && cash(c) === c0, `a $${cash(a) - a0}, b $${cash(b) - b0}, c $${cash(c) - c0} of $${whole}`);
      earned(a, whole - share);
      earned(b, share);
    }),
  },
  {
    name: 'co-op freight (#733): the server and the game refuse freight messages that make no sense',
    run: coop('relay', (room) => {
      const ok = (msg: unknown) => validateClientMessage(msg).ok;
      const cut = { do: 'cut', id: 'v1-job_1', amount: 350, dirty: false };
      expect(ok({ type: 'freight', to: 'b', act: { do: 'load' } }) && ok({ type: 'freight', to: 'b', act: cut }), 'plain ones pass');
      const bad: unknown[] = [null, 7, 'cut', { do: 'pay' }, { ...cut, amount: -5 }, { ...cut, amount: 0 }, { ...cut, amount: 1.5 }, { ...cut, amount: Number.NaN },
        { ...cut, amount: 1e9 }, { ...cut, amount: '350' }, { ...cut, id: '<b>' }, { ...cut, id: undefined }, { ...cut, dirty: 'yes' }];
      for (const act of bad) expect(!ok({ type: 'freight', to: 'b', act }), `the server let through ${JSON.stringify(act)}`);
      expect(!ok({ type: 'freight', to: '../x', act: cut }) && !ok({ type: 'freight', act: cut }), 'a bad address is refused');
      const state = (freightPallets: unknown) => validateClientMessage({ type: 'state', payload: {
        peerId: 'a', name: 'a', archetype: 'van', inVehicle: false, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, freightPallets, // synthetic fixture
      } });
      const kept = (r: ReturnType<typeof state>) => r.ok && r.msg.type === 'state' ? r.msg.payload.freightPallets : 'refused';
      expect(Array.isArray(kept(state([{ x: 1, y: 0, z: 2 }]))), 'pallet spots are passed on'); // synthetic fixture
      for (const spots of [[{ x: 1e9, y: 0, z: 0 }], Array(9).fill({ x: 0, y: 0, z: 0 }), 'x', [null]]) { // synthetic fixture
        expect(kept(state(spots)) === undefined, `bad pallet spots are dropped: ${JSON.stringify(spots)}`);
      }

      // over a relay there is no server: b's game checks for itself, and only listens to what is meant for it
      const a = room.join('a'), b = room.join('b');
      room.tick(0.4);
      const b0 = b.sim.career.cleanCash + b.sim.career.dirtyCash;
      for (const act of bad) room.click(a, (sim) => sim.roomSync.sendFreight('b', act as never));
      room.click(a, (sim) => sim.roomSync.sendFreight('c', cut as never));
      room.tick(0.4);
      expect(b.sim.career.cleanCash + b.sim.career.dirtyCash === b0, `b was paid $${b.sim.career.cleanCash + b.sim.career.dirtyCash - b0} for nothing`);
      // and a load ask with no job, or from far away, loads nothing
      room.click(b, (sim) => sim.roomSync.sendFreight('a', { do: 'load' }));
      room.tick(0.4);
      expect(!a.sim.items.some((i) => i.kind === 'freight_pallet' && i.inVehicleTrunkId), 'nothing was loaded');
    }),
  },
];
