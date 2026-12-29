import type { CityConfig, RoadGraphNode, Vec3 } from '../data/types';
import { nodeFound, sameWayIn } from '../sim/shortcutDiscovery';
import { isBelowGround, tunnelCeiling } from '../sim/belowGround';

/**
 * The tunnels on the corner minimap and the [M] map (#643, ADR-011). From the street they are a dashed line under
 * everything; down in them the streets go dark and the tunnels are what you see. Same canvas, no second map.
 */
export const TUNNEL_COLOR = '#c79bff';
const INK = '#202524';
type Map2D = (v: number) => number;
interface Stretch { a: RoadGraphNode; b: RoadGraphNode; foot: boolean }

const found = new WeakMap<CityConfig, Stretch[]>();
/** Every stretch of road that is under the street, the ramps included, once each */
export function tunnelStretches(city: CityConfig): Stretch[] {
  let list = found.get(city);
  if (!list) {
    const nodes = new Map(city.roadGraph.map((n) => [n.id, n]));
    list = city.roadGraph.flatMap((a) => a.neighbors.flatMap((id): Stretch[] => {
      const b = nodes.get(id);
      return b && a.id < b.id && (isUnder(a, b) || sameWayIn(city, a.id, b.id)) ? [{ a, b, foot: !!(a.footOnly || b.footOnly) }] : [];
    }));
    found.set(city, list);
  }
  return list;
}

/** A stretch between two road nodes that runs below ground */
export const isUnder = (a: Pick<RoadGraphNode, 'zone'>, b: Pick<RoadGraphNode, 'zone'>) => a.zone === 'tunnel' || b.zone === 'tunnel';

/**
 * Which level the map shows. It changes about halfway down a ramp, a little lower going in than coming out, so it never
 * flickers on the way.
 */
export const showsTunnels = (city: CityConfig, pos: Vec3, was: boolean): boolean =>
  isBelowGround(city, pos) && (pos.y < (was ? -3 : -3.8) || tunnelCeiling(city.tunnels!, pos.x, pos.z, pos.y) !== null);

/** How far along a stretch you don't know the line goes, and whether a question mark fits there clear of the way in's badge */
export function looseEnd(px: number): { part: number; marked: boolean } {
  const part = Math.min(1, Math.max(0.5, 24 / px));
  return { part, marked: px * part >= 18 };
}

/** Returns where it put its question marks, so names can keep clear of them */
export function drawTunnels(ctx: CanvasRenderingContext2D, city: CityConfig, below: boolean, mapX: Map2D, mapZ: Map2D, scale: number, opacity = 1, found?: ReadonlySet<string>): { x: number; y: number }[] {
  const marks: { x: number; y: number }[] = [];
  if (!city.tunnels?.length || opacity <= 0) return marks;
  const isKnown = (id: string) => !found || nodeFound(city, found, id);
  // where you haven't been, a stretch is drawn halfway and ends in a question mark
  const stretches = tunnelStretches(city).flatMap(({ a, b, foot }) => {
    const [from, to] = isKnown(a.id) ? [a, b] : [b, a];
    if (!isKnown(from.id)) return [];
    const loose = !isKnown(to.id);
    if (!loose) return [{ from, to, foot, loose }];
    const { part, marked } = looseEnd(Math.hypot(to.x - from.x, to.z - from.z) * scale);
    return [{ from, to: { x: from.x + (to.x - from.x) * part, z: from.z + (to.z - from.z) * part }, foot, loose: marked }];
  });
  ctx.save();
  ctx.globalAlpha = opacity;
  if (below) {
    ctx.fillStyle = 'rgba(12, 8, 20, 0.66)';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  ctx.lineJoin = 'round';
  const wide = below ? Math.max(5, 10 * scale) : 3.2;
  const strokes = [[INK, wide + (below ? 3 : 2.4)], [TUNNEL_COLOR, wide]] as const;
  for (const [color, width] of strokes) for (const { from, to, foot } of stretches) {
    ctx.lineCap = below ? 'round' : 'butt';
    ctx.setLineDash(below && !foot ? [] : foot ? [2.5, 2.5] : [9, 4]);
    ctx.beginPath();
    ctx.moveTo(mapX(from.x), mapZ(from.z));
    ctx.lineTo(mapX(to.x), mapZ(to.z));
    ctx.strokeStyle = color;
    ctx.lineWidth = foot ? Math.max(2, width * 0.55) : width;
    ctx.stroke();
  }
  if (below) {
    // rooms that are more than a line, like the bay
    ctx.setLineDash([]);
    ctx.fillStyle = TUNNEL_COLOR;
    const bends = city.roadGraph.filter((n) => n.zone === 'tunnel' && isKnown(n.id));
    const seen = (f: { x: number; z: number; width: number; depth: number }) => !found || bends.some((n) => Math.abs(n.x - f.x) < f.width / 2 + 8 && Math.abs(n.z - f.z) < f.depth / 2 + 8);
    for (const t of city.tunnels) for (const f of t.floors) if (Math.min(f.width, f.depth) > 11 && seen(f)) ctx.fillRect(mapX(f.x - f.width / 2), mapZ(f.z - f.depth / 2), f.width * scale, f.depth * scale);
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2;
    for (const { to } of stretches.filter((s) => s.loose)) {
      marks.push({ x: mapX(to.x), y: mapZ(to.z) });
      ctx.beginPath();
      ctx.arc(mapX(to.x), mapZ(to.z), 8, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.strokeStyle = TUNNEL_COLOR;
      ctx.stroke();
      ctx.fillStyle = '#faf5ff';
      ctx.fillText('?', mapX(to.x), mapZ(to.z) + 1);
    }
  }
  ctx.restore();
  return marks;
}

/** The ways in and out: a small arch, white where a car fits and hollow where only a person does */
export function drawTunnelExits(ctx: CanvasRenderingContext2D, city: CityConfig, mapX: Map2D, mapZ: Map2D, r: number, found?: ReadonlySet<string>): void {
  for (const { id, x, z, fits } of (city.tunnels ?? []).flatMap((t) => t.exits)) {
    if (found && !found.has(id)) continue;
    const cx = mapX(x), cy = mapZ(z);
    ctx.beginPath();
    ctx.moveTo(cx - r, cy + r * 0.8);
    ctx.arc(cx, cy, r, Math.PI, 0);
    ctx.lineTo(cx + r, cy + r * 0.8);
    ctx.closePath();
    ctx.fillStyle = fits === 'cars' ? TUNNEL_COLOR : INK;
    ctx.strokeStyle = fits === 'cars' ? INK : TUNNEL_COLOR;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }
}

/** Says which level you are on, along the top of the map */
export function drawLevel(ctx: CanvasRenderingContext2D, width: number, open: boolean, text = 'IN THE TUNNELS'): void {
  ctx.save();
  ctx.font = `700 ${open ? 14 : 12}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 16, h = open ? 24 : 20;
  ctx.fillStyle = TUNNEL_COLOR;
  ctx.fillRect((width - w) / 2, 6, w, h);
  ctx.fillStyle = INK;
  ctx.fillText(text, width / 2, 6 + h / 2 + 1);
  ctx.restore();
}
