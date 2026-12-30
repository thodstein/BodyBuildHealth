/**
 * diagnostic-studio-reminders.ts — напоминания о ретестах кейса (волна 4).
 *
 * Два существующих канала, без новых серверов:
 *  - локальное уведомление (`scheduleLocalNotificationAt` / `cancelLocalNotification`
 *    из `src/core/native-bridge.ts`) — в APK/desktop, вне них честный `false`;
 *  - календарь `.ics` (RFC 5545) — файл сохраняется через `saveTextFileApk`.
 *
 * Идентификаторы уведомлений студии лежат в свободном диапазоне 760000–764999
 * (другие каналы заняли 41000–43000, 42000, 650000, 690000, 730000, 8801).
 */
import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../core/native-bridge';
import { icsFoldLine, icsProperty } from '../../../engines/ics-format';
import type { DiagnosticCase, DiagCaseRetest } from './diagnostic-studio-case';
import { retestDueMs } from './diagnostic-studio-case-sync';
import { diagText, type DiagLocale } from './diagnostic-studio-i18n';
import { loadQuietHoursPrefs, quietShiftNoResurrect, type QuietHoursPrefs } from '../../../core/quiet-hours';

export const DIAG_RETEST_ID_BASE = 760_000;
export const DIAG_RETEST_ID_SPAN = 5_000;

export interface DiagRetestEvent {
  id: string;
  retestId: string;
  title: string;
  body: string;
  atMs: number;
}

/** Детерминированный id уведомления по кейсу и ретесту (стабилен для отмены). */
export function diagReminderId(caseId: string, retestId: string): number {
  const s = `${caseId}|${retestId}`;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return DIAG_RETEST_ID_BASE + (h % DIAG_RETEST_ID_SPAN);
}

function retestTitle(locale: DiagLocale, r: DiagCaseRetest): string {
  return diagText(locale, `Повторная проверка: ${r.factId}`, `Retest: ${r.factId}`);
}

/**
 * Незакрытые ретесты с валидной датой → события для уведомлений/календаря.
 * `quiet` — тихие часы: undefined → из `he_notify_prefs_v1`, явный null → выключены;
 * срабатывания в окне переносятся на его конец (без воскрешения прошедших).
 */
export function pendingRetestEvents(
  c: DiagnosticCase,
  now: number = Date.now(),
  locale: DiagLocale = 'ru',
  quiet?: QuietHoursPrefs | null,
): DiagRetestEvent[] {
  const quietPrefs = quiet === undefined ? loadQuietHoursPrefs() : quiet;
  const out: DiagRetestEvent[] = [];
  for (const r of c.retests) {
    if (r.doneAt) continue;
    const rawAtMs = retestDueMs(r.dueAt);
    if (rawAtMs == null) continue;
    const atMs = quietShiftNoResurrect(rawAtMs, quietPrefs, now);
    if (!Number.isFinite(atMs)) continue;
    const due = new Date(atMs);
    const when = `${String(due.getDate()).padStart(2, '0')}.${String(due.getMonth() + 1).padStart(2, '0')}.${due.getFullYear()}`;
    const title = retestTitle(locale, r);
    const parts = [
      diagText(locale, `Кейс ${c.id} · ${c.direction}`, `Case ${c.id} · ${c.direction}`),
      diagText(locale, `срок ${when}`, `due ${when}`),
      r.conditions ? diagText(locale, `условия: ${r.conditions}`, `conditions: ${r.conditions}`) : null,
      diagText(
        locale,
        'повторить в тех же условиях и внести дельту в студии',
        'repeat under the same conditions and record the delta in the studio',
      ),
    ].filter(Boolean);
    out.push({
      id: String(diagReminderId(c.id, r.id)),
      retestId: r.id,
      title,
      body: parts.join(' · '),
      atMs,
    });
  }
  return out;
}

function icsUtc(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(
    d.getUTCSeconds(),
  )}Z`;
}

/** Календарь ретестов кейса (.ics). Пустой список → пустой VCALENDAR (валидный). */
export function buildDiagRetestIcs(
  c: DiagnosticCase,
  now: Date = new Date(),
  locale: DiagLocale = 'ru',
  quiet?: QuietHoursPrefs | null,
): string {
  const events = pendingRetestEvents(c, now.getTime(), locale, quiet);
  const stamp = icsUtc(now.getTime());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Diagnostic Studio//',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    icsProperty(
      'X-WR-CALNAME',
      diagText(locale, `BodyBuildHealth · ретесты ${c.direction}`, `BodyBuildHealth · retests ${c.direction}`),
    ),
  ];
  for (const e of events) {
    const uid = `diag-retest-${c.id}-${e.retestId}@bodybuildhealth.local`.replace(/[^A-Za-z0-9@._-]/g, '_');
    lines.push('BEGIN:VEVENT');
    lines.push(icsFoldLine(`UID:${uid}`));
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART:${icsUtc(e.atMs)}`);
    lines.push(`DTEND:${icsUtc(e.atMs + 30 * 60 * 1000)}`);
    lines.push(icsProperty('SUMMARY', e.title));
    lines.push(icsProperty('DESCRIPTION', e.body));
    lines.push('BEGIN:VALARM');
    lines.push('TRIGGER:-PT0M');
    lines.push('ACTION:DISPLAY');
    lines.push(icsProperty('DESCRIPTION', e.title));
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export interface DiagReminderResult {
  scheduled: number;
  skipped: number;
  failed: number;
  /** Есть ли на этой платформе локальные уведомления (в web — нет). */
  supported: boolean;
}

/**
 * Поставить локальные уведомления на незакрытые ретесты (будущие даты).
 * Ничего не бросает: отказ/недоступность платформы → честные счётчики.
 */
export async function scheduleDiagRetestReminders(
  c: DiagnosticCase,
  now: number = Date.now(),
  locale: DiagLocale = 'ru',
  quiet?: QuietHoursPrefs | null,
): Promise<DiagReminderResult> {
  const events = pendingRetestEvents(c, now, locale, quiet);
  let scheduled = 0;
  let skipped = 0;
  let failed = 0;
  let supported = false;
  for (const e of events) {
    if (e.atMs <= now) {
      skipped += 1;
      continue;
    }
    try {
      const ok = await scheduleLocalNotificationAt(Number(e.id), e.title, e.body, e.atMs);
      if (ok) {
        scheduled += 1;
        supported = true;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  return { scheduled, skipped, failed, supported };
}

/** Снять ранее поставленные уведомления ретестов кейса. */
export async function cancelDiagRetestReminders(c: DiagnosticCase): Promise<number> {
  let cancelled = 0;
  for (const r of c.retests) {
    try {
      // Отменяем по детерминированному id даже у закрытых ретестов — безопасно.
      const ok = await cancelLocalNotification(diagReminderId(c.id, r.id));
      if (ok) cancelled += 1;
    } catch {
      /* платформа без уведомлений */
    }
  }
  return cancelled;
}

/** Сколько будущих (ещё не наступивших) ретестов есть у кейса. */
export function diagReminderEventCount(c: DiagnosticCase, now: number = Date.now()): number {
  return pendingRetestEvents(c, now).filter((e) => e.atMs > now).length;
}
