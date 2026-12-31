import * as THREE from 'three';
import { panelLayout, ROWS, WIRES, type AlarmWires, type PanelLayout, type Socket } from '../sim/wirePanel';
import { join } from './heistRigs';

/** The wires in an open alarm box (#888): sockets marked along the top, wires crossing over and under each other, terminals along the bottom. In the box's own space, in metres. */
export const placeX = (place: number): number => (place - (WIRES - 1) / 2) * 0.042;
/** Where the cutters bite */
export const CUT_Y = -0.145;
const TOP = 0.18, TANGLE = 0.165, ROW = 0.0215, FOOT = -0.2, Z = 0.05;
const COLORS = [0xe0402f, 0xf0c83c, 0x3f8fe0, 0xeee8d8, 0xa05ad8];
const THICK = 0.0058, OVER = 0.013;

type Pt = [number, number, number];

/** A wire from its socket to its terminal. In front where it crosses in front, and tucked behind where it doesn't. */
function wirePoints(p: PanelLayout, wire: number): Pt[] {
  const path = p.paths[wire], pts: Pt[] = [[placeX(path[0]), TOP, Z]];
  for (let row = 0; row < ROWS; row++) {
    const a = path[row], b = path[row + 1], cross = a === b ? undefined : p.crossings.find((c) => c.row === row && c.lane === Math.min(a, b));
    const lift = cross ? (cross.front === wire ? OVER : -OVER * 0.8) : 0;
    for (let i = 0; i < 8; i++) {
      const t = i / 8, s = t * t * (3 - 2 * t);
      pts.push([placeX(a + (b - a) * s), TANGLE - (row + t) * ROW, Z + lift * Math.sin(Math.PI * t) ** 1.3]);
    }
  }
  pts.push([placeX(path[ROWS]), TANGLE - ROWS * ROW, Z], [placeX(path[ROWS]), CUT_Y, Z + 0.004], [placeX(path[ROWS]), FOOT, Z]);
  return pts;
}

const tube = (pts: Pt[], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), pts.length * 3, r, 8);

/** Cut: one end springs up and out of the way, the other stands on its terminal */
function cutPoints(pts: Pt[]): [Pt[], Pt[]] {
  const [x] = pts[pts.length - 1];
  const up = pts.filter(([, y]) => y > CUT_Y + 0.035);
  up.push([x + 0.004, CUT_Y + 0.03, Z + 0.012], [x + 0.014, CUT_Y + 0.022, Z + 0.034]);
  return [up, [[x, FOOT, Z], [x, CUT_Y - 0.03, Z + 0.002], [x - 0.006, CUT_Y - 0.014, Z + 0.012]]];
}

const icon: Record<Socket, (c: CanvasRenderingContext2D) => void> = {
  // each in a square from -50 to 50
  phone: (c) => {
    c.beginPath(); c.ellipse(0, -14, 44, 20, 0, Math.PI, 0); c.lineTo(44, 0); c.lineTo(22, 0); c.lineTo(20, -10); c.lineTo(-20, -10); c.lineTo(-22, 0); c.lineTo(-44, 0); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-18, -4); c.lineTo(18, -4); c.lineTo(38, 36); c.lineTo(-38, 36); c.closePath(); c.fill();
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(0, 16, 11, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over';
    c.beginPath(); c.arc(0, 16, 4.5, 0, 7); c.fill();
  },
  lamp: (c) => {
    c.beginPath(); c.arc(0, -8, 24, 0.7 * Math.PI, 0.3 * Math.PI); c.lineTo(10, 24); c.lineTo(-10, 24); c.closePath(); c.fill();
    c.fillRect(-10, 28, 20, 6); c.fillRect(-7, 36, 14, 5);
  },
  battery: (c) => {
    c.lineWidth = 8; c.strokeRect(-40, -20, 72, 42); c.fillRect(34, -8, 8, 18);
    c.fillRect(-28, -2, 18, 6); c.fillRect(4, -2, 18, 6); c.fillRect(10, -8, 6, 18);
  },
  clock: (c) => { c.lineWidth = 8; c.beginPath(); c.arc(0, 2, 32, 0, 7); c.stroke(); c.beginPath(); c.moveTo(0, -16); c.lineTo(0, 3); c.lineTo(14, 12); c.stroke(); },
  door: (c) => {
    c.lineWidth = 8; c.strokeRect(-24, -36, 48, 74); c.beginPath(); c.arc(11, 3, 5, 0, 7); c.fill();
  },
  bell: (c) => {
    c.beginPath(); c.moveTo(-34, 24); c.quadraticCurveTo(-22, 14, -22, -8); c.arc(0, -10, 22, Math.PI, 0); c.quadraticCurveTo(22, 14, 34, 24); c.closePath(); c.fill();
    c.beginPath(); c.arc(0, 32, 7, 0, 7); c.fill();
  },
  key: (c) => {
    c.lineWidth = 9; c.beginPath(); c.arc(-20, 0, 15, 0, 7); c.stroke(); c.fillRect(-4, -5, 44, 10); c.fillRect(18, 2, 8, 16); c.fillRect(32, 2, 8, 16);
  },
  fan: (c) => {
    for (const turn of [0, 1, 2]) { c.save(); c.rotate(turn * Math.PI * 2 / 3); c.beginPath(); c.ellipse(8, -22, 13, 20, 0.5, 0, 7); c.fill(); c.restore(); }
    c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill();
  },
};

/** The plate over the sockets */
function plate(): { mesh: THREE.Mesh; write: (sockets: readonly Socket[]) => void } {
  const mat = new THREE.MeshBasicMaterial({ color: 0xd8d2c2 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.352, 0.05), mat);
  mesh.position.set(0, 0.222, 0.0712);
  if (typeof document === 'undefined') return { mesh, write: () => {} };
  const canvas = document.createElement('canvas');
  canvas.width = 1056;
  canvas.height = 150;
  const map = mat.map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { mesh, write: (sockets) => {
    const c = canvas.getContext('2d')!;
    c.clearRect(0, 0, canvas.width, canvas.height);
    sockets.forEach((s, i) => {
      c.save();
      c.fillStyle = c.strokeStyle = '#1a1c20';
      c.lineJoin = 'round';
      c.translate(canvas.width / 2 + placeX(i) * 3000, 76);
      c.scale(1.08, 1.08);
      icon[s](c);
      c.restore();
    });
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.globalCompositeOperation = 'source-over';
    map.needsUpdate = true;
  } };
}

export class WireRig {
  readonly root = new THREE.Group();
  private readonly byColor: THREE.Mesh[];
  /** A thin dark edge round each wire, so you can see which one is in front */
  private readonly edge = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x0c0e10, side: THREE.BackSide }));
  /** Bare metal where a wire has been cut */
  private readonly ends = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xf0a35c }));
  private readonly plate = plate();
  private readonly sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.003, 0.003, 0.016), new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false }), 26);
  private readonly dummy = new THREE.Object3D();
  private shown = '';
  private snips = 0;
  private spark = { t: 9, x: 0 };

  constructor() {
    this.byColor = COLORS.map((color) => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.38 })));
    this.edge.position.z = -0.0045; // only its rim shows, never a line across the wire's own bends
    this.sparks.visible = this.sparks.frustumCulled = false;
    this.root.add(...this.byColor, this.edge, this.ends, this.plate.mesh, this.sparks);
  }

  /** Already showing this layout, so what changes now is news */
  known(seed: number): boolean { return this.shown.startsWith(`${seed}:`); }

  /** Says which kind of wire was just cut, if one was */
  update(dt: number, seed: number, alarm: AlarmWires): 'right' | 'wrong' | null {
    const snips = alarm.snips ?? [], key = `${seed}:${snips}`;
    let news: 'right' | 'wrong' | null = null;
    if (key !== this.shown) {
      const layout = panelLayout(seed), same = this.known(seed);
      if (same && snips.length > this.snips) news = alarm.cut ? 'right' : 'wrong';
      if (news === 'wrong') this.spark = { t: 0, x: placeX(snips[snips.length - 1]) };
      if (!same) this.plate.write(layout.sockets);
      this.build(layout, snips);
      this.shown = key;
      this.snips = snips.length;
    }
    this.spark.t += dt;
    const { t, x } = this.spark;
    this.sparks.visible = t < 0.45;
    if (this.sparks.visible) {
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4, out = (0.12 + (i % 5) * 0.07) * Math.min(t, 0.45);
        this.dummy.position.set(x + Math.cos(a) * out, CUT_Y + Math.sin(a) * out - t * t * 0.7, Z + 0.02 + (i % 4) * 0.05 * t * 2);
        this.dummy.rotation.set(a, a * 2, 0);
        this.dummy.scale.setScalar(Math.max(0.01, 1 - t / 0.45));
        this.dummy.updateMatrix();
        this.sparks.setMatrixAt(i, this.dummy.matrix);
      }
      this.sparks.instanceMatrix.needsUpdate = true;
    }
    return news;
  }

  private build(layout: PanelLayout, snips: readonly number[]): void {
    const lines = layout.paths.map((path, wire) => {
      const pts = wirePoints(layout, wire);
      return { color: layout.colors[wire], parts: snips.includes(path[ROWS]) ? cutPoints(pts) : [pts] };
    });
    this.byColor.forEach((mesh, c) => {
      mesh.geometry.dispose();
      mesh.geometry = join(lines.filter((l) => l.color === c).flatMap((l) => l.parts.map((p) => tube(p, THICK))));
    });
    this.ends.geometry.dispose();
    const tips = lines.filter((l) => l.parts.length > 1).flatMap((l) => l.parts.map((p) => new THREE.SphereGeometry(THICK * 0.86, 10, 8).translate(...p[p.length - 1])));
    this.ends.geometry = tips.length ? join(tips) : new THREE.BufferGeometry();
    this.edge.geometry.dispose();
    this.edge.geometry = join(lines.flatMap((l) => l.parts.map((p) => tube(p, THICK + 0.0022))));
  }
}
