/**
 * StrengthLogProgressCard.tsx — прогресс по журналу сессий ТА/стронга (волна 8).
 * Переиспользует buildLogProgress (sessionLogAnalytics/cycleReport/sessionSummary/Эпли);
 * данные только из локального he_ss_session_log_v1; kit-контролы, без hostile-API.
 * Волна 21: отображение пропусков (skipped) в неделях/сессиях/лифтах (B-3 UI),
 * advisory-подсказки прогрессии аксессуаров (F-10) и SVG-спарклайны e1RM/веса по лифтам (F-11).
 * F-5: блок event-units — записи/PR ивентов в собственных единицах (дистанция/время/вес
 * снаряда) и цели ивентов (localStorage he_ss_event_goals_v1); не смешиваются с силовым
 * тоннажем/e1RM.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  formatSessionAnalyticsText,
  loadSessionLog,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  buildLogProgress,
  formatLogProgressText,
} from '../../../engines/strength-sport/strength-sport-log-progress.engine';
import {
  evaluateEventGoals,
  eventGoalStorageKey,
  formatEventUnitPrText,
  formatEventUnitRecordText,
  isEventExercise,
  loadEventGoals,
  removeEventGoal,
  saveEventGoal,
  type EventUnitGoal,
  type EventUnitGoalResult,
} from '../../../engines/strength-sport/strength-sport-event-units.engine';
import {
  suggestAccessoryProgression,
  type AccessoryProgressionHint,
} from '../../../engines/strength-sport/strength-sport-progression-suggest.engine';
import {
  buildSparkline,
  sparklineAriaLabel,
  type SparklineResult,
} from '../../../engines/strength-sport/strength-sport-sparkline.engine';
import {
  exportLogProgressCsv,
  printLogProgressHtml,
  type LogProgressPrintOutcome,
} from '../../../engines/strength-sport/strength-sport-log-export.engine';
import { ACCENT, Badge, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';
import { sessionTagRu } from '../../../engines/strength-sport/strength-sport-labels';
import {
  exportSessionLogCsv,
  exportSessionLogJson,
  importSessionLogJson,
} from '../../../engines/strength-sport/strength-sport-log-io.engine';
import { ruCount, RU_ENTRIES } from '../../../engines/ru-plural';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';

const SESSION_TAG_EN: Record<string, string> = {
  snatch_day: 'Snatch',
  clean_day: 'Clean & Jerk',
  strength_day: 'Strength',
  technique_day: 'Technique',
  pull_day: 'Pulls',
  accessory_day: 'Accessory',
  overhead_day: 'Press',
  deadlift_day: 'Deadlift',
  event_day: 'Events',
  squat_day: 'Squat',
  oly_day: 'Olympic',
  cond_day: 'Conditioning',
  mock_meet: 'Mock meet',
  jerk_day: 'Clean & Jerk',
};

/** Подсказка disabled-кнопок экспорта, когда журнал пуст (нет факта для отчёта). */
const LOG_PROGRESS_EMPTY_HINT = 'Журнал пуст — нет факта для отчёта';

/** Подсказка disabled-кнопок истории, когда журнал на устройстве пуст. */
const HISTORY_EMPTY_HINT = 'Журнал пуст — нечего экспортировать';

/** Максимум строк в компактном списке advisory-подсказок аксессуаров (F-10). */
const MAX_VISIBLE_HINTS = 5;

/** Максимум спарклайнов e1RM/веса в списке лифтов (F-11); остальные лифты идут без графика. */
const MAX_LIFT_SPARKLINES = 8;

/** Геометрия inline-спарклайна (синхронна с buildSparkline и viewBox SVG). */
const SPARK_WIDTH = 64;
const SPARK_HEIGHT = 20;
const SPARK_PAD = 2;

/** Неотрицательное конечное число из отчёта (undefined/NaN/≤0 → 0); старые отчёты без поля — 0. */
function positiveCount(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Конечное число из отчёта или «—» (null/undefined/NaN не печатаем как 0). */
function numOrDash(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : '—';
}

/** Adherence из отчёта или «—». */
function adherenceText(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${v}%` : '—';
}

/** Компактная «план/факт» по неделе лифта; пусто, если движок не отдал новые поля. */
function weekPlanFactText(w: any, L: (ru: string, en: string) => string): string {
  if (!w || !('plannedSets' in w || 'adherencePct' in w || 'doneTonnageKg' in w)) return '';
  const plannedRaw = w.plannedSets;
  const hasPlan = typeof plannedRaw === 'number' && Number.isFinite(plannedRaw) && plannedRaw > 0;
  const planTxt = hasPlan ? String(plannedRaw) : '—';
  return L(
    ` · план ${planTxt} / факт ${numOrDash(w.attempts)} · adherence ${adherenceText(w.adherencePct)}`,
    ` · plan ${planTxt} / actual ${numOrDash(w.attempts)} · adherence ${adherenceText(w.adherencePct)}`,
  );
}

/** Строка плана по лифту: «план N сетов / T кг · факт K сетов / F кг · adherence P%» (+ пропуски). */
function liftPlanFactText(
  l: {
    plannedSets?: number | null;
    plannedTonnageKg?: number | null;
    attempts?: number | null;
    doneTonnageKg?: number | null;
    adherencePct?: number | null;
    skipped?: number | null;
  },
  L: (ru: string, en: string) => string,
): string {
  const hasPlan = typeof l.plannedSets === 'number' && Number.isFinite(l.plannedSets) && l.plannedSets > 0;
  const planSets = hasPlan ? String(l.plannedSets) : '—';
  const planTonnage = hasPlan ? numOrDash(l.plannedTonnageKg) : '—';
  const skipped = positiveCount(l.skipped);
  return L(
    `план ${planSets} сетов / ${planTonnage} кг · факт ${numOrDash(l.attempts)} сетов / ${numOrDash(l.doneTonnageKg)} кг · adherence ${adherenceText(l.adherencePct)}${skipped > 0 ? ` · пропущено ${skipped}` : ''}`,
    `plan ${planSets} sets / ${planTonnage} kg · actual ${numOrDash(l.attempts)} sets / ${numOrDash(l.doneTonnageKg)} kg · adherence ${adherenceText(l.adherencePct)}${skipped > 0 ? ` · skipped ${skipped}` : ''}`,
  );
}

interface LiftSparklineSeries {
  values: Array<number | null>;
  metric: 'e1rm' | 'weight';
}

interface LiftSparklineModel {
  result: SparklineResult;
  metric: 'e1rm' | 'weight';
  from: number;
  to: number;
  ariaLabel: string;
}

/**
 * Ряд для спарклайна лифта (F-11). Приоритет метрик: недельный e1RM (`bestE1rmKg > 0`),
 * если по нему ≥2 недель с данными; иначе — лучший вес (`bestWeightKg > 0`), тоже ≥2 недели.
 * X-шкала — по номерам недель `byWeek[].week`: массив строится от первой до последней
 * недели с выбранной метрикой (пропущенные недели внутри диапазона остаются null-дырками),
 * крайние пустые недели обрезаются, чтобы график занимал всю ширину. Нет ≥2 точек → null.
 */
function liftSparklineSeries(l: { byWeek?: unknown } | null | undefined): LiftSparklineSeries | null {
  const rows = Array.isArray(l?.byWeek) ? ((l as { byWeek?: unknown[] }).byWeek as unknown[]) : [];
  if (!rows.length) return null;
  const cells: Array<{ week: number; e1rm: number; weight: number }> = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const week = Number((r as { week?: unknown }).week);
    if (!Number.isFinite(week) || !Number.isInteger(week) || week < 1) continue;
    const e1 = Number((r as { bestE1rmKg?: unknown }).bestE1rmKg);
    const bw = Number((r as { bestWeightKg?: unknown }).bestWeightKg);
    cells.push({
      week,
      e1rm: Number.isFinite(e1) && e1 > 0 ? e1 : 0,
      weight: Number.isFinite(bw) && bw > 0 ? bw : 0,
    });
  }
  if (cells.length < 2) return null;
  const byWeek = new Map<number, { e1rm: number; weight: number }>();
  for (const c of cells) byWeek.set(c.week, { e1rm: c.e1rm, weight: c.weight });
  const buildSeries = (metric: 'e1rm' | 'weight'): Array<number | null> | null => {
    const weeks = Array.from(byWeek.entries())
      .filter(([, cell]) => cell[metric] > 0)
      .map(([week]) => week);
    if (weeks.length < 2) return null;
    const minWeek = Math.min(...weeks);
    const maxWeek = Math.max(...weeks);
    const span = maxWeek - minWeek + 1;
    // Защита от разреженных/экстремальных номеров недель (обычный план — единицы недель).
    if (!(span > 0) || span > 520) return null;
    const out: Array<number | null> = new Array(span).fill(null);
    for (let i = 0; i < span; i++) {
      const cell = byWeek.get(minWeek + i);
      const v = cell ? cell[metric] : 0;
      out[i] = v > 0 ? v : null;
    }
    return out;
  };
  const e1rmSeries = buildSeries('e1rm');
  if (e1rmSeries) return { values: e1rmSeries, metric: 'e1rm' };
  const weightSeries = buildSeries('weight');
  if (weightSeries) return { values: weightSeries, metric: 'weight' };
  return null;
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

const entryStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  background: 'var(--surface-2, #181d26)',
};

const lineStyle: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
};

const subHeadingStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.3,
};

const badgeStyle: React.CSSProperties = {
  fontSize: 10,
  padding: '3px 8px',
  lineHeight: 1.3,
};

/** Kit-инпут цели ивента (F-5): 44px, decimal-ввод, без native-number спиннеров. */
const eventGoalInputStyle: React.CSSProperties = {
  ...INPUT,
  minHeight: 44,
  padding: '10px 12px',
  width: 96,
  boxSizing: 'border-box',
  textAlign: 'center',
  fontVariantNumeric: 'tabular-nums',
};

function parseGoalInput(raw: string): number | undefined {
  const s = String(raw ?? '')
    .replace(',', '.')
    .trim();
  if (s === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export interface StrengthLogProgressCardProps {
  plan: StrengthSportPlan | null | undefined;
  /** Явные логи (тесты/родитель); undefined → читает loadSessionLog() и обновляет по кнопке. */
  logs?: SSessionSetLog[];
  /** Вызывается по «🔄 Обновить» — родитель перечитывает controlled logs (sessionLogs). */
  onRefresh?: () => void;
  onOpenRunner?: () => void;
  defaultOpen?: boolean;
}

export const StrengthLogProgressCard: React.FC<StrengthLogProgressCardProps> = ({
  plan,
  logs,
  onRefresh,
  onOpenRunner,
  defaultOpen = false,
}) => {
  const { L } = useSsT();
  const [tick, setTick] = React.useState(0);
  const [copyStatus, setCopyStatus] = React.useState<{ ok: boolean; label: 'report' | 'analytics' } | null>(null);
  const copySeqRef = React.useRef(0);
  const [exportStatus, setExportStatus] = React.useState<
    { ok: boolean; kind: 'csv' } | { ok: boolean; kind: 'print'; outcome: LogProgressPrintOutcome } | null
  >(null);
  const exportSeqRef = React.useRef(0);
  const [historyStatus, setHistoryStatus] = React.useState<{
    ok: boolean;
    text: string;
    details: string[];
  } | null>(null);
  const historySeqRef = React.useRef(0);
  const [importOpen, setImportOpen] = React.useState(false);
  const [importText, setImportText] = React.useState('');
  const resolvedLogs = React.useMemo<SSessionSetLog[]>(() => {
    if (logs !== undefined) return logs;
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
  }, [logs, tick]);
  // История экспортируется/импортируется из локального журнала на устройстве целиком (все планы),
  // а не только из controlled logs prop; пересчёт по tick/обновлению props.
  const historyCount = React.useMemo(() => {
    try {
      return loadSessionLog().length;
    } catch {
      return 0;
    }
  }, [logs, tick]);

  const report = React.useMemo(() => buildLogProgress(plan ?? null, resolvedLogs), [plan, resolvedLogs]);
  const analytics = report?.analytics;
  const hasLogs = !!(report && report.hasLogs);

  // F-5: ивенты в собственных единицах + цели (localStorage he_ss_event_goals_v1).
  const planIdForKey = String(plan?.id ?? '');
  const [goalsTick, setGoalsTick] = React.useState(0);
  const [goalExId, setGoalExId] = React.useState('');
  const [goalDist, setGoalDist] = React.useState('');
  const [goalTime, setGoalTime] = React.useState('');
  const [goalWeight, setGoalWeight] = React.useState('');
  const [goalStatus, setGoalStatus] = React.useState<{ ok: boolean; text: string } | null>(null);
  const goalsMap = React.useMemo(() => loadEventGoals(), [planIdForKey, tick, goalsTick]);
  const eventRecords = report?.eventRecords ?? [];
  const eventPrEvents = report?.eventPrEvents ?? [];
  const eventExercises = React.useMemo(() => {
    const map = new Map<string, string>();
    const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
    for (const wk of weeks) {
      for (const sess of Array.isArray(wk?.sessions) ? wk.sessions : []) {
        for (const ex of Array.isArray(sess?.exercises) ? sess.exercises : []) {
          if (!ex || typeof ex !== 'object' || !isEventExercise(ex)) continue;
          const id = String(ex.id ?? '');
          if (!id || map.has(id)) continue;
          map.set(id, String(ex.name ?? '').trim() || id);
        }
      }
    }
    for (const r of eventRecords) {
      if (r.exerciseId && !map.has(r.exerciseId)) map.set(r.exerciseId, r.exerciseName || r.exerciseId);
    }
    for (const p of eventPrEvents) {
      if (p.exerciseId && !map.has(p.exerciseId)) map.set(p.exerciseId, p.exerciseName || p.exerciseId);
    }
    if (planIdForKey) {
      const prefix = eventGoalStorageKey(planIdForKey, '');
      for (const [key, goal] of Object.entries(goalsMap)) {
        if (!key.startsWith(prefix)) continue;
        if (goal.exerciseId && !map.has(goal.exerciseId)) map.set(goal.exerciseId, goal.exerciseId);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.id.localeCompare(b.id));
  }, [plan, eventRecords, eventPrEvents, goalsMap, planIdForKey]);
  const goalResults = React.useMemo<EventUnitGoalResult[]>(
    () => (planIdForKey ? evaluateEventGoals(goalsMap, resolvedLogs, planIdForKey) : []),
    [goalsMap, resolvedLogs, planIdForKey],
  );
  const selectedGoal: EventUnitGoal | undefined =
    planIdForKey && goalExId ? goalsMap[eventGoalStorageKey(planIdForKey, goalExId)] : undefined;
  const goalExerciseName = (exId: string): string => eventExercises.find((e) => e.id === exId)?.name || exId;
  const showEventUnits =
    eventRecords.length > 0 || eventPrEvents.length > 0 || goalResults.length > 0 || eventExercises.length > 0;

  React.useEffect(() => {
    setGoalExId('');
    setGoalDist('');
    setGoalTime('');
    setGoalWeight('');
    setGoalStatus(null);
  }, [planIdForKey]);

  const selectGoalExercise = (exId: string) => {
    setGoalExId(exId);
    const saved = planIdForKey ? goalsMap[eventGoalStorageKey(planIdForKey, exId)] : undefined;
    setGoalDist(saved?.distanceM != null ? String(saved.distanceM) : '');
    setGoalTime(saved?.timeSec != null ? String(saved.timeSec) : '');
    setGoalWeight(saved?.weightKg != null ? String(saved.weightKg) : '');
    setGoalStatus(null);
  };

  const handleSaveGoal = () => {
    if (!planIdForKey) return;
    if (!goalExId) {
      setGoalStatus({ ok: false, text: L('Выберите упражнение ивента', 'Select an event exercise') });
      return;
    }
    const distanceM = parseGoalInput(goalDist);
    const timeSec = parseGoalInput(goalTime);
    const weightKg = parseGoalInput(goalWeight);
    if (distanceM === undefined && timeSec === undefined && weightKg === undefined) {
      setGoalStatus({
        ok: false,
        text: L(
          'Введите хотя бы одно значение: дистанция, время или вес.',
          'Enter at least one value: distance, time or weight.',
        ),
      });
      return;
    }
    const goal: EventUnitGoal = { exerciseId: goalExId };
    if (distanceM !== undefined) goal.distanceM = distanceM;
    if (timeSec !== undefined) goal.timeSec = timeSec;
    if (weightKg !== undefined) goal.weightKg = weightKg;
    const ok = saveEventGoal(planIdForKey, goal);
    if (ok) {
      setGoalStatus({ ok: true, text: L('Цель сохранена', 'Goal saved') });
      setGoalsTick((t) => t + 1);
    } else {
      setGoalStatus({
        ok: false,
        text: L('Не удалось сохранить цель (квота/приватный режим)', 'Failed to save goal (quota/private mode)'),
      });
    }
  };

  const handleRemoveGoal = () => {
    if (!planIdForKey) return;
    if (!goalExId) {
      setGoalStatus({ ok: false, text: L('Выберите упражнение ивента', 'Select an event exercise') });
      return;
    }
    const ok = removeEventGoal(planIdForKey, goalExId);
    if (ok) {
      setGoalStatus({ ok: true, text: L('Цель удалена', 'Goal deleted') });
      setGoalsTick((t) => t + 1);
    } else {
      setGoalStatus({
        ok: false,
        text: L('Не удалось удалить цель (квота/приватный режим)', 'Failed to delete goal (quota/private mode)'),
      });
    }
  };
  // F-10: advisory-подсказки аксессуаров — только по существующим данным отчёта (без выдуманных шагов).
  const hints = React.useMemo<AccessoryProgressionHint[]>(
    () => (report && report.hasLogs ? suggestAccessoryProgression(plan ?? null, report) : []),
    [plan, report],
  );
  const visibleHints = hints.slice(0, MAX_VISIBLE_HINTS);
  // F-11: спарклайны e1RM/веса — первые MAX_LIFT_SPARKLINES лифтов с ≥2 недельными точками.
  const sparklineModels = React.useMemo(() => {
    const map = new Map<string, LiftSparklineModel>();
    let total = 0;
    if (report && report.hasLogs) {
      for (const l of report.lifts) {
        const series = liftSparklineSeries(l);
        if (!series) continue;
        const result = buildSparkline(series.values, { width: SPARK_WIDTH, height: SPARK_HEIGHT, pad: SPARK_PAD });
        if (!result || result.points.length < 2) continue;
        const first = result.points[0].value;
        const last = result.points[result.points.length - 1].value;
        const ariaLabel = sparklineAriaLabel(l.exerciseName, result.points);
        if (!ariaLabel) continue;
        total += 1;
        if (map.size < MAX_LIFT_SPARKLINES) {
          map.set(l.exerciseId, { result, metric: series.metric, from: first, to: last, ariaLabel });
        }
      }
    }
    return { map, total };
  }, [report]);
  const summary =
    !report || !report.hasLogs
      ? L('журнал пуст', 'log is empty')
      : L(
          `${analytics!.totalSets} сетов · make ${analytics!.makePct != null ? `${analytics!.makePct}%` : '—'}${
            positiveCount(analytics!.skippedSets) > 0 ? ` · пропущено ${positiveCount(analytics!.skippedSets)}` : ''
          }`,
          `${analytics!.totalSets} sets · make ${analytics!.makePct != null ? `${analytics!.makePct}%` : '—'}${
            positiveCount(analytics!.skippedSets) > 0 ? ` · skipped ${positiveCount(analytics!.skippedSets)}` : ''
          }`,
        );

  const handleCopyReport = async () => {
    const seq = ++copySeqRef.current;
    const ok = await copyText(formatLogProgressText(report));
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ ok, label: 'report' });
  };

  const handleCopyAnalytics = async () => {
    const seq = ++copySeqRef.current;
    const text = formatSessionAnalyticsText(plan ?? null, resolvedLogs);
    const ok = text ? await copyText(text) : false;
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ ok, label: 'analytics' });
  };

  const handleExportCsv = async () => {
    if (!plan || !report || !report.hasLogs) return;
    const seq = ++exportSeqRef.current;
    const ok = await exportLogProgressCsv(plan, report);
    if (seq !== exportSeqRef.current) return;
    setExportStatus({ ok, kind: 'csv' });
  };

  const handlePrintReport = async () => {
    if (!plan || !report || !report.hasLogs) return;
    const seq = ++exportSeqRef.current;
    const res = await printLogProgressHtml(plan, report, formatLogProgressText(report));
    if (seq !== exportSeqRef.current) return;
    setExportStatus({ ok: res.ok, kind: 'print', outcome: res.outcome });
  };

  const handleExportHistory = async (kind: 'csv' | 'json') => {
    const seq = ++historySeqRef.current;
    let journal: SSessionSetLog[] = [];
    try {
      journal = loadSessionLog();
    } catch {
      journal = [];
    }
    if (!journal.length) {
      if (seq === historySeqRef.current) {
        setHistoryStatus({
          ok: false,
          text: L(HISTORY_EMPTY_HINT, 'Log is empty — nothing to export'),
          details: [],
        });
      }
      return;
    }
    const ok = kind === 'csv' ? await exportSessionLogCsv(journal) : await exportSessionLogJson(journal);
    if (seq !== historySeqRef.current) return;
    setHistoryStatus({
      ok,
      text:
        kind === 'csv'
          ? ok
            ? L('CSV истории сохранён', 'History CSV saved')
            : L('Не удалось сохранить CSV истории', 'Failed to save history CSV')
          : ok
            ? L('Бэкап сохранён', 'Backup saved')
            : L('Не удалось сохранить бэкап журнала', 'Failed to save log backup'),
      details: [],
    });
  };

  const handleImportApply = () => {
    const text = importText;
    if (!text.trim()) return;
    const seq = ++historySeqRef.current;
    const res = importSessionLogJson(text);
    if (seq !== historySeqRef.current) return;
    if (!res.ok) {
      setHistoryStatus({
        ok: false,
        text: res.error || L('Не удалось импортировать журнал', 'Failed to import log'),
        details: res.warnings ?? [],
      });
      return;
    }
    const added = res.added ?? 0;
    const updated = res.updated ?? 0;
    const skippedTotal = (res.skipped ?? 0) + (res.invalid ?? 0);
    const importedTotal = added + updated;
    setHistoryStatus({
      ok: true,
      text: L(
        `Импортировано ${ruCount(importedTotal, RU_ENTRIES)} (обновлено ${updated}, пропущено ${skippedTotal})`,
        `Imported ${importedTotal === 1 ? '1 entry' : `${importedTotal} entries`} (updated ${updated}, skipped ${skippedTotal})`,
      ),
      details: res.warnings ?? [],
    });
    setImportOpen(false);
    setImportText('');
    setTick((t) => t + 1);
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new Event('he-ss-session-log-updated'));
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <div data-ss="log-progress">
      <SectionCard
        icon="📈"
        title={L('Прогресс по журналу', 'Log progress')}
        subtitle={L(
          'make/miss · e1RM/PR · объём 7д · последние сессии',
          'make/miss · e1RM/PR · 7d volume · recent sessions',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={summary}
      >
        <div style={cardStyle}>
          {!report || !report.hasLogs ? (
            <div data-ss="log-progress-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              {L(
                'Журнал сессий пуст — отметьте подходы в «Тренировке» (данные только на устройстве).',
                'The session log is empty — mark sets in “Training” (data stays on the device).',
              )}
            </div>
          ) : (
            <>
              <div
                data-ss="log-progress-total"
                role="status"
                aria-live="polite"
                style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
              >
                {L(
                  `Сетов: ${analytics!.madeSets}/${analytics!.totalSets} · make ${
                    analytics!.makePct != null ? `${analytics!.makePct}%` : '—'
                  } · PR: ${report.totalPrs}${
                    positiveCount(analytics!.skippedSets) > 0
                      ? ` · пропущено ${positiveCount(analytics!.skippedSets)}`
                      : ''
                  }`,
                  `Sets: ${analytics!.madeSets}/${analytics!.totalSets} · make ${
                    analytics!.makePct != null ? `${analytics!.makePct}%` : '—'
                  } · PR: ${report.totalPrs}${
                    positiveCount(analytics!.skippedSets) > 0
                      ? ` · skipped ${positiveCount(analytics!.skippedSets)}`
                      : ''
                  }`,
                )}
              </div>

              <div data-ss="log-progress-plan-fact" style={lineStyle}>
                {L(
                  `План vs факт: сеты ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%) · тоннаж ${report.totals.tonnageDoneKg}/${report.totals.tonnagePlannedKg} кг · сделано ${report.totals.madeSets} (${report.totals.madePct}%)`,
                  `Plan vs actual: sets ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%) · tonnage ${report.totals.tonnageDoneKg}/${report.totals.tonnagePlannedKg} kg · made ${report.totals.madeSets} (${report.totals.madePct}%)`,
                )}
                {positiveCount(report.totals.skippedSets) > 0
                  ? L(
                      ` · пропущено ${positiveCount(report.totals.skippedSets)}`,
                      ` · skipped ${positiveCount(report.totals.skippedSets)}`,
                    )
                  : ''}
              </div>

              <div data-ss="log-progress-weeks" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={subHeadingStyle}>{L('План vs факт по неделям', 'Plan vs actual by week')}</div>
                {report.weeks.map((w) => {
                  const weekSkipped = positiveCount((w as { skippedSets?: unknown }).skippedSets);
                  // Попытки = закрытые слоты без skipped: при skipped-only неделе не показываем «make 0%».
                  const weekAttempts = w.doneSets - weekSkipped;
                  return (
                    <div key={w.week} data-ss="log-progress-week" data-week={w.week} style={entryStyle}>
                      <div
                        role="progressbar"
                        aria-label={L(`Выполнение недели ${w.week}`, `Week ${w.week} completion`)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={w.donePct}
                        style={{
                          height: 8,
                          background: 'var(--surface-2, #181d26)',
                          borderRadius: 999,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: 8,
                            width: `${Math.min(100, Math.max(0, w.donePct))}%`,
                            background: ACCENT,
                            borderRadius: 999,
                          }}
                        />
                      </div>
                      <div style={lineStyle}>
                        {w.doneSets > 0 ? (
                          <>
                            {L(
                              `Нед ${w.week}: ${w.doneSets}/${w.plannedSets} сетов (${w.donePct}%)`,
                              `Wk ${w.week}: ${w.doneSets}/${w.plannedSets} sets (${w.donePct}%)`,
                            )}
                            {weekSkipped > 0 ? (
                              <span data-ss="log-progress-week-skipped">
                                {L(` · пропущено ${weekSkipped}`, ` · skipped ${weekSkipped}`)}
                              </span>
                            ) : null}
                            {L(
                              ` · ${weekAttempts > 0 ? `make ${w.madePct}%` : 'нет попыток'} · тоннаж ${w.tonnageDoneKg}/${w.tonnagePlannedKg} кг · e1RM ${
                                w.bestE1rmKg > 0 ? `${w.bestE1rmKg} кг` : '—'
                              }`,
                              ` · ${weekAttempts > 0 ? `make ${w.madePct}%` : 'no attempts'} · tonnage ${w.tonnageDoneKg}/${w.tonnagePlannedKg} kg · e1RM ${
                                w.bestE1rmKg > 0 ? `${w.bestE1rmKg} kg` : '—'
                              }`,
                            )}
                          </>
                        ) : (
                          L(
                            `Нед ${w.week}: 0/${w.plannedSets} сетов · нет записей в журнале`,
                            `Wk ${w.week}: 0/${w.plannedSets} sets · no log entries`,
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div data-ss="log-progress-7d" style={lineStyle}>
                {L(
                  `Объём 7д: ${analytics!.recent7dVolumeKg} кг · ранее: ${analytics!.prev7dVolumeKg} кг${
                    analytics!.volumeDeltaPct != null
                      ? ` · Δ ${analytics!.volumeDeltaPct}%`
                      : ' · нет данных за прошлые 7д'
                  }`,
                  `7d volume: ${analytics!.recent7dVolumeKg} kg · previous: ${analytics!.prev7dVolumeKg} kg${
                    analytics!.volumeDeltaPct != null
                      ? ` · Δ ${analytics!.volumeDeltaPct}%`
                      : ' · no data for the previous 7d'
                  }`,
                )}
              </div>

              <div data-ss="log-progress-bands" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {report.bands
                  .filter((b) => b.attempts > 0)
                  .map((b) => (
                    <span key={b.band} data-ss="log-progress-band" data-band={b.band}>
                      <Badge style={badgeStyle}>
                        {b.band}: {b.made}/{b.attempts}
                        {b.makePct != null ? ` · ${b.makePct}%` : ''}
                      </Badge>
                    </span>
                  ))}
              </div>

              {report.lifts.length > 0 && (
                <div data-ss="log-progress-lifts" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>{L('По лифтам', 'By lift')}</div>
                  {report.lifts.map((l) => {
                    const spark = sparklineModels.map.get(l.exerciseId);
                    const liftSkipped = positiveCount((l as { skipped?: unknown }).skipped);
                    const liftAttempts = positiveCount((l as { attempts?: unknown }).attempts);
                    return (
                      <div key={l.exerciseId} data-ss="log-progress-lift" data-ex={l.exerciseId} style={entryStyle}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                          {l.exerciseName}
                        </div>
                        {liftAttempts === 0 && liftSkipped > 0 ? (
                          <div style={lineStyle}>
                            <span data-ss="log-progress-lift-skipped">
                              {L(`Попыток не было · пропущено ${liftSkipped}`, `No attempts · skipped ${liftSkipped}`)}
                            </span>
                          </div>
                        ) : (
                          <div style={lineStyle}>
                            {L(
                              `Сделано: ${l.made}/${l.attempts} · make ${l.makePct != null ? `${l.makePct}%` : '—'}`,
                              `Made: ${l.made}/${l.attempts} · make ${l.makePct != null ? `${l.makePct}%` : '—'}`,
                            )}
                            {liftSkipped > 0 ? (
                              <span data-ss="log-progress-lift-skipped">
                                {L(` · пропущено ${liftSkipped}`, ` · skipped ${liftSkipped}`)}
                              </span>
                            ) : null}
                          </div>
                        )}
                        <div style={lineStyle}>
                          {L(
                            `Лучший e1RM: ${l.bestE1rmKg > 0 ? `${l.bestE1rmKg} кг (Эпли)` : '—'} · лучший вес: ${
                              l.bestWeightKg > 0 ? `${l.bestWeightKg} кг` : '—'
                            }`,
                            `Best e1RM: ${l.bestE1rmKg > 0 ? `${l.bestE1rmKg} kg (Epley)` : '—'} · best weight: ${
                              l.bestWeightKg > 0 ? `${l.bestWeightKg} kg` : '—'
                            }`,
                          )}
                        </div>
                        {spark ? (
                          <div
                            data-ss="lift-sparkline-row"
                            data-metric={spark.metric}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: 6,
                              minWidth: 0,
                              maxWidth: '100%',
                              fontSize: 11,
                              color: 'var(--text, #f8fafc)',
                              lineHeight: 1.35,
                            }}
                          >
                            <svg
                              data-ss="lift-sparkline"
                              width={SPARK_WIDTH}
                              height={SPARK_HEIGHT}
                              viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
                              role="img"
                              aria-label={spark.ariaLabel}
                              style={{ display: 'block', flexShrink: 0, color: ACCENT }}
                            >
                              <path
                                d={spark.result.d}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={1.5}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                              />
                            </svg>
                            <span data-ss="lift-sparkline-range" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                              {L(
                                `${spark.metric === 'weight' ? 'вес' : 'e1RM'} ${spark.from} → ${spark.to} кг`,
                                `${spark.metric === 'weight' ? 'weight' : 'e1RM'} ${spark.from} → ${spark.to} kg`,
                              )}
                            </span>
                          </div>
                        ) : null}
                        {l.byWeek.length > 0 && (
                          <div data-ss="log-progress-lift-weeks" style={lineStyle}>
                            {L('По неделям: ', 'By week: ')}
                            {l.byWeek.map((w, i) => {
                              const weekSkipped = positiveCount((w as { skipped?: unknown }).skipped);
                              return (
                                <React.Fragment key={w.week}>
                                  {i > 0 ? ' · ' : null}
                                  <span data-ss="log-progress-lift-week" data-week={w.week}>
                                    {L(
                                      `нед ${w.week} — ${w.bestE1rmKg > 0 ? `${w.bestE1rmKg} кг` : '—'}`,
                                      `wk ${w.week} — ${w.bestE1rmKg > 0 ? `${w.bestE1rmKg} kg` : '—'}`,
                                    )}
                                    {weekPlanFactText(w, L)}
                                    {weekSkipped > 0 ? (
                                      <span data-ss="log-progress-lift-week-skipped">
                                        {L(` · пропущено ${weekSkipped}`, ` · skipped ${weekSkipped}`)}
                                      </span>
                                    ) : null}
                                  </span>
                                </React.Fragment>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {sparklineModels.total > MAX_LIFT_SPARKLINES ? (
                    <div data-ss="lift-sparklines-more" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
                      {L(
                        `Спарклайны: показаны первые ${MAX_LIFT_SPARKLINES} из ${sparklineModels.total} лифтов с динамикой.`,
                        `Sparklines: showing the first ${MAX_LIFT_SPARKLINES} of ${sparklineModels.total} lifts with trend.`,
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {report.lifts.length > 0 && (
                <div data-ss="log-progress-adherence" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>
                    {L('Adherence по лифтам (план vs факт)', 'Adherence by lift (plan vs actual)')}
                  </div>
                  {report.lifts.map((l) => (
                    <div
                      key={l.exerciseId}
                      data-ss="log-progress-adherence-row"
                      data-ex={l.exerciseId}
                      data-adherence={
                        typeof l.adherencePct === 'number' && Number.isFinite(l.adherencePct)
                          ? String(l.adherencePct)
                          : undefined
                      }
                      style={entryStyle}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.35 }}>
                        {l.exerciseName}
                      </div>
                      <div style={lineStyle}>{liftPlanFactText(l, L)}</div>
                    </div>
                  ))}
                </div>
              )}

              {hints.length > 0 && (
                <div
                  data-ss="progress-hints"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    borderRadius: 12,
                    padding: '8px 10px',
                    background: 'var(--surface-2, #181d26)',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                    {L('Подсказки по аксессуарам (advisory)', 'Accessory hints (advisory)')}
                  </div>
                  <div style={{ fontSize: 12.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.86 }}>
                    {L(
                      'Ориентир, не обязательно: подсказки не меняют план и не являются медицинской рекомендацией.',
                      'Guidance, not mandatory: hints do not change the plan and are not medical advice.',
                    )}
                  </div>
                  {visibleHints.map((h, i) => (
                    <div
                      key={`${h.exerciseId}:${h.week ?? ''}:${i}`}
                      data-ss="progress-hint"
                      data-ex={h.exerciseId}
                      data-week={h.week}
                      style={{
                        fontSize: 12,
                        color: 'var(--text, #f8fafc)',
                        lineHeight: 1.45,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {`${h.exerciseName}: ${h.reason}`}
                    </div>
                  ))}
                  {hints.length > visibleHints.length ? (
                    <div data-ss="progress-hints-more" style={{ fontSize: 12.5, color: TEXT_3, lineHeight: 1.45 }}>
                      {L(
                        `Показаны первые ${visibleHints.length} из ${hints.length}.`,
                        `Showing the first ${visibleHints.length} of ${hints.length}.`,
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {report.prEvents.length > 0 && (
                <div data-ss="log-progress-prs" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>{L('Личные рекорды (e1RM)', 'Personal records (e1RM)')}</div>
                  {report.prEvents.map((p, i) => (
                    <div
                      key={`${p.week}:${p.exerciseId}:${p.e1rmKg}:${i}`}
                      data-ss="log-progress-pr"
                      data-week={p.week}
                      data-ex={p.exerciseId}
                      style={entryStyle}
                    >
                      {L(
                        `Нед ${p.week} · ${p.exerciseName}: e1RM ${p.e1rmKg} кг (было ${
                          p.prevBestKg > 0 ? `${p.prevBestKg} кг` : '—'
                        })`,
                        `Wk ${p.week} · ${p.exerciseName}: e1RM ${p.e1rmKg} kg (was ${
                          p.prevBestKg > 0 ? `${p.prevBestKg} kg` : '—'
                        })`,
                      )}
                    </div>
                  ))}
                </div>
              )}

              {report.sessions.length > 0 && (
                <div data-ss="log-progress-sessions" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={subHeadingStyle}>{L('Последние сессии', 'Recent sessions')}</div>
                  {report.sessions.map((s) => (
                    <div
                      key={`${s.week}:${s.day}`}
                      data-ss="log-progress-session"
                      data-week={s.week}
                      data-day={s.day}
                      style={entryStyle}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.35 }}>
                        {L(
                          `Нед ${s.week} · день ${s.day}${s.date ? ` · ${s.date}` : ''}${
                            s.sessionTag
                              ? ` · ${L(sessionTagRu(s.sessionTag), SESSION_TAG_EN[s.sessionTag] ?? s.sessionTag)}`
                              : ''
                          }`,
                          `Wk ${s.week} · day ${s.day}${s.date ? ` · ${s.date}` : ''}${
                            s.sessionTag ? ` · ${SESSION_TAG_EN[s.sessionTag] ?? sessionTagRu(s.sessionTag)}` : ''
                          }`,
                        )}
                      </div>
                      <div style={lineStyle}>
                        {L(
                          `Сеты: ${s.loggedSets}/${s.plannedSets} (${s.completionPct}%) · сделано ${s.madeSets} · тоннаж ${s.volumeKg} кг`,
                          `Sets: ${s.loggedSets}/${s.plannedSets} (${s.completionPct}%) · made ${s.madeSets} · tonnage ${s.volumeKg} kg`,
                        )}
                        {positiveCount((s as { skippedSets?: unknown }).skippedSets) > 0 ? (
                          <span data-ss="log-progress-session-skipped">
                            {L(
                              ` · пропущено ${positiveCount((s as { skippedSets?: unknown }).skippedSets)}`,
                              ` · skipped ${positiveCount((s as { skippedSets?: unknown }).skippedSets)}`,
                            )}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {report.warnings.length > 0 && (
                <div
                  data-ss="log-progress-advisories"
                  role="status"
                  aria-live="polite"
                  style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                >
                  {report.warnings.map((w, i) => (
                    <div
                      key={i}
                      data-ss="log-progress-advisory"
                      style={{ fontSize: 12, color: 'var(--ss-warn)', lineHeight: 1.45 }}
                    >
                      ⚠ {w}
                    </div>
                  ))}
                </div>
              )}

              <div data-ss="log-progress-note" style={{ fontSize: 12.5, color: TEXT_3, lineHeight: 1.45 }}>
                {report.note}
              </div>
              <div
                data-ss="log-progress-evidence-note"
                style={{ fontSize: 12.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.86 }}
              >
                {L(
                  'e1RM/прогресс — оценки-эвристики приложения; не медицинская рекомендация; источники — в карточках методики/техники.',
                  'e1RM/progress are app heuristics; not medical advice; sources are in the methodology/technique cards.',
                )}
              </div>
            </>
          )}

          {showEventUnits && (
            <div
              data-ss="event-units"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                borderRadius: 12,
                padding: '8px 10px',
                background: 'var(--surface-2, #181d26)',
                minWidth: 0,
                maxWidth: '100%',
              }}
            >
              <div style={subHeadingStyle}>{L('Ивенты: дистанция/время', 'Events: distance/time')}</div>
              <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
                {L(
                  'Записи и PR ивентов в собственных единицах (м/с/кг снаряда); не входят в силовой тоннаж и e1RM.',
                  'Event records and PRs in their own units (m/s/implement kg); not included in strength tonnage or e1RM.',
                )}
              </div>
              {eventRecords.length > 0 && (
                <div data-ss="event-records" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {eventRecords.map((r, i) => (
                    <div
                      key={`${r.exerciseId}:${r.kind}:${r.distanceM ?? ''}:${r.week}:${r.day}:${i}`}
                      data-ss="event-record"
                      data-ex={r.exerciseId}
                      data-kind={r.kind}
                      style={lineStyle}
                    >
                      {formatEventUnitRecordText(r)}
                    </div>
                  ))}
                </div>
              )}
              {eventPrEvents.length > 0 && (
                <div data-ss="event-prs" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                    {L('PR ивентов', 'Event PRs')}
                  </div>
                  {eventPrEvents.map((p, i) => (
                    <div
                      key={`${p.exerciseId}:${p.kind}:${p.week}:${p.day}:${i}`}
                      data-ss="event-pr"
                      data-ex={p.exerciseId}
                      data-kind={p.kind}
                      style={lineStyle}
                    >
                      {formatEventUnitPrText(p)}
                    </div>
                  ))}
                </div>
              )}
              {(eventExercises.length > 0 || goalResults.length > 0) && (
                <div data-ss="event-goals" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                    {L('Цели в единицах ивента', 'Goals in event units')}
                  </div>
                  {eventExercises.length > 0 && (
                    <>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {eventExercises.map((ex) => {
                          const active = goalExId === ex.id;
                          return (
                            <button
                              key={ex.id}
                              type="button"
                              data-ss="event-goal-ex"
                              data-ex={ex.id}
                              aria-pressed={active}
                              aria-label={L(`Цель для упражнения ${ex.name}`, `Goal for exercise ${ex.name}`)}
                              onClick={() => selectGoalExercise(ex.id)}
                              style={{
                                ...BTN_SMALL,
                                minHeight: 44,
                                ...(active ? { borderColor: ACCENT, color: ACCENT } : null),
                              }}
                            >
                              {ex.name}
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <label
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                            fontSize: 10,
                            color: TEXT_3,
                          }}
                        >
                          {L('Дистанция, м', 'Distance, m')}
                          <input
                            type="text"
                            inputMode="decimal"
                            data-ss="event-goal-dist"
                            autoComplete="off"
                            placeholder="—"
                            aria-label={L('Цель: дистанция, м', 'Goal: distance, m')}
                            value={goalDist}
                            onChange={(e) => setGoalDist(e.target.value)}
                            style={eventGoalInputStyle}
                          />
                        </label>
                        <label
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                            fontSize: 10,
                            color: TEXT_3,
                          }}
                        >
                          {L('Время, с', 'Time, s')}
                          <input
                            type="text"
                            inputMode="decimal"
                            data-ss="event-goal-time"
                            autoComplete="off"
                            placeholder="—"
                            aria-label={L('Цель: время, с', 'Goal: time, s')}
                            value={goalTime}
                            onChange={(e) => setGoalTime(e.target.value)}
                            style={eventGoalInputStyle}
                          />
                        </label>
                        <label
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                            fontSize: 10,
                            color: TEXT_3,
                          }}
                        >
                          {L('Вес, кг', 'Weight, kg')}
                          <input
                            type="text"
                            inputMode="decimal"
                            data-ss="event-goal-weight"
                            autoComplete="off"
                            placeholder="—"
                            aria-label={L('Цель: вес, кг', 'Goal: weight, kg')}
                            value={goalWeight}
                            onChange={(e) => setGoalWeight(e.target.value)}
                            style={eventGoalInputStyle}
                          />
                        </label>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-ss="event-goal-save"
                          aria-label={L('Сохранить цель ивента', 'Save event goal')}
                          onClick={handleSaveGoal}
                          style={{ ...BTN_SMALL, minHeight: 44 }}
                        >
                          {L('Сохранить цель', 'Save goal')}
                        </button>
                        <button
                          type="button"
                          data-ss="event-goal-remove"
                          aria-label={L('Удалить цель ивента', 'Delete event goal')}
                          disabled={!selectedGoal}
                          title={
                            selectedGoal
                              ? undefined
                              : L(
                                  'Цель для выбранного упражнения не сохранена',
                                  'No goal saved for the selected exercise',
                                )
                          }
                          onClick={handleRemoveGoal}
                          style={{ ...BTN_SMALL, minHeight: 44, opacity: selectedGoal ? 1 : 0.45 }}
                        >
                          {L('Удалить цель', 'Delete goal')}
                        </button>
                      </div>
                      {goalStatus && (
                        <div
                          data-ss="event-goal-status"
                          data-goal-ok={goalStatus.ok ? 'ok' : 'fail'}
                          role="status"
                          aria-live="polite"
                          style={{
                            fontSize: 11,
                            color: goalStatus.ok ? '#30D158' : '#FF9F0A',
                            lineHeight: 1.45,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {goalStatus.text}
                        </div>
                      )}
                    </>
                  )}
                  {goalResults.length > 0 && (
                    <div data-ss="event-goal-list" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {goalResults.map((g) => {
                        const parts: string[] = [];
                        if (g.goal.distanceM != null) {
                          parts.push(L(`дистанция ${g.goal.distanceM} м`, `distance ${g.goal.distanceM} m`));
                        }
                        if (g.goal.timeSec != null) {
                          parts.push(L(`время ${g.goal.timeSec} с`, `time ${g.goal.timeSec} s`));
                        }
                        if (g.goal.weightKg != null) {
                          parts.push(L(`вес ${g.goal.weightKg} кг`, `weight ${g.goal.weightKg} kg`));
                        }
                        const statusText = g.achieved
                          ? L(
                              `✓ достигнута${g.matched ? ` (нед ${g.matched.week} · дн ${g.matched.day})` : ''}`,
                              `✓ achieved${g.matched ? ` (wk ${g.matched.week} · d ${g.matched.day})` : ''}`,
                            )
                          : L('не достигнута', 'not achieved');
                        return (
                          <div
                            key={g.key}
                            data-ss="event-goal-item"
                            data-ex={g.goal.exerciseId}
                            data-achieved={g.achieved ? 'true' : 'false'}
                            style={lineStyle}
                          >
                            {`${goalExerciseName(g.goal.exerciseId)}: ${parts.join(' · ')} — ${statusText}`}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-ss="log-progress-refresh"
              onClick={() => {
                setTick((t) => t + 1);
                onRefresh?.();
              }}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('🔄 Обновить', '🔄 Refresh')}
            </button>
            <button
              type="button"
              data-ss="log-progress-copy"
              onClick={() => void handleCopyReport()}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('📋 Копировать отчёт', '📋 Copy report')}
            </button>
            <button
              type="button"
              data-ss="log-progress-copy-analytics"
              onClick={() => void handleCopyAnalytics()}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('📋 Копировать аналитику', '📋 Copy analytics')}
            </button>
            <button
              type="button"
              data-ss="log-progress-csv"
              aria-label={L('Экспортировать CSV план vs факт', 'Export CSV plan vs actual')}
              title={hasLogs ? undefined : L(LOG_PROGRESS_EMPTY_HINT, 'Log is empty — no actuals for the report')}
              disabled={!hasLogs}
              onClick={() => void handleExportCsv()}
              style={{ ...BTN_SMALL, minHeight: 44, opacity: hasLogs ? 1 : 0.5 }}
            >
              {L('⤓ CSV план vs факт', '⤓ CSV plan vs actual')}
            </button>
            <button
              type="button"
              data-ss="log-progress-print"
              aria-label={L('Печать или PDF план vs факт', 'Print or PDF plan vs actual')}
              title={hasLogs ? undefined : L(LOG_PROGRESS_EMPTY_HINT, 'Log is empty — no actuals for the report')}
              disabled={!hasLogs}
              onClick={() => void handlePrintReport()}
              style={{ ...BTN_SMALL, minHeight: 44, opacity: hasLogs ? 1 : 0.5 }}
            >
              {L('⎙ Печать/PDF план vs факт', '⎙ Print/PDF plan vs actual')}
            </button>
            {onOpenRunner && (
              <button
                type="button"
                data-ss="log-progress-open-runner"
                onClick={onOpenRunner}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('🏋 К тренировке', '🏋 To workout')}
              </button>
            )}
          </div>
          {copyStatus && (
            <div
              data-ss="log-progress-copy-status"
              data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {copyStatus.ok
                ? copyStatus.label === 'analytics'
                  ? L('Скопировано: аналитика сессий', 'Copied: session analytics')
                  : L('Скопировано: отчёт прогресса', 'Copied: progress report')
                : L('Не удалось скопировать — буфер недоступен', 'Copy failed — clipboard unavailable')}
            </div>
          )}
          {exportStatus && (
            <div
              data-ss="log-progress-export-status"
              data-export-ok={exportStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: exportStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {exportStatus.kind === 'csv'
                ? exportStatus.ok
                  ? L('CSV сохранён', 'CSV saved')
                  : L('Не удалось сохранить CSV', 'Failed to save CSV')
                : exportStatus.outcome === 'copied'
                  ? L('Печать не открыта — отчёт скопирован в буфер', 'Print not opened — report copied to clipboard')
                  : exportStatus.outcome === 'shared'
                    ? L(
                        'Печать не открыта — отчёт передан через «Поделиться»',
                        'Print not opened — report shared via “Share”',
                      )
                    : exportStatus.ok
                      ? L('Печать открыта', 'Print opened')
                      : L('Не удалось открыть печать', 'Failed to open print')}
            </div>
          )}

          <div
            data-ss="log-progress-history"
            style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}
          >
            <div style={subHeadingStyle}>{L('История тренировок (все сессии)', 'Training history (all sessions)')}</div>
            <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
              {historyCount > 0
                ? L(
                    `В журнале на устройстве записей: ${historyCount}. CSV/JSON — все планы и сессии.`,
                    `Entries in the on-device log: ${historyCount}. CSV/JSON — all plans and sessions.`,
                  )
                : L(
                    'Журнал на устройстве пуст — экспортировать нечего; импорт JSON доступен.',
                    'The on-device log is empty — nothing to export; JSON import is available.',
                  )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-ss="log-progress-history-csv"
                aria-label={L('Экспортировать всю историю тренировок CSV', 'Export entire training history CSV')}
                title={historyCount > 0 ? undefined : L(HISTORY_EMPTY_HINT, 'Log is empty — nothing to export')}
                disabled={historyCount === 0}
                onClick={() => void handleExportHistory('csv')}
                style={{ ...BTN_SMALL, minHeight: 44, opacity: historyCount > 0 ? 1 : 0.5 }}
              >
                {L('⤓ Вся история CSV', '⤓ Entire history CSV')}
              </button>
              <button
                type="button"
                data-ss="log-progress-history-json"
                aria-label={L('Сохранить JSON-бэкап журнала тренировок', 'Save JSON backup of the training log')}
                title={historyCount > 0 ? undefined : L(HISTORY_EMPTY_HINT, 'Log is empty — nothing to export')}
                disabled={historyCount === 0}
                onClick={() => void handleExportHistory('json')}
                style={{ ...BTN_SMALL, minHeight: 44, opacity: historyCount > 0 ? 1 : 0.5 }}
              >
                {L('⤓ Бэкап журнала JSON', '⤓ Log backup JSON')}
              </button>
              <button
                type="button"
                data-ss="log-progress-import-open"
                aria-label={L('Открыть импорт журнала JSON', 'Open JSON log import')}
                aria-expanded={importOpen}
                onClick={() => {
                  if (importOpen) {
                    setImportOpen(false);
                    setImportText('');
                  } else {
                    setImportOpen(true);
                  }
                }}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('⤒ Импорт журнала JSON', '⤒ Log import JSON')}
              </button>
            </div>
            {importOpen && (
              <div
                data-ss="log-progress-import-panel"
                style={{ ...entryStyle, gap: 6, background: 'var(--surface-2, #181d26)' }}
              >
                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    fontSize: 10,
                    color: TEXT_3,
                    lineHeight: 1.45,
                  }}
                >
                  {L(
                    'Вставьте JSON-бэкап журнала (объект с logs или массив записей). Импорт добавит записи к текущему журналу; совпадающие слоты обновятся, идентичные будут пропущены.',
                    'Paste the log JSON backup (object with logs or an array of entries). Import adds entries to the current log; matching slots are updated, identical ones are skipped.',
                  )}
                  <textarea
                    data-ss="log-progress-import-text"
                    aria-label={L('JSON журнала для импорта', 'Log JSON to import')}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    rows={4}
                    placeholder='{"version":1,"kind":"he_ss_session_log_backup","logs":[]}'
                    style={{
                      width: '100%',
                      minHeight: 88,
                      boxSizing: 'border-box',
                      fontSize: 11,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      borderRadius: 8,
                      padding: 8,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    }}
                  />
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-ss="log-progress-import-apply"
                    aria-label={L('Импортировать журнал из JSON', 'Import log from JSON')}
                    disabled={!importText.trim()}
                    onClick={() => handleImportApply()}
                    style={{ ...BTN_SMALL, minHeight: 44, opacity: importText.trim() ? 1 : 0.5 }}
                  >
                    {L('Импортировать', 'Import')}
                  </button>
                  <button
                    type="button"
                    data-ss="log-progress-import-cancel"
                    aria-label={L('Отменить импорт журнала', 'Cancel log import')}
                    onClick={() => {
                      setImportOpen(false);
                      setImportText('');
                    }}
                    style={{ ...BTN_SMALL, minHeight: 44 }}
                  >
                    {L('Отмена', 'Cancel')}
                  </button>
                </div>
              </div>
            )}
            {historyStatus && (
              <div
                data-ss="log-progress-history-status"
                data-history-ok={historyStatus.ok ? 'ok' : 'fail'}
                role="status"
                aria-live="polite"
                style={{
                  fontSize: 11,
                  color: historyStatus.ok ? '#30D158' : '#FF9F0A',
                  lineHeight: 1.45,
                  overflowWrap: 'anywhere',
                }}
              >
                <div>{historyStatus.text}</div>
                {historyStatus.details.length > 0 && (
                  <div
                    data-ss="log-progress-history-warnings"
                    style={{ fontSize: 10.5, color: '#ff9f0a', marginTop: 2 }}
                  >
                    ⚠ {historyStatus.details.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
