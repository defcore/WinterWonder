'use strict';

// Settings window: areas in the sidebar, their options on the right, and a search across all areas.

// Same colors as PALETTES in overlay.js (the first four of each).
const PALETTE_DOTS = {
  classic: ['#ff2626', '#1ae64d', '#ffcc33', '#3380ff'],
  warm: ['#ffd98c', '#ffc773'],
  rainbow: ['#ff3b30', '#ff9500', '#ffcc00', '#34c759'],
  ice: ['#99d9ff', '#ffffff', '#4d99ff'],
};

const $ = (id) => document.getElementById(id);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const search = $('search');

let current = null;
let updateText = '';
let pane = 'snow';

const t = (key, ...args) => window.WWI18N.t(current?.lang || 'en', key, ...args);
const setSetting = (key, value) => window.ww.send('settings:set', { key, value });

/** Name of a scene without the emoji its string starts with. */
const sceneName = (id) => t(`wallpaper.${id}`).replace(/^\S+ /, '');

const percent = (v) => `${Math.round(v * 100)} %`;
const FORMATS = {
  percent,
  factor: (v) => `${new Intl.NumberFormat(current.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v)} ×`,
  pixels: (v) => `${Math.round(v)} px`,
  wind: (v) => (Math.abs(v) < 0.005 ? percent(0) : `${v < 0 ? '←' : '→'} ${percent(Math.abs(v))}`),
};

// ---------------------------------------------------------------- building the option buttons

for (const box of all('.choice')) {
  const options = box.dataset.options.split(' ');
  box.setAttribute('role', 'group');
  box.style.gridTemplateColumns = `repeat(${box.dataset.columns || options.length}, 1fr)`;
  for (const value of options) {
    const button = document.createElement('button');
    button.dataset.value = value;
    if (box.dataset.key === 'lightPalette') {
      const dots = document.createElement('span');
      dots.className = 'dots';
      for (const color of PALETTE_DOTS[value]) {
        const dot = document.createElement('i');
        dot.style.background = color;
        dots.append(dot);
      }
      button.append(dots);
    }
    const text = document.createElement('span');
    text.dataset.i18n = box.dataset.prefix + value;
    button.append(text);
    button.addEventListener('click', () => setSetting(box.dataset.key, value));
    box.append(button);
  }
}

for (const box of all('[data-scenes]')) {
  for (const id of box.dataset.scenes.split(' ')) {
    const button = document.createElement('button');
    button.className = 'scene';
    button.dataset.scene = id;
    const img = document.createElement('img');
    img.src = `thumbs/${id}.jpg`;
    img.alt = '';
    button.append(img, document.createElement('span'));
    button.addEventListener('click', () => setSetting('wallpaper', id));
    box.append(button);
  }
}

// ---------------------------------------------------------------- showing settings

function translate() {
  document.documentElement.lang = current.lang;
  for (const el of all('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of all('.choice [data-i18n]')) el.dataset.text = el.textContent;
  for (const el of all('[data-label]')) el.setAttribute('aria-label', t(el.dataset.label));
  for (const el of all('.scene')) el.querySelector('span').textContent = sceneName(el.dataset.scene);
  search.placeholder = t('settings.search');
  search.setAttribute('aria-label', t('settings.search'));
}

function countdown(days) {
  if (days >= 2) return t('quick.days', days);
  if (days === 1) return t('quick.tomorrow');
  if (days === 0) return t('countdown.short.today');
  return t('quick.after');
}

/** One line under the area's title that sums up its current state. */
function statusText(s) {
  const off = t('quick.off');
  switch (pane) {
    case 'snow': return s.snowEnabled ? `${t('set.intensity')} ${percent(s.intensity)}` : off;
    case 'pile': return s.pileOnWindows || s.pileOnGround ? `${t('set.maxPile')} ${FORMATS.pixels(s.maxPile)}` : off;
    case 'lights': return `${t(`light.${s.lightMode}`)}, ${t(`palette.${s.lightPalette}`)}`;
    case 'wallpaper':
      if (s.wallpaper === 'off') return off;
      return s.wallpaper === 'daily' ? t('quick.wallpaperDaily') : sceneName(s.wallpaper);
    case 'fun': {
      const active = [
        s.santa !== 'off' && t('quick.santa'), s.plow !== 'off' && t('quick.plow'),
        s.windowHats && t('quick.hats'), s.sounds && t('quick.sounds'),
      ];
      return active.filter(Boolean).join(', ') || off;
    }
    case 'auto': return [s.loadSnow && t('set.loadSnow'), s.usageSnow && t('set.usageSnow')].filter(Boolean).join(', ') || off;
    default: return updateText;
  }
}

const isOn = (key) => (key === 'wallpaper' ? current.wallpaper !== 'off' : !!current[key]);

/** Lower case without accents, so "intensita" finds "Intensità". */
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Shows the rows of the open area, or every row that matches the search text. */
function render() {
  if (!current) return;
  const query = plain(search.value.trim());
  let hits = 0;
  for (const section of all('section')) {
    const heading = section.querySelector('h2');
    const area = t(`pane.${section.dataset.pane}`);
    const group = t(heading.dataset.i18n);
    heading.textContent = query ? `${area} › ${group}` : group;
    const inHeading = plain(`${area} ${group}`).includes(query);
    let shown = 0;
    for (const row of section.querySelector('.card').children) {
      const usable = !row.dataset.needs || isOn(row.dataset.needs);
      const scenes = all('.scene', row);
      let visible;
      if (!query) visible = section.dataset.pane === pane && usable;
      else visible = inHeading || (scenes.length ? scenes : [row]).some((el) => plain(el.textContent).includes(query));
      for (const el of scenes) el.hidden = !!query && !inHeading && !plain(el.textContent).includes(query);
      row.hidden = !visible;
      // Scenes stay clickable: picking one turns the wallpaper on.
      const locked = !usable && !scenes.length;
      row.classList.toggle('unusable', locked);
      for (const el of all('input, select, .choice button', row)) el.disabled = locked;
      if (visible) shown += 1;
    }
    section.hidden = !shown;
    hits += shown;
  }
  for (const tab of all('.tab')) {
    if (!query && tab.dataset.tab === pane) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  $('title').textContent = query ? t('settings.results') : t(`pane.${pane}`);
  $('status').textContent = query ? (hits ? '' : t('settings.noResults')) : statusText(current);
}

function apply(settings) {
  const languageChanged = settings.lang !== current?.lang;
  current = settings;
  if (languageChanged) translate();
  $('countdown').textContent = countdown(settings.daysToEve);

  for (const el of all('[data-key]')) {
    const value = settings[el.dataset.key];
    if (el.classList.contains('choice')) {
      for (const b of all('button', el)) b.setAttribute('aria-pressed', String(b.dataset.value === value));
    } else if (el.type === 'checkbox') {
      el.checked = !!value;
    } else {
      el.value = value;
      if (el.type === 'range') el.nextElementSibling.textContent = FORMATS[el.dataset.format || 'percent'](value);
    }
  }
  $('wallpaperOn').checked = settings.wallpaper !== 'off';
  $('wallpaperDaily').checked = settings.wallpaper === 'daily';
  for (const el of all('.scene')) el.setAttribute('aria-pressed', String(el.dataset.scene === settings.wallpaper));

  // Claude usage status line; the setup button shows while there is no data.
  const u = settings.usage || {};
  const hasUsage = u.fiveHour != null || u.sevenDay != null;
  const part = (key, v) => `${t(key)}: ${v == null ? '–' : `${Math.round(v)} %`}`;
  $('usageStatus').textContent = hasUsage
    ? `${part('usage.five', u.fiveHour)} · ${part('usage.week', u.sevenDay)} ${t('usage.used')}`
    : t('usage.noData');
  $('usageSetup').hidden = hasUsage;
  render();
}

// Update status line and the install button (shown while a newer version waits).
function applyUpdate(u) {
  let text = t('update.current', u.current);
  if (u.status === 'checking') text = t('update.checking');
  else if (u.status === 'upToDate') text = t('update.upToDate', u.current);
  else if (u.status === 'failed') text = t('update.failed');
  else if (u.status === 'downloading') text = t('update.downloading', u.version);
  else if (u.status === 'ready' || u.status === 'available') text += ` → ${u.version}`;
  updateText = text;
  $('updateStatus').textContent = text;
  $('updateCheck').disabled = u.status === 'checking' || u.status === 'downloading';
  $('updateInstall').hidden = !u.offer;
  $('updateInstall').textContent = u.offer || '';
  render();
}

// ---------------------------------------------------------------- input

for (const el of all('input[data-key], select[data-key]')) {
  el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
    let value = el.value;
    if (el.type === 'checkbox') value = el.checked;
    else if (el.type === 'range') value = parseFloat(el.value);
    setSetting(el.dataset.key, value);
  });
}
$('wallpaperOn').addEventListener('change', () => window.ww.send('wallpaper:toggle'));
$('wallpaperDaily').addEventListener('change', (e) => setSetting('wallpaper', e.target.checked ? 'daily' : current.lastScene));

for (const el of all('[data-action]')) el.addEventListener('click', () => window.ww.send('action', el.dataset.action));
$('updateCheck').addEventListener('click', () => window.ww.send('update:check'));
$('updateInstall').addEventListener('click', () => window.ww.send('update:install'));

search.addEventListener('input', () => {
  render();
  $('scroll').scrollTop = 0;
});
for (const tab of all('.tab')) {
  tab.addEventListener('click', () => {
    pane = tab.dataset.tab;
    search.value = '';
    render();
    $('scroll').scrollTop = 0;
  });
}

window.ww.on('settings', apply);
window.ww.on('update', applyUpdate);
window.ww.on('load', (l) => {
  $('loadStatus').textContent = `CPU: ${Math.round(l.cpu)} % · RAM: ${Math.round(l.memory)} %`;
});

(async () => {
  apply(await window.ww.invoke('settings:get'));
  applyUpdate(await window.ww.invoke('update:get'));
})();
