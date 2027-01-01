/**
 * prevention-screening.ts — Pr3 «Скрининг натурала» студии «Здоровье» (HS-волна 23).
 *
 * Движок готов принимать правила скрининга ТОЛЬКО с обязательным проверенным
 * источником. В репозитории нет проверенных источников РФ по скринингу
 * натуралов (ни клинических рекомендаций, ни валидированных возрастных
 * порогов), поэтому реестр `SCREENING_RULES` намеренно пуст: движок честно
 * отвечает `status: 'no_source'`, а UI показывает «нет данных» без списка
 * выдуманных обследований. Требования по фазе остаются в календаре профилактики.
 *
 * `validateScreeningRules` отбрасывает правила без непустого `source`
 * (а также без id/названия) — правило без источника не попадает в выдачу.
 */
export type ScreeningSex = 'male' | 'female';

export interface ScreeningRule {
  id: string;
  title: string;
  hint: string;
  sex?: ScreeningSex;
  /** С какого возраста включительно (лет). */
  ageFrom?: number;
  /** По какой возраст включительно (лет). */
  ageTo?: number;
  /** Обязательный проверенный источник; пусто → правило отбрасывается. */
  source: string;
  sourceNote?: string;
}

export interface NaturalScreeningInput {
  sex?: ScreeningSex;
  age?: number;
  /** Переопределение реестра (для тестов/будущих проверенных источников). */
  rules?: readonly ScreeningRule[] | null;
}

export interface NaturalScreeningResult {
  status: 'no_source' | 'ready';
  /** Валидные правила реестра (все с источником). */
  rules: ScreeningRule[];
  /** Правила, подходящие пользователю по полу и возрасту. */
  matched: ScreeningRule[];
  reason: string;
}

export const SCREENING_NO_SOURCE_REASON =
  'Нет проверенных источников РФ по скринингу — рекомендации не формируются. Требования по фазе — в календаре выше.';

/**
 * Реестр проверенных правил скрининга. Пуст намеренно: в репозитории нет
 * проверенных РФ-источников (клинические рекомендации/валидированные пороги),
 * а выдумывать обследования и возрастные пороги запрещено.
 */
export const SCREENING_RULES: ScreeningRule[] = [];

function nonEmptyText(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Оставляет только правила с непустым проверенным источником (`source`),
 * а также с непустыми `id` и `title`. Битый/пустой вход → [].
 */
export function validateScreeningRules(rules: readonly ScreeningRule[] | null | undefined): ScreeningRule[] {
  if (!Array.isArray(rules)) return [];
  const out: ScreeningRule[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    if (!rule || typeof rule !== 'object') continue;
    if (!nonEmptyText(rule.id) || !nonEmptyText(rule.title) || !nonEmptyText(rule.source)) continue;
    if (rule.sex !== undefined && rule.sex !== 'male' && rule.sex !== 'female') continue;
    const ageFrom = typeof rule.ageFrom === 'number' && Number.isFinite(rule.ageFrom) ? rule.ageFrom : undefined;
    const ageTo = typeof rule.ageTo === 'number' && Number.isFinite(rule.ageTo) ? rule.ageTo : undefined;
    if (ageFrom !== undefined && ageTo !== undefined && ageFrom > ageTo) continue;
    const id = rule.id.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    const clean: ScreeningRule = {
      id,
      title: rule.title.trim(),
      hint: typeof rule.hint === 'string' ? rule.hint : '',
      source: rule.source.trim(),
    };
    if (rule.sex === 'male' || rule.sex === 'female') clean.sex = rule.sex;
    if (ageFrom !== undefined) clean.ageFrom = ageFrom;
    if (ageTo !== undefined) clean.ageTo = ageTo;
    if (typeof rule.sourceNote === 'string' && rule.sourceNote.trim()) {
      clean.sourceNote = rule.sourceNote.trim();
    }
    out.push(clean);
  }
  return out;
}

function matchesRule(rule: ScreeningRule, sex: ScreeningSex | undefined, age: number | undefined): boolean {
  if (rule.sex) {
    // Пол правила задан, а пол пользователя неизвестен/не совпал — не подбираем.
    if (!sex || rule.sex !== sex) return false;
  }
  const hasFrom = typeof rule.ageFrom === 'number' && Number.isFinite(rule.ageFrom);
  const hasTo = typeof rule.ageTo === 'number' && Number.isFinite(rule.ageTo);
  if (!hasFrom && !hasTo) return true;
  if (typeof age !== 'number' || !Number.isFinite(age)) return false;
  if (hasFrom && age < (rule.ageFrom as number)) return false;
  if (hasTo && age > (rule.ageTo as number)) return false;
  return true;
}

/**
 * Скрининг «натурала»: при пустом (или полностью отброшенном валидацией)
 * реестре — `status: 'no_source'` с фиксированной причиной; при наличии правил
 * с источником — фильтр по полу и возрасту пользователя.
 */
export function buildNaturalScreening(input: NaturalScreeningInput = {}): NaturalScreeningResult {
  const data = input && typeof input === 'object' ? input : {};
  const source = data.rules !== undefined && data.rules !== null ? data.rules : SCREENING_RULES;
  const rules = validateScreeningRules(source);
  if (rules.length === 0) {
    return {
      status: 'no_source',
      rules: [],
      matched: [],
      reason: SCREENING_NO_SOURCE_REASON,
    };
  }
  const sex = data.sex === 'male' || data.sex === 'female' ? data.sex : undefined;
  const age = typeof data.age === 'number' && Number.isFinite(data.age) ? data.age : undefined;
  const matched = rules.filter((rule) => matchesRule(rule, sex, age));
  return {
    status: 'ready',
    rules,
    matched,
    reason: `Проверенных правил: ${rules.length}, подходит вам: ${matched.length}.`,
  };
}
