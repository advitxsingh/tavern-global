﻿(() => {
  'use strict';

  // Update top-right Join pill if user is already signed in
  const joinNavBtn = document.getElementById('joinNavBtn');
  if (joinNavBtn && window.TavernConvex) {
    const cached = window.TavernConvex.getCachedUser();
    if (cached) {
      joinNavBtn.textContent = cached.name || `@${cached.username}`;
    }
    window.TavernConvex.fetchMe().then((user) => {
      if (user) {
        joinNavBtn.textContent = user.name || `@${user.username}`;
      } else {
        joinNavBtn.textContent = 'Join';
      }
    });
  }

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

  // Scroll-reveal observer for detailed Clock sections
  const revealEls = document.querySelectorAll('.scroll-reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // Live miniature split-flap clock in the Clock showcase
  class MiniFlipCard {
    constructor(el) {
      this.el = el;
      this.top = el.querySelector('.mini-top span');
      this.bottom = el.querySelector('.mini-bottom span');
      this.value = null;
      this.timer = null;
    }

    set(next, animate = true) {
      const nextStr = String(next);
      if (this.value === nextStr) return;
      const prevStr = this.value;
      this.value = nextStr;

      if (!animate || prevStr === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.top.textContent = nextStr;
        this.bottom.textContent = nextStr;
        return;
      }

      if (this.timer) clearTimeout(this.timer);
      this.el.querySelectorAll('.mini-flap-top, .mini-flap-bottom').forEach((n) => n.remove());

      this.top.textContent = nextStr;
      this.bottom.textContent = prevStr;

      const flapTop = document.createElement('div');
      flapTop.className = 'mini-face mini-flap-top';
      flapTop.innerHTML = `<span>${prevStr}</span>`;

      const flapBottom = document.createElement('div');
      flapBottom.className = 'mini-face mini-flap-bottom';
      flapBottom.innerHTML = `<span>${nextStr}</span>`;

      this.el.appendChild(flapTop);
      this.el.appendChild(flapBottom);

      const finish = () => {
        this.bottom.textContent = nextStr;
        flapTop.remove();
        flapBottom.remove();
        this.timer = null;
      };

      flapBottom.addEventListener('animationend', finish, { once: true });
      this.timer = setTimeout(finish, 420);
    }
  }

  const miniCards = {};
  document.querySelectorAll('.mini-card[data-unit]').forEach((el) => {
    miniCards[el.dataset.unit] = new MiniFlipCard(el);
  });

  const previewDate = document.getElementById('previewDate');

  function updateMiniClock(animate = true) {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');

    miniCards.h1?.set(h[0], animate);
    miniCards.h2?.set(h[1], animate);
    miniCards.m1?.set(m[0], animate);
    miniCards.m2?.set(m[1], animate);
    miniCards.s1?.set(s[0], animate);
    miniCards.s2?.set(s[1], animate);

    if (previewDate) {
      previewDate.textContent = now.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      });
    }
  }

  updateMiniClock(false);
  setInterval(() => updateMiniClock(true), 250);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  // Hero scroll choreography + global scroll progress bar
  const scrollTrack = document.getElementById('scrollTrack');
  const scrollProgress = document.getElementById('scrollProgress');
  const perspectiveGrid = document.getElementById('perspectiveGrid');
  const ambientOrb = document.getElementById('ambientOrb');
  const introWord = document.getElementById('introWord');
  const brandWord = document.getElementById('brandWord');
  const horizonRule = document.getElementById('horizonRule');
  const scrollCue = document.getElementById('scrollCue');

  let targetP = 0;
  let currentP = 0;
  let targetDocP = 0;
  let currentDocP = 0;

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function updateTargets() {
    const trackMax = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
    targetP = clamp01(window.scrollY / trackMax);

    const docMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    targetDocP = clamp01(window.scrollY / docMax);
  }

  function render() {
    currentP += (targetP - currentP) * 0.14;
    currentDocP += (targetDocP - currentDocP) * 0.14;

    const p = currentP;
    scrollProgress.style.transform = `scaleX(${currentDocP})`;

    // 3D perspective tilt + zoom on the Slate grid
    const tiltX = p * 24;
    const gridScale = 1 + p * 0.26;
    perspectiveGrid.style.transform = `rotateX(${tiltX}deg) scale(${gridScale})`;
    perspectiveGrid.style.opacity = String(0.95 - p * 0.4);

    // Ambient orb drift
    ambientOrb.style.transform = `translate3d(0, ${-p * 52}px, 0) scale(${1 + p * 0.42})`;
    ambientOrb.style.opacity = String(0.65 + p * 0.3);

    // "Introducing" softly lifts & blurs out
    const introFade = clamp01(1 - p / 0.55);
    if (p > 0.01) {
      introWord.style.opacity = String(introFade);
      introWord.style.transform = `translateY(${-p * 34}px)`;
      introWord.style.filter = `blur(${(1 - introFade) * 6}px)`;
    } else {
      introWord.style.opacity = '';
      introWord.style.transform = '';
      introWord.style.filter = '';
    }

    // "Tavern Global" scales up & sweeps gradient sheen
    brandWord.style.transform = `translateY(${-p * 18}px) scale(${1 + p * 0.1})`;
    brandWord.style.backgroundPosition = `${p * 120}% center`;

    // Horizon rule expands
    const ruleP = clamp01((p - 0.2) / 0.55);
    horizonRule.style.transform = `scaleX(${ruleP})`;
    horizonRule.style.opacity = String(ruleP * 0.9);

    // Scroll cue fades quickly
    const cueFade = clamp01(1 - p / 0.22);
    scrollCue.style.opacity = String(cueFade);
    scrollCue.style.transform = `translate(-50%, ${p * 24}px)`;

    requestAnimationFrame(render);
  }

  window.addEventListener('scroll', updateTargets, { passive: true });
  window.addEventListener('resize', updateTargets, { passive: true });
  updateTargets();
  requestAnimationFrame(render);
})();


