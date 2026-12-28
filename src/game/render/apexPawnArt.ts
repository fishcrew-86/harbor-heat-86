import * as THREE from 'three';
import type { BuildingDef, CityConfig } from '../data/types';
import { DOOR_W } from '../data/walkIns';
import { createNeonSign, glowsAtNight } from './atmosphere';
import { createInteriorKit, type Draw } from './interiorKit';
import { nearOnly } from './nearDetail';

/**
 * Apex Pawn (#661): its painted shopfront, the residents' door to the flats round the corner, the big signs inside, and
 * the card on the till that says whether the shop is for sale. The furniture is data/apexPawn.ts and pawnPieces.ts.
 */
const SHOP = 'bldg_front_pawn';
const FRONT = 'front_pawn';
const GREEN = 0x1f4f47;
const GOLD = 0xd9a93c;
const BULB = 0xffd58a;

type Kit = ReturnType<typeof createInteriorKit>;
const shopOf = (city: CityConfig) => city.buildings.find((b) => b.id === SHOP);

/** Lettering on a panel of its own shape, lit after dark */
function lettered(kit: Kit, group: THREE.Group, draw: Draw, w: number, h: number, x: number, y: number, z: number, [day, night] = [0.25, 0.9]): void {
  const map = kit.paint(draw, 1024, Math.round((1024 * h) / w));
  if (!map) return;
  map.anisotropy = 8;
  const mat = glowsAtNight(new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, roughness: 0.8 }), 'emissiveIntensity', day, night);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  board.position.set(x, y, z);
  group.add(board);
}
const words = (bg: string, lines: [text: string, color: string, size: number, y: number][], font = 'Georgia'): Draw => (ctx, w, h) => {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  for (const [text, color, size, y] of lines) {
    ctx.fillStyle = color;
    ctx.font = `bold ${Math.round(h * size)}px ${font}`;
    ctx.fillText(text, w / 2, h * y, w * 0.94);
  }
};

/** A group in the frame of one outside wall: x to the viewer's right from its middle, z out from it */
function wallFrame(b: BuildingDef, yaw: number): THREE.Group {
  const g = new THREE.Group();
  const s = Math.round(Math.sin(yaw)), c = Math.round(Math.cos(yaw));
  g.position.set(b.x + (s * b.width) / 2, b.baseY, b.z + (c * b.depth) / 2);
  g.rotation.y = yaw;
  return g;
}

function shopfront(b: BuildingDef): THREE.Group {
  const g = wallFrame(b, Math.PI / 2);
  const kit = createInteriorKit(g);
  const { std, glow, box, cyl } = kit;
  const half = b.depth / 2;
  const [green, deep, gold, cream, dark] = [std(GREEN, 0.7), std(0x16382f, 0.8), std(GOLD, 0.45, 0.3), std(0xefe3c4, 0.85), std(0x24262a, 0.7)];
  const beside = DOOR_W / 2 + 0.25;
  // painted timber: posts either side of each window, panels under it
  for (const s of [-1, 1]) {
    for (const x of [s * (half - 0.4), s * beside]) {
      box(green, 0.42, 3.1, 0.16, x, 1.6, 0.08);
      box(deep, 0.24, 2.1, 0.02, x, 1.85, 0.165);
      box(gold, 0.46, 0.07, 0.2, x, 3.02, 0.1);
      box(dark, 0.48, 0.3, 0.22, x, 0.15, 0.11);
    }
    const [a, z] = [beside + 0.21, half - 0.61];
    const [mid, len] = [(s * (a + z)) / 2, z - a];
    box(green, len, 0.62, 0.1, mid, 0.46, 0.09);
    box(gold, len, 0.05, 0.16, mid, 0.79, 0.1);
    for (let i = 0; i < 4; i++) box(deep, len / 4 - 0.22, 0.38, 0.02, mid + ((i + 0.5) / 4 - 0.5) * len, 0.46, 0.145);
    // a striped awning, high enough to walk under
    const n = 12;
    for (let i = 0; i < n; i++) {
      const mat = i % 2 ? cream : green;
      const x = mid + ((i + 0.5) / n - 0.5) * (len + 0.5);
      const strip = box(mat, (len + 0.5) / n, 0.05, 1.16, x, 2.98, 0.68);
      strip.rotation.x = 0.3;
      strip.castShadow = true;
      box(mat, (len + 0.5) / n, 0.2, 0.03, x, 2.72, 1.23);
    }
  }
  // the name board, broken over the door
  box(green, b.depth - 0.3, 0.8, 0.22, 0, 3.62, 0.11).castShadow = true;
  for (const y of [3.22, 4.02]) box(gold, b.depth - 0.2, 0.06, 0.28, 0, y, 0.14);
  lettered(kit, g, words('#1f4f47', [['APEX PAWN & TECH', '#ffd976', 0.8, 0.77]]), 6.4, 0.66, -5.9, 3.62, 0.235);
  lettered(kit, g, words('#1f4f47', [['BUY · SELL · LOAN', '#f4e8c8', 0.56, 0.7]]), 3.4, 0.66, 0, 3.62, 0.235);
  lettered(kit, g, words('#1f4f47', [['GOLD · HI-FI · TV · GUITARS', '#ffd976', 0.52, 0.68]]), 6, 0.66, 6.3, 3.62, 0.235);
  for (const x of [-8.2, -5.9, -3.6, 4.4, 6.4, 8.4]) {
    box(dark, 0.04, 0.04, 0.42, x, 4.2, 0.3);
    box(dark, 0.3, 0.1, 0.16, x, 4.18, 0.5);
    box(glow(BULB, BULB, 0.5, 2), 0.24, 0.03, 0.1, x, 4.12, 0.5);
  }
  // the pawnbroker's three gold balls, out on a bracket beside the door
  const ball = glow(0xf0bc34, 0xe0a010, 0.25, 0.7);
  box(gold, 0.08, 0.08, 1.5, -2.75, 5.05, 0.75);
  box(gold, 0.08, 1.1, 0.08, -2.75, 4.75, 0.05);
  const stay = box(gold, 0.05, 0.05, 1.05, -2.75, 4.7, 0.42);
  stay.rotation.x = -0.75;
  for (const [z, y] of [[0.72, 4.62], [1.4, 4.62], [1.06, 4.2]]) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), ball);
    o.position.set(-2.75, y, z);
    o.castShadow = true;
    g.add(o);
    cyl(gold, 0.018, 5.05 - y, -2.75, (5.05 + y) / 2, z, 'y', 6);
  }
  // neon in the windows
  for (const [text, color, w, x] of [['OPEN', 0x4ae0d0, 1.3, -6.54], ['WE BUY GOLD', 0xffb43c, 1.66, -4.76]] as const) {
    const sign = createNeonSign(text, color, w);
    sign.position.set(x, 2.32, -0.42);
    g.add(sign);
  }
  return g;
}

/** The way up to the flats: a door for the residents, their bells and letterboxes, and the names on a lit board */
function flatsDoor(b: BuildingDef): THREE.Group {
  const g = wallFrame(b, 0);
  const kit = createInteriorKit(g);
  const { std, glow, box, cyl } = kit;
  const x = 4.4;
  const [stone, teal, brass, dark, steel] = [std(0xd8cdb4, 0.9), std(0x24606a, 0.6), std(GOLD, 0.45, 0.3), std(0x24262a, 0.7), std(0x9aa2a4, 0.5, 0.4)];
  const pane = glow(0xffe0a0, 0xffc870, 0.25, 0.6);
  box(stone, 2.5, 0.12, 0.34, x, 0.06, 0.17);
  for (const s of [-1, 1]) {
    box(stone, 0.34, 2.9, 0.2, x + s * 0.98, 1.45, 0.1);
    box(stone, 0.44, 0.24, 0.26, x + s * 0.98, 0.12, 0.13);
  }
  box(stone, 2.5, 0.3, 0.28, x, 3, 0.14);
  box(dark, 1.62, 2.78, 0.06, x, 1.45, 0.03);
  box(teal, 1.36, 2.12, 0.08, x, 1.18, 0.07);
  for (const s of [-1, 1]) {
    box(pane, 0.44, 1.02, 0.02, x + s * 0.31, 1.62, 0.115);
    box(dark, 0.5, 0.56, 0.02, x + s * 0.31, 0.6, 0.112);
  }
  box(teal, 0.08, 1.06, 0.03, x, 1.62, 0.12);
  box(pane, 1.36, 0.36, 0.03, x, 2.52, 0.075);
  cyl(brass, 0.03, 0.5, x + 0.1, 1.15, 0.16, 'y', 8);
  // the canopy and its lamp
  const canopy = box(teal, 2.7, 0.12, 0.95, x, 3.24, 0.48);
  canopy.castShadow = true;
  box(brass, 2.74, 0.05, 0.03, x, 3.24, 0.96);
  box(glow(BULB, BULB, 0.6, 2), 0.7, 0.05, 0.2, x, 3.16, 0.5);
  kit.light(BULB, 4, 7, x, 2.7, 1);
  lettered(kit, g, words('#12282c', [['TECH FLATS', '#8ff0e4', 0.52, 0.52], ['RESIDENTS 1 TO 12', '#ffd976', 0.2, 0.84]], 'Arial'), 2.6, 0.72, x, 3.94, 0.09, [0.5, 1.1]);
  box(dark, 2.72, 0.84, 0.06, x, 3.94, 0.045); // high enough to read over the canopy
  // bells on one side, letterboxes on the other
  box(steel, 0.36, 0.62, 0.06, x + 1.5, 1.5, 0.03);
  for (let i = 0; i < 12; i++) {
    box(i === 7 ? pane : std(0xefe3c4, 0.8), 0.13, 0.05, 0.02, x + 1.42 + (i % 2) * 0.16, 1.73 - Math.floor(i / 2) * 0.09, 0.065);
  }
  for (let i = 0; i < 12; i++) {
    const [bx, by] = [x - 2.62 + (i % 4) * 0.36, 1.66 - Math.floor(i / 4) * 0.32];
    box(teal, 0.34, 0.3, 0.16, bx, by, 0.08);
    box(dark, 0.22, 0.025, 0.01, bx, by + 0.06, 0.163);
    box(brass, 0.05, 0.05, 0.01, bx, by - 0.06, 0.163);
  }
  return g;
}

/** An old painted advertisement on the wall that faces the laundromat */
function paintedWall(b: BuildingDef): THREE.Group {
  const g = wallFrame(b, Math.PI);
  const kit = createInteriorKit(g);
  lettered(kit, g, (ctx, w, h) => {
    words('#2a5b51', [['CASH FOR', '#f2e2b8', 0.2, 0.3], ['ANYTHING*', '#ffc94a', 0.38, 0.66], ['*almost anything · APEX PAWN, ROUND THE CORNER', '#f2e2b8', 0.09, 0.86]])(ctx, w, h);
    ctx.strokeStyle = '#ffc94a';
    ctx.lineWidth = h * 0.02;
    ctx.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
    // brushwork worn away by forty years of weather, the same every time
    ctx.fillStyle = 'rgba(190,181,168,0.32)';
    for (let i = 0; i < 260; i++) ctx.fillRect((i * 397) % w, (i * 151) % h, 2 + (i % 5) * 3, 1 + (i % 3));
  }, 8.6, 2.5, -3.6, 2.25, 0.03, [0.05, 0.22]);
  for (const x of [-6.4, -0.8]) { // clear of the fire escape
    kit.box(kit.std(0x24262a, 0.7), 0.05, 0.05, 0.5, x, 3.72, 0.25);
    kit.box(kit.glow(BULB, BULB, 0.4, 1.8), 0.34, 0.06, 0.14, x, 3.68, 0.5);
  }
  return g;
}

export function dressApexPawn(city: CityConfig): THREE.Group {
  const root = new THREE.Group();
  const b = shopOf(city);
  if (!b) return root;
  root.add(shopfront(b), flatsDoor(b), paintedWall(b));
  // inside, over the shelves: what each side of the shop is for
  const inside = nearOnly(new THREE.Group(), 50);
  for (const [text, color, w, yaw, along] of [['TV · HI-FI · VIDEO', 0x4ae0d0, 3.4, 0, 0.8], ['WE BUY GOLD', 0xffb43c, 2.8, Math.PI, 0]] as const) {
    const wall = wallFrame(b, yaw + Math.PI); // the wall behind the sign, seen from its far side
    const sign = createNeonSign(text, color, w);
    sign.position.set(along, 2.95, -0.42);
    sign.rotation.y = Math.PI;
    wall.add(sign);
    inside.add(wall);
  }
  root.add(inside);
  return root;
}

/** The card that stands on the till: what the shop costs while it is for sale, and your name for it once it is yours */
export function createTillCard(city: CityConfig): { root: THREE.Group; update: (ownedFrontIds: readonly string[]) => void } {
  const root = new THREE.Group();
  const till = city.props.find((p) => p.id.startsWith(`wi_${SHOP}_pawn_till_`));
  const front = city.frontBusinesses.find((f) => f.id === FRONT);
  if (!till || !front) return { root, update: () => {} };
  const near = nearOnly(new THREE.Group(), 40);
  root.add(near);
  root.position.set(till.x, till.baseY + till.height, till.z);
  root.rotation.y = Math.atan2(front.x - till.x, front.z - till.z); // to whoever is buying
  const card = (lines: Parameters<typeof words>[1], bg: string) => {
    const g = new THREE.Group();
    const kit = createInteriorKit(g);
    const frame = kit.std(0x4a2c1c, 0.7);
    // it hangs from two chains over the till, where you see it from the door
    kit.box(frame, 1.9, 0.72, 0.06, 0, 1.35, 0);
    for (const s of [-1, 1]) kit.cyl(kit.std(0xc9a45c, 0.5, 0.3), 0.012, 1.05, s * 0.8, 2.2, 0, 'y', 6);
    for (const s of [-1, 1]) {
      const face = new THREE.Group();
      face.rotation.y = s > 0 ? 0 : Math.PI;
      g.add(face);
      lettered(kit, face, words(bg, lines, 'Arial'), 1.78, 0.6, 0, 1.35, 0.036, [0.55, 0.8]);
    }
    near.add(g);
    return g;
  };
  const sale = card([['SHOP FOR SALE', '#fff3cf', 0.36, 0.46], [`$${front.costClean.toLocaleString('en-US')} · ASK AT THE TILL`, '#ffd24a', 0.2, 0.8]], '#9c2f24');
  const yours = card([['UNDER NEW', '#ffe08a', 0.32, 0.42], ['MANAGEMENT', '#ffe08a', 0.32, 0.82]], '#1f4f47');
  return {
    root,
    update: (owned) => {
      yours.visible = owned.includes(FRONT);
      sale.visible = !yours.visible;
    },
  };
}
