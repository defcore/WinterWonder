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

window.ww.on('settings', apply);

(async () => {
  apply(await window.ww.invoke('settings:get'));
})();
