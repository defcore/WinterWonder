'use strict';
/*
 * Forests that grow where desktop icons are. Every icon gets a small group of trees around it,
 * chosen from a seed of its position, so the same icon always gets the same trees. Trees of new
 * icons grow out of the snow; trees of icons that went away sink back.
 */
(function (WW) {
  const GROW = 1.4; // seconds for a tree to grow
  const SHRINK = 0.7;

  const PALETTES = {
    day: {
      greens: ['#2e6a4e', '#3a7c58', '#27604a', '#4a8b62', '#356f5c', '#2c5f55'],
      dark: 'rgba(10,40,30,0.35)', trunk: '#6b4a34', snow: '#f8fbff', snowShade: '#d5e2f1',
      birch: '#eef0ec', birchMark: '#3a3a3a', shadow: 'rgba(70,100,150,0.20)',
    },
    night: {
      greens: ['#1c4338', '#22503f', '#183a35', '#2a5747', '#1f4741', '#173a3a'],
      dark: 'rgba(0,10,20,0.4)', trunk: '#3e2c22', snow: '#cfdcef', snowShade: '#93a7c6',
      birch: '#b9c3cf', birchMark: '#2a2a33', shadow: 'rgba(0,0,20,0.35)',
    },
    dawn: {
      greens: ['#2d5f52', '#38705d', '#2a5550', '#467d66', '#335f5f', '#29525a'],
      dark: 'rgba(30,20,50,0.3)', trunk: '#5e4136', snow: '#fff4f0', snowShade: '#e5cfdc',
      birch: '#f3ebe6', birchMark: '#3d3033', shadow: 'rgba(110,80,140,0.22)',
    },
  };
  WW.PALETTES = PALETTES;

  // ---------------------------------------------------------------- tree painters
  // Each painter draws a tree of height s with the foot of the trunk at (0, 0), growing up (-y).

  function tier(ctx, cx, top, bottom, half, droop) {
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.quadraticCurveTo(cx - half * 0.45, top + (bottom - top) * 0.55, cx - half, bottom);
    ctx.quadraticCurveTo(cx - half * 0.5, bottom - droop, cx, bottom - droop * 0.4);
    ctx.quadraticCurveTo(cx + half * 0.5, bottom - droop, cx + half, bottom);
    ctx.quadraticCurveTo(cx + half * 0.45, top + (bottom - top) * 0.55, cx, top);
    ctx.closePath();
  }

  /** Snow along the upper left edge of a tier, the side the light comes from. */
  function tierSnow(ctx, cx, top, bottom, half, pal, amount) {
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.quadraticCurveTo(cx - half * 0.45, top + (bottom - top) * 0.55, cx - half, bottom);
    ctx.quadraticCurveTo(cx - half * 0.6, bottom - (bottom - top) * 0.3 * amount, cx - half * 0.1, top + (bottom - top) * (0.55 - 0.2 * amount));
    ctx.quadraticCurveTo(cx + half * 0.2, top + (bottom - top) * 0.45, cx + half * 0.55, bottom - (bottom - top) * 0.25);
    ctx.quadraticCurveTo(cx + half * 0.4, top + (bottom - top) * 0.3, cx, top);
    ctx.closePath();
    ctx.fillStyle = pal.snow;
    ctx.fill();
  }

  const painters = {
    spruce(ctx, s, r, pal) {
      const green = WW.pick(r, pal.greens);
      ctx.fillStyle = pal.trunk;
      ctx.fillRect(-s * 0.04, -s * 0.12, s * 0.08, s * 0.14);
      const tiers = 4 + Math.floor(r() * 2);
      const w = s * (0.36 + r() * 0.08);
      for (let i = 0; i < tiers; i++) {
        const f = i / tiers;
        const bottom = -s * 0.1 - f * s * 0.78;
        const top = bottom - s * (0.34 - f * 0.08);
        const half = w * (1 - f * 0.72);
        tier(ctx, 0, Math.max(top, -s), bottom, half, s * 0.05);
        ctx.fillStyle = green;
        ctx.fill();
        // Shade the right half.
        ctx.save();
        ctx.clip();
        ctx.fillStyle = pal.dark;
        ctx.fillRect(0, top - 2, half + 2, bottom - top + 4);
        ctx.restore();
        tierSnow(ctx, 0, Math.max(top, -s), bottom, half, pal, 0.6 + r() * 0.4);
      }
    },

    fir(ctx, s, r, pal) {
      const green = WW.pick(r, pal.greens);
      ctx.fillStyle = pal.trunk;
      ctx.fillRect(-s * 0.035, -s * 0.1, s * 0.07, s * 0.12);
      const w = s * (0.3 + r() * 0.06);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(w * 0.5, -s * 0.7, w * 1.1, -s * 0.3, w, -s * 0.08);
      ctx.quadraticCurveTo(0, -s * 0.02, -w, -s * 0.08);
      ctx.bezierCurveTo(-w * 1.1, -s * 0.3, -w * 0.5, -s * 0.7, 0, -s);
      ctx.fillStyle = green;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = pal.dark;
      ctx.fillRect(w * 0.05, -s, w * 1.2, s);
      // Snow blobs on the branches.
      for (let i = 0; i < 9; i++) {
        const y = -s * (0.15 + r() * 0.75);
        const spread = w * (1 - (-y / s)) * 1.1;
        const x = (r() * 1.4 - 0.9) * spread;
        ctx.fillStyle = r() < 0.75 ? pal.snow : pal.snowShade;
        ctx.beginPath();
        ctx.ellipse(x, y, s * (0.05 + r() * 0.05), s * 0.025, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },

    pine(ctx, s, r, pal) {
      const green = WW.pick(r, pal.greens);
      ctx.fillStyle = pal.trunk;
      ctx.fillRect(-s * 0.03, -s * 0.18, s * 0.06, s * 0.2);
      const w = s * (0.2 + r() * 0.05);
      const tiers = 6;
      for (let i = 0; i < tiers; i++) {
        const f = i / tiers;
        const bottom = -s * 0.16 - f * s * 0.76;
        const top = bottom - s * 0.22;
        const half = w * (1 - f * 0.6);
        tier(ctx, 0, Math.max(top, -s), bottom, half, s * 0.03);
        ctx.fillStyle = green;
        ctx.fill();
        tierSnow(ctx, 0, Math.max(top, -s), bottom, half, pal, 0.35 + r() * 0.3);
      }
    },

    snowy(ctx, s, r, pal) {
      // A young tree almost buried in snow: white with a little green peeking out.
      const green = WW.pick(r, pal.greens);
      const w = s * 0.3;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(w * 0.6, -s * 0.65, w * 1.15, -s * 0.25, w, 0);
      ctx.lineTo(-w, 0);
      ctx.bezierCurveTo(-w * 1.15, -s * 0.25, -w * 0.6, -s * 0.65, 0, -s);
      ctx.fillStyle = pal.snow;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = pal.snowShade;
      ctx.fillRect(w * 0.15, -s, w, s);
      ctx.fillStyle = green;
      for (let i = 0; i < 6; i++) {
        const y = -s * (0.15 + r() * 0.7);
        const x = (r() * 2 - 1) * w * (1 - (-y / s));
        ctx.beginPath();
        ctx.ellipse(x, y, s * 0.06, s * 0.018, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },

    birch(ctx, s, r, pal) {
      // Bare winter birch: white trunk with dark marks and thin branches.
      ctx.lineCap = 'round';
      ctx.strokeStyle = pal.birchMark;
      ctx.globalAlpha = 0.55;
      const branch = (x, y, a, len, wdt, depth) => {
        const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
        ctx.lineWidth = wdt;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        if (depth > 0) {
          branch(x2, y2, a - 0.45 - r() * 0.3, len * 0.68, wdt * 0.6, depth - 1);
          branch(x2, y2, a + 0.4 + r() * 0.3, len * 0.62, wdt * 0.6, depth - 1);
        }
      };
      for (let i = 0; i < 4; i++) {
        const y = -s * (0.45 + i * 0.13);
        branch(0, y, -Math.PI / 2 + (i % 2 ? 0.7 : -0.7) + (r() - 0.5) * 0.3, s * 0.22, s * 0.02, 2);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.birch;
      ctx.beginPath();
      ctx.moveTo(-s * 0.035, 0);
      ctx.lineTo(-s * 0.015, -s * 0.95);
      ctx.lineTo(s * 0.015, -s * 0.95);
      ctx.lineTo(s * 0.035, 0);
      ctx.fill();
      ctx.fillStyle = pal.birchMark;
      for (let i = 0; i < 7; i++) {
        const y = -s * (0.08 + r() * 0.8);
        ctx.fillRect(-s * 0.03 + r() * s * 0.02, y, s * (0.015 + r() * 0.03), s * 0.012);
      }
    },
  };
  WW.treeTypes = Object.keys(painters);

  // ---------------------------------------------------------------- sprites

  const spriteCache = new Map();

  /** Cached picture of one tree (type, variant seed, size bucket, palette) with its foot at (ox, oy). */
  function sprite(type, variant, size, palName, dpr) {
    const s = Math.round(size / 4) * 4;
    const key = `${type}|${variant}|${s}|${palName}|${dpr}`;
    let sp = spriteCache.get(key);
    if (sp) return sp;
    const w = s * 1.1, h = s * 1.08;
    const l = WW.layer(w, h, dpr);
    l.ctx.translate(w / 2, h - s * 0.04);
    painters[type](l.ctx, s, WW.rng(variant * 7919 + s), PALETTES[palName]);
    sp = { canvas: l.canvas, w, h, ox: w / 2, oy: h - s * 0.04, s };
    if (spriteCache.size > 600) spriteCache.clear();
    spriteCache.set(key, sp);
    return sp;
  }

  // ---------------------------------------------------------------- forest

  /**
   * Trees around the icons.
   * opts: palette ('day' | 'night' | 'dawn'), types (weights per tree type), density (trees per icon),
   *       size [min, max] tree height, pad (how far trees reach beyond the icon), lights (fairy lights).
   */
  WW.Forest = function (opts = {}) {
    const o = {
      palette: 'day', density: 1, size: [30, 64], pad: 22, lights: 0,
      types: { spruce: 5, fir: 3, pine: 2, snowy: 1, birch: 1 },
      ...opts,
    };
    const weighted = [];
    for (const [type, w] of Object.entries(o.types)) for (let i = 0; i < w; i++) weighted.push(type);

    let groups = new Map(); // icon key -> { rect, trees, born, dying }
    let clock = 0;

    function keyOf(r) {
      return `${Math.round(r.x / 6)},${Math.round(r.y / 6)},${Math.round(r.w / 6)},${Math.round(r.h / 6)}`;
    }

    function makeTrees(rect, key) {
      const r = WW.rng(WW.hash(key));
      const area = WW.inflate(rect, o.pad, o.pad * 0.6);
      const n = Math.round((10 + r() * 5) * o.density * Math.sqrt((rect.w * rect.h) / (76 * 90)));
      const trees = [];
      for (let i = 0; i < n; i++) {
        // Spread over the icon area, a little denser in the middle.
        let fx = (r() + r() + r()) / 3, fy = (r() + r()) / 2;
        // With a clearing (for a house in the middle) trees go to the edge of the area.
        for (let k = 0; o.clearing && k < 8 && Math.abs(fx - 0.5) < 0.3 && Math.abs(fy - 0.5) < 0.32; k++) {
          fx = r();
          fy = r();
        }
        trees.push({
          x: area.x + fx * area.w,
          y: area.y + fy * area.h + o.size[1] * 0.35,
          size: o.size[0] + r() * (o.size[1] - o.size[0]),
          type: WW.pick(r, weighted),
          variant: Math.floor(r() * 6),
          delay: r() * 0.6,
          light: r() < o.lights,
          lightSeed: r() * 1000,
        });
      }
      // A couple of stray trees a bit further out make the edge less regular.
      for (let i = 0; i < 2; i++) {
        trees.push({
          x: area.x - 10 + r() * (area.w + 20), y: area.y + area.h + r() * 18 + o.size[1] * 0.25,
          size: o.size[0] * (0.6 + r() * 0.4), type: WW.pick(r, weighted), variant: Math.floor(r() * 6),
          delay: 0.4 + r() * 0.6, light: false, lightSeed: 0,
        });
      }
      return trees;
    }

    const forest = {
      /** Replaces the icon list; trees of new icons start growing, trees of old ones shrink. */
      setIcons(list) {
        const next = new Map();
        for (const rect of list) {
          const key = keyOf(rect);
          const old = groups.get(key);
          if (old && !old.dying) next.set(key, old);
          else next.set(key, { rect, trees: makeTrees(rect, key), born: clock, dying: null });
        }
        for (const [key, g] of groups) {
          if (!next.has(key)) {
            if (!g.dying) g.dying = clock;
            if (clock - g.dying < SHRINK + 0.1) next.set(`${key}#gone${g.dying}`, g);
          }
        }
        groups = next;
      },

      /** Areas skiers, skaters and others keep away from. */
      blockers(margin = 14) {
        const out = [];
        for (const g of groups.values()) if (!g.dying) out.push(WW.inflate(g.rect, o.pad + margin, o.pad * 0.6 + margin));
        return out;
      },

      update(dt) {
        clock += dt;
        for (const [key, g] of groups) if (g.dying && clock - g.dying > SHRINK + 0.1) groups.delete(key);
      },

      /** All trees with their current scale (0...1), for drawing sorted by depth with other objects. */
      items() {
        const out = [];
        for (const g of groups.values()) {
          for (const t of g.trees) {
            let k = WW.clamp((clock - g.born - t.delay) / GROW, 0, 1);
            if (g.dying) k = Math.min(k, 1 - WW.clamp((clock - g.dying) / SHRINK, 0, 1));
            if (k <= 0) continue;
            // Overshoot a little while growing so it looks springy.
            const scale = k < 1 && !g.dying ? WW.smooth(k) * (1 + Math.sin(k * Math.PI) * 0.12) : k;
            out.push({ y: t.y, tree: t, scale });
          }
        }
        return out;
      },

      drawShadow(ctx, it, pal, dpr, sun = { x: 0.55, y: 0.22 }) {
        const t = it.tree, s = t.size * it.scale;
        ctx.fillStyle = PALETTES[pal].shadow;
        ctx.beginPath();
        ctx.ellipse(t.x + s * sun.x * 0.6, t.y + s * sun.y * 0.2, s * 0.42, s * 0.11, 0.18, 0, Math.PI * 2);
        ctx.fill();
      },

      drawTree(ctx, it, pal, dpr) {
        const t = it.tree;
        const sp = sprite(t.type, t.variant, t.size, pal, dpr);
        const k = (t.size / sp.s) * it.scale;
        ctx.drawImage(sp.canvas, t.x - sp.ox * k, t.y - sp.oy * k, sp.w * k, sp.h * k);
      },

      /** Twinkling fairy lights on trees that have them. */
      drawLights(ctx, it, time, colors, level = 1) {
        const t = it.tree;
        if (!t.light || it.scale < 0.9 || t.type === 'birch') return;
        const s = t.size;
        const r = WW.rng(Math.floor(t.lightSeed));
        for (let i = 0; i < 9; i++) {
          const fy = 0.18 + r() * 0.68;
          const x = t.x + (r() * 2 - 1) * s * 0.3 * (1 - fy);
          const y = t.y - s * fy;
          const on = 0.45 + 0.55 * Math.sin(time * (1.5 + r() * 2.5) + r() * 6.28);
          const c = colors[i % colors.length];
          ctx.globalAlpha = 0.3 * on * level;
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.arc(x, y, 3.6 + 2 * level, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = (0.5 + 0.5 * on) * Math.min(1, 0.4 + level);
          ctx.beginPath();
          ctx.arc(x, y, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        // Star on top.
        ctx.fillStyle = '#ffe58a';
        ctx.beginPath();
        ctx.arc(t.x, t.y - s * 0.98, 1.8, 0, Math.PI * 2);
        ctx.fill();
      },

      options: o,
    };
    return forest;
  };

  // ---------------------------------------------------------------- tracks

  /** Persistent layer for marks in the snow or on the ice that slowly fade away. */
  WW.Tracks = function (w, h, dpr, fadeSeconds = 60) {
    const l = WW.layer(w, h, dpr);
    let acc = 0;
    return {
      ctx: l.ctx,
      update(dt) {
        acc += dt;
        if (acc < 0.5) return;
        // Remove a small share every half second; after fadeSeconds a mark is almost gone.
        const a = 1 - Math.pow(0.04, acc / fadeSeconds);
        acc = 0;
        l.ctx.save();
        l.ctx.setTransform(1, 0, 0, 1, 0, 0);
        l.ctx.globalCompositeOperation = 'destination-out';
        l.ctx.fillStyle = `rgba(0,0,0,${a})`;
        l.ctx.fillRect(0, 0, l.canvas.width, l.canvas.height);
        l.ctx.restore();
      },
      draw(ctx) {
        ctx.drawImage(l.canvas, 0, 0, w, h);
      },
    };
  };

  // ---------------------------------------------------------------- people

  const JACKETS = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#ffb703', '#8e44ad', '#ef476f', '#06d6a0', '#118ab2', '#ff7f11'];
  const HATS = ['#d62828', '#fcbf49', '#ffffff', '#264653', '#e76f51', '#4361ee', '#2b9348'];
  WW.JACKETS = JACKETS;
  WW.HATS = HATS;

  /** Seen from above at a slight angle: skis, poles, body and head. */
  WW.drawSkier = function (ctx, x, y, heading, p, phase = 0) {
    const s = p.size || 1;
    ctx.save();
    ctx.translate(x, y);
    // Shadow
    ctx.fillStyle = 'rgba(60,80,120,0.18)';
    ctx.beginPath();
    ctx.ellipse(3 * s, 2 * s, 6 * s, 3 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(heading);
    // heading 0 = moving to +x; draw along x
    ctx.lineCap = 'round';
    if (p.board) {
      ctx.strokeStyle = p.boardColor || '#222';
      ctx.lineWidth = 3.4 * s;
      ctx.beginPath();
      ctx.moveTo(-1 * s, -6 * s);
      ctx.lineTo(1 * s, 6 * s);
      ctx.stroke();
    } else {
      ctx.strokeStyle = p.skiColor || '#333';
      ctx.lineWidth = 1.6 * s;
      for (const off of [-2.2, 2.2]) {
        ctx.beginPath();
        ctx.moveTo(-7 * s, off * s);
        ctx.lineTo(8 * s, off * s);
        ctx.stroke();
      }
      // Poles
      ctx.strokeStyle = 'rgba(40,40,40,0.7)';
      ctx.lineWidth = 0.8 * s;
      const swing = Math.sin(phase) * 2;
      ctx.beginPath();
      ctx.moveTo(1 * s, -4 * s);
      ctx.lineTo((-4 + swing) * s, -8 * s);
      ctx.moveTo(1 * s, 4 * s);
      ctx.lineTo((-4 - swing) * s, 8 * s);
      ctx.stroke();
    }
    ctx.restore();
    // Body stays upright: the figure is seen from a high camera, so draw it unrotated above the skis.
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = p.pants || '#2b2d42';
    ctx.fillRect(-2.2 * s, -4 * s, 4.4 * s, 4 * s);
    ctx.fillStyle = p.jacket;
    ctx.beginPath();
    ctx.ellipse(0, -6.5 * s, 3.6 * s, 3.4 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f1c9a5';
    ctx.beginPath();
    ctx.arc(0, -11 * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.hat;
    ctx.beginPath();
    ctx.arc(0, -11.8 * s, 2.3 * s, Math.PI, 0);
    ctx.fill();
    ctx.restore();
  };

  /** A random person: jacket, hat, pants. */
  WW.person = function (r = Math.random) {
    return {
      jacket: WW.pick(r, JACKETS), hat: WW.pick(r, HATS),
      pants: WW.pick(r, ['#2b2d42', '#1d3557', '#3d405b', '#222', '#5c4d7d']),
      skiColor: WW.pick(r, ['#222', '#e63946', '#1d3557', '#f1faee', '#ffb703']),
      boardColor: WW.pick(r, ['#111', '#e63946', '#3a86ff', '#8338ec', '#fb5607']),
    };
  };

  /** Steering away from rectangles ahead: returns a sideways push in -1...1 (negative = left). */
  WW.avoid = function (x, y, dirX, dirY, blockers, look = 120) {
    let push = 0;
    for (const b of blockers) {
      for (let k = 0.2; k <= 1; k += 0.2) {
        const px = x + dirX * look * k, py = y + dirY * look * k;
        if (WW.inside(b, px, py)) {
          const cx = b.x + b.w / 2;
          // Turn towards the closer free side of the rectangle.
          const side = px < cx ? -1 : 1;
          push += side * (1.2 - k);
          break;
        }
      }
    }
    return WW.clamp(push, -1, 1);
  };
})(window.WW);
