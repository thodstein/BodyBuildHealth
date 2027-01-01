// ШОВ ПРОСТРАНСТВ ДАННЫХ ставится дважды и это осознанно:
//  • импортом ниже — чтобы шов стоял даже для модулей, читающих localStorage
//    на этапе импорта (это редкий случай; сейчас так делает только cloud-kv);
//  • первым оператором тела — потому что порядок вычисления импортов зависит от
//    бандлера, а «шов не встал» означает не «ошибка», а молчаливую утечку
//    данных между тренером и атлетом. Функция идемпотентна.
import { installDataSpaceStorage } from './core/data-space';
installDataSpaceStorage(typeof window !== 'undefined' ? window : null);

// Unregister stale service workers in development
if ('serviceWorker' in navigator && import.meta.env.DEV) {
  navigator.serviceWorker.getRegistrations().then((regs) =>
    regs.forEach((r) => {
      console.log('Unregistering stale SW:', r.scope);
      r.unregister();
    }),
  );
}

// ПЕРВЫЙ импорт приложения: шов пространств данных («кто сейчас тренируется»)
// должен встать до того, как любой модуль прочитает localStorage.
import './core/data-space-install';
import { renderAuthModule, emergencyProfile } from './ui/auth-module';
import { db, dbInitDiagnostics, deleteAllDatabasesSync } from './core/db';
import { clearAllDeviceStorage } from './core/data-space';
import { registry } from './core/data/registry';
import { initPWA } from './core/pwa-manager';
import { onViewportChanged, hapticImpact, onKeyboardClose } from './core/telegram';
import { applyPlatformAttributes } from './core/app-platform';
import { initNativeChrome } from './core/native-bridge';
import { getApkTheme, initApkAppearance, themeMetaColor } from './ui/native/appearance';
import { initEncryption } from './core/db-encryption';
import { registerSW } from './core/service-worker';
import { initErrorHandler, markBooted } from './core/error-handler';
import { optimizeDBSpace } from './core/performance-optimizer';
import { runStorageMigrations } from './core/storage-migration';
import { ensureAdmin } from './core/auth-manager';
import './styles.css';
import './styles-athletic.css';
// styles-native*.css — ТОЛЬКО APK: грузятся динамическим import ниже отдельным
// чанком и в TG/web-бандл не попадают вообще (было ~60КБ мёртвого груза).
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppUpdateBanner } from './ui/native/AppUpdateBanner';
import { DesktopUpdateBanner } from './ui/native/DesktopUpdateBanner';

function initTelegramWebApp() {
  const tg = (window as any).Telegram?.WebApp;
  if (!tg) return false;

  try {
    tg.ready();
    tg.expand();

    // Apply Telegram theme colors as CSS variables
    const root = document.documentElement;
    const params = tg.themeParams || {};

    if (params.bg_color) root.style.setProperty('--tg-bg', params.bg_color);
    if (params.secondary_bg_color) root.style.setProperty('--tg-secondary-bg', params.secondary_bg_color);
    if (params.text_color) root.style.setProperty('--tg-text', params.text_color);
    if (params.hint_color) root.style.setProperty('--tg-hint', params.hint_color);
    if (params.button_color) root.style.setProperty('--tg-button', params.button_color);
    if (params.button_text_color) root.style.setProperty('--tg-button-text', params.button_text_color);
    if (params.destructive_text_color) root.style.setProperty('--tg-destructive', params.destructive_text_color);
    if (params.outline_color) root.style.setProperty('--tg-outline', params.outline_color);

    // Add tg-theme class for CSS variable mapping
    root.classList.add('tg-theme');

    // Set safe area insets from Telegram
    const safeTop = tg.safeAreaInsetTop || 0;
    const safeBottom = tg.safeAreaInsetBottom || 0;
    root.style.setProperty('--tg-safe-top', `${safeTop}px`);
    root.style.setProperty('--tg-safe-bottom', `${safeBottom}px`);

    // Handle Telegram back button
    tg.BackButton.onClick(() => {
      // Can be used for navigation back
    });

    return true;
  } catch (e) {
    return false;
  }
}

function fixMobileViewport() {
  const setVH = () => {
    const vh = window.innerHeight * 0.01;
    document.documentElement.style.setProperty('--vh', `${vh}px`);
    document.documentElement.style.setProperty('--app-height', `${window.innerHeight}px`);
  };
  setVH();
  window.addEventListener('resize', setVH);
  window.addEventListener('orientationchange', () => setTimeout(setVH, 100));
  // AGENTS.md: Telegram viewportChanged — перерасчёт высоты при открытии клавиатуры (раньше window-resize)
  onViewportChanged((height) => {
    document.documentElement.style.setProperty('--vh', `${height * 0.01}px`);
    document.documentElement.style.setProperty('--app-height', `${height}px`);
  });
  // AGENTS.md: после закрытия клавиатуры Android-WebView не возвращает полную высоту —
  // нижняя зона экрана мертва для тапов; пере-расширяем по focusout/resize.
  try {
    onKeyboardClose(() => {});
  } catch (e) {
    console.warn('onKeyboardClose failed:', e);
  }
}

function bootStamp(msg: string) {
  try {
    const w = window as unknown as { __bootLog?: string[]; __bootWatchdogReset?: () => void };
    w.__bootLog = w.__bootLog || [];
    w.__bootLog.push(new Date().toISOString().slice(11, 19) + ' ' + msg);
    // Прогресс bootstrap продлевает watchdog: 20с — бюджет на ЗАСТРЯВШИЙ шаг,
    // а не на весь запуск (db.init до 15с, auth до 15с и т.д.).
    w.__bootWatchdogReset?.();
  } catch {
    /* ignore */
  }
}

function clearBootWatchdog() {
  try {
    (window as unknown as { __bootWatchdogDisarm?: () => void }).__bootWatchdogDisarm?.();
  } catch {
    /* ignore */
  }
  try {
    document.getElementById('he-boot-watchdog')?.remove();
  } catch {
    /* ignore */
  }
}

/**
 * Текст ошибки для экрана. Раньше сюда попадало только `e.message`, а у
 * IndexedDB-ошибок он часто пустой — пользователь видел «какой-то текст».
 * Теперь видно имя типа и, если есть, код.
 */
function describeErr(e: unknown): string {
  if (e instanceof Error) {
    const code = (e as Error & { code?: unknown }).code;
    return (
      (e.name || 'Error') + (e.message ? ': ' + e.message : '') + (code != null ? ' (код ' + String(code) + ')' : '')
    );
  }
  if (e && typeof e === 'object') {
    const anyE = e as { name?: unknown; message?: unknown; code?: unknown };
    const name = typeof anyE.name === 'string' ? anyE.name : 'Error';
    const msg = typeof anyE.message === 'string' ? anyE.message : '';
    return name + (msg ? ': ' + msg : '') + (anyE.code != null ? ' (код ' + String(anyE.code) + ')' : '');
  }
  return String(e ?? 'неизвестная ошибка');
}

/** Гонка промиса с таймаутом: зависший шаг bootstrap превращается в видимую ошибку, а не вечный спиннер. */
async function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Error(label + ': timeout ' + ms + 'ms')), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    try {
      if (timer) clearTimeout(timer);
    } catch {
      /* ignore */
    }
  }
}

/** Версия Chromium из UA — главный признак «старый WebView» (иначе ошибку не видно). */
function chromiumVersion(): string {
  const m = /Chrome\/(\d+)/.exec(navigator.userAgent || '');
  return m ? m[1] : '?';
}

/** Сводка окружения для диагностики на телефоне (копируется пользователем). */
function diagnosticsText(): string {
  const w = window as unknown as { __bootLog?: string[]; __bootErrors?: string[] };
  const log = (w.__bootLog || []).join(' | ') || '-';
  const errs = (w.__bootErrors || []).slice(-6).join(' ;; ') || 'none';
  return (
    'UA: ' +
    (navigator.userAgent || '?') +
    '\n' +
    'Chromium: ' +
    chromiumVersion() +
    '\n' +
    'online: ' +
    (navigator.onLine ? 'yes' : 'no') +
    '\n' +
    'bootLog: ' +
    log +
    '\n' +
    'errors: ' +
    errs
  );
}

function copyText(text: string) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
    } else {
      legacyCopy(text);
    }
  } catch {
    legacyCopy(text);
  }
}

function legacyCopy(text: string) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  } catch {
    /* ignore */
  }
}

/**
 * Неблокирующая плашка поверх приложения: сообщение + копирование диагностики.
 * Раньше любая ошибка на старте давала красный экран без приложения —
 * на устройствах без Google-сервисов это читалось как «не работает».
 */
function showStartupBanner(title: string, detail: string) {
  try {
    const box = document.createElement('div');
    box.setAttribute('role', 'status');
    box.style.cssText =
      'position:fixed;left:8px;right:8px;top:8px;z-index:13000;background:#2a1b12;' +
      'color:#fff;border:1px solid #f59e0b;border-radius:12px;padding:12px;' +
      'font-family:system-ui,sans-serif;font-size:13px;line-height:1.4;';
    const head = document.createElement('div');
    head.style.cssText = 'font-weight:700;font-size:14px;margin-bottom:4px;';
    head.textContent = title;
    const msg = document.createElement('div');
    msg.style.cssText = 'opacity:0.95;';
    msg.textContent = detail;
    const btn = document.createElement('button');
    btn.textContent = '📋 Скопировать диагностику';
    btn.style.cssText =
      'margin-top:8px;min-height:44px;padding:10px 14px;border-radius:10px;' +
      'border:1px solid #f59e0b;background:#3a2a18;color:#fff;font-size:13px;';
    btn.onclick = () => {
      try {
        btn.textContent = '✓ Скопировано';
      } catch {
        /* ignore */
      }
      copyText(title + '\n' + detail + '\n' + diagnosticsText());
    };
    box.appendChild(head);
    box.appendChild(msg);
    box.appendChild(btn);
    document.body.appendChild(box);
  } catch {
    /* баннер не критичен */
  }
}

function showBootstrapError(msg: string) {
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<div style="padding:24px;color:#ff453a;font-family:system-ui,sans-serif;">
      <h2 style="margin:0 0 8px;font-size:18px;">Ошибка загрузки</h2>
      <p style="margin:0 0 12px;color:#fff;font-size:14px;white-space:pre-wrap;word-break:break-word;">${msg}</p>
      <pre id="he-boot-diag" style="display:block;max-width:100%;overflow:auto;text-align:left;font-size:11px;color:#fff;background:#0a0a0f;border:1px solid #2a2a2a;border-radius:8px;padding:12px;white-space:pre-wrap;word-break:break-all;-webkit-user-select:text;user-select:text;">${diagnosticsText()}</pre>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:12px;">
        <button id="he-boot-reload" style="padding:12px 20px;min-height:44px;background:#007aff;color:#fff;border:none;border-radius:8px;font-size:15px;">⟳ Перезагрузить</button>
        <button id="he-boot-wipe" style="padding:12px 20px;min-height:44px;background:#3a3a3c;color:#fff;border:none;border-radius:8px;font-size:15px;">🗑 Сбросить данные</button>
        <button id="he-boot-copy" style="padding:12px 20px;min-height:44px;background:#3a3a3c;color:#fff;border:none;border-radius:8px;font-size:15px;">📋 Диагностика</button>
      </div>
    </div>`;
    const reload = document.getElementById('he-boot-reload');
    if (reload) reload.onclick = () => location.reload();
    const wipe = document.getElementById('he-boot-wipe');
    if (wipe) {
      wipe.onclick = () => {
        try {
          clearAllDeviceStorage();
        } catch {
          /* ignore */
        }
        try {
          deleteAllDatabasesSync();
        } catch {
          /* ignore */
        }
        location.reload();
      };
    }
    const copy = document.getElementById('he-boot-copy');
    if (copy) copy.onclick = () => copyText(msg + '\n' + diagnosticsText());
  }
}

async function bootstrap() {
  const app = document.getElementById('app');
  if (!app) {
    document.body.innerHTML = '<div style="padding:20px;color:#ff453a;">Error: app container not found</div>';
    return;
  }

  // Модуль загрузился и bootstrap пошёл: продлеваем watchdog до нативного прелюда
  // (CSS/initNativeChrome/OTA-проверка), иначе медленный старт APK > 20с до первого
  // bootStamp выглядел бы как «код даже не стартовал».
  bootStamp('bootstrap-enter');
  try {
    fixMobileViewport();
  } catch (e) {
    console.warn('fixMobileViewport failed:', e);
  }

  // Платформа запуска: native (APK/IPA) | desktop (Windows) | telegram (Mini App) | web.
  // Telegram-ветка ниже не меняется: в Mini App всё как раньше.
  let platform: 'telegram' | 'native' | 'desktop' | 'web' = 'web';
  try {
    platform = applyPlatformAttributes();
  } catch (e) {
    console.warn('applyPlatformAttributes failed:', e);
  }
  // Native-CSS — до первого рендера (FOUC нет: createRoot вызывается позже).
  // В TG/web ветка не выполняется — Mini App грузит только styles.css.
  if (platform === 'native') {
    try {
      await withTimeout(
        Promise.all([import('./styles-native.css'), import('./styles-native-pro.css')]),
        5000,
        'native-css',
      );
    } catch (e) {
      console.warn('native CSS load failed:', e);
    }
    bootStamp('native-css-ok');
  }
  // Windows desktop: отдельный CSS-чанк только для `html.app-desktop`
  // (APK/iOS/web его не грузят, их стили и контент не затрагиваются).
  if (platform === 'desktop') {
    try {
      await withTimeout(import('./styles-desktop.css'), 5000, 'desktop-css');
      // Precision Glass Workspace (§11): вторая часть desktop-стилей (токены v2,
      // таб-лента, сплит, стекло оверлеев, hub-лендинги) — только desktop.
      await withTimeout(import('./styles-desktop-workspace.css'), 5000, 'desktop-workspace-css');
    } catch (e) {
      console.warn('desktop CSS load failed:', e);
    }
    bootStamp('desktop-css-ok');
    // Настройки внешности Windows (тема/плотность/стекло/движение) — до первого
    // рендера, чтобы data-* атрибуты на <html> применились без мигания.
    try {
      const prefs = await withTimeout(import('./core/desktop-prefs'), 5000, 'desktop-prefs');
      prefs.initDesktopPrefs();
    } catch (e) {
      console.warn('desktop prefs init failed:', e);
    }
    // Сворачиваемая боковая навигация (кнопка + Ctrl+B из меню «Вид») —
    // отдельный desktop-only чанк, APK/iOS/web его не импортируют.
    try {
      const { initDesktopShell } = await withTimeout(import('./core/desktop-shell'), 5000, 'desktop-shell');
      initDesktopShell();
    } catch (e) {
      console.warn('desktop shell init failed:', e);
    }
  }
  // Тема APK (dark/amoled/light): внутри — гейт на native, в TG/web no-op.
  try {
    initApkAppearance();
  } catch (e) {
    console.warn('initApkAppearance failed:', e);
  }
  if (platform === 'native') {
    // Нативный хром (статус-бар/сплэш) никогда не должен стопить старт:
    // зависший вызов плагина = вечный спиннер только в APK.
    // Холодный старт берёт тему из сохранённого APK-выбора (A-05): цвет
    // плашки/иконок = --bg и светлый/тёмный стиль под неё.
    try {
      const apkTheme = getApkTheme();
      await withTimeout(
        initNativeChrome(themeMetaColor(apkTheme), apkTheme === 'light' ? 'light' : 'dark'),
        8000,
        'native-chrome',
      );
    } catch (e) {
      console.warn('initNativeChrome failed:', e);
    }
    bootStamp('native-chrome-ok');
    // Новая встроенная сборка APK важнее ранее скачанного OTA-бандла:
    // без сброса устаревший бандл перекрывает свежий dist и правки не видны.
    // Свежий OTA (новее APK) не трогаем — иначе «быстрое обновление» откатывалось.
    try {
      const { resetStaleOtaBundle, reloadToLiveBundle } = await withTimeout(
        import('./core/live-update'),
        5000,
        'ota-import',
      );
      const reset = await withTimeout(resetStaleOtaBundle(), 5000, 'ota-reset');
      if (reset) {
        console.warn('[bootstrap] устаревший OTA-бандл сброшен на встроенный — перезагрузка');
        const reloaded = await reloadToLiveBundle();
        if (reloaded) return;
      }
    } catch (e) {
      console.warn('OTA reset check failed:', e);
    }
    bootStamp('ota-check-ok');
  }
  bootStamp('native-ready');

  let isTg = false;
  try {
    isTg = initTelegramWebApp();
  } catch (e) {
    console.warn('initTelegramWebApp failed:', e);
  }

  // PWA-баннер и ServiceWorker — только чистый web: в Telegram свой хром,
  // в Capacitor WebView и Electron-оболочке SW ненадёжен (там свои
  // сплэш/статус-бар/пуши/обновления).
  const nativeShell = platform === 'native' || platform === 'desktop';
  if (!isTg && !nativeShell) {
    try {
      initPWA();
    } catch (e) {
      console.warn('initPWA failed:', e);
    }
  }

  // APK/desktop: чистим SW от старых сборок (авто-регистрация VitePWA вшивалась
  // в dist и вешала зелёный баннер поверх hero; новые сборки её не содержат).
  if (nativeShell) {
    try {
      navigator.serviceWorker
        ?.getRegistrations()
        .then((rs) => {
          rs.forEach((r) => {
            try {
              void r.unregister();
            } catch {
              /* ignore */
            }
          });
        })
        .catch(() => {});
    } catch {
      /* ignore */
    }
  }

  bootStamp('bootstrap-start');
  try {
    runStorageMigrations();
  } catch (e) {
    console.warn('runStorageMigrations failed:', e);
  }
  let dbOk = true;
  try {
    // db.init() сам ретраит (3 попытки, blocked/таймаут не убивают запуск),
    // поэтому внешний бюджет — суммарный, а не на одну попытку. 15с < окна watchdog 20с:
    // при зависшем IndexedDB успевает сработать fallback-баннер и рендер до оверлея.
    await withTimeout(db.init(), 15000, 'db.init');
    bootStamp('db-ok');
  } catch (e) {
    // Раньше здесь был тупик: красный экран и никакого приложения. На
    // устройствах со старым/заблокированным WebView (Huawei без Google,
    // Android 9–10) это и было «приложение не работает». Теперь открываем
    // приложение без локального хранилища и честно говорим об этом.
    dbOk = false;
    bootStamp('db-fail');
    const diag = dbInitDiagnostics();
    console.warn('[bootstrap] db.init failed:', e, diag);
    showStartupBanner(
      '⚠️ Локальное хранилище недоступно',
      'Приложение открыто, но данные не сохраняются: ' +
        (diag.error || 'IndexedDB init failed') +
        '. Попыток: ' +
        diag.attempts +
        '. Обычно лечится перезапуском телефона или обновлением Android System WebView.',
    );
  }

  try {
    const adminEmail = import.meta.env.VITE_ADMIN_EMAIL || '';
    const adminPass = import.meta.env.VITE_ADMIN_PASSWORD || '';
    if (adminEmail && adminPass) {
      await withTimeout(ensureAdmin(adminEmail, adminPass, 'Admin', 'admin'), 10000, 'ensure-admin');
    }
  } catch (e) {
    console.warn('Admin seed failed:', e);
  }
  bootStamp('admin-done');

  try {
    await withTimeout(registry.init(), 10000, 'registry.init');
    const cryptoKey = import.meta.env.VITE_CRYPTO_KEY || '';
    const savedKey = cryptoKey ? btoa(cryptoKey) : localStorage.getItem('he_crypto_key') || '';
    if (savedKey) {
      localStorage.setItem('he_crypto_key', savedKey);
      // PBKDF2 на 100k итераций держит главный поток десятки секунд на слабом
      // телефоне, а ключ нужен только облачному бэкапу/реалтайму (пост-логин) —
      // поэтому вне критического пути: первый рендер его не ждёт.
      bootStamp('crypto-bg-start');
      void initEncryption(atob(savedKey))
        .then(() => bootStamp('crypto-bg-ok'))
        .catch((e) => console.warn('Crypto init failed:', e));
    }
    bootStamp('registry-ok');
  } catch (e) {
    console.warn('Crypto/Registry init failed:', e);
    bootStamp('registry-fail');
  }

  try {
    initErrorHandler('app');
  } catch (e) {
    console.warn('initErrorHandler failed:', e);
  }
  try {
    optimizeDBSpace(db, 50);
  } catch (e) {
    console.warn('optimizeDBSpace failed:', e);
  }

  if (!isTg && !nativeShell) {
    try {
      registerSW();
    } catch (e) {
      console.warn('registerSW failed:', e);
    }
  }

  let rendered = false;
  const renderApp = (profile: any) => {
    // Идемпотентность: поздний onLogin после auth-таймаута (или повторный вызов)
    // не должен создавать второй React-root.
    if (rendered) return;
    rendered = true;
    try {
      const root = createRoot(app);
      // AppUpdateBanner — только native (в TG/web возвращает null);
      // отдельный lazy-чанк не нужен: модуль крошечный, Capacitor-импорты внутри динамические.
      root.render(
        <>
          <App />
          <AppUpdateBanner />
          <DesktopUpdateBanner />
        </>,
      );
      // Первый рендер ушёл — гасим boot-watchdog из index.html.
      try {
        (window as unknown as { __appBooted?: boolean }).__appBooted = true;
      } catch {
        /* ignore */
      }
      bootStamp('render-ok');
      // Приложение отрисовано: снимаем таймер watchdog и убираем оверлей, если он
      // успел появиться на медленном шаге (db.init/сеть), — оверлей не залипает.
      clearBootWatchdog();
      // OTA live-update: WebView стартовал — гасим readyTimeout,
      // иначе плагин откатит только что поставленный бандл.
      try {
        void import('./core/live-update').then((m) => m.markAppReady());
      } catch (e) {
        console.warn('markAppReady failed:', e);
      }
      // Первый рендер ушёл: дальше краши не роняют экран (только лог),
      // иначе фоновый шум даёт вечный цикл «ошибка → перезагрузка».
      try {
        markBooted();
      } catch {
        /* ignore */
      }
    } catch (e) {
      console.error('[bootstrap] React render failed:', e);
      showBootstrapError('Ошибка рендеринга приложения: ' + describeErr(e));
    }
  };

  const onLogin = (profile: any) => {
    try {
      renderApp(profile);
    } catch (e) {
      console.error('[bootstrap] onLogin failed:', e);
      showBootstrapError('Ошибка рендеринга приложения: ' + describeErr(e));
    }
  };

  try {
    bootStamp('auth-start');
    // Меньше watchdog-бюджета (20с), чтобы при зависании входа показать
    // аварийный баннер и открыть приложение до оверлея watchdog.
    await withTimeout(renderAuthModule(app, onLogin), 15000, 'auth');
    bootStamp('auth-done');
  } catch (e) {
    // Вход не должен закрывать приложение: раньше здесь был красный экран
    // «Ошибка авторизации» — на Huawei это и выглядело как «вход не работает».
    console.error('[bootstrap] renderAuthModule failed:', e);
    bootStamp('auth-fail');
    showStartupBanner(
      '⚠️ Ошибка входа',
      'Вход не завершился: ' + describeErr(e) + '. Приложение открыто без входа — данные в этом запуске не подгружены.',
    );
    renderApp(emergencyProfile());
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}

window.addEventListener('beforeunload', () => {
  try {
    localStorage.setItem('he_last_active', new Date().toISOString());
  } catch {}
});

// Re-init Telegram WebApp viewport on resume (fix: buttons unresponsive after minimize/restore)
function resumeTelegramViewport() {
  const tg = (window as any).Telegram?.WebApp;
  try {
    if (tg) {
      tg.ready?.();
      tg.expand?.();
    }
  } catch (e) {
    /* no-op */
  }
  // Recalc viewport CSS vars so layout/tap-zones realign after resume
  try {
    const h = tg && tg.viewportHeight ? tg.viewportHeight : window.innerHeight;
    document.documentElement.style.setProperty('--vh', `${h * 0.01}px`);
    document.documentElement.style.setProperty('--app-height', `${h}px`);
  } catch (e) {
    /* no-op */
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    resumeTelegramViewport();
  }
});

// Telegram may fire these on return from background; recalc viewport defensively
window.addEventListener('focus', resumeTelegramViewport);
window.addEventListener('pageshow', resumeTelegramViewport);
