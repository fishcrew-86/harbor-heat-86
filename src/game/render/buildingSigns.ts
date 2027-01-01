import * as THREE from 'three';
import type { BuildingDef, CityConfig, DoorSide } from '../data/types';
import { artModel, hasArt } from './artModels';
import {
  BRASS, CREAM, IRON, add, box, cutOut, disc, floodlit, haloLetters, lampBoard, letters, lit, litPanel, metal, onWall, solid, stoneName, swanNeck, wallAd, wallPaint, write,
  type Draw,
} from './signKit';

/**
 * The sign each building's own business would have put up (#938), in place of the same black board on all of them. One main
 * sign goes over the way in; a second only where the building is hard to find from another side. Shapes with real depth are
 * modelled in art/baku/signs.js, everything else is put together from signKit.ts.
 */
type Hang = (group: THREE.Group, b: BuildingDef) => void;

/** For walls the sun never reaches, where dark letters would be lost */
const PALE = 0xe4dcc8;
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const doorOf = (b: BuildingDef): DoorSide => b.interior?.doorSide ?? 'south';
const front = (group: THREE.Group, b: BuildingDef) => onWall(group, b, doorOf(b));
/** Over a walk-in's windows and the canopy of its door */
const OVER_DOOR = 3.75;
const model = (g: THREE.Object3D, name: string, x: number, y: number): boolean => {
  if (!hasArt(name)) return false;
  const m = artModel(name);
  m.position.set(x, y, 0);
  g.add(m);
  return true;
};
/** The name down both faces of a blade sign, one letter under another */
function downBlade(g: THREE.Object3D, name: string, x: number, y: number, z: number, half: number, [w, h]: readonly [number, number], ground: string, ink: string): void {
  const pitch = (h - 0.2) / name.length;
  const draw: Draw = (c) => {
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    [...name].forEach((ch, i) => write(c, ch, w / 2, 0.1 + (i + 0.5) * pitch + pitch * 0.38, pitch * 0.76, ink));
  };
  for (const s of [-1, 1]) {
    const face = litPanel(w, h, draw, 0.25, 1);
    if (!face) continue;
    face.position.set(x + (half + 0.005) * s, y, z);
    face.rotation.y = (s * Math.PI) / 2;
    g.add(face);
  }
}

/* ---------------- lit showpieces ---------------- */

/** The canopy's foot, high enough for a truck that pulls in under it */
const CANOPY_Y = 3.75;
/** The blade starts above the letters standing on the canopy, so neither hides the other from along the street */
const BLADE_Y = CANOPY_Y + 3.15;
const cinema: Hang = (group, b) => {
  const g = front(group, b);
  model(g, 'sg_marquee', 0, CANOPY_Y);
  if (model(g, 'sg_blade', 0, BLADE_Y)) downBlade(g, 'MARQUEE', 0, BLADE_Y + 3.27, 1.2, 0.2, [1.5, 5.7], '#5c1c28', '#ffe3a6');
  const board = (w: number, lines: readonly (readonly [string, string])[]) => litPanel(w, 1.16, (c, cw, ch) => {
    c.fillStyle = '#f6ecd2';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = 'rgba(70,50,30,0.35)'; // the rails the letters hang on
    for (const y of [0.53, 1.06]) c.fillRect(0, y, cw, 0.018);
    lines.forEach(([text, color], i) => write(c, text, cw / 2, 0.49 + i * 0.53, 0.33, color, 'block', cw - 0.4));
  });
  const film = board(7.6, [['HARBOR HEAT', '#a3202a'], ['TWO HOURS  ONE BOAT  NO REFUNDS', '#25211f']]);
  film?.position.set(0, CANOPY_Y + 0.85, 2.615);
  if (film) g.add(film);
  for (const s of [-1, 1]) {
    const times = board(2.5, [['TONIGHT', '#a3202a'], ['7  9  MIDNIGHT', '#25211f']]);
    if (!times) continue;
    const [nx, nz] = [2.6 * s, 1.5], l = Math.hypot(nx, nz); // square to the canopy's slanting ends
    times.position.set(4.75 * s + (nx / l) * 0.015, CANOPY_Y + 0.85, 1.3 + (nz / l) * 0.015);
    times.rotation.y = Math.atan2(nx, nz);
    g.add(times);
  }
  letters(g, 'CINEMA', 0.95, CANOPY_Y + 1.7, lit(0xffd58a), { z: 1.95, deep: 0.16 });
};

const arcade: Hang = (group, b) => {
  const g = front(group, b);
  if (model(g, 'sg_arcade', 6.4, 3.7)) downBlade(g, 'ARCADE', 6.4, 6.2, 1.1, 0.22, [1.4, 4.8], '#2a1d4a', '#ffd34a');
  letters(g, 'HIGH SCORE', 1.25, 4.5, lit(0xffd34a), { x: -1.3, z: 0.1, deep: 0.16, fit: 11.5 });
  for (const y of [4.06, 6.2]) box(g, lit(0xff5ab0), 11.5, 0.1, 0.12, -1.3, y, 0.1);
};

/** Masts that start over the ground-floor windows and carry the sign up past the roof */
const motel = (name: string, y: number, [half, tall]: readonly [number, number], words: (g: THREE.Group, y: number) => void): Hang => (group, b) => {
  const g = front(group, b);
  if (!model(g, name, 0, y)) return;
  words(g, y);
  // each mast is its own piece, so that the ledges on the wall run on between them
  for (const x of [-half, half]) {
    box(g, metal(IRON), 0.16, tall, 0.16, x, y + tall / 2, 0.3);
    for (const at of [y + 0.2, b.height - 1.6]) { // what holds it to the wall
      box(g, metal(IRON), 0.36, 0.44, 0.06, x, at, 0.03);
      box(g, metal(IRON), 0.12, 0.14, 0.3, x, at, 0.19);
    }
  }
};
const tidelineHotel = motel('sg_tideline', 3.3, [1.5, 7.2], (g, y) => {
  letters(g, 'TIDELINE', 0.86, y + 4.87, lit(0xffe9b8), { z: 0.67, deep: 0.08, fit: 5.8 });
  box(g, floodlit(0xf0dfba), 4.4, 0.64, 0.03, 0.5, y + 4.05, 0.675);
  letters(g, 'MOTOR HOTEL', 0.42, y + 3.84, solid(0x22405a), { x: 0.5, z: 0.69, deep: 0.05, fit: 4.2 });
  letters(g, 'VACANCY', 0.32, y + 3.08, lit(0xff6a5a, 1.2), { x: -0.5, z: 0.67, deep: 0.05, fit: 2.2 });
});
const saltwayInn = motel('sg_saltway', 3.3, [1.9, 6.2], (g, y) => {
  letters(g, 'SALTWAY', 0.86, y + 4.98, lit(0xffe9b8), { x: -0.05, z: 0.67, deep: 0.08, fit: 5 });
  letters(g, 'MOTOR INN', 0.42, y + 4.28, lit(0x7fe0d4), { x: -0.05, z: 0.67, deep: 0.06, fit: 5 });
  letters(g, 'VACANCY', 0.34, y + 3.33, lit(0xe0402f, 1.1), { z: 0.67, deep: 0.05, fit: 2.7 });
});

/** A different colour out of the gun for every letter */
const respray: Hang = (group, b) => {
  const g = front(group, b);
  const paints = [0xe0463c, 0xf08a2e, 0xf2c53a, 0x52b060, 0x2f9fc4, 0x5a63c8, 0xc24f9e];
  const text = 'QUICK-SPRAY', step = 1.08;
  [...text].forEach((ch, i) => letters(g, ch, 1.05, 4.02 + (i % 2 ? 0.1 : 0), lit(paints[i % paints.length], 0.6, 0.08), { x: (i - (text.length - 1) / 2) * step, z: 0.06, deep: 0.16 }));
  letters(g, 'AUTO BAY', 0.3, 3.52, solid(IRON), { z: 0.03, deep: 0.05 });
};

/* ---------------- metal letters lit from behind ---------------- */

/** A big name high on a tower, over its lobby and away from the entrance that has a sign already */
export function towerName(outer: THREE.Object3D, b: BuildingDef, side: DoorSide, y = 10): void {
  haloLetters(onWall(outer, b, side), b.name.toUpperCase(), 1.7, y, { glow: hex(b.accentColor ?? 0xffd9a0), face: 'block', fit: (side === 'east' ? b.depth : b.width) - 5 });
}

const CLOCK = { id: 'exchange_telegraph', y: 8.3 };
const telegraph: Hang = (group, b) => {
  const g = front(group, b);
  haloLetters(g, 'HARBOR TELEGRAPH', 1, 4.85);
  // the newspaper's clock, as on the old New York Sun building; createTownClock turns its hands
  disc(g, metal(IRON), 1.45, 0.3, 0, CLOCK.y, 0);
  disc(g, metal(BRASS), 1.3, 0.34, 0, CLOCK.y, 0);
  const face = litPanel(2.4, 2.4, (c, w) => {
    c.fillStyle = '#f4ead0';
    c.fillRect(0, 0, w, w);
    c.translate(w / 2, w / 2);
    c.fillStyle = '#2b2f33';
    for (let i = 0; i < 12; i++) { c.save(); c.rotate((i * Math.PI) / 6); c.fillRect(-0.04, -1.08, 0.08, i % 3 ? 0.18 : 0.32); c.restore(); }
  }, 0.2, 0.85);
  if (face) { face.geometry = new THREE.CircleGeometry(1.2, 32); face.position.set(0, CLOCK.y, 0.35); g.add(face); }
};
/** The hands of the Telegraph's clock. They are their own object, outside the city, whose still parts are joined together */
export function createTownClock(city: CityConfig): { group: THREE.Group; update: (hour: number) => void } {
  const group = new THREE.Group();
  const b = city.buildings.find(({ id }) => id === CLOCK.id);
  if (!b) return { group, update: () => {} };
  const wall = onWall(group, b, doorOf(b));
  wall.position.add(new THREE.Vector3(b.x, b.baseY, b.z));
  const hand = (long: number, wide: number, z: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, CLOCK.y, z);
    box(pivot, solid(0x2b2f33), wide, long + 0.16, 0.02, 0, long / 2 - 0.08, 0);
    wall.add(pivot);
    return pivot;
  };
  const [hours, minutes] = [hand(0.62, 0.12, 0.375), hand(0.95, 0.08, 0.4)];
  return { group, update: (hour) => { hours.rotation.z = (-hour / 12) * Math.PI * 2; minutes.rotation.z = -(hour % 1) * Math.PI * 2; } };
}

const telephone: Hang = (group, b) => {
  const g = front(group, b);
  haloLetters(g, 'METRO TELEPHONE', 1.1, 4.8, { color: PALE, glow: '#9fd0ff', fit: 20 });
  // a receiver on a lit blue disc
  const y = 8.4;
  disc(g, metal(IRON), 1.5, 0.24, 0, y, 0);
  disc(g, lit(0x2f6fa8, 0.7), 1.36, 0.28, 0, y, 0);
  const phone = new THREE.Group();
  phone.position.set(0, y, 0.28);
  phone.rotation.z = Math.PI / 4;
  const pale = lit(0xf3ead2, 0.8);
  box(phone, pale, 1.5, 0.26, 0.1, 0, 0.24, 0.05);
  for (const s of [-1, 1]) box(phone, pale, 0.42, 0.56, 0.12, s * 0.62, 0.02, 0.06);
  g.add(phone);
};

const creditTower: Hang = (group, b) => {
  for (const side of ['east', 'south'] as const) haloLetters(onWall(group, b, side), 'HARBOR CREDIT', 2.3, 36.6, { glow: '#ffcf7a', fit: 20 });
};
const creditBank: Hang = (group, b) => {
  const g = front(group, b);
  box(g, floodlit(0xded3bb), 17, 1.7, 0.16, 0, 7, 0.08);
  for (const y of [6.15, 7.85]) box(g, solid(0xded3bb, 0.9), 17.3, 0.18, 0.32, 0, y, 0.16);
  letters(g, 'HARBOR CREDIT BANK', 0.95, 6.52, metal(0xb98a36), { face: 'flared', z: 0.16, deep: 0.1, fit: 15.6 });
  for (const x of [-6, -2, 2, 6]) swanNeck(g, x, 8.25);
};

/* ---------------- paint on the wall ---------------- */

const ad = (side: DoorSide | null, [w, h, y]: readonly [number, number, number], ground: string, border: string, ...lines: Parameters<typeof wallAd>[6]): Hang => (group, b) =>
  wallAd(onWall(group, b, side ?? doorOf(b)), w, h, y, ground, border, lines);
/** The owner's name over the doors, small, where the big sign is round the side */
const overDoor = (text: string, color = CREAM): Hang => (group, b) => { letters(front(group, b), text, 0.42, 3.5, solid(color), { face: 'flared', deep: 0.07 }); };
const all = (...parts: Hang[]): Hang => (group, b) => parts.forEach((p) => p(group, b));

/** A number you can read from across the lot: which hangar this is */
const hangar = (n: number): Hang => (group, b) => wallPaint(front(group, b), 5.4, 3.4, 3.9, (c, w, h) => {
  write(c, String(n), 1.5, h - 0.2, 2.9, '#f0e6cc');
  write(c, 'COUNTY', 3.7, 1.55, 0.6, '#f0e6cc', 'block', 2.8);
  write(c, 'HANGAR', 3.7, 2.55, 0.6, '#f0e6cc', 'block', 2.8);
}, { worn: 0.5 });
const bay = (n: number): Hang => (group, b) => wallPaint(front(group, b), 2.2, 2.3, 3.4, (c, w, h) => {
  c.fillStyle = hex(b.accentColor ?? 0xe8dabb);
  c.beginPath();
  c.arc(w / 2, h / 2, 1.05, 0, Math.PI * 2);
  c.fill();
  write(c, String(n), w / 2, h / 2 + 0.66, 1.32, '#f7f0dc');
}, { x: -b.width / 2 + 3.4, worn: 0.5 });

const recycling: Hang = (group, b) => {
  wallAd(front(group, b), 14, 3, 4, '#2c5a3c', '#e8dfc2', [['HARBOR RECYCLING', 1, '#f0e6cc'], ['GLASS  CANS  PAPER', 0.5, '#f2c84b']], undefined, { x: 1.6 });
  const g = front(group, b);
  // three arrows chasing each other round
  for (let i = 0; i < 3; i++) {
    const a = new THREE.Shape([[-0.75, 0], [0.35, 0], [0.35, -0.24], [0.95, 0.2], [0.35, 0.64], [0.35, 0.4], [-0.75, 0.4]].map(([x, y]) => new THREE.Vector2(x, y + 0.5)));
    cutOut(g, floodlit(0xf0e6cc), a, 0.08, -7.6, 5.4, 0.03).rotation.z = (i * Math.PI * 2) / 3;
  }
};

/* ---------------- stone, tile and iron ---------------- */

const stone = (text: string, h: number, w: number, y = OVER_DOOR, look?: Parameters<typeof stoneName>[5]): Hang => (group, b) => stoneName(front(group, b), text, h, y, w, look);

const railOffice: Hang = (group, b) => {
  const g = front(group, b);
  haloLetters(g, 'HARBOR RAIL', 1, 4.85, { color: BRASS, fit: 11 });
  // a spoked wheel between two wings
  const [y, brass] = [8.2, metal(BRASS)];
  add(g, new THREE.TorusGeometry(1, 0.13, 6, 24), brass, 0, y, 0.18);
  disc(g, brass, 0.24, 0.26, 0, y, 0.04);
  for (let i = 0; i < 4; i++) box(g, brass, 1.9, 0.1, 0.08, 0, y, 0.16).rotation.z = (i * Math.PI) / 4;
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(g, brass, 2.2 - i * 0.55, 0.2, 0.1, s * (2.35 - i * 0.28), y + 0.42 - i * 0.36, 0.14);
};
const bathhouse: Hang = (group, b) => {
  const g = front(group, b);
  const panel = litPanel(13, 2.9, (c, w, h) => {
    const t = 0.145;
    for (let x = 0; x < w / t; x++) for (let y = 0; y < h / t; y++) { // small square tiles, waves along the foot
      const v = h - (y + 0.5) * t, wave = 0.52 + Math.sin(x * 0.55) * 0.14;
      const edge = x < 2 || y < 2 || x > w / t - 3;
      c.fillStyle = edge || (v > wave - 0.13 && v < wave + 0.08) ? '#f3ead2' : v < wave ? ((x * 7 + y * 13) % 5 ? '#2b8f96' : '#257d86') : ((x * 5 + y * 11) % 7 ? '#8fd0cb' : '#a5dad4');
      c.fillRect(x * t, y * t, t - 0.016, t - 0.016);
    }
  }, 0.06, 0.28);
  if (!panel) return;
  panel.position.set(0, 5.3, 0.12);
  box(g, solid(0xf3ead2), 13.2, 3.1, 0.11, 0, 5.3, 0.055);
  g.add(panel);
  letters(g, 'TIDELINE BATHHOUSE', 0.92, 5.2, solid(0x1d4f63), { face: 'flared', z: 0.12, deep: 0.09, fit: 11.6 });
};
/** Cut from plate and bolted to two rails, as the works would make its own */
const ironworks: Hang = (group, b) => {
  const g = front(group, b);
  for (const y of [4.72, 5.42]) box(g, metal(IRON), 9.4, 0.1, 0.1, 0, y, 0.1);
  letters(g, 'IRONWORKS', 1.05, 4.55, lit(0xb0502c, 0.4, 0), { z: 0.16, deep: 0.12, fit: 9 });
};

/* ---------------- plain working signs ---------------- */

const board = ([w, h, y]: readonly [number, number, number], ground: number, frame: number, lamps: number, ...lines: Parameters<typeof lampBoard>[6]): Hang => (group, b) =>
  lampBoard(front(group, b), w, h, y, ground, frame, lines, { lamps });
const garage: Hang = (group, b) => {
  const g = front(group, b);
  lampBoard(g, 8.4, 0.95, 3.42, 0xe3b53a, 0x2b2d30, [['EXCHANGE GARAGE', 0.48, 0x2b2d30]], { x: -0.9, lamps: 0 });
  disc(g, metal(IRON), 0.86, 0.14, 5.2, 4.2, 0);
  disc(g, lit(0x2f6fa8, 0.8), 0.76, 0.18, 5.2, 4.2, 0);
  letters(g, 'P', 0.95, 3.72, lit(0xf7f0dc), { x: 5.2, z: 0.18, deep: 0.06 });
};

/* ---------------- small shopfronts, each board cut to its own shape ---------------- */

/** Where the awning ends on these shops */
const SHOP_Y = 3.36;
/** The roof band stands 11 cm out from the wall, and these boards reach up over it */
const shop = (group: THREE.Group, b: BuildingDef) => { const g = front(group, b); g.translateZ(0.12); return g; };
const ellipse = (w: number, h: number) => new THREE.Shape().absellipse(0, 0, w / 2, h / 2, 0, Math.PI * 2, false, 0);
const needle: Hang = (group, b) => {
  const g = shop(group, b), y = SHOP_Y + 1;
  cutOut(g, solid(0x7a3f5e), ellipse(7.6, 1.9), 0.12, 0, y, 0.02);
  cutOut(g, floodlit(0xf3e6d2), ellipse(7.2, 1.6), 0.05, 0, y, 0.14);
  letters(g, 'NEEDLE & THREAD', 0.5, y - 0.24, solid(0x7a3f5e), { face: 'flared', z: 0.19, deep: 0.04, fit: 5.9 });
  // a reel of thread, and the needle it runs to
  const [reel, wood] = [new THREE.Group(), solid(0xb98250)];
  reel.position.set(-4.55, y, 0.34);
  for (const v of [-0.55, 0.55]) add(reel, new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14), wood, 0, v, 0);
  add(reel, new THREE.CylinderGeometry(0.32, 0.32, 1, 14), lit(0xd9587f, 0.4, 0.05), 0, 0, 0);
  g.add(reel);
  const pin = add(g, new THREE.CylinderGeometry(0.07, 0.015, 2.3, 8), metal(0xb9c0c4), 4.5, y, 0.24);
  pin.rotation.z = -0.35;
  swanNeck(g, -1.8, y + 1.1);
  swanNeck(g, 1.8, y + 1.1);
};
/** Like the head of a front page */
const news: Hang = (group, b) => {
  const g = shop(group, b), y = SHOP_Y, ink = solid(0x26282b);
  box(g, floodlit(0xf2ead6), 7.8, 1.95, 0.12, 0, y + 0.98, 0.07);
  letters(g, 'HARBOR NEWS', 0.78, y + 0.82, ink, { face: 'flared', z: 0.13, deep: 0.05, fit: 7 });
  for (const [v, t] of [[0.68, 0.05], [0.6, 0.02], [1.8, 0.05]]) box(g, ink, 7.2, t, 0.02, 0, y + v, 0.14);
  letters(g, 'PAPERS - MAGAZINES - CIGARS', 0.25, y + 0.22, solid(0x9a2f2a), { z: 0.13, deep: 0.03, fit: 7 });
  swanNeck(g, -2.2, y + 2.15);
  swanNeck(g, 2.2, y + 2.15);
};
/** A strip of film, a picture in each frame */
const photo: Hang = (group, b) => {
  const g = shop(group, b), y = SHOP_Y + 0.06;
  box(g, solid(0x23262a, 0.5), 10.4, 2, 0.1, 0, y + 1, 0.06);
  const hole = lit(0xf3ead2, 0.7, 0.2);
  for (let i = 0; i < 20; i++) for (const v of [0.15, 1.85]) box(g, hole, 0.24, 0.14, 0.02, (i - 9.5) * 0.51, y + v, 0.12);
  [0xe8a33c, 0xd9624a, 0x3f9aa0].forEach((color, i) => box(g, lit(color, 0.6), 3.2, 1.3, 0.03, (i - 1) * 3.38, y + 1, 0.12));
  ['ONE', 'HOUR', 'PHOTO'].forEach((word, i) => letters(g, word, 0.7, y + 0.66, lit(0xfff6de, 0.9), { x: (i - 1) * 3.38, z: 0.135, deep: 0.06, fit: 2.8 }));
};
const flowers: Hang = (group, b) => {
  const g = shop(group, b), y = SHOP_Y;
  const arch = new THREE.Shape();
  arch.moveTo(-4.6, 0); arch.lineTo(4.6, 0); arch.lineTo(4.6, 0.75); arch.quadraticCurveTo(0, 2.35, -4.6, 0.75);
  cutOut(g, solid(0x44684a), arch, 0.14, 0, y, 0.02);
  letters(g, 'CANAL FLOWERS', 0.62, y + 0.28, lit(0xffeccb, 0.7), { face: 'flared', z: 0.16, deep: 0.06, fit: 7.6 });
  for (const [x, v, r, color] of [[-4.7, 0.5, 0.5, 0xe8708a], [4.7, 0.5, 0.5, 0xf0b23e], [0, 1.62, 0.36, 0xe8708a]] as const) {
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; disc(g, floodlit(color), r * 0.42, 0.1, x + Math.cos(a) * r * 0.6, y + v + Math.sin(a) * r * 0.6, 0.16 + (i % 2) * 0.02); }
    disc(g, solid(0x7a4a24), r * 0.34, 0.16, x, y + v, 0.16);
  }
};

/* ---------------- which building gets what ---------------- */

/** North Light is a lighthouse, Apex Pawn has its own shopfront (apexPawnArt.ts), and the terrace is somewhere to land on */
const NONE: Hang = () => {};
export const SIGNS: Readonly<Record<string, Hang>> = {
  exchange_cinema: cinema,
  exchange_arcade: arcade,
  exchange_telegraph: telegraph,
  exchange_annex: (group, b) => haloLetters(front(group, b), 'TELEGRAPH ANNEX', 0.7, 4.3, { color: PALE, fit: 11.5 }),
  exchange_courtyard: all(ad('east', [13, 6.4, 4.3], '#26443f', '#ead9b0', ['EXCHANGE', 1.5, '#ead9b0'], ['COURT', 1.5, '#d98a4a'], ['OFFICES - DAY OR MONTH', 0.55, '#ead9b0']), overDoor('EXCHANGE COURT')),
  exchange_garage_office: garage,
  exchange_maintenance: board([10.5, 1.9, 4], 0x35525a, 0xd8ccb2, 2, ['EXCHANGE MAINTENANCE', 0.56, 0xf0e6cc], ['BOILERS  LIFTS  WIRING', 0.34, 0xf2c84b]),
  bldg_credit_tower: creditTower,
  bldg_clearing_bank: creditBank,
  bldg_scrapyard_annex: board([10, 1.5, 3.8], 0x8a3a2c, 0x33373a, 2, ['SCRAPYARD ANNEX', 0.7, 0xf0e6cc]),
  bldg_front_pawn: NONE,
  bldg_front_respray: respray,
  bldg_alley_west: stone('WEST EXCHANGE APARTMENTS', 0.52, 12.5, 3.55),
  bldg_lab_terrace: NONE,
  bldg_east_freight: all(ad(null, [17, 5.6, 4.1], '#b5552b', '#f0e0bc', ['EAST FREIGHT', 1.8, '#f6e8c8'], ['LOGISTICS DEPOT', 0.9, '#2b2a2c'])),
  bldg_outskirts_chop: ad(null, [16, 2.5, 3.7], '#a8502a', '#f0e0bc', ['RUSTVALE', 0.95, '#f8ead0'], ['CHOP & SALVAGE - WE BUY WRECKS', 0.48, '#f8ead0']),
  bldg_outskirts_freight: board([15, 2, 4.1], 0x1f5a40, 0xe8dfc2, 3, ['BAYLINE FREIGHT', 0.9, 0xf6ecd0], ['DISPATCH', 0.36, 0xf2c84b]),
  bldg_recycling_plant: recycling,
  bldg_saltway_motor_inn: saltwayInn,
  link_union_press: ad(null, [15, 5.8, 6.9], '#ead9b4', '#2a2c30', ['UNION PRESS', 2, '#9a2c26'], ['BOOKS - BILLS - POSTERS', 0.75, '#2a2c30']),
  link_press_warehouse: ad(null, [17, 3.2, 3.8], '#31506a', '#ead9b4', ['UNION PAPER SUPPLY', 1.2, '#f2e6c8'], ['BY THE REAM OR THE ROLL', 0.45, '#f2c84b']),
  link_metro_telephone: telephone,
  link_linden_flats: stone('LINDEN FLATS', 0.62, 8.6, 3.55),
  link_rail_office: railOffice,
  link_dispatch_office: board([15, 2, 3.95], 0x2c4a63, 0xd8ccb2, 3, ['WEST EXCHANGE DISPATCH', 0.72, 0xf0e6cc], ['TRUCKS DAY AND NIGHT', 0.36, 0xf2c84b]),
  link_needle_and_thread: needle,
  link_newsstand: news,
  link_camera_shop: photo,
  link_plant_shop: flowers,
  tideline_hotel: tidelineHotel,
  tideline_bathhouse: bathhouse,
  // seen from the street through the gap between the shops in front of it
  old_town_engine_house: stone('ENGINE HOUSE', 0.9, 9, 6, { x: -3, stone: 0xcbb894, ink: 0x6a2a22 }),
  // the foundry hides its front, so the big sign is round the corner
  old_town_pattern_shop: all(overDoor('PATTERN SHOP'), ad('west', [9.5, 2.7, 3], '#6d3a2a', '#ead2a0', ['PATTERN SHOP', 1, '#f2dcae'], ['WOOD  WAX  PLASTER', 0.42, '#ead2a0'])),
  old_town_ironworks_office: ironworks,
  lighthouse_tower: NONE,
  ...Object.fromEntries([1, 2, 3].map((n) => [`public_airstrip_hangar_${n}`, hangar(n)])),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`bldg_hideout_bay${n}`, bay(n)])),
};

/** Hangs a building's sign. One with no design of its own gets a plain board with its name, over its door */
export function hangSign(group: THREE.Group, b: BuildingDef): void {
  const own = SIGNS[b.id];
  if (own) return own(group, b);
  const wide = ['east', 'west'].includes(doorOf(b)) ? b.depth : b.width;
  const w = Math.min(wide - 2, 12);
  if (w < 5 || b.height < 6) return;
  lampBoard(front(group, b), w, 1.3, OVER_DOOR, 0x35424a, b.accentColor ?? CREAM, [[b.name.toUpperCase(), 0.62, 0xf0e6cc]], { lamps: 2 });
}
