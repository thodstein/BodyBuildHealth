/**
 * ss-wave18-log-export.test.ts — экспорт «план vs факт» по журналу (волна 18).
 * Чистые CSV/HTML-билдеры (детерминизм, экранирование, null при пустом журнале,
 * числа ровно из buildLogProgress) + обёртки core/apk-share (имя файла, честный результат).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLogProgress, formatLogProgressText } from '../strength-sport-log-progress.engine';
import {
  buildLogProgressCsv,
  buildLogProgressHtml,
  exportLogProgressCsv,
  printLogProgressHtml,
} from '../strength-sport-log-export.engine';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

const share = vi.hoisted(() => ({
  saveCsvApk: vi.fn(),
  printHtmlApk: vi.fn(),
}));

vi.mock('../../../core/apk-share', () => ({
  saveCsvApk: share.saveCsvApk,
  printHtmlApk: share.printHtmlApk,
}));

function makePlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-log-export',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 3,
                reps: '3',
                workSets: [
                  { weight: 80, reps: 3, pct: 80 },
                  { weight: 80, reps: 3, pct: 80 },
                  { weight: 80, reps: 3, pct: 80 },
                ],
              },
              {
                id: 'cleanJerk',
                name: 'Толчок',
                sets: 3,
                reps: '2',
                workSets: [
                  { weight: 100, reps: 2, pct: 80 },
                  { weight: 100, reps: 2, pct: 80 },
                  { weight: 100, reps: 2, pct: 80 },
                ],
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
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 2,
                reps: '2',
                workSets: [
                  { weight: 85, reps: 2, pct: 85 },
                  { weight: 85, reps: 2, pct: 85 },
                ],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100, cleanJerk: 120 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 2, daysPerWeek: 2 },
    ...over,
  } as any;
}

function log(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l',
    planId: 'p-log-export',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: NOW - 3 * DAY,
    ...over,
  } as any;
}

function baseLogs(): SSessionSetLog[] {
  return [
    log({ id: 'l1', setIndex: 0, ts: NOW - 3 * DAY }),
    log({
      id: 'l2',
      setIndex: 1,
      actualWeightKg: 85,
      actualReps: 3,
      targetWeightKg: 85,
      targetReps: 3,
      ts: NOW - 3 * DAY,
    }),
    log({ id: 'l3', setIndex: 2, made: false, actualWeightKg: 80, actualReps: 2, missedReps: 1, ts: NOW - 3 * DAY }),
    log({
      id: 'w2',
      week: 2,
      setIndex: 0,
      actualWeightKg: 90,
      actualReps: 3,
      targetWeightKg: 90,
      targetReps: 3,
      ts: NOW - 10 * DAY,
    }),
  ];
}

/** Минимальный CSV-парсер (разделитель `;`, кавычки `""`, переносы внутри кавычек). */
function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ';') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csv[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function sectionRows(rows: string[][], title: string): { header: string[]; data: string[][] } {
  const start = rows.findIndex((r) => r.length === 1 && r[0] === title);
  expect(start, `секция «${title}» не найдена`).toBeGreaterThanOrEqual(0);
  const header = rows[start + 1];
  const data: string[][] = [];
  for (let i = start + 2; i < rows.length; i++) {
    if (rows[i].length === 1 && rows[i][0] === '') break;
    data.push(rows[i]);
  }
  return { header, data };
}

describe('buildLogProgressCsv: план vs факт из отчёта', () => {
  it('детерминирован, не содержит BOM, секции и строки совпадают с buildLogProgress; zero-lift adherence 0%', () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, baseLogs(), { nowMs: NOW })!;
    const csv = buildLogProgressCsv(report);
    expect(csv).toBeTruthy();
    expect(csv).toBe(buildLogProgressCsv(report));
    expect(csv!.startsWith('\uFEFF')).toBe(false);

    const rows = parseCsv(csv!);
    const weeks = sectionRows(rows, 'Недели');
    expect(weeks.header).toEqual([
      'week',
      'plannedSets',
      'doneSets',
      'madeSets',
      'donePct',
      'madePct',
      'tonnagePlannedKg',
      'tonnageDoneKg',
      'bestWeightKg',
      'bestE1rmKg',
    ]);
    expect(weeks.data).toEqual(
      report.weeks.map((w) => [
        String(w.week),
        String(w.plannedSets),
        String(w.doneSets),
        String(w.madeSets),
        String(w.donePct),
        String(w.madePct),
        String(w.tonnagePlannedKg),
        String(w.tonnageDoneKg),
        String(w.bestWeightKg),
        String(w.bestE1rmKg),
      ]),
    );

    const lifts = sectionRows(rows, 'Лифты');
    expect(lifts.header).toEqual([
      'exerciseId',
      'exerciseName',
      'plannedSets',
      'attempts',
      'made',
      'makePct',
      'adherencePct',
      'plannedTonnageKg',
      'doneTonnageKg',
      'bestWeightKg',
      'bestE1rmKg',
    ]);
    expect(lifts.data).toEqual(
      report.lifts.map((l) => [
        l.exerciseId,
        l.exerciseName,
        String(l.plannedSets),
        String(l.attempts),
        String(l.made),
        l.makePct == null ? '' : String(l.makePct),
        l.adherencePct == null ? '' : String(l.adherencePct),
        String(l.plannedTonnageKg),
        String(l.doneTonnageKg),
        String(l.bestWeightKg),
        String(l.bestE1rmKg),
      ]),
    );
    // Пропущенный плановый лифт: makePct null → пустое поле, adherence 0% → '0' (не пусто).
    const cleanRow = lifts.data.find((r) => r[0] === 'cleanJerk');
    expect(cleanRow).toBeTruthy();
    expect(cleanRow![5]).toBe('');
    expect(cleanRow![6]).toBe('0');
    expect(report.lifts.find((l) => l.exerciseId === 'cleanJerk')!.adherencePct).toBe(0);

    const sessions = sectionRows(rows, 'Сессии');
    expect(sessions.header).toEqual([
      'week',
      'day',
      'date',
      'sessionTag',
      'plannedSets',
      'loggedSets',
      'madeSets',
      'missedSets',
      'completionPct',
      'madePct',
      'volumeKg',
    ]);
    expect(sessions.data).toEqual(
      report.sessions.map((s) => [
        String(s.week),
        String(s.day),
        s.date,
        'Рывок',
        String(s.plannedSets),
        String(s.loggedSets),
        String(s.madeSets),
        String(s.missedSets),
        String(s.completionPct),
        s.madePct == null ? '' : String(s.madePct),
        String(s.volumeKg),
      ]),
    );
    expect(report.sessions.length).toBe(2);
  });

  it('пустой журнал / null → null (честно, без пустышки)', () => {
    const plan = makePlan();
    expect(buildLogProgressCsv(null)).toBeNull();
    expect(buildLogProgressCsv(undefined)).toBeNull();
    expect(buildLogProgressCsv(buildLogProgress(plan, [])!)).toBeNull();
  });

  it('null-поля (дата/тег/madePct) → пустые поля, не выдуманный 0', () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, baseLogs(), { nowMs: NOW })!;
    const patched = {
      ...report,
      sessions: [{ ...report.sessions[0], date: '', sessionTag: '', madePct: null }],
    };
    const csv = buildLogProgressCsv(patched)!;
    const sessions = sectionRows(parseCsv(csv), 'Сессии');
    expect(sessions.data[0][2]).toBe('');
    expect(sessions.data[0][3]).toBe('');
    expect(sessions.data[0][9]).toBe('');
  });

  it('экранирование: формульные префиксы = + - @, кавычки, ; , \\n, \\r; заметки экранируются', () => {
    const plan = makePlan({ id: 'p-evil' });
    const logs: SSessionSetLog[] = [
      log({
        id: 'e1',
        planId: 'p-evil',
        week: 1,
        day: 1,
        setIndex: 0,
        exerciseId: '=exId',
        exerciseName: "=cmd|' /C calc'!A0",
        sessionTag: '+tag;1',
        date: '-2+3',
        ts: NOW - 1 * DAY,
      }),
      log({
        id: 'e2',
        planId: 'p-evil',
        week: 1,
        day: 2,
        setIndex: 0,
        exerciseId: 'exPlus',
        exerciseName: '+1+1',
        ts: NOW - 2 * DAY,
      }),
      log({
        id: 'e3',
        planId: 'p-evil',
        week: 1,
        day: 3,
        setIndex: 0,
        exerciseId: 'exMinus',
        exerciseName: '-2+3',
        sessionTag: 'say "hi"; ok',
        date: 'cr\rhere',
        ts: NOW - 3 * DAY,
      }),
      log({
        id: 'e4',
        planId: 'p-evil',
        week: 1,
        day: 4,
        setIndex: 0,
        exerciseId: 'exAt',
        exerciseName: '@SUM(A1)',
        sessionTag: '=tag',
        ts: NOW - 4 * DAY,
      }),
      log({
        id: 'e5',
        planId: 'p-evil',
        week: 1,
        day: 5,
        setIndex: 0,
        exerciseId: 'exNl',
        exerciseName: 'line1\nline2',
        sessionTag: 'x',
        ts: NOW - 5 * DAY,
      }),
    ];
    const report = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const csv = buildLogProgressCsv(report)!;
    const rows = parseCsv(csv);
    const weeks = sectionRows(rows, 'Недели');
    const lifts = sectionRows(rows, 'Лифты');
    const sessions = sectionRows(rows, 'Сессии');

    const names = lifts.data.map((r) => r[1]);
    expect(names).toContain("'=cmd|' /C calc'!A0");
    expect(names).toContain("'+1+1");
    expect(names).toContain("'-2+3");
    expect(names).toContain("'@SUM(A1)");
    expect(names).toContain('line1\nline2');
    expect(lifts.data.find((r) => r[1] === "'=cmd|' /C calc'!A0")![0]).toBe("'=exId");

    const d1 = sessions.data.find((r) => r[1] === '1')!;
    expect(d1[2]).toBe("'-2+3");
    expect(d1[3]).toBe("'+tag;1");
    const d3 = sessions.data.find((r) => r[1] === '3')!;
    expect(d3[2]).toBe('cr\rhere');
    expect(d3[3]).toBe('say "hi"; ok');
    const d4 = sessions.data.find((r) => r[1] === '4')!;
    expect(d4[3]).toBe("'=tag");

    // Сырые кавычки/разделители/переносы взяты в кавычки, `""` удвоены.
    expect(csv).toContain('"say ""hi""; ok"');
    expect(csv).toContain('"cr\rhere"');
    expect(csv).toContain('"line1\nline2"');

    // Ни одна ячейка данных не начинается с неэкранированного формульного префикса.
    for (const section of [weeks, lifts, sessions]) {
      for (const row of section.data) {
        for (const cell of row) {
          expect(cell, `неэкранированная формула: ${cell}`).not.toMatch(/^[=+\-@]/);
        }
      }
    }

    // Заметки: warnings и note экранируются.
    const evilReport = {
      ...report,
      warnings: ['=HYPERLINK("x"); boom'],
      note: 'say "hi" \r\n line2',
    };
    const evilCsv = buildLogProgressCsv(evilReport)!;
    expect(evilCsv).toContain(`warning;"'=HYPERLINK(""x""); boom"`);
    expect(evilCsv).toContain('note;"say ""hi"" \r\n line2"');
  });
});

describe('buildLogProgressHtml: автономная печать', () => {
  it('data-print="log-progress", шапка/таблицы/note/warnings, без внешних ресурсов и скриптов', () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, baseLogs(), { nowMs: NOW })!;
    const html = buildLogProgressHtml(plan, report);
    expect(html).toBeTruthy();
    expect(html).toBe(buildLogProgressHtml(plan, report));
    expect(html!).toContain('<meta charset="utf-8">');
    expect(html!).toContain('data-print="log-progress"');
    expect(html!).toMatch(/<style>/);
    expect(html!).toContain(report.planId);
    expect(html!).toContain(plan.mode);
    expect(html!).toContain('Рывок');
    expect(html!).toContain('Толчок');
    expect(html!).toContain('Недели');
    expect(html!).toContain('По лифтам');
    expect(html!).toContain('Сессии');
    expect(html!).toContain(report.note);
    expect(html!).toContain('Эпли');
    expect(html!).toContain('не медицинская рекомендация');
    expect(html!).toContain(
      `План vs факт: сеты ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%)`,
    );
    expect(html!).not.toMatch(/https?:/i);
    expect(html!).not.toMatch(/<script/i);
    expect(html!).not.toMatch(/\sonerror\s*=/i);
    expect(html!).not.toMatch(/<link\b/i);
    expect(html!).not.toMatch(/\b(?:src|href)\s*=/i);
  });

  it('экранирует <script>/<img>/дату/sessionTag/planId/note/warnings', () => {
    const plan = makePlan({ id: 'p-<script>id</script>' });
    const logs = [
      log({
        id: 'evil',
        planId: 'p-<script>id</script>',
        exerciseId: 'ex-<b>',
        exerciseName: '<script>alert(1)</script>',
        sessionTag: '<img src=x onerror=alert(1)>',
        date: '<b>2026-12-01</b>',
        ts: NOW - DAY,
      }),
    ];
    const base = buildLogProgress(plan, logs, { nowMs: NOW })!;
    const report = {
      ...base,
      warnings: ['<script>warn()</script>'],
      note: '<script>note()</script> не медицинская рекомендация',
    };
    const html = buildLogProgressHtml(plan, report)!;
    expect(html).toBeTruthy();
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img\b/i);
    expect(html).not.toContain('<b>2026-12-01</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;2026-12-01&lt;/b&gt;');
    expect(html).toContain('&lt;script&gt;warn()&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;note()&lt;/script&gt; не медицинская рекомендация');
    expect(html).toContain('p-&lt;script&gt;id&lt;/script&gt;');
    expect(html).toContain(
      '<title>Прогресс по журналу: план vs факт · weightlifting · 2 нед · план p-&lt;script&gt;id&lt;/script&gt;</title>',
    );
  });

  it('пустой журнал / нет плана → null', () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, baseLogs(), { nowMs: NOW })!;
    expect(buildLogProgressHtml(plan, null)).toBeNull();
    expect(buildLogProgressHtml(null, report)).toBeNull();
    expect(buildLogProgressHtml(plan, buildLogProgress(plan, [])!)).toBeNull();
  });
});

describe('обёртки экспорта: core/apk-share, честный результат, безопасное имя', () => {
  beforeEach(() => {
    share.saveCsvApk.mockReset();
    share.printHtmlApk.mockReset();
  });

  it('exportLogProgressCsv: saveCsvApk с именем strength_<mode>_<weeks>w_plan_vs_fact.csv; truthful результат', async () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, baseLogs(), { nowMs: NOW })!;
    share.saveCsvApk.mockResolvedValueOnce('saved');
    await expect(exportLogProgressCsv(plan, report)).resolves.toBe(true);
    expect(share.saveCsvApk).toHaveBeenCalledTimes(1);
    const [name, csv] = share.saveCsvApk.mock.calls[0];
    expect(name).toBe('strength_weightlifting_2w_plan_vs_fact.csv');
    expect(String(csv)).toContain('Недели');
    expect(String(csv)).toContain('Рывок');

    share.saveCsvApk.mockResolvedValueOnce('failed');
    await expect(exportLogProgressCsv(plan, report)).resolves.toBe(false);

    share.saveCsvApk.mockRejectedValueOnce(new Error('boom'));
    await expect(exportLogProgressCsv(plan, report)).resolves.toBe(false);

    share.saveCsvApk.mockClear();
    const empty = buildLogProgress(plan, [])!;
    await expect(exportLogProgressCsv(plan, empty)).resolves.toBe(false);
    await expect(exportLogProgressCsv(null, report)).resolves.toBe(false);
    await expect(exportLogProgressCsv(plan, null)).resolves.toBe(false);
    expect(share.saveCsvApk).not.toHaveBeenCalled();
  });

  it('имя файла санитизировано: mode только [a-z0-9_-], weeks целое; traversal/мусор не проходят', async () => {
    const evilPlan = makePlan({ mode: 'Weight Lifting;../=Evil', weeks: '3.9' as any });
    const report = buildLogProgress(makePlan(), baseLogs(), { nowMs: NOW })!;
    share.saveCsvApk.mockResolvedValueOnce('saved');
    await expect(exportLogProgressCsv(evilPlan, report)).resolves.toBe(true);
    const name = String(share.saveCsvApk.mock.calls[0][0]);
    expect(name).toBe('strength_weightliftingevil_3w_plan_vs_fact.csv');
    expect(name).toMatch(/^strength_[a-z0-9_-]+_[0-9]+w_plan_vs_fact\.csv$/);
    expect(name.replace(/\.csv$/, '')).not.toMatch(/[\\/.\s;=]/);
  });

  it('printLogProgressHtml: printHtmlApk(html, .html, fallback) и честный outcome (printed/copied/shared/failed)', async () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, baseLogs(), { nowMs: NOW })!;
    share.printHtmlApk.mockResolvedValueOnce('saved');
    await expect(printLogProgressHtml(plan, report, 'FALLBACK TEXT')).resolves.toEqual({
      ok: true,
      outcome: 'printed',
    });
    expect(share.printHtmlApk).toHaveBeenCalledTimes(1);
    const [html, filename, fallback] = share.printHtmlApk.mock.calls[0];
    expect(String(html)).toContain('data-print="log-progress"');
    expect(filename).toBe('strength_weightlifting_2w_plan_vs_fact.html');
    expect(fallback).toBe('FALLBACK TEXT');

    share.printHtmlApk.mockResolvedValueOnce('saved');
    await expect(printLogProgressHtml(plan, report)).resolves.toEqual({ ok: true, outcome: 'printed' });
    expect(share.printHtmlApk.mock.calls[1][2]).toBe(formatLogProgressText(report));

    // Попап заблокирован → fallback-текст скопирован: выдача успешна, но печать не открывалась.
    share.printHtmlApk.mockResolvedValueOnce('copied');
    await expect(printLogProgressHtml(plan, report)).resolves.toEqual({ ok: true, outcome: 'copied' });

    // Fallback передан через системный шит «Поделиться» — отдельный честный исход, не copied.
    share.printHtmlApk.mockResolvedValueOnce('shared');
    await expect(printLogProgressHtml(plan, report)).resolves.toEqual({ ok: true, outcome: 'shared' });

    share.printHtmlApk.mockResolvedValueOnce('failed');
    await expect(printLogProgressHtml(plan, report)).resolves.toEqual({ ok: false, outcome: 'failed' });
    share.printHtmlApk.mockRejectedValueOnce(new Error('boom'));
    await expect(printLogProgressHtml(plan, report)).resolves.toEqual({ ok: false, outcome: 'failed' });

    share.printHtmlApk.mockClear();
    const empty = buildLogProgress(plan, [])!;
    await expect(printLogProgressHtml(plan, empty)).resolves.toEqual({ ok: false, outcome: 'failed' });
    await expect(printLogProgressHtml(null, report)).resolves.toEqual({ ok: false, outcome: 'failed' });
    await expect(printLogProgressHtml(plan, null)).resolves.toEqual({ ok: false, outcome: 'failed' });
    expect(share.printHtmlApk).not.toHaveBeenCalled();
  });
});
