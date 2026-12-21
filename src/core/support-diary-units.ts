/**
 * support-diary-units.ts — общие единицы приёма для дневника поддержки БАД.
 *
 * Одна запись вещества за день может содержать:
 *  • обычный одиночный приём (`taken: boolean`) — 1 единица;
 *  • массив слотов `doses: [{ slot, taken, dose?, time? }]` (F-03) — N единиц,
 *    где N = число слотов; `taken` верхнего уровня остаётся агрегатом
 *    «принята хотя бы одна доза» для обратной совместимости.
 *
 * Модуль лежит в core, чтобы его использовали и UI-логика дневника
 * (`support-diary-logic.ts`), и движок комплаенса
 * (`supplement-compliance.engine.ts`), и календарь (`MedScheduleCalendar.tsx`).
 */

export type SupportDoseSlotId = 'morning' | 'afternoon' | 'evening' | 'night';

export const SUPPORT_DOSE_SLOT_IDS: readonly SupportDoseSlotId[] = ['morning', 'afternoon', 'evening', 'night'];

export interface SupportDoseSlotState {
  slot: SupportDoseSlotId;
  taken: boolean;
  dose?: string;
  /** Необязательное время ЧЧ:ММ, если пользователь сам задал его для слота. */
  time?: string;
}

export function isSupportDoseSlot(v: unknown): v is SupportDoseSlotId {
  return typeof v === 'string' && (SUPPORT_DOSE_SLOT_IDS as readonly string[]).includes(v);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Нормализация слотов доз из стора/импорта: валидные слоты, без дублей (последний выигрывает). */
export function normalizeDoseSlots(raw: unknown): SupportDoseSlotState[] {
  if (!Array.isArray(raw)) return [];
  const bySlot = new Map<SupportDoseSlotId, SupportDoseSlotState>();
  for (const item of raw) {
    if (!isPlainObject(item) || !isSupportDoseSlot(item.slot)) continue;
    const slot: SupportDoseSlotState = { slot: item.slot, taken: item.taken === true };
    if (typeof item.dose === 'string') slot.dose = item.dose;
    if (typeof item.time === 'string' && /^\d{2}:\d{2}$/.test(item.time)) slot.time = item.time;
    bySlot.set(item.slot, slot);
  }
  return Array.from(bySlot.values());
}

/**
 * Единицы приёма для одной записи вещества:
 *  • есть валидные слоты `doses` → total = число слотов, taken = число принятых;
 *  • иначе → 1 единица (taken 0/1).
 * Отсутствующая/битая запись тоже даёт 1 назначенную единицу (пропуск).
 */
export function intakeDoseUnits(intake: unknown): { total: number; taken: number } {
  if (isPlainObject(intake)) {
    const slots = normalizeDoseSlots(intake.doses);
    if (slots.length > 0) {
      return { total: slots.length, taken: slots.filter((s) => s.taken).length };
    }
    return { total: 1, taken: intake.taken === true ? 1 : 0 };
  }
  return { total: 1, taken: 0 };
}

/** Сколько принято единиц во всей записи дня (вещества + их слоты). */
export function entryTakenUnits(entry: unknown): number {
  if (!isPlainObject(entry)) return 0;
  const subs = isPlainObject(entry.substances) ? entry.substances : null;
  if (!subs) return 0;
  let taken = 0;
  for (const intake of Object.values(subs)) {
    taken += intakeDoseUnits(intake).taken;
  }
  return taken;
}

/** Есть ли в записи дня хотя бы один принятый приём (обычный или слот). */
export function entryHasTaken(entry: unknown): boolean {
  return entryTakenUnits(entry) > 0;
}

/**
 * Сводка по веществу для агрегатов: сколько слотов принято.
 * Для обычной записи без слотов возвращает { total: 1, taken: 0|1 }.
 */
export function substanceIntakeUnits(intake: unknown): { total: number; taken: number } {
  return intakeDoseUnits(intake);
}

export interface SupplementDayProgress {
  takenUnits: number;
  totalUnits: number;
  done: boolean;
}

/**
 * Прогресс дня по плану БАД для календаря/виджета (F-04):
 *  • план задан — знаменатель только плановые вещества (ручные вне плана
 *    не делают день «выполненным» и не искажают X/Y); день без записи =
 *    0 из плановых единиц;
 *  • плана нет — считаются вещества, реально записанные в этот день;
 *  • единицы — слоты доз (F-03), обычная запись = 1 единица;
 *  • done = есть назначенные единицы и приняты все.
 */
export function supplementDayProgress(entry: unknown, planSubs?: readonly string[] | null): SupplementDayProgress {
  const plan = Array.from(
    new Set(
      (Array.isArray(planSubs) ? planSubs : []).filter(
        (x): x is string => typeof x === 'string' && x.trim().length > 0,
      ),
    ),
  );
  const subs = isPlainObject(entry) && isPlainObject(entry.substances) ? entry.substances : null;
  const ids = plan.length > 0 ? plan : subs ? Object.keys(subs) : [];
  let totalUnits = 0;
  let takenUnits = 0;
  for (const id of ids) {
    const u = intakeDoseUnits(subs ? subs[id] : undefined);
    totalUnits += u.total;
    takenUnits += u.taken;
  }
  return {
    takenUnits,
    totalUnits,
    done: totalUnits > 0 && takenUnits >= totalUnits,
  };
}
