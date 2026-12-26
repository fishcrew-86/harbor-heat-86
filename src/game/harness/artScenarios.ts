import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createNearDetail, nearInstances } from '../render/nearDetail';
import { shadersReady } from '../render/shaderWarmup';
import { batchStaticMeshes } from '../render/staticBatcher';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DIR = new URL('../../assets/models/art/', import.meta.url);

interface Gltf {
  accessors: { count: number }[];
  meshes: { primitives: { indices: number }[] }[];
  nodes: { name: string; mesh?: number }[];
  scenes: { nodes: number[] }[];
}
const read = (file: string): Gltf => {
  const data = readFileSync(new URL(file, DIR));
  return JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
};

/** The shared Blender model library (render/artModels.ts, #554) */
export const artScenarios: { name: string; run: () => void | Promise<void> }[] = [
  {
    name: 'loading: a stand-in thrown away while its shader compiles does not hold the game up for ever',
    run: async () => {
      const slow = new THREE.MeshStandardMaterial(), standIn = new THREE.MeshStandardMaterial();
      let compiled = false;
      const kept = new Map([slow, standIn].map((m) => [m, { currentProgram: { isReady: () => compiled } }]));
      const renderer = { properties: { get: (m: THREE.Material) => kept.get(m as THREE.MeshStandardMaterial) ?? {} } } as unknown as THREE.WebGLRenderer;
      let open = false;
      const waiting = shadersReady(renderer, new Set([slow, standIn]), 5000).then(() => { open = true; });
      kept.delete(standIn); // its model came
      await new Promise((r) => setTimeout(r, 40));
      expect(!open, 'it should still wait for the other shader');
      compiled = true;
      await waiting;
      await shadersReady({ properties: { get: () => ({ currentProgram: { isReady: () => false } }) } } as unknown as THREE.WebGLRenderer, new Set([slow]), 30);
    },
  },
  {
    name: 'art: every library model has its own name and stays within the triangle budget',
    run: () => {
      const files = readdirSync(DIR).filter((f) => f.endsWith('.glb'));
      expect(files.length >= 9, `expected every model family, found ${files.join()}`);
      const seen = new Map<string, string>();
      for (const file of files) {
        const gltf = read(file);
        for (const id of gltf.scenes[0].nodes) {
          const node = gltf.nodes[id];
          expect(!seen.has(node.name), `${node.name} is in both ${seen.get(node.name)} and ${file}`);
          seen.set(node.name, file);
          expect(node.mesh !== undefined, `${node.name} in ${file} has no mesh`);
          const triangles = gltf.meshes[node.mesh!].primitives.reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
          expect(triangles > 0 && triangles <= 3000, `${node.name} in ${file} has ${triangles} triangles`);
        }
      }
    },
  },
  {
    name: 'art: static batching keeps the colours painted on a model',
    run: () => {
      const paint = new THREE.MeshStandardMaterial({ vertexColors: true });
      const root = new THREE.Group();
      for (const x of [2, 4]) {
        const geometry = new THREE.BoxGeometry();
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(x / 8), 3));
        const mesh = new THREE.Mesh(geometry, paint);
        mesh.position.x = x;
        root.add(mesh);
      }
      batchStaticMeshes(root, []);
      const colors = (root.children[0] as THREE.Mesh).geometry.getAttribute('color');
      expect(root.children.length === 1 && colors?.count === 72, 'both painted boxes should share one draw and keep a colour per corner');
      expect(colors.getX(0) === 0.25 && colors.getX(71) === 0.5, 'each box should keep its own paint');
    },
  },
  {
    name: 'art: scattered props are drawn near the camera only, wherever they have been knocked to',
    run: () => {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
      const place = nearInstances(mesh, 100);
      const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, 0);
      [0, 50, 500].forEach((x, i) => place(i, at(x)));
      const root = new THREE.Group().add(mesh);
      const update = createNearDetail(root);
      const drawn = () => Array.from({ length: mesh.count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12]).join();
      update(new THREE.Vector3());
      expect(drawn() === '0,50', `expected the two near props, drew ${drawn()}`);
      place(1, at(3)); // knocked over
      update(new THREE.Vector3());
      expect(drawn() === '0,3', `a prop moved while the camera stands still should be drawn where it landed, drew ${drawn()}`);
      update(new THREE.Vector3().setX(500));
      expect(drawn() === '500', `expected only the far prop after driving there, drew ${drawn()}`);
      update(new THREE.Vector3().setX(5000));
      expect(!mesh.visible, 'nothing should be drawn out of range');
    },
  },
  {
    name: 'art: the city builds and batches with the real models, all of them painted',
    run: () => {
      // in a process of its own: the scene code imports files Node can't, and other scenarios want the plain shapes
      const check = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('./artCityCheck.ts', import.meta.url))], { encoding: 'utf8', timeout: 180_000 });
      expect(check.status === 0, `${check.stdout}${check.stderr}`.trim().split('\n').slice(-12).join('\n') || String(check.error));
    },
  },
];
