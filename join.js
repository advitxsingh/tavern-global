﻿(() => {
  'use strict';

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

  const authCard = document.getElementById('authCard');
  const onboardCard = document.getElementById('onboardCard');
  const profileCard = document.getElementById('profileCard');

  const tabSignUp = document.getElementById('tabSignUp');
  const tabSignIn = document.getElementById('tabSignIn');
  const authTitle = document.getElementById('authTitle');
  const authSubtitle = document.getElementById('authSubtitle');
  const authForm = document.getElementById('authForm');
  const usernameInput = document.getElementById('usernameInput');
  const passwordInput = document.getElementById('passwordInput');
  const authError = document.getElementById('authError');
  const authSubmitBtn = document.getElementById('authSubmitBtn');

  const onboardForm = document.getElementById('onboardForm');
  const nameInput = document.getElementById('nameInput');
  const focusInput = document.getElementById('focusInput');
  const goalInput = document.getElementById('goalInput');
  const onboardError = document.getElementById('onboardError');
  const onboardSubmitBtn = document.getElementById('onboardSubmitBtn');

  const profileHandle = document.getElementById('profileHandle');
  const profileName = document.getElementById('profileName');
  const profileDetails = document.getElementById('profileDetails');
  const editProfileBtn = document.getElementById('editProfileBtn');
  const signOutBtn = document.getElementById('signOutBtn');

  let authMode = 'signup'; // 'signup' | 'signin'

  function showOnly(card) {
    authCard.hidden = card !== authCard;
    onboardCard.hidden = card !== onboardCard;
    profileCard.hidden = card !== profileCard;
  }

  function setAuthMode(next) {
    authMode = next;
    const isSignUp = next === 'signup';
    tabSignUp.classList.toggle('is-active', isSignUp);
    tabSignIn.classList.toggle('is-active', !isSignUp);
    tabSignUp.setAttribute('aria-selected', String(isSignUp));
    tabSignIn.setAttribute('aria-selected', String(!isSignUp));

    authTitle.textContent = isSignUp ? 'Join the Tavern' : 'Welcome back';
    authSubtitle.textContent = isSignUp
      ? 'Create an account with just a username and password.'
      : 'Sign in with your username and password.';
    authSubmitBtn.textContent = isSignUp ? 'Create Account' : 'Sign In';
    passwordInput.autocomplete = isSignUp ? 'new-password' : 'current-password';
    authError.hidden = true;
  }

  function renderProfile(user) {
    profileHandle.textContent = `@${user.username}`;
    profileName.textContent = user.name ? `Hey, ${user.name}` : `@${user.username}`;

    profileDetails.innerHTML = '';
    const rows = [
      ['Name', user.name || 'Not set'],
      ['Studying / Focus', user.focusArea || 'Not set'],
      ['Goal', user.goal || 'Not set'],
    ];

    rows.forEach(([label, val]) => {
      const row = document.createElement('div');
      row.className = 'profile-row';
      const k = document.createElement('span');
      k.textContent = label;
      const v = document.createElement('span');
      v.textContent = val;
      row.appendChild(k);
      row.appendChild(v);
      profileDetails.appendChild(row);
    });

    showOnly(profileCard);
  }

  function showOnboarding(user) {
    nameInput.value = user?.name || '';
    focusInput.value = user?.focusArea || '';
    goalInput.value = user?.goal || '';
    onboardError.hidden = true;
    showOnly(onboardCard);
    nameInput.focus();
  }

  tabSignUp.addEventListener('click', () => setAuthMode('signup'));
  tabSignIn.addEventListener('click', () => setAuthMode('signin'));

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authError.hidden = true;
    authSubmitBtn.disabled = true;

    try {
      const fn = authMode === 'signup' ? 'auth:signUp' : 'auth:signIn';
      const res = await window.TavernConvex.mutation(fn, {
        username: usernameInput.value,
        password: passwordInput.value,
      });

      window.TavernConvex.setSession(res.token, res.user);

      if (!res.user.onboarded) {
        showOnboarding(res.user);
      } else {
        renderProfile(res.user);
      }
    } catch (err) {
      authError.textContent = err.message || 'Could not authenticate.';
      authError.hidden = false;
    } finally {
      authSubmitBtn.disabled = false;
    }
  });

  onboardForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    onboardError.hidden = true;
    onboardSubmitBtn.disabled = true;

    try {
      const token = window.TavernConvex.getToken();
      const user = await window.TavernConvex.mutation('auth:completeProfile', {
        token,
        name: nameInput.value,
        focusArea: focusInput.value,
        goal: goalInput.value,
      });
      window.TavernConvex.setSession(token, user);
      renderProfile(user);
    } catch (err) {
      onboardError.textContent = err.message || 'Could not save profile.';
      onboardError.hidden = false;
    } finally {
      onboardSubmitBtn.disabled = false;
    }
  });

  editProfileBtn.addEventListener('click', () => {
    const user = window.TavernConvex.getCachedUser();
    showOnboarding(user);
  });

  signOutBtn.addEventListener('click', async () => {
    const token = window.TavernConvex.getToken();
    window.TavernConvex.setSession('', null);
    if (token) {
      window.TavernConvex.mutation('auth:signOut', { token }).catch(() => {});
    }
    usernameInput.value = '';
    passwordInput.value = '';
    setAuthMode('signin');
    showOnly(authCard);
  });

  // Check existing session on load
  (async () => {
    const user = await window.TavernConvex.fetchMe();
    if (user) {
      if (!user.onboarded) showOnboarding(user);
      else renderProfile(user);
    } else {
      showOnly(authCard);
    }
  })();
})();


