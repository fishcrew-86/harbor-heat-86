import { BAY_DOOR, CHOP_ID } from '../data/chopShop';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { CAR_THEFT } from '../sim/carTheft';
import type { AgentHarness } from './agentHarness';

/** The chop shop's garage door and lift (#668) */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const door = (h: AgentHarness) => h.sim.doors.find((d) => d.def.buildingId === CHOP_ID && d.def.kind === 'rollup')!;

/** At the wheel of a stolen one, in the yard with its nose to the shut door */
function inTheYard(h: AgentHarness, archetype: VehicleArchetypeId, away = 11): VehicleState {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  const { def } = door(h);
  for (const v of h.sim.vehicles) if (Math.hypot(v.pos.x - def.x, v.pos.z - def.z) < 25) v.pos.x -= 300;
  const id = h.cheatGiveVehicle(archetype);
  const car = h.sim.vehicles.find((v) => v.id === id)!;
  Object.assign(car, {
    isStolen: true, driverId: me.id, speed: 0, vel: { x: 0, y: 0, z: 0 }, yaw: Math.atan2(-def.nx, -def.nz),
    pos: { x: def.x + def.nx * away, y: def.baseY, z: def.z + def.nz * away },
  });
  me.vehicleId = car.id;
  me.pos = { ...car.pos };
  h.sim.career.heat = 0;
  return car;
}

export const chopShopScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'chop shop bay (#668): the garage door opens for a stolen car and every road vehicle drives onto the lift unhurt',
    run: (h) => {
      const lift = resolveCityPlacementVec3(h.sim.city, 'chop_outskirts');
      const kinds = (Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[]).filter((k) => !VEHICLE_ARCHETYPES[k].air && !VEHICLE_ARCHETYPES[k].water && k !== 'police');
      expect(kinds.length >= 8, `only ${kinds.length} road vehicles`);
      for (const kind of kinds) {
        expect(VEHICLE_ARCHETYPES[kind].height + 0.5 < BAY_DOOR.height, `${kind} is too tall`);
        const car = inTheYard(h, kind);
        const health = car.health;
        for (let i = 0; i < 400 && Math.hypot(car.pos.x - lift.x, car.pos.z - lift.z) > 1; i++) h.hold({ throttle: car.speed < 3 ? 0.6 : 0 }, 1 / 60);
        expect(Math.hypot(car.pos.x - lift.x, car.pos.z - lift.z) <= 1, `${kind} stopped ${Math.hypot(car.pos.x - lift.x, car.pos.z - lift.z).toFixed(1)} m short`);
        expect(car.health === health, `${kind} was damaged on the way in`);
        expect(h.observe().prompt?.startsWith('[E] Sell'), `${kind} on the lift: ${h.observe().prompt}`);
        h.press('enter_exit');
        h.sim.vehicles = h.sim.vehicles.filter((v) => v !== car);
      }
    },
  },
  {
    name: 'chop shop bay (#668): the door stays shut for your own car until you press [E], and there is no sale out in the yard',
    run: (h) => {
      const car = inTheYard(h, 'sedan', 7);
      car.isStolen = false;
      h.wait(3);
      expect(door(h).open === 0, 'your own car: the door waits for its button');
      expect(h.observe().prompt?.includes('garage door'), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      h.wait(2);
      expect(door(h).open > 0.9, '[E] opens it');
      car.isStolen = true;
      expect(!h.observe().prompt?.includes('Sell'), `not from the yard: ${h.observe().prompt}`);
    },
  },
  {
    name: 'chop shop bay (#668): the sold car goes up on the lift while you stand clear, and is gone when they are done',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent();
      const car = inTheYard(h, 'truck');
      const lift = resolveCityPlacementVec3(sim.city, 'chop_outskirts');
      car.pos = { ...lift };
      const cash = sim.career.dirtyCash;
      h.press('interact');
      expect(sim.career.dirtyCash > cash && !me.vehicleId, `sold: ${h.observe().prompt}`);
      expect(Math.hypot(me.pos.x - lift.x, me.pos.z - lift.z) > VEHICLE_ARCHETYPES.truck.length / 2 + 1, 'you stand clear of the car');
      expect(sim.chopLift.car?.archetype === 'truck' && sim.chopLift.raised(sim.chopBusySec) < 0.05, 'it starts on the floor');
      h.wait(6);
      expect(sim.chopLift.raised(sim.chopBusySec) === 1, 'then all the way up');
      const at = { ...me.pos };
      h.hold({ throttle: 1 }, 0.5);
      expect(Math.hypot(me.pos.x - at.x, me.pos.z - at.z) > 0.5, 'and you can walk off');
      h.wait(CAR_THEFT.cooldownSec);
      expect(!sim.chopLift.car && sim.chopBusySec === 0, 'then it is gone, and the lift is free');
      sim.chopLift.take(sim.vehicles[0]);
      sim.resetWorld();
      expect(!sim.chopLift.car, 'and a fresh start finds the lift empty');
    },
  },
];
