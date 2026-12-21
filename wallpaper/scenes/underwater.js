'use strict';
/*
 * Underwater world, seen from the side. Coral reefs with swaying seaweed grow where the desktop
 * icons are; fish swim in schools and alone and steer around the reefs, jellyfish pulse up and
 * down, a turtle passes now and then, bubbles rise and sunbeams flicker from the surface. At night
 * the water gets dark and jellyfish and plankton glow.
 */
(function (WW) {
  const FISH = [['#ff9f1c', '#ffffff'], ['#ffd60a', '#3a86ff'], ['#4cc9f0', '#f72585'], ['#ff595e', '#ffca3a'], ['#8338ec', '#ffbe0b'], ['#06d6a0', '#073b4c']];
  const CORALS = ['#ff6b6b', '#ff9f80', '#f9c74f', '#c77dff', '#ff70a6', '#f3722c'];

  // Reef painters for the forest: branching coral, brain coral, sea fan, sponge.
  WW.painters.coral = (ctx, s, r) => {
    const col = WW.pick(r, CORALS);
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    const branch = (x, y, a, len, w, d) => {
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (d > 0) {
        branch(x2, y2, a - 0.4 - r() * 0.3, len * 0.72, w * 0.75, d - 1);
        branch(x2, y2, a + 0.4 + r() * 0.3, len * 0.72, w * 0.75, d - 1);
      }
    };
    branch(0, 0, -Math.PI / 2, s * 0.3, s * 0.08, 3);
  };
  WW.painters.brain = (ctx, s, r) => {
    const col = WW.pick(r, ['#e9c46a', '#f4a261', '#90be6d', '#f28482']);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.18, s * 0.32, s * 0.2, 0, Math.PI, 0);
    ctx.lineTo(s * 0.32, 0);
    ctx.lineTo(-s * 0.32, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc((r() - 0.5) * s * 0.3, -s * 0.15, s * (0.05 + r() * 0.1), Math.PI, 0);
      ctx.stroke();
    }
  };
  WW.painters.fan = (ctx, s, r) => {
    const col = WW.pick(r, ['#c77dff', '#ff70a6', '#ff9f80']);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI / 2 + (i / 13 - 0.5) * 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.5, Math.cos(a) * s * 0.42, Math.sin(a) * s * 0.85);
      ctx.stroke();
    }
  };
  WW.painters.sponge = (ctx, s, r) => {
    const col = WW.pick(r, ['#f9844a', '#f9c74f', '#577590']);
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * s * 0.14, h = s * (0.35 + r() * 0.35);
      ctx.fillStyle = col;
      ctx.fillRect(x - s * 0.06, -h, s * 0.12, h);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(x, -h, s * 0.05, s * 0.02, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  WW.PALETTES.reef = { ...WW.PALETTES.summer, shadow: 'rgba(0,30,60,0.25)' };

  WW.scene('underwater', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let blockers = [];
    let fish = [];
    let jellies = [];
    let bubbles = [];
    let plankton = [];
    let turtle = null;
    let nextTurtle = 15;
    let kelp = [];
    let iconsNow = [];
    const reef = WW.Forest({ palette: 'reef', types: { coral: 4, brain: 2, fan: 3, sponge: 2, rock: 2 }, size: [26, 58], density: 0.9 });
    const rand = Math.random;
    const floorY = (x) => H - 40 + Math.sin(x * 0.01) * 10 + Math.sin(x * 0.033) * 5;

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#3cc0d8');
      g.addColorStop(0.45, '#1a86b0');
      g.addColorStop(1, '#0b3f6b');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 17, { dark: [0, 30, 70, 0.12], light: [120, 220, 240, 0.08] });
      // Sandy floor with shells and stones.
      c.fillStyle = '#d8c08e';
      c.beginPath();
      c.moveTo(0, H);
      for (let x = 0; x <= W; x += 10) c.lineTo(x, floorY(x));
      c.lineTo(W, H);
      c.fill();
      const r = WW.rng(3);
      for (let i = 0; i < W / 12; i++) {
        const x = r() * W, y = floorY(x) + 4 + r() * 30;
        c.fillStyle = WW.pick(r, ['#bfa877', '#efe0c0', '#a38f66', '#f7c6b4']);
        c.beginPath();
        c.ellipse(x, y, 2 + r() * 3, 1.2 + r() * 1.5, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    function makeLife() {
      fish = [];
      // Schools: a leader and followers with fixed offsets.
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        const col = WW.pick(rand, FISH), y = H * (0.2 + rand() * 0.5), dir = rand() < 0.5 ? 1 : -1, x = rand() * W;
        for (let i = 0; i < 9; i++) {
          fish.push({ x: x - dir * (i % 3) * 14 - dir * Math.floor(i / 3) * 18, y: y + ((i % 3) - 1) * 10 + Math.floor(i / 3) * 4, dir, v: 40, col, size: 0.8, school: sIdx, ph: rand() * 6, drift: 0 });
        }
      }
      for (let i = 0; i < Math.round(WW.clamp(W / 120, 6, 16)); i++) {
        fish.push({ x: rand() * W, y: H * (0.1 + rand() * 0.75), dir: rand() < 0.5 ? 1 : -1, v: 18 + rand() * 30, col: WW.pick(rand, FISH), size: 1 + rand() * 1.1, school: -1, ph: rand() * 6, drift: 0 });
      }
      jellies = [];
      for (let i = 0; i < 4; i++) jellies.push({ x: rand() * W, y: H * (0.2 + rand() * 0.5), ph: rand() * 6, col: WW.pick(rand, [[255, 170, 220], [190, 160, 255], [160, 230, 255]]) });
      plankton = [];
      for (let i = 0; i < 80; i++) plankton.push({ x: rand() * W, y: rand() * H, ph: rand() * 6 });
    }

    function placeKelp() {
      kelp = [];
      for (const r of WW.iconsOnly(iconsNow)) {
        const n = 2 + Math.floor(rand() * 3);
        for (let i = 0; i < n; i++) kelp.push({ x: r.x + rand() * r.w, y: r.y + r.h + 10, len: 40 + rand() * 50, ph: rand() * 6 });
      }
      // And some along the sea floor.
      for (let x = 30; x < W; x += 70 + rand() * 90) kelp.push({ x, y: floorY(x) + 6, len: 60 + rand() * 90, ph: rand() * 6 });
    }

    function drawFish(ctx, f, time) {
      const s = f.size * 1.3;
      const tail = Math.sin(time * 10 + f.ph) * 2.5 * s;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(f.dir, 1);
      ctx.fillStyle = f.col[0];
      ctx.beginPath();
      ctx.ellipse(0, 0, 8 * s, 4.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6 * s, 0);
      ctx.lineTo(-12 * s, -4 * s + tail);
      ctx.lineTo(-12 * s, 4 * s + tail);
      ctx.fill();
      ctx.fillStyle = f.col[1];
      ctx.fillRect(-1.5 * s, -4 * s, 2 * s, 8 * s);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(4.5 * s, -1 * s, 1.6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(5 * s, -1 * s, 0.8 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawJelly(ctx, j, time) {
      const pulse = 0.85 + 0.15 * Math.sin(time * 2 + j.ph);
      ctx.fillStyle = `rgba(${j.col},0.55)`;
      ctx.beginPath();
      ctx.ellipse(j.x, j.y, 12 * pulse, 9 / pulse, 0, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = `rgba(${j.col},0.5)`;
      ctx.lineWidth = 1;
      for (let i = 0; i < 5; i++) {
        const x = j.x - 8 + i * 4;
        ctx.beginPath();
        ctx.moveTo(x, j.y);
        ctx.quadraticCurveTo(x + Math.sin(time * 2 + i + j.ph) * 4, j.y + 12, x + Math.sin(time * 1.5 + i) * 3, j.y + 24);
        ctx.stroke();
      }
    }

    function drawTurtle(ctx, t, time) {
      const flap = Math.sin(time * 2.5) * 0.5;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.scale(t.dir, 1);
      ctx.fillStyle = '#5f8f4e';
      ctx.save();
      ctx.rotate(-0.6 + flap);
      ctx.beginPath();
      ctx.ellipse(10, -12, 12, 4, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.rotate(0.4 - flap * 0.6);
      ctx.beginPath();
      ctx.ellipse(-14, 8, 8, 3, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.ellipse(26, -2, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a5a3a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,25,10,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-14, -6); ctx.lineTo(0, -10); ctx.lineTo(14, -6); ctx.lineTo(14, 6); ctx.lineTo(0, 10); ctx.lineTo(-14, 6); ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(29, -3, 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function updateFish(dt, time) {
      const leaders = new Map();
      for (const f of fish) {
        // Turn back at the edges, keep away from reefs and the floor.
        if (f.school < 0 || !leaders.has(f.school)) {
          if (f.x < -40) f.dir = 1;
          if (f.x > W + 40) f.dir = -1;
          const push = WW.avoid(f.x, f.y, f.dir, 0, blockers, 90);
          f.drift = WW.lerp(f.drift, push * 40, Math.min(1, dt * 2));
          if (f.y > floorY(f.x) - 40) f.drift = -25;
          if (f.y < 30) f.drift = 20;
          f.x += f.dir * f.v * dt;
          f.y += (f.drift + Math.sin(time * 0.8 + f.ph) * 8) * dt;
          if (f.school >= 0) leaders.set(f.school, f);
        } else {
          // Followers keep their place behind the leader.
          const l = leaders.get(f.school);
          f.dir = l.dir;
          f.x += f.dir * l.v * dt;
          f.y += (l.drift + Math.sin(time * 0.8 + l.ph) * 8) * dt;
        }
      }
    }

    function setup() {
      paintBackground();
      placeKelp();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        setup();
        makeLife();
      },

      icons(list) {
        iconsNow = list;
        reef.setIcons(list);
        blockers = reef.blockers(18);
        placeKelp();
      },

      lights(time, level) {
        const ctx = env.ctx;
        for (const j of jellies) WW.glow(ctx, j.x, j.y, 30, j.col, 0.45 * level * (0.7 + 0.3 * Math.sin(time * 2 + j.ph)));
        for (const p of plankton) {
          const on = Math.max(0, Math.sin(time * 1.3 + p.ph));
          WW.glow(ctx, p.x, p.y, 4, [140, 255, 230], 0.6 * on * level);
        }
      },

      frame(dt, time) {
        const ctx = env.ctx;
        reef.update(dt);
        updateFish(dt, time);
        for (const j of jellies) {
          j.y += Math.sin(time * 0.4 + j.ph) * 6 * dt - 2 * dt;
          j.x += Math.sin(time * 0.2 + j.ph) * 4 * dt;
          if (j.y < -30) j.y = H * 0.8;
        }
        for (const p of plankton) {
          p.y -= 3 * dt;
          if (p.y < 0) p.y = H;
        }
        if (rand() < dt * 3 && iconsNow.length + kelp.length) {
          const k = WW.pick(rand, kelp);
          bubbles.push({ x: k.x, y: k.y - k.len * 0.5, r: 1 + rand() * 2.5, ph: rand() * 6 });
        }
        for (const b of bubbles) {
          b.y -= (25 + b.r * 10) * dt;
          b.x += Math.sin(time * 3 + b.ph) * 10 * dt;
        }
        bubbles = bubbles.filter((b) => b.y > -10);
        nextTurtle -= dt;
        if (!turtle && nextTurtle <= 0) {
          const dir = rand() < 0.5 ? 1 : -1;
          turtle = { dir, x: dir > 0 ? -60 : W + 60, y: H * (0.25 + rand() * 0.4) };
        }
        if (turtle) {
          turtle.x += turtle.dir * 22 * dt;
          turtle.y += Math.sin(time * 0.5) * 5 * dt;
          if (turtle.x < -80 || turtle.x > W + 80) {
            turtle = null;
            nextTurtle = 30 + rand() * 40;
          }
        }

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        // Sunbeams from the surface.
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < 6; i++) {
          const x = ((i + 0.5) / 6) * W + Math.sin(time * 0.2 + i * 2) * 60;
          const a = 0.06 + 0.04 * Math.sin(time * 0.7 + i * 1.3);
          const g = ctx.createLinearGradient(0, 0, 0, H * 0.8);
          g.addColorStop(0, `rgba(220,250,255,${a})`);
          g.addColorStop(1, 'rgba(220,250,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(x - 30, 0);
          ctx.lineTo(x + 30, 0);
          ctx.lineTo(x + 140, H * 0.8);
          ctx.lineTo(x + 20, H * 0.8);
          ctx.fill();
        }
        // Caustics shimmering just below the surface.
        for (let i = 0; i < 40; i++) {
          const x = (i * 73.3) % W + Math.sin(time + i) * 10, y = 10 + ((i * 37) % 60);
          ctx.fillStyle = `rgba(255,255,255,${0.08 + 0.06 * Math.sin(time * 2 + i)})`;
          ctx.beginPath();
          ctx.ellipse(x, y, 18, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Seaweed swaying behind the corals.
        ctx.lineCap = 'round';
        for (const k of kelp) {
          ctx.strokeStyle = '#2f8f5b';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(k.x, k.y);
          const sway = Math.sin(time * 0.9 + k.ph) * 14;
          ctx.bezierCurveTo(k.x + sway * 0.3, k.y - k.len * 0.35, k.x - sway * 0.5, k.y - k.len * 0.7, k.x + sway, k.y - k.len);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(120,200,120,0.5)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        for (const j of jellies) drawJelly(ctx, j, time);
        const items = reef.items();
        items.sort((a, b) => a.y - b.y);
        for (const it of items) reef.drawTree(ctx, it, 'reef', env.dpr);
        for (const f of fish) drawFish(ctx, f, time);
        if (turtle) drawTurtle(ctx, turtle, time);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1;
        for (const b of bubbles) {
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      },
    };
  });
})(window.WW);
