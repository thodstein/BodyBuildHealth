/**
 * resume-draft.ts — черновик «Продолжить тренировку» и снятие rest-ключа.
 *
 * Работа с localStorage без React-состояния (вынесено из SessionPlayer.tsx):
 * чтение живой сессии на входе в плеер и точечная уборка ключей пережитка.
 */

import {
  clearActiveSession,
  isActiveSessionWorthSaving,
  loadActiveSession,
  localIsoDate,
  type ActiveSession,
} from '../../../../engines/workout-logger.engine';
import { clearActivePlanDay } from '../../../../core/active-plan-day';
import { clearRestClock, clearSessionClock } from '../../../../core/session-clock-store';

/**
 * Снять rest-ключ только если он принадлежит этой сессии. Безусловное удаление
 * стирало отдых второй вкладки/виджет-сессии, которая ещё идёт.
 */
export function clearRestTimerKeyFor(sessionId?: string | null): void {
  if (!sessionId) return;
  try {
    const raw = localStorage.getItem('he_workout_rest_timer_v1');
    if (!raw) return;
    const parsed = JSON.parse(raw) as { sessionId?: unknown } | null;
    if (parsed && parsed.sessionId === sessionId) localStorage.removeItem('he_workout_rest_timer_v1');
  } catch {
    /* битый/недоступный ключ */
  }
}

/**
 * Черновик для кнопки «Продолжить»: пустой черновик прошлого дня не продолжаем —
 * иначе сегодняшняя работа уйдёт в дневник вчерашней датой. Свой пустой вчерашний
 * черновик снимаем по id, чтобы он не висел в ключе.
 */
export const loadResumeDraft = (): ActiveSession | null => {
  try {
    const s = loadActiveSession();
    if (!s) return null;
    if (isActiveSessionWorthSaving(s) || s.date === localIsoDate()) return s;
    clearActiveSession(s.sessionId);
    clearActivePlanDay(s.sessionId);
    clearSessionClock(s.sessionId);
    clearRestClock(s.sessionId);
    return null;
  } catch {
    return null;
  }
};
