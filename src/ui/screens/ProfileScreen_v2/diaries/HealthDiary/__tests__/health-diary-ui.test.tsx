/**
 * health-diary-ui.test.tsx — дневник здоровья: toastStore, app-подтверждения,
 * замена нативного select/checkbox, Android Back у редактора записи.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';

vi.mock('../PainZone3D', () => ({
  PainZone3D: ({ zones }: { zones: Record<string, number> }) => <div data-testid="pz3d">{JSON.stringify(zones)}</div>,
}));

import { HealthDiary } from '../HealthDiary';
import { defaultGoals, todayIso } from '../../../diary-helpers';
import { resetUnifiedHealthDiary } from '../../../../../../engines/health-diary.engine';
import { toastStore } from '../../../../../../core/toast';
import { runBackInterceptors } from '../../../../../../core/native-bridge';

const noop = () => {};
const KEY = 'he_health_diary';

const seedEntry = (date: string, over: Record<string, unknown> = {}) => ({
  id: `id_${date}`,
  date,
  pain: null,
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  createdAt: '',
  updatedAt: '',
  ...over,
});

const renderDiary = () =>
  render(<HealthDiary open onClose={noop} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);

const collectToasts = () => {
  const toasts: { message: string; type?: string }[] = [];
  const unsub = toastStore.subscribe((t) => toasts.push({ message: t.message, type: t.type }));
  return { toasts, unsub };
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetUnifiedHealthDiary();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('HealthDiary — нативные контролы и 44px', () => {
  it('план улучшений использует role=switch 44px без input[type=checkbox]', () => {
    const today = todayIso();
    localStorage.setItem(
      KEY,
      JSON.stringify([
        seedEntry(today, { pain: { zones: { shoulders: 9 }, totalScore: 9 } }),
        seedEntry('2026-12-01', { pain: { zones: { shoulders: 4 }, totalScore: 4 } }),
      ]),
    );
    const { container } = renderDiary();
    const switches = screen.getAllByRole('switch');
    expect(switches.length).toBeGreaterThan(0);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect((switches[0] as HTMLElement).style.minHeight).toBe('44px');
  });

  it('редактор записи: severity — listbox-шит вместо select, сохранение пишет в toastStore', async () => {
    const today = todayIso();
    localStorage.setItem(KEY, JSON.stringify([seedEntry(today, { pain: { zones: { shoulders: 3 }, totalScore: 3 } })]));
    renderDiary();
    const { toasts, unsub } = collectToasts();
    fireEvent.click(screen.getByRole('button', { name: 'Редактировать запись' }));
    const dialog = screen.getByRole('dialog', { name: 'Изменить запись здоровья' });
    expect(dialog.querySelectorAll('select')).toHaveLength(0);
    expect(dialog.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    fireEvent.change(screen.getByPlaceholderText('Название симптома'), { target: { value: 'Головная боль' } });
    fireEvent.click(screen.getByRole('button', { name: 'Тяжесть симптома' }));
    fireEvent.click(screen.getByRole('button', { name: '5/5' }));
    fireEvent.click(screen.getByRole('button', { name: '+' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(toasts.some((t) => t.message.includes('Запись здоровья обновлена'))).toBe(true));
    const rows = JSON.parse(localStorage.getItem(KEY) || '[]');
    expect(rows[0].symptoms[0].severity).toBe(5);
    unsub();
  });
});

describe('HealthDiary — подтверждения и Android Back', () => {
  it('очистка идёт через app-диалог, а не window.confirm', async () => {
    const today = todayIso();
    localStorage.setItem(KEY, JSON.stringify([seedEntry(today, { notes: 'x' })]));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderDiary();
    const { toasts, unsub } = collectToasts();

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    expect(screen.getByText(/Очистить единый дневник здоровья\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Очистить единый дневник здоровья\?/)).toBeNull());
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(KEY) || '[]')).toHaveLength(0));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(toasts.some((t) => t.message.includes('Дневник очищен'))).toBe(true);
    unsub();
  });

  it('Android Back закрывает редактор записи, а не дневник', async () => {
    const today = todayIso();
    localStorage.setItem(KEY, JSON.stringify([seedEntry(today, { notes: 'x' })]));
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: 'Редактировать запись' }));
    expect(screen.getByRole('dialog', { name: 'Изменить запись здоровья' })).toBeTruthy();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Изменить запись здоровья' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Дневник здоровья' })).toBeTruthy();
  });
});
