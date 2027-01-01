/**
 * recovery-photo-progress.test.tsx — UI D-06/D-07: карточка «против твоего
 * обычного» (фаза/z/Readiness v2/Energy/SRI, «почему» + источники, дисклеймер),
 * слоты фото Front/Back/Side, календарь дней, сравнение двух дат, time-lapse
 * (Play/Пауза, prefers-reduced-motion без автопроката), пустые состояния и
 * передача выбранного слота при загрузке фото.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  RecoveryBaselineCard,
  PhotoTimeline,
  type RecoveryBaselineCardProps,
  type ProgressPhoto,
} from '../StudioWeeklyExtras';
import { StudioRecoveryMetabolicSection } from '../StudioRecoveryMetabolicSection';

const { addStudioPhotoSpy } = vi.hoisted(() => ({ addStudioPhotoSpy: vi.fn() }));

vi.mock('../../../../engines/studios/photo-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/studios/photo-store')>();
  return {
    ...actual,
    addStudioPhoto: addStudioPhotoSpy,
  };
});

const NOW = 'data:image/png;base64,AAAA';

const SAMPLE_PROPS: RecoveryBaselineCardProps = {
  phaseLabel: 'стабилизация',
  nights: 9,
  phaseHint: 'База стабилизируется: 9 ночей; полная калибровка — с 28 ночей.',
  rows: [
    {
      id: 'hrv',
      label: 'HRV (lnRMSSD)',
      todayText: '62 мс',
      usualText: 'обычно 58 мс',
      deltaText: 'z +0,5',
      badge: 'как обычно',
      tone: 'ok',
    },
    {
      id: 'rhr',
      label: 'Пульс покоя',
      todayText: '58 уд/мин',
      usualText: 'обычно 54 уд/мин',
      deltaText: 'z +1,2',
      badge: 'выше обычного',
      tone: 'warn',
    },
  ],
  readinessScore: 71,
  readinessStatusLabel: 'в норме',
  readinessTone: 'ok',
  readinessNote: 'Доступно сигналов: 3 из 8; веса нормированы по доступным.',
  energyScore: 64,
  energyNote: 'wellness-эвристика, не диагноз',
  sriText: 'SRI: — (нет минутных стадий сна)',
  sriNote: 'SRI считается только при наличии минутных стадий сна (Phillips 2017; Windred 2024).',
  disclaimer: 'wellness-эвристика, не диагноз',
  whyLines: [
    'База: медиана и 1.4826 × MAD; dead zone ±0.5σ.',
    'Источники: Phillips 2017 (Sleep Regularity Index); Windred 2024 (UK Biobank).',
  ],
};

const PHOTOS: ProgressPhoto[] = [
  { id: 'p1', date: '2027-01-10', slot: 'front', src: 'data:image/png;base64,ONE', label: 'front-1.jpg' },
  { id: 'p2', date: '2027-01-12', slot: 'front', src: 'data:image/png;base64,TWO', label: 'front-2.jpg' },
  { id: 'p3', date: '2027-01-11', slot: 'back', src: 'data:image/png;base64,THREE' },
];

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    delete (window as unknown as { showToast?: unknown }).showToast;
  } catch {
    /* ignore */
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('RecoveryBaselineCard — «против твоего обычного»', () => {
  it('показывает строки z/фазу, Readiness v2, Energy, SRI и дисклеймер', () => {
    render(<RecoveryBaselineCard {...SAMPLE_PROPS} />);
    const text = document.body.textContent || '';
    expect(text).toContain('Восстановление против твоего обычного');
    expect(text).toContain('Фаза обучения: стабилизация · ночей в базе: 9');
    expect(text).toContain('HRV (lnRMSSD)');
    expect(text).toContain('62 мс');
    expect(text).toContain('обычно 58 мс');
    expect(text).toContain('z +0,5');
    expect(text).toContain('Пульс покоя');
    expect(text).toContain('выше обычного');
    expect(text).toContain('71');
    expect(text).toContain('в норме');
    expect(text).toContain('64');
    expect(text).toContain('SRI: — (нет минутных стадий сна)');
    expect(screen.getAllByText(/wellness-эвристика, не диагноз/).length).toBeGreaterThan(0);
  });

  it('«Почему так?» раскрывает формулу и источники Phillips 2017 / Windred 2024', () => {
    render(<RecoveryBaselineCard {...SAMPLE_PROPS} />);
    const btn = screen.getByRole('button', { name: 'Почему так?' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.body.textContent).not.toContain('dead zone ±0.5σ');

    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const text = document.body.textContent || '';
    expect(text).toContain('медиана и 1.4826 × MAD');
    expect(text).toContain('Phillips 2017');
    expect(text).toContain('Windred 2024');

    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('без строк показывает честное пустое состояние', () => {
    render(<RecoveryBaselineCard {...SAMPLE_PROPS} rows={[]} nights={3} readinessScore={null} />);
    expect(document.body.textContent).toContain('Личной базы пока мало');
    expect(document.body.textContent).toContain('База стабилизируется');
  });
});

describe('StudioRecoveryMetabolicSection — D-06 в студии', () => {
  it('без данных рендерит карточку честно и не падает', async () => {
    await act(async () => {
      render(<StudioRecoveryMetabolicSection />);
    });
    const text = document.body.textContent || '';
    expect(text).toContain('Восстановление против твоего обычного');
    expect(text).toContain('данных мало');
    expect(text).toContain('мало данных');
    expect(text).toContain('wellness-эвристика, не диагноз');
    fireEvent.click(screen.getByRole('button', { name: 'Почему так?' }));
    const whyText = document.body.textContent || '';
    expect(whyText).toContain('Phillips 2017');
    expect(whyText).toContain('Windred 2024');
  });

  it('с 7 ночами HRV-базы показывает фазу «стабилизация», z и Readiness v2', async () => {
    const log = [
      ...Array.from({ length: 7 }, (_, i) => ({
        date: `2027-01-${String(i + 1).padStart(2, '0')}`,
        hrvMs: 60,
      })),
      { date: '2027-01-08', hrvMs: 70 },
    ];
    localStorage.setItem('he_hrv_log', JSON.stringify(log));
    await act(async () => {
      render(<StudioRecoveryMetabolicSection />);
    });
    const text = document.body.textContent || '';
    expect(text).toContain('Фаза обучения: стабилизация · ночей в базе: 7');
    expect(text).toContain('HRV (lnRMSSD)');
    expect(text).toContain('70 мс');
    expect(text).toContain('обычно 60 мс');
    expect(text).toContain('выше обычного');
    expect(screen.getByText('Readiness v2').closest('[data-metric="recovery-readiness"]')?.textContent).toContain('99');
  });

  it('загрузка фото передаёт выбранный слот ракурса', async () => {
    addStudioPhotoSpy.mockReset();
    addStudioPhotoSpy.mockResolvedValue({ ok: true, photos: [] });
    const readers: Array<{
      result: string | null;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      readAsDataURL: () => void;
    }> = [];
    class FakeFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        readers.push(this);
      }
    }
    vi.stubGlobal('FileReader', FakeFileReader as unknown as typeof FileReader);
    try {
      await act(async () => {
        render(<StudioRecoveryMetabolicSection />);
      });
      const tabs = screen.getAllByRole('tab', { name: 'Сзади' });
      fireEvent.click(tabs[0]);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      const file = new File(['x'], 'back.png', { type: 'image/png' });
      fireEvent.change(input, { target: { files: [file] } });
      expect(readers).toHaveLength(1);
      await act(async () => {
        readers[0].result = 'data:image/png;base64,AAAA';
        readers[0].onload?.();
      });
      expect(addStudioPhotoSpy).toHaveBeenCalledTimes(1);
      expect(addStudioPhotoSpy).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'back.png', slot: 'back', src: 'data:image/png;base64,AAAA' }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('PhotoTimeline — D-07: слоты, календарь, сравнение, time-lapse', () => {
  it('пустое состояние: нет фото — честные подсказки для календаря, сравнения и time-lapse', () => {
    render(<PhotoTimeline photos={[]} slot="front" />);
    const text = document.body.textContent || '';
    expect(text).toContain('Фото прогресса пока нет');
    expect(text).toContain('В этом ракурсе дней с фото пока нет');
    expect(text).toContain('Для сравнения нужно два дня с фото');
    expect(text).toContain('Для time-lapse нужно минимум два дня с фото');
  });

  it('выбор слота вызывает onSlotChange; календарь отмечает дни с фото выбранного ракурса', () => {
    const onSlotChange = vi.fn();
    render(<PhotoTimeline photos={PHOTOS} slot="front" onSlotChange={onSlotChange} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Сзади' }));
    expect(onSlotChange).toHaveBeenCalledWith('back');

    const cells = Array.from(document.querySelectorAll('.tstudio-weekly-cal-day'));
    const withPhotos = cells.filter((el) => el.getAttribute('data-has-photos') === 'true');
    expect(withPhotos.map((el) => el.getAttribute('data-date'))).toEqual(['2027-01-10', '2027-01-12']);
    expect(document.body.textContent).toContain('дней с фото: 2');
  });

  it('ракурс без фото показывает пустые состояния, а не чужие кадры', () => {
    render(<PhotoTimeline photos={PHOTOS} slot="side" />);
    const text = document.body.textContent || '';
    expect(text).toContain('В этом ракурсе дней с фото пока нет');
    expect(text).toContain('Для сравнения нужно два дня с фото');
    expect(text).toContain('Для time-lapse нужно минимум два дня с фото');
    expect(document.querySelectorAll('.tstudio-weekly-cal-day[data-has-photos="true"]').length).toBe(0);
  });

  it('сравнение двух дат: два изображения рядом, разница в днях и смена дат чипами', () => {
    render(<PhotoTimeline photos={PHOTOS} slot="front" />);
    expect(screen.getByAltText('Было: фото за 10.01.2027')).toBeTruthy();
    expect(screen.getByAltText('Стало: фото за 12.01.2027')).toBeTruthy();
    expect(document.body.textContent).toContain('Разница между датами: 2 дн.');

    const toGroup = screen.getByRole('group', { name: 'Дата «Стало»' });
    fireEvent.click(within(toGroup).getByRole('button', { name: '10.01.2027' }));
    expect(document.body.textContent).toContain('Обе даты совпадают — выберите другую дату для разницы.');

    const fromGroup = screen.getByRole('group', { name: 'Дата «Было»' });
    fireEvent.click(within(fromGroup).getByRole('button', { name: '12.01.2027' }));
    // Даты снова разные: порядок хронологический — 10.01 было, 12.01 стало.
    expect(document.body.textContent).toContain('Разница между датами: 2 дн.');
    expect(screen.getByAltText('Было: фото за 10.01.2027')).toBeTruthy();
    expect(screen.getByAltText('Стало: фото за 12.01.2027')).toBeTruthy();
  });

  it('time-lapse: Play/Пауза и счётчик кадров без автозапуска', () => {
    vi.useFakeTimers();
    render(<PhotoTimeline photos={PHOTOS} slot="front" />);
    const counter = screen.getByTestId('timelapse-counter');
    // Автозапуска нет: до нажатия Play кадр первый и не меняется.
    expect(counter.textContent).toBe('1 / 2');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(counter.textContent).toBe('1 / 2');

    const playBtn = screen.getByRole('button', { name: 'Проиграть' });
    fireEvent.click(playBtn);
    expect(screen.getByRole('button', { name: 'Пауза' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(counter.textContent).toBe('2 / 2');
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(counter.textContent).toBe('1 / 2');

    fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    expect(screen.getByRole('button', { name: 'Проиграть' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(counter.textContent).toBe('1 / 2');
  });

  it('prefers-reduced-motion: без автопрокрутки, кадры листаются вручную', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<PhotoTimeline photos={PHOTOS} slot="front" />);
      expect(screen.queryByRole('button', { name: 'Проиграть' })).toBeNull();
      expect(document.body.textContent).toContain('Автопрокрутка отключена (prefers-reduced-motion)');
      const counter = screen.getByTestId('timelapse-counter');
      expect(counter.textContent).toBe('1 / 2');
      fireEvent.click(screen.getByRole('button', { name: 'Следующий кадр' }));
      expect(counter.textContent).toBe('2 / 2');
    } finally {
      window.matchMedia = original;
    }
  });
});
