const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();
if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();

const SIZE = 8, TYPES = 6, ROUND = 60;
const sleep = ms => new Promise(res => setTimeout(res, ms));

// ---------- Языки ----------
const TXT = {
  ru: { play:'Играть', again:'Играть ещё', score:'Очки', time:'Время', hint:'Меняй соседние кристаллы местами и собирай комбинации!',
    over:'Раунд окончен', best:'Рекорд', newBest:'Новый рекорд!', coins:'COINS', rush:'RUSH POINTS',
    demo:'DEMO: награды не сохраняются', ad:'Удвоить за рекламу', adOff:'Реклама временно недоступна', hello:'Привет' },
  uk: { play:'Грати', again:'Грати ще', score:'Рахунок', time:'Час', hint:'Міняй сусідні кристали місцями та збирай комбінації!',
    over:'Раунд завершено', best:'Рекорд', newBest:'Новий рекорд!', coins:'COINS', rush:'RUSH POINTS',
    demo:'DEMO: нагороди не зберігаються', ad:'Подвоїти за рекламу', adOff:'Реклама тимчасово недоступна', hello:'Привіт' },
  en: { play:'Play', again:'Play again', score:'Score', time:'Time', hint:'Swap neighboring crystals and make matches!',
    over:'Round over', best:'Best', newBest:'New best!', coins:'COINS', rush:'RUSH POINTS',
    demo:'DEMO: rewards are not saved', ad:'Double with an ad', adOff:'Ads temporarily unavailable', hello:'Hello' }
};

function store(k, v) {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch (e) { return null; }
}

const user = tg.initDataUnsafe && tg.initDataUnsafe.user;
let lang = store('mr_lang');
if (!TXT[lang]) {
  const code = (user && user.language_code) || 'ru';
  lang = code.startsWith('uk') ? 'uk' : code.startsWith('en') ? 'en' : 'ru';
}
const t = k => TXT[lang][k];

// ---------- Состояние ----------
const boardEl = document.getElementById('board');
const overlayEl = document.getElementById('overlay');
let grid = [], spec = [], selected = null;
let busy = false, playing = false, timeUp = false, finished = false;
let score = 0, timeLeft = ROUND, timerId = null, mode = 'menu', lastResult = null;

function randomType() { return Math.floor(Math.random() * TYPES); }
const idx = (r, c) => r * SIZE + c;

// ---------- Поле ----------
function buildGrid() {
  grid = [];
  for (let r = 0; r < SIZE; r++) {
    grid[r] = [];
    for (let c = 0; c < SIZE; c++) {
      let ty;
      do {
        ty = randomType();
      } while (
        (c >= 2 && grid[r][c-1] === ty && grid[r][c-2] === ty) ||
        (r >= 2 && grid[r-1][c] === ty && grid[r-2][c] === ty)
      );
      grid[r][c] = ty;
    }
  }
}

function createGrid() {
  do { buildGrid(); } while (!hasMoves());
  spec = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
}

function render() {
  boardEl.innerHTML = '';
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('div');
      const isSel = selected && selected.r === r && selected.c === c;
      cell.className = 'cell' + (isSel ? ' sel' : '');
      const gem = document.createElement('div');
      let cls = 'gem';
      if (grid[r][c] !== null) {
        if (spec[r][c]) cls += ' sp-' + spec[r][c];
        gem.innerHTML = '<svg viewBox="0 0 64 64"><use href="#gem' + grid[r][c] + '"/></svg>';
      }
      gem.className = cls;
      cell.appendChild(gem);
      cell.addEventListener('click', () => onTap(r, c));
      boardEl.appendChild(cell);
    }
  }
}

// ---------- Комбинации ----------
function findRuns() {
  const runs = [];
  for (let r = 0; r < SIZE; r++) {
    let c = 0;
    while (c < SIZE) {
      let k = c + 1;
      while (k < SIZE && grid[r][k] === grid[r][c]) k++;
      if (k - c >= 3) { const run = []; for (let i = c; i < k; i++) run.push(idx(r, i)); runs.push(run); }
      c = k;
    }
  }
  for (let c = 0; c < SIZE; c++) {
    let r = 0;
    while (r < SIZE) {
      let k = r + 1;
      while (k < SIZE && grid[k][c] === grid[r][c]) k++;
      if (k - r >= 3) { const run = []; for (let i = r; i < k; i++) run.push(idx(i, c)); runs.push(run); }
      r = k;
    }
  }
  return runs;
}

function swapRaw(r1, c1, r2, c2) {
  const x = grid[r1][c1]; grid[r1][c1] = grid[r2][c2]; grid[r2][c2] = x;
}

function hasMoves() {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= SIZE || c2 >= SIZE) continue;
        swapRaw(r, c, r2, c2);
        const ok = findRuns().length > 0;
        swapRaw(r, c, r2, c2);
        if (ok) return true;
      }
    }
  }
  return false;
}

function applyGravity() {
  for (let c = 0; c < SIZE; c++) {
    let write = SIZE - 1;
    for (let r = SIZE - 1; r >= 0; r--) {
      if (grid[r][c] !== null) {
        grid[write][c] = grid[r][c];
        spec[write][c] = spec[r][c];
        write--;
      }
    }
    for (let r = write; r >= 0; r--) { grid[r][c] = randomType(); spec[r][c] = null; }
  }
}

async function resolve(swapIdx) {
  let combo = 0;
  while (true) {
    const runs = findRuns();
    if (!runs.length) break;
    combo++;
    const clear = new Set();
    const spawn = [];
    runs.forEach(run => {
      run.forEach(i => clear.add(i));
      if (run.length >= 4) {
        const pick = swapIdx.find(i => run.includes(i));
        spawn.push({ i: pick !== undefined ? pick : run[Math.floor(run.length / 2)],
                     kind: run.length >= 5 ? 'bomb' : 'line' });
      }
    });
    // цепная активация спецэлементов
    const queue = [...clear];
    while (queue.length) {
      const i = queue.pop();
      const r = Math.floor(i / SIZE), c = i % SIZE;
      const s = spec[r][c];
      if (!s) continue;
      const add = [];
      if (s === 'line') {
        for (let k = 0; k < SIZE; k++) { add.push(idx(r, k), idx(k, c)); }
      } else {
        const ty = grid[r][c];
        for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) if (grid[rr][cc] === ty) add.push(idx(rr, cc));
      }
      add.forEach(j => { if (!clear.has(j)) { clear.add(j); queue.push(j); } });
    }
    spawn.forEach(s => clear.delete(s.i));
    score += clear.size * 10 * combo + spawn.length * 20;
    clear.forEach(i => { const r = Math.floor(i / SIZE), c = i % SIZE; grid[r][c] = null; spec[r][c] = null; });
    spawn.forEach(s => { spec[Math.floor(s.i / SIZE)][s.i % SIZE] = s.kind; });
    updateHud();
    render();
    await sleep(230);
    applyGravity();
    render();
    await sleep(230);
    swapIdx = [];
  }
  if (!hasMoves()) { createGrid(); render(); }
}

function swapCells(a, b) {
  swapRaw(a.r, a.c, b.r, b.c);
  const s = spec[a.r][a.c]; spec[a.r][a.c] = spec[b.r][b.c]; spec[b.r][b.c] = s;
}

async function trySwap(a, b) {
  busy = true;
  swapCells(a, b);
  selected = null;
  render();
  await sleep(150);
  if (!findRuns().length) {
    swapCells(a, b);
    render();
  } else {
    await resolve([idx(a.r, a.c), idx(b.r, b.c)]);
  }
  busy = false;
  if (timeUp) finish();
}

function onTap(r, c) {
  if (busy || !playing) return;
  if (!selected) {
    selected = { r, c };
  } else if (selected.r === r && selected.c === c) {
    selected = null;
  } else if (Math.abs(selected.r - r) + Math.abs(selected.c - c) === 1) {
    trySwap(selected, { r, c });
    return;
  } else {
    selected = { r, c };
  }
  render();
}

// ---------- Раунд ----------
function updateHud() {
  document.getElementById('score').textContent = score;
  document.getElementById('time').textContent = timeLeft;
  const fill = document.getElementById('barFill');
  fill.style.width = (timeLeft / ROUND * 100) + '%';
  fill.className = timeLeft <= 10 ? 'low' : '';
}

function tick() {
  timeLeft--;
  updateHud();
  if (timeLeft <= 0) {
    clearInterval(timerId);
    playing = false;
    timeUp = true;
    selected = null;
    if (!busy) finish();
  }
}

function startGame() {
  score = 0; timeLeft = ROUND; timeUp = false; finished = false; playing = true; selected = null;
  createGrid();
  updateHud();
  render();
  overlayEl.className = '';
  clearInterval(timerId);
  timerId = setInterval(tick, 1000);
}

function finish() {
  if (finished) return;
  finished = true;
  playing = false;
  const prev = parseInt(store('mr_best') || '0', 10);
  const isBest = score > prev;
  if (isBest) store('mr_best', String(score));
  lastResult = { score, best: Math.max(prev, score), isBest, coins: Math.floor(score / 20) };
  mode = 'result';
  showOverlay();
}

// ---------- Экраны ----------
const esc = s => String(s).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

function langRow() {
  return '<div class="langs">' + ['ru', 'uk', 'en'].map(l =>
    '<button class="' + (l === lang ? 'on' : '') + '" onclick="setLang(\'' + l + '\')">' + l.toUpperCase() + '</button>').join('') + '</div>';
}

function showOverlay() {
  if (mode === 'menu') {
    overlayEl.innerHTML = '<h2>MATCH RUSH</h2><div class="row">' + (user ? t('hello') + ', ' + esc(user.first_name) + '!' : t('hint')) + '</div>' +
      '<button class="btn" onclick="startGame()">' + t('play') + '</button>' + langRow() +
      '<div class="note">' + t('demo') + '</div>';
  } else {
    const r = lastResult;
    overlayEl.innerHTML = '<h2>' + t('over') + '</h2><div class="big">' + r.score + '</div>' +
      '<div class="row">' + (r.isBest ? t('newBest') : t('best') + ': ' + r.best) + '</div>' +
      '<div class="row">+' + r.score + ' ' + t('rush') + ' · +' + r.coins + ' ' + t('coins') + '</div>' +
      '<button class="btn off" disabled>' + t('adOff') + '</button>' +
      '<button class="btn" onclick="startGame()">' + t('again') + '</button>' + langRow() +
      '<div class="note">' + t('demo') + '</div>';
  }
  overlayEl.className = 'show';
}

function applyTexts() {
  document.documentElement.lang = lang;
  document.getElementById('lblScore').textContent = t('score');
  document.getElementById('lblTime').textContent = t('time');
  document.getElementById('hint').textContent = t('hint');
}

function setLang(l) {
  lang = l;
  store('mr_lang', l);
  applyTexts();
  if (!playing) showOverlay();
}

// ---------- Старт ----------
createGrid();
render();
applyTexts();
updateHud();
showOverlay();
