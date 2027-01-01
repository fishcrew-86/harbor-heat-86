import { artModel, artNames, hasArt } from '../../render/artModels';
import { PALLET_HOLD, STRIDE_RATE } from '../../render/crewPose';
import { PedestrianMeshes } from '../../render/pedestrianMeshes';
import * as THREE from 'three';
import { GUN_ITEM_KINDS, hasPart } from '../../data/gunConfig';
import { GANGS, isPrinter } from '../../data/itemConfig';
import type { GangId, ItemKind, VehicleArchetypeId } from '../../data/types';
import { VEHICLE_ARCHETYPES } from '../../data/vehicleConfig';
import { CREW_LOOKS } from '../../render/crewLooks';
import { dressCrew } from '../../render/crewMeshes';
import { createAgentRig, createItemRig, createVehicleRig, reachWithArm, syncAgentRig } from '../../render/entityMeshes';
import { createGunModel, GUN_KINDS, gunModelsSettled, SUPPRESSIBLE, type GunFit, type GunKind } from '../../render/gunMeshes';
import { foldBipod, poseLongGun } from '../../render/gunPoses';
import { createItem } from '../../sim/itemSystem';
import type { Pedestrian } from '../../sim/pedestrians';
import { hipCentre, makeRagdoll, pushRagdoll, standingPoints, stepRagdoll, type Ragdoll } from '../../sim/ragdoll';
import { GameSimulation } from '../../sim/simulation';

function person(over: Partial<Pedestrian>): THREE.Object3D {
  const mesh = new PedestrianMeshes(1);
  const people: Pedestrian[] = [{ id: 0, pos: new THREE.Vector3(), yaw: 0, speed: 0, near: true, state: 'idle', health: 150, scale: 0.94, rise: 0, faceUp: false, fade: 1, ...over }];
  // a second of drawing, so poses that blend in over time (hands up) have finished
  for (let t = 0; t <= 1; t += 0.25) mesh.update(people, new THREE.Vector3(), t);
  if (mesh.shaped) {
    // the body's shape is only known to its shader: this is what the turntable measures
    const outline = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(mesh.shaped.corners(), 3)));
    outline.visible = false;
    mesh.root.add(outline);
  }
  return mesh.root;
}

/** Someone knocked over from behind, three seconds later, lying at the origin */
function fallen(): Ragdoll {
  const body = makeRagdoll(standingPoints({ x: 0, y: 0, z: 0 }, 0, 0.94), { x: 0, y: 0, z: 0 });
  pushRagdoll(body, { x: 0, y: 1.1, z: -0.2 }, { x: 0.6, y: 0, z: 3 }, 1); // synthetic fixture
  for (let i = 0; i < 180; i++) stepRagdoll(body, { groundAt: () => ({ y: 0, isWater: false }), boxes: [], cars: [] }, 1 / 60);
  const hip = hipCentre(body);
  for (const list of [body.points, body.prev]) for (const point of list) { point.x -= hip.x; point.z -= hip.z; }
  return body;
}

/**
 * Everything the Look harness can put on the turntable: `npm run look -- model <id>`.
 *
 * Adding a new 3D model? Register a factory in CUSTOM_MODELS (id -> () => Object3D) so agents
 * can inspect it. Models must face +Z (game forward), stand on y = 0, and use metres.
 * Imported .glb/.gltf files need no registration: `npm run look -- model path/to/model.glb`.
 */
export const CUSTOM_MODELS: Record<string, () => THREE.Object3D> = {
  pedestrian: () => person({}),
  'pedestrian:limp': () => person({ state: 'down', ragdoll: fallen() }),
  'pedestrian:rising': () => person({ state: 'gettingUp', ragdoll: fallen(), rise: 0.5 }),
  'pedestrian:heldUp': () => person({ state: 'heldUp' }),
  'pedestrian:calling': () => person({ id: 9, call: { run: 0 } as Pedestrian['call'] }),
  'pedestrian:fading': () => person({ id: 5, fade: 0.5 }),
  ...Object.fromEntries(Array.from({ length: 24 }, (_, id) => [`pedestrian:${id}`, () => person({ id })])),
};

const ITEM_KINDS: ItemKind[] = ['cash_dirty', 'cyber_stash', 'lab_sample', 'organ_cooler', 'street_package', 'order_parcel', 'vault_duffel', 'smuggle_crate', 'freight_pallet', 'garbage_bag', ...GUN_ITEM_KINDS, 'printer_small', 'printer_medium', 'printer_huge', 'rat_pen',
  'moving_box', 'moving_crate', 'power_cooler', 'battery_bank', 'vent_filter', 'cyber_bench', 'tool_locker', 'laptop', 'fleet_screen', 'key_rack', 'corkboard'];
const AGENT_LOOKS = ['player', 'police', 'civilian', 'fleet_driver', 'fare', ...Object.keys(GANGS).map((g) => `gang:${g}`)];

/** `crew:<bay>+<pose>` */
const CREW_POSES = ['masked', 'walk', 'run', 'light', 'bulk', 'aim'];

export function listModelIds(): string[] {
  return [
    ...(Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[]).flatMap((a) => [`vehicle:${a}`, `vehicle:${a}+ram`]),
    ...AGENT_LOOKS.map((a) => `agent:${a}`),
    ...CREW_LOOKS.flatMap((_, i) => ['', ...CREW_POSES.map((p) => `+${p}`)].map((p) => `crew:${i + 1}${p}`)),
    ...ITEM_KINDS.map((k) => `item:${k}`),
    ...['gun', 'held'].flatMap((v) => GUN_KINDS.flatMap((g) => [`${v}:${g}`, ...(SUPPRESSIBLE.includes(g) ? [`${v}:${g}+suppressed`] : []), `${v}:${g}+parts`])),
    ...Object.keys(CUSTOM_MODELS),
  ];
}

let colorSource: GameSimulation | null = null;
/** Real in-game colours come from a throwaway simulation's spawned entities */
function sim(): GameSimulation {
  colorSource ??= new GameSimulation(`look-colors-${Date.now()}`);
  return colorSource;
}

/** The player aiming a gun, for judging its size and grip: the 9mm in both hands, long guns from the shoulder */
function holdGun(kind: GunKind, fit: GunFit): THREE.Object3D {
  const rig = createAgentRig(0x334155, 0x94a3b8);
  const gun = createGunModel(kind, fit);
  rig.root.add(gun.root);
  if (kind === 'pistol') {
    gun.root.position.set(-0.05, 1.46, 0.54);
    rig.root.updateMatrixWorld(true);
    const reach = (arm: THREE.Group, x: number, y: number, z: number, pole: THREE.Vector3) =>
      reachWithArm(arm, rig.body.worldToLocal(gun.root.localToWorld(new THREE.Vector3(x, y, z))), pole);
    reach(rig.rightArm, 0, -0.04, -0.05, new THREE.Vector3(-0.5, -1, 0));
    reach(rig.leftArm, 0.05, -0.06, -0.03, new THREE.Vector3(0.5, -1, 0));
    return rig.root;
  }
  poseLongGun(rig, gun.root, kind, true, 0, hasPart(fit, 'grip'));
  void gunModelsSettled().then(() => foldBipod(gun));
  return rig.root;
}

/** A crew member by garage bay */
async function crewMember(bay: number, pose?: string): Promise<THREE.Object3D> {
  if (!(bay >= 1 && bay <= CREW_LOOKS.length)) throw new Error(`Crew looks run from crew:1 to crew:${CREW_LOOKS.length}`);
  if (pose && !CREW_POSES.includes(pose)) throw new Error(`Unknown crew pose "${pose}". Try: ${CREW_POSES.join(', ')}`);
  const rig = createAgentRig(0x334155, 0x94a3b8);
  await dressCrew(rig, bay);
  // the pose the game would use: standing, or mid-stride
  const me = sim().getLocalAgent();
  const loaded = pose === 'light' || pose === 'bulk';
  const walking = loaded || pose === 'walk';
  const a = { ...me, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: pose === 'run' ? 7 : walking ? 2.5 : 0 }, yaw: 0, pitch: 0, vehicleId: null, masked: pose === 'masked', walkPhase: Math.PI / 2 / STRIDE_RATE, slots: loaded ? ['load', null, null] : [null, null, null], activeSlot: 0 };
  syncAgentRig(rig, a as typeof me, false, pose === 'bulk' && PALLET_HOLD, pose === 'aim' ? 'aim' : 'none');
  return rig.root;
}

export async function buildModel(id: string): Promise<THREE.Object3D> {
  if (CUSTOM_MODELS[id]) return CUSTOM_MODELS[id]();

  const [kind, rawArg = ''] = id.split(/:(.*)/s);
  if (kind === 'art') {
    if (!hasArt(rawArg)) throw new Error(`Unknown art model "${rawArg}". Try: ${artNames().join(', ')}`);
    return artModel(rawArg);
  }
  if (kind === 'vehicle') {
    const [arch, mod] = rawArg.split('+') as [VehicleArchetypeId, string | undefined];
    if (!VEHICLE_ARCHETYPES[arch]) throw new Error(`Unknown vehicle archetype "${arch}". Try: ${Object.keys(VEHICLE_ARCHETYPES).join(', ')}`);
    const real = sim().vehicles.find((v) => v.archetype === arch);
    return createVehicleRig({
      archetype: arch,
      color: real?.color ?? 0x8899aa,
      accentColor: real?.accentColor ?? 0x00d4ff,
      hasRamBumper: mod === 'ram' || Boolean(real?.hasRamBumper),
    }).root;
  }
  if (kind === 'crew' || id === 'agent:player') {
    const [bay, pose] = kind === 'crew' ? rawArg.split('+') : ['1'];
    return crewMember(Number(bay), pose);
  }
  if (kind === 'agent') {
    const agents = sim().agents;
    const match =
      rawArg === 'player'
        ? agents.find((a) => a.isLocal)
        : rawArg === 'police'
          ? agents.find((a) => a.isPolice)
          : rawArg === 'fleet_driver'
            ? agents.find((a) => a.isFleetDriver)
            : rawArg.startsWith('gang:')
              ? agents.find((a) => a.gang === (rawArg.slice(5) as GangId))
              : agents.find((a) => !a.isLocal && !a.isPolice && !a.gang && !a.isFleetDriver);
    const gang = rawArg.startsWith('gang:') ? GANGS[rawArg.slice(5) as GangId] : undefined;
    if (!match && !gang && rawArg !== 'fleet_driver' && !['civilian', 'fare'].includes(rawArg)) throw new Error(`Unknown agent look "${rawArg}". Try: ${AGENT_LOOKS.join(', ')}`);
    return createAgentRig(match?.suitColor ?? gang?.suit ?? ({ fleet_driver: 0x1e3a5f, fare: 0xffb322 }[rawArg] ?? 0x334155), match?.tieColor ?? gang?.tie ?? 0x94a3b8).root;
  }
  if (kind === 'gun' || kind === 'held') {
    const [gunKind, mod] = rawArg.split('+') as [GunKind, string | undefined];
    if (!GUN_KINDS.includes(gunKind)) throw new Error(`Unknown gun "${rawArg}". Try: ${GUN_KINDS.join(', ')}`);
    const suppressed = mod === 'suppressed';
    if (suppressed && !SUPPRESSIBLE.includes(gunKind)) throw new Error(`The ${gunKind} takes no suppressor`);
    const fit: GunFit = { suppressor: suppressed ? 'fitted' : undefined, gunParts: mod === 'parts' ? ['magazine', 'sight', 'grip'] : [] };
    if (kind === 'held') return holdGun(gunKind, fit);
    const { root } = createGunModel(gunKind, fit);
    await gunModelsSettled();
    root.position.y = -new THREE.Box3().setFromObject(root, true).min.y;
    return root;
  }
  if (kind === 'item') {
    if (!ITEM_KINDS.includes(rawArg as ItemKind)) throw new Error(`Unknown item kind "${rawArg}". Try: ${ITEM_KINDS.join(', ')}`);
    // Item rigs pivot at their centre (ItemEntity.pos is the centre) — lift onto the grid for viewing
    const itemRig = createItemRig(createItem(rawArg, { x: 0, y: 0, z: 0 }));
    const rig = itemRig.root;
    // a printer is shown working, with its tray part full
    if (isPrinter(rawArg as ItemKind)) itemRig.syncPrinter?.({ stored: 600, printedToday: 600, status: 'printing' }, true);
    // and a pen with rats of both kinds, a litter, feed and a few boxes
    itemRig.syncRats?.({ feedSec: 220, feed: 'premium', litterSec: 60, litterAteChow: false, grown: { feeder: 5, fancy: 4 }, boxed: { feeder: 6, fancy: 9 }, status: 'breeding' }, 1);
    await gunModelsSettled();
    const box = new THREE.Box3().setFromObject(rig, true);
    const holder = new THREE.Group();
    rig.position.set(0, -box.min.y, 0);
    holder.add(rig);
    return holder;
  }
  throw new Error(`Unknown model "${id}". Run: npm run look -- list`);
}
