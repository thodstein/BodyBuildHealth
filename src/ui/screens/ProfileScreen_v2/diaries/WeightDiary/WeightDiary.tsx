import React, { useEffect, useMemo, useRef, useState } from 'react';
import { colors, withAlpha } from '../../ui';
import { diaryDarkTokens } from '../diary-page-styles';
import { NativeIcon } from '../../../../native/NativeIcons';
import { DiaryHeader } from '../DiaryHeader';
import { saveCsvApk, printHtmlApk } from '../../../../../core/apk-share';
import { isIsoDate, localIsoDate } from '../../../../../core/local-date';
import { buildCsv, normalizeCsvHeader, parseCsv, unwrapCsvFormula } from '../../diary-csv';
import { AddBodyMeasurementsModal } from '../../diary-modals';
import {
  getWeightLog,
  saveWeightLog,
  migrateWeightLogLegacy,
  getWeightLogArchived,
  getWeightLogWithPhotos,
  normalizeWeightEntry,
  type WeightEntry,
} from '../../../../../engines/profile-store';
import {
  migrateWeightPhotosFromLocalStorage,
  getAllWeightPhotosSnapshot,
  clearAllWeightPhotos,
  restoreWeightPhotos,
  type WeightPhotoRecord,
} from '../../../../../engines/weight-photo-store';
import {
  getFreshInstallSettings,
  getProfile,
  updateSection,
  useProfileRefresh,
} from '../../../../../core/profile-manager';
import {
  displayWeightFixed,
  getProfileUnits,
  heightInputUnitLabel,
  lengthFromDisplay,
  lengthToDisplay,
  weightFromDisplay,
  weightRateToDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from '../../diary-units';
import { toastStore } from '../../../../../core/toast';
import { useAndroidBackHandler } from '../../../../../core/use-android-back';
import { ConfirmDialogProvider, useConfirmDialog } from '../../../TrainingScreen_parts/ConfirmDialog';
import { strengthDiary } from '../../../../../engines/strength-diary.engine';
import { generateInsights, type DiarySession, type DiarySet } from '../../../../../engines/diary-insights.engine';
import { ruCount, RU_ENTRIES } from '../../../../../engines/ru-plural';
import { projectWeight, calcFFMI } from '../../../../../engines/body-composition.engine';
import {
  buildWeeklyHistogram,
  compareWithLastWeek,
  computeDistribution,
  computeExtremes,
  computeStreak,
  crossCorrelation,
  daysToTarget,
  detectAnomalies,
  exportSvgAsFile,
  exportSvgAsPng,
  filterByRange,
  fitLinearTrend,
  laggedCorrelation,
  movingAverage,
  monthlySummaries,
  paceToTarget,
  paginate,
  projectToDate,
  sortEntries,
  todayIso,
  weeklySummaries,
  weightHeatmap,
  escapeHtml,
  type DiaryEntryLike,
  type SortState,
} from '../../diary-helpers';
import { exportAllDiariesPdf, type DiaryExportData } from '../../diary-helpers';
import type { DiaryWindowProps } from '../../DiaryWindow';
import { WeightDiaryVisuals } from './WeightDiary.visuals';
import { applyWeightGoalMeta } from '../../weight-goal-meta';
import {
  OverlayChart,
  ChartLegend,
  FIELD_COLORS,
  FIELD_LABELS,
  PERCENT_FIELDS,
  type OverlayChartProps,
} from './WeightChart';
import { AnimatedCounter } from '@/ui/components/AnimatedCounter';
import {
  c,
  FONT,
  card,
  tile,
  sectionHeader,
  btn,
  btnPrimary,
  segWrap,
  segBtn,
  chip,
  input,
  group,
  metricLabel,
  metricValue,
  metricDelta,
  tnum,
} from './design';
import {
  rowsInRange,
  deltaVsPrev,
  timeOfDayBreakdown,
  fmtSigned,
  goalProgressSafe,
  goalDirection,
  preferMorning,
  csvEscape,
  type RangeKey,
} from './weight-insights';
import { pick, useLocale, type Locale } from '../../profile-i18n';
import {
  lengthDisplayUnit,
  weightDiaryDate,
  weightDiaryShortDate,
  weightDisplayUnit,
  weightFieldLabel,
  weightRateUnit,
} from './weight-i18n';

if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `
  @keyframes wd-fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes wd-slide { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: translateX(0); } }
  @keyframes wd-pop { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.05); } }
  .wd-diary { font-family: ${FONT}; -webkit-font-smoothing: antialiased; }
  .wd-card { animation: wd-fade 0.3s ease; }
  .wd-diary details > summary { list-style: none; }
  .wd-diary details > summary::-webkit-details-marker { display: none; }
  .wd-diary::-webkit-scrollbar { width: 8px; }
  .wd-diary::-webkit-scrollbar-track { background: transparent; }
  .wd-diary::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.14); border-radius: 999px; }
  .wd-diary::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.24); }
  .wd-table-wrap::-webkit-scrollbar { height: 6px; }
  .wd-table-wrap::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.14); border-radius: 999px; }
  @media (max-width: 560px) {
    .wd-chart-wrap svg { min-height: 180px; }
    .wd-table-wrap { overflow-x: visible !important; }
    .wd-table-wrap table { min-width: 0 !important; }
    .wd-table-wrap thead { display: none; }
    .wd-table-wrap tbody tr { display: block; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; margin-bottom: 10px; padding: 10px 12px; background: #1c1c1e; }
    .wd-table-wrap td { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 5px 2px !important; border-bottom: 1px dashed rgba(255,255,255,0.06); }
    .wd-table-wrap td:last-child { border-bottom: none; }
    .wd-table-wrap td::before { content: attr(data-label); color: #ffffff; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.3px; flex-shrink: 0; }
    .wd-table-wrap td[data-label="Заметка"], .wd-table-wrap td[data-label="Note"] { flex-direction: column; align-items: flex-start; }
  }
`;
  document.head.appendChild(style);
}

/* ── Мини-спарклайн тренда в таблице ── */

const TrendSpark: React.FC<{ row: WeightEntry; rows: WeightEntry[]; goalDir: 1 | -1 | 0; locale?: Locale }> = ({
  row,
  rows,
  goalDir,
  locale = 'ru',
}) => {
  const win = rows
    .filter((r) => r.date <= row.date)
    .slice(0, 7)
    .reverse();
  if (win.length < 2) return <span style={{ color: c.text3, fontSize: 11 }}>—</span>;
  const min = Math.min(...win.map((w) => w.weight));
  const max = Math.max(...win.map((w) => w.weight));
  const span = max - min || 1;
  const pts = win.map((w, i) => [i * 11, 16 - ((w.weight - min) / span) * 14] as const);
  const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const trend = win[win.length - 1].weight - win[0].weight;
  const up = trend >= 0;
  const stroke = goalDir === 0 ? c.blue : up === goalDir > 0 ? c.green : c.red;
  return (
    <svg width="66" height="18" aria-label={pick(locale, 'тренд веса', 'weight trend')}>
      <path d={path} fill="none" stroke={stroke} strokeWidth="1.5" />
      <circle cx={`${pts[pts.length - 1][0]}`} cy={`${pts[pts.length - 1][1]}`} r="2" fill={stroke} />
    </svg>
  );
};

const thStyle: React.CSSProperties = {
  background: 'var(--surface-2, #181d26)',
  padding: '10px 8px',
  textAlign: 'left',
  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: '0.6px',
  textTransform: 'uppercase',
  color: 'var(--text-muted, rgba(248,250,252,0.58))',
};

const sum: React.CSSProperties = {
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 44,
  fontSize: 13,
  fontWeight: 600,
  color: c.text,
  padding: '2px 0',
  userSelect: 'none',
  fontFamily: FONT,
};

const ARCHIVE_PAGE_SIZE = 50;

const FIELDS = [
  'weight',
  'waistCm',
  'chestCm',
  'hipCm',
  'shoulderCm',
  'bicepCm',
  'bicepLeftCm',
  'bicepRightCm',
  'thighCm',
  'thighLeftCm',
  'thighRightCm',
  'calfCm',
  'calfLeftCm',
  'calfRightCm',
  'neckCm',
  'forearmCm',
  'forearmLeftCm',
  'forearmRightCm',
  'bodyFat',
  'muscleMass',
  'waterMass',
] as const;
type Field = (typeof FIELDS)[number];
const KG_FIELDS = new Set<Field>(['weight', 'muscleMass']);
const LENGTH_FIELDS = new Set<Field>([
  'waistCm',
  'chestCm',
  'hipCm',
  'shoulderCm',
  'bicepCm',
  'bicepLeftCm',
  'bicepRightCm',
  'thighCm',
  'thighLeftCm',
  'thighRightCm',
  'calfCm',
  'calfLeftCm',
  'calfRightCm',
  'neckCm',
  'forearmCm',
  'forearmLeftCm',
  'forearmRightCm',
]);
const LABELS: Record<Field, string> = {
  weight: 'Вес',
  waistCm: 'Талия',
  chestCm: 'Грудь',
  hipCm: 'Бёдра',
  shoulderCm: 'Плечи',
  bicepCm: 'Бицепс',
  bicepLeftCm: 'Бицепс L',
  bicepRightCm: 'Бицепс R',
  thighCm: 'Бедро',
  thighLeftCm: 'Бедро L',
  thighRightCm: 'Бедро R',
  calfCm: 'Икры',
  calfLeftCm: 'Икра L',
  calfRightCm: 'Икра R',
  neckCm: 'Шея',
  forearmCm: 'Предплечье',
  forearmLeftCm: 'Предплечье L',
  forearmRightCm: 'Предплечье R',
  bodyFat: '% жира',
  muscleMass: 'Мышечная масса',
  waterMass: 'Вода',
};
const UNIT: Record<Field, string> = {
  weight: 'кг',
  waistCm: 'см',
  chestCm: 'см',
  hipCm: 'см',
  shoulderCm: 'см',
  bicepCm: 'см',
  bicepLeftCm: 'см',
  bicepRightCm: 'см',
  thighCm: 'см',
  thighLeftCm: 'см',
  thighRightCm: 'см',
  calfCm: 'см',
  calfLeftCm: 'см',
  calfRightCm: 'см',
  neckCm: 'см',
  forearmCm: 'см',
  forearmLeftCm: 'см',
  forearmRightCm: 'см',
  bodyFat: '%',
  muscleMass: 'кг',
  waterMass: '%',
};
const esc = escapeHtml;

/** Колонки по умолчанию: без «средних» дублей L/R. */
const DEFAULT_VISIBLE: Field[] = FIELDS.filter((f) => !['bicepCm', 'thighCm', 'calfCm'].includes(f));

interface TrainingState {
  volume: number;
  progress: Awaited<ReturnType<typeof strengthDiary.getWeeklyProgress>>;
  alerts: string[];
  insights: string[];
  volumePoints: { date: string; value: number }[];
}

const loadTraining = async (): Promise<TrainingState> => {
  const logs = await strengthDiary.getWorkoutLogs();
  const sessions: DiarySession[] = logs.map((log) => ({
    sessionId: log.id,
    date: log.date,
    focus: log.split || 'training',
    durationMin: log.duration || 0,
    completed: true,
    terminatedEarly: false,
    sessionVolume: (log.exercises || []).reduce((s, e) => s + (e.totalVolume || 0), 0),
    sessionIntensity: log.overallRPE || 0,
    overallRPE: log.overallRPE || 5,
    notes: log.notes || '',
  }));
  const sets: DiarySet[] = logs.flatMap((log) =>
    (log.exercises || []).flatMap((ex) =>
      (ex.sets || []).map((set, index) => ({
        setId: `${log.id}-${ex.id}-${index}`,
        sessionId: log.id,
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        setIndex: index + 1,
        targetReps: set.reps,
        targetWeight: set.weight,
        actualReps: set.reps,
        actualWeight: set.weight,
        actualRPE: set.rpe || 5,
        actualRIR: set.rir || 0,
        errors: [],
        restSeconds: 0,
        terminatedEarly: false,
      })),
    ),
  );
  const [progress, alerts] = await Promise.all([
    strengthDiary.getWeeklyProgress(),
    strengthDiary.checkProgressionAlerts(),
  ]);
  return {
    volume: progress.at(-1)?.totalVolume || 0,
    progress,
    alerts: alerts.map((x) => x.message),
    insights: generateInsights(sets, sessions).map((x) => x.message),
    volumePoints: logs.map((x) => ({
      date: x.date,
      value: (x.exercises || []).reduce((s, e) => s + (e.totalVolume || 0), 0),
    })),
  };
};

const pointsFor = (rows: WeightEntry[], field: Field): { date: string; value: number }[] =>
  rows.map((r) => ({ date: r.date, value: Number(r[field]) })).filter((x) => Number.isFinite(x.value));

interface ProfilePersonalSnapshot {
  height?: number;
  sex?: 'male' | 'female';
  name?: string;
  weight?: number;
  bodyFat?: number;
}

/**
 * Личные поля профиля: канон he_profile_v2 ({ settings: { personal } }),
 * legacy-плоский personal; на свежей установке в пространстве атлета
 * he_profile_v2 ещё нет — берём seed карточки тренера (getFreshInstallSettings).
 */
function readProfilePersonal(): ProfilePersonalSnapshot {
  let height: number | undefined;
  let sex: 'male' | 'female' | undefined;
  let name: string | undefined;
  let weight: number | undefined;
  let bodyFat: number | undefined;
  try {
    const unifiedRaw = localStorage.getItem('he_profile_v2');
    if (unifiedRaw) {
      const unified = JSON.parse(unifiedRaw);
      const personal = unified?.settings?.personal ?? unified?.personal;
      const h = Number(personal?.height);
      if (Number.isFinite(h) && h > 0) height = h;
      if (personal?.sex === 'female' || personal?.sex === 'male') sex = personal.sex;
      const n = personal?.name ?? unified?.name;
      if (typeof n === 'string' && n.trim()) name = n.trim();
      const w = Number(personal?.weight);
      if (Number.isFinite(w) && w > 0) weight = w;
      const bf = Number(personal?.bodyFat);
      if (Number.isFinite(bf) && bf > 0 && bf < 100) bodyFat = bf;
    }
  } catch {
    /* ignore */
  }
  if (!height || !sex || !name || !weight || !bodyFat) {
    try {
      const fresh = getFreshInstallSettings()?.personal as unknown as Record<string, unknown> | undefined;
      if (fresh) {
        if (!height) {
          const fh = Number(fresh.height);
          if (Number.isFinite(fh) && fh > 0) height = fh;
        }
        if (!sex && (fresh.sex === 'female' || fresh.sex === 'male')) sex = fresh.sex;
        if (!name && typeof fresh.name === 'string' && fresh.name.trim()) name = fresh.name.trim();
        if (!weight) {
          const fw = Number(fresh.weight);
          if (Number.isFinite(fw) && fw > 0) weight = fw;
        }
        if (!bodyFat) {
          const fbf = Number(fresh.bodyFat);
          if (Number.isFinite(fbf) && fbf > 0 && fbf < 100) bodyFat = fbf;
        }
      }
    } catch {
      /* ignore */
    }
  }
  return { height, sex, name, weight, bodyFat };
}

/** Целевой вес профиля (settings.goals.targetWeight; legacy-плоский targetWeight через proxy). */
function readProfileTargetWeight(): number {
  try {
    const settings = getProfile().settings as unknown as Record<string, any>;
    const tw = Number(settings?.goals?.targetWeight ?? settings?.targetWeight);
    if (Number.isFinite(tw) && tw > 0) return tw;
  } catch {
    /* ignore */
  }
  return 0;
}

/** Цель: сначала дневник (he_diary_goals.weightKg), затем профиль (goals.targetWeight), затем проп родителя. */
function readCurrentGoal(propGoal?: unknown): number {
  let loadedGoal = 0;
  try {
    const stored = Number(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg);
    if (Number.isFinite(stored) && stored > 0) loadedGoal = stored;
  } catch {
    loadedGoal = 0;
  }
  if (loadedGoal <= 0) loadedGoal = readProfileTargetWeight();
  if (loadedGoal <= 0) {
    const p = Number(propGoal);
    if (Number.isFinite(p) && p > 0) loadedGoal = p;
  }
  return loadedGoal;
}

const WeightDiaryInner: React.FC<DiaryWindowProps> = ({ open, onClose, goals, onDataChange }) => {
  const locale = useLocale();
  const { confirm } = useConfirmDialog();
  const [rows, setRows] = useState<WeightEntry[]>([]);
  const [modal, setModal] = useState(false);
  const [range, setRange] = useState<RangeKey>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortState>({ key: 'date', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<WeightEntry>>({});
  /** Сырой текст редактируемых ячеек (единицы отображения): не округляем на каждый ввод. */
  const [draftText, setDraftText] = useState<Partial<Record<Field, string>>>({});
  const [undo, setUndo] = useState<{ rows: WeightEntry[]; photos?: WeightPhotoRecord[] } | null>(null);
  const [viewPhoto, setViewPhoto] = useState<{ src: string; date: string } | null>(null);
  const photoCloseRef = useRef<HTMLButtonElement | null>(null);
  const diaryRootRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onDataChangeRef = useRef(onDataChange);
  onDataChangeRef.current = onDataChange;
  const modalOpenRef = useRef(false);
  modalOpenRef.current = modal;
  const [training, setTraining] = useState<TrainingState | null>(null);
  const [goal, setGoal] = useState(() => readCurrentGoal(goals?.weightKg));
  const appliedGoalRef = useRef<number | null>(null);
  const lastGoodGoalRef = useRef(goal);
  const [goalDraft, setGoalDraft] = useState('');
  const goalFocusedRef = useRef(false);
  const [activeChartFields, setActiveChartFields] = useState<Field[]>(['weight', 'bodyFat', 'muscleMass']);
  const [showMA, setShowMA] = useState(true);
  const [comparePos, setComparePos] = useState(50);
  const [quickW, setQuickW] = useState('');
  const [quickTod, setQuickTod] = useState<'morning' | 'evening'>('morning');
  const [showArchive, setShowArchive] = useState(false);
  const [goalDate, setGoalDate] = useState('');
  const [showCols, setShowCols] = useState(false);
  const [archiveRows, setArchiveRows] = useState<WeightEntry[]>(() => getWeightLogArchived());
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archivePage, setArchivePage] = useState(1);
  const archiveFiltered = useMemo(() => {
    const q = archiveQuery.trim().toLowerCase();
    if (!q) return archiveRows;
    return archiveRows.filter((r) => r.date.toLowerCase().includes(q) || (r.notes || '').toLowerCase().includes(q));
  }, [archiveRows, archiveQuery]);
  const archiveVisible = archiveFiltered.slice(0, archivePage * ARCHIVE_PAGE_SIZE);
  useEffect(() => {
    if (!showArchive) {
      setArchivePage(1);
      // Поиск не должен переживать закрытие архива: при повторном открытии
      // пользователь ждёт полный список, а не старый фильтр.
      setArchiveQuery('');
    }
  }, [showArchive]);
  const [profileHeight, setProfileHeight] = useState<number | undefined>();
  const [profileSex, setProfileSex] = useState<'male' | 'female' | undefined>();
  const [visibleCols, setVisibleCols] = useState<Field[]>(() => {
    try {
      const raw = localStorage.getItem('he_wd_cols_v1');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) {
          const valid = FIELDS.filter((f) => arr.includes(f));
          if (valid.length) return valid;
        }
      }
    } catch {
      /* ignore */
    }
    return [...DEFAULT_VISIBLE];
  });
  useProfileRefresh();
  const [, setProfileTick] = useState(0);
  useEffect(() => {
    const bump = () => setProfileTick((t) => t + 1);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);
  const profileUnits = getProfileUnits();
  /** Явный выбор пользователя в дневнике (he_wd_units_v1); иначе — единицы профиля. */
  const [unitsOverride, setUnitsOverride] = useState<'kg' | 'lbs' | null>(() => {
    try {
      const raw = localStorage.getItem('he_wd_units_v1');
      return raw === 'kg' || raw === 'lbs' ? raw : null;
    } catch {
      return null;
    }
  });
  const units: 'kg' | 'lbs' = unitsOverride ?? (profileUnits === 'imperial' ? 'lbs' : 'kg');
  const selectUnits = (next: 'kg' | 'lbs') => {
    setUnitsOverride(next);
    try {
      localStorage.setItem('he_wd_units_v1', next);
    } catch {
      /* ignore */
    }
  };
  const isLbs = units === 'lbs';
  const displayUnits: ProfileUnits = isLbs ? 'imperial' : 'metric';
  const dispW = (kg: number | undefined | null): number | null =>
    kg === undefined || kg === null || !Number.isFinite(kg) ? null : weightToDisplay(kg, displayUnits);
  const dispL = (cm: number | undefined | null): number | null =>
    cm === undefined || cm === null || !Number.isFinite(cm) ? null : lengthToDisplay(cm, displayUnits);
  const wUnit = weightDisplayUnit(displayUnits, locale);
  const lUnit = lengthDisplayUnit(displayUnits, locale);
  const rateUnit = weightRateUnit(displayUnits, locale);
  const lbl = (f: Field): string => weightFieldLabel(f, LABELS, locale);
  const fmtDate = (iso: string): string => weightDiaryDate(iso, locale);
  const fmtShortDate = (iso: string): string => weightDiaryShortDate(iso, locale);
  const chartValueSuffixes: Record<string, string> | undefined = isLbs
    ? Object.fromEntries([
        ...Array.from(KG_FIELDS).map((f): [string, string] => [f, wUnit]),
        ...Array.from(LENGTH_FIELDS).map((f): [string, string] => [f, lUnit]),
      ])
    : undefined;
  const displayPointValue = (field: Field, value: number): number => {
    if (!Number.isFinite(value) || !isLbs) return value;
    if (KG_FIELDS.has(field)) return weightToDisplay(value, 'imperial');
    if (LENGTH_FIELDS.has(field)) return lengthToDisplay(value, 'imperial');
    return value;
  };
  const fmtW = (kg: number | undefined | null, digits = 1): string => {
    const v = displayWeightFixed(kg, displayUnits, digits);
    return v === null ? '—' : `${v} ${wUnit}`;
  };
  // Черновик поля цели: набор свободный (8 → 80 не превращается в 8.0 на лету),
  // коммит — только на blur/Enter, синхронизация с целью — когда поле не в фокусе.
  useEffect(() => {
    if (goalFocusedRef.current) return;
    const v = goal > 0 ? weightToDisplay(goal, displayUnits) : 0;
    setGoalDraft(v > 0 ? v.toFixed(1) : '');
  }, [goal, units]);
  const commitGoalDraft = () => {
    const raw = goalDraft.trim().replace(',', '.');
    const currentDisp = goal > 0 ? weightToDisplay(goal, displayUnits) : 0;
    const canonical = currentDisp > 0 ? currentDisp.toFixed(1) : '';
    if (raw === canonical) {
      setGoalDraft(canonical);
      return;
    }
    let nextGoal = 0;
    if (raw !== '') {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) nextGoal = weightFromDisplay(parsed, displayUnits);
    }
    setGoal(nextGoal);
    if (nextGoal > 0) {
      const v = weightToDisplay(nextGoal, displayUnits);
      setGoalDraft(v.toFixed(1));
    } else {
      setGoalDraft('');
    }
  };
  useEffect(() => {
    try {
      localStorage.setItem('he_wd_cols_v1', JSON.stringify(visibleCols));
    } catch {
      /* ignore */
    }
  }, [visibleCols]);
  const svgName = `weight-${todayIso()}`;
  const toggleChartField = (f: Field) =>
    setActiveChartFields((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
  useEffect(() => {
    if (!open) return;
    let mounted = true;
    // Цель: сначала дневник (he_diary_goals.weightKg), затем профиль
    // (goals.targetWeight), затем проп из родителя.
    setGoal(readCurrentGoal(goals?.weightKg));
    try {
      // Приоритет: UnifiedSettings (he_profile_v2) → seed свежего пространства атлета → legacy he_training_profile.
      const { height: seedHeight, sex: seedSex } = readProfilePersonal();
      let height = seedHeight;
      let sex = seedSex;
      if (!height || !sex) {
        const raw = localStorage.getItem('he_training_profile');
        if (raw) {
          const profile = JSON.parse(raw as string);
          if (!height) {
            const h2 = profile.bodyHeightCm;
            const h2Num = typeof h2 === 'number' ? h2 : typeof h2 === 'string' ? Number(h2) : NaN;
            if (Number.isFinite(h2Num)) height = h2Num;
          }
          if (!sex) {
            const s2 = profile.sex;
            if (s2 === 'female' || s2 === 'male') sex = s2;
          }
        }
      }
      if (height) setProfileHeight(height);
      if (sex) setProfileSex(sex);
    } catch {
      /* ignore */
    }
    (async () => {
      await migrateWeightLogLegacy();
      await migrateWeightPhotosFromLocalStorage();
      if (!mounted) return;
      const rows = await getWeightLogWithPhotos();
      rows.sort((a, b) => b.date.localeCompare(a.date));
      setRows(rows);
      setArchiveRows(getWeightLogArchived());
    })();
    return () => {
      mounted = false;
    };
  }, [open, goals?.weightKg]);
  // Цель сохраняется в дневник и зеркалируется в профиль (goals.targetWeight)
  // через единую семантику метаданных: при установке/смене цели пишем
  // weightKg + startWeight (последний вес дневника) + createdAt, при той же
  // цели метаданные не трогаем (открытие дневника не перезаписывает базу),
  // при очистке снимаем цель и метаданные из дневника и профиля.
  // После реального изменения уведомляем родителя (refresh целей из storage),
  // а при quota-сбое честно показываем ошибку и откатываем ввод к последней
  // сохранённой цели (в профиль при этом ничего не пишется).
  useEffect(() => {
    if (appliedGoalRef.current === goal) return;
    const res = applyWeightGoalMeta(goal);
    if (res.action !== 'unchanged') onDataChangeRef.current?.();
    if (!res.ok) {
      if (res.error === 'diary_write_failed') {
        toastStore.error(
          pick(
            locale,
            '⚠ Не удалось сохранить цель по весу: недостаточно места на устройстве',
            '⚠ Could not save weight goal: not enough storage space',
          ),
        );
        const fallback = lastGoodGoalRef.current;
        appliedGoalRef.current = fallback;
        const disp = fallback > 0 ? weightToDisplay(fallback, displayUnits) : 0;
        setGoalDraft(disp > 0 ? disp.toFixed(1) : '');
        if (fallback !== goal) setGoal(fallback);
        return;
      }
      toastStore.error(
        pick(
          locale,
          '⚠ Цель сохранена в дневник, но не синхронизирована с профилем: недостаточно места на устройстве',
          '⚠ Goal saved to the diary but not synced to the profile: not enough storage space',
        ),
      );
      appliedGoalRef.current = goal;
      lastGoodGoalRef.current = goal;
      return;
    }
    appliedGoalRef.current = goal;
    lastGoodGoalRef.current = goal;
  }, [goal]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadTraining()
      .then((x) => !cancelled && setTraining(x))
      .catch(() => !cancelled && setTraining(null));
    return () => {
      cancelled = true;
    };
  }, [open]);
  // АПК: «назад» закрывает верхний внутренний слой дневника, а не весь экран.
  useAndroidBackHandler(showArchive, () => setShowArchive(false));
  useAndroidBackHandler(showCols, () => setShowCols(false));
  useAndroidBackHandler(editing !== null, () => {
    setDraft({});
    setDraftText({});
    setEditing(null);
  });
  useAndroidBackHandler(!!viewPhoto, () => setViewPhoto(null));
  // Окно дневника — модальный диалог: scroll-lock, Escape, фокус на «Назад» и возврат фокуса.
  useEffect(() => {
    if (!open) return;
    const prevFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const focusablesIn = (container: HTMLElement | null): HTMLElement[] => {
      if (!container) return [];
      return Array.from(
        container.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) =>
          !el.hasAttribute('disabled') &&
          el.getAttribute('aria-hidden') !== 'true' &&
          el.getAttribute('tabindex') !== '-1' &&
          !(el instanceof HTMLInputElement && el.type === 'hidden') &&
          !el.closest('[aria-hidden="true"]'),
      );
    };
    const trapTab = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const root = diaryRootRef.current;
      if (!root) return;
      const nested = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.train-confirm, [data-cardio="select-backdrop"], [role="menu"], [role="dialog"][aria-modal="true"]',
        ),
      ).filter((el) => el !== root && !el.contains(root));
      const container = nested.length ? nested[nested.length - 1] : root;
      const items = focusablesIn(container);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = Boolean(active && container.contains(active));
      if (e.shiftKey) {
        if (!inside || active === first || active === container) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last || active === container) {
        e.preventDefault();
        first.focus();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        trapTab(e);
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (modalOpenRef.current) return; // вложенная DiaryModalShell закрывается своим обработчиком
      e.preventDefault();
      onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKey);
    const closeBtn = diaryRootRef.current?.querySelector<HTMLElement>('[data-diary-close]');
    try {
      (closeBtn ?? diaryRootRef.current)?.focus?.();
    } catch {
      /* focus is best-effort */
    }
    return () => {
      window.removeEventListener('keydown', onKey);
      const restoreOverflow = () => {
        if (typeof document !== 'undefined' && !document.querySelector('.wd-diary')) {
          document.body.style.overflow = prevOverflow;
        }
      };
      restoreOverflow();
      // Вложенная модалка могла синхронно вернуть 'hidden' после нашей очистки.
      Promise.resolve().then(restoreOverflow);
      try {
        if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [open]);
  // Лайтбокс фото: Escape закрывает, фон не скроллится, фокус на кнопке закрытия
  // и возвращается на элемент-открыватель после закрытия.
  useEffect(() => {
    if (!viewPhoto) return;
    const prevFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setViewPhoto(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    photoCloseRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (typeof document !== 'undefined') document.body.style.overflow = prevOverflow;
      try {
        if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [viewPhoto]);
  const commit = async (next: WeightEntry[], remember = true): Promise<boolean> => {
    // Дедупликация по дате: последняя запись на дату выигрывает.
    // Нормализация до state — чтобы NaN/невалидные не попадали в таблицу.
    const byDate = new Map<string, WeightEntry>();
    for (const e of next) {
      const n = normalizeWeightEntry(e);
      if (n) byDate.set(n.date, n);
    }
    const ordered = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
    const prevRows = rows;
    setRows(ordered);
    try {
      await saveWeightLog(ordered);
      // undo появляется только после реальной записи
      if (remember) setUndo({ rows: prevRows });
      setArchiveRows(getWeightLogArchived());
      onDataChange?.();
      return true;
    } catch {
      setRows(prevRows);
      toastStore.error(
        pick(locale, '⚠️ Не удалось сохранить (хранилище переполнено)', '⚠️ Could not save (storage full)'),
      );
      return false;
    }
  };
  /** Удалить ВСЕ фото из лога (photos раздувают localStorage). */
  const clearAllPhotos = async () => {
    if (!rows.some((r) => r.photos && r.photos.length)) {
      toastStore.info(pick(locale, '📷 Фото в дневнике нет', '📷 No photos in the diary'));
      return;
    }
    const confirmed = await confirm({
      title: pick(locale, 'Удалить все фото?', 'Delete all photos?'),
      message: pick(
        locale,
        'Удалить ВСЕ фото из всех записей веса? Это освободит место в хранилище.',
        'Delete ALL photos from all weight entries? This frees up storage space.',
      ),
      confirmLabel: pick(locale, 'Удалить', 'Delete'),
      cancelLabel: pick(locale, 'Отмена', 'Cancel'),
      danger: true,
    });
    if (!confirmed) return;
    let photosSnap: WeightPhotoRecord[] = [];
    try {
      const snapshot = await getAllWeightPhotosSnapshot();
      if (snapshot === null) throw new Error('weight photos unavailable');
      photosSnap = snapshot;
      await clearAllWeightPhotos();
    } catch {
      if (photosSnap.length > 0) {
        try {
          await restoreWeightPhotos(photosSnap);
        } catch {
          /* ignore */
        }
      }
      toastStore.error(
        pick(
          locale,
          '⚠️ Не удалось удалить фото (хранилище недоступно)',
          '⚠️ Could not delete photos (storage unavailable)',
        ),
      );
      return;
    }
    const prevRows = rows;
    const next = rows.map((r) => (r.photos && r.photos.length ? { ...r, photos: undefined } : r));
    const ok = await commit(next);
    if (!ok) {
      // commit уже вернул строки; возвращаем удалённые фото из снимка
      try {
        await restoreWeightPhotos(photosSnap);
      } catch {
        toastStore.error(pick(locale, '⚠️ Не удалось восстановить фото', '⚠️ Could not restore photos'));
      }
      return;
    }
    // Undo этого действия обязан вернуть и фото (включая архивные даты),
    // поэтому храним снимок рядом со строками.
    setUndo({ rows: prevRows, photos: photosSnap });
    toastStore.success(pick(locale, '🖼 Все фото удалены', '🖼 All photos deleted'));
  };
  /** Импорт фото из архива в основные записи (по совпадающим датам, если фото нет). */
  const importArchivePhotos = async () => {
    const withPhotos = archiveRows.filter((a) => a.photos && a.photos.length);
    if (!withPhotos.length) {
      toastStore.info(pick(locale, '🗄 В архиве нет записей с фото', '🗄 No entries with photos in the archive'));
      return;
    }
    let changed = false;
    const next = rows.map((r) => {
      if (r.photos && r.photos.length) return r;
      const arch = archiveRows.find((a) => a.date === r.date && a.photos && a.photos.length);
      if (!arch) return r;
      changed = true;
      return { ...r, photos: arch.photos };
    });
    if (!changed) {
      toastStore.info(
        pick(locale, 'Нет совпадающих дат с фото в архиве', 'No matching dates with photos in the archive'),
      );
      return;
    }
    const ok = await commit(next);
    if (!ok) return;
    toastStore.success(pick(locale, '📥 Фото импортированы из архива', '📥 Photos imported from the archive'));
  };
  const quickAdd = async () => {
    const raw = Number(quickW);
    const minRaw = weightToDisplay(20, displayUnits);
    const maxRaw = weightToDisplay(400, displayUnits);
    if (!Number.isFinite(raw) || raw < minRaw || raw > maxRaw) return;
    const w = weightFromDisplay(raw, displayUnits);
    const today = todayIso();
    const next = rows.some((r) => r.date === today)
      ? rows.map((r) => (r.date === today ? { ...r, weight: w, timeOfDay: quickTod } : r))
      : [{ date: today, weight: w, timeOfDay: quickTod }, ...rows];
    const ok = await commit(next);
    if (!ok) return;
    setQuickW('');
    toastStore.success(
      pick(
        locale,
        `✅ Вес записан (${quickTod === 'morning' ? 'утро' : 'вечер'})`,
        `✅ Weight logged (${quickTod === 'morning' ? 'morning' : 'evening'})`,
      ),
    );
  };
  const entries = useMemo<DiaryEntryLike[]>(
    () =>
      rows.map((r) => ({
        date: r.date,
        fields: FIELDS.filter((f) => r[f] !== undefined)
          .map((f) => ({ label: LABELS[f], value: String(r[f]), unit: UNIT[f] }))
          .concat(r.notes ? [{ label: 'Заметка', value: r.notes, unit: '' }] : []),
      })),
    [rows],
  );
  const filtered = useMemo(() => {
    let v = filterByRange(entries, range);
    const q = query.trim().toLowerCase();
    if (q)
      v = v.filter(
        (e) => e.date.includes(q) || e.fields.some((f) => `${f.label} ${f.value}`.toLowerCase().includes(q)),
      );
    return sortEntries(v, sort);
  }, [entries, range, query, sort]);
  const pageData = paginate(filtered, page, 8);
  /* График и связанные с ним метрики учитывают выбранный диапазон. */
  // График/тренды: архивные записи (старше 365 дней) включаются в «Всё время» —
  // длинный тренд без разрыва; фото не тащим в расчёты.
  const chartRows = useMemo(() => {
    const base = range === 'all' ? [...rows, ...archiveRows.filter((a) => !rows.some((r) => r.date === a.date))] : rows;
    return rowsInRange(base, range);
  }, [rows, archiveRows, range]);
  const chartSeries = useMemo<OverlayChartProps['series']>(() => {
    if (activeChartFields.length === 0) return [];
    const series: OverlayChartProps['series'] = activeChartFields.map((f) => ({
      field: f,
      points: pointsFor(chartRows, f).map((p) => ({ ...p, value: displayPointValue(f, p.value) })),
      color: FIELD_COLORS[f] || '#ffffff',
      useRightAxis: PERCENT_FIELDS.has(f),
    }));
    if (profileHeight && chartRows.some((r) => r.bodyFat !== undefined)) {
      const sorted = [...chartRows].sort((a, b) => a.date.localeCompare(b.date));
      const ffmiPoints = sorted
        .filter((r) => r.bodyFat !== undefined && Number.isFinite(r.bodyFat))
        .map((r) => {
          const bf = r.bodyFat as number;
          const ffmi = calcFFMI(r.weight, profileHeight, bf);
          return { date: r.date, value: ffmi };
        });
      if (ffmiPoints.length > 0) {
        series.push({
          field: 'ffmi',
          points: ffmiPoints,
          color: '#a78bfa',
          useRightAxis: true,
        });
      }
    }
    return series;
  }, [chartRows, activeChartFields, profileHeight, displayUnits]);
  const ma7 = useMemo(
    () =>
      movingAverage(pointsFor(chartRows, 'weight'), 7).map((p) => ({
        ...p,
        value: displayPointValue('weight', p.value),
      })),
    [chartRows, displayUnits],
  );
  const photoPairs = useMemo(() => {
    const withPhotos = rows.filter((r) => r.photos && r.photos.length > 0);
    if (withPhotos.length < 2) return null;
    const first = withPhotos[withPhotos.length - 1];
    const last = withPhotos[0];
    return { before: first, after: last, beforeDates: withPhotos.map((r) => r.date) };
  }, [rows]);
  /* Тренд/цель считаются по утренним замерам, когда их достаточно
     (≥60% записей и ≥3) — меньше шума от «еда и вода» вечером. */
  const trendRows = useMemo(() => preferMorning(rows), [rows]);
  const trendNormalized = trendRows !== rows;
  const weightFit = useMemo(() => fitLinearTrend(pointsFor(trendRows, 'weight')), [trendRows]);
  const chartProjection = useMemo(() => {
    if (goal <= 0 || !weightFit) return [] as OverlayChartProps['projections'];
    const out: OverlayChartProps['projections'] = [];
    for (let w = 0; w <= 12; w++) {
      const d = new Date();
      d.setDate(d.getDate() + w * 7);
      // Проход 173: точка прогноза — календарный день пользователя: дата
      // строится местным setDate, поэтому и ключом дня должна быть местная дата.
      const iso = localIsoDate(d);
      const val = projectToDate(weightFit, iso);
      const reached = weightFit.slopePerDay > 0 ? val >= goal : weightFit.slopePerDay < 0 ? val <= goal : false;
      if (reached) {
        out.push({ date: iso, value: goal });
        break;
      }
      out.push({ date: iso, value: val });
    }
    return out;
  }, [goal, weightFit]);
  const chartProjectionDisplay = useMemo(
    () => (chartProjection ?? []).map((p) => ({ ...p, value: displayPointValue('weight', p.value) })),
    [chartProjection, displayUnits],
  );
  const eta = useMemo(() => {
    if (goal <= 0 || !weightFit) return null;
    const days = daysToTarget(weightFit, todayIso(), goal);
    if (days === null) return null;
    return { days, weeks: Math.round((days / 7) * 10) / 10 };
  }, [goal, weightFit]);
  const goalProgress = useMemo(() => {
    const pts = pointsFor(trendRows, 'weight').sort((a, b) => a.date.localeCompare(b.date));
    if (pts.length === 0 || goal <= 0) return null;
    return goalProgressSafe(pts[0].value, pts[pts.length - 1].value, goal);
  }, [trendRows, goal]);
  const goalDir = useMemo(() => {
    const pts = pointsFor(trendRows, 'weight').sort((a, b) => a.date.localeCompare(b.date));
    if (pts.length === 0) return 0 as 1 | -1 | 0;
    return goalDirection(pts[0].value, pts[pts.length - 1].value, goal);
  }, [trendRows, goal]);
  const deltaMap = useMemo(() => deltaVsPrev(rows), [rows]);
  const todInsight = useMemo(() => timeOfDayBreakdown(rows), [rows]);
  const chartNotes = useMemo(
    () => chartRows.filter((r) => r.notes).map((r) => ({ date: r.date, text: r.notes! })),
    [chartRows],
  );
  const rightAxis = useMemo(() => {
    const rightFields = activeChartFields.filter((f) => PERCENT_FIELDS.has(f));
    const rightValues: number[] = [];
    rightFields.forEach((f) => {
      const pts = pointsFor(chartRows, f);
      rightValues.push(...pts.map((p) => p.value));
    });
    if (profileHeight && chartRows.some((r) => r.bodyFat !== undefined)) {
      const sorted = [...chartRows].sort((a, b) => a.date.localeCompare(b.date));
      sorted
        .filter((r) => r.bodyFat !== undefined && Number.isFinite(r.bodyFat))
        .forEach((r) => {
          rightValues.push(calcFFMI(r.weight, profileHeight, r.bodyFat as number));
        });
    }
    if (rightValues.length === 0) return undefined;
    const min = Math.min(...rightValues);
    const max = Math.max(...rightValues);
    return { min, max, label: '% / FFMI', ticks: 5 };
  }, [chartRows, activeChartFields, profileHeight]);
  const weightPoints = useMemo(() => pointsFor(rows, 'weight'), [rows]);
  const distribution = useMemo(() => computeDistribution(weightPoints.map((x) => x.value)), [weightPoints]);
  const extremes = useMemo(() => computeExtremes('weight', entries), [entries]);
  const weekly = useMemo(() => buildWeeklyHistogram(weightPoints), [weightPoints]);
  const comparison = useMemo(() => compareWithLastWeek(weightPoints), [weightPoints]);
  const anomalies = useMemo(() => detectAnomalies('weight', entries, displayUnits), [entries, displayUnits]);
  const streak = useMemo(() => computeStreak(entries), [entries]);
  const body = useMemo(() => {
    const latest = rows[0];
    if (!latest) return null;
    // Δ за период и 30/90 дней — консистентно с трендом: когда есть достаточно утренних замеров,
    // используем утренние (меньше шум), иначе — все.
    const baseRows = trendNormalized ? trendRows : rows;
    const first = baseRows.at(-1) ?? rows.at(-1);
    const baseLatest = baseRows[0] ?? latest;
    const daysAgo = (n: number) => {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - n);
      // Проход 173: граница «N дней назад» — местная, как и сам сдвиг.
      const iso = localIsoDate(cutoff);
      const hit = baseRows.find((r) => r.date <= iso);
      return hit ? baseLatest.weight - hit.weight : null;
    };
    return {
      latest,
      bmi: profileHeight && profileHeight > 0 && latest.weight > 0 ? latest.weight / (profileHeight / 100) ** 2 : null,
      weightDelta: first ? baseLatest.weight - first.weight : 0,
      delta30: daysAgo(30),
      delta90: daysAgo(90),
      fatDelta:
        baseLatest.bodyFat !== undefined && first?.bodyFat !== undefined ? baseLatest.bodyFat - first.bodyFat : null,
      leanDelta:
        baseLatest.muscleMass !== undefined && first?.muscleMass !== undefined
          ? baseLatest.muscleMass - first.muscleMass
          : null,
      waistDelta:
        baseLatest.waistCm !== undefined && first?.waistCm !== undefined ? baseLatest.waistCm - first.waistCm : null,
    };
  }, [rows, trendRows, trendNormalized, profileHeight]);

  const weekSummaries = useMemo(
    () =>
      weeklySummaries(
        rows.map((r) => ({ date: r.date, weight: r.weight })),
        12,
      ),
    [rows],
  );
  const monthSummaries = useMemo(
    () =>
      monthlySummaries(
        rows.map((r) => ({ date: r.date, weight: r.weight })),
        6,
      ),
    [rows],
  );
  const heatmap = useMemo(
    () =>
      weightHeatmap(
        rows.map((r) => ({ date: r.date, weight: r.weight })),
        12,
      ),
    [rows],
  );
  const pace = useMemo(
    () => (goalDate && goal > 0 && body ? paceToTarget(body.latest.weight, goal, goalDate) : null),
    [goalDate, goal, body],
  );
  const syncFromProfile = async () => {
    // Цель: дневник → профиль (goals.targetWeight) → проп родителя.
    setGoal(readCurrentGoal(goals?.weightKg));
    let snapshot: ProfilePersonalSnapshot = {};
    try {
      snapshot = readProfilePersonal();
      if (snapshot.height) setProfileHeight(snapshot.height);
      if (snapshot.sex) setProfileSex(snapshot.sex);
    } catch {
      /* ignore */
    }
    // Пустой дневник: первая запись из веса профиля (если он указан).
    if (rows.length === 0 && snapshot.weight && snapshot.weight > 0) {
      const entry: WeightEntry = { date: todayIso(), weight: snapshot.weight } as WeightEntry;
      if (snapshot.bodyFat && snapshot.bodyFat > 0) entry.bodyFat = snapshot.bodyFat;
      const ok = await commit([entry], true);
      if (ok)
        toastStore.success(
          pick(locale, '📋 Вес из профиля добавлен в дневник', '📋 Weight from profile added to the diary'),
        );
      return;
    }
    toastStore.info(pick(locale, '📋 Данные профиля загружены', '📋 Profile data loaded'));
  };
  const syncToProfile = () => {
    if (!body) {
      toastStore.info(pick(locale, '📋 Нет записей веса для синхронизации', '📋 No weight entries to sync'));
      return;
    }
    try {
      updateSection('personal', { weight: body.latest.weight });
      toastStore.success(
        pick(
          locale,
          `💾 Вес ${fmtW(body.latest.weight)} сохранён в профиль`,
          `💾 Weight ${fmtW(body.latest.weight)} saved to profile`,
        ),
      );
    } catch {
      toastStore.error(pick(locale, '⚠️ Не удалось сохранить вес в профиль', '⚠️ Could not save weight to profile'));
    }
  };

  const interpretWeight = (delta: number, goal: number): string => {
    if (goal > 0 && Math.abs(delta) <= 1) return pick(locale, 'На цели', 'On goal');
    if (delta > 1.5) return pick(locale, 'Рост веса', 'Weight gain');
    if (delta > 0.5) return pick(locale, 'Небольшой рост', 'Slight gain');
    if (delta < -1.5) return pick(locale, 'Снижение веса', 'Weight loss');
    if (delta < -0.5) return pick(locale, 'Небольшое снижение', 'Slight loss');
    return pick(locale, 'Стабильно', 'Stable');
  };

  const interpretFat = (delta: number | null): string => {
    if (delta === null) return '';
    if (delta < -1) return pick(locale, 'Жир снижается — отлично', 'Fat is dropping — great');
    if (delta < -0.3) return pick(locale, 'Жир немного снизился', 'Fat dropped slightly');
    if (delta > 1) return pick(locale, 'Жир растёт', 'Fat is rising');
    if (delta > 0.3) return pick(locale, 'Жир немного вырос', 'Fat rose slightly');
    return pick(locale, 'Жир стабилен', 'Fat is stable');
  };

  const interpretMuscle = (delta: number | null): string => {
    if (delta === null) return '';
    if (delta > 0.8) return pick(locale, 'Мышечный рост', 'Muscle gain');
    if (delta > 0.2) return pick(locale, 'Небольшой рост мышц', 'Slight muscle gain');
    if (delta < -0.8) return pick(locale, 'Потеря мышц — внимательно', 'Muscle loss — watch closely');
    if (delta < -0.2) return pick(locale, 'Небольшая потеря мышц', 'Slight muscle loss');
    return pick(locale, 'Мышцы стабильны', 'Muscle is stable');
  };

  const interpretWaist = (delta: number | null): string => {
    if (delta === null) return '';
    if (delta < -1)
      return pick(locale, 'Талия уменьшилась — хорошая рекомпозиция', 'Waist shrank — good recomposition');
    if (delta < -0.3) return pick(locale, 'Талия немного уменьшилась', 'Waist shrank slightly');
    if (delta > 1) return pick(locale, 'Талия увеличилась', 'Waist grew');
    if (delta > 0.3) return pick(locale, 'Талия немного выросла', 'Waist grew slightly');
    return pick(locale, 'Талия стабильна', 'Waist is stable');
  };
  const bodyCorrelations = useMemo(
    () =>
      FIELDS.filter((field): field is Exclude<Field, 'weight'> => field !== 'weight')
        .map((field) => {
          const result = crossCorrelation(weightPoints, pointsFor(rows, field));
          return result ? { field, ...result } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
        .slice(0, 4),
    [rows, weightPoints],
  );
  const trainingCorrelation = useMemo(
    () => (training && weightPoints.length >= 3 ? crossCorrelation(weightPoints, training.volumePoints) : null),
    [training, weightPoints],
  );
  const doExportCsv = () => {
    // Экспорт в единицах, которые видит пользователь: при lbs вес в фунтах и
    // заголовок `weight (lbs)` — импорт распознает единицы и вернёт кг.
    const cols = ['date', isLbs ? 'weight (lbs)' : 'weight (kg)', ...FIELDS.slice(1), 'timeOfDay', 'notes'];
    const csv = buildCsv([
      cols,
      ...rows.map((r) => [
        r.date,
        isLbs && typeof r.weight === 'number' ? weightToDisplay(r.weight, 'imperial') : r.weight,
        ...FIELDS.slice(1).map((f) => (r as any)[f]),
        (r as any).timeOfDay,
        (r as any).notes,
      ]),
    ]);
    // АПК: <a download> в WebView не сохраняет — Documents + Share (BOM добавит хелпер).
    void saveCsvApk(`${svgName}.csv`, csv)
      .then((outcome) => {
        if (outcome === 'failed') toastStore.error(pick(locale, '⚠ CSV не сохранён', '⚠ CSV not saved'));
        else toastStore.success(pick(locale, '📥 CSV сохранён', '📥 CSV saved'));
      })
      .catch(() => toastStore.error(pick(locale, '⚠ CSV не сохранён', '⚠ CSV not saved')));
  };
  const exportArchiveCsv = () => {
    const cols = ['date', isLbs ? 'weight (lbs)' : 'weight (kg)', 'bodyFat', 'notes'];
    const csv = buildCsv([
      cols,
      ...archiveRows.map((r) => [
        r.date,
        isLbs && typeof r.weight === 'number' ? weightToDisplay(r.weight, 'imperial') : r.weight,
        r.bodyFat,
        r.notes,
      ]),
    ]);
    void saveCsvApk(`${svgName}-archive.csv`, csv)
      .then((outcome) => {
        if (outcome === 'failed') toastStore.error(pick(locale, '⚠ CSV не сохранён', '⚠ CSV not saved'));
        else toastStore.success(pick(locale, '📥 CSV сохранён', '📥 CSV saved'));
      })
      .catch(() => toastStore.error(pick(locale, '⚠ CSV не сохранён', '⚠ CSV not saved')));
  };
  const doPrint = () => {
    const printValue = (r: WeightEntry, f: Field): any => {
      const raw = r[f];
      if (!isLbs || typeof raw !== 'number' || !Number.isFinite(raw)) return raw;
      if (KG_FIELDS.has(f)) return weightToDisplay(raw, 'imperial');
      if (LENGTH_FIELDS.has(f)) return lengthToDisplay(raw, 'imperial');
      return raw;
    };
    const printLabel = (f: Field): string => {
      if (!isLbs) return lbl(f);
      if (KG_FIELDS.has(f)) return `${lbl(f)} (${wUnit})`;
      if (LENGTH_FIELDS.has(f)) return `${lbl(f)} (${lengthDisplayUnit('imperial', locale)})`;
      return lbl(f);
    };
    const printTitle = pick(locale, 'Вес и замеры', 'Weight & measurements');
    const html = `<!doctype html><html><head><title>${esc(printTitle)}</title><style>body{font:12px sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px}</style></head><body><h1>${esc(printTitle)}</h1><table><tr>${[pick(locale, 'Дата', 'Date'), ...FIELDS.map((f) => printLabel(f)), pick(locale, 'Заметка', 'Note')].map((x) => `<th>${esc(x)}</th>`).join('')}</tr>${rows.map((r) => `<tr><td>${esc(r.date)}</td>${FIELDS.map((f) => `<td>${esc(printValue(r, f))}</td>`).join('')}<td>${esc(r.notes)}</td></tr>`).join('')}</table></body></html>`;
    // АПК: window.open().print() заблокирован в WebView — html в файл + Share.
    void printHtmlApk(html, 'weight-diary.html');
  };
  const exportAllDiaries = () => {
    const html = exportAllDiariesPdf(
      [
        {
          title: pick(locale, 'Вес и замеры', 'Weight & measurements'),
          entries: rows.map((r) => ({
            date: r.date,
            fields: [
              {
                label: pick(locale, 'Вес', 'Weight'),
                value: String(dispW(r.weight) ?? ''),
                unit: wUnit,
              },
              ...(r.notes ? [{ label: pick(locale, 'Заметки', 'Notes'), value: r.notes, unit: '' }] : []),
            ],
          })),
        },
      ],
      'weight-diary',
    );
    void printHtmlApk(html, `weight-diary-${localIsoDate()}.html`);
  };
  const importInputRef = useRef<HTMLInputElement>(null);
  const handleImportCsv = async (file: File) => {
    try {
      const text = await file.text();
      const matrix = parseCsv(text);
      if (matrix.length < 2) {
        toastStore.warning(pick(locale, '⚠️ CSV пуст или без заголовка', '⚠️ CSV is empty or has no header'));
        return;
      }
      const headerRaw = matrix[0].map((h) => normalizeCsvHeader(h));
      // Заголовок без единиц в скобках и хвоста после запятой: `weight (lbs)`,
      // `вес, кг`, `waist (cm)` → `weight`/`вес`/`waist`.
      const baseHeader = (h: string): string =>
        h
          .replace(/\([^)]*\)/g, ' ')
          .replace(/,.*$/, '')
          .replace(/\s+/g, ' ')
          .trim();
      const idx: Record<string, number> = {};
      headerRaw.forEach((h, i) => {
        if (h && idx[h] === undefined) idx[h] = i;
        const base = baseHeader(h);
        if (base && idx[base] === undefined) idx[base] = i;
      });
      const findIdx = (...names: string[]) => {
        for (const n of names) if (idx[n] !== undefined) return idx[n];
        return -1;
      };
      const colDate = findIdx('date', 'дата');
      // Колонку веса ищем с единицами: `weight (lbs)` / `вес (lbs)` / `weight_lbs`.
      // Внутренний канон — кг: фунты из заголовка конвертируются один раз.
      let colWeight = -1;
      let weightInLbs = false;
      for (let i = 0; i < headerRaw.length; i++) {
        const h = headerRaw[i];
        const base = baseHeader(h);
        if (base === 'weight' || base === 'вес' || h.startsWith('weight ') || h.startsWith('вес ')) {
          if (base === 'weight' || base === 'вес') {
            colWeight = i;
            if (/(lbs?|фунт)/.test(h)) weightInLbs = true;
            break;
          }
        }
      }
      if (colWeight < 0) colWeight = findIdx('weight', 'вес', 'weight_lbs', 'weight_lb', 'weight_kg');
      if (colWeight >= 0 && !weightInLbs && /(lbs?|фунт)/.test(headerRaw[colWeight] || '')) {
        weightInLbs = true;
      }
      if (colDate < 0 || colWeight < 0) {
        toastStore.warning(
          pick(locale, '⚠️ Нужны колонки date/дата и weight/вес', '⚠️ Columns date and weight are required'),
        );
        return;
      }
      const colMap: Record<string, number> = {
        bodyFat: findIdx('bodyfat', '% жира', 'жир', 'body_fat', 'fat'),
        waistCm: findIdx('waistcm', 'waist', 'талия', 'waist_cm'),
        chestCm: findIdx('chestcm', 'chest', 'грудь', 'chest_cm'),
        hipCm: findIdx('hipcm', 'hip', 'бедра', 'hip_cm'),
        shoulderCm: findIdx('shouldercm', 'shoulder', 'плечи', 'shoulder_cm'),
        bicepCm: findIdx('bicepcm', 'bicep', 'бицепс', 'bicep_cm'),
        bicepLeftCm: findIdx('bicepleftcm', 'bicep_left', 'бицепс л'),
        bicepRightCm: findIdx('biceprightcm', 'bicep_right', 'бицепс п'),
        thighCm: findIdx('thighcm', 'thigh', 'бедро', 'thigh_cm'),
        calfCm: findIdx('calfcm', 'calf', 'икры', 'calf_cm'),
        neckCm: findIdx('neckcm', 'neck', 'шея', 'neck_cm'),
        forearmCm: findIdx('forearmcm', 'forearm', 'предплечье', 'forearm_cm'),
        muscleMass: findIdx('musclemass', 'мышцы', 'muscle', 'muscle_mass'),
        waterMass: findIdx('watermass', 'вода', 'water', 'water_mass'),
        notes: findIdx('notes', 'заметка', 'note', 'заметки'),
        timeOfDay: findIdx('timeofday', 'время суток', 'tod', 'time_of_day'),
      };
      const imported: WeightEntry[] = [];
      let skipped = 0;
      for (let li = 1; li < matrix.length; li++) {
        const cols = matrix[li];
        if (!cols[colDate] || !cols[colWeight]) {
          skipped++;
          continue;
        }
        const date = cols[colDate].trim();
        // Настоящая календарная дата: `2026-02-31` регулярка пропускала.
        if (!isIsoDate(date)) {
          skipped++;
          continue;
        }
        const rawW = weightInLbs
          ? weightFromDisplay(Number(String(cols[colWeight]).replace(',', '.')), 'imperial')
          : Number(String(cols[colWeight]).replace(',', '.'));
        const w = rawW;
        if (!Number.isFinite(w) || w <= 0) {
          skipped++;
          continue;
        }
        const e: WeightEntry = { date, weight: w } as WeightEntry;
        for (const [field, cIdx] of Object.entries(colMap)) {
          if (cIdx < 0 || !cols[cIdx]) continue;
          const raw = cols[cIdx].trim();
          if (!raw) continue;
          if (field === 'notes' || field === 'timeOfDay') (e as any)[field] = unwrapCsvFormula(raw).slice(0, 500);
          else {
            const n = Number(raw.replace(',', '.'));
            if (Number.isFinite(n)) (e as any)[field] = n;
          }
        }
        const n = normalizeWeightEntry(e);
        if (n) imported.push(n);
        else skipped++;
      }
      if (imported.length === 0) {
        toastStore.warning(
          pick(
            locale,
            `⚠️ Нет валидных строк для импорта${skipped ? ` (пропущено строк: ${skipped})` : ''}`,
            `⚠️ No valid rows to import${skipped ? ` (skipped ${skipped})` : ''}`,
          ),
        );
        return;
      }
      const mergedByDate = new Map<string, WeightEntry>(rows.map((r) => [r.date, r]));
      for (const imp of imported) {
        const existing = mergedByDate.get(imp.date);
        if (!existing) {
          mergedByDate.set(imp.date, imp);
          continue;
        }
        // Мерж по дате: импортированный вес обновляет запись, пустые поля импорта
        // не затирают существующие, а фото из IndexedDB сохраняются всегда.
        const next: WeightEntry = { ...existing, weight: imp.weight, date: imp.date };
        for (const [field, value] of Object.entries(imp)) {
          if (value === undefined || value === null) continue;
          if (field === 'date' || field === 'weight' || field === 'photos') continue;
          (next as unknown as Record<string, unknown>)[field] = value;
        }
        if (existing.photos !== undefined) next.photos = existing.photos;
        else delete next.photos;
        mergedByDate.set(imp.date, next);
      }
      const ok = await commit([...mergedByDate.values()]);
      if (!ok) return;
      const importedCount = new Set(imported.map((e) => e.date)).size;
      toastStore.success(
        pick(
          locale,
          `📥 Импортировано: ${ruCount(importedCount, RU_ENTRIES)}`,
          `📥 Imported: ${importedCount} ${importedCount === 1 ? 'entry' : 'entries'}`,
        ),
      );
      if (skipped > 0) {
        toastStore.warning(
          pick(locale, `⚠️ Пропущено строк с ошибками: ${skipped}`, `⚠️ Skipped invalid rows: ${skipped}`),
        );
      }
    } catch {
      toastStore.error(pick(locale, '⚠️ Ошибка чтения CSV', '⚠️ CSV read error'));
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };
  const beginEdit = (row: WeightEntry) => {
    setEditing(row.date);
    setDraft({ ...row });
    setDraftText({});
  };
  const saveEdit = async () => {
    if (!editing || !draft.weight || !Number.isFinite(Number(draft.weight))) return;
    const newDate = typeof draft.date === 'string' && draft.date ? draft.date : editing;
    // При смене даты на занятую — мерджим в существующую запись, дубликат не создаётся
    const target = rows.find((r) => r.date === newDate);
    const merged: WeightEntry = {
      ...target,
      ...draft,
      date: newDate,
      weight: Number(draft.weight),
    } as WeightEntry;
    const ok = await commit(rows.filter((r) => r.date !== editing && r.date !== newDate).concat([merged]));
    if (!ok) return; // черновик и режим редактирования остаются открытыми
    setDraft({});
    setDraftText({});
    setEditing(null);
  };
  const badgeFor = (field: Field, value: number | undefined, row: WeightEntry): React.ReactNode => {
    if (value === undefined || value === null || !Number.isFinite(value)) return null;
    const sex = profileSex;
    const isMale = sex === 'male';
    switch (field) {
      case 'bodyFat': {
        if (isMale) {
          if (value < 10) return <span style={badge('blue')}>Low</span>;
          if (value <= 20) return <span style={badge('green')}>Norm</span>;
          if (value <= 25) return <span style={badge('orange')}>High</span>;
          return <span style={badge('red')}>V.High</span>;
        }
        if (value < 18) return <span style={badge('blue')}>Low</span>;
        if (value <= 28) return <span style={badge('green')}>Norm</span>;
        if (value <= 32) return <span style={badge('orange')}>High</span>;
        return <span style={badge('red')}>V.High</span>;
      }
      case 'muscleMass': {
        const median = isMale ? 34 : 24;
        const diff = value - median;
        const diffDisplay = isLbs ? weightToDisplay(diff, 'imperial') : diff;
        if (Math.abs(diff) < 3) return <span style={badge('green')}>≈med</span>;
        if (diff > 0) return <span style={badge('green')}>▲ +{diffDisplay.toFixed(1)}</span>;
        return <span style={badge('red')}>▼ {diffDisplay.toFixed(1)}</span>;
      }
      case 'waistCm': {
        if (isMale) {
          if (value < 80) return <span style={badge('blue')}>Low</span>;
          if (value <= 94) return <span style={badge('green')}>Norm</span>;
          if (value <= 102) return <span style={badge('orange')}>High</span>;
          return <span style={badge('red')}>V.High</span>;
        }
        if (value < 70) return <span style={badge('blue')}>Low</span>;
        if (value <= 80) return <span style={badge('green')}>Norm</span>;
        if (value <= 88) return <span style={badge('orange')}>High</span>;
        return <span style={badge('red')}>V.High</span>;
      }
      case 'weight': {
        const g = goal;
        if (!g || g <= 0) return null;
        const d = value - g;
        const dd = dispW(d) ?? 0;
        if (Math.abs(d) <= 1) return <span style={badge('green')}>✓ Goal</span>;
        if (d > 0) return <span style={badge('orange')}>▲ +{dd.toFixed(1)}</span>;
        return <span style={badge('blue')}>▼ {dd.toFixed(1)}</span>;
      }
      case 'bicepCm':
      case 'thighCm':
      case 'calfCm': {
        const leftKey = `${field.slice(0, -2)}LeftCm` as keyof WeightEntry;
        const rightKey = `${field.slice(0, -2)}RightCm` as keyof WeightEntry;
        const left = row[leftKey];
        const right = row[rightKey];
        if (
          left !== undefined &&
          right !== undefined &&
          Number.isFinite(left as number) &&
          Number.isFinite(right as number)
        ) {
          const diff = Math.abs((left as number) - (right as number));
          const diffDisplay = isLbs ? lengthToDisplay(diff, 'imperial') : diff;
          if (diff > 1) return <span style={badge('red')}>Δ {diffDisplay.toFixed(1)}</span>;
          if (diff > 0.5) return <span style={badge('orange')}>Δ {diffDisplay.toFixed(1)}</span>;
        }
        return null;
      }
      default:
        return null;
    }
  };
  const badge = (color: string): React.CSSProperties => ({
    display: 'inline-block',
    marginLeft: 6,
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 10.5,
    fontWeight: 800,
    letterSpacing: '0.4px',
    background:
      color === 'green'
        ? withAlpha(colors.primary, '26')
        : color === 'red'
          ? '#ff453a26'
          : color === 'orange'
            ? '#ff9f0a26'
            : '#0a84ff26',
    border: `1px solid ${color === 'green' ? withAlpha(colors.primary, '55') : color === 'red' ? '#ff453a55' : color === 'orange' ? '#ff9f0a55' : '#0a84ff55'}`,
    color: '#fff',
    lineHeight: '16px',
    whiteSpace: 'nowrap',
  });
  /** Число поля записи в единицах отображения; канон в row/draft остаётся кг/см. */
  const displayFieldValue = (field: Field, value: number | undefined): string | number => {
    if (value === undefined || !Number.isFinite(value)) return '';
    if (field === 'weight') return weightToDisplay(value, displayUnits).toFixed(1);
    if (KG_FIELDS.has(field)) return isLbs ? weightToDisplay(value, 'imperial').toFixed(1) : String(value);
    if (LENGTH_FIELDS.has(field)) return isLbs ? lengthToDisplay(value, 'imperial').toFixed(1) : String(value);
    return value;
  };
  const fieldCell = (row: WeightEntry, field: Field) =>
    editing === row.date ? (
      <input
        style={{ ...input, minWidth: 70, minHeight: 44, padding: 5 }}
        type="number"
        step="0.1"
        aria-label={lbl(field)}
        value={draftText[field] ?? String(displayFieldValue(field, draft[field] as number | undefined))}
        onChange={(e) => {
          const v = e.target.value;
          // Сырой текст — источник истины для инпута: промежуточные «80.»/«176.4»
          // не пересчитываются и не округляются на каждый символ.
          setDraftText((prev) => ({ ...prev, [field]: v }));
          if (v.trim() === '') {
            setDraft((d) => ({ ...d, [field]: undefined }));
            return;
          }
          const parsed = Number(v);
          if (!Number.isFinite(parsed)) return;
          if (field === 'weight') {
            setDraft((d) => ({ ...d, weight: weightFromDisplay(parsed, displayUnits) }));
          } else if (KG_FIELDS.has(field) || LENGTH_FIELDS.has(field)) {
            const n = isLbs
              ? KG_FIELDS.has(field)
                ? weightFromDisplay(parsed, 'imperial')
                : lengthFromDisplay(parsed, 'imperial')
              : parsed;
            setDraft((d) => ({ ...d, [field]: n }));
          } else {
            setDraft((d) => ({ ...d, [field]: parsed }));
          }
        }}
      />
    ) : (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <span style={tnum}>
          {row[field] !== undefined ? displayFieldValue(field, row[field] as number | undefined) : '—'}
        </span>
        {badgeFor(field, row[field] as number | undefined, row)}
      </span>
    );
  const correlation =
    trainingCorrelation ||
    (training && weightPoints.length >= 3 ? laggedCorrelation(weightPoints, training.volumePoints, 1) : null);
  if (!open) return null;

  const deltaTone = (d: number | undefined): { color: string; text: string } => {
    const dv = dispW(d);
    if (d === undefined || dv === null) return { color: c.text3, text: '—' };
    if (Math.abs(dv) < 0.05) return { color: c.text3, text: '±0.0' };
    const good = goalDir === 0 ? null : d > 0 === goalDir > 0;
    const color = good === null ? c.text2 : good ? c.green : c.red;
    return { color, text: fmtSigned(dv) };
  };
  const bmiLabel =
    body?.bmi == null
      ? ''
      : body.bmi >= 30
        ? pick(locale, 'Ожирение', 'Obesity')
        : body.bmi >= 25
          ? pick(locale, 'Избыточный вес', 'Overweight')
          : body.bmi < 18.5
            ? pick(locale, 'Дефицит', 'Underweight')
            : pick(locale, 'Норма', 'Normal');
  const bmiColor =
    body?.bmi == null
      ? undefined
      : body.bmi >= 30
        ? c.red
        : body.bmi >= 25
          ? c.orange
          : body.bmi < 18.5
            ? c.orange
            : c.green;

  return (
    <div
      ref={diaryRootRef}
      className="wd-diary diary-scrollbar"
      role="dialog"
      aria-modal="true"
      aria-label={pick(locale, 'Дневник веса и замеров', 'Weight and measurement diary')}
      tabIndex={-1}
      style={{
        ...diaryDarkTokens,
        position: 'fixed',
        inset: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 2000,
        background: 'var(--surface-canvas, #090b0f)',
        color: c.text,
        overflowY: 'auto',
        overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch',
        overscrollBehavior: 'contain',
      }}
    >
      <DiaryHeader
        accent={colors.primary}
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <NativeIcon name="kettlebell" size={18} /> {pick(locale, 'Вес и замеры', 'Weight & measurements')}
          </span>
        }
        count={rows.length}
        countLabel="записей"
        onClose={onClose}
        onAdd={() => setModal(true)}
        addLabel="+ Добавить"
        onToday={() => setModal(true)}
        undoActive={!!undo}
        onUndo={() => {
          if (!undo) return;
          const snapshot = undo;
          void commit(snapshot.rows, false).then(async (ok) => {
            if (!ok) return;
            if (snapshot.photos) {
              try {
                await restoreWeightPhotos(snapshot.photos);
              } catch {
                toastStore.error(pick(locale, '⚠️ Не удалось восстановить фото', '⚠️ Could not restore photos'));
              }
            }
            setUndo(null);
          });
        }}
        exportActions={[
          { label: pick(locale, '📥 CSV-файл', '📥 CSV file'), onClick: doExportCsv },
          { label: pick(locale, '📤 Импорт CSV', '📤 Import CSV'), onClick: () => importInputRef.current?.click() },
          {
            label: pick(locale, '🖨 Печать / HTML (PDF через печать)', '🖨 Print / HTML (PDF via print)'),
            onClick: doPrint,
          },
          {
            label: pick(locale, '📄 HTML: все дневники (PDF через печать)', '📄 HTML: all diaries (PDF via print)'),
            onClick: exportAllDiaries,
          },
          {
            label: pick(locale, '🗄 Архив', '🗄 Archive'),
            onClick: () => setShowArchive((v: boolean) => !v),
            danger: false,
          },
          { label: pick(locale, '📥 Фото из архива', '📥 Photos from archive'), onClick: importArchivePhotos },
          { label: pick(locale, '🖼 Сбросить фото', '🖼 Reset photos'), onClick: clearAllPhotos, danger: true },
          { label: pick(locale, '📋 Из профиля', '📋 From profile'), onClick: syncFromProfile },
          { label: pick(locale, '💾 В профиль', '💾 To profile'), onClick: syncToProfile },
          {
            label: pick(locale, '🗑 Очистить дневник', '🗑 Clear diary'),
            onClick: () => {
              if (!rows.length) return;
              void (async () => {
                const confirmed = await confirm({
                  title: pick(locale, 'Очистить дневник?', 'Clear diary?'),
                  message: pick(
                    locale,
                    'Все записи веса и замеров будут удалены. Действие можно отменить кнопкой «Отменить».',
                    'All weight and measurement entries will be deleted. You can undo it with the “Undo” button.',
                  ),
                  confirmLabel: pick(locale, 'Очистить', 'Clear'),
                  cancelLabel: pick(locale, 'Отмена', 'Cancel'),
                  danger: true,
                });
                if (!confirmed) return;
                if (await commit([])) toastStore.success(pick(locale, '🗑 Дневник очищен', '🗑 Diary cleared'));
              })();
            },
            danger: true,
          },
        ]}
      />
      <input
        ref={importInputRef}
        type="file"
        accept=".csv,text/csv"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportCsv(f);
        }}
      />

      <main style={{ maxWidth: 900, margin: '0 auto', padding: '8px 14px 72px' }}>
        {rows.length === 0 && (
          <div style={{ ...card, marginTop: 12 }}>
            <div style={{ textAlign: 'center', padding: '30px 12px' }}>
              <div style={{ fontSize: 32, marginBottom: 10, lineHeight: 1, display: 'inline-block' }}>⚖️</div>
              <b style={{ fontSize: 15, letterSpacing: '-0.2px' }}>
                {pick(locale, 'Пока нет записей веса', 'No weight entries yet')}
              </b>
              <p style={{ color: c.text3, fontSize: 12, margin: '6px 0 16px' }}>
                {pick(
                  locale,
                  'Добавьте первую запись — через «+ Добавить» или быстрый ввод ниже',
                  'Add your first entry via “+ Add” or quick entry below',
                )}
              </p>
              <button style={btnPrimary} onClick={() => setModal(true)}>
                {pick(locale, '+ Добавить запись', '+ Add entry')}
              </button>
            </div>
          </div>
        )}

        {showArchive && archiveRows.length > 0 && (
          <details style={card} open>
            <summary style={sum}>
              <span>🗄</span>{' '}
              {pick(
                locale,
                `Архив — ${ruCount(archiveRows.length, RU_ENTRIES)} старше 365 дней`,
                `Archive — ${archiveRows.length} ${archiveRows.length === 1 ? 'entry' : 'entries'} older than 365 days`,
              )}
              <span style={{ marginLeft: 'auto', color: c.text3, fontSize: 11, transition: 'transform 0.2s' }}>▾</span>
            </summary>
            <div style={{ display: 'flex', gap: 8, margin: '10px 0' }}>
              <button style={btn} onClick={exportArchiveCsv}>
                {pick(locale, 'CSV архива', 'Archive CSV')}
              </button>
            </div>
            <input
              type="text"
              style={{ ...input, minHeight: 44, width: '100%', boxSizing: 'border-box', marginBottom: 8 }}
              placeholder={pick(locale, 'Поиск по дате или заметке', 'Search by date or note')}
              aria-label={pick(locale, 'Поиск по архиву веса', 'Search weight archive')}
              value={archiveQuery}
              onChange={(e) => {
                setArchiveQuery(e.target.value);
                setArchivePage(1);
              }}
            />
            <div role="status" aria-live="polite" style={{ fontSize: 12, color: c.text3, marginBottom: 8 }}>
              {archiveFiltered.length === 0
                ? pick(
                    locale,
                    `Ничего не найдено по запросу «${archiveQuery.trim()}»`,
                    `Nothing found for “${archiveQuery.trim()}”`,
                  )
                : pick(
                    locale,
                    `Показано ${archiveVisible.length} из ${archiveFiltered.length}`,
                    `Showing ${archiveVisible.length} of ${archiveFiltered.length}`,
                  )}
            </div>
            {archiveFiltered.length > 0 && (
              <div
                style={{
                  maxHeight: 320,
                  overflowY: 'auto',
                  border: '1px solid rgba(255,255,255,0.06)',
                  borderRadius: 12,
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>{pick(locale, 'Дата', 'Date')}</th>
                      <th style={thStyle}>{pick(locale, 'Вес', 'Weight')}</th>
                      <th style={thStyle}>{pick(locale, 'Жир %', 'Fat %')}</th>
                      <th style={thStyle}>{pick(locale, 'Заметка', 'Note')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {archiveVisible.map((r) => (
                      <tr key={r.date} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: 6 }}>{fmtDate(r.date)}</td>
                        <td style={{ padding: 6 }}>{fmtW(r.weight)}</td>
                        <td style={{ padding: 6 }}>{r.bodyFat !== undefined ? r.bodyFat + '%' : '—'}</td>
                        <td style={{ padding: 6 }}>{r.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {archiveVisible.length < archiveFiltered.length && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
                <button
                  type="button"
                  style={{ ...btn, minHeight: 44, minWidth: 44 }}
                  onClick={() => setArchivePage((p) => p + 1)}
                >
                  {pick(locale, 'Показать ещё', 'Show more')}
                </button>
              </div>
            )}
          </details>
        )}

        {showArchive && archiveRows.length === 0 && (
          <div
            data-archive="empty"
            role="status"
            aria-live="polite"
            style={{ ...card, color: c.text3, fontSize: 12.5, lineHeight: 1.45 }}
          >
            {pick(
              locale,
              'Архив пуст — записи старше 365 дней появятся здесь',
              'Archive is empty — entries older than 365 days appear here',
            )}
          </div>
        )}

        {/* ── Инструменты: диапазон · поиск · цель · единицы ── */}
        <section style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '14px 0 2px' }}>
          <div style={segWrap} role="group" aria-label={pick(locale, 'Диапазон', 'Range')}>
            {(['all', '7', '30', '90'] as const).map((r) => (
              <button
                key={r}
                style={{ ...segBtn(range === r), minHeight: 44 }}
                aria-pressed={range === r}
                onClick={() => {
                  setRange(r);
                  setPage(1);
                }}
              >
                {r === 'all' ? pick(locale, 'Всё', 'All') : pick(locale, `${r}д`, `${r}d`)}
              </button>
            ))}
          </div>
          <div
            style={{ position: 'relative', flex: '1 1 140px', minWidth: 120, display: 'flex', alignItems: 'center' }}
          >
            <input
              style={{ ...input, flex: 1, paddingRight: query ? 48 : undefined }}
              placeholder={pick(locale, 'Поиск', 'Search')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              aria-label={pick(locale, 'Поиск по дате и полям', 'Search by date and fields')}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                aria-label={pick(locale, 'Очистить поиск', 'Clear search')}
                style={{
                  position: 'absolute',
                  right: 2,
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 12,
                  color: c.text3,
                  cursor: 'pointer',
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 14,
                }}
              >
                ✕
              </button>
            )}
          </div>
          <div style={segWrap} role="radiogroup" aria-label={pick(locale, 'Единицы измерения', 'Units')}>
            {(['kg', 'lbs'] as const).map((u) => (
              <button
                key={u}
                type="button"
                role="radio"
                aria-checked={units === u}
                style={{ ...segBtn(units === u), minHeight: 44 }}
                onClick={() => selectUnits(u)}
                title={u === 'kg' ? pick(locale, 'Килограммы', 'Kilograms') : pick(locale, 'Фунты', 'Pounds')}
              >
                {u === 'kg' ? pick(locale, 'кг', 'kg') : weightUnitLabel('imperial')}
              </button>
            ))}
          </div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              color: c.text3,
              whiteSpace: 'nowrap',
            }}
          >
            {pick(locale, 'Цель', 'Goal')}
            <input
              style={{ ...input, width: 74 }}
              type="number"
              step="0.1"
              min={0}
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              onFocus={() => {
                goalFocusedRef.current = true;
              }}
              onBlur={() => {
                goalFocusedRef.current = false;
                commitGoalDraft();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitGoalDraft();
                }
              }}
              aria-label={pick(locale, 'Целевой вес', 'Target weight')}
            />
            {wUnit}
          </label>
        </section>

        {/* ── Быстрый ввод — премиум ── */}
        <section
          style={
            {
              ...card,
              background: `linear-gradient(135deg, ${withAlpha(colors.primary, '1a')}, transparent 68%), rgba(28,28,32,0.72)`,
              border: `1px solid ${withAlpha(colors.primary, '2e')}`,
              boxShadow: '0 8px 28px rgba(0,0,0,0.24), inset 0 1px 0 rgba(255,255,255,0.06)',
            } as React.CSSProperties & {}
          }
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ ...metricLabel, marginBottom: 0, color: colors.primary, fontWeight: 800 }}>
              ⚡ {pick(locale, 'Быстрый ввод', 'Quick entry')}
            </span>
            <input
              className="wt-quick-input"
              style={{ ...input, width: 96, minHeight: 44, fontSize: 16 }}
              type="number"
              step="0.1"
              min={weightToDisplay(20, displayUnits)}
              max={weightToDisplay(400, displayUnits)}
              placeholder={pick(locale, `Вес, ${wUnit}`, `Weight, ${wUnit}`)}
              value={quickW}
              onChange={(e) => setQuickW(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') quickAdd();
              }}
              aria-label={pick(locale, 'Быстрый ввод веса', 'Quick weight entry')}
            />
            <div
              style={{
                display: 'inline-flex',
                borderRadius: 10,
                overflow: 'hidden',
                border: `1px solid ${colors.border}`,
                flexShrink: 0,
              }}
              role="radiogroup"
              aria-label={pick(locale, 'Время суток', 'Time of day')}
            >
              {(['morning', 'evening'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={quickTod === t}
                  onClick={() => setQuickTod(t)}
                  className="wt-tod"
                  style={{
                    ...input,
                    width: 88,
                    minHeight: 44,
                    cursor: 'pointer',
                    textAlign: 'center',
                    border: 'none',
                    borderRadius: 0,
                    background: quickTod === t ? withAlpha(colors.primary, '29') : 'transparent',
                    color: quickTod === t ? colors.primary : colors.textMuted,
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  {t === 'morning' ? pick(locale, '🌅 Утро', '🌅 Morning') : pick(locale, '🌙 Вечер', '🌙 Evening')}
                </button>
              ))}
            </div>
            <button
              className="wt-quick-add"
              style={{ ...btnPrimary, minHeight: 44 }}
              onClick={quickAdd}
              disabled={
                !(
                  Number(quickW) >= weightToDisplay(20, displayUnits) &&
                  Number(quickW) <= weightToDisplay(400, displayUnits)
                )
              }
            >
              {pick(locale, '+ Записать', '+ Log')}
            </button>
            {rows.some((r) => r.date === todayIso()) && (
              <small style={{ color: c.orange, fontSize: 11 }}>
                {pick(
                  locale,
                  'Сегодня уже есть запись — будет обновлена',
                  'A today entry already exists — it will be updated',
                )}
              </small>
            )}
          </div>
        </section>

        {/* ── Сводка: герой + плитки ── */}
        {body && (
          <section style={{ ...card, padding: 18 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <span style={metricLabel}>{pick(locale, 'Текущий вес', 'Current weight')}</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
                  <AnimatedCounter
                    value={dispW(body.latest.weight) || 0}
                    decimals={1}
                    duration={400}
                    suffix={` ${wUnit}`}
                    style={{
                      fontSize: 34,
                      fontWeight: 700,
                      letterSpacing: '-0.8px',
                      fontVariantNumeric: 'tabular-nums',
                      color: c.text,
                      fontFamily: FONT,
                      lineHeight: 1.1,
                    }}
                  />
                </div>
                <div style={metricDelta}>
                  Δ {fmtSigned(dispW(body.weightDelta) || 0)} {wUnit} · {interpretWeight(body.weightDelta, goal)}
                  {trendNormalized && (
                    <span style={{ color: c.blue, marginLeft: 6 }}>
                      · {pick(locale, 'тренд по утренним ☀', 'morning trend ☀')}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={metricLabel}>BMI</span>
                <div style={{ ...metricValue, fontSize: 22, color: bmiColor || c.text, marginTop: 2 }}>
                  {body.bmi?.toFixed(1) ?? '—'}
                </div>
                <div style={metricDelta}>
                  {bmiLabel || pick(locale, 'укажите рост в профиле', 'set height in profile')}
                </div>
              </div>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 8,
                marginTop: 14,
              }}
            >
              {[
                [
                  pick(locale, 'Δ вес', 'Δ weight'),
                  dispW(body.weightDelta),
                  wUnit,
                  interpretWeight(body.weightDelta, goal),
                ],
                [pick(locale, '% жира', '% fat'), body.latest.bodyFat, '%', interpretFat(body.fatDelta)],
                [pick(locale, 'Δ жира', 'Δ fat'), body.fatDelta, '%', interpretFat(body.fatDelta)],
                [
                  pick(locale, 'Мышцы', 'Muscle'),
                  dispW(body.latest.muscleMass),
                  wUnit,
                  interpretMuscle(body.leanDelta),
                ],
                [pick(locale, 'Δ мышц', 'Δ muscle'), dispW(body.leanDelta), wUnit, interpretMuscle(body.leanDelta)],
                [pick(locale, 'Δ талии', 'Δ waist'), dispL(body.waistDelta), lUnit, interpretWaist(body.waistDelta)],
              ].map(([k, val, unit, insight]) => {
                const numVal = typeof val === 'number' && Number.isFinite(val) ? val : null;
                const isDelta = String(k).startsWith('Δ');
                const deltaColor =
                  isDelta && numVal !== null ? (numVal < 0 ? c.green : numVal > 0 ? c.red : c.text3) : undefined;
                return (
                  <div key={String(k)} style={tile}>
                    <span style={metricLabel}>{k}</span>
                    <div style={{ ...metricValue, color: deltaColor || c.text, marginTop: 1 }}>
                      {numVal === null ? (
                        '—'
                      ) : (
                        <AnimatedCounter
                          value={Math.abs(numVal)}
                          decimals={unit === '%' ? 0 : 1}
                          duration={400}
                          prefix={isDelta ? (numVal > 0 ? '+' : '') : ''}
                          suffix={` ${unit}`}
                          style={{ ...metricValue, color: deltaColor || c.text }}
                        />
                      )}
                    </div>
                    {insight && <span style={metricDelta}>{insight}</span>}
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                marginTop: 12,
                paddingTop: 12,
                borderTop: '0.5px solid rgba(255,255,255,0.07)',
              }}
            >
              {[
                [pick(locale, 'Среднее', 'Average'), dispW(distribution?.mean), wUnit],
                [pick(locale, 'Медиана', 'Median'), dispW(distribution?.median), wUnit],
                [
                  pick(locale, 'Мин/макс', 'Min/max'),
                  extremes.min && extremes.max ? [dispW(extremes.min.value), dispW(extremes.max.value)] : null,
                  '',
                ],
                [pick(locale, 'Серия', 'Streak'), streak.current, pick(locale, 'дн', 'd')],
                [pick(locale, 'Δ нед.', 'Δ wk'), dispW(comparison.delta), wUnit],
                [pick(locale, 'Δ 30д', 'Δ 30d'), dispW(body.delta30 ?? null), wUnit],
                [pick(locale, 'Δ 90д', 'Δ 90d'), dispW(body.delta90 ?? null), wUnit],
                [pick(locale, 'Аномалии', 'Anomalies'), anomalies.length, ''],
              ].map(([k, v, u]) => {
                let content: React.ReactNode = '—';
                if (Array.isArray(v)) {
                  content = (
                    <b style={tnum}>
                      {v[0] !== null ? v[0].toFixed(1) : '—'}/{v[1] !== null ? v[1].toFixed(1) : '—'}
                    </b>
                  );
                } else if (typeof v === 'number' && Number.isFinite(v)) {
                  const decimals = u === 'дн' || u === 'd' ? 0 : 1;
                  const isDelta = String(k).startsWith('Δ');
                  const color = isDelta ? (v < 0 ? c.green : v > 0 ? c.red : c.text3) : undefined;
                  content = (
                    <b style={{ color, ...tnum }}>
                      {v < 0 ? '−' : ''}
                      {Math.abs(v).toFixed(decimals)} {u}
                    </b>
                  );
                }
                return (
                  <span
                    key={String(k)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 10px',
                      borderRadius: 999,
                      background: c.row,
                      border: `1px solid ${c.cardBorder}`,
                      fontSize: 11,
                      color: c.text2,
                    }}
                  >
                    <span style={{ color: c.text3, fontSize: 10 }}>{k}</span> {content}
                  </span>
                );
              })}
            </div>
          </section>
        )}

        {/* ── Прогресс к цели ── */}
        {goalProgress && (
          <section style={card}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <b style={{ fontSize: 14, letterSpacing: '-0.2px' }}>
                {pick(locale, 'Цель', 'Goal')} {fmtW(goal, 1)}
              </b>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <label style={{ fontSize: 11, color: c.text3 }}>
                  {pick(locale, 'К дате', 'By date')}
                  <input
                    type="date"
                    style={{ ...input, width: 150, minHeight: 44, display: 'inline-block', marginLeft: 6 }}
                    value={goalDate}
                    onChange={(e) => setGoalDate(e.target.value)}
                    aria-label={pick(locale, 'Дата достижения цели', 'Target date')}
                  />
                </label>
                {eta ? (
                  <small style={{ color: c.orange, fontSize: 11 }}>
                    {weightFit
                      ? (weightFit.slopePerDay * 7 >= 0 ? '+' : '') +
                        weightRateToDisplay(weightFit.slopePerDay * 7, displayUnits).toFixed(2)
                      : ''}{' '}
                    {rateUnit} · ETA ≈ {eta.weeks} {pick(locale, 'нед', 'wk')}
                  </small>
                ) : (
                  <small style={{ color: c.text3, fontSize: 11 }}>
                    {pick(locale, 'Тренд не направлен к цели', 'Trend is not heading toward goal')}
                  </small>
                )}
                {pace && (
                  <small style={{ color: Math.abs(pace.kgPerWeek) >= 0.25 ? c.orange : c.green, fontSize: 11 }}>
                    {pick(locale, 'Нужно', 'Needed')} {pace.kgPerWeek > 0 ? '+' : ''}
                    {weightRateToDisplay(pace.kgPerWeek, displayUnits).toFixed(2)} {rateUnit} · {pace.days}{' '}
                    {pick(locale, 'дн.', 'd')}
                  </small>
                )}
              </div>
            </div>
            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: 'rgba(255,255,255,0.08)',
                marginTop: 12,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: (goalProgress.pct === null ? 0 : Math.max(0, Math.min(100, goalProgress.pct))) + '%',
                  borderRadius: 999,
                  transition: 'width 0.5s ease',
                  background: goalProgress.done
                    ? c.green
                    : goalProgress.pct === null
                      ? c.purple
                      : goalProgress.pct < 0
                        ? c.red
                        : `linear-gradient(90deg, ${withAlpha(colors.primary, '99')}, ${colors.primary})`,
                }}
              />
            </div>
            <small style={{ display: 'block', marginTop: 6, color: c.text3, fontSize: 11 }}>
              {fmtW(goalProgress.start)} → {fmtW(goalProgress.cur)} · {pick(locale, 'прогресс', 'progress')}{' '}
              {goalProgress.pct === null ? '—' : goalProgress.pct + '%'}
              {!goalProgress.done &&
                ` · ${pick(locale, 'осталось', 'left')} ${fmtW(Math.abs(goal - goalProgress.cur))}`}
            </small>
          </section>
        )}

        {/* ── График ── */}
        <h2 style={sectionHeader}>
          {pick(locale, 'График', 'Chart')}
          {range !== 'all' ? pick(locale, ` · последние ${range} дн`, ` · last ${range} days`) : ''}
        </h2>
        <section style={card}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <button
              style={{ ...chip(showMA, c.green), minHeight: 44 }}
              onClick={() => setShowMA((v) => !v)}
              aria-pressed={showMA}
            >
              {pick(locale, 'MA 7д', 'MA 7d')}
            </button>
            <span style={{ width: 1, height: 18, background: c.hairline }} />
            {FIELDS.map((f) => (
              <button
                key={f}
                style={{ ...chip(activeChartFields.includes(f), FIELD_COLORS[f] || c.green), minHeight: 44 }}
                onClick={() => toggleChartField(f)}
                aria-pressed={activeChartFields.includes(f)}
              >
                {lbl(f)}
              </button>
            ))}
          </div>
          <div className="wd-chart-wrap">
            <OverlayChart
              series={chartSeries}
              target={activeChartFields.includes('weight') && goal > 0 ? displayPointValue('weight', goal) : undefined}
              targetZone={displayPointValue('weight', 0.5)}
              projections={chartProjectionDisplay}
              movingAverage={showMA && activeChartFields.includes('weight') ? ma7 : undefined}
              rightAxis={rightAxis}
              notes={chartNotes}
              valueSuffixes={chartValueSuffixes}
              locale={locale}
              onSvg={(x) => exportSvgAsFile(x, `${svgName}.svg`)}
              onPng={(x) => exportSvgAsPng(x, `${svgName}.png`)}
              onSwipeField={(field) => {
                const f = field as Field;
                if (activeChartFields.includes(f)) setActiveChartFields((prev) => prev.filter((x) => x !== f));
                else setActiveChartFields((prev) => [...prev, f]);
              }}
            />
          </div>
        </section>

        {/* ── Утро vs вечер ── */}
        {(todInsight.morning || todInsight.evening) && (
          <section style={card}>
            <b style={{ fontSize: 13, letterSpacing: '-0.1px' }}>
              {pick(locale, '🌅 Утро vs 🌙 Вечер', '🌅 Morning vs 🌙 Evening')}
            </b>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 8,
                marginTop: 10,
              }}
            >
              {[
                [pick(locale, 'Утро (среднее)', 'Morning (avg)'), todInsight.morning?.avg, todInsight.morning?.count],
                [pick(locale, 'Вечер (среднее)', 'Evening (avg)'), todInsight.evening?.avg, todInsight.evening?.count],
              ].map(([k, v, n]) => (
                <div key={String(k)} style={tile}>
                  <span style={metricLabel}>{k}</span>
                  <div style={metricValue}>
                    {typeof v === 'number' ? (dispW(v) as number).toFixed(1) + ' ' + wUnit : '—'}
                  </div>
                  {typeof n === 'number' && (
                    <span style={metricDelta}>
                      {pick(locale, `${n} записей`, `${n} ${n === 1 ? 'entry' : 'entries'}`)}
                    </span>
                  )}
                </div>
              ))}
              {todInsight.swing !== null && (
                <div style={tile}>
                  <span style={metricLabel}>{pick(locale, 'Разброс', 'Spread')}</span>
                  <div
                    style={{
                      ...metricValue,
                      fontSize: 15,
                      color: Math.abs(todInsight.swing) >= 0.3 ? c.blue : c.text3,
                    }}
                  >
                    {fmtSigned(dispW(todInsight.swing) || 0)} {wUnit}
                  </div>
                  <span style={metricDelta}>
                    {Math.abs(todInsight.swing) >= 0.3
                      ? pick(
                          locale,
                          `вечер в среднем ${todInsight.swing > 0 ? 'выше' : 'ниже'} на ${Math.abs(dispW(todInsight.swing) || 0).toFixed(1)} ${wUnit}`,
                          `evening on average ${todInsight.swing > 0 ? 'higher' : 'lower'} by ${Math.abs(dispW(todInsight.swing) || 0).toFixed(1)} ${wUnit}`,
                        )
                      : pick(locale, 'утро ≈ вечер', 'morning ≈ evening')}
                  </span>
                </div>
              )}
            </div>
            <small style={{ display: 'block', marginTop: 8, fontSize: 11, color: c.text3 }}>
              {pick(
                locale,
                'Разброс «утро/вечер» нормален (еда и вода). Для честного тренда взвешивайтесь в одно и то же время.',
                'Morning/evening swing is normal (food and water). Weigh yourself at the same time for an honest trend.',
              )}
            </small>
          </section>
        )}

        {photoPairs && (
          <section style={card}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <b style={{ fontSize: 13, letterSpacing: '-0.1px' }}>{pick(locale, 'До / После', 'Before / After')}</b>
              <small style={{ color: c.text3, fontSize: 11 }}>
                {fmtDate(photoPairs.before.date)} → {fmtDate(photoPairs.after.date)}
              </small>
            </div>
            <div
              style={{
                position: 'relative',
                marginTop: 12,
                borderRadius: 14,
                overflow: 'hidden',
                aspectRatio: '3/4',
                maxHeight: 340,
                width: '100%',
                background: '#0c0c0e',
              }}
            >
              <img
                src={photoPairs.after.photos![0]}
                alt={pick(locale, 'после', 'after')}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <img
                src={photoPairs.before.photos![0]}
                alt={pick(locale, 'до', 'before')}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  clipPath: 'inset(0 ' + (100 - comparePos) + '% 0 0)',
                  transition: 'clip-path 0.1s linear',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: comparePos + '%',
                  width: 2,
                  background: '#fff',
                  opacity: 0.85,
                  pointerEvents: 'none',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: '50%',
                    left: -11,
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: '#fff',
                    transform: 'translateY(-50%)',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <span style={{ color: '#111', fontSize: 10 }}>⇔</span>
                </div>
              </div>
              <span
                style={{
                  position: 'absolute',
                  left: 8,
                  top: 8,
                  padding: '4px 11px',
                  borderRadius: 999,
                  background: 'rgba(0,0,0,0.65)',
                  border: '1px solid rgba(255,255,255,0.16)',
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#fff',
                }}
              >
                {pick(locale, 'До', 'Before')} ({fmtShortDate(photoPairs.before.date)})
              </span>
              <span
                style={{
                  position: 'absolute',
                  right: 8,
                  top: 8,
                  padding: '4px 11px',
                  borderRadius: 999,
                  background: 'rgba(0,0,0,0.65)',
                  border: '1px solid rgba(255,255,255,0.16)',
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#fff',
                }}
              >
                {pick(locale, 'После', 'After')} ({fmtShortDate(photoPairs.after.date)})
              </span>
            </div>
            <div
              className="pf-range-hit"
              style={{
                position: 'relative',
                height: 44,
                display: 'flex',
                alignItems: 'center',
                marginTop: 10,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  height: 6,
                  borderRadius: 3,
                  background: 'rgba(255,255,255,0.12)',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  width: `${comparePos}%`,
                  height: 6,
                  borderRadius: 3,
                  background: c.green,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: `calc(${comparePos}% - ${comparePos * 0.18}px)`,
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  background: c.green,
                  boxShadow: '0 0 8px rgba(0,0,0,0.35)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="range"
                min={0}
                max={100}
                value={comparePos}
                onChange={(e) => setComparePos(Number(e.target.value))}
                aria-label={pick(locale, 'Позиция разделителя до/после', 'Before/after divider position')}
                style={{
                  position: 'relative',
                  width: '100%',
                  height: 44,
                  minHeight: 44,
                  opacity: 0,
                  cursor: 'pointer',
                  margin: 0,
                }}
              />
            </div>
          </section>
        )}

        {heatmap && (
          <details style={card}>
            <summary style={sum}>
              <span>🗓</span>{' '}
              {pick(
                locale,
                `Календарь веса (${ruCount(heatmap.cells.flat().filter(Boolean).length, RU_ENTRIES)})`,
                `Weight calendar (${heatmap.cells.flat().filter(Boolean).length})`,
              )}
              <span style={{ marginLeft: 'auto', color: c.text3, fontSize: 11 }}>▾</span>
            </summary>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginTop: 10 }}>
              {(locale === 'en'
                ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
                : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
              ).map((d) => (
                <small key={d} style={{ textAlign: 'center', color: c.text3, fontSize: 10, fontWeight: 700 }}>
                  {d}
                </small>
              ))}
              {heatmap.cells.flat().map((cell, i) =>
                cell ? (
                  <div
                    key={i}
                    title={`${fmtDate(cell.date)}: ${fmtW(cell.value)}`}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 8,
                      background: `rgba(var(--profile-accent-rgb, 52, 211, 153), ${(0.12 + cell.pct * 0.85).toFixed(2)})`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <small style={{ fontSize: 10, fontWeight: 700, color: '#ffffff' }}>
                      {(dispW(cell.value) as number).toFixed(0)}
                    </small>
                  </div>
                ) : (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px dashed rgba(255,255,255,0.07)',
                    }}
                  />
                ),
              )}
            </div>
            <small style={{ display: 'block', marginTop: 8, color: c.text3, fontSize: 11 }}>
              {pick(locale, 'Мин', 'Min')} {fmtW(heatmap.min)} · {pick(locale, 'Макс', 'Max')} {fmtW(heatmap.max)}
            </small>
          </details>
        )}

        {(weekSummaries.length > 0 || monthSummaries.length > 0) && (
          <details style={card}>
            <summary style={sum}>
              <span>📊</span> {pick(locale, 'Сводки по периодам', 'Period summaries')}
              <span style={{ marginLeft: 'auto', color: c.text3, fontSize: 11 }}>▾</span>
            </summary>
            {weekSummaries.length > 0 && (
              <>
                <b style={{ fontSize: 11, color: c.text3, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  {pick(locale, 'Недели', 'Weeks')}
                </b>
                <div
                  style={{
                    maxHeight: 260,
                    overflowY: 'auto',
                    marginTop: 6,
                    border: '1px solid rgba(255,255,255,0.05)',
                    borderRadius: 12,
                  }}
                >
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{pick(locale, 'Неделя', 'Week')}</th>
                        <th style={thStyle}>{pick(locale, 'Записей', 'Entries')}</th>
                        <th style={thStyle}>{pick(locale, 'Средняя', 'Average')}</th>
                        <th style={thStyle}>Δ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {weekSummaries.map((w) => (
                        <tr key={w.weekStart} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: 6 }}>{fmtDate(w.weekStart)}</td>
                          <td style={{ padding: 6 }}>{w.count}</td>
                          <td style={{ padding: 6 }}>
                            {(dispW(w.mean) as number).toFixed(1)} {wUnit}
                          </td>
                          <td style={{ padding: 6, color: w.delta === null ? c.text3 : w.delta < 0 ? c.green : c.red }}>
                            {w.delta === null ? '—' : (w.delta > 0 ? '+' : '') + (dispW(w.delta) as number).toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {monthSummaries.length > 0 && (
              <>
                <b
                  style={{
                    fontSize: 11,
                    color: c.text3,
                    textTransform: 'uppercase',
                    letterSpacing: '0.4px',
                    display: 'block',
                    marginTop: 10,
                  }}
                >
                  {pick(locale, 'Месяцы', 'Months')}
                </b>
                <div
                  style={{
                    maxHeight: 220,
                    overflowY: 'auto',
                    marginTop: 6,
                    border: '1px solid rgba(255,255,255,0.05)',
                    borderRadius: 12,
                  }}
                >
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{pick(locale, 'Месяц', 'Month')}</th>
                        <th style={thStyle}>{pick(locale, 'Записей', 'Entries')}</th>
                        <th style={thStyle}>{pick(locale, 'Средняя', 'Average')}</th>
                        <th style={thStyle}>Δ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthSummaries.map((m) => (
                        <tr key={m.month} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: 6 }}>{m.month}</td>
                          <td style={{ padding: 6 }}>{m.count}</td>
                          <td style={{ padding: 6 }}>
                            {(dispW(m.mean) as number).toFixed(1)} {wUnit}
                          </td>
                          <td style={{ padding: 6, color: m.delta === null ? c.text3 : m.delta < 0 ? c.green : c.red }}>
                            {m.delta === null ? '—' : (m.delta > 0 ? '+' : '') + (dispW(m.delta) as number).toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </details>
        )}

        <h2 style={sectionHeader}>{pick(locale, 'Состав тела', 'Body composition')}</h2>
        <WeightDiaryVisuals
          rows={rows}
          goal={goal}
          heightCm={profileHeight}
          sex={profileSex}
          units={displayUnits}
          locale={locale}
        />

        {bodyCorrelations.length > 0 && (
          <details style={card}>
            <summary style={sum}>
              <span>🔗</span> {pick(locale, 'Связь веса с замерами', 'Weight correlations with measurements')} (
              {bodyCorrelations.length})<span style={{ marginLeft: 'auto', color: c.text3, fontSize: 11 }}>▾</span>
            </summary>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {bodyCorrelations.map((item) => (
                <span
                  key={item.field}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 999,
                    background: item.r >= 0 ? withAlpha(colors.primary, '1f') : 'rgba(255,69,58,0.12)',
                    fontSize: 11,
                    color: c.text2,
                  }}
                >
                  {lbl(item.field)}: {item.r > 0 ? '+' : ''}
                  {item.r.toFixed(2)} · n={item.n}
                </span>
              ))}
            </div>
          </details>
        )}

        {anomalies.length > 0 && (
          <details style={card}>
            <summary style={{ ...sum, color: c.orange }}>
              <span>⚠</span> {pick(locale, 'Аномалии', 'Anomalies')} ({anomalies.length})
              <span style={{ marginLeft: 'auto', color: c.text3, fontSize: 11 }}>▾</span>
            </summary>
            {anomalies.slice(-5).map((a, i) => (
              <div
                key={`${a.date}-${i}`}
                style={{
                  padding: '8px 11px',
                  borderRadius: 10,
                  background: 'rgba(249,115,22,0.07)',
                  border: '1px solid rgba(249,115,22,0.18)',
                  marginBottom: 6,
                  fontSize: 12.5,
                  color: c.text2,
                  lineHeight: 1.5,
                }}
              >
                <b style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtDate(a.date)}</b>: {a.message}
              </div>
            ))}
          </details>
        )}

        {training && (
          <details style={card}>
            <summary style={sum}>
              <span>🏋️</span> {pick(locale, 'Сила и инсайты', 'Strength and insights')}
              <span style={{ marginLeft: 'auto', color: c.text3, fontSize: 11 }}>▾</span>
            </summary>
            <div
              style={{
                fontSize: 12.5,
                marginTop: 8,
                color: c.text2,
                lineHeight: 1.6,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {pick(locale, 'Последний объём', 'Latest volume')}:{' '}
              <b style={{ color: c.text }}>{Math.round(training.volume)}</b>
              {correlation && (
                <span>
                  {' '}
                  · {pick(locale, 'связь вес/объём', 'weight/volume correlation')}:{' '}
                  <b style={{ color: c.text }}>{correlation.r.toFixed(2)}</b> ({correlation.n}{' '}
                  {pick(locale, 'пар', 'pairs')})
                </span>
              )}
            </div>
            {training.progress.slice(-4).map((x) => (
              <div
                key={x.week}
                style={{
                  fontSize: 12.5,
                  padding: '6px 0',
                  color: c.text2,
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {pick(locale, 'Неделя', 'Week')} {x.week}: {pick(locale, 'объём', 'volume')} {Math.round(x.totalVolume)}{' '}
                · {pick(locale, 'тренировок', 'workouts')} {x.workoutCount} · 1RM {Math.round(x.total1RM)}
              </div>
            ))}
            {[...training.alerts, ...training.insights].map((x, i) => (
              <div key={i} style={{ color: c.orange, fontSize: 12, padding: '3px 0' }}>
                • {x}
              </div>
            ))}
          </details>
        )}

        {/* ── Таблица записей ── */}
        <h2 style={sectionHeader}>{pick(locale, 'Журнал', 'Journal')}</h2>
        <section style={card}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 11, color: c.text3 }}>
              {pick(locale, 'Записей', 'Entries')}: {pageData.total}
            </span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button style={btn} onClick={() => setShowCols((v) => !v)} aria-expanded={showCols}>
                {pick(locale, 'Колонки', 'Columns')} ({visibleCols.length})
              </button>
              <button
                style={btn}
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page <= 1}
                aria-label={locale === 'en' ? 'Previous page' : undefined}
              >
                ←
              </button>
              <span style={{ fontSize: 11, color: c.text3, ...tnum }}>
                {page}/{pageData.totalPages}
              </span>
              <button
                style={btn}
                onClick={() => setPage(Math.min(pageData.totalPages, page + 1))}
                disabled={page >= pageData.totalPages}
                aria-label={locale === 'en' ? 'Next page' : undefined}
              >
                →
              </button>
            </div>
          </div>
          {showCols && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: 10,
                borderRadius: 12,
                background: c.row,
                border: `1px solid ${c.cardBorder}`,
                marginBottom: 10,
              }}
            >
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    {
                      label: pick(locale, 'Вес+состав', 'Weight+composition'),
                      cols: ['weight', 'bodyFat', 'muscleMass', 'waterMass', 'waistCm'] as Field[],
                    },
                    {
                      label: pick(locale, 'Обхваты', 'Girths'),
                      cols: [
                        'weight',
                        'chestCm',
                        'waistCm',
                        'hipCm',
                        'shoulderCm',
                        'bicepCm',
                        'thighCm',
                        'calfCm',
                        'neckCm',
                      ] as Field[],
                    },
                    { label: pick(locale, 'Все', 'All'), cols: [...FIELDS] as Field[] },
                    { label: pick(locale, 'Сброс', 'Reset'), cols: [...DEFAULT_VISIBLE] as Field[] },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.label}
                    style={{ ...btn, minHeight: 44, padding: '10px 14px', fontSize: 12 }}
                    onClick={() => setVisibleCols([...p.cols])}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {FIELDS.map((f) => {
                  const on = visibleCols.includes(f);
                  return (
                    <button
                      key={f}
                      style={{ ...chip(on, FIELD_COLORS[f] || c.green), minHeight: 44 }}
                      onClick={() => setVisibleCols((prev) => (on ? prev.filter((x) => x !== f) : [...prev, f]))}
                      aria-pressed={on}
                    >
                      {lbl(f)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="wd-table-wrap" style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                minWidth: Math.max(720, 260 + visibleCols.length * 56),
                fontSize: 12.5,
              }}
            >
              <thead>
                <tr>
                  <th style={thStyle}>
                    <button
                      style={{
                        background: 'none',
                        border: 'none',
                        color: sort.key === 'date' ? c.green : c.text3,
                        cursor: 'pointer',
                        padding: 6,
                        fontSize: 11,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.6px',
                        minHeight: 44,
                      }}
                      onClick={() =>
                        setSort({ key: 'date', dir: sort.key === 'date' && sort.dir === 'asc' ? 'desc' : 'asc' })
                      }
                    >
                      {pick(locale, 'Дата', 'Date')}
                      {sort.key === 'date' ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                  <th style={thStyle}>Δ</th>
                  {visibleCols.map((f) => (
                    <th key={f} style={thStyle}>
                      <button
                        style={{
                          background: 'none',
                          border: 'none',
                          color: sort.key === LABELS[f] ? c.green : c.text3,
                          cursor: 'pointer',
                          padding: 6,
                          fontSize: 11,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          letterSpacing: '0.6px',
                          minHeight: 44,
                        }}
                        onClick={() =>
                          setSort({
                            key: LABELS[f],
                            dir: sort.key === LABELS[f] && sort.dir === 'asc' ? 'desc' : 'asc',
                          })
                        }
                      >
                        {lbl(f)}
                        {sort.key === LABELS[f] ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                      </button>
                    </th>
                  ))}
                  <th style={thStyle}>{pick(locale, 'Время', 'Time')}</th>
                  <th style={thStyle}>{pick(locale, 'Заметка', 'Note')}</th>
                  <th style={thStyle}>{pick(locale, 'Фото', 'Photos')}</th>
                  <th style={thStyle}>{pick(locale, 'Тренд', 'Trend')}</th>
                  <th style={thStyle}>{pick(locale, 'Действия', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {pageData.pageItems.map((e) => {
                  const row = rows.find((r) => r.date === e.date);
                  if (!row) return null;
                  const dRow = deltaTone(deltaMap.get(row.date));
                  return (
                    <tr key={row.date} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <td data-label={pick(locale, 'Дата', 'Date')} style={{ whiteSpace: 'nowrap', color: c.text2 }}>
                        {editing === row.date ? (
                          <input
                            style={input}
                            type="date"
                            value={String(draft.date || row.date)}
                            onChange={(x) => setDraft({ ...draft, date: x.target.value })}
                            aria-label={pick(locale, 'Дата записи', 'Entry date')}
                          />
                        ) : (
                          fmtDate(row.date)
                        )}
                      </td>
                      <td data-label="Δ" style={{ whiteSpace: 'nowrap', ...tnum, color: dRow.color, fontWeight: 600 }}>
                        {dRow.text}
                      </td>
                      {visibleCols.map((f) => (
                        <td data-label={lbl(f)} key={f}>
                          {fieldCell(row, f)}
                        </td>
                      ))}
                      <td data-label={pick(locale, 'Время', 'Time')} style={{ whiteSpace: 'nowrap' }}>
                        {editing === row.date ? (
                          <div
                            role="radiogroup"
                            aria-label={pick(locale, 'Время суток', 'Time of day')}
                            style={{ display: 'inline-flex', gap: 4 }}
                          >
                            {(['morning', 'evening'] as const).map((t) => {
                              const active = (draft.timeOfDay || 'morning') === t;
                              return (
                                <button
                                  key={t}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  onClick={() => setDraft({ ...draft, timeOfDay: t })}
                                  style={{
                                    ...btn,
                                    minHeight: 44,
                                    minWidth: 44,
                                    padding: '8px 10px',
                                    fontSize: 12,
                                    border: active
                                      ? `1px solid ${withAlpha(c.green, '88')}`
                                      : `1px solid ${c.cardBorder}`,
                                    background: active ? withAlpha(c.green, '29') : 'rgba(255,255,255,0.05)',
                                    color: active ? c.green : c.text,
                                    fontWeight: active ? 800 : 600,
                                  }}
                                >
                                  {t === 'morning'
                                    ? pick(locale, '🌅 Утро', '🌅 Morning')
                                    : pick(locale, '🌙 Вечер', '🌙 Evening')}
                                </button>
                              );
                            })}
                          </div>
                        ) : row.timeOfDay === 'morning' ? (
                          pick(locale, '🌅 Утро', '🌅 Morning')
                        ) : row.timeOfDay === 'evening' ? (
                          pick(locale, '🌙 Вечер', '🌙 Evening')
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label={pick(locale, 'Заметка', 'Note')}>
                        {editing === row.date ? (
                          <input
                            style={input}
                            value={draft.notes || ''}
                            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                            aria-label={pick(locale, 'Заметка', 'Note')}
                          />
                        ) : (
                          row.notes || '—'
                        )}
                      </td>
                      <td data-label={pick(locale, 'Фото', 'Photos')} style={{ whiteSpace: 'nowrap' }}>
                        {row.photos && row.photos.length > 0 ? (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {row.photos.map((src, i) => (
                              <button
                                key={i}
                                type="button"
                                aria-label={pick(
                                  locale,
                                  `Открыть фото за ${row.date}`,
                                  `Open photo for ${fmtDate(row.date)}`,
                                )}
                                onClick={() => setViewPhoto({ src, date: row.date })}
                                style={{
                                  width: 44,
                                  height: 44,
                                  minWidth: 44,
                                  minHeight: 44,
                                  padding: 0,
                                  background: 'transparent',
                                  border: 'none',
                                  borderRadius: 10,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <img
                                  src={src}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  style={{
                                    width: 40,
                                    height: 40,
                                    borderRadius: 10,
                                    objectFit: 'cover',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                  }}
                                />
                              </button>
                            ))}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label={pick(locale, 'Тренд', 'Trend')} style={{ whiteSpace: 'nowrap' }}>
                        <TrendSpark row={row} rows={rows} goalDir={goalDir} locale={locale} />
                      </td>
                      <td data-label={pick(locale, 'Действия', 'Actions')} style={{ whiteSpace: 'nowrap' }}>
                        {editing === row.date ? (
                          <>
                            <button style={btn} onClick={saveEdit}>
                              {pick(locale, 'Сохранить', 'Save')}
                            </button>{' '}
                            <button
                              style={btn}
                              onClick={() => {
                                setDraft({});
                                setDraftText({});
                                setEditing(null);
                              }}
                            >
                              {pick(locale, 'Отмена', 'Cancel')}
                            </button>
                          </>
                        ) : (
                          <>
                            <button style={btn} onClick={() => beginEdit(row)}>
                              {pick(locale, 'Изменить', 'Edit')}
                            </button>{' '}
                            <button
                              style={{ ...btn, color: c.red }}
                              onClick={() => void commit(rows.filter((r) => r.date !== row.date))}
                            >
                              {pick(locale, 'Удалить', 'Delete')}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <AddBodyMeasurementsModal
        open={modal}
        onClose={() => setModal(false)}
        onSave={(x) => commit([x as WeightEntry, ...rows.filter((r) => r.date !== x.date)])}
      />
      {viewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pick(locale, 'Просмотр фото', 'Photo viewer')}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 3000,
            background: 'rgba(0,0,0,0.92)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          onClick={() => setViewPhoto(null)}
        >
          <button
            ref={photoCloseRef}
            type="button"
            style={{
              position: 'absolute',
              top: 16,
              right: 16,
              background: 'rgba(44,44,46,0.9)',
              border: '1px solid rgba(255,255,255,0.2)',
              color: '#fff',
              width: 44,
              height: 44,
              minWidth: 44,
              minHeight: 44,
              borderRadius: 14,
              cursor: 'pointer',
              fontSize: 18,
              zIndex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onClick={() => setViewPhoto(null)}
            aria-label={pick(locale, 'Закрыть просмотр фото', 'Close photo viewer')}
          >
            ×
          </button>
          <img
            src={viewPhoto.src}
            alt=""
            style={{ maxWidth: '90vw', maxHeight: '85vh', borderRadius: 18, boxShadow: '0 12px 40px rgba(0,0,0,0.6)' }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 16,
              background: 'rgba(0,0,0,0.82)',
              padding: '7px 15px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.14)',
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {fmtDate(viewPhoto.date)}
          </div>
        </div>
      )}
    </div>
  );
};

/** Дневник веса с app-style подтверждениями (АПК: без системного confirm). */
export const WeightDiary: React.FC<DiaryWindowProps> = (props) => (
  <ConfirmDialogProvider>
    <WeightDiaryInner {...props} />
  </ConfirmDialogProvider>
);
