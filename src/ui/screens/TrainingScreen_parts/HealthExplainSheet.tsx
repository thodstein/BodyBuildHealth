/**
 * HealthExplainSheet.tsx — L8 «Спроси почему»: нижний лист с объяснением находки
 * раздела «Анализы» студии «Здоровье» (Training Ledger v2, волна 23 / HS-2).
 *
 * Только представление: текст объяснения собирает `explainFinding` (правила
 * проекта, без LLM). Заголовок листа — вопрос находки («Почему …?»), внутри:
 * значение, summary, возможные причины с источниками правил, связанные маркеры,
 * безопасные следующие шаги, источники и дисклеймер. Закрытие — кнопка шапки
 * InlineSheet, Esc/фон (InlineSheet) и кнопка «Понятно».
 */
import React, { useMemo } from 'react';
import { InlineSheet, Note, StatusTag } from './StudioKit';
import { useHealthT } from './health-studio-i18n';
import {
  explainFinding,
  type ExplainCtx,
  type ExplainFindingFlag,
  type ExplainableFinding,
} from '../../../engines/studios/health-explain.engine';
import './StudioHealthLabsExtras.css';

export interface HealthExplainSheetProps {
  finding: ExplainableFinding;
  ctx?: ExplainCtx;
  onClose: () => void;
  open?: boolean;
}

const FINDING_FLAG_LABEL: Record<ExplainFindingFlag, string> = {
  low: 'ниже нормы',
  high: 'выше нормы',
  critical_high: 'критически высоко',
  watch: 'зона внимания',
  alert: 'отклонение',
};

const FINDING_FLAG_LABEL_EN: Record<ExplainFindingFlag, string> = {
  low: 'below normal',
  high: 'above normal',
  critical_high: 'critically high',
  watch: 'watch zone',
  alert: 'deviation',
};

function findingFlagTone(flag: ExplainFindingFlag): 'warn' | 'danger' {
  return flag === 'critical_high' || flag === 'alert' ? 'danger' : 'warn';
}

function fmtFindingNumber(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

function findingValueText(finding: ExplainableFinding): string {
  const val = typeof finding.value === 'number' ? fmtFindingNumber(finding.value) : String(finding.value ?? '');
  return finding.unit ? `${val} ${finding.unit}` : val;
}

export const HealthExplainSheet: React.FC<HealthExplainSheetProps> = ({ finding, ctx, onClose, open = true }) => {
  const { t } = useHealthT();
  const explanation = useMemo(() => explainFinding(finding, ctx), [finding, ctx]);

  return (
    <InlineSheet open={open} onClose={onClose} title={finding.question} closeLabel={t('Закрыть', 'Close')}>
      <div className="health-explain-sheet" data-finding-id={finding.id}>
        <div className="health-explain-sheet-meta">
          <span className="health-explain-sheet-label">{finding.label}</span>
          <span className="health-explain-sheet-value">{findingValueText(finding)}</span>
          <StatusTag tone={findingFlagTone(finding.flag)}>
            {t(FINDING_FLAG_LABEL[finding.flag], FINDING_FLAG_LABEL_EN[finding.flag])}
          </StatusTag>
          {finding.date ? <span className="health-explain-sheet-date">{finding.date}</span> : null}
        </div>

        <p className="health-explain-sheet-summary">{explanation.summary}</p>

        {explanation.possibleReasons.length > 0 ? (
          <section className="health-explain-sheet-section" aria-label={t('Возможные причины', 'Possible causes')}>
            <strong className="health-explain-sheet-heading">{t('Возможные причины', 'Possible causes')}</strong>
            <ul className="health-explain-reasons">
              {explanation.possibleReasons.map((r, i) => (
                <li key={`${r.source}-${i}`}>
                  <span>{r.text}</span>
                  <small className="health-explain-source">{r.source}</small>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {explanation.relatedMarkers.length > 0 ? (
          <section className="health-explain-sheet-section" aria-label={t('Связанные маркеры', 'Related markers')}>
            <strong className="health-explain-sheet-heading">{t('Связанные маркеры', 'Related markers')}</strong>
            <ul className="health-explain-related">
              {explanation.relatedMarkers.map((m) => (
                <li key={m.code} className="health-explain-related-row">
                  <span className="health-explain-related-name">
                    {m.label} <small>{m.code}</small>
                  </span>
                  <span className="health-explain-related-value">
                    {m.value != null ? `${fmtFindingNumber(m.value)}${m.unit ? ` ${m.unit}` : ''}` : '—'}
                  </span>
                  <small className="health-explain-related-note">{m.note}</small>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {explanation.nextSteps.length > 0 ? (
          <section className="health-explain-sheet-section" aria-label={t('Что дальше', 'Next steps')}>
            <strong className="health-explain-sheet-heading">{t('Что дальше', 'Next steps')}</strong>
            <ul className="health-explain-steps">
              {explanation.nextSteps.map((s, i) => (
                <li key={`${i}-${s}`}>{s}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {explanation.sources.length > 0 ? (
          <p className="health-explain-sources">
            <b>{t('Источники правил:', 'Rule sources:')}</b> {explanation.sources.join(' · ')}
          </p>
        ) : null}

        <Note tone="neutral">{explanation.disclaimer}</Note>

        <div className="health-explain-sheet-actions">
          <button type="button" className="tstudio-btn" data-kind="default" onClick={onClose}>
            {t('Понятно', 'Got it')}
          </button>
        </div>
      </div>
    </InlineSheet>
  );
};

export default HealthExplainSheet;
