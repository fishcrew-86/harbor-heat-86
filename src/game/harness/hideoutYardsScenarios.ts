import { HIDEOUT_AREAS, atHideoutRamp, hideoutAreaFrame } from '../data/hideoutAreas';
import { AgentHarness } from './agentHarness';
import { lineDriver, type LinePoint } from './driveLine';

interface HideoutYardScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

/** a yard's pieces of cover: each car, van, barrier row, stack or bin counts once */
const COVER = /_(body|van|pallets|drums|tyres|trailer|container|dumpster|scrap_bin|crates|net_crates|barrier(_mid|_w|_m)?_0)$/;

export const hideoutYardsScenarios: HideoutYardScenario[] = [
  {
    name: 'hideout yards (#229): the four mainland compounds each hold at least six pieces of yard cover',
    run: (h) => {
      for (const id of ['motel_annex', 'salvage_shed', 'marsh_boathouse', 'rooftop_loft']) {
        const area = HIDEOUT_AREAS.find((a) => a.id === id)!;
        const f = hideoutAreaFrame(area);
        const cover = h.sim.city.props.filter((p) => p.id.startsWith(`${id}_`) && COVER.test(p.id) && p.baseY === f.G);
        expect(cover.length >= 6, `${id} has only ${cover.length} pieces of yard cover: ${cover.map((p) => p.id).join(', ')}`);
      }
    },
  },
  {
    name: 'hideout yards (#229): the loft ramp boom opens for a vehicle at the ramp foot or on the ramp, not for traffic on the road or cars in the yard',
    run: (h) => {
      const area = HIDEOUT_AREAS.find((a) => a.id === 'rooftop_loft')!;
      const site = h.sim.city.sites.find((s) => s.id === area.id)!;
      const f = hideoutAreaFrame(area);
      /** headings: up the ramp, down it, and along the road */
      const up = Math.atan2(-f.nx, -f.nz);
      const down = Math.atan2(f.nx, f.nz);
      const along = Math.atan2(f.rx, f.rz);
      const gate = site.nodes.gate;
      expect(atHideoutRamp(area, gate.x, gate.z, down), 'a car at the top of the ramp, leaving through the gate, should hold the boom open');
      const foot = f.at(f.gateU, -f.RAMP - 6);
      expect(atHideoutRamp(area, foot.x, foot.z, up), 'a car pulling up to the ramp foot from the road should open the boom');
      const mid = f.at(f.gateU + 1, -f.RAMP / 2);
      expect(atHideoutRamp(area, mid.x, mid.z, up) && atHideoutRamp(area, mid.x, mid.z, down), 'a car on the ramp should hold the boom open');
      expect(!atHideoutRamp(area, foot.x, foot.z, along), 'traffic passing the ramp foot along East Coast Road should leave the boom shut');
      const farLane = f.at(f.gateU, -f.RAMP - 12);
      expect(!atHideoutRamp(area, farLane.x, farLane.z, up), 'a car out on the far side of the road should leave the boom shut');
      const beside = f.at(f.gateU + 12, -f.RAMP - 2);
      expect(!atHideoutRamp(area, beside.x, beside.z, up), 'a car beside the ramp foot, off the ramp, should leave the boom shut');
      const parked = h.sim.city.sites.find((s) => s.id === `${area.id}_unit_1`)!.nodes.return_parking;
      expect(!atHideoutRamp(area, parked.x, parked.z, down), 'a car parked in the yard should leave the boom shut');
    },
  },
  {
    name: 'hideout yards (#942): every car at Coast Road Lofts, up on the deck and down below it, can be got into and driven out to the road',
    run: () => {
      const area = HIDEOUT_AREAS.find((a) => a.id === 'rooftop_loft')!, f = hideoutAreaFrame(area);
      expect(area.cars?.length === 6, `${area.cars?.length} cars`);
      for (const { id, u, v, under } of area.cars) {
        const h = new AgentHarness(), me = h.sim.getLocalAgent();
        h.press('enter_exit');
        const car = h.sim.vehicles.find((c) => c.id === `parked_${area.id}_${id}`);
        expect(car && !me.vehicleId, `${id} is missing, or you are still in your own car`);
        h.wait(1);
        expect(car.grounded && Math.abs(car.pos.y - (under ? 0 : f.G)) < 0.3, `${id} stands at ${car.pos.y.toFixed(2)}`);
        expect(car.locked, `${id} should be locked, like any car left parked`);
        car.locked = false; // the lockpick has its own scenarios
        h.cheatTeleport(car.pos.x + Math.cos(car.yaw) * 1.9, car.pos.z - Math.sin(car.yaw) * 1.9, car.pos.y);
        h.press('enter_exit');
        h.wait(1.5);
        expect(me.vehicleId === car.id, `could not get into ${id}`);
        const way: [number, number, number][] = under ? [[u, v, 0], [u, -19, 0], [u, -21, 0]]
          : [[u, v, f.G], ...(id === 'deck_coupe' ? [[20, 10, f.G], [22, 14, f.G], [18, 17, f.G]] : [[u + 1, 12, f.G], [u + 4, 15, f.G]]) as [number, number, number][],
            [8, 15, f.G], [4, 12, f.G], [f.gateU, 6, f.G], [f.gateU, 0, f.G], [f.gateU, -f.RAMP, 0], [f.gateU, -f.RAMP - 4, 0]];
        const driver = lineDriver(way.map(([a, b, y]): LinePoint => { const p = f.at(a, b); return [p.x, y, p.z]; }), 18);
        let arrived = false;
        for (let i = 0; i < 40 * 60 && !arrived; i++) {
          const input = driver.next(car);
          if (input) h.sim.step(input, 1 / 60); else arrived = true;
        }
        const at = [(car.pos.x - area.x) * f.rx + (car.pos.z - area.z) * f.rz, -((car.pos.x - area.x) * f.nx + (car.pos.z - area.z) * f.nz)].map((n) => n.toFixed(1));
        expect(arrived && car.pos.y < 0.5, `${id} got stuck at ${at} (y ${car.pos.y.toFixed(1)})`);
        expect(car.health > car.maxHealth * 0.9, `${id} was knocked about on the way: ${car.health.toFixed(0)}`);
      }
    },
  },
];
