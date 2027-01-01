const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { QuotaRecoveryDelivery } = require('../src/quota-recovery-delivery');
const { ResetNotifier } = require('../src/reset-notifier');
const { recoverySample } = require('../src/codex-account-source');
const { mergeUsageSnapshots, parseRateLimitLine } = require('../src/usage-reader');

const START = Date.parse('2026-12-04T03:00:00Z');
const MINUTE = 60_000;
const iso = time => new Date(time).toISOString();

function rpc(at, fiveHour, weekly, identity = 'one') {
  return recoverySample({ rateLimitsByLimitId: { codex: {
    primary: { usedPercent: fiveHour, windowDurationMins: 300 },
    secondary: { usedPercent: weekly, windowDurationMins: 10080 },
  } } }, identity, at);
}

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
  d.observe(rpc(now, 50, 40));
  now++;
  d.observe(rpc(now, 0, 0));
  d.observe(rpc(now += MINUTE, 0, 0));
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

test('independent confirmations use fresh RPC times, merge simultaneous events and deliver only public fields', async t => {
  const h = setup(t);
  const received = [];
  const d = h.create(event => { received.push(event); return true; });
  function check(seconds, five, weekly) {
    const at = START + seconds * 1000;
    h.at(at);
    return d.observe(rpc(at, five, weekly)).map(event => event.window);
  }
  assert.deepEqual(check(0, 73, 74), []);
  assert.deepEqual(check(15, 0, 0), []);
  assert.deepEqual(check(30, 0, 74), []);
  assert.deepEqual(check(45, 0, 0), ['fiveHour']);
  assert.deepEqual(check(75, 0, 0), ['weekly']);
  assert.deepEqual(check(105, 0, 0), []);
  await d.flush();
  assert.deepEqual(received.map(e => e.observedAt), [45, 75].map(s => iso(START + s * 1000)));
  assert.notEqual(received[0].eventId, received[1].eventId);
  for (const event of received) assert.deepEqual(Object.keys(event).sort(), ['eventId', 'observedAt', 'window']);
  assert.deepEqual(h.saved().pending, []);
});

test('transient full followed by 26 percent, repeated every minute, never reaches any notification', async t => {
  const h = setup(t);
  const sent = [];
  const d = h.create(e => sent.push(e));
  const notifier = new ResetNotifier({ send: e => sent.push(e) });
  for (let n = 0; n < 9; n++) {
    const at = START + n * 30000;
    h.at(at);
    const values = n % 2 ? [0, 0] : [73, 74];
    assert.deepEqual(d.observe(rpc(at, ...values)), []);
    await notifier.update([], mergeUsageSnapshots([record(at, { fiveHour: values[0], weekly: values[1] })]));
    await d.flush();
  }
  assert.deepEqual(sent, []);
  assert.deepEqual(h.saved().pending, []);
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
  const announcement = { eventId: 'notice', status: 'completed', type: 'global_usage_reset', evidence: { explicitReset: true }, publishedAt: iso(START), certainty: 'confirmed' };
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
  delivery.observe(rpc(now, 100));
  delivery.observe(rpc(now, 0)); // reused timestamp
  h.at(now += MINUTE);
  delivery.observe(rpc(now, 0));
  h.at(now += MINUTE);
  notifier.confirm(delivery.observe(rpc(now, 0)));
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
  assert.deepEqual(restarted.observe(mergeUsageSnapshots([record(START + 7 * MINUTE, { weekly: 0 })])), []);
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
  delivery.observe(rpc(START, 80));
  h.at(START + 1000);
  delivery.observe(rpc(START + 1000, 0));
  h.at(START + MINUTE);
  const full = rpc(START + MINUTE, 0);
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
  delivery.observe(rpc(START, null, 40));
  h.at(START + 1000);
  delivery.observe(rpc(START + 1000, null, 0));
  h.at(START + MINUTE);
  delivery.observe(rpc(START + MINUTE, null, 0));
  await delivery.flush();
  assert.equal(h.saved().pending.length, 1);
  h.create();
  let attempts = 0;
  await h.create(() => { attempts++; return true; }).flush();
  assert.equal(attempts, 0);
  assert.deepEqual(h.saved().pending, []);
});

test('failure, log fallback, missing fields, stale samples and restart interrupt confirmation', t => {
  const h = setup(t);
  let d = h.create();
  let at = START;
  const advance = () => { at += MINUTE; h.at(at); return at; };
  d.observe(rpc(at, 70, 74));
  for (const interrupt of [
    () => d.observe(null),
    () => d.observe(mergeUsageSnapshots([record(at, { weekly: 0, fiveHour: 0 })])),
    () => d.observe(rpc(advance(), null, undefined)),
    () => d.observe(rpc(at - 1000, 0, 0)),
    () => { d = h.create(); },
  ]) {
    assert.deepEqual(d.observe(rpc(advance(), 0, 0)), []);
    interrupt();
  }
  const first = rpc(advance(), 0, 0);
  assert.deepEqual(d.observe(first), []);
  advance();
  assert.deepEqual(d.observe(first), []);
  assert.deepEqual(d.observe(rpc(at, 0, 0)).map(e => e.window), ['fiveHour', 'weekly']);
  assert.deepEqual(h.create().observe(rpc(advance(), 0, 0)), []);
  assert.deepEqual(h.saved().pending, []);
});

test('account switch, initial full, rounded values and other buckets cannot confirm', t => {
  const h = setup(t);
  const d = h.create();
  let at = START;
  for (const [value, account] of [[74,'a'],[0,'a'],[0,'b'],[0,'b'],[0.01,'b'],[0,'b'],[0.01,'b'],[0,'b']]) {
    h.at(at);
    assert.deepEqual(d.observe(rpc(at, value, value, account)), []);
    at += MINUTE;
  }
  assert.equal(recoverySample({ rateLimits: {} }, 'b', at), null);
  assert.equal(recoverySample({ rateLimitsByLimitId: { premium: {} }, rateLimits: { limitId: 'codex' } }, 'b', at), null);
  for (const bad of [null, '', '0', -1, 101]) assert.equal(rpc(at, bad).fiveHour, null);
  h.at(at);
  assert.equal(d.observe(rpc(at, 0, 0, 'b')).length, 2);
});

test('moving reset times, rollback after confirmation and restart yield one event per window, then rearm', async t => {
  const h = setup(t);
  const sent = [];
  const send = e => { sent.push(e.window); return true; };
  let d = h.create(send);
  async function poll(seconds, usedPercent) {
    const at = START + seconds * 1000;
    h.at(at);
    const limit = windowDurationMins => ({ windowDurationMins, usedPercent, resetsAt: at / 1000 + windowDurationMins * 60 });
    d.observe(recoverySample({ rateLimits: { limitId: 'codex', primary: limit(300), secondary: limit(10080) } }, 'A', at));
    await d.flush();
  }
  await poll(0, 74);
  await poll(15, 0);
  await poll(45, 0);
  assert.deepEqual(sent, ['fiveHour', 'weekly']);
  d = h.create(send);
  await poll(60, 74);
  await poll(600, 0);
  await poll(645, 0);
  assert.deepEqual(sent, ['fiveHour', 'weekly']);
  await poll(2000, 1);
  await poll(2015, 0);
  await poll(2045, 0);
  assert.deepEqual(sent, ['fiveHour', 'weekly', 'fiveHour', 'weekly']);
});

test('a long gap restarts confirmation and legacy accountless baselines cannot trigger on upgrade', t => {
  const h = setup(t);
  const old = h.create();
  old.persist({ version: 1, pending: [], observations: { weekly: { at: START - 1, full: false } } });
  const d = h.create();
  const poll = (seconds, used) => {
    h.at(START + seconds * 1000);
    return d.observe(rpc(START + seconds * 1000, null, used, 'test@example.invalid'));
  };
  assert.deepEqual(poll(0, 0), []);
  assert.deepEqual(poll(30, 0), []);
  assert.deepEqual(poll(45, 74), []);
  assert.deepEqual(poll(60, 0), []);
  assert.deepEqual(poll(160, 0), []);
  assert.deepEqual(poll(189, 0), []);
  assert.equal(poll(190, 0).length, 1);
  assert.equal(JSON.stringify(h.saved()).includes('test@example.invalid'), false);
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
  delivery.observe(rpc(START, null, 40));
  h.at(START + 1000);
  delivery.observe(rpc(START + 1000, null, 0));
  h.at(START + MINUTE);
  const [event] = delivery.observe(rpc(START + MINUTE, null, 0));
  delivery.persist = () => { throw new Error('acknowledgement could not be saved'); };
  await assert.rejects(delivery.flush(), /acknowledgement could not be saved/);
  await h.create(accept).flush();
  assert.deepEqual(attemptedIds, [event.eventId, event.eventId]);
  assert.equal(effects, 1);
  assert.deepEqual(h.saved().pending, []);
});
