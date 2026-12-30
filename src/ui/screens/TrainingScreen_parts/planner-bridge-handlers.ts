/**
 * planner-bridge-handlers.ts — P0-3: dispatch table for applyBridgePayload.
 *
 * Each handler is a standalone function that processes one PlannerApplyKind.
 * Extracted from ProgramEditorView.tsx to eliminate the 14-branch if/else chain.
 */
import type { PlannerApply } from './planner-bridge';
import type {
  UserProgram,
  UserWeek,
  UserBlock,
  PLProgramBody,
  PLExercise,
  PLSet,
} from '../../../engines/user-program/user-program.types';
import { newId } from '../../../engines/user-program/user-program.types';
import type { TrainingProfile } from './training-profile';
import { loadTrainingProfile, saveTrainingProfile } from './training-profile';
import { cloneFromCycle, cloneFromLibrary, createBlank } from '../../../engines/user-program/program-store';
import { cycleTemplateToFullProgram } from '../../../engines/bb/cycle-to-plan';
import {
  designerToUserWeeks,
  applyDesignPhasesToWeeks,
  linkDesignToProgram,
} from '../../../engines/periodization/designer-to-program';
import { macrocycleToBBProgram } from '../../../engines/lms/macrocycle-to-bb';
import type { MacrocycleDesign } from '../../../engines/periodization-designer.engine';
import type { Macrocycle } from '../../../engines/lms/macrocycle.engine';
import { DESIGNER_PHASE_VISUAL } from './phase-visual-tokens';
import { clampRir } from '../../../engines/bb/bb-utils';
import { copyOrShareText } from '../../../core/apk-share';
import { isIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { diagnoseWeakPoint, type Lift, type WeakPoint } from '../../../engines/lms/weakpoint-pl';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { importProgramIntoAnnualBlock } from '../../../engines/annual-training/block-builders.engine';
import type { AnnualTrainingPlan } from '../../../engines/annual-training/annual-training.types';
import {
  loadAnnualTrainingPlan,
  saveAnnualTrainingPlan,
} from '../../../engines/annual-training/annual-training-storage';
import { loadCardioCycles, loadActiveCardioCycle, cardioToNutritionPayload } from '../../../engines/lms/cardio.engine';
import { loadCardioLog } from '../../../engines/lms/cardio-diary.engine';
import { publishCardioKcalContract } from '../../../engines/lms/cardio-nutrition-contract.engine';
import { parseTempoCanon } from '../../../engines/tempo-canon.engine';
import { normMuscle } from '../../../engines/volume-landmarks.engine';
import { ruAdjCount, ruCount, RU_ADJ_WORKING, RU_BLOCKS, RU_SETS } from '../../../engines/ru-plural';

export interface BridgeCtx {
  program: UserProgram;
  dir: string;
  update: (patch: Partial<UserProgram>) => void;
  onChange: (p: UserProgram) => void;
  /** Тип необязательный: провайдеры с `(m: string) => void` остаются совместимы, а отказы
   *  («ничего не применено») могут уйти с явным уровнем warning, а не только символом в тексте. */
  showToast: (m: string, kind?: 'info' | 'success' | 'warning') => void;
  tprofile: TrainingProfile;
  recovery?: {
    bodyFat?: number;
    leanMass?: number;
    hrvMs?: number;
    sleepHours?: number;
    stressLevel?: number;
    labMrvMultiplier?: number;
  };
}

type Handler = (payload: PlannerApply, ctx: BridgeCtx) => void;

const splitHandler: Handler = (payload, { program: p, dir, update, showToast }) => {
  if (dir !== 'bb' || !p.bb) return;
  const cycle: string[][] = payload.data.cycle ?? [];
  const weeks: UserWeek[] = Array.from({ length: Math.max(1, p.meta.weeks || 4) }, (_, wi) => ({
    week: wi + 1,
    phase: 'accumulation' as const,
    deload: false,
    sessions: cycle.map((groups, si) => ({
      id: newId('ses'),
      name: (payload.data.name ?? 'День') + ' ' + (si + 1),
      focus: groups.join('/'),
      blocks: groups.map((g) => ({
        id: newId('blk'),
        type: 'compound' as const,
        exerciseName: '',
        muscle: g,
        role: 'primary' as const,
        sets: [{ reps: 8, rir: 2, weight: 0, restSec: 120 }],
      })),
    })),
  }));
  update({ bb: { ...p.bb, microcycleTemplate: { daySlots: [] }, weeks } });
  showToast('🔗 Сплит применён: ' + payload.label);
  return undefined;
};

/** Сколько в ветке реальных (безымянных-пустышек не считаем) упражнений.
 *  createBlank('pl') создаёт скелет с упражнениями без имени — «применять» к нему нечего,
 *  и честный отказ лучше тоста «применено». */
function namedPLExercises(weeks: NonNullable<PLProgramBody['customWeeks']> | undefined): number {
  if (!weeks?.length) return 0;
  let n = 0;
  for (const w of weeks)
    for (const d of w.days ?? [])
      for (const e of d.exercises ?? []) {
        if (typeof e?.name === 'string' && e.name.trim().length > 0) n++;
      }
  return n;
}
function namedBBBlocks(weeks: { sessions?: { blocks?: { exerciseName?: string }[] }[] }[] | undefined): number {
  if (!weeks?.length) return 0;
  let n = 0;
  for (const w of weeks)
    for (const s of w.sessions ?? [])
      for (const b of s.blocks ?? []) {
        if (typeof b?.exerciseName === 'string' && b.exerciseName.trim().length > 0) n++;
      }
  return n;
}

/** Средний недельный объём ПЛ (сумма рабочих сетов всех упражнений за неделю).
 *  Нужен, чтобы абсолютную цель «сет/нед» перевести в множитель для ПЛ. */
function plWeeklySets(weeks: NonNullable<PLProgramBody['customWeeks']>): number {
  if (!weeks.length) return 0;
  let total = 0;
  for (const w of weeks)
    for (const d of w.days ?? [])
      for (const e of d.exercises ?? []) {
        for (const st of e.sets ?? []) total += Math.max(0, Number(st.sets) || 0);
      }
  return total / weeks.length;
}

/** Множитель объёма ПЛ под абсолютную цель сетов/нед (только сокращение). */
function plVolumeMult(weeks: NonNullable<PLProgramBody['customWeeks']>, target: number): number {
  const current = plWeeklySets(weeks);
  if (current <= 0 || !(target > 0)) return 1;
  return Math.max(0.25, Math.min(1, target / current));
}

/** ПЛ-неделя: объём ×mult и сдвиг RIR. Вес в PL — это % от 1RM (PLSet.pct), поэтому
 *  для делода режется именно pct, а не абсолютный вес. Возвращает 0, если менять нечего. */ function applyPriToPLWeeks(
  weeks: NonNullable<PLProgramBody['customWeeks']>,
  mult: number,
  rirShift: number,
  opts?: { deload?: boolean },
): { weeks: NonNullable<PLProgramBody['customWeeks']>; touched: number } {
  let touched = 0;
  const out = weeks.map((w) => {
    // Уже делод-неделя — протокол применён (флаг/фаза/deloadApplied), второй раз не режем.
    if (opts?.deload && (w.deload || w.phase === 'deload' || w.deloadApplied)) return w;
    if (opts?.deload) touched++;
    const days = (w.days ?? []).map((d) => ({
      ...d,
      exercises: (d.exercises ?? []).map((e) => ({
        ...e,
        sets: (e.sets ?? []).map((st) => {
          const count = opts?.deload
            ? Math.max(1, Math.ceil((Number(st.sets) || 1) * 0.6))
            : Math.max(1, Math.round((Number(st.sets) || 1) * mult));
          const nextRir = clampRir(opts?.deload ? Math.max(st.rir ?? 2, 3) : (st.rir ?? 2) + rirShift);
          const nextPct = opts?.deload ? Math.round((Number(st.pct) || 0.6) * 0.6 * 100) / 100 : st.pct;
          if (count !== st.sets || nextRir !== st.rir || nextPct !== st.pct) touched++;
          return {
            ...st,
            sets: count,
            rir: nextRir,
            pct: nextPct,
          };
        }),
      })),
    }));
    return opts?.deload ? { ...w, phase: 'deload' as const, deload: true, deloadApplied: true, days } : { ...w, days };
  });
  return { weeks: out, touched };
}

const priHandler: Handler = (payload, { program: p, update, showToast }) => {
  const mult = Math.max(0.25, Math.min(2, Number(payload.data.volumeMult ?? 1) || 1));
  const rirShift: number = Number.isFinite(Number(payload.data.rirShift)) ? Number(payload.data.rirShift) : 0;
  // Абсолютная цель «сет/мышцу/нед» (MRV, мезо, прогрессия): карточки присылают её вместо
  // множителя, чтобы одна кнопка честно работала и на ББ, и на ПЛ. Только сокращаем (≤).
  const absRaw = Number(payload.data.volumeSets);
  const absTarget = Number.isFinite(absRaw) && absRaw > 0 ? Math.min(60, Math.round(absRaw)) : null;
  const scopes: string[] = [];
  if (p.bb && namedBBBlocks(p.bb.weeks) > 0) {
    const perMuscle: Record<string, number> = {};
    if (absTarget != null) {
      const nonDeload = p.bb.weeks.filter((w) => !w.deload);
      const srcWeeks = nonDeload.length > 0 ? nonDeload : p.bb.weeks;
      const denom = Math.max(1, srcWeeks.length);
      for (const w of srcWeeks)
        for (const s of w.sessions)
          for (const b of s.blocks) {
            perMuscle[b.muscle] = (perMuscle[b.muscle] ?? 0) + (b.sets?.length ?? 0);
          }
      for (const m of Object.keys(perMuscle)) perMuscle[m] = perMuscle[m] / denom;
    }
    const factorOf = (muscle: string) =>
      absTarget != null ? ((perMuscle[muscle] ?? 0) > 0 ? Math.min(1, absTarget / perMuscle[muscle]) : 1) : mult;
    const weeks = p.bb.weeks.map((w) =>
      absTarget != null && w.deload
        ? w
        : {
            ...w,
            sessions: w.sessions.map((s) => ({
              ...s,
              blocks: s.blocks.map((b) => {
                const sourceSets = b.sets ?? [];
                const targetCount = Math.max(1, Math.round(sourceSets.length * factorOf(b.muscle)));
                const sets = Array.from({ length: targetCount }, (_, index) => {
                  const source = sourceSets[index % Math.max(1, sourceSets.length)] ?? {
                    reps: 8,
                    rir: 2,
                    weight: 0,
                    restSec: 90,
                  };
                  return { ...source, rir: clampRir((source.rir ?? 2) + rirShift) };
                });
                return { ...b, sets };
              }),
            })),
          },
    );
    update({ bb: { ...p.bb, weeks } });
    scopes.push('ББ');
  }
  // P0-было: при program.pl обработчик молчал, но показывал успешный тост. Теперь ПЛ-недели
  // пересчитываются по тому же правилу (в PL вес = % от 1RM, поэтому объём/RIR — по ним).
  if (namedPLExercises(p.pl?.customWeeks) > 0) {
    // Для ПЛ мышц нет → целимся в средний недельный объём (все упражнения недели).
    const plMult = absTarget != null ? plVolumeMult(p.pl!.customWeeks!, absTarget) : mult;
    const { weeks } = applyPriToPLWeeks(p.pl!.customWeeks!, plMult, rirShift);
    update({ pl: { ...p.pl!, customWeeks: weeks } });
    scopes.push('ПЛ');
  }
  if (scopes.length === 0) {
    showToast(
      '⚠ Коррекция не применена: в программе нет изменяемых тренировок (нужна собранная программа ББ или ПЛ с customWeeks).',
      'warning',
    );
    return;
  }
  showToast(
    '🔗 Готовность применена (' +
      scopes.join(' + ') +
      '): ' +
      payload.label +
      (absTarget != null ? ' · цель ≤ ' + absTarget + ' сет/мышцу/нед' : ''),
  );
};

/** ПЛ-упражнение каталога СРЦ → lift ручной программы (custom PL). */
function plLiftOf(exerciseName: string, fallback: 'accessory'): PLExercise['lift'] {
  const n = exerciseName.toLowerCase();
  if (/присед|squat/.test(n)) return 'squat';
  if (/жим/.test(n) && !/стоя|наклон/.test(n)) return 'bench';
  if (/станов|тяга|deadlift/.test(n)) return 'dead';
  return fallback;
}

/**
 * Добавление диагностических ассистентов в custom-ПЛ программу (D1):
 *  - диагностические упражнения карточки (diagnosticExerciseMap) — в указанные
 *    дни (diagnosticDayMap) или в первый день недели 1, по 1 упражнению на день;
 *  - слабые точки СРЦ (plWeakPoints) — тяжёлый 3×8 (pct из diagnoseWeakPoint)
 *    + памп 3×12 @60% по тому же принципу, что SRCBBScreen.
 * Программы из каталога циклов (sourceCycleId без customWeeks) не конвертируются —
 * возвращается null, ассерсты копируются только в custom-программы.
 */
function appendDiagnosticsToPL(
  pl: PLProgramBody,
  plWeakPoints: { lift: string; weakPoint: string; days?: number[] }[],
  diagnosticExerciseMap: Record<string, string[]>,
  diagnosticDayMap: Record<string, number[]>,
  weakSide?: 'left' | 'right' | null,
  protocolMap?: Record<string, { pct?: number; reps?: number; sets?: number; rir?: number }>,
  skippedOut?: string[],
): PLProgramBody | null {
  const diagNames = Object.values(diagnosticExerciseMap ?? {}).flatMap((list) =>
    Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : [],
  );
  const wpPairs = (plWeakPoints ?? []).filter(
    (x) => x && typeof x.lift === 'string' && typeof x.weakPoint === 'string',
  );
  if (diagNames.length === 0 && wpPairs.length === 0) return null;
  if (!pl.customWeeks || pl.customWeeks.length === 0) return null;

  const weeks = pl.customWeeks.map((w) => ({ ...w, days: w.days.map((d) => ({ ...d, exercises: [...d.exercises] })) }));
  const firstWeek = weeks[0];
  const dayCount = firstWeek.days.length;
  if (dayCount === 0) return null;
  const dayOf = (idx: number | undefined): number => {
    const i = typeof idx === 'number' && Number.isFinite(idx) ? idx - 1 : 0;
    if (i < 0 || i >= dayCount) return 0;
    return i;
  };
  const pushExercise = (dayIdx: number, name: string, sets: PLSet[], muscle: string) => {
    const target = weeks[0].days[dayIdx];
    if (!target) return;
    if (target.exercises.some((e) => e.name.toLowerCase() === name.toLowerCase())) return;
    target.exercises.push({ name, lift: plLiftOf(name, 'accessory'), muscle, sets });
  };

  // Диагностические упражнения: per-key списки, дни из diagnosticDayMap (1-based), циклом.
  // P5: протокол из diagnosticProtocolMap (карточка считает из раскладки цикла —
  // показанное = вставленное); без карты — legacy фикс 3×10@60% RIR2.
  // P2: слабая сторона — +1 сет унилатеральным (гантель/одна рука/выпады/болгарские).
  // Валидация имени: вставляем только то, что резолвится в каталоге/LMS
  // (иначе prescription в дневнике не сможет найти упражнение) — нераспознанные
  // пропускаются, счётчик возвращается в поле skippedNames.
  const isUni = (n: string) =>
    /гантел|одной рук|выпад|болгарск|одной ног|одна ног|single|unilateral|сплит/i.test(n ?? '');
  const knownName = (n: string): boolean => {
    if (!n) return false;
    const clean = n.replace(/\s*\(слабая:.*\)\s*$/, '');
    return EXERCISE_CATALOG.some((e) => e.name.toLowerCase() === clean.toLowerCase());
  };
  const protoMap: Record<string, { pct?: number; reps?: number; sets?: number; rir?: number }> = (
    protocolMap && typeof protocolMap === 'object' ? protocolMap : {}
  ) as Record<string, { pct?: number; reps?: number; sets?: number; rir?: number }>;
  const skippedNames: string[] = [];
  const cleanProto = (name: string): { pct: number; reps: number; sets: number; rir: number } => {
    const raw = protoMap[name];
    const num = (v: unknown, fb: number, lo: number, hi: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
    if (!raw) return { pct: 0.6, reps: 10, sets: 3, rir: 2 };
    return {
      pct: num(raw.pct, 0.6, 0.3, 1),
      reps: Math.round(num(raw.reps, 10, 1, 30)),
      sets: Math.round(num(raw.sets, 3, 1, 10)),
      rir: num(raw.rir, 2, 0, 5),
    };
  };
  for (const [key, list] of Object.entries(diagnosticExerciseMap ?? {})) {
    const names = Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : [];
    const configuredDays = (diagnosticDayMap?.[key] ?? []).filter((d): d is number => typeof d === 'number');
    names.forEach((name, index) => {
      if (!knownName(name)) {
        skippedNames.push(name);
        if (skippedOut) skippedOut.push(name);
        return;
      }
      const dayIdx =
        configuredDays.length > 0 ? dayOf(configuredDays[index % configuredDays.length]) : dayOf(undefined);
      const bonus = weakSide && isUni(name) ? 1 : 0;
      const label = bonus ? `${name} (слабая: ${weakSide === 'left' ? 'левая' : 'правая'})` : name;
      const pr = cleanProto(name);
      pushExercise(dayIdx, label, [{ pct: pr.pct, reps: pr.reps, sets: pr.sets + bonus, rir: pr.rir }], 'accessory');
    });
  }

  // Слабые точки СРЦ: тяжёлый + памп-вариант (как в SRCBSScreen).
  for (const wp of wpPairs) {
    const diag = diagnoseWeakPoint(wp.lift as Lift, wp.weakPoint as WeakPoint);
    const muscle = LIFT_GROUP_RU[wp.lift as Lift] ?? 'accessory';
    const names = diag.assistance.slice(0, 2);
    if (names.length === 0) continue;
    const days = (wp.days ?? []).filter((d): d is number => typeof d === 'number');
    pushExercise(
      days.length > 0 ? dayOf(days[0]) : dayOf(undefined),
      names[0],
      [{ pct: diag.intensityPct, reps: 8, sets: 3, rir: 2 }],
      muscle,
    );
    if (names[1]) {
      pushExercise(
        days.length > 1 ? dayOf(days[1]) : dayOf(undefined),
        names[1],
        [{ pct: 0.6, reps: 12, sets: 3, rir: 3 }],
        muscle,
      );
    }
  }

  return { ...pl, customWeeks: weeks };
}

const LIFT_GROUP_RU: Partial<Record<Lift, string>> = {
  bench: 'chest',
  squat: 'legs',
  deadlift: 'back',
  ohp: 'shoulders',
  row: 'back',
  pulldown: 'back',
  incline_press: 'chest',
};

const weakpointsHandler: Handler = (payload, { program: p, onChange, showToast, tprofile }) => {
  const groups: string[] = payload.data.groups ?? [];
  const plWeakPoints: { lift: string; weakPoint: string; days?: number[] }[] = Array.isArray(payload.data.plWeakPoints)
    ? payload.data.plWeakPoints
    : [];
  const diagnosticExerciseMap: Record<string, string[]> = payload.data.diagnosticExerciseMap ?? {};
  const diagnosticDayMap: Record<string, number[]> = payload.data.diagnosticDayMap ?? {};
  const diagnosticWeakSide: 'left' | 'right' | null =
    payload.data.diagnosticWeakSide === 'left' || payload.data.diagnosticWeakSide === 'right'
      ? payload.data.diagnosticWeakSide
      : null;
  const redBlocked = payload.data.redBlocked === true;
  const hasDiagnostics = plWeakPoints.length > 0 || Object.keys(diagnosticExerciseMap).length > 0;
  let next = { ...p };
  if (p.bb) next = { ...next, bb: { ...p.bb, constraints: { ...(p.bb.constraints ?? { equipment: [] }) } } };
  let skippedDiagnostics = false;
  let skipReason = '';
  if (p.pl) {
    const plBody: PLProgramBody = { ...p.pl, weakPoints: groups };
    next = { ...next, pl: plBody };
    if (redBlocked) {
      skippedDiagnostics = true;
      skipReason = '⛔ red-flag стоп — к врачу (вставка заблокирована)';
    } else if (hasDiagnostics) {
      const rawProtoMap: unknown = (payload as { data?: { diagnosticProtocolMap?: unknown } }).data
        ?.diagnosticProtocolMap;
      const diagnosticProtocolMap = (rawProtoMap && typeof rawProtoMap === 'object' ? rawProtoMap : undefined) as
        Record<string, { pct?: number; reps?: number; sets?: number; rir?: number }> | undefined;
      const skippedOut: string[] = [];
      const extended = appendDiagnosticsToPL(
        plBody,
        plWeakPoints,
        diagnosticExerciseMap,
        diagnosticDayMap,
        diagnosticWeakSide,
        diagnosticProtocolMap,
        skippedOut,
      );
      if (extended) {
        next = { ...next, pl: extended };
        if (skippedOut.length)
          showToast(
            '🔗 Слабые группы: ' +
              (groups.join(', ') || 'нет') +
              ' · пропущены нераспознанные: ' +
              skippedOut.slice(0, 5).join(', '),
          );
      } else {
        skippedDiagnostics = true;
        skipReason = 'диагностические упражнения пропущены (программа из каталога циклов, не custom)';
      }
    }
  }
  onChange(next);
  saveTrainingProfile({ ...tprofile, weakPoints: groups });
  showToast('🔗 Слабые группы: ' + (groups.join(', ') || 'нет') + (skippedDiagnostics ? ' · ' + skipReason : ''));
};

/** Ключ протокольного упражнения заканчивается датой: `${joint}|protocol|${id}|${exIdx}|YYYY-MM-DD`. */
const LIMITER_DATE_KEY_RE = /\|(\d{4}-\d{2}-\d{2})$/;

/** Номер календарного дня (локальная дата → UTC-полночь), чтобы разница дат не зависела от DST. */
function isoDayNumber(iso: string): number | null {
  const d = parseLocalIsoDate(iso);
  if (!d) return null;
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/** День недели понедельничный: 0 = Пн … 6 = Вс (null для невалидной даты). */
function mondayWeekday(iso: string): number | null {
  const d = parseLocalIsoDate(iso);
  if (!d) return null;
  return (d.getDay() + 6) % 7;
}

interface LimiterApplyOutcome {
  pl: PLProgramBody;
  added: number;
}

/** Калькулятор «Лимитирующие факторы движения»: добавляет выбранные упражнения с
 *  КАТЕГОРИЙНЫМ протоколом (скорость/дожимы/эксцентрика/изометрия — из опции, не из
 *  раскладки цикла). НЕ трогает слабые группы/weakPoints профиля.
 *
 *  Два вида ключей:
 *  - протокольные с датой в конце (`…|YYYY-MM-DD`): дата задаёт неделю (смещение от
 *    раннейшей даты payload / 7, с заворотом по числу недель) и день (по `dayOfWeek`
 *    дня, иначе порядковый номер даты внутри той же недели); `dayMap` не используется;
 *  - легаси-ключи без даты (LimiterCalculatorCard и др.): прежнее поведение —
 *    `dayMap` как 1-based индекс дня в `weeks[0].days` с клампом в день 0. */
function appendLimiterToPL(
  pl: PLProgramBody,
  limiterMap: Record<string, string[]>,
  protocolMap: Record<
    string,
    {
      protocol: {
        sets: number;
        reps: number;
        pct: number;
        rir: number;
        tempo?: string;
        rest?: string;
        holdSec?: number;
        note?: string;
      };
      category: string;
    }
  >,
  dayMap: Record<string, number[]>,
): LimiterApplyOutcome | null {
  const entries = Object.entries(limiterMap ?? {}).flatMap(([key, list]) => {
    const names = Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : [];
    return names.length > 0 ? [{ key, names }] : [];
  });
  if (entries.length === 0) return null;
  if (!pl.customWeeks || pl.customWeeks.length === 0) return null;

  const weeks = pl.customWeeks.map((w) => ({ ...w, days: w.days.map((d) => ({ ...d, exercises: [...d.exercises] })) }));
  if (!weeks.some((w) => w.days.length > 0)) return null;

  // Карта дат payload: weekOrdinal — смещение от раннейшей даты, ordinal — порядковый
  // номер даты внутри того же 7-дневного отрезка (для fallback-дня).
  const dateSet = new Set<string>();
  for (const { key } of entries) {
    const m = LIMITER_DATE_KEY_RE.exec(key);
    if (m && isIsoDate(m[1])) dateSet.add(m[1]);
  }
  const sortedDates = [...dateSet].sort();
  const date0 = sortedDates[0];
  const dateInfo = new Map<string, { weekOrdinal: number; ordinal: number }>();
  if (date0) {
    const baseDay = isoDayNumber(date0);
    const counts = new Map<number, number>();
    for (const date of sortedDates) {
      const dayNum = isoDayNumber(date);
      if (baseDay == null || dayNum == null) continue;
      const weekOrdinal = Math.floor(Math.max(0, dayNum - baseDay) / 7);
      const ordinal = counts.get(weekOrdinal) ?? 0;
      counts.set(weekOrdinal, ordinal + 1);
      dateInfo.set(date, { weekOrdinal, ordinal });
    }
  }

  const firstWeek = weeks[0];
  const legacyDayCount = firstWeek.days.length;
  const dayOfLegacy = (idx: number | undefined): number => {
    const i = typeof idx === 'number' && Number.isFinite(idx) ? idx - 1 : 0;
    if (i < 0 || i >= legacyDayCount) return 0;
    return i;
  };

  let added = 0;
  let considered = 0;
  const pushExercise = (
    target: { exercises: PLExercise[] } | undefined,
    name: string,
    spec: { sets: number; reps: number; pct: number; rir: number; holdSec?: number },
  ): void => {
    if (!target) return;
    considered++;
    if (target.exercises.some((e) => e.name.toLowerCase() === name.toLowerCase())) return;
    const reps = spec.holdSec ? 1 : Math.max(1, spec.reps);
    target.exercises.push({
      name,
      lift: plLiftOf(name, 'accessory'),
      muscle: 'accessory',
      sets: [{ pct: spec.pct, reps, sets: Math.max(1, spec.sets), rir: spec.rir }],
    });
    added++;
  };

  for (const { key, names } of entries) {
    const spec = protocolMap?.[key];
    const p = spec?.protocol ?? { sets: 3, reps: 10, pct: 0.6, rir: 2 };
    const dateMatch = LIMITER_DATE_KEY_RE.exec(key);
    const date = dateMatch && isIsoDate(dateMatch[1]) ? dateMatch[1] : null;
    if (date) {
      const info = dateInfo.get(date);
      if (!info) continue;
      const week = weeks[info.weekOrdinal % weeks.length];
      if (!week || week.days.length === 0) continue;
      const weekday = mondayWeekday(date);
      let dayIdx = weekday == null ? -1 : week.days.findIndex((d) => d.dayOfWeek === weekday);
      if (dayIdx < 0) dayIdx = info.ordinal % week.days.length;
      const target = week.days[dayIdx];
      for (const name of names) pushExercise(target, name, p);
      continue;
    }
    // Легаси-ключи без даты: dayMap — 1-based день в первой неделе, выход за диапазон → день 1 (индекс 0).
    if (legacyDayCount === 0) continue;
    const configuredDays = (dayMap?.[key] ?? []).filter((d): d is number => typeof d === 'number');
    names.forEach((name, index) => {
      const dayIdx =
        configuredDays.length > 0 ? dayOfLegacy(configuredDays[index % configuredDays.length]) : dayOfLegacy(undefined);
      pushExercise(weeks[0].days[dayIdx], name, p);
    });
  }
  if (considered === 0) return null;
  return { pl: { ...pl, customWeeks: weeks }, added };
}

const limiterHandler: Handler = (payload, { program: p, onChange, showToast }) => {
  const limiterExerciseMap: Record<string, string[]> = payload.data?.limiterExerciseMap ?? {};
  const limiterProtocolMap: Record<
    string,
    {
      protocol: {
        sets: number;
        reps: number;
        pct: number;
        rir: number;
        tempo?: string;
        rest?: string;
        holdSec?: number;
        note?: string;
      };
      category: string;
    }
  > = payload.data?.limiterProtocolMap ?? {};
  const limiterDayMap: Record<string, number[]> = payload.data?.limiterDayMap ?? {};
  const total = Object.values(limiterExerciseMap).reduce((s, n) => s + (Array.isArray(n) ? n.length : 0), 0);
  if (total === 0) {
    showToast('⚠ Лимитирующие факторы: нет выбранных упражнений — план не изменён', 'warning');
    return;
  }
  if (!p.pl) {
    showToast(
      p.bb || p.hybrid
        ? '⚠ Лимитирующие факторы: в ББ-плане упражнения не добавляются — перенесите вручную'
        : '⚠ Лимитирующие факторы: нет ПЛ-программы (custom) — упражнения не добавлены',
      'warning',
    );
    return;
  }
  const outcome = appendLimiterToPL(p.pl, limiterExerciseMap, limiterProtocolMap, limiterDayMap);
  if (!outcome) {
    showToast('⚠ Лимитирующие факторы: упражнения пропущены (программа из каталога циклов, не custom)', 'warning');
    return;
  }
  if (outcome.added === 0) {
    showToast('⚠ Лимитирующие факторы: упражнения уже были в плане — ничего не добавлено', 'warning');
    return;
  }
  onChange({ ...p, pl: outcome.pl });
  const skippedCount = Math.max(0, total - outcome.added);
  showToast(
    `🔗 Лимитирующие факторы: добавлено упражнений — ${outcome.added}` +
      (skippedCount > 0 ? ` · уже были/пропущены: ${skippedCount}` : ''),
  );
};

const pmHandler: Handler = (payload, { program: p, onChange, showToast }) => {
  const d = payload.data ?? {};
  const prof = loadTrainingProfile();
  const pmPatch: Partial<TrainingProfile> = {};
  if (typeof d.squat === 'number') pmPatch.pmSquat = d.squat;
  if (typeof d.bench === 'number') pmPatch.pmBench = d.bench;
  if (typeof d.dead === 'number') pmPatch.pmDead = d.dead;
  if (typeof d.value === 'number' && typeof d.lift === 'string') {
    if (d.lift === 'squat') pmPatch.pmSquat = d.value;
    else if (d.lift === 'bench') pmPatch.pmBench = d.value;
    else if (d.lift === 'dead') pmPatch.pmDead = d.value;
  }
  saveTrainingProfile({ ...prof, ...pmPatch });
  if (p.pl)
    onChange({
      ...p,
      pl: {
        ...p.pl,
        workMax: {
          squat: pmPatch.pmSquat ?? p.pl.workMax.squat,
          bench: pmPatch.pmBench ?? p.pl.workMax.bench,
          dead: pmPatch.pmDead ?? p.pl.workMax.dead,
        },
      },
    });
  showToast('🔗 ПМ применён: ' + payload.label);
};

/**
 * TEMPO-REP PRO, эпик D: мост темпа с режимами + валидация + снапшот-откат.
 * Снимок предыдущих недель — `he_tempo_prev_v1` (для kind 'tempo_rollback').
 */
export const TEMPO_PREV_KEY = 'he_tempo_prev_v1';

export type TempoBridgeMode = 'all' | 'compound' | 'isolation' | 'skip_deload';

const TEMPO_MODES: TempoBridgeMode[] = ['all', 'compound', 'isolation', 'skip_deload'];

export interface TempoPrevSnapshot {
  ts: number;
  programId?: string;
  weeks: unknown[];
  count: number;
}

/** Читает снимок для отката (null — нет снимка или битый). UI использует для состояния кнопки. */
export function loadTempoPrevSnapshot(): TempoPrevSnapshot | null {
  try {
    const raw = localStorage.getItem(TEMPO_PREV_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as TempoPrevSnapshot;
    if (!snap || !Array.isArray(snap.weeks) || typeof snap.count !== 'number') return null;
    return snap;
  } catch {
    return null;
  }
}

const tempoHandler: Handler = (payload, { program: p, update, showToast }) => {
  if (!p.bb) {
    showToast('🔗 Темп: мост только для ББ-плана — не применён');
    return;
  }
  const rawLabel =
    payload.data.label ??
    [payload.data.eccentric, payload.data.bottomPause, payload.data.concentric, payload.data.topPause].join('-');
  const parsed = parseTempoCanon(String(rawLabel ?? ''));
  if (!parsed) {
    showToast('⚠ Темп не применён: битая нотация «' + String(rawLabel ?? '') + '»');
    return;
  }
  const notation = parsed.notation;
  const modeRaw = payload.data.mode;
  const mode: TempoBridgeMode = TEMPO_MODES.includes(modeRaw as TempoBridgeMode) ? (modeRaw as TempoBridgeMode) : 'all';
  // Снимок до мутации (для отката). Не блокирует применение при ошибке записи.
  try {
    const prevWeeks = JSON.parse(JSON.stringify(p.bb.weeks)) as unknown[];
    let count = 0;
    for (const w of p.bb.weeks)
      for (const s of (w as any).sessions ?? [])
        for (const b of (s as any).blocks ?? []) count += ((b as any).sets ?? []).length;
    localStorage.setItem(
      TEMPO_PREV_KEY,
      JSON.stringify({ ts: Date.now(), programId: p.meta.id, weeks: prevWeeks, count } satisfies TempoPrevSnapshot),
    );
  } catch {
    /* ignore */
  }
  let applied = 0;
  const weeks = p.bb.weeks.map((w) => {
    if (mode === 'skip_deload' && (w as any).deload) return w;
    return {
      ...w,
      sessions: (w as any).sessions.map((s: any) => ({
        ...s,
        blocks: (s.blocks ?? []).map((b: any) => {
          if (mode === 'compound' && b.type !== 'compound') return b;
          if (mode === 'isolation' && b.type === 'compound') return b;
          const sets = (b.sets ?? []).map((st: any) => ({ ...st, tempo: notation }));
          applied += (b.sets ?? []).length;
          return { ...b, sets };
        }),
      })),
    };
  });
  update({ bb: { ...p.bb, weeks } });
  const modeSuffix =
    mode === 'all'
      ? ''
      : mode === 'compound'
        ? ' (только база)'
        : mode === 'isolation'
          ? ' (только изоляция)'
          : ' (кроме делоада)';
  showToast(`🔗 Темп применён: ${notation}${modeSuffix} · сетов ${applied}`);
};

const tempoRollbackHandler: Handler = (payload, { program: p, update, showToast }) => {
  void payload;
  if (!p.bb) {
    showToast('🔗 Откат темпа: мост только для ББ-плана');
    return;
  }
  const snap = loadTempoPrevSnapshot();
  if (!snap) {
    showToast('⚠ Откат темпа: снимка нет (сначала примените темп)');
    return;
  }
  if (snap.programId && p.meta?.id && snap.programId !== p.meta.id) {
    showToast('⚠ Откат темпа: снимок относится к другой программе', 'warning');
    return;
  }
  update({ bb: { ...p.bb, weeks: snap.weeks as any } });
  showToast(`↩ Темп откачен: восстановлено сетов ${snap.count}`);
};

const rirHandler: Handler = (payload, { program: p, update, showToast }) => {
  if (!p.bb) return;
  const rirShift: number = payload.data.rirShift ?? 0;
  const weeks = p.bb.weeks.map((w) => ({
    ...w,
    sessions: w.sessions.map((s) => ({
      ...s,
      blocks: s.blocks.map((b) => ({
        ...b,
        sets: (b.sets ?? []).map((st) => ({ ...st, rir: clampRir((st.rir ?? 2) + rirShift) })),
      })),
    })),
  }));
  update({ bb: { ...p.bb, weeks } });
  showToast('🔗 RIR-сдвиг: ' + payload.label);
};

/** Легаси-канал «MRV-кап» удалён (аудит волны 4): карточки MRV/мезо/прогрессии шлют
 *  `pri` с `volumeSets`, а тот же расчёт делает priHandler — и на ББ, и на ПЛ.
 *  Устаревший payload с `kind:'mrv'` теперь честно попадает в «не применима». */

/** Применить делод-протокол к выбранным ББ-неделям. Уже делод-недели пропускаем:
 *  повторный вызов моста не должен резать подходы/вес второй раз. */
function applyDeloadToBbWeeks(
  weeks: UserWeek[],
  targetWeeks: number[],
): { weeks: UserWeek[]; touched: number; skippedAlready: number } {
  let skippedAlready = 0;
  const out = weeks.map((w) => {
    if (!targetWeeks.includes(w.week)) return w;
    if (w.deload || w.phase === 'deload' || w.deloadApplied) {
      skippedAlready++;
      return w;
    }
    return {
      ...w,
      phase: 'deload' as const,
      deload: true,
      deloadApplied: true,
      sessions: w.sessions.map((s) => ({
        ...s,
        blocks: s.blocks.map((b) => {
          const sourceSets = b.sets ?? [];
          const count = Math.max(1, Math.ceil(sourceSets.length * 0.6));
          return {
            ...b,
            sets: Array.from({ length: count }, (_, index) => {
              const st = sourceSets[index] ??
                sourceSets[sourceSets.length - 1] ?? { reps: 8, rir: 2, weight: 0, restSec: 90 };
              return { ...st, rir: 4, weight: st.weight ? Math.round(st.weight * 0.6) : st.weight };
            }),
          };
        }),
      })),
    };
  });
  const touched = out.filter((w, i) => w !== weeks[i]).length;
  return { weeks: out, touched, skippedAlready };
}

const deloadHandler: Handler = (payload, { program: p, update, showToast }) => {
  const deloadWeeks: number[] = Array.isArray(payload.data.weeks)
    ? (payload.data.weeks as unknown[]).filter((n: unknown): n is number => typeof n === 'number')
    : [];
  const scopes: string[] = [];
  const notes: string[] = [];
  // E1-хвост: пустой `weeks[]` = конкретные недели не выбраны. Для ББ это НЕ «все недели»
  // (делод всей программы — абсурд) и НЕ «тихий успех» (раньше update() вызывался, weeks
  // возвращались без изменений, а тост радостно писал «(ББ)»). Теперь — честная пометка.
  if (p.bb && namedBBBlocks(p.bb.weeks) > 0 && deloadWeeks.length === 0) {
    notes.push('ББ: недели не выбраны (weeks=[]) — делод к ББ не применён');
  }
  if (p.bb && namedBBBlocks(p.bb.weeks) > 0 && deloadWeeks.length > 0) {
    const { weeks, touched, skippedAlready } = applyDeloadToBbWeeks(p.bb.weeks, deloadWeeks);
    if (touched > 0) {
      update({ bb: { ...p.bb, weeks } });
      scopes.push('ББ');
      if (skippedAlready > 0) notes.push(`ББ: ${skippedAlready} нед уже в делоде — пропущены`);
    } else {
      notes.push(
        skippedAlready > 0
          ? 'ББ: указанные недели уже в делоде — повторно не применён'
          : 'ББ: указанные недели не найдены в плане — делод к ББ не применён',
      );
    }
  }
  if (p.hybrid && namedBBBlocks(p.hybrid.bbWeeks) > 0 && deloadWeeks.length === 0) {
    notes.push('Hybrid: недели не выбраны (weeks=[]) — делод не применён');
  }
  if (p.hybrid && namedBBBlocks(p.hybrid.bbWeeks) > 0 && deloadWeeks.length > 0) {
    const { weeks, touched, skippedAlready } = applyDeloadToBbWeeks(p.hybrid.bbWeeks, deloadWeeks);
    if (touched > 0) {
      update({
        hybrid: { ...p.hybrid, bbWeeks: weeks, weeksOverride: weeks.length },
        meta: { ...p.meta, weeks: weeks.length },
      });
      scopes.push('Hybrid');
      if (skippedAlready > 0) notes.push(`Hybrid: ${skippedAlready} нед уже в делоде — пропущены`);
    } else {
      notes.push(
        skippedAlready > 0
          ? 'Hybrid: указанные недели уже в делоде — повторно не применён'
          : 'Hybrid: указанные недели не найдены в плане — делод не применён',
      );
    }
  }
  // P0-было: `if (!p.bb) return;` — для ПЛ-моста не было ни применения, ни ответа.
  // Теперь: недели из weeks[] помечаются deload/срезаются по объёму и % от 1RM.
  // Пустой weeks[] для ПЛ — как для ББ: недели не выбраны → no-op (нельзя делодить все).
  if (namedPLExercises(p.pl?.customWeeks) > 0) {
    if (deloadWeeks.length === 0) {
      notes.push('ПЛ: недели не выбраны (weeks=[]) — делод к ПЛ не применён');
    } else {
      const src = p.pl!.customWeeks!;
      const isTarget = (wk: number) => deloadWeeks.includes(wk);
      // P0-фикс: правим ровно те недели, которые отдаём в update (раньше deload-флаг терялся).
      let touched = 0;
      let skippedAlready = 0;
      const weeks = src.map((w) => {
        if (!isTarget(w.week)) return w;
        if (w.deload || w.phase === 'deload' || w.deloadApplied) {
          skippedAlready++;
          return w;
        }
        const r = applyPriToPLWeeks([w], 1, 0, { deload: true });
        touched += r.touched;
        return r.weeks[0];
      });
      if (touched > 0) {
        update({ pl: { ...p.pl!, customWeeks: weeks } });
        scopes.push('ПЛ');
        if (skippedAlready > 0) notes.push(`ПЛ: ${skippedAlready} нед уже в делоде — пропущены`);
      } else if (skippedAlready > 0) {
        notes.push('ПЛ: указанные недели уже в делоде — повторно не применён');
      }
    }
  }
  if (scopes.length === 0) {
    showToast(
      '⚠ Делод не применён: ' +
        (notes.length
          ? notes.join('; ')
          : 'нет собранной программы. Соберите программу ББ или ПЛ с customWeeks — иначе менять нечего.'),
      'warning',
    );
    return;
  }
  showToast(
    '🔗 Делод-недели (' + scopes.join(' + ') + '): ' + payload.label + (notes.length ? ' · ' + notes.join('; ') : ''),
  );
};

/** Группы, для которых в каталоге есть упражнения; синонимы мышц → группа каталога. */
const CATALOG_GROUP_BY_MUSCLE: Record<string, string> = {
  chest: 'chest',
  back: 'back',
  legs: 'legs',
  quads: 'legs',
  hamstrings: 'legs',
  glutes: 'legs',
  shoulders: 'shoulders',
  delt_front: 'shoulders',
  delt_mid: 'shoulders',
  delt_rear: 'shoulders',
  arms: 'arms',
  biceps: 'arms',
  triceps: 'arms',
  forearms: 'arms',
  core: 'core',
  abs: 'core',
  calves: 'calves',
  traps: 'back',
};

/** Осмысленное каталожное упражнение под мышцу (иначе блок без имени не пройдёт валидацию и выпадет из рантайма). */
function catalogExerciseNameForMuscle(muscle: string): string | undefined {
  const raw = (muscle || '').trim().toLowerCase();
  if (!raw) return undefined;
  let normalized = raw;
  try {
    normalized = normMuscle(raw);
  } catch {
    /* fallback на raw */
  }
  const group = CATALOG_GROUP_BY_MUSCLE[normalized] ?? CATALOG_GROUP_BY_MUSCLE[raw];
  if (!group) return undefined;
  const ex = EXERCISE_CATALOG.find((e) => e.group === group && typeof e.name === 'string' && e.name.trim());
  return ex?.name?.trim();
}

const volumeHandler: Handler = (payload, { program: p, update, showToast }) => {
  if (!p.bb) return;
  const setsByMuscle: Record<string, number> = payload.data.sets ?? {};
  // P0: распределяем объём по всем сессиям дня, а не только по sessionIndex === 0
  const weeks = p.bb.weeks.map((w) => {
    if (w.deload) return w;
    const sessionCount = w.sessions.length;
    const sessions = w.sessions.map((s, sessionIndex) => {
      const blocks: UserBlock[] = [];
      for (const [mu, rawCount] of Object.entries(setsByMuscle)) {
        const count = Math.max(0, Math.min(10, Math.round(Number(rawCount) || 0)));
        if (count === 0) continue;
        // Распределяем ровно count сетов между сессиями.
        const perSession = Math.floor(count / sessionCount);
        const remainder = count % sessionCount;
        const sessionSets = perSession + (sessionIndex < remainder ? 1 : 0);
        if (sessionSets > 0) {
          const exerciseName = catalogExerciseNameForMuscle(mu);
          if (!exerciseName) continue;
          blocks.push({
            id: newId('blk'),
            type: 'accessory' as const,
            exerciseName,
            muscle: mu,
            role: 'accessory' as const,
            sets: Array.from({ length: sessionSets }, () => ({ reps: 10, rir: 2, weight: 0, restSec: 90 })),
          });
        }
      }
      return { ...s, blocks: [...s.blocks, ...blocks] };
    });
    return { ...w, sessions };
  });
  update({ bb: { ...p.bb, weeks } });
  showToast('🔗 Объём применён: ' + payload.label);
};

const peakHandler: Handler = (payload, { program: p, update, showToast }) => {
  // Аудит P1: PeakingPanel «🛠 Применить taper» приходит и вне ручного ББ-редактора
  // (в ПЛ-авто bb-программы нет вовсе) — раньше был тихий return: кнопка живая,
  // эффекта ноль. Теперь честное сообщение вместо молчания.
  if (!p.bb) {
    showToast(
      '⚠ Тапер ББ применяется в ручном конструкторе (ББ-редактор) — здесь план не изменён. ПЛ-тапер — вкладка «🏁 Соревнования».',
    );
    return;
  }
  // volumeMult — множитель объёма (сокращение сетов), rirTarget — целевой RIR для пиковой недели
  const volumeMult: number = Math.max(0.25, Math.min(1, Number(payload.data.volumeMult ?? 0.5)));
  const rirTarget: number = Math.max(0, Math.min(5, Number(payload.data.rirTarget ?? 2)));
  const weeks = p.bb.weeks.map((w, wi) => {
    if (wi !== p.bb!.weeks.length - 1) return w;
    // Пик не может нести конфликтующий флаг deload (phase='peaking' + deload=true);
    // смена фазы сбрасывает deload (как withPhaseFlags(w, { phase: 'peaking' })).
    const phaseFlags = { phase: 'peaking' as const, deload: false };
    // Пик/тейпер снимает deloadApplied: неделя уже не делод, протокол не применён.
    const base: UserWeek = { ...w };
    delete base.deloadApplied;
    // Повторный вызов taper не должен резать подходы ещё раз.
    if (w.taperApplied === true) return { ...base, ...phaseFlags };
    const next: UserWeek = {
      ...base,
      ...phaseFlags,
      sessions: w.sessions.map((s) => ({
        ...s,
        blocks: s.blocks.map((b) => {
          const sourceSets = b.sets ?? [];
          if (sourceSets.length === 0) return b;
          const count = Math.max(1, Math.round(sourceSets.length * volumeMult));
          return {
            ...b,
            sets: Array.from({ length: count }, (_, i) => {
              const src = sourceSets[i] ?? { reps: 5, rir: 2, weight: 0, restSec: 90 };
              return { ...src, rir: rirTarget };
            }),
          };
        }),
      })),
    };
    next.taperApplied = true;
    return next;
  });
  // PRO-план хаба «Периодизация и Тапер»: мост несёт showDate/дозу trial/трек/пик-неделю —
  // приёмник сохраняет их в meta.notes (тренерские заметки в PDF/CSV) + revisions. Без extras — как было.
  const extraLines: string[] = [];
  if (typeof payload.data.showDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.data.showDate))
    extraLines.push(`Шоу/старт: ${payload.data.showDate}`);
  if (Number.isFinite(Number(payload.data.carbDoseGPerKg)) && Number(payload.data.carbDoseGPerKg) > 0)
    extraLines.push(`Доза trial: ${Number(payload.data.carbDoseGPerKg)} г/кг`);
  if (payload.data.postShowTrack === 'recovery' || payload.data.postShowTrack === 'reverse')
    extraLines.push(`Post-show трек: ${payload.data.postShowTrack}`);
  if (typeof payload.data.peakCycleId === 'string' && payload.data.peakCycleId)
    extraLines.push(`Пик-цикл: ${payload.data.peakCycleId}`);
  if (extraLines.length > 0) {
    const stamp = `🏁 Пик (${extraLines.join(' · ')})`;
    const prevNotes = typeof p.meta.notes === 'string' ? p.meta.notes : '';
    const notes = prevNotes.includes(stamp) ? prevNotes : prevNotes ? prevNotes + '\n' + stamp : stamp;
    const revisions = [...(p.meta.revisions ?? []), { ts: new Date().toISOString(), note: stamp }].slice(-50);
    update({ bb: { ...p.bb, weeks }, meta: { ...p.meta, notes, revisions } });
  } else {
    update({ bb: { ...p.bb, weeks } });
  }
  showToast('🔗 Пиковая неделя: ' + payload.label);
};

/** Методики энциклопедии применимы ТОЛЬКО к ручному редактору ББ-программы (kind 'methodology'). */
const VALID_LOAD_STRATEGIES = new Set(['double_progression', 'linear', 'wave', 'rpe_based']);
const methodologyHandler: Handler = (payload, { program: p, update, showToast }) => {
  // 3.6 (план BB-AUTO-EXHAUSTIVE): без ББ-программы (ПЛ/гибрид/авто) — честная подпись,
  // а не тихий no-op. Методика из энциклопедии — «только ручной редактор ББ».
  if (!p.bb) {
    showToast('📚 Методика — только для ручного редактора ББ-программы: план не изменён (' + payload.label + ')');
    return;
  }
  const methodName = String(payload.data?.methodName ?? '');
  // Название карточки-методики (напр. «Gironda 8×8») — это подсказка, а не стратегия
  // прогрессии. Пишем loadStrategy только при точном совпадении с каноном.
  if (!VALID_LOAD_STRATEGIES.has(methodName)) {
    showToast('📚 Карточка-подсказка (стратегия прогрессии не менялась): ' + payload.label);
    return;
  }
  const prog = {
    ...(p.bb.progression ?? {
      loadStrategy: 'double_progression' as const,
      deloadProtocol: 'pump',
      intensityTechniques: ['none'],
    }),
    loadStrategy: methodName as import('../../../engines/user-program/user-program.types').LoadStrategy,
  };
  update({ bb: { ...p.bb, progression: prog } });
  showToast('🔗 Методика прогрессии: ' + payload.label);
};

const programHandler: Handler = (payload, { onChange, showToast }) => {
  try {
    // Готовая UserProgram из «Сборки цикла» Годового планировщика.
    const direct = payload.data.program as UserProgram | undefined;
    if (direct && direct.meta && (direct.bb || direct.pl || direct.hybrid || direct.arm)) {
      onChange(direct);
      showToast('🔗 Собранный цикл загружен: ' + payload.label);
      return;
    }
    const cycleId = payload.data.id ?? payload.data.meta?.id;
    let cloned: UserProgram | null = null;
    if (cycleId && typeof cycleId === 'string') {
      cloned = cloneFromCycle(cycleId);
    }
    if (!cloned && payload.data.meta) {
      const fullProg = cycleTemplateToFullProgram(payload.data);
      if (fullProg) cloned = cloneFromLibrary(fullProg);
    }
    if (cloned) {
      onChange(cloned);
      showToast('🔗 Программа загружена: ' + payload.label);
    } else {
      showToast('⚠ Программа не найдена: ' + payload.label);
    }
  } catch {
    showToast('⚠ Не удалось загрузить программу: ' + payload.label);
  }
};

const designHandler: Handler = (payload, { program: p, dir, update, onChange, showToast, tprofile }) => {
  if (!payload.data?.design) return;
  try {
    const design = payload.data.design as MacrocycleDesign;
    const fillExercises: boolean = !!payload.data.fillExercises;
    const daysPerWeek: number = payload.data.daysPerWeek ?? 4;
    if (dir === 'bb' && p.bb) {
      const existingWeeks = p.bb.weeks;
      const remapped = applyDesignPhasesToWeeks(existingWeeks, design);
      const linked = linkDesignToProgram(p, design);
      update({ bb: { ...p.bb, weeks: remapped }, meta: linked.meta });
      // MC-10 FIX: detailed toast with stats
      const phaseCounts = design.blocks.reduce(
        (acc, b) => {
          acc[b.phaseKey] = (acc[b.phaseKey] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>,
      );
      const phaseSummary = Object.entries(phaseCounts)
        .map(
          ([phase, count]) =>
            `${DESIGNER_PHASE_VISUAL[phase as keyof typeof DESIGNER_PHASE_VISUAL]?.label || phase}: ${count}`,
        )
        .join(', ');
      showToast(
        `🔗 Фазы дизайнера применены: ${design.totalWeeks} нед, ${ruCount(design.blocks.length, RU_BLOCKS)} (${phaseSummary}) · 🎨 привязан`,
      );
    } else {
      const weeks = designerToUserWeeks(design, {
        fillExercises,
        level: p.meta.level,
        goal: p.meta.goal,
        daysPerWeek,
        equipment: p.bb?.constraints?.equipment ?? [],
        weakPoints: (tprofile.weakPoints ?? []) as string[],
      });
      // MC-7 FIX: Handle empty weeks or null fallback
      if (!weeks || weeks.length === 0) {
        showToast('⚠ Ошибка: не удалось создать недели из дизайна. Проверьте параметры дизайна.');
        return;
      }
      const blank = createBlank('bb');
      const newProg: UserProgram = {
        ...blank,
        meta: {
          ...blank.meta,
          title: design.name + ' (дизайн)',
          weeks: design.totalWeeks,
          goal: design.sport === 'powerlifting' ? 'powerlifting' : 'hypertrophy',
        },
        bb: { ...blank.bb!, weeks },
      };
      onChange(linkDesignToProgram(newProg, design));
      // MC-10 FIX: detailed toast with stats
      const phaseCounts = design.blocks.reduce(
        (acc, b) => {
          acc[b.phaseKey] = (acc[b.phaseKey] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>,
      );
      const phaseSummary = Object.entries(phaseCounts)
        .map(
          ([phase, count]) =>
            `${DESIGNER_PHASE_VISUAL[phase as keyof typeof DESIGNER_PHASE_VISUAL]?.label || phase}: ${count}`,
        )
        .join(', ');
      showToast(
        `🔗 Дизайн применён как новая программа: ${design.totalWeeks} нед, ${ruCount(design.blocks.length, RU_BLOCKS)} (${phaseSummary})${fillExercises ? ' + упражнения' : ''}`,
      );
    }
  } catch (e) {
    showToast('⚠ Не удалось применить дизайн: ' + (e as Error)?.message);
  }
};

const macrocycleHandler: Handler = (payload, { program: p, onChange, showToast, tprofile, recovery }) => {
  if (!payload.data?.macro) return;
  try {
    const macro = payload.data.macro as Macrocycle;
    const newProg = macrocycleToBBProgram(macro, {
      level: payload.data.level ?? p.meta.level,
      goal: payload.data.goal ?? p.meta.goal,
      daysPerWeek: payload.data.daysPerWeek ?? p.meta.daysPerWeek,
      weakPoints: (tprofile.weakPoints ?? []) as string[],
      equipment: p.bb?.constraints?.equipment ?? [],
      trainingFocus: p.meta.trainingFocus,
      bodyFat: recovery?.bodyFat,
      leanMass: recovery?.leanMass,
      hrvMs: recovery?.hrvMs,
      sleepHours: recovery?.sleepHours,
      stressLevel: recovery?.stressLevel,
      labMrvMultiplier: recovery?.labMrvMultiplier,
    });
    onChange(newProg);
    showToast('🔗 Макроцикл применён как ББ-программа: ' + payload.label);
  } catch (e) {
    showToast('⚠ Не удалось применить макроцикл: ' + (e as Error)?.message);
  }
};

/* ─── Годовой план: блок → ручной редактор (и обратно при сохранении) ─────── */

export const ANNUAL_BLOCK_PENDING_KEY = 'he_annual_block_pending';

/** Открытая ссылка «блок годового плана ↔ редактируемая программа». */
export function getPendingAnnualBlock(): { blockKey: string; ts: number; programId?: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(ANNUAL_BLOCK_PENDING_KEY) || 'null');
    if (!v || typeof v.blockKey !== 'string' || !Number.isFinite(Number(v.ts))) return null;
    return {
      blockKey: v.blockKey,
      ts: Number(v.ts),
      ...(typeof v.programId === 'string' ? { programId: v.programId } : {}),
    };
  } catch {
    return null;
  }
}

export function clearPendingAnnualBlock(): void {
  try {
    localStorage.removeItem(ANNUAL_BLOCK_PENDING_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Завершить импорт: отредактированная программа возвращается в блок годового
 * плана (updateAnnualBlockWeeks — блок 'built', не stale). Вызывается при
 * сохранении программы в ручном конструкторе.
 */
export function completeAnnualBlockImport(program: UserProgram): boolean {
  const pending = getPendingAnnualBlock();
  if (!pending) return false;
  try {
    const plan: AnnualTrainingPlan | null = loadAnnualTrainingPlan();
    if (!plan) return false;
    const target = plan.blocks.find((b) => b.ref.blockKey === pending.blockKey);
    if (!target) return false;
    if (pending.programId && pending.programId !== program.meta.id) return false;
    const next = importProgramIntoAnnualBlock(plan, pending.blockKey, program);
    if (next === plan) return false;
    const saved = saveAnnualTrainingPlan(next);
    const persisted = loadAnnualTrainingPlan();
    if (!persisted || persisted.updatedAt !== saved.updatedAt) return false;
    window.dispatchEvent(
      new CustomEvent('he-annual-training-plan-updated', {
        detail: { planId: next.id, blockKey: pending.blockKey, status: next.status },
      }),
    );
    return true;
  } finally {
    clearPendingAnnualBlock();
  }
}

const annualBlockHandler: Handler = (payload, { onChange, showToast }) => {
  if (!payload.data?.blockKey) return;
  try {
    const prog = payload.data.program as UserProgram | undefined;
    if (prog && (prog.bb || prog.pl || prog.hybrid || prog.arm)) {
      onChange(prog);
      try {
        localStorage.setItem(
          ANNUAL_BLOCK_PENDING_KEY,
          JSON.stringify({ blockKey: payload.data.blockKey, programId: prog.meta.id, ts: Date.now() }),
        );
      } catch {
        /* ignore */
      }
      showToast(
        '🔗 Блок годового плана открыт в редакторе — после правок сохраните программу, изменения вернутся в блок',
      );
      return;
    }
    showToast('⚠ Блок не собран — сначала соберите его в годовой панели («⚙️ Собрать блок»)');
  } catch (e) {
    showToast('⚠ Не удалось открыть блок: ' + (e as Error)?.message);
  }
};

/**
 * Ключ заметки «кардио → питание». Единый источник — контрактный модуль
 * `cardio-nutrition-contract.engine` (там же reader и переключатель «учитывать»).
 */
export { CARDIO_KCAL_NOTE_KEY } from '../../../engines/lms/cardio-nutrition-contract.engine';
export const BB_NUTRITION_NOTE_KEY = 'he_bb_nutrition_note';

/**
 * handler kind='bb_nutrition': передаёт ББ-план в планировщик питания —
 * калораж/белок (payload.kcal/proteinG), трен-дни недели для циклирования
 * углеводов (payload.trainDays), недельный объём (weeklySets), сплит.
 * Пишет заметку в localStorage (he_bb_nutrition_note) + копирует текст в буфер.
 */
const bbNutritionHandler: Handler = (payload, { showToast }) => {
  const d = payload.data as {
    kcal?: number;
    proteinG?: number;
    trainDays?: number[];
    heavyDays?: number[];
    insulinIU?: number;
    insulinCarbsG?: number;
    weeklySets?: number;
    splitId?: string;
    weightKg?: number;
    sex?: 'male' | 'female';
    goal?: string;
  };
  const kcal = typeof d?.kcal === 'number' ? d.kcal : undefined;
  const proteinG = typeof d?.proteinG === 'number' ? d.proteinG : undefined;
  const trainDays = Array.isArray(d?.trainDays) ? d.trainDays : [];
  const heavyDays = Array.isArray(d?.heavyDays) ? d.heavyDays : [];
  const insulinIU = typeof d?.insulinIU === 'number' && d.insulinIU > 0 ? d.insulinIU : undefined;
  const insulinCarbsG = typeof d?.insulinCarbsG === 'number' && d.insulinCarbsG > 0 ? d.insulinCarbsG : undefined;
  const weeklySets = typeof d?.weeklySets === 'number' ? d.weeklySets : undefined;
  const trainDaysLabel = trainDays.length
    ? `Трен-дни: ${trainDays.map((day) => ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][day - 1] ?? day).join(', ')} — углеводы выше в трен-дни, ниже в отдых.`
    : '';
  const goalLabelMap: Record<string, string> = {
    mass: 'масса',
    hypertrophy: 'гипертрофия',
    cut: 'сушка',
    recomp: 'рекомпозиция',
    maintenance: 'поддержание',
    strength_mass: 'сила+масса',
    strength: 'сила',
  };
  const basisLabel =
    typeof d?.weightKg === 'number' && d.weightKg > 0
      ? `Основа расчёта: вес ${d.weightKg} кг · цель ${d.goal ? goalLabelMap[d.goal] || d.goal : '—'} · ${d.sex === 'female' ? 'жен' : d.sex === 'male' ? 'муж' : 'пол не указан'} (ориентир; уточните в планировщике).`
      : '';
  const insulinLabel = insulinCarbsG
    ? `Окно инсулина (${insulinIU ?? '?'} МЕ): ≥${insulinCarbsG} г быстрых углеводов в трен-день.`
    : '';
  const kcalLabel = kcal ? `Целевой калораж: ~${kcal} ккал/день.` : '';
  const proteinLabel = proteinG ? `Белок: ~${proteinG} г/день.` : '';
  const volumeLabel = weeklySets ? `Недельный объём: ${ruAdjCount(weeklySets, RU_ADJ_WORKING, RU_SETS)}.` : '';
  const text = [
    '🍽 Питание для ББ-плана:',
    kcalLabel,
    proteinLabel,
    volumeLabel,
    trainDaysLabel,
    insulinLabel,
    basisLabel,
  ]
    .filter(Boolean)
    .join('\n');
  try {
    localStorage.setItem(
      BB_NUTRITION_NOTE_KEY,
      JSON.stringify({
        kcal,
        proteinG,
        trainDays,
        heavyDays,
        insulinIU,
        insulinCarbsG,
        weeklySets,
        splitId: d?.splitId,
        weightKg: d?.weightKg,
        sex: d?.sex,
        goal: d?.goal,
        text,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    /* ignore */
  }
  try {
    void copyOrShareText(text, 'ББ-план → питание');
  } catch {
    /* ignore */
  }
  showToast(
    `🍽 ББ-план передан в питание: ${kcalLabel ? '~' + kcal + ' ккал · ' : ''}${proteinG ? proteinG + ' г белка · ' : ''}${trainDays.length ? trainDays.length + ' трен-дня/нед' : 'сплит'}`,
  );
};

/**
 * handler kind='cardio': передаёт расход кардио в питание —
 * считает среднее ккал/нед цикла + факт за сегодня, пишет заметку
 * в localStorage (he_cardio_kcal_note) и копирует текст в буфер.
 */
const cardioHandler: Handler = (payload, { showToast }) => {
  const cycleId = typeof payload.data?.cycleId === 'string' ? payload.data.cycleId : undefined;
  try {
    const cycle = cycleId ? loadCardioCycles().find((c) => c.id === cycleId) : loadActiveCardioCycle();
    if (!cycle) {
      showToast('⚠ Кардио-цикл не найден — соберите его в кардио-конструкторе');
      return;
    }
    const p = cardioToNutritionPayload(cycle, loadCardioLog());
    // Контракт (weeklyKcal/todayKcal/confidence/include) — единственная запись,
    // которую читает питание. Раньше писались только два числа, и ключ был мёртв.
    const contract = publishCardioKcalContract(cycle);
    try {
      void copyOrShareText(contract.text, 'Расход кардио → питание');
    } catch {
      /* ignore */
    }
    showToast(
      `🍽 Расход кардио передан в питание: ~${p.avgKcalPerWeek} ккал/нед · сегодня ${p.todayMinutes} мин${p.todayKcal > 0 ? ' · ' + p.todayKcal + ' ккал' : ''} · уверенность ${Math.round(contract.confidence * 100)}%`,
    );
  } catch (e) {
    showToast('⚠ Ошибка передачи в питание: ' + (e as Error)?.message);
  }
};

/** P0-3: Dispatch table — maps PlannerApplyKind to handler function. */
export const BRIDGE_HANDLERS: Record<string, Handler> = {
  split: splitHandler,
  pri: priHandler,
  weakpoints: weakpointsHandler,
  limiter: limiterHandler,
  pm: pmHandler,
  tempo: tempoHandler,
  tempo_rollback: tempoRollbackHandler,
  rir: rirHandler,
  deload: deloadHandler,
  volume: volumeHandler,
  peak: peakHandler,
  methodology: methodologyHandler,
  program: programHandler,
  design: designHandler,
  macrocycle: macrocycleHandler,
  annual_block: annualBlockHandler,
  cardio: cardioHandler,
  bb_nutrition: bbNutritionHandler,
};

/** Apply a bridge payload using the dispatch table. Returns true if a handler matched.
 *  F6: universal try/catch wrapper — prevents crashes from malformed payload.data. */
export function applyBridgePayloadDispatch(payload: PlannerApply, ctx: BridgeCtx): boolean {
  const handler = BRIDGE_HANDLERS[payload.kind];
  if (handler) {
    try {
      handler(payload, ctx);
    } catch (e) {
      ctx.showToast('⚠ Ошибка применения: ' + payload.label + ' (' + (e as Error)?.message + ')');
    }
    return true;
  }
  ctx.showToast('🔗 Рекомендация: ' + payload.label + ' (не применима к ' + ctx.dir.toUpperCase() + ')');
  return false;
}
