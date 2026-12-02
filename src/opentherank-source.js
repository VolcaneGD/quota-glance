const { extractResetEvent, MAX_AGE_MS } = require('./reset-event');
const { decodeXml } = require('./official-source');
const TRACKER_URL = 'https://opentherank.com/codex-reset/';

function parseTrackerEvents(html, now = new Date().toISOString()) {
  const events = [];
  // Only dated, attributed quotes are evidence; calendars and page summaries are not.
  for (const article of String(html).match(/<article\b[^>]*class=["'][^"']*\bcx-post\b[^"']*["'][\s\S]*?<\/article>/gi) || []) {
    const publishedAt = article.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1];
    const quote = article.match(/<blockquote\b([^>]*)>([\s\S]*?)<\/blockquote>/i);
    const original = quote?.[1].match(/\bcite=["']([^"']+)["']/i)?.[1];
    if (!original || !/^https:\/\/(?:x|twitter)\.com\/thsottiaux\/status\/\d+\/?$/.test(original)) continue;
    const age = Date.parse(now) - Date.parse(publishedAt);
    if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_MS) continue;
    const text = decodeXml(quote[2].replace(/<script\b[\s\S]*?<\/script>/gi, ''));
    const event = extractResetEvent({ sourceUrl: original.replace(/\/$/, ''), author: 'thsottiaux', created_at: publishedAt, text: `Codex: ${text}` }, now);
    if (!event) continue;
    // The tracker also lists past and banked resets. Only scheduled reset quotes are advisories.
    if (event.status !== 'scheduled' || event.type !== 'scheduled_usage_reset') continue;
    const source = { type: 'secondary', tier: 3, author: 'OpenTheRank', url: TRACKER_URL };
    events.push({ ...event, source, sources: [source], certainty: 'secondary' });
  }
  return events;
}

class OpenTheRankSource {
  constructor({ fetchImpl = globalThis.fetch, now = () => new Date().toISOString() } = {}) { Object.assign(this, { fetchImpl, now }); }
  async fetchEvents() {
    const response = await this.fetchImpl(TRACKER_URL, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!response.ok || new URL(response.url || TRACKER_URL).href !== TRACKER_URL) throw new Error('OpenTheRank tracker unavailable');
    return parseTrackerEvents(await response.text(), this.now());
  }
}
module.exports = { OpenTheRankSource, parseTrackerEvents, TRACKER_URL };
