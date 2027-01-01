/**
 * lab-archive.test.ts — локальный архив бланков анализов (OCR-текст).
 *
 * Покрывает: CRUD в he_lab_archive_v1, детерминированные id, лимит 200,
 * обрезку OCR до 20 000 символов, read-back/quota, поиск (без регистра, ё→е,
 * фильтры, сортировка), статистику, JSON round-trip и ошибки LabArchiveError,
 * merge/дедуп, CSV и безопасное чтение битого хранилища.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LAB_ARCHIVE_CSV_HEADERS,
  LAB_ARCHIVE_FORMAT,
  LAB_ARCHIVE_KEY,
  LAB_ARCHIVE_LIMIT,
  LAB_ARCHIVE_OCR_MAX,
  LAB_ARCHIVE_VERSION,
  LabArchiveError,
  addLabArchiveEntry,
  buildLabArchiveCsv,
  exportLabArchiveJson,
  getLabArchiveEntry,
  importLabArchive,
  labArchiveStats,
  listLabArchive,
  mergeLabArchive,
  parseLabArchiveJson,
  removeLabArchiveEntry,
  searchLabArchive,
  updateLabArchiveEntry,
  type LabArchiveEntry,
  type LabArchiveInput,
} from '../lab-archive.engine';
import { localIsoDate } from '../../core/local-date';

const FIXED_NOW = '2026-03-15T10:00:00.000Z';
let idSeq = 0;

function addEntry(
  input: Partial<LabArchiveInput> & Pick<LabArchiveInput, 'date' | 'title' | 'ocrText'>,
  nowIso = FIXED_NOW,
  id?: string,
): LabArchiveEntry {
  idSeq += 1;
  const seq = idSeq;
  return addLabArchiveEntry(
    { ...input },
    {
      now: () => new Date(nowIso),
      idGen: () => id ?? `a_test_${seq}`,
    },
  );
}

function expectArchiveError(fn: () => unknown, code: string, message?: RegExp): LabArchiveError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(LabArchiveError);
    const archiveErr = err as LabArchiveError;
    expect(archiveErr.code).toBe(code);
    if (message) expect(archiveErr.message).toMatch(message);
    return archiveErr;
  }
  throw new Error(`Ожидалась LabArchiveError с кодом ${code}`);
}

function seedSearchFixture() {
  const e1 = addEntry(
    {
      date: '2026-01-10',
      title: 'Липидный профиль',
      lab: 'Инвитро',
      ocrText: 'Холестерин 5.2 ммоль/л',
      tags: ['сердце'],
      markersCount: 4,
    },
    '2026-01-10T09:00:00.000Z',
    'e1',
  );
  const e2 = addEntry(
    {
      date: '2026-02-20',
      title: 'Ферритин и железо',
      lab: 'Хеликс',
      ocrText: 'Ферритин 120 нг/мл, запись Алёны; врач Елена',
      tags: ['ОАК', 'железо'],
      markersCount: 7,
    },
    '2026-02-20T09:00:00.000Z',
    'e2',
  );
  const e3 = addEntry(
    {
      date: '2026-02-20',
      title: 'Гормоны щитовидной',
      lab: 'Инвитро',
      ocrText: 'ТТГ 2.1 мМЕ/л',
      tags: ['щитовидка'],
    },
    '2026-02-20T10:00:00.000Z',
    'e3',
  );
  const e4 = addEntry(
    {
      date: '2026-03-05',
      title: 'Приём у врача',
      ocrText: 'Заметка без лаборатории',
      tags: [],
    },
    '2026-03-05T09:00:00.000Z',
    'e4',
  );
  return { e1, e2, e3, e4 };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CRUD и хранилище архива', () => {
  it('добавляет запись, нормализует поля и читает обратно из he_lab_archive_v1', () => {
    const entry = addEntry(
      {
        date: '2026-03-15',
        title: '  Общий анализ крови  ',
        lab: '  Инвитро  ',
        ocrText: '  Гемоглобин 150\r\nФерритин 120  ',
        tags: [' ОАК ', 'оак', '  ', 'железо'],
        markersCount: 12.9,
      },
      FIXED_NOW,
      'a_fixed_1',
    );

    expect(entry).toMatchObject({
      id: 'a_fixed_1',
      date: '2026-03-15',
      title: 'Общий анализ крови',
      lab: 'Инвитро',
      ocrText: 'Гемоглобин 150\nФерритин 120',
      tags: ['ОАК', 'железо'],
      markersCount: 12,
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    });
    expect(entry.createdAt).toBe(entry.updatedAt);

    const raw = JSON.parse(localStorage.getItem(LAB_ARCHIVE_KEY) || '[]') as unknown;
    expect(Array.isArray(raw)).toBe(true);
    expect(raw).toEqual([entry]);
    expect(listLabArchive()).toEqual([entry]);
    expect(getLabArchiveEntry('a_fixed_1')).toEqual(entry);
    expect(getLabArchiveEntry('нет-такого')).toBeNull();
    expect(getLabArchiveEntry('')).toBeNull();
  });

  it('id детерминированный: a_ + timestamp/счётчик, без Math.random; idGen инъектируется', () => {
    const randomSpy = vi.spyOn(Math, 'random');
    const now = () => new Date('2026-03-15T10:00:00.000Z');
    const first = addLabArchiveEntry({ date: '2026-03-15', title: 'Первый', ocrText: 'Текст 1' }, { now });
    const second = addLabArchiveEntry({ date: '2026-03-15', title: 'Второй', ocrText: 'Текст 2' }, { now });
    expect(randomSpy).not.toHaveBeenCalled();
    const stamp = Date.parse('2026-03-15T10:00:00.000Z').toString(36);
    expect(first.id.startsWith(`a_${stamp}_`)).toBe(true);
    expect(second.id.startsWith(`a_${stamp}_`)).toBe(true);
    expect(first.id).not.toBe(second.id);

    const custom = addLabArchiveEntry(
      { date: '2026-03-15', title: 'Третий', ocrText: 'Текст 3' },
      { now, idGen: () => 'a_custom' },
    );
    expect(custom.id).toBe('a_custom');
    expectArchiveError(
      () =>
        addLabArchiveEntry(
          { date: '2026-03-15', title: 'Дубль id', ocrText: 'Текст 4' },
          { now, idGen: () => 'a_custom' },
        ),
      'bad_entry',
      /уже есть/,
    );
    expectArchiveError(
      () =>
        addLabArchiveEntry({ date: '2026-03-15', title: 'Пустой id', ocrText: 'Текст 5' }, { now, idGen: () => '   ' }),
      'bad_entry',
      /пустой идентификатор/,
    );
  });

  it('валидирует дату, название, текст и число маркеров без записи мусора', () => {
    expectArchiveError(
      () => addEntry({ date: '2026-02-31', title: 'Бланк', ocrText: 'Текст' }),
      'bad_entry',
      /ГГГГ-ММ-ДД/,
    );
    expectArchiveError(
      () => addEntry({ date: '15.03.2026', title: 'Бланк', ocrText: 'Текст' }),
      'bad_entry',
      /ГГГГ-ММ-ДД/,
    );
    expectArchiveError(() => addEntry({ date: '2026-03-15', title: '   ', ocrText: 'Текст' }), 'bad_entry', /название/);
    expectArchiveError(
      () => addEntry({ date: '2026-03-15', title: 'Бланк', ocrText: '   \n  ' }),
      'bad_entry',
      /текст бланка/,
    );
    expectArchiveError(
      () => addEntry({ date: '2026-03-15', title: 'Бланк', ocrText: 'Текст', markersCount: -1 }),
      'bad_entry',
      /маркеров/,
    );
    expect(listLabArchive()).toEqual([]);
    expect(localStorage.getItem(LAB_ARCHIVE_KEY)).toBeNull();
  });

  it('update сохраняет createdAt, обновляет updatedAt, очищает необязательные поля', () => {
    const created = addEntry(
      {
        date: '2026-03-15',
        title: 'Старое название',
        lab: 'Хеликс',
        ocrText: 'Старый текст',
        tags: ['тег'],
        markersCount: 3,
      },
      '2026-03-15T10:00:00.000Z',
      'a_upd',
    );
    const updated = updateLabArchiveEntry(
      'a_upd',
      {
        title: '  Новое название ',
        ocrText: '  Новый текст  ',
        lab: 'Инвитро',
        tags: ['новый', 'новый', ' второй '],
        markersCount: 5,
      },
      { now: () => new Date('2026-03-16T12:30:00.000Z') },
    );
    expect(updated).not.toBeNull();
    expect(updated!.id).toBe(created.id);
    expect(updated!.createdAt).toBe('2026-03-15T10:00:00.000Z');
    expect(updated!.updatedAt).toBe('2026-03-16T12:30:00.000Z');
    expect(updated!.title).toBe('Новое название');
    expect(updated!.lab).toBe('Инвитро');
    expect(updated!.ocrText).toBe('Новый текст');
    expect(updated!.tags).toEqual(['новый', 'второй']);
    expect(updated!.markersCount).toBe(5);
    expect(listLabArchive()).toEqual([updated]);

    const cleared = updateLabArchiveEntry(
      'a_upd',
      { lab: '', tags: [], markersCount: undefined, date: '2026-04-01' },
      { now: () => new Date('2026-03-17T08:00:00.000Z') },
    );
    expect(cleared).not.toBeNull();
    expect(cleared!.date).toBe('2026-04-01');
    expect('lab' in cleared!).toBe(false);
    expect('tags' in cleared!).toBe(false);
    expect('markersCount' in cleared!).toBe(false);
    expect(cleared!.createdAt).toBe('2026-03-15T10:00:00.000Z');
    expect(cleared!.updatedAt).toBe('2026-03-17T08:00:00.000Z');

    expect(updateLabArchiveEntry('нет-записи', { title: 'X' })).toBeNull();
    expectArchiveError(() => updateLabArchiveEntry('a_upd', { date: '2026-13-01' }), 'bad_entry', /ГГГГ-ММ-ДД/);
    expect(getLabArchiveEntry('a_upd')!.date).toBe('2026-04-01');
  });

  it('remove удаляет по id и сообщает, была ли запись', () => {
    addEntry({ date: '2026-03-15', title: 'Первый', ocrText: 'Текст 1' }, FIXED_NOW, 'r1');
    addEntry({ date: '2026-03-16', title: 'Второй', ocrText: 'Текст 2' }, FIXED_NOW, 'r2');
    expect(removeLabArchiveEntry('r1')).toBe(true);
    expect(listLabArchive().map((entry) => entry.id)).toEqual(['r2']);
    expect(getLabArchiveEntry('r1')).toBeNull();
    expect(removeLabArchiveEntry('r1')).toBe(false);
    expect(removeLabArchiveEntry('')).toBe(false);
    expect(removeLabArchiveEntry('   ')).toBe(false);
  });

  it('лимит 200: 201-я запись отклоняется (limit), обновление существующей проходит', () => {
    for (let i = 0; i < LAB_ARCHIVE_LIMIT; i += 1) {
      addLabArchiveEntry(
        { date: '2026-01-01', title: `Бланк ${i}`, ocrText: `Текст ${i}` },
        { idGen: () => `lim_${i}`, now: () => new Date(2026, 0, 1, 0, 0, i) },
      );
    }
    expect(listLabArchive()).toHaveLength(LAB_ARCHIVE_LIMIT);
    const over = expectArchiveError(
      () => addLabArchiveEntry({ date: '2026-01-02', title: 'Лишний', ocrText: 'Текст' }),
      'limit',
      /200/,
    );
    expect(over.message).toContain('лимит');
    expect(listLabArchive()).toHaveLength(LAB_ARCHIVE_LIMIT);

    const updated = updateLabArchiveEntry('lim_0', { title: 'Обновлён' });
    expect(updated!.title).toBe('Обновлён');
    expect(listLabArchive()).toHaveLength(LAB_ARCHIVE_LIMIT);

    expect(removeLabArchiveEntry('lim_0')).toBe(true);
    const added = addLabArchiveEntry({ date: '2026-01-02', title: 'Освободилось', ocrText: 'Текст' });
    expect(added.id).toBeTruthy();
    expect(listLabArchive()).toHaveLength(LAB_ARCHIVE_LIMIT);
  });

  it('ocrText обрезается до 20 000 символов при добавлении, обновлении и чтении', () => {
    const long = 'а'.repeat(25_000);
    const entry = addEntry({ date: '2026-03-15', title: 'Длинный', ocrText: long }, FIXED_NOW, 'long1');
    expect(entry.ocrText).toHaveLength(LAB_ARCHIVE_OCR_MAX);
    expect(LAB_ARCHIVE_OCR_MAX).toBe(20_000);
    const stored = JSON.parse(localStorage.getItem(LAB_ARCHIVE_KEY) || '[]') as LabArchiveEntry[];
    expect(stored[0].ocrText).toHaveLength(LAB_ARCHIVE_OCR_MAX);

    const updated = updateLabArchiveEntry('long1', { ocrText: 'б'.repeat(20_500) });
    expect(updated!.ocrText).toHaveLength(LAB_ARCHIVE_OCR_MAX);
    expect(updated!.ocrText.startsWith('ббб')).toBe(true);

    const rawEntry: LabArchiveEntry = {
      id: 'raw_long',
      date: '2026-03-16',
      title: 'Из хранилища',
      ocrText: 'в'.repeat(30_000),
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    };
    localStorage.setItem(LAB_ARCHIVE_KEY, JSON.stringify([rawEntry]));
    const readBack = listLabArchive();
    expect(readBack).toHaveLength(1);
    expect(readBack[0].ocrText).toHaveLength(LAB_ARCHIVE_OCR_MAX);
  });

  it('запись с read-back: сбой setItem и несовпадение чтения дают код quota', () => {
    const originalSet = localStorage.setItem.bind(localStorage);
    try {
      localStorage.setItem = () => {
        throw new Error('QuotaExceededError');
      };
      const err = expectArchiveError(
        () => addEntry({ date: '2026-03-15', title: 'Без места', ocrText: 'Текст' }, FIXED_NOW, 'q1'),
        'quota',
        /Не удалось сохранить/,
      );
      expect(err.name).toBe('LabArchiveError');
      expect(listLabArchive()).toEqual([]);
    } finally {
      localStorage.setItem = originalSet;
    }

    const originalNoop = localStorage.setItem.bind(localStorage);
    try {
      localStorage.setItem = () => {
        /* запись не сохраняется — read-back вернёт null */
      };
      expectArchiveError(
        () => addEntry({ date: '2026-03-15', title: 'Тихая потеря', ocrText: 'Текст' }, FIXED_NOW, 'q2'),
        'quota',
        /не подтвердилась/,
      );
      expect(listLabArchive()).toEqual([]);
    } finally {
      localStorage.setItem = originalNoop;
    }

    // После восстановления запись снова работает.
    expect(addEntry({ date: '2026-03-15', title: 'Норм', ocrText: 'Текст' }, FIXED_NOW, 'ok1').id).toBe('ok1');
    expect(listLabArchive()).toHaveLength(1);
  });
});

describe('поиск, фильтры и статистика', () => {
  it('ищет по title, lab, ocrText и tags без учёта регистра', () => {
    seedSearchFixture();
    expect(searchLabArchive('ФЕРРИТИН').map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('хеликс').map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('ттг').map((entry) => entry.id)).toEqual(['e3']);
    expect(searchLabArchive('сердце').map((entry) => entry.id)).toEqual(['e1']);
    expect(searchLabArchive('оак').map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('щитовидной').map((entry) => entry.id)).toEqual(['e3']);
    expect(searchLabArchive('нет-такого-слова')).toEqual([]);
    expect(searchLabArchive('   ')).toHaveLength(4);
  });

  it('ё → е в запросе и в тексте, несколько слов — все должны встретиться', () => {
    seedSearchFixture();
    // е в запросе находит ё в тексте, ё в запросе находит е в тексте.
    expect(searchLabArchive('алены').map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('Алёны').map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('Елёна').map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('ферритин железо').map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('ферритин инвитро')).toEqual([]);
    expect(searchLabArchive('хеликс 120').map((entry) => entry.id)).toEqual(['e2']);
  });

  it('сортировка: дата desc, затем createdAt desc', () => {
    seedSearchFixture();
    expect(searchLabArchive('').map((entry) => entry.id)).toEqual(['e4', 'e3', 'e2', 'e1']);
  });

  it('фильтры по лаборатории, датам и тегу', () => {
    seedSearchFixture();
    expect(searchLabArchive('', { lab: 'инвитро' }).map((entry) => entry.id)).toEqual(['e3', 'e1']);
    expect(searchLabArchive('', { lab: '  Хеликс  ' }).map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('', { dateFrom: '2026-02-01', dateTo: '2026-02-28' }).map((entry) => entry.id)).toEqual([
      'e3',
      'e2',
    ]);
    expect(searchLabArchive('', { dateFrom: '2026-02-20' }).map((entry) => entry.id)).toEqual(['e4', 'e3', 'e2']);
    expect(searchLabArchive('', { tag: 'железо' }).map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('', { tag: 'ЖЕЛЕЗО', lab: 'Хеликс' }).map((entry) => entry.id)).toEqual(['e2']);
    expect(searchLabArchive('бланк', { lab: 'Инвитро' })).toEqual([]);
    // Некорректные даты фильтра игнорируются, а не режут выборку.
    expect(searchLabArchive('', { dateFrom: '2026-02-31', dateTo: 'мусор' })).toHaveLength(4);
    expect(searchLabArchive('', { lab: 'нет такой' })).toEqual([]);
  });

  it('labArchiveStats: total и лаборатории с count/lastDate, без пустых лабораторий', () => {
    const { e1, e2, e3, e4 } = seedSearchFixture();
    expect(e1.lab).toBe('Инвитро');
    const stats = labArchiveStats(listLabArchive());
    expect(stats).toEqual({
      total: 4,
      labs: [
        { lab: 'Инвитро', count: 2, lastDate: '2026-02-20' },
        { lab: 'Хеликс', count: 1, lastDate: '2026-02-20' },
      ],
    });
    expect(e2.id).toBe('e2');
    expect(e3.id).toBe('e3');
    expect(e4.lab).toBeUndefined();
    expect(labArchiveStats([])).toEqual({ total: 0, labs: [] });
  });
});

describe('JSON экспорт/импорт', () => {
  it('exportLabArchiveJson → parseLabArchiveJson: round-trip конверта и голого массива', () => {
    seedSearchFixture();
    const exported = exportLabArchiveJson();
    const parsedEnvelope = JSON.parse(exported) as {
      format: string;
      version: number;
      exportedAt: string;
      entries: LabArchiveEntry[];
    };
    expect(parsedEnvelope.format).toBe(LAB_ARCHIVE_FORMAT);
    expect(parsedEnvelope.version).toBe(LAB_ARCHIVE_VERSION);
    expect(Number.isFinite(Date.parse(parsedEnvelope.exportedAt))).toBe(true);
    expect(parsedEnvelope.entries).toEqual(listLabArchive());
    expect(parseLabArchiveJson(exported)).toEqual(listLabArchive());

    const bare = JSON.stringify(listLabArchive());
    expect(parseLabArchiveJson(bare)).toEqual(listLabArchive());
    expect(parseLabArchiveJson(`\uFEFF${exported}`)).toEqual(listLabArchive());
  });

  it('пустой архив: экспорт с entries [], импорт пустого — ошибка empty', () => {
    const exported = exportLabArchiveJson();
    expect((JSON.parse(exported) as { entries: unknown[] }).entries).toEqual([]);
    expectArchiveError(() => parseLabArchiveJson(exported), 'empty', /нет записей/);
    expectArchiveError(() => parseLabArchiveJson(''), 'empty', /пуст/);
    expectArchiveError(() => parseLabArchiveJson('   \n '), 'empty', /пуст/);
    expectArchiveError(() => parseLabArchiveJson('[]'), 'empty', /нет записей/);
  });

  it('коды ошибок: invalid_json и wrong_format', () => {
    expectArchiveError(() => parseLabArchiveJson('{bad json'), 'invalid_json', /корректным JSON/);
    expectArchiveError(() => parseLabArchiveJson('не json'), 'invalid_json', /корректным JSON/);
    for (const bad of [
      '123',
      '"строка"',
      'null',
      'true',
      '{}',
      '{"entries":[]}',
      '{"format":"other","version":1,"entries":[]}',
      '{"format":"lab-archive","version":2,"entries":[]}',
      '{"format":"lab-archive","version":1,"entries":{}}',
    ]) {
      expectArchiveError(() => parseLabArchiveJson(bad), 'wrong_format');
    }
  });

  it('коды ошибок: bad_entry на каждое нарушение записи и дубль id', () => {
    const base: LabArchiveEntry = {
      id: 'x1',
      date: '2026-03-15',
      title: 'Бланк',
      ocrText: 'Текст',
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    };
    const badEntries: Array<[unknown, RegExp]> = [
      [null, /объект/],
      ['строка', /объект/],
      [{ ...base, id: '' }, /id/],
      [{ ...base, date: '2026-02-31' }, /дата/],
      [{ ...base, date: '15-03-2026' }, /дата/],
      [{ ...base, title: '  ' }, /название/],
      [{ ...base, ocrText: '  ' }, /текст/],
      [{ ...base, lab: 42 }, /lab/],
      [{ ...base, tags: 'оак' }, /tags/],
      [{ ...base, tags: ['оак', 5] }, /tags/],
      [{ ...base, markersCount: -1 }, /markersCount/],
      [{ ...base, markersCount: '5' }, /markersCount/],
      [{ ...base, createdAt: 'вчера' }, /createdAt/],
      [{ ...base, updatedAt: undefined }, /updatedAt/],
    ];
    for (const [entry, message] of badEntries) {
      expectArchiveError(() => parseLabArchiveJson(JSON.stringify([entry])), 'bad_entry', message);
    }
    expectArchiveError(
      () => parseLabArchiveJson(JSON.stringify([base, { ...base, title: 'Другой' }])),
      'bad_entry',
      /повторяется id/,
    );
  });

  it('mergeLabArchive: дедуп по id и по date+title+lab, приоритет у existing', () => {
    const e1 = addEntry({ date: '2026-01-10', title: 'Первый', lab: 'Инвитро', ocrText: 'Текст 1' }, FIXED_NOW, 'm1');
    const e2 = addEntry({ date: '2026-02-10', title: 'Второй', lab: 'Хеликс', ocrText: 'Текст 2' }, FIXED_NOW, 'm2');
    const sameId: LabArchiveEntry = { ...e2, title: 'Изменённый', updatedAt: '2026-04-01T00:00:00.000Z' };
    const sameKey: LabArchiveEntry = {
      ...e1,
      id: 'm1-copy',
      title: '  первый ',
      lab: 'инвитро',
    };
    const fresh: LabArchiveEntry = {
      id: 'm3',
      date: '2026-03-10',
      title: 'Третий',
      ocrText: 'Текст 3',
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    };
    const merged = mergeLabArchive([e1, e2], [sameId, sameKey, fresh, fresh]);
    expect(merged.map((entry) => entry.id)).toEqual(['m1', 'm2', 'm3']);
    expect(merged[1].title).toBe('Второй');
    expect(merged).toHaveLength(3);
    expect(mergeLabArchive([], [fresh])).toEqual([fresh]);
  });

  it('importLabArchive: сохраняет слияние, считает added/skipped, соблюдает лимит', () => {
    const e1 = addEntry({ date: '2026-01-10', title: 'Первый', lab: 'Инвитро', ocrText: 'Текст 1' }, FIXED_NOW, 'i1');
    addEntry({ date: '2026-02-10', title: 'Второй', ocrText: 'Текст 2' }, FIXED_NOW, 'i2');
    const fresh: LabArchiveEntry = {
      id: 'i3',
      date: '2026-03-10',
      title: 'Третий',
      lab: 'Хеликс',
      ocrText: 'Текст 3',
      createdAt: '2026-03-10T08:00:00.000Z',
      updatedAt: '2026-03-10T08:00:00.000Z',
    };
    const sameKey: LabArchiveEntry = { ...e1, id: 'i1-copy', title: 'первый' };
    const result = importLabArchive([e1, sameKey, fresh]);
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(2);
    expect(result.total).toBe(3);
    expect(result.entries.map((entry) => entry.id)).toEqual(['i3', 'i2', 'i1']);
    expect(listLabArchive().map((entry) => entry.id)).toEqual(['i3', 'i2', 'i1']);
    expect(getLabArchiveEntry('i3')!.createdAt).toBe('2026-03-10T08:00:00.000Z');

    const again = importLabArchive([fresh]);
    expect(again.added).toBe(0);
    expect(again.skipped).toBe(1);
    expect(again.total).toBe(3);
    expect(listLabArchive()).toHaveLength(3);
  });

  it('importLabArchive сверх лимита 200 отклоняется с кодом limit и не пишет частично', () => {
    for (let i = 0; i < LAB_ARCHIVE_LIMIT - 1; i += 1) {
      addLabArchiveEntry(
        { date: '2026-01-01', title: `Импорт ${i}`, ocrText: `Текст ${i}` },
        { idGen: () => `imp_${i}` },
      );
    }
    const fresh = (id: string): LabArchiveEntry => ({
      id,
      date: '2026-03-01',
      title: `Новый ${id}`,
      ocrText: 'Текст',
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    });
    const one = importLabArchive([fresh('n1')]);
    expect(one.added).toBe(1);
    expect(listLabArchive()).toHaveLength(LAB_ARCHIVE_LIMIT);

    expectArchiveError(() => importLabArchive([fresh('n2'), fresh('n3')]), 'limit', /лимит|Лимит/);
    expect(listLabArchive()).toHaveLength(LAB_ARCHIVE_LIMIT);
    expect(getLabArchiveEntry('n2')).toBeNull();
    expect(getLabArchiveEntry('n3')).toBeNull();
  });

  it('buildLabArchiveCsv: BOM, заголовок, кавычки, переводы строк и антиформула', () => {
    const entry: LabArchiveEntry = {
      id: 'csv1',
      date: '2026-03-15',
      title: 'Бланк; "кавычки"',
      lab: '=SUM(A1)',
      ocrText: 'строка 1\nстрока 2',
      tags: ['ОАК', 'железо'],
      markersCount: 7,
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    };
    const csv = buildLabArchiveCsv([entry]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const firstLine = csv.slice(1).split('\n')[0];
    expect(firstLine).toBe(LAB_ARCHIVE_CSV_HEADERS.join(';'));
    expect(firstLine).toBe('Дата;Название;Лаборатория;Теги;Маркеров;Создано;Обновлено;Текст');
    expect(csv).toContain('"2026-03-15"');
    expect(csv).toContain('"Бланк; ""кавычки"""');
    expect(csv).toContain('"\'=SUM(A1)"');
    expect(csv).toContain('"ОАК, железо"');
    expect(csv).toContain('"7"');
    expect(csv).toContain('"строка 1\nстрока 2"');
    expect(buildLabArchiveCsv([])).toBe(`\uFEFF${LAB_ARCHIVE_CSV_HEADERS.join(';')}`);
  });
});

describe('битое хранилище и канон дат', () => {
  it('мусор в localStorage и битые записи игнорируются поштучно', () => {
    localStorage.setItem(LAB_ARCHIVE_KEY, '{bad json');
    expect(listLabArchive()).toEqual([]);
    localStorage.setItem(LAB_ARCHIVE_KEY, JSON.stringify({ not: 'array' }));
    expect(listLabArchive()).toEqual([]);
    localStorage.setItem(LAB_ARCHIVE_KEY, 'null');
    expect(listLabArchive()).toEqual([]);

    const valid: LabArchiveEntry = {
      id: 'ok1',
      date: '2026-03-15',
      title: 'Валидный',
      ocrText: 'Текст',
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    };
    localStorage.setItem(
      LAB_ARCHIVE_KEY,
      JSON.stringify([
        null,
        42,
        'строка',
        {},
        { ...valid, id: '' },
        { ...valid, id: 'bad-date', date: '2026-02-31' },
        { ...valid, id: 'bad-title', title: '   ' },
        { ...valid, id: 'bad-text', ocrText: 42 },
        { ...valid, id: 'bad-created', createdAt: 'вчера' },
        { ...valid, id: 'bad-updated', updatedAt: '' },
        valid,
        { ...valid, id: 'ok1', title: 'Дубль id' },
        { ...valid, id: 'ok2', title: 'С мусорными полями', lab: 42, tags: ['тег', 5], markersCount: -3 },
      ]),
    );
    const list = listLabArchive();
    expect(list.map((entry) => entry.id)).toEqual(['ok1', 'ok2']);
    expect(list[0].title).toBe('Валидный');
    expect(list[1].lab).toBeUndefined();
    expect(list[1].tags).toEqual(['тег']);
    expect(list[1].markersCount).toBeUndefined();
  });

  it('из 205 записей в хранилище список отдаёт 200 самых свежих по createdAt', () => {
    const entries: LabArchiveEntry[] = [];
    for (let i = 0; i < 205; i += 1) {
      entries.push({
        id: `many_${i}`,
        date: '2026-01-01',
        title: `Запись ${i}`,
        ocrText: `Текст ${i}`,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
        updatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
      });
    }
    localStorage.setItem(LAB_ARCHIVE_KEY, JSON.stringify(entries));
    const list = listLabArchive();
    expect(list).toHaveLength(LAB_ARCHIVE_LIMIT);
    expect(list[0].id).toBe('many_204');
    expect(list[199].id).toBe('many_5');
  });

  it('даты только через core/local-date: в движке нет UTC-срезов и Math.random', () => {
    const src = readFileSync(join(process.cwd(), 'src/engines/lab-archive.engine.ts'), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/\.toISOString\(\)\s*\.slice\(\s*0\s*,\s*10\s*\)/);
    expect(code).not.toMatch(/\.toISOString\(\)\s*\.split\(\s*['"]T['"]\s*\)\s*\[\s*0\s*\]/);
    expect(code).not.toContain('Math.random');
    expect(code).toMatch(/import\s*\{\s*isIsoDate\s*\}\s*from\s*'\.\.\/core\/local-date'/);

    // Календарная дата хранится как есть (локальный канон), без пересчёта в UTC.
    const lateEvening = new Date(2026, 11, 31, 23, 30);
    const date = localIsoDate(lateEvening);
    expect(date).toBe('2026-12-31');
    const entry = addEntry({ date, title: 'Новогодний бланк', ocrText: 'Текст' }, FIXED_NOW, 'ny');
    expect(entry.date).toBe('2026-12-31');
    expect(getLabArchiveEntry('ny')!.date).toBe('2026-12-31');
  });
});
