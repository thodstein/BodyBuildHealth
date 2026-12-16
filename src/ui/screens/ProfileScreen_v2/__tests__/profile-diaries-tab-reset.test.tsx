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

const TODAY = new Date();
const todayIso = () =>
  `${TODAY.getFullYear()}-${String(TODAY.getMonth() + 1).padStart(2, '0')}-${String(TODAY.getDate()).padStart(2, '0')}`;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  memoryStore.clear();
  photoState.failClear = false;
  vi.restoreAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  window.confirm = vi.fn(() => true);
  (window as any).showToast = vi.fn();
});

afterEach(() => {
  cleanup();
  delete (window as any).showToast;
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

    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));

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
    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));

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
    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));

    const toast = (window as any).showToast as ReturnType<typeof vi.fn>;
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(String(toast.mock.calls[0][0])).toMatch(/Не удалось очистить фото веса/);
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
    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));

    const toast = (window as any).showToast as ReturnType<typeof vi.fn>;
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(String(toast.mock.calls[0][0])).toMatch(/Не удалось сбросить дневники/);
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_bp_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_health_diary') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('he_weight_log_archive') || '[]')).toHaveLength(1);
    expect(memoryStore.get(today)?.photos).toEqual([photo]);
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
    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    expect(memoryStore.has(today)).toBe(false);

    fireEvent.click(undoBtn);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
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
