'use strict';
/*
 * Quiet winter forest in fresh snow, seen from above. Deer, foxes and hares roam the open snow
 * and leave their tracks, which slowly drift over. Birds flutter around a feeder, snow drops from
 * the branches now and then and light snow keeps falling. Forests grow where the desktop icons
 * are, with single trees scattered over the free snow. At night an owl glides over and the
 * animals' eyes catch the light.
 */
(function (WW) {
  WW.scene('wildlife', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let tracks = null;
    let blockers = [];
    let loose = [];
    let animals = null;
    let feeder = null;
    let birds = [];
    let falls = [];
    let owl = null;
    let nextOwl = 8;
    let snow = null;
    const forest = WW.Forest({ palette: 'day', density: 1.3, types: { spruce: 5, fir: 4, pine: 2, snowy: 3, birch: 2 } });
    const rand = Math.random;

    const free = (x, y) => !blockers.some((b) => WW.inside(b, x, y)) && !loose.some((t) => Math.hypot(t.tree.x - x, t.tree.y - 8 - y) < 26)
      && !(feeder && Math.hypot(feeder.x - x, feeder.y - y) < 40);

    // ------------------------------------------------------------ layout

    /** Single trees scattered over the free snow, the same for the same screen size. */
    function scatterTrees() {
      const r = WW.rng(WW.hash(`${Math.round(W)}x${Math.round(H)}`));
      loose = [];
      const n = Math.round((W * H) / 90000);
      for (let i = 0; i < n * 4 && loose.length < n; i++) {
        const x = 30 + r() * (W - 60), y = 50 + r() * (H - 70);
        if (blockers.some((b) => WW.inside(WW.inflate(b, 20), x, y))) continue;
        if (loose.some((t) => Math.hypot(t.tree.x - x, t.tree.y - y) < 160)) continue;
        loose.push({ y, scale: 1, tree: { x, y, size: 34 + r() * 30, type: WW.pick(r, ['spruce', 'fir', 'snowy', 'birch', 'pine']), variant: Math.floor(r() * 6) } });
      }
    }

    function placeFeeder() {
      const s = WW.freeSpot(W, H, blockers, { clear: 70, edge: 120, r: WW.rng(21) });
      feeder = { x: s.x, y: s.y };
      birds = [];
      const colors = [['#d1495b', '#5a4a42'], ['#f4d35e', '#3d5a80'], ['#8d6e63', '#bcaaa4'], ['#d1495b', '#5a4a42'], ['#f4d35e', '#3d5a80']];
      for (let i = 0; i < 5; i++) {
        const [breast, back] = colors[i];
        birds.push({ breast, back, x: feeder.x, y: feeder.y, tx: feeder.x, ty: feeder.y, wait: rand() * 3, fly: false, ph: rand() * 6 });
      }
    }

    function makeAnimals() {
      const kinds = ['deer', 'deer', 'deer', 'fox', 'hare', 'hare', 'hare'];
      const n = Math.round(WW.clamp((W * H) / 200000, 4, 9));
      animals = WW.Wanderers(n, (i) => ({ kind: kinds[i % kinds.length], step: 0, lastX: null, lastY: null, pounce: 0, hop: 0 }), {
        area: free, speed: [10, 22], pause: [2, 8], W, H,
      });
      for (const a of animals.list) {
        if (a.kind === 'hare') a.v *= 1.5;
        if (a.kind === 'fox') a.v *= 1.3;
      }
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, W * 0.5, H);
      g.addColorStop(0, '#f7fafd');
      g.addColorStop(1, '#e7eef7');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 41, { dark: [110, 135, 180, 0.07], light: [255, 255, 255, 0.7], count: 1.3 });
      // Snowdrifts: long soft ridges with a shaded side.
      const r = WW.rng(8);
      for (let i = 0; i < Math.round(W / 140); i++) {
        const x = r() * W, y = r() * H, l = 60 + r() * 120;
        c.strokeStyle = 'rgba(150,170,210,0.1)';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(x - l, y + 2);
        c.quadraticCurveTo(x, y - 10, x + l, y + 2);
        c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.45)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x - l, y);
        c.quadraticCurveTo(x, y - 12, x + l, y);
        c.stroke();
      }
    }

    // ------------------------------------------------------------ tracks

    /** Prints in the snow, as each animal leaves them. */
    function stamp(a) {
      const tc = tracks.ctx;
      const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d, nx = -uy, ny = ux;
      tc.fillStyle = 'rgba(120,140,185,0.45)';
      const dot = (x, y, rx, ry) => {
        tc.beginPath();
        tc.ellipse(x, y, rx, ry, Math.atan2(uy, ux), 0, Math.PI * 2);
        tc.fill();
      };
      a.step++;
      if (a.kind === 'deer') {
        // Pairs of split hooves, left and right in turn.
        const side = a.step % 2 ? 1 : -1;
        const x = a.x + nx * side * 3.5, y = a.y + ny * side * 3.5;
        dot(x + nx, y + ny, 1.4, 0.7);
        dot(x - nx, y - ny, 1.4, 0.7);
      } else if (a.kind === 'fox') {
        // A neat single line of small round prints.
        dot(a.x + nx * (a.step % 2 ? 0.8 : -0.8), a.y, 1.3, 1.1);
      } else {
        // Hare: two long hind feet ahead of two small front feet, the typical Y.
        dot(a.x + ux * 5 + nx * 2.5, a.y + uy * 5 + ny * 2.5, 2.6, 1.1);
        dot(a.x + ux * 5 - nx * 2.5, a.y + uy * 5 - ny * 2.5, 2.6, 1.1);
        dot(a.x - ux * 2, a.y - uy * 2, 1.1, 1.1);
        dot(a.x - ux * 5, a.y - uy * 5, 1.1, 1.1);
      }
    }

    // ------------------------------------------------------------ animals

    const ANIMAL_SCALE = 1.3;

    /** Remembers where the eye is on screen; the animal is drawn scaled around its feet. */
    function setEye(a, x, y) {
      a.eye = { x: a.x + (x - a.x) * ANIMAL_SCALE, y: a.y + (y - a.y) * ANIMAL_SCALE };
    }

    function drawDeer(ctx, a, time) {
      const d = a.dir, walk = a.moving ? Math.sin(a.t * 8) * 1.6 : 0;
      ctx.fillStyle = 'rgba(70,95,140,0.22)';
      ctx.beginPath();
      ctx.ellipse(a.x + 4, a.y + 2, 11, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b4a34';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const lx of [-6, -3, 4, 7]) {
        const sw = (lx > 0 ? 1 : -1) * walk;
        ctx.moveTo(a.x + lx * d, a.y - 8);
        ctx.lineTo(a.x + lx * d + sw, a.y);
      }
      ctx.stroke();
      ctx.fillStyle = '#9c6b47';
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 10, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f1e4d4';
      ctx.beginPath();
      ctx.ellipse(a.x - 9.5 * d, a.y - 11, 2.4, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Neck and head, lowered while grazing.
      const graze = a.moving ? 0 : 0.5 + 0.5 * Math.sin(a.t * 0.7);
      const hx = a.x + 12 * d, hy = a.y - 17 + graze * 9;
      ctx.strokeStyle = '#9c6b47';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(a.x + 7 * d, a.y - 11);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = '#8a5d3d';
      ctx.beginPath();
      ctx.ellipse(hx + 2 * d, hy, 3.6, 2.4, 0.3 * d, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5b3f2c';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, hy - 2);
      ctx.lineTo(hx - 2 * d, hy - 8);
      ctx.lineTo(hx - 4 * d, hy - 10);
      ctx.moveTo(hx - 2 * d, hy - 8);
      ctx.lineTo(hx + 1 * d, hy - 11);
      ctx.moveTo(hx + 1, hy - 2);
      ctx.lineTo(hx + 3 * d, hy - 8);
      ctx.stroke();
      setEye(a, hx + 3 * d, hy - 0.5);
    }

    function drawFox(ctx, a, time) {
      const d = a.dir, walk = a.moving ? Math.sin(a.t * 12) * 1.4 : 0;
      // Now and then a fox jumps head first into the snow after a mouse.
      const jump = a.pounce > 0 ? Math.sin((1 - a.pounce / 1.2) * Math.PI) * 10 : 0;
      ctx.fillStyle = 'rgba(70,95,140,0.22)';
      ctx.beginPath();
      ctx.ellipse(a.x + 3, a.y + 1.5, 9, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(0, -jump);
      ctx.strokeStyle = '#3b2a22';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (const lx of [-4, 4]) {
        ctx.moveTo(a.x + lx * d, a.y - 5);
        ctx.lineTo(a.x + lx * d + walk * (lx > 0 ? 1 : -1), a.y);
      }
      ctx.stroke();
      // Bushy tail with a white tip.
      ctx.fillStyle = '#d9682b';
      ctx.beginPath();
      ctx.ellipse(a.x - 10 * d, a.y - 6 + Math.sin(time * 3) * 0.6, 6, 2.3, -0.3 * d, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(a.x - 15 * d, a.y - 5, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e07a35';
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 7, 7, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      const hx = a.x + 8 * d, hy = a.y - 9;
      ctx.beginPath();
      ctx.moveTo(hx - 2 * d, hy - 3);
      ctx.lineTo(hx + 5 * d, hy + 0.5);
      ctx.lineTo(hx - 2 * d, hy + 3);
      ctx.fill();
      ctx.fillStyle = '#3b2a22';
      ctx.beginPath();
      ctx.moveTo(hx - 1.5 * d, hy - 2.5);
      ctx.lineTo(hx - 0.5 * d, hy - 6);
      ctx.lineTo(hx + 1 * d, hy - 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(hx, hy + 0.5, 3 * d, 1.4);
      ctx.restore();
      setEye(a, hx + 1.5 * d, hy - 0.8 - jump);
    }

    function drawHare(ctx, a, time) {
      const d = a.dir;
      const hop = a.moving ? Math.abs(Math.sin(a.t * 9)) * 5 : 0;
      ctx.fillStyle = 'rgba(70,95,140,0.22)';
      ctx.beginPath();
      ctx.ellipse(a.x + 2, a.y + 1, 5.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      const y = a.y - hop;
      ctx.fillStyle = '#b8a48c';
      ctx.beginPath();
      ctx.ellipse(a.x, y - 4, 5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(a.x + 4 * d, y - 7, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7f2ea';
      ctx.beginPath();
      ctx.arc(a.x - 5 * d, y - 4.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
      // Long ears, laid back while hopping.
      ctx.strokeStyle = '#a28e77';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      const lean = a.moving ? -0.9 : -0.2 + Math.sin(a.t * 1.5) * 0.15;
      for (const off of [-0.5, 0.8]) {
        ctx.beginPath();
        ctx.moveTo(a.x + 4 * d, y - 9);
        ctx.lineTo(a.x + 4 * d + Math.sin(lean) * 6 * d + off, y - 9 - Math.cos(lean) * 6);
        ctx.stroke();
      }
      setEye(a, a.x + 5.2 * d, y - 7.5);
    }

    function updateAnimals(dt) {
      animals.update(dt);
      for (const a of animals.list) {
        if (a.kind === 'fox') {
          if (a.pounce > 0) a.pounce -= dt;
          else if (!a.moving && rand() < dt * 0.08) {
            a.pounce = 1.2;
            // Snow flies where it lands.
            for (let i = 0; i < 10; i++) falls.push({ x: a.x + 8 * a.dir, y: a.y - 2, vx: (rand() - 0.5) * 50, vy: -20 - rand() * 30, age: 0, ground: a.y });
          }
        }
        if (!a.moving) {
          a.lastX = null;
          continue;
        }
        const gap = a.kind === 'deer' ? 9 : a.kind === 'fox' ? 7 : 22;
        if (a.lastX == null || Math.hypot(a.x - a.lastX, a.y - a.lastY) > gap) {
          stamp(a);
          a.lastX = a.x;
          a.lastY = a.y;
        }
      }
    }

    // ------------------------------------------------------------ feeder and birds

    function updateBirds(dt) {
      for (const b of birds) {
        if (b.fly) {
          const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
          if (d < 3) {
            b.fly = false;
            b.wait = 1 + rand() * 4;
          } else {
            b.x += (dx / d) * 90 * dt;
            b.y += (dy / d) * 90 * dt;
          }
          continue;
        }
        b.wait -= dt;
        if (b.wait <= 0) {
          b.fly = true;
          // Mostly back and forth between the feeder roof and the snow around it; sometimes away.
          if (rand() < 0.15) {
            const a = rand() * Math.PI * 2;
            b.tx = feeder.x + Math.cos(a) * 260;
            b.ty = feeder.y + Math.sin(a) * 200;
          } else {
            b.tx = feeder.x + (rand() - 0.5) * 70;
            b.ty = feeder.y + 6 + (rand() - 0.3) * 36;
          }
        }
      }
    }

    function drawFeeder(ctx) {
      const { x, y } = feeder;
      ctx.fillStyle = 'rgba(70,95,140,0.25)';
      ctx.fillRect(x - 2, y - 2, 34, 6);
      ctx.fillStyle = '#5b3a24';
      ctx.fillRect(x - 1.5, y - 22, 3, 22);
      // Seeds scattered under it.
      ctx.fillStyle = 'rgba(120,85,50,0.6)';
      for (let i = 0; i < 14; i++) ctx.fillRect(x - 16 + ((i * 37) % 32), y + 2 + ((i * 13) % 14), 1.4, 1.4);
      ctx.fillStyle = '#7a4a2c';
      ctx.fillRect(x - 12, y - 28, 24, 7);
      ctx.fillStyle = '#e8c48a';
      ctx.fillRect(x - 10, y - 27, 20, 4);
      ctx.fillStyle = '#9a6a46';
      ctx.beginPath();
      ctx.moveTo(x - 16, y - 28);
      ctx.lineTo(x, y - 38);
      ctx.lineTo(x + 16, y - 28);
      ctx.fill();
      ctx.fillStyle = '#fbfdff';
      ctx.beginPath();
      ctx.moveTo(x - 15, y - 29.5);
      ctx.lineTo(x, y - 39);
      ctx.lineTo(x + 14, y - 30);
      ctx.lineTo(x, y - 35);
      ctx.fill();
    }

    function drawSmallBird(ctx, b, time) {
      const flap = b.fly ? Math.sin(time * 30 + b.ph) * 3 : 0;
      const peck = !b.fly && Math.sin(time * 6 + b.ph) > 0.7 ? 1.5 : 0;
      ctx.fillStyle = 'rgba(70,95,140,0.2)';
      ctx.beginPath();
      ctx.ellipse(b.x + (b.fly ? 10 : 1), b.y + (b.fly ? 8 : 1), 2.5, 1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = b.back;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y - 3, 3, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
      if (b.fly) {
        ctx.beginPath();
        ctx.ellipse(b.x - 2, b.y - 3 - flap, 3, 1.2, -0.5, 0, Math.PI * 2);
        ctx.ellipse(b.x + 2, b.y - 3 - flap, 3, 1.2, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = b.breast;
      ctx.beginPath();
      ctx.arc(b.x + 1, b.y - 2.4 + peck, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // ------------------------------------------------------------ snow from branches, owl

    function updateFalls(dt, trees) {
      if (trees.length && rand() < dt * 0.5) {
        const it = WW.pick(rand, trees);
        const t = it.tree;
        for (let i = 0; i < 16; i++) {
          falls.push({ x: t.x + (rand() - 0.5) * t.size * 0.5, y: t.y - t.size * (0.3 + rand() * 0.5), vx: (rand() - 0.5) * 14, vy: rand() * 10, age: 0, ground: t.y + 4 + rand() * 6 });
        }
      }
      for (const p of falls) {
        p.age += dt;
        p.vy += 90 * dt;
        p.x += p.vx * dt;
        p.y = Math.min(p.ground, p.y + p.vy * dt);
      }
      falls = falls.filter((p) => p.age < 1.6);
    }

    function updateOwl(dt, level) {
      nextOwl -= dt;
      if (!owl && nextOwl <= 0 && level > 0.5) {
        const dir = rand() < 0.5 ? 1 : -1;
        owl = { x: dir > 0 ? -40 : W + 40, y: H * (0.2 + rand() * 0.6), dir, vy: (rand() - 0.5) * 20 };
      }
      if (owl) {
        owl.x += owl.dir * 60 * dt;
        owl.y += owl.vy * dt;
        if (owl.x < -60 || owl.x > W + 60) {
          owl = null;
          nextOwl = 20 + rand() * 30;
        }
      }
    }

    function drawOwl(ctx, time) {
      const { x, y, dir } = owl;
      const flap = Math.sin(time * 4) * 0.35;
      ctx.fillStyle = 'rgba(20,30,60,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + 40, y + 30, 14, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir, 1);
      ctx.fillStyle = '#8d7356';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(-1, s * 8, 6, 12 * (0.8 + flap * s * 0.2), s * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#a88b67';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(8, 0, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ------------------------------------------------------------ scene

    function layout() {
      blockers = forest.blockers(10);
      scatterTrees();
      placeFeeder();
      makeAnimals();
    }

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        paintBackground();
        tracks = WW.Tracks(W, H, env.dpr, 150);
        snow = WW.Snowfall(Math.round((W * H) / 9000), W, H);
        layout();
      },

      icons(list) {
        forest.setIcons(list);
        // The animals stay where they are and walk out of new forests on their own.
        blockers = forest.blockers(10);
        scatterTrees();
        if (blockers.some((b) => WW.inside(WW.inflate(b, 30), feeder.x, feeder.y))) placeFeeder();
      },

      lights(time, level) {
        const ctx = env.ctx;
        // Eyes shine faintly in the dark.
        for (const a of animals.list) {
          if (!a.eye || level < 0.5) continue;
          const blink = Math.sin(a.t * 0.9) > -0.95 ? 1 : 0;
          WW.glow(ctx, a.eye.x, a.eye.y, 4, [200, 255, 170], 0.8 * level * blink);
        }
        if (owl) {
          WW.glow(ctx, owl.x + 10 * owl.dir, owl.y - 1.5, 3.5, [255, 210, 90], 0.9 * level);
          WW.glow(ctx, owl.x + 10 * owl.dir, owl.y + 1.5, 3.5, [255, 210, 90], 0.9 * level);
        }
        // Moonlight sparkles on the snow.
        for (let i = 0; i < 30; i++) {
          const x = (i * 211.7) % W, y = (i * 137.3) % H;
          const on = Math.max(0, Math.sin(time * 1.3 + i * 2.1));
          WW.glow(ctx, x, y, 2.5, [220, 235, 255], 0.5 * on * level);
        }
      },

      frame(dt, time) {
        const ctx = env.ctx;
        forest.update(dt);
        tracks.update(dt);
        updateAnimals(dt);
        updateBirds(dt);
        const trees = forest.items();
        updateFalls(dt, trees.concat(loose));
        updateOwl(dt, env.light ? env.light.level : 0);
        snow.update(dt, time);

        ctx.drawImage(bg.canvas, 0, 0, W, H);
        tracks.draw(ctx);

        const all = trees.concat(loose);
        for (const it of all) forest.drawShadow(ctx, it, 'day', env.dpr);
        const items = all.map((it) => ({ y: it.y, draw: () => forest.drawTree(ctx, it, 'day', env.dpr) }));
        for (const a of animals.list) {
          const draw = a.kind === 'deer' ? drawDeer : a.kind === 'fox' ? drawFox : drawHare;
          items.push({ y: a.y, draw: () => WW.scaled(ctx, a.x, a.y, ANIMAL_SCALE, () => draw(ctx, a, time)) });
        }
        items.push({ y: feeder.y, draw: () => WW.scaled(ctx, feeder.x, feeder.y, 1.6, () => drawFeeder(ctx)) });
        for (const b of birds) if (!b.fly) items.push({ y: b.y, draw: () => WW.scaled(ctx, b.x, b.y, 1.3, () => drawSmallBird(ctx, b, time)) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();

        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        for (const p of falls) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const b of birds) if (b.fly) WW.scaled(ctx, b.x, b.y, 1.3, () => drawSmallBird(ctx, b, time));
        if (owl) WW.scaled(ctx, owl.x, owl.y, 1.4, () => drawOwl(ctx, time));
        snow.draw(ctx);
      },
    };
  });
})(window.WW);
