import { readFileSync } from 'node:fs';
import { ROAD_LAYOUT, type RoadKind } from '../data/roadLayout';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface Gltf {
  nodes: { name: string; mesh?: number; translation?: [number, number, number] }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number; material: number }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  materials: { name: string }[];
}

export const roadVehicleScenarios: { name: string; run: () => void }[] = [
  {
    name: 'road vehicles: every model has its moving parts, fits its hitbox and stands on its wheels',
    run: () => {
      for (const kind of Object.keys(ROAD_LAYOUT) as RoadKind[]) {
        const file = `car_${kind}.glb`;
        const at = ROAD_LAYOUT[kind];
        const spec = VEHICLE_ARCHETYPES[kind];
        const bytes = readFileSync(new URL(`../../assets/models/${file}`, import.meta.url));
        expect(bytes.length <= 440 * 1024, `${file} is ${bytes.length >> 10} KB`);
        const gltf: Gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
        const node = (name: string) => {
          const n = gltf.nodes.find((o) => o.name === name);
          expect(n?.mesh !== undefined, `${file} has no ${name}`);
          return { at: n.translation ?? [0, 0, 0], pieces: gltf.meshes[n.mesh].primitives };
        };
        const size = (name: string, axis: number) => {
          const n = node(name);
          const ends = n.pieces.map((p) => gltf.accessors[p.attributes.POSITION]);
          return [Math.min(...ends.map((e) => e.min![axis])) + n.at[axis], Math.max(...ends.map((e) => e.max![axis])) + n.at[axis]];
        };
        for (const part of ['body', 'glass', 'cabin', 'steer', 'needle_speed', 'needle_rpm', 'wheel', ...(at.opens ? ['trunk'] : ['door_l', 'door_r'])]) node(part);

        const [rear, front] = size('body', 2);
        const [right, left] = size('body', 0);
        expect(Math.abs(front - rear - spec.length) < 0.45, `${file} is ${(front - rear).toFixed(2)} m long, its hitbox ${spec.length}`);
        expect(Math.abs(left - right - spec.width) < 0.5, `${file} is ${(left - right).toFixed(2)} m wide, its hitbox ${spec.width}`);
        expect(Math.abs(size('wheel', 1)[1] - at.wheelR) < 0.01, `${file} wheels don't match wheelR ${at.wheelR}`);
        expect(size('body', 1)[0] > 0.1, `${file} drags on the road`);
        expect(size('steer', 0)[0] > 0.05, `${file} is not left-hand drive`);
        for (const name of ['skin', 'accent', 'head', 'tail', 'turnL', 'turnR']) expect(gltf.materials.some((m) => m.name === name), `${file} has nothing painted "${name}"`);
        const triangles = gltf.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
        expect(triangles <= 9000, `${file} has ${triangles} triangles`);
      }
    },
  },
];
