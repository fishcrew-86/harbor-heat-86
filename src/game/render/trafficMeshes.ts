import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_LAYOUT } from '../data/roadLayout';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { TRAFFIC_KINDS, trafficKind, trafficPaint, type TrafficFleet } from '../sim/traffic';
import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import { createDamageSmoke, SMOKE_ENGINE, type DamageSmoke } from './damageSmoke';

type Kind = (typeof TRAFFIC_KINDS)[number];
/** What a car shows inside when it's near (trafficDrivers.ts). Passed in, as it needs the crew's models and tests have none. */
export interface TrafficCabin {
  /** Metres from the camera */
  range: number;
  /** One mesh for each look a driver can have */
  drivers: (kind: Kind, model: THREE.Group) => THREE.BufferGeometry[];
  driverMaterial: () => THREE.Material;
  /** For the seats and dashboard */
  material: () => THREE.Material;
  glass: () => THREE.Material;
}

const metal = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.5, metalness: 0.2 });
const lamp = () => new THREE.MeshBasicMaterial({ toneMapped: false });

/** Every piece of the named parts under one material (or all but one), merged in the model's own space */
function merged(scene: THREE.Group, parts: string[], want: (material: string) => boolean, tint = false): THREE.BufferGeometry | null {
  scene.updateMatrixWorld(true);
  const pieces: THREE.BufferGeometry[] = [];
  for (const name of parts) scene.getObjectByName(name)?.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !want(o.material.name)) return;
    const source = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const geo = new THREE.BufferGeometry().setAttribute('position', source.attributes.position).setAttribute('normal', source.attributes.normal);
    if (tint) {
      const { r, g, b } = o.material.color;
      geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: geo.attributes.position.count }, () => [r, g, b]).flat(), 3));
    }
    pieces.push(geo.applyMatrix4(o.matrixWorld));
  });
  return pieces.length ? mergeGeometries(pieces) : null;
}

/**
 * One instance batch per paint that changes, and one for the rest. Up close the glass clears to show a cabin and
 * its driver; from further away it is solid and dark, with nothing drawn behind it.
 */
function model(kind: Kind, scene: THREE.Group, count: number, root: THREE.Group, cabin?: TrafficCabin) {
  const paint = metal(0xffffff), head = lamp(), tail = lamp(), left = lamp(), right = lamp(), glass = metal(0x22323f);
  const rest = metal(0xffffff);
  for (const m of [paint, rest]) Object.assign(m, { side: THREE.DoubleSide, shadowSide: THREE.BackSide }); // the shell's far side shows through the windows
  rest.vertexColors = true;
  const white = new THREE.Color(0xffffff);
  const own: Record<string, THREE.Material> = { skin: paint, head, tail, turnL: left, turnR: right, glass };
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, shadow: boolean) => {
    const batch = new THREE.InstancedMesh(geometry, material, count);
    batch.castShadow = shadow;
    batch.receiveShadow = true;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batch.frustumCulled = false; // the fleet moves across the entire district
    batch.count = 0;
    if (material !== glass && Object.values(own).includes(material)) batch.setColorAt(0, white); // so the warm-up compiles the per-car colour version
    root.add(batch);
    return batch;
  };
  const batches = [...Object.entries(own), ['', rest] as const].flatMap(([name, material]) => {
    const geometry = merged(scene, ['body', 'glass', 'hatch', 'trunk'], (m) => (name ? m === name : !own[m]), !name);
    if (!geometry) return [];
    return [add(geometry, material, material === paint || material === glass)];
  });
  const windows = cabin && merged(scene, ['glass', 'body', 'hatch'], (m) => m === 'glass');
  const seats = cabin && merged(scene, ['cabin', 'steer'], () => true, true);
  const near = cabin && windows && seats ? {
    glass: add(windows, cabin.glass(), false),
    seats: add(seats, cabin.material(), false),
    drivers: cabin.drivers(kind, scene).map((driver) => add(driver, cabin.driverMaterial(), false)),
  } : null;
  return { paint, head, tail, left, right, glass, batches, near };
}

export class TrafficMeshes {
  readonly root = new THREE.Group();
  private models: Partial<Record<Kind, ReturnType<typeof model>>> = {};
  private disposed = false;
  /** The smoke of the cars that were shot (#750), by id: made the first time one needs it */
  private readonly smokes = new Map<number, DamageSmoke>();
  private tyres: THREE.InstancedMesh;
  private hubs: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  private transform = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private readonly flip = new THREE.Matrix4().makeRotationY(Math.PI);
  private color = new THREE.Color();
  private readonly size = new THREE.Vector3();
  private readonly frustum = new THREE.Frustum();
  // Covers the entire car, including lights, wheels and contact shadow.
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 4);

  /** `load` fetches the car models; the wheels and shadows are there from the start */
  constructor(count: number, load?: (kind: Kind) => Promise<THREE.Group>, private readonly cabin?: TrafficCabin) {
    const { wheelR } = ROAD_LAYOUT.sedan;
    const wheel = (r: number, width: number, color: number) => new THREE.InstancedMesh(
      new THREE.CylinderGeometry(r, r, width, 12).rotateZ(Math.PI/2), metal(color), count*4);
    this.tyres = wheel(wheelR, 0.23, 0x191a20);
    this.hubs = wheel(wheelR * 0.62, 0.25, 0xc7c9cb);
    if (load) for (const kind of TRAFFIC_KINDS) load(kind).then((scene) => {
      if (this.disposed) return;
      this.models[kind] = model(kind, scene, count, this.root, this.cabin);
      if (kind !== 'sedan') return;
      const tyre = merged(scene, ['wheel'], (m) => m === 'tyre'), hub = merged(scene, ['wheel'], (m) => m !== 'tyre', true);
      if (tyre) this.tyres.geometry = tyre;
      if (hub) {
        this.hubs.geometry = hub;
        this.hubs.material = Object.assign(metal(0xffffff), { vertexColors: true });
      }
    }).catch((err) => console.warn(`Could not load the ${kind} for traffic`, err));
    this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.8, 4).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({ color: 0x090b12, transparent: true, opacity: 0.45, depthWrite: false }), count);
    this.root.add(this.tyres, this.hubs, this.shade);
    for (const o of this.root.children) if (o instanceof THREE.InstancedMesh) {
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      o.frustumCulled = false; // the fleet moves across the entire district
      o.count = 0;
    }
  }

  update(cars: TrafficFleet['cars'], alpha: number, seconds: number, hour: number, camera?: THREE.Camera) {
    if (camera) {
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    const dark = hour < 6 || hour >= 18;
    for (const m of Object.values(this.models)) for (const batch of [...m.batches, ...(m.near ? [m.near.glass, m.near.seats, ...m.near.drivers] : [])]) batch.count = 0;
    let wheels = 0, shadows = 0;
    for (const { group } of this.smokes.values()) group.visible = false;
    for (const car of cars) {
      const kind = trafficKind(car.id), m = this.models[kind];
      const old = car.previous, delta = car.yaw-old.yaw;
      const x = old.x + alpha*(car.pos.x-old.x), z = old.z + alpha*(car.pos.z-old.z);
      this.bounds.center.set(x, 0.8, z);
      if (camera && !this.frustum.intersectsSphere(this.bounds)) continue;
      const yaw = old.yaw + alpha*Math.atan2(Math.sin(delta), Math.cos(delta));
      const world = this.transform.makeRotationY(yaw).setPosition(x, 0, z);
      this.smoke(car, x, z, yaw, seconds);
      const intent = car.change?.signal ?? (car.path.length-car.s < 22 ? car.path.turn : 0);
      const signal = (seconds + car.id*0.17) % 0.8 < 0.4 ? intent : 0;
      const inside = camera && this.cabin && this.bounds.center.distanceTo(camera.position) < this.cabin.range ? m?.near : null;
      if (inside) for (const batch of [inside.glass, inside.seats, inside.drivers[car.id % inside.drivers.length]]) batch.setMatrixAt(batch.count++, world);
      if (m) for (const batch of m.batches) {
        const mat = batch.material;
        if (inside && mat === m.glass) continue;
        const at = batch.count++;
        batch.setMatrixAt(at, world);
        if (mat === m.paint) batch.setColorAt(at, this.color.setHex(trafficPaint(car.id)));
        if (mat === m.head) batch.setColorAt(at, this.color.setHex(dark ? 0xfff4cc : 0xa69f8a));
        if (mat === m.tail) batch.setColorAt(at, this.color.setHex(car.braking ? 0xff0018 : dark ? 0x741018 : 0x601512));
        if (mat === m.left || mat === m.right) {
          const lit = signal === (mat === m.right ? 1 : -1);
          batch.setColorAt(at, this.color.setHex(lit ? 0xffa009 : 0x663008).multiplyScalar(lit ? 2 : 1));
        }
      }
      const { wheelR, axles, track } = ROAD_LAYOUT[kind];
      const angle = (car.travel - (1-alpha)*car.speed/60)/wheelR;
      for (let i = 0; i < 4; i++) {
        // the modelled hub faces +x, so the right-hand wheels are turned round
        const wheel = (i%2 ? this.local.makeRotationX(angle) : this.local.makeRotationX(-angle).premultiply(this.flip))
          .scale(this.size.setScalar(wheelR / ROAD_LAYOUT.sedan.wheelR)).setPosition(i%2 ? track : -track, wheelR, axles[i<2 ? 1 : 0]).premultiply(world);
        this.tyres.setMatrixAt(wheels, wheel);
        this.hubs.setMatrixAt(wheels++, wheel);
      }
      this.shade.setMatrixAt(shadows++, world.setPosition(x, 0.045, z));
    }
    this.tyres.count = this.hubs.count = wheels;
    this.shade.count = shadows;
    for (const o of this.root.children) if (o instanceof THREE.InstancedMesh) {
      o.visible = o.count > 0;
      if (!o.visible) continue;
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
  }

  /** A car that was shot smokes as any other does */
  private smoke(car: TrafficFleet['cars'][number], x: number, z: number, yaw: number, seconds: number): void {
    const kind = trafficKind(car.id), { maxHealth } = VEHICLE_ARCHETYPES[kind], health = car.health ?? maxHealth;
    if (health >= maxHealth * SMOKES_BELOW) return;
    let smoke = this.smokes.get(car.id);
    if (!smoke) {
      smoke = createDamageSmoke(SMOKE_ENGINE[kind], ROAD_LAYOUT[kind].roof);
      this.smokes.set(car.id, smoke);
      this.root.add(smoke.group);
    }
    smoke.group.visible = true;
    smoke.group.position.set(x, 0, z);
    smoke.group.rotation.y = yaw;
    smoke.update({ health, maxHealth, disabled: health === 0, speed: car.speed }, seconds);
  }

  dispose() {
    this.disposed = true;
    for (const o of this.root.children) if (o instanceof THREE.InstancedMesh) {
      o.geometry.dispose();
      o.material.dispose();
      o.dispose();
    }
    this.root.removeFromParent();
    this.root.clear();
  }
}
