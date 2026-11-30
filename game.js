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
      if ((spec[r][c] && spec[r2][c2]) || isLight(spec[r][c]) || isLight(spec[r2][c2])) return true;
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
      if (k - c >= 3 && grid[r][c] !== null && grid[r][c] !== WILD) runs.push({ cells: Array.from({length: k-c}, (_, i) => idx(r, c+i)), dir: 'h' });
      c = k;
    }
  }
  for (let c = 0; c < SIZE; c++) {
    let r = 0;
    while (r < SIZE) {
      let k = r + 1;
      while (k < SIZE && grid[k][c] === grid[r][c]) k++;
      if (k - r >= 3 && grid[r][c] !== null && grid[r][c] !== WILD) runs.push({ cells: Array.from({length: k-r}, (_, i) => idx(r+i, c)), dir: 'v' });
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

// ===== СПЕЦИАЛЬНЫЕ КАМНИ =====
const isLight = k => k === 'lightning' || k === 'super';
const cellR = i => Math.floor(i / SIZE), cellC = i => i % SIZE;

// Самый частый цвет на поле (молния без заданного цвета). WILD не учитывается.
function mostCommonColor() {
  const cnt = Array(TYPES).fill(0);
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const v = grid[r][c];
    if (v !== null && v < TYPES) cnt[v]++;
  }
  let best = 0;
  for (let ty = 1; ty < TYPES; ty++) if (cnt[ty] > cnt[best]) best = ty;
  return best;
}
function cellsOfColor(color) {
  const out = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (grid[r][c] === color) out.push(idx(r, c));
  return out;
}

// Клетки, которые уничтожает один эффект (край поля обрезается проверкой границ).
function effectCells(r, c, kind, f) {
  const out = [];
  const add = (rr, cc) => { if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) out.push(idx(rr, cc)); };
  const row = rr => { for (let cc = 0; cc < SIZE; cc++) add(rr, cc); };
  const col = cc => { for (let rr = 0; rr < SIZE; rr++) add(rr, cc); };
  const box = rad => { for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) add(r + dr, c + dc); };
  if (kind === 'rocketH') row(r);
  else if (kind === 'rocketV') col(c);
  else if (kind === 'bomb') box(1);
  else if (kind === 'cross') { row(r); col(c); }
  else if (kind === 'bigbomb') box(2);
  else if (kind === 'tri') { for (let d = -1; d <= 1; d++) { row(r + d); col(c + d); } }
  else if (kind === 'wipe') { for (let rr = 0; rr < SIZE; rr++) row(rr); }
  else if (isLight(kind)) {
    const color = f && f.color !== undefined ? f.color : mostCommonColor();
    out.push(...cellsOfColor(color));
  }
  return out;
}

// План одного цикла уничтожения: волнами, с цепной активацией специальных камней.
// Каждый камень активируется не более одного раза за цикл (множество activated).
// Каждая клетка попадает в итоговый набор один раз, поэтому очки не удваиваются.
function planClear(base, forced, keep) {
  keep = keep || new Set();
  const forcedAt = new Map(forced.map(f => [f.i, f]));
  const all = new Set(), activated = new Set(), events = [];
  let waves = [];
  let cur = new Set(base);
  forced.forEach(f => cur.add(f.i));
  while (cur.size) {
    const w = waves.length;
    waves.push(Array.from(cur));
    cur.forEach(i => all.add(i));
    const next = new Set();
    cur.forEach(i => {
      if (activated.has(i)) return;
      const r = cellR(i), c = cellC(i), f = forcedAt.get(i);
      const kind = f ? f.kind : spec[r][c];
      if (!kind) return;
      activated.add(i);
      if (kind === 'consume') return;
      const hit = effectCells(r, c, kind, f);
      events.push({ wave: w, kind, r, c, i, cells: hit });
      hit.forEach(j => { if (!all.has(j)) next.add(j); });
    });
    cur = next;
  }
  keep.forEach(i => all.delete(i));
  waves = waves.map(wv => wv.filter(i => !keep.has(i)));
  return { all, waves, events };
}

// Обмен двух клеток, где участвует специальный камень: план комбинации или null.
// Один специальный камень + обычный (кроме молнии) — обычный ход, срабатывает через совпадение.
function comboPlan(a, b) {
  const ia = idx(a.r, a.c), ib = idx(b.r, b.c);
  const sa = spec[a.r][a.c], sb = spec[b.r][b.c];
  if (!sa && !sb) return null;
  const la = isLight(sa), lb = isLight(sb);
  if (la && lb) return { base: [], forced: [{ i: ib, kind: 'wipe' }, { i: ia, kind: 'consume' }] };
  if (la || lb) {
    const L = la ? ia : ib, o = la ? b : a, so = la ? sb : sa;
    const color = grid[o.r][o.c];
    if (so === 'rocketH' || so === 'rocketV')
      return { base: cellsOfColor(color), convert: { color, kind: 'rocket' }, forced: [{ i: L, kind: 'consume' }] };
    if (so === 'bomb')
      return { base: cellsOfColor(color), convert: { color, kind: 'bomb' }, forced: [{ i: L, kind: 'consume' }] };
    return { base: [], forced: [{ i: L, kind: 'lightning', color }] };
  }
  if (sa && sb) {
    const rk = k => k === 'rocketH' || k === 'rocketV';
    let kind;
    if (rk(sa) && rk(sb)) kind = 'cross';
    else if (sa === 'bomb' && sb === 'bomb') kind = 'bigbomb';
    else kind = 'tri';
    return { base: [], forced: [{ i: ib, kind }, { i: ia, kind: 'consume' }] };
  }
  return null;
}
// Молния + ракета/бомба: обычные камни выбранного цвета становятся ракетами (поочерёдно H/V) или бомбами.
function applyConvert(cv) {
  let n = 0;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (grid[r][c] === cv.color && !spec[r][c]) spec[r][c] = cv.kind === 'bomb' ? 'bomb' : (n++ % 2 ? 'rocketV' : 'rocketH');
  }
}

// ===== ВИЗУАЛЬНЫЕ ЭФФЕКТЫ СПЕЦИАЛЬНЫХ КАМНЕЙ =====
function injectFxStyles() {
  if (document.getElementById('mr-fx-style')) return;
  const s = document.createElement('style'); s.id = 'mr-fx-style';
  s.textContent = `
.mr-beam{position:absolute;pointer-events:none;z-index:6;opacity:0;border-radius:6px;
  background:linear-gradient(90deg,rgba(255,255,255,0),#fff 30%,#ffe27a 50%,#fff 70%,rgba(255,255,255,0));
  box-shadow:0 0 14px 4px rgba(255,200,60,.85)}
.mr-beam.h{left:0;width:100%;height:5%;transform:translateY(-50%) scaleX(0);animation:mr-beam-h .45s ease-out forwards}
.mr-beam.v{top:0;height:100%;width:5%;transform:translateX(-50%) scaleY(0);animation:mr-beam-v .45s ease-out forwards;
  background:linear-gradient(180deg,rgba(255,255,255,0),#fff 30%,#ffe27a 50%,#fff 70%,rgba(255,255,255,0))}
@keyframes mr-beam-h{0%{opacity:1;transform:translateY(-50%) scaleX(0)}40%{opacity:1;transform:translateY(-50%) scaleX(1)}100%{opacity:0;transform:translateY(-50%) scaleX(1)}}
@keyframes mr-beam-v{0%{opacity:1;transform:translateX(-50%) scaleY(0)}40%{opacity:1;transform:translateX(-50%) scaleY(1)}100%{opacity:0;transform:translateX(-50%) scaleY(1)}}
.mr-boom{position:absolute;pointer-events:none;z-index:6;border-radius:50%;opacity:0;
  background:radial-gradient(circle,rgba(255,250,200,.95) 0%,rgba(255,150,40,.75) 45%,rgba(255,80,0,0) 70%);
  transform:translate(-50%,-50%) scale(.3);animation:mr-boom .5s ease-out forwards}
@keyframes mr-boom{0%{opacity:1;transform:translate(-50%,-50%) scale(.3)}60%{opacity:.95;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.15)}}
.mr-pulse{position:absolute;pointer-events:none;z-index:6;width:12.5%;height:12.5%;border-radius:50%;opacity:0;
  background:radial-gradient(circle,rgba(255,255,255,.95),rgba(255,220,100,0) 70%);
  transform:translate(-50%,-50%) scale(.4);animation:mr-pulse .4s ease-out forwards}
@keyframes mr-pulse{0%{opacity:1;transform:translate(-50%,-50%) scale(.4)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.8)}}
.mr-ring{position:absolute;pointer-events:none;z-index:6;width:12.5%;height:12.5%;border-radius:50%;opacity:0;
  border:3px solid #7fe9ff;box-shadow:0 0 10px #7fe9ff;
  transform:translate(-50%,-50%) scale(.5);animation:mr-ring .45s ease-out forwards}
@keyframes mr-ring{0%{opacity:1;transform:translate(-50%,-50%) scale(.5)}100%{opacity:0;transform:translate(-50%,-50%) scale(2.2)}}
.mr-flash{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;z-index:7;opacity:0;border-radius:12px;
  background:rgba(255,255,255,.85);animation:mr-flash .4s ease-out forwards}
@keyframes mr-flash{0%{opacity:.9}100%{opacity:0}}
.mr-bolt{position:absolute;pointer-events:none;z-index:6;height:3px;opacity:0;transform-origin:0 50%;
  background:linear-gradient(90deg,#fff,#9fe8ff);box-shadow:0 0 8px 2px #7fe0ff;animation:mr-bolt .35s ease-out forwards}
@keyframes mr-bolt{0%{opacity:1}100%{opacity:0}}
#boardWrap.mr-shake{animation:mr-shake .28s}
@keyframes mr-shake{0%,100%{transform:translate(0,0)}20%{transform:translate(-3px,2px)}40%{transform:translate(3px,-2px)}60%{transform:translate(-2px,-2px)}80%{transform:translate(2px,2px)}}
@media (prefers-reduced-motion:reduce){#boardWrap.mr-shake{animation:none}}
`;
  document.head.appendChild(s);
}
function shake() {
  const w = document.getElementById('boardWrap');
  if (!w || !w.classList) return;
  w.classList.remove('mr-shake'); void w.offsetWidth; w.classList.add('mr-shake');
  setTimeout(() => w.classList.remove('mr-shake'), 300);
}
function specialFx(ev) {
  const k = ev.kind, r = ev.r, c = ev.c;
  const pulse = mk('mr-pulse'); place(pulse, r, c); life(pulse, 420);
  if (ev.wave > 0) { const ring = mk('mr-ring'); place(ring, r, c); life(ring, 480); }
  const row = rr => { if (rr < 0 || rr >= SIZE) return; const b = mk('mr-beam h'); b.style.top = ((rr + 0.5) / SIZE * 100) + '%'; life(b, 480); };
  const col = cc => { if (cc < 0 || cc >= SIZE) return; const b = mk('mr-beam v'); b.style.left = ((cc + 0.5) / SIZE * 100) + '%'; life(b, 480); };
  if (k === 'rocketH') row(r);
  else if (k === 'rocketV') col(c);
  else if (k === 'cross') { row(r); col(c); }
  else if (k === 'tri') { for (let d = -1; d <= 1; d++) { row(r + d); col(c + d); } }
  else if (k === 'bomb' || k === 'bigbomb') {
    const e = mk('mr-boom'); place(e, r, c);
    const s = ((k === 'bomb' ? 3 : 5) / SIZE * 100) + '%';
    e.style.width = s; e.style.height = s; life(e, 520); shake();
  }
  else if (isLight(k) || k === 'wipe') {
    life(mk('mr-flash'), 450);
    ev.cells.slice(0, 16).forEach(j => {
      const dr = cellR(j) - r, dc = cellC(j) - c;
      if (!dr && !dc) return;
      const b = mk('mr-bolt'); place(b, r, c);
      b.style.width = (Math.hypot(dr, dc) / SIZE * 100) + '%';
      b.style.transform = 'rotate(' + Math.atan2(dr, dc) + 'rad)';
      life(b, 380);
    });
  }
}

async function resolve(swapIdx, preset) {
  let combo = 0, guard = 0, pre = preset || null;
  while (guard++ < 200) {
    const runs = findRuns();
    if (!runs.length && !pre) break;
    const base = new Set();
    runs.forEach(run => run.cells.forEach(i => base.add(i)));
    let forced = [];
    if (pre) {
      if (pre.convert) { applyConvert(pre.convert); render(); await sleep(260); }
      pre.base.forEach(i => base.add(i));
      forced = pre.forced; pre = null;
    }
    const spawn = planSpawns(runs, swapIdx);
    const plan = planClear(base, forced, new Set(spawn.map(s => s.i)));
    const clear = plan.all;
    combo++;
    if (combo >= 3) popup('COMBO x' + combo, 'combo');
    else if (plan.waves.length > 2) popup('CHAIN x' + (plan.waves.length - 1), 'combo');
    score += clear.size * 10 * combo;
    const shown = new Set();
    for (let w = 0; w < plan.waves.length; w++) {
      plan.waves[w].forEach(i => shown.add(i));
      plan.events.filter(e => e.wave === w).slice(0, 8).forEach(specialFx);
      flashSet = new Set(shown);
      render();
      await sleep(w === 0 ? 140 : 130);
    }
    flashSet = new Set();
    clear.forEach(i => { const r = cellR(i), c = cellC(i); grid[r][c] = null; spec[r][c] = null; burst(r, c); });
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
  busy = true; selected = null;
  const combo = comboPlan(a, b);
  i
