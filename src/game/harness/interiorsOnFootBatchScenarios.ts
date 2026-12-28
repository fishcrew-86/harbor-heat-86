import { createEmptyPlayerInput } from '../sim/botAI';
import { PITCH_LIMIT, stepAgentOnFoot } from '../sim/agentPhysics';
import type { AgentHarness } from './agentHarness';
import { resolveCityPlacementVec3 } from '../data/sites';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const interiorsOnFootBatchScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'fence prompt (#705): hidden doorway & far corner do not show Talk to Fence; desk front does',
    run: (h) => {
      const { sim } = h;
      const bldg = sim.city.buildings.find((b) => b.id === sim.city.placements.fence?.siteId);
      const desk = sim.city.props.find((p) => p.id === 'fnc_desk');
      expect(Boolean(bldg && desk), 'expected bldg_fence and fnc_desk');
      const me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');

      // Far north-east corner of back room: >7 m from desk
      h.cheatTeleport(bldg!.x + bldg!.width * 0.35, bldg!.z - bldg!.depth * 0.38, bldg!.baseY);
      h.wait(0.05);
      const farStations = sim.screens.stations(me);
      expect(!farStations.some((s) => s.id === 'fence'), 'far corner of back room should not offer Talk to Fence');

      // Front of the Fence's desk (south side, facing the flipped desk)
      h.cheatTeleport(desk!.x, desk!.z + 1.8, desk!.baseY);
      h.wait(0.05);
      const nearStations = sim.screens.stations(me);
      expect(nearStations.some((s) => s.id === 'fence'), 'standing in front of fnc_desk should offer Talk to Fence');

      // Site back_room placement itself stays reachable
      const backRoom = resolveCityPlacementVec3(sim.city, 'fence');
      h.cheatTeleport(backRoom.x, backRoom.z, backRoom.y);
      h.wait(0.05);
      const backStations = sim.screens.stations(me);
      expect(backStations.some((s) => s.id === 'fence'), 'standing at fence back_room placement should offer Talk to Fence');
    },
  },
  {
    name: 'on foot (#710): pitch limit allows looking well down and jumping clears low obstacles',
    run: (h) => {
      expect(PITCH_LIMIT >= 1.15, `expected PITCH_LIMIT >= 1.15 rad, got ${PITCH_LIMIT}`);
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      // Place a low 0.7 m box directly in front of the agent on flat open ground
      const testBox = {
        id: 'test_low_box',
        minX: me.pos.x - 1,
        maxX: me.pos.x + 1,
        minY: me.pos.y,
        maxY: me.pos.y + 0.7,
        minZ: me.pos.z + 0.8,
        maxZ: me.pos.z + 1.4,
      };
      me.yaw = 0;
      me.grounded = false;
      me.lastGroundY = me.pos.y;
      me.pos.y = me.lastGroundY + 0.85;
      me.vel.z = 5.5; // synthetic fixture: forward jump velocity, not a world location
      me.vel.y = 2.0;
      const startZ = me.pos.z;
      const inp = { ...createEmptyPlayerInput(), throttle: 1 };
      for (let i = 0; i < 10; i++) {
        stepAgentOnFoot(me, inp, h.sim.city, [testBox], 1 / 60);
      }
      expect(me.pos.z > startZ + 0.7, `airborne jump above low box should move forward past it (startZ=${startZ}, endZ=${me.pos.z})`);
    },
  },
  {
    name: 'police ram (#711): speeding police cruiser knocks back and damages on-foot player',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const copCar = sim.vehicles.find((v) => v.archetype === 'police');
      expect(Boolean(copCar), 'expected a police cruiser');
      sim.career.heat = 2;
      copCar!.driverId = 'cop_ram_test';
      copCar!.disabled = false;
      copCar!.yaw = Math.PI; // head-on contact at the front bumper
      copCar!.speed = 12;
      copCar!.pos = { x: me.pos.x, y: me.pos.y, z: me.pos.z + 1.5 };
      const hpBefore = me.health;
      // Run one tick inside a non-outskirts area
      const bank = resolveCityPlacementVec3(sim.city, 'bank_counter');
      me.pos = { x: bank.x, y: bank.y, z: bank.z };
      copCar!.pos = { x: bank.x, y: bank.y, z: bank.z + 2.4 };
      h.wait(0.05);
      expect(me.health < hpBefore, `expected police ram to deal damage (before=${hpBefore}, after=${me.health})`);
      expect(Math.hypot(me.vel.x, me.vel.z) > 1 || me.vel.y > 0, 'expected police ram to impart knockback impulse');
    },
  },
];
