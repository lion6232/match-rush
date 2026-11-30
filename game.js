// ---------- Экономика ----------
const DEFAULT_STATE = { coins: 1250, energy: 10, maxEnergy: 10, best: 0, lang: 'ru' };
let state = { ...DEFAULT_STATE };

async function loadState() {
  try {
    if (tg.CloudStorage) {
      tg.CloudStorage.getItem('mr_state', (err, res) => {
        if (!err && res) state = { ...DEFAULT_STATE, ...JSON.parse(res) };
      });
    } else {
      const saved = store('mr_state');
      if (saved) state = { ...DEFAULT_STATE, ...JSON.parse(saved) };
    }
  } catch (e) { console.warn('Save load error', e); }
}

function saveState() {
  const str = JSON.stringify(state);
  try {
    if (tg.CloudStorage) tg.CloudStorage.setItem('mr_state', str);
    else store('mr_state', str);
  } catch (e) { console.warn('Save error', e); }
}

// Добавляем в updateHud
function updateWalletHud() {
  document.getElementById('coins').textContent = state.coins;
  document.getElementById('energy').textContent = state.energy + '/' + state.maxEnergy;
}
