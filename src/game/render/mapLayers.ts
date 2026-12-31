import type { BuildingDef } from '../data/types';
import type { GpsPlaceKind } from './gpsMinimap';

/**
 * Pure layer visibility, decluttering, and interior fog-of-war helpers for the [M] GPS map (#677, ADR-011).
 * Kept DOM-free so headless scenarios can test every rule directly.
 */

export type MapLayer = 'surface' | 'tunnels' | 'interior';

export interface LayerOpacities {
  surface: number;
  tunnels: number;
  interior: number;
}

export function layerOpacities(layer: MapLayer): LayerOpacities {
  switch (layer) {
    case 'surface':
      return { surface: 1.0, tunnels: 0.18, interior: 0 };
    case 'tunnels':
      return { surface: 0.22, tunnels: 1.0, interior: 0 };
    case 'interior':
      return { surface: 0.15, tunnels: 0, interior: 1.0 };
  }
}

/** Whether a named place icon should appear at the current zoom and layer. */
export function shouldShowPlace(kind: GpsPlaceKind, zoom: number, layer: MapLayer, pinned: boolean, matchesFilter?: boolean): boolean {
  if (pinned) return true;
  if (layer === 'interior') return false;
  const below = kind === 'tunnel' || kind === 'cracker';
  if (layer === 'tunnels') return below && matchesFilter !== false;
  if (matchesFilter !== undefined) return matchesFilter;
  // Surface layer: declutter overview zoom; reveal secondary details as you zoom in
  if (below) return zoom >= 2.2;
  if (zoom < 1.5 && (kind === 'stunt' || kind === 'fishing')) return false;
  return true;
}

/** Whether a place's text label should be drawn at the current zoom and layer. */
export function shouldShowPlaceLabel(kind: GpsPlaceKind, zoom: number, layer: MapLayer, pinned: boolean): boolean {
  if (pinned) return true;
  if (layer === 'interior') return false;
  if (layer === 'tunnels') return kind === 'tunnel' || kind === 'cracker';
  if (zoom < 1.5) return kind === 'heist' || kind === 'loan_shark';
  return shouldShowPlace(kind, zoom, layer, false);
}

export interface FogGridSpec {
  cols: number;
  rows: number;
  minX: number;
  minZ: number;
  cellSize: number;
}

const FOG_STORAGE_KEY = 'harbor_heat_interior_fog_v1';
export const CELL_SIZE_M = 2.0;
export const DEFAULT_REVEAL_RADIUS_M = 6.5;

function readStoredFog(): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  try {
    if (typeof localStorage === 'undefined') return out;
    const raw = localStorage.getItem(FOG_STORAGE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as Record<string, number[]>;
    if (!parsed || typeof parsed !== 'object') return out;
    for (const [id, cells] of Object.entries(parsed)) {
      if (Array.isArray(cells)) out.set(id, new Set(cells.filter((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0)));
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return out;
}

function writeStoredFog(revealed: Map<string, Set<number>>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const obj: Record<string, number[]> = {};
    for (const [id, set] of revealed.entries()) {
      if (set.size > 0) obj[id] = [...set];
    }
    localStorage.setItem(FOG_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage errors
  }
}

export class InteriorFogMap {
  private readonly revealed: Map<string, Set<number>>;
  private readonly persist: boolean;

  constructor(options: { persist?: boolean } = {}) {
    this.persist = options.persist ?? true;
    this.revealed = this.persist ? readStoredFog() : new Map();
  }

  gridSpec(building: BuildingDef): FogGridSpec {
    const cols = Math.max(1, Math.ceil(building.width / CELL_SIZE_M));
    const rows = Math.max(1, Math.ceil(building.depth / CELL_SIZE_M));
    return {
      cols,
      rows,
      minX: building.x - building.width / 2,
      minZ: building.z - building.depth / 2,
      cellSize: CELL_SIZE_M,
    };
  }

  reveal(building: BuildingDef, x: number, z: number, radius = DEFAULT_REVEAL_RADIUS_M): boolean {
    const spec = this.gridSpec(building);
    let set = this.revealed.get(building.id);
    if (!set) {
      set = new Set();
      this.revealed.set(building.id, set);
    }
    const r2 = radius * radius;
    const minCol = Math.max(0, Math.floor((x - radius - spec.minX) / spec.cellSize));
    const maxCol = Math.min(spec.cols - 1, Math.floor((x + radius - spec.minX) / spec.cellSize));
    const minRow = Math.max(0, Math.floor((z - radius - spec.minZ) / spec.cellSize));
    const maxRow = Math.min(spec.rows - 1, Math.floor((z + radius - spec.minZ) / spec.cellSize));
    let changed = false;
    for (let row = minRow; row <= maxRow; row++) {
      const cz = spec.minZ + (row + 0.5) * spec.cellSize;
      const dz = cz - z;
      for (let col = minCol; col <= maxCol; col++) {
        const cx = spec.minX + (col + 0.5) * spec.cellSize;
        const dx = cx - x;
        if (dx * dx + dz * dz <= r2) {
          const idx = row * spec.cols + col;
          if (!set.has(idx)) {
            set.add(idx);
            changed = true;
          }
        }
      }
    }
    if (changed && this.persist) writeStoredFog(this.revealed);
    return changed;
  }

  isRevealed(building: BuildingDef, col: number, row: number): boolean {
    const spec = this.gridSpec(building);
    if (col < 0 || row < 0 || col >= spec.cols || row >= spec.rows) return false;
    const set = this.revealed.get(building.id);
    return set ? set.has(row * spec.cols + col) : false;
  }

  isWorldPointRevealed(building: BuildingDef, x: number, z: number): boolean {
    const spec = this.gridSpec(building);
    const col = Math.floor((x - spec.minX) / spec.cellSize);
    const row = Math.floor((z - spec.minZ) / spec.cellSize);
    return this.isRevealed(building, col, row);
  }

  exploredFraction(building: BuildingDef): number {
    const spec = this.gridSpec(building);
    const total = spec.cols * spec.rows;
    const set = this.revealed.get(building.id);
    if (!set || total === 0) return 0;
    return Math.min(1, set.size / total);
  }

  clear(buildingId?: string): void {
    if (buildingId) this.revealed.delete(buildingId);
    else this.revealed.clear();
    if (this.persist) writeStoredFog(this.revealed);
  }
}
