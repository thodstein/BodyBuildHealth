/**
 * injection-diary-quota.test.tsx — честность дневника инъекций и расписания при quota:
 * save/remove/clear/restore/schedule не меняют state и показывают ошибку вместо успеха.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { InjectionDiary } from '../InjectionDiary';
import { addInjection, getInjectionDiary, type InjectionEntry } from '../../../../../../engines/injection-diary.engine';
import { addScheduleItem, getInjectionSchedule } from '../../../../../../engines/injection-schedule.engine';
import { toastStore, type Toast } from '../../../../../../core/toast';

const noop = () => {};
const goals = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };

const baseEntry = (over: Partial<Omit<InjectionEntry, 'id'>> = {}): Omit<InjectionEntry, 'id'> => ({
  date: '2026-12-10',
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
  ...over,
});

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
  toasts = [];
  unsub = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsub?.();
  unsub = null;
  vi.restoreAllMocks();
});

const failSetItem = (keyToFail: string) => {
  const orig = localStorage.setItem.bind(localStorage);
  return vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === keyToFail) throw new DOMException('QuotaExceededError');
    orig(key, value);
  });
};

const renderDiary = () =>
  render(<InjectionDiary open onClose={noop} diaryKey="injection" goals={goals} onDataChange={noop} />);

describe('InjectionDiary — quota-честность', () => {
  it('save при quota: редактор и ввод остаются, тост-ошибка, storage/undo не меняются', async () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    fireEvent.change(screen.getByLabelText('Препарат'), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText('Доза'), { target: { value: '250 мг' } });
    const spy = failSetItem('he_injection_diary');

    fireEvent.click(screen.getByRole('button', { name: /^Сохранить$/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить дневник инъекций/);
    expect(screen.getByRole('dialog', { name: 'Новая инъекция' })).toBeTruthy();
    expect(getInjectionDiary()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('remove при quota: запись остаётся, undo не появляется', async () => {
    addInjection(baseEntry());
    renderDiary();
    const spy = failSetItem('he_injection_diary');

    fireEvent.click(screen.getByRole('button', { name: /Удалить запись от 2026-12-10/ }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить запись инъекции/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(getInjectionDiary()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('clear при quota: журнал цел; undo при quota: очистка остаётся, тост-ошибка', async () => {
    addInjection(baseEntry());
    renderDiary();
    const clearSpy = failSetItem('he_injection_diary');

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить весь журнал инъекций/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(getInjectionDiary()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    clearSpy.mockRestore();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog2 = await screen.findByRole('dialog', { name: /Удалить весь журнал инъекций/ });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Удалить' }));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    expect(getInjectionDiary()).toHaveLength(0);

    const undoSpy = failSetItem('he_injection_diary');
    fireEvent.click(undoBtn);
    await waitFor(() => expect(toasts.some((t) => /Не удалось отменить изменение/.test(t.message))).toBe(true));
    expect(getInjectionDiary()).toHaveLength(0);
    undoSpy.mockRestore();
  });

  it('расписание: save при quota не закрывает редактор и не пишет тост успеха', async () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /Расписание/ }));
    fireEvent.click(screen.getByRole('button', { name: /➕ Добавить/ }));
    fireEvent.change(screen.getByPlaceholderText('Тестостерон энантат'), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByPlaceholderText('250 мг'), { target: { value: '250 мг' } });
    fireEvent.click(screen.getByRole('button', { name: 'Пн' }));
    const spy = failSetItem('he_injection_schedule');

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.some((t) => /сохранён/.test(t.message))).toBe(false);
    expect(screen.getByText(/Новый пункт расписания/)).toBeTruthy();
    expect(getInjectionSchedule()).toHaveLength(0);
    spy.mockRestore();
  });

  it('расписание: remove при quota оставляет пункт и показывает ошибку', async () => {
    addScheduleItem({ substance: 'Тестостерон энантат', dose: '250 мг', daysOfWeek: [0], active: true });
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /Расписание/ }));
    const spy = failSetItem('he_injection_schedule');

    fireEvent.click(screen.getByRole('button', { name: 'Удалить пункт расписания' }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить пункт расписания/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(getInjectionSchedule()).toHaveLength(1);
    spy.mockRestore();
  });
});
