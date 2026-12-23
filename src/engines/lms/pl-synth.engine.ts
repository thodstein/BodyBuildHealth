/**
 * pl-synth.engine.ts — второй путь автогенерации ПЛ-авто: «синтез из реальных блоков».
 *
 * Контракт: docs/PL-AUTO-SECOND-PATH-ANALYSIS-2026-12-21.md (§3).
 * Никаких выдуманных процентов/повторов: план собирается из реальных недель/дней
 * `LMS_CYCLES`; веса считаются существующим `buildLMSPlan`/`workWeight`, тапер и
 * неделя соревнований добавляются каноническим `appendPLTaperWeeks`.
 *
 * Детерминизм: без Math.random/Date.now, tie-break по id блока/цикла.
 */
import type {
  SRCycleMeta,
  SRCycleTemplate,
  SRDaySpec,
  SRDirection,
  SRExerciseSpec,
  SRLevel,
  SRPeriod,
} from '../../data/lms-cycles/lms-types';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import type { Exercise } from '../../core/types';
import { derivePattern } from '../movement-pattern';
import type { PLSynthInput, PLSynthMeetInput } from './pl-synth-types';
import type {
  PLSourceBlock,
  PLSourceIndex,
  PLSynthBlockRef,
  PLSynthCalendar,
  PLSynthCandidate,
  PLSynthProvenance,
  PLSynthResult,
  PLSynthSubstitution,
  PLSynthWeekProvenance,
} from './pl-synth-types';
import {
  getPLSourceIndex,
  getPLSourceBucketStats,
  plSynthLevelBand,
  resolvePLSourceExercise,
} from './pl-source-index.engine';
import { plLevelRank } from './lms-selector.engine';
import { speedOrientationOf } from '../../data/lms-cycles/lms-speed-index';
import { appendPLTaperWeeks, buildLMSPlan, type LMSBuildOutput } from './lms-builder.engine';
import { checkTonnageGate } from './pl-tonnage-gate.engine';
import { ruAdjCount, RU_ADJ_REAL, RU_BLOCKS } from '../ru-plural';

export const PL_SYNTH_MAX_SOURCE_PCT = 1.3;
export const PL_MINUTES_ESTIMATE = {
  formula: 'оценка: Σ(подходы × (повторы×3с + 45с отдыха)) / 60 + 8 мин разминки',
  secPerRep: 3,
  restSecPerSet: 45,
  warmupMin: 8,
} as const;

const MAX_TRAINING_WEEKS = 104;

function normName(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

function numOr(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clampInt(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = Math.round(numOr(v, fallback));
  return Math.max(lo, Math.min(hi, n));
}

function normalizeGoal(goal: PLSynthInput['goal']): string {
  const g = String(goal || '').toLowerCase();
  if (g === 'strength' || g === 'endurance' || g === 'peak' || g === 'mixed' || g === 'speed') return g;
  if (g === 'mass') return 'mixed';
  return 'strength';
}

function goalToPeriod(goal: string): SRPeriod {
  switch (goal) {
    case 'endurance':
      return 'endurance';
    case 'peak':
      return 'peak';
    case 'mixed':
      return 'mixed';
    default:
      return 'strength';
  }
}

function periodOrder(period: string): number {
  switch (period) {
    case 'endurance':
      return 0;
    case 'mixed':
      return 1;
    case 'strength':
      return 2;
    case 'peak':
      return 3;
    default:
      return 2;
  }
}

function preferredPeriods(goal: string): string[] {
  switch (goal) {
    case 'endurance':
      return ['endurance', 'mixed'];
    case 'peak':
      return ['peak', 'strength', 'mixed'];
    case 'mixed':
      return ['mixed', 'strength', 'endurance'];
    case 'speed':
      return ['mixed', 'strength', 'endurance', 'peak'];
    default:
      return ['strength', 'mixed', 'peak'];
  }
}

function cloneDay(day: SRDaySpec): SRDaySpec {
  return {
    ...day,
    exercises: (day.exercises ?? []).map((e) => ({
      ...e,
      sets: (e.sets ?? []).map((s) => ({ ...s })),
    })),
  };
}

function cloneWeek(layout: SRDaySpec[]): SRDaySpec[] {
  return (layout ?? []).map(cloneDay);
}

function zeroCost(): number[] {
  return [0, 0, 0, 0, 0, 0];
}

function addCost(a: number[], b: number[]): number[] {
  const len = Math.max(a.length, b.length);
  return Array.from({ length: len }, (_, i) => Math.round(((a[i] ?? 0) + (b[i] ?? 0)) * 1e6) / 1e6);
}

function compareTuples(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (Math.abs(d) > 1e-9) return d < 0 ? -1 : 1;
  }
  return 0;
}

const EQUIPMENT_ALIASES: Record<string, string[]> = {
  barbell: ['barbell', 'штанга', 'гриф', 'штанга/гриф'],
  dumbbell: ['dumbbell', 'гантель', 'гантели', 'гантел'],
  machine: ['machine', 'тренажер', 'тренажёр'],
  cable: ['cable', 'блок', 'кроссовер'],
  bodyweight: ['bodyweight', 'собственный вес', 'вес тела', 'своё тело', 'свое тело'],
  kettlebell: ['kettlebell', 'гиря'],
  bands: ['bands', 'резина', 'резинка', 'эспандер'],
};

function equipmentAllowed(equipment: string, allowed: Set<string> | null): boolean {
  if (!allowed) return true;
  const eq = String(equipment || '')
    .toLowerCase()
    .trim();
  if (!eq) return true; // неизвестное оборудование не блокируем, но synth добавит warning
  if (eq === 'bodyweight' || eq === 'other' || eq === 'none') return true;
  if (
    allowed.has('all') ||
    allowed.has('full_gym') ||
    allowed.has('полный зал') ||
    allowed.has('gym') ||
    allowed.has('зал')
  ) {
    return true;
  }
  if (allowed.has(eq)) return true;
  return (EQUIPMENT_ALIASES[eq] ?? []).some((alias) => allowed.has(normName(alias)));
}

interface ConstraintContext {
  equipment: Set<string> | null;
  blocked: Set<string>;
  banned: Set<string>;
}

function makeConstraintContext(input: PLSynthInput): ConstraintContext {
  const equipment =
    input.equipment && input.equipment.length > 0
      ? new Set(input.equipment.map((e) => normName(e)).filter(Boolean))
      : null;
  const blocked = new Set((input.blockedPatterns ?? []).map(normName).filter(Boolean));
  const banned = new Set((input.bannedExercises ?? []).map(normName).filter(Boolean));
  return { equipment, blocked, banned };
}

function exerciseIsBanned(name: string, cat: Exercise | null, ctx: ConstraintContext): boolean {
  if (ctx.banned.size === 0) return false;
  const n = normName(name);
  if (ctx.banned.has(n)) return true;
  if (cat) {
    if (ctx.banned.has(normName(cat.id)) || ctx.banned.has(normName(cat.name))) return true;
  }
  return false;
}

function exercisePattern(cat: Exercise): string {
  return normName(String(cat.movementPattern || derivePattern(cat) || ''));
}

function findSubstitute(original: SRExerciseSpec, cat: Exercise, ctx: ConstraintContext): Exercise | null {
  const originalPattern = exercisePattern(cat);
  if (ctx.blocked.has(originalPattern)) return null; // запрещённый паттерн — не подменяем молча
  const candidates = EXERCISE_CATALOG.filter((candidate) => {
    if (candidate.id === cat.id) return false;
    if (normName(candidate.name) === normName(original.name)) return false;
    if (!equipmentAllowed(String(candidate.equipment || ''), ctx.equipment)) return false;
    if (exerciseIsBanned(candidate.name, candidate, ctx)) return false;
    const pat = exercisePattern(candidate);
    if (pat && ctx.blocked.has(pat)) return false;
    const sameSub =
      !!candidate.substitutionGroup && !!cat.substitutionGroup && candidate.substitutionGroup === cat.substitutionGroup;
    const samePattern =
      (!!candidate.movementPattern && candidate.movementPattern === cat.movementPattern) ||
      (!!pat && pat === originalPattern && !!originalPattern);
    if (!sameSub && !samePattern) return false;
    if (cat.type && candidate.type && cat.type !== candidate.type) return false;
    return true;
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const sa = a.substitutionGroup === cat.substitutionGroup ? 0 : 1;
    const sb = b.substitutionGroup === cat.substitutionGroup ? 0 : 1;
    if (sa !== sb) return sa - sb;
    const pa = a.movementPattern === cat.movementPattern ? 0 : 1;
    const pb = b.movementPattern === cat.movementPattern ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.id.localeCompare(b.id);
  });
  return candidates[0] ?? null;
}

interface ResolvedWeek {
  layout: SRDaySpec[];
  substitutions: PLSynthSubstitution[];
  warnings: string[];
  reasons: string[];
}

function resolveWeekConstraints(layout: SRDaySpec[], ctx: ConstraintContext): ResolvedWeek {
  const warnings: string[] = [];
  const reasons: string[] = [];
  const substitutions: PLSynthSubstitution[] = [];
  const newLayout: SRDaySpec[] = (layout ?? []).map((day) => {
    const exercises: SRExerciseSpec[] = [];
    for (const exercise of day.exercises ?? []) {
      const rawName = exercise.name;
      const cat = resolvePLSourceExercise(rawName);
      if (!cat) {
        if (exerciseIsBanned(rawName, null, ctx)) {
          reasons.push(`упражнение «${rawName}» в списке запрещённых`);
          continue;
        }
        const isPseudo = /^(отдых|тест\s*:)/i.test(rawName.trim());
        const equipmentRestricted =
          ctx.equipment != null &&
          !ctx.equipment.has('all') &&
          !ctx.equipment.has('full_gym') &&
          !ctx.equipment.has('полный зал') &&
          !ctx.equipment.has('gym') &&
          !ctx.equipment.has('зал');
        // Нерезолвленное имя нельзя проверить по каталогу: при активных жёстких
        // ограничениях (ортопедия/запреты/оборудование) не пропускаем его молча.
        if (!isPseudo && (ctx.blocked.size > 0 || ctx.banned.size > 0 || equipmentRestricted)) {
          reasons.push(
            `упражнение «${rawName}» не найдено в каталоге — нельзя проверить активные ограничения оборудования/паттернов/запретов`,
          );
          continue;
        }
        // Без ограничений нерезолвленное имя не блокируем — честный warning.
        if (!isPseudo) warnings.push(`упражнение «${rawName}» не найдено в каталоге — ограничения не проверены`);
        exercises.push({ ...exercise, sets: (exercise.sets ?? []).map((s) => ({ ...s })) });
        continue;
      }
      if (exerciseIsBanned(rawName, cat, ctx)) {
        reasons.push(`упражнение «${rawName}» в списке запрещённых`);
        continue;
      }
      const pattern = exercisePattern(cat);
      if (pattern && ctx.blocked.has(pattern)) {
        reasons.push(`запрещённый паттерн «${pattern}» в упражнении «${rawName}»`);
        continue;
      }
      const eq = String(cat.equipment || '').toLowerCase();
      if (eq && !equipmentAllowed(eq, ctx.equipment)) {
        const sub = findSubstitute(exercise, cat, ctx);
        if (!sub) {
          reasons.push(`нет оборудования «${eq}» для «${rawName}» и нет канонической замены в каталоге`);
          continue;
        }
        substitutions.push({
          from: rawName,
          to: sub.name,
          catalogId: sub.id,
          reason: `оборудование ${eq} недоступно → замена ${sub.id} (${sub.substitutionGroup ?? sub.movementPattern ?? 'тот же паттерн'})`,
        });
        exercises.push({
          ...exercise,
          name: sub.name,
          sets: (exercise.sets ?? []).map((s) => ({ ...s })),
        });
        continue;
      }
      exercises.push({ ...exercise, sets: (exercise.sets ?? []).map((s) => ({ ...s })) });
    }
    return { ...day, exercises };
  });
  return { layout: newLayout, substitutions, warnings: [...new Set(warnings)], reasons: [...new Set(reasons)] };
}

interface ScoredBlock {
  block: PLSourceBlock;
  cost: number[];
  weeks: SRDaySpec[][];
  weekSubstitutions: PLSynthSubstitution[][];
  weekWarnings: string[];
  reasons: string[];
  substitutions: PLSynthSubstitution[];
}

function scoreBlock(block: PLSourceBlock, input: PLSynthInput, index: PLSourceIndex, goal: string): number[] {
  const pref = preferredPeriods(goal);
  let periodCost = pref.includes(block.period) ? 0 : 1;
  if (goal === 'speed' && speedOrientationOf(block.template).length > 0 && periodCost !== 0) periodCost = 0;
  let daysCost = 0;
  if (input.daysPerWeek != null) daysCost = block.sessionsPerWeek === input.daysPerWeek ? 0 : 1;
  let levelCost = 0;
  if (block.level !== input.level) {
    levelCost = plSynthLevelBand(block.level) === plSynthLevelBand(input.level) ? 1 : 2;
  }
  const bucket = getPLSourceBucketStats(index, block.period, input.daysPerWeek);
  let metricCost = 0;
  if (bucket && bucket.count > 0) {
    const dSets = Math.max(1, bucket.sets.p50);
    const dPct = Math.max(0.05, bucket.avgPct.p50);
    metricCost += Math.abs(block.metrics.setsPerWeek - bucket.sets.p50) / dSets;
    metricCost += Math.abs(block.metrics.avgPct - bucket.avgPct.p50) / dPct;
  }
  metricCost = Math.round(metricCost * 1e6) / 1e6;
  return [periodCost, daysCost, levelCost, 0, metricCost, 0];
}

function resolveBlockForInput(
  block: PLSourceBlock,
  input: PLSynthInput,
  ctx: ConstraintContext,
  cache: Map<string, ScoredBlock>,
  goal: string,
): ScoredBlock {
  const cached = cache.get(block.id);
  if (cached) return cached;
  const reasons: string[] = [];
  const warnings: string[] = [];
  const substitutions: PLSynthSubstitution[] = [];
  const weekSubstitutions: PLSynthSubstitution[][] = [];
  const transformedWeeks: SRDaySpec[][] = [];
  let daysCost = 0;
  if (input.daysPerWeek != null) {
    if (block.sessionsPerWeek > input.daysPerWeek) {
      reasons.push(`нужно ${block.sessionsPerWeek} дн/нед, доступно ${input.daysPerWeek}`);
    } else {
      daysCost = block.sessionsPerWeek === input.daysPerWeek ? 0 : 1;
    }
  }
  if (reasons.length === 0) {
    for (const snapshot of block.weekSnapshots) {
      const layout = snapshot.layout ?? [];
      if (input.daysPerWeek != null && layout.length > input.daysPerWeek) {
        reasons.push(`неделя ${snapshot.weekNumber}: ${layout.length} дн > ${input.daysPerWeek}`);
        break;
      }
      const resolved = resolveWeekConstraints(layout, ctx);
      if (resolved.reasons.length > 0) {
        reasons.push(`нед ${snapshot.weekNumber}: ${resolved.reasons.join('; ')}`);
      }
      warnings.push(...resolved.warnings);
      substitutions.push(...resolved.substitutions);
      weekSubstitutions.push(dedupeSubstitutions(resolved.substitutions));
      transformedWeeks.push(resolved.layout);
    }
  }
  const uniqueSubs = dedupeSubstitutions(substitutions);
  const baseCost = scoreBlock(block, input, getPLSourceIndex(), goal);
  const limitMin =
    input.minutesPerSession != null &&
    Number.isFinite(Number(input.minutesPerSession)) &&
    Number(input.minutesPerSession) > 0
      ? Number(input.minutesPerSession)
      : null;
  const durationPenalty =
    limitMin != null &&
    block.weekSnapshots.some((w) =>
      (Array.isArray(w.layout) ? w.layout : []).some((day) => estimateMinutes([day]) > limitMin),
    )
      ? 0.5
      : 0;
  const cost = [
    baseCost[0],
    reasons.length ? 99 : daysCost,
    baseCost[2],
    uniqueSubs.length,
    baseCost[4] + durationPenalty,
    1,
  ];
  const scored: ScoredBlock = {
    block,
    cost,
    weeks: transformedWeeks,
    weekSubstitutions,
    weekWarnings: [...new Set(warnings)].sort(),
    reasons: [...new Set(reasons)],
    substitutions: uniqueSubs,
  };
  cache.set(block.id, scored);
  return scored;
}

function dedupeSubstitutions(list: PLSynthSubstitution[]): PLSynthSubstitution[] {
  const seen = new Map<string, PLSynthSubstitution>();
  for (const s of list) {
    const key = `${s.from}|${s.to}`;
    if (!seen.has(key)) seen.set(key, s);
  }
  return [...seen.values()].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

function buildTemplateFromWeeks(
  weeks: SRDaySpec[][],
  input: PLSynthInput,
  goal: string,
  mode: 'compose' | 'synthesize',
  titleSuffix: string,
  rationale: string,
  idSuffix: string,
): SRCycleTemplate {
  const total = weeks.length;
  const meta: SRCycleMeta = {
    id: `pl-synth:${goal}:${mode}:${idSuffix}`,
    title: `Синтез ПЛ (${titleSuffix})`,
    direction: (input.direction as SRDirection | undefined) || 'powerlifting',
    level: input.level as SRLevel,
    period: goalToPeriod(goal),
    sessionsPerWeek: input.daysPerWeek ?? Math.max(1, ...weeks.map((w) => (w ?? []).length), 1),
    weeks: total,
    correctionPct: 0,
    sourceWeeks: false,
    description: rationale,
    howItWorks:
      'Собрано из реальных недель/дней каталога СРЦ (pl-synth). Проценты/повторы/подходы взяты из источника; веса считаются ПМ × %ПМ.',
    conditions: [
      'Любая замена упражнения — только из каталога по substitutionGroup/паттерну и с провенансом.',
      'Если подходящих реальных блоков нет — сборка блокируется, а не подменяется произвольным циклом.',
    ],
    tags: ['pl-synth', mode, goal],
  };
  const week1 = weeks[0] ?? [];
  return { meta, week1, weeks };
}

function makeCalendar(input: PLSynthInput): {
  calendar: PLSynthCalendar;
  reasons: string[];
  targetTrainingWeeks: number;
} {
  const meet = input.meet ?? null;
  const reasons: string[] = [];
  const skippedWeeks = clampInt(input.skippedWeeks, 0, 51, 0);
  if (meet && Number.isFinite(Number(meet.weeksToStart)) && Number(meet.weeksToStart) >= 1) {
    const rawMeetWeek = Math.round(Number(meet.weeksToStart));
    const meetWeek = rawMeetWeek - skippedWeeks;
    if (meetWeek < 1) {
      reasons.push(`пропущено ${skippedWeeks} нед — старт на неделе ${rawMeetWeek} уже вне горизонта`);
      return {
        calendar: {
          trainingWeeks: 0,
          taperWeeks: 0,
          mockWeeks: 0,
          meetWeek,
          postMeet: false,
          totalWeeks: 0,
          skippedWeeks,
        },
        reasons,
        targetTrainingWeeks: 0,
      };
    }
    const taperWeeks = clampInt(meet.taperWeeks, 1, 4, 2);
    const mockWeeks = meet.mockMeet ? 1 : 0;
    const postMeet = meet.postMeet === true;
    const trainingWeeks = meetWeek - 1 - taperWeeks - mockWeeks;
    if (trainingWeeks < 1) {
      reasons.push(
        `до старта ${meetWeek} нед${skippedWeeks ? ` (после пропуска ${skippedWeeks} нед)` : ''}: после тапера ${taperWeeks}${mockWeeks ? ' и mock' : ''} не остаётся тренировочных недель — объём не догоняем`,
      );
    }
    const totalWeeks = trainingWeeks + taperWeeks + mockWeeks + 1 + (postMeet ? 1 : 0);
    return {
      calendar: {
        trainingWeeks: Math.max(0, trainingWeeks),
        taperWeeks,
        mockWeeks,
        meetWeek,
        postMeet,
        totalWeeks: Math.max(0, totalWeeks),
        skippedWeeks,
      },
      reasons,
      targetTrainingWeeks: Math.max(0, trainingWeeks),
    };
  }
  const weeksRaw = input.weeks != null ? Number(input.weeks) : NaN;
  const rawWeeks = Number.isFinite(weeksRaw) ? clampInt(weeksRaw, 1, MAX_TRAINING_WEEKS, 1) : 0;
  const trainingWeeks = rawWeeks - skippedWeeks;
  if (trainingWeeks < 1) {
    reasons.push(
      Number.isFinite(weeksRaw)
        ? `пропущено ${skippedWeeks} нед при плане ${rawWeeks} нед — тренировочных недель не остаётся (объём не догоняем)`
        : 'не задана длина плана (`weeks`) и нет даты старта (`meet.weeksToStart`)',
    );
  }
  return {
    calendar: {
      trainingWeeks: Math.max(0, trainingWeeks),
      taperWeeks: 0,
      mockWeeks: 0,
      postMeet: false,
      totalWeeks: Math.max(0, trainingWeeks),
      skippedWeeks,
    },
    reasons,
    targetTrainingWeeks: Math.max(0, trainingWeeks),
  };
}

function meetWeeksFromInput(meet: PLSynthMeetInput | null | undefined): PLSynthMeetInput | null {
  if (!meet) return null;
  const w = Number(meet.weeksToStart);
  if (!Number.isFinite(w) || w < 1) return null;
  return meet;
}

function candidatesForResponse(eligible: ScoredBlock[], limit = 12): PLSynthCandidate[] {
  return [...eligible]
    .sort((a, b) => compareTuples(a.cost, b.cost) || a.block.id.localeCompare(b.block.id))
    .slice(0, limit)
    .map((c) => ({
      kind: 'block' as const,
      cycleId: c.block.cycleId,
      title: c.block.cycleTitle,
      weeks: c.block.weeks,
      period: c.block.period,
      level: c.block.level,
      sessionsPerWeek: c.block.sessionsPerWeek,
      cost: c.cost,
      reason:
        c.reasons.length > 0
          ? `недоступен: ${c.reasons.join('; ')}`
          : `блок ${c.block.weeks} нед; период ${c.block.period}; уровень ${c.block.level}; ${c.block.sessionsPerWeek} дн/нед${c.substitutions.length ? `; замен: ${c.substitutions.length}` : ''}`,
    }));
}

interface ComposeSeq {
  blocks: ScoredBlock[];
  cost: number[];
  ids: string[];
}

function compareSeq(a: ComposeSeq, b: ComposeSeq): number {
  const c = compareTuples(a.cost, b.cost);
  if (c !== 0) return c;
  const ia = a.blocks.map((x) => x.block.id);
  const ib = b.blocks.map((x) => x.block.id);
  const len = Math.max(ia.length, ib.length);
  for (let i = 0; i < len; i++) {
    const d = (ia[i] ?? '').localeCompare(ib[i] ?? '');
    if (d !== 0) return d;
  }
  return 0;
}

function composeBlocks(eligible: ScoredBlock[], targetWeeks: number, maxBlocks: number): ComposeSeq | null {
  if (targetWeeks < 1) return null;
  const sorted = [...eligible].sort((a, b) => compareTuples(a.cost, b.cost) || a.block.id.localeCompare(b.block.id));
  const usable = sorted.filter((c) => c.reasons.length === 0 && c.block.weeks > 0 && c.block.weeks <= targetWeeks);
  const memo = new Map<string, ComposeSeq | null>();
  const solve = (remaining: number, minOrder: number, slots: number): ComposeSeq | null => {
    if (remaining === 0) return { blocks: [], cost: zeroCost(), ids: [] };
    if (slots <= 0) return null;
    const key = `${remaining}|${minOrder}|${slots}`;
    if (memo.has(key)) return memo.get(key) ?? null;
    let best: ComposeSeq | null = null;
    for (const candidate of usable) {
      const order = periodOrder(candidate.block.period);
      if (order < minOrder) continue;
      if (candidate.block.weeks > remaining) continue;
      const rest = solve(remaining - candidate.block.weeks, order, slots - 1);
      if (!rest) continue;
      const cost = addCost(candidate.cost, rest.cost);
      const seq: ComposeSeq = {
        blocks: [candidate, ...rest.blocks],
        cost,
        ids: [candidate.block.id, ...rest.ids],
      };
      if (!best || compareSeq(seq, best) < 0) best = seq;
    }
    memo.set(key, best);
    return best;
  };
  return solve(Math.round(targetWeeks), 0, maxBlocks);
}

function combinations(n: number, k: number): number[][] {
  if (k <= 0) return [[]];
  if (k >= n) return [Array.from({ length: n }, (_, i) => i)];
  const out: number[][] = [];
  const cur: number[] = [];
  const rec = (start: number): void => {
    if (cur.length === k) {
      out.push([...cur]);
      return;
    }
    const need = k - cur.length;
    for (let i = start; i <= n - need; i++) {
      cur.push(i);
      rec(i + 1);
      cur.pop();
    }
  };
  rec(0);
  return out;
}

function weekMainLiftCoverage(layout: SRDaySpec[]): { coverage: number; mainSets: number; sets: number } {
  let squat = 0;
  let bench = 0;
  let dead = 0;
  let sets = 0;
  for (const day of layout) {
    for (const ex of day.exercises ?? []) {
      if (!ex.name || /^(отдых|тест\s*:)/i.test(ex.name.trim())) continue;
      const lift = detectLiftLite(ex.name, ex.group);
      for (const s of ex.sets ?? []) {
        const cnt = numOr(s.sets, 0);
        sets += cnt;
        if (lift === 'squat') squat += cnt;
        else if (lift === 'bench') bench += cnt;
        else if (lift === 'dead') dead += cnt;
      }
    }
  }
  const coverage = [squat, bench, dead].filter((v) => v > 0).length;
  return { coverage, mainSets: squat + bench + dead, sets };
}

function detectLiftLite(name: string, group?: string): 'squat' | 'bench' | 'dead' | null {
  const s = `${name} ${group ?? ''}`.toLowerCase().replace(/ё/g, 'е');
  if (/присед|squat/.test(s) && !/жим ногами|выпад/.test(s)) return 'squat';
  if (/становая|румын|deadlift|тяга.*(?:плинт|прямых|сумо)/.test(s)) return 'dead';
  if (/жим/.test(s) && !/жим ног|стоя|сидя|гантел|наклон|узк|француз|блок|тренажер/.test(s)) return 'bench';
  if (/жим лежа|жим лёжа/.test(s)) return 'bench';
  return null;
}

interface SynthWeekResult {
  ok: boolean;
  reasons: string[];
  warnings: string[];
  layouts: SRDaySpec[][];
  provenance: PLSynthWeekProvenance[];
  substitutions: PLSynthSubstitution[];
  usedDays: Map<number, number[][]>;
}

function synthesizeFromCycle(
  cycle: SRCycleTemplate,
  input: PLSynthInput,
  ctx: ConstraintContext,
  targetWeeks: number,
  goal: string,
): SynthWeekResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const substitutions: PLSynthSubstitution[] = [];
  const provenance: PLSynthWeekProvenance[] = [];
  const layouts: SRDaySpec[][] = [];
  const allWeeks = cycle.weeks ?? [];
  if (allWeeks.length === 0)
    return {
      ok: false,
      reasons: ['нет явных недель'],
      warnings,
      layouts,
      provenance,
      substitutions,
      usedDays: new Map(),
    };
  const wantedDays = input.daysPerWeek != null ? Math.round(input.daysPerWeek) : null;
  if (wantedDays != null && (wantedDays < 1 || wantedDays > 7)) {
    return {
      ok: false,
      reasons: [`некорректное число дней в неделю: ${wantedDays}`],
      warnings,
      layouts,
      provenance,
      substitutions,
      usedDays: new Map(),
    };
  }
  const startIdx = targetWeeks <= allWeeks.length && goal === 'peak' ? allWeeks.length - targetWeeks : 0;
  const repeats = targetWeeks > allWeeks.length;
  const repeatBase = Math.max(1, allWeeks.length - 1); // финальную/пиковую неделю не крутим в середине
  for (let wi = 0; wi < targetWeeks; wi++) {
    const sourceWeekIndex =
      targetWeeks <= allWeeks.length ? startIdx + wi : wi === targetWeeks - 1 ? allWeeks.length - 1 : wi % repeatBase;
    const sourceWeek = allWeeks[sourceWeekIndex] ?? [];
    const n = sourceWeek.length;
    if (n === 0)
      return {
        ok: false,
        reasons: [`неделя ${sourceWeekIndex + 1} пуста`],
        warnings,
        layouts,
        provenance,
        substitutions,
        usedDays: new Map(),
      };
    const k = wantedDays != null ? Math.min(wantedDays, n) : n;
    if (wantedDays != null && n < wantedDays) {
      return {
        ok: false,
        reasons: [`в неделе ${sourceWeekIndex + 1} только ${n} дн < ${wantedDays}`],
        warnings,
        layouts,
        provenance,
        substitutions,
        usedDays: new Map(),
      };
    }
    const combos = combinations(n, k);
    let best: {
      idx: number[];
      layout: SRDaySpec[];
      subs: PLSynthSubstitution[];
      warnings: string[];
      score: number[];
      key: string;
    } | null = null;
    for (const combo of combos) {
      const selected: SRDaySpec[] = combo.map((i) => sourceWeek[i]);
      const cov = weekMainLiftCoverage(selected);
      // Лексикографически: покрытие лифтов max, затем объём основных движений max, затем суммарные сеты max,
      // затем меньшая сумма индексов (стабильность/ранние дни), затем сам набор индексов.
      const score = [-cov.coverage, -cov.mainSets, -cov.sets, combo.reduce((a, b) => a + b, 0)];
      const subsetLayout = selected.map(cloneDay);
      const resolvedSub = subsetLayout.map((d) => resolveWeekConstraints([d], ctx));
      if (resolvedSub.some((r) => r.reasons.length > 0)) continue;
      const merged: SRDaySpec[] = [];
      const subs: PLSynthSubstitution[] = [];
      const warns: string[] = [];
      for (const r of resolvedSub) {
        merged.push(r.layout[0]);
        subs.push(...r.substitutions);
        warns.push(...r.warnings);
      }
      const key = combo.join(',');
      if (!best || compareTuples(score, best.score) < 0 || (compareTuples(score, best.score) === 0 && key < best.key)) {
        best = { idx: combo, layout: merged, subs, warnings: warns, score, key };
      }
    }
    if (!best) {
      return {
        ok: false,
        reasons: [
          `неделя ${sourceWeekIndex + 1} цикла ${cycle.meta.id}: нет комбинации из ${k} дн без запрещённых упражнений/оборудования`,
        ],
        warnings,
        layouts,
        provenance,
        substitutions,
        usedDays: new Map(),
      };
    }
    layouts.push(best.layout);
    warnings.push(...best.warnings);
    substitutions.push(...best.subs);
    provenance.push({
      week: wi + 1,
      kind: 'source-day',
      sourceCycleId: cycle.meta.id,
      sourceTitle: cycle.meta.title,
      sourceWeekIndex,
      sourceWeekNumber: sourceWeekIndex + 1,
      substituted: dedupeSubstitutions(best.subs),
      omittedDayIndexes: Array.from({ length: n }, (_, i) => i).filter((i) => !best.idx.includes(i)),
      reused: repeats && wi >= repeatBase && wi !== targetWeeks - 1,
      note:
        repeats && wi >= repeatBase
          ? wi === targetWeeks - 1
            ? 'финальная неделя источника поставлена в конец плана'
            : 'реальная неделя источника повторена без финальной/пиковой недели'
          : undefined,
    });
  }
  return {
    ok: true,
    reasons: [],
    warnings: [...new Set(warnings)],
    layouts,
    provenance,
    substitutions: dedupeSubstitutions(substitutions),
    usedDays: new Map(),
  };
}

function cycleApproxCost(cycle: SRCycleTemplate, input: PLSynthInput, index: PLSourceIndex, goal: string): number[] {
  const preferred = preferredPeriods(goal);
  let periodCost = preferred.includes(cycle.meta.period) ? 0 : 1;
  if (goal === 'speed' && speedOrientationOf(cycle).length > 0 && periodCost !== 0) periodCost = 0;
  const daysCost = input.daysPerWeek == null ? 0 : cycle.meta.sessionsPerWeek === input.daysPerWeek ? 0 : 1;
  const levelCost =
    cycle.meta.level === input.level ? 0 : plSynthLevelBand(cycle.meta.level) === plSynthLevelBand(input.level) ? 1 : 2;
  const weeks = cycle.weeks?.length ?? cycle.meta.weeks;
  const bucket = getPLSourceBucketStats(index, cycle.meta.period, input.daysPerWeek);
  let metricCost = 0;
  if (bucket && bucket.count > 0) {
    const blockWeeks = index.weeks.filter((w) => w.cycleId === cycle.meta.id);
    if (blockWeeks.length > 0) {
      const avgSets = blockWeeks.reduce((s, w) => s + w.metrics.sets, 0) / blockWeeks.length;
      const avgPct = blockWeeks.reduce((s, w) => s + w.metrics.avgPct, 0) / blockWeeks.length;
      metricCost =
        Math.abs(avgSets - bucket.sets.p50) / Math.max(1, bucket.sets.p50) +
        Math.abs(avgPct - bucket.avgPct.p50) / Math.max(0.05, bucket.avgPct.p50);
    }
  }
  const limitMin =
    input.minutesPerSession != null &&
    Number.isFinite(Number(input.minutesPerSession)) &&
    Number(input.minutesPerSession) > 0
      ? Number(input.minutesPerSession)
      : null;
  if (
    limitMin != null &&
    (cycle.weeks ?? []).some((week) => (week ?? []).some((day) => estimateMinutes([day]) > limitMin))
  ) {
    metricCost += 0.5;
  }
  return [
    periodCost,
    daysCost,
    levelCost,
    0,
    Math.round(metricCost * 1e6) / 1e6,
    0,
    Math.abs(weeks - (input.weeks ?? weeks)),
  ];
}

function estimateMinutes(layout: SRDaySpec[]): number {
  let seconds = 0;
  for (const day of layout) {
    for (const ex of day.exercises ?? []) {
      if (!ex.name || /^(отдых|тест\s*:)/i.test(ex.name.trim())) continue;
      for (const s of ex.sets ?? []) {
        const sets = Math.max(0, numOr(s.sets, 0));
        const reps = Math.max(0, numOr(s.reps, 0));
        seconds += sets * (reps * PL_MINUTES_ESTIMATE.secPerRep + PL_MINUTES_ESTIMATE.restSecPerSet);
      }
    }
  }
  return Math.round((seconds / 60 + PL_MINUTES_ESTIMATE.warmupMin) * 10) / 10;
}

function validateTemplateLayout(
  weeks: SRDaySpec[][],
  input: PLSynthInput,
): { ok: boolean; reasons: string[]; warnings: string[] } {
  const reasons: string[] = [];
  const warnings: string[] = [];
  if (!Array.isArray(weeks) || weeks.length === 0) reasons.push('нет недель для сборки');
  weeks.forEach((week, wi) => {
    if (!Array.isArray(week) || week.length === 0) {
      reasons.push(`неделя ${wi + 1} пуста`);
      return;
    }
    if (input.daysPerWeek != null && week.length > input.daysPerWeek) {
      reasons.push(`неделя ${wi + 1}: ${week.length} дн > лимита ${input.daysPerWeek}`);
    }
    for (const day of week) {
      for (const ex of day.exercises ?? []) {
        if (!ex.name || !ex.name.trim()) reasons.push(`неделя ${wi + 1}: пустое имя упражнения`);
        if (!Array.isArray(ex.sets) || ex.sets.length === 0) {
          reasons.push(`неделя ${wi + 1}, «${ex.name}»: нет сет-блоков`);
          continue;
        }
        for (const s of ex.sets) {
          const pct = Number(s.pct);
          const reps = Number(s.reps);
          const sets = Number(s.sets);
          if (!Number.isFinite(pct) || pct <= 0 || pct > PL_SYNTH_MAX_SOURCE_PCT) {
            reasons.push(`неделя ${wi + 1}, «${ex.name}»: некорректный %ПМ ${String(s.pct)}`);
          }
          if (!Number.isFinite(reps) || reps <= 0) reasons.push(`неделя ${wi + 1}, «${ex.name}»: некорректные повторы`);
          if (!Number.isFinite(sets) || sets <= 0) reasons.push(`неделя ${wi + 1}, «${ex.name}»: некорректные подходы`);
        }
      }
    }
  });
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)], warnings };
}

function buildCalendarFromInput(input: PLSynthInput): { calendar: PLSynthCalendar; reasons: string[] } {
  const made = makeCalendar(input);
  return { calendar: made.calendar, reasons: made.reasons };
}

/**
 * Основная точка второго пути: собрать реальный план (compose → synthesize → blocked).
 * Не мутирует вход и каталог; возвращает шаблон + провенанс + причины/предупреждения.
 */
export function synthesizePLPlan(rawInput: PLSynthInput): PLSynthResult {
  const input: PLSynthInput = { ...rawInput, pmMap: { ...(rawInput.pmMap ?? {}) } };
  const goal = normalizeGoal(input.goal);
  const index = getPLSourceIndex();
  const ctx = makeConstraintContext(input);
  const { calendar, reasons: calReasons } = buildCalendarFromInput(input);
  const wantMode = input.mode ?? 'auto';
  const maxBlocks = clampInt(input.maxBlocks, 1, 6, 4);
  const targetTraining = calendar.trainingWeeks;
  const baseResult = (partial: Partial<PLSynthResult>): PLSynthResult => ({
    ok: false,
    blocked: true,
    reasons: [],
    warnings: [],
    rationale: '',
    calendar,
    selectedBlocks: [],
    candidates: [],
    ...partial,
  });

  if (calReasons.length > 0 || targetTraining < 1) {
    return baseResult({
      reasons: calReasons.length > 0 ? calReasons : ['нет тренировочных недель до старта'],
      rationale: `⛔ Синтез не выполнен: ${calReasons[0] ?? 'нет тренировочных недель'}.`,
    });
  }

  const cache = new Map<string, ScoredBlock>();
  const allBlocks = index.blocks.map((b) => resolveBlockForInput(b, input, ctx, cache, goal));
  const eligible = allBlocks.filter((b) => b.reasons.length === 0 && b.block.weeks <= targetTraining);
  const skippedWarnings =
    calendar.skippedWeeks > 0
      ? [
          `⚠ Пропущено ${calendar.skippedWeeks} нед: окно сокращено (${targetTraining} нед обучения), объём не догоняется — принцип «пропуск ≠ догон»`,
        ]
      : [];
  const warningsAll = [...new Set([...allBlocks.flatMap((b) => b.weekWarnings), ...skippedWarnings])].sort();

  const tryCompose = wantMode !== 'synthesize';
  if (tryCompose) {
    const seq = composeBlocks(eligible, targetTraining, maxBlocks);
    if (seq && seq.blocks.length > 0) {
      const weeks: SRDaySpec[][] = [];
      const provenanceWeeks: PLSynthWeekProvenance[] = [];
      const selectedBlocks: PLSynthBlockRef[] = [];
      const allSubs: PLSynthSubstitution[] = [];
      const selectedWarnings: string[] = [];
      let weekCursor = 1;
      for (const cand of seq.blocks) {
        const block = cand.block;
        selectedWarnings.push(...cand.weekWarnings);
        const blockWeeks = cand.weeks.map(cloneWeek);
        if (blockWeeks.length !== block.weeks) {
          return baseResult({
            reasons: [`блок ${block.id}: неполная раскладка (${blockWeeks.length} из ${block.weeks})`],
          });
        }
        const blockRef: PLSynthBlockRef = {
          blockId: block.id,
          cycleId: block.cycleId,
          cycleTitle: block.cycleTitle,
          period: block.period,
          level: block.level,
          weeks: block.weeks,
          startWeek: weekCursor,
          endWeek: weekCursor + block.weeks - 1,
          reason: `период ${block.period}; уровень ${block.level}; ${block.sessionsPerWeek} дн/нед; ${block.metrics.setsPerWeek} подходов/нед; ${cand.substitutions.length ? `замен: ${cand.substitutions.length}` : 'без замен'}`,
        };
        selectedBlocks.push(blockRef);
        for (let wi = 0; wi < blockWeeks.length; wi++) {
          const snapshot = block.weekSnapshots[wi];
          const weekSubs = cand.weekSubstitutions[wi] ?? [];
          provenanceWeeks.push({
            week: weekCursor,
            kind: 'source-block',
            sourceCycleId: block.cycleId,
            sourceTitle: block.cycleTitle,
            sourceWeekIndex: snapshot?.weekIndex ?? wi,
            sourceWeekNumber: (snapshot?.weekIndex ?? wi) + 1,
            blockId: block.id,
            substituted: dedupeSubstitutions(weekSubs),
            note: `нед ${(snapshot?.weekIndex ?? wi) + 1} цикла «${block.cycleTitle}»`,
          });
          weeks.push(blockWeeks[wi]);
          weekCursor += 1;
        }
        allSubs.push(...cand.substitutions);
      }
      const composeWarnings = [...new Set([...selectedWarnings, ...skippedWarnings])].sort();
      const validation = validateTemplateLayout(weeks, input);
      if (!validation.ok) {
        return baseResult({
          reasons: validation.reasons,
          warnings: [...new Set([...composeWarnings, ...validation.warnings])],
          candidates: candidatesForResponse(allBlocks),
        });
      }
      const rationaleParts = [
        `✅ Синтез (compose): ${ruAdjCount(selectedBlocks.length, RU_ADJ_REAL, RU_BLOCKS)} из каталога → ${weeks.length} нед.`,
        ...selectedBlocks.map(
          (b) => `• нед ${b.startWeek}–${b.endWeek}: «${b.cycleTitle}» (${b.cycleId}) — ${b.reason}`,
        ),
        `Правило: периоды по возрастанию фазы (endurance→mixed→strength→peak); точная длина ${targetTraining} нед без растяжения/семплинга.`,
        ...composeWarnings.slice(0, 6).map((w) => `⚠ ${w}`),
      ];
      const template = buildTemplateFromWeeks(
        weeks,
        input,
        goal,
        'compose',
        selectedBlocks
          .map((b) => b.cycleTitle)
          .join(' + ')
          .slice(0, 70),
        rationaleParts.join(' '),
        selectedBlocks
          .map((b) => b.blockId)
          .join('+')
          .slice(0, 80),
      );
      const prov = attachMinutesAndCal(
        {
          version: 1,
          mode: 'compose',
          goal,
          daysPerWeek: input.daysPerWeek,
          trainingWeeks: weeks.length,
          taperWeeks: calendar.taperWeeks,
          mockMeet: calendar.mockWeeks > 0,
          meetWeek: calendar.meetWeek,
          postMeet: calendar.postMeet,
          totalWeeks: calendar.totalWeeks,
          blocks: selectedBlocks,
          weeks: provenanceWeeks,
          substitutions: dedupeSubstitutions(allSubs),
          warnings: [...new Set([...composeWarnings, ...validation.warnings])],
        },
        template,
        input,
      );
      return {
        ok: true,
        blocked: false,
        reasons: [],
        warnings: prov.warnings,
        rationale: rationaleParts.join(' '),
        calendar,
        template,
        provenance: prov,
        selectedBlocks,
        candidates: candidatesForResponse(allBlocks),
      };
    }
  }

  if (wantMode === 'compose') {
    const near = candidatesForResponse(allBlocks, 6).map((c) => `${c.cycleId} (${c.weeks} нед)`);
    return baseResult({
      reasons: [
        `не удалось составить точную композицию из реальных блоков на ${targetTraining} нед (нужны целые блоки, дни/оборудование/паттерны учтены)`,
      ],
      warnings: warningsAll,
      rationale:
        `⛔ Точная композиция блоков на ${targetTraining} нед не найдена. Ближайшие блоки: ${near.join(', ') || 'нет'}. ` +
        'Используйте mode="auto" (дневной синтез) или измените длину/ограничения.',
      candidates: candidatesForResponse(allBlocks),
    });
  }

  // synthesize: выбрать реальный цикл и собрать недели из его реальных дней (дни можно отбирать под лимит).
  const synthCandidates: Array<{ cycle: SRCycleTemplate; cost: number[] }> = index.cycles
    .filter((c) => Array.isArray(c.weeks) && c.weeks.length > 0)
    .map((cycle) => ({ cycle, cost: cycleApproxCost(cycle, input, index, goal) }))
    .sort((a, b) => compareTuples(a.cost, b.cost) || a.cycle.meta.id.localeCompare(b.cycle.meta.id));
  const blockedReasons: string[] = [];
  let chosen: { cycle: SRCycleTemplate; synth: SynthWeekResult } | null = null;
  for (const candidate of synthCandidates) {
    const wantedDays = input.daysPerWeek;
    const candidateWeeks = candidate.cycle.weeks ?? [];
    if (
      wantedDays != null &&
      candidate.cycle.meta.sessionsPerWeek < wantedDays &&
      candidateWeeks.length > 0 &&
      candidateWeeks.every((w) => w.length < wantedDays)
    ) {
      continue;
    }
    const synth = synthesizeFromCycle(candidate.cycle, input, ctx, targetTraining, goal);
    if (synth.ok) {
      chosen = { cycle: candidate.cycle, synth };
      break;
    }
    if (blockedReasons.length < 6) blockedReasons.push(...synth.reasons.map((r) => `${candidate.cycle.meta.id}: ${r}`));
  }
  if (!chosen) {
    return baseResult({
      reasons: [
        `дневной синтез не смог собрать ${targetTraining} нед под ограничения (дни=${input.daysPerWeek ?? '—'}, оборудование=${input.equipment?.join('/') || '—'})`,
        ...blockedReasons,
      ],
      warnings: warningsAll,
      rationale: `⛔ Синтез не выполнен: ${blockedReasons[0] ?? 'нет подходящего реального цикла/дней'}.`,
      candidates: candidatesForResponse(allBlocks),
    });
  }
  const { cycle, synth } = chosen;
  const synthWarnings = [...new Set([...synth.warnings, ...skippedWarnings])].sort();
  const validation = validateTemplateLayout(synth.layouts, input);
  if (!validation.ok) {
    return baseResult({
      reasons: validation.reasons,
      warnings: [...new Set([...synthWarnings, ...validation.warnings])],
      candidates: candidatesForResponse(allBlocks),
    });
  }
  const sourceWeeks = cycle.weeks?.length ?? 0;
  const ref: PLSynthBlockRef = {
    blockId: `synth-cycle:${cycle.meta.id}`,
    cycleId: cycle.meta.id,
    cycleTitle: cycle.meta.title,
    period: cycle.meta.period,
    level: cycle.meta.level,
    weeks: targetTraining,
    startWeek: 1,
    endWeek: targetTraining,
    reason: `дневной синтез: реальные дни цикла (${sourceWeeks} нед источника → ${targetTraining} нед плана); дней/нед ${input.daysPerWeek ?? 'как в источнике'}`,
  };
  const rationale = [
    `✅ Синтез (synthesize): база — «${cycle.meta.title}» (${cycle.meta.id}, ${sourceWeeks} нед источника) → ${targetTraining} нед.`,
    `Из каждой реальной недели выбраны дни, покрывающие максимум соревновательных движений (при равенстве — больший объём основных движений, затем стабильный порядок).`,
    `Сет-блоки/проценты/повторы скопированы из источника без пересчёта; выбранные дни: ${synth.provenance
      .map((p) => `нед${p.week}:нед.ист${(p.sourceWeekIndex ?? 0) + 1}`)
      .join(', ')}.`,
    synth.substitutions.length
      ? `Замены по каталогу (${synth.substitutions.length}): ${synth.substitutions.map((s) => `${s.from}→${s.to}`).join('; ')}.`
      : 'Замен упражнений нет.',
    ...synth.warnings.slice(0, 6).map((w) => `⚠ ${w}`),
  ].join(' ');
  const template = buildTemplateFromWeeks(
    synth.layouts,
    input,
    goal,
    'synthesize',
    cycle.meta.title.slice(0, 60),
    rationale,
    `${cycle.meta.id}`,
  );
  const prov = attachMinutesAndCal(
    {
      version: 1,
      mode: 'synthesize',
      goal,
      daysPerWeek: input.daysPerWeek,
      trainingWeeks: synth.layouts.length,
      taperWeeks: calendar.taperWeeks,
      mockMeet: calendar.mockWeeks > 0,
      meetWeek: calendar.meetWeek,
      postMeet: calendar.postMeet,
      totalWeeks: calendar.totalWeeks,
      blocks: [ref],
      weeks: synth.provenance.map((p) => ({ ...p, week: p.week })),
      substitutions: synth.substitutions,
      warnings: [...new Set([...synthWarnings, ...validation.warnings])],
    },
    template,
    input,
  );
  return {
    ok: true,
    blocked: false,
    reasons: [],
    warnings: prov.warnings,
    rationale,
    calendar,
    template,
    provenance: prov,
    selectedBlocks: [ref],
    candidates: candidatesForResponse(allBlocks),
  };
}

function attachMinutesAndCal(
  prov: PLSynthProvenance,
  template: SRCycleTemplate,
  input: PLSynthInput,
): PLSynthProvenance {
  const weeks = template.weeks ?? [];
  const maxDay = weeks.reduce((m, w) => Math.max(m, ...w.map((day) => estimateMinutes([day]))), 0);
  const avgDay =
    weeks.length > 0
      ? Math.round(
          (weeks.reduce((sum, w) => sum + w.reduce((s, d) => s + estimateMinutes([d]), 0), 0) /
            Math.max(
              1,
              weeks.reduce((s, w) => s + w.length, 0),
            )) *
            10,
        ) / 10
      : 0;
  const limit =
    input.minutesPerSession != null && Number.isFinite(Number(input.minutesPerSession))
      ? Number(input.minutesPerSession)
      : undefined;
  const overDays: number[] = [];
  if (limit != null) {
    weeks.forEach((w, wi) =>
      w.forEach((day) => {
        if (estimateMinutes([day]) > limit) overDays.push(wi + 1);
      }),
    );
  }
  const uniqueOver = [...new Set(overDays)];
  const warnings = [...prov.warnings];
  if (limit != null && uniqueOver.length > 0) {
    warnings.push(
      `⚠ оценка длительности дня превышает лимит ${limit} мин в неделях: ${uniqueOver.join(', ')} (${PL_MINUTES_ESTIMATE.formula})`,
    );
  }
  return {
    ...prov,
    warnings,
    minutesEstimate: {
      formula: PL_MINUTES_ESTIMATE.formula,
      restSecPerSet: PL_MINUTES_ESTIMATE.restSecPerSet,
      secPerRep: PL_MINUTES_ESTIMATE.secPerRep,
      warmupMin: PL_MINUTES_ESTIMATE.warmupMin,
      maxDayMin: maxDay,
      avgDayMin: avgDay,
      overLimitDays: uniqueOver,
      limitMin: limit,
    },
  };
}

function resolvePmForName(name: string, pmMap: Record<string, number>, fallback: number): number {
  if (pmMap[name] != null && Number.isFinite(pmMap[name]) && pmMap[name] > 0) return pmMap[name];
  const n = normName(name);
  const keys = Object.keys(pmMap)
    .filter((k) => Number.isFinite(pmMap[k]) && pmMap[k] > 0)
    .sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const nk = normName(key);
    if (nk.length >= 3 && (n.includes(nk) || nk.includes(n))) return pmMap[key];
  }
  return fallback;
}

function buildSynthPmMap(
  template: SRCycleTemplate,
  input: PLSynthInput,
  substitutions: PLSynthSubstitution[],
): Record<string, number> {
  const out: Record<string, number> = { ...(input.pmMap ?? {}) };
  const fallback = input.fallbackPm ?? 80;
  const subFrom = new Map<string, string>();
  for (const s of substitutions) if (!subFrom.has(normName(s.to))) subFrom.set(normName(s.to), s.from);
  const names = new Set<string>();
  for (const w of template.weeks ?? []) for (const d of w) for (const e of d.exercises ?? []) names.add(e.name);
  for (const name of names) {
    if (out[name] != null && Number.isFinite(out[name]) && out[name] > 0) continue;
    const original = subFrom.get(normName(name));
    const value = resolvePmForName(original ?? name, input.pmMap ?? {}, fallback);
    if (value > 0) out[name] = value;
  }
  return out;
}

/**
 * Превратить результат синтеза в `LMSBuildOutput` для существующих PLAN/UI/игрока:
 * buildLMSPlan (faithful, progressionEnabled=false — без выдуманной прогрессии ПМ) →
 * appendPLTaperWeeks (канонический тапер/неделя старта/пост) → пересчёт провенанса.
 */
export function buildPLSynthesizedOutput(result: PLSynthResult, input: PLSynthInput): LMSBuildOutput {
  if (!result.ok || !result.template) {
    throw new Error(result.reasons.join('; ') || 'синтез не выполнен');
  }
  if (!result.provenance) throw new Error('синтез без провенанса');
  const template = result.template;
  const pmMap = buildSynthPmMap(template, input, result.provenance.substitutions);
  const base = buildLMSPlan({
    template,
    pmMap,
    fallbackPm: input.fallbackPm ?? 80,
    mode: 'natural',
    progressionEnabled: false,
    faithful: true,
    periodization: 'linear',
  });
  const meet = meetWeeksFromInput(input.meet);
  let plan = base;
  if (meet) {
    const taperWeeks = clampInt(meet.taperWeeks, 1, 4, 2);
    plan = appendPLTaperWeeks(base, taperWeeks, {
      peakMode: meet.taperMode ?? 'classic',
      weightGoal: meet.weightGoal ?? 'maintain',
      meetWeek: { strategy: meet.strategy ?? 'balanced' },
      postMeet: meet.postMeet ? { volumeMult: 0.5 } : undefined,
      mockMeet: meet.mockMeet ? { strategy: meet.strategy ?? 'balanced' } : undefined,
      peakCycleId: meet.peakCycleId,
    });
    const expectedPlanWeeks = result.calendar.meetWeek
      ? result.calendar.totalWeeks
      : Math.max(1, Math.round(meet.weeksToStart)) + (meet.postMeet ? 1 : 0);
    if (plan.weeks.length !== expectedPlanWeeks) {
      result.warnings.push(
        `Синтез: длина плана ${plan.weeks.length} нед ≠ календарю ${expectedPlanWeeks} нед (проверьте наличие соревновательных движений S/B/D для тапера).`,
      );
    }
  }
  const weeksProv: PLSynthWeekProvenance[] = [...result.provenance.weeks];
  for (let i = weeksProv.length; i < plan.weeks.length; i++) {
    const w = plan.weeks[i];
    const kind = w.mockMeet
      ? 'mock-meet'
      : w.taperWeek
        ? 'taper'
        : w.meetWeek
          ? 'meet'
          : w.postMeet
            ? 'post-meet'
            : 'taper';
    weeksProv.push({
      week: w.week ?? i + 1,
      kind,
      sourceCycleId: result.provenance.weeks[result.provenance.weeks.length - 1]?.sourceCycleId,
      sourceTitle: result.provenance.weeks[result.provenance.weeks.length - 1]?.sourceTitle,
      note: `канонический ${kind} (appendPLTaperWeeks)`,
    });
  }
  const gate = checkTonnageGate(plan);
  const gateWarnings = gate
    .filter((g) => g.flag !== 'ok')
    .map((g) => `⚠ скачок тоннажа нед ${g.week}: ${g.changePct > 0 ? '+' : ''}${g.changePct}% (${g.note})`);
  const warnings = [...new Set([...(result.provenance.warnings ?? []), ...gateWarnings])];
  const provenance: PLSynthProvenance = {
    ...result.provenance,
    totalWeeks: plan.weeks.length,
    weeks: weeksProv,
    warnings,
  };
  return {
    ...plan,
    progressionRationale: `${result.rationale}${plan.progressionRationale ? ` ${plan.progressionRationale}` : ''}`,
    synthProvenance: provenance,
  };
}

/** Проверка ограничений готового шаблона (для пути A: без замен не собираем). */
export function checkPLTemplateConstraints(
  template: SRCycleTemplate,
  opts: {
    equipment?: string[];
    blockedPatterns?: string[];
    bannedExercises?: string[];
    daysPerWeek?: number;
  },
): { ok: boolean; reasons: string[]; warnings: string[]; substitutions: PLSynthSubstitution[] } {
  const ctx = makeConstraintContext({
    goal: 'strength',
    level: template.meta.level,
    pmMap: {},
    equipment: opts.equipment,
    blockedPatterns: opts.blockedPatterns,
    bannedExercises: opts.bannedExercises,
  });
  const layouts = template.weeks && template.weeks.length > 0 ? template.weeks : [template.week1];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const substitutions: PLSynthSubstitution[] = [];
  if (opts.daysPerWeek != null) {
    const limit = Math.round(opts.daysPerWeek);
    if (!Number.isFinite(limit) || limit < 1)
      reasons.push(`некорректный лимит дней в неделю: ${String(opts.daysPerWeek)}`);
    else {
      layouts.forEach((week, wi) => {
        const daysCount = Array.isArray(week) ? week.length : 0;
        if (daysCount > limit) {
          reasons.push(`неделя ${wi + 1}: ${daysCount} дн/нед > лимита ${limit}`);
        }
      });
    }
  }
  for (const week of layouts) {
    const res = resolveWeekConstraints(Array.isArray(week) ? week : [], ctx);
    for (const r of res.reasons) reasons.push(r);
    for (const w of res.warnings) warnings.push(w);
    for (const s of res.substitutions) substitutions.push(s);
  }
  return {
    ok: reasons.length === 0,
    reasons: [...new Set(reasons)],
    warnings: [...new Set(warnings)],
    substitutions: dedupeSubstitutions(substitutions),
  };
}

/** Короткая сводка для UI/печати: что за план и из чего он собран. */
export function summarizePLSynthResult(result: PLSynthResult): string[] {
  if (!result.ok) return result.reasons.length ? result.reasons : ['синтез не выполнен'];
  const lines: string[] = [];
  const p = result.provenance;
  if (!p) return result.reasons;
  lines.push(
    `${p.mode === 'compose' ? 'Композиция блоков' : 'Дневной синтез'}: ${p.trainingWeeks} нед обучения${
      p.mockMeet ? ' + mock meet' : ''
    }${
      p.meetWeek
        ? ` + тапер ${p.taperWeeks} нед + старт (нед ${p.meetWeek})${p.postMeet ? ' + восстановление' : ''}`
        : ''
    }`,
  );
  for (const b of p.blocks) lines.push(`• нед ${b.startWeek}–${b.endWeek}: ${b.cycleTitle} (${b.cycleId})`);
  if (p.substitutions.length > 0) lines.push(`Замены: ${p.substitutions.map((s) => `${s.from}→${s.to}`).join('; ')}`);
  if (p.minutesEstimate) {
    lines.push(
      `Оценка времени: макс ${p.minutesEstimate.maxDayMin} мин/день, среднее ${p.minutesEstimate.avgDayMin} мин${
        p.minutesEstimate.limitMin ? ` (лимит ${p.minutesEstimate.limitMin})` : ''
      }`,
    );
  }
  for (const w of p.warnings.slice(0, 6)) lines.push(w);
  return lines;
}

export type { PLSynthInput, PLSynthResult };
export function describePLSynthCalendar(calendar: PLSynthCalendar): string {
  return `${calendar.totalWeeks} нед: обучение ${calendar.trainingWeeks}${
    calendar.taperWeeks ? ` + тапер ${calendar.taperWeeks}` : ''
  }${calendar.mockWeeks ? ` + mock ${calendar.mockWeeks}` : ''}${calendar.meetWeek ? ` + старт (нед ${calendar.meetWeek})` : ''}${
    calendar.postMeet ? ' + восстановление' : ''
  }`;
}

export function isPLSynthDaysCompatible(blockWeeks: number, daysPerWeek?: number): boolean {
  if (daysPerWeek == null) return true;
  return blockWeeks <= daysPerWeek;
}

export type { SRCycleTemplate, PLSynthProvenance };
