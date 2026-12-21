'use strict';
/*
 * Christmas village seen from above. Every desktop icon becomes a snowed-in house with a smoking
 * chimney, surrounded by trees with fairy lights. A road winds through the free part of the
 * screen with street lamps; people walk along it and a reindeer sleigh passes now and then.
 * With the time of day the village gets dark and windows, lamps and fairy lights glow.
 */
(function (WW) {
  const LIGHTS = ['#ff5d5d', '#ffd166', '#7bdff2', '#b9fbc0', '#f7aef8', '#fff3b0'];

  WW.scene('village', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let road = null;
    let houses = [];
    let smoke = [];
    let walkers = [];
    let sleigh = null;
    let nextSleigh = 6;
    let blockers = [];
    const forest = WW.Forest({
      palette: 'day', density: 0.75, lights: 0.55, size: [26, 54], pad: 26, clearing: true,
      types: { spruce: 5, fir: 4, pine: 1, snowy: 1, birch: 1 },
    });
    const rand = Math.random;

    // ------------------------------------------------------------ road

    function roadY(x) {
      return road.y + Math.sin(x * road.f + road.p) * road.a + Math.sin(x * road.f * 2.3 + 1) * road.a * 0.3;
    }

    function chooseRoad() {
      let best = null;
      for (let i = 0; i <= 20; i++) {
        const y = H * (0.3 + 0.5 * (i / 20));
        let cost = 0;
        for (const b of blockers) if (b.y < y + 50 && b.y + b.h > y - 50) cost += b.w;
        cost += Math.abs(y - H * 0.58) * 0.5;
        if (!best || cost < best.cost) best = { y, cost };
      }
      return { y: best.y, a: Math.min(40, H * 0.04), f: (Math.PI * 2) / (W * 0.9), p: 0.6 };
    }

    function lamps() {
      const out = [];
      for (let x = 80, i = 0; x < W; x += 170, i++) {
        const side = i % 2 ? 1 : -1;
        const lx = x, ly = roadY(x) + side * 26;
        if (blockers.some((b) => WW.inside(b, lx, ly))) continue;
        out.push({ x: lx, y: ly });
      }
      return out;
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#f5f8fc');
      g.addColorStop(1, '#e6edf6');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 3, { dark: [110, 135, 180, 0.06], light: [255, 255, 255, 0.6] });
      // The road: trodden snow with sledge runner grooves.
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const path = (off) => {
        c.beginPath();
        for (let x = -20; x <= W + 20; x += 8) {
          const y = roadY(x) + off;
          if (x === -20) c.moveTo(x, y); else c.lineTo(x, y);
        }
      };
      path(0);
      c.strokeStyle = 'rgba(150,170,205,0.35)';
      c.lineWidth = 40;
      c.stroke();
      path(0);
      c.strokeStyle = '#dbe3ee';
      c.lineWidth = 32;
      c.stroke();
      c.lineWidth = 1.4;
      c.strokeStyle = 'rgba(140,160,195,0.6)';
      for (const off of [-8, -4, 5, 9]) {
        path(off);
        c.stroke();
      }
    }

    // ------------------------------------------------------------ houses

    const ROOFS = [['#e9eff9', '#a9b8d2'], ['#e4ebf7', '#9fb0cd'], ['#f0f4fb', '#b2c0d8']];
    const WALLS = ['#7a4632', '#8b5a3c', '#6d3f3a', '#9a6a46', '#5d4a63'];

    function makeHouses(list) {
      houses = list.map((icon) => {
        const r = WW.rng(WW.hash(`${Math.round(icon.x / 6)},${Math.round(icon.y / 6)}`));
        const w = Math.min(70, icon.w * (0.7 + r() * 0.2)), h = Math.min(44, icon.h * 0.42);
        const cx = icon.x + icon.w / 2 + (r() - 0.5) * 8, cy = icon.y + icon.h * 0.55;
        return {
          x: cx - w / 2, y: cy - h / 2, w, h,
          roof: WW.pick(r, ROOFS), wall: WW.pick(r, WALLS),
          chimney: { x: cx + (r() - 0.5) * w * 0.5, y: cy - h * 0.25 },
          windows: 2 + Math.floor(r() * 2), flicker: r() * 10, wreath: r() < 0.6,
        };
      });
    }

    /** Night only: light falling out of the windows onto the snow, and the lit windows. */
    function drawHouseLights(ctx, hs, time, level) {
      const fl = 0.9 + 0.1 * Math.sin(time * 3 + hs.flicker);
      WW.glow(ctx, hs.x + hs.w / 2, hs.y + hs.h + 12, hs.w * 1.1, [255, 190, 110], 0.3 * fl * level);
      for (let i = 0; i < hs.windows; i++) {
        const wx = x0(hs, i);
        const on = 0.8 + 0.2 * Math.sin(time * 2 + hs.flicker + i);
        ctx.fillStyle = `rgba(255,${200 + 30 * on | 0},120,${on * level})`;
        ctx.fillRect(wx, hs.y + hs.h + 2.5, 7, 5.5);
      }
      for (let i = 0; i <= 10; i++) {
        const lx = hs.x - 2 + ((hs.w + 4) * i) / 10;
        const on = 0.5 + 0.5 * Math.sin(time * 2.5 + i * 1.7 + hs.flicker);
        WW.glow(ctx, lx, hs.y + hs.h + 1.5, 5, hexRgb(LIGHTS[i % LIGHTS.length]), 0.5 * on * level);
      }
    }

    const x0 = (hs, i) => hs.x + ((i + 0.5) * hs.w) / hs.windows - 3.5;
    const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

    function drawHouse(ctx, hs, time) {
      const { x, y, w, h } = hs;
      // Shadow
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.fillRect(x + 6, y + 6, w, h + 10);
      // Front wall (seen a little from the south) with lit windows.
      ctx.fillStyle = hs.wall;
      ctx.fillRect(x, y + h, w, 10);
      for (let i = 0; i < hs.windows; i++) {
        // Window frames by day; the night pass lights them up.
        ctx.fillStyle = '#f3e7cf';
        ctx.fillRect(x0(hs, i) - 1, y + h + 1.5, 9, 7.5);
        ctx.fillStyle = '#5d6b80';
        ctx.fillRect(x0(hs, i), y + h + 2.5, 7, 5.5);
      }
      if (hs.wreath) {
        ctx.strokeStyle = '#2f8f4e';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h + 5, 2.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#e63946';
        ctx.fillRect(x + w / 2 - 0.8, y + h + 6.5, 1.6, 1.6);
      }
      // Roof: snowy, ridge along the middle, lit side up.
      ctx.fillStyle = hs.roof[0];
      ctx.fillRect(x - 3, y - 2, w + 6, h / 2 + 2);
      ctx.fillStyle = hs.roof[1];
      ctx.fillRect(x - 3, y + h / 2, w + 6, h / 2 + 2);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(x - 3, y + h / 2 - 1, w + 6, 1.5);
      // Fairy lights along the eaves.
      for (let i = 0; i <= 10; i++) {
        const lx = x - 2 + ((w + 4) * i) / 10;
        const on = 0.5 + 0.5 * Math.sin(time * 2.5 + i * 1.7 + hs.flicker);
        ctx.fillStyle = LIGHTS[i % LIGHTS.length];
        ctx.globalAlpha = 0.5 + 0.3 * on;
        ctx.beginPath();
        ctx.arc(lx, y + h + 1.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // Chimney
      const c = hs.chimney;
      ctx.fillStyle = '#5a3a32';
      ctx.fillRect(c.x - 4, c.y - 6, 8, 9);
      ctx.fillStyle = '#eef3fb';
      ctx.fillRect(c.x - 4.5, c.y - 7, 9, 2.5);
      ctx.fillStyle = '#1a1a22';
      ctx.fillRect(c.x - 2.5, c.y - 4.5, 5, 4);
    }

    // ------------------------------------------------------------ movers

    function makeWalkers() {
      walkers = [];
      const n = Math.round(WW.clamp(W / 260, 3, 8));
      for (let i = 0; i < n; i++) {
        walkers.push({ p: WW.person(), x: rand() * W, dir: rand() < 0.5 ? -1 : 1, speed: 10 + rand() * 12, lane: (rand() - 0.5) * 20, lantern: rand() < 0.5, t: rand() * 10 });
      }
    }

    function drawWalker(ctx, w, time) {
      const x = w.x, y = roadY(x) + w.lane;
      const step = Math.sin(time * 6 + w.t) * 1.2;
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 1, 4.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d2233';
      ctx.fillRect(x - 2 + step * 0.4, y - 4, 1.6, 4);
      ctx.fillRect(x + 0.4 - step * 0.4, y - 4, 1.6, 4);
      ctx.fillStyle = w.p.jacket;
      ctx.beginPath();
      ctx.ellipse(x, y - 6.5, 3.3, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8c4a2';
      ctx.beginPath();
      ctx.arc(x, y - 11, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = w.p.hat;
      ctx.beginPath();
      ctx.arc(x, y - 11.6, 2.2, Math.PI, 0);
      ctx.fill();
      if (w.lantern) {
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(x + 4 * w.dir - 1, y - 6, 2.4, 3);
      }
    }

    function drawSleigh(ctx, s, time) {
      const x = s.x, y = roadY(x);
      const d = s.dir;
      const ang = Math.atan2(roadY(x + d * 4) - y, d * 4);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      // Shadow
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.fillRect(-26, -6, 80, 14);
      // Sleigh body (behind the reindeer).
      ctx.fillStyle = '#c1121f';
      ctx.beginPath();
      ctx.roundRect(-26, -8, 24, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-26, -8, 24, 2);
      ctx.fillRect(-26, 6, 24, 2);
      // Presents in the back.
      ctx.fillStyle = '#2a9d8f';
      ctx.fillRect(-23, -4, 6, 6);
      ctx.fillStyle = '#f4a261';
      ctx.fillRect(-16, -5, 5, 5);
      // Driver
      ctx.fillStyle = '#d62828';
      ctx.beginPath();
      ctx.arc(-7, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-7, 0, 1.6, 0, Math.PI * 2);
      ctx.fill();
      // Reins and two pairs of reindeer.
      ctx.strokeStyle = 'rgba(70,40,20,0.8)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-3, -2);
      ctx.lineTo(36, -4);
      ctx.moveTo(-3, 2);
      ctx.lineTo(36, 4);
      ctx.stroke();
      for (let i = 0; i < 2; i++) {
        for (const side of [-4.5, 4.5]) {
          const rx = 10 + i * 16, gallop = Math.sin(time * 10 + i + side) * 1.2;
          ctx.fillStyle = '#7b4b2a';
          ctx.beginPath();
          ctx.ellipse(rx + gallop, side, 6.5, 2.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(rx + 7 + gallop, side, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#d9b38c';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(rx + 6 + gallop, side - 1);
          ctx.lineTo(rx + 4 + gallop, side - 4);
          ctx.moveTo(rx + 6 + gallop, side + 1);
          ctx.lineTo(rx + 4 + gallop, side + 4);
          ctx.stroke();
        }
      }
      // Red nose in front.
      ctx.fillStyle = '#ff3b3b';
      ctx.beginPath();
      ctx.arc(35, -4.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ------------------------------------------------------------ scene

    let lampList = [];
    let bigTree = null;
    let lastTrees = [];
    let lastTime = 0;

    /** The village Christmas tree: on the free spot next to the road furthest from the houses. */
    function placeBigTree() {
      let best = null;
      for (let i = 1; i < 16; i++) {
        const x = W * (i / 16);
        for (const side of [-1, 1]) {
          const y = side < 0 ? roadY(x) - 45 : roadY(x) + 155;
          if (y < 120 || y > H - 40) continue;
          let d = Math.min(x, W - x);
          for (const b of blockers) {
            const dx = Math.max(b.x - x, 0, x - b.x - b.w), dy = Math.max(b.y - y, 0, y - b.y - b.h);
            d = Math.min(d, Math.hypot(dx, dy));
          }
          if (!best || d > best.d) best = { x, y, d };
        }
      }
      bigTree = best && best.d > 70
        ? { item: { tree: { x: best.x, y: best.y, size: 120, type: 'spruce', variant: 2, light: true, lightSeed: 77 }, scale: 1, y: best.y } }
        : null;
    }

    function drawBigTree(ctx, time) {
      const t = bigTree.item.tree;
      forest.drawShadow(ctx, bigTree.item, 'day', env.dpr);
      forest.drawTree(ctx, bigTree.item, 'day', env.dpr);
      drawBigTreeLights(ctx, time, 0.35);
    }

    function drawBigTreeLights(ctx, time, level) {
      const t = bigTree.item.tree;
      if (level > 0.4) WW.glow(ctx, t.x, t.y - 40, 120, [255, 200, 120], 0.22 * level);
      // Light strings in rows around the tree.
      for (let row = 0; row < 6; row++) {
        const fy = 0.2 + row * 0.12, half = t.size * 0.34 * (1 - fy);
        for (let i = 0; i < 7; i++) {
          const x = t.x - half + (2 * half * (i + 0.5)) / 7, y = t.y - t.size * fy + Math.sin(i) * 2;
          const on = 0.5 + 0.5 * Math.sin(time * 2 + row * 1.3 + i * 2.1);
          ctx.globalAlpha = 0.35 * on * level;
          ctx.fillStyle = LIGHTS[(row + i) % LIGHTS.length];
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
      const pulse = 0.8 + 0.2 * Math.sin(time * 2);
      WW.glow(ctx, t.x, t.y - t.size, 26, [255, 230, 140], 0.7 * pulse * level);
      ctx.fillStyle = '#ffe58a';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 2.6 : 6;
        ctx.lineTo(t.x + Math.cos(a) * r, t.y - t.size * 1.0 + Math.sin(a) * r);
      }
      ctx.fill();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        blockers = forest.blockers(10);
        road = chooseRoad();
        paintBackground();
        lampList = lamps();
        placeBigTree();
        makeWalkers();
      },

      icons(list) {
        forest.setIcons(list);
        blockers = forest.blockers(10);
        makeHouses(WW.iconsOnly(list));
        const next = chooseRoad();
        if (!road || Math.abs(next.y - road.y) > 40) {
          road = next;
          paintBackground();
          lampList = lamps();
        }
        placeBigTree();
      },

      lights(time, level) {
        const ctx = env.ctx;
        for (const l of lampList) {
          WW.glow(ctx, l.x, l.y - 4, 60, [255, 205, 130], 0.4 * level);
          WW.glow(ctx, l.x, l.y - 17, 8, [255, 235, 180], 0.9 * level);
        }
        for (const hs of houses) drawHouseLights(ctx, hs, time, level);
        for (const it of lastTrees) forest.drawLights(ctx, it, time, LIGHTS, level);
        if (bigTree) drawBigTreeLights(ctx, time, level);
        for (const w of walkers) {
          if (w.lantern) WW.glow(ctx, w.x + 4 * w.dir, roadY(w.x) + w.lane - 5, 28, [255, 200, 120], 0.45 * level);
        }
        if (sleigh) {
          // Lanterns on the sleigh.
          const y = roadY(sleigh.x);
          WW.glow(ctx, sleigh.x, y, 40, [255, 210, 140], 0.35 * level);
        }
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        for (const w of walkers) {
          w.x += w.dir * w.speed * dt;
          if (w.x < -30) w.x = W + 30;
          if (w.x > W + 30) w.x = -30;
        }
        nextSleigh -= dt;
        if (!sleigh && nextSleigh <= 0) {
          const dir = rand() < 0.5 ? 1 : -1;
          sleigh = { dir, x: dir > 0 ? -60 : W + 60 };
        }
        if (sleigh) {
          sleigh.x += sleigh.dir * 70 * dt;
          if (sleigh.x < -80 || sleigh.x > W + 80) {
            sleigh = null;
            nextSleigh = 25 + rand() * 35;
          }
        }
        // Chimney smoke
        for (const hs of houses) {
          if (rand() < dt * 2.2) smoke.push({ x: hs.chimney.x, y: hs.chimney.y - 8, age: 0, r: 2 + rand() * 2, vx: 4 + rand() * 5 });
        }
        for (const p of smoke) {
          p.age += dt;
          p.x += p.vx * dt;
          p.y -= 9 * dt;
          p.r += 3 * dt;
        }
        smoke = smoke.filter((p) => p.age < 4);

        ctx.drawImage(bg.canvas, 0, 0, W, H);

        const trees = forest.items();
        lastTrees = trees;
        for (const it of trees) forest.drawShadow(ctx, it, 'day', env.dpr);
        const items = trees.map((it) => ({
          y: it.y,
          draw: () => {
            forest.drawTree(ctx, it, 'day', env.dpr);
            forest.drawLights(ctx, it, time, LIGHTS, 0.3);
          },
        }));
        for (const hs of houses) items.push({ y: hs.y + hs.h + 10, draw: () => drawHouse(ctx, hs, time) });
        for (const w of walkers) items.push({ y: roadY(w.x) + w.lane, draw: () => drawWalker(ctx, w, time) });
        if (sleigh) items.push({ y: roadY(sleigh.x), draw: () => drawSleigh(ctx, sleigh, time) });
        if (bigTree) items.push({ y: bigTree.item.y, draw: () => drawBigTree(ctx, time) });
        for (const l of lampList) {
          items.push({
            y: l.y,
            draw: () => {
              ctx.fillStyle = 'rgba(70,95,140,0.3)';
              ctx.fillRect(l.x, l.y - 1, 14, 2);
              ctx.fillStyle = '#2a2f3d';
              ctx.fillRect(l.x - 1, l.y - 16, 2, 16);
              ctx.fillStyle = '#ffe1a0';
              ctx.beginPath();
              ctx.arc(l.x, l.y - 17, 2.6, 0, Math.PI * 2);
              ctx.fill();
            },
          });
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();

        for (const p of smoke) {
          ctx.fillStyle = `rgba(150,160,180,${0.3 * (1 - p.age / 4)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  });
})(window.WW);
