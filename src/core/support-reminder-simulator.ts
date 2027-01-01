/**
 * support-reminder-simulator.ts — детерминированный прогон расписания
 * напоминаний поддержки БАД (medTimer-расширение, волна 28 / D-01).
 *
 * Назначение: тестировать выходной сдвиг, оконные слоты, snooze и
 * предупреждения «заканчивается»/«срок годности» без реальных таймеров.
 * Время полностью задаётся аргументами (`start`, `days`) — модуль не читает
 * `Date.now()` и не использует `setTimeout`.
 *
 * Семантика срабатываний совпадает с buildSupportWebPushJobs:
 *   исходное время слота → тихие часы (quietShiftNoResurrect) → выходной
 *   сдвиг (applyWeekendShift).
 */
import {
  applyWeekendShift,
  clampSnoozeMinutes,
  expirationScheduling,
  needsRefill,
  snoozeUntil,
  supportReminderSlotItems,
  type SupportReminderChannel,
  type SupReminderSettings,
} from './support-reminders';
import { quietShiftNoResurrect, type QuietHoursPrefs } from './quiet-hours';

export type SimulatedFiringKind = 'reminder' | 'snooze';

export interface SimulatedWarning {
  kind: 'refill' | 'expiry';
  status: 'refill' | 'expiring' | 'expired';
  message: string;
}

export interface SimulatedFiring {
  /** Фактический момент срабатывания (локальное время). */
  at: Date;
  /** Локальная дата YYYY-MM-DD фактического момента. */
  date: string;
  /** Фактическое время ЧЧ:ММ (после всех сдвигов). */
  time: string;
  channel: SupportReminderChannel;
  /** Время слота из расписания (ЧЧ:ММ до сдвигов). */
  baseTime: string;
  kind: SimulatedFiringKind;
  /** Для kind='snooze' — время исходного срабатывания (ЧЧ:ММ). */
  snoozedFrom?: string;
  /** Предупреждения остатка/срока годности на момент срабатывания. */
  warnings: SimulatedWarning[];
}

export interface SchedulingSimulatorOptions {
  quiet?: QuietHoursPrefs | null;
}

export interface SchedulingSimulationInput {
  settings: SupReminderSettings;
  start: Date;
  days: number;
  quiet?: QuietHoursPrefs | null;
  onFiring?: (firing: SimulatedFiring, sim: SchedulingSimulator) => void;
}

function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function localTimeKey(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function warningsAt(settings: SupReminderSettings, at: Date): SimulatedWarning[] {
  const out: SimulatedWarning[] = [];
  const refill = settings.refill;
  if (refill && needsRefill(refill)) {
    const unit = refill.unit ? ` ${refill.unit}` : '';
    out.push({
      kind: 'refill',
      status: 'refill',
      message: `Заканчивается: осталось ${formatAmount(refill.amount)}${unit} (порог ${formatAmount(refill.threshold)})`,
    });
  }
  const exp = expirationScheduling(settings, at);
  if ((exp.status === 'expiring' || exp.status === 'expired') && exp.message) {
    out.push({ kind: 'expiry', status: exp.status, message: exp.message });
  }
  return out;
}

/**
 * Детерминированный симулятор расписания.
 *
 * `run(start, days, onFiring)` возвращает срабатывания за период
 * `[start, start + days календарных дней)` по возрастанию времени.
 * В `onFiring` можно вызвать `sim.snooze(firing, minutes?)` — срабатывание
 * откладывается на `minutes` (по умолчанию `settings.snoozeMinutes`, клэмп
 * 1–240) и добавляется в выдачу как `kind: 'snooze'`.
 */
export class SchedulingSimulator {
  private readonly settings: SupReminderSettings;
  private readonly quiet: QuietHoursPrefs | null | undefined;
  private pendingSnoozes: SimulatedFiring[] = [];
  private running = false;

  constructor(settings: SupReminderSettings, options: SchedulingSimulatorOptions = {}) {
    this.settings = settings;
    this.quiet = options.quiet;
  }

  /**
   * Отложить срабатывание (вызывать внутри onFiring). Вне прогона возвращает
   * null. Минуты: аргумент → `settings.snoozeMinutes` → null (snooze выкл).
   */
  snooze(firing: SimulatedFiring, minutes?: number): SimulatedFiring | null {
    if (!this.running) return null;
    if (!firing || !(firing.at instanceof Date) || !Number.isFinite(firing.at.getTime())) return null;
    const rawMinutes = minutes !== undefined ? minutes : this.settings.snoozeMinutes;
    if (rawMinutes === undefined) return null;
    const mins = clampSnoozeMinutes(rawMinutes);
    if (mins === undefined) return null;
    const at = snoozeUntil(firing.at, mins);
    if (!Number.isFinite(at.getTime()) || at.getTime() <= firing.at.getTime()) return null;
    const next: SimulatedFiring = {
      at,
      date: localDateKey(at),
      time: localTimeKey(at),
      channel: firing.channel,
      baseTime: firing.baseTime,
      kind: 'snooze',
      snoozedFrom: firing.time,
      warnings: warningsAt(this.settings, at),
    };
    this.pendingSnoozes.push(next);
    return next;
  }

  run(
    start: Date,
    days: number,
    onFiring?: (firing: SimulatedFiring, sim: SchedulingSimulator) => void,
  ): SimulatedFiring[] {
    if (!(start instanceof Date) || !Number.isFinite(start.getTime())) return [];
    const startMs = start.getTime();
    const spanDays = Math.max(1, Math.min(366, Math.trunc(days) || 1));
    const end = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + spanDays,
      start.getHours(),
      start.getMinutes(),
      start.getSeconds(),
      start.getMilliseconds(),
    );
    const endMs = end.getTime();
    if (!Number.isFinite(endMs) || endMs <= startMs) return [];

    const slots = supportReminderSlotItems(this.settings);
    const baseFirings: SimulatedFiring[] = [];
    const seen = new Set<string>();
    // offset = -1: вчерашнее срабатывание могло перенестись в период (ночное окно/тихие часы).
    for (let offset = -1; offset < spanDays; offset++) {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
      for (const slot of slots) {
        let atMs = new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour, slot.minute, 0, 0).getTime();
        if (this.quiet) atMs = quietShiftNoResurrect(atMs, this.quiet, startMs);
        atMs = applyWeekendShift(new Date(atMs), this.settings).getTime();
        if (!Number.isFinite(atMs) || atMs < startMs || atMs >= endMs) continue;
        const key = `${slot.channel}|${atMs}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const at = new Date(atMs);
        baseFirings.push({
          at,
          date: localDateKey(at),
          time: localTimeKey(at),
          channel: slot.channel,
          baseTime: slot.time,
          kind: 'reminder',
          warnings: warningsAt(this.settings, at),
        });
      }
    }
    baseFirings.sort(
      (a, b) =>
        a.at.getTime() - b.at.getTime() || a.channel.localeCompare(b.channel) || a.baseTime.localeCompare(b.baseTime),
    );

    const out: SimulatedFiring[] = [];
    this.pendingSnoozes = [];
    this.running = true;
    let idx = 0;
    const takeNext = (): SimulatedFiring | null => {
      const baseNext = idx < baseFirings.length ? baseFirings[idx] : null;
      this.pendingSnoozes = this.pendingSnoozes.filter((s) => {
        const t = s.at.getTime();
        return t >= startMs && t < endMs;
      });
      let snoozeNext: SimulatedFiring | null = null;
      for (const s of this.pendingSnoozes) {
        if (!snoozeNext || s.at.getTime() < snoozeNext.at.getTime()) snoozeNext = s;
      }
      if (!baseNext && !snoozeNext) return null;
      if (baseNext && (!snoozeNext || baseNext.at.getTime() <= snoozeNext.at.getTime())) {
        idx++;
        return baseNext;
      }
      const chosen = snoozeNext as SimulatedFiring;
      const pos = this.pendingSnoozes.indexOf(chosen);
      if (pos >= 0) this.pendingSnoozes.splice(pos, 1);
      return chosen;
    };
    try {
      let firing = takeNext();
      while (firing) {
        out.push(firing);
        if (onFiring) onFiring(firing, this);
        firing = takeNext();
      }
    } finally {
      this.running = false;
      this.pendingSnoozes = [];
    }
    return out;
  }
}

/** Удобная обёртка для тестов: прогон расписания без создания класса вручную. */
export function runSchedulingSimulation(input: SchedulingSimulationInput): SimulatedFiring[] {
  const sim = new SchedulingSimulator(input.settings, { quiet: input.quiet });
  return sim.run(input.start, input.days, input.onFiring);
}
