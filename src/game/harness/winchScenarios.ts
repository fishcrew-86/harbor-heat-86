import type { Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { buildSolidColliders, dist3D, normalizeAngle, type SolidBox } from '../sim/math';
import { stepVehiclePhysics } from '../sim/vehiclePhysics';
import {
  CABLE_M, fixedHook, hookOn, hookTaken, letGo, looseHook, newWinch, pulleyOf, stepLifted, stepWinch, takeHook, vehicleHook, walkHook,
  type HookPoint, type WinchEvent,
} from '../sim/winch';
import type { AgentHarness } from './agentHarness';

const DT = 1 / 60;
const IDLE = { throttle: 0, steer: 0, handbrake: false, shiftUp: false, shiftDown: false, recover: false, flightPitch: 0 };

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** A box truck standing in for the tow truck on the open road where the player's own car starts */
function yard(h: AgentHarness) {
  const mine = h.sim.getLocalVehicle()!;
  const make = (id: string, archetype: VehicleState['archetype'], back: number, side = 0, turn = 0): VehicleState => {
    const v = structuredClone(mine), { maxHealth } = VEHICLE_ARCHETYPES[archetype];
    const fx = Math.sin(mine.yaw), fz = Math.cos(mine.yaw);
    return Object.assign(v, {
      id, archetype, label: id, driverId: null, trunkSlots: [], cargoMassKg: 0, hasRamBumper: false, yaw: mine.yaw + turn, health: maxHealth, maxHealth, disabled: false,
      pos: { x: mine.pos.x - fx * back + fz * side, y: mine.pos.y, z: mine.pos.z - fz * back - fx * side },
      vel: { x: 0, y: 0, z: 0 }, yawVel: 0, speed: 0,
    });
  };
  const truck = make('tow', 'truck', 0), winch = newWinch(), walls: SolidBox[] = buildSolidColliders(h.sim.city), events: WinchEvent[] = [];
  let fastest = 0;
  const run = (seconds: number, point: HookPoint | null, drive: Partial<typeof IDLE> = {}, others: VehicleState[] = [], each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const was = { ...truck.vel }, cars = [truck, ...others];
      stepVehiclePhysics(truck, { ...IDLE, ...drive }, h.sim.city, walls, DT, false);
      const up = winch.mode === 'lifted' ? point?.lift : undefined;
      for (const v of others) if (v !== up?.car) stepVehiclePhysics(v, { ...IDLE, towed: winch.mode === 'hooked' }, h.sim.city, walls, DT, false);
      if (up) stepLifted(winch, truck, was, up, h.sim.city, walls, DT);
      const event = stepWinch(winch, truck, point, drive.handbrake ?? false, DT);
      if (event) events.push(event);
      for (const v of cars) {
        expect([v.pos.x, v.pos.y, v.pos.z, v.yaw, v.vel.x, v.vel.z].every(Number.isFinite), `${v.id} went to ${JSON.stringify(v.pos)}`);
        fastest = Math.max(fastest, Math.hypot(v.vel.x, v.vel.z));
      }
      each?.();
    }
  };
  const hook = (point: HookPoint) => {
    expect(takeHook(winch, 'me'), 'the hook should come off the truck');
    expect(hookOn(winch, truck, point), `the cable should reach ${point.label}`);
  };
  return { truck, winch, make, run, hook, events, fastest: () => fastest };
}

const moved = (v: { pos: Vec3 }, from: Vec3) => Math.hypot(v.pos.x - from.x, v.pos.z - from.z);

export const scenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'winch (#865): the hook walks out to the end of its cable, holds you there, and winds itself home when dropped',
    run: (h) => {
      const { truck, winch, run, events } = yard(h);
      expect(takeHook(winch, 'me') && !takeHook(winch, 'friend'), 'one person at a time can hold the hook');
      const away = { x: -Math.sin(truck.yaw), z: -Math.cos(truck.yaw) }, me = { ...truck.pos };
      let last = 0;
      for (let i = 0; i < 25 / DT; i++) {
        me.x += away.x * 2 * DT;
        me.z += away.z * 2 * DT;
        walkHook(winch, truck, me);
        const d = dist3D(pulleyOf(truck), { ...me, y: me.y + 1 });
        expect(d <= CABLE_M + 0.01, `the cable let you ${d.toFixed(1)} m away`);
        expect(i === 0 || Math.abs(d - last) < 0.1, 'the end of the cable should hold you, not throw you back');
        last = d;
      }
      expect(last > CABLE_M - 0.05 && winch.out > CABLE_M - 0.05, `all ${CABLE_M} m should be out, not ${winch.out.toFixed(1)}`);
      const far = fixedHook('far', 'a post', { x: me.x + away.x * 5, y: me.y, z: me.z + away.z * 5 });
      expect(!hookOn(winch, truck, far) && winch.mode === 'held', 'a post out of reach should not take the hook');
      letGo(winch);
      run(4, null);
      expect(winch.out === 0 && winch.by === undefined && events.join() === 'home', 'a dropped hook should wind itself home');
    },
  },
  {
    name: 'winch (#865): a dead car is reeled in from the side, lifted, towed round corners and set down whole',
    run: (h) => {
      const { truck, winch, make, run, hook, events, fastest } = yard(h);
      const car = make('wreck', 'sedan', 13, -3, -0.9);
      Object.assign(car, { health: 0, disabled: true });
      const point = vehicleHook(car, 1), stood = { ...truck.pos }, stoodYaw = truck.yaw;
      hook(point);
      expect(!hookOn(newWinch(), truck, point) && hookTaken([winch], point.id) && !hookTaken([winch], vehicleHook(car, -1).id), 'only one hook goes on each end');
      run(1, point, { handbrake: true }, [car]);
      const lay = { ...car.pos };
      expect(moved(car, lay) < 0.05, 'a slack cable should not move anything');
      winch.reel = 1;
      let seconds = 0;
      while (winch.mode === 'hooked' && seconds < 20) { run(0.25, point, { handbrake: true }, [car]); seconds += 0.25; }
      expect(events.join() === 'lifted', `the car should be on the lift, not "${events.join()}" after ${seconds} s`);
      expect(seconds > 4 && seconds < 14, `reeling it in took ${seconds} s`);
      expect(moved(truck, stood) < 0.3, `the braked truck slid ${moved(truck, stood).toFixed(1)} m`);
      run(2, point, { handbrake: true }, [car]);
      expect(vehicleHook(car, 1).at().y - truck.pos.y > 0.75 && winch.raised === 1, 'its nose should be up in the air');
      let gap = 0;
      const pace = (n: number, steer: number) => run(n, point, { throttle: 0.7, steer }, [car], () => { gap = Math.max(gap, dist3D(vehicleHook(car, 1).at(), pulleyOf(truck))); });
      const from = { ...truck.pos };
      pace(1.6, 0); pace(0.9, 0.5); pace(0.9, -0.5);
      expect(moved(truck, from) > 12, `it only got ${moved(truck, from).toFixed(0)} m with the car on`);
      expect(gap < 2, `the car came ${gap.toFixed(1)} m away from the lift`);
      expect(Math.abs(normalizeAngle(car.yaw - truck.yaw)) < 1.2, 'the car should follow behind');
      expect(fastest() < 20, `something was flung at ${fastest().toFixed(0)} m/s`);
      // the truck is put back on the road somewhere else, as after a splash
      run(1, point, { handbrake: true }, [car]);
      truck.pos = { ...from };
      truck.yaw = stoodYaw;
      Object.assign(truck.vel, { x: 0, z: 0 });
      run(0.1, point, { handbrake: true }, [car]);
      expect(dist3D(vehicleHook(car, 1).at(), pulleyOf(truck)) < 2 && Math.abs(normalizeAngle(car.yaw - truck.yaw)) < 0.1, 'the car should go with a truck that is put back');
      run(2, point, { handbrake: true }, [car]);
      letGo(winch);
      run(3, null, { handbrake: true }, [car]);
      expect(Math.abs(car.pitch) < 0.05 && Math.abs(car.pos.y - truck.pos.y) < 0.3 && car.trunkSlots.length === 0, `it should stand on its wheels again (pitch ${car.pitch.toFixed(2)})`);
    },
  },
  {
    name: 'winch (#865): a load slows the truck down, and a heavier one slows it more',
    run: (h) => {
      const reached = [null, 'coupe', 'garbage_truck'].map((kind) => {
        const { truck, winch, make, run, hook } = yard(h);
        if (!kind) { run(3, null, { throttle: 1 }); return truck.speed; }
        const car = make('load', kind as 'coupe', 9), point = vehicleHook(car, 1);
        hook(point);
        winch.reel = 1;
        run(9, point, { handbrake: true }, [car]);
        expect(winch.mode === 'lifted', `the ${kind} should be on the lift`);
        run(3, point, { throttle: 1 }, [car]);
        return truck.speed;
      });
      expect(reached[0] > reached[1] + 1 && reached[1] > reached[2] + 1 && reached[2] > 4, `after 3 s: ${reached.map((s) => s.toFixed(1)).join(', ')} m/s`);
    },
  },
  {
    name: 'winch (#865): hooked to something fixed, a braked truck strains and a free one pulls itself along',
    run: (h) => {
      const { truck, winch, run, hook, events } = yard(h);
      const p = pulleyOf(truck), post = fixedHook('post', 'a post', { x: p.x - Math.sin(truck.yaw) * 10, y: truck.pos.y + 0.5, z: p.z - Math.cos(truck.yaw) * 10 });
      hook(post);
      winch.reel = 1;
      const from = { ...truck.pos };
      run(5, post);
      expect(moved(truck, from) > 3, `a truck out of gear should be drawn to the post, not ${moved(truck, from).toFixed(1)} m`);
      winch.reel = 0;
      const now = { ...truck.pos };
      let most = 0;
      run(5, post, { throttle: 1 }, [], () => { most = Math.max(most, winch.pull); });
      expect(moved(truck, now) < 1.5 && winch.mode === 'hooked' && most > 10 && winch.strain < 0.1, `full gas on a tight cable: moved ${moved(truck, now).toFixed(1)} m at ${most.toFixed(0)} kN`);
      expect(events.length === 0, 'nothing should have let go');
    },
  },
  {
    name: 'winch (#865): a snagged cable strains before it lets go, and flings nothing',
    run: (h) => {
      const { truck, winch, run, hook, events } = yard(h);
      const p = pulleyOf(truck), post = fixedHook('post', 'a post', { ...p, y: truck.pos.y + 0.5 });
      hook(post);
      winch.out = 8;
      truck.cargoMassKg = 960;
      Object.assign(truck.vel, { x: Math.sin(truck.yaw) * 17, z: Math.cos(truck.yaw) * 17 });
      let warned = 0, quickest = 0;
      run(3, post, { throttle: 1 }, [], () => {
        if (winch.strain > 0) warned += DT;
        quickest = Math.max(quickest, -truck.speed);
      });
      expect(events[0] === 'let_go', 'at full speed with a full load it should let go');
      expect(warned > 0.25, `it strained for only ${warned.toFixed(2)} s first`);
      expect(quickest < 1, `the truck was thrown back at ${quickest.toFixed(1)} m/s`);
    },
  },
  {
    name: 'winch (#865): loose things are dragged along on the cable, and let out again',
    run: (h) => {
      const { truck, winch, run, hook } = yard(h);
      const p = pulleyOf(truck), bin = { pos: { x: p.x - Math.sin(truck.yaw) * 6, y: truck.pos.y, z: p.z - Math.cos(truck.yaw) * 6 }, vel: { x: 0, y: 0, z: 0 } };
      const point = looseHook('bin', 'a bin', bin, 0.3);
      const slide = () => {
        const speed = Math.hypot(bin.vel.x, bin.vel.z), keep = speed > 0 ? Math.max(0, speed - 6 * DT) / speed : 0;
        bin.vel.x *= keep; bin.vel.z *= keep;
        bin.pos.x += bin.vel.x * DT; bin.pos.z += bin.vel.z * DT;
      };
      hook(point);
      winch.reel = 1;
      run(5, point, { handbrake: true }, [], slide);
      const near = moved(bin, pulleyOf(truck));
      expect(near < 2 && winch.mode === 'hooked', `the bin should be at the truck's tail, not ${near.toFixed(1)} m off`);
      winch.reel = -1;
      run(2, point, { throttle: 0.5 }, [], slide);
      winch.reel = 0;
      run(2, point, { throttle: 0.5 }, [], slide);
      const d = moved(bin, pulleyOf(truck));
      expect(d > 3 && d < winch.out + 0.6 && winch.mode === 'hooked', `it should follow on ${winch.out.toFixed(1)} m of cable, not ${d.toFixed(1)}`);
      run(DT, null);
      expect(!hookTaken([winch], 'bin'), 'when what it held is gone, the hook should come home');
    },
  },
];
