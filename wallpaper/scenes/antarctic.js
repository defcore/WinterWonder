'use strict';
/*
 * Antarctic coast seen from above. A large ice floe lies in the largest free area of a dark sea;
 * icebergs rise where the desktop icons are and small floes drift by. Penguins waddle about,
 * slide on their bellies, dive in and swim, seals doze at the edge, and now and then an orca
 * surfaces and blows. At night a green and violet polar light shimmers on the water.
 */
(function (WW) {
  // Iceberg seen from above: a faceted block with a light top, shaded sides and pale water around it.
  WW.painters.berg = (ctx, s, r) => {
    const cy = -s * 0.42, n = 7 + Math.floor(r() * 4);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.4, d = s * (0.34 + r() * 0.14);
      pts.push([Math.cos(a) * d, cy + Math.sin(a) * d * 0.8]);
    }
    const poly = (k, dx, dy) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k + dx, (y - cy) * k + cy + dy) : ctx.moveTo(x * k + dx, (y - cy) * k + cy + dy)));
      ctx.closePath();
    };
    ctx.fillStyle = 'rgba(140,220,235,0.35)';
    poly(1.25, 0, 2);
    ctx.fill();
    ctx.fillStyle = '#7fb3d1';
    poly(1, 2, 4);
    ctx.fill();
    ctx.fillStyle = '#d7ecf7';
    poly(1, 0, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    poly(0.72, -s * 0.04, -s * 0.05);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,170,205,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * 0.72, pts[0][1]);
    ctx.lineTo(0, cy);
    ctx.lineTo(pts[Math.floor(n / 2)][0] * 0.72, pts[Math.floor(n / 2)][1]);
    ctx.stroke();
  };
  WW.PALETTES.polar = { ...WW.PALETTES.day, shadow: 'rgba(0,20,40,0.22)' };

  WW.scene('antarctic', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let shelfLayer = null;
    let tracks = null;
    let shelf = null;
    let blockers = [];
    let waddlers = null;
    let divers = [];
    let seals = [];
    let floes = [];
    let splashes = [];
    let orca = null;
    let nextOrca = 12;
    let glowLayer = null;
    const bergs = WW.Forest({ palette: 'polar', types: { berg: 1 }, size: [34, 70], density: 0.45, pad: 14 });
    const rand = Math.random;

    // ------------------------------------------------------------ the floe

    const edge = (a) => 1 + 0.07 * Math.sin(a * 3 + 1.1) + 0.05 * Math.sin(a * 5 + 2) + 0.03 * Math.sin(a * 11);
    const shelfPoint = (a, k = 1) => ({ x: shelf.cx + Math.cos(a) * shelf.rx * edge(a) * k, y: shelf.cy + Math.sin(a) * shelf.ry * edge(a) * k });
    const onShelf = (x, y, k = 0.9) => {
      const dx = (x - shelf.cx) / shelf.rx, dy = (y - shelf.cy) / shelf.ry, a = Math.atan2(dy, dx);
      return Math.hypot(dx, dy) < edge(a) * k;
    };

    function shelfPath(c, k = 1, dy = 0) {
      c.beginPath();
      for (let i = 0; i <= 120; i++) {
        const p = shelfPoint((i / 120) * Math.PI * 2, k);
        if (i) c.lineTo(p.x, p.y + dy); else c.moveTo(p.x, p.y + dy);
      }
      c.closePath();
    }

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.3, H);
      g.addColorStop(0, '#2a6688');
      g.addColorStop(1, '#123b5a');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 5, { dark: [5, 25, 50, 0.18], light: [80, 160, 200, 0.12] });
    }

    function paintShelf() {
      shelfLayer = WW.layer(W, H, env.dpr);
      const c = shelfLayer.ctx;
      // Pale water over the submerged ice around the edge.
      c.save();
      c.filter = 'blur(10px)';
      c.fillStyle = 'rgba(120,210,230,0.35)';
      shelfPath(c, 1.08, 4);
      c.fill();
      c.restore();
      // Ice cliff (the side seen below the top).
      c.fillStyle = '#6fa6c8';
      shelfPath(c, 1, 9);
      c.fill();
      c.fillStyle = '#9fcbe3';
      shelfPath(c, 1, 5);
      c.fill();
      const g = c.createRadialGradient(shelf.cx - shelf.rx * 0.3, shelf.cy - shelf.ry * 0.4, 10, shelf.cx, shelf.cy, shelf.rx * 1.1);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#e3eff8');
      c.fillStyle = g;
      shelfPath(c);
      c.fill();
      c.save();
      shelfPath(c);
      c.clip();
      WW.speckle(c, W, H, 12, { dark: [120, 160, 200, 0.08], light: [255, 255, 255, 0.5] });
      // Pressure ridges and cracks.
      const r = WW.rng(6);
      c.strokeStyle = 'rgba(130,175,210,0.45)';
      c.lineWidth = 1;
      for (let i = 0; i < 10; i++) {
        let x = shelf.cx + (r() * 2 - 1) * shelf.rx * 0.8, y = shelf.cy + (r() * 2 - 1) * shelf.ry * 0.7;
        c.beginPath();
        c.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          x += (r() - 0.5) * 50;
          y += (r() - 0.5) * 30;
          c.lineTo(x, y);
        }
        c.stroke();
      }
      c.restore();
    }

    // ------------------------------------------------------------ animals

    function makeAnimals() {
      const n = Math.round(WW.clamp((shelf.rx * shelf.ry) / 3500, 8, 22));
      waddlers = WW.Wanderers(n, () => ({ ph: rand() * 6 }), { area: (x, y) => onShelf(x, y, 0.85), speed: [5, 10], pause: [2, 9], W, H });
      divers = [];
      for (let i = 0; i < 4; i++) {
        divers.push({ state: 'swim', a: rand() * Math.PI * 2, k: 1.25 + rand() * 0.25, v: (0.05 + rand() * 0.05) * (rand() < 0.5 ? 1 : -1), time: 4 + rand() * 10, x: 0, y: 0, ph: rand() * 6 });
      }
      seals = [];
      for (let i = 0; i < 3; i++) {
        const a = rand() * Math.PI * 2;
        const p = shelfPoint(a, 0.86);
        seals.push({ x: p.x, y: p.y, rot: a + Math.PI / 2 + (rand() - 0.5) * 0.6, ph: rand() * 20 });
      }
      floes = [];
      for (let i = 0; i < Math.round(W / 160); i++) {
        // The outline is made once; drawing only moves and turns it.
        const r = 8 + rand() * 18, pts = [];
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2, d = r * (0.7 + rand() * 0.4);
          pts.push([Math.cos(a) * d, Math.sin(a) * d * 0.7]);
        }
        floes.push({ x: rand() * W, y: rand() * H, rot: rand() * 6, pts });
      }
    }

    function updateDivers(dt) {
      const tc = tracks.ctx;
      for (const d of divers) {
        d.time -= dt;
        if (d.state === 'swim') {
          d.a += d.v * dt;
          const p = shelfPoint(d.a, d.k + Math.sin(d.time * 0.7) * 0.04);
          d.heading = Math.atan2(p.y - d.y, p.x - d.x);
          d.x = p.x;
          d.y = p.y;
          if (d.time <= 0) {
            // Jump out onto the ice and walk a few steps inland.
            const q = shelfPoint(d.a, 0.92);
            splash(d.x, d.y);
            d.state = 'out';
            d.x = q.x;
            d.y = q.y;
            d.time = 6 + rand() * 10;
          }
        } else if (d.state === 'out') {
          const q = shelfPoint(d.a, 0.92 - (1 - d.time / 16) * 0.2);
          d.x = q.x;
          d.y = q.y;
          if (d.time <= 0) {
            d.state = 'slide';
            d.a += (rand() - 0.5) * 1.2;
          }
        } else {
          // Belly slide straight out to the edge, leaving a groove.
          const target = shelfPoint(d.a, 1.02);
          const dx = target.x - d.x, dy = target.y - d.y, dist = Math.hypot(dx, dy);
          d.heading = Math.atan2(dy, dx);
          const step = 55 * dt;
          tc.strokeStyle = 'rgba(130,170,210,0.45)';
          tc.lineWidth = 3;
          tc.beginPath();
          tc.moveTo(d.x, d.y);
          if (dist < step) {
            d.x = target.x;
            d.y = target.y;
          } else {
            d.x += (dx / dist) * step;
            d.y += (dy / dist) * step;
          }
          tc.lineTo(d.x, d.y);
          tc.stroke();
          if (dist < step) {
            splash(d.x, d.y);
            d.state = 'swim';
            d.k = 1.15 + rand() * 0.3;
            d.time = 10 + rand() * 15;
          }
        }
      }
    }

    function splash(x, y) {
      for (let i = 0; i < 10; i++) splashes.push({ x, y, vx: (rand() - 0.5) * 60, vy: -20 - rand() * 40, age: 0, y0: y });
    }

    function drawPenguin(ctx, x, y, time, ph, moving, heading = null) {
      if (heading !== null) {
        // Lying on the belly: seen from above, black back, flippers out.
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(heading);
        ctx.fillStyle = 'rgba(40,70,110,0.25)';
        ctx.beginPath();
        ctx.ellipse(2, 2, 8, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d2230';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-1, -3.5, 3, 1, -0.4, 0, Math.PI * 2);
        ctx.ellipse(-1, 3.5, 3, 1, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f2a541';
        ctx.fillRect(7, -0.6, 2.4, 1.2);
        ctx.restore();
        return;
      }
      const tilt = moving ? Math.sin(time * 8 + ph) * 0.18 : 0;
      ctx.fillStyle = 'rgba(40,70,110,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 2.5, y + 1, 4.5, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.fillStyle = '#f2a541';
      ctx.fillRect(-3, -1, 2.4, 1.4);
      ctx.fillRect(0.6, -1, 2.4, 1.4);
      ctx.fillStyle = '#1d2230';
      ctx.beginPath();
      ctx.ellipse(0, -6, 3.8, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, -5, 2.6, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d2230';
      ctx.beginPath();
      ctx.arc(0, -11, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7c948';
      ctx.fillRect(-2.6, -10.5, 1.4, 1.4);
      ctx.fillRect(1.2, -10.5, 1.4, 1.4);
      ctx.fillStyle = '#f2a541';
      ctx.beginPath();
      ctx.moveTo(-0.9, -10);
      ctx.lineTo(0, -7.8);
      ctx.lineTo(0.9, -10);
      ctx.fill();
      ctx.restore();
    }

    function drawSwimmer(ctx, d, time) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.heading || 0);
      // V-shaped wake behind.
      ctx.strokeStyle = 'rgba(200,235,250,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-18, -7);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-18, 7);
      ctx.stroke();
      ctx.fillStyle = '#1d2230';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2a541';
      ctx.fillRect(5.5, -0.5, 2, 1);
      ctx.restore();
    }

    function drawSeal(ctx, s, time) {
      const lift = Math.max(0, Math.sin(time * 0.3 + s.ph)) ** 6;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillStyle = 'rgba(40,70,110,0.25)';
      ctx.beginPath();
      ctx.ellipse(3, 3, 17, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7d8590';
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9aa1ab';
      ctx.beginPath();
      ctx.ellipse(-2, -1.5, 10, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tail flippers and the head, lifted now and then.
      ctx.fillStyle = '#6b737e';
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(-21, -4);
      ctx.lineTo(-20, 4);
      ctx.fill();
      ctx.fillStyle = '#868e99';
      ctx.beginPath();
      ctx.arc(15 + lift * 3, -lift * 3, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d2230';
      ctx.fillRect(17 + lift * 3, -2 - lift * 3, 1.2, 1.2);
      ctx.fillRect(17 + lift * 3, 1 - lift * 3, 1.2, 1.2);
      ctx.restore();
    }

    // ------------------------------------------------------------ orca and floes

    function updateOrca(dt) {
      nextOrca -= dt;
      if (!orca && nextOrca <= 0) {
        for (let i = 0; i < 40; i++) {
          const x = 80 + rand() * (W - 160), y = 80 + rand() * (H - 160), a = rand() * Math.PI * 2;
          const x2 = x + Math.cos(a) * 320, y2 = y + Math.sin(a) * 320;
          const clear = (px, py) => !onShelf(px, py, 1.25) && !blockers.some((b) => WW.inside(b, px, py));
          if (clear(x, y) && clear(x2, y2) && clear((x + x2) / 2, (y + y2) / 2)) {
            orca = { x, y, a, u: 0 };
            break;
          }
        }
        if (!orca) nextOrca = 10;
      }
      if (orca) {
        orca.u += dt / 9;
        orca.x += Math.cos(orca.a) * 36 * dt;
        orca.y += Math.sin(orca.a) * 36 * dt;
        if (orca.u > 0.1 && orca.u < 0.1 + dt / 9) {
          for (let i = 0; i < 14; i++) splashes.push({ x: orca.x, y: orca.y, vx: (rand() - 0.5) * 20, vy: -50 - rand() * 40, age: 0, y0: orca.y });
        }
        if (orca.u >= 1) {
          orca = null;
          nextOrca = 30 + rand() * 30;
        }
      }
    }

    function drawOrca(ctx, time) {
      // Rises at the start and dives at the end.
      const vis = Math.sin(orca.u * Math.PI);
      ctx.save();
      ctx.translate(orca.x, orca.y);
      ctx.rotate(orca.a);
      ctx.globalAlpha = WW.clamp(vis * 1.5, 0, 1);
      ctx.strokeStyle = 'rgba(210,240,255,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-60, -16);
      ctx.lineTo(10, 0);
      ctx.lineTo(-60, 16);
      ctx.stroke();
      ctx.fillStyle = '#10131a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 26 * vis + 6, 8 * vis + 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4f6f8';
      ctx.beginPath();
      ctx.ellipse(14, -5, 4, 1.8, 0.3, 0, Math.PI * 2);
      ctx.ellipse(14, 5, 4, 1.8, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#272c36';
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(4, -1.5);
      ctx.lineTo(4, 1.5);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    function drawFloe(ctx, f) {
      const pts = f.pts;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      for (const [dy, col] of [[3, '#7fb3d1'], [0, '#eef6fb']]) {
        ctx.fillStyle = col;
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + dy) : ctx.moveTo(x, y + dy)));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------ scene

    const findShelf = () => WW.largestEllipse(W, H, blockers, { aspect: 1.5, max: Math.min(W / 3.6, H / 2.6) });

    function layout() {
      blockers = bergs.blockers(10);
      shelf = findShelf();
      paintShelf();
      tracks = WW.Tracks(W, H, env.dpr, 90);
      makeAnimals();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        paintBackground();
        layout();
      },

      icons(list) {
        bergs.setIcons(list);
        blockers = bergs.blockers(10);
        // The penguins stay on their floe unless it has to move.
        if (!WW.sameEllipse(findShelf(), shelf)) layout();
      },

      lights(time, level) {
        const ctx = env.ctx;
        // Polar light reflected on the water: slow bands of green and violet. They are soft, so
        // they are drawn at a quarter of the resolution and stretched over the screen.
        if (!glowLayer || glowLayer.w !== W || glowLayer.h !== H) glowLayer = WW.layer(W, H, 0.25);
        const g = glowLayer.ctx;
        g.clearRect(0, 0, W, H);
        for (let i = 0; i < 4; i++) {
          const y = H * (0.15 + i * 0.23) + Math.sin(time * 0.15 + i) * 40;
          for (let k = 0; k < 6; k++) {
            const x = ((k + 0.5) / 6) * W + Math.sin(time * 0.2 + k * 1.7 + i) * 60;
            const col = (i + k) % 3 === 0 ? [170, 90, 255] : [70, 255, 170];
            WW.glow(g, x, y + Math.sin(k + time * 0.3) * 30, 170, col, 0.18 * (0.6 + 0.4 * Math.sin(time * 0.5 + k + i)));
          }
        }
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = level;
        ctx.drawImage(glowLayer.canvas, 0, 0, W, H);
        ctx.restore();
      },

      frame(dt, time) {
        const ctx = env.ctx;
        bergs.update(dt);
        tracks.update(dt);
        waddlers.update(dt);
        updateDivers(dt);
        updateOrca(dt);
        for (const f of floes) {
          f.x += 4 * dt;
          f.y += 1.5 * dt;
          f.rot += 0.01 * dt;
          if (f.x > W + 40) f.x = -40;
          if (f.y > H + 40) f.y = -40;
        }
        for (const s of splashes) {
          s.age += dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vy += 120 * dt;
        }
        splashes = splashes.filter((s) => s.age < 0.8);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        // Light ripples on the water.
        ctx.strokeStyle = 'rgba(150,210,235,0.14)';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 46; i++) {
          const x = (i * 157.3 + time * 6) % (W + 80) - 40, y = (i * 97.1) % H + Math.sin(time * 0.6 + i) * 4;
          ctx.beginPath();
          ctx.moveTo(x - 16, y);
          ctx.quadraticCurveTo(x, y - 3, x + 16, y);
          ctx.stroke();
        }
        for (const f of floes) if (!onShelf(f.x, f.y, 1.1)) drawFloe(ctx, f);
        for (const d of divers) if (d.state === 'swim') drawSwimmer(ctx, d, time);
        if (orca) drawOrca(ctx, time);
        ctx.drawImage(shelfLayer.canvas, 0, 0, W, H);
        tracks.draw(ctx);

        const items = [];
        const bitems = bergs.items();
        for (const it of bitems) items.push({ y: it.y, draw: () => bergs.drawTree(ctx, it, 'polar', env.dpr) });
        for (const s of seals) items.push({ y: s.y, draw: () => WW.scaled(ctx, s.x, s.y, 1.2, () => drawSeal(ctx, s, time)) });
        for (const p of waddlers.list) items.push({ y: p.y, draw: () => WW.scaled(ctx, p.x, p.y, 1.4, () => drawPenguin(ctx, p.x, p.y, time, p.ph, p.moving)) });
        for (const d of divers) {
          if (d.state === 'swim') continue;
          items.push({ y: d.y, draw: () => WW.scaled(ctx, d.x, d.y, 1.4, () => drawPenguin(ctx, d.x, d.y, time, d.ph, true, d.state === 'slide' ? d.heading : null)) });
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        ctx.fillStyle = 'rgba(235,248,255,0.85)';
        for (const s of splashes) {
          ctx.beginPath();
          ctx.arc(s.x, s.y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  });
})(window.WW);
