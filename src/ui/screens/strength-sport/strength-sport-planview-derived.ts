/**
 * strength-sport-planview-derived.ts — производные данные витрины плана: сезон, происхождение
 * ПМ, проверка/предупреждения сборки, события medley (вынесено из StrengthSportPlanView.tsx).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { activeSeasonBlockForDate } from '../../../engines/strength-sport/strength-sport-season-planner.engine';
import {
  formatPlanSourceText,
  isPlanSourceShape,
} from '../../../engines/strength-sport/strength-sport-plan-source.engine';
import { validateStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-builder.engine';
import { collectPlaceholderWorkMax, isModeWorkMaxKey, medleyEventsForPlan } from './strength-sport-planview-helpers';
import { demoWorkMaxKeys } from './strength-sport-wizard-nav';

type UseStrengthSportPlanDerivedArgs = {
  plan: StrengthSportPlan;
  annual: any;
  demoAckForId: string | null;
  validationExpanded: boolean;
  buildWarningsExpanded: boolean;
};

export function useStrengthSportPlanDerived({
  plan,
  annual,
  demoAckForId,
  validationExpanded,
  buildWarningsExpanded,
}: UseStrengthSportPlanDerivedArgs) {
  const seasonNow = React.useMemo(() => {
    try {
      return activeSeasonBlockForDate(annual);
    } catch {
      return null;
    }
  }, [annual]);
  const planProvenanceText = formatPlanSourceText(
    plan.source && isPlanSourceShape(plan.source) ? plan.source : undefined,
  );
  // W6B: вещества из снимка входа (только строки-названия; дозы не читаются/не показываются).
  const planPedSubstances = React.useMemo<string[]>(() => {
    const raw = (plan.inputSnapshot as any)?.peds;
    return Array.isArray(raw) ? raw.filter((x: unknown): x is string => typeof x === 'string') : [];
  }, [plan.inputSnapshot]);
  const planPedContext = (plan.inputSnapshot as any)?.pedContext as
    { phase?: 'none' | 'on_cycle' | 'pct' | 'trt' | 'unknown'; contested?: boolean } | undefined;
  const placeholderWorkMax: string[] = collectPlaceholderWorkMax(plan);
  const hasPlaceholderWorkMax = placeholderWorkMax.length > 0;
  // Волна 14: происхождение ПМ по ключам — seed-значения, не отмеченные пользовательскими
  // (включая план на засеянных демо-ПМ, который не ловит placeholder-баннер).
  const demoWorkMax: string[] = (() => {
    const snap = plan.inputSnapshot;
    const wm = snap?.workMax ?? plan.workMax;
    if (!wm) return [];
    const placeholderSet = new Set(placeholderWorkMax);
    return demoWorkMaxKeys(wm, snap?.userWorkMaxKeys)
      .filter((k) => {
        const v = Number((wm as any)[k]);
        return Number.isFinite(v) && v > 0;
      })
      .filter((k) => isModeWorkMaxKey(plan.mode, k))
      .filter((k) => !placeholderSet.has(k));
  })();
  const demoBlocked = hasPlaceholderWorkMax && demoAckForId !== plan.id;
  // Волна 14/15: сводная ПРОВЕРКА текущего плана (errors/warnings живого движка) — компактный блок вверху.
  const planValidation = validateStrengthSportPlan(plan);
  const validationErrors: string[] = Array.isArray(planValidation?.errors) ? planValidation.errors : [];
  const validationWarnings: string[] = Array.isArray(planValidation?.warnings) ? planValidation.warnings : [];
  const validationItems = [
    ...validationErrors.map((text) => ({ kind: 'error' as const, text })),
    ...validationWarnings.map((text) => ({ kind: 'warn' as const, text })),
  ];
  const validationHasMore = validationItems.length > 6;
  const validationShown = validationExpanded ? validationItems : validationItems.slice(0, 6);
  const validationHiddenCount = validationItems.length - validationShown.length;
  // Волна 17 (аудит P2-3): снимок buildWarnings сборки/финализации отдельно от live-проверки:
  // дедуп по точному тексту с live-ошибками/предупреждениями, cap 6 + «ещё K».
  const buildWarningsAll: string[] = Array.isArray(plan.buildWarnings)
    ? plan.buildWarnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
    : [];
  const liveValidationTexts = new Set<string>([...validationErrors, ...validationWarnings]);
  const buildWarningsUnique = buildWarningsAll.filter((w) => !liveValidationTexts.has(w));
  const buildWarningsHasMore = buildWarningsUnique.length > 6;
  const buildWarningsShown = buildWarningsExpanded ? buildWarningsUnique : buildWarningsUnique.slice(0, 6);
  const buildWarningsHiddenCount = buildWarningsUnique.length - buildWarningsShown.length;
  const medleyEvents = medleyEventsForPlan(plan);
  const eventDaysCount = plan.weeksData.filter((w) => w.sessions.some((s) => s.sessionTag === 'event_day')).length;

  return {
    seasonNow,
    planProvenanceText,
    planPedSubstances,
    planPedContext,
    placeholderWorkMax,
    hasPlaceholderWorkMax,
    demoWorkMax,
    demoBlocked,
    planValidation,
    validationErrors,
    validationWarnings,
    validationItems,
    validationHasMore,
    validationShown,
    validationHiddenCount,
    buildWarningsAll,
    liveValidationTexts,
    buildWarningsUnique,
    buildWarningsHasMore,
    buildWarningsShown,
    buildWarningsHiddenCount,
    medleyEvents,
    eventDaysCount,
  };
}
