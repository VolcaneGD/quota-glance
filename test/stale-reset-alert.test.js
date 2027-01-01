const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { extractResetEvent } = require('../src/reset-event');
const { normalizeFeed, selectDisplayEvent, ResetFeedReader } = require('../src/reset-feed');
const { ResetNotifier } = require('../src/reset-notifier');

const now = '2027-01-01T04:07:47.263Z';
const recoveredAt = '2027-01-01T01:09:19.810Z';
const old = {
  eventId: 'x-2138509638547222619', canonicalId: 'x-2138509638547222619',
  sourceUrl: 'https://x.com/i/status/2138509638547222619',
  source: { type: 'x', tier: 3, author: 'thsottiaux' },
  publishedAt: '2026-12-31T23:58:57.000Z', detectedAt: '2027-01-01T04:04:17.590Z',
  type: 'unknown', status: 'scheduled', certainty: 'secondary', scope: 'unknown',
  quotaWindows: [], effectiveAt: null, effectiveAtWindow: null, effectiveAtPrecision: 'date_only',
  timeDescription: 'tomorrow', revision: '696a8f9be2c0',
  evidence: { explicitReset: false, explicitTime: true, explicitScope: false }
};
const feed = (...events) => ({ schemaVersion: 3, events });
const confirmedOld = { ...old, type: 'scheduled_usage_reset', evidence: { ...old.evidence, explicitReset: true } };
const permissive = { confirmedOnly: false, secondarySources: true, fiveHour: false, weekly: true };

test('actual Jan 1 false notification: original X time is not RSS indexing time and unknown reset cannot alert', async () => {
  const [normalized] = normalizeFeed(feed(old)).events;
  assert.equal(normalized.publishedAt, '2026-12-31T05:36:44.074Z');
  const event = extractResetEvent({ id: '2138509638547222619', author: 'thsottiaux',
    text: 'Codex: Tomorrow = Reset', created_at: old.publishedAt }, now);
  assert.equal(event.publishedAt, normalized.publishedAt);
  assert.equal(event.evidence.explicitReset, true);
  assert.equal(event.type, 'scheduled_usage_reset');
  assert.equal(event.certainty, 'secondary');
  assert.equal(selectDisplayEvent(feed(event), now, [], { weekly: recoveredAt }), null);
  const fresh = extractResetEvent({ id: '123', author: 'thsottiaux', verifiedOriginal: true,
    text: 'Tomorrow = Reset', created_at: '2027-01-01T04:00:00Z' }, now);
  assert.equal(fresh.type, 'scheduled_usage_reset');
  assert.equal(fresh.certainty, 'official');
  assert.equal(selectDisplayEvent(feed(old), now), null);
  const sent = [];
  const notifier = new ResetNotifier({ now: () => Date.parse(now), getSettings: () => permissive, send: copy => { sent.push(copy); return true; } });
  await notifier.update([normalized], { weekly: { remainingPercent: 84 } });
  assert.equal(sent.length, 0);
});

test('delayed real but vague announcement is superseded by confirmed recovery independently of remaining percentage and restart', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quota-stale-alert-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const statePath = path.join(dir, 'notifier.json'), cachePath = path.join(dir, 'feed.json');
  // Migration of the previously installed app's successful local confirmation.
  await fs.writeFile(statePath, JSON.stringify({ events: {}, sent: { 'local:weekly:actual': recoveredAt } }));
  const sent = [];
  const options = { statePath, now: () => Date.parse(now), getSettings: () => permissive, send: copy => { sent.push(copy); return true; } };
  let notifier = new ResetNotifier(options);
  assert.equal(notifier.getRecoveries().weekly, recoveredAt);
  const [normalized] = normalizeFeed(feed(confirmedOld)).events;
  await notifier.update([normalized], { weekly: { remainingPercent: 84 } });
  notifier = new ResetNotifier(options);
  await notifier.update([normalized], { weekly: { remainingPercent: 73 } });
  assert.equal(sent.length, 0);
  const readerOpts = { cachePath, now: () => now, fetchImpl: async () => ({ ok: true, json: async () => feed(confirmedOld) }) };
  let reader = new ResetFeedReader(readerOpts);
  reader.confirm([{ window: 'weekly', observedAt: notifier.getRecoveries().weekly }]);
  await reader.refresh(); await reader.cacheWrite;
  assert.equal(reader.getState().event, null);
  reader = new ResetFeedReader(readerOpts); await reader.loadCache(); await reader.refresh(); await reader.cacheWrite;
  assert.equal(reader.getState().event, null);
});

test('valid new notice and explicit future deadline still alert; independent five-hour recovery is not weekly recovery', async () => {
  const newEvent = extractResetEvent({ id: '456', author: 'thsottiaux', verifiedOriginal: true,
    created_at: '2027-01-01T03:00:00Z', text: 'We will reset weekly Codex usage limits for all users at 6pm UTC.' }, now);
  const futureOld = extractResetEvent({ id: '789', author: 'thsottiaux', verifiedOriginal: true,
    created_at: '2026-12-31T05:36:44Z', text: 'We will reset weekly Codex usage limits for all users on 2027-01-02 at 1pm UTC.' }, now);
  assert.equal(selectDisplayEvent(feed(newEvent), now, [], { weekly: recoveredAt }).eventId, newEvent.eventId);
  assert.equal(selectDisplayEvent(feed(futureOld), now, [], { weekly: recoveredAt }).eventId, futureOld.eventId);
  assert.ok(selectDisplayEvent(feed(confirmedOld), now, [], { fiveHour: recoveredAt }));
  const sent = [];
  const notifier = new ResetNotifier({ now: () => Date.parse(now), getSettings: () => permissive, send: copy => { sent.push(copy); return true; } });
  notifier.confirm([{ window: 'weekly', observedAt: recoveredAt, eventId: 'actual' }]);
  await notifier.update([newEvent, futureOld], { weekly: { remainingPercent: 84 } });
  assert.equal(sent.filter(copy => copy.scheduledEffect).length, 2);
});
