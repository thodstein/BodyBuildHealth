/**
 * bb-contest-prep-sync.ts — единый слой записи / чтения / миграции Тапера ББ.
 *
 * Движок bb-contest-prep.engine остаётся чистым (без зависимостей от UI/profile).
 * Этот модуль — тонкий мост: профиль ⇄ движок ⇄ событие.
 *
 * Единая точка записи: buildBBContestPrepPlan → goals.bbContestPrepPlan (верс.) +
 * зеркало goals.bbPeakConfig + goals.peakWeek/peakShowDay + событие
 * he-bb-contest-prep-updated (source-поле защищает от петель).
 *
 * Оба входа — ББ-авто и питание — пользуются ею; legacy-ветки мигрируют сюда же.
 */

import { buildBBContestPrepPlan, serializeBBContestPrepPlan, serializeBBPrepConfig, planFromStored, deserializeBBPrepConfig, deserializeBBContestPrepPlan, validateBBContestPrepConfig, configFromPlan, type BBContestPrepConfig, type BBContestPrepPlan, type BuildPrepPlanOpts } from './bb-contest-prep.engine';
import { getProfile, updateProfile } from '../../core/profile-manager';

export const CONTEST_PREP_UPDATED_EVENT = 'he-bb-contest-prep-updated';

export type ContestPrepSource = BBContestPrepPlan['source'];

function mergeContestPrepConfig(base: BBContestPrepConfig, patch: Partial<BBContestPrepConfig>): BBContestPrepConfig {
  const next = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) (next as any)[key] = value;
  }
  return next;
}

export interface SaveContestPrepOpts extends BuildPrepPlanOpts {
  source?: ContestPrepSource;
  preservePlan?: boolean;
}

/**
 * Собрать версионированный план из конфига, сохранить в профиль (оба ключа)
 * и оповестить слушателей. Возвращает план или null при ошибке валидации.
 * Не трогает тренировочный план — его применяет вызывающий (ББ-авто).
 *
 * PRO-3 Э1/D3: если план уже есть, недостающие opts переносятся из него (prepWeeks,
 * taperWeeks, currentCalories, карбс-доза trial, testPeakWeekId, postShowTrack, id) —
 * иначе сохранение из питания пересобирало план дефолтными 12 нед и теряло trial-данные.
 */
export function saveContestPrepEverywhere(
  rawCfg: BBContestPrepConfig,
  opts: SaveContestPrepOpts = {},
): BBContestPrepPlan | null {
  const existing = loadContestPrepPlan();
  const existingCfg = existing ? configFromPlan(existing) : null;
  let mergedCfg: BBContestPrepConfig = existingCfg ? mergeContestPrepConfig(existingCfg, rawCfg) : rawCfg;
  if (existingCfg && rawCfg.showDate && rawCfg.showDate !== existingCfg.showDate && rawCfg.competitions === undefined) {
    mergedCfg = { ...mergedCfg, competitions: undefined, mainCompetitionId: undefined };
  }
  const v = validateBBContestPrepConfig(mergedCfg);
  if (!v.ok) return null;
  if (existing && opts.preservePlan === true) {
    const plan: BBContestPrepPlan = {
      ...existing,
      config: { ...mergedCfg, showDate: existing.showDate, prepWeeks: existing.preparation.weeks, weeksOut: existing.taper.weeks },
    };
    return storeContestPrepPlan(plan, plan.config ?? mergedCfg, { source: opts.source ?? existing.source }) ? plan : null;
  }
  let plan: BBContestPrepPlan;
  try {
    const rebuilt = buildBBContestPrepPlan(mergedCfg, {
      id: opts.id ?? existing?.id,
      prepWeeks: opts.prepWeeks ?? rawCfg.prepWeeks ?? existing?.preparation.weeks,
      taperWeeks: opts.taperWeeks ?? existing?.taper.weeks ?? rawCfg.weeksOut,
      currentCalories: opts.currentCalories ?? existing?.preparation.currentCalories,
      stepsPerDay: opts.stepsPerDay ?? existing?.preparation.stepsPerDay,
      cardioMinutesPerWeek: opts.cardioMinutesPerWeek ?? existing?.preparation.cardioMinutesPerWeek,
      targetRatePctPerWeek: opts.targetRatePctPerWeek ?? existing?.preparation.targetRatePctPerWeek,
      prepVolumeMult: opts.prepVolumeMult ?? existing?.preparation.volumeMult,
      // PRO-3 Э7: паттерн рефидов (1d/2d) не откатывается сохранением из питания
      refeedPattern: opts.refeedPattern ?? existing?.preparation.refeedPattern,
      trainingPlanId: opts.trainingPlanId ?? existing?.trainingPlanId,
      nutritionPlanId: opts.nutritionPlanId ?? existing?.nutritionPlanId,
      testPeakWeekId: opts.testPeakWeekId ?? existing?.testPeakWeekId,
      carbDoseGPerKg: opts.carbDoseGPerKg ?? existing?.peakWeek.carbDoseGPerKg,
      // PRO-3 Э4: lossless карбс-стратегия (undulating/linear не вырождаются в moderate)
      carbLoadStrategy: opts.carbLoadStrategy ?? rawCfg.carbLoadStrategy ?? existing?.peakWeek.carbLoadStrategy,
      postShowTrack: opts.postShowTrack ?? existing?.postShowTrack,
      source: opts.source ?? existing?.source ?? 'bb_auto',
      status: opts.status ?? existing?.status,
    });
    plan = existing
      ? {
          ...rebuilt,
          createdAt: existing.createdAt,
          frozenWeeks: existing.frozenWeeks,
          adjustments: existing.adjustments,
          preparation: {
            ...rebuilt.preparation,
            ...(existing.preparation.breakDates ? { breakDates: existing.preparation.breakDates } : {}),
          },
          peakWeek: {
            ...rebuilt.peakWeek,
            ...(existing.peakWeek.visualAdjust ? { visualAdjust: existing.peakWeek.visualAdjust } : {}),
          },
        }
      : rebuilt;
  } catch {
    return null;
  }
  return storeContestPrepPlan(plan, plan.config ?? mergedCfg, {
    source: opts.source ?? plan.source,
    trainingPlanId: plan.trainingPlanId,
    nutritionPlanId: plan.nutritionPlanId,
  }) ? plan : null;
}

/** Прочитать текущий версионированный план из профиля (с bridge legacy→план). */
export function loadContestPrepPlan(): BBContestPrepPlan | null {
  try {
    const s: any = getProfile().settings as any;
    return planFromStored(s?.goals?.bbContestPrepPlan, s?.goals?.bbPeakConfig, s?.goals, s?.personal);
  } catch {
    return null;
  }
}

/** Прочитать сырой конфиг (без сборки плана) — для редактора. */
export function loadContestPrepConfig(): BBContestPrepConfig | null {
  try {
    const s: any = getProfile().settings as any;
    const plan = planFromStored(s?.goals?.bbContestPrepPlan, s?.goals?.bbPeakConfig, s?.goals, s?.personal);
    if (plan) return configFromPlan(plan);
    const raw = s?.goals?.bbPeakConfig;
    if (raw) return deserializeBBPrepConfig(raw);
    return null;
  } catch {
    return null;
  }
}

export interface StoreContestPrepOpts {
  source?: ContestPrepSource;
  trainingPlanId?: string;
  nutritionPlanId?: string;
}

/**
 * Сохранить УЖЕ СОБРАННЫЙ план + конфиг (единая точка записи для всех поверхностей:
 * ББ-авто, Prep-цикл, питание, SRCBB). Пишет оба ключа профиля и событие.
 * В отличие от saveContestPrepEverywhere — не пересобирает план из конфига,
 * а сохраняет переданный (важно для trial-id/adjustments/updatedAt).
 */
export function storeContestPrepPlan(
  plan: BBContestPrepPlan,
  rawCfg: BBContestPrepConfig,
  opts: StoreContestPrepOpts = {},
): boolean {
  try {
    const cur = getProfile();
    const next: any = JSON.parse(JSON.stringify(cur.settings || {}));
    if (!next.goals) next.goals = {};
    next.goals.bbContestPrepPlan = serializeBBContestPrepPlan(plan);
    next.goals.bbPeakConfig = serializeBBPrepConfig(plan.config ?? rawCfg);
    next.goals.peakWeek = true;
    next.goals.peakShowDay = plan.showDate;
    const saved = updateProfile({ settings: next });
    const persisted = deserializeBBContestPrepPlan(saved?.settings?.goals?.bbContestPrepPlan);
    if (!persisted || persisted.id !== plan.id) return false;
  } catch { return false; }
  try {
    window.dispatchEvent(
      new CustomEvent(CONTEST_PREP_UPDATED_EVENT, {
        detail: {
          prepPlanId: plan.id,
          trainingPlanId: opts.trainingPlanId,
          nutritionPlanId: opts.nutritionPlanId,
          showDate: plan.showDate,
          source: opts.source ?? plan.source ?? 'bb_auto',
        },
      }),
    );
  } catch { /* ignore */ }
  return true;
}

/** Полностью отключить тапер ББ (оба ключа + событие). */
export function clearContestPrepEverywhere(): boolean {
  try {
    const cur = getProfile();
    const next: any = JSON.parse(JSON.stringify(cur.settings || {}));
    if (!next.goals) next.goals = {};
    delete next.goals.bbContestPrepPlan;
    delete next.goals.bbPeakConfig;
    next.goals.peakWeek = false;
    const saved = updateProfile({ settings: next });
    if (saved?.settings?.goals?.bbContestPrepPlan || saved?.settings?.goals?.bbPeakConfig) return false;
  } catch { return false; }
  try {
    window.dispatchEvent(new CustomEvent(CONTEST_PREP_UPDATED_EVENT, { detail: { source: 'clear' } }));
  } catch { /* ignore */ }
  return true;
}

/**
 * Однократная миграция: если версионированного плана нет, но есть легаси-конфиг
 * (bbPeakConfig или даже старые peakWeek/peakShowDay поля) — собрать план и сохранить.
 * Возвращает план, если миграция сработала, иначе null.
 * Идемпотентна: повторно не перестроит, если план уже есть.
 */
export function migrateLegacyContestPrepIfNeeded(opts: BuildPrepPlanOpts = {}): BBContestPrepPlan | null {
  try {
    const s: any = getProfile().settings as any;
    const hasValidPlan = !!deserializeBBContestPrepPlan(s?.goals?.bbContestPrepPlan);
    if (hasValidPlan) return null;
    const plan = planFromStored(s?.goals?.bbContestPrepPlan, s?.goals?.bbPeakConfig, s?.goals, s?.personal, opts);
    if (!plan) return null;
    // planFromStored уже собрал план из конфига в памяти — теперь сохраним его
    if (!storeContestPrepPlan(plan, configFromPlan(plan), { source: 'legacy' })) return null;
    return plan;
  } catch {
    return null;
  }
}

// (PRO-3 Э12: onContestPrepUpdated удалён — слушатели вешают addEventListener напрямую, 0 потребителей.)
