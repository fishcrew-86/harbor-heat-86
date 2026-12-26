import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import alarmUrl from '../../assets/models/alarmBox.glb?url';
import bagUrl from '../../assets/models/jewelryBag.glb?url';
import drillUrl from '../../assets/models/drill.glb?url';
import safeUrl from '../../assets/models/safe.glb?url';
import { GEM, GEM_ID } from '../data/jewelryHeist';
import type { AgentState, Vec3 } from '../data/types';
import type { DoorState } from '../sim/doors';
import type { StoreHeist } from '../sim/storeHeist';
import type { ItemRig } from './entityMeshes';
import { holdStill } from './nearDetail';

/** What a Gem Exchange robbery changes (#558), drawn and heard from its shared state: cases, safe, drill, alarm box, loose bags, CLOSED signs */
const NEAR = 60;
const GEMS = [0xff3b6b, 0x4fd8ff, 0x7dff9b, 0xffe27a, 0xc9f1ff];
const GOLD = 0xd9b04c, VELVET = 0x1f2a4a;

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
const prop = (url: string, ready?: (model: THREE.Group) => void): THREE.Group => {
  const holder = new THREE.Group();
  load(url).then((scene) => {
    const model = scene.clone();
    holder.add(model);
    ready?.(model);
  }).catch((error) => console.warn('Heist model unavailable', url, error));
  return holder;
};

const tinted = (geo: THREE.BufferGeometry, color: number) => {
  const c = new THREE.Color(color), n = geo.attributes.position.count;
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return geo;
};
const block = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const stone = (color: number, r: number, x: number, y: number, z: number) => tinted(new THREE.OctahedronGeometry(r).translate(x, y, z), color);
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

/** Bracelets, rings and stones on stands along the shopper's side */
const smallPieces = () => join(Array.from({ length: 10 }, (_, i) => {
  const x = -1.2 + (i % 5) * 0.6, z = i < 5 ? 0.12 : 0.38, c = GEMS[i % GEMS.length];
  return [block(0xe9e2d6, 0.13, 0.05, 0.1, x, 1.175, z), stone(c, 0.042, x, 1.235, z),
    ...(i % 2 ? [tinted(new THREE.TorusGeometry(0.055, 0.012, 5, 10).rotateX(-1.1).translate(x + 0.16, 1.19, z), GOLD)] : [])];
}).flat());
/** The big one: a gold-edged velvet tray of necklaces */
const trayPieces = () => join([
  block(GOLD, 1.5, 0.035, 0.42, 0, 1.17, -0.26), block(0x7a1f38, 1.42, 0.03, 0.34, 0, 1.18, -0.26),
  ...Array.from({ length: 6 }, (_, i) => {
    const x = -0.58 + i * 0.232;
    return [tinted(new THREE.TorusGeometry(0.075, 0.013, 5, 12).rotateX(-Math.PI / 2).translate(x, 1.21, -0.29), GOLD), stone(GEMS[i % 5], 0.045, x, 1.225, -0.17)];
  }).flat(),
]);
const glassCase = () => mergeGeometries([
  new THREE.BoxGeometry(2.9, 0.012, 1.1).translate(0, 1.61, 0),
  ...[-1, 1].flatMap((s) => [new THREE.BoxGeometry(2.9, 0.48, 0.012).translate(0, 1.37, s * 0.545), new THREE.BoxGeometry(0.012, 0.48, 1.1).translate(s * 1.445, 1.37, 0)]),
]);
/** What is left once it's smashed: jagged stumps in the frame, shards on the velvet and the floor */
const brokenGlass = () => {
  const parts: THREE.BufferGeometry[] = [];
  const shard = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, w * 0.2, h, 0], 3));
    g.computeVertexNormals();
    parts.push(g.rotateX(rx).rotateY(ry).translate(x, y, z));
  };
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1, x = -1.4 + (i >> 1) * 0.23;
    shard(0.24, 0.05 + ((i * 7) % 5) * 0.03, x, 1.15, s * 0.545, 0, 0);
  }
  for (let i = 0; i < 60; i++) {
    const a = i * 2.4, floor = i % 3 === 0, r = Math.sqrt(i / 60);
    shard(0.05 + (i % 4) * 0.02, 0.06 + (i % 5) * 0.02, Math.cos(a) * r * 1.35, floor ? 0.1 : 1.16, floor ? Math.sin(a) * 0.25 + (i % 2 ? 0.85 : -0.85) : Math.sin(a) * r * 0.5, -Math.PI / 2 + 0.1, a);
  }
  return mergeGeometries(parts);
};

/** A board drawn on when its text changes */
function board(w: number, h: number, px: number): { mesh: THREE.Mesh; write: (text: string, ink: string, paper: string) => void } {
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

export function createJewelryBag(): ItemRig {
  const root = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.36).translate(0, 0.15, 0));
  const bounds = new THREE.Box3().setFromObject(box);
  root.add(prop(bagUrl));
  return { root, bounds };
}

export class StoreHeistFx {
  readonly root = new THREE.Group();
  private near = false;
  private last = 0;
  private readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15, flatShading: true });
  private readonly glass = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.08, transparent: true, opacity: 0.28, depthWrite: false });
  private readonly shard = new THREE.MeshStandardMaterial({ color: 0xd8f4f8, emissive: 0x33474a, roughness: 0.1, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  private readonly cases: Record<'whole' | 'broken' | 'small' | 'tray', THREE.Mesh>[] = [];
  private readonly safe = new THREE.Group();
  private safeDoor?: THREE.Object3D;
  private readonly loot: THREE.Mesh;
  private readonly drill: THREE.Group;
  private readonly turning: THREE.Object3D[] = [];
  private readonly readout = board(0.24, 0.11, 192);
  private readonly sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 0.05), new THREE.MeshBasicMaterial({ color: 0xffc04a }), 28);
  private readonly smoke: THREE.Mesh[];
  private readonly alarm: THREE.Group;
  private lid?: THREE.Object3D;
  private readonly wires: THREE.Mesh;
  private readonly cutWires: THREE.Mesh;
  private readonly lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
  private readonly bags = new Map<number, THREE.Group>();
  private readonly signs: { door: DoorState; sign: THREE.Group }[];
  private readonly bursts: { t0: number; at: Vec3 }[] = [];
  private readonly flying = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xcdf3ff }), 120);
  private readonly dummy = new THREE.Object3D();
  private heard?: ReturnType<StoreHeistFx['facts']>;
  private readonly next = { drill: 0, bell: 0, beep: 0 };
  private hurts?: number;

  constructor(private readonly store: StoreHeist, doors: readonly DoorState[], private readonly playSfx: (id: string, volume?: number) => void = () => {}) {
    const { places } = store;
    this.loot = new THREE.Mesh(join([
      ...Array.from({ length: 6 }, (_, i) => block(GOLD, 0.2, 0.07, 0.1, -0.2 + (i % 3) * 0.22, 0.19 + Math.floor(i / 3) * 0.075, 0.05)),
      ...Array.from({ length: 6 }, (_, i) => block(i % 2 ? 0x5f8a55 : 0x76a368, 0.18, 0.06, 0.1, -0.22 + (i % 3) * 0.21, 0.665 + Math.floor(i / 3) * 0.065, 0.02)),
      ...GEMS.map((c, i) => stone(c, 0.05, -0.24 + i * 0.12, 0.68, 0.16)),
    ]), this.solid);
    const wire = (color: number, y: number, x0: number, x1: number, droop: number) => tinted(new THREE.TubeGeometry(
      new THREE.QuadraticBezierCurve3(new THREE.Vector3(x0, y, 0.05), new THREE.Vector3((x0 + x1) / 2, y - droop, 0.11), new THREE.Vector3(x1, y - (Math.abs(x1 - x0) < 0.2 ? droop : 0), 0.06)), 8, 0.011, 5), color);
    const colors = [0xd83a2e, 0x2f7fd0, 0xe8c53a, 0x3fae5a];
    this.wires = new THREE.Mesh(join(colors.map((c, i) => wire(c, -0.07 - i * 0.045, -0.17, 0.17, 0.03))), this.solid);
    this.cutWires = new THREE.Mesh(join(colors.flatMap((c, i) => [wire(c, -0.07 - i * 0.045, -0.17, -0.05, 0.05), wire(c, -0.07 - i * 0.045, 0.17, 0.06, 0.05)])), this.solid);
    this.alarm = prop(alarmUrl, (m) => { this.lid = m.getObjectByName('lid'); });
    this.alarm.add(this.wires, this.cutWires, this.lamp);
    this.lamp.position.set(0.14, 0.24, 0.17);
    this.drill = prop(drillUrl, (m) => {
      for (const name of ['bit', 'chuck']) { const o = m.getObjectByName(name); if (o) this.turning.push(o); }
    });
    this.readout.mesh.position.set(0, 0.6, -0.158);
    this.readout.mesh.rotation.set(0.35, Math.PI, 0, 'YXZ');
    this.smoke = Array.from({ length: 7 }, () => new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0x8b8f94, transparent: true, depthWrite: false })));
    this.drill.add(this.readout.mesh, this.sparks, ...this.smoke);
    this.drill.position.set(0, 0.15, 0.88); // its bit against the door, its back to you
    this.drill.rotation.y = Math.PI;
    this.safe.add(prop(safeUrl, (m) => { this.safeDoor = m.getObjectByName('door'); const dial = m.getObjectByName('dial'); if (dial) this.safeDoor?.attach(dial); }), this.loot, this.drill);
    this.sparks.frustumCulled = this.flying.frustumCulled = false;
    this.flying.count = 0;
    this.root.add(this.safe, this.alarm, this.flying);
    this.signs = doors.filter(({ def }) => def.kind === 'swing' && def.buildingId === GEM_ID).map((door) => {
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
      this.root.add(sign);
      return { door, sign };
    });
    if (places) {
      const geo = { whole: glassCase(), broken: brokenGlass(), small: smallPieces(), tray: trayPieces() };
      const mat = { whole: this.glass, broken: this.shard, small: this.solid, tray: this.solid };
      for (const at of places.cases) {
        const part = (k: keyof typeof geo) => {
          const m = new THREE.Mesh(geo[k], mat[k]);
          m.position.set(at.x, at.y, at.z);
          this.root.add(m);
          return m;
        };
        this.cases.push({ whole: part('whole'), broken: part('broken'), small: part('small'), tray: part('tray') });
      }
      this.safe.position.set(places.safe.x, places.safe.y, places.safe.z);
      this.safe.rotation.y = places.safe.yaw;
    }
    holdStill(this.root, () => this.near);
  }

  private facts() {
    const s = this.store.state;
    return { visit: s.visit, broken: s.cases.map((c) => c.broken), small: s.cases.map((c) => c.small), tray: s.cases.map((c) => c.tray), open: s.safe.open, loot: s.safe.loot,
      drill: Boolean(s.drill), jammed: Boolean(s.drill?.jammed), cut: s.alarm.cut, bags: s.bags.length, tied: s.crew.filter((n) => n.pose === 'tied').length };
  }

  update(time: number, me: AgentState): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    const { store } = this, s = store.state, { places } = store;
    if (!places) return;
    const far = (p: Vec3) => Math.hypot(p.x - me.pos.x, (p.y - me.pos.y) * 1.5, p.z - me.pos.z);
    const play = (id: string, at: Vec3, reach = 30, loud = 1) => { const v = 1 - far(at) / reach; if (v > 0) this.playSfx(id, v * v * loud); };
    this.near = this.root.visible = far(places.cases[2]) < NEAR;
    this.sounds(time, play);
    if (this.hurts !== undefined && (me.hurts ?? 0) > this.hurts) this.playSfx('gem_hit');
    this.hurts = me.hurts ?? 0;
    if (!this.near) return;

    s.cases.forEach((c, i) => {
      const d = this.cases[i];
      d.whole.visible = !c.broken;
      d.broken.visible = c.broken;
      d.small.visible = c.small;
      d.tray.visible = c.tray;
    });
    let n = 0;
    for (const { t0, at } of this.bursts) {
      const t = time - t0;
      for (let i = 0; i < 40 && t < 1 && n < 120; i++) {
        const y = 1.45 + (i % 7) * 0.4 * t - 4.9 * t * t;
        if (y < 0.1) continue;
        this.dummy.position.set(at.x + ((i * 17) % 40 / 40 - 0.5) * 2.8 + Math.sin(i * 4) * t, at.y + y, at.z + (i % 2 ? 0.5 : -0.5) * (1 + (i % 5) * 0.6 * t));
        this.dummy.rotation.set(i + t * 9, i * 2 + t * 13, i);
        this.dummy.scale.set(0.03, 0.05 + (i % 4) * 0.015, 0.008);
        this.dummy.updateMatrix();
        this.flying.setMatrixAt(n++, this.dummy.matrix);
      }
    }
    this.flying.count = n;
    if (n) this.flying.instanceMatrix.needsUpdate = true;

    const ease = 1 - Math.exp(-dt * 4);
    if (this.safeDoor) this.safeDoor.rotation.y += ((s.safe.open ? -1.9 : 0) - this.safeDoor.rotation.y) * ease;
    this.loot.visible = s.safe.loot;
    this.stepDrill(time, dt);

    const at = places.boxes[s.box], ringing = store.ringing, warning = store.stage === 'alarm_delay';
    this.alarm.position.set(at.x, at.y, at.z);
    this.alarm.rotation.y = at.yaw;
    if (this.lid) this.lid.rotation.y += ((s.alarm.cut ? -2.1 : 0) - this.lid.rotation.y) * ease;
    this.wires.visible = !s.alarm.cut;
    this.cutWires.visible = s.alarm.cut;
    this.lamp.visible = !s.alarm.cut && (ringing || warning ? time % 0.4 < 0.2 : time % 2 < 1.7);

    for (const [id, g] of this.bags) if (!s.bags.some((b) => b.id === id)) { this.root.remove(g); this.bags.delete(id); }
    for (const b of s.bags) {
      let g = this.bags.get(b.id);
      if (!g) {
        this.bags.set(b.id, g = prop(bagUrl));
        g.rotation.y = b.id * 2.1;
        this.root.add(g);
      }
      g.position.set(b.pos.x, b.pos.y, b.pos.z);
    }
    for (const { door, sign } of this.signs) sign.visible = Boolean(door.locked);
  }

  private stepDrill(time: number, dt: number): void {
    const { drill, safe } = this.store.state;
    this.drill.visible = Boolean(drill);
    if (!drill) return;
    const running = !drill.jammed;
    if (running) for (const o of this.turning) o.rotation.z += dt * 26;
    this.drill.position.x = running ? Math.sin(time * 90) * 0.003 : 0;
    this.drill.position.y = 0.15 + (running ? Math.sin(time * 71) * 0.003 : 0);
    const left = Math.max(0, Math.ceil(GEM.drillSec - safe.drilled));
    const flash = !running && time % 0.8 < 0.4; // black on red, then red on black, so it always says why it stopped
    this.readout.write(running ? `0:${String(left).padStart(2, '0')}`.replace('0:60', '1:00') : 'JAMMED', running ? '#7dff9b' : flash ? '#10181a' : '#ff5040', flash ? '#ff5040' : '#10181a');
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

  private sounds(time: number, play: (id: string, at: Vec3, reach?: number, loud?: number) => void): void {
    const now = this.facts(), was = this.heard, places = this.store.places!, s = this.store.state;
    this.heard = now;
    if (!was || was.visit !== now.visit) return; // joined or restocked: nothing just happened
    now.broken.forEach((b, i) => {
      if (b && !was.broken[i]) {
        play('gem_glass', places.cases[i], 45);
        if (this.bursts.push({ t0: time, at: places.cases[i] }) > 3) this.bursts.shift();
      }
      if (was.small[i] && !now.small[i]) play('gem_take', places.cases[i], 14);
      if (was.tray[i] && !now.tray[i]) play('gem_bag', places.cases[i], 16);
    });
    if (was.loot && !now.loot) play('gem_bag', places.safe, 16);
    if (now.drill && !was.drill) play('gem_drill_fit', places.safe, 18);
    if (now.jammed && !was.jammed) play('gem_drill_jam', places.safe, 45);
    if (now.open !== was.open) play(now.open ? 'gem_safe_open' : 'gem_safe_shut', places.safe, 28);
    if (now.cut && !was.cut) play('gem_snip', places.boxes[s.box], 12);
    if (now.tied > was.tied) play('gem_tie', this.store.state.crew.find((n) => n.pose === 'tied')!.pos, 10);
    // the running sounds are short takes that overlap, each as loud as it is from where you stand now
    const every = (key: 'drill' | 'bell' | 'beep', sec: number, go: () => void) => {
      if (time < this.next[key] && this.next[key] - time <= sec) return;
      this.next[key] = time + sec;
      go();
    };
    if (now.drill && !now.jammed) every('drill', 2, () => play('gem_drill', places.safe, 40, 0.8));
    if (this.store.ringing) every('bell', 2, () => play('gem_bell', places.cases[3], 110, 0.8));
    else if (this.store.stage === 'alarm_delay') every('beep', 1, () => play('gem_beep', places.cases[3], 30));
  }
}
