/**
 * StudioBodyMapStage.tsx — L-V3 «Карта тела: объём / восстановление / без нагрузки».
 *
 * Три режима одной карты (BodyMuscleMap highlights + доступная таблица LedgerTable — источник правды):
 *  1) «Объём» — эффективные сеты/нед по мышцам из строк VolumeHub (volume-canonical:
 *     effectiveVolumeByMuscle = direct + indirect) против MEV/MAV/MRV уровня
 *     (volume-landmarks: getVolumeLandmarks / volumeStatusOf). Нет уровня/ориентира →
 *     честное «нет ориентира» без подсветки.
 *  2) «Восстановление» — окно SRA из volume-sra (sraForMuscle) против давности последней
 *     тренировки мышцы в дневнике (hub-diary: loadHubDiarySessions → he_workout_log_v2;
 *     мышца упражнения — workout-summary: resolveExerciseMeta). В sraForMuscle передаётся
 *     недельная сумма рабочих/тяжёлых сетов за скользящее 7-дневное окно [today−6..today]
 *     (как у потребителя volume-optimizer-pro), а «прошло» считается от последней даты.
 *     Нет истории → «нет данных», нет уровня → «нет ориентира», часы не выдумываются.
 *  3) «Без нагрузки» — канонические мышцы с нулевым недельным объёмом, у которых есть маска
 *     карты, не закрытая нагрузкой (композитные arms/legs не дублируются); подсветка строится
 *     ровно по тем же строкам, что и таблица (один предикат).
 *
 * Новых порогов/чисел здесь нет: MEV/MAV/MRV, статусы и SRA-окна — константы существующих
 * движков (эвристики RP/Israetel), в UI подписаны как «ориентир движка», не медицинская норма.
 * Только представление + вызовы движков; стили — scoped `.tstudio-bodymap-*`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { LedgerTable, Note, SegTextTabs, StageTitle, StatusTag, type LedgerColumn, type SegTabItem } from './StudioKit';
import { BodyMuscleMap } from './BodyMuscleMap';
import {
  BODY_MAP_CANONICAL_MUSCLES,
  BODY_MAP_GROUPS,
  BODY_MAP_LABELS,
  bodyMapGroupsFor,
  type BodyMapGender,
  type BodyMapGroup,
  type BodyMapHighlight,
} from '../../../engines/body-map.engine';
import {
  MUSCLE_COLORS,
  MUSCLE_LABELS,
  VOLUME_STATUS_COLOR,
  VOLUME_STATUS_LABEL,
  resolveExerciseMeta,
  type MuscleKey,
} from '../../../engines/workout-summary.engine';
import { effectiveVolumeByMuscle, type CanonicalRow } from '../../../engines/volume-canonical.engine';
import {
  getVolumeLandmarks,
  normLevel,
  volumeStatusOf,
  type MuscleVolumeLandmarks,
  type VolumeStatus,
} from '../../../engines/volume-landmarks.engine';
import { sraForMuscle } from '../../../engines/volume-sra.engine';
import { loadHubDiarySessions, type HubDiarySession } from '../../../engines/hub-diary.engine';
import { epley1RM } from '../../../engines/e1rm';
import { getProfile } from '../../../core/profile-manager';
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../../core/local-date';
import { ruCount, type RuPluralForms } from '../../../engines/ru-plural';
import './StudioBodyMapStage.css';

/* ── Типы и константы ──────────────────────────────────────────────────── */

export type BodyMapStageMode = 'volume' | 'recovery' | 'untrained';

/** Строка объёма из VolumeHub (ProExerciseRow структурно совместим). */
export interface BodyMapVolumeRow {
  exerciseId: string;
  day?: number;
  sets: number;
  weight?: number;
  rpe?: number;
}

export interface BuildBodyMapStageInput {
  rows?: BodyMapVolumeRow[];
  /** undefined — из профиля (fallback 'intermediate', как в VolumeHub); null/'' — без ориентиров. */
  level?: string | null;
  /** Сессии дневника (v2); undefined — loadHubDiarySessions(). */
  sessions?: HubDiarySession[];
  /** Локальная ISO-дата «сегодня» для SRA; по умолчанию localIsoDate(). */
  today?: string;
}

export type BodyMapVolumeState = VolumeStatus | 'no_landmark' | 'no_load';
export type BodyMapRecoveryState = 'recovering' | 'recovered' | 'no_data' | 'no_landmark';
export type BodyMapTone = 'neutral' | 'ok' | 'warn' | 'danger';

export interface BodyMapStageRow {
  muscle: MuscleKey;
  label: string;
  groups: BodyMapGroup[];
  /** arms/legs — композитные ключи: на карте несколько масок, в дневнике — только собственные упражнения. */
  composite: boolean;
  directSets: number;
  secondarySets: number;
  effectiveSets: number;
  hasLoad: boolean;
  landmarks: MuscleVolumeLandmarks | null;
  volumeState: BodyMapVolumeState;
  volumeLabel: string;
  volumeTone: BodyMapTone;
  /** 1..100 — эффективные сеты/нед к MRV уровня; null — нет ориентира или нагрузки. */
  intensity: number | null;
  /** Есть ли записи дневника по мышце (последняя дата ≤ сегодня). */
  hasHistory: boolean;
  lastTrainedDate: string | null;
  daysSinceLast: number | null;
  elapsedHours: number | null;
  /** Рабочие и тяжёлые сеты за 7-дневное окно [today−6..today] — вход sraForMuscle. */
  weeklySets: number;
  weeklyHeavySets: number;
  sraHours: number | null;
  recoveryState: BodyMapRecoveryState;
  recoveryLabel: string;
  recoveryTone: BodyMapTone;
}

export interface BodyMapStageData {
  rows: BodyMapStageRow[];
  level: string | null;
  today: string;
  hasVolumeData: boolean;
  hasDiaryHistory: boolean;
  /** Группы масок, закрытые недельной нагрузкой (для режима «Без нагрузки»). */
  coveredGroups: BodyMapGroup[];
}

export interface StudioBodyMapStageProps {
  rows?: BodyMapVolumeRow[];
  level?: string | null;
  gender?: BodyMapGender;
  sessions?: HubDiarySession[];
  today?: string;
  className?: string;
}

const MAP_MUSCLES: readonly MuscleKey[] = BODY_MAP_CANONICAL_MUSCLES;
const CANONICAL_SET = new Set<string>(MAP_MUSCLES);

/** Композитные канонические ключи (несколько масок карты; в дневнике — только свои упражнения). */
const COMPOSITES = new Set<string>(['arms', 'legs']);

/** Порог «тяжёлого» сета ≥85% 1RM — как в volume-optimizer-pro / volume-sra (CNS-цена). */
const HEAVY_1RM_SHARE = 0.85;
/** Приглушённая подсветка восстановившихся мышц в режиме SRA (display-интенсивность). */
const RECOVERED_INTENSITY = 35;
/** Подсветка мышц без недельной нагрузки (display-интенсивность). */
const UNTRAINED_INTENSITY = 70;
/** Скользящее окно недельной суммы подходов для sraForMuscle: [today−6..today]. */
const SRA_WINDOW_DAYS = 7;
/** Приоритет состояния при слиянии масок в SRA: «ещё восстанавливается» важнее «восстановилась». */
const RECOVERY_RANK: Record<'recovering' | 'recovered', number> = { recovering: 2, recovered: 1 };

const LEVEL_LABEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'продвинутый+ (PED)',
};

const VOLUME_STATE_META: Record<BodyMapVolumeState, { label: string; tone: BodyMapTone }> = {
  below_mev: { label: VOLUME_STATUS_LABEL.below_mev, tone: 'warn' },
  optimal: { label: VOLUME_STATUS_LABEL.optimal, tone: 'ok' },
  approaching_mrv: { label: VOLUME_STATUS_LABEL.approaching_mrv, tone: 'warn' },
  exceeding_mrv: { label: VOLUME_STATUS_LABEL.exceeding_mrv, tone: 'danger' },
  no_landmark: { label: 'нет ориентира', tone: 'neutral' },
  no_load: { label: 'без нагрузки', tone: 'neutral' },
};

const RECOVERY_STATE_META: Record<BodyMapRecoveryState, { label: string; tone: BodyMapTone }> = {
  recovering: { label: 'ещё восстанавливается', tone: 'warn' },
  recovered: { label: 'восстановилась', tone: 'ok' },
  no_data: { label: 'нет данных', tone: 'neutral' },
  no_landmark: { label: 'нет ориентира', tone: 'neutral' },
};

const MODE_ITEMS: SegTabItem<BodyMapStageMode>[] = [
  { id: 'volume', label: 'Объём' },
  { id: 'recovery', label: 'Восстановление' },
  { id: 'untrained', label: 'Без нагрузки' },
];

const MODE_HINT: Record<BodyMapStageMode, string> = {
  volume:
    'Цвет и насыщенность — эффективные сеты за неделю к MRV уровня (ориентир движка volume-landmarks). Строки — из таблицы объёма.',
  recovery:
    'SRA-окно (часы) движка volume-sra считается по рабочим и тяжёлым сетам за 7 дней и сравнивается с давностью последней тренировки из дневника.',
  untrained: 'Мышцы без недельного объёма: 0 эффективных сетов и есть маска карты, не закрытая нагрузкой.',
};

const TABLE_ARIA: Record<BodyMapStageMode, string> = {
  volume: 'Карта тела: объём по мышцам',
  recovery: 'Карта тела: восстановление (SRA)',
  untrained: 'Карта тела: мышцы без нагрузки',
};

const EMPTY_NOTE = 'Нет данных о нагрузке — карта появится после первых тренировок в дневнике';
const EMPTY_NOTE_UNTRAINED = 'Нет данных о нагрузке за неделю — карта появится после первых тренировок в дневнике';

const RU_MUSCLES: RuPluralForms = ['мышца', 'мышцы', 'мышц'];

/* ── Помощники форматирования/расчётов ─────────────────────────────────── */

function fmtNum(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const rounded = Math.round(v * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded).replace('.', ',');
}

function nonNeg(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function landmarkText(row: Pick<BodyMapStageRow, 'landmarks'>): string {
  return row.landmarks ? `${row.landmarks.mev} / ${row.landmarks.mav} / ${row.landmarks.mrv}` : 'нет ориентира';
}

function levelLabelRu(level: string | null): string {
  if (!level) return 'не задан (нет ориентира)';
  const norm = normLevel(level);
  return LEVEL_LABEL_RU[norm] || norm;
}

function resolveProfileLevel(levelProp: string | null | undefined): string | null {
  if (levelProp === null) return null;
  if (typeof levelProp === 'string') {
    const trimmed = levelProp.trim();
    return trimmed ? trimmed : null;
  }
  try {
    const raw = String((getProfile() as any)?.settings?.training?.level ?? '').trim();
    return raw || 'intermediate';
  } catch {
    return 'intermediate';
  }
}

function resolveGender(genderProp?: BodyMapGender): BodyMapGender {
  if (genderProp === 'male' || genderProp === 'female') return genderProp;
  try {
    const sex = (getProfile() as any)?.settings?.personal?.sex;
    return sex === 'female' ? 'female' : 'male';
  } catch {
    return 'male';
  }
}

/** Разница календарных дат в сутках (локальный календарь, без UTC-ловушек). */
function daysBetweenIso(fromIso: string, toIso: string): number | null {
  if (!isIsoDate(fromIso) || !isIsoDate(toIso)) return null;
  const from = parseLocalIsoDate(fromIso);
  const to = parseLocalIsoDate(toIso);
  if (!from || !to) return null;
  const utcFrom = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const utcTo = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((utcTo - utcFrom) / 86400000);
}

/** Сет «тяжёлый» по порогу движка ≥85% 1RM (Epley, engines/e1rm.ts). */
function isHeavySet(set: { weight?: number; weightKg?: number; reps?: number } | null | undefined): boolean {
  if (!set) return false;
  const weight = Number(set.weightKg ?? set.weight ?? 0);
  const reps = Number(set.reps ?? 0);
  if (!(weight > 0) || !(reps > 0)) return false;
  const oneRM = epley1RM(weight, reps);
  return oneRM > 0 && weight / oneRM >= HEAVY_1RM_SHARE;
}

/* ── Модель данных (чистые функции, тестируются без DOM) ───────────────── */

export type BodyMapVolumeBaseRow = Omit<
  BodyMapStageRow,
  | 'hasHistory'
  | 'lastTrainedDate'
  | 'daysSinceLast'
  | 'elapsedHours'
  | 'weeklySets'
  | 'weeklyHeavySets'
  | 'sraHours'
  | 'recoveryState'
  | 'recoveryLabel'
  | 'recoveryTone'
>;

export interface BodyMapVolumeBase {
  rows: BodyMapVolumeBaseRow[];
  level: string | null;
  coveredGroups: BodyMapGroup[];
  hasVolumeData: boolean;
}

/** Объёмная часть строк (не зависит от дневника): effectiveVolumeByMuscle + MEV/MAV/MRV уровня. */
export function buildBodyMapVolumeBase(rowsIn?: BodyMapVolumeRow[], levelProp?: string | null): BodyMapVolumeBase {
  const level = resolveProfileLevel(levelProp);
  const rows = Array.isArray(rowsIn) ? rowsIn : [];
  const canonicalRows: CanonicalRow[] = rows
    .filter((r) => r && typeof r.exerciseId === 'string')
    .map((r) => ({ exerciseId: r.exerciseId, day: Number(r.day) || 1, sets: nonNeg(r.sets) }));

  let ev = { direct: {}, indirect: {}, effective: {} } as ReturnType<typeof effectiveVolumeByMuscle>;
  try {
    ev = effectiveVolumeByMuscle(canonicalRows);
  } catch {
    ev = { direct: {}, indirect: {}, effective: {} };
  }

  const order = new Map<MuscleKey, number>(MAP_MUSCLES.map((m, i) => [m, i]));
  const baseRows: BodyMapVolumeBaseRow[] = MAP_MUSCLES.map((muscle) => {
    const directSets = round2(nonNeg(ev.direct[muscle]));
    const secondarySets = round2(nonNeg(ev.indirect[muscle]));
    const effectiveSets = round2(nonNeg(ev.effective[muscle]));
    const hasLoad = effectiveSets > 0;
    const landmarks = level ? getVolumeLandmarks(level, muscle) : null;
    const volumeState: BodyMapVolumeState = !hasLoad
      ? 'no_load'
      : !landmarks
        ? 'no_landmark'
        : volumeStatusOf(effectiveSets, landmarks);
    const intensity =
      hasLoad && landmarks && landmarks.mrv > 0
        ? Math.max(1, Math.min(100, Math.round((effectiveSets / landmarks.mrv) * 100)))
        : null;
    const vMeta = VOLUME_STATE_META[volumeState];
    return {
      muscle,
      label: MUSCLE_LABELS[muscle] || String(muscle),
      groups: bodyMapGroupsFor(muscle),
      composite: COMPOSITES.has(muscle),
      directSets,
      secondarySets,
      effectiveSets,
      hasLoad,
      landmarks,
      volumeState,
      volumeLabel: vMeta.label,
      volumeTone: vMeta.tone,
      intensity,
    };
  });

  baseRows.sort((a, b) => {
    if (a.hasLoad !== b.hasLoad) return a.hasLoad ? -1 : 1;
    if (b.effectiveSets !== a.effectiveSets) return b.effectiveSets - a.effectiveSets;
    return (order.get(a.muscle) ?? 0) - (order.get(b.muscle) ?? 0);
  });

  const coveredSet = new Set<BodyMapGroup>();
  for (const row of baseRows) {
    if (!row.hasLoad) continue;
    for (const g of row.groups) coveredSet.add(g);
  }
  const coveredGroups = BODY_MAP_GROUPS.filter((g) => coveredSet.has(g));

  return {
    rows: baseRows,
    level,
    coveredGroups,
    hasVolumeData: baseRows.some((r) => r.hasLoad),
  };
}

export type DiaryDay = { sets: number; heavy: number };
export type BodyMapDiaryMap = Map<MuscleKey, Map<string, DiaryDay>>;

/**
 * Рабочие и тяжёлые сеты по датам сессий дневника.
 * Каждое упражнение относится ТОЛЬКО к своей канонической мышце (resolveExerciseMeta):
 * композитные arms/legs не раскладываются на дочерние и не суммируют их обратно —
 * двойного счёта нет, композит видит только собственные упражнения.
 */
export function collectDiaryByMuscle(sessions: HubDiarySession[] | null | undefined): BodyMapDiaryMap {
  const out: BodyMapDiaryMap = new Map();
  const add = (muscle: MuscleKey, date: string, sets: number, heavy: number) => {
    let byDate = out.get(muscle);
    if (!byDate) {
      byDate = new Map<string, DiaryDay>();
      out.set(muscle, byDate);
    }
    const prev = byDate.get(date) || { sets: 0, heavy: 0 };
    byDate.set(date, { sets: prev.sets + sets, heavy: prev.heavy + heavy });
  };

  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session) continue;
    const date = String(session.date || '').slice(0, 10);
    if (!isIsoDate(date)) continue;
    for (const ex of Array.isArray(session.exercises) ? session.exercises : []) {
      if (!ex) continue;
      const meta = resolveExerciseMeta({
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        muscleGroup: ex.muscleGroup,
      });
      if (!CANONICAL_SET.has(meta.muscle)) continue;
      let sets = 0;
      let heavy = 0;
      for (const s of Array.isArray(ex.sets) ? ex.sets : []) {
        if (!s || s.isWarmup) continue;
        sets += 1;
        if (isHeavySet(s)) heavy += 1;
      }
      if (sets <= 0) continue;
      add(meta.muscle, date, sets, heavy);
    }
  }
  return out;
}

/** Слияние объёмной части и дневника: SRA по недельной сумме за 7 дней + давность последней даты. */
export function mergeBodyMapStageData(
  base: BodyMapVolumeBase,
  diary: BodyMapDiaryMap,
  todayInput?: string,
): BodyMapStageData {
  const today = todayInput && isIsoDate(todayInput) ? todayInput : localIsoDate();
  const windowStart = shiftIsoDate(today, -(SRA_WINDOW_DAYS - 1));
  const level = base.level;

  const rows: BodyMapStageRow[] = base.rows.map((r) => {
    const byDate = diary.get(r.muscle);
    let lastTrainedDate: string | null = null;
    let weeklySets = 0;
    let weeklyHeavySets = 0;
    if (byDate) {
      for (const [date, day] of byDate) {
        if (date > today) continue;
        if (!lastTrainedDate || date > lastTrainedDate) lastTrainedDate = date;
        if (date >= windowStart) {
          weeklySets += day.sets;
          weeklyHeavySets += day.heavy;
        }
      }
    }
    const hasHistory = lastTrainedDate != null;
    const days = lastTrainedDate ? daysBetweenIso(lastTrainedDate, today) : null;
    const daysSinceLast = days != null ? Math.max(0, days) : null;
    const elapsedHours = daysSinceLast != null ? daysSinceLast * 24 : null;

    // level === null — явный режим «нет ориентира»: SRA не подменяем intermediate-фолбэком.
    const sraHours =
      level && hasHistory ? sraForMuscle(r.muscle, level, weeklySets, weeklyHeavySets).recoveryHours : null;
    let recoveryState: BodyMapRecoveryState;
    if (!level) recoveryState = 'no_landmark';
    else if (!hasHistory || sraHours == null || elapsedHours == null) recoveryState = 'no_data';
    else recoveryState = elapsedHours < sraHours ? 'recovering' : 'recovered';
    const rMeta = RECOVERY_STATE_META[recoveryState];

    return {
      ...r,
      hasHistory,
      lastTrainedDate,
      daysSinceLast,
      elapsedHours,
      weeklySets,
      weeklyHeavySets,
      sraHours,
      recoveryState,
      recoveryLabel: rMeta.label,
      recoveryTone: rMeta.tone,
    };
  });

  return {
    rows,
    level,
    today,
    hasVolumeData: base.hasVolumeData,
    hasDiaryHistory: rows.some((r) => r.hasHistory),
    coveredGroups: base.coveredGroups,
  };
}

/** Полный расчёт (pure): объём + дневник. В компоненте части мемоизируются раздельно. */
export function buildBodyMapStageData(input: BuildBodyMapStageInput = {}): BodyMapStageData {
  const base = buildBodyMapVolumeBase(input.rows, input.level);
  const diary = collectDiaryByMuscle(input.sessions ?? loadHubDiarySessions());
  return mergeBodyMapStageData(base, diary, input.today);
}

/**
 * Строки режима «Без нагрузки»: нулевой объём и есть маска, не закрытая нагрузкой.
 * Тот же предикат использует подсветка карты (см. buildBodyMapHighlightsForMode):
 * строка в таблице ⇔ её незакрытые маски подсвечены; композиты не дублируются.
 */
export function untrainedMuscles(data: BodyMapStageData): BodyMapStageRow[] {
  const covered = new Set<BodyMapGroup>(data.coveredGroups);
  return data.rows.filter((r) => !r.composite && !r.hasLoad && r.groups.some((g) => !covered.has(g)));
}

/** Строки режима «Восстановление»: все некомпозитные мышцы + композиты с собственными записями. */
export function recoveryMuscles(data: BodyMapStageData): BodyMapStageRow[] {
  return data.rows.filter((r) => !r.composite || r.hasHistory);
}

/**
 * Подсветка карты (BodyMuscleMap.highlights) по режиму. Интенсивность 1..100:
 *  • «Объём» — та же нормировка, что buildBodyMapHighlights (body-map.engine.ts):
 *    round(эффективные сеты/нед / MRV уровня * 100), клип 1..100; цвет MUSCLE_COLORS.
 *  • «Восстановление» — «ещё восстанавливается»: доля не прошедшего SRA-окна
 *    (1 − прошло/окно) * 100, цвет VOLUME_STATUS_COLOR.approaching_mrv; «восстановилась» —
 *    RECOVERED_INTENSITY, цвет VOLUME_STATUS_COLOR.optimal. При конфликте масок (back/traps
 *    → upper_back) recovering всегда важнее recovered; max — только внутри одного состояния.
 *  • «Без нагрузки» — ровно строки untrainedMuscles: их маски, не закрытые нагрузкой
 *    (r.groups.filter(g => !covered)), цвет VOLUME_STATUS_COLOR.below_mev.
 */
export function buildBodyMapHighlightsForMode(
  mode: BodyMapStageMode,
  rows: BodyMapStageRow[],
  coveredGroups: readonly BodyMapGroup[] = [],
): BodyMapHighlight[] {
  const merged = new Map<BodyMapGroup, BodyMapHighlight & { rank: number }>();
  const push = (groups: readonly BodyMapGroup[], intensity: number, color: string, rank = 0) => {
    if (!groups.length || !Number.isFinite(intensity) || intensity <= 0) return;
    const clamped = Math.max(1, Math.min(100, Math.round(intensity)));
    for (const group of groups) {
      const prev = merged.get(group);
      if (!prev || rank > prev.rank || (rank === prev.rank && clamped > prev.intensity)) {
        merged.set(group, { group, intensity: clamped, color, rank });
      }
    }
  };

  if (mode === 'volume') {
    for (const r of rows) {
      if (!r.hasLoad || r.intensity == null) continue;
      push(r.groups, r.intensity, MUSCLE_COLORS[r.muscle] || MUSCLE_COLORS.other);
    }
  } else if (mode === 'recovery') {
    for (const r of rows) {
      if (r.recoveryState !== 'recovering' && r.recoveryState !== 'recovered') continue;
      if (r.sraHours == null || r.elapsedHours == null) continue;
      if (r.recoveryState === 'recovering') {
        const remaining = r.sraHours > 0 ? (1 - r.elapsedHours / r.sraHours) * 100 : 100;
        push(r.groups, remaining, VOLUME_STATUS_COLOR.approaching_mrv, RECOVERY_RANK.recovering);
      } else {
        push(r.groups, RECOVERED_INTENSITY, VOLUME_STATUS_COLOR.optimal, RECOVERY_RANK.recovered);
      }
    }
  } else {
    const covered = new Set<BodyMapGroup>(coveredGroups);
    for (const r of rows) {
      if (r.composite || r.hasLoad) continue;
      const groups = r.groups.filter((g) => !covered.has(g));
      push(groups, UNTRAINED_INTENSITY, VOLUME_STATUS_COLOR.below_mev);
    }
  }

  return BODY_MAP_GROUPS.filter((g) => merged.has(g)).map((g) => {
    const { group, intensity, color } = merged.get(g)!;
    return { group, intensity, color };
  });
}

/* ── Детали выбранной мышцы ────────────────────────────────────────────── */

const MuscleDetail: React.FC<{ row: BodyMapStageRow; onClose: () => void }> = ({ row, onClose }) => {
  // Для композитной группы (arms/legs) без собственных упражнений дневника SRA не считаем
  // из дочерних мышц — честно скрываем блок SRA/восстановления.
  const hideSra = row.composite && !row.hasHistory;
  const sraText =
    row.recoveryState === 'no_landmark'
      ? 'нет ориентира'
      : row.sraHours != null
        ? `${fmtNum(row.sraHours)} ч`
        : 'нет данных';
  return (
    <div className="tstudio-bodymap-detail" role="region" aria-label={`Детали мышцы: ${row.label}`} aria-live="polite">
      <div className="tstudio-bodymap-detail-head">
        <h3 className="tstudio-bodymap-detail-title">{row.label}</h3>
        <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onClose}>
          Скрыть
        </button>
      </div>
      <div className="tstudio-kv">
        <span className="tstudio-kv-k">Эффективные сеты/нед</span>
        <span className="tstudio-kv-v">{fmtNum(row.effectiveSets)}</span>
      </div>
      <div className="tstudio-kv">
        <span className="tstudio-kv-k">Прямые / вторичные</span>
        <span className="tstudio-kv-v">
          {fmtNum(row.directSets)} / {fmtNum(row.secondarySets)}
        </span>
      </div>
      <div className="tstudio-kv">
        <span className="tstudio-kv-k">MEV / MAV / MRV</span>
        <span className="tstudio-kv-v">{landmarkText(row)}</span>
      </div>
      <div className="tstudio-kv">
        <span className="tstudio-kv-k">Состояние объёма</span>
        <span className="tstudio-kv-v">
          <StatusTag tone={row.volumeTone}>{row.volumeLabel}</StatusTag>
        </span>
      </div>
      <div className="tstudio-kv">
        <span className="tstudio-kv-k">Последняя тренировка</span>
        <span className="tstudio-kv-v">
          {row.lastTrainedDate
            ? `${row.lastTrainedDate}${row.daysSinceLast != null ? ` · ${row.daysSinceLast} дн. назад` : ''}`
            : 'нет данных'}
        </span>
      </div>
      {hideSra ? (
        <p className="tstudio-small tstudio-muted tstudio-bodymap-detail-groups">
          SRA композитной группы считается только по собственным упражнениям дневника (без суммирования дочерних мышц).
        </p>
      ) : (
        <>
          {row.hasHistory ? (
            <div className="tstudio-kv">
              <span className="tstudio-kv-k">Сеты за 7 дн. (SRA)</span>
              <span className="tstudio-kv-v">
                {fmtNum(row.weeklySets)} · тяжёлых {row.weeklyHeavySets}
              </span>
            </div>
          ) : null}
          <div className="tstudio-kv">
            <span className="tstudio-kv-k">SRA-ориентир</span>
            <span className="tstudio-kv-v">{sraText}</span>
          </div>
          <div className="tstudio-kv">
            <span className="tstudio-kv-k">Восстановление</span>
            <span className="tstudio-kv-v">
              <StatusTag tone={row.recoveryTone}>{row.recoveryLabel}</StatusTag>
            </span>
          </div>
        </>
      )}
      <p className="tstudio-small tstudio-muted tstudio-bodymap-detail-groups">
        Группы карты: {row.groups.map((g) => BODY_MAP_LABELS[g]).join(', ') || '—'}
      </p>
    </div>
  );
};

/* ── Компонент ─────────────────────────────────────────────────────────── */

export const StudioBodyMapStage: React.FC<StudioBodyMapStageProps> = ({
  rows,
  level,
  gender,
  sessions,
  today,
  className,
}) => {
  const [mode, setMode] = useState<BodyMapStageMode>('volume');
  const [selected, setSelected] = useState<MuscleKey | null>(null);
  const [tick, setTick] = useState(0);

  // Свежесть дневника без ремаунта: storage (другая вкладка/импорт) и возврат фокуса.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setTick((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'he_workout_log_v2' || e.key === 'he_volume_hub_rows_v1') bump();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', bump);
    };
  }, []);

  // Раздельные мемо: объём зависит от строк/уровня, дневник — от сессий/тика.
  const volumeBase = useMemo(() => buildBodyMapVolumeBase(rows, level), [rows, level]);
  const diary = useMemo(() => collectDiaryByMuscle(sessions ?? loadHubDiarySessions()), [sessions, tick]);
  const data = useMemo(() => mergeBodyMapStageData(volumeBase, diary, today), [volumeBase, diary, today]);
  const resolvedGender = useMemo(() => resolveGender(gender), [gender]);

  const highlights = useMemo(() => buildBodyMapHighlightsForMode(mode, data.rows, data.coveredGroups), [mode, data]);

  const modeRows = useMemo(() => {
    if (mode === 'volume') return data.rows.filter((r) => r.hasLoad);
    if (mode === 'recovery') return recoveryMuscles(data);
    return untrainedMuscles(data);
  }, [mode, data]);

  // Выбор живёт в пределах текущего режима: при смене режима сбрасывается.
  const selectedRow = useMemo(
    () => (selected ? modeRows.find((r) => r.muscle === selected) || null : null),
    [selected, modeRows],
  );

  const handleModeChange = (next: BodyMapStageMode) => {
    setMode(next);
    setSelected(null);
  };

  const empty =
    mode === 'untrained' ? !data.hasVolumeData : mode === 'volume' ? !data.hasVolumeData : !data.hasDiaryHistory;
  const emptyText = mode === 'untrained' ? EMPTY_NOTE_UNTRAINED : EMPTY_NOTE;
  const showMap = highlights.length > 0;

  const summary = useMemo(() => {
    if (mode === 'volume') {
      return `С нагрузкой: ${ruCount(modeRows.length, RU_MUSCLES)} из ${data.rows.length} · ориентир: ${levelLabelRu(
        data.level,
      )}`;
    }
    if (mode === 'recovery') {
      if (!data.level) return 'Уровень не задан — SRA-ориентир не рассчитывается (нет ориентира)';
      const recovering = modeRows.filter((r) => r.recoveryState === 'recovering').length;
      const recovered = modeRows.filter((r) => r.recoveryState === 'recovered').length;
      return `Ещё восстанавливаются: ${recovering} · Восстановились: ${recovered} · Нет данных: ${
        modeRows.length - recovering - recovered
      }`;
    }
    const granular = data.rows.filter((r) => !r.composite).length;
    return `Без нагрузки: ${ruCount(modeRows.length, RU_MUSCLES)} из ${granular}`;
  }, [mode, modeRows, data]);

  const columns = useMemo<LedgerColumn<BodyMapStageRow>[]>(() => {
    const muscleCol: LedgerColumn<BodyMapStageRow> = {
      key: 'muscle',
      label: 'Мышца',
      render: (r) => <span className="tstudio-bodymap-muscle">{r.label}</span>,
    };
    const setsCol: LedgerColumn<BodyMapStageRow> = {
      key: 'sets',
      label: 'Сеты/нед',
      align: 'right',
      render: (r) => <span className="tstudio-bodymap-num">{fmtNum(r.effectiveSets)}</span>,
    };
    const landmarksCol: LedgerColumn<BodyMapStageRow> = {
      key: 'landmarks',
      label: 'MEV / MAV / MRV',
      render: (r) => <span className="tstudio-bodymap-lm">{landmarkText(r)}</span>,
    };
    if (mode === 'volume') {
      return [
        muscleCol,
        setsCol,
        landmarksCol,
        {
          key: 'state',
          label: 'Состояние',
          render: (r) => <StatusTag tone={r.volumeTone}>{r.volumeLabel}</StatusTag>,
        },
      ];
    }
    if (mode === 'recovery') {
      return [
        muscleCol,
        {
          key: 'last',
          label: 'Последняя тренировка',
          render: (r) => (
            <span className="tstudio-bodymap-lm">
              {r.lastTrainedDate
                ? `${r.lastTrainedDate}${r.daysSinceLast != null ? ` · ${r.daysSinceLast} дн.` : ''}`
                : 'нет данных'}
            </span>
          ),
        },
        {
          key: 'sra',
          label: 'SRA, ч',
          align: 'right',
          render: (r) => (
            <span className="tstudio-bodymap-num">
              {r.sraHours != null ? fmtNum(r.sraHours) : r.recoveryState === 'no_landmark' ? 'нет ориентира' : '—'}
            </span>
          ),
        },
        {
          key: 'state',
          label: 'Восстановление',
          render: (r) => <StatusTag tone={r.recoveryTone}>{r.recoveryLabel}</StatusTag>,
        },
      ];
    }
    return [
      muscleCol,
      setsCol,
      landmarksCol,
      {
        key: 'state',
        label: 'Состояние',
        render: () => <StatusTag tone="neutral">без нагрузки</StatusTag>,
      },
    ];
  }, [mode]);

  return (
    <section
      className={`tstudio-volume-card tstudio-bodymap ${className || ''}`.trim()}
      aria-label="Карта тела"
      data-bodymap-mode={mode}
    >
      <StageTitle
        title="Карта тела"
        hint="Объём по мышцам, восстановление SRA и мышцы без нагрузки — на модели тела и в таблице."
      />
      <SegTextTabs
        ariaLabel="Режим карты тела"
        items={MODE_ITEMS}
        value={mode}
        onChange={handleModeChange}
        className="tstudio-bodymap-tabs"
      />
      <div
        className="tstudio-bodymap-panel"
        role="tabpanel"
        aria-label={`${MODE_ITEMS.find((m) => m.id === mode)?.label}: данные карты тела`}
      >
        {empty ? (
          <Note>{emptyText}</Note>
        ) : (
          <>
            <p className="tstudio-small tstudio-muted tstudio-bodymap-hint">{MODE_HINT[mode]}</p>
            <p className="tstudio-small tstudio-bodymap-summary" aria-live="polite">
              {summary}
            </p>
            {mode === 'recovery' ? (
              <p className="tstudio-small tstudio-muted tstudio-bodymap-granularity">
                SRA по дате без времени — ориентир: полные сутки с даты тренировки (дневник не хранит время сессии).
              </p>
            ) : null}
            <div className="tstudio-bodymap-grid" data-has-map={showMap ? 'true' : 'false'}>
              {showMap ? (
                <div className="tstudio-bodymap-map">
                  <BodyMuscleMap
                    highlights={highlights}
                    gender={resolvedGender}
                    level={data.level ?? undefined}
                    weeks={1}
                  />
                </div>
              ) : null}
              <div className="tstudio-bodymap-main">
                {mode === 'volume' && !data.level ? (
                  <Note tone="warn">
                    Ориентиры MEV/MAV/MRV не заданы — подсветка карты и статусы объёма показывают «нет ориентира».
                  </Note>
                ) : null}
                {mode === 'recovery' && !data.level ? (
                  <Note tone="warn">
                    Уровень не задан — SRA-ориентир и статус восстановления показывают «нет ориентира».
                  </Note>
                ) : null}
                <div className="tstudio-bodymap-table">
                  <LedgerTable
                    ariaLabel={TABLE_ARIA[mode]}
                    className="tstudio-bodymap-ledger"
                    columns={columns}
                    rows={modeRows}
                    rowKey={(r) => r.muscle}
                    activeKey={selectedRow ? selectedRow.muscle : undefined}
                    onRowClick={(r) => setSelected((prev) => (prev === r.muscle ? null : r.muscle))}
                    empty="Мышц без нагрузки нет — все группы получают недельный объём."
                  />
                </div>
                {selectedRow ? <MuscleDetail row={selectedRow} onClose={() => setSelected(null)} /> : null}
                <Note source="volume-landmarks (RP/Israetel, эвристика) · volume-sra (RP coaching data) · volume-canonical">
                  MEV/MAV/MRV и SRA-окна — ориентиры движка, не медицинская норма.
                </Note>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export default StudioBodyMapStage;
