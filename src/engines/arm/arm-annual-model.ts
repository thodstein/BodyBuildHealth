/**
 * arm-annual-model.ts — ARM-R13: годовой таймлайн ARM (блоки/фазы/пики).
 * Детерминированная модель без Date.now; даты считаются от переданного startDate.
 */
import type { ArmGoal } from './arm-types';
import { ruCount, RU_PEAKS } from '../ru-plural';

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
  weekStart: number;
  weekEnd: number;
  weeks: number;
  phase: string;
  focus: string;
  goal?: ArmGoal;
}

export interface ArmAnnualModel {
  totalWeeks: number;
  startDate?: string;
  weeks: ArmAnnualWeek[];
  blocks: ArmAnnualBlock[];
  peaks: Array<{ week: number; priority: 'A' | 'B' | 'C'; name: string; dateIso?: string }>;
  warnings: string[];
  rationale: string[];
}

function parseIsoDate(s?: string): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(dt.getTime()) ? null : dt;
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
  const peaks = (Array.isArray(input.peaks) ? input.peaks : [])
    .filter((p) => p && Number.isFinite(Number(p.week)))
    .map((p) => {
      const week = Math.max(1, Math.min(totalWeeks, Math.round(Number(p.week))));
      // Окно тейпера: A — 3 нед, B — 2, C — 1 (как в существующем WAF-подходе, практика).
      const lead = p.priority === 'A' ? 3 : p.priority === 'B' ? 2 : 1;
      if (week - lead + 1 < 1)
        warnings.push(`Пик «${p.name || week}»: окно тейпера (${lead} нед) выходит за старт плана — усечено.`);
      return {
        week,
        priority: (p.priority || 'B') as 'A' | 'B' | 'C',
        name: p.name || `Старт (нед ${week})`,
        dateIso: input.startDate ? addWeeksIso(input.startDate, week - 1) : undefined,
        lead,
      };
    })
    .sort((a, b) => a.week - b.week || a.priority.localeCompare(b.priority));
  if (input.startDate && !parseIsoDate(input.startDate))
    warnings.push('Дата старта некорректна (нужен YYYY-MM-DD) — даты не рассчитаны.');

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
    blocks.push({
      id: `arm-annual-block-${idx}`,
      title: `Блок ${start}–${end} нед`,
      weekStart: start,
      weekEnd: end,
      weeks: end - start + 1,
      phase: mainPhase,
      focus:
        mainPhase === 'peaking'
          ? 'Пик/старт (тейпер)'
          : mainPhase === 'deload'
            ? 'Восстановление/делод'
            : mainPhase === 'accumulation'
              ? 'База: объём и техника'
              : 'Интенсификация: сила/стол',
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
  return {
    totalWeeks,
    startDate: parseIsoDate(input.startDate) ? input.startDate : undefined,
    weeks,
    blocks,
    peaks,
    warnings,
    rationale,
  };
}
