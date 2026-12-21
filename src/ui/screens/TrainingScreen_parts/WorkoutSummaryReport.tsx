/**
 * WorkoutSummaryReport.tsx — сводный отчёт по тренировке / периоду.
 *
 * Один компонент для трёх поверхностей:
 *  • «Итог» после проведения тренировки (SessionPlayer);
 *  • дневник → «Отчёт» (тренировка / несколько / неделя / месяц / всё);
 *  • карточка тренировки в истории дневника.
 *
 * Визуал: KPI-плитки, распределение объёма по мышцам, таблицы упражнений и
 * движений, разбивка по тренировкам, рекорды. Блоки включаются чекбоксами,
 * выбор запоминается в localStorage (если задан storageKey).
 */
import React from 'react';
import type { WorkoutLog } from '../../../core/types';
import {
  formatSetReps,
  formatTonnage,
  formatWeight,
  formatWeightDelta,
  getProfileUnits,
  weightNumber,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from '../../../core/profile-units';
import {
  buildWorkoutSummary,
  buildWorkoutInsights,
  buildSetDetails,
  buildNextSessionPlan,
  compareWorkoutSummaries,
  formatSummaryPeriod,
  muscleLandmarksFor,
  volumeAdvice,
  comparePlanVsActual,
  compareWeekPlanVsActual,
  dominantRepZone,
  zoneShiftNote,
  summaryWeeksCount,
  MUSCLE_COLORS,
  PLAN_ROW_COLOR,
  PLAN_ROW_LABEL,
  VOLUME_STATUS_COLOR,
  VOLUME_STATUS_LABEL,
  ALL_REPORT_BLOCKS,
  REPORT_BLOCKS,
  type PlannedExerciseInput,
  type PlanVsActual,
  type PlanVsActualRow,
  type ReportBlockId,
  type SetDetailSession,
  type SummaryComparison,
  type MetricDelta,
  type WeekPlanDayInput,
  type WeekPlanVsActual,
  type WorkoutSummary,
} from '../../../engines/workout-summary.engine';
import { normalizeExerciseName } from '../../../engines/set-intensity.engine';
import { ActivityHeatmap } from './ActivityHeatmap';

const ACCENT = '#00e68a';
/** Зоны повторов: подписи и цвета одни на весь отчёт (итог, недели, движение). */
const ZONE_ROWS = [
  { key: 'strength', label: '1–5', hint: 'сила', color: '#f472b6' },
  { key: 'hypertrophy', label: '6–12', hint: 'гипертрофия', color: '#60a5fa' },
  { key: 'endurance', label: '13+', hint: 'выносливость', color: '#a78bfa' },
] as const;
/** Сколько тренировок в блоке «Все подходы» показывать до раскрытия. */
const SETS_LIMIT = 40;
const CARD: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  background: 'rgba(24,24,27,0.42)',
  border: '1px solid rgba(255,255,255,0.07)',
  backdropFilter: 'blur(12px)' as any,
  marginBottom: 8,
};

const fmtInt = (n: number) => Math.round(n || 0).toLocaleString('ru-RU');
const fmtTon = (kg: number, units: ProfileUnits) => formatTonnage(kg, units);
const fmtDensity = (kgPerMin: number, units: ProfileUnits): string =>
  `${fmtInt(weightToDisplay(kgPerMin, units))} ${weightUnitLabel(units)}/мин`;
/** Строки движка с весами в кг → lb для имперского профиля; метрика без изменений. */
function localizeMetricText(text: string, units: ProfileUnits): string {
  if (units === 'metric' || !text) return text;
  const dec = (raw: string) => Number(raw.replace(',', '.'));
  return text
    .replace(/(\d+(?:[.,]\d+)?)\s*кг\/мин/g, (_, raw: string) => `${weightToDisplay(dec(raw), 'imperial')} lb/мин`)
    .replace(/(\d+(?:[.,]\d+)?)\s*кг/g, (_, raw: string) => `${weightToDisplay(dec(raw), 'imperial')} lb`)
    .replace(
      /(лучший\s+)(\d+(?:[.,]\d+)?)×(\d+)/g,
      (_, pre: string, raw: string, reps: string) => `${pre}${weightNumber(dec(raw), 'imperial')}×${reps}`,
    );
}
/** «80×9» из движка → «176.4×9» в империале; «×9» и метрика — как есть. */
function localizeSetCode(code: string, units: ProfileUnits): string {
  if (units === 'metric' || !code) return code;
  const m = code.match(/^(\d+(?:[.,]\d+)?)×(\d+)$/);
  if (!m) return code;
  return `${weightNumber(Number(m[1].replace(',', '.')), 'imperial')}×${m[2]}`;
}
const LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'PED-уровень',
};
const fmtDate = (iso: string) => {
  const d = new Date(`${String(iso || '').slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso || '—'
    : d.toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' });
};

/** Блоки «Итога» плеера по умолчанию: вся глубина отчёта, без дублей на экране. */
export const PLAYER_REPORT_BLOCKS: ReportBlockId[] = [
  'totals',
  'heatmap',
  'compare',
  'insights',
  'muscles',
  'plan',
  'exercises',
  'sets',
  'prs',
];

/**
 * Выбор блоков из localStorage. Экспортируется, чтобы экран, который держит
 * отчёт, мог спрятать свои строки, если те уже вошли в выбранные блоки.
 */
export function readReportBlocks(key?: string, fallback?: ReportBlockId[]): ReportBlockId[] {
  const def = fallback && fallback.length ? fallback : ALL_REPORT_BLOCKS;
  if (!key || typeof localStorage === 'undefined') return def;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return def;
    const valid = parsed.filter((x: any) => (ALL_REPORT_BLOCKS as string[]).includes(x));
    return valid.length ? valid : def;
  } catch {
    return def;
  }
}

/* ─── Чекбоксы блоков отчёта ─── */
export const ReportBlockPicker: React.FC<{
  value: ReportBlockId[];
  onChange: (next: ReportBlockId[]) => void;
  compact?: boolean;
  /** Пометка у блока, которого на этом экране нет: «нет плана недели». */
  hints?: Partial<Record<ReportBlockId, string>>;
  /** Блоки, которые на этом экране уже показаны отдельно — не дублируем в выборе. */
  hide?: ReportBlockId[];
  /**
   * Блоки, данных для которых на этом экране нет вовсе (например, «План → факт»
   * в дневнике: targetSets знает только плеер). Показываем их выключенными с
   * подписью-причиной, а не живой галочкой, которая ничего не рисует.
   */
  disabled?: ReportBlockId[];
}> = ({ value, onChange, compact, hints, hide, disabled }) => {
  const hidden = hide || [];
  const off = disabled || [];
  const visibleBlocks = REPORT_BLOCKS.filter((b) => !hidden.includes(b.id));
  const has = (id: ReportBlockId) => value.includes(id) && !off.includes(id);
  const toggle = (id: ReportBlockId) => {
    if (off.includes(id)) return;
    onChange(
      has(id)
        ? value.filter((x) => x !== id)
        : ALL_REPORT_BLOCKS.filter((x) => !off.includes(x) && (x === id || has(x))),
    );
  };
  // «Показать всё» включает всё, что этот экран вообще может показать.
  const allOn = visibleBlocks.every((b) => off.includes(b.id) || has(b.id));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 9, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
          Что показать
        </span>
        <button
          type="button"
          onClick={() => onChange(ALL_REPORT_BLOCKS.filter((id) => !hidden.includes(id) && !off.includes(id)))}
          style={{
            padding: '4px 10px',
            borderRadius: 999,
            fontSize: 10,
            fontWeight: 800,
            cursor: 'pointer',
            border: allOn ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.14)',
            background: allOn ? 'rgba(0,230,138,0.16)' : 'rgba(255,255,255,0.04)',
            color: allOn ? ACCENT : '#fff',
          }}
        >
          Показать всё
        </button>
        <button
          type="button"
          onClick={() => onChange(['totals', 'muscles', 'exercises'])}
          style={{
            padding: '4px 10px',
            borderRadius: 999,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            border: '1px solid rgba(255,255,255,0.14)',
            background: 'rgba(255,255,255,0.04)',
            color: '#fff',
          }}
        >
          Кратко
        </button>
        <button
          type="button"
          onClick={() =>
            onChange(
              (['totals', 'insights', 'compare', 'muscles', 'exercises', 'prs'] as ReportBlockId[]).filter(
                (id) => !hidden.includes(id) && !off.includes(id),
              ),
            )
          }
          style={{
            padding: '4px 10px',
            borderRadius: 999,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            border: '1px solid rgba(255,255,255,0.14)',
            background: 'rgba(255,255,255,0.04)',
            color: '#fff',
          }}
        >
          Стандарт
        </button>
        <button
          type="button"
          onClick={() => onChange([])}
          style={{
            padding: '4px 10px',
            borderRadius: 999,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            border: '1px solid rgba(255,255,255,0.14)',
            background: 'rgba(255,255,255,0.04)',
            color: '#fff',
          }}
        >
          Сбросить
        </button>
        <span
          style={{ fontSize: 9.5, color: '#fff', opacity: 0.7, marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}
        >
          выбрано {value.filter((id) => !off.includes(id) && !hidden.includes(id)).length} из{' '}
          {visibleBlocks.filter((b) => !off.includes(b.id)).length}
        </span>
      </div>
      {/* 13 чекбоксов больше не занимают экран: пресеты сверху, тонкая настройка — в раскрывающемся блоке. */}
      <details className="report-blocks-details" style={{ marginTop: 2 }}>
        <summary
          style={{
            cursor: 'pointer',
            fontSize: 10,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.82)',
            padding: '4px 2px',
            minHeight: 28,
            listStyle: 'none',
          }}
        >
          ⚙ Настроить блоки ({visibleBlocks.length})
        </summary>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
          {visibleBlocks.map((b) => {
            const on = has(b.id);
            const offBlock = off.includes(b.id);
            return (
              <button
                key={b.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-disabled={offBlock || undefined}
                disabled={offBlock}
                onClick={() => toggle(b.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: compact ? '3px 8px' : '5px 10px',
                  borderRadius: 999,
                  cursor: offBlock ? 'default' : 'pointer',
                  opacity: offBlock ? 0.5 : 1,
                  border: on ? '1px solid rgba(0,230,138,0.55)' : '1px solid rgba(255,255,255,0.12)',
                  background: on ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.03)',
                  color: on ? ACCENT : '#fff',
                  fontSize: compact ? 10 : 11,
                  fontWeight: 700,
                }}
              >
                <span
                  style={{
                    width: 13,
                    height: 13,
                    borderRadius: 4,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: on ? '1px solid ' + ACCENT : '1px solid rgba(255,255,255,0.3)',
                    background: on ? ACCENT : 'transparent',
                    color: '#000',
                    fontSize: 9,
                    lineHeight: 1,
                  }}
                >
                  {on ? '✓' : ''}
                </span>
                {b.label}
                {hints?.[b.id] && <span style={{ fontSize: 8.5, fontWeight: 600, opacity: 0.6 }}>· {hints[b.id]}</span>}
              </button>
            );
          })}
        </div>
      </details>
    </div>
  );
};

const SectionTitle: React.FC<{ icon: string; title: string; hint?: string }> = ({ icon, title, hint }) => (
  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 6 }}>
    <span style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>
      {icon} {title}
    </span>
    {hint && <span style={{ fontSize: 9, color: '#fff', opacity: 0.75 }}>{hint}</span>}
  </div>
);

const Tile: React.FC<{ label: string; value: string; sub?: string; color?: string }> = ({
  label,
  value,
  sub,
  color,
}) => (
  <div
    style={{
      background: 'rgba(255,255,255,0.035)',
      border: '1px solid rgba(255,255,255,0.06)',
      borderRadius: 10,
      padding: '8px 9px',
    }}
  >
    <div style={{ fontSize: 9, color: '#fff', opacity: 0.85, marginBottom: 2 }}>{label}</div>
    <div
      style={{
        fontSize: 15,
        fontWeight: 800,
        color: color || '#fff',
        fontVariantNumeric: 'tabular-nums',
        lineHeight: 1.15,
      }}
    >
      {value}
    </div>
    {sub && <div style={{ fontSize: 9, color: '#fff', opacity: 0.65, marginTop: 1 }}>{sub}</div>}
  </div>
);

const Bar: React.FC<{ pct: number; color: string; height?: number }> = ({ pct, color, height }) => (
  <div style={{ height: height || 5, borderRadius: 999, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
    <div
      style={{ height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, background: color, borderRadius: 999 }}
    />
  </div>
);

/** Шкала MEV→MAV→MRV с отметкой фактических подходов в неделю. */
const LandmarkBar: React.FC<{ sets: number; mev: number; mav: number; mrv: number }> = ({ sets, mev, mav, mrv }) => {
  const max = Math.max(mrv * 1.15, sets, 1);
  const pct = (v: number) => Math.max(0, Math.min(100, (v / max) * 100));
  const markerColor = sets < mev ? '#60a5fa' : sets <= mav ? '#22c55e' : sets <= mrv ? '#f59e0b' : '#ef4444';
  return (
    <div
      style={{
        position: 'relative',
        height: 6,
        borderRadius: 999,
        background: 'rgba(255,255,255,0.06)',
        overflow: 'hidden',
        marginTop: 3,
      }}
    >
      <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
        <div style={{ width: `${pct(mev)}%`, background: 'rgba(59,130,246,0.45)' }} />
        <div style={{ width: `${Math.max(0, pct(mav) - pct(mev))}%`, background: 'rgba(34,197,94,0.45)' }} />
        <div style={{ width: `${Math.max(0, pct(mrv) - pct(mav))}%`, background: 'rgba(245,158,11,0.45)' }} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: -1,
          bottom: -1,
          left: `calc(${pct(sets)}% - 1px)`,
          width: 2,
          background: markerColor,
          boxShadow: `0 0 4px ${markerColor}`,
        }}
      />
    </div>
  );
};

/** Мини-график тренда e1RM по тренировкам периода. */
const Sparkline: React.FC<{ values: number[]; color?: string; width?: number; height?: number }> = ({
  values,
  color = ACCENT,
  width = 56,
  height = 16,
}) => {
  if (!values || values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const y = (v: number) => height - ((v - min) / span) * (height - 3) - 1.5;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ flexShrink: 0 }} aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth={1.4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={width} cy={y(values[values.length - 1])} r={1.8} fill={color} />
    </svg>
  );
};

/** Плитка дельты: текущее значение и изменение к прошлому периоду. */
const DeltaChip: React.FC<{
  label: string;
  d: MetricDelta;
  unit?: string;
  neutral?: boolean;
  decimals?: boolean;
  deltaSuffix?: string;
  tonnage?: boolean;
  /** Значения в кг (плотность): в империале пересчитываются в lb. */
  kgValues?: boolean;
  units?: ProfileUnits;
}> = ({
  label,
  d,
  unit,
  neutral = false,
  decimals = false,
  deltaSuffix,
  tonnage = false,
  kgValues = false,
  units = 'metric',
}) => {
  const color = d.delta === 0 || neutral ? 'rgba(255,255,255,0.7)' : d.delta > 0 ? '#22c55e' : '#ef4444';
  // Тоннаж печатаем тем же formatTonnage, что и в плитках «Общего»: в одном отчёте
  // «1.2 т» и «1 200 кг» рядом — это разные цифры на глаз. Знак ставим сами:
  // formatTonnage берёт модуль, иначе спад на 1 920 кг печатался бы килограммами.
  const fmtNum = (n: number) =>
    tonnage
      ? `${n < 0 ? '-' : ''}${fmtTon(Math.abs(n), units)}`
      : kgValues
        ? decimals
          ? String(Math.round(weightToDisplay(n, units) * 10) / 10)
          : fmtInt(weightToDisplay(n, units))
        : decimals
          ? String(Math.round(n * 10) / 10)
          : fmtInt(n);
  const text =
    d.delta === 0
      ? '= без изменений'
      : deltaSuffix
        ? `${d.delta > 0 ? '+' : ''}${fmtNum(d.delta)} ${deltaSuffix}`
        : `${d.delta > 0 ? '+' : ''}${fmtNum(d.delta)}${d.pct != null ? ` (${d.pct > 0 ? '+' : ''}${d.pct}%)` : ' · нет базы'}`;
  return (
    <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 9, padding: '6px 8px' }}>
      <div style={{ fontSize: 8.5, color: '#fff', opacity: 0.75 }}>{label}</div>
      <div
        style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}
      >
        {fmtNum(d.current)}
        {unit ? ` ${unit}` : ''}
      </div>
      <div style={{ fontSize: 9, color, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{text}</div>
    </div>
  );
};

/* ─── Тело отчёта (без выбора блоков) ─── */
export const WorkoutSummaryBody: React.FC<{
  summary: WorkoutSummary;
  blocks: ReportBlockId[];
  compact?: boolean;
  /** Уровень спортсмена — для ориентиров MEV/MAV/MRV. */
  level?: string;
  /** Подходы «как есть» для блока «Подходы». */
  details?: SetDetailSession[];
  /** Сравнение с предыдущим периодом (null — сравнивать не с чем). */
  comparison?: SummaryComparison | null;
  /** Подпись предыдущего периода: «прошлой неделей» и т.п. */
  previousLabel?: string;
  /** План тренировки (targetSets) — строки «план → факт» в упражнениях. */
  plan?: PlannedExerciseInput[] | null;
  /** План недели против факта журнала (по мышцам). Считает вызывающий экран. */
  weekPlanVsActual?: WeekPlanVsActual | null;
  /** Какая это неделя: «03.11–09.11». Показываем, за что именно считан план. */
  weekPlanLabel?: string;
  /** История для тепловой карты 12 недель (база периода + выбранные тренировки). */
  heatmapWorkouts?: WorkoutLog[];
}> = ({
  summary,
  blocks,
  compact,
  level = 'intermediate',
  details,
  comparison,
  previousLabel,
  plan,
  weekPlanVsActual,
  weekPlanLabel,
  heatmapWorkouts,
}) => {
  const units = getProfileUnits();
  const unitLabel = weightUnitLabel(units);
  const [onlyProblems, setOnlyProblems] = React.useState(false);
  // В сравнении по умолчанию только изменения: «было столько же» — это не
  // новость. Но иногда важно увидеть, что мышца не просела, — тогда список
  // раскрывается целиком.
  const [showUnchanged, setShowUnchanged] = React.useState(false);
  // Список подходов в отчёте длинный: за неделю-месяц это десятки тренировок.
  // Показываем первые SETS_LIMIT и даём раскрыть всё — без «обрезано и всё».
  const [showAllSets, setShowAllSets] = React.useState(false);
  // План против факта: только когда план передан (плеер знает targetSets,
  // дневник — нет). Считаем по сводке, поэтому цифры совпадают с отчётом.
  const planVsActual = React.useMemo<PlanVsActual | null>(
    () => (Array.isArray(plan) && plan.length > 0 ? comparePlanVsActual(plan, summary) : null),
    [plan, summary],
  );
  const has = (id: ReportBlockId) => blocks.includes(id);
  const t = summary.totals;
  if (summary.workouts === 0) {
    return (
      <div style={{ ...CARD, textAlign: 'center', fontSize: 11, color: '#fff', lineHeight: 1.5 }}>
        Нет данных для отчёта. Запишите тренировку — сводка появится здесь.
      </div>
    );
  }
  const bestE1RM = summary.exercises.reduce((m, e) => Math.max(m, e.bestE1RM), 0);
  const topExercise = summary.exercises[0] || null;
  const topMuscle = summary.muscles[0] || null;
  const insights = buildWorkoutInsights(summary, level, comparison, planVsActual, weekPlanVsActual).map((ins) =>
    units === 'metric'
      ? ins
      : { ...ins, title: localizeMetricText(ins.title, units), detail: localizeMetricText(ins.detail, units) },
  );
  const weeksCount = summaryWeeksCount(summary);
  const maxMuscleTonnage = Math.max(1, ...summary.muscles.map((m) => m.tonnageKg));
  const maxExTonnage = Math.max(1, ...summary.exercises.map((e) => e.tonnageKg));
  const maxWeekTonnage = Math.max(1, ...summary.weeks.map((w) => w.tonnageKg));
  // Ориентиры MEV/MAV/MRV — недельные. Если в отчёте одна тренировка, «+5/нед»
  // обещать нельзя: неизвестно, единственная ли она за неделю. Тогда совет
  // теряет «/нед», а строка мышцы честно говорит про недельные ориентиры.
  const perWeek = summary.workouts > 1;
  // Ориентиры считаем один раз: они нужны и фильтру, и сводке статусов.
  const muscleRows = summary.muscles.map((m) => {
    const weekly = Math.round(m.sets / weeksCount);
    return { m, weekly, lm: muscleLandmarksFor(m.muscle, weekly, level) };
  });
  const problemCount = muscleRows.filter(
    (r) => r.lm && (r.lm.status === 'below_mev' || r.lm.status === 'exceeding_mrv'),
  ).length;
  const shownMuscleRows = onlyProblems
    ? muscleRows.filter((r) => r.lm && (r.lm.status === 'below_mev' || r.lm.status === 'exceeding_mrv'))
    : muscleRows;

  return (
    <>
      {/* ── ОБЩЕЕ ── */}
      {has('totals') && (
        <div style={CARD}>
          <SectionTitle
            icon="📊"
            title="Общие показатели"
            hint={summary.workouts > 1 ? `за ${summary.workouts} тренировок` : 'за тренировку'}
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: compact ? '1fr 1fr' : 'repeat(auto-fit, minmax(96px, 1fr))',
              gap: 6,
            }}
          >
            <Tile
              label="Тоннаж"
              value={fmtTon(t.tonnageKg, units)}
              sub={topExercise ? `топ: ${topExercise.name}` : undefined}
              color={ACCENT}
            />
            <Tile label="Подходы" value={fmtInt(t.sets)} sub={`${t.avgSetsPerSession} / трень`} color="#60a5fa" />
            <Tile label="Повторы" value={fmtInt(t.reps)} sub={`${t.avgRepsPerSet} за подход`} color="#a78bfa" />
            <Tile label="Движений" value={fmtInt(t.uniqueExercises)} sub={`${t.sessions} тренировок`} color="#f59e0b" />
            <Tile
              label="Время"
              value={t.durationMin > 0 ? `${fmtInt(t.durationMin)} мин` : '—'}
              sub={t.durationMin > 0 ? `ср. ${t.avgSessionMin} мин` : undefined}
            />
            <Tile
              label="Плотность"
              value={t.densityKgPerMin > 0 ? fmtDensity(t.densityKgPerMin, units) : '—'}
              sub="объём ÷ время"
              color="#22d3ee"
            />
            <Tile
              label="Средний вес"
              value={t.avgLoadKg > 0 ? formatWeight(t.avgLoadKg, units) : '—'}
              sub={t.maxLoadKg > 0 ? `макс ${formatWeight(t.maxLoadKg, units)}` : undefined}
            />
            <Tile
              label="Лучший e1RM"
              value={bestE1RM > 0 ? formatWeight(bestE1RM, units) : '—'}
              sub={t.avgRIR != null ? `ср. RIR ${t.avgRIR}` : undefined}
              color="#f472b6"
            />
            <Tile
              label="Интенсивность"
              value={t.avgIntensityPct != null ? `${t.avgIntensityPct}%` : '—'}
              sub="средний вес от e1RM"
              color="#fb923c"
            />
          </div>
          {(() => {
            // Распределение подходов по зонам повторений: 12 подходов бывают
            // и 3×4, и 1×12 — для силы и для гипертрофии это разная работа.
            const z = t.repZones;
            const total = (z?.strength || 0) + (z?.hypertrophy || 0) + (z?.endurance || 0);
            if (!z || total <= 0) return null;
            const rows = ZONE_ROWS.map((r) => ({ ...r, sets: z[r.key] }));
            const pct = (n: number) => Math.round((n / total) * 100);
            return (
              <div style={{ marginTop: 8 }} title="Зоны повторений: 1–5 — сила, 6–12 — гипертрофия, 13+ — выносливость">
                <div
                  style={{
                    display: 'flex',
                    height: 8,
                    borderRadius: 6,
                    overflow: 'hidden',
                    marginBottom: 4,
                    background: 'rgba(255,255,255,0.05)',
                  }}
                >
                  {rows
                    .filter((r) => r.sets > 0)
                    .map((r) => (
                      <div
                        key={r.key}
                        title={`${r.label}: ${r.sets} подх. (${pct(r.sets)}%)`}
                        style={{ width: `${Math.max(2, pct(r.sets))}%`, background: r.color }}
                      />
                    ))}
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                    fontSize: 9,
                    color: '#fff',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {rows.map((r) => (
                    <span key={r.key} style={{ opacity: r.sets > 0 ? 1 : 0.45 }}>
                      <span
                        style={{
                          display: 'inline-block',
                          width: 6,
                          height: 6,
                          borderRadius: 2,
                          background: r.color,
                          marginRight: 4,
                        }}
                      />
                      {r.label} <b>{r.sets}</b> подх. <span style={{ opacity: 0.7 }}>{pct(r.sets)}%</span>
                      <span style={{ opacity: 0.5 }}> · {r.hint}</span>
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}
          {(topMuscle || t.prs > 0 || t.weightlessSets > 0 || t.rirLoggedSets > 0) && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {topMuscle && (
                <span
                  style={{
                    fontSize: 9,
                    padding: '3px 8px',
                    borderRadius: 999,
                    background: 'rgba(0,230,138,0.10)',
                    border: '1px solid rgba(0,230,138,0.22)',
                    color: ACCENT,
                  }}
                >
                  Приоритет объёма: {topMuscle.label} · {topMuscle.sharePct}%
                </span>
              )}
              {t.prs > 0 && (
                <span
                  style={{
                    fontSize: 9,
                    padding: '3px 8px',
                    borderRadius: 999,
                    background: 'rgba(245,158,11,0.10)',
                    border: '1px solid rgba(245,158,11,0.22)',
                    color: '#f59e0b',
                  }}
                >
                  🏆 рекордов: {t.prs}
                </span>
              )}
              {t.avgRPE != null && (
                <span
                  style={{
                    fontSize: 9,
                    padding: '3px 8px',
                    borderRadius: 999,
                    background: 'rgba(96,165,250,0.10)',
                    border: '1px solid rgba(96,165,250,0.22)',
                    color: '#60a5fa',
                  }}
                >
                  RPE в среднем {t.avgRPE}
                </span>
              )}
              {t.rirLoggedSets > 0 &&
                (() => {
                  const share = Math.round((t.nearFailureSets / t.rirLoggedSets) * 100);
                  const color = share >= 60 ? '#22c55e' : share >= 40 ? '#f59e0b' : '#ef4444';
                  return (
                    <span
                      title="Подходы с RIR ≤ 2 — близко к отказу. Именно они дают стимул роста; подходы с большим запасом работают в основном на технику."
                      style={{
                        fontSize: 9,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: `${color}14`,
                        border: `1px solid ${color}3a`,
                        color,
                      }}
                    >
                      🎯 RIR ≤2: {t.nearFailureSets} из {t.rirLoggedSets} подх. ({share}%)
                      {t.failureSets > 0 ? ` · в отказ ${t.failureSets}` : ''}
                    </span>
                  );
                })()}
              {t.weightlessSets > 0 && (
                <span
                  title="Подходы со своим весом (подтягивания, отжимания, планка) не дают внешней нагрузки, поэтому в тоннаж не входят"
                  style={{
                    fontSize: 9,
                    padding: '3px 8px',
                    borderRadius: 999,
                    background: 'rgba(148,163,184,0.12)',
                    border: '1px solid rgba(148,163,184,0.28)',
                    color: '#cbd5e1',
                  }}
                >
                  ⚖️ {t.weightlessSets} подх. без веса — вне тоннажа
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── ТЕПЛОВАЯ КАРТА (12 НЕД) ── */}
      {has('heatmap') && Array.isArray(heatmapWorkouts) && heatmapWorkouts.length > 0 && (
        <div style={CARD} data-report-block="heatmap">
          <ActivityHeatmap
            workouts={heatmapWorkouts}
            units={units}
            style={{ marginBottom: 0, padding: 0, border: 'none', background: 'transparent' }}
          />
        </div>
      )}

      {/* ── ВЫВОДЫ ── */}
      {has('insights') && insights.length > 0 && (
        <div style={CARD}>
          <SectionTitle icon="🧠" title="Выводы" hint="что важно в этой тренировке или периоде" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {insights.map((ins, i) => {
              const color = ins.tone === 'good' ? '#22c55e' : ins.tone === 'warn' ? '#f59e0b' : '#60a5fa';
              return (
                <div
                  key={`${ins.id}_${i}`}
                  style={{
                    display: 'flex',
                    gap: 7,
                    padding: '6px 8px',
                    borderRadius: 9,
                    background: `${color}12`,
                    border: `1px solid ${color}33`,
                  }}
                >
                  <span style={{ fontSize: 13, lineHeight: 1.1, flexShrink: 0 }}>{ins.icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color }}>{ins.title}</div>
                    <div style={{ fontSize: 9.5, color: '#fff', opacity: 0.82, lineHeight: 1.35, marginTop: 1 }}>
                      {ins.detail}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── СРАВНЕНИЕ ── */}
      {has('compare') && comparison && !comparison.empty && (
        <div style={CARD}>
          <SectionTitle
            icon="↔"
            title="Сравнение периодов"
            hint={`с ${previousLabel || 'предыдущим равным периодом'}`}
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: compact ? '1fr 1fr' : 'repeat(auto-fit, minmax(92px, 1fr))',
              gap: 6,
            }}
          >
            <DeltaChip label="Тоннаж" tonnage units={units} d={comparison.metrics.tonnage} />
            <DeltaChip label="Подходы" d={comparison.metrics.sets} />
            <DeltaChip label="Повторы" d={comparison.metrics.reps} />
            <DeltaChip label="Тренировки" d={comparison.metrics.sessions} />
            {comparison.metrics.density.previous > 0 && (
              <DeltaChip label={`Плотность, ${unitLabel}/мин`} units={units} kgValues d={comparison.metrics.density} />
            )}
            {comparison.metrics.duration.previous > 0 && (
              <DeltaChip label="Время, мин" d={comparison.metrics.duration} />
            )}
            {comparison.metrics.rir && <DeltaChip label="Средний RIR" d={comparison.metrics.rir} neutral decimals />}
            {comparison.metrics.intensity && (
              <DeltaChip
                label="Интенсивность, %"
                d={comparison.metrics.intensity}
                unit="%"
                neutral
                decimals
                deltaSuffix="п.п."
              />
            )}
            {comparison.metrics.strengthShare && (
              <DeltaChip
                label="Силовые подходы, %"
                d={comparison.metrics.strengthShare}
                unit="%"
                neutral
                decimals
                deltaSuffix="п.п."
              />
            )}
          </div>

          {(() => {
            // Подходов может быть столько же, а работа другой: 20 подходов на 3
            // и 20 на 10 — разные стимулы, и дельта подходов этого не покажет.
            const note = zoneShiftNote(comparison.metrics.strengthShare);
            if (!note) return null;
            return (
              <div style={{ marginTop: 6, fontSize: 9, color: '#fff', opacity: 0.85, lineHeight: 1.45 }}>
                <span style={{ color: ACCENT }}>↪</span> Зона повторов: {note}
              </div>
            );
          })()}

          {(() => {
            // Сводка по всем мышцам периода: сколько выросло, сколько просело
            // и сколько осталось на месте. Без неё видно только топ-8 строк и
            // непонятно, «просело две из десяти» или «просело всё».
            const all = comparison.muscles.filter((m) => m.sets.previous + m.sets.current > 0);
            const grown = all.filter((m) => m.sets.delta > 0).length;
            const fallen = all.filter((m) => m.sets.delta < 0).length;
            const same = all.length - grown - fallen;
            const changed = all.filter((m) => m.sets.delta !== 0);
            const rows = (showUnchanged ? all : changed).slice(
              0,
              compact ? (showUnchanged ? 8 : 4) : showUnchanged ? 14 : 8,
            );
            return (
              <div style={{ marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3 }}>
                  <span style={{ fontSize: 9, color: '#fff', opacity: 0.8 }}>Подходы по мышцам</span>
                  <span title="Мышц с ростом подходов" style={{ fontSize: 9, fontWeight: 800, color: '#22c55e' }}>
                    ▲ {grown}
                  </span>
                  <span title="Мышц с падением подходов" style={{ fontSize: 9, fontWeight: 800, color: '#ef4444' }}>
                    ▼ {fallen}
                  </span>
                  <span title="Мышц с тем же числом подходов" style={{ fontSize: 9, color: '#fff', opacity: 0.6 }}>
                    = {same}
                  </span>
                  {all.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowUnchanged((v) => !v)}
                      style={{
                        marginLeft: 'auto',
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 9,
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: '1px solid rgba(255,255,255,0.14)',
                        background: 'rgba(255,255,255,0.04)',
                        color: '#fff',
                      }}
                    >
                      {showUnchanged ? 'Только изменения' : `Все мышцы (${all.length})`}
                    </button>
                  )}
                </div>
                {rows.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {rows.map((m) => {
                      const flat = m.sets.delta === 0;
                      const color = flat ? 'rgba(255,255,255,0.55)' : m.sets.delta > 0 ? '#22c55e' : '#ef4444';
                      return (
                        <div key={m.muscle} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 2,
                              background: MUSCLE_COLORS[m.muscle] || ACCENT,
                              flexShrink: 0,
                              opacity: flat ? 0.45 : 1,
                            }}
                          />
                          <span
                            style={{
                              flex: 1,
                              color: '#fff',
                              opacity: flat ? 0.7 : 1,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {m.label}
                          </span>
                          <span
                            style={{
                              color: '#fff',
                              opacity: 0.65,
                              fontVariantNumeric: 'tabular-nums',
                              minWidth: 46,
                              textAlign: 'right',
                            }}
                          >
                            {m.sets.previous} → {m.sets.current}
                          </span>
                          <span
                            style={{
                              color,
                              fontWeight: flat ? 600 : 700,
                              fontVariantNumeric: 'tabular-nums',
                              minWidth: 58,
                              textAlign: 'right',
                            }}
                          >
                            {flat ? 'без изменений' : `${m.sets.delta > 0 ? '+' : ''}${m.sets.delta} подх.`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 9, color: '#fff', opacity: 0.6 }}>
                    Ни одна мышца не изменила объём — раскройте список, чтобы увидеть все.
                  </div>
                )}
              </div>
            );
          })()}

          {(() => {
            const all = comparison.patterns.filter((p) => p.sets.previous + p.sets.current > 0);
            const grown = all.filter((p) => p.sets.delta > 0).length;
            const fallen = all.filter((p) => p.sets.delta < 0).length;
            const rows = all.filter((p) => p.sets.delta !== 0).slice(0, compact ? 3 : 5);
            if (all.length === 0) return null;
            return (
              <div style={{ marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3 }}>
                  <span style={{ fontSize: 9, color: '#fff', opacity: 0.8 }}>Подходы по движениям</span>
                  <span title="Движений с ростом подходов" style={{ fontSize: 9, fontWeight: 800, color: '#22c55e' }}>
                    ▲ {grown}
                  </span>
                  <span title="Движений с падением подходов" style={{ fontSize: 9, fontWeight: 800, color: '#ef4444' }}>
                    ▼ {fallen}
                  </span>
                  <span title="Движений с тем же числом подходов" style={{ fontSize: 9, color: '#fff', opacity: 0.6 }}>
                    = {all.length - grown - fallen}
                  </span>
                </div>
                {rows.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {rows.map((p) => {
                      const color = p.sets.delta > 0 ? '#22c55e' : '#ef4444';
                      return (
                        <div key={p.pattern} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 2,
                              background: 'rgba(255,255,255,0.35)',
                              flexShrink: 0,
                            }}
                          />
                          <span
                            style={{
                              flex: 1,
                              color: '#fff',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {p.label}
                          </span>
                          <span
                            style={{
                              color: '#fff',
                              opacity: 0.65,
                              fontVariantNumeric: 'tabular-nums',
                              minWidth: 46,
                              textAlign: 'right',
                            }}
                          >
                            {p.sets.previous} → {p.sets.current}
                          </span>
                          <span
                            style={{
                              color,
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              minWidth: 58,
                              textAlign: 'right',
                            }}
                          >
                            {`${p.sets.delta > 0 ? '+' : ''}${p.sets.delta} подх.`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 9, color: '#fff', opacity: 0.6 }}>Ни одно движение не изменило подходы.</div>
                )}
              </div>
            );
          })()}

          {(() => {
            // Подходы и e1RM вместе: падение тоннажа чаще всего объясняется
            // «стало меньше подходов», а у упражнений со своим весом подходам
            // и вовсе нет замены — e1RM там не считается.
            const rows = comparison.exercises
              .filter((e) => e.e1rm.delta !== 0 || e.sets.delta !== 0)
              .slice(0, compact ? 4 : 6);
            if (rows.length === 0) return null;
            return (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 9, color: '#fff', opacity: 0.8, marginBottom: 3 }}>
                  Упражнения: подходы и e1RM
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {rows.map((e) => {
                    const up = e.e1rm.delta > 0;
                    const setsMoved = e.sets.delta !== 0;
                    return (
                      <div
                        key={e.name}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, flexWrap: 'wrap' }}
                      >
                        <span
                          style={{
                            flex: 1,
                            minWidth: 70,
                            color: '#fff',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {e.name}
                        </span>
                        {setsMoved && (
                          <span
                            title="Подходы: было → стало. У упражнений со своим весом это единственный след в сравнении."
                            style={{
                              color: setsMoved ? (e.sets.delta > 0 ? '#22c55e' : '#ef4444') : '#fff',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            подх {e.sets.previous} → {e.sets.current}
                          </span>
                        )}
                        {e.e1rm.previous > 0 && (
                          <>
                            <span
                              style={{
                                color: '#fff',
                                opacity: 0.65,
                                fontVariantNumeric: 'tabular-nums',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {formatWeight(e.e1rm.previous, units)} → {formatWeight(e.e1rm.current, units)}
                            </span>
                            <span
                              style={{
                                color: up ? '#22c55e' : '#ef4444',
                                fontWeight: 700,
                                fontVariantNumeric: 'tabular-nums',
                                minWidth: 50,
                                textAlign: 'right',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {formatWeightDelta(e.e1rm.delta, units)}
                            </span>
                          </>
                        )}
                        {e.e1rm.previous === 0 && e.e1rm.current > 0 && (
                          <span
                            style={{
                              color: '#60a5fa',
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            e1RM {formatWeight(e.e1rm.current, units)} · новое
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ── ОБЪЁМ ── */}
      {has('volume') &&
        summary.muscles.length > 0 &&
        (() => {
          const totalSets = t.sets > 0 ? t.sets : 1;
          const shareBySets = new Map(summary.muscles.map((m) => [m.muscle, Math.round((m.sets / totalSets) * 100)]));
          return (
            <div style={CARD}>
              <SectionTitle icon="🧱" title="Распределение объёма" hint="тоннаж и подходы, %" />
              <div style={{ fontSize: 8.5, color: '#fff', opacity: 0.65, marginBottom: 2 }}>Тоннаж</div>
              <div style={{ display: 'flex', height: 12, borderRadius: 8, overflow: 'hidden', marginBottom: 5 }}>
                {summary.muscles.map((m) => (
                  <div
                    key={m.muscle}
                    title={`${m.label}: ${m.sharePct}% тоннажа`}
                    style={{ width: `${Math.max(1.5, m.sharePct)}%`, background: m.color }}
                  />
                ))}
              </div>
              <div style={{ fontSize: 8.5, color: '#fff', opacity: 0.65, marginBottom: 2 }}>Подходы</div>
              <div style={{ display: 'flex', height: 12, borderRadius: 8, overflow: 'hidden', marginBottom: 6 }}>
                {summary.muscles.map((m) => (
                  <div
                    key={m.muscle}
                    title={`${m.label}: ${shareBySets.get(m.muscle)}% подходов`}
                    style={{ width: `${Math.max(1.5, shareBySets.get(m.muscle) || 0)}%`, background: m.color }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {summary.muscles.map((m) => (
                  <span
                    key={m.muscle}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 9, color: '#fff' }}
                  >
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: m.color }} />
                    {m.label} <b style={{ color: m.color }}>{m.sharePct}%</b> тонн
                    <span style={{ opacity: 0.55 }}>·</span>{' '}
                    <b style={{ color: m.color }}>{shareBySets.get(m.muscle)}%</b> подх
                  </span>
                ))}
              </div>
              <div style={{ fontSize: 8.5, color: '#fff', opacity: 0.55, marginTop: 4, lineHeight: 1.35 }}>
                Тоннаж переоценивает тяжёлые упражнения; для гипертрофии ориентир — доля подходов.
              </div>
            </div>
          );
        })()}

      {/* ── МЫШЦЫ ── */}
      {has('muscles') && summary.muscles.length > 0 && (
        <div style={CARD}>
          <SectionTitle
            icon="💪"
            title="По мышцам"
            hint={
              perWeek
                ? 'подходы · тоннаж · доля · зона повторов · MEV/MAV/MRV'
                : 'за сессию · зона повторов · ориентиры MEV/MAV/MRV недельные'
            }
          />
          {muscleRows.some((r) => r.lm) && (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
              {(['below_mev', 'optimal', 'approaching_mrv', 'exceeding_mrv'] as const).map((st) => {
                const n = muscleRows.filter((r) => r.lm?.status === st).length;
                if (n === 0) return null;
                const color = VOLUME_STATUS_COLOR[st];
                return (
                  <span
                    key={st}
                    style={{
                      fontSize: 9,
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: `${color}14`,
                      border: `1px solid ${color}38`,
                      color,
                    }}
                  >
                    <b>{n}</b> {VOLUME_STATUS_LABEL[st]}
                  </span>
                );
              })}
              {problemCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyProblems((v) => !v)}
                  style={{
                    marginLeft: 'auto',
                    padding: '2px 9px',
                    borderRadius: 999,
                    fontSize: 9,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${onlyProblems ? 'rgba(245,158,11,0.55)' : 'rgba(255,255,255,0.14)'}`,
                    background: onlyProblems ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.04)',
                    color: onlyProblems ? '#f59e0b' : '#fff',
                  }}
                >
                  {onlyProblems ? 'Показать все' : `Только проблемные (${problemCount})`}
                </button>
              )}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {shownMuscleRows.map(({ m, lm }) => {
              const adv = volumeAdvice(lm, perWeek);
              return (
                <div
                  key={m.muscle}
                  style={{
                    position: 'relative',
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.025)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: `${(m.tonnageKg / maxMuscleTonnage) * 100}%`,
                      background: m.color,
                      opacity: 0.14,
                    }}
                  />
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: m.color, flexShrink: 0 }} />
                    <span
                      style={{
                        flex: 1,
                        color: '#fff',
                        fontWeight: 700,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {m.label}
                    </span>
                    <span
                      style={{ color: '#fff', fontVariantNumeric: 'tabular-nums', minWidth: 44, textAlign: 'right' }}
                    >
                      {m.sets} подх.
                    </span>
                    <span
                      title={`${m.sets} подходов в ${m.sessions} из ${t.sessions} тренировок · ${m.setsPerMuscleSession} подходов за тренировку с этой мышцей`}
                      style={{
                        color: '#fff',
                        opacity: 0.75,
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 36,
                        textAlign: 'right',
                      }}
                    >
                      {m.setsPerMuscleSession}/трен
                    </span>
                    <span
                      style={{
                        color: m.color,
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 58,
                        textAlign: 'right',
                      }}
                    >
                      {fmtTon(m.tonnageKg, units)}
                    </span>
                    <span
                      style={{
                        color: '#fff',
                        opacity: 0.7,
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 40,
                        textAlign: 'right',
                      }}
                    >
                      {m.sharePct}%
                    </span>
                  </div>
                  {lm && (
                    <div style={{ position: 'relative', marginTop: 4 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                          fontSize: 8.5,
                          color: '#fff',
                          opacity: 0.8,
                        }}
                      >
                        <span>
                          {perWeek ? (
                            <>
                              ≈ <b style={{ color: VOLUME_STATUS_COLOR[lm.status] }}>{lm.weeklySets}</b> подх/нед
                            </>
                          ) : (
                            <span title="MEV/MAV/MRV — недельные ориентиры. Объём одной сессии сравним с ними, только если мышца тренируется раз в неделю.">
                              <b style={{ color: VOLUME_STATUS_COLOR[lm.status] }}>{lm.weeklySets}</b> подх за сессию
                            </span>
                          )}
                          {' · '}
                          {VOLUME_STATUS_LABEL[lm.status]}
                          {perWeek && m.frequencyPerWeek > 0 && (
                            <span
                              title="Сколько тренировок в неделю получает эта мышца — частота при той же недельной сумме подходов"
                              style={{ marginLeft: 5 }}
                            >
                              · {m.frequencyPerWeek}×/нед
                            </span>
                          )}
                          {m.weeklyTrendPct != null && m.weeklyTrendPct !== 0 && (
                            <span
                              style={{
                                marginLeft: 5,
                                color: m.weeklyTrendPct > 0 ? '#22c55e' : '#ef4444',
                                fontWeight: 700,
                              }}
                            >
                              {m.weeklyTrendPct > 0 ? '▲' : '▼'} {Math.abs(m.weeklyTrendPct)}%
                            </span>
                          )}
                          {(() => {
                            const z = dominantRepZone(m.repZones);
                            if (!z) return null;
                            return (
                              <span
                                title={`Зона повторов мышцы: ${z.label} — ${z.hint}, ${z.sets} из ${z.total} подходов (${z.pct}%)`}
                                style={{ marginLeft: 5, color: '#a78bfa', fontWeight: 600, whiteSpace: 'nowrap' }}
                              >
                                · {z.label} · {z.pct}%
                              </span>
                            );
                          })()}
                          {adv && (
                            <span
                              title={adv.hint}
                              style={{
                                marginLeft: 5,
                                fontWeight: 800,
                                color: VOLUME_STATUS_COLOR[lm.status],
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {adv.chip}
                            </span>
                          )}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ whiteSpace: 'nowrap' }}>
                            MEV {lm.mev} · MAV {lm.mav} · MRV {lm.mrv}
                          </span>
                          {m.weeklySets.length > 1 && (
                            <span
                              title={`Подходы по неделям: ${m.weeklySets.join(' → ')}`}
                              style={{ display: 'inline-flex' }}
                            >
                              <Sparkline
                                values={m.weeklySets}
                                color={VOLUME_STATUS_COLOR[lm.status]}
                                width={44}
                                height={12}
                              />
                            </span>
                          )}
                        </span>
                      </div>
                      <LandmarkBar sets={lm.weeklySets} mev={lm.mev} mav={lm.mav} mrv={lm.mrv} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── ПЛАН → ФАКТ ── */}
      {has('plan') &&
        planVsActual &&
        !planVsActual.empty &&
        (() => {
          const donePct = planVsActual.setsPct;
          const tone = donePct == null ? '#fff' : donePct >= 95 ? '#22c55e' : donePct >= 75 ? '#f59e0b' : '#ef4444';
          return (
            <div style={CARD}>
              <SectionTitle
                icon="🎯"
                title="План → факт"
                hint={planVsActual.setsPct != null ? `выполнено ${planVsActual.setsPct}% подходов` : 'план и факт'}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 9, marginBottom: 6, color: '#fff' }}>
                <span>
                  План: <b>{planVsActual.plannedSets}</b> подх · {fmtTon(planVsActual.plannedTonnageKg, units)}
                </span>
                <span>
                  Факт: <b style={{ color: tone }}>{planVsActual.actualSets}</b> подх ·{' '}
                  {fmtTon(planVsActual.actualTonnageKg, units)}
                </span>
                {donePct != null && (
                  <span style={{ color: tone, fontWeight: 800 }}>
                    выполнено {donePct}% по подходам
                    {planVsActual.tonnagePct != null ? ` · ${planVsActual.tonnagePct}% по тоннажу` : ''}
                  </span>
                )}
                {planVsActual.skipped.length > 0 && (
                  <span style={{ color: '#ef4444' }}>пропущено: {planVsActual.skipped.join(', ')}</span>
                )}
                {planVsActual.unplanned.length > 0 && (
                  <span style={{ color: '#a78bfa' }}>не по плану: {planVsActual.unplanned.join(', ')}</span>
                )}
              </div>
              {planVsActual.muscles.length > 1 && (
                <div style={{ marginBottom: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ fontSize: 9, color: '#fff', opacity: 0.8, marginBottom: 1 }}>По мышцам</div>
                  {planVsActual.muscles.slice(0, compact ? 5 : 10).map((mm) => {
                    const color =
                      mm.setsDelta === 0 ? 'rgba(255,255,255,0.72)' : mm.setsDelta > 0 ? '#22c55e' : '#ef4444';
                    return (
                      <div key={mm.muscle} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5 }}>
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 2,
                            background: MUSCLE_COLORS[mm.muscle] || ACCENT,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            flex: 1,
                            minWidth: 50,
                            color: '#fff',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {mm.label}
                        </span>
                        <div style={{ flex: 1, minWidth: 40, maxWidth: compact ? 60 : 100 }}>
                          <Bar
                            pct={Math.min(100, mm.setsPct ?? (mm.actualSets > 0 ? 100 : 0))}
                            color={color}
                            height={4}
                          />
                        </div>
                        <span
                          style={{
                            color: '#fff',
                            opacity: 0.8,
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {mm.plannedSets} → {mm.actualSets}
                        </span>
                        <span
                          style={{
                            color,
                            fontWeight: 800,
                            fontVariantNumeric: 'tabular-nums',
                            minWidth: 34,
                            textAlign: 'right',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {mm.setsPct != null ? `${mm.setsPct}%` : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {planVsActual.patterns.length > 1 && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: compact ? '1fr 1fr' : 'repeat(auto-fit, minmax(150px, 1fr))',
                    gap: 4,
                    marginBottom: 6,
                  }}
                >
                  {planVsActual.patterns.slice(0, compact ? 4 : 8).map((p) => {
                    const color =
                      p.setsDelta === 0 ? 'rgba(255,255,255,0.72)' : p.setsDelta > 0 ? '#22c55e' : '#ef4444';
                    return (
                      <div
                        key={p.pattern}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 9,
                          background: 'rgba(255,255,255,0.03)',
                          borderRadius: 7,
                          padding: '3px 6px',
                        }}
                      >
                        <span
                          style={{
                            flex: 1,
                            minWidth: 40,
                            color: '#fff',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {p.label}
                        </span>
                        <span
                          style={{
                            color: '#fff',
                            opacity: 0.7,
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {p.plannedSets} → {p.actualSets}
                        </span>
                        <span
                          style={{ color, fontWeight: 800, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                        >
                          {p.setsPct != null ? `${p.setsPct}%` : 'не по плану'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {planVsActual.rows.map((r) => (
                  <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5 }}>
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 2,
                        background: PLAN_ROW_COLOR[r.status],
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        flex: 1,
                        minWidth: 60,
                        color: '#fff',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r.name}
                    </span>
                    <span style={{ color: PLAN_ROW_COLOR[r.status], fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {PLAN_ROW_LABEL[r.status]}
                    </span>
                    <span
                      style={{ color: '#fff', opacity: 0.82, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                    >
                      {r.plannedSets} → {r.actualSets}
                      {r.setsDelta !== 0 ? ` (${r.setsDelta > 0 ? '+' : ''}${r.setsDelta})` : ''}
                    </span>
                    <span
                      style={{
                        color: '#fff',
                        opacity: 0.7,
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 40,
                        textAlign: 'right',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r.setsPct != null ? `${r.setsPct}%` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

      {/* ── ПЛАН НЕДЕЛИ → ФАКТ ── */}
      {has('weekplan') &&
        weekPlanVsActual &&
        !weekPlanVsActual.empty &&
        (() => {
          const donePct = weekPlanVsActual.setsPct;
          const tone = donePct == null ? '#fff' : donePct >= 95 ? '#22c55e' : donePct >= 60 ? '#60a5fa' : '#f59e0b';
          const left = Math.max(0, weekPlanVsActual.plannedSets - weekPlanVsActual.actualSets);
          return (
            <div style={CARD}>
              <SectionTitle
                icon="📅"
                title="План недели → факт"
                hint={`${weekPlanLabel ? `${weekPlanLabel} · ` : ''}${weekPlanVsActual.plannedDays} дн. плана · ${weekPlanVsActual.actualSessions} трен. в журнале`}
              />
              <div style={{ fontSize: 8.5, color: '#fff', opacity: 0.6, marginBottom: 6, lineHeight: 1.35 }}>
                План — targetSets всех дней микроцикла, факт — записанные подходы этой недели. Неделя идёт, поэтому
                «осталось» — это сколько добрать, а не пропуск.
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 9, marginBottom: 6, color: '#fff' }}>
                <span>
                  План: <b>{weekPlanVsActual.plannedSets}</b> подх
                </span>
                <span>
                  Факт: <b style={{ color: tone }}>{weekPlanVsActual.actualSets}</b> подх
                </span>
                {donePct != null && (
                  <span style={{ color: tone, fontWeight: 800 }}>
                    {donePct >= 100 ? `выполнено ${donePct}%` : `${donePct}% · осталось ${left} подх`}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {weekPlanVsActual.rows.slice(0, compact ? 6 : 14).map((r) => {
                  const pct = r.setsPct;
                  const color = pct == null ? '#a78bfa' : pct >= 95 ? '#22c55e' : pct >= 60 ? '#60a5fa' : '#f59e0b';
                  return (
                    <div key={r.muscle} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5 }}>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 60,
                          color: '#fff',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {r.label}
                      </span>
                      <div style={{ flex: 1, minWidth: 50, maxWidth: compact ? 70 : 110 }}>
                        <Bar pct={Math.min(100, pct ?? (r.actualSets > 0 ? 100 : 0))} color={color} height={4} />
                      </div>
                      <span
                        style={{
                          color: '#fff',
                          opacity: 0.85,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {r.plannedSets} → {r.actualSets}
                      </span>
                      <span
                        style={{
                          color,
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                          minWidth: 38,
                          textAlign: 'right',
                        }}
                      >
                        {pct != null ? `${pct}%` : 'сверх'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

      {/* ── СЛЕДУЮЩАЯ СЕССИЯ ── */}
      {has('next') &&
        (() => {
          const nextPlan = buildNextSessionPlan(summary, compact ? 4 : 6);
          if (nextPlan.length === 0) return null;
          return (
            <div style={CARD}>
              <SectionTitle
                icon="📈"
                title="Следующая сессия"
                hint={`двойная прогрессия: тот же вес и +1 повтор, на верху диапазона — +${formatWeight(2.5, units)}`}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {nextPlan.map((it) => {
                  const deload = it.kind === 'deload';
                  const color = deload ? '#f59e0b' : '#22c55e';
                  return (
                    <div
                      key={it.name}
                      title={localizeMetricText(it.note, units)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 6px',
                        borderRadius: 8,
                        background: deload ? 'rgba(245,158,11,0.10)' : 'rgba(34,197,94,0.07)',
                        fontSize: 9.5,
                      }}
                    >
                      <span
                        style={{
                          flex: 1,
                          minWidth: 60,
                          color: '#fff',
                          fontWeight: 700,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {it.name}
                      </span>
                      <span
                        style={{
                          color: '#fff',
                          opacity: 0.6,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {localizeSetCode(it.from, units)} →
                      </span>
                      <span
                        style={{ color, fontWeight: 800, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                      >
                        {localizeSetCode(it.to, units)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div style={{ fontSize: 8.5, color: '#fff', opacity: 0.6, marginTop: 5, lineHeight: 1.35 }}>
                Цель считается от лучшего подхода периода (по e1RM), а не от максимумов веса и повторов по отдельности.
                Подход с плато получает разгрузку 90%.
              </div>
            </div>
          );
        })()}

      {/* ── УПРАЖНЕНИЯ ── */}
      {has('exercises') && summary.exercises.length > 0 && (
        <div style={CARD}>
          <SectionTitle
            icon="🏋️"
            title="По упражнениям"
            hint="подходы × повторы · тоннаж · лучший вес / e1RM · зона повторов"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {summary.exercises.map((e) => {
              const pvaRow = planVsActual?.rows.find((r) => r.key === normalizeExerciseName(e.name));
              return (
                <div
                  key={`${e.name}_${e.muscle}`}
                  style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: 5 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 60,
                        color: '#fff',
                        fontWeight: 700,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {e.name}
                    </span>
                    <span
                      style={{
                        fontSize: 8,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.06)',
                        color: '#fff',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {e.muscleLabel}
                    </span>
                    <span style={{ color: '#60a5fa', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {e.sets}×{e.avgRepsPerSet}
                    </span>
                    <span
                      style={{
                        color: ACCENT,
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {fmtTon(e.tonnageKg, units)}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginTop: 3,
                      fontSize: 9,
                      color: '#fff',
                      opacity: 0.78,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      title={`Лучший подход по e1RM${e.bestWeight > e.topSetWeight ? `; максимальный вес ${formatWeight(e.bestWeight, units)}` : ''}`}
                    >
                      Лучший{' '}
                      <b style={{ color: '#f59e0b' }}>
                        {e.topSetWeight > 0
                          ? `${formatWeight(e.topSetWeight, units)} × ${e.topSetReps}`
                          : `свой вес × ${e.bestReps}`}
                      </b>
                    </span>
                    <span>
                      e1RM <b style={{ color: '#fff' }}>{e.bestE1RM > 0 ? formatWeight(e.bestE1RM, units) : '—'}</b>
                    </span>
                    {(() => {
                      const dz = dominantRepZone(e.repZones);
                      if (!dz) return null;
                      return (
                        <span
                          title={`Зона повторов упражнения: ${dz.label} — ${dz.hint}, ${dz.sets} из ${dz.total} подходов (${dz.pct}%)`}
                        >
                          зона <b style={{ color: '#a78bfa' }}>{dz.label}</b> · {dz.pct}%
                        </span>
                      );
                    })()}
                    {e.avgIntensityPct != null && (
                      <span title="Средний вес подхода в % от лучшего e1RM упражнения">
                        инт. <b style={{ color: '#fb923c' }}>{e.avgIntensityPct}%</b>
                      </span>
                    )}
                    <span>
                      доля <b style={{ color: '#fff' }}>{e.sharePct}%</b>
                    </span>
                    {e.avgRIR != null && (
                      <span>
                        RIR <b style={{ color: '#fff' }}>{e.avgRIR}</b>
                      </span>
                    )}
                    {e.sessions > 1 && <span>в {e.sessions} трен.</span>}
                    {e.weeklySets.filter((v) => v > 0).length > 1 && (
                      <span
                        title={`Подходы по неделям: ${e.weeklySets.join(' · ')}`}
                        style={{
                          color:
                            e.weeklyTrendPct == null || e.weeklyTrendPct === 0
                              ? '#fff'
                              : e.weeklyTrendPct > 0
                                ? '#22c55e'
                                : '#ef4444',
                          fontWeight: 700,
                        }}
                      >
                        подх {e.weeklySets.slice(-4).join('·')}
                      </span>
                    )}
                    {e.progressPct != null && (
                      <span
                        style={{
                          color: e.progressPct > 0 ? '#22c55e' : e.progressPct < 0 ? '#ef4444' : '#fff',
                          opacity: e.progressPct === 0 ? 0.65 : 1,
                          fontWeight: 700,
                        }}
                      >
                        {`${e.progressPct > 0 ? '▲' : e.progressPct < 0 ? '▼' : '→'} ${Math.abs(e.progressPct)}%`}
                      </span>
                    )}
                    <div style={{ flex: 1, minWidth: 60 }}>
                      <Bar
                        pct={(e.tonnageKg / maxExTonnage) * 100}
                        color={MUSCLE_COLORS[e.muscle] || ACCENT}
                        height={3}
                      />
                    </div>
                    <Sparkline
                      values={e.e1rmSeries}
                      color={e.progressPct != null && e.progressPct < 0 ? '#ef4444' : ACCENT}
                    />
                  </div>
                  {pvaRow && !has('plan') && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 3,
                        fontSize: 9,
                        flexWrap: 'wrap',
                        color: PLAN_ROW_COLOR[pvaRow.status],
                      }}
                    >
                      <span style={{ fontWeight: 800 }}>{PLAN_ROW_LABEL[pvaRow.status]}</span>
                      <span style={{ opacity: 0.92 }}>
                        план {pvaRow.plannedSets} → факт {pvaRow.actualSets}
                        {pvaRow.setsDelta !== 0 && ` (${pvaRow.setsDelta > 0 ? '+' : ''}${pvaRow.setsDelta})`}
                      </span>
                      {pvaRow.plannedTonnageKg > 0 && (
                        <span style={{ opacity: 0.75 }}>
                          тоннаж {fmtTon(pvaRow.plannedTonnageKg, units)} → {fmtTon(pvaRow.actualTonnageKg, units)}
                        </span>
                      )}
                      {pvaRow.setsPct != null && pvaRow.status !== 'done' && (
                        <span style={{ opacity: 0.75 }}>{pvaRow.setsPct}% плана</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── ПОДХОДЫ ── */}
      {has('sets') && (details || []).length > 0 && (
        <div style={CARD}>
          <SectionTitle icon="🧾" title="Все подходы" hint="вес × повторы · RIR/RPE по каждой тренировке" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {(details || []).slice(0, compact ? 3 : showAllSets ? undefined : SETS_LIMIT).map((session) => (
              <div key={session.id}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 9.5, marginBottom: 3 }}>
                  <span style={{ color: '#fff', fontWeight: 800, whiteSpace: 'nowrap' }}>{fmtDate(session.date)}</span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 40,
                      color: '#fff',
                      opacity: 0.75,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {session.split}
                  </span>
                  <span
                    style={{ color: ACCENT, fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                  >
                    {fmtTon(session.tonnageKg, units)}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {session.exercises.map((ex, ei) => (
                    <div
                      key={`${session.id}_${ex.name}_${ei}`}
                      style={{
                        display: 'flex',
                        gap: 6,
                        alignItems: 'baseline',
                        fontSize: 9.5,
                        paddingLeft: 4,
                        borderLeft: `2px solid ${MUSCLE_COLORS[ex.muscle] || 'rgba(255,255,255,0.2)'}`,
                      }}
                    >
                      <span
                        style={{
                          minWidth: 74,
                          maxWidth: 110,
                          color: '#fff',
                          fontWeight: 700,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ex.name}
                      </span>
                      <span style={{ flex: 1, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {ex.sets.map((st, si) => (
                          <span
                            key={si}
                            title={`${st.pct1RM != null ? `${st.pct1RM}% от лучшего e1RM · ` : ''}${st.rirMissing ? 'RIR не записан' : st.rir != null ? `RIR ${st.rir}` : st.rpe != null && st.rpe > 0 ? `RPE ${st.rpe}` : 'RIR не записан'}`}
                            style={{
                              fontSize: 8.5,
                              padding: '1px 5px',
                              borderRadius: 4,
                              background: 'rgba(255,255,255,0.07)',
                              color: '#fff',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {st.weight > 0 ? formatSetReps(st.weight, st.reps, units) : `×${st.reps}`}
                            {st.rir != null && !st.rirMissing && (
                              <b style={{ color: st.rir <= 0 ? '#ef4444' : st.rir <= 2 ? '#f59e0b' : '#22c55e' }}>
                                {' '}
                                @{st.rir}
                              </b>
                            )}
                            {st.rir == null && st.rpe != null && st.rpe > 0 && (
                              <b style={{ color: '#60a5fa' }}> @{st.rpe}RPE</b>
                            )}
                            {st.pct1RM != null && <span style={{ opacity: 0.55 }}> ·{st.pct1RM}%</span>}
                          </span>
                        ))}
                      </span>
                      <span style={{ color: '#f59e0b', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        e1RM {ex.bestE1RM > 0 ? formatWeight(ex.bestE1RM, units) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {(details || []).length > (compact ? 3 : SETS_LIMIT) && (
            <div
              style={{
                marginTop: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                fontSize: 9,
                color: '#fff',
                opacity: 0.8,
              }}
            >
              <span>
                Показаны {compact ? 3 : showAllSets ? details!.length : SETS_LIMIT} из {details?.length} тренировок.
              </span>
              {!compact && (
                <button
                  type="button"
                  onClick={() => setShowAllSets((v) => !v)}
                  style={{
                    marginLeft: 'auto',
                    padding: '2px 9px',
                    borderRadius: 999,
                    fontSize: 9,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: '1px solid rgba(255,255,255,0.14)',
                    background: 'rgba(255,255,255,0.04)',
                    color: '#fff',
                  }}
                >
                  {showAllSets ? 'Свернуть' : `Показать все (${details?.length})`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── ДВИЖЕНИЯ ── */}
      {has('movement') && summary.patterns.length > 0 && (
        <div style={CARD}>
          <SectionTitle
            icon="🔀"
            title="Движения (паттерны)"
            hint="КПШ · подходы · тоннаж · доля подходов · сила, зона повторов и тренд по неделям"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {summary.patterns.map((p) => (
              <div key={p.pattern} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: 3 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                  <span
                    style={{
                      flex: 1,
                      color: '#fff',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {p.label}
                  </span>
                  <span
                    style={{
                      color: '#fff',
                      opacity: 0.7,
                      fontVariantNumeric: 'tabular-nums',
                      minWidth: 62,
                      textAlign: 'right',
                    }}
                  >
                    КПШ {p.reps}
                  </span>
                  <span
                    style={{ color: '#60a5fa', fontVariantNumeric: 'tabular-nums', minWidth: 44, textAlign: 'right' }}
                  >
                    {p.sets} подх.
                  </span>
                  <span
                    style={{
                      color: ACCENT,
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      minWidth: 62,
                      textAlign: 'right',
                    }}
                  >
                    {fmtTon(p.tonnageKg, units)}
                  </span>
                  <span
                    title={`Доля подходов ${p.setsSharePct}% · доля тоннажа ${p.sharePct}%`}
                    style={{
                      color: '#fff',
                      opacity: 0.7,
                      fontVariantNumeric: 'tabular-nums',
                      minWidth: 40,
                      textAlign: 'right',
                    }}
                  >
                    {p.setsSharePct}%
                  </span>
                  {p.weeklyTrendPct != null && p.weeklyTrendPct !== 0 && (
                    <span
                      title={`Подходы по неделям${p.weeklySets.length > 12 ? ' (последние 12)' : ''}: ${p.weeklySets.slice(-12).join(' · ')}`}
                      style={{
                        color: p.weeklyTrendPct > 0 ? '#22c55e' : '#ef4444',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        minWidth: 44,
                        textAlign: 'right',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.weeklyTrendPct > 0 ? '▲' : '▼'} {Math.abs(p.weeklyTrendPct)}%
                    </span>
                  )}
                  {p.weeklySets.filter((x) => x > 0).length >= 3 && (
                    <Sparkline
                      values={p.weeklySets.slice(-12)}
                      color={p.weeklyTrendPct != null && p.weeklyTrendPct < 0 ? '#ef4444' : ACCENT}
                      width={34}
                      height={12}
                    />
                  )}
                </div>
                {(p.bestE1RM > 0 || p.e1rmTrendPct != null || dominantRepZone(p.repZones)) && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginTop: 1,
                      fontSize: 8.5,
                      color: '#fff',
                      opacity: 0.75,
                      flexWrap: 'wrap',
                    }}
                  >
                    {p.bestE1RM > 0 && (
                      <span
                        title={
                          p.bestExercise ? `Лучший e1RM движения сделан в «${p.bestExercise}»` : 'Лучший e1RM движения'
                        }
                      >
                        сила <b style={{ color: '#f59e0b' }}>e1RM {formatWeight(p.bestE1RM, units)}</b>
                        {p.bestExercise ? ` · ${p.bestExercise}` : ''}
                      </span>
                    )}
                    {p.e1rmTrendPct != null && p.e1rmTrendPct !== 0 && (
                      <span style={{ color: p.e1rmTrendPct > 0 ? '#22c55e' : '#ef4444', fontWeight: 700, opacity: 1 }}>
                        {p.e1rmTrendPct > 0 ? '▲' : '▼'} {Math.abs(p.e1rmTrendPct)}% к первой неделе
                      </span>
                    )}
                    {(() => {
                      const dz = dominantRepZone(p.repZones);
                      if (!dz) return null;
                      return (
                        <span
                          title={`Зона повторений движения: ${dz.label} — ${dz.hint}, ${dz.sets} из ${dz.total} подходов (${dz.pct}%)`}
                        >
                          повторы <b style={{ color: '#a78bfa' }}>{dz.label}</b> · {dz.pct}%
                        </span>
                      );
                    })()}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── ТРЕНИРОВКИ ── */}
      {has('sessions') && summary.sessions.length > 0 && (
        <div style={CARD}>
          <SectionTitle
            icon="📅"
            title={summary.workouts > 1 ? 'По тренировкам' : 'Тренировка'}
            hint="подходы · повторы · тоннаж · плотность"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {summary.sessions
              .slice()
              .reverse()
              .map((s) => (
                <div key={s.id} style={{ padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                    <span style={{ color: '#fff', fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtDate(s.date)}</span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 50,
                        color: '#fff',
                        opacity: 0.88,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {s.split}
                    </span>
                    <span
                      style={{
                        color: ACCENT,
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {fmtTon(s.tonnageKg, units)}
                    </span>
                    {s.prs > 0 && (
                      <span title="Рекорды" style={{ color: '#f59e0b' }}>
                        🏆{s.prs}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      marginTop: 2,
                      fontSize: 9,
                      color: '#fff',
                      opacity: 0.72,
                      flexWrap: 'wrap',
                    }}
                  >
                    {s.weekNumber != null && <span style={{ opacity: 1, color: '#a78bfa' }}>нед. {s.weekNumber}</span>}
                    <span>{s.sets} подх.</span>
                    <span>{s.reps} повт.</span>
                    <span>{s.exercises} упр.</span>
                    {s.durationMin > 0 && <span>{s.durationMin} мин</span>}
                    {s.density > 0 && (
                      <span style={{ color: '#22d3ee', opacity: 1 }}>{fmtDensity(s.density, units)}</span>
                    )}
                  </div>
                </div>
              ))}
          </div>
          {summary.weeks.length > 1 &&
            (() => {
              const weeks = summary.weeks.slice(-10);
              const maxWeekReps = Math.max(1, ...weeks.map((w) => w.reps));
              /** Подходы недели по зонам: тот же объём, но другая работа. */
              const zoneSegs = (w: (typeof weeks)[number]) => {
                const z = w.repZones;
                const total = (z?.strength || 0) + (z?.hypertrophy || 0) + (z?.endurance || 0);
                if (total <= 0) return [];
                return ZONE_ROWS.map((r) => ({
                  ...r,
                  sets: z[r.key],
                  pct: Math.round((z[r.key] / total) * 100),
                })).filter((r) => r.sets > 0);
              };
              return (
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 9, color: '#fff', opacity: 0.8 }}>По неделям</span>
                    <span style={{ fontSize: 8.5, color: ACCENT }}>● тоннаж</span>
                    <span style={{ fontSize: 8.5, color: '#60a5fa' }}>● КПШ</span>
                    <span
                      style={{ fontSize: 8.5, color: '#fff', opacity: 0.55 }}
                      title="подходы недели по зонам повторов"
                    >
                      ● зоны
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 44 }}>
                    {weeks.map((w, i) => {
                      const segs = zoneSegs(w);
                      const zoneTitle =
                        segs.length > 0
                          ? ` · зоны: ${segs.map((s) => `${s.label} ${s.sets} (${s.pct}%)`).join(', ')}`
                          : '';
                      return (
                        <div
                          key={`${w.label}_${i}`}
                          style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
                          title={`${w.label}: ${fmtTon(w.tonnageKg, units)} · КПШ ${w.reps} · ${w.sessions} трен.${w.densityKgPerMin > 0 ? ` · ${fmtDensity(w.densityKgPerMin, units)}` : ''}${zoneTitle}`}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 1, width: '100%', height: 32 }}>
                            <div
                              style={{
                                flex: 1,
                                height: Math.max(3, (w.tonnageKg / maxWeekTonnage) * 32),
                                background: 'linear-gradient(180deg, rgba(0,230,138,0.9), rgba(0,230,138,0.35))',
                                borderRadius: 3,
                              }}
                            />
                            <div
                              style={{
                                flex: 1,
                                height: Math.max(3, (w.reps / maxWeekReps) * 32),
                                background: 'linear-gradient(180deg, rgba(96,165,250,0.9), rgba(96,165,250,0.35))',
                                borderRadius: 3,
                              }}
                            />
                          </div>
                          {/* Полоса зон под столбиками: сразу видно, стала ли неделя «легче». */}
                          <div
                            style={{
                              display: 'flex',
                              width: '100%',
                              height: 4,
                              borderRadius: 2,
                              overflow: 'hidden',
                              background: 'rgba(255,255,255,0.06)',
                            }}
                          >
                            {segs.map((s) => (
                              <div key={s.key} style={{ width: `${Math.max(3, s.pct)}%`, background: s.color }} />
                            ))}
                          </div>
                          <span style={{ fontSize: 7, color: '#fff', opacity: 0.65, whiteSpace: 'nowrap' }}>
                            {w.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
        </div>
      )}

      {/* ── РЕКОРДЫ ── */}
      {has('prs') && summary.prs.length > 0 && (
        <div style={CARD}>
          <SectionTitle icon="🏆" title="Рекорды периода" hint="рост расчётного 1RM" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {summary.prs.map((p, i) => (
              <div
                key={`${p.exercise}_${p.date}_${i}`}
                style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}
              >
                <span
                  style={{ flex: 1, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {p.exercise}
                </span>
                <span style={{ color: '#fff', opacity: 0.8, fontVariantNumeric: 'tabular-nums' }}>
                  {formatWeight(p.weight, units)}×{p.reps}
                </span>
                <span
                  style={{
                    color: '#f59e0b',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    minWidth: 64,
                    textAlign: 'right',
                  }}
                >
                  e1RM {p.e1rm > 0 ? formatWeight(p.e1rm, units) : '—'}
                </span>
                {p.deltaPct != null && (
                  <span style={{ color: ACCENT, minWidth: 44, textAlign: 'right' }}>
                    {p.deltaPct > 0 && p.deltaPct < 0.1 ? '+<0.1%' : `+${p.deltaPct}%`}
                  </span>
                )}
                <span style={{ color: '#fff', opacity: 0.6, minWidth: 58, textAlign: 'right' }}>{fmtDate(p.date)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

/* ─── Полный отчёт с выбором блоков ─── */
export const WorkoutSummaryReport: React.FC<{
  workouts: WorkoutLog[];
  title?: string;
  subtitle?: string;
  blocks?: ReportBlockId[];
  onBlocksChange?: (next: ReportBlockId[]) => void;
  storageKey?: string;
  defaultBlocks?: ReportBlockId[];
  compact?: boolean;
  showSelector?: boolean;
  /** Уровень спортсмена — для ориентиров MEV/MAV/MRV. */
  level?: string;
  /** Тренировки предыдущего равного периода — для блока «Сравнение». */
  previousWorkouts?: WorkoutLog[];
  /** Как назвать предыдущий период: «прошлой неделей», «прошлым месяцем». */
  previousLabel?: string;
  /** История до периода — база для рекордов (чтобы одиночная тренировка знала прошлые e1RM). */
  baselineWorkouts?: WorkoutLog[];
  /** План этих тренировок (targetSets из плеера) — для строк «план → факт». */
  plan?: PlannedExerciseInput[] | null;
  /** План недели (микроцикл) — для блока «План недели → факт». */
  weekPlan?: WeekPlanDayInput[] | null;
  /** Подпись недели, за которую взят план: «03.11–09.11». */
  weekPlanLabel?: string;
  /** Блоки, которые экран показывает отдельно (в плеере — своя «Следующая сессия»). */
  hide?: ReportBlockId[];
}> = ({
  workouts,
  title,
  subtitle,
  blocks,
  onBlocksChange,
  storageKey,
  defaultBlocks,
  compact,
  showSelector = true,
  level,
  previousWorkouts,
  previousLabel,
  baselineWorkouts,
  plan,
  weekPlan,
  weekPlanLabel,
  hide,
}) => {
  const units = getProfileUnits();
  const [localBlocks, setLocalBlocks] = React.useState<ReportBlockId[]>(() =>
    readReportBlocks(storageKey, defaultBlocks),
  );
  const selected = blocks ?? localBlocks;
  // Скрытые блоки не рисуем, даже если они остались в localStorage: иначе
  // плеер показал бы свою «Следующую сессию» дважды.
  const shown = React.useMemo(() => selected.filter((id) => !(hide || []).includes(id)), [selected, hide]);
  const setSelected = (next: ReportBlockId[]) => {
    if (blocks == null) setLocalBlocks(next);
    onBlocksChange?.(next);
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };
  const summary = React.useMemo(() => buildWorkoutSummary(workouts, baselineWorkouts), [workouts, baselineWorkouts]);
  // Тепловая карта показывает последние 12 недель по всей доступной истории:
  // база периода + выбранные тренировки, без дублей по id.
  const heatmapWorkouts = React.useMemo<WorkoutLog[]>(() => {
    const out: WorkoutLog[] = [];
    const seen = new Set<string>();
    const push = (list: WorkoutLog[] | undefined) => {
      for (const w of Array.isArray(list) ? list : []) {
        if (!w || typeof w !== 'object') continue;
        const id = String((w as { id?: unknown }).id ?? '');
        if (id) {
          if (seen.has(id)) continue;
          seen.add(id);
        }
        out.push(w);
      }
    };
    push(baselineWorkouts);
    push(workouts);
    return out;
  }, [baselineWorkouts, workouts]);
  const details = React.useMemo(
    () => (selected.includes('sets') ? buildSetDetails(workouts) : []),
    [workouts, selected],
  );
  // Сравнение считаем всегда, когда есть прошлый период: от него зависит не
  // только блок «Сравнение», но и вывод про разгрузку в «Выводах».
  const comparison = React.useMemo(() => {
    const list = (Array.isArray(previousWorkouts) ? previousWorkouts : []).filter(Boolean);
    if (list.length === 0) return null;
    return compareWorkoutSummaries(summary, buildWorkoutSummary(list));
  }, [summary, previousWorkouts]);

  // План недели сверяем по подходам из журнала: план — targetSets всех дней,
  // факт — записанные подходы. Считает родитель, отчёт только показывает.
  const weekPlanVsActual = React.useMemo<WeekPlanVsActual | null>(
    () => (Array.isArray(weekPlan) && weekPlan.length > 0 ? compareWeekPlanVsActual(weekPlan, workouts) : null),
    [weekPlan, workouts],
  );

  // Честный выбор блоков: у блока, данных для которого на этом экране нет,
  // пишем это прямо в списке, а не оставляем мёртвую галочку.
  const blockHints = React.useMemo<Partial<Record<ReportBlockId, string>>>(() => {
    const h: Partial<Record<ReportBlockId, string>> = {};
    if (!weekPlanVsActual || weekPlanVsActual.empty) h.weekplan = 'нет плана недели';
    if (!(Array.isArray(plan) && plan.length > 0)) h.plan = 'только из плеера';
    if (!comparison || comparison.empty) h.compare = 'нет прошлого периода';
    if (!summary.exercises.some((e) => e.bestReps > 0)) h.next = 'нет записанных повторов';
    return h;
  }, [weekPlanVsActual, plan, comparison, summary]);

  // Блок, который физически не может получить данные на этом экране, гасим в
  // выборе: «План → факт» берёт targetSets только из плеера.
  const blockDisabled = React.useMemo<ReportBlockId[]>(() => {
    const out: ReportBlockId[] = [];
    if (!(Array.isArray(plan) && plan.length > 0)) out.push('plan');
    if (!(Array.isArray(weekPlan) && weekPlan.length > 0)) out.push('weekplan');
    return out;
  }, [plan, weekPlan]);

  return (
    <div className="workout-summary-report" style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      <div
        style={{
          ...CARD,
          background: 'linear-gradient(135deg, rgba(0,230,138,0.14), rgba(96,165,250,0.08))',
          border: '1px solid rgba(0,230,138,0.22)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>{title || 'Сводный отчёт по тренировке'}</div>
            <div style={{ fontSize: 10, color: '#fff', opacity: 0.9, marginTop: 2 }}>
              {subtitle || formatSummaryPeriod(summary)}
              {summary.workouts > 0 && (
                <>
                  {' '}
                  · {summary.workouts} трен. · {fmtTon(summary.totals.tonnageKg, units)} · {fmtInt(summary.totals.sets)}{' '}
                  подходов
                </>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {level && (
              <span
                style={{
                  fontSize: 9,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: 'rgba(96,165,250,0.12)',
                  border: '1px solid rgba(96,165,250,0.25)',
                  color: '#60a5fa',
                }}
              >
                {LEVEL_RU[level] || level}
              </span>
            )}
            <span
              style={{
                fontSize: 9,
                padding: '3px 8px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#fff',
              }}
            >
              {summary.totals.uniqueExercises} упр.
            </span>
            <span
              style={{
                fontSize: 9,
                padding: '3px 8px',
                borderRadius: 999,
                background: 'rgba(245,158,11,0.12)',
                border: '1px solid rgba(245,158,11,0.25)',
                color: '#f59e0b',
              }}
            >
              🏆 {summary.totals.prs}
            </span>
          </div>
        </div>
        {showSelector && (
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <ReportBlockPicker
              value={selected}
              onChange={setSelected}
              compact={compact}
              hints={blockHints}
              hide={hide}
              disabled={blockDisabled}
            />
          </div>
        )}
      </div>
      <WorkoutSummaryBody
        summary={summary}
        blocks={shown}
        compact={compact}
        level={level}
        details={details}
        comparison={comparison}
        previousLabel={previousLabel}
        plan={plan}
        weekPlanVsActual={weekPlanVsActual}
        weekPlanLabel={weekPlanLabel}
        heatmapWorkouts={heatmapWorkouts}
      />
    </div>
  );
};

export default WorkoutSummaryReport;
