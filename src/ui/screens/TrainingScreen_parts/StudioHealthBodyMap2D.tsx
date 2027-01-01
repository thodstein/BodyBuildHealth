/**
 * StudioHealthBodyMap2D.tsx — B1 «Карта боли 2D» студии «Здоровье» (HS-волна 1).
 *
 * Схематичная фигура человека (спереди/сзади) в SVG + маркеры зон боли из
 * `PAIN_ZONE_LIST` (9 зон дневника здоровья). Тепло зоны — средняя оценка 0–10,
 * разбитая на 5 ступеней (`data-heat` 0–4), цвета — токены `--heat-0…4` (AA в
 * обеих темах). Маркер — кнопка-зона с aria-label (значение + зона).
 */
import React from 'react';
import { PAIN_ZONE_LIST } from '../ProfileScreen_v2/diary-helpers';

export interface StudioHealthBodyMap2DProps {
  /** Средние оценки боли 0–10 по id зоны. */
  heat: Record<string, number>;
  /** Подпись окна наблюдения. */
  windowLabel: string;
  /** Клик по зоне (например, показать динамику зоны). */
  onZoneClick?: (zoneId: string) => void;
  /** Выбранная зона (подсветка). */
  selectedZone?: string | null;
}

interface ZoneMarker {
  id: string;
  x: number;
  y: number;
}

const FRONT_MARKERS: ZoneMarker[] = [
  { id: 'neck', x: 90, y: 72 },
  { id: 'shoulders', x: 62, y: 96 },
  { id: 'shoulders', x: 118, y: 96 },
  { id: 'elbows', x: 45, y: 152 },
  { id: 'elbows', x: 135, y: 152 },
  { id: 'wrists', x: 37, y: 208 },
  { id: 'wrists', x: 143, y: 208 },
  { id: 'hips', x: 72, y: 212 },
  { id: 'hips', x: 108, y: 212 },
  { id: 'knees', x: 72, y: 300 },
  { id: 'knees', x: 108, y: 300 },
  { id: 'ankles', x: 72, y: 384 },
  { id: 'ankles', x: 108, y: 384 },
];

const BACK_MARKERS: ZoneMarker[] = [
  { id: 'neck', x: 270, y: 72 },
  { id: 'shoulders', x: 242, y: 96 },
  { id: 'shoulders', x: 298, y: 96 },
  { id: 'upper_back', x: 270, y: 124 },
  { id: 'lower_back', x: 270, y: 186 },
  { id: 'elbows', x: 225, y: 152 },
  { id: 'elbows', x: 315, y: 152 },
  { id: 'wrists', x: 217, y: 208 },
  { id: 'wrists', x: 323, y: 208 },
  { id: 'hips', x: 252, y: 212 },
  { id: 'hips', x: 288, y: 212 },
  { id: 'knees', x: 252, y: 300 },
  { id: 'knees', x: 288, y: 300 },
  { id: 'ankles', x: 252, y: 384 },
  { id: 'ankles', x: 288, y: 384 },
];

const ZONE_LABEL: Record<string, string> = Object.fromEntries(PAIN_ZONE_LIST.map((z) => [z.id, z.label]));

/** 0–10 → ступень тепла 0–4. */
export function heatBucket(score: number | undefined): 0 | 1 | 2 | 3 | 4 {
  const v = Number(score);
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v < 3) return 1;
  if (v < 5) return 2;
  if (v < 7) return 3;
  return 4;
}

function Silhouette({ dx }: { dx: number }) {
  return (
    <g className="hbm-silhouette" transform={`translate(${dx},0)`} aria-hidden="true">
      <circle cx="90" cy="38" r="18" />
      <rect x="66" y="86" width="48" height="116" rx="16" />
      <line x1="64" y1="98" x2="44" y2="204" strokeWidth="12" strokeLinecap="round" />
      <line x1="116" y1="98" x2="136" y2="204" strokeWidth="12" strokeLinecap="round" />
      <line x1="78" y1="200" x2="72" y2="376" strokeWidth="14" strokeLinecap="round" />
      <line x1="102" y1="200" x2="108" y2="376" strokeWidth="14" strokeLinecap="round" />
      <line x1="72" y1="378" x2="62" y2="392" strokeWidth="10" strokeLinecap="round" />
      <line x1="108" y1="378" x2="118" y2="392" strokeWidth="10" strokeLinecap="round" />
    </g>
  );
}

export const StudioHealthBodyMap2D: React.FC<StudioHealthBodyMap2DProps> = ({
  heat,
  windowLabel,
  onZoneClick,
  selectedZone,
}) => {
  const markers = [...FRONT_MARKERS, ...BACK_MARKERS];
  return (
    <div className="hbm-wrap">
      <svg
        className="hbm-svg"
        viewBox="0 0 360 410"
        role="group"
        aria-label={`Карта боли: спереди и сзади, окно ${windowLabel}`}
      >
        <Silhouette dx={0} />
        <Silhouette dx={180} />
        {markers.map((m, i) => {
          const b = heatBucket(heat[m.id]);
          const label = ZONE_LABEL[m.id] || m.id;
          const value = Number.isFinite(Number(heat[m.id])) ? Math.round(Number(heat[m.id]) * 10) / 10 : 0;
          const title = `${label}: ${value}/10 (${windowLabel})`;
          const selected = selectedZone === m.id;
          return (
            <g
              key={`${m.id}-${i}`}
              className="hbm-zone"
              role={onZoneClick ? 'button' : undefined}
              tabIndex={onZoneClick ? 0 : undefined}
              aria-label={title}
              data-heat={b}
              data-zone={m.id}
              data-selected={selected ? 'true' : undefined}
              transform={`translate(${m.x},${m.y})`}
              onClick={onZoneClick ? () => onZoneClick(m.id) : undefined}
              onKeyDown={
                onZoneClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onZoneClick(m.id);
                      }
                    }
                  : undefined
              }
            >
              <circle r="14" className="hbm-zone-dot" />
              <text className="hbm-zone-num" textAnchor="middle" dominantBaseline="central">
                {value > 0 ? value : ''}
              </text>
              <title>{title}</title>
            </g>
          );
        })}
        <text className="hbm-caption" x="90" y="406" textAnchor="middle">
          Спереди
        </text>
        <text className="hbm-caption" x="270" y="406" textAnchor="middle">
          Сзади
        </text>
      </svg>
      <div className="hbm-legend" aria-hidden="true">
        <span className="hbm-legend-live">Сила боли:</span>
        <span className="hbm-legend-item" data-heat="0">
          0
        </span>
        <span className="hbm-legend-item" data-heat="1">
          1–2
        </span>
        <span className="hbm-legend-item" data-heat="2">
          3–4
        </span>
        <span className="hbm-legend-item" data-heat="3">
          5–6
        </span>
        <span className="hbm-legend-item" data-heat="4">
          7–10
        </span>
      </div>
    </div>
  );
};

export default StudioHealthBodyMap2D;
