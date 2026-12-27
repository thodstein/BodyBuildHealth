/**
 * useWakeLock.ts — экран не гаснет во время активной сессии. APK и Windows desktop
 * (внутри — гейт на платформу; в TG/web хук — мгновенный no-op).
 *
 * Держит Screen Wake Lock пока active === true (разминка/работа/заминка),
 * отпускает при сворачивании/размонтировании. В APK — navigator.wakeLock,
 * в Windows-версии — запрет сна через main-процесс (desktopSetWakeLock).
 * Отсутствие API, отказ ОС или скрытая вкладка — тихий no-op, тренировка
 * продолжается как раньше.
 */

import { useEffect, useRef } from 'react';
import { isCapacitorNative, isDesktopApp } from '../../core/app-platform';
import { desktopSetWakeLock } from '../../core/desktop-bridge';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

interface WakeLockApi {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>;
}

function lockApi(): WakeLockApi | null {
  try {
    if (!isCapacitorNative()) return null;
    // lib.dom уже знает navigator.wakeLock — читаем структурно, без наследования.
    const nav = navigator as unknown as { wakeLock?: unknown };
    const api = nav.wakeLock as Partial<WakeLockApi> | undefined;
    if (!api || typeof api.request !== 'function') return null;
    return api as WakeLockApi;
  } catch {
    return null;
  }
}

/*
 * Desktop: единый для всех экземпляров хука последовательный контроллер.
 * Хранит набор активных держателей (токенов), а IPC `true/false` отправляет
 * строго по одному, доводя main-процесс до желаемого состояния. Так смена
 * active/unmount/visibility не оставляет гонку «старый false после нового true».
 */
const desktopWakeHolders = new Set<symbol>();
let desktopWakeDesired = false;
let desktopWakeApplied = false;
let desktopWakeInFlight: Promise<void> | null = null;

function pumpDesktopWakeLock(): void {
  if (desktopWakeInFlight) return;
  const run = (async () => {
    while (desktopWakeDesired !== desktopWakeApplied) {
      const want = desktopWakeDesired;
      let ok = false;
      try {
        ok = (await desktopSetWakeLock(want)) === true;
      } catch {
        ok = false;
      }
      if (want) {
        if (ok) {
          desktopWakeApplied = true;
        } else {
          // Мост/ОС отказали — не удерживаем и не крутимся в повторе.
          desktopWakeApplied = false;
          desktopWakeDesired = false;
          desktopWakeHolders.clear();
        }
      } else {
        desktopWakeApplied = false;
      }
    }
  })();
  desktopWakeInFlight = run.finally(() => {
    desktopWakeInFlight = null;
    if (desktopWakeDesired !== desktopWakeApplied) pumpDesktopWakeLock();
  });
}

function setDesktopWakeHolder(token: symbol, held: boolean): void {
  if (held) desktopWakeHolders.add(token);
  else desktopWakeHolders.delete(token);
  desktopWakeDesired = desktopWakeHolders.size > 0;
  pumpDesktopWakeLock();
}

export function useNativeWakeLock(active: boolean): void {
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    let lock: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const desktop = isDesktopApp();
    const desktopToken = Symbol('desktop-wake-lock');

    const releaseDesktop = () => {
      setDesktopWakeHolder(desktopToken, false);
    };

    const release = () => {
      if (desktop) {
        releaseDesktop();
        return;
      }
      const held = lock;
      lock = null;
      if (!held) return;
      try {
        const r = held.release();
        if (r && typeof (r as Promise<void>).catch === 'function') {
          (r as Promise<void>).catch(() => {});
        }
      } catch {
        /* ignore */
      }
    };

    const acquire = async () => {
      if (desktop) {
        if (activeRef.current) setDesktopWakeHolder(desktopToken, true);
        return;
      }
      try {
        if (!activeRef.current || lock) return;
        const api = lockApi();
        if (!api) return;
        const next = await api.request('screen');
        if (cancelled || !activeRef.current) {
          try {
            await next.release();
          } catch {
            /* ignore */
          }
          return;
        }
        lock = next;
      } catch {
        /* отказ ОС (батарея/политика) — работаем без лока */
      }
    };

    const onVisibility = () => {
      try {
        if (document.visibilityState === 'visible') void acquire();
        else release();
      } catch {
        /* ignore */
      }
    };

    if (active) void acquire();
    else release();
    try {
      document.addEventListener('visibilitychange', onVisibility);
    } catch {
      /* ignore */
    }
    return () => {
      cancelled = true;
      try {
        document.removeEventListener('visibilitychange', onVisibility);
      } catch {
        /* ignore */
      }
      release();
    };
  }, [active]);
}
