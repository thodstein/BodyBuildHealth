/**
 * Экспорт ручного планировщика: APK-пути (Documents+Share), web-Blob,
 * честный failed-статус, LMS-ПЛ недели, deload/%1RM, HTML/XSS и BOM JSON.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react';
import {
  buildProgramCsv,
  buildProgramJsonForCoach,
  buildProgramPrintHtmlFile,
  buildProgramQrPayload,
  buildProgramXlsx,
  buildQrImageUrlForPayload,
  downloadCsv,
  downloadJson,
} from '../../../../engines/manual-constructor/manual-export-pro.engine';
import { analyzeManualVolume } from '../../../../engines/manual-constructor/manual-volume.engine';
import { computePlanQualityFor } from '../../../../engines/manual-constructor/manual-quality.engine';
import { downloadIcs } from '../ManualExport';
import { buildPrintedProgramHtml, buildQrWindowHtml } from '../ProgramEditorView';
import { resetAppPlatformCache } from '../../../../core/app-platform';
import { saveTextFileApk } from '../../../../core/apk-share';
import { parseProgramCsv, parseProgramXlsx } from '../manual-import';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import { cloneCycleTemplate } from '../../../../data/lms-cycles/lms-cycle-clone';
import type { SRCycleTemplate } from '../../../../data/lms-cycles/lms-types';
import { hybridPlDowBySession } from '../../../../engines/manual-constructor/hybrid-export.shared';
import { loadUserPrograms, createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: vi.fn(async () => 'saved' as const),
  };
});

/**
 * Точечная подмена цикла для проверки разметки фаз печати: в реестре LMS нет
 * циклов с `phase: 'build' | 'peak' | 'deload'` в phases/sourcePhases, поэтому
 * тесты берут клон реального цикла и добавляют авторскую разметку недель.
 */
const cycleOverrides = vi.hoisted(() => new Map<string, SRCycleTemplate>());

vi.mock('../../../../data/lms-cycles/lms-cycle-index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../data/lms-cycles/lms-cycle-index')>();
  return {
    ...actual,
    getCycleById: (id: string) => cycleOverrides.get(id) ?? actual.getCycleById(id),
  };
});

const saveTextFileApkMock = vi.mocked(saveTextFileApk);

function setNative(on: boolean): void {
  if (on) (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
  else delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  resetAppPlatformCache();
}

/** jsdom Blob не имеет .text() — читаем байты через FileReader (BOM сохраняем). */
function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

function meta(overrides: Partial<UserProgram['meta']> = {}): UserProgram['meta'] {
  return {
    id: 'prog_export',
    title: 'Экспорт',
    author: '',
    goal: 'hypertrophy',
    level: 'intermediate',
    daysPerWeek: 1,
    weeks: 1,
    direction: 'bb',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    source: 'custom',
    ...overrides,
  };
}

function week(sets: UserWeek['sessions'][number]['blocks'][number]['sets']): UserWeek {
  return {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: 'ses_1',
        name: 'День 1',
        focus: '',
        blocks: [
          {
            id: 'blk_1',
            type: 'compound',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets,
          },
        ],
      },
    ],
  };
}

function bbProgram(): UserProgram {
  const weeks = [
    week([
      { reps: 8, rir: 2, weight: 100 },
      { reps: 6, rir: 1, weight: 110, pctOf1RM: 0.725 },
    ]),
  ];
  return {
    meta: meta({ title: 'ББ тест' }),
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      weeks,
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
    },
  };
}

function customPlProgram(deload = false): UserProgram {
  return {
    meta: meta({ id: 'pl_custom', title: 'ПЛ custom', direction: 'pl', goal: 'pl_strength' }),
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload,
          days: [
            {
              name: 'Присед',
              exercises: [
                {
                  name: 'Приседания',
                  lift: 'squat',
                  muscle: 'legs',
                  sets: [{ pct: 0.725, reps: 5, sets: 3, rir: 2 }],
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

function lmsPlProgram(cycleId = 'cycle-01'): UserProgram {
  return {
    meta: meta({ id: 'pl_lms', title: 'ПЛ LMS', direction: 'pl', goal: 'pl_strength', weeks: 12 }),
    pl: {
      direction: 'pl',
      sourceCycleId: cycleId,
      schedule: [
        { sessionIdx: 0, dayOfWeek: 0 },
        { sessionIdx: 1, dayOfWeek: 2 },
        { sessionIdx: 2, dayOfWeek: 4 },
      ],
      weakPoints: [],
      notes: '',
      workMax: { squat: 150, bench: 100, dead: 180 },
    },
  };
}

/** Текст сводки фаз LMS-цикла из печатного HTML (пустая строка, если сводки нет). */
function printedPhaseSummaryOf(html: string): string {
  return html.match(/Фазы цикла:[^<]*/)?.[0] ?? '';
}

function combatProgram(): UserProgram {
  const program = bbProgram();
  program.meta.direction = 'combat';
  program.combat = { ...program.bb!, direction: 'combat', combatMeta: { discipline: 'boxing' } };
  delete program.bb;
  return program;
}

/** Hybrid: форма (2) — bbWeeks только ББ, сила в plRef; embedded — ПЛ-дни уже в bbWeeks. */
function hybridProgram(embedded: boolean): UserProgram {
  return {
    meta: meta({
      id: 'hybrid_print',
      title: 'Гибрид печать',
      direction: 'hybrid',
      goal: 'powerbuilding',
      daysPerWeek: 4,
      weeks: 2,
    }),
    hybrid: {
      direction: 'hybrid',
      plRef: { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] },
      bbWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              id: 'hyb_s1',
              name: 'ББ: Жим',
              focus: 'chest',
              dayOfWeek: 0,
              blocks: [
                {
                  id: 'hyb_b1',
                  type: 'compound',
                  exerciseName: 'Жим штанги лёжа',
                  muscle: 'chest',
                  role: 'primary',
                  sets: [{ reps: 8, rir: 2, weight: 100 }],
                },
              ],
            },
          ],
        },
      ],
      notes: '',
      workMax: { squat: 150, bench: 100, deadlift: 180 },
      level: 'intermediate',
      weeksOverride: 2,
      plInBbWeeks: embedded,
    },
  };
}

/** Две ББ-недели с разными упражнениями — для проверки экспорта только недели 2. */
function twoWeekBbProgram(): UserProgram {
  const program = bbProgram();
  program.meta.weeks = 2;
  program.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 'w1',
          name: 'День 1',
          focus: '',
          blocks: [
            {
              id: 'b1',
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [{ reps: 8, rir: 2 }],
            },
          ],
        },
      ],
    },
    {
      week: 2,
      phase: 'intensification',
      deload: false,
      sessions: [
        {
          id: 'w2',
          name: 'День 1',
          focus: '',
          blocks: [
            {
              id: 'b2',
              type: 'compound',
              exerciseName: 'Приседания со штангой',
              muscle: 'legs',
              role: 'primary',
              sets: [{ reps: 5, rir: 1 }],
            },
          ],
        },
      ],
    },
  ];
  return program;
}

beforeEach(() => {
  localStorage.clear();
  saveTextFileApkMock.mockReset();
  saveTextFileApkMock.mockResolvedValue('saved');
  setNative(false);
});

afterEach(() => {
  cycleOverrides.clear();
  setNative(false);
  vi.restoreAllMocks();
});

describe('download* — APK (Documents+Share) и web (Blob)', () => {
  it('native CSV идёт через saveTextFileApk и возвращает её статус', async () => {
    setNative(true);
    const outcome = await downloadCsv('program', 'a,b');
    expect(outcome).toBe('saved');
    expect(saveTextFileApkMock).toHaveBeenCalledWith('program.csv', 'a,b', 'text/csv;charset=utf-8;');
  });

  it('native failed не маскируется под «скачано»', async () => {
    setNative(true);
    saveTextFileApkMock.mockResolvedValue('failed');
    expect(await downloadCsv('program', 'a,b')).toBe('failed');
  });

  it('native JSON идёт через saveTextFileApk', async () => {
    setNative(true);
    expect(await downloadJson('program', '{"a":1}')).toBe('saved');
    expect(saveTextFileApkMock).toHaveBeenCalledWith('program.json', '{"a":1}', 'application/json;charset=utf-8');
  });

  it('web CSV — Blob с BOM и отложенным revoke, без native-моста', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const outcome = await downloadCsv('program', 'a,b');

    expect(outcome).toBe('saved');
    expect(saveTextFileApkMock).not.toHaveBeenCalled();
    const blob = createUrl.mock.calls[0]?.[0] as Blob;
    expect(blob).toBeInstanceOf(Blob);
    const bytes = await readBlobBytes(blob);
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)).toBe('\uFEFFa,b');
    expect(click).toHaveBeenCalled();
  });

  it('web: ошибка Blob-API даёт failed, а не ложный успех', async () => {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('no blob');
    });
    expect(await downloadCsv('program', 'a,b')).toBe('failed');
  });

  it('ICS тоже сохраняется через APK-мост', async () => {
    setNative(true);
    expect(await downloadIcs('calendar', 'BEGIN:VCALENDAR')).toBe('saved');
    expect(saveTextFileApkMock).toHaveBeenCalledWith('calendar.ics', 'BEGIN:VCALENDAR', 'text/calendar;charset=utf-8');
  });
});

describe('PL из LMS-цикла: CSV/XLSX/HTML не пустые', () => {
  it('CSV содержит недели и упражнения цикла', () => {
    const csv = buildProgramCsv(lmsPlProgram());
    const rows = csv.trim().split('\n');
    expect(rows.length).toBeGreaterThan(10);
    expect(csv).toContain('Присед');
    expect(rows.some((line) => line.startsWith('2,'))).toBe(true);
  });

  it('XLSX разворачивается и импортируется обратно (недели > 1)', () => {
    const exported = buildProgramPrintHtmlFile(lmsPlProgram());
    expect(exported).toContain('Неделя 2');
    expect(exported).toContain('Присед');

    const raw = buildProgramXlsx(lmsPlProgram());
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const xlsx = parseProgramXlsx(bytes);
    expect(xlsx.ok, xlsx.ok ? '' : xlsx.error).toBe(true);
    if (xlsx.ok) expect(xlsx.program.bb!.weeks.length).toBeGreaterThan(1);
  });

  it('CSV LMS-цикла импортируется без потери недель', () => {
    const parsed = parseProgramCsv(buildProgramCsv(lmsPlProgram()), { title: 'Из LMS CSV' });
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (parsed.ok) expect(parsed.program.bb!.weeks.length).toBeGreaterThan(1);
  });

  it('несуществующий цикл не обещает недели (только заголовок)', () => {
    const csv = buildProgramCsv(lmsPlProgram('missing-cycle'));
    expect(csv.trim().split('\n')).toHaveLength(1);
    expect(buildProgramPrintHtmlFile(lmsPlProgram('missing-cycle'))).toContain('Нет недель');
  });

  it('JSON для тренера добавляет развёрнутые недели LMS-цикла, не меняя pl', () => {
    const cycle = getCycleById('cycle-01');
    expect(cycle).toBeTruthy();
    const json = JSON.parse(buildProgramJsonForCoach(lmsPlProgram()));

    expect(json.meta.id).toBe('pl_lms');
    expect(json.pl.sourceCycleId).toBe('cycle-01');
    expect(json.weeks).toHaveLength(cycle!.meta.weeks);
    expect(json.weeks.length).toBeGreaterThan(1);
    expect(JSON.stringify(json.weeks)).toContain('Присед');
  });
});

describe('QR payload: недели и FNV-1a hash', () => {
  it('PL LMS: weeks = число недель цикла (а не 0), custom-PL сохраняет fallback', () => {
    const cycle = getCycleById('cycle-01');
    expect(cycle).toBeTruthy();
    expect(JSON.parse(buildProgramQrPayload(lmsPlProgram())).weeks).toBe(cycle!.meta.weeks);
    expect(JSON.parse(buildProgramQrPayload(customPlProgram())).weeks).toBe(1);
  });

  it('hash — детерминированный FNV-1a hex и различает программы одинаковой длины JSON', () => {
    const a = bbProgram();
    a.meta.title = 'aaa';
    const b = bbProgram();
    b.meta.title = 'aab';
    expect(JSON.stringify(a).length).toBe(JSON.stringify(b).length);

    const pa = JSON.parse(buildProgramQrPayload(a));
    const pb = JSON.parse(buildProgramQrPayload(b));
    expect(pa.hash).toMatch(/^[0-9a-f]{8}$/);
    expect(pa.hash).not.toBe(pb.hash);
    expect(buildProgramQrPayload(a)).toBe(buildProgramQrPayload(a));
  });
});

describe('combat: CSV/XLSX/HTML/JSON не пустые', () => {
  it('CSV/XLSX/HTML содержат неделю и упражнение', () => {
    const program = combatProgram();

    const csv = buildProgramCsv(program);
    expect(csv.trim().split('\n').length).toBeGreaterThan(1);
    expect(csv).toContain('Жим штанги лёжа');
    expect(csv.trim().split('\n')[1].startsWith('1,')).toBe(true);

    const html = buildProgramPrintHtmlFile(program);
    expect(html).toContain('Неделя 1');
    expect(html).toContain('Жим штанги лёжа');

    const raw = buildProgramXlsx(program);
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const parsed = parseProgramXlsx(bytes);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.bb!.weeks).toHaveLength(1);
      expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Жим штанги лёжа');
    }
  });

  it('JSON для тренера и QR-счётчик включают combat', () => {
    const program = combatProgram();
    const json = JSON.parse(buildProgramJsonForCoach(program));
    expect(json.combat?.weeks).toHaveLength(1);
    expect(json.combat.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Жим штанги лёжа');
    expect(JSON.parse(buildProgramQrPayload(program)).weeks).toBe(1);
  });

  it('объём и качество считают combat-недели, а не «пустую программу»', () => {
    const volume = analyzeManualVolume(combatProgram(), 'intermediate');
    expect(volume.peakEffective.chest).toBeGreaterThan(0);

    const quality = computePlanQualityFor(combatProgram(), 'intermediate');
    expect(quality.perMuscle.find((m) => m.muscle === 'chest')?.peakSets).toBeGreaterThan(0);
    expect(quality.issues).not.toContain('⚠ Программа пуста — добавьте упражнения');
  });
});

describe('экспорт одной недели (opts.week)', () => {
  it('CSV недели 2 перенумеровывается в 1 и импортируется с содержимым недели 2', () => {
    const csv = buildProgramCsv(twoWeekBbProgram(), { week: 2 });
    expect(csv).not.toContain('Жим штанги лёжа');
    expect(csv).toContain('Приседания со штангой');

    const parsed = parseProgramCsv(csv);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.bb!.weeks).toHaveLength(1);
    expect(parsed.program.bb!.weeks[0].week).toBe(1);
    expect(parsed.program.bb!.weeks[0].phase).toBe('intensification');
    expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Приседания со штангой');
  });

  it('XLSX и HTML одной недели тоже показывают её как неделю 1', () => {
    const raw = buildProgramXlsx(twoWeekBbProgram(), 'intermediate', { week: 2 });
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const parsed = parseProgramXlsx(bytes);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.bb!.weeks).toHaveLength(1);
      expect(parsed.program.bb!.weeks[0].week).toBe(1);
      expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Приседания со штангой');
    }

    const html = buildProgramPrintHtmlFile(twoWeekBbProgram(), 'intermediate', { week: 2 });
    expect(html).toContain('Неделя 1');
    expect(html).not.toContain('Неделя 2');
    expect(html).toContain('Приседания со штангой');
    expect(html).not.toContain('Жим штанги лёжа');
  });
});

describe('PL deload и %1RM до 2 знаков', () => {
  it('CSV custom-PL: фаза с суффиксом (deload), %1RM 72.5', () => {
    const csv = buildProgramCsv(customPlProgram(true));
    const cells = csv.trim().split('\n')[1].split(',');
    expect(cells[1]).toBe('accumulation (deload)');
    expect(cells[9]).toBe('72.5');
  });

  it('XLSX custom-PL: deload доходит до импорта, 72.5% округляется в 0.725', () => {
    const raw = buildProgramXlsx(customPlProgram(true));
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const parsed = parseProgramXlsx(bytes);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    const imported = parsed.program.bb!.weeks[0];
    expect(imported.phase).toBe('accumulation');
    expect(imported.deload).toBe(true);
    expect(imported.sessions[0].blocks[0].sets[0].pctOf1RM).toBe(0.725);
  });
});

describe('HTML/XSS', () => {
  it('HTML-файл экранирует title и character пользователя', () => {
    const program = bbProgram();
    program.meta.title = '<img src=x onerror=alert(1)>';
    program.bb!.weeks[0].sessions[0].character = '<img src=y onerror=alert(2)>' as never;
    const html = buildProgramPrintHtmlFile(program);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;img src=y onerror=alert(2)&gt;');
  });

  it('печатное окно экранирует title и печатает combat как BB', () => {
    const program = bbProgram();
    program.meta.title = '<img src=x onerror=alert(1)>';
    program.meta.direction = 'combat';
    program.combat = { ...program.bb!, direction: 'combat', combatMeta: {} };
    delete program.bb;
    const html = buildPrintedProgramHtml(program);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('Неделя 1');
    expect(html).toContain('Жим штанги лёжа');
  });

  it('QR-окно экранирует title и payload, без внешнего api.qrserver.com', () => {
    const html = buildQrWindowHtml(
      '<img src=x onerror=alert(1)>',
      '{"title":"</pre><img src=z onerror=alert(3)>"}',
      'data:image/png;base64,AAA',
    );
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('</pre><img');
    expect(html).toContain('&lt;/pre&gt;');
    expect(html).toContain('Данные плана (JSON). Импорт по QR не поддерживается');
    expect(html).not.toContain('api.qrserver.com');
    expect(buildQrImageUrlForPayload('x')).toBe('');
  });

  it('печать не теряет per-set RIR/вес', () => {
    const html = buildPrintedProgramHtml(bbProgram());
    // Каждый подход — своя строка: 1-й 8@100 RIR2, 2-й 6@110 RIR1.
    expect(html).toContain('<td>1</td><td>8</td><td>2</td><td>100 кг</td>');
    expect(html).toContain('<td>2</td><td>6</td><td>1</td><td>110 кг</td>');
  });

  it('печать custom-ПЛ: упражнения без имени печатаются подписью по лифту, а не пропускаются', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-print-unnamed';
    program.meta.title = 'ПЛ печать';
    const html = buildPrintedProgramHtml(program);
    // createBlank('pl') создаёт дни с упражнениями без name (только lift squat/bench/dead).
    expect(program.pl!.customWeeks![0].days[0].exercises[0].name).toBe('');
    expect(html).toContain('<tr><td>Присед</td>');
    expect(html).toContain('<td>Жим</td>');
    expect(html).toContain('<td>Тяга</td>');
    expect(html).toContain('75%');
  });

  it('печать PL LMS: в PDF попадают ВСЕ недели цикла, а не только activeWeek', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-print-lms';
    program.pl!.sourceCycleId = 'cycle-01';
    const cycle = getCycleById('cycle-01')!;
    expect(cycle.meta.weeks).toBeGreaterThan(1);
    const html = buildPrintedProgramHtml(program);
    expect(html).toContain('Неделя 1');
    expect(html).toContain(`Неделя ${cycle.meta.weeks} `);
    expect(html).toContain('Присед');
  });

  it('печать PL LMS: сводка фаз цикла перед таблицами недель (с разметкой и без)', () => {
    // cycle-01 без phases/deloadWeeks: весь цикл — накопление, одна группа недель.
    const html = buildPrintedProgramHtml(lmsPlProgram('cycle-01'));
    expect(html).toContain('Фазы цикла: Накопление — нед 1–12');
    expect(html.indexOf('Фазы цикла:')).toBeLessThan(html.indexOf('<h2>Неделя 1'));

    // cycle-bb-11: deloadWeeks [5,9] → разгрузки разрывают группы накопления.
    const cycleWithDeloads = getCycleById('cycle-bb-11');
    expect(cycleWithDeloads).toBeTruthy();
    const htmlWithDeloads = buildPrintedProgramHtml(lmsPlProgram('cycle-bb-11'));
    expect(htmlWithDeloads).toContain(
      'Фазы цикла: Накопление — нед 1–4 · Разгрузка — нед 5 · Накопление — нед 6–8 · Разгрузка — нед 9 · Накопление — нед 10–12',
    );

    // cycle-07: period 'peak' без phases/deloadWeeks → весь цикл «Пик».
    const htmlPeakPeriod = buildPrintedProgramHtml(lmsPlProgram('cycle-07'));
    expect(htmlPeakPeriod).toContain('Фазы цикла: Пик — нед 1–12');

    // Несуществующий цикл — сводки нет.
    expect(buildPrintedProgramHtml(lmsPlProgram('missing-cycle'))).not.toContain('Фазы цикла:');
  });

  it('печать PL LMS: фазы build/peak/deload из phases, sourcePhases приоритетнее phases', () => {
    const base4 = getCycleById('cycle-bb-12');
    expect(base4).toBeTruthy();

    // blocks в phases: build → Интенсификация, peak → Пик, deload → Разгрузка.
    const withPhases = cloneCycleTemplate(base4!);
    withPhases.meta.id = 'test-phases-bb12';
    withPhases.meta.deloadWeeks = [];
    withPhases.meta.phases = [
      { weekStart: 1, weekEnd: 2, phase: 'build' },
      { weekStart: 3, weekEnd: 3, phase: 'peak' },
      { weekStart: 4, weekEnd: 4, phase: 'deload' },
    ];
    cycleOverrides.set(withPhases.meta.id, withPhases);
    const phasesHtml = buildPrintedProgramHtml(lmsPlProgram(withPhases.meta.id));
    expect(printedPhaseSummaryOf(phasesHtml)).toBe(
      'Фазы цикла: Интенсификация — нед 1–2 · Пик — нед 3 · Разгрузка — нед 4',
    );
    expect(phasesHtml.indexOf('Фазы цикла:')).toBeLessThan(phasesHtml.indexOf('<h2>Неделя 1'));
    expect(phasesHtml).toMatch(/<h2>Неделя 1 <span class="phase"[^>]*>intensification<\/span><\/h2>/);
    expect(phasesHtml).toMatch(/<h2>Неделя 3 <span class="phase"[^>]*>peaking<\/span><\/h2>/);
    expect(phasesHtml).toMatch(/<h2>Неделя 4 <span class="phase"[^>]*>deload · делод<\/span><\/h2>/);

    // sourcePhases приоритетнее phases: конфликтующий phases дал бы сплошную разгрузку.
    const withSourcePhases = cloneCycleTemplate(base4!);
    withSourcePhases.meta.id = 'test-source-phases-bb12';
    withSourcePhases.meta.deloadWeeks = [];
    withSourcePhases.meta.phases = [{ weekStart: 1, weekEnd: 4, phase: 'deload' }];
    withSourcePhases.meta.sourcePhases = [
      { weekStart: 1, weekEnd: 2, phase: 'build' },
      { weekStart: 3, weekEnd: 4, phase: 'peak' },
    ];
    cycleOverrides.set(withSourcePhases.meta.id, withSourcePhases);
    const sourceHtml = buildPrintedProgramHtml(lmsPlProgram(withSourcePhases.meta.id));
    expect(printedPhaseSummaryOf(sourceHtml)).toBe('Фазы цикла: Интенсификация — нед 1–2 · Пик — нед 3–4');
    expect(sourceHtml).toMatch(/<h2>Неделя 1 <span class="phase"[^>]*>intensification<\/span><\/h2>/);
    expect(sourceHtml).toMatch(/<h2>Неделя 3 <span class="phase"[^>]*>peaking<\/span><\/h2>/);
  });

  it('печать PL LMS: available-канон числа недель (раскладка короче meta.weeks) и обрезка по totalWeeks', () => {
    // Раскладка короче meta.weeks: 4-недельный bulgarian при meta.weeks=8.
    // Единый available-канон (runtime/CSV/PDF, как lmsWeeksAsUserWeeks) печатает
    // 4 недели реальной раскладки, а не 8 по meta.weeks.
    const base4 = getCycleById('bulgarian');
    expect(base4).toBeTruthy();
    expect(base4!.weeks).toHaveLength(4);
    const shorter = cloneCycleTemplate(base4!);
    shorter.meta.id = 'test-cycle-shorter-8';
    shorter.meta.weeks = 8;
    shorter.meta.deloadWeeks = [];
    shorter.meta.sourcePhases = [
      { weekStart: 1, weekEnd: 1, phase: 'peak' },
      { weekStart: 2, weekEnd: 3, phase: 'build' },
      { weekStart: 4, weekEnd: 4, phase: 'peak' },
    ];
    cycleOverrides.set(shorter.meta.id, shorter);
    const shorterHtml = buildPrintedProgramHtml(lmsPlProgram(shorter.meta.id));
    expect(printedPhaseSummaryOf(shorterHtml)).toBe('Фазы цикла: Пик — нед 1 · Интенсификация — нед 2–3 · Пик — нед 4');
    expect(shorterHtml).toMatch(/<h2>Неделя 4 <span class="phase"[^>]*>peaking<\/span><\/h2>/);
    expect(shorterHtml).not.toContain('Неделя 5');
    expect(shorterHtml).not.toContain('(цикл ');

    // Цикл длиннее totalWeeks: 12-недельная раскладка (cycle-01) при meta.weeks=4 —
    // сводка и таблицы берут только первые 4 недели (cycleWeek 1..4), без заворота.
    const base12 = getCycleById('cycle-01');
    expect(base12).toBeTruthy();
    expect(base12!.weeks).toHaveLength(12);
    const longer = cloneCycleTemplate(base12!);
    longer.meta.id = 'test-cycle-longer-4';
    longer.meta.weeks = 4;
    longer.meta.phases = [
      { weekStart: 1, weekEnd: 2, phase: 'build' },
      { weekStart: 3, weekEnd: 4, phase: 'peak' },
      { weekStart: 5, weekEnd: 12, phase: 'deload' },
    ];
    cycleOverrides.set(longer.meta.id, longer);
    const longerHtml = buildPrintedProgramHtml(lmsPlProgram(longer.meta.id));
    expect(printedPhaseSummaryOf(longerHtml)).toBe('Фазы цикла: Интенсификация — нед 1–2 · Пик — нед 3–4');
    expect(longerHtml).toContain('Неделя 4 ');
    expect(longerHtml).not.toContain('Неделя 5 ');
  });

  it('печать hybrid: форма (2) добавляет ПЛ-часть цикла, embedded — только bbWeeks', () => {
    const form2Html = buildPrintedProgramHtml(hybridProgram(false));
    expect(form2Html).toContain('ПЛ-часть (цикл');
    expect(form2Html).toContain('ПЛ-часть · Неделя 1');
    expect(form2Html).toContain('ПЛ-часть · Неделя 2');
    expect(form2Html).toContain('Становая тяга');
    expect(form2Html).toContain('Жим штанги лёжа');

    const embeddedHtml = buildPrintedProgramHtml(hybridProgram(true));
    expect(embeddedHtml).not.toContain('ПЛ-часть (цикл');
    expect(embeddedHtml).not.toContain('Становая тяга');
    expect(embeddedHtml).toContain('Жим штанги лёжа');
  });

  it('печать hybrid форма 2: без weeksOverride — available-канон; weeksOverride не клампится к раскладке', () => {
    // 4-недельная раскладка bulgarian с meta.weeks=8: без weeksOverride fallback
    // идёт по available-канону (4 недели, как runtime/CSV/PL LMS), а не по meta.weeks.
    const base4 = getCycleById('bulgarian');
    expect(base4).toBeTruthy();
    expect(base4!.weeks).toHaveLength(4);
    const cycle = cloneCycleTemplate(base4!);
    cycle.meta.id = 'test-hybrid-available';
    cycle.meta.weeks = 8;
    cycle.meta.deloadWeeks = [];
    cycle.meta.sourcePhases = [
      { weekStart: 1, weekEnd: 1, phase: 'peak' },
      { weekStart: 2, weekEnd: 3, phase: 'build' },
      { weekStart: 4, weekEnd: 4, phase: 'peak' },
    ];
    cycleOverrides.set(cycle.meta.id, cycle);

    const program = hybridProgram(false);
    program.hybrid!.plRef = { sourceCycleId: cycle.meta.id, sessionIndices: [0, 1, 2] };
    program.hybrid!.bbWeeks = [];
    program.hybrid!.workMax = { squat: 150, bench: 100, deadlift: 180 };
    delete (program.hybrid as { weeksOverride?: number }).weeksOverride;

    const autoHtml = buildPrintedProgramHtml(program);
    expect(autoHtml).toContain('ПЛ-часть (цикл');
    expect(autoHtml).toContain('ПЛ-часть · Неделя 4 ');
    expect(autoHtml).not.toContain('ПЛ-часть · Неделя 5');
    expect(autoHtml).not.toContain('(цикл 1)');
    expect(printedPhaseSummaryOf(autoHtml)).toBe('Фазы цикла: Пик — нед 1 · Интенсификация — нед 2–3 · Пик — нед 4');

    // Явный weeksOverride (6) не клампится к 4-недельной раскладке: недели 5–6 повторяют цикл.
    program.hybrid!.weeksOverride = 6;
    const overrideHtml = buildPrintedProgramHtml(program);
    expect(overrideHtml).toContain('ПЛ-часть · Неделя 6 (цикл 2)');
    expect(overrideHtml).not.toContain('ПЛ-часть · Неделя 7');
  });

  it('печать сессии выводит длительность/разминку/заминку только когда они заданы', () => {
    const program = bbProgram();
    const session = program.bb!.weeks[0].sessions[0];
    session.estimatedMin = 65;
    session.warmup = '10 мин дорожка + суставная';
    session.cooldown = '5 мин растяжка';
    const html = buildPrintedProgramHtml(program);
    expect(html).toContain('~65 мин');
    expect(html).toContain('Разминка: 10 мин дорожка + суставная');
    expect(html).toContain('Заминка: 5 мин растяжка');

    const bare = buildPrintedProgramHtml(bbProgram());
    expect(bare).not.toContain('~65 мин');
    expect(bare).not.toContain('Разминка:');
    expect(bare).not.toContain('Заминка:');
  });

  it('печать блока выводит технику и заметку (note || comment) с экранированием', () => {
    const program = bbProgram();
    const block = program.bb!.weeks[0].sessions[0].blocks[0];
    block.note = 'Лопатки сведены <b>жёстко</b>';
    block.technique = 'Локти под 45° <img src=x onerror=alert(1)>';
    const html = buildPrintedProgramHtml(program);
    expect(html).toContain('Заметка/техника');
    expect(html).toContain('Техника: Локти под 45° &lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('Лопатки сведены &lt;b&gt;жёстко&lt;/b&gt;');
    expect(html).not.toContain('<img src=x');

    const fallback = bbProgram();
    fallback.bb!.weeks[0].sessions[0].blocks[0].comment = 'Комментарий из BB-плана';
    expect(buildPrintedProgramHtml(fallback)).toContain('Комментарий из BB-плана');
  });

  it('печать экранирует workMax (PL LMS и hybrid форма 2): нет сырого <img из импорта', () => {
    const xss = '<img src=x onerror=alert(1)>';
    const pl = lmsPlProgram('cycle-01');
    (pl.pl!.workMax as unknown as { squat: string }).squat = xss;
    const plHtml = buildPrintedProgramHtml(pl);
    expect(plHtml).not.toContain('<img');
    expect(plHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(plHtml).toContain('ПМ: присед &lt;img src=x onerror=alert(1)&gt;');

    const hyb = hybridProgram(false);
    (hyb.hybrid!.workMax as unknown as { squat: string }).squat = xss;
    (hyb.hybrid!.workMax as unknown as { deadlift: string }).deadlift = xss;
    const hybHtml = buildPrintedProgramHtml(hyb);
    expect(hybHtml).not.toContain('<img');
    expect(hybHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(hybHtml).toContain('ПМ: присед &lt;img src=x onerror=alert(1)&gt;');
  });

  it('печать дней LMS-цикла показывает день недели согласованно с schedule/hybridPlDowBySession', () => {
    const plHtml = buildPrintedProgramHtml(lmsPlProgram('cycle-01'));
    expect(plHtml).toContain('День 1 · Пн');
    expect(plHtml).toContain('День 2 · Ср');
    expect(plHtml).toContain('День 3 · Пт');

    const hyb = hybridProgram(false);
    const cycle = getCycleById('cycle-01')!;
    const dowMap = hybridPlDowBySession(hyb.hybrid, cycle.meta.sessionsPerWeek, 1);
    const dowLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const hybHtml = buildPrintedProgramHtml(hyb);
    expect(hybHtml).toContain(`День 1 · ${dowLabels[dowMap[0]]}`);
    expect(hybHtml).toContain(`День 2 · ${dowLabels[dowMap[1]]}`);
  });

  it('печать hybrid форма 2: недели сверх цикла повторяют его по кругу (нед 5 = нед 1, не делод-4)', () => {
    const program = hybridProgram(false);
    program.hybrid!.plRef = { sourceCycleId: 'wendler-531', sessionIndices: [0, 1, 2, 3] };
    program.hybrid!.bbWeeks = [];
    program.hybrid!.weeksOverride = 12;
    program.hybrid!.workMax = { squat: 150, bench: 100, deadlift: 180 };
    const html = buildPrintedProgramHtml(program);
    expect(html).toContain('ПЛ-часть · Неделя 1');
    expect(html).toContain('ПЛ-часть · Неделя 5 (цикл 1)');
    const chunk = (n: number) => {
      const marker = `ПЛ-часть · Неделя ${n}`;
      const start = html.indexOf(marker);
      expect(start, `нет недели ${n}`).toBeGreaterThanOrEqual(0);
      const rest = html.slice(start);
      const tableStart = rest.indexOf('<table>');
      const next = rest.indexOf('<h2>', 1);
      return rest.slice(tableStart, next > 0 ? next : undefined);
    };
    expect(chunk(4)).not.toBe(chunk(1));
    expect(chunk(5)).toBe(chunk(1));
    expect(chunk(9)).toBe(chunk(1));
    const phaseOf = (n: number) =>
      html.match(new RegExp(`ПЛ-часть · Неделя ${n}[^<]*<span class="phase"[^>]*>([^<]+)`))?.[1] ?? '';
    expect(phaseOf(1)).toBeTruthy();
    expect(phaseOf(5)).toBe(phaseOf(1));
  });

  it('HTML не печатает RIRundefined, если у подхода нет RIR', () => {
    const program = bbProgram();
    program.bb!.weeks[0].sessions[0].blocks[0].sets[1] = {
      reps: 6,
      weight: 110,
    } as unknown as UserWeek['sessions'][number]['blocks'][number]['sets'][number];
    const html = buildProgramPrintHtmlFile(program);
    expect(html).not.toContain('RIRundefined');
    expect(html).toContain('RIR2');
    expect(html).toContain('6×110кг');
  });

  it('PL с отсутствующим sourceCycleId и customWeeks: CSV/HTML/PDF берут customWeeks, а не пустоту', () => {
    const program = createBlank('pl');
    program.meta.id = 'pl-stale-cycle';
    program.pl!.sourceCycleId = 'no-such-cycle';
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День A',
            exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
          },
        ],
      },
    ];

    expect(buildProgramCsv(program)).toContain('Присед');
    expect(buildProgramPrintHtmlFile(program)).toContain('Присед');
    const pdf = buildPrintedProgramHtml(program);
    expect(pdf).toContain('Неделя 1');
    expect(pdf).toContain('Присед');
  });

  it('HTML печатает заметки тренера: экранирует теги и сохраняет перенос строки', () => {
    const program = bbProgram();
    program.meta.notes = 'Первая строка\n<b>вторая</b> & "кавычки"';
    const html = buildProgramPrintHtmlFile(program);
    expect(html).toContain('Заметки:');
    expect(html).toContain('Первая строка\n&lt;b&gt;вторая&lt;/b&gt; &amp; &quot;кавычки&quot;');
    expect(html).not.toContain('<b>вторая</b>');
    expect(html).toContain('white-space:pre-wrap');
  });

  it('печать: PDF и HTML выводят ББ-параметры и специализацию, экранируя значения', () => {
    const program = bbProgram();
    program.meta.splitPattern = 'fullbody_3';
    program.meta.trainingFocus = 'strength';
    program.meta.loadStrategy = 'wave';
    program.meta.volumeGoal = 'mrv';
    program.meta.intensityTechnique = 'drop_set';
    program.meta.focusGroup = 'glutes';
    program.meta.specializationMode = true;

    const pdf = buildPrintedProgramHtml(program);
    expect(pdf).toContain('Сплит: Фулбоди 3×/нед');
    expect(pdf).toContain('Фокус: Сила');
    expect(pdf).toContain('Прогрессия: Wave');
    expect(pdf).toContain('Объём: MRV');
    expect(pdf).toContain('Интенсивность: Drop-set');
    expect(pdf).toContain('Специализация: Ягодицы');
    expect(pdf).toContain('Режим специализации');

    const html = buildProgramPrintHtmlFile(program);
    expect(html).toContain('сплит Фулбоди 3×/нед');
    expect(html).toContain('фокус Сила');
    expect(html).toContain('прогрессия Wave');
    expect(html).toContain('объём MRV');
    expect(html).toContain('интенсивность Drop-set');
    expect(html).toContain('специализация Ягодицы');
    expect(html).toContain('режим специализации');

    // Без параметров строки нет (не выводим пустых значений).
    const bare = buildPrintedProgramHtml(bbProgram());
    expect(bare).not.toContain('Сплит:');
    expect(bare).not.toContain('Режим специализации');
    expect(buildProgramPrintHtmlFile(bbProgram())).not.toContain('режим специализации');

    // Неизвестное/вредоносное значение экранируется, а не вставляется как HTML.
    const xss = bbProgram();
    xss.meta.focusGroup = '<img src=x onerror=alert(1)>';
    expect(buildPrintedProgramHtml(xss)).not.toContain('<img');
    expect(buildProgramPrintHtmlFile(xss)).not.toContain('<img');
    expect(buildPrintedProgramHtml(xss)).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('печать PDF: сводка объёма с RU-подписями мышц (паритет с HTML)', () => {
    const pdf = buildPrintedProgramHtml(bbProgram());
    expect(pdf).toContain('Сводка объёма (effective, пик/нед)');
    expect(pdf).toContain('<th>Мышца</th>');
    expect(pdf).toContain('<td>Грудь</td>');
    const html = buildProgramPrintHtmlFile(bbProgram());
    expect(html).toContain('<td>Грудь</td>');
  });

  it('печать сессии: phaseOverride/character в PDF и HTML, техника блока в HTML-комментарии (экранировано)', () => {
    const program = bbProgram();
    const session = program.bb!.weeks[0].sessions[0];
    session.phaseOverride = 'intensification';
    session.character = 'тяж';
    session.blocks[0].technique = 'пауза 2с <b>внизу</b>';
    session.blocks[0].note = 'Лопатки сведены';

    const pdf = buildPrintedProgramHtml(program);
    expect(pdf).toContain('фаза: intensification');
    expect(pdf).toContain('· тяж');
    expect(pdf).toContain('Техника: пауза 2с &lt;b&gt;внизу&lt;/b&gt;');
    expect(pdf).toContain('Лопатки сведены');

    const html = buildProgramPrintHtmlFile(program);
    expect(html).toContain('фаза: intensification');
    expect(html).toContain('>тяж</span>');
    expect(html).toContain('Техника: пауза 2с &lt;b&gt;внизу&lt;/b&gt;');
    expect(html).toContain('Лопатки сведены');
    expect(html).not.toContain('<b>внизу</b>');
  });
});

describe('JSON-импорт снимает BOM', () => {
  it('пакетный импорт файла с \\uFEFF добавляет программу', async () => {
    saveUserProgram(createBlank('bb'), 'seed');
    const imported = createBlank('bb');
    imported.meta.title = 'BOM импорт';
    const payload = '\uFEFF' + JSON.stringify([imported]);

    const { container, unmount } = render(createElement(ProgramManagerPanelWithProvider));
    try {
      const input = container.querySelector(
        'input[type="file"][aria-label="Импортировать все программы из JSON"]',
      ) as HTMLInputElement | null;
      expect(input).not.toBeNull();
      fireEvent.change(input!, {
        target: { files: [new File([payload], 'programs-bom.json', { type: 'application/json' })] },
      });
      await waitFor(() => {
        expect(loadUserPrograms().some((p) => p.meta.title === 'BOM импорт')).toBe(true);
      });
    } finally {
      unmount();
    }
  });
});
