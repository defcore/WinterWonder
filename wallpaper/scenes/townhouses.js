'use strict';
/*
 * Fronts of old town houses around a snowy square, seen from the street. Lights go on and off
 * behind the windows and the people who live there walk about, wave or dance. Old-timers drive past
 * a big Christmas tree and passers-by stroll along the shops. A house under a desktop icon grows
 * tall enough to carry the icon on a plain piece of its wall.
 */
(function (WW) {
  const WALLS = ['#b4503f', '#c9a878', '#55606e', '#d8c6a2', '#4d7b7d', '#cf9748', '#a8665c', '#6f8566', '#7a6a86', '#c47a4f'];
  const GABLES = ['point', 'step', 'curved', 'mansard', 'point', 'curved'];
  const CARS = ['#b3312c', '#1f5a66', '#23262e', '#8a5a2f', '#355c3a', '#d9c9a3'];
  const BULBS = [[255, 209, 102], [255, 99, 88], [255, 240, 190], [123, 223, 242]];
  const NIGHT = [0.72, 0.56, 0.44]; // people and cars in the light of the street lamps

  WW.scene('townhouses', (env) => {
    let W = 0, H = 0, u = 1, base = 0;
    let icons = [];
    let houses = [];
    let farRoofs = []; // { x0, x1, top } of the old town in the haze
    let bg = null, lit = null;
    let rooms = null;
    let stars = null;
    let snow = null;
    let tree = null;
    let lamps = [];
    let cars = [];
    let walkers = [];
    let nextCar = [1, 3];
    const smoke = WW.Smoke();
    const rand = Math.random;

    // ------------------------------------------------------------ layout

    /** Areas that stay plain wall: the icons and their names. */
    const kept = () => icons.flatMap((r) => [WW.inflate(r, 5), WW.inflate(WW.labelOf(r), 5)]);

    function buildHouses() {
      const r = WW.rng(2412);
      houses = [];
      const plain = kept();
      let last = -1, lastGable = '';
      for (let x = -30 * u; x < W;) {
        const w = (150 + r() * 85) * u;
        let wall = Math.floor(r() * WALLS.length);
        if (wall === last) wall = (wall + 3) % WALLS.length;
        last = wall;
        let gable = WW.pick(r, GABLES);
        if (gable === lastGable) gable = gable === 'step' ? 'point' : 'step';
        lastGable = gable;
        const hs = {
          x, w, wall: WALLS[wall], gable, gh: w * (gable === 'mansard' ? 0.34 : 0.5 + r() * 0.16),
          floors: 2 + Math.floor(r() * 3), fh: (62 + r() * 10) * u, shopH: 78 * u,
          arch: r() < 0.35, boxes: r() < 0.6, shutters: r() < 0.3, brick: r() < 0.5, awning: WW.pick(r, ['#a8322d', '#2f5d50', '#35506b', '#b98a2f']),
          chimney: r() < 0.8 ? 0.2 + r() * 0.6 : 0, seed: Math.floor(r() * 1e6),
        };
        // Tall enough for every icon in front of it, with a floor to spare below the gable.
        for (const b of plain) {
          if (b.x > x + w || b.x + b.w < x || b.y > base) continue;
          hs.floors = Math.max(hs.floors, Math.ceil((base - hs.shopH - b.y) / hs.fh));
        }
        hs.eaves = base - hs.shopH - hs.floors * hs.fh;
        hs.top = hs.eaves - hs.gh;
        houses.push(hs);
        x += w;
      }
      for (const hs of houses) hs.rooms = roomsOf(hs, plain);
    }

    function roomsOf(hs, plain) {
      const out = [];
      const r = WW.rng(hs.seed);
      const free = (w) => !plain.some((b) => WW.overlap(b, WW.inflate(w, 4)));
      const n = Math.max(3, Math.round(hs.w / (45 * u)));
      const ww = 24 * u, wh = 38 * u;
      for (let f = 0; f < hs.floors; f++) {
        const y = base - hs.shopH - (f + 1) * hs.fh + (hs.fh - wh) * 0.55;
        let room = [];
        for (let i = 0; i < n; i++) {
          const win = { x: hs.x + (hs.w * (i + 0.5)) / n - ww / 2, y, w: ww, h: wh, arch: hs.arch, cols: 2, rows: 3 };
          if (free(win)) room.push(win);
          // One, two or three windows belong to the same room.
          if (!free(win) || room.length === 3 || r() < 0.4 || i === n - 1) {
            if (room.length) out.push({ windows: room });
            room = [];
          }
        }
      }
      const gw = { x: hs.x + hs.w / 2 - 10 * u, y: hs.eaves - hs.gh * 0.42, w: 20 * u, h: 28 * u, arch: true, cols: 2, rows: 2 };
      if (free(gw)) out.push({ windows: [gw] });
      // Shop windows on both sides of the door.
      for (const s of [0, 1]) {
        const w = hs.w * 0.33;
        const win = { x: hs.x + hs.w * (s ? 0.61 : 0.06), y: base - hs.shopH + 26 * u, w, h: 42 * u, cols: 3, rows: 1, shop: true };
        if (free(win)) out.push({ windows: [win], always: true });
      }
      return out;
    }

    const roofAt = (x) => {
      const hs = houses.find((q) => x >= q.x && x <= q.x + q.w);
      const far = farRoofs.filter((q) => x >= q.x0 && x <= q.x1).map((q) => q.top);
      return Math.min(hs ? hs.top - 12 : base, ...far);
    };

    /** The Christmas tree stands on the square where it hides no icon. */
    function placeTree() {
      const size = Math.min(265 * u, H * 0.34);
      const y = base + 40 * u;
      let best = null;
      for (let i = 2; i <= 18; i++) {
        const x = W * (i / 20);
        const area = { x: x - size * 0.4, y: y - size, w: size * 0.8, h: size };
        const hit = kept().filter((b) => WW.overlap(area, b)).length;
        const cost = hit * 1000 + Math.abs(x - W * 0.52);
        if (!best || cost < best.cost) best = { x, cost };
      }
      if (best.cost >= 1000) return null;
      const l = WW.layer(size * 1.1, size * 1.08, env.dpr);
      l.ctx.translate(size * 0.55, size * 1.04);
      WW.painters.spruce(l.ctx, size, WW.rng(5), WW.PALETTES.day);
      const night = WW.relight(l, l, env.dpr, [190, 170, 120]);
      const bulbs = [];
      const r = WW.rng(9);
      for (let i = 0; i < 90; i++) {
        const f = Math.pow(r(), 1.3) * 0.84;
        bulbs.push({ x: (r() * 2 - 1) * size * 0.36 * (1 - f), y: -size * (0.12 + f), c: WW.pick(r, BULBS), ph: r() * 6 });
      }
      return { x: best.x, y, size, day: l, night, bulbs };
    }

    // ------------------------------------------------------------ painting

    function gablePath(c, hs, grow = 0) {
      const cx = hs.x + hs.w / 2, y = hs.eaves, hw = hs.w / 2 + grow, g = hs.gh + grow;
      c.moveTo(cx - hw, y);
      if (hs.gable === 'point') c.lineTo(cx, y - g);
      else if (hs.gable === 'mansard') {
        c.lineTo(cx - hw * 0.84, y - g);
        c.lineTo(cx + hw * 0.84, y - g);
      } else if (hs.gable === 'step') {
        const n = 5;
        for (let i = 0; i < n; i++) {
          c.lineTo(cx - hw * (1 - i / n), y - (g * (i + 1)) / n);
          c.lineTo(cx - hw * (1 - (i + 1) / n) - (i === n - 1 ? hw * 0.12 : 0), y - (g * (i + 1)) / n);
        }
        for (let i = n - 1; i >= 0; i--) {
          c.lineTo(cx + hw * (1 - (i + 1) / n) + (i === n - 1 ? hw * 0.12 : 0), y - (g * (i + 1)) / n);
          c.lineTo(cx + hw * (1 - i / n), y - (g * (i + 1)) / n);
        }
      } else {
        c.lineTo(cx - hw, y - g * 0.1);
        c.quadraticCurveTo(cx - hw * 0.95, y - g * 0.42, cx - hw * 0.58, y - g * 0.44);
        c.quadraticCurveTo(cx - hw * 0.34, y - g * 0.48, cx - hw * 0.34, y - g * 0.78);
        c.quadraticCurveTo(cx, y - g * 1.2, cx + hw * 0.34, y - g * 0.78);
        c.quadraticCurveTo(cx + hw * 0.34, y - g * 0.48, cx + hw * 0.58, y - g * 0.44);
        c.quadraticCurveTo(cx + hw * 0.95, y - g * 0.42, cx + hw, y - g * 0.1);
      }
      c.lineTo(cx + hw, y);
    }

    function paintHouse(c, hs) {
      const { x, w } = hs;
      const trim = 'rgba(255,244,222,0.55)';
      // Chimney behind the gable.
      if (hs.chimney) {
        hs.smokeAt = { x: x + w * hs.chimney, y: hs.top + hs.gh * 0.2 };
        c.fillStyle = '#6a4238';
        c.fillRect(hs.smokeAt.x - 8 * u, hs.smokeAt.y, 16 * u, hs.gh);
        c.fillStyle = '#f6f9fd';
        c.fillRect(hs.smokeAt.x - 10 * u, hs.smokeAt.y - 4 * u, 20 * u, 6 * u);
      }
      // Snow lies on the edge of the gable: a slightly larger white copy behind it.
      c.fillStyle = '#f6f9fd';
      c.beginPath();
      gablePath(c, hs, 6 * u);
      c.fill();
      c.fillStyle = hs.gable === 'mansard' ? '#5e6b7d' : hs.wall;
      c.beginPath();
      gablePath(c, hs);
      c.fill();
      c.fillStyle = hs.wall;
      c.fillRect(x, hs.eaves, w, base - hs.eaves);
      c.save();
      c.beginPath();
      gablePath(c, hs);
      c.rect(x, hs.eaves, w, base - hs.eaves);
      c.clip();
      const r = WW.rng(hs.seed + 1);
      if (hs.brick) {
        c.fillStyle = 'rgba(40,20,20,0.10)';
        for (let y = hs.top, row = 0; y < base; y += 6 * u, row++) {
          c.fillRect(x, y, w, 0.8);
          for (let bx = x + (row % 2) * 8 * u; bx < x + w; bx += 16 * u) if (r() < 0.5) c.fillRect(bx, y, 15 * u, 5.4 * u);
        }
      } else {
        for (let i = 0; i < 14; i++) {
          c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(30,20,40,0.05)';
          c.fillRect(x + r() * w, hs.top + r() * (base - hs.top), (20 + r() * 60) * u, (6 + r() * 30) * u);
        }
      }
      // Shade towards one side, so the houses stand apart from each other.
      const g = c.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0.12)');
      g.addColorStop(0.7, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(20,15,40,0.28)');
      c.fillStyle = g;
      c.fillRect(x, hs.top - 20, w, base - hs.top + 20);
      c.restore();
      // Cornices: a strong one with snow at the eaves, thin ones between the floors.
      for (let f = 1; f <= hs.floors; f++) {
        const y = base - hs.shopH - f * hs.fh;
        c.fillStyle = trim;
        c.fillRect(x, y, w, (f === hs.floors ? 4 : 1.6) * u);
        c.fillStyle = 'rgba(20,15,40,0.22)';
        c.fillRect(x, y + (f === hs.floors ? 4 : 1.6) * u, w, 2 * u);
      }
      c.fillStyle = '#f6f9fd';
      c.fillRect(x, hs.eaves - 2.5 * u, w, 3.5 * u);
      // Corner stones.
      c.fillStyle = 'rgba(255,244,222,0.22)';
      for (let y = hs.eaves + 6 * u, i = 0; y < base; y += 11 * u, i++) {
        const q = (i % 2 ? 6 : 10) * u;
        c.fillRect(x + 1, y, q, 9 * u);
        c.fillRect(x + w - q - 1, y, q, 9 * u);
      }
      for (const room of hs.rooms) for (const win of room.windows) paintFacadeWindow(c, hs, win);
      paintShop(c, hs);
    }

    function paintFacadeWindow(c, hs, w) {
      if (w.shop) return;
      if (hs.shutters) {
        c.fillStyle = '#3d5a52';
        c.fillRect(w.x - 11 * u, w.y, 8 * u, w.h);
        c.fillRect(w.x + w.w + 3 * u, w.y, 8 * u, w.h);
      }
      if (!w.arch) {
        // Small gable with snow above the window.
        c.fillStyle = '#efe6d3';
        c.fillRect(w.x - 5 * u, w.y - 7 * u, w.w + 10 * u, 4 * u);
        c.fillStyle = '#f6f9fd';
        c.fillRect(w.x - 5 * u, w.y - 9 * u, w.w + 10 * u, 2.4 * u);
      }
      WW.paintWindow(c, w);
      if (hs.boxes) {
        const by = w.y + w.h + 4 * u, r = WW.rng(Math.round(w.x * 7 + w.y));
        c.fillStyle = '#2d4a35';
        for (let i = 0; i < 7; i++) {
          c.beginPath();
          c.arc(w.x + (w.w * i) / 6, by + r() * 2 * u, (3 + r() * 2.4) * u, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = '#d6453a';
        for (let i = 0; i < 3; i++) c.fillRect(w.x + r() * w.w, by - 1 * u + r() * 3 * u, 2 * u, 2 * u);
        c.fillStyle = '#f6f9fd';
        c.fillRect(w.x - 2 * u, by - 4 * u, w.w + 4 * u, 2 * u);
      }
    }

    function paintShop(c, hs) {
      const { x, w } = hs, y = base - hs.shopH;
      c.fillStyle = '#3a2c28';
      c.fillRect(x, y + 6 * u, w, hs.shopH - 6 * u);
      c.fillStyle = 'rgba(255,244,222,0.14)';
      c.fillRect(x + 3 * u, y + 9 * u, w - 6 * u, 12 * u);
      for (const room of hs.rooms) for (const win of room.windows) if (win.shop) WW.paintWindow(c, win, { frame: '#8b6b48' });
      // Door with a wreath.
      const dw = 24 * u, dx = x + w / 2 - dw / 2, dy = base - 46 * u;
      c.fillStyle = '#6d3a2a';
      c.fillRect(dx, dy, dw, 46 * u);
      c.fillStyle = '#54291d';
      c.fillRect(dx + 4 * u, dy + 26 * u, dw - 8 * u, 15 * u);
      c.strokeStyle = '#3f8f52';
      c.lineWidth = 3 * u;
      c.beginPath();
      c.arc(x + w / 2, dy + 13 * u, 5.5 * u, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#d6453a';
      c.fillRect(x + w / 2 - 2 * u, dy + 17 * u, 4 * u, 4 * u);
      // Striped awnings with snow over the shop windows.
      for (const s of [0, 1]) {
        const ax = x + w * (s ? 0.59 : 0.04), aw = w * 0.37, n = 8;
        for (let i = 0; i < n; i++) {
          c.fillStyle = i % 2 ? '#efe6d3' : hs.awning;
          c.beginPath();
          c.moveTo(ax + (aw * i) / n, y + 14 * u);
          c.lineTo(ax + (aw * (i + 1)) / n, y + 14 * u);
          c.lineTo(ax + (aw * (i + 1)) / n, y + 27 * u);
          c.arc(ax + (aw * (i + 0.5)) / n, y + 27 * u, aw / n / 2, 0, Math.PI);
          c.fill();
        }
        c.fillStyle = '#f6f9fd';
        c.fillRect(ax - 2 * u, y + 11 * u, aw + 4 * u, 4 * u);
      }
    }

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, base);
      g.addColorStop(0, '#6f93bd');
      g.addColorStop(0.7, '#bcd0e4');
      g.addColorStop(1, '#e6eef6');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      // Roofs and church towers of the old town in the haze behind.
      const r = WW.rng(31);
      farRoofs = [];
      for (const [shade, y0] of [['#a9bdd4', 0.36], ['#93a9c4', 0.45]]) {
        c.fillStyle = shade;
        for (let x = -40; x < W;) {
          const w = (50 + r() * 80) * u, y = H * y0 + r() * 70 * u;
          c.beginPath();
          if (r() < 0.22) {
            c.rect(x + w * 0.3, y - 70 * u, 34 * u, H);
            c.moveTo(x + w * 0.3 - 4 * u, y - 70 * u);
            c.lineTo(x + w * 0.3 + 17 * u, y - 165 * u);
            c.lineTo(x + w * 0.3 + 38 * u, y - 70 * u);
            farRoofs.push({ x0: x + w * 0.3 - 4 * u, x1: x + w * 0.3 + 38 * u, top: y - 165 * u });
          } else {
            c.moveTo(x, H);
            c.lineTo(x, y);
            c.lineTo(x + w / 2, y - w * 0.4);
            c.lineTo(x + w, y);
            c.lineTo(x + w, H);
            farRoofs.push({ x0: x, x1: x + w, top: y - w * 0.4 });
          }
          c.fill();
          x += w * 0.9;
        }
      }
      for (const hs of houses) paintHouse(c, hs);
      // Snowy square with the cleared street in it.
      const sg = c.createLinearGradient(0, base, 0, H);
      sg.addColorStop(0, '#e3e9f2');
      sg.addColorStop(1, '#f7f9fd');
      c.fillStyle = sg;
      c.fillRect(0, base, W, H - base);
      c.fillStyle = 'rgba(60,70,100,0.25)';
      c.fillRect(0, base, W, 3 * u);
      c.fillStyle = '#c3ccd9';
      c.fillRect(0, laneY(0) - 26 * u, W, laneY(1) - laneY(0) + 38 * u);
      c.strokeStyle = 'rgba(105,120,148,0.4)';
      c.lineWidth = 2.4 * u;
      for (const i of [0, 1]) {
        for (const off of [-7, 2]) {
          c.beginPath();
          for (let x = 0; x <= W; x += 40) c.lineTo(x, laneY(i) + off * u + Math.sin(x * 0.01 + off) * 1.5 * u);
          c.stroke();
        }
      }
      c.fillStyle = '#fbfdff';
      for (const y of [laneY(0) - 28 * u, laneY(1) + 11 * u]) {
        c.beginPath();
        for (let x = -10; x < W + 20; x += 16 * u) c.ellipse(x, y, 13 * u, (3 + r() * 3) * u, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    function paintLight() {
      const mask = WW.layer(W, H, env.dpr);
      const c = mask.ctx;
      for (const hs of houses) {
        // Light from the shops and street lamps climbs up the fronts and gets weaker.
        c.beginPath();
        gablePath(c, hs, 5 * u);
        c.rect(hs.x, hs.eaves, hs.w, base - hs.eaves);
        const g = c.createLinearGradient(0, base, 0, Math.min(hs.eaves, base - 300 * u));
        g.addColorStop(0, 'rgba(0,0,0,0.95)');
        g.addColorStop(0.35, 'rgba(0,0,0,0.55)');
        g.addColorStop(1, 'rgba(0,0,0,0.27)');
        c.fillStyle = g;
        c.fill();
      }
      const g = c.createLinearGradient(0, base, 0, H);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(1, 'rgba(0,0,0,0.5)');
      c.fillStyle = g;
      c.fillRect(0, base, W, H);
      lit = WW.relight(bg, mask, env.dpr, [255, 196, 128]);
    }

    function placeLamps() {
      lamps = [];
      for (let x = 110 * u; x < W; x += 240 * u) {
        const post = { x: x - 10, y: base - 60 * u, w: 20, h: 90 * u };
        if (tree && Math.abs(tree.x - x) < tree.size * 0.4) continue;
        if (!kept().some((b) => WW.overlap(b, post))) lamps.push({ x, y: base + 22 * u });
      }
    }

    // ------------------------------------------------------------ movers

    function laneY(i) { return base + (i ? 124 : 82) * u; }

    function updateCars(dt) {
      for (const lane of [0, 1]) {
        nextCar[lane] -= dt;
        const own = cars.filter((q) => q.lane === lane);
        const dir = lane ? 1 : -1;
        if (nextCar[lane] <= 0) {
          cars.push({ lane, dir, x: dir > 0 ? -90 * u : W + 90 * u, v: (42 + rand() * 30) * u, color: WW.pick(rand, CARS), van: rand() < 0.3, tree: rand() < 0.22, s: 0 });
          nextCar[lane] = 6 + rand() * 12;
        }
        for (const q of own) {
          // Nobody drives into the car in front.
          const ahead = own.filter((o) => (o.x - q.x) * dir > 0).map((o) => Math.abs(o.x - q.x));
          const v = ahead.length && Math.min(...ahead) < 150 * u ? Math.min(...own.map((o) => o.v)) : q.v;
          q.x += dir * v * dt;
          q.s += v * dt;
        }
      }
      cars = cars.filter((q) => q.x > -120 * u && q.x < W + 120 * u);
    }

    /** An old-timer from the side, about 104 long. */
    function drawCar(c, q, tone) {
      const t = (col) => WW.tone(col, tone);
      c.save();
      c.translate(q.x, laneY(q.lane));
      c.scale(q.dir * u, u);
      c.fillStyle = 'rgba(40,50,80,0.3)';
      c.beginPath();
      c.ellipse(0, 1, 56, 5, 0, 0, Math.PI * 2);
      c.fill();
      // Cabin, bonnet and body.
      const back = q.van ? -48 : -40;
      c.fillStyle = t(q.color);
      c.beginPath();
      c.roundRect(back, -40, q.van ? 62 : 50, 30, [7, 9, 0, 3]);
      c.roundRect(6, -28, 40, 18, [2, 6, 2, 0]);
      c.fill();
      c.fillStyle = t('#1a1c22');
      c.fillRect(back + 2, -42, q.van ? 58 : 46, 4);
      c.fillRect(-46, -11, 94, 4);
      c.fillStyle = t('#f6f9fd');
      c.fillRect(back + 4, -44, q.van ? 54 : 42, 3);
      if (q.tree) {
        // Someone brings the Christmas tree home on the roof.
        c.fillStyle = t('#2e6a4e');
        c.beginPath();
        c.moveTo(-54, -47);
        c.lineTo(24, -56);
        c.lineTo(30, -46);
        c.lineTo(24, -43);
        c.fill();
      }
      c.fillStyle = tone ? '#e8b765' : '#a9c0d4';
      c.fillRect(back + 6, -36, 16, 13);
      c.fillRect(back + 26, -36, 14, 13);
      if (q.van) c.fillRect(back + 44, -36, 12, 13);
      // Driver.
      c.fillStyle = t('#3a2c28');
      c.beginPath();
      c.arc(back + (q.van ? 50 : 33), -28, 4.5, 0, Math.PI * 2);
      c.fill();
      // Mudguards and wheels with turning spokes.
      for (const wx of [-28, 32]) {
        c.fillStyle = t('#1a1c22');
        c.beginPath();
        c.arc(wx, -9, 14, Math.PI, 0);
        c.fill();
        c.beginPath();
        c.arc(wx, -9, 10, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = t('#d8cdb4');
        c.beginPath();
        c.arc(wx, -9, 5.5, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = t('#5a4a3a');
        c.lineWidth = 1.2;
        c.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = q.s / u / 10 + (i * Math.PI) / 3;
          c.moveTo(wx + Math.cos(a) * 5.5, -9 + Math.sin(a) * 5.5);
          c.lineTo(wx - Math.cos(a) * 5.5, -9 - Math.sin(a) * 5.5);
        }
        c.stroke();
      }
      c.fillStyle = '#fff0bd';
      c.beginPath();
      c.arc(46, -21, 4, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e0302a';
      c.fillRect(back - 1, -20, 3, 5);
      c.restore();
    }

    function makeWalkers() {
      const n = Math.round(WW.clamp(W / 110, 5, 20));
      walkers = [];
      for (let i = 0; i < n; i++) {
        const front = rand() < 0.25;
        walkers.push({
          p: WW.passerby(), x: rand() * W, off: front ? 158 + rand() * 24 : 6 + rand() * 28, v: 9 + rand() * 14, dir: rand() < 0.5 ? -1 : 1,
          wait: rand() < 0.3 ? rand() * 12 : 0, ph: rand() * 6, size: front ? 54 : 41,
        });
      }
    }

    function updateWalkers(dt) {
      for (const w of walkers) {
        if (w.wait > 0) {
          w.wait -= dt;
          continue;
        }
        w.x += w.dir * w.v * u * dt;
        if (w.x < -30) w.x = W + 20;
        if (w.x > W + 30) w.x = -20;
        // Now and then someone stops at a shop window or turns round.
        if (rand() < dt * 0.05) {
          w.wait = 4 + rand() * 10;
          if (rand() < 0.4) w.dir = -w.dir;
        }
      }
    }

    function drawLamp(c, l, tone) {
      c.fillStyle = WW.tone('#23282f', tone);
      c.fillRect(l.x - 1.5 * u, l.y - 74 * u, 3 * u, 74 * u);
      c.fillRect(l.x - 4 * u, l.y - 5 * u, 8 * u, 5 * u);
      c.fillRect(l.x - 7 * u, l.y - 78 * u, 14 * u, 3 * u);
      c.fillStyle = '#ffe6ae';
      c.fillRect(l.x - 5 * u, l.y - 91 * u, 10 * u, 13 * u);
      c.fillStyle = WW.tone('#f6f9fd', tone);
      c.fillRect(l.x - 7 * u, l.y - 95 * u, 14 * u, 4 * u);
    }

    function drawTree(c, time, night) {
      const l = night ? tree.night : tree.day;
      c.drawImage(l.canvas, tree.x - tree.size * 0.55, tree.y - tree.size * 1.04, l.w, l.h);
      c.fillStyle = '#ffd866';
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, q = (i % 2 ? 5 : 12) * u;
        c.lineTo(tree.x + Math.cos(a) * q, tree.y - tree.size + Math.sin(a) * q);
      }
      c.fill();
      for (const b of tree.bulbs) {
        c.fillStyle = `rgba(${b.c},${0.65 + 0.35 * Math.sin(time * 2.2 + b.ph)})`;
        c.beginPath();
        c.arc(tree.x + b.x, tree.y + b.y, 2.4 * u, 0, Math.PI * 2);
        c.fill();
      }
    }

    /** Everything on the square, back to front; at night once more in lamp light. */
    function drawSquare(c, time, tone) {
      const items = [];
      if (tree) items.push({ y: tree.y, draw: () => drawTree(c, time, !!tone) });
      for (const l of lamps) items.push({ y: l.y, draw: () => drawLamp(c, l, tone) });
      for (const q of cars) items.push({ y: laneY(q.lane), draw: () => drawCar(c, q, tone) });
      for (const w of walkers) {
        const y = base + w.off * u;
        if (y < H + 10) items.push({ y, draw: () => WW.drawPasserby(c, w.x, y, w.size * u, w.p, time, { moving: w.wait <= 0, dir: w.dir, phase: w.ph, tone }) });
      }
      items.sort((a, b) => a.y - b.y);
      for (const it of items) it.draw();
    }

    // ------------------------------------------------------------ scene

    function layout() {
      buildHouses();
      tree = placeTree();
      placeLamps();
      paintBackground();
      paintLight();
      rooms = WW.Rooms(houses.flatMap((hs) => hs.rooms), { W, H, dpr: env.dpr, previous: rooms });
      stars = WW.Stars(W, H, roofAt);
    }

    return {
      ground: () => bg,

      resize(w, h) {
        // The engine passes the icons right after the size; the scene is laid out then.
        W = w; H = h;
        u = WW.clamp(H / 900, 0.5, 1.7);
        base = Math.round(H - 196 * u);
        cars = [];
        makeWalkers();
        snow = WW.Snowfall(Math.round((W * H) / 8000), W, H);
      },

      icons(list) {
        icons = WW.iconsOnly(list);
        layout();
      },

      lights(time, level) {
        const c = env.ctx;
        stars.draw(c, time, level);
        c.globalAlpha = level;
        c.drawImage(lit.canvas, 0, 0, W, H);
        c.globalAlpha = 1;
        rooms.draw(c, time, level);
        for (const l of lamps) WW.glow(c, l.x, l.y - 84 * u, 95 * u, [255, 200, 120], 0.38 * level);
        WW.besideLabels(c, W, H, icons, () => {
          c.globalAlpha = level;
          drawSquare(c, time, NIGHT);
          c.globalAlpha = 1;
          if (tree) {
            WW.glow(c, tree.x, tree.y - tree.size * 0.45, tree.size * 0.75, [255, 200, 110], 0.2 * level);
            WW.glow(c, tree.x, tree.y - tree.size, 34 * u, [255, 226, 130], 0.7 * level);
          }
          for (const q of cars) {
            const y = laneY(q.lane), x = q.x + q.dir * 48 * u;
            const g = c.createLinearGradient(x, 0, x + q.dir * 130 * u, 0);
            g.addColorStop(0, `rgba(255,240,190,${0.5 * level})`);
            g.addColorStop(1, 'rgba(255,240,190,0)');
            c.fillStyle = g;
            c.beginPath();
            c.moveTo(x, y - 24 * u);
            c.lineTo(x + q.dir * 130 * u, y - 30 * u);
            c.lineTo(x + q.dir * 130 * u, y + 12 * u);
            c.lineTo(x, y - 17 * u);
            c.fill();
            WW.glow(c, x, y - 21 * u, 18 * u, [255, 244, 205], 0.9 * level);
            WW.glow(c, q.x - q.dir * 44 * u, y - 18 * u, 14 * u, [255, 60, 40], 0.7 * level);
          }
          snow.draw(c, 0.75 * level);
        });
      },

      frame(dt, time) {
        const c = env.ctx;
        const level = env.light ? env.light.level : 0;
        rooms.update(dt);
        updateCars(dt);
        updateWalkers(dt);
        snow.update(dt, time);
        smoke.update(dt, houses.filter((hs) => hs.smokeAt).map((hs) => hs.smokeAt));
        c.drawImage(bg.canvas, 0, 0, W, H);
        smoke.draw(c);
        // At night the lights() pass draws the windows and the square again.
        if (level < 0.98) {
          rooms.draw(c, time, 0.8);
          drawSquare(c, time, null);
        }
        snow.draw(c);
      },
    };
  });
})(window.WW);
