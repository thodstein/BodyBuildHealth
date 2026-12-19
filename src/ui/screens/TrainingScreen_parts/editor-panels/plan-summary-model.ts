/**
 * plan-summary-model.ts — чистая модель сводной таблицы плана для всех
 * направлений ручного планировщика (bb / arm / combat / hybrid / pl custom / pl LMS).
 *
 * Рендер (summary.tsx) не знает о форме UserProgram и не дублирует бизнес-логику:
 *  - BB-подобные тела (bb / arm / combat) маппятся 1:1 как раньше;
 *  - Hybrid: форма 1 (`hybridPlEmbeddedInBbWeeks`) — только `bbWeeks`; форма 2 —
 *    `bbWeeks` + ПЛ-недели `plRef.sourceCycleId`, объединённые по номеру недели
 *    (канон `hybridMergedUserWeeks` из manual-export-pro.engine.ts: `sessions =
 *    [...bb, ...pl]`, фаза/делод из ПЛ-недели, note из bb);
 *  - PL custom (`pl.customWeeks`) — упражнения/подходы/%1RM/RIR из PLWeek;
 *  - PL LMS (`pl.sourceCycleId`) — недели/фазы/делод и подходы через
 *    `expandCycleWeeks` / `lmsCycleToSchedule`; число недель — единый
 *    runtime/CSV/PDF-канон `availableWeeks`: meta.weeks доверяем только в
 *    пределах реально развёрнутой раскладки (как `lmsWeeksAsUserWeeks` в export-pro).
 *
 * Тяжёлые вычисления (lmsCycleToSchedule) выполняются только для выбранной недели:
 * заголовки табов получают метаданные всех недель, сессии — только выбранной.
 */
import type {
  HybridProgramBody,
  PLDay,
  PLExercise,
  PLProgramBody,
  PLWeek,
  Phase,
  UserBlock,
  UserProgram,
  UserSession,
  UserWeek,
} from '../../../../engines/user-program/user-program.types';
import type { SRCycleTemplate } from '../../../../data/lms-cycles/lms-types';
import type { PLScheduledDay } from '../../../../engines/lms/lms-to-pl';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import { expandCycleWeeks, lmsCycleToSchedule, lmsDefaultDayOfWeek } from '../../../../engines/lms/lms-to-pl';
import {
  hybridPlDowBySession,
  hybridPlEmbeddedInBbWeeks,
} from '../../../../engines/manual-constructor/hybrid-export.shared';

export interface SummarySet {
  reps: number | string;
  rir?: number;
  weight?: number;
  /** BB-стиль: доля/число как в UserSet.pctOf1RM (рендерится `${pctOf1RM}%`). */
  pctOf1RM?: number;
  /** PL-стиль: уже отформатированный процент (например «75%» / «72.5%»). */
  pctLabel?: string;
  tempo?: string;
  restSec?: number;
  note?: string;
  /** Сколько подходов кодирует запись (PLSet.sets / LMS set.sets); BB — undefined. */
  setCount?: number;
}

export interface SummaryBlock {
  exerciseName: string;
  muscle?: string;
  role?: string;
  type?: string;
  character?: 'тяж' | 'памп' | 'лёг';
  sets: SummarySet[];
  /** Число подходов блока для «N подх.» в шапке дня. */
  setCount?: number;
  /**
   * Готовая подпись «Схема» для PL-веток (все группы подходов:
   * `[{sets:2,reps:6},{sets:2,reps:6}]` → «2×6 + 2×6»). BB её не задаёт —
   * для BB рендер сохраняет прежнее `${sets.length}×${reps}`.
   */
  schemeLabel?: string;
  tempoSpec?: string;
  rationale?: string;
  note?: string;
  comment?: string;
  repsRange?: UserBlock['repsRange'];
  warmupSetsCount?: number;
  techniques?: string[];
}

export interface SummaryDay {
  title?: string;
  dayOfWeek?: number;
  focus?: string;
  warmup?: string;
  cooldown?: string;
  estimatedMin?: number;
  blocks: SummaryBlock[];
}

export interface SummaryWeek {
  week: number;
  phase: Phase;
  deload: boolean;
  /** Заметка недели (для hybrid — из bb-недели, как в hybridMergedUserWeeks). */
  note?: string;
  /** Сессии заполнены только у выбранной (showWeek) недели. */
  days: SummaryDay[];
}

export interface PlanSummaryModel {
  title: string;
  weeks: SummaryWeek[];
}

/** Понятная подпись для ПЛ-упражнения без имени (как PL_LIFT_LABEL в ProgramEditorView). */
const PL_LIFT_LABEL: Record<string, string> = {
  squat: 'Присед',
  bench: 'Жим',
  dead: 'Тяга',
  accessory: 'Аксессуар',
};

/** %1RM до 2 знаков: 0.725 → «72.5%» (fmtPct из ProgramEditorView). */
function fmtPctLabel(pct: number | undefined): string | undefined {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return undefined;
  return `${Math.round(pct * 10000) / 100}%`;
}

function nonEmpty<T>(items: T[] | null | undefined): T[] | null {
  return Array.isArray(items) && items.length > 0 ? items : null;
}

/** Схема по всем группам подходов: `[{2,6},{2,6}]` → «2×6 + 2×6». */
function schemeLabelOf(sets: Array<{ sets: number; reps: number }>): string {
  if (sets.length === 0) return '0×—';
  return sets.map((s) => `${s.sets}×${s.reps}`).join(' + ');
}

function mapBbBlock(block: UserBlock): SummaryBlock {
  const sets = block.sets ?? [];
  const legacyTechniques = (block as unknown as { techniques?: string[] }).techniques;
  return {
    exerciseName: block.exerciseName,
    muscle: block.muscle,
    role: block.role,
    type: block.type,
    character: block.character,
    sets: sets.map((set) => ({
      reps: set.reps,
      rir: set.rir,
      weight: set.weight,
      pctOf1RM: set.pctOf1RM,
      tempo: set.tempo,
      restSec: set.restSec,
      note: set.note,
    })),
    setCount: sets.length,
    tempoSpec: block.tempoSpec,
    rationale: block.rationale,
    note: block.note,
    comment: block.comment,
    repsRange: block.repsRange,
    warmupSetsCount: block.warmupSets?.length ?? 0,
    techniques: legacyTechniques,
  };
}

function mapBbSession(session: UserSession): SummaryDay {
  return {
    title: session.name,
    dayOfWeek: session.dayOfWeek,
    focus: session.focus,
    warmup: session.warmup,
    cooldown: session.cooldown,
    estimatedMin: session.estimatedMin,
    blocks: (session.blocks ?? []).map(mapBbBlock),
  };
}

/** BB / ARM / COMBAT (и hybrid-недели) — прежнее поведение 1:1. */
function buildBbLikeModel(program: UserProgram, weeks: UserWeek[], showWeek: number): PlanSummaryModel {
  const effective = weeks.find((w) => w.week === showWeek) ?? weeks[0];
  return {
    title: program.meta.title,
    weeks: weeks.map((w) => ({
      week: w.week,
      phase: w.phase,
      deload: !!w.deload,
      note: w.note,
      days: w === effective ? (w.sessions ?? []).map(mapBbSession) : [],
    })),
  };
}

function mapPlExercise(ex: PLExercise): SummaryBlock {
  const sets = ex.sets ?? [];
  const name = (ex.name ?? '').trim() || PL_LIFT_LABEL[ex.lift] || ex.lift || '—';
  return {
    exerciseName: name,
    muscle: ex.muscle,
    note: ex.note,
    sets: sets.map((s) => ({
      reps: s.reps,
      rir: s.rir,
      // Custom PL: как PDF-ветка custom (числовой pct печатается и при 0 → «0%»).
      pctLabel: fmtPctLabel(s.pct),
      setCount: s.sets,
    })),
    setCount: sets.reduce((sum, s) => sum + (Number.isFinite(s.sets) ? s.sets : 0), 0),
    schemeLabel: schemeLabelOf(sets),
  };
}

function mapPlDay(day: PLDay): SummaryDay {
  return {
    title: day.name,
    dayOfWeek: day.dayOfWeek,
    focus: '',
    blocks: (day.exercises ?? []).map(mapPlExercise),
  };
}

/** PL custom (`pl.customWeeks`) — свои недели без валидной LMS-ссылки. */
function buildCustomPlModel(program: UserProgram, pl: PLProgramBody, showWeek: number): PlanSummaryModel | null {
  const customWeeks = nonEmpty(pl.customWeeks);
  if (!customWeeks) return null;
  const hasExercises = customWeeks.some((w) => (w.days ?? []).some((d) => (d.exercises ?? []).length > 0));
  if (!hasExercises) return null;
  const effective = customWeeks.find((w) => w.week === showWeek) ?? customWeeks[0];
  return {
    title: program.meta.title,
    weeks: customWeeks.map((w: PLWeek) => ({
      week: w.week,
      phase: w.phase,
      deload: !!w.deload,
      days: w === effective ? (w.days ?? []).map(mapPlDay) : [],
    })),
  };
}

/**
 * Фаза/делод LMS-недели по авторской разметке цикла — канон
 * `cycleWeekPhaseInfo` из ProgramEditorView.tsx (sourcePhases приоритетнее phases).
 */
function lmsWeekPhase(cycle: SRCycleTemplate, weekNumber: number): { phase: Phase; deload: boolean } {
  const blocks = cycle.meta.sourcePhases?.length ? cycle.meta.sourcePhases : cycle.meta.phases;
  const block = blocks?.find((b) => weekNumber >= b.weekStart && weekNumber <= b.weekEnd);
  const deload = block?.phase === 'deload' || cycle.meta.deloadWeeks?.includes(weekNumber) === true;
  const phase: Phase =
    block?.phase === 'build'
      ? 'intensification'
      : block?.phase === 'peak'
        ? 'peaking'
        : block?.phase === 'deload' || deload
          ? 'deload'
          : cycle.meta.period === 'peak'
            ? 'peaking'
            : 'accumulation';
  return { phase, deload };
}

/** LMS-день (PL LMS и ПЛ-половина hybrid формы 2) → унифицированный день таблицы. */
function mapLmsDay(day: PLScheduledDay, di: number, dowBySession: Record<number, number>): SummaryDay {
  const rawDow = dowBySession[di];
  const validDow = Number.isInteger(rawDow) && rawDow >= 0 && rawDow <= 6;
  return {
    title: day.dowLabel ? `${day.label} (${day.dowLabel})` : day.label,
    dayOfWeek: validDow ? rawDow : lmsDefaultDayOfWeek(di),
    focus: '',
    blocks: (day.exercises ?? []).map((ex) => {
      const sets = ex.sets ?? [];
      return {
        exerciseName: ex.name,
        muscle: ex.muscleGroup,
        sets: sets.map((st) => ({
          reps: st.reps,
          rir: st.rir,
          weight: st.weight > 0 ? st.weight : undefined,
          // LMS: pct=0 — отсутствие процента (как PDF/CSV), не «0%».
          pctLabel: fmtPctLabel(st.pct > 0 ? st.pct : undefined),
          setCount: st.sets,
        })),
        setCount: sets.reduce((sum, st) => sum + (Number.isFinite(st.sets) ? st.sets : 0), 0),
        schemeLabel: schemeLabelOf(sets),
      };
    }),
  };
}

/**
 * Число недель LMS для таблицы — runtime/CSV/PDF-канон `availableWeeks`
 * (program-runtime.ts lmsWeeksCount / manual-export-pro.engine.ts lmsWeeksAsUserWeeks):
 * meta.weeks доверяем только в пределах реально развёрнутой раскладки.
 */
function lmsAvailableTotalWeeks(cycle: SRCycleTemplate, program: UserProgram): number {
  const available = expandCycleWeeks(cycle).length;
  const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  return Math.max(1, Math.min(52, available > 0 ? Math.min(declared, available) : declared));
}

/** PL LMS (`pl.sourceCycleId` найден в каталоге). */
function buildLmsPlModel(
  program: UserProgram,
  pl: PLProgramBody,
  cycle: SRCycleTemplate,
  showWeek: number,
): PlanSummaryModel | null {
  const cycleId = pl.sourceCycleId;
  if (!cycleId) return null;
  const available = expandCycleWeeks(cycle).length;
  const plCycleWeeks = Math.max(1, available || cycle.meta.weeks || 1);
  const totalWeeks = lmsAvailableTotalWeeks(cycle, program);
  const dowBySession: Record<number, number> = {};
  for (const s of pl.schedule ?? []) dowBySession[s.sessionIdx] = s.dayOfWeek;

  // showWeek вне 1..totalWeeks → fallback на первую неделю (как BB-ветка).
  const effectiveWeek = Number.isInteger(showWeek) && showWeek >= 1 && showWeek <= totalWeeks ? showWeek : 1;

  const weeks: SummaryWeek[] = [];
  for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
    const cycleWeek = ((weekNumber - 1) % plCycleWeeks) + 1;
    const { phase, deload } = lmsWeekPhase(cycle, cycleWeek);
    let days: SummaryDay[] = [];
    if (weekNumber === effectiveWeek) {
      const scheduleDays = lmsCycleToSchedule(cycleId, pl.workMax ?? {}, dowBySession, cycleWeek);
      if (scheduleDays.length === 0) return null;
      days = scheduleDays.map((day, di) => mapLmsDay(day, di, dowBySession));
    }
    weeks.push({ week: weekNumber, phase, deload, days });
  }
  return { title: program.meta.title, weeks };
}

/**
 * Hybrid (powerbuilder):
 *  - форма 1 (`hybridPlEmbeddedInBbWeeks`) — только bbWeeks;
 *  - форма 2 — bbWeeks + ПЛ-недели цикла, объединённые по номеру недели
 *    (канон `hybridMergedUserWeeks`: sessions = [...bb.sessions, ...pl.sessions],
 *    phase/deload из ПЛ-недели, note из bb); сессии строятся только для showWeek.
 */
function buildHybridModel(program: UserProgram, hybrid: HybridProgramBody, showWeek: number): PlanSummaryModel | null {
  const bbWeeks = Array.isArray(hybrid.bbWeeks) ? hybrid.bbWeeks : [];
  if (hybridPlEmbeddedInBbWeeks(hybrid)) {
    return bbWeeks.length > 0 ? buildBbLikeModel(program, bbWeeks, showWeek) : null;
  }
  const cycleId = hybrid.plRef?.sourceCycleId;
  const cycle = cycleId ? getCycleById(cycleId) : undefined;
  if (!cycleId || !cycle) {
    return bbWeeks.length > 0 ? buildBbLikeModel(program, bbWeeks, showWeek) : null;
  }
  // weeksOverride не клампим к раскладке (явный выбор пользователя); fallback без
  // override — тот же available-канон, что у LMS (runtime/CSV/PDF).
  const cycleAvailable = expandCycleWeeks(cycle).length;
  const declaredWeeks = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  const fallbackWeeks = cycleAvailable > 0 ? Math.min(declaredWeeks, cycleAvailable) : declaredWeeks;
  const totalWeeks = Math.max(1, Math.min(52, hybrid.weeksOverride ?? fallbackWeeks));
  const wm = hybrid.workMax;
  const plWorkMax = { squat: wm?.squat, bench: wm?.bench, dead: wm?.deadlift };
  const cycleWeeks = Math.max(1, cycleAvailable || cycle.meta.weeks || 1);
  const cycleSessions = cycle.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3;
  const dowForWeek = (weekNumber: number) => hybridPlDowBySession(hybrid, cycleSessions, weekNumber);
  // Как lmsCycleUserWeeks в export-pro: пустая первая неделя цикла → ПЛ-недель нет,
  // остаётся только ББ-часть (или пустое состояние, если нет и её).
  const firstPlDays = lmsCycleToSchedule(cycleId, plWorkMax, dowForWeek(1), 1);
  if (firstPlDays.length === 0) {
    return bbWeeks.length > 0 ? buildBbLikeModel(program, bbWeeks, showWeek) : null;
  }

  const bbByWeek = new Map<number, UserWeek>();
  for (const w of bbWeeks) bbByWeek.set(w.week, w);
  const plWeekNumbers = Array.from({ length: totalWeeks }, (_, i) => i + 1);
  const weekNumbers = [...new Set([...bbByWeek.keys(), ...plWeekNumbers])].sort((a, b) => a - b);
  const effectiveWeek = weekNumbers.includes(showWeek) ? showWeek : weekNumbers[0];

  const weeks: SummaryWeek[] = weekNumbers.map((weekNumber) => {
    const bb = bbByWeek.get(weekNumber);
    const inCycle = weekNumber >= 1 && weekNumber <= totalWeeks;
    const cycleWeek = ((weekNumber - 1) % cycleWeeks) + 1;
    const plPhase = inCycle ? lmsWeekPhase(cycle, cycleWeek) : null;
    const phase: Phase = plPhase ? plPhase.phase : (bb?.phase ?? 'accumulation');
    const deload = plPhase ? plPhase.deload : !!bb?.deload;
    let days: SummaryDay[] = [];
    if (weekNumber === effectiveWeek) {
      const bbDays = (bb?.sessions ?? []).map(mapBbSession);
      let plDays: SummaryDay[] = [];
      if (inCycle) {
        const dow = dowForWeek(weekNumber);
        const scheduleDays = lmsCycleToSchedule(cycleId, plWorkMax, dow, cycleWeek);
        plDays = scheduleDays.map((day, di) => mapLmsDay(day, di, dow));
      }
      days = [...bbDays, ...plDays];
    }
    return { week: weekNumber, phase, deload, note: bb?.note, days };
  });
  return { title: program.meta.title, weeks };
}

/**
 * Собрать модель сводной таблицы для любого направления.
 * Возвращает null, если показывать нечего (нет недель/упражнений/цикла).
 */
export function buildPlanSummaryModel(program: UserProgram, showWeek = 1): PlanSummaryModel | null {
  const bbLikeWeeks = nonEmpty(program.bb?.weeks) ?? nonEmpty(program.arm?.weeks) ?? nonEmpty(program.combat?.weeks);
  if (bbLikeWeeks) return buildBbLikeModel(program, bbLikeWeeks, showWeek);

  if (program.pl) {
    const cycle = program.pl.sourceCycleId ? getCycleById(program.pl.sourceCycleId) : undefined;
    if (cycle) {
      // Валидный LMS-цикл приоритетнее customWeeks (как в PDF-ветке ProgramEditorView).
      const lms = buildLmsPlModel(program, program.pl, cycle, showWeek);
      if (lms) return lms;
    }
    // Свой PL-цикл (или протухший sourceCycleId с валидными customWeeks).
    return buildCustomPlModel(program, program.pl, showWeek);
  }

  if (program.hybrid) return buildHybridModel(program, program.hybrid, showWeek);

  return null;
}
