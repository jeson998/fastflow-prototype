chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "fastflow-capture-selection", title: "保存到 FastFlow", contexts: ["selection"] });
});

async function openFastFlow() {
  await chrome.windows.create({
    url: chrome.runtime.getURL("popup.html"),
    type: "popup",
    width: 1080,
    height: 780,
  });
}

chrome.action.onClicked.addListener(() => void openFastFlow());

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "fastflow-capture-selection" || !info.selectionText) return;
  await chrome.storage.local.set({
    pendingCapture: { text: info.selectionText, url: tab?.url ?? "", createdAt: new Date().toISOString() },
  });
  await openFastFlow();
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type !== "fastflow-selection" || !message.text) return;
  void chrome.storage.local.set({
    pendingCapture: { text: message.text, url: sender.tab?.url ?? "", createdAt: new Date().toISOString() },
  });
});
