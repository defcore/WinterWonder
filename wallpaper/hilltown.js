'use strict';
/*
 * A town of gabled houses stacked up a hillside, seen from the opposite slope. The scenes
 * "hillside" (snow) and "autumn" choose colours, trees and weather. Lights go on and off behind the
 * windows, lamps between the houses light the lower part of the walls. The hill rises where the
 * desktop icons are, and trees grow there instead of houses.
 */
(function (WW) {
  /**
   * opts: seed, walls, roofs [[lit, shaded, line]], frame (window frames), sky [top, middle,
   *       bottom], clouds (WW.speckle colours), mist [r, g, b], ground [top, bottom], stars,
   *       far (colours of the woods behind the town, far to near), roundTrees (their shape),
   *       palette and types (weights) of the trees, snow (snow on the roofs), decor (things on the
   *       window sills), weather(W, H) -> { update(dt, time), draw(ctx, alpha, night) }.
   */
  WW.HillTown = function (env, opts) {
    const o = opts;
    let W = 0, H = 0, u = 1;
    let icons = [];
    let blockers = [];
    let ridge = null;
    let items = []; // houses and trees, back to front
    let bg = null, lit = null, glow = null;
    let rooms = null;
    let stars = null;
    let weather = null;
    const forest = WW.Forest({ palette: o.palette, types: o.types, density: 1.1, size: [34, 72] });
    const smoke = WW.Smoke();
    const treeTypes = Object.entries(o.types).flatMap(([type, n]) => Array(n).fill(type));

    // ------------------------------------------------------------ layout

    /** Corners of a house. The front wall is `fw` wide, the side wall `sw`; dir -1 mirrors it. */
    function outline(h) {
      const px = (d) => h.x + h.dir * d;
      const wall = h.y - h.wh, top = wall - h.rh;
      return [[px(0), h.y], [px(0), wall], [px(h.fw / 2), top], [px(h.fw / 2 + h.sw), top], [px(h.fw + h.sw), wall], [px(h.fw + h.sw), h.y]];
    }

    function covers(h, x, y) {
      const poly = h.outline;
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    }

    function makeHouse(r, left, y, k) {
      const fw = (58 + r() * 26) * k, sw = (44 + r() * 46) * k, dir = r() < 0.5 ? 1 : -1;
      const floors = r() < 0.32 ? 3 : 2;
      const h = {
        kind: 'house', dir, x: dir > 0 ? left : left + fw + sw, y, fw, sw, wh: floors * 33 * k + 8 * k, rh: fw * (0.42 + r() * 0.16), k, floors,
        wall: WW.pick(r, o.walls), roof: WW.pick(r, o.roofs), lamp: r() < 0.5, chimney: r() < 0.7, balcony: r() < 0.3, seed: Math.floor(r() * 1e6),
        x0: left, x1: left + fw + sw, windows: [],
      };
      h.outline = outline(h);
      return h;
    }

    /** The hill without the rises under the icons: highest in the middle of the screen. */
    const hillAt = (x) => H * (0.56 - 0.2 * Math.exp(-(((x - W * 0.5) / (W * 0.24)) ** 2))) + Math.sin(x * 0.009) * 8 * u;

    /**
     * Rows of building plots from the crest down. Size and place of a plot do not depend on the
     * icons, so moving an icon changes only the houses next to it.
     */
    function layoutTown() {
      items = [];
      const crest = hillAt(W * 0.5);
      for (let y = crest + 40 * u, row = 0; y < H + 60 * u; row++) {
        const r = WW.rng(o.seed + row * 101);
        const k = u * WW.lerp(0.86, 1.3, WW.clamp((y - crest) / (H - crest), 0, 1));
        for (let x = -60 * u - r() * 90 * u; x < W + 20;) {
          const yy = y + (r() - 0.5) * 26 * k;
          const h = makeHouse(r, x, yy, k);
          const w = h.x1 - h.x0, gap = (4 + r() * 20) * k, garden = r() < 0.1;
          const box = { x: x - 4, y: yy - h.wh - h.rh, w: w + 8, h: h.wh + h.rh };
          const ground = Math.max(ridge.at(x), ridge.at(x + w)) + 12 * u;
          if (!garden && yy > ground && !blockers.some((b) => WW.overlap(box, b))) items.push(h);
          else plantTrees(h, yy);
          x += w + gap;
        }
        y += 70 * k;
      }
      // Back to front, so that each house knows which of its windows stay visible.
      items.sort((a, b) => a.y - b.y);
      for (const h of items) if (h.kind === 'house') h.windows = windowsOf(h);
    }

    /** Trees on a plot without a house, where there is ground and no icon. */
    function plantTrees(h, y) {
      const r = WW.rng(h.seed);
      for (let x = h.x0 + 10 * h.k; x < h.x1; x += (34 + r() * 30) * h.k) {
        const size = (46 + r() * 40) * h.k;
        const tree = { kind: 'tree', x, y: y + (r() - 0.5) * 16 * h.k, size, type: WW.pick(r, treeTypes), variant: Math.floor(r() * 6) };
        const area = { x: x - size * 0.35, y: tree.y - size, w: size * 0.7, h: size };
        if (tree.y > ridge.at(x) + 4 && !blockers.some((b) => WW.overlap(b, area))) items.push(tree);
      }
    }

    /** Rooms of a house: per floor one on the front and one on the side, plus the attic. */
    function windowsOf(h) {
      const r = WW.rng(h.seed);
      const k = h.k, ww = 13 * k, wh = 20 * k;
      const px = (d, w) => (h.dir > 0 ? h.x + d : h.x - d - w);
      const later = items.slice(items.indexOf(h) + 1);
      const visible = (w) => {
        if (w.x < 2 || w.x + w.w > W - 2 || w.y + w.h > H) return false;
        const pts = [[w.x - 2, w.y - 2], [w.x + w.w + 2, w.y - 2], [w.x - 2, w.y + w.h + 2], [w.x + w.w + 2, w.y + w.h + 2], [w.x + w.w / 2, w.y + w.h / 2]];
        return !later.some((q) => {
          if (q.kind === 'house') return q.x0 < w.x + w.w + 2 && q.x1 > w.x - 2 && pts.some(([x, y]) => covers(q, x, y));
          return WW.overlap({ x: q.x - q.size * 0.36, y: q.y - q.size, w: q.size * 0.72, h: q.size }, w);
        });
      };
      const out = [];
      const add = (list, arch) => out.push({ all: list.map((w) => ({ ...w, arch, cols: 2, rows: 2 })), windows: list.filter(visible).map((w) => ({ ...w, arch, cols: 2, rows: 2 })) });
      const arch = r() < 0.2;
      for (let f = 0; f < h.floors; f++) {
        const y = h.y - 8 * k - (f + 1) * 33 * k + 10 * k;
        const nf = h.fw > 72 * k ? 3 : 2, ns = Math.max(1, Math.floor(h.sw / (25 * k)));
        const spread = (n, from, width) => Array.from({ length: n }, (_, i) => ({ x: px(from + (width * (i + 0.5)) / n - ww / 2, ww), y, w: ww, h: wh }));
        add(spread(nf, 2 * k, h.fw - 4 * k), arch);
        add(spread(ns, h.fw, h.sw), false);
      }
      add([{ x: px(h.fw / 2 - 5 * k, 10 * k), y: h.y - h.wh - h.rh * 0.42, w: 10 * k, h: 13 * k }], true);
      return out;
    }

    // ------------------------------------------------------------ painting

    const poly = (c, pts) => {
      c.beginPath();
      for (const [x, y] of pts) c.lineTo(x, y);
      c.closePath();
    };

    function paintHouse(c, h) {
      const k = h.k, px = (d) => h.x + h.dir * d;
      const wall = h.y - h.wh, top = wall - h.rh;
      const [roof, roofShade, line] = h.roof;
      // Front with its gable, then the side wall in the shade.
      c.fillStyle = h.wall;
      poly(c, [[px(0), h.y + 4 * k], [px(0), wall], [px(h.fw / 2), top], [px(h.fw), wall], [px(h.fw), h.y + 4 * k]]);
      c.fill();
      const side = [[px(h.fw), h.y + 4 * k], [px(h.fw), wall], [px(h.fw + h.sw), wall], [px(h.fw + h.sw), h.y + 4 * k]];
      poly(c, side);
      c.fill();
      c.fillStyle = 'rgba(20,18,45,0.34)';
      c.fill();
      // Boards of the walls.
      c.strokeStyle = 'rgba(20,15,30,0.13)';
      c.lineWidth = 0.8;
      c.beginPath();
      for (let y = wall + 5 * k; y < h.y; y += 5 * k) {
        c.moveTo(px(0), y);
        c.lineTo(px(h.fw + h.sw), y);
      }
      c.stroke();
      const cx = px(h.fw / 2 + h.sw * 0.6);
      if (h.chimney) {
        h.smokeAt = { x: cx, y: top - 12 * k };
        c.fillStyle = '#6a4238';
        c.fillRect(cx - 4 * k, top - 10 * k, 8 * k, 22 * k);
        c.fillStyle = o.snow ? '#f4f8fd' : '#3d2a26';
        c.fillRect(cx - 5 * k, top - 12 * k, 10 * k, 3 * k);
      }
      // Roof over the side, with an overhang.
      const ov = 5 * k;
      const slope = [[px(h.fw / 2), top - 2 * k], [px(h.fw / 2 + h.sw + ov), top - 2 * k], [px(h.fw + h.sw + ov * 1.6), wall + ov], [px(h.fw + ov * 0.6), wall + ov]];
      const g = c.createLinearGradient(0, top, 0, wall + ov);
      g.addColorStop(0, roof);
      g.addColorStop(1, roofShade);
      c.fillStyle = g;
      poly(c, slope);
      c.fill();
      c.strokeStyle = line;
      c.lineWidth = 0.9;
      c.beginPath();
      for (let i = 1; i < 6; i++) {
        const f = i / 6, y = WW.lerp(top - 2 * k, wall + ov, f);
        c.moveTo(px(h.fw / 2 + (h.fw / 2) * f), y);
        c.lineTo(px(h.fw / 2 + h.sw + ov + (h.fw / 2) * f), y);
      }
      c.stroke();
      // Edge of the roof along the gable.
      c.lineCap = 'round';
      c.strokeStyle = roofShade;
      c.lineWidth = 5 * k;
      c.beginPath();
      c.moveTo(px(-ov * 0.8), wall + ov);
      c.lineTo(px(h.fw / 2), top);
      c.lineTo(px(h.fw + ov * 0.6), wall + ov);
      c.stroke();
      c.strokeStyle = roof;
      c.lineWidth = 2.6 * k;
      c.beginPath();
      c.moveTo(px(-ov * 0.8), wall + ov - 1.6 * k);
      c.lineTo(px(h.fw / 2), top - 1.6 * k);
      c.lineTo(px(h.fw + ov * 0.6), wall + ov - 1.6 * k);
      c.stroke();
      for (const room of h.windows) for (const w of room.all) WW.paintWindow(c, w, { frame: o.frame, sill: o.snow ? '#f4f8fd' : o.frame });
      if (h.balcony) {
        const y = h.y - 8 * k - 33 * k + 1 * k;
        c.strokeStyle = '#1f1c22';
        c.lineWidth = 1.2 * k;
        c.beginPath();
        c.moveTo(px(4 * k), y - 9 * k);
        c.lineTo(px(h.fw - 4 * k), y - 9 * k);
        for (let d = 4 * k; d <= h.fw - 4 * k; d += 5 * k) {
          c.moveTo(px(d), y - 9 * k);
          c.lineTo(px(d), y);
        }
        c.stroke();
        c.fillStyle = '#2b262b';
        c.fillRect(Math.min(px(2 * k), px(h.fw - 2 * k)), y, h.fw - 4 * k, 2.4 * k);
      }
      if (!o.snow && h.lamp) {
        // Ivy with turned leaves climbs up the corner.
        const r = WW.rng(h.seed + 3);
        for (let i = 0; i < 46; i++) {
          const f = r();
          c.fillStyle = WW.pick(r, ['#8f2a22', '#a93420', '#c8511f', '#6f2320']);
          c.beginPath();
          c.arc(px(r() * 16 * k * (1.2 - f)), h.y - f * h.wh * 0.95, (2 + r() * 2.4) * k, 0, Math.PI * 2);
          c.fill();
        }
      }
      // Snow or shrubs at the foot of the house.
      const r = WW.rng(h.seed + 9);
      for (let x = h.x0 - 6 * k; x < h.x1 + 6 * k; x += 9 * k) {
        c.fillStyle = o.snow ? '#e6edf7' : WW.pick(r, ['#5a5a34', '#8a4a22', '#a35a26', '#6d3322']);
        c.beginPath();
        c.ellipse(x, h.y + 3 * k, 10 * k, (5 + r() * 5) * k, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, H * 0.7);
      o.sky.forEach((col, i) => g.addColorStop(i / (o.sky.length - 1), col));
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      if (o.clouds) WW.speckle(c, W, H * 0.6, 12, { ...o.clouds, count: 5 });
      // Woods in the mist behind the town.
      const r = WW.rng(o.seed + 5);
      o.far.forEach((shade, i) => {
        const lift = (o.far.length - i) * 34 * u;
        const foot = (x) => Math.min(ridge.at(x), H * 0.62) - lift;
        c.fillStyle = shade;
        c.beginPath();
        c.moveTo(-40, H);
        for (let x = -40; x <= W + 40; x += 8) c.lineTo(x, foot(x) + 14 * u);
        c.lineTo(W + 40, H);
        c.fill();
        c.beginPath();
        for (let x = -30; x < W + 30; x += (9 + r() * 12) * u) {
          const y = foot(x) + r() * 26 * u, s = (50 + r() * 62) * u;
          if (o.roundTrees) {
            c.moveTo(x + s * 0.24, y - s * 0.3);
            c.ellipse(x, y - s * 0.3, s * 0.24, s * 0.4, 0, 0, Math.PI * 2);
          } else {
            c.moveTo(x, y - s);
            c.lineTo(x - s * 0.19, y + s * 0.4);
            c.lineTo(x + s * 0.19, y + s * 0.4);
          }
        }
        c.fill();
        // Mist between the rows of trees.
        const mg = c.createLinearGradient(0, H * 0.2, 0, H * 0.62);
        mg.addColorStop(0, `rgba(${o.mist},0)`);
        mg.addColorStop(1, `rgba(${o.mist},0.35)`);
        c.fillStyle = mg;
        c.fillRect(0, 0, W, H);
      });
      const tg = c.createLinearGradient(0, H * 0.3, 0, H);
      o.ground.forEach((col, i) => tg.addColorStop(i, col));
      c.fillStyle = tg;
      ridge.path(c, H + 10);
      c.fill();
      c.save();
      c.clip();
      WW.speckle(c, W, H, 19, o.snow ? { dark: [110, 135, 180, 0.08], light: [255, 255, 255, 0.6] } : { dark: [40, 25, 15, 0.16], light: [215, 130, 50, 0.16], count: 2 });
      c.restore();
      for (const it of items) {
        if (it.kind === 'house') paintHouse(c, it);
        else forest.drawTree(c, { tree: it, scale: 1 }, o.palette, env.dpr);
      }
    }

    /** Lamp light: painted back to front, each house covers the light of the lamps behind it. */
    function paintLight() {
      const mask = WW.layer(W, H, env.dpr);
      glow = WW.layer(W, H, Math.max(1, env.dpr / 2)); // soft anyway
      const c = mask.ctx, gc = glow.ctx;
      const cut = (path, a) => {
        for (const q of [c, gc]) {
          q.globalCompositeOperation = 'destination-out';
          q.fillStyle = `rgba(0,0,0,${a})`;
          path(q);
          q.fill();
          q.globalCompositeOperation = 'source-over';
        }
      };
      for (const it of items) {
        if (it.kind === 'tree') {
          cut((q) => {
            q.beginPath();
            q.moveTo(it.x, it.y - it.size);
            q.lineTo(it.x - it.size * 0.26, it.y);
            q.lineTo(it.x + it.size * 0.26, it.y);
          }, 0.6);
          continue;
        }
        cut((q) => poly(q, it.outline), 0.94);
        if (!it.lamp) continue;
        const cx = (it.x0 + it.x1) / 2, R = 96 * it.k;
        c.fillStyle = WW.radial(c, cx, it.y + 2 * it.k, R, [0, 0, 0, 1], R * 0.1);
        c.fillRect(cx - R, it.y - R, R * 2, R * 2);
        gc.fillStyle = WW.radial(gc, cx, it.y, R * 0.95, [255, 176, 84, 0.42]);
        gc.fillRect(cx - R, it.y - R, R * 2, R * 2);
      }
      // No light inside the woods around the icons.
      c.globalCompositeOperation = gc.globalCompositeOperation = 'destination-out';
      for (const b of blockers) for (const q of [c, gc]) {
        const x = b.x + b.w / 2, y = b.y + b.h / 2, R = Math.max(b.w, b.h) * 0.75;
        q.fillStyle = WW.radial(q, x, y, R, [0, 0, 0, 1], R * 0.5);
        q.fillRect(x - R, y - R, R * 2, R * 2);
      }
      lit = WW.relight(bg, mask, env.dpr, [255, 190, 112]);
    }

    // ------------------------------------------------------------ scene

    function layout() {
      blockers = forest.blockers(4);
      ridge = WW.Ridge(W, hillAt, blockers);
      layoutTown();
      paintBackground();
      paintLight();
      const specs = items.flatMap((h) => h.windows || []);
      rooms = WW.Rooms(specs, { W, H, dpr: env.dpr, previous: rooms, share: 0.6, decor: o.decor });
      stars = o.stars ? WW.Stars(W, H * 0.8, (x) => Math.min(ridge.at(x), H * 0.62) - 150 * u) : null;
    }

    return {
      ground: () => bg,

      resize(w, h) {
        // The engine passes the icons right after the size; the town is laid out then.
        W = w; H = h;
        u = WW.clamp(H / 900, 0.5, 1.7);
        weather = o.weather(W, H);
      },

      icons(list) {
        icons = list;
        forest.setIcons(list);
        layout();
      },

      lights(time, level) {
        const c = env.ctx;
        if (stars) stars.draw(c, time, level * 0.8);
        c.globalAlpha = level;
        c.drawImage(lit.canvas, 0, 0, W, H);
        c.globalAlpha = level * (0.92 + 0.08 * Math.sin(time * 0.9));
        c.drawImage(glow.canvas, 0, 0, W, H);
        c.globalAlpha = 1;
        rooms.draw(c, time, level);
        WW.besideLabels(c, W, H, icons, () => weather.draw(c, 0.7 * level, true));
      },

      frame(dt, time) {
        const c = env.ctx;
        const level = env.light ? env.light.level : 0;
        forest.update(dt);
        rooms.update(dt);
        weather.update(dt, time);
        smoke.update(dt, items.filter((h) => h.smokeAt && h.seed % 3 === 0).map((h) => h.smokeAt));
        c.drawImage(bg.canvas, 0, 0, W, H);
        if (level < 0.98) rooms.draw(c, time, 0.85);
        for (const it of forest.items().sort((a, b) => a.y - b.y)) forest.drawTree(c, it, o.palette, env.dpr);
        smoke.draw(c);
        weather.draw(c, 0.85, false);
      },
    };
  };
})(window.WW);
