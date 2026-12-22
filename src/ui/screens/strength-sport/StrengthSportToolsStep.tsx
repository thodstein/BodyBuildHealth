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
}) => (
  <div
    className="ss-pane"
    data-pane="tools"
    data-ss="tools"
    style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
  >
    <SectionCard
      icon="🧰"
      title="Инструменты"
      subtitle="Про-режим: методика, источники, экспорт и диагностика"
      summary={`${SS_WORK_MODE_LABELS_RU[workMode]} · ${cycleId ? `цикл ${cycleId}` : 'без цикла'} · ${weeks}н × ${days}д`}
    >
      <div data-ss="tools-summary" style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.5 }}>
        Режим: {SS_WORK_MODE_LABELS_RU[workMode]} · Цикл: {cycleId || 'не выбран'} · {weeks} нед × {days} дн/нед · ПМ:{' '}
        {demoWorkMaxKeys(workMax as any, userWorkMaxKeys).length
          ? `демо/частично (${demoWorkMaxKeys(workMax as any, userWorkMaxKeys).length})`
          : 'свои'}
        {plan ? ` · план: ${plan.id}` : ' · план ещё не собран'}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button
          type="button"
          data-ss="tools-open-methodology"
          aria-label="Открыть методику и доказательность"
          onClick={() => go('quality')}
          disabled={!plan}
          title={!plan ? 'Сначала собери план' : undefined}
          style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
        >
          Методика и доказательность →
        </button>
        <button
          type="button"
          data-ss="tools-open-quality"
          aria-label="Открыть глоссарий PRO, правила IWF и слабые точки"
          onClick={() => go('quality')}
          disabled={!plan}
          title={!plan ? 'Сначала собери план' : undefined}
          style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
        >
          Глоссарий PRO · Правила IWF · Слабые точки →
        </button>
        <button
          type="button"
          data-ss="tools-open-export"
          aria-label="Открыть экспорт, печать и мои планы"
          onClick={() => go('export')}
          disabled={exportLocked}
          title={exportLocked ? 'Сначала собери план или год' : undefined}
          style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
        >
          Экспорт, печать и «Мои планы» →
        </button>
        <button
          type="button"
          data-ss="tools-open-diagnostics"
          aria-label="Диагностика и инструменты на шаге Качество"
          onClick={() => go('quality')}
          disabled={!plan}
          title={!plan ? 'Сначала собери план' : undefined}
          style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
        >
          Диагностика и инструменты (Exercise Lab и хабы) →
        </button>
      </div>
      {!plan && (
        <InfoBanner tone="info">
          Соберите план — разделы «Качество» и «Экспорт» откроются после сборки. Диагностика доступна на шаге
          «Качество».
        </InfoBanner>
      )}
      {plan && (
        <InfoBanner tone="info">
          Источники и доказательность — в листе «Почему?» на шаге «План» и в карточках «Качество» (реестр
          strength-sport-evidence.ts).
        </InfoBanner>
      )}
    </SectionCard>
    {navRow}
  </div>
);
