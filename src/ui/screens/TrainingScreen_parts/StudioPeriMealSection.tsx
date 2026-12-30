/** StudioPeriMealSection.tsx — раздел «До и после тренировки» студии восстановления.
 *
 * Симметричная пара «До тренировки» / «После тренировки» + строка «Во время» на
 * том же движке, что «Питание»: `computePeriWorkoutNutrition` + `resolvePeriBudget`.
 * Ключи `he_peri_sync` / `he_day_plan.peri` / `he_planner_prefs` не меняются;
 * собственных формул нет. PeriWorkoutCard в «Питании» остаётся как есть.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { computePeriWorkoutNutrition } from '../../../engines/nutrition-periworkout.engine';
import {
  readPeriSync,
  subscribePeriSync,
  subscribeRationUpdated,
  requestPeriApply,
  writePeriSync,
  clearPeriSync,
  resolvePeriBudget,
} from '../NutritionScreen_parts/IndividualPlan/planner-peri-budget';
import { readPlannedSession } from '../NutritionScreen_parts/IndividualPlan/planner-planned-tonnage';
import { writePlannerPrefsPatch } from '../NutritionScreen_parts/IndividualPlan/planner-prefs';
import {
  periCaffeineNote,
  periElectrolyteNote,
  suggestPostWorkoutFoods,
  suggestPreWorkoutFoods,
} from '../../../engines/studios/peri-suggestions.engine';
import { appendPeriFoodToDiary, type PeriLogKind } from '../../../engines/studios/peri-diary-log.engine';
import { addMealEntryV2 } from '../NutritionScreen_parts/diary-storage-v2';
import { toastStore } from '../../../core/toast';
import { ActionRow, EmptyState, MetricFigure, Note, StatusTag, Stepper, Worksheet } from './StudioKit';
import { PeriMealSuggestions } from './StudioKidneyPeriExtras';
import { FoodQuickAddSheet } from './FoodQuickAddSheet';

type PeriIntensity = 'low' | 'medium' | 'high';

const INTENSITY_RU: Record<PeriIntensity, string> = {
  low: 'лёгкая',
  medium: 'средняя',
  high: 'высокая',
};

function sourceLabel(source: string | undefined): string {
  if (source === 'plan') return 'из плана тренировок';
  if (source === 'manual') return 'ручной ввод';
  if (source === 'lastSession') return 'по последней сессии';
  return 'нет данных';
}

function notify(msg: string, kind: 'success' | 'warning' | 'info' | 'error' = 'info') {
  try {
    const w = window as unknown as { showToast?: (message: string, type?: string) => void };
    if (typeof w.showToast === 'function') {
      w.showToast(msg, kind);
      return;
    }
    if (kind === 'success') toastStore.success(msg);
    else if (kind === 'warning') toastStore.warning(msg);
    else if (kind === 'error') toastStore.error(msg);
    else toastStore.info(msg);
  } catch {
    /* ignore */
  }
}

export const StudioPeriMealSection: React.FC<{ focus?: string }> = ({ focus }) => {
  const linked = useDataLink();
  const bw =
    Number(linked.profile?.settings?.personal?.weight) || Number((linked.profile?.settings as any)?.weight) || 80;
  const goal =
    linked.profile?.settings?.training?.primaryGoal || (linked.profile?.settings as any)?.primaryGoal || 'strength';
  const training = linked.profile?.settings?.training;
  const pharma = linked.profile?.settings?.pharma;
  const [overrideVol, setOverrideVol] = useState(0);
  const [overrideDur, setOverrideDur] = useState(0);
  const [manualIntensity, setManualIntensity] = useState<PeriIntensity | null>(null);
  const [syncState, setSyncState] = useState(() => readPeriSync());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onSync = () => {
      setSyncState(readPeriSync());
      setTick((v) => v + 1);
    };
    const un1 = subscribePeriSync(onSync);
    const un2 = subscribeRationUpdated(() => setTick((v) => v + 1));
    const onStorage = () => setTick((v) => v + 1);
    window.addEventListener('storage', onStorage);
    return () => {
      un1();
      un2();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const planned = useMemo(() => readPlannedSession(), [tick]);
  const last = useMemo(() => loadSessions()[0], [tick]);

  const inferredIntensity: PeriIntensity =
    (last?.avgIntensity || 0) >= 8
      ? 'high'
      : (last?.avgIntensity || 0) > 0 && (last?.avgIntensity || 0) <= 6
        ? 'low'
        : (training?.minutesPerSession || 60) >= 90
          ? 'high'
          : 'medium';
  const intensity: PeriIntensity = manualIntensity || syncState?.intensity || inferredIntensity;
  const sessionVolume = overrideVol || last?.totalVolume || 0;
  const durationMin = overrideDur || last?.durationMin || 0;
  const hasSessionData = !!(syncState || planned || last || overrideVol > 0 || overrideDur > 0);

  const plan = useMemo(
    () =>
      computePeriWorkoutNutrition({
        sessionVolume,
        durationMin,
        bodyWeight: bw,
        goal,
        intensity,
        ped: {
          hasInsulin: pharma?.hasInsulin,
          hasGH: pharma?.hasGH,
          hasIGF: pharma?.hasIGF,
          insulinIU: pharma?.insulinIU,
          ghIU: pharma?.ghIU,
        },
      }),
    [
      sessionVolume,
      durationMin,
      bw,
      goal,
      intensity,
      pharma?.hasInsulin,
      pharma?.hasGH,
      pharma?.hasIGF,
      pharma?.insulinIU,
      pharma?.ghIU,
    ],
  );

  const fallback = useMemo(() => {
    if (overrideVol > 0 || overrideDur > 0 || manualIntensity) {
      return {
        tonnageKg: sessionVolume,
        durationMin: durationMin || 60,
        intensity,
        source: 'manual' as const,
      };
    }
    if (sessionVolume > 0 || durationMin > 0) {
      return { tonnageKg: sessionVolume, durationMin, intensity, source: 'lastSession' as const };
    }
    if (planned) {
      return {
        tonnageKg: planned.tonnageKg,
        durationMin: planned.durationMin,
        intensity: planned.intensity,
        source: planned.source as any,
        dayLabel: planned.dayLabel,
      };
    }
    return undefined;
  }, [overrideVol, overrideDur, manualIntensity, sessionVolume, durationMin, intensity, planned]);

  const budget = useMemo(
    () =>
      resolvePeriBudget({
        bodyWeight: bw,
        goal,
        stored: syncState,
        ped: {
          hasInsulin: pharma?.hasInsulin,
          hasGH: pharma?.hasGH,
          hasIGF: pharma?.hasIGF,
          insulinIU: pharma?.insulinIU,
          ghIU: pharma?.ghIU,
        },
        fallback,
      }),
    [bw, goal, syncState, fallback, pharma?.hasInsulin, pharma?.hasGH, pharma?.hasIGF, pharma?.insulinIU, pharma?.ghIU],
  );

  const applyPlanSync = useCallback(() => {
    if (!planned) {
      notify('План тренировок не найден — заполните план в разделе «Тренировки»', 'warning');
      return;
    }
    writePeriSync({
      source: planned.source,
      tonnageKg: planned.tonnageKg,
      durationMin: planned.durationMin,
      intensity: planned.intensity,
      sets: planned.sets,
      dayLabel: planned.dayLabel,
      signature: planned.signature,
    });
    try {
      writePlannerPrefsPatch({ periSync: true });
    } catch {
      /* ignore */
    }
    requestPeriApply();
    setTick((v) => v + 1);
    notify('Пери-воркаут синхронизирован с планом тренировок', 'success');
  }, [planned]);

  const resetSync = useCallback(() => {
    clearPeriSync();
    setOverrideVol(0);
    setOverrideDur(0);
    setManualIntensity(null);
    setTick((v) => v + 1);
  }, []);

  const preCarb = hasSessionData ? (budget ? budget.preCarbG : plan.pre.carbsG) : null;
  const postCarb = hasSessionData ? (budget ? budget.postCarbG : plan.post.carbsG) : null;
  const postProtein = hasSessionData ? (budget ? budget.postProteinG : plan.post.proteinG) : null;
  const intraPerH = hasSessionData ? (budget ? budget.intraCarbGPerH : plan.intra.carbsGPerH) : null;
  const intraG =
    hasSessionData && intraPerH != null
      ? budget
        ? budget.intraCarbG
        : Math.round((intraPerH * Math.max(20, durationMin || 60)) / 60)
      : null;
  const fluidPerH = plan.intra.fluidMlPerH;

  const preFoods = useMemo(
    () => (preCarb != null && preCarb > 0 ? suggestPreWorkoutFoods(preCarb, { limit: 3 }) : []),
    [preCarb],
  );
  const postFoods = useMemo(
    () =>
      postCarb != null && postProtein != null && postCarb + postProtein > 0
        ? suggestPostWorkoutFoods(postCarb, postProtein, { limit: 3 })
        : [],
    [postCarb, postProtein],
  );

  // R-06: подсказка → дневник питания (слот «До/После тренировки»), с честным
  // тостом об успехе/ошибке; КБЖУ и запись — в peri-diary-log.engine.
  const logPeriFood = useCallback(
    (kind: PeriLogKind, suggestionId: string) => {
      const list = kind === 'pre' ? preFoods : postFoods;
      const suggestion = list.find((s) => s.id === suggestionId);
      if (!suggestion) {
        notify(`Не удалось найти КБЖУ для ${suggestionId}`, 'error');
        return;
      }
      const result = appendPeriFoodToDiary(suggestion, kind, {
        write: (dateISO, meal, item) => addMealEntryV2(dateISO, meal, item),
      });
      if (result.ok && result.item) {
        notify(`Записано в дневник: ${result.item.name} · ${result.item.kcal} ккал`, 'success');
      } else {
        notify(result.error || `Не удалось найти КБЖУ для ${suggestion.name}`, 'error');
      }
    },
    [preFoods, postFoods],
  );

  const electrolyte = useMemo(
    () =>
      periElectrolyteNote({
        sweatRateLPerHr: (linked.profile?.settings as any)?.lifestyle?.sweatRateLPerHr,
        durationMin: hasSessionData ? durationMin || planned?.durationMin || 0 : undefined,
        bodyWeightKg: bw,
      }),
    [linked.profile, durationMin, planned, bw, hasSessionData],
  );
  // Тайминг приёма кофеина не задан в этой секции — не подставляем «за 1 ч»,
  // иначе примечание печатало бы не указанный пользователем ориентир.
  const caffeine = useMemo(() => periCaffeineNote({ bodyWeightKg: bw }), [bw]);

  const source =
    budget?.meta.source ||
    (manualIntensity || overrideVol || overrideDur
      ? 'manual'
      : syncState
        ? 'plan'
        : planned
          ? 'plan'
          : last
            ? 'lastSession'
            : undefined);
  const shownVol = overrideVol || budget?.meta.tonnageKg || planned?.tonnageKg || last?.totalVolume || 0;
  const shownDur = overrideDur || budget?.meta.durationMin || planned?.durationMin || last?.durationMin || 0;

  return (
    <div className="tstudio-peri-section">
      <Worksheet label="Сессия" desc="Один расчёт на тренировку: источник и настройки">
        <div className="tstudio-row" style={{ marginBottom: 8 }}>
          <StatusTag tone={hasSessionData ? 'ok' : 'neutral'}>
            {hasSessionData ? sourceLabel(source) : 'нет данных'}
          </StatusTag>
          <span className="tstudio-small tstudio-muted">
            вес {bw} кг · цель {goal} · тоннаж{' '}
            {shownVol > 0 ? `${Math.round(shownVol).toLocaleString('ru-RU')} кг` : '—'} ·{' '}
            {shownDur > 0 ? `${Math.round(shownDur)} мин` : '—'} · интенсивность {INTENSITY_RU[intensity]}
          </span>
        </div>
        <ActionRow>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={applyPlanSync}>
            Взять из плана тренировок
          </button>
          <button type="button" className="tstudio-btn" data-kind="ghost" onClick={resetSync}>
            Сбросить
          </button>
        </ActionRow>
        {!hasSessionData && (
          <EmptyState
            title="Нет данных о тренировке"
            hint="Возьмите сессию из плана тренировок или задайте тоннаж/длительность ниже — граммы без данных не выдумываются."
          />
        )}
        <div className="tstudio-grid-3" style={{ marginTop: 10 }}>
          <div>
            <div className="tstudio-small tstudio-muted" style={{ marginBottom: 4 }}>
              Интенсивность
            </div>
            <div className="tstudio-row">
              {(['low', 'medium', 'high'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className="tstudio-btn"
                  data-kind={intensity === id ? 'primary' : undefined}
                  aria-pressed={intensity === id}
                  onClick={() => setManualIntensity(id)}
                >
                  {INTENSITY_RU[id]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="tstudio-small tstudio-muted" style={{ marginBottom: 4 }}>
              Тоннаж, кг
            </div>
            <Stepper
              label="Тоннаж сессии"
              value={overrideVol || Math.round(shownVol)}
              onChange={(v) => setOverrideVol(Math.max(0, Math.min(100000, v)))}
              min={0}
              max={100000}
              step={500}
              unit="кг"
            />
          </div>
          <div>
            <div className="tstudio-small tstudio-muted" style={{ marginBottom: 4 }}>
              Длительность
            </div>
            <Stepper
              label="Длительность сессии"
              value={overrideDur || Math.round(shownDur || 60)}
              onChange={(v) => setOverrideDur(Math.max(0, Math.min(300, v)))}
              min={0}
              max={300}
              step={5}
              unit="мин"
            />
          </div>
        </div>
      </Worksheet>

      <div className="tstudio-grid-2 tstudio-peri-pair">
        <div
          className="tstudio-peri-card"
          data-focus={focus === 'pre' ? 'true' : undefined}
          aria-current={focus === 'pre' ? 'true' : undefined}
        >
          <div className="tstudio-worksheet-label-n">До тренировки</div>
          <MetricFigure
            value={preCarb != null ? preCarb : '—'}
            unit={preCarb != null ? 'г углеводов' : undefined}
            label={plan.pre.timing}
            hint={preCarb != null ? plan.pre.note : 'Нет данных для расчёта'}
          />
          {preFoods.length > 0 && hasSessionData ? (
            <PeriMealSuggestions
              title="Чем закрыть до тренировки"
              suggestions={preFoods}
              onLog={(id) => logPeriFood('pre', id)}
              emptyHint="Подсказки появятся при наличии цели по углеводам"
            />
          ) : null}
        </div>
        <div
          className="tstudio-peri-card"
          data-focus={focus === 'post' ? 'true' : undefined}
          aria-current={focus === 'post' ? 'true' : undefined}
        >
          <div className="tstudio-worksheet-label-n">После тренировки</div>
          <MetricFigure
            value={postCarb != null && postProtein != null ? `${postCarb} г углеводов + ${postProtein} г белка` : '—'}
            label={plan.post.timing}
            hint={postCarb != null ? plan.post.note : 'Нет данных для расчёта'}
          />
          {postFoods.length > 0 && hasSessionData ? (
            <PeriMealSuggestions
              title="Чем закрыть после тренировки"
              suggestions={postFoods}
              onLog={(id) => logPeriFood('post', id)}
              emptyHint="Подсказки появятся при наличии цели"
            />
          ) : null}
        </div>
      </div>

      <Worksheet label="Во время" desc="Если сессия длинная — углеводы и жидкость по часам">
        {hasSessionData && intraPerH != null ? (
          <p className="tstudio-small" style={{ margin: 0 }}>
            <b>{intraPerH} г/ч углеводов</b> · {fluidPerH} мл/ч жидкости · всего за сессию {intraG ?? '—'} г углеводов
            {intraPerH === 0 ? ' (короткая сессия — интра-окно не требуется)' : ''}. {plan.intra.note}
          </p>
        ) : (
          <p className="tstudio-small tstudio-muted" style={{ margin: 0 }}>
            — нет данных о длительности/тоннаже сессии.
          </p>
        )}
      </Worksheet>

      <Worksheet
        label="Быстрый ввод еды"
        desc="Текст «2 яйца, банан…», «как вчера», «обычно вместе», повтор недавнего — запись в дневник питания за сегодня; штрихкод/OFF — в дневнике"
      >
        <FoodQuickAddSheet />
      </Worksheet>

      {(electrolyte || caffeine) && (
        <div>
          {electrolyte ? (
            <Note tone={electrolyte.tone === 'warn' ? 'warn' : 'neutral'} source={electrolyte.source}>
              {electrolyte.text}
            </Note>
          ) : null}
          {caffeine ? (
            <Note source={caffeine.source}>
              {caffeine.text}
              {caffeine.rangeMg ? ` (ориентир ${caffeine.rangeMg[0]}–${caffeine.rangeMg[1]} мг/сут)` : ''}
            </Note>
          ) : null}
        </div>
      )}

      {plan.safetyWarnings.length > 0 && <Note tone="warn">{plan.safetyWarnings.join(' · ')}</Note>}

      <p className="tstudio-small tstudio-muted" style={{ marginTop: 8 }}>
        Полный расчёт и рацион — в Питании → План питания → Пери-воркаут. Здесь тот же движок и бюджет, без дублей
        формул.
      </p>
    </div>
  );
};

export default StudioPeriMealSection;
