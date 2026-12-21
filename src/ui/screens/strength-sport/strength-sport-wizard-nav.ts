/**
 * strength-sport-wizard-nav.ts — навигация/черновик мастера ТА-стронг и чек-лист
 * «Готовность к сборке» (паритет с BB-Auto: `bb-auto-nav` + `bb-plan-validation-view`).
 *
 * Чистые функции без обращения к DOM/localStorage: персист делает конструктор.
 * Черновик — отдельный ключ `he_ss_wizard_draft_v1`, чтобы не смешиваться с
 * `he_ss_wizard_state_v1` (9 полей хука) и собранным планом.
 */
import { isIsoDate, shiftIsoDate } from '../../../core/local-date';
import type { StrengthSportWorkMode } from './strength-sport-params-schema';

export type { StrengthSportWorkMode };

export const SS_WIZARD_DRAFT_KEY = 'he_ss_wizard_draft_v1';

/** Режимы глубины мастера: «Быстрый / Обычный / Про» — ось UI, не влияет на расчёты/контент плана. */
export const SS_WORK_MODES: StrengthSportWorkMode[] = ['quick', 'normal', 'pro'];

export const SS_WORK_MODE_LABELS_RU: Record<StrengthSportWorkMode, string> = {
  quick: 'Быстрый',
  normal: 'Обычный',
  pro: 'Про',
};

export const SS_WORK_MODE_NOTE_RU: Record<StrengthSportWorkMode, string> = {
  quick:
    'Быстрый: 3 шага (Старт → Сборка → План), обязательный мини-скрин безопасности; остальное — разумные значения по умолчанию.',
  normal: 'Обычный: полный мастер с подсказками и рекомендуемыми значениями; продвинутое — по желанию.',
  pro: 'Про: все параметры, инструменты, источники и доказательность; 8 шагов.',
};

export interface SSWorkModeOnboardingCard {
  id: StrengthSportWorkMode;
  title: string;
  desc: string;
}

/** Карточки онбординга первого входа (неблокирующие, 3 режима). */
export const SS_WORK_MODE_ONBOARDING: SSWorkModeOnboardingCard[] = [
  {
    id: 'quick',
    title: 'Быстрый',
    desc: '3 шага + мини-скрин безопасности; остальное — разумные значения по умолчанию.',
  },
  { id: 'normal', title: 'Обычный', desc: 'Полный мастер с подсказками и рекомендуемыми значениями.' },
  { id: 'pro', title: 'Про', desc: 'Все параметры, инструменты, источники и доказательность.' },
];
/** Псевдоним имени из плана волны W4A. */
export const SS_QUICK_WORK_MODE_ONBOARDING = SS_WORK_MODE_ONBOARDING;

/** Нормализация режима: 'quick'|'normal'|'pro', алиас 'standard' → 'normal', мусор → 'normal'. */
export function normalizeSsWorkMode(raw: unknown): StrengthSportWorkMode {
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'quick') return 'quick';
    if (s === 'pro') return 'pro';
  }
  return 'normal';
}

/** Валидное ли значение режима (включая алиас 'standard') — для онбординга/черновика. */
export function isValidSsWorkMode(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim().toLowerCase();
  return s === 'quick' || s === 'normal' || s === 'pro' || s === 'standard';
}

export type SSStep = 'params' | 'athlete' | 'outside' | 'split' | 'plan' | 'quality' | 'export' | 'tools';

/** Порядок шагов мастера: 7 базовых + «Инструменты» (режим Про). */
export const SS_STEPS: SSStep[] = ['params', 'athlete', 'outside', 'split', 'plan', 'quality', 'export', 'tools'];

const SS_STEP_GROUPS: SSStep[][] = [
  ['params', 'athlete', 'outside', 'split'],
  ['plan', 'quality'],
  ['export', 'tools'],
];

/** Видимые шаги режима: quick — 3 (Старт/Сборка/План), normal — 7, pro — 8 (+ tools). */
export function visibleStepsForWorkMode(workMode?: unknown): SSStep[] {
  const mode = normalizeSsWorkMode(workMode);
  if (mode === 'quick') return ['params', 'split', 'plan'];
  if (mode === 'pro') return [...SS_STEPS];
  return SS_STEPS.filter((s) => s !== 'tools');
}

/** Группы-разделители для PlannerStepNav (названия групп не рисуются). */
export function stepGroupsForWorkMode(workMode?: unknown): SSStep[][] {
  const visible = new Set(visibleStepsForWorkMode(workMode));
  return SS_STEP_GROUPS.map((g) => g.filter((s) => visible.has(s))).filter((g) => g.length > 0);
}

const SS_STEP_LABELS_RU: Record<SSStep, string> = {
  params: '1 Параметры',
  athlete: '2 Атлет',
  outside: '3 Вне зала',
  split: '4 Сплит',
  plan: '5 План',
  quality: '6 Качество',
  export: '📤 Экспорт',
  tools: '🧰 Инструменты',
};

const SS_QUICK_STEP_LABELS_RU: Partial<Record<SSStep, string>> = {
  params: 'Старт',
  split: 'Сборка',
  plan: 'План',
};

/** Подпись шага в ленте: в «Быстром» — Старт/Сборка/План, иначе прежние подписи. */
export function quickStepLabel(step: SSStep, workMode?: unknown): string {
  if (normalizeSsWorkMode(workMode) === 'quick' && SS_QUICK_STEP_LABELS_RU[step]) {
    return SS_QUICK_STEP_LABELS_RU[step] as string;
  }
  return SS_STEP_LABELS_RU[step] || String(step);
}

/**
 * Валидный шаг для открытия после перезагрузки.
 * Мусор/неизвестное значение → `params` (стартовый шаг).
 * Без собранного плана шаги `plan`/`quality`/`export`/`tools` пусты или залочены, поэтому
 * возвращаем `split` — ближайший рабочий шаг сборки (там кнопка «Собрать план»).
 * В «Быстром» скрытые шаги (`athlete`/`outside`/`quality`/`export`/`tools`) ведут на `split`;
 * в «Обычном» скрытый `tools` — на `export` (или `split` без плана). Без `workMode` — `normal`.
 */
export function resolveSsOpenStep(step: unknown, hasPlan: boolean, workMode?: unknown): SSStep {
  if (typeof step !== 'string' || !(SS_STEPS as string[]).includes(step)) return 'params';
  const s = step as SSStep;
  const mode = normalizeSsWorkMode(workMode);
  let next: SSStep = s;
  if (!visibleStepsForWorkMode(mode).includes(s)) {
    if (mode === 'quick') next = 'split';
    else if (s === 'tools') next = 'export';
  }
  if (!hasPlan && (next === 'plan' || next === 'quality' || next === 'export' || next === 'tools')) return 'split';
  return next;
}

/**
 * Разобрать черновик мастера. Формат: `{ v: 1, step?, ...поля }`.
 * Терпимости ради принимает и вложенный `{ v: 1, step, data: {...} }`.
 * Битый JSON / null / не-объект / чужой `v` → null (без throw).
 */
export function parseSsWizardDraft(raw: string | null): { step?: SSStep; data: Record<string, any> } | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (parsed.v !== 1) return null;
  const data: Record<string, any> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (k === 'v' || k === 'step' || k === 'data') continue;
    data[k] = v;
  }
  if (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)) {
    for (const [k, v] of Object.entries(parsed.data)) data[k] = v;
  }
  const step =
    typeof parsed.step === 'string' && (SS_STEPS as string[]).includes(parsed.step)
      ? (parsed.step as SSStep)
      : undefined;
  return step ? { step, data } : { data };
}

/** Сериализовать черновик мастера в JSON с версией `v: 1`. */
export function serializeSsWizardDraft(d: Record<string, any>): string {
  const src = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  return JSON.stringify({ ...src, v: 1 });
}

/** Совместимость фокуса зала с режимом (ТА/стронг/гибрид). */
export function isSSFocusCompatible(focus: string | null | undefined, mode: string | null | undefined): boolean {
  if (!focus) return true;
  if (mode === 'hybrid') return true;
  if (focus === 'snatch' || focus === 'clean') return mode === 'weightlifting';
  if (focus === 'carry' || focus === 'stone') return mode === 'strongman';
  return focus === 'squat' || focus === 'overhead';
}

/**
 * Дневная нагрузка из записи дневника (плоская форма loadHubDiaryFlatEntries или sRPE):
 *  - явные load/sRPE/rpe > 0 — как раньше в хуке;
 *  - иначе объём подходов v2 (weightKg × reps, без разминки) — тоннаж записи.
 * ACWR EWMA инвариантен к масштабу, поэтому тоннаж и RPE-суммы дают одинаковые зоны.
 */
export function ssDiaryEntryLoad(entry: any): number {
  if (!entry || typeof entry !== 'object') return 0;
  const direct = Number(entry.load ?? entry.sRPE ?? entry.rpe);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const sets = Array.isArray(entry.sets) ? entry.sets : [];
  let load = 0;
  for (const s of sets) {
    if (!s || typeof s !== 'object' || s.isWarmup === true) continue;
    const w = Number(s.weightKg ?? s.weight);
    const reps = Number(s.reps);
    if (Number.isFinite(w) && w > 0 && Number.isFinite(reps) && reps > 0) load += w * reps;
  }
  return load;
}

/** Дневные нагрузки по датам (хронологически) из плоских записей дневника. */
export function ssDiaryDailyLoads(entries: any[]): Array<{ date: string; load: number }> {
  const daily: Record<string, number> = {};
  for (const e of Array.isArray(entries) ? entries : []) {
    const d = typeof e?.date === 'string' ? e.date.slice(0, 10) : '';
    if (!d) continue;
    const load = ssDiaryEntryLoad(e);
    if (!(load > 0)) continue;
    daily[d] = (daily[d] || 0) + load;
  }
  return Object.keys(daily)
    .sort()
    .map((date) => ({ date, load: Math.round(daily[date] * 10) / 10 }));
}

/**
 * Календарное окно дневной нагрузки (окно из `days` дней, последний день — последняя
 * дата с нагрузкой; пропущенные дни = 0 — как в strength-sport-trends.engine srpeAcwrFor).
 * Возвращает дневной ряд для acwrEwmaSS, сумму последних 7 календарных дней и число
 * дней с нагрузкой внутри окна. Пустой/битый вход → null.
 */
export function ssDiaryCalendarWindow(
  daily: Array<{ date: string; load: number }>,
  days = 28,
): { dailyLoads: number[]; weekLoad: number; activeDays: number } | null {
  const valid = (Array.isArray(daily) ? daily : [])
    .map((d) => ({
      date: typeof d?.date === 'string' ? d.date.slice(0, 10) : '',
      load: Number(d?.load),
    }))
    .filter((d) => isIsoDate(d.date) && Number.isFinite(d.load) && d.load > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!valid.length) return null;
  const span = Math.max(1, Math.trunc(days) || 28);
  const maxDay = valid[valid.length - 1].date;
  const sums = new Map<string, number>();
  for (const d of valid) sums.set(d.date, (sums.get(d.date) || 0) + d.load);
  const dailyLoads: number[] = [];
  let weekLoad = 0;
  let activeDays = 0;
  for (let i = span - 1; i >= 0; i--) {
    const load = sums.get(shiftIsoDate(maxDay, -i)) || 0;
    dailyLoads.push(load);
    if (load > 0) activeDays += 1;
    if (i < 7) weekLoad += load;
  }
  return { dailyLoads, weekLoad: Math.round(weekLoad * 10) / 10, activeDays };
}

// ─── «Готовность к сборке» (чек-лист до сборки плана) ───

export type SSReadinessStatus = 'ok' | 'warn' | 'info';
export type SSReadinessAction = 'params' | 'athlete';
/** Честные autofix-действия готовности: только сброс выбранного цикла/даты пика (без выдуманных ПМ/контеста). */
export type SSSReadinessFixId = 'clear_cycle' | 'clear_competition_date';

export interface SSReadinessFix {
  id: SSSReadinessFixId;
  label: string;
}

export interface SSReadinessCheck {
  id: 'workmax' | 'cycle' | 'dates' | 'contest' | 'safety' | 'ped' | 'lab';
  status: SSReadinessStatus;
  text: string;
  action?: SSReadinessAction;
  actionLabel?: string;
  fix?: SSReadinessFix;
}

export interface SSReadinessFixResult {
  ok: boolean;
  patch: { cycleId?: string; competitionDate?: string };
  text: string;
}

/**
 * Применить autofix готовности: чистое state-патч-действие (без DOM/storage).
 * `clear_cycle` снимает выбранный цикл → параметрический план; `clear_competition_date`
 * убирает дату пика (только competitionDate, meet2/meet3 не трогает).
 */
export function applySSReadinessFix(input: SSReadinessInput, fixId: SSSReadinessFixId): SSReadinessFixResult {
  if (fixId === 'clear_cycle') {
    if (typeof input?.cycleId === 'string' && input.cycleId.trim()) {
      return { ok: true, patch: { cycleId: '' }, text: 'Цикл сброшен — будет параметрический план' };
    }
    return { ok: false, patch: {}, text: 'Цикл уже не выбран' };
  }
  if (fixId === 'clear_competition_date') {
    if (typeof input?.competitionDate === 'string' && input.competitionDate.trim()) {
      return { ok: true, patch: { competitionDate: '' }, text: 'Дата пика убрана — план без привязки к старту' };
    }
    return { ok: false, patch: {}, text: 'Дата пика не задана' };
  }
  return { ok: false, patch: {}, text: 'Действие недоступно' };
}

export type SSUserWorkMaxKeys = readonly string[] | Readonly<Record<string, boolean>>;

/** Снимок проверки боли/флагов для готовности (совпадает с readinessSafety входа). */
export interface SSReadinessSafetySnapshot {
  checked?: boolean;
  stop?: boolean;
  caution?: boolean;
  redFlags?: boolean;
  note?: string;
}

export interface SSReadinessInput {
  mode: 'weightlifting' | 'strongman' | 'hybrid';
  workMax?: Readonly<Record<string, number | null | undefined>> | null;
  /** Есть ли в персисте (boot.workMax) пользовательские ПМ — legacy-флаг для обратной совместимости. */
  hasUserWorkMax?: boolean;
  /**
   * Ключи ПМ, которые пользователь реально ввёл/подтянул (происхождение по ключам):
   * ключ с seed-значением вне этого списка считается демо-значением.
   * Если поле не задано, для legacy-вызовов работает `hasUserWorkMax`.
   */
  userWorkMaxKeys?: SSUserWorkMaxKeys | null;
  cycleId?: string | null;
  cycleBlocked?: string | null;
  cycleTitle?: string | null;
  startDate?: string | null;
  competitionDate?: string | null;
  hasContest?: boolean;
  /**
   * TP-B-09: опциональный снимок проверки боли/флагов. Если не передан — пункт
   * не добавляется (обратная совместимость прежних 4 проверок).
   */
  safety?: SSReadinessSafetySnapshot | null;
  /** TP-B-09: число веществ профиля ПЭД (инфо-пункт: объём не меняется, дозы не назначаются). */
  pedSubstancesCount?: number;
  /** TP-B-09/TP-B-06: задан ли лабораторный множитель объёма (false → 1.00, инфо). */
  hasLabMultiplier?: boolean;
}

/**
 * Разбор списка id упражнений из текстового ввода (через запятую/пробелы/`;`):
 * trim + lowercase, пустые отбрасываются, дубликаты убираются, порядок сохраняется.
 * Используется для excludedExercises/favoriteExercises (TP-B-02).
 */
export function parseSSExerciseIdList(raw: unknown): string[] {
  const text = Array.isArray(raw)
    ? raw.filter((x): x is string => typeof x === 'string').join(',')
    : typeof raw === 'string'
      ? raw
      : '';
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[\s,;]+/)) {
    const s = part.trim().toLowerCase();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= 60) break;
  }
  return out;
}

/**
 * Засеянные демо-дефолты ПМ мастера ТА/стронга (единый источник для хука и готовности).
 * Совпадение с этим набором при отсутствии пользовательского признака = «демо-значение».
 */
export const SS_DEMO_WORKMAX_SEEDS: Readonly<Record<string, number>> = {
  backSquat: 120,
  deadlift: 160,
  snatch: 70,
  cleanJerk: 90,
  overheadPress: 60,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

/**
 * Допустимый диапазон тейпера (UI/движок): 0..2 недели. Значения из черновика/снапшота
 * (например, 3 от старой версии) клампятся к 2, чтобы селект показывал реальную опцию.
 */
export function normalizeTaperWeeks(raw: unknown, fallback = 1): number {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(2, Math.trunc(n)));
}

/**
 * Происхождение ПМ по ключам:
 *  - явный список user-keys (снапшот/импорт) — пересечение с ключами workMax;
 *  - без списка (старые планы/персист) — ключи, значение которых отличается от
 *    засеянного демо-дефолта (или не-seed ключи с положительным значением).
 */
export function userWorkMaxKeysOf(
  workMax: Readonly<Record<string, number | null | undefined>> | object | null | undefined,
  rawKeys?: unknown,
): string[] {
  const wm =
    workMax && typeof workMax === 'object' && !Array.isArray(workMax) ? (workMax as Record<string, unknown>) : {};
  if (Array.isArray(rawKeys)) {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const k of rawKeys) {
      if (typeof k !== 'string' || !k || seen.has(k)) continue;
      if (!Object.prototype.hasOwnProperty.call(wm, k)) continue;
      seen.add(k);
      out.push(k);
      if (out.length >= 64) break;
    }
    return out;
  }
  const out: string[] = [];
  for (const [k, v] of Object.entries(wm)) {
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    if (Object.prototype.hasOwnProperty.call(SS_DEMO_WORKMAX_SEEDS, k)) {
      if (n !== SS_DEMO_WORKMAX_SEEDS[k]) out.push(k);
    } else if (n > 0) {
      out.push(k);
    }
  }
  return out;
}

function userWorkMaxKeySet(userKeys?: SSUserWorkMaxKeys | null): Set<string> {
  const out = new Set<string>();
  if (!userKeys || typeof userKeys !== 'object') return out;
  if (Array.isArray(userKeys)) {
    for (const k of userKeys) if (typeof k === 'string' && k) out.add(k);
    return out;
  }
  if (typeof (userKeys as any)[Symbol.iterator] === 'function') {
    try {
      for (const k of userKeys as any) if (typeof k === 'string' && k) out.add(k);
    } catch {
      /* noop */
    }
    return out;
  }
  for (const [k, v] of Object.entries(userKeys as Record<string, boolean>)) if (v) out.add(k);
  return out;
}

/**
 * Ключи ПМ, значения которых всё ещё равны seed-демо и не отмечены пользовательскими.
 * `userKeys` — массив ключей или карта `{ [key]: true }`; при отсутствии — демо считаются
 * все совпавшие с seed ключи (per-key, а не «всё или ничего»).
 */
export function demoWorkMaxKeys(
  workMax: Readonly<Record<string, number | null | undefined>> | object | null | undefined,
  userKeys?: SSUserWorkMaxKeys | null,
): string[] {
  if (!workMax || typeof workMax !== 'object' || Array.isArray(workMax)) return [];
  const wm = workMax as Record<string, unknown>;
  const user = userWorkMaxKeySet(userKeys);
  const out: string[] = [];
  for (const [k, seed] of Object.entries(SS_DEMO_WORKMAX_SEEDS)) {
    if (user.has(k)) continue;
    if (Number(wm[k]) === seed) out.push(k);
  }
  return out;
}

/**
 * True, если workMax фактически равен засеянному демо-набору:
 * все seed-ключи совпадают и нет положительных значений вне seed-набора.
 */
export function isSeededDemoWorkMax(workMax: object | null | undefined): boolean {
  if (!workMax || typeof workMax !== 'object' || Array.isArray(workMax)) return false;
  const wm = workMax as Record<string, number | null | undefined>;
  for (const [k, v] of Object.entries(SS_DEMO_WORKMAX_SEEDS)) {
    if (Number(wm[k]) !== v) return false;
  }
  for (const [k, v] of Object.entries(wm)) {
    if (!Object.prototype.hasOwnProperty.call(SS_DEMO_WORKMAX_SEEDS, k) && Number(v) > 0) return false;
  }
  return true;
}

/** Ключевые и рекомендуемые ПМ ТА (порядок как в карточке «Рабочие максимумы»). */
export const SS_WL_KEY_LIFTS = ['snatch', 'cleanJerk', 'backSquat'] as const;
export const SS_WL_RECOMMENDED_LIFTS = ['frontSquat', 'deadlift', 'overheadPress'] as const;
export const SS_WL_ALL_LIFTS = [...SS_WL_KEY_LIFTS, ...SS_WL_RECOMMENDED_LIFTS] as const;

/** Стронг-ивенты с отдельными ПМ. */
export const SS_SM_EVENT_KEYS = [
  'yokeWalk',
  'farmersWalk',
  'frameCarry',
  'husafellCarry',
  'atlasStone',
  'sandbagLoad',
  'kegToss',
  'carDeadlift',
  'axlePress',
  'logPress',
  'tire',
  'sled',
] as const;

function wmNum(workMax: Readonly<Record<string, number | null | undefined>> | null | undefined, key: string): number {
  const v = workMax ? Number((workMax as any)[key]) : 0;
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function isoLike(v: unknown): string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : '';
}

/**
 * Чек-лист перед сборкой (не блокирует кнопку «Собрать план» — только предупреждения
 * с переходами на нужный шаг). Возвращает 3 пункта (ПМ, цикл, даты) + контест для стронга;
 * опционально (TP-B-09, если поля переданы) — безопасность/боль, ПЭД-контекст и lab-множитель.
 */
export function buildSSReadinessChecks(input: SSReadinessInput): SSReadinessCheck[] {
  const mode = input?.mode || 'weightlifting';
  const wm = input?.workMax || {};
  const checks: SSReadinessCheck[] = [];

  // 1. ПМ
  // frontSquat без явного ПМ считается как 85% от backSquat (pool engine: basePmFallbackKey
  // для front_squat === null при заданном backSquat) — это НЕ placeholder, не пугаем им.
  const smHasEvent = SS_SM_EVENT_KEYS.some((k) => wmNum(wm, k) > 0);
  // frontSquat без явного ПМ выводится из backSquat (85%) — считаем его заполненным,
  // чтобы счётчик «полностью (N/6)» не противоречил статусу ok.
  const effectiveFilled = (k: (typeof SS_WL_ALL_LIFTS)[number]) =>
    wmNum(wm, k) > 0 || (k === 'frontSquat' && wmNum(wm, 'backSquat') > 0);
  const filledCount = SS_WL_ALL_LIFTS.filter((k) => effectiveFilled(k)).length;
  const wlMissing = SS_WL_ALL_LIFTS.filter((k) => !effectiveFilled(k));
  const wlRelevant = filledCount > 0;
  // anyFilled — только mode-релевантные лифты: скрытые SM-дефолты (yokeWalk и т.п.)
  // не должны превращать «ПМ не заданы» в «ПМ частичны» для ТА.
  const anyFilled =
    mode === 'strongman'
      ? smHasEvent || wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0
      : mode === 'hybrid'
        ? wlRelevant || smHasEvent || wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0
        : wlRelevant;
  let full = false;
  let partialDetail = '';
  if (mode === 'strongman') {
    const hasBase = wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0;
    full = smHasEvent && hasBase;
    if (!smHasEvent) partialDetail = 'нет ни одного стронг-ивента';
    else if (!hasBase) partialDetail = 'нет ПМ приседа/тяги';
  } else if (mode === 'hybrid') {
    const hasLift = wmNum(wm, 'snatch') > 0 || wmNum(wm, 'cleanJerk') > 0 || smHasEvent;
    const hasBase = wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0;
    full = hasLift && hasBase;
    if (!hasLift) partialDetail = 'нет ПМ классики/ивентов';
    else if (!hasBase) partialDetail = 'нет ПМ приседа/тяги';
  } else {
    full = wlMissing.length === 0;
    if (!full) partialDetail = `не заданы: ${wlMissing.join(', ')}`;
  }
  // Происхождение ПМ по ключам: seed-значение, которого нет в user-keys, — демо.
  // Legacy-флаг hasUserWorkMax (без карты ключей) сохраняет старое поведение вызовов.
  const rawUserKeys = input?.userWorkMaxKeys;
  const hasKeyProvenance = rawUserKeys != null;
  const legacyAllUser = !hasKeyProvenance && input?.hasUserWorkMax === true;
  const allDemoKeys = legacyAllUser ? [] : demoWorkMaxKeys(wm, rawUserKeys as SSUserWorkMaxKeys | null | undefined);
  const smRelevant = (k: string) =>
    (SS_SM_EVENT_KEYS as readonly string[]).includes(k) || k === 'backSquat' || k === 'deadlift';
  const wlRelevantKey = (k: string) => (SS_WL_ALL_LIFTS as readonly string[]).includes(k);
  const demoKeys =
    mode === 'strongman'
      ? allDemoKeys.filter(smRelevant)
      : mode === 'hybrid'
        ? allDemoKeys.filter((k) => wlRelevantKey(k) || smRelevant(k))
        : allDemoKeys.filter(wlRelevantKey);
  if (demoKeys.length) {
    checks.push({
      id: 'workmax',
      status: 'warn',
      text: `ПМ — демо-значения по умолчанию (${demoKeys.join(', ')}): введите свои на шаге «1 Параметры».`,
      action: 'params',
      actionLabel: 'К ПМ',
    });
  } else if (full) {
    checks.push({
      id: 'workmax',
      status: 'ok',
      text:
        mode === 'weightlifting'
          ? `ПМ заданы полностью (${filledCount}/${SS_WL_ALL_LIFTS.length})`
          : 'ПМ заданы — веса будут персональными',
    });
  } else if (!anyFilled) {
    checks.push({
      id: 'workmax',
      status: 'warn',
      text: 'ПМ не заданы — веса будут от placeholder 60/80/100/120 (демо); заполните ПМ на шаге «1 Параметры».',
      action: 'params',
      actionLabel: 'К ПМ',
    });
  } else {
    checks.push({
      id: 'workmax',
      status: 'warn',
      text: `ПМ частичны${partialDetail ? ` (${partialDetail})` : ''} — незаданные лифты будут от placeholder 60/80/100/120 (демо); заполните ПМ на шаге «1 Параметры».`,
      action: 'params',
      actionLabel: 'К ПМ',
    });
  }

  // 2. Цикл
  if (input?.cycleId) {
    if (input.cycleBlocked) {
      checks.push({
        id: 'cycle',
        status: 'warn',
        text: `Цикл заблокирован: ${input.cycleBlocked} — нужно подтверждение или другой выбор.`,
        action: 'params',
        actionLabel: 'К параметрам',
        fix: { id: 'clear_cycle', label: 'Сбросить цикл' },
      });
    } else {
      checks.push({
        id: 'cycle',
        status: 'ok',
        text: `Цикл: ${input.cycleTitle || input.cycleId}`,
      });
    }
  } else {
    checks.push({ id: 'cycle', status: 'ok', text: 'Цикл не выбран — параметрический план' });
  }

  // 3. Даты старта/соревнования
  const start = isoLike(input?.startDate);
  const comp = isoLike(input?.competitionDate);
  if (comp && start && start > comp) {
    checks.push({
      id: 'dates',
      status: 'warn',
      text: 'Дата старта позже даты соревнования — тейпер не построится',
      action: 'athlete',
      actionLabel: 'К атлету',
      fix: { id: 'clear_competition_date', label: 'Убрать дату пика' },
    });
  } else if (comp) {
    checks.push({
      id: 'dates',
      status: 'ok',
      text: start
        ? `Дата конкурса ${comp} учтена (старт ${start}) — тейпер привязан к старту`
        : `Дата конкурса ${comp} учтена — тейпер привязан к старту`,
    });
  } else {
    checks.push({ id: 'dates', status: 'ok', text: 'Дата конкурса не задана — тейпер не привязан к дате старта' });
  }

  // 4. Стронг: контест (информационно, не блокирует сборку)
  if (mode === 'strongman') {
    checks.push(
      input?.hasContest
        ? { id: 'contest', status: 'ok', text: 'Контест задан — план строится под ивенты' }
        : { id: 'contest', status: 'warn', text: 'Контест не задан — будет базовый силовой блок' },
    );
  }

  // 5. TP-B-09: проверка боли/флагов (добавляется только если снимок передан).
  if (input?.safety !== undefined && input?.safety !== null) {
    const sf = input.safety;
    if (sf.stop || sf.redFlags) {
      checks.push({
        id: 'safety',
        status: 'warn',
        text: `Красный флаг/стоп${sf.note ? ` (${sf.note})` : ''}: тренировки не продолжать/не повышать — обратиться к врачу.`,
      });
    } else if (!sf.checked) {
      checks.push({
        id: 'safety',
        status: 'warn',
        text: 'Проверка боли/флагов не проводилась — это не значит „всё хорошо“. Отметьте на шаге «Качество».',
      });
    } else if (sf.caution) {
      checks.push({
        id: 'safety',
        status: 'warn',
        text: `Проверка боли/флагов: отмечена осторожность${sf.note ? ` (${sf.note})` : ''} — повышения ограничены.`,
      });
    } else {
      checks.push({
        id: 'safety',
        status: 'ok',
        text: 'Проверка боли/флагов: отметка есть, красных флагов и стопа нет.',
      });
    }
  }

  // 6. TP-B-09: ПЭД-контекст (инфо; объём не меняется, дозы не назначаются).
  if (typeof input?.pedSubstancesCount === 'number' && Number.isFinite(input.pedSubstancesCount)) {
    const n = Math.max(0, Math.trunc(input.pedSubstancesCount));
    checks.push({
      id: 'ped',
      status: 'info',
      text:
        n > 0
          ? `ПЭД-контекст: вещества профиля (${n}) — только предупреждения/дисклеймер; объём не меняется (mrvMult = 1.00), дозы не назначаются.`
          : 'ПЭД-контекст: вещества профиля не указаны — ПЭД-предупреждений нет; объём не меняется (mrvMult = 1.00), дозы не назначаются.',
    });
  }

  // 7. TP-B-09/TP-B-06: лабораторный множитель объёма (инфо).
  if (typeof input?.hasLabMultiplier === 'boolean') {
    checks.push({
      id: 'lab',
      status: 'info',
      text: input.hasLabMultiplier
        ? 'Лабораторный множитель объёма: задан.'
        : 'Лабораторный множитель объёма не задан → 1.00 (нет подтверждённого врачебного входа/данных).',
    });
  }

  return checks;
}

// ─── Quick-start пресеты параметров (заготовки, не рекомендация) ───

export type SSQuickStartId = 'base' | 'pro';
export type SSQuickStartWaveByLift = Record<'snatch' | 'cleanJerk' | 'squat' | 'pull', number>;

export interface SSQuickStartPatch {
  mode?: 'weightlifting' | 'strongman' | 'hybrid';
  goal?: 'strength' | 'hypertrophy' | 'peaking' | 'technique' | 'maintenance';
  level?: 'beginner' | 'intermediate' | 'advanced' | 'enhanced';
  weeks?: number;
  days?: number;
  methodology?: 'compound_first' | 'pre_exhaust' | 'post_exhaust';
  dupMode?: 'off' | 'heavy_light' | 'wave';
  intensityTech?: 'none' | 'cluster';
  volumeWaveScope?: 'all' | 'classics' | 'accessories';
  waveMode?: 'all' | 'byLift';
  volumeWavePct?: number;
  waveByLift?: SSQuickStartWaveByLift;
  autoDeload?: boolean;
  conditioningDay?: boolean;
  cycleId?: string;
}

export interface SSQuickStartPreset {
  id: SSQuickStartId;
  label: string;
  note: string;
  patch: SSQuickStartPatch;
}

/**
 * Готовые заготовки параметров (не рекомендация и не медицинский совет).
 * Не трогают ПМ/workMax, даты, пол/возраст, травмы, оборудование, контест, время сессий.
 */
export const SS_QUICK_STARTS: SSQuickStartPreset[] = [
  {
    id: 'base',
    label: 'Базовый старт',
    note: 'Заготовка параметров (не рекомендация): ТА, сила, 8 нед × 3 дн, база первой, без цикла/волны.',
    patch: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'beginner',
      weeks: 8,
      days: 3,
      methodology: 'compound_first',
      dupMode: 'off',
      intensityTech: 'none',
      volumeWaveScope: 'all',
      waveMode: 'all',
      volumeWavePct: 0,
      waveByLift: { snatch: 0, cleanJerk: 0, squat: 0, pull: 0 },
      autoDeload: true,
      conditioningDay: false,
      cycleId: '',
    },
  },
  {
    id: 'pro',
    label: 'Силовой PRO',
    note: 'Заготовка параметров (не рекомендация): сила, 12 нед × 4 дн, база первой, DUP тяж/лёгк, волна по лифтам ±10%, авто-делод; цикл не выбирается.',
    patch: {
      goal: 'strength',
      level: 'intermediate',
      weeks: 12,
      days: 4,
      methodology: 'compound_first',
      dupMode: 'heavy_light',
      intensityTech: 'none',
      volumeWaveScope: 'all',
      waveMode: 'byLift',
      volumeWavePct: 10,
      waveByLift: { snatch: 10, cleanJerk: 10, squat: 10, pull: 10 },
      autoDeload: true,
      conditioningDay: false,
      cycleId: '',
    },
  },
];

/** Глубокая копия патча пресета (входы/константы не мутируются). */
export function buildSSQuickStartPatch(id: SSQuickStartId): SSQuickStartPatch {
  const preset = SS_QUICK_STARTS.find((p) => p.id === id);
  if (!preset) return {};
  const p = preset.patch;
  return { ...p, ...(p.waveByLift ? { waveByLift: { ...p.waveByLift } } : {}) };
}

/** Честная подпись-дисклеймер пресета («заготовка, не рекомендация»); неизвестный id → ''. */
export function quickStartNote(id: SSQuickStartId): string {
  return SS_QUICK_STARTS.find((p) => p.id === id)?.note || '';
}
