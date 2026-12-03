'use strict';
/*
 * Processor and memory load of this PC, smoothed so the snowfall changes gently.
 * Call sample() at a fixed interval (main.js: every 2 seconds).
 * Debug: --ww-load-test=<percent> reports a fixed load for both measures.
 */
const os = require('os');

const SMOOTHING = 0.3;
const BLIZZARD_THRESHOLD = 90;
/** The blizzard can start again only after the load fell below this, so it does not repeat while hovering at 90 %. */
const REARM_BELOW = 75;
const TEST = (process.argv.find((a) => a.startsWith('--ww-load-test=')) || '').slice('--ww-load-test='.length);

/** Load in percent (0...100): all cores together, and used share of the physical memory. */
const state = { cpu: 0, memory: 0 };
let last = ticks();
let armed = true;

/** Busy and total processor time since boot, summed over all cores. */
function ticks() {
  let busy = 0;
  let total = 0;
  for (const c of os.cpus()) {
    const t = c.times;
    busy += t.user + t.nice + t.sys + t.irq;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  return { busy, total };
}

/** Load of the measure chosen in the settings, in percent. */
function value(settings) {
  if (settings.loadSource === 'memory') return state.memory;
  if (settings.loadSource === 'max') return Math.max(state.cpu, state.memory);
  return state.cpu;
}

/** Snowfall intensity (0...1) from the load, or null when the feature is off. */
function intensity(settings) {
  if (!settings.loadSnow) return null;
  return settings.loadMin + (settings.loadMax - settings.loadMin) * Math.min(1, Math.max(0, value(settings) / 100));
}

/** Takes one sample. Returns true when the load just climbed past the blizzard threshold. */
function sample(settings) {
  const now = ticks();
  let cpu = now.total > last.total ? ((now.busy - last.busy) / (now.total - last.total)) * 100 : state.cpu;
  last = now;
  let memory = (1 - os.freemem() / os.totalmem()) * 100;
  if (TEST) cpu = memory = Number(TEST);
  state.cpu += (cpu - state.cpu) * SMOOTHING;
  state.memory += (memory - state.memory) * SMOOTHING;

  const v = value(settings);
  if (v >= BLIZZARD_THRESHOLD) {
    const fire = armed && settings.loadSnow && settings.loadBlizzard;
    armed = false;
    return fire;
  }
  if (v < REARM_BELOW) armed = true;
  return false;
}

module.exports = { sample, intensity, state };
