const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const WINDOW_MINUTES = { fiveHour: 300, weekly: 10080 };
const MAX_OBSERVATION_AGE_MS = 5 * 60_000;
const SEND_TIMEOUT_MS = 15_000;

function loadState(statePath) {
  try {
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (state.version !== 1 || !state.observations || !Array.isArray(state.pending)) {
      throw new Error('Invalid quota recovery delivery state');
    }
    return state;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { version: 1, observations: {}, pending: [] };
  }
}

class QuotaRecoveryDelivery {
  // A configured adapter must honor the timeout signal and deduplicate eventId
  // durably at the destination, including after an ambiguous acknowledgement.
  constructor({ statePath, send = null, destination = null, createSender, now = Date.now }) {
    this.statePath = statePath;
    this.send = send;
    this.now = now;
    this.startedAt = now();
    this.state = loadState(statePath);
    this.inFlight = null;
    this.controller = new AbortController();
    if (createSender) {
      const saved = this.state.settings;
      const repository = saved?.repository ?? (destination || this.state.destination || '');
      const enabled = saved ? saved.enabled === true : Boolean(repository);
      this.configure({ enabled, repository }, createSender);
      return;
    }
    // Disabling delivery also cancels unsent events, even with no new usage.
    if ((!this.enabled && this.state.pending.length) || (this.state.destination ?? null) !== destination) {
      this.persist({ ...this.state, destination, pending: [] });
    }
  }

  get enabled() {
    return this.send !== null;
  }

  configure({ enabled, repository }, createSender) {
    repository = repository.trim().toLowerCase();
    const adapter = createSender(repository);
    if (enabled && !adapter) throw new Error('A repository is required');
    const destination = enabled ? repository : null;
    const settings = { enabled, repository };
    const changed = (this.state.destination ?? null) !== destination;
    this.persist({ ...this.state, settings, destination,
      pending: enabled && !changed ? this.state.pending : [] });
    if (changed) {
      this.controller.abort();
      this.controller = new AbortController();
    }
    this.send = enabled ? adapter : null;
    return settings;
  }

  persist(state) {
    fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
    const temp = `${this.statePath}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(state), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temp, this.statePath);
    this.state = state;
  }

  observe(snapshot) {
    const events = [];
    if (!snapshot || snapshot.unavailableReason) return events;

    const now = this.now();
    const observations = { ...this.state.observations };
    let changed = false;
    for (const [window, minutes] of Object.entries(WINDOW_MINUTES)) {
      const limit = snapshot[window];
      if (!limit?.hasObservedUsage || limit.windowMinutes !== minutes) continue;
      const at = Date.parse(snapshot.fieldObservedAt?.[window]);
      const previous = observations[window];
      if (!Number.isFinite(at) || at < this.startedAt || at > now ||
          now - at > MAX_OBSERVATION_AGE_MS || at <= (previous?.at ?? -Infinity)) continue;

      changed = true;
      const full = limit.usedPercent === 0;
      observations[window] = { at, full };
      if (previous?.full === false && full) {
        events.push({ eventId: randomUUID(), window, observedAt: new Date(at).toISOString() });
      }
    }

    if (changed) {
      const pending = this.enabled ? [...this.state.pending, ...events] : [];
      this.persist({ ...this.state, observations, pending });
    }
    return events;
  }

  flush() {
    if (!this.enabled) return Promise.resolve();
    if (!this.inFlight) {
      const active = this.controller.signal;
      this.inFlight = Promise.resolve().then(async () => {
        for (const event of this.state.pending) {
          if (active.aborted) break;
          let acknowledged;
          try {
            const { eventId, window, observedAt } = event;
            acknowledged = await this.send(
              Object.freeze({ eventId, window, observedAt }), { signal: AbortSignal.any([active, AbortSignal.timeout(SEND_TIMEOUT_MS)]) }
            );
          } catch {
            // Keep the event and its ID for the next attempt.
            continue;
          }
          if (acknowledged === true && !active.aborted) {
            this.persist({
              ...this.state,
              pending: this.state.pending.filter(pending => pending.eventId !== event.eventId),
            });
          }
        }
      }).finally(() => { this.inFlight = null; });
    }
    return this.inFlight;
  }
}

module.exports = { QuotaRecoveryDelivery };
