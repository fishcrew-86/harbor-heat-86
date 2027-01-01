import * as THREE from 'three';
import { CASINO_BETS } from '../modes/casinoGamble';
import { artParts } from './artModels';
import { bayColor } from './crewMarkers';

/** The chips, tags and printed felt the casino's tables share (rouletteRig.ts, blackjackRig.ts) */

/** Small enough that four players' piles stand side by side on one number */
const CHIP_SIZE = new THREE.Vector3(0.71, 0.86, 0.71);
export const CHIP_H = 0.0082;
/** Chips side by side */
export const CHIP_W = 0.056;
const CHIP_COLOURS = [0x2c62b8, 0xd8861c, 0x6d3a9c];
const CHIP_TEXT = ['250', '1K', '2.5K'];
export const FONT = '"Arial Narrow", Arial, sans-serif';
const TAU = Math.PI * 2;

export const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
export const jitter = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v) - 0.5; };

/** Bay colours are pale for name tags: deeper on a chip, to tell them apart on the felt */
const deeper = (bay: number): number => { const c = new THREE.Color(bayColor(bay)), hsl = c.getHSL({ h: 0, s: 0, l: 0 }); return c.setHSL(hsl.h, hsl.s, hsl.l * 0.74).getHex(); };
const MARKS = [1, 2, 3, 4, 5, 6, 7, 8].map(deeper);
/** The face of a friend's chips is the colour of their name tag. Yours are always white. */
export const YOURS = 0xfff6e2;
export const marked = (bay: number): number => MARKS[(Math.max(1, bay) - 1) % MARKS.length];

/** Fewest chips that make this much, biggest first */
export function stackFor(worth: number): number[] {
  const out: number[] = [];
  for (let c = CASINO_BETS.length - 1; c >= 0; c--) while (worth >= CASINO_BETS[c] && out.length < 40) { out.push(c); worth -= CASINO_BETS[c]; }
  return out;
}

export function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
type Own = <T extends { dispose(): void }>(x: T) => T;
/** Something printed on the felt, a chip or a card: lit a little by itself, so it reads at night */
export const printed = (own: Own, map: THREE.Texture, clear = false): THREE.MeshStandardMaterial =>
  own(new THREE.MeshStandardMaterial({ map: own(map), roughness: 0.85, transparent: clear, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));

/** Every chip on a game's tables, by which one it is: its body, and the printed face on top. All drawn at once. */
export function createChips(scene: THREE.Scene, own: Own, most: number) {
  const disc = own(new THREE.CircleGeometry(0.0285, 24).rotateX(-Math.PI / 2));
  const kinds = CASINO_BETS.map((_, c) => {
    const print = picture(128, 128, (g) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = `#${CHIP_COLOURS[c].toString(16).padStart(6, '0')}`; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 56, 0, TAU); g.stroke();
      g.fillStyle = '#1a1418'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 54px ${FONT}`; g.fillText(CHIP_TEXT[c], 64, 68, 96);
    });
    return { count: 0, face: new THREE.InstancedMesh(disc, printed(own, print), most),
      body: artParts('roulette_chip', { paint: CHIP_COLOURS[c] }).map((p) => new THREE.InstancedMesh(p.geometry, p.material, most)) };
  });
  const meshes = kinds.flatMap(({ body, face }) => [...body, face]);
  for (const m of meshes) { m.frustumCulled = false; m.count = 0; own(m); scene.add(m); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), tone = new THREE.Color();
  return {
    begin: () => { for (const k of kinds) k.count = 0; },
    /** A chip on a table, in the table's own metres. `face`: whose it is. */
    at: (table: THREE.Object3D, c: number, x: number, y: number, z: number, turn: number, face: number) => {
      const k = kinds[c], i = k.count;
      if (i >= most) return;
      k.count++;
      m4.compose(p.set(x, y, z).applyMatrix4(table.matrixWorld), q.setFromAxisAngle(up, turn), CHIP_SIZE);
      for (const b of k.body) b.setMatrixAt(i, m4);
      m4.setPosition(p.x, p.y + 0.0105 * CHIP_SIZE.y, p.z);
      k.face.setMatrixAt(i, m4);
      k.face.setColorAt(i, tone.setHex(face));
    },
    end: (visible: boolean) => {
      for (const { count, body, face } of kinds) {
        for (const mesh of [...body, face]) { mesh.count = count; mesh.visible = visible; mesh.instanceMatrix.needsUpdate = true; }
        if (face.instanceColor) face.instanceColor.needsUpdate = true;
      }
    },
    dispose: () => { for (const m of meshes) scene.remove(m); },
  };
}

/** A small tag that floats over the felt, a line of text for each row. `snug`: no wider than its text. */
export function createTag(scene: THREE.Scene, own: Own, rows: number, snug = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 88 * rows;
  const map = own(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(own(new THREE.SpriteMaterial({ map, depthTest: false })));
  tag.scale.set(0.13, 0.13 * canvas.height / 256, 1);
  tag.center.set(0.5, 0);
  tag.renderOrder = 6;
  tag.visible = false;
  scene.add(tag);
  let tagged = '';
  return {
    hide: () => { tag.visible = false; },
    show: (lines: readonly { text: string; colour: number }[], x: number, y: number, z: number, table: THREE.Object3D) => {
      tag.visible = true;
      tag.position.set(x, y, z).applyMatrix4(table.matrixWorld);
      const key = JSON.stringify(lines);
      if (key === tagged) return;
      tagged = key;
      const g = canvas.getContext('2d')!, h = lines.length * 72 + 16, top = canvas.height - h;
      g.clearRect(0, 0, 256, canvas.height);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 58px ${FONT}`;
      const w = snug ? Math.min(252, Math.max(...lines.map((l) => g.measureText(l.text).width)) + 48) : 252;
      g.fillStyle = 'rgba(20, 14, 18, 0.86)'; g.beginPath(); g.roundRect(128 - w / 2, top + 2, w, h - 4, 22); g.fill();
      lines.forEach(({ text, colour }, i) => { g.fillStyle = `#${colour.toString(16).padStart(6, '0')}`; g.fillText(text, 128, top + 47 + i * 72, 232); });
      map.needsUpdate = true;
    },
    dispose: () => { scene.remove(tag); },
  };
}
export const dollars = (n: number): string => `$${n.toLocaleString('en-US')}`;
