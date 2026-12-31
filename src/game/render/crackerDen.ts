import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { findPlacement } from '../data/sites';
import type { CityConfig, LockedCrateKind, Vec3 } from '../data/types';
import { artMaterial, artParts, hasArt } from './artModels';
import { createAgentRig } from './entityMeshes';
import { CRATE_MODELS, markCrate } from './lockedCrateMesh';
import { nearOnly } from './nearDetail';
import { belowMaterial } from './tunnelArt';

/**
 * The Cracker (#15) in his den off the north line, both modelled in art/baku/cracker.js. Everything is in his frame: he
 * looks along +z over a bench a metre in front of him, at the customer. The bench is solid because a tunnel table is
 * there (data/tunnelNetwork.ts), drawn as his own; the rest is out of reach behind it.
 */
const BENCH_TOP = 0.8;
const AT = new THREE.Vector3(0.5, 0, 0.22);
/** Where the crate he is opening sits, from its base */
export const WORK_AT = new THREE.Vector3(0.5, BENCH_TOP + 0.013, 0.98);

/** Waiting their turn, his mark to the customer: kind, x, y, z, turn */
const WAITING: readonly (readonly [LockedCrateKind, number, number, number, number])[] = [
  ['crate_dockside', -1.75, 0, 0.75, 1.75], ['crate_syndicate', -1.75, 0.515, 0.75, 1.4], ['crate_dockside', -2.1, 0, -0.15, 1.5], ['crate_vault', 1.8, 0, 0.7, -1.7],
];

/** What stands and hangs round him, each its own `ck_den_*` model */
const THINGS = ['bench', 'benchtop', 'tools', 'locks', 'safe', 'chest', 'floor'] as const;

export function dressCrackerDen(city: CityConfig): THREE.Group {
  const root = nearOnly(new THREE.Group(), 45);
  const spot = findPlacement(city.sites, city.placements.cracker)?.node;
  if (!spot || !hasArt('ck_den_bench')) return root;
  root.position.set(spot.x, spot.baseY, spot.z);
  root.rotation.y = spot.yaw ?? 0;
  const solid: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
  const put = (model: string, x = 0, y = 0, z = 0, turn = 0, up = 0, back = 0) => {
    const at = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z).multiply(new THREE.Matrix4().makeTranslation(0, up, back));
    for (const { geometry, finish } of artParts(model)) (finish === 'glow' ? glow : solid).push(geometry.clone().applyMatrix4(at));
  };
  for (const thing of THINGS) put(`ck_den_${thing}`);
  put('ck_opened', -0.52, BENCH_TOP, 1.02, -0.12);
  for (const [kind, x, y, z, turn] of WAITING) {
    const { model, cut, size } = CRATE_MODELS[kind];
    put(model, x, y, z, turn);
    put(`${model}_lid`, x, y, z, turn, cut, -size[2] / 2);
    const marks = new THREE.Group();
    marks.position.set(x, y, z);
    marks.rotation.y = turn;
    markCrate(marks, kind);
    root.add(marks);
  }
  for (const [parts, material] of [[solid, belowMaterial()], [glow, artMaterial('glow')]] as const) {
    root.add(new THREE.Mesh(mergeGeometries(parts), material));
    for (const g of parts) g.dispose();
  }
  return root;
}

/** The joints of `ck_him_*`: the head and arms hang from the body */
const HIP = [0, 0.93, 0] as const, NECK = [0, 1.47, 0.05] as const, SHOULDER = [0.215, 1.375, 0.03] as const;

/** Him, alive: he breathes, works at the lock in his hands, and looks up at whoever comes near */
export function createCracker(): { root: THREE.Group; /** `since`: seconds since the crate in front of him came open */ update(nowSec: number, customer: Vec3, cracking: boolean, since: number | null): void } {
  const root = new THREE.Group();
  root.position.copy(AT);
  if (!hasArt('ck_him_body')) {
    root.add(createAgentRig(0x7d8a5c, 0xe6dcc6).root);
    return { root, update() {} };
  }
  const part = (name: string, parent: THREE.Object3D, [x, y, z]: readonly [number, number, number], [px, py, pz]: readonly [number, number, number] = [0, 0, 0]) => {
    const joint = new THREE.Group();
    joint.position.set(x - px, y - py, z - pz);
    for (const { geometry, finish } of artParts(`ck_him_${name}`)) joint.add(new THREE.Mesh(geometry, finish === 'glow' ? artMaterial('glow') : belowMaterial()));
    parent.add(joint);
    return joint;
  };
  part('legs', root, [0, 0, 0]);
  const body = part('body', root, HIP), head = part('head', body, NECK, HIP);
  const left = part('arm_l', body, SHOULDER, HIP), right = part('arm_r', body, [-SHOULDER[0], SHOULDER[1], SHOULDER[2]], HIP);
  const local = new THREE.Vector3();
  let last = 0, up = 0, yaw = 0, awe = 0;
  return {
    root,
    update(nowSec, customer, cracking, since) {
      const ease = 1 - Math.exp(-Math.min(0.1, Math.max(0, nowSec - last)) * 5);
      last = nowSec;
      root.worldToLocal(local.set(customer.x, customer.y, customer.z));
      awe += ((since !== null ? 1 : 0) - awe) * ease;
      const near = !cracking && since === null && local.z > 0 && Math.hypot(local.x, local.z) < 6;
      up += ((near ? 1 : 0) - up) * ease;
      yaw += ((near ? THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -0.75, 0.75) : 0) - yaw) * ease;
      const breath = Math.sin(nowSec * 1.7);
      // he fiddles in bursts, and goes at it while a crate is on the bench
      const busy = cracking ? 1 : Math.max(0, Math.sin(nowSec * 0.9)) * 0.45;
      body.rotation.set(0.035 + breath * 0.008 + (cracking ? 0.05 : 0) - awe * 0.15, yaw * 0.15, 0);
      head.rotation.set(0.42 * (1 - up) * (1 - awe) - awe * 0.02 + breath * 0.01, yaw * 0.85, (1 - up) * (1 - awe) * -0.06, 'YXZ');
      // back from the light, hands apart
      left.rotation.set(breath * 0.012 + awe * 0.12, awe * 0.45, Math.sin(nowSec * 3.1) * 0.012 * busy);
      right.rotation.set(breath * 0.012 + Math.sin(nowSec * 11) * 0.022 * busy + awe * 0.12, Math.sin(nowSec * 7.3) * 0.03 * busy - awe * 0.45, 0);
    },
  };
}
