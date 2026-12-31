import React, { useMemo } from 'react';
import { withAlpha } from '../../ui';
import type { WeightEntry } from '../../../../../engines/profile-store';
import {
  c,
  glassCard,
  glassTile,
  metricLabel,
  metricValueLarge,
  metricDelta,
  progressBar,
  progressFill,
  flexBetween,
  FONT,
} from './design';
import { heightInputUnitLabel, lengthToDisplay, type ProfileUnits } from '../../diary-units';
import { pick, type Locale } from '../../profile-i18n';
import { NativeIcon, type NativeIconName } from '../../../../native/NativeIcons';
import { lengthDisplayUnit } from './weight-i18n';

interface WaistHeightRatioProps {
  rows: WeightEntry[];
  heightCm?: number;
  sex?: 'male' | 'female';
  units?: ProfileUnits;
  locale?: Locale;
}

export const WaistHeightRatio: React.FC<WaistHeightRatioProps> = ({
  rows,
  heightCm,
  sex,
  units = 'metric',
  locale = 'ru',
}) => {
  const lUnit = lengthDisplayUnit(units, locale);
  const ratioData = useMemo(() => {
    if (!heightCm || heightCm <= 0) return null;

    const withWaist = rows.filter((r) => Number.isFinite(r.waistCm)).sort((a, b) => b.date.localeCompare(a.date));

    if (!withWaist.length) return null;

    const latest = withWaist[0];
    const ratio = latest.waistCm! / heightCm;

    let prevRatio: number | null = null;
    if (withWaist.length > 1) {
      const prev = withWaist[1];
      prevRatio = prev.waistCm! / heightCm;
    }

    // Health thresholds (Ashwell 2012)
    let status: 'optimal' | 'moderate' | 'high' | 'very_high' = 'optimal';
    let statusLabel = pick(locale, 'Оптимально', 'Optimal');
    let statusColor: string = c.green;
    let statusGrad: string = c.gradGreen;

    if (ratio < 0.4) {
      status = 'optimal';
      statusLabel = pick(locale, 'Оптимально', 'Optimal');
      statusColor = c.green;
      statusGrad = c.gradGreen;
    } else if (ratio < 0.5) {
      status = 'moderate';
      statusLabel = pick(locale, 'Умеренно', 'Moderate');
      statusColor = '#fbbf24';
      statusGrad = 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)';
    } else if (ratio < 0.6) {
      status = 'high';
      statusLabel = pick(locale, 'Высокий риск', 'High risk');
      statusColor = '#f97316';
      statusGrad = c.gradOrange;
    } else {
      status = 'very_high';
      statusLabel = pick(locale, 'Очень высокий риск', 'Very high risk');
      statusColor = c.red;
      statusGrad = c.gradRed;
    }

    // Sex-specific waist thresholds (IDF)
    const waistThreshold = sex === 'female' ? 80 : 94; // cm
    const waistStatus =
      latest.waistCm! <= waistThreshold ? 'normal' : latest.waistCm! <= waistThreshold + 8 ? 'elevated' : 'high';

    return {
      ratio,
      status,
      statusLabel,
      statusColor,
      statusGrad,
      latestWaist: latest.waistCm!,
      prevRatio,
      delta: prevRatio !== null ? ratio - prevRatio : null,
      waistThreshold,
      waistStatus,
    };
  }, [rows, heightCm, sex, locale]);

  if (!ratioData) {
    return (
      <div style={glassCard}>
        <div style={{ ...metricLabel, fontSize: 13, marginBottom: 8 }}>
          {pick(locale, 'Соотношение талия/рост', 'Waist-to-height ratio')}
        </div>
        <p style={{ color: c.text3, fontSize: 12 }}>
          {pick(locale, 'Укажите рост в профиле и измерьте талию', 'Set height in profile and measure your waist')}
        </p>
      </div>
    );
  }

  const { ratio, statusLabel, statusColor, statusGrad, latestWaist, delta, waistThreshold, waistStatus } = ratioData;
  const sexLabel = sex === 'female' ? pick(locale, 'женщины', 'women') : pick(locale, 'мужчины', 'men');

  const waistStatusColor = waistStatus === 'normal' ? c.green : waistStatus === 'elevated' ? '#fbbf24' : c.red;
  const waistStatusIcon: NativeIconName =
    waistStatus === 'normal' ? 'checkCircle' : waistStatus === 'elevated' ? 'alertTriangle' : 'alertCircle';
  const waistStatusText =
    waistStatus === 'normal'
      ? pick(locale, 'В норме', 'Normal')
      : waistStatus === 'elevated'
        ? pick(locale, 'Повышена', 'Elevated')
        : pick(locale, 'Высокая', 'High');

  return (
    <section style={glassCard}>
      <div style={{ ...metricLabel, fontSize: 13, marginBottom: 16 }}>
        {pick(locale, 'Талия / Рост (WHtR)', 'Waist / Height (WHtR)')}
      </div>
      <p style={{ fontSize: 11, color: c.text3, marginBottom: 16 }}>
        {pick(
          locale,
          'Более точный маркер метаболического риска, чем BMI (Ashwell 2012). Норма < 0.5.',
          'A more accurate metabolic risk marker than BMI (Ashwell 2012). Normal < 0.5.',
        )}
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
        <div style={glassTile}>
          <div style={metricLabel}>WHtR</div>
          <div
            style={{
              ...metricValueLarge,
              background: statusGrad,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
          >
            {ratio.toFixed(2)}
          </div>
          <div
            style={{
              ...metricDelta,
              background: statusGrad,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              fontWeight: 600,
              fontSize: 12,
              marginTop: 4,
            }}
          >
            {statusLabel}
          </div>
        </div>

        <div style={glassTile}>
          <div style={metricLabel}>{pick(locale, 'Талия', 'Waist')}</div>
          <div
            style={{
              ...metricValueLarge,
              fontSize: 28,
              fontWeight: 800,
              letterSpacing: '-0.8px',
              color: c.text,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {lengthToDisplay(latestWaist, units).toFixed(1)} {lUnit}
          </div>
          <div style={metricDelta}>
            {pick(locale, 'Норма', 'Normal')}: ≤ {lengthToDisplay(waistThreshold, units)} {lUnit} ({sexLabel})
            <br />
            <span style={{ color: waistStatusColor, fontWeight: 700 }}>
              <NativeIcon name={waistStatusIcon} size={13} /> {waistStatusText}
            </span>
          </div>
        </div>
      </div>

      {/* Progress bar */}
      <div style={{ marginTop: 8 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: 8,
            fontSize: 11,
            fontWeight: 700,
            color: c.text3,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span>{pick(locale, '0.4 Оптимум', '0.4 Optimal')}</span>
          <span>{pick(locale, '0.5 Норма', '0.5 Normal')}</span>
          <span>{pick(locale, '0.6 Риск', '0.6 Risk')}</span>
        </div>
        <div style={progressBar(statusGrad, 10)}>
          <div style={progressFill(statusGrad, Math.min(100, (ratio / 0.7) * 100))} />
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 8,
            fontSize: 10.5,
            fontWeight: 600,
            color: c.text3,
          }}
        >
          <span style={{ color: c.green }}>{'<'}0.4</span>
          <span style={{ color: '#fbbf24' }}>0.4-0.5</span>
          <span style={{ color: c.orange }}>0.5-0.6</span>
          <span style={{ color: c.red }}>{'>'}0.6</span>
        </div>
      </div>

      {delta !== null && (
        <div
          style={{
            marginTop: 16,
            padding: '10px 14px',
            borderRadius: 10,
            background: delta < 0 ? withAlpha(c.green, '1f') : 'rgba(255,69,58,0.12)',
            border: `1px solid ${withAlpha(delta < 0 ? c.green : c.red, '44')}`,
          }}
        >
          <span style={{ fontSize: 11, color: delta < 0 ? c.green : c.red, fontWeight: 600 }}>
            {delta < 0 ? pick(locale, 'Улучшение', 'Improving') : pick(locale, 'Ухудшение', 'Worsening')}:{' '}
            {delta > 0 ? '+' : ''}
            {delta.toFixed(3)} {pick(locale, 'за период', 'over period')}
          </span>
        </div>
      )}
    </section>
  );
};
