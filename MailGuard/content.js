// MailGuard içerik betiği: Gmail'de seçim ve çöp kutusu işlemlerini yapar.

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mailRows = () => Array.from(document.querySelectorAll('tr.zA'));
const checkboxOf = (row) => row.querySelector('div[role="checkbox"]');
const isChecked = (row) => checkboxOf(row)?.getAttribute('aria-checked') === 'true';
const isVisible = (el) => !!el && el.offsetParent !== null;
const rowIdOf = (row) => row.getAttribute('data-mailguard-id');

// Kutucuğu istenen duruma getirir. Gmail tepki vermezse bir kez daha dener.
async function setRowChecked(row, wantChecked) {
  const cb = checkboxOf(row);
  if (!cb) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (isChecked(row) === wantChecked) return true;
    cb.click();
    await wait(150);
  }
  return isChecked(row) === wantChecked;
}

// Gmail'de birden fazla çöp kutusu düğmesi olabilir; yalnızca ekranda görüneni kullanırız.
const TRASH_SELECTORS = [
  'div[act="10"]',
  '[aria-label="Sil"]',
  '[data-tooltip="Sil"]',
  '[aria-label="Çöp kutusuna taşı"]',
  '[data-tooltip="Çöp kutusuna taşı"]',
  '[aria-label="Move to Trash"]',
  '[data-tooltip="Move to Trash"]'
];

function findTrashButton() {
  for (const selector of TRASH_SELECTORS) {
    const el = Array.from(document.querySelectorAll(selector)).find(isVisible);
    if (el) return el;
  }
  return null;
}

async function handle(request) {
  switch (request.action) {

    // 1. Mailleri tara ve her satıra kimlik ver
    case 'scan_emails': {
      const data = mailRows().map((row, index) => {
        row.setAttribute('data-mailguard-id', index);

        const senderEl = row.querySelector('.zF, .bA4, .yX .yW span');
        const subjectEl = row.querySelector('.bog, .y6 span');
        const snippetEl = row.querySelector('.y2, .y6');

        return {
          id: index,
          sender: senderEl?.innerText || 'Bilinmiyor',
          subject: subjectEl?.innerText || 'Konu yok',
          snippet: snippetEl?.innerText || '',
          rawText: row.innerText.toLowerCase()
        };
      });
      return { data };
    }

    // 2. Yalnızca istenen mailleri seç ve gerçekten işaretlendiklerini doğrula
    case 'select_emails': {
      const wanted = new Set(request.ids.map(String));

      // Önce Gmail'de seçili olan her şeyi kaldır; yoksa başka mailler de silinebilir
      for (const row of mailRows()) {
        if (isChecked(row)) await setRowChecked(row, false);
      }

      const selectedIds = [];
      for (const row of mailRows()) {
        const id = rowIdOf(row);
        if (id !== null && wanted.has(id) && await setRowChecked(row, true)) {
          selectedIds.push(Number(id));
        }
      }
      return { status: 'selected', count: selectedIds.length, selectedIds };
    }

    // 3. Seçili mailleri çöp kutusuna taşı ve Gmail'de silindiklerini doğrula
    case 'click_trash': {
      const wanted = new Set(request.ids.map(String));
      const targets = mailRows()
        .filter((row) => wanted.has(rowIdOf(row)) && isChecked(row))
        .map((row) => ({ id: Number(rowIdOf(row)), row }));

      if (!targets.length) return { status: 'error', reason: 'NO_ROWS' };

      const btn = findTrashButton();
      if (!btn) return { status: 'error', reason: 'NO_TRASH' };

      btn.click();
      await wait(900);

      // Taşınan satırlar listeden çıkar (DOM'dan kopar) ya da seçimi kalkar
      const removedIds = targets
        .filter(({ row }) => !row.isConnected || !isChecked(row))
        .map(({ id }) => id);

      return { status: 'success', removedIds };
    }
  }
  return { status: 'error', reason: 'UNKNOWN_ACTION' };
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  handle(request)
    .then(sendResponse)
    .catch((err) => {
      console.error('MailGuard:', err);
      sendResponse({ status: 'error', reason: 'UNKNOWN' });
    });
  return true; // Yanıt asenkron gönderilecek
});
