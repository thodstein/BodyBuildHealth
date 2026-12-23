/**
 * PrepCycleCard.tsx — карточка «🏁 Prep-цикл / Prep-сезон» в ручном редакторе (BB/hybrid).
 *
 * Переносит prep-season/prep-cycle из ББ-авто в ручной контур:
 *   параметры (категория/пол/дата/недели/тапер/акцент/минимум/объём/делоды/вес/%жира/PED)
 *   → buildManualPrepCycle (движок bb-prep-cycle без throw)
 *   → превью фаз/объёма/предупреждений/кардио/прогноза/питания/готовности/выполнения
 *   → «Заменить недели программы»: prepCycleResultToUserProgram → onChange.
 *
 * Принципы:
 *   - по умолчанию свёрнута и НИЧЕГО не пишет в storage (ни на mount, ни на render);
 *   - применяется только к BB (`bb.weeks`) или hybrid (`hybrid.bbWeeks`; PL-дни/plRef не трогаются);
 *     embedded-гибрид (ПЛ-дни внутри BB-недель) отклоняется с явным предупреждением;
 *   - общий контур с питанием/тапером ББ — только явным чипом «Подключить к питанию»
 *     (storeContestPrepPlan в профиль), по умолчанию ВЫКЛ;
 *   - без <select>/native checkbox, тач-цели ≥44px, 390px без overflow;
 *   - ошибки валидации → role="alert", onChange не вызывается; успех → role="status".
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CARD, BTN, BTN_GHOST, DIM, ACCENT, IN } from './ManualUI';
import {
  PREP_ACCENT_OPTIONS,
  PREP_MINIMAL_OPTIONS,
  PREP_MINIMAL_MODE_LABELS,
  prepSplitProfile,
  type PrepMinimalMode,
} from '../../../engines/bb/bb-prep-splits';
import {
  CATEGORY_PROFILES,
  prepTrainingCompliance,
  type BBContestCategory,
  type ContestEventEntry,
} from '../../../engines/bb/bb-contest-prep.engine';
import {
  recommendMinimalMode,
  type PrepCycleConfig,
  type PrepCycleResult,
  type PrepSeasonConfig,
  type PrepSeasonResult,
  type PrepVolumeStrategy,
} from '../../../engines/bb/bb-prep-cycle.engine';
import { storeContestPrepPlan } from '../../../engines/bb/bb-contest-prep-sync';
import { buildPrepCycleAsync, buildPrepSeasonAsync } from '../../../engines/bb/bb-build-async';
import { printHtmlApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { ruCount, RU_CYCLES, RU_STARTS } from '../../../engines/ru-plural';
import {
  prepProfileDefaults,
  validateManualPrepConfig,
  buildManualPrepCycle,
  buildManualPrepSeason,
  prepCycleResultToUserProgram,
  prepCycleResultToContestSync,
  prepSummaryForUi,
  prepCycleConfigToSeasonConfig,
  prepApplyTarget,
  prepHybridEmbeddedInBb,
  prepApplyDelta,
  MANUAL_PREP_PRESETS,
  manualPrepPresetConfig,
  MAX_MANUAL_PREP_VARIANTS,
  loadManualPrepVariants,
  saveManualPrepVariant,
  deleteManualPrepVariant,
  sanitizeManualPrepVariantForm,
  sanitizeManualPrepVariantCompetitions,
  buildManualPrepPrintHtml,
  buildManualPrepIcs,
  buildManualPrepJson,
  type ManualPrepSummary,
  type PrepProfileSettingsLike,
  type ManualPrepVariant,
  type ManualPrepVariantFormValues,
  type ManualPrepPresetId,
  type ManualPrepExportMeta,
  type ManualPrepBuildResult,
} from '../../../engines/manual-constructor/manual-bb-prep.engine';
import { loadTrainingProfile, type TrainingProfile } from './training-profile';
import { getProfile, hasStoredProfile } from '../../../core/profile-manager';
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { PrepPosingCard } from './PrepPosingCard';
import { PrepWeeklyCheckinCard } from './PrepWeeklyCheckinCard';

export interface PrepCycleCardProps {
  program: UserProgram;
  /** Родитель оборачивает в undo + syncProgramMetaWithBody; карточка отдаёт новую программу. */
  onChange: (next: UserProgram) => void;
  showToast?: (msg: string) => void;
}

const PREP_MUSCLE_RU: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  arms: 'Руки',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  quads: 'Квадрицепс',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодицы',
  calves: 'Икры',
  abs: 'Пресс',
  traps: 'Трапеции',
  legs: 'Ноги',
  core: 'Кор',
  forearms: 'Предплечья',
};

const VOLUME_STRATEGY_OPTIONS: Array<{ id: PrepVolumeStrategy; label: string }> = [
  { id: 'gentle', label: '🛡 Сохранить массу' },
  { id: 'balanced', label: '⚖ Сбалансированно' },
  { id: 'aggressive', label: '🔥 Агрессивная сушка' },
];

const DELOAD_OPTIONS: Array<{ id: number; label: string }> = [
  { id: 0, label: 'Выкл' },
  { id: 4, label: '4 нед' },
  { id: 5, label: '5 нед' },
  { id: 6, label: '6 нед' },
];

const MINIMAL_MODES: PrepMinimalMode[] = ['none', 'reduce_direct_to_floor', 'remove_direct_when_indirect_covers_floor'];

const PRIORITIES: Array<'A' | 'B' | 'C'> = ['A', 'B', 'C'];
const MAX_SEASON_COMPS = 3;
const ALL_CATEGORIES = Object.keys(CATEGORY_PROFILES) as BBContestCategory[];

const STATUS_STYLE: Record<'ok' | 'info' | 'warning' | 'error', React.CSSProperties> = {
  ok: { color: '#4ade80', background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.28)' },
  info: { color: '#93c5fd', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.28)' },
  warning: { color: '#fbbf24', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

function chipStyle(active: boolean, disabled = false, danger = false): React.CSSProperties {
  const borderOn = danger ? '1px solid rgba(248,113,113,0.6)' : '1px solid var(--accent-line, rgba(0,230,138,0.45))';
  const bgOn = danger ? 'rgba(248,113,113,0.14)' : 'var(--accent-soft, rgba(0,230,138,0.14))';
  return {
    minHeight: 44,
    minWidth: 44,
    padding: '8px 12px',
    borderRadius: 'var(--ath-radius-sm, 10px)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    fontFamily: 'inherit',
    fontSize: 11,
    fontWeight: active ? 800 : 600,
    lineHeight: 1.25,
    textAlign: 'left',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.45 : 1,
    color: active ? (danger ? '#fca5a5' : ACCENT) : 'var(--text, #fff)',
    background: active ? bgOn : 'var(--surface-subtle, rgba(255,255,255,0.04))',
    border: active ? borderOn : '1px solid var(--border, rgba(255,255,255,0.12))',
    maxWidth: '100%',
    boxSizing: 'border-box',
    overflowWrap: 'anywhere',
  };
}

const fieldStyle: React.CSSProperties = {
  ...IN,
  minHeight: 44,
  width: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

const subCardStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  border: '1px solid var(--border, rgba(255,255,255,0.1))',
  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
  minWidth: 0,
  boxSizing: 'border-box',
  overflowWrap: 'anywhere',
};

function SectionLabel({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 4 }}>{children}</div>;
}

function Hint({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div style={{ fontSize: 10.5, color: DIM, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{children}</div>;
}

function InfoBox({
  title,
  color,
  children,
}: {
  title: string;
  color: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div style={{ ...subCardStyle, borderColor: `${color}44`, background: `${color}0d` }}>
      <div style={{ fontSize: 11, fontWeight: 800, color, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 10.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{children}</div>
    </div>
  );
}

function isoDatePlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseBodyFatInput(raw: string): { value?: number; error?: string } {
  const t = raw.trim();
  if (!t) return {};
  const n = Number(t.replace(',', '.'));
  if (!Number.isFinite(n) || n < 3 || n > 60) {
    return { error: 'Текущий % жира должен быть числом 3–60 (или оставьте поле пустым).' };
  }
  return { value: n };
}

type PrepFormState = ManualPrepVariantFormValues;

interface PrepProfileContext {
  profile: TrainingProfile | null;
  settings: PrepProfileSettingsLike | null;
  fromProfile: boolean;
}

interface PrepDefaultsBundle {
  defaults: Partial<PrepCycleConfig>;
  form: PrepFormState;
  fromProfile: boolean;
}

/** Только чтение профиля (без записи): на mount/render карточка не пишет в storage. */
function readProfileContext(): PrepProfileContext {
  let profile: TrainingProfile | null = null;
  let settings: PrepProfileSettingsLike | null = null;
  let fromProfile = false;
  try {
    const stored = hasStoredProfile();
    let legacy = false;
    try {
      legacy = Boolean(localStorage.getItem('he_training_profile'));
    } catch {
      legacy = false;
    }
    fromProfile = stored || legacy;
    profile = loadTrainingProfile();
    if (stored) settings = (getProfile().settings || null) as unknown as PrepProfileSettingsLike;
  } catch {
    /* профиль недоступен — остаются дефолты движка */
  }
  return { profile, settings, fromProfile };
}

function buildDefaultsBundle(program: UserProgram): PrepDefaultsBundle {
  const ctx = readProfileContext();
  const d = prepProfileDefaults({ profile: ctx.profile, settings: ctx.settings, program });
  const weeks = Number.isFinite(d.weeks) ? (d.weeks as number) : 12;
  const minimalMuscles = [...(d.minimalMuscles ?? [])];
  const form: PrepFormState = {
    category: d.category ?? (d.sex === 'female' ? 'bikini' : 'mens_physique'),
    sex: d.sex ?? 'male',
    showDate: d.showDate || isoDatePlusDays(weeks * 7),
    weeks,
    taperWeeks: d.taperWeeks ?? Math.min(3, Math.max(1, weeks - 2)),
    accentMuscles: [...(d.accentMuscles ?? [])],
    minimalMuscles,
    minimalMode: d.minimalMode ?? (minimalMuscles.length > 0 ? 'reduce_direct_to_floor' : 'none'),
    prepVolumeStrategy: d.prepVolumeStrategy ?? 'balanced',
    prepDeloadEvery: d.prepDeloadEvery ?? 5,
    weightKg: d.weightKg ?? 80,
    bodyFatPct: d.bodyFatPct != null ? String(d.bodyFatPct) : '',
    enhanced: Boolean(d.enhanced),
    seasonMode: false,
  };
  return { defaults: d, form, fromProfile: ctx.fromProfile };
}

function maxCompSeqIn(comps: ContestEventEntry[]): number {
  let max = 0;
  for (const c of comps) {
    const m = /^comp_(\d+)$/.exec(String(c.id || ''));
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}

function formSignature(form: PrepFormState, comps: ContestEventEntry[]): string {
  return JSON.stringify({
    category: form.category,
    sex: form.sex,
    showDate: form.showDate,
    weeks: form.weeks,
    taperWeeks: form.taperWeeks,
    accentMuscles: form.accentMuscles,
    minimalMuscles: form.minimalMuscles,
    minimalMode: form.minimalMode,
    prepVolumeStrategy: form.prepVolumeStrategy,
    prepDeloadEvery: form.prepDeloadEvery,
    weightKg: form.weightKg,
    bodyFatPct: form.bodyFatPct,
    enhanced: form.enhanced,
    seasonMode: form.seasonMode,
    comps: form.seasonMode
      ? comps.map((c) => ({ name: String(c.name || '').trim(), date: c.date || '', priority: c.priority }))
      : [],
  });
}

function muscleRu(m: string): string {
  return PREP_MUSCLE_RU[m] || m;
}

/** Есть ли в окружении конструктор Worker (jsdom/старый WebView → sync-fallback без await). */
function hasWorkerCtor(): boolean {
  return typeof Worker !== 'undefined';
}

/** Сборка Prep-цикла в Worker (как ББ-авто); при ошибке — синхронный wrapper без throw. */
async function buildCycleViaWorker(cfg: PrepCycleConfig): Promise<ManualPrepBuildResult<PrepCycleResult>> {
  try {
    const result = await buildPrepCycleAsync(cfg);
    if (!result || !Array.isArray(result.bbPlan?.weeks) || result.bbPlan.weeks.length === 0) {
      return { ok: false, errors: ['Движок вернул пустой план подготовки.'], warnings: [] };
    }
    return { ok: true, result };
  } catch {
    return buildManualPrepCycle(cfg);
  }
}

/** Сезон в Worker (N циклов); при ошибке — синхронный wrapper без throw. */
async function buildSeasonViaWorker(cfg: PrepSeasonConfig): Promise<ManualPrepBuildResult<PrepSeasonResult>> {
  try {
    const result = await buildPrepSeasonAsync(cfg);
    if (!result || !Array.isArray(result.cycles) || result.cycles.length === 0) {
      return { ok: false, errors: ['Движок вернул пустой сезон подготовки.'], warnings: [] };
    }
    return { ok: true, result };
  } catch {
    return buildManualPrepSeason(cfg);
  }
}

export const PrepCycleCard: React.FC<PrepCycleCardProps> = ({ program, onChange, showToast }) => {
  const target = prepApplyTarget(program);
  const bundleRef = useRef<PrepDefaultsBundle | null>(null);
  if (!bundleRef.current) bundleRef.current = buildDefaultsBundle(program);
  const bundle = bundleRef.current;

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PrepFormState>(() => bundle.form);
  const [comps, setComps] = useState<ContestEventEntry[]>([]);
  const [compDraft, setCompDraft] = useState<{
    name: string;
    date: string;
    priority: 'A' | 'B' | 'C';
  }>({ name: '', date: '', priority: 'B' });
  const [result, setResult] = useState<PrepCycleResult | null>(null);
  const [season, setSeason] = useState<PrepSeasonResult | null>(null);
  const [selectedSeasonIdx, setSelectedSeasonIdx] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [status, setStatus] = useState<{
    tone: 'ok' | 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [appliedResult, setAppliedResult] = useState<PrepCycleResult | null>(null);
  const [connectNutrition, setConnectNutrition] = useState(false);
  const [busy, setBusy] = useState(false);
  const [builtSig, setBuiltSig] = useState<string | null>(null);
  const [variants, setVariants] = useState<ManualPrepVariant[]>(() => {
    try {
      return loadManualPrepVariants();
    } catch {
      return [];
    }
  });
  const [variantName, setVariantName] = useState('');
  const [variantStatus, setVariantStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [exportStatus, setExportStatus] = useState<{
    tone: 'ok' | 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const busyRef = useRef(false);
  const programIdRef = useRef(program.meta.id);
  const compSeqRef = useRef(0);
  const buildSeqRef = useRef(0);
  const mountedRef = useRef(true);

  // Размонтирование — погасить in-flight сборку, чтобы её результат не писал в размонтированный компонент.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      buildSeqRef.current += 1;
    };
  }, []);

  // Смена программы (другой meta.id) — сброс формы/результата; apply внутри той же программы не сбрасывает.
  useEffect(() => {
    if (programIdRef.current === program.meta.id) return;
    programIdRef.current = program.meta.id;
    buildSeqRef.current += 1;
    const next = buildDefaultsBundle(program);
    bundleRef.current = next;
    setForm(next.form);
    setComps([]);
    compSeqRef.current = 0;
    setCompDraft({ name: '', date: '', priority: 'B' });
    setResult(null);
    setSeason(null);
    setSelectedSeasonIdx(0);
    setErrors([]);
    setStatus(null);
    setAppliedResult(null);
    setConnectNutrition(false);
    setBuiltSig(null);
    setBusy(false);
    setVariantName('');
    setVariantStatus(null);
    setExportStatus(null);
    busyRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program.meta.id]);

  const defaults = bundle.defaults;
  const chosenResult: PrepCycleResult | null = season
    ? (season.cycles[selectedSeasonIdx] ?? season.cycles[0] ?? null)
    : result;
  const summary: ManualPrepSummary | null = useMemo(
    () => (chosenResult ? prepSummaryForUi(chosenResult) : null),
    [chosenResult],
  );
  const compliance = useMemo(() => {
    if (!chosenResult) return null;
    try {
      const weeks = chosenResult.bbPlan.weeks.map((w: any) => ({
        week: Number(w.week) || 0,
        contestPhase: w.contestPhase,
        plannedSets: (w.sessions || []).reduce(
          (a: number, s: any) => a + (s.exercises || []).reduce((b: number, e: any) => b + (Number(e.sets) || 0), 0),
          0,
        ),
      }));
      let sessions: Array<{ date: string; totalSets?: number }> = [];
      try {
        sessions = loadSessions().map((s: any) => ({ date: s.date, totalSets: s.totalSets }));
      } catch {
        sessions = [];
      }
      return prepTrainingCompliance(chosenResult.prepPlan, weeks, sessions);
    } catch {
      return null;
    }
  }, [chosenResult]);

  const delta = useMemo(() => {
    if (!chosenResult) return null;
    try {
      return prepApplyDelta(program, chosenResult);
    } catch {
      return null;
    }
  }, [program, chosenResult]);

  const minRec = useMemo(
    () =>
      recommendMinimalMode({
        category: form.category,
        enhanced: form.enhanced,
        trainingYears: defaults.trainingYears,
        level: defaults.level ?? 'intermediate',
        minimalMuscles: form.minimalMuscles,
      }),
    [form.category, form.enhanced, form.minimalMuscles, defaults.trainingYears, defaults.level],
  );

  const categoryProfile = useMemo(() => prepSplitProfile(form.category), [form.category]);
  const currentSig = useMemo(() => formSignature(form, comps), [form, comps]);
  // Правка формы/стартов во время pending-сборки отменяет её: устаревший результат не применится.
  const sigRef = useRef(currentSig);
  useEffect(() => {
    if (sigRef.current === currentSig) return;
    sigRef.current = currentSig;
    buildSeqRef.current += 1;
    if (busyRef.current) {
      busyRef.current = false;
      setBusy(false);
    }
  }, [currentSig]);
  const stale = Boolean(chosenResult && builtSig != null && builtSig !== currentSig);
  const applied = chosenResult != null && appliedResult === chosenResult;
  const isHybrid = target === 'hybrid';
  const hybridEmbedded = isHybrid && prepHybridEmbeddedInBb(program);
  const isSeasonChosen = Boolean(season);
  const categoryOptions = useMemo(
    () => ALL_CATEGORIES.filter((c) => CATEGORY_PROFILES[c]?.sex === form.sex),
    [form.sex],
  );

  if (!target) return null;

  const clearBuiltState = () => {
    setResult(null);
    setSeason(null);
    setSelectedSeasonIdx(0);
    setBuiltSig(null);
    setAppliedResult(null);
    setExportStatus(null);
  };

  const applyCategoryDefaults = (cat: BBContestCategory, enhanced: boolean) => {
    const prof = prepSplitProfile(cat);
    const minimal = [...prof.defaultMinimal];
    const rec = recommendMinimalMode({
      category: cat,
      enhanced,
      trainingYears: defaults.trainingYears,
      level: defaults.level ?? 'intermediate',
      minimalMuscles: minimal,
    });
    return {
      accentMuscles: [...prof.defaultAccent],
      minimalMuscles: minimal,
      minimalMode: minimal.length > 0 ? rec.mode : ('none' as PrepMinimalMode),
    };
  };

  const handleSexChange = (sex: 'male' | 'female') => {
    if (sex === form.sex) return;
    const cat: BBContestCategory = sex === 'female' ? 'bikini' : 'mens_physique';
    setForm((f) => ({
      ...f,
      sex,
      category: cat,
      ...applyCategoryDefaults(cat, f.enhanced),
    }));
    clearBuiltState();
    setErrors([]);
    setStatus(null);
  };

  const handleCategoryChange = (cat: BBContestCategory) => {
    if (cat === form.category) return;
    setForm((f) => ({
      ...f,
      category: cat,
      ...applyCategoryDefaults(cat, f.enhanced),
    }));
    clearBuiltState();
    setErrors([]);
    setStatus(null);
  };

  const toggleAccent = (m: string) => {
    setForm((f) => {
      const on = f.accentMuscles.includes(m);
      if (on) return { ...f, accentMuscles: f.accentMuscles.filter((x) => x !== m) };
      if (f.accentMuscles.length >= 2) return f;
      return { ...f, accentMuscles: [...f.accentMuscles, m] };
    });
  };

  const toggleMinimal = (m: string) => {
    setForm((f) => {
      const on = f.minimalMuscles.includes(m);
      const next = on ? f.minimalMuscles.filter((x) => x !== m) : [...f.minimalMuscles, m];
      let minimalMode = f.minimalMode;
      if (next.length === 0) {
        minimalMode = 'none';
      } else if (f.minimalMode === 'none') {
        minimalMode = recommendMinimalMode({
          category: f.category,
          enhanced: f.enhanced,
          trainingYears: defaults.trainingYears,
          level: defaults.level ?? 'intermediate',
          minimalMuscles: next,
        }).mode;
      }
      return { ...f, minimalMuscles: next, minimalMode };
    });
  };

  const toggleEnhanced = () => {
    const next = !form.enhanced;
    setForm((f) => ({ ...f, enhanced: next }));
    clearBuiltState();
    setErrors([]);
    setStatus(null);
  };

  const toggleSeasonMode = () => {
    setForm((f) => ({ ...f, seasonMode: !f.seasonMode }));
    clearBuiltState();
    setErrors([]);
    setStatus(null);
  };

  const changeWeeksInput = (raw: string) => {
    const next = raw === '' ? NaN : Number(raw);
    setForm((f) => ({ ...f, weeks: next }));
  };

  const stepWeeks = (delta: number) => {
    setForm((f) => {
      const base = Number.isFinite(f.weeks) ? f.weeks : 12;
      const weeks = Math.min(26, Math.max(4, Math.round(base) + delta));
      const taperWeeks = Math.min(f.taperWeeks, Math.max(1, weeks - 2));
      return { ...f, weeks, taperWeeks };
    });
  };

  const changeTaperInput = (raw: string) => {
    const next = raw === '' ? NaN : Number(raw);
    setForm((f) => ({ ...f, taperWeeks: next }));
  };

  const stepTaper = (delta: number) => {
    setForm((f) => {
      const base = Number.isFinite(f.taperWeeks) ? f.taperWeeks : 2;
      return { ...f, taperWeeks: Math.min(4, Math.max(1, Math.round(base) + delta)) };
    });
  };

  const addComp = () => {
    const name = compDraft.name.trim();
    const date = compDraft.date;
    if (!name || !date || comps.length >= MAX_SEASON_COMPS) return;
    let seq = compSeqRef.current;
    let id = '';
    do {
      seq += 1;
      id = `comp_${seq}`;
    } while (comps.some((c) => c.id === id));
    compSeqRef.current = seq;
    const entry: ContestEventEntry = {
      id,
      name,
      date,
      priority: compDraft.priority,
    };
    setComps((prev) => [...prev, entry]);
    setCompDraft({ name: '', date: '', priority: 'B' });
    clearBuiltState();
    setErrors([]);
    setStatus(null);
  };

  const removeComp = (id: string) => {
    setComps((prev) => prev.filter((c) => c.id !== id));
    clearBuiltState();
    setErrors([]);
    setStatus(null);
  };

  const applyPreset = (id: ManualPrepPresetId) => {
    const bfCurrent = parseBodyFatInput(form.bodyFatPct).value;
    const currentWeightValid = Number.isFinite(form.weightKg) && form.weightKg >= 30 && form.weightKg <= 250;
    const cfg = manualPrepPresetConfig(id, {
      showDate: form.showDate,
      weightKg: currentWeightValid ? form.weightKg : defaults.weightKg,
      bodyFatPct: bfCurrent ?? defaults.bodyFatPct,
      enhanced: form.enhanced,
    });
    setForm((f) => {
      const fBf = parseBodyFatInput(f.bodyFatPct).value;
      const presetBf = cfg.bodyFatPct;
      const minimal = [...(cfg.minimalMuscles ?? [])];
      return {
        ...f,
        category: cfg.category ?? f.category,
        sex: cfg.sex ?? f.sex,
        showDate: cfg.showDate ?? f.showDate,
        weeks: cfg.weeks ?? f.weeks,
        taperWeeks: cfg.taperWeeks ?? f.taperWeeks,
        accentMuscles: [...(cfg.accentMuscles ?? [])],
        minimalMuscles: minimal,
        minimalMode: cfg.minimalMode ?? (minimal.length > 0 ? 'reduce_direct_to_floor' : 'none'),
        prepVolumeStrategy: cfg.prepVolumeStrategy ?? f.prepVolumeStrategy,
        prepDeloadEvery: cfg.prepDeloadEvery ?? f.prepDeloadEvery,
        weightKg: cfg.weightKg ?? f.weightKg,
        bodyFatPct: presetBf != null ? String(presetBf) : fBf != null ? f.bodyFatPct.trim().replace(',', '.') : '',
      };
    });
    clearBuiltState();
    setErrors([]);
    setStatus(null);
    setVariantStatus(null);
  };

  const variantMetaText = (v: ManualPrepVariant): string => {
    const parts: string[] = [];
    const cat = v.form?.category;
    if (typeof cat === 'string' && CATEGORY_PROFILES[cat as BBContestCategory]) {
      parts.push(CATEGORY_PROFILES[cat as BBContestCategory].label);
    }
    const w = Number(v.form?.weeks);
    if (Number.isFinite(w) && w > 0) parts.push(`${w} нед`);
    if (v.competitions.length > 0) parts.push(`стартов: ${v.competitions.length}`);
    if (v.createdAt) parts.push(String(v.createdAt).slice(0, 10));
    return parts.join(' · ') || '—';
  };

  const handleSaveVariant = () => {
    const name = variantName.trim();
    if (!name) {
      setVariantStatus({ tone: 'error', text: 'Укажите имя варианта перед сохранением — запись не выполнена.' });
      return;
    }
    try {
      const res = saveManualPrepVariant({
        name,
        form: { ...form },
        competitions: comps.map((c) => ({ ...c })),
      });
      if (!res.ok) {
        setVariants(res.variants);
        setVariantStatus({ tone: 'error', text: res.error || 'Не удалось сохранить вариант.' });
        return;
      }
      const wasFull = variants.length >= MAX_MANUAL_PREP_VARIANTS;
      setVariants(res.variants);
      setVariantName('');
      setVariantStatus({
        tone: 'ok',
        text: `Вариант «${res.variant?.name ?? name}» сохранён (${res.variants.length} из ${MAX_MANUAL_PREP_VARIANTS}${
          wasFull ? '; самый старый вытеснен' : ''
        }).`,
      });
    } catch (e) {
      setVariantStatus({
        tone: 'error',
        text: `Не удалось сохранить вариант: ${e instanceof Error && e.message ? e.message : 'ошибка хранилища'}`,
      });
    }
  };

  const handleLoadVariant = (v: ManualPrepVariant) => {
    try {
      const nextForm = sanitizeManualPrepVariantForm(v.form, form);
      const nextComps = sanitizeManualPrepVariantCompetitions(v.competitions);
      compSeqRef.current = Math.max(compSeqRef.current, maxCompSeqIn(nextComps));
      setForm({ ...nextForm });
      setComps(nextComps);
      setCompDraft({ name: '', date: '', priority: 'B' });
      clearBuiltState();
      setErrors([]);
      setStatus(null);
      setVariantStatus({
        tone: 'ok',
        text: `Вариант «${v.name}» загружен в форму. Нажмите «Собрать», чтобы обновить превью.`,
      });
    } catch (e) {
      setVariantStatus({
        tone: 'error',
        text: `Не удалось загрузить вариант: ${e instanceof Error && e.message ? e.message : 'ошибка данных'}`,
      });
    }
  };

  const handleDeleteVariant = (v: ManualPrepVariant) => {
    try {
      const res = deleteManualPrepVariant(v.id);
      setVariants(res.variants);
      if (!res.ok) {
        setVariantStatus({ tone: 'error', text: res.error || 'Не удалось удалить вариант.' });
        return;
      }
      setVariantStatus({ tone: 'ok', text: `Вариант «${v.name}» удалён.` });
    } catch (e) {
      setVariantStatus({
        tone: 'error',
        text: `Не удалось удалить вариант: ${e instanceof Error && e.message ? e.message : 'ошибка хранилища'}`,
      });
    }
  };

  const buildConfigFromForm = (): PrepCycleConfig => {
    const bf = parseBodyFatInput(form.bodyFatPct).value;
    return {
      ...defaults,
      category: form.category,
      sex: form.sex,
      accentMuscles: [...form.accentMuscles],
      minimalMuscles: [...form.minimalMuscles],
      minimalMode: form.minimalMode,
      weeks: form.weeks,
      taperWeeks: form.taperWeeks,
      showDate: form.showDate,
      level: defaults.level ?? 'intermediate',
      enhanced: form.enhanced,
      weightKg: form.weightKg,
      experienceLevel: defaults.experienceLevel ?? 'intermediate',
      bodyFatPct: bf,
      bodyFat: bf ?? defaults.bodyFat,
      prepVolumeStrategy: form.prepVolumeStrategy,
      prepDeloadEvery: form.prepDeloadEvery,
      competitions: undefined,
      mainCompetitionId: undefined,
    };
  };

  const collectInputErrors = (): string[] => {
    const errs: string[] = [];
    if (!Number.isFinite(form.weightKg) || form.weightKg < 30 || form.weightKg > 250) {
      errs.push('Вес должен быть числом 30–250 кг.');
    }
    const bf = parseBodyFatInput(form.bodyFatPct);
    if (bf.error) errs.push(bf.error);
    return errs;
  };

  const handleBuild = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrors([]);
    setStatus(null);
    setAppliedResult(null);
    setBuiltSig(null);
    setResult(null);
    setSeason(null);
    setSelectedSeasonIdx(0);
    setExportStatus(null);
    const seq = ++buildSeqRef.current;
    try {
      const inputErrors = collectInputErrors();
      if (inputErrors.length > 0) {
        setErrors(inputErrors);
        return;
      }
      const cfg = buildConfigFromForm();
      if (form.seasonMode) {
        if (comps.length === 0) {
          setErrors(['Сезон: добавьте хотя бы одно соревнование с названием и датой.']);
          return;
        }
        const incomplete = comps.some((c) => !String(c.name || '').trim() || !/^\d{4}-\d{2}-\d{2}$/.test(c.date || ''));
        if (incomplete) {
          setErrors(['Сезон: у каждого старта должны быть название и дата (ISO yyyy-mm-dd).']);
          return;
        }
        const firstDate = comps[0].date || cfg.showDate;
        const v = validateManualPrepConfig({ ...cfg, showDate: firstDate });
        if (!v.ok) {
          setErrors(v.errors.length > 0 ? v.errors : ['Проверьте параметры сезона.']);
          return;
        }
        const seasonCfg = prepCycleConfigToSeasonConfig(cfg, comps, {
          prepWeeksPerComp: form.weeks,
          taperWeeks: form.taperWeeks,
        });
        let res: ManualPrepBuildResult<PrepSeasonResult>;
        if (hasWorkerCtor()) {
          // Сезон = N циклов — в Worker; без Worker (jsdom/старый WebView) синхронно, без await.
          res = await buildSeasonViaWorker(seasonCfg);
          if (seq !== buildSeqRef.current || !mountedRef.current) return;
        } else {
          res = buildManualPrepSeason(seasonCfg);
        }
        if (!res.ok) {
          setErrors(res.errors.length > 0 ? res.errors : ['Не удалось собрать сезон.']);
          return;
        }
        setSeason(res.result);
        setSelectedSeasonIdx(0);
        setResult(res.result.cycles[0] ?? null);
        setBuiltSig(formSignature(form, comps));
        setStatus({
          tone: 'ok',
          text: `Сезон собран: ${ruCount(res.result.cycles.length, RU_CYCLES)}. Выберите старт и примените недели.`,
        });
        return;
      }
      const v = validateManualPrepConfig(cfg);
      if (!v.ok) {
        setErrors(v.errors.length > 0 ? v.errors : ['Проверьте параметры Prep-цикла.']);
        return;
      }
      let res: ManualPrepBuildResult<PrepCycleResult>;
      if (hasWorkerCtor()) {
        // Полный BB-план (~350 мс) — в Worker; без Worker синхронно, без await.
        res = await buildCycleViaWorker(cfg);
        if (seq !== buildSeqRef.current || !mountedRef.current) return;
      } else {
        res = buildManualPrepCycle(cfg);
      }
      if (!res.ok) {
        setErrors(res.errors.length > 0 ? res.errors : ['Не удалось собрать Prep-цикл.']);
        return;
      }
      setResult(res.result);
      setBuiltSig(formSignature(form, comps));
      setStatus({
        tone: 'ok',
        text: `Prep-цикл собран: ${res.result.bbPlan.weeks.length} нед. Проверьте превью и примените к программе.`,
      });
    } catch (e) {
      if (seq !== buildSeqRef.current || !mountedRef.current) return;
      setErrors([e instanceof Error && e.message ? e.message : 'Не удалось собрать Prep-цикл. Попробуйте ещё раз.']);
    } finally {
      if (seq === buildSeqRef.current && mountedRef.current) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  };

  const handleApply = () => {
    if (!chosenResult || applied || stale || busyRef.current) return;
    setErrors([]);
    let nextProgram: UserProgram;
    try {
      nextProgram = prepCycleResultToUserProgram(program, chosenResult);
    } catch (e) {
      setErrors([e instanceof Error && e.message ? e.message : 'Не удалось применить Prep-цикл к программе.']);
      return;
    }
    onChange(nextProgram);
    setAppliedResult(chosenResult);
    let text =
      target === 'hybrid'
        ? hybridEmbedded
          ? 'Prep-цикл не применён: гибрид хранит ПЛ-дни внутри BB-недель.'
          : `BB-недели гибрида заменены: ${nextProgram.hybrid?.bbWeeks?.length ?? 0} нед. ПЛ-дни и plRef не изменены.`
        : `Недели программы заменены: ${nextProgram.bb?.weeks?.length ?? 0} нед. Ctrl+Z отменяет.`;
    let tone: 'ok' | 'warning' = 'ok';
    if (connectNutrition) {
      let saved = false;
      try {
        const payload = prepCycleResultToContestSync(chosenResult);
        saved = storeContestPrepPlan(payload.plan, payload.config, payload.opts);
      } catch {
        saved = false;
      }
      if (saved) {
        text += ' План подготовки записан в профиль (питание / тапер ББ подключены).';
      } else {
        text += ' ⚠ Не удалось записать план в профиль — питание и дневные цели не изменены.';
        tone = 'warning';
      }
    } else {
      text += ' Профиль и дневные цели питания не изменялись.';
    }
    setStatus({ tone, text });
    showToast?.(
      tone === 'ok'
        ? target === 'hybrid'
          ? '🏁 Prep-цикл: BB-недели гибрида заменены'
          : '🏁 Prep-цикл: недели программы заменены'
        : '⚠ Prep-цикл применён, но план не записан в профиль',
    );
  };

  const makeExportMeta = (): ManualPrepExportMeta => {
    let seasonLabel: string | undefined;
    if (season) {
      const s = season.summary[selectedSeasonIdx] ?? season.summary[0];
      if (s) seasonLabel = `Сезон · [${s.priority ?? '—'}] ${s.name} · ${s.date}`;
    }
    return {
      programId: program.meta.id,
      programTitle: program.meta.title,
      ...(seasonLabel ? { seasonLabel } : {}),
    };
  };

  const exportErr = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'неизвестная ошибка');

  const handlePrintPrep = async () => {
    if (!chosenResult || !summary) return;
    setExportStatus(null);
    try {
      const html = buildManualPrepPrintHtml(chosenResult, makeExportMeta());
      const outcome = await printHtmlApk(html, `manual-prep-${summary.showDate || 'prep'}.html`);
      if (outcome === 'failed') {
        setExportStatus({
          tone: 'error',
          text: '⚠ Не удалось открыть печать Prep-сводки (разрешите всплывающие окна или сохраните HTML-файл).',
        });
        return;
      }
      setExportStatus({ tone: 'ok', text: `📄 Prep-сводка: ${shareOutcomeLabel(outcome).toLowerCase()}.` });
    } catch (e) {
      setExportStatus({ tone: 'error', text: `Не удалось подготовить печать Prep-сводки: ${exportErr(e)}` });
    }
  };

  const handleExportPrepIcs = async () => {
    if (!chosenResult || !summary) return;
    setExportStatus(null);
    try {
      const ics = buildManualPrepIcs(chosenResult, makeExportMeta());
      const outcome = await saveTextFileApk(
        `manual-prep-${summary.showDate || 'prep'}.ics`,
        ics,
        'text/calendar;charset=utf-8',
      );
      if (outcome === 'failed') {
        setExportStatus({ tone: 'error', text: '⚠ Не удалось сохранить календарь .ics.' });
        return;
      }
      setExportStatus({ tone: 'ok', text: `📅 Календарь .ics: ${shareOutcomeLabel(outcome).toLowerCase()}.` });
    } catch (e) {
      setExportStatus({ tone: 'error', text: `Не удалось создать календарь .ics: ${exportErr(e)}` });
    }
  };

  const handleExportPrepJson = async () => {
    if (!chosenResult || !summary) return;
    setExportStatus(null);
    try {
      const json = buildManualPrepJson(chosenResult, makeExportMeta());
      const outcome = await saveTextFileApk(
        `manual-prep-${summary.showDate || 'prep'}.json`,
        json,
        'application/json;charset=utf-8',
      );
      if (outcome === 'failed') {
        setExportStatus({ tone: 'error', text: '⚠ Не удалось экспортировать JSON Prep-плана.' });
        return;
      }
      setExportStatus({ tone: 'ok', text: `📥 JSON Prep-плана: ${shareOutcomeLabel(outcome).toLowerCase()}.` });
    } catch (e) {
      setExportStatus({ tone: 'error', text: `Не удалось экспортировать JSON: ${exportErr(e)}` });
    }
  };

  const breakdownPrepWeeks =
    Number.isFinite(form.weeks) && Number.isFinite(form.taperWeeks) ? Math.max(1, form.weeks - form.taperWeeks - 1) : 1;
  const taperInputValid =
    Number.isInteger(form.weeks) && Number.isInteger(form.taperWeeks) && form.weeks - form.taperWeeks >= 2;
  const compDraftValid =
    compDraft.name.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(compDraft.date) && comps.length < MAX_SEASON_COMPS;
  const applyButtonLabel = applied
    ? '✅ Применено к программе'
    : hybridEmbedded
      ? '🚫 Prep-цикл недоступен для этого гибрида'
      : isHybrid
        ? `✅ Заменить BB-недели гибрида (${summary?.totalWeeks ?? 0} нед; Ctrl+Z отменяет)`
        : `✅ Заменить недели программы (${summary?.totalWeeks ?? 0} нед; Ctrl+Z отменяет)`;
  const profileLabel = bundle.fromProfile ? 'из профиля' : 'по умолчанию';
  const nutritionFlagLabel = connectNutrition
    ? '🍽 Подключить к питанию (тапер ББ): ВКЛ'
    : '🍽 Подключить к питанию (тапер ББ): ВЫКЛ';

  return (
    <section data-manual-bb-prep style={{ ...CARD, minWidth: 0, boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
      <button
        type="button"
        data-manual-bb-prep-toggle
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%',
          minHeight: 44,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: '10px 12px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: 'transparent',
          border: '1px solid var(--border, rgba(255,255,255,0.1))',
          color: 'var(--text, #fff)',
          cursor: 'pointer',
          fontFamily: 'inherit',
          textAlign: 'left',
          boxSizing: 'border-box',
        }}
      >
        <span aria-hidden style={{ fontSize: 16 }}>
          🏁
        </span>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: ACCENT, minWidth: 0 }}>
          Prep-цикл (подготовка к соревнованиям)
        </span>
        <span aria-hidden style={{ marginLeft: 'auto', fontSize: 11, color: DIM }}>
          {open ? '▾' : '▸'}
        </span>
      </button>

      {!open && (
        <div style={{ fontSize: 10.5, color: DIM, marginTop: 6, overflowWrap: 'anywhere' }}>
          Собрать цикл подготовки (фазы, тапер, пик-неделя) и заменить недели программы. По умолчанию ничего не
          сохраняется.
        </div>
      )}

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 10, minWidth: 0 }}>
          {/* Пресеты формы */}
          <div data-manual-bb-prep-presets style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
            <SectionLabel>⚡ Быстрые пресеты</SectionLabel>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {MANUAL_PREP_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-manual-bb-prep-preset={p.id}
                  onClick={() => applyPreset(p.id)}
                  style={chipStyle(false)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Hint>
              Пресет заполнит пол/категорию, недели, тапер, акцент/минимум, режим, стратегию, делоды и вес; уже
              введённую дату шоу сохранит, пустую — поставит в будущем с запасом.
            </Hint>
          </div>

          {/* Варианты Prep-плана (локально, до 5) */}
          <div
            data-manual-bb-prep-variants
            style={{ ...subCardStyle, display: 'flex', flexDirection: 'column', gap: 6 }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)', overflowWrap: 'anywhere' }}>
              💾 Варианты Prep-плана ({variants.length}/{MAX_MANUAL_PREP_VARIANTS})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              <input
                type="text"
                data-manual-bb-prep-variant-name
                aria-label="Имя варианта Prep-плана"
                placeholder="Имя варианта (напр. «Весна 2027»)"
                value={variantName}
                onChange={(e) => setVariantName(e.target.value)}
                style={{ ...fieldStyle, flex: '1 1 140px' }}
              />
              <button
                type="button"
                data-manual-bb-prep-variant-save
                onClick={handleSaveVariant}
                style={{ ...BTN_GHOST, minHeight: 44, minWidth: 0, flex: '1 1 120px', overflowWrap: 'anywhere' }}
              >
                💾 Сохранить вариант
              </button>
            </div>
            <Hint>
              Хранятся локально (до {MAX_MANUAL_PREP_VARIANTS} последних): форма и старты сезона. Запись — только по
              кнопке; загрузка сбрасывает собранное превью.
            </Hint>
            {variantStatus && (
              <div
                role={variantStatus.tone === 'error' ? 'alert' : 'status'}
                data-manual-bb-prep-variant-status={variantStatus.tone}
                style={{
                  ...STATUS_STYLE[variantStatus.tone],
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  fontSize: 10.5,
                  overflowWrap: 'anywhere',
                }}
              >
                {variantStatus.text}
              </div>
            )}
            {variants.length > 0 ? (
              <div
                data-manual-bb-prep-variants-list
                style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}
              >
                {variants.map((v) => (
                  <div
                    key={v.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 8px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: '1px solid var(--border, rgba(255,255,255,0.1))',
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ flex: '1 1 120px', minWidth: 0, overflowWrap: 'anywhere', fontSize: 11 }}>
                      <div style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{v.name}</div>
                      <div style={{ fontSize: 10, color: DIM, overflowWrap: 'anywhere' }}>{variantMetaText(v)}</div>
                    </div>
                    <button
                      type="button"
                      data-manual-bb-prep-variant-load={v.id}
                      aria-label={`Загрузить вариант ${v.name}`}
                      onClick={() => handleLoadVariant(v)}
                      style={chipStyle(false)}
                    >
                      📂 Загрузить
                    </button>
                    <button
                      type="button"
                      data-manual-bb-prep-variant-delete={v.id}
                      aria-label={`Удалить вариант ${v.name}`}
                      onClick={() => handleDeleteVariant(v)}
                      style={chipStyle(false, false, true)}
                    >
                      🗑 Удалить
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <Hint>Сохранённых вариантов пока нет.</Hint>
            )}
          </div>

          {/* 1. Параметры */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <SectionLabel>1. Категория и дата шоу</SectionLabel>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {(['male', 'female'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={form.sex === s}
                  onClick={() => handleSexChange(s)}
                  style={chipStyle(form.sex === s)}
                >
                  {s === 'female' ? 'Женский' : 'Мужской'}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {categoryOptions.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={form.category === c}
                  onClick={() => handleCategoryChange(c)}
                  style={chipStyle(form.category === c)}
                >
                  {CATEGORY_PROFILES[c].label}
                </button>
              ))}
            </div>
            <Hint>💡 {categoryProfile.balanceNote}</Hint>

            <div style={{ ...subCardStyle, borderColor: 'rgba(59,130,246,0.25)', background: 'rgba(59,130,246,0.05)' }}>
              <Hint>
                Профиль тренированности ({profileLabel}): уровень {defaults.level ?? 'intermediate'} · стаж{' '}
                {defaults.trainingYears ?? '—'} г · оборудование {defaults.equipment?.length ?? 0} поз. · травмы{' '}
                {defaults.injuries?.length ?? 0} · фокус {defaults.trainingFocus ?? categoryProfile.trainingFocus}
              </Hint>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
              <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                <label
                  htmlFor="manual-prep-show-date"
                  style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
                >
                  Дата соревнования (якорь фаз и тапера)
                </label>
                <input
                  id="manual-prep-show-date"
                  data-manual-bb-prep-show-date
                  type="date"
                  value={form.showDate}
                  onChange={(e) => setForm((f) => ({ ...f, showDate: e.target.value }))}
                  style={fieldStyle}
                />
              </div>
              <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                <label
                  htmlFor="manual-prep-weight"
                  style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
                >
                  Вес, кг ({profileLabel})
                </label>
                <input
                  id="manual-prep-weight"
                  data-manual-bb-prep-weight
                  type="number"
                  inputMode="decimal"
                  min={30}
                  max={250}
                  step="0.1"
                  value={Number.isFinite(form.weightKg) ? form.weightKg : ''}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      weightKg: e.target.value === '' ? NaN : Number(e.target.value),
                    }))
                  }
                  style={fieldStyle}
                />
              </div>
              <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                <label
                  htmlFor="manual-prep-bodyfat"
                  style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
                >
                  Текущий % жира (необязательно, {profileLabel})
                </label>
                <input
                  id="manual-prep-bodyfat"
                  data-manual-bb-prep-bodyfat
                  type="number"
                  inputMode="decimal"
                  min={3}
                  max={60}
                  step="0.1"
                  value={form.bodyFatPct}
                  placeholder="напр. 14"
                  onChange={(e) => setForm((f) => ({ ...f, bodyFatPct: e.target.value }))}
                  style={fieldStyle}
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
              <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                <div style={{ fontSize: 10.5, color: DIM, marginBottom: 4 }}>Длительность, недель (4–26)</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <button
                    type="button"
                    aria-label="Уменьшить длительность Prep-цикла"
                    onClick={() => stepWeeks(-1)}
                    style={chipStyle(false)}
                  >
                    −
                  </button>
                  <input
                    data-manual-bb-prep-weeks
                    type="number"
                    inputMode="numeric"
                    min={4}
                    max={26}
                    step={1}
                    aria-label="Длительность Prep-цикла, недель (4–26)"
                    value={Number.isFinite(form.weeks) ? form.weeks : ''}
                    onChange={(e) => changeWeeksInput(e.target.value)}
                    style={{ ...fieldStyle, flex: '1 1 56px', textAlign: 'center' }}
                  />
                  <button
                    type="button"
                    aria-label="Увеличить длительность Prep-цикла"
                    onClick={() => stepWeeks(1)}
                    style={chipStyle(false)}
                  >
                    +
                  </button>
                </div>
              </div>
              <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                <div style={{ fontSize: 10.5, color: DIM, marginBottom: 4 }}>Тапер, недель (1–4)</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <button
                    type="button"
                    aria-label="Уменьшить тапер Prep-цикла"
                    onClick={() => stepTaper(-1)}
                    style={chipStyle(false)}
                  >
                    −
                  </button>
                  <input
                    data-manual-bb-prep-taper
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={4}
                    step={1}
                    aria-label="Тапер Prep-цикла, недель (1–4)"
                    value={Number.isFinite(form.taperWeeks) ? form.taperWeeks : ''}
                    onChange={(e) => changeTaperInput(e.target.value)}
                    style={{ ...fieldStyle, flex: '1 1 56px', textAlign: 'center' }}
                  />
                  <button
                    type="button"
                    aria-label="Увеличить тапер Prep-цикла"
                    onClick={() => stepTaper(1)}
                    style={chipStyle(false)}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
            <Hint>
              Подготовка {breakdownPrepWeeks} нед → тапер {Number.isFinite(form.taperWeeks) ? form.taperWeeks : '—'} нед
              → пик-неделя (1) → шоу. Условие: недели − тапер ≥ 2{taperInputValid ? '' : ' (сейчас не выполнено)'}.
            </Hint>
          </div>

          {/* 2. Акцент / минимум */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <SectionLabel>2. Акцент (до 2 мышц) и минимальная нагрузка</SectionLabel>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {PREP_ACCENT_OPTIONS.map((m) => {
                const on = form.accentMuscles.includes(m);
                const disabled = !on && form.accentMuscles.length >= 2;
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Акцент: ${muscleRu(m)}`}
                    disabled={disabled}
                    onClick={() => toggleAccent(m)}
                    style={chipStyle(on, disabled)}
                  >
                    {muscleRu(m)}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {PREP_MINIMAL_OPTIONS.map((m) => {
                const on = form.minimalMuscles.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Минимальная нагрузка: ${muscleRu(m)}`}
                    onClick={() => toggleMinimal(m)}
                    style={chipStyle(on)}
                  >
                    ⬇ {muscleRu(m)}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {MINIMAL_MODES.map((mode) => {
                const on = form.minimalMode === mode;
                const disabled = mode !== 'none' && form.minimalMuscles.length === 0;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={on}
                    disabled={disabled}
                    onClick={() => setForm((f) => ({ ...f, minimalMode: mode }))}
                    style={chipStyle(on, disabled)}
                  >
                    ⚖ {PREP_MINIMAL_MODE_LABELS[mode]}
                  </button>
                );
              })}
            </div>
            {form.minimalMuscles.length > 0 && form.minimalMode !== minRec.mode && (
              <div
                style={{
                  fontSize: 10.5,
                  color: '#fbbf24',
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'rgba(245,158,11,0.08)',
                  border: '1px solid rgba(245,158,11,0.25)',
                  overflowWrap: 'anywhere',
                }}
              >
                💡 Рекомендация: «{PREP_MINIMAL_MODE_LABELS[minRec.mode]}» — {minRec.reason}
              </div>
            )}
            {form.minimalMuscles.length === 0 && (
              <Hint>
                Минимальная нагрузка не задана — акцент получит приоритет, остальные мышцы в поддерживающем объёме.
              </Hint>
            )}
          </div>

          {/* 3. Стратегия объёма / делоды / PED */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <SectionLabel>3. Объём подготовки, делоды и курс</SectionLabel>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {VOLUME_STRATEGY_OPTIONS.map((opt) => {
                const on = form.prepVolumeStrategy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setForm((f) => ({ ...f, prepVolumeStrategy: opt.id }))}
                    style={chipStyle(on)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <Hint>
              Объём держится на уровне обычного ББ-авто (MAV) во всей подготовке; стратегия влияет на финальный спуск к
              таперу.
            </Hint>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {DELOAD_OPTIONS.map((opt) => {
                const on = form.prepDeloadEvery === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setForm((f) => ({ ...f, prepDeloadEvery: opt.id }))}
                    style={chipStyle(on)}
                  >
                    🔄 {opt.label}
                  </button>
                );
              })}
            </div>
            <Hint>Prep-делод каждые N недель подготовки: объём ×0.7, RIR +2 — сброс усталости (Helms 2017).</Hint>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', minWidth: 0 }}>
              <button
                type="button"
                data-manual-bb-prep-enhanced
                aria-pressed={form.enhanced}
                onClick={toggleEnhanced}
                style={chipStyle(form.enhanced)}
              >
                💊 На курсе (PED): {form.enhanced ? 'да' : 'нет'}
              </button>
              <Hint>Влияет на целевой объём и тапер (адаптация PED); {profileLabel}.</Hint>
            </div>
          </div>

          {/* 4. Сезон */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', minWidth: 0 }}>
              <button
                type="button"
                data-manual-bb-prep-season-toggle
                aria-pressed={form.seasonMode}
                onClick={toggleSeasonMode}
                style={chipStyle(form.seasonMode)}
              >
                🏁 Сезон (несколько стартов)
              </button>
              <Hint>
                {form.seasonMode
                  ? 'Режим сезона: несколько стартов подряд, у каждого свой prep-цикл, тапер и пик-неделя.'
                  : 'Обычный режим: один Prep-цикл под одну дату шоу.'}
              </Hint>
            </div>
            {form.seasonMode && (
              <div data-manual-bb-prep-comps style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                {comps.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    {comps.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                          padding: '6px 8px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: '1px solid var(--border, rgba(255,255,255,0.1))',
                          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                          fontSize: 11,
                          minWidth: 0,
                        }}
                      >
                        <span style={{ fontWeight: 800, color: c.priority === 'A' ? '#fbbf24' : '#93c5fd' }}>
                          [{c.priority}]
                        </span>
                        <span style={{ flex: '1 1 100px', minWidth: 0, overflowWrap: 'anywhere' }}>{c.name}</span>
                        <span style={{ color: DIM }}>{c.date}</span>
                        <button
                          type="button"
                          aria-label={`Удалить старт ${c.name}`}
                          onClick={() => removeComp(c.id)}
                          style={chipStyle(false, false, true)}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {comps.length < MAX_SEASON_COMPS && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 6,
                      alignItems: 'center',
                      minWidth: 0,
                    }}
                  >
                    <input
                      type="text"
                      aria-label="Название старта сезона"
                      placeholder="Название старта"
                      value={compDraft.name}
                      onChange={(e) => setCompDraft((d) => ({ ...d, name: e.target.value }))}
                      style={{ ...fieldStyle, flex: '1 1 120px' }}
                    />
                    <input
                      type="date"
                      aria-label="Дата старта сезона"
                      value={compDraft.date}
                      onChange={(e) => setCompDraft((d) => ({ ...d, date: e.target.value }))}
                      style={{ ...fieldStyle, flex: '1 1 140px' }}
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, minWidth: 0 }}>
                      {PRIORITIES.map((p) => (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={compDraft.priority === p}
                          aria-label={`Приоритет старта ${p}`}
                          onClick={() => setCompDraft((d) => ({ ...d, priority: p }))}
                          style={chipStyle(compDraft.priority === p)}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      data-manual-bb-prep-add-comp
                      disabled={!compDraftValid}
                      onClick={addComp}
                      style={{ ...BTN_GHOST, minHeight: 44, flex: '1 1 120px' }}
                    >
                      ➕ Добавить старт
                    </button>
                  </div>
                )}
                {comps.length >= MAX_SEASON_COMPS && <Hint>В сезоне максимум {MAX_SEASON_COMPS} старта (A/B/C).</Hint>}
                {comps.length === 0 && <Hint>Добавьте 2–3 старта: дата, название и приоритет A/B/C.</Hint>}
              </div>
            )}
          </div>

          {/* Сборка */}
          <button
            type="button"
            data-manual-bb-prep-build
            disabled={busy}
            onClick={handleBuild}
            style={{ ...BTN, width: '100%', minHeight: 44 }}
          >
            {busy ? '⏳ Собираю…' : form.seasonMode ? '🏁 Собрать сезон' : '🏁 Собрать Prep-цикл'}
          </button>

          {/* Embedded-гибрид: ПЛ-дни внутри BB-недель — заменять bbWeeks нельзя */}
          {hybridEmbedded && (
            <div
              role="alert"
              data-manual-bb-prep-embedded-alert
              style={{
                ...STATUS_STYLE.warning,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                fontSize: 11,
                overflowWrap: 'anywhere',
              }}
            >
              ⚠ Гибрид хранит ПЛ-дни внутри BB-недель — Prep-цикл недоступен (ПЛ-дни были бы потеряны). Используйте
              BB-программу или гибрид с отдельными ПЛ-днями.
            </div>
          )}

          {/* Ошибки */}
          {errors.length > 0 && (
            <div
              role="alert"
              data-manual-bb-prep-errors
              style={{
                ...STATUS_STYLE.error,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                fontSize: 11,
                overflowWrap: 'anywhere',
              }}
            >
              {errors.map((err, i) => (
                <div key={i}>⚠ {err}</div>
              ))}
            </div>
          )}

          {/* Статус (единая live-зона) */}
          <div
            role="status"
            aria-live="polite"
            data-manual-bb-prep-status={busy ? 'busy' : (status?.tone ?? 'idle')}
            style={{
              ...(status ? STATUS_STYLE[status.tone] : { color: DIM }),
              padding: busy || status ? '8px 12px' : 0,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              fontSize: 11,
              overflowWrap: 'anywhere',
            }}
          >
            {busy ? '⏳ Собираю Prep-цикл…' : status ? status.text : ''}
          </div>

          {/* Сезон: сводка и выбор цикла */}
          {season && (
            <div
              data-manual-bb-prep-season
              style={{
                ...subCardStyle,
                borderColor: 'rgba(96,165,250,0.3)',
                background: 'rgba(96,165,250,0.06)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd' }}>
                🏁 Сезон: {ruCount(season.cycles.length, RU_STARTS)} — выберите цикл
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
                {season.summary.map((s, i) => {
                  const on = (season.cycles[selectedSeasonIdx] ? selectedSeasonIdx : 0) === i;
                  return (
                    <button
                      key={`${s.date}_${i}`}
                      type="button"
                      data-manual-bb-prep-season-cycle={i}
                      aria-pressed={on}
                      onClick={() => {
                        setSelectedSeasonIdx(i);
                        setExportStatus(null);
                      }}
                      style={chipStyle(on)}
                    >
                      [{s.priority ?? '—'}] {s.name} · {s.date} · {s.totalWeeks} нед (подг {s.prepWeeks} + тапер{' '}
                      {s.taperWeeks} + пик)
                    </button>
                  );
                })}
              </div>
              {season.warnings.map((w, i) => (
                <div key={i} style={{ fontSize: 10.5, color: '#fbbf24', overflowWrap: 'anywhere' }}>
                  {w}
                </div>
              ))}
            </div>
          )}

          {/* Превью выбранного результата */}
          {chosenResult && summary && (
            <div data-manual-bb-prep-result style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: ACCENT }}>
                📋 Готово: {summary.categoryLabel} · шоу {summary.showDate} · {summary.totalWeeks} нед (подготовка{' '}
                {summary.prepWeeks} + тапер {summary.taperWeeks} + пик-неделя)
              </div>

              {stale && (
                <div
                  style={{
                    ...STATUS_STYLE.warning,
                    padding: '8px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    fontSize: 10.5,
                    overflowWrap: 'anywhere',
                  }}
                >
                  ⚠ Параметры изменены после сборки — результат устарел. Нажмите «Собрать» заново, чтобы применить.
                </div>
              )}

              {summary.warnings.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {summary.warnings.map((w, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: 10.5,
                        color: '#fbbf24',
                        padding: '6px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'rgba(245,158,11,0.07)',
                        border: '1px solid rgba(245,158,11,0.2)',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {w}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontSize: 10.5, color: DIM, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                <div>
                  ⭐ Акцент:{' '}
                  {summary.accentMuscles.length ? summary.accentMuscles.map(muscleRu).join(', ') : 'без акцента'} · ⬇
                  Минимум:{' '}
                  {summary.minimalMuscles.length ? summary.minimalMuscles.map(muscleRu).join(', ') : 'не задана'} (
                  {PREP_MINIMAL_MODE_LABELS[summary.minimalMode]})
                </div>
                {summary.splitPatternId && <div>📐 Сплит: {summary.splitPatternId}</div>}
              </div>

              {/* Фазы */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
                {summary.phases.map((p) => {
                  const dateStr =
                    p.dateStart && p.dateEnd
                      ? p.key === 'show_day'
                        ? ` 📅 ${p.dateStart}`
                        : ` 📅 ${p.dateStart.slice(5)}–${p.dateEnd.slice(5)}`
                      : '';
                  return (
                    <span
                      key={p.key}
                      title={p.note}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 999,
                        fontSize: 10,
                        fontWeight: 700,
                        background: `${p.color}22`,
                        border: `1px solid ${p.color}55`,
                        color: p.color,
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {p.label} · нед {p.weekStart}-{p.weekEnd}
                      {dateStr}
                    </span>
                  );
                })}
              </div>

              {/* Недели */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, minWidth: 0 }}>
                {summary.weeks.map((w) => (
                  <span
                    key={w.week}
                    title={`нед ${w.week}${w.date ? ` · ${w.date}` : ''}${w.deload ? ' · делод' : ''}`}
                    style={{
                      padding: '3px 7px',
                      borderRadius: 8,
                      fontSize: 10,
                      background: `${w.color}18`,
                      border: `1px solid ${w.color}44`,
                      color: w.color,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    н{w.week} {w.label}
                    {w.deload ? ' 🔄' : ''}
                    {w.date ? ` ${w.date.slice(5)}` : ''}
                  </span>
                ))}
              </div>

              {/* Объём подготовки */}
              {summary.volumePlan && (
                <InfoBox title="📉 Объём подготовки (каскад на весь цикл, не только тапер)" color="#93c5fd">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 4 }}>
                    {summary.volumePlan.phases.map((ph, i) => (
                      <span
                        key={i}
                        style={{
                          padding: '3px 8px',
                          borderRadius: 8,
                          fontSize: 10,
                          fontWeight: 700,
                          background: 'rgba(59,130,246,0.1)',
                          border: '1px solid rgba(59,130,246,0.3)',
                          color: '#93c5fd',
                        }}
                      >
                        нед {Math.max(1, Math.ceil(ph.fromPct * summary.prepWeeks))}–
                        {Math.min(summary.prepWeeks, Math.ceil(ph.toPct * summary.prepWeeks))} · ×
                        {ph.volumeMult.toFixed(2)} · RIR {ph.rir[0]}-{ph.rir[1]}
                      </span>
                    ))}
                  </div>
                  <div>
                    🎯 Целевой объём на группу мышц/нед: {summary.volumePlan.targetSetsPerMusclePerWeek[0]}–
                    {summary.volumePlan.targetSetsPerMusclePerWeek[1]} → ~
                    {summary.volumePlan.scaledTargetSetsPerMusclePerWeek[0]}–
                    {summary.volumePlan.scaledTargetSetsPerMusclePerWeek[1]} сетов с учётом PED/стажа/уровня.
                  </div>
                  <div style={{ color: DIM, marginTop: 2 }}>{summary.volumePlan.note}</div>
                </InfoBox>
              )}

              {/* Готовность */}
              {summary.readiness && (
                <InfoBox
                  title={`🎯 Готовность: ${
                    summary.readiness.verdict === 'on_track'
                      ? 'по графику'
                      : summary.readiness.verdict === 'ahead'
                        ? 'уже у цели'
                        : 'сушка не дожата'
                  }${summary.readiness.targetBf != null ? ` · цель ~${summary.readiness.targetBf}%` : ''}${
                    summary.readiness.gap != null ? ` · осталось ${summary.readiness.gap}%` : ''
                  }`}
                  color={summary.readiness.verdict === 'behind' ? '#fbbf24' : '#4ade80'}
                >
                  {summary.readiness.note}
                </InfoBox>
              )}

              {/* Кардио */}
              {summary.cardio && (
                <InfoBox
                  title={`🏃 Кардио подготовки: ~${summary.cardio.minutesPerWeek} мин/нед · ~${summary.cardio.stepsPerDay} шагов/день`}
                  color="#fb923c"
                >
                  <div>{summary.cardio.zone}</div>
                  <div style={{ color: DIM, marginTop: 2 }}>{summary.cardio.note}</div>
                </InfoBox>
              )}

              {/* Прогноз сушки */}
              {summary.projection && (
                <InfoBox
                  title={`📉 Сушка к шоу · цель ~${summary.projection.targetBodyFatPct}% · темп ${summary.projection.weeklyRateKg} кг/нед`}
                  color={summary.projection.canReachByShow ? '#4ade80' : '#fbbf24'}
                >
                  <div>
                    {summary.projection.targetWeightKg != null && (
                      <>Целевой вес ~{summary.projection.targetWeightKg} кг · </>
                    )}
                    до шоу {summary.projection.weeksToShow} нед · прогноз веса на шоу ~
                    {summary.projection.projectedShowWeightKg} кг.
                  </div>
                  <div style={{ marginTop: 2 }}>{summary.projection.note}</div>
                </InfoBox>
              )}

              {/* Питание */}
              {summary.nutrition && (
                <InfoBox
                  title={`🍽 Питание подготовки${summary.nutrition.todayPhaseLabel ? ` · сегодня: ${summary.nutrition.todayPhaseLabel}` : ''}`}
                  color="#4ade80"
                >
                  <div>
                    Сегодня по плану: {summary.nutrition.todayKcal} ккал · Б {summary.nutrition.todayProteinG} г · У{' '}
                    {summary.nutrition.todayCarbsG} г · Ж {summary.nutrition.todayFatG} г
                    {summary.nutrition.todayWaterMl
                      ? ` · 💧 ${(summary.nutrition.todayWaterMl / 1000).toFixed(1)} л`
                      : ''}
                    {summary.nutrition.todaySodiumMg ? ` · Na ${summary.nutrition.todaySodiumMg} мг` : ''}
                  </div>
                  <div style={{ color: DIM, marginTop: 2 }}>{summary.nutrition.note}</div>
                  <div style={{ color: DIM, marginTop: 2 }}>
                    {summary.nutrition.refeedStrategy} · Кардио-расход ~{summary.nutrition.cardioKcalPerWeek} ккал/нед.
                  </div>
                  <div style={{ color: DIM, marginTop: 2 }}>
                    Дневные цели и рацион НЕ меняются, пока не включён чип «Подключить к питанию» ниже.
                  </div>
                </InfoBox>
              )}

              {/* Выполнение по дневнику */}
              {compliance && compliance.completedWeeks > 0 && (
                <InfoBox
                  title={`📈 Выполнение подготовки: ${Math.round(compliance.overallPct * 100)}% · завершено ${compliance.completedWeeks} из ${compliance.elapsedWeeks} нед`}
                  color="#c084fc"
                >
                  <div>{compliance.recommendation}</div>
                </InfoBox>
              )}

              {/* Позирование: профиль категории, 7-дневная статистика, дневные чек-ины */}
              <PrepPosingCard category={summary.category} />

              {/* Недельные чек-ины: неделя/вес/сон/шаги/заметка + сводка */}
              <PrepWeeklyCheckinCard
                key={`week-${program.meta.id}-${chosenResult.prepPlan.id}`}
                plan={chosenResult.prepPlan}
                planId={program.meta.id}
              />

              {/* Экспорт: печать / ICS / JSON */}
              <div
                data-manual-bb-prep-export
                style={{ ...subCardStyle, display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)', overflowWrap: 'anywhere' }}>
                  📤 Экспорт Prep-плана
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
                  <button
                    type="button"
                    data-manual-bb-prep-print
                    onClick={handlePrintPrep}
                    style={{ ...BTN_GHOST, minHeight: 44, minWidth: 0, flex: '1 1 100px', overflowWrap: 'anywhere' }}
                  >
                    📄 Печать Prep-сводки
                  </button>
                  <button
                    type="button"
                    data-manual-bb-prep-ics
                    onClick={handleExportPrepIcs}
                    style={{ ...BTN_GHOST, minHeight: 44, minWidth: 0, flex: '1 1 90px', overflowWrap: 'anywhere' }}
                  >
                    📅 ICS
                  </button>
                  <button
                    type="button"
                    data-manual-bb-prep-json
                    onClick={handleExportPrepJson}
                    style={{ ...BTN_GHOST, minHeight: 44, minWidth: 0, flex: '1 1 90px', overflowWrap: 'anywhere' }}
                  >
                    📥 JSON
                  </button>
                </div>
                <Hint>
                  ICS — фазы, старт подготовки, тапер и день шоу; JSON — структурированный снимок для тренера; печать —
                  HTML-сводка (на APK — файл + системный share, на web — окно печати).
                </Hint>
                {exportStatus && (
                  <div
                    role={exportStatus.tone === 'error' ? 'alert' : 'status'}
                    data-manual-bb-prep-export-status={exportStatus.tone}
                    style={{
                      ...STATUS_STYLE[exportStatus.tone],
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      fontSize: 10.5,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {exportStatus.text}
                  </div>
                )}
              </div>

              {/* Явное подключение к питанию */}
              <div
                style={{
                  ...subCardStyle,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  data-manual-bb-prep-nutrition
                  aria-pressed={connectNutrition}
                  aria-label={nutritionFlagLabel}
                  onClick={() => setConnectNutrition((v) => !v)}
                  style={chipStyle(connectNutrition)}
                >
                  {nutritionFlagLabel}
                </button>
                <Hint>
                  Общий контур с ББ-авто/питанием: при применении с включённым чипом план запишется в профиль
                  (settings.goals.bbContestPrepPlan). По умолчанию питание и дневные цели НЕ изменяются.
                </Hint>
              </div>

              {/* Дельта применения (не обещаем для embedded-гибрида / недоступных целей) */}
              {delta && !applied && (
                <div
                  data-manual-bb-prep-delta
                  style={{
                    fontSize: 10.5,
                    lineHeight: 1.45,
                    color: DIM,
                    padding: '8px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border, rgba(255,255,255,0.1))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    overflowWrap: 'anywhere',
                    minWidth: 0,
                    boxSizing: 'border-box',
                  }}
                >
                  {delta.target === 'hybrid' ? 'BB-недели гибрида · ' : ''}Было {delta.weeksBefore} нед → станет{' '}
                  {delta.weeksAfter} нед · сессии {delta.sessionsBefore}→{delta.sessionsAfter} · упражнения{' '}
                  {delta.blocksBefore}→{delta.blocksAfter} · подходы {delta.setsBefore}→{delta.setsAfter}
                  {delta.phases.length > 0 ? ` · фазы: ${delta.phases.join(' → ')}` : ''}
                </div>
              )}

              {/* Применить */}
              <button
                type="button"
                data-manual-bb-prep-apply
                disabled={applied || stale || busy || hybridEmbedded}
                title={hybridEmbedded ? 'Гибрид хранит ПЛ-дни внутри BB-недель — Prep-цикл недоступен' : undefined}
                onClick={handleApply}
                style={{
                  ...BTN,
                  width: '100%',
                  minHeight: 44,
                  opacity: applied || stale || busy || hybridEmbedded ? 0.55 : 1,
                }}
              >
                {applyButtonLabel}
              </button>
              <Hint>
                {isHybrid
                  ? hybridEmbedded
                    ? 'Гибрид хранит ПЛ-дни внутри BB-недель (plInBbWeeks): замена BB-недель удалила бы ПЛ-дни. Prep-цикл недоступен — используйте чистую BB-программу или гибрид с отдельными ПЛ-днями.'
                    : 'Гибрид: заменяются только BB-недели (hybrid.bbWeeks), ПЛ-дни и plRef не меняются. Метаданные недель синхронизирует редактор.'
                  : 'BB-программа: недели программы заменяются неделями Prep-цикла; id/название/создание программы сохраняются. Ctrl+Z отменяет.'}
              </Hint>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
