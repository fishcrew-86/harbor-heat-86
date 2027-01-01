import * as THREE from 'three';
import { ceilingOf, DOOR_H, DOOR_W, INNER_T, solidRuns, WALL_T, walkInFrame, type RoomKind, type WalkIn } from '../data/walkIns';
import { storeyOf, type UpperFloor } from '../data/upperFloors';
import type { BuildingDef } from '../data/types';
import { pieceSize } from '../data/furniture';
import { drawPieces, makePalette } from './furnitureMeshes';
import { modules } from './furnitureArt';
import { hasArt, type ArtPlacement } from './artModels';
import { createInteriorKit, mergeStatic } from './interiorKit';
import { nearOnly } from './nearDetail';
import { createFitter, drawFittings, face, hasRoomArt, hungAt, leanOn, placed, type Face } from './roomArt';
import { floorMap, FLOORS, mapToMetres, shadeMap, SHADES, sharedMap, type Shade } from './roomPatterns';
import { PRINTS, type PrintName } from './roomPrints';
import { neonText } from './shopInteriorKit';
import { STYLES } from './walkInStyles';

/** How the buildings in data/walkIns.ts look: real walls with see-through windows round one furnished floor. */
const N = Math.PI;
/** [from, to, sill, head] along a wall */
type Hole = [number, number, number, number];
const GAP_H = 2.25;
const FLOOR = 0.1;

const windowsAlong = (len: number): Hole[] => {
  const n = Math.max(1, Math.floor(len / 5.5));
  return Array.from({ length: n }, (_, i): Hole => {
    const mid = ((i + 0.5) / n - 0.5) * len;
    return [mid - 0.85, mid + 0.85, 1.05, 2.4];
  });
};

/** The names over the counter, where the one outside is too long or says too much */
const SIGNS: Record<string, string> = {
  bldg_front_pawn: 'Apex Pawn', bldg_outskirts_chop: 'Rustvale Salvage', bldg_credit_mezzanine: 'The Mezzanine', bldg_lab_terrace: 'Sky Terrace', exchange_roof: 'The Roof Room',
  bldg_outskirts_freight: 'Bayline Freight', bldg_east_freight: 'East Freight', bldg_front_respray: 'Quick-Spray', exchange_garage_office: 'Exchange Garage', bldg_scrapyard_annex: 'Scrapyard Annex',
};
const STRAPS: Partial<Record<RoomKind, string[]>> = {
  shop: ['CASH OR CARD', 'ASK AT THE COUNTER', 'OPEN SATURDAYS'], pawn: ['WE BUY · SELL · LOAN'], cafe: ['HOT COFFEE ALL DAY'], motel: ['VACANCIES', 'COLOR TV'], arcade: ['CHANGE GIVEN'], cinema: ['TWO SHOWS NIGHTLY'], bath: ['TOWELS 50c'], club: ['MEMBERS ONLY'],
};
const DARK_TRIM: RoomKind[] = ['arcade', 'cinema', 'club'];
/** Floor paint, one metre of it: worn, and fading out at both edges so a far-off line thins instead of breaking up */
const floorPaint = () => sharedMap('floor-paint', (ctx, w, h) => {
  const across = ctx.createLinearGradient(0, 0, w, 0);
  for (const [at, a] of [[0, 0], [0.12, 0], [0.32, 1], [0.68, 1], [0.88, 0], [1, 0]]) across.addColorStop(at, `rgba(184,146,58,${a})`);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.15 + ((i * 7) % 5) * 0.07})`;
    ctx.fillRect((i * 29) % w, (i * 53) % h, 3 + (i % 4) * 2, 4 + (i % 5) * 3);
  }
}, 64, 256);
/** How far the blind in art/baku/rooms.js is let down */
const BLIND_DROP = 0.62;
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** The ground floor and, for a house, the walls to the eaves. sceneBuilder draws everything above and the signs */
export function dressWalkIn(outer: THREE.Group, b: BuildingDef, spec: WalkIn): void {
  const group = new THREE.Group();
  const f = walkInFrame(spec.door, b);
  group.rotation.y = f.yaw;
  outer.add(group);
  const room = nearOnly(new THREE.Group(), 50);
  group.add(room);
  const shell = createInteriorKit(group);
  const kit = createInteriorKit(room);
  // a directory board lists the same floors as its [E] text: "DIRECTORY: 1 Lobby · 2-5 Offices"
  const floors = spec.pieces.find((p) => p.kind === 'directory')?.text?.replace(/^.*?: /, '').split(' · ').map((l): [string, string] => [l.split(' ')[0], l.slice(l.indexOf(' ') + 1)]);
  const m = makePalette(kit, spec.look, b.name, 'stocks', floors);
  const { W, D } = f;
  const ceil = ceilingOf(b);
  const house = Boolean(b.houseRoof);
  const outside = shell.std(b.color, house ? 0.91 : 0.84);
  const plinth = shell.std(0x3a3e45, 0.88);
  const top = house ? b.height : ceil + 0.05;
  const { kind } = spec.look;
  const style = STYLES[kind];
  const pick = b.id.length + Number(b.id.replace(/\D/g, ''));
  const finish = style.walls[pick % style.walls.length];
  const plain = !hasRoomArt();
  /** A shared pattern in this room's colour, giving off a little of it so the corners between the lamps aren't black */
  const patterned = (shade: Shade, color: number, glow: number) => {
    const mat = kit.std(color, 0.88);
    const map = shadeMap(shade);
    if (map) Object.assign(mat, { map, emissiveMap: map, emissive: mat.color.clone(), emissiveIntensity: glow });
    return mat;
  };
  const paper = patterned(finish.over, finish.hue ?? spec.look.wall, 0.16);
  const under = finish.dado === 'wall' ? new THREE.Color(spec.look.wall).multiplyScalar(0.74).getHex() : finish.dado === 'wood' ? new THREE.Color(spec.look.wood).multiplyScalar(1.15).getHex() : finish.dado === 'seat' ? spec.look.seat : finish.dado;
  const dado = patterned(finish.under, under, 0.12);
  const lining = patterned(style.ceiling.shade, style.ceiling.color, 0.17);
  const trimColor = style.works ? 0x565e5c : DARK_TRIM.includes(kind) ? spec.look.wood : 0xe6ddc8;
  const casing = kit.std(trimColor, 0.75);
  const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
  const steel = finish.over === 'bricks' ? 0x7a4034 : 0x4c6068;
  const art = createFitter(room, {
    casing: trimColor, casing_dark: shade(trimColor, 0.72), wood: spec.look.wood, wood_dark: shade(spec.look.wood, 0.6), fabric: spec.look.seat, fabric_dark: shade(spec.look.seat, 0.68),
    trim: spec.look.trim, paint: steel, paint_dark: shade(steel, 0.66),
  });

  const wall = (k: typeof kit, mat: THREE.Material, len: number, holes: Hole[], t: number, top: number, out: number, side: 0 | 1 | 2 | 3, glazed: boolean) => {
    const [s, c] = [[0, -1], [-1, 0], [0, 1], [1, 0]][side];
    const put = (what: THREE.Material, a: number, z: number, y0: number, y1: number, thick: number) => {
      if (z - a < 0.01 || y1 - y0 < 0.01) return;
      const mid = (a + z) / 2;
      const o = k.box(what, s ? thick : z - a, y1 - y0, s ? z - a : thick, s ? s * out : mid, (y0 + y1) / 2, s ? mid : c * out);
      o.castShadow = what !== m.glass;
    };
    let at = -len / 2;
    for (const [a, z, sill, head] of holes) {
      put(mat, at, a, 0, top, t);
      put(mat, a, z, 0, sill, t);
      put(mat, a, z, head, top, t);
      if (glazed && sill > 0) {
        put(m.glass, a, z, sill, head, 0.03);
        for (const [p, q, y0, y1] of [[a - 0.09, a + 0.015, sill - 0.09, head + 0.09], [z - 0.015, z + 0.09, sill - 0.09, head + 0.09], [a, z, sill - 0.09, sill + 0.015], [a, z, head - 0.015, head + 0.09]]) put(casing, p, q, y0, y1, t + 0.1);
        const panes = Math.max(2, Math.round((z - a) / 1.6));
        for (let i = 1; i < panes; i++) put(casing, a + ((z - a) * i) / panes - 0.03, a + ((z - a) * i) / panes + 0.03, sill, head, 0.08);
      }
      at = z;
    }
    put(mat, at, len / 2, 0, top, t);
  };
  // a house has a window either side of its door; a shop or office has glass to the corners
  const edge = house ? 3.7 : W / 2 - 0.8;
  const [sill, head] = house ? [1.05, 2.4] : [0.8, 2.9];
  const beside = DOOR_W / 2 + (house ? 0.2 : 0.5);
  const { bay, indoors, windows } = spec;
  const front: Hole[] = indoors ? windows?.front ?? [] : [[-edge, -beside, sill, head], [-DOOR_W / 2, DOOR_W / 2, 0, DOOR_H], [beside, edge, sill, head]];
  const [sides, rear] = house ? [windowsAlong(D), windowsAlong(W)] : [windows?.left ?? [], windows?.rear ?? []];
  const opening = bay ?? spec.sideDoor;
  const right: Hole[] = opening ? [[opening.at - opening.width / 2, opening.at + opening.width / 2, 0, opening.height]] : house ? sides : windows?.right ?? [];
  const holes: [number, Hole[], number][] = [[W, front, D / 2], [D - WALL_T * 2, sides, W / 2], [W, rear, D / 2], [D - WALL_T * 2, right, W / 2]];
  holes.forEach(([len, cut, out], i) => {
    const side = i as 0 | 1 | 2 | 3;
    // upstairs the building's own face is outside this, and is only ever seen from the street
    wall(shell, outside, len, cut, indoors ? 0.16 : WALL_T, top, out - WALL_T / 2 - (indoors ? 0.06 : 0), side, true);
    if (!house && !indoors) wall(shell, plinth, len + (i % 2 ? WALL_T * 2 : 0.14), cut.map(([a, z, s]): Hole => [a, z, Math.min(s, 0.78), 0.8]), 0.1, 0.8, out + 0.03, side, false);
    wall(kit, paper, len - (i % 2 ? 0 : WALL_T * 2), cut, 0.03, ceil, out - WALL_T - 0.015, side, false);
  });

  const [hw, hd] = [W / 2 - WALL_T, D / 2 - WALL_T];
  const { pattern, colors } = style.floors[pick % style.floors.length];
  const map = floorMap(pattern, ...(colors ?? spec.look.floor));
  if (map) {
    const geo = new THREE.PlaneGeometry(hw * 2, hd * 2);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < 4; i++) uv.setXY(i, ((uv.getX(i) - 0.5) * hw * 2) / FLOORS[pattern].size, ((uv.getY(i) - 0.5) * hd * 2) / FLOORS[pattern].size);
    const floor = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.62, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.07 }));
    floor.rotation.x = -N / 2;
    floor.position.y = FLOOR; // over the 8 cm pavement that runs in under some buildings
    floor.receiveShadow = true;
    room.add(floor);
  }
  kit.box(lining, W - WALL_T * 2, 0.06, D - WALL_T * 2, 0, ceil + 0.03, 0);
  for (const w of spec.walls) {
    const put = (mat: THREE.Material, a: number, z: number, y0: number, y1: number, t: number) =>
      kit.box(mat, w.along === 'x' ? z - a : t, y1 - y0, w.along === 'x' ? t : z - a, w.along === 'x' ? (a + z) / 2 : w.at, (y0 + y1) / 2, w.along === 'x' ? w.at : (a + z) / 2);
    for (const [a, z] of solidRuns(w)) put(paper, a, z, 0, ceil, INNER_T);
    for (const [a, z] of w.gaps ?? []) {
      put(paper, a, z, w.head ?? GAP_H, ceil, INNER_T);
      if (w.head) continue;
      for (const [p, q, y0] of [[a, a + 0.07, 0.07], [z - 0.07, z, 0.07], [a, z, GAP_H - 0.07]]) put(casing, p, q, y0, GAP_H, INNER_T + 0.13);
    }
  }

  // every stretch of wall as it is seen from inside, split where another wall meets it
  const surf = WALL_T + 0.03;
  const faces: Face[] = [];
  const addFace = (nx: number, nz: number, at: number, q0: number, q1: number, cuts: Hole[]) => {
    const across = spec.walls.filter((w) => w.along === (nz ? 'z' : 'x') && w.at > q0 && w.at < q1 && at + (nx + nz) * 0.1 > w.from - 0.15 && at + (nx + nz) * 0.1 < w.to + 0.15).map((w) => w.at).sort((p, q) => p - q);
    const ends = [q0, ...across.flatMap((x) => [x - INNER_T / 2, x + INNER_T / 2]), q1];
    for (let i = 0; i < ends.length; i += 2) {
      const f = face(nx, nz, at, ends[i], ends[i + 1]);
      for (const [a, z, sill, head] of cuts) {
        if (z < f.q0 || a > f.q1) continue;
        if (sill) f.used.push([a - 0.3, z + 0.3, sill - 0.2, head + 0.3]);
        else { f.used.push([a - 0.16, z + 0.16, 0, head + 0.14]); f.doors.push([a, z, head]); }
      }
      faces.push(f);
    }
  };
  addFace(0, 1, -D / 2 + surf, -W / 2 + surf, W / 2 - surf, front);
  addFace(1, 0, -W / 2 + surf, -D / 2 + surf, D / 2 - surf, sides);
  addFace(0, -1, D / 2 - surf, -W / 2 + surf, W / 2 - surf, rear);
  addFace(-1, 0, W / 2 - surf, -D / 2 + surf, D / 2 - surf, right);
  const outerFaces = faces.length;
  for (const w of spec.walls) for (const s of [-1, 1]) {
    if (w.shaft === s) continue;
    const cuts = (w.gaps ?? []).map(([a, z]): Hole => [a, z, 0, w.head ?? GAP_H]);
    const end = (v: number, half: number) => Math.max(-half + 0.03, Math.min(half - 0.03, v));
    if (w.along === 'x') addFace(0, s, w.at + (s * INNER_T) / 2, end(w.from, hw), end(w.to, hw), cuts);
    else addFace(s, 0, w.at + (s * INNER_T) / 2, end(w.from, hd), end(w.to, hd), cuts);
  }
  const backs = leanOn(faces, spec.pieces);

  // mouldings and the lower wall; it stops under a shop window's sill
  const low = (f: Face) => Math.min(finish.height, ...f.used.filter(([, , sill]) => sill > 0).map(([, , sill]) => sill + 0.12));
  const lows = new Map(faces.map((f) => [f, low(f)] as const));
  for (const f of faces) {
    const h = lows.get(f)!;
    let at = f.q0;
    for (const [a, z] of [...[...f.doors].sort((p, q) => p[0] - q[0]), [f.q1, f.q1]]) {
      if (a - at > 0.02) {
        const [mid, len, off] = [(at + a) / 2, a - at, f.at + (f.nx + f.nz) * 0.015];
        kit.box(dado, f.nz ? len : 0.03, h - 0.07, f.nz ? 0.03 : len, f.nz ? mid : off, (h + 0.07) / 2, f.nz ? off : mid);
        if (plain) for (const y of [0.14, h]) kit.box(casing, f.nz ? len : 0.07, 0.08, f.nz ? 0.07 : len, f.nz ? mid : off, y, f.nz ? off : mid);
      }
      at = Math.max(at, z);
    }
    art.run(f, 'skirting', FLOOR - 0.01, 0.028);
    art.run(f, style.works ? 'bumper' : 'rail', h - 0.03, 0.01);
    if (style.cornice) art.run(f, style.cornice, ceil);
  }

  /** How far a rug can spread from its middle before it meets a wall */
  const spread = (x: number, z: number, rx: number, rz: number): [number, number] => {
    let [ax, az] = [Math.min(rx, hw - 0.15 - Math.abs(x)), Math.min(rz, hd - 0.15 - Math.abs(z))];
    for (const w of spec.walls) {
      const [across, along, reach] = w.along === 'x' ? [z, x, ax] : [x, z, az];
      if (along + reach < w.from || along - reach > w.to) continue;
      const room = Math.abs(w.at - across) - 0.15;
      if (w.along === 'x') az = Math.min(az, room); else ax = Math.min(ax, room);
    }
    return [ax, az];
  };
  const soft = ['house', 'flats', 'motel', 'light', 'club'].includes(kind);
  let hung = pick;
  const upAlready: [name: PrintName, x: number, z: number][] = [];
  /** Prints hang at eye height, or just clear of a tall lower wall */
  const picture = (f: Face, name: PrintName, q: number, slack: number) => art.picture(f, name, q, slack, style.framed, Math.max(1.74, lows.get(f)! + 0.16 + PRINTS[name].size[1] / 2 / (style.framed ? 0.86 : 1)));
  /** Hangs the next print in turn, or the one whose copies are farthest off once they have all been used */
  const nextPicture = (f: Face, q: number, slack: number): boolean => {
    const [x, z] = art.spot(f, q, 0);
    const away = (name: PrintName) => Math.min(...upAlready.map(([n, px, pz]) => (n === name ? Math.hypot(px - x, pz - z) : Infinity)));
    const turn = style.prints.map((_, i) => style.prints[(hung + i) % style.prints.length]);
    const name = turn.reduce((best, n) => (away(n) > away(best) ? n : best));
    hung++;
    if (!picture(f, name, q, slack)) return false;
    upAlready.push([name, x, z]);
    return true;
  };
  const hang = (f: Face, name: string, q: number, slack: number, y?: number) => art.hang(f, name, q, slack, (y ?? hungAt(name)) < lows.get(f)! + 0.12 ? 0.042 : 0, y);

  // the name of the place, on the biggest wall that has room for it
  const title = SIGNS[b.id] ?? b.name;
  if (style.sign) for (const f of [faces[2], ...[...faces].sort((p, q) => q.q1 - q.q0 - (p.q1 - p.q0))]) {
    const w = Math.min(4, 1.1 + title.length * 0.2, (f.q1 - f.q0) * 0.6);
    const h = w * 0.27;
    const y = ceil - 0.42 - h;
    const q = art.find(f, (f.q0 + f.q1) / 2, y, w + 0.14, h, (f.q1 - f.q0) / 2);
    if (q === null) continue;
    art.take(f, q, y, w + 0.14, h);
    const [x, z] = art.spot(f, q, 0.05);
    if (style.sign === 'plate') kit.sign(title.toUpperCase(), '', w, h * 0.8, x, y + h / 2, z, art.yawOf(f), { bg: style.works ? '#2f4a46' : '#2d3a40', fg: '#f1e6c8', trim: '#c9a45c' }, casing);
    else {
      const board = kit.box(m.dark, w + 0.12, h + 0.12, 0.08, x, y + h / 2, z);
      board.rotation.y = art.yawOf(f);
      const [sx, sz] = art.spot(f, q, 0.1);
      const strap = STRAPS[kind]?.[pick % STRAPS[kind]!.length] ?? '';
      const inks = [['#ff9a3c', '#2fe6d0'], ['#ff7fae', '#ffd166'], ['#ffd166', '#ff6a55']][pick % 3];
      kit.face(neonText([[title, inks[0], 0.42, 0.56], [strap, inks[1], 0.17, 0.83]], inks[1]), w, h, sx, y + h / 2, sz, art.yawOf(f), true);
    }
    break;
  }

  // the street door, and a switch beside every doorway
  if (!house && !indoors && ceil > 3.4) art.on(faces[0], 'exit', 0, 2.95);
  if (house) hang(faces[0], 'switch', edge + 0.45, 0.6);
  else if (!indoors) art.on(faces[0], 'switch', 1.85, 1.15);
  const mat = kind === 'house' || soft ? 'doormat' : 'mat_rubber';
  if (!indoors) art.add(mat, 0, FLOOR, -hd + 0.85);
  for (const f of faces.slice(outerFaces)) for (const [, z] of f.doors) hang(f, 'switch', z + 0.32, 0.25);

  // windows: curtains on a rod, or blinds half down
  faces.slice(0, outerFaces).forEach((f) => {
    for (const [a, z, sill, head] of f.nz === 1 ? front : f.nz ? rear : f.nx === 1 ? sides : right) {
      if (!sill || a > f.q1 || z < f.q0) continue;
      const w = Math.max(0.5, Math.min(0.95, (z - a) * 0.15));
      if (style.windows === 'curtains') {
        const top = head + 0.2;
        const out = Math.min(0.2, a - f.q0 - 0.02, f.q1 - z - 0.02);
        for (const q of [a + w / 2 - out, z - w / 2 + out]) art.on(f, 'curtain', q, sill - 0.13, 0.03, [w, top - sill + 0.13, 1]);
        art.on(f, 'run_rod', (a + z) / 2, top - 0.02, 0.01, [z - a + out * 2, 1, 1]);
        for (const q of [a - out, z + out - 0.05]) art.on(f, 'rod_end', q, top - 0.02, 0.01);
      } else if (style.windows === 'blinds') {
        const { at, stretch } = modules(z - a, 1.45);
        at.forEach((q, i) => art.on(f, 'blind', (a + z) / 2 + q, head + 0.05, 0.03, [stretch * 1.45, indoors ? (head + 0.05 - sill) / BLIND_DROP : 0.85 + mod(i * 7 + pick, 3) * 0.28, 1])); // upstairs they are shut: the wall outside has windows of its own
      }
    }
  });

  // rugs before the sofas, under the beds and the dining table, and a picture over what stands against a wall
  for (const p of spec.pieces) {
    const yaw = ((p.turn ?? 0) * N) / 2;
    const [fx, fz] = [Math.round(Math.sin(yaw)), Math.round(Math.cos(yaw))];
    const { depth } = pieceSize(p);
    if (soft && (p.kind === 'bed' || p.kind === 'sofa')) {
      const reach = p.kind === 'sofa' ? 1.5 : 0.7;
      const [w, d] = p.kind === 'sofa' ? [3, 2] : [2.5, 2];
      const [x, z] = [p.x + fx * reach, p.z + fz * reach];
      const [ax, az] = spread(x, z, fx ? d / 2 : w / 2, fx ? w / 2 : d / 2);
      if (Math.min(ax, az) > 0.5) art.add('rug', x, FLOOR, z, yaw, [(fx ? az : ax) / 1.55, 1, fx ? ax : az]);
    } else if (house && p.kind === 'table' && p.dep === 1) {
      const [ax, az] = spread(p.x, p.z, 1.5, 1.5);
      const k = Math.min(1.4, ax / 1.1, az / 0.88);
      if (k > 0.8) art.add('rug_round', p.x, FLOOR, p.z, 0, [k, 1, k]);
    } else if (style.works && p.kind === 'workbench') art.add('mat_rubber', p.x + fx * (depth / 2 + 0.5), FLOOR, p.z + fz * (depth / 2 + 0.5), yaw, [0.9, 1, 0.62]);
    const f = backs.get(p);
    if (f && ['sofa', 'bed', 'piano', 'files', 'desk'].includes(p.kind)) nextPicture(f, f.nz ? p.x : p.z, 0.35);
  }

  // the rest in turn round the walls, no more than a few of each to a building
  if (style.heat) for (const [i, f] of faces.entries()) {
    const windows = i < outerFaces && house ? (f.nz === 1 ? front : f.nz ? rear : sides).filter(([a, z, sill]) => sill && a > f.q0 && z < f.q1) : [];
    if (windows.length) hang(f, 'radiator', (windows[0][0] + windows[0][1]) / 2, 0.3);
    else if (i < outerFaces && !house) hang(f, 'radiator', (f.q0 + f.q1) / 2, 2);
  }
  const left = new Map<string, number>();
  const most = 1 + Math.floor((W * D) / 240);
  let turn = pick;
  for (const f of [...faces].sort((p, q) => q.q1 - q.q0 - (p.q1 - p.q0))) {
    const n = Math.floor((f.q1 - f.q0) / style.step);
    for (let i = 0; i < n; i++) {
      const q = f.q0 + ((i + 0.5) * (f.q1 - f.q0)) / n;
      for (let tries = 0; tries < 5; tries++) {
        const name = style.decor[turn++ % style.decor.length];
        if (name === 'print') { if (nextPicture(f, q, style.step * 0.35)) break; continue; }
        if (name !== 'sconce' && (left.get(name) ?? 0) >= most) continue;
        if (!hang(f, name, q, style.step * 0.35)) continue;
        left.set(name, (left.get(name) ?? 0) + 1);
        break;
      }
    }
    for (let q = f.q0 + 1.1; q < f.q1 - 0.4; q += 4.6) hang(f, 'socket', q, 0.8);
    if (!house && f.q1 - f.q0 > 5) hang(f, 'grille', f.q0 + (f.q1 - f.q0) * 0.3, 2, ceil - (style.beams ? 1 : 0.72));
  }

  // the ceiling: beams clear of the lamps, then what hangs between them
  const clear = (x: number, z: number, r: number, lamps = r) => Math.abs(x) < hw - r && Math.abs(z) < hd - r && !spec.lamps.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < lamps)
    && !spec.walls.some((w) => (w.along === 'x' ? Math.abs(w.at - z) < r && x > w.from - r && x < w.to + r : Math.abs(w.at - x) < r && z > w.from - r && z < w.to + r));
  const beams = (alongX: boolean) => {
    const [half, other] = alongX ? [hd, hw] : [hw, hd];
    const n = Math.max(1, Math.round((half * 2) / 3.6) - 1);
    for (let i = 1; i <= n; i++) {
      let q = -half + (i * half * 2) / (n + 1);
      for (const [lx, lz] of spec.lamps) { const l = alongX ? lz : lx; if (Math.abs(l - q) < 0.5) q = l + (q >= l ? 0.5 : -0.5); }
      art.add(`run_${style.beams}`, alongX ? 0 : q, ceil, alongX ? q : 0, alongX ? 0 : N / 2, [other * 2 - 0.06, 1, 1]);
      for (const s of [-1, 1]) {
        const [x, z] = alongX ? [s * (other - 0.04), q] : [q, s * (other - 0.04)];
        if (style.beams === 'ibeam') art.add('beam_shoe', x, ceil, z, alongX ? 0 : N / 2);
        else art.add('beam_bracket', x, ceil, z, alongX ? (-s * N) / 2 : s > 0 ? N : 0);
      }
    }
  };
  if (style.beams) {
    beams(W <= D);
    if (style.coffers) beams(W > D);
  }
  if (style.works) {
    // a duct down the length of the room, pipes along the back, and the walkway painted on the floor
    const [length, half] = W > D ? [hw, hd] : [hd, hw];
    let q = half * 0.52;
    for (const [lx, lz] of spec.lamps) { const l = W > D ? lz : lx; if (Math.abs(l - q) < 0.65) q = l + (q >= l && l + 0.65 < half - 0.5 ? 0.65 : -0.65); }
    const n = Math.floor((length * 2 - 1.8) / 2);
    const along = (model: string, a: number, flip = false) => art.add(model, W > D ? a : q, ceil - 0.31, W > D ? q : a, (W > D ? 0 : N / 2) + (flip ? N : 0));
    for (let i = 0; i < n; i++) {
      along('duct', (i - (n - 1) / 2) * 2);
      if (i % 2 === 0) along('duct_outlet', (i - (n - 1) / 2) * 2 + 0.4);
    }
    for (const s of [-1, 1]) along('duct_end', s * n, (s < 0) !== (W <= D));
    const pipes = Math.floor((hw * 2 - 0.8) / 2);
    for (let i = 0; i < pipes; i++) art.add('pipes', (i - (pipes - 1) / 2) * 2, ceil - 0.31, hd - 0.32);
    for (const s of [-1, 1]) if (art.free(faces[2], s * (hw - 0.5), 0.1, 0.3, 3)) {
      art.take(faces[2], s * (hw - 0.5), 0.1, 0.4, 3);
      art.on(faces[2], 'riser', s * (hw - 0.5), FLOOR, 0.03, [1, ceil - 0.4 - FLOOR, 1]);
      art.on(faces[2], 'valve', s * (hw - 0.5), 1.75, 0.03);
    }
    const stop = Math.min(hd - 1, ...spec.pieces.filter((p) => Math.abs(p.x) - pieceSize(p).width / 2 < 1.7).map((p) => p.z - Math.max(pieceSize(p).depth, (p.turn ?? 0) % 2 ? pieceSize(p).width : 0) / 2 - 0.35));
    const start = -hd + 0.1;
    // flat, as the sides of a raised line break into dashes far off, and 4 mm up so it never fights the floor
    const paint = floorPaint();
    const yellow = new THREE.MeshStandardMaterial({ map: paint, color: paint ? 0xffffff : 0xb8923a, roughness: 0.85, transparent: true, depthWrite: false });
    const line = (len: number, x: number, z: number, turned: boolean) => {
      const geo = new THREE.PlaneGeometry(0.17, len);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < 4; i++) uv.setY(i, uv.getY(i) * len);
      const strip = new THREE.Mesh(geo, yellow);
      strip.rotation.set(-N / 2, 0, turned ? N / 2 : 0);
      strip.position.set(x, FLOOR + 0.004, z);
      room.add(strip);
    };
    for (const s of [-1, 1]) line(stop - start, s * 1.5, (stop + start) / 2, false);
    if (stop < hd - 1.5) line(2.9, 0, stop - 0.05, true);
    art.add('drain', 0, FLOOR, Math.min(start + 3.2, stop - 0.6));
  }
  spec.lamps.forEach(([x, z], i) => {
    const what = style.overhead[mod(i + pick, style.overhead.length)];
    if (what === 'fan') return;
    for (const [dx, dz] of [[1.8, 0.6], [-1.8, -0.6], [0.6, 1.8], [-0.6, -1.8]]) if (clear(x + dx, z + dz, 0.45, 1)) { art.add(what, x + dx, ceil, z + dz); break; }
  });
  // a fan between two lamps that share a room, where the ceiling is clear for it
  if ((soft && kind !== 'light') || style.overhead.includes('fan')) {
    let fans = kind === 'house' ? 1 : 1 + Math.floor((W * D) / 200);
    for (const [i, [ax, az]] of spec.lamps.entries()) for (const [cx, cz] of spec.lamps.slice(i + 1)) {
      const [x, z] = [(ax + cx) / 2, (az + cz) / 2];
      if (fans < 1 || !clear(x, z, 1.1, 1.3) || spec.walls.some((w) => (w.along === 'x' ? (az - w.at) * (cz - w.at) < 0 : (ax - w.at) * (cx - w.at) < 0))) continue;
      fans--;
      art.add('fan', x, ceil, z, i);
    }
  }
  art.draw();
  const meshes = room.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
  for (const [mat, name] of [[paper, finish.over], [dado, finish.under], [lining, style.ceiling.shade]] as const) mapToMetres(meshes.filter((o) => o.material === mat), SHADES[name].size as [number, number]);

  const lamps: ArtPlacement[] = [];
  for (const [x, z] of spec.lamps) {
    if (!plain) lamps.push(placed(`room_${style.lamp}`, x, ceil, z, 0, [1, 1, 1], { fabric: spec.look.seat, trim: spec.look.trim, casing: trimColor }));
    else if (house) kit.cyl(m.lamp, 0.24, 0.12, x, ceil - 0.08, z, 'y', 14);
    else {
      kit.box(m.dark, 1.5, 0.08, 0.36, x, ceil - 0.04, z);
      kit.box(m.lamp, 1.4, 0.05, 0.26, x, ceil - 0.1, z);
    }
    kit.light(spec.look.light, house ? 13 : 15, house ? 12 : 13, x, ceil - 0.95, z);
  }
  // shelves and machines out on the floor are seen from behind too: packets on a pegboard, or a ribbed steel back
  if (!plain && hasArt('shop_pegs')) for (const p of spec.pieces) if (!backs.has(p) && ['shelf', 'bookcase', 'jukebox', 'cabinet'].includes(p.kind)) {
    const back = (((p.turn ?? 0) + 2) * N) / 2;
    const { width, depth, height } = pieceSize(p);
    const [bx, bz] = [Math.round(Math.sin(back)), Math.round(Math.cos(back))];
    const goods = p.kind === 'shelf';
    const n = goods ? Math.max(1, Math.round(width / 1.2)) : 1;
    const wide = goods ? width - 0.04 : width * 0.8;
    const tall = goods ? height - 0.1 : height * 0.68;
    const wood = shade(spec.look.wood, 1.1);
    const tint: Record<string, number> = goods ? { paint: 0xd8cba8, paint_dark: 0x8a7c5c, trim: wood, stock_a: [0xb8332a, 0x4f8a48][mod(Math.round(p.x), 2)], stock_b: 0xe3b13a, stock_c: 0x2f6f78 } : { paint: wood, paint_dark: shade(wood, 0.6), trim: spec.look.trim };
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * wide;
      lamps.push(placed(goods ? 'shop_pegs' : 'shop_steel_side', p.x + bx * (depth / 2 - 0.01) + bz * u, FLOOR + 0.05, p.z + bz * (depth / 2 - 0.01) - bx * u, back, [wide / n, tall, goods ? 0.8 : 1], tint));
    }
  }
  drawFittings(room, lamps);
  // the front step, the path light and a hood over the doors
  // (short at a shop, whose door opens straight onto the pavement)
  const step = house ? 1.3 : 0.6;
  if (!indoors) {
    shell.box(shell.std(0xa49d8e, 0.94), DOOR_W + 0.7, 0.1, step, 0, 0.05, -D / 2 - 0.03 - step / 2);
    shell.box(shell.std(0x4c4038, 0.88), DOOR_W + 0.8, 0.14, 1.1, 0, DOOR_H + 0.28, -D / 2 - 0.5).castShadow = true;
    shell.box(m.lamp, 0.34, 0.08, 0.34, 0, DOOR_H + 0.17, -D / 2 - 0.55);
    shell.light(0xffd9a0, house ? 5 : 8, house ? 8 : 10, 0, 2.6, -D / 2 - 1.3);
  }
  drawPieces(room, spec.pieces, m, FLOOR);
  mergeStatic(room, m.glass);
  // 56 of these rooms: the city's batcher joins what shares a finish, so give everything one of three. No shadows
  // either, as the sun never gets past the roof
  room.traverse((o) => {
    if (o !== room) delete o.userData.nearRange;
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = false;
    o.receiveShadow = true;
    if (o instanceof THREE.InstancedMesh) return; // shared art materials
    const mat: unknown = o.material;
    if (!(mat instanceof THREE.MeshStandardMaterial) || mat.map || mat.transparent) return;
    [mat.roughness, mat.metalness] = mat.metalness > 0 ? [0.44, 0.3] : [mat.roughness < 0.65 ? 0.55 : 0.85, 0];
  });
  mergeStatic(group, m.glass);
}

/** The storey upstairs (data/upperFloors.ts), inside the building's own walls, and the plates beside its doors */
export function dressUpperFloor(outer: THREE.Group, b: BuildingDef, u: UpperFloor): void {
  const { body, spec, shift } = storeyOf(u, b);
  const storey = new THREE.Group();
  storey.position.set(body.x - b.x, u.y, body.z - b.z);
  outer.add(storey);
  dressWalkIn(storey, body, spec);
  const plates = nearOnly(new THREE.Group(), 30);
  plates.rotation.y = walkInFrame(spec.door, b).yaw;
  storey.add(plates);
  const kit = createInteriorKit(plates), brass = kit.std(0xc9a45c, 0.5, 0.3);
  for (const p of u.plates) kit.sign(p.text, '', p.width, p.width > 1 ? p.width * 0.16 : p.width * 0.62, p.x - shift, p.y, p.z, (p.turn * N) / 2, { bg: '#2d3a40', fg: '#f1e6c8', trim: '#c9a45c' }, brass);
}
