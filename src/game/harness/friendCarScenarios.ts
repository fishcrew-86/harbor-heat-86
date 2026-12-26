import { validateClientMessage } from '../../../server/validators';
import { HARBOR_CITY } from '../data/harborCity';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleState } from '../data/types';
import { SavedSession } from '../sim/savedSession';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** The car a friend got out of (#25): it stands there for everyone, and stays theirs. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const scenario = (name: string, run: (room: CoopRoom) => void) => ({ name: `friend's car (#25): ${name}`, run: coop('server', run) as () => void });
const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const parked = (h: AgentHarness) => h.sim.friendCars.cars;
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));

/** At the wheel of their own car, in the open street away from every other parked car */
function drive(h: AgentHarness): VehicleState {
  const car = h.sim.getLocalVehicle() ?? h.sim.vehicles.find((v) => v.ownerId === me(h).id && !VEHICLE_ARCHETYPES[v.archetype].water)!;
  Object.assign(car, { driverId: me(h).id, speed: 0, yaw: 0 });
  car.pos = { ...car.pos, x: STREET.x, z: STREET.z - 14 };
  me(h).vehicleId = car.id;
  return car;
}

function onFoot(h: AgentHarness, x: number, z: number, yaw = 0): void {
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  me(h).vehicleId = null;
  h.cheatTeleport(x, z, 0, yaw);
}

export const friendCarScenarios: { name: string; run: () => void }[] = [
  scenario('it stays where they left it, for who joins later too, until they drive off or leave town', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const car = drive(a);
    room.tick(0.5);
    expect(!parked(b).some((v) => v.ownerId === 'a'), 'a is still driving it');
    a.press('enter_exit');
    room.tick(0.5);
    expect(!me(a).vehicleId, 'a should be out');
    const c = room.join('c', { delayMs: 40 });
    room.tick(0.5);
    for (const h of [b, c]) {
      const it = parked(h).find((v) => v.ownerId === 'a');
      expect(it && gap(it.pos, car.pos) < 0.1 && it.archetype === car.archetype && it.color === car.color, `${room.player(h).name} should see a's car`);
      expect(!h.sim.vehicles.some((v) => v.id === it.id), 'it is not one of their own');
    }
    a.press('enter_exit');
    room.tick(0.5);
    expect(me(a).vehicleId === car.id && !parked(b).some((v) => v.ownerId === 'a'), 'a drives it again: only that one is there');
    a.press('enter_exit');
    room.tick(0.5);
    room.leave(a);
    room.tick(0.3);
    expect(!parked(b).some((v) => v.ownerId === 'a'), 'gone with a');
  }),
  scenario('you walk around it and cannot take it', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    a.sim.setPlayerName('Vinnie');
    const car = drive(a);
    a.press('enter_exit');
    room.tick(0.5);
    me(b).activeSlot = 2; // nothing in hand to give Vinnie, who still stands there
    onFoot(b, car.pos.x + 3, car.pos.z, -Math.PI / 2);
    room.tick(1.5, [[b, { throttle: 1 }]]);
    const half = VEHICLE_ARCHETYPES[car.archetype].width / 2;
    expect(me(b).pos.x > car.pos.x + half && me(b).pos.x < car.pos.x + half + 1, `b should stop at its side, is ${(me(b).pos.x - car.pos.x).toFixed(2)} m from its middle`);
    expect(b.observe().prompt?.includes("Vinnie's"), `the prompt says "${b.observe().prompt}"`);
    for (const key of ['interact', 'enter_exit'] as const) {
      b.press(key);
      room.tick(0.3);
      expect(!me(b).vehicleId, `[${key}] must not get b in`);
    }
    expect(said(b, 'only Vinnie can drive it') && !car.driverId, 'and b is told');
  }),
  scenario('it is still there after its owner reloads the page', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const session = room.click(a, (sim) => new SavedSession(sim));
    room.click(a, () => session.start());
    drive(a);
    a.press('enter_exit');
    room.tick(0.5);
    const was = { ...parked(b).find((v) => v.ownerId === 'a')!.pos };
    room.click(a, () => session.leave());
    room.recount(a);
    const again = room.join('a', { delayMs: 40, storage: room.leave(a) });
    room.click(again, (sim) => new SavedSession(sim).start());
    room.recount(again);
    room.tick(0.5);
    const now = parked(b).find((v) => v.ownerId === 'a');
    expect(now && gap(now.pos, was) < 0.5, `it should still be there, it is ${now ? `${gap(now.pos, was).toFixed(1)} m off` : 'gone'}`);
  }),
  {
    name: "friend's car (#25): the server passes on a sound one and drops a broken one",
    run: () => {
      const pos = { ...STREET, y: 0 };
      const state = { peerId: 'a', name: 'A', archetype: 'sedan', inVehicle: false, pos, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0 };
      const car = { archetype: 'van', pos, yaw: 1, pitch: 0, roll: 0, color: 255, accent: 0, ram: true };
      const sent = (what: unknown) => {
        const res = validateClientMessage({ type: 'state', payload: { ...state, parked: what } });
        expect(res.ok && res.msg.type === 'state', 'the player themselves always gets through');
        return res.msg.payload.parked;
      };
      expect(sent(car)?.archetype === 'van' && sent(car)?.ram === true, 'a sound one');
      for (const bad of [null, 'van', { ...car, pos: null }, { ...car, yaw: NaN }, { ...car, color: -1 }, { ...car, archetype: '<b>' }]) expect(!sent(bad), `got through: ${JSON.stringify(bad)}`);
    },
  },
];
