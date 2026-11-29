/**
 * ManualExport.ts — экспорт ручной программы (ICS календарь + helpers).
 */
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { lmsCycleToSchedule } from '../../../engines/lms/lms-to-pl';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIcsDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = pad(d.getUTCMonth() + 1);
  const day = pad(d.getUTCDate());
  const hh = pad(d.getUTCHours());
  const mm = pad(d.getUTCMinutes());
  const ss = pad(d.getUTCSeconds());
  return `${y}${m}${day}T${hh}${mm}${ss}Z`;
}

function escapeIcs(text: string): string {
  // Сначала убираем CR: в ICS перенос строки — только CRLF между свойствами,
  // сырой CR внутри значения (вставка из буфера) делает файл невалидным.
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/** ISO-дата без времени трактуется как ЛОКАЛЬНЫЙ день: `new Date('2026-01-05')`
 *  даёт UTC-полночь, и в отрицательных смещениях «9 утра» уезжало на сутки назад. */
function parseStartDate(value: string): Date {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  return new Date(value);
}

/** RFC5545 folding: ≤75 октетов UTF-8 на физическую строку, продолжение — CRLF+SPACE.
 *  Кириллица занимает 2 октета на символ, поэтому режем по байтам, а не по символам;
 *  по возможности переносим на пробеле, чтобы не рвать слова. */
function foldIcsLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const chars = Array.from(line);
  const parts: string[] = [];
  let start = 0;
  while (start < chars.length) {
    const limit = parts.length ? 74 : 75; // продолжение начинается с пробела → 74 октета
    let bytes = 0;
    let end = start;
    let breakAt = -1;
    while (end < chars.length) {
      const size = enc.encode(chars[end]).length;
      if (bytes + size > limit) break;
      bytes += size;
      end++;
      if (chars[end - 1] === ' ') breakAt = end;
    }
    if (end === start) end = start + 1; // защита от зацикливания на пустом чанке
    // предпочитаем перенос на пробеле, если он не в самом начале строки
    if (end < chars.length && breakAt > start && breakAt - start >= 10) end = breakAt;
    parts.push(chars.slice(start, end).join(''));
    start = end;
  }
  return parts.join('\r\n ');
}
function pushFolded(lines: string[], line: string) {
  lines.push(foldIcsLine(line));
}

function mondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day; // Monday = 1
  d.setDate(d.getDate() + diff);
  d.setHours(9, 0, 0, 0);
  return d;
}

/**
 * Генерирует ICS-календарь для ручной программы.
 * Каждая сессия — отдельное событие VEVENT.
 * startDate — ISO дата начала недели 1 (по умолчанию следующий понедельник, 09:00 локального времени).
 */
export function buildProgramIcs(
  program: UserProgram,
  startDateIso?: string,
  opts?: { startHour?: number; durationMin?: number },
): string {
  const lines: string[] = [];
  pushFolded(lines, 'BEGIN:VCALENDAR');
  pushFolded(lines, 'VERSION:2.0');
  pushFolded(lines, 'PRODID:-//BodyBuildHealth//ManualProgram//RU');
  pushFolded(lines, 'CALSCALE:GREGORIAN');
  pushFolded(lines, 'METHOD:PUBLISH');
  pushFolded(lines, `X-WR-CALNAME:${escapeIcs(program.meta.title || 'Программа')}`);
  const startRef = startDateIso ? parseStartDate(startDateIso) : mondayOfWeek(new Date());
  const startHour = opts?.startHour ?? 9;
  const durationMin = opts?.durationMin ?? 75;
  // локальные 09:00: «тренировка в 9 утра» должна совпадать с локальным временем пользователя,
  // formatIcsDate ниже переводит метку в UTC (...Z) — это корректно для абсолютного времени.
  startRef.setHours(startHour, 0, 0, 0);
  const uidBase = (program.meta.id || 'manual').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'manual';

  const addWeek = (
    weekNum: number,
    sessions: Array<{
      name: string;
      dayOfWeek?: number;
      focus?: string;
      blocks: Array<{
        exerciseName: string;
        muscle?: string;
        sets: Array<{ reps: string | number; rir: number; weight?: number; tempo?: string; restSec?: number }>;
        supersetWith?: string;
        tempoSpec?: string;
      }>;
    }>,
    phase: string,
  ) => {
    sessions.forEach((s, si) => {
      const dow = typeof s.dayOfWeek === 'number' ? s.dayOfWeek : si % 7; // 0 Mon
      const sessionDate = new Date(startRef);
      sessionDate.setDate(startRef.getDate() + (weekNum - 1) * 7 + dow);
      const endDate = new Date(sessionDate);
      endDate.setMinutes(sessionDate.getMinutes() + durationMin);
      // 8 упражнений с деталями: вес, tempo, суперсет
      const exDetails = s.blocks
        .filter((b) => b.exerciseName)
        .slice(0, 8)
        .map((b) => {
          const sets = b.sets?.length
            ? `${b.sets.length}×${b.sets[0]?.reps ?? ''} RIR${b.sets[0]?.rir ?? ''}${b.sets[0]?.weight ? ` @${b.sets[0].weight}кг` : ''}${(b as any).tempoSpec ? ` ${(b as any).tempoSpec}` : ''}`
            : '';
          const sup = (b as any).supersetWith ? ' ⊕' : '';
          return `${b.exerciseName}${sets ? ` (${sets})` : ''}${sup}`;
        })
        .join('; ');
      const summary = `Нед ${weekNum} · ${s.name || 'Тренировка ' + (si + 1)}${s.focus ? ' (' + s.focus + ')' : ''}`;
      const totalSets = s.blocks.reduce((sum, b) => sum + (b.sets?.length ?? 0), 0);
      const descParts = [`Фаза: ${phase}`];
      if (exDetails) descParts.push(`Упражнения: ${exDetails}`);
      if (totalSets) descParts.push(`Сетов: ${totalSets}`);
      if (s.blocks.some((b) => (b as any).supersetWith)) descParts.push('Суперсеты: есть');
      const desc = descParts.join('\n');
      // UID детерминированный (без времени): повторный экспорт того же плана обновляет
      // события в календаре, а не добавляет дубликаты.
      const uid = `${uidBase}-w${weekNum}-d${si}@bodybuildhealth.local`;
      pushFolded(lines, 'BEGIN:VEVENT');
      pushFolded(lines, `UID:${uid}`);
      pushFolded(lines, `DTSTAMP:${formatIcsDate(new Date())}`);
      pushFolded(lines, `DTSTART:${formatIcsDate(sessionDate)}`);
      pushFolded(lines, `DTEND:${formatIcsDate(endDate)}`);
      pushFolded(lines, `SUMMARY:${escapeIcs(summary)}`);
      pushFolded(lines, `DESCRIPTION:${escapeIcs(desc)}`);
      pushFolded(lines, 'END:VEVENT');
    });
  };

  if (program.bb?.weeks?.length) {
    for (const w of program.bb.weeks) {
      addWeek(w.week, w.sessions as any, w.phase);
    }
  } else if (program.pl?.sourceCycleId) {
    // ПЛ-ссылка на LMS-цикл: недели берём из самого цикла, а не из пустого оверлея —
    // иначе в календарь уезжала одна неделя стартера с тремя пустыми упражнениями.
    const cycleId = program.pl.sourceCycleId;
    const cycle = getCycleById(cycleId);
    const totalWeeks = Math.max(1, Math.min(52, cycle?.meta.weeks ?? program.meta.weeks ?? 4));
    const dowBySession: Record<number, number> = {};
    for (const s of program.pl.schedule ?? []) dowBySession[s.sessionIdx] = s.dayOfWeek;
    const phaseLabel = cycle?.meta.period ?? 'цикл';
    for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
      const days = lmsCycleToSchedule(cycleId, program.pl.workMax ?? {}, dowBySession, weekNumber);
      if (days.length === 0) break;
      const sessions = days.map((day, di) => ({
        name: day.dowLabel ? `${day.label} (${day.dowLabel})` : day.label,
        dayOfWeek: dowBySession[di] ?? di,
        focus: '',
        blocks: day.exercises.map((e) => ({
          exerciseName: e.name,
          muscle: e.muscleGroup,
          sets: e.sets.flatMap((set) =>
            Array.from({ length: Math.max(1, set.sets) }, () => ({
              reps: set.reps,
              rir: set.rir,
              weight: set.weight > 0 ? set.weight : undefined,
            })),
          ),
        })),
      }));
      addWeek(weekNumber, sessions as any, phaseLabel);
    }
  } else if (program.pl?.customWeeks?.length) {
    for (const w of program.pl.customWeeks) {
      const sess = w.days.map((d, di) => ({
        name: d.name,
        dayOfWeek: (d as any).dayOfWeek ?? di,
        focus: '',
        blocks: d.exercises.map((e) => ({
          exerciseName: e.name,
          sets: e.sets.map((s) => ({ reps: s.reps, rir: s.rir ?? 2, weight: undefined })),
        })),
      }));
      addWeek(w.week, sess as any, w.phase);
    }
  } else if (program.arm?.weeks?.length) {
    for (const w of program.arm.weeks) {
      addWeek(w.week, w.sessions as any, w.phase);
    }
  } else if (program.combat?.weeks?.length) {
    for (const w of program.combat.weeks) {
      addWeek(w.week, w.sessions as any, w.phase);
    }
  } else if (program.hybrid?.bbWeeks?.length) {
    for (const w of program.hybrid.bbWeeks) {
      addWeek(w.week, w.sessions as any, w.phase);
    }
  } else {
    // fallback: meta.weeks as empty (с тем же потолком, что в валидаторе)
    const fallbackWeeks = Math.max(1, Math.min(52, program.meta.weeks || 4));
    for (let wi = 1; wi <= fallbackWeeks; wi++) {
      addWeek(wi, [{ name: 'Тренировка', dayOfWeek: 0, focus: '', blocks: [] }], 'accumulation');
    }
  }

  pushFolded(lines, 'END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadIcs(filename: string, ics: string): void {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : filename + '.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
