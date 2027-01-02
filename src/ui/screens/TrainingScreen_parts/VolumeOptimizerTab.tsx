import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { EXERCISE_CATALOG, getExerciseById } from '../../../core/exercise-catalog';
import type { Exercise } from '../../../core/types';
import {
  getSFRProfile,
  analyzeFullVolume,
  planVolumeProgression,
  findBetterExerciseSwaps,
  findCoverageGaps,
  deloadDepthOk,
  scaleWeekRowsToTarget,
} from '../../../engines/volume-optimizer-pro.engine';
import type {
  ProExerciseRow,
  FullVolumeAnalysis,
  ExerciseSwapRec,
  CoverageGap,
} from '../../../engines/volume-optimizer-pro.engine';
import type { TrainingLevel } from '../../../engines/volume-landmarks.engine';
import { PopupSelect, MetricCard } from '../SRCBBScreen_parts/TrainingPopups';
import { EditorPopupSelect } from './EditorPopup';
import { useDataLink } from '../../../core/data-link';
import { applyToPlanner } from './planner-bridge';
import { labTrainingAdjust } from './lab-training-adjust';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { toDailyLoads, weeklyMonotony } from '../../../engines/pro/training-load.engine';
import {
  canonicalMrvForGroup,
  canonicalGroupRow,
  sessionMavViolations,
  effectiveVolumeByMuscle,
  frequencyForVolume,
  rirProfileCheck,
  hardSetsCount,
  mvForMuscle,
} from '../../../engines/volume-canonical.engine';
import { getVolumeLandmarks } from '../../../engines/volume-landmarks.engine';
import { loadManualMevCalibration, manualLandmarksFor } from '../../../engines/manual-constructor/manual-landmarks';
import {
  importRowsFromDiary,
  saveVolumeSnapshot,
  loadVolumeSnapshots,
  removeVolumeSnapshot,
  buildVolumeCsv,
  buildVolumeHtml,
  resolveVolumeOneRM,
  type VolumeSnapshot,
} from '../../../engines/volume-hub-conveyor.engine';
import {
  VolBar,
  VolSectionHeader,
  VolumeQualityCard,
  PerMuscleList,
  VolumeConveyorCard,
} from './volume-optimizer-parts';
import { LedgerTable, type LedgerColumn } from './StudioKit';
import { SfrSwapCard } from './StudioSfrSwapCard';
import { isCapacitorNative } from '../../../core/app-platform';
import { saveTextFile } from '../../../core/native-bridge';

const ACCENT = '#00e68a';
const DIM_ = '#fff';
const IN: React.CSSProperties = {
  background: '#18181b',
  color: '#fff',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 8,
  padding: '7px 8px',
  width: '100%',
  boxSizing: 'border-box' as const,
  fontSize: 11,
  textAlign: 'center' as const,
};
const CARD: React.CSSProperties = {
  background: 'rgba(24,24,27,0.5)',
  borderRadius: 10,
  padding: 12,
  border: '1px solid rgba(255,255,255,0.05)',
};
const MUSCLE_RU: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  legs: 'Ноги',
  shoulders: 'Плечи',
  arms: 'Руки',
  core: 'Кор',
  quads: 'Квадрицепсы',
  hamstrings: 'Бицепс бедра',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  calves: 'Икры',
  glutes: 'Ягодицы',
  abs: 'Пресс',
};
const GROUP_RU: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  legs: 'Ноги',
  shoulders: 'Плечи',
  arms: 'Руки',
  core: 'Кор',
  full: 'Общее',
};

function muscleRu(en: string): string {
  return MUSCLE_RU[en] || GROUP_RU[en] || en;
}

const SFR_TIER_COLOR: Record<string, string> = { S: '#22c55e', A: '#00e68a', B: '#f59e0b', C: '#ef4444' };

// L-V1: числовая ячейка журнала — inline-редактирование с черновиком (пустое/NaN не попадают в rows).
const CELL_IN: React.CSSProperties = {
  background: 'var(--surface-2, #18181b)',
  color: 'var(--text, #fff)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 8,
  padding: '6px 4px',
  width: 58,
  minWidth: 44,
  minHeight: 44,
  boxSizing: 'border-box' as const,
  fontSize: 12,
  fontWeight: 600,
  textAlign: 'center' as const,
};

interface NumberCellProps {
  label: string;
  field: string;
  value: number | undefined;
  onCommit: (v: number | undefined, opts?: { firstInSession?: boolean }) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  optional?: boolean;
  placeholder?: string;
}

/** Типизированное чтение поля строки без приведения к произвольному типу (ключ ограничен полями ProExerciseRow). */
function getRowField<K extends keyof ProExerciseRow>(row: ProExerciseRow, field: K): ProExerciseRow[K] {
  return row[field];
}

/** Типизированная запись поля строки: значение обязано совпадать с типом ключа. */
function setRowField<K extends keyof ProExerciseRow>(
  row: ProExerciseRow,
  field: K,
  val: ProExerciseRow[K],
): ProExerciseRow {
  return { ...row, [field]: val };
}

function sameRowContent(a: ProExerciseRow[], b: ProExerciseRow[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as unknown as Record<string, unknown>;
    const y = b[i] as unknown as Record<string, unknown>;
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) {
      if (!Object.is(x[k], y[k])) return false;
    }
  }
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Чтение вложенного поля из неизвестного объекта профиля (legacy/частичные данные → undefined). */
function readNested(value: unknown, path: readonly string[]): unknown {
  let cur: unknown = value;
  for (const key of path) {
    if (!isRecord(cur)) return undefined;
    cur = cur[key];
  }
  return cur;
}

/** Слабые группы профиля (settings.training.weakPoints): только непустые строки, безопасно для старых данных. */
export function readVolumeWeakPoints(profile: unknown): string[] {
  const raw = readNested(profile, ['settings', 'training', 'weakPoints']);
  if (!Array.isArray(raw)) return [];
  return raw.filter((w: unknown): w is string => typeof w === 'string' && w.trim().length > 0);
}

/** Инвентарь профиля: settings.training.equipment с legacy-фолбэком training.equipment. */
export function readVolumeEquipment(profile: unknown): string[] | undefined {
  const raw =
    readNested(profile, ['settings', 'training', 'equipment']) ?? readNested(profile, ['training', 'equipment']);
  if (!Array.isArray(raw)) return undefined;
  const clean = raw.map((s: unknown) => String(s)).filter(Boolean);
  return clean.length ? clean : undefined;
}

function parseCellDraft(
  raw: string,
  opts: { min?: number; max?: number; integer?: boolean; optional?: boolean },
): number | undefined {
  if (raw.trim() === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  if (opts.optional && ((opts.min !== undefined && n < opts.min) || (opts.max !== undefined && n > opts.max))) {
    return undefined;
  }
  return opts.integer ? Math.round(n) : n;
}

const NumberCell: React.FC<NumberCellProps> = ({
  label,
  field,
  value,
  onCommit,
  min,
  max,
  step,
  integer,
  optional,
  placeholder,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const prevValue = useRef<number | undefined>(value);
  // Undo-снимок — один на сессию редактирования ячейки (до blur/focus), а не на каждый символ.
  const sessionUndoPushed = useRef(false);
  useEffect(() => {
    if (Object.is(prevValue.current, value)) return;
    prevValue.current = value;
    setDraft((d) =>
      d === null ? null : Object.is(parseCellDraft(d, { min, max, integer, optional }), value) ? d : null,
    );
  }, [value, min, max, integer, optional]);
  const commitValue = (v: number | undefined) => {
    const firstInSession = !sessionUndoPushed.current;
    if (firstInSession) sessionUndoPushed.current = true;
    onCommit(v, { firstInSession });
  };
  const commitRaw = (raw: string) => {
    if (raw.trim() === '') {
      if (optional) commitValue(undefined);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      if (optional) commitValue(undefined);
      return;
    }
    if (optional) {
      if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
        commitValue(undefined);
        return;
      }
      commitValue(n);
      return;
    }
    let v = integer ? Math.round(n) : n;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    commitValue(v);
  };
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      data-field={field}
      value={draft !== null ? draft : value === undefined ? '' : String(value)}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      style={CELL_IN}
      onFocus={() => {
        sessionUndoPushed.current = false;
        setDraft(value === undefined ? '' : String(value));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        commitRaw(raw);
      }}
      onBlur={() => {
        sessionUndoPushed.current = false;
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
};

export type VolumeDivision = 'bb' | 'pl' | 'general';

export interface VolumeOptimizerTabProps {
  /** Д3: контролируемые строки хаба (VolumeInput). Без пропсов — автономный режим как раньше. */
  rows?: ProExerciseRow[];
  onRowsChange?: (rows: ProExerciseRow[]) => void;
  /** Ж3: дивизион — преддефолт SFR-цели (bb/general → масса, pl → сила). */
  division?: VolumeDivision;
  /** MEV-калибровка: версия для пересчёта (localStorage меняется вне пропсов). */
  calVersion?: number;
  /** Применять личную MEV-калибровку; по умолчанию — только для явного division="bb"
   *  (глобальный VolumeHub без division — популяционные). */
  useCalibration?: boolean;
}

export const DEFAULT_VOLUME_ROWS: ProExerciseRow[] = [
  { id: 'r1', exerciseId: 'bench_bar', week: 1, day: 1, weight: 80, reps: 5, sets: 4, rpe: 8 },
  { id: 'r2', exerciseId: 'row_bar', week: 1, day: 2, weight: 60, reps: 8, sets: 3, rpe: 7 },
  { id: 'r3', exerciseId: 'squat', week: 1, day: 3, weight: 100, reps: 5, sets: 4, rpe: 8 },
];

export const VolumeOptimizerTab: React.FC<VolumeOptimizerTabProps> = ({
  rows: propRows,
  onRowsChange,
  division,
  calVersion,
  useCalibration,
}) => {
  const { profile, labAnalysis } = useDataLink();
  const [level, setLevel] = useState<TrainingLevel>(
    (profile?.settings.trainingLevel as TrainingLevel) ?? 'intermediate',
  );
  const [mesoWeeks, setMesoWeeks] = useState<number>(4);
  const [activeWeek, setActiveWeek] = useState<'all' | number>('all');
  const [oneRMGlobal, setOneRMGlobal] = useState<number>(100);
  const [internalRows, setInternalRows] = useState<ProExerciseRow[]>(DEFAULT_VOLUME_ROWS);
  // Д3: контролируемый режим (строки хаба) vs автономный (свои). Поведение 1-в-1.
  const rows = propRows ?? internalRows;
  // Последний массив, который мы сами отдали в onRowsChange (для отличения внешних правок).
  const lastEmittedRef = useRef<ProExerciseRow[] | null>(null);
  const setRows = useCallback(
    (u: React.SetStateAction<ProExerciseRow[]>) => {
      if (onRowsChange) {
        const next =
          typeof u === 'function' ? (u as (p: ProExerciseRow[]) => ProExerciseRow[])(propRows ?? internalRows) : u;
        lastEmittedRef.current = next;
        onRowsChange(next);
      } else {
        setInternalRows(u);
      }
    },
    [onRowsChange, propRows, internalRows],
  );
  // L-V1: журнал-леджер строк — снимки для Undo (до 30) и актуальные строки для мутаторов.
  const rowsRef = useRef<ProExerciseRow[]>(rows);
  rowsRef.current = rows;
  const [undoStack, setUndoStack] = useState<ProExerciseRow[][]>([]);
  const newRowSeq = useRef(0);
  const pushUndo = useCallback((snap: ProExerciseRow[]) => {
    setUndoStack((s) => [...s.slice(-29), snap.map((r) => ({ ...r }))]);
  }, []);
  const mutateRows = useCallback(
    (updater: (prev: ProExerciseRow[]) => ProExerciseRow[], opts?: { firstInSession?: boolean }) => {
      const prev = rowsRef.current;
      const next = updater(prev);
      if (next === prev) return;
      if (opts?.firstInSession !== false) pushUndo(prev);
      rowsRef.current = next;
      setRows(next);
    },
    [pushUndo, setRows],
  );
  // Внешнее изменение rows родителем (прогрессия/импорт) не должно откатываться нашим Undo.
  useEffect(() => {
    if (!propRows) return;
    const last = lastEmittedRef.current;
    if (!last) {
      lastEmittedRef.current = propRows;
      return;
    }
    if (propRows === last || sameRowContent(propRows, last)) {
      lastEmittedRef.current = propRows;
      return;
    }
    lastEmittedRef.current = propRows;
    setUndoStack([]);
  }, [propRows]);
  const undoLast = useCallback(() => {
    if (undoStack.length === 0) return;
    const restored = undoStack[undoStack.length - 1].map((r) => ({ ...r }));
    setUndoStack(undoStack.slice(0, -1));
    rowsRef.current = restored;
    setRows(restored);
  }, [undoStack, setRows]);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    quality: true,
    muscles: true,
    cnsRecovery: true,
    progression: false,
    gaps: true,
    swaps: false,
  });
  const [improving, setImproving] = useState(false);
  const [flash, setFlash] = useState<string>('');
  const [snapshots, setSnapshots] = useState<VolumeSnapshot[]>(() => loadVolumeSnapshots());
  const weakPoints: string[] = useMemo(() => readVolumeWeakPoints(profile), [profile]);

  // Д1: инвентарь профиля (паттерн BBDiagnosticsHub:315) — фильтр SFR-свапов
  const profileEquipment: string[] | undefined = useMemo(() => readVolumeEquipment(profile), [profile]);

  const getOneRM = useCallback(
    (exerciseId: string): number => {
      return resolveVolumeOneRM(profile?.settings.strengthBaselines, oneRMGlobal, exerciseId);
    },
    [profile?.settings.strengthBaselines, oneRMGlobal],
  );

  const upd = useCallback(
    <K extends keyof ProExerciseRow>(
      id: string,
      field: K,
      val: ProExerciseRow[K],
      opts?: { firstInSession?: boolean },
    ) => {
      mutateRows((prev) => {
        const cur = prev.find((r) => r.id === id);
        if (!cur || Object.is(getRowField(cur, field), val)) return prev;
        return prev.map((r) => (r.id === id ? setRowField(r, field, val) : r));
      }, opts);
    },
    [mutateRows],
  );

  const addRow = useCallback(() => {
    mutateRows((prev) => [
      ...prev,
      {
        id: 'r' + Date.now() + '_' + (newRowSeq.current += 1),
        exerciseId: 'bench_bar',
        week: activeWeek === 'all' ? 1 : activeWeek,
        day: 1,
        weight: 60,
        reps: 8,
        sets: 3,
        rpe: 7,
      },
    ]);
  }, [activeWeek, mutateRows]);

  const delRow = useCallback(
    (id: string) => {
      mutateRows((prev) => {
        if (!prev.some((r) => r.id === id)) return prev;
        return prev.filter((r) => r.id !== id);
      });
    },
    [mutateRows],
  );

  const getEx = useCallback((exerciseId: string) => getExerciseById(exerciseId) as Exercise | undefined, []);

  const visibleRows = useMemo(() => {
    if (activeWeek === 'all') return rows;
    return rows.filter((r) => r.week === activeWeek);
  }, [rows, activeWeek]);

  // MEV-калибровка: персональные MEV/MAV/MRV в per-muscle/скор/флаги/прогрессию только для явного ББ.
  // Глобальный VolumeHub без division — популяционные (BB-точки передают division="bb", PL — "pl").
  const applyCalibration = useCalibration ?? division === 'bb';
  const landmarksFor = useMemo(() => {
    const cal = applyCalibration ? loadManualMevCalibration() : null;
    return (lvl: string, mus: string) =>
      applyCalibration ? manualLandmarksFor(lvl, mus, cal) : getVolumeLandmarks(lvl, mus);
  }, [applyCalibration, calVersion]);

  const analysis: FullVolumeAnalysis | null = useMemo(() => {
    if (rows.length === 0) return null;
    return analyzeFullVolume(rows, level, weakPoints, landmarksFor);
  }, [rows, level, weakPoints, landmarksFor]);

  const progression = useMemo(() => {
    if (rows.length === 0) return null;
    const wk1Rows = rows.filter((r) => r.week === 1);
    if (wk1Rows.length === 0) return null;
    return planVolumeProgression(wk1Rows, level, mesoWeeks, landmarksFor);
  }, [rows, level, mesoWeeks, landmarksFor]);

  const [sfrGoal, setSfrGoal] = useState<'strength' | 'hypertrophy'>(division === 'pl' ? 'strength' : 'hypertrophy');
  // Ж3: при смене дивизиона цель следует за ним; ручной выбор пользователя не сбрасывается, пока division прежний.
  useEffect(() => {
    setSfrGoal(division === 'pl' ? 'strength' : 'hypertrophy');
  }, [division]);
  const swaps: ExerciseSwapRec[] = useMemo(() => {
    if (rows.length === 0) return [];
    return findBetterExerciseSwaps(rows, level, { goal: sfrGoal, level, equipment: profileEquipment });
  }, [rows, level, sfrGoal, profileEquipment]);
  const applySwap = useCallback(
    (fromId: string, toId: string) => {
      mutateRows((prev) => {
        if (!prev.some((r) => r.exerciseId === fromId)) return prev;
        return prev.map((r) => (r.exerciseId === fromId ? { ...r, exerciseId: toId } : r));
      });
    },
    [mutateRows],
  );

  const gaps: CoverageGap[] = useMemo(() => {
    if (rows.length === 0) return [];
    return findCoverageGaps(rows, level, landmarksFor);
  }, [rows, level, landmarksFor]);

  // ── Quality assessment — ЕДИНЫЙ канон (volume-canonical, P1): per-group MRV из
  // VOLUME_LANDMARKS_DB вместо грубого mrvBase 15/20/24/28; effective-объём с indirect.
  const quality = useMemo(() => {
    if (rows.length === 0) return null;
    const la = labTrainingAdjust(labAnalysis ?? null);
    const eff = effectiveVolumeByMuscle(rows.map((r) => ({ exerciseId: r.exerciseId, day: r.day, sets: r.sets })));
    const wk: Record<string, number> = {};
    rows.forEach((r) => {
      const ex = getEx(r.exerciseId);
      if (ex) wk[ex.group] = (wk[ex.group] || 0) + r.sets;
    });
    const groups = Object.keys(wk);
    const mrvByGroup: Record<string, number> = {};
    groups.forEach((g) => {
      const base = canonicalMrvForGroup(level, g, landmarksFor) ?? 20;
      mrvByGroup[g] = Math.round(base * la.mrvMultiplier);
    });
    // Судим по effective (direct + indirect): жимы закрывают трицепс частично.
    const over = groups.filter((g) => Math.round(eff.effective[g] || wk[g] || 0) > (mrvByGroup[g] ?? 20));
    const canonRows = groups
      .map((g) => canonicalGroupRow(level, g, wk[g] || 0, eff.effective[g] || wk[g] || 0, landmarksFor))
      .filter((r): r is Exclude<typeof r, null> => r !== null);
    const mvGroups = canonRows.filter((r) => r.status === 'maintenance');
    const sessViol = sessionMavViolations(rows.map((r) => ({ exerciseId: r.exerciseId, day: r.day, sets: r.sets })));
    const freqFlags = canonRows
      .map((r) => {
        const days = new Set(
          rows
            .filter((x) => {
              const ex = getEx(x.exerciseId);
              return ex?.group === r.group;
            })
            .map((x) => x.day),
        ).size;
        const lm = landmarksFor(level, r.group);
        if (!lm) return null;
        const v = frequencyForVolume(r.effectiveSets, Math.max(1, days), lm, r.group);
        return v.kind === 'warning' || v.kind === 'critical' ? v.message : null;
      })
      .filter(Boolean) as string[];
    const rir = rirProfileCheck(rows, level);
    const hard = hardSetsCount(rows);
    const weakCovered = weakPoints.filter((w: string) => (wk[w] || 0) > 0);
    const weakMissed = weakPoints.filter((w: string) => (wk[w] || 0) === 0);
    let score = 100;
    score -= over.length * 12;
    score -= weakMissed.length * 10;
    score -= sessViol.length * 4;
    if (rir.verdict.kind === 'critical') score -= 12;
    else if (rir.verdict.kind === 'warning') score -= 5;
    score -=
      groups.filter((g) => {
        const lm = landmarksFor(level, g);
        if (!lm) return false;
        const mv = mvForMuscle(g);
        const s = wk[g] || 0;
        return s > 0 && s < mv;
      }).length * 4;
    score = Math.max(0, Math.min(100, score));
    const srpe = loadSRPESessions();
    let monotonyNote = '';
    if (srpe.length >= 7) {
      const m = weeklyMonotony(toDailyLoads(srpe));
      if (m.monotony > 2) monotonyNote = `⚠ Монотонность ${m.monotony.toFixed(1)} (>2 — однообразие)`;
      else if (m.strain > 1000) monotonyNote = `⚠ Strain ${m.strain.toFixed(0)} (>1000 — перетрен)`;
      else monotonyNote = '✅ Монотонность/strain в норме';
    }
    return {
      score,
      over,
      weakCovered,
      weakMissed,
      wk,
      mrv: 0,
      mrvByGroup,
      groups,
      monotonyNote,
      labWarnings: la.warnings,
      canonRows,
      mvGroups,
      sessViol,
      freqFlags,
      rir,
      hard,
      eff,
    };
  }, [rows, level, weakPoints, labAnalysis, getEx, landmarksFor]);

  // И2: масштабирование честным scaleWeekRowsToTarget (per-muscle target/wk1, кап +2/нед)
  const generateProgression = useCallback(() => {
    if (!progression) return;
    const wk1Rows = rows.filter((r) => r.week === 1);
    const newRows: ProExerciseRow[] = [...wk1Rows];
    progression.weeks.forEach((w, wi) => {
      if (wi === 0) return;
      const scaled = scaleWeekRowsToTarget(wk1Rows, w.setsByMuscle);
      scaled.forEach((s, i) => {
        const r = wk1Rows[i];
        newRows.push({
          ...s,
          id: 'rp' + wi + '_' + r.id + '_' + Date.now(),
          week: wi + 1,
          weight: Math.round(r.weight * (0.95 + wi * 0.02)),
          sets: Math.min(s.sets, r.sets + 2),
          rpe: Math.max(6, (r.rpe || 7) - 1),
        });
      });
    });
    mutateRows(() => newRows);
    setActiveWeek('all');
  }, [progression, rows, mutateRows]);

  const improveVolume = useCallback(() => {
    if (!analysis || !quality) return;
    const overGroups = quality.over;
    if (overGroups.length === 0 && quality.weakMissed.length === 0) return;
    // Д3: один проход (в цикле setRows терял добавления в контролируемом режиме)
    mutateRows((prev) => {
      const next = prev.map((r) => {
        const ex = getEx(r.exerciseId);
        if (!ex) return r;
        if (overGroups.includes(ex.group) && r.sets > 2) return { ...r, sets: r.sets - 1 };
        return r;
      });
      const coveredGroups = [
        ...new Set(
          next
            .map((r) => {
              const ex = getEx(r.exerciseId);
              return ex?.group || '';
            })
            .filter(Boolean),
        ),
      ];
      const additions: ProExerciseRow[] = [];
      quality.weakMissed.forEach((w: string) => {
        if (!coveredGroups.includes(w)) {
          const cat = EXERCISE_CATALOG.find((e) => e.group === w && e.type === 'compound');
          if (cat)
            additions.push({
              id: 'r' + Date.now() + '_' + w,
              exerciseId: cat.id,
              week: 1,
              day: 1,
              weight: 60,
              reps: 8,
              sets: 3,
              rpe: 7,
            });
        }
      });
      if (additions.length === 0 && next.every((r, i) => r === prev[i])) return prev;
      return [...next, ...additions];
    });
    setImproving(true);
    setTimeout(() => setImproving(false), 2000);
  }, [analysis, quality, getEx, mutateRows]);

  const toggleSection = useCallback((key: string) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const renderSFRBadge = (exerciseId: string): React.ReactNode => {
    const sfr = getSFRProfile(exerciseId);
    if (!sfr) return <span style={{ fontSize: 10, color: DIM_ }}>—</span>;
    const color = SFR_TIER_COLOR[sfr.tier] || DIM_;
    return (
      <span
        style={{
          padding: '1px 6px',
          borderRadius: 3,
          fontSize: 10,
          fontWeight: 700,
          background: color + '22',
          color,
          border: '1px solid ' + color + '44',
        }}
      >
        {sfr.tier} · {sfr.sfrRatio.toFixed(2)}
      </span>
    );
  };

  // P7: подача вынесена в volume-optimizer-parts (VolBar/VolSectionHeader/карточки)
  const renderBar = (value: number, max: number, color: string): React.ReactNode => (
    <VolBar value={value} max={max} color={color} />
  );

  const sectionHeader = (key: string, icon: string, title: string): React.ReactNode => (
    <VolSectionHeader icon={icon} title={title} open={!!expandedSections[key]} onToggle={() => toggleSection(key)} />
  );

  const qualityColor = quality ? (quality.score >= 80 ? '#22c55e' : quality.score >= 60 ? '#f59e0b' : '#ef4444') : DIM_;

  // ── Неделя tabs ──
  const weekTabs = [];
  for (let w = 1; w <= mesoWeeks; w++) {
    weekTabs.push(
      <button
        type="button"
        key={w}
        onClick={() => setActiveWeek(w)}
        style={{
          padding: '4px 10px',
          borderRadius: 5,
          border: activeWeek === w ? '1px solid ' + ACCENT : '1px solid rgba(255,255,255,0.08)',
          background: activeWeek === w ? 'rgba(0,230,138,0.1)' : 'transparent',
          color: activeWeek === w ? ACCENT : DIM_,
          fontSize: 10,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        Н{w}
      </button>,
    );
  }

  // L-V1: колонки журнала упражнений (LedgerTable → мобильные карточки через data-label).
  const ledgerColumns: LedgerColumn<ProExerciseRow>[] = [
    {
      key: 'exercise',
      label: 'Упражнение',
      render: (row) => (
        <div style={{ minWidth: 150, flex: '1 1 auto' }}>
          <PopupSelect
            label="Упражнение"
            value={row.exerciseId}
            options={EXERCISE_CATALOG.map((e) => ({
              id: e.id,
              label: e.name,
              desc: `${e.group} · ${e.type === 'compound' ? 'Базовое' : 'Изолированное'}`,
            }))}
            hint="Поиск..."
            onChange={(v) => upd(row.id, 'exerciseId', v)}
          />
        </div>
      ),
    },
    {
      key: 'week',
      label: 'Нед',
      align: 'right',
      render: (row) => (
        <NumberCell
          label="Неделя"
          field="week"
          value={row.week}
          integer
          min={1}
          max={mesoWeeks}
          onCommit={(v, opts) => {
            if (v !== undefined) upd(row.id, 'week', v, opts);
          }}
        />
      ),
    },
    {
      key: 'day',
      label: 'День',
      align: 'right',
      render: (row) => (
        <NumberCell
          label="День"
          field="day"
          value={row.day}
          integer
          min={1}
          max={7}
          onCommit={(v, opts) => {
            if (v !== undefined) upd(row.id, 'day', v, opts);
          }}
        />
      ),
    },
    {
      key: 'weight',
      label: 'Вес',
      align: 'right',
      render: (row) => (
        <NumberCell
          label="Вес"
          field="weight"
          value={row.weight}
          min={0}
          onCommit={(v, opts) => {
            if (v !== undefined) upd(row.id, 'weight', v, opts);
          }}
        />
      ),
    },
    {
      key: 'reps',
      label: 'Повт',
      align: 'right',
      render: (row) => (
        <NumberCell
          label="Повторы"
          field="reps"
          value={row.reps}
          min={0}
          onCommit={(v, opts) => {
            if (v !== undefined) upd(row.id, 'reps', v, opts);
          }}
        />
      ),
    },
    {
      key: 'sets',
      label: 'Подх',
      align: 'right',
      render: (row) => (
        <NumberCell
          label="Подходы"
          field="sets"
          value={row.sets}
          min={0}
          onCommit={(v, opts) => {
            if (v !== undefined) upd(row.id, 'sets', v, opts);
          }}
        />
      ),
    },
    {
      key: 'rpe',
      label: 'RPE',
      align: 'right',
      render: (row) => (
        <NumberCell
          label="RPE"
          field="rpe"
          value={row.rpe}
          min={5}
          max={10}
          step={0.5}
          optional
          placeholder="7"
          onCommit={(v, opts) => upd(row.id, 'rpe', v, opts)}
        />
      ),
    },
    {
      key: 'sfr',
      label: 'SFR',
      render: (row) => renderSFRBadge(row.exerciseId),
    },
    {
      key: 'group',
      label: 'Группа',
      render: (row) => {
        const ex = getEx(row.exerciseId);
        return <span style={{ fontSize: 10, color: DIM_, whiteSpace: 'nowrap' }}>{ex ? muscleRu(ex.group) : '—'}</span>;
      },
    },
    {
      key: 'actions',
      label: 'Действие',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          onClick={() => delRow(row.id)}
          aria-label="Удалить упражнение"
          style={{
            padding: '6px 10px',
            background: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.2)',
            color: '#ef4444',
            borderRadius: 6,
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 700,
            minWidth: 44,
            minHeight: 44,
          }}
        >
          ✕
        </button>
      ),
    },
  ];

  return (
    <div className="train-volopt" style={{ maxWidth: 800, margin: '0 auto', padding: 12, color: '#fff' }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: ACCENT, margin: '4px 0 10px' }}>
        📐 Качество программы + объём PRO
      </div>

      {/* ── Controls (2-col on mobile) ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <div>
          <label style={{ display: 'block', fontSize: 10, color: DIM_, marginBottom: 1 }}>Уровень</label>
          <EditorPopupSelect
            value={level}
            options={[
              { id: 'beginner', label: 'Начальный' },
              { id: 'intermediate', label: 'Средний' },
              { id: 'advanced', label: 'Продвинутый' },
              { id: 'enhanced', label: 'Энхансд' },
            ]}
            onChange={(v) => setLevel(v as TrainingLevel)}
            ariaLabel="Уровень подготовки"
            title="Уровень подготовки"
            buttonStyle={IN}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 10, color: DIM_, marginBottom: 1 }}>Недель</label>
          <EditorPopupSelect
            value={String(mesoWeeks)}
            options={[1, 2, 3, 4, 5, 6, 8, 12].map((w) => ({ id: String(w), label: String(w) }))}
            onChange={(v) => setMesoWeeks(+v)}
            ariaLabel="Длительность мезоцикла, недель"
            title="Недель в мезоцикле"
            buttonStyle={IN}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 10, color: DIM_, marginBottom: 1 }}>1RM глоб. (кг)</label>
          <input
            type="number"
            value={oneRMGlobal}
            onChange={(e) => setOneRMGlobal(+e.target.value)}
            style={IN}
            min={0}
            max={500}
          />
        </div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', paddingBottom: 2, flexWrap: 'wrap' }}>
          {weekTabs}
          <button
            type="button"
            onClick={() => setActiveWeek('all')}
            style={{
              padding: '4px 10px',
              borderRadius: 5,
              border: activeWeek === 'all' ? '1px solid ' + ACCENT : '1px solid rgba(255,255,255,0.08)',
              background: activeWeek === 'all' ? 'rgba(0,230,138,0.1)' : 'transparent',
              color: activeWeek === 'all' ? ACCENT : DIM_,
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Все
          </button>
          <button
            type="button"
            onClick={generateProgression}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid rgba(0,230,138,0.3)',
              background: 'rgba(0,230,138,0.06)',
              color: ACCENT,
              fontWeight: 700,
              fontSize: 10,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Авто-прогрессия
          </button>
        </div>
      </div>

      {/* ── Quality score card (P7: карточка в parts) ── */}
      {quality && <VolumeQualityCard quality={quality} improving={improving} onImprove={improveVolume} />}

      {/* ── Summary metrics (2x2 on mobile) ── */}
      {analysis && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 12 }}>
          <MetricCard title="Всего подходов" icon="✅" accent={ACCENT}>
            <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>{analysis.totalSets}</div>
            <div style={{ fontSize: 10, color: DIM_ }}>за {analysis.weekCount} нед</div>
          </MetricCard>
          <MetricCard title="Тоннаж" icon="📦" accent={ACCENT}>
            <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>
              {(analysis.totalTonnage / 1000).toFixed(1)}k
            </div>
            <div style={{ fontSize: 10, color: DIM_ }}>кг·повт</div>
          </MetricCard>
          <MetricCard title="КПШ" icon="⚡" accent={ACCENT}>
            <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>
              {(analysis.totalKPSh / 1000).toFixed(1)}k
            </div>
            <div style={{ fontSize: 10, color: DIM_ }}>инт. ед.</div>
          </MetricCard>
          <MetricCard title="Качество" icon="🎯" accent={qualityColor}>
            <div style={{ fontSize: 20, fontWeight: 800, color: qualityColor }}>{quality?.score ?? 0}</div>
            <div style={{ fontSize: 10, color: DIM_ }}>/ 100</div>
          </MetricCard>
        </div>
      )}

      {/* ── Exercise rows (LedgerTable: журнал + мобильные карточки) ── */}
      <div style={CARD}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: ACCENT }}>
            Упражнения {activeWeek !== 'all' ? `— Нед ${activeWeek}` : '— все недели'} ({visibleRows.length})
          </div>
          <button
            type="button"
            onClick={undoLast}
            disabled={undoStack.length === 0}
            aria-label="Отменить последнее изменение строк"
            style={{
              padding: '6px 10px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'transparent',
              color: undoStack.length === 0 ? 'rgba(255,255,255,0.35)' : ACCENT,
              fontSize: 11,
              fontWeight: 700,
              cursor: undoStack.length === 0 ? 'not-allowed' : 'pointer',
              minHeight: 44,
              whiteSpace: 'nowrap',
            }}
          >
            ↩ Отменить ({undoStack.length})
          </button>
        </div>
        <LedgerTable<ProExerciseRow>
          ariaLabel="Упражнения программы"
          columns={ledgerColumns}
          rows={visibleRows}
          rowKey={(r) => r.id}
          empty="Нет упражнений — добавьте строку."
        />
        <button
          type="button"
          onClick={addRow}
          style={{
            width: '100%',
            marginTop: 8,
            padding: '8px',
            background: 'rgba(0,230,138,0.04)',
            border: '1px dashed rgba(0,230,138,0.25)',
            color: ACCENT,
            borderRadius: 6,
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 600,
            minHeight: 44,
          }}
        >
          + Добавить упражнение
        </button>
      </div>

      {/* ── Split Quality ── */}
      {analysis && (
        <div style={CARD}>
          {sectionHeader('quality', '🎯', 'Качество сплита')}
          {expandedSections.quality && (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                {(
                  [
                    { label: 'Распределение объёма', val: analysis.quality.volumeDistribution, w: 0.3 },
                    { label: 'Частота', val: analysis.quality.frequencyOptimization, w: 0.15 },
                    { label: 'Выбор упражнений', val: analysis.quality.exerciseSelection, w: 0.25 },
                    { label: 'Управление интенсивностью', val: analysis.quality.intensityManagement, w: 0.15 },
                    { label: 'Баланс восстановления', val: analysis.quality.recoveryBalance, w: 0.15 },
                  ] as { label: string; val: number; w: number }[]
                ).map((item) => {
                  const color = item.val >= 70 ? '#22c55e' : item.val >= 45 ? '#f59e0b' : '#ef4444';
                  return (
                    <div key={item.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, marginBottom: 2 }}>
                        <span style={{ color: DIM_ }}>{item.label}</span>
                        <span style={{ color, fontWeight: 700 }}>{item.val}</span>
                      </div>
                      {renderBar(item.val, 100, color)}
                    </div>
                  );
                })}
              </div>
              <div style={{ marginTop: 8, fontSize: 10, color: DIM_ }}>
                База/изоляция: {analysis.quality.compoundIsolationRatio}/{100 - analysis.quality.compoundIsolationRatio}
              </div>
              {analysis.quality.strengths.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 10 }}>
                  {analysis.quality.strengths.slice(0, 3).map((s, i) => (
                    <div key={i} style={{ color: '#22c55e', marginBottom: 2 }}>
                      ✓ {s}
                    </div>
                  ))}
                </div>
              )}
              {analysis.quality.issues.length > 0 && (
                <div style={{ marginTop: 4, fontSize: 10 }}>
                  {analysis.quality.issues.slice(0, 4).map((s, i) => (
                    <div key={i} style={{ color: '#ef4444', marginBottom: 2 }}>
                      ⚠ {s}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── CNS + Recovery ── */}
      {analysis && (
        <div style={CARD}>
          {sectionHeader('cnsRecovery', '🧠', 'ЦНС и восстановление')}
          {expandedSections.cnsRecovery && (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa', marginBottom: 6 }}>ЦНС-усталость</div>
                  <div
                    style={{
                      fontSize: 24,
                      fontWeight: 800,
                      color:
                        analysis.cnsFatigue.totalCNSScore > analysis.cnsFatigue.maxRecommended
                          ? '#ef4444'
                          : analysis.cnsFatigue.totalCNSScore > analysis.cnsFatigue.maxRecommended * 0.7
                            ? '#f59e0b'
                            : '#22c55e',
                    }}
                  >
                    {analysis.cnsFatigue.totalCNSScore}
                    <span style={{ fontSize: 11, color: DIM_, fontWeight: 400 }}>
                      {' '}
                      / {analysis.cnsFatigue.maxRecommended}
                    </span>
                  </div>
                  {renderBar(analysis.cnsFatigue.totalCNSScore, analysis.cnsFatigue.maxRecommended * 1.5, '#a78bfa')}
                  <div style={{ marginTop: 6, fontSize: 10, color: DIM_ }}>
                    Тяж. компаунд: {analysis.cnsFatigue.heavyCompoundSets} · Тяж. изоляция:{' '}
                    {analysis.cnsFatigue.heavyIsolationSets}
                  </div>
                  {analysis.cnsFatigue.warning && (
                    <div style={{ marginTop: 4, fontSize: 10, color: '#ef4444', fontWeight: 700 }}>
                      ⚠ {analysis.cnsFatigue.warning}
                    </div>
                  )}
                  <div style={{ marginTop: 4, fontSize: 10, color: DIM_ }}>{analysis.cnsFatigue.recommendation}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa', marginBottom: 6 }}>
                    Ёмкость восстановления
                  </div>
                  <div
                    style={{
                      fontSize: 24,
                      fontWeight: 800,
                      color:
                        analysis.recovery.utilizationPercent > 100
                          ? '#ef4444'
                          : analysis.recovery.utilizationPercent > 80
                            ? '#f59e0b'
                            : '#22c55e',
                    }}
                  >
                    {analysis.recovery.utilizationPercent}%
                  </div>
                  {renderBar(analysis.recovery.utilizationPercent, 100, '#60a5fa')}
                  <div style={{ marginTop: 6, fontSize: 10, color: DIM_ }}>
                    {analysis.recovery.totalWeeklySets} / {analysis.recovery.estimatedMaxRecoverable} подходов ·
                    Системная: {analysis.recovery.systemicFatigue}%
                  </div>
                  {analysis.recovery.deloadRecommended && (
                    <div style={{ marginTop: 4, fontSize: 10, color: '#ef4444', fontWeight: 700 }}>
                      ⚠ {analysis.recovery.deloadReason}
                    </div>
                  )}
                  {Object.entries(analysis.recovery.localFatigueByMuscle).length > 0 && (
                    <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                      {Object.entries(analysis.recovery.localFatigueByMuscle)
                        .slice(0, 6)
                        .map(([m, v]) => (
                          <span
                            key={m}
                            style={{
                              fontSize: 10,
                              padding: '2px 5px',
                              borderRadius: 3,
                              background: v > 100 ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)',
                              color: v > 100 ? '#ef4444' : DIM_,
                            }}
                          >
                            {muscleRu(m)} {v}%
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Per-Muscle Analysis (P7: список в parts) ── */}
      {analysis && (
        <div style={CARD}>
          {sectionHeader('muscles', '💪', 'Анализ по группам мышц')}
          {expandedSections.muscles && (
            <div style={{ marginTop: 10 }}>
              <PerMuscleList items={analysis.perMuscle} />
            </div>
          )}
        </div>
      )}

      {/* ── Progression Planner ── */}
      {progression && (
        <div style={CARD}>
          {sectionHeader('progression', '📈', 'Планировщик прогрессии')}
          {expandedSections.progression && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 10, color: DIM_, marginBottom: 8 }}>Модель: {progression.progressionModel}</div>
              {(() => {
                const last = progression.weeks[progression.weeks.length - 1];
                const prev = progression.weeks[progression.weeks.length - 2];
                if (!last || !prev || last.phase !== 'deload') return null;
                const d = deloadDepthOk(prev.targetTotalSets, last.targetTotalSets);
                return (
                  <div style={{ fontSize: 10, marginBottom: 8, color: d.ok ? '#22c55e' : '#f59e0b' }}>
                    {d.ok ? '✅' : '⚠'} Делод: {prev.targetTotalSets} → {last.targetTotalSets} подх ({d.message})
                  </div>
                );
              })()}
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                  <thead>
                    <tr style={{ color: ACCENT }}>
                      <th style={{ padding: 4, textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        Нед
                      </th>
                      <th style={{ padding: 4, textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        Фаза
                      </th>
                      <th style={{ padding: 4, textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        Подх
                      </th>
                      <th style={{ padding: 4, textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        Инт
                      </th>
                      <th style={{ padding: 4, textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        RIR
                      </th>
                      <th style={{ padding: 4, textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        По мышцам
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {progression.weeks.map((w) => (
                      <tr key={w.weekIndex} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <td style={{ padding: 4, fontWeight: 700 }}>{w.weekIndex + 1}</td>
                        <td style={{ padding: 4, color: w.phase === 'deload' ? '#60a5fa' : ACCENT }}>{w.phaseRu}</td>
                        <td style={{ padding: 4, textAlign: 'center' }}>{w.targetTotalSets}</td>
                        <td style={{ padding: 4, textAlign: 'center', color: DIM_ }}>{w.intensityZone}</td>
                        <td style={{ padding: 4, textAlign: 'center', color: '#f59e0b' }}>{w.rirTarget}</td>
                        <td style={{ padding: 4, fontSize: 10, color: DIM_ }}>
                          {Object.entries(w.setsByMuscle)
                            .slice(0, 5)
                            .map(([m, s]) => `${m}:${s}`)
                            .join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Coverage Gaps ── */}
      {gaps.length > 0 && (
        <div style={CARD}>
          {sectionHeader('gaps', '🔍', 'Пробелы в покрытии')}
          {expandedSections.gaps && (
            <div style={{ marginTop: 10 }}>
              {gaps.map((g) => (
                <div
                  key={g.muscle}
                  style={{
                    padding: 8,
                    marginBottom: 4,
                    background: g.missing ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.06)',
                    borderRadius: 6,
                    borderLeft: '3px solid ' + (g.missing ? '#ef4444' : '#f59e0b'),
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700 }}>
                    {g.missing ? '❌' : '⚠'} {g.muscleRu} —{' '}
                    {g.missing ? 'НЕТ упражнений' : `${g.sets}/${g.mev} подходов (ниже MEV)`}
                  </div>
                  <div style={{ fontSize: 10, color: DIM_, marginTop: 2 }}>💡 {g.suggestion}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── SFR Swaps ── */}
      {rows.length > 0 && (
        <div style={CARD}>
          {sectionHeader('swaps', '🔄', 'Рекомендации по замене (SFR)')}
          {expandedSections.swaps && (
            <div style={{ marginTop: 10 }}>
              <SfrSwapCard
                swaps={swaps}
                goal={sfrGoal}
                onGoalChange={setSfrGoal}
                onSwap={applySwap}
                equipment={profileEquipment}
                level={level}
                rows={rows}
              />
            </div>
          )}
        </div>
      )}

      {/* ── P6/P7: конвейер — карточка в parts ── */}
      <VolumeConveyorCard
        flash={flash}
        snapshots={snapshots}
        compareWith={rows.map((r) => ({
          exerciseId: r.exerciseId,
          day: r.day,
          week: r.week,
          weight: r.weight,
          reps: r.reps,
          sets: r.sets,
          rpe: r.rpe,
        }))}
        handlers={{
          onDiaryImport: () => {
            try {
              const raw = localStorage.getItem('he_workout_log_v1') || localStorage.getItem('he_training_log') || '[]';
              const imp = importRowsFromDiary(JSON.parse(raw), { days: 7 });
              if (imp.rows.length === 0) {
                setFlash(
                  `📥 Дневник: строк за 7 дней нет${imp.skipped > 0 ? ` (пропущено без маппинга: ${imp.skipped})` : ''}`,
                );
              } else {
                // К2: обогащаем 1RM базлайнами профиля (иначе heavy-детект считает от 100)
                mutateRows(() =>
                  imp.rows.map((r, i) => ({ id: 'imp' + Date.now() + '_' + i, ...r, oneRM: getOneRM(r.exerciseId) })),
                );
                setActiveWeek('all');
                setFlash(
                  `📥 Импорт: ${imp.rows.length} строк из ${imp.sessions} сессий${imp.skipped > 0 ? `, пропущено: ${imp.skipped}` : ''}`,
                );
              }
            } catch {
              setFlash('📥 Дневник: хранилище битое');
            }
          },
          onSnapshot: () => {
            const snaps = saveVolumeSnapshot(
              rows.map((r) => ({
                exerciseId: r.exerciseId,
                day: r.day,
                week: r.week,
                weight: r.weight,
                reps: r.reps,
                sets: r.sets,
                rpe: r.rpe,
                oneRM: r.oneRM,
              })),
              level,
              {
                totalSets: analysis?.totalSets ?? 0,
                totalTonnage: analysis?.totalTonnage ?? 0,
                byGroup: Object.fromEntries((analysis?.perMuscle ?? []).map((m) => [m.muscle, m.currentSets])),
              },
            );
            setSnapshots(snaps);
            setFlash(`📸 Снапшот сохранён (${snaps.length}/10)`);
          },
          onCsv: () => {
            try {
              const blob = new Blob(
                [
                  buildVolumeCsv(
                    rows.map((r) => ({
                      exerciseId: r.exerciseId,
                      day: r.day,
                      week: r.week,
                      weight: r.weight,
                      reps: r.reps,
                      sets: r.sets,
                      rpe: r.rpe,
                    })),
                  ),
                ],
                { type: 'text/csv;charset=utf-8' },
              );
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = 'volume.csv';
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            } catch {
              /* ignore */
            }
          },
          onHtml: () => {
            try {
              const html = buildVolumeHtml(
                rows.map((r) => ({
                  exerciseId: r.exerciseId,
                  day: r.day,
                  week: r.week,
                  weight: r.weight,
                  reps: r.reps,
                  sets: r.sets,
                  rpe: r.rpe,
                })),
                { level },
              );
              if (isCapacitorNative()) {
                saveTextFile(`volume-${Date.now()}.html`, html)
                  .then((ok) => setFlash(ok ? '📥 HTML сохранён / Share' : '⚠ Не удалось сохранить HTML'))
                  .catch(() => setFlash('⚠ Не удалось сохранить HTML'));
                return;
              }
              const w = window.open('', '_blank');
              if (!w) {
                setFlash('🖨 Всплывающие окна заблокированы');
                return;
              }
              w.document.write(html);
              w.document.close();
              w.print();
            } catch {
              setFlash('🖨 Печать недоступна');
            }
          },
          onRemoveSnapshot: (id: number) => setSnapshots(removeVolumeSnapshot(id)),
        }}
      />

      {/* ── Симулятор ±2 сета (%MRV) по активным группам ── */}
      {analysis && analysis.perMuscle.length > 0 && (
        <div
          data-testid="vol-plusminus-sim"
          style={{
            marginTop: 8,
            padding: 12,
            borderRadius: 12,
            background: 'rgba(59,130,246,0.06)',
            border: '1px solid rgba(59,130,246,0.22)',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd', marginBottom: 6 }}>
            🔮 Симулятор ±2 сета (%MRV до / после)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 6 }}>
            {analysis.perMuscle.slice(0, 6).map((m) => {
              const curPct = m.mrv > 0 ? Math.round((m.currentSets / m.mrv) * 100) : 0;
              const minusPct = m.mrv > 0 ? Math.round((Math.max(0, m.currentSets - 2) / m.mrv) * 100) : 0;
              const plusPct = m.mrv > 0 ? Math.round(((m.currentSets + 2) / m.mrv) * 100) : 0;
              return (
                <div
                  key={m.muscle}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'rgba(24,24,27,0.45)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    fontSize: 10,
                    color: '#fff',
                  }}
                >
                  <div style={{ fontWeight: 800, marginBottom: 2 }}>
                    {m.muscleRu || muscleRu(m.muscle)} · {m.currentSets} сет ({curPct}%)
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <span style={{ color: '#93c5fd' }}>−2: {minusPct}%</span>
                    <span
                      style={{ color: plusPct > 100 ? '#f87171' : '#fbbf24', fontWeight: plusPct > 100 ? 800 : 600 }}
                    >
                      +2: {plusPct}%{plusPct > 100 ? ' ⚠' : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Apply to planner ── */}
      {analysis && (
        <div
          style={{
            marginTop: 8,
            padding: 12,
            borderRadius: 12,
            background: 'rgba(0,230,138,0.06)',
            border: '1px solid rgba(0,230,138,0.2)',
          }}
        >
          <div style={{ fontSize: 10, color: '#fff', marginBottom: 8 }}>
            🔗 Применить к планировщику: целевой объём (MAV) по группам мышц.
          </div>
          <button
            type="button"
            onClick={() => {
              const sets: Record<string, number> = {};
              analysis.perMuscle.forEach((m) => {
                sets[m.muscle] = m.mav;
              });
              applyToPlanner({
                kind: 'volume',
                label:
                  'Объём: ' +
                  Object.entries(sets)
                    .map(([g, s]) => g + '=' + s)
                    .join(', '),
                data: { sets },
              });
            }}
            style={{
              width: '100%',
              padding: 12,
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              background: '#00e68a',
              color: '#000',
              fontWeight: 800,
              fontSize: 13,
              minHeight: 44,
            }}
          >
            🛠 Применить объём к планировщику
          </button>
        </div>
      )}
    </div>
  );
};

export default VolumeOptimizerTab;
