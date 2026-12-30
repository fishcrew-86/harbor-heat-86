import * as THREE from 'three';
import { BLAST_DOOR, VAULT } from '../data/vaultHeist';
import type { AgentState, Vec3 } from '../data/types';
import type { DoorState } from '../sim/doors';
import type { VaultRobbery } from '../sim/vaultRobbery';
import { createItemRig } from './entityMeshes';
import { AlarmRig, block, board, closedSigns, DrillRig, join, tinted } from './heistRigs';
import { holdStill } from './nearDetail';

/**
 * What a robbery of the casino's vault or the precinct's evidence cage changes, drawn and heard from its shared state: the
 * vault door, the keycard, the alarm box, tonight's chain, the bags on the shelves, the drill and the CLOSED signs.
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
/** One half of the evidence cage's gate: bars in a frame, with the lock on its meeting edge at `side` */
const gateLeaf = (side: number) => join([
  ...Array.from({ length: 8 }, (_, i) => cyl(STEEL, 0.022, 2.84, -0.52 + i * 0.148, 1.5, 0, 'y', 8)),
  ...[0.1, 1.2, 2.94].map((y) => block(DARK, 1.18, 0.1, 0.06, 0, y, 0)), ...[-1, 1].map((s) => block(DARK, 0.07, 2.92, 0.06, s * 0.56, 1.5, 0)),
  ...(side < 0 ? [block(YELLOW, 0.24, 0.34, 0.1, 0.46, 1.2, 0.02), cyl(DARK, 0.05, 0.04, 0.46, 1.24, 0.08, 'z', 12)] : []),
]);
/** The vault keycard on its cord: far bigger than life, so it can be found */
const cardShape = () => join([
  block(0xf2c230, 0.2, 0.014, 0.13, 0, 0.012, 0), block(0x1b2430, 0.2, 0.003, 0.03, 0, 0.021, -0.035), block(0xf6f1e4, 0.06, 0.003, 0.05, -0.055, 0.021, 0.025),
  tinted(new THREE.TorusGeometry(0.12, 0.008, 5, 22).rotateX(Math.PI / 2).scale(1.2, 1, 0.8).translate(0.2, 0.012, 0.02), RED),
]);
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
  private readonly clock = board(1.5, 0.34, 512);
  private readonly card: THREE.Mesh;
  private readonly alarm = new AlarmRig(this.solid);
  private readonly chain = new THREE.Group();
  private readonly grille = new THREE.Group();
  private readonly drill = new DrillRig();
  private readonly shelf: THREE.Group[];
  private readonly loose = new Map<number, THREE.Group>();
  private readonly signs: { door: DoorState; sign: THREE.Group }[];
  private heard?: ReturnType<VaultHeistFx['facts']>;
  private readonly next = { drill: 0, bell: 0, beep: 0 };

  constructor(private readonly job: VaultRobbery, doors: readonly DoorState[], private readonly playSfx: (id: string, volume?: number) => void = () => {}) {
    const { store, id, vaultDoor } = job, { places, def } = store;
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material = this.solid) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    this.card = mesh(cardShape(), this.glow);
    this.signs = closedSigns(doors, def.buildingId).filter(({ door }) => door.def.id.startsWith(`${def.buildingId}_door_`));
    for (const { sign } of this.signs) this.root.add(sign);
    this.shelf = def.loot.map((_, i) => this.bagModel(i));
    // the wall's painted stripe stands proud of it, so the box sits on a plate of its own
    this.alarm.root.add(mesh(block(DARK, 0.42, 0.56, 0.05, 0, 0, -0.025)));
    this.root.add(this.card, this.alarm.root, this.chain, this.grille, this.drill.root, this.clock.mesh, this.lamp, ...this.shelf);
    if (places && vaultDoor) {
      const { x, z } = vaultDoor.def, y = vaultDoor.def.baseY;
      if (id === 'casino') {
        this.leaf.position.set(x + BLAST_DOOR.hingeX, y, z - BLAST_DOOR.hingeOut);
        this.wheel = mesh(wheel());
        this.wheel.position.set(LEAF.mid, LEAF.high, 0.3);
        this.leaf.add(mesh(blastLeaf()), this.wheel);
        // the hinge itself: a thick barrel held to the frame's corner by two plates, and the card reader on the other side
        const fixed = mesh(join([
          cyl(BRASS, 0.12, 2.8, x + BLAST_DOOR.hingeX + 0.06, 1.55, z - BLAST_DOOR.hingeOut - 0.02, 'y', 14),
          ...[0.7, 2.4].map((h) => block(STEEL, 0.3, 0.34, 0.14, x + 1.28, h, z - 0.32)),
          block(0x20262a, 0.22, 0.34, 0.08, x - 1.5, 1.35, z - 0.27), block(0x9fb4b8, 0.15, 0.08, 0.01, x - 1.5, 1.42, z - 0.315), block(YELLOW, 0.16, 0.025, 0.012, x - 1.5, 1.28, z - 0.315),
        ]));
        this.root.add(this.leaf, fixed);
        this.lamp.position.set(x - 1.5, 1.48, z - 0.305);
        this.clock.mesh.position.set(x, 3.66, z - 0.24);
        this.clock.mesh.rotation.y = Math.PI;
      } else {
        this.gates = [-1, 1].map((s) => mesh(gateLeaf(s)));
        for (const g of this.gates) { g.rotation.y = Math.PI / 2; this.root.add(g); }
        // the rail they run on, inside the wire
        this.root.add(mesh(join([block(DARK, 0.12, 0.1, 4.9, x - 0.14, 3.07, z), block(DARK, 0.1, 0.02, 4.9, x - 0.14, 0.075, z)])));
        this.lamp.position.set(x + 0.13, 3.3, z);
        this.lamp.rotation.y = Math.PI / 2;
        this.clock.mesh.position.set(x + 0.1, 3.98, z);
        this.clock.mesh.rotation.y = Math.PI / 2;
      }
      // the drill's bit meets the door at chest height, off a stand
      const { lock } = places, out = id === 'casino' ? 0.52 : 0.4;
      this.drill.root.add(mesh(join([block(YELLOW, 0.44, 0.05, 0.4, 0, -0.01, 0), ...[-0.18, 0.18].flatMap((sx) => [-0.16, 0.16].map((sz) => block(DARK, 0.045, 0.84, 0.045, sx, -0.44, sz))), block(DARK, 0.4, 0.04, 0.36, 0, -0.6, 0)])));
      this.drill.root.position.set(lock.x + Math.sin(lock.yaw) * out, lock.y + 0.86, lock.z + Math.cos(lock.yaw) * out);
      if (id === 'lockup') this.drill.root.position.x = x + 0.36;
      this.drill.root.rotation.y = lock.yaw + Math.PI;
      const { roof } = places.chains;
      const [z0, z1] = id === 'casino' ? [-1.16, 1.42] : [-1.42, 1.18];
      this.grille.add(mesh(grilleShape(z0, z1)));
      this.grille.position.set(roof.x, roof.y + 0.61, roof.z);
      const lock2 = mesh(chainShape(1.5, 0.12));
      lock2.position.set(0, 0.02, id === 'casino' ? z1 + 0.03 : z0 - 0.03);
      if (id !== 'casino') lock2.rotation.y = Math.PI;
      this.grille.add(lock2);
      // a board you see as you come up, so the raised lid is not taken for an open hatch
      const warn = id === 'casino' ? board(1.5, 0.42, 256) : board(2.2, 0.62, 256);
      warn.write('CHAINED TONIGHT', id === 'casino' ? '#fff6e0' : '#c9bfa6', id === 'casino' ? '#7a2018' : '#5c1812');
      if (id === 'casino') {
        warn.mesh.position.set(0, 0.82, z1 + 0.05);
        this.grille.add(mesh(join([block(DARK, 1.56, 0.48, 0.05, 0, 0.82, z1), ...[-0.6, 0.6].map((x0) => block(DARK, 0.06, 0.7, 0.05, x0, 0.4, z1))])));
      } else {
        warn.mesh.position.set(0, 1.29, -1.78); // on the back of the ROOF HATCH sign, which stands in front of this edge
        warn.mesh.rotation.y = Math.PI;
      }
      this.grille.add(warn.mesh);
      const note = board(1.1, 0.34, 256);
      note.write('CHAINED TONIGHT', '#fff6e0', '#7a2018');
      note.mesh.position.set(0, 1.86, 0.02);
      this.chain.add(mesh(chainShape(1.5, 0.16)), note.mesh);
      note.mesh.position.y = 0.72;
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
    return { visit: s.visit, card: s.card, chain: s.chainOff, open: s.door.open, taken: s.taken.filter(Boolean).length, bags: s.bags.length, drill: Boolean(s.drill), jammed: Boolean(s.drill?.jammed),
      cut: s.alarm.cut, tied: s.crew.filter((n) => n.pose === 'tied').length };
  }

  update(time: number, me: AgentState, agents: readonly AgentState[]): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    const { store, state: s, vaultDoor } = this.job, { places } = store;
    if (!places || !vaultDoor) return;
    const far = (p: Vec3) => Math.hypot(p.x - me.pos.x, (p.y - me.pos.y) * 1.5, p.z - me.pos.z);
    this.near = this.root.visible = far(places.center) < NEAR;
    this.sounds(time, (id, at, reach = 30, loud = 1) => { const v = 1 - far(at) / reach; if (v > 0) this.playSfx(id, v * v * loud); });
    if (!this.near) return;
    const ease = 1 - Math.exp(-dt * 4), { plan, door } = s, shut = s.closed > 0;

    const { open, def } = vaultDoor;
    this.leaf.rotation.y = BLAST_DOOR.shut + (BLAST_DOOR.open - BLAST_DOOR.shut) * open;
    if (this.wheel) this.wheel.rotation.z = -open * 5;
    this.gates.forEach((g, i) => g.position.set(def.x - 0.14, def.baseY, def.z + (i ? -1 : 1) * def.width * (0.25 + 0.5 * open)));
    const live = s.card && !door.sealed;
    (this.lamp.material as THREE.MeshBasicMaterial).color.setHex(door.open || live ? 0x4dff88 : 0xff3b2a);
    const left = door.left === null ? 0 : Math.ceil(door.left);
    if (door.left !== null) this.clock.write(`SHUTS IN ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, left <= 15 && time % 0.6 < 0.3 ? '#ffd0c0' : '#ff5040', '#10181a');
    else if (door.open) this.clock.write('OPEN', '#7dff9b', '#10181a');
    else this.clock.write(door.sealed ? 'TIME LOCK' : 'LOCKED', '#ffb84a', '#10181a');

    this.card.visible = !s.card && !shut;
    this.glow.emissiveIntensity = 0.3 + 0.25 * Math.sin(time * 3);
    const holder = plan.holder ? agents.find((a) => a.id === plan.holder) : undefined;
    this.card.scale.setScalar(1);
    if (plan.card >= 0) {
      const at = places.cards[plan.card];
      this.card.position.set(at.x, at.y, at.z);
      this.card.rotation.set(0, at.yaw + 0.4, 0);
    } else if (!holder) this.card.visible = false;
    else if (holder.alive && holder.pose !== 'tied') { // hanging from the belt, a little behind
      this.card.scale.setScalar(0.75);
      const [sin, cos] = [Math.sin(holder.yaw), Math.cos(holder.yaw)];
      this.card.position.set(holder.pos.x - cos * 0.25 - sin * 0.06, holder.pos.y + 0.74, holder.pos.z + sin * 0.25 - cos * 0.06);
      this.card.rotation.set(0, holder.yaw - Math.PI / 2, Math.PI / 2, 'YXZ');
    } else {
      this.card.position.set(holder.pos.x + Math.sin(holder.yaw) * 0.55, holder.pos.y + 0.07, holder.pos.z + Math.cos(holder.yaw) * 0.55);
      this.card.rotation.set(0, holder.yaw, 0);
    }
    const box = places.alarms[plan.alarm];
    this.alarm.update(time, ease, { ...box, x: box.x + Math.sin(box.yaw) * 0.04, z: box.z + Math.cos(box.yaw) * 0.04 }, s.alarm.cut, store.ringing || store.stage === 'alarm_delay');

    const chained = store.def.chains[plan.chained].doorId, outer = chained && this.signs.find((d) => d.door.def.id === chained)?.door;
    this.chain.visible = Boolean(store.chainOn && outer && Math.abs(outer.open) < 0.2);
    if (outer) {
      this.chain.position.set(outer.def.x + outer.def.nx * 0.2, outer.def.baseY + 1.2, outer.def.z + outer.def.nz * 0.2);
      this.chain.rotation.y = Math.atan2(outer.def.nx, outer.def.nz);
    }
    this.grille.visible = this.job.hatchShut;
    for (const { sign } of this.signs) sign.visible = shut;

    this.shelf.forEach((g, i) => {
      g.visible = !s.taken[i] && !shut;
      const at = store.shelf(i);
      g.position.set(at.x, at.y, at.z);
      g.rotation.y = at.yaw;
    });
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
    this.drill.update(time, dt, s.drill, Math.max(0, Math.ceil(VAULT.drillSec - door.drilled)));
  }

  private sounds(time: number, play: (id: string, at: Vec3, reach?: number, loud?: number) => void): void {
    const now = this.facts(), was = this.heard, { store, state: s } = this.job, places = store.places!, { lock } = places;
    this.heard = now;
    if (!was || was.visit !== now.visit) return; // joined or restocked: nothing just happened
    if (now.card && !was.card) play('gem_take', s.plan.card >= 0 ? places.cards[s.plan.card] : s.crew.find((n) => n.id === s.plan.holder)?.pos ?? lock, 14);
    if (now.chain && !was.chain) play('gem_snip', places.chains[s.plan.chained], 18);
    if (now.taken > was.taken || now.bags < was.bags && now.open) play('gem_bag', lock, 22);
    if (now.drill && !was.drill) play('gem_drill_fit', lock, 18);
    if (now.jammed && !was.jammed) play('gem_drill_jam', lock, 45);
    if (now.open !== was.open) play(now.open ? 'gem_safe_open' : 'gem_safe_shut', lock, 32);
    if (now.cut && !was.cut) play('gem_snip', places.alarms[s.plan.alarm], 12);
    if (now.tied > was.tied) play('gem_tie', s.crew.find((n) => n.pose === 'tied')!.pos, 10);
    const every = (key: 'drill' | 'bell' | 'beep', sec: number, go: () => void) => {
      if (time < this.next[key] && this.next[key] - time <= sec) return;
      this.next[key] = time + sec;
      go();
    };
    if (now.drill && !now.jammed) every('drill', 2, () => play('gem_drill', lock, 40, 0.8));
    if (store.ringing) every('bell', 2, () => play('gem_bell', places.center, 110, 0.8));
    else if (store.stage === 'alarm_delay') every('beep', 1, () => play('gem_beep', places.center, 40));
    if (s.door.left !== null && s.door.left < 15) every('beep', 1, () => play('gem_beep', lock, 30));
  }
}

export const createVaultHeistFx = (jobs: readonly VaultRobbery[], doors: readonly DoorState[], play: (id: string, volume?: number) => void): { root: THREE.Group; update: VaultHeistFx['update'] } => {
  const root = new THREE.Group(), all = jobs.map((job) => new VaultHeistFx(job, doors, play));
  root.add(...all.map((fx) => fx.root));
  return { root, update: (...args) => { for (const fx of all) fx.update(...args); } };
};
