import React, { useMemo, useRef, useState } from 'react';
import { colors } from '../../ui';
import { pick, type Locale } from '../../profile-i18n';
import { calcFFMI, calcBMI, ffmiLabel } from '../../../../../engines/body-composition.engine';
import { weightDiaryDate } from './weight-i18n';

interface FfmiBmiTrendProps {
  rows: { date: string; weight: number; bodyFat?: number }[];
  heightCm?: number;
  sex?: 'male' | 'female';
  locale?: Locale;
}

const FFMI_LABELS_EN: Record<string, string> = {
  'Ниже среднего': 'Below average',
  Среднее: 'Average',
  'Выше среднего': 'Above average',
  Отличное: 'Excellent',
  'Элитное (вероятно фарма)': 'Elite (likely enhanced)',
  'За пределами естественного': 'Beyond natural',
};

interface DataPoint {
  date: string;
  ffmi: number;
  bmi: number;
}

const FFMI_MIN = 15;
const FFMI_MAX = 30;
const BMI_MIN = 15;
const BMI_MAX = 40;

export interface TrendRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Координаты указателя (clientX/clientY) → координаты viewBox SVG тренда.
 * Тултип рисуется внутри SVG; rect берётся у самого svg, а не у круга-точки.
 */
export function trendClientToViewBox(
  clientX: number,
  clientY: number,
  rect: TrendRectLike | null | undefined,
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  const width = rect && rect.width > 0 ? rect.width : viewW;
  const height = rect && rect.height > 0 ? rect.height : viewH;
  return {
    x: ((clientX - (rect?.left ?? 0)) * viewW) / width,
    y: ((clientY - (rect?.top ?? 0)) * viewH) / height,
  };
}

/** Y-координата значения на шкале графика (экспорт для тестов шкал). */
export function trendPlotY(value: number, min: number, max: number, height = 120, pad = 35): number {
  const clamped = Math.max(min, Math.min(max, value));
  return height - pad - ((clamped - min) / (max - min)) * (height - pad * 2);
}

export const FfmiBmiTrend: React.FC<FfmiBmiTrendProps> = ({ rows, heightCm, sex, locale = 'ru' }) => {
  const data = useMemo<DataPoint[]>(() => {
    if (!heightCm || rows.length === 0) return [];
    const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const points: DataPoint[] = [];
    for (const r of sorted) {
      const bf = typeof r.bodyFat === 'number' ? r.bodyFat : null;
      const ffmi = bf !== null ? calcFFMI(r.weight, heightCm, bf) : null;
      const bmi = calcBMI(r.weight, heightCm);
      if (ffmi !== null && Number.isFinite(ffmi)) {
        points.push({ date: r.date, ffmi, bmi });
      }
    }
    return points;
  }, [rows, heightCm]);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; date: string; ffmi: number; bmi: number } | null>(
    null,
  );

  if (!data.length) return null;

  const latest = data[data.length - 1];
  const ffmiColor =
    latest.ffmi < 20 ? '#60a5fa' : latest.ffmi < 24 ? colors.primary : latest.ffmi < 26 ? '#f59e0b' : '#ef4444';

  const PAD = 35;
  const W = 400;
  const H = 120;
  const tx = (i: number) => PAD + (i * (W - PAD * 2)) / Math.max(1, data.length - 1);
  const tyFFMI = (v: number) => trendPlotY(v, FFMI_MIN, FFMI_MAX, H, PAD);
  const tyBMI = (v: number) => trendPlotY(v, BMI_MIN, BMI_MAX, H, PAD);

  const onMove = (ev: React.MouseEvent | React.TouchEvent, p: DataPoint, i: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    const clientX = 'touches' in ev ? ev.touches[0].clientX : ev.clientX;
    const clientY = 'touches' in ev ? ev.touches[0].clientY : ev.clientY;
    const pt = trendClientToViewBox(clientX, clientY, rect, W, H);
    setTooltip({ x: pt.x, y: pt.y, date: p.date, ffmi: p.ffmi, bmi: p.bmi });
  };
  const onLeave = () => setTooltip(null);

  return (
    <section
      style={{
        padding: 15,
        background: 'linear-gradient(180deg, rgba(30,30,36,0.9), rgba(18,18,22,0.9))',
        borderRadius: 18,
        border: '1px solid rgba(255,255,255,0.09)',
        marginBottom: 12,
        boxShadow: '0 10px 28px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)',
      }}
    >
      <b style={{ fontSize: 14 }}>📊 FFMI / BMI</b>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10, alignItems: 'stretch' }}>
        <div
          style={{
            padding: 12,
            background: '#222227',
            borderRadius: 14,
            border: '1px solid rgba(255,255,255,0.08)',
            minWidth: 108,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.7px', color: 'rgba(255,255,255,0.55)' }}>
            FFMI
          </div>
          <div
            style={{
              fontSize: 19,
              fontWeight: 800,
              color: ffmiColor,
              fontVariantNumeric: 'tabular-nums',
              marginTop: 2,
            }}
          >
            {latest.ffmi.toFixed(1)}
          </div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
            {pick(locale, ffmiLabel(latest.ffmi), FFMI_LABELS_EN[ffmiLabel(latest.ffmi)] || ffmiLabel(latest.ffmi))}
          </div>
        </div>
        <div
          style={{
            padding: 12,
            background: '#222227',
            borderRadius: 14,
            border: '1px solid rgba(255,255,255,0.08)',
            minWidth: 108,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.7px', color: 'rgba(255,255,255,0.55)' }}>
            BMI
          </div>
          <div
            style={{
              fontSize: 19,
              fontWeight: 800,
              color: '#a78bfa',
              fontVariantNumeric: 'tabular-nums',
              marginTop: 2,
            }}
          >
            {latest.bmi.toFixed(1)}
          </div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
            {latest.bmi < 18.5
              ? pick(locale, 'Дефицит', 'Underweight')
              : latest.bmi < 25
                ? pick(locale, 'Норма', 'Normal')
                : latest.bmi < 30
                  ? pick(locale, 'Избыток', 'Overweight')
                  : pick(locale, 'Ожирение', 'Obesity')}
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={pick(locale, 'FFMI и BMI тренд', 'FFMI and BMI trend')}
          >
            <defs>
              <linearGradient id="ffmiGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ffmiColor} stopOpacity="0.3" />
                <stop offset="100%" stopColor={ffmiColor} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="#555" />
            <line x1={PAD} y1={PAD} x2={PAD} y2={H - PAD} stroke="#555" />
            {[15, 20, 24, 26, 30].map((v) => (
              <text key={`ffmi-${v}`} x={PAD - 4} y={tyFFMI(v)} textAnchor="end" fill="#888" fontSize="10">
                {v}
              </text>
            ))}
            {[20, 30, 40].map((v) => (
              <text key={`bmi-${v}`} x={W - PAD + 4} y={tyBMI(v)} textAnchor="start" fill="#a78bfa" fontSize="10">
                {v}
              </text>
            ))}
            {data.map((p, i) => {
              const x = tx(i);
              const y = tyFFMI(p.ffmi);
              return (
                <circle
                  key={`ffmi-p-${i}`}
                  cx={x}
                  cy={y}
                  r="3"
                  fill={ffmiColor}
                  opacity={0.9}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={(e) => onMove(e, p, i)}
                  onMouseMove={(e) => onMove(e, p, i)}
                  onMouseLeave={onLeave}
                  onTouchStart={(e) => {
                    onMove(e, p, i);
                  }}
                />
              );
            })}
            {data.map((p, i) => {
              if (i === 0) return null;
              const x1 = tx(i - 1);
              const x2 = tx(i);
              const y1 = tyFFMI(data[i - 1].ffmi);
              const y2 = tyFFMI(p.ffmi);
              return (
                <line
                  key={`ffmi-l-${i}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={ffmiColor}
                  strokeWidth="2"
                  opacity={0.6}
                />
              );
            })}
            {data.map((p, i) => {
              if (i === 0) return null;
              return (
                <line
                  key={`bmi-l-${i}`}
                  x1={tx(i - 1)}
                  y1={tyBMI(data[i - 1].bmi)}
                  x2={tx(i)}
                  y2={tyBMI(p.bmi)}
                  stroke="#a78bfa"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  opacity={0.75}
                />
              );
            })}
            {data.map((p, i) => (
              <circle
                key={`bmi-p-${i}`}
                cx={tx(i)}
                cy={tyBMI(p.bmi)}
                r="2.5"
                fill="#a78bfa"
                opacity={0.85}
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => onMove(e, p, i)}
                onMouseMove={(e) => onMove(e, p, i)}
                onMouseLeave={onLeave}
                onTouchStart={(e) => {
                  onMove(e, p, i);
                }}
              />
            ))}
            <text x={W / 2} y={H - 4} textAnchor="middle" fill="#ffffff" fontSize="10">
              {data[0] ? weightDiaryDate(data[0].date, locale) : ''}
            </text>
            <text x={W - PAD} y={H - 4} textAnchor="end" fill="#ffffff" fontSize="10">
              {data.at(-1) ? weightDiaryDate(data.at(-1)!.date, locale) : ''}
            </text>
            {tooltip && (
              <>
                <rect
                  x={Math.min(tooltip.x + 8, W - 140)}
                  y={Math.max(tooltip.y - 50, 4)}
                  width={130}
                  height={44}
                  rx={6}
                  fill="rgba(0,0,0,0.9)"
                  stroke="#3f3f46"
                />
                <text x={Math.min(tooltip.x + 12, W - 136)} y={Math.max(tooltip.y - 32, 18)} fill="#fff" fontSize="10">
                  {weightDiaryDate(tooltip.date, locale)}
                </text>
                <text
                  x={Math.min(tooltip.x + 12, W - 136)}
                  y={Math.max(tooltip.y - 18, 32)}
                  fill={ffmiColor}
                  fontSize="10"
                >
                  FFMI {tooltip.ffmi.toFixed(1)}
                </text>
                <text
                  x={Math.min(tooltip.x + 12, W - 136)}
                  y={Math.max(tooltip.y - 6, 46)}
                  fill="#a78bfa"
                  fontSize="10"
                >
                  BMI {tooltip.bmi.toFixed(1)}
                </text>
              </>
            )}
          </svg>
        </div>
      </div>
    </section>
  );
};
