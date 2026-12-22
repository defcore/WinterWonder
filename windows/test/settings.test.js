'use strict';
// The settings window (src/settings.html): its texts exist, and every scene can be picked and has a picture.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const i18n = require('../src/i18n.js');
const src = path.join(__dirname, '..', 'src');
const html = fs.readFileSync(path.join(src, 'settings.html'), 'utf8');
const attributes = (name) => [...html.matchAll(new RegExp(` ${name}="([^"]+)"`, 'g'))].map((m) => m[1]);
const exists = (key) => i18n.t('en', key) !== key;

test('every text of the settings window is translated', () => {
  const keys = [...attributes('data-i18n'), ...attributes('data-label'), ...attributes('data-pane').map((p) => `pane.${p}`)];
  for (const choice of html.matchAll(/data-options="([^"]+)" data-prefix="([^"]+)"/g)) {
    keys.push(...choice[1].split(' ').map((value) => choice[2] + value));
  }
  assert.deepStrictEqual(keys.filter((key) => !exists(key)), []);
});

test('every wallpaper scene can be picked and has a picture', () => {
  const scenes = fs.readdirSync(path.join(src, '..', '..', 'wallpaper', 'scenes')).map((f) => path.basename(f, '.js')).sort();
  const listed = attributes('data-scenes').flatMap((list) => list.split(' ')).sort();
  assert.deepStrictEqual(listed, scenes);
  assert.deepStrictEqual(scenes.filter((id) => !fs.existsSync(path.join(src, 'thumbs', `${id}.jpg`))), []);
});

test('every area in the sidebar has options', () => {
  assert.deepStrictEqual([...new Set(attributes('data-pane'))].sort(), attributes('data-tab').sort());
});
