const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeWindowState, restoredBounds, saveWindowState, loadWindowState } = require('../src/window-state');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_NOTIFICATIONS } = require('../src/reset-notifier');

test('window state falls back to safe defaults and clamps opacity', () => {
  assert.deepEqual(normalizeWindowState({ opacity: 0.1 }), { bounds: null, standardBounds: null, minimumBounds: null, language: 'ja', refreshIntervalMs: 5000, opacity: 0.4, minimumMode: false, notifications: DEFAULT_NOTIFICATIONS });
});

const area = { x: 0, y: 0, width: 1200, height: 900 };
test('both modes recover separately from disk, including sizes smaller than their defaults', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quota-window-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'state.json');
  const standardBounds = { x: 30, y: 40, width: 350, height: 640 };
  const minimumBounds = { x: 80, y: 90, width: 300, height: 124 };
  saveWindowState(file, { minimumMode: true, bounds: minimumBounds, standardBounds, minimumBounds });
  const restored = loadWindowState(file);
  assert.equal(restored.minimumMode, true);
  assert.deepEqual(restoredBounds(restored, true, area), minimumBounds);
  assert.deepEqual(restoredBounds(restored, false, area), standardBounds);
});

test('legacy bounds migrate to their saved mode and are clamped to the current display', () => {
  const state = normalizeWindowState({ minimumMode: true, bounds: { x: 1900, y: -800, width: 300, height: 130 } });
  assert.deepEqual(restoredBounds(state, true, area), { x: 900, y: 0, width: 300, height: 130 });
  assert.deepEqual(restoredBounds(state, false, area), { x: 0, y: 0, width: 372, height: 800 });
});
