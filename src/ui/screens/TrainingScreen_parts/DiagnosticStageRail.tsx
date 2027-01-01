/**
 * DiagnosticStageRail.tsx — рельс шести этапов маршрута внутри направления.
 *
 * Показывает единый словарь этапов (Диагностика · Причина · Коррекция ·
 * Упражнения · Техника · Динамика) поверх любого хаба. Клик по этапу открывает
 * панель этапа (сводка из движков) и переключает хаб на соответствующую
 * внутреннюю вкладку (через `initialTab`, как в волне 1). Повторный клик —
 * скрыть панель. Контент хаба не меняется.
 */
import React from 'react';
import { Icon } from '../../kit/Icon';
import { DIAG_STAGES, type DiagDirectionId, type DiagStageId } from './diagnostic-studio-model';
import { DIAG_STAGE_EN, DIAG_STAGE_SHORT_EN, useDiagT } from './diagnostic-studio-i18n';

export interface DiagnosticStageRailProps {
  direction: DiagDirectionId;
  activeStage: DiagStageId | null;
  onSelect: (stage: DiagStageId) => void;
}

export const DiagnosticStageRail: React.FC<DiagnosticStageRailProps> = ({ direction, activeStage, onSelect }) => {
  const { locale, t } = useDiagT();
  return (
    <div
      className="dg-rail"
      role="group"
      aria-label={t('Этапы маршрута направления', 'Direction route stages')}
      data-diag-rail={direction}
    >
      <div className="dg-rail-head">
        <span className="dg-rail-kicker">{t('МАРШРУТ', 'ROUTE')}</span>
        <span className="dg-rail-hint">
          {t('Нажми этап — откроется сводка и вкладка хаба', 'Tap a stage — summary and hub tab open')}
        </span>
      </div>
      <div className="dg-rail-track" role="group" aria-label={t('Выбор этапа', 'Pick a stage')}>
        {DIAG_STAGES.map((stage) => {
          const active = activeStage === stage.id;
          const label = locale === 'en' ? DIAG_STAGE_EN[stage.id] : stage.label;
          return (
            <button
              key={stage.id}
              type="button"
              className={`dg-rail-btn ${active ? 'dg-rail-btn--active' : ''}`}
              aria-pressed={active}
              data-diag-rail-stage={stage.id}
              data-active={active ? '1' : '0'}
              title={locale === 'en' ? DIAG_STAGE_SHORT_EN[stage.id] : stage.short}
              onClick={() => onSelect(stage.id)}
            >
              <span className="dg-rail-num" aria-hidden="true">
                {stage.num}
              </span>
              <span className="dg-rail-icon" aria-hidden="true">
                <Icon name={stage.iconName} size={16} />
              </span>
              <span className="dg-rail-label">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
