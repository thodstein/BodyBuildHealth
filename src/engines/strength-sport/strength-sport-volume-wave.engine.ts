/**
 * strength-sport-volume-wave.engine.ts — волна объёма рабочих недель.
 *
 * Параметр пользователя (`StrengthSportInput.volumeWavePct`), а не норма из
 * литературы: в рецензируемых источниках нет нормированных процентов
 * high/low-волны, поэтому амплитуду задаёт атлет, а модель только раскладывает
 * её по неделям.
 *
 * Паттерн: высокая (+A) → базовая (0) → низкая (−A). Средний объём за тройку
 * рабочих недель держится около базового, пока есть запас по бюджету и cap
 * сетов; иначе фактическая амплитуда меньше и это печатается честно.
 * Соревновательные попытки (сеты по 1 повтору) и opener-синглы не режутся.
 *
 * Не трогаем делод и тейпер: это зона подводки, волна с ней спорит.
 */
import type { StrengthSportExercise, StrengthSportSession } from './strength-sport.types';

export interface VolumeWaveLimits {
  /** Предел сетов на упражнение (как в finalize: 5, enhanced 3+ года — 6). */
  perExerciseCap: number;
  /** Предел сетов в сессии (sessionLimitsFor(...).maxSets). */
  maxSetsPerSession: number;
  /** Бюджет недели (builder: computeBudget, cycle: ssWeeklyBudget). */
  maxWeekSets: number;
}

export interface VolumeWaveResult {
  /** Сетов до волны. */
  before: number;
  /** Сетов после. */
  after: number;
  /** Сколько просили по амплитуде (round(before × factor)), без учёта бюджета. */
  requested: number;
  /** Цель после ограничения бюджетом недели (requested ≤ maxWeekSets). */
  target: number;
}

/** Множитель недели по индексу рабочей недели: высокая → база → низкая. */
export function volumeWaveFactor(index: number, amp: number): number {
  const step = [1, 0, -1][((index % 3) + 3) % 3];
  return 1 + amp * step;
}

/** Кламп амплитуды: 0..20%. */
export function clampVolumeWaveAmp(pct: unknown): number {
  return Math.min(0.2, Math.max(0, (Number(pct) || 0) / 100));
}

const setsOf = (sessions: StrengthSportSession[]): number =>
  sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);

/** Подпись с числом сетов у переносок/кондиции («3×20м», «3×10с»). */
function syncSetLabel(ex: StrengthSportExercise): void {
  if (typeof ex.reps === 'string' && /^\d+×/.test(ex.reps)) {
    ex.reps = ex.reps.replace(/^\d+/, String(ex.sets));
  }
}

function hasOpener(ex: StrengthSportExercise): boolean {
  return ((ex.workSets as any[]) || []).some((ws: any) => ws && ws.opener);
}

/**
 * Упражнение состоит только из соревновательных попыток (3×1 рывок/толчок,
 * mock-старт). Их волна не режет: иначе тест-неделя молча теряет попытку,
 * а карточка старта продолжает показывать три.
 */
function isAttemptsOnly(ex: StrengthSportExercise): boolean {
  const ws = ((ex.workSets as any[]) || []).filter(Boolean);
  return ws.length > 0 && ws.every((x: any) => Number(x.reps) === 1);
}

/**
 * Приводит сумму сетов недели к round(before × factor).
 *
 * −A: снимаем сеты по одному (вспомогательные до 1, основные до 2), открывашку
 * не трогаем. +A: добавляем сеты по одному (основные, затем вспомогательные) в
 * пределах perExerciseCap / maxSetsPerSession / maxWeekSets — бюджет недели
 * остаётся законом, поэтому финализатор не срежет волну обратно.
 */
export function applyVolumeWave(
  sessions: StrengthSportSession[],
  factor: number,
  limits: VolumeWaveLimits,
): VolumeWaveResult {
  const before = setsOf(sessions);
  const requested = Math.max(0, Math.round(before * factor));
  const cap = Math.max(1, Math.floor(limits.perExerciseCap || 5));
  const weekCap = Math.max(0, Math.floor(limits.maxWeekSets || 0));
  const goal = weekCap > 0 ? Math.min(requested, weekCap) : requested;

  if (goal < before) {
    let diff = before - goal;
    // Сет-слоты: открывашку (сингл) не трогаем; вспомогательные можно опустить до
    // 1 сета, основные — до 2 (классика остаётся объёмной даже в низкую неделю).
    const slots: Array<{ ex: StrengthSportExercise; floor: number }> = [];
    for (const sess of sessions) {
      const candidates = sess.exercises.filter((e) => !hasOpener(e) && !isAttemptsOnly(e));
      for (const order of ['accessory', 'primary'] as const) {
        for (const e of candidates) {
          if ((e.role === 'primary' ? 'primary' : 'accessory') !== order) continue;
          const floor = order === 'primary' ? 2 : 1;
          if (e.sets > floor) slots.push({ ex: e, floor });
        }
      }
    }
    let guard = 0;
    while (diff > 0 && guard++ < 500) {
      let changed = false;
      for (const slot of slots) {
        if (diff <= 0) break;
        if (slot.ex.sets > slot.floor) {
          slot.ex.sets -= 1;
          slot.ex.workSets = slot.ex.workSets.slice(0, slot.ex.sets);
          syncSetLabel(slot.ex);
          diff -= 1;
          changed = true;
        }
      }
      if (!changed) break;
    }
  } else if (goal > before) {
    let add = goal - before;
    // Высокая неделя: сначала классика/основные (специфика), потом аксессуары;
    // сет добавляем копией последнего рабочего сета, чтобы workSets === sets.
    const buildSlots = (kind: 'primary' | 'accessory') =>
      sessions.flatMap((s) =>
        s.exercises.filter((e) => {
          const isPrimary = e.role === 'primary';
          if (kind === 'primary' ? !isPrimary : isPrimary) return false;
          if (hasOpener(e)) return false;
          if (e.sets >= cap) return false;
          const sessTotal = s.exercises.reduce((a, x) => a + x.sets, 0);
          return sessTotal < limits.maxSetsPerSession;
        }),
      );
    const slots = [...buildSlots('primary'), ...buildSlots('accessory')];
    let guard = 0;
    while (add > 0 && guard++ < 500) {
      let changed = false;
      for (const ex of slots) {
        if (add <= 0) break;
        if (ex.sets >= cap) continue;
        const sess = sessions.find((s) => s.exercises.includes(ex));
        const sessTotal = sess ? sess.exercises.reduce((a, x) => a + x.sets, 0) : 0;
        if (sess && sessTotal >= limits.maxSetsPerSession) continue;
        const last = ex.workSets[ex.workSets.length - 1];
        // Без рабочего сета добавлять нечего: sets и workSets обязаны совпадать.
        if (!last) continue;
        ex.sets += 1;
        ex.workSets = [...ex.workSets, { ...last }];
        syncSetLabel(ex);
        add -= 1;
        changed = true;
      }
      if (!changed) break;
    }
  }
  return { before, after: setsOf(sessions), requested, target: goal };
}
