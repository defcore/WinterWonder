'use strict';
// Size and joining of the scenery around the desktop icons (wallpaper/engine.js WW.shapeIcons).
const test = require('node:test');
const assert = require('node:assert');

require('../../wallpaper/engine.js');
const WW = globalThis.WW;
const icon = (x, y) => ({ x, y, w: 64, h: 64 });

test('scale 1 without joining keeps the icons as they are', () => {
  const list = [icon(0, 0), icon(400, 400)];
  assert.deepStrictEqual(WW.shapeIcons(list, { scale: 1, merge: false }), list);
});

test('scale grows and shrinks around the centre', () => {
  const [big] = WW.shapeIcons([icon(100, 100)], { scale: 1.5, merge: false });
  assert.deepStrictEqual(big, { x: 84, y: 84, w: 96, h: 96 });
  const [small] = WW.shapeIcons([icon(100, 100)], { scale: 0.5, merge: false });
  assert.deepStrictEqual(small, { x: 116, y: 116, w: 32, h: 32 });
});

test('neighbours side by side and one above the other get a bridge over the gap', () => {
  const side = WW.shapeIcons([icon(0, 0), icon(120, 0)]);
  assert.deepStrictEqual(side[2], { x: 64, y: 0, w: 56, h: 64, bridge: true });
  const below = WW.shapeIcons([icon(0, 0), icon(0, 120)]);
  assert.deepStrictEqual(below[2], { x: 0, y: 64, w: 64, h: 56, bridge: true });
});

test('a 2 x 2 block is filled in the middle', () => {
  const out = WW.shapeIcons([icon(0, 0), icon(120, 0), icon(0, 120), icon(120, 120)]);
  assert.ok(out.some((r) => r.x === 64 && r.y === 64 && r.w === 56 && r.h === 56));
});

test('icons far apart, or with joining off, stay apart', () => {
  assert.strictEqual(WW.shapeIcons([icon(0, 0), icon(400, 0)]).length, 2);
  assert.strictEqual(WW.shapeIcons([icon(0, 0), icon(120, 0)], { merge: false }).length, 2);
});

test('a bridge never crosses a third icon', () => {
  // Left and right of the middle icon are within reach of each other, but the middle one is between.
  const out = WW.shapeIcons([icon(0, 0), icon(80, 0), icon(160, 0)], { scale: 1 });
  assert.strictEqual(out.length, 5);
});

test('a smaller scale widens the gaps until icons no longer join', () => {
  const pair = [icon(0, 0), icon(150, 0)];
  assert.strictEqual(WW.shapeIcons(pair, { scale: 1 }).length, 3);
  assert.strictEqual(WW.shapeIcons(pair, { scale: 0.5 }).length, 2);
});

test('staggered neighbours are joined too', () => {
  // Side by side, but shifted down by most of an icon.
  const out = WW.shapeIcons([icon(0, 0), icon(120, 50)]);
  assert.strictEqual(out.length, 3);
  assert.ok(out[2].w >= 32 && out[2].h >= 32);
});

test('icons packed closer than the minimum gap get no thin strips between them', () => {
  // Two tight columns as in a crowded desktop: the scenery of neighbours already touches.
  const list = [];
  for (let i = 0; i < 4; i++) list.push({ x: 12, y: 10 + i * 92, w: 76, h: 84 }, { x: 92, y: 10 + i * 92, w: 76, h: 84 });
  assert.strictEqual(WW.shapeIcons(list).length, list.length);
});

test('iconsOnly leaves out the bridges', () => {
  const list = [icon(0, 0), icon(120, 0)];
  assert.deepStrictEqual(WW.iconsOnly(WW.shapeIcons(list)), list);
});

test('with clearLabels a reported name is cut off the icon and kept as its label', () => {
  // Windows: bounds of picture and name together, the name reported separately.
  const label = { x: 0, y: 48, w: 76, h: 36 };
  const [r] = WW.shapeIcons([{ x: 0, y: 0, w: 76, h: 84, label }], { merge: false, clearLabels: true });
  assert.deepStrictEqual(r, { x: 0, y: 0, w: 76, h: 48, label });
});

test('with clearLabels a name that is not reported is assumed below the picture', () => {
  // macOS: Finder reports the picture only.
  const [r] = WW.shapeIcons([icon(100, 100)], { merge: false, clearLabels: true });
  assert.deepStrictEqual({ x: r.x, y: r.y, w: r.w, h: r.h }, { x: 100, y: 100, w: 64, h: 64 });
  assert.ok(r.label.y >= 164 && r.label.w > 64 && r.label.x < 100);
});

test('with clearLabels close icons are still joined', () => {
  const out = WW.shapeIcons([icon(0, 0), icon(120, 0)], { clearLabels: true });
  assert.strictEqual(out.length, 3);
  assert.ok(out[2].bridge);
});

test('without clearLabels a reported name changes nothing', () => {
  const list = [{ x: 0, y: 0, w: 76, h: 84, label: { x: 0, y: 48, w: 76, h: 36 } }];
  assert.deepStrictEqual(WW.shapeIcons(list, { merge: false }), [{ x: 0, y: 0, w: 76, h: 84 }]);
});
