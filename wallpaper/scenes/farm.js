'use strict';
/*
 * Farm in summer seen from above: a patchwork of fields, a fenced pasture in the largest free area
 * with cows and sheep, chickens around the farmhouse and barn, and a tractor working a field.
 * Trees and hedges grow where the desktop icons are. At night the farmhouse windows and the yard
 * lamp glow and fireflies dance over the pasture.
 */
(function (WW) {
  const CROPS = [
    { base: '#d9b44a', row: 'rgba(160,120,30,0.35)' }, // wheat
    { base: '#7cae4c', row: 'rgba(60,110,40,0.4)' }, // young crops
    { base: '#8b6a45', row: 'rgba(90,60,35,0.45)' }, // ploughed
    { base: '#a7c957', row: 'rgba(110,150,50,0.4)' }, // hay
    { base: '#c9a3d8', row: 'rgba(120,80,150,0.35)' }, // lavender
  ];

  WW.scene('farm', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let pasture = null;
    let yard = null;
    let blockers = [];
    let animals = null;
    let chickens = null;
    let fireflies = null;
    let tractor = null;
    let fields = [];
    const forest = WW.Forest({ palette: 'summer', types: { oak: 3, fruit: 3, poplar: 2, bush: 3 }, size: [28, 60] });
    const rand = Math.random;

    const inPasture = (x, y, k = 1) => {
      const dx = (x - pasture.cx) / (pasture.rx * k), dy = (y - pasture.cy) / (pasture.ry * k);
      return dx * dx + dy * dy < 1;
    };

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      c.fillStyle = '#7fb24f';
      c.fillRect(0, 0, W, H);
      // Fields on a grid; hedgerows and dirt tracks between them.
      const r = WW.rng(15);
      fields = [];
      c.save();
      c.translate(W / 2, H / 2);
      const fw = 240, fh = 170;
      for (let gy = -H / 2 - fh; gy < H / 2 + fh; gy += fh) {
        for (let gx = -W / 2 - fw; gx < W / 2 + fw; gx += fw) {
          const crop = WW.pick(r, CROPS);
          const x = gx + 6, y = gy + 6, w = fw - 12, h = fh - 12;
          c.fillStyle = crop.base;
          c.fillRect(x, y, w, h);
          c.strokeStyle = crop.row;
          c.lineWidth = 1.5;
          const vertical = r() < 0.5;
          c.beginPath();
          if (vertical) for (let i = 4; i < w; i += 7) { c.moveTo(x + i, y); c.lineTo(x + i, y + h); }
          else for (let i = 4; i < h; i += 7) { c.moveTo(x, y + i); c.lineTo(x + w, y + i); }
          c.stroke();
          fields.push({ x: x + W / 2, y: y + H / 2, w, h, vertical });
        }
      }
      // Dirt tracks
      c.strokeStyle = '#c8a97a';
      c.lineWidth = 7;
      for (let gx = -W / 2 - fw; gx < W / 2 + fw; gx += fw * 2) {
        c.beginPath();
        c.moveTo(gx, -H);
        c.lineTo(gx, H);
        c.stroke();
      }
      c.restore();
      WW.speckle(c, W, H, 5, { dark: [40, 60, 20, 0.1], light: [255, 250, 210, 0.12] });
      // Pasture: grass with a wooden fence.
      c.fillStyle = '#8cc35c';
      c.beginPath();
      c.ellipse(pasture.cx, pasture.cy, pasture.rx, pasture.ry, 0, 0, Math.PI * 2);
      c.fill();
      for (let i = 0; i < pasture.rx * pasture.ry / 30; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r());
        c.fillStyle = r() < 0.92 ? 'rgba(70,130,40,0.4)' : WW.pick(r, ['#fff', '#ffe066']);
        c.fillRect(pasture.cx + Math.cos(a) * pasture.rx * d, pasture.cy + Math.sin(a) * pasture.ry * d, 1.5, 1.5);
      }
      c.strokeStyle = '#7a5532';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(pasture.cx, pasture.cy, pasture.rx, pasture.ry, 0, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#5e3f22';
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        c.fillRect(pasture.cx + Math.cos(a) * pasture.rx - 1.5, pasture.cy + Math.sin(a) * pasture.ry - 1.5, 3, 3);
      }
      // Water trough
      c.fillStyle = '#6b4a2f';
      c.fillRect(pasture.cx - 22, pasture.cy + pasture.ry * 0.5, 44, 10);
      c.fillStyle = '#5aa7c4';
      c.fillRect(pasture.cx - 20, pasture.cy + pasture.ry * 0.5 + 2, 40, 6);
      // Yard: gravel square next to the pasture.
      c.fillStyle = '#d7c6a3';
      c.beginPath();
      c.roundRect(yard.x - 70, yard.y - 50, 140, 110, 14);
      c.fill();
    }

    function chooseYard() {
      // Next to the pasture, on the side with more room and no icons.
      const cands = [
        { x: pasture.cx - pasture.rx - 90, y: pasture.cy }, { x: pasture.cx + pasture.rx + 90, y: pasture.cy },
        { x: pasture.cx, y: pasture.cy - pasture.ry - 70 }, { x: pasture.cx, y: pasture.cy + pasture.ry + 70 },
      ].filter((p) => p.x > 80 && p.x < W - 80 && p.y > 70 && p.y < H - 70);
      let best = cands[0] || { x: pasture.cx, y: pasture.cy - pasture.ry - 70 };
      let bestHit = Infinity;
      for (const p of cands) {
        const box = { x: p.x - 80, y: p.y - 60, w: 160, h: 130 };
        const hit = blockers.filter((b) => WW.overlap(b, box)).length;
        if (hit < bestHit) { bestHit = hit; best = p; }
      }
      return best;
    }

    function drawBuildings(ctx) {
      const { x, y } = yard;
      // Barn: red with a grey roof ridge.
      ctx.fillStyle = 'rgba(40,60,20,0.3)';
      ctx.fillRect(x - 62 + 6, y - 44 + 6, 56, 44);
      ctx.fillStyle = '#b23a2e';
      ctx.fillRect(x - 62, y - 44, 56, 44);
      ctx.fillStyle = '#8e2b22';
      ctx.fillRect(x - 62, y - 22, 56, 22);
      ctx.fillStyle = '#d9d9d9';
      ctx.fillRect(x - 62, y - 23, 56, 2);
      ctx.fillStyle = '#f2efe6';
      ctx.fillRect(x - 44, y - 2, 20, 6);
      // Farmhouse: white walls, orange tiles.
      ctx.fillStyle = 'rgba(40,60,20,0.3)';
      ctx.fillRect(x + 8 + 6, y - 30 + 6, 52, 36);
      ctx.fillStyle = '#e07a3f';
      ctx.fillRect(x + 8, y - 30, 52, 18);
      ctx.fillStyle = '#c4612c';
      ctx.fillRect(x + 8, y - 12, 52, 18);
      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(x + 8, y + 6, 52, 8);
      ctx.fillStyle = '#5d6b80';
      for (let i = 0; i < 3; i++) ctx.fillRect(x + 14 + i * 16, y + 7.5, 6, 5);
      // Hay bales
      ctx.fillStyle = '#e3c35a';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(x - 50 + i * 13, y + 40, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawCow(ctx, a) {
      const step = a.moving ? Math.sin(a.t * 6) * 1.2 : 0;
      const head = a.moving ? 0 : 3 + Math.sin(a.t * 0.7) * 1.5;
      ctx.fillStyle = 'rgba(30,50,20,0.3)';
      ctx.beginPath();
      ctx.ellipse(a.x + 4, a.y + 1, 14, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      if (a.kind === 'sheep') {
        ctx.fillStyle = '#2b2b2b';
        ctx.fillRect(a.x - 5 + step, a.y - 5, 1.6, 5);
        ctx.fillRect(a.x + 4 - step, a.y - 5, 1.6, 5);
        ctx.fillStyle = '#f4f1ea';
        for (const [dx, dy] of [[-4, -8], [0, -10], [4, -8], [0, -7], [-2, -11], [3, -11]]) {
          ctx.beginPath();
          ctx.arc(a.x + dx, a.y + dy, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#2b2b2b';
        ctx.beginPath();
        ctx.ellipse(a.x + a.dir * 8, a.y - 9 + head * 0.6, 3, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.fillStyle = '#3a3a3a';
      for (const lx of [-8, -4, 5, 9]) ctx.fillRect(a.x + lx * a.dir + (lx < 0 ? step : -step), a.y - 7, 2, 7);
      ctx.fillStyle = a.kind === 'brown' ? '#8d5a3b' : '#f6f4ef';
      ctx.beginPath();
      ctx.roundRect(a.x - 12, a.y - 15, 24, 10, 5);
      ctx.fill();
      if (a.kind !== 'brown') {
        ctx.fillStyle = '#2b2b2b';
        ctx.beginPath();
        ctx.ellipse(a.x - 4, a.y - 11, 4, 2.5, 0.3, 0, Math.PI * 2);
        ctx.ellipse(a.x + 5, a.y - 9, 3, 2, -0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = a.kind === 'brown' ? '#7a4b30' : '#f6f4ef';
      ctx.beginPath();
      ctx.ellipse(a.x + a.dir * 14, a.y - 12 + head, 4.5, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2b8b0';
      ctx.beginPath();
      ctx.ellipse(a.x + a.dir * 17, a.y - 11.5 + head, 2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawChicken(ctx, a) {
      const peck = a.moving ? 0 : Math.max(0, Math.sin(a.t * 5)) * 2;
      ctx.fillStyle = 'rgba(30,50,20,0.25)';
      ctx.beginPath();
      ctx.ellipse(a.x + 1, a.y + 1, 3.5, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 3, 3.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(a.x + a.dir * 3, a.y - 5 + peck, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e63946';
      ctx.fillRect(a.x + a.dir * 3 - 0.5, a.y - 7.5 + peck, 1, 1.5);
      ctx.fillStyle = '#f4a261';
      ctx.fillRect(a.x + a.dir * 4.6, a.y - 5 + peck, 1.4, 1);
    }

    function drawTractor(ctx, t) {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.angle);
      ctx.fillStyle = 'rgba(30,50,20,0.3)';
      ctx.fillRect(-12, -6, 30, 16);
      ctx.fillStyle = '#222';
      ctx.fillRect(-12, -10, 9, 4);
      ctx.fillRect(-12, 6, 9, 4);
      ctx.fillRect(5, -8, 6, 3);
      ctx.fillRect(5, 5, 6, 3);
      ctx.fillStyle = '#2d8a3e';
      ctx.fillRect(-10, -6, 24, 12);
      ctx.fillStyle = '#e9c46a';
      ctx.fillRect(-9, -5, 8, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-8, -4, 6, 8);
      ctx.restore();
    }

    function setup() {
      pasture = WW.largestEllipse(W, H, blockers, { aspect: 1.5, max: Math.min(W, H) * 0.26 });
      yard = chooseYard();
      paintBackground();
      const inside = (x, y) => inPasture(x, y, 0.9);
      animals = WW.Wanderers(Math.round(WW.clamp(pasture.rx * pasture.ry / 3500, 5, 14)), (i) => ({ kind: i % 3 === 0 ? 'sheep' : i % 3 === 1 ? 'cow' : (rand() < 0.5 ? 'brown' : 'cow') }), { area: inside, speed: [6, 12], pause: [4, 12], W, H });
      chickens = WW.Wanderers(7, () => ({ color: WW.pick(rand, ['#ffffff', '#c47a3d', '#e0c28c']) }), { area: (x, y) => Math.abs(x - yard.x) < 75 && Math.abs(y - yard.y - 20) < 45 && !(y < yard.y + 16 && Math.abs(x - yard.x) < 64), speed: [15, 28], pause: [0.5, 3], W, H });
      fireflies = WW.Fireflies(30, W, H, (x, y) => inPasture(x, y, 1.1));
      // A tractor ploughing the free field closest to the middle, row by row.
      const field = fields.filter((f) => f.x > 20 && f.y > 20 && f.x + f.w < W - 20 && f.y + f.h < H - 20 && !blockers.some((b) => WW.overlap(b, f)) && !inPasture(f.x + f.w / 2, f.y + f.h / 2, 1.3))
        .sort((a, b) => Math.hypot(a.x - W / 2, a.y - H / 2) - Math.hypot(b.x - W / 2, b.y - H / 2))[0];
      tractor = field ? { field, row: 0, k: 0, x: field.x, y: field.y, angle: 0 } : null;
    }

    function updateTractor(dt) {
      if (!tractor) return;
      const f = tractor.field;
      const rows = Math.floor(f.h / 18);
      tractor.k += (dt * 22) / f.w;
      if (tractor.k >= 1) {
        tractor.k = 0;
        tractor.row = (tractor.row + 1) % rows;
      }
      const forward = tractor.row % 2 === 0;
      const k = forward ? tractor.k : 1 - tractor.k;
      tractor.x = f.x + 10 + k * (f.w - 20);
      tractor.y = f.y + 12 + tractor.row * 18;
      tractor.angle = forward ? 0 : Math.PI;
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        blockers = forest.blockers(10);
        setup();
      },

      icons(list) {
        forest.setIcons(list);
        blockers = forest.blockers(10);
        const next = WW.largestEllipse(W, H, blockers, { aspect: 1.5, max: Math.min(W, H) * 0.26 });
        if (!pasture || Math.abs(next.cx - pasture.cx) > 30 || Math.abs(next.cy - pasture.cy) > 30 || Math.abs(next.rx - pasture.rx) > 30) setup();
      },

      lights(time, level) {
        const ctx = env.ctx;
        WW.glow(ctx, yard.x + 34, yard.y + 22, 70, [255, 200, 120], 0.35 * level);
        ctx.fillStyle = `rgba(255,214,130,${level})`;
        for (let i = 0; i < 3; i++) ctx.fillRect(yard.x + 14 + i * 16, yard.y + 7.5, 6, 5);
        WW.glow(ctx, yard.x - 34, yard.y + 8, 55, [255, 220, 160], 0.3 * level);
        WW.glow(ctx, yard.x - 34, yard.y + 4, 6, [255, 240, 200], 0.9 * level);
        if (tractor) WW.glow(ctx, tractor.x + Math.cos(tractor.angle) * 20, tractor.y, 30, [255, 245, 210], 0.4 * level);
        fireflies.draw(ctx, time, level);
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        animals.update(dt);
        chickens.update(dt);
        fireflies.update(dt);
        updateTractor(dt);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        if (tractor) {
          // Freshly ploughed strip behind the tractor.
          const f = tractor.field;
          ctx.fillStyle = 'rgba(110,80,50,0.55)';
          for (let r = 0; r < tractor.row; r++) ctx.fillRect(f.x + 4, f.y + 5 + r * 18, f.w - 8, 14);
          const forward = tractor.row % 2 === 0;
          const x0 = forward ? f.x + 4 : tractor.x, x1 = forward ? tractor.x : f.x + f.w - 4;
          ctx.fillRect(x0, f.y + 5 + tractor.row * 18, Math.max(0, x1 - x0), 14);
        }

        const trees = forest.items();
        for (const it of trees) forest.drawShadow(ctx, it, 'summer', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'summer', env.dpr) }));
        for (const a of animals.list) items.push({ y: a.y, draw: () => WW.scaled(ctx, a.x, a.y, 1.5, () => drawCow(ctx, a)) });
        for (const a of chickens.list) items.push({ y: a.y, draw: () => WW.scaled(ctx, a.x, a.y, 1.4, () => drawChicken(ctx, a)) });
        items.push({ y: yard.y + 10, draw: () => drawBuildings(ctx) });
        if (tractor) items.push({ y: tractor.y, draw: () => WW.scaled(ctx, tractor.x, tractor.y, 1.3, () => drawTractor(ctx, tractor)) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
      },
    };
  });
})(window.WW);
