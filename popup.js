const flattenEl = document.getElementById("flatten");
const blockFontsEl = document.getElementById("blockFonts");
const siteLabelEl = document.getElementById("siteLabel");

let tld = null;

init().catch(console.error);

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !/^https?:/i.test(tab.url)) {
    siteLabelEl.textContent = "This site: (unavailable)";
    flattenEl.disabled = true;
    blockFontsEl.disabled = true;
    return;
  }

  const hostname = new URL(tab.url).hostname;
  tld = topLevelDomain(hostname);
  siteLabelEl.textContent = `This site: ${tld}`;

  const { sitePrefs } = await chrome.storage.sync.get({ sitePrefs: {} });
  const prefs = sitePrefs[tld] ?? { flatten: false, blockFonts: false };

  flattenEl.checked = !!prefs.flatten;
  blockFontsEl.checked = !!prefs.blockFonts;

  flattenEl.addEventListener("change", onChange);
  blockFontsEl.addEventListener("change", onChange);
}

async function onChange() {
  if (!tld) return;

  const { sitePrefs } = await chrome.storage.sync.get({ sitePrefs: {} });
  const prefs = sitePrefs[tld] ?? { flatten: false, blockFonts: false };

  const updated = {
    ...sitePrefs,
    [tld]: {
      flatten: !!flattenEl.checked,
      blockFonts: !!blockFontsEl.checked
    }
  };

  await chrome.storage.sync.set({ sitePrefs: updated });

  // Tell background to update DNR + re-apply CSS on current tab
  chrome.runtime.sendMessage({ type: "PREFS_CHANGED" }, () => {});
  chrome.runtime.sendMessage({ type: "APPLY_TO_ACTIVE_TAB" }, () => {});
}

// Same helper as background
function topLevelDomain(hostname) {
  const parts = hostname.split(".");
  if (parts.length <= 2) return hostname;
  return parts.slice(-2).join(".");
}
