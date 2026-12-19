/**
 * ArmHeatmap.tsx — тепловая карта для арм-плана (PRO).
 * Зеркало MesoHeatmap.tsx, но для 8 ключевых арм-групп.
 * Редизайн на arm-design-system; логика и строки 1-в-1.
 */
import React, { useMemo, useState } from 'react';
import { getArmLandmarks } from '../../../engines/arm/arm-volume-landmarks.engine';
import type { ArmPlan } from '../../../engines/arm/arm-types';
import { ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { AdCard } from './arm-design-system';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';

const ARM_MUSCLES = [
  'wrist_flexors',
  'pronators',
  'supinators',
  'brachialis',
  'risers',
  'grip_support',
  'grip_pinch',
  'grip_crush',
  'thumb',
  'side_pressure',
  'back_pressure',
  'shoulder_stab',
] as const;

/** Цвет ячейки: ровно MAV — ещё оптимум (канон volumeStatusOf), поэтому
 *  амбер начинается только выше MAV, а не с MAV включительно. */
export function colorFor(sets: number, lm: { mev: number; mav: number; mrv: number } | undefined): string {
  if (!lm || sets === 0) return 'rgba(255,255,255,0.04)';
  if (sets > lm.mrv) return 'rgba(239,68,68,0.7)';
  if (sets > lm.mav) return 'rgba(245,158,11,0.7)';
  if (sets >= lm.mev) return 'rgba(34,197,94,0.5)';
  return 'rgba(96,165,250,0.4)';
}

export const ArmHeatmap: React.FC<{ plan: ArmPlan; onToast?: (msg: string) => void }> = ({ plan, onToast }) => {
  const [hoverCell, setHoverCell] = useState<{ m: string; w: number } | null>(null);

  const data = useMemo(() => {
    if (!plan || !plan.weeks) return null;
    const weeks = plan.weeks.length;
    if (weeks === 0) return null;
    const level = plan.level || 'intermediate';
    const lmByMuscle: Record<string, { mev: number; mav: number; mrv: number }> = {};
    for (const m of ARM_MUSCLES) {
      const lm = getArmLandmarks(level, m);
      lmByMuscle[m] = { mev: lm.mev, mav: lm.mav, mrv: lm.mrv };
    }
    const grid: Record<string, number[]> = {};
    for (const m of ARM_MUSCLES) grid[m] = Array(weeks).fill(0);
    for (let wi = 0; wi < weeks; wi++) {
      const wk = plan.weeks[wi];
      for (const sess of (wk as any).sessions ?? []) {
        for (const ex of sess.exercises ?? []) {
          const mus = ex.muscle as string;
          if ((ARM_MUSCLES as readonly string[]).includes(mus)) {
            grid[mus][wi] = (grid[mus][wi] || 0) + (ex.sets || 0);
          }
        }
      }
    }
    return { weeks, grid, lmByMuscle };
  }, [plan]);

  if (!data) return null;
  const { weeks, grid, lmByMuscle } = data;
  const cellW = 28;
  const cellH = 24;
  const labelW = 124;
  const svgW = labelW + cellW * weeks + 4;
  const svgH = cellH * ARM_MUSCLES.length + 16;

  // Клавиатура: один tab-стоп на сетку + стрелки (иначе недели × группы — сотни
  // остановок). role="img" у svg делал бы ячейки презентационными для скринридера.
  const describeCell = (m: string, wi: number): string => {
    const sets = grid[m]?.[wi] ?? 0;
    const lm = lmByMuscle[m];
    return `${ARM_MUSCLE_RU[m] ?? m}, нед ${wi + 1}: ${ruCount(sets, RU_SETS)}${lm ? ` (MRV ${lm.mrv})` : ''}`;
  };
  const showCell = (m: string, wi: number) => onToast?.(describeCell(m, wi));
  const firstFocus = (() => {
    for (let mi = 0; mi < ARM_MUSCLES.length; mi += 1) {
      for (let wi = 0; wi < weeks; wi += 1) {
        if ((grid[ARM_MUSCLES[mi]]?.[wi] ?? 0) > 0) return { mi, wi };
      }
    }
    return { mi: 0, wi: 0 };
  })();
  const focusNeighbour = (event: React.KeyboardEvent<SVGRectElement>, mi: number, wi: number) => {
    const svg = (event.currentTarget as SVGRectElement).ownerSVGElement;
    if (!svg) return;
    svg.querySelector<SVGRectElement>(`[data-arm-cell-m="${mi}"][data-arm-cell-w="${wi}"]`)?.focus();
  };

  return (
    <div className="train-armheatmap">
      <AdCard>
        <div className="ad-sec-t">🔥 Тепловая карта — арм</div>
        <div className="ad-muted">
          {weeks} нед × {ARM_MUSCLES.length} групп
        </div>
        <div className="ad-row" data-arm="heat-legend">
          <span className="ad-tag" data-hm="low">
            ниже MEV
          </span>
          <span className="ad-tag" data-hm="mev">
            MEV→MAV
          </span>
          <span className="ad-tag" data-hm="mav">
            MAV→MRV
          </span>
          <span className="ad-tag" data-hm="over">
            выше MRV
          </span>
        </div>
        <div className="ad-muted">Клик — детали. Боковое давление: низкий MRV (плечо). Сухожилия: лимит по уровню.</div>
        <div className="ad-heat">
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            role="group"
            aria-label="Тепловая карта объёма"
          >
            {Array.from({ length: weeks }, (_, wi) => (
              <text
                key={wi}
                x={labelW + cellW * (wi + 0.5)}
                y={10}
                fontSize="9"
                fill="var(--text-dim, var(--ad-c-muted))"
                textAnchor="middle"
              >
                {wi + 1}
              </text>
            ))}
            {ARM_MUSCLES.map((m, mi) => {
              const lm = lmByMuscle[m];
              return (
                <g key={m}>
                  <text
                    x={labelW - 4}
                    y={18 + cellH * mi + cellH * 0.6}
                    fontSize="9"
                    fill="var(--text-light, var(--ad-dim))"
                    textAnchor="end"
                  >
                    {ARM_MUSCLE_RU[m] ?? m}
                  </text>
                  {Array.from({ length: weeks }, (_, wi) => {
                    const sets = grid[m]?.[wi] ?? 0;
                    const c = colorFor(sets, lm);
                    const isHover = hoverCell?.m === m && hoverCell?.w === wi;
                    return (
                      <g key={wi}>
                        <rect
                          x={labelW + cellW * wi}
                          y={14 + cellH * mi}
                          width={cellW - 1}
                          height={cellH - 1}
                          rx={2}
                          fill={c}
                          stroke={isHover ? 'var(--ad-text)' : 'transparent'}
                          strokeWidth={isHover ? 1.5 : 0}
                          role="button"
                          tabIndex={mi === firstFocus.mi && wi === firstFocus.wi ? 0 : -1}
                          data-arm-cell-m={mi}
                          data-arm-cell-w={wi}
                          aria-label={describeCell(m, wi)}
                          onMouseEnter={() => setHoverCell({ m, w: wi })}
                          onMouseLeave={() => setHoverCell(null)}
                          onFocus={() => setHoverCell({ m, w: wi })}
                          onBlur={() => setHoverCell(null)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              showCell(m, wi);
                              return;
                            }
                            const keys: Record<string, [number, number]> = {
                              ArrowRight: [mi, wi + 1],
                              ArrowLeft: [mi, wi - 1],
                              ArrowDown: [mi + 1, wi],
                              ArrowUp: [mi - 1, wi],
                              Home: [mi, 0],
                              End: [mi, weeks - 1],
                            };
                            const target = keys[event.key];
                            if (!target) return;
                            event.preventDefault();
                            const [nextMi, nextWi] = target;
                            if (nextMi < 0 || nextMi >= ARM_MUSCLES.length || nextWi < 0 || nextWi >= weeks) return;
                            focusNeighbour(event, nextMi, nextWi);
                          }}
                          onClick={() => showCell(m, wi)}
                          style={{ cursor: 'pointer' }}
                        />
                        <text
                          x={labelW + cellW * (wi + 0.5)}
                          y={14 + cellH * mi + cellH * 0.65}
                          fontSize="8"
                          fill={sets > 0 ? 'var(--ad-text)' : 'rgba(255,255,255,0.25)'}
                          textAnchor="middle"
                          pointerEvents="none"
                        >
                          {sets > 0 ? sets : ''}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        </div>
        {hoverCell && (
          <div className="ad-muted ad-code">
            {ARM_MUSCLE_RU[hoverCell.m] ?? hoverCell.m} · нед {hoverCell.w + 1}:{' '}
            {ruCount(grid[hoverCell.m]?.[hoverCell.w] ?? 0, RU_SETS)}
            {lmByMuscle[hoverCell.m] &&
              ` (MEV ${lmByMuscle[hoverCell.m]!.mev} MAV ${lmByMuscle[hoverCell.m]!.mav} MRV ${lmByMuscle[hoverCell.m]!.mrv})`}
          </div>
        )}
      </AdCard>
    </div>
  );
};
