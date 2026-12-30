import * as THREE from 'three';
import { HARBOR_CITY } from '../data/harborCity';
import { packCity } from '../render/cityPack';
import { lampLitWalls } from '../render/exteriorArt';
import { roofTrim, TRIM_SIDES, wallTrim } from '../render/farTrim';
import { FLOORS, SHADES } from '../render/roomPatterns';
import { softTree } from '../render/streetArt';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Thin mouldings that ease flat from afar, and finishes that repeat cleanly (#638) */
export const farTrimScenarios: { name: string; run: () => void }[] = [
  {
    name: 'far trim: every side and depth has a byte of its own, and what is painted on has none',
    run: () => {
      const seen = new Set<number>();
      for (const side of TRIM_SIDES) {
        for (let cm = 4; cm <= 60; cm += 2) for (const stepped of [false, true]) seen.add(wallTrim(side, cm / 100, stepped));
        seen.add(roofTrim(side));
      }
      expect(seen.size === 4 * 59, `expected 236 different bytes, got ${seen.size}`);
      expect([...seen].every((b) => b > 0 && b < 256), 'a trim did not fit in one byte');
      expect(wallTrim('east', 0.015) === 0 && wallTrim('east', -0.2) === 0, 'something flat on the wall was marked to move');
      expect(wallTrim('east', 3) === wallTrim('east', 0.6), 'a deep part ran into the next side');
    },
  },
  {
    name: 'far trim: the marks survive joining the city, and plain things carry none',
    run: () => {
      const root = new THREE.Group();
      const m = new THREE.MeshStandardMaterial();
      const rib = new THREE.BoxGeometry(1, 1, 0.1).toNonIndexed();
      const mark = wallTrim('west', 0.4, true); // past 127: it has to come back from a signed byte
      rib.setAttribute('relief', new THREE.BufferAttribute(new Int8Array(rib.attributes.position.count).fill(mark), 1));
      const plain = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
      plain.position.x = 10;
      root.add(new THREE.Mesh(rib, m), plain);
      packCity(root, []);
      const [one] = root.children as THREE.Mesh[];
      const { position, relief, normal } = one.geometry.attributes;
      expect(relief && normal.itemSize === 3, 'the joined mesh lost its marks');
      for (let i = 0; i < position.count; i++) {
        const got = (relief.getX(i) + 256) % 256;
        expect(got === (position.getX(i) > 5 ? 0 : mark), `a corner at x ${position.getX(i)} came out marked ${got}`);
        expect(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 0.02, 'a normal was mixed up with its mark');
      }
    },
  },
  {
    name: 'arch wallpaper: every leg runs on down behind the next arch, with no bare band between',
    run: () => {
      expect(FLOORS.boards && SHADES.arches, 'the arches are gone');
      const arcs: { x: number; y: number; r: number; foot: number }[] = [];
      let now = { x: 0, y: 0, r: 0, foot: 0 };
      const ctx = { fillRect: () => {}, beginPath: () => {}, fill: () => arcs.push(now), arc: (x: number, y: number, r: number) => { now = { x, y, r, foot: 0 }; }, lineTo: (_: number, y: number) => { now.foot = y; } };
      SHADES.arches.draw(ctx as unknown as CanvasRenderingContext2D, 100, 100);
      for (const x of new Set(arcs.map((a) => a.x))) {
        const column = arcs.filter((a) => a.x === x && a.r === 25).sort((a, b) => a.y - b.y);
        expect(column[0].y - 25 <= 0 && column.at(-1)!.foot >= 100, `the arches at ${x} leave the tile's top or foot bare`);
        column.slice(1).forEach((a, i) => expect(column[i].foot >= a.y, `legs at ${x} stop ${a.y - column[i].foot} short of the next arch`));
      }
    },
  },
  {
    name: 'shed fronts: the lamps light hideout sheds, and never a house, whose walls stay as they were',
    run: () => {
      const lit = lampLitWalls(HARBOR_CITY);
      expect(lit.size > 0, 'no shed catches its lamps');
      for (const b of HARBOR_CITY.buildings) if (lit.has(b.id)) expect(b.interior?.role === 'hideout' && !b.houseRoof, `${b.id} is no shed`);
      expect(HARBOR_CITY.buildings.some((b) => b.houseRoof), 'there are no houses to compare with');
    },
  },
  {
    name: 'trees: shading is shared between neighbouring leaves, and the shape stays the same',
    run: () => {
      const ball = new THREE.IcosahedronGeometry(1, 1);
      const soft = softTree(ball);
      expect(soft !== ball && softTree(ball) === soft, 'the shared model was changed, or is worked out again for every tree');
      const p = soft.getAttribute('position'), n = soft.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        expect(p.getX(i) === ball.getAttribute('position').getX(i), 'a corner moved');
        const out = p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i);
        expect(out > 0.97, `a corner of a round crown faces ${out.toFixed(2)} outwards`);
      }
    },
  },
];
