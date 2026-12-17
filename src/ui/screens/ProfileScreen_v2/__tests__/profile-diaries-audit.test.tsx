/**
 * profile-diaries-audit.test.tsx — регрессии аудита вкладки «Дневники»:
 * 1) кардио учитывается в заполненности дня (6/6, чип ✓);
 * 2) % жира в «Сегодня» подставляется значением, а не литералом;
 * 3) импорт целей: merge сохраняет свои цели, replace честно сбрасывает в 0;
 * 4) экспорт содержит расписание инъекций и цели сна, тост по исходу сохранения;
 * 5) поиск по дате не показывает «Ничего не найдено»;
 * 6) «Быстро добавить» — инлайн-меню вместо второго fixed-FAB, Escape/back закрывают;
 * 7) аппаратная «назад» закрывает дневник/модалку (LIFO), Escape работает;
 * 8) undo-лейбл кардио и одиночная кнопка сохранения в AddWeightModal.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act, within } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  outcome: 'saved' as string,
  calls: [] as { name: string; text: string; mime?: string }[],
}));
const backState = vi.hoisted(() => ({ stack: [] as Array<() => void> }));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
      shareState.calls.push({ name, text, mime });
      return shareState.outcome;
    }),
    printHtmlApk: vi.fn(async () => 'saved'),
  };
});

vi.mock('../../../../core/use-android-back', async () => {
  const ReactMod = await import('react');
  return {
    useAndroidBackHandler: (active: boolean, onBack: () => void) => {
      const ref = ReactMod.useRef(onBack);
      ref.current = onBack;
      ReactMod.useEffect(() => {
        if (!active) return;
        const fn = () => ref.current();
        backState.stack.push(fn);
        return () => {
          const idx = backState.stack.lastIndexOf(fn);
          if (idx >= 0) backState.stack.splice(idx, 1);
        };
      }, [active]);
    },
  };
});

import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { DiaryModalShell } from '../diary-modals';
import { AddWeightModal } from '../body-measurements-modal';
import { todayIso } from '../diary-helpers';
import { toastStore, type Toast } from '../../../../core/toast';

const noop = () => {};
let toasts: Toast[] = [];
let unsubToasts: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  shareState.outcome = 'saved';
  shareState.calls = [];
  backState.stack = [];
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

const openDataSectionAndImport = (payload: unknown) => {
  render(<ProfileDiariesTab />);
  fireEvent.click(screen.getByText('Данные'));
  const input = document.querySelector('input[aria-label="Импорт файла"]') as HTMLInputElement;
  expect(input).toBeTruthy();
  const file = new File([JSON.stringify(payload)], 'diaries.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
};

describe('ProfileDiariesTab — заполненность и метрики «Сегодня»', () => {
  it('кардио-сессия за сегодня засчитывается: 6/6 и чип ✓', async () => {
    const today = todayIso();
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7, quality: 4 }]));
    localStorage.setItem('he_bp_diary', JSON.stringify([{ date: today, systolic: 120, diastolic: 80, hr: 70 }]));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 80 }]));
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        {
          id: 'h1',
          date: today,
          pain: null,
          symptoms: [],
          neuro: null,
          acne: null,
          hemato: null,
          createdAt: '',
          updatedAt: '',
        },
      ]),
    );
    localStorage.setItem(
      'he_injection_diary',
      JSON.stringify([{ date: today, substance: 'Тестостерон энантат', dose: '250 мг' }]),
    );
    localStorage.setItem(
      'he_cardio_sessions',
      JSON.stringify([{ id: 'c1', date: today, type: 'zone2', durationMin: 30, completed: true }]),
    );

    render(<ProfileDiariesTab />);

    expect(await screen.findByText(/Заполнено 6 из 6 дневников/)).toBeTruthy();
    expect(screen.getByLabelText('Кардио').getAttribute('title')).toBe('Кардио ✓');
  });

  it('процент жира выводится значением, а не литералом {w.bodyFat}%', () => {
    const today = todayIso();
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 80, bodyFat: 15.5 }]));
    render(<ProfileDiariesTab />);
    expect(document.body.textContent).toContain('80 кг · 15.5%');
    expect(document.body.textContent).not.toContain('{w.bodyFat}');
  });
});

describe('ProfileDiariesTab — импорт целей', () => {
  it('подтверждение импорта: merge сохраняет свои цели и добирает недостающие из импорта', async () => {
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 9, weightKg: 0, systolicTarget: 130 }));
    openDataSectionAndImport({
      diaries: {},
      goals: { sleepHours: 6, weightKg: 75, systolicTarget: 0 },
    });
    // До подтверждения ничего не записывается и не показывается нативный confirm.
    expect(window.confirm).not.toHaveBeenCalled();
    const mergeBtn = await screen.findByRole('button', { name: 'Объединить цели и импортировать' });
    expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}')).toEqual({
      sleepHours: 9,
      weightKg: 0,
      systolicTarget: 130,
    });
    fireEvent.click(mergeBtn);
    await waitFor(() => {
      const goals = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
      expect(goals.weightKg).toBe(75);
    });
    const goals = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
    expect(goals).toEqual({ sleepHours: 9, weightKg: 75, systolicTarget: 130 });
  });

  it('подтверждение импорта: replace берёт импортированные цели и честно ставит 0 вместо 80/8/120', async () => {
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 9, weightKg: 85, systolicTarget: 130 }));
    openDataSectionAndImport({
      diaries: {},
      goals: { sleepHours: 6 },
    });
    expect(window.confirm).not.toHaveBeenCalled();
    const replaceBtn = await screen.findByRole('button', { name: 'Заменить цели и импортировать' });
    fireEvent.click(replaceBtn);
    await waitFor(() => {
      const goals = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
      expect(goals.sleepHours).toBe(6);
    });
    const goals = JSON.parse(localStorage.getItem('he_diary_goals') || '{}');
    expect(goals).toEqual({ sleepHours: 6, weightKg: 0, systolicTarget: 0 });
  });
});

describe('ProfileDiariesTab — экспорт всех дневников', () => {
  it('включает расписание инъекций и цели сна, тост зависит от исхода сохранения', async () => {
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([{ id: 's1', substance: 'Тестостерон энантат', dose: '250 мг', daysOfWeek: [1] }]),
    );
    localStorage.setItem('he_sleep_goals', JSON.stringify({ targetHours: 7.5, targetQuality: 4 }));
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт всех дневников \(JSON\)/ }));

    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const exported = JSON.parse(shareState.calls[0].text);
    expect(exported.diaries.he_injection_schedule).toEqual([
      { id: 's1', substance: 'Тестостерон энантат', dose: '250 мг', daysOfWeek: [1] },
    ]);
    expect(exported.diaries.he_sleep_goals).toEqual({ targetHours: 7.5, targetQuality: 4 });
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts[0].message).toMatch(/Сохранено/);
    expect(toasts[0].message).toMatch(/экспортированы/);
  });

  it('при failed показывает сообщение об ошибке, а не успех', async () => {
    shareState.outcome = 'failed';
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт всех дневников \(JSON\)/ }));

    await waitFor(() => expect(toasts.length).toBeGreaterThan(0));
    expect(toasts[0].message).toMatch(/Не удалось/);
    expect(toasts[0].message).not.toMatch(/Сохранено/);
  });
});

describe('ProfileDiariesTab — поиск по дате', () => {
  it('запрос по дате последней записи находит карточку и не показывает пустое состояние', () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2025-03-14', weight: 80 }]));
    render(<ProfileDiariesTab />);
    const search = screen.getByLabelText('Поиск дневника') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '2025-03-14' } });
    expect(screen.queryByText('Ничего не найдено')).toBeNull();
    expect(screen.getAllByText('Вес и замеры').length).toBeGreaterThan(0);

    fireEvent.change(search, { target: { value: 'нет такого дневника' } });
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
  });
});

describe('ProfileDiariesTab — быстрое добавление и back', () => {
  it('инлайн-«Быстро добавить» открывает 6 опций, кардио сохраняется с честным undo-лейблом', async () => {
    const { container } = render(<ProfileDiariesTab />);
    const toggle = screen.getByRole('button', { name: 'Быстро добавить' });
    expect(toggle.style.position).not.toBe('fixed');
    expect(
      Array.from(container.querySelectorAll('button')).every((b) => (b as HTMLElement).style.position !== 'fixed'),
    ).toBe(true);

    fireEvent.click(toggle);
    const menu = screen.getByRole('group', { name: 'Быстрое добавление записи' });
    expect(menu).toBeTruthy();
    for (const label of ['Сон', 'Давление', 'Вес', 'Инъекция', 'Здоровье', 'Кардио']) {
      expect(within(menu).getByRole('button', { name: label })).toBeTruthy();
    }

    fireEvent.click(within(menu).getByRole('button', { name: 'Кардио' }));
    expect(screen.getByRole('dialog', { name: 'Кардио-сессия' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_cardio_sessions') || '[]');
      expect(log).toHaveLength(1);
    });
    expect(screen.getByRole('status').textContent).toContain('Кардио-сессия добавлена');
  });

  it('Escape и аппаратная «назад» закрывают развёрнутое меню', () => {
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Быстро добавить' }));
    expect(screen.getByRole('group', { name: 'Быстрое добавление записи' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Быстрое добавление записи' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Быстро добавить' }));
    expect(screen.getByRole('group', { name: 'Быстрое добавление записи' })).toBeTruthy();
    act(() => {
      backState.stack[backState.stack.length - 1]();
    });
    expect(screen.queryByRole('group', { name: 'Быстрое добавление записи' })).toBeNull();
  });

  it('аппаратная «назад» закрывает открытый дневник и quick-add модалку', () => {
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть дневник Сон' }));
    // дневник открыт — список скрыт
    expect(screen.queryByRole('list', { name: 'Встроенные дневники' })).toBeNull();
    act(() => {
      backState.stack[backState.stack.length - 1]();
    });
    expect(screen.getByRole('list', { name: 'Встроенные дневники' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Добавить запись в дневник Сон' }));
    expect(screen.getByRole('dialog', { name: 'Запись сна' })).toBeTruthy();
    act(() => {
      backState.stack[backState.stack.length - 1]();
    });
    expect(screen.queryByRole('dialog', { name: 'Запись сна' })).toBeNull();
  });
});

describe('DiaryModalShell и AddWeightModal', () => {
  it('DiaryModalShell: аппаратная «назад» и Escape вызывают onClose', () => {
    const onClose = vi.fn();
    render(
      <DiaryModalShell open onClose={onClose} title="Тест" icon={<span>i</span>} color="#a78bfa" onSubmit={noop}>
        x
      </DiaryModalShell>,
    );
    expect(backState.stack.length).toBeGreaterThan(0);
    act(() => {
      backState.stack[backState.stack.length - 1]();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('AddWeightModal: одна кнопка «Сохранить» (футер shell), сохранение работает', () => {
    const saved: any[] = [];
    render(<AddWeightModal open onClose={noop} onSave={(e) => saved.push(e)} />);
    const saveButtons = screen.getAllByRole('button', { name: /Сохранить/ });
    expect(saveButtons).toHaveLength(1);
    fireEvent.click(saveButtons[0]);
    expect(saved).toHaveLength(1);
    expect(saved[0].weight).toBeGreaterThan(0);
  });
});
