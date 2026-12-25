import { HIDEOUT_AREAS, atHideoutRamp, hideoutAreaFrame } from '../data/hideoutAreas';
import type { AgentHarness } from './agentHarness';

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
        const cover = h.sim.city.props.filter((p) => p.id.startsWith(`${id}_`) && COVER.test(p.id) && p.baseY === f.G && !p.id.includes('under_car'));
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
];
