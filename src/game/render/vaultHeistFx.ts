import * as THREE from 'three';
import { drillTone, type DrillVoice } from '../audio/drillSound';
import { drillRates } from '../data/benchParts';
import { drillHeard } from '../sim/drillPush';
import { jamOn } from '../sim/jammer';
import { JammerRig, piece } from './benchParts';
import { GATE_X, VAULT_BARS } from '../data/casino';
import { BLAST_DOOR, DRILL, VAULT, type DoorId } from '../data/vaultHeist';
import type { AgentState, Vec3 } from '../data/types';
import type { DoorState } from '../sim/doors';
import type { VaultRobberies, VaultRobbery } from '../sim/vaultRobbery';
import { createItemRig } from './entityMeshes';
import { AlarmRig } from './alarmRig';
import { block, board, closedSigns, BreakerRig, DrillRig, join, tinted } from './heistRigs';
import { holdStill } from './nearDetail';

/**
 * What a robbery of the casino's vault or the precinct's evidence cage changes, drawn and heard from its shared state: the
 * doors, the bar door's key, the alarm box, today's chain, the bags on the shelves, the drill, the emergency release and the CLOSED signs.
 */
const NEAR = 60;
const STEEL = 0x8b979c, DARK = 0x3b4448, BRASS = 0xd6a24a, YELLOW = 0xe0b020, GOLD = 0xe3b341, CASH = 0x5f9a5a, PAPER = 0xf0ead8, RED = 0xc0281e;

const cyl = (color: number, r: number, h: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', n = 20) => {
  const g = new THREE.CylinderGeometry(r, r, h, n);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return tinted(g.translate(x, y, z), color);
};
const ring = (color: number, r: number, tube: number, x: number, y: number, z: number, n = 24) => tinted(new THREE.TorusGeometry(r, tube, 6, n).translate(x, y, z), color);
const spoke = (color: number, l: number, w: number, t: number, turn: number, x: number, y: number, z: number) => tinted(new THREE.BoxGeometry(l, w, t).rotateZ(turn).translate(x, y, z), color);

/** The leaf lies along +x from its hinge; its bolt-work faces +z, out of the vault while it is shut */
const LEAF = { mid: 1.35, high: 1.55 };
const blastLeaf = () => join([
  block(0x6d7a80, BLAST_DOOR.width - 0.14, 3.02, 0.24, 1.23, 1.55, 0.06),
  ...[0.12, 2.98].map((y) => block(DARK, BLAST_DOOR.width - 0.14, 0.14, 0.27, 1.23, y, 0.06)),
  cyl(STEEL, 0.98, 0.14, LEAF.mid, LEAF.high, 0.24, 'z', 32), ring(BRASS, 0.9, 0.04, LEAF.mid, LEAF.high, 0.31, 32),
  ...Array.from({ length: 8 }, (_, i) => cyl(BRASS, 0.06, 0.1, LEAF.mid + Math.cos(i * Math.PI / 4) * 0.76, LEAF.high + Math.sin(i * Math.PI / 4) * 0.76, 0.34, 'z', 10)),
  // the back: the bars that throw the bolts, seen while it stands open
  ...Array.from({ length: 4 }, (_, i) => spoke(DARK, 1.8, 0.1, 0.05, i * Math.PI / 4, LEAF.mid, LEAF.high, -0.08)),
  ring(BRASS, 0.86, 0.04, LEAF.mid, LEAF.high, -0.08, 32), cyl(BRASS, 0.24, 0.08, LEAF.mid, LEAF.high, -0.1, 'z', 16),
  // the arms out to the hinge
  ...[0.7, 2.4].map((y) => block(STEEL, 0.5, 0.26, 0.12, 0.27, y, 0.22)),
]);
const wheel = () => join([ring(BRASS, 0.42, 0.045, 0, 0, 0.12), cyl(DARK, 0.09, 0.2, 0, 0, 0.06, 'z', 12), ...[0, 1, 2].map((i) => spoke(BRASS, 0.82, 0.05, 0.05, i * Math.PI / 3, 0, 0, 0.12))]);
/** One half of a bar door: bars in a frame, with the lock on its meeting edge at `side` */
const gateLeaf = (side: number) => join([
  ...Array.from({ length: 8 }, (_, i) => cyl(STEEL, 0.022, 2.84, -0.52 + i * 0.148, 1.5, 0, 'y', 8)),
  ...[0.1, 1.2, 2.94].map((y) => block(DARK, 1.18, 0.1, 0.06, 0, y, 0)), ...[-1, 1].map((s) => block(DARK, 0.07, 2.92, 0.06, s * 0.56, 1.5, 0)),
  ...(side < 0 ? [block(YELLOW, 0.24, 0.34, 0.1, 0.46, 1.2, 0.02), cyl(DARK, 0.05, 0.04, 0.46, 1.24, 0.08, 'z', 12)] : []),
]);
/** The bar door's keys on their ring: far bigger than life, so they can be seen on a belt. The ring hangs from the origin. */
const keysShape = () => join([
  ring(0xf2c230, 0.075, 0.011, 0, -0.075, 0, 22),
  ...[-0.5, 0.05, 0.6].map((turn, i) => join([
    ring(0xf2c230, 0.026, 0.009, 0, -0.02, 0, 12), block(0xf2c230, 0.018, 0.15, 0.014, 0, -0.115, 0),
    ...[-0.15, -0.18].map((y) => block(0xf2c230, 0.045, 0.016, 0.013, 0.026, y, 0)),
  ]).rotateY(i * 0.5).rotateZ(turn).translate(Math.sin(turn) * 0.05, -0.145, 0)),
]);
/** The emergency release: a red lever in a striped housing. The lever's own origin is its pivot. */
const releaseBox = () => join([
  block(DARK, 0.62, 0.84, 0.06, 0, 0, 0.03), block(DARK, 0.62, 0.14, 0.06, 0, -0.51, 0.03), block(YELLOW, 0.5, 0.72, 0.05, 0, 0, 0.055),
  ...[-0.24, -0.08, 0.08, 0.24].map((y) => tinted(new THREE.BoxGeometry(0.52, 0.055, 0.012).rotateZ(0.5).scale(0.92, 1, 1).translate(0, y, 0.082), 0x20262a)),
  block(0x2b3236, 0.2, 0.5, 0.06, 0, 0, 0.1), cyl(STEEL, 0.05, 0.16, 0, 0.12, 0.15, 'x', 14),
]);
const releaseLever = () => join([block(RED, 0.05, 0.34, 0.05, 0, 0.17, 0), cyl(RED, 0.045, 0.26, 0, 0.35, 0, 'x', 14)]);
/** Links from post to post, hanging in the middle, with a padlock */
const chainShape = (width: number, droop: number) => join([
  ...Array.from({ length: 17 }, (_, i) => {
    const t = i / 16 - 0.5, y = -droop * (1 - 4 * t * t);
    return tinted(new THREE.TorusGeometry(0.05, 0.016, 5, 10).scale(1.35, 1, 1).rotateX(i % 2 ? Math.PI / 2 : 0).rotateZ(t * droop * 4).translate(t * width, y, 0.03), i % 2 ? 0xaab4b8 : 0x8d989d);
  }),
  block(BRASS, 0.17, 0.15, 0.07, 0, -droop - 0.14, 0.05), tinted(new THREE.TorusGeometry(0.055, 0.014, 5, 12).translate(0, -droop - 0.06, 0.05), 0xaab4b8),
]);
const grilleShape = (z0: number, z1: number) => join([
  ...Array.from({ length: 12 }, (_, i) => block(0x7f8b90, 0.05, 0.05, z1 - z0, -1.27 + i * 0.231, 0.03, (z0 + z1) / 2)),
  ...[0, 0.5, 1].map((t) => block(DARK, 2.76, 0.07, 0.07, 0, 0.06, z0 + 0.04 + t * (z1 - z0 - 0.08))),
]);
/** What sets the valuable bags apart from each other, on and around the duffel */
const EXTRAS: Record<string, () => THREE.BufferGeometry> = {
  'Gold bars': () => join([-1, 0, 1].map((i) => block(GOLD, 0.1, 0.06, 0.22, 0.4, 0.03, i * 0.25 * 0.6))),
  'High roller gold': () => join([...Array.from({ length: 6 }, (_, i) => block(GOLD, 0.1, 0.06, 0.2, (i % 2 ? 1 : -1) * 0.38, 0.03 + (i >> 1) * 0.062, (i >> 1) % 2 ? 0.03 : 0)),
    ...[0xff3b6b, 0x4fd8ff, 0x7dff9b].map((c, i) => tinted(new THREE.OctahedronGeometry([0.05, 0.036, 0.044][i]).rotateZ(0.6 - i * 0.8).rotateX(0.5 + i * 0.4).translate([-0.12, -0.01, 0.1][i], [0.318, 0.326, 0.312][i], [0.04, 0.075, 0.03][i]), c))]),
  // a pistol stood on its grip at each side, and two rifle stocks out of the top
  'Guns and gold': () => join([-1, 1].flatMap((side) => [
    join([block(0x23282c, 0.3, 0.07, 0.05, 0, 0.2, 0), block(0x3b4448, 0.26, 0.03, 0.052, 0.01, 0.245, 0), block(0x6b3f24, 0.08, 0.17, 0.048, -0.09, 0.085, 0), block(0x23282c, 0.07, 0.05, 0.02, 0, 0.145, 0)])
      .scale(0.85, 0.85, 0.85).rotateY(side < 0 ? Math.PI + 0.5 : -0.5).translate(side * 0.41, 0, 0.08),
    tinted(new THREE.BoxGeometry(0.4, 0.035, 0.03).rotateZ(side * 0.12).translate(side * 0.1, 0.37, side * 0.07), 0x23282c), tinted(new THREE.BoxGeometry(0.17, 0.075, 0.035).rotateZ(side * 0.12).translate(side * 0.32, 0.395, side * 0.07), 0x6b3f24),
  ])),
  'Drug bust gold': () => join(Array.from({ length: 8 }, (_, i) => [
    block(CASH, 0.1, 0.055, 0.2, (i % 2 ? 1 : -1) * 0.38, 0.03 + (i >> 1) * 0.058, 0), block(PAPER, 0.102, 0.057, 0.05, (i % 2 ? 1 : -1) * 0.38, 0.03 + (i >> 1) * 0.058, 0)]).flat()),
};

export class VaultHeistFx {
  readonly root = new THREE.Group();
  private near = false;
  private last = 0;
  private readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.25, flatShading: true });
  private readonly glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0xffc83a, emissiveIntensity: 0.25 });
  private readonly leaf = new THREE.Group();
  private readonly wheel?: THREE.Mesh;
  private readonly gates: THREE.Mesh[] = [];
  private readonly lamp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: 0xff3b2a }));
  /** Turning red lights over the outer door, on both its sides, once it has slammed */
  private readonly beacons: { lens: THREE.Mesh; beam: THREE.Mesh }[] = [];
  private readonly beaconMat = new THREE.MeshBasicMaterial({ color: 0x5a1410 });
  private readonly beamMat = new THREE.MeshBasicMaterial({ color: 0xff3a22, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
  private readonly lever?: THREE.Mesh;
  /** They go from red to green as the release's motor draws the bolts */
  private readonly dots: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly keys: THREE.Mesh;
  private readonly drillAt = new Map<DoorId, { x: number; y: number; z: number; yaw: number }>();
  private readonly alarm = new AlarmRig();
  private readonly breaker = new BreakerRig();
  private readonly chain = new THREE.Group();
  private readonly grille = new THREE.Group();
  private readonly drill = new DrillRig();
  private readonly case = piece('case');
  private readonly jammer = new JammerRig();
  private held = false;
  /** Where it stands, or last stood */
  private jamAt: Vec3 = { x: 0, y: 0, z: 0 };
  private calls = 0;
  private warming = false;
  private readonly shelf: THREE.Group[];
  private readonly loose = new Map<number, THREE.Group>();
  private readonly signs: { door: DoorState; sign: THREE.Group }[];
  private heard?: ReturnType<VaultHeistFx['facts']>;
  private readonly next = { bell: 0, beep: 0, jam: 0 };

  constructor(private readonly job: VaultRobbery, doors: readonly DoorState[], private readonly playSfx: (id: string, volume?: number) => void = () => {}, private readonly drillVoice: DrillVoice = () => {}) {
    const { store, id, vaultDoor, gate } = job, { places, def } = store;
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material = this.solid) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    this.keys = mesh(keysShape(), this.glow);
    this.signs = closedSigns(doors, def.buildingId).filter(({ door }) => door.def.id.startsWith(`${def.buildingId}_door_`));
    for (const { sign } of this.signs) this.root.add(sign);
    this.shelf = def.loot.map((_, i) => this.bagModel(i));
    // the wall's painted stripe stands proud of it, so the box sits on a plate of its own
    this.alarm.root.add(mesh(block(DARK, 0.42, 0.56, 0.05, 0, 0, -0.025)));
    this.root.add(this.keys, this.alarm.root, this.breaker.root, this.chain, this.grille, this.drill.root, this.jammer.root, this.case, this.lamp, ...this.shelf);
    if (places && gate) {
      if (vaultDoor) {
        const { x, z } = vaultDoor.def, y = vaultDoor.def.baseY;
        this.leaf.position.set(x + BLAST_DOOR.hingeX, y, z - BLAST_DOOR.hingeOut);
        this.wheel = mesh(wheel());
        this.wheel.position.set(LEAF.mid, LEAF.high, 0.3);
        this.leaf.add(mesh(blastLeaf()), this.wheel);
        // the hinge itself: a thick barrel held to the frame's corner by two plates
        this.root.add(this.leaf, mesh(join([
          cyl(BRASS, 0.12, 2.8, x + BLAST_DOOR.hingeX + 0.06, 1.55, z - BLAST_DOOR.hingeOut - 0.02, 'y', 14),
          ...[0.7, 2.4].map((h) => block(STEEL, 0.3, 0.34, 0.14, x + 1.28, h, z - 0.32)),
          ...[-0.38, 0.95].map((out) => cyl(DARK, 0.15, 0.08, x, 3.45, z + out, 'y', 16)),
        ])));
        const beam = new THREE.ConeGeometry(0.3, 1.5, 14, 1, true).rotateZ(Math.PI / 2).translate(-0.75, 0, 0);
        for (const out of [-0.38, 0.95]) {
          const lens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.beaconMat), light = new THREE.Mesh(beam, this.beamMat);
          lens.position.set(x, 3.49, z + out);
          light.position.set(x, 3.56, z + out);
          this.beacons.push({ lens, beam: light });
          this.root.add(lens, light);
        }
      }
      const { release } = places;
      if (release) {
        const box = new THREE.Group();
        box.position.set(release.x, release.y + 1.22, release.z);
        box.rotation.y = release.yaw;
        this.lever = mesh(releaseLever());
        this.lever.position.set(0, 0.12, 0.17);
        for (let i = 0; i < 5; i++) {
          const dot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.02), new THREE.MeshBasicMaterial());
          dot.position.set(-0.2 + i * 0.1, -0.51, 0.075);
          this.dots.push(dot);
        }
        const label = board(0.86, 0.3, 256);
        label.write('EMERGENCY RELEASE\nPULL TO OPEN FROM INSIDE', '#fff6e0', '#b3201a');
        label.mesh.position.set(0, 0.8, 0.075);
        box.add(mesh(releaseBox()), this.lever, label.mesh, ...this.dots);
        this.root.add(box);
      }
      const { x, z, nx, nz, width } = gate.def, turn = Math.atan2(nx, nz);
      this.gates = [-1, 1].map((side) => mesh(gateLeaf(side).scale(width / 2.4, 1, 1)));
      for (const g of this.gates) { g.rotation.y = turn; this.root.add(g); }
      // the rail they run on, behind the bars
      // (the casino's runs the length of its fixed bars; the cage's stops at the door frame, clear of the mesh)
      const { x0, x1 } = VAULT_BARS, [long, off] = id === 'casino' ? [x1 - x0, GATE_X - (x0 + x1) / 2] : [width, 0];
      const rail = mesh(join([block(DARK, long, 0.1, 0.12, off, 3.07, -0.14), block(DARK, long, 0.02, 0.1, off, 0.075, -0.14)]));
      rail.position.set(x, 0, z);
      rail.rotation.y = turn;
      this.root.add(rail);
      this.lamp.position.set(x + nx * 0.13, id === 'casino' ? 3.16 : 3.3, z + nz * 0.13);
      this.lamp.rotation.y = turn;
      // the drill's bit meets each door at chest height, off a stand
      this.drill.root.add(mesh(join([block(YELLOW, 0.44, 0.05, 0.4, 0, -0.01, 0), ...[-0.18, 0.18].flatMap((sx) => [-0.16, 0.16].map((sz) => block(DARK, 0.045, 0.84, 0.045, sx, -0.44, sz))), block(DARK, 0.4, 0.04, 0.36, 0, -0.6, 0)])));
      this.drillAt.set('gate', { x: x + nx * 0.36, y: 0.86, z: z + nz * 0.36, yaw: turn + Math.PI });
      const { outer } = places.locks;
      if (outer) this.drillAt.set('outer', { x: outer.x + Math.sin(outer.yaw) * 0.52, y: 0.86, z: outer.z + Math.cos(outer.yaw) * 0.52, yaw: outer.yaw + Math.PI });
      const { roof } = places.chains;
      const [z0, z1] = id === 'casino' ? [-1.16, 1.42] : [-1.42, 1.18];
      this.grille.add(mesh(grilleShape(z0, z1)));
      this.grille.position.set(roof.x, roof.y + 0.61, roof.z);
      const lock2 = mesh(chainShape(1.5, 0.12));
      if (id === 'casino') { // its sign hides the grille's edge: the chain lies across the top
        lock2.position.set(0, 0.1, 0.35);
        lock2.rotation.x = -Math.PI / 2;
        lock2.scale.setScalar(1.5);
      } else {
        lock2.position.set(0, 0.02, z0 - 0.03);
        lock2.rotation.y = Math.PI;
      }
      this.grille.add(lock2);
      this.chain.add(mesh(chainShape(1.5, 0.16)));
    }
    holdStill(this.root, () => this.near);
  }

  /** A bag as it stands on its shelf: the one you then carry, with something of what is in it on show */
  private bagModel(i: number): THREE.Group {
    const def = this.job.store.loot(i), holder = new THREE.Group();
    const { root, bounds } = createItemRig({ kind: def.heavy ? 'vault_duffel' : 'jewelry_bag' });
    root.scale.setScalar(def.heavy ? 0.82 : 1);
    root.position.y = -bounds.min.y * root.scale.y;
    holder.add(root);
    const extra = EXTRAS[def.name];
    if (extra) holder.add(new THREE.Mesh(extra(), this.solid));
    return holder;
  }

  private facts() {
    const s = this.job.state;
    return { visit: s.visit, key: s.key, chain: s.chainOff, open: s.gate.open, way: s.outer?.way, slammed: s.outer ? s.outer.slam !== null : false, pulling: s.outer ? s.outer.release !== null : false, raided: Boolean(s.outer?.raided), taken: s.taken.filter(Boolean).length, parts: Boolean(s.partsTaken), stage: this.job.store.stage as string, charged: s.alarm.charged ?? 0, bags: s.bags.length, drill: Boolean(s.drill), jammed: Boolean(s.drill?.jammed),
      tied: s.crew.filter((n) => n.pose === 'tied').length };
  }

  update(time: number, me: AgentState, agents: readonly AgentState[]): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    const { store, state: s, vaultDoor, gate } = this.job, { places } = store;
    if (!places || !gate) return;
    const far = (p: Vec3) => Math.hypot(p.x - me.pos.x, (p.y - me.pos.y) * 1.5, p.z - me.pos.z);
    this.near = this.root.visible = far(places.center) < NEAR;
    const play = (id: string, at: Vec3, reach = 30, loud = 1) => { const v = 1 - far(at) / reach; if (v > 0) this.playSfx(id, v * v * loud); };
    this.sounds(time, play, far);
    if (!this.near) return;
    const ease = 1 - Math.exp(-dt * 4), { plan, outer } = s, shut = s.closed > 0;

    if (vaultDoor) {
      this.leaf.rotation.y = BLAST_DOOR.shut + (BLAST_DOOR.open - BLAST_DOOR.shut) * vaultDoor.open;
      if (this.wheel) this.wheel.rotation.z = -vaultDoor.open * 5;
    }
    const lit = store.outerShut && outer!.slam !== null;
    this.beaconMat.color.setHex(lit ? (time % 0.5 < 0.34 ? 0xff4a30 : 0xc0281e) : 0x5a1410);
    this.beacons.forEach(({ beam }, i) => { beam.visible = lit; beam.rotation.y = time * 6 + i * 2; });
    const pulled = outer ? outer.release !== null : false, drawn = pulled ? outer!.release! / VAULT.releaseSec : 0;
    if (this.lever) this.lever.rotation.x += ((pulled ? 2.5 : 0.25) - this.lever.rotation.x) * ease;
    this.dots.forEach((dot, i) => dot.material.color.setHex(drawn >= (i + 1) / 5 ? 0x4dff88 : pulled && drawn >= i / 5 && time % 0.6 < 0.3 ? 0xffc83a : 0x7a1c14));
    const { def } = gate, along = def.width * (0.25 + 0.5 * gate.open);
    this.gates.forEach((g, i) => { const side = i ? 1 : -1; g.position.set(def.x - def.nx * 0.14 + def.nz * side * along, def.baseY, def.z - def.nz * 0.14 - def.nx * side * along); });
    (this.lamp.material as THREE.MeshBasicMaterial).color.setHex(s.gate.open ? 0x4dff88 : 0xff3b2a);

    this.glow.emissiveIntensity = 0.3 + 0.25 * Math.sin(time * 3);
    const keeper = plan.keeper ? agents.find((a) => a.id === plan.keeper) : undefined;
    this.keys.visible = Boolean(keeper) && !s.key && !shut;
    if (keeper?.alive && keeper.pose !== 'tied') { // hanging from the belt, a little behind
      const [sin, cos] = [Math.sin(keeper.yaw), Math.cos(keeper.yaw)];
      this.keys.position.set(keeper.pos.x - cos * 0.27 - sin * 0.06, keeper.pos.y + 0.98, keeper.pos.z + sin * 0.27 - cos * 0.06);
      this.keys.rotation.set(0, keeper.yaw - Math.PI / 2, 0, 'YXZ');
    } else if (keeper) { // on the floor in front of them
      this.keys.position.set(keeper.pos.x + Math.sin(keeper.yaw) * 0.55, keeper.pos.y + 0.07, keeper.pos.z + Math.cos(keeper.yaw) * 0.55);
      this.keys.rotation.set(-Math.PI / 2, 0, keeper.yaw);
    }
    this.breaker.update(time, dt, places.breaker, s.breaker, (id) => play(id, places.breaker, 26));
    const box = places.alarms[plan.alarm];
    this.alarm.update(time, dt, { ...box, x: box.x + Math.sin(box.yaw) * 0.04, z: box.z + Math.cos(box.yaw) * 0.04 }, s.seed, store.def.id, s.alarm, store.ringing || store.stage === 'alarm_delay', (id, loud) => play(id, box, 12, loud));

    const chained = store.def.chains[plan.chained].doorId, way = chained && this.signs.find((d) => d.door.def.id === chained)?.door;
    this.chain.visible = Boolean(store.chainOn && way && Math.abs(way.open) < 0.2);
    if (way) {
      this.chain.position.set(way.def.x + way.def.nx * 0.2, way.def.baseY + 1.2, way.def.z + way.def.nz * 0.2);
      this.chain.rotation.y = Math.atan2(way.def.nx, way.def.nz);
    }
    this.grille.visible = this.job.hatchShut;
    for (const { sign } of this.signs) sign.visible = shut;

    this.shelf.forEach((g, i) => {
      g.visible = !s.taken[i] && !shut;
      const at = store.shelf(i);
      g.position.set(at.x, at.y, at.z);
      g.rotation.y = at.yaw;
    });
    const { caseShelf } = store;
    this.case.visible = !s.partsTaken && !shut;
    this.case.position.set(caseShelf.x, caseShelf.y, caseShelf.z);
    this.case.rotation.y = caseShelf.yaw;
    for (const [id, g] of this.loose) if (!s.bags.some((b) => b.id === id)) { this.root.remove(g); this.loose.delete(id); }
    for (const b of s.bags) {
      let g = this.loose.get(b.id);
      if (!g) {
        this.loose.set(b.id, g = this.bagModel(b.loot));
        g.rotation.y = b.id * 2.1;
        this.root.add(g);
      }
      g.position.set(b.pos.x, b.pos.y, b.pos.z);
    }
    const at = s.drill && this.drillAt.get(s.drill.on);
    if (at) {
      this.drill.root.position.set(at.x, at.y, at.z);
      this.drill.root.rotation.y = at.yaw;
    }
    this.jammer.update(time, s.alarm.jam);
    this.drill.update(time, dt, s.drill, store.drillLeft);
  }

  private sounds(time: number, play: (id: string, at: Vec3, reach?: number, loud?: number) => void, far: (p: Vec3) => number): void {
    const now = this.facts(), was = this.heard, { store, state: s } = this.job, places = store.places!, lock = places.locks.gate, outer = places.locks.outer ?? lock, drill = s.drill ? places.locks[s.drill.on]! : lock;
    this.heard = now;
    const shutNow = s.closed > 0;
    if (!was || was.visit !== now.visit) return; // joined or restocked: nothing just happened
    if (now.key && !was.key) play('gem_take', s.crew.find((n) => n.id === s.plan.keeper)?.pos ?? lock, 14);
    if (now.chain && !was.chain) play('gem_snip', places.chains[s.plan.chained], 18);
    if (now.parts && !was.parts) play('gem_take', store.caseShelf, 18);
    if (now.taken > was.taken || now.bags < was.bags && now.open) play('gem_bag', lock, 22);
    if (now.drill && !was.drill) play('gem_drill_fit', drill, 18);
    if (now.jammed && !was.jammed && !drillRates(s.drill?.part).quietJam) play('gem_drill_jam', drill, 45);
    if (now.open !== was.open) play(now.open ? 'gem_safe_open' : 'gem_safe_shut', lock, 32);
    if (now.slammed && !was.slammed) { // steel on steel, through the whole building
      play('gem_safe_shut', outer, 120, 1.6);
      play('cargo_thud', outer, 120, 1.6);
    } else if (now.way !== was.way && !shutNow) play(now.way === 'shut' ? 'gem_safe_shut' : 'gem_safe_open', outer, 32);
    if (now.pulling && !was.pulling) play('gem_drill_fit', places.release ?? lock, 20);
    if (now.raided && !was.raided) {
      play('gem_glass', outer, 60, 1.4);
      play('cargo_thud', outer, 80, 1.6);
    }
    if (now.tied > was.tied) play('gem_tie', s.crew.find((n) => n.pose === 'tied')!.pos, 10);
    const every = (key: 'bell' | 'beep' | 'jam', sec: number, go: () => void) => {
      if (time < this.next[key] && this.next[key] - time <= sec) return;
      this.next[key] = time + sec;
      go();
    };
    const running = s.drill && !s.drill.jammed ? s.drill : null;
    this.drillVoice(running && drillTone(running), running ? 0.8 * Math.max(0, 1 - far(drill) / (40 * drillHeard(running))) ** 2 : 0);
    const jam = s.alarm.jam, holding = jamOn(s.alarm);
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
    if (store.ringing) every('bell', 2, () => play('gem_bell', places.center, 110, 0.8));
    else if (store.stage === 'alarm_delay') every('beep', 1, () => play('gem_beep', places.center, 40));
    else if (now.pulling && now.way === 'shut') every('beep', 1, () => play('gem_beep', places.release ?? lock, 14));
  }
}

export const createVaultHeistFx = (vaults: VaultRobberies, doors: readonly DoorState[], play: (id: string, volume?: number) => void, drillVoice: () => DrillVoice, screen: HTMLElement): { root: THREE.Group; update: VaultHeistFx['update'] } => {
  const root = new THREE.Group(), all = vaults.all.map((job) => new VaultHeistFx(job, doors, play, drillVoice())), white = document.createElement('div');
  root.add(...all.map((fx) => fx.root));
  white.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:#fff;opacity:0;z-index:30';
  screen.append(white);
  return { root, update: (...args) => {
    for (const fx of all) fx.update(...args);
    white.style.opacity = String(Math.min(1, vaults.flash * 2.2));
  } };
};
