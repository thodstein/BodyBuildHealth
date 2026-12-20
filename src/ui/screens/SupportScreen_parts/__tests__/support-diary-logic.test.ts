/**
 * support-diary-logic.test.ts — чистые функции дневника поддержки БАД
 * (регрессии 21.12.2026: нормализация импорта, прогресс, streak, CSV, печать,
 * честный анализ слабых дней недели).
 */
import { describe, it, expect } from 'vitest';
import {
  analyzeWeekdayMisses,
  buildDiaryCsv,
  buildDiaryPrintHtml,
  calcStreak,
  calcWeekCompliance,
  computeDayProgress,
  csvCell,
  dateKeyLocal,
  lastNDays,
  loadDiaryEntries,
  normalizeDiaryEntry,
  validateDiaryImport,
  type DiaryEntry,
} from '../support-diary-logic';

function entry(date: string, substances: DiaryEntry['substances'], extra: Partial<DiaryEntry> = {}): DiaryEntry {
  return { date, substances, ...extra };
}

describe('normalizeDiaryEntry / validateDiaryImport / loadDiaryEntries', () => {
  it('режет мусор, невозможные даты, массивы вместо substances и битые приёмы', () => {
    expect(normalizeDiaryEntry(null)).toBeNull();
    expect(normalizeDiaryEntry('x')).toBeNull();
    expect(normalizeDiaryEntry({ date: '2026-02-30', substances: {} })).toBeNull();
    expect(normalizeDiaryEntry({ date: '2026-09-01', substances: [] })).toBeNull();
    const norm = normalizeDiaryEntry({
      date: '2026-09-01',
      substances: {
        ok: { taken: true, dose: '100 мг', timeSlot: 'morning', sideEffects: ['Тошнота', 5] },
        badSlot: { taken: 'yes', timeSlot: 'noon' },
        junk: 'nope',
      },
      mood: 9,
      notes: 'заметка',
      hack: '<x>',
    });
    expect(norm).not.toBeNull();
    expect(Object.keys(norm!.substances).sort()).toEqual(['badSlot', 'ok']);
    expect(norm!.substances.ok.timeSlot).toBe('morning');
    expect(norm!.substances.ok.sideEffects).toEqual(['Тошнота']);
    expect(norm!.substances.badSlot.timeSlot).toBeUndefined();
    expect(norm!.mood).toBeUndefined();
    expect(norm!.notes).toBe('заметка');
    expect((norm as unknown as Record<string, unknown>).hack).toBeUndefined();
  });

  it('validateDiaryImport принимает массив/{entries}, режет мусор и дубли дат (последняя запись)', () => {
    const good = { date: '2026-09-01', substances: { a: { taken: true } } };
    const dup = { date: '2026-09-01', substances: { a: { taken: false }, b: { taken: true } } };
    expect(
      validateDiaryImport([good, { date: 'yesterday', substances: {} }, { date: '2026-09-02' }, null, 42]),
    ).toEqual([good]);
    expect(validateDiaryImport({ entries: [good] })).toEqual([good]);
    expect(validateDiaryImport({})).toEqual([]);
    expect(validateDiaryImport(null)).toEqual([]);
    expect(validateDiaryImport('oops')).toEqual([]);
    const dupRes = validateDiaryImport([good, dup]);
    expect(dupRes.length).toBe(1);
    expect(dupRes[0].substances.a.taken).toBe(false);
    expect(dupRes[0].substances.b.taken).toBe(true);
  });

  it('loadDiaryEntries переживает битый JSON и объединяет дубли даты без потери веществ', () => {
    expect(loadDiaryEntries('{oops')).toEqual([]);
    expect(loadDiaryEntries('"str"')).toEqual([]);
    const loaded = loadDiaryEntries(
      JSON.stringify([
        entry('2026-09-01', { a: { taken: true } }, { notes: 'первая' }),
        'scalar',
        entry('2026-09-01', { b: { taken: true } }),
      ]),
    );
    expect(loaded.length).toBe(1);
    expect(Object.keys(loaded[0].substances).sort()).toEqual(['a', 'b']);
    expect(loaded[0].notes).toBe('первая');
  });
});

describe('прогресс, неделя и streak', () => {
  it('computeDayProgress: без плана считает ручные вещества, не даёт >100%', () => {
    const e = entry('2026-12-21', { custom_x: { taken: true }, custom_y: { taken: true } });
    expect(computeDayProgress(e, [])).toEqual({ taken: 2, total: 2, pct: 100 });
    expect(computeDayProgress({ date: '2026-12-21', substances: {} }, [])).toEqual({ taken: 0, total: 0, pct: 0 });
    expect(computeDayProgress(undefined, ['a', 'b'])).toEqual({ taken: 0, total: 2, pct: 0 });
  });

  it('computeDayProgress: план + ручное вещество вне плана входят в знаменатель', () => {
    const e = entry('2026-12-21', { a: { taken: true }, custom_x: { taken: true }, b: { taken: false } });
    expect(computeDayProgress(e, ['a', 'b'])).toEqual({ taken: 2, total: 3, pct: 67 });
  });

  it('calcWeekCompliance: день без записи при плане = пропуск (не завышает процент)', () => {
    const now = new Date(2026, 11, 21, 12, 0, 0);
    const today = dateKeyLocal(now);
    expect(calcWeekCompliance([entry(today, { a: { taken: true }, b: { taken: true } })], ['a', 'b'], now)).toBe(14);
    // без плана считаются только дни с записями
    expect(calcWeekCompliance([entry(today, { a: { taken: true } })], [], now)).toBe(100);
    expect(calcWeekCompliance([], [], now)).toBe(0);
  });

  it('calcStreak: сегодня ещё не отмечено — серия не обнуляется; явный сброс — 0', () => {
    const today = '2026-12-21';
    expect(
      calcStreak([entry('2026-12-19', { a: { taken: true } }), entry('2026-12-20', { a: { taken: true } })], today),
    ).toBe(2);
    // запись за сегодня только с заметками (без веществ) — как «ещё не отмечал»
    expect(
      calcStreak([entry('2026-12-20', { a: { taken: true } }), entry('2026-12-21', {}, { notes: 'утро' })], today),
    ).toBe(1);
    // явный сброс приёма сегодня → серия 0
    expect(
      calcStreak([entry('2026-12-20', { a: { taken: true } }), entry('2026-12-21', { a: { taken: false } })], today),
    ).toBe(0);
    // сегодня принято — считается вместе со вчера
    expect(
      calcStreak([entry('2026-12-20', { a: { taken: true } }), entry('2026-12-21', { a: { taken: true } })], today),
    ).toBe(2);
  });

  it('lastNDays идёт по возрастанию (старые → сегодня) и без UTC-сдвига', () => {
    const now = new Date(2026, 11, 21, 0, 30, 0);
    const days = lastNDays(3, now);
    expect(days).toEqual(['2026-12-19', '2026-12-20', '2026-12-21']);
  });
});

describe('CSV и печатный HTML', () => {
  it('buildDiaryCsv сохраняет заметки/комплаенс/настроение и дни без веществ', () => {
    const csv = buildDiaryCsv([
      entry(
        '2026-12-21',
        { a: { taken: true, dose: '100 мг', sideEffects: ['Тошнота'] } },
        {
          mood: 4,
          notes: 'пил, "утром"',
          complianceNotes: 'пропуск поездка',
        },
      ),
      entry('2026-12-20', {}, { notes: 'только заметка' }),
    ]);
    expect(csv.split('\n')[0]).toBe('Date,Substance,Taken,Dose,TimeSlot,SideEffects,Doses,Mood,Notes,ComplianceNotes');
    expect(csv).toContain(csvCell('пил, "утром"'));
    expect(csv).toContain(csvCell('пропуск поездка'));
    expect(csv).toContain('2026-12-20,,');
    expect(csv).toContain('только заметка');
  });

  it('buildDiaryPrintHtml экранирует пользовательские поля и содержит сводку', () => {
    const html = buildDiaryPrintHtml({
      entries: [
        entry(
          '2026-12-21',
          { 'custom_<b>x</b>': { taken: true, dose: '<100 мг>' } },
          {
            notes: '<script>alert(1)</script>',
            complianceNotes: 'a & b',
          },
        ),
      ],
      getName: (id) => (id.startsWith('custom_') ? id.slice(7) : id),
      streak: 2,
      weekCompliance: 55,
    });
    expect(html).toContain('Дневник приёма БАД');
    expect(html).toContain('Комплаентность 7д: 55%');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;100 мг&gt;');
    expect(html).toContain('a &amp; b');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});

describe('analyzeWeekdayMisses (честный умный анализ)', () => {
  it('находит реальный день недели с пропусками, а не полночь из date', () => {
    const now = new Date(2026, 11, 21, 12, 0, 0); // 21.12.2026
    const days = lastNDays(14, now);
    const entries = days.map((date) => {
      const wd = new Date(`${date}T00:00:00`).getDay();
      const isMonday = wd === 1;
      return entry(date, { a: { taken: !isMonday } });
    });
    const res = analyzeWeekdayMisses(entries, ['a'], now, 14);
    expect(res.length).toBe(1);
    expect(res[0].weekday).toBe(1);
    expect(res[0].label).toBe('Пн');
    expect(res[0].missed).toBe(2); // два понедельника за 14 дней
    expect(res[0].total).toBe(2);
    expect(res[0].missRate).toBe(1);
  });

  it('без пропусков возвращает пустой список', () => {
    const now = new Date(2026, 11, 21, 12, 0, 0);
    const days = lastNDays(14, now);
    const entries = days.map((date) => entry(date, { a: { taken: true } }));
    expect(analyzeWeekdayMisses(entries, ['a'], now, 14)).toEqual([]);
  });
});
