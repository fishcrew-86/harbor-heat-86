import { PedestrianMeshes } from '../../render/pedestrianMeshes';
import * as THREE from 'three';
import { GANGS, isPrinter } from '../../data/itemConfig';
import type { GangId, ItemKind, VehicleArchetypeId } from '../../data/types';
import { VEHICLE_ARCHETYPES } from '../../data/vehicleConfig';
import { createAgentRig, createItemRig, createVehicleRig } from '../../render/entityMeshes';
import { createGunModel, GUN_KINDS, gunModelsSettled, SUPPRESSIBLE, type GunKind } from '../../render/gunMeshes';
import { createItem } from '../../sim/itemSystem';
import { GameSimulation } from '../../sim/simulation';

/**
 * Everything the Look harness can put on the turntable: `npm run look -- model <id>`.
 *
 * Adding a new 3D model? Register a factory in CUSTOM_MODELS (id -> () => Object3D) so agents
 * can inspect it. Models must face +Z (game forward), stand on y = 0, and use metres.
 * Imported .glb/.gltf files need no registration: `npm run look -- model path/to/model.glb`.
 */
export const CUSTOM_MODELS: Record<string, () => THREE.Object3D> = {
  pedestrian: () => {
    const mesh = new PedestrianMeshes(1);
    mesh.update([{ id: 0, pos: new THREE.Vector3(), yaw: 0, speed: 0, near: true, state: 'idle' }],
      new THREE.Vector3(), 0);
    return mesh.root;
  },
};

const ITEM_KINDS: ItemKind[] = ['cash_dirty', 'cyber_stash', 'vault_duffel', 'freight_pallet', 'garbage_bag', 'sidearm', 'printer_small', 'printer_medium', 'printer_huge'];
const AGENT_LOOKS = ['player', 'police', 'civilian', 'fleet_driver', ...Object.keys(GANGS).map((g) => `gang:${g}`)];

export function listModelIds(): string[] {
  return [
    ...(Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[]).flatMap((a) => [`vehicle:${a}`, `vehicle:${a}+ram`]),
    ...AGENT_LOOKS.map((a) => `agent:${a}`),
    ...ITEM_KINDS.map((k) => `item:${k}`),
    ...['gun', 'held'].flatMap((v) => GUN_KINDS.flatMap((g) => [`${v}:${g}`, ...(SUPPRESSIBLE.includes(g) ? [`${v}:${g}+suppressed`] : [])])),
    ...Object.keys(CUSTOM_MODELS),
  ];
}

let colorSource: GameSimulation | null = null;
/** Real in-game colours come from a throwaway simulation's spawned entities */
function sim(): GameSimulation {
  colorSource ??= new GameSimulation(`look-colors-${Date.now()}`);
  return colorSource;
}

/** Support hand on each long gun: (y, z) in the gun's own space */
const SUPPORT: Record<Exclude<GunKind, 'pistol'>, [number, number]> = { smg: [0.0, 0.17], bolt_rifle: [0.0, 0.27], shotgun: [0.01, 0.34], assault_rifle: [0.04, 0.27], machine_gun: [0.01, 0.34] };

/** The player holding a gun, for judging its size and grip: the 9mm raised, long guns across the body in both hands */
function holdGun(kind: GunKind, suppressed: boolean): THREE.Object3D {
  const { root, body, rightArm, leftArm } = createAgentRig(0x334155, 0x94a3b8);
  const { root: gun } = createGunModel(kind, suppressed);
  const HAND = 0.67;
  const down = new THREE.Vector3(0, -1, 0);
  const aim = (arm: THREE.Object3D, dir: THREE.Vector3) => arm.quaternion.setFromUnitVectors(down, dir);
  body.add(gun);
  if (kind === 'pistol') {
    aim(rightArm, new THREE.Vector3(0.2, 0, 1).normalize());
    aim(leftArm, new THREE.Vector3(-0.58, -0.08, 1).normalize());
    gun.position.copy(rightArm.position).addScaledVector(new THREE.Vector3(0.2, 0.04, 1).normalize(), HAND + 0.03);
    return root;
  }
  const rightDir = new THREE.Vector3(0.14, -0.62, 0.5).normalize();
  const right = rightArm.position.clone().addScaledVector(rightDir, HAND);
  const [y, z] = SUPPORT[kind];
  // the left hand goes where the gun's fore-end is: search its reach for that distance from the right hand, furthest forward
  let best = { cost: Infinity, dir: new THREE.Vector3(0, -1, 0) };
  for (let yaw = -1.4; yaw <= 0.4; yaw += 0.02) for (let pitch = -1.4; pitch <= 0; pitch += 0.02) {
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const p = leftArm.position.clone().addScaledVector(dir, HAND);
    const cost = Math.abs(p.distanceTo(right) - Math.hypot(y, z)) * 20 - p.z;
    if (cost < best.cost) best = { cost, dir };
  }
  aim(rightArm, rightDir);
  aim(leftArm, best.dir);
  gun.position.copy(right);
  gun.lookAt(leftArm.position.clone().addScaledVector(best.dir, HAND)); // the body stands at the origin, so local is world here
  gun.rotateX(Math.atan2(y, z));
  void gunModelsSettled().then(() => {
    for (const leg of ['bipod_l', 'bipod_r']) gun.getObjectByName(leg)?.rotation.set(Math.PI / 2, 0, 0);
  });
  return root;
}

export async function buildModel(id: string): Promise<THREE.Object3D> {
  if (CUSTOM_MODELS[id]) return CUSTOM_MODELS[id]();

  const [kind, rawArg = ''] = id.split(/:(.*)/s);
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
    if (!match && !gang && rawArg !== 'fleet_driver') throw new Error(`Unknown agent look "${rawArg}". Try: ${AGENT_LOOKS.join(', ')}`);
    return createAgentRig(match?.suitColor ?? gang?.suit ?? 0x334155, match?.tieColor ?? gang?.tie ?? 0x94a3b8).root;
  }
  if (kind === 'gun' || kind === 'held') {
    const [gunKind, mod] = rawArg.split('+') as [GunKind, string | undefined];
    if (!GUN_KINDS.includes(gunKind)) throw new Error(`Unknown gun "${rawArg}". Try: ${GUN_KINDS.join(', ')}`);
    const suppressed = mod === 'suppressed';
    if (suppressed && !SUPPRESSIBLE.includes(gunKind)) throw new Error(`The ${gunKind} takes no suppressor`);
    if (kind === 'held') return holdGun(gunKind, suppressed);
    const { root } = createGunModel(gunKind, suppressed);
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
    await gunModelsSettled();
    const box = new THREE.Box3().setFromObject(rig, true);
    const holder = new THREE.Group();
    rig.position.set(0, -box.min.y, 0);
    holder.add(rig);
    return holder;
  }
  throw new Error(`Unknown model "${id}". Run: npm run look -- list`);
}
