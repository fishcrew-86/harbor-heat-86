import * as THREE from 'three';
import {
  QUALITY_PRESETS,
  detectQualityFromRenderer,
  parseQualityPreset,
  resolveInitialQuality,
} from '../render/graphicsQuality';
import { createInteriorLightPool } from '../render/interiorLightPool';
import { batchStaticMeshes } from '../render/staticBatcher';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function countLights(root: THREE.Object3D): { points: THREE.PointLight[]; spots: THREE.SpotLight[] } {
  const points: THREE.PointLight[] = [];
  const spots: THREE.SpotLight[] = [];
  root.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight) points.push(o as THREE.PointLight);
    else if ((o as THREE.SpotLight).isSpotLight) spots.push(o as THREE.SpotLight);
  });
  return { points, spots };
}

export const graphicsQualityScenarios = [
  {
    name: 'graphics quality: parses preset strings case-insensitively and rejects invalid values',
    run: () => {
      expect(parseQualityPreset('low') === 'low', 'low');
      expect(parseQualityPreset('LOW') === 'low', 'LOW');
      expect(parseQualityPreset('med') === 'medium', 'med alias');
      expect(parseQualityPreset('Medium') === 'medium', 'Medium');
      expect(parseQualityPreset(' high ') === 'high', 'high trimmed');
      expect(parseQualityPreset('ultra') === null, 'invalid ultra');
      expect(parseQualityPreset('') === null, 'empty');
      expect(parseQualityPreset(null) === null, 'null');
    },
  },
  {
    name: 'graphics quality: auto-detects low, medium, and high GPUs and preserves preset ordering',
    run: () => {
      expect(detectQualityFromRenderer('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)') === 'low', 'Intel UHD -> low');
      expect(detectQualityFromRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)') === 'medium', 'Intel Iris Xe -> medium');
      expect(detectQualityFromRenderer('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)') === 'medium', 'AMD Radeon(TM) integrated -> medium');
      expect(detectQualityFromRenderer('ANGLE (AMD, AMD Radeon RX 7800 XT Direct3D11)') === 'high', 'AMD RX 7800 XT -> high');
      expect(detectQualityFromRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)') === 'high', 'NVIDIA RTX 4070 -> high');
      expect(detectQualityFromRenderer('ANGLE (Apple, Apple M2, OpenGL)') === 'medium', 'Apple M2 -> medium');
      expect(detectQualityFromRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))') === 'low', 'SwiftShader -> low');
      expect(detectQualityFromRenderer('') === 'medium', 'empty -> medium');
      expect(detectQualityFromRenderer('Mystery GPU 9000') === 'medium', 'unknown -> medium');

      const { low, medium, high } = QUALITY_PRESETS;
      expect(low.maxDpr <= medium.maxDpr && medium.maxDpr <= high.maxDpr, 'maxDpr monotonic');
      expect(low.pointLights <= medium.pointLights && medium.pointLights <= high.pointLights, 'pointLights monotonic');
      expect(low.spotLights <= medium.spotLights && medium.spotLights <= high.spotLights, 'spotLights monotonic');
      expect(low.shadowMapSize <= medium.shadowMapSize && medium.shadowMapSize <= high.shadowMapSize, 'shadowMapSize monotonic');
      expect(low.drawDistance < medium.drawDistance && medium.drawDistance < high.drawDistance, 'drawDistance monotonic');
      expect(low.postFxMode === 'direct' && medium.postFxMode === 'medium' && high.postFxMode === 'high', 'postFx modes');
    },
  },
  {
    name: 'graphics quality: resolveInitialQuality precedence is query > saved > automated > auto',
    run: () => {
      const q = resolveInitialQuality({
        query: 'low',
        saved: 'high',
        rendererString: 'NVIDIA GeForce RTX 4070',
        isAutomated: true,
      });
      expect(q.id === 'low' && q.source === 'query', 'query wins');

      const s = resolveInitialQuality({
        query: 'bogus',
        saved: 'medium',
        rendererString: 'NVIDIA GeForce RTX 4070',
        isAutomated: true,
      });
      expect(s.id === 'medium' && s.source === 'saved', 'saved beats automated and auto');

      const a = resolveInitialQuality({
        saved: null,
        rendererString: 'SwiftShader',
        isAutomated: true,
      });
      expect(a.id === 'high' && a.source === 'automated', 'automated defaults to high');

      const d = resolveInitialQuality({
        rendererString: 'Intel(R) UHD Graphics 630',
        isAutomated: false,
      });
      expect(d.id === 'low' && d.source === 'auto', 'auto detects GPU when no override');
    },
  },
  {
    name: 'interior light pool: pools point and spot lights, respects 55 m range, and updates budgets live',
    run: () => {
      const root = new THREE.Group();
      const holder = new THREE.Group();
      holder.position.set(10, 0, 0); // synthetic fixture
      root.add(holder);

      for (let i = 0; i < 10; i++) {
        const p = new THREE.PointLight(0xffaa00, 10 + i, 20, 1.5);
        p.position.set(i * 4, 2, 0); // world x = 10..46
        holder.add(p);
      }
      const farPoint = new THREE.PointLight(0x00ff00, 50, 20, 1.5);
      farPoint.position.set(120, 2, 0); // synthetic fixture (world x = 130, past 55 m)
      holder.add(farPoint);

      const spotNear = new THREE.SpotLight(0xfff1dc, 70, 24, 1.28, 0.25, 1.4);
      spotNear.position.set(5, 9, 0); // synthetic fixture (world 15, 9, 0)
      spotNear.target.position.set(5, 0, 0); // synthetic fixture (world 15, 0, 0)
      holder.add(spotNear, spotNear.target);

      const spotFar = new THREE.SpotLight(0x88ccff, 60, 24, 1.1, 0.3, 1.4);
      spotFar.position.set(80, 9, 0); // synthetic fixture (world 90, 9, 0 > 55 m)
      spotFar.target.position.set(80, 0, 0); // synthetic fixture
      holder.add(spotFar, spotFar.target);

      const pool = createInteriorLightPool(root, 12, 55, 15, 2);
      expect(pool.sourceCount === 11, `expected 11 point sources, got ${pool.sourceCount}`);
      expect(pool.spotSourceCount === 2, `expected 2 spot sources, got ${pool.spotSourceCount}`);
      expect(countLights(holder).points.length === 0 && countLights(holder).spots.length === 0, 'source lights removed from holder');
      expect(holder.children.length === 0, 'spot targets removed from holder');

      pool.update(new THREE.Vector3(0, 0, 0));
      let active = countLights(root);
      expect(active.points.filter((l) => l.intensity > 0).length === 10, 'only 10 points within 55 m lit');
      expect(active.spots.filter((l) => l.intensity > 0).length === 1, 'only 1 spot within 55 m lit');
      expect(active.spots[0].target.position.x === 15 && active.spots[0].target.position.y === 0, 'spot target world pose preserved');

      pool.setBudget(4, 0);
      active = countLights(root);
      expect(pool.pointBudget === 4 && pool.spotBudget === 0, 'budget reports 4/0');
      expect(active.points.length === 4 && active.spots.length === 0, 'scene holds 4 points and 0 spots');
      const nearestXs = active.points.map((l) => l.position.x).sort((a, b) => a - b);
      expect(nearestXs.join(',') === '10,14,18,22', `nearest 4 points win, got ${nearestXs.join(',')}`);

      pool.setBudget(8, 1);
      active = countLights(root);
      const restoredPoints = pool.pointBudget as number;
      const restoredSpots = pool.spotBudget as number;
      expect(restoredPoints === 8 && restoredSpots === 1, 'budget reports 8/1');
      expect(active.points.length === 8 && active.spots.length === 1, 'scene holds 8 points and 1 spot');
      expect(active.spots[0].intensity > 0 && active.spots[0].target.position.x === 15, 'restored spot keeps target and intensity');
    },
  },
  {
    name: 'graphics quality: the room in front of you gets the light slots, and turning round never snaps a light on or off',
    run: () => {
      const root = new THREE.Group();
      const lamp = (x: number, z: number, reach: number) => {
        const l = new THREE.PointLight(0xffffff, 10, reach, 1.6);
        l.position.set(x, 2, z);
        root.add(l);
      };
      for (let i = 0; i < 6; i++) lamp(i * 3 - 7.5, 12, 13); // a room just behind the camera
      for (let i = 0; i < 6; i++) lamp(i * 0.4 - 1, -14, 2); // little display lamps in front
      for (let i = 0; i < 4; i++) lamp(i * 6 - 9, -45, 13); // a room across a wide street
      const pool = createInteriorLightPool(root, 6);
      const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
      camera.position.set(0, 2, 0);
      const view = new THREE.Frustum();
      const look = (deg: number) => {
        camera.rotation.y = THREE.MathUtils.degToRad(deg);
        camera.updateMatrixWorld();
        view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        pool.update(camera.position, view);
        const lit = countLights(root).points.filter((l) => l.intensity > 0);
        return new Map(lit.map((l) => [l.position.toArray().join(), l.intensity / 10]));
      };
      const far = [...look(0)].filter(([at]) => at.endsWith(',-45'));
      expect(far.length === 4 && far.every(([, k]) => k > 0.5), `the room across the street should be lit: ${JSON.stringify(far)}`);
      let before = look(0);
      for (let deg = 0.25; deg <= 360; deg += 0.25) {
        const now = look(deg);
        for (const at of new Set([...before.keys(), ...now.keys()])) {
          const [x, y, z] = at.split(',').map(Number);
          if (!view.intersectsSphere(new THREE.Sphere(new THREE.Vector3(x, y, z), 4))) continue; // only the faint rim of its glow is in view
          const step = Math.abs((now.get(at) ?? 0) - (before.get(at) ?? 0));
          expect(step < 0.25, `the light at ${at} jumps by ${Math.round(step * 100)}% at ${deg} degrees`);
        }
        before = now;
      }
    },
  },
  {
    name: 'graphics quality: static batcher merges additive halos and basic solid colors without merging alpha translucency',
    run: () => {
      const root = new THREE.Group();
      const additiveMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      for (let i = 0; i < 3; i++) {
        const g = new THREE.PlaneGeometry(1, 1);
        const rgb = new Float32Array(g.attributes.position.count * 3);
        const c = new THREE.Color(i === 0 ? 0xff0000 : i === 1 ? 0x00ff00 : 0x0000ff);
        for (let j = 0; j < rgb.length; j += 3) c.toArray(rgb, j);
        g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        const m = new THREE.Mesh(g, additiveMat);
        m.position.set(i * 2, 0, 0); // synthetic fixture
        m.renderOrder = 3;
        root.add(m);
      }

      const alphaMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
      for (let i = 0; i < 2; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), alphaMat);
        m.position.set(i * 2, 1, 0); // synthetic fixture
        root.add(m);
      }

      const basicA = new THREE.MeshBasicMaterial({ color: 0x336699 });
      const basicB = new THREE.MeshBasicMaterial({ color: 0xcc6633 });
      const bm1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basicA);
      const bm2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), basicB);
      bm2.position.set(2, 0, 0); // synthetic fixture
      root.add(bm1, bm2);

      const stats = batchStaticMeshes(root, []);
      expect(stats.batches === 2, `expected 2 batches (additive halos + basic colors), got ${stats.batches}`);
      expect(basicA.color.getHex() === 0x336699 && !basicA.vertexColors, 'basicA not mutated');
      expect(basicB.color.getHex() === 0xcc6633 && !basicB.vertexColors, 'basicB not mutated');
      const alphaLeft = root.children.filter((o) => (o as THREE.Mesh).material === alphaMat);
      expect(alphaLeft.length === 2, 'normal alpha-transparent meshes stay unmerged');
    },
  },
];
