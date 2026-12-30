import * as THREE from 'three';
import { GALLERY_VOLUMES, GALLERY_Y, SAWTEETH } from '../data/artGallery';
import { createInteriorKit } from './interiorKit';

/**
 * The outside of the Overhang (#858), in the ground floor's local metres. Each volume is a straight room inside a skin
 * turned by its yaw. Windows and doors are cut through both, so they read as deep slanted openings, and the space
 * between is closed above and below.
 */
type Key = keyof typeof GALLERY_VOLUMES;
type Side = 'north' | 'south' | 'east' | 'west';
interface Opening { side: Side; from: number; to: number; y0: number; y1: number; door?: boolean }

const { first: F, second: S, roof: R } = GALLERY_Y;
const WALL = 0.36;
/** The skin stands this far off the room's corners */
const STANDOFF = 0.12;
/** The slab over a storey, and the parapet round a roof, up to where the skin's cap covers it */
const SLAB = 0.34;
const PARAPET = 1.15;
/** How much wider a window is in the skin than in the wall */
const SPLAY = 0.45;

const win = (side: Side, from: number, to: number, y0: number, y1: number): Opening => ({ side, from, to, y0, y1 });
const way = (side: Side, middle: number, width: number, y0: number, height: number): Opening =>
  ({ side, from: middle - width / 2, to: middle + width / 2, y0, y1: y0 + height, door: true });

interface Volume {
  y0: number;
  ceiling: number;
  /** How high the skin goes along a side; `spans` are where it differs */
  top: number;
  spans: Partial<Record<Side, [from: number, to: number, top: number][]>>;
  openings: Opening[];
}
const VOLUMES: Record<Key, Volume> = {
  ground: {
    y0: 0, ceiling: F - SLAB, top: F - SLAB, spans: {},
    openings: [
      way('north', -7, 3.6, 0, 3), way('east', -4, 3.6, 0, 3), way('south', 3.6, 3.6, 0, 3), way('west', 5.2, 3.6, 0, 3),
      win('north', -13.6, -10, 0.6, 4.4), win('north', -4.4, 2.2, 0.35, 4.6), win('south', -13.6, -10.2, 0.8, 4.4), win('south', -8.6, 0.8, 0.8, 4.6),
    ],
  },
  first: {
    y0: F, ceiling: S - SLAB, top: S + PARAPET,
    // the top volume stands on the middle, so the skin stops under its floor
    spans: { north: [[-14, 10, S - SLAB + 0.02]], south: [[-14, 10, S - SLAB + 0.02]] },
    openings: [
      way('south', 13, 3.6, F, 3),
      win('north', -12.6, -1.6, F + 0.8, F + 4), win('north', 8.4, 13.4, F + 0.8, F + 4.4), win('east', 2.6, 6.4, F + 0.8, F + 4.4), win('south', -12.4, 2.4, F + 1, F + 3.9),
    ],
  },
  second: {
    y0: S, ceiling: R - SLAB, top: R + PARAPET,
    // the last flight lands through the skin
    spans: { west: [[13, 15, R - 0.01]] },
    openings: [
      way('west', 4.6, 2, S, 2.6), way('east', 0, 3.6, S, 3),
      win('north', -7.4, 1.4, S + 0.8, S + 3.8), win('east', 11.6, 18.6, S + 0.7, S + 4.2), win('west', 18.4, 23.4, S + 0.7, S + 4.2),
      win('south', -12.4, -5, S + 0.5, S + 4.4), win('south', 1, 8.4, S + 0.5, S + 4.4),
    ],
  },
};

type P = [number, number, number];
/** Loose flat quads gathered into one mesh */
class Quads {
  private pos: number[] = [];
  add(a: P, b: P, c: P, d: P): void {
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  mesh(name: string, mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((this.pos.length / 3) * 2).fill(0), 2));
    g.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.castShadow = name === 'skin';
    m.receiveShadow = true;
    return m;
  }
}

const between = (cuts: number[], from: number, to: number) =>
  [...new Set([from, ...cuts.filter((c) => c > from && c < to), to])].sort((a, b) => a - b);

/** One volume's four sides: where the wall and the skin are at a distance `t` along them (x on north and south, z on the others) */
function sidesOf(key: Key) {
  const v = GALLERY_VOLUMES[key], g = GALLERY_VOLUMES.ground;
  const cx = v.x - g.x, cz = v.z - g.z;
  const [c, s] = [Math.cos(v.yaw), Math.sin(v.yaw)];
  const off = v.yaw ? STANDOFF : 0;
  const hx = (v.w / 2) * c + (v.d / 2) * Math.abs(s) + off, hz = (v.w / 2) * Math.abs(s) + (v.d / 2) * c + off;
  const corner = (a: number, b: number): [number, number] => [cx + a * c + b * s, cz - a * s + b * c];
  const side = (p: [number, number], q: [number, number], alongX: boolean, sign: number) => {
    const [t0, t1] = alongX ? [p[0], q[0]] : [p[1], q[1]];
    const [o0, o1] = alongX ? [p[1], q[1]] : [p[0], q[0]];
    const mid = alongX ? cx : cz, half = (alongX ? v.w : v.d) / 2;
    const face = (alongX ? cz : cx) + sign * (alongX ? v.d : v.w) / 2;
    const at = (t: number, out: number, y: number): P => (alongX ? [t, y, out] : [out, y, t]);
    return {
      t0, t1, in0: mid - half, in1: mid + half,
      skin: (t: number, y: number, lift = 0) => at(t, o0 + ((o1 - o0) * (t - t0)) / (t1 - t0) + sign * lift, y),
      wall: (t: number, y: number, depth = 0) => at(Math.min(mid + half, Math.max(mid - half, t)), face - sign * depth, y),
    };
  };
  const nw = corner(-hx, -hz), ne = corner(hx, -hz), sw = corner(-hx, hz), se = corner(hx, hz);
  return { north: side(nw, ne, true, -1), south: side(sw, se, true, 1), west: side(nw, sw, false, -1), east: side(ne, se, false, 1) };
}

/** Skin, window reveals, glass and the rooms' own walls, for the volumes asked for */
export function buildGalleryShell(keys: Key[] = ['ground', 'first', 'second']): THREE.Mesh[] {
  const kit = createInteriorKit(new THREE.Group());
  const skin = new Quads(), warm = new Quads(), seams = new Quads(), reveal = new Quads(), glass = new Quads(), wall = new Quads();
  for (const key of keys) {
    const { y0, ceiling, top, spans, openings } = VOLUMES[key];
    const outer = key === 'ground' ? warm : skin;
    const base = key === 'ground' ? 0 : y0 - SLAB;
    const flare = key === 'ground' ? 0 : SPLAY;
    for (const [name, sd] of Object.entries(sidesOf(key)) as [Side, ReturnType<typeof sidesOf>[Side]][]) {
      const mine = openings.filter((o) => o.side === name).map((o) => ({ ...o, splay: o.door ? 0 : flare }));
      const steps = spans[name] ?? [];
      const topAt = (t: number) => steps.find(([a, b]) => t > a && t < b)?.[2] ?? top;
      const ends = steps.flatMap(([a, b]) => [a, b]);
      const cut = mine.map((o) => ({ from: o.from - o.splay, to: o.to + o.splay, y0: o.y0 - o.splay, y1: o.y1 + o.splay }));
      /** A side as rectangles, leaving out what `holes` cover */
      const tiles = (ts: number[], ys: (t: number) => number[], holes: { from: number; to: number; y0: number; y1: number }[], put: (a: number, b: number, lo: number, hi: number) => void) => {
        for (let i = 1; i < ts.length; i++) {
          const mt = (ts[i - 1] + ts[i]) / 2, levels = ys(mt);
          for (let k = 1; k < levels.length; k++) {
            const my = (levels[k - 1] + levels[k]) / 2;
            if (!holes.some((h) => mt > h.from && mt < h.to && my > h.y0 && my < h.y1)) put(ts[i - 1], ts[i], levels[k - 1], levels[k]);
          }
        }
      };
      const ts = between([...ends, ...cut.flatMap((h) => [h.from, h.to])], sd.t0, sd.t1);
      const ys = (t: number) => between(cut.flatMap((h) => [h.y0, h.y1]), base, topAt(t));
      tiles(ts, ys, cut, (a, b, lo, hi) => outer.add(sd.skin(a, lo), sd.skin(b, lo), sd.skin(b, hi), sd.skin(a, hi)));
      // panel joints
      if (key !== 'ground') for (let t = Math.ceil(sd.t0 / 4) * 4 + 2; t < sd.t1; t += 4) {
        tiles([t - 0.025, t + 0.025], ys, cut, (a, b, lo, hi) => seams.add(sd.skin(a, lo, 0.03), sd.skin(b, lo, 0.03), sd.skin(b, hi, 0.03), sd.skin(a, hi, 0.03)));
      }
      // closed above and below, out to the skin
      if (key !== 'ground') {
        const caps = between(ends, sd.t0, sd.t1);
        for (let i = 1; i < caps.length; i++) {
          const [a, b] = [caps[i - 1], caps[i]];
          // the skin's corners sit beside the room's, so join corner to corner
          const near = (t: number) => (t === sd.t0 ? sd.in0 : t === sd.t1 ? sd.in1 : t);
          for (const y of [base + 0.01, topAt((a + b) / 2)]) skin.add(sd.skin(a, y), sd.skin(b, y), sd.wall(near(b), y, 0.3), sd.wall(near(a), y, 0.3));
          if (i > 1) {
            const [lo, hi] = [topAt((caps[i - 2] + a) / 2), topAt((a + b) / 2)].sort((p, q) => p - q);
            skin.add(sd.skin(a, lo), sd.wall(a, lo, 0.3), sd.wall(a, hi, 0.3), sd.skin(a, hi));
          }
        }
      }
      // the room's wall, seen from inside
      const holes = mine.map(({ from, to, y0: lo, y1: hi }) => ({ from, to, y0: lo, y1: hi }));
      tiles(between(holes.flatMap((h) => [h.from, h.to]), sd.in0, sd.in1), () => between(holes.flatMap((h) => [h.y0, h.y1]), y0, ceiling + 0.01), holes,
        (a, b, lo, hi) => wall.add(sd.wall(a, lo, WALL), sd.wall(b, lo, WALL), sd.wall(b, hi, WALL), sd.wall(a, hi, WALL)));
      // the openings' slanted sides, and glass a little way in
      for (const o of mine) {
        const p = o.splay;
        const inner = [sd.wall(o.from, o.y0, WALL), sd.wall(o.to, o.y0, WALL), sd.wall(o.to, o.y1, WALL), sd.wall(o.from, o.y1, WALL)];
        const outerRim = [sd.skin(o.from - p, o.y0 - p), sd.skin(o.to + p, o.y0 - p), sd.skin(o.to + p, o.y1 + p), sd.skin(o.from - p, o.y1 + p)];
        for (let k = 0; k < 4; k++) if (!o.door || k) reveal.add(inner[k], inner[(k + 1) % 4], outerRim[(k + 1) % 4], outerRim[k]);
        if (o.door) continue;
        const pane = inner.map((q, k) => q.map((n, axis) => n + (outerRim[k][axis] - n) * 0.7) as P);
        glass.add(pane[0], pane[1], pane[2], pane[3]);
      }
    }
  }
  const pane = kit.glow(0x3f6478, 0xffc987, 0.02, 0.75);
  Object.assign(pane, { roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.55, depthWrite: false });
  return [
    skin.mesh('skin', kit.glow(0xf2efe8, 0xffdcc0, 0, 0.1)), warm.mesh('skin', kit.glow(0xd9d4c8, 0xffd0a8, 0, 0.06)), seams.mesh('skin', kit.std(0xb9b4a8, 0.9)),
    reveal.mesh('reveal', kit.glow(0xe9e2d2, 0xffcf8f, 0.04, 0.55)), glass.mesh('glass', pane), wall.mesh('wall', kit.std(0xf0ede6, 0.9)),
  ].filter((m) => m.geometry.getAttribute('position').count > 0);
}

/** The whole outside: skins, sawtooth skylights, the red tower, colour blocks, neon on the quay and the name */
export function dressGalleryShell(group: THREE.Group): void {
  const kit = createInteriorKit(group);
  group.add(...buildGalleryShell());
  const white = kit.std(0xf2efe8, 0.8);
  const red = kit.std(0xd8362a, 0.6);
  const yellow = kit.std(0xf2b51d, 0.6);
  const cobalt = kit.std(0x1f4fc4, 0.6);
  const dark = kit.std(0x2b2e33, 0.5, 0.3);
  const skylight = kit.glow(0x7fa5b8, 0xffd9a0, 0.03, 1.1);
  const pink = kit.glow(0xff7fc0, 0xff3fa4, 0.7, 3);
  const cyan = kit.glow(0x86f0ff, 0x26e0ff, 0.6, 2.8);
  const gold = kit.glow(0xffef9a, 0xffe14a, 0.6, 2.8);

  // sawtooth skylights over the great hall: glass to the north, white slopes to the south
  for (const z of SAWTEETH) {
    const tooth = new THREE.Shape([new THREE.Vector2(-1.2, 0), new THREE.Vector2(1.2, 0), new THREE.Vector2(-1.2, 3)]);
    const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(tooth, { depth: 18, bevelEnabled: false }), white);
    wedge.rotation.y = -Math.PI / 2;
    wedge.position.set(7, R, z);
    wedge.castShadow = true;
    group.add(wedge);
    kit.box(skylight, 17.4, 2.5, 0.08, -2, R + 1.45, z - 1.22);
  }
  // the way in through the roof: a raised glass light with one leaf folded back
  for (const [x, z, w, d] of [[7, 1.7, 3.2, 0.12], [7, 4.7, 3.2, 0.12], [8.55, 3.2, 0.12, 3]]) kit.box(dark, w, 0.3, d, x, R + 0.15, z);
  const leaf = kit.box(skylight, 0.06, 1.5, 2.7, 8.75, R + 0.95, 3.2);
  leaf.rotation.z = -0.18;

  // the red stair tower: half a drum against the west wall, with a slit of light down it
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 20, 20, 1, false, Math.PI, Math.PI), red);
  drum.scale.x = 0.7;
  drum.position.set(-19, 10, -1);
  drum.castShadow = true;
  group.add(drum);
  const back = kit.box(red, 0.12, 20 - S, 8, -19.02, (20 + S) / 2, -1);
  back.castShadow = true;
  kit.box(skylight, 0.12, 16.5, 0.7, -21.82, 10, -1);

  // colour: yellow by the van bay and over the front door, cobalt at the quay door
  kit.box(yellow, 0.1, 5.1, 9, 21.06, 2.6, 3).castShadow = true;
  kit.box(yellow, 4.6, 0.28, 1.5, -7, 3.35, -8.7).castShadow = true;
  kit.box(cobalt, 4.6, 0.28, 1.6, 3.6, 3.35, 8.75).castShadow = true;

  // neon: three rings standing on the quay, and a line of light under each overhang
  kit.box(dark, 2.6, 0.7, 1.6, 10.5, 0.41, 13);
  ([[pink, 2.1, 2.9, 0], [cyan, 1.6, 3.5, 0.9], [gold, 1.1, 4.1, 1.8]] as const).forEach(([mat, r, y, yaw], i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 8, 36), mat);
    ring.position.set(10.1 + i * 0.4, y, 13);
    ring.rotation.set(0.25 * i, yaw, 0);
    group.add(ring);
  });
  const sides = { first: sidesOf('first'), second: sidesOf('second') };
  const tube = (mat: THREE.Material, side: ReturnType<typeof sidesOf>[Side], y: number) => {
    const a = new THREE.Vector3(...side.skin(side.t0, y, -0.25)), b = new THREE.Vector3(...side.skin(side.t1, y, -0.25));
    const rod = kit.box(mat, 0.1, 0.1, a.distanceTo(b), (a.x + b.x) / 2, y, (a.z + b.z) / 2);
    rod.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    rod.receiveShadow = false;
  };
  tube(pink, sides.first.north, F - SLAB - 0.06);
  tube(cyan, sides.second.south, S - SLAB - 0.06);

  // the name, on the white hall's street face
  const name = sides.first.north;
  const [x, , z] = name.skin(19.2, 0, 0.03);
  kit.sign('TIDELINE', 'ART GALLERY', 10, 2.5, x, F + 2.8, z, Math.PI + GALLERY_VOLUMES.first.yaw, { bg: '#f2efe8', fg: '#1f4fc4', trim: '#d8362a' }, white);
}
