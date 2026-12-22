'use strict';

/**
 * Settings after choosing a wallpaper (a scene, 'daily' or 'off'). `lastWallpaper` is what the
 * quick panel turns back on; `lastScene` is the scene that was showing before 'daily' was switched on.
 */
function chooseWallpaper(settings, value) {
  const next = { ...settings, wallpaper: value };
  if (value === 'daily' && !['off', 'daily'].includes(settings.wallpaper)) next.lastScene = settings.wallpaper;
  if (value !== 'off') next.lastWallpaper = value;
  return next;
}

module.exports = { chooseWallpaper };
