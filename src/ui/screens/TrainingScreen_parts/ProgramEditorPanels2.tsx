/**
 * ProgramEditorPanels2.tsx — A1: extracted sub-components from ProgramEditorView.
 *
 * RirWaveChart, QualityScorePanel, PlanStatsPanel, MetaEditor, LibraryModal.
 * Each was an inline IIFE in ProgramEditorView; extracted for testability and readability.
 */
import React, { useState } from 'react';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { calcBBPlanMetrics } from '../../../engines/bb/bb-metrics.engine';
import {
  computePlanQualityFor,
  type PlanQualityResult,
  computeWeeklyProgressionMetrics,
  DUP_MODE_LABELS,
  recommendDupForProgram,
} from '../../../engines/manual-constructor';
import type { DUPMode } from '../../../engines/bb/bb-dup.engine';
import { EditorPopupSelect } from './EditorPopup';
import { userWeekToBBPlan } from '../../../engines/user-program/program-store';
import { getAllPrograms } from '../../../engines/complete-program-library.engine';
import { cloneFromLibrary } from '../../../engines/user-program/program-store';
import { LMS_CYCLES } from '../../../data/lms-cycles/lms-cycle-index';
import { cloneFromCycle } from '../../../engines/user-program/program-store';
import { WOMENS_PROGRAMS, CUSTOM_PROGRAMS } from './programs-data';
import { ACCENT, CARD, DIM, DIM_STRONG, IN, BTN, BTN_GHOST } from './training-ui';
import { explicitOnCourseFor, type TrainingProfile } from './training-profile';
import { ruCount, RU_SETS, RU_WEEKS } from '../../../engines/ru-plural';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';

/** Локализация ключей мышц в свободном тексте (issues качества): длинные ключи
 *  заменяются раньше коротких и только по границам идентификатора, чтобы `chest`
 *  не портил `chest_upper`, а `delt_rear` — `delt_*`. Неизвестные ключи остаются как есть. */
const MUSCLE_ISSUE_REPLACERS: Array<[RegExp, string]> = Object.entries(MUSCLE_LABEL_RU)
  .sort((a, b) => b[0].length - a[0].length)
  .map(([key, label]) => [
    new RegExp(`(?<![A-Za-z0-9_])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`, 'g'),
    label,
  ]);

function localizeMuscleKeysRu(text: string): string {
  let out = text;
  for (const [re, label] of MUSCLE_ISSUE_REPLACERS) {
    out = out.replace(re, () => label);
  }
  return out;
}

/* ─── RirWaveChart ─── */

interface RirWaveChartProps {
  program: UserProgram;
}

export const RirWaveChart: React.FC<RirWaveChartProps> = ({ program }) => {
  const weeks = program.bb?.weeks ?? program.arm?.weeks ?? program.hybrid?.bbWeeks;
  if (program.meta.weeks < 4 || !weeks?.length) return null;
  const chartW = 280,
    chartH = 56;
  const N = Math.min(program.meta.weeks, 12);
  const goalMap: Record<string, 'mass' | 'strength' | 'cut' | 'endurance'> = {
    hypertrophy: 'mass',
    strength: 'strength',
    cut: 'cut',
    recomposition: 'mass',
    endurance: 'endurance',
    power: 'strength',
    peaking: 'strength',
    general: 'mass',
  };
  const lvlMap: Record<string, 'beginner' | 'intermediate' | 'advanced'> = {
    beginner: 'beginner',
    intermediate: 'intermediate',
    novice: 'beginner',
    advanced: 'advanced',
    enhanced: 'advanced',
    elite: 'advanced',
  };
  const goalKey = goalMap[program.meta.goal as string] ?? 'mass';
  const lvlKey = lvlMap[program.meta.level as string] ?? 'intermediate';
  const expectedWave: number[] = [];
  for (let w = 0; w < N; w++) {
    let rir = 2;
    if (lvlKey === 'beginner') rir = Math.max(2, 4 - Math.floor(w / 4));
    else if (goalKey === 'strength') rir = w < N - 2 ? 3 : w >= N - 1 ? 1 : 2;
    else if (goalKey === 'mass') rir = w % 8 === 6 || w % 8 === 7 ? 4 : 2;
    else if (goalKey === 'cut') rir = 3;
    else rir = 2;
    if (weeks?.[w]?.deload) rir = 4;
    expectedWave.push(rir);
  }
  // Реальная волна: только конечные числовые RIR. Очищенный/отсутствующий RIR — null
  // (не подменяем на «2» и не выдаём expectedWave за факт).
  const realWave: Array<number | null> = [];
  for (let w = 0; w < N; w++) {
    const week = weeks?.[w];
    if (!week) {
      realWave.push(null);
      continue;
    }
    const allRirs: number[] = [];
    for (const s of week.sessions ?? []) {
      for (const b of s.blocks ?? []) {
        for (const st of b.sets ?? []) {
          if (typeof st.rir === 'number' && Number.isFinite(st.rir)) allRirs.push(st.rir);
        }
      }
    }
    realWave.push(allRirs.length ? allRirs.reduce((a, b) => a + b, 0) / allRirs.length : null);
  }
  const maxRir = 5;
  const xForWeek = (i: number): number => (i / Math.max(1, N - 1)) * (chartW - 8) + 4;
  const yForRir = (r: number): number => chartH - 6 - (r / maxRir) * (chartH - 12);
  const expPoints = expectedWave.map((r, i) => [xForWeek(i), yForRir(r)] as const);
  const expPathD = expPoints.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(' ');
  const realPoints = realWave.map((r, i) => (r === null ? null : { x: xForWeek(i), y: yForRir(r), i, r }));
  const realSegments: Array<Array<{ x: number; y: number }>> = [];
  let seg: Array<{ x: number; y: number }> = [];
  for (const p of realPoints) {
    if (!p) {
      if (seg.length) {
        realSegments.push(seg);
        seg = [];
      }
      continue;
    }
    seg.push({ x: p.x, y: p.y });
  }
  if (seg.length) realSegments.push(seg);
  const pathD = realSegments.map((pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')).join(' ');
  const areaPaths = realSegments
    .filter((pts) => pts.length >= 2)
    .map(
      (pts) =>
        `${pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')} L${pts[pts.length - 1].x},${chartH - 6} L${pts[0].x},${chartH - 6} Z`,
    );
  const realValues = realWave.filter((r): r is number => r !== null);
  const isMass = program.meta.goal === 'hypertrophy' || program.meta.goal === 'recomposition';
  const stroke = 'var(--accent, #00e68a)';
  const fmtRir = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  const chartAriaLabel =
    realValues.length === 0
      ? 'Волна RIR по неделям: нет данных RIR'
      : realValues.length === N
        ? `Волна RIR по неделям: ${ruCount(N, RU_WEEKS)}, диапазон ${fmtRir(Math.min(...realValues))}–${fmtRir(Math.max(...realValues))}`
        : `Волна RIR по неделям: ${ruCount(realValues.length, RU_WEEKS)} с RIR из ${N}, диапазон ${fmtRir(Math.min(...realValues))}–${fmtRir(Math.max(...realValues))}`;
  return (
    <div className="train-rirwave ath-scope" style={{ ...CARD, padding: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT, marginBottom: 4 }}>
        📉 RIR-волна по неделям
        <span style={{ fontSize: 11, color: DIM, marginLeft: 6, fontWeight: 500 }}>
          {program.meta.goal ?? '—'} · {program.meta.level ?? '—'} · {N} из {program.meta.weeks} нед
        </span>
      </div>
      <svg
        role="img"
        aria-label={chartAriaLabel}
        data-rir-wave-chart=""
        width={chartW}
        height={chartH}
        style={{ display: 'block' }}
        viewBox={`0 0 ${chartW} ${chartH}`}
      >
        {[1, 2, 3, 4].map((r) => (
          <line
            key={r}
            x1={4}
            x2={chartW - 4}
            y1={chartH - 6 - (r / maxRir) * (chartH - 12)}
            y2={chartH - 6 - (r / maxRir) * (chartH - 12)}
            stroke="var(--border-subtle, rgba(255,255,255,0.08))"
            strokeDasharray="2 2"
          />
        ))}
        {areaPaths.map((d, i) => (
          <path key={'rir-area-' + i} d={d} fill={stroke} opacity="0.10" />
        ))}
        <path
          d={expPathD}
          fill="none"
          stroke="var(--border-strong, rgba(255,255,255,0.16))"
          strokeWidth="1"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
        {pathD && (
          <path d={pathD} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {realPoints.map((p) =>
          p ? <circle key={p.i} data-rir-point={p.i} cx={p.x} cy={p.y} r={2.5} fill={stroke} /> : null,
        )}
        <text x={4} y={10} fontSize="8" fill="var(--text, #f8fafc)">
          RIR0
        </text>
        <text x={chartW - 24} y={10} fontSize="8" fill="var(--text, #f8fafc)">
          RIR5
        </text>
        {realWave.map((r, i) =>
          r === 4 && i > 0 && i - 1 > 0 ? (
            <line
              key={'d' + i}
              x1={xForWeek(i)}
              x2={xForWeek(i)}
              y1={6}
              y2={chartH - 6}
              stroke={isMass ? 'var(--warning, #ffa502)' : 'var(--success, #22c55e)'}
              strokeDasharray="2 2"
              opacity="0.6"
            />
          ) : null,
        )}
      </svg>
      <div style={{ fontSize: 11, color: DIM, marginTop: 6, lineHeight: 1.4 }}>
        {isMass
          ? '🔄 Mass: волна 8 нед → 7-я делод (RIR4); к концу блока снижение RIR до 1 для пика.'
          : goalKey === 'strength'
            ? '📈 Strength: линейная прогрессия, финальные 1-2 недели — пик (RIR1).'
            : '🟢 Cut: удержание RIR3 для контроля утомления на фоне дефицита калорий.'}
      </div>
    </div>
  );
};

/* ─── QualityScorePanel ─── */

interface QualityScorePanelProps {
  program: UserProgram;
  level: string;
  tprofile: TrainingProfile;
  labMrvMult: number;
  /** Готовый результат расчёта (один на рендер): панель не пересчитывает quality сама. */
  quality?: PlanQualityResult | null;
}

export const QualityScorePanel: React.FC<QualityScorePanelProps> = ({
  program,
  level,
  tprofile,
  labMrvMult,
  quality,
}) => {
  const dir = program.meta.direction;
  if (!(
    (dir === 'bb' && program.bb) ||
    (dir === 'pl' && program.pl?.customWeeks) ||
    (dir === 'hybrid' && program.hybrid?.bbWeeks)
  ))
    return null;
  const q =
    quality !== undefined
      ? quality
      : computePlanQualityFor(program, level, {
          // Проход 17: список препаратов решает тир; профильный `true` — не «курс», а
          // наследие авто-пересчёта (IGF1 не должен становиться курсом), `false` — фаза off.
          onCourse: explicitOnCourseFor(tprofile),
          peds: (tprofile as any).bbPeds,
          pedDoses: (tprofile as any).pedDoses,
          courseIntensity: tprofile.courseIntensity ?? 'moderate',
          labMult: labMrvMult,
          trainingYears: (tprofile as any).trainingYears,
        } as any);
  if (!q) return null;
  const bar = q.score >= 75 ? 'var(--success, #22c55e)' : q.score >= 50 ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)';
  const pro = (q as any).proMeta as
    | {
        weeklyBudget: number;
        sessionLimits: { weeklyWorkingSets: number; maxWorkingSets: number; maxExercises: number };
        weeklyIssues: string[];
      }
    | undefined;
  return (
    <div className="ath-scope" style={{ ...CARD, padding: 10, borderLeft: '2px solid ' + bar }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: ACCENT }}>🏆 Качество (live PRO)</span>
        <span style={{ fontSize: 14, fontWeight: 800, color: bar, marginLeft: 'auto' }}>
          {q.score}/100 {q.grade}
        </span>
      </div>
      <div
        style={{
          background: 'var(--surface-2, #181d26)',
          borderRadius: 6,
          height: 6,
          overflow: 'hidden',
          marginBottom: 6,
        }}
      >
        <div style={{ width: q.score + '%', height: '100%', background: bar, transition: 'width 0.3s' }} />
      </div>
      {q.perMuscle.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
          {q.perMuscle.slice(0, 10).map((pm) => {
            const col =
              pm.status === 'over'
                ? 'var(--danger, #ff4757)'
                : pm.status === 'high'
                  ? 'var(--warning, #ffa502)'
                  : pm.status === 'low'
                    ? 'var(--accent-cyan, #38bdf8)'
                    : 'var(--success, #22c55e)';
            const eff = (pm as any).effectivePeak != null ? ` eff ${(pm as any).effectivePeak}` : '';
            const labelRu = MUSCLE_LABEL_RU[pm.muscle] ?? pm.muscle;
            return (
              <span
                key={pm.muscle}
                data-muscle={pm.muscle}
                title={`${labelRu} MEV${pm.mev} MAV${pm.mav} MRV${pm.mrv}${eff}`}
                style={{
                  fontSize: 10,
                  padding: '2px 6px',
                  borderRadius: 6,
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: col,
                }}
              >
                {labelRu} {pm.peakSets}
                {eff} /{pm.mrv}
              </span>
            );
          })}
        </div>
      )}
      {pro && (
        <div style={{ fontSize: 10, color: DIM, marginBottom: 6, lineHeight: 1.4 }}>
          Бюджет {ruCount(pro.weeklyBudget, RU_SETS)}/нед · лимит сессии{' '}
          {ruCount(pro.sessionLimits.maxWorkingSets, RU_SETS)} / {pro.sessionLimits.maxExercises} упр
          {pro.weeklyIssues?.length ? (
            <span style={{ color: 'var(--warning, #ffa502)' }}> · {pro.weeklyIssues.slice(0, 2).join(' · ')}</span>
          ) : null}
        </div>
      )}
      {q.issues.length > 0 && (
        <div
          style={{
            fontSize: 10,
            color: 'var(--text, #f8fafc)',
            lineHeight: 1.5,
            paddingTop: 4,
            borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          {q.issues.slice(0, 5).map((iss, i) => (
            <div key={i} style={{ marginBottom: 2 }}>
              {localizeMuscleKeysRu(iss)}
            </div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 11, color: DIM, marginTop: 4, fontStyle: 'italic' }}>
        Effective (direct + indirect 0.45/0.35/0.4) · per-head дельты · сессионные капы 24/40/60
      </div>
    </div>
  );
};

/* ─── PlanStatsPanel ─── */

interface PlanStatsPanelProps {
  program: UserProgram;
  execWeek: number;
  onCourse: boolean;
}

export const PlanStatsPanel: React.FC<PlanStatsPanelProps> = ({ program, execWeek, onCourse }) => {
  if (!program.bb) return null;
  try {
    const wi = Math.max(0, Math.min(execWeek - 1, (program.bb.weeks?.length ?? 1) - 1));
    const wk = program.bb.weeks?.[wi];
    if (!wk?.sessions?.[0]) return null;
    const m = calcBBPlanMetrics(userWeekToBBPlan(wk, program.meta.level), 1.0);
    const courseMark = onCourse ? ' 🅿 курс' : '';
    return (
      <div className="ath-scope" style={{ ...CARD, padding: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT, marginBottom: 6 }}>
          📊 Статистика плана · нед {wk.week}
          {courseMark}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(80px, 1fr))', gap: 6 }}>
          <div
            style={{ padding: '4px 6px', background: 'var(--surface-2, #181d26)', borderRadius: 'var(--ath-radius-sm, 10px)', textAlign: 'center' }}
          >
            <div style={{ fontSize: 11, color: DIM, textTransform: 'uppercase', letterSpacing: 0.3 }}>Недель</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: DIM_STRONG }}>{program.bb.weeks.length}</div>
          </div>
          <div
            style={{ padding: '4px 6px', background: 'var(--surface-2, #181d26)', borderRadius: 'var(--ath-radius-sm, 10px)', textAlign: 'center' }}
          >
            <div style={{ fontSize: 11, color: DIM, textTransform: 'uppercase', letterSpacing: 0.3 }}>Сессий/нед</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: DIM_STRONG }}>{wk.sessions.length}</div>
          </div>
          <div
            style={{ padding: '4px 6px', background: 'var(--surface-2, #181d26)', borderRadius: 'var(--ath-radius-sm, 10px)', textAlign: 'center' }}
          >
            <div style={{ fontSize: 11, color: DIM, textTransform: 'uppercase', letterSpacing: 0.3 }}>Упражнений</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: DIM_STRONG }}>
              {wk.sessions.reduce((s, ss) => s + (ss.blocks?.length ?? 0), 0)}
            </div>
          </div>
          <div
            style={{ padding: '4px 6px', background: 'var(--surface-2, #181d26)', borderRadius: 'var(--ath-radius-sm, 10px)', textAlign: 'center' }}
          >
            <div style={{ fontSize: 11, color: DIM, textTransform: 'uppercase', letterSpacing: 0.3 }}>Сетов/нед</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: DIM_STRONG }}>
              {wk.sessions.reduce((s, ss) => s + (ss.blocks ?? []).reduce((s2, b) => s2 + (b.sets?.length ?? 0), 0), 0)}
            </div>
          </div>
        </div>
        <div style={{ marginTop: 6, fontSize: 11, color: DIM, lineHeight: 1.4 }}>
          Тяж {m.тяжPct?.toFixed?.(0) ?? 0}% / Памп {m.пампPct?.toFixed?.(0) ?? 0}% · Средний RIR{' '}
          {m.avgRir?.toFixed?.(1) ?? '—'}
        </div>
      </div>
    );
  } catch {
    return null;
  }
};

/* ─── DupOverlayCard (PRO: DUP-оверлей для ручной ББ/hybrid-программы) ─── */

const DUP_SELECT_MODES: Array<Exclude<DUPMode, 'none'>> = ['heavy_light', 'strength_hypertrophy', 'full_dup'];

interface DupOverlayCardProps {
  program: UserProgram;
  onApply: (mode: DUPMode) => void;
}

export const DupOverlayCard: React.FC<DupOverlayCardProps> = ({ program, onApply }) => {
  const [picked, setPicked] = React.useState<DUPMode | null>(null);
  // Карточка — для ручной ББ-программы и hybrid (DUP меняет только ББ-часть:
  // `bb` или `hybrid.bbWeeks`; ПЛ-цикл/plRef не трогается).
  const isHybrid = program.meta.direction === 'hybrid' && !!program.hybrid;
  if (!((program.meta.direction === 'bb' && program.bb) || isHybrid)) return null;
  const isBeginner = program.meta.level === 'beginner';
  const recommended = recommendDupForProgram(program);
  const effectiveMode: DUPMode = picked ?? (recommended.mode !== 'none' ? recommended.mode : 'heavy_light');
  const options = DUP_SELECT_MODES.map((mode) => ({ id: mode, label: DUP_MODE_LABELS[mode] }));
  return (
    <div
      className="ath-scope"
      data-dup-card=""
      data-testid="dup-overlay-card"
      style={{ ...CARD, padding: 10, borderLeft: '3px solid var(--accent-purple, #a78bfa)' }}
    >
      <div style={{ fontSize: 12, fontWeight: 800, color: ACCENT, marginBottom: 4 }}>
        🧬 DUP (волновая периодизация)
      </div>
      <div style={{ fontSize: 11, color: DIM, lineHeight: 1.45, marginBottom: 8 }}>
        Чередование тяжёлых/памп/лёгких дней внутри недели (Schoenfeld 2017) — характер, повторы, RIR и вес.{' '}
        Рекомендуем: <b style={{ color: 'var(--text, #f8fafc)' }}>{DUP_MODE_LABELS[recommended.mode]}</b>
      </div>
      {isHybrid && (
        <div data-dup-hybrid-hint="" style={{ fontSize: 11, color: DIM, lineHeight: 1.45, marginBottom: 8 }}>
          DUP применяется к ББ-части (ПЛ-цикл не меняется).
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <EditorPopupSelect
          value={effectiveMode}
          options={options}
          onChange={(v) => setPicked(v as DUPMode)}
          ariaLabel="Режим DUP"
          title="Режим DUP"
          disabled={isBeginner}
          buttonStyle={{ minWidth: 150 }}
        />
        <button
          type="button"
          style={{
            ...BTN,
            minHeight: 44,
            opacity: isBeginner ? 0.5 : 1,
            cursor: isBeginner ? 'not-allowed' : 'pointer',
          }}
          disabled={isBeginner}
          onClick={() => onApply(effectiveMode)}
        >
          Применить DUP
        </button>
      </div>
      {isBeginner && (
        <div style={{ fontSize: 11, color: 'var(--warning, #ffa502)', marginTop: 6, lineHeight: 1.4 }}>
          DUP не применяется новичкам — сначала база.
        </div>
      )}
    </div>
  );
};

/* ─── WeeklyProgressionCard (PRO: недельная динамика тоннажа/RIR/e1RM) ─── */

const WEEKLY_PHASE_LABELS: Record<string, string> = {
  accumulation: 'Накопление',
  intensification: 'Интенсификация',
  deload: 'Разгрузка',
  peaking: 'Пик',
};

const fmtTonnage = (v: number): string => v.toFixed(1).replace(/\.0$/, '');
const fmtFixed1 = (v: number): string => v.toFixed(1);

export const WeeklyProgressionCard: React.FC<{ program: UserProgram }> = ({ program }) => {
  // Начальный расчёт — синхронно (первый рендер сразу с таблицей), последующие
  // правки — с дебаунсом 250 мс: на 52-недельной программе ввод не должен
  // пересчитывать все недели/сеты на каждое нажатие клавиши.
  const [metrics, setMetrics] = React.useState(() => computeWeeklyProgressionMetrics(program));
  const lastProgramRef = React.useRef(program);
  React.useEffect(() => {
    if (lastProgramRef.current === program) return;
    lastProgramRef.current = program;
    const timer = window.setTimeout(() => {
      setMetrics(computeWeeklyProgressionMetrics(program));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [program]);
  if (metrics.rows.length === 0) return null;
  return (
    <div className="ath-scope" data-weekly-metrics="" data-testid="weekly-progression-card" style={{ ...CARD, padding: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: ACCENT, marginBottom: 6 }}>📈 Динамика по неделям</div>
      {metrics.partial && (
        <div data-weekly-partial="" style={{ fontSize: 10, color: 'var(--warning, #ffa502)', marginBottom: 6, lineHeight: 1.4 }}>
          ББ-часть (ПЛ-сила в цикле не входит)
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {metrics.rows.map((r) => (
          <div
            key={r.week}
            data-weekly-row={r.week}
            style={{
              padding: '5px 8px',
              borderRadius: 8,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: r.deload ? '1px solid var(--warning, #ffa502)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>Неделя {r.week}</span>
              <span style={{ fontSize: 10, color: DIM }}>· {WEEKLY_PHASE_LABELS[r.phase] ?? r.phase}</span>
              {r.deload && (
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    color: 'var(--warning, #ffa502)',
                    background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: 999,
                    padding: '1px 6px',
                  }}
                >
                  делод
                </span>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', fontSize: 10, color: DIM }}>
              <span>упр.: {r.exercises}</span>
              <span>сетов: {r.sets}</span>
              <span>тоннаж: {r.tonnage != null ? `${fmtTonnage(r.tonnage)} кг` : '—'}</span>
              <span>средний RIR: {r.avgRir != null ? fmtFixed1(r.avgRir) : '—'}</span>
              <span title="Epley+RIR: вес × (1 + (повторы + RIR) / 30)">
                лучший e1RM: {r.e1rmMax != null ? `${fmtFixed1(r.e1rmMax)} кг` : '—'}
              </span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 6, fontSize: 11, color: DIM, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {metrics.partial ? (
          <>
            <span style={{ color: 'var(--warning, #ffa502)' }}>Итого по ББ-части:</span>
            <span>
              тоннаж:{' '}
              <b style={{ color: 'var(--text, #f8fafc)' }}>
                {metrics.totalTonnage > 0 ? `${fmtTonnage(metrics.totalTonnage)} кг` : '—'}
              </b>
            </span>
            <span>
              лучший e1RM (Epley+RIR):{' '}
              <b style={{ color: 'var(--text, #f8fafc)' }}>{metrics.bestE1rm != null ? `${fmtFixed1(metrics.bestE1rm)} кг` : '—'}</b>
            </span>
          </>
        ) : (
          <>
            <span>
              Суммарный тоннаж:{' '}
              <b style={{ color: 'var(--text, #f8fafc)' }}>
                {metrics.totalTonnage > 0 ? `${fmtTonnage(metrics.totalTonnage)} кг` : '—'}
              </b>
            </span>
            <span>
              Лучший e1RM (Epley+RIR):{' '}
              <b style={{ color: 'var(--text, #f8fafc)' }}>{metrics.bestE1rm != null ? `${fmtFixed1(metrics.bestE1rm)} кг` : '—'}</b>
            </span>
          </>
        )}
      </div>
    </div>
  );
};
