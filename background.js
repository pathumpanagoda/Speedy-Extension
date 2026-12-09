const DEFAULT_SETTINGS = {
  disabledSites: [],
  presets: [0.5, 1, 1.25, 1.5, 2, 2.5, 3],
  rememberSpeed: true,
  savedSpeed: 1,
  lastFastSpeed: 1.5,
  perChannelSpeed: false,
  channelSpeeds: {},
  compactMode: false,
  showRemainingTime: true,
  shortsEnabled: true,
  shortcutsEnabled: true,
  stepSize: 0.25,
  holdBoostEnabled: true,
  boostKey: 'KeyZ',
  boostSpeed: 2.5,
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(null, (existing) => {
    const missing = {};
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      if (existing[key] === undefined) {
        missing[key] = value;
      }
    }
    if (Object.keys(missing).length > 0) {
      chrome.storage.sync.set(missing);
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === 'UPDATE_BADGE' && sender.tab?.id !== undefined) {
    const tabId = sender.tab.id;
    if (message.disabled) {
      chrome.action.setBadgeText({ tabId, text: 'OFF' });
      chrome.action.setBadgeBackgroundColor({ tabId, color: '#555555' });
      return;
    }

    const speed = Number(message.speed) || 1;
    const text = speed === 1 ? '' : `${Number(speed.toFixed(2))}x`;
    chrome.action.setBadgeText({ tabId, text });
    if (text) {
      chrome.action.setBadgeBackgroundColor({ tabId, color: '#ff0033' });
    }
  }
});
