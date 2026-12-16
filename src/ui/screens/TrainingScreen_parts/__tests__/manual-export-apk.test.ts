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

function combatProgram(): UserProgram {
  const program = bbProgram();
  program.meta.direction = 'combat';
  program.combat = { ...program.bb!, direction: 'combat', combatMeta: { discipline: 'boxing' } };
  delete program.bb;
  return program;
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

  it('HTML печатает заметки тренера: экранирует теги и сохраняет перенос строки', () => {
    const program = bbProgram();
    program.meta.notes = 'Первая строка\n<b>вторая</b> & "кавычки"';
    const html = buildProgramPrintHtmlFile(program);
    expect(html).toContain('Заметки:');
    expect(html).toContain('Первая строка\n&lt;b&gt;вторая&lt;/b&gt; &amp; &quot;кавычки&quot;');
    expect(html).not.toContain('<b>вторая</b>');
    expect(html).toContain('white-space:pre-wrap');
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
