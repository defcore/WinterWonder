'use strict';
/*
 * Ski slope seen from above: skiers and snowboarders carve down the slope and leave tracks, a
 * chairlift takes them back up. Forests grow where the desktop icons are; skiers steer around them
 * and the lift is built where there are the fewest icons.
 */
(function (WW) {
  const SHADOW = { x: 18, y: 10 }; // offset of shadows of things high above the snow (lift)

  WW.scene('ski', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let tracks = null;
    const forest = WW.Forest({ palette: 'day' });
    let blockers = [];
    let lift = null;
    let chairs = [];
    let skiers = [];
    let iconsNow = [];
    let masts = [];

    /** Floodlight poles in a loose grid over the free slope (away from forests and the lift). */
    function placeMasts() {
      masts = [];
      for (let y = 170; y < H - 120; y += 280) {
        for (let x = 140; x < W - 80; x += 380) {
          const px = x + (Math.round((y - 170) / 280) % 2) * 190;
          if (px > W - 60) continue;
          if (blockers.some((b) => WW.inside(WW.inflate(b, 20), px, y))) continue;
          if (Math.abs(px - liftXAt(y)) < 90) continue;
          masts.push({ x: px, y });
        }
      }
    }
    const rand = Math.random;

    // ------------------------------------------------------------ background

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.3, H);
      // Not pure white: a blue-grey slope with visible relief is easier on the eyes and lets
      // the white desktop labels stand out.
      g.addColorStop(0, '#dfe7f1');
      g.addColorStop(1, '#c8d5e5');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 7, { dark: [80, 105, 150, 0.12], light: [245, 249, 253, 0.45], count: 1.6 });
      // Groomed corduroy stripes from the snow groomer, running down the hill.
      c.strokeStyle = 'rgba(255,255,255,0.10)';
      c.lineWidth = 1;
      for (let x = 0; x < W; x += 5) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + W * 0.03, H);
        c.stroke();
      }
      // Gentle moguls: soft shaded arcs.
      const r = WW.rng(99);
      for (let i = 0; i < (W * H) / 40000; i++) {
        const x = r() * W, y = r() * H, rad = 14 + r() * 26;
        c.fillStyle = WW.radial(c, x, y, rad, [120, 145, 185, 0.16], rad * 0.2);
        c.beginPath();
        c.ellipse(x, y, rad * 1.4, rad, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    // ------------------------------------------------------------ chairlift

    /** Column with the fewest icons (and away from the screen edges) for the lift. */
    function chooseLiftX() {
      let best = null;
      const steps = 24;
      for (let i = 0; i <= steps; i++) {
        const x = W * (0.22 + 0.56 * (i / steps));
        const band = { x: x - 50, y: 0, w: 100, h: H };
        let cost = 0;
        for (const b of blockers) if (WW.overlap(band, b)) cost += 1;
        cost += Math.abs(x - W * 0.5) / W; // prefer the middle a little
        if (!best || cost < best.cost) best = { x, cost };
      }
      return best.x;
    }

    function buildLift(force) {
      const x = chooseLiftX();
      if (lift && !force) {
        // Keep the lift where it is unless icons moved onto it.
        const band = { x: lift.bottom.x - 40, y: 0, w: 80, h: H };
        if (!blockers.some((b) => WW.overlap(band, b))) return;
        if (Math.abs(x - lift.bottom.x) < 30) return;
      }
      const slant = W * 0.05;
      const bottom = { x: x - slant / 2, y: H - 70 };
      const top = { x: x + slant / 2, y: 62 };
      const dx = top.x - bottom.x, dy = top.y - bottom.y;
      const len = Math.hypot(dx, dy);
      const u = { x: dx / len, y: dy / len };
      const n = { x: -u.y, y: u.x }; // points right of the up direction
      lift = { bottom, top, len, u, n, gap: 8, speed: 32 };
      const spacing = 62;
      const count = Math.floor((2 * len) / spacing);
      chairs = [];
      for (let i = 0; i < count; i++) {
        chairs.push({ s: (i * 2 * len) / count, riders: i * 2 * len / count < len ? riders() : [] });
      }
    }

    function riders() {
      const n = rand() < 0.2 ? 0 : rand() < 0.6 ? 1 : 2;
      const out = [];
      for (let i = 0; i < n; i++) out.push({ ...WW.person(), board: rand() < 0.25 });
      return out;
    }

    /** Point and side of a chair at loop position s: up side right of the line, down side left. */
    function chairPos(s) {
      const L = lift.len;
      if (s < L) {
        const k = s / L;
        return { x: WW.lerp(lift.bottom.x, lift.top.x, k) + lift.n.x * lift.gap, y: WW.lerp(lift.bottom.y, lift.top.y, k) + lift.n.y * lift.gap, up: true };
      }
      const k = (s - L) / L;
      return { x: WW.lerp(lift.top.x, lift.bottom.x, k) - lift.n.x * lift.gap, y: WW.lerp(lift.top.y, lift.bottom.y, k) - lift.n.y * lift.gap, up: false };
    }

    /** x of the lift line at height y (for keeping skiers off it). */
    function liftXAt(y) {
      const k = WW.clamp((y - lift.bottom.y) / (lift.top.y - lift.bottom.y), 0, 1);
      return WW.lerp(lift.bottom.x, lift.top.x, k);
    }

    function updateLift(dt) {
      const L = lift.len;
      for (const c of chairs) {
        const before = c.s;
        c.s += lift.speed * dt;
        if (before < L && c.s >= L) {
          // Arrived at the top: riders get off and ski down.
          c.riders.forEach((p, i) => spawnSkier(p, i));
          c.riders = [];
        }
        if (c.s >= 2 * L) {
          c.s -= 2 * L;
          c.riders = skiers.length < maxSkiers() ? riders() : [];
        }
      }
    }

    function maxSkiers() {
      return Math.round(WW.clamp((W * H) / 110000, 5, 16));
    }

    function drawLiftShadows(ctx) {
      const { bottom, top, n, gap } = lift;
      ctx.strokeStyle = 'rgba(60,80,120,0.2)';
      ctx.lineWidth = 1.2;
      for (const side of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(bottom.x + n.x * gap * side + SHADOW.x * 0.3, bottom.y + n.y * gap * side + SHADOW.y * 0.3);
        ctx.lineTo(top.x + n.x * gap * side + SHADOW.x, top.y + n.y * gap * side + SHADOW.y);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(80,100,140,0.14)';
      for (const c of chairs) {
        const p = chairPos(c.s);
        ctx.beginPath();
        ctx.ellipse(p.x + SHADOW.x, p.y + SHADOW.y, 7, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Tower shadows: long thin strokes away from the light.
      for (const t of towers()) {
        ctx.strokeStyle = 'rgba(80,100,140,0.2)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(t.x + SHADOW.x, t.y + SHADOW.y);
        ctx.stroke();
      }
    }

    function towers() {
      const out = [];
      const n = Math.max(1, Math.floor(lift.len / 170));
      for (let i = 1; i <= n; i++) {
        const k = i / (n + 1);
        out.push({ x: WW.lerp(lift.bottom.x, lift.top.x, k), y: WW.lerp(lift.bottom.y, lift.top.y, k) });
      }
      return out;
    }

    function drawStation(ctx, p, away) {
      // Building behind the bull wheel, seen from above: roof with snow and a ridge.
      const { u, n } = lift;
      const cx = p.x + u.x * away * 26, cy = p.y + u.y * away * 26;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(n.y, n.x));
      ctx.fillStyle = 'rgba(70,90,130,0.22)';
      ctx.fillRect(-26 + 5, -16 + 5, 52, 32);
      ctx.fillStyle = '#8c5a3c';
      ctx.fillRect(-26, -16, 52, 32);
      ctx.fillStyle = '#f5f8fc';
      ctx.fillRect(-24, -14, 48, 13);
      ctx.fillStyle = '#d7e1ee';
      ctx.fillRect(-24, 1, 48, 13);
      ctx.fillStyle = '#a7b4c6';
      ctx.fillRect(-25, -1, 50, 2);
      ctx.restore();
      // Bull wheel
      ctx.strokeStyle = '#4a4f5c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, lift.gap, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawLift(ctx, time) {
      const { bottom, top, n, gap } = lift;
      drawStation(ctx, bottom, -1);
      drawStation(ctx, top, 1);
      // Towers: cross beam across both cables.
      for (const t of towers()) {
        ctx.strokeStyle = '#5b6170';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(t.x - n.x * (gap + 5), t.y - n.y * (gap + 5));
        ctx.lineTo(t.x + n.x * (gap + 5), t.y + n.y * (gap + 5));
        ctx.stroke();
        ctx.fillStyle = '#3d4250';
        ctx.fillRect(t.x - 2.5, t.y - 2.5, 5, 5);
      }
      ctx.strokeStyle = 'rgba(45,50,62,0.85)';
      ctx.lineWidth = 1;
      for (const side of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(bottom.x + n.x * gap * side, bottom.y + n.y * gap * side);
        ctx.lineTo(top.x + n.x * gap * side, top.y + n.y * gap * side);
        ctx.stroke();
      }
      const ang = Math.atan2(n.y, n.x);
      for (const c of chairs) {
        const p = chairPos(c.s);
        const sway = Math.sin(time * 1.3 + c.s * 0.05) * 0.06;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ang + sway);
        // Bench across the line of travel, backrest on the downhill side of the chair.
        ctx.fillStyle = '#39404f';
        ctx.fillRect(-8, -2, 16, 5);
        ctx.fillStyle = '#e63946';
        ctx.fillRect(-8, p.up ? 3 : -4, 16, 1.6);
        ctx.restore();
        c.riders.forEach((r, i) => {
          const off = (i - (c.riders.length - 1) / 2) * 7;
          const x = p.x + n.x * off, y = p.y + n.y * off;
          ctx.fillStyle = r.jacket;
          ctx.beginPath();
          ctx.ellipse(x, y - 1, 3.2, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = r.hat;
          ctx.beginPath();
          ctx.arc(x, y - 4.5, 2.1, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }

    // ------------------------------------------------------------ skiers

    function spawnSkier(p, i = 0, at = null) {
      const start = at || {
        x: lift.top.x + lift.n.x * (24 + i * 10) * (rand() < 0.5 ? -1 : 1),
        y: lift.top.y + 22 + i * 6,
      };
      skiers.push({
        p: { ...p, size: 1.05 + rand() * 0.25 },
        x: start.x, y: start.y, heading: Math.PI / 2,
        speed: 55 + rand() * 55, phase: rand() * 6.28, freq: 1.2 + rand() * 1.4,
        amp: 0.45 + rand() * 0.7, drift: 0, lane: W * (0.08 + rand() * 0.84), state: 'down', board: p.board,
      });
    }

    function updateSkiers(dt) {
      const tc = tracks.ctx;
      for (const s of skiers) {
        const px = s.x, py = s.y;
        if (s.state === 'down') {
          s.phase += s.freq * dt;
          const dir = { x: Math.cos(s.heading), y: Math.sin(s.heading) };
          // Steering: away from forests, the lift line and the screen edges.
          let push = WW.avoid(s.x, s.y, 0, 1, blockers, 110);
          const lx = liftXAt(s.y);
          if (Math.abs(s.x - lx) < 55 && s.y > lift.top.y + 30) push += s.x < lx ? -0.8 : 0.8;
          push += WW.clamp((s.lane - s.x) / 160, -0.6, 0.6);
          if (s.x < 50) push += 0.9;
          if (s.x > W - 50) push -= 0.9;
          s.drift = WW.lerp(s.drift, WW.clamp(push, -1, 1), Math.min(1, dt * 2));
          const target = Math.PI / 2 + s.amp * Math.sin(s.phase) - s.drift * 0.9;
          s.heading = WW.lerp(s.heading, target, Math.min(1, dt * 6));
          // Faster when pointing down the hill.
          const v = s.speed * (0.55 + 0.45 * Math.sin(s.heading));
          s.x += Math.cos(s.heading) * v * dt;
          s.y += Math.sin(s.heading) * v * dt;
          if (s.y > H - 95) s.state = 'walk';
          // Tracks: two thin lines for skis, one wide groove for a snowboard.
          const nx = -dir.y, ny = dir.x;
          if (s.board) {
            tc.strokeStyle = 'rgba(240,245,252,0.55)';
            tc.lineWidth = 3.6;
            tc.beginPath();
            tc.moveTo(px, py);
            tc.lineTo(s.x, s.y);
            tc.stroke();
          } else {
            tc.strokeStyle = 'rgba(245,248,253,0.7)';
            tc.lineWidth = 1;
            for (const o of [-2.2, 2.2]) {
              tc.beginPath();
              tc.moveTo(px + nx * o, py + ny * o);
              tc.lineTo(s.x + nx * o, s.y + ny * o);
              tc.stroke();
            }
          }
        } else {
          // Glide to the bottom station and queue for the lift.
          const dx = lift.bottom.x - s.x, dy = lift.bottom.y + 18 - s.y;
          const d = Math.hypot(dx, dy);
          if (d < 10) { s.gone = true; continue; }
          s.heading = WW.lerp(s.heading, Math.atan2(dy, dx), Math.min(1, dt * 3));
          s.phase += dt * 6;
          const v = 38;
          s.x += Math.cos(s.heading) * v * dt;
          s.y += Math.sin(s.heading) * v * dt;
        }
      }
      skiers = skiers.filter((s) => !s.gone);
    }

    // ------------------------------------------------------------ scene

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        paintBackground();
        tracks = WW.Tracks(W, H, env.dpr, 90);
        blockers = forest.blockers();
        buildLift(true);
        placeMasts();
        skiers = [];
        // Start with people already on the slope.
        const n = Math.round(maxSkiers() * 0.6);
        for (let i = 0; i < n; i++) {
          spawnSkier({ ...WW.person(), board: rand() < 0.25 }, 0, { x: W * (0.1 + rand() * 0.8), y: H * (0.1 + rand() * 0.6) });
        }
      },

      icons(list) {
        iconsNow = list;
        forest.setIcons(list);
        blockers = forest.blockers();
        buildLift(false);
        placeMasts();
      },

      /** Night skiing: floodlights on the lift towers and along the slope, lit station windows. */
      lights(time, level) {
        const ctx = env.ctx;
        for (const t of towers()) {
          for (const side of [-1, 1]) {
            WW.glow(ctx, t.x + lift.n.x * 70 * side, t.y + lift.n.y * 70 * side + 20, 120, [255, 240, 205], 0.28 * level);
          }
          WW.glow(ctx, t.x, t.y, 9, [255, 250, 225], 0.9 * level);
        }
        for (const m of masts) {
          WW.glow(ctx, m.x, m.y + 25, 130, [255, 240, 205], 0.26 * level);
          WW.glow(ctx, m.x, m.y, 7, [255, 250, 225], 0.9 * level);
        }
        for (const p of [lift.top, lift.bottom]) WW.glow(ctx, p.x, p.y, 60, [255, 200, 130], 0.4 * level);
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        updateLift(dt);
        updateSkiers(dt);
        tracks.update(dt);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        tracks.draw(ctx);
        const trees = forest.items();
        for (const it of trees) forest.drawShadow(ctx, it, 'day', env.dpr);
        drawLiftShadows(ctx);

        // Trees and skiers sorted by depth so a skier passes in front of or behind a tree.
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'day', env.dpr) }));
        for (const s of skiers) items.push({ y: s.y, draw: () => WW.drawSkier(ctx, s.x, s.y, s.heading, { ...s.p, board: s.board }, s.phase) });
        for (const m of masts) {
          items.push({
            y: m.y,
            draw: () => {
              ctx.strokeStyle = 'rgba(60,80,120,0.25)';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(m.x, m.y);
              ctx.lineTo(m.x + 22, m.y + 12);
              ctx.stroke();
              ctx.fillStyle = '#4a4f5c';
              ctx.fillRect(m.x - 1.2, m.y - 22, 2.4, 22);
              ctx.fillStyle = '#2f333d';
              ctx.fillRect(m.x - 5, m.y - 25, 10, 4);
            },
          });
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();

        drawLift(ctx, time);
      },
    };
  });
})(window.WW);
