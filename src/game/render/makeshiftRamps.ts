import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RampBuild, RampDef } from '../data/types';
import { rampProfile } from '../sim/math';
import { finishMark, type Finish } from './artModels';
import { eraGrade } from './atmosphere';
import { streetMaterial } from './streetArt';

/**
 * The city's stunt jumps and back ways up, knocked together from what lies about in each area (#642): only car parks have
 * a proper ramp. Cars drive on `rampProfile`, so whatever is driven over here follows it to within a few centimetres,
 * and everything stays inside the ramp's own solid wedge but for loose stuff low enough to step over.
 *
 * A ramp's own frame: x across, y up from its base, z along it from the foot (-length / 2) to the lip (length / 2).
 */
export function createMakeshiftRampMesh(ramp: RampDef & { build: RampBuild }): THREE.Group {
  const kit = new Kit(ramp);
  BUILDS[ramp.build](kit);
  const group = kit.finish();
  group.name = `makeshift-ramp:${ramp.build}`;
  group.position.set(ramp.x, ramp.baseY, ramp.z);
  group.rotation.y = Math.atan2(ramp.dirX, ramp.dirZ);
  return group;
}

const PLY = [0xb3997a, 0xa38a6b, 0xbda588, 0x8f7a60], TIMBER = [0x8a6544, 0x7a583b, 0x97704c], PALE_TIMBER = [0xa58a68, 0x94795a, 0xb39a78];
const STEEL = [0x6d7072, 0x7b7d7c, 0x5f6365], RUST = 0x8a5638, TIN = [0x8f9a9c, 0x958577, 0x7f8b8d, 0x9ba09c, 0x84746a], CEMENT = [0xb3ab9c, 0xa59d8f, 0xbdb6a8];
const CONCRETE = [0xa7a196, 0x98938a, 0xb3ada1, 0x8d8880], GRAVEL = [0x918a80, 0x827c73, 0x9c958a, 0x736e66], DIRT = [0xa08055, 0x9a7a51, 0xa6865b, 0x876943];
const BRICK = 0x9c5a44, TYRE = 0x2b2c2f, RED = 0xb8402f, WHITE = 0xe2ddd0, ORANGE = 0xd8692a;

/** Lays parts out on a ramp and joins them into one mesh */
class Kit {
  readonly parts: THREE.BufferGeometry[] = [];
  readonly half: number;
  readonly side: number;
  readonly rise: number;
  private seed: number;
  constructor(readonly ramp: RampDef) {
    this.half = ramp.length / 2;
    this.side = ramp.width / 2;
    this.rise = ramp.topY - ramp.baseY;
    this.seed = [...ramp.id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
  }

  /** A steady number between `a` and `b`: every player sees the same boards */
  rnd(a = 0, b = 1): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return a + (b - a) * (this.seed / 4294967296);
  }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.rnd(0, list.length)) % list.length]; }
  /** Height of the driving surface at `z` */
  top(z: number): number { return rampProfile(this.ramp, THREE.MathUtils.clamp((z + this.half) / this.ramp.length, 0, 1)).rise; }
  /** Where along the ramp the surface reaches height `y` */
  reach(y: number): number {
    let [a, b] = [-this.half, this.half];
    for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (this.top(m) < y) a = m; else b = m; }
    return b;
  }

  /** `vary` darkens and lightens the faces a little, so earth and stone don't look like plastic */
  add(geometry: THREE.BufferGeometry, color: number, finish: Finish = 'matte', vary = 0): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    const base = new THREE.Color(eraGrade(color)), mark = finishMark(finish);
    const rgb = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < rgb.length; i += 9) {
      const k = 1 + this.rnd(-vary, vary);
      for (let v = 0; v < 9; v += 3) {
        // red is a finish mark plus the colour, so it has to stay under 1
        rgb[i + v] = Math.min(0.98, base.r * k) + mark; rgb[i + v + 1] = base.g * k; rgb[i + v + 2] = base.b * k;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    this.parts.push(g);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, finish: Finish = 'matte', turn: [number, number, number] = [0, 0, 0], vary = 0): void {
    this.add(new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(x, y, z)), color, finish, vary);
  }
  /** A round bar or drum; `lie` lays it across the ramp or along it */
  round(r: number, length: number, x: number, y: number, z: number, color: number, lie?: 'across' | 'along', finish: Finish = 'matte', sides = 10): void {
    const g = new THREE.CylinderGeometry(r, r, length, sides);
    if (lie === 'across') g.rotateZ(Math.PI / 2); else if (lie === 'along') g.rotateX(Math.PI / 2);
    this.add(g.translate(x, y, z), color, finish);
  }
  /** A straight bar between two points */
  bar(a: [number, number, number], b: [number, number, number], thick: number, color: number, finish: Finish = 'matte'): void {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), run = to.clone().sub(from);
    const g = new THREE.BoxGeometry(thick, run.length(), thick);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), run.normalize()));
    this.add(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color, finish);
  }

  /** A board that follows the slope from z0 to z1, its top `lift` above the driving surface */
  sheet(x0: number, x1: number, z0: number, z1: number, lift: number, thick: number, color: number, finish: Finish = 'matte', vary = 0, skew = 0): void {
    const n = Math.max(1, Math.ceil((z1 - z0) / 1.2));
    const g = new THREE.BoxGeometry(x1 - x0, thick, z1 - z0, 1, 1, n), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) + (z0 + z1) / 2;
      p.setXYZ(i, p.getX(i) + (x0 + x1) / 2 + skew * p.getZ(i), Math.max(0.012, this.top(z) + p.getY(i) - thick / 2 + lift), z);
    }
    this.add(g, color, finish, vary);
  }
  /** Arrows somebody sprayed on it, so you see from down the road that it can be driven */
  arrows(at: readonly number[], color: number, lift: number): void {
    for (const z0 of at) {
      const wide = this.side * this.rnd(0.42, 0.52), off = this.rnd(-0.15, 0.15);
      const g = new THREE.BoxGeometry(wide * 2, 0.012, 0.34, 12, 1, 1), p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = z0 + p.getZ(i) - Math.abs(x) * 0.62;
        p.setXYZ(i, x + off, Math.max(0.012, this.top(z)) + p.getY(i) + lift, z);
      }
      this.add(g, color, 'matte', 0.12);
    }
  }
  /** Ridged tin laid up the slope */
  tin(x0: number, x1: number, z0: number, z1: number, lift: number, color: number): void {
    this.sheet(x0, x1, z0, z1, lift, 0.04, color, 'metal');
    for (let x = x0 + 0.14; x < x1 - 0.05; x += 0.28) this.sheet(x - 0.05, x + 0.05, z0, z1, lift + 0.025, 0.04, color, 'metal');
  }

  /** A heap that fills the wedge up to `gap` under the driving surface, spilling `spill` past its sides and tall end */
  heap(gap: number, spill: number, colors: readonly number[], rough = 0.12, vary = 0.1): void {
    const inset = Math.min(0, spill), out = Math.max(0, spill); // a filling is set back behind what is stacked in front of it
    // the lane across, then down each flank in steps: how far out, and how much of the height is left
    const flank: [number, number][] = [[0, 0.985], [0.3, 0.68], [0.62, 0.36], [1, 0]];
    const lane = [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75];
    const across: { x: number; out: number; h: number }[] = [
      ...flank.map(([o, h]) => ({ x: -1, out: o, h })).reverse(), ...lane.map((x) => ({ x, out: 0, h: 1 })), ...flank.map(([o, h]) => ({ x: 1, out: o, h }))];
    const n = Math.max(6, Math.round((this.half * 2) / 0.75));
    const rows = [...Array.from({ length: n + 1 }, (_, i) => ({ z: -this.half + ((this.half * 2 - 0.05 + inset) * i) / n, out: 0, h: 1 })), ...flank.slice(1).map(([o, h]) => ({ z: this.half - 0.05 + inset, out: o, h }))];
    const smooth = rough === 0;
    const point = (i: number, j: number): [number, number, number] => {
      const c = across[i], row = rows[j], crown = Math.max(0, this.top(row.z) - gap), wide = out * Math.min(1, 0.25 + crown / 0.8);
      const x = c.x * (this.side - 0.04 + inset) + Math.sign(c.x) * c.out * wide, z = row.z + row.out * out;
      const loose = c.h < 0.9 || row.h < 0.9 ? 1 : 0, h = Math.min(c.h, row.h);
      const y = crown * h - (loose || gap < 0.05 ? 0 : Math.abs(this.bump(i, j, rough)));
      const sway = smooth ? 0 : loose * Math.min(out * 0.4, crown * 0.3);
      return [x + this.bump(i, j, sway), h ? Math.max(0.01, y + this.bump(j, i, sway * 0.8)) : 0, z + this.bump(j + 9, i, sway)];
    };
    const sorts: number[][] = colors.map(() => []);
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < across.length - 1; i++) {
      const [a, b, c, d] = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
      // the corners fold along the line where the side meets the end
      const corner = j >= n && across[i].out + across[i + 1].out > 0;
      for (const face of (corner ? across[i].x > 0 : (i + j) % 2) ? [[a, c, b], [a, d, c]] : [[a, d, b], [b, d, c]]) sorts[Math.floor(this.rnd(0, colors.length))].push(...face.flat());
    }
    for (const [i, v] of sorts.entries()) if (v.length) this.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), colors[i], 'matte', vary);
  }
  /** A steady offset for a grid point, the same for each face that meets there */
  private bump(i: number, j: number, size: number): number {
    const s = Math.sin(i * 12.99 + j * 78.23 + this.ramp.x) * 43758.55;
    return (s - Math.floor(s) - 0.5) * 2 * size;
  }

  /** Loose lumps round the foot of the sides and the tall end; `atEnd` is off where that end is the edge of a roof */
  lumps(count: number, size: [number, number], colors: readonly number[], out = 0.5, atEnd = true): void {
    for (let i = 0; i < count; i++) {
      const s = this.rnd(...size), end = this.rnd() < 0.3 && atEnd;
      const x = end ? this.rnd(-this.side, this.side) : (this.rnd() < 0.5 ? -1 : 1) * (this.side + this.rnd(0, out));
      const z = end ? this.half + this.rnd(0.1, out + 0.2) : this.rnd(-this.half * 0.6, this.half);
      const g = new THREE.DodecahedronGeometry(s, 0).scale(1.2, 0.7, 1).rotateY(this.rnd(0, 6));
      this.add(g.translate(x, s * 0.35, z), this.pick(colors), 'matte', 0.08);
    }
  }

  /** Calls `each` for spots up both sides, wherever the ramp is at least `least` high */
  along(step: number, least: number, each: (side: -1 | 1, z: number, top: number) => void): void {
    const from = this.reach(least), n = Math.max(1, Math.round((this.half - from) / step));
    for (const side of [-1, 1] as const) for (let i = 0; i < n; i++) {
      const z = from + ((this.half - from) * (i + 0.5)) / n;
      each(side, z, this.top(z));
    }
  }
  /** Blocks piled up both sides and across the tall end, like a dry-stone wall */
  walling(length: number, height: number, colors: readonly number[], finish: Finish = 'matte', jut = 0.08, tumble = 0.03, lift = 0.06): void {
    const least = 0.55, spread = 0.9; // lengths vary, as no two pieces broke alike
    for (let y = 0; y + height * 0.6 < this.rise - lift; y += height) {
      const from = this.reach(Math.min(this.rise - 0.05, y + height * 0.75)), run = this.half - from;
      if (run < 0.3) break;
      for (const side of [-1, 1]) for (let end = this.half; end > from + 0.15;) {
        let long = Math.min(end - from, length * (least + this.rnd(0, spread)));
        if (end - from - long < 0.4) long = end - from;
        const z = end - long / 2, tall = Math.min(height, this.top(end - long) - lift - y) - 0.03;
        end -= long;
        if (tall < 0.08) continue;
        this.box(0.5, tall, long - 0.04, side * (this.side - 0.25 + this.rnd(-0.03, jut)), y + tall / 2, z, this.pick(colors), finish, [this.rnd(-tumble, tumble) * 0.5, this.rnd(-tumble, tumble), this.rnd(-tumble, tumble) * 0.5], 0.05);
      }
      const across = Math.max(1, Math.round((this.side * 2) / length));
      const tall = Math.min(height, this.rise - lift - y) - 0.03;
      for (let i = 0; i < across; i++) {
        this.box((this.side * 2) / across - 0.04, tall, 0.5, -this.side + (this.side * 2 * (i + 0.5)) / across, y + tall / 2, this.half - 0.25 + this.rnd(-0.02, jut), this.pick(colors), finish, [this.rnd(-tumble, tumble) * 0.5, this.rnd(-tumble, tumble), this.rnd(-tumble, tumble) * 0.5], 0.05);
      }
    }
  }

  pallets(x: number, z: number, height: number, turn = 0, deep = 1.15): void {
    const n = Math.max(1, Math.floor(height / 0.16)), color = this.pick(PALE_TIMBER);
    for (let i = 0; i < n; i++) {
      const y = i * (height / n), a = turn + this.rnd(-0.05, 0.05);
      this.box(1.2, 0.035, deep, x, y + 0.13, z, color, 'matte', [0, a, 0], 0.06);
      for (const o of [-0.5, 0, 0.5]) {
        const [ox, oz] = [Math.cos(a) * o, -Math.sin(a) * o];
        this.box(0.1, 0.1, deep, x + ox, y + 0.06, z + oz, 0x80664a, 'matte', [0, a, 0]);
      }
    }
  }
  sacks(x: number, z: number, height: number, color = this.pick(CEMENT)): void {
    const n = Math.max(1, Math.floor(height / 0.17));
    for (let i = 0; i < n; i++) for (const o of [-0.3, 0.3]) {
      const turned = i % 2 === 1;
      const g = new THREE.SphereGeometry(0.5, 7, 4).scale(turned ? 0.62 : 1.1, 0.2, turned ? 1.1 : 0.62);
      this.add(g.translate(x + (turned ? o : 0), 0.09 + i * 0.165, z + (turned ? 0 : o)), color, 'matte', 0.06);
    }
  }
  cone(x: number, z: number, y = 0): void {
    this.box(0.36, 0.04, 0.36, x, y + 0.02, z, TYRE);
    for (const [r0, r1, h, at, color] of [[0.15, 0.1, 0.22, 0.15, ORANGE], [0.1, 0.075, 0.12, 0.32, WHITE], [0.075, 0.03, 0.2, 0.48, ORANGE]]) {
      this.add(new THREE.CylinderGeometry(r1, r0, h, 8).translate(x, y + at, z), color);
    }
  }
  barrier(x: number, z: number, length: number, alongRamp: boolean, y = 0): void {
    const s = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.3, 0.1], [0.13, 0.34], [0.08, 0.8], [-0.08, 0.8], [-0.13, 0.34], [-0.3, 0.1]].map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false }).translate(0, 0, -length / 2);
    if (!alongRamp) g.rotateY(Math.PI / 2);
    this.add(g.translate(x, y, z), this.pick(CONCRETE), 'matte', 0.04);
  }
  tyres(x: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) this.add(new THREE.TorusGeometry(0.27, 0.12, 6, 12).rotateX(Math.PI / 2).translate(x + this.rnd(-0.04, 0.04), 0.12 + i * 0.22, z + this.rnd(-0.04, 0.04)), TYRE);
  }

  /** A shipping container lying along the ramp, ribbed down its sides */
  container(x: number, z0: number, z1: number, y: number, width: number, height: number, color: number): void {
    const z = (z0 + z1) / 2, l = z1 - z0;
    this.box(width - 0.08, height - 0.04, l - 0.08, x, y + height / 2, z, color, 'metal');
    const n = Math.round(l / 0.42);
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) this.box(0.05, height - 0.34, 0.2, x + s * (width / 2 - 0.02), y + height / 2, z0 + (l * (i + 0.5)) / n, color, 'metal');
      for (const yy of [0.09, height - 0.09]) this.box(0.1, 0.16, l, x + s * (width / 2 - 0.03), y + yy, z, 0x4b4742, 'metal');
      // the doors
      this.box(width / 2 - 0.12, height - 0.36, 0.05, x + s * width * 0.24, y + height / 2, z1, color, 'metal');
      for (const o of [0.14, 0.34]) this.round(0.025, height - 0.4, x + s * width * o, y + height / 2, z1 + 0.05, 0xb9b4a8, undefined, 'metal', 6);
      for (const zz of [z0, z1]) this.box(0.13, height, 0.13, x + s * (width / 2 - 0.05), y + height / 2, zz, 0x4b4742, 'metal');
    }
  }

  finish(): THREE.Group {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), streetMaterial('matte', 0.24));
    for (const g of this.parts) g.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return group;
  }
}

/** Boards laid up the slope in overlapping rows, each a bit out of line with the last */
function boards(k: Kit, colors: readonly number[], rows: number, columns: number, thick: number, finish: Finish = 'matte'): void {
  const step = (k.half * 2) / rows, wide = (k.side * 2) / columns;
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const z0 = -k.half + r * step - 0.12, z1 = -k.half + (r + 1) * step + (r === rows - 1 ? k.rnd(0, 0.16) : 0.05), x0 = -k.side + c * wide;
    k.sheet(x0 + k.rnd(-0.05, 0.03) - (c ? 0 : 0.06), x0 + wide + k.rnd(-0.03, 0.05) + (c === columns - 1 ? 0.06 : 0), z0, z1, 0.012 + ((r + c) % 3) * 0.012, thick, k.pick(colors), finish, 0.05, k.rnd(-0.012, 0.012));
  }
}
/** Legs, rails and cross-braces, filled in behind so it is plain nobody walks through */
function trestle(k: Kit, step: number, wood: readonly number[]): void {
  const n = Math.max(2, Math.round((k.half * 2) / step));
  const at = Array.from({ length: n + 1 }, (_, i) => -k.half + (i * k.half * 2) / n - (i === n ? 0.12 : 0));
  for (const s of [-1, 1]) {
    const x = s * (k.side - 0.1);
    for (const [i, z] of at.entries()) {
      const top = k.top(z) - 0.12;
      if (top < 0.25) continue;
      k.box(0.2, top, 0.2, x, top / 2, z, k.pick(wood));
      const last = at[i - 1], under = i ? k.top(last) - 0.15 : 0;
      if (i && under > 0.7) {
        k.bar([x + s * 0.09, 0.12, last], [x + s * 0.09, top - 0.1, z], 0.11, k.pick(wood));
        if (under > 1.4) k.bar([x + s * 0.07, under - 0.1, last], [x + s * 0.07, 0.15, z], 0.1, k.pick(wood));
      }
    }
    k.sheet(s > 0 ? k.side - 0.22 : -k.side, s > 0 ? k.side : -k.side + 0.22, -k.half, k.half, -0.07, 0.2, wood[0]);
  }
  for (const z of at) if (k.top(z) > 0.5) k.box(k.side * 2, 0.18, 0.18, 0, k.top(z) - 0.2, z, wood[1]);
  const end = k.half - 0.14;
  k.bar([-k.side + 0.1, 0.2, end], [k.side - 0.1, k.rise - 0.3, end], 0.12, wood[0]);
  k.bar([k.side - 0.1, 0.2, end], [-k.side + 0.1, k.rise - 0.3, end], 0.12, wood[2]);
}

const BUILDS: Record<RampBuild, (k: Kit) => void> = {
  /** Sheets of plywood over pallets and bags of cement */
  plywood(k) {
    boards(k, PLY, 4, 3, 0.045);
    for (const x of [-k.side + 0.62, 0, k.side - 0.62]) {
      for (let z = k.reach(0.24) + 0.5; z < k.half - 0.3; z += 1.32) {
        const h = k.top(z - 0.6) - 0.06;
        if (h < 0.16) continue;
        if (x && k.rnd() < 0.36) k.sacks(x, z, h); else k.pallets(x, z, h, 0);
      }
    }
    // splits, scuffs and a stencilled sheet or two
    for (let i = 0; i < 7; i++) { const x = k.rnd(-k.side + 0.4, k.side - 0.4), z = k.rnd(-k.half + 0.6, k.half - 1.2); k.sheet(x - 0.02, x + 0.02, z, z + k.rnd(0.4, 1), 0.044, 0.012, 0x5c4a36, 'matte', 0, k.rnd(-0.08, 0.08)); }
    for (const x of [-0.85, 0.85]) k.sheet(x - 0.17, x + 0.17, -k.half + 0.1, k.half - 0.3, 0.043, 0.012, 0x77654f, 'matte', 0.1);
    // joists, and a dark filling between the stacks
    for (const x of [-k.side + 0.3, 0, k.side - 0.3]) k.sheet(x - 0.05, x + 0.05, k.reach(0.2), k.half, -0.03, 0.1, TIMBER[1]);
    k.heap(0.3, -0.7, [0x4a4238], 0.05);
    k.sacks(-k.side - 0.1, -k.half + 0.7, 0.2); k.sacks(k.side + 0.12, -k.half + 1.5, 0.2);
  },
  /** Road plates over a bank of gravel, with the roadworks' barriers holding it in */
  plates(k) {
    const tall = k.rise > 2.5;
    k.heap(0.1, tall ? 0 : 0.08, GRAVEL);
    const step = k.ramp.length > 20 ? 3.4 : 2.45, rows = Math.max(3, Math.round((k.half * 2) / step));
    boards(k, STEEL, rows, 2, 0.05, 'metal');
    for (let r = 0; r < rows; r++) for (const x of [-k.side * 0.5, k.side * 0.5]) {
      const z = -k.half + ((r + 0.5) * k.half * 2) / rows;
      k.sheet(x - 0.9, x + 0.75, z - 0.4, z + 0.5, 0.045, 0.02, k.pick([0x66605b, 0x5b5652]), 'matte', 0.05);
      for (const o of [-0.8, 0.8]) k.sheet(x + o * k.side * 0.45 - 0.06, x + o * k.side * 0.45 + 0.06, z - 0.9, z - 0.78, 0.05, 0.02, 0x3a3c3d, 'metal');
    }
    k.arrows([-0.42, 0, 0.42].map((f) => f * k.half), 0xc9b04a, 0.062);
    if (tall) k.walling(1.6, 0.8, [...CONCRETE, ...CONCRETE, 0xb58a4a], 'matte', 0.2, 0.06);
    else k.along(2.6, 0.95, (s, z) => k.barrier(s * (k.side + 0.12), z, 2.45, true));
    if (!tall) for (const x of [-1, 1]) k.barrier(x * k.side * 0.5, k.half + 0.2, k.side * 0.94, false);
    k.lumps(k.ramp.length > 20 ? 46 : 26, [0.08, 0.2], GRAVEL, 0.7);
    for (const s of [-1, 1]) k.cone(s * (k.side + 0.45), -k.half + 0.2);
    k.cone(k.side + 0.6, -k.half + 1.6);
  },
  /** The broken lip of a storm drain, patched up with boards and pallets */
  drain(k) {
    k.heap(-0.012, 0.75, [0x9d998f], 0, 0.035);
    // pour lines, cracks and the damp that runs down from the lip
    for (const z of [-k.half * 0.45, k.half * 0.1, k.half * 0.62]) k.sheet(-k.side + 0.1, k.side - 0.1, z - 0.03, z + 0.03, 0.022, 0.03, 0x77736a);
    for (const [x, z0, z1] of [[-1.7, -1.5, k.half], [0.7, 0.4, k.half], [2.1, 1.7, k.half], [-0.5, 3.1, k.half]]) k.sheet(x - 0.22, x + 0.22, z0, z1, 0.02, 0.02, 0x8b867a, 'matte', 0.05, 0.03);
    for (const [x, z, a] of [[-1.1, -2.2, 0.4], [1.5, -0.8, -0.5], [-2.2, 1.3, 0.3]]) k.sheet(x - 0.025, x + 0.025, z - 0.8, z + 0.8, 0.024, 0.02, 0x5f5b53, 'matte', 0, a);
    // the outfall under the lip
    k.round(0.62, 0.5, 0, 0.78, k.half + 0.2, 0x8f8a80, 'along', 'matte', 16);
    k.round(0.5, 0.52, 0, 0.78, k.half + 0.21, 0x232629, 'along', 'matte', 16);
    for (const o of [-0.3, 0, 0.3]) k.round(0.025, 0.95, o, 0.78, k.half + 0.49, RUST, undefined, 'metal', 6);
    // the lip has crumbled down to its bars, and somebody laid boards over the worst of it
    for (let x = -k.side + 0.2; x < k.side; x += 0.55) k.bar([x, k.rise - 0.1, k.half], [x + k.rnd(-0.12, 0.12), k.rise - k.rnd(0.02, 0.3), k.half + k.rnd(0.22, 0.5)], 0.04, RUST, 'metal');
    for (let i = 0; i < 9; i++) { const s = k.rnd(0.14, 0.3); k.box(s * 1.7, s, s * 1.4, k.rnd(-k.side, k.side), k.rise - 0.16 - s / 2, k.half - 0.02, k.pick(CONCRETE), 'matte', [k.rnd(-0.3, 0.3), k.rnd(-0.4, 0.4), k.rnd(-0.3, 0.3)], 0.06); }
    for (const [x0, x1] of [[-2.3, -0.5], [0.45, 2.25]]) for (const [i, z] of [-k.half - 0.05, -k.half * 0.42, k.half * 0.2].entries()) {
      k.sheet(x0 + k.rnd(-0.12, 0.12), x1 + k.rnd(-0.12, 0.12), z, z + k.half * 0.62 + 0.1, 0.03 + i * 0.012, 0.045, k.pick(PLY), 'matte', 0.06, k.rnd(-0.05, 0.05));
    }
    k.arrows([-k.half * 0.3, k.half * 0.12, k.half * 0.54], ORANGE, 0.068);
    for (const s of [-1, 1]) {
      const z = k.reach(0.9);
      k.pallets(s * (k.side + 0.55), z, 0.5, 0.2 * s); k.tyres(s * (k.side + 0.6), z + 1.7, 2);
    }
    k.lumps(20, [0.1, 0.26], CONCRETE, 0.9);
    for (const [x, z] of [[-k.side - 0.5, -1], [k.side + 0.45, 1.6], [-k.side - 0.35, 3.4], [k.side + 0.5, 4.2]]) {
      for (let i = 0; i < 5; i++) k.add(new THREE.ConeGeometry(0.05, k.rnd(0.35, 0.65), 4).rotateZ(k.rnd(-0.35, 0.35)).translate(x + k.rnd(-0.18, 0.18), 0.22, z + k.rnd(-0.18, 0.18)), 0x74813f);
    }
  },
  /** Metal plates leaned on a dumpster full of rubble */
  dumpster(k) {
    const green = 0x2f5d49, front = k.reach(k.rise * 0.42), tall = k.top(front) - 0.08, w = k.side * 2 - 0.3;
    const deep = k.half - front;
    k.box(w, tall * 0.94, deep - 0.1, 0, tall * 0.47 + 0.08, (front + k.half) / 2, green, 'metal');
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) k.box(0.1, tall * 0.8, 0.12, s * (w / 2 + 0.03), tall * 0.5, front + (deep * (i + 0.5)) / 5, 0x274d3d, 'metal');
      k.box(0.16, 0.12, deep, s * (w / 2 + 0.02), tall, (front + k.half) / 2, 0x3b7059, 'metal');
      k.round(0.12, 0.12, s * (w / 2 - 0.3), 0.12, k.half - 0.2, TYRE, 'across');
    }
    for (let i = 0; i < 6; i++) k.box(0.12, tall * 0.8, 0.1, -w / 2 + (w * (i + 0.5)) / 6, tall * 0.5, k.half - 0.02, 0x274d3d, 'metal');
    k.box(w, 0.12, 0.14, 0, tall, k.half - 0.02, 0x3b7059, 'metal');
    // the rubble heaped in it carries the top plates
    for (let i = 0; i < 70; i++) {
      const z = k.rnd(front + 0.2, k.half - 0.25), edge = k.rnd() < 0.7, x = edge ? (k.rnd() < 0.5 ? -1 : 1) * k.rnd(w / 2 - 0.5, w / 2 - 0.12) : k.rnd(-w / 2 + 0.2, w / 2 - 0.2), s = k.rnd(0.12, 0.27);
      const room = k.top(z - 0.2) - tall - s;
      k.box(s * 1.7, s, s * 1.3, x, tall + k.rnd(0, Math.max(0.02, room)), edge ? z : k.half - 0.25, k.pick([...CONCRETE, BRICK]), 'matte', [k.rnd(-0.4, 0.4), k.rnd(0, 3), k.rnd(-0.4, 0.4)], 0.06);
    }
    // packed right up to the lip, or the plates seem to hang over an empty skip
    for (let x = -w / 2 + 0.25; x < w / 2; x += 0.42) for (let y = tall; y + 0.32 < k.top(k.half - 0.6); y += 0.27) {
      k.box(0.5, 0.3, 0.42, x + k.rnd(-0.05, 0.05), y + 0.13, k.half - 0.3 - k.rnd(0, 0.08), k.pick([...CONCRETE, ...CONCRETE, BRICK]), 'matte', [k.rnd(-0.12, 0.12), k.rnd(-0.3, 0.3), k.rnd(-0.12, 0.12)], 0.06);
    }
    k.box(w, 0.14, 0.12, 0, k.rise - 0.13, k.half - 0.08, RUST, 'metal');
    k.box(w - 0.3, 0.02, deep - 0.3, 0, tall + 0.02, (front + k.half) / 2, 0x5b554c);
    boards(k, STEEL, 2, 3, 0.05, 'metal');
    for (const x of [-k.side * 0.66, 0.05, k.side * 0.66]) for (let z = -k.half + 0.7; z < k.half - 0.3; z += 0.95) k.sheet(x - 0.6, x + 0.6, z, z + 0.07, 0.05, 0.025, 0x8b8d8b, 'metal');
    for (const s of [-1, 1]) k.sheet(s * (k.side - 0.4) - 0.07, s * (k.side - 0.4) + 0.07, -k.half + 1, front + 0.2, -0.05, 0.14, RUST, 'metal');
    k.pallets(-k.side + 0.7, front - 1, k.top(front - 1.7) - 0.1); k.pallets(k.side - 0.7, front - 1, k.top(front - 1.7) - 0.1);
    k.lumps(14, [0.1, 0.22], [...CONCRETE, BRICK]);
  },
  /** Corrugated iron over a timber trestle, its sides boarded up with whatever sheet was left */
  trestle(k) {
    trestle(k, 2.6, TIMBER);
    const rows = Math.round((k.half * 2) / 2.7), wide = (k.side * 2) / 4;
    for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) {
      const z0 = -k.half + ((r + (r && c % 2 ? 0.4 : 0)) * k.half * 2) / rows, x0 = -k.side + c * wide;
      k.tin(x0 - 0.03, x0 + wide + 0.03, z0 - 0.08, Math.min(k.half + 0.08, z0 + ((r ? 1 : 1.4) * k.half * 2) / rows + 0.06), 0.008 + ((r + c) % 2) * 0.012, k.pick(TIN));
    }
    k.along(1.18, 0.8, (s, z, top) => {
      const h = Math.min(top - 0.45, k.rnd(1.2, 2.7)), color = k.pick([...TIN, RUST, 0x5d7f86]);
      if (h < 0.4) return;
      k.box(0.05, h, 1.24, s * (k.side - 0.24), h / 2, z, color, 'metal', [k.rnd(-0.03, 0.03), 0, 0]);
      for (let o = -0.45; o <= 0.5; o += 0.3) k.box(0.05, h, 0.1, s * (k.side - 0.21), h / 2, z + o, color, 'metal');
    });
    for (let x = -k.side + 0.6; x < k.side; x += 1.3) {
      const h = Math.min(k.rise - 0.7, k.rnd(2, 3));
      k.box(1.26, h, 0.05, x, h / 2, k.half - 0.3, k.pick(TIN), 'metal');
    }
    k.tyres(-k.side - 0.2, -k.half + 3.4, 2); k.tyres(k.side + 0.25, -k.half + 4.4, 3);
  },
  /** Old boardwalk planks across a timber frame, with crates and fish boxes stowed underneath */
  planks(k) {
    const n = Math.round((k.half * 2) / 0.36);
    k.sheet(-k.side + 0.05, k.side - 0.05, -k.half, k.half, -0.045, 0.03, 0x3f3a33); // dark between the planks
    for (let i = 0; i < n; i++) {
      const z = -k.half + ((i + 0.5) * k.half * 2) / n, out = k.rnd(0, 0.16);
      if (k.rnd() < 0.12) {
        // a mended one: two short boards that don't match
        const cut = k.rnd(-1.4, 1.4);
        k.sheet(-k.side - out, cut - 0.02, z - 0.16, z + 0.16, 0.012, 0.07, k.pick(PLY)); k.sheet(cut + 0.02, k.side + out, z - 0.16, z + 0.16, 0.02, 0.07, k.pick([0x5f9490, 0xb9ad93]));
      } else k.sheet(-k.side - out, k.side + k.rnd(0, 0.16), z - 0.165, z + 0.165, k.rnd(0.004, 0.026), 0.07, k.pick(PALE_TIMBER), 'matte', 0.04);
    }
    if (k.rise > 2.5) {
      trestle(k, 2.9, TIMBER);
      k.along(1.45, 1.0, (s, z, top) => {
        const x = s * (k.side - 0.72), what = k.rnd(), h = top - 0.7;
        if (what < 0.45) for (let y = 0; y + 0.5 < Math.min(h, 2.4); y += 0.52) { const color = k.pick([0x9b7246, 0x5f8f92, 0xb58a52]); k.box(1, 0.48, 1.2, x + k.rnd(-0.05, 0.05), y + 0.25, z, color, 'matte', [0, k.rnd(-0.06, 0.06), 0], 0.05); k.box(1.04, 0.07, 1.24, x, y + 0.42, z, 0x6d4f31); }
        else if (what < 0.75) for (let y = 0; y + 0.8 < Math.min(h, 2); y += 0.9) for (const o of [-0.33, 0.33]) k.round(0.3, 0.85, x, y + 0.43, z + o, k.pick([0x34748a, 0xb5532f, 0x5f6e57]), undefined, 'metal', 12);
        else k.pallets(x, z, Math.min(h, 1.7));
      });
      k.heap(0.55, -1.25, [0x3f3a33], 0.05);
    } else {
      for (const x of [-k.side + 0.62, 0, k.side - 0.62]) for (let z = k.reach(0.24) + 0.5; z < k.half - 0.2; z += 1.3) {
        const h = k.top(z - 0.6) - 0.08;
        if (h > 0.2) { if (k.rnd() < 0.5) k.box(1.15, h, 1.2, x, h / 2, z, k.pick([0x9b7246, 0x5f8f92, 0xb58a52]), 'matte', [0, 0, 0], 0.06); else k.pallets(x, z, h); }
      }
      k.heap(0.3, -0.7, [0x3f3a33], 0.05);
    }
  },
  /** Broken concrete slabs tipped over each other on a bank of rubble */
  slabs(k) {
    k.heap(0.07, 0, GRAVEL, 0.03);
    k.walling(1.25, 0.72, [...CONCRETE, ...CONCRETE, ...GRAVEL, 0x8a7060], 'matte', 0.24, 0.1);
    const rows = Math.round((k.half * 2) / 2.1), wide = Math.round((k.side * 2) / 2.3);
    for (let r = 0; r < rows; r++) {
      // each row is broken in its own places, and never quite square
      let x = -k.side - k.rnd(0, 0.12);
      for (let c = 0; c < wide; c++) {
        const end = c === wide - 1 ? k.side + k.rnd(0, 0.12) : -k.side + ((c + 1) * k.side * 2) / wide + k.rnd(-0.45, 0.45);
        const z0 = -k.half + (r * k.half * 2) / rows + k.rnd(-0.12, 0.1), z1 = z0 + (k.half * 2) / rows + k.rnd(-0.05, 0.1);
        k.sheet(x + 0.03, end - 0.03, z0, Math.min(k.half + 0.12, z1), k.rnd(-0.01, 0.045), 0.2, k.pick(CONCRETE), 'matte', 0.05, k.rnd(-0.05, 0.05));
        x = end;
      }
    }
    // what is left of the yard's painted line, and bars sticking out of the breaks
    for (const z of [-k.half * 0.7, -k.half * 0.1, k.half * 0.52]) k.sheet(0.35, 0.55, z, z + k.rnd(0.7, 1.4), 0.062, 0.02, 0xd9b765, 'matte', 0, k.rnd(-0.1, 0.1));
    k.along(1.6, 0.6, (s, z, top) => { for (let i = 0; i < 2; i++) k.bar([s * (k.side - 0.1), top - 0.14, z + k.rnd(-0.5, 0.5)], [s * (k.side + k.rnd(0.2, 0.42)), top - k.rnd(0.05, 0.42), z + k.rnd(-0.6, 0.6)], 0.035, RUST, 'metal'); });
    for (let x = -k.side + 0.3; x < k.side; x += 0.62) k.bar([x, k.rise - 0.14, k.half], [x + k.rnd(-0.1, 0.1), k.rise - k.rnd(0.12, 0.4), k.half + k.rnd(0.2, 0.42)], 0.035, RUST, 'metal');
    k.arrows([-0.4, 0.02, 0.44].map((f) => f * k.half), ORANGE, 0.068);
    k.lumps(k.ramp.length > 12 ? 34 : 16, [0.1, 0.27], [...CONCRETE, BRICK], 0.6, k.ramp.baseY < 1);
  },
  /** A bank of site dirt, with sheet left over from the formwork where the wheels go */
  dirt(k) {
    const drive = k.rise > 3;
    k.heap(-0.01, drive ? 0 : 0.65, DIRT.slice(0, 3), 0.09, 0.04);
    // wheel ruts, and gravel trodden into them
    for (const x of [-0.95, 0.95]) k.sheet(x - 0.3, x + 0.3, -k.half, k.half, 0.018, 0.03, DIRT[3], 'matte', 0.07);
    if (drive) {
      // sleepers hold the sides in
      k.along(2.4, 0.5, (s, z, top) => {
        for (let y = 0.14; y < k.top(z - 1.2) - 0.25; y += 0.3) k.box(0.16, 0.27, 2.36, s * (k.side + 0.02), y, z, k.pick(TIMBER), 'matte', [0, 0, 0], 0.05);
        k.round(0.07, top - 0.05, s * (k.side + 0.14), (top - 0.05) / 2, z - 0.6, RUST, undefined, 'metal', 6);
      });
      // boards where the wheels go, some of them already lost
      for (const [x0, x1] of [[-1.7, -0.3], [0.25, 1.65]]) for (let z = -k.half; z < k.half - 1; z += 2.35) {
        if (z > -k.half && k.rnd() < 0.3) continue;
        k.sheet(x0 + k.rnd(-0.1, 0.1), x1 + k.rnd(-0.1, 0.1), z, Math.min(k.half, z + 2.4), 0.045, 0.045, k.pick(PLY), 'matte', 0.06, k.rnd(-0.04, 0.04));
      }
      for (const s of [-1, 1]) k.tyres(s * (k.side + 0.4), -k.half + 1.2, 2);
    } else {
      for (const [x0, x1] of [[-2.15, -0.35], [0.3, 2.1]]) {
        const from = -k.half + k.ramp.length * 0.42;
        k.sheet(x0, x1, from, from + 2.5, 0.03, 0.045, k.pick(PLY), 'matte', 0.05, k.rnd(-0.03, 0.03)); k.sheet(x0 + 0.05, x1 + 0.04, from + 2.4, k.half + 0.18, 0.045, 0.045, k.pick(PLY), 'matte', 0.05, k.rnd(-0.03, 0.03));
      }
      // planks shored against the tall end
      for (let y = 0.16; y < k.rise - 0.2; y += 0.34) k.box(k.side * 2 - 0.2, 0.3, 0.09, k.rnd(-0.1, 0.1), y, k.half + 0.1, k.pick(TIMBER), 'matte', [0, 0, k.rnd(-0.012, 0.012)], 0.05);
      for (const x of [-k.side * 0.7, 0, k.side * 0.7]) k.box(0.12, k.rise, 0.12, x, k.rise / 2 - 0.05, k.half + 0.2, k.pick(TIMBER));
    }
    k.lumps(drive ? 26 : 18, [0.08, 0.24], [...DIRT, GRAVEL[1]], 0.6);
  },
  /** Containers stacked in steps under a runway of steel deck */
  containers(k) {
    const w = k.side - 0.12, paint = [0xa5512f, 0x2f6a80, 0xb58432, 0x4b6b4d];
    let c = 0;
    for (const [level, h] of [[0, 2.3], [2.3, 2.2]]) {
      const from = k.reach(Math.min(k.rise - 0.2, level + h + 0.12));
      if (k.half - from < 1.5) continue;
      for (const s of [-1, 1]) k.container(s * (w / 2 + 0.06), from, k.half - 0.02, level, w, h, paint[c++ % 4]);
    }
    const low = k.reach(2.42);
    // timber packed under the runway where the boxes leave off
    for (const s of [-1, 1]) for (let z = k.reach(0.5); z < low - 0.4; z += 1.5) {
      const top = k.top(z) - 0.2;
      for (let y = 0.12, i = 0; y < top; y += 0.24, i++) {
        if (i % 2) for (const o of [-0.4, 0.4]) k.box(0.2, 0.22, 1.1, s * (k.side - 0.62) + o, y, z, k.pick(TIMBER)); else for (const o of [-0.4, 0.4]) k.box(1.1, 0.22, 0.2, s * (k.side - 0.62), y, z + o, k.pick(TIMBER));
      }
    }
    for (const x of [-k.side + 0.12, -0.12, 0.12, k.side - 0.12]) k.sheet(x - 0.09, x + 0.09, -k.half + 0.6, k.half, -0.05, 0.26, RUST, 'metal');
    boards(k, [...STEEL, 0x75685c], Math.round((k.half * 2) / 3), 2, 0.05, 'metal');
    for (let z = -k.half + 0.6; z < k.half - 0.2; z += 1.0) for (const x of [-k.side / 2, k.side / 2]) k.sheet(x - 1.2, x + 1.2, z, z + 0.08, 0.055, 0.03, 0x8d8f8d, 'metal');
    k.tyres(k.side + 0.25, -k.half + 2.6, 3); k.tyres(-k.side - 0.25, -k.half + 3.1, 2);
  },
  /** A car hauler parked with its decks run down to the road */
  hauler(k) {
    const blue = 0x2f5f86, bed = Math.min(1.25, k.rise * 0.4), from = k.reach(bed + 0.35);
    // the trailer: a low bed on wheels, with posts up to the top deck
    k.box(k.side * 2 - 0.5, 0.3, k.half - from, 0, bed, (from + k.half) / 2, blue, 'metal');
    for (const s of [-1, 1]) {
      const x = s * (k.side - 0.14);
      k.box(0.2, 0.34, k.half - from + 0.3, x, bed, (from + k.half) / 2, blue, 'metal');
      const posts = Math.round((k.half - from) / 2.4);
      for (let i = 0; i <= posts; i++) {
        const z = from + ((k.half - from - 0.2) * i) / posts, top = k.top(z) - 0.1;
        k.box(0.18, top - bed, 0.22, x, (top + bed) / 2, z, i % 2 ? 0x3a719d : blue, 'metal');
        if (i && top - bed > 1) { const back = z - (k.half - from - 0.2) / posts; k.bar([x, bed + 0.15, z], [x, k.top(back) - 0.2, back], 0.1, 0xc9c4b6, 'metal'); }
      }
      k.sheet(s > 0 ? k.side - 0.26 : -k.side, s > 0 ? k.side : -k.side + 0.26, -k.half + 0.3, k.half, -0.04, 0.24, blue, 'metal');
      for (const z of [k.half - 2.2, k.half - 3.4, k.half - 7.2, k.half - 8.4]) {
        if (k.top(z) < 1.5) continue;
        for (const o of [0, 0.36]) k.round(0.52, 0.28, s * (k.side - 0.22 - o), 0.52, z, TYRE, 'across', 'matte', 16);
        k.round(0.27, 0.3, s * (k.side - 0.2), 0.52, z, 0xb9b5aa, 'across', 'metal', 12);
      }
      for (let z = from + 0.6; z < k.half; z += 2.4) k.box(0.05, 0.1, 0.22, s * (k.side + 0.0), bed, z, 0xd9882c);
      k.box(0.3, 0.16, 0.05, s * (k.side - 0.5), bed, k.half + 0.02, 0xa32c22);
    }
    // cars that never made it to the dealer
    for (const [z, color] of [[k.half - 3.6, 0xa4453a], [k.half - 8.4, 0xc7bfa6]]) {
      if (k.top(z - 2) - bed < 1.6) continue;
      k.box(k.side * 2 - 1.6, 0.55, 4, 0, bed + 0.68, z, color, 'gloss'); k.box(k.side * 2 - 2, 0.48, 1.9, 0, bed + 1.16, z + 0.2, 0x2b3a44, 'gloss');
      for (const s of [-1, 1]) for (const o of [-1.25, 1.25]) k.round(0.31, 0.22, s * (k.side - 0.95), bed + 0.46, z + o, TYRE, 'across', 'matte', 12);
    }
    // two runs of open tread with a mesh floor between
    boards(k, [0x6c7478, 0x7a8286], Math.round((k.half * 2) / 3.6), 2, 0.05, 'metal');
    for (const x of [-k.side * 0.5, k.side * 0.5]) for (let z = -k.half + 0.35; z < k.half - 0.1; z += 0.62) k.sheet(x - 0.85, x + 0.85, z, z + 0.16, 0.05, 0.03, 0x4d5356, 'metal');
    k.along(3, 0.3, (s, z, top) => { if (top < bed + 0.3) k.box(0.4, top - 0.15, 0.4, s * (k.side - 0.4), (top - 0.15) / 2, z, k.pick(TIMBER)); });
    for (const s of [-1, 1]) k.cone(s * (k.side + 0.4), -k.half + 0.5);
  },
};
