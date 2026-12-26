import * as THREE from 'three';
import { HARBOR_CITY } from '../data/harborCity';
import { BrokenGlass, frameShards, groundShards } from '../render/brokenGlass';
import { ShopGlass } from '../sim/shopGlass';

/** What a broken window leaves behind (#586) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const spots = (geo: THREE.BufferGeometry) => Array.from(geo.getAttribute('position').array as Float32Array);
const count = (scene: THREE.Scene) => {
  let n = 0;
  scene.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) n++; });
  return n;
};

export const brokenGlassScenarios: { name: string; run: () => void }[] = [
  {
    name: 'broken glass (#586): what is left stays inside the frame, and breaks the same for everyone',
    run: () => {
      for (const [w, h] of [[0.6, 1.9], [1.8, 0.4], [4.2, 1.7]]) {
        const at = spots(frameShards('a', w, h));
        expect(at.length > 0 && at.every(Number.isFinite), 'no glass left in the frame');
        for (let i = 0; i < at.length; i += 3) expect(Math.abs(at[i]) <= w / 2 + 1e-5 && Math.abs(at[i + 1]) <= h / 2 + 1e-5, `glass sticks out of a ${w} x ${h} m frame`);
        const ground = spots(groundShards('a', w));
        for (let i = 0; i < ground.length; i += 3) expect(ground[i + 1] > 0 && ground[i + 1] < 0.05, 'glass is not lying on the ground');
      }
      expect(spots(frameShards('a', 2, 1)).join() === spots(frameShards('a', 2, 1)).join(), 'the same window broke in two ways');
      expect(spots(frameShards('a', 2, 1)).join() !== spots(frameShards('b', 2, 1)).join(), 'every window breaks the same way');
    },
  },
  {
    name: 'broken glass (#586): edges show at once and swing with a door, and the ground fills when the glass lands',
    run: () => {
      const scene = new THREE.Scene(), left = new BrokenGlass(scene, HARBOR_CITY);
      const window = new ShopGlass(HARBOR_CITY, [], () => {}).windows.find((w) => w.id.includes('/front/'))!;
      const door = new THREE.Group();
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.9).translate(-0.6, 1.3, 0));
      pane.userData = { shopGlass: 'door/1', glassPane: true };
      door.add(pane);
      scene.add(door);
      pane.visible = false;
      left.add(window, [pane]);
      const inDoor = { ...window, id: 'door/1' };
      left.add(inDoor, [pane]);

      expect(count(scene) === 4, 'expected edges and ground glass for two panes');
      for (const p of [window, inDoor]) left.show(p, 0.1, window);
      expect(count(scene) === 2, 'only the edges should show while the glass falls');
      const floor = left.show(window, 0.1, window);
      expect(floor <= window.y - window.height / 2 && floor > window.y - 4, `the glass lands at ${floor}, not on the pavement`);
      for (const p of [window, inDoor]) left.show(p, Infinity, window); // broken before you joined
      expect(count(scene) === 4, 'an old break should look finished at once');

      const edges = door.children[1] as THREE.Mesh;
      const middle = () => new THREE.Box3().setFromObject(edges).getCenter(new THREE.Vector3());
      expect(middle().distanceTo(new THREE.Vector3(-0.6, 1.3, 0)) < 0.2, 'the edges are not in the door');
      door.rotation.y = Math.PI / 2;
      door.updateMatrixWorld(true);
      expect(middle().z > 0.4, 'the door swung and its glass stayed behind');

      for (const p of [window, inDoor]) left.show(p, 60, { ...window, x: window.x + 500 });
      expect(count(scene) === 0, 'broken glass is drawn from across the city');
      left.dispose();
    },
  },
  {
    name: 'broken glass (#554): it shows and swings with a door whose own parts are hidden and drawn elsewhere',
    run: () => {
      const scene = new THREE.Scene(), left = new BrokenGlass(scene, HARBOR_CITY);
      const window = new ShopGlass(HARBOR_CITY, [], () => {}).windows[0];
      const places = new THREE.Group(), leaf = new THREE.Group();
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.9).translate(-0.6, 1.3, 0));
      pane.userData = { shopGlass: window.id, glassPane: true, drawnElsewhere: true };
      places.visible = false;
      places.add(leaf);
      leaf.add(pane);
      scene.add(places);
      left.add(window, [pane]);
      left.show(window, 0.1, window);
      expect(count(scene) === 1, 'the edges are hidden with the door');
      const edges = scene.children[1];
      const middle = () => new THREE.Box3().setFromObject(edges).getCenter(new THREE.Vector3());
      expect(middle().distanceTo(new THREE.Vector3(-0.6, 1.3, 0)) < 0.2, 'the edges are not in the door');
      leaf.rotation.y = Math.PI / 2;
      leaf.updateMatrixWorld(true);
      left.show(window, 0.2, window);
      expect(middle().z > 0.4, 'the door swung and its glass stayed behind');
      left.dispose();
    },
  },
];
