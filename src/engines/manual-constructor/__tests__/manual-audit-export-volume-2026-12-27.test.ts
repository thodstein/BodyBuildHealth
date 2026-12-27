/**
 * manual-audit-export-volume-2026-12-27.test.ts — регрессии аудита ручного планировщика:
 *  1) HTML-экспорт экранирует w.week и meta.cycleLength (XSS);
 *  2) CSV/XLSX round-trip при %1RM=0 и скорости=0: пустые ячейки, 0 = «не задано»;
 *  3) JSON тренеру и сводка объёма не пустые для custom-ПЛ и ПЛ LMS;
 *  4) HTML-печать не выводит 0%/0м/с/@0% для незаданных метрик и не падает на undefined;
 *  5) hybrid.weeksOverride=0/NaN/отрицательный — fallback как без override (round, clamp 1..52).
 */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildProgramCsv,
  buildProgramJsonForCoach,
  buildProgramPrintHtmlFile,
  buildProgramXlsx,
} from '../manual-export-pro.engine';
import { analyzeManualVolume } from '../manual-volume.engine';
import { createBlank } from '../../user-program/program-store';
import { parseProgramCsv, parseProgramXlsx } from '../../../ui/screens/TrainingScreen_parts/manual-import';
import type { CycleLength, UserProgram, UserWeek } from '../../user-program/user-program.types';

function simpleBbProgram(): UserProgram {
  const program = createBlank('bb');
  program.meta.id = 'audit-html';
  program.meta.title = 'Проверка HTML';
  program.meta.level = 'intermediate';
  program.meta.daysPerWeek = 1;
  program.meta.weeks = 1;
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
              role: 'primary',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              sets: [{ reps: 8, rir: 2, weight: 100 }],
            },
          ],
        },
      ],
    },
  ];
  return program;
}

function zeroMetricsBbProgram(): UserProgram {
  const program = simpleBbProgram();
  program.meta.id = 'audit-zero-metrics';
  program.meta.title = 'Нулевые %1RM и скорость';
  program.bb!.weeks[0].sessions[0].blocks[0].sets = [
    { reps: 8, rir: 2, weight: 100, pctOf1RM: 0, velocityMs: 0 },
    { reps: 6, rir: 1, weight: 110 },
  ];
  return program;
}

function csvRow(cells: { pct?: string; velocity?: string }): string {
  const values = [
    '1',
    'accumulation',
    'День 1',
    'Жим лёжа',
    'chest',
    '1',
    '8',
    '2',
    '100',
    cells.pct ?? '',
    cells.velocity ?? '',
    '',
    '',
    '',
    '',
    '',
  ];
  return values.join(',');
}

const LEGACY_HEADER =
  'Неделя,Фаза,День,Упражнение,Группа,Сеты,Повт,RIR,кг,%1RM,Скорость м/с,Темп,Отдых с,Суперсет,Техника,Комментарий';

describe('HTML-экспорт: экранирование w.week и meta.cycleLength', () => {
  it('сырые <img из недели и длины цикла не попадают в разметку', () => {
    const program = simpleBbProgram();
    program.meta.cycleLength = '<img src=x onerror=alert(1)>' as unknown as CycleLength;
    program.bb!.weeks[0].week = '<img src=w onerror=alert(2)>' as unknown as number;

    const html = buildProgramPrintHtmlFile(program);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;img src=w onerror=alert(2)&gt;');
  });
});

describe('CSV/XLSX: %1RM=0 и скорость=0 — «не задано», round-trip не ломается', () => {
  it('CSV: экспорт пишет пустые ячейки, импорт возвращает подходы без 0', () => {
    const csv = buildProgramCsv(zeroMetricsBbProgram());
    const [header, firstRow] = csv.split('\n');
    const headers = header.split(',');
    const cells = firstRow.split(',');
    const pctCol = headers.indexOf('%1RM');
    const velocityCol = headers.indexOf('Скорость м/с');
    expect(pctCol).toBeGreaterThanOrEqual(0);
    expect(velocityCol).toBeGreaterThanOrEqual(0);
    expect(cells[pctCol]).toBe('');
    expect(cells[velocityCol]).toBe('');

    const parsed = parseProgramCsv(csv, { title: 'Нули CSV' });
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    const sets = parsed.program.bb!.weeks[0].sessions[0].blocks[0].sets;
    expect(sets).toHaveLength(2);
    expect(sets[0].pctOf1RM).toBeUndefined();
    expect(sets[0].velocityMs).toBeUndefined();
    expect('pctOf1RM' in sets[0]).toBe(false);
    expect('velocityMs' in sets[0]).toBe(false);
  });

  it('XLSX: колонки %1RM и скорости пустые, импорт без ошибок', () => {
    const raw = buildProgramXlsx(zeroMetricsBbProgram(), 'intermediate');
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const wb = XLSX.read(bytes, { type: 'array' });
    const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Программа'], {
      header: 1,
      raw: true,
      defval: null,
    });
    const headers = (sheetRows[0] as unknown[]).map((cell) => String(cell ?? ''));
    const pctCol = headers.indexOf('%1RM');
    const velocityCol = headers.indexOf('м/с');
    expect(pctCol).toBeGreaterThanOrEqual(0);
    expect(velocityCol).toBeGreaterThanOrEqual(0);
    const dataRow = (sheetRows[1] ?? []) as unknown[];
    expect(dataRow[pctCol] ?? '').toBe('');
    expect(dataRow[velocityCol] ?? '').toBe('');

    const parsed = parseProgramXlsx(bytes, { title: 'Нули XLSX' });
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    const sets = parsed.program.bb!.weeks[0].sessions[0].blocks[0].sets;
    expect(sets[0].pctOf1RM).toBeUndefined();
    expect(sets[0].velocityMs).toBeUndefined();
    expect('pctOf1RM' in sets[0]).toBe(false);
    expect('velocityMs' in sets[0]).toBe(false);
  });

  it('импорт: литеральные 0 у %1RM/скорости — «не задано», отрицательные и вне диапазона — ошибка', () => {
    const zero = parseProgramCsv([LEGACY_HEADER, csvRow({ pct: '0', velocity: '0' })].join('\n'));
    expect(zero.ok, zero.ok ? '' : zero.error).toBe(true);
    if (zero.ok) {
      const set = zero.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
      expect(set.pctOf1RM).toBeUndefined();
      expect(set.velocityMs).toBeUndefined();
      expect('pctOf1RM' in set).toBe(false);
      expect('velocityMs' in set).toBe(false);
    }

    for (const [pct, velocity] of [
      ['-5', '0'],
      ['160', '0'],
      ['75', '-1'],
      ['75', '11'],
    ] as const) {
      const bad = parseProgramCsv([LEGACY_HEADER, csvRow({ pct, velocity })].join('\n'));
      expect(bad.ok, `pct=${pct} velocity=${velocity}`).toBe(false);
    }
  });
});

function customPlTwoWeeks(): UserProgram {
  const program = createBlank('pl');
  program.meta.id = 'audit-pl-custom';
  program.meta.title = 'ПЛ custom 2 недели';
  program.meta.weeks = 2;
  program.pl!.sourceCycleId = null;
  program.pl!.customWeeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      days: [
        {
          name: 'День 1',
          exercises: [
            {
              name: 'Приседания со штангой',
              lift: 'squat',
              muscle: 'legs',
              sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
            },
            {
              name: 'Жим штанги лёжа',
              lift: 'bench',
              sets: [{ pct: 0.7, reps: 5, sets: 3, rir: 2 }],
            },
          ],
        },
      ],
    },
    {
      week: 2,
      phase: 'intensification',
      deload: false,
      days: [
        {
          name: 'День 1',
          exercises: [
            {
              name: 'Становая тяга',
              lift: 'dead',
              sets: [{ pct: 0.8, reps: 3, sets: 4, rir: 1 }],
            },
            {
              name: 'Приседания со штангой',
              lift: 'squat',
              sets: [{ pct: 0.85, reps: 3, sets: 4, rir: 1 }],
            },
          ],
        },
      ],
    },
  ];
  return program;
}

function lmsPlProgram(): UserProgram {
  const program = createBlank('pl');
  program.meta.id = 'audit-pl-lms';
  program.meta.title = 'ПЛ LMS';
  program.meta.weeks = 2;
  program.pl!.sourceCycleId = 'cycle-01';
  program.pl!.customWeeks = [];
  program.pl!.workMax = { squat: 150, bench: 100, dead: 180 };
  return program;
}

describe('JSON тренеру и объём: custom-ПЛ и ПЛ LMS не пустые', () => {
  it('custom-ПЛ (2 недели): недели/упражнения и analysis заполнены', () => {
    const program = customPlTwoWeeks();

    const json = JSON.parse(buildProgramJsonForCoach(program, 'intermediate')) as {
      weeks: Array<{
        week: number;
        sessions: Array<{ blocks: Array<{ exerciseName: string; sets: unknown[] }> }>;
      }>;
      analysis: { peakEffective: Record<string, number> };
    };
    expect(json.weeks).toHaveLength(2);
    expect(json.weeks.map((w) => w.week)).toEqual([1, 2]);
    const blocks = json.weeks[0].sessions[0].blocks;
    expect(blocks.map((b) => b.exerciseName)).toEqual(['Приседания со штангой', 'Жим штанги лёжа']);
    expect(blocks[0].sets).toHaveLength(3);
    expect(json.analysis).toBeTruthy();
    expect(json.analysis.peakEffective.legs).toBeGreaterThan(0);
    expect(json.analysis.peakEffective.chest).toBeGreaterThan(0);
    expect(json.analysis.peakEffective.back).toBeGreaterThan(0);

    const volume = analyzeManualVolume(program, 'intermediate');
    expect(volume.weeks.map((w) => w.week)).toEqual([1, 2]);
    expect(volume.peakEffective.legs).toBeGreaterThan(0);

    const html = buildProgramPrintHtmlFile(program, 'intermediate');
    expect(html).toContain('Сводка объёма');
    const raw = buildProgramXlsx(program, 'intermediate');
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const wb = XLSX.read(bytes, { type: 'array' });
    const summaryRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Сводка'], { header: 1 });
    expect(summaryRows.length).toBeGreaterThan(1);
  });

  it('ПЛ LMS (cycle-01): недели/упражнения и analysis/сводка заполнены', () => {
    const program = lmsPlProgram();

    const json = JSON.parse(buildProgramJsonForCoach(program, 'intermediate')) as {
      weeks: Array<{ week: number; sessions: Array<{ blocks: Array<{ exerciseName: string }> }> }>;
      analysis: { peakEffective: Record<string, number> };
    };
    expect(json.weeks.length).toBeGreaterThan(1);
    expect(json.weeks.map((w) => w.week)).toEqual(Array.from({ length: json.weeks.length }, (_, i) => i + 1));
    expect(json.weeks[0].sessions.some((s) => s.blocks.length > 0)).toBe(true);
    expect(json.analysis).toBeTruthy();
    expect(Object.keys(json.analysis.peakEffective).length).toBeGreaterThan(0);
    expect(json.analysis.peakEffective.quads ?? 0).toBeGreaterThan(0);

    const volume = analyzeManualVolume(program, 'intermediate');
    expect(volume.weeks.length).toBe(json.weeks.length);
    expect(volume.peakEffective.quads ?? 0).toBeGreaterThan(0);

    expect(buildProgramPrintHtmlFile(program, 'intermediate')).toContain('Сводка объёма');
    const raw = buildProgramXlsx(program, 'intermediate');
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const wb = XLSX.read(bytes, { type: 'array' });
    const summaryRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Сводка'], { header: 1 });
    expect(summaryRows.length).toBeGreaterThan(1);
  });
});

describe('HTML-печать: незаданные %1RM/скорость не печатаются как 0', () => {
  it('подход с pctOf1RM: 0 и velocityMs: 0 — без 0% и 0м/с', () => {
    const html = buildProgramPrintHtmlFile(zeroMetricsBbProgram(), 'intermediate');
    const setsCell = /<td>([^<]*×[^<]*)<\/td>/.exec(html)?.[1] ?? '';
    expect(setsCell).toContain('8×100кг');
    expect(setsCell).toContain('6×110кг');
    expect(setsCell).not.toContain('0%');
    expect(setsCell).not.toContain('0м/с');
    expect(html).not.toMatch(/\s0%/);
    expect(html).not.toContain('0м/с');
  });

  it('custom-ПЛ fallback: подход с pct: 0 печатается без @0%', () => {
    const program = customPlTwoWeeks();
    program.pl!.customWeeks[0].days[0].exercises[0].sets = [{ pct: 0, reps: 5, sets: 3, rir: 2 }];
    const html = buildProgramPrintHtmlFile(program, 'intermediate');
    expect(html).not.toContain('@0%');
    expect(html).toContain('3×5 RIR2');
    // Контроль: валидный pct по-прежнему печатается.
    expect(html).toContain('3×5 @70% RIR2');
  });
});

describe('HTML-печать: escHtml устойчив к undefined/не-строке', () => {
  it('блок без muscle, неделя без phase и пустые meta.goal/level/direction не бросают', () => {
    const program = simpleBbProgram();
    const week = program.bb!.weeks[0];
    delete (week as { phase?: unknown }).phase;
    delete (week.sessions[0].blocks[0] as { muscle?: unknown }).muscle;
    (program.meta as { goal?: unknown }).goal = undefined;
    (program.meta as { level?: unknown }).level = undefined;
    (program.meta as { direction?: unknown }).direction = undefined;

    let html = '';
    expect(() => {
      html = buildProgramPrintHtmlFile(program);
    }).not.toThrow();
    expect(html).toContain('Жим штанги лёжа');
    expect(html).not.toContain('undefined');
  });
});

function hybridForm2Program(weeksOverride?: number): UserProgram {
  const program = createBlank('hybrid');
  program.meta.id = 'audit-hybrid-override';
  program.meta.title = 'Гибрид weeksOverride';
  program.meta.level = 'intermediate';
  program.meta.daysPerWeek = 2;
  program.meta.weeks = 2;
  const bbWeek = (n: number): UserWeek => ({
    week: n,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `bb-${n}`,
        name: `ББ ${n}`,
        focus: 'chest',
        blocks: [
          {
            id: `bb-${n}-b1`,
            type: 'compound',
            role: 'primary',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            sets: [{ reps: 8, rir: 2, weight: 100 }],
          },
        ],
      },
    ],
  });
  program.hybrid = {
    ...program.hybrid!,
    plRef: { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] },
    bbWeeks: [bbWeek(1), bbWeek(2)],
    workMax: { squat: 150, bench: 100, deadlift: 180 },
    level: 'intermediate',
    plInBbWeeks: false,
  };
  if (weeksOverride !== undefined) program.hybrid.weeksOverride = weeksOverride;
  else delete program.hybrid.weeksOverride;
  return program;
}

describe('hybrid weeksOverride: 0/NaN/отрицательный → fallback как без override', () => {
  const exportWeekNumbers = (program: UserProgram): number[] =>
    (
      JSON.parse(buildProgramJsonForCoach(program, 'intermediate')) as {
        weeks: Array<{ week: number }>;
      }
    ).weeks.map((w) => w.week);

  it('0, NaN и отрицательный дают те же недели, что и отсутствие override', () => {
    const base = hybridForm2Program();
    const baseExport = exportWeekNumbers(base);
    const baseVolume = analyzeManualVolume(base, 'intermediate').weeks.map((w) => w.week);
    expect(baseExport.length).toBeGreaterThan(2);
    expect(baseVolume).toEqual(baseExport);

    for (const override of [0, Number.NaN, -3]) {
      const program = hybridForm2Program(override);
      expect(exportWeekNumbers(program), `export ${override}`).toEqual(baseExport);
      expect(
        analyzeManualVolume(program, 'intermediate').weeks.map((w) => w.week),
        `volume ${override}`,
      ).toEqual(baseVolume);
    }
  });

  it('дробный округляется, больше 52 — клампится', () => {
    expect(exportWeekNumbers(hybridForm2Program(2.6))).toEqual([1, 2, 3]);
    const huge = hybridForm2Program(100);
    expect(exportWeekNumbers(huge)).toHaveLength(52);
    expect(analyzeManualVolume(huge, 'intermediate').weeks).toHaveLength(52);
  });
});
