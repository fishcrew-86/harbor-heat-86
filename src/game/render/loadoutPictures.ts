import * as T from 'three';
import type { AgentRig, ItemRig } from './entityMeshes';
import type { ItemEntity } from '../data/types';
import { prizeShown } from './prizeModels';
import { isGun } from '../data/gunConfig';
import { gunModelsSettled } from './gunMeshes';
import { loadParcel } from './deadDrop';

/** Photograph the actual rigs without moving the originals or changing world lighting. */
export class LoadoutPictures {
  private renderer?: T.WebGLRenderer;
  private cache = new Map<string, string>();
  private disposed = false;
  private portraits = new Map<string, string>();

  resetPortrait() { this.portraits.clear(); }

  constructor(private agent: () => AgentRig | undefined, private items: Map<string, ItemRig>) {}

  portrait(target: HTMLElement, mask = false) {
    const agent = this.agent();
    if (!agent) return;
    const key = mask ? 'mask' : 'player';
    const cached = this.portraits.get(key);
    if (cached) return this.show(target, cached);
    const url = this.paint(target, mask ? agent.maskMesh : agent.root, key);
    if (url) this.portraits.set(key,url);
  }

  async item(target: HTMLElement, item: ItemEntity) {
    const key = [prizeShown(item) ?? item.kind, item.suppressor, item.gunParts, item.category, item.freightJobId].join('/');
    const cached = this.cache.get(key);
    if (cached) return this.show(target, cached);
    // The weapon loader replaces its temporary block asynchronously.
    if (isGun(item.kind)) await gunModelsSettled();
    if (['street_package','order_parcel','order_parcel_illicit'].includes(item.kind)) {
      try { await loadParcel(); } catch { return; }
    }
    const rig = this.items.get(item.id);
    if (!rig || this.disposed) return;
    const url = this.paint(target, rig.gun?.root ?? rig.root, item.kind);
    if (url) {
      if (this.cache.size >= 64) this.cache.clear();
      this.cache.set(key, url);
    }
  }

  private show(target: HTMLElement, url: string) {
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    image.src = url;
    target.replaceChildren(image);
  }

  private paint(target: HTMLElement, source: T.Object3D, kind: string) {
    const player = kind === 'player';
    // A browser at its WebGL context limit can still use the icon controls.
    if (this.disposed) return;
    if (!this.renderer) {
      try { this.renderer = new T.WebGLRenderer({ alpha: true, antialias: true }); }
      catch { this.disposed = true; return; }
    }
    const renderer = this.renderer;
    const scene = new T.Scene(), pivot = new T.Group(), model = source.clone();
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.visible = true;
    pivot.add(model);
    scene.add(pivot);
    const bounds = new T.Box3().setFromObject(model, true);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new T.Vector3());
    if (player) pivot.rotation.set(0.02, 0.39, 0);
    else if (kind === 'bat') pivot.rotation.set(-0.3, 0, -0.08);
    else pivot.rotation.set(0.27, size.z > size.x ? 1.43 : -0.38, 0);
    bounds.setFromObject(pivot, true);
    pivot.position.sub(bounds.getCenter(new T.Vector3()));
    bounds.getSize(size);
    const w = Math.max(0.01, size.x * 0.54), h = Math.max(0.01, size.y * 0.54);
    const camera = new T.OrthographicCamera(-w,w,h,-h,0.001,100);
    camera.position.z = 10;
    scene.add(new T.HemisphereLight(0xfffaff, 0xaaaadd, 1.85));
    for (const [x,y,z,color,power] of [[4,7,5,0xffebd0,2.15],[-3,2,-2,0x63edff,4],[4,1,-3,0xff509e,3]]) {
      const light = new T.DirectionalLight(color,power);
      light.position.set(x,y,z);
      scene.add(light);
    }
    const scale = (player ? 960 : 360) / Math.max(w,h);
    renderer.setSize(Math.ceil(w*scale), Math.ceil(h*scale), false);
    renderer.render(scene,camera);
    const url = renderer.domElement.toDataURL();
    this.show(target,url);
    return url;
  }

  dispose() {
    this.disposed = true;
    this.cache.clear();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
  }
}
