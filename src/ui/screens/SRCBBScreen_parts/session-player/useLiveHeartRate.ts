/**
 * useLiveHeartRate.ts — React-обвязка над startLiveHeartRateWatch для «Зал-фокуса».
 *
 * Запускает опрос только при enabled (идёт основная часть тренировки), при
 * отключении/размонтировании останавливает его и возвращает idle. Сам модуль
 * опроса грузится динамически, чтобы не тянуть нативный Health в web/Telegram.
 * Автостарт не показывает системный запрос разрешений: доступ запрашивается
 * только явным `requestAccess()` («Включить пульс» в шите «Ещё»).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyLiveHrState, type LiveHrState } from '../../../../engines/live-hr.engine';

export interface LiveHeartRateControl {
  state: LiveHrState;
  /** Явный запрос доступа с перезапуском опроса (кнопка «Включить пульс»). */
  requestAccess: () => void;
}

export function useLiveHeartRate(enabled: boolean): LiveHeartRateControl {
  const [state, setState] = useState<LiveHrState>(() => emptyLiveHrState('idle'));
  const [requestTick, setRequestTick] = useState(0);
  const pendingPermissionRef = useRef(false);

  const requestAccess = useCallback(() => {
    pendingPermissionRef.current = true;
    setRequestTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      pendingPermissionRef.current = false;
      setState(emptyLiveHrState('idle'));
      return;
    }

    let alive = true;
    let handle: { stop(): void } | null = null;
    setState(emptyLiveHrState('idle'));

    void import('../../../../core/live-heart-rate')
      .then((mod) => {
        if (!alive) return;
        const requestPermission = pendingPermissionRef.current;
        pendingPermissionRef.current = false;
        handle = mod.startLiveHeartRateWatch({
          requestPermission,
          onUpdate: (next) => {
            if (alive) setState(next);
          },
        });
      })
      .catch(() => {
        pendingPermissionRef.current = false;
        if (alive) setState(emptyLiveHrState('unsupported', 'Модуль пульса недоступен'));
      });

    return () => {
      alive = false;
      if (handle) {
        try {
          handle.stop();
        } catch {
          /* noop */
        }
        handle = null;
      }
    };
  }, [enabled, requestTick]);

  return { state, requestAccess };
}
