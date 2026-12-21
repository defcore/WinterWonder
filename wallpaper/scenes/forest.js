'use strict';
/*
 * Summer forest with a clearing, seen from above. Trees cover the screen; where the desktop icons
 * are the forest is densest, and the largest free area is a sunny clearing with a small pond
 * where deer graze and rabbits hop. Birds fly over the treetops; at night fireflies glow in the
 * clearing.
 */
(function (WW) {
  WW.scene('forest', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let woods = null; // the static background forest
    let clearing = null;
    let blockers = [];
    let deer = null;
    let rabbits = null;
    let fireflies = null;
    let birds = [];
    const forest = WW.Forest({ palette: 'summer', types: { oak: 4, spruce: 3, fir: 2, poplar: 2, bush: 2 }, size: [34, 70], density: 1.2 });
    const rand = Math.random;

    const inClearing = (x, y, k = 1) => {
      const dx = (x - clearing.cx) / (clearing.rx * k), dy = (y - clearing.cy) / (clearing.ry * k);
      return dx * dx + dy * dy < 1;
    };
    const pond = () => ({ x: clearing.cx + clearing.rx * 0.35, y: clearing.cy + clearing.ry * 0.15, rx: clearing.rx * 0.22, ry: clearing.ry * 0.2 });

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      c.fillStyle = '#35602f';
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 41, { dark: [15, 40, 15, 0.25], light: [90, 140, 60, 0.18], count: 1.4 });
      // Clearing: sunny grass with a soft edge.
      c.save();
      c.filter = 'blur(18px)';
      c.fillStyle = '#88bf63';
      c.beginPath();
      c.ellipse(clearing.cx, clearing.cy, clearing.rx * 1.08, clearing.ry * 1.08, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      const r = WW.rng(4);
      for (let i = 0; i < clearing.rx * clearing.ry / 25; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r());
        const x = clearing.cx + Math.cos(a) * clearing.rx * d, y = clearing.cy + Math.sin(a) * clearing.ry * d;
        c.fillStyle = r() < 0.9 ? 'rgba(60,120,40,0.35)' : WW.pick(r, ['#fff', '#ffe066', '#ff8fab', '#c77dff']);
        c.fillRect(x, y, 1.5, 1.5);
      }
      // Pond
      const p = pond();
      c.fillStyle = '#3d6b3a';
      c.beginPath();
      c.ellipse(p.x, p.y, p.rx + 5, p.ry + 4, 0, 0, Math.PI * 2);
      c.fill();
      const g = c.createRadialGradient(p.x - p.rx * 0.3, p.y - p.ry * 0.3, 2, p.x, p.y, p.rx);
      g.addColorStop(0, '#6fb6c9');
      g.addColorStop(1, '#2f7186');
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
      c.fill();
      // Water lilies
      for (let i = 0; i < 6; i++) {
        const x = p.x + (r() - 0.5) * p.rx * 1.2, y = p.y + (r() - 0.5) * p.ry * 1.1;
        c.fillStyle = '#4d9a46';
        c.beginPath();
        c.arc(x, y, 4 + r() * 3, 0.3, Math.PI * 2);
        c.lineTo(x, y);
        c.fill();
        if (r() < 0.5) {
          c.fillStyle = '#ffd6e5';
          c.beginPath();
          c.arc(x + 1, y - 1, 2, 0, Math.PI * 2);
          c.fill();
        }
      }
    }

    /** Trees everywhere outside the clearing and the icon forests, painted once into a layer. */
    function paintWoods() {
      woods = WW.layer(W, H, env.dpr);
      const c = woods.ctx;
      const r = WW.rng(77);
      const trees = [];
      const step = 30;
      for (let y = -10; y < H + 50; y += step * 0.8) {
        for (let x = -10; x < W + 20; x += step) {
          const px = x + (r() - 0.5) * step, py = y + (r() - 0.5) * step;
          if (inClearing(px, py, 1.05)) continue;
          if (blockers.some((b) => WW.inside(b, px, py))) continue;
          trees.push({ x: px, y: py, size: 40 + r() * 34, type: WW.pick(r, ['oak', 'oak', 'spruce', 'fir', 'poplar']), variant: Math.floor(r() * 6) });
        }
      }
      trees.sort((a, b) => a.y - b.y);
      for (const t of trees) forest.drawShadow(c, { tree: t, scale: 1 }, 'summer', env.dpr);
      for (const t of trees) forest.drawTree(c, { tree: t, scale: 1 }, 'summer', env.dpr);
    }

    function drawDeer(ctx, a) {
      const step = a.moving ? Math.sin(a.t * 8) * 1.5 : 0;
      const head = a.moving ? 0 : Math.sin(a.t * 0.8) * 2 + 3; // grazing: head down
      ctx.fillStyle = 'rgba(20,40,15,0.3)';
      ctx.beginPath();
      ctx.ellipse(a.x + 4, a.y + 1, 12, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b4226';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const lx of [-6, -3, 4, 7]) {
        ctx.moveTo(a.x + lx * a.dir, a.y - 8);
        ctx.lineTo(a.x + lx * a.dir + (lx < 0 ? step : -step), a.y);
      }
      ctx.stroke();
      ctx.fillStyle = '#a5683a';
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 10, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f3e3cf';
      ctx.beginPath();
      ctx.arc(a.x - a.dir * 9.5, a.y - 11, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a5683a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x + a.dir * 7, a.y - 12);
      ctx.lineTo(a.x + a.dir * 11, a.y - 18 + head);
      ctx.stroke();
      ctx.fillStyle = '#9a5f34';
      ctx.beginPath();
      ctx.ellipse(a.x + a.dir * 13, a.y - 18 + head, 3.6, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      if (a.stag) {
        ctx.strokeStyle = '#d9c3a0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x + a.dir * 12, a.y - 20 + head);
        ctx.lineTo(a.x + a.dir * 10, a.y - 27 + head);
        ctx.lineTo(a.x + a.dir * 7, a.y - 29 + head);
        ctx.moveTo(a.x + a.dir * 10, a.y - 25 + head);
        ctx.lineTo(a.x + a.dir * 14, a.y - 28 + head);
        ctx.stroke();
      }
    }

    function drawRabbit(ctx, a) {
      const hop = a.moving ? Math.abs(Math.sin(a.t * 10)) * 4 : 0;
      ctx.fillStyle = 'rgba(20,40,15,0.25)';
      ctx.beginPath();
      ctx.ellipse(a.x + 2, a.y + 1, 6, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const y = a.y - hop;
      ctx.fillStyle = '#9c8466';
      ctx.beginPath();
      ctx.ellipse(a.x, y - 4, 5.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(a.x + a.dir * 5, y - 7, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(a.x + a.dir * 4.5 - 0.8, y - 14, 1.6, 6);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(a.x - a.dir * 5.5, y - 4, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    function setup() {
      clearing = WW.largestEllipse(W, H, blockers, { aspect: 1.4, max: Math.min(W, H) * 0.32 });
      paintBackground();
      paintWoods();
      const p = pond();
      const meadow = (x, y) => inClearing(x, y, 0.85) && ((x - p.x) / (p.rx + 14)) ** 2 + ((y - p.y) / (p.ry + 14)) ** 2 > 1;
      deer = WW.Wanderers(4, (i) => ({ stag: i === 0 }), { area: meadow, speed: [10, 18], pause: [3, 9], W, H });
      rabbits = WW.Wanderers(3, () => ({}), { area: meadow, speed: [20, 35], pause: [1, 5], W, H });
      fireflies = WW.Fireflies(35, W, H, (x, y) => inClearing(x, y, 1.1));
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
        const next = WW.largestEllipse(W, H, blockers, { aspect: 1.4, max: Math.min(W, H) * 0.32 });
        if (!clearing || Math.abs(next.cx - clearing.cx) > 30 || Math.abs(next.cy - clearing.cy) > 30 || Math.abs(next.rx - clearing.rx) > 30) setup();
        else paintWoods();
      },

      lights(time, level) {
        fireflies.draw(env.ctx, time, level);
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        deer.update(dt);
        rabbits.update(dt);
        fireflies.update(dt);
        if (birds.length < 3 && rand() < dt * 0.05) {
          const dir = rand() < 0.5 ? 1 : -1;
          const y = rand() * H;
          for (let i = 0; i < 1 + Math.floor(rand() * 4); i++) birds.push({ x: dir > 0 ? -30 - i * 18 : W + 30 + i * 18, y: y + (i % 2 ? 1 : -1) * i * 10, dir });
        }
        for (const b of birds) b.x += b.dir * 60 * dt;
        birds = birds.filter((b) => b.x > -120 && b.x < W + 120);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        // Sunlight flecks drifting over the clearing.
        const p = pond();
        ctx.fillStyle = WW.radial(ctx, p.x - p.rx * 0.2 + Math.sin(time * 0.6) * 4, p.y - p.ry * 0.3, p.rx * 0.5, [255, 255, 255, 0.18]);
        ctx.fillRect(p.x - p.rx, p.y - p.ry, p.rx * 2, p.ry * 2);

        const items = [];
        for (const a of deer.list) items.push({ y: a.y, draw: () => WW.scaled(ctx, a.x, a.y, 1.6, () => drawDeer(ctx, a)) });
        for (const a of rabbits.list) items.push({ y: a.y, draw: () => WW.scaled(ctx, a.x, a.y, 1.4, () => drawRabbit(ctx, a)) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();

        ctx.drawImage(woods.canvas, 0, 0, W, H);
        const trees = forest.items();
        for (const it of trees) forest.drawShadow(ctx, it, 'summer', env.dpr);
        trees.sort((a, b) => a.y - b.y);
        for (const it of trees) forest.drawTree(ctx, it, 'summer', env.dpr);
        for (const b of birds) WW.drawBird(ctx, b.x, b.y, b.dir > 0 ? 0 : Math.PI, time + b.y, '#3a3a3a', 1.1);
      },
    };
  });
})(window.WW);
