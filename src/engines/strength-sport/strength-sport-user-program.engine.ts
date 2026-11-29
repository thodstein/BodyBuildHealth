/**
 * strength-sport-user-program.engine.ts — мост «план Стронг+ТА → UserProgram».
 *
 * Зачем отдельный движок: конструктор Стронг+ТА собирал объект «своей» формы
 * (`weeks[].sessions[].exercises[]`), `isUserProgramShape` его отвергал, запись в
 * библиотеку не происходила вообще, а UI рапортовал успех. Здесь — единственное
 * место пересборки в каноническую модель (`meta` + `bb.weeks` → `UserSession` →
 * `UserBlock` → `UserSet`), поэтому мост можно проверить юнит-тестом без React.
 *
 * Правила отображения (без выдуманных чисел):
 *  - `workSets` переносятся как есть; если их нет — сеты строятся по `sets`/`reps`
 *    упражнения (это fallback, у builder'а workSets заполнены всегда);
 *  - `technique` в плане Стронг+ТА — текстовая подсказка тренера, а не
 *    `IntensityTechnique`; она уходит в `UserBlock.comment`, не в `UserSet.technique`;
 *  - `weight > 0` → режим «кг» (фактический вес уже посчитан builder'ом), иначе
 *    при наличии `pct` → режим «%1RM», иначе «кг» с 0 (свой вес);
 *  - дистанция/лимит времени event-сетов сохраняются в `UserSet.note`;
 *  - `dayOfWeek` не выдумывается: в плане есть только номер дня внутри недели.
 */
import {
  type BBProgramBody,
  type Phase,
  type UserBlock,
  type UserProgram,
  type UserSession,
  type UserSet,
  type UserWeek,
  newId,
} from '../user-program/user-program.types';
import { SS_SESSION_FOCUS } from './strength-sport-day-types';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from './strength-sport.types';

export interface StrengthPlanToUserProgramOptions {
  /** Метка времени для meta.createdAt/updatedAt (тесты фиксируют её). */
  now?: string;
}

const MAX_WEEKS = 52;
const MAX_DAYS = 7;

function phaseOf(week: StrengthSportWeek): Phase {
  switch (week.phase) {
    case 'deload':
      return 'deload';
    case 'intensification':
      return 'intensification';
    case 'integration':
    case 'peaking':
      return 'peaking';
    case 'accumulation':
    case 'transition':
    default:
      return 'accumulation';
  }
}

/** Число повторений из сета; для fallback — из строки упражнения ("3x5", "AMRAP", "5"). */
function repsOf(source: StrengthSportSet | null, exercise: StrengthSportExercise): number | string {
  if (source && Number.isFinite(source.reps) && source.reps > 0) return source.reps;
  const raw = String(exercise.reps ?? '').trim();
  const pair = raw.match(/(\d+)\s*[x×]\s*(\d+)/i);
  if (pair) return Number(pair[2]);
  const single = Number(raw);
  if (Number.isFinite(single) && single > 0) return single;
  if (/amrap/i.test(raw)) return 'AMRAP';
  return raw || 1;
}

function setNote(source: StrengthSportSet): string | undefined {
  const parts: string[] = [];
  if (Number.isFinite(source.distanceM) && Number(source.distanceM) > 0) parts.push(`${source.distanceM} м`);
  if (Number.isFinite(source.timeCapS) && Number(source.timeCapS) > 0) parts.push(`лимит ${source.timeCapS} с`);
  return parts.length ? parts.join(' · ') : undefined;
}

function toUserSet(source: StrengthSportSet | null, exercise: StrengthSportExercise): UserSet {
  const weight = Number.isFinite(source?.weight) ? Number(source?.weight) : Number(exercise.weight);
  const rir = Number.isFinite(source?.rir)
    ? Number(source?.rir)
    : Number.isFinite(exercise.rir)
      ? Number(exercise.rir)
      : 2;
  const pct = Number(source?.pct);
  const set: UserSet = {
    reps: repsOf(source, exercise),
    rir,
    weightMode: 'kg',
    weight: Number.isFinite(weight) ? weight : 0,
  };
  if (Number.isFinite(pct) && pct > 0) {
    set.pctOf1RM = pct / 100;
    // Фактический вес известен → режим «кг»; процент остаётся справочным.
    // Если веса нет (свой вес/расчёт из 1ПМ) — режим «%1RM».
    if (!(Number.isFinite(weight) && weight > 0)) set.weightMode = 'pct';
  }
  const tempo = source?.tempo ?? exercise.tempo;
  if (tempo) set.tempo = tempo;
  const restSec = source?.restSeconds ?? exercise.restSeconds;
  if (Number.isFinite(restSec) && Number(restSec) > 0) set.restSec = Number(restSec);
  if (source) {
    const note = setNote(source);
    if (note) set.note = note;
  }
  return set;
}

function setsOf(exercise: StrengthSportExercise): UserSet[] {
  const workSets = Array.isArray(exercise.workSets) ? exercise.workSets : [];
  if (workSets.length) return workSets.map((set) => toUserSet(set, exercise));
  // Fallback: у builder'а workSets заполнены, но импортированный/старый план может
  // их не иметь — сохраняем количество подходов и параметры упражнения.
  const count = Math.max(1, Math.floor(Number(exercise.sets) || 1));
  return Array.from({ length: count }, () => toUserSet(null, exercise));
}

function warmupOf(exercise: StrengthSportExercise): { load: number; reps: number }[] | undefined {
  const warmups = Array.isArray(exercise.warmupSets) ? exercise.warmupSets : [];
  const mapped = warmups
    .filter((set) => Number.isFinite(set.weight) && Number.isFinite(set.reps))
    .map((set) => ({ load: Number(set.weight), reps: Number(set.reps) }));
  return mapped.length ? mapped : undefined;
}

function toBlock(exercise: StrengthSportExercise): UserBlock {
  const isPrimary = exercise.role === 'primary';
  const block: UserBlock = {
    id: newId('blk'),
    type: isPrimary ? 'compound' : 'accessory',
    exerciseName: exercise.name || 'Упражнение',
    muscle: exercise.group || '',
    role: isPrimary ? 'primary' : 'accessory',
    sets: setsOf(exercise),
  };
  if (exercise.character) block.character = exercise.character;
  if (exercise.comment) block.comment = exercise.comment;
  const warmupSets = warmupOf(exercise);
  if (warmupSets) block.warmupSets = warmupSets;
  return block;
}

function toSession(session: StrengthSportSession, index: number): UserSession {
  const focus = SS_SESSION_FOCUS[session.sessionTag] || session.focus || '';
  const result: UserSession = {
    id: newId('ses'),
    name: focus || `День ${index + 1}`,
    focus,
    blocks: (session.exercises ?? []).map(toBlock),
  };
  if (session.character) result.character = session.character;
  if (Number.isFinite(session.durationMin) && Number(session.durationMin) > 0) {
    result.estimatedMin = Number(session.durationMin);
  }
  return result;
}

function toWeek(week: StrengthSportWeek, index: number): UserWeek {
  const phase = phaseOf(week);
  return {
    week: Number.isFinite(week.week) && week.week > 0 ? week.week : index + 1,
    phase,
    deload: Boolean(week.deload || phase === 'deload'),
    sessions: (week.sessions ?? []).map(toSession),
  };
}

/**
 * Собрать канонический `UserProgram` из плана Стронг+ТА.
 * `null` — если в плане нет ни одной тренировки (сохранять нечего).
 */
export function buildUserProgramFromStrengthPlan(
  plan: StrengthSportPlan,
  opts: StrengthPlanToUserProgramOptions = {},
): UserProgram | null {
  const weeksSource = Array.isArray(plan?.weeksData) ? plan.weeksData.slice(0, MAX_WEEKS) : [];
  if (!weeksSource.length) return null;
  const totalSessions = weeksSource.reduce((sum, week) => sum + (week.sessions?.length ?? 0), 0);
  if (totalSessions === 0) return null;

  const now = opts.now ?? new Date().toISOString();
  const weeks = weeksSource.map(toWeek);
  const daysPerWeek = Math.min(MAX_DAYS, Math.max(1, ...weeks.map((week) => week.sessions.length)));

  const derived: NonNullable<BBProgramBody['derived']> = {};
  if (plan.validation) derived.validation = plan.validation;

  const bb: BBProgramBody = {
    direction: 'bb',
    microcycleTemplate: { daySlots: [] },
    weeks,
    volumeBudget: {},
    progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
    constraints: { equipment: [] },
  };
  if (Object.keys(derived).length) bb.derived = derived;

  return {
    meta: {
      id: plan.id,
      title: `Стронг+ТА ${plan.mode} · ${weeks.length} нед`,
      author: 'Стронг+ТА',
      goal: plan.goal,
      level: plan.level,
      daysPerWeek,
      weeks: weeks.length,
      direction: 'bb',
      createdAt: now,
      updatedAt: now,
      source: 'from_build',
      engineVersion: '1',
      cycleLength: 7,
      trainingFocus: 'strength',
      tags: ['strength', plan.mode],
    },
    bb,
  };
}
