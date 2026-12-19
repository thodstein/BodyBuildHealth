/**
 * weight-goal-meta.ts — единая семантика метаданных цели по весу.
 *
 * Цель по весу живёт в `he_diary_goals.weightKg` и зеркалится в
 * `he_profile_v2.settings.goals.targetWeight`. Чтобы прогресс/ETA
 * (TodayCheckinCard → resolveGoalStartWeight) не привязывался к самому
 * раннему весу навсегда, вместе с целью храним:
 *  • `startWeight` — последний валидный вес дневника на момент установки/смены цели;
 *  • `createdAt` — локальная дата установки/смены цели (YYYY-MM-DD).
 *
 * Правила:
 *  1. Цель задана впервые или изменилась (|Δ| > 1e-6): пишем `weightKg`=target,
 *     `startWeight`=последний валидный вес дневника (если >0; иначе ключ не пишем),
 *     `createdAt`=локальный сегодняшний ISO-день; зеркалим в `settings.goals`.
 *  2. Цель не изменилась: метаданные не трогаем (открытие дневника/ре-рендер с той
 *     же целью не перезаписывает базу и не плодит записи); при расхождении цели
 *     в профиле — досинхронизируем профиль, не затирая его валидные метаданные.
 *  3. Цель очищена: удаляем `weightKg`/`startWeight`/`createdAt` (+legacy `startedAt`)
 *     из `he_diary_goals` и чистим зеркало в `settings.goals` профиля.
 *
 * Профиль пишем через updateSection: он мержит секцию и не режет неизвестные типу
 * ключи (startWeight/createdAt сохраняются в JSON), а TodayCheckinCard их читает.
 */
import { localIsoDate } from '../../../core/local-date';
import { updateProfile, updateSection } from '../../../core/profile-manager';
import type { UnifiedSettings } from '../../../core/types';
import { readLatestDiaryWeight } from './profile-completeness';

export const DIARY_GOALS_KEY = 'he_diary_goals';
const PROFILE_KEY = 'he_profile_v2';
const TARGET_EPS = 1e-6;
const DIARY_WEIGHT_GOAL_KEYS = ['weightKg', 'startWeight', 'createdAt', 'startedAt'] as const;
/** Legacy-плоские ключи цели в корне профиля (`profile.goals.*`, `profile.targetWeight`). */
const LEGACY_ROOT_GOAL_KEYS = ['targetWeight', 'startWeight', 'createdAt', 'startedAt'] as const;
const LEGACY_PROFILE_GOAL_KEYS = ['targetWeight', 'startWeight'] as const;

/** Положительное конечное число из числа/числовой строки; иначе undefined. */
export function positiveWeight(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }
  return undefined;
}

/** Совпадение целей по весу в пределах 1e-6 кг (обе заданы и положительны). */
export function sameWeightTarget(a: number | undefined, b: number | undefined): boolean {
  return a !== undefined && b !== undefined && Math.abs(a - b) <= TARGET_EPS;
}

/** Непустая строка даты/таймстампа (канон — YYYY-MM-DD); иначе undefined. */
function metaDate(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : undefined;
  }
  return undefined;
}

export type WeightGoalMetaAction = 'unchanged' | 'set' | 'rebased' | 'cleared';

export interface WeightGoalMetaInput {
  previousTarget?: unknown;
  existingStartWeight?: unknown;
  existingCreatedAt?: unknown;
  /** Новая цель: >0 — задать/сменить, <=0/undefined — очистить. */
  newTarget?: unknown;
  /** Последний валидный вес дневника (кг); <=0/невалидный — не писать startWeight. */
  latestWeight?: unknown;
  /** Локальная дата YYYY-MM-DD (обычно localIsoDate()). */
  todayIso: string;
}

export interface WeightGoalMetaPlan {
  action: WeightGoalMetaAction;
  /** Нормализованная цель (>0) или undefined при очистке. */
  target: number | undefined;
  /** Значения для he_diary_goals; undefined означает «ключ удалить». */
  weightKg: number | undefined;
  startWeight: number | undefined;
  createdAt: string | undefined;
  /** true — цель/метаданные изменились и требуют записи. */
  changed: boolean;
}

/**
 * Чистая семантика метаданных цели по весу (без обращения к storage).
 * Любые некорректные входные значения трактуются как отсутствующие.
 */
export function planWeightGoalMeta(input: WeightGoalMetaInput): WeightGoalMetaPlan {
  const prevTarget = positiveWeight(input.previousTarget);
  const nextTarget = positiveWeight(input.newTarget);
  const existingStart = positiveWeight(input.existingStartWeight);
  const existingCreated = metaDate(input.existingCreatedAt);
  const today = metaDate(input.todayIso);

  if (nextTarget === undefined) {
    return {
      action: 'cleared',
      target: undefined,
      weightKg: undefined,
      startWeight: undefined,
      createdAt: undefined,
      changed: prevTarget !== undefined || existingStart !== undefined || existingCreated !== undefined,
    };
  }

  if (sameWeightTarget(prevTarget, nextTarget)) {
    return {
      action: 'unchanged',
      target: prevTarget,
      weightKg: prevTarget,
      startWeight: existingStart,
      createdAt: existingCreated,
      changed: false,
    };
  }

  const latest = positiveWeight(input.latestWeight);
  const firstSet = prevTarget === undefined;
  return {
    action: firstSet ? 'set' : 'rebased',
    target: nextTarget,
    weightKg: nextTarget,
    // Первая установка может переиспользовать валидную базу из зеркала профиля
    // (seed из профиля); смена цели всегда пересчитывает базу от последнего веса.
    startWeight: firstSet ? (existingStart ?? latest) : latest,
    createdAt: firstSet ? (existingCreated ?? today) : today,
    changed: true,
  };
}

function safeParseObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Текущий объект he_diary_goals (битый JSON/массив/пусто → {}). */
export function readDiaryGoalsObject(): Record<string, unknown> {
  try {
    if (typeof localStorage === 'undefined') return {};
    return safeParseObject(localStorage.getItem(DIARY_GOALS_KEY)) ?? {};
  } catch {
    return {};
  }
}

/** Валидные метаданные цели по весу из произвольного объекта (дневник/импорт). */
export interface WeightGoalMetaFields {
  startWeight?: number;
  createdAt?: string;
}

export function readWeightGoalMetaFields(source: unknown): WeightGoalMetaFields {
  const obj = asObject(source);
  return {
    startWeight: positiveWeight(obj.startWeight),
    createdAt: metaDate(obj.createdAt ?? obj.startedAt),
  };
}

/** Записать/очистить метаданные цели в объекте целей, сохраняя остальные ключи. */
export function assignWeightGoalMetaFields(
  target: Record<string, unknown>,
  meta: WeightGoalMetaFields,
): Record<string, unknown> {
  delete target.startWeight;
  delete target.createdAt;
  delete target.startedAt;
  if (meta.startWeight !== undefined) target.startWeight = meta.startWeight;
  if (meta.createdAt !== undefined) target.createdAt = meta.createdAt;
  return target;
}

interface RawProfileGoalSnapshot {
  /** Сырой JSON профиля (null — профиля нет/он битый). */
  rawProfile: Record<string, unknown> | null;
  settingsGoals: Record<string, unknown>;
  flatGoals: Record<string, unknown>;
  target?: number;
  startWeight?: number;
  createdAt?: string;
  settingsTarget?: number;
  settingsStartWeight?: number;
  settingsCreatedAt?: string;
  hasAnyGoalKey: boolean;
  /** Есть legacy-плоские ключи цели в корне (`profile.goals.*`, `profile.targetWeight`). */
  hasLegacyGoalKeys: boolean;
}

function hasOwnGoalKey(obj: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.some((k) => k in obj);
}

function readRawProfileGoalSnapshot(): RawProfileGoalSnapshot {
  let rawProfile: Record<string, unknown> | null = null;
  try {
    if (typeof localStorage !== 'undefined') rawProfile = safeParseObject(localStorage.getItem(PROFILE_KEY));
  } catch {
    rawProfile = null;
  }
  const settings = asObject(rawProfile?.settings);
  const settingsGoals = asObject(settings.goals);
  const flatGoals = asObject(rawProfile?.goals);
  const settingsTarget = positiveWeight(settingsGoals.targetWeight);
  const settingsStartWeight = positiveWeight(settingsGoals.startWeight);
  const settingsCreatedAt = metaDate(settingsGoals.createdAt ?? settingsGoals.startedAt);
  const target = settingsTarget ?? positiveWeight(flatGoals.targetWeight) ?? positiveWeight(rawProfile?.targetWeight);
  const startWeight =
    settingsStartWeight ?? positiveWeight(flatGoals.startWeight) ?? positiveWeight(rawProfile?.startWeight);
  const createdAt = settingsCreatedAt ?? metaDate(flatGoals.createdAt ?? flatGoals.startedAt);
  const hasKey = (obj: Record<string, unknown>) =>
    DIARY_WEIGHT_GOAL_KEYS.some((k) => k in obj) || 'targetWeight' in obj;
  const hasLegacyGoalKeys =
    hasOwnGoalKey(flatGoals, LEGACY_ROOT_GOAL_KEYS) || hasOwnGoalKey(rawProfile ?? {}, LEGACY_PROFILE_GOAL_KEYS);
  return {
    rawProfile,
    settingsGoals,
    flatGoals,
    target,
    startWeight,
    createdAt,
    settingsTarget,
    settingsStartWeight,
    settingsCreatedAt,
    hasAnyGoalKey: hasKey(settingsGoals) || hasKey(flatGoals) || hasLegacyGoalKeys,
    hasLegacyGoalKeys,
  };
}

function buildProfileGoalPatch(
  plan: WeightGoalMetaPlan,
  diaryStartWeight: number | undefined,
  diaryCreatedAt: string | undefined,
  snapshot: RawProfileGoalSnapshot,
): Record<string, unknown> | null {
  if (plan.target !== undefined) {
    const target = plan.target;
    const sameProfileTarget = sameWeightTarget(snapshot.target, target);
    if (sameProfileTarget) {
      // Цель в профиле уже та же: валидные метаданные профиля сохраняем
      // (эффект открытия дневника не перезаписывает базу), добираем только
      // отсутствующие значения (включая миграцию legacy-плоских ключей в settings.goals)
      // и канонизируем targetWeight.
      const desiredStart = plan.action === 'unchanged' ? (diaryStartWeight ?? snapshot.startWeight) : plan.startWeight;
      const desiredCreated = plan.action === 'unchanged' ? (diaryCreatedAt ?? snapshot.createdAt) : plan.createdAt;
      const patch: Record<string, unknown> = {};
      if (!sameWeightTarget(snapshot.settingsTarget, target)) {
        patch.targetWeight = target;
      }
      if (snapshot.settingsStartWeight === undefined && desiredStart !== undefined) patch.startWeight = desiredStart;
      if (snapshot.settingsCreatedAt === undefined && desiredCreated !== undefined) patch.createdAt = desiredCreated;
      return Object.keys(patch).length > 0 ? patch : null;
    }
    // Цель в профиле другая/не задана — зеркалим цель и актуальные метаданные
    // дневника; undefined в патче удаляет устаревшие ключи при записи JSON.
    return {
      targetWeight: target,
      startWeight: plan.startWeight,
      createdAt: plan.createdAt,
      startedAt: undefined,
    };
  }

  const hasProfileGoalData =
    snapshot.target !== undefined ||
    snapshot.startWeight !== undefined ||
    snapshot.createdAt !== undefined ||
    snapshot.hasAnyGoalKey ||
    snapshot.hasLegacyGoalKeys;
  if (!hasProfileGoalData) return null;
  return {
    targetWeight: undefined,
    startWeight: undefined,
    createdAt: undefined,
    startedAt: undefined,
  };
}

function goalsEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const av = a[k];
    const bv = b[k];
    if (av === undefined && bv === undefined) continue;
    if (av !== bv) return false;
  }
  return true;
}

interface ProfileGoalsWriteResult {
  ok: boolean;
  written: boolean;
}

/**
 * Записать патч settings.goals в профиль ОДНИМ сохранением (updateProfile),
 * заодно очистив legacy-плоские ключи цели в корне профиля. undefined в патче
 * удаляет ключ; при отсутствии реальных изменений запись не делается.
 * Битый/отсутствующий профиль обслуживает updateSection (прежняя семантика).
 */
function writeProfileGoalsPatch(
  patch: Record<string, unknown> | null,
  snapshot: RawProfileGoalSnapshot,
): ProfileGoalsWriteResult {
  const rawProfile = snapshot.rawProfile;
  if (rawProfile) {
    const settings = asObject(rawProfile.settings);
    const currentGoals = asObject(settings.goals);
    const nextGoals: Record<string, unknown> = { ...currentGoals };
    if (patch) {
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) delete nextGoals[k];
        else nextGoals[k] = v;
      }
    }
    const goalsChanged = !goalsEqual(currentGoals, nextGoals);
    if (!goalsChanged && !snapshot.hasLegacyGoalKeys) return { ok: true, written: false };
    const nextSettings = { ...settings, goals: nextGoals };
    const ctx: Record<string, unknown> = { settings: nextSettings };
    if ('goals' in rawProfile) {
      const flat = asObject(rawProfile.goals);
      const nextFlat: Record<string, unknown> = { ...flat };
      for (const k of LEGACY_ROOT_GOAL_KEYS) delete nextFlat[k];
      ctx.goals = Object.keys(nextFlat).length > 0 ? nextFlat : undefined;
    }
    for (const k of LEGACY_PROFILE_GOAL_KEYS) {
      if (k in rawProfile) ctx[k] = undefined;
    }
    try {
      updateProfile(ctx as any);
      return { ok: true, written: true };
    } catch {
      return { ok: false, written: false };
    }
  }
  if (!patch) return { ok: true, written: false };
  // Очистка без существующего профиля — не создаём пустой профиль.
  const hasDefined = Object.values(patch).some((v) => v !== undefined);
  if (!hasDefined) return { ok: true, written: false };
  try {
    updateSection('goals', patch as unknown as Partial<UnifiedSettings['goals']>);
    return { ok: true, written: true };
  } catch {
    return { ok: false, written: false };
  }
}

function writeDiaryGoalsObject(next: Record<string, unknown>): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(DIARY_GOALS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export interface ApplyWeightGoalOptions {
  /** Последний валидный вес дневника; по умолчанию читается из he_weight_log. */
  latestWeight?: unknown;
  /** Локальная дата YYYY-MM-DD; по умолчанию localIsoDate(). */
  todayIso?: string;
}

export interface WeightGoalApplyResult {
  action: WeightGoalMetaAction;
  target: number | undefined;
  startWeight: number | undefined;
  createdAt: string | undefined;
  /** true — he_diary_goals был записан. */
  diaryWritten: boolean;
  /** true — settings.goals в he_profile_v2 был записан. */
  profileWritten: boolean;
  /** false — запись в дневник/профиль не удалась; UI обязан честно сообщить об ошибке. */
  ok: boolean;
  error?: 'diary_write_failed' | 'profile_write_failed';
}

/**
 * Применить изменение целевого веса: обновить метаданные в he_diary_goals
 * и зеркало в settings.goals профиля. При сбое записи дневника (quota) зеркало
 * профиля НЕ пишется; возвращается ok=false/error для честного статуса в UI.
 * Битое хранилище не роняет вызов.
 */
export function applyWeightGoalMeta(newTarget: unknown, options: ApplyWeightGoalOptions = {}): WeightGoalApplyResult {
  const diary = readDiaryGoalsObject();
  const snapshot = readRawProfileGoalSnapshot();
  const previousTarget = positiveWeight(diary.weightKg);
  const nextTarget = positiveWeight(newTarget);
  const diaryStartWeight = positiveWeight(diary.startWeight);
  const diaryCreatedAt = metaDate(diary.createdAt ?? diary.startedAt);
  let existingStartWeight = diaryStartWeight;
  let existingCreatedAt = diaryCreatedAt;
  if (previousTarget === undefined) {
    // Цели в дневнике нет: orphan-метаданные не считаем базой. Если же в профиле
    // уже есть та же цель с валидной базой — сеем её в дневник как есть,
    // а не выдумываем latest/today (иначе профиль-база перетирается).
    existingStartWeight = undefined;
    existingCreatedAt = undefined;
    if (nextTarget !== undefined && sameWeightTarget(snapshot.target, nextTarget)) {
      existingStartWeight = snapshot.startWeight;
      existingCreatedAt = snapshot.createdAt;
    }
  }
  const latestWeight = 'latestWeight' in options ? options.latestWeight : readLatestDiaryWeight();
  const todayRaw = typeof options.todayIso === 'string' ? options.todayIso.trim() : '';
  const todayIso = todayRaw || localIsoDate();

  const plan = planWeightGoalMeta({
    previousTarget,
    existingStartWeight,
    existingCreatedAt,
    newTarget,
    latestWeight,
    todayIso,
  });
  const resultBase = {
    action: plan.action,
    target: plan.target,
    startWeight: plan.action === 'unchanged' ? existingStartWeight : plan.startWeight,
    createdAt: plan.action === 'unchanged' ? existingCreatedAt : plan.createdAt,
  };

  let diaryWritten = false;
  let diaryWriteFailed = false;
  if (plan.action === 'set' || plan.action === 'rebased') {
    const next: Record<string, unknown> = { ...diary, weightKg: plan.target };
    if (plan.startWeight !== undefined) next.startWeight = plan.startWeight;
    else delete next.startWeight;
    if (plan.createdAt !== undefined) next.createdAt = plan.createdAt;
    else delete next.createdAt;
    delete next.startedAt;
    diaryWritten = writeDiaryGoalsObject(next);
    if (!diaryWritten) diaryWriteFailed = true;
  } else if (plan.action === 'cleared') {
    const touched = DIARY_WEIGHT_GOAL_KEYS.some((k) => k in diary);
    if (touched) {
      const next: Record<string, unknown> = { ...diary };
      for (const k of DIARY_WEIGHT_GOAL_KEYS) delete next[k];
      diaryWritten = writeDiaryGoalsObject(next);
      if (!diaryWritten) diaryWriteFailed = true;
    }
  }
  if (diaryWriteFailed) {
    // Дневник не записан — профиль не зеркалим, чтобы не оставить рассинхрон.
    return {
      ...resultBase,
      diaryWritten: false,
      profileWritten: false,
      ok: false,
      error: 'diary_write_failed',
    };
  }

  const patch = buildProfileGoalPatch(plan, diaryStartWeight, diaryCreatedAt, snapshot);
  const writeRes = writeProfileGoalsPatch(patch, snapshot);
  return {
    ...resultBase,
    diaryWritten,
    profileWritten: writeRes.written,
    ok: writeRes.ok,
    error: writeRes.ok ? undefined : 'profile_write_failed',
  };
}

/**
 * Зеркало импортированных целей дневника в settings.goals профиля:
 * target + выбранные метаданные; при отсутствии target цель и метаданные
 * снимаются из профиля (включая legacy-плоские ключи в корне).
 * Возвращает false при ошибке записи (quota/битый профиль).
 */
export function mirrorWeightGoalToProfile(finalTarget: unknown, meta?: WeightGoalMetaFields): boolean {
  const target = positiveWeight(finalTarget);
  const normalizedMeta = readWeightGoalMetaFields(meta ?? {});
  const snapshot = readRawProfileGoalSnapshot();
  const patch: Record<string, unknown> =
    target !== undefined
      ? {
          targetWeight: target,
          startWeight: normalizedMeta.startWeight,
          createdAt: normalizedMeta.createdAt,
          startedAt: undefined,
        }
      : {
          targetWeight: undefined,
          startWeight: undefined,
          createdAt: undefined,
          startedAt: undefined,
        };
  return writeProfileGoalsPatch(patch, snapshot).ok;
}
