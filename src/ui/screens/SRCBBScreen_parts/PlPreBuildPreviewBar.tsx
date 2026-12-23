/**
 * PlPreBuildPreviewBar.tsx — Live pre-build preview for PL-Auto:
 * weekly S/B/D tonnage estimate, Prilepin %1RM intensity zone distribution,
 * projected peak total & DOTS coefficient.
 */
import React, { useMemo } from 'react';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { AthIcon, AthKpiGrid, AthKpiTile } from '../../kit/athletic-ui';

export interface PrilepinZoneStats {
  lt70: number;
  z70_80: number;
  z80_90: number;
  gt90: number;
  totalSets: number;
  weeklyTonnageKg: number;
}

export function calcTemplatePrilepinPreview(
  template: SRCycleTemplate | null | undefined,
  pmSquat: number,
  pmBench: number,
  pmDead: number,
): PrilepinZoneStats {
  if (!template) return { lt70: 0, z70_80: 0, z80_90: 0, gt90: 0, totalSets: 0, weeklyTonnageKg: 0 };
  const days = template.weeks?.[0] ?? template.week1 ?? [];
  let lt70 = 0;
  let z70_80 = 0;
  let z80_90 = 0;
  let gt90 = 0;
  let weeklyTonnageKg = 0;
  const guessPm = (name: string): number => {
    const n = name.toLowerCase().replace(/ё/g, 'е');
    if (/присед|squat/.test(n)) return pmSquat || 120;
    if (/жим\s+(?:штанги\s+)?лежа|^жим$|bench/.test(n)) return pmBench || 90;
    if (/станов|сумо|deadlift/.test(n)) return pmDead || 150;
    return Math.round(((pmBench || 90) * 0.55));
  };
  for (const d of days) {
    for (const ex of d.exercises || []) {
      const pm = guessPm(ex.name);
      for (const s of ex.sets || []) {
        const sets = Math.max(0, s.sets || 0);
        const reps = Math.max(0, s.reps || 0);
        const pct = s.pct || 0;
        weeklyTonnageKg += pm * pct * reps * sets;
        if (pct < 0.7) lt70 += sets;
        else if (pct < 0.8) z70_80 += sets;
        else if (pct < 0.9) z80_90 += sets;
        else gt90 += sets;
      }
    }
  }
  return {
    lt70,
    z70_80,
    z80_90,
    gt90,
    totalSets: lt70 + z70_80 + z80_90 + gt90,
    weeklyTonnageKg: Math.round(weeklyTonnageKg),
  };
}

/** Simplified DOTS approximation (male/female coefficients). */
export function estimateDots(totalKg: number, bwKg: number, sex: 'male' | 'female' = 'male'): number {
  if (!(totalKg > 0) || !(bwKg > 0)) return 0;
  const bw = Math.max(40, Math.min(210, bwKg));
  const c =
    sex === 'female'
      ? [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706]
      : [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093];
  const denom = c[0] + c[1] * bw + c[2] * bw ** 2 + c[3] * bw ** 3 + c[4] * bw ** 4;
  if (!(denom > 0)) return 0;
  return Math.round((totalKg * 500) / denom * 10) / 10;
}

export const PlPreBuildPreviewBar: React.FC<{
  template: SRCycleTemplate | null | undefined;
  pmSquat: number;
  pmBench: number;
  pmDead: number;
  bodyWeight: number;
  sex?: 'male' | 'female';
}> = ({ template, pmSquat, pmBench, pmDead, bodyWeight, sex = 'male' }) => {
  const stats = useMemo(
    () => calcTemplatePrilepinPreview(template, pmSquat, pmBench, pmDead),
    [template, pmSquat, pmBench, pmDead],
  );
  const total = Math.max(0, (pmSquat || 0) + (pmBench || 0) + (pmDead || 0));
  const dots = useMemo(() => estimateDots(total, bodyWeight, sex), [total, bodyWeight, sex]);
  const pct = (n: number) => (stats.totalSets > 0 ? Math.round((n / stats.totalSets) * 100) : 0);

  if (!template) return null;
  return (
    <div className="ath-card ath-scope" data-testid="pl-prebuild-preview" style={{ margin: '8px 0 10px' }}>
      <div className="ath-card__head" style={{ marginBottom: 8 }}>
        <span className="ath-card__icon" aria-hidden="true">
          <AthIcon name="chart" size={16} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="ath-card__title">Предпросмотр до сборки</div>
          <div className="ath-card__sub">Неделя 1 по зонам Прилепина (%1RM) и ориентир суммы</div>
        </div>
      </div>

      <AthKpiGrid>
        <AthKpiTile label="Сумма SBD" value={`${total} кг`} />
        <AthKpiTile label="DOTS" value={dots > 0 ? dots.toFixed(1) : '—'} accent="var(--accent, #00e68a)" />
        <AthKpiTile label="Тоннаж нед.1" value={`${(stats.weeklyTonnageKg / 1000).toFixed(1)} т`} />
        <AthKpiTile label="Сетов нед.1" value={stats.totalSets} />
      </AthKpiGrid>

      <div style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
          <span>&lt;70% ({pct(stats.lt70)}%)</span>
          <span>70–80% ({pct(stats.z70_80)}%)</span>
          <span>80–90% ({pct(stats.z80_90)}%)</span>
          <span>90%+ ({pct(stats.gt90)}%)</span>
        </div>
        <div
          style={{
            display: 'flex',
            height: 8,
            borderRadius: 999,
            overflow: 'hidden',
            background: 'var(--surface-3, rgba(255,255,255,0.08))',
          }}
        >
          {stats.lt70 > 0 && (
            <div style={{ flexGrow: stats.lt70, flexBasis: 0, background: 'var(--accent-cyan, #38bdf8)' }} />
          )}
          {stats.z70_80 > 0 && (
            <div style={{ flexGrow: stats.z70_80, flexBasis: 0, background: 'var(--accent, #00e68a)' }} />
          )}
          {stats.z80_90 > 0 && (
            <div style={{ flexGrow: stats.z80_90, flexBasis: 0, background: 'var(--warning, #ffa502)' }} />
          )}
          {stats.gt90 > 0 && (
            <div style={{ flexGrow: stats.gt90, flexBasis: 0, background: 'var(--danger, #ff4757)' }} />
          )}
        </div>
      </div>
    </div>
  );
};
