/**
 * WebOfflinePill.tsx — пилюля «Нет сети» для web/PWA и Telegram Mini App.
 *
 * Отдельная от APK-версии (`NativeOfflinePill`): у web нет нативной очереди
 * виджета и `watchOnline` из моста Capacitor, поэтому слушаем стандартные
 * `navigator.onLine` / события `online` / `offline` (плюс focus/visibility —
 * некоторые WebView пропускают событие при возврате из фона).
 *
 * Монтируется в App.tsx только вне APK (`!isNativeApp()`), когда приложение
 * инициализировано и не заблокировано. Стили инлайновые (styles*.css — общий
 * файл): пилюля слева над нижней навигацией, не перекрывает FAB справа и
 * учитывает safe-area/TG-safe снизу. Живой регион (role=status) смонтирован
 * всегда и не исчезает из DOM при онлайне — иначе скринридеры могут не
 * объявить переход в офлайн. z-index 900: выше дока (100), но ниже модалок
 * (PVE-попап и дневниковые модалки — 1000), чтобы не перекрывать их.
 */

import React, { useEffect, useState } from 'react';
import { getLocale } from '../../data/interactions-labels';

function readOnline(): boolean {
  try {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine !== false;
  } catch {
    return true;
  }
}

export const WebOfflinePill: React.FC = () => {
  const [online, setOnline] = useState<boolean>(readOnline);

  useEffect(() => {
    const sync = () => setOnline(readOnline());
    try {
      window.addEventListener('online', sync);
      window.addEventListener('offline', sync);
      window.addEventListener('focus', sync);
      document.addEventListener('visibilitychange', sync);
    } catch {
      /* non-DOM окружение */
    }
    sync();
    return () => {
      try {
        window.removeEventListener('online', sync);
        window.removeEventListener('offline', sync);
        window.removeEventListener('focus', sync);
        document.removeEventListener('visibilitychange', sync);
      } catch {
        /* ignore */
      }
    };
  }, []);

  const en = getLocale() === 'en';
  const text = en ? 'No network — data is saved locally' : 'Нет сети — данные сохраняются локально';
  const hint = en ? 'Cloud sync is unavailable offline' : 'Синхронизация с облаком недоступна без сети';

  return (
    <div
      className="web-offline"
      data-web-offline={online ? '0' : '1'}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      title={online ? undefined : hint}
      style={{
        position: 'fixed',
        left: 12,
        // Над нижней навигацией с учётом safe-area/TG-safe; --tabbar-lift уже
        // содержит высоту дока, смещение и safe-зону (styles.css).
        bottom:
          'calc(var(--tabbar-lift, calc(var(--nav-height, 76px) + max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px)) + 8px)) + 4px)',
        // Ниже модалок (PVE/дневники — 1000), выше нижнего дока (100).
        zIndex: 900,
        display: 'inline-flex',
        alignItems: 'center',
        gap: online ? 0 : 8,
        // Справа остаётся место под FAB (56px + 16px отступ + зазор).
        maxWidth: 'calc(100vw - 96px)',
        minHeight: online ? 0 : 44,
        padding: online ? 0 : '10px 14px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        lineHeight: 1.25,
        color: '#ffd9a0',
        background: 'rgba(60, 30, 5, 0.92)',
        border: online ? 'none' : '1px solid rgba(255, 165, 2, 0.4)',
        boxShadow: online ? 'none' : '0 8px 24px rgba(0, 0, 0, 0.5)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        visibility: online ? 'hidden' : 'visible',
        opacity: online ? 0 : 1,
        // В офлайне 44px-пилюля доступна для title/подсказки; в онлайне скрыта.
        pointerEvents: online ? 'none' : 'auto',
        textAlign: 'left',
      }}
    >
      {!online && (
        <>
          <span aria-hidden="true" style={{ flexShrink: 0 }}>
            📴
          </span>
          <span>{text}</span>
        </>
      )}
    </div>
  );
};
