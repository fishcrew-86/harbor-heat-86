import { validateClientMessage } from '../../../server/validators';
import { radioFrom } from '../audio/radioNearby';
import { HARBOR_CITY } from '../data/harborCity';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { Vec3, VehicleState } from '../data/types';
import { HEARD_M } from '../sim/carRadio';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** A friend's parked car plays its radio on for you too, as your own does (#757, #708, #659) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const scenario = (name: string, run: (room: CoopRoom) => void) => ({ name: `friend's radio (#757): ${name}`, run: coop('server', run) as () => void });
const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const heard = (h: AgentHarness) => h.sim.carRadio.outside();

/** At the wheel of their own car, in the open street, its radio on a station */
function drive(h: AgentHarness): VehicleState {
  const car = h.sim.getLocalVehicle() ?? h.sim.vehicles.find((v) => v.ownerId === me(h).id && !VEHICLE_ARCHETYPES[v.archetype].water)!;
  Object.assign(car, { driverId: me(h).id, speed: 0, yaw: 0 });
  car.pos = { ...car.pos, x: STREET.x, z: STREET.z - 14 };
  me(h).vehicleId = car.id;
  me(h).insideBuildingId = null;
  while (h.sim.carRadio.now()!.setting === 'off') h.press('radio_next');
  return car;
}

/** On foot this far east of a spot, with none of their own cars near enough to be heard */
function standBy(h: AgentHarness, at: Vec3, m: number): void {
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  me(h).vehicleId = null;
  for (const v of h.sim.vehicles) if (!v.driverId) v.pos = { ...v.pos, x: v.pos.x + 200 };
  h.cheatTeleport(at.x + m, at.z, 0, 0);
}

const levelAt = (h: AgentHarness, pos: Vec3) => radioFrom(pos, { position: me(h).pos, rightX: 1, rightZ: 0, walled: false }).level;

export const friendRadioScenarios: { name: string; run: () => void }[] = [
  scenario("b hears a's parked radio from where the car stands, fading with distance", (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const car = drive(a);
    standBy(b, car.pos, 3);
    room.tick(0.5);
    expect(heard(b)?.from === 'a', `while a drives b hears a's car, got ${heard(b)?.from}`);
    a.press('enter_exit');
    room.tick(0.5);
    expect(!me(a).vehicleId, 'a should be out');
    const own = a.sim.carRadio.outside()!;
    const near = heard(b);
    expect(near?.from === 'parked_a', `b should hear a's parked car, got ${near?.from}`);
    expect(Math.hypot(near.pos.x - car.pos.x, near.pos.z - car.pos.z) < 0.1, 'from the car, not from a');
    expect(near.setting === car.radio && near.setting === own.setting, `b hears ${near.setting}, a hears ${own.setting}`);
    expect(Math.abs(near.sec - own.sec) < 0.5, `the same moment of the song: b ${near.sec}, a ${own.sec}`);
    const levels = [3, 12, HEARD_M - 2].map((m) => {
      standBy(b, car.pos, m);
      room.tick(0.2);
      const it = heard(b);
      expect(it?.from === 'parked_a', `at ${m} m b should still hear it`);
      return levelAt(b, it.pos);
    });
    expect(levels[0] > levels[1] && levels[1] > levels[2] && levels[2] > 0, `it should fade with distance: ${levels.map((l) => l.toFixed(3)).join(', ')}`);
    standBy(b, car.pos, HEARD_M + 2);
    room.tick(0.2);
    expect(heard(b) === null, 'out of earshot it is gone');
  }),
  scenario('it plays on however far a walks, and stops when a turns it off, the car is off, or a drives away', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const car = drive(a);
    a.press('enter_exit');
    standBy(b, car.pos, 4);
    room.tick(0.5);
    expect(heard(b)?.from === 'parked_a', 'b hears it at first');
    a.cheatTeleport(car.pos.x - 100, car.pos.z, 0, 0);
    room.tick(1);
    expect(heard(b)?.from === 'parked_a', `a is 100 m off, but b by the car still hears it, got ${heard(b)?.from}`);
    expect(a.sim.carRadio.outside() === null, 'a is too far off to hear it');
    a.cheatTeleport(car.pos.x - 2, car.pos.z, 0, 0);
    room.tick(0.3);
    expect(a.sim.carRadio.outside()?.from === car.id && heard(b)?.from === 'parked_a', 'back by the car a hears it too: it never stopped');

    a.cheatTeleport(car.pos.x - 2.5, car.pos.z, 0, 0);
    room.tick(0.2);
    a.press('enter_exit');
    room.tick(0.3);
    expect(me(a).vehicleId === car.id, 'a is back in');
    while (a.sim.carRadio.now()!.setting !== 'off') a.press('radio_next');
    a.press('enter_exit');
    room.tick(0.5);
    expect(!me(a).vehicleId && heard(b) === null, `turned off, b hears ${heard(b)?.from}`);

    a.press('enter_exit');
    room.tick(0.3);
    a.press('radio_next');
    a.press('enter_exit');
    room.tick(0.5);
    expect(heard(b)?.from === 'parked_a', 'back on, b hears it again');
    car.disabled = true;
    room.tick(0.5);
    expect(heard(b) === null && a.sim.carRadio.outside() === null, 'the car is off (wrecked): it is over for both');
    car.disabled = false;
    room.tick(0.5);
    expect(heard(b) === null, 'and it does not start again by itself');

    a.cheatTeleport(car.pos.x - 2.5, car.pos.z, 0, 0);
    room.tick(0.2);
    a.press('enter_exit');
    room.tick(0.3);
    expect(me(a).vehicleId === car.id, 'a gets in again');
    a.press('enter_exit');
    room.tick(0.5);
    expect(heard(b)?.from === 'parked_a', 'out again: it plays');
    a.press('enter_exit');
    room.tick(0.3);
    expect(me(a).vehicleId === car.id, 'a gets in to drive off');
    room.tick(6, [[a, { throttle: 1 }]]);
    const gone = Math.hypot(car.pos.x - me(b).pos.x, car.pos.z - me(b).pos.z);
    expect(gone > HEARD_M, `a should have driven off, is ${gone.toFixed(1)} m away`);
    expect(heard(b) === null, `driven away, b still hears ${heard(b)?.from}`);
  }),
  scenario("a ride in a friend's car turns off the one you left, and getting out doesn't start it again", (room) => {
    const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 40 }));
    const car = drive(a);
    standBy(c, car.pos, 3);
    a.press('enter_exit');
    const taxi = drive(b);
    taxi.pos = { ...taxi.pos, x: car.pos.x - 6 };
    while (b.sim.carRadio.now()!.setting !== 'off') b.press('radio_next');
    room.tick(0.5);
    expect(heard(c)?.from === 'parked_a', `c hears a's parked car at first, got ${heard(c)?.from}`);
    a.cheatTeleport(taxi.pos.x - 2, taxi.pos.z, 0, 0);
    room.tick(0.2);
    a.press('interact');
    room.tick(0.5);
    expect(a.sim.rideAlong.ride, `a should be aboard b's car, the prompt says "${a.observe().prompt}"`);
    expect(heard(c) === null, 'a got into another car: the one they left is off');
    a.press('interact');
    room.tick(0.5);
    expect(!a.sim.rideAlong.ride && !me(a).vehicleId, 'a should be out again');
    expect(a.sim.carRadio.outside() === null && heard(c) === null, `it must stay off: a hears ${a.sim.carRadio.outside()?.from}, c hears ${heard(c)?.from}`);
  }),
  {
    name: "friend's radio (#757): the server passes on a parked car's radio and drops a broken one",
    run: () => {
      const pos = { ...STREET, y: 0 };
      const state = { peerId: 'a', name: 'A', archetype: 'sedan', inVehicle: false, pos, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0 };
      const car = { archetype: 'van', pos, yaw: 1, pitch: 0, roll: 0, color: 255, accent: 0, ram: true };
      const sent = (radio: unknown) => {
        const res = validateClientMessage({ type: 'state', payload: { ...state, parked: { ...car, radio } } });
        expect(res.ok && res.msg.type === 'state' && res.msg.payload.parked?.archetype === 'van', 'the car always gets through');
        return res.msg.payload.parked.radio;
      };
      const good = sent({ setting: 'rock', sec: 1234.5 });
      expect(good?.setting === 'rock' && good.sec === 1234.5, 'a sound radio should pass');
      for (const bad of [null, 'rock', { setting: '<b>', sec: 1 }, { setting: 'rock', sec: NaN }, { setting: 'rock', sec: -1 }, { setting: 'rock' }, { sec: 3 }, { setting: 'x'.repeat(80), sec: 1 }]) {
        expect(sent(bad) === undefined, `got through: ${JSON.stringify(bad)}`);
      }
    },
  },
];
