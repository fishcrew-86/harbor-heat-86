import * as THREE from 'three';
import { BAY, bays, BOOTH, COLUMN_X, HALL, LANE, LANES, MIDDLE, RAMPS, STOREY, THICK, WALL } from '../data/parkingGarage';
import type { CityConfig } from '../data/types';
import { catchesLamps, setSiteLamps } from './lampLight';
import { glowsAtNight, neonMaterial, radialTexture } from './atmosphere';

/** What the car park has besides its floors, posts and walls (#642): paint, lights and signs. All of it stands still. */

const QUARTER = Math.PI / 2;
const mid = (a: number, b: number) => (a + b) / 2;
type Spot = { x: number; y: number; z: number; w: number; d: number; yaw?: number };

/** Paint and light lie a finger above the floor, pulled toward the camera so they don't flicker with it */
const liesFlat = <T extends THREE.Material>(m: T, layer: number): T => {
  m.polygonOffset = true;
  m.polygonOffsetFactor = -layer;
  m.polygonOffsetUnits = -layer * 2;
  return m;
};
/** Copies of one shape, `w` wide and `d` deep, turned by `yaw` */
function copies(root: THREE.Object3D, name: string, geometry: THREE.BufferGeometry, material: THREE.Material, spots: readonly Spot[]): void {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((s, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), turn.setFromAxisAngle(up, s.yaw ?? 0), new THREE.Vector3(s.w, 1, s.d))));
  mesh.computeBoundingSphere();
  mesh.name = name;
  root.add(mesh);
}
const plane = () => new THREE.PlaneGeometry(1, 1).rotateX(-QUARTER);

/** An arrow painted on the floor, pointing along +z */
function arrowShape(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (const [i, [x, y]] of ([[-0.3, 1.4], [0.3, 1.4], [0.3, -0.35], [0.85, -0.35], [0, -1.6], [-0.85, -0.35], [-0.3, -0.35]] as const).entries()) if (i) s.lineTo(x, y); else s.moveTo(x, y);
  s.closePath();
  return new THREE.ShapeGeometry(s).rotateX(-QUARTER);
}

/** Arrows every few metres along the flat parts of the lanes */
function arrows(): Spot[] {
  const EVERY = 11;
  return [LANES.up, LANES.down].flatMap((lane) => {
    const out: Spot[] = [];
    let since = EVERY * 0.6;
    for (let i = 1; i < lane.length; i++) {
      const [a, b] = [lane[i - 1], lane[i]];
      const step = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (a[1] !== b[1] || Math.min(a[2], b[2]) < HALL.z0 || Math.max(a[2], b[2]) > HALL.z1) { if (a[1] !== b[1]) since = EVERY * 0.6; continue; }
      since += step;
      if (since < EVERY) continue;
      since = 0;
      out.push({ x: mid(a[0], b[0]), y: a[1] + 0.03, z: mid(a[2], b[2]), w: 1, d: 1, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) });
    }
    return out;
  });
}

/** The lines either side of each parking bay */
function bayLines(): Spot[] {
  const seen = new Set<string>();
  return bays.flatMap((b) => {
    const long = Math.abs(Math.sin(b.yaw)) > 0.5; // nose to the east or west
    return [-1, 1].flatMap((side): Spot[] => {
      const x = b.x + (long ? 0 : (side * BAY.width) / 2), z = b.z + (long ? (side * BAY.width) / 2 : 0);
      const key = `${b.floor}|${x.toFixed(0)}|${z.toFixed(0)}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ x, y: b.floor * STOREY + 0.03, z, w: long ? BAY.depth : 0.12, d: long ? 0.12 : BAY.depth }];
    });
  });
}

/** Tubes on the ceilings of the two lower floors, and lamps on the roof's walls: each lights a patch of floor */
function lights(): { tubes: Spot[]; lamps: Spot[]; pools: Spot[] } {
  const tubes: Spot[] = [], lamps: Spot[] = [], pools: Spot[] = [];
  const xs = [LANE.west, mid(COLUMN_X[1], COLUMN_X[2]), mid(COLUMN_X[2], COLUMN_X[3]), LANE.east];
  const rows = [mid(HALL.z0, RAMPS.north) - 4.5, mid(HALL.z0, RAMPS.north) + 4.5, mid(RAMPS.north, RAMPS.south) - 7, mid(RAMPS.north, RAMPS.south) + 7, mid(RAMPS.south, HALL.z1)];
  for (const floor of [0, 1]) for (const z of rows) for (const x of xs) {
    if (z > RAMPS.north && z < RAMPS.south && (x === LANE.west || x === LANE.east)) continue; // the ramps
    tubes.push({ x, y: (floor + 1) * STOREY - THICK - 0.06, z, w: 0.22, d: 2.4 });
    pools.push({ x, y: floor * STOREY + 0.05, z, w: 18, d: 18 });
  }
  const top = STOREY * 2, inset = WALL.thick / 2;
  for (const z of [HALL.z0 + 6, RAMPS.north - 1, RAMPS.south + 1, HALL.z1 - 5]) for (const [x, side] of [[HALL.x0 + inset, 1], [HALL.x1 - inset, -1]] as const) {
    if (side < 0 && z === RAMPS.north - 1) continue; // the bridge leaves here
    lamps.push({ x, y: top + WALL.height + 0.16, z, w: 0.3, d: 0.6 });
    pools.push({ x: x + side * 5, y: top + 0.05, z, w: 20, d: 20 });
  }
  for (const x of [mid(MIDDLE.x0, MIDDLE.x1)]) for (const z of [HALL.z0 + inset, HALL.z1 - inset]) {
    lamps.push({ x, y: top + WALL.height + 0.16, z, w: 0.6, d: 0.3 });
    pools.push({ x, y: top + 0.05, z: z + (z < RAMPS.north ? 5 : -5), w: 20, d: 20 });
  }
  return { tubes, lamps, pools };
}

/** Lamps on the walls round the Exchange and Foundry decks, each lighting the deck in front of it */
function deckLamps(city: CityConfig): { lamps: Spot[]; pools: Spot[] } {
  const lamps: Spot[] = [], pools: Spot[] = [];
  for (const deck of city.decks) {
    if (deck.id !== 'exchange_garage_deck' && deck.id !== 'old_town_garage_deck') continue;
    for (const w of city.parapets) {
      if (Math.abs(w.baseY - deck.topY) > 0.1 || Math.abs(w.x - deck.x) > deck.width / 2 || Math.abs(w.z - deck.z) > deck.depth / 2) continue;
      const alongX = w.width > w.depth, long = Math.max(w.width, w.depth);
      if (long < 5) continue;
      const count = Math.ceil(long / 16), y = w.baseY + w.height;
      for (let i = 0; i < count; i++) {
        const off = long * ((i + 0.5) / count - 0.5), x = w.x + (alongX ? off : 0), z = w.z + (alongX ? 0 : off);
        lamps.push({ x, y: y + 0.08, z, w: alongX ? 0.6 : 0.3, d: alongX ? 0.3 : 0.6 });
        pools.push({ x: x + (alongX ? 0 : Math.sign(deck.x - x) * 5), y: w.baseY + 0.05, z: z + (alongX ? Math.sign(deck.z - z) * 5 : 0), w: 20, d: 20 });
      }
    }
  }
  return { lamps, pools };
}

/** The floors, columns, walls and ramps of the three car parks */
const PARTS = /^(garage_d|pil_|para_d|ramp_garage_|garage_(wall|booth)|exchange_(garage_(deck|ramp|pier)|walkover|deck|connector|terrace_return|roof_south_rail)|old_town_(garage|foundry_(link|return)))/;
export const inGarage = (id: string): boolean => PARTS.test(id);
/** Lets a part of a car park catch its lamps after dark; anything else keeps its material as it is */
export const litInGarage = <T extends THREE.MeshStandardMaterial>(id: string, material: T): T => (inGarage(id) ? catchesLamps(material) : material);

export function addParkingGarageArt(root: THREE.Object3D, city: CityConfig, flat: (color: number) => THREE.MeshStandardMaterial, signOf: (title: string, sub: string, color: string, size: number) => THREE.Texture | null): void {
  const pad = new THREE.Mesh(new THREE.BoxGeometry(HALL.x1 - HALL.x0, 0.03, HALL.z1 - HALL.z0), catchesLamps(flat(0x7c7b76)));
  pad.position.set(mid(HALL.x0, HALL.x1), 0.015, mid(HALL.z0, HALL.z1));
  pad.receiveShadow = true;
  root.add(pad);

  copies(root, 'garage-bays', plane(), liesFlat(catchesLamps(flat(0xe4e0d2)), 3), bayLines());
  copies(root, 'garage-arrows', arrowShape(), liesFlat(catchesLamps(flat(0xf5b700)), 3), arrows());

  const { tubes, ...own } = lights(), decks = deckLamps(city);
  const lamps = [...own.lamps, ...decks.lamps], pools = [...own.pools, ...decks.pools];
  const lit = glowsAtNight(neonMaterial(0xfff0cf, 1), 'emissiveIntensity', 0.9, 2.2);
  setSiteLamps('garages', [...tubes.filter((t) => t.y < STOREY).map(({ x, z }) => ({ x, z, k: 0.13 })), ...lamps.map(({ x, z }) => ({ x, z, k: 0.35 }))]);
  copies(root, 'garage-tubes', new THREE.BoxGeometry(1, 0.1, 1), lit, tubes);
  copies(root, 'garage-lamps', new THREE.BoxGeometry(1, 0.16, 1), lit, lamps);
  const pool = liesFlat(new THREE.MeshBasicMaterial({ map: radialTexture(), color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 4);
  copies(root, 'garage-light', plane(), glowsAtNight(pool, 'opacity', 0.1, 0.27), pools);
  // and on the concrete round each tube
  copies(root, 'garage-ceiling-light', new THREE.PlaneGeometry(1, 1).rotateX(QUARTER), glowsAtNight(pool.clone(), 'opacity', 0.12, 0.35), tubes.map((t) => ({ ...t, y: t.y + 0.05, w: 9, d: 10 })));

  // a board over each way in and out, on the edge of the first floor
  for (const { x, z, yaw, title, sub, color } of [
    { x: LANE.west, z: HALL.z1, yaw: 0, title: 'PARKING', sub: 'WAY IN  ·  ROOF AND BRIDGE', color: '#1d4ed8' },
    { x: LANE.east, z: HALL.z0, yaw: Math.PI, title: 'WAY OUT', sub: 'NORTH RING  ·  NO ENTRY', color: '#7c2d12' },
  ]) {
    const map = signOf(title, sub, color, 58), out = Math.cos(yaw);
    const board = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.5, 0.2), flat(0x2a2d33));
    board.position.set(x, STOREY + 0.55, z + out * 0.16);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.3), map ? glowsAtNight(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.6 }), 'emissiveIntensity', 0.25, 0.9) : flat(0x1d4ed8));
    face.position.set(x, STOREY + 0.55, z + out * 0.27);
    face.rotation.y = yaw;
    root.add(board, face);
  }
  // the ticket booth's roof and window band; its body is a prop
  const roof = new THREE.Mesh(new THREE.BoxGeometry(BOOTH.width + 0.5, 0.18, BOOTH.depth + 0.5), flat(0xf5b700));
  roof.position.set(BOOTH.x, BOOTH.height + 0.09, BOOTH.z);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(BOOTH.width + 0.04, 0.9, BOOTH.depth + 0.04), glowsAtNight(neonMaterial(0x9fc4cf, 0.2), 'emissiveIntensity', 0.15, 0.9));
  glass.position.set(BOOTH.x, 1.65, BOOTH.z);
  root.add(roof, glass);
}
