import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GALLERY_ELEVATOR, GALLERY_FIRST_ID, GALLERY_ID, GALLERY_SECOND_ID, GALLERY_VOLUMES, GALLERY_Y } from '../data/artGallery';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { Site } from '../data/sites';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createEmptyPlayerInput } from '../sim/botAI';
import { isNavigableWater } from '../sim/boatPhysics';
import { dressArtGallery, dressArtGalleryFirst, dressArtGallerySecond } from '../render/galleryInterior';
import { buildGalleryShell, buildGalleryWalls, gallerySightLines, loadGalleryModel, useGalleryModel } from '../render/galleryShell';
import { stepAgentOnFoot, tryToggleEnterExitVehicle } from '../sim/agentPhysics';
import { perches, buildSolidColliders, querySupportSurface, resolveHorizontalCollisions, type SolidBox } from '../sim/math';
import { resolveRampSides, resolveStairRails } from '../sim/rampSides';
import { SavedSession } from '../sim/savedSession';
import { stepVehiclePhysics } from '../sim/vehiclePhysics';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Tideline's Art Gallery (#858). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** x and z from the ground floor's middle, east and south positive */
type Path = [x: number, z: number][];

function visit(h: AgentHarness, extra: SolidBox[] = []) {
  const { city } = h.sim;
  const { x: cx, z: cz } = GALLERY_VOLUMES.ground;
  const site = city.sites.find(({ id }) => id === GALLERY_ID)!;
  const me = h.sim.getLocalAgent();
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const colliders = [...buildSolidColliders(city), ...extra];
  const place = (lx: number, lz: number, y = 0) => {
    me.pos = { x: cx + lx, y, z: cz + lz };
    me.vel = { x: 0, y: 0, z: 0 };
  };
  const settle = () => {
    me.vel = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 120; i++) stepAgentOnFoot(me, createEmptyPlayerInput(), city, colliders, 1 / 60);
  };
  const walk = (label: string, path: Path, tick?: () => void) => {
    for (const [lx, lz] of path) {
      const left = () => Math.hypot(cx + lx - me.pos.x, cz + lz - me.pos.z);
      let i = 0;
      for (; i < 1500 && left() > 0.3; i++) {
        me.yaw = Math.atan2(cx + lx - me.pos.x, cz + lz - me.pos.z);
        stepAgentOnFoot(me, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
        tick?.();
      }
      expect(i < 1500, `${label}: stalled at (${(me.pos.x - cx).toFixed(1)}, ${(me.pos.z - cz).toFixed(1)}, y ${me.pos.y.toFixed(2)}) heading for (${lx}, ${lz})`);
      me.vel = { x: 0, y: 0, z: 0 };
    }
    settle();
  };
  const level = (label: string, y: number) => expect(Math.abs(me.pos.y - y) < 0.15, `${label}: should stand at ${y} m, is at ${me.pos.y.toFixed(2)}`);
  const indoors = (label: string) => () => expect(me.insideBuildingId?.startsWith(GALLERY_ID),
    `${label}: counted as outside at (${(me.pos.x - cx).toFixed(1)}, ${(me.pos.z - cz).toFixed(1)}, y ${me.pos.y.toFixed(2)})`);
  const near = (n: Site['nodes'][string]) => Math.hypot(me.pos.x - n.x, me.pos.z - n.z) < 0.5 && Math.abs(me.pos.y - n.baseY) < 0.2;
  return { me, city, site, colliders, place, settle, walk, level, indoors, near, cx, cz };
}

/**
 * Everywhere on and round the gallery that can be reached on foot, on a 0.25 m grid, and the spots with no way back to the
 * street. Getting somewhere allows running jumps over rails and off edges; getting back counts only walking and dropping.
 */
function strandedSpots({ city: whole, colliders, cx, cz }: ReturnType<typeof visit>) {
  const CELL = 0.25, local = <T extends { x: number; z: number }>(list: T[]) => list.filter((o) => Math.abs(o.x - cx) < 70 && Math.abs(o.z - cz) < 70);
  const city = { ...whole, buildings: local(whole.buildings), decks: local(whole.decks), ramps: local(whole.ramps) };
  const buckets = new Map<string, SolidBox[]>(), tile = (v: number) => Math.floor(v / 4);
  for (const b of colliders) {
    if (b.maxX < cx - 32 || b.minX > cx + 32 || b.maxZ < cz - 20 || b.minZ > cz + 30) continue;
    for (let i = tile(b.minX - 1); i <= tile(b.maxX + 1); i++) for (let j = tile(b.minZ - 1); j <= tile(b.maxZ + 1); j++) buckets.set(`${i},${j}`, [...(buckets.get(`${i},${j}`) ?? []), b]);
  }
  const fits = (x: number, y: number, z: number) => !resolveHorizontalCollisions({ x, y, z }, 0.47, 1.75, buckets.get(`${tile(x)},${tile(z)}`) ?? []).hit;
  const pastRails = (x: number, y: number, z: number) => {
    const p = { x, y, z };
    resolveRampSides(p, 0.48, 1.75, city.ramps);
    resolveStairRails(p, 0.48, 1.75, city.ramps);
    return Math.hypot(p.x - x, p.z - z) < 0.06;
  };
  interface Spot { i: number; j: number; y: number; walks: string[]; hops: string[] }
  const spots = new Map<string, Spot>(), queue: Spot[] = [];
  const reach = (i: number, j: number, y: number) => {
    const key = `${i},${j},${y.toFixed(1)}`;
    if (!spots.has(key)) { const s = { i, j, y, walks: [], hops: [] }; spots.set(key, s); queue.push(s); }
    return key;
  };
  const street = reach(Math.round(-7 / CELL), Math.round(-14 / CELL), 0);
  while (queue.length) {
    const s = queue.pop()!;
    // straight off an edge, or jumping over whatever is lower than 1.2 m
    for (const lift of [0.3, 1.2]) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let d = 1; d <= 12; d++) {
      const i = s.i + di * d, j = s.j + dj * d;
      if (Math.abs(i * CELL) > 30 || j * CELL < -18 || j * CELL > 27) break;
      const x = cx + i * CELL, z = cz + j * CELL, under = querySupportSurface(city, x, z, s.y);
      if (under.y < -2) break; // the road tunnel has its own ways out
      if (d === 1 && lift < 1 && !under.isWater && fits(x, under.y, z) && fits(x, Math.max(s.y, under.y), z) && pastRails(x, under.y < s.y - 0.6 ? s.y : under.y, z)) s.walks.push(reach(i, j, under.y));
      if (!fits(x, s.y + lift, z) || (lift < 1 && !pastRails(x, s.y, z))) break;
      if (!under.isWater && fits(x, under.y, z) && pastRails(x, under.y, z)) s.hops.push(reach(i, j, under.y));
    }
  }
  const from = new Map<string, string[]>();
  for (const [key, s] of spots) for (const to of s.walks) from.set(to, [...(from.get(to) ?? []), key]);
  const home = new Set([street]), open = [street];
  while (open.length) for (const key of from.get(open.pop()!) ?? []) if (!home.has(key)) { home.add(key); open.push(key); }
  // a row one cell wide is a rail's edge, not somewhere to stand
  const lost = [...spots].filter(([key]) => !home.has(key)).map(([, s]) => s);
  const at = (s: Spot, di: number, dj: number) => lost.some((o) => o.i === s.i + di && o.j === s.j + dj && Math.abs(o.y - s.y) < 0.4);
  const stranded = lost.filter((s) => (at(s, 1, 0) || at(s, -1, 0)) && (at(s, 0, 1) || at(s, 0, -1)));
  return { reached: spots.size, stranded: stranded.map((s) => ({ x: s.i * CELL, z: s.j * CELL, y: s.y })) };
}

const { ground: G, first: F, second: S, roof: R } = GALLERY_Y;
/** From the hall up the grand stair, round the balcony and up the second stair */
const GRAND_STAIR: Path = [[2.2, 5.6], [-9.8, 5.6]];
const SECOND_STAIR: Path = [[-11.8, 8.7], [0.8, 8.7]];
/** The tower's stair: one storey, from its foot to the next floor */
const TOWER_STOREY: Path = [[-15.85, 3.6], [-15.85, -3.1], [-17.75, -3.1], [-17.75, 3.6]];
/** From the hall through the packing and loading rooms to the vault */
const HALL_TO_VAULT: Path = [[4, 3.2], [7.5, 3.2], [15, 3.4], [15.2, -4], [9.5, -4]];

export const galleryScenarios: { name: string; run: (h: AgentHarness) => void | Promise<void> }[] = [
  {
    name: 'gallery (#858): three floors stand on the lot and boats pass under the overhang',
    run: (h) => {
      const { city } = h.sim;
      for (const [id, y] of [[GALLERY_ID, GALLERY_Y.ground], [GALLERY_FIRST_ID, GALLERY_Y.first], [GALLERY_SECOND_ID, GALLERY_Y.second]] as const) {
        const b = city.buildings.find((o) => o.id === id);
        expect(b, `${id} should be in the city`);
        expect(b.baseY === y, `${id} should start at ${y} m, starts at ${b.baseY}`);
      }
      const colliders = buildSolidColliders(city);
      const ours = colliders.filter(({ id }) => id.startsWith('gal_') || id.includes('bldg_art_gallery'));
      expect(ours.length > 0, 'the gallery should be solid');
      for (const c of ours) {
        expect(c.maxZ <= 89.001, `${c.id} reaches z ${c.maxZ.toFixed(1)}, into the open channel`);
        expect(c.maxZ <= 82 || c.minZ >= 104 || c.minY >= 5, `${c.id} hangs at ${c.minY.toFixed(1)} m, in a boat's way`);
      }
      const boat = h.sim.vehicles.find((v) => VEHICLE_ARCHETYPES[v.archetype].water)!;
      // the open channel, and the water right under the overhang
      for (const z of [93, 85.5]) {
        boat.pos = { x: GALLERY_VOLUMES.ground.x + 64, y: city.waterY, z };
        boat.vel = { x: 0, y: 0, z: 0 };
        boat.yaw = -Math.PI / 2;
        boat.health = 100;
        for (let i = 0; i < 3600 && boat.pos.x > -330; i++) stepVehiclePhysics(boat, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
        const where = `(${boat.pos.x.toFixed(1)}, ${boat.pos.z.toFixed(1)})`;
        expect(boat.pos.x <= -330, `the boat at z ${z} stopped at ${where}`);
        expect(Math.abs(boat.pos.z - z) < 0.5 && isNavigableWater(city, boat.pos.x, boat.pos.z), `the boat at z ${z} was pushed off course to ${where}`);
        expect(boat.health === 100, `the boat at z ${z} was damaged: ${boat.health}`);
      }
    },
  },
  {
    name: 'gallery (#858): every room can be walked to, by the grand stair, the service stair and the elevator',
    run: (h) => {
      const v = visit(h);
      v.place(-7, -6);
      v.settle();
      // ground: shop, court, packing, loading, vault
      v.walk('ground floor', [[-7, -1], [2.2, 0], ...HALL_TO_VAULT], v.indoors('ground floor'));
      v.level('vault', G);
      v.place(2.2, 0);
      v.walk('grand stair', GRAND_STAIR, v.indoors('grand stair'));
      v.level('grand stair', F);
      v.walk('balcony to the white hall', [[-11.8, 0], [-11.8, -3.2], [4.8, -3.2], [4.8, 0], [10, 0], [22, 0], [15.5, 5], [15.5, 9.5]], v.indoors('white hall'));
      v.level('neon room', F);
      v.walk('restoration studio', [[7, 12.6], [1, 11.4], [-12, 11.4]], v.indoors('studio'));
      v.level('studio', F);
      v.walk('service door', [[-16.6, 7], [-16.6, 4.4], [-12, 4.4]], v.indoors('service door'));
      v.walk('second stair', SECOND_STAIR, v.indoors('second stair'));
      v.level('second stair', S);
      v.walk('great hall', [[3.75, 8.7], [3.75, 12], [3.75, 23]], v.indoors('great hall'));
      v.level('great hall', S);
      v.walk('the long way round', [[-12.6, 23], [-12.6, 8.5], [-11, 6.7], [-8, 6.7]], v.indoors('the long way'));
      v.walk('office and security room', [[5, 6.2], [5, -2.1], [0, -2.1], [0, -5], [0, -2.1], [-8.2, -1.8], [-11.5, -1.8], [-11.5, -4]], v.indoors('offices'));
      v.level('security room', S);

      // the red tower, from its street door to the terrace
      v.place(-24, 5.2);
      h.sim.career.utilityBelt.keycard = true;
      v.walk('tower door', [[-19, 5.2], [-15.85, 5]]);
      v.walk('service stair to the first floor', TOWER_STOREY, v.indoors('service stair'));
      v.level('service stair', F);
      v.walk('service stair to the terrace', TOWER_STOREY);
      v.level('terrace', S);
      expect(v.me.insideBuildingId === null, 'the terrace is outdoors');
      v.walk('terrace door', [[-16.4, 3.6], [-16.4, 4.6], [-12, 4.6]]);
      expect(v.me.insideBuildingId === GALLERY_SECOND_ID, 'the terrace door should lead into the security room');

      // the elevator stops at all three
      v.place(GALLERY_ELEVATOR.x - v.cx, GALLERY_ELEVATOR.z - v.cz);
      for (const [y, presses] of [[F, 1], [S, 2]] as const) {
        // the first press offers the lowest other floor, the next one the floor above it
        for (let i = 0; i < presses; i++) {
          h.wait(0.2);
          h.press('interact');
        }
        h.wait(4.5);
        v.level('elevator', y);
      }
      v.walk('out of the elevator', [[4.4, -2.5]], v.indoors('elevator'));
    },
  },
  {
    name: 'gallery (#858): front, quay, van-bay and roof ways in all reach the vault',
    run: (h) => {
      const v = visit(h);
      const vault = v.site.nodes.vault;
      const atVault = (label: string) => expect(v.near(vault), `${label} should end at the vault`);
      v.place(-7, -11);
      v.walk('front door', [[-7, -6], [-7, -1], [2.2, 0], ...HALL_TO_VAULT]);
      atVault('front door');
      v.place(-22.5, -4);
      v.walk('quay door', [[-22.5, 9], [3.6, 9], [3.6, 6], [4, 3.2], ...HALL_TO_VAULT]);
      atVault('quay door');
      v.place(24.5, -4);
      v.walk('van bay', [[15, -4], [9.5, -4]]);
      atVault('van bay');
      v.place(-24, 5.2);
      v.walk('up the tower', [[-19, 5.2], [-15.85, 5], ...TOWER_STOREY, ...TOWER_STOREY, [-17.9, 14], [-12, 14], [-11.5, 3.2], [4.6, 3.2]]);
      v.level('roof', R);
      expect(v.me.insideBuildingId === null, 'the roof is outdoors');
      v.walk('through the skylight', [[7, 3.2]]);
      v.level('skylight', S);
      expect(v.me.insideBuildingId === GALLERY_SECOND_ID, 'the skylight should drop onto the top balcony');
      v.walk('down from the balcony', [[6, 6.2], [1.5, 6.2], [1.5, 8.7], [-11.8, 8.7]]);
      v.level('first floor', F);
      v.walk('down to the hall', [[-11.8, 5.6], [2.2, 5.6], ...HALL_TO_VAULT]);
      atVault('skylight');
    },
  },
  {
    name: 'gallery (#858): every way in has a working door, and staff doors want a keycard from the public side only',
    run: (h) => {
      const v = visit(h), S2 = GALLERY_Y.second;
      const door = (lx: number, lz: number, y: number) => {
        const d = h.sim.doors.find(({ def }) => Math.hypot(def.x - v.cx - lx, def.z - v.cz - lz) < 0.6 && Math.abs(def.baseY - y) < 0.3);
        expect(d, `there should be a door at (${lx}, ${lz}, y ${y})`);
        return d;
      };
      /** Stands this far from the middle of a door, on either side, looking at it, for a while */
      const wait = (lx: number, lz: number, y: number, yaw: number, sec = 1.5) => { v.place(lx, lz, y); v.me.yaw = yaw; h.wait(sec); };
      const shut = (d: { open: number }) => d.open === 0, wide = (d: { open: number }) => d.open === 1;
      const [toE, toW] = [Math.PI / 2, -Math.PI / 2];
      // the public ways in: pushed open by walking into them, and shut again behind you
      for (const [lx, lz, y, yaw] of [[-7, -7.8, 0, 0], [3.6, 7.8, 0, 0], [13, 14.8, F, 0], [-13.8, 4.6, S2, toE], [9.8, 0, S2, toE], [0, -3.1, S2, 0], [13.15, 3.4, 0, toE]] as const) {
        const d = door(lx, lz, y), dx = Math.sin(yaw), dz = Math.cos(yaw);
        expect(d.def.kind === 'swing' && d.open === 0, `the door at (${lx}, ${lz}) should be a shut swing door, is ${d.def.kind} at ${d.open}`);
        v.place(lx - dx * 1.3, lz - dz * 1.3, y + 0.1);
        v.me.yaw = yaw;
        let most = 0;
        for (let i = 0; i < 50; i++) { h.hold({ throttle: 1 }, 0.05); most = Math.max(most, Math.abs(d.open)); }
        const past = (v.me.pos.x - v.cx - lx) * dx + (v.me.pos.z - v.cz - lz) * dz;
        expect(most > 0.5 && past > 0.5, `the door at (${lx}, ${lz}, y ${y}) opened ${most.toFixed(2)} and let you ${past.toFixed(1)} m past`);
      }
      const front = door(-7, -7.8, 0);
      expect(shut(front), 'the front door should have shut again');
      // staff doors, from the public side: shut without a keycard, open with one; and always open to whoever is leaving
      for (const [name, lx, lz, y, side] of [['tower street door', -20.8, 5.2, 0, -1], ['tower', -14.75, 5.7, 0, 1], ['staff wing', 6, 3.2, 0, -1], ['vault', 13.15, -4, 0, 1], ['studio', -14.75, 4.4, F, 1], ['security room', -9.35, -1.7, S2, 1]] as const) {
        const d = door(lx, lz, y), into = side > 0 ? toW : toE;
        const outside = () => wait(lx + side * 1.4, lz, y, into, 4);
        h.sim.career.utilityBelt.keycard = false;
        outside();
        expect(shut(d), `${name}: should stay shut without a keycard`);
        expect(/keycard/i.test(h.observe().prompt ?? ''), `${name}: should say what it needs, says "${h.observe().prompt}"`);
        wait(lx - side * 1.4, lz, y, -into, 3);
        expect(wide(d), `${name}: should let you out without one, is ${d.open}`);
        wait(lx + side * 6, lz, y, into, 6);
        expect(shut(d), `${name}: should shut behind you`);
        h.sim.career.utilityBelt.keycard = true;
        outside();
        expect(wide(d), `${name}: should open for a keycard, is ${d.open}`);
        wait(lx + side * 6, lz, y, into, 6);
      }
      // the van bay: a roll-up door with a button outside
      const bay = door(20.8, -4, 0);
      expect(bay.def.kind === 'rollup' && shut(bay), `the van bay should have a shut roll-up door, has ${bay.def.kind} at ${bay.open}`);
      wait(23.4, -4, 0, toW, 0.5);
      expect(shut(bay), 'and it waits for its button');
      h.press('interact');
      h.wait(2.5);
      expect(wide(bay), `the button should open it, is ${bay.open}`);
    },
  },
  {
    name: 'gallery (#858): a heavy bag gets from the vault to the van bay in the player\'s hands',
    run: (h) => {
      const v = visit(h);
      v.place(9.5, -4);
      const bag = h.cheatGiveItem('vault_duffel');
      expect(bag !== null, 'the bag should go into your hands');
      v.walk('carry-out', [[15, -4], [24.5, -4]]);
      const getaway = resolveCityPlacementVec3(v.city, 'gallery_getaway');
      expect(v.me.slots.includes(bag!) && Math.hypot(v.me.pos.x - getaway.x, v.me.pos.z - getaway.z) < 0.5, 'the bag should reach the van bay still in your hands');
    },
  },
  {
    name: 'gallery (#858): with all four shutters shut, every room still reaches a way out',
    run: (h) => {
      const nodes = h.sim.city.sites.find(({ id }) => id === GALLERY_ID)!.nodes;
      const shutters = [0, 1, 2, 3].map((i): SolidBox => {
        const n = nodes[`shutter_${i}`];
        expect(n, `shutter_${i} should be placed`);
        const across = Math.abs(Math.cos(n.yaw)) > 0.5; // it faces north or south, so it spans x
        const [hx, hz] = across ? [2.2, 0.15] : [0.15, 2.2];
        return { id: n.toString(), minX: n.x - hx, maxX: n.x + hx, minZ: n.z - hz, maxZ: n.z + hz, minY: n.baseY, maxY: n.baseY + 3 };
      });
      const v = visit(h, shutters);
      for (const [i, s] of shutters.entries()) {
        const at = { x: (s.minX + s.maxX) / 2, y: s.minY, z: (s.minZ + s.maxZ) / 2 };
        expect(!resolveHorizontalCollisions({ ...at }, 0.35, 1.8, buildSolidColliders(v.city)).hit, `shutter_${i} should stand in an open doorway`);
      }
      const out: Path = [[-7, 0], [-7, -11]];
      v.place(9.5, -4);
      v.walk('from the vault', [[15.2, -4], [15, 3.4], [7.5, 3.2], [4, 3.2], [2.2, 0], ...out]);
      const downstairs: Path = [[-11.8, 5.6], [2.2, 5.6], [2.2, 0], ...out];
      v.place(22, 0, F);
      v.walk('from the white hall', [[15.5, 5], [15.5, 9.5], [7, 12.6], [1, 11.4], [-12, 11.4], [-16.6, 7], [-16.6, 4.4], [-12, 4.4], ...downstairs]);
      v.place(3.75, 23, S);
      v.walk('from the great hall', [[-12.6, 23], [-12.6, 8.5], [-11, 6.7], [-8, 6.7], [1.5, 6.4], [1.5, 8.7], [-11.8, 8.7], ...downstairs]);
      expect(v.me.insideBuildingId === null, 'and out into the street');
    },
  },
  {
    name: 'gallery (#858): a boat can stop at the quay and its driver can step ashore',
    run: (h) => {
      const v = visit(h);
      const berth = v.site.nodes.quay_mooring;
      const boat = h.sim.vehicles.find((o) => VEHICLE_ARCHETYPES[o.archetype].water)!;
      boat.pos = { x: berth.x + 44, y: v.city.waterY, z: berth.z };
      boat.vel = { x: 0, y: 0, z: 0 };
      boat.yaw = -Math.PI / 2;
      boat.driverId = v.me.id;
      v.me.vehicleId = boat.id;
      for (let i = 0; i < 3000 && boat.pos.x > berth.x; i++) {
        stepVehiclePhysics(boat, { ...createEmptyPlayerInput(), throttle: boat.pos.x - berth.x < 12 ? 0.3 : 1 }, v.city, v.colliders, 1 / 60);
      }
      expect(Math.hypot(boat.pos.x - berth.x, boat.pos.z - berth.z) < 1, `the boat should reach the mooring, is at (${boat.pos.x.toFixed(1)}, ${boat.pos.z.toFixed(1)})`);
      boat.vel = { x: 0, y: 0, z: 0 };
      const off = tryToggleEnterExitVehicle(v.me, h.sim.vehicles, [], v.city, v.colliders);
      expect(off.action === 'exited', `should step ashore: ${off.action}`);
      v.walk('up off the pontoon', [[20, 16], [20, 11], [3.6, 9.5], [3.6, 6]]);
      expect(v.me.insideBuildingId === GALLERY_ID, 'the quay door should be a walk away');
      v.walk('back to the boat', [[3.6, 9.5], [20, 11], [20, 16.5]]);
      expect(tryToggleEnterExitVehicle(v.me, h.sim.vehicles, [], v.city, v.colliders).action === 'entered', 'and back aboard');
    },
  },
  {
    name: 'gallery (#858): falling off the overhang ends in the water or on the quay',
    run: (h) => {
      const v = visit(h);
      const first = GALLERY_VOLUMES.first, second = GALLERY_VOLUMES.second;
      // jump off every side of the terrace, the canal balcony and the roof
      const edges: [string, number, number, number][] = [];
      for (let x = first.x - 21; x <= first.x + 21; x += 3) edges.push(['terrace', x, first.z + first.d / 2 - 0.6, S], ['terrace', x, first.z - first.d / 2 + 0.6, S]);
      for (let x = second.x - 11; x <= second.x + 11; x += 2) edges.push(['roof', x, second.z + second.d / 2 - 0.8, R], ['roof', x, second.z - second.d / 2 + 0.8, R]);
      for (let z = second.z - 16; z <= second.z + 16; z += 2) edges.push(['roof', second.x + second.w / 2 - 0.8, z, R], ['roof', second.x - second.w / 2 + 0.8, z, R]);
      edges.push(['canal balcony', v.cx + 13, v.cz + 17, F]);
      for (const [where, x, z, y] of edges) {
        if (resolveHorizontalCollisions({ x, y, z }, 0.35, 1.8, v.colliders).hit) continue;
        for (let k = 0; k < 8; k++) {
          v.me.pos = { x, y, z };
          v.me.vel = { x: 0, y: 0, z: 0 };
          v.me.yaw = (k * Math.PI) / 4;
          for (let i = 0; i < 300; i++) stepAgentOnFoot(v.me, { ...createEmptyPlayerInput(), throttle: 1, sprint: true, jump: i % 40 === 0 }, v.city, v.colliders, 1 / 60);
          v.settle();
          const p = v.me.pos;
          const spot = `${where} (${x.toFixed(0)}, ${z.toFixed(0)}) heading ${k}: at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}, y ${p.y.toFixed(2)})`;
          expect(!resolveHorizontalCollisions({ ...p }, 0.33, 1.8, v.colliders).hit, `${spot}, inside a wall`);
          // on a floor, or on the furniture (#942)
          const floor = querySupportSurface(v.city, p.x, p.z, p.y).y;
          expect([floor, ...perches(v.colliders, p, 0.48, p.y, floor).map((b) => b.standY ?? b.maxY)].some((y) => Math.abs(y - p.y) < 0.1), `${spot}, not standing on anything`);
          // and not stuck there
          let best = 0;
          for (let t = 0; t < 8 && best < 1; t++) {
            v.me.pos = { ...p };
            v.me.vel = { x: 0, y: 0, z: 0 };
            v.me.yaw = (t * Math.PI) / 4;
            for (let i = 0; i < 60; i++) stepAgentOnFoot(v.me, { ...createEmptyPlayerInput(), throttle: 1 }, v.city, v.colliders, 1 / 60);
            best = Math.max(best, Math.hypot(v.me.pos.x - p.x, v.me.pos.z - p.z));
          }
          expect(best >= 1, `${spot}, boxed in`);
        }
      }
    },
  },
  {
    name: 'gallery (#858): wherever you can walk, jump or fall to, you can get back to the street',
    run: (h) => {
      const { reached, stranded } = strandedSpots(visit(h));
      expect(reached > 40_000, `only ${reached} spots reached`);
      const levels = [...new Set(stranded.map((s) => s.y.toFixed(1)))].map((y) => {
        const at = stranded.filter((s) => s.y.toFixed(1) === y), xs = at.map((s) => s.x), zs = at.map((s) => s.z);
        return `${at.length} at y ${y}, x ${Math.min(...xs)} to ${Math.max(...xs)}, z ${Math.min(...zs)} to ${Math.max(...zs)}`;
      });
      expect(!stranded.length, `no way out from ${levels.join('; ')}`);
    },
  },
  {
    name: 'gallery (#858): a doorway in the shell is no wider to walk through than it looks',
    run: (h) => {
      const v = visit(h);
      for (const x of [11.2 + 0.2, 14.8 - 0.2]) for (const z of [15.6, 16.4]) {
        const side = x < 13 ? -1 : 1;
        v.place(13, z, F);
        v.me.yaw = (side * Math.PI) / 2;
        for (let i = 0; i < 180; i++) stepAgentOnFoot(v.me, { ...createEmptyPlayerInput(), throttle: 1 }, v.city, v.colliders, 1 / 60);
        expect(Math.abs(v.me.pos.x - v.cx - 13) < 1.8, `through the canal balcony's door frame, at x ${(v.me.pos.x - v.cx).toFixed(2)}`);
      }
    },
  },
  {
    name: 'gallery (#858): a model that never arrives does not hold the game up',
    run: async () => {
      let open = false;
      await Promise.race([loadGalleryModel(() => new Promise<never>(() => {}), 30).then(() => { open = true; }), new Promise((r) => setTimeout(r, 2000))]);
      expect(open, 'the game should start without it');
    },
  },
  {
    name: 'gallery (#858): the curved shell covers the straight rooms, leaves the doors open and keeps out of the rooms',
    run: async () => {
      const data = readFileSync(new URL('../../assets/models/gallery.glb', import.meta.url));
      const { scene } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, '');
      useGalleryModel(scene);
      const shell = new THREE.Group();
      shell.add(...buildGalleryShell());
      for (const m of shell.children) ((m as THREE.Mesh).material as THREE.Material).side = THREE.DoubleSide;
      shell.updateMatrixWorld(true);
      const triangles = shell.children.reduce((n, m) => { const g = (m as THREE.Mesh).geometry; return n + (g.index ?? g.getAttribute('position')).count / 3; }, 0);
      expect(triangles < 90_000, `the shell has ${triangles} triangles`);
      const { x: cx, z: cz } = GALLERY_VOLUMES.ground, ray = new THREE.Raycaster();
      const hits = (from: THREE.Vector3, to: THREE.Vector3) => { ray.set(from, to.clone().sub(from).normalize()); ray.far = from.distanceTo(to); return ray.intersectObject(shell, true); };
      const doors = { ground: [[-7, -8], [21, -4], [3.6, 8], [-21, 5.2]], first: [[13, 15]], second: [[-14, 4.6], [10, 0]] } as const;
      const faults: string[] = [];
      for (const [key, y0] of [['ground', G], ['first', F], ['second', S]] as const) {
        const { x, z, w, d } = GALLERY_VOLUMES[key];
        for (const [nx, nz, half, reach] of [[0, -1, w / 2, d / 2], [0, 1, w / 2, d / 2], [1, 0, d / 2, w / 2], [-1, 0, d / 2, w / 2]]) for (let u = -half + 0.4; u < half; u += 1.1) {
          const lx = x - cx + nx * reach + (nx ? 0 : u), lz = z - cz + nz * reach + (nx ? u : 0);
          const away = Math.min(...doors[key].map(([a, b]) => Math.hypot(a - lx, b - lz)));
          for (let y = y0 + 0.4; y < y0 + 5; y += 0.9) {
            // from the wall straight out: something of the shell must be in the way, except through a door
            const wall = new THREE.Vector3(lx, y, lz), hit = hits(wall, wall.clone().add(new THREE.Vector3(nx * 9, 0, nz * 9)))[0];
            const spot = `${key} at (${lx.toFixed(1)}, ${y.toFixed(1)}, ${lz.toFixed(1)})`;
            const inner = key === 'second' && nx < 0 && lz < 4; // the drum's stair is on the other side of this wall
            if (!hit && away > 2.6 && !inner) faults.push(`bare wall, ${spot}`);
            if (hit && hit.distance < 3 && away < (key === 'second' && nx < 0 ? 0.8 : 1.5) && y < y0 + 2.4) faults.push(`${hit.object.name} across a door, ${spot}`);
          }
        }
        // nothing of the shell inside a room: look down from the ceiling
        for (let lx = x - cx - w / 2 + 0.6; lx < x - cx + w / 2 - 0.5; lx += 1.3) for (let lz = z - cz - d / 2 + 0.6; lz < z - cz + d / 2 - 0.5; lz += 1.3) {
          const hit = hits(new THREE.Vector3(lx, y0 + (key === 'first' ? 5.08 : 5.1), lz), new THREE.Vector3(lx, y0 + 0.05, lz))[0];
          if (hit) faults.push(`${hit.object.name} inside ${key} at (${lx.toFixed(1)}, ${hit.point.y.toFixed(1)}, ${lz.toFixed(1)})`);
        }
      }
      // the drum's stair, the way out of it and the last flight are clear
      for (const [a, b] of [[[-15.85, S + 1.5, -3], [-15.85, S + 1.5, 2.5]], [[-17.75, S + 1.5, -3], [-17.75, S + 1.5, 6]], [[-17.9, R + 1, 14], [-12, R + 1, 14]]]) {
        const hit = hits(new THREE.Vector3(...(a as [number, number, number])), new THREE.Vector3(...(b as [number, number, number])))[0];
        if (hit) faults.push(`${hit.object.name} across the tower stair at ${hit.point.toArray().map((n) => n.toFixed(1))}`);
      }
      expect(!faults.length, `${faults.length} faults: ${faults.slice(0, 14).join('; ')}`);
    },
  },
  {
    name: 'gallery (#944): upstairs windows look out through clear glass, and only the great hall looks down at the canal',
    run: async () => {
      const data = readFileSync(new URL('../../assets/models/gallery.glb', import.meta.url));
      const { scene } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, '');
      useGalleryModel(scene);
      const g = GALLERY_VOLUMES.ground, stone = new THREE.Group(), glass = new THREE.Group();
      for (const m of buildGalleryShell()) {
        if (m.name !== 'glass_') { stone.add(m); continue; }
        (m.material as THREE.Material).side = THREE.DoubleSide; // the game draws no glass from inside
        glass.add(m);
      }
      const ray = new THREE.Raycaster();
      let windows = 0, down = 0;
      for (const { corners, out } of gallerySightLines().openings) {
        const [low, high] = [corners[0].y + 0.3, corners[2].y - 0.3], floor = low > GALLERY_Y.second ? GALLERY_Y.second : GALLERY_Y.first;
        if (out.y || low < GALLERY_Y.first + 0.5 || low - floor < 0.5) continue; // the hatch, the ground floor and the doors
        windows++;
        if (floor === GALLERY_Y.second && out.z > 0.9) { // from across the canal, nothing but glass stands before the hall's windows
          const middle = corners[0].clone().lerp(corners[2], 0.5).sub(new THREE.Vector3(g.x, 0, g.z));
          ray.set(middle.clone().addScaledVector(out, 20), out.clone().negate());
          ray.far = 19.5;
          const wall = ray.intersectObject(stone, true)[0];
          expect(!wall && ray.intersectObject(glass, true).length > 0, `the hall's big window is blocked by ${wall?.object.name ?? 'having no glass'}`);
          ray.far = Infinity;
        }
        for (let i = 0; i <= 6; i++) for (const y of [low, (low + high) / 2, high]) {
          const at = corners[0].clone().lerp(corners[1], 0.05 + (i / 6) * 0.9).setY(y);
          for (const back of [0.5, 2]) for (const along of [-2, 2]) {
            const eye = at.clone().addScaledVector(out, -back).setY(floor + 1.65);
            eye.addScaledVector(corners[1].clone().sub(corners[0]).normalize(), along);
            ray.set(eye.sub(new THREE.Vector3(g.x, 0, g.z)), at.clone().sub(new THREE.Vector3(g.x, 0, g.z)).sub(eye).normalize());
            const hit = ray.intersectObject(stone, true)[0], pane = ray.intersectObject(glass, true)[0];
            const closed = pane && (!hit || pane.distance < hit.distance) || hit && hit.point.y > floor && hit.point.y < floor + 5;
            // the great hall's front hangs over the canal, with nothing under its big window
            const pocket = floor === GALLERY_Y.second && out.z > 0.9 && y === low && (!hit || hit.point.y < floor && hit.object.name === 'lime');
            if (pocket && !closed) { down++; continue; }
            expect(closed, `out of the window at ${at.toArray().map((v) => v.toFixed(1))} from ${back} m back you see ${hit ? `${hit.object.name} at ${hit.point.y.toFixed(1)} m` : 'straight out'}`);
          }
        }
      }
      expect(windows === 8, `${windows} windows upstairs`);
      expect(down > 20, `only ${down} looks down from the great hall reach the canal`);
    },
  },
  {
    name: 'gallery (#858): ten pictures hang on solid wall, clear of the windows, with room to stand in front',
    run: (h) => {
      const { city } = h.sim;
      const root = new THREE.Group();
      for (const [key, dress] of [['ground', dressArtGallery], ['first', dressArtGalleryFirst], ['second', dressArtGallerySecond]] as const) {
        const v = GALLERY_VOLUMES[key], floor = new THREE.Group();
        floor.position.set(v.x, GALLERY_Y[key], v.z);
        dress(floor);
        root.add(floor);
      }
      // what can hold a picture: the rooms' walls and the free-standing ones
      const walls = new THREE.Group(), own = buildGalleryWalls();
      own.position.set(GALLERY_VOLUMES.ground.x, 0, GALLERY_VOLUMES.ground.z);
      walls.add(own);
      for (const p of city.props.filter(({ id, kind }) => id.startsWith('gal_') && kind === 'partition')) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(p.width, p.height, p.depth), new THREE.MeshBasicMaterial());
        box.position.set(p.x, p.baseY + p.height / 2, p.z);
        walls.add(box);
      }
      root.updateMatrixWorld(true);
      walls.updateMatrixWorld(true);
      const ray = new THREE.Raycaster(), site = city.sites.find(({ id }) => id === GALLERY_ID)!;
      for (let i = 0; i < 10; i++) {
        const mesh = root.getObjectByName(`gallery_painting_${i}`) as THREE.Mesh | undefined, node = site.nodes[`painting_${i}`];
        expect(mesh, `picture ${i} is missing`);
        const { width, height } = (mesh.geometry as THREE.PlaneGeometry).parameters;
        const out = new THREE.Vector3(Math.sin(node.yaw), 0, Math.cos(node.yaw)), along = new THREE.Vector3(out.z, 0, -out.x);
        const middle = mesh.getWorldPosition(new THREE.Vector3());
        expect(Math.hypot(middle.x - node.x, middle.z - node.z) < 0.3 && middle.y > node.baseY + 1.2, `picture ${i} is not at its node`);
        for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) {
          const spot = middle.clone().addScaledVector(along, a * width).add(new THREE.Vector3(0, b * height, 0));
          ray.set(spot, out.clone().negate()); ray.far = 0.35;
          expect(ray.intersectObject(walls, true).length, `picture ${i} has no wall behind it at ${a}, ${b}`);
          ray.set(spot, out); ray.far = 1.8;
          expect(!ray.intersectObject(walls, true).length, `picture ${i} has a wall in front of it at ${a}, ${b}`);
        }
      }
    },
  },
  {
    name: 'gallery (#858): a save made inside the old gallery loads onto a floor',
    run: () => withSavedCareer(() => {
      // the old vault, stair, security office, curator's office, balcony, roof and fire escape
      const spots: [number, number, number][] = [[-261, 0, 68.5], [-277, 2, 70.4], [-255, 4, 58], [-257, 4, 66.5], [-274, 4, 57.2], [-259, 8, 61.4], [-281, 8, 58], [-290.7, 4, 72]];
      for (const [x, y, z] of spots) {
        let clock = Date.UTC(1986, 5, 1);
        const before = new AgentHarness({ seed: 7 });
        const session = new SavedSession(before.sim, () => clock);
        session.start();
        if (before.sim.getLocalVehicle()) before.press('enter_exit');
        before.sim.getLocalAgent().pos = { x, y, z };
        session.leave();
        before.dispose();
        clock += 3000;
        const after = new AgentHarness({ seed: 7 });
        expect(new SavedSession(after.sim, () => clock).start(), 'the session should resume');
        after.wait(1.5);
        const p = after.sim.getLocalAgent().pos;
        const at = `saved at (${x}, ${y}, ${z}), loaded at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
        const { city } = after.sim;
        const under = querySupportSurface(city, p.x, p.z, p.y);
        expect(!under.isWater && Math.abs(under.y - p.y) < 0.1, `${at}: not on a floor`);
        expect(!resolveHorizontalCollisions({ ...p }, 0.33, 1.8, buildSolidColliders(city)).hit, `${at}: in a wall`);
        after.dispose();
      }
    }),
  },
];
