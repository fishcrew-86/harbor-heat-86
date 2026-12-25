import * as THREE from 'three';
import { createBoatWake } from '../render/boatWake';
import { createDockDressing } from '../render/dockDressing';
import { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const boatDressingScenarios: { name: string; run: () => void }[] = [
  {
    name: 'boat wake (#238): the trail stays where the boat has been, so it bends through a turn and then settles',
    run: () => {
      const { sim } = new AgentHarness();
      const boat = { ...sim.vehicles.find((v) => v.archetype === 'boat')!, speed: 15, yaw: 0 };
      boat.pos = { ...boat.pos };
      const from = { ...boat.pos };
      const { group, update } = createBoatWake(6, 2);
      const trail = group.children[0] as THREE.Mesh;
      let t = 1;
      const sail = (seconds: number, turn: number) => {
        for (let i = 0; i < seconds * 60; i++) {
          boat.yaw += turn / 60;
          boat.pos.x += (Math.sin(boat.yaw) * boat.speed) / 60;
          boat.pos.z += (Math.cos(boat.yaw) * boat.speed) / 60;
          update(boat, (t += 1 / 60));
        }
      };
      sail(1.5, 0);
      sail(1.5, 1);
      expect(trail.visible, 'a moving boat leaves no trail');
      const at = trail.geometry.getAttribute('position'), alpha = trail.geometry.getAttribute('color');
      const cos = Math.cos(boat.yaw), sin = Math.sin(boat.yaw);
      let straight = 0;
      for (let i = 0; i < at.count; i++) {
        if (alpha.getW(i) <= 0.02) continue;
        const x = boat.pos.x + at.getX(i) * cos + at.getZ(i) * sin, z = boat.pos.z - at.getX(i) * sin + at.getZ(i) * cos;
        if (z < from.z + 15) {
          straight++;
          expect(Math.abs(x - from.x) < 5, `foam from the straight has moved ${(x - from.x).toFixed(1)} m sideways`);
        }
      }
      expect(straight > 0, 'the trail should reach back to the straight');
      boat.speed = 0;
      sail(4, 0);
      expect(!trail.visible, 'the trail should settle once the boat stops');
    },
  },
  {
    name: 'docks (#238): every moored speedboat is tied up, and its lines come off while someone has it out',
    run: () => {
      const { sim } = new AgentHarness();
      const { group, update } = createDockDressing(sim.city);
      const lines = group.children.filter((c) => c instanceof THREE.Group);
      const boats = sim.vehicles.filter((v) => v.archetype === 'boat');
      update(sim.vehicles);
      expect(boats.length > 0 && lines.length === boats.length, `${lines.length} moorings for ${boats.length} boats`);
      for (const l of lines) expect(l.visible && l.children.length === 4, // each line and its cleat
         'a moored boat should have a bow line and a stern line');
      update(sim.vehicles.map((v) => (v === boats[0] ? { ...v, driverId: 'someone' } : v)));
      expect(lines.filter((l) => l.visible).length === boats.length - 1, 'only the boat in use should cast off');
    },
  },
];
