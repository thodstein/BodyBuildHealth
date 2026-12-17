/**
 * injection-diary-ui.test.tsx — нативные контролы заменены, подтверждения
 * app-style, тосты идут через toastStore, Android Back закрывает редактор.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { InjectionDiary } from '../InjectionDiary';
import { addInjection, getInjectionDiary } from '../../../../../../engines/injection-diary.engine';
import { toastStore } from '../../../../../../core/toast';
import { runBackInterceptors } from '../../../../../../core/native-bridge';

const noop = () => {};
const goals = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };

const renderDiary = () => render(<InjectionDiary open onClose={noop} diaryKey="injection" goals={goals} />);

const seedInjection = (date = '2026-12-10') =>
  addInjection({
    date,
    substance: 'Тестостерон энантат',
    dose: '250 мг',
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
  });

const collectToasts = () => {
  const toasts: { message: string; type?: string }[] = [];
  const unsub = toastStore.subscribe((t) => toasts.push({ message: t.message, type: t.type }));
  return { toasts, unsub };
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('InjectionDiary — нативные контролы и 44px', () => {
  it('в редакторе инъекции нет <select>/checkbox, есть listbox-шиты и BoolChip 44px', () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    const dialog = screen.getByRole('dialog', { name: 'Новая инъекция' });
    expect(dialog.querySelectorAll('select')).toHaveLength(0);
    expect(dialog.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Зона инъекции' }));
    fireEvent.click(screen.getByRole('button', { name: 'Квадрицепс левый' }));
    expect(screen.getByRole('button', { name: 'Зона инъекции' }).textContent).toContain('Квадрицепс левый');

    const redness = screen.getByRole('button', { name: /Покраснение/ });
    expect(redness.getAttribute('aria-pressed')).toBe('false');
    expect(redness.style.minHeight).toBe('44px');
    fireEvent.click(redness);
    expect(redness.getAttribute('aria-pressed')).toBe('true');
  });

  it('в редакторе расписания тоже нет нативных select', () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /Расписание/ }));
    fireEvent.click(screen.getByRole('button', { name: '➕ Добавить' }));
    expect(document.querySelectorAll('select')).toHaveLength(0);
    expect(document.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
  });
});

describe('InjectionDiary — toastStore, подтверждения, Android Back', () => {
  it('сохранение инъекции пишет тост в toastStore; Back закрывает редактор', async () => {
    renderDiary();
    const { toasts, unsub } = collectToasts();
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    fireEvent.change(screen.getByLabelText('Препарат'), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText('Доза'), { target: { value: '250 мг' } });
    fireEvent.click(screen.getByRole('button', { name: /^Сохранить$/ }));
    await waitFor(() => expect(getInjectionDiary()).toHaveLength(1));
    expect(toasts.some((t) => t.message.includes('Инъекция записана'))).toBe(true);
    unsub();

    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    expect(screen.getByRole('dialog', { name: 'Новая инъекция' })).toBeTruthy();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Новая инъекция' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Дневник инъекций' })).toBeTruthy();
  });

  it('удаление записи — app-диалог, а не window.confirm', async () => {
    seedInjection();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderDiary();
    const { toasts, unsub } = collectToasts();

    fireEvent.click(screen.getByRole('button', { name: /Удалить запись от 2026-12-10/ }));
    expect(screen.getByText('Удалить запись от 2026-12-10?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText('Удалить запись от 2026-12-10?')).toBeNull());
    expect(getInjectionDiary()).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Удалить запись от 2026-12-10/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(getInjectionDiary()).toHaveLength(0));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(toasts.some((t) => t.message.includes('Запись удалена'))).toBe(true);
    unsub();
  });
});
