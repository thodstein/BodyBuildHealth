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
import { getCycleById } from '../../data/lms-cycles/lms-cycle-index';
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
  type ValidationIssue,
  newId,
} from './user-program.types';

const KEY = 'he_user_programs';
const MAX_PROGRAMS = 30;

/* ───────────────────────── CRUD ───────────────────────── */

export function loadUserPrograms(): UserProgram[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr)
      ? arr
          .map(migrateUserProgram)
          .filter((program): program is UserProgram => !!program && isUserProgramShape(program))
      : [];
  } catch (_e) {
    return [];
  }
}

/** Normalize programs saved before BB derived metadata was introduced. */
function migrateUserProgram(value: any): UserProgram | null {
  if (!value || typeof value !== 'object' || !value.meta || typeof value.meta !== 'object') return null;
  const program = { ...value } as UserProgram;
  program.meta = {
    ...program.meta,
    title: typeof program.meta.title === 'string' ? program.meta.title : 'Моя программа',
    daysPerWeek: Number.isFinite(program.meta.daysPerWeek) ? program.meta.daysPerWeek : 4,
    weeks: Number.isFinite(program.meta.weeks) ? program.meta.weeks : 4,
    cycleLength: Number.isFinite((program.meta as any).cycleLength) ? (program.meta as any).cycleLength : 7,
    engineVersion: typeof (program.meta as any).engineVersion === 'string' ? (program.meta as any).engineVersion : '1',
  };
  // Миграция спец-полей: weightMode по умолчанию
  const migrateSets = (sets: any[]) => {
    if (!Array.isArray(sets)) return sets;
    for (const s of sets) {
      if (s && typeof s === 'object' && !s.weightMode) {
        if (typeof s.pctOf1RM === 'number') s.weightMode = 'pct';
        else if (typeof s.velocityMs === 'number') s.weightMode = 'velocity';
        else s.weightMode = 'kg';
      }
      if (s && typeof s.rir !== 'number') s.rir = Number.isFinite(Number(s.rir)) ? Number(s.rir) : 2;
    }
    return sets;
  };
  if (program.bb) {
    if (!Array.isArray(program.bb.weeks)) return null;
    const weeks = program.bb.weeks.map((week: any, index: number) => ({
      ...week,
      week: week.week || index + 1,
      phase: week.phase || 'accumulation',
      deload: Boolean(week.deload || week.phase === 'deload'),
      sessions: Array.isArray(week.sessions)
        ? week.sessions.map((ses: any) => ({
            ...ses,
            dayOfWeek: Number.isFinite(ses.dayOfWeek) ? ses.dayOfWeek : ses.dayOfWeek,
            phaseOverride: ses.phaseOverride,
            blocks: Array.isArray(ses.blocks)
              ? ses.blocks.map((b: any) => ({
                  ...b,
                  sets: migrateSets(b.sets),
                }))
              : [],
          }))
        : [],
    }));
    program.bb = {
      ...program.bb,
      weeks,
      volumeBudget: program.bb.volumeBudget || {},
      progression: program.bb.progression || {
        loadStrategy: 'double_progression',
        deloadProtocol: 'pump',
        intensityTechniques: ['none'],
      },
      constraints: program.bb.constraints || { equipment: [] },
    };
  }
  if ((program as any).arm) {
    const armBody: any = (program as any).arm;
    if (!Array.isArray(armBody.weeks)) return null;
    const weeks = armBody.weeks.map((week: any, index: number) => ({
      ...week,
      week: week.week || index + 1,
      phase: week.phase || 'accumulation',
      deload: Boolean(week.deload || week.phase === 'deload'),
      sessions: Array.isArray(week.sessions)
        ? week.sessions.map((ses: any) => ({
            ...ses,
            dayOfWeek: Number.isFinite(ses.dayOfWeek) ? ses.dayOfWeek : ses.dayOfWeek,
            blocks: Array.isArray(ses.blocks) ? ses.blocks.map((b: any) => ({ ...b, sets: migrateSets(b.sets) })) : [],
          }))
        : [],
    }));
    (program as any).arm = {
      ...armBody,
      weeks,
      volumeBudget: armBody.volumeBudget || {},
      progression: armBody.progression || {
        loadStrategy: 'double_progression',
        deloadProtocol: 'pump',
        intensityTechniques: ['none'],
      },
      constraints: armBody.constraints || { equipment: [] },
    };
  }
  if (program.pl?.customWeeks) {
    for (const w of program.pl.customWeeks as any[]) {
      for (const d of w.days ?? []) {
        for (const ex of d.exercises ?? []) {
          migrateSets(ex.sets);
        }
      }
    }
  }
  if (program.hybrid?.bbWeeks) {
    for (const w of program.hybrid.bbWeeks as any[]) {
      for (const s of w.sessions ?? []) {
        for (const b of s.blocks ?? []) {
          migrateSets(b.sets);
        }
      }
    }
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
}

/**
 * Сохранить программу и честно сообщить, легла ли запись.
 *
 * Раньше `localStorage.setItem` падал в `catch {}`, функция возвращала список,
 * а экран показывал «✅ Сохранено»: при переполнении хранилища правка терялась
 * после перезагрузки молча.
 */
export function trySaveUserProgram(program: UserProgram, note?: string): SaveUserProgramResult {
  const all = loadUserPrograms();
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
  // Потолок 30 — по свежести: `all.slice(0,30)` по порядку массива выбрасывал
  // программу, открытую на 31-м месте, даже если её только что сохранили.
  const capped = [...all]
    .sort((a, b) => String(b.meta.updatedAt || '').localeCompare(String(a.meta.updatedAt || '')))
    .slice(0, MAX_PROGRAMS);
  try {
    localStorage.setItem(KEY, JSON.stringify(capped));
    return { ok: true, programs: capped };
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

export function deleteUserProgram(id: string): UserProgram[] {
  const all = loadUserPrograms().filter((p) => p.meta.id !== id);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Запись не легла — программа осталась в хранилище. Возвращаем реальное
    // состояние, чтобы UI не показывал «Удалено» и не терял runtime-план.
    return loadUserPrograms();
  }
  clearRuntimeForDeletedProgram(id);
  notifyEditorHistoryChangedLocal();
  return all;
}

/** Удалить одну запись из meta.revisions (по индексу). Пересохраняет программу без неё.
 *  При ошибке записи возвращает null: ревизия остаётся и в хранилище, и в UI —
 *  молча терять её нельзя (вызывающий не применяет null). */
export function deleteRevision(id: string, revIdx: number): UserProgram | null {
  const all = loadUserPrograms();
  const idx = all.findIndex((p) => p.meta.id === id);
  if (idx < 0) return null;
  const prog = all[idx];
  const revs = (prog.meta.revisions ?? []).slice();
  if (revIdx < 0 || revIdx >= revs.length) return prog;
  revs.splice(revIdx, 1);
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
  // 0 повторов допустим только в сете, помеченном AMRAP (setKind). AMRAP-строка
  // в соседнем сете не оправдывает numeric 0: блок [AMRAP, 0] — ошибка.
  const isAmrapSet = (set: UserSet): boolean =>
    set?.setKind === 'amrap' || (typeof set?.reps === 'string' && /amrap|max/i.test(set.reps));
  if (sets.some((set) => set?.reps === 0 && !isAmrapSet(set))) {
    issues.push({
      level: 'error',
      code: 'BLOCK_ZERO_REPS',
      message: `${where} ${label}: 0 повторений без AMRAP — укажите повторы числами или AMRAP`,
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

  // 2. Проверка ББ — пик по неделям (не сумма всех недель)
  if (dir === 'bb' && program.bb) {
    const bb = program.bb;
    if (bb.weeks.length === 0) {
      issues.push({ level: 'warning', code: 'NO_WEEKS', message: 'Программа без недель — добавьте хотя бы одну' });
    }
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
          totalExercises++;
          pushExerciseContentIssues(issues, b, w.week, s.name);
          const m = (b.muscle || 'other').toLowerCase();
          if (!m) continue;
          weekSets[m] = (weekSets[m] || 0) + (b.sets?.length || 0);
          if (b.supersetWith && !blockIds.has(b.supersetWith)) {
            issues.push({
              level: 'warning',
              code: 'SUPERSET_ORPHAN',
              message: `Нед ${w.week} ${b.exerciseName}: supersetWith указывает на несуществующий блок`,
            });
          }
          for (const st of b.sets ?? []) {
            if (typeof st.rir === 'number' && (st.rir < 0 || st.rir > 5)) {
              issues.push({ level: 'warning', code: 'RIR_RANGE', message: `${b.exerciseName}: RIR ${st.rir} вне 0-5` });
            }
            if (typeof st.weight === 'number' && st.weight < 0) {
              issues.push({ level: 'warning', code: 'WEIGHT_NEG', message: `${b.exerciseName}: вес ${st.weight} < 0` });
            }
            if (typeof st.pctOf1RM === 'number' && (st.pctOf1RM < 0.3 || st.pctOf1RM > 1.1)) {
              issues.push({
                level: 'warning',
                code: 'PCT_RANGE',
                message: `${b.exerciseName}: %1RM ${st.pctOf1RM} вне 0.3-1.1`,
              });
            }
          }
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
    // Проверка MRV-превышения — единый источник с manual-quality (computePlanQualityFor)
    try {
      const q = computePlanQualityFor(program, meta.level);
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
    // cycleLength 5-9
    if ((meta as any).cycleLength && ![5, 6, 7, 8, 9].includes((meta as any).cycleLength)) {
      issues.push({
        level: 'warning',
        code: 'BAD_CYCLE_LENGTH',
        message: `cycleLength должен быть 5-9 (сейчас ${(meta as any).cycleLength})`,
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
            pushExerciseContentIssues(issues, b, w.week, s.name);
            for (const st of b.sets ?? []) {
              if (typeof st.rir === 'number' && (st.rir < 0 || st.rir > 5)) {
                issues.push({
                  level: 'warning',
                  code: 'RIR_RANGE',
                  message: `${b.exerciseName}: RIR ${st.rir} вне 0-5`,
                });
              }
            }
          }
        }
      }
    }
  }

  if (dir === 'arm' && (program as any).arm) {
    const armBody: any = (program as any).arm;
    if (armBody.weeks.length === 0) {
      issues.push({ level: 'warning', code: 'NO_WEEKS', message: 'Арм-программа без недель — добавьте хотя бы одну' });
    }
    for (const w of armBody.weeks) {
      for (const s of w.sessions) {
        if (s.blocks.length > 10) {
          issues.push({
            level: 'error',
            code: 'DAY_CAP_EXCEEDED',
            message: `Нед ${w.week} ${s.name}: ${s.blocks.length} упражнений (лимит 10)`,
          });
        }
        for (const b of s.blocks) {
          pushExerciseContentIssues(issues, b, w.week, s.name);
          for (const st of b.sets ?? []) {
            if (typeof st.rir === 'number' && (st.rir < 0 || st.rir > 5)) {
              issues.push({ level: 'warning', code: 'RIR_RANGE', message: `${b.exerciseName}: RIR ${st.rir} вне 0-5` });
            }
          }
        }
      }
    }
    if (meta.weeks >= 6 && !armBody.weeks.some((w: any) => w.deload || w.phase === 'deload')) {
      issues.push({ level: 'info', code: 'NO_DELOAD', message: 'Длинный арм-цикл без делода' });
    }
  }

  // 3. Проверка ПЛ
  if (dir === 'pl' && program.pl) {
    if (!program.pl.sourceCycleId && (!program.pl.customWeeks || program.pl.customWeeks.length === 0)) {
      issues.push({ level: 'error', code: 'NO_CYCLE', message: 'Не выбран ПЛ-цикл и нет своего custom-цикла' });
    }
    // Проверки содержимого — только для своего цикла: у LMS-ссылки customWeeks лишь
    // оверлей/скелет и на публикацию не влияет.
    const customWeeks = !program.pl.sourceCycleId ? program.pl.customWeeks : undefined;
    if (customWeeks && customWeeks.length > 0) {
      let totalPLEx = 0;
      for (const w of customWeeks) {
        for (const d of w.days ?? []) {
          const dayLabel = `Нед ${w.week} ${d.name || 'День'}`;
          for (const ex of d.exercises ?? []) {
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
            if (exSets.length === 0) {
              issues.push({
                level: 'error',
                code: 'BLOCK_EMPTY_SETS',
                message: `${dayLabel} ${label}: 0 подходов — добавьте хотя бы один`,
              });
            } else if (exSets.some((set) => set?.reps === 0)) {
              issues.push({
                level: 'error',
                code: 'BLOCK_ZERO_REPS',
                message: `${dayLabel} ${label}: 0 повторений — укажите повторы`,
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
        for (const week of program.hybrid.bbWeeks) {
          for (const session of week.sessions ?? []) {
            for (const block of session.blocks ?? []) {
              pushExerciseContentIssues(issues, block, week.week, session.name);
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

/** Проверить минимальную форму программы перед импортом из внешнего JSON. */
export function isUserProgramShape(value: unknown): value is UserProgram {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<UserProgram>;
  const meta = candidate.meta;
  if (!meta || typeof meta !== 'object') return false;
  if (typeof meta.id !== 'string' || typeof meta.title !== 'string') return false;
  if (!['bb', 'pl', 'hybrid', 'arm', 'combat'].includes(meta.direction)) return false;
  if (!Number.isInteger(meta.daysPerWeek) || meta.daysPerWeek < 1 || meta.daysPerWeek > 7) return false;
  if (!Number.isInteger(meta.weeks) || meta.weeks < 1 || meta.weeks > 52) return false;
  if (meta.direction === 'combat') {
    return (
      !!candidate.combat &&
      Array.isArray(candidate.combat.weeks) &&
      candidate.combat.weeks.every(
        (week) =>
          !!week &&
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
                  Array.isArray(block.sets),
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
                  Array.isArray(block.sets),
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
                  Array.isArray(block.sets),
              ),
          ),
      )
    );
  }
  if (meta.direction === 'pl') {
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
      (!candidate.pl.customWeeks ||
        candidate.pl.customWeeks.every(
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
                  (exercise) => !!exercise && typeof exercise.name === 'string' && Array.isArray(exercise.sets),
                ),
            ),
        ))
    );
  }
  return (
    !!candidate.hybrid &&
    Array.isArray(candidate.hybrid.bbWeeks) &&
    candidate.hybrid.bbWeeks.every(
      (week) =>
        !!week &&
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
                Array.isArray(block.sets),
            ),
        ),
    ) &&
    !!candidate.hybrid.plRef &&
    Array.isArray(candidate.hybrid.plRef.sessionIndices) &&
    candidate.hybrid.plRef.sessionIndices.every((index) => Number.isInteger(index) && index >= 0) &&
    new Set(candidate.hybrid.plRef.sessionIndices).size === candidate.hybrid.plRef.sessionIndices.length
  );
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

/** Клонировать программу из библиотеки (FullProgram) → редактируемая ББ-структура. */
export function cloneFromLibrary(program: FullProgram): UserProgram {
  const weeks = (program.weeks ?? []).map((w, wi) => weekFromLibrary(w, wi));
  const microcycle = microcycleFromLibrary(program);
  const body: BBProgramBody = {
    direction: 'bb',
    microcycleTemplate: microcycle,
    weeks,
    volumeBudget: {},
    progression: {
      loadStrategy: 'double_progression',
      deloadProtocol: 'pump',
      intensityTechniques: ['none'],
    },
    constraints: { equipment: program.equipmentNeeded ?? [] },
  };
  const meta = baseMeta({
    title: program.name + ' (копия)',
    author: program.author,
    goal: program.goal,
    level: program.level,
    daysPerWeek: program.daysPerWeek,
    weeks: program.durationWeeks,
    direction: 'bb',
    source: 'cloned_library',
    parentId: program.id,
    tags: [program.type],
  });
  return { meta, bb: body };
}

function weekFromLibrary(w: ProgramWeek, wi: number): UserWeek {
  const phase = (w.phase as Phase) ?? 'accumulation';
  return {
    week: w.week ?? wi + 1,
    phase,
    deload: !!w.deload,
    sessions: (w.days ?? []).map((d, di) => sessionFromLibrary(d, di)),
  };
}

function sessionFromLibrary(d: ProgramDay, di: number): UserSession {
  return {
    id: newId('ses'),
    name: d.name ?? `День ${d.day ?? di + 1}`,
    focus: d.focus ?? '',
    blocks: (d.exercises ?? []).map((e, ei) => blockFromLibrary(e, ei)),
    warmup: d.warmup,
    cooldown: d.cooldown,
  };
}

function blockFromLibrary(
  e: {
    name: string;
    sets: number;
    reps: string;
    rpe: number;
    rir: number;
    restSec: number;
    notes: string;
    progression: string;
  },
  ei: number,
): UserBlock {
  const repsNum = parseInt(String(e.reps), 10);
  const reps: number | string = isNaN(repsNum) ? e.reps : repsNum;
  const sets: UserSet[] = Array.from({ length: e.sets ?? 0 }, () => ({
    reps,
    rir: e.rir ?? 2,
    restSec: e.restSec,
    note: e.notes,
  }));
  return {
    id: newId('blk'),
    type: ei === 0 ? 'compound' : 'accessory',
    exerciseName: e.name,
    muscle: '',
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

/** Клонировать ПЛ-цикл (LMS) → ссылка + пустой оверлей. Цикл immutable. */
export function cloneFromCycle(cycleId: string): UserProgram | null {
  const cycle = getCycleById(cycleId);
  if (!cycle) return null;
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
    schedule: Array.from({ length: cycle.meta.sessionsPerWeek }, (_, i) => ({ sessionIdx: i, dayOfWeek: i })),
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

/** Маппинг ББ-целей визарда → канонические цели UserProgram. */
function mapGoal(g?: string): string {
  if (!g) return 'hypertrophy';
  if (g === 'strength_mass') return 'strength';
  if (g === 'cut') return 'bodybuilding';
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
  const phase: Phase = (origWeek?.phase as Phase) ?? phaseFromWeek(w.week, totalWeeks);
  const deload = origWeek ? !!origWeek.deload : Boolean(w.deload || w.phase === 'deload');
  return {
    week: w.week,
    phase,
    deload,
    sessions: (w.sessions ?? []).map((s, si) => sessionFromBuild(s, si)),
  };
}

function sessionFromBuild(s: BBSession, si: number): UserSession {
  return {
    id: newId('ses'),
    name: `День ${s.day ?? si + 1}`,
    focus: s.sessionTag ?? '',
    blocks: (s.exercises ?? []).map((e, ei) => blockFromBuild(e, ei)),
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
  return {
    id: newId('blk'),
    type: e.role === 'primary' ? 'compound' : 'accessory',
    exerciseName: e.name ?? e.exerciseName ?? '',
    muscle: e.muscle ?? '',
    role: e.role === 'primary' ? 'primary' : 'accessory',
    sets,
    rationale: e.rationale,
    character: e.character,
    repsRange: e.repsRange,
    tempoSpec: e.tempoSpec,
    warmupSets: e.warmupSets,
    comment: e.comment,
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
        weeks: 12,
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
        weeks: 8,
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
      weeks: 6,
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
