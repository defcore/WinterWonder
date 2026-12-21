'use strict';
/*
 * Summer beach seen from above. The sea lies on the side of the screen with fewer icons and its
 * waves roll onto the sand. Palms and bushes grow where icons are on the sand, rocks where icons
 * are in the water. Umbrellas and towels fill the free beach, people stroll along the water,
 * swimmers bob in the shallows, sailboats drift by and seagulls fly over. At night torches glow
 * and the moon shines on the water.
 */
(function (WW) {
  const UMBRELLAS = [['#ff595e', '#ffffff'], ['#1982c4', '#ffffff'], ['#ffca3a', '#ff924c'], ['#8ac926', '#ffffff'], ['#6a4c93', '#ffd6e0']];
  const TOWELS = ['#ff595e', '#1982c4', '#ffca3a', '#8ac926', '#ff70a6', '#f15bb5'];

  WW.scene('beach', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let sea = null;
    let side = 1; // +1: sea on the right, -1: sea on the left
    let iconsNow = [];
    let spots = [];
    let walkers = [];
    let swimmers = [];
    let boats = [];
    let gulls = [];
    let blockers = [];
    const land = WW.Forest({ palette: 'summer', types: { palm: 5, bush: 3 }, size: [30, 66] });
    const rocks = WW.Forest({ palette: 'summer', types: { rock: 4, palm: 1 }, size: [26, 48], density: 0.6 });
    const rand = Math.random;

    const shoreX = (y) => (side > 0 ? W * 0.6 : W * 0.4) + Math.sin(y * 0.006) * 30 + Math.sin(y * 0.017 + 1) * 14;
    const isSea = (x, y) => side * (x - shoreX(y)) > 0;

    function chooseSide() {
      let left = 0, right = 0;
      for (const r of WW.iconsOnly(iconsNow)) {
        if (r.x + r.w / 2 < W / 2) left++; else right++;
      }
      return right <= left ? 1 : -1;
    }

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      c.fillStyle = '#ecd9a8';
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 12, { dark: [170, 140, 90, 0.14], light: [255, 245, 215, 0.4], count: 1.4 });
      const r = WW.rng(6);
      for (let i = 0; i < (W * H) / 400; i++) {
        c.fillStyle = r() < 0.5 ? 'rgba(160,130,80,0.35)' : 'rgba(255,250,230,0.5)';
        c.fillRect(r() * W, r() * H, 1, 1);
      }
      // Wet sand near the water.
      c.save();
      c.filter = 'blur(8px)';
      c.fillStyle = 'rgba(170,140,95,0.45)';
      c.beginPath();
      for (let y = -20; y <= H + 20; y += 10) {
        const x = shoreX(y) - side * 40;
        if (y === -20) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.lineTo(side > 0 ? W + 20 : -20, H + 20);
      c.lineTo(side > 0 ? W + 20 : -20, -20);
      c.closePath();
      c.fill();
      c.restore();
      // Shells
      for (let i = 0; i < 40; i++) {
        const y = r() * H, x = shoreX(y) - side * (20 + r() * 80);
        c.fillStyle = WW.pick(r, ['#fff4e6', '#f7c6b4', '#e8d5c4']);
        c.beginPath();
        c.arc(x, y, 1.5 + r() * 1.5, 0, Math.PI * 2);
        c.fill();
      }
      // The sea colours, clipped to the moving waterline each frame.
      sea = WW.layer(W, H, env.dpr);
      const s = sea.ctx;
      const g = side > 0 ? s.createLinearGradient(W * 0.55, 0, W, 0) : s.createLinearGradient(W * 0.45, 0, 0, 0);
      g.addColorStop(0, '#6fd6d2');
      g.addColorStop(0.25, '#3fb8cc');
      g.addColorStop(1, '#1667a6');
      s.fillStyle = g;
      s.fillRect(0, 0, W, H);
      WW.speckle(s, W, H, 9, { dark: [10, 60, 110, 0.12], light: [150, 230, 240, 0.12] });
    }

    /** Free sand for umbrellas and towels. */
    function placeSpots() {
      spots = [];
      const r = WW.rng(23);
      for (let y = 60; y < H - 40; y += 95) {
        for (let k = 0; k < 5; k++) {
          const x = shoreX(y) - side * (90 + k * 105 + r() * 30);
          const yy = y + (r() - 0.5) * 30;
          if (x < 40 || x > W - 40) continue;
          if (blockers.some((b) => WW.inside(WW.inflate(b, 18), x, yy))) continue;
          if (r() < 0.45) continue;
          spots.push({ x, y: yy, colors: WW.pick(r, UMBRELLAS), towel: WW.pick(r, TOWELS), person: r() < 0.7 ? WW.person(r) : null, rot: r() * 6.28 });
        }
      }
    }

    function makeMovers() {
      walkers = [];
      for (let i = 0; i < Math.round(WW.clamp(H / 150, 3, 8)); i++) {
        walkers.push({ p: WW.person(), y: rand() * H, v: (12 + rand() * 10) * (rand() < 0.5 ? 1 : -1), off: 18 + rand() * 30, t: rand() * 10 });
      }
      swimmers = [];
      for (let i = 0; i < Math.round(WW.clamp(H / 120, 4, 10)); i++) {
        swimmers.push({ p: WW.person(), y: rand() * H, off: 40 + rand() * 110, ph: rand() * 6, ring: rand() < 0.4 ? WW.pick(rand, ['#ff595e', '#ffca3a', '#ff70a6']) : null });
      }
      boats = [];
      for (let i = 0; i < 2; i++) boats.push({ y: rand() * H, v: (6 + rand() * 6) * (i ? -1 : 1), off: 220 + i * 120, sail: WW.pick(rand, ['#ffffff', '#ff595e', '#ffca3a']) });
    }

    function seaPath(ctx, wave) {
      ctx.beginPath();
      for (let y = -20; y <= H + 20; y += 8) {
        const x = shoreX(y) - side * wave(y);
        if (y === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(side > 0 ? W + 20 : -20, H + 20);
      ctx.lineTo(side > 0 ? W + 20 : -20, -20);
      ctx.closePath();
    }

    function drawSpot(ctx, s, time) {
      // Towel and someone sunbathing next to the umbrella.
      ctx.save();
      ctx.translate(s.x - side * 22, s.y + 10);
      ctx.rotate(0.15 * Math.sin(s.rot));
      ctx.fillStyle = s.towel;
      ctx.fillRect(-9, -18, 18, 34);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(-9, -12, 18, 3);
      ctx.fillRect(-9, 8, 18, 3);
      if (s.person) {
        ctx.fillStyle = '#e8b48a';
        ctx.beginPath();
        ctx.arc(0, -11, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = s.person.jacket;
        ctx.fillRect(-4, -7, 8, 9);
        ctx.fillStyle = '#e8b48a';
        ctx.fillRect(-3.5, 2, 3, 11);
        ctx.fillRect(0.5, 2, 3, 11);
      }
      ctx.restore();
      // Umbrella: striped disc with a shadow.
      ctx.fillStyle = 'rgba(120,90,40,0.25)';
      ctx.beginPath();
      ctx.ellipse(s.x + 14, s.y + 10, 20, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = s.colors[i % 2];
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.arc(s.x, s.y, 19, s.rot + (i * Math.PI) / 4, s.rot + ((i + 1) * Math.PI) / 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.arc(s.x + 3, s.y + 3, 19, 0, Math.PI * 2);
      ctx.arc(s.x, s.y, 19, 0, Math.PI * 2, true);
      ctx.fill();
      ctx.fillStyle = '#5a4630';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawWalker(ctx, w, time) {
      const x = shoreX(w.y) - side * w.off, y = w.y;
      const step = Math.sin(time * 6 + w.t) * 1.4;
      ctx.fillStyle = 'rgba(120,90,40,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 3, y + 1, 5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8b48a';
      ctx.fillRect(x - 2 + step * 0.4, y - 4, 1.7, 4);
      ctx.fillRect(x + 0.4 - step * 0.4, y - 4, 1.7, 4);
      ctx.fillStyle = w.p.jacket;
      ctx.beginPath();
      ctx.ellipse(x, y - 6.5, 3.3, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8b48a';
      ctx.beginPath();
      ctx.arc(x, y - 11, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = w.p.hat;
      ctx.beginPath();
      ctx.arc(x, y - 11.8, 2.2, Math.PI, 0);
      ctx.fill();
    }

    function drawSwimmer(ctx, s, time) {
      const x = shoreX(s.y) + side * s.off + Math.sin(time * 0.5 + s.ph) * 6, y = s.y + Math.cos(time * 0.4 + s.ph) * 4;
      const bob = Math.sin(time * 2 + s.ph) * 0.6;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 7 + bob, 0, Math.PI * 2);
      ctx.stroke();
      if (s.ring) {
        ctx.strokeStyle = s.ring;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#e8b48a';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = s.p.hat;
      ctx.beginPath();
      ctx.arc(x, y - 0.5, 2.6, Math.PI, 0);
      ctx.fill();
    }

    function drawBoat(ctx, b, time) {
      const x = shoreX(b.y) + side * b.off, y = b.y;
      if (x < -40 || x > W + 40) return;
      const dir = b.v > 0 ? 1 : -1;
      // Wake
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - dir * 14);
      ctx.lineTo(x - 14, y - dir * 60);
      ctx.moveTo(x + 6, y - dir * 14);
      ctx.lineTo(x + 14, y - dir * 60);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,40,80,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 10, y + 6, 8, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5f1e8';
      ctx.beginPath();
      ctx.moveTo(x, y + dir * 18);
      ctx.quadraticCurveTo(x + 8, y, x + 6, y - dir * 14);
      ctx.lineTo(x - 6, y - dir * 14);
      ctx.quadraticCurveTo(x - 8, y, x, y + dir * 18);
      ctx.fill();
      // Sail, leaning with the wind.
      ctx.fillStyle = b.sail;
      ctx.beginPath();
      ctx.moveTo(x, y + dir * 8);
      ctx.lineTo(x + 14 + Math.sin(time) * 2, y - dir * 2);
      ctx.lineTo(x, y - dir * 12);
      ctx.fill();
    }

    function setup() {
      side = chooseSide();
      const onLand = iconsNow.filter((r) => !isSea(r.x + r.w / 2, r.y + r.h / 2));
      const inSea = iconsNow.filter((r) => isSea(r.x + r.w / 2, r.y + r.h / 2));
      land.setIcons(onLand);
      rocks.setIcons(inSea);
      blockers = [...land.blockers(10), ...rocks.blockers(10)];
      paintBackground();
      placeSpots();
    }

    let builtSide = 0;

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        setup();
        builtSide = side;
        makeMovers();
      },

      icons(list) {
        iconsNow = list;
        setup();
        if (side !== builtSide) {
          builtSide = side;
          makeMovers();
        }
      },

      lights(time, level) {
        const ctx = env.ctx;
        // Moonlight on the water and tiki torches by the umbrellas.
        ctx.save();
        seaPath(ctx, () => 0);
        ctx.clip();
        const mx = side > 0 ? W * 0.85 : W * 0.15;
        for (let i = 0; i < 26; i++) {
          const y = H * 0.08 + i * 12 + Math.sin(time + i) * 3;
          WW.glow(ctx, mx + Math.sin(time * 0.8 + i * 1.7) * 26, y, 14, [220, 230, 255], 0.22 * level);
        }
        ctx.restore();
        for (const s of spots) {
          const fl = 0.85 + 0.15 * Math.sin(time * 9 + s.rot * 10);
          WW.glow(ctx, s.x - side * 30, s.y - 22, 44, [255, 170, 80], 0.35 * level * fl);
          WW.glow(ctx, s.x - side * 30, s.y - 22, 5, [255, 220, 150], 0.95 * level * fl);
        }
      },

      frame(dt, time) {
        const ctx = env.ctx;
        land.update(dt);
        rocks.update(dt);
        for (const w of walkers) {
          w.y += w.v * dt;
          if (w.y < -20) w.y = H + 20;
          if (w.y > H + 20) w.y = -20;
        }
        for (const b of boats) {
          b.y += b.v * dt;
          if (b.y < -60) b.y = H + 60;
          if (b.y > H + 60) b.y = -60;
        }
        if (gulls.length < 4 && rand() < dt * 0.08) gulls.push({ x: rand() * W, y: H + 30, a: -Math.PI / 2 + (rand() - 0.5) * 0.8, v: 55 + rand() * 30 });
        for (const g of gulls) {
          g.a += Math.sin(time + g.v) * 0.2 * dt;
          g.x += Math.cos(g.a) * g.v * dt;
          g.y += Math.sin(g.a) * g.v * dt;
        }
        gulls = gulls.filter((g) => g.y > -40 && g.x > -40 && g.x < W + 40);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        // Waves: the waterline moves in and out, a second line of foam rolls in behind it.
        const wash = (y) => 8 + Math.sin(time * 0.9 + y * 0.004) * 10;
        ctx.save();
        seaPath(ctx, wash);
        ctx.clip();
        ctx.drawImage(sea.canvas, 0, 0, W, H);
        // Sun glitter
        for (let i = 0; i < 30; i++) {
          const gy = (i * 97) % H, gx = shoreX(gy) + side * (60 + ((i * 53) % 300));
          ctx.fillStyle = `rgba(255,255,255,${0.5 * Math.max(0, Math.sin(time * 3 + i))})`;
          ctx.fillRect(gx, gy, 2, 1);
        }
        ctx.restore();
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        seaPath(ctx, wash);
        ctx.stroke();
        const roll = (time * 0.25) % 1;
        ctx.lineWidth = 2;
        ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - roll)})`;
        ctx.beginPath();
        for (let y = -20; y <= H + 20; y += 8) {
          const x = shoreX(y) - side * wash(y) + side * (90 * (1 - roll) + 10);
          if (y === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();

        for (const s of swimmers) drawSwimmer(ctx, s, time);
        for (const b of boats) drawBoat(ctx, b, time);
        const trees = [...land.items(), ...rocks.items()];
        for (const it of trees) land.drawShadow(ctx, it, 'summer', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => land.drawTree(ctx, it, 'summer', env.dpr) }));
        for (const s of spots) items.push({ y: s.y, draw: () => drawSpot(ctx, s, time) });
        for (const w of walkers) items.push({ y: w.y, draw: () => WW.scaled(ctx, shoreX(w.y) - side * w.off, w.y, 1.4, () => drawWalker(ctx, w, time)) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        for (const g of gulls) WW.drawBird(ctx, g.x, g.y, g.a, time + g.v, '#ffffff', 1.2);
      },
    };
  });
})(window.WW);
