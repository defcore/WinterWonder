'use strict';
/*
 * Sledding hill seen from above. The hill fills the largest free area: children race down on
 * sledges, bobs and tubes, leave grooves in the snow and pull their sledges back up along the
 * edge. Beside the hill snowmen are built ball by ball, and two snow forts have a snowball fight.
 * Forests grow where the desktop icons are. At night torches light the hill.
 */
(function (WW) {
  const SLEDS = ['sledge', 'sledge', 'bob', 'tube'];
  const BOBS = ['#e63946', '#3a86ff', '#ffb703', '#8338ec', '#06d6a0'];

  WW.scene('sledding', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let tracks = null;
    let hill = null;
    let blockers = [];
    let riders = [];
    let snowmen = [];
    let fight = null;
    let balls = [];
    let puffs = [];
    let torches = [];
    const forest = WW.Forest({ palette: 'day', types: { spruce: 5, fir: 3, snowy: 2, birch: 1 } });
    const rand = Math.random;

    // ------------------------------------------------------------ layout

    function findHill() {
      const e = WW.largestEllipse(W, H, blockers, { aspect: 0.95, max: H / 2.6 });
      return { ...e, top: e.cy - e.ry * 0.78, bottom: Math.min(H - 24, e.cy + e.ry * 1.02) };
    }

    const inHill = (x, y, k = 1.1) => ((x - hill.cx) / (hill.rx * k)) ** 2 + ((y - hill.cy) / (hill.ry * k)) ** 2 < 1;

    function placeExtras() {
      const r = WW.rng(11);
      const used = [];
      const ok = (x, y) => !inHill(x, y, 1.25) && used.every((u) => Math.hypot(u.x - x, u.y - y) > 140);
      const fs = WW.freeSpot(W, H, blockers, { clear: 80, edge: 140, r, ok });
      fight = fs.d > 30 ? { x: fs.x, y: fs.y, kids: [] } : null;
      if (fight) {
        used.push(fight);
        for (const side of [-1, 1]) {
          for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
            fight.kids.push({ p: WW.person(r), side, x: fight.x + side * (92 + r() * 8), y: fight.y - 18 + i * 16, duck: 0, ph: r() * 6 });
          }
        }
      }
      snowmen = [];
      for (let i = 0; i < 3; i++) {
        const s = WW.freeSpot(W, H, blockers, { clear: 40, edge: 50, r, ok });
        if (s.d < 20) continue;
        used.push(s);
        snowmen.push({ x: s.x, y: s.y, p: WW.person(r), build: r() * 0.9, hold: 0, fall: 0, hat: WW.pick(r, ['#1d1d24', '#c1121f', '#2b9348']) });
      }
    }

    function placeTorches() {
      torches = [];
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI / 2 + side * (0.6 + i * 0.55);
          const x = hill.cx + Math.cos(a) * hill.rx * 1.04, y = hill.cy + Math.sin(a) * hill.ry * 1.04;
          if (x > 10 && x < W - 10 && y > 20 && y < H - 10 && !blockers.some((b) => WW.inside(b, x, y))) torches.push({ x, y, ph: rand() * 6 });
        }
      }
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.3, H);
      g.addColorStop(0, '#f4f8fc');
      g.addColorStop(1, '#e4ecf6');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 31, { dark: [110, 135, 180, 0.06], light: [255, 255, 255, 0.6] });
      // The hill: bright summit at the top, shaded flanks, a soft shadow on the lower right.
      c.save();
      c.filter = 'blur(18px)';
      c.fillStyle = 'rgba(120,145,190,0.22)';
      c.beginPath();
      c.ellipse(hill.cx + 16, hill.cy + 14, hill.rx * 1.05, hill.ry * 1.05, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      const hg = c.createRadialGradient(hill.cx - hill.rx * 0.25, hill.top, 10, hill.cx, hill.cy, hill.ry * 1.1);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.6, '#eef3fa');
      hg.addColorStop(1, '#d9e3f0');
      c.fillStyle = hg;
      c.beginPath();
      c.ellipse(hill.cx, hill.cy, hill.rx, hill.ry, 0, 0, Math.PI * 2);
      c.fill();
      // Wind-blown ripples across the slope.
      const r = WW.rng(4);
      c.strokeStyle = 'rgba(150,170,205,0.18)';
      c.lineWidth = 1.2;
      for (let i = 0; i < 26; i++) {
        const x = hill.cx + (r() * 2 - 1) * hill.rx * 0.7, y = hill.cy + (r() * 2 - 1) * hill.ry * 0.7, l = 14 + r() * 30;
        c.beginPath();
        c.moveTo(x - l, y);
        c.quadraticCurveTo(x, y - 4, x + l, y);
        c.stroke();
      }
      // Trodden path up along both edges.
      c.strokeStyle = 'rgba(160,178,210,0.16)';
      c.lineWidth = 8;
      c.lineCap = 'round';
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(hill.cx + side * hill.rx * 0.86, hill.bottom - 6);
        c.quadraticCurveTo(hill.cx + side * hill.rx * 0.95, hill.cy, hill.cx + side * hill.rx * 0.3, hill.top - 6);
        c.stroke();
      }
    }

    // ------------------------------------------------------------ riders

    function makeRiders() {
      riders = [];
      const n = Math.round(WW.clamp(hill.rx / 20, 6, 16));
      for (let i = 0; i < n; i++) {
        const type = WW.pick(rand, SLEDS);
        riders.push({
          p: WW.person(), p2: type === 'sledge' && rand() < 0.3 ? WW.person() : null, type, color: WW.pick(rand, BOBS),
          state: i % 2 ? 'up' : 'down', t: rand() * 0.8, sx: hill.cx + (rand() - 0.5) * hill.rx, sy: hill.bottom, lane: rand() * 1.6 - 0.8, side: rand() < 0.5 ? -1 : 1, wait: rand() * 4, ph: rand() * 6, x: 0, y: 0, lx: 0, ly: 0,
        });
      }
    }

    /** Position on the way down for progress u (0 summit ... 1 end of the run-out). */
    function downPos(rd, u) {
      const x = hill.cx + rd.lane * hill.rx * 0.55 + Math.sin(u * 7 + rd.ph) * 10 * u;
      return { x, y: WW.lerp(hill.top, hill.bottom, u) };
    }

    /** The path back up from the end of the run along the edge, u from bottom (0) to summit (1). */
    function upPos(rd, u) {
      const s = rd.side, x0 = rd.sx, y0 = rd.sy;
      const x1 = hill.cx + s * hill.rx * 0.95, y1 = hill.cy, x2 = hill.cx + s * hill.rx * 0.3, y2 = hill.top - 6;
      const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      return { x: a * x0 + b * x1 + c * x2, y: a * y0 + b * y1 + c * y2 };
    }

    function updateRiders(dt) {
      const tc = tracks.ctx;
      for (const rd of riders) {
        rd.lx = rd.x;
        rd.ly = rd.y;
        if (rd.wait > 0) {
          rd.wait -= dt;
          continue;
        }
        if (rd.state === 'down') {
          // Fast on the slope, slowing down on the run-out.
          const v = rd.t < 0.75 ? 0.07 + rd.t * 0.18 : 0.2 * (1.05 - rd.t) * 3.4;
          rd.t += Math.max(0.02, v) * dt;
          const p = downPos(rd, Math.min(rd.t, 1));
          rd.x = p.x;
          rd.y = p.y;
          tc.strokeStyle = 'rgba(140,160,198,0.4)';
          tc.lineWidth = rd.type === 'sledge' ? 1 : 5;
          if (rd.lx) {
            for (const off of rd.type === 'sledge' ? [-3, 3] : [0]) {
              tc.beginPath();
              tc.moveTo(rd.lx + off, rd.ly);
              tc.lineTo(rd.x + off, rd.y);
              tc.stroke();
            }
          }
          if (rd.t >= 1) {
            rd.state = 'up';
            rd.t = 0;
            rd.side = rd.x < hill.cx ? -1 : 1;
            rd.sx = rd.x;
            rd.sy = rd.y;
            rd.wait = 1 + rand() * 2;
          }
        } else {
          rd.t += (24 / (hill.ry * 2.2)) * dt;
          const p = upPos(rd, Math.min(rd.t, 1));
          rd.x = p.x;
          rd.y = p.y;
          if (rd.t >= 1) {
            rd.state = 'down';
            rd.t = 0;
            rd.lane = rand() * 1.6 - 0.8;
            rd.wait = 1 + rand() * 3;
            rd.lx = 0;
          }
        }
      }
    }

    function drawSled(ctx, rd, x, y) {
      if (rd.type === 'sledge') {
        ctx.strokeStyle = '#5b3a24';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x - 4, y - 8);
        ctx.lineTo(x - 4, y + 9);
        ctx.quadraticCurveTo(x - 4, y + 12, x - 2, y + 12);
        ctx.moveTo(x + 4, y - 8);
        ctx.lineTo(x + 4, y + 9);
        ctx.quadraticCurveTo(x + 4, y + 12, x + 2, y + 12);
        ctx.stroke();
        ctx.fillStyle = '#a0683f';
        for (let i = 0; i < 4; i++) ctx.fillRect(x - 5, y - 7 + i * 4.2, 10, 2.6);
      } else if (rd.type === 'bob') {
        ctx.fillStyle = rd.color;
        ctx.beginPath();
        ctx.ellipse(x, y + 1, 6, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(x - 4, y + 6, 8, 2);
      } else {
        ctx.strokeStyle = rd.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(x, y, 6.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(x - 1, y - 1, 6, Math.PI * 1.1, Math.PI * 1.6);
        ctx.stroke();
      }
    }

    function drawSitting(ctx, p, x, y) {
      ctx.fillStyle = p.jacket;
      ctx.beginPath();
      ctx.ellipse(x, y - 2, 3.4, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8c4a2';
      ctx.beginPath();
      ctx.arc(x, y - 6.5, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.hat;
      ctx.beginPath();
      ctx.arc(x, y - 7.1, 2.2, Math.PI, 0);
      ctx.fill();
    }

    function drawRider(ctx, rd, time) {
      if (!rd.x) return;
      WW.scaled(ctx, rd.x, rd.y, 1.25, () => {
        if (rd.state === 'down') {
          ctx.fillStyle = 'rgba(70,95,140,0.22)';
          ctx.beginPath();
          ctx.ellipse(rd.x + 3, rd.y + 3, 7, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          drawSled(ctx, rd, rd.x, rd.y);
          drawSitting(ctx, rd.p, rd.x, rd.y + 1);
          if (rd.p2) drawSitting(ctx, rd.p2, rd.x, rd.y + 8);
          // Snow spray behind fast riders.
          if (rd.t > 0.2 && rd.t < 0.85 && rd.wait <= 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            for (let i = 0; i < 4; i++) {
              ctx.beginPath();
              ctx.arc(rd.x + (rand() - 0.5) * 10, rd.y - 10 - rand() * 6, 1 + rand(), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else {
          // Pulling the sledge up on a rope; it trails downhill behind.
          const back = upPos(rd, Math.max(0, rd.t - 20 / (hill.ry * 2.2)));
          ctx.strokeStyle = 'rgba(80,60,40,0.6)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(rd.x, rd.y - 5);
          ctx.lineTo(back.x, back.y - 8);
          ctx.stroke();
          drawSled(ctx, rd, back.x, back.y);
          WW.drawWalker(ctx, rd.x, rd.y, rd.p, time, { moving: rd.wait <= 0, phase: rd.ph });
          if (rd.p2) WW.drawWalker(ctx, rd.x + 7, rd.y + 3, rd.p2, time, { moving: rd.wait <= 0, phase: rd.ph + 2 });
        }
      });
    }

    // ------------------------------------------------------------ snowmen

    function updateSnowman(s, dt) {
      if (s.fall > 0) {
        s.fall -= dt;
        if (s.fall <= 0) s.build = 0;
        return;
      }
      if (s.build < 1) {
        s.build = Math.min(1, s.build + dt / 45);
        if (s.build >= 1) s.hold = 90 + rand() * 90;
      } else {
        s.hold -= dt;
        if (s.hold <= 0) s.fall = 2.5;
      }
    }

    function drawSnowman(ctx, s, time) {
      const b = s.build, fade = s.fall > 0 ? s.fall / 2.5 : 1;
      const x = s.x, y = s.y;
      const ball = (cy, r) => {
        ctx.fillStyle = '#d4deec';
        ctx.beginPath();
        ctx.arc(x + 1.5, cy + 1.5, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbfdff';
        ctx.beginPath();
        ctx.arc(x - 0.5, cy - 0.5, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
      };
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(70,95,140,0.22)';
      ctx.beginPath();
      ctx.ellipse(x + 8, y + 3, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      const r1 = 10 * WW.clamp(b / 0.35, 0.15, 1);
      ball(y - r1, r1);
      if (b > 0.35) {
        const r2 = 7.5 * WW.clamp((b - 0.35) / 0.25, 0.2, 1);
        ball(y - 2 * r1 - r2 + 3, r2);
        if (b > 0.6) {
          const r3 = 5.5 * WW.clamp((b - 0.6) / 0.2, 0.2, 1);
          const hy = y - 2 * r1 - 2 * r2 - r3 + 6;
          ball(hy, r3);
          if (b > 0.8) {
            ctx.fillStyle = '#1d1d24';
            ctx.fillRect(x - 2.5, hy - 1, 1.4, 1.4);
            ctx.fillRect(x + 1.1, hy - 1, 1.4, 1.4);
            ctx.fillStyle = '#f77f00';
            ctx.beginPath();
            ctx.moveTo(x, hy + 0.5);
            ctx.lineTo(x + 6, hy + 2);
            ctx.lineTo(x, hy + 2.2);
            ctx.fill();
            ctx.fillStyle = s.hat;
            ctx.fillRect(x - 5, hy - r3 - 1, 10, 2);
            ctx.fillRect(x - 3.2, hy - r3 - 6, 6.4, 5);
            ctx.strokeStyle = '#5b3a24';
            ctx.lineWidth = 1.1;
            const my = y - 2 * r1 - r2 + 3;
            ctx.beginPath();
            ctx.moveTo(x - r2, my);
            ctx.lineTo(x - r2 - 8, my - 6);
            ctx.moveTo(x + r2, my);
            ctx.lineTo(x + r2 + 8, my - 5);
            ctx.stroke();
            ctx.fillStyle = '#1d1d24';
            for (let i = 0; i < 3; i++) ctx.fillRect(x - 0.8, my - 3 + i * 3, 1.6, 1.6);
          }
        }
      }
      ctx.restore();
      // The builder pats the snowman while it grows, then stands beside it.
      const building = b < 1 && s.fall <= 0;
      const kx = x - 16 + (building ? Math.sin(time * 1.3 + s.x) * 4 : 0);
      WW.drawWalker(ctx, kx, y + 2, s.p, time, { moving: building, phase: s.x });
    }

    // ------------------------------------------------------------ snowball fight

    /** A curved wall of snow blocks, open towards its own team. */
    function drawFort(ctx, f, side) {
      const cx = f.x + side * 80, cy = f.y;
      for (const pass of [0, 1]) {
        for (let i = -3; i <= 3; i++) {
          const a = Math.PI + (side < 0 ? Math.PI : 0) + i * 0.26;
          const x = cx + Math.cos(a) * 44, y = cy + Math.sin(a) * 44;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a);
          if (pass === 0) {
            ctx.fillStyle = 'rgba(70,95,140,0.22)';
            ctx.fillRect(-3, -5, 16, 14);
          } else {
            ctx.fillStyle = '#d3deec';
            ctx.fillRect(-6.5, -6.5, 13, 13);
            ctx.fillStyle = '#fbfdff';
            ctx.fillRect(-6.5, -6.5, 13, 8);
          }
          ctx.restore();
        }
      }
    }

    function updateFight(dt) {
      if (!fight) return;
      for (const k of fight.kids) {
        k.duck = Math.max(0, k.duck - dt);
        if (rand() < dt * 0.35) {
          const targets = fight.kids.filter((o) => o.side !== k.side);
          const t = WW.pick(rand, targets);
          balls.push({ x0: k.x, y0: k.y - 8, x1: t.x + (rand() - 0.5) * 30, y1: t.y + (rand() - 0.5) * 16, u: 0, target: t });
          k.duck = 0.4;
        }
      }
      for (const b of balls) {
        b.u += dt / 0.8;
        if (b.u >= 1) {
          for (let i = 0; i < 6; i++) puffs.push({ x: b.x1, y: b.y1, vx: (rand() - 0.5) * 40, vy: -rand() * 30, age: 0 });
          if (Math.hypot(b.target.x - b.x1, b.target.y - b.y1) < 12) b.target.duck = 1;
        }
      }
      balls = balls.filter((b) => b.u < 1);
      for (const p of puffs) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 60 * dt;
      }
      puffs = puffs.filter((p) => p.age < 0.5);
    }

    function drawBall(ctx, b) {
      const x = WW.lerp(b.x0, b.x1, b.u), y = WW.lerp(b.y0, b.y1, b.u), h = Math.sin(b.u * Math.PI) * 28;
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.beginPath();
      ctx.ellipse(x, y + 4, 2.5, 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(120,140,180,0.6)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(x, y - h, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // ------------------------------------------------------------ scene

    function layout() {
      blockers = forest.blockers(12);
      hill = findHill();
      paintBackground();
      tracks = WW.Tracks(W, H, env.dpr, 120);
      placeExtras();
      placeTorches();
      makeRiders();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        layout();
      },

      icons(list) {
        forest.setIcons(list);
        const before = hill;
        blockers = forest.blockers(12);
        const next = findHill();
        if (!before || Math.abs(next.cx - before.cx) > 30 || Math.abs(next.cy - before.cy) > 30 || Math.abs(next.ry - before.ry) > 20) layout();
        else {
          placeExtras();
          placeTorches();
        }
      },

      lights(time, level) {
        const ctx = env.ctx;
        for (const t of torches) {
          const fl = 0.85 + 0.15 * Math.sin(time * 9 + t.ph) * Math.sin(time * 5.3 + t.ph);
          WW.glow(ctx, t.x, t.y - 4, 70, [255, 170, 80], 0.38 * fl * level);
          WW.glow(ctx, t.x, t.y - 18, 9, [255, 220, 150], 0.95 * fl * level);
        }
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        tracks.update(dt);
        updateRiders(dt);
        for (const s of snowmen) updateSnowman(s, dt);
        updateFight(dt);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        tracks.draw(ctx);

        const trees = forest.items();
        for (const it of trees) forest.drawShadow(ctx, it, 'day', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'day', env.dpr) }));
        for (const rd of riders) items.push({ y: rd.y, draw: () => drawRider(ctx, rd, time) });
        for (const s of snowmen) items.push({ y: s.y, draw: () => WW.scaled(ctx, s.x, s.y, 1.4, () => drawSnowman(ctx, s, time)) });
        if (fight) {
          for (const side of [-1, 1]) items.push({ y: fight.y - 30, draw: () => drawFort(ctx, fight, side) });
          for (const k of fight.kids) {
            items.push({
              y: k.y,
              draw: () => WW.scaled(ctx, k.x, k.y, k.duck > 0 ? 1 : 1.35, () => WW.drawWalker(ctx, k.x, k.y, k.p, time, { moving: false })),
            });
          }
        }
        for (const t of torches) {
          items.push({
            y: t.y,
            draw: () => {
              ctx.fillStyle = 'rgba(70,95,140,0.3)';
              ctx.fillRect(t.x, t.y - 1, 12, 2);
              ctx.fillStyle = '#4a3423';
              ctx.fillRect(t.x - 1, t.y - 16, 2, 16);
              ctx.fillStyle = '#ff9f1c';
              ctx.beginPath();
              ctx.ellipse(t.x, t.y - 18, 2.2, 3.2 + Math.sin(time * 12 + t.ph) * 0.6, 0, 0, Math.PI * 2);
              ctx.fill();
            },
          });
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();

        for (const b of balls) drawBall(ctx, b);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        for (const p of puffs) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  });
})(window.WW);
