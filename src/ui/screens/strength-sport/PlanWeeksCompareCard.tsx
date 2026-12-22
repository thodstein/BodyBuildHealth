/**
 * PlanWeeksCompareCard.tsx — карточка «Сравнение недель» StrengthSportPlanView
 * (вынесена из StrengthSportPlanView.tsx без изменения разметки).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  comparePlanWeeks,
  comparePlanWeeksActual,
} from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import { SectionCard, StrengthPopupSelect, TEXT_2, TEXT_3 } from './StrengthUI';
import { compareRowStyle, signedDelta, weekComparePhaseLabel } from './strength-sport-planview-helpers';
import { useSsT } from './strength-sport-i18n';

type Props = {
  plan: StrengthSportPlan;
  compareA: string;
  compareB: string;
  weekOptions: { id: string; label: string; desc?: string }[];
  setCmpWeekA: React.Dispatch<React.SetStateAction<string | null>>;
  setCmpWeekB: React.Dispatch<React.SetStateAction<string | null>>;
  weekCompare: ReturnType<typeof comparePlanWeeks>;
  weekCompareActual: ReturnType<typeof comparePlanWeeksActual>;
};

export const PlanWeeksCompareCard: React.FC<Props> = ({
  plan,
  compareA,
  compareB,
  weekOptions,
  setCmpWeekA,
  setCmpWeekB,
  weekCompare,
  weekCompareActual,
}) => {
  const { L } = useSsT();
  return (
    <div data-ss="weeks-compare">
      <SectionCard
        icon="⚖️"
        title={L('Сравнение недель')}
        subtitle="Сеты · тоннаж · топ-вес по workSets + факт журнала"
        collapsible
        defaultOpen
        summary={
          plan.weeksData.length >= 2
            ? `Неделя ${compareA} vs ${compareB} · Δ сеты ${weekCompare.deltas ? signedDelta(weekCompare.deltas.sets) : '—'}`
            : 'Нужно минимум 2 недели'
        }
      >
        {plan.weeksData.length < 2 || !weekCompare.a || !weekCompare.b || !weekCompare.deltas ? (
          <div style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.5 }}>Нужно минимум 2 недели</div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label="Неделя A"
                value={compareA}
                options={weekOptions}
                onChange={(v) => setCmpWeekA(v)}
              />
              <StrengthPopupSelect
                label="Неделя B"
                value={compareB}
                options={weekOptions}
                onChange={(v) => setCmpWeekB(v)}
              />
            </div>
            <div
              data-ss="weeks-compare-result"
              style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.3fr 1fr 1fr 0.9fr',
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  color: TEXT_3,
                }}
              >
                <span>Метрика</span>
                <span>Неделя A · {weekCompare.a.week}</span>
                <span>Неделя B · {weekCompare.b.week}</span>
                <span>Δ (B−A)</span>
              </div>
              <div data-ss="compare-row" data-metric="phase" style={compareRowStyle}>
                <span style={{ color: TEXT_3 }}>Фаза/тип</span>
                <span>{weekComparePhaseLabel(weekCompare.a)}</span>
                <span>{weekComparePhaseLabel(weekCompare.b)}</span>
                <span>—</span>
              </div>
              <div data-ss="compare-row" data-metric="sets" style={compareRowStyle}>
                <span style={{ color: TEXT_3 }}>Сеты</span>
                <span>{weekCompare.a.sets}</span>
                <span>{weekCompare.b.sets}</span>
                <span>{signedDelta(weekCompare.deltas.sets)}</span>
              </div>
              <div data-ss="compare-row" data-metric="tonnage" style={compareRowStyle}>
                <span style={{ color: TEXT_3 }}>Тоннаж, кг</span>
                <span>{weekCompare.a.tonnageKg} кг</span>
                <span>{weekCompare.b.tonnageKg} кг</span>
                <span>{signedDelta(weekCompare.deltas.tonnageKg)} кг</span>
              </div>
              <div data-ss="compare-row" data-metric="topWeight" style={compareRowStyle}>
                <span style={{ color: TEXT_3 }}>Топ вес, кг</span>
                <span>{weekCompare.a.topWeightKg} кг</span>
                <span>{weekCompare.b.topWeightKg} кг</span>
                <span>{signedDelta(weekCompare.deltas.topWeightKg)} кг</span>
              </div>
              <div data-ss="compare-actual" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: TEXT_3 }}>Факт по журналу</div>
                {weekCompareActual.a &&
                weekCompareActual.b &&
                weekCompareActual.deltas &&
                (weekCompareActual.a.doneSets > 0 || weekCompareActual.b.doneSets > 0) ? (
                  <>
                    <div data-ss="compare-row" data-metric="actualSets" style={compareRowStyle}>
                      <span style={{ color: TEXT_3 }}>Сеты факт / план</span>
                      <span>
                        {weekCompareActual.a.doneSets}/{weekCompareActual.a.plannedSets}
                      </span>
                      <span>
                        {weekCompareActual.b.doneSets}/{weekCompareActual.b.plannedSets}
                      </span>
                      <span>{signedDelta(weekCompareActual.deltas.doneSets)}</span>
                    </div>
                    <div data-ss="compare-row" data-metric="actualMade" style={compareRowStyle}>
                      <span style={{ color: TEXT_3 }}>Сделано (make)</span>
                      <span>
                        {weekCompareActual.a.madeSets} · {weekCompareActual.a.madePct}%
                      </span>
                      <span>
                        {weekCompareActual.b.madeSets} · {weekCompareActual.b.madePct}%
                      </span>
                      <span>{signedDelta(weekCompareActual.deltas.madeSets)}</span>
                    </div>
                    <div data-ss="compare-row" data-metric="actualTonnage" style={compareRowStyle}>
                      <span style={{ color: TEXT_3 }}>Тоннаж факт, кг</span>
                      <span>{weekCompareActual.a.tonnageDoneKg} кг</span>
                      <span>{weekCompareActual.b.tonnageDoneKg} кг</span>
                      <span>{signedDelta(weekCompareActual.deltas.tonnageDoneKg)} кг</span>
                    </div>
                  </>
                ) : (
                  <div data-ss="compare-actual-empty" style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>
                    За эти недели записей в журнале нет — факт появится после отметки подходов в «Тренировке».
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
};
