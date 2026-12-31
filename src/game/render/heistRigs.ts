import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import alarmUrl from '../../assets/models/alarmBox.glb?url';
import drillUrl from '../../assets/models/drill.glb?url';
import type { DoorState } from '../sim/doors';

/** The pieces every heist's drawing shares (storeHeistFx.ts, vaultHeistFx.ts): models, boards, the drill, the alarm box, CLOSED signs */
const models = new Map<string, Promise<THREE.Group>>();
const load = (url: string) => {
  const found = models.get(url);
  if (found) return found;
  const made = new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    return scene;
  });
  models.set(url, made);
  return made;
};
/** A copy of a model, there as soon as it has loaded */
export const prop = (url: string, ready?: (model: THREE.Group) => void): THREE.Group => {
  const holder = new THREE.Group();
  load(url).then((scene) => {
    const model = scene.clone();
    holder.add(model);
    ready?.(model);
  }).catch((error) => console.warn('Heist model unavailable', url, error));
  return holder;
};

export const tinted = (geo: THREE.BufferGeometry, color: number) => {
  const c = new THREE.Color(color), n = geo.attributes.position.count;
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return geo;
};
export const block = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
export const stone = (color: number, r: number, x: number, y: number, z: number) => tinted(new THREE.OctahedronGeometry(r).translate(x, y, z), color);
export const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

/** A board drawn on when its text changes */
export function board(w: number, h: number, px: number): { mesh: THREE.Mesh; write: (text: string, ink: string, paper: string) => void } {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  if (typeof document === 'undefined') return { mesh, write: () => {} };
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.round((px * h) / w);
  const map = mat.map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  let shown = '';
  return { mesh, write: (text, ink, paper) => {
    if (shown === text + ink) return;
    shown = text + ink;
    const c = canvas.getContext('2d')!;
    c.fillStyle = paper;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.strokeStyle = c.fillStyle = ink;
    c.lineWidth = px / 40;
    c.strokeRect(px / 40, px / 40, canvas.width - px / 20, canvas.height - px / 20);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      const size = canvas.height * (lines.length > 1 ? (i ? 0.2 : 0.42) : 0.6);
      c.font = `900 ${size}px Impact, sans-serif`;
      c.fillText(line, canvas.width / 2, canvas.height * (lines.length > 1 ? (i ? 0.76 : 0.38) : 0.54), canvas.width * 0.86);
    });
    map.needsUpdate = true;
  } };
}

/** The Thermal Vault Drill at work: its bit at z +0.41, its back and screen toward you at -z */
export class DrillRig {
  readonly root = new THREE.Group();
  private readonly shake = new THREE.Group();
  private readonly turning: THREE.Object3D[] = [];
  private readonly readout = board(0.24, 0.11, 192);
  private readonly sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 0.05), new THREE.MeshBasicMaterial({ color: 0xffc04a }), 28);
  private readonly smoke = Array.from({ length: 7 }, () => new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0x8b8f94, transparent: true, depthWrite: false })));
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.shake.add(prop(drillUrl, (m) => {
      for (const name of ['bit', 'chuck']) { const o = m.getObjectByName(name); if (o) this.turning.push(o); }
    }), this.readout.mesh, this.sparks, ...this.smoke);
    this.readout.mesh.position.set(0, 0.6, -0.158);
    this.readout.mesh.rotation.set(0.35, Math.PI, 0, 'YXZ');
    this.sparks.frustumCulled = false;
    this.root.add(this.shake);
  }

  /** `left`: whole seconds still to drill */
  update(time: number, dt: number, drill: { jammed: boolean } | null, left: number): void {
    this.root.visible = Boolean(drill);
    if (!drill) return;
    const running = !drill.jammed;
    if (running) for (const o of this.turning) o.rotation.z += dt * 26;
    this.shake.position.x = running ? Math.sin(time * 90) * 0.003 : 0;
    this.shake.position.y = running ? Math.sin(time * 71) * 0.003 : 0;
    const flash = !running && time % 0.8 < 0.4; // black on red, then red on black, so it always says why it stopped
    this.readout.write(running ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'JAMMED', running ? '#7dff9b' : flash ? '#10181a' : '#ff5040', flash ? '#ff5040' : '#10181a');
    this.sparks.visible = running;
    if (running) for (let i = 0; i < 28; i++) {
      const t = (time * 2.2 + i * 0.37) % 1, a = i * 2.4 + Math.floor(time * 2.2 + i * 0.37), out = 0.35 + (i % 5) * 0.12;
      this.dummy.position.set(Math.cos(a) * out * t, 0.36 + Math.sin(a) * out * t * 0.7 - t * t * 0.45, 0.41 - t * 0.35);
      this.dummy.rotation.set(a, a * 2, 0);
      this.dummy.scale.setScalar(1.4 * (1 - t));
      this.dummy.updateMatrix();
      this.sparks.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
    this.smoke.forEach((m, i) => {
      const t = (time * 0.45 + i / 7) % 1;
      m.visible = !running;
      m.position.set(Math.sin(i * 5 + t * 3) * 0.08, 0.5 + t * 0.9, -0.05);
      m.scale.setScalar(0.6 + t * 2.4);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - t);
    });
  }
}

/** The alarm box on its wall: a lid that hangs open and wires that are cut, and a lamp that says how bad things are */
export class AlarmRig {
  readonly root: THREE.Group;
  private lid?: THREE.Object3D;
  private readonly wires: THREE.Mesh;
  private readonly cutWires: THREE.Mesh;
  private readonly lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));

  constructor(paint: THREE.Material) {
    const wire = (color: number, y: number, x0: number, x1: number, droop: number) => tinted(new THREE.TubeGeometry(
      new THREE.QuadraticBezierCurve3(new THREE.Vector3(x0, y, 0.05), new THREE.Vector3((x0 + x1) / 2, y - droop, 0.11), new THREE.Vector3(x1, y - (Math.abs(x1 - x0) < 0.2 ? droop : 0), 0.06)), 8, 0.011, 5), color);
    const colors = [0xd83a2e, 0x2f7fd0, 0xe8c53a, 0x3fae5a];
    this.wires = new THREE.Mesh(join(colors.map((c, i) => wire(c, -0.07 - i * 0.045, -0.17, 0.17, 0.03))), paint);
    this.cutWires = new THREE.Mesh(join(colors.flatMap((c, i) => [wire(c, -0.07 - i * 0.045, -0.17, -0.05, 0.05), wire(c, -0.07 - i * 0.045, 0.17, 0.06, 0.05)])), paint);
    this.root = prop(alarmUrl, (m) => { this.lid = m.getObjectByName('lid'); });
    this.root.add(this.wires, this.cutWires, this.lamp);
    this.lamp.position.set(0.14, 0.24, 0.17);
  }

  update(time: number, ease: number, at: { x: number; y: number; z: number; yaw: number }, cut: boolean, alert: boolean): void {
    this.root.position.set(at.x, at.y, at.z);
    this.root.rotation.y = at.yaw;
    if (this.lid) this.lid.rotation.y += ((cut ? -2.1 : 0) - this.lid.rotation.y) * ease;
    this.wires.visible = !cut;
    this.cutWires.visible = cut;
    this.lamp.visible = !cut && (alert ? time % 0.4 < 0.2 : time % 2 < 1.7);
  }
}

/** CLOSED signs on both sides of a building's locked doors */
export function closedSigns(doors: readonly DoorState[], buildingId: string): { door: DoorState; sign: THREE.Group }[] {
  return doors.filter(({ def }) => def.kind === 'swing' && def.buildingId === buildingId).map((door) => {
    const sign = new THREE.Group(), { def } = door;
    for (const side of [-1, 1]) for (const x of [-def.width / 4, def.width / 4]) {
      const b = board(0.78, 0.42, 256);
      b.write('CLOSED\nPOLICE INVESTIGATION', '#fff6e0', '#b3201a');
      b.mesh.position.set(x, 1.62, side * 0.12);
      b.mesh.rotation.y = side < 0 ? Math.PI : 0;
      sign.add(b.mesh);
    }
    sign.position.set(def.x, def.baseY, def.z);
    sign.rotation.y = Math.atan2(def.nx, def.nz);
    return { door, sign };
  });
}
