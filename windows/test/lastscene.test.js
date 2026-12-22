'use strict';
// Which scene comes back after "a different scene every day" or the wallpaper itself was switched off.
const test = require('node:test');
const assert = require('node:assert');
const { chooseWallpaper } = require('../src/lastscene');

const choose = (start, ...values) => values.reduce(chooseWallpaper, { lastWallpaper: 'daily', lastScene: 'ski', ...start });

test('switching to daily remembers the scene that was showing', () => {
  assert.deepStrictEqual(choose({ wallpaper: 'lake' }, 'daily'), { wallpaper: 'daily', lastWallpaper: 'daily', lastScene: 'lake' });
});

test('switching to daily from off or daily keeps the remembered scene', () => {
  assert.strictEqual(choose({ wallpaper: 'off', lastScene: 'train' }, 'daily').lastScene, 'train');
  assert.strictEqual(choose({ wallpaper: 'daily', lastScene: 'train' }, 'daily').lastScene, 'train');
});

test('switching off remembers what was showing, for the quick panel', () => {
  assert.strictEqual(choose({ wallpaper: 'off' }, 'village', 'off').lastWallpaper, 'village');
  assert.strictEqual(choose({ wallpaper: 'village' }, 'daily', 'off').lastWallpaper, 'daily');
});
