/**
 * prevention-screening.ts — Pr3 «Скрининг натурала» студии «Здоровье» (HS-волна 23).
 *
 * Реестр исследований 1-го этапа диспансеризации по возрасту и полу — по
 * приказу Минздрава России от 27.04.2021 № 404н (ред. от 15.06.2026),
 * Приложение № 1. Возрастные перечни заданы точно по источнику; движок
 * принимает правила ТОЛЬКО с непустым проверенным `source` и честно отвечает
 * `no_source`, если реестр пуст или все правила отброшены валидацией.
 *
 * `validateScreeningRules` отбрасывает правила без непустых `id`/`title`/
 * `source`, с недопустимым полом и без валидных возрастов 18..99 (целые);
 * дедуплицирует по `id`, сортирует `ages` по возрастанию.
 */
import { ruForm, type RuPluralForms } from '../ru-plural';

export type ScreeningSex = 'any' | 'male' | 'female';

export interface ScreeningRule {
  id: string;
  title: string;
  hint: string;
  sex: ScreeningSex;
  /** Возрасты (целые 18..99), в которых входит в перечень (по возрастанию). */
  ages: number[];
  /**
   * Уточнение перечня возрастов по полу, когда он различается (например,
   * исследование кала на скрытую кровь: мужчины 40–64, женщины 40–62).
   */
  agesBySex?: Partial<Record<'male' | 'female', number[]>>;
  /** Обязательный проверенный источник; пусто → правило отбрасывается. */
  source: string;
  sourceNote?: string;
}

export type ScreeningMatch = ScreeningRule & { dueNow: true };

export interface ScreeningUpcoming {
  id: string;
  title: string;
  /** Ближайший возраст, в котором исследование появляется в перечне. */
  nextAge: number;
}

export interface NaturalScreeningInput {
  age?: number | null;
  sex?: 'male' | 'female' | null;
  /** Переопределение реестра (для тестов/будущих проверенных источников). */
  rules?: readonly ScreeningRule[] | null;
}

export interface NaturalScreeningResult {
  status: 'ready' | 'need_profile' | 'no_source';
  /** Валидные правила реестра (все с источником). */
  rules: ScreeningRule[];
  /** Правила, подходящие пользователю по полу и возрасту. */
  matched: ScreeningRule[];
  /** Исследования, которые появятся в следующих возрастах (по возрастанию). */
  upcoming: ScreeningUpcoming[];
  reason: string;
  source: { doc: string; url: string; checkedAt: string };
  disclaimer: string;
}

export const SCREENING_SOURCE_DOC = 'Приказ Минздрава России от 27.04.2021 № 404н (ред. от 15.06.2026), Приложение № 1';
export const SCREENING_SOURCE_URL = 'https://sudact.ru/law/prikaz-minzdrava-rossii-ot-27042021-n-404n/';
export const SCREENING_SOURCE_CHECKED = '2027-01-01';

export const SCREENING_DISCLAIMER =
  'Это не назначение: объём обследований определяет врач; региональные программы могут добавлять исследования. Порядок — по приказу Минздрава России № 404н.';

export const SCREENING_NEED_PROFILE_REASON =
  'Укажите дату рождения и пол в профиле — покажем исследования по вашему возрасту.';

export const SCREENING_NO_SOURCE_REASON =
  'Нет проверенных источников РФ по скринингу — рекомендации не формируются. Требования по фазе — в календаре выше.';

const MIN_AGE = 18;
const MAX_AGE = 99;
const RU_YEARS: RuPluralForms = ['год', 'года', 'лет'];

function nonEmptyText(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0;
}

function range(from: number, to: number, step = 1): number[] {
  const out: number[] = [];
  for (let age = from; age <= to; age += step) out.push(age);
  return out;
}

function unionAges(...lists: number[][]): number[] {
  const set = new Set<number>();
  for (const list of lists) for (const age of list) set.add(age);
  return Array.from(set).sort((a, b) => a - b);
}

/** Валидные возрасты: целые 18..99, без дублей, по возрастанию. */
function validAges(raw: unknown): number[] {
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  const set = new Set<number>();
  for (const item of list) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= MIN_AGE && item <= MAX_AGE) {
      set.add(item);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function validateAgesBySex(raw: unknown): Partial<Record<'male' | 'female', number[]>> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const input = raw as { male?: unknown; female?: unknown };
  const out: Partial<Record<'male' | 'female', number[]>> = {};
  const male = validAges(input.male);
  const female = validAges(input.female);
  if (male.length > 0) out.male = male;
  if (female.length > 0) out.female = female;
  return out.male || out.female ? out : undefined;
}

/**
 * Оставляет только правила с непустым проверенным источником (`source`),
 * непустыми `id`/`title`, допустимым полом и непустым массивом валидных
 * возрастов (целые 18..99). Дедуплицирует по `id` (первое вхождение),
 * сортирует возрасты по возрастанию. Битый/пустой вход → [].
 */
export function validateScreeningRules(rules: readonly ScreeningRule[] | null | undefined): ScreeningRule[] {
  if (!Array.isArray(rules)) return [];
  const out: ScreeningRule[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    if (!rule || typeof rule !== 'object') continue;
    if (!nonEmptyText(rule.id) || !nonEmptyText(rule.title) || !nonEmptyText(rule.source)) continue;
    if (rule.sex !== 'any' && rule.sex !== 'male' && rule.sex !== 'female') continue;
    const ages = validAges(rule.ages);
    if (ages.length === 0) continue;
    const id = rule.id.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    const clean: ScreeningRule = {
      id,
      title: rule.title.trim(),
      hint: typeof rule.hint === 'string' ? rule.hint.trim() : '',
      sex: rule.sex,
      ages,
      source: rule.source.trim(),
    };
    const agesBySex = validateAgesBySex(rule.agesBySex);
    if (agesBySex) clean.agesBySex = agesBySex;
    if (typeof rule.sourceNote === 'string' && rule.sourceNote.trim()) {
      clean.sourceNote = rule.sourceNote.trim();
    }
    out.push(clean);
  }
  return out;
}

const AGES_18_99 = range(18, 99);
const AGES_40_99 = range(40, 99);
const AGES_HEPATITIS_C = [25, 35, 45, 55, 65, 75, 85, 95];
const AGES_FLUOROGRAPHY = unionAges(range(18, 64, 2), range(66, 98, 2));
const AGES_FIT_MALE = unionAges(range(40, 64, 2), range(65, 75));
const AGES_FIT_FEMALE = unionAges(range(40, 62, 2), range(65, 75));
const AGES_PSA = [45, 50, 55, 60, 64];
const AGES_MAMMOGRAPHY = unionAges(range(40, 64, 2), range(66, 74, 2));
const AGES_CERVIX = range(18, 63, 3);

/**
 * Реестр проверенных правил скрининга (приказ Минздрава России № 404н,
 * Приложение № 1). Каждое правило проходит `validateScreeningRules`.
 */
export const SCREENING_RULES: ScreeningRule[] = validateScreeningRules([
  {
    id: 'bmi',
    title: 'Антропометрия (рост, масса тела, окружность талии, ИМТ)',
    hint: 'Входит в 1-й этап диспансеризации ежегодно с 18 лет',
    sex: 'any',
    ages: AGES_18_99,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'bp',
    title: 'Измерение артериального давления на периферических артериях',
    hint: 'Входит в 1-й этап диспансеризации ежегодно с 18 лет',
    sex: 'any',
    ages: AGES_18_99,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'cholesterol',
    title: 'Определение уровня общего холестерина в крови',
    hint: 'Входит в 1-й этап диспансеризации ежегодно с 18 лет',
    sex: 'any',
    ages: AGES_18_99,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'glucose',
    title: 'Определение уровня глюкозы в крови натощак',
    hint: 'Входит в 1-й этап диспансеризации ежегодно с 18 лет',
    sex: 'any',
    ages: AGES_18_99,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'fluorography',
    title: 'Флюорография лёгких',
    hint: 'Входит в 1-й этап диспансеризации: 18–64 и 66–98 лет — раз в 2 года',
    sex: 'any',
    ages: AGES_FLUOROGRAPHY,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'ecg',
    title: 'Электрокардиография в покое',
    hint: 'Входит в 1-й этап диспансеризации ежегодно с 35 лет',
    sex: 'any',
    ages: range(35, 99),
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'iop',
    title: 'Измерение внутриглазного давления',
    hint: 'Входит в 1-й этап диспансеризации ежегодно с 40 лет',
    sex: 'any',
    ages: AGES_40_99,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'cbc',
    title: 'Общий анализ крови',
    hint: 'Входит в 1-й этап диспансеризации ежегодно с 40 лет',
    sex: 'any',
    ages: AGES_40_99,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'hepatitis_c',
    title: 'Исследование на антитела к гепатиту C (суммарные антитела классов M и G)',
    hint: 'Входит в 1-й этап диспансеризации в 25, 35, 45, 55, 65, 75, 85 и 95 лет',
    sex: 'any',
    ages: AGES_HEPATITIS_C,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'fit',
    title: 'Исследование кала на скрытую кровь (иммунохимический метод)',
    hint: 'Входит в 1-й этап диспансеризации: 40–64 лет (женщины — 40–62 лет) раз в 2 года, 65–75 лет ежегодно',
    sex: 'any',
    ages: unionAges(AGES_FIT_MALE, AGES_FIT_FEMALE),
    agesBySex: { male: AGES_FIT_MALE, female: AGES_FIT_FEMALE },
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'psa',
    title: 'Определение простат-специфического антигена (ПСА) в крови',
    hint: 'Входит в 1-й этап диспансеризации мужчинам в 45, 50, 55, 60 и 64 года',
    sex: 'male',
    ages: AGES_PSA,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'mammography',
    title: 'Маммография обеих молочных желёз в двух проекциях',
    hint: 'Входит в 1-й этап диспансеризации женщинам: 40–64 лет раз в 2 года и в 66, 68, 70, 72, 74 года',
    sex: 'female',
    ages: AGES_MAMMOGRAPHY,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'cervix_cytology',
    title: 'Цитологическое исследование мазка с шейки матки',
    hint: 'Входит в 1-й этап диспансеризации женщинам каждые 3 года с 18 до 63 лет',
    sex: 'female',
    ages: AGES_CERVIX,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'gynecologist',
    title: 'Осмотр фельдшером (акушеркой) или врачом акушером-гинекологом',
    hint: 'Входит в 1-й этап диспансеризации женщинам ежегодно с 18 лет',
    sex: 'female',
    ages: AGES_18_99,
    source: SCREENING_SOURCE_DOC,
  },
  {
    id: 'egd',
    title: 'Эзофагогастродуоденоскопия',
    hint: 'Входит в 1-й этап диспансеризации в 45 лет',
    sex: 'any',
    ages: [45],
    source: SCREENING_SOURCE_DOC,
  },
]);

function screeningSource(): { doc: string; url: string; checkedAt: string } {
  return { doc: SCREENING_SOURCE_DOC, url: SCREENING_SOURCE_URL, checkedAt: SCREENING_SOURCE_CHECKED };
}

function sexAllows(rule: ScreeningRule, sex: 'male' | 'female'): boolean {
  return rule.sex === 'any' || rule.sex === sex;
}

function effectiveAges(rule: ScreeningRule, sex: 'male' | 'female'): number[] {
  const bySex = rule.agesBySex?.[sex];
  return bySex && bySex.length > 0 ? bySex : rule.ages;
}

/**
 * Скрининг «натурала»: при пустом (или полностью отброшенном валидацией)
 * реестре — `status: 'no_source'`; без возраста/пола (или возраст вне 18..99) —
 * `status: 'need_profile'`; иначе — исследования 1-го этапа диспансеризации,
 * подходящие по полу и возрасту, и следующие возрастные пороги.
 */
export function buildNaturalScreening(input?: NaturalScreeningInput | null): NaturalScreeningResult {
  const data = input && typeof input === 'object' ? input : {};
  const sourceRules = data.rules !== undefined && data.rules !== null ? data.rules : SCREENING_RULES;
  const rules = validateScreeningRules(sourceRules);
  const source = screeningSource();
  if (rules.length === 0) {
    return {
      status: 'no_source',
      rules: [],
      matched: [],
      upcoming: [],
      reason: SCREENING_NO_SOURCE_REASON,
      source,
      disclaimer: SCREENING_DISCLAIMER,
    };
  }
  const age =
    typeof data.age === 'number' && Number.isInteger(data.age) && data.age >= MIN_AGE && data.age <= MAX_AGE
      ? data.age
      : undefined;
  const sex = data.sex === 'male' || data.sex === 'female' ? data.sex : undefined;
  if (age === undefined || sex === undefined) {
    return {
      status: 'need_profile',
      rules,
      matched: [],
      upcoming: [],
      reason: SCREENING_NEED_PROFILE_REASON,
      source,
      disclaimer: SCREENING_DISCLAIMER,
    };
  }
  const matched = rules.filter((rule) => sexAllows(rule, sex) && effectiveAges(rule, sex).includes(age));
  const upcoming: ScreeningUpcoming[] = [];
  for (const rule of rules) {
    if (!sexAllows(rule, sex)) continue;
    const ages = effectiveAges(rule, sex);
    if (ages.length === 0) continue;
    if (ages.every((a) => a > age)) {
      upcoming.push({ id: rule.id, title: rule.title, nextAge: Math.min(...ages) });
    }
  }
  upcoming.sort((a, b) => a.nextAge - b.nextAge);
  return {
    status: 'ready',
    rules,
    matched,
    upcoming,
    reason: '',
    source,
    disclaimer: SCREENING_DISCLAIMER,
  };
}

/** «в 45 лет» / «в 42 года» / «в 51 год» — согласование «год» с числом. */
export function describeScreeningNextAge(age: number): string {
  const n = Number.isFinite(age) ? Math.max(0, Math.trunc(age)) : 0;
  return `в ${n} ${ruForm(n, RU_YEARS)}`;
}

/** Название пола для строки-сводки: «мужской» / «женский» / «любой». */
export function screeningSexLabel(sex: ScreeningSex): string {
  if (sex === 'male') return 'мужской';
  if (sex === 'female') return 'женский';
  return 'любой';
}
