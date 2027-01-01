import * as THREE from 'three';
import { drillTone, type DrillVoice } from '../audio/drillSound';
import { drillRates } from '../data/benchParts';
import { drillHeard } from '../sim/drillPush';
import { jamOn } from '../sim/jammer';
import { JammerRig, piece } from './benchParts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import bagUrl from '../../assets/models/jewelryBag.glb?url';
import safeUrl from '../../assets/models/safe.glb?url';
import { GEM, GEM_ID } from '../data/jewelryHeist';
import type { AgentState, Vec3 } from '../data/types';
import type { DoorState } from '../sim/doors';
import type { StoreHeist } from '../sim/storeHeist';
import type { ItemRig } from './entityMeshes';
import { AlarmRig } from './alarmRig';
import { block, closedSigns, BreakerRig, DrillRig, join, prop, stone, tinted } from './heistRigs';
import { holdStill } from './nearDetail';

/** What a Gem Exchange robbery changes (#558), drawn and heard from its shared state: cases, safe, drill, alarm box, loose bags, CLOSED signs */
const NEAR = 60;
const GEMS = [0xff3b6b, 0x4fd8ff, 0x7dff9b, 0xffe27a, 0xc9f1ff];
const GOLD = 0xd9b04c, VELVET = 0x1f2a4a;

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
  private readonly drill = new DrillRig();
  private readonly case = piece('case');
  private readonly breaker = new BreakerRig();
  private readonly jammer = new JammerRig();
  private held = false;
  /** Where it stands, or last stood */
  private jamAt: Vec3 = { x: 0, y: 0, z: 0 };
  private calls = 0;
  private warming = false;
  private readonly alarm: AlarmRig;
  private readonly bags = new Map<number, THREE.Group>();
  private readonly signs: { door: DoorState; sign: THREE.Group }[];
  private readonly bursts: { t0: number; at: Vec3 }[] = [];
  private readonly flying = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xcdf3ff }), 120);
  private readonly dummy = new THREE.Object3D();
  private heard?: ReturnType<StoreHeistFx['facts']>;
  private readonly next = { bell: 0, beep: 0, jam: 0 };
  private hurts?: number;

  constructor(private readonly store: StoreHeist, doors: readonly DoorState[], private readonly playSfx: (id: string, volume?: number) => void = () => {}, private readonly drillVoice: DrillVoice = () => {}) {
    const { places } = store;
    this.loot = new THREE.Mesh(join([
      ...Array.from({ length: 6 }, (_, i) => block(GOLD, 0.2, 0.07, 0.1, -0.2, 0.19 + (i % 3) * 0.075, i < 3 ? 0.14 : 0.03)),
      ...Array.from({ length: 6 }, (_, i) => block(i % 2 ? 0x5f8a55 : 0x76a368, 0.18, 0.06, 0.1, -0.22 + (i % 3) * 0.21, 0.665 + Math.floor(i / 3) * 0.065, 0.02)),
      ...GEMS.map((c, i) => stone(c, 0.05, -0.24 + i * 0.12, 0.68, 0.16)),
    ]), this.solid);
    this.alarm = new AlarmRig();
    this.drill.root.position.set(0, 0.15, 0.88); // its bit against the door, its back to you
    this.drill.root.rotation.y = Math.PI;
    this.case.position.set(0.1, 0.155, 0.05); // on the floor of the safe, beside the gold
    this.case.scale.setScalar(0.72);
    this.safe.add(prop(safeUrl, (m) => { this.safeDoor = m.getObjectByName('door'); const dial = m.getObjectByName('dial'); if (dial) this.safeDoor?.attach(dial); }), this.loot, this.case, this.drill.root);
    this.flying.frustumCulled = false;
    this.flying.count = 0;
    this.root.add(this.safe, this.alarm.root, this.breaker.root, this.flying, this.jammer.root);
    this.signs = closedSigns(doors, GEM_ID);
    for (const { sign } of this.signs) this.root.add(sign);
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
    return { visit: s.visit, broken: s.cases.map((c) => c.broken), small: s.cases.map((c) => c.small), tray: s.cases.map((c) => c.tray), open: s.safe.open, loot: s.safe.loot, parts: Boolean(s.partsTaken), stage: this.store.stage as string, charged: s.alarm.charged ?? 0,
      drill: Boolean(s.drill), jammed: Boolean(s.drill?.jammed), bags: s.bags.length, tied: s.crew.filter((n) => n.pose === 'tied').length };
  }

  update(time: number, me: AgentState): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    const { store } = this, s = store.state, { places } = store;
    if (!places) return;
    const far = (p: Vec3) => Math.hypot(p.x - me.pos.x, (p.y - me.pos.y) * 1.5, p.z - me.pos.z);
    const play = (id: string, at: Vec3, reach = 30, loud = 1) => { const v = 1 - far(at) / reach; if (v > 0) this.playSfx(id, v * v * loud); };
    this.near = this.root.visible = far(places.cases[2]) < NEAR;
    this.sounds(time, play, far);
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
    this.case.visible = !s.partsTaken;
    this.jammer.update(time, s.alarm.jam);
    this.drill.update(time, dt, s.drill, this.store.drillLeft);

    this.breaker.update(time, dt, places.breaker, s.breaker, (id) => play(id, places.breaker, 26));
    this.alarm.update(time, dt, places.boxes[s.box], s.seed, 'gem', s.alarm, store.ringing || store.stage === 'alarm_delay', (id, loud) => play(id, places.boxes[s.box], 12, loud));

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

  private sounds(time: number, play: (id: string, at: Vec3, reach?: number, loud?: number) => void, far: (p: Vec3) => number): void {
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
    if (now.parts && !was.parts) play('gem_take', places.safe, 16);
    if (was.loot && !now.loot) play('gem_bag', places.safe, 16);
    if (now.drill && !was.drill) play('gem_drill_fit', places.safe, 18);
    if (now.jammed && !was.jammed && !drillRates(s.drill?.part).quietJam) play('gem_drill_jam', places.safe, 45);
    if (now.open !== was.open) play(now.open ? 'gem_safe_open' : 'gem_safe_shut', places.safe, 28);
    if (now.tied > was.tied) play('gem_tie', this.store.state.crew.find((n) => n.pose === 'tied')!.pos, 10);
    // the running sounds are short takes that overlap, each as loud as it is from where you stand now
    const every = (key: 'bell' | 'beep' | 'jam', sec: number, go: () => void) => {
      if (time < this.next[key] && this.next[key] - time <= sec) return;
      this.next[key] = time + sec;
      go();
    };
    const { drill } = this.store.state, running = drill && !drill.jammed ? drill : null;
    this.drillVoice(running && drillTone(running), running ? 0.8 * Math.max(0, 1 - far(places.safe) / (40 * drillHeard(running))) ** 2 : 0);
    const jam = this.store.state.alarm.jam, holding = jamOn(this.store.state.alarm);
    if (jam && (!this.held && holding || jam.warm > 0 && !this.warming)) play('jam_on', jam.pos, 20);
    if (jam && this.held && !holding) play(was.stage === 'alarm_delay' && now.stage === 'quiet' ? 'jam_wipe' : 'jam_off', jam.pos, 25);
    if (now.charged > was.charged) play('jam_charge', this.jamAt, 15);
    if (jam) this.jamAt = jam.pos;
    this.held = holding;
    this.warming = Boolean(jam && jam.warm > 0);
    // a call it blocked is heard all over its circle
    if (jam && (jam.calls ?? 0) > this.calls) play('jam_dead', jam.pos, 130);
    this.calls = jam?.calls ?? 0;
    if (jam && holding) every('jam', 2, () => play(Math.floor(time / 2) % 2 ? 'jam_hum' : 'jam_hum_2', jam.pos, 14, 0.5));
    if (this.store.ringing) every('bell', 2, () => play('gem_bell', places.cases[3], 110, 0.8));
    else if (this.store.stage === 'alarm_delay') every('beep', 1, () => play('gem_beep', places.cases[3], 30));
  }
}
