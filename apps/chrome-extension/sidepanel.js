const input = document.querySelector("#capture");
const status = document.querySelector("#status");
const pending = await chrome.storage.local.get("pendingCapture");
if (pending.pendingCapture)
  input.value = `${pending.pendingCapture.text}${pending.pendingCapture.url ? `\n${pending.pendingCapture.url}` : ""}`;
document.querySelector("#save").addEventListener("click", async () => {
  const text = input.value.trim();
  if (!text) return;
  const captures = (await chrome.storage.local.get("fastflowCaptures")).fastflowCaptures ?? [];
  await chrome.storage.local.set({
    fastflowCaptures: [{ id: crypto.randomUUID(), text, createdAt: new Date().toISOString() }, ...captures],
    pendingCapture: null,
  });
  input.value = "";
  status.textContent = "已保存到扩展本地队列，登录 FastFlow 后将同步。";
});
