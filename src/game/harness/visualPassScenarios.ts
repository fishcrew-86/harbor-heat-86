import * as THREE from 'three';
import { applyWindowUVs } from '../render/atmosphere';
import { batchStaticMeshes } from '../render/staticBatcher';
import { applyWorldTopUVs, getAsphaltMaps, getConcreteMaps, getWaterMaps } from '../render/surfaceTextures';
import { bakeVerticalAO } from '../render/vertexAO';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const visualPassScenarios = [
  {
    name: 'vertex AO: darkens bottom vertices and undersides while preserving tint and existing color',
    run: () => {
      const box = new THREE.BoxGeometry(4, 10, 4, 1, 2, 1);
      const tint = new THREE.Color(0.5, 0.8, 0.4);
      bakeVerticalAO(box, { minY: -5, height: 10, bottomFactor: 0.7, aoHeight: 4, undersideFactor: 0.8, tint });
      const pos = box.attributes.position as THREE.BufferAttribute;
      const nrm = box.attributes.normal as THREE.BufferAttribute;
      const col = box.attributes.color as THREE.BufferAttribute;
      let sawTop = false;
      let sawBottomSide = false;
      let sawUnderside = false;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const ny = nrm.getY(i);
        if (y > 4.9 && ny > 0.5) {
          sawTop = true;
          expect(Math.abs(col.getX(i) - tint.r) < 1e-4 && Math.abs(col.getY(i) - tint.g) < 1e-4, 'top face keeps full tint');
        } else if (y < -4.9 && Math.abs(ny) < 0.1) {
          sawBottomSide = true;
          expect(Math.abs(col.getX(i) - tint.r * 0.7) < 1e-4, 'bottom side vertex darkened by bottomFactor');
        } else if (y < -4.9 && ny < -0.5) {
          sawUnderside = true;
          expect(Math.abs(col.getX(i) - tint.r * 0.7 * 0.8) < 1e-4, 'underside vertex darkened by bottomFactor * undersideFactor');
        }
      }
      expect(sawTop && sawBottomSide && sawUnderside, 'verified top, bottom side, and underside vertices');

      // Multiplies existing vertex color without clobbering it
      const g2 = new THREE.BoxGeometry(2, 4, 2);
      const existing = new Float32Array(g2.attributes.position.count * 3).fill(0.5);
      g2.setAttribute('color', new THREE.BufferAttribute(existing, 3));
      bakeVerticalAO(g2, { minY: -2, height: 4, bottomFactor: 0.6, aoHeight: 2, undersideFactor: 1.0 });
      const c2 = g2.attributes.color as THREE.BufferAttribute;
      const p2 = g2.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p2.count; i++) {
        const expected = p2.getY(i) < -1.9 ? 0.3 : 0.5;
        expect(Math.abs(c2.getX(i) - expected) < 1e-4, 'multiplies existing color attribute');
      }
    },
  },
  {
    name: 'surface textures: applyWorldTopUVs scales seamlessly in world meters and returns null in Node',
    run: () => {
      const shortRoad = new THREE.BoxGeometry(10, 0.1, 20);
      const longRoad = new THREE.BoxGeometry(10, 0.1, 200);
      applyWorldTopUVs(shortRoad, 40, 0, 8); // synthetic fixture
      applyWorldTopUVs(longRoad, 40, 0, 8); // synthetic fixture
      const uShort = shortRoad.attributes.uv as THREE.BufferAttribute;
      const uLong = longRoad.attributes.uv as THREE.BufferAttribute;
      let maxVShort = -Infinity;
      let maxVLong = -Infinity;
      for (let i = 0; i < uShort.count; i++) maxVShort = Math.max(maxVShort, uShort.getY(i));
      for (let i = 0; i < uLong.count; i++) maxVLong = Math.max(maxVLong, uLong.getY(i));
      expect(Math.abs(maxVShort - 1.25) < 1e-5, `short road maxV expected 1.25, got ${maxVShort}`);
      expect(Math.abs(maxVLong - 12.5) < 1e-5, `long road maxV expected 12.5, got ${maxVLong}`);

      expect(getAsphaltMaps() === null && getConcreteMaps() === null && getWaterMaps() === null, 'safe null in Node without DOM');
    },
  },
  {
    name: 'window UVs: supports 1-segment and 2-segment BoxGeometry without NaNs',
    run: () => {
      for (const segs of [1, 2]) {
        const geo = new THREE.BoxGeometry(18, 24, 14, 1, segs, 1);
        applyWindowUVs(geo, 18, 24, 14);
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        const nrm = geo.attributes.normal as THREE.BufferAttribute;
        let roofVerts = 0;
        for (let i = 0; i < uv.count; i++) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          expect(Number.isFinite(u) && Number.isFinite(v), 'no NaN UVs');
          if (Math.abs(nrm.getY(i)) > 0.5) {
            roofVerts++;
            expect(Math.abs(u - 0.01) < 1e-5 && Math.abs(v - 0.01) < 1e-5, 'roof/floor UV pinned to (0.01, 0.01)');
          }
        }
        expect(roofVerts === 8, 'both top and bottom faces pinned');
      }
    },
  },
  {
    name: 'static batcher: preserves baked vertex AO on tinted meshes and isolates bumpMap/roughnessMap',
    run: () => {
      const root = new THREE.Group();
      const matPlain = new THREE.MeshStandardMaterial({ color: 0xcc6644, roughness: 0.9, metalness: 0.02 });
      const g1 = new THREE.BoxGeometry(2, 4, 2);
      bakeVerticalAO(g1, { minY: -2, height: 4, bottomFactor: 0.5, aoHeight: 2, undersideFactor: 1.0 });
      const g2 = new THREE.BoxGeometry(2, 4, 2);
      const m1 = new THREE.Mesh(g1, matPlain);
      const m2 = new THREE.Mesh(g2, matPlain);
      m2.position.set(4, 0, 0); // synthetic fixture
      root.add(m1, m2);
      const stats = batchStaticMeshes(root, []);
      expect(stats.batches === 1, 'meshes merged into 1 batch');
      const batch = root.children[0] as THREE.Mesh;
      const col = batch.geometry.attributes.color as THREE.BufferAttribute;
      const pos = batch.geometry.attributes.position as THREE.BufferAttribute;
      let sawDark = false;
      let sawFull = false;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(col.getX(i) - matPlain.color.r * 0.5) < 1e-4) sawDark = true;
        if (Math.abs(col.getX(i) - matPlain.color.r) < 1e-4) sawFull = true;
      }
      expect(sawDark && sawFull, 'baked vertex AO multiplied with material tint cleanly');

      const root2 = new THREE.Group();
      const bumpA = new THREE.DataTexture(new Uint8Array([100, 100, 100, 255]), 1, 1);
      const bumpB = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
      const ma = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.8, bumpMap: bumpA });
      const mb = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.8, bumpMap: bumpB });
      for (const [i, m] of [ma, ma, mb, mb].entries()) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
        mesh.position.set(i * 2, 0, 0); // synthetic fixture
        root2.add(mesh);
      }
      const stats2 = batchStaticMeshes(root2, []);
      expect(stats2.batches === 2, `different bumpMaps must stay in separate batches, got ${stats2.batches}`);
    },
  },
];
