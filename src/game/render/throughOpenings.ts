import * as THREE from 'three';

/** A door, window or hatch in an outside wall: its corners in order, and the way out through it */
export interface Opening { corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]; out: THREE.Vector3 }
/** A building you can only see out of through its openings */
export interface SealedBuilding {
  /** Where the camera is inside it */
  rooms: THREE.Box3[];
  openings: Opening[];
  /** Everything that touches this is always drawn: the building, its shell and what stands against it */
  home: THREE.Box3;
}

type Drawn = THREE.Mesh & { boundingSphere?: THREE.Sphere | null; computeBoundingSphere?: () => void };
/** A view through one opening: the opening's own plane, then the four sides from the eye along its edges */
type View = THREE.Plane[];

const sphere = new THREE.Sphere(), eye = new THREE.Vector3(), middle = new THREE.Vector3(), edge = new THREE.Vector3(), toCorner = new THREE.Vector3();
const frustum = new THREE.Frustum(), seen = new THREE.Matrix4(), box = new THREE.Box3();

/** A drawn thing's sphere in the world, or null if it says it must always be drawn */
function reach(o: Drawn): THREE.Sphere | null {
  if (!o.frustumCulled) return null;
  if (o.boundingSphere !== undefined) { // instanced, batched and skinned things keep one for all their parts
    if (o.boundingSphere === null) o.computeBoundingSphere!();
    sphere.copy(o.boundingSphere!);
  } else {
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    sphere.copy(o.geometry.boundingSphere!);
  }
  return sphere.applyMatrix4(o.matrixWorld);
}

const inView = (view: View, s: THREE.Sphere) => {
  for (let i = 0; i < 5; i++) if (view[i].distanceToPoint(s.center) < -s.radius) return false;
  return true;
};

/**
 * Inside a building, most of the town is behind its walls, and three.js draws it all the same. While the camera is in one
 * of `buildings`, this leaves out whatever doesn't line up with a door or window (#922). Shadows are not touched: what
 * you can't see may still throw one through the glass.
 */
export class ThroughOpenings {
  private readonly hidden: THREE.Object3D[] = [];
  private readonly pool: View[] = [];
  private open = 0;

  constructor(private readonly buildings: readonly SealedBuilding[]) {}

  /** Hides what the camera can't see. Call `show` once the frame's list of things to draw is made. */
  hide(scene: THREE.Object3D, camera: THREE.Camera): number {
    this.show();
    eye.setFromMatrixPosition(camera.matrixWorld);
    const inside = this.buildings.find((b) => b.rooms.some((r) => r.containsPoint(eye)));
    if (!inside) return 0;
    frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.open = 0;
    for (const o of inside.openings) this.look(o);
    this.walk(scene, inside.home);
    for (const o of this.hidden) o.visible = false;
    return this.hidden.length;
  }

  show(): void {
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }

  private look({ corners, out }: Opening): void {
    if (!frustum.intersectsBox(box.setFromPoints(corners))) return;
    middle.addVectors(corners[0], corners[2]).multiplyScalar(0.5);
    const view = (this.pool[this.open] ??= Array.from({ length: 5 }, () => new THREE.Plane()));
    view[0].setFromNormalAndCoplanarPoint(out, middle);
    if (view[0].distanceToPoint(eye) > 0) return; // it faces away
    for (let i = 0; i < 4; i++) {
      edge.subVectors(corners[(i + 1) % 4], eye);
      view[i + 1].normal.copy(toCorner.subVectors(corners[i], eye).cross(edge)).normalize();
      view[i + 1].setFromNormalAndCoplanarPoint(view[i + 1].normal, eye);
      if (view[i + 1].distanceToPoint(middle) < 0) view[i + 1].negate();
    }
    this.open++;
  }

  private walk(o: THREE.Object3D, home: THREE.Box3): void {
    if (!o.visible) return;
    const { children } = o;
    // what has things hanging from it stays, as they would go with it
    if (!children.length) {
      const drawn = o as Drawn;
      if (!drawn.isMesh && !(o as THREE.Object3D as THREE.Points).isPoints && !(o as THREE.Object3D as THREE.Line).isLine) return;
      const s = reach(drawn);
      if (!s || !frustum.intersectsSphere(s) || home.intersectsSphere(s)) return;
      for (let i = 0; i < this.open; i++) if (inView(this.pool[i], s)) return;
      this.hidden.push(o);
    } else for (let i = 0; i < children.length; i++) this.walk(children[i], home);
  }

  /** Hides around each picture `camera` takes of `scene`, and shows again before that picture's shadows */
  attach(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const before = scene.onBeforeRender.bind(scene);
    scene.onBeforeRender = (...args) => {
      before(...args);
      if (args[2] === camera) this.hide(scene, camera);
    };
    const maps = renderer.shadowMap as THREE.WebGLShadowMap & { render: (...args: unknown[]) => void };
    const shadows = maps.render.bind(maps); // three.js calls it in every picture, just after listing what to draw
    maps.render = (...args) => {
      this.show();
      shadows(...args);
    };
  }
}
