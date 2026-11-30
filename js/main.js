import { HoleGame } from './game.js';
import { LEVELS } from './levels.js';
import { ITEM_CATALOG } from './models.js';
import { sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('holezen.' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('holezen.' + k, JSON.stringify(v)); } catch (_) { /* ignore */ } },
};

let game;
try {
  game = new HoleGame($('game-canvas'), {
    onLevel(level, missions, index) {
      $('level-label').textContent = `${level.emoji} ${index + 1}. ${level.name}`;
      store.set('level', index);
      buildMissions(missions);
      $('win-modal').classList.add('hidden');
    },
    onMissions(missions, changed) { updateMissions(missions, changed); },
    onProgress({ tier, frac }) {
      $('hole-tier').textContent = 'Ур. ' + tier;
      $('growth-fill').style.width = Math.max(6, frac * 100) + '%';
    },
    onSwallow({ def, isTarget, x, y }) {
      popup(isTarget ? `+1 ${def.emoji}` : '+', x, y, isTarget ? 'target' : '');
    },
    onTierUp(x, y) { popup('Дыра выросла! ⬆', x, y, 'grow'); },
    onWin({ eaten, size, levelIndex }) {
      const done = new Set(store.get('done', []));
      done.add(levelIndex);
      store.set('done', [...done]);
      $('stat-eaten').textContent = eaten;
      $('stat-size').textContent = size.toFixed(1) + 'x';
      const last = levelIndex === LEVELS.length - 1;
      $('win-title').textContent = last ? 'Все уровни пройдены!' : 'Уровень пройден!';
      $('btn-next-level').textContent = last ? 'Начать сначала ↺' : 'Следующий уровень →';
      $('win-modal').classList.remove('hidden');
    },
    onFirstMove() { $('hint-toast').classList.add('fade-out'); },
  });
} catch (err) {
  document.body.insertAdjacentHTML('beforeend',
    '<div style="position:fixed;inset:0;display:grid;place-items:center;padding:24px;text-align:center;font:600 16px sans-serif;color:#0f172a;z-index:99">Не удалось запустить 3D (WebGL). Попробуй Safari/Chrome последней версии.<br><small>' + String(err) + '</small></div>');
  throw err;
}

function buildMissions(missions) {
  const bar = $('missions-bar');
  bar.innerHTML = '';
  missions.forEach((m) => {
    const d = ITEM_CATALOG[m.type];
    const el = document.createElement('div');
    el.className = 'mission-chip';
    el.dataset.type = m.type;
    el.innerHTML = `<span class="mission-emoji">${d.emoji}</span><span class="mission-info"><span class="mission-name">${d.name}</span><span class="mission-count">0/${m.target}</span></span>`;
    bar.appendChild(el);
  });
}

function updateMissions(missions, changed) {
  missions.forEach((m) => {
    const el = document.querySelector(`.mission-chip[data-type="${m.type}"]`);
    if (!el) return;
    const done = m.count >= m.target;
    el.querySelector('.mission-count').textContent = done ? `✓ ${m.target}/${m.target}` : `${m.count}/${m.target}`;
    el.classList.toggle('done', done);
    if (changed === m.type) {
      el.classList.add('pop');
      setTimeout(() => el.classList.remove('pop'), 220);
    }
  });
}

function popup(text, x, y, cls) {
  const el = document.createElement('div');
  el.className = 'float-popup ' + cls;
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  $('popups-layer').appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function openLevels() {
  const done = new Set(store.get('done', []));
  const grid = $('levels-grid');
  grid.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const b = document.createElement('button');
    b.className = 'level-row-btn' + (i === game.levelIndex ? ' active' : '');
    const goals = lv.missions.map((m) => ITEM_CATALOG[m.type].emoji + '×' + m.count).join('  ');
    b.innerHTML = `<span><div class="level-row-title">${i + 1}. ${lv.full || lv.name}</div><div class="level-row-sub">${goals}</div></span><span class="level-row-icon">${done.has(i) ? '✅' : lv.emoji}</span>`;
    b.addEventListener('click', () => { $('levels-modal').classList.add('hidden'); game.loadLevel(i); });
    grid.appendChild(b);
  });
  $('levels-modal').classList.remove('hidden');
}

sound.enabled = store.get('sound', true);
$('btn-sound').textContent = sound.enabled ? '🔊' : '🔇';
$('btn-sound').addEventListener('click', () => {
  const on = sound.toggle();
  $('btn-sound').textContent = on ? '🔊' : '🔇';
  store.set('sound', on);
  sound.unlock();
});
$('btn-restart').addEventListener('click', () => game.restart());
$('btn-levels').addEventListener('click', openLevels);
$('btn-close-levels').addEventListener('click', () => $('levels-modal').classList.add('hidden'));
$('btn-next-level').addEventListener('click', () => game.loadLevel(game.levelIndex + 1));
$('btn-replay-level').addEventListener('click', () => game.restart());

game.loadLevel(store.get('level', 0));
window.__game = game; // handy for debugging

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
