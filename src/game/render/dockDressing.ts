import * as THREE from 'three';
import type { CityConfig, VehicleState } from '../data/types';

type DeckDef = CityConfig['decks'][number];

const POST_GAP = 4;
/** Where the lines are made fast on the speedboat: how far along the hull from its middle, out to the side, and up */
const CLEATS = [{ along: 1.7, out: 0.82, up: 0.78 }, { along: -2.5, out: 0.92, up: 0.74 }];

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
  const cap = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.185, 0.185, 0.16, 7), paint, posts.length);
  const m = new THREE.Matrix4();
  posts.forEach((p, i) => {
    shaft.setMatrixAt(i, m.makeRotationY(i * 1.3).setPosition(p.x, p.y + tall - (deep + tall) / 2, p.z));
    cap.setMatrixAt(i, m.setPosition(p.x, p.y + tall - 0.1, p.z));
  });
  for (const mesh of [shaft, cap]) {
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }

  const moorings = city.spawns.filter((s) => s.kind === 'vehicle' && s.archetype === 'boat').map((spawn) => {
    const lines = new THREE.Group();
    const near = (deck: DeckDef) => {
      const c = clampTo(deck, spawn.x, spawn.z);
      return Math.hypot(c.x - spawn.x, c.z - spawn.z);
    };
    const deck = city.decks.reduce((a, b) => (near(b) < near(a) ? b : a));
    if (near(deck) < 4) {
      const sin = Math.sin(spawn.yaw), cos = Math.cos(spawn.yaw), to = clampTo(deck, spawn.x, spawn.z);
      const side = Math.sign((to.x - spawn.x) * cos - (to.z - spawn.z) * sin) || 1; // the dock is on the boat's +x or -x side
      for (const { along, out, up } of CLEATS) {
        const hold = new THREE.Vector3(spawn.x + sin * along + cos * side * out, (spawn.baseY ?? 0) + up, spawn.z + cos * along - sin * side * out);
        // made fast a little further along the dock than on the boat, as far as the dock reaches
        const spread = Math.sign(along) * 0.7;
        const foot = clampTo(deck, hold.x + sin * spread, hold.z + cos * spread, 0.12);
        const bitt = new THREE.Vector3(foot.x, deck.topY, foot.z);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.3, 7), iron);
        post.position.copy(bitt).y += 0.15;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.07), iron);
        bar.position.copy(bitt).y += 0.24;
        bar.rotation.y = spawn.yaw;
        for (const mesh of [post, bar]) mesh.castShadow = true;
        group.add(post, bar);
        bitt.y += 0.2;
        const slack = bitt.clone().lerp(hold, 0.5);
        slack.y -= 0.12;
        const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(bitt, slack, hold), 10, 0.028, 5), rope);
        line.castShadow = true;
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.24), iron);
        cleat.position.copy(hold);
        cleat.rotation.y = spawn.yaw;
        lines.add(line, cleat);
      }
    }
    group.add(lines);
    return { spawn, lines };
  });

  const update = (vehicles: readonly VehicleState[]) => {
    for (const { spawn, lines } of moorings)
      lines.visible = vehicles.some((v) => v.archetype === 'boat' && !v.driverId && Math.abs(v.pos.x - spawn.x) < 0.25 && Math.abs(v.pos.z - spawn.z) < 0.25 && Math.cos(v.yaw - spawn.yaw) > 0.99);
  };
  return { group, update };
}
