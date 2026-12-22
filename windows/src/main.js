'use strict';
const { app, BrowserWindow, screen, Tray, Menu, ipcMain, globalShortcut, nativeImage, nativeTheme, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const i18n = require('./i18n');
const updater = require('./updater');
const { DecorationStore } = require('./decostore');
const claudeUsage = require('./usage');
const systemLoad = require('./load');

const IS_WIN = process.platform === 'win32';
const ARGS = process.argv;
const DEMO = ARGS.includes('--ww-demo');
const SNAPSHOT_DIR = (ARGS.find((a) => a.startsWith('--ww-snapshot=')) || '').split('=')[1];
// Outside Windows there is no window list; use fake windows so the overlay can be previewed.
const FAKE_WINDOWS = !IS_WIN || ARGS.includes('--ww-fake-windows');
const win32 = IS_WIN && !FAKE_WINDOWS ? require('./win32') : null;
// Live wallpaper behind the desktop icons (Windows only).
const desktop = IS_WIN && !FAKE_WINDOWS ? require('./desktop') : null;
const WALLPAPER_SCENES = [
  'daily', 'ski', 'lake', 'village', 'sledding', 'wildlife', 'market', 'train', 'antarctic', 'aurora', 'workshop', 'icestock',
  'beach', 'forest', 'meadow', 'farm', 'underwater',
];

// The wallpaper windows sit behind other windows all the time; Chromium must not stop painting them.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const PRELOAD = path.join(__dirname, 'preload.js');
const ASSETS = path.join(__dirname, '..', 'build');

// ---------------------------------------------------------------- settings

const DEFAULTS = {
  snowEnabled: true, intensity: 0.45, flakeSize: 1, wind: 0.1, gusts: true, mouseWind: true, outsideWindows: true,
  accumulation: 1, maxPile: 34, melt: 0.15, pileOnWindows: true, pileOnGround: true, shakeOff: true,
  shovelModifier: 'ctrlShift',
  lightMode: 'twinkle', lightPalette: 'classic', lightBrightness: 0.9, lightSpeed: 0.5,
  windowHats: false, santa: 'rare', plow: 'rare', sounds: false, launchAtLogin: false, language: 'auto', autoUpdate: true,
  loadSnow: false, loadSource: 'cpu', loadMin: 0.05, loadMax: 1, loadBlizzard: true,
  usageSnow: false, usageWindow: 'fiveHour', usageMode: 'used', usageMin: 0.05, usageMax: 1, usageBlizzard: true,
  wallpaper: 'off', wallpaperTime: 'auto', wallpaperScale: 1, wallpaperMerge: true, wallpaperClearLabels: false,
  // Scene the quick panel's wallpaper tile turns back on.
  lastWallpaper: 'daily',
  // Scene the settings window returns to when "a different scene every day" is switched off.
  lastScene: 'ski',
};
// Same order as the light mode list in settings.html and the patterns in overlay.js.
const LIGHT_MODES = ['steady', 'twinkle', 'chase', 'pulse', 'disco', 'broken'];

const lang = () => i18n.resolveLang(settings.language, app.getLocale());
const tr = (key, ...args) => i18n.t(lang(), key, ...args);
/** Settings as sent to renderers, including the resolved UI language and advent calendar state. */
const publicSettings = () => ({
  ...settings, lang: lang(), unlockedStickers: unlockedStickers(), adventPending: adventPending(),
  daysToEve: daysUntilChristmasEve(),
  // Claude usage in percent per window (for the settings window).
  usage,
});

/**
 * Snowfall intensity from the optional drivers (Claude usage, system load). With several on, the
 * strongest wins; null means none applies and the normal intensity setting is used.
 */
function driveIntensity() {
  const values = [claudeUsage.intensity(usage, settings), systemLoad.intensity(settings)].filter((v) => v != null);
  return values.length ? Math.max(...values) : null;
}

/** Samples the system load and sends the drivers' state: intensity to the overlays, load to the settings window. */
function pollLoad() {
  if (systemLoad.sample(settings)) action('blizzard');
  broadcast('drive', driveIntensity());
  sendToPanels('load', systemLoad.state);
}

let usage = { fiveHour: null, sevenDay: null };
let usageWasAbove = false;

/** Re-reads the Claude usage file; tells the renderers when it changed and starts the threshold blizzard. */
function pollUsage() {
  const next = claudeUsage.read();
  const changed = next.fiveHour !== usage.fiveHour || next.sevenDay !== usage.sevenDay;
  usage = next;
  if (changed) {
    broadcast('settings', publicSettings());
    sendToPanels('settings', publicSettings());
  }
  const above = (claudeUsage.used(usage, settings) ?? 0) >= claudeUsage.BLIZZARD_THRESHOLD;
  if (above && !usageWasAbove && settings.usageSnow && settings.usageBlizzard) action('blizzard');
  usageWasAbove = above;
}

let settingsFile;
let settings = { ...DEFAULTS };

function loadSettings() {
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) };
  } catch (_) {
    settings = { ...DEFAULTS };
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
  } catch (e) {
    console.error('WinterWunder: could not save settings', e);
  }
}

function setSetting(key, value) {
  if (!(key in DEFAULTS)) return;
  if (key === 'wallpaper' && value === 'daily' && !['off', 'daily'].includes(settings.wallpaper)) settings.lastScene = settings.wallpaper;
  settings[key] = value;
  if (key === 'wallpaper' && value !== 'off') settings.lastWallpaper = value;
  saveSettings();
  if (key === 'launchAtLogin') app.setLoginItemSettings({ openAtLogin: !!value });
  if (key === 'wallpaper') applyWallpaper();
  if (key === 'wallpaperTime') {
    for (const win of wallpapers.values()) if (!win.isDestroyed()) win.webContents.send('wallpaper:time', value);
  }
  if (key === 'wallpaperScale' || key === 'wallpaperMerge' || key === 'wallpaperClearLabels') {
    for (const win of wallpapers.values()) if (!win.isDestroyed()) win.webContents.send('wallpaper:shape', wallpaperShape());
  }
  broadcast('settings', publicSettings());
  sendToPanels('settings', publicSettings());
  sendToPanels('update', updateInfo());
  updateTray();
}

// ---------------------------------------------------------------- overlays

const overlays = new Map(); // display id -> BrowserWindow
let deco = { on: false, tool: 'bauble', baubleColor: 0, sticker: '⭐️', displayId: null };

function broadcast(channel, data) {
  for (const win of overlays.values()) {
    if (!win.isDestroyed()) win.webContents.send(channel, data);
  }
}

function createOverlays() {
  // Decorations of the old overlays go to the new ones (display changes rebuild every overlay).
  const carried = collectUndelivered();
  for (const win of overlays.values()) if (!win.isDestroyed()) win.destroy();
  overlays.clear();
  loadedOverlays.clear();
  builtLayout = displayLayout();
  const primaryId = screen.getPrimaryDisplay().id;
  for (const d of screen.getAllDisplays()) {
    const win = new BrowserWindow({
      x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
      frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
      resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, focusable: false, show: false, alwaysOnTop: true, enableLargerThanScreen: true,
      title: 'WinterWunder Overlay',
      webPreferences: { preload: PRELOAD, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);
    if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    const info = { id: d.id, bounds: d.bounds, workArea: d.workArea, primary: d.id === primaryId };
    win.loadFile(path.join(__dirname, 'overlay.html'), {
      query: { display: JSON.stringify(info), debug: FAKE_WINDOWS ? '1' : '0' },
    });
    win.once('ready-to-show', () => {
      win.setBounds(d.bounds);
      win.showInactive();
    });
    // Windows is shutting down: before-quit may not come.
    win.on('session-end', saveDecorations);
    overlays.set(d.id, win);
  }
  deliver(carried);
}

/** Displays as the overlays were built for them: id, bounds and scale (work areas are updated in place). */
function displayLayout() {
  return JSON.stringify(screen.getAllDisplays().map((d) => [d.id, d.bounds, d.scaleFactor]).sort((a, b) => a[0] - b[0]));
}

let builtLayout = null;

/**
 * Display events: Windows sends them for much more than a new or moved screen, for example when a
 * window closes and the taskbar or another app bar changes the work area, or when an app
 * broadcasts a settings change. Rebuilding the overlays would wipe all snow, so they are only
 * rebuilt when a display was added, removed, moved, resized or rescaled; a new work area moves
 * the ground of the existing overlay.
 */
function refreshOverlays() {
  if (displayLayout() !== builtLayout || overlays.size === 0) {
    createOverlays();
    applyWallpaper();
    return;
  }
  for (const d of screen.getAllDisplays()) {
    const win = overlays.get(d.id);
    if (win && !win.isDestroyed()) win.webContents.send('workArea', d.workArea);
  }
}

// ---------------------------------------------------------------- live wallpaper

const wallpapers = new Map(); // display id -> BrowserWindow behind the desktop icons
let wallpaperLayout = null;
let lastIcons = new Map(); // display id -> JSON of the icons last sent

/** Physical-pixel rectangle of a display, as the Win32 desktop windows use them. */
const physical = (d) => (IS_WIN ? screen.dipToScreenRect(null, d.bounds) : d.bounds);

function destroyWallpapers() {
  const had = wallpapers.size > 0;
  for (const win of wallpapers.values()) if (!win.isDestroyed()) win.destroy();
  wallpapers.clear();
  lastIcons.clear();
  wallpaperLayout = null;
  if (had && desktop) {
    try {
      desktop.restoreWallpaper();
    } catch (e) {
      console.error('WinterWunder: could not restore the wallpaper', e);
    }
  }
}

/** Creates, switches or removes the wallpaper windows to match the setting and the displays. */
function applyWallpaper() {
  const scene = WALLPAPER_SCENES.includes(settings.wallpaper) ? settings.wallpaper : null;
  if (!scene || !desktop) {
    destroyWallpapers();
    return;
  }
  if (wallpapers.size > 0 && wallpaperLayout === displayLayout()) {
    for (const win of wallpapers.values()) if (!win.isDestroyed()) win.webContents.send('wallpaper:scene', scene);
    return;
  }
  destroyWallpapers();
  wallpaperLayout = displayLayout();
  for (const d of screen.getAllDisplays()) {
    const win = new BrowserWindow({
      x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
      frame: false, show: false, skipTaskbar: true, focusable: false, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true,
      backgroundColor: '#e9f0f8', title: 'WinterWunder Wallpaper',
      webPreferences: { preload: PRELOAD, backgroundThrottling: false },
    });
    win.setIgnoreMouseEvents(true);
    win.loadFile(path.join(__dirname, 'wallpaper.html'), {
      query: { scene, time: settings.wallpaperTime, scale: String(settings.wallpaperScale), merge: settings.wallpaperMerge ? '1' : '0', labels: settings.wallpaperClearLabels ? '1' : '0', display: String(d.id) },
    });
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      win.showInactive();
      attachWallpaper(win, d);
    });
    wallpapers.set(d.id, win);
  }
}

/**
 * Size of the scenery around the icons, whether close icons are joined and whether the icon names
 * are kept clear (WWWallpaper.setIconShape).
 */
const wallpaperShape = () => ({ scale: settings.wallpaperScale, merge: settings.wallpaperMerge, clearLabels: settings.wallpaperClearLabels });

function attachWallpaper(win, d) {
  try {
    if (!desktop.attach(desktop.handleOf(win), physical(d))) console.error('WinterWunder: desktop windows not found');
  } catch (e) {
    console.error('WinterWunder: could not attach the wallpaper', e);
  }
}

/** Reads the desktop icons, sends each wallpaper its icons (display-local DIP) and re-attaches after an Explorer restart. */
function pollDesktopIcons() {
  if (!desktop || wallpapers.size === 0) return;
  let icons = [];
  try {
    icons = desktop.desktopIcons().map((r) => {
      const dip = screen.screenToDipRect(null, r);
      return r.label ? { ...dip, label: screen.screenToDipRect(null, r.label) } : dip;
    });
  } catch (e) {
    console.error('WinterWunder: desktop icons failed', e);
  }
  for (const d of screen.getAllDisplays()) {
    const win = wallpapers.get(d.id);
    if (!win || win.isDestroyed()) continue;
    try {
      if (!desktop.isAttached(desktop.handleOf(win))) attachWallpaper(win, d);
    } catch (_) { /* window closing */ }
    const b = d.bounds;
    const local = (r) => ({ x: Math.round(r.x - b.x), y: Math.round(r.y - b.y), w: Math.round(r.width), h: Math.round(r.height) });
    const mine = icons
      .filter((r) => inside(b, r.x + r.width / 2, r.y + r.height / 2))
      .map((r) => (r.label ? { ...local(r), label: local(r.label) } : local(r)));
    const json = JSON.stringify(mine);
    if (lastIcons.get(d.id) === json) continue;
    lastIcons.set(d.id, json);
    win.webContents.send('wallpaper:icons', mine);
  }
}

function setDeco(on) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  deco = { ...deco, on, displayId: display.id };
  for (const [id, win] of overlays) {
    if (win.isDestroyed()) continue;
    win.setIgnoreMouseEvents(!on);
    win.setFocusable(on);
    if (on && id === display.id) win.focus();
  }
  broadcast('deco', deco);
  updateTray();
}

// ---------------------------------------------------------------- window tracking

const FAKE = [
  { id: 101, x: 520, y: 260, width: 820, height: 560, corner: 8 },
  { id: 102, x: 140, y: 140, width: 760, height: 520, corner: 8 },
  { id: 103, x: 980, y: 420, width: 600, height: 420, corner: 8 },
];

function toDip(r) {
  if (!IS_WIN) return { id: r.id, x: r.x, y: r.y, width: r.width, height: r.height, corner: r.corner };
  const d = screen.screenToDipRect(null, { x: r.x, y: r.y, width: r.width, height: r.height });
  return { id: r.id, x: d.x, y: d.y, width: d.width, height: d.height, corner: r.corner };
}

function listWindows() {
  if (FAKE_WINDOWS) {
    // Slowly drift one fake window so following and shaking can be observed.
    const t = Date.now() / 1000;
    const list = FAKE.map((w) => ({ ...w }));
    list[2].x = 980 + Math.sin(t * 0.4) * 120;
    return list;
  }
  return win32.listWindows(process.pid).map(toDip);
}

// ---------------------------------------------------------------- saved decorations

const DECO_FILE = () => path.join(app.getPath('userData'), 'decorations.json');
const outbox = new Map(); // display id -> decorations waiting for that overlay to load
const loadedOverlays = new Set(); // display ids whose overlay already asked for its decorations
let lastList = [];
let decorations = null;

const inside = (r, x, y, m = 0) => x >= r.x - m && x < r.x + r.width + m && y >= r.y - m && y < r.y + r.height + m;

function initDecorations() {
  decorations = new DecorationStore({
    // Demo runs neither read nor overwrite the real decorations.
    read: () => (DEMO || !fs.existsSync(DECO_FILE()) ? null : fs.readFileSync(DECO_FILE(), 'utf8')),
    write: (text) => {
      if (DEMO) return;
      fs.mkdirSync(path.dirname(DECO_FILE()), { recursive: true });
      fs.writeFileSync(`${DECO_FILE()}.tmp`, text);
      fs.renameSync(`${DECO_FILE()}.tmp`, DECO_FILE());
    },
    exists: (id) => (win32 ? win32.windowExists(id) : FAKE.some((f) => f.id === id)),
    appOf: (id) => (win32 ? win32.windowApp(id) : 'fake'),
    onScreen: (x, y) => screen.getAllDisplays().some((d) => inside(d.bounds, x, y, 40)),
  });
  decorations.load();
  try {
    lastList = listWindows();
  } catch (_) {
    lastList = [];
  }
  deliver(decorations.restore(lastList));
}

function saveDecorations() {
  try {
    decorations?.save(lastList);
  } catch (e) {
    console.error('WinterWunder: could not save decorations', e);
  }
}

/** Display that shows a restored anchor (global DIP point, or a point on a window). */
function displayFor(a) {
  let p = { x: a.x, y: a.y };
  if (a.wid != null) {
    const w = lastList.find((x) => x.id === a.wid) || decorations.known.get(a.wid);
    if (!w) return screen.getPrimaryDisplay().id;
    p = { x: (a.fromRight ? w.x + w.width : w.x) + a.x, y: w.y + a.y };
  }
  return screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).id;
}

function deliver(bundle) {
  const byDisplay = new Map();
  const slot = (id) => {
    if (!byDisplay.has(id)) byDisplay.set(id, { ornaments: [], lights: [] });
    return byDisplay.get(id);
  };
  for (const o of bundle.ornaments) slot(displayFor(o.anchor)).ornaments.push(o);
  for (const l of bundle.lights) slot(displayFor(l.a)).lights.push(l);
  for (const [id, b] of byDisplay) {
    const win = overlays.get(id);
    if (win && !win.isDestroyed() && loadedOverlays.has(id)) {
      win.webContents.send('deco:restore', b);
    } else {
      const box = outbox.get(id) || { ornaments: [], lights: [] };
      box.ornaments.push(...b.ornaments);
      box.lights.push(...b.lights);
      outbox.set(id, box);
    }
  }
}

/** Live decorations of all overlays plus those not yet delivered; desktop points off every display are dropped. */
function collectUndelivered() {
  const out = decorations ? decorations.takeLive() : { ornaments: [], lights: [] };
  for (const b of outbox.values()) {
    out.ornaments.push(...b.ornaments);
    out.lights.push(...b.lights);
  }
  outbox.clear();
  const displays = screen.getAllDisplays();
  const ok = (a) => a && (a.wid != null || displays.some((d) => inside(d.bounds, a.x, a.y, 40)));
  return { ornaments: out.ornaments.filter((o) => ok(o.anchor)), lights: out.lights.filter((l) => ok(l.a) && ok(l.b)) };
}

let lastVisible = new Set();
let tickCount = 0;

function tick() {
  if (overlays.size === 0) return;
  tickCount++;
  const payload = {
    cursor: screen.getCursorScreenPoint(),
    shovel: !deco.on && !!win32 && win32.shovelKeysDown(settings.shovelModifier),
  };
  if (tickCount % 2 === 0) {
    let list = [];
    try {
      list = listWindows();
    } catch (e) {
      console.error('WinterWunder: window list failed', e);
    }
    const now = new Set(list.map((w) => w.id));
    const gone = [];
    for (const id of lastVisible) {
      if (!now.has(id) && !(win32 ? win32.windowExists(id) : FAKE.some((f) => f.id === id))) gone.push(id);
    }
    lastVisible = now;
    lastList = list;
    payload.windows = list;
    payload.gone = gone;
    // Apps opening after a reboot: look for the windows saved decorations belong to.
    if (decorations?.hasPending() && tickCount % 120 === 0) deliver(decorations.restore(list));
  }
  broadcast('tick', payload);
  if (tickCount % 300 === 0) saveDecorations();
}

// ---------------------------------------------------------------- tray & settings window

let tray = null;
let settingsWindow = null;
let quickWindow = null;

/** Sends a message to the windows that show settings: the settings window and the quick panel. */
function sendToPanels(channel, data) {
  for (const win of [settingsWindow, quickWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send(channel, data);
  }
}

function daysUntilChristmasEve() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let eve = new Date(today.getFullYear(), 11, 24);
  if (today > new Date(today.getFullYear(), 11, 26)) eve = new Date(today.getFullYear() + 1, 11, 24);
  return Math.round((eve - today) / 86400000);
}

function countdownText() {
  const d = daysUntilChristmasEve();
  if (d >= 2) return `${tr('countdown.days', d)} 🎄`;
  if (d === 1) return tr('countdown.tomorrow');
  if (d === 0) return tr('countdown.today');
  return tr('countdown.after');
}

function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 920, height: 680, minWidth: 780, minHeight: 520, fullscreenable: false,
    title: 'WinterWunder', autoHideMenuBar: true, show: false,
    // Same as --bg in settings.html, so resizing does not flash.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#23262e' : '#f3f5f8',
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: { preload: PRELOAD },
  });
  settingsWindow.setMenu(null);
  settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
  settingsWindow.once('ready-to-show', () => settingsWindow.show());
  settingsWindow.on('closed', () => { settingsWindow = null; });
}

const QUICK_WIDTH = 360;

/** Places the quick panel next to the tray icon, inside the work area of the tray's screen. */
function placeQuick(height) {
  const icon = tray ? tray.getBounds() : { x: 0, y: 0, width: 0, height: 0 };
  const area = screen.getDisplayMatching(icon).workArea;
  const gap = 8;
  let x = Math.round(icon.x + icon.width / 2 - QUICK_WIDTH / 2);
  // Taskbar at the bottom (usual) puts the panel above the icon, otherwise below it.
  let y = icon.y > area.y + area.height / 2 ? icon.y - height - gap : icon.y + icon.height + gap;
  x = Math.min(Math.max(x, area.x + gap), area.x + area.width - QUICK_WIDTH - gap);
  y = Math.min(Math.max(y, area.y + gap), area.y + area.height - height - gap);
  quickWindow.setBounds({ x, y, width: QUICK_WIDTH, height });
}

function showQuick() {
  if (!quickWindow || quickWindow.isDestroyed()) {
    quickWindow = new BrowserWindow({
      width: QUICK_WIDTH, height: 600, frame: false, transparent: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, show: false,
      title: 'WinterWunder', backgroundColor: '#00000000',
      webPreferences: { preload: PRELOAD },
    });
    // Above the snow overlays, which sit at the 'screen-saver' level.
    quickWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    quickWindow.loadFile(path.join(__dirname, 'quick.html'));
    quickWindow.on('blur', hideQuick);
    quickWindow.on('closed', () => { quickWindow = null; });
    quickWindow.once('ready-to-show', () => {
      placeQuick(quickWindow.getBounds().height);
      quickWindow.show();
      quickWindow.focus();
    });
    return;
  }
  placeQuick(quickWindow.getBounds().height);
  quickWindow.show();
  quickWindow.focus();
}

// A click on the tray icon while the panel is open blurs it first, which already hides it; remember
// that moment so the same click does not open it again.
let quickHiddenAt = 0;

function hideQuick() {
  if (!quickWindow || quickWindow.isDestroyed() || !quickWindow.isVisible()) return;
  quickWindow.hide();
  quickHiddenAt = Date.now();
}

function toggleQuick() {
  if (Date.now() - quickHiddenAt < 300) return;
  if (quickWindow && !quickWindow.isDestroyed() && quickWindow.isVisible()) hideQuick();
  else showQuick();
}

function action(name) {
  if (name === 'clearDeco') {
    decorations?.clear();
    outbox.clear();
  }
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  broadcast('action', { name, displayId: display.id });
}

function updateTray() {
  if (!tray) return;
  const pending = adventPending();
  const badge = pending ? ` – ${tr('advent.badge', pending)}` : '';
  tray.setToolTip(`WinterWunder – ${countdownText()}${badge}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: countdownText(), enabled: false },
    { type: 'separator' },
    ...updateMenuItems(),
    { label: tr('tray.settings'), click: openSettings },
    { label: tr('tray.advent') + badge, click: openAdvent },
    { label: deco.on ? tr('tray.stopDecorating') : tr('tray.decorate'), click: () => setDeco(!deco.on) },
    { label: tr('tray.snowfall'), type: 'checkbox', checked: settings.snowEnabled, click: (i) => setSetting('snowEnabled', i.checked) },
    { label: tr('tray.blizzard'), click: () => action('blizzard') },
    { label: tr('tray.santa'), click: () => action('santa') },
    { label: tr('tray.plow'), click: () => action('plow') },
    { type: 'separator' },
    { label: tr('tray.clearSnow'), click: () => action('clearSnow') },
    { label: tr('tray.clearDeco'), click: () => action('clearDeco') },
    { type: 'separator' },
    { label: tr('tray.quit'), click: () => app.quit() },
  ]));
}

/** Label of the update action while a newer version waits, otherwise null. */
function updateOffer() {
  const u = updater.getState();
  if (u.status === 'ready') return tr('update.install', u.version);
  if (u.status === 'available') return tr('update.download', u.version);
  return null;
}

function updateMenuItems() {
  const offer = updateOffer();
  return offer ? [{ label: offer, click: () => updater.install() }, { type: 'separator' }] : [];
}

/** Update status for the settings window, with the button label already translated. */
const updateInfo = () => ({ ...updater.getState(), offer: updateOffer() });

let announcedUpdate = null;
function onUpdateState(u) {
  updateTray();
  sendToPanels('update', updateInfo());
  if (u.status === 'ready' && announcedUpdate !== u.version) {
    announcedUpdate = u.version;
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    broadcast('action', { name: 'updateReady', displayId: display.id, version: u.version });
  }
}

function createTray() {
  let img = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  if (process.platform === 'darwin') img = img.resize({ width: 18, height: 18 });
  tray = new Tray(img);
  tray.on('click', toggleQuick);
  updateTray();
  setInterval(updateTray, 30 * 60 * 1000);
}

// ---------------------------------------------------------------- advent calendar

// --ww-advent-day=<n> simulates a December day for testing; its state is kept apart from the real one.
const ADVENT_DEBUG_DAY = Number((ARGS.find((a) => a.startsWith('--ww-advent-day=')) || '').split('=')[1]) || 0;
const ADVENT_DOORS = i18n.advent('en');
let adventWindow = null;

/** Day of December today (1...31), or 0 outside December. */
function adventToday() {
  if (ADVENT_DEBUG_DAY) return ADVENT_DEBUG_DAY;
  const d = new Date();
  return d.getMonth() === 11 ? d.getDate() : 0;
}

const adventKey = () => (ADVENT_DEBUG_DAY ? 'debug' : String(new Date().getFullYear()));
const adventOpened = () => (settings.adventOpened || {})[adventKey()] || [];

/** Today's door while it is still closed, otherwise 0. */
function adventPending() {
  const t = adventToday();
  return t >= 1 && t <= 24 && !adventOpened().includes(t) ? t : 0;
}

function unlockedStickers() {
  const opened = adventOpened();
  return ADVENT_DOORS.filter((d) => opened.includes(d.day) && (d.kind === 'sticker' || d.kind === 'finale')).map((d) => d.value);
}

const adventState = () => ({
  year: new Date().getFullYear(), today: adventToday(), opened: adventOpened(), pending: adventPending(), lang: lang(),
});

/** Opens (or replays) a door and plays its surprise on the overlays. */
function openAdventDoor(day) {
  if (!(day >= 1 && day <= 24) || day > adventToday()) return adventState();
  const door = ADVENT_DOORS[day - 1];
  const opened = adventOpened();
  if (!opened.includes(day)) {
    settings.adventOpened = { ...(settings.adventOpened || {}), [adventKey()]: [...opened, day].sort((a, b) => a - b) };
    saveSettings();
    if (door.kind === 'sticker' || door.kind === 'finale') {
      deco = { ...deco, sticker: door.value };
      broadcast('deco', deco);
    }
    broadcast('settings', publicSettings());
    sendToPanels('settings', publicSettings());
    updateTray();
  }
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  broadcast('advent', { kind: door.kind, value: door.value, displayId: display.id });
  adventWindow?.webContents.send('advent:state', adventState());
  return adventState();
}

/** Shows a bubble once per day while today's door is still closed. */
function remindAdvent() {
  const p = adventPending();
  if (!p) return;
  const stamp = `${adventKey()}-${p}`;
  const key = ADVENT_DEBUG_DAY ? 'adventRemindedDebug' : 'adventReminded';
  if (settings[key] === stamp) return;
  settings[key] = stamp;
  saveSettings();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  broadcast('action', { name: 'adventReminder', displayId: display.id, day: p });
}

function openAdvent() {
  if (adventWindow && !adventWindow.isDestroyed()) {
    adventWindow.show();
    adventWindow.focus();
    return;
  }
  adventWindow = new BrowserWindow({
    width: 600, height: 585, useContentSize: true, resizable: false, maximizable: false, fullscreenable: false,
    title: tr('advent.title'), autoHideMenuBar: true, show: false, backgroundColor: '#4a0d14',
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: { preload: PRELOAD },
  });
  adventWindow.setMenu(null);
  adventWindow.loadFile(path.join(__dirname, 'calendar.html'));
  adventWindow.once('ready-to-show', () => adventWindow.show());
  adventWindow.on('closed', () => { adventWindow = null; });
}

// ---------------------------------------------------------------- IPC

ipcMain.handle('settings:get', () => publicSettings());
ipcMain.handle('deco:get', () => deco);
ipcMain.on('settings:set', (_e, { key, value }) => setSetting(key, value));
ipcMain.on('deco:set', (_e, on) => setDeco(!!on));
ipcMain.on('deco:tool', (_e, patch) => {
  deco = { ...deco, ...patch };
  broadcast('deco', deco);
});
ipcMain.on('action', (_e, name) => {
  if (name === 'quit') app.quit();
  else if (name === 'advent') openAdvent();
  else if (name === 'usageSetup') shell.openExternal(claudeUsage.SETUP_URL);
  else action(name);
});
ipcMain.on('settings:open', () => openSettings());
ipcMain.on('quick:hide', () => hideQuick());
ipcMain.on('quick:size', (_e, height) => {
  if (!quickWindow || quickWindow.isDestroyed() || !(height > 0)) return;
  if (quickWindow.getBounds().height !== height) placeQuick(height);
});
ipcMain.on('lights:next', () => {
  const next = LIGHT_MODES[(LIGHT_MODES.indexOf(settings.lightMode) + 1) % LIGHT_MODES.length];
  setSetting('lightMode', next);
});
ipcMain.on('wallpaper:toggle', () => {
  setSetting('wallpaper', settings.wallpaper === 'off' ? settings.lastWallpaper || 'daily' : 'off');
});
ipcMain.handle('advent:get', () => adventState());
ipcMain.handle('update:get', () => updateInfo());
ipcMain.on('update:check', () => updater.check(true));
ipcMain.on('update:install', () => updater.install());
ipcMain.handle('advent:open', (_e, day) => openAdventDoor(Number(day)));
ipcMain.handle('deco:load', (_e, displayId) => {
  loadedOverlays.add(displayId);
  const box = outbox.get(displayId) || { ornaments: [], lights: [] };
  outbox.delete(displayId);
  return box;
});
ipcMain.on('wallpaper:ready', (_e, displayId) => {
  // A freshly loaded wallpaper gets the icons on the next poll.
  lastIcons.delete(displayId);
});
ipcMain.on('deco:save', (e, { displayId, data } = {}) => {
  // Ignore late reports from overlays that were already replaced.
  if (overlays.get(displayId)?.webContents !== e.sender) return;
  decorations?.update(displayId, data);
});

// ---------------------------------------------------------------- debug helpers

function scheduleDebug() {
  if (DEMO) setTimeout(() => broadcast('demo', {}), 3000);
  if (ARGS.includes('--ww-plow-test')) setTimeout(() => broadcast('plowTest', {}), 2000);
  if (ARGS.includes('--ww-deco')) setTimeout(() => setDeco(true), 2000);
  if (ARGS.includes('--ww-advent')) setTimeout(openAdvent, 1000);
  if (ARGS.includes('--ww-quick')) setTimeout(showQuick, 1000);
  const openList = (ARGS.find((a) => a.startsWith('--ww-advent-open=')) || '').split('=')[1];
  if (openList) setTimeout(() => openList.split(',').forEach((d) => openAdventDoor(Number(d))), 3000);
  if (SNAPSHOT_DIR) {
    setTimeout(async () => {
      fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
      let i = 0;
      for (const win of overlays.values()) {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(SNAPSHOT_DIR, `win-overlay-${i++}.png`), img.toPNG());
      }
      if (settingsWindow) {
        const img = await settingsWindow.webContents.capturePage();
        fs.writeFileSync(path.join(SNAPSHOT_DIR, 'win-settings.png'), img.toPNG());
      }
      if (quickWindow) {
        const img = await quickWindow.webContents.capturePage();
        fs.writeFileSync(path.join(SNAPSHOT_DIR, 'win-quick.png'), img.toPNG());
      }
      if (adventWindow) {
        const img = await adventWindow.webContents.capturePage();
        fs.writeFileSync(path.join(SNAPSHOT_DIR, 'win-advent.png'), img.toPNG());
      }
      console.log('snapshots written');
    }, Number(process.env.WW_SNAPSHOT_DELAY || 40000));
  }
}

// ---------------------------------------------------------------- lifecycle

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', openSettings);
  app.whenReady().then(() => {
    if (IS_WIN) app.setAppUserModelId('eu.infominds.winterwunder');
    if (process.platform === 'darwin') app.dock?.hide();
    loadSettings();
    initDecorations();
    createOverlays();
    createTray();
    setInterval(tick, 16);
    applyWallpaper();
    setInterval(pollDesktopIcons, 1500);

    let rebuildTimer = null;
    const rebuild = () => {
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(refreshOverlays, 500);
    };
    screen.on('display-added', rebuild);
    screen.on('display-removed', rebuild);
    screen.on('display-metrics-changed', rebuild);

    globalShortcut.register('Control+Alt+D', () => setDeco(!deco.on));
    globalShortcut.register('Control+Alt+S', () => setSetting('snowEnabled', !settings.snowEnabled));
    globalShortcut.register('Control+Alt+B', () => action('blizzard'));
    globalShortcut.register('Control+Alt+P', () => action('plow'));

    if (!settings.welcomed) {
      settings.welcomed = true;
      saveSettings();
      setTimeout(() => broadcast('action', { name: 'welcome', displayId: screen.getPrimaryDisplay().id }), 2500);
    }
    if (ARGS.includes('--ww-settings')) openSettings();

    // Advent calendar: daily reminder bubble and tray badge (the day can change while running).
    let lastPending = adventPending();
    setTimeout(remindAdvent, 6000);
    setInterval(() => {
      remindAdvent();
      if (adventPending() !== lastPending) {
        lastPending = adventPending();
        updateTray();
        broadcast('settings', publicSettings());
      }
    }, 60000);
    setTimeout(pollUsage, 3000);
    setInterval(pollUsage, 15000);
    setInterval(pollLoad, 2000);
    updater.start({ onChange: onUpdateState, shouldDownload: () => settings.autoUpdate });
    scheduleDebug();
  });
  app.on('window-all-closed', () => { /* keep running in the tray */ });
  app.on('before-quit', () => {
    saveDecorations();
    destroyWallpapers();
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
