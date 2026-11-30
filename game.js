const tg = (window.Telegram && window.Telegram.WebApp) || { ready() {}, expand() {}, initDataUnsafe: {} };
tg.ready(); tg.expand();
const SIZE = 8, TYPES = 6, ROUND = 60;
const boardEl = document.getElementById('board'), overlayEl = document.getElementById('overlay'), fx = document.getElementById('fx');
let grid = [], selected = null, busy = false, playing = false, timeUp = false, finished = false;
let score = 0, timeLeft = ROUND, timerId = null, flashSet = new Set();
const sleep = ms => new Promise(res => setTimeout(res, ms));
let gameState = { coins: 1250, energy: 10, maxEnergy: 10 };

if (tg.initDataUnsafe?.user) document.getElementById('greeting').textContent = 'Привет, ' + tg.initDataUnsafe.user.first_name + '!';

function updateWallet() {
  document.getElementById('coins').textContent = gameState.coins;
  document.getElementById('energy').textContent = gameState.energy + '/' + gameState.maxEnergy;
}
const idx = (r, c) => r * SIZE + c;
const randomType = () => Math.floor(Math.random() * TYPES);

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
function createGrid() { do { buildGrid(); } while (!hasMoves()); }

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
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const e = cellEls[idx(r, c)];
    const isSel = selected && selected.r === r && selected.c === c;
    const cellCls = 'cell' + (isSel ? ' sel' : '');
    if (e.cellCls !== cellCls) { e.cell.className = cellCls; e.cellCls = cellCls; }
    let cls = 'gem', html = '';
    if (grid[r][c] !== null) {
      if (flashSet.has(idx(r, c))) cls += ' flash';
      html = '<svg viewBox="0 0 64 64"><use href="#gem' + grid[r][c] + '"/></svg>';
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
      if (k - c >= 3 && grid[r][c] !== null) runs.push({ cells: Array.from({length: k-c}, (_, i) => idx(r, c+i)) });
      c = k;
    }
  }
  for (let c = 0; c < SIZE; c++) {
    let r = 0;
    while (r < SIZE) {
      let k = r + 1;
      while (k < SIZE && grid[k][c] === grid[r][c]) k++;
      if (k - r >= 3 && grid[r][c] !== null) runs.push({ cells: Array.from({length: k-r}, (_, i) => idx(r+i, c)) });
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
      if (grid[r][c] !== null) { grid[write][c] = grid[r][c]; write--; }
    }
    for (let r = write; r >= 0; r--) grid[r][c] = randomType();
  }
}
function mk(cls) { const e = document.createElement('div'); e.className = cls; return e; }
function place(e, r, c) { e.style.left = ((c + 0.5) / SIZE * 100) + '%'; e.style.top = ((r + 0.5) / SIZE * 100) + '%'; }
function life(e, ms) { fx.appendChild(e); setTimeout(() => e.remove(), ms); }
function burst(r, c) { if (fx.childElementCount > 30) return; const b = mk('burst'); place(b, r, c); life(b, 400); }
function popup(text, cls) { const p = mk('pop ' + (cls || '')); p.textContent = text; life(p, 800); }

async function resolve() {
  let combo = 0;
  while (true) {
    const runs = findRuns();
    if (!runs.length) break;
    let clear = new Set();
    runs.forEach(run => run.cells.forEach(i => clear.add(i)));
    combo++;
    if (combo >= 3) popup('COMBO x' + combo, 'combo');
    score += clear.size * 10 * combo;
    flashSet = clear;
    render();
    await sleep(140);
    flashSet = new Set();
    clear.forEach(i => { const r = Math.floor(i / SIZE), c = i % SIZE; grid[r][c] = null; burst(r, c); });
    document.getElementById('score').textContent = score;
    render();
    await sleep(100);
    applyGravity();
    render();
    await sleep(200);
  }
  if (!hasMoves()) { createGrid(); render(); }
}
function swapCells(a, b) { swapRaw(a.r, a.c, b.r, b.c); }
async function trySwap(a, b) {
  busy = true; swapCells(a, b); selected = null; render(); await sleep(150);
  if (!findRuns().length) { swapCells(a, b); render(); } 
  else { await resolve(); }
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
  if (timeLeft <= 0) {
    clearInterval(timerId); playing = false; timeUp = true; selected = null;
    if (!busy) finish();
  }
}
function startGame() {
  if (gameState.energy < 1) { popup('Нет энергии!', 'combo'); return; }
  gameState.energy--; updateWallet();
  score = 0; timeLeft = ROUND; timeUp = false; finished = false; playing = true; selected = null;
  createGrid(); updateHud(); render(); overlayEl.className = '';
  clearInterval(timerId); timerId = setInterval(tick, 1000);
}
function finish() {
  if (finished) return;
  finished = true; playing = false;
  const earned = Math.floor(score / 20); gameState.coins += earned; updateWallet();
  overlayEl.innerHTML = '<h2>ПОБЕДА!</h2><div class="big">' + score + '</div><div class="row">+' + earned + ' 🪙</div><button class="btn" onclick="startGame()">ЕЩЁ РАЗ</button><div class="note">DEMO</div>';
  overlayEl.className = 'show';
}
createGrid(); render(); updateHud(); updateWallet();
