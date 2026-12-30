/**
 * program-store.ts — хранилище и миграторы для UserProgram.
 *
 * localStorage 'he_user_programs' — массив UserProgram (CRUD).
 *  - ПЛ-циклы (LMS) — immutable: cloneFromCycle лишь ссылается на sourceCycleId,
 *    процентки цикла не копируются и не мутируются.
 *  - ББ-программы — полностью редактируемые (cloneFromLibrary / createFromBuild / createBlank).
 *
 * Миграторы:
 *  - cloneFromLibrary(FullProgram)  → editable BB-структура
 *  - cloneFromCycle(cycleId)        → PL-ссылка + пустой оверлей
 *  - createFromBuild(BBPlan, params)→ editable BB-структура из собранного плана
 *  - createBlank(direction)         → пустой стартер
 */
import type { FullProgram, ProgramWeek, ProgramDay } from '../complete-program-library.engine';
import { ruCount, RU_SESSIONS, RU_WEEKS } from '../ru-plural';
import { getCycleById, normalizeCycleDirection } from '../../data/lms-cycles/lms-cycle-index';
import { cycleTemplateToFullProgram } from '../bb/cycle-to-plan';
import { resolveCatalogId } from '../../data/lms-cycles/exercise-alias-map';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { isBodyweightExercise, trueMuscleOf } from '../movement-pattern';
import { translateExerciseName } from '../exercise-name-translate';
import { norm } from '../norm';
import type { SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import type { BBPlan, BBWeek, BBSession, BBExercise, BBSet } from '../bb/bb-builder.engine';
import { notifyPlRuntimeSaved, PL_RUNTIME_KEY } from '../../core/pl-runtime-events';
import {
  type UserProgram,
  type ProgramMeta,
  type ProgramDirection,
  type ProgramSource,
  type BBProgramBody,
  type PLProgramBody,
  type UserWeek,
  type UserSession,
  type UserBlock,
  type UserSet,
  type VolumeBudget,
  type MicrocycleTemplate,
  type Phase,
  type ProgramProgression,
  type ValidationIssue,
  newId,
} from './user-program.types';

const KEY = 'he_user_programs';
const CORRUPT_BACKUP_KEY = 'he_user_programs_backup_corrupt';
const MAX_PROGRAMS = 30;

/* ───────────────────────── CRUD ───────────────────────── */

function isRecord(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readStoredPrograms(): { programs: UserProgram[]; raw: string | null; corrupt: boolean } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return { programs: [], raw: null, corrupt: false };
  }
  if (!raw) return { programs: [], raw, corrupt: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { programs: [], raw, corrupt: true };
  }
  if (!Array.isArray(parsed)) return { programs: [], raw, corrupt: true };
  const programs: UserProgram[] = [];
  let droppedInvalid = false;
  for (const item of parsed) {
    try {
      const migrated = migrateUserProgram(item);
      if (migrated && isUserProgramShape(migrated)) programs.push(migrated);
      else droppedInvalid = true;
    } catch {
      /* битая запись не должна обнулять остальные программы в хранилище */
      droppedInvalid = true;
    }
  }
  return { programs, raw, corrupt: droppedInvalid };
}

export function loadUserPrograms(): UserProgram[] {
  return readStoredPrograms().programs;
}

/** Сырой нечитаемый список нельзя молча перезаписать: сначала сохраняем копию. */
function backupCorruptPrograms(raw: string | null): boolean {
  if (!raw) return true;
  try {
    localStorage.setItem(CORRUPT_BACKUP_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

function defaultProgression(): ProgramProgression {
  return {
    loadStrategy: 'double_progression',
    deloadProtocol: 'pump',
    intensityTechniques: ['none'],
  };
}

/** Normalize programs saved before BB derived metadata was introduced. */
function migrateUserProgram(value: any): UserProgram | null {
  if (!isRecord(value) || !isRecord(value.meta)) return null;
  const program = { ...value } as UserProgram;
  const rawMeta = value.meta as Record<string, any>;
  const nowIso = new Date().toISOString();
  program.meta = {
    ...rawMeta,
    title: typeof rawMeta.title === 'string' ? rawMeta.title : 'Моя программа',
    author: typeof rawMeta.author === 'string' ? rawMeta.author : 'Моя программа',
    goal: typeof rawMeta.goal === 'string' ? rawMeta.goal : 'hypertrophy',
    level: typeof rawMeta.level === 'string' ? rawMeta.level : 'intermediate',
    daysPerWeek: Number.isFinite(rawMeta.daysPerWeek) ? rawMeta.daysPerWeek : 4,
    weeks: Number.isFinite(rawMeta.weeks) ? rawMeta.weeks : 4,
    cycleLength: Number.isFinite(rawMeta.cycleLength) ? rawMeta.cycleLength : 7,
    engineVersion: typeof rawMeta.engineVersion === 'string' ? rawMeta.engineVersion : '1',
    createdAt: typeof rawMeta.createdAt === 'string' ? rawMeta.createdAt : nowIso,
    updatedAt: typeof rawMeta.updatedAt === 'string' ? rawMeta.updatedAt : nowIso,
    source: ['custom', 'cloned_library', 'cloned_cycle', 'from_build'].includes(rawMeta.source)
      ? rawMeta.source
      : 'custom',
  } as ProgramMeta;
  // Миграция спец-полей: weightMode по умолчанию.
  // RIR НЕ подставляем: ручной импорт честно оставляет пустой RIR (потребители
  // читают `rir ?? 2`), а миграция при каждой загрузке превращала «нет данных» в 2.
  const migrateSets = (sets: any) => {
    if (!Array.isArray(sets)) return sets;
    for (const s of sets) {
      if (!isRecord(s)) continue;
      if (!s.weightMode) {
        if (typeof s.pctOf1RM === 'number') s.weightMode = 'pct';
        else if (typeof s.velocityMs === 'number') s.weightMode = 'velocity';
        else s.weightMode = 'kg';
      }
      // RIR-гигиена: битое значение из JSON ('3', NaN, Infinity, вне 0..5) и
      // `null` (явное «не задано») удаляем, а не подменяем на 2; отсутствие/
      // undefined не трогаем. `null` = не задано (см. pushSetValueIssues).
      if ('rir' in s && s.rir !== undefined) {
        const rir = s.rir;
        if (!(typeof rir === 'number' && Number.isFinite(rir) && rir >= 0 && rir <= 5)) {
          delete s.rir;
        }
      }
    }
    return sets;
  };

  const migrateUserWeeks = (weeksRaw: unknown): UserWeek[] | null => {
    if (!Array.isArray(weeksRaw)) return null;
    const weeks: UserWeek[] = [];
    for (let index = 0; index < weeksRaw.length; index += 1) {
      const week = weeksRaw[index];
      if (!isRecord(week)) return null;
      const sessions: UserSession[] = [];
      if (Array.isArray(week.sessions)) {
        for (const ses of week.sessions) {
          if (!isRecord(ses)) return null;
          const blocks: UserBlock[] = [];
          if (Array.isArray(ses.blocks)) {
            for (const b of ses.blocks) {
              if (!isRecord(b)) return null;
              blocks.push({ ...b, sets: migrateSets(b.sets) } as UserBlock);
            }
          }
          sessions.push({
            ...ses,
            // Невалидный день недели (9 из битого JSON) не сохраняем: иначе он
            // уезжал в экспорт и отклонялся импортом.
            ...(Number.isInteger(ses.dayOfWeek) && ses.dayOfWeek >= 0 && ses.dayOfWeek <= 6
              ? { dayOfWeek: ses.dayOfWeek }
              : { dayOfWeek: undefined }),
            phaseOverride: ses.phaseOverride,
            blocks,
          } as UserSession);
        }
      }
      weeks.push({
        ...week,
        week: week.week || index + 1,
        phase: week.phase || 'accumulation',
        deload: Boolean(week.deload || week.phase === 'deload'),
        sessions,
      } as UserWeek);
    }
    return weeks;
  };

  const migrateBodyDefaults = (body: Record<string, any>) => ({
    ...body,
    microcycleTemplate: isRecord(body.microcycleTemplate)
      ? {
          ...body.microcycleTemplate,
          daySlots: Array.isArray(body.microcycleTemplate.daySlots) ? body.microcycleTemplate.daySlots : [],
        }
      : { daySlots: [] },
    volumeBudget: isRecord(body.volumeBudget) ? body.volumeBudget : {},
    progression: isRecord(body.progression) ? body.progression : defaultProgression(),
    constraints: isRecord(body.constraints) ? body.constraints : { equipment: [] },
  });

  if (program.bb) {
    if (!isRecord(program.bb)) return null;
    const weeks = migrateUserWeeks(program.bb.weeks);
    if (!weeks) return null;
    program.bb = {
      ...migrateBodyDefaults(program.bb),
      direction: 'bb',
      weeks,
    } as BBProgramBody;
  }
  if ((program as any).arm) {
    const armBody: any = (program as any).arm;
    if (!isRecord(armBody)) return null;
    const weeks = migrateUserWeeks(armBody.weeks);
    if (!weeks) return null;
    (program as any).arm = {
      ...migrateBodyDefaults(armBody),
      direction: 'arm',
      weeks,
    };
  }
  if ((program as any).combat) {
    const combatBody: any = (program as any).combat;
    if (!isRecord(combatBody)) return null;
    const weeks = migrateUserWeeks(combatBody.weeks);
    if (!weeks) return null;
    (program as any).combat = {
      ...migrateBodyDefaults(combatBody),
      direction: 'combat',
      weeks,
    };
  }
  if (program.pl) {
    const pl: any = program.pl;
    if (!isRecord(pl)) return null;
    if (pl.customWeeks != null && !Array.isArray(pl.customWeeks)) return null;
    if (Array.isArray(pl.customWeeks)) {
      for (const w of pl.customWeeks) {
        if (!isRecord(w)) continue;
        for (const d of Array.isArray(w.days) ? w.days : []) {
          if (!isRecord(d)) continue;
          for (const ex of Array.isArray(d.exercises) ? d.exercises : []) {
            if (isRecord(ex)) migrateSets(ex.sets);
          }
        }
      }
    }
    program.pl = {
      ...pl,
      direction: 'pl',
      sourceCycleId: typeof pl.sourceCycleId === 'string' && pl.sourceCycleId ? pl.sourceCycleId : null,
      schedule: Array.isArray(pl.schedule) ? pl.schedule : [],
      weakPoints: Array.isArray(pl.weakPoints)
        ? pl.weakPoints.filter((item: unknown): item is string => typeof item === 'string')
        : [],
      notes: typeof pl.notes === 'string' ? pl.notes : '',
      workMax: isRecord(pl.workMax) ? pl.workMax : {},
      ...(Array.isArray(pl.customWeeks) ? { customWeeks: pl.customWeeks } : {}),
    } as PLProgramBody;
  }
  if (program.hybrid) {
    const hybrid: any = program.hybrid;
    if (!isRecord(hybrid)) return null;
    if (hybrid.bbWeeks != null && !Array.isArray(hybrid.bbWeeks)) return null;
    const bbWeeks = migrateUserWeeks(Array.isArray(hybrid.bbWeeks) ? hybrid.bbWeeks : []);
    if (!bbWeeks) return null;
    const ref = isRecord(hybrid.plRef) ? hybrid.plRef : {};
    const sessionIndices = (Array.isArray(ref.sessionIndices) ? ref.sessionIndices : []).filter(
      (idx: unknown) => Number.isInteger(idx) && (idx as number) >= 0,
    );
    program.hybrid = {
      ...hybrid,
      direction: 'hybrid',
      plRef: {
        ...ref,
        sourceCycleId: typeof ref.sourceCycleId === 'string' ? ref.sourceCycleId : '',
        sessionIndices,
      },
      bbWeeks,
      notes: typeof hybrid.notes === 'string' ? hybrid.notes : '',
    };
  }
  return program;
}

export function getUserProgram(id: string): UserProgram | null {
  return loadUserPrograms().find((p) => p.meta.id === id) ?? null;
}

/** Результат сохранения: `ok: false` — запись не легла; `reason` отличает битый
 *  формат от переполнения хранилища, чтобы UI не врал про «нет места». */
export interface SaveUserProgramResult {
  ok: boolean;
  reason?: 'invalid' | 'storage';
  programs: UserProgram[];
  /** id программ, вытесненных из хранилища лимитом 30 (только когда список непуст).
   *  Слой движка не чистит их историю/чекпоинты — это делает UI по этому списку. */
  evictedIds?: string[];
}

/**
 * Сохранить программу и честно сообщить, легла ли запись.
 *
 * Раньше `localStorage.setItem` падал в `catch {}`, функция возвращала список,
 * а экран показывал «✅ Сохранено»: при переполнении хранилища правка терялась
 * после перезагрузки молча.
 */
export function trySaveUserProgram(program: UserProgram, note?: string): SaveUserProgramResult {
  const stored = readStoredPrograms();
  const all = stored.programs;
  if (stored.corrupt && !backupCorruptPrograms(stored.raw)) {
    // Нечитаемый сырой список не перезаписываем: без резервной копии данные были бы потеряны.
    return { ok: false, reason: 'storage', programs: all };
  }
  if (!isUserProgramShape(program)) return { ok: false, reason: 'invalid', programs: all };
  const now = new Date().toISOString();
  const rev = note ? { ts: now, note } : undefined;
  const updated: UserProgram = {
    ...program,
    meta: {
      ...program.meta,
      updatedAt: now,
      revisions: rev ? [...(program.meta.revisions ?? []), rev].slice(-20) : program.meta.revisions,
    },
  };
  const idx = all.findIndex((p) => p.meta.id === updated.meta.id);
  if (idx >= 0) all[idx] = updated;
  else all.unshift(updated);
  // Потолок 30 — по свежести, но сохранённая программа не вытесняет сама себя:
  // даже если у 30 старых записей updatedAt в будущем, fresh остаётся в списке,
  // а вылетает самая старая из остальных.
  const others = all
    .filter((p) => p.meta.id !== updated.meta.id)
    .sort((a, b) => String(b.meta.updatedAt || '').localeCompare(String(a.meta.updatedAt || '')))
    .slice(0, MAX_PROGRAMS - 1);
  const capped = [updated, ...others];
  const keptIds = new Set(capped.map((p) => p.meta.id));
  const evictedIds = Array.from(new Set(all.map((p) => p.meta.id))).filter(
    (id) => id !== updated.meta.id && !keptIds.has(id),
  );
  try {
    localStorage.setItem(KEY, JSON.stringify(capped));
    return evictedIds.length ? { ok: true, programs: capped, evictedIds } : { ok: true, programs: capped };
  } catch {
    // Возвращаем ПЕРСИСТЕНТНОЕ состояние: `updated` в `all` уже вставлен, но запись
    // не легла — отдавать его как «сохранённое» нельзя (этим и лечим ложный успех).
    return { ok: false, reason: 'storage', programs: loadUserPrograms() };
  }
}

/** Совместимый API (многие конструкторы ждут массив). Новый код — `trySaveUserProgram`. */
export function saveUserProgram(program: UserProgram, note?: string): UserProgram[] {
  return trySaveUserProgram(program, note).programs;
}

/**
 * Снять опубликованный план, если sidecar `he_pl_runtime_src` относится к
 * удаляемой программе. Импортировать `plan-auto-advance` нельзя — он сам
 * импортирует `getUserProgram` из этого модуля (цикл), поэтому ключи читаем
 * напрямую, а сигнал шлём из `core/pl-runtime-events`.
 */
function clearRuntimeForDeletedProgram(id: string): void {
  let owned = false;
  try {
    const raw = localStorage.getItem('he_pl_runtime_src');
    if (raw) {
      const sidecar = JSON.parse(raw) as { programId?: unknown } | null;
      owned = !!sidecar && typeof sidecar === 'object' && sidecar.programId === id;
    }
  } catch {
    owned = false;
  }
  if (!owned) return;
  try {
    localStorage.removeItem('he_pl_runtime_src');
    localStorage.removeItem(PL_RUNTIME_KEY);
    notifyPlRuntimeSaved();
  } catch {
    /* хранилище недоступно — удаление программы уже состоялось, runtime не трогаем */
  }
}

/** Сигнал UI об изменении undo-истории (имя события принадлежит
 *  `TrainingScreen_parts/hooks/program-undo-history.ts`, импорт UI из engine не нужен). */
function notifyEditorHistoryChangedLocal(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('he-editor-history-changed'));
  } catch {
    /* SSR/тест без window */
  }
}

export interface DeleteUserProgramResult {
  /** true — удаление реально применено к хранилищу (или программы уже не было). */
  ok: boolean;
  /** Фактическое состояние списка программ после операции. */
  programs: UserProgram[];
}

/**
 * Удалить программу с явным результатом. `ok: false` — удаление НЕ применено
 * (битый raw не удалось забэкапить или запись не легла): вызывающий не должен
 * чистить историю/точки и показывать «Удалено», иначе данные живой (битой)
 * записи будут потеряны.
 */
export function deleteUserProgramChecked(id: string): DeleteUserProgramResult {
  const stored = readStoredPrograms();
  if (stored.corrupt && !backupCorruptPrograms(stored.raw)) return { ok: false, programs: loadUserPrograms() };
  const all = stored.programs.filter((p) => p.meta.id !== id);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Запись не легла — программа осталась в хранилище. Возвращаем реальное
    // состояние, чтобы UI не показывал «Удалено» и не терял runtime-план.
    return { ok: false, programs: loadUserPrograms() };
  }
  clearRuntimeForDeletedProgram(id);
  notifyEditorHistoryChangedLocal();
  return { ok: true, programs: all };
}

export function deleteUserProgram(id: string): UserProgram[] {
  return deleteUserProgramChecked(id).programs;
}

/** Удалить одну запись из meta.revisions (по индексу или по совпадению `match`).
 *  Пересохраняет программу без неё. Если передан `match` — ищет ревизию в
 *  сохранённой программе по `ts`+`note` (индекс мог разойтись с in-memory после
 *  undo/восстановления); не нашли — ничего не удаляем и возвращаем null.
 *  При ошибке записи возвращает null: ревизия остаётся и в хранилище, и в UI —
 *  молча терять её нельзя (вызывающий не применяет null). */
export function deleteRevision(id: string, revIdx: number, match?: { ts: string; note: string }): UserProgram | null {
  const stored = readStoredPrograms();
  if (stored.corrupt && !backupCorruptPrograms(stored.raw)) return null;
  const all = stored.programs;
  const idx = all.findIndex((p) => p.meta.id === id);
  if (idx < 0) return null;
  const prog = all[idx];
  const revs = (prog.meta.revisions ?? []).slice();
  if (match) {
    const matchIdx = revs.findIndex((rev) => rev?.ts === match.ts && rev?.note === match.note);
    if (matchIdx < 0) return null;
    revs.splice(matchIdx, 1);
  } else {
    if (revIdx < 0 || revIdx >= revs.length) return prog;
    revs.splice(revIdx, 1);
  }
  const updated: UserProgram = { ...prog, meta: { ...prog.meta, revisions: revs } };
  all[idx] = updated;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Запись не легла: возвращаем null (UI не меняем), иначе удалённая ревизия
    // исчезнет из состояния до следующего успешного сохранения.
    return null;
  }
  return updated;
}

/* ───────────────────────── P2.8: Валидация программы ───────────────────────── */
import { getVolumeLandmarks, normLevel } from '../volume-landmarks.engine';
import { computePlanQualityFor } from '../manual-constructor/manual-quality.engine';

const ADULT_MEVS: Record<string, number> = {
  chest: 8,
  back: 8,
  quads: 6,
  hamstrings: 6,
  glutes: 4,
  shoulders: 6,
  biceps: 6,
  triceps: 6,
  calves: 4,
  abs: 0,
  forearms: 0,
  traps: 0,
};

const MAX_SUPERSET_STEPS = 16;

/**
 * Длина кольца в графе supersetWith при обходе из `start`; 0 — кольца нет.
 * 1 — самозамыкание (A→A), 2 — взаимная пара (A↔B, штатный суперсет), ≥3 — кольцо A→B→C→A.
 * Обход ограничен MAX_SUPERSET_STEPS шагами, чтобы битые данные не зациклили валидацию.
 */
function supersetCycleLength(graph: Record<string, string>, start: string): number {
  const firstSeenAt = new Map<string, number>();
  let id = start;
  for (let step = 0; step < MAX_SUPERSET_STEPS; step++) {
    const seenAt = firstSeenAt.get(id);
    if (seenAt !== undefined) return step - seenAt;
    firstSeenAt.set(id, step);
    const next: string | undefined = graph[id];
    if (!next) return 0;
    id = next;
  }
  return 0;
}

/** Повторы подхода заданы осмысленно: положительное число или AMRAP/диапазон/схема. */
function hasUsableReps(reps: unknown): boolean {
  if (typeof reps === 'number') return Number.isFinite(reps) && reps > 0;
  if (typeof reps === 'string') {
    const text = reps.trim();
    if (!text) return false;
    if (/amrap|max/i.test(text)) return true;
    if (/^[-+]/.test(text)) return false;
    if (/^\d+(?:[.,]\d+)?$/.test(text)) return Number(text.replace(',', '.')) > 0;
    return /\d/.test(text);
  }
  return false;
}

/** Фазы недели UserProgram (канонический набор). */
const CANONICAL_PHASES: readonly Phase[] = ['accumulation', 'intensification', 'deload', 'peaking'];

/** Номер недели: целое положительное число (1-based). */
function isValidWeekNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** Длина микроцикла (тип CycleLength: 5-9). */
function isValidCycleLength(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 5 && value <= 9;
}

/** Привести фазу из библиотеки/билдера к каноническому Phase (в данных встречаются 'Rest-pause', 'Адаптация' и пр.). */
function normalizePhase(raw: unknown): Phase {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const direct = CANONICAL_PHASES.find((phase) => phase === value);
  if (direct) return direct;
  if (/deload|разгруз|делоад/.test(value)) return 'deload';
  if (/peak|пик/.test(value)) return 'peaking';
  if (/intens|интенс|rest.?pause|силов/.test(value)) return 'intensification';
  return 'accumulation';
}

function pushWeekSequenceIssues(
  issues: ValidationIssue[],
  weeks: Array<{ week?: unknown }> | undefined,
  label: string,
): void {
  if (!Array.isArray(weeks) || weeks.length === 0) return;
  for (const week of weeks) {
    const rawWeek = week?.week;
    // Отсутствие поля — legacy-неделя (runtime ищет её по позиции weeks[week-1]);
    // любое присутствующее значение обязано быть целым положительным числом.
    if (rawWeek !== undefined && !isValidWeekNumber(rawWeek)) {
      issues.push({
        level: 'error',
        code: 'BAD_WEEK_NUMBER',
        message: `${label}: номер недели должен быть целым положительным числом (сейчас ${String(rawWeek)})`,
      });
    }
  }
  // Отсутствующее поле week — legacy-неделя: при проверке последовательности
  // считаем её номером по позиции (index + 1), иначе legacy получал ложный WEEK_NUMBERS.
  const numbers = weeks.map((week, index) => (week?.week === undefined ? index + 1 : Number(week?.week)));
  const sequential = numbers.every((value, index) => Number.isInteger(value) && value === index + 1);
  if (sequential) return;
  const shown = weeks
    .map((week, index) => {
      const raw = week?.week;
      return raw === undefined || raw === null || raw === '' ? `#${index + 1}` : String(raw);
    })
    .join(', ');
  issues.push({
    level: 'warning',
    code: 'WEEK_NUMBERS',
    message: `${label}: номера недель должны идти 1..${weeks.length} подряд без дублей (сейчас ${shown})`,
  });
}

function pushWeekSessionLimitIssues(
  issues: ValidationIssue[],
  weeks: Array<{ week?: unknown; sessions?: unknown[] }> | undefined,
  label: string,
): void {
  if (!Array.isArray(weeks)) return;
  for (const week of weeks) {
    if (!Array.isArray(week?.sessions) || week.sessions.length <= 7) continue;
    issues.push({
      level: 'warning',
      code: 'WEEK_TOO_MANY_SESSIONS',
      message: `${label}, неделя ${week.week ?? '?'}: ${week.sessions.length} тренировок — максимум 7 в неделю`,
    });
  }
}

/** Проверки значений подходов (RIR 0–5 как в рантайме/редакторе, вес, %1RM до 150%). */
function pushSetValueIssues(issues: ValidationIssue[], exerciseName: string, sets: unknown): void {
  if (!Array.isArray(sets)) return;
  for (const rawSet of sets) {
    if (!rawSet || typeof rawSet !== 'object' || Array.isArray(rawSet)) continue;
    const set = rawSet as UserSet;
    // `null`/`undefined` = RIR не задан (не ошибка; симметрично migrateSets,
    // где null удаляется при миграции). Строка/нечисло и вне 0..5 — RIR_RANGE.
    if (set.rir != null && typeof set.rir !== 'number') {
      issues.push({
        level: 'error',
        code: 'RIR_RANGE',
        message: `${exerciseName}: RIR «${String(set.rir)}» — не число`,
      });
    } else if (typeof set.rir === 'number' && (!Number.isFinite(set.rir) || set.rir < 0 || set.rir > 5)) {
      issues.push({ level: 'error', code: 'RIR_RANGE', message: `${exerciseName}: RIR ${set.rir} вне 0-5` });
    }
    if (typeof set.weight === 'number' && set.weight < 0) {
      issues.push({ level: 'warning', code: 'WEIGHT_NEG', message: `${exerciseName}: вес ${set.weight} < 0` });
    }
    if (typeof set.pctOf1RM === 'number' && (set.pctOf1RM < 0.3 || set.pctOf1RM > 1.1)) {
      issues.push({
        level: 'warning',
        code: 'PCT_RANGE',
        message: `${exerciseName}: %1RM ${set.pctOf1RM} вне 0.3-1.1`,
      });
    }
    if (typeof set.pctOf1RM === 'number' && (!Number.isFinite(set.pctOf1RM) || set.pctOf1RM > 1.5)) {
      issues.push({
        level: 'error',
        code: 'PCT_LIMIT',
        message: `${exerciseName}: %1RM ${set.pctOf1RM} > 150% — укажите до 150% (1.5)`,
      });
    }
  }
}

/** Валидация обязательного содержимого блока (BB/ARM/COMBAT): ошибки, а не косметика. */
function pushExerciseContentIssues(
  issues: ValidationIssue[],
  block: UserBlock,
  week: number,
  sessionName: string,
): void {
  const where = `Нед ${week} ${sessionName || 'Тренировка'}`;
  const name = typeof block.exerciseName === 'string' ? block.exerciseName.trim() : '';
  const sets = Array.isArray(block.sets) ? block.sets : [];
  // Блок-черновик: имя ещё не выбрано, осмысленной нагрузки нет — такие блоки создают
  // resizeTrainingSessions и авто-заполнение. Пока это заготовка, она не блокирует
  // сохранение; публикация (ManualExport) всё равно отбрасывает блоки без exerciseName.
  const isDraft =
    !name &&
    sets.length <= 1 &&
    !block.supersetWith &&
    !block.supersetKind &&
    sets.every(
      (set) =>
        !set ||
        (!(typeof set.weight === 'number' && set.weight > 0) &&
          set.pctOf1RM == null &&
          set.velocityMs == null &&
          !set.technique &&
          !set.techniques?.length &&
          (!set.setKind || set.setKind === 'normal')),
    );
  if (!name && !isDraft) {
    issues.push({
      level: 'error',
      code: 'NO_EXERCISE_NAME',
      message: `${where}: блок без exerciseName — выберите упражнение`,
    });
  }
  const label = name || 'блок';
  if (sets.length === 0) {
    issues.push({
      level: 'error',
      code: 'BLOCK_EMPTY_SETS',
      message: `${where} ${label}: 0 подходов — добавьте хотя бы один`,
    });
    return;
  }
  // 0/null/''/NaN/отрицательные повторы допустимы только в AMRAP-сете (setKind).
  // AMRAP-строка в соседнем сете не оправдывает numeric 0: блок [AMRAP, 0] — ошибка.
  const isAmrapSet = (set: UserSet): boolean =>
    set?.setKind === 'amrap' || (typeof set?.reps === 'string' && /amrap|max/i.test(set.reps));
  if (sets.some((set) => !isAmrapSet(set) && !hasUsableReps(set?.reps))) {
    issues.push({
      level: 'error',
      code: 'BLOCK_ZERO_REPS',
      message: `${where} ${label}: повторы не заданы или 0 без AMRAP — укажите положительное число или AMRAP`,
    });
  }
}

/** Валидировать UserProgram: errors (блокирующие), warnings (предупреждения), info (информация). */
export function validateProgram(program: UserProgram): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const dir = program.meta.direction;
  const meta = program.meta;

  // 1. Проверка meta
  if (!meta.title || meta.title.trim().length === 0) {
    issues.push({ level: 'error', code: 'NO_TITLE', message: 'Название программы пустое' });
  }
  if (meta.daysPerWeek < 1 || meta.daysPerWeek > 7) {
    issues.push({
      level: 'error',
      code: 'BAD_DAYS',
      message: `Дней/нед должно быть от 1 до 7 (сейчас ${meta.daysPerWeek})`,
    });
  }
  if (meta.weeks < 1 || meta.weeks > 52) {
    issues.push({ level: 'error', code: 'BAD_WEEKS', message: `Недель должно быть от 1 до 52 (сейчас ${meta.weeks})` });
  }
  const metaCycleLength = (meta as { cycleLength?: unknown }).cycleLength;
  if (metaCycleLength !== undefined && !isValidCycleLength(metaCycleLength)) {
    issues.push({
      level: 'error',
      code: 'BAD_CYCLE_LENGTH',
      message: `cycleLength должен быть целым числом 5-9 (сейчас ${String(metaCycleLength)})`,
    });
  }

  // 2. Проверка ББ — пик по неделям (не сумма всех недель)
  if (dir === 'bb' && program.bb) {
    const bb = program.bb;
    if (bb.weeks.length === 0) {
      issues.push({ level: 'warning', code: 'NO_WEEKS', message: 'Программа без недель — добавьте хотя бы одну' });
    }
    pushWeekSequenceIssues(issues, bb.weeks, 'ББ-программа');
    pushWeekSessionLimitIssues(issues, bb.weeks, 'ББ-программа');
    let totalExercises = 0;
    const weeklyByMuscle: Record<string, number[]> = {};
    for (const w of bb.weeks) {
      const weekSets: Record<string, number> = {};
      for (const s of w.sessions) {
        // dayCap 10 (как в bb-finalize enforceSessionExerciseLimit)
        if (s.blocks.length > 10) {
          issues.push({
            level: 'error',
            code: 'DAY_CAP_EXCEEDED',
            message: `Нед ${w.week} ${s.name}: ${s.blocks.length} упражнений (лимит 10) — уберите лишние`,
          });
        }
        // superset цикл и RIR/weight валидация
        const blockIds = new Set(s.blocks.map((b) => b.id));
        for (const b of s.blocks) {
          pushExerciseContentIssues(issues, b, w.week, s.name);
          // Разминочный активатор помечен флагом: не рабочий подход и не раздувает объём.
          if (b.warmupActivator !== true) {
            totalExercises++;
            const m = (b.muscle || 'other').toLowerCase();
            if (m) weekSets[m] = (weekSets[m] || 0) + (b.sets?.length || 0);
          }
          if (b.supersetWith && !blockIds.has(b.supersetWith)) {
            issues.push({
              level: 'warning',
              code: 'SUPERSET_ORPHAN',
              message: `Нед ${w.week} ${b.exerciseName}: supersetWith указывает на несуществующий блок`,
            });
          }
          pushSetValueIssues(issues, b.exerciseName, b.sets);
        }
        // superset cycle detection: A↔B (длина 2) — штатный суперсет из UI,
        // циклом считаем только самозамыкание (A→A) и кольцо ≥3 (A→B→C→A); одно предупреждение на сессию
        const graph: Record<string, string> = {};
        for (const b of s.blocks) if (b.supersetWith) graph[b.id] = b.supersetWith;
        const hasCycle = Object.keys(graph).some((id) => {
          const len = supersetCycleLength(graph, id);
          return len === 1 || len >= 3;
        });
        if (hasCycle) {
          issues.push({
            level: 'warning',
            code: 'SUPERSET_CYCLE',
            message: `Нед ${w.week} ${s.name}: цикл суперсетов — проверьте связи`,
          });
        }
      }
      for (const [m, v] of Object.entries(weekSets)) {
        if (!weeklyByMuscle[m]) weeklyByMuscle[m] = [];
        weeklyByMuscle[m].push(v);
      }
    }
    // Для мышц, встречающихся не каждую неделю — добить нулями до общего числа недель (корректный пик)
    for (const arr of Object.values(weeklyByMuscle)) {
      while (arr.length < bb.weeks.length) arr.push(0);
    }
    const peakByMuscle: Record<string, number> = {};
    for (const [m, arr] of Object.entries(weeklyByMuscle)) peakByMuscle[m] = Math.max(...arr, 0);
    if (totalExercises === 0) {
      issues.push({ level: 'warning', code: 'NO_EXERCISES', message: 'Программа пуста — добавьте упражнения' });
    }
    // Проверка MRV-превышения — единый источник с manual-quality (computePlanQualityFor).
    // Разминочные активаторы в объём/MRV не входят — исключаем их из копии для оценки.
    try {
      const hasWarmupActivator = bb.weeks.some((w) =>
        (w.sessions ?? []).some((s) => (s.blocks ?? []).some((b) => b.warmupActivator === true)),
      );
      const qualityProgram = hasWarmupActivator
        ? {
            ...program,
            bb: {
              ...bb,
              weeks: bb.weeks.map((w) => ({
                ...w,
                sessions: (w.sessions ?? []).map((s) => ({
                  ...s,
                  blocks: (s.blocks ?? []).filter((b) => b.warmupActivator !== true),
                })),
              })),
            },
          }
        : program;
      const q = computePlanQualityFor(qualityProgram, meta.level);
      for (const pm of q.perMuscle) {
        if (pm.status === 'over') {
          issues.push({
            level: 'warning',
            code: 'MRV_EXCEED',
            message: `${pm.muscle}: ${pm.peakSets} сетов/нед (пик) превышает MRV (${pm.mrv})`,
            muscle: pm.muscle,
          });
        } else if (pm.status === 'low' && (pm.muscle === 'chest' || pm.muscle === 'back' || pm.muscle === 'legs')) {
          // low для базовых — info, не спамим high для всех
        }
      }
    } catch {
      // fallback: без quality-оценки MRV не проверяем
    }
    // P2: проверка делода и дней — ВНЕ цикла мышц (раньше дублировались N раз)
    if (meta.weeks >= 6 && !wHasDeload(bb)) {
      issues.push({ level: 'info', code: 'NO_DELOAD', message: 'Длинный цикл без явной делод-недели' });
    }
    if (bb.weeks.length > 0 && bb.weeks[0].sessions.length !== meta.daysPerWeek) {
      issues.push({
        level: 'info',
        code: 'DAYS_MISMATCH',
        message: `meta.daysPerWeek=${meta.daysPerWeek}, но в неделе ${ruCount(bb.weeks[0].sessions.length, RU_SESSIONS)}. Нажмите «Дней/нед» чтобы синхронизировать.`,
      });
    }
  }

  // 2b. Проверка АРМ — как ББ (день ≤10, RIR 0-5, делод)
  if (dir === 'combat' && (program as any).combat) {
    const body: any = (program as any).combat;
    if (!Array.isArray(body.weeks) || body.weeks.length === 0) {
      issues.push({
        level: 'warning',
        code: 'NO_WEEKS',
        message: 'Программа единоборств без недель — добавьте хотя бы одну',
      });
    } else {
      if (body.weeks.length !== meta.weeks) {
        issues.push({
          level: 'warning',
          code: 'COMBAT_META_MISMATCH',
          message: `meta.weeks=${meta.weeks}, в теле ${ruCount(body.weeks.length, RU_WEEKS)} — расхождение`,
        });
      }
      pushWeekSequenceIssues(issues, body.weeks, 'Программа единоборств');
      pushWeekSessionLimitIssues(issues, body.weeks, 'Программа единоборств');
      for (const w of body.weeks) {
        for (const s of w.sessions || []) {
          if ((s.blocks || []).length > 10) {
            issues.push({
              level: 'error',
              code: 'DAY_CAP_EXCEEDED',
              message: `Неделя ${w.week} ${s.name}: ${s.blocks.length} упражнений (лимит 10)`,
            });
          }
          for (const b of s.blocks || []) {
            if (!b) continue;
            pushExerciseContentIssues(issues, b, w.week, s.name);
            pushSetValueIssues(issues, b.exerciseName, b.sets);
          }
        }
      }
    }
  }

  if (dir === 'arm' && (program as any).arm) {
    const armBody: any = (program as any).arm;
    const armWeeks = Array.isArray(armBody.weeks) ? armBody.weeks : [];
    if (armWeeks.length === 0) {
      issues.push({ level: 'warning', code: 'NO_WEEKS', message: 'Арм-программа без недель — добавьте хотя бы одну' });
    }
    pushWeekSequenceIssues(issues, armWeeks, 'Арм-программа');
    pushWeekSessionLimitIssues(issues, armWeeks, 'Арм-программа');
    for (const w of armWeeks) {
      for (const s of w.sessions ?? []) {
        if (s.blocks.length > 10) {
          issues.push({
            level: 'error',
            code: 'DAY_CAP_EXCEEDED',
            message: `Нед ${w.week} ${s.name}: ${s.blocks.length} упражнений (лимит 10)`,
          });
        }
        for (const b of s.blocks ?? []) {
          if (!b) continue;
          pushExerciseContentIssues(issues, b, w.week, s.name);
          pushSetValueIssues(issues, b.exerciseName, b.sets);
        }
      }
    }
    if (meta.weeks >= 6 && !armWeeks.some((w: any) => w.deload || w.phase === 'deload')) {
      issues.push({ level: 'info', code: 'NO_DELOAD', message: 'Длинный арм-цикл без делода' });
    }
  }

  // 3. Проверка ПЛ
  if (dir === 'pl' && program.pl) {
    // Реальная ссылка на LMS-цикл; протухший sourceCycleId (цикл не найден) — custom-фолбэк,
    // его содержимое проверяем как свой цикл.
    const hasReferencedCycle = !!program.pl.sourceCycleId && !!getReferencedCycle(program);
    if (!hasReferencedCycle && (!program.pl.customWeeks || program.pl.customWeeks.length === 0)) {
      issues.push({ level: 'error', code: 'NO_CYCLE', message: 'Не выбран ПЛ-цикл и нет своего custom-цикла' });
    }
    // Проверки содержимого — только для своего цикла: у LMS-ссылки customWeeks лишь
    // оверлей/скелет и на публикацию не влияет.
    const customWeeks = !hasReferencedCycle ? program.pl.customWeeks : undefined;
    if (Array.isArray(customWeeks) && customWeeks.length > 0) {
      pushWeekSequenceIssues(issues, customWeeks, 'ПЛ-программа');
      let totalPLEx = 0;
      for (const w of customWeeks) {
        for (const d of w.days ?? []) {
          const dayLabel = `Нед ${w.week} ${d.name || 'День'}`;
          const dayExercises = Array.isArray(d.exercises) ? d.exercises : [];
          // dayCap 10 (как в BB/ARM/COMBAT/hybrid: DAY_CAP_EXCEEDED).
          if (dayExercises.length > 10) {
            issues.push({
              level: 'error',
              code: 'DAY_CAP_EXCEEDED',
              message: `${dayLabel}: ${dayExercises.length} упражнений (лимит 10) — уберите лишние`,
            });
          }
          for (const ex of dayExercises) {
            totalPLEx++;
            // Имя в ПЛ — подпись поверх lift; runtime сохраняет безымянные упражнения
            // (данные не теряются), поэтому пустое имя — предупреждение, не блокер.
            const exName = typeof ex.name === 'string' ? ex.name.trim() : '';
            const label = exName || 'упражнение';
            if (!exName) {
              issues.push({
                level: 'warning',
                code: 'NO_EXERCISE_NAME',
                message: `${dayLabel}: упражнение без названия — выберите упражнение`,
              });
            }
            const exSets = Array.isArray(ex.sets) ? ex.sets : [];
            pushSetValueIssues(issues, `${dayLabel} ${label}`, exSets);
            if (exSets.length === 0) {
              issues.push({
                level: 'error',
                code: 'BLOCK_EMPTY_SETS',
                message: `${dayLabel} ${label}: 0 подходов — добавьте хотя бы один`,
              });
            } else if (exSets.some((set) => !hasUsableReps(set?.reps))) {
              issues.push({
                level: 'error',
                code: 'BLOCK_ZERO_REPS',
                message: `${dayLabel} ${label}: повторы не заданы или 0 — укажите положительное число`,
              });
            }
          }
        }
      }
      if (totalPLEx === 0) {
        issues.push({
          level: 'warning',
          code: 'PL_NO_EXERCISES',
          message: 'Свой ПЛ-цикл без упражнений — добавьте упражнения',
        });
      }
    }
  }

  // 4. Проверка Hybrid — строже для PRO
  if (dir === 'hybrid') {
    if (!program.hybrid) {
      issues.push({ level: 'error', code: 'NO_HYBRID_BODY', message: 'Hybrid-программа не содержит тела программы' });
    } else {
      if (!program.hybrid.plRef?.sourceCycleId) {
        issues.push({
          level: 'warning',
          code: 'HYBRID_NO_CYCLE',
          message: 'Hybrid-программа без ПЛ-цикла — только ББ',
        });
      }
      if (!Array.isArray(program.hybrid.bbWeeks)) {
        issues.push({ level: 'error', code: 'HYBRID_BAD_BB_WEEKS', message: 'Hybrid ББ-недели имеют неверный формат' });
      } else if (program.hybrid.bbWeeks.length === 0) {
        issues.push({ level: 'info', code: 'HYBRID_NO_BB', message: 'Hybrid без ББ-недель — добавьте ББ-аксессуары' });
      } else {
        pushWeekSequenceIssues(issues, program.hybrid.bbWeeks, 'Hybrid ББ-недели');
        pushWeekSessionLimitIssues(issues, program.hybrid.bbWeeks, 'Hybrid ББ-недели');
        for (const week of program.hybrid.bbWeeks) {
          for (const session of week.sessions ?? []) {
            if ((session.blocks ?? []).length > 10) {
              issues.push({
                level: 'error',
                code: 'DAY_CAP_EXCEEDED',
                message: `Нед ${week.week} ${session.name}: ${(session.blocks ?? []).length} упражнений (лимит 10) — уберите лишние`,
              });
            }
            for (const block of session.blocks ?? []) {
              pushExerciseContentIssues(issues, block, week.week, session.name);
              pushSetValueIssues(issues, block.exerciseName, block.sets);
            }
          }
        }
        if (
          typeof program.hybrid.weeksOverride === 'number' &&
          program.hybrid.weeksOverride !== program.hybrid.bbWeeks.length
        ) {
          issues.push({
            level: 'error',
            code: 'HYBRID_WEEKS_MISMATCH',
            message: `Hybrid weeksOverride=${program.hybrid.weeksOverride}, но bbWeeks ${program.hybrid.bbWeeks.length} — синхронизируйте (блокирует сохранение)`,
          });
        }
        if (program.hybrid.bbWeeks.length !== meta.weeks) {
          issues.push({
            level: 'warning',
            code: 'HYBRID_META_MISMATCH',
            message: `meta.weeks=${meta.weeks}, но hybrid bbWeeks ${program.hybrid.bbWeeks.length} — проверьте`,
          });
        }
      }
    }
  }
  return issues;
}

export function getProgramBlockingIssue(program: UserProgram): ValidationIssue | undefined {
  return validateProgram(program).find((issue) => issue.level === 'error');
}

/** Элемент массива подходов — объект (не null/примитив): иначе валидация/рантайм падают. */
function isValidSetList(sets: unknown): boolean {
  return Array.isArray(sets) && sets.every((set) => !!set && typeof set === 'object' && !Array.isArray(set));
}

/** Проверить минимальную форму программы и дозаполнить безопасные дефолты (без потери данных). */
function hasUserProgramShape(value: unknown): value is UserProgram {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<UserProgram>;
  const meta = candidate.meta;
  if (!meta || typeof meta !== 'object') return false;
  if (typeof meta.id !== 'string' || typeof meta.title !== 'string') return false;
  if (!['bb', 'pl', 'hybrid', 'arm', 'combat'].includes(meta.direction)) return false;
  if (!Number.isInteger(meta.daysPerWeek) || meta.daysPerWeek < 1 || meta.daysPerWeek > 7) return false;
  if (!Number.isInteger(meta.weeks) || meta.weeks < 1 || meta.weeks > 52) return false;
  if (meta.cycleLength !== undefined && !isValidCycleLength(meta.cycleLength)) return false;
  if (meta.direction === 'combat') {
    return (
      !!candidate.combat &&
      Array.isArray(candidate.combat.weeks) &&
      candidate.combat.weeks.every(
        (week) =>
          !!week &&
          (week.week === undefined || isValidWeekNumber(week.week)) &&
          Array.isArray(week.sessions) &&
          new Set(week.sessions.map((session) => session?.id)).size === week.sessions.length &&
          week.sessions.every(
            (session) =>
              !!session &&
              typeof session.id === 'string' &&
              Array.isArray(session.blocks) &&
              new Set(session.blocks.map((block) => block?.id)).size === session.blocks.length &&
              session.blocks.every(
                (block) =>
                  !!block &&
                  typeof block.id === 'string' &&
                  typeof block.exerciseName === 'string' &&
                  isValidSetList(block.sets),
              ),
          ),
      )
    );
  }
  if (meta.direction === 'arm') {
    return (
      !!candidate.arm &&
      Array.isArray(candidate.arm.weeks) &&
      candidate.arm.weeks.every(
        (week) =>
          !!week &&
          (week.week === undefined || isValidWeekNumber(week.week)) &&
          Array.isArray(week.sessions) &&
          new Set(week.sessions.map((session) => session?.id)).size === week.sessions.length &&
          week.sessions.every(
            (session) =>
              !!session &&
              typeof session.id === 'string' &&
              Array.isArray(session.blocks) &&
              new Set(session.blocks.map((block) => block?.id)).size === session.blocks.length &&
              session.blocks.every(
                (block) =>
                  !!block &&
                  typeof block.id === 'string' &&
                  typeof block.exerciseName === 'string' &&
                  isValidSetList(block.sets),
              ),
          ),
      )
    );
  }
  if (meta.direction === 'bb') {
    return (
      !!candidate.bb &&
      Array.isArray(candidate.bb.weeks) &&
      candidate.bb.weeks.every(
        (week) =>
          !!week &&
          (week.week === undefined || isValidWeekNumber(week.week)) &&
          Array.isArray(week.sessions) &&
          new Set(week.sessions.map((session) => session?.id)).size === week.sessions.length &&
          week.sessions.every(
            (session) =>
              !!session &&
              typeof session.id === 'string' &&
              Array.isArray(session.blocks) &&
              new Set(session.blocks.map((block) => block?.id)).size === session.blocks.length &&
              session.blocks.every(
                (block) =>
                  !!block &&
                  typeof block.id === 'string' &&
                  typeof block.exerciseName === 'string' &&
                  isValidSetList(block.sets),
              ),
          ),
      )
    );
  }
  if (meta.direction === 'pl') {
    const customWeeks = candidate.pl?.customWeeks;
    return (
      !!candidate.pl &&
      Array.isArray(candidate.pl.schedule) &&
      candidate.pl.schedule.every(
        (item) =>
          item &&
          Number.isInteger(item.sessionIdx) &&
          Number.isInteger(item.dayOfWeek) &&
          item.dayOfWeek >= 0 &&
          item.dayOfWeek <= 6,
      ) &&
      new Set(candidate.pl.schedule.map((item) => item.sessionIdx)).size === candidate.pl.schedule.length &&
      (customWeeks == null ||
        (Array.isArray(customWeeks) &&
          customWeeks.every(
            (week) =>
              !!week &&
              Number.isInteger(week.week) &&
              Array.isArray(week.days) &&
              week.days.every(
                (day) =>
                  !!day &&
                  typeof day.name === 'string' &&
                  Array.isArray(day.exercises) &&
                  day.exercises.every(
                    (exercise) => !!exercise && typeof exercise.name === 'string' && isValidSetList(exercise.sets),
                  ),
              ),
          )))
    );
  }
  return (
    !!candidate.hybrid &&
    Array.isArray(candidate.hybrid.bbWeeks) &&
    candidate.hybrid.bbWeeks.every(
      (week) =>
        !!week &&
        (week.week === undefined || isValidWeekNumber(week.week)) &&
        Array.isArray(week.sessions) &&
        new Set(week.sessions.map((session) => session?.id)).size === week.sessions.length &&
        week.sessions.every(
          (session) =>
            !!session &&
            typeof session.id === 'string' &&
            Array.isArray(session.blocks) &&
            new Set(session.blocks.map((block) => block?.id)).size === session.blocks.length &&
            session.blocks.every(
              (block) =>
                !!block &&
                typeof block.id === 'string' &&
                typeof block.exerciseName === 'string' &&
                isValidSetList(block.sets),
            ),
        ),
    ) &&
    !!candidate.hybrid.plRef &&
    Array.isArray(candidate.hybrid.plRef.sessionIndices) &&
    candidate.hybrid.plRef.sessionIndices.every((index) => Number.isInteger(index) && index >= 0) &&
    new Set(candidate.hybrid.plRef.sessionIndices).size === candidate.hybrid.plRef.sessionIndices.length
  );
}

/**
 * Проверить форму программы перед импортом/загрузкой и нормализовать безопасные
 * дефолты в самом объекте: `checkImportedProgram`/импорт возвращают его же, поэтому
 * редактор должен получить готовые `workMax`/`weakPoints`/`notes` и массивы тела.
 */
function fillUserWeekDefaults(weeks: UserWeek[]): void {
  for (const week of weeks) {
    if (
      typeof week.phase !== 'string' ||
      !['accumulation', 'intensification', 'deload', 'peaking'].includes(week.phase)
    ) {
      week.phase = 'accumulation';
    }
    if (typeof week.deload !== 'boolean') week.deload = week.phase === 'deload';
  }
}

function fillBodyDefaults(body: Record<string, any>, direction: string): void {
  body.direction = direction;
  if (!isRecord(body.microcycleTemplate)) body.microcycleTemplate = { daySlots: [] };
  else if (!Array.isArray(body.microcycleTemplate.daySlots)) body.microcycleTemplate.daySlots = [];
  if (!isRecord(body.volumeBudget)) body.volumeBudget = {};
  if (!isRecord(body.progression)) body.progression = defaultProgression();
  if (!isRecord(body.constraints)) body.constraints = { equipment: [] };
  else if (!Array.isArray(body.constraints.equipment)) body.constraints.equipment = [];
  if (Array.isArray(body.weeks)) fillUserWeekDefaults(body.weeks);
}

/**
 * Безопасные дефолты формы (не трогает подходы/их пустые rir/weight):
 * редактор получает готовые `workMax`/`weakPoints`/`notes` и массивы тела.
 */
function applyShapeDefaults(program: UserProgram): void {
  if (program.pl) {
    const pl = program.pl as any;
    if (!isRecord(pl.workMax)) pl.workMax = {};
    if (!Array.isArray(pl.weakPoints)) pl.weakPoints = [];
    else pl.weakPoints = pl.weakPoints.filter((item: unknown) => typeof item === 'string');
    if (typeof pl.notes !== 'string') pl.notes = '';
    if (pl.sourceCycleId != null && typeof pl.sourceCycleId !== 'string') pl.sourceCycleId = null;
    if (Array.isArray(pl.customWeeks)) {
      for (const week of pl.customWeeks as any[]) {
        if (week && typeof week === 'object' && week.phase == null) week.phase = 'accumulation';
      }
    }
  }
  if (program.bb) fillBodyDefaults(program.bb as any, 'bb');
  if ((program as any).arm) fillBodyDefaults((program as any).arm, 'arm');
  if ((program as any).combat) fillBodyDefaults((program as any).combat, 'combat');
  if (program.hybrid) {
    const hybrid = program.hybrid as any;
    hybrid.direction = 'hybrid';
    if (Array.isArray(hybrid.bbWeeks)) fillUserWeekDefaults(hybrid.bbWeeks);
    if (!isRecord(hybrid.plRef)) hybrid.plRef = { sourceCycleId: '', sessionIndices: [] };
    else {
      if (typeof hybrid.plRef.sourceCycleId !== 'string') hybrid.plRef.sourceCycleId = '';
      if (!Array.isArray(hybrid.plRef.sessionIndices)) hybrid.plRef.sessionIndices = [];
    }
    if (typeof hybrid.notes !== 'string') hybrid.notes = '';
  }
}

/** Нормализовать одну программу (в т.ч. легаси без части meta-полей) в валидный UserProgram. */
export function normalizeUserProgram(value: unknown): UserProgram | null {
  if (!isRecord(value) || !isRecord(value.meta)) return null;
  // Проверка структуры ДО миграции: мигратор умеет чистить старые поля, но не должен
  // «лечить» повреждённые sessions/blocks/refs подменой на пустые массивы.
  const rawMeta = value.meta;
  const probe = {
    ...value,
    meta: {
      ...rawMeta,
      daysPerWeek: Number.isFinite(rawMeta.daysPerWeek) ? rawMeta.daysPerWeek : 4,
      weeks: Number.isFinite(rawMeta.weeks) ? rawMeta.weeks : 4,
    },
  };
  if (!hasUserProgramShape(probe)) return null;
  let migrated: UserProgram | null;
  try {
    migrated = migrateUserProgram(value);
  } catch {
    return null;
  }
  if (!migrated) return null;
  try {
    if (!hasUserProgramShape(migrated)) return null;
    applyShapeDefaults(migrated);
  } catch {
    return null;
  }
  return migrated;
}

/**
 * Проверить форму программы и нормализовать безопасные дефолты в объекте:
 * импорт/бэкап получают готовые `workMax`/`weakPoints`/`notes` и массивы тела.
 * Легаси-программы (без части meta-полей) принимаются после миграции.
 */
export function isUserProgramShape(value: unknown): value is UserProgram {
  if (!value || typeof value !== 'object') return false;
  if (hasUserProgramShape(value)) {
    try {
      applyShapeDefaults(value);
    } catch {
      /* замороженный/экзотический объект: форма валидна */
    }
    return true;
  }
  try {
    const normalized = normalizeUserProgram(value);
    if (!normalized) return false;
    Object.assign(value as object, normalized);
    return true;
  } catch {
    return false;
  }
}

function wHasDeload(bb: BBProgramBody): boolean {
  return bb.weeks.some((w) => w.deload || w.phase === 'deload');
}

/* ───────────────────────── Миграторы ───────────────────────── */

function baseMeta(
  partial: Partial<ProgramMeta> & {
    direction: ProgramDirection;
    source: ProgramSource;
    title: string;
    weeks: number;
    daysPerWeek: number;
  },
): ProgramMeta {
  const now = new Date().toISOString();
  return {
    id: newId('prog'),
    author: partial.author ?? 'Моя программа',
    goal: partial.goal ?? 'hypertrophy',
    level: partial.level ?? 'intermediate',
    createdAt: now,
    updatedAt: now,
    tags: partial.tags ?? [],
    ...partial,
  } as ProgramMeta;
}

function libraryMuscleKey(raw: string | null | undefined): string {
  const m = String(raw ?? '')
    .toLowerCase()
    .trim();
  if (!m) return '';
  if (m === 'legs') return 'quads';
  if (m === 'arms') return 'biceps';
  if (m === 'delts') return 'shoulders';
  return m;
}

/** Найти упражнение каталога по имени/алиасу/переводу (для мышцы и bodyweight-признака). */
function findCatalogExercise(name: string): (typeof EXERCISE_CATALOG)[number] | undefined {
  const raw = String(name ?? '').trim();
  if (!raw) return undefined;
  const seeds = [raw, translateExerciseName(raw)];
  const variants = Array.from(
    new Set(
      seeds
        .flatMap((value) => [value, value.split(/\s*\/\s*/)[0], value.replace(/\s+(?:5\/3\/1|bbb)$/i, '').trim()])
        .map((value) => norm(value))
        .filter(Boolean),
    ),
  );
  for (const variant of variants) {
    const id = resolveCatalogId(variant);
    if (!id) continue;
    const hit = EXERCISE_CATALOG.find((exercise) => exercise.id === id);
    if (hit) return hit;
  }
  for (const variant of variants) {
    let hit = EXERCISE_CATALOG.find((exercise) => norm(exercise.name) === variant);
    if (!hit) {
      hit = EXERCISE_CATALOG.find((exercise) => {
        const catalogName = norm(exercise.name);
        return (
          catalogName.length >= 4 &&
          variant.length >= 4 &&
          (catalogName.includes(variant) || variant.includes(catalogName))
        );
      });
    }
    if (hit) return hit;
  }
  return undefined;
}

/** Явно bodyweight-упражнение по каталогу (Мёртвый жук, Лодочка, Ягодичный мост и т.п.). */
export function isCatalogBodyweightExerciseName(name: string): boolean {
  const hit = findCatalogExercise(name);
  if (!hit) return false;
  const raw = hit as any;
  const equipment = raw.equipment;
  const eqArr = Array.isArray(equipment) ? equipment : [String(equipment ?? '')];
  return raw.loadModel === 'bodyweight' || eqArr.includes('bodyweight') || raw.type === 'bodyweight';
}

/** Мышца упражнения из библиотечной программы по каталогу (имя/алиас → trueMuscleOf/group). */
function libraryCatalogMuscle(name: string): string {
  const hit = findCatalogExercise(name);
  if (!hit) return '';
  return libraryMuscleKey(trueMuscleOf(hit) || hit.group || '');
}

/** Фолбэк мышцы по фокусу/имени дня библиотеки, если каталог не узнал упражнение. */
function libraryMuscleFromDay(day: ProgramDay | undefined): string {
  const haystack = `${day?.focus ?? ''} ${day?.name ?? ''}`.toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/chest|груд|push|жим/, 'chest'],
    [/back|спин|pull|тяг|row/, 'back'],
    [/quads|квадр|legs|ног|squat|присед/, 'quads'],
    [/ham|бицепс бедра|rdl|deadlift|становая/, 'hamstrings'],
    [/glute|ягод|hip/, 'glutes'],
    [/calves|икр|calf/, 'calves'],
    [/tricep|триц/, 'triceps'],
    [/bicep|бицепс|arms|рук/, 'biceps'],
    [/shoulder|delt|плеч|ohp|overhead/, 'shoulders'],
    [/core|abs|пресс|кор|plank|планк/, 'core'],
  ];
  for (const [pattern, muscle] of rules) {
    if (pattern.test(haystack)) return muscle;
  }
  return 'other';
}

function libraryReps(raw: unknown): number | string {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const text = String(raw ?? '').trim();
  if (/^\d+$/.test(text)) {
    const numeric = Number(text);
    return Number.isFinite(numeric) ? numeric : text;
  }
  return String(raw ?? '');
}

/** Клонировать программу из библиотеки (FullProgram) → редактируемая ББ-структура. */
export function cloneFromLibrary(program: FullProgram): UserProgram {
  const sourceWeeks = Array.isArray(program.weeks) ? program.weeks : [];
  const declaredWeeks = Math.trunc(Number(program.durationWeeks));
  const targetWeeks = Math.min(
    52,
    Math.max(sourceWeeks.length, Number.isFinite(declaredWeeks) && declaredWeeks > 0 ? declaredWeeks : 0),
  );
  const weeks: UserWeek[] = [];
  for (let index = 0; index < targetWeeks; index += 1) {
    const template = sourceWeeks.length > 0 ? sourceWeeks[index % sourceWeeks.length] : undefined;
    if (!template) break;
    // Размножаем шаблонную неделю до объявленной длины (в библиотеке часто описана
    // только неделя 1 при durationWeeks 8/12); номера недель — 1..N подряд.
    weeks.push(weekFromLibrary(template, index, index + 1));
  }
  if (weeks.length === 0) {
    // Источник без описанных недель (например, ещё не распарсенный исходный файл):
    // отдаём сохраняемый скелет из одной пустой недели, а не meta.weeks=0.
    weeks.push({ week: 1, phase: 'accumulation', deload: false, sessions: [] });
  }
  // Дней в неделю — по числу сессий первой недели с днями (rest-дни остаются
  // пустыми сессиями); clamp 1..7 — валидатор не принимает 8/9.
  const sessionDays = weeks.find((w) => w.sessions.length > 0)?.sessions.length;
  const declaredDays = Number(program.daysPerWeek);
  const fallbackDays = Number.isFinite(declaredDays) && declaredDays > 0 ? Math.round(declaredDays) : 1;
  const daysPerWeek = Math.max(1, Math.min(7, sessionDays ?? fallbackDays));
  const microcycle = microcycleFromLibrary(program);
  const body: BBProgramBody = {
    direction: 'bb',
    microcycleTemplate: microcycle,
    weeks,
    volumeBudget: {},
    progression: defaultProgression(),
    constraints: { equipment: program.equipmentNeeded ?? [] },
  };
  // Провенанс шаблонов v2 (sourceNote «по мотивам…») и модель прогрессии сохраняем
  // в meta.notes/tags: иначе клон v2-программы терял бы источник и прогрессию.
  const v2 = program as FullProgram & { sourceNote?: unknown };
  const sourceNote = typeof v2.sourceNote === 'string' ? v2.sourceNote.trim() : '';
  const progressionModel =
    typeof program.progressionModel === 'string' && program.progressionModel.trim()
      ? program.progressionModel.trim()
      : '';
  const notesParts: string[] = [];
  if (sourceNote) notesParts.push(sourceNote);
  if (sourceNote && progressionModel) notesParts.push(`Прогрессия: ${progressionModel}`);
  const libraryNotes = notesParts.join(' ');
  const meta = baseMeta({
    title: program.name + ' (копия)',
    author: program.author,
    goal: program.goal,
    level: program.level,
    daysPerWeek,
    weeks: weeks.length,
    direction: 'bb',
    source: 'cloned_library',
    parentId: program.id,
    tags: sourceNote ? [program.type, 'библиотека v2'] : [program.type],
    ...(libraryNotes ? { notes: libraryNotes } : {}),
  });
  return { meta, bb: body };
}

function formatLibraryMultiplier(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * Заметка недели из библиотечной FullProgram: множители объёма/интенсивности
 * (в UserWeek нет отдельных полей) и делод — чтобы клон не «схлопывал» недели
 * вроде объёмной прогрессии RP 1.0 → 1.3 в одинаковые.
 */
function libraryWeekProgressionNote(w: ProgramWeek): string | undefined {
  const vol = typeof w.volumeMultiplier === 'number' && Number.isFinite(w.volumeMultiplier) ? w.volumeMultiplier : null;
  const intensity =
    typeof w.intensityMultiplier === 'number' && Number.isFinite(w.intensityMultiplier) ? w.intensityMultiplier : null;
  if (vol == null && intensity == null) return undefined;
  const parts: string[] = [];
  if (typeof w.phase === 'string' && w.phase.trim()) parts.push(`фаза: ${w.phase.trim()}`);
  const multipliers: string[] = [];
  if (vol != null) multipliers.push(`объём ×${formatLibraryMultiplier(vol)}`);
  if (intensity != null) multipliers.push(`интенсивность ×${formatLibraryMultiplier(intensity)}`);
  parts.push(multipliers.join(', '));
  if (w.deload) parts.push('делод');
  return `${parts.join(' · ')} — ориентир шаблона.`;
}

function weekFromLibrary(w: ProgramWeek, wi: number, weekNumber?: number): UserWeek {
  const phase = normalizePhase(w.phase);
  const progressionNote = libraryWeekProgressionNote(w);
  // Rest-дни сохраняем пустыми сессиями: длина недели равна исходному циклу.
  const sessions = (w.days ?? []).map((d, di) => sessionFromLibrary(d, di));
  if (progressionNote) {
    const firstWorking = sessions.find((session) => session.blocks.length > 0);
    if (firstWorking) {
      firstWorking.note = firstWorking.note ? `${firstWorking.note} · ${progressionNote}` : progressionNote;
    }
  }
  return {
    week: weekNumber ?? w.week ?? wi + 1,
    phase,
    deload: !!w.deload || phase === 'deload',
    ...(progressionNote ? { note: progressionNote } : {}),
    sessions,
  };
}

function sessionFromLibrary(d: ProgramDay, di: number): UserSession {
  return {
    id: newId('ses'),
    name: d.name ?? `День ${d.day ?? di + 1}`,
    focus: d.focus ?? '',
    blocks: (d.exercises ?? [])
      .map((e, ei) => blockFromLibrary(e, ei, d))
      .filter((block): block is UserBlock => block !== null),
    warmup: d.warmup,
    cooldown: d.cooldown,
  };
}

function blockFromLibrary(e: ProgramDay['exercises'][number], ei: number, day?: ProgramDay): UserBlock | null {
  const setCount = typeof e.sets === 'number' && Number.isFinite(e.sets) ? Math.trunc(e.sets) : 0;
  // Rest-день/служебная строка с sets:0 — не блок (иначе BLOCK_EMPTY_SETS).
  if (setCount <= 0) return null;
  const reps = libraryReps(e.reps);
  // RIR в библиотеке встречается вне шкалы 0-5 (кардио/мобилити 6-7) — clamp к канону.
  const rawRir = typeof e.rir === 'number' && Number.isFinite(e.rir) ? e.rir : 2;
  const rir = Math.max(0, Math.min(5, rawRir));
  const sets: UserSet[] = Array.from({ length: setCount }, () => ({
    reps,
    rir,
    restSec: e.restSec,
    note: e.notes,
  }));
  return {
    id: newId('blk'),
    type: ei === 0 ? 'compound' : 'accessory',
    exerciseName: e.name,
    muscle: libraryCatalogMuscle(e.name) || libraryMuscleFromDay(day),
    role: ei === 0 ? 'primary' : 'accessory',
    sets,
    note: e.progression,
  };
}

function microcycleFromLibrary(program: FullProgram): MicrocycleTemplate {
  const firstWeek = program.weeks?.[0];
  const days = firstWeek?.days ?? [];
  return {
    daySlots: days.map((d, i) => ({
      day: i + 1,
      label: d.name ?? `День ${i + 1}`,
      muscles: (d.focus ?? '')
        .split(/[,/+&]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((m) => ({ muscle: m, role: 'primary' as const })),
    })),
  };
}

/** Канон учебных дней по умолчанию (как TRAINING_DAY_ORDER в редакторе): Пн·Ср·Пт·Вт·Чт·Сб·Вс. */
const PL_DEFAULT_SCHEDULE_DAYS = [0, 2, 4, 1, 3, 5, 6] as const;

/** Клонировать ПЛ-цикл (LMS) → ссылка + пустой оверлей. Цикл immutable.
 *  ББ-цикл LMS — редактируемая ББ-программа (как в библиотеке ББ-авто). */
export function cloneFromCycle(cycleId: string): UserProgram | null {
  const cycle = getCycleById(cycleId);
  if (!cycle) return null;
  if (normalizeCycleDirection(cycle.meta.direction) === 'bodybuilding') {
    return cloneFromLibrary(cycleTemplateToFullProgram(cycle));
  }
  const meta = baseMeta({
    title: cycle.meta.title + ' (моя копия)',
    author: 'LMS/PROF',
    goal: cycle.meta.period === 'strength' ? 'powerlifting' : 'hypertrophy',
    level:
      cycle.meta.level === 'novice'
        ? 'beginner'
        : cycle.meta.level === 'KMS-MS' || cycle.meta.level === 'MS-MSMK'
          ? 'advanced'
          : 'intermediate',
    daysPerWeek: cycle.meta.sessionsPerWeek,
    weeks: cycle.meta.weeks,
    direction: 'pl',
    source: 'cloned_cycle',
    parentId: cycle.meta.id,
    tags: [cycle.meta.direction, cycle.meta.period],
  });
  const body: PLProgramBody = {
    direction: 'pl',
    sourceCycleId: cycle.meta.id,
    schedule: Array.from({ length: cycle.meta.sessionsPerWeek }, (_, i) => ({
      sessionIdx: i,
      dayOfWeek: PL_DEFAULT_SCHEDULE_DAYS[i % PL_DEFAULT_SCHEDULE_DAYS.length],
    })),
    weakPoints: [],
    notes: '',
    workMax: {},
  };
  return { meta, pl: body };
}

/** Создать UserProgram из собранного ББ-плана (BBPlan). */
export function createFromBuild(
  plan: BBPlan,
  params: {
    title?: string;
    goal?: string;
    level?: string;
    weakPoints?: string[];
    equipment?: string[];
    /** Исходная FullProgram (если план получен из клонирования библиотечной программы) — используется
     *  для восстановления phase/deload/weeks-структуры, иначе вычисляется из week.week/totalWeeks. */
    originalProgram?: FullProgram;
  },
): UserProgram {
  const totalWeeks = plan.weeks?.length ?? 0;
  const weeks = (plan.weeks ?? []).map((w) => weekFromBuild(w, totalWeeks, params.originalProgram));
  const microcycle: MicrocycleTemplate = {
    daySlots: (plan.weeks?.[0]?.sessions ?? []).map((s, i) => {
      // Собираем фокус дня (мышцы) из реальных упражнений недели 1 (дедуп по muscle).
      const muscles = Array.from(new Set((s.exercises ?? []).map((e) => e.muscle).filter(Boolean)));
      return {
        day: i + 1,
        label: s.sessionTag ?? 'День ' + (i + 1),
        muscles: muscles.map((m) => ({ muscle: m, role: 'primary' as const })),
      };
    }),
  };
  const body: BBProgramBody = {
    direction: 'bb',
    microcycleTemplate: microcycle,
    weeks,
    volumeBudget: Object.fromEntries(
      Object.entries(plan.volumeTargets || {}).map(([muscle, target]) => [
        muscle,
        {
          muscle,
          mev: target.mev,
          mav: target.mav,
          mrv: target.mrv,
          target: target.targetSets,
        },
      ]),
    ),
    progression: {
      loadStrategy: 'double_progression',
      deloadProtocol: 'pump',
      intensityTechniques: ['none'],
    },
    constraints: {
      equipment: params.equipment ?? plan.safetyConstraints?.equipment ?? [],
      avoidAxialLoad: plan.safetyConstraints?.avoidAxialLoad,
      excludedExercises: plan.safetyConstraints?.excludedExercises,
      injuries: plan.safetyConstraints?.excludedMuscles?.map((muscle) => ({ muscle, grade: 'excluded' })),
    },
    derived: {
      volumeTargets: plan.volumeTargets,
      weeklyVolume: plan.weeklyVolume,
      fatigueReport: plan.fatigueReport,
      rotationReport: plan.rotationReport,
      report: plan.report,
      balanceReport: plan.balanceReport,
      validation: plan.validation,
    },
  };
  const meta = baseMeta({
    title: params.title ?? (plan.pattern?.name ?? 'ББ-программа') + ' (из сборки)',
    goal: mapGoal(params.goal),
    level: mapLevel(params.level),
    daysPerWeek: weeks[0]?.sessions.length ?? 4,
    weeks: weeks.length,
    direction: 'bb',
    source: 'from_build',
    tags: ['from_build'],
  });
  return { meta, bb: body };
}

/** Маппинг ББ-целей визарда → канонические цели UserProgram.
 *  `cut` сохраняем как `cut`: иначе повторное авто-заполнение читает legacy
 *  `bodybuilding` как hypertrophy и превращает сушку в набор. */
function mapGoal(g?: string): string {
  if (!g) return 'hypertrophy';
  if (g === 'strength_mass') return 'strength';
  return g;
}

/** Маппинг ББ-уровней визарда → канонические уровни UserProgram. */
function mapLevel(l?: string): string {
  if (!l) return 'intermediate';
  if (l === 'enhanced') return 'advanced';
  return l;
}

/** Эвристика для фазы недели: accumulation → intensification → peaking (без исходной FullProgram). */
function phaseFromWeek(week: number, totalWeeks: number): Phase {
  if (totalWeeks <= 1) return 'accumulation';
  const ratio = week / totalWeeks;
  if (ratio <= 0.35) return 'accumulation';
  if (ratio <= 0.75) return 'intensification';
  if (week === totalWeeks || ratio >= 0.9) return 'peaking';
  return 'intensification';
}

function weekFromBuild(w: BBWeek, totalWeeks: number, original?: FullProgram): UserWeek {
  // Приоритет: originalProgram.weeks[w.week - 1] (если есть) — точные phase/deload.
  const origWeek = original?.weeks?.[w.week - 1];
  const phase: Phase = origWeek ? normalizePhase(origWeek.phase) : phaseFromWeek(w.week, totalWeeks);
  const deload = origWeek
    ? Boolean(origWeek.deload) || normalizePhase(origWeek.phase) === 'deload'
    : Boolean(w.deload || w.phase === 'deload');
  return {
    week: w.week,
    phase,
    deload,
    // Билдер уже снизил объём делод-недели (ramp 0.6 × phaseVol): помечаем протокол
    // применённым, чтобы applyPhaseModulation не резал подходы/RIR второй раз.
    ...(deload ? { deloadApplied: true } : {}),
    sessions: (w.sessions ?? []).map((s, si) => sessionFromBuild(s, si)),
  };
}

function supersetKindFromBuild(exercises: BBExercise[], indices: number[]): NonNullable<UserBlock['supersetKind']> {
  if (indices.length >= 3) return 'giant';
  const comments = indices.map((index) => String(exercises[index]?.comment ?? '')).join(' ');
  if (/гигант|giant/i.test(comments)) return 'giant';
  if (/пред-?истощ/i.test(comments)) return 'pre_exhaust';
  if (/post-?exhaust/i.test(comments)) return 'post_exhaust';
  return 'superset';
}

/** Перенести суперсеты BBPlan (`supersetGroup/supersetSlot` + `supersetWith` по имени)
 *  в редакторскую модель `UserBlock.supersetWith` (id партнёров, взаимные ссылки). */
function linkBuiltSupersets(exercises: BBExercise[], blocks: UserBlock[]): void {
  if (exercises.length !== blocks.length) return;
  const linked = new Set<number>();
  const applyGroup = (indices: number[], kind: UserBlock['supersetKind']): void => {
    const valid = indices.filter((index) => !!blocks[index] && !linked.has(index));
    if (valid.length < 2) return;
    if (valid.length === 2) {
      const [a, b] = valid;
      blocks[a].supersetWith = blocks[b].id;
      blocks[b].supersetWith = blocks[a].id;
      blocks[a].supersetKind = kind;
      blocks[b].supersetKind = kind;
      linked.add(a);
      linked.add(b);
      return;
    }
    // 3+ — цепочка с взаимным хвостом (как applySupersetPartners), без кольца.
    valid.forEach((blockIndex, position) => {
      const partnerIndex = position < valid.length - 1 ? valid[position + 1] : valid[position - 1];
      blocks[blockIndex].supersetWith = blocks[partnerIndex].id;
      blocks[blockIndex].supersetKind = 'giant';
      linked.add(blockIndex);
    });
  };

  const groups = new Map<number, number[]>();
  exercises.forEach((exercise, index) => {
    const group = exercise?.supersetGroup;
    if (typeof group !== 'number' || !Number.isFinite(group)) return;
    const list = groups.get(group) ?? [];
    list.push(index);
    groups.set(group, list);
  });
  for (const indices of groups.values()) {
    applyGroup(indices, supersetKindFromBuild(exercises, indices));
  }

  // Фолбэк: в BBPlan `supersetWith` — имя партнёра (без group).
  const byName = new Map<string, number[]>();
  exercises.forEach((exercise, index) => {
    if (!blocks[index]) return;
    const name = String(exercise?.name ?? exercise?.exerciseName ?? '').trim();
    if (!name) return;
    const list = byName.get(name) ?? [];
    list.push(index);
    byName.set(name, list);
  });
  exercises.forEach((exercise, index) => {
    if (!blocks[index] || linked.has(index)) return;
    const partnerName = typeof exercise?.supersetWith === 'string' ? exercise.supersetWith.trim() : '';
    if (!partnerName) return;
    const partnerIndex = (byName.get(partnerName) ?? []).find(
      (candidate) => candidate !== index && !linked.has(candidate),
    );
    if (partnerIndex === undefined) return;
    applyGroup([index, partnerIndex], supersetKindFromBuild(exercises, [index, partnerIndex]));
  });
}

function sessionFromBuild(s: BBSession, si: number): UserSession {
  const exercises = s.exercises ?? [];
  const blocks = exercises.map((e, ei) => blockFromBuild(e, ei));
  linkBuiltSupersets(exercises, blocks);
  return {
    id: newId('ses'),
    name: `День ${s.day ?? si + 1}`,
    focus: s.sessionTag ?? '',
    blocks,
  };
}

function blockFromBuild(e: BBExercise, ei: number): UserBlock {
  const sets: UserSet[] = (e.workSets ?? []).map((ws) => ({
    reps: ws.reps,
    rir: ws.rir,
    weight: ws.weight,
    technique: ws.technique as UserSet['technique'],
    tempo: ws.tempo,
    restSec: ws.restSeconds,
  }));
  // Если у блока есть tempoSpec, кладём в sets[0].tempo (уже могло быть через ws.tempo).
  if (e.tempoSpec && sets.length > 0 && !sets[0].tempo) sets[0].tempo = e.tempoSpec;
  const exerciseName = e.name ?? e.exerciseName ?? '';
  const bodyweight =
    (e as any).isBodyweight === true ||
    isCatalogBodyweightExerciseName(exerciseName) ||
    (isBodyweightExercise({ name: exerciseName }) &&
      sets.every((set) => !(typeof set.weight === 'number' && set.weight > 0)));
  return {
    id: newId('blk'),
    type: e.role === 'primary' ? 'compound' : 'accessory',
    exerciseName,
    muscle: e.muscle ?? '',
    role: e.role === 'primary' ? 'primary' : 'accessory',
    sets,
    rationale: e.rationale,
    character: e.character,
    repsRange: e.repsRange,
    tempoSpec: e.tempoSpec,
    warmupSets: e.warmupSets,
    comment: e.comment,
    ...(bodyweight ? { isBodyweight: true } : {}),
    ...(e.warmupActivator === true ? { warmupActivator: true } : {}),
    ...(e.optional === true ? { optional: true } : {}),
    ...(e.side === 'left' || e.side === 'right' ? { side: e.side } : {}),
    ...(e.unilateral === true ? { unilateral: true } : {}),
    ...(typeof e.progressionRule === 'string' && e.progressionRule.trim()
      ? { progressionRule: e.progressionRule }
      : {}),
  };
}

/** Пустой стартер для создания с нуля. */
export function createBlank(direction: ProgramDirection): UserProgram {
  const now = new Date().toISOString();
  if (direction === 'pl') {
    // P1-9: пустой PL с customWeeks — пользователь сам строит цикл
    return {
      meta: baseMeta({
        title: 'Новая ПЛ-программа',
        goal: 'powerlifting',
        level: 'intermediate',
        daysPerWeek: 3,
        weeks: 1,
        direction: 'pl',
        source: 'custom',
        tags: ['custom'],
      }),
      pl: {
        direction: 'pl',
        sourceCycleId: null,
        schedule: [
          { sessionIdx: 0, dayOfWeek: 0 },
          { sessionIdx: 1, dayOfWeek: 2 },
          { sessionIdx: 2, dayOfWeek: 4 },
        ],
        weakPoints: [],
        notes: '',
        workMax: {},
        customWeeks: [
          {
            week: 1,
            phase: 'accumulation',
            deload: false,
            days: [
              {
                name: 'Присед',
                exercises: [{ name: '', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
              },
              {
                name: 'Жим',
                exercises: [{ name: '', lift: 'bench', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
              },
              {
                name: 'Тяга',
                exercises: [{ name: '', lift: 'dead', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
              },
            ],
          },
        ],
      },
    };
  }
  if (direction === 'hybrid') {
    return {
      meta: baseMeta({
        title: 'Новый powerbuilder-план',
        goal: 'powerbuilding',
        level: 'intermediate',
        daysPerWeek: 4,
        weeks: 8,
        direction: 'hybrid',
        source: 'custom',
        tags: ['custom', 'powerbuilder'],
      }),
      hybrid: {
        direction: 'hybrid',
        plRef: { sourceCycleId: 'cycle-01', sessionIndices: [] },
        bbWeeks: [],
        notes: '',
        workMax: { squat: 120, bench: 100, deadlift: 140 },
        level: 'intermediate',
        weeksOverride: 8,
      },
    };
  }
  if (direction === 'arm') {
    const armDays = 3;
    const armWeeks: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: Array.from({ length: armDays }, (_, si) => ({
          id: newId('ses'),
          name: `Арм День ${si + 1}`,
          focus: ['TableHeavy', 'GripHeavy', 'Support'][si] ?? '',
          dayOfWeek: [0, 2, 4][si] ?? si,
          blocks: [],
        })),
      },
    ];
    return {
      meta: baseMeta({
        title: 'Новая Арм-программа',
        goal: 'strength',
        level: 'intermediate',
        daysPerWeek: armDays,
        weeks: armWeeks.length,
        direction: 'arm',
        source: 'custom',
        tags: ['custom', 'arm'],
      }),
      arm: {
        direction: 'arm',
        microcycleTemplate: {
          daySlots: armWeeks[0].sessions.map((s, i) => ({ day: i + 1, label: s.name, muscles: [] })),
        },
        weeks: armWeeks,
        volumeBudget: {},
        progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
        constraints: { equipment: [] },
      } as any,
    };
  }
  if (direction === 'combat') {
    // Единоборства раньше падали в ББ-ветку: meta.direction='combat', а тела combat не было —
    // программа становилась невалидной для любого потребителя (публикация, экспорт).
    const combatDays = 3;
    const combatWeeks: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: Array.from({ length: combatDays }, (_, si) => ({
          id: newId('ses'),
          name: `Тренировка ${si + 1}`,
          focus: ['Техника', 'Сила', 'Спарринг'][si] ?? '',
          dayOfWeek: [0, 2, 4][si] ?? si,
          blocks: [],
        })),
      },
    ];
    return {
      meta: baseMeta({
        title: 'Новая программа единоборств',
        goal: 'strength',
        level: 'intermediate',
        daysPerWeek: combatDays,
        weeks: combatWeeks.length,
        direction: 'combat',
        source: 'custom',
        tags: ['custom', 'combat'],
      }),
      combat: {
        direction: 'combat',
        microcycleTemplate: {
          daySlots: combatWeeks[0].sessions.map((s, i) => ({ day: i + 1, label: s.name, muscles: [] })),
        },
        weeks: combatWeeks,
        volumeBudget: {},
        progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
        constraints: { equipment: [] },
      },
    };
  }
  // ББ default: meta.daysPerWeek=4 → 4 сессии с по 1 пустому блоку, чтобы юзер сразу видел
  // редактируемую структуру вместо «программа пустая».
  const bbDays = 4;
  const bbWeeks: UserWeek[] = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: Array.from({ length: bbDays }, (_, si) => ({
        id: newId('ses'),
        name: `День ${si + 1}`,
        focus: '',
        dayOfWeek: [0, 1, 3, 4][si] ?? si, // Пн/Вт/Чт/Пт — типичный 4д
        blocks: [],
      })),
    },
  ];
  return {
    meta: baseMeta({
      title: 'Новая ББ-программа',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: bbDays,
      weeks: bbWeeks.length,
      direction: 'bb',
      source: 'custom',
      tags: ['custom'],
    }),
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: bbWeeks[0].sessions.map((s, i) => ({ day: i + 1, label: s.name, muscles: [] })) },
      weeks: bbWeeks,
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
    },
  };
}

/** Получить иммутабельный LMS-цикл, на который ссылается ПЛ-программа (для рендера). */
export function getReferencedCycle(program: UserProgram): SRCycleTemplate | undefined {
  if (program.pl?.sourceCycleId) return getCycleById(program.pl.sourceCycleId);
  return undefined;
}

/* ───────────────────────── Конвертер в BBPlan (для VolumeBudgetCard) ───────────────────────── */

/** Свести любой ключ мышцы к каноническому (delt_*→shoulders, fore/back→...); fallback — 'other'. */
function collapseMuscleKey(muscle: string): string {
  if (!muscle) return 'other';
  const m = muscle.toLowerCase();
  if (m.startsWith('delt_') || m === 'shoulders') return 'shoulders';
  if (m === 'forearms') return 'arms';
  if (m === 'core' || m === 'abs') return 'core';
  return m;
}

/** Характер упражнения по RIR-схеме (RIR<2 — тяж, ≤2 — лёг, иначе памп). */
function characterFromRir(rir: number, isCompound: boolean): 'тяж' | 'памп' | 'лёг' {
  if (isCompound) return rir <= 1 ? 'тяж' : 'лёг';
  if (rir <= 1) return 'тяж';
  if (rir <= 3) return 'памп';
  return 'лёг';
}

/** Конвертировать одну неделю UserProgram → минимальный BBPlan, пригодный для calcBBPlanMetrics. */
export function userWeekToBBPlan(week: UserWeek, level: string): BBPlan {
  const bbPlan: BBPlan = {
    pattern: {} as BBPlan['pattern'],
    weeks: [],
    rotationMuscleVolume: {},
    rationale: ['user-program editor'],
  };
  // level не входит в BBPlan, но calcBBPlanMetrics читает (plan as any).level
  (bbPlan as any).level = level;
  const bbWeek: BBWeek = {
    week: week.week,
    sessions: (week.sessions ?? []).map((s, si) => {
      const exercises: BBExercise[] = (s.blocks ?? []).map((b) => {
        const isCompound = b.type === 'compound' || b.type === 'power_main';
        const rir0 = b.sets?.[0]?.rir ?? 2;
        const reps0Raw = b.sets?.[0]?.reps;
        const reps0 = typeof reps0Raw === 'number' ? reps0Raw : 10;
        const workSets: BBSet[] = (b.sets ?? []).map((us) => ({
          reps: typeof us.reps === 'number' ? us.reps : 10,
          rir: us.rir ?? 2,
          weight: us.weight ?? 0,
          restSeconds: us.restSec,
          tempo: us.tempo,
          technique: us.technique && us.technique !== 'none' ? us.technique : undefined,
        }));
        return {
          muscle: collapseMuscleKey(b.muscle || 'other'),
          name: b.exerciseName || '—',
          exerciseName: b.exerciseName,
          role: b.role === 'primary' ? 'primary' : 'accessory',
          character: characterFromRir(rir0, isCompound),
          sets: b.sets?.length ?? 0,
          repsRange: [reps0, reps0] as [number, number],
          rir: rir0,
          workSets,
          restSeconds: b.sets?.[0]?.restSec,
          rationale: b.rationale,
        } as BBExercise;
      });
      return {
        day: si + 1,
        weekOffset: si,
        character: exercises.some((e) => e.character === 'тяж') ? 'тяж' : (exercises[0]?.character ?? 'лёг'),
        sessionTag: s.focus || s.name,
        exercises,
      } as BBSession;
    }),
  };
  const pattern: BBPlan['pattern'] = {
    id: 'user-program',
    name: 'User Program',
    rotationDays: 7,
    sessionsPerRotation: bbWeek.sessions.length,
    schedule: [],
    level: [level],
    description: 'User-edited program (для VolumeBudgetCard)',
  };
  bbPlan.pattern = pattern;
  bbPlan.weeks = [bbWeek];
  return bbPlan;
}
