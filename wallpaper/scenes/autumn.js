'use strict';
/*
 * A town of colourful wooden houses on a hillside in autumn. Red and golden trees stand between
 * the houses, leaves drift past in the wind, and lights go on behind the windows in the evening.
 */
(function (WW) {
  const LEAVES = ['#c8511f', '#e0932f', '#a93420', '#d9752a', '#8f2a22'];

  /** Falling leaves that tumble and sway. */
  function leaves(W, H) {
    const rand = Math.random;
    const list = [];
    for (let i = 0; i < (W * H) / 26000; i++) {
      list.push({ x: rand() * W, y: rand() * H, s: 3 + rand() * 4, v: 20 + rand() * 24, ph: rand() * 6.28, color: WW.pick(rand, LEAVES) });
    }
    return {
      update(dt, time) {
        const wind = 14 + Math.sin(time * 0.23) * 12;
        for (const l of list) {
          l.y += l.v * dt;
          l.x += (wind + Math.sin(time * 1.4 + l.ph) * 26) * dt;
          l.ph += dt * 0.6;
          if (l.y > H + 8) {
            l.y = -8;
            l.x = rand() * W;
          }
          if (l.x > W + 8) l.x = -8;
        }
      },
      draw(c, alpha, night) {
        c.globalAlpha = alpha;
        for (const l of list) {
          c.save();
          c.translate(l.x, l.y);
          c.rotate(l.ph * 2);
          // Turning in the air makes the leaf look narrow and wide in turn.
          c.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(l.ph * 3)));
          c.fillStyle = night ? WW.tone(l.color, [0.7, 0.55, 0.5]) : l.color;
          c.beginPath();
          c.moveTo(-l.s, 0);
          c.quadraticCurveTo(0, -l.s * 0.9, l.s, 0);
          c.quadraticCurveTo(0, l.s * 0.9, -l.s, 0);
          c.fill();
          c.restore();
        }
        c.globalAlpha = 1;
      },
    };
  }

  WW.scene('autumn', (env) => WW.HillTown(env, {
    seed: 1031,
    walls: ['#b8322a', '#d99a2b', '#5d6b45', '#3c4048', '#e6ddcb', '#c9502c', '#d8b04a', '#7f8a6a', '#8f2f2a'],
    roofs: [['#59636e', '#3b434d', 'rgba(20,22,30,0.35)'], ['#4d5560', '#333a44', 'rgba(20,22,30,0.35)']],
    frame: '#efe8da',
    sky: ['#77828f', '#a0a7ad', '#c9c3b8'],
    clouds: { dark: [70, 78, 92, 0.16], light: [235, 232, 226, 0.16] },
    mist: [190, 180, 168],
    far: ['#a88a72', '#a8683f', '#8f4a2a'],
    roundTrees: true,
    ground: ['#8a6a38', '#6b4a2a'],
    snow: false,
    stars: true,
    palette: 'autumn',
    types: { oak: 6, poplar: 2, birch: 1, spruce: 1 },
    decor: ['none', 'none', 'none', 'plant', 'plant', 'cat'],
    weather: leaves,
  }));
})(window.WW);
