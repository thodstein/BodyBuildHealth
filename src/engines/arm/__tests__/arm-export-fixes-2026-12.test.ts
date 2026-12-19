/**
 * arm-export-fixes-2026-12.test.ts — wave 14: защита экспорта ARM.
 * Валидатор (битые поля без throw), print HTML (экранирование всех полей плана),
 * ICS (локальный DTSTART без UTC-сдвига, детерминизм, RFC 5545 экранирование и
 * складывание строк), CSV/XLSX (формульные префиксы TAB/CR/LF, имя файла),
 * armlift-ICS (DTSTAMP с Z, складывание).
 */
import { describe, it, expect } from 'vitest';
import * as XLSXNS from 'xlsx';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { validateArmPlan } from '../arm-validator.engine';
import { buildArmIcs, buildArmPlanCsv, buildArmPrintHtml, buildArmProSummaryHtml } from '../arm-export.engine';
import { buildArmliftIcs } from '../armlift-ics.engine';
import { buildArmXlsxBuffer, downloadArmXlsx } from '../arm-xlsx-export';
import type { ArmExercise } from '../arm-types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;
const UTF8 = new TextEncoder();

function basePlan(): any {
  const p: any = buildArmPlan({
    discipline: 'armwrestling',
    patternId: 'arm_3_full',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks: 2,
  });
  return finalizeArmPlan(p, { level: 'intermediate' });
}

function compactPlan(weeks: any[]): any {
  return {
    pattern: { id: 'arm_test', name: 'Тест' },
    weeks,
    rotationMuscleVolume: {},
    rationale: ['тест'],
    level: 'intermediate',
    discipline: 'armwrestling',
    technique: 'balanced',
  };
}

function ex(over: Partial<ArmExercise> = {}): any {
  return {
    muscle: 'wrist_flexors',
    name: 'Сгибание кисти',
    role: 'primary',
    character: 'тяж',
    sets: 3,
    repsRange: [8, 12],
    rir: 2,
    workSets: [{ reps: 10, rir: 2, weight: 20 }],
    ...over,
  };
}

function sess(day: any, tag: string, exercises: any[]): any {
  return { day, weekOffset: 0, character: 'тяж', sessionTag: tag, exercises };
}

function week(weekNo: any, phase: any, sessions: any[]): any {
  return { week: weekNo, phase, sessions };
}

function unfoldIcs(ics: string): string {
  return ics.replace(/\r\n[ \t]/g, '');
}

describe('arm-validator — защита от битых полей', () => {
  it('не-массив safetyWarnings не роняет валидатор', () => {
    const plan = { ...basePlan(), safetyWarnings: 'нет безопасного упражнения' };
    let v: any;
    expect(() => {
      v = validateArmPlan(plan);
    }).not.toThrow();
    expect(v.valid).toBe(true);
    expect(Array.isArray(v.warnings)).toBe(true);
  });

  it('битые weeks/sessions/exercises (не массивы) и null-план — без throw', () => {
    const plan: any = {
      ...basePlan(),
      safetyWarnings: { not: 'array' },
      weeks: [
        { week: 1, phase: 'accumulation', sessions: 'oops' },
        { week: 2, phase: 'accumulation', sessions: [{ day: 1, sessionTag: 'A', exercises: { bad: true } }] },
      ],
    };
    let v: any;
    expect(() => {
      v = validateArmPlan(plan);
    }).not.toThrow();
    expect(v).toBeTruthy();
    expect(Array.isArray(v.errors)).toBe(true);
    expect(Array.isArray(v.warnings)).toBe(true);
    expect(() => validateArmPlan({ weeks: 'nope', safetyWarnings: 42 } as any)).not.toThrow();
    expect(() => validateArmPlan(null as any)).not.toThrow();
  });

  it('не-строковые элементы safetyWarnings игнорируются (без throw)', () => {
    const plan = {
      ...basePlan(),
      safetyWarnings: [
        123,
        {
          toString() {
            throw new Error('bad toString');
          },
        },
        'ограничен по локтю',
      ],
    };
    let v: any;
    expect(() => {
      v = validateArmPlan(plan);
    }).not.toThrow();
    expect(v.warnings.some((w: string) => w.includes('ограничен по локтю'))).toBe(true);
  });
});

describe('buildArmPrintHtml — XSS и битые поля', () => {
  it('экранирует строковые значения числовых на вид полей, имён и заметок', () => {
    const plan: any = compactPlan([
      week('<b>1</b>', '<script>alert(4)</script>', [
        sess('<i>1</i>', 'A', [
          ex({
            name: '<img src=x onerror=alert(1)>',
            sets: '<b>3</b>' as any,
            repsRange: ['<u>8</u>', '<s>12</s>'] as any,
            rir: '<em>2</em>' as any,
            holdSeconds: '<mark>5</mark>' as any,
            comment: '<script>alert(2)</script>',
            workingAngle: { elbowDeg: '<b>90</b>', direction: '<i>in</i>', wrist: 'flexed', forearm: 'neutral' } as any,
            warmupSets: [{ load: '<b>40</b>', reps: '<i>10</i>' }] as any,
            workSets: [{ reps: 10, rir: 2, weight: 20 }],
          }),
        ]),
      ]),
    ]);
    plan.rationale = ['<script>alert(3)</script>'];
    plan.weeks[0].note = '<img src=y onerror=alert(5)>';
    plan.pattern.name = 'План<script>alert(6)</script>';
    plan.pattern.id = '<svg onload=alert(7)>';

    const html = buildArmPrintHtml(plan);
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x onerror');
    expect(html).not.toContain('<img src=y onerror');
    expect(html).not.toContain('<svg onload');
    expect(html).not.toContain('<b>3</b>');
    expect(html).not.toContain('<b>1</b>');
    expect(html).not.toContain('<i>1</i>');
    expect(html).not.toContain('<u>8</u>');
    expect(html).not.toContain('<b>90</b>');
    expect(html).not.toContain('<b>40</b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;3&lt;/b&gt;');
    expect(html).toContain('&lt;script&gt;alert(6)&lt;/script&gt;');
    expect(html).toContain('&lt;b&gt;1&lt;/b&gt;');
    expect(html).toContain('&lt;i&gt;1&lt;/i&gt;');
  });

  it('битый план (нет массивов/полей) — без throw, повторы «—»', () => {
    const bad: any = {
      pattern: null,
      rationale: 'not-array',
      weeks: [
        { week: 1, phase: 'accumulation', sessions: 'x' },
        {
          week: 2,
          phase: 'unknown',
          sessions: [
            { day: 1, sessionTag: 'A', character: 'тяж', exercises: [{ name: 'X', sets: 3 }] },
            { day: 2, sessionTag: 'B', character: 'тяж', exercises: 'bad' },
          ],
        },
      ],
    };
    let html = '';
    expect(() => {
      html = buildArmPrintHtml(bad);
    }).not.toThrow();
    expect(html).toContain('X');
    expect(html).toContain('— RIR');
    expect(() => buildArmPrintHtml({} as any)).not.toThrow();
    expect(() => buildArmPrintHtml(null as any)).not.toThrow();
  });

  it('PRO-сводка печати экранирует ВСЕ поля (включая числовые/спарринг из снимка)', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const html = buildArmProSummaryHtml({
      waf: {
        ageGroup: evil,
        weightClass: evil,
        entries: evil,
        weighInNote: evil,
        approxNote: evil,
        eligibilityNote: evil,
        weightNote: evil,
      },
      bilateral: { asymmetryPct: evil, weakArm: evil, weakSets: evil, strongSets: evil },
      cut: { note: evil },
      cycle: { name: evil, weeks: evil, fit: evil, taperPreset: evil },
      medley: { name: evil, best: [evil], total: evil },
      coc: { working: evil, challenge: evil },
      regimen: { lines: [evil] },
      supermatch: { rounds: evil, tutSec: evil },
      sparring: { intensityPct: evil, allowed: true },
      attempts: { implement: evil, attempts: [evil], wrPct: evil },
      autoreg: { volumeMult: evil, rirShift: evil },
    } as any);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('PRO-сводка тренера');
  });
});

describe('buildArmIcs — локальная дата, детерминизм, RFC 5545', () => {
  it('DTSTART — локальная дата VALUE=DATE без UTC-сдвига; DTSTAMP в UTC с Z', () => {
    const plan = compactPlan([
      week(1, 'accumulation', [sess(1, 'Upper', [ex()]), sess(2, 'Grip', [ex()])]),
      week(2, 'intensification', [sess(1, 'Upper', [ex()])]),
    ]);
    const ics = buildArmIcs(plan, '2026-09-01');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260901');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260902');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260908');
    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
    // никаких timed DTSTART с UTC-сдвигом
    expect(ics).not.toMatch(/DTSTART[^;\r\n]*:\d{8}T/);
  });

  it('детерминизм: два вызова дают одинаковый ICS', () => {
    const plan = basePlan();
    expect(buildArmIcs(plan, '2026-09-01')).toBe(buildArmIcs(plan, '2026-09-01'));
  });

  it('без валидной даты старта — минимальный детерминированный VCALENDAR без VEVENT', () => {
    const plan = basePlan();
    const ics = buildArmIcs(plan);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).not.toContain('BEGIN:VEVENT');
    expect(buildArmIcs(plan)).toBe(ics);
    expect(buildArmIcs(plan, '2026-02-31')).toBe(ics);
  });

  it('fallback на inputSnapshot.planStartWeek / planStartDate', () => {
    const plan = compactPlan([week(1, 'accumulation', [sess(1, 'A', [ex()])])]);
    plan.inputSnapshot = { planStartWeek: '2026-09-01' };
    expect(buildArmIcs(plan)).toContain('DTSTART;VALUE=DATE:20260901');

    const plan2 = compactPlan([week(1, 'accumulation', [sess(1, 'A', [ex()])])]);
    plan2.inputSnapshot = { planStartDate: '2026-09-01' };
    expect(buildArmIcs(plan2)).toContain('DTSTART;VALUE=DATE:20260901');
  });

  it('складывание длинных строк ≤75 октетов UTF-8, продолжение с пробела', () => {
    const longTitle = 'Очень длинный русский заголовок тренировки '.repeat(4).trim();
    const longComment = 'Комментарий '.repeat(12).trim();
    const plan = compactPlan([
      week(1, 'accumulation', [sess(1, longTitle, [ex({ name: longTitle, comment: longComment })])]),
    ]);
    const ics = buildArmIcs(plan, '2026-09-01');
    const lines = ics.split('\r\n');
    for (const line of lines) {
      expect(UTF8.encode(line).length).toBeLessThanOrEqual(75);
    }
    const summaryIdx = lines.findIndex((l) => l.startsWith('SUMMARY:'));
    expect(summaryIdx).toBeGreaterThan(-1);
    expect(lines[summaryIdx + 1].startsWith(' ')).toBe(true);
    const unfolded = unfoldIcs(ics);
    expect(unfolded).toContain(longTitle);
    expect(unfolded).toContain(longComment);
  });

  it('экранирование TEXT: backslash, ;, ,, CR/LF', () => {
    const plan = compactPlan([week(1, 'accumulation', [sess(1, 'A', [ex({ name: 'A\\B;C,D', comment: 'E\rF\nG' })])])]);
    const ics = buildArmIcs(plan, '2026-09-01');
    const unfolded = unfoldIcs(ics);
    expect(unfolded).toContain('A\\\\B\\;C\\,D');
    expect(unfolded).toContain('E\\nF\\nG');
    for (const line of ics.split('\r\n')) {
      expect(line).not.toContain('\r');
      expect(line).not.toContain('\n');
    }
  });

  it('битые weeks/sessions/exercises и поля — без throw', () => {
    const broken: any = {
      ...compactPlan([]),
      pattern: null,
      weeks: [
        { week: 1, phase: 'accumulation', sessions: 'oops' },
        {
          week: 2,
          phase: 'accumulation',
          sessions: [{ day: '<b>1</b>', sessionTag: 'A', character: 'тяж', exercises: { bad: 1 } }],
        },
      ],
    };
    let ics = '';
    expect(() => {
      ics = buildArmIcs(broken, '2026-09-01');
    }).not.toThrow();
    expect(ics).toContain('BEGIN:VCALENDAR');
    for (const line of ics.split('\r\n')) {
      expect(line).not.toMatch(/[\r\n]/);
    }
  });
});

describe('buildArmPlanCsv — формулы и битые поля', () => {
  it('префикс формул включает TAB/CR/LF', () => {
    const plan = compactPlan([
      week(1, 'accumulation', [sess(1, 'A', [ex({ name: '\t=CMD()', comment: '\n+SUM(A1)', tempoSpec: '\r-1' })])]),
    ]);
    const csv = buildArmPlanCsv(plan);
    expect(csv).toContain(`"'\t=CMD()"`);
    expect(csv).toContain(`"'\n+SUM(A1)"`);
    expect(csv).toContain(`"'\r-1"`);
  });

  it('битые weeks/sessions/exercises/repsRange/workSets — без throw', () => {
    const broken: any = {
      weeks: [
        { week: 1, phase: 'accumulation', sessions: 'x' },
        {
          week: 2,
          phase: 'accumulation',
          sessions: [{ day: 1, exercises: [{ name: 'X', sets: 3, repsRange: 'oops', workSets: 'bad' }] }],
        },
      ],
    };
    let csv = '';
    expect(() => {
      csv = buildArmPlanCsv(broken);
    }).not.toThrow();
    expect(csv.charCodeAt(0)).toBe(65279);
    expect(csv).toContain('X');
  });
});

describe('buildArmliftIcs — DTSTAMP UTC и складывание строк', () => {
  const spec: any[] = [
    {
      week: 1,
      focus: 'x',
      target: 'цель',
      volume: '3×',
      targetSets: { plate_pinch_hold: 3 },
      dayMap: { plate_pinch_hold: 'Пн' },
      detail: 'строка1\nстрока2',
    },
  ];

  it('DTSTAMP оканчивается на Z и формат валиден', () => {
    const ics = buildArmliftIcs(spec, { startDate: '2026-09-21' }) as string;
    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
    expect(ics).toContain('DTSTART;VALUE=DATE:20260921');
  });

  it('длинные SUMMARY/DESCRIPTION складываются ≤75 октетов и разворачиваются обратно', () => {
    const longTitle = 'Очень длинный русский заголовок спец-блока '.repeat(3).trim();
    const longDetail = 'Длинная деталь '.repeat(12).trim();
    const ics = buildArmliftIcs([{ ...spec[0], detail: longDetail }], {
      startDate: '2026-09-21',
      title: longTitle,
    }) as string;
    for (const line of ics.split('\r\n')) {
      expect(UTF8.encode(line).length).toBeLessThanOrEqual(75);
    }
    const unfolded = unfoldIcs(ics);
    expect(unfolded).toContain(longTitle);
    expect(unfolded).toContain(longDetail);
  });

  it('экранирование TEXT: backslash/;/запятая/перевод строки', () => {
    const ics = buildArmliftIcs([{ ...spec[0], target: 'A\\B;C,D', detail: 'строка1\r\nстрока2' }], {
      startDate: '2026-09-21',
    }) as string;
    const unfolded = unfoldIcs(ics);
    expect(unfolded).toContain('A\\\\B\\;C\\,D');
    expect(unfolded).toContain('строка1\\nстрока2');
  });

  it('DTSTAMP: c startDate — детерминирован от даты старта (P3 #20), без startDate — opts.now UTC; null-недели не роняют', () => {
    const withStart = buildArmliftIcs([null as any, { week: 1, target: 'цель' }], {
      startDate: '2026-09-21',
      now: new Date('2026-12-18T01:02:03Z'),
    }) as string;
    expect(withStart).toContain('DTSTAMP:20260921T000000Z');
    expect(withStart).toContain('DTSTART;VALUE=DATE:20260921');
    const withNowOnly = buildArmliftIcs([null as any, { week: 1, target: 'цель' }], {
      now: new Date('2026-12-18T01:02:03Z'),
    }) as string;
    expect(withNowOnly).toContain('DTSTAMP:20261218T010203Z');
    expect(() =>
      buildArmliftIcs([{ week: 2, target: null, targetSets: null } as any], { startDate: '2026-09-21' }),
    ).not.toThrow();
  });
});

describe('XLSX: формульные префиксы TAB/LF и безопасное имя файла', () => {
  it('строки с ведущими TAB/CR/LF получают апостроф', async () => {
    const plan = compactPlan([
      week(1, 'accumulation', [
        sess(1, 'A', [ex({ name: '\t=CMD()', comment: '\n=HYPERLINK("http://evil")', tempoSpec: '\r-1' })]),
      ]),
    ]);
    const buf = await buildArmXlsxBuffer(plan);
    const wb = XLSX.read(buf, { type: 'array' });
    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1, defval: '' });
    expect(String(rows[1][3])).toBe("'\t=CMD()");
    expect(String(rows[1][9])).toBe("'\r-1");
    expect(String(rows[1][11])).toBe(`'\n=HYPERLINK("http://evil")`);
  });

  it('pattern.id с путём/пробелами санитизируется в имени файла', async () => {
    const plan: any = compactPlan([week(1, 'accumulation', [sess(1, 'A', [ex()])])]);
    plan.pattern.id = '../../x y';
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    const downloads: string[] = [];
    URL.createObjectURL = (() => 'blob:test') as any;
    URL.revokeObjectURL = (() => {}) as any;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    } as any;
    try {
      const res = await downloadArmXlsx(plan);
      expect(res).toBe('xlsx');
      expect(downloads).toHaveLength(1);
      expect(downloads[0]).toMatch(/^arm_plan_[A-Za-z0-9_.-]+_1w\.xlsx$/);
      expect(downloads[0]).not.toContain('/');
      expect(downloads[0]).not.toContain('\\');
      expect(downloads[0]).not.toContain('..');
      expect(downloads[0]).not.toContain(' ');
      expect(downloads[0]).toBe('arm_plan_x-y_1w.xlsx');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });
});
