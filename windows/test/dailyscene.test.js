'use strict';
// The daily random wallpaper scene (wallpaper/engine.js): stable within a day, new every day.
const test = require('node:test');
const assert = require('node:assert');

require('../../wallpaper/engine.js');
const WW = globalThis.WW;
const IDS = ['ski', 'lake', 'village', 'sledding', 'wildlife', 'market', 'train', 'antarctic'];

test('the scene stays the same for the whole local day', () => {
  for (let d = 1; d <= 31; d++) {
    const morning = WW.dailyScene(new Date(2026, 11, d, 0, 1), IDS);
    assert.strictEqual(WW.dailyScene(new Date(2026, 11, d, 12, 0), IDS), morning);
    assert.strictEqual(WW.dailyScene(new Date(2026, 11, d, 23, 59), IDS), morning);
  }
});

test('the scene is never the same two days in a row', () => {
  let prev = null;
  for (let d = 0; d < 1000; d++) {
    const s = WW.dailyScene(new Date(2026, 0, 1 + d, 12), IDS);
    assert.ok(IDS.includes(s));
    assert.notStrictEqual(s, prev, `day ${d}`);
    prev = s;
  }
});

test('over many days every scene comes up', () => {
  const seen = new Set();
  for (let d = 0; d < 365; d++) seen.add(WW.dailyScene(new Date(2026, 0, 1 + d, 12), IDS));
  assert.strictEqual(seen.size, IDS.length);
});
