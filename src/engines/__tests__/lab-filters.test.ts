/**
 * lab-filters.test.ts — сохранённые фильтры таблицы анализов.
 *
 * Чистый движок: CRUD в localStorage (`he_lab_filters_v1`), валидация имени,
 * лимит 20, игнор мусора при чтении и применение критериев к строкам.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LAB_FILTERS_KEY,
  LAB_FILTERS_LIMIT,
  applyLabFilter,
  deleteLabFilter,
  getLabsSystem,
  listLabFilters,
  resolveLabRowFlag,
  saveLabFilter,
  type LabFilterRow,
} from '../lab-filters.engine';

const row = (code: string, extra: Partial<LabFilterRow> = {}): LabFilterRow => ({
  code,
  name: code,
  date: '2026-01-10',
  value: 10,
  unit: 'U/L',
  ...extra,
});

beforeEach(() => {
  localStorage.clear();
});

describe('хранилище фильтров', () => {
  it('пустое хранилище — пустой список', () => {
    expect(listLabFilters()).toEqual([]);
  });

  it('saveLabFilter сохраняет нормализованный фильтр в he_lab_filters_v1', () => {
    const saved = saveLabFilter({
      name: '  Печень и АЛТ  ',
      query: '  алт ',
      categories: ['hepatic', 'hepatic', ' '],
      flags: ['high', 'low', 'bogus' as never],
      dateFrom: '2026-01-01',
      dateTo: '2026-02-01',
      onlyAbnormal: true,
    });
    expect(saved.id).toBeTruthy();
    expect(saved.name).toBe('Печень и АЛТ');
    expect(saved.query).toBe('алт');
    expect(saved.categories).toEqual(['hepatic']);
    expect(saved.flags).toEqual(['high', 'low']);
    expect(saved.dateFrom).toBe('2026-01-01');
    expect(saved.dateTo).toBe('2026-02-01');
    expect(saved.onlyAbnormal).toBe(true);
    expect(Number.isNaN(Date.parse(saved.createdAt))).toBe(false);
    expect(saved.updatedAt).toBe(saved.createdAt);

    const stored = JSON.parse(localStorage.getItem(LAB_FILTERS_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe(saved.id);
    expect(listLabFilters()).toEqual([saved]);
  });

  it('saveLabFilter с совпавшим id обновляет запись, сохраняя createdAt', () => {
    const first = saveLabFilter({ name: 'Первый', query: 'alt', onlyAbnormal: true });
    const updated = saveLabFilter({ id: first.id, name: 'Второй', categories: ['renal'] });
    expect(updated.id).toBe(first.id);
    expect(updated.name).toBe('Второй');
    expect(updated.createdAt).toBe(first.createdAt);
    expect(updated.query).toBeUndefined();
    expect(updated.onlyAbnormal).toBe(false);
    expect(updated.categories).toEqual(['renal']);
    expect(listLabFilters()).toHaveLength(1);
    expect(listLabFilters()[0].name).toBe('Второй');
  });

  it('пустое имя — ошибка, фильтр не сохраняется', () => {
    expect(() => saveLabFilter({ name: '   ' })).toThrow(/Введите название фильтра/);
    expect(listLabFilters()).toEqual([]);
    expect(localStorage.getItem(LAB_FILTERS_KEY)).toBeNull();
  });

  it('слишком длинное имя — ошибка', () => {
    expect(() => saveLabFilter({ name: 'а'.repeat(81) })).toThrow(/длиннее 80/);
    expect(listLabFilters()).toEqual([]);
  });

  it('лимит 20: 21-й новый фильтр отклоняется, обновление существующего проходит', () => {
    for (let i = 0; i < LAB_FILTERS_LIMIT; i += 1) {
      saveLabFilter({ name: `Фильтр ${i}` });
    }
    expect(listLabFilters()).toHaveLength(LAB_FILTERS_LIMIT);
    expect(() => saveLabFilter({ name: 'Лишний' })).toThrow(new RegExp(`лимит.*${LAB_FILTERS_LIMIT}`));
    expect(listLabFilters()).toHaveLength(LAB_FILTERS_LIMIT);

    const existing = listLabFilters()[0];
    const updated = saveLabFilter({ id: existing.id, name: 'Обновлённый' });
    expect(updated.id).toBe(existing.id);
    expect(listLabFilters()).toHaveLength(LAB_FILTERS_LIMIT);

    expect(deleteLabFilter(existing.id)).toBe(true);
    expect(listLabFilters()).toHaveLength(LAB_FILTERS_LIMIT - 1);
    expect(() => saveLabFilter({ name: 'Освободилось место' })).not.toThrow();
  });

  it('deleteLabFilter удаляет по id и сообщает, была ли запись', () => {
    const a = saveLabFilter({ name: 'A' });
    const b = saveLabFilter({ name: 'B' });
    expect(deleteLabFilter(a.id)).toBe(true);
    expect(listLabFilters().map((f) => f.id)).toEqual([b.id]);
    expect(deleteLabFilter(a.id)).toBe(false);
    expect(deleteLabFilter('')).toBe(false);
  });

  it('мусор в localStorage игнорируется, валидные записи читаются безопасно', () => {
    localStorage.setItem(LAB_FILTERS_KEY, '{bad json');
    expect(listLabFilters()).toEqual([]);

    localStorage.setItem(LAB_FILTERS_KEY, JSON.stringify({ not: 'array' }));
    expect(listLabFilters()).toEqual([]);

    localStorage.setItem(
      LAB_FILTERS_KEY,
      JSON.stringify([
        null,
        42,
        'строка',
        {},
        { id: 'only-id' },
        { name: 'без id' },
        { id: 123, name: 'id не строка' },
        {
          id: 'ok',
          name: '  Валидный  ',
          query: 99,
          categories: ['hepatic', 'hepatic', 5],
          flags: ['high', 'bad'],
          dateFrom: '2026-02-31',
          dateTo: '2026-01-01',
          onlyAbnormal: 'yes',
        },
        { id: 'ok', name: 'Дубль id' },
        { id: 'no-time', name: 'Без времени' },
      ]),
    );
    const filters = listLabFilters();
    expect(filters.map((f) => f.id).sort()).toEqual(['no-time', 'ok']);
    const valid = filters.find((f) => f.id === 'ok')!;
    expect(valid.name).toBe('Валидный');
    expect(valid.query).toBeUndefined();
    expect(valid.categories).toEqual(['hepatic']);
    expect(valid.flags).toEqual(['high']);
    expect(valid.dateFrom).toBeUndefined();
    expect(valid.dateTo).toBe('2026-01-01');
    expect(valid.onlyAbnormal).toBe(false);
    expect(valid.createdAt).toBe('');
    expect(valid.updatedAt).toBe('');
  });

  it('ошибка записи в localStorage — понятная ошибка сохранения', () => {
    const original = localStorage.setItem.bind(localStorage);
    localStorage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    try {
      expect(() => saveLabFilter({ name: 'Без места' })).toThrow(/Не удалось сохранить фильтр/);
    } finally {
      localStorage.setItem = original;
    }
  });
});

describe('категории маркеров', () => {
  it('getLabsSystem — прежняя карта систем', () => {
    expect(getLabsSystem('ALT')).toBe('hepatic');
    expect(getLabsSystem('glu')).toBe('metabolic');
    expect(getLabsSystem('CRP')).toBe('cardio');
    expect(getLabsSystem('НЕИЗВЕСТНЫЙ')).toBe('other');
  });
});

describe('applyLabFilter', () => {
  const rows: LabFilterRow[] = [
    row('ALT', { name: 'АЛТ', date: '2026-01-10', value: 55, refLow: 0, refHigh: 40 }),
    row('AST', { name: 'АСТ', date: '2026-02-10', value: 25, refLow: 0, refHigh: 40 }),
    row('GLU', { name: 'Глюкоза', date: '2026-03-10', value: 5.2, refLow: 3.5, refHigh: 5.5, unit: 'mmol/L' }),
  ];

  it('пустой фильтр возвращает копию всех строк', () => {
    const out = applyLabFilter(rows, {});
    expect(out).toEqual(rows);
    expect(out).not.toBe(rows);
    expect(applyLabFilter(rows, null)).toEqual(rows);
    expect(applyLabFilter(rows, undefined)).toEqual(rows);
    expect(applyLabFilter(rows, { query: '   ', categories: [] })).toEqual(rows);
  });

  it('query ищет по названию и коду без учёта регистра', () => {
    expect(applyLabFilter(rows, { query: 'алт' }).map((r) => r.code)).toEqual(['ALT']);
    expect(applyLabFilter(rows, { query: '  глюкоз ' }).map((r) => r.code)).toEqual(['GLU']);
    expect(applyLabFilter(rows, { query: 'ast' }).map((r) => r.code)).toEqual(['AST']);
    expect(applyLabFilter(rows, { query: 'нет такого' })).toEqual([]);
  });

  it('categories фильтрует по системе маркера (и по categoryOf)', () => {
    expect(applyLabFilter(rows, { categories: ['hepatic'] }).map((r) => r.code)).toEqual(['ALT', 'AST']);
    expect(applyLabFilter(rows, { categories: ['metabolic'] }).map((r) => r.code)).toEqual(['GLU']);
    expect(applyLabFilter(rows, { categories: ['hepatic', 'metabolic'] })).toHaveLength(3);
    expect(applyLabFilter(rows, { categories: ['renal'] })).toEqual([]);
    expect(
      applyLabFilter([row('X', { category: 'custom' }), row('ALT')], { categories: ['custom'] }).map((r) => r.code),
    ).toEqual(['X']);
    expect(
      applyLabFilter(
        rows,
        { categories: ['custom'] },
        { categoryOf: (r) => (r.code === 'AST' ? 'custom' : undefined) },
      ).map((r) => r.code),
    ).toEqual(['AST']);
  });

  it('только отклонения: high/low из границ и знака, unknown не проходит', () => {
    const list: LabFilterRow[] = [
      row('HIGH', { value: 50, refLow: 0, refHigh: 40 }),
      row('LOW', { value: 3, refLow: 5, refHigh: 10 }),
      row('NORMAL', { value: 20, refLow: 0, refHigh: 40 }),
      row('BOUND_HIGH', { value: 40, bound: '>', refLow: 0, refHigh: 40 }),
      row('BOUND_UNKNOWN', { value: 5, bound: '>', refLow: 0, refHigh: 40 }),
      row('UNKNOWN', {}),
      row('FLAG_LOW', { flag: 'low' }),
      row('IS_ABNORMAL', { isAbnormal: true }),
    ];
    expect(applyLabFilter(list, { onlyAbnormal: true }).map((r) => r.code)).toEqual([
      'HIGH',
      'LOW',
      'BOUND_HIGH',
      'FLAG_LOW',
      'IS_ABNORMAL',
    ]);
  });

  it('flags оставляет только перечисленные флаги', () => {
    const list: LabFilterRow[] = [
      row('A', { flag: 'high' }),
      row('B', { flag: 'low' }),
      row('C', { flag: 'normal' }),
      row('D', { flag: 'unknown' }),
    ];
    expect(applyLabFilter(list, { flags: ['normal'] }).map((r) => r.code)).toEqual(['C']);
    expect(applyLabFilter(list, { flags: ['high', 'low'] }).map((r) => r.code)).toEqual(['A', 'B']);
    // Неизвестные значения флагов не считаются критерием.
    expect(applyLabFilter(list, { flags: ['bogus' as never] })).toHaveLength(4);
  });

  it('диапазон дат включительно; строки без даты при активном диапазоне не проходят', () => {
    expect(applyLabFilter(rows, { dateFrom: '2026-01-10' }).map((r) => r.code)).toEqual(['ALT', 'AST', 'GLU']);
    expect(applyLabFilter(rows, { dateFrom: '2026-02-10' }).map((r) => r.code)).toEqual(['AST', 'GLU']);
    expect(applyLabFilter(rows, { dateTo: '2026-02-10' }).map((r) => r.code)).toEqual(['ALT', 'AST']);
    expect(applyLabFilter(rows, { dateFrom: '2026-02-10', dateTo: '2026-02-10' }).map((r) => r.code)).toEqual(['AST']);
    const withUndated = [...rows, row('NO_DATE', { date: undefined })];
    expect(applyLabFilter(withUndated, { dateFrom: '2026-01-01' }).map((r) => r.code)).toEqual(['ALT', 'AST', 'GLU']);
    // Некорректные даты в фильтре игнорируются.
    expect(applyLabFilter(rows, { dateFrom: '2026-02-31', dateTo: 'мусор' })).toHaveLength(3);
    // Время в дате строки отсекается до дня.
    expect(applyLabFilter([row('T', { date: '2026-02-10T12:00:00' })], { dateTo: '2026-02-10' })).toHaveLength(1);
  });

  it('критерии комбинируются пересечением', () => {
    const out = applyLabFilter(rows, {
      query: 'а',
      categories: ['hepatic'],
      onlyAbnormal: true,
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
    });
    expect(out.map((r) => r.code)).toEqual(['ALT']);
  });

  it('flagOf переопределяет вердикт строки (пол/фаза/единицы)', () => {
    const normalRow = row('HCT', { value: 49, refLow: 36, refHigh: 52 });
    expect(applyLabFilter([normalRow], { onlyAbnormal: true })).toEqual([]);
    expect(applyLabFilter([normalRow], { onlyAbnormal: true }, { flagOf: () => 'high' }).map((r) => r.code)).toEqual([
      'HCT',
    ]);
    expect(resolveLabRowFlag(normalRow)).toBe('normal');
    expect(resolveLabRowFlag(normalRow, { flagOf: () => 'low' })).toBe('low');
  });

  it('входные строки и фильтр не мутируются', () => {
    const input = rows.map((r) => ({ ...r }));
    const snapshot = JSON.stringify(input);
    const filter = { categories: ['hepatic'], query: 'a', onlyAbnormal: true };
    const filterSnapshot = JSON.stringify(filter);
    applyLabFilter(input, filter);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(JSON.stringify(filter)).toBe(filterSnapshot);
  });
});
