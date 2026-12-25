import * as THREE from 'three';
import type { CityConfig, Vec3 } from '../data/types';
import { querySupportSurface } from '../sim/math';
import { glowsAtNight } from './atmosphere';

/** What a broken window leaves behind (#586): jagged glass in its frame and pieces on the ground under it */

/** The same window breaks the same way in every friend's game */
function dice(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0;
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
}

/** Flat triangles, each a little lighter or darker so they read as separate pieces */
class Pieces {
  private readonly at: number[] = [];
  private readonly shade: number[] = [];

  add(tint: number, ...corners: number[]): void {
    this.at.push(...corners);
    for (let i = 0; i < 3; i++) this.shade.push(tint, tint, tint);
  }

  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.shade, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

/** Glass still held by the frame, centred on the pane and facing +z: long points below, short ones above, some gaps */
export function frameShards(id: string, width: number, height: number): THREE.BufferGeometry {
  const rand = dice(id);
  const pieces = new Pieces();
  const w = width / 2, h = height / 2;
  // `edge` turns a place along an edge and a depth into the pane into x and y
  const row = (length: number, reach: number, gaps: number, edge: (along: number, into: number) => [number, number]) => {
    for (let a = 0; a < length;) {
      const b = Math.min(length, a + 0.1 + rand() * rand() * 0.55);
      const tip = a + (b - a) * (rand() * 2 - 0.5);
      const into = reach * (0.25 + rand() * rand() * 0.75);
      if (rand() > gaps) pieces.add(0.55 + rand() * 0.45, ...edge(a, 0), 0, ...edge(b, 0), 0, ...edge(Math.min(length, Math.max(0, tip)), into), 0);
      a = b;
    }
  };
  row(width, height * 0.42, 0.12, (a, d) => [a - w, d - h]);
  row(width, height * 0.24, 0.3, (a, d) => [a - w, h - d]);
  row(height, width * 0.16, 0.25, (a, d) => [d - w, a - h]);
  row(height, width * 0.16, 0.25, (a, d) => [w - d, a - h]);
  return pieces.geometry();
}

/** Pieces lying where they fell, most of them close to the wall. The window faces +z and the ground is y = 0. */
export function groundShards(id: string, width: number): THREE.BufferGeometry {
  const rand = dice(id + '/ground');
  const pieces = new Pieces();
  const count = Math.round(Math.min(46, 12 + width * 12));
  for (let i = 0; i < count; i++) {
    const x = (rand() - 0.5) * (width + 0.5), z = 0.14 + rand() * rand() * 1.35;
    const size = 0.035 + rand() * rand() * 0.13, turn = rand() * Math.PI * 2;
    const corner = (angle: number, r: number) => [x + Math.cos(turn + angle) * r, 0.012 + rand() * 0.02, z + Math.sin(turn + angle) * r];
    pieces.add(0.55 + rand() * 0.45, ...corner(0, size), ...corner(-1.6 - rand(), size * (0.5 + rand() * 0.5)), ...corner(-3.6 - rand(), size * (0.4 + rand() * 0.6)));
  }
  return pieces.geometry();
}

type Pane = Vec3 & { id: string; width: number; height: number; yaw: number };

const DRAW_DIST = 90;
/** When the first falling pieces reach the ground */
const LANDED_SEC = 0.55;

export class BrokenGlass {
  private readonly left = new Map<string, { frame: THREE.Mesh; ground: THREE.Mesh | null; groundY: number; follow: (() => void) | null }>();
  // it catches a little street light at night, so it still reads against a dark shop
  private readonly material = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xb4dbe8, emissive: 0xa9d6ea, vertexColors: true,
    side: THREE.DoubleSide, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false, flatShading: true }), 'emissiveIntensity', 0, 0.32);

  constructor(private readonly scene: THREE.Scene, private readonly city: CityConfig) {}

  /** `panes` are the drawn windows: glass in a door has to swing with it */
  add(p: Pane, panes: readonly THREE.Object3D[]): void {
    const frame = new THREE.Mesh(undefined, this.material);
    const pane = panes.find((o): o is THREE.Mesh => o.userData.shopGlass === p.id && o.userData.glassPane === true);
    let follow: (() => void) | null = null;
    if (pane?.parent) {
      pane.geometry.computeBoundingBox();
      const box = pane.geometry.boundingBox!;
      frame.geometry = frameShards(p.id, box.max.x - box.min.x, box.max.y - box.min.y);
      box.getCenter(frame.position).applyEuler(pane.rotation).add(pane.position);
      frame.rotation.copy(pane.rotation);
      if (pane.userData.drawnElsewhere) { // the pane only marks the place, inside something hidden: keep up with it from outside
        const place = pane.parent;
        const local = frame.matrix.compose(frame.position, frame.quaternion, frame.scale).clone();
        frame.matrixAutoUpdate = false;
        follow = () => {
          frame.matrix.multiplyMatrices(place.matrixWorld, local);
          frame.updateMatrixWorld(true);
        };
        follow();
        this.scene.add(frame);
      } else pane.parent.add(frame);
    } else {
      frame.geometry = frameShards(p.id, p.width, p.height);
      frame.position.set(p.x, p.y, p.z);
      frame.rotation.y = p.yaw;
      this.scene.add(frame);
    }
    frame.updateMatrixWorld(true); // the city and closed doors stand still, so nothing else would

    const outX = p.x + Math.sin(p.yaw) * 0.7, outZ = p.z + Math.cos(p.yaw) * 0.7;
    const floor = querySupportSurface(this.city, outX, outZ, p.y - p.height / 2);
    let ground: THREE.Mesh | null = null;
    if (!floor.isWater) {
      ground = new THREE.Mesh(groundShards(p.id, p.width), this.material);
      ground.position.set(p.x, floor.y, p.z);
      ground.rotation.y = p.yaw;
      this.scene.add(ground);
    }
    this.left.set(p.id, { frame, ground, groundY: floor.y, follow });
  }

  /** `sec` since it broke. Returns how high the ground is that the falling glass lands on. */
  show(p: Pane, sec: number, viewer: Vec3): number {
    const { frame, ground, groundY, follow } = this.left.get(p.id)!;
    frame.visible = Math.hypot(viewer.x - p.x, viewer.y - p.y, viewer.z - p.z) < DRAW_DIST;
    if (frame.visible) follow?.();
    if (ground) ground.visible = frame.visible && sec > LANDED_SEC;
    return groundY;
  }

  dispose(): void {
    for (const { frame, ground } of this.left.values()) {
      frame.geometry.dispose();
      ground?.geometry.dispose();
    }
    this.material.dispose();
  }
}
