/**
 * arm-plan-runtime-bridge.ts — ARM-R07: запись ARM-плана в he_pl_runtime
 * (track:'arm') для календаря/SessionPlayer + live-лог → факт для feedback.
 *
 * Формат совместим с runtimeDaysToBridgeSessions (TrainingCalendarTab): days[].exercises[].targetSets.
 */
import type { ArmDiarySessionFact, ArmPlan } from './arm-types';
import { PL_RUNTIME_KEY, notifyPlRuntimeSaved } from '../../core/pl-runtime-events';

export interface ArmRuntimeSetTarget {
  weight: number;
  reps: number;
  rir: number;
  holdSeconds?: number;
}

export interface ArmRuntimeDay {
  label: string;
  dayOfWeek?: number;
  durationMin?: number;
  sessionTag?: string;
  tableTime?: boolean;
  exercises: Array<{
    name: string;
    muscleGroup: string;
    exerciseId?: string;
    targetSets: ArmRuntimeSetTarget[];
    restSeconds?: number;
    note?: string;
  }>;
}

export interface ArmRuntimePayload {
  track: 'arm';
  week: number;
  focus: string;
  startDate?: string;
  days: ArmRuntimeDay[];
  generatedAt?: string;
}

export interface ArmRuntimeWriteResult {
  ok: boolean;
  payload?: ArmRuntimePayload;
  error?: string;
}

function isoAddDays(startIso: string | undefined, days: number): string | undefined {
  if (!startIso || !/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return undefined;
  const [y, m, d] = startIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + days * 86400000);
  if (Number.isNaN(dt.getTime())) return undefined;
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/** Строит runtime-payload одной недели плана (или первой, если week не найден). */
export function buildArmRuntimePayload(
  plan: ArmPlan,
  options: { week?: number; startDate?: string; generatedAt?: string } = {},
): ArmRuntimePayload | null {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return null;
  const desired = Number(options.week);
  const week = plan.weeks.find((w) => Number(w.week) === desired) || plan.weeks[0];
  if (!week) return null;
  const days: ArmRuntimeDay[] = [];
  let idx = 0;
  for (const sess of week.sessions || []) {
    const dayOfWeek = Math.min(6, idx); // последовательные дни; календарь сам раскладывает по датам
    days.push({
      label: `${sess.character || 'тренировка'} · ${sess.sessionTag || 'ARM'}`,
      dayOfWeek,
      durationMin: sess.durationMin,
      sessionTag: sess.sessionTag,
      tableTime: !!sess.tableTime,
      exercises: (sess.exercises || []).map((ex) => ({
        name: ex.name,
        muscleGroup: String(ex.muscle || ''),
        exerciseId: ex.exerciseId,
        restSeconds: ex.restSeconds,
        // Алиасы под SessionPlayer.PlayerExercise (restSec/notes) + ARM-исходные поля.
        restSec: ex.restSeconds,
        note: ex.comment || ex.rationale,
        notes: ex.comment || ex.rationale,
        targetSets: (ex.workSets && ex.workSets.length
          ? ex.workSets
          : Array.from({ length: Math.max(0, ex.sets || 0) }, () => ({
              weight: 0,
              reps: ex.repsRange?.[0] || 5,
              rir: Number(ex.rir) || 0,
            }))
        )
          .filter(Boolean)
          .map((s: any) => {
            const holdSec = Number(s.holdSeconds ?? s.holdSec);
            return {
              weight: Number(s.weight) || 0,
              reps: typeof s.reps === 'number' ? s.reps : ex.repsRange?.[0] || 1,
              rir: Number.isFinite(Number(s.rir)) ? Number(s.rir) : Number(ex.rir) || 0,
              ...(s.holdSeconds != null ? { holdSeconds: Number(s.holdSeconds) } : {}),
              ...(Number.isFinite(holdSec) && holdSec > 0 ? { holdSec } : {}),
            };
          }),
      })),
    });
    idx++;
  }
  const baseDate = options.startDate;
  const weekNo = Math.max(1, Number(week.week) || 1);
  // Календарь якорит дни недели от startDate — сдвигаем старт на (week-1)*7,
  // иначе неделя 3 вставала бы на даты недели 1.
  const effectiveStartDate = baseDate ? isoAddDays(baseDate, (weekNo - 1) * 7) : undefined;
  return {
    track: 'arm',
    week: weekNo,
    focus: `ARM · ${String(week.phase || '')}`.trim(),
    ...(effectiveStartDate ? { startDate: effectiveStartDate } : {}),
    ...(options.generatedAt ? { generatedAt: options.generatedAt } : {}),
    days,
  };
}

/** Записывает runtime для выбранной недели в localStorage (APK/web) и уведомляет календарь. */
export function writeArmRuntimeForWeek(
  plan: ArmPlan,
  options: { week?: number; startDate?: string; generatedAt?: string; storage?: Storage } = {},
): ArmRuntimeWriteResult {
  try {
    const payload = buildArmRuntimePayload(plan, options);
    if (!payload) return { ok: false, error: 'Нет недель/сессий для runtime.' };
    const store = options.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return { ok: false, error: 'Storage недоступен.' };
    store.setItem(PL_RUNTIME_KEY, JSON.stringify(payload));
    notifyPlRuntimeSaved();
    return { ok: true, payload };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

export interface ArmRuntimeLogSet {
  exerciseName: string;
  weightKg?: number;
  reps?: number;
  rir?: number;
  holdSec?: number;
  done?: boolean;
}

/** Преобразует live-лог сессии в ArmDiarySessionFact[] (для план↔факт / feedback / replan). */
export function armRuntimeLogToFacts(
  dateIso: string,
  sets: ArmRuntimeLogSet[],
  opts: { muscleByExercise?: Record<string, string> } = {},
): ArmDiarySessionFact | null {
  if (!dateIso || !Array.isArray(sets) || sets.length === 0) return null;
  const byExercise = new Map<string, ArmRuntimeLogSet[]>();
  for (const s of sets) {
    if (!s || !s.exerciseName || s.done === false) continue;
    const arr = byExercise.get(s.exerciseName) || [];
    arr.push(s);
    byExercise.set(s.exerciseName, arr);
  }
  if (byExercise.size === 0) return null;
  return {
    date: dateIso,
    exercises: Array.from(byExercise.entries()).map(([name, list]) => ({
      name,
      muscle: opts.muscleByExercise?.[name] || '',
      sets: list.map((s) => ({
        weightKg: s.weightKg,
        reps: s.reps,
        rir: s.rir,
        holdSec: s.holdSec,
        done: true,
      })) as any,
    })) as any,
  };
}

export { isoAddDays as armIsoAddDays };
