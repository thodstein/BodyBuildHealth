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
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';
import { WeightDiary } from '../diaries/WeightDiary/WeightDiary';
import { FfmiBmiTrend, trendPlotY } from '../diaries/WeightDiary/FfmiBmiTrend';
import { PhotoTimeline } from '../diaries/WeightDiary/PhotoTimeline';
import { WeeklyHistogramImproved } from '../diaries/WeightDiary/WeeklyHistogramImproved';
import { activateAthleteSpace, activateHomeSpace, _resetDataSpaceCache } from '../../../../core/data-space';
import { memoryStore } from '../../../../engines/weight-photo-store';
import { toastStore, type Toast } from '../../../../core/toast';
import { localIsoDate } from '../../../../core/local-date';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { colors, withAlpha } from '../ui';

const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};
const toasts: Toast[] = [];
let stopToasts: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  _resetDataSpaceCache();
  activateHomeSpace();
  _resetDataSpaceCache();
  toasts.length = 0;
  stopToasts = toastStore.subscribe((t) => toasts.push(t));
  window.confirm = vi.fn(() => true);
});
afterEach(() => {
  stopToasts?.();
  stopToasts = null;
  cleanup();
  vi.restoreAllMocks();
  delete (window as any).showToast;
  activateHomeSpace();
  _resetDataSpaceCache();
});

describe('WeightDiary — акцент профиля без сырого зелёного', () => {
  it('фон, шапка и «Быстрый ввод» используют withAlpha(colors.primary), без сырого зелёного', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    const { container } = render(
      <WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />,
    );
    await act(async () => {});
    const dialog = screen.getByRole('dialog', { name: 'Дневник веса и замеров' });
    // Athletic Precision: фон окна дневника — плоский surface-canvas (без акцентного радиального градиента).
    expect(dialog.getAttribute('style')).toContain('background: var(--surface-canvas');
    const html = container.innerHTML;
    expect(html).toContain(withAlpha(colors.primary, '1a'));
    expect(html).toContain(withAlpha(colors.primary, '2e'));
    expect(html).not.toContain('#34c759');
    expect(html).not.toContain('#22c55e');
    expect(html).not.toContain('#4ade80');
    expect(html).not.toContain('rgba(52,199,89');
    expect(html).not.toContain('rgba(52,211,153');
    expect(html).not.toContain('rgba(34,197,94');
    expect(html).not.toContain('rgba(74,222,128');
  });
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

  it('недельная группировка устойчива к отрицательному поясу: Вс 13-е и Пн 14-е — разные недели', () => {
    const prevTz = process.env.TZ;
    try {
      process.env.TZ = 'America/New_York';
      // 2026-12-13 — воскресенье, 2026-12-14 — понедельник. new Date('2026-12-14')
      // в отрицательном поясе — это ещё воскресенье 13-го, и неделя уезжала на 07.12.
      const rows = [
        { date: '2026-12-13', weight: 80 },
        { date: '2026-12-14', weight: 84 },
      ] as any[];
      const { container } = render(<WeeklyHistogramImproved rows={rows} />);
      const bars = Array.from(container.querySelectorAll<HTMLElement>('div[style*="cursor: pointer"]'));
      expect(bars).toHaveLength(2);
      expect(bars[0].textContent).toContain('12-07');
      expect(bars[0].textContent).toContain('80.0');
      expect(bars[1].textContent).toContain('12-14');
      expect(bars[1].textContent).toContain('84.0');
    } finally {
      if (prevTz === undefined) delete process.env.TZ;
      else process.env.TZ = prevTz;
    }
  });
});

describe('WeightDiary — честный commit и реальное удаление фото', () => {
  beforeEach(() => {
    memoryStore.clear();
    vi.restoreAllMocks();
    toasts.length = 0;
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

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts[0].type).toBe('error');
    expect(toasts[0].message).toMatch(/Не удалось сохранить/);
    expect(toasts.some((t) => /Вес записан/.test(t.message))).toBe(false);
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

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts[0].type).toBe('error');
    expect(toasts[0].message).toMatch(/Не удалось сохранить/);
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

    const dialog = await screen.findByRole('dialog', { name: /Удалить все фото/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(toasts.some((t) => t.message === '🖼 Все фото удалены')).toBe(true));
    expect(toasts.find((t) => t.message === '🖼 Все фото удалены')!.type).toBe('success');
    expect(window.confirm).not.toHaveBeenCalled();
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
    const dialog = await screen.findByRole('dialog', { name: /Удалить все фото/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts[0].type).toBe('error');
    expect(toasts[0].message).toMatch(/Не удалось сохранить/);
    expect(toasts.some((t) => /Все фото удалены/.test(t.message))).toBe(false);
    await waitFor(() => expect(memoryStore.get(date)?.photos).toEqual([photo]));
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
  });

  it('quota в модалке «Вес и замеры тела»: модалка остаётся открытой, черновик не сброшен', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    const origSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_weight_log') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    expect(screen.getByRole('dialog', { name: 'Вес и замеры тела' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts[0].type).toBe('error');
    expect(toasts[0].message).toMatch(/Не удалось сохранить/);
    expect(screen.getByRole('dialog', { name: 'Вес и замеры тела' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
  });

  it('«Очистить дневник»: подтверждение app-style (не window.confirm), очистка и тост', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));

    const dialog = await screen.findByRole('dialog', { name: /Очистить дневник/ });
    expect(within(dialog).getByText(/Все записи веса/)).toBeTruthy();
    // Отмена — дневник не тронут.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog2 = await screen.findByRole('dialog', { name: /Очистить дневник/ });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Очистить' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(0));
    expect(toasts.some((t) => t.message === '🗑 Дневник очищен')).toBe(true);
    expect(window.confirm).not.toHaveBeenCalled();
  });
});

describe('WeightDiary — нативный селект времени суток заменён на 44px радио', () => {
  it('редактирование записи: нет <select>, время переключается кнопками', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80, timeOfDay: 'morning' }]));
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    expect(document.querySelector('select')).toBeNull();
    const table = document.querySelector('.wd-table-wrap') as HTMLElement;
    const group = within(table).getByRole('radiogroup', { name: 'Время суток' });
    const evening = within(group).getByRole('radio', { name: /Вечер/ });
    expect(evening.style.minHeight).toBe('44px');
    fireEvent.click(evening);
    expect(evening.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log[0].timeOfDay).toBe('evening');
    });
  });

  it('аппаратная «назад» закрывает просмотр фото и режим правки, не дневник', async () => {
    const date = '2026-09-01';
    const photo = 'data:image/jpeg;base64,QQQQ';
    localStorage.setItem('he_weight_log', JSON.stringify([{ date, weight: 80 }]));
    memoryStore.set(date, { photos: [photo], updatedAt: Date.now() });
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Открыть фото за/ }).length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('button', { name: /Открыть фото за/ }));
    expect(screen.getByRole('dialog', { name: 'Просмотр фото' })).toBeTruthy();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(screen.queryByRole('dialog', { name: 'Просмотр фото' })).toBeNull();
    expect(document.querySelector('.wd-diary')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeTruthy();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull();
    expect(document.querySelector('.wd-diary')).not.toBeNull();
  });

  it('лайтбокс фото: Escape, блокировка скролла, фокус на закрытии и возврат фокуса', async () => {
    const date = '2026-09-01';
    const photo = 'data:image/jpeg;base64,RRRR';
    localStorage.setItem('he_weight_log', JSON.stringify([{ date, weight: 80 }]));
    memoryStore.set(date, { photos: [photo], updatedAt: Date.now() });
    const { unmount } = render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    const opener = await screen.findByRole('button', { name: /Открыть фото за/ });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'Просмотр фото' });
    const close = within(dialog).getByRole('button', { name: 'Закрыть просмотр фото' });
    expect(document.activeElement).toBe(close);
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Просмотр фото' })).toBeNull();
    // Окно дневника осталось открытым и продолжает удерживать scroll-lock.
    expect(screen.getByRole('dialog', { name: 'Дневник веса и замеров' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(opener);
    unmount();
    await waitFor(() => expect(document.body.style.overflow).toBe(''));
  });
});

describe('WeightDiary — импорт CSV мержит по дате без потери данных', () => {
  beforeEach(() => {
    memoryStore.clear();
    toasts.length = 0;
  });

  it('обновляет вес, сохраняет существующие поля/заметку и фото, добавляет новые даты', async () => {
    const date = '2026-09-01';
    const photo = 'data:image/jpeg;base64,CSV';
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([{ date, weight: 80, bodyFat: 18, waistCm: 82, notes: 'утро' }]),
    );
    memoryStore.set(date, { photos: [photo], updatedAt: Date.now() });
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain(date));

    const input = document.querySelector('input[type="file"][accept=".csv,text/csv"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const csv = 'date,weight,notes\n2026-09-01,79.5,\n2026-09-02,78.5,после\n';
    const file = new File([csv], 'weight.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: async () => csv });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);

    await waitFor(() => expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(2));
    const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]') as any[];
    expect(log.find((e) => e.date === date)).toMatchObject({
      date,
      weight: 79.5,
      bodyFat: 18,
      waistCm: 82,
      notes: 'утро',
    });
    expect(log.find((e) => e.date === '2026-09-02')).toMatchObject({
      date: '2026-09-02',
      weight: 78.5,
      notes: 'после',
    });
    expect(memoryStore.get(date)?.photos).toEqual([photo]);
  });
});

describe('WeightDiary — синхронизация веса и цели с профилем', () => {
  it('«В профиль» пишет personal.weight и показывает успешный тост toastStore', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 180, sex: 'male' } } }));
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-09-01', weight: 82.5 },
        { date: '2026-09-02', weight: 80.5 },
      ]),
    );
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(screen.getAllByText(/80\.5/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /В профиль/ }));

    await waitFor(() => {
      const profile = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      expect(profile.settings.personal.weight).toBe(80.5);
    });
    const t = toasts.find((x) => /сохранён в профиль/.test(x.message));
    expect(t).toBeTruthy();
    expect(t!.type).toBe('success');
  });

  it('сохранение целевого веса зеркалируется в profile.goals.targetWeight', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 180, sex: 'male' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8, weightKg: 0, systolicTarget: 120 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));
    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('80.0'));

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '77' } });
    expect(input.value).toBe('77');
    fireEvent.blur(input);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBe(77);
      expect(JSON.parse(localStorage.getItem('he_profile_v2') || '{}').settings.goals.targetWeight).toBe(77);
    });
    expect(input.value).toBe('77.0');
  });

  it('ввод цели: набор «8» → «80» не превращается в 8.0 и коммитится по Enter', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { height: 180, sex: 'male' } } }));
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8, weightKg: 0, systolicTarget: 120 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    render(<WeightDiary open onClose={noop} goals={{ ...GOALS, weightKg: 0 }} onDataChange={noop} diaryKey="weight" />);
    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe(''));

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '8' } });
    expect(input.value).toBe('8');
    expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBeUndefined();
    expect(JSON.parse(localStorage.getItem('he_profile_v2') || '{}').settings.goals?.targetWeight).toBeUndefined();

    fireEvent.change(input, { target: { value: '80' } });
    expect(input.value).toBe('80');
    expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBeUndefined();

    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBe(80);
      expect(JSON.parse(localStorage.getItem('he_profile_v2') || '{}').settings.goals.targetWeight).toBe(80);
    });
    expect(input.value).toBe('80.0');
  });

  it('очистка цели удаляет weightKg и profile.goals.targetWeight, поле остаётся пустым', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { personal: { height: 180, sex: 'male' }, goals: { targetWeight: 70 } } }),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8, weightKg: 70, systolicTarget: 120 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('70.0'));

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    await waitFor(() => {
      const dg = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
      expect('weightKg' in dg).toBe(false);
      expect(dg.sleepHours).toBe(8);
      const prof = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      expect(prof.settings.goals?.targetWeight).toBeUndefined();
      expect('targetWeight' in (prof.settings.goals || {})).toBe(false);
    });
    expect(input.value).toBe('');
  });

  it('загрузка цели: при отсутствии he_diary_goals.weightKg берётся profile.goals.targetWeight', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: { personal: { height: 180, sex: 'male' }, goals: { targetWeight: 71 } },
      }),
    );
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => {
      expect((screen.getByLabelText('Целевой вес') as HTMLInputElement).value).toBe('71.0');
    });
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBe(71);
    });
  });

  it('«Из профиля» на пустом дневнике берёт вес и цель из профиля и показывает тост', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          personal: { height: 180, sex: 'male', weight: 79.3, bodyFat: 18 },
          goals: { targetWeight: 74 },
        },
      }),
    );
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await waitFor(() => expect(screen.getByText('Пока нет записей веса')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Из профиля/ }));

    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ date: localIsoDate(), weight: 79.3, bodyFat: 18 });
    });
    expect((screen.getByLabelText('Целевой вес') as HTMLInputElement).value).toBe('74.0');
    const t = toasts.find((x) => /из профиля/.test(x.message));
    expect(t).toBeTruthy();
    expect(t!.type).toBe('success');
  });
});

describe('WeightDiary — честные подписи экспорта', () => {
  it('меню помечает печать и все дневники как HTML (PDF через печать), без «PDF»-обещаний', () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    expect(screen.getByRole('menuitem', { name: '🖨 Печать / HTML (PDF через печать)' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '📄 HTML: все дневники (PDF через печать)' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /Печать \/ PDF/ })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /PDF: все дневники/ })).toBeNull();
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

  it('Escape и аппаратная «назад» закрывают просмотр, фон не скроллится', () => {
    render(
      <PhotoTimeline rows={[{ date: '2026-09-01', weight: 80, photos: ['data:image/png;base64,AAAA'] } as any]} />,
    );
    fireEvent.click(screen.getByText('2026-09-01'));
    fireEvent.click(screen.getByAltText('Progress 2026-09-01 #1'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');

    fireEvent.click(screen.getByAltText('Progress 2026-09-01 #1'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Escape в лайтбоксе PhotoTimeline внутри WeightDiary закрывает только лайтбокс', async () => {
    const date = '2026-08-15';
    const photo = 'data:image/png;base64,TIMELINE';
    memoryStore.clear();
    localStorage.setItem('he_weight_log', JSON.stringify([{ date, weight: 80 }]));
    memoryStore.set(date, { photos: [photo], updatedAt: Date.now() });
    const onClose = vi.fn();
    render(<WeightDiary open onClose={onClose} goals={GOALS} onDataChange={noop} diaryKey="weight" />);

    const timeline = await waitFor(() => {
      const section = screen.getByText(/Лента прогресса/).closest('section') as HTMLElement | null;
      if (!section || !within(section).queryByText(date)) throw new Error('timeline not ready');
      return section;
    });
    fireEvent.click(within(timeline).getByText(date));
    fireEvent.click(within(timeline).getByAltText(`Progress ${date} #1`));
    const lightbox = screen.getByRole('dialog', { name: `Фото ${date}` });
    expect(lightbox).toBeTruthy();

    fireEvent.keyDown(lightbox, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: `Фото ${date}` })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник веса и замеров' })).toBeTruthy();
  });
});

describe('WeightDiary — архив: поиск, честный счётчик и пагинация', () => {
  const openArchive = () => {
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Архив/ }));
  };
  const seedArchive = () => {
    const entries = Array.from({ length: 120 }, (_, i) => {
      const d = new Date(Date.UTC(2020, 0, 1 + i));
      const date = d.toISOString().slice(0, 10);
      return {
        date,
        weight: 80 + (i % 10),
        bodyFat: 15 + (i % 5),
        notes: i === 5 ? 'отпуск на море' : i % 2 === 0 ? 'утро' : undefined,
      };
    });
    localStorage.setItem('he_weight_log_archive', JSON.stringify(entries));
    return entries;
  };

  it('«Показано X из Y», «Показать ещё» открывает следующую страницу и сбрасывается при закрытии архива', async () => {
    seedArchive();
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    openArchive();

    const search = screen.getByLabelText('Поиск по архиву веса') as HTMLInputElement;
    expect(search.style.minHeight).toBe('44px');
    const details = search.closest('details') as HTMLElement;
    expect(within(details).getByRole('status').textContent).toBe('Показано 50 из 120');
    expect(details.querySelectorAll('tbody tr')).toHaveLength(50);

    const more = within(details).getByRole('button', { name: 'Показать ещё' });
    expect(more.style.minHeight).toBe('44px');
    fireEvent.click(more);
    expect(within(details).getByRole('status').textContent).toBe('Показано 100 из 120');
    expect(details.querySelectorAll('tbody tr')).toHaveLength(100);

    fireEvent.click(within(details).getByRole('button', { name: 'Показать ещё' }));
    expect(within(details).getByRole('status').textContent).toBe('Показано 120 из 120');
    expect(details.querySelectorAll('tbody tr')).toHaveLength(120);
    expect(within(details).queryByRole('button', { name: 'Показать ещё' })).toBeNull();

    // Закрыть архив и открыть снова — пагинация начинается с первой страницы.
    openArchive();
    expect(screen.queryByLabelText('Поиск по архиву веса')).toBeNull();
    openArchive();
    const reopened = screen.getByLabelText('Поиск по архиву веса').closest('details') as HTMLElement;
    expect(within(reopened).getByRole('status').textContent).toBe('Показано 50 из 120');
    expect(reopened.querySelectorAll('tbody tr')).toHaveLength(50);
  });

  it('пустой архив показывает честное пустое состояние, а не пустоту', async () => {
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    openArchive();
    const empty = document.querySelector('[data-archive="empty"]') as HTMLElement | null;
    expect(empty).not.toBeNull();
    expect(empty?.textContent).toContain('Архив пуст');
    expect(empty?.textContent).toContain('старше 365 дней');
    expect(screen.queryByLabelText('Поиск по архиву веса')).toBeNull();
  });

  it('поиск фильтрует по дате и заметке, сбрасывает страницу и показывает пустой результат', async () => {
    const entries = seedArchive();
    render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    openArchive();

    const search = screen.getByLabelText('Поиск по архиву веса') as HTMLInputElement;
    const details = search.closest('details') as HTMLElement;
    // Уходим на вторую страницу — поиск обязан вернуть первую.
    fireEvent.click(within(details).getByRole('button', { name: 'Показать ещё' }));
    expect(within(details).getByRole('status').textContent).toBe('Показано 100 из 120');

    fireEvent.change(search, { target: { value: 'отпуск' } });
    expect(within(details).getByRole('status').textContent).toBe('Показано 1 из 1');
    const noteRows = details.querySelectorAll('tbody tr');
    expect(noteRows).toHaveLength(1);
    expect(noteRows[0].textContent).toContain('отпуск на море');
    expect(noteRows[0].textContent).toContain(entries[5].date);
    expect(within(details).queryByRole('button', { name: 'Показать ещё' })).toBeNull();

    const uniqueDate = entries[110].date;
    fireEvent.change(search, { target: { value: uniqueDate } });
    expect(within(details).getByRole('status').textContent).toBe('Показано 1 из 1');
    const dateRows = details.querySelectorAll('tbody tr');
    expect(dateRows).toHaveLength(1);
    expect(dateRows[0].textContent).toContain(uniqueDate);

    fireEvent.change(search, { target: { value: 'нет такого запроса' } });
    expect(within(details).getByRole('status').textContent).toBe('Ничего не найдено по запросу «нет такого запроса»');
    expect(details.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(within(details).queryByRole('button', { name: 'Показать ещё' })).toBeNull();

    // Очистка поиска возвращает первую страницу, а не оставшуюся вторую.
    fireEvent.change(search, { target: { value: '' } });
    expect(within(details).getByRole('status').textContent).toBe('Показано 50 из 120');
    expect(details.querySelectorAll('tbody tr')).toHaveLength(50);
  });
});
