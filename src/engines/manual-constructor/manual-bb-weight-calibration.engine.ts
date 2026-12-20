/**
 * manual-bb-weight-calibration.engine.ts — калибровка весов ручной ББ/hybrid-программы
 * по реальным рабочим весам пользователя.
 *
 * Переносит `collectPlanExercises` / `recalibratePlanWeights` (bb-weight-calibration.engine.ts)
 * на `UserWeek[]`:
 *  - справочный вес упражнения = максимум положительного kg-веса по всем неделям
 *    (pct-сеты и legacy pctOf1RM без weightMode не учитываются);
 *  - введённый фактический вес становится новым глобальным максимумом упражнения
 *    (ratio = target / globalRefMax), прогрессия и относительные веса сетов сохраняются;
 *  - масштабируются только положительные числовые kg-веса (не pct и не legacy pctOf1RM)
 *    и положительные `warmupSets[].load`; 0 / undefined / pct / pctOf1RM не трогаются;
 *    `applied` считает только блоки, где есть что масштабировать (kg-сет или warmup load);
 *  - вход не мутируется; reference max пересчитывается из текущих весов при каждом вызове,
 *    поэтому повтор с теми же actual даёт ratio 1 (идемпотентно).
 *
 * `seedWeightsFromDiary` повторяет формулу шага «Веса» BB-авто: оценка рабочего веса
 * по последним 30 сессиям дневника (`estWork = w * (1 + reps/30) * 0.8`, округление 0.5).
 */
import type { UserWeek } from '../user-program/user-program.types';
import type { PlanWeightEntry } from '../bb/bb-weight-calibration.engine';
import { catalogIdByName } from './manual-bb-shared';

export interface WeightActualEntry {
  name: string;
  actualWeight: number | null;
}

export interface DiarySetLike {
  weightKg?: number;
  reps?: number;
}

export interface DiaryExerciseLike {
  exerciseName?: string;
  name?: string;
  sets?: DiarySetLike[];
}

export interface DiarySessionLike {
  date?: string;
  exercises?: DiaryExerciseLike[];
}

function diaryKey(name: string | null | undefined): string {
  return String(name ?? '')
    .toLowerCase()
    .trim();
}

/**
 * Сет в %-режиме: `weightMode: 'pct'` или legacy-сет с `pctOf1RM > 0` без weightMode
 * (как в manual-autoreg.engine.ts). Такой вес — производная от %1RM, не kg-опора.
 */
function isPctSet(s: { weightMode?: unknown; pctOf1RM?: unknown }): boolean {
  if (s.weightMode === 'pct') return true;
  if (s.weightMode == null) {
    const pct = Number(s.pctOf1RM);
    return Number.isFinite(pct) && pct > 0;
  }
  return false;
}

/**
 * kg-сет, участвующий в калибровке: конечный положительный числовой weight,
 * не pct и не legacy-%1RM. Возвращает вес или 0.
 */
function calibrationKgWeight(s: { weight?: unknown; weightMode?: unknown; pctOf1RM?: unknown }): number {
  if (typeof s.weight !== 'number' || !Number.isFinite(s.weight) || s.weight <= 0) return 0;
  if (isPctSet(s)) return 0;
  return s.weight;
}

/**
 * Уникальные упражнения ручных недель, отсортированные по мышце → роли → имени.
 * `referenceWeight` — максимум положительного веса по всем неделям (0.1 кг).
 */
export function collectUserProgramWeightEntries(weeks: UserWeek[]): PlanWeightEntry[] {
  if (!Array.isArray(weeks)) return [];
  const byName = new Map<string, PlanWeightEntry>();
  for (const week of weeks) {
    if (!week) continue;
    for (const session of week.sessions || []) {
      if (!session) continue;
      for (const block of session.blocks || []) {
        if (!block) continue;
        const name = String(block.exerciseName || '').trim();
        if (!name) continue;
        let maxSet = 0;
        for (const s of block.sets || []) {
          if (!s) continue;
          const w = calibrationKgWeight(s);
          if (w > maxSet) maxSet = w;
        }
        const existing = byName.get(name);
        if (!existing) {
          byName.set(name, {
            id: catalogIdByName(name) || undefined,
            name,
            muscle: String(block.muscle || '').trim() || '—',
            role: block.role === 'primary' ? 'primary' : 'accessory',
            referenceWeight: Math.round(maxSet * 10) / 10,
            actualWeight: null,
          });
        } else if (maxSet > existing.referenceWeight) {
          existing.referenceWeight = Math.round(maxSet * 10) / 10;
        }
      }
    }
  }
  return Array.from(byName.values()).sort((a, b) =>
    a.muscle === b.muscle
      ? a.role === b.role
        ? a.name.localeCompare(b.name)
        : a.role === 'primary'
          ? -1
          : 1
      : a.muscle.localeCompare(b.muscle),
  );
}

/**
 * Пересчитать веса всех недель от фактических значений.
 * Возвращает НОВЫЕ недели (вход не мутируется).
 */
export function recalibrateUserWeeksWeights(
  weeks: UserWeek[],
  entries: WeightActualEntry[],
): { weeks: UserWeek[]; applied: number; skipped: number; total: number } {
  const cloned: UserWeek[] = Array.isArray(weeks) ? structuredClone(weeks) : [];
  const actual = new Map<string, number>();
  if (Array.isArray(entries)) {
    for (const e of entries) {
      if (!e) continue;
      const name = String(e.name || '').trim();
      if (!name || e.actualWeight == null) continue;
      const val = Number(e.actualWeight);
      if (Number.isFinite(val) && val > 0) actual.set(name, val);
    }
  }

  // Глобальный справочный максимум каждого упражнения по ВСЕМ неделям — единый базис
  // (как в recalibratePlanWeights): прогрессия между неделями сохраняется.
  const globalRefMax = new Map<string, number>();
  for (const week of cloned) {
    if (!week) continue;
    for (const session of week.sessions || []) {
      if (!session) continue;
      for (const block of session.blocks || []) {
        if (!block) continue;
        const name = String(block.exerciseName || '').trim();
        if (!name) continue;
        let max = globalRefMax.get(name) || 0;
        for (const s of block.sets || []) {
          if (!s) continue;
          const w = calibrationKgWeight(s);
          if (w > max) max = w;
        }
        globalRefMax.set(name, max);
      }
    }
  }

  let applied = 0;
  let skipped = 0;
  let total = 0;
  for (const week of cloned) {
    if (!week) continue;
    for (const session of week.sessions || []) {
      if (!session) continue;
      for (const block of session.blocks || []) {
        if (!block) continue;
        const name = String(block.exerciseName || '').trim();
        if (!name) continue;
        total++;
        const target = actual.get(name);
        const refMax = globalRefMax.get(name) || 0;
        if (target == null || refMax <= 0) {
          skipped++;
          continue;
        }
        const ratio = target / refMax;
        let scaledAny = false;
        for (const s of block.sets || []) {
          if (!s) continue;
          const w = calibrationKgWeight(s);
          if (w > 0) {
            s.weight = Math.round(w * ratio * 10) / 10;
            scaledAny = true;
          }
        }
        for (const w of block.warmupSets || []) {
          if (w && Number.isFinite(w.load) && w.load > 0) {
            w.load = Math.round(w.load * ratio * 10) / 10;
            scaledAny = true;
          }
        }
        if (scaledAny) applied++;
        else skipped++;
      }
    }
  }

  return { weeks: cloned, applied, skipped, total };
}

/**
 * Верхние рабочие веса из дневника (последние 30 сессий, оценка по повторам).
 * Ключ — `exerciseName`/`name` в lower/trim. Даты сортируются старые→новые
 * (loadSessions отдаёт новые первыми), затем берутся 30 самых свежих.
 */
export function collectDiaryTopWeights(sessions: DiarySessionLike[]): Record<string, number> {
  const map: Record<string, number> = {};
  if (!Array.isArray(sessions)) return map;
  const ordered = sessions
    .map((s, i) => ({ s, i, d: String(s?.date || '') }))
    .sort((a, b) => {
      if (a.d && b.d && a.d !== b.d) return a.d.localeCompare(b.d);
      return a.i - b.i;
    })
    .map((x) => x.s);
  for (const s of ordered.slice(-30)) {
    if (!s) continue;
    for (const ex of s.exercises || []) {
      if (!ex) continue;
      const key = diaryKey(ex.exerciseName || ex.name);
      if (!key) continue;
      for (const st of ex.sets || []) {
        if (!st) continue;
        const w = Number(st.weightKg ?? 0);
        const r = Number(st.reps ?? 0);
        if (w > 0) {
          // Формула 1:1 с шагом «Веса» BB-авто (bb-step-weights.tsx).
          const estWork = r > 1 ? Math.round(w * (1 + r / 30) * 0.8 * 2) / 2 : Math.round(w * 2) / 2;
          const best = Math.max(w, estWork);
          if (best > (map[key] || 0)) map[key] = Math.round(best * 2) / 2;
        }
      }
    }
  }
  return map;
}

/**
 * Заполнить пустые `actualWeight` оценками из дневника (существующие значения не трогаются).
 * Возвращает новый массив записей.
 */
export function seedWeightsFromDiary(entries: PlanWeightEntry[], sessions: DiarySessionLike[]): PlanWeightEntry[] {
  if (!Array.isArray(entries)) return [];
  const map = collectDiaryTopWeights(sessions);
  return entries.map((e) => {
    if (!e) return e;
    const k = diaryKey(e.name);
    const dw = k ? map[k] : 0;
    if (dw > 0 && (e.actualWeight == null || e.actualWeight <= 0)) {
      return { ...e, actualWeight: dw };
    }
    return e;
  });
}
