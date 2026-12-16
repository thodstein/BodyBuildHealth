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
import { loadUserPrograms } from '../../../engines/user-program/program-store';

export interface ProgramRevisionEntry {
  ts: string;
  note: string;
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

function summarizeUserWeeks(weeks: UserWeek[]): { days: number; exercises: Map<string, number> } {
  let days = 0;
  const exercises = new Map<string, number>();
  for (const week of weeks) {
    for (const session of week?.sessions ?? []) {
      days += 1;
      for (const block of session?.blocks ?? []) {
        const count = Array.isArray(block?.sets) ? block.sets.length : 0;
        const name = (block?.exerciseName ?? '').trim();
        if (!name) continue;
        exercises.set(name, (exercises.get(name) ?? 0) + count);
      }
    }
  }
  return { days, exercises };
}

function summarizePlWeeks(weeks: PLWeek[]): { days: number; exercises: Map<string, number> } {
  let days = 0;
  const exercises = new Map<string, number>();
  for (const week of weeks) {
    for (const day of week?.days ?? []) {
      days += 1;
      for (const exercise of day?.exercises ?? []) {
        const name = (exercise?.name ?? '').trim();
        if (!name) continue;
        const sets = (exercise?.sets ?? []).reduce((sum, set) => sum + (Number.isFinite(set?.sets) ? set.sets : 0), 0);
        exercises.set(name, (exercises.get(name) ?? 0) + sets);
      }
    }
  }
  return { days, exercises };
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
  exercises: Map<string, number>;
  fields: Map<string, SummaryField>;
}

function summarizeProgram(program: UserProgram): ProgramSummary {
  const meta = program?.meta;
  const dir = meta?.direction;

  let kind: ProgramBodyKind = 'empty';
  if (dir === 'hybrid' && program.hybrid) kind = 'hybrid';
  else if (dir === 'pl' && program.pl) kind = program.pl.sourceCycleId ? 'pl-lms' : 'pl-custom';
  else if (dir === 'arm' && program.arm) kind = 'arm';
  else if (dir === 'combat' && program.combat) kind = 'combat';
  else if (dir === 'bb' && program.bb) kind = 'bb';
  else if (program.bb) kind = 'bb';
  else if (program.arm) kind = 'arm';
  else if (program.combat) kind = 'combat';
  else if (program.hybrid) kind = 'hybrid';
  else if (program.pl) kind = program.pl.sourceCycleId ? 'pl-lms' : 'pl-custom';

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
  let exercises = new Map<string, number>();

  if (kind === 'hybrid' && program.hybrid) {
    const hybrid = program.hybrid;
    const bbWeeks = (hybrid.bbWeeks ?? []) as UserWeek[];
    const summary = summarizeUserWeeks(bbWeeks);
    const override = Number(hybrid.weeksOverride);
    weeks = bbWeeks.length > 0 ? bbWeeks.length : Number.isFinite(override) ? override : null;
    days = bbWeeks.length > 0 ? summary.days : null;
    exercises = summary.exercises;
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

  return { kind, weeks, days, weeksLabel, daysLabel, weeksUnit, daysUnit, exercises, fields };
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
    const from = prev.exercises.get(name) ?? 0;
    const to = next.exercises.get(name) ?? 0;
    if (from === to && hadBefore === hasNow) continue;
    changes.push({
      kind: 'exercise',
      key: `exercise:${name}`,
      label: name,
      from,
      to,
      delta: to - from,
      unit: 'подх.',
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
            {changes.map((change) => (
              <div
                key={change.key}
                data-testid="revision-diff-row"
                data-change-kind={change.kind}
                data-change-key={change.key}
                data-change-label={change.label}
                style={ROW_STYLE}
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
                    <span>{change.from}</span> → <span style={{ color: DIM_STRONG, fontWeight: 700 }}>{change.to}</span>
                  </span>
                )}
              </div>
            ))}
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
