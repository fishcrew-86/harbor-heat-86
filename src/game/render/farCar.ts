import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { nightGlowOf } from './atmosphere';
import { packCity } from './cityPack';

/** From here on nobody can see a wheel turn or into the cabin. The gap stops a car on the line from flicking back and forth. */
const FAR = 48, NEAR = 42;
/** A boat's helm and outboard, and a plane's propeller and flaps, show from further off */
export const CRAFT_FAR = { far: 140, near: 125 };
/** Beyond the High-preset directional shadow frustum (95 m) cars do not need to cast shadows. */
export const SHADOW_FAR = 115, SHADOW_NEAR = 105;

/** Pure distance-hysteresis toggle: returns true while within `enterDist`, staying true until past `exitDist`. */
export function stepDistanceFlag(distance: number, active: boolean, enterDist: number, exitDist: number): boolean {
  return distance <= (active ? exitDist : enterDist);
}

/** Call every frame. `distance`: as it looks, so less through a scope. `plain`: shut, and not flashing from a hit */
export type FarCar = (distance: number, plain: boolean) => void;

/**
 * One mesh for a whole car, shown in place of its many moving parts from down the street: a dozen parked cars would
 * otherwise take as long to draw as the buildings around them. Make it as soon as the model is in, or it has nothing to
 * copy. `model` is the car's still part and `hinges` whatever turns. Lights that flash and anything added later stay as they are.
 */
export function createFarCar(root: THREE.Object3D, body: THREE.Object3D, model: THREE.Object3D | null, hinges: readonly THREE.Object3D[], skin: THREE.MeshStandardMaterial, range = { far: FAR, near: NEAR }): FarCar | undefined {
  const details = [...hinges];
  const collect = (o: THREE.Object3D): void => {
    if (hinges.includes(o)) return; // a craft's hinges are inside its model
    const m = o as THREE.Mesh;
    if (m.isMesh && (m.material === skin || m.geometry.attributes.paint || (m.material as THREE.Material).userData.ownPaint)) details.push(m);
    o.children.forEach(collect);
  };
  if (model) collect(model);
  // everything shut and straight while it is copied
  const turned = [body, ...hinges].map((o) => ({ o, was: o.rotation.clone() }));
  for (const { o } of turned) o.rotation.set(0, 0, 0);
  const seat = body.position.y;
  body.position.y = 0;
  root.updateMatrixWorld(true);
  const toBody = new THREE.Matrix4().copy(body.matrixWorld).invert();
  const paint = new THREE.Group();
  const shapes: THREE.BufferGeometry[] = [];
  const place = (m: THREE.Mesh) => new THREE.Matrix4().multiplyMatrices(toBody, m.matrixWorld);
  const visit = (o: THREE.Object3D): void => {
    if (o instanceof THREE.LOD) return; // the cabin, out of sight by now
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      if (m.geometry.attributes.paint) shapes.push(m.geometry.clone().applyMatrix4(place(m)));
      else {
        const own = m.material as THREE.MeshStandardMaterial;
        const flat = skin.clone(); // the windows in the doors too, solid from here
        flat.color.copy(own.color);
        [flat.roughness, flat.metalness] = [own.roughness, own.metalness];
        const copy = new THREE.Mesh(m.geometry, nightGlowOf(own).length ? own : flat); // a stripe on an outboard or rudder still glows
        copy.applyMatrix4(place(m));
        paint.add(copy);
      }
    }
    o.children.forEach(visit);
  };
  details.forEach(visit);
  for (const { o, was } of turned) o.rotation.copy(was);
  body.position.y = seat;
  root.updateMatrixWorld(true);
  packCity(paint, [], { singleCell: true, tag: 'car' });
  const [painted] = paint.children as THREE.Mesh[];
  if (paint.children.length !== 1 || !painted.geometry.attributes.paint) return undefined;
  const joined = mergeGeometries([painted.geometry, ...shapes]);
  if (!joined) return undefined;
  const car = new THREE.Mesh(joined, painted.material);
  car.name = 'far-car';
  car.castShadow = car.receiveShadow = true;
  car.visible = false;
  body.add(car);

  let far = false;
  let castsShadow = true;
  for (const o of details) {
    const update = o.updateMatrixWorld;
    o.updateMatrixWorld = (force) => { if (!far) update.call(o, force); }; // nothing to place while it isn't drawn
  }
  return (distance, plain) => {
    const next = plain && distance > (far ? range.near : range.far);
    if (next !== far) {
      far = next;
      car.visible = far;
      for (const o of details) {
        o.visible = !far;
        if (!far) o.updateMatrixWorld(true);
      }
    } else if (far) for (const o of details) o.visible = false; // the hatch is shown again on every frame
    const nextShadow = stepDistanceFlag(distance, castsShadow, SHADOW_NEAR, SHADOW_FAR);
    if (nextShadow !== castsShadow) {
      castsShadow = nextShadow;
      car.castShadow = castsShadow;
    }
  };
}
