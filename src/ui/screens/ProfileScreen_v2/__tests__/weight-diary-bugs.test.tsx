/**
 * weight-diary-bugs.test.tsx — регрессии WeightDiary:
 * 1) профиль (рост/пол) и цель из he_diary_goals реально читаются (код не после return);
 * 2) BMI/FFMI считаются (BMI не «—», пороги не дефолтно-женские);
 * 3) отдельные шкалы FFMI и BMI в FfmiBmiTrend;
 * 4) WeeklyHistogramImproved передаёт label «Вес» (аномалии находятся);
 * 5) PhotoTimeline: клик по фото открывает lightbox с кнопкой закрытия ≥44px.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { WeightDiary } from '../diaries/WeightDiary/WeightDiary';
import { FfmiBmiTrend, trendPlotY } from '../diaries/WeightDiary/FfmiBmiTrend';
import { PhotoTimeline } from '../diaries/WeightDiary/PhotoTimeline';
import { WeeklyHistogramImproved } from '../diaries/WeightDiary/WeeklyHistogramImproved';
import { activateAthleteSpace, activateHomeSpace, _resetDataSpaceCache } from '../../../../core/data-space';
import { memoryStore } from '../../../../engines/weight-photo-store';

const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  _resetDataSpaceCache();
  activateHomeSpace();
  _resetDataSpaceCache();
});
afterEach(() => {
  cleanup();
  activateHomeSpace();
  _resetDataSpaceCache();
});

describe('WeightDiary — чтение профиля и цели', () => {
  it('BMI/FFMI считаются из роста/пола профиля, цель берётся из he_diary_goals', async () => {
    // Канон профиля — вложенный settings.personal (реальный формат he_profile_v2).
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 180, sex: 'male' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 8, systolicTarget: 120 }));
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-09-01', weight: 82, bodyFat: 18 },
        { date: '2026-09-02', weight: 80, bodyFat: 15 },
      ]),
    );
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);

    // BMI 80 / 1.8² = 24.7; FFMI тоже должен отрендериться (нужны рост и % жира).
    await waitFor(() => {
      expect(screen.queryByText('укажите рост в профиле')).toBeNull();
      expect(screen.getAllByText('24.7').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/FFMI/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Цель 75/)).toBeTruthy();
  });

  it('кнопка «Из профиля» читает вложенный settings.personal и свежую цель he_diary_goals', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 180, sex: 'male' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 80, sleepHours: 8, systolicTarget: 120 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-02', weight: 80, bodyFat: 15 }]));
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(screen.getAllByText('24.7').length).toBeGreaterThan(0));

    // Профиль и цель изменились после открытия — кнопка обязана перечитать хранилище,
    // а не взять устаревшие props/плоский personal.
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 190, sex: 'female' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 73, sleepHours: 8, systolicTarget: 120 }));

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Из профиля/ }));

    await waitFor(() => {
      expect(screen.getByText(/Цель 73/)).toBeTruthy();
      // BMI 80 / 1.9² = 22.2 — рост взят из вложенного settings.personal.
      expect(screen.getAllByText('22.2').length).toBeGreaterThan(0);
    });
  });

  it('свежее пространство атлета без he_profile_v2: рост/пол берутся из seed карточки тренера', async () => {
    activateAthleteSpace('a_fresh', 'Иван', { name: 'Иван', sex: 'male', age: 27, height: 181, weight: 84.5 });
    _resetDataSpaceCache();
    expect(localStorage.getItem('he_profile_v2')).toBeNull();
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 8, systolicTarget: 120 }));
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-09-01', weight: 82, bodyFat: 18 },
        { date: '2026-09-02', weight: 80, bodyFat: 15 },
      ]),
    );
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);

    // BMI 80 / 1.81² = 24.4 — рост из seed, а не «укажите рост в профиле».
    await waitFor(() => {
      expect(screen.queryByText('укажите рост в профиле')).toBeNull();
      expect(screen.getAllByText('24.4').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/FFMI/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Цель 75/)).toBeTruthy();

    // Кнопка «Из профиля» на свежем пространстве не теряет seed-рост/пол.
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Из профиля/ }));
    await waitFor(() => {
      expect(screen.getAllByText('24.4').length).toBeGreaterThan(0);
    });
  });
});

describe('FfmiBmiTrend — разные шкалы FFMI и BMI', () => {
  it('trendPlotY: BMI 25 не на той же высоте, что FFMI 25', () => {
    const ffmiY = trendPlotY(25, 15, 30, 120, 35);
    const bmiY = trendPlotY(25, 15, 40, 120, 35);
    expect(ffmiY).not.toBeCloseTo(bmiY, 1);
  });

  it('оба ряда (FFMI и BMI) рисуются на SVG', () => {
    const { container } = render(
      <FfmiBmiTrend
        heightCm={180}
        sex="male"
        rows={[
          { date: '2026-09-01', weight: 80, bodyFat: 15 },
          { date: '2026-09-02', weight: 81, bodyFat: 16 },
        ]}
      />,
    );
    expect(container.querySelectorAll('circle').length).toBe(4);
    expect(container.textContent).toContain('BMI');
  });
});

describe('WeeklyHistogramImproved — аномалии веса', () => {
  it('находит скачок веса (label «Вес» совпадает с extractValue)', () => {
    const rows = [
      { date: '2026-09-01', weight: 80 },
      { date: '2026-09-02', weight: 84 },
    ] as any[];
    const { container } = render(<WeeklyHistogramImproved rows={rows} />);
    // Наводим на столбец недели — в тултипе должна быть метка аномалии.
    const bars = container.querySelectorAll('div[style*="cursor: pointer"]');
    expect(bars.length).toBeGreaterThan(0);
    fireEvent.mouseEnter(bars[0]);
    expect(screen.getByText(/Аномалия/)).toBeTruthy();
  });
});

describe('WeightDiary — честный commit и реальное удаление фото', () => {
  beforeEach(() => {
    memoryStore.clear();
    vi.restoreAllMocks();
    window.confirm = vi.fn(() => true);
    (window as any).showToast = vi.fn();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as any).showToast;
  });

  it('quota при быстром добавлении: ввод и строки сохраняются, успешного тоста и undo нет', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_weight_log') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    const input = screen.getByLabelText('Быстрый ввод веса') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '82' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Записать' }));

    const toast = (window as any).showToast as ReturnType<typeof vi.fn>;
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(String(toast.mock.calls[0][0])).toMatch(/Не удалось сохранить/);
    expect(toast.mock.calls.some((c: unknown[]) => /Вес записан/.test(String(c[0])))).toBe(false);
    expect(input.value).toBe('82');
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
  });

  it('quota при правке записи: черновик и режим редактирования остаются', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_weight_log') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    await waitFor(() => expect(document.querySelector('table input[type="number"]')).toBeTruthy());
    const weightInput = document.querySelector('table input[type="number"]') as HTMLInputElement;
    fireEvent.change(weightInput, { target: { value: '85' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    const toast = (window as any).showToast as ReturnType<typeof vi.fn>;
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(String(toast.mock.calls[0][0])).toMatch(/Не удалось сохранить/);
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')[0].weight).toBe(80);
  });

  it('«Сбросить фото» чистит IndexedDB, строки остаются, undo возвращает фото', async () => {
    const date = '2026-09-01';
    const photo = 'data:image/jpeg;base64,AAAA';
    localStorage.setItem('he_weight_log', JSON.stringify([{ date, weight: 80 }]));
    memoryStore.set(date, { photos: [photo], updatedAt: Date.now() });
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain(date));
    const hasPhoto = () =>
      Array.from(document.querySelectorAll('img')).some((img) => img.getAttribute('src') === photo);
    await waitFor(() => expect(hasPhoto()).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Сбросить фото/ }));

    const toast = (window as any).showToast as ReturnType<typeof vi.fn>;
    await waitFor(() => expect(toast).toHaveBeenCalledWith('🖼 Все фото удалены'));
    expect(memoryStore.has(date)).toBe(false);
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
    await waitFor(() => expect(hasPhoto()).toBe(false));

    fireEvent.click(screen.getByRole('button', { name: /Отменить/ }));
    await waitFor(() => expect(memoryStore.get(date)?.photos).toEqual([photo]));
    await waitFor(() => expect(hasPhoto()).toBe(true));
  });

  it('quota при «Сбросить фото»: фото восстанавливаются, успешного тоста нет', async () => {
    const date = '2026-09-01';
    const photo = 'data:image/jpeg;base64,BBBB';
    localStorage.setItem('he_weight_log', JSON.stringify([{ date, weight: 80 }]));
    memoryStore.set(date, { photos: [photo], updatedAt: Date.now() });
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_weight_log') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain(date));

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Сбросить фото/ }));

    const toast = (window as any).showToast as ReturnType<typeof vi.fn>;
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(String(toast.mock.calls[0][0])).toMatch(/Не удалось сохранить/);
    expect(toast.mock.calls.some((c: unknown[]) => /Все фото удалены/.test(String(c[0])))).toBe(false);
    await waitFor(() => expect(memoryStore.get(date)?.photos).toEqual([photo]));
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
  });
});

describe('PhotoTimeline — lightbox по клику', () => {
  it('клик по фото открывает увеличенный просмотр, закрытие 44px', () => {
    render(
      <PhotoTimeline rows={[{ date: '2026-09-01', weight: 80, photos: ['data:image/png;base64,AAAA'] } as any]} />,
    );
    fireEvent.click(screen.getByText('2026-09-01'));
    const img = screen.getByAltText('Progress 2026-09-01 #1');
    fireEvent.click(img);
    const close = screen.getByRole('button', { name: 'Закрыть фото' });
    expect(close.style.minHeight).toBe('44px');
    expect(close.style.minWidth).toBe('44px');
    fireEvent.click(close);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
