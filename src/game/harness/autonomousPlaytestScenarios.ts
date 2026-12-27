import {
  buildBlindReviewerPrompt,
  buildPlaytestManifest,
  formatQaReport,
  PLAYTEST_TOURS,
} from './look/autonomousPlaytest';
import type { AgentHarness } from './agentHarness';

/** Autonomous recorded playtest helpers (#679). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const autonomousPlaytestScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'autonomous playtest (#679): built-in tours include night_checkpoint with valid loop and hour',
    run: () => {
      const tour = PLAYTEST_TOURS.night_checkpoint;
      expect(Boolean(tour), 'night_checkpoint tour should exist');
      expect(tour.loop === 'night_checkpoint', `unexpected loop: ${tour.loop}`);
      expect(tour.hour >= 0 && tour.hour < 24, `invalid hour: ${tour.hour}`);
      expect(Object.keys(PLAYTEST_TOURS).length >= 4, 'expected multiple built-in playtest tours');
    },
  },
  {
    name: 'autonomous playtest (#679): manifest, blind prompt, and QA report include stills and omit code hints',
    run: () => {
      const stills = ['agent-captures/qa/stills/01_approach_gantry.png', 'agent-captures/qa/stills/02_checkpoint_stop.png'];
      const manifest = buildPlaytestManifest(
        PLAYTEST_TOURS.night_checkpoint,
        'agent-captures/qa',
        stills,
        'agent-captures/video/night_checkpoint.webm',
        ['approach_gantry: heat=2 dist=24m'],
        [],
        '2026-12-26T00:00:00.000Z',
      );
      const prompt = buildBlindReviewerPrompt(manifest);
      for (const s of stills) expect(prompt.includes(s), `prompt missing still ${s}`);
      expect(prompt.includes('Severity') && prompt.includes('Category'), 'prompt should specify findings table columns');
      expect(/do not read source code/i.test(prompt), 'prompt must enforce blind review');

      const report = formatQaReport(manifest, '| P2 | Lighting | 01_approach_gantry.png | Example note | Night bridge |');
      expect(report.includes('night_checkpoint') && report.includes('**Stills:** 2'), 'report missing manifest header');
      expect(report.includes('Example note'), 'report missing reviewer notes');
      expect(report.includes('## Page Errors') && report.includes('- None'), 'report should note zero page errors');
    },
  },
];
