import * as THREE from 'three';
import type { AgentState, CareerEconomyState } from '../data/types';
import { CASINO_BETS, casinoRoomLeft, isHighRollerDay } from '../modes/casinoGamble';
import { playGameSfx } from '../audio/sfxPlayer';
import { ballAt, chipsWin, colourOf, CLOSE_SEC, DROP_SEC, END_SEC, LAND_SEC, PAY_SEC, ROTOR_Y, SPOTS, spotAt, STACKS, TABLE, WHEEL, wins, type Chip, type Friend, type Roulette, type RouletteTable } from '../sim/roulette';
import { artParts, type Tint } from './artModels';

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
const CHIP_H = 0.0095;
const CHIP_COLOURS = [0x2c62b8, 0xd8861c, 0x6d3a9c];
const CHIP_TEXT = ['250', '1K', '2.5K'];
/** The middle of a chip's face: yours, then each friend's */
const FACES = [0xfff6e2, 0x0a8fd0, 0xf0407c, 0x5fb81f, 0x9a5cf0];
const MOST_DRAWN = 260;
const RED = '#b3261e', BLACK = '#17151a', GREEN = '#1f7a45', CREAM = '#f3e8cf', GOLD = '#e0b04c';
const SWEEP_SEC = LAND_SEC + 1.1;
const HOME_SEC = LAND_SEC + 2.9;

const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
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

const PRINT = { x0: -0.24, x1: 1.26, z0: -0.22, z1: 0.37 };
function layoutPrint(): THREE.CanvasTexture {
  const k = 1365;
  return picture(Math.round((PRINT.x1 - PRINT.x0) * k), Math.round((PRINT.z1 - PRINT.z0) * k), (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const s of SPOTS) {
      const x = (s.x - PRINT.x0) * k, z = (s.z - PRINT.z0) * k, w = s.w * k, d = s.d * k;
      g.strokeStyle = CREAM; g.lineWidth = 5; g.strokeRect(x - w / 2, z - d / 2, w, d);
      if (s.id === 'red' || s.id === 'black') {
        g.beginPath(); g.moveTo(x - w * 0.36, z); g.lineTo(x, z - d * 0.38); g.lineTo(x + w * 0.36, z); g.lineTo(x, z + d * 0.38); g.closePath();
        g.fillStyle = s.id === 'red' ? RED : BLACK; g.fill(); g.lineWidth = 4; g.stroke();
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

interface Laid { x: number; y: number; z: number }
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
    const square = flat(1, 1);
    // a lit frame round a spot, so the number in it stays easy to read
    const glow = [0, 1].map(() => {
      const g = new THREE.Group();
      for (let i = 0; i < 4; i++) g.add(new THREE.Mesh(square, glowMat));
      g.position.y = FELT + 0.006;
      return g;
    });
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
    root.add(rotor, ball, marker, print, ...glow, sign);
    scene.add(root);
    return { t, root, rotor, ball, marker, glow, glowMat, canvas, signMap, signed: '', was: null as { id: string; sec: number } | null, laid: new Map<string, Laid>(), chips: 0 };
  };

  // every chip on both tables, by which one it is: its body, and the printed face on top
  const bodies: THREE.InstancedMesh[][] = [];
  const faces: THREE.InstancedMesh[] = [];
  const counts = CASINO_BETS.map(() => 0);
  const shadowMat = own(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  const shadow = new THREE.Mesh(own(new THREE.CircleGeometry(0.04, 20).rotateX(-Math.PI / 2)), shadowMat);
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
    scene.add(shadow);
    const ringMat = printed(numberRing()), printMat = printed(layoutPrint(), true);
    shown = roulette.tables.map((t) => build(t, ringMat, printMat));
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), tone = new THREE.Color();
  const chipAt = (table: THREE.Group, c: number, x: number, y: number, z: number, turn: number, face: number) => {
    const i = counts[c];
    if (i >= MOST_DRAWN) return;
    counts[c]++;
    m4.compose(p.set(x, y, z).add(table.position), q.setFromAxisAngle(up, turn), one);
    for (const b of bodies[c]) b.setMatrixAt(i, m4);
    m4.setPosition(p.x, p.y + 0.0105, p.z);
    faces[c].setMatrixAt(i, m4);
    faces[c].setColorAt(i, tone.setHex(face));
  };

  const pos = new THREE.Vector3(), look = new THREE.Vector3(), from = new THREE.Vector3(), aim = new THREE.Vector3();
  let lean = 0, toWheel = 0, seated = false;

  /** One player's chips on a table: laid on their spots, then swept away or paid */
  const drawBets = (s: NonNullable<typeof shown>[number], who: string, chips: readonly Chip[], face: number, home: { x: number; z: number }, high: Map<string, number>, dt: number) => {
    const spin = s.t.spin;
    const sec = spin?.sec ?? 0;
    const settle = 1 - Math.exp(-dt * 11);
    chips.forEach(([spotId, c], i) => {
      const spot = SPOTS.find((x) => x.id === spotId)!;
      const n = high.get(spotId) ?? 0;
      high.set(spotId, n + 1);
      const won = spin && wins(spotId, spin.pocket);
      const wide = spot.w > 0.3;
      // ten to a stack, then the next stack beside it
      const beside = (Math.floor(n / 10) - (wide ? 1 : 0)) * 0.08 * (wide ? 1 : 0.35);
      let to: Laid = { x: spot.x + beside + jitter(i + n) * 0.006, y: FELT + 0.004 + (n % 10) * CHIP_H, z: spot.z + 0.012 - (n % 10) * 0.007 };
      if (spin && !won && sec > SWEEP_SEC) to = { x: 0.5 + jitter(i) * 0.3, y: FELT + 0.02, z: -0.47 };
      if (won && sec > HOME_SEC) to = { x: home.x, y: FELT + 0.004 + (i % 10) * CHIP_H, z: home.z };
      const key = `${who}|${i}`;
      let at = s.laid.get(key);
      if (!at) s.laid.set(key, (at = { x: home.x, y: FELT + 0.09, z: home.z }));
      const k = spin && sec > SWEEP_SEC ? settle * 0.6 : settle;
      at.x += (to.x - at.x) * k; at.y += (to.y - at.y) * k; at.z += (to.z - at.z) * k;
      if (!won && sec > SWEEP_SEC + 0.8) return;
      chipAt(s.root, c, at.x, at.y, at.z, jitter(i * 7 + n) * 3, face);
    });
    // the dealer pays each winning spot beside the bet, then it all comes home
    if (!spin || sec < PAY_SEC) return;
    const pays = stackFor(chipsWin(chips, spin.pocket) - chips.reduce((sum, [id, c]) => sum + (wins(id, spin.pocket) ? CASINO_BETS[c] : 0), 0));
    const lucky = chips.find(([id]) => wins(id, spin.pocket));
    if (!lucky) return;
    const spot = SPOTS.find((x) => x.id === lucky[0])!;
    const out = ease((sec - PAY_SEC) / 0.6), back = ease((sec - HOME_SEC) / 0.7);
    pays.forEach((c, i) => {
      const column = Math.floor(i / 10);
      const bx = spot.x + 0.085 + column * 0.08, bz = spot.z + 0.01;
      const x = 0.5 + (bx - 0.5) * out, z = -0.47 + (bz + 0.47) * out;
      chipAt(s.root, c, x + (home.x + 0.09 + column * 0.08 - x) * back, FELT + 0.004 + (i % 10) * CHIP_H, z + (home.z - z) * back, jitter(i) * 3, face);
    });
  };

  const sync = ({ career, peers, me, simSec, camera, dt }: RouletteView): { pos: THREE.Vector3; look: THREE.Vector3 } | null => {
    const close = roulette.tables.some((t) => Math.hypot(camera.position.x - t.x, camera.position.z - t.z) < 28 && Math.abs(camera.position.y - t.y) < 9);
    if (!shown && close) start();
    if (!shown) return null;
    counts.fill(0);
    shadow.visible = false;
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
      const won = landed ? SPOTS.find((x) => x.id === spin!.pocket)! : null;
      s.marker.visible = Boolean(won && spin!.sec > LAND_SEC + 0.5 && spin!.sec < END_SEC - 0.4);
      const under = here && !spin || here && spin!.sec < CLOSE_SEC ? spotAt(seat!.x, seat!.z) : undefined;
      const colour = won && SPOTS.find((x) => x.id === colourOf(won.id));
      const lit = won ? [won, colour] : [under, undefined];
      s.glow.forEach((g, i) => {
        const spot = lit[i];
        g.visible = Boolean(spot);
        if (!spot) return;
        g.position.x = spot.x; g.position.z = spot.z;
        const T = 0.011;
        g.children.forEach((bar, k) => {
          if (k < 2) { bar.position.z = (k ? 1 : -1) * (spot.d - T) / 2; bar.scale.set(spot.w, 1, T); }
          else { bar.position.x = (k === 2 ? 1 : -1) * (spot.w - T) / 2; bar.scale.set(T, 1, spot.d - 2 * T); }
        });
      });
      s.glowMat.opacity = won ? 0.75 + 0.25 * Math.sin((spin!.sec - LAND_SEC) * 7) : 0.55;

      const left = casinoRoomLeft(career) - (bets && !bets.taken ? bets.chips.reduce((n, [, c]) => n + CASINO_BETS[c], 0) : 0);
      const signed = `${left}|${isHighRollerDay(career)}`;
      if (signed !== s.signed) {
        s.signed = signed;
        drawSign(s.canvas.getContext('2d')!, left, isHighRollerDay(career));
        s.signMap.needsUpdate = true;
      }

      // everyone's chips share the spots, so they stack on each other
      const high = new Map<string, number>();
      const mine = bets?.table === index ? bets.chips : [];
      let onTable = mine.length;
      const winning = landed && spin ? chipsWin(mine, spin.pocket) > 0 : false;
      drawBets(s, 'me', mine, FACES[0], here ? { x: seat!.x, z: Math.max(0.4, seat!.z) } : { x: 0.55, z: 0.5 }, high, dt);
      let f = 0;
      for (const [id, friend] of peers) {
        f++;
        const r = friend.roulette;
        if (r?.table !== index) continue;
        onTable += r.chips.length;
        drawBets(s, id, r.chips, FACES[1 + ((f - 1) % (FACES.length - 1))], { x: -0.1 + f * 0.22, z: 0.52 }, high, dt);
      }
      for (const key of s.laid.keys()) {
        const [who, i] = key.split('|');
        const has = who === 'me' ? mine : peers.get(who)?.roulette?.table === index ? peers.get(who)!.roulette!.chips : [];
        if (Number(i) >= has.length) s.laid.delete(key);
      }
      if (won) {
        const pile = high.get(won.id) ?? 0;
        s.marker.position.set(won.x + 0.036, FELT + 0.004 + Math.min(10, pile) * CHIP_H + 0.1 * (1 - ease((spin!.sec - LAND_SEC - 0.5) / 0.3)), won.z + 0.04);
      }

      if (here && seat) {
        // your own stacks are as tall as what you may still bet, so a spent limit or an empty wallet is an empty rail
        const purse = Math.min(left, career.dirtyCash - (bets && !bets.taken ? bets.chips.reduce((n, [, c]) => n + CASINO_BETS[c], 0) : 0));
        STACKS.forEach((stack, c) => {
          const n = Math.max(0, Math.min(10, Math.floor(purse / stack.worth)));
          const raise = seat.chip === c ? 0.012 : 0;
          for (let i = 0; i < n; i++) chipAt(s.root, c, stack.x + jitter(i + c) * 0.003, FELT + 0.004 + raise + i * CHIP_H, stack.z + jitter(i * 5 + c) * 0.003, jitter(i * 3 + c) * 3, FACES[0]);
        });
        if (roulette.open(index) && purse >= CASINO_BETS[seat.chip]) {
          chipAt(s.root, seat.chip, seat.x, FELT + 0.075 + Math.sin(simSec * 3) * 0.003, seat.z, 0, FACES[0]);
          shadow.visible = true;
          shadow.position.set(seat.x, FELT + 0.009, seat.z + 0.012).add(s.root.position);
        }
      }

      const was = s.was;
      const passed = (at: number) => Boolean(spin && was?.id === spin.id && was.sec < at && spin.sec >= at);
      if (loud > 0) {
        if (spin && spin.id !== was?.id && spin.sec < 0.6) playGameSfx('roulette_roll', loud * 0.8);
        if (passed(DROP_SEC)) playGameSfx('roulette_drop', loud);
        if (passed(SWEEP_SEC) && onTable) playGameSfx('chip_rake', loud * 0.8);
        if (passed(PAY_SEC) && winning) playGameSfx('chip_stack', loud);
        if (!landed && onTable !== s.chips) playGameSfx('chip_lay', loud);
      }
      s.chips = onTable;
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
    pos.set(0.36 + (-0.62 - 0.36) * w, 1.98 + (1.66 - 1.98) * w, 0.98 + (0.6 - 0.98) * w);
    look.set(0.3 + (-0.8 - 0.3) * w, 0.9, 0.06 + (-0.12 - 0.06) * w);
    pos.add(shown[seat.table].root.position); look.add(shown[seat.table].root.position);
    pos.lerpVectors(from, pos, k); look.lerpVectors(aim, look, k);
    return { pos, look };
  };

  return {
    sync,
    dispose: () => {
      for (const s of shown ?? []) scene.remove(s.root);
      for (const m of [...bodies.flat(), ...faces, shadow]) scene.remove(m);
      for (const x of owned) x.dispose();
      shown = null;
    },
  };
}
