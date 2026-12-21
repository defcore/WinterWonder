'use strict';
/*
 * Arctic night seen from the side. Snowy hills with forests rise where the desktop icons are, an
 * igloo stands in the open snow and a husky team pulls a sledge across the foreground now and
 * then. By day diamond dust glitters in the cold air; at dusk and at night stars come out and
 * green and violet curtains of polar light move across the sky.
 */
(function (WW) {
  const STEP = 4;

  WW.scene('aurora', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let tops = []; // terrain height per STEP
    let sky = null; // Path2D of the sky above the terrain
    let blockers = [];
    let igloo = null;
    let stars = [];
    let dust = [];
    let sledge = null;
    let nextSledge = 4;
    let spray = [];
    const forest = WW.Forest({ palette: 'day', density: 1.1, types: { spruce: 4, fir: 3, snowy: 3, pine: 1 }, size: [32, 66] });
    const rand = Math.random;

    // ------------------------------------------------------------ terrain

    const baseY = (x) => H * 0.82 + Math.sin(x * 0.004 + 1) * 14 + Math.sin(x * 0.011) * 6;
    const groundAt = (x) => tops[WW.clamp(Math.round((x + 40) / STEP), 0, tops.length - 1)];
    const sledY = () => H - 34;

    /** Ground everywhere, raised into hills under the icons so their trees stand on the slopes. */
    function buildTerrain() {
      tops = [];
      for (let x = -40; x <= W + 40; x += STEP) {
        let y = baseY(x);
        for (const b of blockers) {
          const cx = b.x + b.w / 2, half = b.w / 2;
          const d = Math.max(0, Math.abs(x - cx) - half * 0.6);
          y = Math.min(y, b.y + 6 + d * 1.6 + (d * d) / 90);
        }
        tops.push(y);
      }
      // Smooth the ridgeline a little.
      for (let k = 0; k < 3; k++) for (let i = 1; i < tops.length - 1; i++) tops[i] = (tops[i - 1] + tops[i] * 2 + tops[i + 1]) / 4;
      sky = new Path2D();
      sky.moveTo(-40, -10);
      tops.forEach((y, i) => sky.lineTo(-40 + i * STEP, y));
      sky.lineTo(W + 40, -10);
      sky.closePath();
    }

    function placeIgloo() {
      let best = null;
      for (let i = 2; i <= 18; i++) {
        const x = W * (i / 20);
        if (Math.abs(groundAt(x) - baseY(x)) > 4) continue;
        let d = Infinity;
        for (const b of blockers) d = Math.min(d, Math.max(b.x - x, x - b.x - b.w, 0));
        const score = Math.min(d, 220) - Math.abs(x - W * 0.6) * 0.1;
        if (!best || score > best.score) best = { x, score };
      }
      igloo = best ? { x: best.x, y: groundAt(best.x) + 4 } : null;
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, H * 0.85);
      g.addColorStop(0, '#5d8fc4');
      g.addColorStop(0.6, '#a9c9e6');
      g.addColorStop(1, '#e3eef8');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      // Far mountains, pale and blue.
      const r = WW.rng(15);
      for (const [shade, base, amp] of [['#c6d7ea', H * 0.62, 120], ['#d7e4f2', H * 0.7, 80]]) {
        c.fillStyle = shade;
        c.beginPath();
        c.moveTo(0, H);
        let y = base;
        for (let x = 0; x <= W + 60; x += 60) {
          y = base - r() * amp;
          c.lineTo(x, y);
          c.lineTo(x + 30, base - amp * 0.3 - r() * amp * 0.3);
        }
        c.lineTo(W, H);
        c.fill();
      }
      // Near terrain: snow, darker on the slopes that face away from the light.
      c.beginPath();
      c.moveTo(-40, H + 10);
      tops.forEach((y, i) => c.lineTo(-40 + i * STEP, y));
      c.lineTo(W + 40, H + 10);
      c.closePath();
      const tg = c.createLinearGradient(0, H * 0.3, 0, H);
      tg.addColorStop(0, '#f4f8fc');
      tg.addColorStop(1, '#dfe8f3');
      c.fillStyle = tg;
      c.fill();
      c.save();
      c.clip();
      WW.speckle(c, W, H, 19, { dark: [110, 135, 180, 0.06], light: [255, 255, 255, 0.6] });
      // Rocks poking out of the steep slopes, with snow on top.
      const rr = WW.rng(23);
      for (let i = 2; i < tops.length - 2; i += 3) {
        const slope = (tops[i + 2] - tops[i - 2]) / (4 * STEP);
        if (Math.abs(slope) < 0.8 || rr() > 0.35) continue;
        const x = -40 + i * STEP, y = tops[i] + 14 + rr() * 90, w = 8 + rr() * 16;
        c.fillStyle = WW.pick(rr, ['#8d95a3', '#9aa3b2', '#7b8391']);
        c.beginPath();
        c.moveTo(x - w, y + 6);
        c.lineTo(x - w * 0.3, y - w * 0.7);
        c.lineTo(x + w * 0.6, y - w * 0.4);
        c.lineTo(x + w, y + 6);
        c.fill();
        c.fillStyle = '#f4f8fc';
        c.beginPath();
        c.moveTo(x - w * 0.7, y - w * 0.2);
        c.lineTo(x - w * 0.3, y - w * 0.7);
        c.lineTo(x + w * 0.6, y - w * 0.4);
        c.lineTo(x + w * 0.2, y - w * 0.15);
        c.fill();
      }
      c.restore();
      // Rim of light along the ridge.
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 1.5;
      c.beginPath();
      tops.forEach((y, i) => (i ? c.lineTo(-40 + i * STEP, y) : c.moveTo(-40, y)));
      c.stroke();
    }

    function makeSkyThings() {
      const r = WW.rng(77);
      stars = [];
      for (let i = 0; i < (W * H) / 6000; i++) {
        const x = r() * W, y = r() * H * 0.75;
        if (y < groundAt(x) - 6) stars.push({ x, y, s: 0.5 + r() * 1.3, ph: r() * 6 });
      }
      dust = [];
      for (let i = 0; i < 90; i++) dust.push({ x: rand() * W, y: rand() * H, ph: rand() * 6, v: 3 + rand() * 6 });
    }

    // ------------------------------------------------------------ polar light

    const CURTAINS = [
      { y: 0.16, amp: 60, f: 0.0042, sp: 0.16, len: 170, c0: [60, 255, 160], c1: [140, 90, 255] },
      { y: 0.3, amp: 45, f: 0.006, sp: -0.12, len: 130, c0: [80, 255, 140], c1: [60, 200, 255] },
      { y: 0.1, amp: 50, f: 0.0035, sp: 0.09, len: 110, c0: [190, 100, 255], c1: [255, 90, 180] },
    ];
    let strips = null;

    /** One vertical ray of each curtain, drawn once: bright green foot, coloured top, soft ends. */
    function makeStrips() {
      strips = CURTAINS.map((cu) => {
        const l = WW.layer(8, cu.len + 30, 1);
        const g = l.ctx.createLinearGradient(0, 0, 0, cu.len + 30);
        g.addColorStop(0, `rgba(${cu.c1},0)`);
        g.addColorStop(0.45, `rgba(${cu.c1},0.5)`);
        g.addColorStop(0.85, `rgba(${cu.c0},0.95)`);
        g.addColorStop(1, `rgba(${cu.c0},0)`);
        l.ctx.fillStyle = g;
        l.ctx.fillRect(0, 0, 8, cu.len + 30);
        return l.canvas;
      });
    }

    let auroraLayer = null;

    /** Drawn at half resolution into its own layer (it is soft anyway), then added onto the sky. */
    function drawAurora(ctx, time, level) {
      if (!strips) makeStrips();
      const AH = H * 0.6;
      if (!auroraLayer || auroraLayer.w !== W || auroraLayer.h !== AH) auroraLayer = WW.layer(W, AH, 0.5);
      const a = auroraLayer.ctx;
      a.clearRect(0, 0, W, AH);
      a.globalCompositeOperation = 'lighter';
      CURTAINS.forEach((cu, k) => {
        const y0 = H * cu.y;
        for (let x = -8; x < W + 8; x += 7) {
          const yb = y0 + Math.sin(x * cu.f + time * cu.sp) * cu.amp + Math.sin(x * cu.f * 2.7 - time * cu.sp * 1.7) * cu.amp * 0.35;
          const fade = 0.5 + 0.5 * Math.sin(x * 0.013 + time * 0.5) * Math.sin(x * 0.005 - time * 0.2 + k);
          const len = cu.len * (0.7 + 0.3 * Math.sin(x * 0.01 + time * 0.3));
          a.globalAlpha = 0.24 * fade * level;
          a.drawImage(strips[k], x - 3, yb - len, 14, len + 30);
        }
      });
      a.globalAlpha = 1;
      ctx.save();
      ctx.clip(sky);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(auroraLayer.canvas, 0, 0, W, AH);
      ctx.restore();
    }

    // ------------------------------------------------------------ igloo

    function drawIgloo(ctx) {
      const { x, y } = igloo;
      ctx.fillStyle = 'rgba(110,135,180,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 8, y + 2, 52, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      const dome = (cx, r, ry) => {
        ctx.beginPath();
        ctx.ellipse(cx, y, r, ry, 0, Math.PI, 0);
        ctx.closePath();
      };
      // Entrance tunnel on the right.
      ctx.fillStyle = '#e8eff7';
      dome(x + 38, 16, 16);
      ctx.fill();
      const g = ctx.createLinearGradient(x - 40, 0, x + 40, 0);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#d3deec');
      ctx.fillStyle = g;
      dome(x, 40, 34);
      ctx.fill();
      // Rows of snow blocks.
      ctx.strokeStyle = 'rgba(140,165,205,0.6)';
      ctx.lineWidth = 1;
      ctx.save();
      dome(x, 40, 34);
      ctx.clip();
      for (let row = 0; row < 5; row++) {
        const yy = y - row * 7;
        ctx.beginPath();
        ctx.moveTo(x - 42, yy);
        ctx.lineTo(x + 42, yy);
        ctx.stroke();
        for (let k = -6; k <= 6; k++) {
          const xx = x + k * 9 + (row % 2) * 4.5;
          ctx.beginPath();
          ctx.moveTo(xx, yy);
          ctx.lineTo(xx, yy - 7);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.fillStyle = '#2b3344';
      dome(x + 46, 7, 10);
      ctx.fill();
    }

    // ------------------------------------------------------------ husky sledge

    function updateSledge(dt) {
      nextSledge -= dt;
      if (!sledge && nextSledge <= 0) {
        const dir = rand() < 0.5 ? 1 : -1;
        sledge = { dir, x: dir > 0 ? -180 : W + 180 };
      }
      if (sledge) {
        sledge.x += sledge.dir * 105 * dt;
        if (rand() < dt * 25) spray.push({ x: sledge.x - sledge.dir * 4, y: sledY(), vx: -sledge.dir * (20 + rand() * 30), vy: -10 - rand() * 25, age: 0 });
        if (sledge.x < -200 || sledge.x > W + 200) {
          sledge = null;
          nextSledge = 18 + rand() * 20;
        }
      }
      for (const p of spray) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 60 * dt;
      }
      spray = spray.filter((p) => p.age < 0.9);
    }

    function drawDog(ctx, x, y, time, ph, coat) {
      const run = Math.sin(time * 16 + ph);
      ctx.strokeStyle = '#3a3a44';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 4);
      ctx.lineTo(x - 4 - run * 3, y);
      ctx.moveTo(x + 5, y - 4);
      ctx.lineTo(x + 5 + run * 3, y);
      ctx.stroke();
      ctx.fillStyle = coat;
      ctx.beginPath();
      ctx.ellipse(x, y - 6, 7, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + 8, y - 9, 3.4, 2.8, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 7, y - 11);
      ctx.lineTo(x + 8, y - 14.5);
      ctx.lineTo(x + 9.5, y - 11);
      ctx.fill();
      ctx.fillStyle = '#f4f4f4';
      ctx.beginPath();
      ctx.ellipse(x + 2, y - 4.5, 4, 1.6, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 10, y - 8.5, 1.8, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Curled tail.
      ctx.strokeStyle = coat;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x - 8, y - 9, 2.4, 0.5, Math.PI * 1.6);
      ctx.stroke();
    }

    function drawSledge(ctx, time) {
      const y = sledY();
      ctx.save();
      ctx.translate(sledge.x, y);
      ctx.scale(sledge.dir * 1.8, 1.8);
      ctx.fillStyle = 'rgba(110,135,180,0.25)';
      ctx.beginPath();
      ctx.ellipse(40, 1, 70, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sledge: runners, basket with a load, the musher standing on the back.
      ctx.strokeStyle = '#5b3a24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.quadraticCurveTo(19, 0, 19, -4);
      ctx.moveTo(-10, 0);
      ctx.lineTo(-10, -8);
      ctx.moveTo(10, 0);
      ctx.lineTo(10, -8);
      ctx.moveTo(-14, 0);
      ctx.lineTo(-14, -16);
      ctx.stroke();
      ctx.fillStyle = '#b5523b';
      ctx.fillRect(-10, -14, 20, 6);
      ctx.fillStyle = '#7a8a5a';
      ctx.fillRect(-6, -18, 12, 4);
      ctx.fillStyle = '#1d3557';
      ctx.fillRect(-19, -16, 6, 10);
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.ellipse(-16, -20, 4.2, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8c4a2';
      ctx.beginPath();
      ctx.arc(-15, -28, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b4a34';
      ctx.beginPath();
      ctx.arc(-15.5, -28.5, 3.4, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
      // Gangline and three pairs of dogs.
      ctx.strokeStyle = 'rgba(60,40,30,0.8)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(19, -5);
      ctx.lineTo(100, -6);
      ctx.stroke();
      const coats = ['#6b6f7a', '#3a3a44', '#8c7b6b', '#6b6f7a', '#4a4a55', '#9a8f86'];
      for (let i = 0; i < 3; i++) {
        drawDog(ctx, 36 + i * 24, 1, time, i * 1.3 + 1, coats[i * 2 + 1]);
        drawDog(ctx, 32 + i * 24, 0, time, i * 1.3, coats[i * 2]);
      }
      ctx.restore();
    }

    // ------------------------------------------------------------ scene

    function layout() {
      blockers = forest.blockers(6);
      buildTerrain();
      placeIgloo();
      paintBackground();
      makeSkyThings();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        layout();
      },

      icons(list) {
        forest.setIcons(list);
        layout();
      },

      lights(time, level) {
        const ctx = env.ctx;
        for (const s of stars) {
          const tw = 0.6 + 0.4 * Math.sin(time * 2 + s.ph);
          ctx.globalAlpha = Math.min(1, level * 1.2) * tw;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(s.x, s.y, s.s, s.s);
        }
        ctx.globalAlpha = 1;
        drawAurora(ctx, time, level);
        if (igloo) {
          const fl = 0.9 + 0.1 * Math.sin(time * 7) * Math.sin(time * 3.1);
          WW.glow(ctx, igloo.x + 60, igloo.y - 5, 40, [255, 170, 80], 0.6 * fl * level);
          WW.glow(ctx, igloo.x, igloo.y - 18, 76, [255, 190, 120], 0.12 * fl * level);
        }
        if (sledge) WW.glow(ctx, sledge.x - sledge.dir * 22, sledY() - 34, 30, [255, 210, 140], 0.5 * level);
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        updateSledge(dt);
        for (const d of dust) {
          d.y += d.v * dt;
          d.x += Math.sin(time * 0.5 + d.ph) * 4 * dt;
          if (d.y > H) d.y = 0;
        }

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        const trees = forest.items();
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'day', env.dpr) }));
        if (igloo) items.push({ y: igloo.y, draw: () => WW.scaled(ctx, igloo.x, igloo.y, 1.3, () => drawIgloo(ctx)) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        if (sledge) drawSledge(ctx, time);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        for (const p of spray) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
        // Diamond dust: ice crystals that sparkle in the light.
        for (const d of dust) {
          const tw = Math.max(0, Math.sin(time * 3 + d.ph));
          ctx.globalAlpha = 0.8 * tw * tw;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(d.x - 1.5, d.y - 0.3, 3, 0.6);
          ctx.fillRect(d.x - 0.3, d.y - 1.5, 0.6, 3);
        }
        ctx.globalAlpha = 1;
      },
    };
  });
})(window.WW);
