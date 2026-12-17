/**
 * profile-diaries-w6d1.test.tsx — регрессии волны W6-D1:
 * 1) quick-add «Сон»: доменный лимит 2000 + архив переполнения, read-back и откат;
 * 2) quick-add «Инъекция»: checked-сохранение в порядке ASC, «Повторить» видит свежую;
 * 3) импорт целей мержит неизвестные ключи he_diary_goals (waterMl);
 * 4) daysSinceLast считается по локальному календарю (без UTC-сдвига).
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { ProfileDiariesTab, daysSinceLast } from '../ProfileDiariesTab';
import { localIsoDate, localIsoDateOffset, shiftIsoDate } from '../../../../core/local-date';
import { memoryStore } from '../../../../engines/weight-photo-store';
import { toastStore, type Toast } from '../../../../core/toast';

const SLEEP_KEY = 'he_sleep_diary';
const SLEEP_ARCHIVE_KEY = 'he_sleep_diary_archive';
const INJECTION_KEY = 'he_injection_diary';
const INJECTION_ARCHIVE_KEY = 'he_injection_diary_archive';

const sleepRow = (date: string, over: Record<string, unknown> = {}) => ({
  date,
  hours: 7,
  quality: 4,
  awakenings: 1,
  bedtime: '23:00',
  wakeTime: '06:00',
  notes: '',
  ...over,
});

const makeSleepEntries = (count: number) =>
  Array.from({ length: count }, (_, i) => sleepRow(shiftIsoDate('2020-01-01', i), { hours: 6 + (i % 3) }));

let toasts: Toast[] = [];
let unsubToasts: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  memoryStore.clear();
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
  toasts = [];
  unsubToasts = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsubToasts?.();
  unsubToasts = null;
  vi.restoreAllMocks();
});

const openQuickAdd = (label: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Быстро добавить' }));
  const menu = screen.getByRole('group', { name: 'Быстрое добавление записи' });
  fireEvent.click(within(menu).getByRole('button', { name: label }));
};

describe('ProfileDiariesTab — quick-add «Сон»: лимит 2000 и архив', () => {
  it('400 записей не режутся до 365, существующий архив не теряется', async () => {
    const seeded = makeSleepEntries(400);
    const existingArchive = [sleepRow('2019-01-01', { hours: 5, quality: 2 })];
    localStorage.setItem(SLEEP_KEY, JSON.stringify([...seeded].reverse()));
    localStorage.setItem(SLEEP_ARCHIVE_KEY, JSON.stringify(existingArchive));

    render(<ProfileDiariesTab />);
    openQuickAdd('Сон');
    expect(screen.getByRole('dialog', { name: 'Запись сна' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(SLEEP_KEY) || '[]')).toHaveLength(401));
    const stored = JSON.parse(localStorage.getItem(SLEEP_KEY) || '[]') as { date: string }[];
    expect(stored[0].date).toBe(localIsoDate());
    const storedDates = new Set(stored.map((e) => e.date));
    for (const e of seeded) expect(storedDates.has(e.date)).toBe(true);
    expect(JSON.parse(localStorage.getItem(SLEEP_ARCHIVE_KEY) || '[]')).toEqual(existingArchive);
  });

  it('переполнение >2000 уходит в архив, архив растёт без потерь', async () => {
    const seeded = makeSleepEntries(2000);
    const existingArchive = [sleepRow('2019-01-01', { hours: 5, quality: 2 })];
    localStorage.setItem(SLEEP_KEY, JSON.stringify(seeded));
    localStorage.setItem(SLEEP_ARCHIVE_KEY, JSON.stringify(existingArchive));

    render(<ProfileDiariesTab />);
    openQuickAdd('Сон');
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(SLEEP_ARCHIVE_KEY) || '[]')).toHaveLength(2));
    const live = JSON.parse(localStorage.getItem(SLEEP_KEY) || '[]') as { date: string }[];
    const archive = JSON.parse(localStorage.getItem(SLEEP_ARCHIVE_KEY) || '[]') as { date: string }[];
    expect(live).toHaveLength(2000);
    expect(live[0].date).toBe(localIsoDate());
    const allDates = new Set([...live, ...archive].map((e) => e.date));
    for (const e of seeded) expect(allDates.has(e.date)).toBe(true);
    expect(allDates.has('2019-01-01')).toBe(true);
    expect(archive.map((e) => e.date)).toContain(seeded[0].date);
  });

  it('quota-сбой основного ключа откатывает уже записанный архив и оставляет 2000 записей', async () => {
    const seeded = makeSleepEntries(2000);
    const seededRaw = JSON.stringify(seeded);
    localStorage.setItem(SLEEP_KEY, seededRaw);

    render(<ProfileDiariesTab />);
    openQuickAdd('Сон');
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === SLEEP_KEY) throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить запись/);
    expect(localStorage.getItem(SLEEP_KEY)).toBe(seededRaw);
    expect(localStorage.getItem(SLEEP_ARCHIVE_KEY)).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Запись сна' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });
});

const injectionRow = (date: string, over: Record<string, unknown> = {}) => ({
  id: 'inj_old',
  date,
  substance: 'Старый препарат',
  dose: '100 мг',
  zone: 'glute_dorsal',
  side: 'left',
  volumeMl: 1,
  needleGauge: '23G',
  technique: 'im',
  painLevel: 0,
  pipLevel: 0,
  swelling: 0,
  redness: false,
  lump: false,
  bruise: false,
  ...over,
});

describe('ProfileDiariesTab — quick-add «Инъекция»: порядок ASC и «Повторить»', () => {
  it('сохраняет ASC, свежая запись последняя; InjectionDiary «Повторить» берёт её', async () => {
    const yesterday = localIsoDateOffset(-1);
    localStorage.setItem(INJECTION_KEY, JSON.stringify([injectionRow(yesterday)]));

    render(<ProfileDiariesTab />);
    openQuickAdd('Инъекция');
    expect(screen.getByRole('dialog', { name: 'Запись инъекции' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Препарат/), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText(/Доза/), { target: { value: '250 мг' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить →/ }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(INJECTION_KEY) || '[]')).toHaveLength(2));
    const stored = JSON.parse(localStorage.getItem(INJECTION_KEY) || '[]') as { date: string; substance: string }[];
    expect(stored[0].date).toBe(yesterday);
    expect(stored[1].date).toBe(localIsoDate());
    expect(stored[1].substance).toBe('Тестостерон энантат');

    fireEvent.click(screen.getByRole('button', { name: 'Открыть дневник Инъекции' }));
    const repeat = await screen.findByRole('button', { name: /↻ Повторить/ });
    fireEvent.click(repeat);

    expect(await screen.findByDisplayValue('Тестостерон энантат')).toBeTruthy();
    expect(screen.getByDisplayValue('250 мг')).toBeTruthy();
  });

  it('quota-сбой: старая запись и порядок целы, модалка открыта, ошибка в toastStore', async () => {
    const oldRaw = JSON.stringify([injectionRow(localIsoDateOffset(-1))]);
    localStorage.setItem(INJECTION_KEY, oldRaw);

    render(<ProfileDiariesTab />);
    openQuickAdd('Инъекция');
    fireEvent.change(screen.getByLabelText(/Препарат/), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText(/Доза/), { target: { value: '250 мг' } });
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === INJECTION_KEY) throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить →/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить запись/);
    expect(localStorage.getItem(INJECTION_KEY)).toBe(oldRaw);
    expect(screen.getByRole('dialog', { name: 'Запись инъекции' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('quick-add поверх 365: undo возвращает live и архив raw без дублей', async () => {
    const seeded = Array.from({ length: 365 }, (_, i) =>
      injectionRow(shiftIsoDate('2020-01-01', i), { id: `inj-${i}`, substance: `Препарат ${i}` }),
    );
    const liveRaw = JSON.stringify(seeded);
    const archiveRaw = JSON.stringify([injectionRow('2019-01-01', { id: 'arch-1', substance: 'Архивный препарат' })]);
    localStorage.setItem(INJECTION_KEY, liveRaw);
    localStorage.setItem(INJECTION_ARCHIVE_KEY, archiveRaw);

    render(<ProfileDiariesTab />);
    openQuickAdd('Инъекция');
    fireEvent.change(screen.getByLabelText(/Препарат/), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText(/Доза/), { target: { value: '250 мг' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить →/ }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(INJECTION_ARCHIVE_KEY) || '[]').length).toBe(2));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    fireEvent.click(undoBtn);

    await waitFor(() => expect(localStorage.getItem(INJECTION_KEY)).toBe(liveRaw));
    expect(localStorage.getItem(INJECTION_ARCHIVE_KEY)).toBe(archiveRaw);
    await waitFor(() => expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull());
  });

  it('импорт >365 записей без id: после quick-add архив и экспорт без дублей', async () => {
    const incoming = Array.from({ length: 400 }, (_, i) => {
      const row: Record<string, unknown> = injectionRow(shiftIsoDate('2020-01-01', i), {
        substance: `Импорт ${i}`,
      });
      delete row.id;
      return row;
    });
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    const input = document.querySelector('input[aria-label="Импорт файла"]') as HTMLInputElement;
    const file = new File([JSON.stringify({ diaries: { [INJECTION_KEY]: incoming } })], 'diaries.json', {
      type: 'application/json',
    });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    fireEvent.click(await screen.findByRole('button', { name: 'Импортировать' }));

    await waitFor(() => expect(toasts.some((t) => /Дневники импортированы/.test(t.message))).toBe(true));
    const liveAfterImport = JSON.parse(localStorage.getItem(INJECTION_KEY) || '[]') as Record<string, unknown>[];
    const archiveAfterImport = JSON.parse(localStorage.getItem(INJECTION_ARCHIVE_KEY) || '[]') as Record<
      string,
      unknown
    >[];
    expect(liveAfterImport).toHaveLength(365);
    expect(archiveAfterImport).toHaveLength(35);
    expect(new Set([...liveAfterImport, ...archiveAfterImport].map((e) => e.date)).size).toBe(400);
    expect(new Set([...liveAfterImport, ...archiveAfterImport].map((e) => e.id)).size).toBe(400);

    openQuickAdd('Инъекция');
    fireEvent.change(screen.getByLabelText(/Препарат/), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText(/Доза/), { target: { value: '250 мг' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить →/ }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(INJECTION_ARCHIVE_KEY) || '[]').length).toBe(36));
    const live = JSON.parse(localStorage.getItem(INJECTION_KEY) || '[]') as Record<string, unknown>[];
    const archive = JSON.parse(localStorage.getItem(INJECTION_ARCHIVE_KEY) || '[]') as Record<string, unknown>[];
    expect(live).toHaveLength(365);
    expect(archive).toHaveLength(36);
    const all = [...live, ...archive];
    expect(new Set(all.map((e) => e.date)).size).toBe(401);
    expect(new Set(all.map((e) => e.id)).size).toBe(401);
  });
});

describe('ProfileDiariesTab — импорт целей сохраняет неизвестные ключи', () => {
  const openDataAndImport = (payload: unknown) => {
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    const input = document.querySelector('input[aria-label="Импорт файла"]') as HTMLInputElement;
    const file = new File([JSON.stringify(payload)], 'diaries.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
  };

  it('merge сохраняет waterMl и свои цели, добирает недостающие из импорта', async () => {
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 9, weightKg: 0, systolicTarget: 130, waterMl: 2000 }),
    );
    openDataAndImport({
      diaries: {},
      goals: { sleepHours: 6, weightKg: 75, systolicTarget: 0 },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Объединить цели и импортировать' }));
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBe(75);
    });
    expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}')).toEqual({
      sleepHours: 9,
      weightKg: 75,
      systolicTarget: 130,
      waterMl: 2000,
    });
  });

  it('replace сбрасывает известные цели, но сохраняет неизвестный waterMl', async () => {
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 9, weightKg: 85, systolicTarget: 130, waterMl: 2500 }),
    );
    openDataAndImport({ diaries: {}, goals: { sleepHours: 6 } });
    fireEvent.click(await screen.findByRole('button', { name: 'Заменить цели и импортировать' }));
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').sleepHours).toBe(6);
    });
    expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}')).toEqual({
      sleepHours: 6,
      weightKg: 0,
      systolicTarget: 0,
      waterMl: 2500,
    });
  });

  it('replace со sleepHours 0 очищает targetHours в he_sleep_goals, сохраняя остальные цели сна', async () => {
    localStorage.setItem('he_sleep_goals', JSON.stringify({ targetHours: 7.5, targetQuality: 4 }));
    openDataAndImport({ diaries: {}, goals: { sleepHours: 0 } });
    fireEvent.click(await screen.findByRole('button', { name: 'Заменить цели и импортировать' }));
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').sleepHours).toBe(0);
    });
    const sleepGoals = JSON.parse(localStorage.getItem('he_sleep_goals') || '{}');
    expect('targetHours' in sleepGoals).toBe(false);
    expect(sleepGoals.targetQuality).toBe(4);
  });

  it('quota при синхронизации цели сна откатывает импорт целей', async () => {
    const goalsRaw = JSON.stringify({ sleepHours: 7, weightKg: 80, systolicTarget: 120 });
    const sleepGoalsRaw = JSON.stringify({ targetHours: 7, targetQuality: 4 });
    localStorage.setItem('he_diary_goals', goalsRaw);
    localStorage.setItem('he_sleep_goals', sleepGoalsRaw);
    openDataAndImport({ diaries: {}, goals: { sleepHours: 9 } });
    const replaceBtn = await screen.findByRole('button', { name: 'Заменить цели и импортировать' });
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_sleep_goals') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    fireEvent.click(replaceBtn);
    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(localStorage.getItem('he_diary_goals')).toBe(goalsRaw);
    expect(localStorage.getItem('he_sleep_goals')).toBe(sleepGoalsRaw);
    spy.mockRestore();
  });
});

describe('ProfileDiariesTab — импорт JSON: откат фото веса', () => {
  const importPayload = async (payload: unknown) => {
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    const input = document.querySelector('input[aria-label="Импорт файла"]') as HTMLInputElement;
    const file = new File([JSON.stringify(payload)], 'diaries.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    fireEvent.click(await screen.findByRole('button', { name: 'Импортировать' }));
  };

  it('сбой записи дневника не удаляет старые фото веса из IndexedDB', async () => {
    const oldDate = '2020-01-01';
    const oldPhoto = 'data:image/jpeg;base64,OLD';
    const oldLogRaw = JSON.stringify([{ date: oldDate, weight: 80 }]);
    localStorage.setItem('he_weight_log', oldLogRaw);
    memoryStore.set(oldDate, { photos: [oldPhoto], updatedAt: Date.now() });
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === INJECTION_KEY) throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    await importPayload({
      diaries: {
        he_injection_diary: [injectionRow('2026-09-01')],
        he_weight_log: [{ date: '2026-09-01', weight: 77 }],
      },
    });
    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(localStorage.getItem('he_weight_log')).toBe(oldLogRaw);
    expect(memoryStore.get(oldDate)?.photos).toEqual([oldPhoto]);
    expect(toasts.some((t) => /Дневники импортированы/.test(t.message))).toBe(false);
    spy.mockRestore();
  });
});

describe('ProfileDiariesTab — daysSinceLast по локальному календарю', () => {
  it('сегодня = 0, 3 дня назад = 3, выбирает самую свежую запись', () => {
    expect(daysSinceLast([{ date: localIsoDate() }])).toBe(0);
    expect(daysSinceLast([{ date: localIsoDateOffset(-3) }])).toBe(3);
    expect(daysSinceLast([{ date: localIsoDateOffset(-5) }, { date: localIsoDateOffset(-1) }])).toBe(1);
    expect(daysSinceLast([])).toBeNull();
  });

  it('карточка дневника показывает «3 дн. назад» по локальной дате', () => {
    localStorage.setItem(SLEEP_KEY, JSON.stringify([sleepRow(localIsoDateOffset(-3), { hours: 7, quality: 4 })]));
    render(<ProfileDiariesTab />);
    expect(screen.getByText('3 дн. назад')).toBeTruthy();
  });
});
