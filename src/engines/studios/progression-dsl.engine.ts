/**
 * progression-dsl.engine.ts — L-V4 + L-Pd1: безопасные визуальные правила
 * прогрессии и текстовый DSL без eval/Function.
 *
 * Правила — чистые данные `{ id, name, when, then }`. Условия и действия
 * ограничены белыми списками ключей; парсер проверяет типы и пропускает
 * плохие строки с ошибкой и номером строки. Никакой код из DSL не исполняется.
 *
 * Формат строки DSL:
 *   rule <id> "<имя>" when <key=value,key=value> then <key=value,...>
 * Например:
 *   rule linear "Линейная" when allRepsAtTop=true then weightKg=2.5
 *
 * Семантика применения:
 *  - правила проверяются по порядку; срабатывает первое подходящее;
 *  - если ни одно не подошло — keep с причиной «Нет подходящего правила…»;
 *  - вес округляется до 0.5 кг и не бывает отрицательным;
 *  - подходы — в пределах 1..10; положительный setsDelta набирает объём
 *    не выше 6 подходов (как в пресете triple), отрицательный — не ниже 1;
 *  - повторы — в пределах 1..30;
 *  - missedReps (есть повтор ниже repsTop) никогда не повышает вес:
 *    повышающее действие веса гасится до keep (deload/keep разрешены);
 *  - deload=true (или задан deloadPct) снижает вес на deloadPct% (по умолчанию 10%);
 *  - repsDelta>0 без allRepsAtTop поднимает цель повторов к repsTop
 *    (double progression: min(repsTop, maxDone + repsDelta)), а при
 *    allRepsAtTop увеличивает цель сверх repsTop (add_time: +1 повтор).
 *
 * Greyskull: по протоколу вес растёт только если AMRAP-подход (последний в
 * repsDone) превысил repsTop минимум на 2 повтора. Белый список условий не
 * содержит отдельного ключа для этого порога, поэтому для встроенного правила
 * с id `greyskull_amrap` условие allRepsAtTop дополняется проверкой
 * lastDone > repsTop + 1; id сохраняется при format/parse, поведение
 * воспроизводимо.
 */

export interface ProgressionCondition {
  allRepsAtTop?: boolean;
  maxRir?: number;
  maxRpe?: number;
  minRir?: number;
  stalledWeeks?: number;
  missedReps?: boolean;
}

export interface ProgressionAction {
  weightPct?: number;
  weightKg?: number;
  setsDelta?: number;
  repsDelta?: number;
  deloadPct?: number;
  deload?: boolean;
}

export interface ProgressionRule {
  id: string;
  name: string;
  when: ProgressionCondition;
  then: ProgressionAction;
}

export interface ProgressionInput {
  weightKg: number;
  repsTop: number;
  repsDone: number[];
  sets: number;
  rpe?: number;
  rir?: number;
  stalledWeeks?: number;
}

export type ProgressionActionKind = 'increase' | 'keep' | 'reduce' | 'deload';

export interface ProgressionDecision {
  matchedRuleId: string | null;
  matchedRuleName: string | null;
  action: ProgressionActionKind;
  weightKg: number;
  sets: number;
  reps: number;
  reason: string;
}

export interface SimulationWeek {
  week: number;
  weightKg: number;
  sets: number;
  repTarget: number;
  action: ProgressionActionKind;
  ruleId: string | null;
}

export type PresetProgressionKind = 'linear' | 'greyskull' | 'double' | 'triple' | 'add_time';

const CONDITION_KEYS = ['allRepsAtTop', 'maxRir', 'maxRpe', 'minRir', 'stalledWeeks', 'missedReps'] as const;
const ACTION_KEYS = ['weightPct', 'weightKg', 'setsDelta', 'repsDelta', 'deloadPct', 'deload'] as const;
const BOOLEAN_CONDITION_KEYS: ReadonlySet<string> = new Set(['allRepsAtTop', 'missedReps']);
const BOOLEAN_ACTION_KEYS: ReadonlySet<string> = new Set(['deload']);

const RULE_LINE_RE = /^rule\s+([A-Za-z0-9_-]+)\s+"((?:[^"\\]|\\.)*)"\s+when\s+(.+?)\s+then\s+(.+)$/;
const DSL_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
const RULE_ID_RE = /^[A-Za-z0-9_-]+$/;

const NO_RULE_REASON = 'Нет подходящего правила — оставляем как есть';
const DEFAULT_DELOAD_PCT = 10;
const MAX_POSITIVE_SETS = 6;
const MIN_SETS = 1;
const MAX_SETS = 10;
const MIN_REPS = 1;
const MAX_REPS = 30;
const DEFAULT_START_WEIGHT_KG = 20;
const DEFAULT_START_SETS = 3;
const DEFAULT_START_REPS = 8;
const MAX_SIM_WEEKS = 520;

// ═══════════════════════════════════════════════════════════════════════════
// Пресеты
// ═══════════════════════════════════════════════════════════════════════════

export function presetProgressionRules(kind: PresetProgressionKind): ProgressionRule[] {
  switch (kind) {
    case 'linear':
      return [
        {
          id: 'linear_missed',
          name: 'Линейная: пропущены повторы — вес сохраняем',
          when: { missedReps: true },
          then: { weightKg: 0 },
        },
        {
          id: 'linear_top',
          name: 'Линейная: все повторы на верхней границе — +2.5 кг',
          when: { allRepsAtTop: true },
          then: { weightKg: 2.5 },
        },
      ];
    case 'greyskull':
      return [
        {
          id: 'greyskull_missed',
          name: 'Greyskull: пропущены повторы — разгрузка 10%',
          when: { missedReps: true },
          then: { deload: true, deloadPct: 10 },
        },
        {
          id: 'greyskull_amrap',
          name: 'Greyskull: AMRAP-подход выше цели на 2+ — +2.5 кг',
          when: { allRepsAtTop: true },
          then: { weightKg: 2.5 },
        },
      ];
    case 'double':
      return [
        {
          id: 'double_missed',
          name: 'Двойная: не все повторы — цель повторов к верхней границе',
          when: { missedReps: true },
          then: { repsDelta: 1 },
        },
        {
          id: 'double_top',
          name: 'Двойная: все повторы на верхней границе — +2.5 кг и сброс повторов',
          when: { allRepsAtTop: true },
          then: { weightKg: 2.5 },
        },
      ];
    case 'triple':
      return [
        {
          id: 'triple_missed',
          name: 'Тройная: пропущены повторы — вес сохраняем',
          when: { missedReps: true },
          then: { weightKg: 0 },
        },
        {
          id: 'triple_stalled',
          name: 'Тройная: застой 2 недели — +2.5 кг',
          when: { stalledWeeks: 2 },
          then: { weightKg: 2.5 },
        },
        {
          id: 'triple_sets',
          name: 'Тройная: все повторы на верхней границе — +1 подход (до 6)',
          when: { allRepsAtTop: true },
          then: { setsDelta: 1 },
        },
      ];
    case 'add_time':
      return [
        {
          id: 'add_time_missed',
          name: 'На время: пропущены повторы — вес сохраняем',
          when: { missedReps: true },
          then: { weightKg: 0 },
        },
        {
          id: 'add_time_plus',
          name: 'На время: все повторы на верхней границе — +1 повтор',
          when: { allRepsAtTop: true },
          then: { repsDelta: 1 },
        },
      ];
    default:
      return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Числовые помощники
// ═══════════════════════════════════════════════════════════════════════════

function roundWeight(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 2) / 2;
  return rounded <= 0 ? 0 : rounded;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function clampSets(value: number): number {
  const n = Number.isFinite(value) ? Math.round(value) : MIN_SETS;
  return Math.max(MIN_SETS, Math.min(MAX_SETS, n));
}

function clampReps(value: number): number {
  const n = Number.isFinite(value) ? Math.round(value) : MIN_REPS;
  return Math.max(MIN_REPS, Math.min(MAX_REPS, n));
}

function sanitizeWeight(value: unknown): number {
  const n = typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(n) && n > 0 ? roundWeight(n) : 0;
}

function sanitizeSets(value: unknown): number {
  const n = typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(n) ? clampSets(n) : DEFAULT_START_SETS;
}

function sanitizeRepsTop(value: unknown): number {
  const n = typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(n) ? clampReps(n) : DEFAULT_START_REPS;
}

function sanitizeRepsDone(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((r): r is number => typeof r === 'number' && Number.isFinite(r));
}

function applySetsDelta(baseSets: number, delta: number): number {
  const raw = baseSets + delta;
  if (delta > 0) {
    // Положительный прирост набирает объём не выше 6 подходов (как triple);
    // если вход уже выше 6 — не понижаем его этим правилом.
    const cap = Math.max(MAX_POSITIVE_SETS, baseSets);
    return clampSets(Math.min(raw, cap));
  }
  return clampSets(raw);
}

function formatPlain(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function formatSigned(value: number): string {
  const abs = formatPlain(Math.abs(value));
  return `${value > 0 ? '+' : '-'}${abs}`;
}

// ═══════════════════════════════════════════════════════════════════════════
// DSL: форматирование и разбор
// ═══════════════════════════════════════════════════════════════════════════

function escapeRuleName(name: string): string {
  return name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function unescapeRuleName(raw: string): string {
  return raw.replace(/\\(["\\])/g, '$1');
}

function formatConditionClause(when: ProgressionCondition | undefined): string | null {
  if (!when || typeof when !== 'object') return null;
  const parts: string[] = [];
  for (const key of CONDITION_KEYS) {
    const value = when[key];
    if (value === undefined) continue;
    if (BOOLEAN_CONDITION_KEYS.has(key)) {
      if (typeof value !== 'boolean') continue;
      parts.push(`${key}=${value ? 'true' : 'false'}`);
    } else {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      parts.push(`${key}=${normalizeZero(value)}`);
    }
  }
  return parts.length > 0 ? parts.join(',') : null;
}

function formatActionClause(action: ProgressionAction | undefined): string | null {
  if (!action || typeof action !== 'object') return null;
  const parts: string[] = [];
  for (const key of ACTION_KEYS) {
    const value = action[key];
    if (value === undefined) continue;
    if (BOOLEAN_ACTION_KEYS.has(key)) {
      if (typeof value !== 'boolean') continue;
      parts.push(`${key}=${value ? 'true' : 'false'}`);
    } else {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      parts.push(`${key}=${normalizeZero(value)}`);
    }
  }
  return parts.length > 0 ? parts.join(',') : null;
}

/** Детерминированный текст DSL: одна строка на правило, ключи в порядке белого списка. */
export function formatProgressionDsl(rules: ProgressionRule[]): string {
  const list = Array.isArray(rules) ? rules : [];
  const lines: string[] = [];
  for (const rule of list) {
    if (!rule || typeof rule !== 'object') continue;
    const id = typeof rule.id === 'string' ? rule.id.trim() : '';
    if (!RULE_ID_RE.test(id)) continue;
    const whenText = formatConditionClause(rule.when);
    const thenText = formatActionClause(rule.then);
    if (!whenText || !thenText) continue;
    const name = typeof rule.name === 'string' ? rule.name : '';
    lines.push(`rule ${id} "${escapeRuleName(name)}" when ${whenText} then ${thenText}`);
  }
  return lines.join('\n');
}

type PairParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

function parsePairClause<T>(
  raw: string,
  allowedKeys: readonly string[],
  booleanKeys: ReadonlySet<string>,
  label: string,
): PairParseResult<T> {
  const segments = raw.split(',');
  const out: Record<string, boolean | number> = {};
  for (const segment of segments) {
    const part = segment.trim();
    if (!part) return { ok: false, error: `${label}: пустая пара key=value` };
    const eq = part.indexOf('=');
    if (eq <= 0 || eq === part.length - 1) {
      return { ok: false, error: `${label}: «${part}» не похоже на key=value` };
    }
    const key = part.slice(0, eq).trim();
    const valueText = part.slice(eq + 1).trim();
    if (!allowedKeys.includes(key)) {
      return { ok: false, error: `${label}: неизвестный ключ «${key}»` };
    }
    if (Object.prototype.hasOwnProperty.call(out, key)) {
      return { ok: false, error: `${label}: ключ «${key}» указан дважды` };
    }
    if (booleanKeys.has(key)) {
      if (valueText === 'true') out[key] = true;
      else if (valueText === 'false') out[key] = false;
      else return { ok: false, error: `${label}: «${key}» ждёт true или false, получено «${valueText}»` };
    } else {
      if (!DSL_NUMBER_RE.test(valueText)) {
        return { ok: false, error: `${label}: «${key}» ждёт конечное число, получено «${valueText}»` };
      }
      const n = Number(valueText);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `${label}: «${key}» ждёт конечное число, получено «${valueText}»` };
      }
      out[key] = normalizeZero(n);
    }
  }
  return { ok: true, value: out as T };
}

export function parseProgressionDsl(text: string): { rules: ProgressionRule[]; errors: string[] } {
  const rules: ProgressionRule[] = [];
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const raw = String(text ?? '').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const match = RULE_LINE_RE.exec(line);
    if (!match) {
      errors.push(`Строка ${lineNo}: неверный формат — ожидается rule <id> "<имя>" when ... then ...`);
      continue;
    }
    const id = match[1];
    if (seenIds.has(id)) {
      errors.push(`Строка ${lineNo}: id «${id}» уже используется`);
      continue;
    }
    const name = unescapeRuleName(match[2]);
    const whenResult = parsePairClause<ProgressionCondition>(
      match[3],
      CONDITION_KEYS,
      BOOLEAN_CONDITION_KEYS,
      'условие',
    );
    if (!whenResult.ok) {
      errors.push(`Строка ${lineNo}: ${whenResult.error}`);
      continue;
    }
    const thenResult = parsePairClause<ProgressionAction>(match[4], ACTION_KEYS, BOOLEAN_ACTION_KEYS, 'действие');
    if (!thenResult.ok) {
      errors.push(`Строка ${lineNo}: ${thenResult.error}`);
      continue;
    }
    seenIds.add(id);
    rules.push({ id, name, when: whenResult.value, then: thenResult.value });
  }
  return { rules, errors };
}

// ═══════════════════════════════════════════════════════════════════════════
// Применение правил
// ═══════════════════════════════════════════════════════════════════════════

interface ConditionFacts {
  repsTop: number;
  allRepsAtTop: boolean;
  missedReps: boolean;
  maxDone: number | null;
  lastDone: number | null;
}

interface ConditionContext {
  rpe?: number;
  rir?: number;
  stalledWeeks: number;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function conditionMatches(rule: ProgressionRule, facts: ConditionFacts, ctx: ConditionContext): boolean {
  const when = rule.when;
  for (const key of CONDITION_KEYS) {
    const expected = when[key];
    if (expected === undefined) continue;
    switch (key) {
      case 'allRepsAtTop':
        if (typeof expected !== 'boolean' || facts.allRepsAtTop !== expected) return false;
        break;
      case 'missedReps':
        if (typeof expected !== 'boolean' || facts.missedReps !== expected) return false;
        break;
      case 'maxRir':
        if (typeof expected !== 'number' || !Number.isFinite(expected)) return false;
        if (ctx.rir === undefined || ctx.rir > expected) return false;
        break;
      case 'maxRpe':
        if (typeof expected !== 'number' || !Number.isFinite(expected)) return false;
        if (ctx.rpe === undefined || ctx.rpe > expected) return false;
        break;
      case 'minRir':
        if (typeof expected !== 'number' || !Number.isFinite(expected)) return false;
        if (ctx.rir === undefined || ctx.rir < expected) return false;
        break;
      case 'stalledWeeks':
        if (typeof expected !== 'number' || !Number.isFinite(expected)) return false;
        if (ctx.stalledWeeks < expected) return false;
        break;
    }
  }
  // AMRAP-уточнение встроенного правила Greyskull (см. комментарий в шапке).
  if (rule.id === 'greyskull_amrap') {
    if (facts.lastDone === null || facts.lastDone <= facts.repsTop + 1) return false;
  }
  return true;
}

function buildDecision(
  rule: ProgressionRule,
  baseWeight: number,
  baseSets: number,
  baseReps: number,
  facts: ConditionFacts,
): ProgressionDecision {
  const action = rule.then && typeof rule.then === 'object' ? rule.then : {};
  const deloadPctRaw = finiteNumber(action.deloadPct);
  const deloadRequested = action.deload === true || deloadPctRaw !== undefined;
  let nextWeight = baseWeight;
  let nextSets = baseSets;
  let reps = baseReps;
  let appliedDeloadPct = 0;

  if (deloadRequested) {
    appliedDeloadPct = Math.max(0, Math.min(100, deloadPctRaw !== undefined ? deloadPctRaw : DEFAULT_DELOAD_PCT));
    nextWeight = roundWeight(baseWeight * (1 - appliedDeloadPct / 100));
  } else {
    const deltaKg = finiteNumber(action.weightKg);
    const deltaPct = finiteNumber(action.weightPct);
    if (deltaKg !== undefined) nextWeight = roundWeight(nextWeight + deltaKg);
    if (deltaPct !== undefined) nextWeight = roundWeight(nextWeight * (1 + deltaPct / 100));
  }

  const setsDeltaRaw = finiteNumber(action.setsDelta);
  if (setsDeltaRaw !== undefined && setsDeltaRaw !== 0) {
    const setsDelta = Math.round(setsDeltaRaw);
    if (setsDelta !== 0) nextSets = applySetsDelta(baseSets, setsDelta);
  }

  const repsDelta = finiteNumber(action.repsDelta);
  if (repsDelta !== undefined && repsDelta !== 0) {
    if (deloadRequested) {
      reps = clampReps(baseReps + repsDelta);
    } else if (repsDelta > 0) {
      if (facts.allRepsAtTop) reps = clampReps(baseReps + repsDelta);
      else if (facts.maxDone !== null) reps = clampReps(Math.min(baseReps, facts.maxDone + repsDelta));
      else reps = baseReps;
    } else {
      reps = clampReps(baseReps + repsDelta);
    }
  }

  let guarded = false;
  if (facts.missedReps && nextWeight > baseWeight) {
    nextWeight = baseWeight;
    guarded = true;
  }

  let kind: ProgressionActionKind;
  if (deloadRequested) kind = 'deload';
  else if (nextWeight > baseWeight) kind = 'increase';
  else if (nextWeight < baseWeight) kind = 'reduce';
  else if (nextSets > baseSets || reps > baseReps) kind = 'increase';
  else if (nextSets < baseSets || (repsDelta !== undefined && repsDelta < 0 && reps < baseReps)) kind = 'reduce';
  else kind = 'keep';

  const parts: string[] = [];
  if (deloadRequested) {
    parts.push(`разгрузка -${formatPlain(appliedDeloadPct)}% → ${formatPlain(nextWeight)} кг`);
    if (nextSets !== baseSets) parts.push(`подходы ${formatSigned(nextSets - baseSets)} → ${nextSets}`);
    if (reps !== baseReps) parts.push(`цель повторов ${formatSigned(reps - baseReps)} → ${reps}`);
  } else {
    if (nextWeight !== baseWeight) {
      parts.push(`вес ${formatSigned(nextWeight - baseWeight)} кг → ${formatPlain(nextWeight)} кг`);
    }
    if (nextSets !== baseSets) parts.push(`подходы ${formatSigned(nextSets - baseSets)} → ${nextSets}`);
    if (repsDelta !== undefined && repsDelta > 0 && !facts.allRepsAtTop) {
      parts.push(`цель повторов → ${reps}`);
    } else if (reps !== baseReps) {
      parts.push(`цель повторов ${formatSigned(reps - baseReps)} → ${reps}`);
    }
    if (parts.length === 0) {
      parts.push(`без изменений — ${formatPlain(nextWeight)} кг × ${nextSets} × ${reps}`);
    }
  }
  if (guarded) parts.push('пропущены повторы — вес не повышаем');

  const ruleName = typeof rule.name === 'string' && rule.name.trim() ? rule.name.trim() : 'Правило';
  return {
    matchedRuleId: typeof rule.id === 'string' && rule.id ? rule.id : null,
    matchedRuleName: typeof rule.name === 'string' && rule.name ? rule.name : null,
    action: kind,
    weightKg: nextWeight,
    sets: nextSets,
    reps,
    reason: `${ruleName}: ${parts.join(', ')}`,
  };
}

export function applyProgressionRules(input: ProgressionInput, rules: ProgressionRule[]): ProgressionDecision {
  const baseWeight = sanitizeWeight(input?.weightKg);
  const baseSets = sanitizeSets(input?.sets);
  const baseReps = sanitizeRepsTop(input?.repsTop);
  const repsDone = sanitizeRepsDone(input?.repsDone);
  const rpe = finiteNumber(input?.rpe);
  const rir = finiteNumber(input?.rir);
  const stalledWeeksRaw = finiteNumber(input?.stalledWeeks);
  const stalledWeeks = stalledWeeksRaw !== undefined ? Math.max(0, stalledWeeksRaw) : 0;

  const facts: ConditionFacts = {
    repsTop: baseReps,
    allRepsAtTop: repsDone.length > 0 && repsDone.every((r) => r >= baseReps),
    missedReps: repsDone.some((r) => r < baseReps),
    maxDone: repsDone.length > 0 ? Math.max(...repsDone) : null,
    lastDone: repsDone.length > 0 ? repsDone[repsDone.length - 1] : null,
  };
  const ctx: ConditionContext = { rpe, rir, stalledWeeks };
  const list = Array.isArray(rules) ? rules : [];
  for (const rule of list) {
    if (!rule || typeof rule !== 'object' || !rule.when || !rule.then) continue;
    if (!conditionMatches(rule, facts, ctx)) continue;
    return buildDecision(rule, baseWeight, baseSets, baseReps, facts);
  }
  return {
    matchedRuleId: null,
    matchedRuleName: null,
    action: 'keep',
    weightKg: baseWeight,
    sets: baseSets,
    reps: baseReps,
    reason: NO_RULE_REASON,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Симуляция
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Последовательная симуляция прогрессии на N недель.
 * По умолчанию все подходы недели выполняются на цели (repTarget);
 * weeklyReps[w] (если задан и не пуст) подменяет фактические повторы недели w.
 * stalledWeeks — число подряд идущих недель без allRepsAtTop и без смены веса.
 */
export function simulateProgression(
  start: { weightKg: number; repsTop: number; sets: number; weeklyReps?: number[][] },
  rules: ProgressionRule[],
  weeks: number,
): SimulationWeek[] {
  const weeksRaw = typeof weeks === 'number' && Number.isFinite(weeks) ? Math.floor(weeks) : 0;
  const totalWeeks = Math.max(0, Math.min(MAX_SIM_WEEKS, weeksRaw));
  if (totalWeeks === 0) return [];

  const startWeightRaw = typeof start?.weightKg === 'number' ? start.weightKg : Number.NaN;
  const startSetsRaw = typeof start?.sets === 'number' ? start.sets : Number.NaN;
  const startRepsRaw = typeof start?.repsTop === 'number' ? start.repsTop : Number.NaN;

  let weightKg =
    Number.isFinite(startWeightRaw) && startWeightRaw > 0 ? roundWeight(startWeightRaw) : DEFAULT_START_WEIGHT_KG;
  let sets = Number.isFinite(startSetsRaw) && startSetsRaw >= 1 ? clampSets(startSetsRaw) : DEFAULT_START_SETS;
  let repTarget = Number.isFinite(startRepsRaw) && startRepsRaw >= 1 ? clampReps(startRepsRaw) : DEFAULT_START_REPS;
  let stalledWeeks = 0;

  const weekly = Array.isArray(start?.weeklyReps) ? start.weeklyReps : [];
  const out: SimulationWeek[] = [];

  for (let w = 0; w < totalWeeks; w++) {
    const provided = weekly[w];
    const providedValid = Array.isArray(provided)
      ? provided.filter((r): r is number => typeof r === 'number' && Number.isFinite(r))
      : [];
    const repsDone = providedValid.length > 0 ? providedValid : Array.from({ length: sets }, () => repTarget);

    const input: ProgressionInput = { weightKg, repsTop: repTarget, repsDone, sets, stalledWeeks };
    const decision = applyProgressionRules(input, rules);
    out.push({
      week: w + 1,
      weightKg: decision.weightKg,
      sets: decision.sets,
      repTarget: decision.reps,
      action: decision.action,
      ruleId: decision.matchedRuleId,
    });

    const allAtTop = repsDone.length > 0 && repsDone.every((r) => r >= repTarget);
    if (decision.weightKg !== weightKg || allAtTop) stalledWeeks = 0;
    else stalledWeeks += 1;

    weightKg = decision.weightKg;
    sets = decision.sets;
    repTarget = decision.reps;
  }

  return out;
}
