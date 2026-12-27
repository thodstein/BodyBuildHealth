/**
 * manual-volume.engine.ts — PRO-объём для ручного конструктора.
 *
 * Единственное место где ручной план считает effective объём (direct + indirect),
 * per-head дельты, пер-упражнение кап 5/8, сессионные капы 24/40/60 и недельный бюджет 112/220.
 * Повторяет логику bb-volume / bb-builder чтобы ручник не расходился с авто.
 */

import { getVolumeLandmarks } from '../volume-landmarks.engine';
import {
  normalizeBBMuscle,
  indirectMuscleContributions,
  perExerciseCap,
  sessionLimitsFor,
  computeBBWeeklyBudget,
  IGNORE_BUDGET_MUSCLES,
} from '../bb/bb-volume.engine';
import type {
  UserProgram,
  UserWeek,
  UserSession,
  UserBlock,
  UserSet,
  Phase,
  PLWeek,
} from '../user-program/user-program.types';
import type { SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import { getCycleById } from '../../data/lms-cycles/lms-cycle-index';
import { lmsCycleToSchedule, expandCycleWeeks, lmsDefaultDayOfWeek } from '../lms/lms-to-pl';
import { hybridPlDowBySession, hybridPlEmbeddedInBbWeeks } from './hybrid-export.shared';

/** Какие мышцы считаем per-head (не агрегатом). */
const PER_HEAD_MUSCLES = new Set([
  'delt_front',
  'delt_mid',
  'delt_rear',
  'chest_upper',
  'chest_lower',
  'back_width',
  'back_thickness',
  'quads',
  'hamstrings',
  'glutes',
]);

function normMuscle(m: string): string {
  const v = (m || '').toLowerCase().trim();
  // Не коллапсируем delt_* — per-head
  if (v.startsWith('delt_')) return v;
  if (v === 'delt') return 'delt_mid';
  // Остальные коллапсы минимальны
  if (v === 'forearms' || v === 'forearm') return 'forearms';
  if (v === 'traps') return 'traps';
  if (v === 'calves' || v === 'calf') return 'calves';
  if (v === 'abs' || v === 'core') return 'abs';
  return normalizeBBMuscle(v);
}

/**
 * Эффективная головка дельты для shoulders-блока по имени упражнения.
 * Возвращает null, если имя не позволяет отнести упражнение к конкретной головке.
 */
export function shoulderHeadForBlock(exerciseName?: string): 'delt_front' | 'delt_mid' | 'delt_rear' | null {
  const nm = (exerciseName || '').toLowerCase();
  if (/задн|rear|обратн|к лицу|тяга.*лиц|лиц.*тяга|face.*pull/i.test(nm)) return 'delt_rear';
  // «Перед собой» / front raise — передняя головка, а не средняя (иначе «Махи ... перед собой»
  // и «Front Raise» падали в delt_mid по слову «мах»/«raise»).
  if (/перед собой|front|передн/i.test(nm)) return 'delt_front';
  if (/жим|press|армей|overhead|военный/i.test(nm) && !/мах|lateral/i.test(nm)) return 'delt_front';
  if (/мах|lateral|отведен|raise/i.test(nm)) return 'delt_mid';
  return null;
}

function contributionForBlock(
  block: UserBlock,
): Array<{ muscle: string; effective: number; direct: number; coeff: number }> {
  // Разминочный активатор — не рабочий подход: не входит ни в объём, ни в caps/бюджет.
  if (block.warmupActivator === true) return [];
  const sets = block.sets?.length || 0;
  if (!sets) return [];
  const directRaw = normMuscle(block.muscle || 'other');
  const direct = directRaw || 'other';
  const rir = block.sets?.[0]?.rir ?? 2;
  // fatigueWeighted не нужен для MEV/MRV cap, но учитываем rir для effective?
  const result: Array<{ muscle: string; effective: number; direct: number; coeff: number }> = [
    { muscle: direct, effective: sets, direct: sets, coeff: 1 },
  ];
  // indirect через bb-volume (использует имя упражнения и тип)
  const fakeEx: any = {
    name: block.exerciseName,
    type: block.type === 'compound' ? 'compound' : block.type === 'isolation' ? 'isolation' : 'accessory',
    muscle: direct,
    rir,
  };
  const isIsolation = /разгибан|сгибан|curl|raise|fly|мах|развод|шраг|pushdown|crunch|скручив/i.test(
    (block.exerciseName || '').toLowerCase(),
  );
  if (isIsolation && block.type === 'isolation') {
    // изоляция не даёт indirect (как в bb-volume)
  } else {
    for (const sec of indirectMuscleContributions(fakeEx)) {
      const mu = normMuscle(sec.muscle);
      if (!mu || mu === direct) continue;
      result.push({ muscle: mu, effective: sets * sec.coefficient, direct: 0, coeff: sec.coefficient });
    }
  }
  // Дельты per-head: shoulders direct (включая изоляцию — у неё indirect нет, но direct
  // всё равно относится к конкретной головке) разбиваем эвристикой имени.
  if (direct === 'shoulders') {
    const head = shoulderHeadForBlock(block.exerciseName);
    if (head) result[0].muscle = head;
  }
  return result;
}

export interface ManualVolumeWeek {
  week: number;
  phase: string;
  deload: boolean;
  sessions: Array<{
    sessionIdx: number;
    name: string;
    directSets: number;
    effectiveSets: number;
    exerciseCount: number;
  }>;
  totals: Record<string, { direct: number; effective: number }>;
}

export interface ManualVolumeAnalysis {
  weeks: ManualVolumeWeek[];
  /** Пиковый effective по мышце за весь мезоцикл */
  peakEffective: Record<string, number>;
  peakDirect: Record<string, number>;
  avgEffective: Record<string, number>;
  avgDirect: Record<string, number>;
  weeklyBudget: number;
  sessionLimits: { weeklyWorkingSets: number; maxWorkingSets: number; maxExercises: number };
  /** issues для валидации */
  issues: { level: 'error' | 'warning' | 'info'; code: string; message: string; muscle?: string; week?: number }[];
  perExerciseCaps: Array<{ exercise: string; muscle: string; sets: number; cap: number; week: number }>;
}

/**
 * Кэш «сырого» вклада одной недели (не зависит от level/опций, кроме per-exercise cap,
 * который проверяется уже на агрегации). Ключ — объект недели (редактор заменяет недели
 * иммутабельно, поэтому 51 из 52 недель переиспользуют кэш) + сигнатура содержимого:
 * она ловит и in-place мутации (push/mutation полей), которые иначе дали бы устаревший результат.
 */
interface ManualVolumeWeekBase {
  sig: string;
  sessions: ManualVolumeWeek['sessions'];
  totals: Record<string, { direct: number; effective: number }>;
  budgetEntries: Array<[string, { direct: number; effective: number }]>;
  weekTotalEffective: number;
  blockSets: Array<{ exercise: string; muscle: string; sets: number }>;
}

const weekBaseByObject = new WeakMap<UserWeek, ManualVolumeWeekBase>();
/** Bounded-кэш по сигнатуре: переживает клонирование недель (например, validateProgram
 *  с фильтром warmup-активаторов создаёт новые объекты недель с тем же содержимым). */
const WEEK_SIG_CACHE_LIMIT = 512;
const weekBaseBySig = new Map<string, ManualVolumeWeekBase>();

function appendSigField(parts: string[], value: unknown): void {
  const s = value == null ? '' : String(value);
  parts.push(String(s.length), ':', s, '|');
}

function weekBaseSignature(w: UserWeek): string {
  const parts: string[] = [];
  const sessions = w.sessions ?? [];
  parts.push(String(sessions.length), '|');
  for (const s of sessions) {
    appendSigField(parts, s?.name);
    const blocks = s?.blocks ?? [];
    parts.push(String(blocks.length), '|');
    for (const b of blocks) {
      appendSigField(parts, b?.muscle);
      appendSigField(parts, b?.type);
      appendSigField(parts, b?.exerciseName);
      parts.push(String(b?.sets?.length ?? 0), '|');
      // Флаг активатора влияет на вклад блока (исключается из объёма) — обязан ломать кэш.
      parts.push(b?.warmupActivator === true ? 'w' : '-', '|');
    }
  }
  return parts.join('');
}

function computeWeekBase(w: UserWeek): ManualVolumeWeekBase {
  const sessions: ManualVolumeWeek['sessions'] = [];
  const totals: Record<string, { direct: number; effective: number }> = {};
  const blockSets: Array<{ exercise: string; muscle: string; sets: number }> = [];
  const weekSessions = w.sessions ?? [];
  for (let si = 0; si < weekSessions.length; si++) {
    const s = weekSessions[si];
    let sessDirect = 0;
    let sessEffective = 0;
    let exerciseCount = 0;
    for (const b of s.blocks ?? []) {
      if (b.warmupActivator === true) continue;
      exerciseCount++;
      const contribs = contributionForBlock(b);
      for (const c of contribs) {
        if (!totals[c.muscle]) totals[c.muscle] = { direct: 0, effective: 0 };
        if (c.coeff === 1) {
          totals[c.muscle].direct += c.direct;
          totals[c.muscle].effective += c.effective;
        } else {
          totals[c.muscle].effective += c.effective;
        }
      }
      const directSets = b.sets?.length || 0;
      sessDirect += directSets;
      sessEffective += directSets;
      if (directSets > 0) blockSets.push({ exercise: b.exerciseName, muscle: b.muscle, sets: directSets });
    }
    sessions.push({
      sessionIdx: si,
      name: s.name,
      directSets: sessDirect,
      effectiveSets: sessEffective,
      exerciseCount,
    });
  }
  const budgetEntries: Array<[string, { direct: number; effective: number }]> = [];
  let weekTotalEffective = 0;
  for (const [mu, val] of Object.entries(totals)) {
    if (IGNORE_BUDGET_MUSCLES.has(mu)) continue;
    weekTotalEffective += val.effective;
    budgetEntries.push([mu, val]);
  }
  return { sig: '', sessions, totals, budgetEntries, weekTotalEffective, blockSets };
}

function getWeekBase(w: UserWeek): ManualVolumeWeekBase {
  const sig = weekBaseSignature(w);
  const byObject = weekBaseByObject.get(w);
  if (byObject && byObject.sig === sig) return byObject;
  let base = weekBaseBySig.get(sig);
  if (!base) {
    base = computeWeekBase(w);
    base.sig = sig;
    if (weekBaseBySig.size >= WEEK_SIG_CACHE_LIMIT) {
      const oldest = weekBaseBySig.keys().next().value;
      if (oldest !== undefined) weekBaseBySig.delete(oldest);
    }
    weekBaseBySig.set(sig, base);
  }
  weekBaseByObject.set(w, base);
  return base;
}

/** LMS-группа цикла (ПР/ЖМ/ТГ…) → мышечный ключ BB-ориентиров (ЖМ→грудь,
 *  ПР→квадрицепсы как тяжёлый squat в embedded-hybrid, ТГ→спина; вторичные
 *  бицепс бедра/ягодицы добавляет indirect по имени упражнения). */
export const LMS_GROUP_TO_MUSCLE: Record<string, string> = {
  жм: 'chest',
  жим: 'chest',
  грудь: 'chest',
  // ПР в PL-циклах — приседания/жим ногами; вклад в бицепс бедра/ягодицы
  // добавляют indirect-коэффициенты по имени упражнения (bb-volume).
  пр: 'quads',
  ноги: 'quads',
  тг: 'back',
  тяга: 'back',
  спина: 'back',
  плечи: 'shoulders',
  руки: 'arms',
};
const KNOWN_VOLUME_MUSCLES = new Set([
  'chest',
  'back',
  'legs',
  'shoulders',
  'arms',
  'core',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'biceps',
  'triceps',
  'traps',
  'forearms',
]);

/** LMS-группа → мышечный ключ BB-ориентиров. Общий для объёма и quality. */
export function lmsGroupToMuscleKey(group: string): string | undefined {
  const g = (group || '').trim().toLowerCase();
  if (!g) return undefined;
  if (LMS_GROUP_TO_MUSCLE[g]) return LMS_GROUP_TO_MUSCLE[g];
  return KNOWN_VOLUME_MUSCLES.has(g) ? g : undefined;
}

/** Фаза недели LMS-цикла по авторской разметке (sourcePhases/phases) или period. */
function lmsWeekPhase(cycle: SRCycleTemplate, weekNumber: number): { phase: Phase; deload: boolean } {
  const blocks = cycle.meta.sourcePhases?.length ? cycle.meta.sourcePhases : cycle.meta.phases;
  const block = blocks?.find((b) => weekNumber >= b.weekStart && weekNumber <= b.weekEnd);
  let phase: Phase = 'accumulation';
  if (block?.phase === 'deload') phase = 'deload';
  else if (block?.phase === 'peak') phase = 'peaking';
  else if (block?.phase === 'build') phase = 'intensification';
  else if (block?.phase === 'base') phase = 'accumulation';
  else if (cycle.meta.deloadWeeks?.includes(weekNumber)) phase = 'deload';
  else if (cycle.meta.period === 'peak') phase = 'peaking';
  const deload = phase === 'deload' || cycle.meta.deloadWeeks?.includes(weekNumber) === true;
  return { phase, deload };
}

/**
 * Развёрнутые недели LMS-цикла в форме UserWeek для объёма hybrid формы (2).
 * Подходы/имена/группы берёт из `lmsCycleToSchedule`, маппит группы в BB-мышцы;
 * упражнения без BB-ориентира (ОФП/СФП) пропускаются, чтобы не создавать
 * выдуманные мышечные ключи в бюджете.
 */
function lmsCycleToVolumeWeeks(
  cycleId: string,
  cycle: SRCycleTemplate,
  workMax: { squat?: number; bench?: number; dead?: number },
  dowBySession: Record<number, number> | ((weekNumber: number) => Record<number, number>),
  totalWeeks: number,
): UserWeek[] {
  if (totalWeeks < 1) return [];
  // Недели сверх длины цикла повторяют цикл по кругу (1..N), как в
  // manual-export-pro.engine.ts: lmsCycleToSchedule/фаза недели ждут номер
  // недели ЦИКЛА, а не абсолютный номер недели программы (иначе недели >N
  // выпадали из объёма, а фаза/делод считались неверно).
  const cycleWeeks = Math.max(1, expandCycleWeeks(cycle).length || cycle.meta.weeks || 1);
  const weeks: UserWeek[] = [];
  for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
    const cycleWeek = ((weekNumber - 1) % cycleWeeks) + 1;
    const dow = typeof dowBySession === 'function' ? dowBySession(weekNumber) : dowBySession;
    const days = lmsCycleToSchedule(cycleId, workMax, dow, cycleWeek);
    if (days.length === 0) break;
    const { phase, deload } = lmsWeekPhase(cycle, cycleWeek);
    const sessions: UserSession[] = [];
    for (let di = 0; di < days.length; di++) {
      const day = days[di];
      const blocks: UserBlock[] = [];
      for (let ei = 0; ei < day.exercises.length; ei++) {
        const e = day.exercises[ei];
        const muscle = lmsGroupToMuscleKey(e.muscleGroup);
        if (!muscle) continue;
        const sets: UserSet[] = e.sets.flatMap((set) =>
          Array.from({ length: Math.max(1, Number(set.sets) || 1) }, () => {
            const out: UserSet = { reps: set.reps, rir: set.rir };
            if (set.weight > 0) out.weight = set.weight;
            if (set.pct > 0) out.pctOf1RM = set.pct;
            return out;
          }),
        );
        if (sets.length === 0) continue;
        blocks.push({
          id: `lms-w${weekNumber}-d${di}-b${ei}`,
          type: 'compound',
          exerciseName: e.name,
          muscle,
          role: 'primary',
          sets,
        });
      }
      if (blocks.length === 0) continue;
      const rawDow = dow[di];
      const validDow = Number.isInteger(rawDow) && rawDow >= 0 && rawDow <= 6;
      sessions.push({
        id: `lms-w${weekNumber}-d${di}`,
        name: day.dowLabel ? `${day.label} (${day.dowLabel})` : day.label,
        dayOfWeek: validDow ? rawDow : lmsDefaultDayOfWeek(di),
        focus: '',
        blocks,
      });
    }
    if (sessions.length === 0) continue;
    weeks.push({ week: weekNumber, phase, deload, sessions });
  }
  return weeks;
}

/**
 * Недели hybrid для анализа объёма:
 *  - форма (1) (embedded, `plInBbWeeks`/старый focus-признак): только bbWeeks,
 *    тяжёлые ПЛ-дни уже внутри — цикл не разворачиваем повторно;
 *  - форма (2) (`bbWeeks` — только ББ-дни, сила в `plRef.sourceCycleId`):
 *    объединяем по номеру недели bbWeeks + синтезированные недели LMS-цикла
 *    (как в экспорте/`manual-export-pro.engine.ts`), иначе объём/качество
 *    игнорировали 3 тяжёлых ПЛ-дня и показывали ложный недобор.
 */
function hybridWeeksForVolume(program: UserProgram): UserWeek[] {
  const hybrid = program.hybrid;
  if (!hybrid) return [];
  const bbWeeks = Array.isArray(hybrid.bbWeeks) ? hybrid.bbWeeks : [];
  if (hybridPlEmbeddedInBbWeeks(hybrid)) return bbWeeks;
  const cycleId = hybrid.plRef?.sourceCycleId;
  if (!cycleId) return bbWeeks;
  const cycle = getCycleById(cycleId);
  if (!cycle) return bbWeeks;
  // available-канон: meta.weeks доверяем только в пределах раскладки цикла;
  // явный weeksOverride (>0, finite) не клампим к раскладке (round, потолок 1..52),
  // 0/NaN/отрицательный — fallback, тот же расчёт, что в экспорте/PDF/ICS/program-runtime.
  const available = expandCycleWeeks(cycle).length;
  const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  const fallback = available > 0 ? Math.min(declared, available) : declared;
  const override = hybrid.weeksOverride;
  const totalWeeks =
    typeof override === 'number' && Number.isFinite(override) && override > 0
      ? Math.max(1, Math.min(52, Math.round(override)))
      : Math.max(1, Math.min(52, fallback));
  const wm = hybrid.workMax;
  const plWeeks = lmsCycleToVolumeWeeks(
    cycleId,
    cycle,
    { squat: wm?.squat, bench: wm?.bench, dead: wm?.deadlift },
    (weekNumber) =>
      hybridPlDowBySession(hybrid, cycle.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3, weekNumber),
    totalWeeks,
  );
  if (plWeeks.length === 0) return bbWeeks;

  const bbByWeek = new Map<number, UserWeek>();
  for (const week of bbWeeks) bbByWeek.set(week.week, week);
  const plByWeek = new Map<number, UserWeek>();
  for (const week of plWeeks) plByWeek.set(week.week, week);
  const weekNumbers = [...new Set([...bbByWeek.keys(), ...plByWeek.keys()])].sort((a, b) => a - b);
  return weekNumbers.map((weekNumber) => {
    const bb = bbByWeek.get(weekNumber);
    const pl = plByWeek.get(weekNumber);
    const metaWeek = pl ?? bb;
    return {
      week: weekNumber,
      phase: metaWeek?.phase ?? 'accumulation',
      deload: metaWeek?.deload ?? false,
      ...(bb?.note !== undefined ? { note: bb.note } : {}),
      sessions: [...(bb?.sessions ?? []), ...(pl?.sessions ?? [])],
    };
  });
}

/** ПЛ-мышца упражнения custom-цикла: явная muscle, иначе lift (как в quality/экспорте). */
const PL_LIFT_TO_MUSCLE: Record<string, string> = { squat: 'legs', bench: 'chest', dead: 'back' };

function plExerciseMuscleKey(ex: { muscle?: unknown; lift?: unknown }): string | undefined {
  const rawMuscle = typeof ex?.muscle === 'string' ? ex.muscle.trim() : '';
  const lift = typeof ex?.lift === 'string' ? ex.lift.trim().toLowerCase() : '';
  const raw = rawMuscle || PL_LIFT_TO_MUSCLE[lift] || '';
  if (!raw) return undefined;
  const mapped = lmsGroupToMuscleKey(raw) ?? normMuscle(raw);
  return mapped && mapped !== 'other' ? mapped : undefined;
}

/** Custom-ПЛ недели → UserWeek[] для объёма: дни → сессии, упражнения → блоки,
 *  `PLSet.sets` разворачивается в N UserSet (подходы), группы маппятся в BB-мышцы. */
function customPlWeeksForVolume(weeks: PLWeek[]): UserWeek[] {
  const out: UserWeek[] = [];
  for (const w of weeks) {
    const sessions: UserSession[] = [];
    (w.days ?? []).forEach((d, di) => {
      const blocks: UserBlock[] = [];
      (d.exercises ?? []).forEach((ex, ei) => {
        const muscle = plExerciseMuscleKey(ex);
        if (!muscle) return;
        const sets: UserSet[] = [];
        for (const st of ex.sets ?? []) {
          const count = Math.max(1, Math.trunc(Number(st?.sets)) || 1);
          for (let i = 0; i < count; i++) {
            const set: UserSet = { reps: st.reps };
            if (typeof st.rir === 'number' && Number.isFinite(st.rir)) set.rir = st.rir;
            if (typeof st.pct === 'number' && Number.isFinite(st.pct) && st.pct > 0) set.pctOf1RM = st.pct;
            sets.push(set);
          }
        }
        if (sets.length === 0) return;
        blocks.push({
          id: `pl-w${w.week}-d${di}-b${ei}`,
          type: 'compound',
          exerciseName: ex.name || ex.lift || muscle,
          muscle,
          role: 'primary',
          sets,
        });
      });
      if (blocks.length === 0) return;
      sessions.push({
        id: `pl-w${w.week}-d${di}`,
        name: d.name || `День ${di + 1}`,
        focus: '',
        ...(typeof d.dayOfWeek === 'number' ? { dayOfWeek: d.dayOfWeek } : {}),
        blocks,
      });
    });
    if (sessions.length === 0) continue;
    out.push({
      week: w.week,
      phase: w.phase,
      deload: w.deload,
      ...(w.deloadApplied !== undefined ? { deloadApplied: w.deloadApplied } : {}),
      sessions,
    });
  }
  return out;
}

/**
 * Недели ПЛ-программы для объёма:
 *  - реальная LMS-ссылка (цикл найден): недели цикла с маппингом групп ПР/ЖМ/ТГ
 *    в BB-мышцы (тот же available-канон числа недель, что в экспорте/качестве);
 *  - custom-ПЛ / протухшая ссылка: `customWeeks` (зеркалит fallback экспорта).
 */
function plWeeksForVolume(program: UserProgram): UserWeek[] {
  const pl = program.pl;
  if (!pl) return [];
  const cycleId = pl.sourceCycleId;
  const cycle = cycleId ? getCycleById(cycleId) : undefined;
  if (cycle && cycleId) {
    const available = expandCycleWeeks(cycle).length;
    const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
    const totalWeeks = Math.max(1, Math.min(52, available > 0 ? Math.min(declared, available) : declared));
    const dowBySession: Record<number, number> = {};
    for (const s of pl.schedule ?? []) dowBySession[s.sessionIdx] = s.dayOfWeek;
    return lmsCycleToVolumeWeeks(cycleId, cycle, pl.workMax ?? {}, dowBySession, totalWeeks);
  }
  return customPlWeeksForVolume(pl.customWeeks ?? []);
}

/**
 * Главный анализатор объёма ручного плана.
 * Считает effective (direct + indirect) per-head, чекает капы.
 */
export function analyzeManualVolume(
  program: UserProgram,
  level: string,
  opts?: {
    onCourse?: boolean;
    /** Проход 17: классы препаратов и дозы — режим объёма общий (`bb-ped-profile`),
     *  иначе пептидный план судится натуральным бюджетом 112. */
    peds?: string[];
    pedDoses?: Record<string, number>;
    courseIntensity?: string;
    recoveryScore?: number;
    calorieSurplus?: number;
    proteinPerKg?: number;
    labMrvMultiplier?: number;
    trainingYears?: number;
    trainingVolumeMode?: 'standard' | 'high';
    patternId?: string;
  },
): ManualVolumeAnalysis {
  const weeksSrc: UserWeek[] =
    program.bb?.weeks ??
    program.arm?.weeks ??
    program.combat?.weeks ??
    (program.hybrid ? hybridWeeksForVolume(program) : undefined) ??
    (program.pl ? plWeeksForVolume(program) : undefined) ??
    [];
  const weeklyBudget = computeBBWeeklyBudget({
    onCourse: opts?.onCourse,
    peds: opts?.peds,
    pedDoses: opts?.pedDoses,
    courseIntensity: opts?.courseIntensity,
    recoveryScore: opts?.recoveryScore ?? 80,
    calorieSurplus: opts?.calorieSurplus,
    proteinPerKg: opts?.proteinPerKg,
    labMrvMultiplier: opts?.labMrvMultiplier,
  });
  const sessionLimits = sessionLimitsFor(
    {
      onCourse: opts?.onCourse,
      peds: opts?.peds,
      pedDoses: opts?.pedDoses,
      courseIntensity: opts?.courseIntensity,
      recoveryScore: opts?.recoveryScore ?? 80,
      calorieSurplus: opts?.calorieSurplus,
      proteinPerKg: opts?.proteinPerKg,
      labMrvMultiplier: opts?.labMrvMultiplier,
      level,
      trainingYears: opts?.trainingYears,
      trainingVolumeMode: opts?.trainingVolumeMode,
    },
    { id: opts?.patternId },
  );

  const weeks: ManualVolumeWeek[] = [];
  const peakEffective: Record<string, number> = {};
  const peakDirect: Record<string, number> = {};
  const sumEffective: Record<string, number> = {};
  const sumDirect: Record<string, number> = {};
  const issues: ManualVolumeAnalysis['issues'] = [];
  const perExerciseCaps: ManualVolumeAnalysis['perExerciseCaps'] = [];

  for (const w of weeksSrc) {
    const base = getWeekBase(w);
    const sessions = base.sessions.map((s) => ({ ...s }));
    for (const s of base.sessions) {
      // session cap check
      if (s.directSets > sessionLimits.maxWorkingSets) {
        issues.push({
          level: 'warning',
          code: 'SESSION_SETS_EXCEED',
          message: `Нед ${w.week} ${s.name}: ${s.directSets} сетов > лимита ${sessionLimits.maxWorkingSets}`,
          week: w.week,
        });
      }
      if (s.exerciseCount > sessionLimits.maxExercises) {
        issues.push({
          level: 'warning',
          code: 'SESSION_EX_EXCEED',
          message: `Нед ${w.week} ${s.name}: ${s.exerciseCount} упр > лимита ${sessionLimits.maxExercises}`,
          week: w.week,
        });
      }
    }
    // weekly budget: сумма effective по muscles вне IGNORE
    for (const [mu, val] of base.budgetEntries) {
      sumEffective[mu] = (sumEffective[mu] || 0) + val.effective;
      sumDirect[mu] = (sumDirect[mu] || 0) + val.direct;
      peakEffective[mu] = Math.max(peakEffective[mu] || 0, val.effective);
      peakDirect[mu] = Math.max(peakDirect[mu] || 0, val.direct);
    }
    // недельный бюджет — общий кап (warning)
    if (base.weekTotalEffective > weeklyBudget) {
      issues.push({
        level: 'warning',
        code: 'WEEKLY_BUDGET_EXCEED',
        message: `Нед ${w.week}: effective ${Math.round(base.weekTotalEffective)} > недельного бюджета ${weeklyBudget}`,
        week: w.week,
      });
    }
    // per-exercise cap зависит от level/trainingYears — проверяем на агрегации по кэшу блока
    for (const b of base.blockSets) {
      const cap = perExerciseCap(level, b.muscle, opts?.trainingYears);
      if (b.sets > cap) {
        perExerciseCaps.push({ exercise: b.exercise, muscle: b.muscle, sets: b.sets, cap, week: w.week });
      }
    }
    const totals: Record<string, { direct: number; effective: number }> = {};
    for (const [mu, val] of Object.entries(base.totals)) totals[mu] = { ...val };
    weeks.push({ week: w.week, phase: w.phase, deload: !!w.deload, sessions, totals });
  }

  const nWeeks = Math.max(1, weeks.length);
  const avgEffective: Record<string, number> = {};
  const avgDirect: Record<string, number> = {};
  for (const k of new Set([...Object.keys(sumEffective), ...Object.keys(sumDirect)])) {
    avgEffective[k] = Math.round((sumEffective[k] || 0) / nWeeks);
    avgDirect[k] = Math.round((sumDirect[k] || 0) / nWeeks);
  }

  // per-exercise cap issues
  for (const c of perExerciseCaps) {
    issues.push({
      level: 'warning',
      code: 'EXERCISE_CAP_EXCEED',
      message: `${c.exercise} (${c.muscle}): ${c.sets} сетов > капа ${c.cap} (нед ${c.week})`,
      muscle: c.muscle,
      week: c.week,
    });
  }

  return {
    weeks,
    peakEffective,
    peakDirect,
    avgEffective,
    avgDirect,
    weeklyBudget,
    sessionLimits,
    issues,
    perExerciseCaps,
  };
}

/** RIR drift: floor((phaseWeek-1)/2) — каждые 2 недели -1 RIR (как bb-builder). */
export function rirDriftForPhaseWeek(phaseWeek: number): number {
  return Math.floor(Math.max(0, phaseWeek - 1) / 2);
}

/** Phase rep shift: -1 каждые 2 недели внутри accumulation/intensification. */
export function phaseRepShift(phase: string, phaseWeek: number, isDeload: boolean): number {
  if (isDeload) return 0;
  if (phase === 'accumulation' || phase === 'intensification') return -Math.floor((phaseWeek - 1) / 2);
  return 0;
}

/** Tempo с учётом фазы — делегат в bb-tempo-rest. */
export { tempoFor } from '../bb/bb-tempo-rest';

/** Прогнозируемая пирамида разминки: bar×15→50%×10→70%×5→80%×3→90%×1 (как bb-builder buildWarmup). */
export function warmupPyramidFor(weight: number): Array<{ load: number; reps: number }> {
  if (!Number.isFinite(weight) || weight <= 0) return [];
  const out: Array<{ load: number; reps: number }> = [];
  out.push({ load: Math.round(20 * 10) / 10, reps: 15 }); // bar 20кг условно, но если weight<30 — просто % от weight
  // Если weight < 60 — упрощённая пирамида из % веса (как bb-builder)
  if (weight < 30) return [{ load: Math.round(weight * 0.5), reps: 10 }];
  const steps: Array<[number, number]> = [
    [0.5, 10],
    [0.7, 5],
    [0.8, 3],
  ];
  for (const [pct, reps] of steps) {
    if (weight * pct < 30) continue;
    out.push({ load: Math.round(weight * pct * 10) / 10, reps });
  }
  if (weight >= 100) out.push({ load: Math.round(weight * 0.9 * 10) / 10, reps: 1 });
  // Убрать bar если weight маленький и bar 20 > 50%
  if (out.length > 1 && out[0].load >= out[1].load) out.shift();
  return out;
}
