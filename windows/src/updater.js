'use strict';
/*
 * Self-update from the release feed on the project page (docs/latest.json, written by scripts/publish.sh).
 *
 * The feed names the newest version and, per file, the download URL and SHA-256. An installed copy
 * downloads the setup for its architecture, verifies it and runs it silently on install(); the setup
 * replaces the app and starts it again. Portable copies cannot replace themselves and get a link to
 * the download page instead.
 *
 * Debug: --ww-update-feed=<url> reads another feed (and skips the download host check),
 *        --ww-update-force downloads even when this copy is not an installed Windows app.
 */
const { app, net, shell } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PAGE = 'https://defcore.github.io/WinterWonder/';
const FEED = 'https://defcore.github.io/WinterWonder/latest.json';
const DOWNLOAD_PREFIX = 'https://github.com/defcore/WinterWonder/releases/download/';
const CHECK_INTERVAL = 6 * 3600 * 1000;

const ARGS = process.argv;
const FEED_OVERRIDE = (ARGS.find((a) => a.startsWith('--ww-update-feed=')) || '').slice('--ww-update-feed='.length);
const FORCE = ARGS.includes('--ww-update-force');

/**
 * status: idle | checking | upToDate | failed | downloading | ready | available
 * ready = downloaded and verified; available = newer version that needs a manual download.
 */
let state = { status: 'idle', current: app.getVersion(), version: null };
let setupFile = null;
let listener = () => {};
let autoDownload = () => true;

function set(patch) {
  state = { ...state, ...patch };
  listener(state);
}

/** Compares dotted version numbers ("1.10.0" is newer than "1.9.2"). */
function isNewer(a, b) {
  const x = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const y = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

/** True for a copy installed by the setup (it has an uninstaller next to the exe). */
function isInstalled() {
  if (FORCE) return true;
  if (process.platform !== 'win32' || !app.isPackaged) return false;
  return fs.existsSync(path.join(path.dirname(process.execPath), 'Uninstall WinterWunder.exe'));
}

async function download(file, version) {
  const dir = path.join(app.getPath('temp'), 'WinterWunder-update');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `WinterWunder-Setup-${version}-${process.arch}.exe`);
  const res = await net.fetch(file.url);
  if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(target);
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      if (!out.write(value)) await new Promise((resolve) => out.once('drain', resolve));
    }
  } finally {
    await new Promise((resolve) => out.end(resolve));
  }
  if (hash.digest('hex') !== String(file.sha256).toLowerCase()) {
    fs.rmSync(target, { force: true });
    throw new Error('download does not match the checksum in the feed');
  }
  return target;
}

/**
 * Looks for a newer version. `manual` is a check the user asked for: it reports failures and
 * downloads even when automatic downloads are switched off.
 */
async function check(manual = false) {
  if (['checking', 'downloading', 'ready'].includes(state.status)) return state;
  const previous = state;
  if (manual) set({ status: 'checking' });
  try {
    const res = await net.fetch(FEED_OVERRIDE || FEED, { cache: 'no-store' });
    if (!res.ok) throw new Error(`feed: HTTP ${res.status}`);
    const feed = await res.json();
    if (!isNewer(feed.version, state.current)) {
      set({ status: 'upToDate', version: null });
      return state;
    }
    const file = (feed.files || {})[process.arch === 'arm64' ? 'winSetupArm64' : 'winSetupX64'];
    if (!file || !(FEED_OVERRIDE || String(file.url).startsWith(DOWNLOAD_PREFIX))) throw new Error('feed has no valid setup file');
    if (!isInstalled() || !(manual || autoDownload())) {
      set({ status: 'available', version: feed.version });
      return state;
    }
    set({ status: 'downloading', version: feed.version });
    setupFile = await download(file, feed.version);
    set({ status: 'ready', version: feed.version });
  } catch (e) {
    console.error('WinterWunder: update check failed:', e.message);
    set(manual ? { status: 'failed', version: null } : previous);
  }
  return state;
}

/** Runs the downloaded setup and quits; it installs silently and starts the new version. */
async function install() {
  if (state.status === 'available' && isInstalled()) {
    // Automatic downloads are off: fetch the update now, then install it.
    await check(true);
  }
  if (state.status !== 'ready' || !setupFile || process.platform !== 'win32') {
    if (state.status === 'available' || state.status === 'ready') shell.openExternal(PAGE);
    return;
  }
  spawn(setupFile, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

/** Starts the regular checks. `onChange(state)` runs on every status change. */
function start({ onChange, shouldDownload }) {
  listener = onChange || listener;
  autoDownload = shouldDownload || autoDownload;
  if (!app.isPackaged && !FEED_OVERRIDE) return; // development run
  setTimeout(() => check(), 15000);
  setInterval(() => check(), CHECK_INTERVAL);
}

module.exports = { start, check, install, getState: () => state, isNewer };
