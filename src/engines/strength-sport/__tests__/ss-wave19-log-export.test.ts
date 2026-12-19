/**
 * ss-wave19-log-export.test.ts — волна 19: честность экспорта «план vs факт» и старого CSV.
 *
 * B-15: CSV/HTML «план vs факт» печатают русскую подпись sessionTag через единый чистый
 *       sessionTagRu (SESSION_TAG_RU), неизвестный тег — как есть.
 * B-16: escCsv старого strength-sport-export.ts (единый из log-export движка) оборачивает
 *       значения с `\r`; формульный префикс `'`, кавычки и `;`/`\n` — как раньше.
 */
import { describe, expect, it } from 'vitest';
import { buildLogProgress } from '../strength-sport-log-progress.engine';
import { buildLogProgressCsv, buildLogProgressHtml, escCsv } from '../strength-sport-log-export.engine';
import { SESSION_TAG_RU, sessionTagRu } from '../strength-sport-labels';
import { buildStrengthCsv } from '../strength-sport-export';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

function makePlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-wave19',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            sessionTag: 'strength_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 1,
                reps: '3',
                workSets: [{ weight: 80, reps: 3, pct: 80 }],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 1, daysPerWeek: 1 },
    ...over,
  } as any;
}

function logFixture(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l1',
    planId: 'p-wave19',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'strength_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: NOW - DAY,
    ...over,
  } as any;
}

/** Строка таблицы «Сессии» из CSV (значения фикстуры без переводов строк/кавычек). */
function sessionRow(csv: string): string[] {
  const lines = csv.split('\n');
  const start = lines.indexOf('Сессии');
  expect(start, 'секция «Сессии» не найдена').toBeGreaterThanOrEqual(0);
  return lines[start + 2].split(';');
}

describe('B-15: русские подписи sessionTag в CSV/HTML «план vs факт»', () => {
  it('sessionTagRu: известные теги переведены, неизвестный возвращается как есть, пустой → ""', () => {
    expect(sessionTagRu('strength_day')).toBe('Сила');
    expect(sessionTagRu('cond_day')).toBe('Кондиция');
    expect(sessionTagRu('mock_meet')).toBe('Mock-старт');
    expect(sessionTagRu('snatch_day')).toBe('Рывок');
    expect(sessionTagRu('unknown_tag')).toBe('unknown_tag');
    expect(sessionTagRu('toString')).toBe('toString');
    expect(sessionTagRu('')).toBe('');
    expect(sessionTagRu(null)).toBe('');
    expect(sessionTagRu(undefined)).toBe('');
    expect(SESSION_TAG_RU.cond_day).toBe('Кондиция');
    expect(SESSION_TAG_RU.mock_meet).toBe('Mock-старт');
  });

  it('CSV: колонка sessionTag печатает русскую подпись, без сырого strength_day', () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, [logFixture({ sessionTag: 'strength_day' })], { nowMs: NOW })!;
    expect(report.sessions[0].sessionTag).toBe('strength_day');
    const csv = buildLogProgressCsv(report)!;
    expect(csv).toBeTruthy();
    expect(sessionRow(csv)[3]).toBe('Сила');
    expect(csv).not.toContain('strength_day');
  });

  it('HTML: ячейка сессии печатает русскую подпись, без сырого strength_day', () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, [logFixture({ sessionTag: 'strength_day' })], { nowMs: NOW })!;
    const html = buildLogProgressHtml(plan, report)!;
    expect(html).toBeTruthy();
    expect(html).toContain('<td>Сила</td>');
    expect(html).not.toContain('strength_day');
  });

  it('неизвестный тег печатается как есть в CSV и HTML', () => {
    const plan = makePlan();
    const report = buildLogProgress(plan, [logFixture({ sessionTag: 'custom_day' })], { nowMs: NOW })!;
    const csv = buildLogProgressCsv(report)!;
    expect(sessionRow(csv)[3]).toBe('custom_day');
    const html = buildLogProgressHtml(plan, report)!;
    expect(html).toContain('<td>custom_day</td>');
  });
});

describe('B-16: escCsv оборачивает \\r; формулы и кавычки не регрессируют', () => {
  it('escCsv: \\r/;/,/\\n/кавычки оборачиваются, формулы = + - @ гасятся префиксом, числа — как есть', () => {
    expect(escCsv('строка1\rстрока2')).toBe('"строка1\rстрока2"');
    expect(escCsv('a;b')).toBe('"a;b"');
    expect(escCsv('a,b')).toBe('"a,b"');
    expect(escCsv('a\nb')).toBe('"a\nb"');
    expect(escCsv('say "hi"')).toBe('"say ""hi"""');
    expect(escCsv('=1+1')).toBe("'=1+1");
    expect(escCsv('+1')).toBe("'+1");
    expect(escCsv('-2')).toBe("'-2");
    expect(escCsv('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escCsv(10)).toBe('10');
  });

  it('buildStrengthCsv: имя/комментарий с \\r берутся в кавычки; формулы и кавычки экранируются как раньше', () => {
    const plan = makePlan({
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              day: 1,
              sessionTag: 'strength_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'back_squat',
                  name: 'Присед\rсо сдвигом',
                  sets: 1,
                  reps: '5',
                  rir: 2,
                  weight: 100,
                  workSets: [{ reps: 5, rir: 2, weight: 100, pct: 70, tempo: '', restSeconds: 120 }],
                  comment: 'коммент\rвторая строка',
                },
              ],
            },
          ],
        },
      ],
    });
    const csv = buildStrengthCsv(plan);
    expect(csv).toContain('"Присед\rсо сдвигом"');
    expect(csv).toContain('"коммент\rвторая строка"');
    expect(csv.split('\n').length).toBe(2); // шапка + одна строка данных (без разрыва по \r)

    const evil = makePlan({
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              day: 1,
              sessionTag: 'strength_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'back_squat',
                  name: '=cmd|calc',
                  sets: 1,
                  reps: '5',
                  rir: 2,
                  weight: 100,
                  workSets: [{ reps: 5, rir: 2, weight: 100, pct: 70, tempo: '', restSeconds: 120 }],
                  comment: 'say "hi"',
                },
              ],
            },
          ],
        },
      ],
    });
    const evilCsv = buildStrengthCsv(evil);
    expect(evilCsv).toContain("'=cmd|calc");
    expect(evilCsv).toContain('"say ""hi"""');
  });
});
