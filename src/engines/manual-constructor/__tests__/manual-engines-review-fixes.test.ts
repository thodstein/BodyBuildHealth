/**
 * Регрессии по ревью движков ручного конструктора:
 * - applyAutoregToManualProgram: делод ставит phase/deload/deloadApplied и идемпотентен;
 * - bulkProgressWeeks: %1RM/bodyweight-сеты прогрессируются без выдуманных кг;
 * - экспорт PL с sourceCycleId не подменяет недели LMS-цикла устаревшим customWeeks-скелетом.
 */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { applyAutoregToManualProgram } from '../manual-autoreg.engine';
import { bulkProgressWeeks } from '../manual-progression.engine';
import { buildProgramCsv, buildProgramPrintHtmlFile, buildProgramXlsx } from '../manual-export-pro.engine';
import { createBlank } from '../../user-program/program-store';
import type { AutoRegOutput } from '../../pro/autoregulation-pro.engine';
import type { UserBlock, UserProgram, UserSet } from '../../user-program/user-program.types';

function singleBlockProgram(sets: UserSet[], block: Partial<UserBlock> = {}): UserProgram {
  const program = createBlank('bb');
  program.meta.weeks = 1;
  program.meta.daysPerWeek = 1;
  program.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 's1',
          name: 'День 1',
          focus: 'chest',
          blocks: [
            {
              id: 'b1',
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets,
              ...block,
            },
          ],
        },
      ],
    },
  ];
  return program;
}

describe('applyAutoregToManualProgram — делод идемпотентен и ставит все флаги', () => {
  const autoreg: AutoRegOutput = {
    topSetPctMultiplier: 0.9,
    volumeMultiplier: 0.7,
    rirShift: 1,
    deload: true,
    decisions: ['ACWR dangerous'],
  };

  it('первый вызов режет подходы/вес и ставит phase/deload/deloadApplied, второй — no-op', () => {
    const program = singleBlockProgram(Array.from({ length: 4 }, () => ({ reps: 8, rir: 2, weight: 100 })));

    const once = applyAutoregToManualProgram(program, 1, 1, autoreg);
    const week = once.bb!.weeks[0];
    expect(week).toMatchObject({ phase: 'deload', deload: true, deloadApplied: true });
    expect(week.sessions[0].blocks[0].sets).toHaveLength(3);
    expect(week.sessions[0].blocks[0].sets.map((set) => set.weight)).toEqual([90, 90, 90]);
    expect(week.sessions[0].blocks[0].sets.map((set) => set.rir)).toEqual([3, 3, 3]);
    expect(week.note).toContain('Deload по ACWR/усталости');

    const twice = applyAutoregToManualProgram(once, 1, 1, autoreg);
    expect(twice.bb!.weeks).toEqual(once.bb!.weeks);
    expect(twice.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);
    expect(twice.bb!.weeks[0].sessions[0].blocks[0].sets[0].weight).toBe(90);
    expect(twice.bb!.weeks[0].sessions[0].blocks[0].comment).not.toContain('Deload · ⭐ Deload');
  });

  it('уже делод-неделя (deloadApplied/phase/deload) пропускается даже без повторного протокола', () => {
    const program = singleBlockProgram([{ reps: 8, rir: 2, weight: 100 }]);
    program.bb!.weeks[0] = {
      ...program.bb!.weeks[0],
      phase: 'deload',
      deload: true,
      deloadApplied: true,
    };

    const out = applyAutoregToManualProgram(program, 1, 1, autoreg);
    expect(out.bb!.weeks[0].sessions[0].blocks[0].sets).toEqual([{ reps: 8, rir: 2, weight: 100 }]);
    expect(out.bb!.weeks[0].note).toBeUndefined();
  });
});

describe('bulkProgressWeeks — %1RM и bodyweight-сеты не пропускаются', () => {
  it('PL %1RM: double_progression растит повторы, pct остаётся, кг не выдумываются', () => {
    const program = singleBlockProgram([{ pctOf1RM: 0.8, reps: 5, rir: 2 }]);
    const res = bulkProgressWeeks(program, 1, 1, { strategy: 'double_progression', totalWeeks: 4 });

    expect(res.changedBlocks).toBe(1);
    const set = res.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(set.reps).toBe(6);
    expect(set.rir).toBe(1);
    expect(set.pctOf1RM).toBe(0.8);
    expect(set.weight ?? 0).toBe(0);
  });

  it('PL %1RM: linear прогрессирует pctOf1RM без кг', () => {
    const program = singleBlockProgram([{ pctOf1RM: 0.8, reps: 5, rir: 2 }]);
    const res = bulkProgressWeeks(program, 1, 1, { strategy: 'linear', totalWeeks: 4 });

    expect(res.changedBlocks).toBe(1);
    const set = res.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(set.pctOf1RM).toBeGreaterThan(0.8);
    expect(set.rir).toBe(1);
    expect(set.weight ?? 0).toBe(0);
  });

  it('смешанный блок: кг-сет и %1RM-сет прогрессируются независимо', () => {
    const program = singleBlockProgram([
      { reps: 8, rir: 2, weight: 100 },
      { pctOf1RM: 0.8, reps: 5, rir: 2 },
    ]);
    const res = bulkProgressWeeks(program, 1, 1, { strategy: 'linear', totalWeeks: 4 });
    const [kgSet, pctSet] = res.program.bb!.weeks[0].sessions[0].blocks[0].sets;

    expect(kgSet.weight).toBeGreaterThan(100);
    expect(kgSet.reps).toBe(8);
    expect(pctSet.pctOf1RM).toBeGreaterThan(0.8);
    expect(pctSet.weight ?? 0).toBe(0);
    expect(res.changedBlocks).toBe(1);
  });

  it('bodyweight-сет (weight 0): растут повторы/RIR, кг не выдумываются', () => {
    const program = singleBlockProgram([{ reps: 10, rir: 2, weight: 0 }]);
    const res = bulkProgressWeeks(program, 1, 1, { strategy: 'double_progression', totalWeeks: 4 });
    const set = res.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];

    expect(set.weight).toBe(0);
    expect(set.reps).toBe(11);
    expect(set.rir).toBe(1);
    expect(res.changedBlocks).toBe(1);
  });

  it('bodyweight у капа повторов: не получает выдуманный вес и не откатывает повторы', () => {
    const program = singleBlockProgram([{ reps: 12, rir: 2, weight: 0 }]);
    const res = bulkProgressWeeks(program, 1, 1, { strategy: 'double_progression', totalWeeks: 4 });
    const set = res.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];

    expect(set.weight).toBe(0);
    expect(set.reps).toBe(12);
  });
});

function lmsPlProgramWithStaleSkeleton(): UserProgram {
  const program = createBlank('pl');
  program.meta.id = 'pl_lms_stale';
  program.meta.title = 'ПЛ LMS + скелет';
  program.meta.weeks = 12;
  program.pl = {
    ...program.pl!,
    sourceCycleId: 'cycle-01',
    schedule: [
      { sessionIdx: 0, dayOfWeek: 0 },
      { sessionIdx: 1, dayOfWeek: 2 },
      { sessionIdx: 2, dayOfWeek: 4 },
    ],
    workMax: { squat: 150, bench: 100, dead: 180 },
    customWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'SKELETON DAY',
            exercises: [
              {
                name: 'SKELETON EXERCISE',
                lift: 'squat',
                muscle: 'legs',
                sets: [{ pct: 0.5, reps: 10, sets: 1, rir: 4 }],
              },
            ],
          },
        ],
      },
    ],
  };
  return program;
}

function customPlProgram(): UserProgram {
  const program = createBlank('pl');
  program.meta.id = 'pl_custom_ok';
  program.meta.title = 'ПЛ custom';
  program.meta.weeks = 1;
  program.pl = {
    ...program.pl!,
    sourceCycleId: null,
    customWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'Свой день',
            exercises: [
              {
                name: 'СВОЙ ПРИСЕД',
                lift: 'squat',
                muscle: 'legs',
                sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
              },
            ],
          },
        ],
      },
    ],
  };
  return program;
}

describe('manual-export-pro — PL с sourceCycleId берёт недели LMS-цикла', () => {
  it('CSV/XLSX/HTML: LMS-недели вместо устаревшего customWeeks-скелета', () => {
    const program = lmsPlProgramWithStaleSkeleton();

    const csv = buildProgramCsv(program);
    expect(csv).not.toContain('SKELETON');
    expect(csv).toContain('Присед');
    expect(csv).toMatch(/^2,/m);

    const html = buildProgramPrintHtmlFile(program);
    expect(html).not.toContain('SKELETON');
    expect(html).toContain('Неделя 2');
    expect(html).toContain('Присед');

    const wb = XLSX.read(buildProgramXlsx(program), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['Программа'], { header: 1 }) as Array<Array<string | number>>;
    const flat = rows.map((row) => row.join('|')).join('\n');
    expect(flat).not.toContain('SKELETON');
    expect(rows.some((row) => row[0] === 2)).toBe(true);
    expect(flat).toContain('Присед');
  });

  it('кастомная PL без sourceCycleId экспортируется из customWeeks как раньше', () => {
    const program = customPlProgram();

    const csv = buildProgramCsv(program);
    expect(csv).toContain('СВОЙ ПРИСЕД');
    expect(csv).toContain('1,accumulation');

    const html = buildProgramPrintHtmlFile(program);
    expect(html).toContain('Неделя 1');
    expect(html).toContain('СВОЙ ПРИСЕД');

    const wb = XLSX.read(buildProgramXlsx(program), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['Программа'], { header: 1 }) as Array<Array<string | number>>;
    expect(rows.map((row) => row.join('|')).join('\n')).toContain('СВОЙ ПРИСЕД');
  });
});
