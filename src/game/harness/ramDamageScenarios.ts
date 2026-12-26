import { resolveVehicleToVehicleCollisions } from '../sim/vehiclePhysics';
import type { AgentHarness } from './agentHarness';

const eastward = (speed: number) => ({ x: speed, y: 0, z: 0 });
const beside = ({ pos }: { pos: { x: number; y: number; z: number } }) => ({ ...pos, x: pos.x + 1 });

export const scenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'ramming: the moving car is the rammer, and it is never mended by the hit',
    run: (h) => {
      const [rammer, other] = h.sim.vehicles;
      const ram = (health: number): number => {
        Object.assign(rammer, { health, disabled: health <= 0, yaw: 0 });
        Object.assign(other, { archetype: rammer.archetype, health: 100, disabled: false, yaw: 0 });
        other.pos = beside(rammer);
        rammer.vel = eastward(15);
        other.vel = eastward(0);
        const hits = resolveVehicleToVehicleCollisions([rammer, other]);
        if (hits.length !== 1 || hits[0].attackerId !== rammer.id) throw new Error('the cars should have hit, with the moving one as the rammer');
        return rammer.health;
      };
      if (ram(3) !== 3) throw new Error(`a rammer at 3 health went to ${rammer.health}`);
      if (ram(0) !== 0) throw new Error(`a wreck was mended to ${rammer.health}`);
      if (ram(12) !== 10) throw new Error(`ramming should leave the rammer at 10, not ${rammer.health}`);
      const light = rammer.archetype;
      rammer.archetype = 'truck';
      Object.assign(rammer, { health: 100, vel: eastward(6) });
      Object.assign(other, { archetype: light, health: 100, pos: beside(rammer), vel: eastward(-14) });
      if (resolveVehicleToVehicleCollisions([rammer, other])[0]?.attackerId !== other.id) throw new Error('head-on, the faster car is the rammer, not the heavier one');
      rammer.archetype = light;
      const lost = 100 - ram(100);
      if (!(lost > 0 && 100 - other.health > lost * 2)) throw new Error(`the car that was struck should take most of it: rammer lost ${lost}, the other ${100 - other.health}`);
    },
  },
  {
    name: 'ramming: being shoved into a cruiser by another car is not your crime, driving into one is',
    run: (h) => {
      const { sim } = h, mine = sim.getLocalVehicle()!;
      const [shover, cruiser] = sim.agents.filter((a) => a.isPolice).map((a) => sim.vehicles.find((v) => v.id === a.vehicleId)!);
      sim.vehicles = [mine, shover, cruiser];
      const start = { ...mine.pos }, ahead = { x: Math.sin(mine.yaw), z: Math.cos(mine.yaw) };
      const place = (car: typeof mine, metres: number, speed: number) => Object.assign(car, {
        yaw: mine.yaw, speed, health: car.maxHealth, disabled: false,
        pos: { x: start.x + ahead.x * metres, y: start.y, z: start.z + ahead.z * metres }, vel: { x: ahead.x * speed, y: 0, z: ahead.z * speed },
      });
      let crimes = 0, touched = false;
      const notice = sim.perception.notice.bind(sim.perception);
      sim.perception.notice = (kind, pos) => {
        if (kind === 'crime') crimes++;
        notice(kind, pos);
      };
      const crash = (speed: number, behind: number) => {
        place(shover, -7, behind);
        place(mine, 0, speed);
        place(cruiser, 6, 0);
        touched = false;
        for (let i = 0; i < 40; i++) {
          h.wait(1 / 60);
          touched ||= cruiser.health < cruiser.maxHealth;
        }
        if (!touched) throw new Error('the cruiser in front should have been hit');
        return crimes;
      };
      if (crash(0, 32)) throw new Error('you were shoved into the cruiser, and got the blame');
      h.wait(2);
      if (!crash(18, 0)) throw new Error('driving into a cruiser should still be a crime');
    },
  },
];
