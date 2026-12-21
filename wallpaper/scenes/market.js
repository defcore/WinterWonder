'use strict';
/*
 * Christmas market seen from above. Every desktop icon becomes a wooden stall with a striped,
 * snowy roof and a counter full of goods. The largest free area is the market square with a big
 * Christmas tree and a turning carousel; visitors stroll between the stalls, some with steaming
 * mugs. With the time of day the light strings, stalls, tree and carousel start to glow.
 */
(function (WW) {
  const LIGHTS = ['#ffd166', '#ff8fa3', '#fff3b0', '#9bf6ff', '#ffadad'];
  const ROOFS = [['#c1121f', '#f8f4ec'], ['#2b9348', '#f8f4ec'], ['#c1121f', '#2b9348'], ['#1d4e89', '#f8f4ec'], ['#9d4edd', '#f8f4ec']];
  const GOODS = ['#e63946', '#f4a261', '#ffd166', '#a0522d', '#2a9d8f', '#ffffff', '#8338ec', '#c68b59'];

  WW.scene('market', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let square = null;
    let stalls = new Map();
    let blockers = [];
    let visitors = null;
    let steam = [];
    let tree = null;
    let carousel = null;
    let lamps = [];
    let clock = 0;
    const forest = WW.Forest({ palette: 'day', types: { spruce: 3, fir: 2 } });
    const rand = Math.random;

    // ------------------------------------------------------------ layout

    function keyOf(r) {
      return `${Math.round(r.x / 6)},${Math.round(r.y / 6)}`;
    }

    function makeStalls(list) {
      const next = new Map();
      for (const icon of list) {
        const key = keyOf(icon);
        const old = stalls.get(key);
        if (old) {
          next.set(key, old);
          continue;
        }
        const r = WW.rng(WW.hash(key));
        const w = WW.clamp(icon.w * 1.05, 60, 92), d = 34;
        const cx = icon.x + icon.w / 2, cy = icon.y + icon.h * 0.62;
        const goods = [];
        for (let i = 0; i < 9; i++) goods.push(WW.pick(r, GOODS));
        next.set(key, { x: cx - w / 2, y: cy - d / 2, w, d, roof: WW.pick(r, ROOFS), goods, born: clock, ph: r() * 10 });
      }
      stalls = next;
      blockers = [...stalls.values()].map((s) => ({ x: s.x - 14, y: s.y - 14, w: s.w + 28, h: s.d + 40 }));
    }

    const findSquare = () => WW.largestEllipse(W, H, blockers, { aspect: 1.7, max: Math.min(W / 4.4, H / 3.2) });

    function placeSquare() {
      square = findSquare();
      const big = square.ry > 90;
      tree = { item: { tree: { x: square.cx - (big ? square.rx * 0.35 : 0), y: square.cy + 40, size: big ? 150 : 110, type: 'spruce', variant: 3 }, scale: 1, y: square.cy + 40 } };
      carousel = big ? { x: square.cx + square.rx * 0.38, y: square.cy, r: Math.min(56, square.ry * 0.5) } : null;
      lamps = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.3;
        const x = square.cx + Math.cos(a) * square.rx * 0.98, y = square.cy + Math.sin(a) * square.ry * 0.98;
        if (x > 10 && x < W - 10 && y > 30 && y < H - 10) lamps.push({ x, y });
      }
    }

    /** On the square or in front of a stall, and not inside anything. */
    const walkable = (x, y) => !blockers.some((b) => WW.inside(b, x, y))
      && (((x - square.cx) / square.rx) ** 2 + ((y - square.cy) / square.ry) ** 2 < 1.1
        || [...stalls.values()].some((s) => x > s.x - 30 && x < s.x + s.w + 30 && y > s.y + s.d + 20 && y < s.y + s.d + 90))
      && !(carousel && Math.hypot(x - carousel.x, y - carousel.y) < carousel.r + 14)
      && Math.hypot(x - tree.item.tree.x, (y - tree.item.tree.y) * 1.6) > 50;

    function makeVisitors() {
      const n = Math.round(WW.clamp(W / 70, 10, 26));
      visitors = WW.Wanderers(n, () => {
        const p = WW.person();
        if (rand() < 0.35) p.carry = '#c1121f';
        return { p };
      }, { area: walkable, speed: [10, 20], pause: [2, 7], W, H });
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#f4f7fb');
      g.addColorStop(1, '#e3eaf4');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 13, { dark: [110, 135, 180, 0.06], light: [255, 255, 255, 0.6] });
      // The square: trodden snow over cobbles.
      c.save();
      c.beginPath();
      c.ellipse(square.cx, square.cy, square.rx, square.ry, 0, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = '#dde2ea';
      c.fillRect(0, 0, W, H);
      const r = WW.rng(9);
      for (let y = square.cy - square.ry; y < square.cy + square.ry; y += 9) {
        for (let x = square.cx - square.rx + ((y / 9) % 2) * 6; x < square.cx + square.rx; x += 12) {
          c.fillStyle = `rgba(${150 + r() * 30 | 0},${150 + r() * 30 | 0},${165 + r() * 30 | 0},${0.1 + r() * 0.25})`;
          c.beginPath();
          c.ellipse(x, y, 5, 3.4, 0, 0, Math.PI * 2);
          c.fill();
        }
      }
      // Fresh snow lies thicker towards the edge of the square.
      const eg = c.createRadialGradient(square.cx, square.cy, square.ry * 0.5, square.cx, square.cy, square.rx);
      eg.addColorStop(0, 'rgba(245,248,252,0.15)');
      eg.addColorStop(1, 'rgba(245,248,252,0.95)');
      c.fillStyle = eg;
      c.fillRect(0, 0, W, H);
      c.restore();
    }

    // ------------------------------------------------------------ stalls

    function drawStall(ctx, s, time) {
      const k = WW.clamp((clock - s.born) / 0.6, 0, 1);
      if (k <= 0) return;
      const { x, y, w, d } = s;
      ctx.save();
      ctx.translate(x + w / 2, y + d);
      ctx.scale(WW.smooth(k), WW.smooth(k));
      ctx.translate(-(x + w / 2), -(y + d));
      // Shadow and the front of the stall (seen a little from the south).
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.fillRect(x + 6, y + 6, w, d + 14);
      ctx.fillStyle = '#8b5a3c';
      ctx.fillRect(x, y + d, w, 16);
      ctx.fillStyle = '#6b4226';
      for (let i = 1; i < 6; i++) ctx.fillRect(x + (w * i) / 6, y + d, 1, 16);
      // Counter with goods.
      ctx.fillStyle = '#c89f6b';
      ctx.fillRect(x - 2, y + d + 6, w + 4, 4);
      for (let i = 0; i < s.goods.length; i++) {
        ctx.fillStyle = s.goods[i];
        const gx = x + 5 + ((w - 10) * i) / (s.goods.length - 1);
        ctx.beginPath();
        ctx.arc(gx, y + d + 5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Gingerbread hearts hanging from the eaves.
      for (let i = 0; i < 4; i++) {
        const hx = x + 8 + ((w - 16) * i) / 3, hy = y + d + 1.5 + Math.sin(time * 2 + i + s.ph) * 0.6;
        ctx.fillStyle = '#a0522d';
        ctx.beginPath();
        ctx.arc(hx - 1.2, hy, 1.6, 0, Math.PI * 2);
        ctx.arc(hx + 1.2, hy, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(hx - 2.8, hy + 0.5);
        ctx.lineTo(hx, hy + 3.5);
        ctx.lineTo(hx + 2.8, hy + 0.5);
        ctx.fill();
      }
      // Striped roof with snow on the upper half and a scalloped valance.
      const stripes = Math.max(5, Math.round(w / 11));
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = s.roof[i % 2];
        ctx.fillRect(x - 3 + ((w + 6) * i) / stripes, y - 2, (w + 6) / stripes + 0.5, d + 2);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x - 3, y + d / 2, w + 6, d / 2);
      ctx.fillStyle = 'rgba(252,253,255,0.95)';
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 2);
      ctx.lineTo(x + w + 3, y - 2);
      ctx.lineTo(x + w + 3, y + d * 0.35);
      for (let i = 8; i >= 0; i--) ctx.lineTo(x - 3 + ((w + 6) * i) / 8, y + d * (0.3 + 0.12 * ((i * 7) % 3) / 2));
      ctx.fill();
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = s.roof[i % 2];
        ctx.beginPath();
        ctx.arc(x - 3 + ((w + 6) * (i + 0.5)) / stripes, y + d, (w + 6) / stripes / 2, 0, Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawStallLights(ctx, s, time, level) {
      const { x, y, w, d } = s;
      WW.glow(ctx, x + w / 2, y + d + 18, w * 0.8, [255, 190, 110], 0.35 * level);
      const n = Math.round(w / 7);
      for (let i = 0; i <= n; i++) {
        const lx = x - 2 + ((w + 4) * i) / n;
        const on = 0.6 + 0.4 * Math.sin(time * 2.2 + i * 1.9 + s.ph);
        const c = LIGHTS[i % LIGHTS.length];
        WW.glow(ctx, lx, y + d + 4, 4.5, [1, 3, 5].map((j) => parseInt(c.slice(j, j + 2), 16)), 0.7 * on * level);
      }
    }

    // ------------------------------------------------------------ tree and carousel

    function drawTree(ctx, time) {
      forest.drawShadow(ctx, tree.item, 'day', env.dpr);
      forest.drawTree(ctx, tree.item, 'day', env.dpr);
      treeLights(ctx, time, 0.35);
    }

    function treeLights(ctx, time, level) {
      const t = tree.item.tree;
      if (level > 0.4) WW.glow(ctx, t.x, t.y - 40, 130, [255, 200, 120], 0.2 * level);
      for (let row = 0; row < 6; row++) {
        const fy = 0.2 + row * 0.12, half = t.size * 0.34 * (1 - fy);
        for (let i = 0; i < 7; i++) {
          const x = t.x - half + (2 * half * (i + 0.5)) / 7, y = t.y - t.size * fy + Math.sin(i) * 2;
          const on = 0.5 + 0.5 * Math.sin(time * 2 + row * 1.3 + i * 2.1);
          ctx.fillStyle = LIGHTS[(row + i) % LIGHTS.length];
          ctx.globalAlpha = 0.35 * on * level;
          ctx.beginPath();
          ctx.arc(x, y, 3 + 3 * level, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = (0.6 + 0.4 * on) * Math.min(1, 0.5 + level);
          ctx.beginPath();
          ctx.arc(x, y, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      WW.glow(ctx, t.x, t.y - t.size, 24, [255, 230, 140], 0.7 * level);
      ctx.fillStyle = '#ffe58a';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 2.6 : 6;
        ctx.lineTo(t.x + Math.cos(a) * r, t.y - t.size + Math.sin(a) * r);
      }
      ctx.fill();
    }

    function drawCarousel(ctx, time) {
      const { x, y, r } = carousel;
      const turn = time * 0.5;
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 10, y + 10, r + 8, (r + 8) * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      // Wooden platform with horses going round.
      ctx.fillStyle = '#b08455';
      ctx.beginPath();
      ctx.arc(x, y, r + 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8b5a3c';
      ctx.lineWidth = 1;
      for (let i = 0; i < 16; i++) {
        const a = turn + (i / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12);
        ctx.lineTo(x + Math.cos(a) * (r + 8), y + Math.sin(a) * (r + 8));
        ctx.stroke();
      }
      for (let i = 0; i < 8; i++) {
        const a = turn + (i / 8) * Math.PI * 2, bob = Math.sin(time * 3 + i * 2) * 1.2;
        const hx = x + Math.cos(a) * (r + 2), hy = y + Math.sin(a) * (r + 2);
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = i % 2 ? '#fdf6e3' : '#3d2b1f';
        ctx.beginPath();
        ctx.ellipse(0, 0, 6.5 + bob * 0.3, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(6.5, 0, 2.6, 1.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = WW.JACKETS[i % WW.JACKETS.length];
        ctx.beginPath();
        ctx.arc(-1, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Canopy: red and white sectors with a gold rim and a scalloped edge.
      for (let i = 0; i < 12; i++) {
        const a0 = turn + (i / 12) * Math.PI * 2, a1 = turn + ((i + 1) / 12) * Math.PI * 2;
        ctx.fillStyle = i % 2 ? '#f8f4ec' : '#c1121f';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, r - 6, a0, a1);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + Math.cos((a0 + a1) / 2) * (r - 6), y + Math.sin((a0 + a1) / 2) * (r - 6), 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#e9c46a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r - 6, 0, Math.PI * 2);
      ctx.stroke();
      // Snow on the upper left of the canopy, light from the upper left.
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e9c46a';
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    function carouselLights(ctx, time, level) {
      const { x, y, r } = carousel;
      WW.glow(ctx, x, y, r * 2, [255, 200, 130], 0.25 * level);
      for (let i = 0; i < 24; i++) {
        const a = time * 0.5 + (i / 24) * Math.PI * 2;
        const on = 0.6 + 0.4 * Math.sin(time * 4 + i);
        WW.glow(ctx, x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6), 4, [255, 225, 150], 0.9 * on * level);
      }
    }

    // ------------------------------------------------------------ scene

    function layout() {
      placeSquare();
      paintBackground();
      makeVisitors();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        layout();
      },

      icons(list) {
        makeStalls(WW.iconsOnly(list));
        // Visitors keep strolling unless the square has to move.
        if (!WW.sameEllipse(findSquare(), square)) layout();
      },

      lights(time, level) {
        const ctx = env.ctx;
        for (const l of lamps) {
          WW.glow(ctx, l.x, l.y - 4, 60, [255, 205, 130], 0.4 * level);
          WW.glow(ctx, l.x, l.y - 19, 8, [255, 235, 180], 0.9 * level);
        }
        for (const s of stalls.values()) drawStallLights(ctx, s, time, level);
        treeLights(ctx, time, level);
        if (carousel) carouselLights(ctx, time, level);
        for (const v of visitors.list) if (v.p.carry) WW.glow(ctx, v.x + 2.6 * v.dir, v.y - 8, 10, [255, 190, 120], 0.25 * level);
      },

      frame(dt, time) {
        const ctx = env.ctx;
        clock += dt;
        visitors.update(dt);
        for (const v of visitors.list) {
          if (v.p.carry && rand() < dt * 1.5) steam.push({ x: v.x + 2.6 * v.dir, y: v.y - 10, age: 0, vx: (rand() - 0.5) * 4 });
        }
        for (const p of steam) {
          p.age += dt;
          p.y -= 7 * dt;
          p.x += p.vx * dt;
        }
        steam = steam.filter((p) => p.age < 1.8);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        const items = [];
        for (const s of stalls.values()) items.push({ y: s.y + s.d + 16, draw: () => drawStall(ctx, s, time) });
        for (const v of visitors.list) items.push({ y: v.y, draw: () => WW.scaled(ctx, v.x, v.y, 1.2, () => WW.drawWalker(ctx, v.x, v.y, v.p, time, { moving: v.moving, phase: v.t, dir: v.dir })) });
        items.push({ y: tree.item.y, draw: () => drawTree(ctx, time) });
        if (carousel) items.push({ y: carousel.y, draw: () => drawCarousel(ctx, time) });
        for (const l of lamps) {
          items.push({
            y: l.y,
            draw: () => {
              ctx.fillStyle = 'rgba(70,95,140,0.3)';
              ctx.fillRect(l.x, l.y - 1, 14, 2);
              ctx.fillStyle = '#1f2a24';
              ctx.fillRect(l.x - 1, l.y - 18, 2, 18);
              ctx.fillStyle = '#ffe1a0';
              ctx.fillRect(l.x - 2.5, l.y - 22, 5, 5);
            },
          });
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        for (const p of steam) {
          ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - p.age / 1.8)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.2 + p.age * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  });
})(window.WW);
