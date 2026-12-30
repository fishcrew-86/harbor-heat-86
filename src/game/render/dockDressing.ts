import * as THREE from 'three';
import type { CityConfig, VehicleState } from '../data/types';
import { DRAFT } from '../sim/boatPhysics';

type DeckDef = CityConfig['decks'][number];

const POST_GAP = 4;
/** The hull's own cleats (art/baku/boat.js), from the boat's origin: along it, out to the side, and up; and how much further along each line meets the dock */
const CLEATS = [{ along: 0.75, out: 1.02, up: 0.71, lead: 1.3 }, { along: -2.75, out: 0.97, up: 0.67, lead: -0.7 }];

const box = (deck: DeckDef) => ({ x0: deck.x - deck.width / 2, x1: deck.x + deck.width / 2, z0: deck.z - deck.depth / 2, z1: deck.z + deck.depth / 2 });
const clampTo = (deck: DeckDef, x: number, z: number, inset = 0) => {
  const b = box(deck);
  return { x: THREE.MathUtils.clamp(x, b.x0 + inset, b.x1 - inset), z: THREE.MathUtils.clamp(z, b.z0 + inset, b.z1 - inset) };
};

/**
 * Timber posts down the long sides of the island docks, and mooring lines on every speedboat that waits at its berth
 * (#238). A boat's lines come off when someone takes it out, and go back on when it is brought back.
 */
export function createDockDressing(city: CityConfig): { group: THREE.Group; update: (vehicles: readonly VehicleState[]) => void } {
  const group = new THREE.Group();
  const timber = new THREE.MeshStandardMaterial({ color: 0x5f4a36, roughness: 0.95, flatShading: true });
  const paint = new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.8, flatShading: true });
  const rope = new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 1 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.6, metalness: 0.4, flatShading: true });

  const docks = city.decks.filter((deck) => city.sites.some((site) => site.id === deck.id && site.nodes.mooring));
  const posts: THREE.Vector3[] = [];
  for (const deck of docks) {
    const b = box(deck), alongX = deck.width > deck.depth, length = alongX ? deck.width : deck.depth, n = Math.round(length / POST_GAP);
    for (let i = 0; i <= n; i++)
      for (const side of [-1, 1]) {
        const along = 0.3 + ((length - 0.6) * i) / n;
        posts.push(alongX
          ? new THREE.Vector3(b.x0 + along, deck.topY, deck.z + side * (deck.depth / 2 + 0.1))
          : new THREE.Vector3(deck.x + side * (deck.width / 2 + 0.1), deck.topY, b.z0 + along));
      }
  }
  const deep = 5, tall = 0.75;
  const shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.2, deep + tall, 7), timber, posts.length);
  shaft.name = 'dock_pilings';
  const cap = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.185, 0.185, 0.16, 7), paint, posts.length);
  cap.name = 'dock_piling_caps';
  const m = new THREE.Matrix4();
  posts.forEach((p, i) => {
    shaft.setMatrixAt(i, m.makeRotationY(i * 1.3).setPosition(p.x, p.y + tall - (deep + tall) / 2, p.z));
    cap.setMatrixAt(i, m.setPosition(p.x, p.y + tall - 0.1, p.z));
  });
  for (const mesh of [shaft, cap]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  const hull = new THREE.Euler(0, 0, 0, 'YXZ'), hold = new THREE.Vector3();
  const cleatAt = (v: Pick<VehicleState, 'pos' | 'yaw' | 'pitch' | 'roll'>, side: number, { along, out, up }: (typeof CLEATS)[number]) =>
    hold.set(side * out, up, along).applyEuler(hull.set(v.pitch, v.yaw, v.roll)).add(v.pos);

  const bittPosts: THREE.Matrix4[] = [];
  const bittBars: THREE.Matrix4[] = [];
  const moorings = city.spawns.filter((s) => s.kind === 'vehicle' && s.archetype === 'boat').map((spawn) => {
    const lines = new THREE.Group();
    const ropes: { mesh: THREE.Mesh; cleat: (typeof CLEATS)[number]; side: number; reach: number; drop: number }[] = [];
    const near = (deck: DeckDef) => {
      const c = clampTo(deck, spawn.x, spawn.z);
      return Math.hypot(c.x - spawn.x, c.z - spawn.z);
    };
    const deck = city.decks.reduce((a, b) => (near(b) < near(a) ? b : a));
    if (near(deck) < 4) {
      const sin = Math.sin(spawn.yaw), cos = Math.cos(spawn.yaw), to = clampTo(deck, spawn.x, spawn.z);
      const side = Math.sign((to.x - spawn.x) * cos - (to.z - spawn.z) * sin) || 1; // the dock is on the boat's +x or -x side
      const berth = { pos: { x: spawn.x, y: city.waterY + DRAFT, z: spawn.z }, yaw: spawn.yaw, pitch: 0, roll: 0 };
      for (const cleat of CLEATS) {
        cleatAt(berth, side, cleat);
        // made fast a little further along the dock than on the boat, as far as the dock reaches
        const foot = clampTo(deck, hold.x + sin * cleat.lead, hold.z + cos * cleat.lead, 0.12);
        const bitt = new THREE.Vector3(foot.x, deck.topY, foot.z);
        bittPosts.push(new THREE.Matrix4().makeTranslation(bitt.x, bitt.y + 0.15, bitt.z));
        bittBars.push(new THREE.Matrix4().makeRotationY(spawn.yaw).setPosition(bitt.x, bitt.y + 0.24, bitt.z));
        bitt.y += 0.2;
        // drawn from the bitt out along +z, so a slant of its matrix keeps the far end on the bobbing boat
        const reach = Math.hypot(hold.x - bitt.x, hold.z - bitt.z), drop = hold.y - bitt.y;
        const end = new THREE.Vector3(0, drop, reach);
        const slack = new THREE.Vector3(0, drop / 2 - 0.12, reach / 2);
        const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(), slack, end), 10, 0.028, 5), rope);
        mesh.name = 'dock_mooring_rope';
        mesh.castShadow = true;
        mesh.position.copy(bitt);
        mesh.rotation.y = Math.atan2(hold.x - bitt.x, hold.z - bitt.z);
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        lines.add(mesh);
        ropes.push({ mesh, cleat, side, reach, drop });
      }
    }
    group.add(lines);
    return { spawn, lines, ropes };
  });

  if (bittPosts.length) {
    const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 0.3, 7), iron, bittPosts.length);
    postInst.name = 'dock_bitt_posts';
    bittPosts.forEach((mat, i) => postInst.setMatrixAt(i, mat));
    postInst.castShadow = true;
    postInst.computeBoundingBox();
    postInst.computeBoundingSphere();
    group.add(postInst);

    const barInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.06, 0.07), iron, bittBars.length);
    barInst.name = 'dock_bitt_bars';
    bittBars.forEach((mat, i) => barInst.setMatrixAt(i, mat));
    barInst.castShadow = true;
    barInst.computeBoundingBox();
    barInst.computeBoundingSphere();
    group.add(barInst);
  }

  const update = (vehicles: readonly VehicleState[]) => {
    for (const { spawn, lines, ropes } of moorings) {
      const boat = vehicles.find((v) => v.archetype === 'boat' && !v.driverId && Math.abs(v.pos.x - spawn.x) < 0.25 && Math.abs(v.pos.z - spawn.z) < 0.25 && Math.cos(v.yaw - spawn.yaw) > 0.99);
      lines.visible = Boolean(boat);
      if (!boat) continue;
      for (const { mesh, cleat, side, reach, drop } of ropes) {
        mesh.matrix.elements[9] = (cleatAt(boat, side, cleat).y - mesh.position.y - drop) / reach;
        mesh.matrixWorldNeedsUpdate = true;
      }
    }
  };
  return { group, update };
}
