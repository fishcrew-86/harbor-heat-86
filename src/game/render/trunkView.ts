import * as THREE from 'three';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import type { ScreenView } from '../sim/itemScreens';
import { whyNotInTrunk } from '../sim/itemSystem';
import type { SimSnapshot } from '../sim/simulation';
import type { ItemRig, VehicleRig } from './entityMeshes';
import { btn, esc } from './itemScreenParts';
import './trunkView.css';

type Hold = NonNullable<ScreenView['trunk']>;

// The same orthographic units drive the photographed models and their pointer targets.
// Rear row nearest you. Facing forward from behind the car, its +X side is screen left.
function layout(capacity: number) {
  const columns = capacity <= 3 ? capacity : 2;
  const rows = Math.ceil(capacity / columns);
  const width = Math.min(.88, (capacity === 3 ? 1.48 : 1.7) / columns);
  const height = Math.min(.58, 1.28 / rows);
  return Array.from({ length: capacity }, (_, i) => ({
    x: (i % columns - (columns - 1) / 2) * width,
    y: (Math.floor(i / columns) - (rows - 1) / 2) * height,
    width, height,
  }));
}

export function trunkControls(s: SimSnapshot, view: ScreenView): string {
  const hold = view.trunk!;
  const car = s.vehicles.find(v => v.id === hold.vehicleId);
  const me = s.localAgent;
  const hands = me.slots.map(id => id ? s.items.find(it => it.id === id && !it.consumed) ?? null : null);
  const held = hands[me.activeSlot] ?? hands.find(Boolean);
  const blocked = held && car ? whyNotInTrunk(held, car) : null;
  const full = !hands.includes(null);
  const spaces = layout(hold.capacity).map(({ x, y, width, height }, i) => {
    const item = hold.items[i];
    const action = item ? 'unload' : 'load';
    const key = item?.id ?? held?.id ?? '';
    const off = item ? full : !held || !!blocked;
    const label = item ? esc(item.label) : blocked ? 'No fit' : held ? '+ Place' : 'Free';
    return `<button data-action="${action}" data-key="${esc(key)}" class="cargo-target ${item ? 'filled' : blocked ? 'blocked' : ''}"
      style="left:${50 + x * 40}%;top:${50 - y * 40}%;width:${width * 40}%;height:${height * 40}%" ${off ? 'disabled' : ''}>
      <span>${label}</span></button>`;
  }).join('');
  const inHand = hands.map((it, i) => it ? btn('hold', `<kbd>${i + 1}</kbd> ${esc(ITEM_TEMPLATES[it.kind]?.shortLabel ?? it.label)}`,
    { key: String(i + 1), cls: held === it ? 'holding' : '' }) : '').join('');
  const hint = blocked || (full ? 'Hands full · Place a load first' : hold.items.length ? 'Click cargo to lift' : 'Click a free space to load');
  return `<header>${esc(hold.label)} · ${hold.items.length}/${hold.capacity} · ${hold.canHoldBulk ? 'Bulk OK' : 'Compact only'}</header>
    <div class="cargo-bay">${spaces}</div>
    <div class="cargo-hands"><strong>${esc(hint)}</strong>${inHand || 'Hands empty'}</div>`;
}

/**
 * Inspect only the actual vehicle and its cargo. This avoids pushing the player camera
 * through a wall or another parked car. A cutaway pass brings deep rows forward so even
 * the last crate in a box truck can be picked up without unloading anything else.
 */
export class TrunkView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 40);
  private readonly sun = new THREE.DirectionalLight(0xffdfae, 2.3);
  private readonly light = new THREE.HemisphereLight(0xfff7ed, 0x9782bb, 2);
  private readonly models = new WeakMap<ItemRig, THREE.Group>();
  private readonly stage = new THREE.Group();

  constructor() {
    this.scene.add(this.light, this.sun, this.stage);
  }

  draw(renderer: THREE.WebGLRenderer, hold: Hold, car: VehicleRig, items: Map<string, ItemRig>) {
    const { scene, camera, stage, sun } = this;
    const { clientWidth: w, clientHeight: h } = renderer.domElement;
    if (!w || !h) return;
    const scale = 1.25 / Math.min(w, h);
    camera.right = w * scale;
    camera.left = -camera.right;
    camera.top = h * scale;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    const anchor = car.cargoAnchor.getWorldPosition(new THREE.Vector3());
    const rotation = car.root.getWorldQuaternion(new THREE.Quaternion());
    const doors = car.cargoStyle === 'doors';
    anchor.add(new THREE.Vector3(0, doors ? .7 : .04, doors ? 0 : .26).applyQuaternion(rotation));
    camera.position.set(0, doors ? 1 : 5, -6).applyQuaternion(rotation).add(anchor);
    camera.lookAt(anchor);
    sun.position.set(3, 6, -4).applyQuaternion(rotation);
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.clear();
      // Borrow the live rig for one draw without reparenting it.
      stage.children = [car.root];
      renderer.render(scene, camera);
      renderer.clearDepth();
      stage.children = [];
      camera.position.set(0, 0, 6);
      camera.lookAt(0, 0, 0);
      sun.position.set(3, 6, 4);
      const spaces = layout(hold.capacity);
      hold.items.forEach((item, i) => {
        const rig = items.get(item.id);
        if (!rig || !spaces[i]) return;
        const { x, y, width, height } = spaces[i];
        let pose = this.models.get(rig);
        if (!pose) {
          pose = new THREE.Group();
          pose.rotation.set(.34, -.45, 0);
          const model = rig.root.clone();
          model.visible = true;
          rig.bounds.getCenter(model.position).negate();
          model.scale.setScalar(1);
          model.rotation.set(0, 0, 0);
          pose.add(model);
          this.models.set(rig, pose);
        }
        pose.position.set(x, y + height * .09, 0);
        pose.scale.setScalar(Math.min(width, height) * .9 / Math.max(.01, rig.bounds.getSize(new THREE.Vector3()).length()));
        stage.add(pose);
      });
      renderer.render(scene, camera);
    } finally {
      if (stage.children[0] === car.root) stage.children = [];
      else stage.clear();
      renderer.autoClear = clear;
    }
  }
}
