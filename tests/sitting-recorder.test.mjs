import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const load = (path) =>
  stripTypeScriptTypes(
    readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'),
    { mode: 'transform' },
  )
    .replace(/^import [^;]*;/gm, '')
    .replaceAll(/^export /gm, '');

const plain = (value) => JSON.parse(JSON.stringify(value));

/** The recorder on a clock of its own: `wait` lets that many seconds go by. */
function harness({ signedIn = true } = {}) {
  let now = 1_000_000;
  let look;
  let keys = 0;
  const sent = [];
  const listeners = {};
  const state = { subject: 'a', active: true, finished: false };
  class FakeDate extends Date {
    constructor(value) {
      super(value ?? now);
    }
    static now = () => now;
    getTimezoneOffset = () => -180;
  }
  const { SittingRecorder } = runInNewContext(
    `${load('entrypoints/content/core/sitting-recorder.ts')}\n({ SittingRecorder });`,
    {
      Date: FakeDate,
      console,
      crypto: { randomUUID: () => `key-${++keys}` },
      setInterval: (callback) => ((look = callback), 1),
      clearInterval: () => (look = undefined),
      window: {
        addEventListener: (type, listener) => (listeners[type] = listener),
        removeEventListener: (type) => delete listeners[type],
      },
      account: { signedIn },
      sendToBackground: async (_, { sitting }) => sent.push(plain(sitting)),
      SITTING_TICK_MS: 5_000,
      MAX_SITTING_TICK_MS: 90_000,
      SITTING_SAVE_MS: 300_000,
      SITTING_GAP_MS: 1_800_000,
      MIN_SITTING_SECONDS: 30,
    },
  );
  const recorder = new SittingRecorder(() => ({ ...state }));
  const wait = (seconds) => {
    for (let passed = 0; passed < seconds; passed += 5) {
      now += 5_000;
      look?.();
    }
  };
  const sleep = (seconds) => {
    now += seconds * 1_000;
    look?.();
  };
  recorder.start();
  look();
  return { recorder, state, sent, wait, sleep, listeners };
}

test('only active time counts', () => {
  const { recorder, state, sent, wait } = harness();
  wait(60);
  state.active = false;
  wait(600);
  state.active = true;
  wait(60);
  state.finished = true;
  recorder.stop();
  const last = sent.at(-1);
  assert.equal(last.key, 'key-1');
  assert.equal(last.seconds, 120);
  assert.equal(last.finished, true);
  assert.equal(last.utcOffset, 180);
  assert.equal(last.startedAt, 1_000_000);
});

test('a sitting going on is saved now and then, under one key', () => {
  const { sent, wait, listeners } = harness();
  wait(700);
  listeners.pagehide();
  assert.deepEqual(
    sent.map(({ key, seconds }) => [key, seconds]),
    [
      ['key-1', 300],
      ['key-1', 600],
      ['key-1', 700],
    ],
  );
});

test('another subject or a long pause begins another sitting', () => {
  const { recorder, state, sent, wait } = harness();
  wait(60);
  state.subject = 'b';
  wait(60);
  state.active = false;
  wait(1_900);
  state.active = true;
  wait(60);
  recorder.stop();
  assert.deepEqual(
    sent.map(({ key, subject }) => [key, subject]),
    [
      ['key-1', 'a'],
      ['key-2', 'b'],
      ['key-3', 'b'],
    ],
  );
});

test('a device asleep adds nothing', () => {
  const { recorder, sent, wait, sleep } = harness();
  wait(60);
  sleep(1_000);
  wait(60);
  recorder.stop();
  assert.equal(sent.at(-1).seconds, 120);
});

test('mistaken opens and guests leave nothing', () => {
  const brief = harness();
  brief.wait(20);
  brief.recorder.stop();
  assert.deepEqual(brief.sent, []);

  const guest = harness({ signedIn: false });
  guest.wait(600);
  guest.recorder.stop();
  assert.deepEqual(guest.sent, []);
});

test('skips and companions add up', () => {
  const { recorder, state, sent, wait } = harness();
  state.companions = ['x'];
  recorder.skipped(85.4);
  wait(60);
  state.companions = ['y'];
  recorder.skipped(-5);
  recorder.skipped(10);
  recorder.stop();
  assert.equal(sent[0].skipped, 95);
  assert.deepEqual(sent[0].companions, ['x', 'y']);
});

/** The outbox over a storage of its own, and a backend that can fail. */
function outbox(backend = {}) {
  const storage = new Map();
  const recorded = [];
  class ConvexError extends Error {
    constructor(data) {
      super('refused');
      this.data = data;
    }
  }
  const { HistoryOutbox } = runInNewContext(
    `${load('utils/history-outbox.ts')}\n({ HistoryOutbox });`,
    {
      console: { error() {} },
      ConvexError,
      STORAGE_KEYS: { historyOutbox: 'outbox' },
      StoredValue: class {
        get = async () => storage.get('outbox') && plain(storage.get('outbox'));
        set = async (value) => void storage.set('outbox', plain(value));
        remove = async () => void storage.delete('outbox');
      },
    },
  );
  const api = {
    record: async (sittings) => {
      recorded.push(plain(sittings));
    },
    ...backend,
  };
  return {
    outbox: new HistoryOutbox((sittings) => api.record(sittings)),
    api,
    recorded,
    ConvexError,
    waiting: () => storage.get('outbox')?.sittings.map(({ key }) => key) ?? [],
  };
}

test('sittings wait until the backend has them', async () => {
  const offline = async () => {
    throw new TypeError('Failed to fetch');
  };
  const { outbox: box, api, recorded, waiting } = outbox({ record: offline });
  await box.add('me', { key: 'a', seconds: 60 });
  await box.add('me', { key: 'a', seconds: 120 });
  await box.add('me', { key: 'b', seconds: 60 });
  await assert.rejects(box.send('me'));
  assert.deepEqual(waiting(), ['a', 'b']);

  api.record = async (sittings) => void recorded.push(plain(sittings));
  await box.send('me');
  assert.deepEqual(recorded, [
    [
      { key: 'a', seconds: 120 },
      { key: 'b', seconds: 60 },
    ],
  ]);
  assert.deepEqual(waiting(), []);
});

test('a sitting that grew while it was sent is sent again', async () => {
  const { outbox: box, api, waiting } = outbox();
  await box.add('me', { key: 'a', seconds: 60 });
  api.record = () => box.add('me', { key: 'a', seconds: 90 });
  await box.send('me');
  assert.deepEqual(waiting(), ['a']);
});

test("another account's and refused sittings go", async () => {
  const other = outbox();
  await other.outbox.add('me', { key: 'a', seconds: 60 });
  await other.outbox.send('someone');
  assert.deepEqual(other.recorded, []);
  await other.outbox.add('someone', { key: 'b', seconds: 60 });
  assert.deepEqual(other.waiting(), ['b']);

  const refused = outbox();
  refused.api.record = async () => {
    throw new refused.ConvexError({ code: 'INVALID_ARGUMENT' });
  };
  await refused.outbox.add('me', { key: 'a', seconds: 60 });
  await refused.outbox.send('me');
  assert.deepEqual(refused.waiting(), []);
});

test('a long backlog goes in batches', async () => {
  const { outbox: box, recorded, waiting } = outbox();
  for (let index = 0; index < 320; index++) {
    await box.add('me', { key: `${index}`, seconds: 60 });
  }
  assert.equal(waiting().length, 300);
  assert.equal(waiting()[0], '20');
  await box.send('me');
  assert.deepEqual(
    recorded.map((batch) => batch.length),
    Array(6).fill(50),
  );
  assert.deepEqual(waiting(), []);
});
