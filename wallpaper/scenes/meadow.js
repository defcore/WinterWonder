'use strict';
/*
 * Summer meadow full of flowers, seen from above. Trees and flowering bushes grow where the desktop
 * icons are; butterflies flutter over the meadow, rabbits hop about, the wind brushes over the
 * grass. On summer nights fireflies glow.
 */
(function (WW) {
  const FLOWERS = ['#ffffff', '#ffe066', '#ff8fab', '#c77dff', '#4cc9f0', '#ff595e', '#ffca3a'];
  const WINGS = [['#ff9f1c', '#2b2d42'], ['#ffffff', '#c9d6df'], ['#ffd60a', '#3a3a3a'], ['#4cc9f0', '#1d3557'], ['#ff70a6', '#6a0572']];

  WW.scene('meadow', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let blockers = [];
    let butterflies = [];
    let rabbits = null;
    let fireflies = null;
    const forest = WW.Forest({ palette: 'summer', types: { oak: 4, fruit: 3, poplar: 2, bush: 4 }, size: [28, 62] });
    const rand = Math.random;

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.3, H);
      g.addColorStop(0, '#8cc66b');
      g.addColorStop(1, '#6eaa52');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 31, { dark: [40, 90, 30, 0.12], light: [190, 230, 140, 0.18], count: 1.5 });
      const r = WW.rng(8);
      // Blades of grass.
      for (let i = 0; i < (W * H) / 90; i++) {
        const x = r() * W, y = r() * H;
        c.strokeStyle = r() < 0.5 ? 'rgba(60,120,40,0.35)' : 'rgba(170,215,120,0.35)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + (r() - 0.5) * 3, y - 3 - r() * 4);
        c.stroke();
      }
      // Flower patches: many small dots of one or two colours.
      for (let p = 0; p < (W * H) / 26000; p++) {
        const px = r() * W, py = r() * H, rad = 20 + r() * 70;
        const col = WW.pick(r, FLOWERS), col2 = WW.pick(r, FLOWERS);
        for (let i = 0; i < rad * 1.6; i++) {
          const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad;
          const x = px + Math.cos(a) * d, y = py + Math.sin(a) * d * 0.7;
          c.fillStyle = r() < 0.75 ? col : col2;
          c.beginPath();
          c.arc(x, y, 1.3 + r() * 1.4, 0, Math.PI * 2);
          c.fill();
          if (r() < 0.3) {
            c.fillStyle = '#ffd23f';
            c.fillRect(x - 0.5, y - 0.5, 1, 1);
          }
        }
      }
    }

    function makeButterflies() {
      butterflies = [];
      const n = Math.round(WW.clamp((W * H) / 90000, 8, 22));
      for (let i = 0; i < n; i++) {
        butterflies.push({ x: rand() * W, y: rand() * H, a: rand() * 6.28, v: 25 + rand() * 25, wing: WW.pick(rand, WINGS), ph: rand() * 6, size: 1.3 + rand() * 0.7 });
      }
    }

    function drawButterfly(ctx, b, time) {
      const flap = Math.abs(Math.sin(time * 14 + b.ph));
      const s = b.size;
      ctx.fillStyle = 'rgba(30,60,20,0.18)';
      ctx.beginPath();
      ctx.ellipse(b.x + 12, b.y + 10, 4 * s, 2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.a + Math.PI / 2);
      ctx.fillStyle = b.wing[0];
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 3.5 * s * flap, -1.5 * s, 3.6 * s * flap + 0.4, 3 * s, side * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(side * 2.6 * s * flap, 2.5 * s, 2.4 * s * flap + 0.3, 2.2 * s, side * -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = b.wing[1];
      ctx.fillRect(-0.6 * s, -3 * s, 1.2 * s, 6 * s);
      ctx.restore();
    }

    function drawRabbit(ctx, a, time) {
      const hop = a.moving ? Math.abs(Math.sin(a.t * 10)) * 4 : 0;
      ctx.fillStyle = 'rgba(30,60,20,0.25)';
      ctx.beginPath();
      ctx.ellipse(a.x + 2, a.y + 1, 6, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const y = a.y - hop;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.ellipse(a.x, y - 4, 5.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(a.x + a.dir * 5, y - 7, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(a.x + a.dir * 4.5 - 0.8, y - 14, 1.6, 6);
      ctx.fillRect(a.x + a.dir * 6 - 0.8, y - 13, 1.6, 5);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(a.x - a.dir * 5.5, y - 4, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    const free = (x, y) => !blockers.some((b) => WW.inside(b, x, y));

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        paintBackground();
        blockers = forest.blockers(10);
        makeButterflies();
        rabbits = WW.Wanderers(Math.round(WW.clamp(W / 400, 3, 7)), () => ({ color: WW.pick(rand, ['#a38b6d', '#8c7457', '#d9cbb5']) }), { area: free, speed: [20, 35], pause: [1, 6], W, H });
        fireflies = WW.Fireflies(40, W, H, free);
      },

      icons(list) {
        forest.setIcons(list);
        blockers = forest.blockers(10);
      },

      lights(time, level) {
        fireflies.draw(env.ctx, time, level);
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        rabbits.update(dt);
        fireflies.update(dt);
        for (const b of butterflies) {
          b.a += (Math.sin(time * 0.7 + b.ph) * 1.6 + (rand() - 0.5) * 2) * dt;
          b.x += Math.cos(b.a) * b.v * dt;
          b.y += Math.sin(b.a) * b.v * dt;
          if (b.x < -20) b.x = W + 20;
          if (b.x > W + 20) b.x = -20;
          if (b.y < -20) b.y = H + 20;
          if (b.y > H + 20) b.y = -20;
        }

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        // Wind running over the grass: a light band drifting across.
        const wx = ((time * 40) % (W + 600)) - 300;
        const g = ctx.createLinearGradient(wx - 200, 0, wx + 200, H * 0.3);
        g.addColorStop(0, 'rgba(220,255,180,0)');
        g.addColorStop(0.5, 'rgba(220,255,180,0.10)');
        g.addColorStop(1, 'rgba(220,255,180,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        const trees = forest.items();
        for (const it of trees) forest.drawShadow(ctx, it, 'summer', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'summer', env.dpr) }));
        for (const a of rabbits.list) items.push({ y: a.y, draw: () => WW.scaled(ctx, a.x, a.y, 1.5, () => drawRabbit(ctx, a, time)) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        for (const b of butterflies) drawButterfly(ctx, b, time);
      },
    };
  });
})(window.WW);
