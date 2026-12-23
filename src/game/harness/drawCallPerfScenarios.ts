import * as THREE from 'three';
import type { BuildingDef } from '../data/types';
import { copyNightGlow, glowsAtNight, nightGlowSignature } from '../render/atmosphere';
import { packAtlasRects, remapUvToAtlas } from '../render/canvasAtlas';
import { extractInteriorDetails, updateInteriorVisibility } from '../render/interiorCuller';
import { batchStaticMeshes } from '../render/staticBatcher';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const drawCallPerfScenarios = [
  {
    name: 'canvas atlas: packs rects with padding across pages without overlap',
    run: () => {
      const items = [
        { id: 'a', width: 512, height: 128 },
        { id: 'b', width: 512, height: 128 },
        { id: 'c', width: 256, height: 256 },
        { id: 'd', width: 512, height: 128 },
      ];
      const packed = packAtlasRects(items, 1024, 4);
      expect(packed.pageCount === 1, `expected 1 page, got ${packed.pageCount}`);
      const rects = [...packed.placements.values()];
      expect(rects.length === 4, 'all 4 rects placed');

      for (let i = 0; i < rects.length; i++) {
        const a = rects[i];
        expect(a.x >= 4 && a.y >= 4, `pad left/top respected for ${a.id}`);
        expect(a.x + a.width + 4 <= 1024 && a.y + a.height + 4 <= 1024, `pad right/bottom respected for ${a.id}`);
        for (let j = i + 1; j < rects.length; j++) {
          const b = rects[j];
          if (a.page !== b.page) continue;
          const sep =
            a.x + a.width + 8 <= b.x ||
            b.x + b.width + 8 <= a.x ||
            a.y + a.height + 8 <= b.y ||
            b.y + b.height + 8 <= a.y;
          expect(sep, `rects ${a.id} and ${b.id} overlap or violate pad`);
        }
      }

      const multi = packAtlasRects(
        [
          { id: 'p1', width: 600, height: 600 },
          { id: 'p2', width: 600, height: 600 },
        ],
        1024,
        4,
      );
      expect(multi.pageCount === 2, `expected 2 pages, got ${multi.pageCount}`);
    },
  },
  {
    name: 'canvas atlas: remapUvToAtlas maps unit corners accurately for flipY=true',
    run: () => {
      const uv = new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2);
      remapUvToAtlas(uv, { x: 100, y: 200, width: 400, height: 100 }, 1000);
      const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
      expect(near(uv.getX(0), 0.1) && near(uv.getY(0), 0.7), `(0,0) -> (${uv.getX(0)}, ${uv.getY(0)})`);
      expect(near(uv.getX(1), 0.5) && near(uv.getY(1), 0.7), `(1,0) -> (${uv.getX(1)}, ${uv.getY(1)})`);
      expect(near(uv.getX(2), 0.1) && near(uv.getY(2), 0.8), `(0,1) -> (${uv.getX(2)}, ${uv.getY(2)})`);
      expect(near(uv.getX(3), 0.5) && near(uv.getY(3), 0.8), `(1,1) -> (${uv.getX(3)}, ${uv.getY(3)})`);
    },
  },
  {
    name: 'static batcher: buckets pre-baked world-coordinate meshes by geometry bounds center',
    run: () => {
      const root = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.8, metalness: 0.05 });
      for (let i = 0; i < 4; i++) {
        const g = new THREE.BoxGeometry(2, 2, 2);
        const offsetX = i < 2 ? i * 3 : 600 + (i - 2) * 3;
        g.translate(offsetX, 0, 0); // synthetic fixture: mesh.position stays at origin
        root.add(new THREE.Mesh(g, mat));
      }
      const stats = batchStaticMeshes(root, []);
      expect(stats.batches === 2, `expected 2 spatial-cell batches, got ${stats.batches}`);
    },
  },
  {
    name: 'static batcher: quantizes untextured opaque PBR values without mutating source materials',
    run: () => {
      const root = new THREE.Group();
      const m1 = new THREE.MeshStandardMaterial({ color: 0xaa5533, roughness: 0.81, metalness: 0.04 });
      const m2 = new THREE.MeshStandardMaterial({ color: 0x3377bb, roughness: 0.83, metalness: 0.02 });
      const roughTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
      const m3 = new THREE.MeshStandardMaterial({ color: 0x44aa44, roughness: 0.81, metalness: 0.04, roughnessMap: roughTex });
      const m4 = new THREE.MeshStandardMaterial({ color: 0x44aa44, roughness: 0.81, metalness: 0.04, roughnessMap: roughTex });
      for (const [i, mat] of [m1, m2, m3, m4].entries()) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
        mesh.position.set(i * 2, 0, 0); // synthetic fixture
        root.add(mesh);
      }
      const stats = batchStaticMeshes(root, []);
      expect(stats.batches === 2, `expected 2 batches (1 quantized untextured, 1 roughnessMap), got ${stats.batches}`);
      expect(m1.roughness === 0.81 && m2.roughness === 0.83 && !m1.vertexColors && !m2.vertexColors, 'source materials stay unmutated');
    },
  },
  {
    name: 'atmosphere: copyNightGlow clones day/night glow signatures onto cloned materials',
    run: () => {
      const src = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffffff }), 'emissiveIntensity', 0.2, 1.5);
      const clone = src.clone();
      expect(nightGlowSignature(clone) === '', 'clone starts without glow signature');
      copyNightGlow(src, clone);
      expect(nightGlowSignature(clone) === nightGlowSignature(src), 'glow signature copied cleanly');
      expect(clone.emissiveIntensity === 0.2, 'day value initialized');
    },
  },
  {
    name: 'interior culler: extracts strictly inner meshes and toggles visibility with hysteresis',
    run: () => {
      const b: BuildingDef = { // synthetic fixture
        id: 'test_bldg',
        name: 'Test',
        district: 'downtown',
        x: 100, // synthetic fixture
        z: 0, // synthetic fixture
        baseY: 0,
        width: 20,
        depth: 20,
        height: 8,
        color: 0xffffff,
        interior: { label: 'Test', role: 'big_score', doorSide: 'south', doorWidth: 4, doorHeight: 3, wallThickness: 0.6, floorColor: 0x444444 },
      };
      const group = new THREE.Group();
      group.position.set(b.x, b.baseY, b.z);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 0.6), new THREE.MeshStandardMaterial());
      wall.position.set(0, 4, -9.7); // synthetic fixture
      group.add(wall);
      const shellCount = group.children.length;

      for (let i = 0; i < 10; i++) {
        const inner = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
        inner.position.set(-4 + i * 0.8, 1, 0); // synthetic fixture
        group.add(inner);
      }
      const extSign = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 0.2), new THREE.MeshStandardMaterial());
      extSign.position.set(0, 4, 10.2); // synthetic fixture
      group.add(extSign);
      const door = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), new THREE.MeshStandardMaterial());
      door.position.set(0, 1, 0); // synthetic fixture
      door.userData.secretDoor = 's1';
      group.add(door);
      const light = new THREE.PointLight(0xffffff, 10, 12);
      light.position.set(0, 4, 0); // synthetic fixture
      group.add(light);

      const vol = extractInteriorDetails(group, b, shellCount);
      expect(vol !== null, 'interior detail group created');
      expect(vol.group.children.length === 10, `expected 10 inner meshes, got ${vol.group.children.length}`);
      expect(extSign.parent === group && door.parent === group && light.parent === group && wall.parent === group, 'shell/exterior/secretDoor/light stay in building group');

      updateInteriorVisibility([vol], new THREE.Vector3(100, 2, 120), 95, 8); // synthetic fixture (d=110 > 103)
      expect(!vol.group.visible, 'hides beyond maxDistance + hysteresis');
      updateInteriorVisibility([vol], new THREE.Vector3(100, 2, 109), 95, 8); // synthetic fixture (d=99, inside hysteresis band)
      expect(!vol.group.visible, 'stays hidden inside hysteresis band');
      updateInteriorVisibility([vol], new THREE.Vector3(100, 2, 100), 95, 8); // synthetic fixture (d=90 <= 95)
      expect(vol.group.visible, 'shows again within maxDistance');
      updateInteriorVisibility([vol], new THREE.Vector3(100, 2, 110), 95, 8); // synthetic fixture (d=100, inside hysteresis band)
      expect(vol.group.visible, 'stays visible inside hysteresis band');
    },
  },
  {
    name: 'static batcher: skipSubtrees excludes subtree objects without blocking shared materials',
    run: () => {
      const root = new THREE.Group();
      const shared = new THREE.MeshStandardMaterial({ color: 0x747c7f, roughness: 0.5, metalness: 0.4 });
      const sub = new THREE.Group();
      for (let i = 0; i < 2; i++) {
        const inner = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared);
        inner.position.set(i * 2, 0, 0); // synthetic fixture
        sub.add(inner);
      }
      root.add(sub);
      for (let i = 0; i < 2; i++) {
        const outer = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared);
        outer.position.set(4 + i * 2, 0, 0); // synthetic fixture
        root.add(outer);
      }
      const stats = batchStaticMeshes(root, [], { skipSubtrees: [sub] });
      expect(sub.children.length === 2, 'skipped subtree meshes remain untouched');
      expect(stats.batches === 1 && stats.meshesMerged === 2, `outer meshes sharing material should merge (batches=${stats.batches}, merged=${stats.meshesMerged})`);
    },
  },
  {
    name: 'static batcher: batches proportional emissive solids via vertex-emissive hook only',
    run: () => {
      const root = new THREE.Group();
      const mkNeon = (hex: number) =>
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex).multiplyScalar(0.55),
          emissive: hex,
          emissiveIntensity: 2.0,
          roughness: 0.4,
        });
      const rMat = mkNeon(0xff0000);
      const gMat = mkNeon(0x00ff00);
      const nonProp = new THREE.MeshStandardMaterial({ color: 0x8899aa, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.4 });
      for (const [i, mat] of [rMat, gMat, nonProp].entries()) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
        mesh.position.set(i * 2, 0, 0); // synthetic fixture
        root.add(mesh);
      }
      const stats = batchStaticMeshes(root, []);
      const batches = root.children.filter((o) => o.name === 'static-batch') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
      expect(stats.batches === 1 && batches.length === 1, `expected 1 vertex-emissive batch, got ${stats.batches}`);
      expect(batches[0].material.vertexColors && batches[0].material.customProgramCacheKey() === 'vertex-emissive-v1', 'uses vertex-emissive shader hook');
      expect(!rMat.vertexColors && !gMat.vertexColors && rMat.emissive.getHex() === 0xff0000, 'source emissive materials untouched');
      expect(root.children.length === 2, 'non-proportional emissive mesh stays separate');
    },
  },
];
