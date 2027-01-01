import * as THREE from 'three';
import type { AgentState } from '../data/types';
import { CASINO_BETS } from '../modes/casinoGamble';
import { playGameSfx } from '../audio/sfxPlayer';
import { CHERRY_PAYS, endSec, LINE_PAYS, paySec, reelAt, REELS, slotPays, SPIN_SEC, STOPS, stopSec, SYMBOLS, teases, winsOn, type SlotMachine, type Slots, type SlotsFriend, type SlotSpin, type SlotSymbol } from '../sim/slots';
import { artParts, hasArt } from './artModels';

/**
 * The moving parts of every slot machine in the casino (#883): the reels, the lever, the bulbs, the lit bet button and
 * the coins. It only reads sim/slots.ts. The cabinets stand still, so casinoRooms.ts draws those. All the machines share
 * a handful of draw calls, and only the ones in play are updated.
 */
const FLOOR = 0.06; // the carpet they stand on
/** A cabinet is 1.9 high and its map prop a carpet less */
const TALL = 1.84 / 1.9;
const RANGE = 45;

/** The reels' window: three rows of pictures on a bulge, leaning back with the machine's head */
const REEL = { y: 1.145, z: 0.328, w: 0.197, gap: 0.225, half: 0.152, r: 0.25, pitch: 0.096, tilt: -0.07 };
const ROWS = 10;
const CELL = 153;
const SHEET = { w: 1024, h: STOPS * CELL, sharp: 256, soft: 85 };
const GLASS = { w: 1024, h: 512, table: 361, button: 150 };
const PAPER = '#f6edd8', INK = '#1c1519';
const FONT = '"Arial Narrow", Arial, sans-serif';
const BULB_COLOURS = [0xffc247, 0xff5a4a, 0x58c8ff, 0xffe9a8];
const BULBS: readonly [number, number][] = [
  ...Array.from({ length: 8 }, (_, i): [number, number] => [(i - 3.5) * 0.105, 1.71]),
  [0.37, 1.617], [0.37, 1.523],
  ...Array.from({ length: 8 }, (_, i): [number, number] => [(3.5 - i) * 0.105, 1.43]),
  [-0.37, 1.523], [-0.37, 1.617],
];
const LAMPS = BULBS.length + 1;
const MOST_COINS = 360;
const LEVER = new THREE.Vector3(0.468, 0.99, 0.36);

const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const jitter = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v) - 0.5; };
/** How far the arm is pulled down, 0 to 1: down with the hand, then sprung back up with a shake */
export function leverAt(sec: number): number {
  if (sec <= 0) return 0;
  if (sec < SPIN_SEC) return ease(sec / SPIN_SEC);
  const t = sec - SPIN_SEC - 0.08;
  return t < 0 ? 1 : Math.exp(-t * 7) * Math.cos(t * 13);
}
/** A player's hand: how far it has pulled the arm down, and how far it has come to rest. It lets go at the bottom and is back in time for the next pull. */
export function handAt(spin: Pick<SlotSpin, 'stops' | 'sec'> | null | undefined): [pull: number, rest: number] {
  if (!spin) return [0, 0];
  const { sec } = spin, back = endSec(spin.stops) - sec;
  return back < 0.4 ? [0, ease(back / 0.4)] : [ease(sec / SPIN_SEC), ease((sec - SPIN_SEC - 0.08) / 0.4)];
}

function drawSymbol(g: CanvasRenderingContext2D, symbol: SlotSymbol, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 0.05;
  const shape = (fill: string, path: () => void, line = true) => { g.beginPath(); path(); g.fillStyle = fill; g.fill(); if (line) g.stroke(); };
  const shine = (px: number, py: number, r: number) => shape('rgba(255,255,255,0.75)', () => g.ellipse(px, py, r, r * 0.55, -0.7, 0, 7), false);
  if (symbol === 'seven') {
    shape('#d8261e', () => { for (const [px, py] of [[-0.36, -0.44], [0.36, -0.44], [0.36, -0.22], [0.04, 0.45], [-0.24, 0.45], [0.06, -0.18], [-0.2, -0.18], [-0.2, -0.08], [-0.36, -0.08]]) g.lineTo(px, py); g.closePath(); });
    g.strokeStyle = '#ffd05a'; g.lineWidth = 0.045; g.beginPath(); g.moveTo(-0.27, -0.33); g.lineTo(0.27, -0.33); g.stroke();
  } else if (symbol === 'bar') {
    shape('#1b2f6b', () => g.roundRect(-0.68, -0.27, 1.36, 0.54, 0.09));
    g.strokeStyle = '#ffd05a'; g.lineWidth = 0.04; g.beginPath(); g.roundRect(-0.6, -0.2, 1.2, 0.4, 0.05); g.stroke();
    g.fillStyle = '#fff3d2'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 0.4px ${FONT}`; g.save(); g.scale(0.01, 0.01); g.font = `bold 40px ${FONT}`; g.fillText('BAR', 0, 2); g.restore();
  } else if (symbol === 'bell') {
    shape('#8a5a14', () => g.arc(0, 0.34, 0.1, 0, 7));
    shape('#f2b330', () => { g.moveTo(-0.44, 0.27); g.quadraticCurveTo(-0.28, 0.12, -0.27, -0.1); g.quadraticCurveTo(-0.24, -0.4, 0, -0.42); g.quadraticCurveTo(0.24, -0.4, 0.27, -0.1); g.quadraticCurveTo(0.28, 0.12, 0.44, 0.27); g.closePath(); });
    g.beginPath(); g.moveTo(-0.33, 0.14); g.lineTo(0.33, 0.14); g.stroke();
    shine(-0.11, -0.16, 0.09);
  } else if (symbol === 'cherry') {
    g.strokeStyle = '#3d7a2c'; g.lineWidth = 0.055;
    g.beginPath(); g.moveTo(-0.22, 0.1); g.quadraticCurveTo(-0.1, -0.25, 0.12, -0.42); g.quadraticCurveTo(0.18, -0.15, 0.22, 0.12); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 0.045;
    shape('#4f9a3a', () => { g.moveTo(0.12, -0.42); g.quadraticCurveTo(0.34, -0.5, 0.46, -0.3); g.quadraticCurveTo(0.26, -0.22, 0.12, -0.42); });
    for (const [px, py] of [[-0.23, 0.22], [0.23, 0.25]]) { shape('#cf1f33', () => g.arc(px, py, 0.2, 0, 7)); shine(px - 0.06, py - 0.07, 0.055); }
  } else if (symbol === 'plum') {
    shape('#4f9a3a', () => { g.moveTo(0.02, -0.3); g.quadraticCurveTo(0.2, -0.52, 0.38, -0.36); g.quadraticCurveTo(0.24, -0.2, 0.02, -0.3); });
    shape('#7a3fa8', () => g.ellipse(0, 0.07, 0.36, 0.35, 0, 0, 7));
    g.beginPath(); g.moveTo(0.02, -0.27); g.quadraticCurveTo(0.16, 0.05, 0.02, 0.38); g.stroke();
    shine(-0.16, -0.05, 0.08);
  } else {
    shape('#f6d22c', () => { g.moveTo(-0.5, 0.03); g.quadraticCurveTo(-0.36, -0.36, 0.02, -0.33); g.quadraticCurveTo(0.36, -0.33, 0.5, 0.03); g.quadraticCurveTo(0.36, 0.38, 0, 0.35); g.quadraticCurveTo(-0.36, 0.38, -0.5, 0.03); });
    shine(-0.17, -0.11, 0.09);
  }
  g.restore();
}

function sheet(w: number, h: number, draw: (g: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!, canvas);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** The three reel strips, sharp, and again smeared for while they turn. The first picture is at the foot. */
function reelSheet(): THREE.CanvasTexture {
  const t = sheet(SHEET.w, SHEET.h, (g, canvas) => {
    g.fillStyle = PAPER; g.fillRect(0, 0, SHEET.w, SHEET.h);
    REELS.forEach((reel, r) => reel.forEach((s, i) => drawSymbol(g, s, (r + 0.5) * SHEET.sharp, (STOPS - 1 - i + 0.5) * CELL, 128)));
    const smear = 24;
    REELS.forEach((_, r) => {
      const x = 3 * SHEET.sharp + r * SHEET.soft;
      for (let k = 0; k < smear; k++) {
        g.globalAlpha = 1 / (k + 1);
        const off = Math.round((k / smear - 0.5) * CELL * 1.5);
        for (const wrap of [-SHEET.h, 0, SHEET.h]) g.drawImage(canvas, r * SHEET.sharp, 0, SHEET.sharp, SHEET.h, x, off + wrap, SHEET.soft, SHEET.h);
      }
    });
    g.globalAlpha = 1;
  });
  t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** What each line pays, in pictures, and the three bet buttons unlit and lit */
function glassSheet(): THREE.CanvasTexture {
  return sheet(GLASS.w, GLASS.h, (g) => {
    const { w, table } = GLASS;
    g.fillStyle = '#2a0f1c'; g.fillRect(0, 0, w, GLASS.h);
    g.strokeStyle = '#e0b04c'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, table - 16);
    g.textBaseline = 'middle';
    SYMBOLS.forEach((s, i) => {
      const x = i % 2 ? w / 2 + 20 : 30, y = 68 + Math.floor(i / 2) * 84;
      for (let k = 0; k < 3; k++) { g.fillStyle = PAPER; g.beginPath(); g.roundRect(x + k * 102, y - 36, 97, 72, 10); g.fill(); drawSymbol(g, s, x + k * 102 + 48.5, y, 60); }
      g.fillStyle = i ? '#ffe2a0' : '#ffd05a'; g.textAlign = 'left'; g.font = `bold ${i ? 62 : 70}px ${FONT}`; g.fillText(`×${LINE_PAYS[s]}`, x + 316, y + 4, 145);
    });
    [1, 2].forEach((n) => {
      const x = n === 1 ? 30 : w / 2 + 20, y = 316;
      for (let k = 0; k < n; k++) drawSymbol(g, 'cherry', x + 36 + k * 66, y, 58);
      g.fillStyle = '#ffe2a0'; g.textAlign = 'left'; g.font = `bold 54px ${FONT}`; g.fillText(`×${CHERRY_PAYS[n]}`, x + 316, y + 2, 145);
    });
    CASINO_BETS.forEach((bet, i) => [0, 1].forEach((lit) => {
      const bw = w / 6, x = (i * 2 + lit) * bw;
      g.fillStyle = lit ? '#ffd24a' : '#7d6a4a'; g.fillRect(x, table, bw, GLASS.button);
      g.fillStyle = lit ? '#3a1606' : '#2a2018'; g.textAlign = 'center'; g.font = `bold 78px ${FONT}`; g.fillText(`$${bet.toLocaleString('en-US')}`, x + bw / 2, table + GLASS.button / 2 + 4, bw - 16);
    }));
  });
}

export interface SlotsView {
  peers: ReadonlyMap<string, SlotsFriend>;
  me: AgentState;
  simSec: number;
  camera: THREE.Camera;
  dt: number;
}

export function createSlotsRig(scene: THREE.Scene, slots: Slots) {
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => { owned.push(x); return x; };
  const { machines } = slots;
  const places = machines.map((m) => new THREE.Matrix4().compose(new THREE.Vector3(m.x, m.y + FLOOR, m.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.yaw), new THREE.Vector3(1, TALL, 1)));
  const middle = machines.reduce((v, m) => v.add(new THREE.Vector3(m.x, m.y, m.z)), new THREE.Vector3()).divideScalar(machines.length || 1);
  const shown: THREE.Object3D[] = [];
  const add = <T extends THREE.Object3D>(o: T): T => { shown.push(o); scene.add(o); return o; };
  const was = machines.map(() => ({ id: '', sec: 0, live: true, lit: '' }));
  const p = new THREE.Vector3(), m4 = new THREE.Matrix4(), part = new THREE.Matrix4(), q = new THREE.Quaternion(), size = new THREE.Vector3(1, 1, 1), tone = new THREE.Color(), X = new THREE.Vector3(1, 0, 0);

  /** Grids of points on every machine joined into one mesh: `at` gives a corner of a patch in the machine's own metres */
  const patches = (each: number, cols: number, rows: number, at: (patch: number, u: number, v: number) => THREE.Vector3) => {
    const verts = machines.length * each * (cols + 1) * (rows + 1), pos = new Float32Array(verts * 3), index: number[] = [];
    let n = 0;
    for (const place of places) for (let patch = 0; patch < each; patch++) {
      const first = n;
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) at(patch, i / cols, j / rows).applyMatrix4(place).toArray(pos, n++ * 3);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = first + j * (cols + 1) + i, b = a + cols + 1; index.push(a, a + 1, b + 1, a, b + 1, b); }
    }
    const g = own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(verts * 2), 2));
    g.setIndex(index);
    return g;
  };
  const tilted = (x: number, y: number, z: number, cy: number, cz: number, tilt: number) => new THREE.Vector3(x, cy + y * Math.cos(tilt) - z * Math.sin(tilt), cz + y * Math.sin(tilt) + z * Math.cos(tilt));

  let built: ReturnType<typeof build> | null = null;
  const build = () => {
    const sag = (y: number) => Math.sqrt(REEL.r ** 2 - y ** 2) - Math.sqrt(REEL.r ** 2 - REEL.half ** 2);
    const reels = patches(3, 1, ROWS, (r, u, v) => { const y = (v * 2 - 1) * REEL.half; return tilted((r - 1) * REEL.gap + (u - 0.5) * REEL.w, y, sag(y), REEL.y, REEL.z, REEL.tilt); });
    reels.setAttribute('color', new THREE.BufferAttribute(new Float32Array(reels.getAttribute('position').count * 3), 3));
    const glass = patches(4, 1, 1, (k, u, v) => k === 3
      ? new THREE.Vector3((u - 0.5) * 0.71, 1.57 + (v - 0.5) * 0.25, 0.3815)
      : tilted((k - 1) * REEL.gap + (u - 0.5) * 0.17, 0.0185, (0.5 - v) * 0.062, 0.9, 0.395, 0.53));
    const reelMat = own(new THREE.MeshBasicMaterial({ map: own(reelSheet()), vertexColors: true }));
    const glassMat = own(new THREE.MeshBasicMaterial({ map: own(glassSheet()) }));
    add(new THREE.Mesh(reels, reelMat)); add(new THREE.Mesh(glass, glassMat));
    const levers = artParts('slot_lever').map((a) => own(add(new THREE.InstancedMesh(a.geometry, a.material, machines.length))));
    const lamps = own(add(new THREE.InstancedMesh(own(new THREE.BoxGeometry(1, 1, 1)), own(new THREE.MeshBasicMaterial()), machines.length * LAMPS)));
    places.forEach((place, i) => {
      for (let k = 0; k < LAMPS; k++) {
        if (k < BULBS.length) part.makeScale(0.024, 0.024, 0.02).setPosition(BULBS[k][0], BULBS[k][1], 0.379);
        else part.makeScale(0.35, 0.045, 0.13).setPosition(0, 1.907, 0.17);
        lamps.setMatrixAt(i * LAMPS + k, m4.multiplyMatrices(place, part));
        lamps.setColorAt(i * LAMPS + k, tone.setHex(0x5a3c1c));
      }
    });
    const coins = own(add(new THREE.InstancedMesh(own(new THREE.CylinderGeometry(0.019, 0.019, 0.006, 12)), own(new THREE.MeshStandardMaterial({ color: 0xf0bf4a, metalness: 0.45, roughness: 0.35, emissive: 0x6a4410, emissiveIntensity: 0.7 })), MOST_COINS)));
    for (const o of [...levers, lamps, coins]) o.frustumCulled = false;
    machines.forEach((_, i) => { const uv = glass.getAttribute('uv'), v0 = 1 - GLASS.table / GLASS.h; for (let c = 0; c < 4; c++) uv.setXY((i * 4 + 3) * 4 + c, c % 2, c < 2 ? v0 + 0.002 : 1); });
    return { reels, glass, levers, lamps, coins };
  };

  const drawReels = (b: NonNullable<typeof built>, m: SlotMachine, i: number, sec: number) => {
    const uv = b.reels.getAttribute('uv'), colour = b.reels.getAttribute('color');
    const { spin } = m, pays = spin ? slotPays(spin.stops) : 0, paid = Boolean(spin && pays && sec >= paySec(spin.stops)), on = spin && paid ? winsOn(spin.stops) : null;
    for (let r = 0; r < 3; r++) {
      const at = spin ? reelAt(spin, r, sec) : m.rest[r];
      const fast = spin ? Math.abs(reelAt(spin, r, sec + 1 / 60) - at) * 60 > 9 : false;
      const u0 = (fast ? 3 * SHEET.sharp + r * SHEET.soft + 1 : r * SHEET.sharp) / SHEET.w, du = (fast ? SHEET.soft - 2 : SHEET.sharp) / SHEET.w;
      const lit = !on ? 1 : on[r] ? 1 : 0.4, pulse = on?.[r] ? 0.78 + 0.22 * Math.cos((sec - paySec(spin!.stops)) * 12) : 1;
      for (let j = 0; j <= ROWS; j++) {
        // the paper follows the bulge, so the rows at the top and foot are squeezed and in shade
        const y = (j / ROWS) * 2 - 1, turn = Math.asin((y * REEL.half) / REEL.r) * REEL.r, shade = (1 - 0.62 * y * y * y * y) * lit * (on && Math.abs(y) > 0.4 ? 0.45 : pulse);
        for (let k = 0; k < 2; k++) {
          const n = (i * 3 + r) * (ROWS + 1) * 2 + j * 2 + k;
          uv.setXY(n, u0 + k * du, (at + turn / REEL.pitch + 0.5) / STOPS);
          colour.setXYZ(n, shade, shade, shade);
        }
      }
    }
    uv.needsUpdate = colour.needsUpdate = true;
  };

  const from = new THREE.Vector3(), aim = new THREE.Vector3(), pos = new THREE.Vector3(), look = new THREE.Vector3();
  let lean = 0, seated = -1, down = 0, beat = -1;

  const sync = ({ peers, me, simSec, camera, dt }: SlotsView): { pos: THREE.Vector3; look: THREE.Vector3 } | null => {
    const close = machines.length > 0 && hasArt('slot_lever') && Math.hypot(camera.position.x - middle.x, camera.position.z - middle.z) < RANGE && Math.abs(camera.position.y - middle.y) < 14;
    for (const o of shown) o.visible = close;
    if (!close) return null;
    const b = (built ??= build());
    const bets = new Map<number, number>();
    for (const { slots: s } of peers.values()) if (s && (s.here || s.spin)) bets.set(s.machine, s.bet);
    if (slots.seat) bets.set(slots.seat.machine, slots.seat.bet);
    const tick = Math.floor(simSec * 1.6), idle = tick !== beat;
    beat = tick;
    let coin = 0, lampsMoved = false;
    machines.forEach((m, i) => {
      const seen = was[i], { spin } = m, sec = spin?.sec ?? 0, live = Boolean(spin);
      const pays = spin ? slotPays(spin.stops) : 0, paid = spin && pays ? sec - paySec(spin.stops) : -1;
      if (live || seen.live) {
        drawReels(b, m, i, sec);
        part.compose(LEVER, q.setFromAxisAngle(X, leverAt(spin ? sec : 0) * 1.15), size);
        for (const l of b.levers) { l.setMatrixAt(i, m4.multiplyMatrices(places[i], part)); l.instanceMatrix.needsUpdate = true; }
      }
      // the bet: one lit button on a machine in play, all dark on the others
      const bet = `${bets.get(i) ?? ''}`;
      if (bet !== seen.lit || seen.live && !seen.id) {
        const uv = b.glass.getAttribute('uv'), v1 = 1 - GLASS.table / GLASS.h - 0.004;
        for (let k = 0; k < 3; k++) for (let c = 0; c < 4; c++) uv.setXY((i * 4 + k) * 4 + c, (k * 2 + (bet === `${k}` ? 1 : 0) + 0.02 + (c % 2) * 0.96) / 6, c < 2 ? v1 - GLASS.button / GLASS.h + 0.006 : v1);
        uv.needsUpdate = true;
        seen.lit = bet;
      }
      if (live || seen.live || idle) {
        lampsMoved = true;
        for (let k = 0; k < LAMPS; k++) {
          const candle = k === BULBS.length;
          if (paid >= 0) {
            const flash = Math.floor(paid * (pays >= 15 ? 12 : 7)), lit = candle ? flash % 2 === 0 : pays >= 15 ? (k + flash) % 3 !== 0 : (k + flash) % 2 === 0;
            tone.setHex(pays >= 50 ? BULB_COLOURS[(k + flash) % 4] : 0xffd060).multiplyScalar(lit ? 1.5 : 0.28);
          } else if (live) tone.setHex(0xffc247).multiplyScalar(candle ? 0.9 : (k - Math.floor(sec * 14) + 2000) % 5 < 2 ? 1.25 : 0.3);
          else tone.setHex(0xffb64a).multiplyScalar(candle ? 0.55 : (k + tick + i) % 2 ? 0.85 : 0.42);
          b.lamps.setColorAt(i * LAMPS + k, tone);
        }
      }
      if (paid >= 0) {
        const n = Math.round(Math.min(64, 4 + Math.sqrt(pays) * 6)), span = endSec(spin!.stops) - paySec(spin!.stops), every = (span - 1.1) / n, gone = ease((paid - span + 0.25) / 0.25);
        for (let c = 0; c < n && coin < MOST_COINS; c++) {
          const t = (paid - c * every) / 0.34;
          if (t < 0) break;
          const x = jitter(c * 3 + 1) * 0.5, z = 0.418 + (jitter(c * 5 + 2) + 0.5) * 0.045, y = 0.541 + Math.floor(c / 14) * 0.0085 + (c % 3) * 0.003;
          const k = Math.min(1, t), hop = t > 1 && t < 1.5 ? Math.sin((t - 1) * 2 * Math.PI) * 0.02 : 0;
          part.compose(p.set(x * (0.35 + 0.65 * k), 0.655 + (y - 0.655) * k * k + hop, z), q.setFromAxisAngle(X, (1 - k) * 9 + jitter(c) * 0.5), size.setScalar(1 - gone));
          b.coins.setMatrixAt(coin++, m4.multiplyMatrices(places[i], part));
        }
        size.setScalar(1);
      }

      const here = slots.seat?.machine === i;
      const loud = here ? 1 : Math.max(0, 0.6 * (1 - Math.hypot(me.pos.x - m.x, me.pos.z - m.z) / 13)) * (Math.abs(me.pos.y - m.y) < 2 ? 1 : 0.4);
      if (spin && loud > 0.02) {
        const passed = (at: number) => (spin.id === seen.id ? seen.sec : 0) < at && sec >= at && sec < at + 0.5;
        if (spin.id !== seen.id && sec < 0.5) playGameSfx('slot_lever', loud);
        if (passed(SPIN_SEC)) playGameSfx(teases(spin.stops) ? 'slot_reels_long' : 'slot_reels', loud * 0.8);
        for (let r = 0; r < 3; r++) if (passed(stopSec(spin.stops, r))) playGameSfx('slot_stop', loud);
        if (pays && passed(paySec(spin.stops))) playGameSfx(pays >= 50 ? 'slot_jackpot' : pays >= 8 ? 'slot_win' : 'slot_coins', loud);
      }
      seen.id = spin?.id ?? '-'; seen.sec = sec; seen.live = live;
    });
    b.coins.count = coin;
    b.coins.instanceMatrix.needsUpdate = true;
    if (lampsMoved) b.lamps.instanceColor!.needsUpdate = true;

    const { seat } = slots;
    if (!seat) { seated = -1; return null; }
    if (seated !== seat.machine) { seated = seat.machine; lean = down = 0; from.copy(camera.position); camera.getWorldDirection(aim).multiplyScalar(1.5).add(from); }
    const m = machines[seat.machine], { spin } = m;
    lean = Math.min(1, lean + dt / 0.45);
    const coins = Boolean(spin && slotPays(spin.stops) && spin.sec > paySec(spin.stops) && spin.sec < endSec(spin.stops) - 0.3);
    down = Math.max(0, Math.min(1, down + (coins ? dt : -dt) / 0.5));
    const k = ease(lean), d = ease(down), out = (v: THREE.Vector3, x: number, y: number, z: number) => v.set(m.x + Math.cos(m.yaw) * x + Math.sin(m.yaw) * z, m.y + y, m.z - Math.sin(m.yaw) * x + Math.cos(m.yaw) * z);
    out(pos, 0.1, 1.5 + 0.05 * d, 1.6); out(look, 0.03, 1.2 - 0.12 * d, 0.33);
    pos.lerpVectors(from, pos, k); look.lerpVectors(aim, look, k);
    return { pos, look };
  };

  return {
    sync,
    dispose: () => { for (const o of shown) scene.remove(o); for (const x of owned) x.dispose(); built = null; },
  };
}
