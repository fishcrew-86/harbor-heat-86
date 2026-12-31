import * as THREE from 'three';
import { createTimeOfDayLighting, glowsAtNight } from '../render/atmosphere';
import { DrawnTogether } from '../render/drawTogether';
import { skipHidden } from '../render/hiddenWalk';
import { castShadows, INDOOR_SHADOW_RANGE, shadedIndoors, type InteriorCullVolume } from '../render/interiorCuller';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const where = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

/** Work the renderer can leave out of a frame without anything looking different (#922) */
export const frameWorkScenarios = [
  {
    name: 'frame work: hidden things are not placed until they are shown, and then land where they belong',
    run: () => {
      const scene = new THREE.Scene();
      skipHidden(scene);
      const car = new THREE.Group(), cabin = new THREE.Group(), wheel = new THREE.Object3D();
      scene.add(car.add(cabin.add(wheel)));
      wheel.position.y = 1;
      scene.updateMatrixWorld();
      let placed = 0;
      const update = wheel.updateMatrix;
      wheel.updateMatrix = () => { placed++; update.call(wheel); };

      cabin.visible = false;
      car.position.x = 5; // synthetic fixture
      scene.updateMatrixWorld();
      expect(placed === 0 && where(wheel).x === 0, 'left alone while its cabin is hidden');
      expect(where(car).x === 5, 'what shows still moves');
      expect(wheel.getWorldPosition(new THREE.Vector3()).x === 5, 'and asking for the place of something hidden still gives it');

      car.position.x = 9; // synthetic fixture
      scene.updateMatrixWorld();
      cabin.visible = true; // shown again while the car stands still
      scene.updateMatrixWorld();
      expect(where(wheel).x === 9 && where(wheel).y === 1, `shown again, it is where the car went, got ${where(wheel).x}`);
    },
  },
  {
    name: 'frame work: an LOD has all its levels in place before it picks one',
    run: () => {
      const scene = new THREE.Scene();
      skipHidden(scene);
      const lod = new THREE.LOD(), near = new THREE.Object3D(), far = new THREE.Object3D();
      lod.addLevel(near, 0).addLevel(far, 20);
      far.visible = false;
      lod.position.x = 7; // synthetic fixture
      scene.add(lod);
      scene.updateMatrixWorld();
      expect(where(far).x === 7, 'the hidden level is placed too');
    },
  },
  {
    name: 'frame work: glows are only written when the light changes, and new ones still get theirs',
    run: () => {
      const renderer = { shadowMap: {}, toneMappingExposure: 1 } as unknown as THREE.WebGLRenderer;
      const v = () => ({ value: new THREE.Vector3() }), c = () => ({ value: new THREE.Color() }), n = () => ({ value: 0 });
      const sky = new THREE.Mesh();
      sky.userData.sky = { zenith: c(), horizon: c(), fogCol: c(), sunDir: v(), sunCol: c(), night: n(), cloudDetail: n() };
      const light = createTimeOfDayLighting(new THREE.Scene(), renderer, sky);
      let writes = 0, now = 0;
      const glow = () => now;
      const lamp = { get emissiveIntensity() { return now; }, set emissiveIntensity(x: number) { now = x; writes++; } };
      const at = new THREE.Vector3();
      light.update(12, at);
      glowsAtNight(lamp, 'emissiveIntensity', 0.2, 2);
      light.update(12.1, at);
      writes = 0;
      light.update(12.2, at);
      light.update(12.3, at);
      expect(writes === 0 && glow() === 0.2, `nothing to write through the day, got ${writes}`);
      light.update(23, at);
      expect(glow() === 2, `lit at night, got ${now}`);
      const late = glowsAtNight({ emissiveIntensity: 0 }, 'emissiveIntensity', 0, 3);
      light.update(23.1, at);
      expect(late.emissiveIntensity === 3, 'something made in the night lights up too');
      light.update(12, at);
      expect(glow() === 0.2, 'and off by day');
    },
  },
  {
    name: 'frame work: a batch has its own copy of a surface, so three.js keeps its shader',
    run: () => {
      const root = new THREE.Group(), g = new THREE.BoxGeometry(), paint = new THREE.MeshStandardMaterial({ color: 0x336699 });
      paint.customProgramCacheKey = () => 'mine';
      new DrawnTogether(root, paint, 1, [g]).add(g, new THREE.Matrix4());
      const batch = root.children[0] as THREE.BatchedMesh & { colorTexture?: unknown };
      const own = batch.material as THREE.MeshStandardMaterial;
      expect(own !== paint && own.color.equals(paint.color) && own.customProgramCacheKey() === 'mine', 'the same look, but not the same material');
      expect(batch.colorTexture === null, 'three.js reads a missing colorTexture as a change on every frame');
    },
  },
  {
    name: 'frame work: people indoors cast no shadow from across the street, and get it back close by',
    run: () => {
      const room = { group: new THREE.Group(), box: new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 6, 5)), movers: [], id: 'room' } satisfies InteriorCullVolume; // synthetic fixture
      const eye = (away: number) => new THREE.Vector3(5 + away, 2, 0);
      const guard = { x: 0, y: 0, z: 0 }; // synthetic fixture
      expect(shadedIndoors([room], guard, eye(INDOOR_SHADOW_RANGE + 1)), 'shaded from across the street');
      expect(!shadedIndoors([room], guard, eye(INDOOR_SHADOW_RANGE - 1)), 'not from the pavement');
      expect(!shadedIndoors([room], { ...guard, x: 8 }, eye(60)), 'nor out in the sun');
      expect(!shadedIndoors([room], { ...guard, y: 6 }, eye(60)), 'nor on the roof');

      const root = new THREE.Group(), body = new THREE.Mesh(), glow = new THREE.Mesh();
      body.castShadow = true;
      root.add(body, glow);
      castShadows(root, false);
      expect(!body.castShadow, 'off');
      castShadows(root, true);
      expect(body.castShadow && !glow.castShadow, 'back as they were');
    },
  },
];
