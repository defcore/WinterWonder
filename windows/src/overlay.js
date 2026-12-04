'use strict';
/* One overlay per display. Coordinates are local to the display, in DIP, y pointing down. */

const params = new URLSearchParams(location.search);
const DISPLAY = JSON.parse(params.get('display'));
const DEBUG_WINDOWS = params.get('debug') === '1';
const B = DISPLAY.bounds;
const W = B.width;
const H = B.height;
let GROUND_Y = DISPLAY.workArea.y + DISPLAY.workArea.height - B.y;
const COL = 3;
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let dpr = window.devicePixelRatio || 1;

function resize() {
  dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

const tr = (key, ...args) => window.WWI18N.t(S.lang || 'en', key, ...args);
const trList = (name) => window.WWI18N.list(S.lang || 'en', name);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fract = (x) => x - Math.floor(x);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// ------------------------------------------------------------------ state

let S = {};
let deco = { on: false, tool: 'bauble', baubleColor: 0, sticker: '⭐️', displayId: null };
let time = performance.now() / 1000;
let blizzardUntil = 0;
const isBlizzard = () => time < blizzardUntil;

// Advent calendar effects (end times in seconds).
const advent = { goldUntil: 0, giantUntil: 0, discoUntil: 0, starsUntil: 0, rainUntil: 0, rainEmojis: [], rainAcc: 0 };
const stars = [];
const lightMode = () => (time < advent.discoUntil ? 'disco' : S.lightMode);

const mouse = { x: -9999, y: -9999, vx: 0, vy: 0, rawX: -9999, rawY: -9999 };
let shovelKey = false;
let decoShovel = false;
let windows = [];            // front to back, local coordinates
let winIndex = new Map();
const goneIds = new Set();
const surfaces = new Map();  // key -> surface
let activeSurfaces = [];
let lastWindowUpdate = 0;
let wind = 0;

const particles = [];
const ornaments = [];
const lights = [];
const popups = [];
const fx = [];
const throws = [];
let lightDrag = null;

const ground = makeSurface('ground', true, 0, GROUND_Y, W);
surfaces.set('ground', ground);

const shovelActive = () => decoShovel || (!deco.on && shovelKey);
const maxPile = () => S.maxPile || 34;

// ------------------------------------------------------------------ sprites

const spriteCache = new Map();

function sprite(key, w, h, draw) {
  const k = `${key}@${dpr}`;
  let c = spriteCache.get(k);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = Math.ceil(w * dpr);
  c.height = Math.ceil(h * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  draw(g, w, h);
  spriteCache.set(k, c);
  return c;
}

const softDot = () => sprite('dot', 16, 16, (g) => {
  const gr = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.95)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 16, 16);
});

const goldDot = () => sprite('dot-gold', 16, 16, (g) => {
  const gr = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  gr.addColorStop(0, 'rgba(255,236,170,1)');
  gr.addColorStop(0.45, 'rgba(255,205,64,0.95)');
  gr.addColorStop(1, 'rgba(255,205,64,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 16, 16);
});

const crystal = () => crystalSprite('#ffffff', 'rgba(178,216,255,0.9)');
const goldCrystal = () => crystalSprite('#ffd04a', 'rgba(255,240,180,0.9)');

const crystalSprite = (color, glow) => sprite(`crystal-${color}`, 28, 28, (g) => {
  g.translate(14, 14);
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.shadowColor = glow;
  g.shadowBlur = 2;
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * Math.PI) / 3);
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(12, 0); g.stroke();
    g.lineWidth = 1.1;
    for (const [d, l] of [[5, 3.5], [8.5, 2.5]]) {
      g.beginPath();
      g.moveTo(d, 0); g.lineTo(d + l * 0.7, -l * 0.7);
      g.moveTo(d, 0); g.lineTo(d + l * 0.7, l * 0.7);
      g.stroke();
    }
    g.restore();
  }
});

function glowSprite(color) {
  return sprite(`glow-${color}`, 64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color);
    gr.addColorStop(0.18, withAlpha(color, 0.5));
    gr.addColorStop(0.5, withAlpha(color, 0.13));
    gr.addColorStop(1, withAlpha(color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
}

function withAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function shade(hex, f) {
  // f < 0 darkens towards black, f > 0 lightens towards white
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

const BAUBLE_COLORS = ['#dc1424', '#f2bd2e', '#c7ccd9', '#1f57db', '#14944c', '#8c2ec2'];

function baubleSprite(i) {
  const base = BAUBLE_COLORS[i % BAUBLE_COLORS.length];
  return sprite(`bauble${i}`, 30, 36, (g) => {
    const cx = 15, cy = 21, r = 14;
    const gr = g.createRadialGradient(cx - 5, cy - 5, 0, cx, cy, r);
    gr.addColorStop(0, shade(base, 0.55));
    gr.addColorStop(0.45, base);
    gr.addColorStop(1, shade(base, -0.55));
    g.fillStyle = gr;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.ellipse(cx - 6, cy - 6, 3, 2, -0.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d9b34d';
    g.fillRect(cx - 4, 3, 8, 5);
    g.strokeStyle = '#d9b34d';
    g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, 2.5, 2.2, 0, Math.PI * 2); g.stroke();
  });
}

function emojiSprite(e, size) {
  return sprite(`emoji-${e}-${size}`, size, size, (g) => {
    g.font = `${size * 0.8}px ${EMOJI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(e, size / 2, size / 2 + size * 0.04);
  });
}

const hatSprite = () => sprite('hat', 58, 50, (g) => {
  const red = '#d10f19';
  g.beginPath();
  g.moveTo(7, 40);
  g.bezierCurveTo(10, 16, 25, 2, 43, 7);
  g.bezierCurveTo(50, 14, 52, 28, 50, 40);
  g.closePath();
  const gr = g.createLinearGradient(0, 0, 58, 50);
  gr.addColorStop(0, shade(red, 0.3)); gr.addColorStop(0.6, red); gr.addColorStop(1, shade(red, -0.45));
  g.fillStyle = gr;
  g.fill();
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 2;
  g.shadowOffsetY = 1;
  g.fillStyle = '#fff';
  g.beginPath(); g.roundRect(3, 37, 52, 11, 5.5); g.fill();
  g.beginPath(); g.arc(44, 8, 6, 0, Math.PI * 2); g.fill();
});

const snowmanSprite = () => sprite('snowman', 64, 90, (g) => {
  const ball = (x, y, r) => {
    const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.55, '#fff'); gr.addColorStop(1, '#c5d7f5');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  g.strokeStyle = '#66401f'; g.lineWidth = 2; g.lineCap = 'round';
  g.beginPath();
  g.moveTo(21, 44); g.lineTo(5, 31); g.lineTo(2, 26); g.moveTo(7, 33); g.lineTo(3, 35);
  g.moveTo(43, 44); g.lineTo(58, 32); g.lineTo(62, 34); g.moveTo(56, 34); g.lineTo(58, 28);
  g.stroke();
  ball(32, 71, 18.5); ball(32, 45, 13.5); ball(32, 24, 10.5);
  g.fillStyle = '#cc1a26';
  g.fillRect(22.5, 31, 19, 5); g.fillRect(35, 34, 5, 12);
  g.fillStyle = '#1f1f1f';
  for (const y of [41, 47, 53]) { g.beginPath(); g.arc(32, y, 1.6, 0, Math.PI * 2); g.fill(); }
  for (let i = 0; i < 5; i++) {
    const a = 0.2 * Math.PI + (i / 4) * 0.6 * Math.PI;
    g.beginPath(); g.arc(32 + Math.cos(a) * 5, 25 + Math.sin(a) * 5, 0.8, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#ff7f1a';
  g.beginPath(); g.moveTo(32, 21.5); g.lineTo(46, 24); g.lineTo(32, 25); g.fill();
  g.fillStyle = '#191919';
  g.fillRect(21, 13, 22, 3.5); g.fillRect(25, 1, 14, 13);
  g.fillStyle = '#cc1a26';
  g.fillRect(25, 10, 14, 2.5);
});

const splatSprite = () => sprite('splat', 66, 66, (g) => {
  g.shadowColor = 'rgba(128,166,217,0.8)';
  g.shadowBlur = 3;
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(33, 33, 15, 13, 0, 0, Math.PI * 2); g.fill();
  let seed = 42;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (r() - 0.5) * 0.4, d = 13 + r() * 14, s = 2.5 + r() * 4.5;
    g.beginPath(); g.arc(33 + Math.cos(a) * d, 33 + Math.sin(a) * d, s, 0, Math.PI * 2); g.fill();
  }
  g.fillRect(28, 38, 5, 18);
  g.beginPath(); g.arc(30.5, 57, 3.5, 0, Math.PI * 2); g.fill();
});

const snowballSprite = () => sprite('snowball', 26, 26, (g) => {
  const gr = g.createRadialGradient(9, 9, 0, 13, 13, 13);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, '#b3cbf2');
  g.fillStyle = gr;
  g.beginPath(); g.arc(13, 13, 12.5, 0, Math.PI * 2); g.fill();
});

const smokeSprite = () => sprite('smoke', 16, 16, (g) => {
  const gr = g.createRadialGradient(8, 8, 0, 8, 8, 8);
  gr.addColorStop(0, 'rgba(140,140,140,1)');
  gr.addColorStop(0.45, 'rgba(140,140,140,0.9)');
  gr.addColorStop(1, 'rgba(140,140,140,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 16, 16);
});

/** Snowplow facing right, blade tip at the right edge; wheels are drawn separately at x 42 and 112. */
const plowTruckSprite = () => sprite('plowTruck', 170, 86, (g) => {
  g.translate(0, 86);
  g.scale(1, -1); // drawn in y-up coordinates, like the macOS texture
  const orange = '#f78712', darkOrange = '#c75c08', steel = '#383838', outline = '#472108';
  g.lineJoin = 'round';
  const fillPath = (path, color, stroke = true) => {
    g.fillStyle = color;
    g.fill(path);
    if (stroke) { g.strokeStyle = outline; g.lineWidth = 1.2; g.stroke(path); }
  };
  const rr = (x, y, w, h, r = 0) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };

  // Frame, push arms, rear bumper, exhaust pipe.
  fillPath(rr(14, 13, 134, 9, 2), steel, false);
  fillPath(rr(138, 14, 16, 5, 1), steel, false);
  fillPath(rr(138, 27, 14, 4, 1), steel, false);
  fillPath(rr(3, 16, 9, 9, 2), steel, false);
  fillPath(rr(96, 44, 4, 42, 1.5), '#8c8c8c');

  // Salt spreader body with warning stripes at the rear.
  const box = rr(8, 20, 88, 40, 4);
  fillPath(box, orange);
  g.save();
  g.clip(box);
  g.fillStyle = darkOrange; g.fillRect(8, 54, 88, 6);
  g.fillStyle = '#ffffff'; g.fillRect(8, 28, 88, 6);
  g.beginPath(); g.rect(8, 20, 14, 40); g.clip();
  g.fillStyle = '#d91a1a';
  g.beginPath();
  for (let sx = 0; sx < 30; sx += 10) { g.moveTo(sx, 20); g.lineTo(sx + 5, 20); g.lineTo(sx + 25, 60); g.lineTo(sx + 20, 60); g.closePath(); }
  g.fill();
  g.restore();

  // Snowflake emblem.
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(58, 44, 9, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2673d9'; g.lineWidth = 1.6; g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 2;
    g.moveTo(58 - Math.cos(a) * 6.5, 44 - Math.sin(a) * 6.5);
    g.lineTo(58 + Math.cos(a) * 6.5, 44 + Math.sin(a) * 6.5);
  }
  g.stroke();
  g.lineCap = 'butt';

  // Cab and hood.
  const cab = new Path2D();
  cab.moveTo(100, 20); cab.lineTo(146, 20); cab.lineTo(146, 40);
  cab.quadraticCurveTo(146, 46, 138, 46); cab.lineTo(138, 70);
  cab.quadraticCurveTo(138, 77, 131, 77); cab.lineTo(106, 77);
  cab.quadraticCurveTo(100, 77, 100, 71); cab.closePath();
  fillPath(cab, orange);

  // Window with a glare.
  const win = rr(111, 47, 24, 24, 3);
  fillPath(win, '#c7e8ff');
  g.save();
  g.clip(win);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath(); g.moveTo(126, 71); g.lineTo(132, 71); g.lineTo(118, 47); g.lineTo(112, 47); g.fill();
  g.restore();

  // Door seam, handle, headlight, beacon.
  g.strokeStyle = darkOrange; g.lineWidth = 1; g.strokeRect(106, 24, 30, 19);
  fillPath(rr(127, 37, 6, 2, 1), steel, false);
  fillPath(rr(143, 31, 4, 7, 1.5), '#fff5b3');
  fillPath(rr(112, 76, 16, 3, 1), steel, false);
  const dome = new Path2D(); dome.ellipse(120, 81.5, 6, 4.5, 0, 0, Math.PI * 2);
  fillPath(dome, '#ff9e0d');

  // Wheel arches.
  g.fillStyle = '#1a1a1a';
  for (const x of [42, 112]) { g.beginPath(); g.arc(x, 13, 16, 0, Math.PI * 2); g.fill(); }

  // Blade: curved yellow moldboard with black stripes and a steel cutting edge.
  const blade = new Path2D();
  blade.moveTo(150, 3); blade.lineTo(169, 3);
  blade.quadraticCurveTo(158, 20, 166, 44); blade.lineTo(154, 44);
  blade.quadraticCurveTo(147, 24, 150, 3); blade.closePath();
  fillPath(blade, '#ffcc1a', false);
  g.save();
  g.clip(blade);
  g.fillStyle = '#1a1a1a';
  g.beginPath();
  for (let y = -20; y < 50; y += 12) { g.moveTo(140, y); g.lineTo(172, y + 18); g.lineTo(172, y + 24); g.lineTo(140, y + 6); g.closePath(); }
  g.fill();
  g.restore();
  g.strokeStyle = outline; g.lineWidth = 1.2; g.stroke(blade);
  fillPath(rr(150, 0, 20, 4, 1), '#737373', false);
});

const plowWheelSprite = () => sprite('plowWheel', 26, 26, (g) => {
  g.fillStyle = '#1f1f1f'; g.beginPath(); g.arc(13, 13, 12.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#b3b3b3'; g.beginPath(); g.arc(13, 13, 7, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#595959';
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5;
    g.beginPath(); g.arc(13 + Math.cos(a) * 4.2, 13 + Math.sin(a) * 4.2, 1.3, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#f78712'; g.beginPath(); g.arc(13, 13, 1.8, 0, Math.PI * 2); g.fill();
});

// ------------------------------------------------------------------ surfaces (snow piles)

function makeSurface(key, isGround, x, y, w) {
  return {
    key, isGround, x, y, w, h: new Float32Array(Math.max(1, Math.ceil(w / COL))),
    spans: [[0, w]], visible: true, active: false, version: 0, spanVersion: 0,
    svx: 0, svy: 0, lastSign: 0, reversals: [], spillL: 0, spillR: 0, lastBump: 0,
    path: null, pathVersion: -1, pathSpanVersion: -1, pathTime: 0, corner: 0, fillsScreen: false,
  };
}

/**
 * How far a window's top edge lies below s.y at rel (x relative to s.x) because of its
 * rounded corners, so snow follows the curve instead of floating above it.
 */
function edgeDrop(s, rel) {
  const r = Math.min(s.corner || 0, s.w / 2);
  if (r <= 0) return 0;
  const d = rel < r ? r - rel : rel > s.w - r ? rel - (s.w - r) : 0;
  if (d <= 0) return 0;
  const c = Math.min(d, r);
  return r - Math.sqrt(Math.max(0, r * r - c * c));
}

/** Window top edge at column i, as a downward offset from s.y. */
const edgeY = (s, i) => edgeDrop(s, (i + 0.5) * COL);

// Snow depth on a window that fills the whole display (maximized or full screen). Its top edge
// then touches the top of the work area, so only a thin layer may lie there to keep a taskbar
// docked at the top readable.
const FULL_SCREEN_PILE = 3;

/** Whether a window (display-local DIP) covers this display's whole work area. */
function fillsScreen(w) {
  const wa = DISPLAY.workArea, tol = 24;
  const ax = wa.x - B.x, ay = wa.y - B.y;
  return w.x <= ax + tol && w.x + w.w >= ax + wa.width - tol
    && w.y <= ay + tol && w.y + w.h >= ay + wa.height - tol;
}

/** Highest snow allowed on a surface: deeper on the ground, thin on windows that fill the display. */
function pileCap(s) {
  if (s.isGround) return maxPile() * 1.4;
  return s.fillsScreen ? Math.min(maxPile(), FULL_SCREEN_PILE) : maxPile();
}

function enabled(s) {
  return s.visible && (s.isGround ? S.pileOnGround : S.pileOnWindows);
}

function inSpans(s, rel) {
  if (s.isGround) return true;
  for (const sp of s.spans) if (rel >= sp[0] && rel <= sp[1]) return true;
  return false;
}

function emitClump(x, y, vx, vy, size) {
  if (particles.length > 2200) return;
  particles.push({ x, y, vx, vy, size, clump: true, phase: 0, sway: 0, spin: 0, rot: 0, px: 0, py: 0 });
}

function shed(s, fraction, vx, vy, maxClumps) {
  if (!s.active) return;
  let acc = 0, budget = maxClumps;
  const step = Math.max(1, Math.floor(s.h.length / Math.max(1, maxClumps)));
  for (let i = 0; i < s.h.length; i++) {
    const take = s.h[i] * fraction;
    s.h[i] -= take;
    acc += take;
    if (acc > 3 && budget > 0 && i % step === 0) {
      const x = s.x + (i + 0.5) * COL;
      if (inSpans(s, x - s.x)) {
        emitClump(x, s.y + edgeY(s, i) - s.h[i] - 2, vx * 0.5 + rnd(-70, 70), Math.min(0, vy * 0.4) - rnd(30, 220), Math.min(7, 2 + acc * 0.25));
        budget--;
      }
      acc = 0;
    }
  }
  s.version++;
}

function updateSurfaceFrame(s, w, dt) {
  if (Math.abs(w.w - s.w) > 0.5) {
    const n = Math.max(1, Math.ceil(w.w / COL));
    const shift = Math.round((w.x - s.x) / COL);
    const nh = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const k = j + shift;
      if (k >= 0 && k < s.h.length) nh[j] = s.h[k];
    }
    let acc = 0;
    for (let k = 0; k < s.h.length; k++) {
      const j = k - shift;
      if (j < 0 || j >= n) {
        acc += s.h[k];
        if (acc > 4) { emitClump(s.x + k * COL, s.y - s.h[k], rnd(-40, 40), -rnd(0, 60), rnd(2.5, 4.5)); acc = 0; }
      }
    }
    s.h = nh;
    s.version++;
  }
  const dx = w.x - s.x, dy = w.y - s.y;
  let vx = dx / dt, vy = dy / dt;
  if (Math.abs(dx) > 1500 || Math.abs(dy) > 1500) { vx = 0; vy = 0; }
  s.svx = s.svx * 0.55 + vx * 0.45;
  s.svy = s.svy * 0.55 + vy * 0.45;
  s.x = w.x; s.y = w.y; s.w = w.w;
  if (s.corner !== w.corner) { s.corner = w.corner; s.version++; }
  if (!S.shakeOff || !s.active) return;
  const axis = Math.abs(s.svx) >= Math.abs(s.svy) ? s.svx : s.svy;
  const sign = axis > 350 ? 1 : axis < -350 ? -1 : 0;
  if (sign !== 0 && sign !== s.lastSign) {
    if (s.lastSign !== 0) s.reversals.push(time);
    s.lastSign = sign;
  }
  s.reversals = s.reversals.filter((t) => time - t < 0.9);
  if (s.reversals.length >= 2) shed(s, 0.16, s.svx, s.svy, 25);
  else if (Math.hypot(s.svx, s.svy) > 2600) shed(s, 0.03, s.svx, s.svy, 6);
}

function subtractSpan(spans, a, b) {
  const out = [];
  for (const sp of spans) {
    if (b <= sp[0] || a >= sp[1]) { out.push(sp); continue; }
    if (a - sp[0] > 4) out.push([sp[0], a]);
    if (sp[1] - b > 4) out.push([b, sp[1]]);
  }
  return out;
}

function updateWindows(list, gone) {
  const now = performance.now() / 1000;
  const dt = lastWindowUpdate ? clamp(now - lastWindowUpdate, 0.005, 0.2) : 1 / 30;
  lastWindowUpdate = now;
  for (const id of gone) goneIds.add(id);
  if (goneIds.size > 1000) goneIds.clear();

  windows = list.map((r) => ({ id: r.id, x: r.x - B.x, y: r.y - B.y, w: r.width, h: r.height, corner: r.corner || 0 }));
  winIndex = new Map(windows.map((w, i) => [w.id, i]));
  const seen = new Set();
  for (const w of windows) {
    seen.add(w.id);
    const s = surfaces.get(w.id);
    if (s) {
      updateSurfaceFrame(s, w, dt);
      s.visible = true;
      s.fillsScreen = fillsScreen(w);
    } else {
      const s = makeSurface(w.id, false, w.x, w.y, w.w);
      s.corner = w.corner;
      s.fillsScreen = fillsScreen(w);
      surfaces.set(w.id, s);
    }
  }
  for (const [key, s] of surfaces) {
    if (s.isGround || seen.has(key)) continue;
    if (s.visible) s.visible = false;
    if (goneIds.has(key)) {
      shed(s, 1, 0, 0, 120);
      surfaces.delete(key);
    }
  }
  // Visible parts of each top edge.
  windows.forEach((w, idx) => {
    const s = surfaces.get(w.id);
    let spans = [[0, w.w]];
    for (let j = 0; j < idx && spans.length; j++) {
      const f = windows[j];
      if (f.y <= w.y + 2 && f.y + f.h >= w.y - 12) spans = subtractSpan(spans, f.x - w.x, f.x + f.w - w.x);
    }
    const key = spans.map((sp) => `${sp[0] | 0}-${sp[1] | 0}`).join(',');
    if (key !== s.spanKey) { s.spanKey = key; s.spans = spans; s.spanVersion++; }
  });
}

function relax(s, dt) {
  const h = s.h, n = h.length;
  if (n < 2) return;
  const cap = pileCap(s);
  const repose = 1.3;
  const melt = (S.melt || 0) * 0.06 * dt;
  let maxH = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n - 1; i++) {
      const d = h[i] - h[i + 1];
      if (d > repose) { const m = (d - repose) * 0.25; h[i] -= m; h[i + 1] += m; } else if (d < -repose) { const m = (-d - repose) * 0.25; h[i] += m; h[i + 1] -= m; }
    }
  }
  if (!s.isGround) {
    if (h[0] > 2) { const m = (h[0] - 2) * 0.3; h[0] -= m; s.spillL += m; }
    if (h[n - 1] > 2) { const m = (h[n - 1] - 2) * 0.3; h[n - 1] -= m; s.spillR += m; }
  }
  for (let i = 0; i < n; i++) {
    let v = h[i];
    if (v > cap) v = cap;
    if (melt > 0 && v > 0) v = Math.max(0, v - melt);
    h[i] = v;
    if (v > maxH) maxH = v;
  }
  if (s.spillL > 5) { emitClump(s.x - 2, s.y + s.corner * 0.6 - 2, rnd(-50, -10), -rnd(0, 30), rnd(2.5, 4)); s.spillL = 0; }
  if (s.spillR > 5) { emitClump(s.x + s.w + 2, s.y + s.corner * 0.6 - 2, rnd(10, 50), -rnd(0, 30), rnd(2.5, 4)); s.spillR = 0; }
  if (maxH < 0.01) s.active = false;
  if (time - s.lastBump > 0.15) { s.lastBump = time; s.version++; }
}

/** Highest snow surface crossed by something moving down from y0 to y1 at x. */
function landing(x, y0, y1, any = false) {
  let best = null, bestTop = Infinity;
  const list = any ? [...surfaces.values()].filter((s) => s.visible) : activeSurfaces;
  for (const s of list) {
    if (x < s.x || x >= s.x + s.w) continue;
    const rel = x - s.x;
    if (!s.isGround && !inSpans(s, rel)) continue;
    const i = Math.min(s.h.length - 1, (rel / COL) | 0);
    const top = s.y + edgeY(s, i) - s.h[i];
    if (y0 <= top + 1.5 && y1 >= top && top < bestTop) { best = s; bestTop = top; }
  }
  return best ? { s: best, top: bestTop } : null;
}

function addSnow(s, x, amount) {
  const n = s.h.length;
  const i = ((x - s.x) / COL) | 0;
  const cap = pileCap(s);
  const kernel = [[-2, 0.1], [-1, 0.2], [0, 0.4], [1, 0.2], [2, 0.1]];
  for (const [k, w] of kernel) {
    const j = i + k;
    if (j >= 0 && j < n) s.h[j] = Math.min(cap, s.h[j] + amount * w);
  }
  s.active = true;
  s.version++;
}

function applyShovel() {
  if (!shovelActive()) return;
  const r = 26, px = mouse.x, py = mouse.y;
  let budget = 30;
  for (const s of activeSurfaces) {
    if (!s.active || px + r < s.x || px - r > s.x + s.w) continue;
    if (py > s.y + r || py < s.y - maxPile() * 1.4 - r) continue;
    const n = s.h.length;
    const i0 = Math.max(0, ((px - r - s.x) / COL) | 0), i1 = Math.min(n - 1, ((px + r - s.x) / COL) | 0);
    let acc = 0, changed = false;
    for (let i = i0; i <= i1; i++) {
      const cx = s.x + (i + 0.5) * COL;
      if (!inSpans(s, cx - s.x)) continue;
      const half = Math.sqrt(Math.max(0, r * r - (cx - px) ** 2));
      const edge = edgeY(s, i);
      const limit = Math.max(0, s.y + edge - (py + half));
      if (s.h[i] > limit) {
        acc += s.h[i] - limit;
        s.h[i] = limit;
        changed = true;
        if (acc > 2.5 && budget > 0) {
          const up = Math.max(140, Math.abs(mouse.vx) * 0.25) + rnd(0, 160) + Math.max(0, -mouse.vy * 0.3);
          emitClump(cx, s.y + edge - limit - 3, mouse.vx * 0.55 + rnd(-60, 60), -up, Math.min(7, 2 + acc * 0.35));
          acc = 0;
          budget--;
        }
      }
    }
    if (changed) s.version++;
  }
}

function consumeSnow(x, y, radius) {
  for (const s of activeSurfaces) {
    if (!s.active || x + radius < s.x || x - radius > s.x + s.w || Math.abs(y - s.y) > maxPile() * 1.4 + 20) continue;
    for (let i = 0; i < s.h.length; i++) {
      const d = Math.abs(s.x + (i + 0.5) * COL - x);
      if (d < radius) s.h[i] -= s.h[i] * 0.75 * (1 - d / radius);
    }
    s.version++;
  }
}

function clearSnow() {
  for (const s of surfaces.values()) { s.h.fill(0); s.active = false; s.version++; }
  particles.length = 0;
}

// ------------------------------------------------------------------ particles

let spawnAcc = 0;
// Intensity from Claude usage or system load (sent by the main process every 2 s); null: use the setting.
let driveIntensity = null;
window.ww.on('drive', (v) => { driveIntensity = v; });

function spawnFlakes(dt) {
  const blizzard = isBlizzard();
  if (!S.snowEnabled && !blizzard) return;
  let rate = Math.pow(driveIntensity ?? S.intensity, 1.3) * 170 * (W / 1440);
  if (blizzard) rate = Math.max(rate, 60) * 3.5;
  spawnAcc += rate * dt;
  while (spawnAcc >= 1) {
    spawnAcc -= 1;
    if (particles.length > 1800) { spawnAcc = 0; break; }
    const base = (1.5 + Math.pow(Math.random(), 2.2) * 5.5) * (S.flakeSize || 1);
    const fall = (26 + base * 11) * (blizzard ? 1.7 : 1);
    const size = base * (time < advent.giantUntil ? 2.6 : 1);
    particles.push({
      x: rnd(-150, W + 150) - wind * 4, y: -12, vx: wind * 0.5, vy: fall, size, clump: false, gold: time < advent.goldUntil,
      phase: rnd(0, 100), sway: rnd(6, 22), spin: rnd(-1.5, 1.5), rot: rnd(0, Math.PI), px: 0, py: 0,
    });
  }
}

function updateParticles(dt) {
  const mSpeed = Math.hypot(mouse.vx, mouse.vy);
  const mouseWind = S.mouseWind && mSpeed > 80;
  const acc = S.accumulation || 1;
  const decay = Math.exp(-2.5 * dt);
  // Windows (front to back) act as obstacles when snow has to stay outside them.
  const obstacles = S.outsideWindows ? windows.filter((w) => w.x < W + 60 && w.x + w.w > -60 && w.y < H + 60 && w.y + w.h > -60) : [];
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (p.clump) {
      p.vy += 900 * dt;
      p.vx += (wind * 0.3 - p.vx) * 0.3 * dt;
    } else {
      const target = wind * (0.45 + p.size * 0.08) + Math.sin(time * 0.9 + p.phase) * p.sway;
      p.vx += (target - p.vx) * Math.min(1, 2 * dt);
    }
    if (mouseWind) {
      const d = dist(p.x, p.y, mouse.x, mouse.y);
      if (d < 130) {
        const f = (1 - d / 130) * 7 * dt;
        p.px += mouse.vx * f;
        p.py += mouse.vy * f;
      }
    }
    p.px = clamp(p.px * decay, -700, 700);
    p.py = clamp(p.py * decay, -700, 700);
    const x0 = p.x, y0 = p.y;
    const vy = p.vy + p.py * 0.6;
    p.x += (p.vx + p.px) * dt;
    p.y += vy * dt;
    if (vy > 0) {
      const hit = landing(p.x, y0, p.y);
      if (hit) {
        if (!p.emoji) addSnow(hit.s, p.x, p.size * (p.clump ? 1.1 : 0.25) * acc);
        particles[i] = particles[particles.length - 1];
        particles.pop();
        continue;
      }
    }
    if ((obstacles.length && !keepOutside(p, x0, y0, obstacles)) || p.y > H + 20 || (p.clump && (p.x < -300 || p.x > W + 300))) {
      particles[i] = particles[particles.length - 1];
      particles.pop();
      continue;
    }
    if (!p.clump) {
      if (p.x < -220) p.x += W + 440; else if (p.x > W + 220) p.x -= W + 440;
      p.rot += p.spin * dt;
    }
  }
}

const insideAny = (list, x, y) => list.find((w) => x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h);

/**
 * Keeps a particle out of windows: it bounces off a window side or bottom. Returns false when the particle
 * has to go (it came in from the top without landing, or a window moved over it).
 */
function keepOutside(p, x0, y0, list) {
  const w = insideAny(list, p.x, p.y);
  if (!w) return true;
  const gap = p.size * 0.6 + 0.5;
  if (y0 <= w.y) return false;
  if (x0 <= w.x) {
    p.x = w.x - gap; p.vx = -Math.abs(p.vx) * 0.3; p.px = Math.min(0, p.px);
  } else if (x0 >= w.x + w.w) {
    p.x = w.x + w.w + gap; p.vx = Math.abs(p.vx) * 0.3; p.px = Math.max(0, p.px);
  } else if (y0 >= w.y + w.h) {
    p.y = w.y + w.h + gap; p.py = Math.max(0, p.py);
    if (p.clump) p.vy = Math.abs(p.vy) * 0.3; // flakes keep their constant fall speed
  } else {
    return false;
  }
  // Pushed back onto another window (two windows touching): let it go.
  return !insideAny(list, p.x, p.y);
}

// ------------------------------------------------------------------ decorations

let nextId = 1;

function resolve(a) {
  if (a.wid == null) return { x: a.ox, y: a.oy };
  const i = winIndex.get(a.wid);
  if (i !== undefined) {
    const w = windows[i];
    return { x: (a.fromRight ? w.x + w.w : w.x) + a.ox, y: w.y + a.oy };
  }
  return goneIds.has(a.wid) ? 'gone' : 'hidden';
}

function isPointVisible(x, y, wid) {
  const idx = winIndex.get(wid);
  if (idx === undefined) return false;
  for (let j = 0; j < idx; j++) {
    const f = windows[j];
    if (x > f.x + 2 && x < f.x + f.w - 2 && y > f.y + 2 && y < f.y + f.h - 2) return false;
  }
  return true;
}

function frontWindowAt(x, y, margin = 0) {
  return windows.find((w) => x >= w.x - margin && x <= w.x + w.w + margin && y >= w.y - margin && y <= w.y + w.h + margin);
}

function anchorAt(x, y, snapTop) {
  const w = frontWindowAt(x, y, 6);
  if (w) {
    let oy = y - w.y;
    if (snapTop && oy < 28) oy = 0;
    return { wid: w.id, ox: x - w.x, oy: Math.max(0, oy), fromRight: false };
  }
  return { wid: null, ox: x, oy: y, fromRight: false };
}

const hanging = (o) => o.kind === 'bauble' || o.kind === 'sticker';
const hangLength = (o) => (o.kind === 'bauble' ? 40 : o.kind === 'sticker' ? 28 : 30);

function hitPoint(o) {
  if (hanging(o)) {
    const l = hangLength(o);
    return { x: o.x - l * Math.sin(o.angle), y: o.y + l * Math.cos(o.angle) };
  }
  if (o.kind === 'snowman') return { x: o.x, y: o.y - 36 };
  if (o.kind === 'hat' || o.kind === 'gift') return { x: o.x, y: o.y - 16 };
  return { x: o.x, y: o.y };
}

function makeOrnament(kind, extra = {}) {
  return {
    id: nextId++, kind, anchor: null, x: 0, y: 0, visible: true, angle: 0, angVel: 0, tilt: 0,
    prev: null, prevVx: 0, prevVy: 0, vx: 0, vy: 0, ttl: null, age: 0, autoHat: null, dead: false, ...extra,
  };
}

function updateOrnament(o, dt) {
  o.age += dt;
  if (o.ttl != null && o.age > o.ttl) { o.dead = true; return; }
  if (!o.anchor) { updateFalling(o, dt); return; }
  const p = resolve(o.anchor);
  if (p === 'gone') {
    o.anchor = null;
    o.visible = true;
    o.vx = rnd(-60, 60);
    o.vy = -rnd(20, 120);
    o.angVel = rnd(-4, 4);
    if (o.autoHat != null) o.ttl = o.age + 6;
    return;
  }
  if (p === 'hidden') { o.visible = false; o.prev = null; return; }
  if (o.kind === 'splat') o.anchor.oy += 3 * dt;
  o.visible = o.anchor.wid == null || isPointVisible(p.x, p.y + 4, o.anchor.wid);
  let ax = 0, ay = 0;
  if (o.prev) {
    const vx = (p.x - o.prev.x) / dt, vy = (p.y - o.prev.y) / dt;
    if (dist(p.x, p.y, o.prev.x, o.prev.y) > 300) { o.prevVx = 0; o.prevVy = 0; } else {
      ax = (vx - o.prevVx) / dt; ay = (vy - o.prevVy) / dt;
      o.prevVx = vx; o.prevVy = vy;
    }
  }
  o.prev = { x: p.x, y: p.y };
  o.x = p.x; o.y = p.y;
  if (hanging(o)) swing(o, clamp(ax, -30000, 30000), clamp(ay, -30000, 30000), dt);
}

function swing(o, ax, ay, dt) {
  const l = hangLength(o);
  const g = Math.max(300, 2000 - ay);
  const hp = hitPoint(o);
  if (o.visible && dist(mouse.x, mouse.y, hp.x, hp.y) < 24 && Math.abs(mouse.vx) > 120) {
    o.angVel -= clamp(mouse.vx * 0.0016, -1.2, 1.2);
  }
  const acc = -(g / l) * Math.sin(o.angle) + (ax / l) * Math.cos(o.angle) - 1.6 * o.angVel;
  o.angVel += acc * dt;
  o.angle = clamp(o.angle + o.angVel * dt, -1.5, 1.5);
}

function updateFalling(o, dt) {
  o.vy += 1300 * dt;
  o.angle += o.angVel * dt;
  const y0 = o.y;
  o.x += o.vx * dt;
  o.y += o.vy * dt;
  if (o.vy > 0) {
    const hit = landing(o.x, y0, o.y, true);
    if (hit) {
      const s = hit.s;
      o.anchor = s.isGround ? { wid: null, ox: o.x, oy: s.y - 1 } : { wid: s.key, ox: o.x - s.x, oy: 0 };
      o.vx = o.vy = o.angle = o.angVel = 0;
      o.prev = null;
      if (o.kind === 'debris') o.ttl = o.age + 3;
      if (o.kind === 'gift') burst(o.x, o.y, 'snow', 10);
      return;
    }
  }
  if (o.y > H + 150) o.dead = true;
}

function syncAutoHats() {
  if (!S.windowHats) {
    for (const o of ornaments) if (o.autoHat != null && o.anchor) o.dead = true;
    return;
  }
  const hatted = new Set(ornaments.filter((o) => o.autoHat != null).map((o) => o.autoHat));
  for (const w of windows) {
    const cx = w.x + w.w - 60;
    if (w.w < 220 || hatted.has(w.id) || cx < 0 || cx > W || w.y < 0 || w.y > H) continue;
    const o = makeOrnament('hat', { autoHat: w.id, tilt: 0.32 });
    o.anchor = { wid: w.id, ox: -Math.min(80, w.w * 0.2), oy: 7, fromRight: true };
    ornaments.push(o);
  }
}

function place(kind, x, y, extra = {}) {
  const a = anchorAt(x, y, true);
  if (kind === 'snowman') {
    if (a.wid == null && GROUND_Y - y < maxPile() * 1.4 + 40) {
      a.oy = GROUND_Y + 1;
      consumeSnow(x, GROUND_Y, 40);
    } else if (a.wid != null && a.oy === 0) {
      consumeSnow(x, y, 40);
    }
  }
  const o = makeOrnament(kind, extra);
  o.anchor = a;
  const p = resolve(a);
  if (typeof p === 'object') { o.x = p.x; o.y = p.y; }
  if (kind === 'hat') o.tilt = rnd(-0.35, 0.35);
  if (hanging(o)) o.angVel = rnd(-2, 2);
  ornaments.push(o);
  const hp = hitPoint(o);
  burst(hp.x, hp.y, 'sparkle', 8);
}

function addSplat(x, y) {
  const o = makeOrnament('splat', { ttl: 9, tilt: rnd(-0.6, 0.6) });
  o.anchor = anchorAt(x, y, false);
  o.x = x; o.y = y;
  ornaments.push(o);
  burst(x, y, 'snow', 22);
  for (const orn of ornaments) {
    if (!hanging(orn)) continue;
    const hp = hitPoint(orn);
    if (dist(hp.x, hp.y, x, y) < 90) orn.angVel += (hp.x > x ? -1 : 1) * rnd(2, 5);
  }
  sound('pop');
}

function dropGift(x, y, vx) {
  const gifts = ornaments.filter((o) => o.kind === 'gift' && !o.dead);
  if (gifts.length >= 12) gifts[0].dead = true;
  ornaments.push(makeOrnament('gift', { x, y, vx, vy: -40, angVel: rnd(-3, 3) }));
}


function giftAt(x, y) {
  return ornaments.find((o) => o.kind === 'gift' && o.anchor && o.visible && !o.dead && dist(hitPoint(o).x, hitPoint(o).y, x, y) < 26);
}

function openGift(o) {
  o.dead = true;
  const hp = hitPoint(o);
  burst(hp.x, hp.y, 'confetti', 50);
  const msgs = trList('gifts');
  say(msgs[(Math.random() * msgs.length) | 0], o.x, o.y - 60, 5);
  sound('pop');
}

function erase(x, y) {
  let best = null, bestD = 30;
  for (const o of ornaments) {
    if (!o.visible || o.dead) continue;
    const hp = hitPoint(o);
    const d = dist(hp.x, hp.y, x, y);
    if (d < bestD) { best = o; bestD = d; }
  }
  if (best) {
    if (best.autoHat != null) {
      best.anchor = null;
      best.vx = rnd(-120, 120); best.vy = -200; best.angVel = rnd(-6, 6); best.ttl = best.age + 4;
    } else {
      best.dead = true;
    }
    const hp = hitPoint(best);
    burst(hp.x, hp.y, 'sparkle', 10);
    return;
  }
  for (const l of lights) {
    if (!l.visible) continue;
    for (let k = 0; k <= 40; k++) {
      const p = lightPoint(l, k / 40);
      if (dist(p.x, p.y, x, y) < 16) { breakString(l); return; }
    }
  }
}

function say(text, x, y, ttl = 3) {
  popups.push({ text, x, y, age: 0, ttl });
}

// ------------------------------------------------------------------ saving

// Placed decorations and light strings are reported to the main process, which saves them and hands
// them back after a restart. Desktop points travel in global coordinates, window points relative to the window.

const SAVED_KINDS = new Set(['bauble', 'sticker', 'hat', 'snowman']);
const toSaved = (a) => (a.wid == null
  ? { wid: null, x: a.ox + B.x, y: a.oy + B.y }
  : { wid: a.wid, x: a.ox, y: a.oy, fromRight: !!a.fromRight });
const fromSaved = (a) => (a.wid == null
  ? { wid: null, ox: a.x - B.x, oy: a.y - B.y, fromRight: false }
  : { wid: a.wid, ox: a.x, oy: a.y, fromRight: !!a.fromRight });

function savedDecorations() {
  const out = { ornaments: [], lights: [] };
  for (const o of ornaments) {
    if (o.dead || !o.anchor || o.autoHat != null || !SAVED_KINDS.has(o.kind)) continue;
    const s = { kind: o.kind, anchor: toSaved(o.anchor) };
    if (o.kind === 'bauble') s.color = o.color;
    if (o.kind === 'sticker') s.emoji = o.emoji;
    if (o.kind === 'hat') s.tilt = o.tilt;
    out.ornaments.push(s);
  }
  for (const l of lights) {
    if (!l.dead) out.lights.push({ a: toSaved(l.a), b: toSaved(l.b), length: l.rest, seed: l.seed });
  }
  return out;
}

let lastSavedSig = null;
function reportDecorations() {
  const data = savedDecorations();
  const sig = JSON.stringify(data);
  if (sig === lastSavedSig) return;
  lastSavedSig = sig;
  window.ww.send('deco:save', { displayId: DISPLAY.id, data });
}

function restoreDecorations(b) {
  const at = (a) => {
    const p = resolve(a);
    return typeof p === 'object' ? p : { x: a.ox, y: a.oy };
  };
  for (const s of b.ornaments || []) {
    if (!SAVED_KINDS.has(s.kind) || !s.anchor) continue;
    const o = makeOrnament(s.kind, { color: s.color || 0, emoji: s.emoji || '⭐️', tilt: s.tilt || 0 });
    o.anchor = fromSaved(s.anchor);
    const p = at(o.anchor);
    o.x = p.x; o.y = p.y;
    ornaments.push(o);
  }
  for (const s of b.lights || []) {
    if (!s.a || !s.b) continue;
    const a = fromSaved(s.a), bb = fromSaved(s.b);
    const pa = at(a), pb = at(bb);
    const d = dist(pa.x, pa.y, pb.x, pb.y);
    const rest = Math.max(40, s.length || d * 1.12);
    lights.push({
      id: nextId++, a, b: bb, pa, pb, rest, bulbs: Math.max(2, Math.floor(rest / 24)), seed: s.seed | 0,
      sag: d < rest ? Math.sqrt((3 * d * (rest - d)) / 8) : 0, sagVel: 0, visible: true, prevMid: null, prevMidVy: 0, dead: false,
    });
  }
}

// ------------------------------------------------------------------ light strings

const PALETTES = {
  classic: ['#ff2626', '#1ae64d', '#ffcc33', '#3380ff'],
  warm: ['#ffd98c', '#ffc773'],
  rainbow: ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#30b0c7', '#007aff', '#af52de', '#ff2d55'],
  ice: ['#99d9ff', '#ffffff', '#4d99ff'],
};

function addLights(a, pa, b, pb) {
  const d = dist(pa.x, pa.y, pb.x, pb.y);
  const rest = Math.max(40, d * 1.12);
  lights.push({
    id: nextId++, a, b, pa, pb, rest, bulbs: Math.max(2, Math.floor(rest / 24)), seed: (Math.random() * 10000) | 0,
    sag: Math.sqrt((3 * d * (rest - d)) / 8), sagVel: 0, visible: true, prevMid: null, prevMidVy: 0, dead: false,
  });
  burst(pa.x, pa.y, 'sparkle', 6);
  burst(pb.x, pb.y, 'sparkle', 6);
}

function lightPoint(l, t) {
  return { x: l.pa.x + (l.pb.x - l.pa.x) * t, y: l.pa.y + (l.pb.y - l.pa.y) * t + 4 * l.sag * t * (1 - t) };
}

function lightAngle(l, t) {
  return Math.atan2(l.pb.y - l.pa.y + 4 * l.sag * (1 - 2 * t), l.pb.x - l.pa.x);
}

function updateLight(l, dt) {
  const ra = resolve(l.a), rb = resolve(l.b);
  if (ra === 'gone' || rb === 'gone') { breakString(l); return; }
  if (ra === 'hidden' || rb === 'hidden') { l.visible = false; l.prevMid = null; return; }
  l.visible = true;
  l.pa = ra; l.pb = rb;
  const d = dist(ra.x, ra.y, rb.x, rb.y);
  if (d > l.rest * 1.6) { breakString(l); return; }
  const target = d < l.rest ? Math.sqrt((3 * d * (l.rest - d)) / 8) : 0;
  const mid = { x: (ra.x + rb.x) / 2, y: (ra.y + rb.y) / 2 };
  if (l.prevMid) {
    const vy = (mid.y - l.prevMid.y) / dt;
    if (dist(mid.x, mid.y, l.prevMid.x, l.prevMid.y) < 300) l.sagVel -= clamp((vy - l.prevMidVy) / dt, -4000, 4000) * dt * 0.35;
    l.prevMidVy = vy;
  }
  l.prevMid = mid;
  l.sagVel += (target - l.sag) * 70 * dt;
  l.sagVel *= Math.exp(-2.5 * dt);
  l.sag = Math.max(-target * 0.3, l.sag + l.sagVel * dt);
}

function breakString(l) {
  if (l.dead) return;
  l.dead = true;
  const n = Math.min(l.bulbs, 30);
  for (let i = 0; i < n; i++) {
    const p = lightPoint(l, (i + 0.5) / n);
    ornaments.push(makeOrnament('debris', { x: p.x, y: p.y, vx: rnd(-90, 90), vy: -rnd(0, 160), angVel: rnd(-8, 8), ttl: 6, color: i + l.seed }));
  }
  const m = lightPoint(l, 0.5);
  burst(m.x, m.y, 'sparkle', 24);
  sound('glass');
}

function bulbBrightness(l, i, n, t) {
  const fi = i;
  switch (lightMode()) {
    case 'steady': return 0.95 + 0.05 * Math.sin(t * 7 + fi);
    case 'chase': return fract(fi / 3 - t * 0.9) < 0.34 ? 1 : 0.12;
    case 'pulse': return 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(t * 2));
    case 'disco': return Math.sin(t * 9 + fi * 2.3) > -0.2 ? 1 : 0.2;
    case 'broken': {
      if (fract(t * 0.05 + l.seed * 0.013) > 0.93) return Math.sin(t * 60) > 0.6 ? 0.5 : 0.04;
      if (i === l.seed % n) return Math.sin(t * 47 + Math.sin(t * 13) * 5) > 0.3 ? 1 : 0.05;
      return 0.92;
    }
    default: {
      const k = 0.6 + fract(Math.sin(fi * 12.9898 + l.seed) * 43758.5453) * 1.1;
      return 0.3 + 0.7 * Math.max(0, Math.sin(t * 2.4 * k + fi * 1.7));
    }
  }
}

function hueColor(h) {
  // Quantized to 24 hues so the glow sprite cache stays small.
  const q = Math.round(fract(h) * 24) / 24;
  const i = Math.floor(q * 6) % 6, f = q * 6 - Math.floor(q * 6);
  const rgb = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][i];
  return '#' + rgb.map((v) => Math.round(255 * (1 - 0.9 * (1 - v))).toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------ Santa

let santa = null;
let nextSanta = 0;
let lastSantaMode = null;

function scheduleSanta() {
  const mean = S.santa === 'often' ? 180 : S.santa === 'rare' ? 900 : 0;
  nextSanta = mean && DISPLAY.primary ? time + mean * rnd(0.5, 1.5) : 0;
}

function callSanta() {
  const dir = Math.random() < 0.5 ? 1 : -1;
  const speed = 280;
  const duration = (W + 560) / speed;
  const gifts = [];
  for (let i = 0, n = 1 + ((Math.random() * 2) | 0); i < n; i++) gifts.push(duration * rnd(0.25, 0.75));
  gifts.sort((a, b) => a - b);
  santa = {
    start: time, dir, speed, duration, gifts, startX: dir > 0 ? -280 : W + 280, y: H * rnd(0.25, 0.5),
    bubbleAt: duration * 0.3, line: trList('santaLines')[(Math.random() * 9) | 0] || 'Ho ho ho!', x: 0, cy: 0,
  };
  if (S.sounds) speak(tr('speech.santa'));
}

function updateSanta() {
  if (S.santa !== lastSantaMode) { lastSantaMode = S.santa; scheduleSanta(); }
  if (!santa && nextSanta && time >= nextSanta) callSanta();
  if (!santa) return;
  const t = time - santa.start;
  santa.x = santa.startX + santa.dir * santa.speed * t;
  santa.cy = santa.y - 26 * Math.sin(t * 1.6) - t * 6;
  if (santa.gifts.length && t >= santa.gifts[0]) {
    santa.gifts.shift();
    dropGift(santa.x - santa.dir * 20, santa.cy + 10, santa.dir * santa.speed * 0.35);
  }
  if (t > santa.duration) { santa = null; scheduleSanta(); }
}

// ------------------------------------------------------------------ snowplow
// Drives along the ground now and then: the blade scrapes the ground clean and pushes most of the
// snow ahead as a berm that leaves the screen with the truck; the rest is thrown up as spray.

const PLOW_LEN = 170;
const PLOW_SPEED = 170;
const PLOW_DRIVERS = ['⛄️', '🎅', '🧝', '🐧', '🦌', '🤶'];
let plow = null;
let nextPlow = 0;
let lastPlowMode = null;

function schedulePlow() {
  const mean = S.plow === 'often' ? 180 : S.plow === 'rare' ? 900 : 0;
  nextPlow = mean ? time + mean * rnd(0.5, 1.5) : 0;
}

function callPlow() {
  if (plow) return;
  const dir = Math.random() < 0.5 ? 1 : -1;
  const lines = trList('plowLines');
  plow = {
    start: time, dir, front: dir > 0 ? -10 : W + 10, dist: 0, spray: 0,
    line: lines[(Math.random() * lines.length) | 0] || '🚨',
    driver: PLOW_DRIVERS[(Math.random() * PLOW_DRIVERS.length) | 0],
    bubbleAt: (PLOW_LEN + W * 0.2) / PLOW_SPEED,
  };
  if (S.sounds) speak(tr('speech.plow'));
}

function groundHeightAt(x) {
  const i = Math.floor((x - ground.x) / COL);
  return i >= 0 && i < ground.h.length ? ground.h[i] : 0;
}

function updatePlow(dt) {
  if (S.plow !== lastPlowMode) { lastPlowMode = S.plow; schedulePlow(); }
  if (!plow && nextPlow && time >= nextPlow) {
    // Random visits only happen when there is a noticeable amount of snow on the ground.
    let total = 0;
    for (const v of ground.h) total += v;
    if (S.pileOnGround && total / ground.h.length > 2.5) { nextPlow = 0; callPlow(); } else nextPlow = time + rnd(45, 90);
  }
  if (!plow) return;
  const p = plow;
  const load = groundHeightAt(p.front + p.dir * 6) / Math.max(1, maxPile() * 1.4);
  const speed = PLOW_SPEED * (1 - 0.35 * Math.min(1, load));
  p.front += p.dir * speed * dt;
  p.dist += speed * dt;
  scrapeGround(p, speed);
  if (Math.random() < 14 * dt) {
    fx.push({ kind: 'smoke', x: p.front - p.dir * 72, y: GROUND_Y - 88, vx: rnd(-8, 8) - p.dir * 10, vy: -rnd(20, 40), g: 0, life: 1.6, age: 0, rot: 0, spin: 0, size: 10 });
  }
  for (let n = 45 * dt + Math.random(); n >= 1; n--) {
    fx.push({ kind: 'salt', x: p.front - p.dir * 164, y: GROUND_Y - 22, vx: -p.dir * rnd(50, 130), vy: -rnd(0, 60), g: 260, life: 0.8, age: 0, rot: 0, spin: 0, size: rnd(2, 4) });
  }
  const rear = p.front - p.dir * PLOW_LEN;
  if ((p.dir > 0 ? rear > W + 40 : rear < -40) || time - p.start > 90) { plow = null; schedulePlow(); }
}

function scrapeGround(p, speed) {
  const s = ground;
  const n = s.h.length;
  const idx = (x) => Math.floor((x - s.x) / COL);
  // Columns under the blade (and a bit behind it, against sliding snow) are scraped clean.
  const a = idx(p.dir > 0 ? p.front - 24 : p.front), b = idx(p.dir > 0 ? p.front : p.front + 24);
  let taken = 0;
  for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) { taken += s.h[i]; s.h[i] = 0; }
  if (taken <= 0.01) return;
  // Push most of it ahead as a berm; anything over the cap and a small share fly off as spray.
  const cap = maxPile() * 1.4;
  const ahead = taken * 0.88;
  p.spray += taken - ahead;
  const tip = idx(p.front);
  [0.3, 0.25, 0.2, 0.15, 0.1].forEach((w, k) => {
    const j = tip + p.dir * k; // starts right at the blade so the berm touches it
    if (j < 0 || j >= n) return; // pushed off the screen edge: gone
    const add = ahead * w, room = Math.max(0, cap - s.h[j]);
    s.h[j] += Math.min(room, add);
    p.spray += Math.max(0, add - room);
  });
  // Spray is faster than the truck so it lands ahead of the blade, not on the cleared ground.
  for (let budget = 2; p.spray > 3 && budget > 0; budget--) {
    const size = Math.min(6, 2 + p.spray * 0.15);
    emitClump(p.front + p.dir * 4, s.y - groundHeightAt(p.front + p.dir * 6) - 6, p.dir * (speed + rnd(50, 220)), -rnd(180, 400), size);
    p.spray -= size * 1.5;
  }
  s.active = true;
  s.version++;
}

// ------------------------------------------------------------------ advent calendar effects

function updateAdvent(dt) {
  if (time < advent.rainUntil && advent.rainEmojis.length) {
    advent.rainAcc += 5 * (W / 1440) * dt;
    while (advent.rainAcc >= 1) {
      advent.rainAcc -= 1;
      particles.push({
        x: rnd(20, W - 20), y: -20, vx: wind * 0.3, vy: rnd(70, 120), size: 5, clump: false,
        emoji: advent.rainEmojis[(Math.random() * advent.rainEmojis.length) | 0],
        phase: rnd(0, 100), sway: rnd(6, 22), spin: rnd(-1.5, 1.5), rot: rnd(0, Math.PI), px: 0, py: 0,
      });
    }
  }
  if (time < advent.starsUntil && Math.random() < dt * 1.3) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const dur = 1.1;
    stars.push({
      x: dir > 0 ? rnd(0, W * 0.6) : rnd(W * 0.4, W), y: rnd(H * 0.05, H * 0.3),
      vx: (dir * rnd(500, 800)) / dur, vy: rnd(220, 380) / dur, age: 0, life: dur,
    });
  }
  for (const s of stars) {
    s.age += dt;
    const k = s.age / s.life;
    // Accelerating like the macOS ease-in.
    s.x += s.vx * dt * 2 * k;
    s.y += s.vy * dt * 2 * k;
    for (let n = 0; n < 3; n++) {
      fx.push({ kind: 'sparkle', x: s.x + rnd(-3, 3), y: s.y + rnd(-3, 3), vx: rnd(-8, 8), vy: rnd(-8, 8), g: 0, life: 0.6, age: 0, rot: 0, spin: 0 });
    }
  }
  for (let i = stars.length - 1; i >= 0; i--) if (stars[i].age > stars[i].life) stars.splice(i, 1);
}

function drawStars() {
  for (const s of stars) {
    ctx.globalAlpha = clamp((s.life - s.age) / 0.4, 0, 1);
    ctx.drawImage(glowSprite('#fff3b0'), s.x - 18, s.y - 18, 36, 36);
  }
  ctx.globalAlpha = 1;
}

/** Garlands of lights along the top of the work area. */
function giftLights() {
  const top = DISPLAY.workArea.y - B.y + 4;
  const width = W - 60;
  const count = Math.max(2, Math.round(width / 420));
  const step = width / count;
  for (let i = 0; i < count; i++) {
    const a = { x: 30 + i * step, y: top }, b = { x: 30 + (i + 1) * step, y: top };
    addLights({ wid: null, ox: a.x, oy: a.y }, a, { wid: null, ox: b.x, oy: b.y }, b);
  }
}

function confettiParty() {
  for (let k = 0; k < 14; k++) {
    setTimeout(() => burst(rnd(80, W - 80), rnd(80, H * 0.65), 'confetti', 60), k * 220);
  }
}

window.ww.on('advent', ({ kind, value, displayId }) => {
  const here = displayId === DISPLAY.id;
  const effect = kind === 'effect' ? value : kind;
  switch (effect) {
    case 'sticker':
      if (here && mouse.x >= 0 && mouse.x <= W && mouse.y >= 0 && mouse.y <= H) burst(mouse.x, mouse.y, 'sparkle', 20);
      break;
    case 'finale':
      if (here) { callSanta(); confettiParty(); }
      advent.goldUntil = time + 60;
      advent.rainEmojis = ['🎁', '⭐️', '🍪', '🎄'];
      advent.rainUntil = time + 30;
      break;
    case 'goldSnow': advent.goldUntil = time + 60; break;
    case 'cookieRain': advent.rainEmojis = ['🍪']; advent.rainUntil = time + 40; break;
    case 'santa': if (here) callSanta(); break;
    case 'discoLights': if (here) giftLights(); advent.discoUntil = time + 60; break;
    case 'shootingStars': advent.starsUntil = time + 15; break;
    case 'plow': if (here) callPlow(); break;
    case 'giantFlakes': advent.giantUntil = time + 60; break;
    case 'confetti': if (here) confettiParty(); break;
  }
});

// ------------------------------------------------------------------ effects & sound

function burst(x, y, kind, count) {
  const colors = ['#ff3b30', '#ffcc00', '#34c759', '#007aff', '#ff2d55', '#ffffff'];
  for (let i = 0; i < count; i++) {
    const a = rnd(0, Math.PI * 2);
    const sp = kind === 'sparkle' ? rnd(20, 70) : rnd(60, 220);
    fx.push({
      kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'confetti' ? 80 : 0),
      g: kind === 'sparkle' ? 0 : 140, life: rnd(0.6, 1.3), age: 0, rot: rnd(0, 6), spin: rnd(-6, 6),
      color: colors[(Math.random() * colors.length) | 0], w: rnd(4, 8), h: rnd(3, 6), size: rnd(4, 9),
    });
  }
}

let audio = null;
function sound(kind) {
  if (!S.sounds) return;
  try {
    audio = audio || new AudioContext();
    const now = audio.currentTime;
    const notes = kind === 'glass' ? [1568, 2093, 2637] : [660];
    notes.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + i * 0.06);
      if (kind === 'pop') o.frequency.exponentialRampToValueAtTime(180, now + 0.12);
      g.gain.setValueAtTime(0.0001, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.25, now + i * 0.06 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + (kind === 'glass' ? 0.5 : 0.15));
      o.connect(g).connect(audio.destination);
      o.start(now + i * 0.06);
      o.stop(now + i * 0.06 + 0.6);
    });
  } catch (_) { /* audio unavailable */ }
}

function speak(text) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = { de: 'de-DE', en: 'en-US', it: 'it-IT' }[S.lang] || 'en-US';
    u.pitch = 0.6;
    u.rate = 0.85;
    speechSynthesis.speak(u);
  } catch (_) { /* speech unavailable */ }
}

// ------------------------------------------------------------------ frame

let lastFrame = performance.now() / 1000;

function frame() {
  const now = performance.now() / 1000;
  const dt = Math.min(0.1, now - lastFrame);
  lastFrame = now;
  time = now;
  if (dt > 0) {
    mouse.vx = mouse.vx * 0.5 + clamp((mouse.rawX - mouse.x) / dt, -5000, 5000) * 0.5;
    mouse.vy = mouse.vy * 0.5 + clamp((mouse.rawY - mouse.y) / dt, -5000, 5000) * 0.5;
  }
  mouse.x = mouse.rawX;
  mouse.y = mouse.rawY;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

function update(dt) {
  let w = (S.wind || 0) * 110;
  if (S.gusts) w += Math.sin(time * 0.21) * Math.sin(time * 0.53 + 1) * 60 + Math.sin(time * 1.7) * 8;
  if (isBlizzard()) w += 160 + Math.sin(time * 0.4) * 90;
  wind = w;

  ground.visible = true;
  activeSurfaces = [...surfaces.values()].filter(enabled);
  for (const s of activeSurfaces) if (s.active) relax(s, dt);
  applyShovel();
  spawnFlakes(dt);
  updateAdvent(dt);
  updateParticles(dt);

  syncAutoHats();
  for (const o of ornaments) updateOrnament(o, dt);
  for (let i = ornaments.length - 1; i >= 0; i--) if (ornaments[i].dead) ornaments.splice(i, 1);
  for (const l of lights) updateLight(l, dt);
  for (let i = lights.length - 1; i >= 0; i--) if (lights[i].dead) lights.splice(i, 1);
  for (const p of popups) p.age += dt;
  for (let i = popups.length - 1; i >= 0; i--) if (popups[i].age > popups[i].ttl) popups.splice(i, 1);
  for (const f of fx) { f.age += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.98; f.vy = f.vy * 0.98 + f.g * dt; f.rot += f.spin * dt; }
  for (let i = fx.length - 1; i >= 0; i--) if (fx[i].age > fx[i].life) fx.splice(i, 1);
  for (const t of throws) t.age += dt;
  for (let i = throws.length - 1; i >= 0; i--) {
    if (throws[i].age >= throws[i].dur) { addSplat(throws[i].tx, throws[i].ty); throws.splice(i, 1); }
  }
  updateSanta();
  updatePlow(dt);
}

// ------------------------------------------------------------------ drawing

function buildPilePath(s) {
  const path = new Path2D();
  const h = s.h, n = h.length;
  const spans = s.isGround ? [[0, s.w]] : s.spans;
  for (const sp of spans) {
    const i0 = Math.max(0, Math.floor(sp[0] / COL)), i1 = Math.min(n - 1, Math.floor(sp[1] / COL) - 1);
    if (i0 > i1) continue;
    let run = -1;
    for (let i = i0; i <= i1 + 1; i++) {
      const on = i <= i1 && h[i] > 0.35;
      if (on && run < 0) run = i;
      if (!on && run >= 0) {
        const a = run, b = i - 1;
        const xa = Math.max(sp[0], a * COL), xb = Math.min(sp[1], (b + 1) * COL);
        // The bottom follows the window's top edge, which curves down at rounded corners.
        const ea = edgeDrop(s, xa), eb = edgeDrop(s, xb);
        path.moveTo(xa, ea + 0.5);
        path.lineTo(xa, ea - h[a] * 0.5);
        for (let k = a; k <= b; k += 2) path.lineTo((k + 0.5) * COL, edgeY(s, k) - h[k]);
        path.lineTo((b + 0.5) * COL, edgeY(s, b) - h[b]);
        path.lineTo(xb, eb - h[b] * 0.5);
        path.lineTo(xb, eb + 0.5);
        if (s.corner > 0) {
          // Walk back along the curved edge; the straight middle part needs no points.
          const r = Math.min(s.corner, s.w / 2);
          for (let x = xb - 1; x > xa;) {
            if (x <= r || x >= s.w - r) { path.lineTo(x, edgeDrop(s, x) + 0.5); x -= 1; } else x = r;
          }
        }
        path.closePath();
        run = -1;
      }
    }
  }
  return path;
}

function drawPiles() {
  const interval = shovelActive() || plow ? 0.03 : 0.1;
  for (const s of surfaces.values()) {
    if (!enabled(s) || !s.active) continue;
    if (!s.isGround && (s.y < -2 || s.y > H + 2 || s.x > W || s.x + s.w < 0)) continue;
    if (!s.path || s.pathSpanVersion !== s.spanVersion || (s.pathVersion !== s.version && time - s.pathTime > interval)) {
      s.path = buildPilePath(s);
      s.pathVersion = s.version;
      s.pathSpanVersion = s.spanVersion;
      s.pathTime = time;
    }
    ctx.save();
    ctx.translate(s.x, s.y - 1.5);
    ctx.fillStyle = '#9ec2ed';
    ctx.fill(s.path);
    ctx.translate(0, 1.5);
    ctx.fillStyle = '#ffffff';
    ctx.fill(s.path);
    ctx.restore();
  }
}

function drawOrnament(o) {
  if (!o.visible || o.x < -150 || o.x > W + 150 || o.y < -150 || o.y > H + 150) return;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.angle + o.tilt);
  if (o.ttl != null) ctx.globalAlpha = clamp((o.ttl - o.age) / 1.5, 0, 1);
  switch (o.kind) {
    case 'bauble':
      ctx.strokeStyle = '#d9b859'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 20); ctx.stroke();
      ctx.drawImage(baubleSprite(o.color), -15, 18, 30, 36);
      break;
    case 'sticker':
      ctx.strokeStyle = 'rgba(153,153,153,0.9)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 8); ctx.stroke();
      ctx.drawImage(emojiSprite(o.emoji, 42), -21, 4, 42, 42);
      break;
    case 'hat':
      ctx.drawImage(hatSprite(), -29, -44, 58, 50);
      break;
    case 'snowman': {
      ctx.drawImage(snowmanSprite(), -32, -90, 64, 90);
      for (const ex of [-3.8, 3.8]) {
        const eyeX = ex, eyeY = -68.5;
        const gx = o.x + eyeX, gy = o.y + eyeY;
        const d = Math.max(1, dist(mouse.x, mouse.y, gx, gy));
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#333'; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.arc(eyeX, eyeY, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(eyeX + ((mouse.x - gx) / d) * 1.3, eyeY + ((mouse.y - gy) / d) * 1.3, 1.35, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'gift':
      ctx.drawImage(emojiSprite('🎁', 34), -17, -31, 34, 34);
      break;
    case 'splat':
      ctx.drawImage(splatSprite(), -33, -33, 66, 66);
      break;
    case 'debris': {
      const pal = PALETTES[S.lightPalette] || PALETTES.classic;
      drawBulb(pal[Math.abs(o.color) % pal.length], 1, 0.8);
      break;
    }
  }
  ctx.restore();
}

function drawBulb(color, b, scale = 1) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = '#3d3d3d';
  ctx.fillRect(-3.5, 0, 7, 6);
  ctx.fillStyle = shade(color, -(1 - b) * 0.75);
  ctx.beginPath();
  ctx.moveTo(-5, 5.5);
  ctx.bezierCurveTo(-6, 10, -3, 15, 0, 15.5);
  ctx.bezierCurveTo(3, 15, 6, 10, 5, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLights() {
  const pal = PALETTES[S.lightPalette] || PALETTES.classic;
  const bright = S.lightBrightness ?? 0.9;
  const t = time * (0.3 + (S.lightSpeed ?? 0.5) * 2.4);
  for (const l of lights) {
    if (!l.visible) continue;
    ctx.strokeStyle = '#1a4724';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k <= 32; k++) {
      const p = lightPoint(l, k / 32);
      if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    const n = l.bulbs;
    for (let i = 0; i < n; i++) {
      const tt = (i + 0.5) / n;
      const p = lightPoint(l, tt);
      if (p.x < -40 || p.x > W + 40 || p.y < -40 || p.y > H + 40) continue;
      const ang = lightAngle(l, tt) + (i % 2 === 0 ? 0.22 : -0.22);
      let color = pal[(i + l.seed) % pal.length];
      if (lightMode() === 'disco') color = hueColor(fract(t * 0.3 + i * 0.13));
      const b = bulbBrightness(l, i, n, t);
      const gx = p.x - Math.sin(ang) * 9, gy = p.y + Math.cos(ang) * 9;
      ctx.globalAlpha = b * bright * 0.85;
      ctx.drawImage(glowSprite(color), gx - 20, gy - 20, 40, 40);
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      drawBulb(color, b, 0.95);
      ctx.restore();
    }
  }
}

function drawParticles() {
  for (const p of particles) {
    if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
    if (p.emoji) {
      ctx.globalAlpha = 1;
      ctx.setTransform(dpr, 0, 0, dpr, p.x * dpr, p.y * dpr);
      ctx.rotate(p.rot);
      ctx.drawImage(emojiSprite(p.emoji, 26), -13, -13, 26, 26);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else if (!p.clump && p.size > 4.6) {
      const s = p.size * 2.4;
      ctx.globalAlpha = 1;
      ctx.setTransform(dpr, 0, 0, dpr, p.x * dpr, p.y * dpr);
      ctx.rotate(p.rot);
      ctx.drawImage(p.gold ? goldCrystal() : crystal(), -s / 2, -s / 2, s, s);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else {
      const s = p.size * (p.clump ? 1.6 : 1.25);
      ctx.globalAlpha = p.clump ? 1 : Math.min(1, 0.7 + p.size * 0.05);
      ctx.drawImage(p.gold ? goldDot() : softDot(), p.x - s / 2, p.y - s / 2, s, s);
    }
  }
  ctx.globalAlpha = 1;
}

function drawFx() {
  for (const f of fx) {
    const a = 1 - f.age / f.life;
    ctx.globalAlpha = Math.max(0, a);
    if (f.kind === 'confetti') {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      ctx.fillStyle = f.color; ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
      ctx.restore();
    } else if (f.kind === 'snow') {
      ctx.drawImage(softDot(), f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
    } else if (f.kind === 'smoke') {
      const s = f.size * (1 + f.age * 1.5);
      ctx.globalAlpha = Math.max(0, 0.35 * a);
      ctx.drawImage(smokeSprite(), f.x - s / 2, f.y - s / 2, s, s);
    } else if (f.kind === 'salt') {
      if (f.y < GROUND_Y) ctx.drawImage(softDot(), f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
    } else {
      ctx.drawImage(glowSprite('#ffe066'), f.x - 9, f.y - 9, 18, 18);
    }
  }
  ctx.globalAlpha = 1;
  for (const t of throws) {
    const k = t.age / t.dur;
    const x = (1 - k) * (1 - k) * t.sx + 2 * (1 - k) * k * t.cx + k * k * t.tx;
    const y = (1 - k) * (1 - k) * t.sy + 2 * (1 - k) * k * t.cy + k * k * t.ty;
    const s = 26 * (3.4 - 2.4 * k);
    ctx.drawImage(snowballSprite(), x - s / 2, y - s / 2, s, s);
  }
}

function bubble(text, x, y, alpha = 1, scale = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.font = `bold 15px "Segoe UI", system-ui, sans-serif, ${EMOJI_FONT}`;
  const w = ctx.measureText(text).width + 26, h = 34;
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.strokeStyle = '#cc1a26';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 14); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-8, h / 2 - 1); ctx.lineTo(0, h / 2 + 10); ctx.lineTo(8, h / 2 - 1); ctx.fill();
  ctx.fillStyle = '#8c0d1a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawPopups() {
  for (const p of popups) {
    const alpha = Math.min(1, p.age * 4) * clamp((p.ttl - p.age) / 0.6, 0, 1);
    bubble(p.text, p.x, p.y - Math.min(1, p.age) * 16, alpha, 0.8 + 0.2 * Math.min(1, p.age * 5));
  }
}

function drawSanta() {
  if (!santa) return;
  const x = santa.x, y = santa.cy;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(santa.dir > 0 ? -1 : 1, 1); // artwork faces left
  ctx.strokeStyle = '#80501a';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-150, 4); ctx.quadraticCurveTo(-90, 18, -24, 6); ctx.stroke();
  [-160, -100].forEach((dx, i) => {
    const bob = 4 * Math.sin(time * 8 + i * 1.3);
    ctx.save();
    ctx.translate(dx, bob);
    ctx.rotate(0.08 * Math.sin(time * 8 + i));
    ctx.drawImage(emojiSprite('🦌', 50), -25, -25, 50, 50);
    if (i === 0) {
      ctx.shadowColor = '#ff2020';
      ctx.shadowBlur = 10;
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 6);
      ctx.fillStyle = '#ff3030';
      ctx.beginPath(); ctx.arc(-22, -6, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  });
  ctx.drawImage(emojiSprite('🎅', 42), 4 - 21, -10 - 21, 42, 42);
  ctx.drawImage(emojiSprite('🎁', 26), 28 - 13, -4 - 13, 26, 26);
  ctx.save();
  ctx.translate(6, 14);
  ctx.scale(-1, 1);
  ctx.drawImage(emojiSprite('🛷', 64), -32, -32, 64, 64);
  ctx.restore();
  ctx.restore();
  // Sparkle trail
  if (Math.random() < 0.9) {
    fx.push({ kind: 'sparkle', x: x - santa.dir * 40 + rnd(-8, 8), y: y + 10 + rnd(-6, 6), vx: rnd(-20, 20), vy: rnd(-10, 25), g: 20, life: rnd(0.8, 1.6), age: 0, rot: 0, spin: 0 });
  }
  const t = time - santa.start;
  if (t > santa.bubbleAt && t < santa.bubbleAt + 2.8) bubble(santa.line, x, y - 70);
}

function drawPlow() {
  if (!plow) return;
  const p = plow;
  ctx.save();
  ctx.translate(p.front, GROUND_Y);
  ctx.scale(p.dir, 1); // artwork faces right
  ctx.save();
  ctx.translate(0, -0.7 * Math.sin(time * 15));
  ctx.drawImage(plowTruckSprite(), -170, -86, 170, 86);
  ctx.drawImage(emojiSprite(p.driver, 22), -46 - 11, -58 - 11, 22, 22);
  // Rotating beacon: a short bright flash twice per second.
  const flash = Math.pow(Math.max(0, Math.sin(time * 12)), 3);
  if (flash > 0.01) {
    ctx.globalAlpha = flash;
    ctx.drawImage(glowSprite('#ff9a0d'), -50 - 35, -81 - 35, 70, 70);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  for (const wx of [42, 112]) {
    ctx.save();
    ctx.translate(wx - 170, -13);
    ctx.rotate(p.dist / 13);
    ctx.drawImage(plowWheelSprite(), -13, -13, 26, 26);
    ctx.restore();
  }
  ctx.restore();
  const t = time - p.start;
  if (t > p.bubbleAt && t < p.bubbleAt + 3) bubble(p.line, p.front - p.dir * PLOW_LEN * 0.5, GROUND_Y - 118);
}

function drawShovel(x, y) {
  ctx.save();
  ctx.translate(x - 6, y + 22);
  ctx.rotate(clamp(mouse.vx * 0.0004, -0.6, 0.6) - 0.3);
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -34); ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-6, -36); ctx.lineTo(6, -36); ctx.stroke();
  ctx.fillStyle = '#b8c4d6'; ctx.strokeStyle = '#6b7a90'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.lineTo(8, 16); ctx.quadraticCurveTo(0, 22, -8, 16); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawCursorHelpers() {
  const inside = mouse.x >= 0 && mouse.x <= W && mouse.y >= 0 && mouse.y <= H;
  if (!inside) return;
  if (shovelActive()) drawShovel(mouse.x, mouse.y);
  if (deco.on && deco.tool !== 'shovel') {
    ctx.globalAlpha = 0.75;
    const gx = mouse.x + 22, gy = mouse.y + 22;
    if (deco.tool === 'bauble') ctx.drawImage(baubleSprite(deco.baubleColor), gx - 12, gy - 14, 24, 29);
    else if (deco.tool === 'sticker') ctx.drawImage(emojiSprite(deco.sticker, 28), gx - 14, gy - 14, 28, 28);
    else if (deco.tool === 'hat') ctx.drawImage(hatSprite(), gx - 16, gy - 14, 32, 28);
    else ctx.drawImage(emojiSprite(TOOLS.find((t) => t.id === deco.tool)?.icon || '❄️', 26), gx - 13, gy - 13, 26, 26);
    ctx.globalAlpha = 1;
  }
  if (lightDrag) {
    const mid = { x: (lightDrag.x + mouse.x) / 2, y: Math.max(lightDrag.y, mouse.y) + dist(lightDrag.x, lightDrag.y, mouse.x, mouse.y) * 0.12 };
    ctx.strokeStyle = 'rgba(38,102,51,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(lightDrag.x, lightDrag.y); ctx.quadraticCurveTo(mid.x, mid.y, mouse.x, mouse.y); ctx.stroke();
  }
}

function drawDebugWindows() {
  if (!DEBUG_WINDOWS) return;
  for (let i = windows.length - 1; i >= 0; i--) {
    const w = windows[i];
    ctx.fillStyle = 'rgba(70,74,84,0.92)';
    ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = 'rgba(110,114,126,1)';
    ctx.fillRect(w.x, w.y, w.w, 30);
    ctx.strokeStyle = 'rgba(170,176,190,1)';
    ctx.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
  }
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawDebugWindows();
  for (const o of ornaments) drawOrnament(o);
  drawPiles();
  drawLights();
  drawParticles();
  drawFx();
  drawStars();
  drawPlow();
  drawSanta();
  drawPopups();
  drawCursorHelpers();
}

// ------------------------------------------------------------------ decoration mode UI

const TOOLS = [
  { id: 'bauble', icon: '🔴' }, { id: 'sticker', icon: '⭐️' }, { id: 'hat', icon: '🎅' }, { id: 'lights', icon: '💡' },
  { id: 'snowman', icon: '⛄️' }, { id: 'snowball', icon: '❄️' }, { id: 'shovel', icon: '🧹' }, { id: 'eraser', icon: '🧽' },
];
const STICKERS = ['⭐️', '🔔', '🎁', '🎄', '🍬', '🍭', '🧦', '🦌', '🎅', '🤶', '🍪', '🕯️', '❄️', '☃️', '🎀', '🌟', '🧸', '🥨', '🐧', '🦉'];

const toolbar = document.getElementById('toolbar');
const toolsEl = document.getElementById('tools');
const optionsEl = document.getElementById('options');
const hintEl = document.getElementById('hint');

function renderToolbar() {
  const show = deco.on && deco.displayId === DISPLAY.id;
  toolbar.classList.toggle('show', show);
  document.body.classList.toggle('deco', deco.on);
  if (!show) return;
  toolsEl.innerHTML = '';
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.className = 'tool' + (deco.tool === t.id ? ' sel' : '');
    b.innerHTML = `<span class="i"></span><span></span>`;
    b.children[0].textContent = t.icon;
    b.children[1].textContent = tr('tool.' + t.id);
    b.onclick = () => window.ww.send('deco:tool', { tool: t.id });
    toolsEl.appendChild(b);
  }
  const sep = document.createElement('div');
  sep.className = 'sep';
  toolsEl.appendChild(sep);
  const done = document.createElement('button');
  done.className = 'tool';
  done.innerHTML = '<span class="i">✅</span><span></span>';
  done.children[1].textContent = tr('tool.done');
  done.onclick = () => window.ww.send('deco:set', false);
  toolsEl.appendChild(done);

  optionsEl.innerHTML = '';
  if (deco.tool === 'bauble') {
    BAUBLE_COLORS.forEach((c, i) => {
      const s = document.createElement('div');
      s.className = 'swatch' + (deco.baubleColor === i ? ' sel' : '');
      s.style.background = `radial-gradient(circle at 35% 35%, ${shade(c, 0.5)}, ${c} 55%, ${shade(c, -0.5)})`;
      s.onclick = () => window.ww.send('deco:tool', { baubleColor: i });
      optionsEl.appendChild(s);
    });
  } else if (deco.tool === 'sticker') {
    for (const e of [...STICKERS, ...(S.unlockedStickers || [])]) {
      const s = document.createElement('span');
      s.className = 'sticker' + (deco.sticker === e ? ' sel' : '');
      s.textContent = e;
      s.onclick = () => window.ww.send('deco:tool', { sticker: e });
      optionsEl.appendChild(s);
    }
  }
  hintEl.textContent = `${tr('hint.' + deco.tool)}  ·  ${tr('hint.suffix')}`;
}

function throwSnowball(x, y) {
  const sx = clamp(x + rnd(-260, 260), 0, W), sy = H + 80;
  throws.push({ sx, sy, tx: x, ty: y, cx: (sx + x) / 2, cy: Math.min(sy, y) - 180, age: 0, dur: 0.5 });
}

canvas.addEventListener('mousemove', (e) => {
  if (!deco.on) return;
  mouse.rawX = e.clientX;
  mouse.rawY = e.clientY;
});

canvas.addEventListener('mousedown', (e) => {
  if (!deco.on || e.button !== 0) return;
  const x = e.clientX, y = e.clientY;
  if (deco.tool !== 'eraser') {
    const g = giftAt(x, y);
    if (g) { openGift(g); return; }
  }
  switch (deco.tool) {
    case 'bauble': place('bauble', x, y, { color: deco.baubleColor }); break;
    case 'sticker': place('sticker', x, y, { emoji: deco.sticker }); break;
    case 'hat': place('hat', x, y); break;
    case 'snowman': place('snowman', x, y); break;
    case 'lights': lightDrag = { x, y, anchor: anchorAt(x, y, false) }; break;
    case 'snowball': throwSnowball(x, y); break;
    case 'shovel': decoShovel = true; break;
    case 'eraser': erase(x, y); break;
  }
});

window.addEventListener('mouseup', (e) => {
  decoShovel = false;
  if (lightDrag) {
    const d = lightDrag;
    lightDrag = null;
    if (dist(d.x, d.y, e.clientX, e.clientY) > 30) {
      addLights(d.anchor, { x: d.x, y: d.y }, anchorAt(e.clientX, e.clientY, false), { x: e.clientX, y: e.clientY });
    }
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && deco.on) window.ww.send('deco:set', false);
});

// ------------------------------------------------------------------ IPC

window.ww.on('tick', (p) => {
  if (!deco.on) {
    mouse.rawX = p.cursor.x - B.x;
    mouse.rawY = p.cursor.y - B.y;
  }
  shovelKey = !!p.shovel;
  if (p.windows) updateWindows(p.windows, p.gone || []);
});

window.ww.on('settings', (s) => {
  const toolbarChanged = s.lang !== S.lang || (s.unlockedStickers || []).join() !== (S.unlockedStickers || []).join();
  S = s;
  if (toolbarChanged) renderToolbar();
});

window.ww.on('deco', (d) => {
  const changedOn = d.on !== deco.on;
  deco = d;
  if (!d.on) { decoShovel = false; lightDrag = null; }
  if (changedOn || d.on) renderToolbar();
});

window.ww.on('action', ({ name, displayId, day, version }) => {
  switch (name) {
    case 'blizzard': blizzardUntil = time + 30; break;
    case 'clearSnow': clearSnow(); break;
    case 'clearDeco': ornaments.length = 0; lights.length = 0; popups.length = 0; break;
    case 'santa': if (displayId === DISPLAY.id) callSanta(); break;
    case 'plow': if (displayId === DISPLAY.id) callPlow(); break;
    case 'adventReminder':
      if (displayId === DISPLAY.id) say(tr('advent.reminder.win', day), W / 2, H / 2 - 40, 9);
      break;
    case 'updateReady':
      if (displayId === DISPLAY.id) say(tr('update.ready.win', version), W / 2, H / 2 - 40, 9);
      break;
    case 'welcome':
      if (displayId === DISPLAY.id) say(tr('welcome.win'), W / 2, H / 2 - 120, 8);
      break;
  }
});

// The work area changed (taskbar moved or resized) while the display stayed: move the ground, keep the snow.
window.ww.on('workArea', (wa) => {
  DISPLAY.workArea = wa;
  GROUND_Y = wa.y + wa.height - B.y;
  ground.y = GROUND_Y;
  ground.spanVersion++;
});

window.ww.on('deco:restore', restoreDecorations);

window.ww.on('demo', () => {
  blizzardUntil = time + 30;
  const w = windows.find((x) => x.w > 400 && x.x > -x.w / 2 && x.x < W - x.w / 2 && x.y > 0 && x.y < H);
  if (w) {
    [0.25, 0.4, 0.55, 0.7].forEach((fxv, i) => {
      if (i === 2) place('sticker', w.x + w.w * fxv, w.y + 2, { emoji: '🔔' });
      else place('bauble', w.x + w.w * fxv, w.y + 2, { color: i });
    });
    place('hat', w.x + w.w - 60, w.y + 4);
    addLights(anchorAt(w.x + 20, w.y + 3, true), { x: w.x + 20, y: w.y }, { wid: null, ox: 10, oy: 40 }, { x: 10, y: 40 });
    addLights(anchorAt(w.x + w.w - 20, w.y + 3, true), { x: w.x + w.w - 20, y: w.y }, { wid: null, ox: W - 10, oy: 40 }, { x: W - 10, y: 40 });
  }
  place('snowman', W * 0.15, GROUND_Y - 5);
  if (DISPLAY.primary) {
    say('Demo-Modus ❄️', W / 2, H / 2, 60);
    callSanta();
    // Give the blizzard time to build up snow on the ground, then send the plow.
    setTimeout(callPlow, 31000);
  }
});

window.ww.on('plowTest', () => {
  for (let i = 0; i < ground.h.length; i++) ground.h[i] = 16 + 8 * Math.sin(i * 0.05) + 5 * Math.sin(i * 0.013 + 1);
  ground.active = true;
  ground.version++;
  if (DISPLAY.primary) callPlow();
});

(async () => {
  S = await window.ww.invoke('settings:get');
  deco = await window.ww.invoke('deco:get');
  restoreDecorations(await window.ww.invoke('deco:load', DISPLAY.id));
  renderToolbar();
  requestAnimationFrame(frame);
  setInterval(reportDecorations, 500);
})();
