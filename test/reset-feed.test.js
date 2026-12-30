const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeFeed, selectDisplayEvent, reconcileAlertState, ResetFeedReader } = require('../src/reset-feed');
const { extractResetEvent } = require('../src/reset-event');
const { OpenTheRankSource, TRACKER_URL } = require('../src/opentherank-source');
const now = '2026-10-03T01:30:00Z';
const event = extractResetEvent({ id: '123', author: 'thsottiaux', verifiedOriginal: true, created_at: now, text: 'We will reset Codex usage limits for all users at 2pm UTC.' }, now);
test('schema v3 remains valid through normalization and cache reload', () => {
  const feed = normalizeFeed({ schemaVersion: 3, events: [event] });
  assert.equal(normalizeFeed(feed).events[0].eventId, event.eventId);
  assert.equal(selectDisplayEvent(feed, now).certainty, 'confirmed');
});
test('legacy ID-only feeds migrate as secondary information', () => {
  const feed = normalizeFeed({ schemaVersion: 2, events: [{ postId: '123', detectedAt: now }] });
  assert.equal(feed.events[0].certainty, 'secondary');
  assert.equal(feed.events[0].eventId, 'x-123');
});
test('scheduled cards survive an already full local quota, but expire after 48 hours', () => {
  const result = reconcileAlertState(event, { remainingPercent: 100 }, {}, now);
  assert.equal(result.visible, true);
  assert.equal(reconcileAlertState(event, { remainingPercent: 42 }, result.alertState, '2026-10-05T01:30:00Z').visible, false);
});
test('active cards close at 100 percent and dismissed events are not redisplayed', () => {
  const active = { ...event, status: 'active' };
  assert.equal(reconcileAlertState(active, { remainingPercent: 100 }, {}, now).visible, true);
  const result = reconcileAlertState(active, { remainingPercent: 100, recovered: true }, {}, now);
  assert.equal(result.visible, false);
  assert.equal(reconcileAlertState(active, { remainingPercent: 0 }, result.alertState, now).visible, false);
});
test('stale and future-published events are not displayed', () => {
  assert.equal(selectDisplayEvent({ schemaVersion: 3, events: [event] }, '2026-10-07T01:30:00Z'), null);
  assert.equal(selectDisplayEvent({ schemaVersion: 3, events: [event] }, '2026-10-02T01:30:00Z'), null);
});
test('a failing direct source does not prevent the public feed from loading', async () => {
  const reader = new ResetFeedReader({ now: () => now, directSource: { fetchEvents: async () => { throw new Error('offline'); } }, fetchImpl: async () => ({ ok: true, json: async () => ({ schemaVersion: 3, events: [event] }) }) });
  await reader.refresh();
  assert.equal(reader.getState().event.eventId, event.eventId);
});

test('tracker contributes only recent scheduled quotes as secondary evidence', async () => {
  const clock = '2026-12-02T12:00:00Z';
  const quote = (id, date, message, author = 'thsottiaux') =>
    `<article class="cx-post"><time datetime="${date}"></time><blockquote cite="https://x.com/${author}/status/${id}">${message}</blockquote></article>`;
  const publish = '2026-12-01T06:13:50Z';
  const announcement = 'Global reset tomorrow around 4pm PST.';
  const html = quote(123, publish, announcement) + quote(124, '2026-11-15T02:00:00Z', announcement)
    + quote(125, publish, 'Banked reset is online') + quote(126, publish, announcement, 'someoneelse');
  const trackerSource = new OpenTheRankSource({ now: () => clock, fetchImpl: async url => {
    assert.equal(url, TRACKER_URL);
    return { ok: true, url, text: async () => html };
  } });
  const reader = new ResetFeedReader({ now: () => clock, trackerSource, fetchImpl: async () => ({ ok: true, json: async () => ({ schemaVersion: 3, events: [] }) }) });
  const state = await reader.refresh();
  assert.equal(state.events.length, 1);
  assert.equal(state.event.certainty, 'secondary');
  assert.equal(state.event.status, 'scheduled');
  assert.equal(state.event.sourceUrl, 'https://x.com/i/status/123');
  assert.equal(state.event.effectiveAt, '2026-12-02T00:00:00.000Z');
  assert.equal(state.event.effectiveAtPrecision, 'approximate');
  assert.ok(state.event.sources.some(source => source.url === TRACKER_URL));

  const official = extractResetEvent({ id: '123', author: 'thsottiaux', verifiedOriginal: true,
    created_at: publish, text: 'We will reset Codex usage limits for all users tomorrow at 4pm PST.' }, clock);
  reader.directSource = { fetchEvents: async () => [official] };
  const combined = await reader.refresh();
  assert.equal(combined.events.length, 1);
  assert.equal(combined.event.certainty, 'confirmed');
});
