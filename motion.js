/*
 * Markaz At-Ta'allum — Smooth Scroll & Progressive Motion Layer
 * Progressive enhancement only: GPU-composited reveals (transform/opacity)
 * and smooth eased anchor scrolling with natural cubic-bezier/quintic deceleration.
 */
const REVEAL_SELECTOR = [
  '.dash-top', '.stat-card', '.panel', '.video-card', '.program-card',
  '.package-card', '.schedule-card', '.kta-panel', '.streak-card',
  '.notice-banner', '.subscription-card', '.evaluation-card',
  '.announcement-row', '.feature-card', '.announcement-card',
  '.testi-card', '.roadmap-card', '.learning-card', '.cta-strip',
  '.auth-box', '.auth-side', '.chart-bars', '.leaderboard', '.dribbble-card'
].join(',');

let initialized = false;
let revealObserver = null;
let mutationObserver = null;
let reducedMotion = false;
let activeScrollRaf = 0;

function isElement(node) {
  return node && node.nodeType === 1 && typeof node.matches === 'function';
}

function easeOutQuart(t) {
  return 1 - Math.pow(1 - t, 4);
}

/**
 * Smoothly scrolls window to a target element or CSS selector with a sticky-header offset.
 * Cancels immediately if the user manually scrolls via wheel/touch/keyboard.
 */
export function smoothScrollTo(targetOrSelector, offset = 86) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const el = typeof targetOrSelector === 'string'
    ? document.querySelector(targetOrSelector)
    : targetOrSelector;
  if (!isElement(el)) return false;

  const prefersReduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const rect = el.getBoundingClientRect();
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const destination = Math.max(0, Math.min(maxScroll, window.scrollY + rect.top - offset));

  if (activeScrollRaf) {
    cancelAnimationFrame(activeScrollRaf);
    activeScrollRaf = 0;
  }

  if (prefersReduced || Math.abs(destination - window.scrollY) < 4) {
    window.scrollTo(0, destination);
    return true;
  }

  const startY = window.scrollY;
  const delta = destination - startY;
  const duration = Math.max(360, Math.min(720, 320 + Math.abs(delta) * 0.28));
  const startTime = performance.now();

  const cancel = () => {
    if (activeScrollRaf) {
      cancelAnimationFrame(activeScrollRaf);
      activeScrollRaf = 0;
    }
    cleanup();
  };

  const onKeyCancel = event => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
      cancel();
    }
  };

  const cleanup = () => {
    window.removeEventListener('wheel', cancel);
    window.removeEventListener('touchstart', cancel);
    window.removeEventListener('keydown', onKeyCancel);
  };

  window.addEventListener('wheel', cancel, { passive: true, once: true });
  window.addEventListener('touchstart', cancel, { passive: true, once: true });
  window.addEventListener('keydown', onKeyCancel, { passive: true });

  const step = now => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const nextY = startY + delta * easeOutQuart(progress);
    window.scrollTo(0, nextY);
    if (progress < 1) {
      activeScrollRaf = requestAnimationFrame(step);
    } else {
      activeScrollRaf = 0;
      cleanup();
    }
  };

  activeScrollRaf = requestAnimationFrame(step);
  return true;
}

function animateCounter(element) {
  if (element.dataset.motionCounted) return;
  const raw = element.textContent.trim();
  if (!/^\d[\d,.]*$/.test(raw)) return;
  const target = Number(raw.replace(/[,.]/g, ''));
  if (!Number.isFinite(target) || target <= 0 || target > 1000000) return;

  element.dataset.motionCounted = 'true';
  element.dataset.motionFinal = raw;
  const duration = 680;
  const start = performance.now();
  const format = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
  element.textContent = '0';

  const frame = now => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = format.format(Math.round(target * eased));
    if (progress < 1) requestAnimationFrame(frame);
    else element.textContent = format.format(target);
  };
  requestAnimationFrame(frame);
}

function animateProgress(element) {
  if (element.dataset.motionProgress) return;
  element.dataset.motionProgress = 'true';
  const target = Number(element.value);
  if (!Number.isFinite(target) || target <= 0) return;
  const max = Number(element.max) || 100;
  const duration = 760;
  const start = performance.now();
  element.value = 0;
  const frame = now => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.value = Math.min(max, target * eased);
    if (progress < 1) requestAnimationFrame(frame);
    else element.value = target;
  };
  requestAnimationFrame(frame);
}

function animateWidth(element) {
  if (element.dataset.motionWidth) return;
  const finalWidth = element.style.width;
  if (!finalWidth || !/%$/.test(finalWidth)) return;
  element.dataset.motionWidth = 'true';
  element.style.width = '0%';
  requestAnimationFrame(() => { element.style.width = finalWidth; });
}

function activate(element) {
  if (!isElement(element)) return;
  element.classList.add('is-visible');
  if (element.matches('.stat-card strong, .streak-count')) animateCounter(element);
  element.querySelectorAll?.('.stat-card strong, .streak-count').forEach(animateCounter);
  element.querySelectorAll?.('progress').forEach(animateProgress);
  element.querySelectorAll?.('.progress span, .chart-fill').forEach(animateWidth);
}

function isInInitialViewport(element) {
  const rect = element.getBoundingClientRect();
  return rect.top < (window.innerHeight || 800) * 0.95 && rect.bottom > 0;
}

function decorate(container) {
  if (!isElement(container)) return;
  const candidates = [];
  if (container.matches(REVEAL_SELECTOR)) candidates.push(container);
  candidates.push(...container.querySelectorAll(REVEAL_SELECTOR));
  if (!candidates.length) return;

  const isCoarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 768);
  candidates.forEach(element => {
    if (element.dataset.motionReady) return;
    element.dataset.motionReady = 'true';
    if (isCoarse || !revealObserver) {
      element.classList.add('motion-reveal', 'is-visible');
      activate(element);
      return;
    }
    element.classList.add('motion-reveal');
    revealObserver.observe(element);
  });
}

export function initMotionEnhancements(root = document.body) {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;
  reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  if (reducedMotion) return;

  const isCoarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 768);
  document.documentElement.classList.add('motion-ready');
  if ('IntersectionObserver' in window && !isCoarse) {
    revealObserver = new IntersectionObserver(entries => {
      let batchIndex = 0;
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.style.setProperty('--motion-delay', `${Math.min(batchIndex * 34, 140)}ms`);
        batchIndex += 1;
        activate(entry.target);
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.04, rootMargin: '0px 0px -16px 0px' });
  }

  decorate(root);
  if (root !== document.body) decorate(document.body);

  if ('MutationObserver' in window && !isCoarse) {
    let pendingNodes = new Set();
    let rafFlush = 0;
    const flush = () => {
      rafFlush = 0;
      const batch = Array.from(pendingNodes);
      pendingNodes = new Set();
      batch.forEach(node => {
        if (node.isConnected) decorate(node);
      });
    };
    mutationObserver = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(node => {
        if (isElement(node)) pendingNodes.add(node);
      }));
      if (pendingNodes.size && !rafFlush) {
        rafFlush = requestAnimationFrame(flush);
      }
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });
  }
}
