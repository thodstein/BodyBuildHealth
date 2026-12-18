/**
 * strength-sport-ta-ics.engine.ts — КАЛЕНДАРЬ СПЕЦ-БЛОКА ТА (.ics) (E15 PRO-v2)
 *
 * Недели спец-блока → события VEVENT (понедельник недели, длительность 60мин-заглушка
 * весь день — используем DATE, не DATETIME, чтобы не врать про время тренировки).
 * Экранирование ICS: backslash, точка с запятой, запятая, переводы строк.
 * Чистый движок + download-хелпер (try/catch).
 */

import type { TASpecBlock } from './strength-sport-ta-spec-block.engine';
import { saveTextFileApk } from '../../core/apk-share';
import { isIsoDate } from '../../core/local-date';

function escIcs(s: string): string {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function mondayOfWeek(ref: Date, weekIdx: number): Date {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const dow = (d.getDay() + 6) % 7; // Пн=0
  d.setDate(d.getDate() - dow + weekIdx * 7);
  return d;
}

export interface TAIcsOpts {
  startDate?: string; // ISO yyyy-mm-dd — неделя 1 (дефолт сегодня)
  title?: string;
  now?: Date; // фиксированное время для DTSTAMP/UID (детерминизм тестов)
}

function utcStamp(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

export function buildTAIcs(spec: TASpecBlock | null | undefined, opts: TAIcsOpts = {}): string | null {
  if (!spec || !Array.isArray(spec.weeks) || spec.weeks.length === 0) return null;
  const now = opts.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now : new Date();
  let ref = now;
  // Строгая календарная проверка: regex пропускал 2026-02-31 / 2026-13-99 (Date молча переносил).
  if (opts.startDate && isIsoDate(opts.startDate)) {
    const p = opts.startDate.split('-').map(Number);
    ref = new Date(p[0], p[1] - 1, p[2]);
  }
  const title = opts.title || 'ТА спец-блок';
  const stamp = toDateStr(now);
  const dtstamp = utcStamp(now);
  const events = spec.weeks.map((w, i) => {
    const weekNo = Number(w.week);
    const weekIdx = Number.isFinite(weekNo) && weekNo >= 1 ? Math.floor(weekNo) - 1 : i;
    const dt = toDateStr(mondayOfWeek(ref, weekIdx));
    const sets = Object.entries(w.targetSets)
      .map(([k, v]) => `${k} ${v}×5`)
      .join(', ');
    const summary = escIcs(`${title}: нед ${w.week} — ${sets || 'техника'}`);
    const desc = escIcs(`${w.note}\nФазы: ${spec.weakPoints.join(', ') || '—'}`);
    return [
      'BEGIN:VEVENT',
      `UID:ta-spec-w${w.week}-${stamp}@bodybuildhealth`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      'END:VEVENT',
    ].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BodyBuildHealth//TA Spec//RU', ...events, 'END:VCALENDAR'].join(
    '\r\n',
  );
}

export async function downloadTAIcs(ics: string, filename = 'ta-spec-block.ics'): Promise<boolean> {
  try {
    const out = await saveTextFileApk(filename, ics, 'text/calendar;charset=utf-8');
    return out !== 'failed';
  } catch {
    return false;
  }
}
