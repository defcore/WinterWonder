'use strict';
/*
 * A lonely mountain refuge on a hill in the blue hour. A hiker with a lantern and a dog walks up
 * the winding path, goes in, and shortly after a light goes on behind another window; later they
 * walk back down. Forests grow on the slopes where the desktop icons are.
 */
(function (WW) {
  const NIGHT = [0.6, 0.52, 0.5];

  WW.scene('refuge', (env) => {
    let W = 0, H = 0, u = 1;
    let icons = [];
    let blockers = [];
    let ridge = null;
    let house = null; // { x, y, k } middle of the front wall's foot
    let path = null; // { bend, end }
    let bg = null, lit = null;
    let rooms = null, stars = null, snow = null;
    let clouds = [];
    let hiker = null;
    const forest = WW.Forest({ palette: 'day', types: { spruce: 5, fir: 4, pine: 2, snowy: 2 }, size: [30, 64] });
    const smoke = WW.Smoke();
    const rand = Math.random;

    // ------------------------------------------------------------ layout

    const hillAt = (x, hx) => H * 0.79 - H * 0.17 * Math.exp(-(((x - hx) / (W * 0.2)) ** 2)) + Math.sin(x * 0.006 + 2) * 10 * u;

    /** The hill stands where the fewest icons are, best right of the middle. */
    function placeHouse() {
      const k = u * 1.15;
      let best = null;
      for (let i = 4; i <= 16; i++) {
        const x = W * (i / 20), y = hillAt(x, x);
        const area = { x: x - 170 * k, y: y - 150 * k, w: 340 * k, h: 170 * k };
        const cost = blockers.filter((b) => WW.overlap(b, area)).length * 1000 + Math.abs(x - W * 0.56);
        if (!best || cost < best.cost) best = { x, y, k, cost };
      }
      return best;
    }

    /** Point on the path: t = 0 at the door, 1 at the lower edge of the screen. */
    function pathAt(t, p = path) {
      const y0 = house.y + 2 * u;
      const y = WW.lerp(y0, H + 30 * u, t);
      const x = house.x + Math.sin(t * 5.2) * p.bend * (0.25 + t) + (p.end - house.x) * t * t;
      return { x, y, k: WW.lerp(0.75, 1.7, t) * u };
    }

    function choosePath() {
      let best = null;
      for (const bend of [120, -120, 70, -70]) {
        for (const f of [0.35, 0.5, 0.65, 0.2, 0.8]) {
          const p = { bend: bend * u, end: W * f };
          let cost = Math.abs(p.end - house.x) * 0.2 + (120 - Math.abs(bend));
          for (let t = 0; t <= 1; t += 0.05) {
            const q = pathAt(t, p);
            if (blockers.some((b) => WW.inside(WW.inflate(b, 16 * u), q.x, q.y))) cost += 400;
          }
          if (!best || cost < best.cost) best = { ...p, cost };
        }
      }
      return best;
    }

    /** Windows of the refuge in coordinates around its foot: ground floor, porch and attic. */
    function windowSpecs() {
      const { x, y, k } = house;
      const at = (dx, dy, w, h, more) => ({ x: x + dx * k, y: y + dy * k, w: w * k, h: h * k, cols: 2, rows: 2, ...more });
      return [
        { windows: [at(-116, -44, 20, 26), at(-86, -44, 20, 26)] },
        { windows: [at(62, -44, 20, 26), at(92, -44, 20, 26)] },
        { windows: [at(-104, -80, 14, 16)] },
        { windows: [at(-66, -80, 14, 16)] },
        { windows: [at(56, -80, 14, 16), at(84, -80, 14, 16)] },
      ];
    }

    // ------------------------------------------------------------ painting

    function paintHouse(c) {
      const { x, y, k } = house;
      c.save();
      c.translate(x, y);
      c.scale(k, k);
      c.fillStyle = 'rgba(60,80,120,0.22)';
      c.beginPath();
      c.ellipse(14, 3, 168, 10, 0, 0, Math.PI * 2);
      c.fill();
      // Stone walls below, dark timber above.
      c.fillStyle = '#a39c93';
      c.fillRect(-132, -56, 264, 60);
      const r = WW.rng(8);
      const stones = (x0, y0, w, h) => {
        for (let sy = y0; sy < y0 + h; sy += 7) {
          for (let sx = x0 + r() * 4; sx < x0 + w - 4;) {
            const sw = Math.min(6 + r() * 9, x0 + w - sx);
            c.fillStyle = WW.pick(r, ['#b6afa5', '#8f8981', '#c4beb3', '#9d958b', '#847f7a']);
            c.beginPath();
            c.roundRect(sx, sy, sw - 1, 6, 2);
            c.fill();
            sx += sw;
          }
        }
      };
      stones(-132, -56, 264, 58);
      c.fillStyle = '#6b4030';
      c.fillRect(-134, -92, 268, 37);
      c.fillStyle = 'rgba(20,10,10,0.25)';
      for (let i = -134; i < 134; i += 7) c.fillRect(i, -92, 1.2, 37);
      // Chimney and the big snowy roof.
      c.fillStyle = '#8f8981';
      c.fillRect(74, -166, 18, 40);
      c.fillStyle = '#f6f9fd';
      c.fillRect(71, -170, 24, 6);
      const g = c.createLinearGradient(0, -150, 0, -86);
      g.addColorStop(0, '#f3f7fc');
      g.addColorStop(1, '#c9d6e6');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-128, -146);
      c.lineTo(128, -146);
      c.lineTo(148, -86);
      c.lineTo(-148, -86);
      c.fill();
      c.fillStyle = '#4a3a36';
      c.fillRect(-148, -87, 296, 4);
      c.fillStyle = '#dfe9f5';
      // Icicles along the eaves.
      for (let i = -144; i < 144; i += 5 + r() * 9) {
        c.beginPath();
        c.moveTo(i, -84);
        c.lineTo(i + 3, -84);
        c.lineTo(i + 1.5, -78 + r() * 6);
        c.fill();
      }
      // Porch with its own gable.
      stones(-34, -50, 72, 54);
      c.fillStyle = '#a39c93';
      c.beginPath();
      c.moveTo(-34, -49);
      c.lineTo(2, -86);
      c.lineTo(38, -49);
      c.fill();
      c.strokeStyle = '#4a3a36';
      c.lineWidth = 7;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(-43, -42);
      c.lineTo(2, -88);
      c.lineTo(47, -42);
      c.stroke();
      c.strokeStyle = '#f3f7fc';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(-44, -47);
      c.lineTo(2, -94);
      c.lineTo(48, -47);
      c.stroke();
      c.fillStyle = '#4b2a1e';
      c.fillRect(-10, -36, 24, 40);
      c.fillStyle = '#6d3a2a';
      c.fillRect(-7, -33, 18, 37);
      c.fillStyle = '#ffe2a4';
      c.fillRect(-1, -62, 6, 7);
      // Firewood under the eaves, a bench and a signpost.
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 4 - (row > 1 ? 1 : 0); i++) {
          c.fillStyle = i % 2 ? '#b98a5a' : '#a5744a';
          c.beginPath();
          c.arc(118 + i * 6 + row * 2, -row * 5.4, 3, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.fillStyle = '#5b3a24';
      c.fillRect(-120, -9, 40, 3);
      c.fillRect(-116, -9, 3, 11);
      c.fillRect(-87, -9, 3, 11);
      c.restore();
      for (const room of windowSpecs()) for (const w of room.windows) {
        c.fillStyle = '#7a2f2a';
        const s = w.w * 0.42;
        c.fillRect(w.x - s - 2 * k, w.y, s, w.h);
        c.fillRect(w.x + w.w + 2 * k, w.y, s, w.h);
        WW.paintWindow(c, w, { frame: '#e8dcc6' });
      }
    }

    function paintPath(c) {
      const edge = (side, grow) => {
        const pts = [];
        for (let t = 0; t <= 1.0001; t += 0.02) {
          const p = pathAt(t);
          pts.push([p.x + side * (13 + grow) * p.k * (0.8 + t * 0.7), p.y]);
        }
        return pts;
      };
      for (const [grow, col] of [[5, 'rgba(255,255,255,0.9)'], [0, '#b9c6d8']]) {
        c.fillStyle = col;
        c.beginPath();
        for (const [x, y] of [...edge(-1, grow), ...edge(1, grow).reverse()]) c.lineTo(x, y);
        c.fill();
      }
      // Footprints of those who came before.
      c.fillStyle = 'rgba(105,122,152,0.5)';
      for (let i = 0; i < 70; i++) {
        const p = pathAt(i / 70), s = i % 2 ? 1 : -1;
        c.beginPath();
        c.ellipse(p.x + s * 3.4 * p.k, p.y, 1.8 * p.k, 1.1 * p.k, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, H * 0.75);
      g.addColorStop(0, '#3f86c0');
      g.addColorStop(0.55, '#8fbcd9');
      g.addColorStop(1, '#dbe9f0');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.mountains(c, W, H, { seed: 41, base: H * 0.68, amp: H * 0.27, width: W * 0.26, rock: '#a9bfd4', snow: '#d3e0ec' });
      WW.mountains(c, W, H, { seed: 58, base: H * 0.76, amp: H * 0.2, width: W * 0.19, rock: '#7f97b0', snow: '#c2d2e2' });
      const mist = c.createLinearGradient(0, H * 0.5, 0, H * 0.8);
      mist.addColorStop(0, 'rgba(219,233,240,0)');
      mist.addColorStop(1, 'rgba(219,233,240,0.85)');
      c.fillStyle = mist;
      c.fillRect(0, 0, W, H);
      const tg = c.createLinearGradient(0, H * 0.35, 0, H);
      tg.addColorStop(0, '#f3f7fc');
      tg.addColorStop(1, '#cfdbea');
      c.fillStyle = tg;
      ridge.path(c, H + 10);
      c.fill();
      c.save();
      c.clip();
      WW.speckle(c, W, H, 19, { dark: [90, 115, 165, 0.09], light: [255, 255, 255, 0.6], count: 1.6 });
      // Wind ripples, then grass and stones that the wind has blown free.
      const r = WW.rng(63);
      c.lineCap = 'round';
      for (let i = 0; i < (W * H) / 7000; i++) {
        const x = r() * W, y = H * 0.5 + r() * H * 0.5;
        if (y < ridge.at(x) + 8) continue;
        const d = WW.clamp((y - H * 0.6) / (H * 0.4), 0, 1), s = (0.5 + d) * u;
        const kind = r();
        if (kind < 0.55) {
          c.strokeStyle = 'rgba(120,145,190,0.22)';
          c.lineWidth = 1.4 * s;
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(x + 22 * s, y - 4 * s, x + 46 * s, y + 2 * s);
          c.stroke();
        } else if (kind < 0.88) {
          c.strokeStyle = '#8a7f5c';
          c.lineWidth = 1.1 * s;
          c.beginPath();
          for (let j = -2; j <= 2; j++) {
            c.moveTo(x + j * 1.6 * s, y);
            c.lineTo(x + j * 3.4 * s, y - (6 + r() * 6) * s);
          }
          c.stroke();
        } else {
          const w = (6 + r() * 9) * s;
          c.fillStyle = '#7f8896';
          c.beginPath();
          c.ellipse(x, y, w, w * 0.6, 0, Math.PI, 0);
          c.fill();
          c.fillStyle = '#f8fbff';
          c.beginPath();
          c.ellipse(x - w * 0.1, y - w * 0.26, w * 0.8, w * 0.38, 0, Math.PI, 0);
          c.fill();
        }
      }
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 1.6;
      ridge.line(c);
      c.stroke();
      paintPath(c);
      paintHouse(c);
    }

    function paintLight() {
      const mask = WW.layer(W, H, env.dpr);
      const c = mask.ctx;
      const { x, y, k } = house;
      const spot = (dx, dy, R, a) => {
        c.fillStyle = WW.radial(c, x + dx * k, y + dy * k, R * k, [0, 0, 0, a]);
        c.fillRect(x + (dx - R) * k, y + (dy - R) * k, 2 * R * k, 2 * R * k);
      };
      spot(2, -50, 120, 1);
      spot(2, 16, 130, 0.75);
      spot(-90, 6, 70, 0.55);
      spot(90, 6, 70, 0.55);
      // The lamp lights the house and the ground, not the sky behind them.
      const keep = WW.layer(W, H, env.dpr);
      keep.ctx.fillStyle = '#000';
      ridge.path(keep.ctx, H + 10);
      keep.ctx.fill();
      keep.ctx.fillRect(x - 133 * k, y - 92 * k, 266 * k, 96 * k);
      c.globalCompositeOperation = 'destination-in';
      c.drawImage(keep.canvas, 0, 0, W, H);
      lit = WW.relight(bg, mask, env.dpr, [255, 184, 104]);
    }

    // ------------------------------------------------------------ hiker

    function newHiker() {
      return { state: 'up', t: 1.04, wait: 0, door: 0, p: { ...WW.passerby(), long: false, h: 1 }, dog: rand() < 0.7, dogT: 1.1, side: rand() < 0.5 ? -1 : 1 };
    }

    /** Up the path, through the door, a while inside, and down again. */
    function updateHiker(dt, time) {
      const h = hiker;
      const v = 0.021;
      const nearDoor = (h.state === 'up' && h.t < 0.05) || (h.state === 'down' && h.t < 0.06);
      h.door = WW.clamp(h.door + (nearDoor ? dt : -dt) * 1.6, 0, 1);
      if (h.state === 'up') {
        h.t -= v * dt / (0.6 + h.t * 0.4);
        if (h.t <= 0) {
          h.state = 'inside';
          h.wait = 25 + rand() * 40;
          h.lamp = 2.5;
        }
      } else if (h.state === 'inside') {
        h.wait -= dt;
        if (h.lamp > 0) {
          h.lamp -= dt;
          // Shortly after they went in, the lounge lights up.
          if (h.lamp <= 0) rooms.set(rooms.list[rand() < 0.5 ? 0 : 1], true);
        }
        if (h.wait <= 0) {
          h.state = 'down';
          h.t = 0;
        }
      } else {
        h.t += v * 1.15 * dt / (0.6 + h.t * 0.4);
        if (h.t > 1.12) h.wait += dt;
        if (h.wait > 12) hiker = newHiker();
      }
      h.dogT += (h.t + (h.state === 'up' ? 0.045 : -0.04) + Math.sin(time * 0.38) * 0.02 - h.dogT) * Math.min(1, dt * 1.2);
    }

    function drawDog(c, x, y, k, time, dir, tone) {
      const run = Math.sin(time * 11), s = k * 1.05;
      c.save();
      c.translate(x, y);
      c.scale(dir * s, s);
      c.strokeStyle = WW.tone('#4a3222', tone);
      c.lineCap = 'round';
      c.lineWidth = 1.8;
      c.beginPath();
      for (const [lx, q] of [[-5, run], [-4, -run], [4, run], [5, -run]]) {
        c.moveTo(lx, -5);
        c.lineTo(lx + q * 2.4, 0);
      }
      c.moveTo(-7, -8);
      c.quadraticCurveTo(-11, -11, -10 + run * 0.8, -15);
      c.stroke();
      c.fillStyle = WW.tone('#7a5230', tone);
      c.beginPath();
      c.ellipse(0, -7, 8, 3.4, 0, 0, Math.PI * 2);
      c.ellipse(8.5, -11, 3.4, 2.8, 0, 0, Math.PI * 2);
      c.ellipse(11.5, -10, 2, 1.4, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = WW.tone('#4a3222', tone);
      c.fillRect(6, -13, 2.4, 4.4);
      c.restore();
    }

    function drawHiker(c, time, tone) {
      const h = hiker;
      if (h.door > 0) {
        // Light falls out of the open door.
        const { x, y, k } = house;
        c.fillStyle = '#ffd890';
        c.fillRect(x + (11 - 18 * h.door) * k, y - 33 * k, 18 * h.door * k, 37 * k);
      }
      if (h.state === 'inside') return;
      const dirOf = (t) => {
        const d = (pathAt(t + 0.01).x - pathAt(t).x) * (h.state === 'up' ? -1 : 1);
        return d < 0 ? -1 : 1;
      };
      if (h.dog && h.dogT > 0.02) {
        const q = pathAt(h.dogT);
        drawDog(c, q.x + h.side * 14 * q.k, q.y, q.k, time, dirOf(h.dogT), tone);
      }
      const p = pathAt(h.t), dir = dirOf(h.t);
      WW.drawPasserby(c, p.x, p.y, 34 * p.k, h.p, time, { moving: true, dir, tone });
      // Rucksack and lantern.
      c.fillStyle = WW.tone('#b98a2f', tone);
      c.beginPath();
      c.roundRect(p.x - dir * 6 * p.k - 3 * p.k, p.y - 25 * p.k, 6 * p.k, 10 * p.k, 2 * p.k);
      c.fill();
      c.fillStyle = '#ffe6ae';
      c.fillRect(p.x + dir * 5 * p.k - 1.5 * p.k, p.y - 14 * p.k, 3 * p.k, 4.4 * p.k);
    }

    // ------------------------------------------------------------ clouds

    function makeClouds() {
      const r = WW.rng(5);
      clouds = [];
      for (let i = 0; i < 5; i++) {
        const w = W * (0.35 + r() * 0.4), l = WW.layer(w, 90 * u, 0.5);
        for (let j = 0; j < 9; j++) {
          const x = w * (0.2 + r() * 0.6), y = 45 * u, R = 40 * u;
          l.ctx.save();
          l.ctx.translate(x, y);
          l.ctx.scale(w / R / 9, 0.6 + r() * 0.4);
          l.ctx.fillStyle = WW.radial(l.ctx, 0, 0, R, [255, 255, 255, 0.2]);
          l.ctx.fillRect(-R, -R, 2 * R, 2 * R);
          l.ctx.restore();
        }
        clouds.push({ l, x: r() * W, y: H * (0.04 + r() * 0.4), v: 2 + r() * 4 });
      }
    }

    // ------------------------------------------------------------ scene

    function layout() {
      blockers = forest.blockers(6);
      house = placeHouse();
      ridge = WW.Ridge(W, (x) => {
        // Level ground under the house.
        const flat = WW.clamp((Math.abs(x - house.x) - 150 * house.k) / (90 * house.k), 0, 1);
        return WW.lerp(house.y - 3 * u, hillAt(x, house.x), WW.smooth(flat));
      }, blockers);
      path = choosePath();
      paintBackground();
      paintLight();
      rooms = WW.Rooms(windowSpecs(), { W, H, dpr: env.dpr, previous: rooms, share: 0.6 });
      const k = house.k;
      stars = WW.Stars(W, H, (x) => Math.min(ridge.at(x), H * 0.44, Math.abs(x - house.x) < 150 * k ? house.y - 170 * k : H));
    }

    return {
      ground: () => bg,

      resize(w, h) {
        // The engine passes the icons right after the size; the scene is laid out then.
        W = w; H = h;
        u = WW.clamp(H / 900, 0.5, 1.7);
        makeClouds();
        snow = WW.Snowfall(Math.round((W * H) / 14000), W, H);
        hiker = { ...newHiker(), t: 0.7, dogT: 0.75 };
      },

      icons(list) {
        icons = list;
        forest.setIcons(list);
        layout();
      },

      lights(time, level) {
        const c = env.ctx;
        stars.draw(c, time, level);
        c.globalAlpha = level;
        c.drawImage(lit.canvas, 0, 0, W, H);
        c.globalAlpha = 1;
        rooms.draw(c, time, level);
        const { x, y, k } = house;
        const fl = 0.94 + 0.06 * Math.sin(time * 5) * Math.sin(time * 2.3);
        WW.glow(c, x + 2 * k, y - 58 * k, 60 * k, [255, 190, 100], 0.75 * fl * level);
        WW.glow(c, x + 2 * k, y - 58 * k, 12 * k, [255, 244, 210], 0.95 * level);
        WW.besideLabels(c, W, H, icons, () => {
          c.globalAlpha = level;
          drawHiker(c, time, NIGHT);
          c.globalAlpha = 1;
          if (hiker.door > 0) WW.glow(c, x + 2 * k, y - 8 * k, 70 * k, [255, 196, 110], 0.5 * hiker.door * level);
          if (hiker.state !== 'inside') {
            const p = pathAt(hiker.t), dx = p.x + (pathAt(hiker.t + 0.01).x < p.x === (hiker.state === 'up') ? 5 : -5) * p.k;
            WW.glow(c, dx, p.y - 12 * p.k, 62 * p.k, [255, 200, 120], 0.5 * fl * level);
            WW.glow(c, dx, p.y - 12 * p.k, 8 * p.k, [255, 240, 200], 0.9 * level);
          }
          snow.draw(c, 0.55 * level);
        });
      },

      frame(dt, time) {
        const c = env.ctx;
        const level = env.light ? env.light.level : 0;
        forest.update(dt);
        rooms.update(dt);
        updateHiker(dt, time);
        snow.update(dt, time);
        smoke.update(dt, [{ x: house.x + 83 * house.k, y: house.y - 174 * house.k }]);
        c.drawImage(bg.canvas, 0, 0, W, H);
        c.save();
        c.beginPath();
        c.rect(0, 0, W, H * 0.5);
        c.clip();
        for (const q of clouds) {
          q.x += q.v * dt;
          if (q.x > W) q.x = -q.l.w;
          c.drawImage(q.l.canvas, q.x, q.y, q.l.w, q.l.h);
        }
        c.restore();
        smoke.draw(c);
        const trees = forest.items();
        for (const it of trees) forest.drawShadow(c, it, 'day', env.dpr);
        for (const it of trees.sort((a, b) => a.y - b.y)) forest.drawTree(c, it, 'day', env.dpr);
        if (level < 0.98) {
          rooms.draw(c, time, 0.8);
          drawHiker(c, time, null);
        }
        snow.draw(c, 0.8);
      },
    };
  });
})(window.WW);
