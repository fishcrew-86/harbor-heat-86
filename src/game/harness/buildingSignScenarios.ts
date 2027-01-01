import * as THREE from 'three';
import { HARBOR_CITY } from '../data/harborCity';
import { SIGNS, createTownClock, hangSign } from '../render/buildingSigns';

/** Every building's own sign (#938). Discovered and run by scenarios.ts. */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const all = HARBOR_CITY.buildings;
/** The solid pieces of a building's sign, in the world */
function pieces(id: string): THREE.Box3[] {
  const b = all.find((o) => o.id === id)!;
  const group = new THREE.Group();
  group.position.set(b.x, b.baseY, b.z);
  hangSign(group, b);
  group.updateMatrixWorld(true);
  const found: THREE.Box3[] = [];
  group.traverse((o) => { if (o instanceof THREE.Mesh) found.push(new THREE.Box3().setFromObject(o)); });
  return found;
}

export const buildingSignScenarios: { name: string; run: () => void }[] = [
  {
    name: 'signs (#938): every sign belongs to a building, clears the doors under it and stays on its own walls',
    run: () => {
      for (const id of Object.keys(SIGNS)) {
        const b = all.find((o) => o.id === id);
        expect(b, `${id} has a sign but is not in the city`);
        for (const p of pieces(id)) {
          expect(p.min.y - b.baseY > 2.9, `${b.name}: part of its sign hangs ${(p.min.y - b.baseY).toFixed(2)} m over the ground`);
          const [dx, dz] = [Math.max(b.x - b.width / 2 - p.min.x, p.max.x - b.x - b.width / 2), Math.max(b.z - b.depth / 2 - p.min.z, p.max.z - b.z - b.depth / 2)];
          expect(Math.min(dx, dz) < 0.02 && Math.max(dx, dz) < 2.8, `${b.name}: its sign runs past the end of its wall`);
        }
      }
    },
  },
  {
    name: 'signs (#938): no sign is buried in the building next door',
    run: () => {
      for (const id of Object.keys(SIGNS)) for (const p of pieces(id)) {
        const mid = p.getCenter(new THREE.Vector3());
        const over = all.find((o) => o.id !== id && Math.abs(mid.x - o.x) < o.width / 2 && Math.abs(mid.z - o.z) < o.depth / 2 && mid.y > o.baseY && mid.y < o.baseY + o.height);
        expect(!over, `${id}: its sign is inside ${over?.name}`);
      }
    },
  },
  {
    name: 'signs (#938): a building with no design of its own still gets its name over its door',
    run: () => {
      const plain = { ...all.find((b) => b.id === 'exchange_telegraph')!, id: 'somewhere_new', name: 'Somewhere New' };
      const group = new THREE.Group();
      hangSign(group, plain);
      expect(group.children.length > 0, 'it should have a board');
    },
  },
  {
    name: 'signs (#938): the clock on the Telegraph tells the time',
    run: () => {
      const clock = createTownClock(HARBOR_CITY);
      const [hours, minutes] = clock.group.children[0].children;
      const turned = (o: THREE.Object3D) => (((-o.rotation.z / (Math.PI * 2)) % 1) + 1) % 1;
      clock.update(15.5);
      expect(Math.abs(turned(hours) - 3.5 / 12) < 1e-6, `half past three: the hour hand is at ${turned(hours) * 12}`);
      expect(Math.abs(turned(minutes) - 0.5) < 1e-6, `half past three: the minute hand is at ${turned(minutes) * 60}`);
    },
  },
];
