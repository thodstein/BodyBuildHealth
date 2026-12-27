'use strict';

/**
 * Чистый расчёт следующего срабатывания для планировщика уведомлений
 * Windows-версии (desktop/main.cjs). Вынесен отдельно, чтобы покрывать
 * единичными тестами без запуска Electron.
 *
 * spec:
 *  - { repeat: 'daily', hour, minute } — ближайшее HH:MM по локальному времени;
 *  - { repeat: 'weekly', weekday, hour, minute } — weekday в нотации Capacitor
 *    LocalNotifications: 1 = воскресенье … 7 = суббота.
 *    JS getDay(): 0 = воскресенье … 6 = суббота, поэтому target = weekday - 1.
 */
function nextOccurrence(nowMs, spec) {
  const hour = Number(spec?.hour);
  const minute = Number(spec?.minute);
  if (!Number.isFinite(nowMs)) return null;
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  const now = new Date(nowMs);

  if (spec?.repeat === 'daily') {
    const next = new Date(now.getTime());
    next.setHours(hour, minute, 0, 0);
    if (next.getTime() <= nowMs) next.setDate(next.getDate() + 1);
    return next.getTime();
  }

  if (spec?.repeat === 'weekly') {
    const weekday = Number(spec?.weekday);
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return null;
    const targetJsDay = weekday - 1;
    for (let offset = 0; offset < 8; offset += 1) {
      const candidate = new Date(now.getTime());
      candidate.setHours(hour, minute, 0, 0);
      candidate.setDate(candidate.getDate() + offset);
      if (candidate.getDay() === targetJsDay && candidate.getTime() > nowMs) return candidate.getTime();
    }
  }
  return null;
}

module.exports = { nextOccurrence };
