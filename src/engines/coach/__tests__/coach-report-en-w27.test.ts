/**
 * coach-report-en-w27.test.ts — волна 27: EN-вывод отчёта тренеру (текст/HTML/CSV)
 * и неизменность RU-дефолта.
 *
 * RU-дефолт (без опций или `{ locale: 'ru' }`) обязан остаться байт-в-байт прежним:
 * хэши ниже сняты с вывода до правок волны 27 (HEAD ec1905dd8).
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  buildCoachReport,
  buildCoachReportCsv,
  buildCoachReportHtml,
  buildCoachReportText,
  type ReportSession,
} from '../coach-report.engine';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

const session = (date: string, sets: Array<[string, number, number]>): ReportSession => ({
  date,
  tonnage: sets.reduce((sum, [, w, r]) => sum + w * r, 0),
  sets: sets.map(([exercise, weight, reps]) => ({ exercise, weight, reps })),
});

const ruFixture = buildCoachReport({
  athlete: { name: 'Иван', direction: 'ПЛ', goal: 'Присед 200', group: 'Вечерняя', startedAt: '2026-09-01' },
  period: { from: '2026-11-02', to: '2026-11-08', label: 'неделя 02.11–08.11' },
  sessions: [
    session('2026-10-30', [['присед', 130, 1]]),
    session('2026-11-02', [
      ['присед', 100, 5],
      ['жим', 80, 5],
    ]),
    session('2026-11-04', [
      ['присед', 110, 3],
      ['присед, "тяжёлый"', 102.5, 4],
    ]),
  ],
  weights: [
    { date: '2026-10-30', kg: 83 },
    { date: '2026-11-02', kg: 82.5 },
    { date: '2026-11-08', kg: 82 },
  ],
  coachLog: [
    {
      id: 'l1',
      athleteId: 'a1',
      date: '2026-11-03',
      kind: 'lift',
      exercise: 'присед',
      sets: 3,
      reps: 5,
      weightKg: 100,
      rpe: 8,
      note: '',
      createdAt: '2026-11-03T10:00:00.000Z',
      updatedAt: '2026-11-03T10:00:00.000Z',
    },
  ],
  notes: [
    { createdAt: '2026-11-03T10:00:00.000Z', title: 'Сон', body: '6 ч' },
    { createdAt: '2026-11-06T10:00:00.000Z', title: '=SUM(A1)', body: '<b>ok</b>' },
  ],
  adherenceLine: 'выполнение: 2 из 3 за неделю, 67%',
  generatedAt: '2026-11-08',
});

const enFixture = buildCoachReport({
  athlete: { name: 'Ivan', direction: 'PL', goal: 'Squat 200', group: 'Evening', startedAt: '2026-09-01' },
  period: { from: '2026-11-02', to: '2026-11-08', label: 'week Nov 2–Nov 8' },
  sessions: [session('2026-11-02', [['Squat', 100, 5]]), session('2026-11-04', [['Squat', 110, 3]])],
  weights: [
    { date: '2026-11-02', kg: 82.5 },
    { date: '2026-11-08', kg: 82 },
  ],
  coachLog: [
    {
      id: 'l1',
      athleteId: 'a1',
      date: '2026-11-03',
      kind: 'lift',
      exercise: 'Squat',
      sets: 3,
      reps: 5,
      weightKg: 100,
      rpe: 8,
      note: '',
      createdAt: '2026-11-03T10:00:00.000Z',
      updatedAt: '2026-11-03T10:00:00.000Z',
    },
  ],
  notes: [{ createdAt: '2026-11-03T10:00:00.000Z', title: 'Sleep', body: '6 h' }],
  adherenceLine: 'adherence: 2 of 3',
  generatedAt: '2026-11-08',
});

describe('coach-report: RU-дефолт не изменился (волна 27)', () => {
  it('явный ru = дефолт, хэши text/html/csv совпадают с выводом до правок', () => {
    expect(buildCoachReportText(ruFixture, { locale: 'ru' })).toBe(buildCoachReportText(ruFixture));
    expect(buildCoachReportHtml(ruFixture, { locale: 'ru' })).toBe(buildCoachReportHtml(ruFixture));
    expect(buildCoachReportCsv(ruFixture, { locale: 'ru' })).toBe(buildCoachReportCsv(ruFixture));
    expect(sha(buildCoachReportText(ruFixture))).toBe(
      '3dbdfb06c92382a9617c84254ef05e05d677c2980961945735db86b5e3f96524',
    );
    expect(sha(buildCoachReportHtml(ruFixture))).toBe(
      '946354f061a26a46998e5a38c4cc0d29d285a02a026d2d1f03def4b9778acacf',
    );
    expect(sha(buildCoachReportCsv(ruFixture))).toBe(
      '023f022159b169e399700be562233c888c970f5460802f74f8a53ea1c0e92923',
    );
  });

  it('RU-текст/HTML/CSV остаются на русском и не протекают EN-подписями', () => {
    const text = buildCoachReportText(ruFixture);
    expect(text).toContain('Отчёт: Иван');
    expect(text).toContain('Тоннаж: 1640 кг');
    expect(text).toContain('Сформировано: 2026-11-08');
    expect(text).not.toContain('Report:');
    const html = buildCoachReportHtml(ruFixture);
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('<h2>Итоги</h2>');
    expect(html).toContain('Упражнения за период');
    expect(html).not.toContain('<html lang="en">');
    const csv = buildCoachReportCsv(ruFixture);
    expect(csv.split('\n')[0]).toBe('"Раздел","Показатель","Значение","Дата","Примечание"');
    expect(csv).toContain('"Итоги","Тоннаж, кг"');
    expect(csv).not.toContain('"Section"');
  });
});

describe('coach-report: EN-вывод (волна 27)', () => {
  it('EN-текст: английские заголовки/подписи и даты MM/DD/YYYY', () => {
    const en = buildCoachReportText(enFixture, { locale: 'en' });
    expect(en).toContain('Report: Ivan');
    expect(en).toContain('Period: week Nov 2–Nov 8 (11/02/2026 — 11/08/2026)');
    expect(en).toContain('Direction: PL');
    expect(en).toContain('Goal: Squat 200');
    expect(en).toContain('Group: Evening');
    expect(en).toContain('Workouts: 2 (days: 2)');
    expect(en).toContain('Tonnage: 830 kg');
    expect(en).toContain('Exercises for the period:');
    expect(en).toContain('• Squat: 830 kg, sets 2, best set 110 kg × 3');
    expect(en).toContain('Best sets for the period matching the diary records:');
    expect(en).toContain('• Squat: 110 kg × 3 (11/04/2026)');
    expect(en).toContain('This is the maximum from the diary records, not a true 1RM.');
    expect(en).toContain('Weight: 82.5 kg (11/02/2026) → 82 kg (11/08/2026), change -0.5 kg');
    expect(en).toContain('Coach log entries for the period: 1');
    expect(en).toContain('Coach notes:');
    expect(en).toContain('• 11/03/2026 Sleep: 6 h');
    expect(en).toContain('Generated: 11/08/2026');
    expect(en).not.toMatch(
      /Отчёт|Период|Направление|Цель|Группа|Тренировок|Тоннаж|Упражнения за период|Вес:|изменение|Записей тренера|Заметки тренера|Сформировано|настоящий ПМ/,
    );
  });

  it('EN-HTML: lang=en, английские h1/h2/th и оговорка про 1RM', () => {
    const html = buildCoachReportHtml(enFixture, { locale: 'en' });
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<title>Report: Ivan</title>');
    for (const s of [
      '<h2>Summary</h2>',
      '<h2>Exercises for the period</h2>',
      '<h2>Diary records</h2>',
      '<h2>Weight</h2>',
      '<h2>Coach log</h2>',
      '<h2>Coach notes</h2>',
      '<th>Workouts</th>',
      '<th>Days</th>',
      '<th>Tonnage, kg</th>',
      '<th>Best set</th>',
      '<th>Exercise</th>',
      '<th>Set</th>',
      '<th>Date</th>',
      '<th>Title</th>',
      '<th>Text</th>',
      'Period: week Nov 2–Nov 8 (11/02/2026 — 11/08/2026)',
      '110 kg × 3',
      '11/04/2026',
      'This is the maximum from the diary records on this device, not a true 1RM.',
      'Entries for the period: 1',
      'Generated: 11/08/2026',
    ]) {
      expect(html, s).toContain(s);
    }
    expect(html).not.toMatch(
      /<html lang="ru"|<h2>Итоги|<h2>Вес|<h2>Журнал тренера|<h2>Заметки тренера|Отчёт:|Период:|Направление:|Цель:|Группа:|Тренировок|Тоннаж, кг|Лучший подход|Подходов|Сформировано|настоящий ПМ/,
    );
  });

  it('EN-CSV: английская шапка, секции и даты', () => {
    const csv = buildCoachReportCsv(enFixture, { locale: 'en' });
    expect(csv.split('\n')[0]).toBe('"Section","Metric","Value","Date","Note"');
    for (const s of [
      '"Report","Athlete","Ivan","",""',
      '"Report","Period","week Nov 2–Nov 8","11/02/2026 — 11/08/2026",""',
      '"Report","Direction","PL","",""',
      '"Report","Goal","Squat 200","",""',
      '"Report","Group","Evening","",""',
      '"Summary","Workouts","2","",""',
      '"Summary","Days","2","",""',
      '"Summary","Tonnage, kg","830","",""',
      '"Summary","Adherence","adherence: 2 of 3","",""',
      '"Exercise","Squat","830","","sets 2, best set 110 kg × 3"',
      '"Diary record","Squat","110 kg × 3","11/04/2026","maximum from diary records, not a true 1RM"',
      '"Weight","Start","82.5","11/02/2026",""',
      '"Weight","End","82","11/08/2026",""',
      '"Weight","Change, kg","-0.5","",""',
      '"Coach log","Entries for the period","1","",""',
      '"Coach note","Sleep","6 h","11/03/2026",""',
      '"Report","Generated","11/08/2026","",""',
    ]) {
      expect(csv, s).toContain(s);
    }
    expect(csv).not.toMatch(/Раздел|Показатель|Отчёт|Итоги|Упражнение|Вес|Заметка|Максимум по записям|Журнал тренера/);
  });

  it('пустой период и adherenceLine: EN-текст/HTML честные', () => {
    const empty = buildCoachReport({
      athlete: { name: 'Ivan', direction: '', goal: '', group: '', startedAt: '' },
      period: { from: '2026-11-02', to: '2026-11-08', label: 'week Nov 2–Nov 8' },
      sessions: [],
      weights: [],
      adherenceLine: 'adherence: no plan',
      generatedAt: null,
    });
    expect(buildCoachReportText(empty, { locale: 'en' })).toContain('No workouts in the diary for this period.');
    expect(buildCoachReportText(empty, { locale: 'en' })).toContain('adherence: no plan');
    expect(buildCoachReportHtml(empty, { locale: 'en' })).toContain('No workouts in the diary for this period.');
    expect(buildCoachReportHtml(empty, { locale: 'en' })).toContain('adherence: no plan');
    expect(buildCoachReportText(empty)).toContain('Тренировок в дневнике за период нет.');
  });
});
