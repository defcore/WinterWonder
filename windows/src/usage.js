'use strict';
/*
 * Claude subscription usage (5-hour and weekly window), read from a file the Claude Code status line writes.
 *
 * Claude Code passes `rate_limits` to the status line command on stdin; a status line that saves it to
 * ~/.claude/winterwunder-usage.json (see "Claude usage" in the main README) is all the setup there is.
 * Accepted shape, with or without the `rate_limits` wrapper:
 *   {"rate_limits": {"five_hour": {"used_percentage": 23.5, "resets_at": 1738425600}, "seven_day": {...}}}
 * Debug: --ww-usage-file=<path> reads another file.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const SETUP_URL = 'https://github.com/defcore/WinterWonder#claude-usage';
const BLIZZARD_THRESHOLD = 90;
const OVERRIDE = (process.argv.find((a) => a.startsWith('--ww-usage-file=')) || '').slice('--ww-usage-file='.length);
const FILE = OVERRIDE || path.join(os.homedir(), '.claude', 'winterwunder-usage.json');

/** Used percentage of one window; a window whose reset time has passed counts as empty again. */
function usedNow(w) {
  if (!w || typeof w.used_percentage !== 'number') return null;
  if (typeof w.resets_at === 'number' && w.resets_at < Date.now() / 1000) return 0;
  return Math.min(100, Math.max(0, w.used_percentage));
}

/** Used share of each window in percent (0...100), null when unknown. */
function read() {
  try {
    const json = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const limits = json.rate_limits || json;
    return { fiveHour: usedNow(limits.five_hour), sevenDay: usedNow(limits.seven_day) };
  } catch (_) {
    return { fiveHour: null, sevenDay: null };
  }
}

/** Used percentage of the window chosen in the settings, null when unknown. */
function used(usage, settings) {
  if (settings.usageWindow === 'sevenDay') return usage.sevenDay;
  if (settings.usageWindow === 'max') {
    const known = [usage.fiveHour, usage.sevenDay].filter((v) => v != null);
    return known.length ? Math.max(...known) : null;
  }
  return usage.fiveHour;
}

/** Snowfall intensity (0...1) from the usage, or null when the feature is off or there is no data. */
function intensity(usage, settings) {
  const u = used(usage, settings);
  if (!settings.usageSnow || u == null) return null;
  const t = Math.min(1, Math.max(0, (settings.usageMode === 'left' ? 100 - u : u) / 100));
  return settings.usageMin + (settings.usageMax - settings.usageMin) * t;
}

module.exports = { read, used, intensity, SETUP_URL, BLIZZARD_THRESHOLD };
