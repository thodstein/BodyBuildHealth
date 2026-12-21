/**
 * support-plan/scenarios.ts — снимки расчёта поддержки и сравнение «что изменилось».
 *
 * Зачем: у калькулятора поддержки не было истории сценариев и A/B-сравнения
 * (аудит `CALCULATOR-HUBS-PROFESSIONAL-AUDIT-PLAN.md` §6.4): «Сохранить» писал
 * только список веществ в избранное, а смена веса/фазы/анализов/опций не
 * оставляла следа. Здесь — чистое ядро: снимок состояния анкеты (полный
 * `CalculatorState`), безопасное чтение/запись в localStorage и детерминированный
 * diff двух расчётов по фактическому плану (`runSupportUnified`, тот же движок,
 * что у экрана).
 *
 * Числа не выдумываются: риск и дозы берутся из плана, который строит движок.
 * Снимок — это состояние входа, поэтому сравнение «было → стало» пересчитывает
 * оба состояния одним текущим движком и не хранит устаревшую копию результата.
 */
import { runSupportUnified } from './index';
import { currentLabSlice } from './lab-slice';
import { canonId } from './shared-constants';
import type { CalculatorState, PlanResult } from './types';

export const SUPPORT_SCENARIOS_KEY = 'he_support_scenarios_v1';
export const MAX_SUPPORT_SCENARIOS = 5;
/**
 * H12: кэш сводок сценариев (в памяти вкладки). Сводка зависит от самого
 * состояния, недели и двух ключей localStorage, которые читает движок
 * (`calculateSupportTZ` → препараты профиля; `nutritionDiaryTotalsToday` → рацион),
 * поэтому они входят в ключ — после загрузки сценария или смены профиля кэш
 * не отдаёт устаревшие числа. Сброс — `clearSupportSummaryCache()`.
 */
export const SUPPORT_SUMMARY_CACHE_MAX = 16;
/** Ключ одноразовой загрузки сценария из избранного (читает AutoCalculator при монтировании). */
export const PENDING_SCENARIO_LOAD_KEY = 'he_support_pending_scenario_v1';

/** Минимальный контракт хранилища: localStorage или тестовая заглушка. */
export interface ScenarioStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SupportScenario {
  id: string;
  name: string;
  savedAt: number;
  courseWeek?: number;
  /** Снимок `CalculatorState` (плоский JSON-объект). Нормализуется UI при загрузке. */
  state: Record<string, unknown>;
}

export interface SupportScenarioItem {
  id: string;
  name: string;
  dose: string;
}

export interface SupportScenarioSummary {
  phase: string;
  courseWeek: number;
  weight?: number;
  age?: number;
  sex?: string;
  riskBefore: number;
  riskAfter: number;
  riskStatus?: string;
  items: SupportScenarioItem[];
  labDate: string | null;
  protocolWarningsCount: number;
}

export interface SupportScenarioDoseChange {
  id: string;
  name: string;
  from: string;
  to: string;
}

export interface SupportScenarioDiff {
  added: SupportScenarioItem[];
  removed: SupportScenarioItem[];
  doseChanges: SupportScenarioDoseChange[];
  baseCount: number;
  nextCount: number;
  riskBeforeDelta: number;
  riskAfterDelta: number;
  baseRiskBefore: number;
  baseRiskAfter: number;
  nextRiskBefore: number;
  nextRiskAfter: number;
  riskStatusFrom?: string;
  riskStatusTo?: string;
  phaseFrom: string;
  phaseTo: string;
  phaseChanged: boolean;
  courseWeekFrom: number;
  courseWeekTo: number;
  courseWeekChanged: boolean;
  weightFrom?: number;
  weightTo?: number;
  weightChanged: boolean;
  ageFrom?: number;
  ageTo?: number;
  ageChanged: boolean;
  sexFrom?: string;
  sexTo?: string;
  sexChanged: boolean;
  labDateFrom: string | null;
  labDateTo: string | null;
  labDateChanged: boolean;
  identical: boolean;
}

export type SaveScenarioResult =
  | { ok: true; scenario: SupportScenario; scenarios: SupportScenario[] }
  | { ok: false; reason: 'limit' | 'storage' | 'invalid'; scenarios: SupportScenario[] };

type StateLike = {
  goals?: { cycleWeeks?: number };
  pharma?: { phase?: string; aas?: Array<{ weeks?: number }> };
  profile?: { weight?: number; age?: number; sex?: string };
  labs?: CalculatorState['labs'];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function resolveStorage(storage?: ScenarioStorage | null): ScenarioStorage | null {
  if (storage === null) return null;
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(storage: ScenarioStorage | null): SupportScenario[] {
  if (!storage) return [];
  let parsed: unknown;
  try {
    const raw = storage.getItem(SUPPORT_SCENARIOS_KEY);
    if (!raw) return [];
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: SupportScenario[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim()) continue;
    if (seen.has(item.id)) continue;
    if (typeof item.savedAt !== 'number' || !Number.isFinite(item.savedAt)) continue;
    if (!isRecord(item.state)) continue;
    const name =
      typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 80) : `Сценарий ${out.length + 1}`;
    const courseWeek =
      typeof item.courseWeek === 'number' && Number.isFinite(item.courseWeek) && item.courseWeek > 0
        ? Math.round(item.courseWeek)
        : undefined;
    seen.add(item.id);
    out.push({ id: item.id, name, savedAt: item.savedAt, courseWeek, state: item.state });
    if (out.length >= MAX_SUPPORT_SCENARIOS) break;
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

function writeRaw(storage: ScenarioStorage | null, scenarios: SupportScenario[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SUPPORT_SCENARIOS_KEY, JSON.stringify(scenarios));
    return true;
  } catch {
    return false;
  }
}

/** Безопасное чтение: битый JSON/чужие записи не роняют экран, возвращается только валидное. */
export function readSupportScenarios(storage?: ScenarioStorage | null): SupportScenario[] {
  return readRaw(resolveStorage(storage));
}

/**
 * Сохранить снимок текущего состояния. Лимит `MAX_SUPPORT_SCENARIOS` не
 * вытесняет старые сценарии молча — возвращается `{ ok: false, reason: 'limit' }`.
 */
export function saveSupportScenario(
  input: { state: unknown; courseWeek?: number; name?: string; now?: number },
  storage?: ScenarioStorage | null,
): SaveScenarioResult {
  const store = resolveStorage(storage);
  const scenarios = readRaw(store);
  if (!isRecord(input.state)) return { ok: false, reason: 'invalid', scenarios };
  if (scenarios.length >= MAX_SUPPORT_SCENARIOS) return { ok: false, reason: 'limit', scenarios };
  const now =
    typeof input.now === 'number' && Number.isFinite(input.now) ? Math.round(input.now) : Math.round(Date.now());
  let cloned: unknown;
  try {
    cloned = JSON.parse(JSON.stringify(input.state));
  } catch {
    return { ok: false, reason: 'storage', scenarios };
  }
  if (!isRecord(cloned)) return { ok: false, reason: 'invalid', scenarios };
  let id = `sc_${now}`;
  let suffix = 2;
  while (scenarios.some((s) => s.id === id)) {
    id = `sc_${now}_${suffix}`;
    suffix += 1;
  }
  const name =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim().slice(0, 80)
      : `Сценарий ${scenarios.length + 1}`;
  const courseWeek =
    typeof input.courseWeek === 'number' && Number.isFinite(input.courseWeek) && input.courseWeek > 0
      ? Math.round(input.courseWeek)
      : undefined;
  const scenario: SupportScenario = { id, name, savedAt: now, courseWeek, state: cloned };
  const next = [scenario, ...scenarios].sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_SUPPORT_SCENARIOS);
  if (!writeRaw(store, next)) return { ok: false, reason: 'storage', scenarios };
  return { ok: true, scenario, scenarios: next };
}

export function deleteSupportScenario(id: string, storage?: ScenarioStorage | null): SupportScenario[] {
  const store = resolveStorage(storage);
  const next = readRaw(store).filter((s) => s.id !== id);
  writeRaw(store, next);
  return next;
}

export function renameSupportScenario(id: string, name: string, storage?: ScenarioStorage | null): SupportScenario[] {
  const trimmed = String(name || '')
    .trim()
    .slice(0, 80);
  const store = resolveStorage(storage);
  const current = readRaw(store);
  if (!trimmed) return current;
  const next = current.map((s) => (s.id === id ? { ...s, name: trimmed } : s));
  writeRaw(store, next);
  return next;
}

export function clearSupportScenarios(storage?: ScenarioStorage | null): SupportScenario[] {
  const store = resolveStorage(storage);
  writeRaw(store, []);
  return [];
}

export interface PendingScenarioLoad {
  state: Record<string, unknown>;
  courseWeek?: number;
  name?: string;
  ts: number;
}

/**
 * H6: избранное ↔ сценарий. Кладет полный снимок в одноразовый ключ, который
 * забирает AutoCalculator при монтировании (навигация из избранного перемонтирует
 * калькулятор, а `hydrateState` не восстанавливает profile/pharma/goals из
 * `he_autocalc_state`).
 */
export function writePendingScenarioLoad(
  input: { state: unknown; courseWeek?: number; name?: string; now?: number },
  storage?: ScenarioStorage | null,
): boolean {
  const store = resolveStorage(storage);
  if (!store || !isRecord(input.state)) return false;
  try {
    const payload: PendingScenarioLoad = {
      state: JSON.parse(JSON.stringify(input.state)) as Record<string, unknown>,
      courseWeek:
        typeof input.courseWeek === 'number' && Number.isFinite(input.courseWeek) && input.courseWeek > 0
          ? Math.round(input.courseWeek)
          : undefined,
      name: typeof input.name === 'string' ? input.name.trim().slice(0, 80) : undefined,
      ts: typeof input.now === 'number' && Number.isFinite(input.now) ? Math.round(input.now) : Date.now(),
    };
    store.setItem(PENDING_SCENARIO_LOAD_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** Читает и удаляет одноразовый снимок; битый/пустой → null. */
export function consumePendingScenarioLoad(storage?: ScenarioStorage | null): PendingScenarioLoad | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(PENDING_SCENARIO_LOAD_KEY);
    if (!raw) return null;
    store.setItem(PENDING_SCENARIO_LOAD_KEY, '');
    try {
      (store as ScenarioStorage & { removeItem?: (k: string) => void }).removeItem?.(PENDING_SCENARIO_LOAD_KEY);
    } catch {
      /* хранилище без removeItem — пустая строка уже не читается */
    }
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.state)) return null;
    const courseWeek =
      typeof parsed.courseWeek === 'number' && Number.isFinite(parsed.courseWeek) && parsed.courseWeek > 0
        ? Math.round(parsed.courseWeek)
        : undefined;
    return {
      state: parsed.state,
      courseWeek,
      name: typeof parsed.name === 'string' ? parsed.name : undefined,
      ts: typeof parsed.ts === 'number' && Number.isFinite(parsed.ts) ? parsed.ts : Date.now(),
    };
  } catch {
    return null;
  }
}

/** Неделя курса по тому же правилу, что в AutoCalculator (`effectiveWeek`). */
export function effectiveScenarioWeek(state: StateLike | null | undefined): number {
  const cycleWeeks = Number(state?.goals?.cycleWeeks) || 12;
  const aas = Array.isArray(state?.pharma?.aas) ? state!.pharma!.aas! : [];
  const maxAas = aas.reduce((max, a) => Math.max(max, Number(a?.weeks) || 12), 1);
  return Math.max(1, Math.min(cycleWeeks, Math.max(maxAas, 6)));
}

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export interface SupportSummaryCacheStats {
  size: number;
  hits: number;
  misses: number;
  max: number;
}

const _summaryCache = new Map<string, SupportScenarioSummary>();
const _summaryCacheStats = { hits: 0, misses: 0 };
const SUMMARY_CONTEXT_KEYS = ['he_profile_v2', 'nutrition_diary_v2'] as const;

/** Очистить кэш сводок (тесты, смена движка, ручной сброс). */
export function clearSupportSummaryCache(): void {
  _summaryCache.clear();
  _summaryCacheStats.hits = 0;
  _summaryCacheStats.misses = 0;
}

export function getSupportSummaryCacheStats(): SupportSummaryCacheStats {
  return { ..._summaryCacheStats, size: _summaryCache.size, max: SUPPORT_SUMMARY_CACHE_MAX };
}

function stableStringifyKey(value: unknown, seen: WeakSet<object>): string {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'number') return Number.isFinite(value as number) ? String(value) : 'null';
  if (t === 'string') return JSON.stringify(value);
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'undefined' || t === 'function' || t === 'symbol') return 'undefined';
  if (t === 'bigint') return JSON.stringify(String(value));
  if (Array.isArray(value)) {
    if (seen.has(value)) return '"__cycle"';
    seen.add(value);
    const out = `[${value.map((v) => stableStringifyKey(v, seen)).join(',')}]`;
    seen.delete(value);
    return out;
  }
  if (t === 'object') {
    const obj = value as Record<string, unknown>;
    if (seen.has(obj)) return '"__cycle"';
    seen.add(obj);
    const keys = Object.keys(obj).sort();
    const out = `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringifyKey(obj[k], seen)}`).join(',')}}`;
    seen.delete(obj);
    return out;
  }
  return 'null';
}

/** FNV-1a 32-bit → hex; два прохода с разными seed для короткого ключа без colлизий на практике. */
function hashText(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function summaryContextFingerprint(): string {
  const parts: string[] = [];
  for (const key of SUMMARY_CONTEXT_KEYS) {
    let raw = '';
    try {
      raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) || '' : '';
    } catch {
      raw = '';
    }
    parts.push(`${key}=${raw.length}:${hashText(raw)}`);
  }
  // Рацион «за сегодня» зависит от календарного дня — включаем локальную дату.
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  parts.push(`day=${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  return parts.join('|');
}

/** Ключ кэша сводки: состояние + неделя + внешний контекст, который читает движок. */
export function buildSupportSummaryCacheKey(state: unknown, courseWeek?: number): string {
  const stateKey = stableStringifyKey({ state, courseWeek: courseWeek ?? null }, new WeakSet<object>());
  return `${hashText(stateKey)}|${summaryContextFingerprint()}`;
}

/**
 * Сводка состояния: план, дозы, риск — из `runSupportUnified`, без собственных
 * чисел. Бросает Error, если движок вернул `error` (UI показывает «не удалось
 * рассчитать», а не выдуманные нули). H12: результат кэшируется по хэшу
 * состояния + недели + контекста localStorage; ошибки не кэшируются.
 */
export function summarizeSupportState(state: CalculatorState, courseWeek?: number): SupportScenarioSummary {
  const cacheKey = buildSupportSummaryCacheKey(state, courseWeek);
  const cached = _summaryCache.get(cacheKey);
  if (cached) {
    _summaryCacheStats.hits += 1;
    // LRU: переносим ключ в конец.
    _summaryCache.delete(cacheKey);
    _summaryCache.set(cacheKey, cached);
    return cached;
  }
  _summaryCacheStats.misses += 1;
  const week =
    typeof courseWeek === 'number' && Number.isFinite(courseWeek) && courseWeek > 0
      ? Math.round(courseWeek)
      : effectiveScenarioWeek(state as unknown as StateLike);
  const plan: PlanResult = runSupportUnified({ ...state, courseWeek: week } as CalculatorState);
  if (plan.error) throw new Error(plan.error);
  const seen = new Set<string>();
  const items: SupportScenarioItem[] = [];
  for (const s of plan.substances || []) {
    const id = canonId(s.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({ id, name: s.name || id, dose: s.doseDisplay || '' });
  }
  items.sort((a, b) => a.id.localeCompare(b.id));
  const slice = currentLabSlice(state.labs);
  const profile = state.profile || ({} as CalculatorState['profile']);
  const summary: SupportScenarioSummary = {
    phase: String(state.pharma?.phase || 'course'),
    courseWeek: week,
    weight: finiteOrUndefined(profile.weight),
    age: finiteOrUndefined(profile.age),
    sex: typeof profile.sex === 'string' ? profile.sex : undefined,
    riskBefore: Math.round(plan.overallRiskBefore),
    riskAfter: Math.round(plan.overallRiskAfter),
    riskStatus: plan.riskStatus,
    items,
    labDate: slice?.date ? String(slice.date) : null,
    protocolWarningsCount: Array.isArray(plan.protocolWarnings) ? plan.protocolWarnings.length : 0,
  };
  _summaryCache.set(cacheKey, summary);
  if (_summaryCache.size > SUPPORT_SUMMARY_CACHE_MAX) {
    const oldest = _summaryCache.keys().next().value;
    if (oldest !== undefined) _summaryCache.delete(oldest);
  }
  return summary;
}

/**
 * H12: прогрев кэша (idle в UI или явный вызов). Ошибка движка не пробрасывается —
 * это фоновая оптимизация, а не расчёт; false означает «не прогрелось».
 */
export function warmSupportSummary(state: CalculatorState, courseWeek?: number): boolean {
  if (!state || typeof state !== 'object') return false;
  try {
    summarizeSupportState(state, courseWeek);
    return true;
  } catch {
    return false;
  }
}

/** Что изменилось от `base` (было) к `next` (стало): состав, дозы, риск, входы. */
export function compareSupportScenarios(
  base: SupportScenarioSummary,
  next: SupportScenarioSummary,
): SupportScenarioDiff {
  const baseMap = new Map(base.items.map((i) => [i.id, i]));
  const nextMap = new Map(next.items.map((i) => [i.id, i]));
  const added = next.items.filter((i) => !baseMap.has(i.id));
  const removed = base.items.filter((i) => !nextMap.has(i.id));
  const doseChanges: SupportScenarioDoseChange[] = [];
  for (const item of next.items) {
    const before = baseMap.get(item.id);
    if (before && before.dose !== item.dose) {
      doseChanges.push({ id: item.id, name: item.name, from: before.dose, to: item.dose });
    }
  }
  const riskBeforeDelta = next.riskBefore - base.riskBefore;
  const riskAfterDelta = next.riskAfter - base.riskAfter;
  const phaseChanged = base.phase !== next.phase;
  const courseWeekChanged = base.courseWeek !== next.courseWeek;
  const weightChanged = base.weight !== next.weight;
  const ageChanged = base.age !== next.age;
  const sexChanged = base.sex !== next.sex;
  const labDateChanged = (base.labDate || null) !== (next.labDate || null);
  const riskStatusChanged = (base.riskStatus || '') !== (next.riskStatus || '');
  const identical =
    added.length === 0 &&
    removed.length === 0 &&
    doseChanges.length === 0 &&
    riskBeforeDelta === 0 &&
    riskAfterDelta === 0 &&
    !riskStatusChanged &&
    !phaseChanged &&
    !courseWeekChanged &&
    !weightChanged &&
    !ageChanged &&
    !sexChanged &&
    !labDateChanged;
  return {
    added,
    removed,
    doseChanges,
    baseCount: base.items.length,
    nextCount: next.items.length,
    riskBeforeDelta,
    riskAfterDelta,
    baseRiskBefore: base.riskBefore,
    baseRiskAfter: base.riskAfter,
    nextRiskBefore: next.riskBefore,
    nextRiskAfter: next.riskAfter,
    riskStatusFrom: base.riskStatus,
    riskStatusTo: next.riskStatus,
    phaseFrom: base.phase,
    phaseTo: next.phase,
    phaseChanged,
    courseWeekFrom: base.courseWeek,
    courseWeekTo: next.courseWeek,
    courseWeekChanged,
    weightFrom: base.weight,
    weightTo: next.weight,
    weightChanged,
    ageFrom: base.age,
    ageTo: next.age,
    ageChanged,
    sexFrom: base.sex,
    sexTo: next.sex,
    sexChanged,
    labDateFrom: base.labDate || null,
    labDateTo: next.labDate || null,
    labDateChanged,
    identical,
  };
}
