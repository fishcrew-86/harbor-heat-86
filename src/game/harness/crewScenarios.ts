import { readFileSync } from 'node:fs';
import { CREW_JOINTS, CREW_LOOKS, crewColor, crewLookIndex, type CrewPaint } from '../render/crewLooks';

/** Crew character scenarios (#341): looks, model files and poses. Run with the rest in scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface Gltf {
  scenes: { nodes: number[] }[];
  nodes: { name: string; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { indices: number }[] }[];
  accessors: { count: number }[];
  materials: { name: string }[];
}

export const crewScenarios: { name: string; run: () => void }[] = [
  {
    name: 'crew: every starter bay has its own look',
    run: () => {
      const seen = [1, 2, 3, 4, 5, 6, 7, 8].map((b) => JSON.stringify(CREW_LOOKS[crewLookIndex(b)]));
      expect(new Set(seen).size === 8, 'bays 1 to 8 must all look different');
      expect(new Set(CREW_LOOKS.slice(0, 6).map((l) => l.model)).size === 6, 'the first six use six bodies');
    },
  },
  {
    name: 'crew: odd bay numbers still get a look',
    run: () => {
      expect(crewLookIndex(9) === 0 && crewLookIndex(16) === 7, 'bays past 8 repeat');
      for (const bad of [0, -3, NaN, 2.5]) expect(CREW_LOOKS[crewLookIndex(bad)], `bay ${bad} needs a look`);
    },
  },
  {
    name: 'crew: model files fit the rig and the limits',
    run: () => {
      for (const look of CREW_LOOKS.slice(0, 6)) {
        const file = `crew_${look.model}.glb`;
        const bytes = readFileSync(new URL(`../../assets/models/${file}`, import.meta.url));
        expect(bytes.length <= 300 * 1024, `${file} is over 300 KB`);
        const gltf: Gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
        const parts = gltf.scenes[0].nodes.map((i) => gltf.nodes[i]);
        const names = parts.map((n) => n.name);
        expect(names.sort().join() === Object.keys(CREW_JOINTS).sort().join(), `${file} parts: ${names}`);
        for (const { name, translation = [0, 0, 0], rotation, scale } of parts) {
          const off = Math.max(...CREW_JOINTS[name].map((v, i) => Math.abs(v - translation[i])));
          expect(off < 0.001 && !rotation && !scale, `${file} ${name} is not on its joint: ${translation}`);
        }
        const triangles = gltf.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
        expect(triangles <= 5000, `${file} has ${triangles} triangles`);
        for (const { name } of gltf.materials) expect(Number.isInteger(crewColor(look, name as CrewPaint)), `${file} has an unknown paint "${name}"`);
      }
    },
  },
];
