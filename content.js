// Sidepanel'den gelen mesajları dinle
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

    // 1. MAİLLERİ TARA VE ETİKETLE
    if (request.action === "scan_emails") {
        const rows = document.querySelectorAll('tr.zA');
        
        const emailData = Array.from(rows).map((row, index) => {
            // Her satıra ID etiketini yapıştır
            row.setAttribute('data-mailguard-id', index);

            // Bilgileri Çek
            const senderEl = row.querySelector('.zF, .bA4, .yX .yW span');
            const subjectEl = row.querySelector('.bog, .y6 span');
            const snippetEl = row.querySelector('.y2, .y6');

            return {
                id: index,
                sender: senderEl ? senderEl.innerText : "Bilinmiyor",
                subject: subjectEl ? subjectEl.innerText : "Konu Yok",
                snippet: snippetEl ? snippetEl.innerText : "",
                rawText: row.innerText.toLowerCase()
            };
        });
        sendResponse({ data: emailData });
    }

    // 2. MAİLLERİ SEÇ (Kutucukları İşaretle)
    if (request.action === "select_emails") {
        const ids = request.ids; // Seçilecek ID listesi
        let selectedCount = 0;

        ids.forEach(id => {
            const row = document.querySelector(`tr[data-mailguard-id="${id}"]`);
            if (row) {
                // Gmail'in seçim kutusunu bul (role="checkbox")
                const checkbox = row.querySelector('div[role="checkbox"]');
                if (checkbox && checkbox.getAttribute('aria-checked') === "false") {
                    checkbox.click(); // Tıkla ve seç
                    selectedCount++;
                }
            }
        });
        sendResponse({ status: "selected", count: selectedCount });
    }

    // 3. SEÇİLENLERİ SİL (Çöp Kutusu Butonuna Bas)
    if (request.action === "click_trash") {
        // Gmail'in üst barındaki Çöp Kutusu butonu (Genelde 'act="10"' niteliği taşır)
        // Farklı versiyonlar için yedekli seçiciler kullanıyoruz
        const trashBtn = document.querySelector('div[act="10"]') || 
                         document.querySelector('div[aria-label="Sil"]') || 
                         document.querySelector('div[data-tooltip="Sil"]');

        if (trashBtn) {
            trashBtn.click(); // Güm!
            sendResponse({ status: "success" });
        } else {
            console.error("Çöp kutusu butonu bulunamadı!");
            sendResponse({ status: "error" });
        }
    }
    
    return true;
});