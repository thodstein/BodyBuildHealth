/**
 * arm-plan-runtime-bridge.ts — ARM-R07: запись ARM-плана в he_pl_runtime
 * (track:'arm') для календаря/SessionPlayer + live-лог → факт для feedback.
 *
 * Формат совместим с runtimeDaysToBridgeSessions (TrainingCalendarTab): days[].exercises[].targetSets.
 */
import type { ArmDiarySessionFact, ArmPlan } from './arm-types';
import { PL_RUNTIME_KEY, notifyPlRuntimeSaved } from '../../core/pl-runtime-events';
import { trySaveUserProgram } from '../user-program/program-store';
import { newId, type UserProgram, type UserWeek } from '../user-program/user-program.types';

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
  warmup?: string;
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
  weekNumber?: number;
  focus: string;
  startDate?: string;
  initialDayIdx?: number;
  days: ArmRuntimeDay[];
  generatedAt?: string;
}

const ARM_DAY_SPREAD: Record<number, number[]> = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

function spreadArmDays(count: number): number[] {
  if (count <= 0) return [];
  const key = Math.min(7, count);
  const base = ARM_DAY_SPREAD[key] || [0];
  return Array.from({ length: count }, (_, i) => (i < base.length ? base[i] : Math.min(6, i)));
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
  options: { week?: number; startDate?: string; generatedAt?: string; initialDayIdx?: number } = {},
): ArmRuntimePayload | null {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return null;
  const desired = Number(options.week);
  const week = plan.weeks.find((w) => Number(w.week) === desired) || plan.weeks[0];
  if (!week) return null;
  const sessions = week.sessions || [];
  const spread = spreadArmDays(sessions.length);
  const days: ArmRuntimeDay[] = [];
  let idx = 0;
  for (const sess of sessions) {
    const dayOfWeek = spread[idx] ?? Math.min(6, idx);
    days.push({
      label: `${sess.character || 'тренировка'} · ${sess.sessionTag || 'ARM'}`,
      dayOfWeek,
      durationMin: sess.durationMin,
      sessionTag: sess.sessionTag,
      tableTime: !!sess.tableTime,
      ...(sess.note ? { warmup: String(sess.note).slice(0, 240) } : {}),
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
    weekNumber: weekNo,
    focus: `ARM · ${String(week.phase || '')}`.trim(),
    ...(effectiveStartDate ? { startDate: effectiveStartDate } : {}),
    ...(options.initialDayIdx != null ? { initialDayIdx: Math.max(0, Math.min(days.length - 1, options.initialDayIdx)) } : {}),
    ...(options.generatedAt ? { generatedAt: options.generatedAt } : {}),
    days,
  };
}

/** Записывает runtime для выбранной недели в localStorage (APK/web) и уведомляет календарь. */
export function writeArmRuntimeForWeek(
  plan: ArmPlan,
  options: { week?: number; startDate?: string; generatedAt?: string; initialDayIdx?: number; storage?: Storage } = {},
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

/** Записывает runtime с якорем на конкретный день недели (для кнопки «Начать день N»). */
export function writeArmRuntimeForDay(
  plan: ArmPlan,
  week: number,
  dayIdx: number,
  options: { startDate?: string; generatedAt?: string; storage?: Storage } = {},
): ArmRuntimeWriteResult {
  return writeArmRuntimeForWeek(plan, { ...options, week, initialDayIdx: dayIdx });
}

/** Сохраняет ARM-план в «Мои программы» (he_user_programs, direction: 'arm'). */
export function saveArmPlanToUserPrograms(
  plan: ArmPlan,
  customTitle?: string,
): { ok: boolean; id?: string; error?: string } {
  try {
    if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) {
      return { ok: false, error: 'План пуст.' };
    }
    const now = new Date().toISOString();
    const progId = newId('arm');
    const weeks: UserWeek[] = plan.weeks.map((wk) => {
      const spread = spreadArmDays((wk.sessions || []).length);
      return {
        week: Number(wk.week) || 1,
        phase: (['accumulation', 'intensification', 'deload', 'peaking'].includes(String(wk.phase))
          ? String(wk.phase)
          : wk.deload
            ? 'deload'
            : 'accumulation') as UserWeek['phase'],
        deload: !!wk.deload,
        sessions: (wk.sessions || []).map((sess, si) => ({
          id: newId('ses'),
          name: sess.sessionTag || `Арм День ${si + 1}`,
          focus: String(sess.character || ''),
          dayOfWeek: spread[si] ?? Math.min(6, si),
          blocks: (sess.exercises || []).map((ex) => ({
            id: newId('blk'),
            type: ex.role === 'primary' ? ('compound' as const) : ('accessory' as const),
            exerciseName: ex.name,
            muscle: String(ex.muscle || 'forearms'),
            role: ex.role === 'primary' ? 'primary' : 'accessory',
            sets: (ex.workSets && ex.workSets.length
              ? ex.workSets
              : Array.from({ length: Math.max(1, Number(ex.sets) || 1) }, () => ({
                  weight: 0,
                  reps: ex.repsRange?.[0] || 8,
                  rir: Number(ex.rir) || 2,
                }))
            ).map((ws: any) => ({
              reps: typeof ws.reps === 'number' ? ws.reps : ex.repsRange?.[0] || 8,
              weight: Number(ws.weight) || 0,
              rir: Number.isFinite(Number(ws.rir)) ? Number(ws.rir) : Number(ex.rir) || 2,
            })),
            note: ex.comment || ex.rationale || undefined,
          })),
        })),
      };
    });
    const daysPerWeek = Math.max(1, ...(weeks.map((w) => w.sessions.length)));
    const title =
      (customTitle || '').trim() ||
      `АРМ · ${plan.discipline || 'armwrestling'} · ${plan.weeks.length} нед (${plan.technique || 'balanced'})`;
    const program: UserProgram = {
      meta: {
        id: progId,
        title,
        goal: String(plan.goal || 'strength'),
        level: String(plan.level || 'intermediate'),
        daysPerWeek,
        weeks: weeks.length,
        direction: 'arm',
        source: 'custom',
        tags: ['arm', String(plan.discipline || 'armwrestling')],
        createdAt: now,
        updatedAt: now,
        revisions: [],
      } as any,
      arm: {
        direction: 'arm',
        microcycleTemplate: {
          daySlots: (weeks[0]?.sessions || []).map((s, i) => ({ day: i + 1, label: s.name, muscles: [] })),
        },
        weeks,
        volumeBudget: {},
        progression: {
          loadStrategy: String((plan.inputSnapshot as any)?.loadStrategy || 'double_progression'),
          deloadProtocol: String((plan.inputSnapshot as any)?.deloadType || 'volume'),
          intensityTechniques: ['none'],
        },
        constraints: {
          equipment: Array.isArray((plan.inputSnapshot as any)?.equipment) ? (plan.inputSnapshot as any).equipment : [],
        },
      } as any,
    };
    const res = trySaveUserProgram(program, 'Сохранено из АРМ-планировщика');
    if (!res.ok) {
      return {
        ok: false,
        error:
          res.reason === 'storage'
            ? 'Хранилище переполнено или недоступно.'
            : 'Не удалось сохранить в Мои программы.',
      };
    }
    return { ok: true, id: progId };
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
