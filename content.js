(() => {
  if (window.__speedyInitialized) return;
  window.__speedyInitialized = true;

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

  const MIN_SPEED = 0.25;
  const MAX_SPEED = 8;
  const MAX_CHANNEL_ENTRIES = 100;

  let settings = { ...DEFAULT_SETTINGS };
  let boundVideo = null;
  let lastVideoKey = '';
  let lastAppliedChannelKey = '';
  let toastTimeout = null;
  let isBoostActive = false;
  let preBoostSpeed = 1;
  let refreshTimer = null;
  let channelRetryTimer = null;

  const hostname = window.location.hostname;

  function isSiteDisabled() {
    return (settings.disabledSites || []).includes(hostname);
  }

  function isWatchPage() {
    return window.location.pathname === '/watch';
  }

  function isShortsPage() {
    return window.location.pathname.startsWith('/shorts/');
  }

  function clampSpeed(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 1;
    return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round(num * 100) / 100));
  }

  function formatSpeed(speed) {
    const rounded = Math.round(speed * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  }

  function getActiveVideo() {
    if (isShortsPage()) {
      const activeReel = document.querySelector('ytd-reel-video-renderer[is-active] video');
      if (activeReel) return activeReel;
      const shortsPlayerVideo = document.querySelector('#shorts-player video');
      if (shortsPlayerVideo) return shortsPlayerVideo;
    }
    return (
      document.querySelector('#movie_player video.html5-main-video') ||
      document.querySelector('video.html5-main-video') ||
      document.querySelector('video')
    );
  }

  function getVideoKey() {
    if (isWatchPage()) {
      const v = new URLSearchParams(window.location.search).get('v');
      return v ? `watch:${v}` : `watch:${window.location.href}`;
    }
    if (isShortsPage()) {
      return `shorts:${window.location.pathname}`;
    }
    return window.location.pathname;
  }

  function getChannelInfo() {
    let link = null;
    if (isShortsPage()) {
      link = document.querySelector(
        'ytd-reel-video-renderer[is-active] ytd-channel-name a, ytd-reel-video-renderer[is-active] #channel-name a'
      );
    } else {
      link = document.querySelector(
        'ytd-watch-metadata ytd-channel-name a, #owner ytd-channel-name a, #upload-info #channel-name a'
      );
    }

    if (!link) return null;
    const rawHref = link.getAttribute('href') || '';
    const name = link.textContent?.trim() || '';
    const key = rawHref.replace(/^\//, '').split('/')[0] || name;
    if (!key) return null;
    return { key, name: name || key };
  }

  function getTargetInitialSpeed() {
    if (settings.perChannelSpeed) {
      const channel = getChannelInfo();
      if (channel && settings.channelSpeeds && settings.channelSpeeds[channel.key] !== undefined) {
        return clampSpeed(settings.channelSpeeds[channel.key]);
      }
    }
    if (settings.rememberSpeed) {
      return clampSpeed(settings.savedSpeed);
    }
    return 1;
  }

  function persistSpeed(speed) {
    if (isBoostActive) return;
    const clean = clampSpeed(speed);
    const updates = {};

    if (clean !== 1) {
      updates.lastFastSpeed = clean;
      settings.lastFastSpeed = clean;
    }

    if (settings.rememberSpeed) {
      updates.savedSpeed = clean;
      settings.savedSpeed = clean;
    }

    if (settings.perChannelSpeed) {
      const channel = getChannelInfo();
      if (channel) {
        const nextMap = { ...(settings.channelSpeeds || {}) };
        delete nextMap[channel.key];
        nextMap[channel.key] = clean;

        const keys = Object.keys(nextMap);
        if (keys.length > MAX_CHANNEL_ENTRIES) {
          for (let i = 0; i < keys.length - MAX_CHANNEL_ENTRIES; i++) {
            delete nextMap[keys[i]];
          }
        }
        updates.channelSpeeds = nextMap;
        settings.channelSpeeds = nextMap;
      }
    }

    if (Object.keys(updates).length > 0) {
      chrome.storage.sync.set(updates);
    }
  }

  function notifyBadge(speed) {
    try {
      chrome.runtime.sendMessage({
        type: 'UPDATE_BADGE',
        disabled: isSiteDisabled(),
        speed: speed ?? getActiveVideo()?.playbackRate ?? 1,
      });
    } catch {
      // Ignore extension context invalidation on reload
    }
  }

  function applySpeed(speed, { persist = true, toast = false, toastLabel = null } = {}) {
    const video = getActiveVideo();
    const clean = clampSpeed(speed);
    if (video) {
      video.playbackRate = clean;
    }
    if (persist) {
      persistSpeed(clean);
    }
    updateActiveButtons();
    updateRemainingTime();
    notifyBadge(clean);
    if (toast) {
      showToast(toastLabel || `${formatSpeed(clean)}x`);
    }
    return clean;
  }

  function getToastHost() {
    if (isShortsPage()) {
      return (
        document.querySelector('ytd-reel-video-renderer[is-active] #player-container') ||
        document.querySelector('#shorts-player') ||
        document.body
      );
    }
    return document.querySelector('#movie_player') || document.body;
  }

  function showToast(text, persistent = false) {
    const host = getToastHost();
    if (!host) return;

    let toast = document.getElementById('speedy-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'speedy-toast';
    }
    if (toast.parentElement !== host) {
      host.appendChild(toast);
    }

    toast.textContent = text;
    toast.classList.add('visible');
    toast.classList.toggle('boost-active', persistent);

    if (toastTimeout) {
      clearTimeout(toastTimeout);
      toastTimeout = null;
    }

    if (!persistent) {
      toastTimeout = setTimeout(() => {
        toast.classList.remove('visible', 'boost-active');
      }, 900);
    }
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.ceil(seconds);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
  }

  function updateRemainingTime() {
    const badge = document.getElementById('speedy-remaining-time');
    if (!badge) return;

    const video = getActiveVideo();
    if (
      isSiteDisabled() ||
      !settings.showRemainingTime ||
      !video ||
      !Number.isFinite(video.duration) ||
      video.duration <= 0 ||
      Math.abs(video.playbackRate - 1) < 0.01
    ) {
      badge.textContent = '';
      badge.classList.add('speedy-hidden');
      return;
    }

    const remaining = Math.max(0, video.duration - video.currentTime) / video.playbackRate;
    badge.textContent = `• ${formatDuration(remaining)} left`;
    badge.classList.remove('speedy-hidden');
  }

  function ensureRemainingTimeBadge() {
    if (isSiteDisabled() || !isWatchPage() || !settings.showRemainingTime) {
      document.getElementById('speedy-remaining-time')?.remove();
      return;
    }

    const timeDisplay = document.querySelector('#movie_player .ytp-time-display');
    if (!timeDisplay) return;

    let badge = document.getElementById('speedy-remaining-time');
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'speedy-remaining-time';
      badge.className = 'speedy-hidden';
      badge.title = 'Remaining watch time at current playback speed';
      timeDisplay.insertAdjacentElement('afterend', badge);
    }
    updateRemainingTime();
  }

  function createControlButtons(isShorts) {
    const wrapper = document.createElement('div');
    wrapper.id = isShorts ? 'speedy-shorts-bar' : 'speedy-bar';
    if (!isShorts && settings.compactMode) {
      wrapper.classList.add('speedy-compact');
    }

    const stopProp = (e) => e.stopPropagation();
    wrapper.addEventListener('click', stopProp);
    wrapper.addEventListener('mousedown', stopProp);
    wrapper.addEventListener('dblclick', stopProp);

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'speedy-trigger';
    trigger.title = 'Click to reset to 1x';
    trigger.addEventListener('click', () => {
      const video = getActiveVideo();
      if (!video) return;
      const next = Math.abs(video.playbackRate - 1) < 0.01 ? settings.lastFastSpeed || 1.5 : 1;
      applySpeed(next, { persist: true, toast: true });
    });
    wrapper.appendChild(trigger);

    const drawer = document.createElement('div');
    drawer.className = 'speedy-drawer';

    const decBtn = document.createElement('button');
    decBtn.type = 'button';
    decBtn.className = 'speedy-step-btn';
    decBtn.textContent = '−';
    decBtn.title = `Slower (-${settings.stepSize}x)`;
    decBtn.addEventListener('click', () => {
      const video = getActiveVideo();
      const current = video ? video.playbackRate : 1;
      applySpeed(current - (settings.stepSize || 0.25), { persist: true, toast: true });
    });
    drawer.appendChild(decBtn);

    const presetsWrap = document.createElement('div');
    presetsWrap.className = 'speedy-presets';

    const presets = Array.isArray(settings.presets) && settings.presets.length > 0
      ? settings.presets
      : DEFAULT_SETTINGS.presets;

    presets.forEach((rawSpeed) => {
      const speed = clampSpeed(rawSpeed);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'speedy-button';
      btn.dataset.speed = String(speed);
      btn.textContent = `${formatSpeed(speed)}x`;
      btn.addEventListener('click', () => {
        applySpeed(speed, { persist: true });
      });
      presetsWrap.appendChild(btn);
    });
    drawer.appendChild(presetsWrap);

    const incBtn = document.createElement('button');
    incBtn.type = 'button';
    incBtn.className = 'speedy-step-btn';
    incBtn.textContent = '+';
    incBtn.title = `Faster (+${settings.stepSize}x)`;
    incBtn.addEventListener('click', () => {
      const video = getActiveVideo();
      const current = video ? video.playbackRate : 1;
      applySpeed(current + (settings.stepSize || 0.25), { persist: true, toast: true });
    });
    drawer.appendChild(incBtn);

    wrapper.appendChild(drawer);
    return wrapper;
  }

  function updateActiveButtons() {
    const video = getActiveVideo();
    const current = video ? video.playbackRate : 1;

    document.querySelectorAll('.speedy-trigger').forEach((trigger) => {
      trigger.textContent = `${formatSpeed(current)}x`;
      trigger.classList.toggle('speedy-non-default', Math.abs(current - 1) >= 0.01);
    });

    document.querySelectorAll('.speedy-button').forEach((btn) => {
      const speed = parseFloat(btn.dataset.speed);
      btn.classList.toggle('active-speed', Math.abs(current - speed) < 0.005);
    });
  }

  function removeAllUI() {
    document.getElementById('speedy-bar')?.remove();
    document.getElementById('speedy-shorts-bar')?.remove();
    document.getElementById('speedy-remaining-time')?.remove();
    document.getElementById('speedy-toast')?.remove();
  }

  function syncBarHeight() {
    const bar = document.getElementById('speedy-bar');
    if (!bar) return;
    const ref =
      document.querySelector('#movie_player .ytp-right-controls') ||
      document.querySelector('#movie_player .ytp-time-display') ||
      document.querySelector('#movie_player .ytp-play-button');
    if (!ref) return;
    const height = Math.round(ref.getBoundingClientRect().height);
    if (height >= 32 && height <= 60) {
      bar.style.setProperty('--speedy-bar-height', `${height}px`);
    }
  }

  function mountWatchUI() {
    document.getElementById('speedy-shorts-bar')?.remove();
    const controlsContainer = document.querySelector('#movie_player .ytp-left-controls');
    if (!controlsContainer || !controlsContainer.parentNode) return;

    if (!document.getElementById('speedy-bar')) {
      const bar = createControlButtons(false);
      controlsContainer.parentNode.insertBefore(bar, controlsContainer.nextSibling);
    } else {
      document.getElementById('speedy-bar').classList.toggle('speedy-compact', Boolean(settings.compactMode));
    }

    syncBarHeight();
    ensureRemainingTimeBadge();
    updateActiveButtons();
  }

  function mountShortsUI() {
    document.getElementById('speedy-bar')?.remove();
    document.getElementById('speedy-remaining-time')?.remove();

    if (!settings.shortsEnabled) {
      document.getElementById('speedy-shorts-bar')?.remove();
      return;
    }

    const activeHost =
      document.querySelector('ytd-reel-video-renderer[is-active] #player-container') ||
      document.querySelector('#shorts-player');
    if (!activeHost) return;

    const existing = document.getElementById('speedy-shorts-bar');
    if (existing && existing.parentElement !== activeHost) {
      existing.remove();
    }

    if (!document.getElementById('speedy-shorts-bar')) {
      const bar = createControlButtons(true);
      activeHost.appendChild(bar);
    }
    updateActiveButtons();
  }

  function rebuildUI() {
    document.getElementById('speedy-bar')?.remove();
    document.getElementById('speedy-shorts-bar')?.remove();
    if (isSiteDisabled()) {
      removeAllUI();
      return;
    }
    if (isWatchPage()) {
      mountWatchUI();
    } else if (isShortsPage()) {
      mountShortsUI();
    }
  }

  function bindVideo(video) {
    if (!video || boundVideo === video) return;
    boundVideo = video;

    video.addEventListener('ratechange', () => {
      updateActiveButtons();
      updateRemainingTime();
      notifyBadge(video.playbackRate);
    });

    video.addEventListener('timeupdate', updateRemainingTime);
    video.addEventListener('durationchange', updateRemainingTime);
    video.addEventListener('loadedmetadata', () => {
      if (!isSiteDisabled()) {
        const target = getTargetInitialSpeed();
        if (Math.abs(video.playbackRate - target) >= 0.01) {
          applySpeed(target, { persist: false });
        }
      }
      updateRemainingTime();
    });
  }

  function scheduleChannelCheck(expectedVideoKey) {
    if (channelRetryTimer) {
      clearTimeout(channelRetryTimer);
      channelRetryTimer = null;
    }

    let attempts = 0;
    const tryApplyChannelSpeed = () => {
      if (isSiteDisabled() || getVideoKey() !== expectedVideoKey) return;
      const channel = getChannelInfo();
      if (channel) {
        if (channel.key !== lastAppliedChannelKey) {
          lastAppliedChannelKey = channel.key;
          const target = getTargetInitialSpeed();
          applySpeed(target, { persist: false });
        }
        return;
      }
      attempts += 1;
      if (attempts < 10) {
        channelRetryTimer = setTimeout(tryApplyChannelSpeed, 200);
      }
    };

    tryApplyChannelSpeed();
  }

  function syncPlayerState() {
    if (isSiteDisabled()) {
      removeAllUI();
      notifyBadge(1);
      return;
    }

    const video = getActiveVideo();
    if (video) {
      bindVideo(video);
    }

    if (isWatchPage()) {
      mountWatchUI();
    } else if (isShortsPage()) {
      mountShortsUI();
    } else {
      removeAllUI();
      notifyBadge(1);
      return;
    }

    const videoKey = getVideoKey();
    if (videoKey !== lastVideoKey) {
      lastVideoKey = videoKey;
      lastAppliedChannelKey = '';
      isBoostActive = false;

      if (video) {
        const initialSpeed = getTargetInitialSpeed();
        applySpeed(initialSpeed, { persist: false });
      }
      if (settings.perChannelSpeed) {
        scheduleChannelCheck(videoKey);
      }
    } else {
      updateActiveButtons();
      updateRemainingTime();
      notifyBadge(video?.playbackRate ?? 1);
    }
  }

  function scheduleSync() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      syncPlayerState();
    }, 120);
  }

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    );
  }

  function matchesBoostKey(e) {
    const key = settings.boostKey || 'KeyZ';
    if (key === 'Shift') {
      return e.key === 'Shift';
    }
    return e.code === key;
  }

  function releaseBoost() {
    if (!isBoostActive) return;
    isBoostActive = false;
    applySpeed(preBoostSpeed, { persist: false, toast: true });
  }

  function handleKeyDown(e) {
    if (isSiteDisabled() || isTypingTarget(e.target)) return;
    if (!isWatchPage() && !(isShortsPage() && settings.shortsEnabled)) return;

    const video = getActiveVideo();
    if (!video) return;

    if (settings.holdBoostEnabled && matchesBoostKey(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!e.repeat && !isBoostActive) {
        preBoostSpeed = video.playbackRate;
        isBoostActive = true;
        const boost = clampSpeed(settings.boostSpeed || 2.5);
        video.playbackRate = boost;
        updateActiveButtons();
        updateRemainingTime();
        notifyBadge(boost);
        showToast(`⚡ ${formatSpeed(boost)}x Boost`, true);
      }
      return;
    }

    if (!settings.shortcutsEnabled || e.ctrlKey || e.metaKey || e.altKey) return;

    const step = Number(settings.stepSize) || 0.25;
    if (e.code === 'BracketLeft') {
      e.preventDefault();
      applySpeed(video.playbackRate - step, { persist: true, toast: true });
    } else if (e.code === 'BracketRight') {
      e.preventDefault();
      applySpeed(video.playbackRate + step, { persist: true, toast: true });
    } else if (e.code === 'Backslash') {
      e.preventDefault();
      const target =
        Math.abs(video.playbackRate - 1) < 0.01 ? settings.lastFastSpeed || 1.5 : 1;
      applySpeed(target, { persist: true, toast: true });
    }
  }

  function handleKeyUp(e) {
    if (isBoostActive && matchesBoostKey(e)) {
      releaseBoost();
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message?.type) return;

    if (message.type === 'GET_STATUS') {
      const video = getActiveVideo();
      const channel = getChannelInfo();
      sendResponse({
        isYouTube: true,
        enabled: !isSiteDisabled(),
        speed: video ? video.playbackRate : clampSpeed(settings.savedSpeed),
        channelName: channel?.name || null,
        channelKey: channel?.key || null,
        isWatch: isWatchPage(),
        isShorts: isShortsPage(),
        hasVideo: Boolean(video),
      });
      return;
    }

    if (message.type === 'SET_SPEED') {
      const applied = applySpeed(message.speed, {
        persist: message.persist !== false,
        toast: Boolean(message.toast),
      });
      sendResponse({ ok: true, speed: applied });
      return;
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync') return;

    let shouldRebuild = false;
    for (const [key, { newValue }] of Object.entries(changes)) {
      settings[key] = newValue === undefined ? DEFAULT_SETTINGS[key] : newValue;
      if (
        key === 'presets' ||
        key === 'compactMode' ||
        key === 'disabledSites' ||
        key === 'shortsEnabled' ||
        key === 'stepSize'
      ) {
        shouldRebuild = true;
      }
      if (key === 'showRemainingTime') {
        ensureRemainingTimeBadge();
      }
    }

    if (shouldRebuild) {
      rebuildUI();
    }
    syncPlayerState();
  });

  document.addEventListener('yt-navigate-finish', () => {
    lastVideoKey = '';
    scheduleSync();
  });
  document.addEventListener('yt-page-data-updated', scheduleSync);
  document.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('keyup', handleKeyUp, true);
  window.addEventListener('blur', releaseBoost);
  window.addEventListener('resize', syncBarHeight);
  document.addEventListener('fullscreenchange', () => setTimeout(syncBarHeight, 80));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseBoost();
  });

  const observer = new MutationObserver(() => {
    if (isSiteDisabled()) return;
    if (isWatchPage() && !document.getElementById('speedy-bar')) {
      scheduleSync();
    } else if (isShortsPage() && settings.shortsEnabled) {
      const activeHost = document.querySelector('ytd-reel-video-renderer[is-active] #player-container');
      const existing = document.getElementById('speedy-shorts-bar');
      if (activeHost && (!existing || existing.parentElement !== activeHost)) {
        scheduleSync();
      }
    }
  });

  chrome.storage.sync.get(DEFAULT_SETTINGS, (data) => {
    settings = { ...DEFAULT_SETTINGS, ...data };
    syncPlayerState();
    observer.observe(document.body, { childList: true, subtree: true });
  });
})();
