import { deliverFixture } from './storeFixture';
import { readFileSync } from 'node:fs';
import { HOLD_UP, walletCash } from '../data/civilianConfig';
import { pedestrianCrossings } from '../data/streetLayout';
import type { AgentState, ItemEntity, PlayerInput } from '../data/types';
import { castRay } from '../sim/ballistics';
import { createPopulation, type Pedestrian } from '../sim/pedestrians';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';

/** Street hold-ups (#380): rob pedestrians at gunpoint for Dirty Cash. Run with the rest in scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const AIM: Partial<PlayerInput> = { aim: true };
/** Read fresh each time: the simulation changes it between checks */
const stateOf = (p: Pedestrian): Pedestrian['state'] => p.state;

/** On foot with the 9mm in hand, masked unless told otherwise, and `count` people in town */
function armed(h: AgentHarness, { masked = true, count = 1 } = {}): AgentState {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  const me = h.sim.getLocalAgent();
  for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
  me.activeSlot = 0;
  me.pitch = 0;
  h.sim.career.dirtyCash = 100_000;
  h.sim.career.heat = 0;
  deliverFixture(h.sim, `sidearm`);
  me.activeSlot = me.slots.findIndex((id) => h.sim.items.find((i) => i.id === id)?.kind === 'sidearm');
  me.masked = masked;
  h.sim.population = createPopulation(JSON.parse(readFileSync(navFile, 'utf8')), pedestrianCrossings(h.sim.city), count);
  return me;
}

/**
 * Puts the player `metres` behind someone standing on their own patch of pavement, facing their back, with a clear
 * line between and pavement under the player too, so the person can run and the aim is not blocked.
 */
function standAhead(h: AgentHarness, metres: number, index = 0): Pedestrian {
  const pop = h.sim.population!, me = h.sim.getLocalAgent();
  const person = pop.people[index];
  // they may be halfway over a crossing: let them reach the pavement first
  for (let i = 0; i < 60 && !pop.onPavement(person.pos.x, person.pos.z); i++) h.wait(0.5);
  const spot = { ...person.pos };
  // a parked car beside them would shove the player back and take the [E] press
  const parked = h.sim.vehicles.filter((v) => !v.driverId && Math.hypot(v.pos.x - spot.x, v.pos.z - spot.z) < 10);
  for (const v of parked) h.sim.vehicles.splice(h.sim.vehicles.indexOf(v), 1);
  const rays = { colliders: h.sim.staticColliders, vehicles: h.sim.vehicles, agents: [], ignoreAgentId: null };
  for (let i = 0; i < 16; i++) {
    const yaw = (i * Math.PI) / 8, dx = Math.sin(yaw), dz = Math.cos(yaw);
    const x = spot.x - dx * metres, z = spot.z - dz * metres;
    if (!pop.onPavement(x, z)) continue;
    const from = { x, y: spot.y + 1.4, z };
    if (castRay(rays, from, { x: dx, y: -0.2 / metres, z: dz }, metres).kind !== 'none') continue;
    pop.place(person.id, spot, 10);
    person.yaw = yaw;
    me.pos = { x, y: spot.y, z };
    me.vel = { x: 0, y: 0, z: 0 };
    me.yaw = yaw;
    return person;
  }
  throw new Error(`nowhere to stand ${metres} m behind person ${index}`);
}

const wallets = (h: AgentHarness): ItemEntity[] => h.sim.items.filter((i) => i.kind === 'cash_dirty' && !i.consumed && !i.holderId);

/** [E] held on them for `sec`, keeping the gun up */
function takeWallet(h: AgentHarness, sec = HOLD_UP.takeSec + 0.1): void {
  h.wait(1 / 60, { ...AIM, interact: true, interactHeld: true });
  h.wait(sec, { ...AIM, interactHeld: true });
}

export const holdUpScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'hold-ups (#380): masked with a gun, aiming holds someone up and [E] takes their wallet as Dirty Cash, for Heat',
    run: (h) => {
      const me = armed(h);
      const person = standAhead(h, 2.5);
      h.wait(0.2, AIM);
      expect(stateOf(person) === 'heldUp', `aiming at them should hold them up, but they are ${stateOf(person)}`);
      const facing = Math.cos(person.yaw - Math.atan2(me.pos.x - person.pos.x, me.pos.z - person.pos.z));
      expect(facing > 0.99, 'they should turn to face the gun');
      expect(h.sim.getSnapshot().contextPrompt?.includes('take their wallet'), 'the prompt should offer the wallet');

      // letting go of [E] early takes nothing
      takeWallet(h, 0.5);
      h.wait(0.1, AIM);
      expect(!wallets(h).length && stateOf(person) === 'heldUp', 'letting go early should take nothing and keep them held up');

      takeWallet(h);
      const [wallet] = wallets(h);
      const paid = walletCash(person.id);
      expect(wallet?.value === paid, `a $${walletCash(person.id)} wallet should drop, got ${wallet?.value}`);
      expect(person.robbed && stateOf(person) !== 'heldUp', 'once robbed they should stop being held up');
      expect(h.sim.career.heat > 0, 'an armed robbery should add Heat');
      expect(person.call, 'they should phone it in once clear');

      const from = { ...person.pos };
      h.wait(1.5);
      expect(Math.hypot(person.pos.x - from.x, person.pos.z - from.z) > 3, 'they should run off');

      // the wallet joins dirty cash already in your hands
      const before = h.sim.career.dirtyCash;
      h.press('interact');
      const held = h.sim.items.find((i) => i.kind === 'cash_dirty' && i.holderId === me.id && !i.consumed);
      expect(held?.value === paid, 'picking it up should put the wallet in your hands');
      const second = { ...wallet, id: 'wallet_test', value: 90, holderId: null, consumed: false, pos: { ...me.pos } };
      h.sim.items.push(second);
      h.press('interact');
      expect(held.value === paid + 90 && second.consumed, 'a second wallet should merge into the bundle in hand');
      expect(me.slots.filter((id) => h.sim.items.find((i) => i.id === id)?.kind === 'cash_dirty').length === 1, 'one bundle, one slot');
      expect(h.sim.career.dirtyCash === before, 'picked-up cash stays physical until stashed');

      // with every slot taken (gun, cash, something else), a wallet still joins the cash in hand
      const extra = { ...second, id: 'hands_full_test', kind: 'cyber_stash' as const, value: 1, holderId: me.id, consumed: false };
      h.sim.items.push(extra);
      me.slots[me.slots.indexOf(null)] = extra.id;
      expect(!me.slots.includes(null), 'all three hand slots should be full');
      const third = { ...second, id: 'wallet_full_hands', value: 120, holderId: null, consumed: false, pos: { x: me.pos.x + 0.8, y: me.pos.y, z: me.pos.z } };
      h.sim.items.push(third);
      const had = held.value;
      h.press('interact');
      expect(third.consumed && held.value === had + 120, 'with full hands the $120 wallet should merge into the bundle, which is now $' + held.value);
    },
  },
  {
    name: 'hold-ups (#380): unmasked or unarmed nothing happens, and nobody is robbed twice',
    run: (h) => {
      const me = armed(h, { masked: false });
      const person = standAhead(h, 2.5);
      h.wait(0.3, AIM);
      expect(stateOf(person) !== 'heldUp', 'unmasked, aiming should not start a hold-up');
      expect(h.sim.sandbox.eventLog.some((e) => e.text.includes('mask')), 'a hint should say to put the mask on');

      me.masked = true;
      me.activeSlot = me.slots.indexOf(null);
      h.wait(0.3, AIM);
      expect(stateOf(person) !== 'heldUp', 'with no gun in hand, nothing should happen');

      me.activeSlot = me.slots.findIndex((id) => h.sim.items.find((i) => i.id === id)?.kind === 'sidearm');
      h.wait(0.2, AIM);
      takeWallet(h);
      expect(wallets(h).length === 1 && person.robbed, 'the first robbery should pay');

      const made = () => h.sim.items.filter((i) => i.kind === 'cash_dirty').length;
      const before = made();
      standAhead(h, 2.5);
      h.wait(0.3, AIM);
      expect(stateOf(person) !== 'heldUp', 'someone already robbed should run, not freeze');
      takeWallet(h);
      expect(made() === before, 'they should not hand over a second wallet');
    },
  },
  {
    name: 'hold-ups (#380): lowering the gun or walking off lets them run without paying',
    run: (h) => {
      const me = armed(h, { count: 2 });
      const first = standAhead(h, 5);
      h.wait(0.2, AIM);
      expect(stateOf(first) === 'heldUp', 'aiming should hold them up');
      h.wait(HOLD_UP.coverSec - 0.5);
      expect(stateOf(first) === 'heldUp', 'a moment with the gun down should not free them yet');
      h.wait(1);
      expect(stateOf(first) !== 'heldUp' && !first.robbed && !wallets(h).length, 'with the gun down they should run without paying');

      const second = standAhead(h, 2.5, 1);
      h.wait(0.2, AIM);
      expect(stateOf(second) === 'heldUp', 'aiming should hold up the second person');
      me.pos = { x: me.pos.x - Math.sin(me.yaw) * 10, y: me.pos.y, z: me.pos.z - Math.cos(me.yaw) * 10 };
      h.wait(0.1);
      expect(stateOf(second) !== 'heldUp' && !wallets(h).length, 'walking off should let them go without paying');
      expect(h.sim.career.heat === 0, 'a hold-up that took nothing adds no Heat yet');
    },
  },
];
