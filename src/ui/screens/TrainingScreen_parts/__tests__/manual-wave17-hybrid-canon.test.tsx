/**
 * manual-wave17-hybrid-canon.test.tsx — единый available-канон числа недель
 * для hybrid формы 2 и PL LMS во всех потребителях ручного планировщика:
 * export-pro (`hybridMergedUserWeeks`/JSON/HTML/QR), объём (`analyzeManualVolume`),
 * счётчики (`programCounts`) и «Что дальше?» (`buildEditorGuide`).
 *
 * Синтетический цикл: 4-недельная раскладка bulgarian с meta.weeks=8
 * (у всех 141 реальных циклов каталога meta.weeks === available, поэтому
 * расхождение видно только на синтетике). Явный weeksOverride не клампится
 * к раскладке (общий потолок 1..52 остаётся).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import type { SRCycleTemplate } from '../../../../data/lms-cycles/lms-types';
import { cloneCycleTemplate } from '../../../../data/lms-cycles/lms-cycle-clone';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import {
  buildProgramJsonForCoach,
  buildProgramPrintHtmlFile,
  buildProgramQrPayload,
} from '../../../../engines/manual-constructor/manual-export-pro.engine';
import { analyzeManualVolume } from '../../../../engines/manual-constructor/manual-volume.engine';
import { programCounts } from '../program-counts';
import { buildEditorGuide } from '../ProgramEditorView';
import { buildProgramIcs } from '../ManualExport';

const cycleOverrides = vi.hoisted(() => new Map<string, SRCycleTemplate>());

vi.mock('../../../../data/lms-cycles/lms-cycle-index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../data/lms-cycles/lms-cycle-index')>();
  return {
    ...actual,
    getCycleById: (id: string) => cycleOverrides.get(id) ?? actual.getCycleById(id),
  };
});

afterEach(() => {
  cycleOverrides.clear();
});

/** 4-недельная раскладка с meta.weeks=8 и 6 тренировками/нед. */
function synthetic8x4Cycle(): SRCycleTemplate {
  const base = getCycleById('bulgarian');
  expect(base, 'нужен 4-недельный цикл bulgarian').toBeTruthy();
  expect(base!.weeks).toHaveLength(4);
  expect(base!.meta.sessionsPerWeek).toBe(6);
  const cycle = cloneCycleTemplate(base!);
  cycle.meta.id = 'test-wave17-8x4';
  cycle.meta.weeks = 8;
  cycleOverrides.set(cycle.meta.id, cycle);
  return cycle;
}

function hybridProgram(cycleId: string, weeksOverride?: number): UserProgram {
  const program = createBlank('hybrid');
  program.meta.id = `hybrid-canon-${weeksOverride ?? 'auto'}`;
  program.meta.title = 'Гибрид канон';
  program.meta.weeks = 8;
  program.hybrid!.plRef = { sourceCycleId: cycleId, sessionIndices: [0, 1, 2] };
  program.hybrid!.bbWeeks = [];
  program.hybrid!.workMax = { squat: 120, bench: 100, deadlift: 140 };
  if (weeksOverride === undefined) delete (program.hybrid as { weeksOverride?: number }).weeksOverride;
  else program.hybrid!.weeksOverride = weeksOverride;
  return program;
}

function plLmsProgram(cycleId: string): UserProgram {
  const program = createBlank('pl');
  program.meta.id = 'pl-canon';
  program.meta.title = 'ПЛ LMS канон';
  program.meta.weeks = 8;
  program.pl!.sourceCycleId = cycleId;
  program.pl!.customWeeks = [];
  program.pl!.workMax = { squat: 150, bench: 100, dead: 180 };
  program.pl!.schedule = [
    { sessionIdx: 0, dayOfWeek: 0 },
    { sessionIdx: 1, dayOfWeek: 2 },
    { sessionIdx: 2, dayOfWeek: 4 },
  ];
  return program;
}

function jsonWeekNumbers(program: UserProgram): number[] {
  const payload = JSON.parse(buildProgramJsonForCoach(program, 'intermediate')) as {
    weeks: Array<{ week: number }>;
  };
  return payload.weeks.map((w) => w.week);
}

function htmlWeekNumbers(program: UserProgram): number[] {
  const html = buildProgramPrintHtmlFile(program, 'intermediate');
  return Array.from(html.matchAll(/<strong>Неделя (\d+)<\/strong>/g), (m) => Number(m[1]));
}

function icsWeekNumbers(program: UserProgram): number[] {
  // unfold переносов строк iCalendar, чтобы SUMMARY события был одной строкой
  const ics = buildProgramIcs(program, undefined, { startHour: 18, durationMin: 60 }).replace(/\r?\n[ \t]/g, '');
  return Array.from(new Set(Array.from(ics.matchAll(/SUMMARY:Нед (\d+) ·/g), (m) => Number(m[1])))).sort(
    (a, b) => a - b,
  );
}

describe('manual-wave17: available-канон недель hybrid/PL LMS', () => {
  it('hybrid форма 2 без weeksOverride: 4 недели раскладки (не 8 по meta.weeks) в экспорте/объёме/счётчиках/гиде', () => {
    const cycle = synthetic8x4Cycle();
    const program = hybridProgram(cycle.meta.id);

    expect(jsonWeekNumbers(program)).toEqual([1, 2, 3, 4]);
    expect(htmlWeekNumbers(program)).toEqual([1, 2, 3, 4]);
    expect(JSON.parse(buildProgramQrPayload(program)).weeks).toBe(4);

    // analyzeManualVolume для hybrid формы 2 разворачивает ПЛ-недели цикла.
    const volume = analyzeManualVolume(program, 'intermediate');
    expect(volume.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4]);

    expect(programCounts(program)).toEqual({ weeks: 4, sessions: 6 * 4 });
    const guide = buildEditorGuide(program);
    expect(guide.weeks).toBe(4);
    expect(guide.sessions).toBe(6 * 4);
  });

  it('hybrid форма 2 с weeksOverride: 6 — override не клампится к 4-недельной раскладке', () => {
    const cycle = synthetic8x4Cycle();
    const program = hybridProgram(cycle.meta.id, 6);

    expect(jsonWeekNumbers(program)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(htmlWeekNumbers(program)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(JSON.parse(buildProgramQrPayload(program)).weeks).toBe(6);

    const volume = analyzeManualVolume(program, 'intermediate');
    expect(volume.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);

    expect(programCounts(program)).toEqual({ weeks: 6, sessions: 6 * 6 });
    const guide = buildEditorGuide(program);
    expect(guide.weeks).toBe(6);
    expect(guide.sessions).toBe(6 * 6);
  });

  it('PL LMS с meta.weeks: 8 и раскладкой 4 недели: экспорт/счётчики/гид — 4 недели', () => {
    const cycle = synthetic8x4Cycle();
    const program = plLmsProgram(cycle.meta.id);

    expect(jsonWeekNumbers(program)).toEqual([1, 2, 3, 4]);
    expect(htmlWeekNumbers(program)).toEqual([1, 2, 3, 4]);

    expect(programCounts(program)).toEqual({ weeks: 4, sessions: 6 * 4 });
    const guide = buildEditorGuide(program);
    expect(guide.weeks).toBe(4);
    expect(guide.sessions).toBe(6 * 4);
    // ICS LMS: та же fallback-ветка, что PDF/таблица/CSV — 4 недели, без «Нед 5».
    expect(icsWeekNumbers(program)).toEqual([1, 2, 3, 4]);
  });

  it('ICS: hybrid без override — 4 недели; с weeksOverride=6 — 6 недель (override не клампится)', () => {
    const cycle = synthetic8x4Cycle();
    expect(icsWeekNumbers(hybridProgram(cycle.meta.id))).toEqual([1, 2, 3, 4]);
    expect(icsWeekNumbers(hybridProgram(cycle.meta.id, 6))).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
