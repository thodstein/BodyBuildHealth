/**
 * pl-goal-plan.engine.ts — цель по разряду из нормативов (P1-3).
 *
 * Никаких собственных порогов: целевой тотал берётся ТОЛЬКО из таблицы
 * `pl-norms.engine` (ФПР/IPF, WRPF) через федерацию/экипировку/пол/вес.
 * Если таблицы/категории/разряда нет — честно `null`/`note`, а не догадка.
 */
import {
  classifyTotal,
  findCategory,
  getNormTable,
  progressToNextRank,
  RANK_LABELS,
  RANK_ORDER,
  type Discipline,
  type RankKey,
  type Sex,
} from '../pl-norms.engine';
import { normsFedLabel, resolveNormsFederation, type PLGear } from './pl-norms-bridge.engine';
import { resolveCompetitionLifts } from './competition-attempts';

export interface PLRankGoalInput {
  /** 'ipf' | 'fpr' | 'wpc' | 'other' */
  fed: string;
  gear?: PLGear;
  sex: Sex;
  bodyWeight: number;
  plannedPm: Record<string, number>;
  /** Целевой разряд; если не задан — информационно показываем текущий/следующий. */
  targetRank?: RankKey | null;
  discipline?: Discipline;
}

export interface PLRankGoalLift {
  lift: 'squat' | 'bench' | 'deadlift';
  key: string;
  pm: number;
}

export interface PLRankGoalResult {
  ok: boolean;
  fedLabel: string;
  federationFound: boolean;
  tableFound: boolean;
  categoryLabel: string | null;
  total: number;
  lifts: PLRankGoalLift[];
  liftsFound: number;
  incomplete: boolean;
  targetRank: RankKey | null;
  targetLabel: string | null;
  targetTotal: number | null;
  /** targetTotal − total (положительное — сколько добрать, отрицательное — уже выше цели). */
  gapKg: number | null;
  reached: boolean | null;
  achievedRank: RankKey | null;
  achievedLabel: string;
  nextRank: RankKey | null;
  nextLabel: string;
  kgToNext: number;
  progressPct: number;
  note: string;
}

/** Ранги для UI-кнопок цели (без youth/elite — взрослые разряды ФПР/ВРПФ). */
export const PL_GOAL_RANK_OPTIONS: RankKey[] = ['iii', 'ii', 'i', 'kms', 'ms', 'msmk'];

export function evaluatePLRankGoal(input: PLRankGoalInput): PLRankGoalResult {
  const fedKey = String(input.fed ?? '')
    .trim()
    .toLowerCase();
  const federation = resolveNormsFederation(fedKey, input.gear ?? 'classic');
  const fedLabel = normsFedLabel(fedKey, input.gear ?? 'classic');
  const discipline: Discipline = input.discipline ?? 'total';
  if (discipline !== 'total') {
    const liftsRaw = resolveCompetitionLifts(input.plannedPm ?? {});
    return {
      ok: false,
      fedLabel,
      federationFound: Boolean(federation),
      tableFound: false,
      categoryLabel: null,
      total: Math.round(liftsRaw.reduce((s, l) => s + l.pm, 0) * 10) / 10,
      lifts: liftsRaw.map((l) => ({ lift: l.lift, key: l.key, pm: l.pm })),
      liftsFound: liftsRaw.length,
      incomplete: liftsRaw.length < 3,
      targetRank: input.targetRank ?? null,
      targetLabel: input.targetRank ? (RANK_LABELS[input.targetRank] ?? input.targetRank) : null,
      targetTotal: null,
      gapKg: null,
      reached: null,
      achievedRank: null,
      achievedLabel: '—',
      nextRank: null,
      nextLabel: '—',
      kgToNext: 0,
      progressPct: 0,
      note: 'Цель по разряду считается только для троеборья (total = присед + жим + тяга): таблицы отдельных дисциплин не смешиваем.',
    };
  }
  const liftsRaw = resolveCompetitionLifts(input.plannedPm ?? {});
  const lifts: PLRankGoalLift[] = liftsRaw.map((l) => ({ lift: l.lift, key: l.key, pm: l.pm }));
  const total = Math.round(lifts.reduce((s, l) => s + l.pm, 0) * 10) / 10;
  const targetRank = input.targetRank ?? null;
  const targetLabel = targetRank ? (RANK_LABELS[targetRank] ?? targetRank) : null;
  const base: PLRankGoalResult = {
    ok: false,
    fedLabel,
    federationFound: Boolean(federation),
    tableFound: false,
    categoryLabel: null,
    total,
    lifts,
    liftsFound: lifts.length,
    incomplete: lifts.length < 3,
    targetRank,
    targetLabel,
    targetTotal: null,
    gapKg: null,
    reached: null,
    achievedRank: null,
    achievedLabel: '—',
    nextRank: null,
    nextLabel: '—',
    kgToNext: 0,
    progressPct: 0,
    note: '',
  };
  if (lifts.length === 0 || total <= 0) {
    return { ...base, note: 'Заполните ПМ присед/жим/тяга — без них целевой тотал не считается.' };
  }
  if (lifts.length < 3) {
    return {
      ...base,
      note: `Тотал неполный: найдено ${lifts.length} из 3 движений — разряд/цель по неполной сумме не считаем. Заполните недостающие ПМ.`,
    };
  }
  if (!federation) {
    return {
      ...base,
      note: 'Для выбранной федерации таблицы нормативов в справочнике нет — сверяйтесь с официальной таблицей.',
    };
  }
  const table = getNormTable(federation, discipline, input.sex);
  if (!table) {
    return {
      ...base,
      note: `Для «${fedLabel}» таблицы по этому полу/дисциплине нет (например, женские таблицы WRPF) — разряд не считаем.`,
    };
  }
  const category = findCategory(table, input.bodyWeight);
  const cls = classifyTotal(table, input.bodyWeight, total);
  const targetTotal = targetRank != null ? (category.ranks[targetRank] ?? null) : null;
  const gapKg = targetTotal != null ? Math.round((targetTotal - total) * 10) / 10 : null;
  const progressed = progressToNextRank(cls, total);
  let note = `Таблица «${fedLabel}», ${category.label}.`;
  if (targetRank != null && targetTotal == null) {
    note += ` В категории ${category.label} порог разряда «${targetLabel}» в таблице отсутствует — цель не считаем.`;
  } else if (targetTotal != null) {
    note +=
      total >= targetTotal
        ? ` Цель «${targetLabel}» (${targetTotal} кг) уже достигнута по плановым ПМ.`
        : ` До «${targetLabel}» (${targetTotal} кг) не хватает ${Math.abs(gapKg ?? 0)} кг по плановым ПМ.`;
  }
  note += ' Сверяйте с официальной таблицей федерации на сезон.';
  return {
    ...base,
    ok: true,
    tableFound: true,
    categoryLabel: category.label,
    targetTotal,
    gapKg,
    reached: targetTotal != null ? total >= targetTotal : null,
    achievedRank: cls.achievedRank,
    achievedLabel: cls.achievedLabel,
    nextRank: cls.nextRank,
    nextLabel: cls.nextLabel,
    kgToNext: cls.kgToNext,
    progressPct: Math.round(progressed * 10) / 10,
    note,
  };
}

export { RANK_LABELS, RANK_ORDER };
