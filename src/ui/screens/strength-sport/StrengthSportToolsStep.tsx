/**
 * StrengthSportToolsStep.tsx — шаг «Инструменты» (PRO) конструктора ТА/стронг
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import type { StrengthSportInput, StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { StrengthSportWorkMode } from './strength-sport-params-schema';
import type { StrengthSportStep } from './useStrengthSportWizard';
import { demoWorkMaxKeys, SS_WORK_MODE_LABELS_RU } from './strength-sport-wizard-nav';
import { BTN_SMALL, InfoBanner, SectionCard, TEXT_2 } from './StrengthUI';
import { StrengthLoadCalculatorCard } from './StrengthLoadCalculatorCard';
import { useSsT } from './strength-sport-i18n';

export type StrengthSportToolsStepProps = {
  workMode: StrengthSportWorkMode;
  cycleId: string;
  weeks: number;
  days: number;
  workMax: StrengthSportInput['workMax'];
  userWorkMaxKeys: string[];
  plan: StrengthSportPlan | null;
  go: (s: StrengthSportStep) => void;
  exportLocked: boolean;
  navRow: React.ReactNode;
};

export const StrengthSportToolsStep: React.FC<StrengthSportToolsStepProps> = ({
  workMode,
  cycleId,
  weeks,
  days,
  workMax,
  userWorkMaxKeys,
  plan,
  go,
  exportLocked,
  navRow,
}) => {
  const { L } = useSsT();
  return (
    <div
      className="ss-pane"
      data-pane="tools"
      data-ss="tools"
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <SectionCard
        icon="🧰"
        title={L('Инструменты')}
        subtitle={L('Про-режим: методика, источники, экспорт и диагностика')}
        summary={`${L(SS_WORK_MODE_LABELS_RU[workMode])} · ${
          cycleId ? L(`цикл ${cycleId}`, `cycle ${cycleId}`) : L('без цикла')
        } · ${L(`${weeks}н × ${days}д`, `${weeks}w × ${days}d`)}`}
      >
        <div data-ss="tools-summary" style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.5 }}>
          {L('Режим:')} {L(SS_WORK_MODE_LABELS_RU[workMode])}
          {' · '}
          {L('Цикл:')} {cycleId || L('не выбран')}
          {' · '}
          {L(`${weeks} нед × ${days} дн/нед`, `${weeks} wks × ${days} days/wk`)}
          {' · '}
          {L('ПМ:')}{' '}
          {demoWorkMaxKeys(workMax as any, userWorkMaxKeys).length
            ? L(
                `демо/частично (${demoWorkMaxKeys(workMax as any, userWorkMaxKeys).length})`,
                `demo/partial (${demoWorkMaxKeys(workMax as any, userWorkMaxKeys).length})`,
              )
            : L('свои')}
          {' · '}
          {plan ? L(`план: ${plan.id}`, `plan: ${plan.id}`) : L('план ещё не собран')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button
            type="button"
            data-ss="tools-open-methodology"
            aria-label={L('Открыть методику и доказательность')}
            onClick={() => go('quality')}
            disabled={!plan}
            title={!plan ? L('Сначала собери план') : undefined}
            style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
          >
            {L('Методика и доказательность →')}
          </button>
          <button
            type="button"
            data-ss="tools-open-quality"
            aria-label={L('Открыть глоссарий PRO, правила IWF и слабые точки')}
            onClick={() => go('quality')}
            disabled={!plan}
            title={!plan ? L('Сначала собери план') : undefined}
            style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
          >
            {L('Глоссарий PRO · Правила IWF · Слабые точки →')}
          </button>
          <button
            type="button"
            data-ss="tools-open-export"
            aria-label={L('Открыть экспорт, печать и мои планы')}
            onClick={() => go('export')}
            disabled={exportLocked}
            title={exportLocked ? L('Сначала собери план или год') : undefined}
            style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
          >
            {L('Экспорт, печать и «Мои планы» →')}
          </button>
          <button
            type="button"
            data-ss="tools-open-diagnostics"
            aria-label={L('Диагностика и инструменты на шаге Качество')}
            onClick={() => go('quality')}
            disabled={!plan}
            title={!plan ? L('Сначала собери план') : undefined}
            style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
          >
            {L('Диагностика и инструменты (Exercise Lab и хабы) →')}
          </button>
        </div>
        {!plan && (
          <InfoBanner tone="info">
            {L(
              'Соберите план — разделы «Качество» и «Экспорт» откроются после сборки. Диагностика доступна на шаге «Качество».',
            )}
          </InfoBanner>
        )}
        {plan && (
          <InfoBanner tone="info">
            {L(
              'Источники и доказательность — в листе «Почему?» на шаге «План» и в карточках «Качество» (реестр strength-sport-evidence.ts). Калькуляторы нагрузки — ниже.',
              'Sources and evidence levels live in “Why?” on the Plan step and in Quality cards (strength-sport-evidence.ts). Load calculators are below.',
            )}
          </InfoBanner>
        )}
      </SectionCard>
      <StrengthLoadCalculatorCard plan={plan} />
      {navRow}
    </div>
  );
};
