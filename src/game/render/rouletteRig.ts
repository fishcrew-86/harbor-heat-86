import * as THREE from 'three';
import type { AgentState, CareerEconomyState } from '../data/types';
import { CASINO_BETS, casinoRoomLeft, isHighRollerDay } from '../modes/casinoGamble';
import { playGameSfx } from '../audio/sfxPlayer';
import { ballAt, chipsWin, chipsWorth, colourOf, CLOSE_SEC, DROP_SEC, END_SEC, LAND_SEC, onLine, PAY_SEC, RAIL_Z, ROTOR_Y, SEATS, SPOT, SPOTS, spotAt, stackX, TABLE, unpackChips, WHEEL, wins, type Chip, type Friend, type Roulette, type RouletteTable, type Spot } from '../sim/roulette';
import { artParts, type Tint } from './artModels';
import { bayColor } from './crewMarkers';

/**
 * The roulette tables as the player sees them (#868): the wheel and ball, the printed layout, everyone's chips, the
 * dealer's marker, and the camera leaning over it all. It only reads sim/roulette.ts. The outcome is shown, not written:
 * the marker stands on the number, the losing chips are swept to the dealer and the winners' stacks grow.
 */
const TAU = Math.PI * 2;
const STEP = TAU / WHEEL.length;
const FLOOR = 0.06; // the carpet the table stands on
const FELT = 0.9;
const ROTOR_SPEED = 0.85;
/** Small enough that four players' piles stand side by side on one number */
const CHIP_SIZE = new THREE.Vector3(0.71, 0.86, 0.71);
const CHIP_H = 0.0082;
/** Chips side by side */
const CHIP_W = 0.056;
const CHIP_COLOURS = [0x2c62b8, 0xd8861c, 0x6d3a9c];
const CHIP_TEXT = ['250', '1K', '2.5K'];
const MOST_DRAWN = 900;
/** A bet's box and the 18 numbers it covers */
const MOST_LIT = 19;
const RED = '#b3261e', BLACK = '#17151a', GREEN = '#1f7a45', CREAM = '#f3e8cf', GOLD = '#e0b04c';
const SWEEP_SEC = LAND_SEC + 1.1;
const HOME_SEC = LAND_SEC + 2.9;

const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** Bay colours are pale for name tags: deeper on a chip, to tell them apart on the felt */
const deeper = (bay: number): number => { const c = new THREE.Color(bayColor(bay)), hsl = c.getHSL({ h: 0, s: 0, l: 0 }); return c.setHSL(hsl.h, hsl.s, hsl.l * 0.74).getHex(); };
const MARKS = [1, 2, 3, 4, 5, 6, 7, 8].map(deeper);
/** The face of a friend's chips is the colour of their name tag. Yours are always white. */
const YOURS = 0xfff6e2;
const marked = (bay: number): number => MARKS[(Math.max(1, bay) - 1) % MARKS.length];
const jitter = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v) - 0.5; };

function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const FONT = '"Arial Narrow", Arial, sans-serif';
const inkOf = (pocket: string) => ({ red: RED, black: BLACK, green: GREEN })[colourOf(pocket)];

/** The number ring: canvas right is the wheel's +x and canvas down its +z */
function numberRing(): THREE.CanvasTexture {
  return picture(2048, 2048, (g) => {
    const k = 1024 / 0.4;
    g.translate(1024, 1024);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold 78px ${FONT}`;
    WHEEL.forEach((n, i) => {
      g.save();
      g.rotate(i * STEP);
      g.beginPath(); g.arc(0, 0, 0.398 * k, -STEP / 2, STEP / 2); g.arc(0, 0, 0.314 * k, STEP / 2, -STEP / 2, true); g.closePath();
      g.fillStyle = inkOf(n); g.fill();
      g.strokeStyle = GOLD; g.lineWidth = 5; g.stroke();
      g.translate(0.357 * k, 0); g.rotate(Math.PI / 2);
      g.fillStyle = CREAM; g.fillText(n, 0, 0, STEP * 0.36 * k * 0.86);
      g.restore();
    });
  });
}

const PRINT = { x0: -0.24, x1: 1.26, z0: -0.27, z1: 0.39 };
function layoutPrint(): THREE.CanvasTexture {
  const k = 1365;
  return picture(Math.round((PRINT.x1 - PRINT.x0) * k), Math.round((PRINT.z1 - PRINT.z0) * k), (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const words: Record<string, string> = { low: '1 to 18', even: 'EVEN', odd: 'ODD', high: '19 to 36', dozen1: '1st 12', dozen2: '2nd 12', dozen3: '3rd 12' };
    for (const s of SPOTS) {
      if (onLine(s)) continue;
      const x = (s.x - PRINT.x0) * k, z = (s.z - PRINT.z0) * k, w = s.w * k, d = s.d * k;
      g.strokeStyle = CREAM; g.lineWidth = 5; g.strokeRect(x - w / 2, z - d / 2, w, d);
      if (s.id === 'red' || s.id === 'black') {
        g.beginPath(); g.moveTo(x - w * 0.38, z); g.lineTo(x, z - d * 0.36); g.lineTo(x + w * 0.38, z); g.lineTo(x, z + d * 0.36); g.closePath();
        g.fillStyle = s.id === 'red' ? RED : BLACK; g.fill(); g.lineWidth = 4; g.stroke();
        continue;
      }
      if (words[s.id] || s.id.startsWith('column')) {
        g.save(); g.translate(x, z);
        if (!words[s.id]) g.rotate(-Math.PI / 2);
        g.fillStyle = CREAM; g.font = `bold ${words[s.id] ? 74 : 56}px ${FONT}`; g.fillText(words[s.id] ?? '2 to 1', 0, 4, words[s.id] ? w * 0.86 : d * 0.86);
        g.restore();
        continue;
      }
      g.beginPath(); g.ellipse(x, z, w * 0.41, d * (s.d > 0.15 ? 0.32 : 0.41), 0, 0, TAU);
      g.fillStyle = inkOf(s.id); g.fill();
      g.fillStyle = CREAM; g.font = `bold 84px ${FONT}`; g.fillText(s.id, x, z + 4);
    }
  });
}

/** The little sign on the felt: what the casino still takes from you today, gold on a High Roller day */
function drawSign(g: CanvasRenderingContext2D, left: number, high: boolean): void {
  g.fillStyle = high ? GOLD : '#2a1017'; g.fillRect(0, 0, 512, 288);
  g.strokeStyle = high ? '#7a1f3a' : GOLD; g.lineWidth = 10; g.strokeRect(14, 14, 484, 260);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = high ? '#5a1228' : GOLD; g.font = `bold 50px ${FONT}`; g.fillText(high ? 'HIGH ROLLER' : 'PIERLIGHT', 256, 58);
  g.fillStyle = high ? '#2a0a14' : CREAM; g.font = `bold 112px ${FONT}`; g.fillText(`$${left.toLocaleString('en-US')}`, 256, 146, 450);
  g.font = `bold 44px ${FONT}`; g.fillText('LEFT TO BET TODAY', 256, 232, 450);
}

/** Fewest chips that make this much, biggest first */
function stackFor(worth: number): number[] {
  const out: number[] = [];
  for (let c = CASINO_BETS.length - 1; c >= 0; c--) while (worth >= CASINO_BETS[c] && out.length < 40) { out.push(c); worth -= CASINO_BETS[c]; }
  return out;
}

interface Laid { x: number; y: number; z: number; frame: number }
/** Someone at a table: their seat, the colour that marks their chips, those chips, and where a chip comes from when they lay it */
interface Player { who: string; seat: number; colour: number; chips: readonly Chip[]; from: { x: number; z: number } }

/**
 * Where a player's pile stands on a spot: alone in the middle, or side by side in the order of the seats. On a line there
 * is only room for one, so there the piles stand on each other.
 */
function pileAt(spot: Spot, seats: readonly number[], seat: number): { x: number; z: number } {
  if (onLine(spot)) return { x: spot.x, z: spot.z };
  const n = seats.length, i = seats.indexOf(seat), off = CHIP_W / 2;
  return { x: spot.x + (n < 2 ? 0 : i % 2 ? off : -off), z: spot.z + (n < 3 ? 0 : i < 2 ? -off : off) };
}

export interface RouletteView {
  career: CareerEconomyState;
  peers: ReadonlyMap<string, Friend>;
  me: AgentState;
  simSec: number;
  camera: THREE.Camera;
  dt: number;
}

export function createRouletteRig(scene: THREE.Scene, roulette: Roulette) {
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => { owned.push(x); return x; };
  const flat = (w: number, d: number) => own(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2));
  const model = (name: string, tint?: Tint): THREE.Group => {
    const g = new THREE.Group();
    for (const p of artParts(name, tint)) g.add(new THREE.Mesh(p.geometry, p.material));
    return g;
  };
  const printed = (map: THREE.Texture, clear = false) => own(new THREE.MeshStandardMaterial({ map: own(map), roughness: 0.85, transparent: clear, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));

  let shown: ReturnType<typeof build>[] | null = null;
  const build = (t: RouletteTable, ringMat: THREE.Material, printMat: THREE.Material) => {
    const root = new THREE.Group();
    root.position.set(t.x, t.y + FLOOR, t.z);
    const rotor = model('roulette_rotor');
    rotor.position.set(TABLE.wheelX, ROTOR_Y, TABLE.wheelZ);
    const ring = new THREE.Mesh(own(new THREE.RingGeometry(0.32, 0.394, 76).rotateX(-Math.PI / 2)), ringMat);
    const at = ring.geometry.getAttribute('position'), uv = ring.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + at.getX(i) / 0.8, 0.5 - at.getZ(i) / 0.8);
    ring.position.y = 0.0235;
    rotor.add(ring);
    const ball = model('roulette_ball');
    const marker = model('roulette_marker');
    marker.scale.set(0.8, 0.7, 0.8);
    const print = new THREE.Mesh(flat(PRINT.x1 - PRINT.x0, PRINT.z1 - PRINT.z0), printMat);
    print.position.set((PRINT.x0 + PRINT.x1) / 2, FELT + 0.003, (PRINT.z0 + PRINT.z1) / 2);
    const glowMat = own(new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0, depthWrite: false }));
    // lit frames round spots, so the numbers in them stay easy to read: four bars each, all drawn at once
    const glow = new THREE.InstancedMesh(flat(1, 1), glowMat, MOST_LIT * 4);
    glow.frustumCulled = false;
    glow.position.y = FELT + 0.006;
    own(glow);
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 288;
    const signMap = new THREE.CanvasTexture(canvas);
    signMap.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(own(new THREE.PlaneGeometry(0.25, 0.14)), printed(signMap));
    sign.position.set(1.13, FELT + 0.077, -0.4);
    sign.rotation.x = -0.42;
    const back = new THREE.Mesh(own(new THREE.BoxGeometry(0.27, 0.16, 0.012)), own(new THREE.MeshStandardMaterial({ color: 0xb98a3a, roughness: 0.4, metalness: 0.4 })));
    back.position.z = -0.008;
    sign.add(back);
    root.add(rotor, ball, marker, print, glow, sign);
    scene.add(root);
    return { t, root, rotor, ball, marker, glow, glowMat, canvas, signMap, signed: '', was: null as { id: string; sec: number } | null, laid: new Map<string, Laid>(), chips: 0, held: 0 };
  };

  // every chip on both tables, by which one it is: its body, and the printed face on top
  const bodies: THREE.InstancedMesh[][] = [];
  const faces: THREE.InstancedMesh[] = [];
  const counts = CASINO_BETS.map(() => 0);
  const shadowMat = own(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  const shadow = new THREE.Mesh(own(new THREE.CircleGeometry(0.03, 20).rotateX(-Math.PI / 2)), shadowMat);
  // your hand while it is empty, and a tag: what the chips in it are worth, or what everyone has on the spot under it
  const pointer = new THREE.Mesh(own(new THREE.RingGeometry(0.014, 0.021, 28).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false })));
  pointer.renderOrder = 5;
  const tagCanvas = document.createElement('canvas');
  tagCanvas.width = 256; tagCanvas.height = 88 * SEATS.length;
  const tagMap = own(new THREE.CanvasTexture(tagCanvas));
  tagMap.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: tagMap, depthTest: false })));
  tag.scale.set(0.13, 0.13 * tagCanvas.height / 256, 1);
  tag.center.set(0.5, 0);
  tag.renderOrder = 6;
  let tagged = '';
  const showTag = (rows: { worth: number; colour: number }[], x: number, y: number, z: number, root: THREE.Group) => {
    tag.visible = true;
    tag.position.set(x, y, z).add(root.position);
    const text = JSON.stringify(rows);
    if (text === tagged) return;
    tagged = text;
    const g = tagCanvas.getContext('2d')!, h = rows.length * 72 + 16, top = tagCanvas.height - h;
    g.clearRect(0, 0, 256, tagCanvas.height);
    g.fillStyle = 'rgba(20, 14, 18, 0.86)'; g.beginPath(); g.roundRect(2, top + 2, 252, h - 4, 22); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 58px ${FONT}`;
    rows.forEach(({ worth, colour }, i) => { g.fillStyle = `#${colour.toString(16).padStart(6, '0')}`; g.fillText(`$${worth.toLocaleString('en-US')}`, 128, top + 47 + i * 72, 232); });
    tagMap.needsUpdate = true;
  };
  const start = () => {
    const disc = own(new THREE.CircleGeometry(0.0285, 24).rotateX(-Math.PI / 2));
    CASINO_BETS.forEach((_, c) => {
      bodies.push(artParts('roulette_chip', { paint: CHIP_COLOURS[c] }).map((p) => new THREE.InstancedMesh(p.geometry, p.material, MOST_DRAWN)));
      const print = picture(128, 128, (g) => {
        g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
        g.strokeStyle = `#${CHIP_COLOURS[c].toString(16).padStart(6, '0')}`; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 56, 0, TAU); g.stroke();
        g.fillStyle = '#1a1418'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 54px ${FONT}`; g.fillText(CHIP_TEXT[c], 64, 68, 96);
      });
      faces.push(new THREE.InstancedMesh(disc, printed(print), MOST_DRAWN));
    });
    for (const m of [...bodies.flat(), ...faces]) { m.frustumCulled = false; m.count = 0; own(m); scene.add(m); }
    scene.add(shadow, pointer, tag);
    const ringMat = printed(numberRing()), printMat = printed(layoutPrint(), true);
    shown = roulette.tables.map((t) => build(t, ringMat, printMat));
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), tone = new THREE.Color();
  const chipAt = (table: THREE.Group, c: number, x: number, y: number, z: number, turn: number, face: number) => {
    const i = counts[c];
    if (i >= MOST_DRAWN) return;
    counts[c]++;
    m4.compose(p.set(x, y, z).add(table.position), q.setFromAxisAngle(up, turn), CHIP_SIZE);
    for (const b of bodies[c]) b.setMatrixAt(i, m4);
    m4.setPosition(p.x, p.y + 0.0105 * CHIP_SIZE.y, p.z);
    faces[c].setMatrixAt(i, m4);
    faces[c].setColorAt(i, tone.setHex(face));
  };

  const pos = new THREE.Vector3(), look = new THREE.Vector3(), from = new THREE.Vector3(), aim = new THREE.Vector3();
  let lean = 0, toWheel = 0, seated = false, frame = 0;

  /** One player's chips on a table: laid in piles of their own, then swept away or paid. Returns how high each pile is. */
  const drawBets = (s: NonNullable<typeof shown>[number], { who, seat, colour, chips, from }: Player, sharing: ReadonlyMap<string, number[]>, high: Map<string, number>, dt: number) => {
    const { spin } = s.t;
    const sec = spin?.sec ?? 0;
    const { railX } = SEATS[seat];
    const k = (1 - Math.exp(-dt * 11)) * (spin && sec > SWEEP_SEC ? 0.6 : 1);
    const count = new Map<string, number>(), base = new Map(high);
    for (const [spotId, c] of chips) {
      const spot = SPOT.get(spotId)!;
      const n = count.get(spotId) ?? 0;
      count.set(spotId, n + 1);
      const seats = sharing.get(spotId)!, stacked = onLine(spot);
      if (n >= (stacked && seats.length > 1 ? 8 : 20)) continue; // the tag says what a taller pile is worth
      const level = n + (stacked ? base.get(spotId) ?? 0 : 0), won = spin && wins(spotId, spin.pocket);
      const pile = pileAt(spot, seats, seat);
      high.set(spotId, Math.max(high.get(spotId) ?? 0, level + 1));
      let x = pile.x + jitter(n * 3 + seat) * 0.003, y = FELT + 0.004 + level * CHIP_H, z = pile.z - level * 0.0012;
      if (spin && !won && sec > SWEEP_SEC) { x = 0.5 + jitter(n) * 0.3; y = FELT + 0.02; z = -0.47; }
      if (won && sec > HOME_SEC) { x = railX; z = 0.62; }
      const key = `${who}|${spotId}|${n}`;
      let at = s.laid.get(key);
      if (!at) s.laid.set(key, (at = { x: from.x, y: FELT + 0.06 + level * CHIP_H, z: from.z, frame }));
      at.frame = frame;
      at.x += (x - at.x) * k; at.y += (y - at.y) * k; at.z += (z - at.z) * k;
      if (!won && sec > SWEEP_SEC + 0.8) continue;
      chipAt(s.root, c, at.x, at.y, at.z, jitter(n * 7 + seat) * 3, colour);
    }
    // the dealer pushes what they won across to their seat, then it all comes home
    if (!spin || sec < PAY_SEC) return;
    const total = chipsWin(chips, spin.pocket), won = total - chips.reduce((sum, [id, c]) => sum + (wins(id, spin.pocket) ? CASINO_BETS[c] : 0), 0);
    if (!won) return;
    const pays = stackFor(won), columns = Math.ceil(pays.length / 10);
    const out = ease((sec - PAY_SEC) / 0.6), back = ease((sec - HOME_SEC) / 0.7);
    const z = -0.47 + (0.41 + 0.47) * out + 0.21 * back;
    pays.forEach((c, i) => {
      const x = railX + (Math.floor(i / 10) - (columns - 1) / 2) * CHIP_W;
      chipAt(s.root, c, 0.5 + (x - 0.5) * out, FELT + 0.004 + (i % 10) * CHIP_H, z, jitter(i) * 3, colour);
    });
    if (who === 'me' && roulette.seat && out > 0.6) showTag([{ worth: total, colour }], railX, FELT + 0.125, z, s.root);
  };

  const sync = ({ career, peers, me, simSec, camera, dt }: RouletteView): { pos: THREE.Vector3; look: THREE.Vector3 } | null => {
    const close = roulette.tables.some((t) => Math.hypot(camera.position.x - t.x, camera.position.z - t.z) < 28 && Math.abs(camera.position.y - t.y) < 9);
    if (!shown && close) start();
    if (!shown) return null;
    counts.fill(0);
    frame++;
    shadow.visible = pointer.visible = tag.visible = false;
    const { seat, bets } = roulette;
    shown.forEach((s, index) => {
      s.root.visible = close;
      if (!close) return;
      const { spin } = s.t;
      const here = seat?.table === index;
      const loud = here ? 1 : Math.max(0, 0.7 * (1 - Math.hypot(me.pos.x - s.t.x, me.pos.z - s.t.z) / 14));
      const turn = (simSec * ROTOR_SPEED) % TAU;
      s.rotor.rotation.y = -turn;
      // the ball: on the rim, over the frets, then riding round in its pocket until the table is cleared
      s.ball.visible = Boolean(spin);
      if (spin) {
        const b = ballAt(spin.pocket, spin.sec), a = b.angle + turn;
        s.ball.position.set(TABLE.wheelX + Math.cos(a) * b.r, b.y, TABLE.wheelZ + Math.sin(a) * b.r);
      }
      const landed = Boolean(spin && spin.sec >= LAND_SEC);
      const won = landed ? SPOT.get(spin!.pocket)! : null;
      s.marker.visible = Boolean(won && spin!.sec > LAND_SEC + 0.5 && spin!.sec < END_SEC - 0.4);
      const under = here && roulette.open(index) ? spotAt(seat!.x, seat!.z) : undefined;
      // under your hand: the bet and every number it covers. Once the ball lies still: the number and every box it won.
      const lit = won ? SPOTS.filter((x) => !onLine(x) && x.covers.includes(won.id))
        : under ? [...(onLine(under) ? [] : [under]), ...(under.covers.length > 1 ? under.covers.map((id) => SPOT.get(id)!) : [])] : [];
      lit.forEach((spot, i) => {
        const T = 0.011;
        for (let k = 0; k < 4; k++) {
          const side = k % 2 ? 1 : -1, level = k < 2;
          m4.makeScale(level ? spot.w : T, 1, level ? T : spot.d - 2 * T).setPosition(spot.x + (level ? 0 : side * (spot.w - T) / 2), 0, spot.z + (level ? side * (spot.d - T) / 2 : 0));
          s.glow.setMatrixAt(i * 4 + k, m4);
        }
      });
      s.glow.count = lit.length * 4;
      s.glow.instanceMatrix.needsUpdate = true;
      s.glowMat.opacity = won ? 0.75 + 0.25 * Math.sin((spin!.sec - LAND_SEC) * 7) : 0.55;

      const left = casinoRoomLeft(career) - (bets && !bets.taken ? chipsWorth(bets.chips) : 0);
      const signed = `${left}|${isHighRollerDay(career)}`;
      if (signed !== s.signed) {
        s.signed = signed;
        drawSign(s.canvas.getContext('2d')!, left, isHighRollerDay(career));
        s.signMap.needsUpdate = true;
      }

      const players: Player[] = [];
      const mine = bets?.table === index ? bets : null;
      if (mine) players.push({ who: 'me', seat: mine.seat, colour: YOURS, chips: mine.chips, from: here ? seat! : { x: SEATS[mine.seat].railX, z: RAIL_Z } });
      const rails: [seat: number, colour: number, stacks: readonly number[]][] = here ? [[seat!.seat, YOURS, roulette.rail(career)]] : [];
      for (const [id, { roulette: r, bayIndex }] of peers) {
        if (r?.table !== index) continue;
        const colour = marked(bayIndex ?? 1);
        players.push({ who: id, seat: r.seat, colour, chips: unpackChips(r.chips), from: { x: SEATS[r.seat].railX, z: RAIL_Z } });
        if (r.rail) rails.push([r.seat, colour, r.rail]);
      }
      // who has chips on each spot, in the order of the seats, so every game puts the piles in the same places
      players.sort((a, b) => a.seat - b.seat);
      const sharing = new Map<string, number[]>();
      for (const { seat: k, chips } of players) {
        for (const id of new Set(chips.map(([id]) => id))) sharing.set(id, [...(sharing.get(id) ?? []), k]);
      }
      const high = new Map<string, number>();
      for (const player of players) drawBets(s, player, sharing, high, dt);
      for (const [key, at] of s.laid) if (at.frame !== frame) s.laid.delete(key);
      const onTable = players.reduce((n, { chips }) => n + chips.length, 0);
      const winning = Boolean(mine && landed && chipsWin(mine.chips, spin!.pocket));
      if (won) s.marker.position.set(won.x + 0.036, FELT + 0.004 + (high.get(won.id) ?? 0) * CHIP_H + 0.1 * (1 - ease((spin!.sec - LAND_SEC - 0.5) / 0.3)), won.z + 0.04);

      // everyone's own stacks. Yours are as tall as what you may still bet, so a spent limit or an empty wallet is an empty rail.
      const open = roulette.open(index), stack = here && open ? roulette.stackUnder() : -1;
      for (const [k, colour, rail] of rails) {
        const raised = here && k === seat!.seat ? stack : -1;
        rail.forEach((n, c) => {
          for (let i = 0; i < n; i++) chipAt(s.root, c, stackX(k, c) + jitter(i + c) * 0.003, FELT + 0.004 + (raised === c ? 0.012 : 0) + i * CHIP_H, RAIL_Z + jitter(i * 5 + c) * 0.003, jitter(i * 3 + c) * 3, colour);
        });
      }
      if (here && seat && (open || seat.hand.length)) {
        const { hand } = seat, lift = FELT + 0.05 + Math.sin(simSec * 3) * 0.003;
        hand.slice(0, 20).forEach((c, i) => chipAt(s.root, c, seat.x, lift + i * CHIP_H, seat.z, jitter(i * 3) * 3, YOURS));
        shadow.visible = hand.length > 0;
        shadow.position.set(seat.x, FELT + 0.009, seat.z + 0.01).add(s.root.position);
        pointer.visible = !hand.length;
        pointer.position.set(seat.x, FELT + 0.012, seat.z).add(s.root.position);
        const over = under ? players.map(({ colour, chips }) => ({ colour, worth: chipsWorth(chips.filter(([id]) => id === under.id)) })).filter(({ worth }) => worth) : [];
        if (hand.length) showTag([{ worth: hand.reduce((n, c) => n + CASINO_BETS[c], 0), colour: YOURS }], seat.x, lift + Math.min(20, hand.length) * CHIP_H + 0.02, seat.z, s.root);
        else if (over.length) showTag(over, under!.x, FELT + 0.035 + (high.get(under!.id) ?? 0) * CHIP_H, under!.z, s.root);
      }
      const held = here ? seat!.hand.length : 0;

      const was = s.was;
      const passed = (at: number) => Boolean(spin && was?.id === spin.id && was.sec < at && spin.sec >= at);
      if (loud > 0) {
        if (spin && spin.id !== was?.id && spin.sec < 0.6) playGameSfx('roulette_roll', loud * 0.8);
        if (passed(DROP_SEC)) playGameSfx('roulette_drop', loud);
        if (passed(SWEEP_SEC) && onTable) playGameSfx('chip_rake', loud * 0.8);
        if (passed(PAY_SEC) && winning) playGameSfx('chip_stack', loud);
        // a whole stack rattles, a single chip clicks
        const moved = Math.max(Math.abs(held - s.held), landed ? 0 : Math.abs(onTable - s.chips));
        if (moved) playGameSfx(moved > 2 ? 'chip_stack' : 'chip_lay', loud * (moved > 2 ? 0.7 : 1));
      }
      s.chips = onTable;
      s.held = held;
      s.was = spin && { id: spin.id, sec: spin.sec };
    });
    CASINO_BETS.forEach((_, c) => {
      for (const mesh of [...bodies[c], faces[c]]) { mesh.count = counts[c]; mesh.visible = close; mesh.instanceMatrix.needsUpdate = true; }
      if (faces[c].instanceColor) faces[c].instanceColor.needsUpdate = true;
    });

    if (!seat) { seated = false; return null; }
    if (!seated) { seated = true; lean = 0; toWheel = 0; from.copy(camera.position); camera.getWorldDirection(aim).multiplyScalar(1.5).add(from); }
    const t = roulette.tables[seat.table], sec = t.spin?.sec;
    lean = Math.min(1, lean + dt / 0.45);
    const watching = sec !== undefined && sec > CLOSE_SEC - 0.5 && sec < LAND_SEC + 0.8;
    toWheel = Math.max(0, Math.min(1, toWheel + (watching ? dt : -dt) / 0.8));
    const w = ease(toWheel), k = ease(lean);
    const side = 0.36 + (SEATS[seat.seat].railX - 0.36) * 0.3; // a little towards your own stool, with the whole table in view
    pos.set(side + (-0.62 - side) * w, 1.98 + (1.66 - 1.98) * w, 0.98 + (0.6 - 0.98) * w);
    look.set(side - 0.06 + (-0.74 - side) * w, 0.9, 0.06 + (-0.12 - 0.06) * w);
    pos.add(shown[seat.table].root.position); look.add(shown[seat.table].root.position);
    pos.lerpVectors(from, pos, k); look.lerpVectors(aim, look, k);
    return { pos, look };
  };

  return {
    sync,
    dispose: () => {
      for (const s of shown ?? []) scene.remove(s.root);
      for (const m of [...bodies.flat(), ...faces, shadow, pointer, tag]) scene.remove(m);
      for (const x of owned) x.dispose();
      shown = null;
    },
  };
}
