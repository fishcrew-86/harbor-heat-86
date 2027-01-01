import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FittedPart } from './benchParts';
import { prop } from './heistModel';
import breakerUrl from '../../assets/models/breakerBox.glb?url';
import drillUrl from '../../assets/models/drill.glb?url';
import { breakerLocked, type Breaker } from '../sim/breaker';
import type { DoorState } from '../sim/doors';
import { drillSpeed, type RunningDrill, HOT, strain } from '../sim/drillPush';

export { prop };
/** The pieces every heist's drawing shares (storeHeistFx.ts, vaultHeistFx.ts): models, boards, the drill, CLOSED signs */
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
  private readonly fitted = new FittedPart();
  /** The bit, which glows as it heats up (#798) */
  private readonly hot: THREE.MeshStandardMaterial[] = [];

  constructor() {
    this.shake.add(this.fitted.root, prop(drillUrl, (m) => {
      for (const name of ['bit', 'chuck']) { const o = m.getObjectByName(name); if (o) this.turning.push(o); }
      m.getObjectByName('bit')?.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mat = (o.material as THREE.MeshStandardMaterial).clone();
        mat.emissive = new THREE.Color(0xff3a08);
        mat.emissiveIntensity = 0;
        o.material = mat;
        this.hot.push(mat);
      });
    }), this.readout.mesh, this.sparks, ...this.smoke);
    this.readout.mesh.position.set(0, 0.6, -0.158);
    this.readout.mesh.rotation.set(0.35, Math.PI, 0, 'YXZ');
    this.sparks.frustumCulled = false;
    this.root.add(this.shake);
  }

  /** `left`: whole seconds still to drill */
  update(time: number, dt: number, drill: RunningDrill | null, left: number): void {
    this.root.visible = Boolean(drill);
    if (!drill) return;
    const running = !drill.jammed, heat = drill.heat ?? 0, past = strain(heat, drill.part), smoking = !running || heat > 0.4;
    for (const m of this.hot) m.emissiveIntensity = heat * heat * 2.4;
    this.fitted.set(drill.part);
    if (running) for (const o of this.turning) o.rotation.z += dt * 26 * drillSpeed(drill);
    this.shake.position.x = running ? Math.sin(time * 90) * 0.003 * (1 + heat * 1.6) : 0;
    this.shake.position.y = running ? Math.sin(time * 71) * 0.003 * (1 + heat * 1.6) : 0;
    const flash = !running && time % 0.8 < 0.4; // black on red, then red on black, so it always says why it stopped
    this.readout.write(running ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'JAMMED', running ? past <= 0 ? '#7dff9b' : past < HOT ? '#ffc83a' : '#ff5040' : flash ? '#10181a' : '#ff5040', flash ? '#ff5040' : '#10181a');
    this.sparks.visible = running;
    if (running) for (let i = 0; i < 28; i++) {
      const t = (time * 2.2 + i * 0.37) % 1, a = i * 2.4 + Math.floor(time * 2.2 + i * 0.37), out = (0.35 + (i % 5) * 0.12) * (1 + heat * 0.9);
      this.dummy.position.set(Math.cos(a) * out * t, 0.36 + Math.sin(a) * out * t * 0.7 - t * t * 0.45, 0.41 - t * 0.35);
      this.dummy.rotation.set(a, a * 2, 0);
      this.dummy.scale.setScalar(1.4 * (1 - t) * (1 + heat * 0.8));
      this.dummy.updateMatrix();
      this.sparks.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
    this.smoke.forEach((m, i) => {
      const t = (time * 0.45 + i / 7) % 1;
      m.visible = smoking;
      m.position.set(Math.sin(i * 5 + t * 3) * 0.08, 0.5 + t * 0.9, -0.05);
      m.scale.setScalar(0.6 + t * 2.4);
      (m.material as THREE.MeshBasicMaterial).opacity = (running ? heat - 0.4 : 0.5) * (1 - t);
    });
  }
}

/** The breaker box (sim/breaker.ts): its door stands open until the guards lock it, and its lever drops when it is tripped */
export class BreakerRig {
  readonly root: THREE.Group;
  private door?: THREE.Object3D;
  private lever?: THREE.Object3D;
  private lock?: THREE.Object3D;
  private readonly lamp = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 8), new THREE.MeshBasicMaterial());
  private readonly sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, 0.014, 0.05), new THREE.MeshBasicMaterial({ color: 0xffe08a }), 18);
  private readonly dummy = new THREE.Object3D();
  private was?: boolean;
  private since = Infinity;

  constructor() {
    this.root = prop(breakerUrl, (m) => { [this.door, this.lever, this.lock] = ['door', 'lever', 'lock'].map((name) => m.getObjectByName(name)); });
    this.lamp.position.set(0, 0.268, 0.084);
    this.sparks.frustumCulled = false;
    this.root.add(this.lamp, this.sparks);
  }

  /** `play` is told what to sound here */
  update(time: number, dt: number, at: { x: number; y: number; z: number; yaw: number }, breaker: Breaker | undefined, play: (id: string) => void): void {
    this.root.position.set(at.x, at.y, at.z);
    this.root.rotation.y = at.yaw;
    const off = Boolean(breaker?.off), locked = breakerLocked(breaker), ease = 1 - Math.exp(-dt * 16);
    if (this.was !== undefined && this.was !== off) {
      play(off ? 'breaker_off' : 'breaker_on');
      this.since = off ? 0 : Infinity;
    }
    this.was = off;
    this.since += dt;
    if (this.lever) this.lever.rotation.x += ((off ? 2.5 : 0) - this.lever.rotation.x) * ease;
    if (this.door) this.door.rotation.y += ((locked ? 0 : -1.95) - this.door.rotation.y) * ease * 0.4;
    if (this.lock) this.lock.visible = locked;
    this.lamp.material.color.setHex(off ? (time % 0.6 < 0.35 ? 0xff3020 : 0x4a1410) : 0x4dff88);
    this.sparks.visible = this.since < 0.7;
    if (!this.sparks.visible) return;
    for (let i = 0; i < 18; i++) {
      const t = this.since / 0.7, a = i * 2.4, out = 0.25 + (i % 5) * 0.1;
      this.dummy.position.set(0.2 + Math.cos(a) * out * t, 0.05 + Math.sin(a) * out * t - t * t * 0.5, 0.16 + (i % 4) * 0.1 * t);
      this.dummy.rotation.set(a, a * 2, 0);
      this.dummy.scale.setScalar(1.5 * (1 - t));
      this.dummy.updateMatrix();
      this.sparks.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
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
