/**
 * support-diary-logic-extra.test.ts — F-03/F-05/F-06/F-07/F-09/F-12/F-14/F-18:
 * слоты доз, CSV round-trip, merge/replace, негативный журнал, инсайты 30 дней,
 * недельная цель, печатный отчёт, локализация напоминаний.
 */
import { describe, it, expect } from 'vitest';
import {
  analyzeDiaryInsights,
  analyzeWeekdayMisses,
  buildDiaryCsv,
  buildDiaryPrintHtml,
  calcStreak,
  calcWeekCompliance,
  computeDayProgress,
  dateKeyLocal,
  lastNDays,
  mergeDiaryImports,
  parseDiaryCsv,
  resolveNegativeId,
  supReminderCountdown,
  weeklyGoal,
  type DiaryEntry,
} from '../support-diary-logic';

const NOW = new Date(2026, 11, 21, 12, 0, 0);

function entry(date: string, substances: DiaryEntry['substances'], extra: Partial<DiaryEntry> = {}): DiaryEntry {
  return { date, substances, ...extra };
}

describe('F-03: слоты доз в прогрессе/серии/неделе', () => {
  const doseEntry = entry('2026-12-21', {
    a: {
      taken: true,
      doses: [
        { slot: 'morning', taken: true },
        { slot: 'evening', taken: false },
      ],
    },
  });

  it('computeDayProgress считает единицы слотов', () => {
    expect(computeDayProgress(doseEntry, ['a'])).toEqual({ taken: 1, total: 2, pct: 50 });
    expect(computeDayProgress(undefined, ['a'])).toEqual({ taken: 0, total: 1, pct: 0 });
  });

  it('calcWeekCompliance и calcStreak учитывают слоты', () => {
    const today = dateKeyLocal(NOW);
    // 6 прошлых дней по 1 принятой единице + сегодня 1 из 2 слотов = 7/8 → 88%
    const prevDays = lastNDays(7, NOW)
      .slice(0, 6)
      .map((date) => entry(date, { a: { taken: true } }));
    expect(calcWeekCompliance([...prevDays, doseEntry], ['a'], NOW)).toBe(88);
    expect(calcStreak([doseEntry], today)).toBe(1);
    // все слоты false → серия 0
    const reset = entry(today, {
      a: { taken: false, doses: [{ slot: 'morning', taken: false }] },
    });
    expect(calcStreak([reset], today)).toBe(0);
  });
});

describe('F-05: CSV round-trip и merge', () => {
  it('buildDiaryCsv → parseDiaryCsv без потерь (слоты, кавычки, переносы, формулы)', () => {
    const entries: DiaryEntry[] = [
      entry(
        '2026-12-21',
        {
          a: {
            taken: true,
            dose: '100 мг',
            timeSlot: 'morning',
            sideEffects: ['Тошнота', 'Сыпь'],
            doses: [
              { slot: 'morning', taken: true, dose: '50 мг' },
              { slot: 'evening', taken: false, time: '20:00' },
            ],
          },
        },
        { mood: 4, notes: 'пил, "утром"\nи вечером', complianceNotes: '=SUM(A1)' },
      ),
      entry('2026-12-20', {}, { notes: 'только заметка' }),
    ];
    const csv = buildDiaryCsv(entries);
    // формула защищена апострофом в файле
    expect(csv).toContain("'=SUM(A1)");
    const parsed = parseDiaryCsv('\uFEFF' + csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.entries).toEqual(entries.slice().sort((a, b) => a.date.localeCompare(b.date)));
  });

  it('parseDiaryCsv: битые строки → ошибки, валидные строки импортируются', () => {
    const csv = [
      'Date,Substance,Taken,Dose,TimeSlot,SideEffects,Doses,Mood,Notes,ComplianceNotes',
      'не-дата,a,1,,, ,,4,,',
      '2026-12-21,a,true,100 мг,night,,bad-json,5,заметка,',
      '2026-12-20,b,0,,,,,,,',
    ].join('\n');
    const res = parseDiaryCsv(csv);
    expect(res.entries.length).toBe(2);
    expect(res.errors.length).toBeGreaterThan(0);
    expect(res.entries[0].substances.a.timeSlot).toBe('night');
    expect(res.entries[0].mood).toBe(5);
    expect(res.entries[0].notes).toBe('заметка');
    expect(res.entries.some((e) => e.date === '2026-12-20')).toBe(true);
  });

  it('parseDiaryCsv: пустой файл и отсутствие Date в заголовке', () => {
    expect(parseDiaryCsv('').entries).toEqual([]);
    const noHeader = parseDiaryCsv('Foo,Bar\n1,2');
    expect(noHeader.entries).toEqual([]);
    expect(noHeader.errors.length).toBeGreaterThan(0);
  });

  it('mergeDiaryImports: merge по датам и полная замена', () => {
    const existing = [entry('2026-12-21', { a: { taken: false } }, { notes: 'старое' })];
    const incoming = [entry('2026-12-21', { a: { taken: true } }), entry('2026-12-20', { b: { taken: true } })];
    const merged = mergeDiaryImports(existing, incoming, false);
    expect(merged.added).toBe(1);
    expect(merged.updated).toBe(1);
    expect(merged.entries.length).toBe(2);
    expect(merged.entries[0].date).toBe('2026-12-21');
    expect(merged.entries[0].substances.a.taken).toBe(true);
    // merge сохраняет старое поле, которого нет во входящей записи
    expect(merged.entries[0].notes).toBe('старое');
    const replaced = mergeDiaryImports(existing, incoming, true);
    expect(replaced.entries.map((e) => e.date)).toEqual(['2026-12-21', '2026-12-20']);
    expect(replaced.added).toBe(2);
    expect(replaced.updated).toBe(0);
  });
});

describe('F-07: resolveNegativeId', () => {
  const catalog = {
    magnesium: { nameRu: 'Магний', name: 'Magnesium' },
    iron: { nameRu: 'Железо (хелат)', name: 'Iron' },
  };
  it('сопоставляет каталожное имя/ё/id и оставляет custom_ для неизвестного', () => {
    expect(resolveNegativeId('магний', catalog)).toBe('magnesium');
    expect(resolveNegativeId('ЖЕЛЕЗО (ХЕЛАТ)', catalog)).toBe('iron');
    expect(resolveNegativeId('Magnesium', catalog)).toBe('magnesium');
    expect(resolveNegativeId('iron', catalog)).toBe('iron');
    expect(resolveNegativeId('custom_Моё', catalog)).toBe('custom_Моё');
    expect(resolveNegativeId('Неизвестное', catalog)).toBe('custom_Неизвестное');
    expect(resolveNegativeId('   ', catalog)).toBe('');
  });
});

describe('F-09/F-18: инсайты 30 дней и недельная цель', () => {
  const d2 = dateKeyLocal(new Date(2026, 11, 19));
  const today = dateKeyLocal(NOW);

  it('analyzeDiaryInsights: старт с первого планового дня, пропуски по веществам и недели', () => {
    const entries = [
      entry(d2, { a: { taken: true }, b: { taken: false } }),
      entry(
        today,
        { a: { taken: true }, b: { taken: true }, c: { taken: true, sideEffects: ['Тошнота'] } },
        { mood: 5 },
      ),
    ];
    const res = analyzeDiaryInsights(entries, ['a', 'b'], NOW, 30);
    expect(res.trackingStart).toBe(d2);
    expect(res.trackedDays).toBe(3); // d-2, d-1 (пропуск), today
    expect(res.daysWithIntake).toBe(2);
    expect(res.topMisses[0].id).toBe('b');
    expect(res.topMisses[0].missed).toBe(2); // d-2 и d-1
    expect(res.topMisses[0].total).toBe(3);
    expect(res.weeks.length).toBeGreaterThanOrEqual(1);
    const last = res.weeks[res.weeks.length - 1];
    expect(last.endDate).toBe(today);
    expect(last.sideEffects).toBe(1);
    expect(last.avgMood).toBe(5);
  });

  it('analyzeDiaryInsights без данных → пустые значения; без плана — по веществам дня', () => {
    expect(analyzeDiaryInsights([], ['a'], NOW).trackingStart).toBeNull();
    const noPlan = analyzeDiaryInsights([entry(today, { x: { taken: true }, y: { taken: false } })], [], NOW, 30);
    expect(noPlan.trackingStart).toBe(today);
    expect(noPlan.topMisses[0].id).toBe('y');
    expect(noPlan.adherencePct).toBe(50);
  });

  it('weeklyGoal: 80% цель, сильные дни и достижение', () => {
    const allToday = weeklyGoal([entry(today, { a: { taken: true }, b: { taken: true } })], ['a', 'b'], NOW);
    expect(allToday.targetPct).toBe(80);
    expect(allToday.trackedDays).toBe(7);
    expect(allToday.strongDays).toBe(1);
    expect(allToday.adherencePct).toBe(14); // 2 из 14 единиц за неделю
    expect(allToday.achieved).toBe(false);

    const manual = weeklyGoal([entry(today, { x: { taken: true } })], [], NOW);
    expect(manual.adherencePct).toBe(100);
    expect(manual.trackedDays).toBe(1);
    expect(manual.achieved).toBe(true);
    expect(weeklyGoal([], [], NOW).achieved).toBe(false);
  });
});

describe('F-06/F-14: печатный отчёт и EN-строки', () => {
  it('buildDiaryPrintHtml: период, негативный журнал, слоты, EN-локаль и экранирование', () => {
    const html = buildDiaryPrintHtml({
      entries: [
        entry('2026-12-21', {
          a: {
            taken: true,
            doses: [
              { slot: 'morning', taken: true },
              { slot: 'evening', taken: false, dose: '50 мг' },
            ],
          },
        }),
      ],
      getName: (id) => id,
      streak: 1,
      weekCompliance: 50,
      periodLabel: 'последние 7 дн.',
      planSubs: ['a'],
      negativeJournal: [{ substanceId: 'a', symptom: 'Сыпь', comment: '<b>зуд</b>', date: '2026-12-21' }],
      locale: 'en',
    });
    expect(html).toContain('Supplement intake diary');
    expect(html).toContain('Period summary');
    expect(html).toContain('Negative experience journal');
    expect(html).toContain('Evening');
    expect(html).toContain('1/2 taken');
    expect(html).toContain('&lt;b&gt;зуд&lt;/b&gt;');
    expect(html).toContain('not a medical conclusion');
    expect(html).toContain('последние 7 дн.');
  });

  it('supReminderCountdown: RU по умолчанию и EN-локаль', () => {
    const now = new Date(2026, 8, 7, 10, 0, 0);
    expect(supReminderCountdown(new Date(2026, 8, 7, 10, 25, 0), now)).toBe('через 25 мин');
    expect(supReminderCountdown(new Date(2026, 8, 7, 10, 25, 0), now, 'en')).toBe('in 25 min');
    expect(supReminderCountdown(new Date(2026, 8, 8, 8, 0, 0), now, 'en')).toBe('in 22 h (tomorrow at 08:00)');
    expect(supReminderCountdown(new Date(2026, 8, 7, 10, 0, 10), now, 'en')).toBe('in less than a minute');
  });

  it('analyzeWeekdayMisses поддерживает EN-метки дней', () => {
    const days = lastNDays(14, NOW);
    const entries = days.map((date) => entry(date, { a: { taken: new Date(`${date}T00:00:00`).getDay() !== 1 } }));
    const res = analyzeWeekdayMisses(entries, ['a'], NOW, 14, 'en');
    expect(res[0].label).toBe('Mon');
  });
});
