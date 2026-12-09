'use strict';
/*
 * Frozen lake seen from above: skaters glide in loops and draw marks on the ice, children pull a
 * sledge along the shore. The lake fills the largest free area between the icons; forests grow
 * where the icons are.
 */
(function (WW) {
  WW.scene('lake', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let ice = null;
    let marks = null;
    let lake = null;
    let skaters = [];
    let walkers = [];
    let blockers = [];
    const forest = WW.Forest({ palette: 'day', types: { spruce: 4, fir: 4, pine: 1, snowy: 2, birch: 2 } });
    const rand = Math.random;

    // ------------------------------------------------------------ lake shape

    /** Radius of the wobbly shore at angle a, as a factor of the ellipse. */
    const shore = (a, seed) => 1 + 0.06 * Math.sin(a * 3 + seed) + 0.04 * Math.sin(a * 5 + seed * 2) + 0.025 * Math.sin(a * 9 + seed * 3);

    function fits(cx, cy, rx, ry) {
      if (cx - rx < 30 || cx + rx > W - 30 || cy - ry < 30 || cy + ry > H - 30) return false;
      for (const b of blockers) {
        // Nearest point of the rectangle to the centre, in ellipse units.
        const px = WW.clamp(cx, b.x, b.x + b.w), py = WW.clamp(cy, b.y, b.y + b.h);
        const dx = (px - cx) / rx, dy = (py - cy) / ry;
        if (dx * dx + dy * dy < 1.25) return false;
      }
      return true;
    }

    /** Largest ellipse (wider than high) that stays clear of the forests. */
    function findLake() {
      let best = null;
      const maxS = Math.min(W / 3.4, H / 2.3);
      for (let gy = 0; gy <= 10; gy++) {
        for (let gx = 0; gx <= 14; gx++) {
          const cx = W * (0.15 + 0.7 * gx / 14), cy = H * (0.2 + 0.6 * gy / 10);
          let lo = 0, hi = maxS;
          for (let i = 0; i < 12; i++) {
            const mid = (lo + hi) / 2;
            if (fits(cx, cy, mid * 1.6, mid)) lo = mid; else hi = mid;
          }
          const score = lo - Math.hypot(cx - W / 2, cy - H / 2) * 0.03;
          if (!best || score > best.score) best = { cx, cy, s: lo, score };
        }
      }
      const s = Math.max(best.s, 70);
      return { cx: best.cx, cy: best.cy, rx: s * 1.6, ry: s, seed: 1.7 };
    }

    function lakePath(ctx, k = 1) {
      ctx.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        const f = shore(a, lake.seed) * k;
        const x = lake.cx + Math.cos(a) * lake.rx * f, y = lake.cy + Math.sin(a) * lake.ry * f;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#f6f9fd');
      g.addColorStop(1, '#e9f0f8');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 21, { dark: [120, 150, 200, 0.06], light: [255, 255, 255, 0.6] });
    }

    function paintIce() {
      ice = WW.layer(W, H, env.dpr);
      const c = ice.ctx;
      // Snow bank around the shore.
      c.save();
      lakePath(c, 1.07);
      c.fillStyle = 'rgba(150,175,210,0.25)';
      c.filter = 'blur(6px)';
      c.fill();
      c.restore();
      lakePath(c);
      c.save();
      c.clip();
      const g = c.createRadialGradient(lake.cx - lake.rx * 0.3, lake.cy - lake.ry * 0.4, 10, lake.cx, lake.cy, lake.rx * 1.1);
      g.addColorStop(0, '#d9eef8');
      g.addColorStop(0.55, '#a9d3ea');
      g.addColorStop(1, '#7fb6d6');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      // Darker clear ice patches and light streaks.
      const r = WW.rng(5);
      for (let i = 0; i < 9; i++) {
        const x = lake.cx + (r() * 2 - 1) * lake.rx * 0.7, y = lake.cy + (r() * 2 - 1) * lake.ry * 0.6;
        const rad = 50 + r() * 90;
        c.fillStyle = WW.radial(c, x, y, rad, [70, 130, 175, 0.12]);
        c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 1;
      for (let i = 0; i < 14; i++) {
        let x = lake.cx + (r() * 2 - 1) * lake.rx, y = lake.cy + (r() * 2 - 1) * lake.ry;
        c.beginPath();
        c.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
          x += (r() - 0.3) * 40;
          y += (r() - 0.5) * 30;
          c.lineTo(x, y);
        }
        c.stroke();
      }
      // Snow drifted onto the ice edge.
      c.lineWidth = 14;
      c.strokeStyle = 'rgba(255,255,255,0.55)';
      c.filter = 'blur(4px)';
      lakePath(c);
      c.stroke();
      c.restore();
      // Shore line.
      c.lineWidth = 2;
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      lakePath(c);
      c.stroke();
    }

    // ------------------------------------------------------------ people

    function makeSkaters() {
      skaters = [];
      const n = Math.round(WW.clamp((lake.rx * lake.ry) / 4500, 4, 14));
      for (let i = 0; i < n; i++) {
        const pair = rand() < 0.2;
        skaters.push({
          p: WW.person(), p2: pair ? WW.person() : null,
          a: rand() * Math.PI * 2, rf: 0.35 + rand() * 0.5, speed: (0.18 + rand() * 0.2) * (rand() < 0.85 ? 1 : -1),
          wob: rand() * 6, x: 0, y: 0, heading: 0, spin: 0,
        });
      }
    }

    function makeWalkers() {
      walkers = [];
      // A child pulling a sledge and a pair walking around the lake on the shore path.
      for (let i = 0; i < 3; i++) {
        walkers.push({ p: WW.person(), a: rand() * Math.PI * 2, speed: (0.03 + rand() * 0.03) * (i % 2 ? 1 : -1), sledge: i === 0 });
      }
    }

    function skaterPos(s, time) {
      const rf = s.rf + 0.08 * Math.sin(time * 0.3 + s.wob);
      return {
        x: lake.cx + Math.cos(s.a) * lake.rx * rf * 0.9,
        y: lake.cy + Math.sin(s.a) * lake.ry * rf * 0.9 + Math.sin(s.a * 3 + s.wob) * 6,
      };
    }

    function drawSkater(ctx, s, x0, y0, time) {
      ctx.save();
      ctx.translate(x0, y0);
      ctx.scale(1.3, 1.3);
      const x = 0, y = 0;
      const stride = Math.sin(time * 5 + s.wob);
      const draw = (p, ox, oy) => {
        ctx.fillStyle = 'rgba(40,80,120,0.18)';
        ctx.beginPath();
        ctx.ellipse(x + ox + 3, y + oy + 1.5, 5, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        // Legs push out sideways in turn.
        ctx.strokeStyle = p.pants;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy - 4);
        ctx.lineTo(x + ox - 2 - stride * 2, y + oy);
        ctx.moveTo(x + ox, y + oy - 4);
        ctx.lineTo(x + ox + 2 - stride * 2, y + oy);
        ctx.stroke();
        ctx.fillStyle = p.jacket;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy - 7, 3.4, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        // Scarf
        ctx.fillStyle = p.hat;
        ctx.fillRect(x + ox - 2.5, y + oy - 10, 5, 1.6);
        ctx.fillStyle = '#f1c9a5';
        ctx.beginPath();
        ctx.arc(x + ox, y + oy - 12, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.hat;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy - 12.8, 2.3, Math.PI, 0);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + ox, y + oy - 15.3, 1.1, 0, Math.PI * 2);
        ctx.fill();
      };
      draw(s.p, 0, 0);
      if (s.p2) draw(s.p2, 7, 1);
      ctx.restore();
    }

    function drawWalker(ctx, w, time) {
      const x0 = lake.cx + Math.cos(w.a) * lake.rx * 1.22, y0 = lake.cy + Math.sin(w.a) * lake.ry * 1.25;
      if (x0 < 10 || x0 > W - 10 || y0 < 10 || y0 > H - 10) return null;
      return {
        y: y0,
        draw: () => {
          ctx.save();
          ctx.translate(x0, y0);
          ctx.scale(1.3, 1.3);
          const x = 0, y = 0;
          const step = Math.sin(time * 6 + w.a * 10) * 1.2;
          if (w.sledge) {
            // Sledge behind the child, on a rope.
            const back = w.speed > 0 ? -1 : 1;
            const sx = x + Math.sin(w.a) * 16 * back * -1, sy = y - Math.cos(w.a) * 10 * back * -1;
            ctx.strokeStyle = 'rgba(80,60,40,0.6)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(x, y - 4);
            ctx.lineTo(sx, sy);
            ctx.stroke();
            ctx.fillStyle = 'rgba(40,80,120,0.15)';
            ctx.fillRect(sx - 5, sy - 1, 12, 5);
            ctx.fillStyle = '#b5543b';
            ctx.fillRect(sx - 6, sy - 3, 12, 5);
            ctx.fillStyle = '#7a3524';
            ctx.fillRect(sx - 6, sy + 1.5, 12, 1);
          }
          ctx.fillStyle = 'rgba(40,80,120,0.18)';
          ctx.beginPath();
          ctx.ellipse(x + 3, y + 1, 5, 2.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = w.p.pants;
          ctx.fillRect(x - 2 + step * 0.3, y - 4, 1.7, 4);
          ctx.fillRect(x + 0.4 - step * 0.3, y - 4, 1.7, 4);
          ctx.fillStyle = w.p.jacket;
          ctx.beginPath();
          ctx.ellipse(x, y - 6.5, 3.4, 3.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f1c9a5';
          ctx.beginPath();
          ctx.arc(x, y - 11, 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = w.p.hat;
          ctx.beginPath();
          ctx.arc(x, y - 11.7, 2.2, Math.PI, 0);
          ctx.fill();
          ctx.restore();
        },
      };
    }

    function drawSnowman(ctx, x, y) {
      ctx.fillStyle = 'rgba(60,90,140,0.2)';
      ctx.beginPath();
      ctx.ellipse(x + 6, y + 2, 12, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      const ball = (cy, r) => {
        ctx.fillStyle = WW.radial(ctx, x - r * 0.3, cy - r * 0.3, r * 1.4, [255, 255, 255, 1]);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(150,175,210,0.45)';
        ctx.beginPath();
        ctx.arc(x + r * 0.25, cy + r * 0.2, r * 0.8, -0.6, 1.9);
        ctx.fill();
      };
      ball(y - 7, 8);
      ball(y - 18, 6);
      ball(y - 27, 4.5);
      ctx.fillStyle = '#222';
      ctx.fillRect(x - 4.5, y - 33, 9, 1.5);
      ctx.fillRect(x - 3, y - 39, 6, 6);
      ctx.fillStyle = '#ff7f11';
      ctx.beginPath();
      ctx.moveTo(x, y - 27);
      ctx.lineTo(x + 6, y - 26);
      ctx.lineTo(x, y - 25.5);
      ctx.fill();
      ctx.fillStyle = '#d62828';
      ctx.fillRect(x - 5, y - 23, 10, 2);
    }

    // ------------------------------------------------------------ scene

    function rebuild() {
      lake = findLake();
      paintIce();
      marks = WW.Tracks(W, H, env.dpr, 45);
      makeSkaters();
      makeWalkers();
    }

    let snowman = null;
    let lanterns = [];

    /** Lantern posts around the shore, where no forest stands. */
    function placeLanterns() {
      lanterns = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.2;
        const f = shore(a, lake.seed) * 1.1;
        const x = lake.cx + Math.cos(a) * lake.rx * f, y = lake.cy + Math.sin(a) * lake.ry * f + 6;
        if (x < 20 || x > W - 20 || y < 30 || y > H - 10) continue;
        if (blockers.some((b) => WW.inside(b, x, y))) continue;
        lanterns.push({ x, y });
      }
    }

    function drawLantern(ctx, l) {
      ctx.fillStyle = 'rgba(60,90,140,0.22)';
      ctx.fillRect(l.x, l.y - 1, 14, 2);
      ctx.fillStyle = '#2f333d';
      ctx.fillRect(l.x - 1, l.y - 18, 2, 18);
      ctx.fillStyle = '#3a3f4b';
      ctx.fillRect(l.x - 3, l.y - 23, 6, 5);
      ctx.fillStyle = '#f6e2b0';
      ctx.fillRect(l.x - 2, l.y - 22, 4, 3);
    }

    return {
      resize(w, h) {
        W = w; H = h;
        paintBackground();
        blockers = forest.blockers(30);
        rebuild();
      },

      icons(list) {
        forest.setIcons(list);
        blockers = forest.blockers(30);
        const prev = lake;
        const next = findLake();
        // Redraw the lake only when it would really move, not for every small icon change.
        if (!prev || Math.abs(prev.cx - next.cx) > 30 || Math.abs(prev.cy - next.cy) > 30 || Math.abs(prev.rx - next.rx) > 30) rebuild();
        snowman = { x: lake.cx + lake.rx * 0.78, y: lake.cy - lake.ry * 0.98 };
        placeLanterns();
      },

      lights(time, level) {
        const ctx = env.ctx;
        for (const l of lanterns) {
          WW.glow(ctx, l.x, l.y - 6, 85, [255, 205, 140], 0.32 * level);
          WW.glow(ctx, l.x, l.y - 20, 8, [255, 235, 185], 0.95 * level);
        }
        // The ice catches the light: a faint warm sheen over the lake.
        ctx.save();
        lakePath(ctx);
        ctx.clip();
        WW.glow(ctx, lake.cx, lake.cy, lake.rx, [255, 220, 170], 0.1 * level);
        ctx.restore();
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        marks.update(dt);
        const mc = marks.ctx;
        mc.save();
        lakePath(mc);
        mc.clip();
        mc.strokeStyle = 'rgba(255,255,255,0.75)';
        mc.lineWidth = 0.9;
        for (const s of skaters) {
          s.a += s.speed * dt * (90 / Math.max(80, lake.rx * s.rf));
          const p = skaterPos(s, time);
          if (s.x) {
            mc.beginPath();
            mc.moveTo(s.x, s.y);
            mc.lineTo(p.x, p.y);
            mc.stroke();
          }
          s.x = p.x;
          s.y = p.y;
        }
        mc.restore();
        for (const w of walkers) w.a += w.speed * dt;

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        ctx.drawImage(ice.canvas, 0, 0, W, H);
        // Glints moving across the ice.
        ctx.save();
        lakePath(ctx);
        ctx.clip();
        const gx = lake.cx + Math.sin(time * 0.05) * lake.rx * 0.6;
        ctx.fillStyle = WW.radial(ctx, gx, lake.cy - lake.ry * 0.3, lake.rx * 0.5, [255, 255, 255, 0.25]);
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
        marks.draw(ctx);

        const trees = forest.items();
        for (const it of trees) forest.drawShadow(ctx, it, 'day', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'day', env.dpr) }));
        for (const s of skaters) items.push({ y: s.y, draw: () => drawSkater(ctx, s, s.x, s.y, time) });
        for (const w of walkers) {
          const it = drawWalker(ctx, w, time);
          if (it) items.push(it);
        }
        for (const l of lanterns) items.push({ y: l.y, draw: () => drawLantern(ctx, l) });
        if (snowman && snowman.x < W - 20 && snowman.y > 40) items.push({ y: snowman.y, draw: () => drawSnowman(ctx, snowman.x, snowman.y) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
      },
    };
  });
})(window.WW);
