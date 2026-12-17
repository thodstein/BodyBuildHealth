/**
 * health-diary-archive.test.ts — архив переполнения unified-дневника:
 * старше 365 → в he_health_diary_archive (DESC, дедуп), атомарный откат обоих
 * ключей при quota/read-back сбое, update/delete не портят архив, очистка честная.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  addUnifiedHealthEntry,
  deleteUnifiedHealthEntry,
  getUnifiedHealthArchived,
  getUnifiedHealthEntries,
  resetUnifiedHealthDiary,
  saveUnifiedHealthEntries,
  updateUnifiedHealthEntry,
  UNIFIED_HEALTH_ARCHIVE_KEY,
  UNIFIED_HEALTH_CAP,
  UNIFIED_HEALTH_KEY,
  type UnifiedHealthEntry,
} from '../health-diary.engine';

const makeDate = (offset: number): string => new Date(Date.UTC(2024, 0, 1 + offset)).toISOString().slice(0, 10);

const entry = (date: string, over: Partial<UnifiedHealthEntry> = {}): UnifiedHealthEntry => ({
  id: `id_${date}`,
  date,
  pain: { zones: { shoulders: 3 }, totalScore: 3 },
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  notes: '',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
  ...over,
});

const manyEntries = (count: number, startOffset = 0): UnifiedHealthEntry[] =>
  Array.from({ length: count }, (_, i) => entry(makeDate(startOffset + i)));

beforeEach(() => {
  localStorage.clear();
  resetUnifiedHealthDiary();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('health-diary.engine — архив переполнения > 365', () => {
  it('live хранит новейшие 365, старшие 35 уезжают в архив DESC без потерь', () => {
    const all = manyEntries(400);
    expect(saveUnifiedHealthEntries(all)).toBe(true);

    const live = getUnifiedHealthEntries();
    const archive = getUnifiedHealthArchived();
    expect(live).toHaveLength(UNIFIED_HEALTH_CAP);
    expect(live[0].date).toBe(all[399].date);
    expect(live[live.length - 1].date).toBe(all[35].date);
    expect(archive).toHaveLength(35);
    expect(archive[0].date).toBe(all[34].date);
    expect(archive[archive.length - 1].date).toBe(all[0].date);

    const liveDates = new Set(live.map((e) => e.date));
    for (const archived of archive) expect(liveDates.has(archived.date)).toBe(false);
    const allDates = new Set([...live, ...archive].map((e) => e.date));
    expect(allDates.size).toBe(400);
  });

  it('мержит архив с дедупом по id и по date+createdAt/updatedAt (новое перезаписывает старое)', () => {
    localStorage.setItem(
      UNIFIED_HEALTH_ARCHIVE_KEY,
      JSON.stringify([
        entry('2020-01-01', { id: 'old1', notes: 'старое' }),
        entry('2020-01-02', { id: '', notes: 'старое', createdAt: 'c1', updatedAt: 'u1' }),
      ]),
    );
    const newer365 = manyEntries(365, 500);
    const overflowA = entry('2020-01-01', { id: 'old1', notes: 'новое' });
    const overflowB = entry('2020-01-02', { id: '', notes: 'новое', createdAt: 'c1', updatedAt: 'u1' });
    expect(saveUnifiedHealthEntries([...newer365, overflowA, overflowB])).toBe(true);

    const archive = getUnifiedHealthArchived();
    expect(archive).toHaveLength(2);
    expect(archive.find((e) => e.date === '2020-01-01')?.notes).toBe('новое');
    expect(archive.find((e) => e.date === '2020-01-02')?.notes).toBe('новое');
  });

  it('quota-сбой live после записи архива откатывает оба ключа', () => {
    const all = manyEntries(400);
    expect(saveUnifiedHealthEntries(all)).toBe(true);
    const liveRaw = localStorage.getItem(UNIFIED_HEALTH_KEY);
    const archiveRaw = localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY);
    expect(archiveRaw).not.toBeNull();

    const extraNewest = entry(makeDate(1000));
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === UNIFIED_HEALTH_KEY) throw new DOMException('QuotaExceededError');
      orig(key, value);
    });
    expect(saveUnifiedHealthEntries([extraNewest, ...all])).toBe(false);
    expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBe(liveRaw);
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBe(archiveRaw);
    expect(getUnifiedHealthArchived()).toHaveLength(35);
    spy.mockRestore();
  });

  it('quota-сбой записи архива не трогает live и архив', () => {
    const all = manyEntries(400);
    expect(saveUnifiedHealthEntries(all)).toBe(true);
    const liveRaw = localStorage.getItem(UNIFIED_HEALTH_KEY);
    const archiveRaw = localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY);

    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === UNIFIED_HEALTH_ARCHIVE_KEY) throw new DOMException('QuotaExceededError');
      orig(key, value);
    });
    expect(saveUnifiedHealthEntries([entry(makeDate(1000)), ...all])).toBe(false);
    expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBe(liveRaw);
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBe(archiveRaw);
    spy.mockRestore();
  });

  it('read-back сбой (setItem молча не записал live) откатывает и архив, и live', () => {
    const all = manyEntries(400);
    expect(saveUnifiedHealthEntries(all)).toBe(true);
    const liveRaw = localStorage.getItem(UNIFIED_HEALTH_KEY);
    const archiveRaw = localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY);

    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === UNIFIED_HEALTH_KEY) return;
      orig(key, value);
    });
    expect(saveUnifiedHealthEntries([entry(makeDate(1000)), ...all])).toBe(false);
    expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBe(liveRaw);
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBe(archiveRaw);
    spy.mockRestore();
  });

  it('update/delete live-записей не меняют архив; удаление архивной даты её не стирает', () => {
    const all = manyEntries(400);
    expect(saveUnifiedHealthEntries(all)).toBe(true);
    const archiveRaw = localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY);
    const newest = all[399].date;
    const oldest = all[0].date;

    updateUnifiedHealthEntry(newest, (e) => {
      e.notes = 'обновлено';
    });
    deleteUnifiedHealthEntry(all[398].date);
    deleteUnifiedHealthEntry(oldest);

    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBe(archiveRaw);
    expect(getUnifiedHealthArchived()).toHaveLength(35);
    expect(getUnifiedHealthArchived().some((e) => e.date === oldest)).toBe(true);
  });

  it('add на лимите 365 вытесняет только одну старейшую запись в архив и не теряет историю', () => {
    const initial = manyEntries(365);
    expect(saveUnifiedHealthEntries(initial)).toBe(true);
    const nextDate = manyEntries(1, 1000)[0];
    const returned = addUnifiedHealthEntry({
      date: nextDate.date,
      pain: { zones: { knees: 2 }, totalScore: 2 },
      symptoms: [],
      neuro: null,
      acne: null,
      hemato: null,
      notes: 'новая',
    });

    expect(returned).toHaveLength(UNIFIED_HEALTH_CAP);
    const live = getUnifiedHealthEntries();
    expect(live).toHaveLength(UNIFIED_HEALTH_CAP);
    expect(live[0].date).toBe(nextDate.date);
    expect(live.some((e) => e.date === initial[0].date)).toBe(false);
    expect(returned.some((e) => e.date === initial[0].date)).toBe(false);
    const archive = getUnifiedHealthArchived();
    expect(archive).toHaveLength(1);
    expect(archive[0].date).toBe(initial[0].date);
    const allDates = new Set([...live, ...archive].map((e) => e.date));
    expect(allDates.size).toBe(366);
  });

  it('resetUnifiedHealthDiary очищает оба ключа', () => {
    expect(saveUnifiedHealthEntries(manyEntries(400))).toBe(true);
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).not.toBeNull();
    resetUnifiedHealthDiary();
    expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBeNull();
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBeNull();
    expect(getUnifiedHealthArchived()).toEqual([]);
  });
});
