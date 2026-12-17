/**
 * diary-window-a11y.test.tsx — доступность полноэкранных дневников и вложенных слоёв:
 * role=dialog/aria-modal, scroll-lock body, Escape, возврат фокуса/overflow,
 * меню экспорта (Escape/стрелки/возврат фокуса), модалки-редакторы и честный th.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

vi.mock('../HealthDiary/PainZone3D', () => ({
  PainZone3D: ({ zones }: { zones: Record<string, number> }) => <div data-testid="pz3d">{JSON.stringify(zones)}</div>,
}));

import { SleepDiary } from '../SleepDiary/SleepDiary';
import { BPDiary } from '../BPDiary/BPDiary';
import { HealthDiary } from '../HealthDiary/HealthDiary';
import { InjectionDiary } from '../InjectionDiary/InjectionDiary';
import { CardioDiary } from '../CardioDiary/CardioDiary';
import { WeightDiary } from '../WeightDiary/WeightDiary';
import { defaultGoals } from '../../diary-helpers';
import { resetUnifiedHealthDiary } from '../../../../../engines/health-diary.engine';
import { useAndroidBackHandler } from '../../../../../core/use-android-back';
import { runBackInterceptors } from '../../../../../core/native-bridge';

const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetUnifiedHealthDiary();
  document.body.style.overflow = '';
  vi.restoreAllMocks();
});
afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
  vi.restoreAllMocks();
});

const healthEntry = (date: string) => ({
  id: `id_${date}`,
  date,
  pain: { zones: { shoulders: 5 }, totalScore: 5 },
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  createdAt: '',
  updatedAt: '',
});

const windowCases: Array<{
  key: string;
  label: string;
  renderDiary: (onClose: () => void) => ReturnType<typeof render>;
}> = [
  {
    key: 'sleep',
    label: 'Дневник сна',
    renderDiary: (onClose) =>
      render(<SleepDiary open onClose={onClose} diaryKey="sleep" goals={defaultGoals()} onDataChange={noop} />),
  },
  {
    key: 'bp',
    label: 'Дневник давления',
    renderDiary: (onClose) =>
      render(<BPDiary open onClose={onClose} diaryKey="bp" goals={GOALS} onDataChange={noop} />),
  },
  {
    key: 'health',
    label: 'Дневник здоровья',
    renderDiary: (onClose) =>
      render(<HealthDiary open onClose={onClose} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />),
  },
  {
    key: 'injection',
    label: 'Дневник инъекций',
    renderDiary: (onClose) =>
      render(<InjectionDiary open onClose={onClose} diaryKey="injection" goals={GOALS} onDataChange={noop} />),
  },
  {
    key: 'cardio',
    label: 'Кардио-дневник',
    renderDiary: (onClose) =>
      render(<CardioDiary open onClose={onClose} diaryKey="cardio" goals={GOALS} onDataChange={noop} />),
  },
  {
    key: 'weight',
    label: 'Дневник веса и замеров',
    renderDiary: (onClose) =>
      render(<WeightDiary open onClose={onClose} diaryKey="weight" goals={GOALS} onDataChange={noop} />),
  },
];

const focusablesOf = (container: HTMLElement): HTMLElement[] =>
  Array.from(
    container.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
  ).filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.getAttribute('tabindex') !== '-1' &&
      !(el instanceof HTMLInputElement && el.type === 'hidden') &&
      !el.closest('[aria-hidden="true"]'),
  );

describe('Окна дневников — модальные диалоги', () => {
  for (const c of windowCases) {
    it(`${c.key}: role=dialog, aria-modal, scroll-lock, фокус на «Назад», Escape → onClose`, async () => {
      const onClose = vi.fn();
      const { unmount } = c.renderDiary(onClose);

      const dialog = screen.getByRole('dialog', { name: c.label });
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(document.body.style.overflow).toBe('hidden');
      const back = within(dialog).getByRole('button', { name: 'Назад к дневникам' });
      expect(document.activeElement).toBe(back);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(document.body.style.overflow).toBe('hidden');

      unmount();
      await waitFor(() => expect(document.body.style.overflow).toBe(''));
    });
  }

  for (const c of windowCases) {
    it(`${c.key}: focus trap — Tab/Shift+Tab не выходят из диалога, фокус снаружи возвращается`, () => {
      c.renderDiary(vi.fn());
      const dialog = screen.getByRole('dialog', { name: c.label });
      const items = focusablesOf(dialog);
      expect(items.length).toBeGreaterThan(1);
      const first = items[0];
      const last = items[items.length - 1];

      last.focus();
      expect(document.activeElement).toBe(last);
      fireEvent.keyDown(last, { key: 'Tab' });
      expect(document.activeElement).toBe(first);

      first.focus();
      expect(document.activeElement).toBe(first);
      fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(last);

      const outside = document.createElement('button');
      document.body.appendChild(outside);
      outside.focus();
      fireEvent.keyDown(outside, { key: 'Tab' });
      expect(document.activeElement).toBe(first);
      outside.focus();
      fireEvent.keyDown(outside, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(last);
      outside.remove();
    });
  }

  it('фокус возвращается на элемент-открыватель после закрытия окна', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { unmount } = render(
      <SleepDiary open onClose={noop} diaryKey="sleep" goals={defaultGoals()} onDataChange={noop} />,
    );
    expect(document.activeElement).not.toBe(opener);
    unmount();
    expect(document.activeElement).toBe(opener);
    await waitFor(() => expect(document.body.style.overflow).toBe(''));
    opener.remove();
  });
});

describe('Вложенные модалки дневников', () => {
  it('BPDiary: Escape закрывает форму, не дневник; scroll-lock и возврат фокуса', () => {
    const onClose = vi.fn();
    render(<BPDiary open onClose={onClose} diaryKey="bp" goals={GOALS} onDataChange={noop} />);
    const addBtn = screen.getByRole('button', { name: '+ Добавить' });
    addBtn.focus();
    fireEvent.click(addBtn);
    const modal = screen.getByRole('dialog', { name: 'Добавить запись АД' });
    expect(document.body.style.overflow).toBe('hidden');
    expect(modal.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Добавить запись АД' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник давления' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(addBtn);
  });

  it('BPDiary: focus trap работает внутри вложенной формы, а не в фоновом окне', () => {
    render(<BPDiary open onClose={noop} diaryKey="bp" goals={GOALS} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    const dialog = screen.getByRole('dialog', { name: 'Добавить запись АД' });
    const items = focusablesOf(dialog);
    expect(items.length).toBeGreaterThan(1);
    const first = items[0];
    const last = items[items.length - 1];

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    expect(dialog.contains(document.activeElement)).toBe(true);

    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('InjectionDiary: focus trap в CardioSelectSheet (портал) не уводит фокус в дневник', () => {
    render(<InjectionDiary open onClose={noop} diaryKey="injection" goals={GOALS} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Зона инъекции' }));
    const sheet = screen.getByRole('dialog', { name: 'Зона инъекции' });
    const items = focusablesOf(sheet);
    expect(items.length).toBeGreaterThan(1);
    const first = items[0];
    const last = items[items.length - 1];

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    expect(sheet.contains(document.activeElement)).toBe(true);

    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    expect(sheet.contains(document.activeElement)).toBe(true);
  });

  it('HealthDiary: редактор записи — Escape, scroll-lock и возврат фокуса; th без ложного cursor:pointer', () => {
    localStorage.setItem('he_health_diary', JSON.stringify([healthEntry('2026-12-10')]));
    const onClose = vi.fn();
    render(<HealthDiary open onClose={onClose} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);
    const editBtn = screen.getByRole('button', { name: 'Редактировать запись' });
    editBtn.focus();
    fireEvent.click(editBtn);
    expect(screen.getByRole('dialog', { name: 'Изменить запись здоровья' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Изменить запись здоровья' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник здоровья' })).toBeTruthy();
    expect(document.activeElement).toBe(editBtn);

    const dateTh = screen.getByRole('columnheader', { name: 'Дата' });
    expect(dateTh.style.cursor).toBe('default');
  });

  it('HealthDiary: Escape из AddHealthModal закрывает модалку, а не окно дневника', async () => {
    const onClose = vi.fn();
    render(<HealthDiary open onClose={onClose} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    expect(screen.getByRole('dialog', { name: 'Запись здоровья' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Запись здоровья' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник здоровья' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('InjectionDiary: Escape закрывает редактор инъекции, не дневник; фокус возвращается', () => {
    const onClose = vi.fn();
    render(<InjectionDiary open onClose={onClose} diaryKey="injection" goals={GOALS} onDataChange={noop} />);
    const addBtn = screen.getByRole('button', { name: /Добавить/ });
    addBtn.focus();
    fireEvent.click(addBtn);
    expect(screen.getByRole('dialog', { name: 'Новая инъекция' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Новая инъекция' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник инъекций' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(addBtn);
  });

  it('InjectionDiary: Escape при открытом ConfirmDialog закрывает только подтверждение, редактор остаётся', async () => {
    const onClose = vi.fn();
    render(<InjectionDiary open onClose={onClose} diaryKey="injection" goals={GOALS} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    expect(screen.getByRole('dialog', { name: 'Новая инъекция' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Препарат'), { target: { value: 'Тестостерон энантат' } });
    fireEvent.change(screen.getByLabelText('Доза'), { target: { value: '250 мг' } });
    // Грудная зона — только водный раствор; при технике «в/м (масло)» сохранение спрашивает подтверждение.
    fireEvent.click(screen.getByRole('button', { name: 'Зона инъекции' }));
    fireEvent.click(screen.getByRole('button', { name: 'Грудная левая' }));
    fireEvent.click(screen.getByRole('button', { name: /^Сохранить$/ }));
    const confirmDialog = await screen.findByRole('dialog', { name: /Зона только для водных растворов/ });
    expect(confirmDialog).toBeTruthy();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Зона только для водных растворов/ })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Новая инъекция' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    // Подтверждение отменено — запись не сохранена.
    expect(JSON.parse(localStorage.getItem('he_injection_diary') || '[]')).toHaveLength(0);
  });

  it('InjectionDiary: Escape в CardioSelectSheet редактора закрывает только шит', () => {
    const onClose = vi.fn();
    render(<InjectionDiary open onClose={onClose} diaryKey="injection" goals={GOALS} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    expect(screen.getByRole('dialog', { name: 'Новая инъекция' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Зона инъекции' }));
    const sheet = screen.getByRole('dialog', { name: 'Зона инъекции' });
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Зона инъекции' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Новая инъекция' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('InjectionDiary: Escape в CardioSelectSheet журнала закрывает только шит, не дневник', () => {
    const onClose = vi.fn();
    render(<InjectionDiary open onClose={onClose} diaryKey="injection" goals={GOALS} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сортировка журнала' }));
    const sheet = screen.getByRole('dialog', { name: 'Сортировка журнала' });
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Сортировка журнала' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник инъекций' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('InjectionDiary: Escape в ScheduleItemEditor закрывает редактор расписания, не дневник', () => {
    const onClose = vi.fn();
    render(<InjectionDiary open onClose={onClose} diaryKey="injection" goals={GOALS} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Расписание/ }));
    fireEvent.click(screen.getByRole('button', { name: '➕ Добавить' }));
    expect(screen.getByText('➕ Новый пункт расписания')).toBeTruthy();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByText('➕ Новый пункт расписания')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник инъекций' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('HealthDiary: Escape в селекте тяжести симптома закрывает только шит, не редактор', () => {
    localStorage.setItem('he_health_diary', JSON.stringify([healthEntry('2026-12-10')]));
    const onClose = vi.fn();
    render(<HealthDiary open onClose={onClose} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Редактировать запись' }));
    expect(screen.getByRole('dialog', { name: 'Изменить запись здоровья' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Тяжесть симптома' }));
    const sheet = screen.getByRole('dialog', { name: 'Тяжесть симптома' });
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Тяжесть симптома' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Изменить запись здоровья' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

const SleepDiaryWithWindowBack: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  // Родительское окно дневника: его перехватчик «назад» закрывает весь дневник.
  useAndroidBackHandler(true, onClose);
  return <SleepDiary open onClose={onClose} diaryKey="sleep" goals={defaultGoals()} onDataChange={noop} />;
};

describe('DiaryHeader — меню экспорта', () => {
  it('Android Back при открытом меню закрывает только меню и возвращает фокус; дневник остаётся', () => {
    const onClose = vi.fn();
    render(<SleepDiaryWithWindowBack onClose={onClose} />);
    const trigger = screen.getByRole('button', { name: '••• Ещё' });
    trigger.focus();
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu', { name: 'Экспорт' });
    const items = within(menu).getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник сна' })).toBeTruthy();

    // Меню закрыто — следующий Back снова уходит в окно дневника (нет висящего перехватчика).
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape закрывает только меню и возвращает фокус; стрелки/Home/End двигают по пунктам', () => {
    const onClose = vi.fn();
    render(<SleepDiary open onClose={onClose} diaryKey="sleep" goals={defaultGoals()} onDataChange={noop} />);
    const trigger = screen.getByRole('button', { name: '••• Ещё' });
    trigger.focus();
    fireEvent.click(trigger);

    const menu = screen.getByRole('menu', { name: 'Экспорт' });
    const items = within(menu).getAllByRole('menuitem');
    expect(items.length).toBeGreaterThan(2);
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'End' });
    expect(document.activeElement).toBe(items[items.length - 1]);
    fireEvent.keyDown(items[items.length - 1], { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(items[0], { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник сна' })).toBeTruthy();
  });
});
