// Тестовый скрипт для проверки отрисовки поля
const SIZE = 8;
const boardEl = document.getElementById('board');
const overlayEl = document.getElementById('overlay');

function buildTestBoard() {
  if (!boardEl) {
    alert('Ошибка: не найден элемент #board!');
    return;
  }
  boardEl.innerHTML = '';
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      
      const gem = document.createElement('div');
      gem.className = 'gem';
      // Рисуем простой красный квадрат вместо кристалла
      gem.style.backgroundColor = '#ff4d9a';
      gem.style.borderRadius = '8px';
      gem.style.margin = '2px';
      
      cell.appendChild(gem);
      boardEl.appendChild(cell);
    }
  }
  // Скрываем оверлей (меню)
  if (overlayEl) overlayEl.className = '';
  document.getElementById('hint').textContent = 'ТЕСТ: Если вы видите красные квадраты, скрипт работает!';
}

// Запускаем при загрузке
window.onload = () => {
  buildTestBoard();
};
