// Simgeye tıklanınca yan paneli aç
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error(error));

// Uzantı ilk yüklendiğinde veya güncellendiğinde çalışır
chrome.runtime.onInstalled.addListener(() => {
  console.log("MailGuard başarıyla yüklendi.");
});

// İçerik betiğinden (content.js) gelen mesajları dinle
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "get_status") {
    sendResponse({ status: "active" });
  }
  return true;
});
