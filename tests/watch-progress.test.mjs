import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = stripTypeScriptTypes(
  readFileSync(
    new URL(
      '../entrypoints/content/features/player/progress/rules.ts',
      import.meta.url,
    ),
    'utf8',
  ),
)
  .replace(/^import [^;]*;/gm, '')
  .replaceAll(/^export /gm, '');
const { isWatched, planMark, playedBetween } = runInNewContext(
  `${source}\n({ isWatched, planMark, playedBetween });`,
  { WATCHED_SHARE: 0.88, PLAYED_SHARE: 0.1, MAX_TIME_STEP: 5 },
);

const entry = (changes) => ({
  status: 'watching',
  episodes: 3,
  score: 8,
  rewatches: 1,
  note: 'note',
  start_date: 100,
  end_date: null,
  ...changes,
});
const plan = (...args) => JSON.parse(JSON.stringify(planMark(...args)));

test('only playback counts as played, not seeks', () => {
  assert.equal(playedBetween(10, 12), 2);
  assert.equal(playedBetween(10, 1300), 0);
  assert.equal(playedBetween(10, 5), 0);
});

test('an episode is watched near its end, once enough of it played', () => {
  const duration = 1400;
  assert.equal(isWatched({ time: 1300, duration, played: 1300 }), true);
  assert.equal(isWatched({ time: 1300, duration, played: 5 }), false);
  assert.equal(isWatched({ time: 700, duration, played: 700 }), false);
  assert.equal(isWatched({ time: 1300, duration: 0, played: 1300 }), false);
});

test('the next episode is saved and keeps the rest of the entry', () => {
  assert.deepEqual(plan(entry(), { episodes_total: 12 }, 4), {
    action: 'save',
    args: entry({ episodes: 4 }),
  });
});

test('watched episodes and numbers past the anime change nothing', () => {
  const skip = { action: 'skip' };
  assert.deepEqual(plan(entry(), { episodes_total: 12 }, 3), skip);
  assert.deepEqual(
    plan(entry({ episodes: 12 }), { episodes_total: 12 }, 13),
    skip,
  );
  assert.deepEqual(plan(entry(), { episodes_released: 11 }, 38), skip);
  assert.deepEqual(plan(null, { episodes_released: 11 }, 38), skip);
  assert.deepEqual(plan(entry(), {}, 3.5), skip);
});

test('the next episode is saved before hikka.io counts it released', () => {
  assert.equal(plan(entry(), { episodes_released: 3 }, 4).action, 'save');
});

test('skipped episodes and new anime are asked about', () => {
  assert.equal(plan(entry(), { episodes_total: 12 }, 8).action, 'ask');
  const added = plan(null, { episodes_total: 12 }, 1);
  assert.equal(added.action, 'ask');
  assert.equal(added.args.status, 'watching');
  assert.equal(added.args.episodes, 1);
});

test('the status follows what was watched', () => {
  const status = (from, total, episode) =>
    plan(entry({ status: from }), { episodes_total: total }, episode).args
      .status;
  assert.equal(status('watching', 4, 4), 'completed');
  assert.equal(status('planned', 12, 4), 'watching');
  assert.equal(status('on_hold', 12, 4), 'watching');
  assert.equal(status('completed', null, 4), 'completed');
});
