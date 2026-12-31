import * as THREE from 'three';
import { GALLERY_VOLUMES } from '../data/artGallery';
import { gallerySightLines } from '../render/galleryShell';
import { ThroughOpenings } from '../render/throughOpenings';
import type { BuildingDef } from '../data/types';
import { HARBOR_CITY } from '../data/harborCity';
import { copyNightGlow, glowsAtNight, nightGlowSignature } from '../render/atmosphere';
import { packAtlasRects, remapUvToAtlas } from '../render/canvasAtlas';
import { createDockDressing } from '../render/dockDressing';
import { stepDistanceFlag } from '../render/farCar';
import { buildGarbageBinGroups } from '../render/garbageBins';
import { extractInteriorDetails, inHiddenInterior, updateInteriorVisibility } from '../render/interiorCuller';
import { buildPropMeshes, type PropMaterialKey } from '../render/propMeshes';
import { shareShadowMaterials } from '../render/shadowMaterials';
import { batchStaticMeshes, freezeStaticSubtree } from '../render/staticBatcher';
import { placeOnlyVisible } from '../render/visibleWalk';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const drawCallPerfScenarios = [
  {
    name: 'visible walk (#922): only visible things are placed, and hidden ones are right again the moment they are shown',
    run: () => {
      const build = (fast: boolean) => {
        const scene = new THREE.Scene(), car = new THREE.Group(), door = new THREE.Group(), handle = new THREE.Mesh(), camera = new THREE.PerspectiveCamera();
        const fixed = new THREE.Mesh();
        door.position.set(1, 0, 0);
        handle.position.set(0, 1, 0);
        fixed.position.set(0, 0, 2); // synthetic fixture
        fixed.updateMatrix();
        fixed.matrixAutoUpdate = false;
        door.add(handle, fixed);
        car.add(door, camera);
        scene.add(car);
        if (fast) placeOnlyVisible(scene);
        return { scene, car, door, handle, camera, fixed };
      };
      const ours = build(true), theirs = build(false);
      const same = (when: string, ...names: ('car' | 'door' | 'handle' | 'camera' | 'fixed')[]) => {
        for (const n of names) expect(ours[n].matrixWorld.equals(theirs[n].matrixWorld), `${when}: ${n} is at ${ours[n].matrixWorld.elements.slice(12, 15)}, three.js has ${theirs[n].matrixWorld.elements.slice(12, 15)}`);
        expect(ours.camera.matrixWorldInverse.equals(theirs.camera.matrixWorldInverse), `${when}: the camera looks from the same place`);
      };
      const both = (change: (w: ReturnType<typeof build>) => void) => { for (const w of [ours, theirs]) { change(w); w.scene.updateMatrixWorld(); } };
      both(() => {});
      same('at first', 'car', 'door', 'handle', 'camera', 'fixed');
      both((w) => { w.door.visible = false; w.car.position.x = 50; }); // synthetic fixture
      same('driven off with the door hidden', 'car', 'camera');
      expect(ours.handle.matrixWorld.elements[12] === 1, 'nothing inside the hidden door was placed');
      both((w) => { w.handle.position.y = 3; });
      both((w) => { w.door.visible = true; });
      same('shown again', 'car', 'door', 'handle', 'camera', 'fixed');
      both((w) => { w.car.rotation.y = 1; });
      same('turned', 'car', 'door', 'handle', 'camera', 'fixed');
    },
  },
  {
    name: 'shadow materials (#922): instanced, tinted and batched shadows each keep one of their own; cut-outs and single meshes keep the usual one',
    run: () => {
      const box = new THREE.BoxGeometry(), solid = new THREE.MeshStandardMaterial(), root = new THREE.Group();
      const inst = (mat = solid, tint = false, cast = true) => {
        const m = new THREE.InstancedMesh(box, mat, 2);
        if (tint) m.setColorAt(0, new THREE.Color(1, 0, 0));
        m.castShadow = cast;
        root.add(m);
        return m;
      };
      const [a, b, tinted, cutOut, unlit] = [inst(), inst(), inst(solid, true), inst(new THREE.MeshStandardMaterial({ alphaTest: 0.5 })), inst(solid, false, false)];
      const batch = new THREE.BatchedMesh(1, 24, 36, solid), single = new THREE.Mesh(box, solid);
      batch.castShadow = single.castShadow = true;
      root.add(batch, single);
      shareShadowMaterials(root);
      expect(a.customDepthMaterial && a.customDepthMaterial === b.customDepthMaterial, 'instanced meshes share one');
      expect(new Set([a, tinted, batch].map((m) => m.customDepthMaterial)).size === 3, 'one for each kind');
      expect(!cutOut.customDepthMaterial && !unlit.customDepthMaterial && !single.customDepthMaterial, 'the others keep three.js\'s');
    },
  },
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
        const offsetX = i < 2 ? i * 3 : 900 + (i - 2) * 3;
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
      expect(!door.visible, 'a sliding door in the room is hidden with it');
      expect(inHiddenInterior([vol], { x: 100, y: 1, z: 0 }), 'whoever stands in the hidden room can be hidden too'); // synthetic fixture
      expect(!inHiddenInterior([vol], { x: 100, y: 8, z: 0 }) && !inHiddenInterior([vol], { x: 130, y: 1, z: 0 }), 'but not someone on its roof or in the street'); // synthetic fixture
      updateInteriorVisibility([vol], new THREE.Vector3(100, 2, 109), 95, 8); // synthetic fixture (d=99, inside hysteresis band)
      expect(!vol.group.visible, 'stays hidden inside hysteresis band');
      updateInteriorVisibility([vol], new THREE.Vector3(100, 2, 100), 95, 8); // synthetic fixture (d=90 <= 95)
      expect(vol.group.visible && door.visible, 'shows again within maxDistance, door and all');
      expect(!inHiddenInterior([vol], { x: 100, y: 1, z: 0 }), 'and so does whoever is inside'); // synthetic fixture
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
  {
    name: 'static batcher: splits shadow vs non-shadow cell sizes, prunes empty groups, and freezes static subtrees',
    run: () => {
      const root = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.8, metalness: 0.05 });
      const mkBox = (x: number, cast: boolean) => {
        const g = new THREE.BoxGeometry(1, 1, 1);
        g.translate(x, 0, 0); // synthetic fixture
        const m = new THREE.Mesh(g, mat);
        m.castShadow = cast;
        return m;
      };
      // Non-shadow meshes at x=100 and x=600 share cell (0,0) under CELL_NO_SHADOW=800
      const gNoShadow = new THREE.Group();
      gNoShadow.add(mkBox(100, false), mkBox(600, false)); // synthetic fixture
      // Shadow meshes at x=100 and x=400 split into separate cells under CELL_SHADOW=320
      const gShadow = new THREE.Group();
      gShadow.add(mkBox(100, true), mkBox(400, true)); // synthetic fixture
      const gShadowPair = new THREE.Group();
      gShadowPair.add(mkBox(102, true), mkBox(402, true)); // synthetic fixture
      const emptyWrap = new THREE.Group();
      emptyWrap.add(gNoShadow);
      root.add(emptyWrap, gShadow, gShadowPair);

      const stats = batchStaticMeshes(root, []);
      expect(stats.batches === 3, `expected 3 batches (1 non-shadow + 2 shadow), got ${stats.batches}`);
      expect((stats.prunedGroups ?? 0) >= 3, `expected empty groups pruned, got ${stats.prunedGroups}`);

      // Freeze static nodes while keeping a dynamic child and its ancestor chain live
      const dynParent = new THREE.Group();
      const dynChild = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
      dynParent.add(dynChild);
      const staticLeaf = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
      root.add(dynParent, staticLeaf);
      const fr = freezeStaticSubtree(root, [dynChild]);
      expect(fr.frozen > 0 && fr.dynamic >= 3, `unexpected freeze counts: ${JSON.stringify(fr)}`);
      expect(!staticLeaf.matrixAutoUpdate && !staticLeaf.matrixWorldAutoUpdate, 'static leaf should be frozen');
      expect(root.matrixWorldAutoUpdate && dynParent.matrixWorldAutoUpdate && dynChild.matrixWorldAutoUpdate, 'dynamic chain stays active');
    },
  },
  {
    name: 'static batcher: singleCell merges straddling origin meshes and mergeSmallCellsBelowVerts collapses low-tri non-shadow cells',
    run: () => {
      const mat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.8, metalness: 0.05 });
      const localRoot = new THREE.Group();
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat);
          m.position.set(sx, 0, sz);
          localRoot.add(m);
        }
      }
      const localStats = batchStaticMeshes(localRoot, [], { singleCell: true });
      expect(localStats.batches === 1 && localStats.meshesMerged === 4, `singleCell should merge all 4 origin-straddling meshes (batches=${localStats.batches})`);

      const cityRoot = new THREE.Group();
      const mkBox = (x: number, cast: boolean) => {
        const g = new THREE.BoxGeometry(1, 1, 1);
        g.translate(x, 0, 0); // synthetic fixture
        const m = new THREE.Mesh(g, mat);
        m.castShadow = cast;
        return m;
      };
      // Non-shadow boxes across x=0 and x=900 (different cells) collapse into 1 batch under mergeSmallCellsBelowVerts
      cityRoot.add(mkBox(0, false), mkBox(900, false)); // synthetic fixture
      // Shadow-casting boxes stay split across CELL_SHADOW=320 even with mergeSmallCellsBelowVerts
      cityRoot.add(mkBox(0, true), mkBox(2, true), mkBox(400, true), mkBox(402, true)); // synthetic fixture
      const cityStats = batchStaticMeshes(cityRoot, [], { mergeSmallCellsBelowVerts: 36_000 });
      expect(cityStats.batches === 3, `expected 3 batches (1 merged non-shadow + 2 shadow), got ${cityStats.batches}`);
    },
  },
  {
    name: 'prop meshes: merges same-material asset parts per variant mask and updates poses cleanly',
    run: () => {
      const dummyMat = new THREE.MeshStandardMaterial({ color: 0x999999 });
      const keys: PropMaterialKey[] = [
        'hydrant', 'newsBlue', 'newsYellow', 'newsWindow', 'boothFrame', 'boothGlass', 'boothSign', 'benchWood', 'iron',
        'binGreen', 'concrete', 'bush', 'dumpster', 'dumpsterLid', 'pallet', 'carton', 'drum', 'drumRed', 'bollard',
      ];
      const materials = Object.fromEntries(keys.map((k) => [k, dummyMat])) as unknown as Record<PropMaterialKey, THREE.Material>;
      const instances = [
        { id: 'h1', asset: 'hydrant' as const, x: 5, y: 0, z: 5, yaw: 0, variant: 0 }, // synthetic fixture
        { id: 'h2', asset: 'hydrant' as const, x: 15, y: 0, z: 5, yaw: 0, variant: 0 }, // synthetic fixture
        { id: 'b1', asset: 'phone_booth' as const, x: 25, y: 0, z: 5, yaw: 0, variant: 0 }, // synthetic fixture
      ];
      const built = buildPropMeshes(instances, materials);
      const hydrants = built.group.children.filter((c) => c.name.startsWith('hydrant:'));
      expect(hydrants.length === 1, `hydrant should merge all 4 parts into 1 InstancedMesh, got ${hydrants.length}`);
      const boothFrames = built.group.children.filter((c) => c.name === 'phone_booth:boothFrame');
      expect(boothFrames.length === 1, `phone_booth frames should merge into 1 InstancedMesh, got ${boothFrames.length}`);

      const moved = new THREE.Matrix4().makeTranslation(50, 1, 60); // synthetic fixture
      built.setPose('h2', moved);
      const readBack = new THREE.Matrix4();
      (hydrants[0] as THREE.InstancedMesh).getMatrixAt(1, readBack);
      expect(readBack.elements[12] === 50 && readBack.elements[13] === 1 && readBack.elements[14] === 60, 'setPose should update the merged instance matrix');
    },
  },
  {
    name: 'garbage bins: static bodies and lids are instanced and full_bag stays toggleable per bin',
    run: () => {
      const { groups, staticGroup } = buildGarbageBinGroups();
      expect(groups.size > 0, 'garbage bin groups should be created');
      const instanced = staticGroup.children.filter((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh);
      expect(instanced.length >= 2, `expected instanced body/lid meshes, got ${instanced.length}`);
      expect(instanced.every((m) => m.userData.still === true), 'static bin instanced meshes should carry userData.still');
      for (const [id, g] of groups) {
        const bag = g.getObjectByName('full_bag');
        expect(Boolean(bag), `bin ${id} should keep a toggleable full_bag mesh`);
        expect(g.children.length === 1, `bin ${id} should only keep dynamic full_bag outside staticGroup`);
      }
    },
  },
  {
    name: 'dock dressing: mooring bitt posts and bars are instanced',
    run: () => {
      const docks = createDockDressing(HARBOR_CITY);
      const bittPosts = docks.group.getObjectByName('dock_bitt_posts') as THREE.InstancedMesh | undefined;
      const bittBars = docks.group.getObjectByName('dock_bitt_bars') as THREE.InstancedMesh | undefined;
      expect(Boolean(bittPosts?.isInstancedMesh), 'dock_bitt_posts should be an InstancedMesh');
      expect(Boolean(bittBars?.isInstancedMesh), 'dock_bitt_bars should be an InstancedMesh');
      expect(bittPosts!.count === bittBars!.count && bittPosts!.count > 0, 'bitt posts and bars counts should match and be > 0');
    },
  },
  {
    name: 'distance hysteresis: disables shadows and distant objects cleanly without flickering',
    run: () => {
      // Shadows: active until 115m, re-enabled at <= 105m
      expect(stepDistanceFlag(100, true, 105, 115), 'stays on inside near threshold');
      expect(stepDistanceFlag(110, true, 105, 115), 'stays on inside hysteresis band');
      expect(!stepDistanceFlag(116, true, 105, 115), 'turns off beyond exit threshold');
      expect(!stepDistanceFlag(110, false, 105, 115), 'stays off inside hysteresis band');
      expect(stepDistanceFlag(105, false, 105, 115), 'turns back on at enter threshold');
      // Coast guard far cull: visible until 460m, restored at <= 430m
      expect(!stepDistanceFlag(461, true, 430, 460), 'hides beyond 460m');
      expect(!stepDistanceFlag(445, false, 430, 460), 'stays hidden in 430..460m band');
      expect(stepDistanceFlag(430, false, 430, 460), 'restores at 430m');
    },
  },
  {
    name: 'gallery: from inside, only what lines up with a door or window is drawn, and it all comes back for the shadows (#922)',
    run: () => {
      const g = GALLERY_VOLUMES.ground, sight = new ThroughOpenings([gallerySightLines()]);
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 2000);
      const thing = (x: number, z: number, parent: THREE.Object3D = scene) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
        m.position.set(g.x + x, 1.5, g.z + z); // relative to the gallery
        parent.add(m);
        return m;
      };
      const look = (x: number, y: number, z: number, tx: number, tz: number) => {
        camera.position.set(g.x + x, y, g.z + z); // relative to the gallery
        camera.lookAt(g.x + tx, y, g.z + tz);
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        return sight.hide(scene, camera);
      };
      // from the court, north: the big window runs from -4.4 to 2.2, then there is wall as far as the east end
      const window = thing(-1, -60), wall = thing(24, -40), statue = thing(3, -6), always = thing(26, -44);
      always.frustumCulled = false;
      const holder = thing(27, -46);
      thing(0, 0, holder);
      look(-1, 1.6, 4, 3, -20);
      const drawn = (o: THREE.Object3D) => o.visible;
      if (!drawn(window)) throw new Error('what stands in the window was left out');
      if (drawn(wall)) throw new Error('what the wall hides was still drawn');
      if (!drawn(statue)) throw new Error('something inside the gallery was left out');
      if (!drawn(always)) throw new Error('something that must always be drawn was left out');
      if (!drawn(holder)) throw new Error('a thing with others hanging from it was left out, and they went with it');
      sight.show();
      if (!scene.children.every(drawn)) throw new Error('something stayed hidden after the picture');
      if (look(-1, 1.6, -30, 24, -40) !== 0) throw new Error('something was left out from the street');
      // every opening must let you see straight out of it, from a step inside
      for (const { corners, out } of gallerySightLines().openings) {
        const mid = corners[0].clone().add(corners[2]).multiplyScalar(0.5), far = thing(0, 0);
        far.position.copy(mid).addScaledVector(out, 80);
        camera.position.copy(mid).addScaledVector(out, -1);
        camera.up.set(0, out.y ? 0 : 1, out.y ? 1 : 0);
        camera.lookAt(far.position);
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        sight.hide(scene, camera);
        if (!far.visible) throw new Error(`you cannot see out through the opening at ${mid.toArray().map((n) => n.toFixed(1))}`);
        sight.show();
        far.removeFromParent();
      }
    },
  },
];
