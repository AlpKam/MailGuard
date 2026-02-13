document.addEventListener('DOMContentLoaded', () => {
    // --- ELEMENTLER ---
    const scanBtn = document.getElementById('scanBtn');
    const deleteAllBtn = document.getElementById('deleteAllBtn');
    const emailFeed = document.getElementById('emailFeed');
    const totalCountLabel = document.getElementById('totalCount');
    const riskCountLabel = document.getElementById('riskCount');
    const bulkBar = document.getElementById('bulk-bar');
    const bulkDeleteBtn = document.getElementById('bulkDeleteBtn');
    const riskText = document.getElementById('risk-text');
    const tabAll = document.getElementById('tabAll');
    const tabRisk = document.getElementById('tabRisk');

    // Modal (Özel Pencere) Elementleri
    const customModal = document.getElementById('customModal');
    const modalTitle = document.getElementById('modalTitle');
    const modalDesc = document.getElementById('modalDesc');
    const modalConfirmBtn = document.getElementById('modalConfirmBtn');
    const modalCancelBtn = document.getElementById('modalCancelBtn');

    let allEmails = [];
    let currentFilter = 'all';

    // --- 1. MODAL FONKSİYONU ---
    function showModal(title, message, onConfirmAction) {
        modalTitle.innerText = title;
        modalDesc.innerText = message;
        customModal.style.display = 'flex'; // Pencereyi aç

        // Evet butonuna basınca
        modalConfirmBtn.onclick = () => {
            onConfirmAction();
            closeModal();
        };
        
        // İptal butonuna basınca
        modalCancelBtn.onclick = closeModal;
    }

    function closeModal() {
        customModal.style.display = 'none';
    }

    // --- 2. TARAMA ---
    scanBtn.addEventListener('click', async () => {
        emailFeed.innerHTML = '<div class="loader"></div>';
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        
        chrome.tabs.sendMessage(tab.id, { action: "scan_emails" }, (response) => {
            if (chrome.runtime.lastError || !response) {
                emailFeed.innerHTML = '<div class="empty-state">Lütfen Gmail sayfasını yenileyip (F5) tekrar deneyin.</div>';
                return;
            }
            processEmails(response.data);
        });
    });

    // --- 3. VERİ İŞLEME ---
    function processEmails(rawEmails) {
        const riskKeywords = ['acil', 'şifre', 'fatura', 'doğrulama', 'borç', 'kazandınız', 'banka', 'tebrikler', 'verify', 'account'];
        allEmails = rawEmails.map(email => {
            let riskScore = 0;
            riskKeywords.forEach(word => { if (email.rawText.includes(word)) riskScore += 20; });
            return { ...email, isRisk: riskScore >= 20, riskScore };
        });
        renderEmails();
        updateStats();
    }

    // --- 4. LİSTELEME ---
    function renderEmails() {
        emailFeed.innerHTML = '';
        const filtered = currentFilter === 'risky' ? allEmails.filter(e => e.isRisk) : allEmails;

        if (filtered.length === 0) {
            emailFeed.innerHTML = '<div class="empty-state">Liste boş.</div>';
            return;
        }

        filtered.forEach(email => {
            const card = document.createElement('div');
            card.className = email.isRisk ? 'card is-risk' : 'card';
            
            card.innerHTML = `
                <div class="sender">
                    ${email.sender.substring(0, 22)}
                    ${email.isRisk ? '<span class="risk-badge">RİSKLİ</span>' : ''}
                </div>
                <div class="subject">${email.subject}</div>
                <div class="snippet">${email.snippet.substring(0, 80)}...</div>
                <div class="actions">
                    <button class="btn btn-speak" data-text="${email.subject}">🔊 Oku</button>
                    <button class="btn btn-del" data-id="${email.id}">🗑️ Sil</button>
                </div>
            `;
            emailFeed.appendChild(card);
        });
        attachEvents();
    }

    // --- 5. BUTON OLAYLARI ---
    function attachEvents() {
        // Sesli Okuma
        document.querySelectorAll('.btn-speak').forEach(btn => {
            btn.onclick = (e) => {
                const text = e.target.getAttribute('data-text');
                const utterance = new SpeechSynthesisUtterance(text);
                utterance.lang = 'tr-TR';
                speechSynthesis.speak(utterance);
            };
        });

        // Tekli Silme
        document.querySelectorAll('.btn-del').forEach(btn => {
            btn.onclick = async (e) => {
                const id = parseInt(e.target.getAttribute('data-id'));
                await executeGmailDelete([id]);
                allEmails = allEmails.filter(m => m.id !== id);
                renderEmails(); 
                updateStats();
            };
        });
    }

    // --- 6. RİSKLİLERİ TOPLU SİLME ---
    if (bulkDeleteBtn) {
        bulkDeleteBtn.addEventListener('click', () => {
            const riskEmails = allEmails.filter(e => e.isRisk);
            if (riskEmails.length === 0) return;

            showModal(
                "Riskli Mailleri Temizle", 
                `${riskEmails.length} adet riskli e-posta kalıcı olarak silinecek. Onaylıyor musun?`,
                async () => {
                    const idsToDelete = riskEmails.map(e => e.id);
                    await executeGmailDelete(idsToDelete);
                    allEmails = allEmails.filter(e => !e.isRisk);
                    renderEmails(); 
                    updateStats();
                }
            );
        });
    }

    // --- 7. HER ŞEYİ SİLME ---
    if (deleteAllBtn) {
        deleteAllBtn.addEventListener('click', () => {
            if (allEmails.length === 0) return;
            
            showModal(
                "TÜMÜNÜ SİL",
                `DİKKAT! Görüntülenen ${allEmails.length} mailin TAMAMI (Güvenli + Riskli) silinecek.`,
                async () => {
                    const allIds = allEmails.map(e => e.id);
                    await executeGmailDelete(allIds);
                    allEmails = [];
                    renderEmails(); 
                    updateStats();
                }
            );
        });
    }

    // --- YARDIMCI KOMUTLAR ---
    async function executeGmailDelete(ids) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        return new Promise(resolve => {
            chrome.tabs.sendMessage(tab.id, { action: "select_emails", ids: ids }, (res) => {
                setTimeout(() => {
                    chrome.tabs.sendMessage(tab.id, { action: "click_trash" }, resolve);
                }, 500); 
            });
        });
    }

    function updateStats() {
        const riskCount = allEmails.filter(e => e.isRisk).length;
        totalCountLabel.innerText = allEmails.length - riskCount;
        riskCountLabel.innerText = riskCount;
        
        if (riskCount > 0) {
            bulkBar.style.display = 'flex';
            riskText.innerText = `${riskCount} Riskli`;
        } else {
            bulkBar.style.display = 'none';
        }
    }

    if (tabAll) {
        tabAll.onclick = () => { currentFilter = 'all'; tabAll.classList.add('active'); tabRisk.classList.remove('active'); renderEmails(); };
    }
    if (tabRisk) {
        tabRisk.onclick = () => { currentFilter = 'risky'; tabRisk.classList.add('active'); tabAll.classList.remove('active'); renderEmails(); };
    }
});