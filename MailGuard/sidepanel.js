// MailGuard yan paneli: tarama, listeleme, seçme ve çöp kutusuna taşıma akışı.
(() => {
    const $ = (id) => document.getElementById(id);
    const feed = $('feed');

    const RISK_WORDS = ['acil', 'şifre', 'fatura', 'doğrulama', 'borç', 'kazandınız', 'banka', 'tebrikler', 'verify', 'account'];

    const ERRORS = {
        NOT_GMAIL: 'Önce Gmail sekmesini açıp aktif hale getirin.',
        NO_CONTENT: 'Gmail sayfası yanıt vermedi. Sayfayı yenileyip (F5) tekrar deneyin.',
        NO_ROWS: 'Seçilen mailler Gmail listesinde bulunamadı. Yeniden tarayın.',
        NO_TRASH: "Gmail'de çöp kutusu düğmesi bulunamadı. Sayfayı yenileyip tekrar deneyin.",
        NOT_REMOVED: "Mailler Gmail'den taşınmadı. Gmail'de mailin seçili olduğunu kontrol edip tekrar deneyin.",
        UNKNOWN: 'Beklenmeyen bir hata oluştu. Konsolda (F12) MailGuard mesajına bakın.'
    };

    const state = {
        emails: [],
        filter: 'all',      // all | risk | safe
        query: '',
        selected: new Set(),
        pending: null       // onaylanınca çalışacak işlem
    };

    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    // ---------- Gmail ile iletişim ----------
    async function getGmailTab() {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.url?.startsWith('https://mail.google.com/')) throw new Error('NOT_GMAIL');
        return tab;
    }

    function send(tabId, message) {
        return new Promise((resolve, reject) => {
            chrome.tabs.sendMessage(tabId, message, (res) => {
                if (chrome.runtime.lastError || !res) reject(new Error('NO_CONTENT'));
                else resolve(res);
            });
        });
    }

    // ---------- Tarama ----------
    async function scan() {
        setBusy(true, 'Taranıyor…');
        try {
            const tab = await getGmailTab();
            const { data } = await send(tab.id, { action: 'scan_emails' });
            state.emails = data.map(classify);
            state.selected.clear();
            const risky = state.emails.filter((m) => m.isRisk).length;
            toast(`${state.emails.length} mail tarandı, ${risky} riskli bulundu.`);
        } catch (err) {
            showError(err);
        } finally {
            setBusy(false);
            render();
        }
    }

    function classify(m) {
        const reasons = RISK_WORDS.filter((w) => m.rawText.includes(w));
        return { ...m, reasons, isRisk: reasons.length > 0 };
    }

    // ---------- Silme ----------
    async function removeMails(ids) {
        setBusy(true);
        try {
            const tab = await getGmailTab();
            const sel = await send(tab.id, { action: 'select_emails', ids });
            if (!sel.selectedIds?.length) throw new Error('NO_ROWS');

            const res = await send(tab.id, { action: 'click_trash', ids: sel.selectedIds });
            if (res.status !== 'success') throw new Error(res.reason || 'NO_TRASH');
            if (!res.removedIds?.length) throw new Error('NOT_REMOVED');

            const gone = new Set(res.removedIds);
            state.emails = state.emails.filter((m) => !gone.has(m.id));
            gone.forEach((id) => state.selected.delete(id));
            toast(`${gone.size} mail çöp kutusuna taşındı.`);
        } catch (err) {
            showError(err);
        } finally {
            setBusy(false);
            render();
        }
    }

    // Tek mail direkt taşınır; birden fazlası için onay istenir.
    function requestDelete(ids) {
        if (!ids.length) return;
        if (ids.length === 1) return removeMails(ids);

        state.pending = () => removeMails(ids);
        $('modalTitle').textContent = `${ids.length} mail çöp kutusuna taşınsın mı?`;
        $('modalDesc').textContent = 'Mailler Gmail çöp kutusuna taşınır. 30 gün içinde oradan geri alabilirsiniz.';
        $('modal').hidden = false;
        $('modalCancel').focus();
    }

    function closeModal() {
        $('modal').hidden = true;
        state.pending = null;
    }

    $('modalConfirm').addEventListener('click', () => {
        const run = state.pending;
        closeModal();
        run?.();
    });
    $('modalCancel').addEventListener('click', closeModal);
    $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

    // ---------- Seçim ----------
    function toggle(id) {
        state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
        render();
    }

    function visible() {
        return state.emails.filter((m) => {
            if (state.filter === 'risk' && !m.isRisk) return false;
            if (state.filter === 'safe' && m.isRisk) return false;
            if (!state.query) return true;
            return `${m.sender} ${m.subject}`.toLocaleLowerCase('tr').includes(state.query);
        });
    }

    function speak(id) {
        const m = state.emails.find((e) => e.id === id);
        if (!m) return;
        speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(m.subject);
        utterance.lang = 'tr-TR';
        speechSynthesis.speak(utterance);
    }

    // ---------- Arayüz ----------
    function setBusy(on, label = 'Gelen kutusunu tara') {
        $('scanBtn').disabled = on;
        $('scanBtn').textContent = on ? label : 'Gelen kutusunu tara';
        $('deleteSelectedBtn').disabled = on;
    }

    let toastTimer;
    function toast(message, isError = false) {
        const t = $('toast');
        t.textContent = message;
        t.className = isError ? 'toast is-error' : 'toast';
        t.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
    }

    function showError(err) {
        toast(ERRORS[err.message] || 'Beklenmeyen bir hata oluştu.', true);
    }

    function render() {
        const riskN = state.emails.filter((m) => m.isRisk).length;
        const list = visible();

        $('safeCount').textContent = state.emails.length - riskN;
        $('riskCount').textContent = riskN;

        if (!state.emails.length) {
            $('summaryTitle').textContent = 'Henüz taranmadı';
            $('summarySub').textContent = "Gmail'i açın ve taramayı başlatın.";
        } else if (riskN) {
            $('summaryTitle').textContent = `${riskN} riskli mail bulundu`;
            $('summarySub').textContent = 'İnceleyip seçerek çöp kutusuna taşıyabilirsiniz.';
        } else {
            $('summaryTitle').textContent = 'Riskli mail bulunmadı';
            $('summarySub').textContent = `${state.emails.length} mail tarandı.`;
        }

        feed.innerHTML = list.length ? list.map(rowHTML).join('') : emptyHTML();

        $('selectAll').checked = list.length > 0 && list.every((m) => state.selected.has(m.id));
        $('selectAll').disabled = list.length === 0;
        $('selectAllLabel').textContent = list.length ? `Görünen ${list.length} mailin tümü` : 'Seçilecek mail yok';
        $('selectRiskBtn').disabled = riskN === 0;

        $('actionBar').hidden = state.selected.size === 0;
        $('selectedText').textContent = `${state.selected.size} mail seçili`;
        $('deleteSelectedBtn').textContent = `Toplu sil (${state.selected.size})`;
    }

    function rowHTML(m) {
        const on = state.selected.has(m.id);
        return `
            <article class="row${m.isRisk ? ' is-risk' : ''}${on ? ' is-selected' : ''}" data-id="${m.id}">
                <input type="checkbox" class="row-check" aria-label="Maili seç" ${on ? 'checked' : ''}>
                <div class="row-body">
                    <div class="row-top">
                        <span class="sender">${esc(m.sender)}</span>
                        ${m.isRisk ? '<span class="tag">Riskli</span>' : ''}
                    </div>
                    <div class="subject">${esc(m.subject)}</div>
                    <div class="snippet">${esc(m.snippet.slice(0, 160))}</div>
                    ${m.isRisk ? `<div class="reasons">Neden: ${m.reasons.map(esc).join(', ')}</div>` : ''}
                </div>
                <div class="row-tools">
                    <button class="mini" data-act="speak" aria-label="Konuyu dinle">Dinle</button>
                    <button class="mini danger" data-act="delete" aria-label="Maili çöp kutusuna taşı">Sil</button>
                </div>
            </article>`;
    }

    function emptyHTML() {
        const msg = !state.emails.length
            ? 'Gelen kutusunu taramak için yukarıdaki düğmeye basın.'
            : state.query
                ? `“${esc(state.query)}” ile eşleşen mail yok.`
                : state.filter === 'risk'
                    ? 'Riskli mail yok.'
                    : 'Bu kategoride mail yok.';
        return `<div class="empty">${msg}</div>`;
    }

    // ---------- Olaylar ----------
    feed.addEventListener('click', (e) => {
        const row = e.target.closest('.row');
        if (!row) return;
        const id = Number(row.dataset.id);
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'speak') return speak(id);
        if (act === 'delete') return requestDelete([id]);
        toggle(id); // satıra veya kutucuğa tıklama seçimi değiştirir
    });

    $('scanBtn').addEventListener('click', scan);

    document.querySelectorAll('.seg').forEach((btn) => btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter;
        document.querySelectorAll('.seg').forEach((b) => {
            const on = b === btn;
            b.classList.toggle('active', on);
            b.setAttribute('aria-selected', String(on));
        });
        render();
    }));

    $('searchInput').addEventListener('input', (e) => {
        state.query = e.target.value.trim().toLocaleLowerCase('tr');
        render();
    });

    $('selectAll').addEventListener('change', (e) => {
        visible().forEach((m) => (e.target.checked ? state.selected.add(m.id) : state.selected.delete(m.id)));
        render();
    });

    $('selectRiskBtn').addEventListener('click', () => {
        state.emails.filter((m) => m.isRisk).forEach((m) => state.selected.add(m.id));
        render();
    });

    $('clearBtn').addEventListener('click', () => { state.selected.clear(); render(); });
    $('deleteSelectedBtn').addEventListener('click', () => requestDelete([...state.selected]));

    render();
})();
