'use strict';

// Quick panel shown from the tray icon: tiles for the everyday actions, the rest is in the settings window.

let current = null;
const panel = document.getElementById('panel');

const t = (key, ...args) => window.WWI18N.t(current?.lang || 'en', key, ...args);

function countdownPill(days) {
  if (days >= 2) return t('quick.days', days);
  if (days === 1) return t('quick.tomorrow');
  if (days === 0) return t('countdown.short.today');
  return t('quick.after');
}

function setChip(id, on, subtitle) {
  const el = document.getElementById(id);
  el.classList.toggle('on', on);
  el.setAttribute('aria-pressed', String(on));
  el.querySelector('small').textContent = subtitle;
}

function wallpaperText(scene) {
  if (scene === 'off') return t('quick.off');
  if (scene === 'daily') return t('quick.wallpaperDaily');
  return t(`wallpaper.${scene}`);
}

function apply(settings) {
  current = settings;
  document.documentElement.lang = settings.lang || 'en';
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  document.getElementById('quit').setAttribute('aria-label', t('action.quit'));
  document.getElementById('quit').title = t('action.quit');
  document.getElementById('pill').textContent = countdownPill(settings.daysToEve);

  const snow = !!settings.snowEnabled;
  document.getElementById('snow').setAttribute('aria-pressed', String(snow));
  document.getElementById('snowDot').className = `dot ${snow ? 'light' : 'dim'}`;
  document.getElementById('snowSub').textContent = snow ? t('quick.on') : t('quick.off');

  const advent = document.getElementById('adventSub');
  advent.textContent = settings.adventPending ? t('quick.adventDoor', settings.adventPending) : t('quick.adventOpen');
  advent.classList.toggle('waiting', !!settings.adventPending);

  setChip('hats', !!settings.windowHats, settings.windowHats ? t('quick.hatsOn') : t('quick.off'));
  setChip('lights', true, t(`light.${settings.lightMode}`));
  setChip('wallpaper', settings.wallpaper !== 'off', wallpaperText(settings.wallpaper));
  setChip('sounds', !!settings.sounds, settings.sounds ? t('quick.soundsOn') : t('quick.muted'));

  for (const el of document.querySelectorAll('[data-key]')) el.value = settings[el.dataset.key];
  reportSize();
}

function applyUpdate(u) {
  const install = document.getElementById('updateInstall');
  install.hidden = !u.offer;
  install.textContent = u.offer || '';
  reportSize();
}

/** Tells the main process the panel's height, so the window fits it. */
function reportSize() {
  window.ww.send('quick:size', Math.ceil(panel.getBoundingClientRect().height));
}

const setSetting = (key, value) => window.ww.send('settings:set', { key, value });

document.getElementById('snow').addEventListener('click', () => setSetting('snowEnabled', !current.snowEnabled));
document.getElementById('hats').addEventListener('click', () => setSetting('windowHats', !current.windowHats));
document.getElementById('sounds').addEventListener('click', () => setSetting('sounds', !current.sounds));
document.getElementById('lights').addEventListener('click', () => window.ww.send('lights:next'));
document.getElementById('wallpaper').addEventListener('click', () => window.ww.send('wallpaper:toggle'));
document.getElementById('updateInstall').addEventListener('click', () => window.ww.send('update:install'));

for (const el of document.querySelectorAll('[data-key]')) {
  el.addEventListener('input', () => setSetting(el.dataset.key, parseFloat(el.value)));
}

for (const el of document.querySelectorAll('[data-action]')) {
  el.addEventListener('click', () => {
    const a = el.dataset.action;
    if (a === 'deco') window.ww.send('deco:set', true);
    else if (a === 'settings') window.ww.send('settings:open');
    else window.ww.send('action', a);
    // Actions that open something else close the panel; the quick ones (blizzard, santa, …) keep it open.
    if (['deco', 'advent', 'settings'].includes(a)) window.ww.send('quick:hide');
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.ww.send('quick:hide');
});

window.ww.on('settings', apply);
window.ww.on('update', applyUpdate);

(async () => {
  apply(await window.ww.invoke('settings:get'));
  applyUpdate(await window.ww.invoke('update:get'));
})();
