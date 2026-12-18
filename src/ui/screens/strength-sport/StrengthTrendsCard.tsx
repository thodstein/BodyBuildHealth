/**
 * StrengthTrendsCard.tsx — тренды восстановления/сна/чек-ина/HRV/sRPE (P1-12).
 * Только advisory: вес и объём не меняются автоматически.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  buildRecoveryTrendsFromStorage,
  buildTrendsText,
  weeklyLoadVolatility,
} from '../../../engines/strength-sport/strength-sport-trends.engine';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3, BTN_SMALL } from './StrengthUI';
import { copyText } from './clipboard';

export interface StrengthTrendsCardProps {
  plan?: StrengthSportPlan | null;
}

export const StrengthTrendsCard: React.FC<StrengthTrendsCardProps> = ({ plan }) => {
  const [tick, setTick] = React.useState(0);
  const [copyStatus, setCopyStatus] = React.useState<'ok' | 'fail' | null>(null);
  const report = React.useMemo(() => buildRecoveryTrendsFromStorage(), [tick]);
  const vol = React.useMemo(() => weeklyLoadVolatility(plan?.weeksData), [plan]);
  const fmt = (v: number | null, suffix = ''): string => (v == null ? 'нет данных' : `${v}${suffix}`);
  const sign = (v: number | null): string => (v == null ? '' : ` (${v > 0 ? '+' : ''}${v})`);
  const copyTrends = async () => {
    const ok = await copyText(buildTrendsText(report));
    setCopyStatus(ok ? 'ok' : 'fail');
  };

  return (
    <div data-ss="trends-card">
      <SectionCard
        icon="📈"
        title="Тренды восстановления"
        subtitle="сон · чек-ин · HRV · sRPE · advisory, не автоправка веса"
        collapsible
        lazyBody
        defaultOpen={false}
        summary={`сон ${fmt(report.sleep.avgHours, ' ч')} · чек-ин ${fmt(report.checkins.avgScore)} · HRV ${fmt(report.hrv.mean, ' мс')}`}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge>
            сон{' '}
            <Highlight>
              <span data-trends-sleep>{fmt(report.sleep.avgHours, ' ч')}</span>
            </Highlight>
            {report.sleep.deltaHours != null ? ` ${sign(report.sleep.deltaHours)} ч` : ''}
          </Badge>
          <Badge>
            чек-ин{' '}
            <Highlight>
              <span data-trends-checkin>{fmt(report.checkins.avgScore)}</span>
            </Highlight>
            {report.checkins.deltaScore != null ? ` ${sign(report.checkins.deltaScore)}` : ''}
          </Badge>
          <Badge>
            HRV{' '}
            <Highlight>
              <span data-trends-hrv>
                {report.hrv.mean != null ? `${report.hrv.mean} мс · ${report.hrv.zone}` : 'нет данных'}
              </span>
            </Highlight>
          </Badge>
          <Badge>
            sRPE ACWR{' '}
            <Highlight>
              <span data-trends-srpe>
                {report.srpe.acwr ? `${report.srpe.acwr.ratio} · ${report.srpe.acwr.zone}` : 'недостаточно данных'}
              </span>
            </Highlight>
          </Badge>
        </div>

        {vol.warning && (
          <InfoBanner tone="warn">
            <span data-trends-volatility>{vol.warning}</span>
          </InfoBanner>
        )}

        {report.warnings.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {report.warnings.map((w, i) => (
              <div key={i} style={{ fontSize: 11, color: '#fff', lineHeight: 1.45 }}>
                ⚠ {w}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setTick((t) => t + 1)} style={BTN_SMALL}>
            Обновить из дневников
          </button>
          <button
            type="button"
            onClick={() => void copyTrends()}
            style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)', color: '#fff' }}
          >
            Копировать тренды
          </button>
        </div>
        {copyStatus && (
          <div
            data-trends-copy-status={copyStatus}
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: copyStatus === 'ok' ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
          >
            {copyStatus === 'ok' ? 'Скопировано' : 'Не удалось скопировать'}
          </div>
        )}

        <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.45 }}>
          {report.note} {report.source}
        </div>
      </SectionCard>
    </div>
  );
};
