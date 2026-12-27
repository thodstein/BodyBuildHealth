/**
 * arm-annual-model.ts — ARM-R13: годовой таймлайн ARM (блоки/фазы/пики).
 * Детерминированная модель без Date.now; даты считаются от переданного startDate.
 */
import type { ArmGoal } from './arm-types';
import { ruCount, RU_PEAKS } from '../ru-plural';
import { isIsoDate } from '../../core/local-date';
import { icsProperty } from '../ics-format';

export interface ArmAnnualPeakInput {
  week: number;
  priority?: 'A' | 'B' | 'C';
  name?: string;
}

export interface ArmAnnualWeek {
  week: number;
  phase: 'accumulation' | 'intensification' | 'deload' | 'peaking' | 'recovery';
  dateIso?: string;
  peak?: { priority: 'A' | 'B' | 'C'; name: string } | null;
}

export interface ArmAnnualBlock {
  id: string;
  title: string;
  /** EN-эквивалент title для i18n (RU-дефолт не меняется). */
  titleEn?: string;
  weekStart: number;
  weekEnd: number;
  weeks: number;
  phase: string;
  focus: string;
  /** EN-эквивалент focus для i18n. */
  focusEn?: string;
  goal?: ArmGoal;
}

export interface ArmAnnualModel {
  totalWeeks: number;
  startDate?: string;
  weeks: ArmAnnualWeek[];
  blocks: ArmAnnualBlock[];
  peaks: Array<{ week: number; priority: 'A' | 'B' | 'C'; name: string; dateIso?: string }>;
  warnings: string[];
  /** EN-эквивалент warnings (по индексу) для i18n (RU-дефолт не меняется). */
  warningsEn?: string[];
  rationale: string[];
  /** EN-эквивалент rationale для i18n (RU-дефолт не меняется). */
  rationaleEn?: string[];
}

function parseIsoDate(s?: string): Date | null {
  const iso = String(s ?? '').trim();
  if (!iso || !isIsoDate(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

function addWeeksIso(startIso: string, weeks: number): string | undefined {
  const dt = parseIsoDate(startIso);
  if (!dt) return undefined;
  const d = new Date(dt.getTime() + weeks * 7 * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function buildArmAnnualTimeline(input: {
  weeks: number;
  startDate?: string;
  peaks?: ArmAnnualPeakInput[];
  goal?: ArmGoal;
  deloadEvery?: number;
  blockWeeks?: number;
}): ArmAnnualModel {
  const totalWeeks = Math.max(4, Math.min(52, Math.round(Number(input.weeks) || 12)));
  const deloadEvery = Math.max(3, Math.min(8, Math.round(Number(input.deloadEvery) || 4)));
  const blockWeeks = Math.max(2, Math.min(12, Math.round(Number(input.blockWeeks) || 4)));
  const warnings: string[] = [];
  const warningsEn: string[] = [];
  const peaks = (Array.isArray(input.peaks) ? input.peaks : [])
    .filter((p) => p && Number.isFinite(Number(p.week)))
    .map((p) => {
      const rawWeek = Math.round(Number(p.week));
      const week = Math.max(1, Math.min(totalWeeks, rawWeek));
      if (rawWeek !== week) {
        warnings.push(`Пик «${p.name || rawWeek}»: неделя ${rawWeek} вне 1–${totalWeeks} — приведена к ${week}.`);
        warningsEn.push(`Peak "${p.name || rawWeek}": week ${rawWeek} outside 1–${totalWeeks} — clamped to ${week}.`);
      }
      const rawPriority = String((p as any).priority ?? '')
        .trim()
        .toUpperCase();
      const priority: 'A' | 'B' | 'C' =
        rawPriority === 'A' || rawPriority === 'B' || rawPriority === 'C' ? rawPriority : 'B';
      if (
        (p as any).priority != null &&
        String((p as any).priority).trim() !== '' &&
        !['A', 'B', 'C'].includes(rawPriority)
      ) {
        warnings.push(`Пик «${p.name || week}»: приоритет «${String((p as any).priority)}» не A/B/C — принят B.`);
        warningsEn.push(`Peak "${p.name || week}": priority "${String((p as any).priority)}" is not A/B/C — set to B.`);
      }
      // Окно тейпера: A — 3 нед, B — 2, C — 1 (как в существующем WAF-подходе, практика).
      const lead = priority === 'A' ? 3 : priority === 'B' ? 2 : 1;
      if (week - lead + 1 < 1) {
        warnings.push(`Пик «${p.name || week}»: окно тейпера (${lead} нед) выходит за старт плана — усечено.`);
        warningsEn.push(`Peak "${p.name || week}": taper window (${lead} weeks) crosses the plan start — trimmed.`);
      }
      return {
        week,
        priority,
        name: p.name || `Старт (нед ${week})`,
        dateIso: input.startDate ? addWeeksIso(input.startDate, week - 1) : undefined,
        lead,
      };
    })
    .sort((a, b) => a.week - b.week || a.priority.localeCompare(b.priority));
  if (input.startDate && !parseIsoDate(input.startDate)) {
    warnings.push('Дата старта некорректна (нужен YYYY-MM-DD) — даты не рассчитаны.');
    warningsEn.push('Start date is invalid (YYYY-MM-DD required) — dates were not calculated.');
  }

  const phaseAt = (w: number): ArmAnnualWeek['phase'] => {
    const peak = peaks.find((p) => p.week === w);
    if (peak) return 'peaking';
    const inTaper = peaks.some((p) => w < p.week && w >= Math.max(1, p.week - p.lead + 1));
    if (inTaper) return 'deload';
    if (w === totalWeeks && peaks.length === 0) return 'peaking';
    if (w % deloadEvery === 0) return 'deload';
    if (w <= Math.ceil(totalWeeks * 0.5)) return 'accumulation';
    return 'intensification';
  };

  const weeks: ArmAnnualWeek[] = [];
  for (let w = 1; w <= totalWeeks; w++) {
    const phase = phaseAt(w);
    const peak = peaks.find((p) => p.week === w);
    weeks.push({
      week: w,
      phase,
      dateIso: input.startDate ? addWeeksIso(input.startDate, w - 1) : undefined,
      peak: peak ? { priority: peak.priority, name: peak.name } : null,
    });
  }

  const blocks: ArmAnnualBlock[] = [];
  let start = 1;
  let idx = 1;
  while (start <= totalWeeks) {
    let end = Math.min(totalWeeks, start + blockWeeks - 1);
    // не разрываем неделю пика/тейпера: если пик внутри блока — режем до пика включительно
    const peakIn = peaks.find((p) => p.week >= start && p.week <= end);
    if (peakIn && peakIn.week < end) end = peakIn.week;
    const phases = weeks.slice(start - 1, end).map((x) => x.phase);
    const mainPhase = phases.includes('peaking')
      ? 'peaking'
      : phases.includes('deload') && phases.every((x) => x === 'deload')
        ? 'deload'
        : phases[0];
    const focusRu =
      mainPhase === 'peaking'
        ? 'Пик/старт (тейпер)'
        : mainPhase === 'deload'
          ? 'Восстановление/делод'
          : mainPhase === 'accumulation'
            ? 'База: объём и техника'
            : 'Интенсификация: сила/стол';
    const focusEn =
      mainPhase === 'peaking'
        ? 'Peak/meet (taper)'
        : mainPhase === 'deload'
          ? 'Recovery/deload'
          : mainPhase === 'accumulation'
            ? 'Base: volume and technique'
            : 'Intensification: strength/table';
    blocks.push({
      id: `arm-annual-block-${idx}`,
      title: `Блок ${start}–${end} нед`,
      titleEn: `Block ${start}–${end} wk`,
      weekStart: start,
      weekEnd: end,
      weeks: end - start + 1,
      phase: mainPhase,
      focus: focusRu,
      focusEn,
      goal: input.goal,
    });
    start = end + 1;
    idx++;
  }

  const rationale = [
    `Годовой таймлайн: ${totalWeeks} нед, ${ruCount(peaks.length, RU_PEAKS)}, блоков — ${blocks.length}; делод каждые ${deloadEvery} нед (практика/эвристика).`,
    ...peaks.map(
      (p) =>
        `Пик «${p.name}» — неделя ${p.week}, приоритет ${p.priority}, окно тейпера ${p.lead} нед (практика WAF-подхода).`,
    ),
  ];
  const rationaleEn = [
    `Annual timeline: ${totalWeeks} wk, peaks: ${peaks.length}, blocks: ${blocks.length}; deload every ${deloadEvery} wk (practice/heuristic).`,
    ...peaks.map(
      (p) =>
        `Peak "${p.name}" — week ${p.week}, priority ${p.priority}, taper window ${p.lead} wk (WAF-approach practice).`,
    ),
  ];
  return {
    totalWeeks,
    startDate: parseIsoDate(input.startDate) ? input.startDate : undefined,
    weeks,
    blocks,
    peaks,
    warnings,
    warningsEn,
    rationale,
    rationaleEn,
  };
}

const ANNUAL_PHASE_RU: Record<ArmAnnualWeek['phase'], string> = {
  accumulation: 'база',
  intensification: 'интенсификация',
  deload: 'делод/тейпер',
  peaking: 'пик',
  recovery: 'восстановление',
};

/** CSV-ячейка с защитой от формул Excel/Sheets (= + - @ TAB/CR/LF) и RFC-экранированием. */
function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r\n]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV годового таймлайна ARM: неделя, дата старта недели, фаза, пик (приоритет/название). */
export function buildArmAnnualCsv(model: ArmAnnualModel): string {
  const rows = [['week', 'dateIso', 'phase', 'peakPriority', 'peakName']];
  for (const w of model.weeks || []) {
    rows.push([String(w.week), w.dateIso || '', w.phase, w.peak?.priority || '', w.peak?.name || '']);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}

function icsDate(iso?: string): string | null {
  const dt = parseIsoDate(iso);
  if (!dt) return null;
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function icsNextDate(iso?: string): string | null {
  const dt = parseIsoDate(iso);
  if (!dt) return null;
  const n = new Date(dt.getTime() + 86400000);
  return `${n.getUTCFullYear()}${String(n.getUTCMonth() + 1).padStart(2, '0')}${String(n.getUTCDate()).padStart(2, '0')}`;
}

/**
 * ICS годового таймлайна ARM: all-day события пиков и начала блоков (нужен startDate).
 * Без дат/с датами вне ISO возвращает валидный пустой календарь с комментарием.
 */
export function buildArmAnnualIcs(model: ArmAnnualModel): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//ARM Annual//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  let events = 0;
  for (const p of model.peaks || []) {
    const start = icsDate(p.dateIso);
    const end = icsNextDate(p.dateIso);
    if (!start || !end) continue;
    events++;
    lines.push(
      'BEGIN:VEVENT',
      `UID:arm-annual-peak-${p.week}-${p.priority}@bodybuildhealth`,
      `DTSTAMP:${start}T000000Z`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      icsProperty('SUMMARY', `ARM старт ${p.priority}: ${p.name}`),
      icsProperty(
        'DESCRIPTION',
        `Пик недели ${p.week}, приоритет ${p.priority}. ARM годовой таймлайн (практика/эвристика).`,
      ),
      'END:VEVENT',
    );
  }
  for (const b of model.blocks || []) {
    const wk = (model.weeks || []).find((w) => w.week === b.weekStart);
    const start = icsDate(wk?.dateIso);
    const end = icsNextDate(wk?.dateIso);
    if (!start || !end) continue;
    events++;
    lines.push(
      'BEGIN:VEVENT',
      `UID:arm-annual-block-${b.weekStart}-${b.weekEnd}@bodybuildhealth`,
      `DTSTAMP:${start}T000000Z`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      icsProperty(
        'SUMMARY',
        `ARM блок ${b.weekStart}–${b.weekEnd} нед: ${ANNUAL_PHASE_RU[b.phase as ArmAnnualWeek['phase']] || b.phase}`,
      ),
      icsProperty('DESCRIPTION', `${b.focus}. Фокус блока; план — практика/эвристика приложения.`),
      'END:VEVENT',
    );
  }
  if (!events) {
    lines.push(
      icsProperty('X-WR-CALNAME', 'ARM годовой план'),
      icsProperty('COMMENT', 'Даты не рассчитаны — укажите дату старта (YYYY-MM-DD).'),
    );
  } else {
    lines.push(icsProperty('X-WR-CALNAME', 'ARM годовой план'));
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
