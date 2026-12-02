const fs = require('node:fs');
const { normalizeNotifications } = require('./reset-notifier');
function normalizeBounds(value) {
  if (!value || !Number.isFinite(value.width) || !Number.isFinite(value.height) || value.width <= 0 || value.height <= 0) return null;
  return { width: Math.round(value.width), height: Math.round(value.height),
    ...(Number.isFinite(value.x) ? { x: Math.round(value.x) } : {}),
    ...(Number.isFinite(value.y) ? { y: Math.round(value.y) } : {}) };
}
function normalizeWindowState(value = {}) {
  return {
    bounds: normalizeBounds(value.bounds),
    standardBounds: normalizeBounds(value.standardBounds || (!value.minimumMode ? value.bounds : null)),
    minimumBounds: normalizeBounds(value.minimumBounds || (value.minimumMode ? value.bounds : null)),
    language: value.language === 'en' ? 'en' : 'ja',
    refreshIntervalMs: Number.isFinite(value.refreshIntervalMs) ? Math.min(60000, Math.max(1000, value.refreshIntervalMs)) : 5000,
    opacity: Number.isFinite(value.opacity) ? Math.min(1, Math.max(.4, value.opacity)) : 1,
    minimumMode: value.minimumMode === true,
    notifications: normalizeNotifications(value.notifications),
  };
}
function restoredBounds(state, minimum, area, position = {}) {
  const saved = (minimum ? state.minimumBounds : state.standardBounds) || (state.minimumMode === minimum ? state.bounds : null) || {};
  const width = Math.min(area.width, 460, Math.max(minimum ? 292 : 340, saved.width || (minimum ? 310 : 372)));
  const height = Math.min(area.height, Math.max(minimum ? 124 : 604, saved.height || (minimum ? 390 : 800)));
  return { width, height,
    x: Math.max(area.x, Math.min(saved.x ?? position.x ?? area.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(saved.y ?? position.y ?? area.y, area.y + area.height - height)) };
}
function loadWindowState(filePath) { try { return normalizeWindowState(JSON.parse(fs.readFileSync(filePath, 'utf8'))); } catch { return normalizeWindowState(); } }
function saveWindowState(filePath, value) { fs.mkdirSync(require('node:path').dirname(filePath), { recursive: true }); fs.writeFileSync(filePath, JSON.stringify(normalizeWindowState(value)), 'utf8'); }
module.exports = { loadWindowState, normalizeWindowState, saveWindowState, restoredBounds };
