import { validateClientMessage } from '../../../server/validators';
import type { Vec3, VehicleArchetypeId } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { driverAt, reachesDriver, THROUGH_METAL } from '../sim/driverHit';

/** Bullets that hit whoever drives (#750): glass lets them through, metal takes some off, the engine stops them */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const KINDS = Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[];
/** The engine between the grille and the driver (the garbage truck's is under the cab) */
const NOSED = KINDS.filter((k) => !['boat', 'exotic', 'garbage_truck'].includes(k));

/** A point of the car itself, not of the map: metres from its middle, x to its left, z forward */
const spot = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** From one point of the car to another, as the car has them (x to its left, z forward), wherever it stands and however it is turned */
function through(archetype: VehicleArchetypeId, from: Vec3, to: Vec3): number[] {
  return [0, 0.9, 2.6, -1.7].map((yaw) => {
    const pos = spot(40, 3, -25), c = Math.cos(yaw), s = Math.sin(yaw);
    const world = (p: Vec3) => ({ x: pos.x + p.x * c + p.z * s, y: pos.y + p.y, z: pos.z - p.x * s + p.z * c });
    const a = world(from), b = world(to), d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, far = Math.hypot(d.x, d.y, d.z);
    return reachesDriver(a, { x: d.x / far, y: d.y / far, z: d.z / far }, { archetype, pos, yaw });
  });
}
const all = (got: number[], want: number, what: string) => expect(got.every((g) => g === want), `${what}: ${want} of the bullet should reach the driver, not ${got.join()}`);

export const driverHitScenarios: { name: string; run: () => void }[] = [
  {
    name: 'driver hit (#750): in every vehicle a bullet through the side window hurts the driver in full, and one through the door less',
    run: () => {
      for (const kind of KINDS) {
        const at = driverAt({ archetype: kind, pos: spot(0, 0, 0), yaw: 0 }), low = { ...at, y: at.y - 0.45 };
        for (const side of [4, -4]) {
          all(through(kind, { ...at, x: side }, at), 1, `${kind}, level with the eyes`);
          all(through(kind, { ...low, x: side }, low), THROUGH_METAL, `${kind}, through the door`);
          all(through(kind, { ...at, x: side, z: at.z + 1.2 }, { ...at, z: at.z + 1.2 }), 0, `${kind}, ahead of them`);
        }
      }
    },
  },
  {
    name: 'driver hit (#750): the engine stops a bullet, and over the hood it comes through the windscreen',
    run: () => {
      for (const kind of NOSED) {
        const at = driverAt({ archetype: kind, pos: spot(0, 0, 0), yaw: 0 });
        const grille = spot(at.x, 0.7, 8);
        all(through(kind, grille, spot(at.x, at.y - 0.5, at.z)), 0, `${kind}, through the grille`);
        if (kind !== 'plane') all(through(kind, spot(at.x, at.y + 0.3, 9), at), 1, `${kind}, through the windscreen`);
      }
      const exotic = driverAt({ archetype: 'exotic', pos: spot(0, 0, 0), yaw: 0 });
      all(through('exotic', spot(exotic.x, 0.5, -8), { ...exotic, y: 0.5 }), 0, 'the exotic from behind, where its engine is');
      all(through('sedan', spot(0.37, 0.75, -8), spot(0.37, 0.75, -0.4)), THROUGH_METAL, "a sedan's boot");
      all(through('truck', spot(0.5, 1.7, -9), spot(0.5, 1.7, 1.4)), THROUGH_METAL, "a truck's load, however high");
      all(through('sedan', spot(0.37, 9, -0.36), spot(0.37, 1, -0.36)), THROUGH_METAL, 'the roof');
      all(through('boat', spot(-0.4, 9, -1.4), spot(-0.4, 1, -1.4)), 1, 'an open boat from above');
    },
  },
  {
    name: 'driver hit (#750): the crew server keeps sound news of a driver hit and drops the rest',
    run: () => {
      const v = spot(1, 1, 1);
      const kept = (driver: unknown) => {
        const shot = validateClientMessage({ type: 'shot', shot: { gun: 'sidearm', suppressed: false, from: v, hits: [{ to: v, solid: false, peer: 'b', car: true, driver }] } });
        const bot = validateClientMessage({ type: 'bot_bullet', bullet: { from: v, to: v, peer: 'b', driver } });
        const cop = validateClientMessage({ type: 'cop_hit', hit: { owner: 'b', car: 'car_1', kind: 'shot', damage: 38, driver, at: v, dv: v } });
        return [
          shot.ok && shot.msg.type === 'shot' && shot.msg.shot.hits[0].driver,
          bot.ok && bot.msg.type === 'bot_bullet' && bot.msg.bullet.driver,
          cop.ok && cop.msg.type === 'cop_hit' && cop.msg.hit.driver,
        ];
      };
      expect(kept(0.5).join() === '0.5,0.5,0.5', `sound: ${kept(0.5).join()}`);
      for (const bad of [-1, 1000, NaN, '1', null]) expect(kept(bad).every((x) => x === undefined), `${String(bad)} is dropped, the rest kept: ${kept(bad).join()}`);
    },
  },
];
