'use strict';
/*
 * A mountain pass in winter, seen from above the road. Cars drive up into the valley with red tail
 * lights or come towards the viewer with their headlights on; at night their light sweeps over the
 * snow banks and makes the reflectors on the posts flash. The road winds past the desktop icons,
 * around which forests grow.
 */
(function (WW) {
  const CARS = ['#a3202a', '#2b4a6b', '#e6e3dc', '#2e3138', '#c98a2b', '#3f6b58', '#7d8791'];

  WW.scene('road', (env) => {
    let W = 0, H = 0, u = 1, horizon = 0;
    let icons = [];
    let blockers = [];
    let ridge = null;
    let road = null; // { far, near, bend }
    let bg = null;
    let stars = null, snow = null;
    let cars = [];
    let posts = [];
    let next = { up: 0.5, down: 4 };
    const forest = WW.Forest({ palette: 'day', types: { spruce: 5, fir: 3, pine: 1, snowy: 2, birch: 1 }, size: [30, 64] });
    const rand = Math.random;

    // ------------------------------------------------------------ road

    /** Half the width of the road at depth s (0 at the horizon, 1 at the lower edge). */
    const half = (s) => (2.5 + 125 * Math.pow(s, 1.45)) * u;
    const yAt = (s) => horizon + (H - horizon) * s;
    const xAt = (s, r = road) => WW.lerp(r.far, r.near, Math.pow(s, 1.25))
      + Math.sin(Math.pow(s, 0.62) * Math.PI * 2.1) * r.bend * Math.max(0, 1 - s * s) * (0.35 + s);

    function chooseRoad() {
      let best = null;
      for (const near of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74]) {
        for (const far of [0.42, 0.55, 0.65, 0.33]) {
          for (const bend of [230, -230, 150, -150]) {
            const r = { near: W * near, far: W * far, bend: bend * u };
            let cost = Math.abs(near - 0.5) * 300 + (230 - Math.abs(bend)) * 0.4 + Math.abs(far - 0.42) * 100;
            for (let s = 0; s <= 1; s += 0.04) {
              const x = xAt(s, r), y = yAt(s), w = half(s) + 14 * u;
              for (const b of blockers) if (y > b.y && y < b.y + b.h && x + w > b.x && x - w < b.x + b.w) cost += 250;
            }
            if (!best || cost < best.cost) best = { ...r, cost };
          }
        }
      }
      return best;
    }

    /** Strip along the road between two offsets, given in half widths from the middle. */
    function strip(c, a, b, s0 = 0, s1 = 1.02) {
      const n = Math.max(6, Math.round((s1 - s0) * 110));
      c.beginPath();
      for (let i = 0; i <= n; i++) {
        const s = WW.lerp(s0, s1, i / n);
        c.lineTo(xAt(s) + a * half(s), yAt(s));
      }
      for (let i = n; i >= 0; i--) {
        const s = WW.lerp(s0, s1, i / n);
        c.lineTo(xAt(s) + b * half(s), yAt(s));
      }
      c.closePath();
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, horizon);
      g.addColorStop(0, '#6f8fb0');
      g.addColorStop(1, '#cfdce8');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.mountains(c, W, H, { seed: 23, base: horizon, amp: H * 0.36, width: W * 0.34, rock: '#8ba0b8', snow: '#dde7f1' });
      WW.mountains(c, W, H, { seed: 90, base: horizon + 20 * u, amp: H * 0.2, width: W * 0.24, rock: '#657c97', snow: '#c4d3e3' });
      const tg = c.createLinearGradient(0, horizon - 80 * u, 0, H);
      tg.addColorStop(0, '#c9d6e5');
      tg.addColorStop(0.4, '#dfe8f2');
      tg.addColorStop(1, '#eef3fa');
      c.fillStyle = tg;
      ridge.path(c, H + 10);
      c.fill();
      c.save();
      c.clip();
      WW.speckle(c, W, H, 71, { dark: [80, 105, 150, 0.1], light: [255, 255, 255, 0.55], count: 2 });
      // Folds of the slopes run down towards the road, with grass showing through.
      const r = WW.rng(12);
      for (let i = 0; i < (W * H) / 2600; i++) {
        const s = Math.pow(r(), 0.8), y = yAt(s), x = r() * W;
        if (y < ridge.at(x) + 6) continue;
        const d = x - xAt(s), side = Math.sign(d);
        if (Math.abs(d) < half(s) * 1.5) continue;
        const k = (0.35 + s * 1.3) * u;
        if (r() < 0.72) {
          c.strokeStyle = r() < 0.5 ? 'rgba(105,130,172,0.2)' : 'rgba(255,255,255,0.6)';
          c.lineWidth = (1 + r() * 2) * k;
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(x - side * 26 * k, y + 7 * k, x - side * 44 * k, y + 20 * k);
          c.stroke();
        } else {
          c.strokeStyle = 'rgba(112,104,84,0.6)';
          c.lineWidth = 1.1 * k;
          c.beginPath();
          for (let j = -2; j <= 2; j++) {
            c.moveTo(x + j * 1.5 * k, y);
            c.lineTo(x + j * 3 * k, y - (5 + r() * 5) * k);
          }
          c.stroke();
        }
      }
      c.restore();
      // Snow banks, asphalt with wheel tracks, edge lines and the dashed middle line.
      strip(c, -1.42, 1.42);
      c.fillStyle = 'rgba(105,130,175,0.35)';
      c.fill();
      strip(c, -1.34, 1.34);
      c.fillStyle = '#f9fbfe';
      c.fill();
      strip(c, -1.08, 1.08);
      c.fillStyle = '#aebccd';
      c.fill();
      strip(c, -1, 1);
      c.fillStyle = '#59626f';
      c.fill();
      for (const m of [-0.72, -0.3, 0.3, 0.72]) {
        strip(c, m - 0.07, m + 0.07);
        c.fillStyle = 'rgba(30,36,46,0.25)';
        c.fill();
      }
      c.fillStyle = 'rgba(240,244,250,0.75)';
      for (const m of [-0.95, 0.95]) {
        strip(c, m - 0.014, m + 0.014);
        c.fill();
      }
      c.fillStyle = '#f2f5fa';
      for (let s = 0.03; s < 1;) {
        const len = 0.012 + 0.06 * s;
        strip(c, -0.022, 0.022, s, s + len);
        c.fill();
        s += len * 2.3;
      }
    }

    function placePosts() {
      posts = [];
      for (let s = 0.05; s < 1; s += 0.02 + s * 0.085) {
        for (const side of [-1, 1]) {
          const x = xAt(s) + side * half(s) * 1.24, y = yAt(s);
          if (!blockers.some((b) => WW.inside(b, x, y - 10))) posts.push({ x, y, s, k: (0.12 + s) * u });
        }
      }
    }

    // ------------------------------------------------------------ cars

    /** Cars going up keep to the right lane, oncoming ones to the left one, as seen by the viewer. */
    function updateCars(dt) {
      for (const way of ['up', 'down']) {
        next[way] -= dt;
        if (next[way] <= 0) {
          const kind = rand() < 0.16 ? 'bus' : rand() < 0.3 ? 'suv' : 'car';
          cars.push({ way, kind, s: way === 'up' ? 1.22 : 0.012, v: 0.17 + rand() * 0.05, color: WW.pick(rand, CARS), skis: rand() < 0.35, tree: rand() < 0.15 });
          next[way] = (way === 'up' ? 7 : 10) + rand() * 13;
        }
        const own = cars.filter((q) => q.way === way);
        for (const q of own) {
          const d = way === 'up' ? -1 : 1;
          // Things far away move slowly on the screen.
          let v = q.v * (0.06 + q.s * 1.1);
          const ahead = own.filter((o) => (o.s - q.s) * d > 0).map((o) => Math.abs(o.s - q.s));
          if (ahead.length && Math.min(...ahead) < 0.05 + q.s * 0.22) v *= 0.6;
          q.s += d * v * dt;
        }
      }
      cars = cars.filter((q) => q.s > 0.01 && q.s < 1.3);
    }

    /** Position, size and tilt of a car on its lane. */
    function pose(q) {
      const s = Math.min(q.s, 1.3), lane = q.way === 'up' ? 0.5 : -0.5;
      const x = xAtFar(s) + lane * half(s), y = yAt(s);
      const ahead = Math.max(0, s - 0.04 * (0.3 + s));
      return { x, y, k: half(s) / 62, lean: WW.clamp((xAtFar(ahead) - xAtFar(s)) / (half(s) * 2.2), -0.5, 0.5) };
    }

    /** The road's middle, continued straight on below the screen. */
    const xAtFar = (s) => (s <= 1 ? xAt(s) : xAt(1) + (xAt(1) - xAt(0.96)) * 25 * (s - 1));

    function drawCar(c, q) {
      const { x, y, k, lean } = pose(q);
      const bus = q.kind === 'bus', tall = bus ? 52 : q.kind === 'suv' ? 33 : 28, w = bus ? 25 : 21;
      c.save();
      c.translate(x, y);
      c.scale(k, k);
      c.fillStyle = 'rgba(15,20,35,0.35)';
      c.beginPath();
      c.ellipse(0, -1, w * 1.15, 5, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#15171c';
      c.fillRect(-w + 1, -7, 8, 8);
      c.fillRect(w - 9, -7, 8, 8);
      // Seen from above, the roof and bonnet lie further up the road; in bends they shift sideways.
      const off = lean * 18;
      c.fillStyle = q.color;
      c.beginPath();
      if (bus) {
        c.roundRect(-w, -tall, w * 2, tall - 4, 4);
        c.fill();
        c.fillStyle = WW.tone(q.color, [0.8, 0.8, 0.84]);
        c.beginPath();
        c.moveTo(-w + 2, -tall + 1);
        c.lineTo(-w + 4 + off, -tall - 13);
        c.lineTo(w - 4 + off, -tall - 13);
        c.lineTo(w - 2, -tall + 1);
        c.fill();
      } else {
        c.roundRect(-w, -18, w * 2, 15, 4);
        c.fill();
        c.beginPath();
        c.moveTo(-w + 2, -17);
        c.lineTo(-w + 6 + off * 0.5, -tall);
        c.quadraticCurveTo(off, -tall - 3, w - 6 + off * 0.5, -tall);
        c.lineTo(w - 2, -17);
        c.fill();
        c.fillStyle = WW.tone(q.color, [0.78, 0.78, 0.82]);
        c.beginPath();
        c.moveTo(-w + 6 + off * 0.5, -tall);
        c.lineTo(-w + 8 + off, -tall - 9);
        c.lineTo(w - 8 + off, -tall - 9);
        c.lineTo(w - 6 + off * 0.5, -tall);
        c.fill();
      }
      // Window, bumper, number plate.
      c.fillStyle = '#26313f';
      c.beginPath();
      if (bus) c.rect(-w + 3, -tall + 4, w * 2 - 6, 17);
      else {
        c.moveTo(-w + 5, -18);
        c.lineTo(-w + 8 + off * 0.45, -tall + 2);
        c.lineTo(w - 8 + off * 0.45, -tall + 2);
        c.lineTo(w - 5, -18);
      }
      c.fill();
      c.fillStyle = 'rgba(190,215,240,0.35)';
      c.fillRect(-w + 8, bus ? -tall + 6 : -tall + 4, 8, bus ? 12 : 5);
      c.fillStyle = '#22252c';
      c.fillRect(-w, -7, w * 2, 3);
      c.fillStyle = '#f2f2ea';
      c.fillRect(-5, -10, 10, 3);
      if (q.way === 'up') {
        c.fillStyle = '#d8241f';
        c.fillRect(-w + 1, -15, 8, 4);
        c.fillRect(w - 9, -15, 8, 4);
      } else {
        c.fillStyle = '#fff6d8';
        c.beginPath();
        c.arc(-w + 5, -12, 3.2, 0, Math.PI * 2);
        c.arc(w - 5, -12, 3.2, 0, Math.PI * 2);
        c.fill();
      }
      if (q.tree && !bus) {
        c.fillStyle = '#2e6a4e';
        c.beginPath();
        c.ellipse(off, -tall - 9, 12, 7, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#3f8460';
        c.beginPath();
        c.ellipse(off - 2, -tall - 11, 7, 4, 0, 0, Math.PI * 2);
        c.fill();
      } else if (q.skis && !bus) {
        for (const [i, col] of ['#e63946', '#3a86ff', '#ffb703'].entries()) {
          c.fillStyle = col;
          c.fillRect(-8 + i * 6 + off, -tall - 13, 2.4, 13);
        }
      }
      c.restore();
    }

    /** Light of one car on asphalt, snow banks and posts. */
    function drawCarLight(c, q, level) {
      const { x, y, k } = pose(q);
      const up = q.way === 'up', S = q.s;
      c.save();
      c.globalCompositeOperation = 'lighter';
      // The beam lies on the road ahead: drawn as a strip that follows the bends.
      const s0 = up ? S * 0.97 : S * 1.03, s1 = up ? Math.max(0.01, S * 0.55 - 0.05) : S * 1.4 + 0.06;
      const lo = Math.min(s0, s1), hi = Math.min(1.02, Math.max(s0, s1));
      if (lo < hi) {
        const fade = (rgb, a) => {
          // Soft at the car as well, where the beam leaves the headlights.
          const g = c.createLinearGradient(0, yAt(s0), 0, yAt(s1));
          g.addColorStop(0, `rgba(${rgb},0)`);
          g.addColorStop(0.28, `rgba(${rgb},${a * level})`);
          g.addColorStop(1, `rgba(${rgb},0)`);
          return g;
        };
        const lane = up ? 0.35 : -0.35;
        for (const [a, b, m] of [[-1, 1, 0.22], [lane - 0.55, lane + 0.55, 0.2]]) {
          strip(c, a, b, lo, hi);
          c.fillStyle = fade('255,196,120', m);
          c.fill();
        }
        for (const [a, b, m] of [[1, 1.42, 0.62], [1.42, 1.7, 0.3], [1.7, 2, 0.14]]) {
          c.fillStyle = fade('255,160,80', m);
          strip(c, a, b, lo, hi);
          c.fill();
          strip(c, -b, -a, lo, hi);
          c.fill();
        }
      }
      if (up) {
        WW.glow(c, x, y + 4 * k, 62 * k, [255, 50, 25], 0.3 * level);
        for (const m of [-1, 1]) WW.glow(c, x + m * 16 * k, y - 13 * k, 14 * k, [255, 50, 25], 0.8 * level);
      } else {
        for (const m of [-1, 1]) {
          WW.glow(c, x + m * 16 * k, y - 12 * k, 26 * k, [255, 236, 190], (0.75 - 0.35 * S) * level);
          WW.glow(c, x + m * 16 * k, y - 12 * k, 6 * k, [255, 255, 240], (1 - 0.3 * S) * level);
        }
      }
      // Reflectors flash while the headlights reach them.
      for (const p of posts) {
        const d = up ? S - p.s : p.s - S;
        const reach = 0.1 + S * 0.45;
        if (d < 0 || d > reach) continue;
        const a = (1 - d / reach) * level;
        WW.glow(c, p.x, p.y - 30 * p.k, 11 * p.k + 1.5, up ? [255, 170, 90] : [255, 255, 255], 0.9 * a);
      }
      c.restore();
    }

    function drawPost(c, p) {
      c.fillStyle = 'rgba(70,95,140,0.25)';
      c.fillRect(p.x, p.y - p.k, 16 * p.k, 2 * p.k);
      c.fillStyle = '#e8792b';
      c.fillRect(p.x - 1.6 * p.k, p.y - 46 * p.k, 3.2 * p.k, 46 * p.k);
      c.fillStyle = '#23262e';
      c.fillRect(p.x - 1.6 * p.k, p.y - 35 * p.k, 3.2 * p.k, 9 * p.k);
      c.fillStyle = '#f8fbff';
      c.fillRect(p.x - 2.4 * p.k, p.y - 49 * p.k, 4.8 * p.k, 4 * p.k);
    }

    // ------------------------------------------------------------ scene

    function layout() {
      horizon = H * 0.5;
      blockers = forest.blockers(8);
      road = chooseRoad();
      // Slopes rise to both sides of the pass; the road disappears over its lowest point.
      ridge = WW.Ridge(W, (x) => {
        const d = Math.abs(x - road.far) / W;
        return horizon - 2 * u - H * 0.42 * Math.pow(d, 1.35) + Math.sin(x * 0.012) * 9 * u * Math.min(1, d * 8);
      }, blockers.filter((b) => b.y < horizon));
      paintBackground();
      placePosts();
      stars = WW.Stars(W, H, (x) => Math.min(ridge.at(x), H * 0.16));
    }

    return {
      ground: () => bg,

      resize(w, h) {
        // The engine passes the icons right after the size; the scene is laid out then.
        W = w; H = h;
        u = WW.clamp(H / 900, 0.5, 1.7);
        cars = [];
        snow = WW.Snowfall(Math.round((W * H) / 11000), W, H);
      },

      icons(list) {
        icons = list;
        forest.setIcons(list);
        layout();
      },

      lights(time, level) {
        const c = env.ctx;
        stars.draw(c, time, level * 0.8);
        WW.besideLabels(c, W, H, icons, () => {
          for (const q of cars) drawCarLight(c, q, level);
          snow.draw(c, 0.35 * level);
        });
      },

      frame(dt, time) {
        const c = env.ctx;
        forest.update(dt);
        updateCars(dt);
        snow.update(dt, time);
        c.drawImage(bg.canvas, 0, 0, W, H);
        const trees = forest.items();
        for (const it of trees) forest.drawShadow(c, it, 'day', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(c, it, 'day', env.dpr) }));
        for (const p of posts) items.push({ y: p.y, draw: () => drawPost(c, p) });
        for (const q of cars) items.push({ y: yAt(q.s), draw: () => drawCar(c, q) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        snow.draw(c, 0.8);
      },
    };
  });
})(window.WW);
