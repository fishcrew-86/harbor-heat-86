import * as THREE from 'three';
import partsUrl from '../../assets/models/benchParts.glb?url';
import type { PartId } from '../data/benchParts';
import type { JamState } from '../sim/jammer';
import { jamOn } from '../sim/jammer';
import { prop } from './heistModel';

/** The jammer and the Cyber Bench's parts as you see them (#24), built by art/baku/benchParts.js */
export type Piece = PartId | 'jammer' | 'lamp' | 'scrap' | 'precision' | 'case';
const GHOST = new THREE.MeshBasicMaterial({ color: 0x2a2c46 });

/** One piece of the model, standing at its own origin. `ghost`: only its shape, for one you don't have. */
export function piece(name: Piece, ghost = false): THREE.Group {
  return prop(partsUrl, (model) => {
    for (const child of [...model.children]) if (child.name !== name) model.remove(child);
    if (ghost) model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = GHOST;
      o.castShadow = false;
    });
  });
}

/** Where each part sits on its tool, in the tool's own space */
export const MOUNTS: Record<PartId, readonly [number, number, number]> = {
  drill_quiet_1: [0, 0.205, -0.085], drill_quiet_2: [0, 0.18, -0.06], drill_fast_1: [0.28, 0.37, 0.01], drill_fast_2: [0, 0.22, 0.025],
  jam_long_1: [0.255, 0, 0], jam_long_2: [0.33, 0, 0], jam_repeat_1: [-0.245, 0, 0], jam_repeat_2: [-0.29, 0, 0],
  drill_quiet_3: [0, 0.18, -0.06], drill_fast_3: [0, 0.22, 0.025], jam_long_3: [0.35, 0, 0], jam_repeat_3: [-0.31, 0, 0],
};

/** What is fitted in a tool: hang `root` on the tool */
export class FittedPart {
  readonly root = new THREE.Group();
  private shown: PartId | undefined;
  set(part: PartId | undefined): void {
    if (part === this.shown) return;
    this.shown = part;
    this.root.clear();
    if (!part) return;
    const g = piece(part);
    g.position.set(...MOUNTS[part]);
    this.root.add(g);
  }
}

const AMBER = 0xffa52e, MINT = 0x59ffb0, DEAD = 0x3a3027;
/** The Alarm Jammer standing somewhere. Its lamp blinks amber while it starts, burns green while it holds, and is dark after. */
export class JammerRig {
  readonly root = new THREE.Group();
  private readonly part = new FittedPart();
  private readonly lamp = new THREE.MeshBasicMaterial({ color: DEAD });
  private readonly wave = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: MINT, transparent: true, depthWrite: false }));

  constructor() {
    this.root.add(piece('jammer'), this.part.root, this.lampHolder, this.wave);
    this.wave.position.y = 0.03;
  }
  private readonly lampHolder = piece('lamp');

  update(time: number, jam: JamState | null | undefined): void {
    this.root.visible = Boolean(jam);
    if (!jam) return;
    this.root.position.set(jam.pos.x, jam.pos.y, jam.pos.z);
    this.show(time, jam.part, jamOn({ jam }) ? 'on' : jam.on > 0 ? 'warm' : 'off');
  }

  show(time: number, part: PartId | undefined, lit: 'on' | 'warm' | 'off'): void {
    this.part.set(part);
    this.lampHolder.traverse((o) => { if (o instanceof THREE.Mesh) o.material = this.lamp; });
    this.lamp.color.setHex(lit === 'on' ? MINT : lit === 'warm' && time % 0.5 < 0.25 ? AMBER : DEAD);
    const t = (time * 0.7) % 1;
    this.wave.visible = lit === 'on';
    this.wave.scale.setScalar(0.3 + t * 1.5);
    (this.wave.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - t);
  }
}
