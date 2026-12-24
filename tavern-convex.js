﻿(() => {
  'use strict';

  const CONVEX_URL = 'https://polite-goose-568.convex.cloud';
  const TOKEN_KEY = 'tavern_session_token_v1';
  const USER_CACHE_KEY = 'tavern_user_cache_v1';

  async function callConvex(kind, path, args = {}) {
    const res = await fetch(`${CONVEX_URL}/api/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, args, format: 'json' }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.status === 'error') {
      const msg = data?.errorMessage || data?.message || 'Request failed';
      throw new Error(msg.replace(/^Uncaught Error:\s*/i, '').split('\n')[0]);
    }
    return data.value;
  }

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  }

  function setSession(token, user) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);

      if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
      else localStorage.removeItem(USER_CACHE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function getCachedUser() {
    try {
      const raw = localStorage.getItem(USER_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  window.TavernConvex = {
    query: (path, args) => callConvex('query', path, args),
    mutation: (path, args) => callConvex('mutation', path, args),
    getToken,
    setSession,
    getCachedUser,
    async fetchMe() {
      const token = getToken();
      if (!token) return null;
      try {
        const user = await callConvex('query', 'auth:me', { token });
        if (user) {
          setSession(token, user);
          return user;
        }
        setSession('', null);
        return null;
      } catch {
        return getCachedUser();
      }
    },
  };

  // Hidden "FIRE" keyboard Easter egg -> plays Mangal Rang
  let secretBuffer = '';
  let secretAudio = null;
  let secretToast = null;
  let toastTimer = null;

  function showSecretToast(text, playing) {
    if (!secretToast) {
      secretToast = document.createElement('div');
      secretToast.style.cssText =
        'position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:9999;' +
        'display:inline-flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;' +
        'background:rgba(20,25,32,0.92);border:1px solid rgba(122,167,255,0.35);' +
        'backdrop-filter:blur(12px);color:#f4f7fb;font-family:Geist,sans-serif;font-size:12.5px;' +
        'font-weight:500;box-shadow:0 12px 32px rgba(0,0,0,0.45);transition:opacity 220ms ease;';

      const label = document.createElement('span');
      label.id = 'mangalToastLabel';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'mangalToastBtn';
      btn.style.cssText =
        'appearance:none;border:none;border-radius:999px;padding:3px 9px;cursor:pointer;' +
        'background:rgba(255,255,255,0.12);color:#f4f7fb;font-family:inherit;font-size:11.5px;font-weight:600;';
      btn.addEventListener('click', () => {
        if (!secretAudio) return;
        if (secretAudio.paused) {
          secretAudio.play().then(() => showSecretToast('Mangal Rang · Playing', true)).catch(() => {});
        } else {
          secretAudio.pause();
          showSecretToast('Mangal Rang · Paused', false);
        }
      });

      secretToast.appendChild(label);
      secretToast.appendChild(btn);
      document.body.appendChild(secretToast);
    }

    const label = secretToast.querySelector('#mangalToastLabel');
    const btn = secretToast.querySelector('#mangalToastBtn');
    label.textContent = text;
    btn.textContent = playing ? 'Pause' : 'Play';
    secretToast.style.opacity = '1';
    secretToast.style.pointerEvents = 'auto';

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (secretToast) {
        secretToast.style.opacity = '0';
        secretToast.style.pointerEvents = 'none';
      }
    }, 3600);
  }

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.length !== 1) return;

    secretBuffer = (secretBuffer + e.key.toUpperCase()).slice(-4);
    if (secretBuffer === 'FIRE') {
      secretBuffer = '';
      if (!secretAudio) {
        secretAudio = new Audio('/assets/mangal-rang.mp3');
        secretAudio.loop = true;
        secretAudio.volume = 0.65;
      }
      if (secretAudio.paused) {
        secretAudio
          .play()
          .then(() => showSecretToast('Mangal Rang · Playing', true))
          .catch(() => showSecretToast('Tap Play for Mangal Rang', false));
      } else {
        secretAudio.pause();
        showSecretToast('Mangal Rang · Paused', false);
      }
    }
  });
})();


