/**
 * arm-set-feedback.engine.ts — per-exercise контур «план ↔ факт» по подходам.
 *
 * Дополняет `arm-plan-feedback.engine.ts`: `armPlanCompliance` отвечает «сколько
 * сетов сделано по неделям», а здесь — «как выполнен каждый слот упражнения недели
 * относительно плановых сетов, repsRange и целевого RIR (ex.rir)».
 *
 * Чистый модуль: без Date.now/Math.random/localStorage/UI. Вход — план + сессии
 * дневника (`ArmDiarySessionFact[]`, та же форма, что у `armFactFeedback` /
 * `armPlanCompliance`). Неделя факта определяется так же, как в compliance:
 * календарное окно от `week1Iso` + 7×(week−1) дней; если `week1Iso` не передан,
 * используется явное числовое `week` у сессии факта либо однонедельный план.
 *
 * Факт RIR: `rir`, если задан (0 — валидный отказ; `rirMissing: true` — не вводили),
 * иначе `10 − rpe` при rpe 1..10 — проектный канон (core/rir-honesty; MethodsTab:
 * RIR = 10 − RPE; arm-finalize: RPE 5–6 ≈ RIR 3–4). RPE в `actualRpe` попадает
 * только из записанного `rpe` (не выдумывается из RIR).
 *
 * Подсказки — практика/эвристика, не медицинское назначение.
 */
import type { ArmDiarySessionFact, ArmDiarySetFact, ArmPlan } from './arm-types';
import { shiftIsoDate } from '../../core/local-date';
import { measuredSetRir } from '../../core/rir-honesty';

export type ArmSetFeedbackStatus = 'ahead' | 'on_track' | 'behind' | 'missed' | 'no_data';

export interface ArmSetFeedbackRow {
  week: number;
  exerciseName: string;
  muscle: string;
  plannedSets: number;
  doneSets: number;
  missedSets: number;
  /** Целевой RIR плана (`ex.rir`); null — в плане не задан числовой RIR. */
  targetRir: number | null;
  /** Средний записанный RPE рабочих сетов (если есть валидные 1..10). */
  actualRpe?: number;
  /** Средний фактический RIR рабочих сетов (`rir` или `10 − rpe`). */
  actualRir?: number;
  /** `actualRir − targetRir`: >0 — запас больше плана (легче), <0 — тяжелее плана. */
  deltaRir?: number;
  status: ArmSetFeedbackStatus;
  suggestion: string;
}

export interface ArmSetFeedbackOpts {
  /** Дата первой недели плана (YYYY-MM-DD) — как `week1Iso` в `armPlanCompliance`. */
  week1Iso?: string;
  /** Дата «сегодня» (YYYY-MM-DD): незавершённые недели (end > today) не судим. */
  todayIso?: string;
}

export interface ArmSetFeedbackInput {
  plan?: ArmPlan | null;
  facts?: ArmDiarySessionFact[] | null;
  /** Дублируют поля `opts` для удобства вызова. */
  week1Iso?: string;
  todayIso?: string;
  opts?: ArmSetFeedbackOpts | null;
}

const SUGGESTIONS = {
  ahead:
    'Запас больше плана на ≥1 RIR — можно повысить вес на следующий раз (шаг по стилю прогрессии), если все сеты у верхней границы повторов с RIR 1–2.',
  on_track: 'Подходы и RIR в целевом коридоре (±1 от плана) — продолжать по плану.',
  on_track_no_rir: 'Подходы выполнены; RIR/RPE не указан — оценка только по сетам, продолжать без вывода о тяжести.',
  behind:
    'Факт тяжелее плана (RIR ниже целевого на ≥1) или повторы ниже планового диапазона — оставить вес / повторить неделю, добавить RIR+1.',
  missed: 'Не все плановые сеты выполнены — добрать/снизить объём, проверить восстановление.',
  no_data: 'Нет данных дневника по упражнению за неделю — оценивать выполнение нельзя.',
} as const;

function normName(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Фактический RIR подхода из дневника или `null`, если оценки нет.
 *
 * Приоритет — явный `rir` (0 — валидный отказ, отсутствие поля ≠ 0; при
 * `rirMissing: true` поле игнорируется как заполнитель). Если `rir` нет —
 * выводим `10 − rpe` при rpe 1..10 (проектный канон RIR = 10 − RPE). RPE вне
 * 1..10 — мусор/заполнитель, а не измерение.
 */
export function armFactSetRir(set: ArmDiarySetFact | null | undefined): number | null {
  return measuredSetRir(set as any);
}

interface PlanExerciseGroup {
  week: number;
  exerciseName: string;
  muscle: string;
  plannedSets: number;
  targetRirWeighted: number;
  targetRirWeight: number;
  minReps: number;
  doneSets: number;
  failedReps: boolean;
  actualRirSum: number;
  actualRirN: number;
  actualRpeSum: number;
  actualRpeN: number;
}

interface WeekBucket {
  week: number;
  start?: string;
  end?: string;
  skipped: boolean;
  groups: PlanExerciseGroup[];
  byKey: Map<string, PlanExerciseGroup>;
  byId: Map<string, PlanExerciseGroup>;
}

function emptyGroup(week: number, name: string, muscle: string): PlanExerciseGroup {
  return {
    week,
    exerciseName: name,
    muscle,
    plannedSets: 0,
    targetRirWeighted: 0,
    targetRirWeight: 0,
    minReps: 0,
    doneSets: 0,
    failedReps: false,
    actualRirSum: 0,
    actualRirN: 0,
    actualRpeSum: 0,
    actualRpeN: 0,
  };
}

/**
 * Per-exercise разбор «план ↔ факт» по подходам за неделю.
 *
 * Строка = (неделя плана, упражнение; одинаковые упражнения внутри недели
 * сливаются). Плановые сетки — `ex.sets`; целевой RIR — `ex.rir` (при слиянии
 * дублей взвешен по сетам); `repsRange[0]` — нижняя граница повторов для
 * детекции «не добрал повторы». Факт — только рабочие сеты (без `isWarmup`)
 * упражнений плана, сматченных по `exerciseId` (приоритет) или нормализованному
 * имени; чужие упражнения игнорируются. Если `todayIso` передан, недели с
 * `end > todayIso` пропускаются (ещё не завершены).
 *
 * Статусы: `no_data` — по упражнению нет ни одного факт-сета за неделю;
 * `missed` — сделано меньше плановых сетов; `behind` — не добраны повторы или
 * фактический RIR ниже целевого на ≥1; `ahead` — все сеты сделаны и RIR выше
 * целевого на ≥1; `on_track` — всё остальное (включая отсутствие RIR/RPE при
 * выполненных сетах, без выдумывания тяжести).
 */
export function armSetFeedbackFromFacts(input: ArmSetFeedbackInput | null | undefined): ArmSetFeedbackRow[] {
  const plan = input?.plan;
  const weeks = plan && Array.isArray(plan.weeks) ? plan.weeks : [];
  if (!plan || weeks.length === 0) return [];

  const week1Raw = String(input?.week1Iso ?? input?.opts?.week1Iso ?? '');
  const week1Valid = /^\d{4}-\d{2}-\d{2}$/.test(week1Raw);
  const todayRaw = String(input?.todayIso ?? input?.opts?.todayIso ?? '');
  const today = /^\d{4}-\d{2}-\d{2}$/.test(todayRaw) ? todayRaw : '';

  const buckets: WeekBucket[] = [];
  const bucketByWeek = new Map<number, WeekBucket>();
  for (let i = 0; i < weeks.length; i++) {
    const wk: any = weeks[i];
    if (!wk) continue;
    const wkNumberRaw = wk.week;
    const week = wkNumberRaw != null && Number.isFinite(Number(wkNumberRaw)) ? Number(wkNumberRaw) : i + 1;
    const start = week1Valid ? shiftIsoDate(week1Raw, (week - 1) * 7) : undefined;
    const end = start !== undefined ? shiftIsoDate(start, 6) : undefined;
    const skipped = !!today && end !== undefined && end > today;
    const bucket: WeekBucket = {
      week,
      start,
      end,
      skipped,
      groups: [],
      byKey: new Map(),
      byId: new Map(),
    };
    buckets.push(bucket);
    if (!bucketByWeek.has(week)) bucketByWeek.set(week, bucket);

    for (const sess of Array.isArray(wk.sessions) ? wk.sessions : []) {
      for (const ex of Array.isArray(sess?.exercises) ? sess.exercises : []) {
        if (!ex) continue;
        const plannedRaw = Number(ex.sets);
        const plannedSets = Number.isFinite(plannedRaw) && plannedRaw > 0 ? plannedRaw : 0;
        if (plannedSets <= 0) continue;
        const nameNorm = normName(ex.name ?? ex.exerciseName);
        const idNorm = ex.exerciseId ? String(ex.exerciseId).trim().toLowerCase() : '';
        const key = nameNorm || (idNorm ? `id:${idNorm}` : '');
        if (!key) continue;
        let g = bucket.byKey.get(key);
        if (!g) {
          g = emptyGroup(
            week,
            String(ex.name || ex.exerciseName || ex.exerciseId || ''),
            String(ex.muscle || '').toLowerCase(),
          );
          bucket.groups.push(g);
          bucket.byKey.set(key, g);
        }
        g.plannedSets += plannedSets;
        if (idNorm) bucket.byId.set(idNorm, g);
        const rr = Array.isArray(ex.repsRange) ? ex.repsRange : [];
        const lowerReps = Number(rr[0]);
        if (Number.isFinite(lowerReps) && lowerReps > 0 && (g.minReps <= 0 || lowerReps < g.minReps)) {
          g.minReps = lowerReps;
        }
        const rawRir = ex.rir;
        if (rawRir !== null && rawRir !== undefined && rawRir !== '') {
          const targetRir = Number(rawRir);
          if (Number.isFinite(targetRir) && targetRir >= 0 && targetRir <= 10) {
            g.targetRirWeighted += targetRir * plannedSets;
            g.targetRirWeight += plannedSets;
          }
        }
      }
    }
  }

  const uniqueWeeks = new Set(buckets.map((b) => b.week));
  const singleWeek = uniqueWeeks.size === 1 ? buckets[0].week : null;
  const rawFacts = input?.facts;
  const facts = Array.isArray(rawFacts) ? rawFacts : [];

  for (const sess of facts) {
    if (!sess || typeof sess !== 'object') continue;
    let bucket: WeekBucket | undefined;
    const explicitWeek = Number((sess as any).week);
    if (Number.isFinite(explicitWeek) && bucketByWeek.has(explicitWeek)) {
      bucket = bucketByWeek.get(explicitWeek);
    } else {
      const date = typeof sess.date === 'string' ? sess.date : '';
      if (week1Valid && date) {
        bucket = buckets.find((b) => b.start !== undefined && b.end !== undefined && date >= b.start && date <= b.end);
      } else if (singleWeek !== null) {
        bucket = bucketByWeek.get(singleWeek);
      }
    }
    if (!bucket || bucket.skipped) continue;

    for (const ex of Array.isArray(sess.exercises) ? sess.exercises : []) {
      if (!ex) continue;
      const idNorm = ex.exerciseId ? String(ex.exerciseId).trim().toLowerCase() : '';
      const nameNorm = normName(ex.exerciseName ?? ex.name);
      const g = (idNorm && bucket.byId.get(idNorm)) || (nameNorm && bucket.byKey.get(nameNorm)) || null;
      if (!g) continue;
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      for (const st of sets) {
        if (!st || (st as any).isWarmup === true) continue;
        g.doneSets += 1;
        const rir = armFactSetRir(st);
        if (rir !== null) {
          g.actualRirSum += rir;
          g.actualRirN += 1;
        }
        const rawRpe = (st as any).rpe;
        if (rawRpe !== null && rawRpe !== undefined && (rawRpe as unknown) !== '') {
          const rpe = Number(rawRpe);
          if (Number.isFinite(rpe) && rpe >= 1 && rpe <= 10) {
            g.actualRpeSum += rpe;
            g.actualRpeN += 1;
          }
        }
        const reps = Number((st as any).reps);
        if (g.minReps > 0 && Number.isFinite(reps) && reps > 0 && reps < g.minReps) g.failedReps = true;
      }
    }
  }

  const rows: ArmSetFeedbackRow[] = [];
  for (const bucket of buckets) {
    if (bucket.skipped) continue;
    for (const g of bucket.groups) {
      const targetRir = g.targetRirWeight > 0 ? round2(g.targetRirWeighted / g.targetRirWeight) : null;
      const actualRir = g.actualRirN > 0 ? round2(g.actualRirSum / g.actualRirN) : undefined;
      const actualRpe = g.actualRpeN > 0 ? round2(g.actualRpeSum / g.actualRpeN) : undefined;
      const deltaRir = targetRir !== null && actualRir !== undefined ? round2(actualRir - targetRir) : undefined;
      const doneSets = g.doneSets;
      const missedSets = Math.max(0, g.plannedSets - doneSets);

      let status: ArmSetFeedbackStatus;
      let suggestion: string;
      if (doneSets <= 0) {
        status = 'no_data';
        suggestion = SUGGESTIONS.no_data;
      } else if (doneSets < g.plannedSets) {
        status = 'missed';
        suggestion = SUGGESTIONS.missed;
      } else if (g.failedReps || (deltaRir !== undefined && deltaRir <= -1)) {
        status = 'behind';
        suggestion = SUGGESTIONS.behind;
      } else if (deltaRir !== undefined && deltaRir >= 1) {
        status = 'ahead';
        suggestion = SUGGESTIONS.ahead;
      } else {
        status = 'on_track';
        suggestion = actualRir !== undefined ? SUGGESTIONS.on_track : SUGGESTIONS.on_track_no_rir;
      }

      const row: ArmSetFeedbackRow = {
        week: bucket.week,
        exerciseName: g.exerciseName,
        muscle: g.muscle,
        plannedSets: g.plannedSets,
        doneSets,
        missedSets,
        targetRir,
        status,
        suggestion,
      };
      if (actualRpe !== undefined) row.actualRpe = actualRpe;
      if (actualRir !== undefined) row.actualRir = actualRir;
      if (deltaRir !== undefined) row.deltaRir = deltaRir;
      rows.push(row);
    }
  }
  return rows;
}

/**
 * Агрегированные строки-сводки по строкам `armSetFeedbackFromFacts`.
 * Детерминированно, безопасно для пустого массива.
 */
export function armSetFeedbackSummary(rows: ArmSetFeedbackRow[] | null | undefined): string[] {
  const list = Array.isArray(rows) ? rows.filter((r): r is ArmSetFeedbackRow => !!r) : [];
  if (list.length === 0) return ['Нет строк «план ↔ факт» по упражнениям — сравнение подходов недоступно.'];
  let planned = 0;
  let done = 0;
  let missed = 0;
  const counts: Record<ArmSetFeedbackStatus, number> = {
    ahead: 0,
    on_track: 0,
    behind: 0,
    missed: 0,
    no_data: 0,
  };
  for (const r of list) {
    planned += Math.max(0, Number(r.plannedSets) || 0);
    done += Math.max(0, Number(r.doneSets) || 0);
    missed += Math.max(0, Number(r.missedSets) || 0);
    if (Object.prototype.hasOwnProperty.call(counts, r.status)) counts[r.status] += 1;
  }
  const pct = planned > 0 ? Math.max(0, Math.min(100, Math.round((done / planned) * 100))) : 0;
  return [
    `Подходы: выполнено ${done}/${planned} (${pct}%) · недобор ${missed} сетов.`,
    `Статусы: ahead ${counts.ahead} · on_track ${counts.on_track} · behind ${counts.behind} · missed ${counts.missed} · no_data ${counts.no_data}.`,
  ];
}
