'use strict';

let currentLang = null;

async function translate(lang) {
  if (lang === currentLang) return;
  currentLang = lang;
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = window.WWI18N.t(lang, el.dataset.i18n);
  document.getElementById('countdown').textContent = await window.ww.invoke('countdown');
}

function apply(settings) {
  translate(settings.lang || 'en');
  const p = settings.adventPending;
  document.getElementById('adventBadge').textContent = p ? `· ${window.WWI18N.t(settings.lang || 'en', 'advent.badge', p)}` : '';
  // Claude usage status line; the setup button shows while there is no data.
  const t = (key) => window.WWI18N.t(settings.lang || 'en', key);
  const u = settings.usage || {};
  const hasUsage = u.fiveHour != null || u.sevenDay != null;
  const part = (key, v) => `${t(key)}: ${v == null ? '–' : `${Math.round(v)} %`}`;
  document.getElementById('usageStatus').textContent = hasUsage
    ? `${part('usage.five', u.fiveHour)} · ${part('usage.week', u.sevenDay)} ${t('usage.used')}`
    : t('usage.noData');
  document.getElementById('usageSetup').hidden = hasUsage;
  for (const el of document.querySelectorAll('[data-key]')) {
    const v = settings[el.dataset.key];
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  }
}

for (const el of document.querySelectorAll('[data-key]')) {
  const key = el.dataset.key;
  const send = () => {
    let value = el.value;
    if (el.type === 'checkbox') value = el.checked;
    else if (el.type === 'range') value = parseFloat(el.value);
    window.ww.send('settings:set', { key, value });
  };
  el.addEventListener(el.type === 'range' ? 'input' : 'change', send);
}

for (const el of document.querySelectorAll('[data-action]')) {
  el.addEventListener('click', (e) => {
    e.preventDefault();
    const a = el.dataset.action;
    if (a === 'deco') window.ww.send('deco:set', true);
    else if (a === 'quit') window.ww.send('action', 'quit');
    else window.ww.send('action', a);
  });
}

// Update status line and the install button (shown while a newer version waits).
function applyUpdate(u) {
  const t = (key, ...args) => window.WWI18N.t(currentLang || 'en', key, ...args);
  let text = t('update.current', u.current);
  if (u.status === 'checking') text = t('update.checking');
  else if (u.status === 'upToDate') text = t('update.upToDate', u.current);
  else if (u.status === 'failed') text = t('update.failed');
  else if (u.status === 'downloading') text = t('update.downloading', u.version);
  else if (u.status === 'ready' || u.status === 'available') text += ` → ${u.version}`;
  document.getElementById('updateStatus').textContent = text;
  document.getElementById('updateCheck').disabled = u.status === 'checking' || u.status === 'downloading';
  const install = document.getElementById('updateInstall');
  install.hidden = !u.offer;
  install.textContent = u.offer || '';
}
document.getElementById('updateCheck').addEventListener('click', () => window.ww.send('update:check'));
document.getElementById('updateInstall').addEventListener('click', () => window.ww.send('update:install'));

window.ww.on('settings', apply);
window.ww.on('update', applyUpdate);
window.ww.on('load', (l) => {
  document.getElementById('loadStatus').textContent = `CPU: ${Math.round(l.cpu)} % · RAM: ${Math.round(l.memory)} %`;
});

(async () => {
  apply(await window.ww.invoke('settings:get'));
  applyUpdate(await window.ww.invoke('update:get'));
})();
