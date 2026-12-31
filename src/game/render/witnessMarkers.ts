import * as THREE from 'three';
import type { AgentState } from '../data/types';
import type { Pedestrian } from '../sim/pedestrians';
import type { Perception } from '../sim/perception';
import type { StaffAlert } from '../sim/securityCameras';

/** Depth-tested so a witness behind a wall doesn't give away their location. */
export class WitnessMarkers extends THREE.Group {
  private readonly badges = new Map<string, THREE.SpriteMaterial>();
  private readonly sprites: THREE.Sprite[] = [];

  private badge(label: string, fill: number) {
    const key = label + ':' + fill;
    const cached = this.badges.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const color = label === '?' ? '#ffda62' : '#ff7259';
    ctx.fillStyle = '#121829';
    ctx.beginPath();
    ctx.arc(64, 58, 49, 0, 2*Math.PI);
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#3d4457';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(64, 58, 49, -Math.PI/2, (2*fill/20 - 0.5)*Math.PI);
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(51, 108); ctx.lineTo(77, 108); ctx.lineTo(64, 126); ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = 'bold 68px Arial';
    ctx.fillText(label, 64, 82);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false });
    this.badges.set(key, material);
    return material;
  }

  update(sense: Perception, people: readonly Pedestrian[], agents: AgentState[], eye: THREE.Vector3, staff: readonly StaffAlert[] = []) {
    let count = 0;
    const show = (w: Pedestrian | AgentState, alert?: StaffAlert) => {
      const call = 'state' in w ? w.call : undefined;
      const level = alert ? alert.level : sense.suspicion(w);
      if (!call && !alert && !level) return;
      const { x, y, z } = w.pos;
      const range = Math.hypot(x-eye.x, y-eye.y, z-eye.z);
      if (range > 65) return;
      const label = alert ? alert.label : call ? (call.run ? '!' : '☎') : level === 1 ? '!' : '?';
      const badge = this.badge(label, Math.ceil(20*(call ? call.remaining/10 : level)));
      if (!this.sprites[count]) {
        const sprite = new THREE.Sprite(badge);
        this.sprites.push(sprite);
        this.add(sprite);
      }
      const sprite = this.sprites[count++];
      sprite.material = badge;
      sprite.visible = true;
      const size = Math.min(1.4, Math.max(0.32, range*0.065));
      sprite.scale.setScalar(size);
      sprite.position.set(x, y + ('scale' in w ? 1.96*w.scale : 2) + size/2, z);
    };
    for (const p of people) show(p);
    for (const a of agents) if (a.isPolice) show(a);
    for (const s of staff) show(s.body, s);
    for (let i=count; i<this.sprites.length; i++) this.sprites[i].visible = false;
  }

  dispose() {
    for (const m of this.badges.values()) { m.map?.dispose(); m.dispose(); }
    this.clear();
  }
}
