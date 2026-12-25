import * as THREE from 'three';
import type { Roadblock } from '../sim/policeResponse';
import type { PoliceHelicopter } from '../sim/policeHelicopter';
import { LIGHT_RADIUS } from '../sim/policeHelicopter';
import { radialTexture } from './atmosphere';

/**
 * What the heat ladder looks like (#47): police blockades and spike strips across the road, and the police
 * helicopter with its searchlight. Reads the sim's PoliceResponse and PoliceHelicopter each frame.
 */

function mat(color: number, roughness = 0.6, metalness = 0.1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

const RED = mat(0xc62828, 0.55);
const WHITE = mat(0xf1f1ea, 0.55);
const STEEL = mat(0x2b2f36, 0.5, 0.6);
const SPIKE = mat(0xb8bcc4, 0.35, 0.8);
const YELLOW = mat(0xe0b02a, 0.6);

function makeLamp(): { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial } {
  const m = new THREE.MeshStandardMaterial({ color: 0xffa000, emissive: 0xff8a00, emissiveIntensity: 0.4, roughness: 0.4 });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8), m);
  return { mesh, mat: m };
}

interface RoadblockVisual {
  group: THREE.Group;
  lamps: THREE.MeshStandardMaterial[];
}

/** Alternating red and white barriers across the road, with flashing amber lamps on top */
function makeBlockade(r: Roadblock): RoadblockVisual {
  const g = new THREE.Group();
  const span = r.half * 2;
  const n = Math.max(3, Math.round(span / 2.6));
  const len = span / n - 0.12;
  const lamps: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < n; i++) {
    const u = -r.half + (i + 0.5) * (span / n);
    const seg = new THREE.Group();
    seg.position.set(u, 0, 0);
    // A sawhorse: two legs and a striped board
    for (const s of [-1, 1]) {
      seg.add(box(0.12, 1.0, 0.7, STEEL, s * (len / 2 - 0.15), 0.5, 0));
    }
    seg.add(box(len, 0.34, 0.12, i % 2 ? WHITE : RED, 0, 0.92, 0));
    seg.add(box(len * 0.9, 0.22, 0.1, i % 2 ? RED : WHITE, 0, 0.5, 0));
    if (i % 2 === 0) {
      const lamp = makeLamp();
      lamp.mesh.position.set(0, 1.2, 0);
      seg.add(lamp.mesh);
      lamps.push(lamp.mat);
    }
    g.add(seg);
  }
  g.position.set(r.x, 0, r.z);
  // Built along local x: an 'x' roadblock lies across a north-south road as built; a 'z' one turns a quarter
  if (r.axis === 'z') g.rotation.y = Math.PI / 2;
  return { group: g, lamps };
}

/** A flat yellow-and-black strip with rows of steel spikes */
function makeSpikes(r: Roadblock): RoadblockVisual {
  const g = new THREE.Group();
  const span = r.half * 2;
  const base = new THREE.Mesh(new THREE.BoxGeometry(span, 0.05, 0.45), YELLOW);
  base.position.y = 0.04;
  base.receiveShadow = true;
  g.add(base);
  const count = Math.floor(span / 0.35);
  const spikeGeo = new THREE.ConeGeometry(0.05, 0.16, 4);
  const spikes = new THREE.InstancedMesh(spikeGeo, SPIKE, count * 2);
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    for (const row of [0, 1]) {
      m.makeTranslation(-r.half + (i + 0.25 + row * 0.5) * (span / count), 0.14, row ? 0.11 : -0.11);
      spikes.setMatrixAt(i * 2 + row, m);
    }
  }
  g.add(spikes);
  // Black chevrons on the base so it reads at speed
  for (let i = 0; i < count; i += 3) {
    g.add(box(0.14, 0.055, 0.46, STEEL, -r.half + (i + 0.5) * (span / count), 0.045, 0));
  }
  g.position.set(r.x, 0, r.z);
  if (r.axis === 'z') g.rotation.y = Math.PI / 2;
  return { group: g, lamps: [] };
}

function makeHelicopter(): { root: THREE.Group; rotor: THREE.Group; tailRotor: THREE.Group; red: THREE.MeshStandardMaterial; blue: THREE.MeshStandardMaterial; lamp: THREE.Object3D } {
  const root = new THREE.Group();
  root.name = 'police_helicopter';
  const navy = mat(0x2c4478, 0.5, 0.2);
  const white = mat(0xe8e8e2, 0.5, 0.2);
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4e8, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.7, flatShading: true });
  const dark = mat(0x202226, 0.6, 0.5);
  // Cabin: a fat box with a glass nose; +z is forward
  root.add(box(2.0, 1.7, 3.4, navy, 0, 0.2, 0));
  root.add(box(2.02, 0.42, 3.42, white, 0, -0.25, 0)); // white belly stripe
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.0, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1, 1.2, 0.9);
  nose.position.set(0, 0.3, 1.7);
  root.add(nose);
  root.add(box(1.4, 0.5, 1.8, navy, 0, 1.25, -0.2)); // engine hump
  // Tail boom, fin and tail rotor
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 4.8, 8), navy);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 0.6, -3.9);
  root.add(boom);
  root.add(box(0.12, 1.3, 0.8, white, 0, 1.1, -6.1));
  root.add(box(1.4, 0.08, 0.5, navy, 0, 0.65, -5.6));
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.2, 1.1, -6.2);
  tailRotor.add(box(0.05, 1.3, 0.14, dark));
  root.add(tailRotor);
  // Skids
  for (const s of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 6), dark);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(s * 1.05, -1.05, 0.1);
    root.add(skid);
    for (const z of [-0.9, 0.9]) root.add(box(0.07, 0.5, 0.07, dark, s * 0.95, -0.8, z));
  }
  // Main rotor: mast and two long blades, spun by update
  root.add(box(0.18, 0.5, 0.18, dark, 0, 1.7, 0));
  const rotor = new THREE.Group();
  rotor.position.set(0, 1.98, 0);
  rotor.add(box(10.5, 0.05, 0.32, dark));
  rotor.add(box(0.32, 0.05, 10.5, dark));
  root.add(rotor);
  // Beacons
  const red = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.3 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.3 });
  root.add(box(0.22, 0.14, 0.22, red, -0.5, 1.12, 0.6));
  root.add(box(0.22, 0.14, 0.22, blue, 0.5, 1.12, 0.6));
  // Searchlight housing under the nose
  const lamp = new THREE.Group();
  lamp.position.set(0, -0.75, 1.3);
  lamp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.4, 10), dark));
  root.add(lamp);
  return { root, rotor, tailRotor, red, blue, lamp };
}

/** Soft additive cone, brightest at the lamp; length 1 along -y from its origin, scaled to reach the ground */
function makeBeam(): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
  const geo = new THREE.CylinderGeometry(0.25, LIGHT_RADIUS * 0.9, 1, 24, 1, true);
  geo.translate(0, -0.5, 0);
  const m = new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  return { mesh: new THREE.Mesh(geo, m), mat: m };
}

export function createHeatLadderVisuals(): {
  group: THREE.Group;
  update(roadblocks: readonly Roadblock[], heli: PoliceHelicopter, elapsedSec: number, nightFactor: number): void;
} {
  const group = new THREE.Group();
  group.name = 'heat_ladder';
  const shown = new Map<string, RoadblockVisual>();

  const heli = makeHelicopter();
  heli.root.visible = false;
  group.add(heli.root);
  const beam = makeBeam();
  beam.mesh.visible = false;
  group.add(beam.mesh);
  const tex = typeof document === 'undefined' ? undefined : radialTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: tex, color: 0xfff1c8, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(LIGHT_RADIUS * 1.25, 28), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.visible = false;
  group.add(pool);
  const spot = new THREE.SpotLight(0xfff1c8, 0, 120, 0.2, 0.5, 1.2);
  spot.castShadow = false;
  group.add(spot);
  group.add(spot.target);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();

  const update = (roadblocks: readonly Roadblock[], h: PoliceHelicopter, t: number, night: number) => {
    const n = Math.max(0, Math.min(1, night));
    // Roadblocks: add new ones, drop cleared ones
    const ids = new Set(roadblocks.map((r) => r.id));
    for (const [id, vis] of shown) {
      if (ids.has(id)) continue;
      group.remove(vis.group);
      shown.delete(id);
    }
    for (const r of roadblocks) {
      if (shown.has(r.id)) continue;
      const vis = r.kind === 'blockade' ? makeBlockade(r) : makeSpikes(r);
      shown.set(r.id, vis);
      group.add(vis.group);
    }
    const flash = Math.sin(t * 8) > 0;
    for (const vis of shown.values()) {
      vis.lamps.forEach((m, i) => (m.emissiveIntensity = (flash !== (i % 2 === 1) ? 1.6 : 0.2) * (0.6 + 0.4 * n)));
    }

    // Helicopter
    heli.root.visible = h.active;
    beam.mesh.visible = pool.visible = h.active && !h.returning;
    spot.intensity = 0;
    if (!h.active) return;
    heli.root.position.set(h.pos.x, h.pos.y + 1.1, h.pos.z);
    heli.root.rotation.set(0, h.yaw, 0);
    // Nose down a touch when it flies
    heli.root.rotateX(0.08);
    heli.rotor.rotation.y = t * 24;
    heli.tailRotor.rotation.x = t * 40;
    const beat = Math.floor(t * 2.5) % 2 === 0;
    heli.red.emissiveIntensity = beat ? 1.6 : 0.15;
    heli.blue.emissiveIntensity = beat ? 0.15 : 1.6;
    if (!beam.mesh.visible) return;
    heli.lamp.getWorldPosition(from);
    to.set(h.light.x, h.light.y + 0.05, h.light.z);
    const len = from.distanceTo(to);
    beam.mesh.position.copy(from);
    beam.mesh.scale.set(1, len, 1);
    // Point the cone's -y axis at the light pool
    beam.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
    beam.mat.opacity = 0.03 + 0.11 * n;
    pool.position.set(to.x, to.y + 0.03, to.z);
    poolMat.opacity = 0.12 + 0.5 * n;
    spot.position.copy(from);
    spot.target.position.copy(to);
    spot.intensity = 40 + 260 * n;
  };
  return { group, update };
}
