/**
 * ManualExport.ts — экспорт ручной программы (ICS календарь + helpers).
 */
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { getReferencedCycle } from '../../../engines/user-program/program-store';
import { expandCycleWeeks, lmsCycleToSchedule, lmsDefaultDayOfWeek } from '../../../engines/lms/lms-to-pl';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import {
  hybridPlDowBySession,
  hybridPlEmbeddedInBbWeeks,
} from '../../../engines/manual-constructor/hybrid-export.shared';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { isNativeApp } from '../../../core/app-platform';
import { saveTextFileApk, type ApkShareOutcome } from '../../../core/apk-share';
import { trainingDayForIndex } from './manual-plan-params';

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

/** Ближайший понедельник на/после даты (если сама дата — понедельник, она же), 09:00 локально.
 *  Раньше брался понедельник текущей недели — экспорт в среду молча писал события в прошлое. */
function mondayOnOrAfter(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0 Sun .. 6 Sat
  const diff = day === 1 ? 0 : (8 - day) % 7; // Monday = 1
  d.setDate(d.getDate() + diff);
  d.setHours(9, 0, 0, 0);
  return d;
}

/** Фаза/делод недели LMS-цикла для ICS (та же логика, что в CSV/HTML/PDF). */
function lmsIcsWeekPhase(cycle: SRCycleTemplate, weekNumber: number): { phase: string; deload: boolean } {
  const blocks = cycle.meta.sourcePhases?.length ? cycle.meta.sourcePhases : cycle.meta.phases;
  const block = blocks?.find((b) => weekNumber >= b.weekStart && weekNumber <= b.weekEnd);
  const inDeload = cycle.meta.deloadWeeks?.includes(weekNumber) === true;
  if (block?.phase === 'deload' || inDeload) return { phase: 'deload', deload: true };
  if (block?.phase === 'peak' || cycle.meta.period === 'peak') return { phase: 'peaking', deload: false };
  if (block?.phase === 'build') return { phase: 'intensification', deload: false };
  return { phase: 'accumulation', deload: false };
}

/**
 * Генерирует ICS-календарь для ручной программы.
 * Каждая сессия — отдельное событие VEVENT.
 * startDate — ISO дата начала недели 1 (по умолчанию ближайший понедельник, 09:00 локального времени).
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
  const startRef = startDateIso ? mondayOnOrAfter(parseStartDate(startDateIso)) : mondayOnOrAfter(new Date());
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
        sets: Array<{ reps: string | number; rir?: number; weight?: number; tempo?: string; restSec?: number }>;
        supersetWith?: string;
        tempoSpec?: string;
      }>;
    }>,
    phase: string,
    uidPrefix = '',
  ) => {
    sessions.forEach((s, si) => {
      // Только настоящий день недели 0..6: `dayOfWeek: 9` из битого JSON уезжал
      // в следующую неделю и сталкивался с обычным днём (два события на дату).
      const rawDow = s.dayOfWeek;
      const dow =
        typeof rawDow === 'number' && Number.isInteger(rawDow) && rawDow >= 0 && rawDow <= 6
          ? rawDow
          : trainingDayForIndex(si);
      const sessionDate = new Date(startRef);
      sessionDate.setDate(startRef.getDate() + (weekNum - 1) * 7 + dow);
      const endDate = new Date(sessionDate);
      endDate.setMinutes(sessionDate.getMinutes() + durationMin);
      // 8 упражнений с деталями: вес, tempo, суперсет
      const exDetails = s.blocks
        .filter((b) => b.exerciseName)
        .slice(0, 8)
        .map((b) => {
          const first = b.sets?.[0];
          // RIR печатаем только если он реально задан в плане (не выдумываем «RIR2»).
          const rirText = typeof first?.rir === 'number' && Number.isFinite(first.rir) ? ` RIR${first.rir}` : '';
          const sets = b.sets?.length
            ? `${b.sets.length}×${first?.reps ?? ''}${rirText}${first?.weight ? ` @${first.weight}кг` : ''}${(b as any).tempoSpec ? ` ${(b as any).tempoSpec}` : ''}`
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
      const uid = `${uidBase}-${uidPrefix}w${weekNum}-d${si}@bodybuildhealth.local`;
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

  /** LMS-цикл → события календаря (PL-ссылка и PL-половина гибрида). */
  const addLmsWeeks = (
    cycleId: string,
    workMax: { squat?: number; bench?: number; dead?: number },
    dowBySession: Record<number, number> | ((weekNumber: number) => Record<number, number>),
    totalWeeks: number,
    phaseLabel: string,
    uidPrefix = '',
  ) => {
    const cycle = getCycleById(cycleId);
    // Недели сверх длины цикла повторяют цикл по кругу (1..N), а не клонятся в
    // последнюю/делод-неделю: lmsCycleToSchedule сам клампит номер недели.
    const cycleWeeks = cycle ? Math.max(1, expandCycleWeeks(cycle).length || cycle.meta.weeks || 1) : 1;
    for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
      const cycleWeek = ((weekNumber - 1) % cycleWeeks) + 1;
      const dow = typeof dowBySession === 'function' ? dowBySession(weekNumber) : dowBySession;
      const days = lmsCycleToSchedule(cycleId, workMax, dow, cycleWeek);
      if (days.length === 0) break;
      const sessions = days.map((day, di) => {
        const rawDow = dow[di];
        const validDow = Number.isInteger(rawDow) && rawDow >= 0 && rawDow <= 6;
        return {
          name: day.dowLabel ? `${day.label} (${day.dowLabel})` : day.label,
          dayOfWeek: validDow ? rawDow : lmsDefaultDayOfWeek(di),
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
        };
      });
      // Фаза/делод — по фактической неделе цикла (cycleWeek), а не общим периодом.
      const ph = cycle ? lmsIcsWeekPhase(cycle, cycleWeek) : { phase: phaseLabel, deload: false };
      addWeek(weekNumber, sessions as any, ph.deload ? 'deload' : ph.phase, uidPrefix);
    }
  };

  if (program.bb?.weeks?.length) {
    for (const w of program.bb.weeks) {
      addWeek(w.week, w.sessions as any, w.phase);
    }
  } else if (program.pl?.sourceCycleId && getReferencedCycle(program)) {
    // ПЛ-ссылка на LMS-цикл: недели берём из самого цикла, а не из пустого оверлея —
    // иначе в календарь уезжала одна неделя стартера с тремя пустыми упражнениями.
    const cycleId = program.pl.sourceCycleId;
    const cycle = getReferencedCycle(program);
    // Runtime/CSV/PDF-канон availableWeeks: meta.weeks доверяем только в пределах
    // реально развёрнутой раскладки цикла.
    const cycleAvailable = cycle ? expandCycleWeeks(cycle).length : 0;
    const declaredWeeks = Math.max(1, cycle?.meta.weeks || program.meta.weeks || 4);
    const totalWeeks = Math.max(
      1,
      Math.min(52, cycleAvailable > 0 ? Math.min(declaredWeeks, cycleAvailable) : declaredWeeks),
    );
    const dowBySession: Record<number, number> = {};
    for (const s of program.pl.schedule ?? []) dowBySession[s.sessionIdx] = s.dayOfWeek;
    addLmsWeeks(cycleId, program.pl.workMax ?? {}, dowBySession, totalWeeks, cycle?.meta.period ?? 'цикл');
  } else if (program.pl?.customWeeks?.length) {
    // Расписание ПЛ-программы задаёт день недели сессии по индексу (`schedule`):
    // у дней стартера/пустого custom-цикла своего `dayOfWeek` нет, и раньше
    // календарь ставил их подряд Пн/Вт/Ср вместо Пн/Ср/Пт.
    const plDowBySession = new Map<number, number>();
    for (const s of program.pl.schedule ?? []) {
      if (Number.isInteger(s.sessionIdx) && Number.isInteger(s.dayOfWeek) && s.dayOfWeek >= 0 && s.dayOfWeek <= 6) {
        plDowBySession.set(s.sessionIdx, s.dayOfWeek);
      }
    }
    // `schedule` custom-ПЛ — плоский список сессий всех недель (sessionIdx 0..N-1):
    // fallback дня считаем по сквозному индексу, а не по позиции внутри недели,
    // иначе недели 2+ брали бы дни расписания первой недели.
    let flatSessionIdx = 0;
    for (const w of program.pl.customWeeks) {
      const weekBase = flatSessionIdx;
      const sess = w.days.map((d, di) => {
        const ownDow = (d as any).dayOfWeek;
        const validOwnDow = typeof ownDow === 'number' && Number.isInteger(ownDow) && ownDow >= 0 && ownDow <= 6;
        return {
          name: d.name,
          dayOfWeek: validOwnDow ? ownDow : (plDowBySession.get(weekBase + di) ?? trainingDayForIndex(di)),
          focus: '',
          blocks: d.exercises.map((e) => ({
            exerciseName: e.name,
            // `sets: 3` — это 3 подхода; одним элементом массив давал в календаре «1×5».
            sets: (e.sets ?? []).flatMap((s) =>
              Array.from({ length: Math.max(1, Math.trunc(Number(s.sets)) || 1) }, () => ({
                reps: s.reps,
                // RIR не выдумываем: если в плане его нет — в описании его тоже нет.
                rir: typeof s.rir === 'number' && Number.isFinite(s.rir) ? s.rir : undefined,
                weight: undefined,
              })),
            ),
          })),
        };
      });
      flatSessionIdx += w.days.length;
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
  } else if (program.hybrid && (program.hybrid.bbWeeks?.length || program.hybrid.plRef?.sourceCycleId)) {
    // Гибрид = BB-часть + PL-часть. Если bbWeeks уже содержат развёрнутые
    // тяжёлые ПЛ-дни (HybridPlanPanel.apply), LMS-цикл ПОВТОРНО не разворачиваем —
    // иначе каждая тренировка попадала в календарь дважды. Если bbWeeks — только
    // ББ-часть (авто-заполнение), добавляем недели цикла на свободные дни недели.
    for (const w of program.hybrid.bbWeeks ?? []) {
      addWeek(w.week, w.sessions as any, w.phase, 'bb-');
    }
    const cycleId = program.hybrid.plRef?.sourceCycleId;
    if (cycleId && !hybridPlEmbeddedInBbWeeks(program.hybrid)) {
      const cycle = getCycleById(cycleId);
      // weeksOverride не клампим к раскладке; fallback — available-канон LMS.
      const cycleAvailable = cycle ? expandCycleWeeks(cycle).length : 0;
      const declaredWeeks = Math.max(1, cycle?.meta.weeks || program.meta.weeks || 4);
      const fallbackWeeks = cycleAvailable > 0 ? Math.min(declaredWeeks, cycleAvailable) : declaredWeeks;
      const totalWeeks = Math.max(1, Math.min(52, program.hybrid.weeksOverride ?? fallbackWeeks));
      const wm = program.hybrid.workMax;
      // hybrid.workMax называет становую «deadlift», lmsCycleToSchedule ждёт «dead».
      addLmsWeeks(
        cycleId,
        { squat: wm?.squat, bench: wm?.bench, dead: wm?.deadlift },
        (weekNumber) =>
          hybridPlDowBySession(
            program.hybrid!,
            cycle?.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3,
            weekNumber,
          ),
        totalWeeks,
        cycle?.meta.period ?? 'цикл',
        'pl-',
      );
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

export async function downloadIcs(filename: string, ics: string): Promise<ApkShareOutcome> {
  const name = filename.toLowerCase().endsWith('.ics') ? filename : filename + '.ics';
  if (isNativeApp()) return saveTextFileApk(name, ics, 'text/calendar;charset=utf-8');
  try {
    // RFC 5545: BOM в календаре ломает парсеры; веб-путь — Blob с отложенным revoke.
    const blob = new Blob([ics.replace(/^\uFEFF/, '')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }, 1000);
    return 'saved';
  } catch {
    return 'failed';
  }
}
