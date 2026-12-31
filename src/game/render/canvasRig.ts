import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import knifeUrl from '../../assets/models/canvasKnife.glb?url';
import { playGameSfx } from '../audio/sfxPlayer';
import { bladeAt, cutProgress, MARGIN_M, pointAt, pull, RIP_SEC, SHOW_SEC, slashOf, type CanvasCutState, type CanvasCutting, type CanvasFrame } from '../sim/canvasCut';

/**
 * Cutting a canvas (#859), as the player sees it: a close view with the room still round its edges, the gloved hand and
 * knife, and a picture that is really cut along the line they made. It only reads the cut; the rules are in canvasCut.ts.
 */
const PX_PER_M = 640;
const LINEN = '#cdbb98';
const BOARD = 0x8a7355;
const WOOD = 0x2b211a;
const MOULD_M = 0.07;
/** The line is never drawn nearer the wood than this, or the frame would hide it and the blade */
const SEEN_M = 0.005;
/** The lamp over the picture: how much of its colour it shows whatever the room's light */
const LIT = 0.32;
/** Hand and knife are drawn a little over life size, or the blade is lost against the picture */
const BIG = 1.4;
const FOREARM_M = 0.44 * BIG;
/** The wrist of the fist in canvasKnife.glb */
const WRIST = new THREE.Vector3(0.074, 0.183, 0.02);
const RING = 2 * Math.PI * 27;

type Pt = { x: number; y: number };
const wobble = (n: number) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v) - 0.5; };

/** The edge of the piece that came out, in metres from the middle. What was ripped rather than cut is ragged. */
export function pieceOutline(cut: CanvasCutState): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < cut.line.length; i += 2) pts.push(pointAt(cut, cut.line[i], cut.line[i + 1]));
  if (!cut.ripped) return pts;
  for (let a = Math.ceil(cut.along * 14 + 0.01); a < 56; a++) {
    const tear = Math.abs(wobble(a + cut.seed)) < 0.09 ? 0.2 : 0.035;
    pts.push(pointAt(cut, a / 14, Math.max(0, tear * (0.6 + wobble(a * 3.1)))));
  }
  return pts;
}

/** Bare linen where the paint has come off beside a wrong stroke: [x, y, size] in metres. The deeper it went, the more is lost. */
function flakes(cut: CanvasCutState, i: number): [number, number, number][] {
  const deep = cut.line[i + 1] - MARGIN_M;
  if (deep <= 0) return [];
  const spread = 0.02 + deep * 1.6;
  return [0, 1, 2, 3].map((k) => {
    const p = pointAt(cut, cut.line[i], cut.line[i + 1] + (wobble(i + k * 7.7) + 0.35) * spread);
    return [p.x + wobble(i * 2.3 + k) * 0.02, p.y + wobble(i * 1.9 + k) * 0.02, 0.004 + Math.min(0.03, deep * 0.55) * (wobble(i * 3.1 + k) + 0.6)];
  });
}
/** One flake, no two the same shape */
const chip = (x: number, y: number, size: number): [Pt, Pt, Pt, Pt] => {
  const corner = (k: number): Pt => { const a = (k + 0.7 * wobble(x * 97 + k)) * 1.57 + x * 40, far = size * (0.9 + 0.9 * wobble(y * 83 + k * 5)); return { x: x + Math.cos(a) * far, y: y + Math.sin(a) * far }; };
  return [corner(0), corner(1), corner(2), corner(3)];
};
/** Half the width of the slash along its length: narrow, wide, then gone */
const gape = (t: number) => 0.004 + 0.012 * Math.sin(Math.PI * Math.min(1, t * 1.05));

/** The piece you took: the painting inside the line you cut, with raw linen along its edge */
export function cutPiece(image: HTMLCanvasElement, cut: CanvasCutState): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = image.width;
  out.height = image.height;
  const ctx = out.getContext('2d')!;
  tracePath(ctx, pieceOutline(cut), cut, image);
  ctx.save();
  ctx.clip();
  ctx.drawImage(image, 0, 0);
  const px = image.width / cut.w, at = (p: Pt): [number, number] => [(p.x + cut.w / 2) * px, (cut.h / 2 - p.y) * px];
  ctx.fillStyle = LINEN;
  for (let i = 0; i < cut.line.length; i += 2) for (const [x, y, size] of flakes(cut, i)) {
    ctx.beginPath();
    for (const c of chip(x, y, size)) ctx.lineTo(...at(c));
    ctx.fill();
  }
  ctx.restore();
  tracePath(ctx, pieceOutline(cut), cut, image);
  ctx.strokeStyle = LINEN;
  ctx.lineWidth = image.width * 0.005;
  ctx.stroke();
  const slash = slashOf(cut);
  if (slash) for (const [grow, op] of [[1.9, 'source-over'], [1, 'destination-out']] as const) {
    ctx.globalCompositeOperation = op;
    ctx.fillStyle = LINEN;
    ctx.beginPath();
    for (const side of [1, -1]) (side === 1 ? slash : [...slash].reverse()).forEach((p, k) => {
      const t = (side === 1 ? k : slash.length - 1 - k) / (slash.length - 1), [cx, cy] = at(p);
      const w = gape(t) * grow * px * side;
      ctx.lineTo(cx + w * 0.7, cy + w * 0.7);
    });
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  return out;
}
function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[], cut: CanvasCutState, image: HTMLCanvasElement): void {
  ctx.beginPath();
  for (const p of pts) ctx.lineTo((p.x / cut.w + 0.5) * image.width, (0.5 - p.y / cut.h) * image.height);
  ctx.closePath();
}

interface Hung {
  group: THREE.Group;
  image: HTMLCanvasElement;
  live: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  /** The cut as thin strips over the picture: bare linen, and the dark slit on it. Cheap to add to; the picture itself is not. */
  linen: Strip;
  slit: Strip;
  /** How much of the line is drawn, and whether the slash is */
  drawn: number;
  slashed: boolean;
  piece: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null;
  own: { dispose(): void }[];
}

/** Flat quads added one at a time, sending only the new ones to the graphics card */
class Strip {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly pos: THREE.BufferAttribute;
  private n = 0;
  constructor(color: string, glow: number, private readonly z: number, private readonly room: number) {
    this.pos = new THREE.BufferAttribute(new Float32Array(room * 18), 3).setUsage(THREE.DynamicDrawUsage);
    const normal = new THREE.BufferAttribute(new Float32Array(room * 18).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3);
    const geo = new THREE.BufferGeometry().setAttribute('position', this.pos).setAttribute('normal', normal);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, emissive: color, emissiveIntensity: glow, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
  }
  quad(a: Pt, b: Pt, c: Pt, d: Pt): void {
    if (this.n >= this.room) return;
    [a, b, c, a, c, d].forEach((p, k) => this.pos.setXYZ(this.n * 6 + k, p.x, p.y, this.z));
    this.pos.addUpdateRange(this.n * 18, 18);
    this.pos.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, ++this.n * 6);
  }
  line(a: Pt, b: Pt, wa: number, wb = wa): void {
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, tx = (b.x - a.x) / l, ty = (b.y - a.y) / l;
    // a little past each end, so stretches join without gaps
    const p = (q: Pt, end: number, w: number): Pt => ({ x: q.x + tx * end * 0.0015 - ty * w, y: q.y + ty * end * 0.0015 + tx * w });
    this.quad(p(a, -1, wa), p(b, 1, wb), p(b, 1, -wb), p(a, -1, -wa));
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

export function createCanvasRig(scene: THREE.Scene, cutting: CanvasCutting) {
  const hung = new Map<string, Hung>();
  const tool = new THREE.Group();
  const hand = new THREE.Group();
  const forearm = new THREE.Group();
  const arm = new THREE.Group();
  tool.scale.setScalar(BIG);
  hand.scale.setScalar(BIG);
  forearm.scale.setScalar(BIG);
  tool.visible = hand.visible = forearm.visible = arm.visible = false;
  const loader = new GLTFLoader();
  let asked = false;
  const load = () => {
    if (asked) return;
    asked = true;
    void loader.loadAsync(knifeUrl).then(({ scene: made }) => {
      for (const [part, name] of [[tool, 'knife'], [hand, 'fist'], [forearm, 'forearm']] as const) part.add(made.getObjectByName(name)!);
      let sleeve: THREE.Material | undefined;
      forearm.traverse((o) => { const mat = (o as THREE.Mesh).material as THREE.Material | undefined; if (mat?.name === 'sleeve') sleeve = mat; });
      // the upper arm, one metre long until it is stretched from the elbow to the shoulder
      arm.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.094, 1, 16).rotateX(Math.PI / 2).translate(0, 0, 0.5), sleeve));
      arm.add(new THREE.Mesh(new THREE.SphereGeometry(0.096, 16, 12), sleeve));
      for (const part of [tool, hand, forearm]) part.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!mat) return;
        // a little light of its own, or it is a black shape in a dark gallery
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = 0.16;
        // the tip is in the canvas and beside the frame's lip: drawn a little nearer, you still see where it cuts
        if (mat.name === 'steel' || mat.name === 'brass') {
          mat.polygonOffset = true;
          mat.polygonOffsetUnits = mat.name === 'steel' ? -40000 : -45000;
        }
      });
    }).catch((err) => console.warn('Could not load the canvas knife', err));
  };

  const view = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const from = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const tip = new THREE.Vector3(), out = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const grip = new THREE.Vector3(), handle = new THREE.Vector3(), edge = new THREE.Vector3(), third = new THREE.Vector3(), basis = new THREE.Matrix4();
  const shoulder = new THREE.Vector3(), wrist = new THREE.Vector3(), elbow = new THREE.Vector3();
  const follow = new THREE.Vector2();
  let now: CanvasFrame | null = null;
  let near = 0;
  let tick = 0, heard = '';
  let strained = false;

  function hang(frame: CanvasFrame, image: HTMLCanvasElement): void {
    load();
    const group = new THREE.Group();
    group.position.set(frame.x, frame.y, frame.z);
    group.rotation.y = frame.yaw;
    const live = document.createElement('canvas');
    live.width = Math.round(frame.w * PX_PER_M);
    live.height = Math.round(frame.h * PX_PER_M);
    const still = document.createElement('canvas');
    still.width = live.width;
    still.height = live.height;
    still.getContext('2d')!.drawImage(image, 0, 0, live.width, live.height);
    live.getContext('2d')!.drawImage(still, 0, 0);
    const texture = new THREE.CanvasTexture(live);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const own: { dispose(): void }[] = [texture];
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      group.add(mesh);
      own.push(geo, mat);
      return mesh;
    };
    part(new THREE.PlaneGeometry(frame.w, frame.h), new THREE.MeshStandardMaterial({ color: BOARD, roughness: 1 }), 0, 0, 0.012);
    part(new THREE.PlaneGeometry(frame.w, frame.h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: LIT }), 0, 0, 0.03);
    const wood = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.55 });
    const m = MOULD_M;
    for (const side of [-1, 1]) {
      part(new THREE.BoxGeometry(frame.w + 2 * m, m, 0.045), wood, 0, side * (frame.h + m) / 2, 0.0225);
      part(new THREE.BoxGeometry(m, frame.h, 0.045), wood, side * (frame.w + m) / 2, 0, 0.0225);
    }
    const linen = new Strip(LINEN, LIT, 0.0308, 4000), slit = new Strip('#0d0a08', 0, 0.0316, 800);
    group.add(linen.mesh, slit.mesh);
    own.push(linen, slit);
    scene.add(group);
    hung.set(frame.id, { group, image: still, live, texture, linen, slit, drawn: 0, slashed: false, piece: null, own });
  }

  /** Scores the picture along the part of the line that is new */
  function score(h: Hung, cut: CanvasCutState): void {
    const at = (i: number) => pointAt(cut, cut.line[i], Math.max(SEEN_M, cut.line[i + 1]));
    for (; h.drawn < cut.line.length - 2; h.drawn += 2) {
      const a = at(h.drawn), b = at(h.drawn + 2);
      h.linen.line(a, b, 0.0055);
      h.slit.line(a, b, 0.0024);
      for (const [x, y, r] of flakes(cut, h.drawn + 2)) h.linen.quad(...chip(x, y, r));
    }
    const slash = h.slashed ? null : slashOf(cut);
    if (!slash) return;
    h.slashed = true;
    playGameSfx('canvas_slash');
    for (let k = 1; k < slash.length; k++) {
      const wide = [gape((k - 1) / (slash.length - 1)), gape(k / (slash.length - 1))];
      h.linen.line(slash[k - 1], slash[k], wide[0] * 1.9, wide[1] * 1.9);
      h.slit.line(slash[k - 1], slash[k], wide[0], wide[1]);
    }
  }

  /** What is left in the frame, and the piece that comes away */
  function free(h: Hung, frame: CanvasFrame, cut: CanvasCutState): void {
    const map = new THREE.CanvasTexture(cutPiece(h.image, cut));
    map.colorSpace = THREE.SRGBColorSpace;
    const ctx = h.live.getContext('2d')!;
    tracePath(ctx, pieceOutline(cut), cut, h.live);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    h.texture.needsUpdate = true;
    h.slit.mesh.visible = h.linen.mesh.visible = false;
    const geo = new THREE.PlaneGeometry(frame.w, frame.h, 40, 24);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.85, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: LIT });
    h.piece = new THREE.Mesh(geo, mat);
    h.piece.frustumCulled = false;
    h.group.add(h.piece);
    h.own.push(map, geo, mat);
  }

  /** The canvas comes off the wall, hangs from your hands a moment, then rolls up from the bottom */
  function showPiece(piece: NonNullable<Hung['piece']>, frame: CanvasFrame, t: number): void {
    const ease = (a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b);
    piece.visible = t < 1;
    piece.position.set(0, -0.02 * ease(0, 0.2) - 0.9 * ease(0.93, 1) ** 2, 0.035 + 0.2 * ease(0, 0.2));
    piece.rotation.set(-0.1 * ease(0, 0.2), 0, 0.02 * Math.sin(t * 9) * (1 - ease(0.5, 0.7)));
    const p = piece.geometry.getAttribute('position');
    const rolled = ease(0.7, 0.94) * frame.h * 0.97, r = 0.045;
    for (let i = 0; i < p.count; i++) {
      const x = ((i % 41) / 40 - 0.5) * frame.w, y = (0.5 - Math.floor(i / 41) / 24) * frame.h;
      const under = -frame.h / 2 + rolled - y;
      const sway = 0.025 * Math.sin(x * 3 + t * 14) * (0.5 - y / frame.h) * ease(0, 0.2);
      if (under <= 0) p.setXYZ(i, x, y, sway);
      else p.setXYZ(i, x, y + under - r * Math.sin(under / r), sway + r * (1 - Math.cos(under / r)));
    }
    p.needsUpdate = true;
    piece.geometry.computeVertexNormals();
  }

  function sounds(cut: CanvasCutState, dt: number): void {
    if (cut.rip > 0 && !strained && !cut.done) playGameSfx('canvas_strain', 0.8);
    strained = cut.rip > 0;
    // a whole snip each time; straying off the line is heard sooner than the next one is due
    tick += dt * (1.2 + 0.7 * cut.push);
    if (!cut.cutting) return;
    const now = cut.scraping ? 'canvas_wood' : cut.off > MARGIN_M ? 'canvas_paint' : 'canvas_cut';
    if (tick < (now === heard ? 1 : 0.35)) return;
    tick = 0;
    heard = now;
    playGameSfx(now, now === 'canvas_wood' ? 0.7 : now === 'canvas_paint' ? Math.min(1, 0.55 + (cut.off - MARGIN_M) * 12) : 0.45 + 0.35 * cut.push);
  }

  function pose(frame: CanvasFrame, cut: CanvasCutState, taut: boolean, eye: THREE.Vector3): void {
    const b = pointAt(cut, cut.along, Math.max(SEEN_M, cut.off)), side = Math.min(3, Math.floor(cut.along));
    tip.copy(out).multiplyScalar(0.03 - (cut.cutting ? 0.004 : -0.014)).addScaledVector(across, b.x).addScaledVector(up, b.y);
    tip.x += frame.x; tip.y += frame.y; tip.z += frame.z;
    // it leans the way the canvas is about to drag it, so you can see a slip coming
    const lean = cut.cutting ? THREE.MathUtils.clamp(pull(cut, taut) * 5, -0.22, 0.22) : 0;
    const [tx, ty] = [[1, 0], [0, -1], [-1, 0], [0, 1]][side], [ix, iy] = [[0, -1], [-1, 0], [0, 1], [1, 0]][side];
    tip.addScaledVector(across, tx * -0.007).addScaledVector(up, ty * -0.007); // right at the end of the cut
    // always seen from its side, wherever it is from your eye; steeper where it has to clear the frame
    third.subVectors(eye, tip).normalize().multiplyScalar(0.55);
    const level = Math.min(0.02, third.y), turn = third.dot(across);
    handle.copy(out).multiplyScalar(side === 1 ? 1 : side === 2 ? 0.85 : 0.6);
    handle.addScaledVector(across, 0.8 + turn - ix * lean).addScaledVector(up, Math.min(-0.3, (side === 1 ? -0.55 : -0.32) + level - iy * lean)).normalize();
    edge.copy(across).multiplyScalar(tx).addScaledVector(up, ty).addScaledVector(handle, -(edge.dot(handle)));
    edge.addScaledVector(handle, -edge.dot(handle)).normalize();
    tool.position.copy(tip);
    tool.quaternion.setFromRotationMatrix(basis.makeBasis(edge, handle, third.crossVectors(edge, handle)));
    // the fist is closed round the handle and turned about it until its wrist points at the shoulder
    shoulder.copy(eye).addScaledVector(across, 0.4).addScaledVector(up, -0.9).addScaledVector(out, 0.02);
    edge.subVectors(shoulder, tip).addScaledVector(handle, -handle.dot(edge)).normalize();
    hand.position.copy(tip).addScaledVector(handle, 0.022 * BIG);
    hand.quaternion.setFromRotationMatrix(basis.makeBasis(edge, handle, third.crossVectors(edge, handle)));
    // the forearm carries on from the wrist, bent a little towards the shoulder
    wrist.copy(WRIST).multiplyScalar(BIG).applyQuaternion(hand.quaternion).add(hand.position);
    grip.copy(edge).multiplyScalar(0.74).addScaledVector(handle, 0.67);
    third.subVectors(shoulder, wrist).normalize().add(grip).normalize();
    elbow.copy(wrist).addScaledVector(third, FOREARM_M);
    forearm.position.copy(wrist);
    forearm.lookAt(elbow);
    arm.position.copy(elbow);
    arm.lookAt(shoulder);
    arm.children[0]?.scale.set(1, 1, elbow.distanceTo(shoulder));
  }

  scene.add(tool, hand, forearm, arm);
  return {
    hang,
    takeDown(id: string): void {
      const h = hung.get(id);
      if (!h) return;
      scene.remove(h.group);
      for (const o of h.own) o.dispose();
      hung.delete(id);
    },
    /** Call before the camera moves. Returns the close view, or null to leave the camera alone. */
    sync(camera: THREE.PerspectiveCamera, dt: number): { pos: THREE.Vector3; look: THREE.Vector3 } | null {
      const a = cutting.active;
      if (!a) {
        tool.visible = hand.visible = forearm.visible = arm.visible = false;
        if (now) { const h = hung.get(now.id); if (h?.piece) h.piece.visible = false; }
        now = null;
        return null;
      }
      const { frame, cut } = a;
      out.set(Math.sin(frame.yaw), 0, Math.cos(frame.yaw));
      across.set(Math.cos(frame.yaw), 0, -Math.sin(frame.yaw));
      const b = bladeAt(cut);
      if (now !== frame) {
        now = frame;
        near = 0;
        from.pos.copy(camera.position);
        from.look.set(0, 0, -1.5).applyQuaternion(camera.quaternion).add(camera.position);
        follow.set(b.x, b.y);
      }
      const h = hung.get(frame.id);
      if (h) {
        score(h, cut);
        if (cut.done && !h.piece) { free(h, frame, cut); playGameSfx(cut.ripped ? 'canvas_rip' : 'canvas_free'); }
        if (h.piece) showPiece(h.piece, frame, Math.min(1, a.shown / SHOW_SEC));
      }
      sounds(cut, dt);

      // close on the picture and drifting after the blade, but never so close that the room is lost
      near = Math.min(1, near + dt / 0.5);
      const k = 1 - Math.exp(-3 * dt);
      follow.x += ((cut.done ? 0 : b.x) - follow.x) * k;
      follow.y += ((cut.done ? 0 : b.y) - follow.y) * k;
      const back = cut.done ? Math.max(frame.h * 1.35, frame.w * 0.85) : 1.18;
      const strain = cut.rip / RIP_SEC;
      view.look.set(frame.x, frame.y, frame.z).addScaledVector(across, follow.x * 0.62).addScaledVector(up, follow.y * (follow.y < 0 ? 0.95 : 0.6));
      view.pos.copy(view.look).addScaledVector(out, back + strain * 0.12).addScaledVector(across, follow.x * 0.12).addScaledVector(up, 0.05);
      const s = near * near * (3 - 2 * near);
      view.pos.lerpVectors(from.pos, view.pos, s);
      view.look.lerpVectors(from.look, view.look, s);
      pose(frame, cut, a.taut, view.pos);
      tool.visible = hand.visible = forearm.visible = arm.visible = !cut.done && near > 0.45;
      return view;
    },
    dispose(): void {
      for (const h of hung.values()) { scene.remove(h.group); for (const o of h.own) o.dispose(); }
      scene.remove(tool, hand, forearm, arm);
    },
  };
}
export type CanvasRig = ReturnType<typeof createCanvasRig>;

/** How hard you push, how far round you are, who is helping, and the ring while you rip */
export function createCanvasHud(parent: HTMLElement, cutting: CanvasCutting) {
  const root = document.createElement('div');
  root.className = 'sr-hud canvas-hud';
  root.hidden = true;
  const style = document.createElement('style');
  style.textContent = `
    .canvas-hud[hidden], .canvas-hud > [hidden] { display: none; }
    .canvas-hud { position: absolute; inset: 0; pointer-events: none; font: 700 13px/1 var(--hh-label); color: var(--hh-ink); }
    .canvas-hud .cc-panel { position: absolute; left: 50%; bottom: 94px; transform: translateX(-50%); display: grid; grid-template-columns: auto 104px auto 104px auto; gap: 7px 10px; align-items: center; padding: 7px 12px; white-space: nowrap; background: var(--hh-panel); border-left: 5px solid var(--hh-cyan); box-shadow: 4px 4px 0 rgba(5,2,10,0.55); }
    .canvas-hud i { display: block; height: 9px; background: rgba(255,255,255,0.14); position: relative; }
    .canvas-hud i b { position: absolute; inset: 0 auto 0 0; background: var(--hh-cyan); }
    .canvas-hud .cc-round b { background: var(--hh-mint); }
    .canvas-hud em { color: var(--hh-dim); font: 600 12px/1 var(--hh-label); }
    .canvas-hud small { grid-column: 1 / -1; color: var(--hh-mint); font: 700 13px/1 var(--hh-label); }
    .canvas-hud .cc-rip { position: absolute; left: 50%; top: 50%; width: 64px; height: 64px; transform: translate(-50%, -50%); }
    .canvas-hud .cc-rip svg { transform: rotate(-90deg); }
    .canvas-hud circle { fill: none; stroke-width: 7; stroke: rgba(0,0,0,0.35); }
    .canvas-hud circle + circle { stroke: #fff7e6; stroke-width: 5; stroke-dasharray: ${RING}; }
    .canvas-hud .cc-rip span { position: absolute; top: 74px; left: 50%; transform: translateX(-50%); font-size: 14px; letter-spacing: 0.08em; white-space: nowrap; }`;
  root.innerHTML = `<div class="cc-panel"><span>SPEED</span><i><b></b></i><span>CUT</span><i class="cc-round"><b></b></i><em>Hold right click: rip it out, loud and ruined</em><small hidden>A friend is holding it taut</small></div>
    <div class="cc-rip" hidden><svg width="64" height="64"><circle cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="27"/></svg><span>RIPPING IT OUT</span></div>`;
  parent.append(style, root);
  const [speed, round] = root.querySelectorAll('b');
  const helped = root.querySelector('small')!, rip = root.querySelector<HTMLElement>('.cc-rip')!, arc = root.querySelectorAll('circle')[1];
  return {
    sync(visible: boolean): void {
      const a = visible ? cutting.active : null;
      root.hidden = !a || a.cut.done;
      if (!a || a.cut.done) return;
      speed.style.width = `${Math.round(8 + 92 * a.cut.push)}%`;
      speed.style.background = a.cut.push > 0.7 ? '#ff4b33' : 'var(--hh-cyan)';
      round.style.width = `${Math.round(cutProgress(a.cut) * 100)}%`;
      helped.hidden = !a.taut;
      rip.hidden = a.cut.rip === 0;
      arc.style.strokeDashoffset = String(RING * (1 - a.cut.rip / RIP_SEC));
    },
    dispose(): void { root.remove(); style.remove(); },
  };
}

/** `?canvas=1` hangs a picture in front of you, and another once it is gone: a place to practise until the Art Gallery uses it (#861) */
export function createCanvasPractice(rig: CanvasRig, cutting: CanvasCutting, scene: THREE.Scene) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 0.14), new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.95 }));
  wall.visible = false;
  scene.add(wall);
  let frame: CanvasFrame | null = null;
  let gone = 0, n = 0;
  return {
    sync(me: { pos: THREE.Vector3Like; yaw: number; vehicleId: string | null }, dt: number): void {
      if (me.vehicleId) return;
      if (frame && cutting.cutOf(frame.id)?.done && !cutting.active) gone += dt;
      if (frame && gone < 1.2) return;
      const old = frame;
      frame = old ? { ...old, id: `practice_${n++}` } : {
        id: `practice_${n++}`, x: me.pos.x + Math.sin(me.yaw) * 1.45, y: me.pos.y + 1.55, z: me.pos.z + Math.cos(me.yaw) * 1.45, yaw: me.yaw + Math.PI, w: 1.6, h: 1.1,
      };
      if (old) rig.takeDown(old.id);
      gone = 0;
      wall.position.set(frame.x - Math.sin(frame.yaw) * 0.07, frame.y - 0.15, frame.z - Math.cos(frame.yaw) * 0.07);
      wall.rotation.y = frame.yaw;
      wall.visible = true;
      cutting.hang(frame);
      rig.hang(frame, practicePicture());
    },
  };
}

/** Boats at dusk */
function practicePicture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 704;
  const x = c.getContext('2d')!;
  const band = (y0: number, y1: number, from: string, to: string) => { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, from); g.addColorStop(1, to); x.fillStyle = g; x.fillRect(0, y0, 1024, y1 - y0 + 1); };
  band(0, 400, '#243a63', '#e8895a');
  band(400, 704, '#c06a4c', '#16294a');
  x.fillStyle = '#ffd889';
  x.beginPath(); x.arc(660, 372, 62, Math.PI, 0); x.fill();
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(255,214,140,${0.5 - i * 0.017})`; x.fillRect(660 - 70 - wobble(i) * 50 + i, 410 + i * 11, 130 - i * 2.6, 4); }
  x.fillStyle = '#1c2742';
  x.beginPath(); x.moveTo(0, 402); for (let i = 0; i <= 12; i++) x.lineTo(i * 36, 402 - 46 * Math.abs(Math.sin(i * 0.9)) * (1 - i / 13)); x.lineTo(430, 402); x.fill();
  const boat = (bx: number, by: number, s: number, sail: string) => {
    x.fillStyle = sail;
    x.beginPath(); x.moveTo(bx, by - 190 * s); x.lineTo(bx + 104 * s, by - 18 * s); x.lineTo(bx, by - 18 * s); x.fill();
    x.fillStyle = '#e9ddc2';
    x.beginPath(); x.moveTo(bx - 9 * s, by - 170 * s); x.lineTo(bx - 9 * s, by - 18 * s); x.lineTo(bx - 66 * s, by - 18 * s); x.fill();
    x.fillStyle = '#231a1c';
    x.beginPath(); x.moveTo(bx - 88 * s, by - 10 * s); x.lineTo(bx + 118 * s, by - 10 * s); x.lineTo(bx + 84 * s, by + 26 * s); x.lineTo(bx - 62 * s, by + 26 * s); x.fill();
  };
  boat(270, 520, 1.25, '#c8452f');
  boat(800, 470, 0.7, '#e3a93c');
  for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(${i % 2 ? '255,240,215' : '15,20,45'},0.05)`; x.fillRect((wobble(i) + 0.5) * 1024, (wobble(i * 1.7) + 0.5) * 704, 40 + 50 * wobble(i * 3), 3); }
  x.font = 'italic 26px Georgia, serif';
  x.fillStyle = '#f0dfc0';
  x.fillText('R. Vance 86', 846, 672);
  return c;
}
