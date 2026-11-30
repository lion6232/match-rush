const tg = (window.Telegram && window.Telegram.WebApp) || { ready() {}, expand() {}, initDataUnsafe: {} };
tg.ready(); tg.expand();

const SIZE = 8, TYPES = 6, ROUND = 60;
const WILD = TYPES;
let USE_IMAGES = true;
const ASSET_V = '100'; // Новая версия для сброса кеша
let imagesReady = false;

const boardEl = document.getElementById('board'), overlayEl = document.getElementById('overlay'), fx = document.getElementById('fx');
let grid = [], spec = [], selected = null, busy = false, playing = false, timeUp = false, finished = false;
let score = 0, timeLeft = ROUND, timerId = null, flashSet = new Set();
const sleep = ms => new Promise(res => setTimeout(res, ms));
let gameState = { coins: 1250, energy: 10, maxEnergy: 10 };

// Языки
const TXT = {
  ru: { play:'Играть', again:'Играть ещё', score:'Очки', time:'Время', over:'Раунд окончен', hello:'Привет', noEnergy: 'Нет энергии!' },
  uk: { play:'Грати', again:'Грати ще', score:'Рахунок', time:'Час', over:'Раунд завершено', hello:'Привіт', noEnergy: 'Немає енергії!' },
  en: { play:'Play', again:'Play again', score:'Score', time:'Time', over:'Round over', hello:'Hello', noEnergy: 'No energy!' }
};
let lang = localStorage.getItem('mr_lang') || 'ru';
const t = k => TXT[lang][k];

function updateTexts() {
  document.getElementById('lblScore').textContent = t('score');
  document.getElementById('lblTime').textContent = t('time');
  if (!playing && !finished) {
    overlayEl.innerHTML = '<h2>MATCH RUSH</h2><div class="row">' + (tg.initDataUnsafe?.user ? t('hello') + ', ' + tg.initDataUnsafe.user.first_name + '!' : '') + '</div>' +
      '<button class="btn" onclick="startGame()">' + t('play') + '</button>' +
      '<div id="langs" style="display:flex; gap:10px; margin-top:10px;">' +
      ['ru','uk','en'].map(l => '<button class="lang-btn" onclick="setLang(\''+l+'\')">' + l.toUpperCase() + '</button>').join('') +
      '</div><div class="note">DEMO: награды не сохраняются</div>';
  } else if (finished) {
    const earned = Math.floor(score / 20);
    overlayEl.innerHTML = '<h2>' + t('over') + '</h2><div class="big">' + score + '</div><div class="row">+' + earned + ' 🪙</div><button class="btn" onclick="startGame()">' + t('again') + '</button><div class="note">DEMO</div>';
  }
}

function setLang(l) {
  lang = l; localStorage.setItem('mr_lang', l);
  updateTexts();
}

function updateWallet() {
  document.getElementById('coins').textContent = gameState.coins;
  document.getElementById('energy').textContent = gameState.energy + '/' + gameState.maxEnergy;
}
const idx = (r, c) => r * SIZE + c;
const randomType = () => Math.floor(Math.random() * TYPES);

// --- ОБНОВЛЕННАЯ ФУНКЦИЯ ЗАГРУЗКИ ВАШИХ JPG ---
function preloadAssets() {
  const files = [
    'gems/IMG_20261130_113035_602.jpg',
    'gems/IMG_20261130_113039_453.jpg',
    'gems/IMG_20261130_113043_489.jpg',
    'gems/IMG_20261130_113048_231.jpg',
    'gems/IMG_20261130_113052_015.jpg',
    'gems/IMG_20261130_113054_118.jpg'
  ];
  const one = f => new Promise(res => { 
    const im = new Image(); 
    im.onload = () => res(true); 
    im.onerror = () => res(false); 
    im.src = 'assets/' + f + '?v=' + ASSET_V; 
  });
  const all = Promise.all(files.map(one)).then(r => r.every(Boolean));
  return Promise.race([all, new Promise(res => setTimeout(() => res(false), 3000))]);
}

function hasMoves() {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const r2 = r + dr, c2 = c + dc;
      if (r2 >= SIZE || c2 >= SIZE) continue;
      swapRaw(r, c, r2, c2);
      const ok = findRuns().length > 0;
      swapRaw(r, c, r2, c2);
      if (ok) return true;
    }
  }
  return false;
}
function buildGrid() {
  grid = [];
  for (let r = 0; r < SIZE; r++) {
    grid[r] = [];
    for (let c = 0; c < SIZE; c++) {
      let ty;
      do { ty = randomType(); } while (
        (c >= 2 && grid[r][c-1] === ty && grid[r][c-2] === ty) ||
        (r >= 2 && grid[r-1][c] === ty && grid[r-2][c] === ty)
      );
      grid[r][c] = ty;
    }
  }
}
function createGrid() { spec = Array.from({ length: SIZE }, () => Array(SIZE).fill(null)); do { buildGrid(); } while (!hasMoves()); }

let cellEls = null;
function buildCells() {
  cellEls = []; boardEl.innerHTML = '';
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const cell = document.createElement('div'); cell.className = 'cell';
    const gem = document.createElement('div'); gem.className = 'gem';
    cell.appendChild(gem);
    cell.addEventListener('click', () => onTap(r, c));
    boardEl.appendChild(cell);
    cellEls.push({ cell, gem, cls: '', html: '', cellCls: 'cell' });
  }
}

function render() {
  if (!cellEls) buildCells();
  const useImg = USE_IMAGES && imagesReady;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const e = cellEls[idx(r, c)];
    const isSel = selected && selected.r === r && selected.c === c;
    const cellCls = 'cell' + (isSel ? ' sel' : '');
    if (e.cellCls !== cellCls) { e.cell.className = cellCls; e.cellCls = cellCls; }
    
    let cls = 'gem', html = '';
    if (grid[r][c] !== null) {
      const sp = spec[r][c];
      if (useImg) cls += ' img' + (grid[r][c] < TYPES ? ' t' + grid[r][c] : '');
      if (sp) cls += ' sp-' + sp;
      if (flashSet.has(idx(r, c))) cls += ' flash';
      
      if (!useImg) {
        let inner;
        if (sp === 'lightning' || sp === 'super') inner = '<use href="#' + sp + '"/>';
        else {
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

function findRuns() {
  const runs = [];
  for (let r = 0; r < SIZE; r++) {
    let c = 0;
    while (c < SIZE) {
      let k = c + 1;
      while (k < SIZE && grid[r][k] === grid[r][c]) k++;
      if (k - c >= 3 && grid[r][c] !== null) runs.push({ cells: Array.from({length: k-c}, (_, i) => idx(r, c+i)), dir: 'h' });
      c = k;
    }
  }
  for (let c = 0; c < SIZE; c++) {
    let r = 0;
    while (r < SIZE) {
      let k = r + 1;
      while (k < SIZE && grid[k][c] === grid[r][c]) k++;
      if (k - r >= 3 && grid[r][c] !== null) runs.push({ cells: Array.from({length: k-r}, (_, i) => idx(r+i, c)), dir: 'v' });
      r = k;
    }
  }
  return runs;
}
function swapRaw(r1, c1, r2, c2) { const x = grid[r1][c1]; grid[r1][c1] = grid[r2][c2]; grid[r2][c2] = x; }
function applyGravity() {
  for (let c = 0; c < SIZE; c++) {
    let write = SIZE - 1;
    for (let r = SIZE - 1; r >= 0; r--) {
      if (grid[r][c] !== null) { grid[write][c] = grid[r][c]; spec[write][c] = spec[r][c]; write--; }
    }
    for (let r = write; r >= 0; r--) { grid[r][c] = randomType(); spec[r][c] = null; }
  }
}
function mk(cls) { const e = document.createElement('div'); e.className = cls; return e; }
function place(e, r, c) { e.style.left = ((c + 0.5) / SIZE * 100) + '%'; e.style.top = ((r + 0.5) / SIZE * 100) + '%'; }
function life(e, ms) { fx.appendChild(e); setTimeout(() => e.remove(), ms); }
function burst(r, c) { if (fx.childElementCount > 30) return; const b = mk('burst'); place(b, r, c); life(b, 400); }
function popup(text, cls) { const p = mk('pop ' + (cls || '')); p.textContent = text; life(p, 800); }

function planSpawns(runs, swapIdx) {
  const spawn = [], used = new Set(), taken = new Set();
  const add = (i, kind) => { if (!taken.has(i)) { taken.add(i); spawn.push({ i, kind }); } };
  const hs = runs.filter(x => x.dir === 'h'), vs = runs.filter(x => x.dir === 'v');
  hs.forEach(h => vs.forEach(v => {
    if (used.has(h) || used.has(v)) return;
    const common = h.cells.find(i => v.cells.includes(i));
    if (common === undefined) return;
    used.add(h); used.add(v); add(common, 'bomb');
  }));
  runs.forEach(run => {
    if (used.has(run) || run.cells.length < 4) return;
    const pick = swapIdx.find(i => run.cells.includes(i));
    const i = pick !== undefined ? pick : run.cells[Math.floor(run.cells.length / 2)];
    add(i, run.cells.length >= 5 ? 'lightning' : (run.dir === 'h' ? 'rocketH' : 'rocketV'));
  });
  return spawn;
}

async function resolve(swapIdx) {
  let combo = 0;
  while (true) {
    const runs = findRuns();
    if (!runs.length) break;
    let clear = new Set();
    runs.forEach(run => run.cells.forEach(i => clear.add(i)));
    let spawn = planSpawns(runs, swapIdx);
    combo++;
    if (combo >= 3) popup('COMBO x' + combo, 'combo');
    spawn.forEach(s => clear.delete(s.i));
    score += clear.size * 10 * combo;
    flashSet = clear;
    render();
    await sleep(140);
    flashSet = new Set();
    clear.forEach(i => { const r = Math.floor(i / SIZE), c = i % SIZE; grid[r][c] = null; spec[r][c] = null; burst(r, c); });
    spawn.forEach(s => { const r = Math.floor(s.i / SIZE), c = s.i % SIZE; spec[r][c] = s.kind; if (s.kind === 'lightning' || s.kind === 'super') grid[r][c] = WILD; burst(r, c); });
    document.getElementById('score').textContent = score;
    render();
    await sleep(100);
    applyGravity();
    render();
    await sleep(200);
    swapIdx = [];
  }
  if (!hasMoves()) { createGrid(); render(); }
}
function swapCells(a, b) { swapRaw(a.r, a.c, b.r, b.c); const s = spec[a.r][a.c]; spec[a.r][a.c] = spec[b.r][b.c]; spec[b.r][b.c] = s; }

async function trySwap(a, b) {
  busy = true; swapCells(a, b); selected = null; render(); await sleep(150);
  if (!findRuns().length) { swapCells(a, b); render(); } 
  else { await resolve([idx(a.r, a.c), idx(b.r, b.c)]); }
  busy = false;
  if (timeUp) finish();
}
function onTap(r, c) {
  if (busy || !playing) return;
  if (!selected) selected = { r, c };
  else if (selected.r === r && selected.c === c) selected = null;
  else if (Math.abs(selected.r - r) + Math.abs(selected.c - c) === 1) { trySwap(selected, { r, c }); return; } 
  else selected = { r, c };
  render();
}
function updateHud() {
  document.getElementById('time').textContent = timeLeft;
  const fill = document.getElementById('barFill');
  fill.style.width = (timeLeft / ROUND * 100) + '%';
  fill.className = timeLeft <= 10 ? 'low' : '';
}
function tick() {
  timeLeft--; updateHud();
  if (timeLeft <= 0) { clearInterval(timerId); playing = false; timeUp = true; selected = null; if (!busy) finish(); }
}
function startGame() {
  if (gameState.energy < 1) { popup(t('noEnergy'), 'combo'); return; }
  gameState.energy--; updateWallet();
  score = 0; timeLeft = ROUND; timeUp = false; finished = false; playing = true; selected = null;
  createGrid(); updateHud(); render(); overlayEl.className = '';
  clearInterval(timerId); timerId = setInterval(tick, 1000);
}
function finish() {
  if (finished) return;
  finished = true; playing = false;
  const earned = Math.floor(score / 20); gameState.coins += earned; updateWallet();
  updateTexts(); overlayEl.className = 'show';
}

// Инициализация
updateTexts();
createGrid(); render(); updateHud(); updateWallet();

if (USE_IMAGES) {
  preloadAssets().then(ok => {
    imagesReady = ok;
    if (!ok) {
        USE_IMAGES = false;
        console.log("Images failed to load, falling back to SVG");
    } else {
        console.log("Images loaded successfully!");
    }
    render();
  });
}
