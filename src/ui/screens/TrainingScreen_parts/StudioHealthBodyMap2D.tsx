/**
 * StudioHealthBodyMap2D.tsx — B1 «Полная 2D-карта тела» студии «Здоровье» (HS-1).
 *
 * Схематичная фигура (спереди/сзади) в SVG + 95 зон каталога `BODY_ZONE_LIST`
 * (`health-body-map.engine.ts`) со сторонами. Тепло зоны — средняя оценка 0–10,
 * 5 ступеней (`data-heat` 0–4), цвета — токены `--heat-0…4` (AA в обеих темах).
 * Маркер — кнопка-зона с aria-label (значение + зона). Старые 9 зон дневника
 * раскладываются на детальные зоны в движке (`normalizeZonesToDetail`).
 */
import React from 'react';
import { BODY_ZONE_LIST } from '../../../engines/studios/health-body-map.engine';

export interface StudioHealthBodyMap2DProps {
  /** Средние оценки боли 0–10 по id зоны (детальные id карты). */
  heat: Record<string, number>;
  /** Подпись окна наблюдения. */
  windowLabel: string;
  /** Клик по зоне (например, показать динамику зоны). */
  onZoneClick?: (zoneId: string) => void;
  /** Выбранная зона (подсветка). */
  selectedZone?: string | null;
}

const FRONT_CX = 90;
const BACK_CX = 270;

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
  return (
    <div className="hbm-wrap">
      <svg
        className="hbm-svg"
        viewBox="0 0 360 420"
        role="group"
        aria-label={`Карта боли: спереди и сзади, ${BODY_ZONE_LIST.length} зон, окно ${windowLabel}`}
        data-zones={BODY_ZONE_LIST.length}
      >
        <Silhouette dx={0} />
        <Silhouette dx={180} />
        {BODY_ZONE_LIST.map((z) => {
          const b = heatBucket(heat[z.id]);
          const value = Number.isFinite(Number(heat[z.id])) ? Math.round(Number(heat[z.id]) * 10) / 10 : 0;
          const title = `${z.label}: ${value}/10 (${windowLabel})`;
          const selected = selectedZone === z.id;
          const x = (z.view === 'front' ? FRONT_CX : BACK_CX) + z.dx;
          return (
            <g
              key={z.id}
              className="hbm-zone"
              role={onZoneClick ? 'button' : undefined}
              tabIndex={onZoneClick ? 0 : undefined}
              aria-label={title}
              data-heat={b}
              data-zone={z.id}
              data-view={z.view}
              data-side={z.side}
              data-selected={selected ? 'true' : undefined}
              transform={`translate(${x},${z.y})`}
              onClick={onZoneClick ? () => onZoneClick(z.id) : undefined}
              onKeyDown={
                onZoneClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onZoneClick(z.id);
                      }
                    }
                  : undefined
              }
            >
              <circle r={b > 0 ? 11 : 8} className="hbm-zone-dot" />
              <text className="hbm-zone-num" textAnchor="middle" dominantBaseline="central">
                {value > 0 ? value : ''}
              </text>
              <title>{title}</title>
            </g>
          );
        })}
        <text className="hbm-caption" x="90" y="418" textAnchor="middle">
          Спереди
        </text>
        <text className="hbm-caption" x="270" y="418" textAnchor="middle">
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
