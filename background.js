// Storage shape:
// sitePrefs = {
//   "yahoo.com": { flatten: true, blockFonts: false },
//   "example.org": { flatten: true, blockFonts: true }
// }

chrome.runtime.onInstalled.addListener(async () => {
    const { sitePrefs } = await chrome.storage.sync.get({ sitePrefs: {} });
    await chrome.storage.sync.set({ sitePrefs }); // ensure key exists
    await updateDNRFromPrefs();
  });
  
  // Keep CSS up to date as you switch/load tabs
  chrome.tabs.onActivated.addListener(({ tabId }) => syncTab(tabId));
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status === "complete") syncTab(tabId);
  });
  
  // React to popup updates
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    (async () => {
      if (msg.type === "APPLY_TO_ACTIVE_TAB") {
        await syncActiveTab();
      } else if (msg.type === "PREFS_CHANGED") {
        await updateDNRFromPrefs();
        await syncActiveTab();
      }
    })().finally(() => sendResponse({ ok: true }));
    return true;
  });
  
  // If sitePrefs change from anywhere, refresh DNR rules
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.sitePrefs) updateDNRFromPrefs();
  });
  
  async function syncActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await syncTab(tab.id);
  }
  
  async function syncTab(tabId) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (!tab.url || !/^https?:/i.test(tab.url)) return;
  
      const hostname = new URL(tab.url).hostname;
      const tld = topLevelDomain(hostname);
      const { sitePrefs } = await chrome.storage.sync.get({ sitePrefs: {} });
      const prefs = sitePrefs[tld];
  
      if (prefs?.flatten) {
        await chrome.scripting.insertCSS({ target: { tabId }, files: ["styles.css"] }).catch(() => {});
      } else {
        await chrome.scripting.removeCSS({ target: { tabId }, files: ["styles.css"] }).catch(() => {});
      }
    } catch (_) {}
  }
  
  function topLevelDomain(hostname) {
    const parts = hostname.split(".");
    if (parts.length <= 2) return hostname;
    // naive eTLD+1 (good for .com/.net/.org). Adjust if you need co.uk precision.
    return parts.slice(-2).join(".");
  }
  
  // Build dynamic rules so "block webfonts" applies ONLY to selected sites.
  // We block resourceTypes: ["font"] where initiatorDomains match the site.
  async function updateDNRFromPrefs() {
    const { sitePrefs } = await chrome.storage.sync.get({ sitePrefs: {} });
  
    const domainsToBlock = Object.entries(sitePrefs)
      .filter(([, v]) => v?.blockFonts)
      .map(([domain]) => domain);
  
    const newRules = domainsToBlock.map((domain, idx) => ({
      id: 1000 + idx, // deterministic stable ids
      priority: 1,
      action: { type: "block" },
      condition: {
        resourceTypes: ["font"],
        initiatorDomains: [domain]
      }
    }));
  
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const removeIds = existing.map(r => r.id);
  
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: removeIds,
      addRules: newRules
    }).catch(() => {});
  }
  