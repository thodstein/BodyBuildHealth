/**
 * profile-diaries-tab-reset.test.tsx — «Сбросить всё» очищает ВСЕ встроенные дневники,
 * включая unified-здоровье (he_health_diary) и вес (he_weight_log), и undo восстанавливает их
 * вместе с фото веса; при сбое очистки фото дневники не трогаются.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';

const photoState = vi.hoisted(() => ({ failClear: false }));

vi.mock('../../../../engines/weight-photo-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/weight-photo-store')>();
  return {
    ...actual,
    clearAllWeightPhotos: async () => {
      if (photoState.failClear) throw new Error('idb failed');
      return actual.clearAllWeightPhotos();
    },
  };
});

import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { memoryStore } from '../../../../engines/weight-photo-store';
import { toastStore, type Toast } from '../../../../core/toast';

const TODAY = new Date();
const todayIso = () =>
  `${TODAY.getFullYear()}-${String(TODAY.getMonth() + 1).padStart(2, '0')}-${String(TODAY.getDate()).padStart(2, '0')}`;

let toasts: Toast[] = [];
let unsubToasts: (() => void) | null = null;

/** Двухшаговый сброс без нативного confirm: «Сбросить всё» → «Подтвердить сброс». */
const clickResetAll = () => {
  fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
  fireEvent.click(screen.getByRole('button', { name: /Подтвердить сброс/ }));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  memoryStore.clear();
  photoState.failClear = false;
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
  toasts = [];
  unsubToasts = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsubToasts?.();
  unsubToasts = null;
});

describe('ProfileDiariesTab — «Сбросить всё»', () => {
  it('очищает unified-здоровье и вес вместе с остальными дневниками', async () => {
    const today = todayIso();
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7.5, quality: 4 }]));
    localStorage.setItem('he_bp_diary', JSON.stringify([{ date: today, systolic: 120, diastolic: 80, hr: 70 }]));
    localStorage.setItem(
      'he_injection_diary',
      JSON.stringify([{ date: today, substance: 'Тестостерон энантат', dose: '250 мг', zone: 'glute_dorsal' }]),
    );
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([{ date: today, pain: { totalScore: 5 }, symptoms: [], neuro: null, acne: null, hemato: null }]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 82.5 }]));
    localStorage.setItem('he_weight_log_archive', JSON.stringify([{ date: '2024-01-01', weight: 80 }]));
    memoryStore.set(today, { photos: ['data:image/jpeg;base64,AAAA'], updatedAt: Date.now() });

    render(<ProfileDiariesTab />);

    // Раскрыть секцию «Данные» (заголовок без эмодзи — иконка SVG рядом)
    const dataSection = screen.getByText('Данные');
    fireEvent.click(dataSection);

    clickResetAll();

    await waitFor(() => {
      expect(localStorage.getItem('he_health_diary')).toBe('[]');
      expect(localStorage.getItem('he_weight_log')).toBe('[]');
      expect(localStorage.getItem('he_sleep_diary')).toBe('[]');
      expect(localStorage.getItem('he_bp_diary')).toBe('[]');
      expect(localStorage.getItem('he_injection_diary')).toBe('[]');
      expect(localStorage.getItem('he_weight_log_archive')).toBeNull();
    });
    await waitFor(() => expect(memoryStore.has(today)).toBe(false));
  });

  it('undo после сброса восстанавливает здоровье, вес, архив и фото веса', async () => {
    const today = todayIso();
    const photo = 'data:image/jpeg;base64,BBBB';
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([{ date: today, pain: { totalScore: 5 }, symptoms: [], neuro: null, acne: null, hemato: null }]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 82.5 }]));
    localStorage.setItem('he_weight_log_archive', JSON.stringify([{ date: '2024-01-01', weight: 80 }]));
    memoryStore.set(today, { photos: [photo], updatedAt: Date.now() });

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    clickResetAll();

    await waitFor(() => expect(memoryStore.has(today)).toBe(false));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    fireEvent.click(undoBtn);

    await waitFor(() => {
      const health = JSON.parse(localStorage.getItem('he_health_diary') || '[]');
      const weights = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      const archive = JSON.parse(localStorage.getItem('he_weight_log_archive') || '[]');
      expect(health.length).toBe(1);
      expect(weights.length).toBe(1);
      expect(weights[0].weight).toBe(82.5);
      expect(archive.length).toBe(1);
      expect(archive[0].weight).toBe(80);
    });
    await waitFor(() => {
      expect(memoryStore.get(today)?.photos).toEqual([photo]);
    });
  });

  it('сбой очистки фото веса: дневники и фото остаются нетронутыми, undo не появляется', async () => {
    photoState.failClear = true;
    const today = todayIso();
    const photo = 'data:image/jpeg;base64,CCCC';
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7.5, quality: 4 }]));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 82.5 }]));
    memoryStore.set(today, { photos: [photo], updatedAt: Date.now() });

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    clickResetAll();

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось очистить фото веса/);
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
    expect(memoryStore.get(today)?.photos).toEqual([photo]);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
  });

  it('сбой записи дневника при сбросе откатывает частичную очистку, фото целы, undo нет', async () => {
    const today = todayIso();
    const photo = 'data:image/jpeg;base64,DDDD';
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7.5, quality: 4 }]));
    localStorage.setItem('he_bp_diary', JSON.stringify([{ date: today, systolic: 120, diastolic: 80, hr: 70 }]));
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([{ date: today, pain: { totalScore: 5 }, symptoms: [], neuro: null, acne: null, hemato: null }]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 82.5 }]));
    localStorage.setItem('he_weight_log_archive', JSON.stringify([{ date: '2024-01-01', weight: 80 }]));
    memoryStore.set(today, { photos: [photo], updatedAt: Date.now() });
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_bp_diary') throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    clickResetAll();

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сбросить дневники/);
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_bp_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_health_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_weight_log_archive') || '[]')).toHaveLength(1);
    expect(memoryStore.get(today)?.photos).toEqual([photo]);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('сброс чистит канонические ключи дневников (цели/метрики/фото/алерты/заметки/he_wd_*/архив сна), undo восстанавливает их', async () => {
    const today = todayIso();
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7.5, quality: 4 }]));
    localStorage.setItem('he_sleep_diary_archive', JSON.stringify([{ date: '2019-01-01', hours: 6, quality: 3 }]));
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8, weightKg: 80, systolicTarget: 120 }));
    localStorage.setItem('he_sleep_goals', JSON.stringify({ targetHours: 8, targetQuality: 4 }));
    localStorage.setItem('he_daily_metrics', JSON.stringify([{ date: today, weightKg: 80 }]));
    localStorage.setItem(
      'he_progress_photos',
      JSON.stringify([{ date: today, dataUrl: 'data:image/jpeg;base64,AAAA' }]),
    );
    localStorage.setItem('he_bp_alerts_dismissed', JSON.stringify(['missed-2026-01-01']));
    localStorage.setItem('he_comprehensive_report_notes', 'Заметка врачу');
    localStorage.setItem('he_wd_units_v1', 'lbs');
    localStorage.setItem('he_wd_cols_v1', JSON.stringify(['weight', 'bodyFat']));
    const legacySymptomRaw = JSON.stringify([{ date: today, entries: [] }]);
    localStorage.setItem('he_symptom_diary', legacySymptomRaw);
    localStorage.setItem('he_health_diary_migrated_v1', '1');
    localStorage.setItem('he_health_diary_symptoms_merged_v1', '1');

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    clickResetAll();

    await waitFor(() => expect(localStorage.getItem('he_sleep_diary')).toBe('[]'));
    for (const k of [
      'he_sleep_diary_archive',
      'he_diary_goals',
      'he_sleep_goals',
      'he_daily_metrics',
      'he_progress_photos',
      'he_bp_alerts_dismissed',
      'he_comprehensive_report_notes',
      'he_wd_units_v1',
      'he_wd_cols_v1',
      'he_symptom_diary',
      'he_health_diary_migrated_v1',
      'he_health_diary_symptoms_merged_v1',
    ]) {
      expect(localStorage.getItem(k), k).toBeNull();
    }

    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    fireEvent.click(undoBtn);
    await waitFor(() => expect(localStorage.getItem('he_diary_goals')).not.toBeNull());
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_sleep_diary_archive') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}')).toEqual({
      sleepHours: 8,
      weightKg: 80,
      systolicTarget: 120,
    });
    expect(JSON.parse(localStorage.getItem('he_sleep_goals') || '{}')).toEqual({ targetHours: 8, targetQuality: 4 });
    expect(JSON.parse(localStorage.getItem('he_daily_metrics') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_progress_photos') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_bp_alerts_dismissed') || '[]')).toEqual(['missed-2026-01-01']);
    expect(localStorage.getItem('he_comprehensive_report_notes')).toBe('Заметка врачу');
    expect(localStorage.getItem('he_wd_units_v1')).toBe('lbs');
    expect(localStorage.getItem('he_wd_cols_v1')).toBe(JSON.stringify(['weight', 'bodyFat']));
    expect(localStorage.getItem('he_symptom_diary')).toBe(legacySymptomRaw);
    expect(localStorage.getItem('he_health_diary_migrated_v1')).toBe('1');
    expect(localStorage.getItem('he_health_diary_symptoms_merged_v1')).toBe('1');
  });

  it('undo при quota-сбое: UI и storage остаются очищенными, тост-ошибка', async () => {
    const today = todayIso();
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7.5, quality: 4 }]));
    localStorage.setItem('he_sleep_diary_archive', JSON.stringify([{ date: '2019-01-01', hours: 6, quality: 3 }]));

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    clickResetAll();
    await waitFor(() => expect(localStorage.getItem('he_sleep_diary')).toBe('[]'));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });

    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_sleep_diary') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    fireEvent.click(undoBtn);

    await waitFor(() => expect(toasts.some((t) => /Не удалось восстановить дневники/.test(t.message))).toBe(true));
    expect(localStorage.getItem('he_sleep_diary')).toBe('[]');
    expect(localStorage.getItem('he_sleep_diary_archive')).toBeNull();
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('быстрый undo → повторный сброс не воскрешает фото', async () => {
    const today = todayIso();
    const photo = 'data:image/jpeg;base64,EEEE';
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([{ date: today, pain: { totalScore: 5 }, symptoms: [], neuro: null, acne: null, hemato: null }]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 82.5 }]));
    localStorage.setItem('he_weight_log_archive', JSON.stringify([{ date: '2024-01-01', weight: 80 }]));
    memoryStore.set(today, { photos: [photo], updatedAt: Date.now() });

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    clickResetAll();
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    expect(memoryStore.has(today)).toBe(false);

    fireEvent.click(undoBtn);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    clickResetAll();
    // второй сброс завершён, когда появилась новая плашка undo
    await screen.findByRole('button', { name: /Отменить/ });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(memoryStore.has(today)).toBe(false);
    expect(localStorage.getItem('he_health_diary')).toBe('[]');
    expect(localStorage.getItem('he_weight_log')).toBe('[]');
    expect(localStorage.getItem('he_weight_log_archive')).toBeNull();
  });
});

describe('ProfileDiariesTab — подтверждение сброса: ARIA и авто-снятие', () => {
  it('alertdialog описывает предупреждение, кнопки ≥44px, подтверждение снимается через 5 с', () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: '2026-09-01', hours: 7, quality: 4 }]));
      render(<ProfileDiariesTab />);
      fireEvent.click(screen.getByText('Данные'));
      fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));

      const dialog = screen.getByRole('alertdialog', { name: 'Подтверждение сброса дневников' });
      expect(dialog.getAttribute('aria-modal')).toBe('false');
      const describedBy = dialog.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      const desc = document.getElementById(describedBy!);
      expect(desc?.textContent).toMatch(/Удалить ВСЕ записи/);
      expect(desc?.textContent).toMatch(/5 секунд/);

      const confirm = screen.getByRole('button', { name: /Подтвердить сброс/ });
      const cancel = screen.getByRole('button', { name: 'Отмена сброса' });
      expect(parseFloat(confirm.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(cancel.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(confirm.style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(cancel.style.minWidth)).toBeGreaterThanOrEqual(44);

      act(() => {
        vi.advanceTimersByTime(4999);
      });
      expect(screen.getByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.queryByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeNull();
      expect(screen.getByRole('button', { name: /Сбросить всё/ })).toBeTruthy();
      expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('фокус переходит в alertdialog, предупреждение в live-region; отмена и авто-снятие возвращают фокус на кнопку сброса', () => {
    vi.useFakeTimers();
    try {
      render(<ProfileDiariesTab />);
      fireEvent.click(screen.getByText('Данные'));
      const trigger = screen.getByRole('button', { name: /Сбросить всё/ });
      fireEvent.click(trigger);

      const dialog = screen.getByRole('alertdialog', { name: 'Подтверждение сброса дневников' });
      expect(document.activeElement).toBe(dialog);
      const warning = dialog.querySelector('[role="alert"][aria-live="assertive"]') as HTMLElement | null;
      expect(warning).not.toBeNull();
      expect(warning?.textContent).toMatch(/Удалить ВСЕ записи/);

      // Отмена снимает подтверждение и возвращает фокус на кнопку сброса.
      fireEvent.click(screen.getByRole('button', { name: 'Отмена сброса' }));
      expect(screen.queryByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /Сбросить всё/ }));

      // Авто-снятие через 5 секунд тоже возвращает фокус на триггер.
      fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
      expect(document.activeElement).toBe(screen.getByRole('alertdialog', { name: 'Подтверждение сброса дневников' }));
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.queryByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /Сбросить всё/ }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('таймер авто-снятия очищается при отмене и размонтировании', () => {
    vi.useFakeTimers();
    /** jsdom планирует свой selectionchange-таймер при focus() — сбрасываем его, чтобы считать только таймеры компонента. */
    const flushFocusArtifact = () => {
      act(() => {
        vi.advanceTimersByTime(0);
      });
    };
    try {
      const { unmount } = render(<ProfileDiariesTab />);
      fireEvent.click(screen.getByText('Данные'));
      const baseline = vi.getTimerCount();
      fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
      flushFocusArtifact();
      expect(screen.getByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeTruthy();
      expect(vi.getTimerCount()).toBeGreaterThan(baseline);

      fireEvent.click(screen.getByRole('button', { name: 'Отмена сброса' }));
      flushFocusArtifact();
      expect(screen.queryByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeNull();
      expect(vi.getTimerCount()).toBe(baseline);

      // Повторно раскрываем подтверждение и размонтируем — таймер обязан очиститься.
      fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
      flushFocusArtifact();
      expect(screen.getByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeTruthy();
      expect(vi.getTimerCount()).toBeGreaterThan(baseline);
      unmount();
      flushFocusArtifact();
      expect(vi.getTimerCount()).toBe(baseline);

      act(() => {
        vi.advanceTimersByTime(10000);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('таймер авто-снятия очищается при подтверждении сброса', async () => {
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: '2026-09-01', hours: 7, quality: 4 }]));
    vi.useFakeTimers();
    try {
      render(<ProfileDiariesTab />);
      fireEvent.click(screen.getByText('Данные'));
      const baseline = vi.getTimerCount();
      fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
      act(() => {
        vi.advanceTimersByTime(0);
      });
      expect(vi.getTimerCount()).toBeGreaterThan(baseline);
      fireEvent.click(screen.getByRole('button', { name: /Подтвердить сброс/ }));
      act(() => {
        vi.advanceTimersByTime(0);
      });
      expect(screen.queryByRole('alertdialog', { name: 'Подтверждение сброса дневников' })).toBeNull();
      expect(vi.getTimerCount()).toBe(baseline);
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(localStorage.getItem('he_sleep_diary')).toBe('[]'));
  });
});
