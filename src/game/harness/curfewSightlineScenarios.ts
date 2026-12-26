import type { Vec3 } from '../data/types';
import type { AgentHarness } from './agentHarness';
import type { ViewPose } from '../sim/patrolSightline';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** A chase camera 8 m behind and 4.3 m above the car, looking toward `to` (Alt free-look swung round to it). */
function chaseLookingAt(car: Vec3, to: Vec3): ViewPose {
  const dx = to.x - car.x, dz = to.z - car.z, d = Math.hypot(dx, dz);
  const fx = dx / d, fz = dz / d;
  const origin = { x: car.x - fx * 8, y: car.y + 4.3, z: car.z - fz * 8 };
  const ax = car.x + fx * 4 - origin.x, ay = car.y - 0.5 - origin.y, az = car.z + fz * 4 - origin.z;
  const n = Math.hypot(ax, ay, az);
  return { origin, dir: { x: ax / n, y: ay / n, z: az / n } };
}

/** Night (22:00) and dawn (05:00) on the 360 s test day. */
const NIGHT_SEC = 240, DAWN_SEC = 345;

function setClock(h: AgentHarness, sec: number) {
  h.sim.career.dayTimeSec = sec;
  h.sim.townClock.timeSec = sec;
}

/** The player's sedan on the straight avenue 95 m from the east police post, facing away from it. */
function stage(h: AgentHarness) {
  const post = h.sim.city.spawns.find((p) => p.kind === 'police_cruiser' && p.id === 'spawn_police_2')!;
  const at = { x: post.x, y: post.baseY, z: post.z - 95 };
  const away = Math.atan2(at.x - post.x, at.z - post.z);
  h.cheatTeleport(at.x, at.z, at.y, away);
  const postPt = { x: post.x, y: post.baseY, z: post.z };
  const patrol = () => h.sim.vehicles.find((v) => v.id === `curfew_${post.id}`) ?? null;
  return { post: postPt, at, away, patrol };
}

export const curfewSightlineScenarios = [
  {
    name: 'curfew sightline (#435): never spawns a night patrol at a post the chase camera is looking at',
    run: (h: AgentHarness) => {
      const s = h.sim;
      const { post, at, away, patrol } = stage(h);
      expect(!patrol(), 'no patrol before the night shift');
      // The car faces away, so its facing alone says the post is out of sight; the camera is swung back onto it.
      s.viewProbe = () => chaseLookingAt(s.getLocalAgent().pos, post);
      setClock(h, NIGHT_SEC);
      for (let i = 0; i < 6; i++) {
        h.cheatTeleport(at.x, at.z, at.y, away);
        h.wait(1);
        expect(!patrol(), `patrol spawned on screen at the post (${i + 1} s into the shift)`);
      }
      // Camera eased back behind the car, looking away from the post: the patrol comes on duty unseen.
      s.viewProbe = () => chaseLookingAt(s.getLocalAgent().pos, { x: 2 * at.x - post.x, y: at.y, z: 2 * at.z - post.z });
      h.wait(2.2);
      expect(patrol(), 'patrol never came on duty with the camera looking away');
    },
  },
  {
    name: 'curfew sightline (#435): never retires a patrol at dawn while the chase camera is on it',
    run: (h: AgentHarness) => {
      const s = h.sim;
      const { at, away, patrol } = stage(h);
      setClock(h, NIGHT_SEC);
      h.wait(3);
      const car = patrol();
      expect(car, 'patrol on duty at night with the player looking away');
      const me = s.getLocalAgent();
      // Dawn, the patrol parked 106 m up the open avenue behind the player, the camera swung back onto it.
      const park = () => {
        car.pos = { x: at.x, y: at.y, z: at.z + 106 };
        car.vel = { x: 0, y: 0, z: 0 };
        car.speed = 0;
        h.cheatTeleport(at.x, at.z, at.y, away);
      };
      s.viewProbe = () => chaseLookingAt(me.pos, car.pos);
      setClock(h, DAWN_SEC);
      for (let i = 0; i < 4; i++) {
        park();
        h.wait(1);
        expect(patrol() === car, `patrol vanished on screen at dawn (${i + 1} s)`);
      }
      // The camera back behind the car: the patrol goes off duty unseen.
      s.viewProbe = () => chaseLookingAt(me.pos, { x: me.pos.x, y: me.pos.y, z: me.pos.z - 50 });
      park();
      h.wait(1.2);
      expect(!patrol(), 'patrol stayed on duty at dawn with the camera looking away');
    },
  },
];
