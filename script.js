﻿(() => {
  'use strict';

  const FLIP_DURATION_MS = 440;
  const STORAGE_KEY = 'flip-clock-prefs-v1';
  const STUDY_LOG_KEY = 'flip-clock-study-log-v1';
  const STUDY_ACTIVE_KEY = 'flip-clock-study-active-v1';

  const DEFAULT_PREFS = {
    format24: true,
    theme: 'noir',
    showSeconds: true,
    showDate: false,
    sound: false,
    ringtone: 'airtel',
  };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : { ...DEFAULT_PREFS };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors in restricted contexts
    }
    const token = window.TavernConvex?.getToken();
    if (token) {
      window.TavernConvex.mutation('study:savePrefs', {
        token,
        format24: prefs.format24,
        theme: prefs.theme,
        showSeconds: prefs.showSeconds,
        showDate: prefs.showDate,
        sound: prefs.sound,
        ringtone: prefs.ringtone,
      }).catch(() => {});
    }
  }

  // Synthesized mechanical split-flap click & real OG ringtones
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.alarmTracks = {
        airtel: this.createTrack('assets/airtel-og.mp3'),
        nokia: this.createTrack('assets/nokia-og.mp3'),
      };
      this.primed = false;
      this.ambientTracks = {
        rain: this.createTrack('assets/rain.ogg'),
        fire: this.createTrack('assets/fire.mp3'),
        brown: this.createTrack('assets/brown.mp3'),
        wind: this.createTrack('assets/wind.ogg'),
      };
      this.ambientType = 'off';
    }

    createTrack(src) {
      const audio = new Audio(src);
      audio.loop = true;
      audio.preload = 'auto';
      return audio;
    }

    primeAlarm() {
      if (this.primed) return;
      this.primed = true;
      Object.values(this.alarmTracks).forEach((audio) => {
        const prevMuted = audio.muted;
        audio.muted = true;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = prevMuted;
          }).catch(() => {
            audio.muted = prevMuted;
          });
        } else {
          audio.muted = prevMuted;
        }
      });
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playFlipClick() {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;

      // Short filtered noise burst for plastic card snap
      const bufferSize = Math.floor(ctx.sampleRate * 0.022);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.Q.setValueAtTime(1.4, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
    }

    startAlarm(tone = 'airtel') {
      this.stopAlarm();
      const audio = this.alarmTracks[tone] || this.alarmTracks.airtel;
      audio.muted = false;
      audio.loop = true;
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }

    stopAlarm() {
      Object.values(this.alarmTracks).forEach((audio) => {
        audio.pause();
        audio.currentTime = 0;
      });
    }

    stopAmbient() {
      Object.values(this.ambientTracks).forEach((audio) => {
        audio.pause();
      });
      this.ambientType = 'off';
    }

    setAmbient(type, volume = 0.45) {
      if (type === 'off' || !this.ambientTracks[type]) {
        this.stopAmbient();
        return;
      }

      Object.entries(this.ambientTracks).forEach(([key, audio]) => {
        if (key !== type) audio.pause();
      });

      this.ambientType = type;
      const track = this.ambientTracks[type];
      track.volume = Math.max(0, Math.min(1, volume));
      track.loop = true;
      if (track.paused) {
        track.play().catch(() => {});
      }
    }
  }

  class FlipCard {
    constructor(el) {
      this.el = el;
      this.topDigit = el.querySelector('.card-top .digit');
      this.bottomDigit = el.querySelector('.card-bottom .digit');
      this.value = null;
      this.cleanupTimer = null;
    }

    setValue(next, animate = true) {
      const nextStr = String(next);
      if (this.value === nextStr) return false;

      const prevStr = this.value;
      this.value = nextStr;

      if (!animate || prevStr === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.clearFlaps();
        this.topDigit.textContent = nextStr;
        this.bottomDigit.textContent = nextStr;
        return false;
      }

      this.clearFlaps();

      // Top static half shows new digit; bottom static half keeps old digit until flap lands
      this.topDigit.textContent = nextStr;
      this.bottomDigit.textContent = prevStr;

      const flapTop = document.createElement('div');
      flapTop.className = 'card-face flap-top';
      flapTop.innerHTML = `<span class="digit">${prevStr}</span>`;

      const flapBottom = document.createElement('div');
      flapBottom.className = 'card-face flap-bottom';
      flapBottom.innerHTML = `<span class="digit">${nextStr}</span>`;

      this.el.appendChild(flapTop);
      this.el.appendChild(flapBottom);

      const finish = () => {
        this.bottomDigit.textContent = nextStr;
        flapTop.remove();
        flapBottom.remove();
        if (this.cleanupTimer) {
          clearTimeout(this.cleanupTimer);
          this.cleanupTimer = null;
        }
      };

      flapBottom.addEventListener('animationend', finish, { once: true });
      this.cleanupTimer = setTimeout(finish, FLIP_DURATION_MS + 60);
      return true;
    }

    clearFlaps() {
      if (this.cleanupTimer) {
        clearTimeout(this.cleanupTimer);
        this.cleanupTimer = null;
      }
      this.el.querySelectorAll('.flap-top, .flap-bottom').forEach((node) => node.remove());
    }
  }

  // DOM References
  const cards = {};
  document.querySelectorAll('.flip-card[data-unit]').forEach((el) => {
    cards[el.dataset.unit] = new FlipCard(el);
  });

  const periodBadge = document.getElementById('periodBadge');
  const secondsGroup = document.getElementById('secondsGroup');
  const statusLine = document.getElementById('statusLine');
  const countdownBar = document.getElementById('countdownBar');
  const studyBar = document.getElementById('studyBar');

  const modeClockBtn = document.getElementById('modeClockBtn');
  const modeCountdownBtn = document.getElementById('modeCountdownBtn');
  const modeStudyBtn = document.getElementById('modeStudyBtn');
  const accountDockLink = document.getElementById('accountDockLink');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const optionsBtn = document.getElementById('optionsBtn');
  const optionsPanel = document.getElementById('optionsPanel');

  const toggleSeconds = document.getElementById('toggleSeconds');
  const toggleDate = document.getElementById('toggleDate');
  const toggleSound = document.getElementById('toggleSound');

  const cdToggleBtn = document.getElementById('cdToggleBtn');
  const cdResetBtn = document.getElementById('cdResetBtn');
  const customTimeBtn = document.getElementById('customTimeBtn');
  const customBackdrop = document.getElementById('customBackdrop');
  const customForm = document.getElementById('customForm');
  const customCancelBtn = document.getElementById('customCancelBtn');
  const inputHours = document.getElementById('inputHours');
  const inputMinutes = document.getElementById('inputMinutes');
  const inputSeconds = document.getElementById('inputSeconds');

  const studySubjectInput = document.getElementById('studySubjectInput');
  const studyToggleBtn = document.getElementById('studyToggleBtn');
  const studyStopSaveBtn = document.getElementById('studyStopSaveBtn');
  const studySoundBtn = document.getElementById('studySoundBtn');
  const studySoundPanel = document.getElementById('studySoundPanel');
  const studySoundVol = document.getElementById('studySoundVol');
  const studyLogBtn = document.getElementById('studyLogBtn');
  const studyLogBackdrop = document.getElementById('studyLogBackdrop');
  const studyLogSummary = document.getElementById('studyLogSummary');
  const studyLogList = document.getElementById('studyLogList');
  const studyClearLogBtn = document.getElementById('studyClearLogBtn');
  const studyLogCloseBtn = document.getElementById('studyLogCloseBtn');

  const sound = new SoundEngine();
  const prefs = loadPrefs();

  const state = {
    mode: 'clock', // 'clock' | 'countdown' | 'study'
    cdDurationSec: 25 * 60,
    cdRemainingSec: 25 * 60,
    cdRunning: false,
    cdEndTimeMs: 0,
    cdFinished: false,
    cdRinging: false,
    studyTargetSec: 25 * 60,
    studyRemainingSec: 25 * 60,
    studyElapsedSec: 0,
    studyRunning: false,
    studyEndTimeMs: 0,
    studyFinished: false,
    studyRinging: false,
    studyActive: false,
    studySound: 'off',
    studySoundVol: 45,
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function renderDigits(hh, mm, ss, animate = true) {
    const hStr = pad2(hh);
    const mStr = pad2(mm);
    const sStr = pad2(ss);

    const flipped = [
      cards.h1.setValue(hStr[0], animate),
      cards.h2.setValue(hStr[1], animate),
      cards.m1.setValue(mStr[0], animate),
      cards.m2.setValue(mStr[1], animate),
      cards.s1.setValue(sStr[0], animate),
      cards.s2.setValue(sStr[1], animate),
    ].some(Boolean);

    if (flipped && prefs.sound) {
      sound.playFlipClick();
    }
  }

  function updateClock(animate = true) {
    const now = new Date();
    let hours = now.getHours();
    const minutes = now.getMinutes();
    const seconds = now.getSeconds();

    if (!prefs.format24) {
      const period = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12 || 12;
      periodBadge.textContent = period;
      periodBadge.hidden = false;
    } else {
      periodBadge.hidden = true;
    }

    renderDigits(hours, minutes, seconds, animate);

    if (prefs.showDate) {
      statusLine.textContent = now.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      });
    } else {
      statusLine.textContent = '';
    }
  }

  function updateCountdown(animate = true) {
    periodBadge.hidden = true;

    if (state.cdRunning) {
      const msLeft = Math.max(0, state.cdEndTimeMs - Date.now());
      state.cdRemainingSec = Math.ceil(msLeft / 1000);

      if (msLeft <= 0) {
        state.cdRunning = false;
        state.cdFinished = true;
        state.cdRinging = true;
        cdToggleBtn.textContent = 'Stop Alarm';
        cdToggleBtn.classList.add('is-alarm');
        sound.startAlarm(prefs.ringtone);
      }
    }

    const total = Math.max(0, state.cdRemainingSec);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    renderDigits(hours, minutes, seconds, animate);

    if (state.cdFinished) {
      statusLine.textContent = 'Time is up';
    } else if (state.cdRunning) {
      statusLine.textContent = 'Countdown running';
    } else {
      statusLine.textContent = 'Countdown paused';
    }
  }

  function tick(animate = true) {
    if (state.mode === 'clock') {
      updateClock(animate);
    } else if (state.mode === 'countdown') {
      updateCountdown(animate);
    } else {
      updateStudy(animate);
    }
  }

  // Apply preferences to DOM
  function applyPrefs() {
    document.body.dataset.theme = prefs.theme;
    secondsGroup.hidden = state.mode === 'clock' ? !prefs.showSeconds : false;

    toggleSeconds.checked = prefs.showSeconds;
    toggleDate.checked = prefs.showDate;
    toggleSound.checked = prefs.sound;

    document.querySelectorAll('[data-format]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.dataset.format === '24') === prefs.format24);
    });

    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.themeChoice === prefs.theme);
    });

    document.querySelectorAll('[data-ringtone]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.ringtone === prefs.ringtone);
    });

    tick(false);
  }

  function stopAlarmState() {
    if (!state.cdRinging && !state.studyRinging) return;
    state.cdRinging = false;
    state.studyRinging = false;
    sound.stopAlarm();
    cdToggleBtn.classList.remove('is-alarm');
    cdToggleBtn.textContent = 'Start';
    studyToggleBtn.classList.remove('is-alarm');
    studyToggleBtn.textContent = 'Pause';
  }

  // Mode switching
  function setMode(nextMode) {
    if (nextMode === 'clock') {
      stopAlarmState();
    }
    if (nextMode !== 'study') {
      studySoundPanel.hidden = true;
      studySoundBtn.setAttribute('aria-expanded', 'false');
      sound.stopAmbient();
    } else if (state.studySound !== 'off') {
      sound.setAmbient(state.studySound, state.studySoundVol / 100);
    }
    state.mode = nextMode;
    const isClock = nextMode === 'clock';
    const isCountdown = nextMode === 'countdown';
    const isStudy = nextMode === 'study';

    modeClockBtn.classList.toggle('is-active', isClock);
    modeCountdownBtn.classList.toggle('is-active', isCountdown);
    modeStudyBtn.classList.toggle('is-active', isStudy);

    countdownBar.hidden = !isCountdown;
    studyBar.hidden = !isStudy;
    secondsGroup.hidden = isClock ? !prefs.showSeconds : false;

    if (isCountdown) {
      syncPresetButtons();
    } else if (isStudy) {
      syncStudyPresetButtons();
      updateStudyControlsUI();
    }

    tick(false);
  }

  function syncPresetButtons() {
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.preset) === state.cdDurationSec);
    });
  }

  // Countdown actions
  function setCountdownDuration(seconds) {
    stopAlarmState();
    state.cdRunning = false;
    state.cdFinished = false;
    state.cdDurationSec = Math.max(1, Math.min(seconds, 99 * 3600 + 59 * 60 + 59));
    state.cdRemainingSec = state.cdDurationSec;
    cdToggleBtn.textContent = 'Start';
    syncPresetButtons();
    updateCountdown(true);
  }

  function toggleCountdown() {
    if (state.cdRinging) {
      stopAlarmState();
      updateCountdown(false);
      return;
    }

    if (state.cdRunning) {
      state.cdRemainingSec = Math.max(0, Math.ceil((state.cdEndTimeMs - Date.now()) / 1000));
      state.cdRunning = false;
      cdToggleBtn.textContent = 'Resume';
    } else {
      if (state.cdRemainingSec <= 0) {
        state.cdRemainingSec = state.cdDurationSec;
      }
      sound.ensureContext();
      sound.primeAlarm();
      state.cdFinished = false;
      state.cdEndTimeMs = Date.now() + state.cdRemainingSec * 1000;
      state.cdRunning = true;
      cdToggleBtn.textContent = 'Pause';
    }
    updateCountdown(false);
  }

  function resetCountdown() {
    stopAlarmState();
    state.cdRunning = false;
    state.cdFinished = false;
    state.cdRemainingSec = state.cdDurationSec;
    cdToggleBtn.textContent = 'Start';
    updateCountdown(true);
  }

  // =========================================================================
  // Study Mode & localStorage Persistence
  // =========================================================================

  function loadStudyLog() {
    try {
      const raw = localStorage.getItem(STUDY_LOG_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveStudyLog(entries) {
    try {
      localStorage.setItem(STUDY_LOG_KEY, JSON.stringify(entries));
    } catch {
      // Ignore storage errors
    }
  }

  function formatDurationShort(totalSec) {
    const s = Math.max(0, Math.round(totalSec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const remS = s % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    if (m > 0) return `${m}m`;
    return `${remS}s`;
  }

  function updateStudyLogBadge() {
    const log = loadStudyLog();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todaySec = log
      .filter((entry) => entry.timestamp >= startOfDay.getTime())
      .reduce((sum, entry) => sum + (entry.seconds || 0), 0);

    studyLogBtn.textContent = todaySec > 0 ? `Log · ${formatDurationShort(todaySec)}` : 'Log';
  }

  function recordStudySession(subject, seconds, completed) {
    if (seconds < 5) return;
    const cleanSubject = (subject || '').trim() || 'Study';
    const ts = Date.now();
    const roundedSec = Math.round(seconds);
    const log = loadStudyLog();
    log.unshift({
      id: `${ts}-${Math.random().toString(36).slice(2, 7)}`,
      subject: cleanSubject,
      seconds: roundedSec,
      completed: Boolean(completed),
      timestamp: ts,
    });
    saveStudyLog(log.slice(0, 200));
    updateStudyLogBadge();

    const token = window.TavernConvex?.getToken();
    if (token) {
      window.TavernConvex.mutation('study:addLog', {
        token,
        subject: cleanSubject,
        seconds: roundedSec,
        completed: Boolean(completed),
        timestamp: ts,
      }).catch(() => {});
    }
  }

  function persistActiveStudy() {
    try {
      if (!state.studyActive && state.studyElapsedSec === 0) {
        localStorage.removeItem(STUDY_ACTIVE_KEY);
        return;
      }
      localStorage.setItem(
        STUDY_ACTIVE_KEY,
        JSON.stringify({
          subject: studySubjectInput.value,
          targetSec: state.studyTargetSec,
          remainingSec: state.studyRemainingSec,
          elapsedSec: state.studyElapsedSec,
          running: state.studyRunning,
          endTimeMs: state.studyEndTimeMs,
          active: state.studyActive,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  function restoreActiveStudy() {
    try {
      const raw = localStorage.getItem(STUDY_ACTIVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || !saved.active) return;

      studySubjectInput.value = saved.subject || '';
      state.studyTargetSec = saved.targetSec || 25 * 60;
      state.studyActive = true;

      if (saved.running && saved.endTimeMs) {
        const msLeft = Math.max(0, saved.endTimeMs - Date.now());
        if (msLeft <= 0) {
          recordStudySession(saved.subject, state.studyTargetSec, true);
          state.studyActive = false;
          state.studyRunning = false;
          state.studyRemainingSec = state.studyTargetSec;
          state.studyElapsedSec = 0;
          localStorage.removeItem(STUDY_ACTIVE_KEY);
          return;
        }
        state.studyEndTimeMs = saved.endTimeMs;
        state.studyRemainingSec = Math.ceil(msLeft / 1000);
        state.studyElapsedSec = Math.max(0, state.studyTargetSec - state.studyRemainingSec);
        state.studyRunning = true;
      } else {
        state.studyRemainingSec = saved.remainingSec ?? state.studyTargetSec;
        state.studyElapsedSec = saved.elapsedSec ?? 0;
        state.studyRunning = false;
      }
    } catch {
      // Ignore parse errors
    }
  }

  function syncStudyPresetButtons() {
    document.querySelectorAll('[data-study-preset]').forEach((btn) => {
      btn.classList.toggle(
        'is-active',
        state.studyActive && Number(btn.dataset.studyPreset) === state.studyTargetSec
      );
    });
  }

  function updateStudyControlsUI() {
    studyToggleBtn.hidden = !state.studyActive && !state.studyRinging;
    studyStopSaveBtn.hidden = !state.studyActive && !state.studyRinging;
    if (state.studyRinging) {
      studyToggleBtn.textContent = 'Stop Alarm';
      studyToggleBtn.classList.add('is-alarm');
    } else {
      studyToggleBtn.classList.remove('is-alarm');
      studyToggleBtn.textContent = state.studyRunning ? 'Pause' : 'Resume';
    }
    syncStudyPresetButtons();
  }

  function startStudySession(durationSec) {
    stopAlarmState();
    if (state.studyActive && state.studyElapsedSec >= 5) {
      recordStudySession(studySubjectInput.value, state.studyElapsedSec, false);
    }

    sound.ensureContext();
    sound.primeAlarm();

    state.studyTargetSec = durationSec;
    state.studyRemainingSec = durationSec;
    state.studyElapsedSec = 0;
    state.studyEndTimeMs = Date.now() + durationSec * 1000;
    state.studyRunning = true;
    state.studyFinished = false;
    state.studyActive = true;

    persistActiveStudy();
    updateStudyControlsUI();
    updateStudy(true);
  }

  function toggleStudy() {
    if (state.studyRinging) {
      stopAlarmState();
      state.studyActive = false;
      state.studyRemainingSec = state.studyTargetSec;
      state.studyElapsedSec = 0;
      persistActiveStudy();
      updateStudyControlsUI();
      updateStudy(false);
      return;
    }

    if (!state.studyActive) return;

    if (state.studyRunning) {
      const msLeft = Math.max(0, state.studyEndTimeMs - Date.now());
      state.studyRemainingSec = Math.ceil(msLeft / 1000);
      state.studyElapsedSec = Math.max(0, state.studyTargetSec - state.studyRemainingSec);
      state.studyRunning = false;
    } else {
      sound.ensureContext();
      sound.primeAlarm();
      state.studyEndTimeMs = Date.now() + state.studyRemainingSec * 1000;
      state.studyRunning = true;
    }

    persistActiveStudy();
    updateStudyControlsUI();
    updateStudy(false);
  }

  function stopAndSaveStudy() {
    stopAlarmState();
    if (state.studyActive && state.studyElapsedSec >= 5 && !state.studyFinished) {
      recordStudySession(studySubjectInput.value, state.studyElapsedSec, false);
    }
    state.studyRunning = false;
    state.studyFinished = false;
    state.studyActive = false;
    state.studyRemainingSec = state.studyTargetSec;
    state.studyElapsedSec = 0;
    persistActiveStudy();
    updateStudyControlsUI();
    updateStudy(true);
  }

  function updateStudy(animate = true) {
    periodBadge.hidden = true;

    if (state.studyRunning) {
      const msLeft = Math.max(0, state.studyEndTimeMs - Date.now());
      state.studyRemainingSec = Math.ceil(msLeft / 1000);
      state.studyElapsedSec = Math.max(0, state.studyTargetSec - state.studyRemainingSec);
      persistActiveStudy();

      if (msLeft <= 0) {
        state.studyRunning = false;
        state.studyFinished = true;
        state.studyRinging = true;
        sound.stopAmbient();
        recordStudySession(studySubjectInput.value, state.studyTargetSec, true);
        localStorage.removeItem(STUDY_ACTIVE_KEY);
        updateStudyControlsUI();
        sound.startAlarm(prefs.ringtone);
      }
    }

    const total = Math.max(0, state.studyRemainingSec);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    renderDigits(hours, minutes, seconds, animate);

    const subject = studySubjectInput.value.trim() || 'Study';
    if (state.studyFinished) {
      statusLine.textContent = `${subject} complete · saved to log`;
    } else if (state.studyRunning) {
      statusLine.textContent = `Studying: ${subject} · ${formatDurationShort(state.studyElapsedSec)} elapsed`;
    } else if (state.studyActive) {
      statusLine.textContent = `Paused: ${subject} · ${formatDurationShort(state.studyElapsedSec)} elapsed`;
    } else {
      statusLine.textContent = 'Pick 25m or 60m to start studying';
    }
  }

  function renderStudyLog() {
    const log = loadStudyLog();
    const totalSec = log.reduce((sum, entry) => sum + (entry.seconds || 0), 0);
    studyLogSummary.textContent = `${formatDurationShort(totalSec)} total`;

    studyLogList.innerHTML = '';
    if (log.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'log-empty';
      empty.textContent = 'No study sessions saved yet.';
      studyLogList.appendChild(empty);
      return;
    }

    log.forEach((entry) => {
      const row = document.createElement('div');
      row.className = 'log-item';

      const main = document.createElement('div');
      main.className = 'log-item-main';

      const title = document.createElement('span');
      title.className = 'log-item-title';
      title.textContent = entry.subject || 'Study';

      const meta = document.createElement('span');
      meta.className = 'log-item-meta';
      const dateStr = new Date(entry.timestamp).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      meta.textContent = `${dateStr} · ${entry.completed ? 'Completed' : 'Saved'}`;

      main.appendChild(title);
      main.appendChild(meta);

      const dur = document.createElement('span');
      dur.className = 'log-item-dur';
      dur.textContent = formatDurationShort(entry.seconds);

      row.appendChild(main);
      row.appendChild(dur);
      studyLogList.appendChild(row);
    });
  }

  // Event Listeners
  modeClockBtn.addEventListener('click', () => setMode('clock'));
  modeCountdownBtn.addEventListener('click', () => setMode('countdown'));
  modeStudyBtn.addEventListener('click', () => setMode('study'));

  document.querySelectorAll('[data-study-preset]').forEach((btn) => {
    btn.addEventListener('click', () => startStudySession(Number(btn.dataset.studyPreset)));
  });

  studyToggleBtn.addEventListener('click', toggleStudy);
  studyStopSaveBtn.addEventListener('click', stopAndSaveStudy);
  studySubjectInput.addEventListener('input', () => {
    if (state.studyActive) persistActiveStudy();
  });

  studyLogBtn.addEventListener('click', () => {
    renderStudyLog();
    studyLogBackdrop.hidden = false;
  });

  const SOUND_LABELS = { off: 'Off', rain: 'Rain', fire: 'Fire', brown: 'Brown', wind: 'Night' };

  function updateStudySoundUI() {
    studySoundBtn.textContent = `Sound: ${SOUND_LABELS[state.studySound] || 'Off'}`;
    document.querySelectorAll('[data-study-sound]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.studySound === state.studySound);
    });
  }

  studySoundBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = studySoundPanel.hidden;
    studySoundPanel.hidden = !open;
    studySoundBtn.setAttribute('aria-expanded', String(open));
  });

  studySoundPanel.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  document.querySelectorAll('[data-study-sound]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studySound = btn.dataset.studySound;
      updateStudySoundUI();
      sound.setAmbient(state.studySound, state.studySoundVol / 100);
    });
  });

  studySoundVol.addEventListener('input', () => {
    state.studySoundVol = Number(studySoundVol.value);
    if (state.studySound !== 'off') {
      sound.setAmbient(state.studySound, state.studySoundVol / 100);
    }
  });

  studyLogCloseBtn.addEventListener('click', () => {
    studyLogBackdrop.hidden = true;
  });

  studyLogBackdrop.addEventListener('click', (e) => {
    if (e.target === studyLogBackdrop) studyLogBackdrop.hidden = true;
  });

  studyClearLogBtn.addEventListener('click', () => {
    saveStudyLog([]);
    updateStudyLogBadge();
    renderStudyLog();
    const token = window.TavernConvex?.getToken();
    if (token) {
      window.TavernConvex.mutation('study:clearLogs', { token }).catch(() => {});
    }
  });

  cdToggleBtn.addEventListener('click', toggleCountdown);
  cdResetBtn.addEventListener('click', resetCountdown);

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => setCountdownDuration(Number(btn.dataset.preset)));
  });

  customTimeBtn.addEventListener('click', () => {
    const h = Math.floor(state.cdDurationSec / 3600);
    const m = Math.floor((state.cdDurationSec % 3600) / 60);
    const s = state.cdDurationSec % 60;
    inputHours.value = h;
    inputMinutes.value = m;
    inputSeconds.value = s;
    customBackdrop.hidden = false;
    inputMinutes.focus();
  });

  customCancelBtn.addEventListener('click', () => {
    customBackdrop.hidden = true;
  });

  customBackdrop.addEventListener('click', (e) => {
    if (e.target === customBackdrop) customBackdrop.hidden = true;
  });

  customForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const h = Math.max(0, Math.min(99, parseInt(inputHours.value, 10) || 0));
    const m = Math.max(0, Math.min(59, parseInt(inputMinutes.value, 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(inputSeconds.value, 10) || 0));
    const total = h * 3600 + m * 60 + s;
    if (total > 0) {
      setCountdownDuration(total);
    }
    customBackdrop.hidden = true;
  });

  // Options popover
  optionsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = optionsPanel.hidden;
    optionsPanel.hidden = !open;
    optionsBtn.setAttribute('aria-expanded', String(open));
  });

  optionsPanel.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  document.addEventListener('click', (e) => {
    if (!optionsPanel.hidden && !optionsPanel.contains(e.target) && !optionsBtn.contains(e.target)) {
      optionsPanel.hidden = true;
      optionsBtn.setAttribute('aria-expanded', 'false');
    }
    if (!studySoundPanel.hidden && !studySoundPanel.contains(e.target) && !studySoundBtn.contains(e.target)) {
      studySoundPanel.hidden = true;
      studySoundBtn.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      optionsPanel.hidden = true;
      optionsBtn.setAttribute('aria-expanded', 'false');
      studySoundPanel.hidden = true;
      studySoundBtn.setAttribute('aria-expanded', 'false');
      customBackdrop.hidden = true;
      studyLogBackdrop.hidden = true;
    }
  });

  document.querySelectorAll('[data-format]').forEach((btn) => {
    btn.addEventListener('click', () => {
      prefs.format24 = btn.dataset.format === '24';
      savePrefs(prefs);
      applyPrefs();
    });
  });

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      prefs.theme = btn.dataset.themeChoice;
      savePrefs(prefs);
      applyPrefs();
    });
  });

  document.querySelectorAll('[data-ringtone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      prefs.ringtone = btn.dataset.ringtone;
      savePrefs(prefs);
      applyPrefs();
      if (state.cdRinging || state.studyRinging) {
        sound.startAlarm(prefs.ringtone);
      }
    });
  });

  toggleSeconds.addEventListener('change', () => {
    prefs.showSeconds = toggleSeconds.checked;
    savePrefs(prefs);
    applyPrefs();
  });

  toggleDate.addEventListener('change', () => {
    prefs.showDate = toggleDate.checked;
    savePrefs(prefs);
    applyPrefs();
  });

  toggleSound.addEventListener('change', () => {
    prefs.sound = toggleSound.checked;
    if (prefs.sound) sound.playFlipClick();
    savePrefs(prefs);
  });

  // Fullscreen
  fullscreenBtn.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked in embedded frames
    }
  });

  // Auto-hide dock in fullscreen after 3.5s of inactivity
  let idleTimer = null;
  function resetIdle() {
    document.body.classList.remove('is-idle');
    clearTimeout(idleTimer);
    if (document.fullscreenElement && optionsPanel.hidden && customBackdrop.hidden && studyLogBackdrop.hidden) {
      idleTimer = setTimeout(() => {
        document.body.classList.add('is-idle');
      }, 3500);
    }
  }

  ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach((evt) => {
    document.addEventListener(evt, resetIdle, { passive: true });
  });
  document.addEventListener('fullscreenchange', resetIdle);

  // Sync user profile, study logs, and preferences from Convex when signed in
  async function syncWithConvex() {
    if (!window.TavernConvex) return;
    const token = window.TavernConvex.getToken();
    if (!token) return;

    const user = await window.TavernConvex.fetchMe();
    if (!user) return;

    if (accountDockLink) {
      const label = accountDockLink.querySelector('span');
      if (label) label.textContent = user.name || `@${user.username}`;
    }

    if (user.focusArea && !studySubjectInput.value) {
      studySubjectInput.placeholder = `Studying ${user.focusArea}?`;
    }

    try {
      const [cloudLogs, cloudPrefs] = await Promise.all([
        window.TavernConvex.query('study:listLogs', { token }),
        window.TavernConvex.query('study:getPrefs', { token }),
      ]);

      if (Array.isArray(cloudLogs)) {
        saveStudyLog(cloudLogs);
        updateStudyLogBadge();
        if (!studyLogBackdrop.hidden) renderStudyLog();
      }

      if (cloudPrefs) {
        Object.assign(prefs, cloudPrefs);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
        } catch {
          // Ignore storage errors
        }
        applyPrefs();
      }
    } catch {
      // Keep local fallback if offline
    }
  }

  // Initialize and start aligned 250ms loop
  restoreActiveStudy();
  updateStudyLogBadge();
  applyPrefs();
  tick(false);
  syncWithConvex();
  setInterval(() => tick(true), 250);
})();


