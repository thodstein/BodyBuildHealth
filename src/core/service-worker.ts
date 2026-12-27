import { hasDesktopApi } from './desktop-bridge';

export async function registerSW() {
  if (import.meta.env?.DEV) return; // отключено в dev
  if (hasDesktopApi()) return; // Windows desktop: SW не нужен, ассеты уже локальные
  if (!('serviceWorker' in navigator)) {
    return;
  }
  try {
    // Telegram Mini Apps are often hosted below the domain root. Registering
    // `/sw.js` there attaches a stale root worker and prevents new OCR chunks
    // from reaching the WebView. Resolve the worker from the current app URL
    // and bypass the browser HTTP cache during update checks.
    // Change the script URL when the OCR runtime changes. This also breaks out
    // of an old root-scope registration left by previous Mini App versions.
    const swUrl = new URL('sw.js?runtime=ocr-3', document.baseURI);
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const existing of registrations) {
      if (existing.scope !== new URL('./', document.baseURI).href || existing.active?.scriptURL !== swUrl.href) {
        await existing.unregister();
      }
    }
    const reg = await navigator.serviceWorker.register(swUrl.href, {
      updateViaCache: 'none',
    });

    reg.update();

    reg.addEventListener('updatefound', () => {
      const newSW = reg.installing;
      if (!newSW) return;
      newSW.addEventListener('statechange', () => {
        if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
          const existing = document.getElementById('sw-update-toast');
          if (existing) return;
          const toast = document.createElement('div');
          toast.id = 'sw-update-toast';
          toast.style.cssText =
            'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:9999;' +
            'padding:10px 20px;border-radius:12px;background:rgba(0,0,0,0.9);backdropFilter:blur(20px);' +
            'color:#fff;font-size:12px;font-weight:600;cursor:pointer;border:1px solid rgba(0,230,138,0.3);' +
            'display:flex;align-items:center;gap:8px;animation:fadeSlideIn 0.3s ease;';
          toast.textContent = '🔄 Доступно обновление! Нажмите для перезагрузки';
          toast.onclick = () => {
            newSW.postMessage({ type: 'SKIP_WAITING' });
          };
          document.body.appendChild(toast);
        }
      });
    });

    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      const toast = document.getElementById('sw-update-toast');
      if (toast) toast.remove();
      window.location.reload();
    });
  } catch (e) {
    console.warn('SW registration failed:', e);
  }
}

export function isOnline(): boolean {
  return navigator.onLine;
}

export function monitorConnection(callback: (online: boolean) => void) {
  window.addEventListener('online', () => callback(true));
  window.addEventListener('offline', () => callback(false));
}
