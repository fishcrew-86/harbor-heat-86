import * as THREE from 'three';
import { rankOf, type Card } from '../sim/blackjack';
import { FONT, picture, printed } from './casinoChips';

/** Playing cards for the casino's tables (#884): one sheet with every face and the back, and all cards drawn at once */
export const CARD = { w: 0.094, h: 0.1335 } as const;
const COLS = 13, ROWS = 5, CELL_W = 148, CELL_H = 210;
const BACK = { col: 0, row: 4 };
const INK = '#17141a', RED = '#c2231c', PAPER = '#fbf7ec';
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/** Spade, heart, club or diamond, `s` high, round its middle */
function suitMark(g: CanvasRenderingContext2D, suit: number, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.fillStyle = suit % 2 ? RED : INK;
  g.beginPath();
  if (suit === 3) { g.moveTo(0, -0.5); g.quadraticCurveTo(0.16, -0.2, 0.37, 0); g.quadraticCurveTo(0.16, 0.2, 0, 0.5); g.quadraticCurveTo(-0.16, 0.2, -0.37, 0); g.quadraticCurveTo(-0.16, -0.2, 0, -0.5); }
  else if (suit === 2) { for (const [cx, cy] of [[0, -0.25], [-0.22, 0.08], [0.22, 0.08]]) { g.moveTo(cx + 0.22, cy); g.arc(cx, cy, 0.22, 0, 7); } g.rect(-0.06, -0.15, 0.12, 0.35); }
  else {
    const k = suit === 1 ? 1 : -1, o = suit === 1 ? 0 : -0.06; // a spade is a heart upside down on a stalk
    g.moveTo(0, o + k * 0.46); g.bezierCurveTo(-0.62, o + k * 0.02, -0.46, o - k * 0.5, -0.2, o - k * 0.44); g.quadraticCurveTo(-0.05, o - k * 0.4, 0, o - k * 0.22);
    g.quadraticCurveTo(0.05, o - k * 0.4, 0.2, o - k * 0.44); g.bezierCurveTo(0.46, o - k * 0.5, 0.62, o + k * 0.02, 0, o + k * 0.46);
  }
  g.fill();
  if (suit % 2 === 0) { g.beginPath(); g.moveTo(-0.03, 0.1); g.quadraticCurveTo(-0.03, 0.42, -0.17, 0.5); g.lineTo(0.17, 0.5); g.quadraticCurveTo(0.03, 0.42, 0.03, 0.1); g.fill(); }
  g.restore();
}

function sheet(): THREE.CanvasTexture {
  return picture(COLS * CELL_W, ROWS * CELL_H, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const blank = (x: number, y: number) => { g.beginPath(); g.roundRect(x + 2, y + 2, CELL_W - 4, CELL_H - 4, 13); g.fillStyle = PAPER; g.fill(); g.strokeStyle = '#a79f8d'; g.lineWidth = 2.5; g.stroke(); };
    for (let c = 0; c < 52; c++) {
      const suit = Math.floor(c / 13), rank = rankOf(c), x = (c % 13) * CELL_W, y = suit * CELL_H;
      blank(x, y);
      // big corners, to read from a stool, and the same ones upside down
      for (const turn of [0, Math.PI]) {
        g.save(); g.translate(x + CELL_W / 2, y + CELL_H / 2); g.rotate(turn);
        g.fillStyle = suit % 2 ? RED : INK; g.font = `bold 68px ${FONT}`;
        g.fillText(RANKS[rank], -CELL_W / 2 + 36, -CELL_H / 2 + 40, 56);
        suitMark(g, suit, -CELL_W / 2 + 36, -CELL_H / 2 + 88, 34);
        g.restore();
      }
      const court = rank > 9;
      if (court) { g.fillStyle = suit % 2 ? '#f3d9c4' : '#d9dcea'; g.beginPath(); g.roundRect(x + 64, y + 62, 62, 92, 8); g.fill(); g.strokeStyle = '#c9973a'; g.lineWidth = 4; g.stroke(); }
      suitMark(g, suit, x + (court ? 95 : 90), y + (court ? 124 : 118), rank === 0 ? 92 : court ? 48 : 70);
      if (court) { // a crown over the suit: three points for a king, one for a queen, a feather's slant for a jack
        g.fillStyle = '#c9973a'; g.beginPath(); g.moveTo(x + 76, y + 94);
        for (const [px, py] of rank === 12 ? [[74, 72], [85, 82], [95, 68], [105, 82], [116, 72], [114, 94]] : rank === 11 ? [[80, 80], [95, 68], [110, 80], [114, 94]] : [[76, 82], [116, 70], [114, 94]]) g.lineTo(x + px, y + py);
        g.fill();
      }
    }
    const bx = BACK.col * CELL_W, by = BACK.row * CELL_H;
    blank(bx, by);
    g.save();
    g.beginPath(); g.roundRect(bx + 11, by + 11, CELL_W - 22, CELL_H - 22, 8); g.fillStyle = '#8c1f35'; g.fill(); g.clip();
    g.strokeStyle = '#e2b45a'; g.lineWidth = 3;
    for (let i = -CELL_H; i < CELL_W + CELL_H; i += 20) { g.beginPath(); g.moveTo(bx + i, by); g.lineTo(bx + i + CELL_H, by + CELL_H); g.moveTo(bx + i, by); g.lineTo(bx + i - CELL_H, by + CELL_H); g.stroke(); }
    g.restore();
    g.strokeStyle = '#e2b45a'; g.lineWidth = 3; g.beginPath(); g.roundRect(bx + 11, by + 11, CELL_W - 22, CELL_H - 22, 8); g.stroke();
  });
}

export function createCards(scene: THREE.Scene, own: <T extends { dispose(): void }>(x: T) => T, most: number) {
  const material = printed(own, sheet());
  material.alphaTest = 0.5;
  // each card shows its own part of the sheet
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec2 cell;\n${shader.vertexShader}`.replace('#include <uv_vertex>',
      `#include <uv_vertex>\n  vec2 onSheet = (uv + cell) / vec2(${COLS}.0, ${ROWS}.0);\n  vMapUv = onSheet;\n  vEmissiveMapUv = onSheet;`);
  };
  const plane = own(new THREE.PlaneGeometry(CARD.w, CARD.h).rotateX(-Math.PI / 2));
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 2);
  cells.setUsage(THREE.DynamicDrawUsage);
  plane.setAttribute('cell', cells);
  const mesh = own(new THREE.InstancedMesh(plane, material, most * 2));
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);
  let count = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), turned = new THREE.Quaternion(), over = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(0, 0, 1);
  const side = (col: number, row: number, flip: number) => {
    m4.compose(p, q.copy(turned).multiply(over.setFromAxisAngle(along, flip)), one);
    mesh.setMatrixAt(count, m4);
    cells.setXY(count, col, ROWS - 1 - row);
    count++;
  };
  return {
    begin: () => { count = 0; },
    /** A card on a table, in the table's own metres. `turn`: on the felt. `flip`: 0 face up, pi face down. */
    at: (table: THREE.Object3D, c: Card, x: number, y: number, z: number, turn: number, flip: number) => {
      if (count + 2 > most * 2) return;
      p.set(x, y, z).applyMatrix4(table.matrixWorld);
      turned.setFromAxisAngle(up, turn).premultiply(table.quaternion);
      side(c % 13, Math.floor(c / 13), flip);
      side(BACK.col, BACK.row, flip + Math.PI);
    },
    end: (visible: boolean) => { mesh.count = count; mesh.visible = visible; mesh.instanceMatrix.needsUpdate = true; cells.needsUpdate = true; },
    dispose: () => { scene.remove(mesh); },
  };
}
