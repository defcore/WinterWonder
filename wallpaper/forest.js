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
    // Summer: the painters' "snow" becomes the sunlit side of the leaves.
    summer: {
      greens: ['#3f7d3a', '#4b8c3f', '#2f6b35', '#5a9a46', '#386f3e', '#467f34'],
      dark: 'rgba(10,40,10,0.30)', trunk: '#6b4a2f', snow: '#7fbf5a', snowShade: '#5f9e48',
      birch: '#efeee6', birchMark: '#333', shadow: 'rgba(30,60,20,0.28)',
      leaves: ['#4f9a3c', '#5aa844', '#3f8a37', '#6bb04a', '#478f3a'], blossom: ['#ffffff', '#ffd1dc', '#fff3a6'],
    },
    // Autumn: the same trees with turned leaves; the lit side is golden.
    autumn: {
      greens: ['#4b5d3a', '#56683e', '#435436', '#606f42'],
      dark: 'rgba(60,20,10,0.32)', trunk: '#4f3626', snow: '#f0a94a', snowShade: '#c97a2c',
      birch: '#e9e2d6', birchMark: '#3a322c', shadow: 'rgba(40,25,20,0.28)',
      leaves: ['#c8511f', '#d9752a', '#a93420', '#e0932f', '#b8431f', '#8f2a22'],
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
  // ---- summer painters

  /** Round leafy crown made of overlapping blobs, lit from the top left. */
  function crown(ctx, cx, cy, rad, r, pal, blobs = 7) {
    const leaf = WW.pick(r, pal.leaves || pal.greens);
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.arc(cx + rad * 0.15, cy + rad * 0.15, rad, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < blobs; i++) {
      const a = r() * Math.PI * 2, d = r() * rad * 0.55;
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rad * (0.45 + r() * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = pal.snow;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(cx - rad * (0.2 + r() * 0.3), cy - rad * (0.2 + r() * 0.3), rad * (0.18 + r() * 0.12), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  painters.oak = (ctx, s, r, pal) => {
    ctx.fillStyle = pal.trunk;
    ctx.fillRect(-s * 0.05, -s * 0.45, s * 0.1, s * 0.46);
    crown(ctx, 0, -s * 0.6, s * 0.36, r, pal, 8);
  };
  painters.poplar = (ctx, s, r, pal) => {
    ctx.fillStyle = pal.trunk;
    ctx.fillRect(-s * 0.03, -s * 0.2, s * 0.06, s * 0.21);
    const leaf = WW.pick(r, pal.leaves || pal.greens);
    ctx.fillStyle = leaf;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.58, s * 0.16, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.dark;
    ctx.beginPath();
    ctx.ellipse(s * 0.05, -s * 0.56, s * 0.1, s * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.snow;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(-s * 0.06, -s * 0.66, s * 0.06, s * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  painters.fruit = (ctx, s, r, pal) => {
    painters.oak(ctx, s, r, pal);
    // Apples or blossoms in the crown.
    const c = r() < 0.5 ? '#d63a2f' : WW.pick(r, pal.blossom || ['#fff']);
    ctx.fillStyle = c;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc((r() - 0.5) * s * 0.5, -s * (0.45 + r() * 0.3), s * 0.025, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  painters.bush = (ctx, s, r, pal) => {
    crown(ctx, 0, -s * 0.22, s * 0.24, r, pal, 6);
    if (r() < 0.4) {
      ctx.fillStyle = WW.pick(r, ['#e8475f', '#f2c94c', '#b57bff', '#ffffff']);
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc((r() - 0.5) * s * 0.4, -s * (0.1 + r() * 0.3), s * 0.025, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  painters.palm = (ctx, s, r, pal) => {
    // Curved trunk and a star of fronds.
    const lean = (r() - 0.5) * s * 0.4;
    ctx.strokeStyle = '#8a6a44';
    ctx.lineWidth = s * 0.06;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(lean * 0.2, -s * 0.5, lean, -s * 0.85);
    ctx.stroke();
    const tx = lean, ty = -s * 0.85;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + r() * 0.3;
      const len = s * (0.3 + r() * 0.12);
      ctx.strokeStyle = i % 2 ? '#3f8a37' : '#4f9a3c';
      ctx.lineWidth = s * 0.05;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty + Math.sin(a) * len * 0.3 - s * 0.06, tx + Math.cos(a) * len, ty + Math.sin(a) * len * 0.5 + s * 0.04);
      ctx.stroke();
    }
    ctx.fillStyle = '#6b4a2f';
    ctx.beginPath();
    ctx.arc(tx, ty + s * 0.02, s * 0.04, 0, Math.PI * 2);
    ctx.fill();
  };
  painters.rock = (ctx, s, r, pal) => {
    ctx.fillStyle = '#8b8f97';
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.15, s * 0.32, s * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a9adb5';
    ctx.beginPath();
    ctx.ellipse(-s * 0.07, -s * 0.2, s * 0.2, s * 0.1, -0.2, 0, Math.PI * 2);
    ctx.fill();
  };
  WW.painters = painters;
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
        for (const g of groups.values()) {
          if (g.dying) continue;
          out.push(WW.inflate(g.rect, o.pad + margin, o.pad * 0.6 + margin));
          // A cleared icon name (clearLabels) is kept free as well.
          if (g.rect.label) out.push(WW.inflate(g.rect.label, margin));
        }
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

// ------------------------------------------------------------------ shared scene helpers
(function (WW) {
  /** Largest ellipse (rx = aspect * ry) that stays clear of the blockers and the screen edges. */
  WW.largestEllipse = function (W, H, blockers, { aspect = 1.6, max = Infinity, margin = 30 } = {}) {
    const fits = (cx, cy, rx, ry) => {
      if (cx - rx < margin || cx + rx > W - margin || cy - ry < margin || cy + ry > H - margin) return false;
      for (const b of blockers) {
        const px = WW.clamp(cx, b.x, b.x + b.w), py = WW.clamp(cy, b.y, b.y + b.h);
        const dx = (px - cx) / rx, dy = (py - cy) / ry;
        if (dx * dx + dy * dy < 1.25) return false;
      }
      return true;
    };
    let best = null;
    const maxS = Math.min(W / (2 * aspect), H / 2, max);
    for (let gy = 0; gy <= 10; gy++) {
      for (let gx = 0; gx <= 14; gx++) {
        const cx = W * (0.15 + 0.7 * gx / 14), cy = H * (0.2 + 0.6 * gy / 10);
        let lo = 0, hi = maxS;
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          if (fits(cx, cy, mid * aspect, mid)) lo = mid; else hi = mid;
        }
        const score = lo - Math.hypot(cx - W / 2, cy - H / 2) * 0.03;
        if (!best || score > best.score) best = { cx, cy, s: lo, score };
      }
    }
    const s = Math.max(best.s, 70);
    return { cx: best.cx, cy: best.cy, rx: s * aspect, ry: s };
  };

  /** Whether two ellipses from largestEllipse are about the same, so a scene can keep its layout. */
  WW.sameEllipse = (a, b, tol = 30) => !!a && !!b && Math.abs(a.cx - b.cx) < tol && Math.abs(a.cy - b.cy) < tol && Math.abs(a.rx - b.rx) < tol && Math.abs(a.ry - b.ry) < tol;

  /**
   * Animals or people that wander about: walk to a random free target, pause, pick the next.
   * area(x, y) says whether a point is allowed (inside a pasture, on the sand, ...).
   */
  WW.Wanderers = function (count, make, { area, speed = [8, 20], pause = [1, 5], W, H }) {
    const rand = Math.random;
    const randomPoint = () => {
      for (let i = 0; i < 2000; i++) {
        const x = 20 + rand() * (W - 40), y = 30 + rand() * (H - 50);
        if (area(x, y)) return { x, y };
      }
      return null;
    };
    const list = [];
    for (let i = 0; i < count; i++) {
      const p = randomPoint();
      if (!p) break;
      list.push({ ...make(i), x: p.x, y: p.y, tx: p.x, ty: p.y, wait: rand() * 3, v: speed[0] + rand() * (speed[1] - speed[0]), dir: 1, moving: false, t: rand() * 10 });
    }
    return {
      list,
      update(dt) {
        for (const a of list) {
          a.t += dt;
          if (a.wait > 0) {
            a.wait -= dt;
            a.moving = false;
            if (a.wait <= 0) {
              // Next target close by, so they graze rather than run across the screen.
              for (let i = 0; i < 12; i++) {
                const x = a.x + (rand() - 0.5) * 260, y = a.y + (rand() - 0.5) * 160;
                if (x > 10 && x < W - 10 && y > 20 && y < H - 10 && area(x, y)) {
                  a.tx = x;
                  a.ty = y;
                  break;
                }
              }
            }
            continue;
          }
          const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
          if (d < 2) {
            a.wait = pause[0] + rand() * (pause[1] - pause[0]);
            continue;
          }
          a.moving = true;
          a.dir = dx < 0 ? -1 : 1;
          a.x += (dx / d) * a.v * dt;
          a.y += (dy / d) * a.v * dt;
        }
      },
    };
  };

  /** Fireflies for summer nights: drifting points that blink. */
  WW.Fireflies = function (count, W, H, area = () => true) {
    const rand = Math.random;
    const flies = [];
    for (let i = 0; i < count * 3 && flies.length < count; i++) {
      const x = rand() * W, y = rand() * H;
      if (area(x, y)) flies.push({ x, y, ph: rand() * 10, sp: 0.5 + rand(), a: rand() * 6.28 });
    }
    return {
      update(dt) {
        for (const f of flies) {
          f.a += (rand() - 0.5) * dt * 3;
          f.x += Math.cos(f.a) * 10 * dt;
          f.y += Math.sin(f.a) * 10 * dt;
        }
      },
      draw(ctx, time, level) {
        for (const f of flies) {
          const on = Math.max(0, Math.sin(time * f.sp * 2 + f.ph));
          WW.glow(ctx, f.x, f.y, 10, [210, 255, 120], 0.5 * on * level);
          WW.glow(ctx, f.x, f.y, 2.5, [240, 255, 190], 0.9 * on * level);
        }
      },
    };
  };

  /** Draws with a scale around (x, y), for small figures that should look bigger. */
  WW.scaled = function (ctx, x, y, k, draw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.translate(-x, -y);
    draw();
    ctx.restore();
  };

  /** Birds seen from above: a flapping V with its shadow far below. */
  WW.drawBird = function (ctx, x, y, heading, time, color = '#f4f4f4', size = 1) {
    const flap = Math.sin(time * 9) * 0.5;
    ctx.fillStyle = 'rgba(30,50,60,0.15)';
    ctx.beginPath();
    ctx.ellipse(x + 30, y + 22, 5 * size, 2 * size, heading, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6 * size;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6 * size, -7 * size * (0.6 + flap));
    ctx.quadraticCurveTo(-1 * size, -2 * size, 2 * size, 0);
    ctx.quadraticCurveTo(-1 * size, 2 * size, -6 * size, 7 * size * (0.6 + flap));
    ctx.stroke();
    ctx.restore();
  };

  /**
   * A free spot at least `clear` away from every blocker and `edge` from the screen edges, or the
   * most open spot found when none is that free. ok(x, y) can rule out more points.
   */
  WW.freeSpot = function (W, H, blockers, { clear = 60, edge = 40, r = Math.random, tries = 400, ok = () => true } = {}) {
    let best = null;
    for (let i = 0; i < tries; i++) {
      const x = edge + r() * Math.max(1, W - 2 * edge), y = edge + r() * Math.max(1, H - 2 * edge);
      if (!ok(x, y)) continue;
      let d = Infinity;
      for (const b of blockers) {
        const dx = Math.max(b.x - x, 0, x - b.x - b.w), dy = Math.max(b.y - y, 0, y - b.y - b.h);
        d = Math.min(d, Math.hypot(dx, dy));
      }
      if (d >= clear) return { x, y, d };
      if (!best || d > best.d) best = { x, y, d };
    }
    return best || { x: W / 2, y: H / 2, d: 0 };
  };

  /** A small person seen from above at a slight angle, walking (moving) or standing, feet at (x, y). */
  WW.drawWalker = function (ctx, x, y, p, time, { moving = true, phase = 0, size = 1, dir = 1 } = {}) {
    const s = size;
    const step = moving ? Math.sin(time * 6 + phase) * 1.2 : 0;
    ctx.fillStyle = 'rgba(70,95,140,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + 2 * s, y + s, 4.5 * s, 2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.pants || '#1d2233';
    ctx.fillRect(x - 2 * s + step * 0.4, y - 4 * s, 1.6 * s, 4 * s);
    ctx.fillRect(x + 0.4 * s - step * 0.4, y - 4 * s, 1.6 * s, 4 * s);
    ctx.fillStyle = p.jacket;
    ctx.beginPath();
    ctx.ellipse(x, y - 6.5 * s, 3.3 * s, 3.4 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.skin || '#e8c4a2';
    ctx.beginPath();
    ctx.arc(x, y - 11 * s, 2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.hat;
    ctx.beginPath();
    ctx.arc(x, y - 11.6 * s, 2.2 * s, Math.PI, 0);
    ctx.fill();
    if (p.carry) {
      // Something held in front: a present, a mug, a lantern.
      ctx.fillStyle = p.carry;
      ctx.fillRect(x + 2.6 * s * dir - 1.4 * s, y - 7.5 * s, 2.8 * s, 2.8 * s);
    }
  };

  /** Gently falling snow over the whole screen; flakes drift with a slow wind. */
  WW.Snowfall = function (count, W, H) {
    const rand = Math.random;
    const flakes = [];
    for (let i = 0; i < count; i++) flakes.push({ x: rand() * W, y: rand() * H, r: 0.8 + rand() * 1.8, v: 12 + rand() * 22, ph: rand() * 6.28 });
    return {
      update(dt, time) {
        const wind = 6 + Math.sin(time * 0.1) * 8;
        for (const f of flakes) {
          f.y += f.v * dt;
          f.x += (wind + Math.sin(time * 0.8 + f.ph) * 8) * dt * (f.r / 1.4);
          if (f.y > H + 4) { f.y = -4; f.x = rand() * W; }
          if (f.x > W + 4) f.x = -4;
          if (f.x < -4) f.x = W + 4;
        }
      },
      draw(ctx, alpha = 0.85) {
        // One path for all flakes: a single fill instead of one per flake.
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        for (const f of flakes) {
          ctx.moveTo(f.x + f.r, f.y);
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        }
        ctx.fill();
      },
    };
  };
})(window.WW);
