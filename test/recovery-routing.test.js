const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { createRequire } = require('node:module');
const { recoverySample } = require('../src/codex-account-source');

test('main process gates sound, toast, green glow, feed and external delivery on the same confirmation', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quota-main-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const effects = [];
  class Toast extends EventEmitter {
    static isSupported() { return true; }
    show() { effects.push('toast'); this.emit('show'); this.emit('close'); }
  }
  const app = { requestSingleInstanceLock: () => true, getPath: () => dir, on() {}, whenReady: () => new Promise(() => {}) };
  const electron = { app, Notification: Toast, ipcMain: { handle() {}, on() {} } };
  const file = path.resolve(__dirname, '../main.js');
  const load = createRequire(file);
  let now = Date.now();
  // Keep startup dormant. No real account, Windows notifications or network adapters.
  const run = vm.runInNewContext(fs.readFileSync(file, 'utf8') + `
    preferences = { notifications: {} };
    notificationSound = { play: () => effects.push('sound') };
    mainWindow = { isDestroyed: () => false, webContents: { send(channel) {
      if (channel === 'quota:recovered') effects.push('glow');
    } } };
    resetNotifier = new ResetNotifier({ send: sendResetNotification, now: clock });
    resetFeedReader = new ResetFeedReader({ now: () => new Date(clock()).toISOString() });
    recoveryDelivery = new QuotaRecoveryDelivery({
      statePath: path.join(dir, 'test.json'), now: clock,
      send: () => { effects.push('delivery'); return true; }
    });
    (async (sample, snapshot) => {
      reader.accountSource.onSample(sample);
      reader.snapshot = snapshot;
      publish(snapshot);
      await updateNotifications();
      await recoveryDelivery.flush();
      return resetFeedReader.getState().localObservation;
    });
  `, { require: name => name === 'electron' ? electron : load(name),
    process: { env: {} }, __dirname: dir, dir, effects, clock: () => now, console, setTimeout, clearTimeout });
  const poll = usedPercent => {
    now += 15000;
    return run(recoverySample({ rateLimitsByLimitId: { codex: {
      secondary: { windowDurationMins: 10080, usedPercent },
    } } }, 'A', now), { weekly: { remainingPercent: 100 - usedPercent } });
  };
  for (const used of [74, 0, 74, 0, 0]) assert.equal(await poll(used), null);
  assert.deepEqual(effects, []);
  assert.equal((await poll(0)).type, 'quota_recovery');
  await poll(0);
  assert.deepEqual(effects.sort(), ['delivery', 'glow', 'sound', 'toast']);
});
