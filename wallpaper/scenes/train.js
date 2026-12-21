'use strict';
/*
 * Winter railway seen from above. A steam train crosses the screen on a line through the free
 * part of the screen; where the line runs under the forests at the desktop icons it disappears
 * into a tunnel through a rocky hill. It stops at a small station where people wait, crosses a
 * frozen river on a stone bridge and leaves a trail of steam. At night the carriage windows, the
 * headlamp and the station lamps glow.
 */
(function (WW) {
  const STEP = 4; // spacing of the precomputed track points
  const CARS = [
    { kind: 'loco', len: 46 },
    { kind: 'tender', len: 22 },
    { kind: 'coach', len: 40, roof: '#7a1f2b' },
    { kind: 'coach', len: 40, roof: '#245c3d' },
    { kind: 'coach', len: 40, roof: '#7a1f2b' },
  ];
  const GAP = 4;
  const TRAIN_LEN = CARS.reduce((a, c) => a + c.len + GAP, 0);

  WW.scene('train', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let blockers = [];
    let line = null; // { pts: [{x, y, s}], len, y, a, f, p }
    let tunnels = [];
    let river = null;
    let station = null;
    let train = null;
    let nextTrain = 2;
    let lastDir = -1; // trains run left and right in turn
    let steam = [];
    let waiting = [];
    let walkers = [];
    const forest = WW.Forest({ palette: 'day', density: 1.1, types: { spruce: 5, fir: 3, pine: 2, snowy: 2 } });
    const rand = Math.random;

    // ------------------------------------------------------------ track geometry

    function chooseLine() {
      let best = null;
      for (let i = 0; i <= 20; i++) {
        const y = H * (0.28 + 0.5 * (i / 20));
        let cost = 0;
        for (const b of blockers) if (b.y < y + 40 && b.y + b.h > y - 40) cost += b.w;
        cost += Math.abs(y - H * 0.55) * 0.4;
        if (!best || cost < best.cost) best = { y, cost };
      }
      const l = { y: best.y, a: Math.min(46, H * 0.05), f: (Math.PI * 2) / (W * 1.1), p: 1.3 };
      const yAt = (x) => l.y + Math.sin(x * l.f + l.p) * l.a + Math.sin(x * l.f * 2.7 + 0.4) * l.a * 0.25;
      l.pts = [];
      let s = 0, prev = null;
      for (let x = -40; x <= W + 40; x += STEP) {
        const pt = { x, y: yAt(x) };
        if (prev) s += Math.hypot(pt.x - prev.x, pt.y - prev.y);
        pt.s = s;
        l.pts.push(pt);
        prev = pt;
      }
      l.len = s;
      return l;
    }

    /** Point and direction on the track at arc length s (clamped to the ends, extended beyond them). */
    function at(s) {
      const pts = line.pts;
      if (s <= 0) {
        const a = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        return { x: pts[0].x + Math.cos(a) * s, y: pts[0].y + Math.sin(a) * s, a };
      }
      if (s >= line.len) {
        const n = pts.length - 1, a = Math.atan2(pts[n].y - pts[n - 1].y, pts[n].x - pts[n - 1].x);
        return { x: pts[n].x + Math.cos(a) * (s - line.len), y: pts[n].y + Math.sin(a) * (s - line.len), a };
      }
      let lo = 0, hi = pts.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (pts[mid].s < s) lo = mid; else hi = mid;
      }
      const p0 = pts[lo], p1 = pts[hi], t = (s - p0.s) / (p1.s - p0.s || 1);
      return { x: WW.lerp(p0.x, p1.x, t), y: WW.lerp(p0.y, p1.y, t), a: Math.atan2(p1.y - p0.y, p1.x - p0.x) };
    }

    /** Stretches of track that run under a forest: tunnels, with a little margin for the portals. */
    function findTunnels() {
      tunnels = [];
      let cur = null;
      for (const pt of line.pts) {
        const under = blockers.some((b) => WW.inside(WW.inflate(b, -6), pt.x, pt.y));
        if (under && !cur) cur = { s0: pt.s, s1: pt.s };
        if (under) cur.s1 = pt.s;
        if (!under && cur) {
          tunnels.push(cur);
          cur = null;
        }
      }
      if (cur) tunnels.push(cur);
      for (const t of tunnels) {
        t.s0 -= 10;
        t.s1 += 10;
      }
      // The line comes out of a hill at both screen edges.
      tunnels.push({ s0: -1e6, s1: 110 }, { s0: line.len - 110, s1: 1e6 });
    }

    const inTunnel = (s) => tunnels.some((t) => s > t.s0 + 6 && s < t.s1 - 6);

    function placeStation() {
      let best = null;
      for (let s = line.len * 0.25; s < line.len * 0.75; s += 20) {
        const p = at(s);
        const spot = { x: p.x, y: p.y + 34 };
        if (tunnels.some((t) => s > t.s0 - 90 && s < t.s1 + 90)) continue;
        if (river && Math.abs(p.x - riverX(p.y)) < 140) continue;
        let d = Infinity;
        for (const b of blockers) {
          const dx = Math.max(b.x - spot.x, 0, spot.x - b.x - b.w), dy = Math.max(b.y - spot.y, 0, spot.y - b.y - b.h);
          d = Math.min(d, Math.hypot(dx, dy));
        }
        const score = Math.min(d, 120) - Math.abs(s - line.len / 2) * 0.05;
        if (!best || score > best.score) best = { s, score };
      }
      if (!best) return null;
      const p = at(best.s);
      return { s: best.s, x: p.x, y: p.y, a: p.a };
    }

    function chooseRiver() {
      let best = null;
      for (let i = 2; i <= 18; i++) {
        const x = W * (i / 20);
        let cost = 0;
        for (const b of blockers) if (b.x < x + 30 && b.x + b.w > x - 30) cost += b.h;
        cost += Math.abs(x - W * 0.3) * 0.2;
        if (!best || cost < best.cost) best = { x, cost };
      }
      return { x: best.x, a: 26, f: (Math.PI * 2) / (H * 0.9) };
    }

    const riverX = (y) => river.x + Math.sin(y * river.f + 0.7) * river.a;

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#f5f8fc');
      g.addColorStop(1, '#e4ebf5');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 27, { dark: [110, 135, 180, 0.06], light: [255, 255, 255, 0.6] });
      // Frozen river with snowy banks.
      const riverPath = (w) => {
        c.beginPath();
        for (let y = -10; y <= H + 10; y += 8) {
          if (y === -10) c.moveTo(riverX(y), y); else c.lineTo(riverX(y), y);
        }
        c.lineWidth = w;
        c.stroke();
      };
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(140,165,205,0.35)';
      riverPath(64);
      c.strokeStyle = '#a9cfe6';
      riverPath(50);
      c.strokeStyle = 'rgba(255,255,255,0.45)';
      riverPath(18);
      // Ballast, sleepers and rails.
      c.lineCap = 'butt';
      const path = (off) => {
        c.beginPath();
        line.pts.forEach((p, i) => {
          const q = line.pts[Math.min(i + 1, line.pts.length - 1)], r = line.pts[Math.max(i - 1, 0)];
          const a = Math.atan2(q.y - r.y, q.x - r.x);
          const x = p.x - Math.sin(a) * off, y = p.y + Math.cos(a) * off;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        });
      };
      path(0);
      c.strokeStyle = 'rgba(120,130,150,0.35)';
      c.lineWidth = 24;
      c.stroke();
      path(0);
      c.strokeStyle = '#b7b0a6';
      c.lineWidth = 18;
      c.stroke();
      for (let s = 0; s < line.len; s += 8) {
        const p = at(s);
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.a);
        c.fillStyle = '#6b4a34';
        c.fillRect(-1.6, -8, 3.2, 16);
        c.restore();
      }
      c.strokeStyle = '#59606e';
      c.lineWidth = 1.6;
      for (const off of [-4.5, 4.5]) {
        path(off);
        c.stroke();
      }
      // Snow between the sleepers on the edges.
      c.strokeStyle = 'rgba(255,255,255,0.55)';
      c.lineWidth = 3;
      for (const off of [-10, 10]) {
        path(off);
        c.stroke();
      }
      // Stone bridge where the line crosses the river.
      let cross = null;
      for (const p of line.pts) if (Math.abs(p.x - riverX(p.y)) < STEP) cross = p;
      if (cross) {
        const p = at(cross.s);
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.a);
        c.fillStyle = 'rgba(60,80,120,0.3)';
        c.fillRect(-40, 12, 80, 8);
        for (const x of [-26, 0, 26]) {
          c.fillStyle = 'rgba(60,80,120,0.25)';
          c.beginPath();
          c.ellipse(x + 4, 26, 6, 9, 0, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = '#8f8a84';
        c.fillRect(-40, -13, 80, 26);
        c.fillStyle = '#a7a29b';
        c.fillRect(-40, -13, 80, 4);
        c.fillRect(-40, 9, 80, 4);
        c.fillStyle = '#b7b0a6';
        c.fillRect(-40, -8, 80, 16);
        for (let x = -38; x < 40; x += 8) {
          c.fillStyle = '#6b4a34';
          c.fillRect(x, -8, 3.2, 16);
        }
        c.strokeStyle = '#59606e';
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(-40, -4.5);
        c.lineTo(40, -4.5);
        c.moveTo(-40, 4.5);
        c.lineTo(40, 4.5);
        c.stroke();
        c.restore();
      }
      // Rocky hills over the tunnels, on top of the track.
      for (const t of tunnels) {
        const a = at(Math.max(0, t.s0)), b = at(Math.min(line.len, t.s1)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const rx = Math.max(40, Math.abs(b.x - a.x) / 2 + 26), ry = 58;
        c.save();
        c.filter = 'blur(3px)';
        c.fillStyle = 'rgba(110,120,140,0.35)';
        c.beginPath();
        c.ellipse(mx + 8, my + 10, rx, ry, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
        c.fillStyle = '#9aa3b2';
        c.beginPath();
        c.ellipse(mx, my, rx, ry, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#eef3f9';
        c.beginPath();
        c.ellipse(mx - 6, my - 8, rx * 0.85, ry * 0.7, 0, 0, Math.PI * 2);
        c.fill();
        // Rocks poking out of the snow.
        const r = WW.rng(Math.round(mx));
        for (let i = 0; i < 9; i++) {
          const a = r() * Math.PI * 2, d = 0.3 + r() * 0.6;
          c.fillStyle = WW.pick(r, ['#8d95a3', '#a3aab6', '#7b8391']);
          c.beginPath();
          c.ellipse(mx + Math.cos(a) * rx * d, my + Math.sin(a) * ry * d, 3 + r() * 6, 2 + r() * 3, r(), 0, Math.PI * 2);
          c.fill();
        }
      }
      // Station platform below the track.
      if (station) {
        c.save();
        c.translate(station.x, station.y);
        c.rotate(station.a);
        c.fillStyle = 'rgba(70,95,140,0.25)';
        c.fillRect(-66, 17, 136, 26);
        c.fillStyle = '#c7c3bd';
        c.fillRect(-70, 13, 140, 24);
        c.fillStyle = '#f2f5f9';
        c.fillRect(-70, 13, 140, 3);
        c.restore();
      }
    }

    function drawPortals(ctx) {
      for (const t of tunnels) {
        for (const [s, side] of [[t.s0, -1], [t.s1, 1]]) {
          if (s < 4 || s > line.len - 4) continue;
          const p = at(s);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.a);
          ctx.fillStyle = '#7b7f8a';
          ctx.fillRect(side * 2 - 4, -16, 8, 32);
          ctx.fillStyle = '#1b1d24';
          ctx.fillRect(side > 0 ? -6 : -2, -11, 8, 22);
          ctx.fillStyle = '#f3f6fa';
          ctx.fillRect(side * 2 - 5, -17, 10, 3);
          ctx.restore();
        }
      }
    }

    function drawStationHouse(ctx) {
      ctx.save();
      ctx.translate(station.x, station.y);
      ctx.rotate(station.a);
      ctx.fillStyle = 'rgba(70,95,140,0.28)';
      ctx.fillRect(-30, 42, 64, 34);
      ctx.fillStyle = '#c98b5a';
      ctx.fillRect(-34, 64, 60, 10);
      ctx.fillStyle = '#5d6b80';
      for (const x of [-26, -12, 8]) ctx.fillRect(x, 66, 6, 5);
      ctx.fillStyle = '#7b3f2a';
      ctx.fillRect(-36, 38, 64, 28);
      ctx.fillStyle = '#f4f7fb';
      ctx.fillRect(-36, 38, 64, 13);
      ctx.fillStyle = '#d6e0ec';
      ctx.fillRect(-36, 51, 64, 13);
      // Clock and lamp posts on the platform.
      ctx.fillStyle = '#1f2a33';
      for (const x of [-60, 56]) ctx.fillRect(x, 20, 2, 12);
      ctx.fillStyle = '#ffe1a0';
      for (const x of [-60, 56]) ctx.fillRect(x - 1.5, 17, 5, 4);
      ctx.restore();
    }

    // ------------------------------------------------------------ train

    function startTrain() {
      const dir = -lastDir;
      lastDir = dir;
      train = { dir, s: dir > 0 ? -TRAIN_LEN - 20 : line.len + TRAIN_LEN + 20, v: 75, stop: 0, stopped: false, puff: 0 };
    }

    function updateTrain(dt) {
      if (!train) {
        nextTrain -= dt;
        if (nextTrain <= 0) startTrain();
        return;
      }
      const t = train;
      // Slow down for the station and wait there; the front of the train stops past the platform middle.
      if (station && !t.stopped) {
        const target = station.s + t.dir * TRAIN_LEN * 0.45;
        const dist = (target - t.s) * t.dir;
        if (dist > 0 && dist < 160) t.v = Math.max(6, 75 * Math.sqrt(dist / 160));
        if (dist <= 0 && dist > -20) {
          t.stopped = true;
          t.stop = 9;
          t.v = 0;
        }
      }
      if (t.stop > 0) {
        t.stop -= dt;
        if (t.stop <= 0) t.v = 4;
      } else if (t.v < 75) t.v = Math.min(75, t.v + 18 * dt);
      t.s += t.dir * t.v * dt;
      // Steam from the chimney, more while pulling away.
      const head = at(t.s - t.dir * 12);
      t.puff -= dt;
      if (t.puff <= 0 && !inTunnel(t.s)) {
        t.puff = t.stop > 0 ? 0.9 : t.v < 40 ? 0.18 : 0.3;
        steam.push({ x: head.x, y: head.y - 10, r: 4, age: 0, vx: -Math.cos(head.a) * t.dir * 10 + 6, vy: -8 });
      }
      if ((t.dir > 0 && t.s > line.len + TRAIN_LEN + 40) || (t.dir < 0 && t.s < -TRAIN_LEN - 40)) {
        train = null;
        nextTrain = 8 + rand() * 12;
      }
    }

    /** Cars from the front: each with its middle arc length. */
    function cars() {
      const out = [];
      let off = 0;
      for (const c of CARS) {
        const mid = train.s - train.dir * (off + c.len / 2);
        out.push({ ...c, mid });
        off += c.len + GAP;
      }
      return out;
    }

    function drawCar(ctx, car, time) {
      const p = at(car.mid);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a + (train.dir < 0 ? Math.PI : 0));
      const L = car.len / 2;
      ctx.fillStyle = 'rgba(60,80,120,0.28)';
      ctx.fillRect(-L + 4, -8, car.len, 18);
      if (car.kind === 'loco') {
        // Boiler in front, cab behind; the front is +x.
        ctx.fillStyle = '#1f2229';
        ctx.fillRect(-L, -8, car.len, 16);
        ctx.fillStyle = '#2f343f';
        ctx.beginPath();
        ctx.roundRect(-L + 16, -6, car.len - 18, 12, 6);
        ctx.fill();
        ctx.fillStyle = '#c1121f';
        ctx.fillRect(-L, -8, car.len, 1.6);
        ctx.fillRect(-L, 6.4, car.len, 1.6);
        ctx.fillStyle = '#121418';
        ctx.beginPath();
        ctx.arc(L - 9, 0, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d4a017';
        ctx.beginPath();
        ctx.arc(L - 20, 0, 2.6, 0, Math.PI * 2);
        ctx.fill();
        // Cab roof with snow.
        ctx.fillStyle = '#3a1d1d';
        ctx.fillRect(-L - 1, -9, 16, 18);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(-L, -8, 14, 7);
        // Cow catcher.
        ctx.fillStyle = '#c1121f';
        ctx.beginPath();
        ctx.moveTo(L, -7);
        ctx.lineTo(L + 6, 0);
        ctx.lineTo(L, 7);
        ctx.fill();
      } else if (car.kind === 'tender') {
        ctx.fillStyle = '#23262e';
        ctx.fillRect(-L, -8, car.len, 16);
        ctx.fillStyle = '#121212';
        ctx.fillRect(-L + 3, -5, car.len - 6, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(-L + 3, -5, car.len - 6, 3);
      } else {
        ctx.fillStyle = car.roof;
        ctx.beginPath();
        ctx.roundRect(-L, -8.5, car.len, 17, 3);
        ctx.fill();
        // Snow on the roof, thicker on the upper side.
        ctx.fillStyle = 'rgba(250,252,255,0.92)';
        ctx.beginPath();
        ctx.roundRect(-L + 2, -7, car.len - 4, 8, 3);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(-L + 2, 4, car.len - 4, 1.2);
      }
      ctx.restore();
    }

    function drawSteam(ctx) {
      for (const p of steam) {
        const a = 0.7 * (1 - p.age / 4);
        ctx.fillStyle = `rgba(150,158,175,${a * 0.5})`;
        ctx.beginPath();
        ctx.arc(p.x + 2, p.y + 2, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(250,251,253,${a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ------------------------------------------------------------ people at the station

    function updatePeople(dt) {
      if (!station) return;
      const boarding = train && train.stop > 0;
      for (const w of waiting) {
        if (boarding) w.board = Math.min(1, w.board + dt / 3);
      }
      if (boarding && !train.swapped) {
        train.swapped = true;
        // Arriving passengers walk off along the line, away from the station.
        for (let i = 0; i < 3; i++) walkers.push({ p: WW.person(), u: (rand() - 0.5) * 60, off: 24, v: (rand() < 0.5 ? -1 : 1) * (10 + rand() * 6), age: 0, ph: rand() * 6 });
      }
      waiting = waiting.filter((w) => w.board < 1);
      if (!boarding && waiting.length < 5 && rand() < dt * 0.2) waiting.push({ p: WW.person(), u: (rand() - 0.5) * 110, off: 22 + rand() * 8, board: 0, ph: rand() * 6 });
      for (const w of walkers) {
        w.age += dt;
        w.u += w.v * dt;
        if (w.age > 2) w.off += 8 * dt;
      }
      walkers = walkers.filter((w) => w.age < 12);
    }

    function stationPoint(u, off) {
      const c = Math.cos(station.a), s = Math.sin(station.a);
      return { x: station.x + c * u - s * off, y: station.y + s * u + c * off };
    }

    // ------------------------------------------------------------ scene

    function layout() {
      blockers = forest.blockers(8);
      line = chooseLine();
      findTunnels();
      river = chooseRiver();
      station = placeStation();
      waiting = [];
      walkers = [];
      if (station) for (let i = 0; i < 4; i++) waiting.push({ p: WW.person(), u: (rand() - 0.5) * 110, off: 22 + rand() * 8, board: 0, ph: rand() * 6 });
      paintBackground();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        layout();
        train = null;
        nextTrain = 1;
      },

      icons(list) {
        forest.setIcons(list);
        blockers = forest.blockers(8);
        // Keep the line, the station and the running train unless the line has to move.
        const next = chooseLine();
        if (line && Math.abs(next.y - line.y) < 30) {
          findTunnels();
          paintBackground();
        } else layout();
        if (train && (train.s < -TRAIN_LEN - 40 || train.s > line.len + TRAIN_LEN + 40)) train = null;
      },

      lights(time, level) {
        const ctx = env.ctx;
        if (station) {
          for (const u of [-60, 56]) {
            const p = stationPoint(u + 1, 18);
            WW.glow(ctx, p.x, p.y, 60, [255, 205, 130], 0.4 * level);
            WW.glow(ctx, p.x, p.y, 7, [255, 235, 180], 0.9 * level);
          }
          for (const x of [-23, -9, 11]) {
            const p = stationPoint(x, 70);
            WW.glow(ctx, p.x, p.y, 18, [255, 200, 120], 0.6 * level);
          }
        }
        if (!train) return;
        for (const car of cars()) {
          if (inTunnel(car.mid)) continue;
          if (car.kind === 'coach') {
            const p = at(car.mid);
            const nx = -Math.sin(p.a), ny = Math.cos(p.a);
            for (let i = -1; i <= 1; i++) {
              for (const side of [-1, 1]) {
                const x = p.x + Math.cos(p.a) * i * 12 + nx * side * 10, y = p.y + Math.sin(p.a) * i * 12 + ny * side * 10;
                WW.glow(ctx, x, y, 9, [255, 210, 140], 0.6 * level);
              }
            }
          }
          if (car.kind === 'loco') {
            const p = at(car.mid + train.dir * (car.len / 2 + 6));
            WW.glow(ctx, p.x, p.y, 16, [255, 240, 200], 0.9 * level);
            const q = at(car.mid + train.dir * (car.len / 2 + 70));
            WW.glow(ctx, q.x, q.y, 60, [255, 235, 190], 0.3 * level);
          }
        }
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        updateTrain(dt);
        updatePeople(dt);
        for (const p of steam) {
          p.age += dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.r += 5 * dt;
        }
        steam = steam.filter((p) => p.age < 4);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        const items = [];
        if (train) {
          for (const car of cars()) {
            if (inTunnel(car.mid - car.len / 2) && inTunnel(car.mid + car.len / 2)) continue;
            const p = at(car.mid);
            items.push({ y: p.y, draw: () => drawCar(ctx, car, time) });
          }
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        drawPortals(ctx);
        const trees = forest.items();
        for (const it of trees) forest.drawShadow(ctx, it, 'day', env.dpr);
        const front = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'day', env.dpr) }));
        if (station) {
          front.push({ y: stationPoint(0, 74).y, draw: () => drawStationHouse(ctx) });
          for (const w of waiting) {
            const p = stationPoint(w.u, w.off - w.board * 12);
            front.push({ y: p.y, draw: () => { ctx.globalAlpha = 1 - w.board; WW.scaled(ctx, p.x, p.y, 1.2, () => WW.drawWalker(ctx, p.x, p.y, w.p, time, { moving: w.board > 0, phase: w.ph })); ctx.globalAlpha = 1; } });
          }
          for (const w of walkers) {
            const p = stationPoint(w.u, w.off);
            front.push({ y: p.y, draw: () => { ctx.globalAlpha = Math.min(1, (12 - w.age) / 2); WW.scaled(ctx, p.x, p.y, 1.2, () => WW.drawWalker(ctx, p.x, p.y, w.p, time, { phase: w.ph })); ctx.globalAlpha = 1; } });
          }
        }
        front.sort((a, b) => a.y - b.y);
        for (const it of front) it.draw();
        drawSteam(ctx);
      },
    };
  });
})(window.WW);
