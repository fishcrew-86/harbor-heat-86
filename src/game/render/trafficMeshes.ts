import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { TrafficFleet } from '../sim/traffic';
import { buildCarBody } from './vehicleBodies';

const paints = [0x982f31, 0x3b8291, 0xe5c898, 0x434e75, 0xce6829, 0x40725e, 0xb8c2ca, 0x693c53];
const radius = 0.38;
const metal = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.55, metalness: 0.24 });
const lamp = () => new THREE.MeshBasicMaterial({ toneMapped: false });

// Collapse the existing civilian model into one instance batch per surface.
function model(style: 'sedan' | 'coupe', count: number, root: THREE.Group) {
  const { length: l, width: w } = VEHICLE_ARCHETYPES[style];
  const paint = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.30, metalness: 0.20 });
  const head = lamp(), tail = lamp(), left = lamp(), right = lamp();
  const trim = new THREE.MeshStandardMaterial({ color: 0x20222c, flatShading: true, roughness: 0.84, metalness: 0.06 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf0f4f8, flatShading: true, roughness: 0.18, metalness: 0.28 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1f3950, flatShading: true, roughness: 0.08, metalness: 0.45 });
  const { group, profile } = buildCarBody(style, l, w, radius, {
    body: paint, accent: chrome, trim, chrome, glass, head, tail,
    white: metal(0xefe3cb), grille: trim,
  });
  for (const side of [-1, 1]) {
    for (const front of [true, false]) {
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.07), side < 0 ? right : left);
      light.position.set(side*(w/2-0.12), front ? profile.yNose - (style === 'coupe' ? 0.13 : 0.2) :
        profile.yDeck-0.2, (front ? 1 : -1)*(l/2+0.075));
      group.add(light);
    }
  }
  group.updateMatrixWorld();
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    geo.applyMatrix4(o.matrixWorld);
    geo.deleteAttribute('uv');
    const list = parts.get(o.material) ?? [];
    list.push(geo);
    parts.set(o.material, list);
  });
  const coloredMats = new Set<THREE.Material>([paint, head, tail, left, right]);
  const white = new THREE.Color(0xffffff);
  const batches = Array.from(parts, ([material, pieces]) => {
    const batch = new THREE.InstancedMesh(mergeGeometries(pieces), material, count);
    batch.castShadow = material === paint;
    batch.receiveShadow = true;
    if (coloredMats.has(material)) batch.setColorAt(0, white);
    root.add(batch);
    return batch;
  });
  return { paint, head, tail, left, right, batches, axle: profile.axleZ, track: w/2-0.16, used: 0 };
}

export class TrafficMeshes {
  readonly root = new THREE.Group();
  private models: ReturnType<typeof model>[];
  private tyres: THREE.InstancedMesh;
  private hubs: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  private transform = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private color = new THREE.Color();
  private readonly frustum = new THREE.Frustum();
  // Covers the entire coupe or sedan, including lights, wheels and contact shadow.
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 4);

  constructor(count: number) {
    this.models = [model('sedan', count, this.root), model('coupe', count, this.root)];
    const wheel = (r: number, width: number, color: number, roughness: number, metalness: number) => new THREE.InstancedMesh(
      new THREE.CylinderGeometry(r, r, width, 12).rotateZ(Math.PI/2),
      new THREE.MeshStandardMaterial({ color, flatShading: true, roughness, metalness }), count*4);
    this.tyres = wheel(radius, 0.28, 0x191a20, 0.95, 0.02);
    this.hubs = wheel(0.21, 0.30, 0xdce2e8, 0.22, 0.35);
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
    for (const m of this.models) m.used = 0;
    let wheels = 0, shadows = 0;
    for (const car of cars) {
      const m = this.models[car.id % 3 === 0 ? 1 : 0];
      const old = car.previous, delta = car.yaw-old.yaw;
      const x = old.x + alpha*(car.pos.x-old.x), z = old.z + alpha*(car.pos.z-old.z);
      this.bounds.center.set(x, 0.8, z);
      if (camera && !this.frustum.intersectsSphere(this.bounds)) continue;
      const yaw = old.yaw + alpha*Math.atan2(Math.sin(delta), Math.cos(delta));
      const world = this.transform.makeRotationY(yaw).setPosition(x, 0, z);
      const intent = car.change?.signal ?? (car.path.length-car.s < 22 ? car.path.turn : 0);
      const signal = (seconds + car.id*0.17) % 0.8 < 0.4 ? intent : 0;
      for (const batch of m.batches) {
        batch.setMatrixAt(m.used, world);
        const mat = batch.material;
        if (mat === m.paint) batch.setColorAt(m.used, this.color.setHex(paints[car.id % paints.length]));
        if (mat === m.head) batch.setColorAt(m.used, this.color.setHex(dark ? 0xfff4cc : 0xa69f8a));
        if (mat === m.tail) batch.setColorAt(m.used, this.color.setHex(car.braking ? 0xff0018 : dark ? 0x741018 : 0x601512));
        if (mat === m.left || mat === m.right) {
          const lit = signal === (mat === m.right ? 1 : -1);
          batch.setColorAt(m.used, this.color.setHex(lit ? 0xffa009 : 0x663008).multiplyScalar(lit ? 2 : 1));
        }
      }
      m.used++;
      const angle = (car.travel - (1-alpha)*car.speed/60)/radius;
      for (let i = 0; i < 4; i++) {
        const wheel = this.local.makeRotationX(angle)
          .setPosition(i%2 ? m.track : -m.track, radius, i<2 ? m.axle : -m.axle).premultiply(world);
        this.tyres.setMatrixAt(wheels, wheel);
        this.hubs.setMatrixAt(wheels++, wheel);
      }
      this.shade.setMatrixAt(shadows++, world.setPosition(x, 0.045, z));
    }
    this.tyres.count = this.hubs.count = wheels;
    this.shade.count = shadows;
    for (const m of this.models) for (const batch of m.batches) batch.count = m.used;
    for (const o of this.root.children) if (o instanceof THREE.InstancedMesh) {
      o.visible = o.count > 0;
      if (!o.visible) continue;
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    for (const o of this.root.children) if (o instanceof THREE.InstancedMesh) {
      o.geometry.dispose();
      o.material.dispose();
      o.dispose();
    }
    this.root.removeFromParent();
    this.root.clear();
  }
}
