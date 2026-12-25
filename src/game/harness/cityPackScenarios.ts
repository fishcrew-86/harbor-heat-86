import * as THREE from 'three';
import { glowsAtNight } from '../render/atmosphere';
import { readsFinish } from '../render/artModels';
import { packCity } from '../render/cityPack';
import { DrawnTogether } from '../render/drawTogether';
import { createFarCar } from '../render/farCar';
import { catchesLamps } from '../render/lampLight';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const near = (a: number, b: number, by = 0.01) => Math.abs(a - b) <= by;

const box = (m: THREE.Material, x = 0, colour?: [number, number, number]) => {
  const g = new THREE.BoxGeometry(1, 1, 1);
  if (colour) g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => colour).flat(), 3));
  const mesh = new THREE.Mesh(g, m);
  mesh.position.x = x;
  return mesh;
};
const packs = (root: THREE.Object3D) => root.children.filter((o): o is THREE.Mesh => o.name === 'static-batch');
/** What the shader will read for the first corner whose x is nearest `x` */
function cornerAt(mesh: THREE.Mesh, x: number) {
  const { position, paint, glow, lit } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
  let i = 0;
  for (let k = 1; k < position.count; k++) if (Math.abs(position.getX(k) - x) < Math.abs(position.getX(i) - x)) i = k;
  const b = lit.array as Uint8Array;
  const level = (hi: number, lo: number) => ((hi * 16 + lo) / 4095) ** 2 * 16;
  return {
    colour: [paint.getX(i) ** 2, paint.getY(i) ** 2, paint.getZ(i) ** 2], rough: paint.getW(i), metal: glow.getW(i),
    glow: [glow.getX(i) ** 2, glow.getY(i) ** 2, glow.getZ(i) ** 2],
    day: level(b[i * 4], b[i * 4 + 2] & 15), night: level(b[i * 4 + 1], b[i * 4 + 2] >> 4),
    lamps: (b[i * 4 + 3] & 63) / 60, unlit: b[i * 4 + 3] >= 128,
  };
}

/** Joining the city's surfaces so it takes few draw calls (render/cityPack.ts, #554) */
export const cityPackScenarios: { name: string; run: () => void }[] = [
  {
    name: 'city pack: different plain surfaces become one mesh, each corner keeping its colour, finish and glow',
    run: () => {
      const root = new THREE.Group();
      const red = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.8, 0.1, 0.05), roughness: 0.3, metalness: 0.6 });
      const sign = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(0.2, 0.9, 0.4), roughness: 0.9 }), 'emissiveIntensity', 0.25, 1.25);
      const flat = new THREE.MeshBasicMaterial({ vertexColors: true });
      root.add(box(red, 0), box(sign, 10), box(flat, 20, [3, 1.5, 0.3]));
      packCity(root, []);
      const [one, ...rest] = packs(root);
      expect(one && !rest.length && root.children.length === 1, `expected one mesh, got ${root.children.length}`);
      const a = cornerAt(one, 0), b = cornerAt(one, 10), c = cornerAt(one, 20);
      expect(near(a.colour[0], 0.8) && near(a.colour[1], 0.1) && near(a.rough, 0.3) && near(a.metal, 0.6) && a.glow.every((v) => v === 0), `the red box came out as ${JSON.stringify(a)}`);
      expect(near(b.day, 0.25, 0.002) && near(b.night, 1.25, 0.002) && near(b.glow[1], 0.9), `the sign's glow came out as ${JSON.stringify(b)}`);
      expect(c.unlit && near(c.colour[0], 1) && near(c.colour[1], 0.5) && near(c.night, 3, 0.005), `the bright unlit box came out as ${JSON.stringify(c)}`);
    },
  },
  {
    name: 'city pack: the art library\'s finish marks and the street lamps\' share survive joining',
    run: () => {
      const root = new THREE.Group();
      const art = catchesLamps(readsFinish(new THREE.MeshStandardMaterial({ vertexColors: true })), 0.6);
      root.add(box(art, 0, [0.5, 0.5, 0.5]), box(art, 10, [2.5, 0.5, 0.5]));
      packCity(root, []);
      const [one] = packs(root);
      expect(one, 'the art was not joined');
      const matte = cornerAt(one, 0), metal = cornerAt(one, 10);
      expect(near(matte.rough, 0.85) && matte.metal === 0 && near(metal.rough, 0.44) && near(metal.metal, 0.3), `finishes came out as ${JSON.stringify([matte, metal])}`);
      expect(near(metal.colour[0], 0.5) && near(matte.lamps, 0.6), `a mark leaked into the colour, or the lamps were lost: ${JSON.stringify([matte, metal])}`);
    },
  },
  {
    name: 'city pack: leaves alone what the game moves, hides, breaks or changes, and shaders it does not know',
    run: () => {
      const root = new THREE.Group();
      const plain = () => new THREE.MeshStandardMaterial({ color: 0x808080 });
      const [kept, hidden, pane, skipped, odd, a, b] = Array.from({ length: 7 }, (_, i) => box(plain(), i * 3));
      hidden.visible = false;
      pane.userData.shopGlass = 'window';
      (odd.material as THREE.Material).onBeforeCompile = (s) => { s.fragmentShader += '\n'; };
      root.add(kept, hidden, pane, skipped, odd, a, b);
      const { meshes } = packCity(root, [{ handle: kept }], { skip: [skipped] });
      expect(meshes === 2 && !a.parent && !b.parent, `expected only the last two to be joined, joined ${meshes}`);
      for (const o of [kept, hidden, pane, skipped, odd]) expect(o.parent === root, 'something the game still needs was joined');
    },
  },
  {
    name: 'city pack: repeats of a still model are copied out where they stand, and shared corners are stored once',
    run: () => {
      const root = new THREE.Group();
      const many = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 3);
      for (let i = 0; i < 3; i++) many.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 5, 2, 0));
      many.userData.still = true;
      many.position.setZ(7);
      root.add(many);
      packCity(root, []);
      const [one] = packs(root);
      const size = one.geometry.boundingBox!;
      expect(near(size.min.x, -0.5) && near(size.max.x, 10.5) && near(size.min.z, 6.5) && near(size.max.y, 2.5), `the copies stand at ${JSON.stringify(size)}`);
      expect(one.geometry.attributes.position.count === 72 && one.geometry.index!.count === 108, `expected 24 corners a box, got ${one.geometry.attributes.position.count} in all`);
    },
  },
  {
    name: 'drawn together: one hidden or moved leaves the others as they were',
    run: () => {
      const root = new THREE.Group(), g = new THREE.BoxGeometry(1, 1, 1);
      const all = new DrawnTogether(root, new THREE.MeshStandardMaterial(), 3, [g, g, g]);
      const at = [0, 1, 2].map((x) => all.add(g, new THREE.Matrix4().makeTranslation(x, 0, 0)));
      all.show(at[1], false);
      all.move(at[2], new THREE.Matrix4().makeTranslation(9, 0, 0));
      const mesh = root.children[0] as THREE.BatchedMesh;
      const x = (i: number) => mesh.getMatrixAt(i, new THREE.Matrix4()).elements[12];
      expect(root.children.length === 1 && [0, 1, 2].map((i) => mesh.getVisibleAt(i)).join() === 'true,false,true', 'the wrong one was hidden');
      expect(x(0) === 0 && x(2) === 9, 'the wrong one was moved');
    },
  },
  {
    name: 'far car: one mesh stands in from down the street, and the parts come back up close or when it opens',
    run: () => {
      const root = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group(), trunk = new THREE.Group();
      const skin = new THREE.MeshStandardMaterial({ color: 0xcc2211 }), chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.9 });
      root.position.setX(40);
      root.add(body);
      body.add(model, trunk);
      model.add(box(skin), box(chrome, 2));
      packCity(model, [skin], { singleCell: true, tag: 'car' });
      trunk.position.setX(5);
      trunk.rotation.x = -1; // open while the model loads
      trunk.add(box(skin));
      const far = createFarCar(root, body, model, [trunk], skin)!;
      const one = body.children.find((o) => o.name === 'far-car') as THREE.Mesh;
      expect(one, 'no far car was made');
      expect(near(trunk.rotation.x, -1), 'copying the car shut its trunk');
      const size = new THREE.Box3().setFromBufferAttribute(one.geometry.attributes.position as THREE.BufferAttribute);
      expect(near(size.min.x, -0.5) && near(size.max.x, 5.5) && near(size.max.y, 0.5), `the far car measures ${JSON.stringify(size)}`);
      const shows = (what: string, distance: number, plain: boolean, single: boolean) => {
        far(distance, plain);
        expect(one.visible === single && trunk.visible !== single && model.children.every((m) => m.visible !== single), `${what}: wrong version shown`);
      };
      shows('close', 10, true, false);
      shows('far', 60, true, true);
      shows('a little nearer', 45, true, true);
      shows('close again', 40, true, false);
      shows('back over the near line', 45, true, false);
      shows('far but open', 60, false, false);
    },
  },
];
