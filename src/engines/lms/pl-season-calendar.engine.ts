/**
 * pl-season-calendar.engine.ts — календарь сезона по датам стартов (P1-2).
 *
 * Дата старта первична: под каждый старт резервируется канонический тапер
 * (1-4 нед) и неделя соревнований; оставшиеся недели заполняются вторым путём
 * (`synthesizePLPlan` — композиция реальных блоков / дневной синтез). Никаких
 * фиксированных долей года и «первого подходящего цикла».
 *
 * Возвращает единый LMSBuildOutput с провенансом по всем сегментам.
 */
import type { LMSPlanWeek, LMSBuildOutput } from './lms-builder.engine';
import { getPLVolumeLandmarks } from './lms-builder.engine';
import { calcCycleMetrics, type SRExercise } from './lms-metrics.engine';
import { buildPLSynthesizedOutput, synthesizePLPlan } from './pl-synth.engine';
import type { PLSynthInput, PLSynthProvenance, PLSynthResult, PLSynthWeekProvenance } from './pl-synth-types';

export interface PLSeasonCalendarMeet {
  id: string;
  name: string;
  /** Неделя старта от начала сезона (1-based). */
  weeksToStart: number;
  taperWeeks?: number;
  postMeet?: boolean;
  strategy?: 'conservative' | 'balanced' | 'aggressive';
}

export interface PLSeasonCalendarInput extends PLSynthInput {
  meets: PLSeasonCalendarMeet[];
}

export interface PLSeasonCalendarSegment {
  meetId: string;
  meetName: string;
  meetWeek: number;
  startWeek: number;
  endWeek: number;
  trainingWeeks: number;
  taperWeeks: number;
  postMeet: boolean;
  synthesis: PLSynthResult;
  note: string;
}

export interface PLSeasonCalendarResult {
  ok: boolean;
  blocked: boolean;
  reasons: string[];
  warnings: string[];
  segments: PLSeasonCalendarSegment[];
  totalWeeks: number;
  rationale: string;
  output?: LMSBuildOutput;
}

function clampTaper(v: unknown, fallback = 2): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(1, Math.min(4, n)) : fallback;
}

function isInt(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v);
}

function weeksToExercises(weeks: LMSPlanWeek[]): SRExercise[][] {
  return weeks.flatMap((week) =>
    week.days.map((day) =>
      day.exercises.map(
        (ex) =>
          ({
            name: ex.name,
            group: ex.group,
            coef: ex.coef,
            mnosz: ex.mnosz,
            pm: ex.pm,
            sets: ex.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
          }) as SRExercise,
      ),
    ),
  );
}

export function synthesizePLSeasonCalendar(input: PLSeasonCalendarInput): PLSeasonCalendarResult {
  const meets = [...(input.meets ?? [])]
    .filter((m) => m && isInt(m.weeksToStart) && m.weeksToStart >= 1)
    .sort((a, b) => a.weeksToStart - b.weeksToStart || a.id.localeCompare(b.id));
  const base: PLSeasonCalendarResult = {
    ok: false,
    blocked: true,
    reasons: [],
    warnings: [],
    segments: [],
    totalWeeks: 0,
    rationale: '',
  };
  if (meets.length === 0) {
    return { ...base, reasons: ['нет стартов с корректной неделей (weeksToStart ≥ 1)'] };
  }
  const duplicates: string[] = [];
  for (let i = 1; i < meets.length; i++) {
    if (meets[i].weeksToStart === meets[i - 1].weeksToStart) duplicates.push(`${meets[i - 1].id}/${meets[i].id}`);
  }
  if (duplicates.length > 0) {
    return { ...base, reasons: [`два старта на одной неделе: ${duplicates.join(', ')} — календарь не определён`] };
  }
  const maxWeeks = 104;
  if (meets[meets.length - 1].weeksToStart > maxWeeks) {
    return {
      ...base,
      reasons: [`неделя старта ${meets[meets.length - 1].weeksToStart} > ${maxWeeks} — горизонт вне календаря`],
    };
  }

  const segments: PLSeasonCalendarSegment[] = [];
  const reasons: string[] = [];
  const warnings: string[] = [];
  let boundary = 1; // первая свободная неделя сегмента
  let prevPost = false;
  for (const meet of meets) {
    const taperWeeks = clampTaper(meet.taperWeeks, 2);
    const postMeet = meet.postMeet === true;
    const trainingEnd = meet.weeksToStart - 1 - taperWeeks;
    const trainingWeeks = trainingEnd - boundary + 1;
    const segStart = boundary;
    const segEnd = meet.weeksToStart + (postMeet ? 1 : 0);
    if (trainingWeeks < 1) {
      reasons.push(
        `старт «${meet.name}» (нед ${meet.weeksToStart}): после предыдущего старта/тапера (${taperWeeks} нед) не остаётся тренировочных недель (свободно с нед ${boundary})`,
      );
      break;
    }
    const localMeetWeek = trainingWeeks + taperWeeks + 1;
    const segmentBaseInput: PLSynthInput = {
      ...input,
      weeks: trainingWeeks,
      meet: null,
      skippedWeeks: 0,
      mode: input.mode ?? 'auto',
    };
    const synthesis = synthesizePLPlan(segmentBaseInput);
    if (!synthesis.ok) {
      reasons.push(`сегмент к «${meet.name}»: ${synthesis.reasons[0] ?? 'синтез не выполнен'}`);
      break;
    }
    const localInput: PLSynthInput = {
      ...input,
      weeks: trainingWeeks,
      skippedWeeks: 0,
      meet: {
        weeksToStart: localMeetWeek,
        name: meet.name,
        taperWeeks,
        postMeet,
        strategy: meet.strategy ?? 'balanced',
      },
      mode: synthesis.provenance?.mode ?? 'compose',
    };
    // Проверяем, что локальный output действительно даёт нужную длину сегмента
    try {
      const localOut = buildPLSynthesizedOutput(synthesis, localInput);
      const expected = trainingWeeks + taperWeeks + 1 + (postMeet ? 1 : 0);
      if (localOut.weeks.length !== expected) {
        reasons.push(`сегмент к «${meet.name}»: длина ${localOut.weeks.length} ≠ ожидаемой ${expected}`);
        break;
      }
    } catch (err) {
      reasons.push(`сегмент к «${meet.name}»: ${(err as Error)?.message ?? String(err)}`);
      break;
    }
    segments.push({
      meetId: meet.id,
      meetName: meet.name,
      meetWeek: meet.weeksToStart,
      startWeek: segStart,
      endWeek: segEnd,
      trainingWeeks,
      taperWeeks,
      postMeet,
      synthesis,
      note: `нед ${boundary}–${trainingEnd} обучение (${trainingWeeks}) + тапер ${taperWeeks} + старт нед ${meet.weeksToStart}${postMeet ? ' + пост' : ''}`,
    });
    boundary = meet.weeksToStart + 1 + (postMeet ? 1 : 0);
    prevPost = postMeet;
  }
  void prevPost;

  if (reasons.length > 0 || segments.length !== meets.length) {
    return {
      ...base,
      reasons: reasons.length > 0 ? reasons : ['не все старты покрыты календарём'],
      warnings,
      segments,
    };
  }

  // Собираем единый output: сегменты строятся локально и склеиваются с перенумерацией.
  const allWeeks: LMSPlanWeek[] = [];
  const allProvWeeks: PLSynthWeekProvenance[] = [];
  const allBlocks: PLSynthProvenance['blocks'] = [];
  const allSubs: PLSynthProvenance['substitutions'] = [];
  const allWarnings: string[] = [];
  let firstOut: LMSBuildOutput | null = null;
  let weekCursor = 1;
  for (const seg of segments) {
    const { synthesis } = seg;
    const localInput: PLSynthInput = {
      ...input,
      weeks: seg.trainingWeeks,
      skippedWeeks: 0,
      meet: {
        weeksToStart: seg.trainingWeeks + seg.taperWeeks + 1,
        name: seg.meetName,
        taperWeeks: seg.taperWeeks,
        postMeet: seg.postMeet,
        strategy: meets.find((m) => m.id === seg.meetId)?.strategy ?? 'balanced',
      },
      mode: synthesis.provenance?.mode ?? 'compose',
    };
    const out = buildPLSynthesizedOutput(synthesis, localInput);
    if (!firstOut) firstOut = out;
    const prov = out.synthProvenance;
    const segWeeks = out.weeks.map((w, i) => ({ ...w, week: weekCursor + i }));
    allWeeks.push(...segWeeks);
    if (prov) {
      for (const w of prov.weeks) {
        allProvWeeks.push({
          ...w,
          week: w.week + (weekCursor - 1),
          note: `[${seg.meetName}] ${w.note ?? ''}`.trim(),
        });
      }
      for (const b of prov.blocks) {
        allBlocks.push({
          ...b,
          startWeek: b.startWeek + (weekCursor - 1),
          endWeek: b.endWeek + (weekCursor - 1),
          blockId: `${seg.meetId}:${b.blockId}`,
        });
      }
      allSubs.push(...prov.substitutions);
      allWarnings.push(...prov.warnings.map((w) => `[${seg.meetName}] ${w}`));
    }
    weekCursor += segWeeks.length;
  }
  const totalWeeks = allWeeks.length;
  if (!firstOut || totalWeeks === 0) {
    return { ...base, reasons: ['календарь сезона пуст — нет недель'], warnings: allWarnings, segments };
  }
  const cycleMetrics = calcCycleMetrics(weeksToExercises(allWeeks));
  const level = firstOut.template.meta.level;
  const plVolumeLandmarks = getPLVolumeLandmarks(allWeeks, level, 1);
  const provenance: PLSynthProvenance = {
    version: 1,
    mode: allProvWeeks.some((w) => w.kind === 'source-day') ? 'synthesize' : 'compose',
    goal: String(input.goal),
    daysPerWeek: input.daysPerWeek,
    trainingWeeks: segments.reduce((s, x) => s + x.trainingWeeks, 0),
    taperWeeks: segments.reduce((s, x) => s + x.taperWeeks, 0),
    mockMeet: false,
    meetWeek: meets[meets.length - 1].weeksToStart,
    postMeet: meets.some((m) => m.postMeet === true),
    totalWeeks,
    blocks: allBlocks,
    weeks: allProvWeeks,
    substitutions: allSubs.filter((s, i, arr) => arr.findIndex((x) => x.from === s.from && x.to === s.to) === i),
    warnings: [...new Set([...allWarnings, ...input.meets.flatMap(() => [])])],
    minutesEstimate: firstOut.synthProvenance?.minutesEstimate,
  };
  const title = `Сезон: синтез из реальных блоков (${segments.length} старт${segments.length === 1 ? '' : segments.length < 5 ? 'а' : 'ов'})`;
  const meta = {
    ...firstOut.template.meta,
    id: `pl-synth-season:${meets
      .map((m) => m.id)
      .join('+')
      .slice(0, 60)}`,
    title,
    weeks: totalWeeks,
  };
  // План сезона уже в `output.weeks`; шаблон несёт только сводные meta/первую неделю.
  const templateOut: LMSBuildOutput['template'] = {
    meta,
    week1: firstOut.template.week1,
  };
  const rationale = [
    `✅ Календарь сезона: дата старта первична; ${segments.map((s) => `«${s.meetName}» нед ${s.meetWeek}: ${s.note}`).join(' · ')}.`,
    'Каждый сегмент собран вторым путём (реальные блоки/дни каталога) + канонический тапер/старт (appendPLTaperWeeks).',
  ].join(' ');
  const output: LMSBuildOutput = {
    ...firstOut,
    template: templateOut,
    weeks: allWeeks,
    cycleMetrics,
    plVolumeLandmarks,
    progressionRationale: rationale,
    synthProvenance: { ...provenance, warnings: [...new Set([...provenance.warnings, ...allWarnings])] },
  };
  return {
    ok: true,
    blocked: false,
    reasons: [],
    warnings: output.synthProvenance!.warnings,
    segments,
    totalWeeks,
    rationale,
    output,
  };
}
