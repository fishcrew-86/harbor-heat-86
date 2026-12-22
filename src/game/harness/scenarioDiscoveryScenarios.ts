import type { AgentHarness } from './agentHarness';

interface DiscoveredScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

export const scenarioDiscoveryScenarios: DiscoveredScenario[] = [
  {
    name: 'harness: auto-discovers *Scenarios.ts files without editing scenarios.ts',
    run: () => {},
  },
];
