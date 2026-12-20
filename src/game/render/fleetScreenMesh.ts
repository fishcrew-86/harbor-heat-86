import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/fleetScreen.glb?url';
import type { ItemRig } from './entityMeshes';

const shell = new THREE.BoxGeometry(1.36, 1.98, .97).translate(0, .99, 0);
const enamel = new THREE.MeshStandardMaterial({ color: 0xc8bda1 });
let body: Promise<THREE.Group> | undefined;

function loadConsole() {
  return body ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = true;
      const paint = part.material as THREE.MeshStandardMaterial;
      paint.metalness = paint.name === 'chrome' ? 0.5 : 0.06;
      paint.roughness = 0.58;
      paint.emissive.copy(paint.color);
      paint.emissiveIntensity = 0.19;
    });
    return scene;
  });
}

export function createFleetScreen(): ItemRig {
  const root = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const monitor = new THREE.Mesh(new THREE.PlaneGeometry(.87, .65),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  monitor.position.set(-.102, 1.51, .211);
  const placeholder = new THREE.Mesh(shell, enamel);
  root.add(placeholder);
  const bounds = new THREE.Box3().setFromObject(root);
  loadConsole().then(template => {
    root.remove(placeholder);
    root.add(template.clone(), monitor);
  }).catch(error => console.warn('Fleet Screen unavailable', error));
  let previous: string | undefined;
  return { root, bounds, syncDispatch(routes) {
    const sig = routes.join('|');
    if (sig === previous) return;
    previous = sig;
    ctx.fillStyle = '#06272b';
    ctx.fillRect(0, 0, 512, 384);
    ctx.fillStyle = '#70ffcc';
    ctx.font = 'bold 45px monospace';
    ctx.fillText('FLEET DISPATCH', 26, 64);
    ctx.fillRect(26, 86, 450, 5);
    ctx.font = 'bold 32px monospace';
    ctx.fillStyle = '#ffda76';
    if (!routes.length) ctx.fillText('READY TO HIRE', 26, 163);
    routes.forEach((r, i) => ctx.fillText(r.toUpperCase(), 26, 135 + i * 47, 450));
    ctx.fillStyle = '#00141944';
    for (let y = 0; y < 384; y += 6) ctx.fillRect(0, y, 512, 2);
    texture.needsUpdate = true;
  } };
}
