/**
 * armlift-ics.engine.ts — ROUND-10: календарь спец-блока армлифтинга (.ics).
 * Parity с SM (`buildSMIcs`) и ТА (`buildTAIcs`): недели спец-блока → VEVENT
 * (понедельник недели, DATE — весь день), ICS-экранирование, чистый движок + download-хелпер.
 */
import type { ArmliftSpecWeek } from './armlift-correction.engine';
import { icsFoldLine, icsProperty } from '../ics-format';
import { ARM_IMPLEMENT_LABEL, ARM_MUSCLE_RU } from './arm-types';
import { getArmExerciseById } from '../../core/exercise-catalog-arm';

/** TEXT-значение ICS: CRLF/CR нормализуем в LF (дальше icsProperty экранирует в \\n). */
function icsText(v: unknown): string {
  return String(v ?? '').replace(/\r\n?/g, '\n');
}

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function mondayOfWeek(ref: Date, weekIdx: number): Date {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 12);
  const dow = (d.getDay() + 6) % 7; // Пн=0
  d.setDate(d.getDate() - dow + weekIdx * 7);
  return d;
}

export interface ArmliftIcsOpts {
  startDate?: string; // ISO yyyy-mm-dd — неделя 1 (дефолт сегодня)
  title?: string;
  implement?: string;
  /**
   * Явный «сейчас» для DTSTAMP/UID, когда startDate не передана (детерминизм
   * тестов). Если передана валидная startDate — DTSTAMP берётся от неё (как в
   * ARM-ICS buildArmIcs), см. P3 #20.
   */
  now?: Date;
}

/**
 * Календарная дата «yyyy-mm-dd» → Date (локальный полдень, без UTC-сдвига).
 * Аудит 2026-10 было→стало: regex `^\d{4}-\d{2}-\d{2}$` пропускал «2026-13-45»,
 * а `new Date(2026, 12, 45)` НЕ даёт Invalid Date — JS молча перекатывает дату
 * в 2027-02-14, и гард `isFinite(getTime())` не срабатывал никогда. Событие
 * спец-блока уезжало в молча сдвинутую дату. Теперь компоненты проверяются.
 */
function parseIsoDate(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  // защита от 31 февраля и подобного: пересобранная дата должна совпасть
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function icsUtcStamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(
    d.getUTCMinutes(),
  )}${pad(d.getUTCSeconds())}Z`;
}

export function buildArmliftIcs(
  spec: ArmliftSpecWeek[] | null | undefined,
  opts: ArmliftIcsOpts & { now?: Date } = {},
): string | null {
  if (!Array.isArray(spec) || spec.length === 0) return null;
  const startRef = parseIsoDate(opts.startDate || '');
  const explicitNow = opts.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now : null;
  const nowRaw = explicitNow || new Date();
  const ref =
    startRef ||
    (() => {
      const n = nowRaw;
      return new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12);
    })();
  const title = opts.title || 'Армлифтинг спец-блок';
  // UID-штамп — от ref (дата старта, если задана; иначе локальная дата now), чтобы
  // экспорт с явной startDate был байт-идентичным между запусками.
  const stamp = toDateStr(ref);
  // DTSTAMP (RFC 5545 UTC c Z), P3 #20:
  //  - валидная startDate → детерминированная полночь даты старта (как ARM-ICS
  //    buildArmIcs: дата старта + T000000Z, без зависимости от даты генерации/TZ);
  //  - иначе явный opts.now → реальный UTC-таймстемп (тесты/инъекция времени);
  //  - иначе текущее время new Date() (fallback для вызова без даты старта).
  const dtstamp = startRef ? `${toDateStr(startRef)}T000000Z` : icsUtcStamp(nowRaw);
  const events = spec.map((w: any) => {
    const safeW = w && typeof w === 'object' ? w : ({} as any);
    const weekNum = Number.isFinite(Number(safeW.week)) && Number(safeW.week) > 0 ? Math.round(Number(safeW.week)) : 1;
    const dt = toDateStr(mondayOfWeek(ref, weekNum - 1));
    const targetSets = safeW.targetSets && typeof safeW.targetSets === 'object' ? safeW.targetSets : {};
    const sets = Object.entries(targetSets)
      .map(([k, v]) => `${ARM_MUSCLE_RU[k] || getArmExerciseById(k)?.name || k} ${v}×`)
      .join(', ');
    const summary = `${title}: нед ${weekNum} — ${sets || safeW.volume || 'техника'}`;
    const implLabel = opts.implement ? ARM_IMPLEMENT_LABEL[opts.implement] || opts.implement : '';
    const desc = `${safeW.target ?? ''}${implLabel ? `\nСнаряд: ${implLabel}` : ''}${safeW.detail ? `\n${safeW.detail}` : ''}`;
    const uidWeek = String(safeW.week ?? '').replace(/[^A-Za-z0-9_-]/g, '') || '1';
    return [
      'BEGIN:VEVENT',
      icsFoldLine(`UID:armlift-spec-w${uidWeek}-${stamp}@bodybuildhealth`),
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${dt}`,
      icsProperty('SUMMARY', icsText(summary)),
      icsProperty('DESCRIPTION', icsText(desc)),
      'END:VEVENT',
    ].join('\r\n');
  });
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Armlifting Spec//RU',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadArmliftIcs(ics: string, filename = 'armlift-spec-block.ics'): void {
  try {
    const blob = new Blob([ics], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch {
    /* noop */
  }
}
