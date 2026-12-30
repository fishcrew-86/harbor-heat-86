import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import prizesUrl from '../../assets/models/prizes.glb?url';
import { CRACKER_FEE } from '../data/cracker';
import { findPlacement } from '../data/sites';
import type { CityConfig, LockedCrateKind, Vec3 } from '../data/types';
import { CRATE_LOOT, RARITIES, RARITY_STYLE, REEL_CELLS, REEL_FADE_SEC, REEL_MAIN_SHARE, REEL_SHOWN_SEC, REEL_SPIN_SEC, reelEase, type CrateLoot } from '../sim/lockedCrates';
import type { CrateReveal } from '../sim/lockedCratesModule';
import { createCracker, WORK_AT } from './crackerDen';
import { createCrateBurst } from './crateBurst';
import { CRATE_MODELS, createLockedCrateRig } from './lockedCrateMesh';

/**
 * The crate reel (#15), floating over the Cracker's bench where the whole crew can watch. At rest it holds one prize of
 * each rarity and his price. When he opens a crate the cards whip past the marker and ease onto the prize the sim already
 * rolled, and the crate on the bench opens to let it out (crateBurst.ts); it decides nothing. Sim time drives it, so every player sees the same spin.
 */

/** Sizes in the board's own pixels */
const CARD_W = 224, CARD_H = 300, GAP = 12, PITCH = CARD_W + GAP;
const WIN = { x: 30, y: 30, w: PITCH * 5, h: 330 };
const BAR = { x: 30, y: 378, w: WIN.w, h: 78 };
const W = WIN.w + 60, H = BAR.y + BAR.h + 30;
const METRES = 3.9 / W;
/** Its middle (m over his floor): clear of his head, and of the crew's in front of him */
const HEIGHT = 2.95;
/** Seen from here on (m): it is an underground room, out of everybody else's sight */
const NEAR = 30;
/** How far past the prize the main run carries before easing back onto it */
const OVERSHOOT = CARD_W * 0.28;
const PINK = '#ff2e88', GOLD = '#ffd23f', DARK = '#141529';
const FONT = `'Arial Black', Impact, sans-serif`;

const LOOT: readonly CrateLoot[] = RARITIES.flatMap((r) => CRATE_LOOT[r]);
const COLS = 5, ROWS = Math.ceil(LOOT.length / COLS);
/** One of each rarity, the better one, for the reel at rest */
const RESTING = RARITIES.map((r) => LOOT.indexOf([...CRATE_LOOT[r]].sort((a, b) => b.value - a.value)[0]));

const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

function canvasTexture(w: number, h: number): { ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { ctx: canvas.getContext('2d')!, texture };
}

/** Every card on one sheet: the prize lit in its rarity's colour, and what it sells for (red when that is under his fee) */
function drawCards(ctx: CanvasRenderingContext2D, pictures?: HTMLCanvasElement): void {
  LOOT.forEach((loot, i) => {
    const x = (i % COLS) * CARD_W, y = Math.floor(i / COLS) * CARD_H, { color } = RARITY_STYLE[loot.rarity];
    ctx.fillStyle = '#150c21';
    ctx.fillRect(x, y, CARD_W, CARD_H);
    const glow = ctx.createRadialGradient(x + CARD_W / 2, y + 120, 10, x + CARD_W / 2, y + 120, 170);
    glow.addColorStop(0, `${color}66`);
    glow.addColorStop(1, `${color}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, CARD_W, CARD_H);
    if (pictures) ctx.drawImage(pictures, x, y, CARD_W, CARD_H, x, y + 4, CARD_W, CARD_H);
    ctx.fillStyle = color;
    ctx.fillRect(x, y + CARD_H - 14, CARD_W, 14);
    ctx.font = `900 40px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = loot.value < CRACKER_FEE ? '#ff7989' : '#fff4e2';
    ctx.fillText(`$${loot.value.toLocaleString('en-US')}`, x + CARD_W / 2, y + CARD_H - 30, CARD_W - 16);
  });
}

/** The prizes' models, each drawn once in its place on the sheet */
function photograph(models: THREE.Object3D): HTMLCanvasElement {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(CARD_W * COLS, CARD_H * ROWS, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setScissorTest(true);
  const high = CARD_H - 70, camera = new THREE.PerspectiveCamera(22, CARD_W / high, 0.1, 50);
  LOOT.forEach((loot, i) => {
    const model = models.getObjectByName(loot.id)?.clone();
    if (!model) return console.warn(`No model of ${loot.id}`);
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff0d8, 3.4);
    sun.position.set(2, 4, 4);
    const rims = [-1, 1].map((side) => {
      const rim = new THREE.DirectionalLight(RARITY_STYLE[loot.rarity].color, 3);
      rim.position.set(side * 3, 0.5, -2);
      return rim;
    });
    scene.add(model, new THREE.HemisphereLight(0xe8ecff, 0x40304a, 2.2), sun, ...rims);
    const box = new THREE.Box3().setFromObject(model), mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const away = Math.max(size.y * 1.12, Math.hypot(size.x, size.z) * (high / CARD_W) * 0.98) * 2.7;
    camera.position.copy(mid).add(new THREE.Vector3(0.55, 0.42, 1).normalize().multiplyScalar(away));
    camera.lookAt(mid);
    const at = [(i % COLS) * CARD_W, (ROWS - 1 - Math.floor(i / COLS)) * CARD_H + 70, CARD_W, high] as const;
    renderer.setViewport(...at);
    renderer.setScissor(...at);
    renderer.render(scene, camera);
  });
  const sheet = document.createElement('canvas');
  sheet.width = CARD_W * COLS;
  sheet.height = CARD_H * ROWS;
  sheet.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  renderer.dispose();
  renderer.forceContextLoss(); // browsers allow only a few at a time
  return sheet;
}

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
/** The window: which card is under each pixel, blurred along the run while it whips past */
const FRAGMENT = `
uniform sampler2D cards; uniform float strip[${REEL_CELLS}]; uniform float x; uniform float blur; uniform float pop; uniform float dim; uniform float flash; uniform int won; uniform vec3 tint;
varying vec2 vUv;
const vec2 SIZE = vec2(${WIN.w}.0, ${WIN.h}.0); const vec2 CARD = vec2(${CARD_W}.0, ${CARD_H}.0); const float PITCH = ${PITCH}.0;
vec3 card(float cell, vec2 at, vec2 dx, vec2 dy) {
  float loot = strip[int(cell)];
  vec2 grid = vec2(${COLS}.0, ${ROWS}.0), tile = vec2(mod(loot, grid.x), floor(loot / grid.x));
  vec2 inside = clamp(at / CARD, 0.004, 0.996);
  vec2 uv = (tile + inside) / grid;
  vec2 k = 1.0 / (CARD * grid);
  return textureGrad(cards, vec2(uv.x, 1.0 - uv.y), dx * k, dy * k).rgb;
}
vec3 look(vec2 p, vec2 dx, vec2 dy) {
  float along = p.x + x, cell = floor(along / PITCH);
  vec2 at = vec2(along - cell * PITCH - ${GAP / 2}.0, p.y - (SIZE.y - CARD.y) * 0.5);
  if (cell < 0.0 || cell >= ${REEL_CELLS}.0 || at.x < 0.0 || at.y < 0.0 || at.x > CARD.x || at.y > CARD.y) return vec3(0.004, 0.001, 0.008);
  return card(cell, at, dx, dy) * (won >= 0 && int(cell) != won ? dim : 1.0);
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * SIZE, dx = dFdx(p), dy = dFdy(p);
  vec3 c = vec3(0.0);
  if (blur < 1.0) c = look(p, dx, dy);
  else { for (int i = 0; i < 12; i++) c += look(p + vec2((float(i) / 11.0 - 0.5) * blur, 0.0), dx, dy); c /= 12.0; }
  if (won >= 0) { // the prize, larger than the rest and edged in its colour
    vec2 mid = vec2(float(won) * PITCH + ${GAP / 2}.0 + CARD.x * 0.5 - x, SIZE.y * 0.5), at = (p - mid) / pop + CARD * 0.5;
    vec2 edge = min(at, CARD - at);
    float in_ = min(edge.x, edge.y);
    if (in_ > 0.0) c = in_ < 6.0 ? tint : card(float(won), at, dx, dy);
    else c += tint * 0.55 * exp(in_ / 16.0);
  }
  vec2 off = abs(p - vec2(SIZE.x, SIZE.y) * 0.5) / CARD; // the flash is round the prize, not over it
  c += tint * flash * smoothstep(0.45, 0.6, max(off.x, off.y)) * exp(-pow((p.x / SIZE.x - 0.5) * 2.6, 2.0));
  c *= smoothstep(0.0, 0.07, vUv.x) * smoothstep(0.0, 0.07, 1.0 - vUv.x) * 0.92 + 0.08;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** What the bar under the reel says */
type Bar = { say: 'fee'; ready: boolean } | { say: 'working' } | { say: 'won'; loot: CrateLoot };

function drawFrame(ctx: CanvasRenderingContext2D, bar: Bar): void {
  const edge = bar.say === 'won' ? RARITY_STYLE[bar.loot.rarity].color : PINK;
  ctx.clearRect(0, 0, W, H);
  const back = ctx.createLinearGradient(0, 0, 0, H);
  back.addColorStop(0, '#210b33');
  back.addColorStop(1, '#0b0416');
  ctx.fillStyle = back;
  ctx.fillRect(6, 6, W - 12, H - 12);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 6;
  ctx.strokeRect(9, 9, W - 18, H - 18);
  ctx.clearRect(WIN.x, WIN.y, WIN.w, WIN.h); // the cards are behind it
  if (bar.say !== 'fee') {
    ctx.fillStyle = GOLD;
    for (const [y, tip] of [[WIN.y - 6, 34], [WIN.y + WIN.h + 6, -34]]) {
      ctx.beginPath();
      ctx.moveTo(W / 2 - 24, y);
      ctx.lineTo(W / 2 + 24, y);
      ctx.lineTo(W / 2, y + tip);
      ctx.fill();
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (bar.say === 'working') return;
  if (bar.say === 'won') {
    ctx.font = `900 74px ${FONT}`;
    ctx.fillStyle = edge;
    ctx.shadowColor = edge;
    ctx.shadowBlur = 26;
    ctx.fillText(`$${bar.loot.value.toLocaleString('en-US')}`, W / 2, BAR.y + 66);
    ctx.shadowBlur = 0;
    return;
  }
  ctx.fillStyle = bar.ready ? GOLD : '#2a1a3d';
  ctx.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
  const price = `$${CRACKER_FEE.toLocaleString('en-US')}`;
  ctx.font = `900 48px ${FONT}`;
  ctx.fillStyle = bar.ready ? DARK : '#a48dbd';
  ctx.fillText(price, W / 2 + (bar.ready ? 36 : 0), BAR.y + 57);
  if (!bar.ready) return;
  const x = W / 2 - ctx.measureText(price).width / 2 - 40;
  ctx.fillRect(x - 28, BAR.y + 11, 56, 56);
  ctx.fillStyle = GOLD;
  ctx.font = `900 38px ${FONT}`;
  ctx.fillText('E', x, BAR.y + 53);
}

export interface CrackerBoard {
  readonly root: THREE.Group;
  /** `ready`: you stand at his bench with a crate and the money */
  update(reveal: CrateReveal | null, nowSec: number, eye: Vec3, ready: boolean): void;
}

export function createCrackerBoard(city: CityConfig): CrackerBoard {
  const root = new THREE.Group(), spot = city.placements.cracker && findPlacement(city.sites, city.placements.cracker)?.node;
  if (!spot) return { root, update() {} };
  root.position.set(spot.x, spot.baseY, spot.z);
  root.rotation.y = spot.yaw ?? 0;
  root.visible = false;

  const sheet = canvasTexture(CARD_W * COLS, CARD_H * ROWS), frame = canvasTexture(W, H);
  const uniforms = {
    cards: { value: sheet.texture }, strip: { value: new Array<number>(REEL_CELLS).fill(0) }, x: { value: 0 }, blur: { value: 0 }, pop: { value: 1 },
    dim: { value: 1 }, flash: { value: 0 }, won: { value: -1 }, tint: { value: new THREE.Color() },
  };
  const board = new THREE.Group();
  board.position.set(0, HEIGHT, -0.7); // clear of the wall behind him
  board.rotation.x = 0.16;
  const cards = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w * METRES, WIN.h * METRES), new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, toneMapped: false }));
  cards.position.set(0, (H / 2 - WIN.y - WIN.h / 2) * METRES, -0.006);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W * METRES, H * METRES), new THREE.MeshBasicMaterial({ map: frame.texture, transparent: true, toneMapped: false, fog: false }));
  const back = new THREE.Mesh(new THREE.BoxGeometry(W * METRES, H * METRES, 0.03), new THREE.MeshStandardMaterial({ color: 0x14081f, roughness: 0.7 }));
  back.position.z = -0.03;
  board.add(back, cards, face);
  const cracker = createCracker();
  const burst = createCrateBurst();
  burst.root.position.set(WORK_AT.x, 0, WORK_AT.z);
  root.add(board, cracker.root, burst.root);
  const crates = new Map<LockedCrateKind, ReturnType<typeof createLockedCrateRig>>();

  let shown = '', loading = false, seq = -1;
  const say = (bar: Bar) => {
    const key = JSON.stringify(bar);
    if (key === shown) return;
    shown = key;
    drawFrame(frame.ctx, bar);
    frame.texture.needsUpdate = true;
  };
  const deal = (loot: readonly number[]) => { uniforms.strip.value = Array.from({ length: REEL_CELLS }, (_, i) => loot[i % loot.length]); };
  /** The crate he works on, on the bench: it rattles until the lock gives, then its lid flies up */
  const work = (kind: LockedCrateKind | null, t: number) => {
    for (const [k, rig] of crates) rig.root.visible = k === kind;
    if (!kind) return;
    let rig = crates.get(kind);
    if (!rig) {
      rig = createLockedCrateRig(kind);
      rig.halo.removeFromParent();
      crates.set(kind, rig);
      root.add(rig.root);
    }
    const shake = t < REEL_SPIN_SEC ? Math.max(0, Math.sin(t * 5)) * 0.03 : 0, open = Math.max(0, t - REEL_SPIN_SEC - 0.04);
    rig.lid.rotation.x = -2.25 * (1 - Math.exp(-open * 9) * Math.cos(open * 11));
    rig.root.position.copy(WORK_AT).y += 0.14 + Math.max(0, 0.05 * Math.sin(open * 16)) * Math.exp(-open * 7);
    rig.root.rotation.set(0, -0.15 + Math.sin(t * 47) * shake, Math.sin(t * 39) * shake);
  };

  return {
    root,
    update(reveal, nowSec, eye, ready) {
      root.visible = Math.hypot(eye.x - spot.x, eye.y - spot.baseY, eye.z - spot.z) < NEAR;
      if (!root.visible) return burst.update(null, 'scrap', '', 0);
      if (!loading) {
        loading = true;
        drawCards(sheet.ctx);
        void new GLTFLoader().loadAsync(prizesUrl).then(({ scene }) => {
          drawCards(sheet.ctx, photograph(scene));
          sheet.texture.needsUpdate = true;
          burst.prizes(scene);
        }).catch((err) => console.warn('No models of the prizes', err)); // the cards keep their prices
      }
      board.position.y = HEIGHT + Math.sin(nowSec * 1.1) * 0.015;
      const t = reveal ? nowSec - reveal.startSec : Infinity;
      cracker.update(nowSec, eye, t >= 0 && t < REEL_SPIN_SEC, t >= REEL_SPIN_SEC && t < REEL_SHOWN_SEC - REEL_FADE_SEC ? t - REEL_SPIN_SEC : null);
      if (!reveal || t < 0 || t >= REEL_SHOWN_SEC - REEL_FADE_SEC) {
        if (seq !== 0) deal(RESTING);
        seq = 0;
        Object.assign(uniforms.x, { value: 0 });
        uniforms.blur.value = uniforms.flash.value = 0;
        uniforms.won.value = -1;
        work(null, 0);
        burst.update(null, 'scrap', '', 0);
        return say({ say: 'fee', ready });
      }
      const { roll } = reveal;
      if (seq !== reveal.seq) {
        seq = reveal.seq;
        deal(roll.strip.map((l) => LOOT.findIndex((o) => o.id === l.id)));
      }
      // the marker sits mid-window: the run eases out a little past the prize, then settles back onto it
      const from = PITCH * 1.5 - WIN.w / 2 + PITCH, end = roll.stopIndex * PITCH + GAP / 2 + roll.stopOffset * CARD_W - WIN.w / 2;
      const main = REEL_SPIN_SEC * REEL_MAIN_SHARE, c = Math.min(1, t / main), far = end + OVERSHOOT - from;
      uniforms.x.value = t < main ? from + far * reelEase(c) : end + OVERSHOOT * (1 - easeInOut(Math.min(1, (t - main) / (REEL_SPIN_SEC - main))));
      uniforms.blur.value = t < main ? Math.min(CARD_W, (4 * (1 - c) ** 3 * far) / main / 40) : 0;
      const since = t - REEL_SPIN_SEC, done = since >= 0;
      uniforms.won.value = done ? roll.stopIndex : -1;
      uniforms.tint.value.set(RARITY_STYLE[roll.rarity].color);
      uniforms.flash.value = done ? Math.max(0, 0.45 - since * 0.8) : 0;
      uniforms.dim.value = done ? 1 - 0.65 * Math.min(1, since / 0.3) : 1;
      uniforms.pop.value = !done ? 1 : since < 0.16 ? 1 + 0.14 * (since / 0.16) : since < 0.45 ? 1.14 - 0.07 * easeInOut((since - 0.16) / 0.29) : 1.07;
      work(roll.tier, t);
      burst.update(done ? since : null, roll.rarity, roll.loot.id, WORK_AT.y + CRATE_MODELS[roll.tier].cut);
      say(done ? { say: 'won', loot: roll.loot } : { say: 'working' });
    },
  };
}
