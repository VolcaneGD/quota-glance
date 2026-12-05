const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { QuotaRecoveryDelivery } = require('../src/quota-recovery-delivery');
const { ResetNotifier } = require('../src/reset-notifier');
const { accountSnapshot } = require('../src/codex-account-source');
const { UsageReader } = require('../src/usage-reader');
const { mergeUsageSnapshots, parseRateLimitLine } = require('../src/usage-reader');

const START = Date.parse('2026-12-04T03:00:00Z');
const MINUTE = 60_000;
const iso = time => new Date(time).toISOString();

function record(at, { fiveHour, weekly, deadline, weeklyMinutes = 10080 }) {
  const limit = (used, minutes) => used === undefined ? null : {
    used_percent: used, window_minutes: minutes, resets_at: deadline / 1000,
  };
  return parseRateLimitLine(JSON.stringify({
    type: 'event_msg',
    timestamp: iso(at),
    payload: { rate_limits: { limit_id: 'codex', primary: limit(fiveHour, 300), secondary: limit(weekly, weeklyMinutes) } },
  }), 'private-session.jsonl');
}

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quota-recovery-delivery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = START;
  const statePath = path.join(dir, 'state.json');
  return {
    create: send => new QuotaRecoveryDelivery({ statePath, send, now: () => now }),
    at: time => { now = time; },
    saved: () => JSON.parse(fs.readFileSync(statePath, 'utf8')),
  };
}

test('GUI disable aborts delivery, clears its queue and survives a legacy launcher restart', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quota-toggle-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'state.json');
  let now = START;
  let attempts = 0;
  let signal;
  const createSender = repo => repo && (async (_event, options) => {
    attempts++;
    signal = options.signal;
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    return true;
  });
  const repo = 'example/private';
  fs.writeFileSync(statePath, JSON.stringify({ version: 1, destination: repo, pending: [], observations: {} }));
  const create = destination => new QuotaRecoveryDelivery({ statePath, destination, createSender, now: () => now });
  const d = create();
  assert.deepEqual(d.state.settings, { enabled: true, repository: repo });
  d.observe(mergeUsageSnapshots([record(now, { fiveHour: 50, weekly: 40 })]));
  now++;
  d.observe(mergeUsageSnapshots([record(now, { fiveHour: 0, weekly: 0 })]));
  const sending = d.flush();
  await Promise.resolve();
  d.configure({ enabled: false, repository: repo }, createSender);
  assert.ok(signal.aborted);
  await sending;
  assert.equal(attempts, 1);
  assert.deepEqual(d.state.pending, []);
  const reopened = create(repo);
  assert.deepEqual(reopened.state.settings, { enabled: false, repository: repo });
  reopened.configure({ enabled: true, repository: repo }, createSender);
  assert.equal(create().enabled, true);
});

test('regular five-hour and weekly recoveries use their own field timestamps', async t => {
  const h = setup(t);
  const received = [];
  const delivery = h.create(event => { received.push(event); return true; });
  const deadline = START + MINUTE;
  const spent = record(START, { fiveHour: 70, weekly: 40, deadline });
  assert.deepEqual(delivery.observe(mergeUsageSnapshots([spent])), []);

  const fiveFull = record(deadline + 1000, { fiveHour: 0, deadline: deadline + 300 * MINUTE });
  const weeklyFull = record(deadline + 2000, { weekly: 0, deadline: deadline + 10080 * MINUTE });
  h.at(deadline + 2000);
  delivery.observe(mergeUsageSnapshots([spent, fiveFull, weeklyFull]));
  await delivery.flush();
  assert.deepEqual(received.map(({ window, observedAt }) => [window, observedAt]),
    [['fiveHour', fiveFull.observedAt], ['weekly', weeklyFull.observedAt]]);
  assert.notEqual(received[0].eventId, received[1].eventId);
  for (const event of received) assert.deepEqual(Object.keys(event).sort(), ['eventId', 'observedAt', 'window']);
  assert.deepEqual(h.saved().pending, []);
});

test('a fresh unannounced recovery generates an event even with an unchanged reset schedule', async t => {
  const h = setup(t);
  const delivery = h.create();
  const deadline = START + 120 * MINUTE;
  const spent = record(START, { weekly: 0.01, deadline });
  assert.deepEqual(delivery.observe(mergeUsageSnapshots([spent])), []);
  h.at(START + MINUTE);
  const current = record(START + MINUTE, { weekly: 0, deadline });
  const [event] = delivery.observe(mergeUsageSnapshots([current]));
  assert.equal(event.window, 'weekly');
  assert.equal(event.observedAt, current.observedAt);
  assert.equal(delivery.enabled, false);
  await delivery.flush();
  assert.deepEqual(h.saved().pending, []);
  assert.deepEqual(delivery.observe(mergeUsageSnapshots([current])), []);
});

test('deadline and announcement yield Windows notifications; neither they nor a failed read emit a recovery', async t => {
  const h = setup(t);
  const outbound = [];
  const windows = [];
  const delivery = h.create(event => { outbound.push(event); return false; });
  let now = START;
  const notifier = new ResetNotifier({ now: () => now, send: copy => { windows.push(copy); return true; }, getLanguage: () => 'en' });
  const deadline = START + MINUTE;
  const current = mergeUsageSnapshots([record(START, { fiveHour: 100, deadline })]);
  const announcement = { eventId: 'notice', status: 'completed', publishedAt: iso(START), certainty: 'confirmed' };
  await notifier.update([announcement], current);
  assert.deepEqual(delivery.observe(current), []);
  now = deadline + 1;
  h.at(now);
  await notifier.update([], current);
  assert.deepEqual(delivery.observe({ ...current, checkedAt: iso(deadline + 1) }), []);
  assert.deepEqual(delivery.observe({ unavailableReason: 'account read failed' }), []);
  const stillDepleted = mergeUsageSnapshots([record(deadline + 1, { fiveHour: 100, deadline })]);
  assert.deepEqual(delivery.observe(stillDepleted), []);
  await delivery.flush();
  assert.deepEqual(outbound, []);
  assert.ok(windows.some(copy => copy.title.includes('announced as completed')));
  assert.ok(windows.some(copy => copy.title.includes('5-hour quota reset time')));

  now += 1000;
  h.at(now);
  const recovered = mergeUsageSnapshots([record(now, { fiveHour: 0, deadline })]);
  delivery.observe(recovered);
  await delivery.flush();
  await notifier.update([], recovered);
  assert.equal(outbound.length, 1);
  assert.equal(h.saved().pending.length, 1, 'a rejected delivery is retained');
  assert.equal(windows.length, 2, 'recovery does not duplicate the accepted deadline toast');
});

test('initial full, stale per-window values, pre-start records and invalid percentages cannot confirm recovery', t => {
  const h = setup(t);
  const delivery = h.create();
  assert.deepEqual(delivery.observe(mergeUsageSnapshots([record(START, { fiveHour: 0, weekly: 55 })])), []);

  h.at(START + 7 * MINUTE);
  const oldWeekly = record(START + MINUTE, { weekly: 0 });
  const freshFiveHour = record(START + 7 * MINUTE, { fiveHour: 48 });
  assert.deepEqual(delivery.observe(mergeUsageSnapshots([oldWeekly, freshFiveHour])), []);
  for (const value of [-5, null, '', 101]) {
    assert.deepEqual(delivery.observe(mergeUsageSnapshots([record(START + 7 * MINUTE, { weekly: value })])), []);
  }
  assert.deepEqual(delivery.observe(mergeUsageSnapshots([
    record(START + 7 * MINUTE, { weekly: 0, weeklyMinutes: 43200 }),
  ])), []);

  const restarted = h.create();
  assert.deepEqual(restarted.observe(mergeUsageSnapshots([record(START + 6 * MINUTE, { weekly: 0 })])), []);
  assert.deepEqual(restarted.observe(mergeUsageSnapshots([record(START + 8 * MINUTE, { weekly: 0 })])), []);
  const [event] = restarted.observe(mergeUsageSnapshots([record(START + 7 * MINUTE, { weekly: 0 })]));
  assert.equal(event.window, 'weekly');
});

test('pending delivery survives failure and restart, and concurrent flushes share one attempt', async t => {
  const h = setup(t);
  let attempts = 0;
  let failedId;
  const delivery = h.create(async event => {
    attempts++;
    failedId = event.eventId;
    throw new Error('temporary transport failure');
  });
  delivery.observe(mergeUsageSnapshots([record(START, { fiveHour: 80 })]));
  h.at(START + MINUTE);
  const full = mergeUsageSnapshots([record(START + MINUTE, { fiveHour: 0 })]);
  delivery.observe(full);
  assert.equal(h.saved().pending.length, 1);
  await Promise.all([delivery.flush(), delivery.flush()]);
  assert.equal(attempts, 1);

  h.at(START + 2 * MINUTE);
  const restarted = h.create((event, { signal }) => {
    attempts++;
    assert.equal(event.eventId, failedId);
    assert.equal(signal.aborted, false);
    return true;
  });
  assert.deepEqual(restarted.observe(full), []);
  await restarted.flush();
  assert.equal(attempts, 2);
  await h.create(() => { attempts++; }).flush();
  assert.equal(attempts, 2);
  assert.deepEqual(h.saved().pending, []);
});

test('disabling delivery cancels pending retries before another observation arrives', async t => {
  const h = setup(t);
  const delivery = h.create(() => false);
  delivery.observe(mergeUsageSnapshots([record(START, { weekly: 40 })]));
  h.at(START + MINUTE);
  delivery.observe(mergeUsageSnapshots([record(START + MINUTE, { weekly: 0 })]));
  await delivery.flush();
  assert.equal(h.saved().pending.length, 1);
  h.create();
  let attempts = 0;
  await h.create(() => { attempts++; return true; }).flush();
  assert.equal(attempts, 0);
  assert.deepEqual(h.saved().pending, []);
});

test('account refresh publishes both unscheduled recoveries once despite failure and cache replay', async t => {
  const h = setup(t);
  const received = [];
  const delivery = h.create(event => { received.push(event); return true; });
  const snapshot = (at, usedPercent) => accountSnapshot({ rateLimits: {
    primary: { windowDurationMins: 300, usedPercent },
    secondary: { windowDurationMins: 10080, usedPercent },
  } }, iso(at));
  let read = async () => snapshot(START, 60);
  const reader = new UsageReader({ roots: [], accountSource: { read: () => read(), stop() {} } });
  reader.running = true;
  t.after(() => reader.stop());
  reader.on('change', value => delivery.observe(value));
  await reader.refreshAccount(true);
  h.at(START + MINUTE);
  read = async () => { throw new Error('offline'); };
  await reader.refreshAccount(true);
  read = async () => snapshot(START - MINUTE, 0);
  await reader.refreshAccount(true);
  assert.deepEqual(h.saved().pending, []);
  read = async () => snapshot(START + MINUTE, 0);
  await reader.refreshAccount(true);
  await reader.refreshAccount(true);
  await delivery.flush();
  assert.deepEqual(received.map(event => event.window), ['fiveHour', 'weekly']);
  assert.ok(received.every(event => event.observedAt === iso(START + MINUTE)));
});

test('retry reuses the ID after the destination accepts an event but its acknowledgement is lost', async t => {
  const h = setup(t);
  const acceptedIds = new Set();
  const attemptedIds = [];
  let effects = 0;
  const accept = event => {
    attemptedIds.push(event.eventId);
    if (!acceptedIds.has(event.eventId)) effects++;
    acceptedIds.add(event.eventId);
    return true;
  };
  const delivery = h.create(accept);
  delivery.observe(mergeUsageSnapshots([record(START, { weekly: 50 })]));
  h.at(START + MINUTE);
  const [event] = delivery.observe(mergeUsageSnapshots([record(START + MINUTE, { weekly: 0 })]));
  delivery.persist = () => { throw new Error('acknowledgement could not be saved'); };
  await assert.rejects(delivery.flush(), /acknowledgement could not be saved/);
  await h.create(accept).flush();
  assert.deepEqual(attemptedIds, [event.eventId, event.eventId]);
  assert.equal(effects, 1);
  assert.deepEqual(h.saved().pending, []);
});
