import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import type { PeerStatePacket } from '../net/roomSync';
import type { Pedestrian } from '../sim/pedestrians';
import type { AgentState, ItemEntity, ItemKind } from '../data/types';

/**
 * Builds and batches the whole city with the real Blender models and fails if a painted mesh lost its colours,
 * or is drawn by a material that can't read the finish stored with them (artModels.ts).
 * Run by artScenarios.ts in its own process. With ART_STATS=1 it also lists what costs the most triangles.
 */
registerHooks({
  load: (url, context, next) => (/\.(glb|css|png|jpg|webp|mp3|ogg|wav)(\?|$)/.test(url)
    ? { format: 'module', source: 'export default "";', shortCircuit: true } : next(url, context)),
});
// cars load themselves over the web, which this process doesn't have: their stand-ins do here
const { warn } = console;
console.warn = (...args: unknown[]) => { if (!/^Could not load the /.test(String(args[0]))) warn(...args); };
// textures are painted on canvases: a blank one that accepts every drawing call will do, as only shapes are checked
const pen: unknown = new Proxy(() => {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 1 : key === 'data' ? new Uint8ClampedArray(4) : key === 'width' ? 1 : pen),
  set: () => true,
  apply: () => pen,
});
Object.assign(globalThis, { document: { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => pen }) } });

const { ITEM_TEMPLATES } = await import('../data/itemConfig');
const { createArtItem } = await import('../render/itemMeshes');
const { HARBOR_CITY } = await import('../data/harborCity');
const { artMaterial, hasArt, registerArt } = await import('../render/artModels');
const { buildCityScene } = await import('../render/sceneBuilder');
const { batchStaticMeshes } = await import('../render/staticBatcher');
const { getFacadeTexture } = await import('../render/atmosphere');
const { trafficCabin } = await import('../render/trafficDrivers');
const { createRemotePeerVisual } = await import('../render/remotePeerRig');
const { moveVehicleParts } = await import('../render/entityMeshes');
const { standIn } = await import('../sim/rideAlong');

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DIR = new URL('../../assets/models/art/', import.meta.url);

interface Gltf {
  accessors: { count: number; bufferView: number; byteOffset?: number; componentType: number; type: string }[];
  bufferViews: { byteOffset?: number }[];
  materials: { name: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }[];
  meshes: { primitives: { indices: number; material: number; attributes: { POSITION: number; NORMAL: number } }[] }[];
  nodes: { name: string; mesh?: number; children?: number[] }[];
  scenes: { nodes: number[] }[];
}
const read = (file: string): Gltf => {
  const data = readFileSync(new URL(file, DIR));
  return JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
};

/** The models of one file as the game's loader hands them over, read without a browser */
function models(file: string): THREE.Group {
  const data = readFileSync(new URL(file, DIR));
  const gltf = read(file), start = 20 + data.readUInt32LE(12) + 8;
  const numbers = (id: number) => {
    const a = gltf.accessors[id];
    const at = data.byteOffset + start + (gltf.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    const n = a.count * (a.type === 'VEC3' ? 3 : 1);
    const Type = a.componentType === 5126 ? Float32Array : a.componentType === 5125 ? Uint32Array : Uint16Array;
    return new Type(data.buffer.slice(at, at + n * Type.BYTES_PER_ELEMENT) as ArrayBuffer);
  };
  const scene = new THREE.Group();
  for (const id of gltf.scenes[0].nodes) {
    const model = new THREE.Group();
    model.name = gltf.nodes[id].name;
    for (const p of gltf.meshes[gltf.nodes[id].mesh!].primitives) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(numbers(p.attributes.POSITION), 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(numbers(p.attributes.NORMAL), 3));
      geometry.setIndex(new THREE.BufferAttribute(numbers(p.indices), 1));
      const { name, pbrMetallicRoughness } = gltf.materials[p.material];
      const [r, g, b] = pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1];
      model.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name, color: new THREE.Color(r, g, b) })));
    }
    scene.add(model);
  }
  return scene;
}

for (const file of readdirSync(DIR).filter((f) => f.endsWith('.glb'))) registerArt(models(file));
expect(hasArt('st_bench'), 'the models should be registered');
const { root } = buildCityScene(HARBOR_CITY);
expect(root.getObjectByName('loan-shark'), 'the batcher threw away the empty seat the loan shark is put in once he has loaded');
// painted windows run evenly up a wall however many bands it is split into, or they slide out of their frames
let bandedWalls = 0;
root.traverse((o) => {
  if (!(o instanceof THREE.Mesh) || !(o.geometry instanceof THREE.BoxGeometry) || o.material.map !== getFacadeTexture()) return;
  const { heightSegments: bands } = o.geometry.parameters;
  const { uv, normal } = o.geometry.attributes;
  if (bands < 2) return;
  bandedWalls++;
  const perWall = 2 * (bands + 1);
  for (let i = 0; i < uv.count; i += Math.abs(normal.getY(i)) > 0.5 ? 4 : perWall) {
    if (Math.abs(normal.getY(i)) > 0.5) continue;
    for (let row = 0; row <= bands; row++) for (const side of [0, 1]) {
      const at = i + row * 2 + side;
      const even = uv.getY(i) + ((uv.getY(i + perWall - 2) - uv.getY(i)) * row) / bands;
      expect(Math.abs(uv.getY(at) - even) < 1e-5 && Math.abs(uv.getX(at) - uv.getX(i + side)) < 1e-5, `the painted windows are bent on the wall at ${o.getWorldPosition(new THREE.Vector3()).toArray().map(Math.round)}`);
    }
  }
});
expect(bandedWalls > 5, `expected tall walls split into bands, found ${bandedWalls}`);
const hubs = () => { let n = 0; root.traverse((o) => { if (o.userData.awaitsModel) n++; }); return n; };
const hubsBefore = hubs();
batchStaticMeshes(root, []);
expect(hubsBefore > 0 && hubs() === hubsBefore, `display cars should keep the hubs their wheels load into: ${hubs()} of ${hubsBefore} left`);
let painted = 0;
/** Runs a material's shader changes on a bare shader and looks for the finish in the result */
const readsMarks = (m: THREE.Material): boolean => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
  return shader.vertexShader.split('varying float vFinish').length === 2 && shader.fragmentShader.split('varying float vFinish').length === 2;
};
const marked = new Map<THREE.BufferGeometry, boolean>();
const isMarked = (g: THREE.BufferGeometry): boolean => {
  let is = marked.get(g);
  if (is === undefined) {
    const { array, itemSize } = g.attributes.color;
    is = false;
    for (let i = 0; i < array.length && !is; i += itemSize) is = array[i] > 1.5;
    marked.set(g, is);
  }
  return is;
};
// the people at the wheel in traffic are copies of the art people, drawn with a cloth that doesn't read finishes
for (const { attributes: { color } } of trafficCabin.drivers('sedan', new THREE.Group())) {
  const paints = new Set(Array.from({ length: color.count }, (_, i) => [color.getX(i), color.getY(i), color.getZ(i)].map((c) => c.toFixed(2)).join()));
  expect(paints.size >= 6, `a driver in traffic has only ${paints.size} colours`);
  expect(Array.from({ length: color.count }, (_, i) => color.getX(i)).every((red) => red <= 1), 'a driver in traffic still carries finishes in their colours');
}
// on a slope a friend's car leans as one piece, wheels and all
const friend = {
  peerId: 'friend', name: 'Vinnie', bayIndex: 1, ts: 0, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0.2, roll: 0.1, speed: 0,
  inVehicle: true, archetype: 'sedan', vehicleId: 'v',
} as unknown as PeerStatePacket;
const seen = createRemotePeerVisual(friend);
moveVehicleParts(seen.vehicleRig, standIn(friend, seen.motion), 0);
seen.root.updateMatrixWorld(true);
const lean = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion());
const apart = lean(seen.vehicleRig.bodyGroup).angleTo(lean(seen.vehicleRig.sprungWheels!.group));
expect(apart < 0.001, `a friend's wheels lean ${apart.toFixed(2)} rad away from their car`);
expect(readsMarks(artMaterial('metal').clone()), 'a copy of the art material should still read the finish');
let metal = 0;
const all = new Map<string, number>(), shadows = new Map<string, number>();
root.traverse((o) => {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh) return;
  const copies = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
  const triangles = (mesh.geometry.index ?? mesh.geometry.attributes.position).count / 3 * copies;
  const name = mesh.name || '(unnamed)';
  all.set(name, (all.get(name) ?? 0) + triangles);
  if (mesh.castShadow) shadows.set(name, (shadows.get(name) ?? 0) + triangles);
  for (const m of [mesh.material].flat()) {
    if (!m.vertexColors) continue;
    painted++;
    expect(mesh.geometry.attributes.color, `${name} lost its painted colours and would be drawn black`);
    if (!isMarked(mesh.geometry)) continue;
    metal++;
    expect(readsMarks(m), `${name} has metal or gloss parts that its material can't read: they would be drawn pink`);
  }
});
// crates and bags on the ground catch the street lamps, or they are black shapes at night
let lit = 0;
for (const kind of Object.keys(ITEM_TEMPLATES) as ItemKind[]) {
  createArtItem(kind)?.root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!(m instanceof THREE.MeshStandardMaterial)) return;
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader, uniforms: {} };
    m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader.includes('lampGlow') && readsMarks(m), `a ${kind} should catch the street lamps and keep its finish`);
    lit++;
  });
}
expect(lit >= 7, `expected every crate and bag to have a painted model, found ${lit} parts`);
expect(painted > 100, `expected the city to use the painted models, found ${painted}`);
expect(metal > 50, `expected plenty of metal and gloss parts, found ${metal}`);
if (process.env.ART_STATS) {
  for (const [what, list] of [['all', all], ['shadows', shadows]] as const) {
    console.log(`${what}: ${Math.round([...list.values()].reduce((a, b) => a + b, 0))}`);
    for (const [n, t] of [...list].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`  ${Math.round(t)} ${n}`);
  }
}

// People's hands hang from their wrists, which are still empty when the arm is batched (#458)
const { createAgentRig, syncAgentRig, dressGuard } = await import('../render/entityMeshes');
const { PALLET_HOLD } = await import('../render/crewPose');
const rig = createAgentRig(0x334155, 0x94a3b8);
for (const arm of [rig.leftArm, rig.rightArm]) {
  expect(arm.userData.wrist.parent === arm.userData.elbow, 'the wrist came off the arm, so the crew have no hands');
}
const carrier = {
  id: 'a', isLocal: true, alive: true, vehicleId: null, masked: false, activeSlot: 0, slots: ['load', null, null], yaw: 0, pitch: 0, walkPhase: 0,
  pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 },
} as unknown as Parameters<typeof syncAgentRig>[1];
syncAgentRig(rig, carrier, false, PALLET_HOLD);
expect(rig.root.userData.strap.visible, 'a load you carry should hang in the lifting strap');
syncAgentRig(rig, carrier, false, true);
expect(!rig.root.userData.strap.visible, "a friend whose load isn't known here should not hold an empty strap");

// a driver's hands reach the wheel, straight on and turned, however far it is from the seat (#238)
const { sitInCar } = await import('../render/carCrew');
const { carSeat } = await import('../sim/carSeats');
for (const [kind, ahead] of [['sedan', 0.7], ['van', 0.75], ['exotic', 0.75], ['offroad', 0.45]] as const) {
  const seat = carSeat(kind, 'driver')!;
  const wheel = { hub: new THREE.Vector3(seat.x, seat.y + 0.32, seat.z + ahead), radius: 0.19, tilt: 0.36 };
  const rig = createAgentRig(0, 0);
  for (const steer of [-0.5, 0, 0.5]) {
    sitInCar(rig, { bodyGroup: new THREE.Group(), steering: () => wheel } as never, kind, 'driver', false, steer);
    rig.root.updateMatrixWorld(true);
    for (const arm of [rig.leftArm, rig.rightArm]) {
      const hand = (arm.userData.elbow as THREE.Group).localToWorld(new THREE.Vector3(0, -0.325, 0)).sub(wheel.hub);
      expect(Math.abs(hand.length() - wheel.radius) < 0.03, `${kind}: steering ${steer}, a hand is ${hand.length().toFixed(2)} m from the hub of a wheel with a ${wheel.radius} m rim`);
    }
  }
}

// The Gem Exchange's guards (#558) get dressed on whatever body they have: a throw here stops the whole game from drawing
expect(hasArt('person_civ_torso'), 'the people should have their shaped bodies by now');
const guard = createAgentRig(0xb9c4cc, 0xd5dce0);
const before = guard.head.children.length;
dressGuard(guard);
expect(guard.head.children.length > before, 'a guard should wear a cap');

// The first-person gun reaches with arms of its own (#650): a throw there stops the game from drawing too
const { FpsGun } = await import('../render/fpsGun');
const { GUNS } = await import('../data/gunConfig');
const camera = new THREE.PerspectiveCamera();
for (const kind of Object.keys(GUNS) as (keyof typeof GUNS)[]) {
  const fps = new FpsGun();
  const agent = { id: 'a', vel: { x: 0, y: 0, z: 0 }, aiming: false } as unknown as AgentState;
  const gun = { id: 'g', kind } as ItemEntity;
  for (let i = 0; i < 40; i++) fps.update({ camera, show: true, agent, gun, shotEvents: [], simSec: i / 60, dt: 1 / 60, bay: 1 });
  expect(fps.visible, `the ${kind} should be up in first person`);
}

// The crowd is one draw of bodies and one of contact shadows, and leaves out only people the camera can't see
const { PedestrianMeshes } = await import('../render/pedestrianMeshes');
const people = Array.from({ length: 40 }, (_, id) => ({
  id, pos: new THREE.Vector3(Math.sin(id * 2.4) * (2 + id), 0, Math.cos(id * 2.4) * (2 + id)), yaw: id, speed: 0, near: true, // synthetic fixture
  state: id % 5 ? 'idle' : 'heldUp', health: 150, scale: 0.94, rise: 0, faceUp: false, fade: 1,
})) as unknown as Pedestrian[];
const crowd = new PedestrianMeshes(people.length), everyone = new PedestrianMeshes(people.length);
expect(crowd.shaped && everyone.shaped && crowd.root.children.length === 2, 'a crowd with the real models should be two draws');
const eye = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500), view = new THREE.Frustum(), corner = new THREE.Vector3();
eye.position.y = 1.7;
const inView = (points: Float32Array) => {
  let n = 0;
  for (let i = 0; i < points.length; i += 3) if (view.containsPoint(corner.fromArray(points, i))) n++;
  return n;
};
everyone.update(people, eye.position, 1);
expect(everyone.shaped.count === people.length * 13 + people.filter((p) => p.id % 6 === 0 || p.id % 11 === 3).filter((p) => eye.position.distanceTo(corner.copy(p.pos)) < 40).length, `${everyone.shaped.count} parts for ${people.length} people`);
let fewest = Infinity;
for (let turn = 0; turn < 24; turn++) {
  eye.rotation.y = (turn / 24) * Math.PI * 2;
  crowd.update(people, eye.position, 1, 1, eye);
  view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
  const [drawn, all] = [inView(crowd.shaped.corners()), inView(everyone.shaped.corners())];
  expect(drawn === all && all > 0, `turned ${turn * 15} degrees, ${all - drawn} of ${all} corners in view are not drawn`);
  fewest = Math.min(fewest, crowd.shaped.count);
}
expect(fewest < everyone.shaped.count / 2, 'people behind the camera should be left out');
eye.position.y = 200;
eye.rotation.set(Math.PI / 2, 0, 0);
crowd.update(people, eye.position, 1, 1, eye);
expect(crowd.root.children.every((o) => !o.visible), 'with nobody in view the crowd should cost no draws');
