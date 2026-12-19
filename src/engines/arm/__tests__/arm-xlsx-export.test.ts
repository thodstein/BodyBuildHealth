/**
 * arm-xlsx-export.test.ts — бинарный XLSX ARM-плана (паритет с BB / Стронг+ТА):
 * листы «План», «Упражнения», «Методика», формульная защита строковых ячеек,
 * числовые значения остаются числами, downloadArmXlsx (.xlsx → .xls → false).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSXNS from 'xlsx';
import { buildArmXlsxBuffer, buildArmXlsxHtml, downloadArmXlsx } from '../arm-xlsx-export';
import { ArmPlanExportBlockedError } from '../arm-export.engine';
import { armExerciseWhy } from '../arm-exercise-why';
import { ARM_EVIDENCE_LEVEL_RU, ARM_METHODOLOGY_PRINCIPLES } from '../arm-methodology';
import type { ArmExercise, ArmPlan, ArmSession, ArmWeek } from '../arm-types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

function makeExercise(overrides: Partial<ArmExercise> = {}): ArmExercise {
  return {
    muscle: 'wrist_flexors',
    name: 'Сгибание кисти',
    role: 'primary',
    character: 'тяж',
    sets: 4,
    repsRange: [8, 12],
    rir: 2,
    workSets: [{ reps: 10, rir: 2, weight: 20, tempo: '2-0-1', holdSeconds: 15 }],
    comment: 'комментарий',
    exerciseId: 'wrist_curl_bb',
    ...overrides,
  };
}

function makeSession(
  day: number,
  sessionTag: string,
  exercises: ArmExercise[],
  character: ArmSession['character'] = 'тяж',
): ArmSession {
  return { day, weekOffset: 0, character, sessionTag, exercises };
}

function makeWeek(week: number, phase: ArmWeek['phase'], sessions: ArmSession[]): ArmWeek {
  return { week, phase, sessions };
}

function makePlan(weeks?: ArmWeek[]): ArmPlan {
  return {
    pattern: {
      id: 'arm_4_upper_lower',
      name: 'Верх/Низ 4×/нед',
      rotationDays: 7,
      sessionsPerRotation: 4,
      schedule: [],
      level: ['intermediate'],
      description: 'тест',
    },
    weeks: weeks || [
      makeWeek(1, 'accumulation', [
        makeSession(1, 'Upper', [
          makeExercise(),
          makeExercise({
            exerciseId: 'rolling_thunder',
            name: 'Rolling Thunder',
            muscle: 'grip_support',
            sets: 3,
            repsRange: [1, 1],
            rir: 1,
            workSets: [{ reps: 1, rir: 1, weight: 80, holdSeconds: 20 }],
            comment: '',
          }),
        ]),
        makeSession(
          2,
          'Grip',
          [
            makeExercise({
              exerciseId: 'unknown_ex_xyz',
              name: 'Неизвестное упражнение',
              muscle: 'grip_crush',
              sets: 2,
              repsRange: [10, 12],
              workSets: [{ reps: 12, rir: 0, weight: 15 }],
              comment: '',
            }),
          ],
          'памп',
        ),
      ]),
      makeWeek(2, 'intensification', [
        makeSession(1, 'Upper', [
          makeExercise(),
          makeExercise({
            exerciseId: 'rolling_thunder',
            name: 'Rolling Thunder',
            muscle: 'grip_support',
            sets: 3,
            repsRange: [1, 1],
            rir: 1,
            workSets: [{ reps: 1, rir: 1, weight: 85, holdSeconds: 20 }],
            comment: '',
          }),
        ]),
      ]),
    ],
    rotationMuscleVolume: {},
    rationale: ['тестовый план'],
    level: 'intermediate',
    discipline: 'armwrestling',
    technique: 'balanced',
    goal: 'strength',
  };
}

async function parseSheets(plan: ArmPlan): Promise<{ wb: any; plan: any[][]; ex: any[][]; meth: any[][] }> {
  const buf = await buildArmXlsxBuffer(plan);
  const wb = XLSX.read(buf, { type: 'array' });
  return {
    wb,
    plan: XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1, defval: '' }),
    ex: XLSX.utils.sheet_to_json(wb.Sheets['Упражнения'], { header: 1, defval: '' }),
    meth: XLSX.utils.sheet_to_json(wb.Sheets['Методика'], { header: 1, defval: '' }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ленивый импорт xlsx', () => {
  it('xlsx грузится динамически (await import), статического импорта/require нет', () => {
    const src = readFileSync(resolve(__dirname, '../arm-xlsx-export.ts'), 'utf8');
    // Код без комментариев: guard не должен цепляться за пояснения в шапке.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    expect(code).toMatch(/await\s+import\(\s*['"]xlsx['"]\s*\)/);
    expect(code).not.toMatch(/\bfrom\s+['"]xlsx['"]/);
    expect(code).not.toMatch(/\brequire\(\s*['"]xlsx['"]\s*\)/);
  });
});

describe('buildArmXlsxBuffer: листы, заголовки, строки', () => {
  it('возвращает настоящий XLSX (PK) и три листа в порядке План / Упражнения / Методика', async () => {
    const buf = await buildArmXlsxBuffer(makePlan());
    expect(buf).toBeInstanceOf(Uint8Array);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    const wb = XLSX.read(buf, { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Упражнения', 'Методика']);
  });

  it('«План»: заголовки из 12 колонок и по строке на упражнение в сессии в неделе', async () => {
    const { plan } = await parseSheets(makePlan());
    expect(plan[0]).toEqual([
      'Неделя',
      'Фаза',
      'День/сессия',
      'Упражнение',
      'Мышца',
      'Сеты',
      'Повторы',
      'RIR',
      'Вес кг',
      'Темп',
      'Холд с',
      'Комментарий',
    ]);
    // 2 упражнения + 1 упражнение + 2 упражнения = 5 строк + заголовок
    expect(plan.length).toBe(6);

    expect(plan[1]).toEqual([
      1,
      'накопление',
      'День 1 · Upper',
      'Сгибание кисти',
      'Сгибатели кисти (cup)',
      4,
      '8-12',
      2,
      20,
      '2-0-1',
      15,
      'комментарий',
    ]);
    // числа остаются числами (не строками)
    expect(typeof plan[1][0]).toBe('number');
    expect(typeof plan[1][5]).toBe('number');
    expect(typeof plan[1][7]).toBe('number');
    expect(typeof plan[1][8]).toBe('number');
    expect(typeof plan[1][10]).toBe('number');

    expect(plan[2][3]).toBe('Rolling Thunder');
    expect(plan[2][5]).toBe(3);
    expect(plan[2][6]).toBe('1-1');
    expect(plan[2][8]).toBe(80);
    expect(plan[2][10]).toBe(20);

    // неделя 2 и вторая сессия первой недели
    expect(plan[3][0]).toBe(1);
    expect(plan[3][2]).toBe('День 2 · Grip');
    expect(plan[3][3]).toBe('Неизвестное упражнение');
    expect(plan[4][0]).toBe(2);
    expect(plan[4][1]).toBe('интенсификация');
    expect(plan[5][0]).toBe(2);
    expect(plan[5][8]).toBe(85);
  });

  it('«Упражнения»: дедуп по exerciseId, порядок первого появления, why из armExerciseWhy и fallback «нет данных»', async () => {
    const { ex } = await parseSheets(makePlan());
    expect(ex[0]).toEqual([
      'Упражнение',
      'ID',
      'Мышца',
      'Что развивает',
      'Зачем в плане',
      'Ошибка',
      'Источник',
      'Техника (cues)',
      'Темп/пауза',
    ]);
    // 3 уникальных упражнения + заголовок (повторы по неделям не дублируются)
    expect(ex.length).toBe(4);
    expect(ex[1][1]).toBe('wrist_curl_bb');
    expect(ex[2][1]).toBe('rolling_thunder');
    expect(ex[3][1]).toBe('unknown_ex_xyz');

    const w1 = armExerciseWhy('wrist_curl_bb')!;
    expect(ex[1][3]).toBe(w1.what);
    expect(ex[1][4]).toBe(w1.why);
    expect(ex[1][5]).toBe(w1.mistakes);
    expect(ex[1][6]).toBe(w1.source);
    expect(ex[1][7]).toBe(w1.cues.join('; '));
    expect(ex[1][8]).toBe(w1.tempo);

    const w2 = armExerciseWhy('rolling_thunder')!;
    expect(ex[2][3]).toBe(w2.what);
    expect(ex[2][4]).toBe(w2.why);
    expect(ex[2][5]).toBe(w2.mistakes);
    expect(ex[2][6]).toBe(w2.source);
    expect(ex[2][7]).toBe(w2.cues.join('; '));
    expect(ex[2][8]).toBe(w2.tempo);

    // неизвестный id — честный fallback без выдуманного текста
    expect(ex[3][3]).toBe('нет данных');
    expect(ex[3][4]).toBe('нет данных');
    expect(ex[3][5]).toBe('нет данных');
    expect(ex[3][6]).toBe('нет данных');
    expect(ex[3][7]).toBe('нет данных');
    expect(ex[3][8]).toBe('нет данных');
  });

  it('«Методика»: строки из ARM_METHODOLOGY_PRINCIPLES (title/text/source/level)', async () => {
    const { meth } = await parseSheets(makePlan());
    expect(meth[0]).toEqual(['Тема', 'Что и почему', 'Источник', 'Уровень']);
    expect(meth.length).toBe(ARM_METHODOLOGY_PRINCIPLES.length + 1);
    ARM_METHODOLOGY_PRINCIPLES.forEach((p, i) => {
      expect(meth[i + 1][0]).toBe(p.title);
      expect(meth[i + 1][1]).toBe(p.text);
      expect(meth[i + 1][2]).toBe(p.source);
      expect(meth[i + 1][3]).toBe(ARM_EVIDENCE_LEVEL_RU[p.level]);
    });
    const all = meth.flat().join('\n');
    expect(all).toContain('PMID 33996446');
  });

  it('формульная защита: имена/комментарии/темп с = + - @ получают ведущий апостроф, числа не меняются', async () => {
    const evil = [
      makeExercise({
        exerciseId: undefined,
        name: "=CMD|' /C calc'!A0",
        comment: '=HYPERLINK("http://evil")',
        workSets: [{ reps: 10, rir: 2, weight: 20, tempo: '@tempo', holdSeconds: 10 }],
      }),
      makeExercise({ exerciseId: undefined, name: '+5 кг', workSets: [{ reps: 10, rir: 2, weight: -5 }] }),
      makeExercise({ exerciseId: undefined, name: '-5% объёма', workSets: [{ reps: 10, rir: 2, weight: 15 }] }),
      makeExercise({ exerciseId: undefined, name: '@handle', workSets: [{ reps: 10, rir: 2, weight: 15 }] }),
    ];
    const plan = makePlan([makeWeek(1, 'accumulation', [makeSession(1, 'Upper', evil)])]);
    const { plan: sheet, ex } = await parseSheets(plan);

    expect(String(sheet[1][3]).startsWith("'=")).toBe(true);
    expect(sheet[1][3]).toBe("'=CMD|' /C calc'!A0");
    expect(String(sheet[1][11]).startsWith("'=")).toBe(true);
    expect(sheet[1][9]).toBe("'@tempo");
    expect(String(sheet[2][3]).startsWith("'+")).toBe(true);
    expect(String(sheet[3][3]).startsWith("'-")).toBe(true);
    expect(sheet[4][3]).toBe("'@handle");

    // числа остаются числами, включая отрицательный вес
    expect(sheet[2][8]).toBe(-5);
    expect(typeof sheet[2][8]).toBe('number');
    expect(typeof sheet[1][5]).toBe('number');
    expect(sheet[1][8]).toBe(20);

    // лист «Упражнения» тоже не отдаёт сырую формулу
    expect(String(ex[1][0]).startsWith("'=")).toBe(true);
  });

  it('workSets[0] опционален: пустой workSets не роняет экспорт', async () => {
    const plan = makePlan([
      makeWeek(1, 'deload', [
        makeSession(1, 'Upper', [
          makeExercise({ exerciseId: 'wrist_curl_bb', workSets: [], tempoSpec: '3-0-3', holdSeconds: 25 }),
        ]),
      ]),
    ]);
    const { plan: sheet } = await parseSheets(plan);
    expect(sheet.length).toBe(2);
    expect(sheet[1][9]).toBe('3-0-3');
    expect(sheet[1][10]).toBe(25);
    expect(sheet[1][8]).toBe('');
  });
});

/** jsdom Blob не имеет .text() — читаем через FileReader. */
function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob, 'utf-8');
  });
}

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

describe('downloadArmXlsx: .xlsx → HTML-XLS → false', () => {
  it('пишет .xlsx (MIME spreadsheetml, имя arm_plan_<pattern>_<N>w.xlsx) и возвращает "xlsx"', async () => {
    const m = mockDownloads();
    try {
      const res = await downloadArmXlsx(makePlan());
      expect(res).toBe('xlsx');
      expect(m.blobs).toHaveLength(1);
      expect(m.blobs[0].type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(m.blobs[0].size).toBeGreaterThan(1000);
      expect(m.downloads).toHaveLength(1);
      expect(m.downloads[0].download).toBe('arm_plan_arm_4_upper_lower_2w.xlsx');
      expect(m.downloads[0].href).toBe('blob:test-1');
    } finally {
      m.restore();
    }
  });

  it('без id паттерна имя файла = arm_plan_plan_<N>w.xlsx', async () => {
    const m = mockDownloads();
    try {
      const plan = makePlan();
      plan.pattern = { ...plan.pattern, id: '' };
      expect(await downloadArmXlsx(plan)).toBe('xlsx');
      expect(m.downloads[0].download).toBe('arm_plan_plan_2w.xlsx');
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
      const res = await downloadArmXlsx(makePlan());
      expect(spy).toHaveBeenCalled();
      expect(res).toBe('xls');
      expect(m.blobs).toHaveLength(1);
      expect(m.blobs[0].type).toContain('application/vnd.ms-excel');
      expect(m.blobs[0].size).toBeGreaterThan(500);
      expect(m.downloads).toHaveLength(1);
      expect(m.downloads[0].download).toBe('arm_plan_arm_4_upper_lower_2w.xls');
    } finally {
      spy?.mockRestore();
      m.restore();
    }
  });

  it('HTML-XLS фолбэк экранирует разметку и формульные ячейки', async () => {
    const plan = makePlan([
      makeWeek(1, 'accumulation', [
        makeSession(1, 'Upper', [makeExercise({ name: '<script>alert(1)</script>', comment: '=CMD' })]),
      ]),
    ]);
    const m = mockDownloads();
    let spy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      spy = vi.spyOn(XLSX.utils, 'book_new').mockImplementation(() => {
        throw new Error('boom');
      });
      const res = await downloadArmXlsx(plan);
      expect(res).toBe('xls');
      const blob = m.blobs[m.blobs.length - 1];
      const text = await readBlobText(blob);
      expect(text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(text).not.toContain('<script>alert(1)</script>');
      expect(text).toContain("'=CMD");
    } finally {
      spy?.mockRestore();
      m.restore();
    }
    const html = buildArmXlsxHtml(plan);
    expect(html).toContain('&lt;script&gt;');
  });

  it('если не удалось ни XLSX, ни фолбэк — возвращает false (UI не врёт)', async () => {
    const m = mockDownloads();
    let spy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      spy = vi.spyOn(XLSX.utils, 'book_new').mockImplementation(() => {
        throw new Error('boom');
      });
      m.setThrowCreate(true);
      expect(await downloadArmXlsx(makePlan())).toBe(false);
      expect(m.blobs).toHaveLength(0);
      expect(m.downloads).toHaveLength(0);
    } finally {
      spy?.mockRestore();
      m.restore();
    }
  });

  it('jsdom-safe: без URL.createObjectURL не бросает, а возвращает false', async () => {
    const origCreate = URL.createObjectURL;
    try {
      URL.createObjectURL = undefined as any;
      await expect(downloadArmXlsx(makePlan())).resolves.toBe(false);
    } finally {
      URL.createObjectURL = origCreate;
    }
  });

  it('гейт экспорта: safety-blocked план бросает ArmPlanExportBlockedError (buffer, html и download)', async () => {
    const plan: any = makePlan();
    plan.validation = { status: 'blocked', blocked: ['Острая боль — тренировка запрещена'], errors: [] };
    await expect(buildArmXlsxBuffer(plan)).rejects.toThrow(ArmPlanExportBlockedError);
    expect(() => buildArmXlsxHtml(plan)).toThrow(ArmPlanExportBlockedError);
    await expect(downloadArmXlsx(plan)).rejects.toThrow(ArmPlanExportBlockedError);
  });

  it('ошибки validation (errors[]) тоже блокируют XLSX/HTML, MRV-overflow — нет', async () => {
    const planErr: any = makePlan();
    planErr.validation = { status: 'ok', blocked: [], errors: ['Структурная ошибка'] };
    await expect(buildArmXlsxBuffer(planErr)).rejects.toThrow(ArmPlanExportBlockedError);
    expect(() => buildArmXlsxHtml(planErr)).toThrow(ArmPlanExportBlockedError);

    const planMrv: any = makePlan();
    planMrv.validation = { status: 'blocked', blocked: [], errors: [] };
    await expect(buildArmXlsxBuffer(planMrv)).resolves.toBeInstanceOf(Uint8Array);
    expect(() => buildArmXlsxHtml(planMrv)).not.toThrow();
  });

  it('неизвестный/устаревший exerciseId падает на поиск по имени каталога (как UI/print)', async () => {
    const plan = makePlan([
      makeWeek(1, 'accumulation', [
        makeSession(1, 'Upper', [makeExercise({ exerciseId: 'stale_unknown_id', name: 'Сгибание кисти со штангой' })]),
      ]),
    ]);
    const { ex } = await parseSheets(plan);
    expect(ex[1][1]).toBe('stale_unknown_id');
    expect(ex[1][3]).not.toBe('нет данных');
  });
});
