import * as THREE from 'three';
import { GALLERY_SITE, GALLERY_VOLUMES, GALLERY_WELLS, GALLERY_Y } from '../data/artGallery';
import { createInteriorKit, mergeStatic, type Draw } from './interiorKit';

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
  group.add(room);
  return room;
}

/** The room's shared materials and shapes */
function furnish(room: THREE.Group) {
  const kit = createInteriorKit(room);
  const { std, glow, box } = kit;
  const mats = {
    ceiling: glow(0x67625a, 0xfff0dc, 0.62, 0.68), oak: std(0xbf9d76, 0.75), oakDark: std(0x8a6a4a, 0.75), stone: std(0xcfc7b8, 0.8),
    charcoal: std(0x35322f, 0.8), black: std(0x1d1c1b, 0.7), bronze: std(0x7a5a3c, 0.4, 0.5), plaster: std(0xf0ebe0, 0.85),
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
  return { ...kit, ...mats, sheet, tube, turned, track, picture };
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
  light(0xfff0d8, 17, 20, -3, 3.1, -3.6); light(0xfff0d8, 8, 12, -11.6, 3.1, 1); light(0xf4f2ea, 8, 12, 9.6, 3.1, 3.6); light(0xeaf0f4, 6, 9, 9.6, 3.1, -4); light(0xf4f2ea, 10, 14, 17, 3.1, 1); light(0xfff0d8, 4, 8, -17, 3.1, 5.4);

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
  // vault: canvases upright in the racks, and a case on the plinth
  const edges = [m.paper, m.black, m.oak, m.charcoal];
  const stored = (i: number) => { const h = 0.95 - ((i * 7) % 5) * 0.09, row = i % 2; return { h, y: 0.16 + row * 1.24 + h / 2, mat: edges[(i * 3 + (i >> 2)) % 4] }; };
  for (let i = 0; i < 74; i++) { const c = stored(i); box(c.mat, 0.115, c.h, 0.05, 6.98 + (i >> 1) * 0.145, c.y, -6.68); }
  for (let i = 0; i < 50; i++) { const c = stored(i + 3); box(c.mat, 0.05, c.h, 0.12, 7.12, c.y, -5.25 + (i >> 1) * 0.15); }
  for (const x of [6.83, 12.37]) box(m.black, 0.08, 2.5, 0.09, x, 1.3, -6.66);
  for (const z of [-5.37, -1.43]) box(m.black, 0.09, 2.5, 0.08, 7.14, 1.3, z);
  for (const up of [0.12, 1.33, 2.54]) { box(m.black, 5.6, 0.07, 0.08, 9.6, up, -6.66); box(m.black, 0.08, 0.07, 4, 7.14, up, -3.4); }
  turned(m.bronze, 9.6, 0.95, -1.5, [[0, 0], [0.16, 0.02], [0.08, 0.14], [0.2, 0.4], [0.1, 0.62], [0, 0.66]]);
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
  light(0xfff6e6, 17, 19, -6, y + 3.1, 14.2); light(0xfff6e6, 17, 19, 2, y + 3.1, 21.6); light(0xfff0d8, 10, 14, 5, y + 3.1, 5); light(0xe8eef2, 5, 9, -11.6, y + 3.1, -3); light(0xffe2b8, 6, 9, -4, y + 3.1, -6);
  track(-2, 23, 20, true, top); track(8, 17.5, 11, false, top);
  picture(5, 4.2, 2.3); picture(6, 4.2, 2.3); picture(7, 5, 2.8); picture(8, 3.6, 2.3); picture(9, 3.2, 2.3);
  // on the centre plinth: a tall bronze ring
  tube(m.bronze, Array.from({ length: 20 }, (_, i): Point => { const a = (i / 20) * Math.PI * 2; return [-4.4 + Math.cos(a) * 0.6, y + 1.85 + Math.sin(a) * 0.9, 20.6 + Math.sin(a * 2) * 0.22]; }), 0.13, true, 80).castShadow = true;

  // director's office
  const rug = m.std(0x7d3a2c, 0.95);
  box(rug, 5, 0.02, 3.2, -4.4, y + 0.035, -5.6);
  box(m.paper, 0.6, 0.03, 0.42, -4.5, y + 0.82, -6); box(m.black, 0.36, 0.1, 0.24, -5.4, y + 0.86, -6.1); turned(m.bronze, -3.4, y + 0.8, -6.2, [[0.12, 0], [0.12, 0.03], [0.02, 0.05], [0.02, 0.36], [0.02, 0.36]]); turned(m.strip, -3.4, y + 1.16, -6.2, [[0.17, 0], [0.1, 0.18]]);
  box(m.charcoal, 0.7, 0.12, 0.7, -4.4, y + 0.5, -7.3); box(m.charcoal, 0.7, 0.8, 0.1, -4.4, y + 0.95, -7.62); cyl(m.steel, 0.04, 0.45, -4.4, y + 0.23, -7.3); cyl(m.black, 0.3, 0.05, -4.4, y + 0.05, -7.3);
  const spines = [m.charcoal, rug, m.oak, m.paper, m.std(0x274b43, 0.8)];
  for (let row = 0; row < 4; row++) for (let i = 0; i < 28; i++) { const h = 0.3 + ((i * 5 + row) % 4) * 0.03; box(spines[(i * 7 + row * 2 + (i >> 3)) % 5], 0.1, h, 0.05, -2.4 + i * 0.133, y + 0.2 + row * 0.5 + h / 2, -7.88); }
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
