#!/usr/bin/env node
// Refreshes src/game/harness/scenarioWeights.json from a finished CI run, so GitHub's shards stay even.
//   npm run test:scenarios:weigh            the newest green CI run
//   npm run test:scenarios:weigh -- <run>   that run
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const LISTED_FROM_SEC = 8;
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const run = process.argv[2] ?? gh('run', 'list', '--workflow', 'ci.yml', '--status', 'success', '--limit', '1', '--json', 'databaseId', '--jq', '.[0].databaseId').trim();
const log = gh('run', 'view', run, '--log');
const found = [...log.matchAll(/PASS {2}(.*?) {2}\([\d.]+s sim, (\d+)ms\)/g)].map(([, name, ms]) => [name, Math.round(ms / 1000)]);
if (found.length < 100) throw new Error(`Run ${run} lists only ${found.length} scenarios`);
const slow = found.filter(([, sec]) => sec >= LISTED_FROM_SEC).sort(([a], [b]) => (a < b ? -1 : 1));
fs.writeFileSync(new URL('../src/game/harness/scenarioWeights.json', import.meta.url), `${JSON.stringify(Object.fromEntries(slow), null, 2)}\n`);
console.log(`✓ ${slow.length} slow scenarios of ${found.length}, from run ${run}`);
