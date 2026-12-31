import type { CrewCall } from '../sim/crewChat';
import { CALL_TINT } from './crewChatHud';

const INK = '#141127';

/** How far a call's mark keeps from your own arrow on the map, in map pixels at size 1 */
export const PING_CLEAR_PX = 26;
/** How far a mark's widest ring reaches from its middle, in map pixels at size 1: marks keep this far inside the map */
export const PING_EDGE_PX = 25;

/**
 * Where a call's mark goes on the map (#775). It sits on its spot unless that would cover your own arrow or a call
 * already placed, or run off the map; then it stands off nearby, preferring the side away from you, and a leader line runs back to the spot.
 */
export function pingSpot(at: { x: number; y: number }, me: { x: number; y: number }, size = 1,
  placed: readonly { x: number; y: number }[] = [], map?: { width: number; height: number }): { x: number; y: number; lifted: boolean } {
  const clear = PING_CLEAR_PX * size, edge = PING_EDGE_PX * size;
  const inside = (x: number, y: number) => !map || (x >= edge - 1e-6 && x <= map.width - edge + 1e-6 && y >= edge - 1e-6 && y <= map.height - edge + 1e-6);
  const free = (x: number, y: number) => inside(x, y) && Math.hypot(x - me.x, y - me.y) >= clear - 1e-6
    && placed.every((o) => Math.hypot(x - o.x, y - o.y) >= clear - 1e-6);
  if (free(at.x, at.y)) return { x: at.x, y: at.y, lifted: false };
  // a call on you goes straight away from your arrow (straight up when it is right on you); any other stays by its own spot
  const dx = at.x - me.x, dy = at.y - me.y, d = Math.hypot(dx, dy);
  const away = d > 0.5 ? Math.atan2(dy, dx) : -Math.PI / 2;
  const onRing = { x: me.x + Math.cos(away) * clear, y: me.y + Math.sin(away) * clear };
  if (d < clear && free(onRing.x, onRing.y)) return { ...onRing, lifted: true };
  for (let ring = 1; ring <= 3; ring++) {
    for (let k = 0; k < 8; k++) {
      const turn = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4);
      const x = at.x + Math.cos(turn) * clear * ring, y = at.y + Math.sin(turn) * clear * ring;
      if (free(x, y)) return { x, y, lifted: true };
    }
  }
  // nowhere is free: overlap something by its own spot rather than leave the map
  const near = d < clear ? onRing : at;
  const hold = (v: number, span?: number) => (span === undefined ? v : Math.min(span - edge, Math.max(edge, v)));
  return { x: hold(near.x, map?.width), y: hold(near.y, map?.height), lifted: true };
}

/**
 * A friend's quick call on the map (#775): a dark diamond ringed in the sender's colour, with a mark for the call in
 * its colour (a target for Here, a warning triangle for Danger, a car for Need a ride) and two rings that keep spreading out.
 * The dark body stands apart from the map's bright round and square icons, and the rings catch the eye.
 */
export function drawCrewPing(ctx: CanvasRenderingContext2D, call: CrewCall, sender: string, x: number, y: number,
  age: number, fade: number, size = 1, spot?: { x: number; y: number }): void {
  const tint = CALL_TINT[call];
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (spot) {
    // the leader back to the spot it marks, with a dot on the spot
    ctx.globalAlpha = fade;
    for (const [color, w] of [[INK, 4.5], [tint, 2]] as const) {
      ctx.beginPath();
      ctx.moveTo(spot.x, spot.y);
      ctx.lineTo(x, y);
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  ctx.translate(x, y);
  ctx.scale(size, size);
  // two rings spreading out, half a beat apart, so a still frame shows them too
  for (const phase of [0, 0.5]) {
    const wave = (age * 0.9 + phase) % 1;
    const r = 16 + wave * 9;
    ctx.globalAlpha = fade * (1 - wave) * 0.85;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = tint;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.globalAlpha = fade;
  // the body: a dark diamond in the sender's colour
  const r = 14;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r, 0);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = sender;
  ctx.stroke();
  ctx.scale(0.88, 0.88);
  drawCallMark(ctx, call, tint);
  ctx.restore();
}

function drawCallMark(ctx: CanvasRenderingContext2D, call: CrewCall, tint: string): void {
  ctx.fillStyle = tint;
  ctx.strokeStyle = tint;
  ctx.beginPath();
  if (call === 'here') {
    // a target: a ring with a dot and four ticks
    ctx.lineWidth = 2.2;
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      ctx.moveTo(dx * 7.5, dy * 7.5);
      ctx.lineTo(dx * 10.5, dy * 10.5);
    }
    ctx.stroke();
  } else if (call === 'danger') {
    // a warning triangle with an exclamation mark
    ctx.moveTo(0, -9.5);
    ctx.lineTo(9.5, 7);
    ctx.lineTo(-9.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillRect(-1.2, -4, 2.4, 6);
    ctx.fillRect(-1.2, 3.4, 2.4, 2.2);
  } else {
    // a car from the side
    ctx.moveTo(-8, 3);
    ctx.lineTo(-8, -0.6);
    ctx.lineTo(-4.6, -1.2);
    ctx.lineTo(-2.6, -5);
    ctx.lineTo(2.8, -5);
    ctx.lineTo(5.2, -1.2);
    ctx.lineTo(8, -0.5);
    ctx.lineTo(8, 3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-4.2, 3.4, 2.4, 0, Math.PI * 2);
    ctx.moveTo(4.2 + 2.4, 3.4); // or the outline joins the two wheels
    ctx.arc(4.2, 3.4, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}
