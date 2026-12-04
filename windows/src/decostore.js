'use strict';
// Saves placed decorations and light strings to disk and puts them back after a restart (main process).
//
// Overlays report their decorations with desktop points in global DIP coordinates and window points
// relative to the window. Decorations on the desktop come back where they were. Decorations on a window
// come back on the same window when it is still open (window handles survive a restart of WinterWunder).
// After a reboot or when the window's app was restarted, they go to the open window of the same app
// whose size and position fit best, as soon as one appears. Until then they wait, for up to two weeks.

const PENDING_LIFETIME_MS = 14 * 24 * 3600 * 1000;
const KINDS = new Set(['bauble', 'sticker', 'hat', 'snowman']);

/** How different a window may be (size difference plus a quarter of the move) and still count as the same. */
const MAX_SCORE = 300;

function score(saved, w) {
  return Math.abs(saved.width - w.width) + Math.abs(saved.height - w.height)
    + 0.25 * (Math.abs(saved.x - w.x) + Math.abs(saved.y - w.y));
}

/**
 * Pairs saved windows (Map index -> saved window) with open windows ({ id, app, x, y, width, height })
 * of the same app, best fits first. A pair counts when the frames are close, or when the app has exactly
 * one open window. Returns Map index -> window id.
 */
function matchWindows(saved, candidates) {
  const perApp = new Map();
  for (const c of candidates) perApp.set(c.app, (perApp.get(c.app) || 0) + 1);
  const pairs = [];
  for (const [index, s] of saved) {
    for (const c of candidates) if (c.app === s.app) pairs.push({ index, c, score: score(s, c) });
  }
  pairs.sort((p, q) => p.score - q.score || p.index - q.index);
  const out = new Map();
  const taken = new Set();
  for (const p of pairs) {
    if (out.has(p.index) || taken.has(p.c.id)) continue;
    if (p.score > MAX_SCORE && perApp.get(p.c.app) !== 1) continue;
    out.set(p.index, p.c.id);
    taken.add(p.c.id);
  }
  return out;
}

const emptyFile = () => ({ version: 1, windows: [], ornaments: [], lights: [] });
const isEmpty = (f) => f.ornaments.length === 0 && f.lights.length === 0;

/**
 * deps:
 *   read() -> string | null, write(string)   file access (null read = no file)
 *   exists(id) -> bool                         window still open (visible or not)
 *   appOf(id) -> string                        stable identity of a window's app
 *   onScreen(x, y) -> bool                     a desktop point is on some display
 *   now() -> ms                                clock
 */
class DecorationStore {
  constructor(deps) {
    this.deps = { now: () => Date.now(), ...deps };
    this.live = new Map(); // display id -> { ornaments, lights }
    this.pending = emptyFile();
    this.found = new Map(); // saved window index -> window id
    this.known = new Map(); // window id -> saved window (last seen)
    this.lastWritten = null;
    this.loaded = false;
  }

  /** Reads the file; windows that are still open keep their decorations right away. */
  load() {
    this.loaded = true;
    let text = null;
    try { text = this.deps.read(); } catch (_) { text = null; }
    if (!text) return;
    this.lastWritten = text;
    let file;
    try { file = JSON.parse(text); } catch (_) { return; }
    if (!file || !Array.isArray(file.windows)) return;
    this.pending = {
      version: 1, windows: file.windows,
      ornaments: Array.isArray(file.ornaments) ? file.ornaments : [],
      lights: Array.isArray(file.lights) ? file.lights : [],
    };
    this.found = new Map();
    file.windows.forEach((w, i) => {
      try {
        if (this.deps.exists(w.id) && this.deps.appOf(w.id) === w.app) {
          this.found.set(i, w.id);
          this.known.set(w.id, w);
        }
      } catch (_) { /* window vanished meanwhile */ }
    });
  }

  hasPending() {
    return !isEmpty(this.pending);
  }

  /**
   * Matches waiting windows against `list` (open windows, global DIP) and returns every decoration whose
   * anchors can all be resolved, as { ornaments, lights } with current window ids and global points.
   */
  restore(list) {
    const now = this.deps.now();
    const fresh = (w) => now - (w.seen || 0) < PENDING_LIFETIME_MS;
    const waiting = new Map();
    this.pending.windows.forEach((w, i) => { if (!this.found.has(i) && fresh(w)) waiting.set(i, w); });
    if (waiting.size) {
      const busy = new Set([...this.found.values(), ...this.decoratedWindows()]);
      const candidates = [];
      for (const w of list) {
        if (busy.has(w.id)) continue;
        try { candidates.push({ ...w, app: this.deps.appOf(w.id) }); } catch (_) { /* gone */ }
      }
      for (const [i, id] of matchWindows(waiting, candidates)) {
        this.found.set(i, id);
        this.known.set(id, this.pending.windows[i]);
      }
    }

    const anchor = (a) => {
      if (!a) return 'drop';
      if (a.window == null) return this.deps.onScreen(a.x, a.y) ? { wid: null, x: a.x, y: a.y } : 'drop';
      const w = this.pending.windows[a.window];
      if (!w) return 'drop';
      if (this.found.has(a.window)) return { wid: this.found.get(a.window), x: a.x, y: a.y, fromRight: !!a.fromRight };
      return fresh(w) ? 'wait' : 'drop';
    };

    const out = { ornaments: [], lights: [] };
    const keepO = [], keepL = [];
    for (const s of this.pending.ornaments) {
      const a = anchor(s.anchor);
      if (a === 'wait') keepO.push(s);
      else if (a !== 'drop' && KINDS.has(s.kind)) out.ornaments.push({ ...s, anchor: a });
    }
    for (const s of this.pending.lights) {
      const a = anchor(s.a), b = anchor(s.b);
      if (a === 'drop' || b === 'drop') continue;
      if (a === 'wait' || b === 'wait') keepL.push(s);
      else out.lights.push({ ...s, a, b });
    }
    this.pending.ornaments = keepO;
    this.pending.lights = keepL;
    if (isEmpty(this.pending)) { this.pending = emptyFile(); this.found = new Map(); }
    return out;
  }

  /** Latest decorations of one overlay. */
  update(displayId, data) {
    this.live.set(displayId, {
      ornaments: Array.isArray(data?.ornaments) ? data.ornaments : [],
      lights: Array.isArray(data?.lights) ? data.lights : [],
    });
  }

  /** Hands back every live decoration (for overlays that are about to be rebuilt) and forgets them. */
  takeLive() {
    const out = { ornaments: [], lights: [] };
    for (const d of this.live.values()) {
      out.ornaments.push(...d.ornaments);
      out.lights.push(...d.lights);
    }
    this.live.clear();
    return out;
  }

  clear() {
    this.live.clear();
    this.pending = emptyFile();
    this.found = new Map();
  }

  decoratedWindows() {
    const ids = new Set();
    for (const d of this.live.values()) {
      for (const o of d.ornaments) if (o.anchor?.wid != null) ids.add(o.anchor.wid);
      for (const l of d.lights) {
        if (l.a?.wid != null) ids.add(l.a.wid);
        if (l.b?.wid != null) ids.add(l.b.wid);
      }
    }
    return ids;
  }

  /** File contents for the current state; `list` is the latest window list (global DIP). */
  snapshot(list) {
    const now = this.deps.now();
    const byId = new Map(list.map((w) => [w.id, w]));
    const out = emptyFile();
    const index = new Map();
    const saved = (a) => {
      if (!a) return null;
      if (a.wid == null) return { window: null, x: a.x, y: a.y };
      if (!index.has(a.wid)) {
        const w = byId.get(a.wid);
        let rec = null;
        if (w) {
          let app = this.known.get(a.wid)?.app;
          try { app = this.deps.appOf(a.wid) || app; } catch (_) { /* keep the known one */ }
          rec = { id: a.wid, app: app || '', x: w.x, y: w.y, width: w.width, height: w.height, seen: now };
          this.known.set(a.wid, rec);
        } else if (this.known.has(a.wid)) {
          rec = this.known.get(a.wid); // hidden or minimized: as last seen
        }
        if (!rec) return null;
        index.set(a.wid, out.windows.length);
        out.windows.push(rec);
      }
      const r = { window: index.get(a.wid), x: a.x, y: a.y };
      if (a.fromRight) r.fromRight = true;
      return r;
    };
    for (const d of this.live.values()) {
      for (const o of d.ornaments) {
        if (!KINDS.has(o.kind)) continue;
        const anchor = saved(o.anchor);
        if (anchor) out.ornaments.push({ ...o, anchor });
      }
      for (const l of d.lights) {
        const a = saved(l.a), b = saved(l.b);
        if (a && b) out.lights.push({ ...l, a, b });
      }
    }
    // Decorations still waiting keep their windows as they were last seen.
    const remap = new Map();
    const moved = (a) => {
      if (a.window == null) return a;
      if (!remap.has(a.window)) {
        remap.set(a.window, out.windows.length);
        out.windows.push(this.pending.windows[a.window]);
      }
      return { ...a, window: remap.get(a.window) };
    };
    for (const s of this.pending.ornaments) out.ornaments.push({ ...s, anchor: moved(s.anchor) });
    for (const s of this.pending.lights) out.lights.push({ ...s, a: moved(s.a), b: moved(s.b) });
    return out;
  }

  /** Writes the file when its contents changed. */
  save(list) {
    if (!this.loaded) return false;
    const text = JSON.stringify(this.snapshot(list));
    if (text === this.lastWritten) return false;
    this.deps.write(text);
    this.lastWritten = text;
    return true;
  }
}

module.exports = { DecorationStore, matchWindows, PENDING_LIFETIME_MS };
