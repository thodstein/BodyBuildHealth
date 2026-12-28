/**
 * ArmHeatmap.tsx — тепловая карта для арм-плана (PRO).
 * Зеркало MesoHeatmap.tsx, но для всех ARM_MUSCLES (18 групп, канон движка).
 * Редизайн на arm-design-system; логика и строки 1-в-1.
 */
import React, { useMemo, useState } from 'react';
import { getArmLandmarks } from '../../../engines/arm/arm-volume-landmarks.engine';
import type { ArmPlan } from '../../../engines/arm/arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ARM_MUSCLE_EN } from '../../../data/arm-programs-en';
import { ARM_ES, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { AdCard } from './arm-design-system';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';

/** Цвет ячейки: ровно MAV — ещё оптимум (канон volumeStatusOf), поэтому
 *  амбер начинается только выше MAV, а не с MAV включительно. */
export function colorFor(sets: number, lm: { mev: number; mav: number; mrv: number } | undefined): string {
  if (!lm || sets === 0) return 'rgba(255,255,255,0.04)';
  if (sets > lm.mrv) return 'rgba(239,68,68,0.7)';
  if (sets > lm.mav) return 'rgba(245,158,11,0.7)';
  if (sets >= lm.mev) return 'rgba(34,197,94,0.5)';
  return 'rgba(96,165,250,0.4)';
}

/** Точный словарный ES-перевод без шаблонного матчинга (для строк движка/динамических подписей). */
function pickExact(locale: ArmLang, ru: string, en: string): string {
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

export const ArmHeatmap: React.FC<{ plan: ArmPlan; onToast?: (msg: string) => void }> = ({ plan, onToast }) => {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [hoverCell, setHoverCell] = useState<{ m: string; w: number } | null>(null);
  // Roving tabindex: в Tab-порядке ровно одна ячейка (иначе 18×52 = 936 остановок),
  // фокус переезжает стрелками/Home/End и остаётся на последней активной ячейке.
  const [focusCell, setFocusCell] = useState<{ mi: number; wi: number } | null>(null);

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

  // Клавиатура: один tab-стоп на сетку + стрелки/Home/End (иначе недели × группы —
  // сотни остановок). role="img" у svg делал бы ячейки презентационными для
  // скринридера. Ячейка — momentary action (toast), не переключатель, поэтому
  // aria-pressed не ставим (ложный toggle для скринридера).
  const muscleLabel = (m: string): string =>
    pickExact(locale, ARM_MUSCLE_RU[m] || 'Мышца', ARM_MUSCLE_EN[m] || 'Muscle');
  const setsLabel = (sets: number): string =>
    pickExact(locale, ruCount(sets, RU_SETS), `${sets} ${sets === 1 ? 'set' : 'sets'}`);
  const statusFor = (sets: number, lm: { mev: number; mav: number; mrv: number } | undefined): string => {
    if (!lm) return t('нет ориентира', 'no landmark');
    if (sets <= 0) return t('нет объёма', 'no volume');
    if (sets > lm.mrv) return t('выше MRV', 'above MRV');
    if (sets > lm.mav) return 'MAV→MRV';
    if (sets >= lm.mev) return 'MEV→MAV';
    return t('ниже MEV', 'below MEV');
  };
  const describeCell = (m: string, wi: number): string => {
    const sets = grid[m]?.[wi] ?? 0;
    const lm = lmByMuscle[m];
    const status = statusFor(sets, lm);
    const week = t(`нед ${wi + 1}`, `week ${wi + 1}`);
    return `${muscleLabel(m)}, ${week}: ${setsLabel(sets)}, ${status}${lm ? ` (MEV ${lm.mev}, MRV ${lm.mrv})` : ''}`;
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
  const activeFocus =
    focusCell && focusCell.mi >= 0 && focusCell.mi < ARM_MUSCLES.length && focusCell.wi >= 0 && focusCell.wi < weeks
      ? focusCell
      : firstFocus;
  const focusCellAt = (event: React.KeyboardEvent<SVGRectElement>, mi: number, wi: number) => {
    const rows = ARM_MUSCLES.length;
    const nextMi = ((mi % rows) + rows) % rows;
    const nextWi = ((wi % weeks) + weeks) % weeks;
    setFocusCell({ mi: nextMi, wi: nextWi });
    setHoverCell({ m: ARM_MUSCLES[nextMi], w: nextWi });
    const svg = (event.currentTarget as SVGRectElement).ownerSVGElement;
    svg?.querySelector<SVGRectElement>(`[data-arm-cell-m="${nextMi}"][data-arm-cell-w="${nextWi}"]`)?.focus();
  };
  const handleCellKeyDown = (event: React.KeyboardEvent<SVGRectElement>, m: string, mi: number, wi: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      showCell(m, wi);
      return;
    }
    const rows = ARM_MUSCLES.length;
    let nextMi = mi;
    let nextWi = wi;
    switch (event.key) {
      case 'ArrowRight':
        nextWi = wi + 1;
        if (nextWi >= weeks) {
          nextWi = 0;
          nextMi = (mi + 1) % rows;
        }
        break;
      case 'ArrowLeft':
        nextWi = wi - 1;
        if (nextWi < 0) {
          nextWi = weeks - 1;
          nextMi = (mi - 1 + rows) % rows;
        }
        break;
      case 'ArrowDown':
        nextMi = (mi + 1) % rows;
        break;
      case 'ArrowUp':
        nextMi = (mi - 1 + rows) % rows;
        break;
      case 'Home':
        if (event.ctrlKey) nextMi = 0;
        nextWi = 0;
        break;
      case 'End':
        if (event.ctrlKey) nextMi = rows - 1;
        nextWi = weeks - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    focusCellAt(event, nextMi, nextWi);
  };

  return (
    <div className="train-armheatmap ath-scope">
      <AdCard>
        <div className="ad-sec-t">{t('🔥 Тепловая карта — арм', '🔥 Muscle volume heatmap — arm')}</div>
        <div className="ad-muted">
          {t(`${weeks} нед × ${ARM_MUSCLES.length} групп`, `${weeks} wk × ${ARM_MUSCLES.length} groups`)}
        </div>
        <div className="ad-row" data-arm="heat-legend">
          <span className="ad-tag" data-hm="low">
            {t('ниже MEV', 'below MEV')}
          </span>
          <span className="ad-tag" data-hm="mev">
            MEV→MAV
          </span>
          <span className="ad-tag" data-hm="mav">
            MAV→MRV
          </span>
          <span className="ad-tag" data-hm="over">
            {t('выше MRV', 'above MRV')}
          </span>
        </div>
        <div className="ad-muted">
          {t(
            'Клик — детали. Боковое давление: низкий MRV (плечо). Сухожилия: лимит по уровню.',
            'Tap a cell for details. Side pressure: low MRV (shoulder). Tendons: limit by level.',
          )}
        </div>
        <div className="ad-heat">
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            role="group"
            aria-label={t(
              'Тепловая карта объёма арм-групп по неделям',
              'Muscle volume heatmap of arm muscle groups by weeks',
            )}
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
                    {muscleLabel(m)}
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
                          tabIndex={activeFocus.mi === mi && activeFocus.wi === wi ? 0 : -1}
                          data-arm-cell-m={mi}
                          data-arm-cell-w={wi}
                          aria-label={describeCell(m, wi)}
                          onMouseEnter={() => setHoverCell({ m, w: wi })}
                          onMouseLeave={() => setHoverCell(null)}
                          onFocus={() => {
                            setFocusCell({ mi, wi });
                            setHoverCell({ m, w: wi });
                          }}
                          onBlur={() => setHoverCell(null)}
                          onKeyDown={(event) => handleCellKeyDown(event, m, mi, wi)}
                          onClick={() => showCell(m, wi)}
                          style={{ cursor: 'pointer' }}
                        />
                        <text
                          x={labelW + cellW * (wi + 0.5)}
                          y={14 + cellH * mi + cellH * 0.65}
                          fontSize="8"
                          fill={sets > 0 ? 'var(--ad-text)' : 'var(--ad-faint)'}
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
            {muscleLabel(hoverCell.m)} · {t(`нед ${hoverCell.w + 1}`, `week ${hoverCell.w + 1}`)}:{' '}
            {setsLabel(grid[hoverCell.m]?.[hoverCell.w] ?? 0)}
            {lmByMuscle[hoverCell.m] &&
              ` (MEV ${lmByMuscle[hoverCell.m]!.mev} MAV ${lmByMuscle[hoverCell.m]!.mav} MRV ${lmByMuscle[hoverCell.m]!.mrv})`}
          </div>
        )}
      </AdCard>
    </div>
  );
};
