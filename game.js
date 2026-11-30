const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();

const u = tg.initDataUnsafe && tg.initDataUnsafe.user;
if (u) {
  document.getElementById('hint').textContent =
    'Привет, ' + u.first_name + '! DEMO: этап 2, только обмен кристаллов';
}

const SIZE = 8, TYPES = 6;
const boardEl = document.getElementById('board');
let grid = [], selected = null;

function createGrid() {
  grid = [];
  for (let r = 0; r < SIZE; r++) {
    grid[r] = [];
    for (let c = 0; c < SIZE; c++) {
      let t;
      do {
        t = Math.floor(Math.random() * TYPES);
      } while (
        (c >= 2 && grid[r][c-1] === t && grid[r][c-2] === t) ||
        (r >= 2 && grid[r-1][c] === t && grid[r-2][c] === t)
      );
      grid[r][c] = t;
    }
  }
}

function render() {
  boardEl.innerHTML = '';
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('div');
      const isSel = selected && selected.r === r && selected.c === c;
      cell.className = 'cell' + (isSel ? ' sel' : '');
      const gem = document.createElement('div');
      gem.className = 'gem g' + grid[r][c];
      cell.appendChild(gem);
      cell.addEventListener('click', () => onTap(r, c));
      boardEl.appendChild(cell);
    }
  }
}

function onTap(r, c) {
  if (!selected) {
    selected = { r, c };
  } else if (selected.r === r && selected.c === c) {
    selected = null;
  } else if (Math.abs(selected.r - r) + Math.abs(selected.c - c) === 1) {
    const a = grid[r][c];
    grid[r][c] = grid[selected.r][selected.c];
    grid[selected.r][selected.c] = a;
    selected = null;
  } else {
    selected = { r, c };
  }
  render();
}

createGrid();
render();
