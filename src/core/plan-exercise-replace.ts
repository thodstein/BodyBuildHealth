/**
 * plan-exercise-replace.ts — «Заменить в плане» из зала (занятый тренажёр).
 *
 * Замена на сессию живёт в `WorkoutSession.swaps` (session-exercise-swap).
 * «Заменить в плане» меняет имя упражнения во всех днях `he_pl_runtime`,
 * сохраняя targetSets/отдых/заметки. Пока идёт живая сессия с подходами,
 * запись ОТКЛАДЫВАЕТСЯ в `he_pl_replace_pending_v1`, чтобы не переписать план
 * под идущей тренировкой; применяется после финиша/закрытия сессии.
 */
import { readPlanRuntimeSource, runtimeToken, writePlanRuntimeSource } from '../engines/user-program/plan-auto-advance';
import { notifyPlRuntimeSaved, PL_RUNTIME_KEY } from './pl-runtime-events';

export const PLAN_REPLACE_PENDING_KEY = 'he_pl_replace_pending_v1';
export const ACTIVE_SESSION_KEY = 'he_workout_active_v1';

export interface PlanReplacePick {
  id?: string;
  name: string;
  muscleGroup?: string;
}

export interface PlanReplacePending {
  fromName: string;
  pick: PlanReplacePick;
  ts: number;
}

const norm = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/** Заменить имя упражнения во всех днях payload плана; вход не мутируется. */
export function replaceExerciseInPlanPayload(
  payload: any,
  fromName: string,
  pick: PlanReplacePick,
): { payload: any; changed: number } {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.days)) {
    return { payload, changed: 0 };
  }
  const fromKey = norm(fromName);
  const toName = String(pick?.name ?? '').trim();
  if (!fromKey || !toName) return { payload, changed: 0 };
  let changed = 0;
  const days = payload.days.map((day: any) => {
    if (!day || typeof day !== 'object' || !Array.isArray(day.exercises)) return day;
    let dayChanged = false;
    const exercises = day.exercises.map((ex: any) => {
      if (!ex || typeof ex !== 'object') return ex;
      if (norm(ex.name) !== fromKey) return ex;
      changed += 1;
      dayChanged = true;
      return {
        ...ex,
        name: toName,
        // Группу обновляем только если она была и замена её знает; targetSets/отдых
        // и заметки сохраняем как есть — это то же движение в новой вариации.
        ...(pick.muscleGroup && ex.muscleGroup ? { muscleGroup: pick.muscleGroup } : {}),
      };
    });
    return dayChanged ? { ...day, exercises } : day;
  });
  if (changed === 0) return { payload, changed: 0 };
  return { payload: { ...payload, days }, changed };
}

/** Поставить замену в очередь (сегодня — через swap сессии, в план — сюда). */
export function requestPlanExerciseReplace(fromName: string, pick: PlanReplacePick): boolean {
  const from = String(fromName ?? '').trim();
  const to = String(pick?.name ?? '').trim();
  if (!from || !to || norm(from) === norm(to)) return false;
  try {
    const pending: PlanReplacePending = { fromName: from, pick: { ...pick, name: to }, ts: Date.now() };
    localStorage.setItem(PLAN_REPLACE_PENDING_KEY, JSON.stringify(pending));
    return true;
  } catch {
    return false;
  }
}

export function readPendingPlanReplace(): PlanReplacePending | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(PLAN_REPLACE_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlanReplacePending> | null;
    if (!parsed || typeof parsed.fromName !== 'string' || !parsed.pick || typeof parsed.pick.name !== 'string') {
      return null;
    }
    return { fromName: parsed.fromName, pick: parsed.pick, ts: Number(parsed.ts) || 0 };
  } catch {
    return null;
  }
}

/** Живая сессия с подходами блокирует переписывание плана. */
function hasLiveSets(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return !!parsed && Array.isArray(parsed.exercises) && parsed.exercises.some((e: any) => (e?.sets || []).length > 0);
  } catch {
    return false;
  }
}

/** Применить отложенную замену, если живой сессии с подходами уже нет. */
export function applyPendingPlanReplaceIfIdle(): boolean {
  const pending = readPendingPlanReplace();
  if (!pending) return false;
  if (hasLiveSets()) return false;
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(PL_RUNTIME_KEY);
    if (!raw) return false;
    const runtime = JSON.parse(raw);
    const { payload, changed } = replaceExerciseInPlanPayload(runtime, pending.fromName, pending.pick);
    if (changed > 0) {
      const nextRaw = JSON.stringify(payload);
      localStorage.setItem(PL_RUNTIME_KEY, nextRaw);
      // Замена меняет payload, но не программу/неделю: обновляем отпечаток в
      // sidecar, иначе syncPlanWeek сочтёт план чужим и отключит авто-переход.
      const source = readPlanRuntimeSource();
      if (source) {
        writePlanRuntimeSource({ ...source, token: runtimeToken(nextRaw) });
      }
      notifyPlRuntimeSaved();
    }
    localStorage.removeItem(PLAN_REPLACE_PENDING_KEY);
    return changed > 0;
  } catch {
    return false;
  }
}
