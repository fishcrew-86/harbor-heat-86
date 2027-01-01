import type { Patrol } from '../sim/policeScanner';
import { drawPatrols } from './scannerHud';
import { GpsDirectory, detailLevel, drawBadge, morePlaces, type PlaceKind } from './gpsDirectory';
import { clampToEdge, crewDestinations, type CrewMarker } from './crewMarkers';
import { PING_SEC, type CrewPing } from '../sim/crewChat';
import { drawCrewPing, PING_EDGE_PX, pingSpot } from './crewPingMark';
import { drawOwnIcon, freeSpot, OWN_LEGEND, type OwnMarker, type OwnMarkerKind, type Spot } from './ownMarkers';
import { fishingSpots } from '../sim/fishing';
import { isInsideRoad } from '../data/streetLamps';
import { sampleHeightfield } from '../data/terrain';
import type { BuildingDef, CityConfig, DoorSide, RoadGraphNode, Vec3 } from '../data/types';
import { querySupportSurface } from '../sim/math';
import { resolveCityPlacementVec3 } from '../data/sites';
import { findConnectedRoadPath, findNearestRoadNode } from '../sim/pathfinding';
import { drawLevel, drawTunnelExits, drawTunnels, isUnder, showsTunnels, TUNNEL_COLOR } from './gpsTunnels';
import { fitToWindow } from './fitToWindow';
import { listenForPresses, menuClosed, menuOpened } from './menuFeel';
import { CRACKER_ID, crackerSpot } from '../data/cracker';
import { unknownTunnelNodes, waysInFound } from '../sim/shortcutDiscovery';
import { InteriorFogMap, layerOpacities, shouldShowPlace, shouldShowPlaceLabel, type MapLayer } from './mapLayers';

/**
 * Corner GPS minimap (ADR-011). North-up, centred on the player, with the road route to the pinned waypoint.
 * [M] expands it into a full-city map (pan, zoom, click to pin, right-click to clear).
 *
 * The routing and place-picking helpers below touch no DOM, so headless scenarios can test them.
 */

export type Waypoint = { label: string; x: number; z: number };
export type GpsPlaceKind = PlaceKind;
export interface GpsPlace extends Waypoint {
  kind: GpsPlaceKind;
}

/** A tunnel has to be clearly the shorter way before the GPS sends you down it */
const TUNNEL_COST = 1.25;

/** The road route from `from` to the waypoint, avoiding closed bridges and ways your car doesn't fit; empty when no connected route exists. */
export function gpsRoute(city: CityConfig, from: Vec3, waypoint: { x: number; z: number }, closedBridgeIds: string[], onFoot = false, found?: ReadonlySet<string>): RoadGraphNode[] {
  const exit = gpsExit(city, from);
  const start = exit ? city.roadGraph.find((node) => node.id === exit.roadNodeId) : findNearestRoadNode(city, from, onFoot);
  if (!start) return [];
  // the one place on the map that is under the street
  const goalY = pinnedCracker(city, waypoint)?.y ?? 0;
  const way = (avoidNodeIds?: ReadonlySet<string>) => findConnectedRoadPath(city, { x: start.x, y: start.baseY ?? 0, z: start.z }, { x: waypoint.x, y: goalY, z: waypoint.z }, closedBridgeIds, { onFoot, tunnelCost: TUNNEL_COST, avoidNodeIds });
  // it keeps quiet about tunnels you haven't found, unless there is no other way (or you are lost down there)
  const route = (found && start.zone !== 'tunnel' && way(unknownTunnelNodes(city, found))) || way();
  if (!route) return [];
  const approach = exit?.via.map((point, index): RoadGraphNode => ({
    ...point, id: `${start.id}-approach-${index}`, zone: start.zone, neighbors: [],
  }));
  return approach ? [...approach, ...route] : route;
}

function pinnedCracker(city: CityConfig, waypoint: { x: number; z: number }): Vec3 | undefined {
  const him = crackerSpot(city);
  return him && Math.hypot(him.x - waypoint.x, him.z - waypoint.z) < 0.5 ? him : undefined;
}

function gpsExit(city: CityConfig, from: Vec3) {
  const exit = city.gpsExits?.[querySupportSurface(city, from.x, from.z, from.y).surfaceId];
  if (!exit) return undefined;
  // part-way along the way out already: carry on from the nearest point of it on your floor, not from its start (#642)
  const far = exit.via.map((p) => (Math.abs(p.y - from.y) < 2 ? Math.hypot(p.x - from.x, p.z - from.z) : Infinity));
  const nearest = Math.min(...far);
  return nearest < Infinity ? { ...exit, via: exit.via.slice(far.indexOf(nearest)) } : exit;
}

/**
 * Where the route leaves the road for the destination: the waypoint projected onto the centre line of its
 * nearest road, so the last leg runs along that road instead of cutting across a block.
 */
export function gpsCurbPoint(city: CityConfig, waypoint: { x: number; z: number }): { x: number; z: number } {
  const him = pinnedCracker(city, waypoint);
  if (him) { const { x, z } = findNearestRoadNode(city, him); return { x, z }; } // no street down there
  let best = { x: waypoint.x, z: waypoint.z };
  let bestDist = Infinity;
  for (const road of city.roads) {
    const dist = Math.hypot(Math.max(0, Math.abs(waypoint.x - road.x) - road.width / 2), Math.max(0, Math.abs(waypoint.z - road.z) - road.depth / 2));
    if (dist >= bestDist) continue;
    bestDist = dist;
    const clamp = (v: number, c: number, half: number) => Math.max(c - half, Math.min(c + half, v));
    best = road.orientation === 'ew'
      ? { x: clamp(waypoint.x, road.x, road.width / 2), z: road.z }
      : { x: road.x, z: clamp(waypoint.z, road.z, road.depth / 2) };
  }
  return best;
}

/** How far `p` is from the straight stretch between `a` and `b`. */
function distToStretch(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

/**
 * The route goes corner to corner, but you start and stop part-way along a road. Leaves out a first corner that is
 * behind you and a last one that is past where you turn off, so the line never doubles back.
 */
export function trimRoute<T extends { x: number; z: number }>(route: readonly T[], from: { x: number; z: number } | null, curb: { x: number; z: number }): T[] {
  const ON_ROAD_M = 8;
  const out = [...route];
  if (out.length > 1 && distToStretch(curb, out[out.length - 2], out[out.length - 1]) < 1) out.pop();
  if (from && out.length && distToStretch(from, out[0], out[1] ?? curb) < ON_ROAD_M) out.shift();
  return out;
}

/** Named places the full map marks and lets you pin by name (what the old paper map showed). With `found`, secret shortcuts only once they are in it. */
export function gpsPlaces(city: CityConfig, found?: ReadonlySet<string>): GpsPlace[] {
  const isKnown = ({ id }: { id: string }) => !found || found.has(id);
  const places: GpsPlace[] = [
    ...fishingSpots(city).map(p => ({ kind: 'fishing' as const, label: 'Fishing · ' + p.id.split('_')[0], x: p.x, z: p.z })),
    ...city.heistNodes.map((n) => ({ kind: 'heist' as const, label: n.name, x: n.x, z: n.z })),
    ...(city.tunnels ?? []).flatMap((t) => t.exits).filter(isKnown).map((e) => ({ kind: 'tunnel' as const, label: e.name, x: e.x, z: e.z })),
    ...city.frontBusinesses.map((f) => ({ kind: 'front' as const, label: f.name, x: f.x, z: f.z })),
    ...city.freightNodes.filter((n) => n.kind !== 'taxi_stand').map((n) => ({ kind: 'freight' as const, label: n.name, x: n.x, z: n.z })),
    ...city.ramps.filter((r) => r.id === 'ramp_canal_stunt' && isKnown(r)).map((r) => ({ kind: 'stunt' as const, label: r.name, x: r.x, z: r.z })),
  ];
  if (city.placements.hideout) {
    const hideout = resolveCityPlacementVec3(city, 'hideout');
    places.push({ kind: 'hideout', label: 'Your Hideout', x: hideout.x, z: hideout.z });
  }
  const cracker = crackerSpot(city);
  if (cracker && isKnown({ id: CRACKER_ID })) places.push({ kind: 'cracker', label: 'The Cracker', x: cracker.x, z: cracker.z });
  if (city.placements.loan_shark) {
    const shark = resolveCityPlacementVec3(city, 'loan_shark');
    places.push({ kind: 'loan_shark', label: 'Loan Shark', x: shark.x, z: shark.z });
  }
  return [...places, ...morePlaces(city)];
}

/** Prefer named places and nearby intersections, then accept a point on the visible roadway. */
export function pickGpsPin(city: CityConfig, places: Waypoint[], x: number, z: number, placeRadius: number, roadRadius: number): Waypoint | null {
  let best: Waypoint | null = null;
  let bestDist = placeRadius;
  for (const p of places) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= bestDist) {
      best = p;
      bestDist = d;
    }
  }
  if (best) return { label: best.label, x: best.x, z: best.z };
  const node = findNearestRoadNode(city, { x, y: 0, z });
  const nearbyNode = node && Math.hypot(node.x - x, node.z - z) <= roadRadius ? node : undefined;
  const onRoad = city.roads.some((road) => isInsideRoad(road, x, z));
  const onBridge = city.bridges.some((bridge) =>
    Math.abs(x - bridge.x) <= bridge.lengthX / 2 && Math.abs(z - bridge.z) <= bridge.widthZ / 2
  );
  if (!nearbyNode && !onRoad && !onBridge) return null;
  const point = nearbyNode ?? { x, z };
  const district = city.districts.find((d) => point.x >= d.minX && point.x <= d.maxX && point.z >= d.minZ && point.z <= d.maxZ);
  return { label: district ? `GPS PIN · ${district.name}` : 'GPS PIN', x: point.x, z: point.z };
}

/** Zooms the corner minimap out toward the full-city overview while flying (#263). */
export function flightMinimapScale(
  baseScale: number,
  overviewScale: number,
  altitudeY: number,
  isAirbornePlane: boolean,
): number {
  if (!isAirbornePlane) return baseScale;
  const altK = Math.max(0, Math.min(1, altitudeY / 85));
  // Widen quickly over the first 20 m and reach the overview by ~85 m. Zero at ground level, so take-off never snaps.
  const t = 0.35 * Math.max(0, Math.min(1, altitudeY / 20)) + 0.65 * altK;
  return baseScale + (overviewScale - baseScale) * t;
}

/** Moves the map center so a point's screen offset survives a zoom change. */
export function gpsZoomCenter(center: { x: number; z: number }, offset: { x: number; z: number }, oldScale: number, newScale: number) {
  const worldShift = 1 / oldScale - 1 / newScale;
  return { x: center.x + offset.x * worldShift, z: center.z + offset.z * worldShift };
}

/** Where a district name may move on the full map to stay readable (pixels), nearest first */
const NAME_SHIFTS = [0, -8, 8, -16, 16, -24, 24]
  .flatMap((dz) => [0, -25, 25, -50, 50, -75, 75, -100, 100, -115, 115].map((dx) => [dx, dz] as const))
  .sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
type Rect = { left: number; right: number; top: number; bottom: number };
const overlaps = (taken: Rect[], r: Rect) => taken.some((t) => r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top);
/** Whether the line from (x1, y1) to (x2, y2) crosses the box, sampled every 3 px */
function segmentHitsRect(x1: number, y1: number, x2: number, y2: number, r: Rect): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 3));
  for (let i = 0; i <= steps; i++) {
    const x = x1 + (x2 - x1) * i / steps, y = y1 + (y2 - y1) * i / steps;
    if (x > r.left && x < r.right && y > r.top && y < r.bottom) return true;
  }
  return false;
}

const CORNER_SIZE = { w: 256, h: 216 };
const CORNER_CSS_MAX = 230;
const FULL_SIZE = { w: 960, h: 620 };
/** Narrower than this on screen, the full map draws at its real size, so names and icons don't shrink with it */
const FULL_MAP_MIN_W = 700;

function drawTerrainMask(city: CityConfig): HTMLCanvasElement | undefined {
  const field = city.terrain;
  if (!field) return;
  const mask = document.createElement('canvas');
  mask.width = field.columns - 1;
  mask.height = field.rows - 1;
  const ctx = mask.getContext('2d')!;
  ctx.fillStyle = '#272345';
  for (let row = 0; row < mask.height; row++) {
    const z = field.minZ + (row + 0.5) * field.cellSize;
    for (let column = 0; column < mask.width; column++) {
      const x = field.minX + (column + 0.5) * field.cellSize;
      const ground = sampleHeightfield(field, x, z);
      if (ground && ground.y >= city.waterY) ctx.fillRect(column, row, 1, 1);
    }
  }
  return mask;
}

function buildStaticBasemap(city: CityConfig, terrainMask?: HTMLCanvasElement): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const cw = 2048;
  const ch = Math.max(1, Math.round(cw * (city.worldHalfZ / Math.max(1, city.worldHalfX))));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const sx = cw / (2 * city.worldHalfX);
  const sz = ch / (2 * city.worldHalfZ);
  const mx = (x: number) => (x + city.worldHalfX) * sx;
  const mz = (z: number) => (z + city.worldHalfZ) * sz;
  const box = (x: number, z: number, w: number, d: number) => ctx.fillRect(mx(x - w / 2), mz(z - d / 2), w * sx, d * sz);
  if (city.terrain && terrainMask) {
    const field = city.terrain;
    ctx.drawImage(terrainMask, mx(field.minX), mz(field.minZ),
      terrainMask.width * field.cellSize * sx, terrainMask.height * field.cellSize * sz);
  } else {
    ctx.fillStyle = '#272345';
    box(0, (city.canalMinZ - city.worldHalfZ) / 2, city.worldHalfX * 2, city.canalMinZ + city.worldHalfZ);
    box(0, (city.canalMaxZ + city.worldHalfZ) / 2, city.worldHalfX * 2, city.worldHalfZ - city.canalMaxZ);
  }
  for (const road of city.roads) {
    ctx.fillStyle = road.surface === 'dirt' ? '#b994ad' : '#877caf';
    if (road.shape === 'circle') {
      ctx.beginPath();
      ctx.ellipse(mx(road.x), mz(road.z), road.width * sx / 2, road.width * sz / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      box(road.x, road.z, road.width, road.depth);
    }
  }
  ctx.fillStyle = '#403862';
  for (const building of city.buildings) box(building.x, building.z, building.width, building.depth);
  ctx.fillStyle = 'rgba(190, 177, 255, 0.06)';
  for (let x = -city.worldHalfX; x < city.worldHalfX; x += 50) ctx.fillRect(mx(x), 0, 1, ch);
  for (let z = -city.worldHalfZ; z < city.worldHalfZ; z += 50) ctx.fillRect(0, mz(z), cw, 1);
  return canvas;
}

const isPinned = (m: Waypoint, waypoint: Waypoint | null) => !!waypoint && Math.hypot(m.x - waypoint.x, m.z - waypoint.z) < 1;

type ShownPlace = { place: GpsPlace; x: number; y: number };

/** The same for the name of a way into the tunnels: which side of its marker, and how far up or down */
const WAY_NAME_MOVES = [[1, 0], [-1, 0], [0, 15], [0, -15], [1, 13], [-1, 13], [1, -13], [-1, -13], [1, -22], [-1, -22], [1, 22], [-1, 22], [0, -26], [1, -34], [-1, -34], [0, 30], [1, 34], [-1, 34], [0, -44], [0, 46]] as const;
const PLACE_FONT = '600 11px system-ui, sans-serif';

export class GpsMinimap {
  /** The map is showing the tunnels, not the street */
  private below = false;
  readonly interiorFog = new InteriorFogMap();
  private manualLayer: MapLayer | null = null;
  private activeBuilding: BuildingDef | null = null;
  private readonly layerButtons = new Map<MapLayer, HTMLButtonElement>();
  private readonly legendItems: { el: HTMLElement; layers: readonly MapLayer[] }[] = [];
  private readonly zoomButtons: HTMLButtonElement[] = [];
  private readonly helpText: HTMLElement;
  private tunnelKey!: HTMLElement;
  private readonly terrainMask?: HTMLCanvasElement;
  private readonly staticMapCanvas?: HTMLCanvasElement;
  readonly canvas = document.createElement('canvas');
  private readonly overlay = document.createElement('dialog');
  private readonly context: CanvasRenderingContext2D;
  private places: GpsPlace[] = [];
  /** Secret shortcuts on this career's map */
  private found: ReadonlySet<string> = new Set();
  private crew: readonly CrewMarker[] = [];
  /** Quick calls from the crew (#760), drawn over their markers until they run out */
  crewPings: readonly CrewPing[] = [];
  /** Police the scanner in your car picks up (#954) */
  patrols: readonly Patrol[] = [];
  private readonly crewKey = document.createElement('span');
  private own: readonly OwnMarker[] = [];
  private readonly ownKeys = new Map<OwnMarkerKind, HTMLElement>();
  /** Your own markers as last drawn, in canvas pixels: the badge, and the place it marks. A click lands on what you see. */
  private ownHits: { marker: OwnMarker; at: Spot; x: number; y: number }[] = [];
  private readonly body = document.createElement('div');
  private readonly directory: GpsDirectory;
  private visiblePlaces: GpsPlace[] = [];
  private zoom = 1;
  private route: RoadGraphNode[] = [];
  private routeKey = '';
  private centerX = 0;
  private centerZ = 0;
  private scale = 1;
  private panX = 0;
  private panZ = 0;
  private drag?: { id: number; x: number; y: number; panX: number; panZ: number };
  private dragged = false;

  constructor(container: HTMLElement, private readonly city: CityConfig, setWaypoint: (point: Waypoint | null) => void,
    private readonly corner: HTMLElement) {
    this.terrainMask = drawTerrainMask(city);
    this.staticMapCanvas = buildStaticBasemap(city, this.terrainMask);
    this.places = this.placesNow();
    const canvas = this.canvas;
    canvas.width = CORNER_SIZE.w;
    canvas.height = CORNER_SIZE.h;
    canvas.className = 'sr-gps';
    Object.assign(canvas.style, {
      width: 'clamp(112px, 17vw, 230px)',
      height: 'auto',
      border: '2px solid #61f6fb',
      borderRadius: '10px',
      boxSizing: 'border-box',
      boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
      zIndex: '2',
      cursor: 'crosshair',
    });
    canvas.setAttribute('aria-label', 'GPS map. Click a road or place to route there. Scroll to zoom. Right click to clear.');
    canvas.title = canvas.getAttribute('aria-label')!;
    this.context = canvas.getContext('2d')!;
    corner.appendChild(canvas);

    // styled like the HUD's own modals (the .sr-hud palette and .sr-btn buttons)
    listenForPresses(this.overlay);
    this.overlay.className = 'sr-hud sr-gps-overlay';
    this.overlay.setAttribute('aria-labelledby', 'sr-gps-title');
    Object.assign(this.overlay.style, {
      width: 'min(1270px, 96vw, 150vh)',
      maxWidth: 'none',
      maxHeight: 'none',
      padding: '12px',
      boxSizing: 'border-box',
      color: 'var(--hh-ink)',
      background: 'linear-gradient(#183238, #0b1924)',
      border: '9px solid #363441',
      borderRadius: '22px',
      boxShadow: 'inset 0 0 0 2px #13131b, 0 2px #777587, 0 18px 40px #06021499, 0 0 0 100vmax #0008',
      font: '600 13px var(--hh-label)',
    });
    const toolbar = document.createElement('header');
    Object.assign(toolbar.style, { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' });
    const title = document.createElement('strong');
    title.id = 'sr-gps-title';
    title.textContent = 'HARBOR CITY  /  GPS';
    Object.assign(title.style, { marginRight: 'auto', color: '#66efd0', letterSpacing: '0.06em', font: '700 16px var(--hh-label)' });
    toolbar.append(title);
    const layerGroup = document.createElement('div');
    layerGroup.setAttribute('role', 'tablist');
    layerGroup.setAttribute('aria-label', 'Map layer');
    Object.assign(layerGroup.style, { display: 'flex', gap: '4px', marginRight: '6px' });
    for (const [id, label] of [
      ['surface', 'SURFACE'],
      ['tunnels', 'TUNNELS'],
      ['interior', 'INTERIOR'],
    ] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.className = 'sr-btn sr-btn-sm';
      btn.dataset.layer = id;
      btn.addEventListener('click', () => {
        if (id === 'interior' && !this.activeBuilding) return;
        this.manualLayer = id;
      });
      this.layerButtons.set(id, btn);
      layerGroup.append(btn);
    }
    toolbar.append(layerGroup);
    for (const [label, action] of [
      ['City', () => { this.zoom = 1; this.panX = this.panZ = 0; }],
      ['Zoom out', () => this.zoomBy(-1)],
      ['Zoom in', () => this.zoomBy(1)],
      ['Close [M]', () => this.toggleOverlay(false)],
    ] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label.toUpperCase();
      button.className = 'sr-btn sr-btn-sm';
      button.addEventListener('click', action);
      if (label.startsWith('Zoom')) this.zoomButtons.push(button);
      toolbar.append(button);
    }
    const help = document.createElement('p');
    help.textContent = 'Drag to pan · Scroll to zoom · Click a place or road to pin · Right-click to clear';
    Object.assign(help.style, { margin: '0 0 8px', color: 'var(--hh-dim)' });
    this.helpText = help;
    const legend = document.createElement('p');
    Object.assign(legend.style, { margin: '8px 0 0', color: 'var(--hh-dim)', display: 'flex', gap: '4px 14px', flexWrap: 'wrap', fontSize: '12.5px' });
    const entries: { color: string; symbol: string; text: string; layers: MapLayer[] }[] = [
      { color: TUNNEL_COLOR, symbol: '▬', text: 'Tunnel and its ways in', layers: ['tunnels'] },
      { color: '#8fbfaa', symbol: '▬', text: 'Open bridge', layers: ['surface', 'tunnels'] },
      { color: '#ef705d', symbol: '▬', text: 'Barricaded bridge', layers: ['surface', 'tunnels'] },
      { color: '#6ee7a8', symbol: '▮', text: 'Door / Exit', layers: ['interior'] },
      { color: '#7a758c', symbol: '■', text: 'Revealed floor', layers: ['interior'] },
      { color: '#1b1529', symbol: '<span style="display:inline-block;width:9px;height:9px;background:#1b1529;border:1px solid rgba(160,145,200,0.5);vertical-align:-1px"></span>', text: 'Fog of war (unexplored)', layers: ['interior'] },
    ];
    for (const entry of entries) {
      const span = document.createElement('span');
      span.dataset.layers = entry.layers.join(',');
      span.innerHTML = `<b style="color:${entry.color}">${entry.symbol}</b> ${entry.text}`;
      legend.append(span);
      this.legendItems.push({ el: span, layers: entry.layers });
    }
    this.tunnelKey = [...legend.querySelectorAll('b')].find((b) => b.textContent === '▬' && b.parentElement?.dataset.layers === 'tunnels')!;
    this.body.className = 'gps-body';
    this.directory = new GpsDirectory(this.places, ({ label, x, z }) => {
      this.manualLayer = 'surface';
      setWaypoint({ label, x, z });
      this.panX = x;
      this.panZ = z;
      this.zoom = Math.max(this.zoom, 5);
    });
    this.body.append(this.directory.root);
    for (const [kind, text] of OWN_LEGEND) {
      const row = document.createElement('span');
      const icon = document.createElement('canvas');
      icon.width = icon.height = 36;
      Object.assign(icon.style, { width: '18px', height: '18px', verticalAlign: '-4px', marginRight: '4px' });
      drawOwnIcon(icon.getContext('2d')!, kind, 18, 18, 16);
      row.append(icon, text);
      this.ownKeys.set(kind, row);
      legend.append(row);
    }
    this.crewKey.innerHTML = '<b style="color:var(--hh-ink)">▼</b> Friend and their pin, in their colour';
    legend.append(this.crewKey);
    this.overlay.append(toolbar, help, this.body, legend);
    container.appendChild(this.overlay);
    window.addEventListener('resize', () => requestAnimationFrame(() => { if (this.open) fitToWindow(this.overlay); }));
    this.overlay.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.toggleOverlay(false);
    });

    canvas.addEventListener('click', (event) => {
      if (this.dragged || this.manualLayer === 'interior') return;
      const bounds = canvas.getBoundingClientRect();
      const px = (event.clientX - bounds.left) * canvas.width / bounds.width;
      const py = (event.clientY - bounds.top) * canvas.height / bounds.height;
      const mine = this.ownHits.find(({ at }) => Math.hypot(at.x - px, at.y - py) <= at.r + 2)?.marker;
      if (mine) return setWaypoint({ label: mine.label, x: mine.x, z: mine.z });
      const x = this.centerX + (px - canvas.width / 2) / this.scale;
      const z = this.centerZ + (py - canvas.height / 2) / this.scale;
      const pin = pickGpsPin(city, [...this.crew.flatMap(({ pin }) => pin ?? []), ...this.visiblePlaces], x, z, 14 / this.scale, 24 / this.scale);
      if (pin) setWaypoint(pin);
    });
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (this.manualLayer !== 'interior') setWaypoint(null);
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (this.manualLayer === 'interior' || event.deltaY === 0) return;
      const bounds = canvas.getBoundingClientRect();
      const cursor = {
        x: (event.clientX - bounds.left) * canvas.width / bounds.width - canvas.width / 2,
        z: (event.clientY - bounds.top) * canvas.height / bounds.height - canvas.height / 2,
      };
      this.zoomBy(event.deltaY < 0 ? 1 : -1, cursor);
    }, { passive: false });
    canvas.addEventListener('pointerdown', (event) => {
      this.dragged = false;
      if (!this.open || this.manualLayer === 'interior' || event.button !== 0) return;
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, panX: this.panX, panZ: this.panZ };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.manualLayer === 'interior') return;
      const drag = this.drag;
      if (this.open && !drag) {
        const bounds = canvas.getBoundingClientRect();
        const x = (event.clientX - bounds.left) * canvas.width / bounds.width;
        const y = (event.clientY - bounds.top) * canvas.height / bounds.height;
        const mine = this.ownHits.find(({ at }) => Math.hypot(at.x - x, at.y - y) <= at.r + 2);
        const place = this.visiblePlaces.find(p => Math.hypot(
          (p.x - this.centerX) * this.scale + canvas.width / 2 - x,
          (p.z - this.centerZ) * this.scale + canvas.height / 2 - y,
        ) <= 11);
        canvas.title = mine?.marker.label ?? place?.label ?? '';
      }
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!this.dragged && Math.hypot(dx, dy) < 4) return;
      this.dragged = true;
      const bounds = canvas.getBoundingClientRect();
      this.panX = drag.panX - dx * canvas.width / bounds.width / this.scale;
      this.panZ = drag.panZ - dy * canvas.height / bounds.height / this.scale;
    });
    canvas.addEventListener('lostpointercapture', () => {
      this.drag = undefined;
    });
  }

  private placesNow(): GpsPlace[] {
    return gpsPlaces(this.city, this.found).filter(({ kind }) => kind !== 'hideout'); // yours can move: see ownMarkers
  }

  /** Which secret shortcuts you have found: the map says nothing of the rest */
  setFound(ids: readonly string[]): void {
    const next = new Set(ids);
    if (next.size === this.found.size && ids.every((id) => this.found.has(id))) return;
    this.found = next;
    this.places = this.placesNow();
    this.directory.setPlaces(this.places);
    this.routeKey = '';
  }

  get open(): boolean {
    return this.overlay.open;
  }

  /** Track the player inside walkable buildings so fog-of-war reveals as they explore. */
  trackInterior(building: BuildingDef | null, playerPos: Vec3): void {
    this.activeBuilding = building?.interior ? building : null;
    if (this.activeBuilding) {
      this.interiorFog.reveal(this.activeBuilding, playerPos.x, playerPos.z);
    } else if (this.manualLayer === 'interior') {
      this.manualLayer = null;
    }
  }

  private resolveLayer(below: boolean): MapLayer {
    if (!this.open) return below ? 'tunnels' : 'surface';
    if (this.manualLayer === 'interior' && this.activeBuilding) return 'interior';
    if (this.manualLayer === 'surface' || this.manualLayer === 'tunnels') return this.manualLayer;
    return below ? 'tunnels' : 'surface';
  }

  private syncLayerUI(layer: MapLayer): void {
    for (const [id, btn] of this.layerButtons) {
      const active = id === layer;
      const disabled = id === 'interior' && !this.activeBuilding;
      btn.disabled = disabled;
      btn.setAttribute('aria-selected', String(active));
      btn.style.background = active ? 'var(--hh-gold)' : '';
      btn.style.color = active ? '#120a1f' : disabled ? 'rgba(255,255,255,0.35)' : '';
      btn.style.opacity = disabled ? '0.45' : '1';
      btn.title = disabled ? 'Enter a building to view its interior' : '';
    }
    for (const item of this.legendItems) {
      item.el.hidden = !item.layers.includes(layer);
    }
    if (this.body.dataset.layer !== layer) {
      this.body.dataset.layer = layer;
      this.fitFullMap();
      this.canvas.title = layer === 'interior' ? 'Interior floor plan' : this.canvas.getAttribute('aria-label')!;
      fitToWindow(this.overlay);
    }
    const isInterior = layer === 'interior';
    this.helpText.textContent = isInterior
      ? 'Walk through rooms to reveal the floor plan · Switch to SURFACE or TUNNELS to pin a route'
      : layer === 'tunnels'
        ? this.tunnelHelp()
        : 'Drag to pan · Scroll to zoom · Click a place or road to pin · Right-click to clear · Zoom in for more places';
    for (const zb of this.zoomButtons) {
      zb.disabled = isInterior;
      zb.style.opacity = isInterior ? '0.45' : '1';
    }
    if (isInterior || layer === 'tunnels') {
      for (const row of this.ownKeys.values()) row.hidden = true;
      if (isInterior) this.crewKey.hidden = true;
    }
  }

  private tunnelHelp(): string {
    const { found, of } = waysInFound(this.city, this.found);
    return found ? `Ways in found: ${found} of ${of} · ${unknownTunnelNodes(this.city, this.found).size ? 'Zoom in: ? = not explored yet · ' : ''}Drag to pan · Scroll to zoom · Click a tunnel entrance to pin`
      : 'No tunnels found yet. Look out for ways down: pass close to one and it goes on your map';
  }

  toggleOverlay(open = !this.open): void {
    if (open === this.open) return;
    (open ? menuOpened : menuClosed)();
    this.zoom = 1;
    this.panX = 0;
    this.panZ = 0;
    this.drag = undefined;
    this.dragged = false;
    this.manualLayer = open && this.activeBuilding ? 'interior' : null;
    const { canvas } = this;
    if (open) {
      canvas.width = FULL_SIZE.w;
      canvas.height = FULL_SIZE.h;
      Object.assign(canvas.style, { position: 'static', width: '100%', display: 'block', touchAction: 'none' });
      this.body.append(canvas);
      this.overlay.showModal();
      this.fitFullMap();
      window.addEventListener('resize', this.fitFullMap);
    } else {
      window.removeEventListener('resize', this.fitFullMap);
      canvas.title = canvas.getAttribute('aria-label')!;
      this.overlay.close();
      this.directory.reset();
      canvas.width = CORNER_SIZE.w;
      canvas.height = CORNER_SIZE.h;
      Object.assign(canvas.style, { position: '', width: 'clamp(112px, 17vw, 230px)', display: '', touchAction: '' });
      this.corner.appendChild(canvas);
    }
    if (open) fitToWindow(this.overlay);
  }

  private readonly fitFullMap = (): void => {
    const shown = this.canvas.clientWidth;
    const narrow = shown > 0 && shown < FULL_MAP_MIN_W;
    this.canvas.width = narrow ? shown : FULL_SIZE.w;
    this.canvas.height = narrow ? Math.round(shown * this.city.worldHalfZ / this.city.worldHalfX) : FULL_SIZE.h;
  };

  private zoomBy(direction: number, cursor?: { x: number; z: number }): void {
    const previous = this.zoom;
    this.zoom = Math.max(1, Math.min(this.open ? 10 : 4, previous + direction));
    if (!this.open || !cursor || this.zoom === previous) return;

    const { width, height } = this.canvas;
    const fit = Math.min(width / (2 * this.city.worldHalfX), height / (2 * this.city.worldHalfZ));
    const center = gpsZoomCenter({ x: this.panX, z: this.panZ }, cursor, fit * previous, fit * this.zoom);
    this.panX = center.x;
    this.panZ = center.z;
  }

  /** Where a jammer is holding, and how far out it reaches */
  jam: { x: number; z: number; radius: number } | null = null;

  draw(player: Vec3, yaw: number, waypoint: Waypoint | null, closedBridges: string[],
    zones: readonly import('../sim/perception').SearchZone[] = [],
    vans: readonly { slot: number; pos: Vec3 }[] | null = null,
    crew: readonly CrewMarker[] = [],
    airborne = false,
    own: readonly OwnMarker[] = [],
    onFoot = false): void {
    const { canvas, context: ctx, city } = this;
    this.crew = crew;
    if (this.open) {
      this.directory.sync(waypoint);
      this.directory.setCrew(crewDestinations(crew));
    }
    this.crewKey.hidden = !crew.length;
    this.own = vans && !this.open ? [] : own;
    this.ownHits = [];
    // Reuse the corner GPS and its world projection for dispatch.
    if (!this.open) {
      const size = vans ? FULL_SIZE : CORNER_SIZE;
      if (canvas.width !== size.w) {
        canvas.width = size.w;
        canvas.height = size.h;
        // Dispatch uses the larger map beside the fleet screen, outside the corner stack.
        if (vans) this.overlay.parentElement?.insertBefore(canvas, this.overlay);
        else this.corner.appendChild(canvas);
        canvas.style.position = vans ? 'absolute' : '';
        canvas.style.right = vans ? '14px' : '';
        canvas.style.width = vans ? 'min(43vw, 66vh)' : 'clamp(112px, 17vw, 230px)';
        canvas.style.bottom = vans ? 'clamp(80px, 100vh - 345px - min(43vw, 66vh) * 0.65, 26vh)' : '';
      }
    }
    const below = this.below = showsTunnels(city, player, this.below);
    const layer = this.resolveLayer(below);
    const opacities = layerOpacities(layer);
    if (this.open) {
      for (const [kind, row] of this.ownKeys) {
        row.hidden = layer !== 'surface' || !own.some((m) => m.kind === kind);
      }
      this.syncLayerUI(layer);
    }
    const { width, height } = canvas;
    if (this.open && layer === 'interior' && this.activeBuilding) {
      this.drawInteriorMap(this.activeBuilding, player, yaw, width, height);
      return;
    }

    const overviewScale = Math.min(width / (2 * city.worldHalfX), height / (2 * city.worldHalfZ));
    const cornerBase = flightMinimapScale(0.85, overviewScale, player.y, airborne);
    const scale = vans && !this.open ? overviewScale : (this.open ? overviewScale : cornerBase) * this.zoom;
    this.scale = scale;
    this.centerX = this.open ? this.panX : vans ? 0 : player.x;
    this.centerZ = this.open ? this.panZ : vans ? 0 : player.z;
    const mapX = (x: number) => width / 2 + (x - this.centerX) * scale;
    const mapZ = (z: number) => height / 2 + (z - this.centerZ) * scale;
    const box = (x: number, z: number, w: number, d: number) => ctx.fillRect(mapX(x - w / 2), mapZ(z - d / 2), w * scale, d * scale);

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = layer === 'tunnels' ? '#0e1120' : '#0b1838';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.globalAlpha = opacities.surface;
    if (this.staticMapCanvas) {
      ctx.drawImage(
        this.staticMapCanvas,
        mapX(-city.worldHalfX),
        mapZ(-city.worldHalfZ),
        city.worldHalfX * 2 * scale,
        city.worldHalfZ * 2 * scale,
      );
    } else {
      if (city.terrain && this.terrainMask) {
        const field = city.terrain;
        ctx.drawImage(this.terrainMask, mapX(field.minX), mapZ(field.minZ),
          this.terrainMask.width * field.cellSize * scale, this.terrainMask.height * field.cellSize * scale);
      } else {
        ctx.fillStyle = '#272345';
        box(0, (city.canalMinZ - city.worldHalfZ) / 2, city.worldHalfX * 2, city.canalMinZ + city.worldHalfZ);
        box(0, (city.canalMaxZ + city.worldHalfZ) / 2, city.worldHalfX * 2, city.worldHalfZ - city.canalMaxZ);
      }
      for (const road of city.roads) {
        ctx.fillStyle = road.surface === 'dirt' ? '#b994ad' : '#877caf';
        if (road.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(mapX(road.x), mapZ(road.z), road.width * scale / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          box(road.x, road.z, road.width, road.depth);
        }
      }
      ctx.fillStyle = '#403862';
      for (const building of city.buildings) box(building.x, building.z, building.width, building.depth);
    }
    for (const bridge of city.bridges) {
      ctx.fillStyle = closedBridges.includes(bridge.id) ? '#ef705d' : '#8fbfaa';
      box(bridge.x, bridge.z, bridge.lengthX, bridge.widthZ);
    }
    ctx.restore();

    if (this.open) this.tunnelKey.textContent = layer === 'tunnels' ? '▬' : '╍';
    const unexplored = drawTunnels(ctx, city, layer === 'tunnels', mapX, mapZ, scale, opacities.tunnels, this.found);
    if (!this.open) drawTunnelExits(ctx, city, mapX, mapZ, 5, this.found); // the full map marks them as places, by name

    if (this.jam) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(mapX(this.jam.x), mapZ(this.jam.z), this.jam.radius * scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(89,255,176,0.13)';
      ctx.fill();
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = '#59ffb0';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    for (const zone of zones) {
      const x = mapX(zone.pos.x), z = mapZ(zone.pos.z), r = zone.radius * scale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, z, r, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255,58,53,0.24)';
      ctx.fill();
      ctx.strokeStyle = '#ff6259';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#621d34';
      ctx.fillRect(x-33, z-r-9, 66, 18);
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff2d9';
      ctx.fillText('SEARCH ' + zone.level, x, z-r+4);
      ctx.restore();
    }
    if (layer === 'surface') drawPatrols(ctx, this.patrols, mapX, mapZ, width, height, this.open ? 1 : 1.35);
    if (waypoint) {
      const start = findNearestRoadNode(city, player, onFoot);
      const key = JSON.stringify([start?.id, onFoot, gpsExit(city, player), waypoint.x, waypoint.z, closedBridges]);
      if (key !== this.routeKey) {
        this.route = gpsRoute(city, player, waypoint, closedBridges, onFoot, this.found);
        this.routeKey = key;
      }
      if (this.route.length) {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mapX(player.x), mapZ(player.z));
        const curb = gpsCurbPoint(city, waypoint);
        // on a roof or ramp the way down comes first, so nothing is skipped there
        for (const node of trimRoute(this.route, gpsExit(city, player) ? null : player, curb)) ctx.lineTo(mapX(node.x), mapZ(node.z));
        ctx.lineTo(mapX(curb.x), mapZ(curb.z));
        ctx.lineTo(mapX(waypoint.x), mapZ(waypoint.z));
        // dark casing under the pink line so the route reads on pale roads
        ctx.strokeStyle = '#141127';
        ctx.lineWidth = this.open ? 6 : 6.5;
        ctx.stroke();
        ctx.strokeStyle = '#ff5892';
        ctx.lineWidth = this.open ? 3.5 : 4;
        ctx.stroke();
        // the part under the street, in the tunnels' own dashes
        ctx.strokeStyle = below ? '#202524' : TUNNEL_COLOR;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        this.route.forEach((node, i) => {
          const from = this.route[i - 1];
          if (!from || !isUnder(from, node)) return;
          ctx.moveTo(mapX(from.x), mapZ(from.z));
          ctx.lineTo(mapX(node.x), mapZ(node.z));
        });
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const wx = mapX(waypoint.x);
      const wz = mapZ(waypoint.z);
      const inset = 14;
      if (!this.open && (wx < inset || wz < inset || wx > width - inset || wz > height - inset)) {
        // destination beyond the corner map: a bold pink arrow + distance badge on the edge (#67)
        const cx = width / 2;
        const cz = height / 2;
        const dx = wx - cx;
        const dz = wz - cz;
        const t = Math.min((width / 2 - inset) / Math.max(1e-6, Math.abs(dx)), (height / 2 - inset) / Math.max(1e-6, Math.abs(dz)));
        const ax = cx + dx * t;
        const az = cz + dz * t;
        ctx.save();
        ctx.translate(ax, az);
        ctx.rotate(Math.atan2(dz, dx));
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-8, -8.5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-8, 8.5);
        ctx.closePath();
        ctx.fillStyle = '#ff5892';
        ctx.strokeStyle = '#141127';
        ctx.lineWidth = 2.5;
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Compact distance pill tucked just inward from the edge arrow
        const distM = Math.hypot(waypoint.x - player.x, waypoint.z - player.z);
        const distTag = distM >= 1000 ? `${(distM / 1000).toFixed(1)}K` : `${Math.round(distM)}M`;
        const len = Math.hypot(dx, dz) || 1;
        const bx = Math.max(22, Math.min(width - 22, ax - (dx / len) * 22));
        const bz = Math.max(12, Math.min(height - 12, az - (dz / len) * 18));
        ctx.font = 'bold 10px monospace';
        const tw = ctx.measureText(distTag).width + 8;
        ctx.fillStyle = 'rgba(22, 11, 36, 0.9)';
        ctx.fillRect(bx - tw / 2, bz - 7, tw, 14);
        ctx.strokeStyle = '#ff5892';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - tw / 2, bz - 7, tw, 14);
        ctx.fillStyle = '#ff5892';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(distTag, bx, bz + 0.5);
      }
      ctx.beginPath();
      ctx.arc(wx, wz, this.open ? 13 : 10, 0, Math.PI * 2);
      if (this.open) {
        // a ring, so the marker of the place you pinned still shows inside it
        ctx.strokeStyle = '#141127';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#ff5892';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ff5892';
        ctx.strokeStyle = '#141127';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
    }

    const px = mapX(player.x), py = mapZ(player.z);
    const taken: Rect[] = [{ left: px - 14, right: px + 14, top: py - 14, bottom: py + 14 }];
    const shown = !this.open && vans ? [] : this.shownPlaces(mapX, mapZ, width, height, layer, waypoint);
    this.visiblePlaces = shown.map(s => s.place);
    const route = this.open && waypoint ? this.routeSpots(mapX, mapZ, player, waypoint) : [];
    if (layer !== 'tunnels' || !this.open) {
      this.placeOwn(mapX, mapZ, width, height, [...shown.map(({ x, y }) => ({ x, y, r: 10 })), ...route], player, waypoint);
    }
    for (const { x, y } of unexplored) taken.push({ left: x - 10, right: x + 10, top: y - 10, bottom: y + 10 });
    for (const { at: { x, y, r } } of this.ownHits) taken.push({ left: x - r, right: x + r, top: y - r, bottom: y + r });
    if (this.open) {
      const narrow = width < FULL_MAP_MIN_W;
      // district names first: they claim their space around your own badges, and place names that would collide wait for a zoom-in
      ctx.textAlign = 'center';
      ctx.font = narrow ? '600 11px system-ui, sans-serif' : '600 13px system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#141127';
      ctx.fillStyle = '#faf5ff';
      const districtNames: { name: string; x: number; z: number }[] = [];
      const icons = shown.map((m) => ({ left: m.x - 8, right: m.x + 8, top: m.y - 8, bottom: m.y + 8 }));
      // on the big map the ways into the tunnels pick their spots first, so each one is always named
      const wayNames = new Map<GpsPlace, Rect>();
      if (!narrow) {
        ctx.save();
        ctx.font = PLACE_FONT;
        for (const { place, x, y } of shown.filter((m) => m.place.kind === 'tunnel')) {
          const w = ctx.measureText(place.label).width;
          const spots = WAY_NAME_MOVES.map(([side, dy]) => { const left = side ? x + (side > 0 ? 13 : -13 - w) : x - w / 2; return { left, right: left + w, top: y + dy - 6, bottom: y + dy + 6 }; });
          const spot = spots.find((r) => r.top >= 0 && r.bottom <= height && r.left >= 0 && r.right <= width && !overlaps(icons, r) && !overlaps(taken, r));
          if (spot) { wayNames.set(place, spot); taken.push(spot); }
        }
        ctx.restore();
      }
      const gates = city.bridges.filter((b) => b.kind === 'city_exit').map(bridge => {
        const x = mapX(bridge.x);
        const y = mapZ(bridge.z) + 4;
        // Keep the bridge status clear of closely grouped search results.
        const offset = this.directory.filtered && [0, -24, 24, -48, 48].find(d =>
          y + d >= 10 && y + d <= height - 4 &&
          !shown.some(p => Math.abs(p.x - x) < 36 && Math.abs(p.y - (y + d - 3)) < 18));
        return { bridge, x, y: y + (offset || 0) };
      });
      // no icon or bridge status over it
      const clear = (l: Rect) => !shown.some((m) => m.x > l.left - 6 && m.x < l.right + 6 && m.y > l.top - 6 && m.y < l.bottom + 6)
        && !gates.some((g) => g.x + 24 > l.left && g.x - 24 < l.right && g.y + 3 > l.top && g.y - 9 < l.bottom);
      const fits = (l: Rect) => l.left >= 0 && l.right <= width && l.top >= 2 && l.bottom <= height + 4 && !overlaps(taken, l);
      const names: (Rect & { x: number; z: number; text: string; west: number; east: number })[] = [];
      const districts = this.zoom < 5 ? city.districts : [];
      for (const { name, minX, maxX, minZ } of districts) {
        if (shown.some(({ place }) => place.label === name)) continue;
        if (this.zoom === 1 && (maxX - minX) * scale < 55) continue;
        const half = ctx.measureText(name).width / 2 + 3;
        const middle = mapX((minX + maxX) / 2);
        const x = narrow && middle > 0 && middle < width ? Math.max(half, Math.min(width - half, middle)) : middle;
        const z = mapZ(minZ) + 16;
        const label = { x, z, text: name, west: mapX(minX), east: mapX(maxX), left: x - half, right: x + half, top: z - 12, bottom: z + 4 };
        // names that would collide with another district's wait for a zoom-in
        if (!overlaps(names, label)) names.push(label);
      }
      const settled = names.filter((l) => clear(l) && fits(l));
      taken.push(...settled);
      // the others move to the nearest spot in or right beside their district where nothing covers them
      for (const l of names) {
        if (settled.includes(l)) continue;
        const spots = NAME_SHIFTS.map(([dx, dz]) => ({ ...l, x: l.x + dx, z: l.z + dz, left: l.left + dx, right: l.right + dx, top: l.top + dz, bottom: l.bottom + dz }))
          .filter((s) => fits(s) && (s.x === l.x || (s.x > l.west - 30 && s.x < l.east + 30)));
        // small map: a name with icons on top of it can't be read, so it waits for a zoom-in
        const spot = spots.find(clear);
        if (!spot) continue;
        taken.push(spot);
        settled.push(spot);
      }
      districtNames.push(...settled.map(({ text, x, z }) => ({ name: text, x, z })));
      // exit bridge status, as the paper map had it
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const { bridge, x, y } of gates) {
        const closed = closedBridges.includes(bridge.id);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#141127';
        // the bridges are too close together for words on a narrow map: a cross on the blocked ones
        const status = scale > 0.35 ? (closed ? 'BLOCKED' : 'OPEN') : closed ? '✕' : '';
        if (status) taken.push({ left: x - 26, right: x + 26, top: y - 10, bottom: y + 4 });
        ctx.strokeText(status, x, y);
        ctx.fillStyle = closed ? '#ef705d' : '#bfe8d4';
        ctx.fillText(status, x, y);
      }
      // place names keep off the route and your arrow
      for (const { x, y, r } of [...route, { x: mapX(player.x), y: mapZ(player.z), r: 7 }]) taken.push({ left: x - r, right: x + r, top: y - r, bottom: y + r });
      this.drawPlaces(shown, width, taken, waypoint, wayNames, layer);
      ctx.font = narrow ? '600 11px system-ui, sans-serif' : '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.fillStyle = layer === 'tunnels' ? 'rgba(249,243,230,0.28)' : '#f9f3e6';
      ctx.strokeStyle = layer === 'tunnels' ? 'rgba(18,12,28,0.4)' : '#202524';
      for (const { name, x, z } of districtNames) {
        ctx.strokeText(name, x, z);
        ctx.fillText(name, x, z);
      }
    } else {
      taken.push({ left: 0, right: 24, top: 0, bottom: 24 });
    }
    if (!this.open) this.drawPlaces(shown, width, taken, waypoint, new Map(), layer);
    if (layer === 'surface' && (this.open || (!vans && !airborne))) this.drawStreetNames(mapX, mapZ, taken);

    if (layer === 'tunnels' || (!this.open && below)) {
      drawLevel(ctx, width, this.open, below ? 'IN THE TUNNELS' : 'TUNNEL LAYER');
    }
    if (!this.open) {
      // north marker for the corner map
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#141127';
      ctx.strokeText('N', 12, 16);
      ctx.fillStyle = '#faf5ff';
      ctx.fillText('N', 12, 16);
    }

    if (vans) {
      ctx.save();
      ctx.font = 'bold 25px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labels: { x: number; y: number }[] = [];
      for (const van of vans) {
        const x = mapX(van.pos.x), y = mapZ(van.pos.z);
        // Keep the pin at its true position when several vans share a yard.
        let labelY = y;
        const step = y > height / 2 ? -40 : 40;
        while (labels.some(label => Math.hypot(label.x - x, label.y - labelY) < 39)) labelY += step;
        labels.push({ x, y: labelY });
        if (y !== labelY) {
          ctx.strokeStyle = '#ffcb56';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, labelY);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffcb56';
        ctx.strokeStyle = '#10232c';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, labelY, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#10232c';
        ctx.fillText(String(van.slot), x, labelY);
      }
      ctx.restore();
    }
    this.drawCrew(mapX, mapZ, width, height, taken, { x: mapX(player.x), y: mapZ(player.z) });
    // player arrow: points where you face. Forward is (sin yaw, cos yaw) in x/z, so yaw 0 faces +z (south, down
    // the map); the arrow is drawn pointing down and turned by -yaw.
    this.drawArrow(mapX(player.x), mapZ(player.z), yaw, '#61f6fb', 1.45);
  }

  private drawArrow(x: number, y: number, yaw: number, color: string, size = 1): void {
    const ctx = this.context;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-yaw);
    ctx.scale(size, size);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#141127';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-5.5, -6);
    ctx.lineTo(0, -3);
    ctx.lineTo(5.5, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** Friends as arrows in their own colour, and the spots they pinned. The corner map keeps far ones at its edge. */
  private drawCrew(mapX: (x: number) => number, mapZ: (z: number) => number, width: number, height: number, taken: Rect[],
    me: { x: number; y: number }): void {
    const ctx = this.context;
    const spot = (p: { x: number; z: number }, inset: number) => {
      const at = clampToEdge(mapX(p.x), mapZ(p.z), width, height, inset);
      return this.open && at.off ? null : at;
    };
    // the crew's quick calls stand off any arrow, so neither hides the other; name tags keep clear of them and of your arrow (#775)
    const size = this.open ? 0.9 : 0.85;
    const friends = this.crew.flatMap(({ pos }) => spot(pos, 16) ?? []);
    const pings = this.placePings(spot, me, size, friends, { width, height });
    for (const { mark } of pings) taken.push({ left: mark.x - 16 * size, top: mark.y - 16 * size, right: mark.x + 16 * size, bottom: mark.y + 16 * size });
    taken.push({ left: me.x - 11, top: me.y - 11, right: me.x + 11, bottom: me.y + 11 });
    ctx.strokeStyle = '#141127';
    ctx.lineWidth = 2;
    for (const { pos, yaw, label, color } of this.crew) {
      const at = spot(pos, 16);
      if (!at) continue;
      // a name tag in their colour, beside the arrow wherever it covers the least
      ctx.font = '700 12px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 10, h = 16;
      const tag = (left: number, top: number): Rect => ({ left, top, right: left + w, bottom: top + h });
      const around = [
        tag(at.x - w / 2, at.y + 13), tag(at.x - w / 2, at.y - 13 - h), tag(at.x + 13, at.y - h / 2), tag(at.x - 13 - w, at.y - h / 2),
        tag(at.x + 13, at.y + 13), tag(at.x - 13 - w, at.y + 13), tag(at.x + 13, at.y - 13 - h), tag(at.x - 13 - w, at.y - 13 - h),
        // no room beside it: further out, on a line
        tag(at.x - w / 2, at.y + 32), tag(at.x - w / 2, at.y - 32 - h), tag(at.x - w / 2, at.y + 52), tag(at.x - w / 2, at.y - 52 - h),
      ].filter((t) => t.left >= 2 && t.top >= 2 && t.right <= width - 2 && t.bottom <= height - 2);
      const best = around.find((t) => !overlaps(taken, t)) ?? around[0];
      if (best) {
        ctx.beginPath();
        ctx.moveTo(at.x, at.y);
        ctx.lineTo((best.left + best.right) / 2, (best.top + best.bottom) / 2);
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.strokeStyle = '#141127';
      }
      this.drawArrow(at.x, at.y, yaw, color, this.open ? 1.6 : 1.3);
      if (!best) continue;
      taken.push(best);
      ctx.beginPath();
      ctx.rect(best.left, best.top, w, h);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = '#141127';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(label, best.left + 5, best.top + 12.5);
    }
    for (const { ping, at, mark } of pings) {
      const fade = Math.max(0, Math.min(1, (PING_SEC - ping.age) / 1.5));
      drawCrewPing(ctx, ping.call, ping.color, mark.x, mark.y, ping.age, fade, size, mark.lifted ? at : undefined);
    }
    // pins last, so nobody's arrow hides them
    for (const { pin, color, label } of this.crew) {
      const at = pin && spot(pin, 30);
      if (!at) continue;
      // whose pin it is, above its head, or beside it where that is taken
      ctx.font = `700 ${this.open ? 12 : 11}px system-ui, sans-serif`;
      const w = ctx.measureText(label).width + 8, h = this.open ? 16 : 14;
      const tag = (left: number, top: number): Rect => ({ left, top, right: left + w, bottom: top + h });
      const head = at.y - 17;
      const around = [
        tag(at.x - w / 2, head - 11 - h), tag(at.x + 10, head - h / 2), tag(at.x - 10 - w, head - h / 2), tag(at.x - w / 2, at.y + 3),
        tag(at.x + 10, head - 12 - h), tag(at.x - 10 - w, head - 12 - h), tag(at.x + 10, at.y + 3), tag(at.x - 10 - w, at.y + 3),
        // no room beside it: further out, on a line to the pin
        tag(at.x - w / 2, head - 30 - h), tag(at.x - w / 2, at.y + 22), tag(at.x + 30, head - h / 2), tag(at.x - 30 - w, head - h / 2),
        tag(at.x - w / 2, head - 50 - h), tag(at.x - w / 2, at.y + 42),
      ].filter((t) => t.left >= 2 && t.top >= 2 && t.right <= width - 2 && t.bottom <= height - 2);
      // a tag further out has a line to its pin, and that line should not run through other text either
      // (text the pin itself already sits on can't be helped)
      const far = (t: Rect) => Math.hypot((t.left + t.right) / 2 - at.x, (t.top + t.bottom) / 2 - head) > w / 2 + 16;
      const lineClear = (t: Rect) => !far(t) || !taken.some((r) => !(at.x > r.left && at.x < r.right && head > r.top && head < r.bottom) && segmentHitsRect(at.x, head, (t.left + t.right) / 2, (t.top + t.bottom) / 2, r));
      const best = around.find((t) => !overlaps(taken, t) && lineClear(t)) ?? around.find((t) => !overlaps(taken, t)) ?? around[0];
      taken.push({ left: at.x - 9, right: at.x + 9, top: head - 9, bottom: at.y });
      if (best) {
        taken.push(best);
        const cx = (best.left + best.right) / 2, cy = (best.top + best.bottom) / 2;
        if (far(best)) {
          ctx.beginPath();
          ctx.moveTo(at.x, head);
          ctx.lineTo(cx, cy);
          ctx.strokeStyle = color;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.rect(best.left, best.top, w, h);
        ctx.fillStyle = '#141127';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.strokeStyle = '#141127';
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(label, best.left + 4, best.bottom - (this.open ? 3.5 : 3));
      }
      // a map pin with its tip on the spot
      ctx.beginPath();
      ctx.arc(at.x, at.y - 17, 8.5, Math.PI * 0.85, Math.PI * 2.15);
      ctx.lineTo(at.x, at.y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(at.x, at.y - 17, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#141127';
      ctx.fill();
    }
  }

  /** Where each of the crew's quick calls goes on the map (#775): on its spot, unless that would cover your own arrow, a friend's arrow or another call */
  private placePings(spot: (p: { x: number; z: number }, inset: number) => { x: number; y: number } | null, me: { x: number; y: number },
    size: number, friends: readonly { x: number; y: number }[], map: { width: number; height: number }): { ping: CrewPing; at: { x: number; y: number }; mark: ReturnType<typeof pingSpot> }[] {
    const out: { ping: CrewPing; at: { x: number; y: number }; mark: ReturnType<typeof pingSpot> }[] = [];
    for (const ping of this.crewPings) {
      const at = spot(ping.at, this.open ? 18 : PING_EDGE_PX * size);
      if (at) out.push({ ping, at, mark: pingSpot(at, me, size, [...friends, ...out.map((o) => o.mark)], map) });
    }
    return out;
  }

  /** Points along the route, so badges and names leave it clear to follow. */
  private routeSpots(mapX: (x: number) => number, mapZ: (z: number) => number, player: Vec3, waypoint: Waypoint): Spot[] {
    const curb = gpsCurbPoint(this.city, waypoint);
    const line = [player, ...trimRoute(this.route, gpsExit(this.city, player) ? null : player, curb), curb, waypoint].map((p) => ({ x: mapX(p.x), y: mapZ(p.z) }));
    return line.slice(1).flatMap((b, i) => {
      const a = line[i], steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6);
      return Array.from({ length: steps }, (_, s) => ({ x: a.x + (b.x - a.x) * s / steps, y: a.y + (b.y - a.y) * s / steps, r: 2 }));
    });
  }

  /** Finds a spot for each of your own markers. One that would cover something else stands beside it, on a line to its place. */
  private placeOwn(mapX: (x: number) => number, mapZ: (z: number) => number, width: number, height: number,
    marks: Spot[], player: Vec3, waypoint: Waypoint | null): void {
    // the corner map shrinks with the window, so its badges grow to stay readable
    const r = this.open ? (width < FULL_MAP_MIN_W ? 7 : 9) : 9 * Math.min(1.7, CORNER_CSS_MAX / Math.max(112, Math.min(CORNER_CSS_MAX, window.innerWidth * 0.17)));
    const me = { x: mapX(player.x), y: mapZ(player.z), r: 7 };
    const spots = [...marks, me];
    if (waypoint) {
      const at = clampToEdge(mapX(waypoint.x), mapZ(waypoint.z), width, height, 14);
      if (!at.off) spots.push({ ...at, r: this.open ? 10 : 6 });
      else if (!this.open) spots.push({ ...at, r: 26 }); // its edge arrow and distance
    }
    // the pinned one goes first and stays on its place: the route ends there
    for (const marker of [...this.own].sort((a, b) => Number(isPinned(b, waypoint)) - Number(isPinned(a, waypoint)))) {
      let x = mapX(marker.x), y = mapZ(marker.z);
      // goods on a clock stay on the corner map's edge, so you always see which way and how long
      if (marker.kind === 'seized' && !this.open) ({ x, y } = clampToEdge(x, y, width, height, r + 14));
      if (x < 0 || y < 0 || x > width || y > height) continue;
      const jobStop = marker.kind === 'pickup' || marker.kind === 'dropoff' || marker.kind === 'seized' || marker.kind === 'cab';
      if (!this.open && !jobStop) {
        if (Math.hypot(x - me.x, y - me.y) < me.r + r) continue; // you're standing at it
        if (this.scale < 0.5 && marker.kind !== 'hideout') continue; // up in a plane: only the big things
      }
      const at = isPinned(marker, waypoint) ? { x, y, r } : freeSpot(x, y, r, spots, width, height);
      spots.push(at);
      this.ownHits.push({ marker, at, x, y });
    }
  }

  private drawOwn(waypoint: Waypoint | null): void {
    const ctx = this.context;
    for (const { at, x, y } of this.ownHits) {
      if (at.x === x && at.y === y) continue;
      for (const [color, line, dot] of [['#141127', 4, 3.5], ['#faf5ff', 1.8, 2.2]] as const) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(at.x, at.y);
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineWidth = line;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, dot, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const { marker, at } of this.ownHits) {
      if (isPinned(marker, waypoint)) {
        ctx.beginPath();
        ctx.arc(at.x, at.y, at.r + 4, 0, Math.PI * 2);
        ctx.fillStyle = '#ff5892';
        ctx.strokeStyle = '#141127';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
      drawOwnIcon(ctx, marker.kind, at.x, at.y, at.r);
      if (marker.note) {
        ctx.font = `800 ${Math.round(at.r * 1.25)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineWidth = 4;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#141127';
        ctx.strokeText(marker.note, at.x, at.y + at.r + 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(marker.note, at.x, at.y + at.r + 2);
      }
    }
  }

  private drawInteriorMap(bldg: BuildingDef, player: Vec3, yaw: number, width: number, height: number): void {
    const ctx = this.context;
    const interior = bldg.interior!;
    ctx.fillStyle = '#110c1c';
    ctx.fillRect(0, 0, width, height);

    // Subtle blueprint grid in background
    ctx.strokeStyle = 'rgba(130, 110, 175, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < width; gx += 32) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, height); ctx.stroke();
    }
    for (let gy = 0; gy < height; gy += 32) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(width, gy); ctx.stroke();
    }

    const padX = 72;
    const padTop = 76;
    const padBottom = 56;
    const scale = Math.min((width - padX * 2) / Math.max(1, bldg.width), (height - padTop - padBottom) / Math.max(1, bldg.depth));
    const cx = width / 2;
    const cy = padTop + (height - padTop - padBottom) / 2;
    const mapX = (x: number) => cx + (x - bldg.x) * scale;
    const mapZ = (z: number) => cy + (z - bldg.z) * scale;
    const left = mapX(bldg.x - bldg.width / 2);
    const top = mapZ(bldg.z - bldg.depth / 2);
    const bw = bldg.width * scale;
    const bh = bldg.depth * scale;

    // Floor fill (derived from building interior floorColor)
    ctx.fillStyle = `#${interior.floorColor.toString(16).padStart(6, '0')}`;
    ctx.fillRect(left, top, bw, bh);
    // Blueprint tint overlay so player arrow & POI icons always pop
    ctx.fillStyle = 'rgba(28, 22, 42, 0.42)';
    ctx.fillRect(left, top, bw, bh);

    // Subtle 2 m room grid on revealed floor
    const spec = this.interiorFog.gridSpec(bldg);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let col = 0; col <= spec.cols; col++) {
      const gx = Math.min(left + bw, mapX(spec.minX + col * spec.cellSize));
      ctx.beginPath(); ctx.moveTo(gx, top); ctx.lineTo(gx, top + bh); ctx.stroke();
    }
    for (let row = 0; row <= spec.rows; row++) {
      const gz = Math.min(top + bh, mapZ(spec.minZ + row * spec.cellSize));
      ctx.beginPath(); ctx.moveTo(left, gz); ctx.lineTo(left + bw, gz); ctx.stroke();
    }

    // Interior walls & furniture props inside this building floor, hidden under fog-of-war until explored (#713)
    for (const prop of this.city.props) {
      if (Math.abs(prop.x - bldg.x) > bldg.width / 2 || Math.abs(prop.z - bldg.z) > bldg.depth / 2) continue;
      if (prop.baseY < bldg.baseY - 0.5 || prop.baseY >= bldg.baseY + 4) continue;
      const pw = Math.max(2, prop.width * scale);
      const pd = Math.max(2, prop.depth * scale);
      ctx.save();
      ctx.translate(mapX(prop.x), mapZ(prop.z));
      ctx.rotate(-prop.yaw);
      if (prop.kind === 'partition') {
        ctx.fillStyle = '#c8bfe8';
        ctx.strokeStyle = '#202524';
        ctx.lineWidth = 1;
        ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
        ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
      } else {
        ctx.fillStyle = 'rgba(155, 146, 185, 0.58)';
        ctx.strokeStyle = '#9b92b9';
        ctx.lineWidth = 1;
        ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
        ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
      }
      ctx.restore();
    }

    // Heist nodes inside the building footprint, revealed only once explored
    for (const node of this.city.heistNodes) {
      if (Math.abs(node.x - bldg.x) > bldg.width / 2 || Math.abs(node.z - bldg.z) > bldg.depth / 2) continue;
      if (!this.interiorFog.isWorldPointRevealed(bldg, node.x, node.z)) continue;
      const nx = mapX(node.x), ny = mapZ(node.z);
      ctx.fillStyle = '#f08a3c';
      ctx.strokeStyle = '#202524';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nx, ny - 8);
      ctx.lineTo(nx - 7, ny + 6);
      ctx.lineTo(nx + 7, ny + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f9f3e6';
      ctx.strokeStyle = '#120a1f';
      ctx.lineWidth = 3;
      ctx.strokeText(node.name, nx, ny + 20);
      ctx.fillText(node.name, nx, ny + 20);
    }

    // Fog-of-war shroud over unrevealed grid cells
    ctx.fillStyle = 'rgba(11, 8, 20, 0.94)';
    ctx.strokeStyle = 'rgba(120, 100, 160, 0.14)';
    ctx.lineWidth = 1;
    for (let row = 0; row < spec.rows; row++) {
      const y0 = Math.max(top, mapZ(spec.minZ + row * spec.cellSize));
      const y1 = Math.min(top + bh, mapZ(spec.minZ + (row + 1) * spec.cellSize));
      for (let col = 0; col < spec.cols; col++) {
        if (this.interiorFog.isRevealed(bldg, col, row)) continue;
        const x0 = Math.max(left, mapX(spec.minX + col * spec.cellSize));
        const x1 = Math.min(left + bw, mapX(spec.minX + (col + 1) * spec.cellSize));
        ctx.fillRect(x0, y0, x1 - x0 + 0.5, y1 - y0 + 0.5);
        ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      }
    }

    // Perimeter walls with doorway openings
    const doors = new Set<DoorSide>([interior.doorSide]);
    if (interior.secondaryDoorSide) doors.add(interior.secondaryDoorSide);
    if (interior.additionalDoorSides) for (const d of interior.additionalDoorSides) doors.add(d);
    const wallPx = Math.max(5, Math.min(12, interior.wallThickness * scale));
    const drawWall = (side: DoorSide) => {
      const hasDoor = doors.has(side);
      const offset = (interior.doorOffsets?.[side] ?? 0) * scale;
      const doorW = (interior.doorSizes?.[side]?.width ?? interior.doorWidth) * scale;
      ctx.fillStyle = '#d6cff0';
      if (side === 'north' || side === 'south') {
        const wy = side === 'north' ? top - wallPx / 2 : top + bh - wallPx / 2;
        if (!hasDoor) { ctx.fillRect(left - wallPx / 2, wy, bw + wallPx, wallPx); return; }
        const gapMid = left + bw / 2 + offset;
        const g0 = Math.max(left, gapMid - doorW / 2);
        const g1 = Math.min(left + bw, gapMid + doorW / 2);
        if (g0 > left) ctx.fillRect(left - wallPx / 2, wy, g0 - left + wallPx / 2, wallPx);
        if (g1 < left + bw) ctx.fillRect(g1, wy, left + bw - g1 + wallPx / 2, wallPx);
        ctx.fillStyle = '#6ee7a8';
        ctx.fillRect(g0, wy + wallPx * 0.2, g1 - g0, wallPx * 0.6);
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DOOR', (g0 + g1) / 2, side === 'north' ? wy - 8 : wy + wallPx + 14);
      } else {
        const wx = side === 'west' ? left - wallPx / 2 : left + bw - wallPx / 2;
        if (!hasDoor) { ctx.fillRect(wx, top - wallPx / 2, wallPx, bh + wallPx); return; }
        const gapMid = top + bh / 2 + offset;
        const g0 = Math.max(top, gapMid - doorW / 2);
        const g1 = Math.min(top + bh, gapMid + doorW / 2);
        if (g0 > top) ctx.fillRect(wx, top - wallPx / 2, wallPx, g0 - top + wallPx / 2);
        if (g1 < top + bh) ctx.fillRect(wx, g1, wallPx, top + bh - g1 + wallPx / 2);
        ctx.fillStyle = '#6ee7a8';
        ctx.fillRect(wx + wallPx * 0.2, g0, wallPx * 0.6, g1 - g0);
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = side === 'west' ? 'right' : 'left';
        ctx.fillText('DOOR', side === 'west' ? wx - 8 : wx + wallPx + 8, (g0 + g1) / 2 + 4);
      }
    };
    drawWall('north');
    drawWall('south');
    drawWall('west');
    drawWall('east');

    // Player arrow
    this.drawArrow(mapX(player.x), mapZ(player.z), yaw, '#f9f3e6', 1.4);

    // Header badge
    const pct = Math.round(this.interiorFog.exploredFraction(bldg) * 100);
    const title = `${bldg.name.toUpperCase()} — ${pct}% EXPLORED`;
    ctx.save();
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(title).width + 24;
    ctx.fillStyle = 'rgba(255, 209, 91, 0.94)';
    ctx.fillRect(width / 2 - tw / 2, 16, tw, 28);
    ctx.fillStyle = '#120a1f';
    ctx.fillText(title, width / 2, 30);
    ctx.restore();
  }

  private drawStreetNames(mapX: (x: number) => number, mapZ: (z: number) => number, taken: Rect[]): void {
    if (this.open && this.zoom === 1) return;
    const ctx = this.context;
    const { width, height } = ctx.canvas;
    const names = new Set<string>();
    ctx.save();
    ctx.font = '700 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#211936';
    ctx.lineWidth = 3;
    ctx.fillStyle = '#f6efff';
    for (const road of this.city.roads) {
      if (!road.name || names.has(road.name) || road.shape === 'circle') continue;
      const vertical = road.depth > road.width;
      const breadth = Math.min(road.width, road.depth);
      if (breadth * this.scale < 12 || (breadth < 15 && this.zoom < 3)) continue;
      const across = vertical ? mapX(road.x) : mapZ(road.z);
      if (across < 9 || across > (vertical ? width : height) - 9) continue;
      const mid = vertical ? mapZ(road.z) : mapX(road.x);
      const half = Math.max(road.depth, road.width) * this.scale / 2;
      const lo = Math.max(mid - half, 0), hi = Math.min(mid + half, vertical ? height : width);
      if (hi - lo < 48) continue;
      const label = road.name.toUpperCase();
      const length = ctx.measureText(label).width / 2 + 5;
      if (hi - lo < length * 2) continue;
      for (const weight of [0.5, 0, 1, 0.25, 0.75]) {
        const along = lo + length + weight * (hi - lo - 2 * length);
        const x = vertical ? across : along, y = vertical ? along : across;
        const dx = vertical ? 8 : length, dy = vertical ? length : 8;
        const bounds = { left: x - dx, right: x + dx, top: y - dy, bottom: y + dy };
        if (overlaps(taken, bounds)) continue;
        taken.push(bounds);
        names.add(road.name);
        ctx.save();
        ctx.translate(x, y);
        if (vertical) ctx.rotate(-Math.PI / 2);
        ctx.strokeText(label, 0, 0);
        ctx.fillText(label, 0, 0);
        ctx.restore();
        break;
      }
    }
    ctx.restore();
  }

  private shownPlaces(mapX: (x: number) => number, mapZ: (z: number) => number, width: number, height: number, layer: MapLayer, waypoint: Waypoint | null): ShownPlace[] {
    const shown: ShownPlace[] = [];
    const level = this.open ? this.zoom : this.scale < 0.65 ? 1 : this.zoom + 1;
    for (const place of this.places) {
      const x = mapX(place.x), y = mapZ(place.z);
      if (x < 0 || x > width || y < 0 || y > height) continue;
      if (!this.open && place.kind === 'tunnel') continue; // already drawn with vehicle clearance on the corner map
      if (this.own.some(m => Math.hypot(m.x - place.x, m.z - place.z) < 1)) continue;
      const pinned = isPinned(place, waypoint);
      const match = this.directory.matchesFilter(place);
      if (!pinned && match === undefined && detailLevel(place.kind) > level) continue;
      if (this.open && !shouldShowPlace(place.kind, this.zoom, layer, pinned, match)) continue;
      if (pinned || place.kind === 'tunnel') shown.unshift({ place, x, y });
      else shown.push({ place, x, y });
    }
    // Nearby search results (e.g. pier and bank fishing) must both remain selectable.
    if (this.open && this.directory.filtered) return shown;
    const spaced: ShownPlace[] = [];
    for (const p of shown) {
      if (!spaced.some(q => Math.hypot(q.x - p.x, q.y - p.y) < (this.open ? 21 : 18))) spaced.push(p);
    }
    return spaced;
  }

  private drawPlaces(shown: ShownPlace[], width: number, taken: Rect[], waypoint: Waypoint | null, wayNames: ReadonlyMap<GpsPlace, Rect>, layer: MapLayer): void {
    const ctx = this.context;
    for (const { place, x, y } of shown) {
      const r = this.open ? 10 : 8;
      drawBadge(ctx, place.kind, x, y, r);
      taken.push({ left: x - r, right: x + r, top: y - r, bottom: y + r });
    }
    this.drawOwn(waypoint);
    if (!this.open) return;
    // Personal labels get first choice of the space to either side of a badge.
    // (zooming in reveals the rest)
    ctx.font = PLACE_FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const names = [
      ...this.ownHits.map(({ marker, at }) => ({ place: marker, x: at.x, y: at.y, gap: at.r + (isPinned(marker, waypoint) ? 7 : 3) })),
      ...shown.filter(s => shouldShowPlaceLabel(s.place.kind, this.zoom, layer, false) || wayNames.has(s.place) || isPinned(s.place, waypoint)).map((s) => ({ ...s, gap: 16 })),
    ];
    for (const { place, x, y, gap } of names) {
      const w = ctx.measureText(place.label).width;
      const right = { left: x + gap, right: x + gap + w, top: y - 6, bottom: y + 6 };
      const left = { left: x - gap - w, right: x - gap, top: y - 6, bottom: y + 6 };
      const label = wayNames.get(place as GpsPlace) ?? [right, left].find(r => r.left >= 4 && r.right <= width - 4 &&
        r.top >= 2 && r.bottom <= ctx.canvas.height - 2 && !overlaps(taken, {
          left: r.left - 4, right: r.right + 4, top: r.top - 2, bottom: r.bottom + 2,
        }));
      if (!label) continue;
      taken.push({ ...label, left: label.left - 4, right: label.right + 4 });
      // a name that had to go further off has a line back to its marker
      if (label.top > y + 14 || label.bottom < y - 14) {
        ctx.beginPath();
        ctx.moveTo(x, label.top > y ? y + 6 : y - 7);
        ctx.lineTo(Math.max(label.left + 4, Math.min(label.right - 4, x)), label.top > y ? label.top : label.bottom);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#faf5ff';
        ctx.stroke();
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#141127';
      ctx.strokeText(place.label, label.left, label.top + 10);
      ctx.fillStyle = '#faf5ff';
      ctx.fillText(place.label, label.left, label.top + 10);
    }
  }
}
