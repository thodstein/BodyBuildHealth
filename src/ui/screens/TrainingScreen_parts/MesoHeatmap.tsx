/**
 * MesoHeatmap.tsx — тепловая карта мезоцикла (F2.4).
 *
 * Показывает объём по группам мышц × неделям в виде цветовой сетки.
 * Цвет: зелёный (ок) → жёлтый (высокий) → красный (перегруз).
 * Кликабельная ячейка → toast с деталями.
 */
import React, { useMemo, useState } from 'react';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { GROUP_RU } from './program-types';
import { manualLandmarksFor } from '../../../engines/manual-constructor/manual-landmarks';
import { getVolumeLandmarks } from '../../../engines/volume-landmarks.engine';
import { CARD, DIM, DIM_STRONG, ACCENT } from './training-ui';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';

const MUSCLES = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'] as const;

const MesoHeatmapInner: React.FC<{
  program: UserProgram;
  dir: string;
  onToast?: (msg: string) => void;
  /** Версия MEV-калибровки: меняется после калибровки/сброса — форсит пересчёт ориентиров. */
  calVersion?: number;
  /** Применять ли MEV-калибровку (BB/hybrid — да; ARM/COMBAT — популяционные ориентиры). */
  applyMevCalibration?: boolean;
}> = ({ program, dir, onToast, calVersion, applyMevCalibration = true }) => {
  const [hoverCell, setHoverCell] = useState<{ m: string; w: number } | null>(null);

  const data = useMemo(() => {
    if (dir !== 'bb' || !program.bb) return null;
    const level = program.meta.level;
    // Сетов по каждой мышце в каждой неделе
    const weeks = program.bb.weeks;
    if (weeks.length === 0) return null;
    const lmByMuscle: Record<string, { mev: number; mav: number; mrv: number }> = {};
    for (const m of MUSCLES) {
      // ББ-теплокарта: персональные ориентиры при завершённой MEV-калибровке, иначе популяционные.
      // ARM/COMBAT (applyMevCalibration === false) всегда на популяционных.
      const lm = applyMevCalibration === false ? getVolumeLandmarks(level, m) : manualLandmarksFor(level, m);
      if (lm) lmByMuscle[m] = { mev: lm.mev, mav: lm.mav, mrv: lm.mrv };
    }
    const grid: Record<string, number[]> = {};
    for (const m of MUSCLES) grid[m] = weeks.map(() => 0);
    for (let wi = 0; wi < weeks.length; wi++) {
      for (const s of weeks[wi].sessions ?? []) {
        for (const b of s.blocks ?? []) {
          if (!b.muscle) continue;
          grid[b.muscle] = grid[b.muscle] || [];
          grid[b.muscle][wi] = (grid[b.muscle][wi] || 0) + (b.sets?.length || 0);
        }
      }
    }
    return { weeks: weeks.length, grid, lmByMuscle };
    // calVersion в зависимостях: калибровка MEV живёт в localStorage вне React-пропсов.
  }, [program, dir, calVersion, applyMevCalibration]);

  if (!data) return null;
  const { weeks, grid, lmByMuscle } = data;
  const cellW = 22;
  const cellH = 22;
  const labelW = 70;
  const svgW = labelW + cellW * weeks + 4;
  const svgH = cellH * MUSCLES.length + 8;

  const colorFor = (sets: number, lm: { mev: number; mav: number; mrv: number } | undefined) => {
    if (!lm || sets === 0) return 'rgba(255,255,255,0.04)';
    if (sets > lm.mrv) return 'rgba(239,68,68,0.7)'; // over
    if (sets >= lm.mav) return 'rgba(245,158,11,0.7)'; // high
    if (sets >= lm.mev) return 'rgba(34,197,94,0.5)'; // ok
    return 'rgba(96,165,250,0.4)'; // under
  };

  // Ячейка доступна с клавиатуры: focus = hover, Enter/Space = тот же toast.
  const describeCell = (m: string, wi: number): string => {
    const sets = grid[m]?.[wi] ?? 0;
    const lm = lmByMuscle[m];
    return `${GROUP_RU[m] ?? m}, нед ${wi + 1}: ${ruCount(sets, RU_SETS)}${lm ? ` (MRV ${lm.mrv})` : ''}`;
  };
  const showCell = (m: string, wi: number) => onToast?.(describeCell(m, wi));
  // Один tab-стоп на всю сетку (иначе 52 недели × 6 мышц = 312 остановок):
  // дальше — стрелки/Home/End, как в попапах редактора.
  const firstFocus = (() => {
    for (let mi = 0; mi < MUSCLES.length; mi += 1) {
      for (let wi = 0; wi < weeks; wi += 1) {
        if ((grid[MUSCLES[mi]]?.[wi] ?? 0) > 0) return { mi, wi };
      }
    }
    return { mi: 0, wi: 0 };
  })();
  const focusNeighbour = (event: React.KeyboardEvent<SVGRectElement>, mi: number, wi: number) => {
    const svg = (event.currentTarget as SVGRectElement).ownerSVGElement;
    if (!svg) return;
    const next = svg.querySelector<SVGRectElement>(`[data-cell-m="${mi}"][data-cell-w="${wi}"]`);
    next?.focus();
  };

  return (
    <div className="train-mesoheatmap" style={{ ...CARD, padding: 10, borderLeft: '3px solid #f59e0b' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: ACCENT }}>🔥 Тепловая карта мезоцикла</span>
        <span style={{ fontSize: 10, color: DIM, marginLeft: 'auto' }}>{weeks} нед × 6 мышц</span>
      </div>
      <div style={{ fontSize: 10, color: DIM, marginBottom: 6 }}>
        Цвет: 🟦 недобор (ниже MEV) · 🟩 ок (MEV→MAV) · 🟧 высокий (MAV→MRV) · 🟥 перегруз (выше MRV). Клик — детали.
      </div>
      <div style={{ overflowX: 'auto' }}>
        <svg
          width={svgW}
          height={svgH}
          style={{ display: 'block' }}
          viewBox={`0 0 ${svgW} ${svgH}`}
          role="group"
          aria-label="Тепловая карта объёма по неделям"
        >
          {/* Метки недель сверху */}
          {Array.from({ length: weeks }, (_, wi) => (
            <text key={wi} x={labelW + cellW * (wi + 0.5)} y={6} fontSize="9" fill={DIM} textAnchor="middle">
              {wi + 1}
            </text>
          ))}
          {/* Строки мышц */}
          {MUSCLES.map((m, mi) => {
            const lm = lmByMuscle[m];
            return (
              <g key={m}>
                <text x={labelW - 4} y={16 + cellH * mi + cellH * 0.7} fontSize="10" fill={DIM_STRONG} textAnchor="end">
                  {GROUP_RU[m] ?? m}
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
                        stroke={isHover ? '#fff' : 'transparent'}
                        strokeWidth={isHover ? 1.5 : 0}
                        role="button"
                        tabIndex={mi === firstFocus.mi && wi === firstFocus.wi ? 0 : -1}
                        data-cell-m={mi}
                        data-cell-w={wi}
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
                          if (nextMi < 0 || nextMi >= MUSCLES.length || nextWi < 0 || nextWi >= weeks) return;
                          focusNeighbour(event, nextMi, nextWi);
                        }}
                        onClick={() => showCell(m, wi)}
                        style={{ cursor: 'pointer' }}
                      />
                      <text
                        x={labelW + cellW * (wi + 0.5)}
                        y={14 + cellH * mi + cellH * 0.7}
                        fontSize="8"
                        fill={sets > 0 ? '#fff' : 'rgba(255,255,255,0.25)'}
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
        <div style={{ fontSize: 10, color: 'var(--text-light, #fff)', marginTop: 4, fontFamily: 'monospace' }}>
          {GROUP_RU[hoverCell.m] ?? hoverCell.m} · нед {hoverCell.w + 1}:{' '}
          {ruCount(grid[hoverCell.m]?.[hoverCell.w] ?? 0, RU_SETS)}
          {lmByMuscle[hoverCell.m] && ` (MRV ${lmByMuscle[hoverCell.m]!.mrv})`}
        </div>
      )}
    </div>
  );
};

/** Теплокарта мезоцикла пересчитывалась на каждый рендер редактора (52 недели =
 * ~300 мс в jsdom). memo по `program`/`dir` убирает работу с посторонних апдейтов. */
export const MesoHeatmap = React.memo(MesoHeatmapInner);
