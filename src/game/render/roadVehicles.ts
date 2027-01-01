import * as THREE from 'three';
import { ROAD_LAYOUT, type RoadKind } from '../data/roadLayout';
import type { VehicleArchetypeId, VehicleState } from '../data/types';
import { finishesOf } from '../data/carPaint';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { carPaint, stripeStandsOut } from './carPaintMaterial';
import { glowsAtNight } from './atmosphere';
import type { VehicleRig } from './entityMeshes';
import { packCity } from './cityPack';
import { createFarCar } from './farCar';
import { createDamageSmoke, SMOKE_ENGINE } from './damageSmoke';
import { batchStaticMeshes } from './staticBatcher';
import { tyreSwapper } from './shreddedTyre';
import { mountVehicleModel } from './vehicleModels';
import { createTowGear, towBeacons, TOW_PARTS, type TowGear } from './towGear';

const flat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
const lit = (color: number, day: number, night: number) => glowsAtNight(new THREE.MeshStandardMaterial({ color, emissive: color, flatShading: true }), 'emissiveIntensity', day, night);

let sharedPaint: Record<string, THREE.Material> | undefined;
/** Everything that is the same on every car. Cabin trim that isn't listed keeps the model's own colours. */
export const roadPaint = () => (sharedPaint ??= {
  trim: flat(0x24272e, 0.75, 0.1),
  chrome: flat(0xf2f5f8, 0.22, 0.25), // low metal, so it reads as chrome without an environment map
  rim: flat(0xaeb4bc, 0.35, 0.3),
  tyre: flat(0x191a1e, 0.95, 0.02),
  well: flat(0x101114, 0.95, 0),
  grille: flat(0x15171c, 0.7, 0.3),
  plate: flat(0xf0ede2, 0.6, 0.05),
  white: flat(0xf0f0ec, 0.5, 0.1),
  mirror: flat(0x9fb4c4, 0.1, 0.4),
  glass: new THREE.MeshStandardMaterial({ color: 0x1b2f40, roughness: 0.12, metalness: 0.45, flatShading: true, transparent: true, opacity: 0.68, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
  head: lit(0xfff2d0, 0.35, 2.2),
  tail: lit(0xd02020, 0.45, 1.6),
  turnL: lit(0xff9a20, 0.3, 1.2),
  turnR: lit(0xff9a20, 0.3, 1.2),
  gauge: lit(0xf3efe4, 0.25, 1.1),
  needle: lit(0xff4a20, 0.5, 1.5),
  lcd: lit(0x46ff9a, 0.7, 0.55),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfff1d0 }),
  slot: new THREE.MeshBasicMaterial({ color: 0x9a7f22 }),
});

/** Parts that move or are hidden on their own, so the body's batches leave them out */
const MOVING_PARTS = ['wheel', 'trunk', 'door_l', 'door_r', 'cabin', 'steer', 'needle_speed', 'needle_rpm', 'glass', 'hatch', ...TOW_PARTS];

const cabinPaints = new Map<THREE.Material, THREE.Material>(), wheelPaints = new Map<THREE.Material, THREE.Material>();
/**
 * Trim inside the cabin catches a little light of its own, so the dashboard reads in shade and after dark; the
 * dark steering wheel needs more to stand out from the dash behind it */
export function cabinPaint(m: THREE.Material, wheel: boolean): THREE.Material {
  if (!(m instanceof THREE.MeshStandardMaterial) || m.emissive.getHex()) return m;
  const paints = wheel ? wheelPaints : cabinPaints;
  let own = paints.get(m) as THREE.MeshStandardMaterial | undefined;
  if (!own) {
    own = m.clone();
    own.emissive.copy(m.color);
    const dark = Math.max(m.color.r, m.color.g, m.color.b) < 0.1;
    if (wheel && dark) own.emissive.addScalar(0.03);
    paints.set(m, glowsAtNight(own, 'emissiveIntensity', 0.06, wheel && dark ? 0.5 : 0.16));
  }
  return own;
}

/** Tinted, but you can see who is inside */
export const cabinGlass = () => roadPaint().glass;

/** Where a driver's hands go */
export const wheelOf = (kind: VehicleArchetypeId, wheel: THREE.Object3D) => ({ hub: wheel.position, radius: 0.185, tilt: STEER_TILT[kind as RoadKind] ?? 0.36 });

/** The cabin is only worth drawing when you can see into it */
export const CABIN_RANGE = 28;

/** A road vehicle modelled in Blender (art/baku/cars.js): a hollow shell with a furnished cabin, turning wheels and working dials */
export function createRoadRig(v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper' | 'finish' | 'tryOn'>): VehicleRig {
  const kind = v.archetype as RoadKind;
  const at = ROAD_LAYOUT[kind];
  const { length, width, height } = VEHICLE_ARCHETYPES[kind];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  if (kind === 'truck') {
    // Solid rear chassis skirt backing behind tail lights, turn signals, and license plate (#704)
    const rearSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(2.12, 0.36, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.78, metalness: 0.15 }),
    );
    rearSkirt.position.set(0, 0.84, -2.69);
    rearSkirt.castShadow = true;
    rearSkirt.receiveShadow = true;
    bodyGroup.add(rearSkirt);
  }

  // the cruiser is black and white whatever colour it was spawned with
  const chassisMat = carPaint(kind === 'police' ? 0x16181d : v.color, finishesOf(v.finish).body);
  const stripe = carPaint(v.accentColor, finishesOf(v.finish).stripe, [0.4, 0.2]), ownStripe = v.tryOn || stripeStandsOut(v.finish) ? [stripe] : [];
  if (ownStripe.length) stripe.userData.ownPaint = true;
  // rust thins out into whatever colour the truck is
  const rusted = (share: number) => { const m = flat(v.color, 0.6, 0.12); m.color.lerp(new THREE.Color(0x8f5a2a), share); return m; };
  const rust = kind === 'tow_truck' ? { rustFade1: rusted(0.6), rustFade2: rusted(0.27) } : null;
  chassisMat.side = THREE.DoubleSide; // the shell is one skin thick, and seen from the driver's seat too
  chassisMat.shadowSide = THREE.BackSide; // or every panel would shade itself in stripes
  const siren = (color: number) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9 });
  const sirens = kind === 'police' ? { sirenL: siren(0xef4444), sirenR: siren(0x3b82f6) } : null;

  const wheelGroup = new THREE.Group(); // tilts with the body, while each wheel rides on its own spring (#515)
  root.add(wheelGroup);
  const wheelPivots: THREE.Group[] = [];
  let glass: THREE.Object3D | undefined;
  let gear: TowGear | undefined;
  const wheelMeshes: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const hubs: THREE.Group[] = [];
  for (const [end, z] of at.axles.entries())
    for (const side of [1, -1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * at.track, at.wheelR, z);
      const spin = new THREE.Group();
      const hub = new THREE.Group();
      hub.userData.awaitsModel = true; // empty until the model loads: the static batcher clears away bare groups
      if (side < 0) hub.rotation.y = Math.PI; // the wheel's outer face is modelled towards +x
      wheelGroup.add(pivot.add(spin.add(hub)));
      wheelPivots.push(pivot);
      wheelMeshes.push(spin);
      hubs.push(hub);
      if (end) frontWheelPivots.push(pivot);
    }

  const trunkPivot = new THREE.Group();
  trunkPivot.userData.open = at.opens;
  const rearDoors: THREE.Group[] = [];
  bodyGroup.add(trunkPivot);
  if (!at.opens)
    for (const side of [1, -1]) {
      const door = new THREE.Group();
      door.userData.openYaw = side * -1.95; // out and back along the flank
      rearDoors.push(door);
      bodyGroup.add(door);
    }

  const beacons = kind === 'tow_truck' ? towBeacons() : undefined;
  const rig: Pick<VehicleRig, 'hatch' | 'far' | 'tyres'> = {}; // filled in once the model has loaded
  let dials: Record<'steer' | 'needle_speed' | 'needle_rpm', THREE.Object3D> | undefined;
  mountVehicleModel(kind, root, bodyGroup, { ...roadPaint(), skin: chassisMat, accent: stripe, ...(finishesOf(v.finish).striped && { pin: stripe }), ...sirens, ...beacons, ...rust }, [width, height * 0.6, length], (part) => {
    dials = { steer: part('steer'), needle_speed: part('needle_speed'), needle_rpm: part('needle_rpm') };
    glass = part('glass');
    const cabinPart = part('cabin');
    for (const o of [cabinPart, dials.steer]) o.traverse((m) => { if (m instanceof THREE.Mesh) m.material = cabinPaint(m.material, o !== cabinPart); });
    // each part is rigid in itself, so its own pieces can still be merged (after painting: merging bakes the colours in)
    const own = [chassisMat, ...ownStripe, ...Object.values(beacons ?? {})];
    const merge = (o: THREE.Object3D) => {
      batchStaticMeshes(o, own, { singleCell: true });
      packCity(o, own, { singleCell: true, tag: 'car' }); // then into one mesh, whatever the finish
    };
    rig.tyres = tyreSwapper(part('wheel'), at.wheelR, [3, 2, 1, 0].map((i) => hubs[i]), merge);
    for (const name of ['wheel', 'trunk', 'door_l', 'door_r', 'cabin', 'steer', 'hatch', ...(kind === 'tow_truck' ? TOW_PARTS : [])]) merge(part(name));
    const wheel = part('wheel');
    wheel.removeFromParent();
    for (const [i, hub] of hubs.entries()) {
      hub.add(wheel.clone());
      if ((kind === 'truck' || kind === 'tow_truck') && i < 2) { // a pair each side at the back
        const inner = wheel.clone();
        inner.position.x = -0.25;
        hub.add(inner);
      }
    }
    /** Hangs a modelled part on one of the rig's own hinges */
    const hang = (hinge: THREE.Object3D, name: string) => {
      const o = part(name);
      hinge.position.copy(o.position);
      hinge.matrixAutoUpdate = hinge.matrixWorldAutoUpdate = true; // a parked car's hinges were frozen with the city before the model arrived
      o.position.set(0, 0, 0);
      hinge.add(o);
    };
    if (kind === 'offroad') rig.hatch = part('hatch');
    if (kind === 'tow_truck') gear = createTowGear(part, beacons!);
    if (at.opens) hang(trunkPivot, 'trunk');
    else rearDoors.forEach((d, i) => hang(d, i ? 'door_r' : 'door_l'));
    const cabin = new THREE.LOD();
    const inside = new THREE.Group();
    inside.add(cabinPart, ...Object.values(dials));
    cabin.addLevel(inside, 0);
    cabin.addLevel(new THREE.Object3D(), CABIN_RANGE);
    bodyGroup.add(cabin);
    rig.far = createFarCar(root, bodyGroup, part('body').parent, [...hubs.map((h) => h.parent!.parent!), trunkPivot, ...rearDoors, ...(rig.hatch ? [rig.hatch] : [])], chassisMat);
    if (gear && rig.far) {
      const far = rig.far, at = gear;
      rig.far = (distance, plain) => far(distance, plain && !at.busy);
    }
  }, MOVING_PARTS, { keep: ownStripe, atOnce: true });
  if (kind === 'van') bodyGroup.add(...liveryPanels(1.0, 1.56, -1.0, 2.6, 0.62, 0.028));
  if (kind === 'truck') bodyGroup.add(...liveryPanels(1.128, 2.1, -0.82, 3.4, 0.95));

  // the armoured slab goes on vans and trucks, a low push bar on cars
  const big = kind === 'van' || kind === 'truck';
  const ramBumperMesh = new THREE.Mesh(big ? new THREE.BoxGeometry(width + 0.2, 0.52, 0.3) : new THREE.BoxGeometry(width * 0.82, 0.16, 0.12), flat(0x1f2937, 0.5, 0.7));
  ramBumperMesh.position.set(0, big ? at.wheelR + 0.16 : 0.42, length / 2 + 0.2);
  ramBumperMesh.visible = v.hasRamBumper;
  bodyGroup.add(ramBumperMesh);

  const smoke = createDamageSmoke(SMOKE_ENGINE[kind], at.roof);
  const smokeMesh = smoke.group;
  bodyGroup.add(smokeMesh);

  const cargoAnchor = new THREE.Group();
  cargoAnchor.position.set(...at.cargo);
  bodyGroup.add(cargoAnchor);

  return Object.assign(rig, {
    root, bodyGroup,
    // built rear left, rear right, front left, front right; `wheelTravel` runs front right, front left, rear right, rear left
    sprungWheels: { group: wheelGroup, pivots: [3, 2, 1, 0].map((i) => wheelPivots[i]), restY: at.wheelR },
    frontWheelPivots, wheelMeshes, smokeMesh, smoke: smoke.update, trunkPivot, rearDoors, ramBumperMesh,
    sirenBarL: sirens?.sirenL, sirenBarR: sirens?.sirenR,
    chassisMat, stripeMat: ownStripe[0], cargoAnchor, cargoStyle: at.cargoStyle,
    exhaustLocal: new THREE.Vector3(...at.exhaust),
    rearWheelLocal: [-1, 1].map((s) => new THREE.Vector3(s * at.track, 0.08, at.axles[0] - at.wheelR * 0.4)),
    roof: at.roof, side: at.side,
    steering: () => dials && wheelOf(kind, dials.steer),
    setInside: (inside: boolean) => {
      if (glass) glass.visible = !inside; // tinted for the street, too dark to drive behind
      if (rig.hatch && inside) rig.hatch.visible = false;
    },
    animate: (s: VehicleState, elapsed: number) => {
      gear?.animate(s, elapsed);
      if (!dials) return;
      const top = VEHICLE_ARCHETYPES[kind].maxSpeed;
      turnWheel(dials.steer, STEER_TILT[kind] ?? 0.36, s.steerAngle * 2.4);
      setNeedle(dials.needle_speed, Math.abs(s.speed) / top);
      setNeedle(dials.needle_rpm, s.driverId ? 0.12 + s.rpm * 0.8 : 0);
    },
  });
}

/** How far the steering wheel's face leans back from upright */
const STEER_TILT: Partial<Record<RoadKind, number>> = { truck: 0.75, van: 0.55 };
const axis = new THREE.Vector3();
/** Turns the steering wheel about its column; `angle` > 0 is to the right */
export function turnWheel(wheel: THREE.Object3D, tilt: number, angle: number): void {
  wheel.quaternion.setFromAxisAngle(axis.set(0, Math.sin(tilt), -Math.cos(tilt)), -angle);
}
/** Dials sweep from 7 to 5 o'clock on a face that leans back like the binnacle does */
const FACE = new THREE.Vector3(0, 0.05, -0.141).normalize();
export function setNeedle(needle: THREE.Object3D, k: number): void {
  needle.quaternion.setFromAxisAngle(FACE, 2.2 - 4.4 * THREE.MathUtils.clamp(k, 0, 1));
}

/** Shared side livery for the crew's freight vans and trucks: "HARBOR FREIGHT CO." over pastel 1980s stripes. */
let liveryMat: THREE.MeshStandardMaterial | null | undefined;
function liveryMaterial(): THREE.MeshStandardMaterial | null {
  if (liveryMat !== undefined) return liveryMat;
  liveryMat = null;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f1ece2';
  ctx.fillRect(0, 0, 512, 128);
  const stripes = ['#ff5fa2', '#ffb347', '#4ff0b0', '#5ec8ff'];
  stripes.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, 86 + i * 9, 512, 7);
  });
  ctx.fillStyle = '#1d1b2e';
  const label = 'HARBOR FREIGHT CO.';
  let px = 46;
  ctx.font = `italic 900 ${px}px "Arial Black", Impact, sans-serif`;
  const fit = (512 - 44) / ctx.measureText(label).width;
  if (fit < 1) px = Math.floor(px * fit);
  ctx.font = `italic 900 ${px}px "Arial Black", Impact, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 22, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  liveryMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.05 });
  return liveryMat;
}

/** A livery panel on each flank, centred at (±x, y, z), `len` long, `h` tall and leaning in by `lean`, reading correctly from outside. */
function liveryPanels(x: number, y: number, z: number, len: number, h: number, lean = 0): THREE.Mesh[] {
  const mat = liveryMaterial();
  if (!mat) return [];
  return [-1, 1].map((s) => {
    const geo = new THREE.PlaneGeometry(len, h);
    geo.rotateX(-lean);
    geo.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(s * x, y, z);
    return m;
  });
}
