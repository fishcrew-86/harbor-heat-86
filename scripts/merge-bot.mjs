#!/usr/bin/env node
// Merge bot (docs/MERGE_BOT.md). Turns on auto-merge for approved PRs and points stacked PRs at main when the
// PR below them lands. The merge queue does the testing and merging: this never merges, pushes or approves.
//   node scripts/merge-bot.mjs approved <pr>   a PR was approved
//   node scripts/merge-bot.mjs landed <pr>     a PR was merged into main
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const MAIN = 'main';
const FIELDS = 'number,state,isDraft,isCrossRepository,baseRefName,headRefName,reviewDecision,autoMergeRequest,body';

const REF = String.raw`(?:\[[^\]\n]*\]\()?(?:#|https://github\.com/[\w.-]+/[\w.-]+/pull/)\d+\)?`;
const LANDS_AFTER = new RegExp(String.raw`\blands\s+after\b[\s:*_]*(${REF}(?:[\s,&*_]*(?:and\s+)?${REF})*)?`, 'gi');

/** PRs named in "Lands after #N" lines. `unclear` is true when such a line names no PR we can read. */
export function landsAfter(body) {
  const waits = new Set();
  let unclear = false;
  for (const [, refs] of (body ?? '').replace(/<!--[\s\S]*?-->/g, '').matchAll(LANDS_AFTER)) {
    if (!refs) unclear = true;
    // Drop link text first: only the link's target counts
    else for (const [, n] of refs.replace(/\[[^\]]*\]/g, '').matchAll(/(?:#|\/pull\/)(\d+)/g)) waits.add(Number(n));
  }
  return { waits: [...waits], unclear };
}

/** Why the bot must not turn on auto-merge for this PR, or null when it may. `hasLanded(n)` looks up a PR. */
export function whyNot(pr, hasLanded) {
  if (pr.state !== 'OPEN') return 'not open';
  if (pr.isDraft) return 'draft';
  if (pr.isCrossRepository) return 'from a fork';
  // With another base, --auto would merge straight into that branch: only main has the queue
  if (pr.baseRefName !== MAIN) return `targets ${pr.baseRefName}, not ${MAIN}`;
  if (pr.reviewDecision !== 'APPROVED') return 'not approved';
  if (pr.autoMergeRequest) return 'auto-merge is already on';
  const { waits, unclear } = landsAfter(pr.body);
  if (unclear) return 'has a "Lands after" line without a readable PR number';
  const waiting = waits.filter((n) => !hasLanded(n));
  return waiting.length ? `waits for ${waiting.map((n) => `#${n}`).join(', ')}` : null;
}

export function createBot(api, log = console.log) {
  const hasLanded = (n) => {
    try {
      const pr = api.view(n);
      return pr.state === 'MERGED' && pr.baseRefName === MAIN;
    } catch {
      return false; // not a PR, or lookup failed: keep waiting
    }
  };
  const enable = (pr) => {
    const reason = whyNot(pr, hasLanded);
    if (reason) return log(`#${pr.number}: left alone (${reason})`);
    api.autoMerge(pr.number);
    log(`#${pr.number}: auto-merge on`);
  };

  return {
    approved: (n) => enable(api.view(n)),

    landed(n) {
      const landed = api.view(n);
      if (landed.state !== 'MERGED' || landed.baseRefName !== MAIN) return log(`#${n}: has not landed on ${MAIN}`);
      const failures = [];
      for (const pr of api.listOpen()) {
        // A fork's branch can share a name with one of ours
        const stacked = !landed.isCrossRepository && pr.baseRefName === landed.headRefName;
        if (pr.isDraft || pr.isCrossRepository || (!stacked && !landsAfter(pr.body).waits.includes(n))) continue;
        try {
          if (stacked) {
            api.retarget(pr.number);
            log(`#${pr.number}: now targets ${MAIN}`);
          }
          enable(stacked ? api.view(pr.number) : pr);
        } catch (e) {
          failures.push(`#${pr.number}: ${String(e.stderr || e.message).trim()}`); // carry on with the others
        }
      }
      if (failures.length) throw new Error(failures.join('\n'));
    },
  };
}

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const github = {
  view: (n) => JSON.parse(gh('pr', 'view', String(n), '--json', FIELDS)),
  listOpen: () => JSON.parse(gh('pr', 'list', '--state', 'open', '--limit', '200', '--json', FIELDS)),
  autoMerge: (n) => gh('pr', 'merge', String(n), '--auto', '--squash'),
  retarget: (n) => gh('api', '--method', 'PATCH', `repos/{owner}/{repo}/pulls/${n}`, '-f', `base=${MAIN}`),
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { // run as a script, not imported (tests)
  const [event, number] = process.argv.slice(2);
  if (!['approved', 'landed'].includes(event) || !/^\d+$/.test(number ?? '')) {
    console.error('usage: node scripts/merge-bot.mjs approved|landed <pr>');
    process.exit(1);
  }
  try {
    createBot(github)[event](Number(number));
  } catch (e) {
    console.error(`✗ ${String(e.stderr || e.message).trim()}`);
    process.exit(1);
  }
}
