'use strict';
/*
 * Time of day for the wallpaper. The sun's elevation is computed from the local clock and an
 * approximate location (the time zone gives the longitude; the latitude defaults to central Europe
 * unless the host sets one). From it follow the scene's lighting:
 *   ambient   colour the whole picture is multiplied with (white by day, deep blue at night)
 *   tint      warm colour of sunrise or sunset, stronger on the side where the sun is
 *   level     0...1, how much artificial lights glow (lamps, windows, fairy lights)
 */
(function (WW) {
  const RAD = Math.PI / 180;

  /** Sun elevation in degrees (NOAA approximation) and whether it is before noon. */
  WW.sunElevation = function (date, lat, lon) {
    const start = Date.UTC(date.getUTCFullYear(), 0, 0);
    const day = Math.floor((date.getTime() - start) / 864e5);
    const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
    const g = ((2 * Math.PI) / 365) * (day - 1 + (hours - 12) / 24);
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
      + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
      - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const solarMinutes = hours * 60 + eqt + 4 * lon;
    const hourAngle = (solarMinutes / 4 - 180) * RAD;
    const cosZ = Math.sin(lat * RAD) * Math.sin(decl) + Math.cos(lat * RAD) * Math.cos(decl) * Math.cos(hourAngle);
    const elevation = 90 - Math.acos(WW.clamp(cosZ, -1, 1)) / RAD;
    // Hour angle below zero (wrapped to -180...180) means the sun is still rising.
    const ha = ((((hourAngle / RAD) % 360) + 540) % 360) - 180;
    return { elevation, morning: ha < 0 };
  };

  /** Longitude guessed from the standard (winter) time zone offset: 15° per hour. */
  WW.guessLongitude = function (date = new Date()) {
    const y = date.getFullYear();
    const standard = Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset());
    return (-standard / 60) * 15;
  };

  // Keyframes by sun elevation: ambient multiply colour, sunrise/sunset tint and its strength.
  const KEYS = [
    { h: 14, amb: [255, 255, 255], tint: [255, 200, 140], a: 0 },
    { h: 6, amb: [255, 246, 236], tint: [255, 175, 100], a: 0.18 },
    { h: 1, amb: [245, 215, 205], tint: [255, 140, 95], a: 0.26 },
    { h: -3, amb: [175, 155, 195], tint: [240, 110, 140], a: 0.3 },
    { h: -7, amb: [100, 105, 165], tint: [150, 100, 180], a: 0.14 },
    { h: -12, amb: [52, 62, 115], tint: [80, 80, 150], a: 0 },
  ];
  // Mornings are pinker, evenings more orange-red.
  const MORNING_TINT = [255, 150, 175];

  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  /** Lighting for a sun elevation (degrees). */
  WW.lighting = function (h, morning) {
    let amb = KEYS[KEYS.length - 1].amb, tint = KEYS[0].tint, a = 0;
    if (h >= KEYS[0].h) {
      amb = KEYS[0].amb;
    } else if (h > KEYS[KEYS.length - 1].h) {
      for (let i = 0; i < KEYS.length - 1; i++) {
        const k0 = KEYS[i], k1 = KEYS[i + 1];
        if (h <= k0.h && h >= k1.h) {
          const t = (k0.h - h) / (k0.h - k1.h);
          amb = mix(k0.amb, k1.amb, t);
          tint = mix(k0.tint, k1.tint, t);
          a = k0.a + (k1.a - k0.a) * t;
          break;
        }
      }
    }
    if (morning) tint = mix(tint, MORNING_TINT, 0.6);
    return {
      elevation: h, morning,
      ambient: amb.map(Math.round), tint: tint.map(Math.round), tintAlpha: a,
      level: WW.clamp((3 - h) / 9, 0, 1),
    };
  };

  // Fixed times of day for the setting (and for testing).
  const FIXED = { day: [40, false], dawn: [1, true], dusk: [-1.5, false], night: [-25, false] };

  /** Lighting for a mode: 'auto' follows the clock, the others are fixed. */
  WW.lightingFor = function (mode, date = new Date(), lat = 47, lon = null) {
    if (FIXED[mode]) return WW.lighting(...FIXED[mode]);
    const sun = WW.sunElevation(date, lat, lon == null ? WW.guessLongitude(date) : lon);
    return WW.lighting(sun.elevation, sun.morning);
  };

  /**
   * Darkens and tints the finished frame. Multiply keeps the snow's shading; the sun side
   * (east in the morning = right, west in the evening = left) gets the strongest colour.
   */
  WW.applyLighting = function (ctx, w, h, L) {
    const white = L.ambient.every((v) => v >= 254) && L.tintAlpha < 0.01;
    if (white) return;
    const near = mix([255, 255, 255], L.tint, L.tintAlpha).map((v, i) => Math.round((v * L.ambient[i]) / 255));
    const far = mix([255, 255, 255], L.tint, L.tintAlpha * 0.35).map((v, i) => Math.round((v * L.ambient[i]) / 255));
    const g = L.morning ? ctx.createLinearGradient(w, 0, 0, h) : ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `rgb(${near})`);
    g.addColorStop(1, `rgb(${far})`);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (L.tintAlpha > 0.02) {
      // A soft glow of the low sun along its edge.
      ctx.globalCompositeOperation = 'screen';
      const sx = L.morning ? w : 0;
      const glow = ctx.createRadialGradient(sx, h * 0.15, 0, sx, h * 0.15, Math.max(w, h) * 0.8);
      glow.addColorStop(0, `rgba(${L.tint},${L.tintAlpha * 0.45})`);
      glow.addColorStop(1, `rgba(${L.tint},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  };

  /** A warm glow drawn after the lighting, for lamps and windows. */
  WW.glow = function (ctx, x, y, r, color, alpha) {
    if (alpha <= 0.01) return;
    ctx.fillStyle = WW.radial(ctx, x, y, r, [...color, alpha]);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
})(window.WW);
