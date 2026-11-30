const tg = (window.Telegram && window.Telegram.WebApp) || { ready() {}, expand() {}, initDataUnsafe: {}, CloudStorage: null };
tg.ready();
tg.expand();
if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();

const SIZE = 8, TYPES = 6, ROUND = 60;
const WILD = TYPES;
// ---------- Графика: картинки (WebP) или SVG ----------
let USE_IMAGES = true; // Включаем картинки
const ASSET_V = '8'; // Обновили версию
const ASSET_FILES = ['gems/gem-0', 'gems/gem-1', 'gems/gem-2', 'gems/gem-3', 'gems/gem-4', 'gems/gem-5',
  'specials/rocket-h', 'specials/rocket-v', 'specials/bomb', 'specials/lightning', 'specials/super'];
let imagesReady = false;

function preloadAssets() {
  const one = f => new Promise(res => {
    const im = new Image();
    im.onload = () => res(true); 
    im.onerror = () => res(false);
    im.src = 'assets/' + f + '.webp?v=' + ASSET_V;
  });
  const all = Promise.all(ASSET_FILES.map(one)).then(r => {
    return r.every(Boolean); // Если хоть одна картинка не загрузилась, вернет false
  });
  const timeout = new Promise(res => setTimeout(() => res(false), 3000)); // Ждем максимум 3 секунды
  return Promise.race([all, timeout]);
}

const fx = document.getElementById('fx');
let flashSet = new Set();
const sleep = ms => new Promise(res => setTimeout(res, ms));

// ---------- Языки ----------
const TXT = {
  ru: { play:'Играть', again:'Играть ещё', score:'Очки', time:'Время', hint:'Меняй соседние кристаллы местами и собирай комбинации!',
    over:'Раунд окончен', best:'Рекорд', newBest:'Новый рекорд!', coins:'COINS', rush:'RUSH POINTS',
    demo:'DEMO: награды не сохраняются', ad:'Удвоить за рекламу', adOff:'Реклама временно недоступна', hello:'Привет', noEnergy: 'Нет энергии!' },
  uk: { play:'Грати', again:'Грати ще', score:'Рахунок', time:'Час', hint:'Міняй сусідні кристали місцями та збирай комбінації!',
    over:'Раунд завершено', best:'Рекорд', newBest:'Новий рекорд!', coins:'COINS', rush:'RUSH POINTS',
    demo:'DEMO: нагороди не зберігаються', ad:'Подвоїти за рекламу', adOff:'Реклама тимчасово недоступна', hello:'Привіт', noEnergy: 'Немає енергії!' },
  en: { play:'Play', again:'Play again', score:'Score', time:'Time', hint:'Swap neighboring crystals and make matches!',
    over:'Round over', best:'Best', newBest:'New best!', coins:'COINS', rush:'RUSH POINTS',
    demo:'DEMO: rewards are not saved', ad:'Double with an ad', adOff:'Ads temporarily unavailable', hello:'Hello', noEnergy: 'No energy!' }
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

// ---------- Экономика ----------
const DEFAULT_STATE = { coins: 0, energy: 10, maxEnergy: 10, best: 0 };
let gameState = { ...DEFAULT_STATE };

async function loadState() {
  try {
    if (tg.CloudStorage) {
      tg.CloudStorage.getItem('mr_state', (err, res) => {
        if (!err && res) gameState = { ...DEFAULT_STATE, ...JSON.parse(res) };
      });
    } else {
      const saved = store('mr_state');
      if (saved) gameState = { ...DEFAULT_STATE, ...JSON.parse(saved) };
    }
  } catch (e) { console.warn('Save load error', e); }
}

function saveState() {
  const str = JSON.stringify(gameState);
  try {
    if (tg.CloudStorage) tg.CloudStorage.setItem('mr_state', str);
    else store('mr_state', str);
  } catch (e) { console.warn('Save error', e); }
}

function updateWalletHud() {
  const coinsEl = document.getElementById('coins');
  const energyEl = document.getElementById('energy');
  if (coinsEl) coinsEl.textContent = gameState.coins;
  if (energyEl) energyEl.textContent = gameState.energy + '/' + gameState.maxEnergy;
}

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
  spec = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  do { buildGrid(); } while (!hasMoves());
}

let cellEls = null;
function buildCells() {
  cellEls = [];
  boardEl.innerHTML = '';
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const gem = document.createElement('div');
      gem.className = 'gem';
      cell.appendChild(gem);
      cell.addEventListener('click', () => onTap(r, c));
      boardEl.appendChild(cell);
      cellEls.push({ cell, gem, cls: '', html: '', cellCls: 'cell' });
    }
  }
}

function render() {
  if (!cellEls) buildCells();
  const img = USE_IMAGES && imagesReady; // Если картинки не загрузились, рисуем SVG
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const e = cellEls[idx(r, c)];
      const isSel = selected && selected.r === r && selected.c === c;
      const cellCls = 'cell' + (isSel ? ' sel' : '');
      if (e.cellCls !== cellCls) { e.cell.className = cellCls; e.cellCls = cellCls; }
      let cls = 'gem', html = '';
      if (grid[r][c] !== null) {
        const sp = spec[r][c];
        if (img) cls += ' img' + (grid[r][c] < TYPES ? ' t' + grid[r][c] : '');
        if (sp) cls += ' sp-' + sp;
        if (flashSet.has(idx(r, c))) cls += ' flash';
        if (!img) {
          // Фоллбэк на SVG, если картинки не загрузились
          let inner;
          if (sp === 'lightning' || sp === 'super') {
            inner = '<use href="#' + sp + '"/>';
          } else {
            inner = '<use href="#gem' + grid[r][c] + '"/>';
            if (sp === 'rocketH') inner += '<use href="#rocket"/>';
            else if (sp === 'rocketV') inner += '<use href="#rocket" transform="rotate(-90 32 32)"/>';
            else if (sp === 'bomb') inner += '<use href="#bomb"/>';
          }
          html = '<svg viewBox="0 0 64 64">' + inner + '</svg>';
        }
      }
      if (e.html !== html) { e.gem.innerHTML = html; e.html = html; }
      if (e.cls !== cls) { e.gem.className = cls; e.cls = cls; }
    }
  }
}

// ... (остальной код игры: findRuns, applyGravity, resolve, trySwap, onTap и т.д. остаются без изменений) ...

// ---------- Комбинации ----------
function findRuns() {
  const runs = [];
  for (let r = 0; r < SIZE; r++) {
    let c = 0;
    while (c < SIZE) {
      let k = c + 1;
      while (k < SIZE && grid[r][k] === grid[r][c]) k++;
      if (k - c >= 3 && grid[r][c] !== null && grid[r][c] < TYPES) {
        const cells = []; for (let i = c; i < k; i++) cells.push(idx(r, i));
        runs.push({ cells, dir: 'h' });
      }
      c = k;
    }
  }
  for (let c = 0; c < SIZE; c++) {
    let r = 0;
    while (r < SIZE) {
      let k = r + 1;
      while (k < SIZE && grid[k][c] === grid[r][c]) k++;
      if (k - r >= 3 && grid[r][c] !== null && grid[r][c] < TYPES) {
        const cells = []; for (let i = r; i < k; i++) cells.push(idx(i, c));
        runs.push({ cells, dir: 'v' });
      }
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
      if (spec[r][c] === 'lightning' || spec[r][c] === 'super') return true;
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= SIZE || c2 >= SIZE) continue;
        if (spec[r][c] && spec[r2][c2]) return true;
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

// ---------- Эффекты ----------
function mk(cls) { const e = document.createElement('div'); e.className = cls; return e; }
function place(e, r, c) { e.style.left = ((c + 0.5) / SIZE * 100) + '%'; e.style.top = ((r + 0.5) / SIZE * 100) + '%'; }
function life(e, ms) { fx.appendChild(e); setTimeout(() => e.remove(), ms); }
function burst(r, c) {
  if (fx.childElementCount > 50) return;
  const b = mk('burst'); place(b, r, c); life(b, 520);
  for (let k = 0; k < 6; k++) {
    const s = mk('spark'); place(s, r, c);
    const a = Math.random() * 6.28, d = 20 + Math.random() * 26;
    s.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px');
    s.style.setProperty('--dy', Math.round(Math.sin(a) * d) + 'px');
    life(s, 520);
  }
}
function beam(kind, n) {
  if (fx.childElementCount > 50) return;
  const b = mk('beam ' + kind);
  if (kind === 'h') b.style.top = ((n + 0.5) / SIZE * 100) + '%'; else b.style.left = ((n + 0.5) / SIZE * 100) + '%';
  life(b, 520);
}
function popup(text, cls) { const p = mk('pop ' + (cls || '')); p.textContent = text; life(p, 950); }

// ---------- Усилители ----------
const NAMES = { rocketH: 'ROCKET!', rocketV: 'ROCKET!', bomb: 'BOMB!', lightning: 'LIGHTNING!', super: 'SUPER BOMB!' };
const POINTS = { rocketH: 50, rocketV: 50, bomb: 80, lightning: 100, super: 200 };
const isRocket = s => s === 'rocketH' || s === 'rocketV';

function area(r, c, rad) {
  const out = [];
  for (let rr = Math.max(0, r - rad); rr <= Math.min(SIZE - 1, r + rad); rr++)
    for (let cc = Math.max(0, c - rad); cc <= Math.min(SIZE - 1, c + rad); cc++) out.push(idx(rr, cc));
  return out;
}
const rowCells = r => Array.from({ length: SIZE }, (_, k) => idx(r, k));
const colCells = c => Array.from({ length: SIZE }, (_, k) => idx(k, c));
const allCells = () => Array.from({ length: SIZE * SIZE }, (_, i) => i);
function colorCells(ty) {
  const out = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (grid[r][c] === ty) out.push(idx(r, c));
  return out;
}
function mostCommonColor() {
  const n = Array(TYPES).fill(0);
  grid.forEach(row => row.forEach(v => { if (v !== null && v < TYPES) n[v]++; }));
  return n.indexOf(Math.max(...n));
}

function expand(clear, skip, spawnSet, hint) {
  const done = new Set(skip || []);
  const queue = [...clear];
  let bonus = 0;
  while (queue.length) {
    const i = queue.pop();
    if (done.has(i) || spawnSet.has(i)) continue;
    const r = Math.floor(i / SIZE), c = i % SIZE, s = spec[r][c];
    if (!s) continue;
    done.add(i);
    let add = [];
    if (s === 'rocketH') { add = rowCells(r); beam('h', r); }
    else if (s === 'rocketV') { add = colCells(c); beam('v', c); }
    else if (s === 'bomb') { add = area(r, c, 1); }
    else if (s === 'lightning') { add = colorCells(hint !== undefined ? hint : mostCommonColor()); add.forEach(j => burst(Math.floor(j / SIZE), j % SIZE)); }
    else if (s === 'super') { add = rowCells(r).concat(colCells(c), area(r, c, 2)); beam('h', r); beam('v', c); }
    bonus += POINTS[s];
    burst(r, c);
    add.forEach(j => { if (!clear.has(j)) { clear.add(j); queue.push(j); } });
  }
  return bonus;
}

function planSpawns(runs, swapIdx) {
  const spawn = [], used = new Set(), taken = new Set();
  const add = (i, kind) => { if (!taken.has(i)) { taken.add(i); spawn.push({ i, kind }); } };
  const hs = runs.filter(x => x.dir === 'h'), vs = runs.filter(x => x.dir === 'v');
  hs.forEach(h => vs.forEach(v => {
    if (used.has(h) || used.has(v)) return;
    const common = h.cells.find(i => v.cells.includes(i));
    if (common === undefined) return;
    used.add(h); used.add(v);
    add(common, 'bomb');
  }));
  runs.forEach(run => {
    if (used.has(run) || run.cells.length < 4) return;
    const pick = swapIdx.find(i => run.cells.includes(i));
    const i = pick !== undefined ? pick : run.cells[Math.floor(run.cells.length / 2)];
    add(i, run.cells.length >= 5 ? 'lightning' : (run.dir === 'h' ? 'rocketH' : 'rocketV'));
  });
  return spawn;
}

function buildCombo(a, b) {
  const ia = idx(a.r, a.c), ib = idx(b.r, b.c);
  const A = spec[a.r][a.c], B = spec[b.r][b.c];
  if (!(A && B)) {
    if (A === 'lightning' || B === 'lightning') {
      const lc = A === 'lightning' ? a : b, oc = A === 'lightning' ? b : a;
      return { clear: [idx(lc.r, lc.c)], hint: grid[oc.r][oc.c], label: 'LIGHTNING!' };
    }
    if (A === 'super' || B === 'super') {
      const sc = A === 'super' ? a : b;
      return { clear: [idx(sc.r, sc.c)] };
    }
    return null;
  }
  const skip = [ia, ib];
  if (A === 'super' || B === 'super') return { clear: allCells(), skip, label: 'SUPER BOMB!', bonus: 300 };
  if (A === 'lightning' && B === 'lightning') return { clear: allCells(), skip, label: 'MEGA LIGHTNING!', bonus: 300 };
  if (A === 'lightning' || B === 'lightning') {
    const lc = A === 'lightning' ? a : b, oc = A === 'lightning' ? b : a;
    const os = spec[oc.r][oc.c], ty = grid[oc.r][oc.c];
    const cells = colorCells(ty);
    cells.forEach(i => {
      const r = Math.floor(i / SIZE), c = i % SIZE;
      spec[r][c] = isRocket(os) ? (Math.random() < 0.5 ? 'rocketH' : 'rocketV') : 'bomb';
    });
    return { clear: cells.concat(idx(lc.r, lc.c)), skip: [idx(lc.r, lc.c)], convert: true, bonus: 150,
             label: isRocket(os) ? 'ROCKET STORM!' : 'MEGA BOMB!' };
  }
  if (isRocket(A) && isRocket(B)) {
    return { clear: rowCells(a.r).concat(rowCells(b.r), colCells(a.c), colCells(b.c)), skip, label: 'ROCKET COMBO!', bonus: 120 };
  }
  if (A === 'bomb' && B === 'bomb') {
    return { clear: area(b.r, b.c, 2), skip, spawn: [{ i: ib, kind: 'super' }], label: 'BIG BOOM!', bonus: 160 };
  }
  const cells = [];
  for (let k = -1; k <= 1; k++) {
    if (b.r + k >= 0 && b.r + k < SIZE) rowCells(b.r + k).forEach(i => cells.push(i));
    if (b.c + k >= 0 && b.c + k < SIZE) colCells(b.c + k).forEach(i => cells.push(i));
  }
  return { clear: cells, skip, label: 'CROSS BLAST!', bonus: 140 };
}

async function resolve(swapIdx, forced) {
  let combo = 0;
  while (true) {
    let clear, spawn = [], skip = [], bonus = 0, hint;
    if (forced) {
      clear = new Set(forced.clear); spawn = forced.spawn || []; skip = forced.skip || [];
      hint = forced.hint; bonus = forced.bonus || 0;
      if (forced.label) popup(forced.label, 'big');
      forced = null;
    } else {
      const runs = findRuns();
      if (!runs.length) break;
      clear = new Set();
      runs.forEach(run => run.cells.forEach(i => clear.add(i)));
      spawn = planSpawns(runs, swapIdx);
      if (spawn.length) popup(NAMES[spawn[0].kind], 'big');
    }
    combo++;
    if (combo >= 3) popup('COMBO x' + combo, 'combo');
    const spawnSet = new Set(spawn.map(s => s.i));
    bonus += expand(clear, skip, spawnSet, hint);
    spawn.forEach(s => clear.delete(s.i));
    score += clear.size * 10 * combo + bonus + spawn.length * 30;
    flashSet = clear;
    render();
    await sleep(140);
    flashSet = new Set();
    clear.forEach(i => { const r = Math.floor(i / SIZE), c = i % SIZE; grid[r][c] = null; spec[r][c] = null; });
    spawn.forEach(s => {
      const r = Math.floor(s.i / SIZE), c = s.i % SIZE;
      spec[r][c] = s.kind;
      if (s.kind === 'lightning' || s.kind === 'super') grid[r][c] = WILD;
      burst(r, c);
    });
    updateHud();
    render();
    await sleep(120);
    applyGravity();
    render();
    await sleep(220);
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
  const A = spec[a.r][a.c], B = spec[b.r][b.c];
  let forced = null;
  if ((A && B) || A === 'lightning' || B === 'lightning' || A === 'super' || B === 'super') forced = buildCombo(a, b);
  if (forced) {
    if (forced.convert) { render(); await sleep(380); }
    await resolve([], forced);
  } else if (!findRuns().length) {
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
  if (gameState.energy < 1) {
    popup(t('noEnergy'), 'combo');
    return; 
  }
  
  gameState.energy -= 1;
  saveState();
  updateWalletHud();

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
  
  const earnedCoins = Math.floor(score / 20);
  gameState.coins += earnedCoins;
  
  const prev = gameState.best || 0;
  const isBest = score > prev;
  if (isBest) gameState.best = score;
  
  saveState();
  updateWalletHud();
  
  lastResult = { score, best: Math.max(prev, score), isBest, coins: earnedCoins };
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
      '<div class="note">' + t('d
