import * as THREE from 'three';
import type { Roadblock } from '../sim/policeResponse';
import type { HelicopterView } from '../sim/sharedLadder';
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

const STEEL = mat(0x2b2f36, 0.5, 0.6);
const SPIKE = mat(0xb8bcc4, 0.35, 0.8);
const BLACK = mat(0x15161a, 0.7);

/** Retroreflective sheeting: lit by headlights and street lamps at night, so it glows a little after dark */
function reflective(color: number): THREE.MeshStandardMaterial {
  const m = mat(color, 0.45);
  m.emissive.setHex(color);
  m.emissiveIntensity = 0;
  return m;
}
const RED = reflective(0xd32020);
const WHITE = reflective(0xf4f4ee);
const YELLOW = reflective(0xf2c230);
/** Reflective materials and how bright they glow at full night */
const REFLECTIVE: [THREE.MeshStandardMaterial, number][] = [[RED, 0.55], [WHITE, 0.45], [YELLOW, 0.5]];

interface Lamp {
  mat: THREE.MeshStandardMaterial;
  halo: THREE.SpriteMaterial;
}

function makeLamp(parent: THREE.Object3D, x: number, y: number, z: number): Lamp {
  const m = new THREE.MeshStandardMaterial({ color: 0xffa000, emissive: 0xff8a00, emissiveIntensity: 0.4, roughness: 0.4 });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8), m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  const halo = new THREE.SpriteMaterial({
    map: typeof document === 'undefined' ? undefined : radialTexture(), color: 0xffa630, transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const sprite = new THREE.Sprite(halo);
  sprite.scale.setScalar(1.6);
  sprite.position.set(x, y + 0.05, z);
  parent.add(sprite);
  return { mat: m, halo };
}

interface RoadblockVisual {
  group: THREE.Group;
  lamps: Lamp[];
}

/** A cleared roadblock: its own shapes and lamps go. The paint is shared by all of them, and the halo texture by the whole town. */
function removeRoadblock({ group, lamps }: RoadblockVisual): void {
  group.removeFromParent();
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose(); // sprites all share one built into three.js
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
  for (const l of lamps) {
    l.mat.dispose();
    l.halo.dispose();
  }
}

/** One sawhorse board in short alternating red and white blocks, so it reads striped */
function stripedBoard(parent: THREE.Object3D, len: number, h: number, y: number, phase: number): void {
  const n = Math.max(3, Math.round(len / 0.32));
  const w = len / n;
  for (let i = 0; i < n; i++) {
    parent.add(box(w * 0.98, h, 0.12, (i + phase) % 2 ? WHITE : RED, -len / 2 + (i + 0.5) * w, y, 0));
  }
}

/** Red and white striped sawhorses across the road, with flashing amber lamps on top */
function makeBlockade(r: Roadblock): RoadblockVisual {
  const g = new THREE.Group();
  const span = r.half * 2;
  const n = Math.max(3, Math.round(span / 2.6));
  const len = span / n - 0.12;
  const lamps: Lamp[] = [];
  for (let i = 0; i < n; i++) {
    const u = -r.half + (i + 0.5) * (span / n);
    const seg = new THREE.Group();
    seg.position.set(u, 0, 0);
    for (const s of [-1, 1]) seg.add(box(0.12, 1.0, 0.7, STEEL, s * (len / 2 - 0.15), 0.5, 0));
    stripedBoard(seg, len, 0.34, 0.92, 0);
    stripedBoard(seg, len * 0.9, 0.22, 0.5, 1);
    lamps.push(makeLamp(seg, 0, 1.2, 0));
    g.add(seg);
  }
  g.position.set(r.x, 0, r.z);
  // Built along local x: an 'x' roadblock lies across a north-south road as built; a 'z' one turns a quarter
  if (r.axis === 'z') g.rotation.y = Math.PI / 2;
  return { group: g, lamps };
}

/** A flat yellow-and-black strip with rows of steel spikes, and a flashing marker lamp at each end */
function makeSpikes(r: Roadblock): RoadblockVisual {
  const g = new THREE.Group();
  const span = r.half * 2;
  const count = Math.floor(span / 0.35);
  // Yellow and black blocks along the strip
  const blocks = Math.max(6, Math.round(span / 0.6));
  for (let i = 0; i < blocks; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(span / blocks, 0.05, 0.5), i % 2 ? BLACK : YELLOW);
    b.position.set(-r.half + (i + 0.5) * (span / blocks), 0.04, 0);
    b.receiveShadow = true;
    g.add(b);
  }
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
  const lamps: Lamp[] = [];
  for (const s of [-1, 1]) {
    g.add(box(0.3, 0.3, 0.3, YELLOW, s * (r.half + 0.1), 0.15, 0));
    lamps.push(makeLamp(g, s * (r.half + 0.1), 0.42, 0));
  }
  g.position.set(r.x, 0, r.z);
  if (r.axis === 'z') g.rotation.y = Math.PI / 2;
  return { group: g, lamps };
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

/**
 * The searchlight beam: an additive cone, brightest at the lamp and fading toward the ground and toward its edges,
 * so it reads as light (stars and signs still show through). Length 1 along -y from its origin, scaled to reach.
 */
function makeBeam(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const geo = new THREE.CylinderGeometry(0.2, LIGHT_RADIUS * 0.7, 1, 32, 8, true);
  geo.translate(0, -0.5, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xfff1c8) }, uOpacity: { value: 0.1 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vViewPos;
      varying vec3 vNormalView;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vViewPos;
      varying vec3 vNormalView;
      void main() {
        // edges: faces seen side-on are the cone's rim, so they fade out
        float facing = abs(dot(normalize(vNormalView), normalize(-vViewPos)));
        float edge = pow(facing, 2.5);
        // along: uv.y is 1 at the lamp and 0 on the ground
        float along = 0.15 + 0.85 * pow(vUv.y, 1.6);
        gl_FragColor = vec4(uColor * uOpacity * edge * along, 1.0);
      }`,
  });
  return { mesh: new THREE.Mesh(geo, m), mat: m };
}

/** One helicopter with its beam and the pool of light it throws */
interface HelicopterRig {
  parts: ReturnType<typeof makeHelicopter>;
  beam: ReturnType<typeof makeBeam>;
  pool: THREE.Mesh;
  poolMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

function makeRig(group: THREE.Group): HelicopterRig {
  const parts = makeHelicopter();
  const beam = makeBeam();
  const tex = typeof document === 'undefined' ? undefined : radialTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: tex, color: 0xfff1c8, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(LIGHT_RADIUS * 1.4, 28), poolMat);
  pool.rotation.x = -Math.PI / 2;
  // A bright rim round the pool so it still reads on sunlit ground
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffe27a, transparent: true, opacity: 0.85, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  });
  pool.add(new THREE.Mesh(new THREE.RingGeometry(LIGHT_RADIUS * 0.8, LIGHT_RADIUS * 1.1, 40), ringMat)); // lies flat with the pool
  group.add(parts.root, beam.mesh, pool);
  return { parts, beam, pool, poolMat, ringMat };
}

export function createHeatLadderVisuals(): {
  group: THREE.Group;
  /** `helis`: yours first, then your friends'. `viewer`: the light that really lights the ground is the one nearest to them */
  update(roadblocks: readonly Roadblock[], helis: readonly HelicopterView[], elapsedSec: number, nightFactor: number, viewer?: { x: number; z: number }): void;
  dispose(): void;
} {
  const group = new THREE.Group();
  group.name = 'heat_ladder';
  const shown = new Map<string, RoadblockVisual>();
  const rigs = [makeRig(group)];
  const hide = (r: HelicopterRig) => { r.parts.root.visible = r.beam.mesh.visible = r.pool.visible = false; };
  hide(rigs[0]);
  const spot = new THREE.SpotLight(0xfff1c8, 0, 120, 0.2, 0.5, 1.2);
  spot.castShadow = false;
  group.add(spot);
  group.add(spot.target);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);

  const update = (roadblocks: readonly Roadblock[], helis: readonly HelicopterView[], t: number, night: number, viewer?: { x: number; z: number }) => {
    const n = Math.max(0, Math.min(1, night));
    // Roadblocks: add new ones, drop cleared ones
    const ids = new Set(roadblocks.map((r) => r.id));
    for (const [id, vis] of shown) {
      if (ids.has(id)) continue;
      removeRoadblock(vis);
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
      vis.lamps.forEach((l, i) => {
        const on = flash !== (i % 2 === 1);
        l.mat.emissiveIntensity = (on ? 2.2 : 0.2) * (0.6 + 0.4 * n);
        l.halo.opacity = on ? 0.35 + 0.6 * n : 0.04;
      });
    }
    for (const [m, night] of REFLECTIVE) m.emissiveIntensity = night * n;

    // Helicopters
    const flying = helis.filter((h) => h.active);
    while (rigs.length < flying.length) rigs.push(makeRig(group));
    spot.intensity = 0;
    let nearest = Infinity;
    rigs.forEach((rig, i) => {
      const h = flying[i];
      if (!h) return hide(rig);
      const { parts, beam } = rig;
      parts.root.visible = true;
      beam.mesh.visible = rig.pool.visible = h.lightOn;
      parts.root.position.set(h.pos.x, h.pos.y + 1.1, h.pos.z);
      parts.root.rotation.set(0, h.yaw, 0);
      // Nose down a touch when it flies
      parts.root.rotateX(0.08);
      parts.rotor.rotation.y = t * 24 + i;
      parts.tailRotor.rotation.x = t * 40;
      const beat = Math.floor(t * 2.5 + i * 0.5) % 2 === 0;
      parts.red.emissiveIntensity = beat ? 1.6 : 0.15;
      parts.blue.emissiveIntensity = beat ? 0.15 : 1.6;
      if (!h.lightOn) return;
      parts.lamp.getWorldPosition(from);
      to.set(h.light.x, h.light.y + 0.05, h.light.z);
      const len = from.distanceTo(to);
      beam.mesh.position.copy(from);
      beam.mesh.scale.set(1, len, 1);
      // Point the cone's -y axis at the light pool
      beam.mesh.quaternion.setFromUnitVectors(down, to.clone().sub(from).normalize());
      beam.mat.uniforms.uOpacity.value = 0.05 + 0.3 * n;
      rig.pool.position.set(to.x, to.y + 0.03, to.z);
      rig.poolMat.opacity = 0.6 - 0.1 * n;
      rig.ringMat.opacity = 0.85 - 0.6 * n;
      const away = viewer ? Math.hypot(to.x - viewer.x, to.z - viewer.z) : i;
      if (away >= nearest) return;
      nearest = away;
      spot.position.copy(from);
      spot.target.position.copy(to);
      spot.intensity = 40 + 260 * n;
    });
  };
  const dispose = () => {
    for (const vis of shown.values()) removeRoadblock(vis);
    shown.clear();
    group.removeFromParent();
    group.traverse((o) => {
      const { geometry, material } = o as Partial<THREE.Mesh>;
      geometry?.dispose();
      if (material) for (const m of [material].flat()) m.dispose(); // not its texture: the halo is everyone's (atmosphere.ts)
    });
    spot.dispose();
  };
  return { group, update, dispose };
}
