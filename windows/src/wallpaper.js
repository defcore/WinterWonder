'use strict';
/* Live wallpaper of one display: the shared engine plus the scene and icon updates from the main process. */

const params = new URLSearchParams(location.search);
WWWallpaper.start(document.getElementById('c'), { scene: params.get('scene') || 'ski', time: params.get('time') || 'auto' });
window.ww.on('wallpaper:time', (mode) => WWWallpaper.setTimeMode(mode));
window.ww.on('wallpaper:scene', (id) => WWWallpaper.setScene(id));
window.ww.on('wallpaper:icons', (list) => WWWallpaper.setIcons(list));
window.ww.send('wallpaper:ready', Number(params.get('display')));
