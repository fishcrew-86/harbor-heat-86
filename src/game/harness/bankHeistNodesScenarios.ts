import { validateCitySpatialInvariants } from '../sim/spatialValidator';
import type { AgentHarness } from './agentHarness';

interface BankNodeScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

const REQUIRED_BANK_HEIST_NODES = [
  'front_entry',
  'side_entry',
  'back_entry',
  'roof_entry',
  'security_office',
  'vault',
  'breach',
  'getaway',
  'guard_lobby',
  'guard_vault',
  'camera_lobby',
  'camera_hall',
] as const;

export const bankHeistNodesScenarios: BankNodeScenario[] = [
  {
    name: 'bank heist nodes (ADR-020): clearing bank exposes breach, getaway, guard and camera Site nodes with 0 spatial errors',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find((s) => s.id === 'bldg_clearing_bank');
      expect(Boolean(site), 'bldg_clearing_bank site must exist');
      const bank = city.buildings.find((b) => b.id === 'bldg_clearing_bank')!;

      for (const nodeId of REQUIRED_BANK_HEIST_NODES) {
        const node = site!.nodes[nodeId];
        expect(Boolean(node), `missing ADR-020 Site node "${nodeId}" on bldg_clearing_bank`);
        expect(Number.isFinite(node.x) && Number.isFinite(node.z), `node "${nodeId}" has non-finite coordinates`);
      }

      // Interior guard & camera nodes must sit inside the bank footprint
      for (const indoor of ['guard_lobby', 'guard_vault', 'camera_lobby', 'camera_hall'] as const) {
        const n = site!.nodes[indoor];
        const inX = Math.abs(n.x - bank.x) < bank.width * 0.5;
        const inZ = Math.abs(n.z - bank.z) < bank.depth * 0.5;
        expect(inX && inZ, `node "${indoor}" (${n.x}, ${n.z}) must lie inside bldg_clearing_bank`);
      }

      // Getaway node must sit outside the bank footprint on the street side
      const getaway = site!.nodes.getaway;
      const outside = Math.abs(getaway.x - bank.x) >= bank.width * 0.5 || Math.abs(getaway.z - bank.z) >= bank.depth * 0.5;
      expect(outside, 'getaway node must sit outside the bank walls');

      const report = validateCitySpatialInvariants(city);
      const errors = report.issues.filter((i) => i.severity === 'error');
      expect(errors.length === 0, `spatial errors: ${errors.map((i) => i.message).join('; ')}`);
    },
  },
];
