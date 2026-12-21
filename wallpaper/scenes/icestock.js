'use strict';
/*
 * Ice stock sport and ice fishing on a frozen lake, seen from above. On swept lanes two teams
 * slide their ice stocks towards the small wooden target, knock each other's stocks away and turn
 * round after every end. Further out anglers sit at holes in the ice and now and then pull out a
 * fish, and a hut on the shore smokes. Forests grow where the desktop icons are. At night lamps
 * light the lanes and the hut's window glows.
 */
(function (WW) {
  const TEAMS = [{ jacket: '#c1121f', stock: '#e63946' }, { jacket: '#1d4e89', stock: '#3a86ff' }];
  const STOCK_R = 5.5;
  const FRICTION = 40; // px/s² of slowing down on the ice

  WW.scene('icestock', (env) => {
    let W = 0, H = 0;
    let bg = null;
    let ice = null;
    let lake = null;
    let lanes = [];
    let anglers = [];
    let hut = null;
    let smoke = [];
    let blockers = [];
    const forest = WW.Forest({ palette: 'day', types: { spruce: 4, fir: 4, pine: 1, snowy: 2, birch: 2 } });
    const rand = Math.random;

    // ------------------------------------------------------------ lake

    const shore = (a) => 1 + 0.05 * Math.sin(a * 3 + 0.4) + 0.035 * Math.sin(a * 5 + 1.3) + 0.02 * Math.sin(a * 9);
    const inLake = (x, y, k = 1) => {
      const dx = (x - lake.cx) / lake.rx, dy = (y - lake.cy) / lake.ry;
      return Math.hypot(dx, dy) < shore(Math.atan2(dy, dx)) * k;
    };

    function lakePath(c, k = 1) {
      c.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2, f = shore(a) * k;
        const x = lake.cx + Math.cos(a) * lake.rx * f, y = lake.cy + Math.sin(a) * lake.ry * f;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath();
    }

    // ------------------------------------------------------------ layout

    const findLake = () => WW.largestEllipse(W, H, blockers, { aspect: 1.8, max: Math.min(W / 3.6, H / 2.4) });

    function layout() {
      blockers = forest.blockers(12);
      lake = findLake();
      const n = lake.ry > 110 ? 2 : 1;
      const len = Math.min(lake.rx * 1.15, 440);
      lanes = [];
      for (let i = 0; i < n; i++) {
        const y = lake.cy + (n === 2 ? (i ? 30 : -30) : 0);
        const x0 = lake.cx - lake.rx * 0.78, x1 = x0 + len;
        lanes.push(makeLane(x0, x1, y));
      }
      // Lamps stand on the outer side of each lane.
      if (n === 2) lanes[1].side = 1;
      // Anglers on the free part of the lake to the right of the lanes.
      anglers = [];
      const r = WW.rng(17);
      const ax0 = lanes[0].x1 + 40;
      for (let i = 0; i < 6 && anglers.length < 3; i++) {
        const x = ax0 + r() * Math.max(10, lake.cx + lake.rx * 0.75 - ax0), y = lake.cy + (r() - 0.5) * lake.ry * 1.2;
        if (!inLake(x, y, 0.8) || anglers.some((a) => Math.hypot(a.x - x, a.y - y) < 60)) continue;
        anglers.push({ x, y, p: WW.person(r), tent: r() < 0.5, next: 15 + r() * 25, catch: 0, bob: r() * 6 });
      }
      // Hut on the shore, where it is free.
      const s = WW.freeSpot(W, H, blockers, { clear: 40, edge: 60, r: WW.rng(4), ok: (x, y) => !inLake(x, y, 1.15) && inLake(x, y, 1.6) });
      hut = s.d > 20 ? { x: s.x, y: s.y } : null;
      paintBackground();
      paintIce();
    }

    function makeLane(x0, x1, y) {
      const lane = { x0, x1, y, side: -1, stocks: [], dir: 1, turn: 0, thrown: 0, wait: 2 + rand() * 2, swing: 0, players: [] };
      for (let t = 0; t < 2; t++) for (let k = 0; k < 2; k++) lane.players.push({ team: t, p: { ...WW.person(), jacket: TEAMS[t].jacket } });
      placeTarget(lane);
      return lane;
    }

    const startX = (l) => (l.dir > 0 ? l.x0 + 18 : l.x1 - 18);
    const endX = (l) => (l.dir > 0 ? l.x1 : l.x0);

    function placeTarget(l) {
      l.target = { x: endX(l) - l.dir * (40 + rand() * 20), y: l.y + (rand() - 0.5) * 10, vx: 0, vy: 0, r: 3, isTarget: true };
    }

    // ------------------------------------------------------------ painting

    function paintBackground() {
      bg = WW.layer(W, H, env.dpr);
      const c = bg.ctx;
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#f6f9fd');
      g.addColorStop(1, '#e8eff8');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      WW.speckle(c, W, H, 33, { dark: [120, 150, 200, 0.06], light: [255, 255, 255, 0.6] });
    }

    function paintIce() {
      ice = WW.layer(W, H, env.dpr);
      const c = ice.ctx;
      c.save();
      lakePath(c, 1.06);
      c.fillStyle = 'rgba(150,175,210,0.25)';
      c.filter = 'blur(6px)';
      c.fill();
      c.restore();
      lakePath(c);
      c.save();
      c.clip();
      const g = c.createRadialGradient(lake.cx - lake.rx * 0.3, lake.cy - lake.ry * 0.4, 10, lake.cx, lake.cy, lake.rx * 1.1);
      g.addColorStop(0, '#e2f1f9');
      g.addColorStop(0.6, '#c0dff0');
      g.addColorStop(1, '#9ccbe4');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      // Thin snow drifted over most of the ice.
      WW.speckle(c, W, H, 44, { dark: [90, 140, 180, 0.05], light: [255, 255, 255, 0.5], count: 1.5 });
      // Swept lanes: clear dark ice with snow banks along the sides and lines at both ends.
      for (const l of lanes) {
        c.fillStyle = 'rgba(255,255,255,0.75)';
        c.fillRect(l.x0 - 6, l.y - 22, l.x1 - l.x0 + 12, 44);
        const lg = c.createLinearGradient(0, l.y - 16, 0, l.y + 16);
        lg.addColorStop(0, '#8fc3e0');
        lg.addColorStop(0.5, '#a7d2ea');
        lg.addColorStop(1, '#8fc3e0');
        c.fillStyle = lg;
        c.fillRect(l.x0, l.y - 16, l.x1 - l.x0, 32);
        c.strokeStyle = 'rgba(255,255,255,0.6)';
        c.lineWidth = 0.8;
        for (let i = 0; i < 12; i++) {
          const x = l.x0 + ((i * 97) % (l.x1 - l.x0));
          c.beginPath();
          c.moveTo(x, l.y - 14 + ((i * 7) % 20));
          c.lineTo(x + 30, l.y - 12 + ((i * 11) % 22));
          c.stroke();
        }
        c.strokeStyle = 'rgba(193,18,31,0.7)';
        c.lineWidth = 1.5;
        for (const x of [l.x0 + 30, l.x1 - 30]) {
          c.beginPath();
          c.moveTo(x, l.y - 16);
          c.lineTo(x, l.y + 16);
          c.stroke();
        }
      }
      // Fishing holes with a rim of slush.
      for (const a of anglers) {
        c.fillStyle = 'rgba(255,255,255,0.8)';
        c.beginPath();
        c.ellipse(a.x + 16, a.y, 9, 6, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#1c4a6b';
        c.beginPath();
        c.ellipse(a.x + 16, a.y, 5.5, 3.6, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
      c.lineWidth = 2;
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      lakePath(c);
      c.stroke();
    }

    // ------------------------------------------------------------ ice stock play

    function updateLane(l, dt) {
      // Stocks slide, slow down and knock into each other (equal masses: swap the push along the hit).
      const all = l.stocks.concat([l.target]);
      for (const s of all) {
        const v = Math.hypot(s.vx, s.vy);
        if (v > 0) {
          const nv = Math.max(0, v - FRICTION * dt);
          s.vx *= nv / v;
          s.vy *= nv / v;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.spin = (s.spin || 0) + v * dt * 0.05;
          // Snow banks stop stocks that leave the lane sideways.
          if (Math.abs(s.y - l.y) > 14) {
            s.y = l.y + Math.sign(s.y - l.y) * 14;
            s.vy = -s.vy * 0.3;
          }
          // The snow at the ends of the lane stops them.
          if (s.x < l.x0 + 4 || s.x > l.x1 - 4) {
            s.x = WW.clamp(s.x, l.x0 + 4, l.x1 - 4);
            s.vx = 0;
            s.vy = 0;
          }
        }
      }
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i], b = all[j];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = (a.r || STOCK_R) + (b.r || STOCK_R);
          if (d >= min || d === 0) continue;
          const nx = dx / d, ny = dy / d;
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (rel > 0) {
            // The light wooden target flies further than a stock.
            const kb = b.isTarget ? 1.4 : 1, ka = a.isTarget ? 1.4 : 1;
            a.vx -= rel * nx / ka;
            a.vy -= rel * ny / ka;
            b.vx += rel * nx * kb;
            b.vy += rel * ny * kb;
          }
          const push = (min - d) / 2;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
      const moving = all.some((s) => Math.hypot(s.vx, s.vy) > 1);
      if (l.turn > 0) {
        // Turning round: the players walk to the other end, the stocks are gathered there.
        l.turn -= dt;
        for (const s of l.stocks) s.fade = Math.max(0, (s.fade ?? 1) - dt / 1.5);
        if (l.turn <= 0) {
          l.stocks = [];
          l.dir = -l.dir;
          l.thrown = 0;
          placeTarget(l);
          l.wait = 2;
        }
        return;
      }
      if (moving) return;
      l.wait -= dt;
      if (l.wait > 0) return;
      if (l.thrown >= 8) {
        l.turn = 6;
        return;
      }
      if (l.swing <= 0) {
        l.swing = 0.8;
        return;
      }
      l.swing -= dt;
      if (l.swing > 0) return;
      // Throw: aim for the target, a little short or long, a little to the side.
      const team = l.thrown % 2;
      const x = startX(l), y = l.y + (rand() - 0.5) * 8;
      const dist = Math.abs(l.target.x - x) + (rand() - 0.45) * 50;
      const v = Math.sqrt(2 * FRICTION * dist);
      const side = (l.target.y - y) / dist + (rand() - 0.5) * 0.04;
      l.stocks.push({ x, y, vx: l.dir * v, vy: side * v, team, spin: rand() * 6 });
      l.thrown++;
      l.wait = 1;
    }

    function drawStock(ctx, s) {
      ctx.globalAlpha = s.fade ?? 1;
      ctx.fillStyle = 'rgba(40,70,110,0.25)';
      ctx.beginPath();
      ctx.arc(s.x + 1.5, s.y + 1.5, STOCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2b2d42';
      ctx.beginPath();
      ctx.arc(s.x, s.y, STOCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = TEAMS[s.team].stock;
      ctx.beginPath();
      ctx.arc(s.x, s.y, STOCK_R - 1.4, 0, Math.PI * 2);
      ctx.fill();
      // Handle across the top.
      ctx.strokeStyle = '#5b3a24';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x - Math.cos(s.spin) * 3.5, s.y - Math.sin(s.spin) * 3.5 - 1);
      ctx.lineTo(s.x + Math.cos(s.spin) * 3.5, s.y + Math.sin(s.spin) * 3.5 - 1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function drawTarget(ctx, t) {
      ctx.fillStyle = 'rgba(40,70,110,0.25)';
      ctx.fillRect(t.x - 2, t.y - 1, 6, 4);
      ctx.fillStyle = '#c68b59';
      ctx.fillRect(t.x - 3, t.y - 3, 6, 5);
      ctx.fillStyle = '#e0b383';
      ctx.fillRect(t.x - 3, t.y - 3, 6, 2);
    }

    /** Players stand beside the start, the next thrower steps onto the lane and swings. */
    function playerItems(c, l, time) {
      const out = [];
      // Players are listed team by team; within a team the two take turns.
      const iThrower = (l.thrown % 2) * 2 + (Math.floor(l.thrown / 2) % 2);
      l.players.forEach((pl, i) => {
        let x, y, moving = false;
        if (l.turn > 0) {
          const u = 1 - l.turn / 6;
          x = WW.lerp(startX(l) - l.dir * 14, endX(l) + l.dir * 4, u) + (i % 2) * 8;
          y = l.y + 22 + i * 4;
          moving = true;
        } else if (i === iThrower && l.thrown < 8) {
          const back = l.swing > 0 ? Math.sin((1 - l.swing / 0.8) * Math.PI) * 6 : 0;
          x = startX(l) - l.dir * (14 + back);
          y = l.y + 4;
        } else {
          x = startX(l) - l.dir * (24 + (i % 2) * 10);
          y = l.y + 22 + Math.floor(i / 2) * 8;
        }
        out.push({ y, draw: () => WW.scaled(c, x, y, 1.3, () => WW.drawWalker(c, x, y, pl.p, time, { moving, phase: i * 2, dir: l.dir })) });
      });
      return out;
    }

    // ------------------------------------------------------------ anglers

    function updateAnglers(dt) {
      for (const a of anglers) {
        a.next -= dt;
        if (a.catch > 0) a.catch -= dt;
        else if (a.next <= 0) {
          a.catch = 1.2;
          a.next = 20 + rand() * 40;
          a.fish = WW.pick(rand, ['#9aa9b8', '#c9a227', '#8aa36b']);
        }
      }
    }

    function drawAngler(c, a, time) {
      const { x, y } = a;
      if (a.tent) {
        // Windbreak tent behind the angler.
        c.fillStyle = 'rgba(40,70,110,0.25)';
        c.beginPath();
        c.ellipse(x + 2, y - 4, 20, 8, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#e76f51';
        c.beginPath();
        c.moveTo(x - 16, y - 2);
        c.quadraticCurveTo(x, y - 30, x + 16, y - 2);
        c.lineTo(x + 12, y - 6);
        c.quadraticCurveTo(x, y - 24, x - 12, y - 6);
        c.fill();
      }
      // Bucket and stool.
      c.fillStyle = '#577590';
      c.fillRect(x - 13, y - 5, 6, 6);
      c.fillStyle = '#8b5a3c';
      c.fillRect(x - 4, y - 2, 8, 3);
      WW.drawWalker(c, x, y, a.p, time, { moving: false });
      // Rod and line to the hole; the rod bends while a fish comes out.
      const pull = a.catch > 0 ? Math.sin((1 - a.catch / 1.2) * Math.PI) : 0;
      const bob = Math.sin(time * 2 + a.bob) * 0.8;
      c.strokeStyle = '#3d2b1f';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x + 2, y - 6);
      c.quadraticCurveTo(x + 9, y - 12 - pull * 6, x + 14, y - 10 - pull * 10);
      c.stroke();
      c.strokeStyle = 'rgba(30,30,30,0.6)';
      c.lineWidth = 0.6;
      c.beginPath();
      c.moveTo(x + 14, y - 10 - pull * 10);
      c.lineTo(x + 16, y + bob * (1 - pull));
      c.stroke();
      if (a.catch > 0) {
        // The fish jumps from the hole into the bucket.
        const u = 1 - a.catch / 1.2;
        const fx = WW.lerp(x + 16, x - 10, u), fy = WW.lerp(y, y - 4, u) - Math.sin(u * Math.PI) * 26;
        c.fillStyle = a.fish;
        c.beginPath();
        c.ellipse(fx, fy, 4, 1.8, Math.sin(time * 20) * 0.6, 0, Math.PI * 2);
        c.fill();
      }
    }

    // ------------------------------------------------------------ hut

    function drawHut(c) {
      const { x, y } = hut;
      c.fillStyle = 'rgba(70,95,140,0.25)';
      c.fillRect(x - 20, y - 18, 48, 36);
      c.fillStyle = '#8b5a3c';
      c.fillRect(x - 24, y + 4, 44, 10);
      c.fillStyle = '#5d6b80';
      c.fillRect(x - 16, y + 6, 7, 5);
      c.fillStyle = '#3b2418';
      c.fillRect(x + 4, y + 6, 8, 8);
      c.fillStyle = '#f4f7fb';
      c.fillRect(x - 26, y - 22, 48, 14);
      c.fillStyle = '#d6e0ec';
      c.fillRect(x - 26, y - 8, 48, 13);
      c.fillStyle = '#5a3a32';
      c.fillRect(x + 8, y - 26, 6, 8);
    }

    // ------------------------------------------------------------ scene

    return {
      ground: () => bg,

      resize(w, h) {
        W = w; H = h;
        layout();
      },

      icons(list) {
        forest.setIcons(list);
        blockers = forest.blockers(12);
        // Keep the game going unless the lake has to move.
        if (!WW.sameEllipse(findLake(), lake)) layout();
      },

      lights(time, level) {
        const c = env.ctx;
        for (const l of lanes) {
          const ly = l.y + l.side * 24;
          for (const x of [l.x0 - 10, (l.x0 + l.x1) / 2, l.x1 + 10]) {
            WW.glow(c, x, ly - 2, 80, [255, 220, 160], 0.3 * level);
            WW.glow(c, x, ly - 18, 7, [255, 240, 200], 0.9 * level);
          }
        }
        if (hut) {
          WW.glow(c, hut.x - 12, hut.y + 12, 40, [255, 190, 110], 0.5 * level);
          WW.glow(c, hut.x - 12, hut.y + 8, 6, [255, 220, 140], 0.9 * level);
        }
        for (const a of anglers) WW.glow(c, a.x - 10, a.y - 6, 24, [255, 200, 120], 0.5 * level);
      },

      frame(dt, time) {
        const c = env.ctx;
        forest.update(dt);
        for (const l of lanes) updateLane(l, dt);
        updateAnglers(dt);
        if (hut && rand() < dt * 2) smoke.push({ x: hut.x + 14, y: hut.y - 32, age: 0, r: 2 + rand() * 2, vx: 4 + rand() * 5 });
        for (const p of smoke) {
          p.age += dt;
          p.x += p.vx * dt;
          p.y -= 9 * dt;
          p.r += 3 * dt;
        }
        smoke = smoke.filter((p) => p.age < 4);

        c.drawImage(bg.canvas, 0, 0, W, H);
        c.drawImage(ice.canvas, 0, 0, W, H);
        for (const l of lanes) {
          drawTarget(c, l.target);
          for (const s of l.stocks) drawStock(c, s);
        }
        const trees = forest.items();
        for (const it of trees) forest.drawShadow(c, it, 'day', env.dpr);
        const items = trees.map((it) => ({ y: it.y, draw: () => forest.drawTree(c, it, 'day', env.dpr) }));
        for (const l of lanes) {
          items.push(...playerItems(c, l, time));
          const ly = l.y + l.side * 24;
          for (const x of [l.x0 - 10, (l.x0 + l.x1) / 2, l.x1 + 10]) {
            items.push({
              y: ly,
              draw: () => {
                c.fillStyle = 'rgba(70,95,140,0.3)';
                c.fillRect(x, ly - 1, 16, 2);
                c.fillStyle = '#2a2f3d';
                c.fillRect(x - 1, ly - 18, 2, 18);
                c.fillStyle = '#fff1c9';
                c.fillRect(x - 3, ly - 21, 6, 3);
              },
            });
          }
        }
        for (const a of anglers) items.push({ y: a.y, draw: () => WW.scaled(c, a.x, a.y, 1.3, () => drawAngler(c, a, time)) });
        if (hut) items.push({ y: hut.y + 14, draw: () => WW.scaled(c, hut.x, hut.y, 1.3, () => drawHut(c)) });
        items.sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        for (const p of smoke) {
          c.fillStyle = `rgba(150,160,180,${0.3 * (1 - p.age / 4)})`;
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fill();
        }
      },
    };
  });
})(window.WW);
