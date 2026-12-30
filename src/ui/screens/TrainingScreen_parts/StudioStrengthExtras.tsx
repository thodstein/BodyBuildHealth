/** StudioStrengthExtras.tsx — карточки студии силы: «Профиль силы» и
 * «История и рекорды». Только представление: движки приходят готовыми
 * пропами (структурные типы ниже), расчётов и импортов движков здесь нет.
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit,
 * классы `.tstudio-strength-*`, токены темы, 44px-цели, без нативных select.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ruCount, RU_DAYS } from '../../../engines/ru-plural';
import type { WorkoutLog } from '../../../core/types';
import {
  ActionRow,
  BarChart,
  EmptyState,
  LedgerTable,
  MetricFigure,
  MetricRow,
  StageTitle,
  StatusTag,
  StudioWorkbench,
  Worksheet,
  type LedgerColumn,
  type MetricItem,
} from './StudioKit';
import StandardForecastCard, { matchForecastLiftKey } from './StandardForecastCard';
import './TrainingStudio.css';
import './StudioStrengthExtras.css';

/* ── Структурные типы (совместимы с движками strength-profile / strength-history) ── */

export interface StrengthProfilePart {
  exercise: string;
  oneRM: number;
  percentile: number;
  level: string;
}

export interface StrengthProfileWeakPoint {
  exercise: string;
  reason: string;
  deficitPct: number | null;
  fixes: string[];
}

export type StrengthRatioStatus = 'ok' | 'low' | 'high';

export interface StrengthProfileRatio {
  id: string;
  label: string;
  valuePct: number;
  targetRange: [number, number];
  status: StrengthRatioStatus;
  note: string;
}

export type StrengthPattern = 'squat' | 'hinge' | 'push' | 'pull' | 'accessory';

export interface StrengthPatternLift {
  exercise: string;
  label: string;
}

export interface StrengthPatternScore {
  pattern: StrengthPattern;
  label: string;
  /** Средний перцентиль по паттерну (0–100); null — нет движений с нормативом. */
  score: number | null;
  lifts: StrengthPatternLift[];
  scoredLifts?: string[];
  unscoredLifts?: string[];
  relativeStrength?: number | null;
}

export interface StrengthExtraLift {
  exercise: string;
  label?: string;
  oneRM: number;
  pattern?: StrengthPattern;
  patternLabel?: string;
  hasStandard: boolean;
  percentile?: number | null;
  level?: string | null;
  relativeStrength?: number;
}

export interface StrengthProfileLike {
  hasData: boolean;
  score: number | null;
  classLabel: string;
  symmetry: number | null;
  parts: StrengthProfilePart[];
  extraLifts?: StrengthExtraLift[];
  patternScores?: StrengthPatternScore[];
  weakPoints: StrengthProfileWeakPoint[];
  ratios: StrengthProfileRatio[];
  total: number;
  dots: number;
  wilks: number;
  ipfgl: number;
  methodology: string;
  sources: string[];
  disclaimer: string;
}

export interface StrengthHistoryPoint {
  date: string;
  e1rm: number;
  bestSetWeight: number;
  bestSetReps: number;
  tonnage: number;
}

export interface StrengthHistoryRepRangeBest {
  rangeId: string;
  label: string;
  weightKg: number;
  reps: number;
  e1rm: number;
  date: string;
}

export interface StrengthHistoryExercise {
  exerciseId: string;
  exerciseName: string;
  points: StrengthHistoryPoint[];
  bestE1rm: number | null;
  bestDate: string | null;
  latestE1rm: number | null;
  prDeltaKg: number | null;
  lastDoneDate: string | null;
  daysSince: number | null;
  totalTonnage: number;
  totalSets: number;
  /** Лучший подход в каждом диапазоне повторов (движок strength-history). */
  repRangeBests?: StrengthHistoryRepRangeBest[];
}

export interface StrengthHistoryPr {
  exerciseName: string;
  date: string;
  e1rm: number;
  previousBest: number | null;
}

export interface StrengthHistoryMilestone {
  id: string;
  label: string;
  achieved: boolean;
  value: number | null;
  target: number;
}

export interface StrengthHistoryLike {
  exercises: StrengthHistoryExercise[];
  prs: StrengthHistoryPr[];
  milestones: StrengthHistoryMilestone[];
  lifetimeTonnage: number;
  totalSets: number;
}

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

const DASH = '—';

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function parseIsoDate(iso: string | null | undefined): [string, string, string] | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return [m[1], m[2], m[3]];
}

function fmtDateShort(iso: string | null | undefined): string {
  const p = parseIsoDate(iso);
  return p ? `${p[2]}.${p[1]}` : iso || DASH;
}

function fmtDateFull(iso: string | null | undefined): string {
  const p = parseIsoDate(iso);
  return p ? `${p[2]}.${p[1]}.${p[0]}` : iso || DASH;
}

function daysSinceText(daysSince: number | null | undefined): string {
  if (daysSince == null || !Number.isFinite(daysSince)) return DASH;
  const days = Math.max(0, Math.round(daysSince));
  if (days === 0) return 'сегодня';
  return `${ruCount(days, RU_DAYS)} назад`;
}

const RATIO_STATUS: Record<StrengthRatioStatus, { tone: 'ok' | 'warn' | 'danger'; label: string }> = {
  ok: { tone: 'ok', label: 'норма' },
  low: { tone: 'warn', label: 'ниже нормы' },
  high: { tone: 'danger', label: 'выше нормы' },
};

function ratioStatusOf(status: StrengthRatioStatus): { tone: 'ok' | 'warn' | 'danger'; label: string } {
  return RATIO_STATUS[status] || { tone: 'warn', label: String(status || DASH) };
}

function scoreTone(score: number | null): 'neutral' | 'ok' | 'warn' | 'signal' {
  if (score == null || !Number.isFinite(score)) return 'neutral';
  if (score >= 75) return 'ok';
  if (score >= 50) return 'signal';
  return 'warn';
}

/* ── Профиль силы ──────────────────────────────────────────────────────── */

const PROFILE_PART_COLUMNS: LedgerColumn<StrengthProfilePart>[] = [
  { key: 'exercise', label: 'Упражнение', render: (p) => p.exercise },
  { key: 'oneRM', label: '1ПМ, кг', align: 'right', render: (p) => fmtNum(p.oneRM, 1) },
  { key: 'percentile', label: 'Перцентиль', align: 'right', render: (p) => fmtNum(p.percentile, 0) },
  { key: 'level', label: 'Уровень', render: (p) => p.level || DASH },
];

const PROFILE_RATIO_COLUMNS: LedgerColumn<StrengthProfileRatio>[] = [
  { key: 'label', label: 'Соотношение', render: (r) => r.label },
  { key: 'value', label: 'Значение', align: 'right', render: (r) => `${fmtNum(r.valuePct, 1)}%` },
  {
    key: 'target',
    label: 'Цель',
    align: 'right',
    render: (r) => `${fmtNum(r.targetRange[0], 1)}–${fmtNum(r.targetRange[1], 1)}%`,
  },
  {
    key: 'status',
    label: 'Статус',
    render: (r) => {
      const st = ratioStatusOf(r.status);
      return <StatusTag tone={st.tone}>{st.label}</StatusTag>;
    },
  },
  { key: 'note', label: 'Комментарий', render: (r) => r.note || DASH },
];

const NO_STANDARD_TEXT = 'нет норматива — не входит в счёт';

function patternScoreText(score: number | null | undefined): string {
  return score != null && Number.isFinite(score) ? `${fmtNum(score, 0)} / 100` : NO_STANDARD_TEXT;
}

function extraLiftLevelText(lift: StrengthExtraLift): string {
  if (!lift.hasStandard) return NO_STANDARD_TEXT;
  const level = lift.level || DASH;
  return lift.percentile != null && Number.isFinite(lift.percentile)
    ? `${level} · перцентиль ${fmtNum(lift.percentile, 0)}`
    : level;
}

const PATTERN_COLUMNS: LedgerColumn<StrengthPatternScore>[] = [
  { key: 'pattern', label: 'Паттерн', render: (p) => p.label },
  {
    key: 'score',
    label: 'Балл 0–100',
    align: 'right',
    render: (p) => patternScoreText(p.score),
  },
  {
    key: 'lifts',
    label: 'Доступные движения',
    render: (p) => (p.lifts.length > 0 ? p.lifts.map((l) => l.label || l.exercise).join(', ') : DASH),
  },
  {
    key: 'relative',
    label: '×BW',
    align: 'right',
    render: (p) =>
      p.relativeStrength != null && Number.isFinite(p.relativeStrength) ? `${fmtNum(p.relativeStrength, 2)}×BW` : DASH,
  },
];

const EXTRA_LIFT_COLUMNS: LedgerColumn<StrengthExtraLift>[] = [
  { key: 'lift', label: 'Упражнение', render: (e) => e.label || e.exercise },
  { key: 'oneRM', label: '1ПМ, кг', align: 'right', render: (e) => fmtNum(e.oneRM, 1) },
  { key: 'pattern', label: 'Паттерн', render: (e) => e.patternLabel || e.pattern || DASH },
  {
    key: 'relative',
    label: '×BW',
    align: 'right',
    render: (e) =>
      e.relativeStrength != null && Number.isFinite(e.relativeStrength) ? `${fmtNum(e.relativeStrength, 2)}×BW` : DASH,
  },
  { key: 'level', label: 'Уровень', render: (e) => extraLiftLevelText(e) },
];

export function buildStrengthScorecardText(profile: StrengthProfileLike): string {
  const lines: string[] = [];
  lines.push('Профиль силы');
  lines.push(
    `Оценка: ${profile.hasData && profile.score != null ? fmtNum(profile.score, 0) : DASH} / 100 · Класс: ${
      profile.classLabel || DASH
    }`,
  );
  lines.push(`Симметрия: ${profile.hasData && profile.symmetry != null ? `${fmtNum(profile.symmetry, 1)}%` : DASH}`);
  lines.push(
    `Тотал: ${profile.hasData ? fmtNum(profile.total, 0) : DASH} кг · DOTS: ${
      profile.hasData ? fmtNum(profile.dots, 1) : DASH
    } · Wilks: ${profile.hasData ? fmtNum(profile.wilks, 1) : DASH} · IPF GL: ${
      profile.hasData ? fmtNum(profile.ipfgl, 1) : DASH
    }`,
  );
  lines.push('');
  lines.push('Силовые показатели:');
  if (profile.parts.length === 0) {
    lines.push(`  ${DASH}`);
  } else {
    for (const p of profile.parts) {
      lines.push(
        `  • ${p.exercise}: 1ПМ ${fmtNum(p.oneRM, 1)} кг, перцентиль ${fmtNum(p.percentile, 0)}, уровень: ${
          p.level || DASH
        }`,
      );
    }
  }
  lines.push('');
  lines.push('Паттерны:');
  const patterns = profile.hasData ? (profile.patternScores ?? []) : [];
  if (patterns.length === 0) {
    lines.push(`  ${DASH}`);
  } else {
    for (const p of patterns) {
      const lifts = p.lifts.length > 0 ? p.lifts.map((l) => l.label || l.exercise).join(', ') : DASH;
      const rel =
        p.relativeStrength != null && Number.isFinite(p.relativeStrength)
          ? `, ${fmtNum(p.relativeStrength, 2)}×BW`
          : '';
      lines.push(`  • ${p.label}: ${patternScoreText(p.score)} (${lifts}${rel})`);
    }
  }
  lines.push('');
  lines.push('Дополнительные лифты:');
  const extras = profile.hasData ? (profile.extraLifts ?? []) : [];
  if (extras.length === 0) {
    lines.push(`  ${DASH}`);
  } else {
    for (const e of extras) {
      lines.push(`  • ${e.label || e.exercise}: 1ПМ ${fmtNum(e.oneRM, 1)} кг, ${extraLiftLevelText(e)}`);
    }
  }
  lines.push('');
  lines.push('Слабые точки:');
  if (!profile.hasData) {
    lines.push('  Нет данных для профиля');
  } else if (profile.weakPoints.length === 0) {
    lines.push('  Слабых точек по порогам нет');
  } else {
    for (const w of profile.weakPoints) {
      lines.push(`  • ${w.exercise}: ${w.reason || DASH} (дефицит ${fmtNum(w.deficitPct, 1)}%)`);
      lines.push(`    Исправления: ${w.fixes.length > 0 ? w.fixes.join('; ') : DASH}`);
    }
  }
  lines.push('');
  lines.push('Соотношения:');
  if (profile.ratios.length === 0) {
    lines.push('  Соотношений пока нет');
  } else {
    for (const r of profile.ratios) {
      const st = ratioStatusOf(r.status);
      lines.push(
        `  • ${r.label}: ${fmtNum(r.valuePct, 1)}% (цель ${fmtNum(r.targetRange[0], 1)}–${fmtNum(
          r.targetRange[1],
          1,
        )}%) — ${st.label}${r.note ? `. ${r.note}` : ''}`,
      );
    }
  }
  lines.push('');
  lines.push(`Методика: ${profile.methodology || DASH}`);
  lines.push('Источники:');
  if (profile.sources.length === 0) {
    lines.push(`  ${DASH}`);
  } else {
    for (const s of profile.sources) lines.push(`  • ${s}`);
  }
  lines.push(`Дисклеймер: ${profile.disclaimer || DASH}`);
  return lines.join('\n');
}

export const StrengthProfileCard: React.FC<{
  profile: StrengthProfileLike;
  onExplain?: (topic: string) => void;
  onShare?: () => void;
}> = ({ profile, onExplain, onShare }) => {
  const hasData = profile.hasData;
  const scoreText = hasData && profile.score != null ? fmtNum(profile.score, 0) : DASH;
  const symmetryText = hasData && profile.symmetry != null ? fmtNum(profile.symmetry, 1) : DASH;
  const hintBase = 'Ориентационная оценка, не диагноз';
  const hint = profile.disclaimer
    ? profile.disclaimer.includes(hintBase)
      ? profile.disclaimer
      : `${hintBase} · ${profile.disclaimer}`
    : hintBase;
  const summaryItems: MetricItem[] = [
    { label: 'Тотал', value: hasData ? fmtNum(profile.total, 0) : DASH, unit: hasData ? 'кг' : undefined },
    { label: 'DOTS', value: hasData ? fmtNum(profile.dots, 1) : DASH },
    { label: 'Wilks', value: hasData ? fmtNum(profile.wilks, 1) : DASH },
    { label: 'IPF GL', value: hasData ? fmtNum(profile.ipfgl, 1) : DASH },
  ];
  const patternScores = hasData ? (profile.patternScores ?? []) : [];
  const extraLifts = hasData ? (profile.extraLifts ?? []) : [];

  return (
    <StudioWorkbench className="tstudio-strength-profile">
      <StageTitle title="Профиль силы" hint={hint} />

      <div className="tstudio-strength-figures">
        <MetricFigure
          value={scoreText}
          unit={scoreText === DASH ? undefined : '/ 100'}
          label={profile.classLabel || 'Класс силы'}
          hint="Оценка 0–100"
          tone={hasData ? scoreTone(profile.score) : 'neutral'}
        />
        <MetricFigure
          value={symmetryText}
          unit={symmetryText === DASH ? undefined : '%'}
          label="Симметрия"
          hint="Лево / право"
        />
      </div>

      <MetricRow ariaLabel="Итоговые показатели силы" items={summaryItems} />

      <Worksheet label="Силовые показатели" desc="1ПМ и перцентиль по упражнениям">
        <LedgerTable
          ariaLabel="Силовые показатели по упражнениям"
          className="tstudio-strength-ledger"
          columns={PROFILE_PART_COLUMNS}
          rows={profile.parts}
          rowKey={(p, i) => `${p.exercise}-${i}`}
          empty="Нет данных по упражнениям"
        />
      </Worksheet>

      <Worksheet label="Паттерны силы" desc="Средний перцентиль по доступным движениям · 0–100">
        {patternScores.length === 0 ? (
          <p className="tstudio-strength-none">Нет данных по паттернам</p>
        ) : (
          <>
            <div className="tstudio-strength-patterns" role="group" aria-label="Паттерны силы">
              {patternScores.map((p) => {
                const score =
                  p.score != null && Number.isFinite(p.score) ? Math.max(0, Math.min(100, Math.round(p.score))) : null;
                const liftNames = p.lifts.length > 0 ? p.lifts.map((l) => l.label || l.exercise).join(', ') : DASH;
                const rel =
                  p.relativeStrength != null && Number.isFinite(p.relativeStrength)
                    ? `${fmtNum(p.relativeStrength, 2)}×BW`
                    : null;
                const aria =
                  score != null
                    ? `${p.label}: ${fmtNum(score, 0)} из 100. Движения: ${liftNames}${rel ? `. ${rel}` : ''}`
                    : `${p.label}: нет норматива — не входит в счёт. Движения: ${liftNames}${rel ? `. ${rel}` : ''}`;
                return (
                  <div className="tstudio-strength-pattern" key={p.pattern} data-pattern={p.pattern}>
                    <div className="tstudio-strength-pattern-head">
                      <span className="tstudio-strength-pattern-name">{p.label}</span>
                      <span className="tstudio-strength-pattern-val">{patternScoreText(p.score)}</span>
                    </div>
                    <div className="tstudio-strength-pattern-track" role="img" aria-label={aria}>
                      <div
                        className="tstudio-strength-pattern-fill"
                        style={{ width: `${score != null ? Math.max(2, score) : 0}%` }}
                      />
                    </div>
                    <div className="tstudio-strength-pattern-meta">
                      {liftNames}
                      {rel ? ` · ${rel}` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
            <LedgerTable
              ariaLabel="Паттерны силы — таблица значений"
              className="tstudio-strength-ledger"
              columns={PATTERN_COLUMNS}
              rows={patternScores}
              rowKey={(p) => p.pattern}
              empty="Нет данных по паттернам"
            />
          </>
        )}
      </Worksheet>

      <Worksheet
        label="Дополнительные лифты"
        desc="До 14 лифтов всего · сверх 4 базовых (без норматива не входят в счёт)"
      >
        {extraLifts.length === 0 ? (
          <p className="tstudio-strength-none">
            Дополнительных лифтов нет — норматив приложения есть только для 4 базовых (присед, жим, тяга, жим стоя).
          </p>
        ) : (
          <LedgerTable
            ariaLabel="Дополнительные лифты"
            className="tstudio-strength-ledger"
            columns={EXTRA_LIFT_COLUMNS}
            rows={extraLifts}
            rowKey={(e, i) => `${e.exercise}-${i}`}
            empty="Нет данных по дополнительным лифтам"
          />
        )}
      </Worksheet>

      <Worksheet label="Слабые точки" desc="Дефицит относительно порогов">
        {!hasData ? (
          <EmptyState
            title="Нет данных для профиля"
            hint="Заполните дневник силовых тренировок — профиль появится автоматически."
          />
        ) : profile.weakPoints.length === 0 ? (
          <p className="tstudio-strength-none">Слабых точек по порогам нет</p>
        ) : (
          <ul className="tstudio-strength-weak-list">
            {profile.weakPoints.map((w, i) => (
              <li className="tstudio-strength-weak-item" key={`${w.exercise}-${i}`}>
                <div className="tstudio-strength-weak-head">
                  <span className="tstudio-strength-weak-name">{w.exercise}</span>
                  <span className="tstudio-strength-weak-deficit">дефицит {fmtNum(w.deficitPct, 1)}%</span>
                </div>
                <p className="tstudio-strength-weak-reason">{w.reason || DASH}</p>
                {w.fixes.length > 0 ? (
                  <ul className="tstudio-strength-weak-fixes">
                    {w.fixes.map((fix, j) => (
                      <li key={`${i}-${j}`}>{fix}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Worksheet>

      <Worksheet label="Соотношения" desc="Структурные пропорции силы">
        <LedgerTable
          ariaLabel="Структурные соотношения"
          className="tstudio-strength-ledger"
          columns={PROFILE_RATIO_COLUMNS}
          rows={profile.ratios}
          rowKey={(r, i) => `${r.id}-${i}`}
          empty="Соотношений пока нет"
        />
      </Worksheet>

      <details className="tstudio-strength-method">
        <summary>Методика и источники</summary>
        <div className="tstudio-strength-method-body">
          <p className="tstudio-strength-method-text">{profile.methodology || DASH}</p>
          {profile.sources.length > 0 ? (
            <ul className="tstudio-strength-method-sources">
              {profile.sources.map((s, i) => (
                <li key={`${s}-${i}`}>{s}</li>
              ))}
            </ul>
          ) : null}
          <p className="tstudio-strength-disclaimer">{profile.disclaimer || DASH}</p>
        </div>
      </details>

      <ActionRow>
        <button type="button" className="tstudio-btn" onClick={() => onExplain?.('strength_score')}>
          Как считается
        </button>
        {onShare ? (
          <button type="button" className="tstudio-btn" onClick={onShare}>
            Карточка тренеру
          </button>
        ) : null}
      </ActionRow>
    </StudioWorkbench>
  );
};

/* ── История и рекорды ─────────────────────────────────────────────────── */

const HISTORY_POINT_COLUMNS: LedgerColumn<StrengthHistoryPoint>[] = [
  { key: 'date', label: 'Дата', render: (p) => fmtDateFull(p.date) },
  { key: 'e1rm', label: 'e1RM, кг', align: 'right', render: (p) => fmtNum(p.e1rm, 1) },
  {
    key: 'bestSet',
    label: 'Лучший подход',
    align: 'right',
    render: (p) => `${fmtNum(p.bestSetWeight, 1)}×${fmtNum(p.bestSetReps, 0)}`,
  },
  { key: 'tonnage', label: 'Тоннаж, кг', align: 'right', render: (p) => fmtNum(p.tonnage, 0) },
];

const REP_RANGE_COLUMNS: LedgerColumn<StrengthHistoryRepRangeBest>[] = [
  { key: 'range', label: 'Диапазон повторов', render: (r) => r.label },
  {
    key: 'best',
    label: 'Лучший подход',
    align: 'right',
    render: (r) => `${fmtNum(r.weightKg, 1)}×${fmtNum(r.reps, 0)}`,
  },
  { key: 'e1rm', label: 'e1RM, кг', align: 'right', render: (r) => fmtNum(r.e1rm, 1) },
  { key: 'date', label: 'Дата', align: 'right', render: (r) => fmtDateFull(r.date) },
];

export const StrengthHistoryCard: React.FC<{
  history: StrengthHistoryLike;
  selectedExerciseId?: string | null;
  onSelectExercise?: (exerciseId: string) => void;
  maxExercises?: number;
}> = ({ history, selectedExerciseId, onSelectExercise, maxExercises = 10 }) => {
  const limit = Number.isFinite(maxExercises) && maxExercises > 0 ? Math.floor(maxExercises) : 10;
  const exercises = useMemo(() => history.exercises.slice(0, limit), [history.exercises, limit]);
  const firstId = exercises[0]?.exerciseId ?? null;
  const propId =
    selectedExerciseId && exercises.some((e) => e.exerciseId === selectedExerciseId) ? selectedExerciseId : firstId;
  const [pickedId, setPickedId] = useState<string | null>(propId);

  useEffect(() => {
    setPickedId(propId);
  }, [propId]);

  const activeId = pickedId && exercises.some((e) => e.exerciseId === pickedId) ? pickedId : propId;
  const active = exercises.find((e) => e.exerciseId === activeId) || exercises[0] || null;

  const recentPrs = useMemo(
    () => [...history.prs].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5),
    [history.prs],
  );

  if (exercises.length === 0 || !active) {
    return (
      <StudioWorkbench className="tstudio-strength-history">
        <StageTitle title="История и рекорды" hint="e1RM, рекорды и рубежи по дневнику тренировок" />
        <EmptyState
          title="Нет данных дневника — история появится после тренировок"
          hint="Запишите хотя бы один подход с весом и повторениями."
        />
      </StudioWorkbench>
    );
  }

  const chartData = active.points.slice(-12).map((p) => ({
    label: fmtDateShort(p.date),
    value: Number.isFinite(p.e1rm) ? p.e1rm : 0,
  }));

  const repRangeBests = Array.isArray(active.repRangeBests) ? active.repRangeBests : [];

  const hasBest = active.bestE1rm != null && Number.isFinite(active.bestE1rm);
  const delta = active.prDeltaKg;
  const hasDelta = delta != null && Number.isFinite(delta);
  const deltaText = hasDelta ? `${delta > 0 ? '+' : ''}${fmtNum(delta, 1)} кг` : DASH;
  const deltaTone: MetricItem['tone'] = !hasDelta ? 'neutral' : delta > 0 ? 'ok' : delta < 0 ? 'warn' : 'neutral';

  const exerciseMetrics: MetricItem[] = [
    { label: 'Лучший e1RM', value: hasBest ? fmtNum(active.bestE1rm, 1) : DASH, unit: hasBest ? 'кг' : undefined },
    { label: 'Дата лучшего', value: fmtDateFull(active.bestDate) },
    { label: 'Последний раз', value: daysSinceText(active.daysSince) },
    { label: 'Δ к лучшему', value: deltaText, tone: deltaTone },
  ];

  const totalMetrics: MetricItem[] = [
    { label: 'Тоннаж всего', value: fmtNum(history.lifetimeTonnage, 0), unit: 'кг' },
    { label: 'Подходов всего', value: fmtNum(history.totalSets, 0) },
  ];

  return (
    <StudioWorkbench className="tstudio-strength-history">
      <StageTitle title="История и рекорды" hint="e1RM, рекорды и рубежи по дневнику тренировок" />

      <div className="tstudio-strength-ex-selector" role="group" aria-label="Выбор упражнения">
        {exercises.map((ex) => {
          const selected = ex.exerciseId === active.exerciseId;
          return (
            <button
              key={ex.exerciseId}
              type="button"
              className="tstudio-strength-ex-btn"
              aria-pressed={selected}
              aria-current={selected ? 'true' : undefined}
              data-active={selected ? 'true' : undefined}
              onClick={() => {
                setPickedId(ex.exerciseId);
                onSelectExercise?.(ex.exerciseId);
              }}
            >
              {ex.exerciseName}
            </button>
          );
        })}
      </div>

      <Worksheet label="Динамика" desc={active.exerciseName}>
        <MetricRow ariaLabel={`Показатели: ${active.exerciseName}`} items={exerciseMetrics} />
        <div className="tstudio-strength-chart">
          <BarChart
            ariaLabel={`Динамика e1RM — ${active.exerciseName}`}
            unit="кг"
            data={chartData}
            formatValue={(v) => `${fmtNum(v, 1)} кг`}
          />
        </div>
        <LedgerTable
          ariaLabel={`Точки e1RM: ${active.exerciseName}`}
          className="tstudio-strength-ledger"
          columns={HISTORY_POINT_COLUMNS}
          rows={active.points}
          rowKey={(p, i) => `${p.date}-${i}`}
          empty="Точек e1RM пока нет"
        />
      </Worksheet>

      <Worksheet label="По диапазонам повторов" desc="Лучший подход в каждом диапазоне">
        <LedgerTable
          ariaLabel={`Рекорды по диапазонам повторов: ${active.exerciseName}`}
          className="tstudio-strength-ledger tstudio-strength-repranges"
          columns={REP_RANGE_COLUMNS}
          rows={repRangeBests}
          rowKey={(r) => r.rangeId}
          empty="Нет данных по диапазонам — нужны подходы с весом и повторами"
        />
      </Worksheet>

      <Worksheet label="Рекорды" desc="Последние 5 PR">
        {recentPrs.length === 0 ? (
          <p className="tstudio-strength-none">Рекордов пока нет</p>
        ) : (
          <ul className="tstudio-strength-pr-list">
            {recentPrs.map((pr, i) => (
              <li className="tstudio-strength-pr-item" key={`${pr.exerciseName}-${pr.date}-${i}`}>
                <span className="tstudio-strength-pr-name">{pr.exerciseName}</span>
                <span className="tstudio-strength-pr-meta">{fmtDateFull(pr.date)}</span>
                <span className="tstudio-strength-pr-meta">e1RM {fmtNum(pr.e1rm, 1)} кг</span>
                <span className="tstudio-strength-pr-val">
                  было {pr.previousBest == null ? DASH : `${fmtNum(pr.previousBest, 1)} кг`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Worksheet>

      <Worksheet label="Рубежи" desc="Достижения по порогам">
        {history.milestones.length === 0 ? (
          <p className="tstudio-strength-none">Рубежей пока нет</p>
        ) : (
          <ul className="tstudio-strength-milestones">
            {history.milestones.map((m) => (
              <li className="tstudio-strength-milestone" key={m.id} data-achieved={m.achieved ? 'true' : 'false'}>
                <span className="tstudio-strength-milestone-mark" aria-hidden="true">
                  {m.achieved ? '✓' : '—'}
                </span>
                <span className="tstudio-strength-milestone-label">{m.label}</span>
                <span className="tstudio-strength-milestone-val">
                  {`${fmtNum(m.value, 1)} / ${fmtNum(m.target, 1)}`}
                </span>
                <span className="tstudio-strength-milestone-state">{m.achieved ? 'достигнуто' : 'не достигнуто'}</span>
              </li>
            ))}
          </ul>
        )}
      </Worksheet>

      <Worksheet label="Всего" desc="Накопленный объём">
        <MetricRow ariaLabel="Итоги истории" items={totalMetrics} />
      </Worksheet>
    </StudioWorkbench>
  );
};

/* ── Прогноз достижения нормативов (L-S2) ──────────────────────────────── */

/**
 * Есть ли в сессиях хотя бы один валидный подход базового лифта (squat/bench/deadlift).
 * Матчер общий с StandardForecastCard (`matchForecastLiftKey`): исключает «Жим ногами»,
 * «Тяга верхнего блока», «Тяга штанги в наклоне», «Румынская тяга» и т.п.
 */
export function hasForecastLiftData(sessions: WorkoutLog[]): boolean {
  if (!Array.isArray(sessions)) return false;
  for (const session of sessions as Array<{
    exercises?: Array<{
      exerciseName?: string;
      exerciseId?: string;
      sets?: Array<{ weight?: number; reps?: number }>;
    }>;
  }>) {
    for (const ex of session?.exercises || []) {
      if (!matchForecastLiftKey(ex?.exerciseName || ex?.exerciseId)) continue;
      for (const set of ex?.sets || []) {
        const e1rm = (Number(set?.weight) || 0) * (1 + (Number(set?.reps) || 0) / 30);
        if (Number.isFinite(e1rm) && e1rm > 0) return true;
      }
    }
  }
  return false;
}

/** Карточка прогноза нормативов (внутри — существующий StandardForecastCard); без данных — честное состояние. */
export const StrengthForecastCard: React.FC<{
  sessions: WorkoutLog[];
}> = ({ sessions }) => {
  const list = Array.isArray(sessions) ? sessions : [];
  const canForecast = list.length > 0 && hasForecastLiftData(list);
  return (
    <StudioWorkbench className="tstudio-strength-forecast">
      <StageTitle
        title="Прогноз достижения нормативов"
        hint="IPF-ориентиры по приседу, жиму и тяге из дневника (StandardForecastCard)"
      />
      {canForecast ? (
        <div className="tstudio-strength-forecast-body">
          <StandardForecastCard sessions={list} />
        </div>
      ) : (
        <EmptyState
          title="Нет данных для прогноза"
          hint="Запишите тренировки с приседом, жимом или тягой (вес и повторы) — прогноз появится автоматически."
        />
      )}
    </StudioWorkbench>
  );
};
