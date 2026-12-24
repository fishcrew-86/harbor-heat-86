import { SHOP_FIXTURES } from '../data/exchangeShops';
import type { BuildingDef, CityConfig, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { SWING_ANGLE, type DoorState } from './doors';
import type { SolidBox } from './math';

export const JAMB = 0.1, LEAF_HEIGHT = 2.35;
type Pane = Vec3 & { id: string; width: number; height: number; yaw: number };

// Window dimensions in the same storefront frame as the canopy and signs.
export function shopWindows(b: BuildingDef): Pane[] {
  const intr = b.interior;
  if (intr?.role !== 'quick_stop') return [];
  const alongZ = intr.doorSide === 'north' || intr.doorSide === 'south';
  const side = (alongZ ? b.width : b.depth)/2, front = (alongZ ? b.depth : b.width)/2;
  const width = side - intr.doorWidth/2 - 1.1, depth = Math.min(4, front*0.7);
  return [-1, 1].flatMap(s => [
    { id: b.id+'/front/'+s, x: s*(intr.doorWidth/2+(width+1.1)/2), y: 1.7, z: front+0.02, width, height: 1.7, yaw: 0 },
    { id: b.id+'/side/'+s, x: s*(side+0.02), y: 1.8, z: front-1.2-depth/2, width: depth, height: 1.5, yaw: s*Math.PI/2 },
  ]);
}

/** A Quick Stop's windows where they stand in the city */
function placed(b: BuildingDef, windows = shopWindows(b)): Pane[] {
  if (!b.interior) return [];
  const yaw = { south: 0, north: Math.PI, east: Math.PI/2, west: -Math.PI/2 }[b.interior.doorSide];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return windows.map(p => ({ ...p, yaw: yaw+p.yaw, y: b.baseY+p.y,
    x: b.x+c*p.x+s*p.z, z: b.z-s*p.x+c*p.z }));
}

/**
 * The walls as a bullet meets them: the see-through front windows of the hand-dressed shops are open, so a shot breaks
 * the glass and carries on, as it does through a shop door (#514). Everything on foot still meets the whole wall, and so
 * does sight. The side windows are panels on a solid wall, and stay solid.
 */
export function openShopFronts(city: CityConfig, boxes: readonly SolidBox[]): SolidBox[] {
  const holes = city.buildings.filter(b => SHOP_FIXTURES[b.id])
    .flatMap(b => placed(b, shopWindows(b).filter(w => w.yaw === 0)).map(pane => ({ wall: b.id+'_w', pane })));
  const near = 0.05; // the glass hangs just off the wall's face
  return boxes.flatMap(box => {
    const pane = holes.find(({ wall, pane: p }) => box.id.startsWith(wall) && p.y > box.minY && p.y < box.maxY
      && p.x > box.minX-near && p.x < box.maxX+near && p.z > box.minZ-near && p.z < box.maxZ+near)?.pane;
    if (!pane) return [box];
    const [lo, hi] = [pane.y-pane.height/2, pane.y+pane.height/2], half = pane.width/2;
    const beside = Math.abs(Math.cos(pane.yaw)) > 0.5
      ? [{ ...box, maxX: pane.x-half }, { ...box, minX: pane.x+half }]
      : [{ ...box, maxZ: pane.z-half }, { ...box, minZ: pane.z+half }];
    const across = Math.abs(Math.cos(pane.yaw)) > 0.5
      ? { ...box, minX: pane.x-half, maxX: pane.x+half } : { ...box, minZ: pane.z-half, maxZ: pane.z+half };
    return [...beside, { ...across, maxY: lo }, { ...across, minY: hi }];
  });
}

function panes(city: CityConfig): Pane[] {
  return city.buildings.flatMap(b => {
    if (b.interior?.role === 'quick_stop') return placed(b);
    if (!b.shopfront || b.interior) return [];
    const width = (b.width-3.8)/2, z = b.z+b.depth/2;
    return [
      ...[-1,1].map(s => ({ id: b.id+'/display/'+s, x: b.x+s*(1.15+width/2), y: b.baseY+1.44,
        z: z+0.21, width: width-0.15, height: 1.75, yaw: 0 })),
      { id: b.id+'/door', x: b.x, y: b.baseY+1.63, z: z+0.25, width: 1.2, height: 1.53, yaw: 0 },
    ];
  });
}

export class ShopGlass {
  readonly broken = new Map<string, Pane>();
  readonly windows: Pane[];
  private readonly doors: DoorState[];

  constructor(city: CityConfig, doors: DoorState[], private readonly report: (pos: Pane) => void) {
    this.windows = panes(city);
    this.doors = doors.filter(d => d.def.kind === 'swing');
  }

  private *intact(near?: Vec3, reach = 0): Generator<Pane> {
    for (const p of this.windows) {
      if (near && (Math.abs(near.x-p.x) > reach+p.width/2 || Math.abs(near.z-p.z) > reach+p.width/2)) continue;
      if (!this.broken.has(p.id)) yield p;
    }
    for (const { def, open } of this.doors) {
      if (near && (Math.abs(near.x-def.x) > reach+def.width || Math.abs(near.z-def.z) > reach+def.width)) continue;
      const half = def.width/2-JAMB, post = def.solid ? 0.24 : 0.09;
      const transom = def.id+'/top', height = def.height-LEAF_HEIGHT-0.21;
      if (height > 0 && !this.broken.has(transom)) {
        yield { id: transom, x: def.x, z: def.z, y: def.baseY+LEAF_HEIGHT+0.11+height/2,
          width: 2*half, height, yaw: Math.atan2(def.nx, def.nz) };
      }
      const bottom = def.solid ? 1.3 : 0.32, top = LEAF_HEIGHT-post;
      for (const side of [1,-1]) {
        const id = def.id+'/'+side;
        if (this.broken.has(id)) continue;
        const yaw = Math.atan2(def.nx, def.nz) + (side === 1 ? 0 : Math.PI) + side*open*SWING_ANGLE;
        yield { id, yaw, width: half-2*post-0.01, height: top-bottom, y: def.baseY+(top+bottom)/2,
          x: def.x+side*half*def.nz-Math.cos(yaw)*(half-0.01)/2,
          z: def.z-side*half*def.nx+Math.sin(yaw)*(half-0.01)/2 };
      }
    }
  }

  readonly historical = new Set<string>();

  // Resolve only local, intact panes. Repeated packets must not replay effects or alert witnesses.
  receive(ids: string[], historical: boolean) {
    const wanted = new Set(ids);
    for (const pane of this.intact()) {
      if (!wanted.has(pane.id)) continue;
      this.broken.set(pane.id, pane);
      if (historical) this.historical.add(pane.id);
    }
  }

  private break(p: Pane) {
    this.broken.set(p.id, p);
    this.report(p);
  }

  // Only test the actual bullet segment, ending at the first solid hit.
  shoot(from: Vec3, to: Vec3) {
    for (const p of this.intact()) {
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
      const dx = to.x-from.x, dz = to.z-from.z;
      const normal = dx*s+dz*c;
      if (Math.abs(normal) < 1e-6) continue;
      const t = ((p.x-from.x)*s+(p.z-from.z)*c)/normal;
      if (t < 0 || t > 1+0.04/Math.abs(normal)) continue;
      if (Math.abs(from.y+(to.y-from.y)*t-p.y) > p.height/2) continue;
      if (Math.abs((from.x+dx*t-p.x)*c-(from.z+dz*t-p.z)*s) <= p.width/2) this.break(p);
    }
  }

  ram(v: VehicleState, dt: number) {
    const pace = Math.hypot(v.vel.x,v.vel.z);
    if (pace < 5) return;
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const reach = Math.hypot(spec.length, spec.width)/2 + pace*dt + 0.04;
    for (const p of this.intact(v.pos, reach)) {
      if (v.pos.y+spec.height < p.y-p.height/2 || v.pos.y > p.y+p.height/2) continue;
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
      const dx = v.pos.x-p.x, dz = v.pos.z-p.z, gap = dx*s+dz*c;
      const speed = v.vel.x*s+v.vel.z*c;
      if (speed*gap >= 0 || Math.abs(speed) < 5) continue;
      // Doors start swinging at bumper contact, before the smaller chassis
      // collision circle gets there. Test the panel against the whole footprint.
      const x = dx+v.vel.x*dt, z = dz+v.vel.z*dt;
      const across = Math.abs(c*fx-s*fz), along = Math.abs(s*fx+c*fz);
      if (Math.abs(x*s+z*c) > (spec.length*along+spec.width*across)/2+0.04) continue;
      if (Math.abs(x*c-z*s) > (p.width+spec.length*across+spec.width*along)/2) continue;
      if (Math.abs(x*fx+z*fz) > (spec.length+p.width*across)/2+0.04) continue;
      if (Math.abs(x*fz-z*fx) > (spec.width+p.width*along)/2+0.04) continue;
      this.break(p);
    }
  }
}
