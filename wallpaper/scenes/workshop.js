'use strict';
/*
 * Santa's workshop at the North Pole, seen from above. Every desktop icon becomes a red workshop
 * with a smoking chimney. Elves carry presents from the workshops to a pile in the yard, a
 * conveyor belt loads them into the sleigh, and reindeer graze in a fenced paddock by their
 * stable. Now and then (often on Christmas Eve) the sleigh takes off with its team, flies over
 * the screen and comes back. At night windows, lamps and the sleigh's lanterns glow.
 */
(function (WW) {
  const LIGHTS = ['#ff5d5d', '#ffd166', '#7bdff2', '#b9fbc0', '#f7aef8'];
  const PRESENTS = [['#e63946', '#ffd166'], ['#2a9d8f', '#ffffff'], ['#3a86ff', '#ffbe0b'], ['#8338ec', '#ffffff'], ['#ffb703', '#e63946'], ['#06d6a0', '#e63946']];

  WW.scene('workshop', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let houses = [];
    let blockers = [];
    let yard = null;
    let paddock = null;
    let herd = null;
    let elves = [];
    let pile = [];
    let belt = [];
    let smoke = [];
    let sparkles = [];
    let flight = null;
    let nextFlight = 25;
    let lastTrees = [];
    const forest = WW.Forest({ palette: 'day', density: 0.7, lights: 0.5, size: [26, 52], pad: 26, clearing: true, types: { spruce: 5, fir: 4, snowy: 2 } });
    const rand = Math.random;

    // ------------------------------------------------------------ layout

    function makeHouses(list) {
      houses = list.map((icon) => {
        const r = WW.rng(WW.hash(`${Math.round(icon.x / 6)},${Math.round(icon.y / 6)}`));
        const w = Math.min(74, icon.w * 0.85), h = Math.min(44, icon.h * 0.42);
        const cx = icon.x + icon.w / 2, cy = icon.y + icon.h * 0.55;
        return {
          x: cx - w / 2, y: cy - h / 2, w, h, toy: WW.pick(r, PRESENTS),
          chimney: { x: cx + (r() - 0.5) * w * 0.5, y: cy - h * 0.25 }, flicker: r() * 10,
        };
      });
    }

    function place() {
      const r = WW.rng(31);
      const y0 = WW.freeSpot(W, H, blockers, { clear: 150, edge: 200, r });
      yard = { x: y0.x, y: y0.y };
      const pBlock = blockers.concat([{ x: yard.x - 240, y: yard.y - 130, w: 480, h: 260 }]);
      const p0 = WW.freeSpot(W, H, pBlock, { clear: 90, edge: 120, r });
      paddock = { x: p0.x - 80, y: p0.y - 50, w: 160, h: 100 };
      herd = WW.Wanderers(5, () => ({ ph: rand() * 6 }), { area: (x, y) => WW.inside(WW.inflate(paddock, -14), x, y) && !(x < paddock.x + 50 && y < paddock.y + 40), speed: [4, 9], pause: [3, 9], W, H });
    }

    // The yard (pile, belt, sleigh, pole) is drawn K times larger around its middle.
    const K = 1.5;
    const sleighPos = () => ({ x: yard.x + 30, y: yard.y });
    const pilePos = () => ({ x: yard.x - 70, y: yard.y + 8 });
    const onScreen = (p) => ({ x: yard.x + (p.x - yard.x) * K, y: yard.y + (p.y - yard.y) * K });

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#f5f8fc');
      g.addColorStop(1, '#e5ecf6');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 7, { dark: [110, 135, 180, 0.06], light: [255, 255, 255, 0.6] });
      // Trodden paths from every workshop to the yard.
      c.strokeStyle = 'rgba(160,178,210,0.16)';
      c.lineWidth = 7;
      c.lineCap = 'round';
      const p = onScreen(pilePos());
      for (const hs of houses) {
        c.beginPath();
        c.moveTo(hs.x + hs.w / 2, hs.y + hs.h + 12);
        c.quadraticCurveTo((hs.x + p.x) / 2, hs.y + hs.h + 60, p.x, p.y);
        c.stroke();
      }
      // The yard: packed snow.
      c.fillStyle = 'rgba(200,212,230,0.5)';
      c.beginPath();
      c.ellipse(yard.x - 10, yard.y + 4, 190, 80, 0, 0, Math.PI * 2);
      c.fill();
      // Paddock: trampled snow, hay and the fence.
      const pd = paddock;
      c.fillStyle = 'rgba(205,195,175,0.35)';
      c.fillRect(pd.x, pd.y, pd.w, pd.h);
      c.fillStyle = '#d9b45a';
      for (let i = 0; i < 18; i++) c.fillRect(pd.x + 70 + ((i * 29) % 70), pd.y + 60 + ((i * 17) % 26), 4, 1.5);
    }

    function drawFence(ctx) {
      const pd = paddock;
      ctx.strokeStyle = '#6b4a34';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(pd.x, pd.y, pd.w, pd.h);
      ctx.strokeRect(pd.x + 3, pd.y + 3, pd.w - 6, pd.h - 6);
      ctx.fillStyle = '#4e3424';
      for (let x = pd.x; x <= pd.x + pd.w; x += 20) {
        ctx.fillRect(x - 1.5, pd.y - 1.5, 3, 3);
        ctx.fillRect(x - 1.5, pd.y + pd.h - 1.5, 3, 3);
      }
      for (let y = pd.y; y <= pd.y + pd.h; y += 20) {
        ctx.fillRect(pd.x - 1.5, y - 1.5, 3, 3);
        ctx.fillRect(pd.x + pd.w - 1.5, y - 1.5, 3, 3);
      }
    }

    function drawStable(ctx) {
      const x = paddock.x + 4, y = paddock.y + 4;
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.fillRect(x + 5, y + 5, 46, 40);
      ctx.fillStyle = '#7a4632';
      ctx.fillRect(x, y + 28, 46, 9);
      ctx.fillStyle = '#3b2418';
      ctx.fillRect(x + 17, y + 30, 12, 7);
      ctx.fillStyle = '#eef3fb';
      ctx.fillRect(x - 2, y, 50, 15);
      ctx.fillStyle = '#c8d4e6';
      ctx.fillRect(x - 2, y + 15, 50, 14);
    }

    // ------------------------------------------------------------ houses

    function drawHouse(ctx, hs) {
      const { x, y, w, h } = hs;
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.fillRect(x + 6, y + 6, w, h + 12);
      ctx.fillStyle = '#b22222';
      ctx.fillRect(x, y + h, w, 12);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 6; i++) ctx.fillRect(x + (w * i) / 6, y + h, 2, 12);
      ctx.fillStyle = '#1b5e3b';
      ctx.fillRect(x + w / 2 - 5, y + h + 3, 10, 9);
      ctx.fillStyle = '#f3e7cf';
      for (const wx of [x + 6, x + w - 15]) ctx.fillRect(wx, y + h + 3, 9, 6);
      ctx.fillStyle = '#5d6b80';
      for (const wx of [x + 7, x + w - 14]) ctx.fillRect(wx, y + h + 4, 7, 4);
      // Sign over the door: the toy this workshop makes.
      ctx.fillStyle = hs.toy[0];
      ctx.fillRect(x + w / 2 - 3, y + h - 4, 6, 5);
      ctx.fillStyle = hs.toy[1];
      ctx.fillRect(x + w / 2 - 0.6, y + h - 4, 1.2, 5);
      // Snowy roof with a ridge.
      ctx.fillStyle = '#f0f4fb';
      ctx.fillRect(x - 3, y - 2, w + 6, h / 2 + 2);
      ctx.fillStyle = '#b2c0d8';
      ctx.fillRect(x - 3, y + h / 2, w + 6, h / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(x - 3, y + h / 2 - 1, w + 6, 1.5);
      const c = hs.chimney;
      ctx.fillStyle = '#5a3a32';
      ctx.fillRect(c.x - 4, c.y - 6, 8, 9);
      ctx.fillStyle = '#eef3fb';
      ctx.fillRect(c.x - 4.5, c.y - 7, 9, 2.5);
      ctx.fillStyle = '#1a1a22';
      ctx.fillRect(c.x - 2.5, c.y - 4.5, 5, 4);
    }

    // ------------------------------------------------------------ elves and presents

    function makeElves() {
      elves = [];
      houses.forEach((hs, i) => {
        if (i % 2 && houses.length > 8) return;
        elves.push({ home: hs, u: rand(), back: rand() < 0.5, v: 0.05 + rand() * 0.04, gift: WW.pick(rand, PRESENTS), ph: rand() * 6 });
      });
    }

    function elfPath(e, u) {
      const hs = e.home, p = onScreen(pilePos());
      const x0 = hs.x + hs.w / 2, y0 = hs.y + hs.h + 12, cx = (hs.x + p.x) / 2, cy = hs.y + hs.h + 60;
      const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      return { x: a * x0 + b * cx + c * p.x, y: a * y0 + b * cy + c * p.y };
    }

    function updateElves(dt) {
      const p = onScreen(pilePos());
      for (const e of elves) {
        const len = Math.hypot(e.home.x - p.x, e.home.y - p.y) + 60;
        e.u += (e.back ? -1 : 1) * (26 / len) * dt;
        if (!e.back && e.u >= 1) {
          e.back = true;
          e.u = 1;
          if (pile.length < 40) pile.push({ gift: e.gift, dx: (rand() - 0.5) * 30, dy: (rand() - 0.5) * 14, size: 4 + rand() * 3 });
        } else if (e.back && e.u <= 0) {
          e.back = false;
          e.u = 0;
          e.gift = WW.pick(rand, PRESENTS);
        }
      }
    }

    function drawElf(ctx, x, y, time, ph, gift, dir) {
      const step = Math.sin(time * 9 + ph) * 1;
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 1, 4, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c1121f';
      ctx.fillRect(x - 1.8 + step * 0.4, y - 3, 1.4, 3);
      ctx.fillRect(x + 0.4 - step * 0.4, y - 3, 1.4, 3);
      ctx.fillStyle = '#2b9348';
      ctx.beginPath();
      ctx.ellipse(x, y - 5.5, 2.8, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f1c9a5';
      ctx.beginPath();
      ctx.arc(x, y - 9.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
      // Pointed hat with a bobble.
      ctx.fillStyle = '#c1121f';
      ctx.beginPath();
      ctx.moveTo(x - 2, y - 10);
      ctx.lineTo(x + 2, y - 10);
      ctx.lineTo(x + 3 * dir, y - 14);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + 3 * dir, y - 14, 0.9, 0, Math.PI * 2);
      ctx.fill();
      if (gift) drawGift(ctx, x + 3 * dir, y - 7, 4, gift);
    }

    function drawGift(ctx, x, y, s, [box, ribbon]) {
      ctx.fillStyle = box;
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
      ctx.fillStyle = ribbon;
      ctx.fillRect(x - s * 0.1, y - s / 2, s * 0.2, s);
      ctx.fillRect(x - s / 2, y - s * 0.1, s, s * 0.2);
    }

    // ------------------------------------------------------------ belt, sleigh, team

    function updateBelt(dt) {
      const flying = !!flight;
      if (!flying && pile.length > 10 && rand() < dt * 0.5) {
        pile.shift();
        belt.push({ u: 0, gift: WW.pick(rand, PRESENTS) });
      }
      for (const b of belt) b.u += dt / 4;
      belt = belt.filter((b) => b.u < 1);
    }

    function beltEnds() {
      const p = pilePos(), s = sleighPos();
      return { x0: p.x + 22, y0: p.y - 2, x1: s.x - 26, y1: s.y - 2 };
    }

    function drawBelt(ctx, time) {
      const { x0, y0, x1, y1 } = beltEnds();
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.fillRect(x0 + 3, y0 - 3, x1 - x0, 12);
      ctx.fillStyle = '#3d4250';
      ctx.fillRect(x0, y0 - 6, x1 - x0, 10);
      ctx.strokeStyle = '#6c7385';
      ctx.lineWidth = 1;
      const off = (time * 12) % 6;
      for (let x = x0 + off; x < x1; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, y0 - 5);
        ctx.lineTo(x, y0 + 3);
        ctx.stroke();
      }
      for (const b of belt) drawGift(ctx, WW.lerp(x0, x1, b.u), WW.lerp(y0, y1, b.u) - 1, 6, b.gift);
    }

    function drawPile(ctx) {
      const p = pilePos();
      ctx.fillStyle = 'rgba(70,95,140,0.22)';
      ctx.beginPath();
      ctx.ellipse(p.x + 4, p.y + 4, 22, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      const sorted = pile.slice().sort((a, b) => a.dy - b.dy);
      sorted.forEach((g, i) => drawGift(ctx, p.x + g.dx * 0.8, p.y + g.dy * 0.8 - Math.min(10, i * 0.25), g.size + 2, g.gift));
    }

    function drawReindeer(ctx, x, y, time, ph) {
      const g = Math.sin(time * 10 + ph) * 1.2;
      ctx.fillStyle = '#7b4b2a';
      ctx.beginPath();
      ctx.ellipse(x + g, y, 6.5, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 7 + g, y, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d9b38c';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x + 6 + g, y - 1);
      ctx.lineTo(x + 4 + g, y - 4);
      ctx.moveTo(x + 6 + g, y + 1);
      ctx.lineTo(x + 4 + g, y + 4);
      ctx.stroke();
    }

    /** Sleigh and its team, pointing to +x from (0, 0); moving makes the reindeer gallop. */
    function drawSleigh(ctx, time, moving, loaded) {
      ctx.fillStyle = '#c1121f';
      ctx.beginPath();
      ctx.roundRect(-26, -10, 30, 20, 5);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-26, -10, 30, 2.4);
      ctx.fillRect(-26, 7.6, 30, 2.4);
      // Sack of presents in the back, fuller with more loaded.
      ctx.fillStyle = '#8b5a3c';
      ctx.beginPath();
      ctx.arc(-17, 0, 5 + loaded * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d62828';
      ctx.beginPath();
      ctx.arc(-3, 0, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-3, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(70,40,20,0.8)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(4, -3);
      ctx.lineTo(74, -5);
      ctx.moveTo(4, 3);
      ctx.lineTo(74, 5);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        for (const side of [-5, 5]) drawReindeer(ctx, 12 + i * 16, side, moving ? time : 0, i + side);
      }
      ctx.fillStyle = '#ff3b3b';
      ctx.beginPath();
      ctx.arc(73, -5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // ------------------------------------------------------------ flight

    function isChristmasEve() {
      const d = new Date();
      return d.getMonth() === 11 && d.getDate() === 24;
    }

    function updateFlight(dt) {
      nextFlight -= dt;
      if (!flight && nextFlight <= 0) {
        const level = env.light ? env.light.level : 0;
        const eve = isChristmasEve() && level > 0.3;
        if (eve || level > 0.5 || rand() < 0.3) flight = { u: 0, out: true, wait: 0 };
        else nextFlight = 60;
      }
      if (!flight) return;
      if (flight.wait > 0) {
        flight.wait -= dt;
        return;
      }
      flight.u += (flight.out ? 1 : -1) * dt / 16;
      if (flight.out && flight.u >= 1) {
        flight.out = false;
        flight.u = 1;
        flight.wait = 25;
      } else if (!flight.out && flight.u <= 0) {
        flight = null;
        nextFlight = isChristmasEve() ? 90 : 240 + rand() * 240;
        return;
      }
      const f = flightPos();
      if (f.h > 2) for (let i = 0; i < 2; i++) sparkles.push({ x: f.x - 26 * K + (rand() - 0.5) * 10, y: f.y - f.h + (rand() - 0.5) * 10, age: 0 });
    }

    /** Along a rising curve from the yard to beyond the top right; h is the height above the ground. */
    function flightPos() {
      const s = onScreen(sleighPos()), u = flight.u;
      const k = u * u * 0.5 + u * 0.5;
      const x = WW.lerp(s.x, W + 200, k), h = Math.max(0, (u - 0.12) * 1.15) * 260, y = s.y - (u * u) * (s.y + 140) * 0.6;
      return { x, y, h, a: -0.35 * Math.min(1, u * 4) };
    }

    // ------------------------------------------------------------ scene

    function findBlockers() {
      blockers = forest.blockers(10).concat(houses.map((hs) => WW.inflate({ x: hs.x, y: hs.y, w: hs.w, h: hs.h + 12 }, 20)));
    }

    function layout() {
      findBlockers();
      place();
      makeElves();
      if (!pile.length) for (let i = 0; i < 16; i++) pile.push({ gift: WW.pick(rand, PRESENTS), dx: (rand() - 0.5) * 30, dy: (rand() - 0.5) * 14, size: 4 + rand() * 3 });
      paintBackground();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        layout();
      },

      icons(list) {
        forest.setIcons(list);
        makeHouses(WW.iconsOnly(list));
        findBlockers();
        // Keep the yard, the paddock and the sleigh while they are still free of the new icons.
        const yardArea = { x: yard.x - 240, y: yard.y - 130, w: 480, h: 260 };
        if (blockers.some((b) => WW.overlap(b, yardArea) || WW.overlap(b, paddock))) {
          layout();
          return;
        }
        makeElves();
        paintBackground();
      },

      lights(time, level) {
        const ctx = env.ctx;
        for (const hs of houses) {
          const fl = 0.9 + 0.1 * Math.sin(time * 3 + hs.flicker);
          WW.glow(ctx, hs.x + hs.w / 2, hs.y + hs.h + 14, hs.w, [255, 190, 110], 0.3 * fl * level);
          for (const wx of [hs.x + 7, hs.x + hs.w - 14]) {
            ctx.fillStyle = `rgba(255,220,130,${level})`;
            ctx.fillRect(wx, hs.y + hs.h + 4, 7, 4);
          }
        }
        for (const it of lastTrees) forest.drawLights(ctx, it, time, LIGHTS, level);
        const s = onScreen(sleighPos());
        WW.glow(ctx, yard.x - 10, yard.y, 160, [255, 200, 130], 0.22 * level);
        WW.glow(ctx, paddock.x + 27, paddock.y + 40, 30, [255, 200, 120], 0.6 * level);
        if (flight) {
          const f = flightPos();
          WW.glow(ctx, f.x, f.y - f.h, 40, [255, 210, 140], 0.5 * level);
          WW.glow(ctx, f.x + 72 * K, f.y - f.h - 5 * K, 10, [255, 70, 70], 0.9 * level);
        } else {
          WW.glow(ctx, s.x + 73 * K, s.y - 5 * K, 10, [255, 70, 70], 0.9 * level);
        }
        for (const p of sparkles) WW.glow(ctx, p.x, p.y, 6, [255, 230, 150], (1 - p.age / 1.5) * level);
        // Lamp post with the North Pole sign.
        WW.glow(ctx, yard.x - 120 * K, yard.y - 52 * K, 50, [255, 205, 130], 0.5 * level);
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        herd.update(dt);
        updateElves(dt);
        updateBelt(dt);
        updateFlight(dt);
        for (const hs of houses) if (rand() < dt * 2) smoke.push({ x: hs.chimney.x, y: hs.chimney.y - 8, age: 0, r: 2 + rand() * 2, vx: 4 + rand() * 5 });
        for (const p of smoke) {
          p.age += dt;
          p.x += p.vx * dt;
          p.y -= 9 * dt;
          p.r += 3 * dt;
        }
        smoke = smoke.filter((p) => p.age < 4);
        for (const p of sparkles) {
          p.age += dt;
          p.y += 6 * dt;
        }
        sparkles = sparkles.filter((p) => p.age < 1.5);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        const trees = forest.items();
        lastTrees = trees;
        for (const it of trees) forest.drawShadow(ctx, it, 'day', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => { forest.drawTree(ctx, it, 'day', env.dpr); forest.drawLights(ctx, it, time, LIGHTS, 0.3); } }));
        for (const hs of houses) items.push({ y: hs.y + hs.h + 12, draw: () => drawHouse(ctx, hs) });
        items.push({ y: paddock.y + 37, draw: () => drawStable(ctx) });
        items.push({ y: paddock.y + paddock.h, draw: () => drawFence(ctx) });
        for (const a of herd.list) items.push({ y: a.y, draw: () => WW.scaled(ctx, a.x, a.y, 1.6, () => { ctx.save(); ctx.translate(a.x, a.y); ctx.scale(a.dir, 1); drawReindeer(ctx, 0, 0, a.moving ? time : 0, a.ph); ctx.restore(); }) });
        const inYard = (draw) => () => WW.scaled(ctx, yard.x, yard.y, K, draw);
        items.push({ y: onScreen(pilePos()).y + 8, draw: inYard(() => drawPile(ctx)) });
        items.push({ y: yard.y + 2, draw: inYard(() => drawBelt(ctx, time)) });
        // North Pole: striped post with a golden ball.
        items.push({
          y: yard.y - 28 * K,
          draw: inYard(() => {
            const x = yard.x - 120, y = yard.y - 28;
            ctx.fillStyle = 'rgba(70,95,140,0.3)';
            ctx.fillRect(x, y - 1, 26, 3);
            for (let i = 0; i < 8; i++) {
              ctx.fillStyle = i % 2 ? '#ffffff' : '#c1121f';
              ctx.fillRect(x - 2, y - 4 * (i + 1), 4, 4);
            }
            ctx.fillStyle = '#ffd166';
            ctx.beginPath();
            ctx.arc(x, y - 35, 3.6, 0, Math.PI * 2);
            ctx.fill();
          }),
        });
        for (const e of elves) {
          const q = elfPath(e, WW.clamp(e.u, 0, 1));
          items.push({ y: q.y, draw: () => WW.scaled(ctx, q.x, q.y, 1.4, () => drawElf(ctx, q.x, q.y, time, e.ph, e.back ? null : e.gift, e.back ? -1 : 1)) });
        }
        const s = sleighPos();
        if (!flight || flight.u <= 0) {
          items.push({ y: s.y + 10, draw: inYard(() => { ctx.save(); ctx.translate(s.x, s.y); ctx.fillStyle = 'rgba(70,95,140,0.25)'; ctx.fillRect(-24, -6, 100, 18); drawSleigh(ctx, time, false, Math.min(1, belt.length / 4)); ctx.restore(); }) });
        }
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();

        for (const sp of smoke) {
          ctx.fillStyle = `rgba(150,160,180,${0.3 * (1 - sp.age / 4)})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
          ctx.fill();
        }
        if (flight && flight.u > 0) {
          const f = flightPos();
          // Shadow on the ground, then the sleigh up in the air, a little larger.
          ctx.fillStyle = `rgba(70,95,140,${0.25 * (1 - Math.min(1, f.h / 300))})`;
          ctx.beginPath();
          ctx.ellipse(f.x + 30 * K, f.y + 4, 55 * K, 9 * K, f.a, 0, Math.PI * 2);
          ctx.fill();
          ctx.save();
          ctx.translate(f.x, f.y - f.h);
          ctx.rotate(f.a);
          ctx.scale(K * (1 + f.h / 600), K * (1 + f.h / 600));
          drawSleigh(ctx, time, true, 1);
          ctx.restore();
        }
        ctx.fillStyle = '#fff3c4';
        for (const sp of sparkles) {
          ctx.globalAlpha = 1 - sp.age / 1.5;
          ctx.fillRect(sp.x - 1, sp.y - 1, 2, 2);
        }
        ctx.globalAlpha = 1;
      },
    };
  });
})(window.WW);
