/**
 * strength-sport-progression-suggest.engine.ts — advisory-подсказки прогрессии для
 * аксессуаров силового плана (волна 21, F-10).
 *
 * Чистый движок без DOM/storage/Date.now: вход не мутируется, никаких новых констант
 * и «шагов прибавки» не выдумывает. Подсказка лишь сообщает, что в последней неделе
 * с попытками по аксессуару выполнены ВСЕ запланированные подходы
 * (`made === attempts`, `attempts > 0`, `plannedSets > 0`, `attempts >= plannedSets`),
 * и даёт ориентир «можно повысить вес на следующей неделе» (advisory, не обязательно).
 *
 * Правила честности:
 * - Только существующие данные: `plan.weeksData` (роль упражнения) + `report.lifts`
 *   (`byWeek` из `buildLogProgress`). Нет логов/отчёта/недели с попытками — нет подсказки.
 * - Оцениваемая неделя — последняя по порядку `byWeek` с `attempts > 0` (skipped — не
 *   попытка). Если в ней промах (`made < attempts`), не все запланированные подходы
 *   (`attempts < plannedSets`), нет плановых сетов (`plannedSets <= 0`) — подсказки нет;
 *   на более ранние недели не откатываемся.
 * - Любой пропуск (`skipped > 0` у лифта за цикл или в оцениваемой неделе) блокирует
 *   подсказку (консервативно: сначала нужна полная картина без пропусков).
 * - Аксессуар определяется по плану: `role === 'accessory'`; если `role` отсутствует —
 *   `isCompetitionLift === false`. Явный `role === 'primary'` или
 *   `isCompetitionLift === true` — не аксессуар. Если упражнение встречается в разных
 *   неделях, берётся вхождение в оцениваемой неделе (последнее в ней), а при отсутствии —
 *   последнее вхождение в `plan.weeksData` (порядок плана).
 * - Шаг прибавки веса (в т.ч. для тренажёров) НЕ поддерживается: шаг стека не поддерживается —
 *   нет настройки в приложении (machine weights / пользовательского шага нет), поэтому
 *   никаких «+2.5 кг»/процентов не выдумываем. В reason нет конкретных кг/%/инкрементов —
 *   только «можно повысить вес».
 */

import type { StrengthSportPlan } from './strength-sport.types';
import type { LogProgressReport } from './strength-sport-log-progress.engine';

export interface AccessoryProgressionHint {
  exerciseId: string;
  exerciseName: string;
  reason: string;
  week?: number;
}

interface PlanExerciseOccurrence {
  exerciseId: string;
  exerciseName: string;
  week: number;
  role: 'primary' | 'accessory' | null;
  isCompetitionLift: boolean | null;
}

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Аксессуар по роли из плана: role==='accessory' (или при отсутствии role — isCompetitionLift===false). */
function isAccessoryOccurrence(occ: PlanExerciseOccurrence): boolean {
  if (occ.isCompetitionLift === true) return false;
  if (occ.role === 'primary') return false;
  if (occ.role === 'accessory') return true;
  return occ.isCompetitionLift === false;
}

/** Все вхождения упражнений плана по id (в порядке plan.weeksData → sessions → exercises). */
function collectPlanOccurrences(plan: StrengthSportPlan): Map<string, PlanExerciseOccurrence[]> {
  const map = new Map<string, PlanExerciseOccurrence[]>();
  const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  for (const wk of weeks) {
    const weekNo = finiteNum((wk as { week?: unknown } | null)?.week);
    const sessions = Array.isArray((wk as { sessions?: unknown } | null)?.sessions)
      ? ((wk as { sessions?: unknown[] }).sessions as unknown[])
      : [];
    for (const sess of sessions) {
      const exercises = Array.isArray((sess as { exercises?: unknown } | null)?.exercises)
        ? ((sess as { exercises?: unknown[] }).exercises as unknown[])
        : [];
      for (const ex of exercises) {
        if (!ex || typeof ex !== 'object') continue;
        const id = String((ex as { id?: unknown }).id ?? '');
        if (!id) continue;
        const roleRaw = (ex as { role?: unknown }).role;
        const role: 'primary' | 'accessory' | null = roleRaw === 'primary' || roleRaw === 'accessory' ? roleRaw : null;
        const comp = (ex as { isCompetitionLift?: unknown }).isCompetitionLift;
        const occ: PlanExerciseOccurrence = {
          exerciseId: id,
          exerciseName: String((ex as { name?: unknown }).name ?? '').trim(),
          week: weekNo !== null ? weekNo : NaN,
          role,
          isCompetitionLift: typeof comp === 'boolean' ? comp : null,
        };
        const list = map.get(id);
        if (list) list.push(occ);
        else map.set(id, [occ]);
      }
    }
  }
  return map;
}

/** Вхождение в оцениваемой неделе (последнее в ней), иначе последнее вхождение в плане. */
function resolveOccurrence(list: PlanExerciseOccurrence[], targetWeek: number | null): PlanExerciseOccurrence | null {
  if (!list.length) return null;
  if (targetWeek !== null && Number.isFinite(targetWeek)) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].week === targetWeek) return list[i];
    }
  }
  return list[list.length - 1];
}

/**
 * Advisory-подсказки прогрессии для аксессуаров плана по отчёту журнала.
 * Возвращает [] при отсутствии данных/логов/подходящих недель. Вход не мутируется.
 */
export function suggestAccessoryProgression(
  plan: StrengthSportPlan | null | undefined,
  report: LogProgressReport | null | undefined,
): AccessoryProgressionHint[] {
  if (!plan || typeof plan !== 'object') return [];
  if (!report || typeof report !== 'object' || !report.hasLogs) return [];
  const lifts = Array.isArray(report.lifts) ? report.lifts : [];
  if (!lifts.length) return [];
  const occurrences = collectPlanOccurrences(plan);
  if (!occurrences.size) return [];

  const hints: AccessoryProgressionHint[] = [];
  for (const lift of lifts) {
    if (!lift || typeof lift !== 'object') continue;
    const exerciseId = String((lift as { exerciseId?: unknown }).exerciseId ?? '');
    if (!exerciseId) continue;
    const list = occurrences.get(exerciseId);
    if (!list || !list.length) continue;

    const byWeek = Array.isArray((lift as { byWeek?: unknown }).byWeek)
      ? ((lift as { byWeek?: unknown[] }).byWeek as unknown[])
      : [];
    // Последняя по порядку byWeek неделя с попытками (attempts > 0): skipped — не попытка.
    let lastWeek: Record<string, unknown> | null = null;
    for (let i = byWeek.length - 1; i >= 0; i--) {
      const w = byWeek[i];
      if (!w || typeof w !== 'object') continue;
      const attempts = finiteNum((w as { attempts?: unknown }).attempts);
      if (attempts !== null && attempts > 0) {
        lastWeek = w as Record<string, unknown>;
        break;
      }
    }
    if (!lastWeek) continue;

    const weekNo = finiteNum(lastWeek.week);
    const occ = resolveOccurrence(list, weekNo);
    if (!occ || !isAccessoryOccurrence(occ)) continue;

    const attempts = finiteNum(lastWeek.attempts) ?? 0;
    const made = finiteNum(lastWeek.made) ?? 0;
    const plannedSets = finiteNum(lastWeek.plannedSets) ?? 0;
    const weekSkipped = finiteNum(lastWeek.skipped) ?? 0;
    const liftSkipped = finiteNum((lift as { skipped?: unknown }).skipped) ?? 0;

    // Консервативно: любой пропуск по лифту/в оцениваемой неделе — без подсказки.
    if (weekSkipped > 0 || liftSkipped > 0) continue;
    if (!(attempts > 0)) continue;
    if (made !== attempts) continue;
    if (!(plannedSets > 0)) continue;
    if (attempts < plannedSets) continue;

    const name =
      String((lift as { exerciseName?: unknown }).exerciseName ?? '').trim() || occ.exerciseName || exerciseId;
    const hint: AccessoryProgressionHint = {
      exerciseId,
      exerciseName: name,
      reason: `Все подходы выполнены (${made}/${attempts}) — можно повысить вес на следующей неделе.`,
    };
    if (weekNo !== null) hint.week = weekNo;
    hints.push(hint);
  }
  return hints;
}
