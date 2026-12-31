import { WRECKER_YARD_NAME } from '../data/wreckerYard';
import { TUNNEL_COLOR } from './gpsTunnels';
import type { CityConfig } from '../data/types';
import { HIDEOUT_AREAS } from '../data/hideoutAreas';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { GpsPlace, Waypoint } from './gpsMinimap';
import type { CrewDestination } from './crewMarkers';

// Color, directory title and line art in a 16-unit square. The icon survives even at corner-map size.
export const GPS_KEYS = {
  tunnel: [TUNNEL_COLOR, 'Tunnel entrances', 'M-6 5V0A6 6 0 0 1 6 0V5ZM-3 5V0A3 3 0 0 1 3 0V5'],
  cracker: ['#f4efe2', 'The Cracker', 'M-5 0H5V7H-5ZM-3 0V-3A3 3 0 0 1 3 -3V0M0 3V5'],
  heist: ['#ff759f', 'Big scores', 'M-7 -2L-4 -6H4L7 -2L0 6Z M-7 -2H7 M-3 -2L0 6L3 -2'],
  front: ['#61f6fb', 'Front businesses', 'M-5 0V6H5V0M-7 0H7L5 -5H-5ZM-1 6V2H2V6'],
  freight: ['#ffcb5c', 'Freight & work', 'M-7 -4H1V3H-7ZM1 -2H5L7 1V3H1M-5 5H-3M4 5H5'],
  fishing: ['#6bebbc', 'Fishing', 'M-6 0Q0 -8 5 0Q0 8 -6 0L-7 -4V4ZM2 0H3'],
  stunt: ['#cd9fff', 'Stunt jumps', 'M-7 5L5 -1V5ZM0 -3L6 -7M2 -7H6V-3'],
  air: ['#a0c5ff', 'Airfields & hangars', 'M0 -7V7M-7 2L0 -2L7 2M-3 6L0 5L3 6'],
  taxi: ['#ffe871', 'Taxi stops', 'M-6 4V-1L-4 -5H4L6 -1V4H-6ZM-6 -1H6M-4 2H-3M3 2H4'],
  shops: ['#ffb98a', 'Shops & services', 'M-6 -3H6V6H-6ZM-3 -1V-4Q0 -9 3 -4V-1'],
  leisure: ['#ddaaff', 'Local landmarks', 'M0 -7L2 -2L7 -2L3 1L4 6L0 3L-4 6L-3 1L-7 -2L-2 -2Z'],
  civic: ['#99b8ff', 'Civic', 'M0 -6L6 -4V0Q6 4 0 7Q-6 4 -6 0V-4Z'],
  loan_shark: ['#ff8c84', 'Loan shark', 'M0 -7V7M4 -4H-2C-6 -4 -6 0 0 0S6 4 2 4H-4'],
  hideout: ['#74fff1', 'Hideout', 'M-7 0L0 -6L7 0M-5 -1V6H5V-1M-1 6V2H1V6'],
  property: ['#74fff1', 'Hideout areas', 'M-7 0L0 -6L7 0M-5 -1V6H5V-1M-1 6V2H1V6'],
} as const;
export type PlaceKind = keyof typeof GPS_KEYS;

export function morePlaces(city: CityConfig): GpsPlace[] {
  const places: GpsPlace[] = [];
  function at(id: string, kind: PlaceKind, label: string) {
    if (!city.placements[id]) return;
    const { x, z } = resolveCityPlacementVec3(city, id);
    places.push({ kind, label, x, z });
  }
  at('jewelry_counter', 'heist', 'Harbor Gem Exchange');
  at('gallery_counter', 'heist', 'Tideline Art Gallery');
  at('casino_counter', 'heist', 'Pierlight Casino');
  at('depot_counter', 'heist', 'Harborline Armored Transport');
  at('lockup_counter', 'heist', 'Evidence Lockup');
  at('wrecker_yard_counter', 'freight', WRECKER_YARD_NAME);
  at('police_hq_front', 'civic', 'Metro Police Precinct');
  at('prison_front', 'civic', 'Harbor County Prison');
  at('works_kicker', 'stunt', 'Ring Street Kicker');
  for (const area of HIDEOUT_AREAS) {
    const entry = city.sites.find(s => s.id === area.id + '_unit_1')?.nodes.front_entry;
    if (entry) places.push({ kind: 'property', label: area.name, x: entry.x, z: entry.z });
  }
  for (const id of Object.keys(city.placements)) {
    const match = /^private_hangar_(\d+)_office$/.exec(id);
    if (match) at(id, 'air', 'Private Hangar ' + match[1]);
  }
  for (const { name, x, z } of city.landingStrips ?? []) places.push({ kind: 'air', label: name, x, z });
  for (const { name, x, z, kind } of city.freightNodes) {
    if (kind === 'taxi_stand') places.push({ kind: 'taxi', label: name, x, z });
  }
  for (const { id, name, x, z } of city.ramps) {
    if (id === 'ramp_plaza' || id === 'ramp_midtown_gap') places.push({ kind: 'stunt', label: name, x, z });
  }
  // Use the public door for walk-ins. Non-enterable landmarks use their existing building footprint.
  const landmarks = new Set(['exchange_arcade', 'exchange_cinema', 'exchange_records', 'tideline_cafe', 'exchange_video']);
  for (const b of city.buildings) {
    const site = city.sites.find(s => s.id === b.id);
    const door = site?.nodes.front_entry;
    if (landmarks.has(b.id)) places.push({ kind: 'leisure', label: b.name, x: b.x, z: b.z });
    else if (door && (site.nodes.till || b.id === 'bldg_fence')) {
      places.push({ kind: 'shops', label: b.name, x: door.x, z: door.z });
    }
  }
  return places;
}

export function detailLevel(kind: PlaceKind): number {
  if (kind === 'tunnel' || kind === 'cracker' || kind === 'heist' || kind === 'air' || kind === 'hideout') return 1;
  return kind === 'shops' || kind === 'taxi' || kind === 'leisure' ? 3 : 2;
}

const paths = new Map<PlaceKind, Path2D>();
export function drawBadge(ctx: CanvasRenderingContext2D, kind: PlaceKind, x: number, y: number, radius: number) {
  const [color, , d] = GPS_KEYS[kind];
  if (!paths.has(kind)) paths.set(kind, new Path2D(d));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius / 10, radius / 10);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.lineWidth = 1.9;
  ctx.strokeStyle = '#120f27';
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.stroke(paths.get(kind)!);
  ctx.restore();
}

/** A friend's row: a map pin in their colour, like the one on the map */
function drawCrewBadge(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, radius: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius / 10, radius / 10);
  ctx.lineWidth = 1.9;
  ctx.strokeStyle = '#120f27';
  ctx.beginPath();
  ctx.arc(0, -3, 6.5, Math.PI * 0.85, Math.PI * 2.15);
  ctx.lineTo(0, 9);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -3, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = '#120f27';
  ctx.fill();
  ctx.restore();
}

export class GpsDirectory {
  readonly root = document.createElement('aside');
  private readonly input = document.createElement('input');
  private readonly results = document.createElement('div');
  private readonly destination = document.createElement('strong');
  private kind?: PlaceKind | 'crew';
  private matches?: Set<GpsPlace>;
  private crew: readonly CrewDestination[] = [];
  private crewKey = '';

  constructor(private places: GpsPlace[], private select: (p: Waypoint) => void) {
    this.root.className = 'gps-directory';
    this.root.innerHTML = '<small>NEON GRID　/　86</small><h2>HARBOR CITY</h2>';
    this.input.type = 'search';
    this.input.className = 'gps-search';
    this.input.placeholder = 'Find a destination';
    this.input.setAttribute('aria-label', this.input.placeholder);
    this.results.className = 'gps-results';
    this.root.append(this.destination, this.input, this.results);
    this.input.oninput = () => { this.kind = undefined; this.refresh(); };
    this.input.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.results.querySelector('button')?.click();
      }
    };
    this.refresh();
  }

  setPlaces(places: GpsPlace[]) {
    this.places = places;
    this.refresh();
  }

  sync(pin: Waypoint | null) {
    const text = pin?.label || 'Choose a destination';
    if (this.destination.textContent !== text) this.destination.textContent = text;
  }

  /** Friends' pins and where friends are (#398). The list is rebuilt only when someone joins, leaves or pins. */
  setCrew(crew: readonly CrewDestination[]) {
    this.crew = crew;
    const key = crew.map(c => c.label + c.color).join('|');
    if (key === this.crewKey) return;
    this.crewKey = key;
    if (!crew.length && this.kind === 'crew') this.kind = undefined;
    this.refresh();
  }

  get filtered(): boolean {
    return this.matches !== undefined;
  }

  matchesFilter(p: GpsPlace): boolean | undefined {
    return this.matches?.has(p);
  }

  reset() {
    this.input.value = '';
    this.kind = undefined;
    this.refresh();
  }

  private refresh() {
    const query = this.input.value.trim().toLowerCase();
    this.results.replaceChildren();
    const row = (label: string, action: () => void, kind?: PlaceKind | string) => {
      const el = document.createElement('button');
      el.type = 'button';
      if (kind) {
        const icon = document.createElement('canvas');
        icon.width = icon.height = 40;
        if (kind in GPS_KEYS) drawBadge(icon.getContext('2d')!, kind as PlaceKind, 20, 20, 18);
        else drawCrewBadge(icon.getContext('2d')!, kind, 20, 20, 18);
        el.append(icon);
      }
      el.append(label);
      el.onclick = action;
      this.results.append(el);
    };
    // the latest spot for that name: friends move after the list is drawn
    const goTo = (label: string) => () => {
      const c = this.crew.find(c => c.label === label);
      this.input.blur();
      if (c) this.select({ label: c.label, x: c.x, z: c.z });
      this.reset();
    };
    if (!this.kind && !query) {
      this.matches = undefined;
      if (this.crew.length) row('Crew', () => {
        this.kind = 'crew';
        this.refresh();
      }, this.crew[0].color);
      for (const kind of Object.keys(GPS_KEYS) as PlaceKind[]) {
        if (this.places.some(p => p.kind === kind)) row(GPS_KEYS[kind][1], () => {
          this.kind = kind;
          this.refresh();
        }, kind);
      }
    } else if (this.kind === 'crew') {
      row('‹ All categories', () => this.reset());
      this.matches = undefined;
      for (const c of this.crew) if (c.label.toLowerCase().includes(query)) row(c.label, goTo(c.label), c.color);
      if (this.results.childElementCount === 1) this.results.append('No matches');
    } else {
      if (this.kind) row('‹ All categories', () => this.reset());
      if (!this.kind) for (const c of this.crew) if ((c.label + ' crew friend').toLowerCase().includes(query)) row(c.label, goTo(c.label), c.color);
      this.matches = new Set(this.places.filter(p => (!this.kind || p.kind === this.kind) &&
        (p.label + ' ' + GPS_KEYS[p.kind][1]).toLowerCase().includes(query)));
      for (const p of this.matches) row(p.label, () => {
        this.input.blur();
        this.select(p);
        this.reset();
      }, p.kind);
      if (this.results.childElementCount === (this.kind ? 1 : 0)) this.results.append('No matches');
    }
    this.results.scrollTop = 0;
  }
}
