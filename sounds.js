﻿(() => {
  'use strict';

  const STORAGE_KEY = 'tavern_sounds_mix_v1';

  // Update Join pill if signed in
  const joinNavBtn = document.getElementById('joinNavBtn');
  if (joinNavBtn && window.TavernConvex) {
    const cached = window.TavernConvex.getCachedUser();
    if (cached) joinNavBtn.textContent = cached.name || `@${cached.username}`;
    window.TavernConvex.fetchMe().then((user) => {
      joinNavBtn.textContent = user ? user.name || `@${user.username}` : 'Join';
    });
  }

  // Cursor spotlight
  const glow = document.getElementById('cursorGlow');
  if (glow && window.matchMedia('(pointer: fine)').matches) {
    window.addEventListener(
      'mousemove',
      (e) => {
        glow.style.opacity = '1';
        glow.style.left = `${e.clientX}px`;
        glow.style.top = `${e.clientY}px`;
      },
      { passive: true }
    );
  }

  // Real Recorded Ambient Audio Engine
  const TRACK_SOURCES = {
    rain: 'assets/rain.ogg',
    fire: 'assets/fire.mp3',
    brown: 'assets/brown.mp3',
    wind: 'assets/wind.ogg',
  };

  class AmbientEngine {
    constructor() {
      this.tracks = {};
      Object.entries(TRACK_SOURCES).forEach(([key, src]) => {
        const audio = new Audio(src);
        audio.loop = true;
        audio.preload = 'none';
        audio.volume = 0;
        this.tracks[key] = audio;
      });
      this.playing = false;
      this.masterVol = 0.75;
      this.channelState = {};
    }

    setPlaying(next, masterVol) {
      this.playing = next;
      this.masterVol = masterVol;
      this.applyAll();
    }

    setMasterVolume(vol) {
      this.masterVol = vol;
      this.applyAll();
    }

    setChannel(name, active, vol) {
      this.channelState[name] = { active, vol };
      this.applyChannel(name);
    }

    applyAll() {
      Object.keys(this.tracks).forEach((name) => this.applyChannel(name));
    }

    applyChannel(name) {
      const audio = this.tracks[name];
      const st = this.channelState[name];
      if (!audio || !st) return;

      const targetVol = Math.max(0, Math.min(1, st.vol * this.masterVol));
      audio.volume = targetVol;

      if (this.playing && st.active && targetVol > 0) {
        if (audio.paused) {
          audio.play().catch(() => {});
        }
      } else if (!audio.paused) {
        audio.pause();
      }
    }
  }

  const DEFAULT_STATE = {
    master: 75,
    channels: {
      rain: { active: true, vol: 55 },
      fire: { active: false, vol: 40 },
      brown: { active: false, vol: 45 },
      wind: { active: false, vol: 35 },
    },
  };

  function loadMix() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        master: parsed.master ?? 75,
        channels: {
          rain: { ...DEFAULT_STATE.channels.rain, ...parsed.channels?.rain },
          fire: { ...DEFAULT_STATE.channels.fire, ...parsed.channels?.fire },
          brown: { ...DEFAULT_STATE.channels.brown, ...parsed.channels?.brown },
          wind: { ...DEFAULT_STATE.channels.wind, ...parsed.channels?.wind },
        },
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveMix(mix) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(mix));
    } catch {
      // Ignore storage errors
    }
  }

  const engine = new AmbientEngine();
  const mix = loadMix();
  let isPlaying = false;

  const masterToggleBtn = document.getElementById('masterToggleBtn');
  const masterBtnLabel = document.getElementById('masterBtnLabel');
  const masterVolume = document.getElementById('masterVolume');

  function syncUI() {
    masterVolume.value = mix.master;
    masterToggleBtn.classList.toggle('is-playing', isPlaying);
    masterToggleBtn.setAttribute('aria-pressed', String(isPlaying));
    masterBtnLabel.textContent = isPlaying ? 'Pause Mix' : 'Play Mix';

    document.querySelectorAll('.channel-card[data-channel]').forEach((card) => {
      const key = card.dataset.channel;
      const ch = mix.channels[key];
      card.classList.toggle('is-active', ch.active);

      const btn = card.querySelector('.ch-toggle');
      btn.textContent = ch.active ? 'On' : 'Off';
      btn.setAttribute('aria-pressed', String(ch.active));

      const slider = card.querySelector('input[type="range"]');
      slider.value = ch.vol;
      card.querySelector('.vol-val').textContent = `${ch.vol}%`;

      engine.setChannel(key, ch.active, ch.vol / 100);
    });
  }

  function ensurePlaying() {
    if (!isPlaying) {
      isPlaying = true;
      engine.setPlaying(true, mix.master / 100);
      syncUI();
    }
  }

  masterToggleBtn.addEventListener('click', () => {
    isPlaying = !isPlaying;
    engine.setPlaying(isPlaying, mix.master / 100);
    syncUI();
  });

  masterVolume.addEventListener('input', () => {
    mix.master = Number(masterVolume.value);
    engine.setMasterVolume(mix.master / 100);
    saveMix(mix);
  });

  document.querySelectorAll('.channel-card[data-channel]').forEach((card) => {
    const key = card.dataset.channel;
    const btn = card.querySelector('.ch-toggle');
    const slider = card.querySelector('input[type="range"]');

    btn.addEventListener('click', () => {
      mix.channels[key].active = !mix.channels[key].active;
      saveMix(mix);
      if (mix.channels[key].active) ensurePlaying();
      else syncUI();
    });

    slider.addEventListener('input', () => {
      mix.channels[key].vol = Number(slider.value);
      if (mix.channels[key].vol > 0 && !mix.channels[key].active) {
        mix.channels[key].active = true;
        ensurePlaying();
      } else {
        syncUI();
      }
      saveMix(mix);
    });
  });

  const PRESETS = {
    rainy: { rain: [true, 65], fire: [true, 35], brown: [false, 40], wind: [true, 30] },
    focus: { rain: [true, 35], fire: [false, 30], brown: [true, 70], wind: [false, 25] },
    fireside: { rain: [false, 40], fire: [true, 75], brown: [false, 30], wind: [true, 25] },
    mute: { rain: [false, 55], fire: [false, 40], brown: [false, 45], wind: [false, 35] },
  };

  document.querySelectorAll('[data-mix]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PRESETS[btn.dataset.mix];
      if (!preset) return;
      Object.entries(preset).forEach(([k, [active, vol]]) => {
        mix.channels[k] = { active, vol };
      });
      saveMix(mix);
      if (btn.dataset.mix === 'mute') {
        isPlaying = false;
        engine.setPlaying(false, 0);
        syncUI();
      } else {
        isPlaying = true;
        engine.setPlaying(true, mix.master / 100);
        syncUI();
      }
    });
  });

  syncUI();
})();


