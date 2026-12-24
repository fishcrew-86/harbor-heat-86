import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBot, landsAfter } from './merge-bot.mjs';

const pr = (number, over = {}) => ({
  number, state: 'OPEN', isDraft: false, isCrossRepository: false, baseRefName: 'main', headRefName: `b${number}`,
  reviewDecision: 'APPROVED', autoMergeRequest: null, body: '', ...over,
});

function run(event, n, prs, over = {}) {
  const calls = [];
  const find = (k) => prs.find((p) => p.number === k) ?? assert.fail(`no PR #${k}`);
  const api = {
    view: find,
    listOpen: () => prs.filter((p) => p.state === 'OPEN'),
    autoMerge: (k) => calls.push(`auto ${k}`),
    retarget: (k) => { calls.push(`retarget ${k}`); find(k).baseRefName = 'main'; },
    ...over,
  };
  let error = null;
  try { createBot(api, () => {})[event](n); } catch (e) { error = e; }
  return { calls, error };
}
const calls = (...args) => {
  const r = run(...args);
  assert.equal(r.error, null);
  return r.calls;
};

test('reads "Lands after" lines', () => {
  const waits = (body) => landsAfter(body).waits;
  assert.deepEqual(waits('Lands after #12.'), [12]);
  assert.deepEqual(waits('**Lands after** #12, #13 and #14 (closes #99)'), [12, 13, 14]);
  assert.deepEqual(waits('lands after [PR #5](https://github.com/o/r/pull/7)'), [7]);
  assert.deepEqual(waits('Lands after https://github.com/o/r/pull/8'), [8]);
  assert.deepEqual(landsAfter('<!-- Lands after #1 --> Closes #2'), { waits: [], unclear: false });
  assert.deepEqual(landsAfter(null), { waits: [], unclear: false });
  assert.equal(landsAfter('Lands after the shop PR').unclear, true);
});

test('approved PR into main gets auto-merge', () => {
  assert.deepEqual(calls('approved', 1, [pr(1)]), ['auto 1']);
});

test('leaves PRs alone that it must not touch', () => {
  for (const over of [
    { isDraft: true }, { isCrossRepository: true }, { state: 'MERGED' }, { baseRefName: 'other-pr' },
    { reviewDecision: 'CHANGES_REQUESTED' }, { reviewDecision: 'REVIEW_REQUIRED' }, { reviewDecision: '' },
    { autoMergeRequest: {} }, { body: 'Lands after the shop PR' },
  ]) assert.deepEqual(calls('approved', 1, [pr(1, over)]), [], JSON.stringify(over));
});

test('waits until every PR it lands after is on main', () => {
  const waiting = pr(1, { body: 'Lands after #2 and #3' });
  const merged = (n) => pr(n, { state: 'MERGED' });
  assert.deepEqual(calls('approved', 1, [waiting, merged(2), pr(3)]), []);
  assert.deepEqual(calls('approved', 1, [waiting, merged(2), pr(3, { state: 'CLOSED' })]), []);
  assert.deepEqual(calls('approved', 1, [waiting, merged(2)]), []); // #3 can't be looked up
  assert.deepEqual(calls('approved', 1, [waiting, merged(2), merged(3)]), ['auto 1']);
  assert.deepEqual(calls('landed', 3, [waiting, merged(2), merged(3)]), ['auto 1']);
});

test('landing moves only the next PR in a stack', () => {
  const prs = [pr(1, { state: 'MERGED' }), pr(2, { baseRefName: 'b1', reviewDecision: 'REVIEW_REQUIRED' }), pr(3, { baseRefName: 'b2' })];
  assert.deepEqual(calls('landed', 1, prs), ['retarget 2']);
});

test('a stacked PR that is still approved also gets auto-merge', () => {
  assert.deepEqual(calls('landed', 1, [pr(1, { state: 'MERGED' }), pr(2, { baseRefName: 'b1' })]), ['retarget 2', 'auto 2']);
});

test('landing leaves unrelated PRs, drafts and forks alone', () => {
  const landed = pr(1, { state: 'MERGED' });
  assert.deepEqual(calls('landed', 1, [landed, pr(2), pr(3, { baseRefName: 'b1', isDraft: true }), pr(4, { baseRefName: 'b1', isCrossRepository: true })]), []);
  assert.deepEqual(calls('landed', 1, [{ ...landed, isCrossRepository: true }, pr(2, { baseRefName: 'b1' })]), []);
  assert.deepEqual(calls('landed', 1, [{ ...landed, state: 'CLOSED' }, pr(2, { baseRefName: 'b1' })]), []);
});

test('one failure does not stop the others, and is reported', () => {
  const prs = [pr(1, { state: 'MERGED' }), pr(2, { body: 'Lands after #1' }), pr(3, { body: 'Lands after #1' })];
  const done = [];
  const { error } = run('landed', 1, prs, { autoMerge: (n) => { if (n === 2) throw new Error('boom'); done.push(n); } });
  assert.deepEqual(done, [3]);
  assert.match(error.message, /#2: boom/);
});
