'use strict';
/*
 * WinterWunder live wallpaper: shared engine for macOS (WKWebView) and Windows (Electron).
 *
 * The page fills one display. Coordinates are local to that display, in points/DIP, y down.
 * The host app reports the desktop icons of the display as rectangles through
 * WWWallpaper.setIcons([{ x, y, w, h }]) and picks the scene with WWWallpaper.setScene(id).
 * WWWallpaper.setIconShape({ scale, merge, clearLabels }) sets how far the scenery around the icons
 * reaches, whether icons close to each other share one connected patch of it, and whether the area
 * of the icon names is kept free of scenery so that the names stay readable. An icon may carry the
 * rectangle of its name as `label: { x, y, w, h }`; without it the name is assumed below the icon.
 *
 * A scene is registered with WW.scene(id, factory). factory(env) returns an object with
 *   resize(w, h)   the display size changed (also called once at start)
 *   icons(list)    the icon rectangles changed
 *   frame(dt, t)   draw one frame on env.ctx (dt and t in seconds)
 *   ground()       optional: the layer with the plain background (no scenery), shown under the
 *                  icon names when clearLabels is on
 */
(function (root) {
  const WW = {};
  root.WW = WW;

  // ------------------------------------------------------------------ math helpers

  WW.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  WW.lerp = (a, b, t) => a + (b - a) * t;
  WW.smooth = (t) => t * t * (3 - 2 * t);

  /** Small deterministic random generator (mulberry32), so a seed always gives the same forest. */
  WW.rng = function (seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /** Hash of a string to a 32 bit seed. */
  WW.hash = function (str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
  };

  WW.pick = (r, list) => list[Math.floor(r() * list.length) % list.length];

  /** Rectangle grown by m on every side (or mx/my). */
  WW.inflate = (r, mx, my = mx) => ({ x: r.x - mx, y: r.y - my, w: r.w + 2 * mx, h: r.h + 2 * my });
  WW.inside = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  WW.overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  /** Offscreen canvas of w x h points drawn at the device pixel ratio. */
  WW.layer = function (w, h, dpr) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * dpr));
    c.height = Math.max(1, Math.ceil(h * dpr));
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { canvas: c, ctx, w, h };
  };

  /** Soft noise texture over a surface: tiny specks and broad shading, drawn once. */
  WW.speckle = function (ctx, w, h, seed, { light = [255, 255, 255, 0.35], dark = [120, 140, 170, 0.05], count = 1 } = {}) {
    const r = WW.rng(seed);
    const n = Math.round((w * h) / 30000 * count);
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h, rad = 30 + r() * 140;
      const c = r() < 0.5 ? dark : light;
      ctx.fillStyle = WW.radial(ctx, x, y, rad, c);
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  };

  /** Radial gradient from [r, g, b, a] in the middle to the same colour fully transparent. */
  WW.radial = function (ctx, x, y, rad, [cr, cg, cb, ca], inner = 0) {
    const g = ctx.createRadialGradient(x, y, inner, x, y, rad);
    g.addColorStop(0, `rgba(${cr},${cg},${cb},${ca})`);
    g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    return g;
  };

  // ------------------------------------------------------------------ icon shape

  // Two icons are joined when the gap between them is at most this many times their size.
  WW.MERGE_REACH = 1.8;
  // Smaller gaps are left alone: the scenery of both icons already touches there.
  const MIN_GAP = 12;

  /** The icons of a shaped list without the bridges between them. */
  WW.iconsOnly = (list) => list.filter((r) => !r.bridge);

  /** Rectangle scaled by k around its centre. */
  WW.scaleRect = (r, k) => ({ x: r.x + (r.w * (1 - k)) / 2, y: r.y + (r.h * (1 - k)) / 2, w: r.w * k, h: r.h * k });

  // Size of an icon name below the icon when the host does not report it (macOS reports only the
  // picture): two lines of the default Finder text, a little wider than the icon.
  const LABEL_H = 34;
  const LABEL_GAP = 2;

  /** Rectangle of an icon's name: as reported by the host, or estimated below the icon. */
  WW.labelOf = function (r) {
    if (r.label) return r.label;
    const w = Math.max(r.w * 1.75, r.w + 48);
    return { x: r.x + (r.w - w) / 2, y: r.y + r.h + LABEL_GAP, w, h: LABEL_H };
  };

  /**
   * The icon without its name: when the host reports bounds that include the name (Windows), the
   * part from the top of the name down is cut off, so that scenery grows only under the picture.
   */
  WW.pictureOf = function (r) {
    const l = r.label;
    if (!l || l.y <= r.y || l.y >= r.y + r.h) return { x: r.x, y: r.y, w: r.w, h: r.h };
    return { x: r.x, y: r.y, w: r.w, h: l.y - r.y };
  };

  /**
   * The areas the scenes build on: every icon scaled by `scale` around its centre and, with
   * `merge`, a bridge over the gap between neighbours so that their scenery grows together.
   * Bridges join icons side by side, one above the other and diagonally or staggered (which also
   * fills the middle of a 2 x 2 block). They reach the scenes in the same list, marked with
   * `bridge: true`: scenery that covers an area (trees, icebergs, reefs) takes them like icons,
   * while things that stand for one icon (houses, stalls) skip them via WW.iconsOnly.
   * With `clearLabels` the scenery grows only around the picture of each icon, and every icon
   * rectangle carries the area of its name as `label`, which scenes keep clear of (WW.Forest
   * blockers).
   */
  WW.shapeIcons = function (list, { scale = 1, merge = true, clearLabels = false } = {}) {
    const rects = list.map((r) => {
      if (!clearLabels) return WW.scaleRect(r, scale);
      return { ...WW.scaleRect(WW.pictureOf(r), scale), label: WW.labelOf(r) };
    });
    if (!merge) return rects;
    const bridges = [];
    // A bridge that crosses a third icon would only pile more scenery onto it.
    const add = (br, i, j) => {
      if (!rects.some((c, k) => k !== i && k !== j && WW.overlap(c, br))) bridges.push({ ...br, bridge: true });
    };
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const [l, r] = a.x <= b.x ? [a, b] : [b, a];
        const [t, u] = a.y <= b.y ? [a, b] : [b, a];
        const gx = r.x - (l.x + l.w), gy = u.y - (t.y + t.h);
        const reachX = ((a.w + b.w) / 2) * WW.MERGE_REACH, reachY = ((a.h + b.h) / 2) * WW.MERGE_REACH;
        const top = Math.max(a.y, b.y), bottom = Math.min(a.y + a.h, b.y + b.h);
        const left = Math.max(a.x, b.x), right = Math.min(a.x + a.w, b.x + b.w);
        if (gx >= MIN_GAP && gx <= reachX && bottom - top > Math.min(a.h, b.h) * 0.4) {
          add({ x: l.x + l.w, y: top, w: gx, h: bottom - top }, i, j);
        } else if (gy >= MIN_GAP && gy <= reachY && right - left > Math.min(a.w, b.w) * 0.4) {
          add({ x: left, y: t.y + t.h, w: right - left, h: gy }, i, j);
        } else if (Math.max(gx, gy) >= MIN_GAP && gx <= reachX && gy <= reachY) {
          // Diagonal or staggered: the area between the facing corners, at least half an icon
          // thick so that it reaches into both icons' scenery.
          const x1 = Math.min(l.x + l.w, r.x), x2 = Math.max(l.x + l.w, r.x);
          const y1 = Math.min(t.y + t.h, u.y), y2 = Math.max(t.y + t.h, u.y);
          const w = Math.max(x2 - x1, Math.min(a.w, b.w) / 2), h = Math.max(y2 - y1, Math.min(a.h, b.h) / 2);
          add({ x: (x1 + x2 - w) / 2, y: (y1 + y2 - h) / 2, w, h }, i, j);
        }
      }
    }
    return rects.concat(bridges);
  };

  // ------------------------------------------------------------------ scenes

  const factories = new Map();
  WW.scene = (id, factory) => factories.set(id, factory);
  WW.sceneIds = () => [...factories.keys()];

  // ------------------------------------------------------------------ runtime

  let canvas = null;
  let ctx = null;
  let dpr = 1;
  let W = 0;
  let H = 0;
  let current = null;
  let currentId = null;
  let icons = []; // as reported by the host
  let shaped = []; // what the scenes get: scaled and joined (WW.shapeIcons)
  let iconShape = { scale: 1, merge: true, clearLabels: false };
  // Plain background under the icon names (clearLabels): rebuilt when the names, the size or the
  // scene's ground layer change.
  let labelPatch = null;
  let last = 0;
  let t0 = 0;
  let fps = 30;
  let paused = false;
  // Embedded (landing page demo): the canvas element's size instead of the window's.
  let embedded = false;
  // Time of day: 'auto' follows the clock; 'day', 'dawn', 'dusk' and 'night' are fixed.
  let timeMode = 'auto';
  let place = { lat: 47, lon: null };
  let light = null;
  let lightAt = 0;
  // Scene asked for by the host; 'daily' picks a scene at random each day.
  let requested = null;
  let dailyKey = null;

  function updateLight(now) {
    light = WW.lightingFor(timeMode, new Date(), place.lat, place.lon);
    lightAt = now;
    // A new day: the daily scene changes at local midnight.
    if (requested === 'daily' && localDay(new Date()) !== dailyKey) showScene(dailyScene());
  }

  /** Days since 1970 in local time, so a day starts at local midnight. */
  const localDay = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

  // Days are counted from here, so each day's scene follows from the day before.
  const DAILY_EPOCH = 20000; // 2024-10-04

  /**
   * The scene of today: random, but the same all day and on every screen, and never the same
   * as yesterday's. Each day moves 1 to n - 1 places on from the scene of the day before.
   */
  WW.dailyScene = function (date = new Date(), ids = WW.sceneIds()) {
    const n = ids.length;
    const pick = (day) => WW.rng(WW.hash(`daily-${day}`))();
    const day = localDay(date);
    if (n < 2 || day <= DAILY_EPOCH) return ids[Math.floor(pick(day) * n)];
    let i = Math.floor(pick(DAILY_EPOCH) * n);
    for (let d = DAILY_EPOCH + 1; d <= day; d++) i = (i + 1 + Math.floor(pick(d) * (n - 1))) % n;
    return ids[i];
  };

  function dailyScene() {
    dailyKey = localDay(new Date());
    return WW.dailyScene();
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    W = embedded ? canvas.clientWidth : window.innerWidth;
    H = embedded ? canvas.clientHeight : window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    if (current) {
      current.env.dpr = dpr;
      current.scene.resize(W, H);
      current.scene.icons(shaped);
    }
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (paused || !current) return;
    const minStep = 1000 / fps - 2;
    if (last && now - last < minStep) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / fps;
    last = now;
    if (!light || now - lightAt > 15000) updateLight(now);
    const time = (now - t0) / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    current.scene.frame(dt, time);
    if (iconShape.clearLabels) drawLabelPatch();
    WW.applyLighting(ctx, W, H, light);
    // Lamps, windows and fairy lights are drawn on top of the darkened picture so they glow.
    if (current.scene.lights && light.level > 0.01) current.scene.lights(time, light.level);
  }

  // Soft edge of the cleared name areas, in points.
  const LABEL_FEATHER = 6;
  const LABEL_MARGIN = 4;

  /**
   * Covers the icon names with the scene's plain background, so that no scenery and nothing that
   * walks or drifts by lies under them. The mask has soft edges; it is combined with the ground
   * layer once and then drawn every frame.
   */
  function drawLabelPatch() {
    const ground = current.scene.ground && current.scene.ground();
    if (!ground || !icons.length) return;
    if (!labelPatch || labelPatch.ground !== ground.canvas || labelPatch.w !== W || labelPatch.h !== H || labelPatch.dpr !== dpr) {
      const layer = WW.layer(W, H, dpr);
      const c = layer.ctx;
      // The rectangles are drawn far off the canvas and only their blurred shadow is moved onto it:
      // a soft mask that works without canvas filters (older WKWebView).
      const off = W + H + 100;
      c.save();
      c.shadowColor = '#000';
      c.shadowBlur = LABEL_FEATHER * dpr;
      c.shadowOffsetX = off * dpr;
      c.fillStyle = '#000';
      for (const r of icons) {
        const l = WW.inflate(WW.labelOf(r), LABEL_MARGIN);
        c.beginPath();
        if (c.roundRect) c.roundRect(l.x - off, l.y, l.w, l.h, 8);
        else c.rect(l.x - off, l.y, l.w, l.h);
        c.fill();
      }
      c.restore();
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.drawImage(ground.canvas, 0, 0, layer.canvas.width, layer.canvas.height);
      c.restore();
      labelPatch = { canvas: layer.canvas, ground: ground.canvas, w: W, h: H, dpr };
    }
    ctx.drawImage(labelPatch.canvas, 0, 0, W, H);
  }

  function setScene(id) {
    requested = id;
    showScene(id === 'daily' ? dailyScene() : id);
  }

  function showScene(id) {
    if (!factories.has(id)) id = factories.keys().next().value;
    if (id === currentId) return;
    currentId = id;
    const env = { ctx, dpr, get w() { return W; }, get h() { return H; }, get light() { return light; } };
    const scene = factories.get(id)(env);
    current = { env, scene };
    scene.resize(W, H);
    scene.icons(shaped);
  }

  /** Icons as reported by the host; tiny or off-screen rectangles are dropped. */
  function setIcons(list) {
    const rect = (r) => ({ x: +r.x, y: +r.y, w: +r.w || +r.width, h: +r.h || +r.height });
    icons = (Array.isArray(list) ? list : [])
      .map((r) => {
        const out = rect(r);
        // The name's rectangle, when the host knows it (Windows reports icon and name together).
        if (r.label && r.label.w > 0 && r.label.h > 0) out.label = rect(r.label);
        return out;
      })
      .filter((r) => r.w > 4 && r.h > 4 && r.x + r.w > 0 && r.y + r.h > 0 && r.x < W + 1 && r.y < H + 1);
    reshape();
  }

  function reshape() {
    labelPatch = null;
    shaped = WW.shapeIcons(icons, iconShape);
    if (current) current.scene.icons(shaped);
  }

  /**
   * scale: size of the scenery around each icon (1 = as before, 0.5...2); merge: join close icons;
   * clearLabels: keep the icon names free of scenery.
   */
  function setIconShape({ scale = iconShape.scale, merge = iconShape.merge, clearLabels = iconShape.clearLabels } = {}) {
    const next = { scale: WW.clamp(+scale || 1, 0.5, 2), merge: !!merge, clearLabels: !!clearLabels };
    if (next.scale === iconShape.scale && next.merge === iconShape.merge && next.clearLabels === iconShape.clearLabels) return;
    iconShape = next;
    reshape();
  }

  root.WWWallpaper = {
    start(el, opts = {}) {
      canvas = el;
      ctx = canvas.getContext('2d');
      fps = opts.fps || 30;
      t0 = performance.now();
      embedded = !!opts.embedded;
      if (embedded && typeof ResizeObserver !== 'undefined') new ResizeObserver(() => resize()).observe(canvas);
      else window.addEventListener('resize', resize);
      resize();
      if (opts.time) timeMode = opts.time;
      if (opts.shape) setIconShape(opts.shape);
      updateLight(performance.now());
      setScene(opts.scene || 'ski');
      if (opts.icons) setIcons(opts.icons);
      requestAnimationFrame(loop);
    },
    /** A scene id, or 'daily' for a random scene that changes every day. */
    setScene,
    setIcons,
    setIconShape,
    setFps(v) { fps = WW.clamp(+v || 30, 5, 60); },
    /** 'auto' (follows the clock) or a fixed 'day', 'dawn', 'dusk', 'night'. */
    setTimeMode(mode) {
      timeMode = ['auto', 'day', 'dawn', 'dusk', 'night'].includes(mode) ? mode : 'auto';
      updateLight(performance.now());
    },
    /** Location for the sun position; lon null guesses it from the time zone. */
    setLocation(lat, lon = null) {
      place = { lat: +lat || 47, lon: lon == null ? null : +lon };
      updateLight(performance.now());
    },
    lighting: () => light,
    setPaused(v) { paused = !!v; last = 0; },
    scenes: () => WW.sceneIds(),
  };
})(typeof window !== 'undefined' ? window : globalThis);
