'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DecorationStore, matchWindows, PENDING_LIFETIME_MS } = require('../src/decostore');

const DAY = 24 * 3600 * 1000;

/** A store over a fake desktop: `open` maps window id -> app, the file lives in memory. */
function makeStore({ open = {}, file = null, now = 1000 * DAY } = {}) {
  const disk = { text: file == null ? null : JSON.stringify(file) };
  const store = new DecorationStore({
    read: () => disk.text,
    write: (t) => { disk.text = t; },
    exists: (id) => id in open,
    appOf: (id) => open[id],
    onScreen: (x, y) => x >= 0 && x < 1920 && y >= 0 && y < 1080,
    now: () => now,
  });
  return { store, disk };
}

const win = (id, x, y, width, height) => ({ id, x, y, width, height });

test('matching prefers the same app and the closest frame', () => {
  const saved = new Map([
    [0, { app: 'chrome', x: 100, y: 100, width: 800, height: 600 }],
    [1, { app: 'chrome', x: 900, y: 200, width: 500, height: 400 }],
  ]);
  const found = matchWindows(saved, [
    { id: 7, app: 'chrome', x: 905, y: 210, width: 500, height: 400 },
    { id: 8, app: 'chrome', x: 100, y: 100, width: 800, height: 600 },
    { id: 9, app: 'code', x: 100, y: 100, width: 800, height: 600 },
  ]);
  assert.deepStrictEqual([...found].sort(), [[0, 8], [1, 7]]);
});

test('a far-off window only matches when it is the only one of its app', () => {
  const saved = new Map([[0, { app: 'notepad', x: 0, y: 0, width: 300, height: 300 }]]);
  const one = matchWindows(saved, [{ id: 1, app: 'notepad', x: 900, y: 500, width: 1000, height: 800 }]);
  assert.strictEqual(one.get(0), 1);
  const two = matchWindows(saved, [
    { id: 1, app: 'notepad', x: 900, y: 500, width: 1000, height: 800 },
    { id: 2, app: 'notepad', x: 800, y: 400, width: 1100, height: 900 },
  ]);
  assert.strictEqual(two.size, 0);
});

test('decorations round-trip through the file while the window stays open', () => {
  const { store, disk } = makeStore({ open: { 42: 'chrome' } });
  store.load();
  store.update(1, {
    ornaments: [
      { kind: 'bauble', color: 3, anchor: { wid: 42, x: 50, y: 0, fromRight: false } },
      { kind: 'snowman', anchor: { wid: null, x: 300, y: 1000 } },
      { kind: 'splat', anchor: { wid: null, x: 10, y: 10 } },
    ],
    lights: [{ a: { wid: 42, x: 10, y: 0 }, b: { wid: null, x: 5, y: 40 }, length: 300, seed: 77 }],
  });
  assert.ok(store.save([win(42, 100, 100, 800, 600)]));
  const saved = JSON.parse(disk.text);
  assert.strictEqual(saved.windows.length, 1);
  assert.strictEqual(saved.windows[0].app, 'chrome');
  assert.strictEqual(saved.ornaments.length, 2, 'splats are not saved');

  // Restart: handle 42 still belongs to chrome.
  const again = makeStore({ open: { 42: 'chrome' }, file: saved });
  again.store.load();
  const back = again.store.restore([win(42, 100, 100, 800, 600)]);
  assert.strictEqual(back.ornaments.length, 2);
  assert.deepStrictEqual(back.ornaments[0].anchor, { wid: 42, x: 50, y: 0, fromRight: false });
  assert.strictEqual(back.ornaments[0].color, 3);
  assert.strictEqual(back.lights.length, 1);
  assert.strictEqual(back.lights[0].seed, 77);
  assert.strictEqual(again.store.hasPending(), false);
});

test('after a reboot decorations wait for a matching window and survive saves meanwhile', () => {
  const file = {
    version: 1,
    windows: [{ id: 42, app: 'chrome', x: 100, y: 100, width: 800, height: 600, seen: 1000 * DAY - 60000 }],
    ornaments: [{ kind: 'sticker', emoji: '🔔', anchor: { window: 0, x: 50, y: 0 } }],
    lights: [{ a: { window: 0, x: 10, y: 0 }, b: { window: null, x: 5, y: 40 }, length: 300, seed: 1 }],
  };
  // Handle 42 now belongs to another app: must not be reused.
  const { store, disk } = makeStore({ open: { 42: 'explorer' }, file });
  store.load();
  let back = store.restore([win(42, 0, 0, 500, 500)]);
  assert.strictEqual(back.ornaments.length + back.lights.length, 0);
  assert.ok(store.hasPending());

  store.save([win(42, 0, 0, 500, 500)]);
  assert.strictEqual(JSON.parse(disk.text).ornaments.length, 1, 'waiting decorations stay in the file');

  // Chrome comes back with a new handle.
  store.deps.exists = (id) => id === 42 || id === 99;
  store.deps.appOf = (id) => (id === 99 ? 'chrome' : 'explorer');
  back = store.restore([win(42, 0, 0, 500, 500), win(99, 110, 95, 800, 600)]);
  assert.strictEqual(back.ornaments[0].anchor.wid, 99);
  assert.strictEqual(back.lights[0].a.wid, 99);
  assert.strictEqual(back.lights[0].b.wid, null);
  assert.strictEqual(store.hasPending(), false);
});

test('old waiting decorations and points off screen are dropped', () => {
  const now = 1000 * DAY;
  const file = {
    version: 1,
    windows: [{ id: 5, app: 'chrome', x: 0, y: 0, width: 800, height: 600, seen: now - PENDING_LIFETIME_MS - 1 }],
    ornaments: [
      { kind: 'bauble', color: 0, anchor: { window: 0, x: 1, y: 0 } },
      { kind: 'hat', tilt: 0.1, anchor: { window: null, x: 5000, y: 10 } },
      { kind: 'hat', tilt: 0.1, anchor: { window: null, x: 50, y: 10 } },
    ],
    lights: [],
  };
  const { store } = makeStore({ file, now });
  store.load();
  const back = store.restore([win(6, 0, 0, 800, 600)]);
  assert.strictEqual(back.ornaments.length, 1);
  assert.strictEqual(back.ornaments[0].anchor.x, 50);
  assert.strictEqual(store.hasPending(), false);
});

test('clear forgets live and waiting decorations', () => {
  const file = {
    version: 1,
    windows: [{ id: 5, app: 'chrome', x: 0, y: 0, width: 800, height: 600, seen: 1000 * DAY }],
    ornaments: [{ kind: 'bauble', color: 0, anchor: { window: 0, x: 1, y: 0 } }],
    lights: [],
  };
  const { store, disk } = makeStore({ file });
  store.load();
  store.restore([]);
  store.update(1, { ornaments: [{ kind: 'hat', anchor: { wid: null, x: 1, y: 1 } }], lights: [] });
  store.clear();
  store.save([]);
  const saved = JSON.parse(disk.text);
  assert.strictEqual(saved.ornaments.length + saved.lights.length, 0);
});

test('a broken file is ignored', () => {
  const { store } = makeStore();
  store.deps.read = () => '{not json';
  store.load();
  assert.deepStrictEqual(store.restore([]), { ornaments: [], lights: [] });
});
