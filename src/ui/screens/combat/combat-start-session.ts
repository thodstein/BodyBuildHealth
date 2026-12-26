/**
 * combat-start-session.ts — G1: «▶ Выполнить» из плана единоборств.
 *
 * ЗАЧЕМ. План умел только «✦ В программу» (библиотека), а до плеера было три
 * экрана: библиотека → программа → выбор недели → «отправить в выполнение».
 * Человек, который только что собрал план, не мог начать по нему заниматься.
 *
 * КАК. Один путь: план → ровно эта неделя в `he_pl_runtime` → выбранный день →
 * событие открытия плеера. Побочные записи повторяют ProgramEditorView
 * (`he_pl_runtime` + sidecar `he_pl_runtime_src`), чтобы авто-переход недель
 * работал и для плана, запущенного из единоборств.
 *
 * Чистая часть (`buildCombatSessionLaunch`) отделена от записей
 * (`publishCombatSession`): DOM-тест проверяет payload и выбранный день без плеера.
 */
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { combatPlanToUserProgram } from '../../../engines/combat/combat-integration.engine';
import type { CombatProgramIdentityOptions } from '../../../engines/combat/combat-integration.engine';
import { isCombatPlanBlocked } from '../../../engines/combat/combat-finalize.engine';
import { buildManualRuntimePayload, type RuntimePayload } from '../../../engines/user-program/program-runtime';
import { trySaveUserProgram } from '../../../engines/user-program/program-store';
import {
  readPlanRuntimeSource,
  runtimeToken,
  writePlanRuntimeSource,
} from '../../../engines/user-program/plan-auto-advance';
import { PL_RUNTIME_KEY, notifyPlRuntimeSaved } from '../../../core/pl-runtime-events';
import { todayPlanDate, writePlanDaySelection } from '../../../core/plan-day-selection';
import { localIsoDate } from '../../../core/local-date';
import { pushWorkoutAndTrainingWidgets } from '../SRCBBScreen_parts/session-player/widget-push';

/**
 * G1: откуда именно запущена сессия — чтобы после тренировки вернуть человека
 * в тот же план/вариант, а не в «последний сохранённый». Ключ переживает
 * перезагрузку и пишется рядом с публикацией (best-effort).
 */
export const COMBAT_SESSION_ORIGIN_KEY = 'he_combat_session_origin_v1';

export interface CombatSessionOrigin {
  /** Id программы, под которым она сохранена (id A/B-варианта или plan.id). */
  planId: string;
  week: number;
  dayIndex: number;
  dayLabel: string;
  savedAt: number;
}

export interface CombatSessionRequest {
  week: number;
  day: number;
  plan?: CombatPlan;
  /** G1: id A/B-варианта — программа сохраняется под ним, план не мутируется. */
  programId?: string;
  /** G1: имя варианта — человекочитаемый заголовок программы. */
  title?: string;
}

export interface CombatSessionLaunch {
  /** UserProgram из плана (`combatPlanToUserProgram`), meta.id = plan.id или id варианта. */
  program: any;
  /** Id, под которым программа сохраняется (уходит и в sidecar авто-перехода). */
  programId: string;
  /** Payload ровно одной недели — то, что кладётся в `he_pl_runtime`. */
  runtime: RuntimePayload;
  /** 0-based индекс дня в `runtime.days`. */
  dayIdx: number;
}

export type CombatSessionBuild = ({ ok: true } & CombatSessionLaunch) | { ok: false; reason: string };

export type CombatSessionPublish =
  | {
      ok: true;
      week: number;
      dayIdx: number;
      serialized: string;
      /** Программа сохранена под этим id (проверка sidecar/возврата). */
      programId: string;
      /** Откуда запущена сессия — для баннера «← В план» в зоне выполнения. */
      origin: CombatSessionOrigin;
      /** День закреплён в `he_plan_day_selected`; false — плеер откроется на расчётном дне. */
      daySelected: boolean;
      /** Sidecar `he_pl_runtime_src` прочитан обратно и совпал; false — авто-переход недель не сработает. */
      sidecar: boolean;
    }
  | { ok: false; reason: string };

export const COMBAT_START_BLOCKED = '⛔ Запуск заблокирован — сначала исправьте ошибки';

/**
 * Индекс дня в опубликованной неделе по номеру дня плана (1-based).
 * Приоритет — `dayOfWeek` (так день недели видят календарь/виджет), фолбэк —
 * позиция `day - 1`, зажатая в границы массива.
 */
export function combatRuntimeDayIndex(days: Array<{ dayOfWeek?: number }>, day: number): number {
  const total = Array.isArray(days) ? days.length : 0;
  if (total === 0) return 0;
  const requested = Math.trunc(Number(day));
  const dow = Number.isFinite(requested) && requested > 0 ? requested - 1 : 0;
  const found = days.findIndex((d) => Number(d?.dayOfWeek) === dow);
  if (found >= 0) return found;
  return Math.max(0, Math.min(total - 1, dow));
}

/**
 * Собрать запуск сессии без записи в хранилище: программа, payload одной недели
 * и индекс запрошенного дня. Ошибки — текстом для тоста (не бросаем).
 * `identity` — id/имя A/B-варианта: план (`plan.id`) при этом не меняется.
 */
export function buildCombatSessionLaunch(
  plan: CombatPlan,
  week: number,
  day: number,
  startDate: string = localIsoDate(),
  identity: CombatProgramIdentityOptions = {},
): CombatSessionBuild {
  if (!plan || isCombatPlanBlocked(plan)) return { ok: false, reason: COMBAT_START_BLOCKED };
  const program = combatPlanToUserProgram(plan, identity);
  const built = buildManualRuntimePayload(program, { week, startDate });
  if (!built.ok) return { ok: false, reason: `⚠ Не отправлено: ${built.reason}` };
  return {
    ok: true,
    program,
    programId: String(program.meta.id),
    runtime: built.payload,
    dayIdx: combatRuntimeDayIndex(built.payload.days, day),
  };
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** P0-2: чтение последней запущенной сессии (origin) — возврат в план на нужной неделе/дне. */
export function readCombatSessionOrigin(storage?: Storage | null): CombatSessionOrigin | null {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(COMBAT_SESSION_ORIGIN_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    const planId = typeof obj.planId === 'string' ? obj.planId.trim() : '';
    const week = Math.trunc(Number(obj.week));
    const dayIndex = Math.trunc(Number(obj.dayIndex));
    const savedAt = Number(obj.savedAt);
    if (!planId || !(week >= 1) || !(dayIndex >= 0) || !Number.isFinite(savedAt)) return null;
    return {
      planId,
      week,
      dayIndex,
      dayLabel: typeof obj.dayLabel === 'string' ? obj.dayLabel : '',
      savedAt,
    };
  } catch {
    return null;
  }
}

export function clearCombatSessionOrigin(storage?: Storage | null): void {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return;
  try {
    store.removeItem(COMBAT_SESSION_ORIGIN_KEY);
  } catch {
    /* приватный режим/квота — не критично */
  }
}

/**
 * Опубликовать неделю плана и закрепить день для плеера.
 *
 * Сохранение в библиотеку — намеренно: программа из плана попадает в «Мои
 * программы» (как «✦ В программу»), а отказ формата/квоты останавливает запуск
 * с честным сообщением, а не с пустым плеером. `storage`/`today` — для тестов.
 * `programId`/`title` — id и имя A/B-варианта: программа и sidecar живут под
 * id варианта, а id плана и его сессий не переписываются.
 */
export function publishCombatSession(
  plan: CombatPlan,
  week: number,
  day: number,
  opts: {
    startDate?: string;
    today?: string;
    storage?: Storage | null;
    programId?: string;
    title?: string;
  } = {},
): CombatSessionPublish {
  const built = buildCombatSessionLaunch(plan, week, day, opts.startDate ?? localIsoDate(), {
    id: opts.programId,
    title: opts.title,
  });
  if (!built.ok) return built;

  const saved = trySaveUserProgram(built.program);
  if (!saved.ok) {
    return {
      ok: false,
      reason:
        saved.reason === 'invalid'
          ? '⚠ Не сохранено: программа в неверном формате'
          : '⚠ Не сохранено: нет места в хранилище',
    };
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(built.runtime);
  } catch {
    return { ok: false, reason: '⚠ Не отправлено: план не сохраняется в выполнение' };
  }

  const store = opts.storage === undefined ? defaultStorage() : opts.storage;
  if (!store) return { ok: false, reason: '⚠ Недостаточно места: план не записан в выполнение' };
  try {
    store.setItem(PL_RUNTIME_KEY, serialized);
  } catch {
    return { ok: false, reason: '⚠ Недостаточно места: план не записан в выполнение' };
  }

  notifyPlRuntimeSaved();
  // Sidecar: какая программа/неделя опубликованы — без него `he_pl_runtime`
  // остался бы на этой неделе навсегда (см. plan-auto-advance.ts).
  const token = runtimeToken(serialized);
  writePlanRuntimeSource(
    {
      programId: built.program.meta.id,
      week: built.runtime.week,
      startDate: built.runtime.startDate,
      enabled: true,
      token,
    },
    store,
  );
  // Читаем sidecar обратно: запись могла не пройти (квота), и тогда обещать
  // авто-переход недель нельзя. token сверяет, что это именно наш payload.
  const source = readPlanRuntimeSource(store);
  const sidecar =
    !!source &&
    source.programId === built.program.meta.id &&
    source.week === built.runtime.week &&
    source.token === token;
  // Выбор дня пишется в общий ключ (свой storage у plan-day-selection):
  // null — квота/приватный режим, плеер откроется на расчётном дне.
  const daySelected = writePlanDaySelection(opts.today ?? todayPlanDate(), built.dayIdx) !== null;
  // G1: откуда запущена сессия — id программы (варианта), неделя, день и его
  // подпись. Запись best-effort: баннер возврата не должен валить запуск.
  const origin: CombatSessionOrigin = {
    planId: built.programId,
    week: built.runtime.week,
    dayIndex: built.dayIdx,
    dayLabel: String(built.runtime.days[built.dayIdx]?.label || ''),
    savedAt: Date.now(),
  };
  try {
    store.setItem(COMBAT_SESSION_ORIGIN_KEY, JSON.stringify(origin));
  } catch {
    /* квота/приватный режим — вернёмся по sidecar-источнику */
  }
  // Детерминированная синхронизация виджетов: «Тренировка» и «Проведение»
  // должны сразу показать опубликованный день, а не ждать фона/дашборда.
  try {
    pushWorkoutAndTrainingWidgets();
  } catch {
    /* web/TG — виджетов нет */
  }
  return {
    ok: true,
    week: built.runtime.week,
    dayIdx: built.dayIdx,
    serialized,
    programId: built.programId,
    origin,
    daySelected,
    sidecar,
  };
}
