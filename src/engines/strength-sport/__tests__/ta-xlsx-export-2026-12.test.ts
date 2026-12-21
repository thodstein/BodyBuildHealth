/**
 * ta-xlsx-export-2026-12.test.ts — бинарный XLSX экспорт плана Стронг+ТА:
 * настоящий .xlsx (PK-сигнатура) с листами «План», «Упражнения», «Методика»,
 * формульная защита строковых ячеек и сохранность HTML-XLS фолбэка.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as XLSXNS from 'xlsx';
import {
  buildStrengthXlsxBuffer,
  buildStrengthXlsxHtml,
  downloadStrengthXlsx,
  strengthExportRows,
} from '../strength-sport-export';
import { exerciseWhy } from '../strength-sport-exercise-why';
import { taMethodologyRows } from '../strength-sport-ta-methodology';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportWeek,
} from '../strength-sport.types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

function makeExercise(id: string, name: string): StrengthSportExercise {
  return {
    id,
    name,
    group: 'olympic',
    pattern: 'snatch',
    role: 'primary',
    character: 'тяж',
    sets: 3,
    reps: '3',
    rir: 2,
    weight: 60,
    workSets: [{ weight: 60, reps: 3, rir: 2, pct: 75 }],
    tempo: '',
    restSeconds: 120,
    comment: '',
  };
}

function makeSession(exercises: StrengthSportExercise[], day = 1, week = 1): StrengthSportSession {
  return {
    day,
    week,
    date: '2026-12-07',
    sessionTag: 'snatch_day',
    character: 'тяж',
    exercises,
  };
}

function makePlan(
  exercises: StrengthSportExercise[] = [
    makeExercise('snatch', 'Рывок'),
    makeExercise('back_squat', 'Присед'),
    makeExercise('snatch', 'Рывок'),
  ],
  mode: StrengthSportPlan['mode'] = 'weightlifting',
): StrengthSportPlan {
  const input = {
    mode,
    goal: 'strength' as const,
    level: 'intermediate' as const,
    weeks: 1,
    daysPerWeek: 1,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    startDate: '2026-12-07',
  };
  const week: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    totalSets: 9,
    deload: false,
    taper: false,
    sessions: [makeSession(exercises)],
  };
  return {
    id: 'ta-xlsx-2026-12',
    mode,
    goal: input.goal,
    level: input.level,
    weeks: 1,
    patternId: 'xlsx-2026-12',
    weeksData: [week],
    workMax: input.workMax,
    rationale: ['test'],
    inputSnapshot: input,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

/** Моки скачивания: Blob-URL, клик якоря; фиксируем Blob и атрибуты download/href. */
function mockDownloads() {
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  const origClick = HTMLAnchorElement.prototype.click;
  const blobs: Blob[] = [];
  const downloads: { href: string; download: string }[] = [];
  let throwCreate = false;
  URL.createObjectURL = ((b: Blob) => {
    if (throwCreate) throw new Error('no blob url');
    blobs.push(b);
    return `blob:test-${blobs.length}`;
  }) as any;
  URL.revokeObjectURL = (() => {}) as any;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    downloads.push({ href: this.href, download: this.download });
  } as any;
  return {
    blobs,
    downloads,
    setThrowCreate: (v: boolean) => {
      throwCreate = v;
    },
    restore: () => {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    },
  };
}

function parseSheets(plan: StrengthSportPlan): {
  wb: any;
  plan: any[][];
  ex: any[][];
  meth: any[][];
  expl: any[][];
} {
  const buf = buildStrengthXlsxBuffer(plan);
  const wb = XLSX.read(buf, { type: 'array' });
  return {
    wb,
    plan: XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1, defval: '' }),
    ex: XLSX.utils.sheet_to_json(wb.Sheets['Упражнения'], { header: 1, defval: '' }),
    meth: XLSX.utils.sheet_to_json(wb.Sheets['Методика'], { header: 1, defval: '' }),
    expl: XLSX.utils.sheet_to_json(wb.Sheets['Пояснения'], { header: 1, defval: '' }),
  };
}

describe('бинарный XLSX экспорта Стронг+ТА', () => {
  it('возвращает настоящий zip (PK) в Uint8Array и листы в нужном порядке', () => {
    const buf = buildStrengthXlsxBuffer(makePlan());
    expect(buf).toBeInstanceOf(Uint8Array);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    const wb = XLSX.read(buf, { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Упражнения', 'Методика', 'Происхождение', 'Пояснения']);
  });

  it('лист «План»: 16 колонок и значения совпадают со strengthExportRows', () => {
    const plan = makePlan();
    const rows = strengthExportRows(plan);
    const { plan: sheet } = parseSheets(plan);
    expect(sheet[0]).toHaveLength(16);
    expect(sheet[0]).toEqual([
      'Неделя',
      'Фаза',
      'День',
      'Тренировка',
      'Характер',
      'Упражнение',
      'Сеты',
      'Повторы',
      'Вес',
      '%ПМ',
      'RIR',
      'Темп',
      'Отдыхс',
      'Дист',
      'ВремяCap',
      'Комментарий',
    ]);
    expect(sheet.length).toBe(rows.length + 1);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const row = sheet[i + 1];
      expect(row[0]).toBe(r.week);
      expect(row[1]).toBe(r.phase);
      expect(row[2]).toBe(r.day);
      expect(row[3]).toBe(r.tag);
      expect(row[4]).toBe(r.character);
      expect(row[5]).toBe(r.exercise);
      expect(row[6]).toBe(r.sets);
      expect(row[7]).toBe(r.reps);
      expect(row[8]).toBe(r.weight);
      expect(row[9]).toBe(r.pct);
      expect(row[10]).toBe(r.rir);
      expect(row[11]).toBe(r.tempo);
      expect(row[12]).toBe(r.rest);
      expect(row[15]).toBe(r.comment);
    }
  });

  it('лист «Упражнения»: дедуп по id, порядок первого появления, why из exerciseWhy', () => {
    const plan = makePlan();
    const { ex } = parseSheets(plan);
    expect(ex[0]).toEqual([
      'Упражнение',
      'ID',
      'Семейство',
      'Что развивает',
      'Зачем в плане',
      'Техника',
      'Ошибка',
      'Порядок в сессии',
      'Прогрессия',
      'Источник',
    ]);
    expect(ex[0]).toContain('Зачем в плане');
    // snatch + back_squat; дубль snatch не даёт второй строки
    expect(ex.length).toBe(3);
    expect(ex.slice(1).map((r) => r[1])).toEqual(['snatch', 'back_squat']);
    const snatch = ex[1];
    expect(snatch[0]).toBe('Рывок');
    expect(snatch[2]).toBe(exerciseWhy('snatch')!.familyLabel);
    expect(snatch[4]).toBe(exerciseWhy('snatch')!.why);
    expect(String(snatch[4])).toContain('Соревновательное упражнение №1');
    expect(snatch[9]).toBe(exerciseWhy('snatch')!.source);
  });

  it('лист «Упражнения»: неизвестный/пустой id пропускаются, план без описаний — только шапка', () => {
    const unknown = makePlan([
      makeExercise('unknown_id_xyz', 'X'),
      makeExercise('', 'NoId'),
      makeExercise('snatch', 'Рывок'),
    ]);
    const { ex } = parseSheets(unknown);
    expect(ex.length).toBe(2);
    expect(ex[1][1]).toBe('snatch');

    const empty = makePlan([]);
    const parsed = parseSheets(empty);
    expect(parsed.ex.length).toBe(1);
    expect(parsed.ex[0]).toHaveLength(10);
  });

  it('лист «Методика»: weightlifting без стронг-строки, strongman — с ней', () => {
    const wl = makePlan(undefined, 'weightlifting');
    const wlSheet = parseSheets(wl).meth;
    expect(wlSheet[0]).toEqual(['Тема', 'Что и почему', 'Источник']);
    expect(wlSheet.length).toBe(taMethodologyRows('weightlifting').length + 1);
    const wlText = wlSheet.flat().join('\n');
    expect(wlText).toContain('Фазы и блоки');
    expect(wlText).not.toContain('Стронг-ивенты');

    const sm = makePlan(undefined, 'strongman');
    const smSheet = parseSheets(sm).meth;
    expect(smSheet.length).toBe(taMethodologyRows('strongman').length + 1);
    expect(smSheet.length).toBe(wlSheet.length + 1);
    expect(smSheet.flat().join('\n')).toContain('Стронг-ивенты');
  });

  it('формульная защита: имя упражнения с = в XLSX начинается с апострофа', () => {
    const evil = makePlan([makeExercise('back_squat', '=HYPERLINK("http://evil")')]);
    const { plan } = parseSheets(evil);
    const nameCell = String(plan[1][5]);
    expect(nameCell.startsWith("'=")).toBe(true);
    expect(nameCell.startsWith('=')).toBe(false);
    // число не превращается в строку с префиксом
    expect(plan[1][8]).toBe(60);
  });

  it('формульная защита для + - @, числовой вес остаётся числом, колонки Дист/ВремяCap', () => {
    const carry = {
      ...makeExercise('farmers_walk_heavy', '+5 кг переноска'),
      weight: -5,
      workSets: [{ weight: -5, reps: '20м', rir: 2, pct: 80, distanceM: 20, timeCapS: 60 } as any],
    } as StrengthSportExercise;
    const plan = makePlan([makeExercise('back_squat', '-5% объёма'), makeExercise('snatch', '@handle'), carry]);
    const { plan: sheet } = parseSheets(plan);
    expect(String(sheet[1][5]).startsWith("'-")).toBe(true);
    expect(String(sheet[2][5]).startsWith("'@")).toBe(true);
    expect(String(sheet[3][5]).startsWith("'+")).toBe(true);
    // отрицательное число не превращается в строку с апострофом
    expect(sheet[3][8]).toBe(-5);
    expect(typeof sheet[3][8]).toBe('number');
    // Дист и ВремяCap заполняются из workSets[0]
    expect(sheet[3][13]).toBe(20);
    expect(sheet[3][14]).toBe(60);
  });

  it('лист «Пояснения»: additive 5-й лист L0–L3 с колонками и строками', () => {
    const plan = makePlan();
    const { expl } = parseSheets(plan);
    expect(expl[0]).toEqual(['Уровень', 'Название', 'Кратко', 'Детали', 'Источник', 'Уровень доказательности']);
    expect(expl.length).toBeGreaterThan(1);
    expect(expl[1][0]).toBe('L0 · план');
    expect(expl.slice(1).map((r) => r[0])).toEqual(
      expect.arrayContaining(['L1 · неделя', 'L2 · день', 'L3 · упражнение']),
    );
    expect(expl[1].join('\n')).toContain('mrvMult = 1.00');
    expect(String(expl[1][5])).toContain('экспертное/правила');
  });

  it('регресс: buildStrengthXlsxHtml по-прежнему отдаёт HTML-таблицу на 16 колонок', () => {
    const plan = makePlan();
    const rows = strengthExportRows(plan);
    const html = buildStrengthXlsxHtml(plan);
    expect(typeof html).toBe('string');
    expect(html).toContain('<table');
    const mainStart = html.indexOf('<table border="1">');
    expect(mainStart).toBeGreaterThan(-1);
    const mainTable = html.slice(mainStart, html.indexOf('</table>', mainStart));
    expect((mainTable.match(/<th /g) || []).length).toBe(16);
    expect((mainTable.match(/<td /g) || []).length).toBe(rows.length * 16);
    expect(html).toContain('data-xlsx-explanations="1"');
    expect(html).toContain('Уровень доказательности');
  });
});

describe('downloadStrengthXlsx: бинарный .xlsx, фолбэк HTML-XLS и честный результат для тоста', () => {
  it('пишет .xlsx (MIME spreadsheetml, имя .xlsx) и возвращает "xlsx"', async () => {
    const m = mockDownloads();
    try {
      const res = await downloadStrengthXlsx(makePlan());
      expect(res).toBe('xlsx');
      expect(m.blobs).toHaveLength(1);
      expect(m.blobs[0].type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(m.blobs[0].size).toBeGreaterThan(1000);
      expect(m.downloads).toHaveLength(1);
      expect(m.downloads[0].download).toBe('strength_weightlifting_1w.xlsx');
      expect(m.downloads[0].href).toBe('blob:test-1');
    } finally {
      m.restore();
    }
  });

  it('при сбое сборки XLSX — фолбэк на HTML-XLS (.xls) и возврат "xls"', async () => {
    const m = mockDownloads();
    let spy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      spy = vi.spyOn(XLSX.utils, 'book_new').mockImplementation(() => {
        throw new Error('xlsx boom');
      });
      const res = await downloadStrengthXlsx(makePlan());
      expect(spy).toHaveBeenCalled();
      expect(res).toBe('xls');
      expect(m.blobs).toHaveLength(1);
      expect(m.blobs[0].type).toContain('application/vnd.ms-excel');
      expect(m.blobs[0].size).toBeGreaterThan(500);
      expect(m.downloads).toHaveLength(1);
      expect(m.downloads[0].download).toBe('strength_weightlifting_1w.xls');
    } finally {
      spy?.mockRestore();
      m.restore();
    }
  });

  it('если не удалось ни XLSX, ни фолбэк — возвращает false (UI не врёт про XLSX)', async () => {
    const m = mockDownloads();
    let spy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      spy = vi.spyOn(XLSX.utils, 'book_new').mockImplementation(() => {
        throw new Error('boom');
      });
      m.setThrowCreate(true);
      expect(await downloadStrengthXlsx(makePlan())).toBe(false);
      expect(m.blobs).toHaveLength(0);
      expect(m.downloads).toHaveLength(0);
    } finally {
      spy?.mockRestore();
      m.restore();
    }
  });
});
