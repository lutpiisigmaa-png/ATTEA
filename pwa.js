// ============================================================================
// MARKAZ AT-TA'ALLUM — PWA Install Controller, Service Worker & Offline Banner
// ============================================================================
let deferredPrompt = null;
let pwaInitialized = false;
let installModalEl = null;
let offlineBarEl = null;

export function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.navigator?.standalone === true
  );
}

function isIosSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

function isAndroidDevice() {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

function showPwaToast(text) {
  const existing = document.getElementById('pwaMiniToast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.id = 'pwaMiniToast';
  el.className = 'pwa-mini-toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.textContent = text;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-show'));
  setTimeout(() => {
    el.classList.remove('is-show');
    setTimeout(() => el.remove(), 240);
  }, 3400);
}

function syncInstallButtons() {
  const installed = isStandaloneMode();
  document.querySelectorAll('[data-pwa-install]').forEach(btn => {
    if (installed) {
      btn.hidden = true;
      btn.setAttribute('aria-hidden', 'true');
    } else {
      btn.hidden = false;
      btn.removeAttribute('aria-hidden');
      const labelEl = btn.querySelector('[data-pwa-label]');
      if (labelEl) {
        labelEl.textContent = deferredPrompt ? 'Install Aplikasi' : 'Install di HP';
      }
    }
  });
}

function closeInstallGuide() {
  if (!installModalEl) return;
  installModalEl.hidden = true;
  document.body.style.overflow = '';
}

function openInstallGuide() {
  if (!installModalEl) {
    const ios = isIosSafari();
    const android = isAndroidDevice();
    const stepsHtml = ios
      ? `<ol class="pwa-guide-steps">
          <li>Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah Safari.</li>
          <li>Geser ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
          <li>Ketuk <strong>Tambah</strong> — ikon <strong>At-Ta'allum</strong> langsung muncul seperti aplikasi!</li>
        </ol>`
      : android
        ? `<ol class="pwa-guide-steps">
            <li>Buka website ini langsung di browser <strong>Google Chrome</strong> (bukan browser dalam aplikasi).</li>
            <li>Ketuk menu <strong>titik tiga (⋮)</strong> di pojok kanan atas Chrome.</li>
            <li>Pilih <strong>Install aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>, lalu ketuk <strong>Install</strong>.</li>
          </ol>`
        : `<ol class="pwa-guide-steps">
            <li>Di <strong>HP Android (Chrome)</strong>: ketuk menu <strong>⋮</strong> di kanan atas → pilih <strong>Install aplikasi</strong>.</li>
            <li>Di <strong>iPhone / iPad (Safari)</strong>: ketuk ikon <strong>Bagikan (Share)</strong> → pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
            <li>Di <strong>Laptop / PC (Chrome / Edge)</strong>: klik ikon <strong>Install</strong> di sisi kanan address bar.</li>
          </ol>`;

    const backdrop = document.createElement('div');
    backdrop.className = 'pwa-modal-backdrop';
    backdrop.id = 'pwaInstallModal';
    backdrop.hidden = true;
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'pwaGuideTitle');
    backdrop.innerHTML = `
      <div class="pwa-modal-card">
        <div class="pwa-modal-head">
          <div class="pwa-modal-brand">
            <img src="./assets/icons/icon-192.png" alt="Ikon Markaz At-Ta'allum" width="44" height="44">
            <div>
              <h3 id="pwaGuideTitle">Install Markaz At-Ta'allum</h3>
              <p>Akses lebih cepat &amp; ringan langsung dari layar utama HP</p>
            </div>
          </div>
          <button type="button" class="pwa-modal-close" data-pwa-close aria-label="Tutup panduan install">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
        ${stepsHtml}
        <div class="pwa-modal-foot">
          <button type="button" class="pwa-modal-done" data-pwa-close>Mengerti</button>
        </div>
      </div>
    `;
    backdrop.addEventListener('click', ev => {
      if (ev.target === backdrop || ev.target.closest('[data-pwa-close]')) {
        closeInstallGuide();
      }
    });
    document.body.appendChild(backdrop);
    installModalEl = backdrop;
  }

  installModalEl.hidden = false;
  document.body.style.overflow = 'hidden';
}

export async function triggerInstallPrompt() {
  if (isStandaloneMode()) {
    showPwaToast('Aplikasi Markaz At-Ta’allum sudah terpasang di perangkat ini.');
    return;
  }
  if (deferredPrompt) {
    try {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      syncInstallButtons();
      if (outcome === 'accepted') {
        showPwaToast('Berhasil! Markaz At-Ta’allum sedang dipasang ke layar utama.');
      }
    } catch {
      openInstallGuide();
    }
    return;
  }
  openInstallGuide();
}

function updateOfflineBanner() {
  if (typeof navigator === 'undefined') return;
  const offline = navigator.onLine === false;
  if (offline) {
    if (!offlineBarEl) {
      offlineBarEl = document.createElement('div');
      offlineBarEl.className = 'pwa-offline-bar';
      offlineBarEl.setAttribute('role', 'status');
      offlineBarEl.setAttribute('aria-live', 'polite');
      offlineBarEl.textContent = 'Mode Offline — Menampilkan data tersimpan di perangkat';
      document.body.appendChild(offlineBarEl);
    }
    offlineBarEl.hidden = false;
  } else if (offlineBarEl) {
    offlineBarEl.hidden = true;
  }
}

export function initPWA() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (pwaInitialized) {
    syncInstallButtons();
    return;
  }
  pwaInitialized = true;

  // 1. Register Service Worker cleanly
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).then(reg => {
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }).catch(() => {});
    });
  }

  // 2. Capture native browser install prompt (Android Chrome / Desktop Chromium)
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    syncInstallButtons();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    closeInstallGuide();
    syncInstallButtons();
    showPwaToast('Markaz At-Ta’allum berhasil terpasang sebagai aplikasi!');
  });

  // 3. Global click delegation so dynamically rendered dashboard buttons always work
  document.addEventListener('click', event => {
    const trigger = event.target?.closest?.('[data-pwa-install]');
    if (!trigger) return;
    event.preventDefault();
    triggerInstallPrompt();
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && installModalEl && !installModalEl.hidden) {
      closeInstallGuide();
    }
  });

  // 4. Offline connectivity awareness
  window.addEventListener('online', () => {
    updateOfflineBanner();
    showPwaToast('Kembali online — data tersinkron kembali.');
  });
  window.addEventListener('offline', updateOfflineBanner);
  updateOfflineBanner();

  // 5. Observe dynamic renders (e.g. dashboard shell refresh) to sync button visibility
  syncInstallButtons();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncInstallButtons, { once: true });
  }
}

// Auto-initialize when loaded as module script on any page
initPWA();
