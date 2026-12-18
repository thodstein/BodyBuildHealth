/**
 * ProgramRevisions.tsx — «История правок» программы.
 *
 * `meta.revisions` хранит только журнал `{ts, note}` (без полных снапшотов:
 * снапшоты для восстановления живут в undo-истории, см. ProgramHistoryCard).
 * Поэтому экран честно показывает:
 *  - список записей журнала (новые сверху);
 *  - diff текущей (live `program` prop) версии с последней СОХРАНЁННОЙ
 *    (`loadUserPrograms()`): что изменилось с прошлого сохранения по неделям,
 *    дням, подходам упражнений и полям оверлея (ПЛ/Hybrid).
 */
import React, { useMemo } from 'react';
import type { UserProgram, UserWeek, PLWeek } from '../../../engines/user-program/user-program.types';
import { CARD, DIM, DIM_STRONG, ACCENT } from './training-ui';
import { getReferencedCycle, loadUserPrograms } from '../../../engines/user-program/program-store';

export interface ProgramRevisionEntry {
  ts: string;
  note: string;
}

export type ExerciseChangeField = 'sets' | 'reps' | 'rir' | 'weight' | 'pct' | 'pattern';

export interface ExerciseChangeDetail {
  field: ExerciseChangeField;
  /** Готовая строка для UI, например «вес: 60 → 65 кг». */
  text: string;
  from?: string;
  to?: string;
}

export type ProgramRevisionChange =
  | { kind: 'structure'; key: string; label: string; from: string; to: string }
  | {
      kind: 'weeks' | 'days' | 'exercise';
      key: string;
      label: string;
      from: number;
      to: number;
      delta: number;
      unit: string;
      /** Для exercise: изменённые атрибуты подходов (вес/повторы/RIR/число подходов). */
      details?: ExerciseChangeDetail[];
      /** Для exercise: номера недель, в которых упражнение изменилось (по неделям тела). */
      weeks?: number[];
    }
  | { kind: 'field'; key: string; label: string; from: string; to: string };

/** Журнал ревизий из meta.revisions: новые сверху. Битые записи не роняют экран. */
export function listProgramRevisions(program: UserProgram): ProgramRevisionEntry[] {
  const raw = program?.meta?.revisions;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry, index) => ({
      ts: typeof entry?.ts === 'string' ? entry.ts : '',
      note: typeof entry?.note === 'string' ? entry.note : '',
      index,
    }))
    .sort((a, b) => {
      if (a.ts !== b.ts) return b.ts.localeCompare(a.ts);
      return b.index - a.index;
    })
    .map(({ ts, note }) => ({ ts, note }));
}

/** Последняя сохранённая версия программы из хранилища (тот же meta.id). */
export function findSavedProgram(programId: string): UserProgram | null {
  if (!programId) return null;
  try {
    return loadUserPrograms().find((p) => p?.meta?.id === programId) ?? null;
  } catch {
    return null;
  }
}

type ProgramBodyKind = 'bb' | 'arm' | 'combat' | 'hybrid' | 'pl-custom' | 'pl-lms' | 'empty';

const KIND_LABEL: Record<ProgramBodyKind, string> = {
  bb: 'ББ',
  arm: 'Армрестлинг',
  combat: 'Единоборства',
  hybrid: 'Hybrid',
  'pl-custom': 'ПЛ (свой цикл)',
  'pl-lms': 'ПЛ (LMS-цикл)',
  empty: '—',
};

const DAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function formatRevisionDate(ts: string): string {
  if (!ts) return '—';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return ts;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface ExerciseSummary {
  /** Суммарное число подходов по всем неделям. */
  sets: number;
  /** Уникальные значения атрибутов подходов (отсортированы) — для деталей diff. */
  reps: string[];
  rir: string[];
  weight: string[];
  /** %1RM в процентах (0.725 → «72.5»). */
  pct: string[];
  /** Мультимножество сигнатур `${reps}|${rir}|${weight}|${pct}` по всем подходам. */
  signatures: Map<string, number>;
}

interface ExerciseAggregate {
  sets: number;
  reps: Set<string>;
  rir: Set<string>;
  weight: Set<string>;
  pct: Set<string>;
  signatures: Map<string, number>;
}

function exerciseAttrText(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') {
    const text = value.trim();
    if (text) return text;
  }
  return '—';
}

/** %1RM из доли (0.725) → строка процентов (72.5), без потери десятых. */
function exercisePctText(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(Math.round(value * 10000) / 100);
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text) return text;
  }
  return '—';
}

function collectSetIntoAggregate(agg: ExerciseAggregate, set: unknown): void {
  const s = (set ?? {}) as { reps?: unknown; rir?: unknown; weight?: unknown; pctOf1RM?: unknown; pct?: unknown };
  const reps = exerciseAttrText(s.reps);
  const rir = exerciseAttrText(s.rir);
  const weight = exerciseAttrText(s.weight);
  const pct = exercisePctText(s.pctOf1RM ?? s.pct);
  if (reps !== '—') agg.reps.add(reps);
  if (rir !== '—') agg.rir.add(rir);
  if (weight !== '—') agg.weight.add(weight);
  if (pct !== '—') agg.pct.add(pct);
  const signature = `${reps}|${rir}|${weight}|${pct}`;
  agg.signatures.set(signature, (agg.signatures.get(signature) ?? 0) + 1);
}

function sortExerciseValues(values: Set<string>): string[] {
  return Array.from(values).sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
}

function finalizeAggregate(agg: ExerciseAggregate): ExerciseSummary {
  return {
    sets: agg.sets,
    reps: sortExerciseValues(agg.reps),
    rir: sortExerciseValues(agg.rir),
    weight: sortExerciseValues(agg.weight),
    pct: sortExerciseValues(agg.pct),
    signatures: agg.signatures,
  };
}

function emptyAggregate(): ExerciseAggregate {
  return {
    sets: 0,
    reps: new Set(),
    rir: new Set(),
    weight: new Set(),
    pct: new Set(),
    signatures: new Map(),
  };
}

function summarizeUserWeeks(weeks: UserWeek[]): { days: number; exercises: Map<string, ExerciseSummary> } {
  let days = 0;
  const aggregates = new Map<string, ExerciseAggregate>();
  for (const week of weeks) {
    for (const session of week?.sessions ?? []) {
      days += 1;
      for (const block of session?.blocks ?? []) {
        const name = (block?.exerciseName ?? '').trim();
        if (!name) continue;
        const sets = Array.isArray(block?.sets) ? block.sets : [];
        let agg = aggregates.get(name);
        if (!agg) {
          agg = emptyAggregate();
          aggregates.set(name, agg);
        }
        agg.sets += sets.length;
        for (const set of sets) collectSetIntoAggregate(agg, set);
      }
    }
  }
  const exercises = new Map<string, ExerciseSummary>();
  for (const [name, agg] of aggregates) exercises.set(name, finalizeAggregate(agg));
  return { days, exercises };
}

function summarizePlWeeks(weeks: PLWeek[]): { days: number; exercises: Map<string, ExerciseSummary> } {
  let days = 0;
  const aggregates = new Map<string, ExerciseAggregate>();
  for (const week of weeks) {
    for (const day of week?.days ?? []) {
      days += 1;
      for (const exercise of day?.exercises ?? []) {
        const name = (exercise?.name ?? '').trim();
        if (!name) continue;
        const sets = (exercise?.sets ?? []).reduce((sum, set) => sum + (Number.isFinite(set?.sets) ? set.sets : 0), 0);
        let agg = aggregates.get(name);
        if (!agg) {
          agg = emptyAggregate();
          aggregates.set(name, agg);
        }
        agg.sets += sets;
        // В custom-ПЛ меняются проценты/повторы/RIR при том же числе подходов —
        // собираем атрибуты подходов, иначе diff показывал «Изменений нет».
        for (const set of exercise?.sets ?? []) {
          collectSetIntoAggregate(agg, {
            reps: set?.reps,
            rir: set?.rir,
            pctOf1RM: set?.pct,
          });
        }
      }
    }
  }
  const exercises = new Map<string, ExerciseSummary>();
  for (const [name, agg] of aggregates) exercises.set(name, finalizeAggregate(agg));
  return { days, exercises };
}

/** Сигнатура упражнения за неделю — для «в каких неделях изменилось». */
function summarySignature(summary: ExerciseSummary): string {
  return `${summary.sets}|${summary.reps.join(',')}|${summary.rir.join(',')}|${summary.weight.join(',')}|${summary.pct.join(',')}|${signaturesKey(summary.signatures)}`;
}

/** Текстовые/флаговые изменения вне подходов (заметки, техника, разминка, фазы, день недели). */
interface ExtraItem {
  label: string;
  value: string;
}

function extraText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function triBoolText(value: unknown): string {
  return value === true ? 'да' : value === false ? 'нет' : '';
}

function uniqJoined(values: unknown[]): string {
  const out: string[] = [];
  for (const v of values) {
    const text = extraText(v);
    if (text && !out.includes(text)) out.push(text);
  }
  return out.join(', ');
}

function effectiveSetTechniquesText(st: { technique?: unknown; techniques?: unknown } | null | undefined): string {
  if (!st || typeof st !== 'object') return '';
  const list: string[] = [];
  const add = (v: unknown) => {
    const text = extraText(v);
    if (text && text !== 'none' && !list.includes(text)) list.push(text);
  };
  add(st.technique);
  if (Array.isArray(st.techniques)) for (const t of st.techniques) add(t);
  return list.join('/');
}

/** Содержимое недель/сессий/блоков, не отражаемое числом подходов: заметки, техника, флаги, дни. */
function collectUserWeekExtras(weeks: UserWeek[]): Map<string, ExtraItem> {
  const out = new Map<string, ExtraItem>();
  const put = (key: string, label: string, value: unknown) => {
    const text = extraText(value);
    if (text) out.set(key, { label, value: text });
  };
  const putRaw = (key: string, label: string, value: string) => {
    if (value) out.set(key, { label, value });
  };
  weeks.forEach((week, wi) => {
    const wn = weekNumberOrIndex(week, wi);
    const weekLabel = `Неделя ${wn}`;
    const w = week as unknown as Record<string, unknown>;
    put(`week:${wn}:phase`, `${weekLabel} · фаза`, w.phase);
    putRaw(`week:${wn}:deload`, `${weekLabel} · делод`, triBoolText(w.deload));
    putRaw(`week:${wn}:deloadApplied`, `${weekLabel} · делод применён`, triBoolText(w.deloadApplied));
    putRaw(`week:${wn}:taperApplied`, `${weekLabel} · тапер применён`, triBoolText(w.taperApplied));
    put(`week:${wn}:note`, `${weekLabel} · заметка недели`, w.note);
    for (const [si, session] of (week.sessions ?? []).entries()) {
      const sName = session.name || `День ${si + 1}`;
      const sLabel = `${weekLabel} · ${sName}`;
      const s = session as unknown as Record<string, unknown>;
      const sk = `session:${wn}:${si}`;
      put(`${sk}:focus`, `${sLabel} · фокус дня`, s.focus);
      put(`${sk}:note`, `${sLabel} · заметка сессии`, s.note);
      put(`${sk}:warmup`, `${sLabel} · разминка`, s.warmup);
      put(`${sk}:cooldown`, `${sLabel} · заминка`, s.cooldown);
      putRaw(
        `${sk}:min`,
        `${sLabel} · длительность`,
        typeof s.estimatedMin === 'number' && Number.isFinite(s.estimatedMin) ? `${s.estimatedMin} мин` : '',
      );
      put(`${sk}:phaseOverride`, `${sLabel} · фаза сессии`, s.phaseOverride);
      put(`${sk}:character`, `${sLabel} · характер сессии`, s.character);
      putRaw(
        `${sk}:dow`,
        `${sLabel} · день недели`,
        typeof s.dayOfWeek === 'number' ? (DAY_SHORT[s.dayOfWeek] ?? String(s.dayOfWeek)) : '',
      );
      for (const [bi, block] of (session.blocks ?? []).entries()) {
        const b = block as unknown as Record<string, unknown>;
        const bName = block.exerciseName || `Блок ${bi + 1}`;
        const bLabel = `${sLabel} · ${bName}`;
        const bk = `block:${wn}:${si}:${bi}`;
        put(`${bk}:muscle`, `${bLabel} · группа`, b.muscle);
        put(`${bk}:technique`, `${bLabel} · техника`, b.technique);
        put(`${bk}:note`, `${bLabel} · заметка`, b.note || b.comment);
        put(`${bk}:tempoSpec`, `${bLabel} · темп`, b.tempoSpec);
        putRaw(
          `${bk}:superset`,
          `${bLabel} · суперсет`,
          typeof b.supersetWith === 'boolean' || typeof b.supersetWith === 'string'
            ? b.supersetWith
              ? 'да'
              : 'нет'
            : '',
        );
        putRaw(`${bk}:bodyweight`, `${bLabel} · свой вес`, triBoolText(b.isBodyweight));
        putRaw(`${bk}:activator`, `${bLabel} · разминочный активатор`, triBoolText(b.warmupActivator));
        const sets = Array.isArray(block.sets) ? (block.sets as unknown as Array<Record<string, unknown>>) : [];
        putRaw(`${bk}:setTempo`, `${bLabel} · темп подходов`, uniqJoined(sets.map((st) => st?.tempo)));
        putRaw(`${bk}:setRest`, `${bLabel} · отдых`, uniqJoined(sets.map((st) => st?.restSec)));
        putRaw(
          `${bk}:setTechnique`,
          `${bLabel} · техники подходов`,
          uniqJoined(sets.map((st) => effectiveSetTechniquesText(st as never))),
        );
        putRaw(
          `${bk}:setKind`,
          `${bLabel} · тип подходов`,
          uniqJoined(sets.filter((st) => st?.setKind && st.setKind !== 'normal').map((st) => st?.setKind)),
        );
        putRaw(`${bk}:hold`, `${bLabel} · холд`, uniqJoined(sets.map((st) => st?.holdSeconds)));
      }
    }
  });
  return out;
}

/** Содержимое custom-PL: фазы/делод, дни, заметки упражнений. */
function collectPlWeekExtras(weeks: PLWeek[]): Map<string, ExtraItem> {
  const out = new Map<string, ExtraItem>();
  const put = (key: string, label: string, value: unknown) => {
    const text = extraText(value);
    if (text) out.set(key, { label, value: text });
  };
  const putRaw = (key: string, label: string, value: string) => {
    if (value) out.set(key, { label, value });
  };
  weeks.forEach((week, wi) => {
    const wn = weekNumberOrIndex(week, wi);
    const weekLabel = `Неделя ${wn}`;
    put(`pl-week:${wn}:phase`, `${weekLabel} · фаза`, week.phase);
    putRaw(`pl-week:${wn}:deload`, `${weekLabel} · делод`, triBoolText(week.deload));
    putRaw(`pl-week:${wn}:deloadApplied`, `${weekLabel} · делод применён`, triBoolText(week.deloadApplied));
    for (const [di, day] of (week.days ?? []).entries()) {
      const dLabel = `${weekLabel} · ${day.name || `День ${di + 1}`}`;
      const dk = `pl-day:${wn}:${di}`;
      put(`${dk}:name`, `${weekLabel} · день ${di + 1} · название`, day.name);
      putRaw(
        `${dk}:dow`,
        `${dLabel} · день недели`,
        typeof day.dayOfWeek === 'number' ? (DAY_SHORT[day.dayOfWeek] ?? String(day.dayOfWeek)) : '',
      );
      for (const [ei, exercise] of (day.exercises ?? []).entries()) {
        const ex = exercise as unknown as Record<string, unknown>;
        const eLabel = `${dLabel} · ${exercise.name || String(ex.lift || `Упражнение ${ei + 1}`)}`;
        put(`pl-ex:${wn}:${di}:${ei}:note`, `${eLabel} · заметка`, ex.note);
      }
    }
  });
  return out;
}

/** Ключ extras → номер недели (для подавления шума при добавлении/удалении целой недели). */
function extraWeekOfKey(key: string): number | null {
  const m = /^(?:week|session|block|pl-week|pl-day|pl-ex):(\d+):/.exec(key);
  return m ? Number(m[1]) : null;
}

function collectWeekNumbers(weeks: Array<{ week?: unknown }>): Set<number> {
  return new Set(weeks.map((week, index) => weekNumberOrIndex(week, index)));
}

function weekNumberOrIndex(week: { week?: unknown }, index: number): number {
  const n = Number(week?.week);
  return Number.isFinite(n) && n > 0 ? n : index + 1;
}

/** Карта упражнение → (неделя → сигнатура) для UserWeek-тел (bb/arm/combat/hybrid). */
function collectUserWeekExerciseSignatures(weeks: UserWeek[]): Map<string, Map<number, string>> {
  const out = new Map<string, Map<number, string>>();
  weeks.forEach((week, index) => {
    const wn = weekNumberOrIndex(week, index);
    const { exercises } = summarizeUserWeeks([week]);
    for (const [name, summary] of exercises) {
      let byWeek = out.get(name);
      if (!byWeek) {
        byWeek = new Map<number, string>();
        out.set(name, byWeek);
      }
      byWeek.set(wn, summarySignature(summary));
    }
  });
  return out;
}

/** Карта упражнение → (неделя → сигнатура) для custom-PL (PLWeek). */
function collectPlWeekExerciseSignatures(weeks: PLWeek[]): Map<string, Map<number, string>> {
  const out = new Map<string, Map<number, string>>();
  weeks.forEach((week, index) => {
    const wn = weekNumberOrIndex(week, index);
    const { exercises } = summarizePlWeeks([week]);
    for (const [name, summary] of exercises) {
      let byWeek = out.get(name);
      if (!byWeek) {
        byWeek = new Map<number, string>();
        out.set(name, byWeek);
      }
      byWeek.set(wn, summarySignature(summary));
    }
  });
  return out;
}

function formatWorkMax(wm?: { squat?: number; bench?: number; dead?: number; deadlift?: number } | null): string {
  if (!wm) return '—';
  const parts: string[] = [];
  if (typeof wm.squat === 'number' && Number.isFinite(wm.squat)) parts.push(`Присед ${wm.squat}`);
  if (typeof wm.bench === 'number' && Number.isFinite(wm.bench)) parts.push(`Жим ${wm.bench}`);
  const dead = typeof wm.deadlift === 'number' ? wm.deadlift : wm.dead;
  if (typeof dead === 'number' && Number.isFinite(dead)) parts.push(`Тяга ${dead}`);
  return parts.length > 0 ? `${parts.join(' · ')} кг` : '—';
}

function formatSchedule(schedule?: Array<{ sessionIdx: number; dayOfWeek: number }>): string {
  if (!Array.isArray(schedule) || schedule.length === 0) return '—';
  return schedule
    .map((item) => {
      const day = DAY_SHORT[item?.dayOfWeek] ?? String(item?.dayOfWeek ?? '?');
      const idx = Number.isFinite(item?.sessionIdx) ? item.sessionIdx + 1 : '?';
      return `${idx}→${day}`;
    })
    .join(', ');
}

interface SummaryField {
  label: string;
  value: string;
}

interface ProgramSummary {
  kind: ProgramBodyKind;
  weeks: number | null;
  days: number | null;
  weeksLabel: string;
  daysLabel: string;
  weeksUnit: string;
  daysUnit: string;
  exercises: Map<string, ExerciseSummary>;
  /** Упражнение → (номер недели → сигнатура за эту неделю) — для деталей «в каких неделях». */
  weekExercises: Map<string, Map<number, string>>;
  /** Заметки/техника/флаги вне подходов — чтобы diff видел правки текста и настроек. */
  extras: Map<string, ExtraItem>;
  /** Номера недель программы (для фильтра extras при добавлении/удалении недели). */
  weekNumbers: Set<number>;
  fields: Map<string, SummaryField>;
}

function summarizeProgram(program: UserProgram): ProgramSummary {
  const meta = program?.meta;
  const dir = meta?.direction;

  let kind: ProgramBodyKind = 'empty';
  if (dir === 'hybrid' && program.hybrid) kind = 'hybrid';
  else if (dir === 'pl' && program.pl)
    kind = program.pl.sourceCycleId && getReferencedCycle(program) ? 'pl-lms' : 'pl-custom';
  else if (dir === 'arm' && program.arm) kind = 'arm';
  else if (dir === 'combat' && program.combat) kind = 'combat';
  else if (dir === 'bb' && program.bb) kind = 'bb';
  else if (program.bb) kind = 'bb';
  else if (program.arm) kind = 'arm';
  else if (program.combat) kind = 'combat';
  else if (program.hybrid) kind = 'hybrid';
  else if (program.pl) kind = program.pl.sourceCycleId && getReferencedCycle(program) ? 'pl-lms' : 'pl-custom';

  const fields = new Map<string, SummaryField>();
  const addField = (key: string, label: string, value: string | number | null | undefined) => {
    const text = value === null || value === undefined || value === '' ? '—' : String(value);
    fields.set(key, { label, value: text });
  };
  addField('meta.title', 'Название', meta?.title);
  addField('meta.level', 'Уровень', meta?.level);
  addField('meta.goal', 'Цель', meta?.goal);

  let weeks: number | null = null;
  let days: number | null = null;
  let weeksLabel = 'Недель';
  let daysLabel = 'Тренировочных дней';
  let weeksUnit = 'нед';
  let daysUnit = 'дн';
  let exercises = new Map<string, ExerciseSummary>();
  let weekExercises = new Map<string, Map<number, string>>();
  let extras = new Map<string, ExtraItem>();
  let weekNumbers = new Set<number>();

  if (kind === 'hybrid' && program.hybrid) {
    const hybrid = program.hybrid;
    const bbWeeks = (hybrid.bbWeeks ?? []) as UserWeek[];
    const summary = summarizeUserWeeks(bbWeeks);
    const override = Number(hybrid.weeksOverride);
    weeks = bbWeeks.length > 0 ? bbWeeks.length : Number.isFinite(override) ? override : null;
    days = bbWeeks.length > 0 ? summary.days : null;
    exercises = summary.exercises;
    weekExercises = collectUserWeekExerciseSignatures(bbWeeks);
    extras = collectUserWeekExtras(bbWeeks);
    weekNumbers = collectWeekNumbers(bbWeeks);
    addField('hybrid.cycle', 'ПЛ-цикл (сила)', hybrid.plRef?.sourceCycleId || '—');
    addField('hybrid.workMax', 'Рабочие максимумы', formatWorkMax(hybrid.workMax));
    addField('hybrid.level', 'Уровень (hybrid)', hybrid.level);
    addField('hybrid.notes', 'Заметки', hybrid.notes);
  } else if (kind === 'pl-custom' || kind === 'pl-lms') {
    const pl = program.pl!;
    if (kind === 'pl-custom') {
      const customWeeks = (pl.customWeeks ?? []) as PLWeek[];
      const summary = summarizePlWeeks(customWeeks);
      weeks = customWeeks.length;
      days = summary.days;
      exercises = summary.exercises;
      weekExercises = collectPlWeekExerciseSignatures(customWeeks);
      extras = collectPlWeekExtras(customWeeks);
      weekNumbers = collectWeekNumbers(customWeeks);
    } else {
      const metaWeeks = Number(meta?.weeks);
      const metaDays = Number(meta?.daysPerWeek);
      weeks = Number.isFinite(metaWeeks) ? metaWeeks : null;
      days = Number.isFinite(metaDays) ? metaDays : null;
      daysLabel = 'Дней в неделю';
      daysUnit = 'дн/нед';
    }
    addField('pl.cycle', 'ПЛ-цикл', pl.sourceCycleId || 'свой цикл');
    addField('pl.workMax', 'Рабочие максимумы', formatWorkMax(pl.workMax));
    addField('pl.weakPoints', 'Слабые группы', (pl.weakPoints ?? []).filter(Boolean).join(', '));
    addField('pl.notes', 'Заметки', pl.notes);
    addField('pl.schedule', 'Расписание', formatSchedule(pl.schedule));
    addField('pl.activeWeek', 'Активная неделя', pl.activeWeek);
  } else if (kind === 'bb' || kind === 'arm' || kind === 'combat') {
    const body = kind === 'bb' ? program.bb : kind === 'arm' ? program.arm : program.combat;
    const bodyWeeks = (body?.weeks ?? []) as UserWeek[];
    const summary = summarizeUserWeeks(bodyWeeks);
    weeks = bodyWeeks.length;
    days = summary.days;
    exercises = summary.exercises;
    weekExercises = collectUserWeekExerciseSignatures(bodyWeeks);
    extras = collectUserWeekExtras(bodyWeeks);
    weekNumbers = collectWeekNumbers(bodyWeeks);
    addField('meta.notes', 'Заметки', meta?.notes);
  } else {
    const metaWeeks = Number(meta?.weeks);
    const metaDays = Number(meta?.daysPerWeek);
    weeks = Number.isFinite(metaWeeks) ? metaWeeks : null;
    days = Number.isFinite(metaDays) ? metaDays : null;
    daysLabel = 'Дней в неделю';
    daysUnit = 'дн/нед';
    addField('meta.notes', 'Заметки', meta?.notes);
  }

  return {
    kind,
    weeks,
    days,
    weeksLabel,
    daysLabel,
    weeksUnit,
    daysUnit,
    exercises,
    weekExercises,
    extras,
    weekNumbers,
    fields,
  };
}

function formatExerciseAttr(values: string[] | undefined): string {
  return values && values.length > 0 ? values.join(', ') : '—';
}

function signaturesKey(signatures: Map<string, number>): string {
  return Array.from(signatures.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([signature, count]) => `${count}×${signature}`)
    .join(';');
}

function buildExerciseDetails(
  prevStats: ExerciseSummary | undefined,
  nextStats: ExerciseSummary | undefined,
  from: number,
  to: number,
): ExerciseChangeDetail[] {
  const details: ExerciseChangeDetail[] = [];
  if (from !== to) {
    details.push({ field: 'sets', text: `подходы: ${from} → ${to}`, from: String(from), to: String(to) });
  }
  const weightFrom = formatExerciseAttr(prevStats?.weight);
  const weightTo = formatExerciseAttr(nextStats?.weight);
  if (weightFrom !== weightTo) {
    details.push({
      field: 'weight',
      text: `вес: ${weightFrom} → ${weightTo}${weightTo !== '—' ? ' кг' : ''}`,
      from: weightFrom,
      to: weightTo,
    });
  }
  const repsFrom = formatExerciseAttr(prevStats?.reps);
  const repsTo = formatExerciseAttr(nextStats?.reps);
  if (repsFrom !== repsTo) {
    details.push({ field: 'reps', text: `повторы: ${repsFrom} → ${repsTo}`, from: repsFrom, to: repsTo });
  }
  const rirFrom = formatExerciseAttr(prevStats?.rir);
  const rirTo = formatExerciseAttr(nextStats?.rir);
  if (rirFrom !== rirTo) {
    details.push({ field: 'rir', text: `RIR: ${rirFrom} → ${rirTo}`, from: rirFrom, to: rirTo });
  }
  const pctFrom = formatExerciseAttr(prevStats?.pct);
  const pctTo = formatExerciseAttr(nextStats?.pct);
  if (pctFrom !== pctTo) {
    details.push({
      field: 'pct',
      text: `%1RM: ${pctFrom} → ${pctTo}${pctTo !== '—' ? '%' : ''}`,
      from: pctFrom,
      to: pctTo,
    });
  }
  // Редкий случай: сочетание reps/RIR/веса между подходами изменилось, а
  // уникальные значения по отдельности те же — не теряем изменение молча.
  if (
    details.length === 0 &&
    prevStats?.signatures &&
    nextStats?.signatures &&
    signaturesKey(prevStats.signatures) !== signaturesKey(nextStats.signatures)
  ) {
    details.push({ field: 'pattern', text: 'набор подходов: изменён' });
  }
  return details;
}

/** Что изменилось в текущей версии относительно сохранённой. */
export function diffPrograms(saved: UserProgram, current: UserProgram): ProgramRevisionChange[] {
  const prev = summarizeProgram(saved);
  const next = summarizeProgram(current);
  const changes: ProgramRevisionChange[] = [];

  if (prev.kind !== next.kind) {
    changes.push({
      kind: 'structure',
      key: 'structure',
      label: 'Тип программы',
      from: KIND_LABEL[prev.kind],
      to: KIND_LABEL[next.kind],
    });
  }
  if (prev.weeks != null && next.weeks != null && prev.weeks !== next.weeks) {
    changes.push({
      kind: 'weeks',
      key: 'weeks',
      label: next.weeksLabel,
      from: prev.weeks,
      to: next.weeks,
      delta: next.weeks - prev.weeks,
      unit: next.weeksUnit,
    });
  }
  if (prev.days != null && next.days != null && prev.days !== next.days) {
    changes.push({
      kind: 'days',
      key: 'days',
      label: next.daysLabel,
      from: prev.days,
      to: next.days,
      delta: next.days - prev.days,
      unit: next.daysUnit,
    });
  }

  const names = new Set<string>([...prev.exercises.keys(), ...next.exercises.keys()]);
  for (const name of Array.from(names).sort((a, b) => a.localeCompare(b, 'ru'))) {
    const hadBefore = prev.exercises.has(name);
    const hasNow = next.exercises.has(name);
    const prevStats = prev.exercises.get(name);
    const nextStats = next.exercises.get(name);
    const from = prevStats?.sets ?? 0;
    const to = nextStats?.sets ?? 0;
    const details = buildExerciseDetails(prevStats, nextStats, from, to);
    if (from === to && hadBefore === hasNow && details.length === 0) continue;
    // В каких неделях упражнение изменилось (сравниваем недельные сигнатуры).
    const prevWeeks = prev.weekExercises.get(name);
    const nextWeeks = next.weekExercises.get(name);
    const weekNums = new Set<number>([...(prevWeeks?.keys() ?? []), ...(nextWeeks?.keys() ?? [])]);
    const changedWeeks = Array.from(weekNums)
      .filter((wn) => (prevWeeks?.get(wn) ?? '') !== (nextWeeks?.get(wn) ?? ''))
      .sort((a, b) => a - b);
    changes.push({
      kind: 'exercise',
      key: `exercise:${name}`,
      label: name,
      from,
      to,
      delta: to - from,
      unit: 'подх.',
      ...(details.length > 0 ? { details } : {}),
      ...(changedWeeks.length > 0 ? { weeks: changedWeeks } : {}),
    });
  }

  const fieldKeys = new Set<string>([...prev.fields.keys(), ...next.fields.keys()]);
  for (const key of fieldKeys) {
    const before = prev.fields.get(key);
    const after = next.fields.get(key);
    const from = before?.value ?? '—';
    const to = after?.value ?? '—';
    if (from === to) continue;
    changes.push({
      kind: 'field',
      key,
      label: after?.label ?? before?.label ?? key,
      from,
      to,
    });
  }

  // Текстовые/флаговые правки вне подходов: заметки, техника, разминка/заминка, фазы, дни.
  const extraKeys = new Set<string>([...prev.extras.keys(), ...next.extras.keys()]);
  for (const key of Array.from(extraKeys).sort()) {
    const weekNr = extraWeekOfKey(key);
    // Целиком добавленная/удалённая неделя уже отражена в changes.weeks — не дублируем её поля.
    if (weekNr != null && (!prev.weekNumbers.has(weekNr) || !next.weekNumbers.has(weekNr))) continue;
    const before = prev.extras.get(key);
    const after = next.extras.get(key);
    const from = before?.value ?? '—';
    const to = after?.value ?? '—';
    if (from === to) continue;
    changes.push({
      kind: 'field',
      key: `content:${key}`,
      label: after?.label ?? before?.label ?? key,
      from,
      to,
    });
  }

  return changes;
}

const ROW_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '3px 6px',
  borderBottom: '1px solid rgba(255,255,255,0.04)',
};

export const ProgramRevisionsDiff: React.FC<{
  program: UserProgram;
}> = ({ program }) => {
  const revisions = useMemo(() => listProgramRevisions(program), [program]);
  const saved = useMemo(() => findSavedProgram(program?.meta?.id ?? ''), [program]);
  const changes = useMemo(() => (saved ? diffPrograms(saved, program) : null), [saved, program]);

  return (
    <div
      className="train-revisions"
      data-testid="program-revisions"
      style={{ ...CARD, padding: 10, borderLeft: '3px solid #94a3b8' }}
    >
      <div style={{ fontSize: 13, fontWeight: 800, color: ACCENT, marginBottom: 4 }}>📜 История правок</div>
      <div
        data-testid="revision-list"
        style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 140, overflowY: 'auto', marginBottom: 8 }}
      >
        {revisions.length === 0 ? (
          <div data-testid="revision-list-empty" style={{ fontSize: 11, color: DIM }}>
            Сохранённых ревизий пока нет. Нажмите «💾 Сохранить» в редакторе.
          </div>
        ) : (
          revisions.map((revision, index) => (
            <div
              key={`${revision.ts}_${index}`}
              data-testid="revision-item"
              data-revision-ts={revision.ts}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '3px 6px',
                borderRadius: 6,
                background: 'rgba(255,255,255,0.02)',
              }}
            >
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 10,
                  color: DIM_STRONG,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={revision.note}
              >
                {revision.note || 'Без заметки'}
              </span>
              <span style={{ fontSize: 10, color: DIM, flexShrink: 0 }}>{formatRevisionDate(revision.ts)}</span>
            </div>
          ))
        )}
      </div>

      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: DIM_STRONG, marginBottom: 4 }}>
          Что изменилось с прошлого сохранения
        </div>
        {saved == null ? (
          <div data-testid="revision-diff-empty" style={{ fontSize: 11, color: DIM }}>
            Сохранённой версии для сравнения пока нет.
          </div>
        ) : changes && changes.length > 0 ? (
          <div data-testid="revision-diff" style={{ maxHeight: 200, overflowY: 'auto', fontSize: 10 }}>
            {saved.meta?.updatedAt && (
              <div data-testid="revision-saved-at" style={{ fontSize: 10, color: DIM, marginBottom: 3 }}>
                Сохранено: {formatRevisionDate(saved.meta.updatedAt)}
              </div>
            )}
            {changes.map((change) => {
              const details = change.kind === 'exercise' ? (change.details ?? []) : [];
              // Если у упражнения изменились только вес/повторы/RIR, а число подходов
              // то же — не показываем бессмысленное «N → N +0 подх.», только детали.
              const showCount = !('delta' in change) || change.from !== change.to || details.length === 0;
              return (
                <div
                  key={change.key}
                  data-testid="revision-diff-row"
                  data-change-kind={change.kind}
                  data-change-key={change.key}
                  data-change-label={change.label}
                  style={{ ...ROW_STYLE, flexWrap: 'wrap' }}
                >
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      color: DIM_STRONG,
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={change.label}
                  >
                    {change.label}
                  </span>
                  {'delta' in change ? (
                    showCount ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <span data-testid="revision-diff-from" style={{ color: DIM, minWidth: 18, textAlign: 'right' }}>
                          {change.from}
                        </span>
                        <span style={{ color: DIM }}>→</span>
                        <span
                          data-testid="revision-diff-to"
                          style={{ color: DIM_STRONG, fontWeight: 700, minWidth: 18, textAlign: 'right' }}
                        >
                          {change.to}
                        </span>
                        <span style={{ color: DIM }}>{change.unit}</span>
                        <span
                          data-testid="revision-diff-delta"
                          style={{
                            color: change.delta > 0 ? '#22c55e' : change.delta < 0 ? '#ef4444' : DIM,
                            fontWeight: 700,
                            minWidth: 30,
                            textAlign: 'right',
                          }}
                        >
                          {change.delta > 0 ? '+' : ''}
                          {change.delta}
                        </span>
                      </span>
                    ) : null
                  ) : (
                    <span
                      style={{
                        color: DIM,
                        fontSize: 10,
                        minWidth: 0,
                        maxWidth: '58%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={`${change.from} → ${change.to}`}
                    >
                      <span>{change.from}</span> →{' '}
                      <span style={{ color: DIM_STRONG, fontWeight: 700 }}>{change.to}</span>
                    </span>
                  )}
                  {change.kind === 'exercise' && change.weeks && change.weeks.length > 0 && (
                    <span
                      data-testid="revision-diff-weeks"
                      title="Недели, в которых упражнение изменилось"
                      style={{
                        fontSize: 9,
                        color: DIM,
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: 5,
                        padding: '1px 5px',
                        flexShrink: 0,
                      }}
                    >
                      нед {change.weeks.join(', ')}
                    </span>
                  )}
                  {details.length > 0 && (
                    <div
                      data-testid="revision-diff-details"
                      style={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 4 }}
                    >
                      {details.map((detail) => (
                        <span
                          key={detail.field}
                          data-testid="revision-diff-detail"
                          data-change-detail={detail.field}
                          data-detail-from={detail.from ?? ''}
                          data-detail-to={detail.to ?? ''}
                          style={{
                            fontSize: 9,
                            color: DIM_STRONG,
                            background: 'rgba(255,255,255,0.05)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 5,
                            padding: '1px 5px',
                          }}
                        >
                          {detail.text}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div data-testid="revision-diff-none" style={{ fontSize: 11, color: '#22c55e' }}>
            <span aria-hidden>✅</span> <span>Изменений нет</span>
          </div>
        )}
      </div>
    </div>
  );
};
