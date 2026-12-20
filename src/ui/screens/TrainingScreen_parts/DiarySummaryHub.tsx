/**
 * DiarySummaryHub.tsx — экран «Итоги» дневника тренировок (S1).
 *
 * Сверху вниз:
 *  • переключатель периода Неделя · Месяц · Год · Всё + листание ‹ › (локальные даты,
 *    неделя пн–вс; для «Всё» стрелок нет);
 *  • hero-плитки KPI с честными дельтами к прошлому равному периоду
 *    (нет базы → «нет базы для сравнения»; время — только если измерено);
 *  • регулярность: полоса 7 дней + серия недель (цель N трен./нед из профиля или факт);
 *  • карта мышц (BodyMuscleMap) из той же сводки buildWorkoutSummary;
 *  • рекорды периода, топ упражнений, план → факт (если есть план текущей недели),
 *    «Следующая сессия» из buildNextSessionPlan;
 *  • «Полный отчёт →» (onOpenReport) и «Поделиться PNG» (Canvas → saveBlobApk).
 *
 * Все числа считают движки (`body-map.engine`, `workout-summary.engine`) —
 * экран только форматирует; пустые состояния не показывают выдуманных нулей.
 */
import React from 'react';
import { localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import {
  clearExerciseSheetDeepLink,
  clearSummaryPeriodDeepLink,
  peekExerciseSheetDeepLink,
  peekSummaryAnchorDeepLink,
  peekSummaryPeriodDeepLink,
} from '../../../core/widget-deep-link';
import type { WorkoutLog } from '../../../core/types';
import { saveBlobApk, shareOutcomeLabel, type ApkShareOutcome } from '../../../core/apk-share';
import {
  formatSetReps,
  formatTonnage as formatProfileTonnage,
  formatWeight,
  getProfileUnits,
  weightNumber,
  weightUnitLabel,
  type ProfileUnits,
} from '../../../core/profile-units';
import { buildYearInReview, loadRecapArchive, type RecapArchiveEntry } from '../../../engines/training-recap.engine';
import {
  buildNextSessionPlan,
  buildWorkoutSummary,
  compareWeekPlanVsActual,
  filterWorkoutsByRange,
  VOLUME_STATUS_COLOR,
  weekRangeFor,
  type WeekPlanDayInput,
  type WorkoutSummary,
} from '../../../engines/workout-summary.engine';
import {
  buildBodyMapRows,
  buildSummaryKpi,
  periodRange,
  streakWeeks,
  SUMMARY_PERIODS,
  weekStrip,
  workoutsForPeriod,
  type BodyMapRow,
  type SummaryKpi,
  type SummaryKpiDelta,
  type SummaryPeriod,
} from '../../../engines/body-map.engine';
import { RU_SESSIONS, RU_WEEKS, ruCount } from '../../../engines/ru-plural';
import { useDiaryHub } from './diary-hub-context';
import { BodyMuscleMap } from './BodyMuscleMap';
import { ACCENT } from './diary-tokens';
import { ExerciseHistorySheet } from './ExerciseHistorySheet';
import { SummaryReportActions } from './SummaryReportActions';
import { TrainingRecapOverlay } from './TrainingRecapOverlay';

export interface DiarySummaryHubProps {
  /** Открыть полный отчёт (существующий WorkoutSummaryReport). */
  onOpenReport?: () => void;
}

const PERIOD_HINT: Record<SummaryPeriod, string> = {
  week: 'неделя пн–вс',
  month: 'календарный месяц',
  year: 'календарный год',
  all: 'вся история',
};

const FOCUS_BTN: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  borderRadius: 12,
  cursor: 'pointer',
  font: 'inherit',
  boxSizing: 'border-box',
  WebkitTapHighlightColor: 'transparent',
};

const CARD: React.CSSProperties = {
  padding: 14,
  borderRadius: 18,
  background: 'var(--card-bg, rgba(16, 31, 54, 0.72))',
  border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
  color: 'var(--text, white)',
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
};

const MUTED: React.CSSProperties = {
  color: 'var(--text-dim, white)',
  opacity: 0.85,
};

function finite(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

function fmtInt(n: unknown): string {
  return Math.round(finite(n)).toLocaleString('ru-RU');
}

function fmtDecimal(n: unknown): string {
  const v = Math.round(finite(n) * 10) / 10;
  return v.toLocaleString('ru-RU');
}

function fmtTonnage(kg: unknown, units: ProfileUnits = 'metric'): string {
  return formatProfileTonnage(finite(kg), units);
}

function fmtDay(iso: string): string {
  const d = parseLocalIsoDate(String(iso || '').slice(0, 10));
  if (!d) return String(iso || '—');
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

function fmtSet(weight: unknown, reps: unknown, units: ProfileUnits = 'metric'): string {
  const w = finite(weight);
  const r = finite(reps);
  if (units === 'imperial') return formatSetReps(w, r, units);
  if (w > 0 && r > 0) return `${fmtDecimal(w)}×${Math.round(r)}`;
  if (r > 0) return `×${Math.round(r)}`;
  return '—';
}

function fmtE1rm(kg: unknown, units: ProfileUnits = 'metric'): string {
  const v = finite(kg);
  if (units === 'imperial') return formatWeight(v, units);
  return `${fmtInt(v)} кг`;
}

function fmtDensity(kgPerMin: unknown, units: ProfileUnits = 'metric'): string {
  const v = finite(kgPerMin);
  if (units === 'imperial') return `${weightNumber(v, units)} ${weightUnitLabel(units)}/мин`;
  return `${fmtInt(v)} кг/мин`;
}

/** Строки «Следующей сессии» приходят из движка в кг — в империале пересчитываем только показ. */
function planSetText(text: string, units: ProfileUnits): string {
  const raw = String(text ?? '');
  if (units !== 'imperial') return raw;
  const m = /^([0-9]+(?:[.,][0-9]+)?)×(\d+)$/.exec(raw.trim());
  if (!m) return raw;
  return formatSetReps(Number(m[1].replace(',', '.')), Number(m[2]), units);
}

function planNoteText(text: string, units: ProfileUnits): string {
  const raw = String(text ?? '');
  if (units !== 'imperial') return raw;
  try {
    return raw.replace(/(\d+(?:[.,]\d+)?)\s*кг/g, (_m, n: string) =>
      formatWeight(Number(String(n).replace(',', '.')), 'imperial'),
    );
  } catch {
    return raw;
  }
}

type DeltaKind = 'sessions' | 'tonnage' | 'sets' | 'minutes' | 'prs';

function deltaAmountText(d: SummaryKpiDelta, kind: DeltaKind, units: ProfileUnits = 'metric'): string {
  const abs = Math.abs(d.delta);
  if (kind === 'tonnage') return fmtTonnage(abs, units);
  if (kind === 'sets') return `${fmtInt(abs)} подх.`;
  if (kind === 'minutes') return `${fmtInt(abs)} мин`;
  return fmtInt(abs);
}

/** Строка дельты: «нет базы для сравнения» / «= без изменений» / «+2 (+50%)». */
function deltaLine(d: SummaryKpiDelta | null | undefined, kind: DeltaKind, units: ProfileUnits = 'metric'): string {
  if (!d) return 'нет базы для сравнения';
  if (d.delta === 0) return '= без изменений';
  const sign = d.delta > 0 ? '+' : '−';
  const amount = deltaAmountText(d, kind, units);
  if (d.pct != null && Number.isFinite(d.pct)) {
    const pctText = `${d.pct > 0 ? '+' : ''}${String(d.pct).replace('.', ',')}%`;
    return `${sign}${amount} (${pctText})`;
  }
  return `${sign}${amount}`;
}

function deltaColor(d: SummaryKpiDelta | null | undefined): string {
  if (!d || d.delta === 0) return 'var(--text-dim, white)';
  return d.delta > 0 ? VOLUME_STATUS_COLOR.optimal : VOLUME_STATUS_COLOR.exceeding_mrv;
}

/* ─── Canvas-карточка «Поделиться PNG» (офлайн, 1080×1350) ─── */

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function fitCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  try {
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let s = raw;
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
    return `${s}…`;
  } catch {
    return raw;
  }
}

interface ShareCardPayload {
  periodLabel: string;
  kpi: SummaryKpi;
  timeText: string;
  units: ProfileUnits;
  muscles: Array<{ label: string; color: string; value: number; valueText: string }>;
  prs: Array<{ exercise: string; set: string; e1rm: number }>;
}

function renderSummaryShareCanvas(payload: ShareCardPayload): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const W = 1080;
    const PAD = 72;

    // Фон + мягкий акцентный свет в шапке (без внешних ассетов).
    ctx.fillStyle = 'rgba(10,12,16,1)';
    ctx.fillRect(0, 0, W, 1350);
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = ACCENT;
    roundRectPath(ctx, 0, 0, W, 300, 0);
    ctx.fill();
    ctx.restore();

    ctx.textBaseline = 'top';
    ctx.fillStyle = ACCENT;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText('ИТОГИ ТРЕНИРОВОК', PAD, 62);

    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.font = `800 68px ${FONT}`;
    ctx.fillText(fitCanvasText(ctx, payload.periodLabel, W - PAD * 2), PAD, 104);

    // KPI-плитки: 3 колонки × 2 ряда.
    const tiles: Array<{ label: string; value: string }> = [
      { label: 'Тренировки', value: fmtInt(payload.kpi.sessions) },
      { label: 'Тоннаж', value: fmtTonnage(payload.kpi.tonnageKg, payload.units) },
      { label: 'Подходы', value: fmtInt(payload.kpi.sets) },
      { label: 'Время', value: payload.timeText },
      { label: 'Рекорды', value: fmtInt(payload.kpi.prs) },
    ];
    const gap = 22;
    const tileW = (W - PAD * 2 - gap * 2) / 3;
    const tileH = 156;
    const tilesY = 250;
    tiles.forEach((tile, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = PAD + col * (tileW + gap);
      const y = tilesY + row * (tileH + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRectPath(ctx, x, y, tileW, tileH, 26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, x, y, tileW, tileH, 26);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.66)';
      ctx.font = `600 22px ${FONT}`;
      ctx.fillText(fitCanvasText(ctx, tile.label, tileW - 40), x + 24, y + 22);
      ctx.fillStyle = 'rgba(255,255,255,1)';
      ctx.font = `800 44px ${FONT}`;
      ctx.fillText(fitCanvasText(ctx, tile.value, tileW - 40), x + 24, y + 64);
    });

    // Мышцы периода.
    let y = 620;
    ctx.fillStyle = ACCENT;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText('МЫШЦЫ ЗА ПЕРИОД', PAD, y);
    y += 50;
    if (payload.muscles.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.66)';
      ctx.font = `600 26px ${FONT}`;
      ctx.fillText('Нет данных о мышцах за период', PAD, y);
      y += 50;
    } else {
      const maxVal = Math.max(1, ...payload.muscles.map((m) => m.value));
      const barX = PAD + 290;
      const barMaxW = W - PAD - barX - 170;
      for (const m of payload.muscles.slice(0, 5)) {
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.font = `700 28px ${FONT}`;
        ctx.fillText(fitCanvasText(ctx, m.label, 250), PAD, y);
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        roundRectPath(ctx, barX, y + 9, barMaxW, 20, 10);
        ctx.fill();
        ctx.fillStyle = m.color || ACCENT;
        const w = Math.max(14, Math.round((m.value / maxVal) * barMaxW));
        roundRectPath(ctx, barX, y + 9, w, 20, 10);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = `700 24px ${FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(fitCanvasText(ctx, m.valueText, 150), W - PAD, y + 4);
        ctx.textAlign = 'left';
        y += 62;
      }
    }

    // Рекорды периода.
    y = Math.max(y + 24, 1010);
    ctx.fillStyle = ACCENT;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText('РЕКОРДЫ ПЕРИОДА', PAD, y);
    y += 48;
    if (payload.prs.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.66)';
      ctx.font = `600 26px ${FONT}`;
      ctx.fillText('Новых рекордов за период нет', PAD, y);
    } else {
      for (const pr of payload.prs.slice(0, 3)) {
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.font = `700 28px ${FONT}`;
        const line = `${pr.exercise} — ${pr.set}${pr.e1rm > 0 ? ` · e1RM ${fmtE1rm(pr.e1rm, payload.units)}` : ''}`;
        ctx.fillText(fitCanvasText(ctx, line, W - PAD * 2), PAD, y);
        y += 46;
      }
    }

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('BodyBuildHealth · итоги периода', PAD, 1300);
    return canvas;
  } catch {
    return null;
  }
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      if (typeof canvas.toBlob !== 'function') {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob || null), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/* ─── Экран «Итоги» ─── */

export const DiarySummaryHub: React.FC<DiarySummaryHubProps> = ({ onOpenReport }) => {
  const hub = useDiaryHub();
  const today = localIsoDate();
  // Одноразовый период из deep-link W2/W3: читаем без удаления (удаляем в
  // эффекте монтирования, чтобы StrictMode-двойной вызов инициализатора не терял
  // значение); протухшие ключи (>2 мин) widget-deep-link отбрасывает сам.
  // Дата-якорь deep-link (например, `${year}-12-31` из баннера «Год в цифрах»)
  // задаёт открываемый период: год из анкера, а не текущий.
  const [period, setPeriod] = React.useState<SummaryPeriod>(() => peekSummaryPeriodDeepLink() ?? 'week');
  const [anchor, setAnchor] = React.useState<string>(() => {
    const deepLinkPeriod = peekSummaryPeriodDeepLink();
    const deepLinkAnchor = deepLinkPeriod ? peekSummaryAnchorDeepLink() : '';
    return deepLinkAnchor || today;
  });
  const [shareBusy, setShareBusy] = React.useState(false);
  const [shareOutcome, setShareOutcome] = React.useState<ApkShareOutcome | null>(null);
  const [exerciseSheet, setExerciseSheet] = React.useState<string | null>(null);

  // Deep-link из виджетов W2/W3/W4: «Итоги» на периоде экземпляра и лист
  // выбранного упражнения (W4) — оба флага одноразовые. Анкер читаем до очистки:
  // clearSummaryPeriodDeepLink снимает и период, и дату-якорь.
  React.useEffect(() => {
    const deepLinkPeriod = peekSummaryPeriodDeepLink();
    const deepLinkAnchor = deepLinkPeriod ? peekSummaryAnchorDeepLink() : '';
    if (deepLinkAnchor) setAnchor(deepLinkAnchor);
    clearSummaryPeriodDeepLink();
    const name = peekExerciseSheetDeepLink();
    clearExerciseSheetDeepLink();
    if (name) setExerciseSheet(name);
  }, []);
  // S3: оверлей «Месяц в цифрах» / «Год в цифрах» (слайды + PNG-карточка).
  // archive — просмотр сохранённого снимка месяца (из entry.data, не из workouts).
  const [recap, setRecap] = React.useState<{
    mode: 'month' | 'year';
    anchorIso: string;
    archive?: RecapArchiveEntry;
  } | null>(null);
  const [units, setUnits] = React.useState<ProfileUnits>(() => getProfileUnits());
  const [recapArchive, setRecapArchive] = React.useState<RecapArchiveEntry[]>(() => {
    try {
      return loadRecapArchive();
    } catch {
      return [];
    }
  });

  // SSR-safe: архив читаем после монтирования (refresh), единицы — из профиля (fallback metric).
  React.useEffect(() => {
    setUnits(getProfileUnits());
    try {
      setRecapArchive(loadRecapArchive());
    } catch {
      setRecapArchive([]);
    }
  }, []);

  const closeRecap = () => {
    setRecap(null);
    try {
      setRecapArchive(loadRecapArchive());
    } catch {
      setRecapArchive([]);
    }
  };

  const loading = !Array.isArray(hub.historyWorkouts);
  const workouts = React.useMemo<WorkoutLog[]>(
    () =>
      (Array.isArray(hub.historyWorkouts) ? hub.historyWorkouts : [])
        .filter((w): w is WorkoutLog => !!w && typeof w === 'object')
        .slice()
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))),
    [hub.historyWorkouts],
  );

  const range = React.useMemo(() => periodRange(period, anchor), [period, anchor]);
  const periodWorkouts = React.useMemo(() => workoutsForPeriod(workouts, period, anchor), [workouts, period, anchor]);
  const prevWorkouts = React.useMemo(
    () => (period === 'all' ? [] : filterWorkoutsByRange(workouts, range.prevFrom, range.prevTo)),
    [workouts, period, range.prevFrom, range.prevTo],
  );
  const baselineWorkouts = React.useMemo(() => {
    if (!range.from) return [];
    return workouts.filter((w) => {
      const d = String(w?.date || '').slice(0, 10);
      return !!d && d < range.from;
    });
  }, [workouts, range.from]);

  const summary = React.useMemo<WorkoutSummary>(
    () => buildWorkoutSummary(periodWorkouts, baselineWorkouts),
    [periodWorkouts, baselineWorkouts],
  );
  const kpi = React.useMemo<SummaryKpi>(
    () => buildSummaryKpi(periodWorkouts, prevWorkouts, { baselineWorkouts, summary }),
    [periodWorkouts, prevWorkouts, baselineWorkouts, summary],
  );

  const rawGoal = Number(hub.daysPerWeek);
  const goalWeeks = Number.isFinite(rawGoal) && rawGoal > 0 ? Math.round(rawGoal) : null;

  // S3: сезонный баннер «Год в цифрах» (декабрь — текущий год, январь — прошлый).
  const todayMonth = Number(today.slice(5, 7));
  const seasonalReviewYear = todayMonth === 1 ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4));
  const yearBannerData = React.useMemo(() => {
    if (todayMonth !== 12 && todayMonth !== 1) return null;
    try {
      const res = buildYearInReview(workouts, seasonalReviewYear, today, goalWeeks ?? null);
      return res && res.eligible ? res : null;
    } catch {
      return null;
    }
  }, [todayMonth, seasonalReviewYear, workouts, today, goalWeeks]);

  const streak = React.useMemo(
    () => streakWeeks(workouts, goalWeeks ?? undefined, today),
    [workouts, goalWeeks, today],
  );
  const strip = React.useMemo(
    () => weekStrip(workouts, period === 'week' ? range.from : today, today),
    [workouts, period, range.from, today],
  );
  const stripSessions = strip.reduce((acc, cell) => acc + cell.sessions, 0);
  const currentWeekFrom = weekRangeFor(today).from;
  const currentWeekSessions = workouts.filter((w) => {
    const d = String(w?.date || '').slice(0, 10);
    return !!d && d >= currentWeekFrom && d <= weekRangeFor(today).to;
  }).length;

  const gender = hub.linked?.profile?.settings?.personal?.sex === 'female' ? 'female' : 'male';

  const weekPlan = React.useMemo<WeekPlanDayInput[] | null>(() => {
    const plan = hub.trainingOutput?.plan;
    if (!Array.isArray(plan) || plan.length === 0) return null;
    const days: WeekPlanDayInput[] = [];
    for (const d of plan) {
      if (!d) continue;
      const exercises = (Array.isArray(d.exercises) ? d.exercises : [])
        .map((e) => ({
          name: e?.name,
          exerciseId: e?.id,
          muscleGroup: (e as { targetMuscle?: string; group?: string })?.targetMuscle || e?.group,
          targetSets: Math.max(0, Math.round(Number(e?.sets) || 0)),
        }))
        .filter((e) => e.targetSets > 0);
      if (exercises.length > 0) days.push({ label: d.name, exercises });
    }
    return days.length > 0 ? days : null;
  }, [hub.trainingOutput]);

  const planVsActual = React.useMemo(() => {
    if (!weekPlan || period !== 'week' || range.from !== currentWeekFrom) return null;
    try {
      const res = compareWeekPlanVsActual(weekPlan, periodWorkouts);
      return res && !res.empty ? res : null;
    } catch {
      return null;
    }
  }, [weekPlan, period, range.from, currentWeekFrom, periodWorkouts]);

  const nextPlan = React.useMemo(() => buildNextSessionPlan(summary, 4), [summary]);
  const topExercises = React.useMemo(() => (summary.exercises || []).slice(0, 5), [summary]);
  const periodPrs = React.useMemo(() => (summary.prs || []).slice(0, 6), [summary]);
  const totalPrs = kpi.prs;

  const nextDisabled = period !== 'all' && range.to >= today;
  const historySpan = React.useMemo(() => {
    const dates = workouts
      .map((w) => String(w?.date || '').slice(0, 10))
      .filter(Boolean)
      .sort();
    if (dates.length === 0) return '';
    const first = dates[0];
    const last = dates[dates.length - 1];
    if (first === last) return fmtDay(first);
    return `${fmtDay(first)} — ${fmtDay(last)}`;
  }, [workouts]);

  const shareLabel = React.useMemo(() => {
    if (period === 'all') return 'Всё время';
    return range.label;
  }, [period, range.label]);

  const handleShare = async () => {
    if (shareBusy) return;
    setShareBusy(true);
    setShareOutcome(null);
    try {
      let rows: BodyMapRow[] = [];
      try {
        rows = buildBodyMapRows(summary.muscles, {
          level: hub.level,
          weeks: Math.max(1, (summary.weeks || []).length),
        });
      } catch {
        rows = [];
      }
      const muscles = rows
        .filter((r) => r.hasData && r.onMap)
        .slice(0, 5)
        .map((r) => ({
          label: r.label,
          color: r.color,
          value: r.hasSetData ? r.weeklySets : r.intensity || 0,
          valueText: r.hasSetData ? `${fmtDecimal(r.weeklySets)} подх/нед` : `${r.intensity ?? 0}%`,
        }));
      const noTime = !(kpi.durationMin > 0) || kpi.durationMeasuredSessions <= 0;
      const canvas = renderSummaryShareCanvas({
        periodLabel: shareLabel,
        kpi,
        timeText: noTime ? 'нет данных' : `${fmtInt(kpi.durationMin)} мин`,
        units,
        muscles,
        prs: (summary.prs || []).slice(0, 3).map((p) => ({
          exercise: p.exercise,
          set: fmtSet(p.weight, p.reps, units),
          e1rm: p.e1rm,
        })),
      });
      const blob = canvas ? await canvasToPngBlob(canvas) : null;
      if (!blob) {
        setShareOutcome('failed');
        setShareBusy(false);
        return;
      }
      const outcome = await saveBlobApk(`he-itogi-${period}-${today}.png`, blob);
      setShareOutcome(outcome);
    } catch {
      setShareOutcome('failed');
    } finally {
      setShareBusy(false);
    }
  };

  const header = (
    <header style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, lineHeight: 1.2 }}>Итоги</h2>
      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.4, ...MUTED }}>
        Периоды, карта мышц, рекорды и следующий шаг — только из записанных тренировок.
      </p>
    </header>
  );

  const rootStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    boxSizing: 'border-box',
    color: 'var(--text, white)',
  };

  // Архив снимков месяцев: показываем и при пустой текущей истории — снимок
  // открывается из entry.data, а не пересчитывается по workouts.
  const recapArchiveRow =
    recapArchive.length > 0 ? (
      <div
        data-testid="recap-archive"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', minWidth: 0 }}
      >
        <span style={{ fontSize: 11, fontWeight: 700, ...MUTED }}>Архив:</span>
        {recapArchive.map((entry) => (
          <button
            key={entry.ym}
            type="button"
            data-testid={`recap-archive-${entry.ym}`}
            onClick={() => setRecap({ mode: 'month', anchorIso: `${entry.ym}-15`, archive: entry })}
            style={{
              ...FOCUS_BTN,
              padding: '8px 12px',
              border: '1px solid var(--border, rgba(120, 180, 255, 0.18))',
              background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
              color: 'var(--text, white)',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {entry.label || entry.ym}
          </button>
        ))}
      </div>
    ) : null;

  const recapOverlay = recap ? (
    <TrainingRecapOverlay
      mode={recap.mode}
      anchorIso={recap.anchorIso}
      workouts={workouts}
      goalWeeks={goalWeeks}
      archiveEntry={recap.archive ?? null}
      onClose={closeRecap}
    />
  ) : null;

  if (loading) {
    return (
      <div style={rootStyle} data-summary-hub="1">
        {header}
        <div style={CARD} role="status">
          Загружаем итоги…
        </div>
      </div>
    );
  }

  if (workouts.length === 0) {
    return (
      <div style={rootStyle} data-summary-hub="1">
        {header}
        <div
          style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}
          role="status"
        >
          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>Пока нет тренировок — запишите первую</div>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.45, ...MUTED }}>
            После первой записи здесь появятся итоги недели, карта мышц, рекорды и серия недель.
          </p>
          {typeof hub.onGoRecord === 'function' && (
            <button
              type="button"
              onClick={() => hub.onGoRecord?.()}
              style={{
                ...FOCUS_BTN,
                width: '100%',
                padding: '10px 16px',
                border: 'none',
                background: 'var(--accent, currentColor)',
                color: 'var(--accent-contrast, black)',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              Записать тренировку
            </button>
          )}
        </div>
        {recapArchiveRow}
        {recapOverlay}
      </div>
    );
  }

  const delta = kpi.delta;
  const noTime = !(kpi.durationMin > 0) || kpi.durationMeasuredSessions <= 0;
  const timeValue = noTime ? 'нет данных' : `${fmtInt(kpi.durationMin)} мин`;
  const timeSub = noTime
    ? 'длительность не записана'
    : [
        kpi.avgSessionMin != null ? `ср. ${fmtDecimal(kpi.avgSessionMin)} мин` : '',
        kpi.densityKgPerMin != null ? fmtDensity(kpi.densityKgPerMin, units) : '',
      ]
        .filter(Boolean)
        .join(' · ');

  interface KpiTileDef {
    id: string;
    label: string;
    value: string;
    sub?: string;
    deltaText?: string;
    deltaTone?: string;
  }

  const showDelta = period !== 'all';
  const tiles: KpiTileDef[] = [
    {
      id: 'sessions',
      label: 'Тренировки',
      value: fmtInt(kpi.sessions),
      sub: kpi.trainingDays > 1 ? `дней с тренировкой: ${fmtInt(kpi.trainingDays)}` : undefined,
      deltaText: showDelta ? deltaLine(delta?.sessions, 'sessions') : undefined,
      deltaTone: deltaColor(delta?.sessions),
    },
    {
      id: 'tonnage',
      label: 'Тоннаж',
      value: fmtTonnage(kpi.tonnageKg, units),
      sub: kpi.tonnageKg > 0 ? 'внешний вес × повторы' : 'только свой вес — вне тоннажа',
      deltaText: showDelta ? deltaLine(delta?.tonnageKg, 'tonnage', units) : undefined,
      deltaTone: deltaColor(delta?.tonnageKg),
    },
    {
      id: 'sets',
      label: 'Подходы',
      value: fmtInt(kpi.sets),
      sub: kpi.sessions > 0 ? `ср. ${fmtDecimal(kpi.sets / Math.max(1, kpi.sessions))} / трен.` : undefined,
      deltaText: showDelta ? deltaLine(delta?.sets, 'sets') : undefined,
      deltaTone: deltaColor(delta?.sets),
    },
    {
      id: 'time',
      label: 'Время',
      value: timeValue,
      sub: timeSub,
      deltaText: showDelta ? (noTime ? 'нет данных' : deltaLine(delta?.durationMin, 'minutes')) : undefined,
      deltaTone: noTime ? 'var(--text-dim, white)' : deltaColor(delta?.durationMin),
    },
    {
      id: 'prs',
      label: 'Рекорды',
      value: fmtInt(kpi.prs),
      sub: kpi.prs > 0 ? 'новых рекордов e1RM' : 'без новых рекордов',
      deltaText: showDelta ? deltaLine(delta?.prs, 'prs') : undefined,
      deltaTone: deltaColor(delta?.prs),
    },
  ];

  return (
    <div style={rootStyle} data-summary-hub="1">
      {header}

      {/* ── Сезонный баннер «Год в цифрах» (декабрь–январь, только при eligibility) ── */}
      {yearBannerData ? (
        <div data-testid="year-in-review-banner" style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>Год в цифрах готов</div>
          <p
            style={{
              margin: 0,
              fontSize: 12,
              lineHeight: 1.45,
              ...MUTED,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {yearBannerData.year}: тренировок {fmtInt(yearBannerData.workouts)} · тоннаж{' '}
            {yearBannerData.tonnageKg > 0 ? fmtTonnage(yearBannerData.tonnageKg, units) : 'без внешнего веса'}
          </p>
          <button
            type="button"
            data-testid="year-in-review-open"
            onClick={() => setRecap({ mode: 'year', anchorIso: `${yearBannerData.year}-12-31` })}
            style={{
              ...FOCUS_BTN,
              alignSelf: 'flex-start',
              padding: '10px 14px',
              border: '1px solid var(--accent, currentColor)',
              background: 'var(--accent-dim, rgba(255,255,255,0.06))',
              color: 'var(--accent, currentColor)',
              fontSize: 13,
              fontWeight: 800,
            }}
          >
            Открыть «Год в цифрах»
          </button>
        </div>
      ) : null}

      {/* ── Период + листание ── */}
      <div style={CARD}>
        <div
          role="group"
          aria-label="Период итогов"
          style={{
            display: 'flex',
            gap: 4,
            padding: 4,
            borderRadius: 14,
            background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
            border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
            boxSizing: 'border-box',
          }}
        >
          {SUMMARY_PERIODS.map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                data-period={p.id}
                aria-pressed={active}
                onClick={() => setPeriod(p.id)}
                style={{
                  ...FOCUS_BTN,
                  flex: '1 1 0',
                  minWidth: 0,
                  padding: '8px 4px',
                  borderRadius: 10,
                  border: active ? '1px solid var(--accent, currentColor)' : '1px solid transparent',
                  background: active ? 'var(--accent-dim, rgba(255,255,255,0.08))' : 'transparent',
                  color: active ? 'var(--accent, currentColor)' : 'var(--text, white)',
                  fontSize: 12,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginTop: 8,
            minWidth: 0,
          }}
        >
          {period !== 'all' ? (
            <button
              type="button"
              aria-label="Предыдущий период"
              onClick={() => setAnchor(range.prevAnchor)}
              style={{
                ...FOCUS_BTN,
                width: 44,
                height: 44,
                flex: '0 0 44px',
                border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                color: 'var(--text, white)',
                fontSize: 20,
                lineHeight: 1,
              }}
            >
              ‹
            </button>
          ) : null}
          <div style={{ flex: '1 1 auto', minWidth: 0, textAlign: 'center' }}>
            <div
              aria-live="polite"
              style={{ fontSize: 13, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}
            >
              {range.label}
              {period === 'all' && historySpan ? <span style={{ fontWeight: 600 }}> · {historySpan}</span> : null}
            </div>
            <div style={{ fontSize: 11, ...MUTED, lineHeight: 1.3 }}>
              {PERIOD_HINT[period]}
              {periodWorkouts.length > 0 ? ` · ${ruCount(periodWorkouts.length, RU_SESSIONS)}` : ''}
            </div>
          </div>
          {period !== 'all' ? (
            <button
              type="button"
              aria-label="Следующий период"
              aria-disabled={nextDisabled || undefined}
              disabled={nextDisabled}
              onClick={() => {
                if (!nextDisabled) setAnchor(range.nextAnchor);
              }}
              style={{
                ...FOCUS_BTN,
                width: 44,
                height: 44,
                flex: '0 0 44px',
                border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                color: 'var(--text, white)',
                fontSize: 20,
                lineHeight: 1,
                opacity: nextDisabled ? 0.35 : 1,
                cursor: nextDisabled ? 'default' : 'pointer',
              }}
            >
              ›
            </button>
          ) : null}
        </div>
      </div>

      {periodWorkouts.length === 0 ? (
        <div style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 6 }} role="status">
          <div style={{ fontSize: 14, fontWeight: 800 }}>За этот период тренировок нет</div>
          <div style={{ fontSize: 12, lineHeight: 1.45, ...MUTED }}>
            Выберите другой период стрелками или переключателем выше — итоги считаются только по записанным тренировкам.
          </div>
          <button
            type="button"
            onClick={() => {
              setPeriod('all');
              setAnchor(today);
            }}
            style={{
              ...FOCUS_BTN,
              alignSelf: 'flex-start',
              padding: '8px 14px',
              border: '1px solid var(--accent, currentColor)',
              background: 'var(--accent-dim, rgba(255,255,255,0.06))',
              color: 'var(--accent, currentColor)',
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            Показать всё время
          </button>
        </div>
      ) : (
        <>
          {/* ── Hero-плитки ── */}
          <div style={CARD}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                gap: 8,
              }}
            >
              {tiles.map((tile) => (
                <div
                  key={tile.id}
                  data-kpi={tile.id}
                  style={{
                    background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                    border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                    borderRadius: 14,
                    padding: '10px 12px',
                    minWidth: 0,
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 600, ...MUTED, marginBottom: 2 }}>{tile.label}</div>
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 800,
                      lineHeight: 1.15,
                      fontVariantNumeric: 'tabular-nums',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {tile.value}
                  </div>
                  {tile.sub && <div style={{ fontSize: 10, lineHeight: 1.3, marginTop: 2, ...MUTED }}>{tile.sub}</div>}
                  {tile.deltaText && (
                    <div
                      data-kpi-delta={tile.id}
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        lineHeight: 1.3,
                        marginTop: 4,
                        color: tile.deltaTone || 'var(--text-dim, white)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {tile.deltaText}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* ── Регулярность ── */}
          <div style={CARD} aria-label="Регулярность">
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 8,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Регулярность</h3>
              <span style={{ fontSize: 11, ...MUTED }}>
                {period === 'week' ? 'Неделя ' + range.label : 'Текущая неделя'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }}>
              <div style={{ flex: '1 1 210px', minWidth: 0 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
                  {strip.map((cell) => (
                    <div
                      key={cell.date}
                      role="img"
                      aria-label={`${cell.weekday} ${cell.dayOfMonth}: ${
                        cell.sessions > 0 ? ruCount(cell.sessions, RU_SESSIONS) : 'отдых'
                      }`}
                      title={`${cell.weekday} ${cell.dayOfMonth} — ${cell.sessions > 0 ? ruCount(cell.sessions, RU_SESSIONS) : 'отдых'}`}
                      style={{
                        minWidth: 0,
                        minHeight: 50,
                        padding: '4px 2px',
                        borderRadius: 10,
                        textAlign: 'center',
                        boxSizing: 'border-box',
                        background: cell.trained ? 'var(--accent-dim, rgba(255,255,255,0.08))' : 'transparent',
                        border: cell.isToday
                          ? '1px solid var(--accent, currentColor)'
                          : '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                        opacity: cell.isFuture ? 0.45 : 1,
                      }}
                    >
                      <div style={{ fontSize: 9, fontWeight: 700, ...MUTED, lineHeight: 1.2 }}>{cell.weekday}</div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          lineHeight: 1.25,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {cell.dayOfMonth}
                      </div>
                      <div
                        style={{
                          fontSize: 9,
                          fontWeight: 800,
                          lineHeight: 1.2,
                          color: cell.trained ? 'var(--accent, currentColor)' : 'var(--text-dim, white)',
                          opacity: cell.trained ? 1 : 0.55,
                        }}
                      >
                        {cell.trained ? cell.sessions : '·'}
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 10, marginTop: 6, lineHeight: 1.35, ...MUTED }}>
                  За эту неделю: {stripSessions > 0 ? ruCount(stripSessions, RU_SESSIONS) : 'тренировок нет'}
                  {goalWeeks ? ` · цель ${goalWeeks} трен./нед` : ''}
                </div>
              </div>

              <div
                style={{
                  flex: '0 1 160px',
                  minWidth: 140,
                  padding: '10px 12px',
                  borderRadius: 14,
                  background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                  border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 600, ...MUTED, marginBottom: 2 }}>Серия недель</div>
                <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>
                  {ruCount(streak, RU_WEEKS)}
                </div>
                <div style={{ fontSize: 10, lineHeight: 1.35, marginTop: 4, ...MUTED }}>
                  {goalWeeks
                    ? `цель ${goalWeeks} трен./нед · на этой неделе ${currentWeekSessions} из ${goalWeeks}`
                    : 'без цели — считаем недели с тренировками'}
                </div>
              </div>
            </div>
          </div>

          {/* ── Карта мышц ── */}
          <BodyMuscleMap
            summary={summary}
            gender={gender}
            level={hub.level}
            exercises={summary.exercises}
            style={{ borderRadius: 18 }}
          />

          {/* ── Рекорды периода ── */}
          <div style={CARD}>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 6,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Рекорды периода</h3>
              <span style={{ fontSize: 11, ...MUTED }}>
                {periodPrs.length > 0 ? `новых: ${fmtInt(totalPrs)}` : 'рост расчётного 1RM'}
              </span>
            </div>
            {periodPrs.length === 0 ? (
              <div style={{ fontSize: 12, lineHeight: 1.45, ...MUTED }}>
                Новых рекордов за период нет.
                {summary.workouts <= 1 ? ' Первый результат упражнения становится базой для будущих рекордов.' : ''}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {periodPrs.map((p, i) => (
                  <div
                    key={`${p.exercise}_${p.date}_${i}`}
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 8,
                      flexWrap: 'wrap',
                      minWidth: 0,
                      fontSize: 12,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setExerciseSheet(String(p.exercise || ''))}
                      aria-label={`История упражнения: ${p.exercise}`}
                      style={{
                        flex: '1 1 110px',
                        minWidth: 0,
                        minHeight: 32,
                        padding: '4px 0',
                        textAlign: 'left',
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text, white)',
                        font: 'inherit',
                        fontWeight: 700,
                        cursor: 'pointer',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.exercise}
                    </button>
                    <span style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {fmtSet(p.weight, p.reps, units)}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: 'var(--accent, currentColor)',
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      e1RM {fmtE1rm(p.e1rm, units)}
                    </span>
                    {p.deltaPct != null && Number.isFinite(p.deltaPct) && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: VOLUME_STATUS_COLOR.optimal,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        +{String(p.deltaPct).replace('.', ',')}%
                      </span>
                    )}
                    <span style={{ fontSize: 10, ...MUTED, whiteSpace: 'nowrap' }}>{fmtDay(p.date)}</span>
                  </div>
                ))}
                {totalPrs > periodPrs.length && (
                  <div style={{ fontSize: 10, ...MUTED }}>и ещё {totalPrs - periodPrs.length} рекордов</div>
                )}
              </div>
            )}
          </div>

          {/* ── Топ упражнений ── */}
          <div style={CARD}>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 6,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Топ упражнений</h3>
              <span style={{ fontSize: 11, ...MUTED }}>по объёму за период</span>
            </div>
            {topExercises.length === 0 ? (
              <div style={{ fontSize: 12, ...MUTED }}>За период нет упражнений с подходами.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {topExercises.map((e, i) => (
                  <div
                    key={`${e.name}_${e.muscle}_${i}`}
                    style={{
                      padding: '8px 0',
                      borderBottom:
                        i === topExercises.length - 1 ? 'none' : '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
                      <button
                        type="button"
                        onClick={() => setExerciseSheet(String(e.name || ''))}
                        aria-label={`История и рекорды упражнения: ${e.name}`}
                        style={{
                          flex: '1 1 auto',
                          minWidth: 0,
                          minHeight: 32,
                          padding: '4px 0',
                          textAlign: 'left',
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text, white)',
                          font: 'inherit',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {e.name}
                      </button>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {fmtInt(e.sets)} подх.
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '2px 10px',
                        fontSize: 10,
                        marginTop: 3,
                        ...MUTED,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span>{e.muscleLabel}</span>
                      <span>
                        лучший{' '}
                        {e.topSetWeight > 0
                          ? fmtSet(e.topSetWeight, e.topSetReps, units)
                          : fmtSet(e.bestWeight, e.bestReps, units)}
                      </span>
                      {e.bestE1RM > 0 && <span>e1RM {fmtE1rm(e.bestE1RM, units)}</span>}
                      {e.tonnageKg > 0 && <span>{fmtTonnage(e.tonnageKg, units)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── План → факт (только для текущей недели, если есть план) ── */}
          {planVsActual && (
            <div style={CARD}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginBottom: 6,
                }}
              >
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>План → факт</h3>
                <span style={{ fontSize: 11, ...MUTED }}>
                  {planVsActual.setsPct != null
                    ? `выполнено ${String(planVsActual.setsPct).replace('.', ',')}% подходов`
                    : 'план и факт'}
                </span>
              </div>
              <div style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', marginBottom: 6 }}>
                План <b>{fmtInt(planVsActual.plannedSets)}</b> подх. → факт{' '}
                <b style={{ color: 'var(--accent, currentColor)' }}>{fmtInt(planVsActual.actualSets)}</b> подх.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {planVsActual.rows.slice(0, 4).map((row) => (
                  <div
                    key={row.muscle}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 0,
                      fontSize: 11,
                    }}
                  >
                    <span
                      style={{
                        flex: '1 1 auto',
                        minWidth: 0,
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {row.label}
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', ...MUTED }}>
                      {fmtInt(row.plannedSets)} → {fmtInt(row.actualSets)}
                    </span>
                    <span
                      style={{
                        minWidth: 44,
                        textAlign: 'right',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color:
                          row.setsDelta === 0
                            ? VOLUME_STATUS_COLOR.optimal
                            : row.setsDelta > 0
                              ? VOLUME_STATUS_COLOR.below_mev
                              : VOLUME_STATUS_COLOR.approaching_mrv,
                      }}
                    >
                      {row.setsPct != null ? `${String(row.setsPct).replace('.', ',')}%` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Следующая сессия ── */}
          <div style={CARD}>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 6,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Следующая сессия</h3>
              <span style={{ fontSize: 11, ...MUTED }}>двойная прогрессия по лучшему подходу</span>
            </div>
            {nextPlan.length === 0 ? (
              <div style={{ fontSize: 12, lineHeight: 1.45, ...MUTED }}>
                Пока мало данных для плана следующей сессии — запишите тренировку с весом и повторами.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {nextPlan.map((it) => {
                  const deload = it.kind === 'deload';
                  const fromText = planSetText(it.from, units);
                  const toText = planSetText(it.to, units);
                  const noteText = planNoteText(it.note, units);
                  return (
                    <div
                      key={it.name}
                      title={noteText}
                      aria-label={`${it.name}: ${fromText} → ${toText}. ${noteText}`}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 8,
                        flexWrap: 'wrap',
                        minWidth: 0,
                        padding: '6px 8px',
                        borderRadius: 10,
                        background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                        border: '1px solid var(--border, rgba(120, 180, 255, 0.12))',
                        fontSize: 11,
                      }}
                    >
                      <span
                        style={{
                          flex: '1 1 110px',
                          minWidth: 0,
                          fontWeight: 700,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {it.name}
                      </span>
                      <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', ...MUTED }}>
                        {fromText} →
                      </span>
                      <span
                        style={{
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                          color: deload ? VOLUME_STATUS_COLOR.approaching_mrv : VOLUME_STATUS_COLOR.optimal,
                        }}
                      >
                        {toText}
                      </span>
                    </div>
                  );
                })}
                <div style={{ fontSize: 10, lineHeight: 1.35, ...MUTED }}>
                  Цель считается от лучшего подхода периода по e1RM. Подход с плато получает разгрузку 90%.
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Отчёт тренеру / AI-ready JSON (только реальные данные периода) ── */}
      {!loading && periodWorkouts.length > 0 && (
        <SummaryReportActions workouts={periodWorkouts} periodLabel={range.label} level={hub.level} goal={hub.goal} />
      )}

      {/* ── Месяц / Год в цифрах (S3): слайды-итоги + PNG-карточка ── */}
      {!loading && workouts.length > 0 && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              data-testid="summary-open-recap-month"
              onClick={() => setRecap({ mode: 'month', anchorIso: period === 'month' ? anchor : today })}
              style={{
                ...FOCUS_BTN,
                flex: '1 1 150px',
                padding: '10px 14px',
                border: '1px solid var(--border, rgba(120, 180, 255, 0.18))',
                background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                color: 'var(--text, white)',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              📅 Месяц в цифрах
            </button>
            <button
              type="button"
              data-testid="summary-open-recap-year"
              onClick={() => setRecap({ mode: 'year', anchorIso: period === 'year' ? anchor : today })}
              style={{
                ...FOCUS_BTN,
                flex: '1 1 150px',
                padding: '10px 14px',
                border: '1px solid var(--border, rgba(120, 180, 255, 0.18))',
                background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
                color: 'var(--text, white)',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              🗓 Год в цифрах
            </button>
          </div>
          {recapArchiveRow}
        </>
      )}

      {/* ── Действия ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {onOpenReport && (
          <button
            type="button"
            onClick={onOpenReport}
            style={{
              ...FOCUS_BTN,
              flex: '1 1 150px',
              padding: '10px 14px',
              border: '1px solid var(--accent, currentColor)',
              background: 'var(--accent, currentColor)',
              color: 'var(--accent-contrast, black)',
              fontSize: 13,
              fontWeight: 800,
            }}
          >
            Полный отчёт →
          </button>
        )}
        <button
          type="button"
          onClick={handleShare}
          disabled={shareBusy}
          aria-busy={shareBusy || undefined}
          style={{
            ...FOCUS_BTN,
            flex: '1 1 150px',
            padding: '10px 14px',
            border: '1px solid var(--border, rgba(120, 180, 255, 0.18))',
            background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
            color: 'var(--text, white)',
            fontSize: 13,
            fontWeight: 800,
            opacity: shareBusy ? 0.6 : 1,
          }}
        >
          {shareBusy ? 'Готовим PNG…' : 'Поделиться PNG'}
        </button>
      </div>
      {shareOutcome && (
        <div role="status" aria-live="polite" style={{ fontSize: 11, fontWeight: 700, ...MUTED }}>
          {shareOutcomeLabel(shareOutcome)}
        </div>
      )}
      <ExerciseHistorySheet
        exerciseName={exerciseSheet}
        historyWorkouts={workouts}
        onClose={() => setExerciseSheet(null)}
      />
      {recapOverlay}
    </div>
  );
};

export default DiarySummaryHub;
