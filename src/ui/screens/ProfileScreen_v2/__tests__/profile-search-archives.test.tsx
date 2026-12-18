/**
 * profile-search-archives.test.tsx — W18-C: глобальный поиск по профилю видит
 * архивы дневников, честно помечает их «Архив: …», не дублирует live-копии,
 * ограничивает выдачу на источник и терпит битый JSON/отсутствие ключей.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProfileSearchOverlay } from '../ProfileSearchOverlay';
import {
  PROFILE_SEARCH_DIARY_ARCHIVE_KEYS,
  PROFILE_SEARCH_DIARY_SOURCE_LIMIT,
  PROFILE_SEARCH_EVENT,
  PROFILE_SEARCH_GROUP_LIMIT,
  searchProfile,
} from '../profile-search-index';

const overlayEl = () => document.body.querySelector('[data-profile-search-overlay="1"]') as HTMLElement | null;
const inputEl = () => screen.getByRole('combobox') as HTMLInputElement;

function openSearchEvent() {
  fireEvent(window, new CustomEvent(PROFILE_SEARCH_EVENT));
}

async function waitForResult(group: string): Promise<HTMLElement> {
  return await waitFor(() => {
    const el = document.body.querySelector(`[data-search-result="${group}"]`) as HTMLElement | null;
    expect(el, `результат группы ${group}`).not.toBeNull();
    return el as HTMLElement;
  });
}

const diaryGroup = (out: Awaited<ReturnType<typeof searchProfile>>) => out.groups.find((g) => g.id === 'diaries');

beforeEach(() => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
});

describe('ProfileSearch — архивы дневников', () => {
  it('находит архивные записи сна и инъекций с подписью «Архив: …» и открывает нужный дневник', async () => {
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.sleep,
      JSON.stringify([{ date: '2019-03-14', hours: 6.5, quality: 3, notes: 'Архивный сон после перелёта' }]),
    );
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.injection,
      JSON.stringify([
        {
          id: 'inj-arch-1',
          date: '2019-04-02',
          substance: 'Нандролон',
          dose: '50 мг',
          zone: 'glute_dorsal',
          notes: 'Архивный укол',
        },
      ]),
    );

    const sleepOut = await searchProfile('перелёта', localStorage);
    const sleepGroup = diaryGroup(sleepOut);
    expect(sleepGroup).toBeTruthy();
    expect(sleepGroup!.total).toBe(1);
    expect(sleepGroup!.items[0].title).toContain('Сон');
    expect(sleepGroup!.items[0].subtitle).toContain('Архив: Сон');
    expect(sleepGroup!.items[0].subtitle).toContain('14.03.2019');
    expect(sleepGroup!.items[0].badge).toBe('Архив');
    expect(sleepGroup!.items[0].target).toEqual({ kind: 'diary', view: 'sleep' });

    const injOut = await searchProfile('нандролон', localStorage);
    const injGroup = diaryGroup(injOut);
    expect(injGroup).toBeTruthy();
    expect(injGroup!.items[0].title).toContain('Инъекция');
    expect(injGroup!.items[0].subtitle).toContain('Архив: Инъекции');
    expect(injGroup!.items[0].badge).toBe('Архив');
    expect(injGroup!.items[0].target).toEqual({ kind: 'diary', view: 'injection' });

    const onOpenDiary = vi.fn();
    render(<ProfileSearchOverlay onOpenDiary={onOpenDiary} />);
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());

    fireEvent.change(inputEl(), { target: { value: 'перелёта' } });
    const sleepRow = await waitForResult('diaries');
    expect(sleepRow.textContent).toContain('Архив: Сон');
    expect(parseInt(sleepRow.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(sleepRow);
    expect(onOpenDiary).toHaveBeenLastCalledWith('sleep');
    await waitFor(() => expect(overlayEl()).toBeNull());

    openSearchEvent();
    await waitFor(() => expect(inputEl()).toBeTruthy());
    fireEvent.change(inputEl(), { target: { value: 'нандролон' } });
    const injRow = await waitForResult('diaries');
    expect(injRow.textContent).toContain('Архив: Инъекции');
    fireEvent.click(injRow);
    expect(onOpenDiary).toHaveBeenLastCalledWith('injection');
    expect(onOpenDiary).toHaveBeenCalledTimes(2);
  });

  it('индексирует архивы всех шести дневников с подписью источника и целевым экраном', async () => {
    const cases: Array<{
      view: keyof typeof PROFILE_SEARCH_DIARY_ARCHIVE_KEYS;
      entry: Record<string, unknown>;
      query: string;
      label: string;
    }> = [
      {
        view: 'sleep',
        entry: { date: '2019-01-01', hours: 6, quality: 3, notes: 'архив-сон-уникум' },
        query: 'архив-сон-уникум',
        label: 'Архив: Сон',
      },
      {
        view: 'weight',
        entry: { date: '2019-01-02', weight: 70, notes: 'архив-вес-уникум' },
        query: 'архив-вес-уникум',
        label: 'Архив: Вес',
      },
      {
        view: 'injection',
        entry: {
          id: 'inj-uniq',
          date: '2019-01-03',
          substance: 'Тестостерон',
          dose: '100 мг',
          zone: 'glute_dorsal',
          notes: 'архив-инъекция-уникум',
        },
        query: 'архив-инъекция-уникум',
        label: 'Архив: Инъекции',
      },
      {
        view: 'health',
        entry: {
          id: 'health-uniq',
          date: '2019-01-04',
          notes: 'архив-здоровье-уникум',
          pain: { totalScore: 4 },
          symptoms: [],
        },
        query: 'архив-здоровье-уникум',
        label: 'Архив: Здоровье',
      },
      {
        view: 'bp',
        entry: {
          date: '2019-01-05',
          systolic: 120,
          diastolic: 80,
          hr: 60,
          notes: 'архив-давление-уникум',
        },
        query: 'архив-давление-уникум',
        label: 'Архив: Давление',
      },
      {
        view: 'cardio',
        entry: {
          id: 'cardio-uniq',
          date: '2019-01-06',
          type: 'zone2',
          durationMin: 30,
          sport: 'run',
          notes: 'архив-кардио-уникум',
        },
        query: 'архив-кардио-уникум',
        label: 'Архив: Кардио',
      },
    ];

    for (const item of cases) {
      localStorage.setItem(PROFILE_SEARCH_DIARY_ARCHIVE_KEYS[item.view], JSON.stringify([item.entry]));
    }

    for (const item of cases) {
      const out = await searchProfile(item.query, localStorage);
      const group = diaryGroup(out);
      expect(group, item.view).toBeTruthy();
      expect(group!.total, item.view).toBe(1);
      expect(group!.items[0].subtitle, item.view).toContain(item.label);
      expect(group!.items[0].badge, item.view).toBe('Архив');
      expect(group!.items[0].target, item.view).toEqual({ kind: 'diary', view: item.view });
    }
  });

  it('битый JSON, не-массивы и отсутствующие архивы не роняют поиск', async () => {
    localStorage.setItem(PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.sleep, '{битый json');
    localStorage.setItem(PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.injection, 'null');
    localStorage.setItem(PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.weight, JSON.stringify({ entries: [] }));
    localStorage.setItem(PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.cardio, 'not json at all');
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.bp,
      JSON.stringify([
        null,
        'мусор',
        42,
        [],
        { hours: 7 },
        { date: '2019-01-02', systolic: 125, diastolic: 82, hr: 64, notes: 'целая запись в архиве АД' },
      ]),
    );
    localStorage.setItem(PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.health, JSON.stringify([{ date: 123 }]));
    localStorage.setItem(
      'he_sleep_diary',
      JSON.stringify([{ date: '2026-12-10', hours: 8, quality: 4, notes: 'Живой сон без архива' }]),
    );

    const liveOut = await searchProfile('живой сон', localStorage);
    const liveGroup = diaryGroup(liveOut);
    expect(liveGroup).toBeTruthy();
    expect(liveGroup!.items[0].subtitle).not.toContain('Архив');
    expect(liveGroup!.items[0].badge).toBeUndefined();

    const brokenOnly = await searchProfile('битый', localStorage);
    expect(diaryGroup(brokenOnly)).toBeUndefined();

    const validArchive = await searchProfile('целая запись', localStorage);
    const validGroup = diaryGroup(validArchive);
    expect(validGroup).toBeTruthy();
    expect(validGroup!.items[0].subtitle).toContain('Архив: Давление');
    expect(validGroup!.items[0].target).toEqual({ kind: 'diary', view: 'bp' });

    render(<ProfileSearchOverlay onNavigate={() => {}} />);
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'живой сон' } });
    const row = await waitForResult('diaries');
    expect(row.textContent).toContain('Живой сон без архива');
  });

  it('дедупликация: live-копия и копии в архиве не дублируются, разные id сохраняются', async () => {
    const shared = { date: '2025-05-01', hours: 7, quality: 4, notes: 'Дубль сна' };
    localStorage.setItem('he_sleep_diary', JSON.stringify([shared]));
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.sleep,
      JSON.stringify([shared, { ...shared }, { date: '2018-01-01', hours: 5, quality: 2, notes: 'Дубль сна старый' }]),
    );
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.injection,
      JSON.stringify([
        {
          id: 'inj-a1',
          date: '2024-02-02',
          substance: 'Тестостерон',
          dose: '100 мг',
          zone: 'glute_dorsal',
          notes: 'Одинаковая запись',
        },
        {
          id: 'inj-a2',
          date: '2024-02-02',
          substance: 'Тестостерон',
          dose: '100 мг',
          zone: 'glute_dorsal',
          notes: 'Одинаковая запись',
        },
      ]),
    );

    const out = await searchProfile('дубль сна', localStorage);
    const group = diaryGroup(out)!;
    expect(group.total).toBe(2);
    expect(group.items).toHaveLength(2);

    const live = group.items.find((item) => item.subtitle.includes('01.05.2025'))!;
    expect(live.badge).toBeUndefined();
    expect(live.subtitle).not.toContain('Архив');

    const archived = group.items.find((item) => item.subtitle.includes('01.01.2018'))!;
    expect(archived.badge).toBe('Архив');
    expect(archived.subtitle).toContain('Архив: Сон');

    const injOut = await searchProfile('одинаковая запись', localStorage);
    expect(diaryGroup(injOut)!.total).toBe(2);
  });

  it('потолок на источник: индексируются только самые свежие записи архива', async () => {
    const total = PROFILE_SEARCH_DIARY_SOURCE_LIMIT + 5;
    const entries = Array.from({ length: total }, (_, i) => ({
      date: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10),
      hours: 7,
      quality: 4,
      notes: `архивная метка-${String(i).padStart(3, '0')}`,
    }));
    localStorage.setItem(PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.sleep, JSON.stringify(entries));

    const out = await searchProfile('архивная', localStorage);
    const group = diaryGroup(out)!;
    expect(group.total).toBe(PROFILE_SEARCH_DIARY_SOURCE_LIMIT);
    expect(group.items).toHaveLength(PROFILE_SEARCH_GROUP_LIMIT);

    const oldest = await searchProfile('метка-000', localStorage);
    expect(diaryGroup(oldest)).toBeUndefined();
    const newest = await searchProfile('метка-204', localStorage);
    expect(diaryGroup(newest)!.total).toBe(1);
  });

  it('битый JSON в live-ключе не роняет поиск: архивные записи всё равно находятся', async () => {
    localStorage.setItem('he_sleep_diary', '{битый live json');
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.sleep,
      JSON.stringify([{ date: '2020-02-02', hours: 7, quality: 4, notes: 'архив после битого live' }]),
    );

    const out = await searchProfile('архив после битого', localStorage);
    const group = diaryGroup(out);
    expect(group).toBeTruthy();
    expect(group!.total).toBe(1);
    expect(group!.items[0].subtitle).toContain('Архив: Сон');
    expect(group!.items[0].subtitle).toContain('02.02.2020');
    expect(group!.items[0].badge).toBe('Архив');

    render(<ProfileSearchOverlay onNavigate={() => {}} />);
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'архив после битого' } });
    const row = await waitForResult('diaries');
    expect(row.textContent).toContain('Архив: Сон');
  });

  it('дедупликация live/архив по содержимому: id только в одной копии — запись остаётся одна', async () => {
    // live с id, архив без id — остаётся live-копия.
    localStorage.setItem(
      'he_sleep_diary',
      JSON.stringify([
        { id: 'sleep-live-1', date: '2025-06-01', hours: 7.5, quality: 4, notes: 'дубль id только в live-сон' },
      ]),
    );
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.sleep,
      JSON.stringify([{ date: '2025-06-01', hours: 7.5, quality: 4, notes: 'дубль id только в live-сон' }]),
    );
    // live без id, архив с id — тоже остаётся одна live-копия.
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([{ date: '2025-06-02', weight: 81, notes: 'дубль id только в архиве-вес' }]),
    );
    localStorage.setItem(
      PROFILE_SEARCH_DIARY_ARCHIVE_KEYS.weight,
      JSON.stringify([{ id: 'weight-arch-1', date: '2025-06-02', weight: 81, notes: 'дубль id только в архиве-вес' }]),
    );

    const liveOut = await searchProfile('только в live-сон', localStorage);
    const liveGroup = diaryGroup(liveOut)!;
    expect(liveGroup.total).toBe(1);
    expect(liveGroup.items).toHaveLength(1);
    expect(liveGroup.items[0].badge).toBeUndefined();
    expect(liveGroup.items[0].subtitle).not.toContain('Архив');

    const archOut = await searchProfile('только в архиве-вес', localStorage);
    const archGroup = diaryGroup(archOut)!;
    expect(archGroup.total).toBe(1);
    expect(archGroup.items).toHaveLength(1);
    expect(archGroup.items[0].badge).toBeUndefined();
    expect(archGroup.items[0].subtitle).not.toContain('Архив');
  });
});
