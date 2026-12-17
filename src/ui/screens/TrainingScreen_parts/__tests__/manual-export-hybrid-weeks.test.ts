/**
 * manual-export-hybrid-weeks.test.ts — hybrid-экспорт (powerbuilder):
 * форма (2) (`bbWeeks` + `plRef.sourceCycleId`) объединяет ББ- и ПЛ-дни цикла
 * в CSV/XLSX/HTML; embedded-гибрид (`plInBbWeeks`/старый focus-признак) не
 * разворачивает цикл повторно.
 */
import { describe, expect, it } from 'vitest';
import {
  buildProgramCsv,
  buildProgramJsonForCoach,
  buildProgramPrintHtmlFile,
  buildProgramQrPayload,
  buildProgramXlsx,
} from '../../../../engines/manual-constructor/manual-export-pro.engine';
import { expandCycleWeeks } from '../../../../engines/lms/lms-to-pl';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { HybridProgramBody, UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';
import { parseProgramCsv, parseProgramXlsx } from '../manual-import';

function meta(overrides: Partial<UserProgram['meta']> = {}): UserProgram['meta'] {
  return {
    id: 'hybrid_export',
    title: 'Гибрид',
    author: '',
    goal: 'powerbuilding',
    level: 'intermediate',
    daysPerWeek: 4,
    weeks: 2,
    direction: 'hybrid',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    source: 'custom',
    ...overrides,
  };
}

function bbWeek(week: number, exerciseName: string, name: string): UserWeek {
  return {
    week,
    phase: week === 1 ? 'accumulation' : 'intensification',
    deload: false,
    ...(week === 1 ? { note: 'ББ-неделя 1' } : {}),
    sessions: [
      {
        id: `bb_w${week}`,
        name,
        focus: week === 1 ? 'chest' : 'back',
        dayOfWeek: 0,
        blocks: [
          {
            id: `bb_w${week}_b1`,
            type: 'compound',
            role: 'primary',
            exerciseName,
            muscle: week === 1 ? 'chest' : 'back',
            sets: [{ reps: 8, rir: 2, weight: week === 1 ? 100 : 80 }],
          },
        ],
      },
    ],
  };
}

function hybridProgram(overrides: Partial<HybridProgramBody> = {}): UserProgram {
  return {
    meta: meta(),
    hybrid: {
      direction: 'hybrid',
      plRef: { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] },
      bbWeeks: [bbWeek(1, 'Жим штанги лёжа', 'ББ: Жим'), bbWeek(2, 'Тяга штанги в наклоне', 'ББ: Тяга')],
      notes: '',
      workMax: { squat: 150, bench: 100, deadlift: 180 },
      level: 'intermediate',
      weeksOverride: 2,
      plInBbWeeks: false,
      ...overrides,
    },
  };
}

function embeddedHybridProgram(flag: boolean | undefined): UserProgram {
  return hybridProgram({
    weeksOverride: 1,
    plInBbWeeks: flag,
    bbWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 'emb_w1',
            name: 'Тяжёлый день',
            focus: 'squat',
            dayOfWeek: 0,
            blocks: [
              {
                id: 'emb_w1_b1',
                type: 'compound',
                role: 'primary',
                exerciseName: 'Приседания со штангой',
                muscle: 'quads',
                sets: [{ reps: 5, rir: 2, weight: 120 }],
              },
            ],
          },
        ],
      },
    ],
  });
}

describe('hybrid форма (2): bbWeeks + LMS-цикл в CSV/XLSX/HTML', () => {
  it('CSV/HTML содержат и ББ-дни, и упражнения цикла; XLSX импортируется с теми же неделями/сессиями', () => {
    const program = hybridProgram();
    const cycle = getCycleById('cycle-01');
    expect(cycle).toBeTruthy();
    const cycleExercise = expandCycleWeeks(cycle!)[0][0].exercises[0].name;

    const csv = buildProgramCsv(program);
    expect(csv.trim().split('\n').length).toBeGreaterThan(1);
    expect(csv).toContain('Жим штанги лёжа');
    expect(csv).toContain('Тяга штанги в наклоне');
    expect(csv).toContain(cycleExercise);
    expect(csv).toContain('Становая тяга');

    const parsedCsv = parseProgramCsv(csv);
    expect(parsedCsv.ok, parsedCsv.ok ? '' : parsedCsv.error).toBe(true);
    if (!parsedCsv.ok) return;
    const csvWeeks = parsedCsv.program.bb!.weeks;
    expect(csvWeeks.map((w) => w.week)).toEqual([1, 2]);
    // 1 ББ-сессия + 3 ПЛ-сессии цикла на неделю, без задвоения цикла.
    expect(csvWeeks.map((w) => w.sessions.length)).toEqual([4, 4]);
    expect(csvWeeks[0].sessions[0].name).toBe('ББ: Жим');
    expect(csvWeeks[0].sessions[0].blocks.map((b) => b.exerciseName)).toContain('Жим штанги лёжа');
    const cycleSessionNames = csvWeeks[0].sessions.slice(1).map((s) => s.blocks[0].exerciseName);
    expect(cycleSessionNames).toHaveLength(3);
    expect(cycleSessionNames).toContain(cycleExercise);
    // Фаза/делод недели из цикла, note — из bb (уходит в «Заметку недели»).
    expect(csvWeeks[0].note).toBe('ББ-неделя 1');

    const raw = buildProgramXlsx(program);
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const parsedXlsx = parseProgramXlsx(bytes);
    expect(parsedXlsx.ok, parsedXlsx.ok ? '' : parsedXlsx.error).toBe(true);
    if (!parsedXlsx.ok) return;
    const xlsxWeeks = parsedXlsx.program.bb!.weeks;
    expect(xlsxWeeks.map((w) => w.week)).toEqual([1, 2]);
    expect(xlsxWeeks.map((w) => w.sessions.length)).toEqual([4, 4]);
    expect(xlsxWeeks.map((w) => w.sessions.map((s) => s.name))).toEqual(
      csvWeeks.map((w) => w.sessions.map((s) => s.name)),
    );
    expect(xlsxWeeks[0].sessions[0].blocks.map((b) => b.exerciseName)).toContain('Жим штанги лёжа');
    expect(xlsxWeeks[0].sessions.slice(1).map((s) => s.blocks[0].exerciseName)).toContain(cycleExercise);

    const html = buildProgramPrintHtmlFile(program);
    expect(html).toContain('Жим штанги лёжа');
    expect(html).toContain(cycleExercise);
    expect(html).toContain('Неделя 2');

    expect(JSON.parse(buildProgramQrPayload(program)).weeks).toBe(2);
  });

  it('opts.week фильтрует merged-недели и перенумеровывает выбранную неделю в 1', () => {
    const program = hybridProgram();
    const cycle = getCycleById('cycle-01')!;
    const cycleExercise = expandCycleWeeks(cycle)[0][0].exercises[0].name;

    const csv = buildProgramCsv(program, { week: 2 });
    expect(csv).toContain('Тяга штанги в наклоне');
    expect(csv).not.toContain('Жим штанги лёжа');
    expect(csv).toContain(cycleExercise);

    const parsed = parseProgramCsv(csv);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.bb!.weeks).toHaveLength(1);
    expect(parsed.program.bb!.weeks[0].week).toBe(1);
    expect(parsed.program.bb!.weeks[0].sessions).toHaveLength(4);
    expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Тяга штанги в наклоне');
  });

  it('embedded-гибрид (plInBbWeeks: true) не добавляет ПЛ-цикл повторно', () => {
    const program = embeddedHybridProgram(true);
    const csv = buildProgramCsv(program);
    expect(csv).toContain('Приседания со штангой');
    expect(csv).not.toContain('Становая тяга');
    expect(csv).not.toContain('Присед на груди');
    expect(csv).not.toContain('Жим лежа');

    const parsed = parseProgramCsv(csv);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.bb!.weeks).toHaveLength(1);
    expect(parsed.program.bb!.weeks[0].sessions).toHaveLength(1);
  });

  it('старый embedded-гибрид без флага определяется по focus «squat» и тоже не дублирует цикл', () => {
    const program = embeddedHybridProgram(undefined);
    const csv = buildProgramCsv(program);
    expect(csv).toContain('Приседания со штангой');
    expect(csv).not.toContain('Становая тяга');
    expect(csv).not.toContain('Присед на груди');
    expect(csv).not.toContain('Жим лежа');

    const parsed = parseProgramCsv(csv);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.bb!.weeks[0].sessions).toHaveLength(1);
  });

  it('merged-неделя переносит deloadApplied/taperApplied из bb-недели', () => {
    const program = hybridProgram();
    program.hybrid!.bbWeeks[0] = {
      ...program.hybrid!.bbWeeks[0],
      deloadApplied: true,
      taperApplied: true,
    };

    const csv = buildProgramCsv(program);
    expect(csv.split('\n')[0]).toContain('Делод применён');
    const parsedCsv = parseProgramCsv(csv);
    expect(parsedCsv.ok, parsedCsv.ok ? '' : parsedCsv.error).toBe(true);
    if (!parsedCsv.ok) return;
    expect(parsedCsv.program.bb!.weeks[0].deloadApplied).toBe(true);
    expect(parsedCsv.program.bb!.weeks[1].deloadApplied).toBeUndefined();

    const raw = buildProgramXlsx(program);
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const parsedXlsx = parseProgramXlsx(bytes);
    expect(parsedXlsx.ok, parsedXlsx.ok ? '' : parsedXlsx.error).toBe(true);
    if (!parsedXlsx.ok) return;
    expect(parsedXlsx.program.bb!.weeks[0].deloadApplied).toBe(true);
    expect(parsedXlsx.program.bb!.weeks[1].deloadApplied).toBeUndefined();

    // taperApplied не имеет колонки CSV/XLSX, но merged-неделя в JSON тренеру его сохраняет.
    const json = JSON.parse(buildProgramJsonForCoach(program));
    expect(json.weeks[0].deloadApplied).toBe(true);
    expect(json.weeks[0].taperApplied).toBe(true);
    expect(json.weeks[1].taperApplied).toBeUndefined();
  });

  it('пустой createBlank("hybrid") разворачивает LMS-цикл, а не отдаёт пустой CSV', () => {
    const blank = createBlank('hybrid');
    const csv = buildProgramCsv(blank);
    expect(csv.trim().split('\n').length).toBeGreaterThan(1);
    expect(csv).toContain('Присед');
  });
});
