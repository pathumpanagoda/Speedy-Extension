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

let settings = { ...DEFAULT_SETTINGS };
let activeTabId = null;
let activeHostname = null;
let activeChannelName = null;
let currentSpeed = 1;

const el = {
  siteToggleWrap: document.getElementById('site-toggle-wrap'),
  disableToggle: document.getElementById('disable-toggle'),
  toggleLabel: document.getElementById('toggle-label'),
  channelPill: document.getElementById('channel-pill'),
  speedReadout: document.getElementById('speed-readout'),
  speedSlider: document.getElementById('speed-slider'),
  stepDownBtn: document.getElementById('step-down-btn'),
  stepUpBtn: document.getElementById('step-up-btn'),
  resetSpeedBtn: document.getElementById('reset-speed-btn'),
  quickChips: document.getElementById('quick-chips'),
  channelCountDesc: document.getElementById('channel-count-desc'),
  presetEditorList: document.getElementById('preset-editor-list'),
  addPresetForm: document.getElementById('add-preset-form'),
  newPresetInput: document.getElementById('new-preset-input'),
  resetPresetsBtn: document.getElementById('reset-presets-btn'),
  clearChannelsBtn: document.getElementById('clear-channels-btn'),
  optRememberSpeed: document.getElementById('opt-remember-speed'),
  optPerChannel: document.getElementById('opt-per-channel'),
  optCompactMode: document.getElementById('opt-compact-mode'),
  optRemainingTime: document.getElementById('opt-remaining-time'),
  optShortsEnabled: document.getElementById('opt-shorts-enabled'),
  optShortcuts: document.getElementById('opt-shortcuts'),
  optStepSize: document.getElementById('opt-step-size'),
  optHoldBoost: document.getElementById('opt-hold-boost'),
  optBoostKey: document.getElementById('opt-boost-key'),
  optBoostSpeed: document.getElementById('opt-boost-speed'),
};

function clampSpeed(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.min(8, Math.max(0.25, Math.round(num * 100) / 100));
}

function formatSpeed(speed) {
  const rounded = Math.round(speed * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded}x`;
}

function renderSpeedUI(speed) {
  currentSpeed = clampSpeed(speed);
  el.speedReadout.textContent = formatSpeed(currentSpeed);
  el.speedSlider.value = String(Math.min(4, Math.max(0.25, currentSpeed)));

  el.quickChips.querySelectorAll('.speed-chip').forEach((chip) => {
    const val = parseFloat(chip.dataset.speed);
    chip.classList.toggle('active', Math.abs(val - currentSpeed) < 0.005);
  });
}

function renderQuickChips() {
  el.quickChips.innerHTML = '';
  const presets = settings.presets.length ? settings.presets : DEFAULT_SETTINGS.presets;
  presets.forEach((raw) => {
    const val = clampSpeed(raw);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'speed-chip';
    btn.dataset.speed = String(val);
    btn.textContent = formatSpeed(val);
    if (Math.abs(val - currentSpeed) < 0.005) {
      btn.classList.add('active');
    }
    btn.addEventListener('click', () => applySpeedChange(val));
    el.quickChips.appendChild(btn);
  });
}

function renderPresetEditor() {
  el.presetEditorList.innerHTML = '';
  const presets = settings.presets.length ? settings.presets : DEFAULT_SETTINGS.presets;
  presets.forEach((raw) => {
    const val = clampSpeed(raw);
    const tag = document.createElement('span');
    tag.className = 'preset-tag';
    tag.textContent = formatSpeed(val);

    if (presets.length > 1) {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'preset-remove-btn';
      removeBtn.title = `Remove ${formatSpeed(val)}`;
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        const next = settings.presets.filter((p) => Math.abs(p - val) >= 0.005);
        saveSetting({ presets: next });
      });
      tag.appendChild(removeBtn);
    }

    el.presetEditorList.appendChild(tag);
  });
}

function renderChannelCount() {
  const count = Object.keys(settings.channelSpeeds || {}).length;
  el.channelCountDesc.textContent =
    count > 0
      ? `Save per channel (${count} channel${count === 1 ? '' : 's'} saved)`
      : 'Save different speeds per channel';
}

function renderSettingsControls() {
  el.optRememberSpeed.checked = Boolean(settings.rememberSpeed);
  el.optPerChannel.checked = Boolean(settings.perChannelSpeed);
  el.optCompactMode.checked = Boolean(settings.compactMode);
  el.optRemainingTime.checked = Boolean(settings.showRemainingTime);
  el.optShortsEnabled.checked = Boolean(settings.shortsEnabled);
  el.optShortcuts.checked = Boolean(settings.shortcutsEnabled);
  el.optStepSize.value = String(settings.stepSize || 0.25);
  el.optHoldBoost.checked = Boolean(settings.holdBoostEnabled);
  el.optBoostKey.value = settings.boostKey || 'KeyZ';
  el.optBoostSpeed.value = String(settings.boostSpeed || 2.5);

  renderQuickChips();
  renderPresetEditor();
  renderChannelCount();
}

function saveSetting(partial) {
  settings = { ...settings, ...partial };
  chrome.storage.sync.set(partial);
  renderSettingsControls();
}

function applySpeedChange(newSpeed) {
  const clean = clampSpeed(newSpeed);
  renderSpeedUI(clean);

  if (activeTabId !== null) {
    chrome.tabs.sendMessage(
      activeTabId,
      { type: 'SET_SPEED', speed: clean, persist: true },
      () => {
        if (chrome.runtime.lastError) {
          saveSetting({ savedSpeed: clean });
        }
      }
    );
  } else {
    saveSetting({ savedSpeed: clean });
  }
}

function updateSiteToggleUI() {
  if (!activeHostname || !activeHostname.includes('youtube.com')) {
    el.siteToggleWrap.classList.add('unavailable');
    el.disableToggle.checked = false;
    el.toggleLabel.textContent = 'YouTube only';
    return;
  }

  el.siteToggleWrap.classList.remove('unavailable');
  const isEnabled = !(settings.disabledSites || []).includes(activeHostname);
  el.disableToggle.checked = isEnabled;
  el.toggleLabel.textContent = isEnabled ? 'Active' : 'Disabled';
}

// Tab switching
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${target}`);
    });
  });
});

// Site enable/disable toggle
el.disableToggle.addEventListener('change', () => {
  if (!activeHostname) return;
  let disabledSites = [...(settings.disabledSites || [])];
  if (el.disableToggle.checked) {
    disabledSites = disabledSites.filter((site) => site !== activeHostname);
  } else if (!disabledSites.includes(activeHostname)) {
    disabledSites.push(activeHostname);
  }
  saveSetting({ disabledSites });
  updateSiteToggleUI();
});

// Speed controls
el.speedSlider.addEventListener('input', () => {
  applySpeedChange(parseFloat(el.speedSlider.value));
});

el.stepDownBtn.addEventListener('click', () => {
  applySpeedChange(currentSpeed - (Number(settings.stepSize) || 0.25));
});

el.stepUpBtn.addEventListener('click', () => {
  applySpeedChange(currentSpeed + (Number(settings.stepSize) || 0.25));
});

el.resetSpeedBtn.addEventListener('click', () => {
  applySpeedChange(1);
});

// Feature toggles
el.optRememberSpeed.addEventListener('change', () => saveSetting({ rememberSpeed: el.optRememberSpeed.checked }));
el.optPerChannel.addEventListener('change', () => saveSetting({ perChannelSpeed: el.optPerChannel.checked }));
el.optCompactMode.addEventListener('change', () => saveSetting({ compactMode: el.optCompactMode.checked }));
el.optRemainingTime.addEventListener('change', () => saveSetting({ showRemainingTime: el.optRemainingTime.checked }));
el.optShortsEnabled.addEventListener('change', () => saveSetting({ shortsEnabled: el.optShortsEnabled.checked }));
el.optShortcuts.addEventListener('change', () => saveSetting({ shortcutsEnabled: el.optShortcuts.checked }));
el.optStepSize.addEventListener('change', () => saveSetting({ stepSize: parseFloat(el.optStepSize.value) }));
el.optHoldBoost.addEventListener('change', () => saveSetting({ holdBoostEnabled: el.optHoldBoost.checked }));
el.optBoostKey.addEventListener('change', () => saveSetting({ boostKey: el.optBoostKey.value }));
el.optBoostSpeed.addEventListener('change', () => saveSetting({ boostSpeed: parseFloat(el.optBoostSpeed.value) }));

// Custom presets form
el.addPresetForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = clampSpeed(parseFloat(el.newPresetInput.value));
  if (!Number.isFinite(val)) return;

  const exists = settings.presets.some((p) => Math.abs(p - val) < 0.005);
  if (!exists) {
    const next = [...settings.presets, val].sort((a, b) => a - b);
    saveSetting({ presets: next });
  }
  el.newPresetInput.value = '';
});

el.resetPresetsBtn.addEventListener('click', () => {
  saveSetting({ presets: [...DEFAULT_SETTINGS.presets] });
});

el.clearChannelsBtn.addEventListener('click', () => {
  saveSetting({ channelSpeeds: {} });
  const prev = el.clearChannelsBtn.textContent;
  el.clearChannelsBtn.textContent = 'Channel speeds cleared!';
  setTimeout(() => {
    el.clearChannelsBtn.textContent = prev;
  }, 1400);
});

// Initialize popup
chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
  settings = { ...DEFAULT_SETTINGS, ...stored };
  renderSettingsControls();
  renderSpeedUI(settings.savedSpeed || 1);

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs?.[0];
    if (!tab?.url) {
      updateSiteToggleUI();
      el.channelPill.textContent = 'No active tab';
      return;
    }

    try {
      const parsed = new URL(tab.url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        activeHostname = parsed.hostname;
      }
    } catch {
      activeHostname = null;
    }

    updateSiteToggleUI();

    if (activeHostname && activeHostname.includes('youtube.com') && tab.id !== undefined) {
      activeTabId = tab.id;
      chrome.tabs.sendMessage(tab.id, { type: 'GET_STATUS' }, (res) => {
        if (chrome.runtime.lastError || !res) {
          el.channelPill.textContent = 'Reload video tab';
          return;
        }
        renderSpeedUI(res.speed || settings.savedSpeed || 1);
        activeChannelName = res.channelName;
        if (activeChannelName) {
          el.channelPill.textContent = activeChannelName;
        } else if (res.isShorts) {
          el.channelPill.textContent = 'YouTube Shorts';
        } else if (res.isWatch) {
          el.channelPill.textContent = 'YouTube Watch';
        } else {
          el.channelPill.textContent = 'YouTube';
        }
      });
    } else {
      el.channelPill.textContent = 'Open YouTube';
    }
  });
});
