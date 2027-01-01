chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handle(message, sender).then(
    () => sendResponse({ ok: true }),
    (error) => {
      sendResponse({ ok: false, error: error?.message || String(error) });
    }
  );
  return true;
});

const CLOSE_MANY_ACTIONS = new Set(["close-tabs-left", "close-tabs-right", "close-other-tabs"]);
const KEEP_TESTS = {
  "close-tabs-left": (index, current) => index < current,
  "close-tabs-right": (index, current) => index > current,
  "close-other-tabs": () => true
};

async function handle(message, sender) {
  if (message.action === "wake") return;

  if (message.action === "close-tab" && sender.tab?.id !== undefined) {
    await chrome.tabs.remove(sender.tab.id);
    return;
  }

  if (message.action === "reopen-tab") {
    await chrome.sessions.restore();
    return;
  }

  if (CLOSE_MANY_ACTIONS.has(message.action) && sender.tab?.id !== undefined) {
    const tabs = await chrome.tabs.query({ windowId: sender.tab.windowId });
    const current = tabs.find(tab => tab.id === sender.tab.id)?.index ?? 0;
    const keeps = KEEP_TESTS[message.action];
    const ids = tabs.filter(tab => tab.id !== sender.tab.id && keeps(tab.index, current)).map(tab => tab.id).filter(id => id !== undefined);
    if (ids.length) await chrome.tabs.remove(ids);
    return;
  }

  if (sender.tab?.id === undefined) return;
  const tabId = sender.tab.id;
  if (message.action === "new-tab") await chrome.tabs.create({});
  else if (message.action === "reload") await chrome.tabs.reload(tabId);
  else if (message.action === "reload-bypass-cache") await chrome.tabs.reload(tabId, { bypassCache: true });
  else if (message.action === "duplicate-tab") await chrome.tabs.duplicate(tabId);
}
