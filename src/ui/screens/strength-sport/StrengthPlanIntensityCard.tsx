/**
 * StrengthPlanIntensityCard.tsx — профиль интенсивности плана ТА/стронга (волна 10):
 * распределение плановых workSets[].pct по %-зонам аналитики журнала и ср./max % ПМ по неделям.
 * Только kit/div/span, без hostile-API; workSets без pct честно уходят в unknown.
 * Волна 12: копирование профиля (план + факт при логах) через copyText с честным статусом.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  loadSessionLog,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  buildPlanIntensity,
  buildPlanIntensityFact,
  formatPlanIntensityText,
  formatPlanIntensityFactText,
} from '../../../engines/strength-sport/strength-sport-plan-intensity.engine';
import { BTN_SMALL, PHASE_RU, ruLabel, SectionCard, TEXT_3 } from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  peaking: 'Peak',
  deload: 'Deload',
  transition: 'Transition',
  taper: 'Taper',
  integration: 'Integration',
};

const BAND_ORDER = ['<70', '70-80', '80-90', '>=90', 'unknown'] as const;

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

const totalStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  background: 'var(--surface-2, #181d26)',
  fontSize: 12,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
};

const weekListStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const entryStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  background: 'var(--surface-2, #181d26)',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};

const weekTitleStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 700,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.3,
};

const lineStyle: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
};

const bandWrapStyle: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 4,
  fontSize: 10.5,
  lineHeight: 1.35,
};

const bandStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '2px 6px',
  borderRadius: 8,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  color: 'var(--text, #f8fafc)',
  fontSize: 10.5,
  whiteSpace: 'nowrap',
};

const noteStyle: React.CSSProperties = {
  fontSize: 10.5,
  color: TEXT_3,
  lineHeight: 1.45,
  opacity: 0.85,
};

const emptyStyle: React.CSSProperties = {
  fontSize: 12,
  color: TEXT_3,
  lineHeight: 1.45,
};

export interface StrengthPlanIntensityCardProps {
  plan: StrengthSportPlan | null | undefined;
  /** Явные логи (для тестов/родителя); undefined → читается loadSessionLog(). */
  logs?: Array<Partial<SSessionSetLog>> | null;
  defaultOpen?: boolean;
}

export const StrengthPlanIntensityCard: React.FC<StrengthPlanIntensityCardProps> = ({ plan, logs, defaultOpen }) => {
  const { L } = useSsT();
  const resolvedLogs = React.useMemo<Array<Partial<SSessionSetLog>> | null>(() => {
    if (logs !== undefined) return logs;
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
  }, [plan, logs]);
  const report = React.useMemo(() => buildPlanIntensity(plan ?? null), [plan]);
  const fact = React.useMemo(() => buildPlanIntensityFact(plan ?? null, resolvedLogs), [plan, resolvedLogs]);
  const [copyStatus, setCopyStatus] = React.useState<{ ok: boolean } | null>(null);
  const copySeqRef = React.useRef(0);
  const hasData = !!report && report.totals.sets > 0;
  const summary = hasData
    ? L(
        `${report.weeks.length} нед · ср. % ${report.totals.avgPct ?? '—'} · max ${report.totals.maxPct ?? '—'}%`,
        `${report.weeks.length} wk · avg % ${report.totals.avgPct ?? '—'} · max ${report.totals.maxPct ?? '—'}%`,
      )
    : L('нет данных', 'no data');
  const phaseText = (phase: string): string => L(ruLabel(PHASE_RU, phase), PHASE_EN[phase] ?? phase ?? '');

  const handleCopy = async () => {
    if (!report) return;
    const seq = ++copySeqRef.current;
    const reportText = formatPlanIntensityText(report);
    const text = fact?.hasLogs ? `${reportText}\n\n${formatPlanIntensityFactText(fact)}` : reportText;
    const ok = await copyText(text);
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ ok });
  };

  return (
    <div data-ss="plan-intensity">
      <SectionCard
        icon="🎚️"
        title={L('Профиль интенсивности плана', 'Plan intensity profile')}
        subtitle={L(
          'план % ПМ по зонам · ср./max по неделям · workSets[].pct',
          'plan % 1RM by zone · avg/max by week · workSets[].pct',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen ?? false}
        summary={summary}
      >
        {report && report.totals.sets > 0 ? (
          <div style={cardStyle}>
            <div data-ss="plan-intensity-total" style={totalStyle}>
              <span>
                {L(
                  `Ср. % ${report.totals.avgPct ?? '—'} · max ${report.totals.maxPct ?? '—'}% · сетов ${report.totals.sets} (с pct ${report.totals.setsWithPct})`,
                  `Avg % ${report.totals.avgPct ?? '—'} · max ${report.totals.maxPct ?? '—'}% · sets ${report.totals.sets} (with pct ${report.totals.setsWithPct})`,
                )}
              </span>
              <span style={bandWrapStyle}>
                {BAND_ORDER.filter((b) => report.totals.byBand[b] > 0).map((b) => (
                  <span key={b} data-ss="plan-intensity-band" data-band={b} style={bandStyle}>
                    {`${b}: ${report.totals.byBand[b]}`}
                  </span>
                ))}
              </span>
            </div>

            <div data-ss="plan-intensity-fact-total" style={totalStyle}>
              <span>
                {fact && fact.hasLogs
                  ? L(
                      `Факт по журналу: ${fact.made}/${fact.attempts} сетов · make ${fact.makePct == null ? '—' : `${fact.makePct}%`}`,
                      `Log actuals: ${fact.made}/${fact.attempts} sets · make ${fact.makePct == null ? '—' : `${fact.makePct}%`}`,
                    )
                  : L('Факт по журналу: нет записей в журнале', 'Log actuals: no log entries')}
              </span>
              {fact && fact.hasLogs ? (
                <span style={bandWrapStyle}>
                  {BAND_ORDER.filter((b) => fact.byBand[b].attempts > 0).map((b) => (
                    <span key={b} data-ss="plan-intensity-fact-band" data-band={b} style={bandStyle}>
                      {`${b}: ${fact.byBand[b].made}/${fact.byBand[b].attempts}${
                        fact.byBand[b].makePct != null ? ` · ${fact.byBand[b].makePct}%` : ''
                      }`}
                    </span>
                  ))}
                </span>
              ) : null}
            </div>

            <div style={weekListStyle}>
              {report.weeks.map((w, idx) => {
                const factWeek = fact?.weeks[idx];
                const factWeekAttempts = factWeek?.attempts ?? 0;
                const factWeekBandParts =
                  factWeek && factWeekAttempts > 0
                    ? BAND_ORDER.filter((b) => factWeek.byBand[b].attempts > 0).map(
                        (b) => `${b}: ${factWeek.byBand[b].made}/${factWeek.byBand[b].attempts}`,
                      )
                    : [];
                const factWeekText =
                  !factWeek || factWeekAttempts === 0
                    ? L('Факт: нет записей в журнале', 'Actual: no log entries')
                    : L(
                        `Факт: ${factWeek.made}/${factWeek.attempts} · make ${
                          factWeek.makePct == null ? '—' : `${factWeek.makePct}%`
                        }${factWeekBandParts.length ? ` · ${factWeekBandParts.join(' · ')}` : ''}`,
                        `Actual: ${factWeek.made}/${factWeek.attempts} · make ${
                          factWeek.makePct == null ? '—' : `${factWeek.makePct}%`
                        }${factWeekBandParts.length ? ` · ${factWeekBandParts.join(' · ')}` : ''}`,
                      );
                return (
                  <div key={w.week} data-ss="plan-intensity-week" data-week={w.week} style={entryStyle}>
                    <div style={weekTitleStyle}>
                      {L(
                        `Нед ${w.week} · ${phaseText(w.phase)}${w.deload ? ' · разгрузка' : ''}${w.taper ? ' · тапер' : ''}`,
                        `Wk ${w.week} · ${phaseText(w.phase)}${w.deload ? ' · deload' : ''}${w.taper ? ' · taper' : ''}`,
                      )}
                    </div>
                    <div style={lineStyle}>
                      {L(
                        `${w.sets} сетов · ср. % ${w.avgPct ?? '—'} · max ${w.maxPct ?? '—'}%`,
                        `${w.sets} sets · avg % ${w.avgPct ?? '—'} · max ${w.maxPct ?? '—'}%`,
                      )}
                    </div>
                    <span style={bandWrapStyle}>
                      {BAND_ORDER.filter((b) => w.byBand[b] > 0).map((b) => (
                        <span key={b} data-ss="plan-intensity-band" data-band={b} style={bandStyle}>
                          {`${b}: ${w.byBand[b]}`}
                        </span>
                      ))}
                    </span>
                    <div data-ss="plan-intensity-week-fact" style={lineStyle}>
                      {factWeekText}
                    </div>
                  </div>
                );
              })}
            </div>

            <div data-ss="plan-intensity-note" style={noteStyle}>
              {report.note}
            </div>

            {fact?.hasLogs ? (
              <div data-ss="plan-intensity-fact-note" style={noteStyle}>
                {fact.note}
              </div>
            ) : null}

            <button
              type="button"
              data-ss="plan-intensity-copy"
              onClick={() => void handleCopy()}
              style={{ ...BTN_SMALL, minHeight: 44, background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)' }}
            >
              {L('📋 Копировать профиль', '📋 Copy profile')}
            </button>
            {copyStatus != null ? (
              <div
                data-ss="plan-intensity-copy-status"
                data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
                role="status"
                aria-live="polite"
                style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
              >
                {copyStatus.ok
                  ? L('Скопировано: профиль интенсивности', 'Copied: intensity profile')
                  : L('Не удалось скопировать — буфер недоступен', 'Copy failed — clipboard unavailable')}
              </div>
            ) : null}
          </div>
        ) : (
          <div data-ss="plan-intensity-empty" role="status" style={emptyStyle}>
            {L('Нет данных о плановых % ПМ — соберите план.', 'No planned % 1RM data — build a plan.')}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
