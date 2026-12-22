'use strict';
/*
 * A snowed-in town on a hillside in front of misty woods, in the blue hour. Windows light up and go
 * dark, people move behind them, chimneys smoke and warm light shines up between the houses.
 */
(function (WW) {
  WW.scene('hillside', (env) => WW.HillTown(env, {
    seed: 1224,
    walls: ['#7f94a8', '#a98f78', '#8a4f45', '#6f7f90', '#c0a98a', '#5f7488', '#94604f', '#b7b3a8'],
    roofs: [['#eef3fa', '#c3d1e3', 'rgba(130,150,185,0.25)'], ['#e6edf7', '#b7c7dd', 'rgba(130,150,185,0.25)']],
    frame: '#e9e2d3',
    sky: ['#7f9db8', '#a9c0d2', '#cfdde8'],
    mist: [205, 220, 232],
    far: ['#9db5c6', '#7f9cb0', '#5d7f95'],
    ground: ['#eef3fa', '#dbe5f1'],
    snow: true,
    stars: false,
    palette: 'day',
    types: { spruce: 5, fir: 4, pine: 1, snowy: 1, birch: 1 },
    weather: (W, H) => WW.Snowfall(Math.round((W * H) / 4200), W, H),
  }));
})(window.WW);
