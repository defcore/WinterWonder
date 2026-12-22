'use strict';
/*
 * Building blocks for scenes seen from the side: windows whose lights go on and off with people
 * moving behind them, people in the street, ground that rises under the desktop icons, and the
 * lamp light that falls on walls and snow at night.
 *
 * At night the engine darkens the finished frame; a scene's lights() pass then draws on top of it.
 * Lamp light is made from the daylight picture itself: WW.relight() tints it warm and keeps it only
 * where a mask says that light falls.
 */
(function (WW) {
  const SKIN = ['#f1c9a5', '#e8c4a2', '#c99a72', '#8d5b3c'];
  const HAIR = ['#2b1d14', '#5b3a24', '#a8743d', '#d9b36a', '#8c8c94', '#7a2f1d'];
  const CLOTHES = ['#b23a48', '#33658a', '#4f772d', '#8e5a9b', '#c97b2f', '#2f4858', '#a44a3f', '#5c6b73'];

  /** A hex colour with its channels multiplied by m = [r, g, b]; without m the colour itself. */
  WW.tone = function (hex, m) {
    if (!m) return hex;
    const v = [1, 3, 5].map((i, k) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * m[k])));
    return `rgb(${v})`;
  };

  // ------------------------------------------------------------------ light on walls and snow

  /** The picture `base` in warm lamp light, visible only where `mask` is painted. */
  WW.relight = function (base, mask, dpr, warm = [255, 186, 110]) {
    const out = WW.layer(base.w, base.h, dpr);
    const c = out.ctx;
    c.drawImage(base.canvas, 0, 0, base.w, base.h);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = `rgb(${warm})`;
    c.fillRect(0, 0, base.w, base.h);
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(mask.canvas, 0, 0, base.w, base.h);
    return out;
  };

  /**
   * Runs draw() without touching the icon names that have to stay clear (rectangles in `label`, set
   * with clearLabels). For what moves in a lights() pass, which comes after the engine has cleared
   * the names in the finished frame.
   */
  WW.besideLabels = function (c, W, H, icons, draw) {
    c.save();
    for (const r of icons) {
      if (!r.label) continue;
      const l = WW.inflate(r.label, 4);
      c.beginPath();
      c.rect(0, 0, W, H);
      c.rect(l.x, l.y, l.w, l.h);
      c.clip('evenodd');
    }
    draw();
    c.restore();
  };

  // ------------------------------------------------------------------ ground

  /**
   * Ground line over the width of the screen: base(x), raised into hills under the blockers so that
   * the trees around the icons stand on a slope. Returns the height at x and the outline.
   */
  WW.Ridge = function (W, base, blockers) {
    const step = 4;
    let tops = [];
    for (let x = -40; x <= W + 40; x += step) {
      let y = base(x);
      for (const b of blockers) {
        const d = Math.max(0, Math.abs(x - b.x - b.w / 2) - b.w * 0.3);
        y = Math.min(y, b.y + 6 + d * 1.6 + (d * d) / 90);
      }
      tops.push(y);
    }
    for (let k = 0; k < 4; k++) tops = tops.map((y, i) => (i && i < tops.length - 1 ? (tops[i - 1] + y * 2 + tops[i + 1]) / 4 : y));
    return {
      at: (x) => tops[WW.clamp(Math.round((x + 40) / step), 0, tops.length - 1)],
      /** Path of the ground from the ridge down to `bottom`. */
      path(c, bottom) {
        c.beginPath();
        c.moveTo(-40, bottom);
        tops.forEach((y, i) => c.lineTo(-40 + i * step, y));
        c.lineTo(W + 40, bottom);
        c.closePath();
      },
      line(c) {
        c.beginPath();
        tops.forEach((y, i) => (i ? c.lineTo(-40 + i * step, y) : c.moveTo(-40, y)));
      },
    };
  };

  /**
   * A mountain range from `base` up to `amp` higher: a rugged ridge, snow on the flanks that face
   * the light on the left and bare rock with streaks of snow on the others.
   */
  WW.mountains = function (c, W, bottom, { seed, base, amp, width, rock, snow }) {
    const r = WW.rng(seed);
    if (W <= 0) return;
    // Summits and saddles in turn, then the line between them broken up twice.
    let line = [];
    for (let x = -width, high = true; x < W + width; x += width * (0.35 + r() * 0.3), high = !high) {
      line.push({ x, y: base - amp * (high ? 0.6 + r() * 0.4 : 0.12 + r() * 0.25), summit: high });
    }
    for (const rough of [0.16, 0.07, 0.03]) {
      line = line.flatMap((p, i) => {
        const q = line[i + 1];
        if (!q) return [p];
        return [p, { x: (p.x + q.x) / 2 + (r() - 0.5) * (q.x - p.x) * 0.3, y: (p.y + q.y) / 2 + (r() - 0.5) * amp * rough * 2 }];
      });
    }
    c.fillStyle = snow;
    c.beginPath();
    c.moveTo(line[0].x, bottom);
    for (const p of line) c.lineTo(p.x, p.y);
    c.lineTo(line[line.length - 1].x, bottom);
    c.fill();
    line.forEach((p, i) => {
      if (!p.summit) return;
      // The flank in the shade reaches from the summit to the next saddle.
      const right = [];
      for (let j = i; j < line.length && (j < i + 9); j++) right.push(line[j]);
      const end = right[right.length - 1], deep = base + amp * 0.3;
      c.save();
      c.beginPath();
      for (const q of right) c.lineTo(q.x, q.y);
      c.lineTo(end.x, deep);
      const n = 9;
      for (let j = n; j > 0; j--) {
        const f = j / n;
        c.lineTo(p.x + (end.x - p.x) * f * 0.35 + (r() - 0.5) * width * 0.09, p.y + (deep - p.y) * f);
      }
      c.closePath();
      c.fillStyle = rock;
      c.fill();
      c.clip();
      c.strokeStyle = snow;
      for (let k = 0; k < 26; k++) {
        const x = p.x + (end.x - p.x) * r(), y = p.y + (deep - p.y) * r();
        c.lineWidth = 0.6 + r() * r() * width * 0.02;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + width * (0.01 + r() * 0.03), y + amp * (0.04 + r() * 0.08));
        c.lineTo(x + width * (0.01 + r() * 0.05), y + amp * (0.12 + r() * 0.12));
        c.stroke();
      }
      c.restore();
    });
  };

  /** Stars above the line top(x); draw(ctx, time, level) lets them twinkle. */
  WW.Stars = function (W, H, top) {
    const r = WW.rng(77);
    const list = [];
    for (let i = 0; i < (W * H) / 5200; i++) {
      const x = r() * W, y = r() * H * 0.75;
      if (y < top(x) - 6) list.push({ x, y, s: 0.6 + r() * 1.5, ph: r() * 6 });
    }
    return {
      draw(c, time, level) {
        c.fillStyle = '#ffffff';
        for (const s of list) {
          c.globalAlpha = Math.min(1, level * 1.1) * (0.6 + 0.4 * Math.sin(time * 1.6 + s.ph));
          c.fillRect(s.x, s.y, s.s, s.s);
        }
        c.globalAlpha = 1;
      },
    };
  };

  /** Smoke from chimneys: sources are [{ x, y }]. */
  WW.Smoke = function () {
    let puffs = [];
    return {
      update(dt, sources) {
        for (const s of sources) if (Math.random() < dt * 1.6) puffs.push({ x: s.x, y: s.y, age: 0, r: 2 + Math.random() * 2, vx: 4 + Math.random() * 6 });
        for (const p of puffs) {
          p.age += dt;
          p.x += p.vx * dt;
          p.y -= 11 * dt;
          p.r += 2.6 * dt;
        }
        puffs = puffs.filter((p) => p.age < 5);
      },
      draw(c) {
        for (const p of puffs) {
          c.fillStyle = `rgba(170,178,194,${0.32 * (1 - p.age / 5)})`;
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fill();
        }
      },
    };
  };

  // ------------------------------------------------------------------ windows

  function glassPath(c, w) {
    c.beginPath();
    if (w.arch) {
      const ry = Math.min(w.w / 2, w.h * 0.4);
      c.moveTo(w.x, w.y + w.h);
      c.lineTo(w.x, w.y + ry);
      c.ellipse(w.x + w.w / 2, w.y + ry, w.w / 2, ry, 0, Math.PI, 0);
      c.lineTo(w.x + w.w, w.y + w.h);
      c.closePath();
    } else {
      c.rect(w.x, w.y, w.w, w.h);
    }
  }

  function bars(c, w, color) {
    const t = Math.max(0.8, w.w * 0.055);
    c.fillStyle = color;
    for (let i = 1; i < (w.cols || 2); i++) c.fillRect(w.x + (w.w * i) / (w.cols || 2) - t / 2, w.y, t, w.h);
    for (let i = 1; i < (w.rows || 2); i++) c.fillRect(w.x, w.y + (w.h * i) / (w.rows || 2) * 0.9 - t / 2, w.w, t);
  }

  /** The unlit window as part of the facade: frame, glass that mirrors the sky, bars and sill. */
  WW.paintWindow = function (c, w, { frame = '#e9e2d3', sill = '#f4f8fd' } = {}) {
    const f = Math.max(1, w.w * 0.1);
    c.save();
    glassPath(c, { ...w, x: w.x - f, y: w.y - f, w: w.w + 2 * f, h: w.h + 2 * f });
    c.fillStyle = frame;
    c.fill();
    glassPath(c, w);
    c.clip();
    const g = c.createLinearGradient(w.x, w.y, w.x + w.w, w.y + w.h);
    g.addColorStop(0, '#8ea3b8');
    g.addColorStop(0.5, '#4f6378');
    g.addColorStop(1, '#3c4c60');
    c.fillStyle = g;
    c.fillRect(w.x, w.y, w.w, w.h);
    bars(c, w, frame);
    c.restore();
    c.fillStyle = sill;
    c.fillRect(w.x - f * 1.8, w.y + w.h + f * 0.6, w.w + f * 3.6, Math.max(1.4, w.h * 0.07));
  };

  const DECOR = ['none', 'none', 'none', 'none', 'candles', 'candles', 'tree', 'plant', 'plant', 'star', 'star', 'cat'];

  /** The lit room behind a window, without its people. */
  function paintLit(c, w, room) {
    c.save();
    glassPath(c, w);
    c.clip();
    const g = c.createLinearGradient(0, w.y, 0, w.y + w.h);
    g.addColorStop(0, room.light[0]);
    g.addColorStop(1, room.light[1]);
    c.fillStyle = g;
    c.fillRect(w.x, w.y, w.w, w.h);
    c.fillStyle = WW.radial(c, w.x + w.w * w.lampX, w.y + w.h * 0.12, w.h * 0.6, [255, 252, 226, 0.75]);
    c.fillRect(w.x, w.y, w.w, w.h);
    // Curtains.
    if (w.curtain) {
      c.fillStyle = w.curtain;
      c.globalAlpha *= 0.5;
      for (const s of [0, 1]) {
        const ex = w.x + s * w.w, q = (s ? -1 : 1) * w.w;
        c.beginPath();
        c.moveTo(ex, w.y);
        c.lineTo(ex + q * 0.36, w.y);
        c.quadraticCurveTo(ex + q * 0.26, w.y + w.h * 0.6, ex + q * 0.12, w.y + w.h);
        c.lineTo(ex, w.y + w.h);
        c.fill();
      }
      c.globalAlpha /= 0.5;
    }
    c.restore();
  }

  /** Things on the window sill, in front of the people. */
  function drawDecor(c, w, time) {
    const x = w.x + w.w / 2, b = w.y + w.h, s = w.h;
    const lights = (n, at) => {
      for (let i = 0; i < n; i++) {
        const [lx, ly] = at(i);
        c.fillStyle = ['#ffef9a', '#ff6b5e', '#8fe0ff'][w.decor === 'tree' ? i % 3 : 0];
        c.fillRect(lx - s * 0.02, ly - s * 0.03, s * 0.045, s * 0.05);
      }
    };
    c.fillStyle = '#3b2418';
    if (w.decor === 'candles') {
      // The wooden candle arch of the Christmas season.
      c.strokeStyle = '#3b2418';
      c.lineWidth = s * 0.03;
      c.beginPath();
      c.ellipse(x, b, w.w * 0.34, s * 0.24, 0, Math.PI, 0);
      c.stroke();
      lights(5, (i) => [x + Math.cos(Math.PI * (1 - i / 4)) * w.w * 0.34, b - Math.sin(Math.PI * (i / 4)) * s * 0.24 - s * 0.05]);
    } else if (w.decor === 'tree') {
      const tx = w.x + w.w * 0.76;
      c.fillStyle = '#1f4a34';
      c.beginPath();
      c.moveTo(tx, b - s * 0.55);
      c.lineTo(tx - w.w * 0.22, b);
      c.lineTo(tx + w.w * 0.22, b);
      c.fill();
      lights(6, (i) => [tx + Math.sin(i * 2.4 + 0.5) * w.w * 0.03 * (i + 1) * 0.8, b - s * (0.48 - i * 0.08)]);
    } else if (w.decor === 'plant') {
      const px = w.x + w.w * 0.24;
      c.fillRect(px - w.w * 0.07, b - s * 0.12, w.w * 0.14, s * 0.12);
      c.fillStyle = '#38593a';
      c.beginPath();
      for (const a of [-0.8, -0.3, 0.3, 0.8]) c.ellipse(px + a * w.w * 0.1, b - s * 0.2, w.w * 0.05, s * 0.11, a, 0, Math.PI * 2);
      c.fill();
    } else if (w.decor === 'star') {
      const sy = w.y + s * 0.3, R = Math.min(w.w * 0.2, s * 0.14);
      c.fillStyle = '#d8402f';
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? R * 0.45 : R;
        c.lineTo(x + Math.cos(a) * q, sy + Math.sin(a) * q);
      }
      c.fill();
      c.fillRect(x - 0.4, w.y, 0.8, s * 0.3 - R);
    } else if (w.decor === 'cat') {
      const cx = w.x + w.w * 0.28;
      c.fillStyle = '#2a211d';
      c.beginPath();
      c.ellipse(cx, b - s * 0.1, w.w * 0.11, s * 0.12, 0, 0, Math.PI * 2);
      c.arc(cx, b - s * 0.24, w.w * 0.085, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      for (const e of [-1, 1]) {
        c.moveTo(cx + e * w.w * 0.08, b - s * 0.25);
        c.lineTo(cx + e * w.w * 0.075, b - s * 0.36);
        c.lineTo(cx + e * w.w * 0.02, b - s * 0.29);
      }
      c.fill();
      c.strokeStyle = '#2a211d';
      c.lineWidth = w.w * 0.05;
      c.beginPath();
      c.moveTo(cx + w.w * 0.08, b - s * 0.03);
      c.quadraticCurveTo(cx + w.w * 0.26, b - s * 0.02, cx + w.w * (0.24 + 0.05 * Math.sin(time * 1.5 + w.x)), b - s * 0.18);
      c.stroke();
    }
  }

  /** Someone in the room, seen from the hips up against the light. */
  function drawInhabitant(c, p, w, time) {
    const h = w.h, x = p.x;
    const walk = Math.abs(p.tx - p.x) > 1;
    const bob = walk ? Math.abs(Math.sin(time * 6 + p.ph)) * h * 0.025 : p.act === 'dance' ? Math.sin(time * 7 + p.ph) * h * 0.04 : 0;
    const sway = p.act === 'dance' && !walk ? Math.sin(time * 3.5 + p.ph) * h * 0.06 : 0;
    const hy = w.y + h * (p.child ? 0.58 : 0.34) - bob, hr = h * (p.child ? 0.115 : 0.125), sh = h * (p.child ? 0.15 : 0.2);
    const shoulder = hy + hr * 1.7;
    c.fillStyle = p.clothes;
    c.beginPath();
    c.roundRect(x - sh + sway * 0.5, hy + hr * 1.05, sh * 2, w.y + h - hy, sh * 0.7);
    c.fill();
    c.strokeStyle = p.clothes;
    c.lineCap = 'round';
    c.lineWidth = h * 0.09;
    const arm = (side, ex, ey) => {
      c.beginPath();
      c.moveTo(x + side * sh * 0.8 + sway * 0.5, shoulder);
      c.quadraticCurveTo(x + side * sh * 1.7, (shoulder + ey) / 2 + h * 0.06, x + ex, ey);
      c.stroke();
    };
    if (!walk && p.act === 'wave') arm(p.dir, p.dir * (sh * 1.5 + Math.sin(time * 9 + p.ph) * h * 0.07), hy - hr * 1.1);
    else if (!walk && p.act === 'dance') for (const s of [-1, 1]) arm(s, s * sh * 1.7 + sway, hy - hr + Math.sin(time * 7 + p.ph + s) * h * 0.08);
    else if (!walk && p.act === 'drink') {
      const up = Math.max(0, Math.sin(time * 1.1 + p.ph));
      arm(p.dir, p.dir * hr * (1.6 - up * 0.5), WW.lerp(shoulder + h * 0.16, hy + hr * 0.7, up));
      c.fillStyle = '#e9e2d3';
      c.fillRect(x + p.dir * hr * (1.6 - up * 0.5) - h * 0.035, WW.lerp(shoulder + h * 0.08, hy + hr * 0.2, up), h * 0.075, h * 0.09);
    }
    c.fillStyle = p.skin;
    c.beginPath();
    c.arc(x + sway, hy, hr, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = p.hair;
    c.beginPath();
    c.arc(x + sway, hy - hr * 0.12, hr * 1.08, Math.PI * (p.dir > 0 ? 0.85 : 1), Math.PI * (p.dir > 0 ? 2 : 2.15));
    c.fill();
    if (p.long) c.fillRect(x + sway - p.dir * hr * 1.05 - (p.dir > 0 ? 0 : hr * 0.5), hy - hr * 0.2, hr * 0.5, hr * 1.7);
  }

  const DIM = [0.62, 0.5, 0.46]; // people stand against the light

  /**
   * Lit rooms with inhabitants. specs: [{ windows: [{ x, y, w, h, arch, cols, rows }], always }];
   * the windows of one room lie side by side, people walk past them. `previous` hands over the
   * lights and people of rooms that stay when the scene is laid out again.
   */
  WW.Rooms = function (specs, { W, H, dpr, share = 0.62, previous = null, frame = '#4a3626', decor = DECOR }) {
    const layer = WW.layer(W, H, dpr);
    const rand = Math.random;
    const keyOf = (s) => s.windows.map((w) => `${Math.round(w.x)},${Math.round(w.y)}`).join('|');
    const old = new Map((previous ? previous.list : []).map((r) => [r.key, r]));

    const list = specs.filter((s) => s.windows.length).map((s) => {
      const key = keyOf(s);
      const r = WW.rng(WW.hash(key));
      const curtain = r() < 0.55 ? WW.pick(r, ['#c8553d', '#f2e3c6', '#8a5a83', '#d9a441', '#6d8a6a']) : null;
      const cold = r() < 0.1;
      const room = {
        key, always: !!s.always, tv: !s.always && r() < 0.1,
        light: cold ? ['#fff6df', '#ffe0a0'] : WW.pick(r, [['#ffe9ae', '#ffb14a'], ['#ffdf96', '#f79a35'], ['#fff0c2', '#ffc163']]),
        windows: s.windows.map((w) => ({ ...w, curtain: s.always ? null : curtain, lampX: 0.3 + r() * 0.4, decor: s.always ? 'none' : WW.pick(r, decor) })),
        on: s.always || rand() < share, next: 3 + rand() * 70, people: [], visit: rand() * 14, v: 0, painted: -1,
      };
      room.v = room.on ? 1 : 0;
      room.x0 = Math.min(...s.windows.map((w) => w.x));
      room.x1 = Math.max(...s.windows.map((w) => w.x + w.w));
      room.h = s.windows[0].h;
      const was = old.get(key);
      if (was) Object.assign(room, { on: was.on, next: was.next, people: was.people, visit: was.visit, v: was.v });
      return room;
    });

    /** Someone comes in from the side of the room. */
    function enter(room) {
      const from = rand() < 0.5 ? -1 : 1, m = room.h * 0.35;
      room.people.push({
        x: from < 0 ? room.x0 - m : room.x1 + m, tx: room.x0 + (room.x1 - room.x0) * (0.25 + rand() * 0.5),
        dir: -from, ph: rand() * 6, stay: 5 + rand() * 16, stops: 1 + Math.floor(rand() * 3), child: rand() < 0.28, long: rand() < 0.5,
        act: WW.pick(rand, ['look', 'look', 'wave', 'drink', 'dance']),
        clothes: WW.tone(WW.pick(rand, CLOTHES), DIM), skin: WW.tone(WW.pick(rand, SKIN), [0.8, 0.7, 0.62]), hair: WW.tone(WW.pick(rand, HAIR), DIM),
      });
    }

    function updatePerson(p, room, dt) {
      const d = p.tx - p.x;
      if (Math.abs(d) > 1) {
        p.dir = Math.sign(d);
        p.x += p.dir * Math.min(Math.abs(d), room.h * 0.5 * dt);
        return true;
      }
      if (p.leaving) return false;
      p.stay -= dt;
      if (p.stay <= 0) {
        if (--p.stops > 0) {
          p.tx = room.x0 + (room.x1 - room.x0) * rand();
          p.stay = 4 + rand() * 12;
          p.act = WW.pick(rand, ['look', 'wave', 'drink', 'dance']);
        } else {
          p.leaving = true;
          p.tx = rand() < 0.5 ? room.x0 - room.h * 0.35 : room.x1 + room.h * 0.35;
        }
      }
      return true;
    }

    /** What is in front of the people: things on the sill and the window bars. */
    function paintFront(c, w, time) {
      if (w.decor !== 'none') drawDecor(c, w, time);
      bars(c, w, frame);
    }

    function repaint(room) {
      const c = layer.ctx;
      for (const w of room.windows) {
        c.clearRect(w.x - 1, w.y - 1, w.w + 2, w.h + 2);
        if (room.v <= 0) continue;
        c.globalAlpha = room.v;
        paintLit(c, w, room);
        // A cat moves its tail, so draw() paints it in every frame.
        if (w.decor !== 'cat') paintFront(c, w, 0);
        c.globalAlpha = 1;
      }
      room.painted = room.v;
    }

    return {
      list,

      /** Switches a room on (or off) now, for a story the scene tells. */
      set(room, on) {
        room.on = on;
        room.next = 40 + rand() * 40;
        if (on) room.visit = Math.min(room.visit, 1);
      },

      update(dt) {
        for (const room of list) {
          room.next -= dt;
          if (room.next <= 0 && !room.always) {
            // Rooms stay lit longer or shorter so that on average `share` of them is on.
            room.on = !room.on;
            room.next = (room.on ? share : 1 - share) * (30 + rand() * 90);
            room.visit = room.on ? 0.3 : 0;
          }
          room.v = WW.clamp(room.v + (room.on ? dt : -dt) * 3.5, 0, 1);
          if (room.v !== room.painted) repaint(room);
          if (!room.on) {
            if (room.v === 0) room.people = [];
            continue;
          }
          room.visit -= dt;
          if (room.visit <= 0) {
            if (room.people.length < (room.x1 - room.x0 > room.h * 1.5 ? 3 : 1)) enter(room);
            room.visit = 6 + rand() * 26;
          }
          room.people = room.people.filter((p) => updatePerson(p, room, dt));
        }
      },

      /** Lights and people, drawn over the facade. alpha 0...1. */
      draw(c, time, alpha) {
        if (alpha <= 0.01) return;
        c.globalAlpha = alpha;
        c.drawImage(layer.canvas, 0, 0, W, H);
        for (const room of list) {
          if (room.v < 0.05) continue;
          c.globalAlpha = alpha * room.v;
          for (const w of room.windows) {
            const reach = w.h * 0.45;
            const seen = room.people.filter((p) => p.x > w.x - reach && p.x < w.x + w.w + reach);
            if (room.tv) {
              c.fillStyle = `rgba(90,140,235,${0.42 + 0.16 * Math.sin(time * 5 + w.x) * Math.sin(time * 2.3 + w.y)})`;
              glassPath(c, w);
              c.fill();
            }
            if (seen.length) {
              c.save();
              glassPath(c, w);
              c.clip();
              for (const p of seen) drawInhabitant(c, p, w, time);
              c.restore();
            }
            // The layer already holds sill and bars; again only where something moves behind them.
            if (seen.length || room.tv || w.decor === 'cat') paintFront(c, w, time);
          }
        }
        c.globalAlpha = 1;
      },
    };
  };

  // ------------------------------------------------------------------ people in the street

  /** A passer-by in a winter coat seen from the side, `h` tall with the feet at (x, y). */
  WW.passerby = function (r = Math.random) {
    return {
      coat: WW.pick(r, ['#6b2f2a', '#2f3e4e', '#8a5a34', '#3f4f3a', '#5a3f5e', '#a33b32', '#c08a4a', '#27323d']),
      hat: WW.pick(r, ['#22262e', '#7a2f2a', '#4a3a2c', '#c9a15a', '#2f4d5e']), scarf: WW.pick(r, ['#d6453a', '#e2b04a', '#4f8a8b', '#e9e2d3']),
      skin: WW.pick(r, SKIN), long: r() < 0.45, bag: r() < 0.3, h: 0.9 + r() * 0.2,
    };
  };

  WW.drawPasserby = function (c, x, y, size, p, time, { moving = true, dir = 1, phase = 0, tone = null } = {}) {
    const h = size * p.h, t = (col) => WW.tone(col, tone);
    const step = moving ? Math.sin(time * 6 + phase) : 0;
    const by = y - Math.abs(step) * h * 0.02;
    c.fillStyle = 'rgba(50,60,90,0.22)';
    c.beginPath();
    c.ellipse(x, y, h * 0.24, h * 0.045, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = t('#1d2029');
    c.lineWidth = h * 0.085;
    c.lineCap = 'round';
    c.beginPath();
    for (const s of [-1, 1]) {
      c.moveTo(x + s * h * 0.03, by - h * 0.36);
      c.lineTo(x + s * (moving ? step * h * 0.13 : h * 0.05), y - h * 0.03);
    }
    c.stroke();
    // Coat, flared towards the hem.
    const hem = by - h * (p.long ? 0.2 : 0.34);
    c.fillStyle = t(p.coat);
    c.beginPath();
    c.moveTo(x - h * 0.1, by - h * 0.76);
    c.quadraticCurveTo(x - h * 0.15, by - h * 0.5, x - h * 0.15, hem);
    c.lineTo(x + h * 0.15, hem);
    c.quadraticCurveTo(x + h * 0.15, by - h * 0.5, x + h * 0.1, by - h * 0.76);
    c.fill();
    c.strokeStyle = t(p.coat);
    c.lineWidth = h * 0.075;
    c.beginPath();
    c.moveTo(x + dir * h * 0.02, by - h * 0.68);
    c.lineTo(x + dir * h * (0.08 - step * 0.08), by - h * 0.42);
    c.stroke();
    if (p.bag) {
      c.fillStyle = t('#c23b3b');
      c.fillRect(x + dir * h * 0.09 - h * 0.05, by - h * 0.42, h * 0.13, h * 0.15);
    }
    c.fillStyle = t(p.skin);
    c.beginPath();
    c.arc(x + dir * h * 0.01, by - h * 0.86, h * 0.075, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = t(p.scarf);
    c.fillRect(x - h * 0.08, by - h * 0.79, h * 0.16, h * 0.05);
    c.fillStyle = t(p.hat);
    c.fillRect(x - h * 0.12, by - h * 0.92, h * 0.24, h * 0.025);
    c.fillRect(x - h * 0.075, by - h * 0.99, h * 0.15, h * 0.08);
  };
})(window.WW);
