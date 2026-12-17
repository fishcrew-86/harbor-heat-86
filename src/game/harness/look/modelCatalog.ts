import { PedestrianMeshes } from '../../render/pedestrianMeshes';
import * as THREE from 'three';
import { GANGS, isPrinter } from '../../data/itemConfig';
import type { GangId, ItemKind, VehicleArchetypeId } from '../../data/types';
import { VEHICLE_ARCHETYPES } from '../../data/vehicleConfig';
import { CREW_LOOKS } from '../../render/crewLooks';
import { dressCrew } from '../../render/crewMeshes';
import { createAgentRig, createItemRig, createVehicleRig, reachWithArm, setMasked, syncAgentRig } from '../../render/entityMeshes';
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
    mesh.update([{ id: 0, pos: new THREE.Vector3(), yaw: 0, speed: 0, near: true, state: 'idle', health: 150, scale: 0.94, rise: 0, faceUp: false, fade: 1 }],
      new THREE.Vector3(), 0);
    return mesh.root;
  },
};

const ITEM_KINDS: ItemKind[] = ['cash_dirty', 'cyber_stash', 'vault_duffel', 'freight_pallet', 'garbage_bag', 'sidearm', 'printer_small', 'printer_medium', 'printer_huge'];
const AGENT_LOOKS = ['player', 'police', 'civilian', 'fleet_driver', ...Object.keys(GANGS).map((g) => `gang:${g}`)];

/** `crew:<bay>+<pose>` */
const CREW_POSES = ['masked', 'walk', 'run', 'light', 'bulk', 'aim'];

export function listModelIds(): string[] {
  return [
    ...(Object.keys(VEHICLE_ARCHETYPES) as VehicleArchetypeId[]).flatMap((a) => [`vehicle:${a}`, `vehicle:${a}+ram`]),
    ...AGENT_LOOKS.map((a) => `agent:${a}`),
    ...CREW_LOOKS.flatMap((_, i) => ['', ...CREW_POSES.map((p) => `+${p}`)].map((p) => `crew:${i + 1}${p}`)),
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

/** Each long gun: where its butt ends and where the support hand goes (y, z) in the gun's own space, and how far side on to stand */
const STOCKED: Record<Exclude<GunKind, 'pistol'>, { butt: number; support: [number, number]; turn: number }> = {
  smg: { butt: -0.355, support: [-0.01, 0.145], turn: -0.3 },
  bolt_rifle: { butt: -0.43, support: [-0.02, 0.27], turn: -0.75 },
  shotgun: { butt: -0.42, support: [0.0, 0.33], turn: -0.75 },
  assault_rifle: { butt: -0.418, support: [0.015, 0.26], turn: -0.75 },
  machine_gun: { butt: -0.435, support: [-0.02, 0.3], turn: -0.75 },
};

/** The player aiming a gun, for judging its size and grip: the 9mm in both hands, long guns from the shoulder */
function holdGun(kind: GunKind, suppressed: boolean): THREE.Object3D {
  const { root, body, rightArm, leftArm, maskMesh } = createAgentRig(0x334155, 0x94a3b8);
  const { root: gun } = createGunModel(kind, suppressed);
  root.add(gun);
  const reach = (arm: THREE.Group, x: number, y: number, z: number, pole: THREE.Vector3) => {
    root.updateMatrixWorld(true);
    reachWithArm(arm, body.worldToLocal(gun.localToWorld(new THREE.Vector3(x, y, z))), pole);
  };
  if (kind === 'pistol') {
    gun.position.set(-0.05, 1.46, 0.54);
    reach(rightArm, 0, -0.04, -0.05, new THREE.Vector3(-0.5, -1, 0));
    reach(leftArm, 0.05, -0.06, -0.03, new THREE.Vector3(0.5, -1, 0));
    return root;
  }
  // side on, left shoulder forward, the butt in the right shoulder and the face still towards the target
  const { butt, support, turn } = STOCKED[kind];
  body.rotation.y = turn;
  maskMesh.parent!.rotation.y = -turn;
  gun.position.set(-0.18, 1.41, (turn < -0.5 ? -0.03 : 0.07) - butt);
  reach(rightArm, 0, -0.035, -0.05, new THREE.Vector3(-1, -0.8, -0.2));
  reach(leftArm, 0, ...support, new THREE.Vector3(0.1, -1, 0));
  void gunModelsSettled().then(() => {
    for (const leg of ['bipod_l', 'bipod_r']) gun.getObjectByName(leg)?.rotation.set(Math.PI / 2, 0, 0);
  });
  return root;
}

/** A crew member by garage bay */
async function crewMember(bay: number, pose?: string): Promise<THREE.Object3D> {
  if (!(bay >= 1 && bay <= CREW_LOOKS.length)) throw new Error(`Crew looks run from crew:1 to crew:${CREW_LOOKS.length}`);
  if (pose && !CREW_POSES.includes(pose)) throw new Error(`Unknown crew pose "${pose}". Try: ${CREW_POSES.join(', ')}`);
  const rig = createAgentRig(0x334155, 0x94a3b8);
  await dressCrew(rig, bay);
  if (pose === 'masked') setMasked(rig, true);
  else if (pose) {
    // mid-stride, with the pose the game would use
    const me = sim().getLocalAgent();
    const loaded = pose === 'light' || pose === 'bulk';
    const a = { ...me, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: pose === 'run' ? 7 : pose === 'aim' ? 0 : 2.5 }, yaw: 0, pitch: 0, vehicleId: null, walkPhase: Math.PI / 2, slots: loaded ? ['load', null, null] : [null, null, null], activeSlot: 0 };
    syncAgentRig(rig, a as typeof me, false, pose === 'bulk', pose === 'aim' ? 'aim' : 'none');
  }
  return rig.root;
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
