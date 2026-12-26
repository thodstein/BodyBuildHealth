/**
 * bp-diary-ui.test.tsx — BPDiary: APK-safe контролы, app-style подтверждения,
 * a11y поиска, аппаратная «назад» и свежий профиль в сердечно-сосудистом риске.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';
import { BPDiary } from '../BPDiary';
import { runBackInterceptors } from '../../../../../../core/native-bridge';
import { updateSection } from '../../../../../../core/profile-manager';
import { todayIso } from '../../../diary-helpers';

const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderDiary = () => render(<BPDiary open onClose={noop} diaryKey="bp" goals={GOALS} onDataChange={noop} />);

describe('BPDiary — пустой дневник без ложного алерта', () => {
  it('не показывает «Пропущено измерение», когда замеров ещё не было', () => {
    renderDiary();
    expect(screen.queryByText(/Пропущено измерение/)).toBeNull();
  });
});

describe('BPDiary — форма без нативных select/checkbox', () => {
  it('сессия и лекарство — role=switch, положение/рука/время — 44px радио-чипы', async () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    const dialog = screen.getByRole('dialog', { name: 'Добавить запись АД' });
    expect(dialog.querySelector('select')).toBeNull();
    expect(dialog.querySelector('input[type="checkbox"]')).toBeNull();

    const sessionSwitch = within(dialog).getByRole('switch', { name: /Сессия/ });
    expect(sessionSwitch.getAttribute('aria-checked')).toBe('false');
    expect(sessionSwitch.style.minHeight).toBe('44px');
    fireEvent.click(sessionSwitch);
    expect(sessionSwitch.getAttribute('aria-checked')).toBe('true');
    expect(within(dialog).getByLabelText('Систола 2')).toBeTruthy();
    fireEvent.click(sessionSwitch);
    expect(within(dialog).queryByLabelText('Систола 2')).toBeNull();

    const medSwitch = within(dialog).getByRole('switch', { name: /Лекарство принято/ });
    fireEvent.click(medSwitch);
    expect(medSwitch.getAttribute('aria-checked')).toBe('true');

    const posGroup = within(dialog).getByRole('radiogroup', { name: 'Положение' });
    const standing = within(posGroup).getByRole('radio', { name: 'Стоя' });
    expect(standing.style.minHeight).toBe('44px');
    fireEvent.click(standing);
    expect(standing.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(
      within(within(dialog).getByRole('radiogroup', { name: 'Рука' })).getByRole('radio', { name: 'Правая' }),
    );
    fireEvent.click(
      within(within(dialog).getByRole('radiogroup', { name: 'Время' })).getByRole('radio', { name: 'Вечер' }),
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Добавить запись АД' })).toBeNull());

    const stored = JSON.parse(localStorage.getItem('he_bp_diary') || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      systolic: 120,
      diastolic: 80,
      hr: 70,
      position: 'standing',
      arm: 'right',
      timeOfDay: 'evening',
      medicationTaken: true,
    });
  });

  it('аппаратная «назад» закрывает форму, а не дневник', () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    expect(screen.getByRole('dialog', { name: 'Добавить запись АД' })).toBeTruthy();
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(screen.queryByRole('dialog', { name: 'Добавить запись АД' })).toBeNull();
    expect(document.querySelector('.bp-window')).not.toBeNull();
  });

  it('Escape закрывает форму, а не окно дневника', () => {
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    expect(screen.getByRole('dialog', { name: 'Добавить запись АД' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Добавить запись АД' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник давления' })).toBeTruthy();
  });
});

describe('BPDiary — app-style подтверждения удаления/очистки', () => {
  it('удаление записи спрашивает через ConfirmDialog, а не window.confirm', async () => {
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([{ id: 'bp_1', date: todayIso(), timestamp: Date.now(), systolic: 120, diastolic: 80, hr: 70 }]),
    );
    renderDiary();
    await waitFor(() => expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить запись/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem('he_bp_diary') || '[]')).toHaveLength(0));
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it('очистка дневника чистит he_bp_alerts_dismissed и показывает undo', async () => {
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([{ id: 'bp_1', date: todayIso(), timestamp: Date.now(), systolic: 120, diastolic: 80, hr: 70 }]),
    );
    localStorage.setItem('he_bp_alerts_dismissed', JSON.stringify(['missed-2026-01-01']));
    renderDiary();
    await waitFor(() => expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить дневник давления/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem('he_bp_diary') || '[]')).toHaveLength(0));
    expect(localStorage.getItem('he_bp_alerts_dismissed')).toBeNull();
    expect(screen.getByRole('button', { name: /Отменить/ })).toBeTruthy();
    expect(window.confirm).not.toHaveBeenCalled();
  });
});

describe('BPDiary — a11y поиска', () => {
  it('поле поиска имеет aria-label, кнопка очистки — 44px', async () => {
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([{ id: 'bp_1', date: todayIso(), timestamp: Date.now(), systolic: 120, diastolic: 80, hr: 70 }]),
    );
    renderDiary();
    const search = screen.getByLabelText('Поиск по дате и показателям АД') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '120' } });
    const clear = screen.getByRole('button', { name: 'Очистить поиск' });
    expect(clear.style.minHeight).toBe('44px');
    expect(clear.style.minWidth).toBe('44px');
    fireEvent.click(clear);
    expect(search.value).toBe('');
  });
});

describe('BPDiary — свежий профиль в сердечно-сосудистом риске', () => {
  it('смена возраста в профиле обновляет кардио-профиль без перезагрузки дневника', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { personal: { age: 30, sex: 'male', height: 180, weight: 80 } } }),
    );
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([
        { id: 'bp_1', date: todayIso(), timestamp: 3000, systolic: 120, diastolic: 80, hr: 70 },
        { id: 'bp_2', date: todayIso(), timestamp: 2000, systolic: 118, diastolic: 78, hr: 68 },
        { id: 'bp_3', date: todayIso(), timestamp: 1000, systolic: 122, diastolic: 82, hr: 72 },
      ]),
    );
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: '🔬 Анализ' }));
    expect(screen.queryByText(/Возраст 30 лет/)).toBeNull();

    act(() => {
      updateSection('personal', { age: 60 });
    });
    expect(screen.getByText(/Возраст 60 лет/)).toBeTruthy();
  });
});

describe('BPDiary — баннер алертов: aria-live и скрытие на сегодня/неделю', () => {
  it('«Пропущено измерение»: role=alert/aria-live, кнопка «Скрыть на неделю» 44px, клик скрывает алерт', async () => {
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([{ id: 'bp_1', date: '2020-01-01', timestamp: 1, systolic: 120, diastolic: 80, hr: 70 }]),
    );
    const { container } = renderDiary();
    await waitFor(() => expect(container.querySelector('[data-bp="alerts"]')).toBeTruthy());
    const banner = container.querySelector('[data-bp="alerts"]') as HTMLElement;
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.getAttribute('aria-live')).toBe('polite');
    const hide = screen.getByRole('button', { name: 'Скрыть на неделю' });
    expect(hide.style.minHeight).toBe('44px');
    expect(hide.style.minWidth).toBe('44px');
    fireEvent.click(hide);
    await waitFor(() => expect(container.querySelector('[data-bp="alerts"]')).toBeNull());
    const stored = JSON.parse(localStorage.getItem('he_bp_alerts_dismissed') || '[]');
    expect(stored.some((id: string) => id.startsWith('missed-'))).toBe(true);
  });

  it('сегодняшнее повышенное АД без лекарства: кнопка «Скрыть на сегодня» 44px', async () => {
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([
        {
          id: 'bp_today',
          date: todayIso(),
          timestamp: Date.now(),
          systolic: 150,
          diastolic: 95,
          hr: 70,
          medicationTaken: false,
        },
      ]),
    );
    const { container } = renderDiary();
    await waitFor(() => expect(container.querySelector('[data-alert-type="medication_reminder"]')).toBeTruthy());
    const hide = screen.getByRole('button', { name: 'Скрыть на сегодня' });
    expect(hide.style.minHeight).toBe('44px');
    expect(hide.style.minWidth).toBe('44px');
    fireEvent.click(hide);
    await waitFor(() => expect(container.querySelector('[data-bp="alerts"]')).toBeNull());
  });
});
