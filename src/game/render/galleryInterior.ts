import * as THREE from 'three';
import { GALLERY_LINTELS, GALLERY_SITE, GALLERY_UNDERSTAIR, GALLERY_VOLUMES, GALLERY_WELLS, GALLERY_Y } from '../data/artGallery';
import { hasArt } from './artModels';
import { eraGrade } from './atmosphere';
import { createInteriorKit, mergeStatic, warmAfterDark, type Draw } from './interiorKit';
import { drawFittings, placed } from './roomArt';

/**
 * The Art Gallery's rooms (#858), in the ground floor's local metres. White walls, pale oak and even light: the colour
 * comes from the pictures. Walls, plinths, benches and desks are props (data/artGallery.ts); this adds what stands on
 * them, the floors and ceilings, and the lights.
 */
const { first: F, second: S, roof: R } = GALLERY_Y;
type Rect = [x0: number, x1: number, z0: number, z1: number];
type Point = [x: number, y: number, z: number];

/** A group in the ground floor's frame, inside a floor's own */
function frameOf(group: THREE.Group, key: keyof typeof GALLERY_VOLUMES): THREE.Group {
  const v = GALLERY_VOLUMES[key], g = GALLERY_VOLUMES.ground, room = new THREE.Group();
  room.position.set(g.x - v.x, -GALLERY_Y[key], g.z - v.z);
  for (const { x, z, w, h, d, y, color } of GALLERY_LINTELS[key]) {
    const over = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), warmAfterDark(new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness: 0.85, flatShading: true })));
    over.position.set(x, y + h / 2, z);
    over.receiveShadow = true;
    room.add(over);
  }
  group.add(room);
  return room;
}

/** The room's shared materials and shapes */
function furnish(room: THREE.Group) {
  const kit = createInteriorKit(room);
  const { std, glow, box } = kit;
  const mats = {
    ceiling: glow(0x67625a, 0xfff0dc, 0.62, 0.68), oak: warmAfterDark(std(0xbf9d76, 0.75), 0.16), oakDark: std(0x8a6a4a, 0.75), stone: warmAfterDark(std(0xcfc7b8, 0.8), 0.2),
    charcoal: std(0x35322f, 0.8), black: std(0x1d1c1b, 0.7), bronze: std(0x7a5a3c, 0.4, 0.5), plaster: warmAfterDark(std(0xf0ebe0, 0.85)),
    steel: std(0x7d8688, 0.45, 0.45), paper: std(0xf4efe2, 0.9), crate: std(0xb08a58, 0.9),
    strip: glow(0xfff4e0, 0xffecd0, 0.9, 1.3), sky: glow(0xe6f0f4, 0xf4f3e8, 0.75, 0.55),
  };
  mats.ceiling.roughness = 1;
  /** A thin sheet with rectangles left out of it */
  const sheet = (mat: THREE.Material, [x0, x1, z0, z1]: Rect, holes: Rect[], y: number, thick = 0.02) => {
    const cut = (from: number, to: number, ends: number[]) => [...new Set([from, ...ends.filter((e) => e > from && e < to), to])].sort((a, b) => a - b);
    const zs = cut(z0, z1, holes.flatMap((h) => [h[2], h[3]]));
    for (let i = 1; i < zs.length; i++) {
      const inRow = holes.filter((h) => h[2] < zs[i] && h[3] > zs[i - 1]), xs = cut(x0, x1, inRow.flatMap((h) => [h[0], h[1]]));
      for (let k = 1; k < xs.length; k++) {
        const x = (xs[k - 1] + xs[k]) / 2;
        if (!inRow.some((h) => x > h[0] && x < h[1])) box(mat, xs[k] - xs[k - 1], thick, zs[i] - zs[i - 1], x, y, (zs[i - 1] + zs[i]) / 2);
      }
    }
  };
  /** A round bar through some points */
  const tube = (mat: THREE.Material, points: Point[], r: number, closed = false, seg = 48) => {
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), seg, r, 7, closed), mat);
    mesh.receiveShadow = true;
    room.add(mesh);
    return mesh;
  };
  const turned = (mat: THREE.Material, x: number, y: number, z: number, profile: [r: number, h: number][], seg = 28) => {
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    room.add(mesh);
    return mesh;
  };
  /** A ceiling track with small spots hanging from it */
  const track = (x: number, z: number, length: number, alongX: boolean, y: number) => {
    box(mats.black, alongX ? length : 0.06, 0.05, alongX ? 0.06 : length, x, y - 0.05, z);
    for (let t = -length / 2 + 0.6; t < length / 2; t += 1.8) {
      const [a, b] = alongX ? [x + t, z] : [x, z + t];
      kit.cyl(mats.black, 0.07, 0.2, a, y - 0.2, b);
      kit.cyl(mats.strip, 0.055, 0.02, a, y - 0.31, b);
    }
  };
  /** Picture `i` at its Site node: a slim dark frame, the canvas, and a card beside it */
  const picture = (i: number, w: number, h: number) => {
    const n = GALLERY_SITE.nodes[`painting_${i}`], g = GALLERY_VOLUMES.ground, y = n.baseY + 1.85;
    const [sx, sz] = [Math.sin(n.yaw), Math.cos(n.yaw)], at = (out: number, along: number): [number, number] => [n.x - g.x + sx * out + sz * along, n.z - g.z + sz * out - sx * along];
    const hung = (mat: THREE.Material, bw: number, bh: number, d: number, out: number, along: number, up: number) => {
      const [x, z] = at(out, along);
      box(mat, bw, bh, d, x, up, z).rotation.y = n.yaw;
    };
    hung(mats.black, w + 0.1, h + 0.1, 0.07, 0.035, 0, y);
    hung(mats.paper, 0.22, 0.15, 0.015, 0.012, w / 2 + 0.35, n.baseY + 1.45);
    const map = kit.paint(PICTURES[i], 512, Math.round((512 * h) / w));
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: map ? 0.42 : 0 });
    const canvas = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const [x, z] = at(0.085, 0);
    canvas.name = `gallery_painting_${i}`;
    canvas.position.set(x, y, z);
    canvas.rotation.y = n.yaw;
    room.add(canvas);
  };
  /** A framed picture anywhere: `yaw` is the way it faces */
  const framed = (draw: Draw, w: number, h: number, x: number, y: number, z: number, yaw: number, frame: THREE.Material = mats.bronze) => {
    const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)];
    box(frame, w + 0.12, h + 0.12, 0.06, x + sx * 0.03, y, z + sz * 0.03).rotation.y = yaw;
    kit.face(draw, w, h, x + sx * 0.065, y, z + sz * 0.065, yaw);
  };
  return { ...kit, ...mats, sheet, tube, turned, track, picture, framed };
}

/** A repeatable scatter for the brushwork */
const scatter = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const fill = (ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
/** Canvas grain and uneven paint over a finished picture */
const weather = (ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) => {
  const r = scatter(seed);
  for (let i = 0; i < 900; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,250,235,.035)' : 'rgba(30,18,10,.04)'; ctx.fillRect(r() * w, r() * h, 20 + r() * 90, 1 + r() * 3); }
};
/** One loaded brush dragged through some points */
const stroke = (ctx: CanvasRenderingContext2D, color: string, width: number, points: [number, number][], seed: number) => {
  const r = scatter(seed);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let hair = 0; hair < 26; hair++) {
    const off = (hair / 25 - 0.5) * width;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.45 + r() * 0.5;
    ctx.lineWidth = (width / 16) * (0.6 + r());
    ctx.beginPath();
    points.forEach(([x, y], i) => {
      if (!i) { ctx.moveTo(x + off * 0.5, y + off); return; }
      const [px, py] = points[i - 1];
      ctx.quadraticCurveTo(px + off * 0.5, py + off, (px + x) / 2 + off * 0.5, (py + y) / 2 + off);
    });
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
};

/** Ten original pictures, in the order of the Site's painting nodes */
const PICTURES: Draw[] = [
  // white hall: harbour at dusk, in flat bands
  (ctx, w, h) => {
    ['#24344d', '#3f5570', '#b9694a', '#e2a063', '#f0cf9a'].forEach((c, i, all) => fill(ctx, c, 0, (h * i) / all.length, w, h / all.length + 1));
    ctx.fillStyle = '#f7ead0'; ctx.beginPath(); ctx.arc(w * 0.68, h * 0.56, h * 0.13, 0, 7); ctx.fill();
    fill(ctx, '#1b2536', 0, h * 0.78, w, h * 0.22); fill(ctx, '#f0cf9a', w * 0.6, h * 0.84, w * 0.16, 3); fill(ctx, '#f0cf9a', w * 0.63, h * 0.9, w * 0.1, 3);
    weather(ctx, w, h, 11);
  },
  // one black gesture on raw canvas
  (ctx, w, h) => { fill(ctx, '#e9dfc9', 0, 0, w, h); stroke(ctx, '#1c1a19', h * 0.2, [[w * 0.14, h * 0.7], [w * 0.3, h * 0.2], [w * 0.62, h * 0.3], [w * 0.5, h * 0.82], [w * 0.88, h * 0.6]], 5); fill(ctx, '#a63a28', w * 0.8, h * 0.82, w * 0.05, w * 0.05); weather(ctx, w, h, 5); },
  // two fields of red
  (ctx, w, h) => {
    fill(ctx, '#7d2a22', 0, 0, w, h);
    for (let k = 0; k < 14; k++) { ctx.globalAlpha = 0.16; fill(ctx, '#d0553a', w * 0.06 + k * 2, h * 0.08 + k * 2, w * 0.88 - k * 4, h * 0.46 - k * 4); fill(ctx, '#3a1417', w * 0.06 + k * 2, h * 0.62 + k * 2, w * 0.88 - k * 4, h * 0.3 - k * 4); }
    ctx.globalAlpha = 1; weather(ctx, w, h, 23);
  },
  // leaning blue sails
  (ctx, w, h) => {
    fill(ctx, '#e4e0d3', 0, 0, w, h);
    ([['#2c5f8a', 0.08], ['#5d93b5', 0.3], ['#173a5c', 0.5], ['#a9c6d1', 0.7]] as const).forEach(([c, x], i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(w * x, h * 0.9); ctx.quadraticCurveTo(w * (x + 0.02), h * 0.3, w * (x + 0.2), h * (0.08 + i * 0.05)); ctx.lineTo(w * (x + 0.2), h * 0.9); ctx.fill(); });
    fill(ctx, '#173a5c', 0, h * 0.9, w, h * 0.02); weather(ctx, w, h, 31);
  },
  // a grid that slips
  (ctx, w, h) => {
    fill(ctx, '#23221f', 0, 0, w, h);
    const r = scatter(77), colors = ['#d9b36a', '#c98f4e', '#e8dcc0', '#8f5a34', '#b9a884'];
    for (let y = 0; y < 7; y++) for (let x = 0; x < 10; x++) fill(ctx, colors[Math.floor(r() * 5)], (x + 0.12 + y * r() * 0.05) * (w / 10), (y + 0.12 + x * r() * 0.03) * (h / 7), (w / 10) * 0.74, (h / 7) * 0.74);
    weather(ctx, w, h, 7);
  },
  // great hall: green hills folded over each other
  (ctx, w, h) => {
    fill(ctx, '#d8d8c0', 0, 0, w, h);
    ['#9fb08a', '#6f8f6c', '#48705a', '#274b43', '#152f2f'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, h); for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h * (0.28 + i * 0.14) + Math.sin(x / (70 + i * 14) + i * 1.9) * h * 0.09); ctx.lineTo(w, h); ctx.fill(); });
    weather(ctx, w, h, 41);
  },
  // long ochre sweep
  (ctx, w, h) => { fill(ctx, '#efe7d6', 0, 0, w, h); stroke(ctx, '#d1922f', h * 0.26, [[w * 0.04, h * 0.76], [w * 0.36, h * 0.72], [w * 0.55, h * 0.24], [w * 0.98, h * 0.3]], 9); stroke(ctx, '#2a2724', h * 0.06, [[w * 0.1, h * 0.3], [w * 0.45, h * 0.44], [w * 0.92, h * 0.74]], 3); weather(ctx, w, h, 13); },
  // the big one, "High Water": a red sun over a rising tide
  (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#f0d9ae'); sky.addColorStop(0.6, '#e2a27a'); ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#b8321f'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.44, h * 0.29, 0, 7); ctx.fill();
    for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? '#1d4a5c' : '#0f2c40'; ctx.beginPath(); ctx.moveTo(0, h); for (let x = 0; x <= w; x += 6) ctx.lineTo(x, h * (0.52 + i * 0.055) + Math.sin(x / 38 + i * 2.1) * h * 0.024); ctx.lineTo(w, h); ctx.fill(); }
    weather(ctx, w, h, 3);
  },
  // pale arcs
  (ctx, w, h) => { fill(ctx, '#c9b9a6', 0, 0, w, h); ['#f3ece0', '#a4553f', '#f3ece0', '#4b5f63', '#f3ece0'].forEach((c, i) => { ctx.strokeStyle = c; ctx.lineWidth = h * 0.09; ctx.beginPath(); ctx.arc(w * 0.3, h * 1.02, h * (0.3 + i * 0.15), Math.PI, 0); ctx.stroke(); }); weather(ctx, w, h, 19); },
  // night harbour, almost black
  (ctx, w, h) => { fill(ctx, '#131a26', 0, 0, w, h); fill(ctx, '#1e2b3d', 0, h * 0.58, w, h * 0.42); const r = scatter(29); for (let i = 0; i < 16; i++) { const x = r() * w; fill(ctx, i % 3 ? '#e3b566' : '#cf6b44', x, h * 0.56, 5, 5); ctx.globalAlpha = 0.35; fill(ctx, '#e3b566', x + 1, h * 0.6, 3, h * (0.1 + r() * 0.24)); ctx.globalAlpha = 1; } weather(ctx, w, h, 29); },
];

type Kit = ReturnType<typeof furnish>;

/**
 * The vault: steel walls and a dark floor; canvases upright in the rack, the best pictures on sliding screens (one pulled
 * out), a piece under glass, and the flat files, strongroom safe and half-packed crate of a room that is worked in.
 */
function dressVault(room: THREE.Group, m: Omit<Kit, 'sheet' | 'tube' | 'track' | 'picture' | 'face'>): void {
  const { box, cyl, light, sign, turned, framed } = m;
  const [x0, x1, z0, z1, high] = [6.16, 12.99, -7.63, -0.66, F - 0.38];
  const plate = m.std(0x68757a, 0.5, 0.35), seam = m.std(0x3f494d, 0.6, 0.3), floor = m.std(0x4d5355, 0.85), gilt = m.std(0xb58a45, 0.4, 0.45), red = m.std(0x8a3226, 0.9);
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe6ea, transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false });
  box(floor, x1 - x0, 0.02, z1 - z0, (x0 + x1) / 2, 0.075, (z0 + z1) / 2);
  // a bronze line in the floor from the door to the middle of the room
  for (const z of [-5.1, -2.9]) box(m.bronze, 4, 0.006, 0.06, 11, 0.088, z);
  // riveted plates on the two walls that are not steel already, and a rail round all four
  box(plate, x1 - x0, high, 0.03, (x0 + x1) / 2, high / 2, z0 + 0.015); box(plate, 0.03, high, z1 - z0, x0 + 0.015, high / 2, (z0 + z1) / 2);
  for (let x = x0 + 1.14; x < x1 - 0.2; x += 1.14) box(seam, 0.05, high, 0.05, x, high / 2, z0 + 0.02);
  for (let z = z0 + 1.16; z < z1 - 0.2; z += 1.16) box(seam, 0.05, high, 0.05, x0 + 0.02, high / 2, z);
  box(gilt, x1 - x0, 0.09, 0.05, (x0 + x1) / 2, 3.35, z0 + 0.03); box(gilt, 0.05, 0.09, z1 - z0, x0 + 0.03, 3.35, (z0 + z1) / 2); box(gilt, x1 - x0, 0.09, 0.05, (x0 + x1) / 2, 3.35, z1 - 0.03);

  // the rack: canvases of all sizes standing on edge, no two pushed in the same way
  const r = scatter(911), edges = [m.paper, gilt, m.black, m.oak, gilt, m.charcoal, m.paper, m.oakDark];
  for (const [lo, room2] of [[0.16, 1.14], [1.4, 1.12]]) for (let x = 6.98; x < 12.2;) {
    const w = 0.05 + r() * 0.1, h = room2 * (0.62 + r() * 0.36), out = r() * 0.24, mat = edges[Math.floor(r() * 8)];
    box(mat, w, h, 0.3, x + w / 2, lo + h / 2, -6.76 + out);
    if (r() > 0.55) box(m.paper, 0.045, 0.07, 0.012, x + w / 2, lo + h * 0.45, -6.6 + out); // a tag on a string
    x += w + 0.03 + r() * 0.07;
  }
  for (const x of [6.83, 8.7, 10.55, 12.37]) box(m.black, 0.08, 2.5, 0.09, x, 1.3, -6.52);
  for (const up of [0.12, 1.36, 2.56]) box(m.black, 5.62, 0.07, 0.34, 9.6, up, -6.64);
  for (let i = 0; i < 5; i++) box(i % 2 ? m.crate : m.paper, 0.75, 0.3 + (i % 3) * 0.09, 0.5, 7.4 + i * 1.08, 2.75 + (i % 3) * 0.045, -7.05);

  // sliding screens: wire mesh in a frame, hung with pictures. One wall of them faces the door; one stands pulled out
  const mesh = (x: number, z: number, length: number, side: number) => {
    for (let y = 0.35; y < 3; y += 0.22) box(seam, 0.015, 0.012, length, x + side * 0.02, y, z);
    for (let t = -length / 2 + 0.1; t < length / 2; t += 0.22) box(seam, 0.015, 2.75, 0.012, x + side * 0.02, 1.62, z + t);
  };
  mesh(6.6, -3.7, 5.2, 1);
  for (const z of [-6.28, -3.7, -1.12]) box(m.black, 0.1, 3, 0.09, 6.63, 1.55, z);
  for (const up of [0.2, 3.03]) box(m.black, 0.1, 0.1, 5.25, 6.63, up, -3.7);
  framed(STORED[0], 1.9, 1.15, 6.66, 2.2, -5, Math.PI / 2, gilt); framed(STORED[2], 0.85, 0.75, 6.66, 0.95, -5.5, Math.PI / 2, m.black); framed(STORED[7], 0.8, 0.8, 6.66, 0.95, -4.45, Math.PI / 2, m.oakDark);
  framed(STORED[6], 1.1, 1.5, 6.66, 1.95, -2.9, Math.PI / 2, m.black); framed(STORED[4], 0.95, 0.65, 6.66, 2.45, -1.75, Math.PI / 2, gilt); framed(STORED[1], 0.95, 0.75, 6.66, 1.4, -1.75, Math.PI / 2, m.oakDark);
  box(m.black, 0.07, 2.85, 0.07, 8.2, 1.5, -4.74); box(m.black, 0.07, 2.85, 0.07, 8.2, 1.5, -6.66);
  for (const up of [0.12, 2.9]) box(m.black, 0.07, 0.08, 1.95, 8.2, up, -5.7);
  box(m.black, 0.06, 0.06, 5.2, 8.2, 3.02, -4.2); // the rail it runs on
  box(plate, 0.03, 2.7, 1.85, 8.2, 1.5, -5.7);
  for (const side of [1, -1]) {
    mesh(8.2, -5.7, 1.86, side);
    framed(STORED[side > 0 ? 5 : 4], 1.5, 0.95, 8.2 + side * 0.03, 2.1, -5.7, (side * Math.PI) / 2, gilt);
    framed(STORED[side > 0 ? 3 : 6], 0.9, 0.9, 8.2 + side * 0.03, 0.95, -5.7, (side * Math.PI) / 2, m.black);
  }
  box(gilt, 0.05, 0.3, 0.05, 8.2, 1.2, -4.68); // its handle

  // the piece under glass, in its own light
  box(red, 1.1, 0.05, 0.75, 9.6, 0.975, -1.5);
  turned(gilt, 9.6, 1, -1.5, [[0, 0], [0.17, 0.02], [0.07, 0.13], [0.2, 0.38], [0.23, 0.5], [0.12, 0.66], [0.17, 0.74], [0, 0.74]]);
  for (const [w, d, dx, dz] of [[1.2, 0.012, 0, 0.42], [1.2, 0.012, 0, -0.42], [0.012, 0.84, 0.6, 0], [0.012, 0.84, -0.6, 0]]) box(glass, w, 0.95, d, 9.6 + dx, 1.43, -1.5 + dz);
  box(glass, 1.2, 0.012, 0.84, 9.6, 1.9, -1.5);
  for (const dx of [-0.6, 0.6]) for (const dz of [-0.42, 0.42]) box(m.bronze, 0.025, 0.95, 0.025, 9.6 + dx, 1.43, -1.5 + dz);
  cyl(m.black, 0.09, 0.3, 9.6, 3.6, -1.7); cyl(m.strip, 0.07, 0.02, 9.6, 3.44, -1.7);
  sign('VAULT', 'CLIMATE 18 C / 50%', 1.6, 0.5, 9.6, 2.85, z1 - 0.02, Math.PI, { bg: '#2b3133', fg: '#e8dcc0', trim: '#b58a45' }, m.black);
  const alarm = m.glow(0xff8a70, 0xff3a24, 1.5, 1.9);
  cyl(m.black, 0.1, 0.06, 12.9, 3, -5.55, 'x'); cyl(alarm, 0.07, 0.1, 12.86, 3, -5.55, 'x');
  light(0xfff0dc, 8, 9, 9.4, 3.2, -3.9); light(0xffdca8, 4, 4, 9.6, 3.2, -1.9);
  if (!hasArt('lm_safe_vault')) return;
  drawFittings(room, [
    placed('lm_safe_vault', 11.8, 0.07, -1.2, Math.PI), placed('files_bay', 6.72, 0.07, -1, Math.PI), placed('files_bay', 7.35, 0.07, -1, Math.PI), placed('files_bay', 7.98, 0.07, -1, Math.PI),
    placed('files_boxes', 7.2, 0.07, -1, Math.PI), placed('item_sample_case', 7.95, 1.59, -1, Math.PI + 0.3), placed('item_freight_glass', 12.45, 0.07, -6.05, -Math.PI / 2),
    placed('room_extinguisher', 12.97, 0.62, -2.4, -Math.PI / 2), placed('room_thermostat', 12.97, 1.5, -5.6, -Math.PI / 2), placed('room_vent', 11, high, -5.6), placed('room_sprinkler', 9.6, high, -5), placed('room_smoke', 9.6, high, -2.6),
  ]);
}

/** The painter's other go at a stored picture: turned round and in other colours, so no two rooms hang the same one */
const study = (i: number, hue: number): Draw => (ctx, w, h) => {
  ctx.save();
  ctx.filter = `hue-rotate(${hue}deg)`;
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  STORED[i](ctx, w, h);
  ctx.restore();
};

/** The director's office: oak panelling, a desk with its visitors' chairs, a corner to sit in, and pictures not yet hung */
function dressOffice(room: THREE.Group, y: number, m: Omit<Kit, 'sheet' | 'tube' | 'track' | 'picture' | 'sign'>): void {
  const { box, cyl, light, turned, framed } = m;
  const [x0, x1, z0, z1] = [-9.19, 2.59, -8.63, -3.26];
  const rug = m.std(0x7d3a2c, 0.95), rugEdge = m.std(0xc9a878, 0.95), panel = m.std(0x7b5539, 0.7), dark = m.std(0x5c3d28, 0.7), green = m.std(0x274b43, 0.8);
  // oak panelling to the height of a chair rail, in bays
  const bays = (alongX: boolean, a: number, b: number, at: number, into: number) => {
    const mid = (a + b) / 2, n = Math.max(1, Math.round((b - a) / 0.95)), w = (b - a) / n;
    const put = (mat: THREE.Material, len: number, h: number, t: number, along: number, up: number) => alongX ? box(mat, len, h, t, along, y + up, at + (into * t) / 2) : box(mat, t, h, len, at + (into * t) / 2, y + up, along);
    put(panel, b - a, 1.1, 0.03, mid, 0.56); put(dark, b - a, 0.07, 0.075, mid, 1.14); put(dark, b - a, 0.16, 0.05, mid, 0.1);
    for (let i = 0; i < n; i++) put(dark, w - 0.24, 0.66, 0.045, a + w * (i + 0.5), 0.64);
  };
  bays(true, x0, -1.05, z1, -1); bays(true, 1.05, x1, z1, -1); bays(true, x0, x1, z0, 1); bays(false, z0, z1, x0, 1);
  box(rugEdge, 5.4, 0.02, 3.7, -4.4, y + 0.03, -5.75); box(rug, 5, 0.024, 3.3, -4.4, y + 0.034, -5.75);

  // bookcase, with gaps, a few books on their sides and a small bronze
  const spines = [m.charcoal, rug, m.oak, m.paper, green];
  for (let row = 0; row < 4; row++) for (let i = 0; i < 28; i++) {
    if ((i * 11 + row * 7) % 9 === 0 || (row === 1 && i > 11 && i < 16)) continue;
    const h = 0.3 + ((i * 5 + row) % 4) * 0.03;
    box(spines[(i * 7 + row * 2 + (i >> 3)) % 5], 0.1, h, 0.05, -2.4 + i * 0.133, y + 0.2 + row * 0.5 + h / 2, -7.88);
  }
  turned(m.bronze, -0.6, y + 0.7, -7.86, [[0, 0], [0.1, 0.01], [0.04, 0.08], [0.12, 0.2], [0.05, 0.34], [0, 0.36]], 16);
  // the low table, with its art books
  box(dark, 0.8, 0.06, 1.5, -7.35, y + 0.4, -5.9); for (const dx of [-0.32, 0.32]) for (const dz of [-0.66, 0.66]) box(dark, 0.06, 0.38, 0.06, -7.35 + dx, y + 0.2, -5.9 + dz);
  box(green, 0.34, 0.05, 0.44, -7.4, y + 0.455, -6.2); box(m.paper, 0.3, 0.04, 0.38, -7.38, y + 0.5, -6.2); box(rug, 0.32, 0.05, 0.42, -7.3, y + 0.455, -5.45); turned(m.plaster, -7.35, y + 0.43, -5.85, [[0, 0], [0.13, 0.03], [0.17, 0.09], [0.15, 0.09], [0, 0.04]], 18);
  // pictures: a big one over the sofa, studies by the door, and two leaning on the wall, not yet hung
  framed(study(5, 12), 2.4, 1.45, x0, y + 2.25, -5.9, Math.PI / 2);
  framed(study(3, 170), 0.8, 0.8, -2.2, y + 2, z1, Math.PI, m.black); framed(study(7, 150), 0.8, 0.8, -3.35, y + 2, z1, Math.PI, m.black); framed(study(1, -60), 0.8, 0.8, -4.5, y + 2, z1, Math.PI, m.black);
  framed(study(0, 120), 1.5, 0.95, -7, y + 2.1, z1, Math.PI);
  for (const [k, x, w, h, z] of [[4, -7.6, 1.1, 0.85, -8.3], [2, -7.1, 0.8, 0.62, -8.14]] as const) {
    box(m.bronze, w + 0.1, h + 0.1, 0.05, x, y + h / 2 + 0.06, z).rotation.x = -0.16;
    m.face(study(k, 200), w, h, x, y + h / 2 + 0.06, z + 0.032, 0);
  }
  light(0xffe2b8, 7, 9, -4, y + 3.1, -5.8); light(0xffd9a0, 3, 5, -8.2, y + 1.9, -7.4);
  if (!hasArt('armchair_club')) return;
  const leather = { seat: 0x4b4038, seat_lo: 0x372e28 };
  drawFittings(room, [
    placed('desk_set_type', -4.4, y, -6, Math.PI), placed('room_chair_high', -4.4, y, -7.25), placed('armchair_club', -5.95, y, -4.78, Math.PI - 0.12, undefined, leather), placed('armchair_club', -2.85, y, -4.78, Math.PI + 0.12, undefined, leather),
    ...[-1, 0, 1].map((k) => placed('sofa_seat', -8.65, y, -5.9 + k * 0.8, Math.PI / 2, undefined, leather)), ...[-1, 1].map((k) => placed('sofa_arm', -8.65, y, -5.9 + k * 1.34, Math.PI / 2, undefined, leather)),
    placed('lamp_drum', -8.75, y, -7.75), placed('leisure_plant_rubber', -8.8, y, -3.7), placed('room_credenza', -4.4, y, -8.3), placed('leisure_globe', 2.05, y, -3.85, -Math.PI / 2),
    placed('drafting_table', 2.05, y, -5.9, -Math.PI / 2), placed('safe_floor', 2, y, -8.05), placed('room_clock_sun', 1.8, y + 1.75, z1, Math.PI), placed('room_sconce', -1.45, y + 1.85, z1, Math.PI), placed('room_sconce', 1.3, y + 1.85, z1, Math.PI),
  ]);
}

/** Eight pictures that hang nowhere the public goes: in the vault and the director's office */
const STORED: Draw[] = [
  // a lighthouse on its rock
  (ctx, w, h) => { fill(ctx, '#c7d2cf', 0, 0, w, h); fill(ctx, '#4b6f78', 0, h * 0.66, w, h * 0.34); ctx.fillStyle = '#2b2f31'; ctx.beginPath(); ctx.moveTo(w * 0.42, h * 0.74); ctx.lineTo(w * 0.55, h * 0.58); ctx.lineTo(w * 0.86, h * 0.76); ctx.fill(); fill(ctx, '#efe8d8', w * 0.6, h * 0.24, w * 0.07, h * 0.38); fill(ctx, '#a63a28', w * 0.6, h * 0.36, w * 0.07, h * 0.09); fill(ctx, '#e9bd62', w * 0.605, h * 0.19, w * 0.06, h * 0.05); weather(ctx, w, h, 51); },
  // a still life: jug, bowl and two lemons
  (ctx, w, h) => {
    fill(ctx, '#5a4334', 0, 0, w, h); fill(ctx, '#b89a72', 0, h * 0.64, w, h * 0.36);
    const blob = (c: string, x: number, y: number, rx: number, ry: number) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(w * x, h * y, w * rx, h * ry, 0, 0, 7); ctx.fill(); };
    blob('#dfe3dc', 0.34, 0.52, 0.12, 0.23); fill(ctx, '#dfe3dc', w * 0.29, h * 0.2, w * 0.1, h * 0.2); blob('#2f5560', 0.66, 0.66, 0.17, 0.12); blob('#5a4334', 0.66, 0.6, 0.15, 0.05); blob('#e0b23c', 0.6, 0.58, 0.05, 0.06); blob('#d49a2c', 0.71, 0.57, 0.05, 0.06); weather(ctx, w, h, 53);
  },
  // rain on a night street
  (ctx, w, h) => { fill(ctx, '#1a2230', 0, 0, w, h); const r = scatter(59); for (let i = 0; i < 7; i++) fill(ctx, i % 2 ? '#26344a' : '#31415a', (i * w) / 7, h * (0.12 + r() * 0.25), w / 7.6, h * 0.5); fill(ctx, '#10151e', 0, h * 0.62, w, h * 0.38); for (let i = 0; i < 26; i++) fill(ctx, i % 3 ? '#d99a4a' : '#e7d3a0', r() * w, h * (0.64 + r() * 0.3), w * 0.012, h * (0.04 + r() * 0.12)); weather(ctx, w, h, 61); },
  // three standing figures
  (ctx, w, h) => { fill(ctx, '#ddceb0', 0, 0, w, h); ([['#8c3b2a', 0.26], ['#2f4a4a', 0.5], ['#b7863a', 0.74]] as const).forEach(([c, x], i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(w * (x - 0.1), h * 0.94); ctx.lineTo(w * (x - 0.05), h * (0.34 + i * 0.03)); ctx.lineTo(w * (x + 0.05), h * (0.34 + i * 0.03)); ctx.lineTo(w * (x + 0.1), h * 0.94); ctx.fill(); ctx.beginPath(); ctx.arc(w * x, h * (0.25 + i * 0.03), h * 0.075, 0, 7); ctx.fill(); }); weather(ctx, w, h, 67); },
  // birches in the snow
  (ctx, w, h) => { fill(ctx, '#aebfc4', 0, 0, w, h); fill(ctx, '#eef0ea', 0, h * 0.7, w, h * 0.3); const r = scatter(71); for (let i = 0; i < 9; i++) { const x = w * (0.05 + i * 0.105 + r() * 0.03), t = w * (0.018 + r() * 0.02); fill(ctx, '#f3f1e8', x, 0, t, h * (0.74 + r() * 0.16)); for (let k = 0; k < 6; k++) fill(ctx, '#3a3a38', x, h * r() * 0.7, t * (0.4 + r() * 0.5), h * 0.012); } weather(ctx, w, h, 73); },
  // boats drawn up on a beach
  (ctx, w, h) => { fill(ctx, '#8fb2b8', 0, 0, w, h * 0.4); fill(ctx, '#3f7280', 0, h * 0.4, w, h * 0.16); fill(ctx, '#dcc08c', 0, h * 0.56, w, h * 0.44); (['#a8402c', '#e6ddc4', '#2c5f6e'] as const).forEach((c, i) => { const x = w * (0.1 + i * 0.29), y = h * (0.68 + (i % 2) * 0.09); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.25, y); ctx.quadraticCurveTo(x + w * 0.19, y + h * 0.13, x + w * 0.07, y + h * 0.12); ctx.fill(); fill(ctx, '#4a3426', x + w * 0.1, y - h * 0.25, w * 0.01, h * 0.25); }); weather(ctx, w, h, 79); },
  // a portrait in profile
  (ctx, w, h) => { fill(ctx, '#3c4a40', 0, 0, w, h); ctx.fillStyle = '#231d1a'; ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.98, w * 0.36, h * 0.32, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#c99a74'; ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.44, w * 0.15, h * 0.2, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(w * 0.36, h * 0.42); ctx.lineTo(w * 0.3, h * 0.5); ctx.lineTo(w * 0.38, h * 0.52); ctx.fill(); fill(ctx, '#c99a74', w * 0.46, h * 0.58, w * 0.1, h * 0.14); ctx.fillStyle = '#5a2f22'; ctx.beginPath(); ctx.ellipse(w * 0.55, h * 0.34, w * 0.17, h * 0.16, 0.3, 0, 7); ctx.fill(); weather(ctx, w, h, 83); },
  // rooftops, packed close
  (ctx, w, h) => { fill(ctx, '#e3d3ae', 0, 0, w, h); const r = scatter(89), c = ['#b4553a', '#c98a52', '#8a4632', '#d9b27a', '#6f5648']; for (let row = 0; row < 5; row++) for (let i = -1; i < 7; i++) { const x = w * (i * 0.16 + (row % 2) * 0.08), y = h * (0.3 + row * 0.16), bw = w * 0.15; fill(ctx, '#efe3c8', x, y, bw, h * 0.2); fill(ctx, '#4a4038', x + bw * 0.4, y + h * 0.05, bw * 0.2, h * 0.06); ctx.fillStyle = c[Math.floor(r() * 5)]; ctx.beginPath(); ctx.moveTo(x - w * 0.01, y); ctx.lineTo(x + bw / 2, y - h * 0.11); ctx.lineTo(x + bw + w * 0.01, y); ctx.fill(); } weather(ctx, w, h, 97); },
];

/** The lobby with its sculpture and shop, the packing room, the vault and the loading room */
export function dressArtGallery(group: THREE.Group): void {
  const room = frameOf(group, 'ground');
  const { box, cyl, light, face, sign, sheet, tube, turned, track, ...m } = furnish(room);
  const top = F - 0.37;
  sheet(m.ceiling, [-20.9, 20.9, -7.9, 7.9], GALLERY_WELLS.first, top);
  sheet(m.stone, [-14.6, 5.85, -7.64, 7.64], [], 0.065, 0.01);
  for (const z of [-6.4, -4.2]) track(-4, z, 14, true, top);
  for (const x of [8, 11]) box(m.strip, 0.14, 0.04, 3, x, top - 0.03, 3.6);
  for (const x of [15, 18.5]) box(m.strip, 0.14, 0.04, 8, x, top - 0.03, 1);
  box(m.strip, 4.5, 0.04, 0.14, 9.6, top - 0.03, -4);
  light(0xfff0d8, 17, 20, -3, 3.1, -3.6); light(0xfff0d8, 8, 12, -11.6, 3.1, 1); light(0xf4f2ea, 8, 12, 9.6, 3.1, 3.6); light(0xf4f2ea, 10, 14, 17, 3.1, 1); light(0xfff0d8, 4, 8, -17, 3.1, 5.4);

  // sculpture: one family of smooth closed forms
  tube(m.bronze, [[-4, 1.1, -4.4], [-3.9, 2.2, -4.7], [-3.2, 2.7, -4.3], [-3.1, 1.8, -4.1], [-3.8, 1.5, -4.6], [-4.1, 2.3, -4.1], [-3.5, 2.95, -4.4], [-3.2, 1.3, -4.6]], 0.17, true, 90).castShadow = true;
  turned(m.plaster, -3.2, 1.1, 1.2, [[0, 0], [0.3, 0.02], [0.44, 0.35], [0.3, 0.7], [0.16, 0.95], [0.26, 1.25], [0.2, 1.5], [0, 1.6]]);
  turned(m.black, 0.6, 1.1, -5.4, [[0, 0], [0.2, 0.02], [0.13, 0.3], [0.32, 0.75], [0.12, 1.2], [0, 1.65]]);
  // a mobile hanging down through the atrium
  const red = m.std(0xa8402c, 0.6);
  tube(m.black, [[-2.4, 14.6, 1.6], [-2.4, 12, 1.6], [-2.4, 9.6, 1.6]], 0.015);
  ([[9.6, 2.5, 0.3, 0.62], [8.6, 1.9, 1.7, 0.5], [7.7, 1.4, 2.9, 0.42]] as const).forEach(([y, arm, turn, r]) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    tube(m.black, [[-2.4 - c * arm, y - 0.35, 1.6 - s * arm], [-2.4, y, 1.6], [-2.4 + c * arm * 0.8, y - 0.2, 1.6 + s * arm * 0.8]], 0.022);
    tube(m.black, [[-2.4, y, 1.6], [-2.4, y - 0.5, 1.6], [-2.4, y - 1, 1.6]], 0.012);
    const leaf = cyl(red, r, 0.025, -2.4 - c * arm, y - 0.4, 1.6 - s * arm, 'y', 24), small = cyl(m.plaster, r * 0.62, 0.025, -2.4 + c * arm * 0.8, y - 0.24, 1.6 + s * arm * 0.8, 'y', 24);
    leaf.rotation.set(0.35, 0, 0.3); small.rotation.set(-0.3, 0, -0.35);
  });

  // front desk and shop
  sign('TIDELINE', 'ART GALLERY', 3.4, 1, -14.55, 3.3, -3, Math.PI / 2, { bg: '#f2ede2', fg: '#35322f', trim: '#8a6a4a' }, m.oakDark);
  box(m.black, 0.4, 0.3, 0.45, -11, 1.27, -4.4); box(m.paper, 0.35, 0.05, 0.5, -11, 1.13, -3); box(m.paper, 0.3, 0.09, 0.25, -11, 1.15, -2.3);
  const covers = ['#a8402c', '#35322f', '#d1922f', '#2c5f8a', '#e4e0d3', '#48705a'].map((c) => m.std(new THREE.Color(c).getHex(), 0.8));
  for (let i = 0; i < 24; i++) box(covers[(i * 5) % 6], 0.03, 0.42, 0.3, -13.53, 0.5 + Math.floor(i / 8) * 0.6, -5.1 + (i % 8) * 0.6).rotation.z = -0.12;
  for (let i = 0; i < 6; i++) { box(covers[i], 0.28, 0.05 + (i % 3) * 0.05, 0.36, -12.3 + i * 0.36, 0.98 + (i % 3) * 0.025, 1.5 + (i % 2) * 0.2); }

  // packing room: wrapped pictures, tape and paper
  for (let i = 0; i < 4; i++) box(i % 2 ? m.paper : m.crate, 0.07, 1.2 + (i % 2) * 0.3, 1.4, 6.33 + i * 0.13, 0.68 + (i % 2) * 0.15, 5.4 + i * 0.05).rotation.z = 0.08;
  cyl(m.paper, 0.16, 1.4, 10.6, 1.12, 6.6, 'x'); cyl(m.crate, 0.08, 0.06, 8.6, 0.99, 6.5); box(m.paper, 1.5, 0.03, 0.7, 9.8, 0.97, 0.9); box(m.black, 1.1, 0.05, 0.6, 9.8, 1.01, 0.9);
  dressVault(room, { box, cyl, light, sign, turned, ...m });
  // the crates in store under the tower stair: battens round the top and foot, posts at the corners
  for (const [x, z, w, d, h] of GALLERY_UNDERSTAIR) {
    for (const y of [0.07, h - 0.05]) {
      for (const side of [-1, 1]) {
        box(m.oakDark, w + 0.04, 0.11, 0.05, x, y, z + side * (d / 2 + 0.005));
        box(m.oakDark, 0.05, 0.11, d + 0.04, x + side * (w / 2 + 0.005), y, z);
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m.oakDark, 0.09, h, 0.09, x + sx * (w / 2 - 0.02), h / 2, z + sz * (d / 2 - 0.02));
  }
  // stencils on the shipping crates
  face((ctx, w, h) => { fill(ctx, '#9a7448', 0, 0, w, h); ctx.fillStyle = '#3a2a1a'; ctx.textAlign = 'center'; ctx.font = `bold ${h * 0.3}px Arial`; ctx.fillText('FRAGILE', w / 2, h * 0.45, w * 0.8); ctx.fillText('FINE ART', w / 2, h * 0.82, w * 0.8); }, 1.5, 0.8, 16.6, 1, 5.47, Math.PI);
  mergeStatic(room);
}

/** The white hall, the neon room, the restoration studio and the balcony round the atrium */
export function dressArtGalleryFirst(group: THREE.Group): void {
  const room = frameOf(group, 'first');
  const { box, cyl, light, face, sheet, tube, turned, track, picture, ...m } = furnish(room);
  const top = S - 0.5, y = F; // under the rim of the great hall's shell
  sheet(m.ceiling, [-18.64, 24.64, -6.64, 14.64], [...GALLERY_WELLS.second, [4.65, 24.64, 7.65, 14.64]], top);
  sheet(m.oak, [-14.6, 24.64, -6.64, 14.64], [...GALLERY_WELLS.first, [4.65, 24.64, 7.65, 14.64], [-14.6, 4.35, 10.45, 14.64]], y + 0.015);
  light(0xfff3e0, 15, 17, 11.5, y + 3.1, 0); light(0xfff3e0, 15, 17, 20.5, y + 3.1, 0); light(0xfff0d8, 8, 14, -12, y + 3.1, 1); light(0xf6f4ee, 10, 13, -5, y + 3.1, 12.6);
  for (const z of [-4.6, 5]) track(16, z, 14, true, top);
  picture(0, 3.2, 2.1); picture(1, 2.3, 2.3); picture(2, 3.6, 2.2); picture(3, 3.2, 2); picture(4, 3.2, 2);
  turned(m.plaster, 21.6, y + 0.02, 4.6, [[0, 0], [0.5, 0.02], [0.62, 0.5], [0.4, 1], [0.2, 1.35], [0.34, 1.7], [0, 2]]);

  face((ctx, w, h) => { fill(ctx, '#f2ede2', 0, 0, w, h); ctx.fillStyle = '#35322f'; ctx.font = `bold ${h * 0.2}px Arial`; ctx.fillText('HARBOR LIGHT', w * 0.04, h * 0.42); ctx.font = `${h * 0.1}px Arial`; ctx.fillText('New paintings, winter 1986', w * 0.04, h * 0.6); fill(ctx, '#a8402c', w * 0.04, h * 0.7, w * 0.2, h * 0.02); }, 3, 1.4, 17.815, y + 1.9, 2.6, -Math.PI / 2);

  // neon room: black box, and one long drawing in light that runs along the walls
  const dark: Rect = [4.65, 24.64, 7.65, 14.64], night = m.std(0x17161a, 0.95);
  sheet(night, dark, [], top); sheet(night, dark, [], y + 0.015);
  const wall = (x0: number, x1: number, z0: number, z1: number, lo = 0) => box(night, Math.max(0.03, x1 - x0), top - y - lo, Math.max(0.03, z1 - z0), (x0 + x1) / 2, (y + lo + top) / 2, (z0 + z1) / 2);
  wall(4.65, 14, 7.66, 7.66); wall(17, 24.62, 7.66, 7.66); wall(24.62, 24.62, 7.66, 14.62); wall(4.65, 11.2, 14.62, 14.62); wall(14.8, 24.62, 14.62, 14.62); wall(11.2, 14.8, 14.62, 14.62, 3); wall(4.66, 4.66, 10.15, 11.6); wall(4.66, 4.66, 13.6, 14.62);
  for (const [z0, z1] of [[7.66, 10.15], [11.6, 13.6]]) box(m.charcoal, 0.3, top - y - 3, z1 - z0, 4.5, (y + 3 + top) / 2, (z0 + z1) / 2);
  box(m.charcoal, 3, top - y - 3, 0.3, 15.5, (y + 3 + top) / 2, 7.5);
  const rose = m.glow(0xffb0a0, 0xff4a3c, 1.7, 2), amber = m.glow(0xffe0a8, 0xffa030, 1.6, 1.9);
  const wave = (mat: THREE.Material, from: number, to: number, z: number, lift: number, swing: number) =>
    tube(mat, Array.from({ length: 15 }, (_, i): Point => [from + ((to - from) * i) / 14, y + lift + Math.sin(i * 0.95) * swing, z]), 0.035, false, 90);
  wave(rose, 5.2, 13.6, 7.76, 2.2, 0.7); wave(amber, 5.2, 13.6, 7.76, 2.5, 0.35); wave(rose, 17.4, 24.2, 7.76, 2.1, 0.6); wave(amber, 15.2, 24.2, 14.5, 2.3, 0.8);
  ([[8.8, 10.6, -1], [18.4, 12.8, -1], [21.8, 9.4, 1]] as const).forEach(([x, z, out], i) => tube(i % 2 ? rose : amber, Array.from({ length: 24 }, (_, k): Point => [x + out * 0.03, y + 1.6 + Math.sin((k / 24) * Math.PI * 2) * 0.85, z + Math.cos((k / 24) * Math.PI * 2) * 0.95]), 0.035, true, 64));
  light(0xff6a50, 13, 7, 9.5, y + 3, 9.8); light(0xffa050, 13, 7, 20, y + 3, 11.2);

  // restoration studio: a picture on the easel, lamps, jars and brushes
  sheet(m.stone, [-14.6, 4.35, 10.45, 14.64], [], y + 0.015);
  for (const x of [-9, -1.5]) box(m.strip, 4.5, 0.04, 0.14, x, top - 0.03, 12.6);
  const lean = (mat: THREE.Material, w: number, h: number, d: number, x: number, up: number, z: number) => { box(mat, w, h, d, x, y + up, z).rotation.x = -0.14; };
  for (const x of [-11.5, -10.3]) lean(m.oakDark, 0.07, 2.3, 0.07, x, 1.15, 14.1);
  lean(m.oakDark, 1.5, 0.08, 0.16, -10.9, 0.85, 14); lean(m.black, 1.7, 1.2, 0.05, -10.9, 1.5, 14);
  face((ctx, w, h) => { PICTURES[8](ctx, w, h); fill(ctx, 'rgba(240,235,222,.85)', w * 0.62, 0, w * 0.38, h); }, 1.6, 1.1, -10.9, y + 1.5, 13.94, Math.PI);
  box(m.paper, 1.9, 0.02, 1, -6.9, y + 0.97, 13.4); box(m.black, 1.3, 0.05, 0.8, -6.9, y + 1, 13.4);
  tube(m.black, [[-4.8, y + 0.95, 13.8], [-4.9, y + 1.6, 13.8], [-5.5, y + 1.75, 13.5]], 0.025); turned(m.steel, -5.55, y + 1.6, 13.5, [[0.18, 0], [0.06, 0.18]]); cyl(m.strip, 0.15, 0.02, -5.55, y + 1.61, 13.5);
  const jars = [m.steel, m.crate, m.paper, m.std(0xa8402c, 0.5), m.std(0x2c5f8a, 0.5)];
  for (let i = 0; i < 12; i++) cyl(jars[i % 5], 0.06 + (i % 3) * 0.015, 0.16 + (i % 4) * 0.05, -1 + i * 0.25, y + 1.05 + (i % 4) * 0.025, 13.8 + (i % 2) * 0.22);
  for (let i = 0; i < 5; i++) box(m.black, 1.2, 0.02, 0.02, -15.5, y + 0.2 + i * 0.17, 13.19);
  mergeStatic(room);
}

/** The great hall over the water, the director's office and the security room */
export function dressArtGallerySecond(group: THREE.Group): void {
  const room = frameOf(group, 'second');
  const { box, cyl, light, face, sheet, tube, turned, track, picture, ...m } = furnish(room);
  const top = R - 0.37, y = S, lights = [12.2, 16.4, 20.6];
  // daylight comes through long panels under the roof lights
  sheet(m.ceiling, [-13.64, 9.64, -8.64, 24.64], [...GALLERY_WELLS.roof, ...lights.map((z): Rect => [-10, 6, z - 0.7, z + 0.7])], top);
  for (const z of lights) { box(m.sky, 16, 0.02, 1.4, -2, top + 0.02, z); for (let x = -6; x < 6; x += 4) box(m.plaster, 0.06, 0.06, 1.4, x, top, z); }
  sheet(m.oak, [-13.64, 9.64, -8.64, 24.64], GALLERY_WELLS.second, y + 0.015);
  light(0xfff6e6, 17, 19, -6, y + 3.1, 14.2); light(0xfff6e6, 17, 19, 2, y + 3.1, 21.6); light(0xfff0d8, 10, 14, 5, y + 3.1, 5); light(0xe8eef2, 5, 9, -11.6, y + 3.1, -3);
  track(-2, 23, 20, true, top); track(8, 17.5, 11, false, top);
  picture(5, 4.2, 2.3); picture(6, 4.2, 2.3); picture(7, 5, 2.8); picture(8, 3.6, 2.3); picture(9, 3.2, 2.3);
  // on the centre plinth: a tall bronze ring
  tube(m.bronze, Array.from({ length: 20 }, (_, i): Point => { const a = (i / 20) * Math.PI * 2; return [-4.4 + Math.cos(a) * 0.6, y + 1.85 + Math.sin(a) * 0.9, 20.6 + Math.sin(a * 2) * 0.22]; }), 0.13, true, 80).castShadow = true;

  dressOffice(room, y, { box, cyl, light, face, turned, ...m });
  // security room: a wall of screens over the console
  box(m.black, 0.12, 1.5, 3.8, -13.55, y + 1.95, -4);
  for (let i = 0; i < 8; i++) face((ctx, w, h) => {
    fill(ctx, '#0d1614', 0, 0, w, h);
    ctx.strokeStyle = '#86b8a4'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, h * 0.9); ctx.lineTo(w * 0.3, h * 0.5); ctx.lineTo(w * (0.6 + (i % 3) * 0.08), h * 0.5); ctx.lineTo(w, h * 0.92); ctx.moveTo(w * 0.3, h * 0.5); ctx.lineTo(w * 0.3, 0); ctx.stroke();
    fill(ctx, '#5c8878', w * (0.4 + (i % 2) * 0.14), h * 0.18, w * 0.13, h * 0.2);
    ctx.fillStyle = '#cfe8dc'; ctx.font = `${h * 0.13}px monospace`; ctx.fillText(`CAM ${i + 1}`, 14, h * 0.16);
  }, 0.84, 0.62, -13.48, y + 1.6 + Math.floor(i / 4) * 0.7, -5.38 + (i % 4) * 0.92, Math.PI / 2, true);
  for (let i = 0; i < 3; i++) box(m.black, 0.3, 0.03, 0.6, -12.85, y + 0.97, -5.2 + i * 1.2);
  box(m.charcoal, 0.6, 0.1, 0.6, -11.6, y + 0.5, -4); box(m.charcoal, 0.1, 0.7, 0.6, -11.3, y + 0.9, -4); cyl(m.steel, 0.04, 0.45, -11.6, y + 0.23, -4); cyl(m.black, 0.3, 0.05, -11.6, y + 0.05, -4);
  mergeStatic(room);
}
