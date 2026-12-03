'use strict';
/* Advent calendar window: 24 doors, one per December day. Opening is handled by the main process. */

// Door positions in the 6 x 4 grid, mixed up like a real advent calendar (same as the macOS app).
const LAYOUT = [7, 15, 1, 22, 10, 18, 3, 13, 20, 5, 24, 9, 16, 2, 11, 19, 6, 14, 23, 8, 17, 4, 21, 12];
const ICONS = {
  goldSnow: '✨', cookieRain: '🍪', santa: '🎅', discoLights: '🪩',
  shootingStars: '🌠', plow: '🚜', giantFlakes: '❄️', confetti: '🎉',
};
const PALETTE = [['#c71f29', '#850a14'], ['#1f804a', '#0a4f2b'], ['#e0a32e', '#a3690f'], ['#2e54a8', '#172e70']];

let state = { lang: 'en', today: 0, opened: [], pending: 0, year: new Date().getFullYear() };
let selected = 0;
let note = '';
const cells = new Map();

const tr = (key, ...args) => window.WWI18N.t(state.lang, key, ...args);
const doors = () => window.WWI18N.advent(state.lang);

function icon(d) {
  if (d.kind === 'sticker' || d.kind === 'finale') return d.value;
  if (d.kind === 'joke') return '😄';
  return ICONS[d.value] || '🎁';
}

function statusText() {
  if (!state.today) return tr('advent.before');
  if (state.pending) return tr('advent.today', state.pending);
  if (state.opened.length >= 24) return tr('advent.allOpen');
  if (state.today < 24) return tr('advent.tomorrow', state.today + 1);
  return tr('advent.missed');
}

function buildGrid() {
  const grid = document.getElementById('grid');
  for (const day of LAYOUT) {
    const [c1, c2] = PALETTE[(day * 7) % PALETTE.length];
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.innerHTML = '<div class="inside emoji"></div><div class="door"><span class="star">✦</span><span class="num"></span><span class="lock emoji">🔒</span></div>';
    cell.querySelector('.door').style.background = `linear-gradient(${c1}, ${c2})`;
    cell.querySelector('.num').textContent = day;
    cell.onclick = () => tap(day);
    grid.appendChild(cell);
    cells.set(day, cell);
  }
}

function render() {
  document.title = tr('advent.title');
  document.documentElement.lang = state.lang;
  document.getElementById('title').textContent = `🎄 ${tr('advent.title')} ${state.year}`;
  document.getElementById('status').textContent = statusText();
  const list = doors();
  for (const [day, cell] of cells) {
    const open = state.opened.includes(day);
    cell.classList.toggle('open', open);
    cell.classList.toggle('locked', day > state.today);
    cell.classList.toggle('today', day === state.today);
    cell.querySelector('.inside').textContent = icon(list[day - 1]);
    cell.querySelector('.lock').style.display = day > state.today ? '' : 'none';
  }
  const msg = document.getElementById('message');
  msg.innerHTML = '';
  if (selected) {
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = tr('advent.door', selected);
    const text = document.createElement('div');
    text.className = 'text';
    text.textContent = list[selected - 1].text;
    msg.append(title, text);
  } else {
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = note || tr('advent.hint');
    msg.append(hint);
  }
}

async function tap(day) {
  note = '';
  if (day > state.today) {
    selected = 0;
    note = tr('advent.locked', day, day);
    const cell = cells.get(day);
    cell.classList.remove('shake');
    void cell.offsetWidth; // restart the animation
    cell.classList.add('shake');
    render();
    return;
  }
  selected = day;
  state = await window.ww.invoke('advent:open', day);
  render();
}

function snowDots() {
  // Fixed pseudo-random snow dots in the background.
  let seed = 7;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 80; i++) {
    const d = document.createElement('div');
    const r = 1 + next() * 2.5;
    d.className = 'dot';
    d.style.cssText = `left:${next() * 100}%;top:${next() * 100}%;width:${r}px;height:${r}px;opacity:${0.08 + next() * 0.18}`;
    document.body.appendChild(d);
  }
}

window.ww.on('advent:state', (s) => {
  state = s;
  render();
});

window.ww.on('settings', (s) => {
  if (s.lang !== state.lang) {
    state.lang = s.lang;
    render();
  }
});

(async () => {
  snowDots();
  buildGrid();
  state = await window.ww.invoke('advent:get');
  render();
})();
