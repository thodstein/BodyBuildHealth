/**
 * health-diary-review-fixes.test.ts — правки ревью волны 13:
 * возврат live-среза при миграции/чтении >365, одна запись на дату across live+archive,
 * безопасное чтение флагов при недоступном storage, локальная граница 30 дней в симптомах.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  addUnifiedHealthEntryChecked,
  getUnifiedHealthArchived,
  getUnifiedHealthEntries,
  getUnifiedSymptomSummary,
  resetUnifiedHealthDiary,
  updateUnifiedHealthEntryChecked,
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  resetUnifiedHealthDiary();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('health-diary — live-срез, миграция и одна запись на дату', () => {
  it('raw live >365 с флагом миграции нормализуется при чтении: overflow в архив, возврат — live-срез', () => {
    const many = manyEntries(400);
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify(many));
    localStorage.setItem('he_health_diary_migrated_v1', '1');
    localStorage.setItem('he_health_diary_symptoms_merged_v1', '1');

    const live = getUnifiedHealthEntries();
    const archive = getUnifiedHealthArchived();
    expect(live).toHaveLength(UNIFIED_HEALTH_CAP);
    expect(live[0].date).toBe(many[399].date);
    expect(live[live.length - 1].date).toBe(many[35].date);
    expect(archive).toHaveLength(35);
    expect(archive[0].date).toBe(many[34].date);
    expect(archive[archive.length - 1].date).toBe(many[0].date);
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toHaveLength(UNIFIED_HEALTH_CAP);
    expect(new Set([...live, ...archive].map((e) => e.date)).size).toBe(400);
  });

  it('legacy-миграция >365: возврат — только live, overflow в архиве, без дублей rows+archive', () => {
    const many = manyEntries(400);
    localStorage.setItem(
      'he_pain_diary',
      JSON.stringify(many.map((e) => ({ date: e.date, zones: e.pain!.zones, totalScore: e.pain!.totalScore }))),
    );

    const live = getUnifiedHealthEntries();
    const archive = getUnifiedHealthArchived();
    expect(live).toHaveLength(UNIFIED_HEALTH_CAP);
    expect(live[0].date).toBe(many[399].date);
    expect(live[live.length - 1].date).toBe(many[35].date);
    expect(archive).toHaveLength(35);
    expect(archive[0].date).toBe(many[34].date);
    expect(archive[archive.length - 1].date).toBe(many[0].date);
    const exported = [...live, ...archive].map((e) => e.date);
    expect(exported).toHaveLength(400);
    expect(new Set(exported).size).toBe(400);

    const again = getUnifiedHealthEntries();
    expect(again).toHaveLength(UNIFIED_HEALTH_CAP);
    expect(new Set([...again, ...getUnifiedHealthArchived()].map((e) => e.date)).size).toBe(400);
  });

  it('add на дату из архива: архивная копия удаляется, live получает новую, одна строка на дату', () => {
    const D = '2026-01-10';
    localStorage.setItem(
      UNIFIED_HEALTH_ARCHIVE_KEY,
      JSON.stringify([
        entry('2020-01-01', { id: 'arch-old', notes: 'старое' }),
        entry(D, { id: 'arch-D', notes: 'архивное' }),
      ]),
    );

    const live = addUnifiedHealthEntryChecked({
      date: D,
      pain: null,
      symptoms: [{ id: 's1', name: 'Головная боль', severity: 3 }],
      neuro: null,
      acne: null,
      hemato: null,
      notes: 'новая',
    });
    expect(live).not.toBeNull();
    expect(live!.find((e) => e.date === D)?.notes).toBe('новая');

    const archive = getUnifiedHealthArchived();
    expect(archive.some((e) => e.date === D)).toBe(false);
    expect(archive.some((e) => e.date === '2020-01-01')).toBe(true);
    expect(archive).toHaveLength(1);

    const exported = [...getUnifiedHealthEntries(), ...archive].filter((e) => e.date === D);
    expect(exported).toHaveLength(1);
    expect(exported[0].notes).toBe('новая');
  });

  it('update live-даты, которая осталась в архиве: архивная копия удаляется, одна строка на дату', () => {
    const D = '2026-01-10';
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([entry(D, { id: 'live-D', notes: 'до' })]));
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify([entry(D, { id: 'arch-D', notes: 'архив' })]));
    localStorage.setItem('he_health_diary_migrated_v1', '1');
    localStorage.setItem('he_health_diary_symptoms_merged_v1', '1');

    const updated = updateUnifiedHealthEntryChecked(D, (e) => {
      e.notes = 'после';
    });
    expect(updated).not.toBeNull();
    expect(updated!.find((e) => e.date === D)?.notes).toBe('после');
    expect(getUnifiedHealthArchived().some((e) => e.date === D)).toBe(false);
    const exported = [...getUnifiedHealthEntries(), ...getUnifiedHealthArchived()].filter((e) => e.date === D);
    expect(exported).toHaveLength(1);
    expect(exported[0].notes).toBe('после');
  });
});

describe('health-diary — storage/TZ edges', () => {
  it('исключение localStorage.getItem не роняет getUnifiedHealthEntries', () => {
    const allThrow = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(() => getUnifiedHealthEntries()).not.toThrow();
    expect(getUnifiedHealthEntries()).toEqual([]);
    allThrow.mockRestore();

    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([entry('2026-01-01')]));
    localStorage.setItem('he_health_diary_migrated_v1', '1');
    const origGet = localStorage.getItem.bind(localStorage);
    vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === 'he_health_diary_symptoms_merged_v1') throw new Error('storage disabled');
      return origGet(key);
    });
    expect(() => getUnifiedHealthEntries()).not.toThrow();
    expect(getUnifiedHealthEntries().map((e) => e.date)).toEqual(['2026-01-01']);
  });

  it('getUnifiedSymptomSummary: граница 30 дней по локальному календарю (поздний вечер)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 23, 30));
    const today = localIsoDate();
    const cutoff = shiftIsoDate(today, -30);
    const older = shiftIsoDate(today, -31);

    const entries = [
      entry(older, { symptoms: [{ id: 'o', name: 'Старое', severity: 4 }] }),
      entry(cutoff, { symptoms: [{ id: 'c', name: 'На границе', severity: 2 }] }),
      entry(today, { symptoms: [{ id: 't', name: 'Свежее', severity: 1 }] }),
    ];
    const summary = getUnifiedSymptomSummary(entries, 30);
    const names = summary.map((r) => r.symptomName);
    expect(names).toContain('На границе');
    expect(names).toContain('Свежее');
    expect(names).not.toContain('Старое');
    expect(summary.find((r) => r.symptomName === 'На границе')?.count).toBe(1);
  });
});
