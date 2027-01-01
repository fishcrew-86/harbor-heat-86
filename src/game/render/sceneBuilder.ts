import { gantryLines } from '../data/gantrySigns';
import { drawGantryBoard } from './gantryBoard';
import { getContainingInteriorBuilding, rampProfile } from '../sim/math';
import { frontWindowHoles, wallWithOpenings } from './shopInteriorKit';
import { SHOP_INTERIORS } from './shopInteriors';
import { isDressedShopProp } from '../data/exchangeShops';
import { dressHarborBank } from './bankInterior';
import { dressJewelryExchange } from './jewelryInterior';
import { dressArtGallery, dressArtGalleryFirst, dressArtGallerySecond } from './galleryInterior';
import { dressGalleryShell, hasGalleryModel } from './galleryShell';
import { dressCasino } from './casinoInterior';
import { dressArmoredDepot } from './depotInterior';
import { dressEvidenceLockup } from './lockupInterior';
import { dressHideoutInterior } from './hideoutInterior';
import { dressPoliceStation } from './policeStationInterior';
import { dressCityHall } from './cityHallInterior';
import { dressPrison } from './prisonInterior';
import { dressLaundromat, LAUNDROMAT_WINDOWS } from './laundromatInterior';
import { dressFenceShop } from './fenceInterior';
import { dressSynchemLab } from './synchemLabInterior';
import { dressCreditTower, dressCreditTowerTop } from './creditTowerInterior';
import { towerOf } from '../data/towers';
import { ceilingOf, walkInOf } from '../data/walkIns';
import { dressUpperFloor, dressWalkIn } from './walkInInterior';
import { upperFloorOf } from '../data/upperFloors';
import { dressTower, dressTowerTop } from './towerInterior';
import { holdStill } from './nearDetail';
import { dressHideoutAreas, isDressedHideoutProp, type HideoutDressing } from './hideoutAreaDressing';
import { dressApexPawn } from './apexPawnArt';
import { dressLoanShark } from './loanSharkOffice';
import { dressHangars, isDressedHangarProp } from './hangarDressing';
import { buildBakuWayfindingProps, isReplacedByBakuWayfinding, isReplacedWayfindingProp } from './wayfindingProps';
import { dressExteriors, exitBridgeParts, gantryParts, hasExteriorArt, serviceBridgeParts, type BuiltBuilding } from './exteriorArt';
import { buildStorefrontSignage, buildExitBridgeGantry } from './signCharacter';
import { onSidewalk, rectOf, SIDEWALK_TOP, streetLayout, pedestrianCrossings } from '../data/streetLayout';
import { propPose, type PropFallState } from './propMeshes';
import { shopWindows } from '../sim/shopGlass';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { keepCockpitsDry } from './boatMesh';
import { goldenWater } from './goldenHour';
import { tunnelFootprints } from '../sim/belowGround';
import { addTunnelArt, drawsTunnel } from './tunnelArt';
import { dressCrackerDen } from './crackerDen';
import { buildTunnels, holesInPaint, openingEdges, roundOpenings } from './tunnelMeshes';
import { createAgentRig } from './entityMeshes';
import { sampleHeightfield, type Heightfield } from '../data/terrain';
import { buildStreetDressing } from './streetDressing';
import { lampPart, StreetArt } from './streetArt';
import { createMakeshiftRampMesh } from './makeshiftRamps';
import { addParkingGarageArt, litInGarage } from './parkingGarageArt';
import { addConstructionSiteArt, drawsWorks } from './constructionSiteArt';
import { addWreckerYardArt, drawsWreckerYard } from './wreckerYardArt';
import { buildGarbageBinGroups } from './garbageBins';
import { buildAsciiBillboards } from './asciiBillboard';
import { clearOfNeighbours } from './facadeSigns';
import { warmAfterDark } from './interiorKit';
import { extractInteriorDetails, inHiddenInterior, shadedIndoors, updateInteriorVisibility, type InteriorCullVolume } from './interiorCuller';
import { STAIR_RAIL_HEIGHT, STAIR_RAIL_INSET } from '../sim/rampSides';
import { applyWorldTopUVs, getAsphaltMaps, getPavingMap, getSoilMap, getWaterMaps, GROUND_UV } from './surfaceTextures';
import { bakeLinearAO, bakeVerticalAO } from './vertexAO';
import { PALETTE, applyWindowUVs, atmoTime, createDistantSkyline, createNeonSign, createStreetLighting, getSharedWindowMaterial, glowsAtNight, neonMaterial, eraGrade, radialTexture } from './atmosphere';
import { THICK, WALL } from '../data/parkingGarage';
import { HALL_COLUMN_ID } from '../data/cityHall';
import { resolveCityPlacementVec3 } from '../data/sites';
import { ROOM_SOLID_ID } from '../data/roomSolids';
import type { BridgeDef, BuildingDef, CityConfig, DoorSide, RampDef, RoadDef, StreetGantryDef } from '../data/types';

export interface BridgeVisualHandle {
  watchMat: THREE.MeshStandardMaterial;
  statusBarMat: THREE.MeshStandardMaterial;
  barricadeGroup: THREE.Group;
}

export interface BuiltCityScene {
  root: THREE.Group;
  secretBeacons: THREE.Mesh[];
  /** Hides the freight/shop ground rings at the pinned destination, under the player and under parked vehicles. */
  updateNodeRings: (
    wp: { x: number; z: number } | null,
    from: { x: number; z: number },
    vehicles?: readonly { pos: { x: number; z: number } }[]
  ) => void;
  bridgeHandles: Map<string, BridgeVisualHandle>;
  /** the raised hideout compounds' ramp booms (#229), and their swing toward open while a vehicle is at the ramp */
  hideoutBooms: HideoutDressing['booms'];
  /** Drawn from their own corners, so never batched; `cullTunnels` hides what earth is in front of */
  tunnels?: THREE.Group;
  updateHideoutBooms: HideoutDressing['updateBooms'];
  billboardGroup: THREE.Group;
  billboardScreens: THREE.Mesh[];
  dynamicRoots: THREE.Object3D[];
  /** Shown and hidden, or moved, as the game runs */
  comeAndGo: THREE.Object3D[];
  updateBillboards: (elapsedSec: number, camera: THREE.Camera) => void;
  /** Draw knocked-over street props lying where they fell (and standing again once they respawn) */
  updateProps: (bodies: readonly PropFallState[]) => void;
  /** Hide street litter patches that have been scooped into a garbage bag */
  updateLitter: (collectedIds: readonly string[]) => void;
  /** Toggle full-bag tops on city garbage containers emptied by the Garbage Truck (#725) */
  updateGarbageBins: (collectedBinIds: readonly string[], activeBinId?: string) => void;
  /** Cullable interior detail groups kept separate from outer static batching */
  interiorGroups: THREE.Group[];
  /** Toggle interior detail groups based on distance from the camera to each building AABB */
  updateInteriors: (cameraPos: THREE.Vector3, maxDistance: number) => void;
  /** Whether somebody at `pos` is in a room hidden by `updateInteriors` */
  inHiddenInterior: (pos: { x: number; y: number; z: number }) => boolean;
  /** Whether somebody at `pos` is indoors and seen from too far outside for their shadow to show */
  shadedIndoors: (pos: { x: number; y: number; z: number }, cameraPos: THREE.Vector3) => boolean;
}

function flatMat(color: number, roughness = 0.82, metalness = 0.08): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: eraGrade(color),
    roughness,
    metalness,
    flatShading: true,
  });
}

/** A `flatMat` with a ground texture over its colour; the mesh needs `applyWorldTopUVs(..., GROUND_UV)` */
function groundMatOf(color: number, map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const m = flatMat(color, 0.94, 0.02);
  m.map = map;
  return m;
}

/**
 * Marks a material as a thin overlay lying on another opaque surface (a lane dash on the road, the parking
 * pad on a drivable roof). These sit only 1-4 cm above what they cover, which depth precision cannot
 * separate at a distance, so they flickered or lost to the surface below depending on draw order. Polygon
 * offset pulls them toward the camera in depth only (no visible shift). Keep it to small overlays: on a large
 * surface the offset grows at grazing angles and hides decals above it (the street-lamp light pools).
 */
function overlay<T extends THREE.Material>(mat: T, layer: number): T {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -layer;
  mat.polygonOffsetUnits = -layer * 2;
  return mat;
}

function createSignTexture(title: string, subtitle?: string, bgHex = '#1e3a5f', titleSize = 32): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = `bold ${titleSize}px monospace`;
  ctx.fillText(title, 256, subtitle ? 58 : 64 + titleSize * 0.36, 472);

  if (subtitle) {
    ctx.fillStyle = '#fcd34d';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(subtitle, 256, 96, 472);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createServiceStairMesh(ramp: RampDef): THREE.Group {
  const group = new THREE.Group();
  const height = ramp.topY - ramp.baseY;
  const count = Math.ceil(height / 0.24);
  const run = ramp.length / count;
  const rise = height / count;
  const steps = flatMat(ramp.color, 0.81, 0.18);
  const handrail = flatMat(0x424f49, 0.58, 0.48);
  const edges = flatMat(ramp.stripeColor, 0.65, 0.12);
  for (let i = 0; i < count; i++) {
    const z = -ramp.length / 2 + (i + 0.5) * run;
    const y = (i + 0.5) * rise;
    const step = new THREE.Mesh(new THREE.BoxGeometry(ramp.width, rise + 0.13, run), steps);
    step.position.set(0, y - (rise + 0.13) / 2, z);
    step.receiveShadow = true;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(ramp.width, 0.032, 0.07), edges);
    edge.position.set(0, y + 0.012, z - run * 0.44);
    group.add(step, edge);
    if (i % 4 === 0) for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.12), handrail);
      post.position.set(side * (ramp.width / 2 - STAIR_RAIL_INSET), y + 0.47, z);
      group.add(post);
    }
  }
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, Math.hypot(ramp.length, height)), handrail);
    rail.position.set(side * (ramp.width / 2 - STAIR_RAIL_INSET), STAIR_RAIL_HEIGHT + height / 2, 0);
    rail.rotation.x = -Math.atan2(height, ramp.length);
    group.add(rail);
  }
  group.position.set(ramp.x, ramp.baseY, ramp.z);
  group.rotation.y = Math.atan2(ramp.dirX, ramp.dirZ);
  return group;
}

/** As thick as the garage floors it joins */
const RAMP_SLAB = THICK;

/** A strip down both sides of a ramp, climbing with it: `inset` from the edge, from `low` to `high` above the slope */
function slopingStrips(ramp: RampDef, steps: number, inset: number, wide: number, low: number, high: number): THREE.BufferGeometry {
  const at: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => at.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? -ramp.width / 2 + inset : ramp.width / 2 - inset - wide, x1 = x0 + wide;
    const point = (i: number) => [ramp.length * (i / steps - 0.5), rampProfile(ramp, i / steps).rise + low] as const;
    for (let i = 0; i < steps; i++) {
      const [z0, y0] = point(i), [z1, y1] = point(i + 1), h = high - low;
      quad([x0, y0, z0], [x0, y1, z1], [x0, y1 + h, z1], [x0, y0 + h, z0]);
      quad([x1, y0, z0], [x1, y0 + h, z0], [x1, y1 + h, z1], [x1, y1, z1]);
      quad([x0, y0 + h, z0], [x0, y1 + h, z1], [x1, y1 + h, z1], [x1, y0 + h, z0]);
      if (i === 0) quad([x0, y0, z0], [x0, y0 + h, z0], [x1, y0 + h, z0], [x1, y0, z0]);
      if (i === steps - 1) quad([x0, y1, z1], [x1, y1, z1], [x1, y1 + h, z1], [x0, y1 + h, z1]);
    }
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function createSolidRampMesh(ramp: RampDef): THREE.Group {
  const group = new THREE.Group();
  const h = ramp.topY - ramp.baseY;
  const hw = ramp.width * 0.5;
  const hl = ramp.length * 0.5;

  const kicker = ramp.category === 'stunt' || ramp.category === 'canal_stunt';
  const steps = kicker || ramp.ease ? 16 : 1;
  /** The body's underside: the ground, or a slab's thickness under the slope where a lane passes beneath */
  const under = (y: number) => (ramp.solidBase || !ramp.walled ? 0 : y - RAMP_SLAB);
  const at = (i: number) => ({ z: -hl + ramp.length * i / steps, y: rampProfile(ramp, i / steps).rise });

  const positions: number[] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < steps; i++) {
    const p = at(i), q = at(i + 1);
    pushQuad([-hw, p.y, p.z], [-hw, q.y, q.z], [hw, q.y, q.z], [hw, p.y, p.z]); // the slope
    const [pu, qu] = [under(p.y), under(q.y)];
    pushQuad([-hw, pu, p.z], [-hw, qu, q.z], [-hw, q.y, q.z], [-hw, p.y, p.z]); // both sides
    pushQuad([hw, pu, p.z], [hw, p.y, p.z], [hw, q.y, q.z], [hw, qu, q.z]);
    pushQuad([-hw, pu, p.z], [hw, pu, p.z], [hw, qu, q.z], [-hw, qu, q.z]); // underneath
  }
  pushQuad([-hw, under(h), hl], [hw, under(h), hl], [hw, h, hl], [-hw, h, hl]); // the tall end

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();

  const wedge = new THREE.Mesh(geo, litInGarage(ramp.id, flatMat(ramp.color, 0.85, 0.1)));
  wedge.castShadow = true;
  wedge.receiveShadow = true;
  group.add(wedge);

  if (ramp.walled) {
    const wall = new THREE.Mesh(slopingStrips(ramp, steps, 0, WALL.thick, -0.02, WALL.height), litInGarage(ramp.id, flatMat(0x96948e, 0.86, 0.06)));
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }

  const curbMat = litInGarage(ramp.id, flatMat(ramp.stripeColor, 0.55, 0.15));
  /** Lays a strip along the slope around `t`, lifted a little off it */
  const lay = (width: number, thick: number, length: number, x: number, t: number, lift: number) => {
    const { rise, slope } = rampProfile(ramp, t);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(width, thick, length), curbMat);
    strip.position.set(x, rise + lift, -hl + ramp.length * t);
    strip.rotation.x = -Math.atan(slope);
    group.add(strip);
  };
  // the kerbs are one piece from foot to top, so no joint shows where the slope changes
  const inset = ramp.walled ? WALL.thick - 0.04 : 0.02;
  group.add(new THREE.Mesh(slopingStrips(ramp, steps, inset, 0.28, 0.01, 0.09), curbMat));
  const barCount = kicker ? 4 : 3;
  const barW = ramp.width * (kicker ? 0.62 : 0.38);
  for (let i = 0; i < barCount; i++) lay(barW, 0.025, 0.55, 0, 0.18 + (i / (barCount - 1)) * 0.72, 0.035);

  group.position.set(ramp.x, ramp.baseY, ramp.z);
  group.rotation.y = Math.atan2(ramp.dirX, ramp.dirZ);
  return group;
}

/**
 * Renders a hollow walkable Hero Interior building with open doorway, lintel, interior floor & landmark furniture.
 */
function createHollowInteriorBuilding(b: BuildingDef, city: CityConfig, interiorVolumes: InteriorCullVolume[]): THREE.Group {
  const group = new THREE.Group();
  group.position.set(b.x, b.baseY, b.z);
  const intr = b.interior!;
  const t = intr.wallThickness;
  const hw = b.width * 0.5;
  const hd = b.depth * 0.5;
  const h = b.height;
  const wallMat = flatMat(b.color, 0.84, 0.06);
  const accentMat = neonMaterial(b.accentColor ?? 0xe6b43c, b.paintedShopSign ? 0.9 : 2.6);
  // hand-dressed interiors bring their own roof (walkable decks), signage and lighting
  const detailed = intr.detailedBank || intr.dressing !== undefined;

  // the Art Gallery's upper floors: walkable decks inside one shell, which is drawn with the ground floor
  if (intr.dressing === 'art_gallery_first' || intr.dressing === 'art_gallery_second') {
    (intr.dressing === 'art_gallery_first' ? dressArtGalleryFirst : dressArtGallerySecond)(group);
    const vol = extractInteriorDetails(group, b, 0);
    if (vol) interiorVolumes.push(vol);
    return group;
  }

  // Interior floor slab flush at y = 0.03
  const floor = new THREE.Mesh(new THREE.BoxGeometry(b.width - t, 0.06, b.depth - t), intr.dressing === 'art_gallery' ? warmAfterDark(flatMat(intr.floorColor, 0.9, 0.05), 0.2) : flatMat(intr.floorColor, 0.9, 0.05));
  floor.position.y = 0.03;
  floor.receiveShadow = true;
  group.add(floor);

  if (intr.dressing === 'art_gallery') {
    dressGalleryShell(group);
    const shell = group.children.length;
    dressArtGallery(group);
    const vol = extractInteriorDetails(group, b, shell);
    if (vol) interiorVolumes.push(vol);
    return group;
  }

  // a tower draws its own walls: glass at the street and round the top, windowed storeys between
  if (intr.dressing === 'credit_tower') {
    dressCreditTower(group, b.color, b.accentColor ?? 0xe6b43c);
    holdStill(group);
    addNeonDressing(group, { ...b, noRoofBeacon: true }, city);
    return group;
  }
  const spec = towerOf(b.id);
  if (spec && intr.dressing === 'tower') {
    dressTower(group, b, spec);
    holdStill(group);
    addNeonDressing(group, { ...b, noRoofBeacon: true }, city);
    return group;
  }
  if (spec && intr.dressing === 'tower_top') {
    dressTowerTop(group, b, city.buildings.find(({ id }) => id === spec.id)!, spec);
    holdStill(group);
    return group;
  }
  if (intr.dressing === 'credit_tower_top') {
    dressCreditTowerTop(group, b.color, b.accentColor ?? 0xe6b43c);
    holdStill(group);
    return group;
  }

  if (!detailed) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.55, b.depth), wallMat);
    roof.position.y = h - 0.275;
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);

    const band = new THREE.Mesh(new THREE.BoxGeometry(b.width + 0.2, 0.7, b.depth + 0.2), accentMat);
    band.position.y = h - 0.4;
    group.add(band);
  }

  const dressShop = SHOP_INTERIORS[b.id];
  // shop interiors and storefronts are drawn facing local +z, then turned the way the shop faces
  const shopYaw = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 }[intr.doorSide];
  // a spot in the building's frame as the shop's own (x along its front, z out of the front door), and back again
  const [turnC, turnS] = [Math.round(Math.cos(shopYaw)), Math.round(Math.sin(shopYaw))];
  const toShop = (x: number, z: number) => [x * turnC - z * turnS, x * turnS + z * turnC];
  const fromShop = (x: number, z: number) => [x * turnC + z * turnS, z * turnC - x * turnS];
  const addWall = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
    // a hand-dressed shop shows itself through its front windows: leave the openings out of the wall
    const [u, v] = toShop(cx, cz);
    const [run, thick] = turnC ? [sx, sz] : [sz, sx];
    const holes = dressShop ? frontWindowHoles(b) : intr.dressing === 'laundromat' ? LAUNDROMAT_WINDOWS : null;
    const front = holes && v > 0 && thick === t ? wallWithOpenings([-run / 2, run / 2, -sy / 2, sy / 2], holes.map(([x0, x1, y0, y1]) => [x0 - u, x1 - u, y0 - cy, y1 - cy]), thick) : null;
    front?.rotateY(shopYaw);
    const geo = front ?? new THREE.BoxGeometry(sx, sy, sz);
    if (cy - sy * 0.5 <= 0.1) {
      const ao = { minY: -sy * 0.5, height: sy, bottomFactor: 0.74 };
      if (front) bakeLinearAO(geo, ao);
      else bakeVerticalAO(geo, { ...ao, aoHeight: Math.min(2.2, sy * 0.45) });
    }
    const m = new THREE.Mesh(geo, wallMat);
    m.position.set(cx, cy, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };

  const addDoorWallNS = (zPos: number, off = 0, doorWidth = intr.doorWidth, doorHeight = intr.doorHeight) => {
    const leftW = hw + off - doorWidth * 0.5;
    const rightW = hw - off - doorWidth * 0.5;
    addWall(-hw + leftW * 0.5, h * 0.5, zPos, leftW, h, t);
    addWall(hw - rightW * 0.5, h * 0.5, zPos, rightW, h, t);
    const lintelH = h - doorHeight;
    if (lintelH > 0.1) addWall(off, doorHeight + lintelH * 0.5, zPos, doorWidth, lintelH, t);
    // Glowing doorway header strip
    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(doorWidth + 0.4, 0.26, t + 0.15),
      new THREE.MeshStandardMaterial({ color: b.accentColor ?? 0xe6b43c, emissive: b.accentColor ?? 0xe6b43c, emissiveIntensity: detailed ? 1.15 : 2.6, flatShading: true })
    );
    glow.position.set(off, doorHeight + 0.16, zPos);
    group.add(glow);
  };

  const addDoorWallEW = (xPos: number, off = 0, doorWidth = intr.doorWidth, doorHeight = intr.doorHeight) => {
    const northD = hd + off - doorWidth * 0.5;
    const southD = hd - off - doorWidth * 0.5;
    addWall(xPos, h * 0.5, -hd + northD * 0.5, t, h, northD);
    addWall(xPos, h * 0.5, hd - southD * 0.5, t, h, southD);
    const lintelH = h - doorHeight;
    if (lintelH > 0.1) addWall(xPos, doorHeight + lintelH * 0.5, off, t, lintelH, doorWidth);
    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(t + 0.15, 0.26, doorWidth + 0.4),
      new THREE.MeshStandardMaterial({ color: b.accentColor ?? 0xe6b43c, emissive: b.accentColor ?? 0xe6b43c, emissiveIntensity: detailed ? 1.15 : 2.6, flatShading: true })
    );
    glow.position.set(xPos, doorHeight + 0.16, off);
    group.add(glow);
  };

  const doorOff = (side: DoorSide) => intr.doorOffsets?.[side] ?? 0;
  const doorW = (side: DoorSide) => intr.doorSizes?.[side]?.width ?? intr.doorWidth;
  const doorH = (side: DoorSide) => intr.doorSizes?.[side]?.height ?? intr.doorHeight;
  const openings = [intr.doorSide, intr.secondaryDoorSide, ...(intr.additionalDoorSides ?? [])];
  if (openings.includes('north')) addDoorWallNS(-hd + t * 0.5, doorOff('north'), doorW('north'), doorH('north'));
  else addWall(0, h * 0.5, -hd + t * 0.5, b.width, h, t);

  if (openings.includes('south')) addDoorWallNS(hd - t * 0.5, doorOff('south'), doorW('south'), doorH('south'));
  else addWall(0, h * 0.5, hd - t * 0.5, b.width, h, t);

  if (openings.includes('west')) addDoorWallEW(-hw + t * 0.5, doorOff('west'), doorW('west'), doorH('west'));
  else addWall(-hw + t * 0.5, h * 0.5, 0, t, h, b.depth);

  if (openings.includes('east')) addDoorWallEW(hw - t * 0.5, doorOff('east'), doorW('east'), doorH('east'));
  else addWall(hw - t * 0.5, h * 0.5, 0, t, h, b.depth);

  if (intr.role !== 'quick_stop' && intr.role !== 'hangar' && !intr.dressing && !b.houseRoof) addNeonDressing(group, b, city);
  if (b.houseRoof) addGable(group, b);
  if (b.garageBayNumber !== undefined) {
    const texture = createSignTexture(`BAY ${b.garageBayNumber}`, undefined, '#302e29', 58);
    if (texture) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: texture }));
      plate.position.set(0, intr.doorHeight + 0.9, -hd - 0.15);
      plate.rotation.y = Math.PI;
      group.add(plate);
    }
  }
  // a hangar is lit by its own white striplights, not tinted by its trim colour (#234)
  const interiorLight = new THREE.PointLight(intr.role === 'hangar' ? 0xfff1dc : intr.role === 'hideout' ? new THREE.Color(b.accentColor ?? 0xffc878).lerp(new THREE.Color(0xfff1dc), 0.8) : b.accentColor ?? 0xffc878, detailed ? 4 : 18, 26, 1.6);
  interiorLight.position.set(0, Math.min(h - 0.8, 3.6), 0);
  // the laundromat, the fence and the lab light themselves, under ceilings that hang near this height
  if (intr.dressing !== 'laundromat' && intr.dressing !== 'fence' && intr.dressing !== 'synchem_lab' && !dressShop) group.add(interiorLight);

  // Role-specific interior landmarks
  const shellCount = group.children.length;
  if (intr.role === 'quick_stop') {
    if (dressShop) {
      const room = new THREE.Group();
      room.rotation.y = shopYaw;
      group.add(room);
      dressShop(room, b);
    }
    // The storefront (canopy, fascia sign, projecting blade sign, framed glass windows) faces local +z.
    const storefront = new THREE.Group();
    storefront.rotation.y = shopYaw;
    group.add(storefront);
    const alongZ = intr.doorSide === 'south' || intr.doorSide === 'north';
    const faceW = alongZ ? b.width : b.depth; // width of the shop front
    const frontHalf = alongZ ? hd : hw; // centre to the front (and back) wall
    const accent = b.accentColor ?? b.color;
    const accentHex = `#${accent.toString(16).padStart(6, '0')}`;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(faceW - 1.0, 0.25, 2.0), flatMat(accent, 0.72));
    canopy.position.set(0, intr.doorHeight + 0.46, frontHalf + 0.85);
    canopy.castShadow = true;
    storefront.add(canopy);

    buildStorefrontSignage(storefront, b, intr.doorHeight, faceW, frontHalf, accent);

    // Framed, sky-reflective glass storefront windows by day + warm interior glow at night (#189)
    const glass = glowsAtNight(
      new THREE.MeshStandardMaterial({
        color: 0x4b7896,
        roughness: 0.12,
        metalness: 0.55,
        emissive: 0xffbe73,
        flatShading: true,
      }),
      'emissiveIntensity',
      0.02,
      0.72
    );
    const clearGlass = new THREE.MeshStandardMaterial({ color: 0x9cc4d6, roughness: 0.4, transparent: true, opacity: 0.14, depthWrite: false });
    // Lit from within at night: seen from the street only, so the view out stays clear. It multiplies what is behind
    // the glass (shop x (1 + colour x opacity)) instead of adding a film over it, so the shop shines and keeps its colours
    const nightGlow = glowsAtNight(new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.3, 1.1, 0.8), transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }), 'opacity', 0, 1);
    // and the light that falls from the windows onto the pavement
    const spill = glowsAtNight(new THREE.MeshBasicMaterial({ map: radialTexture(), color: 0xffc98a, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false }), 'opacity', 0, 0.5);
    const casingMat = flatMat(0xe9e0cc, 0.7);
    const frameMat = flatMat(0x28303a, 0.45, 0.55);
    const sillMat = flatMat(0xd6d2c8, 0.7, 0.1);
    const sheenMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff, transparent: true, opacity: dressShop ? 0.08 : 0.24, depthWrite: false });
    for (const { id, width: w, height: h, x: cx, y: cy, z: cz, yaw: rotY } of shopWindows(b)) {
      const wg = new THREE.Group();
      wg.position.set(cx, cy, cz);
      wg.rotation.y = rotY;
      // Glass pane
      const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), dressShop && rotY === 0 ? clearGlass : glass);
      wg.add(pane);
      pane.userData.shopGlass = id;
      pane.userData.glassPane = true;
      if (dressShop && rotY === 0) {
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, h), nightGlow);
        glow.position.z = 0.05;
        glow.userData.shopGlass = id;
        glow.userData.glassGlow = true;
        wg.add(glow);
        // brightest against the wall and fading outward: half of the round falloff, its centre on the wall
        const fan = new THREE.PlaneGeometry(w * 1.7, 3.6);
        const uv = fan.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 2);
        const pool = new THREE.Mesh(fan, spill);
        pool.rotation.x = -Math.PI / 2;
        // just clear of whatever is out there, a raised sidewalk (and its kerb) or flat ground: any higher, or with a
        // depth bias, and it would shine over the feet of a bench
        const [px, pz] = fromShop(cx, cz + 1.825);
        const paving = onSidewalk(city, turnC ? rectOf(b.x + px, b.z + pz, w * 1.7, 3.65) : rectOf(b.x + px, b.z + pz, 3.65, w * 1.7));
        pool.position.set(cx, (paving ? SIDEWALK_TOP : 0) + 0.04, cz + 1.85);
        pool.renderOrder = 2;
        storefront.add(pool);
        // A pale casing round the opening indoors, so it reads as a window even when it looks onto a dark wall.
        // Set back 2 cm from the edge: flush with it, slivers would show through the glass and shimmer
        for (const s of [-1, 1]) {
          const side = new THREE.Mesh(new THREE.BoxGeometry(0.1, h + 0.24, 0.13), casingMat);
          side.position.set(s * (w / 2 + 0.07), 0, -0.47);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, s < 0 ? 0.24 : 0.13), casingMat);
          rail.position.set(0, s * (h / 2 + 0.07), s < 0 ? -0.525 : -0.47);
          wg.add(side, rail);
        }
      }
      // Outer metallic frame (top, bottom, left, right) + transom bar + vertical mullion(s)
      const ft = 0.09;
      const fd = 0.16;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + ft * 2, ft, fd), frameMat);
      topBar.position.set(0, h / 2, 0.02);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(w + ft * 2, ft, fd), frameMat);
      botBar.position.set(0, -h / 2, 0.02);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w + ft * 2.6, 0.08, 0.24), sillMat);
      sill.position.set(0, -h / 2 - 0.06, 0.05);
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(ft, h + ft, fd), frameMat);
      leftBar.position.set(-w / 2, 0, 0.02);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(ft, h + ft, fd), frameMat);
      rightBar.position.set(w / 2, 0, 0.02);
      const transom = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.13), frameMat);
      transom.position.set(0, h * 0.24, 0.02);
      wg.add(topBar, botBar, sill, leftBar, rightBar, transom);
      const mullions = w > 2.6 ? [-w / 6, w / 6] : [0];
      for (const mx of mullions) {
        const mul = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.13), frameMat);
        mul.position.set(mx, 0, 0.02);
        wg.add(mul);
      }
      // Subtle angled glass reflection streaks merged into one mesh per window
      const streakGeos: THREE.BufferGeometry[] = [];
      const streakMat4 = new THREE.Matrix4();
      const streakQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.35));
      for (const [sx, sw] of [[-w * 0.22, 0.22], [-w * 0.08, 0.09], [w * 0.2, 0.18]] as const) {
        const sg = new THREE.PlaneGeometry(sw, h * 0.78);
        streakMat4.compose(new THREE.Vector3(sx, 0, 0.055), streakQuat, new THREE.Vector3(1, 1, 1));
        sg.applyMatrix4(streakMat4);
        streakGeos.push(sg);
      }
      const mergedStreaks = mergeGeometries(streakGeos, false);
      for (const sg of streakGeos) sg.dispose();
      if (mergedStreaks) {
        const streak = new THREE.Mesh(mergedStreaks, sheenMat);
        streak.userData.shopGlass = id;
        wg.add(streak);
      }
      storefront.add(wg);
    }
  } else if (intr.detailedBank) {
    dressHarborBank(group);
  } else if (intr.dressing === 'jewelry_exchange') {
    dressJewelryExchange(group);
  } else if (intr.dressing === 'casino') {
    dressCasino(group);
  } else if (intr.dressing === 'armored_depot') {
    dressArmoredDepot(group);
  } else if (intr.dressing === 'evidence_lockup') {
    dressEvidenceLockup(group);
  } else if (intr.dressing === 'police_station') {
    dressPoliceStation(group);
  } else if (intr.dressing === 'city_hall') {
    dressCityHall(group);
  } else if (intr.dressing === 'prison') {
    dressPrison(group);
  } else if (intr.dressing === 'laundromat') {
    dressLaundromat(group);
  } else if (intr.dressing === 'fence') {
    dressFenceShop(group);
  } else if (intr.dressing === 'synchem_lab') {
    dressSynchemLab(group);
  } else if (intr.role === 'bank_vault') {
    const vaultDoor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.4, 0.6), flatMat(0x475569, 0.35, 0.75));
    vaultDoor.position.set(0, 1.7, -hd + 2.2);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.1, 8, 12), flatMat(0xf5b700, 0.3, 0.8));
    wheel.position.set(0, 1.7, -hd + 2.6);
    group.add(vaultDoor, wheel);
  } else if (intr.role === 'lab') {
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.2, 1.4), flatMat(0x1e293b, 0.4, 0.5));
    consoleBox.position.set(hw - 3.2, 1.1, 0);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.8, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x14b8a6, emissiveIntensity: 0.7 })
    );
    screen.position.set(hw - 3.2, 1.6, 0.72);
    group.add(consoleBox, screen);
  } else if (intr.role === 'front_shop') {
    for (let i = -2; i <= 2; i++) {
      const washer = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.2), flatMat(0xe2e8f0, 0.4, 0.3));
      washer.position.set(-hw + 2.2, 0.6, i * 2.0);
      group.add(washer);
    }
  } else if (intr.role === 'hideout') {
    dressHideoutInterior(group, b);
  }

  const vol = extractInteriorDetails(group, b, shellCount);
  if (vol) interiorVolumes.push(vol);

  return group;
}

/** Roofs from this height up carry an aviation lamp, on a mast this tall (m) */
const BEACON_FROM = 15;
const BEACON_MAST = 3.2;

/** Corner neon tubes, a facade sign and rooftop beacon: gives every tower its own neon identity. */
function addNeonDressing(group: THREE.Group, b: BuildingDef, city: CityConfig): void {
  const seed = Math.abs(Math.floor(b.x * 7 + b.z * 13));
  const col = b.accentColor ?? PALETTE.neon[seed % PALETTE.neon.length];
  const col2 = PALETTE.neon[(seed + 2) % PALETTE.neon.length];
  const tubeMat = neonMaterial(col2, 3);
  if (b.height >= 9) {
    for (const [sx, sz] of [[-1, -1], [1, 1]]) {
      const tube = new THREE.Mesh(new THREE.BoxGeometry(0.3, b.height - 4, 0.3), tubeMat);
      tube.position.set(sx * (b.width / 2 + 0.1), 2.5 + (b.height - 4) / 2, sz * (b.depth / 2 + 0.1));
      group.add(tube);
    }
  }
  // Facade sign on the south (+z) face and, for wide towers, the east face.
  // Over the doors of a walk-in building it fits between the entrance canopy and the roof band.
  const over = (side: DoorSide, w: number, y: number): [w: number, y: number] => {
    const foot = b.height - (b.roofDriveable ? 0.75 : 1.3);
    if (b.interior?.dressing !== 'walk_in' || ![b.interior.doorSide, b.interior.dockSide].includes(side)) return [w, y];
    const clear = Math.max(3.4, (b.interior.doorSizes?.[side]?.height ?? 0) + 0.4);
    if (y - w / 8 > clear) return [w, y];
    const h = Math.min(w / 4, foot - clear);
    return [h * 4, Math.max(clear + h / 2, Math.min(y, foot - h / 2))];
  };
  const signW = Math.min(b.width - 2, 14);
  if (signW >= 5 && b.height >= 6 && !b.noNeonSign) {
    const [w, y] = over('south', signW, Math.min(b.height - 2.5, 5.2 + (seed % 3) * 2.4));
    const signY = clearOfNeighbours(b, city.buildings, 'south', w, y);
    if (signY !== null) {
      const sign = createNeonSign(b.name, col, w);
      sign.position.set(0, signY, b.depth / 2 + 0.15);
      group.add(sign);
    }
    if (b.depth - 2 >= 5) {
      const [sideW, sideY] = over('east', Math.min(b.depth - 2, 14), Math.min(b.height - 2.5, 4.6 + (seed % 4) * 2));
      const clearY = clearOfNeighbours(b, city.buildings, 'east', sideW, sideY);
      if (clearY !== null) {
        const side = createNeonSign(b.name, col2, sideW);
        side.position.set(b.width / 2 + 0.15, clearY, 0);
        side.rotation.y = Math.PI / 2;
        group.add(side);
      }
    }
  }
  if (b.noRoofBeacon || b.roofDriveable || b.height < BEACON_FROM) return;
  // a red aviation lamp on a mast, on roofs tall enough to need one
  const [x, z, roof] = [b.width * 0.3, b.depth * 0.3, b.height + (b.crownHeight ?? 0)];
  const steel = flatMat(0x565e64, 0.6, 0.5);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.6), steel);
  foot.position.set(x, roof + 0.08, z);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, BEACON_MAST, 8), steel);
  mast.position.set(x, roof + BEACON_MAST / 2, z);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 10), neonMaterial(0xff2030, 4));
  lamp.position.set(x, roof + BEACON_MAST + 0.15, z);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 0.08, 10), steel);
  cap.position.set(x, roof + BEACON_MAST + 0.34, z);
  group.add(foot, mast, lamp, cap);
}

function addGable(group: THREE.Group, b: BuildingDef): void {
  const { axis, color, rise } = b.houseRoof!;
  const halfSpan = (axis === 'x' ? b.depth : b.width) / 2 + 0.55;
  const length = (axis === 'x' ? b.width : b.depth) + 1.1;
  const profile = new THREE.Shape();
  profile.moveTo(-halfSpan, 0);
  profile.lineTo(0, rise);
  profile.lineTo(halfSpan, 0);
  profile.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(profile, { depth: length, bevelEnabled: false });
  roofGeo.translate(0, 0, -length / 2);
  const houseRoof = new THREE.Mesh(roofGeo, flatMat(color, 0.9));
  houseRoof.position.y = b.height - 0.02;
  houseRoof.rotation.y = axis === 'x' ? Math.PI / 2 : 0;
  houseRoof.castShadow = true;
  houseRoof.receiveShadow = true;
  group.add(houseRoof);
}

function createBuildingMesh(b: BuildingDef, city: CityConfig, interiorVolumes: InteriorCullVolume[]): THREE.Group {
  const walkIn = b.interior?.dressing === 'walk_in' ? walkInOf(b.id) : undefined;
  if (b.interior && !walkIn) return createHollowInteriorBuilding(b, city, interiorVolumes);

  const group = new THREE.Group();
  group.position.set(b.x, b.baseY, b.z);

  // a walk-in building is solid from its ground-floor ceiling up, its windows where they always were
  const from = walkIn ? ceilingOf(b) + 0.05 : 0;
  if (walkIn) {
    dressWalkIn(group, b, walkIn);
    const upstairs = upperFloorOf(b.id);
    if (upstairs) dressUpperFloor(group, b, upstairs);
    holdStill(group);
  }
  const bodyH = b.height - from;
  const minY = -bodyH * 0.5 - from; // the street, so a walk-in's upper floors aren't shaded like a ground floor
  const bodyGeo = new THREE.BoxGeometry(b.width, bodyH, b.depth, 1, !b.houseRoof && b.height > 8 ? 2 : 1, 1);
  applyWindowUVs(bodyGeo, b.width, bodyH, b.depth);
  if (from) {
    const uv = bodyGeo.attributes.uv as THREE.BufferAttribute;
    const normal = bodyGeo.attributes.normal;
    for (let i = 0; i < uv.count; i++) if (Math.abs(normal.getY(i)) < 0.5) uv.setY(i, uv.getY(i) + from / 28);
  }
  let bodyMat: THREE.MeshStandardMaterial;
  if (b.houseRoof) {
    bakeVerticalAO(bodyGeo, { minY, height: b.height, bottomFactor: 0.74, aoHeight: Math.min(2.4, b.height * 0.5) });
    bodyMat = flatMat(b.color, 0.93, 0.02);
  } else {
    bakeVerticalAO(bodyGeo, {
      minY,
      height: b.height,
      bottomFactor: 0.72,
      aoHeight: Math.min(7.5, b.height * 0.45),
      tint: new THREE.Color(eraGrade(b.color)),
    });
    bodyMat = getSharedWindowMaterial(1.25);
  }
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = (b.height + from) * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  if (!walkIn || !b.houseRoof) group.add(body);

  if (!b.houseRoof && !walkIn) {
    const lobbyH = Math.min(3.2, b.height * 0.45);
    const plinthGeo = new THREE.BoxGeometry(b.width + 0.14, lobbyH, b.depth + 0.14);
    bakeVerticalAO(plinthGeo, { minY: -lobbyH * 0.5, height: lobbyH, bottomFactor: 0.68, aoHeight: lobbyH * 0.7 });
    const plinth = new THREE.Mesh(plinthGeo, flatMat(0x3a3e45, 0.92, 0.04));
    plinth.position.y = lobbyH * 0.5;
    plinth.receiveShadow = true;
    group.add(plinth);
  }

  if (b.accentColor) {
    const bandH = b.roofDriveable ? 0.55 : 1.1;
    const accent = new THREE.Mesh(new THREE.BoxGeometry(b.width + 0.22, bandH, b.depth + 0.22), neonMaterial(b.accentColor, 2.6));
    accent.position.y = b.height - bandH * 0.5 - 0.15;
    group.add(accent);
  }

  if (b.crownHeight && b.crownInset && !b.roofDriveable) {
    const cw = Math.max(4, b.width - b.crownInset * 2);
    const cd = Math.max(4, b.depth - b.crownInset * 2);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(cw, b.crownHeight, cd), flatMat(b.color, 0.84, 0.06));
    crown.position.y = b.height + b.crownHeight * 0.5;
    crown.castShadow = true;
    crown.receiveShadow = true;
    group.add(crown);

    if (b.hasHelipad) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.min(cw, cd) * 0.28, Math.min(cw, cd) * 0.34, 24),
        flatMat(b.accentColor ?? 0xe6b43c, 0.6)
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = b.height + b.crownHeight + 0.03;
      group.add(ring);
    }
  }

  if (b.houseRoof) {
    addGable(group, b);
    if (walkIn) return group;
    const { front } = b.houseRoof;
    const entry = new THREE.Group();
    const frontYaw = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 }[front];
    const frontage = front === 'south' || front === 'north' ? b.depth : b.width;
    entry.rotation.y = frontYaw;
    entry.position.set(Math.sin(frontYaw) * frontage / 2, 0, Math.cos(frontYaw) * frontage / 2);
    const stoop = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.21, 1.25), flatMat(0xa49d8e, 0.94));
    stoop.position.set(0, 0.105, 0.68);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.22, 0.13), flatMat(0x5d4d40, 0.88));
    door.position.set(0, 1.31, 0.13);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.27, 2.39, 0.08), flatMat(0xd8cdae, 0.86));
    trim.position.set(0, 1.31, 0.092);
    entry.add(stoop, trim, door);
    const porchLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 0.2), neonMaterial(0xffc67e, 1.1));
    porchLight.position.set(0.95, 2.3, 0.18);
    entry.add(porchLight);
    const glass = flatMat(0x46535c, 0.45);
    for (const side of [-1, 1]) {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.32, 0.13), glass);
      pane.position.set(side * 2.65, 1.75, 0.1);
      entry.add(pane);
    }
    group.add(entry);
  } else if (b.shopfront) {
    const { trim, awning } = b.shopfront;
    const front = b.depth / 2;
    const frame = flatMat(trim, 0.76);
    const glass = flatMat(0x293d47, 0.38, 0.3);
    const displayWidth = (b.width - 3.8) / 2;
    for (const side of walkIn ? [] : [-1, 1]) {
      const surround = new THREE.Mesh(new THREE.BoxGeometry(displayWidth + 0.23, 2.15, 0.15), frame);
      surround.position.set(side * (1.15 + displayWidth / 2), 1.44, front + 0.11);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(displayWidth - 0.15, 1.75, 0.09), glass);
      pane.position.set(surround.position.x, 1.44, front + 0.21);
      pane.userData.shopGlass = b.id+'/display/'+side;
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.1), frame);
      mullion.position.copy(pane.position);
      mullion.position.z += 0.06;
      group.add(surround, pane, mullion);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.55, 0.18), frame);
    door.position.set(0, 1.275, front + 0.13);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.53, 0.07), glass);
    doorGlass.position.set(0, 1.63, front + 0.25);
    doorGlass.userData.shopGlass = b.id+'/door';
    const shade = new THREE.Mesh(new THREE.BoxGeometry(b.width - 0.8, 0.17, 1.05), flatMat(awning, 0.85));
    shade.position.set(0, walkIn ? 3.1 : 2.75, front + 0.57);
    shade.castShadow = true;
    const signWidth = Math.min(9.2, b.width - 1.1);
    const sign = createNeonSign(b.name, b.accentColor ?? trim, signWidth);
    sign.position.set(0, shade.position.y + 0.26 + signWidth / 8, front + 0.16);
    group.add(...(walkIn ? [] : [door, doorGlass]), shade, sign);
  } else {
    addNeonDressing(group, b, city);
  }

  if (b.roofDriveable) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.04, b.depth), overlay(flatMat(0x52575e, 0.9, 0.05), 1));
    pad.position.y = b.height + 0.02;
    pad.receiveShadow = true;
    group.add(pad);
  } else if (b.hasRoofDetails && !b.crownHeight && !hasExteriorArt()) {
    const hvacMat = flatMat(0x6e747c, 0.75, 0.2);
    const box1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 2.8), hvacMat);
    box1.position.set(-b.width * 0.22, b.height + 0.8, -b.depth * 0.15);
    const box2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 2.2), hvacMat);
    box2.position.set(b.width * 0.2, b.height + 0.6, b.depth * 0.18);
    group.add(box1, box2);
  }

  return group;
}

function createStreetGantryMesh(g: StreetGantryDef): THREE.Group {
  const group = new THREE.Group();
  group.position.set(g.x, g.baseY, g.z);
  group.rotation.y = g.yaw;

  const steelMat = flatMat(0x475569, 0.55, 0.5);
  const hw = g.spanWidth * 0.5;
  const topY = g.height + 1.25;
  for (const sx of hasExteriorArt() ? [] : [-hw, hw]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.55, topY, 0.55), steelMat);
    leg.position.set(sx, topY * 0.5, 0);
    leg.castShadow = true;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 1.1), flatMat(0x6b7280, 0.88));
    foot.position.set(sx, 0.175, 0);
    group.add(leg, foot);
  }

  const beam = new THREE.Mesh(new THREE.BoxGeometry(g.spanWidth + 0.6, 0.45, 0.45), steelMat);
  beam.position.set(0, topY, 0);
  if (!hasExteriorArt()) group.add(beam);

  const boardW = Math.min(14, g.spanWidth - 2.5);
  const boardY = g.height - 0.1;
  const edge = flatMat(0x475569, 0.55, 0.5);
  // each face is its own board: left and right swap between them
  const face = (side: 1 | -1) => {
    const canvas = drawGantryBoard(g.label, gantryLines(g, side), boardW, 2.3);
    if (!canvas) return edge;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.45 });
  };
  const board = new THREE.Mesh(new THREE.BoxGeometry(boardW, 2.3, 0.28), [edge, edge, edge, edge, face(1), face(-1)]);
  board.position.set(0, boardY, 0);
  board.castShadow = true;
  group.add(board);

  // Hanger brackets linking the suspended sign board cleanly up to the overhead beam
  const hangerH = topY - (boardY + 1.15);
  for (const hx of hasExteriorArt() ? [] : [-boardW * 0.35, boardW * 0.35]) {
    const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.18, Math.max(0.1, hangerH), 0.18), steelMat);
    hanger.position.set(hx, boardY + 1.15 + hangerH * 0.5, 0);
    group.add(hanger);
  }

  return group;
}

function createScaffoldingBridgeMesh(br: BridgeDef): THREE.Group {
  const group = new THREE.Group();
  const undersideY = br.topY - br.thickness;
  const steelMat = flatMat(0x4b5563, 0.6, 0.45);
  const deckMat = flatMat(br.color, 0.8, 0.25);
  const railMat = flatMat(br.railColor, 0.45, 0.2);
  const plankMat = flatMat(0x8c7355, 0.88, 0.05);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(br.lengthX, br.thickness, br.widthZ), deckMat);
  deck.position.set(br.x, undersideY + br.thickness * 0.5, br.z);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  for (let i = 0; i < 9; i++) {
    const px = br.x - br.lengthX * 0.44 + (i / 8) * br.lengthX * 0.88;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.03, br.widthZ - 0.7), i % 2 === 0 ? plankMat : flatMat(0x7c6549, 0.88, 0.05));
    plank.position.set(px, br.topY + 0.015, br.z);
    group.add(plank);
  }

  const railH = 0.95;
  for (const side of [-1, 1]) {
    const rz = br.z + side * (br.widthZ * 0.5 - 0.14);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(br.lengthX, 0.12, 0.12), railMat);
    topBar.position.set(br.x, br.topY + railH, rz);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(br.lengthX, 0.09, 0.09), railMat);
    midBar.position.set(br.x, br.topY + railH * 0.52, rz);
    const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(br.lengthX, 0.18, 0.14), railMat);
    kickPlate.position.set(br.x, br.topY + 0.09, rz);
    group.add(topBar, midBar, kickPlate);

    for (let i = 0; i < 6; i++) {
      const px = br.x - br.lengthX * 0.46 + (i / 5) * br.lengthX * 0.92;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, railH, 0.12), steelMat);
      post.position.set(px, br.topY + railH * 0.5, rz);
      group.add(post);
    }
  }

  for (const endSide of [-1, 1]) {
    const gx = br.x + endSide * (br.lengthX * 0.44);
    const archH = 3.4;
    for (const side of [-1, 1]) {
      const gz = br.z + side * (br.widthZ * 0.5 - 0.14);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, archH, 0.18), railMat);
      leg.position.set(gx, br.topY + archH * 0.5, gz);
      group.add(leg);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, br.widthZ), railMat);
    header.position.set(gx, br.topY + archH, br.z);
    group.add(header);
  }

  const towerH = undersideY - br.groundY;
  for (const sx of br.stanchionXs) {
    const zNorth = br.z - br.widthZ * 0.5 + 0.18;
    const zSouth = br.z + br.widthZ * 0.5 - 0.18;
    for (const sz of [zNorth, zSouth]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 0.75), flatMat(0x7c7d7f, 0.9));
      foot.position.set(sx, br.groundY + 0.14, sz);
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, towerH, 0.32), steelMat);
      col.position.set(sx, br.groundY + towerH * 0.5, sz);
      col.castShadow = true;
      group.add(foot, col);
    }
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, br.widthZ), steelMat);
    tie.position.set(sx, undersideY - 0.17, br.z);
    group.add(tie);
    const braceLen = Math.hypot(br.widthZ - 0.4, towerH * 0.45);
    const braceAngle = Math.atan2(towerH * 0.45, br.widthZ - 0.4);
    for (const dir of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, braceLen), railMat);
      brace.position.set(sx, br.groundY + towerH * 0.68, br.z);
      brace.rotation.x = dir * braceAngle;
      group.add(brace);
    }
  }

  return group;
}

/**
 * Renders a City Exit Bridge spanning the Harbor Canal with towering Green/Red Status Light Gantry
 * and deployable Police Roadblock Barricades!
 */
function createCityExitBridgeMesh(br: BridgeDef, roadMat: THREE.MeshStandardMaterial): { group: THREE.Group; handle: BridgeVisualHandle } {
  const group = new THREE.Group();
  const concreteMat = flatMat(0x8a8f98, 0.88, 0.08);
  const steelMat = flatMat(0x374151, 0.55, 0.5);

  // Flush bridge road deck (top strictly at y = 0.015 matching roads!)
  const deckGeo = new THREE.BoxGeometry(br.lengthX, br.thickness, br.widthZ);
  applyWorldTopUVs(deckGeo, br.x, br.z, 8);
  const deck = new THREE.Mesh(deckGeo, roadMat);
  deck.position.set(br.x, -br.thickness * 0.5 + 0.015, br.z);
  deck.receiveShadow = true;
  group.add(deck);

  // Center yellow dashed markings across bridge
  const lineMat = overlay(flatMat(0xd9be6c, 0.7), 1);
  for (let dz = -12; dz <= 12; dz += 8) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.014, 4.2), lineMat);
    dash.position.set(br.x, 0.032, br.z + dz);
    group.add(dash);
  }

  // Concrete side jersey barriers
  for (const side of hasExteriorArt() ? [] : [-1, 1]) {
    const bx = br.x + side * (br.lengthX * 0.5 - 0.32);
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.05, br.widthZ), concreteMat);
    barrier.position.set(bx, 0.525, br.z);
    barrier.castShadow = true;
    group.add(barrier);
  }

  // Underwater concrete bridge piers grounded into harbor bed
  for (const pz of [br.z - 9, br.z + 9]) {
    for (const side of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2, 2.0), concreteMat);
      pier.position.set(br.x + side * (br.lengthX * 0.38), -2.4, pz);
      group.add(pier);
    }
  }

  // TOWERING 14m-TALL SKYLINE STATUS LIGHT GANTRY (visible from 250m+ away!)
  const gz = br.gantryZ ?? br.z;
  const watchMat = steelMat.clone();
  watchMat.emissive.setHex(0x357aff);
  watchMat.emissiveIntensity = 0;
  const gantryH = 14.0;
  const hw = br.lengthX * 0.5 + 0.3;
  const statusBarMat = buildExitBridgeGantry(group, br, gz, gantryH, hw, watchMat);

  // Deployable Police Roadblock Barricade (toggled visible when blocked!)
  const barricadeGroup = new THREE.Group();
  barricadeGroup.position.set(br.x, 0, gz);
  const blockCount = 4;
  for (let i = 0; i < blockCount; i++) {
    const bx = -br.lengthX * 0.36 + (i / (blockCount - 1)) * br.lengthX * 0.72;
    const jersey = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 1.15, 0.9),
      flatMat(i % 2 === 0 ? 0xdc2626 : 0xf8fafc, 0.55)
    );
    jersey.position.set(bx, 0.575, 0);
    jersey.castShadow = true;
    barricadeGroup.add(jersey);
  }
  barricadeGroup.visible = false;
  group.add(barricadeGroup);

  return { group, handle: { watchMat, statusBarMat, barricadeGroup } };
}

function addHeightfield(root: THREE.Group, field: Heightfield, city: CityConfig): void {
  const naturalDistricts = city.districts.filter((district) => district.naturalGround);
  const stone = new THREE.Color(eraGrade(0x9a9992));
  const grass = new THREE.Color(eraGrade(0x777b52));
  const mud = new THREE.Color(eraGrade(0x766953));
  const sand = new THREE.Color(eraGrade(0xdcc592));
  const landColor = new THREE.Color();

  const vertCount = field.rows * field.columns;
  const vx = new Float32Array(vertCount);
  const vy = new Float32Array(vertCount);
  const vz = new Float32Array(vertCount);
  const cr = new Float32Array(vertCount);
  const cg = new Float32Array(vertCount);
  const cb = new Float32Array(vertCount);

  for (let row = 0; row < field.rows; row++) {
    for (let column = 0; column < field.columns; column++) {
      const cell = row * field.columns + column;
      const x = field.minX + column * field.cellSize;
      const y = field.heights[cell];
      const z = field.minZ + row * field.cellSize;
      vx[cell] = x;
      vy[cell] = y;
      vz[cell] = z;
      const district = naturalDistricts.find((area) => x >= area.minX && x <= area.maxX && z >= area.minZ && z <= area.maxZ);
      landColor.copy(stone);
      if (district) {
        const distanceToEdge = Math.min(x - district.minX, district.maxX - x, z - district.minZ, district.maxZ - z);
        const blend = Math.min(1, distanceToEdge / 12);
        if (district.sand) landColor.lerp(sand, Math.min(1, distanceToEdge / 4));
        else landColor.lerp(y < city.waterY + 1.3 ? mud : grass, blend);
      }
      cr[cell] = landColor.r;
      cg[cell] = landColor.g;
      cb[cell] = landColor.b;
    }
  }

  // paved yards show their slabs; natural districts show earth and grass
  const [pavedMat, soilMat] = [getPavingMap(), getSoilMap()].map((map) => {
    const m = groundMatOf(0xffffff, map);
    m.color.set(0xffffff);
    m.vertexColors = true;
    return m;
  });
  const isNatural = (cell: number) => naturalDistricts.some((area) => vx[cell] >= area.minX && vx[cell] <= area.maxX && vz[cell] >= area.minZ && vz[cell] <= area.maxZ);

  const holes = openingEdges(city.tunnels ?? []);
  /** Does a hole reach into the squares between these two grid corners? */
  const cutsInto = (h: (typeof holes)[number], from: number, to: number) => h.x1 > vx[from] && h.x0 < vx[to] && h.z1 > vz[from] && h.z0 < vz[to];

  const CHUNK_QUADS = 30;
  const BLOCK_QUADS = 10;
  const maxRows = field.rows - 1;
  const maxCols = field.columns - 1;

  for (let cr0 = 0; cr0 < maxRows; cr0 += CHUNK_QUADS) {
    const crEnd = Math.min(cr0 + CHUNK_QUADS, maxRows);
    for (let cc0 = 0; cc0 < maxCols; cc0 += CHUNK_QUADS) {
      const ccEnd = Math.min(cc0 + CHUNK_QUADS, maxCols);
      const positions: number[] = [];
      const colors: number[] = [];
      const paved: number[] = [];
      const natural: number[] = [];
      const localIndex = new Map<number, number>();
      const holed = holes.filter((h) => h.x1 > vx[cr0 * field.columns + cc0] && h.x0 < vx[cr0 * field.columns + ccEnd] &&
        h.z1 > vz[cr0 * field.columns + cc0] && h.z0 < vz[crEnd * field.columns + cc0]);
      const pushVert = (cell: number): number => {
        const hit = localIndex.get(cell);
        if (hit !== undefined) return hit;
        const idx = positions.length / 3;
        positions.push(vx[cell], vy[cell], vz[cell]);
        colors.push(cr[cell], cg[cell], cb[cell]);
        localIndex.set(cell, idx);
        return idx;
      };

      for (let r0 = cr0; r0 < crEnd; r0 += BLOCK_QUADS) {
        const r1 = Math.min(r0 + BLOCK_QUADS, crEnd);
        for (let c0 = cc0; c0 < ccEnd; c0 += BLOCK_QUADS) {
          const c1 = Math.min(c0 + BLOCK_QUADS, ccEnd);
          const ref = r0 * field.columns + c0;
          const y0 = vy[ref];
          const rRef = cr[ref];
          const gRef = cg[ref];
          const bRef = cb[ref];
          let flatUniform = !holed.some((h) => cutsInto(h, ref, r1 * field.columns + c1));
          for (let r = r0; r <= r1 && flatUniform; r++) {
            for (let c = c0; c <= c1; c++) {
              const cell = r * field.columns + c;
              if (
                Math.abs(vy[cell] - y0) >= 1e-4 ||
                Math.abs(cr[cell] - rRef) + Math.abs(cg[cell] - gRef) + Math.abs(cb[cell] - bRef) >= 1e-3
              ) {
                flatUniform = false;
                break;
              }
            }
          }
          const indices = isNatural(ref) || isNatural(r1 * field.columns + c1) ? natural : paved;
          if (flatUniform) {
            const tl = pushVert(r0 * field.columns + c0);
            const bl = pushVert(r1 * field.columns + c0);
            const tr = pushVert(r0 * field.columns + c1);
            const br = pushVert(r1 * field.columns + c1);
            indices.push(tl, bl, tr, tr, bl, br);
          } else {
            for (let r = r0; r < r1; r++) {
              for (let c = c0; c < c1; c++) {
                const cell = r * field.columns + c;
                const below = cell + field.columns;
                const cutting = holed.filter((h) => cutsInto(h, cell, below + 1));
                if (cutting.length) {
                  // the street stops exactly at a tunnel's opening
                  for (const [x0, x1, z0, z1] of roundOpenings([vx[cell], vx[cell + 1], vz[cell], vz[below]], cutting)) {
                    const at = positions.length / 3;
                    for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) {
                      positions.push(x, sampleHeightfield(field, x, z)?.y ?? vy[cell], z);
                      colors.push(cr[cell], cg[cell], cb[cell]);
                    }
                    indices.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
                  }
                  continue;
                }
                const tl = pushVert(cell);
                const bl = pushVert(below);
                const tr = pushVert(cell + 1);
                const br = pushVert(below + 1);
                indices.push(tl, bl, tr, tr, bl, br);
              }
            }
          }
        }
      }

      if (!paved.length && !natural.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex([...paved, ...natural]);
      geometry.computeVertexNormals();
      applyWorldTopUVs(geometry, 0, 0, GROUND_UV);
      for (const [indices, material] of [[paved, pavedMat], [natural, soilMat]] as const) {
        if (!indices.length) continue;
        const part = paved.length && natural.length ? geometry.clone() : geometry;
        part.setIndex(indices);
        part.computeBoundingSphere();
        part.computeBoundingBox();
        const ground = new THREE.Mesh(part, material);
        ground.receiveShadow = true;
        ground.castShadow = false;
        ground.matrixAutoUpdate = false;
        ground.updateMatrix();
        root.add(ground);
      }
    }
  }
}

function createDrapedRoad(road: RoadDef, field: Heightfield, material: THREE.Material): THREE.Mesh {
  const columns = Math.ceil(road.width);
  const rows = Math.ceil(road.depth);
  const geometry = new THREE.PlaneGeometry(road.width, road.depth, columns, rows);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = road.x + position.getX(i);
    const z = road.z + position.getZ(i);
    position.setY(i, (sampleHeightfield(field, x, z)?.y ?? 0) + 0.045);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(road.x, 0, road.z);
  mesh.receiveShadow = true;
  return mesh;
}

export function buildCityScene(city: CityConfig): BuiltCityScene {
  const root = new THREE.Group();
  let tunnels: THREE.Group | undefined;
  const secretBeacons: THREE.Mesh[] = [];
  const bridgeHandles = new Map<string, BridgeVisualHandle>();
  const interiorVolumes: InteriorCullVolume[] = [];

  const fullW = city.worldHalfX * 2 + 40;

  if (city.terrain) {
    addHeightfield(root, city.terrain, city);
    if (city.tunnels) root.add((tunnels = buildTunnels(city.tunnels)));
    // Visible Fence buyer NPC stationed at the underground tunnel Fence truck (#712)
    if (city.placements.tunnel_truck) {
      const site = city.sites.find((s) => s.id === city.placements.tunnel_truck!.siteId);
      const node = site?.nodes[city.placements.tunnel_truck!.nodeId];
      if (node) {
        const buyer = createAgentRig(0x2a2420, 0x8f2d26);
        buyer.root.position.set(node.x, node.baseY, node.z);
        buyer.root.rotation.y = node.yaw ?? 0;
        root.add(buyer.root);
      }
    }
  } else {
    const cityDepth = city.canalMinZ - (-city.worldHalfZ - 20);
    const cityGround = new THREE.Mesh(new THREE.BoxGeometry(fullW, 2.4, cityDepth), flatMat(0x9a9992, 0.94, 0.02));
    cityGround.position.set(0, -1.2, -city.worldHalfZ - 20 + cityDepth * 0.5);
    cityGround.receiveShadow = true;

    const outskirtsDepth = city.worldHalfZ + 20 - city.canalMaxZ;
    const outskirtsGround = new THREE.Mesh(new THREE.BoxGeometry(fullW, 2.4, outskirtsDepth), flatMat(0xb2a996, 0.95, 0.02));
    outskirtsGround.position.set(0, -1.2, city.canalMaxZ + outskirtsDepth * 0.5);
    outskirtsGround.receiveShadow = true;
    root.add(cityGround, outskirtsGround);
  }

  // Harbor Canal Blue Water Plane (strictly tucked inside perimeter seawalls)
  const waterMaps = getWaterMaps();
  const canalZ = city.terrain ? 0 : (city.canalMinZ + city.canalMaxZ) * 0.5;
  const waterGeo = new THREE.BoxGeometry(city.worldHalfX * 2, 0.6, city.terrain ? city.worldHalfZ * 2 : city.canalMaxZ - city.canalMinZ + 4);
  applyWorldTopUVs(waterGeo, 0, canalZ, 18);
  const canalWater = new THREE.Mesh(
    waterGeo,
    new THREE.MeshStandardMaterial({
      color: 0x0b2a4a,
      roughness: waterMaps ? 1.0 : 0.18,
      roughnessMap: waterMaps?.roughnessMap ?? null,
      bumpMap: waterMaps?.bumpMap ?? null,
      bumpScale: 0.12,
      metalness: 0.64,
      emissive: 0x0a3a66,
      emissiveIntensity: 0.40,
    })
  );
  canalWater.position.set(0, city.waterY - 0.3, canalZ);
  keepCockpitsDry(canalWater.material, tunnelFootprints(city.tunnels ?? []));
  goldenWater(canalWater.material, atmoTime);
  root.add(canalWater);

  // Canal Landing Apron stripe on South Outskirts Shore opposite Secret Canal Stunt Crossing (x=62, z=104..116)
  const landingPad = new THREE.Mesh(new THREE.BoxGeometry(14, 0.04, 12), flatMat(0x22c55e, 0.7));
  landingPad.position.set(62, 0.02, 110);
  landingPad.receiveShadow = true;
  root.add(landingPad);

  // Perimeter boundary curb
  const wallMat = flatMat(0x6d7075, 0.88, 0.06);
  const bx = city.worldHalfX;
  const bz = city.worldHalfZ;
  for (const pw of city.terrain ? [] : [
    { x: 0, z: -bz, w: bx * 2, d: 2.0 },
    { x: 0, z: bz, w: bx * 2, d: 2.0 },
    { x: -bx, z: 0, w: 2.0, d: bz * 2 },
    { x: bx, z: 0, w: 2.0, d: bz * 2 },
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(pw.w, 1.6, pw.d), wallMat);
    m.position.set(pw.x, 0.8, pw.z);
    root.add(m);
  }

  // 2. Asphalt road network + center dashed markings
  const asphalt = getAsphaltMaps();
  const roadMat = new THREE.MeshStandardMaterial({
    color: asphalt ? 0xffffff : 0x3a3a3e,
    map: asphalt?.map ?? null,
    roughness: 0.96,
    roughnessMap: asphalt?.roughnessMap ?? null,
    metalness: 0.02,
  });
  const lineMat = overlay(flatMat(0xd9be6c, 0.7, 0.05), 1);
  const dirtMat = flatMat(0x8e785c, 0.94);
  const crossings = pedestrianCrossings(city);
  const touchesPaint = (x: number, z: number, halfX: number, halfZ: number) =>
    crossings.some(({ strip: s }) => x + halfX >= s.x0 && x - halfX <= s.x1 &&
      z + halfZ >= s.z0 && z - halfZ <= s.z1);
  for (const road of city.roads) {
    if (road.surface === 'dirt' && city.terrain) {
      root.add(createDrapedRoad(road, city.terrain, dirtMat));
      continue;
    }
    const geometry = road.shape === 'circle'
      ? new THREE.CylinderGeometry(road.width / 2, road.width / 2, 0.025, 40)
      : new THREE.BoxGeometry(road.width, 0.025, road.depth);
    if (road.surface !== 'dirt') applyWorldTopUVs(geometry, road.x, road.z, 8);
    const rMesh = new THREE.Mesh(geometry, road.surface === 'dirt' ? dirtMat : roadMat);
    rMesh.position.set(road.x, 0.0125, road.z);
    rMesh.receiveShadow = true;
    root.add(rMesh);
    if (road.shape === 'circle' || road.surface === 'dirt') continue;

    if (road.orientation === 'ns') {
      for (let z = road.z - road.depth * 0.47; z < road.z + road.depth * 0.47; z += 11) {
        if (Math.abs(z + 132) < 10 || Math.abs(z + 44) < 11 || Math.abs(z - 48) < 10 || Math.abs(z - 124) < 10) continue;
        if (touchesPaint(road.x, z, 0.25, 2.5)) continue;
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.012, 4.4), lineMat);
        dash.position.set(road.x, 0.032, z);
        root.add(dash);
      }
    } else {
      for (let x = road.x - road.width * 0.48; x < road.x + road.width * 0.48; x += 11) {
        if (Math.abs(x) < 11 || Math.abs(Math.abs(x) - 120) < 10) continue;
        if (touchesPaint(x, road.z, 2.5, 0.25)) continue;
        const dash = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.012, 0.26), lineMat);
        dash.position.set(x, 0.032, road.z);
        root.add(dash);
      }
    }
  }

  // One mesh for all the warm-white bars. Fit a whole number of repeats
  // between the two kerbs so even narrow streets get symmetric margins.
  const paint: number[] = [];
  for (const { strip: s, from, to } of crossings) {
    const acrossX = from.x !== to.x;
    const span = acrossX ? s.x1 - s.x0 : s.z1 - s.z0;
    const repeats = Math.max(1, Math.round((span - 0.8) / 1.15));
    const pitch = (span - 0.8) / repeats;
    for (let i = 0; i < repeats; i++) {
      const t = 0.4 + (i + 0.5) * pitch;
      const x = acrossX ? s.x0 + t : (s.x0 + s.x1) / 2;
      const z = acrossX ? (s.z0 + s.z1) / 2 : s.z0 + t;
      const w = acrossX ? pitch * 0.26 : (s.x1 - s.x0) / 2 - 0.08;
      const d = acrossX ? (s.z1 - s.z0) / 2 - 0.08 : pitch * 0.26;
      const y = 0.032;
      paint.push(x-w,y,z-d, x-w,y,z+d, x+w,y,z+d, x-w,y,z-d, x+w,y,z+d, x+w,y,z-d);
    }
  }
  if (paint.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(paint, 3));
    geometry.computeVertexNormals();
    const markings = new THREE.Mesh(geometry, overlay(flatMat(0xeae4cb, 0.95), 1));
    markings.receiveShadow = true;
    root.add(markings);
  }

  addParkingGarageArt(root, city, (color) => flatMat(color, 0.9, 0.04), createSignTexture);

  // 3. Street Gantries
  for (const g of city.gantries) {
    root.add(createStreetGantryMesh(g));
  }
  const streetArt = new StreetArt();
  for (const sign of city.wayfindingSigns ?? []) {
    if (isReplacedByBakuWayfinding(sign.label)) continue;
    // a plate with only a unit's number on it fills the board
    const texture = createSignTexture(sign.label, sign.sublabel, sign.color, sign.sublabel ? 32 : 76);
    if (!texture) continue;
    const faceHeight = sign.width / 3.4;
    const group = new THREE.Group();
    group.position.set(sign.pos.x, sign.baseY, sign.pos.z);
    group.rotation.y = sign.yaw;
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(sign.width, faceHeight),
      new THREE.MeshBasicMaterial({ map: texture }),
    );
    board.position.y = sign.pos.y - sign.baseY;
    if (streetArt.sign(sign)) {
      group.add(board);
      root.add(group);
      continue;
    }
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(sign.width, faceHeight), flatMat(0x465056, 0.7));
    backing.position.set(0, board.position.y, -0.025);
    backing.rotation.y = Math.PI;
    group.add(board, backing);
    const postHeight = board.position.y - faceHeight * 0.25;
    const steel = flatMat(0x465056, 0.7);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, postHeight, 0.11), steel);
      post.position.set(side * sign.width * 0.37, postHeight / 2, -0.09);
      group.add(post);
    }
    root.add(group);
  }

  // 4. Buildings (solid towers + 5 hollow walkable Hero Interiors)
  const built: BuiltBuilding[] = city.buildings.map((b) => ({ b, group: createBuildingMesh(b, city, interiorVolumes) }));
  root.add(...built.map(({ group }) => group));

  // 5. Garage Decks, Pillars, Parapets
  for (const d of city.decks) {
    if (drawsWorks(d.id)) continue;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(d.width, d.thickness, d.depth), litInGarage(d.id, groundMatOf(d.color, d.id.endsWith('_lawn') ? getSoilMap() : getPavingMap())));
    applyWorldTopUVs(slab.geometry, d.x, d.z, GROUND_UV);
    slab.position.set(d.x, d.topY - d.thickness * 0.5, d.z);
    slab.castShadow = true;
    slab.receiveShadow = true;
    root.add(slab);
  }
  for (const p of city.pillars) {
    if (drawsWorks(p.id) || (p.id.startsWith('gal_quay_post') && hasGalleryModel())) continue; // the gallery's columns are in its model
    const h = p.topY - p.baseY;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(p.width, h, p.depth), litInGarage(p.id, flatMat(p.color, 0.85, 0.08)));
    pil.position.set(p.x, p.baseY + h * 0.5, p.z);
    pil.castShadow = true;
    pil.receiveShadow = true;
    root.add(pil);
  }
  for (const para of city.parapets) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(para.width, para.height, para.depth), litInGarage(para.id, flatMat(para.color, 0.86, 0.06)));
    wall.position.set(para.x, para.baseY + para.height * 0.5, para.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);
  }

  // 6. Ramps
  for (const r of city.ramps) {
    if (r.build) root.add(createMakeshiftRampMesh({ ...r, build: r.build }));
    else if (!drawsWorks(r.id)) root.add(r.stairs ? createServiceStairMesh(r) : createSolidRampMesh(r));
  }

  // 7. Bridges (Service Bridge + 3 City Exit Bridges)
  for (const br of city.bridges) {
    if (br.kind === 'service') {
      root.add(createScaffoldingBridgeMesh(br));
    } else {
      const built = createCityExitBridgeMesh(br, roadMat);
      root.add(built.group);
      bridgeHandles.set(br.id, built.handle);
    }
  }

  // 9. Freight / Chop Shop / Recycling / Front Business Ground Pads
  const nodeRings: THREE.Mesh[] = [];
  for (const fn of city.freightNodes) {
    const col = fn.kind === 'chop_shop' ? 0xf97316 : fn.kind === 'recycling' || fn.kind === 'community_service' ? 0x22c55e : fn.kind === 'taxi_stand' ? 0xfacc15 : 0x38bdf8;
    const ring = new THREE.Mesh(
      // A thin painted kerb line rather than a big flat neon disc: it marks the spot without shouting over the scene.
      new THREE.RingGeometry(Math.min(fn.radius, 2.2) * 0.88, Math.min(fn.radius, 2.2), 40), // a spot marker, not a zone border
      // lit from within after dark, or it is a dark smudge on the lamp-lit street
      glowsAtNight(new THREE.MeshLambertMaterial({ color: col, emissive: col, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0.45, depthWrite: false }), 'emissiveIntensity', 0, 0.3)
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(fn.x, fn.baseY + 0.04, fn.z);
    root.add(ring);
    nodeRings.push(ring);
  }

  {
    // City Hall's signboard on two posts: the Community Service counter is inside, across the highway
    const { x, y, z } = resolveCityPlacementVec3(city, 'community_service_sign');
    const postMat = flatMat(0x3f4650);
    if (!streetArt.serviceBoard(x, y, z - 3.4)) for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.2, 0.3), postMat);
      post.position.set(x + side * 2.6, y + 2.1, z - 3.4);
      post.castShadow = true;
      root.add(post);
    }
    const tex = createSignTexture('CITY HALL', 'COMMUNITY SERVICE INSIDE', '#14532d');
    const signMat = tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0x14532d, emissiveIntensity: 0.35 }) : flatMat(0x14532d);
    const board = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.5, 0.25), signMat);
    board.position.set(x, y + 3.9, z - 3.4);
    root.add(board);
  }

  for (const fb of city.frontBusinesses) {
    if (getContainingInteriorBuilding(city, { x: fb.x, y: fb.baseY, z: fb.z })) continue; // you deal at its till, which needs no ring (#661)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.8, 20),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(fb.x, fb.baseY + 0.04, fb.z);
    root.add(ring);
  }

  // 10. Secret Rooftop Stash Beacons
  for (const st of city.secretTriggers) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.7, 0.1, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xf5b700, emissive: 0xf5b700, emissiveIntensity: 2.4, flatShading: true })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(st.x, st.baseY + 0.14, st.z);
    root.add(ring);
    secretBeacons.push(ring);
  }

  // 11. Props
  for (const prop of city.props) {
    // the hideout compounds' cars, barriers, sandbags and fixtures are drawn shaped by their own dressing (#197)
    if (isDressedHideoutProp(prop.id) || isDressedHangarProp(prop.id) || isReplacedWayfindingProp(prop.id) || isDressedShopProp(prop.id)) continue;
    if (prop.id.startsWith('wi_')) continue; // drawn by walkInInterior.ts
    if (prop.id.startsWith(HALL_COLUMN_ID)) continue; // drawn by cityHallInterior.ts
    if (prop.id.startsWith(ROOM_SOLID_ID)) continue; // drawn by the room's own interior renderer
    if (drawsWorks(prop.id) || drawsTunnel(prop.id) || drawsWreckerYard(prop.id)) continue;
    if (/^(ct|tw)_/.test(prop.id) && (prop.kind === 'counter' || prop.kind === 'table' || /_(booth|vault)_/.test(prop.id))) continue; // drawn by creditTowerInterior.ts and furnitureMeshes.ts
    if (streetArt.prop(prop)) continue; // trees, fences, benches, containers and the like, modelled in Blender
    if (prop.kind === 'lamp') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, prop.height, 6), flatMat(prop.color, 0.7, 0.4));
      pole.position.set(prop.x, prop.baseY + prop.height * 0.5, prop.z);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.22, 0.45),
        new THREE.MeshStandardMaterial({ color: 0xffe4a0, emissive: 0xffc864, emissiveIntensity: 3, flatShading: true })
      );
      head.position.set(prop.x, prop.baseY + prop.height, prop.z);
      root.add(pole, head);
    } else if (prop.kind === 'table') {
      const top = new THREE.Mesh(new THREE.BoxGeometry(prop.width, 0.12, prop.depth), flatMat(prop.color, 0.85));
      top.position.set(prop.x, prop.baseY + prop.height - 0.06, prop.z);
      root.add(top);
      const legH = prop.height - 0.12;
      for (const lx of [-1, 1]) {
        for (const lz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, legH, 0.1), flatMat(0x2f343a, 0.7, 0.3));
          leg.position.set(prop.x + lx * (prop.width * 0.44), prop.baseY + legH * 0.5, prop.z + lz * (prop.depth * 0.4));
          root.add(leg);
        }
      }
    } else if (prop.kind === 'reeds') {
      const tuft = new THREE.Group();
      tuft.position.set(prop.x, prop.baseY, prop.z);
      tuft.rotation.y = prop.yaw;
      const reedMat = flatMat(prop.color, 0.9);
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 0.4;
        const stemHeight = prop.height * (0.7 + (i % 3) * 0.15);
        const stem = new THREE.Mesh(new THREE.ConeGeometry(0.045, stemHeight, 3), reedMat);
        stem.position.set(Math.cos(angle) * prop.width * 0.23, stemHeight / 2 - 0.04, Math.sin(angle) * prop.depth * 0.23);
        stem.rotation.z = Math.cos(angle) * -0.17;
        stem.rotation.x = Math.sin(angle) * 0.17;
        tuft.add(stem);
      }
      root.add(tuft);
    } else if (prop.kind === 'parasol') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, prop.height, 8), flatMat(0x807869, 0.6));
      pole.position.set(prop.x, prop.baseY + prop.height / 2, prop.z);
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.48, 0.65, 8), flatMat(prop.color, 0.83));
      canopy.position.set(prop.x, prop.baseY + prop.height + 0.16, prop.z);
      pole.castShadow = canopy.castShadow = true;
      root.add(pole, canopy);
    } else if (prop.kind === 'tree') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(prop.width * 0.37, prop.width / 2, prop.height, 7), flatMat(0x66584b, 0.92));
      trunk.position.set(prop.x, prop.baseY + prop.height / 2, prop.z);
      const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(prop.height * 0.55, 0), flatMat(prop.color, 0.94));
      canopy.position.set(prop.x + 0.25, prop.baseY + prop.height, prop.z);
      canopy.scale.set(1.08, 0.91, 1.12);
      trunk.castShadow = canopy.castShadow = true;
      root.add(trunk, canopy);
    } else if (prop.kind === 'railing') {
      // a see-through rail: top and mid bars on posts, colliding as the full box
      const mat = flatMat(prop.color, 0.4, 0.6);
      const along = prop.width >= prop.depth;
      const len = along ? prop.width : prop.depth;
      for (const h of [prop.height - 0.04, prop.height * 0.5]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(along ? len : 0.07, 0.07, along ? 0.07 : len), mat);
        bar.position.set(prop.x, prop.baseY + h, prop.z);
        root.add(bar);
      }
      const posts = Math.max(2, Math.round(len / 1.4) + 1);
      for (let i = 0; i < posts; i++) {
        const t = -len / 2 + (len * i) / (posts - 1);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, prop.height, 0.06), mat);
        post.position.set(prop.x + (along ? t : 0), prop.baseY + prop.height / 2, prop.z + (along ? 0 : t));
        root.add(post);
      }
    } else if (prop.kind === 'planter') {
      const frameHeight = prop.height * 0.5;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(prop.width, frameHeight, prop.depth), flatMat(prop.color, 0.9));
      frame.position.set(prop.x, prop.baseY + frameHeight / 2, prop.z);
      frame.castShadow = true;
      root.add(frame);
      const leaves = flatMat(0x4d6045, 0.92);
      for (const side of [-1, 0, 1]) {
        const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 0), leaves);
        shrub.position.set(prop.x + side * prop.width * 0.27, prop.baseY + frameHeight, prop.z);
        shrub.scale.set(1.35, 0.8, 0.8);
        shrub.castShadow = true;
        root.add(shrub);
      }
    } else if (/_(paving|driveway)$/.test(prop.id)) {
      // a yard's concrete, and the tarmac lane let into it between two concrete edges
      const lane = prop.id.endsWith('_driveway') && asphalt;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(prop.width, prop.height, prop.depth), lane ? groundMatOf(0xffffff, asphalt.map) : groundMatOf(prop.color, getPavingMap()));
      applyWorldTopUVs(slab.geometry, prop.x, prop.z, GROUND_UV);
      slab.position.set(prop.x, prop.baseY + prop.height / 2, prop.z);
      slab.receiveShadow = true;
      root.add(slab);
      if (!lane) continue;
      const rim = 0.2;
      const concrete = flatMat(0x9a978f, 0.94, 0.02);
      for (const [w, d, dx, dz] of [
        [rim, prop.depth, -prop.width / 2, 0], [rim, prop.depth, prop.width / 2, 0],
        [prop.width + rim, rim, 0, -prop.depth / 2], [prop.width + rim, rim, 0, prop.depth / 2],
      ]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(w, prop.height + 0.02, d), concrete);
        edge.position.set(prop.x + dx, prop.baseY + (prop.height + 0.02) / 2, prop.z + dz);
        edge.receiveShadow = true;
        root.add(edge);
      }
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(prop.width, prop.height, prop.depth), prop.kind === 'partition' && /^gal_(?!q_)/.test(prop.id) ? warmAfterDark(flatMat(prop.color, 0.82, 0.12)) : litInGarage(prop.id, flatMat(prop.color, 0.82, 0.12)));
      mesh.position.set(prop.x, prop.baseY + prop.height * 0.5, prop.z);
      mesh.rotation.y = prop.yaw;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
  }

  streetArt.build(root);
  addWreckerYardArt(root, city);
  const csLitterGroups = addConstructionSiteArt(root);
  const { groups: garbageBinGroups, staticGroup: garbageBinsStatic } = buildGarbageBinGroups();
  root.add(garbageBinsStatic);
  for (const g of garbageBinGroups.values()) root.add(g);
  if (tunnels) {
    addTunnelArt(root, tunnels, city);
    root.add(dressCrackerDen(city));
    holesInPaint(root, city.tunnels!, ['works-ground-light', 'works-tracks']);
  }
  const hideoutDressing = dressHideoutAreas(city);
  root.add(hideoutDressing.group);
  root.add(dressApexPawn(city)); // the pawn shop's front, flats door and signs (#661)
  root.add(dressLoanShark(city)); // the loan shark's desk and signs (#317)
  root.add(dressHangars(city)); // the private hangars' roofs, doors, markings and bowsers (#234)
  const lighting = createStreetLighting(city, lampPart);
  root.add(lighting.group);
  root.add(createDistantSkyline(city));

  // Ground-level destination pad at the pinned waypoint (#67, ADR-011: painted flat pad, no vertical light beam)
  const waypointPad = new THREE.Group();
  const padOuter = new THREE.Mesh(
    new THREE.RingGeometry(2.1, 2.55, 48),
    overlay(new THREE.MeshLambertMaterial({ color: 0xffd23f, emissive: 0x684010, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0.78, depthWrite: false }), 2)
  );
  padOuter.rotation.x = -Math.PI / 2;
  const padInner = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.42, 36),
    overlay(new THREE.MeshLambertMaterial({ color: 0xff8a3d, emissive: 0x552408, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0.65, depthWrite: false }), 2)
  );
  padInner.rotation.x = -Math.PI / 2;
  waypointPad.add(padOuter, padInner);
  waypointPad.visible = false;
  root.add(waypointPad);

  // A ring at the pinned destination, one you are standing on, or one a vehicle is parked over steps aside:
  // a ring half-hidden under a car body reads as a rendering glitch, not a marker.
  const updateNodeRings = (
    wp: { x: number; z: number } | null,
    from: { x: number; z: number },
    vehicles: readonly { pos: { x: number; z: number } }[] = []
  ) => {
    for (const ring of nodeRings)
      ring.visible =
        (!wp || Math.hypot(ring.position.x - wp.x, ring.position.z - wp.z) > 1.5) &&
        Math.hypot(ring.position.x - from.x, ring.position.z - from.z) > 4.5 &&
        Math.hypot(ring.position.x - from.x, ring.position.z - from.z) <= 140 &&
        !vehicles.some((v) => Math.hypot(ring.position.x - v.pos.x, ring.position.z - v.pos.z) < 7);

    if (wp) {
      const playerDist = Math.hypot(wp.x - from.x, wp.z - from.z);
      const carOnTop = vehicles.some((v) => Math.hypot(wp.x - v.pos.x, wp.z - v.pos.z) < 4.5);
      waypointPad.visible = playerDist > 3.0 && !carOnTop;
      waypointPad.position.set(wp.x, 0.05, wp.z);
    } else {
      waypointPad.visible = false;
    }
  };

  const dressing = buildStreetDressing(city);
  root.add(dressing.group); // sidewalks, street furniture, entrances, lots, dock clutter (#33)
  // Knocked props (prop library): redraw every one that is somewhere else than it was drawn. The sim gives a moved prop a new `pos`.
  const layoutProps = new Map(streetLayout(city).props.map((p) => [p.id, p]));
  const shown = new Map<string, object>();
  const pose = new THREE.Matrix4();
  const updateProps = (bodies: readonly PropFallState[]) => {
    for (const b of bodies) {
      const at = b.rigid?.pos;
      if (at === shown.get(b.id)) continue;
      const p = layoutProps.get(b.id);
      if (!p) continue;
      propPose(p, b, pose);
      if (p.asset === 'street_lamp') lighting.setLampPose(b.id, pose, !b.rigid);
      else dressing.props.setPose(b.id, pose);
      if (at) shown.set(b.id, at);
      else shown.delete(b.id);
    }
  };

  const asciiBillboards = buildAsciiBillboards(city.buildings);
  root.add(asciiBillboards.group);
  root.add(buildBakuWayfindingProps(city));
  // last, so the parts go round everything that is already on a wall or a roof
  if (hasExteriorArt()) root.add(dressExteriors(root, city, built, [
    ...city.gantries.flatMap(gantryParts),
    ...city.bridges.flatMap((br) => (br.kind === 'service' ? serviceBridgeParts(br) : exitBridgeParts(br, br.gantryZ ?? br.z, br.lengthX * 0.5 + 0.3, 14))),
  ]));

  const updateLitter = (collectedIds: readonly string[]) => {
    const set = new Set(collectedIds);
    for (const [id, g] of dressing.litterGroups) {
      g.visible = !set.has(id);
    }
    for (const [id, g] of csLitterGroups) {
      g.visible = !set.has(id);
    }
  };
  const updateGarbageBins = (collectedBinIds: readonly string[], activeBinId?: string) => {
    const set = new Set(collectedBinIds);
    for (const [id, g] of garbageBinGroups) {
      const fullBag = g.getObjectByName('full_bag');
      if (fullBag) fullBag.visible = !set.has(id) && id !== activeBinId;
    }
  };

  return {
    root,
    secretBeacons,
    updateNodeRings,
    bridgeHandles,
    billboardGroup: asciiBillboards.group,
    billboardScreens: asciiBillboards.screens,
    dynamicRoots: [waypointPad],
    comeAndGo: [waypointPad, ...nodeRings, ...dressing.litterGroups.values(), ...csLitterGroups.values(), ...garbageBinGroups.values()],
    updateBillboards: asciiBillboards.update,
    updateProps,
    updateLitter,
    updateGarbageBins,
    interiorGroups: interiorVolumes.map((v) => v.group),
    updateInteriors: (cameraPos, maxDistance) => updateInteriorVisibility(interiorVolumes, cameraPos, maxDistance),
    inHiddenInterior: (pos) => inHiddenInterior(interiorVolumes, pos),
    shadedIndoors: (pos, cameraPos) => shadedIndoors(interiorVolumes, pos, cameraPos),
    hideoutBooms: hideoutDressing.booms,
    tunnels,
    updateHideoutBooms: hideoutDressing.updateBooms,
  };
}
