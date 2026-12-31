/**
 * profile-planner-detail-dialog.test.tsx — карточка задачи как доступный
 * модальный диалог: role=dialog/aria-modal, перевод и возврат фокуса,
 * ловушка Tab, блокировка скролла body, Escape и Android Back (LIFO поверх
 * listbox и других слоёв).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { act, render, fireEvent, cleanup } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { runBackInterceptors } from '../../../../core/native-bridge';
import {
  COACH_PLANNER_KEY,
  addCoachSubtask,
  addCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';

const today = localIsoDate();
const STORAGE_FAIL = 'Не хватило места в хранилище — изменение не сохранено. Освободите место и повторите.';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

const seed = () => {
  writeCoachPlanner(
    localStorage,
    addCoachTask(
      emptyCoachPlanner(),
      { title: 'Созвон', date: today, time: '10:00', note: 'обсудить план' },
      { id: 't1' },
    ).store,
  );
};

const detail = (c: HTMLElement): HTMLElement | null => c.querySelector('[data-planner="detail"]');

/** Запись планера падает с QuotaExceededError; чтение и прочие ключи работают. */
const failPlannerWrites = () => {
  const real = window.localStorage;
  const fake = {
    getItem: (key: string) => real.getItem(key),
    setItem: (key: string, value: string) => {
      if (key === COACH_PLANNER_KEY) throw new Error('QuotaExceededError');
      real.setItem(key, value);
    },
    removeItem: (key: string) => real.removeItem(key),
    clear: () => real.clear(),
    key: (i: number) => real.key(i),
    get length() {
      return real.length;
    },
  } as unknown as Storage;
  return vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
};

describe('карточка задачи — модальный диалог', () => {
  it('role=dialog/aria-modal, фокус переходит на «Закрыть», скролл body заблокирован', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const opener = container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement;
    opener.focus();

    fireEvent.click(opener);
    const dialog = detail(container);
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toContain('Созвон');
    expect(dialog?.getAttribute('data-task-id')).toBe('t1');

    const close = container.querySelector('[data-planner="detail-close"]') as HTMLElement;
    expect(document.activeElement).toBe(close);
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('Escape закрывает только карточку, снимает блокировку скролла и возвращает фокус на кнопку открытия', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const opener = container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    expect(detail(container)).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(detail(container)).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(opener);
    // Задача на месте — Escape закрывает карточку, а не удаляет задачу.
    expect(container.querySelector('[data-task-id="t1"]')).not.toBeNull();
  });

  it('Tab не выходит за пределы карточки (вперёд и назад)', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    const dialog = detail(container) as HTMLElement;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]'),
    ).filter((el) => {
      if (el.hasAttribute('disabled') || el.tabIndex < 0) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      return !(el instanceof HTMLInputElement && el.type === 'hidden');
    });
    expect(focusables.length).toBeGreaterThan(2);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    expect(document.activeElement).toBe(first);

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('клик по подложке закрывает карточку и возвращает фокус', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const opener = container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    const backdrop = container.querySelector('[data-planner="detail-backdrop"]') as HTMLElement;
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop);
    expect(detail(container)).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(opener);
  });

  it('аппаратная «назад»: сначала listbox внутри карточки, затем карточка, фокус возвращается', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const opener = container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    const trigger = container.querySelector('[data-planner="detail-priority"]') as HTMLElement;
    fireEvent.click(trigger);
    expect(container.querySelectorAll('[data-planner="detail-priority-option"]')).toHaveLength(4);

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(container.querySelectorAll('[data-planner="detail-priority-option"]')).toHaveLength(0);
    expect(detail(container)).not.toBeNull();

    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    expect(detail(container)).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(opener);
  });

  it('подложка и карточка учитывают safe-area, vh-фолбэк под dvh', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    const backdrop = container.querySelector('[data-planner="detail-backdrop"]') as HTMLElement;
    const padding = backdrop.getAttribute('style') ?? '';
    expect(padding).toContain('var(--app-safe-top, 0px)');
    expect(padding).toContain('env(safe-area-inset-top, 0px)');
    expect(padding).toContain('var(--tg-safe-top, 0px)');
    expect(padding).toContain('env(safe-area-inset-bottom, 0px)');
    expect(padding).toContain('var(--tg-safe-bottom, 0px)');
    expect(padding).toContain(
      'max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px), var(--planner-safe-bottom-min, 8px))',
    );
    // APK WebView часто отдаёт env(bottom)=0 — native-слой задаёт минимум 28px
    // (как .pf-pve-sheet), иначе кнопки карточки уходят под жест-бар.
    const nativeCss = fs.readFileSync(path.join(process.cwd(), 'src', 'styles-native.css'), 'utf8');
    // Prettier нормализует атрибутные селекторы к одинарным кавычкам — принимаем оба варианта.
    expect(nativeCss).toMatch(/html\.app-native \[data-planner=['"]detail-backdrop['"]\]\s*\{/);
    expect(nativeCss).toContain('--planner-safe-bottom-min: 28px');

    const css = container.querySelector('style')?.textContent ?? '';
    expect(css).toContain('[data-planner="detail"]');
    expect(css).toContain('100vh');
    expect(css).toContain('100dvh');
    expect(css.indexOf('100vh')).toBeLessThan(css.indexOf('100dvh'));
    expect(css).toContain('100dvh - 24px - max(');
    // maxHeight вычитает и нижний inset (TG/жест-бар + native-фолбэк), иначе
    // карточка выше доступной content-box подложки и уезжает в верхний notch.
    expect(css).toContain(
      ' - max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px), var(--planner-safe-bottom-min, 8px))',
    );
  });

  it('открытие другой задачи сбрасывает область правки серии на «Вся серия»', () => {
    let s = addCoachTask(emptyCoachPlanner(), { title: 'Серия А', date: today, repeat: 'daily' }, { id: 't1' }).store;
    s = addCoachTask(s, { title: 'Серия Б', date: today, repeat: 'daily' }, { id: 't2' }).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);
    const option = (scope: 'occurrence' | 'series') =>
      container.querySelector(`[data-planner="detail-scope-option"][data-scope="${scope}"]`) as HTMLElement;

    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    expect(option('series').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(option('occurrence'));
    expect(option('occurrence').getAttribute('aria-checked')).toBe('true');

    fireEvent.click(container.querySelector('[data-task-id="t2"] [data-planner="open"]') as HTMLElement);
    expect(detail(container)?.getAttribute('data-task-id')).toBe('t2');
    expect(option('series').getAttribute('aria-checked')).toBe('true');
    expect(option('occurrence').getAttribute('aria-checked')).toBe('false');
  });

  it('«Дублировать» открывает копию и сбрасывает область правки на «Вся серия»', () => {
    const store = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Серия', date: today, repeat: 'daily' },
      { id: 't1' },
    ).store;
    writeCoachPlanner(localStorage, store);
    const { container } = render(<ProfilePlannerTab />);
    const option = (scope: 'occurrence' | 'series') =>
      container.querySelector(`[data-planner="detail-scope-option"][data-scope="${scope}"]`) as HTMLElement;

    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.click(option('occurrence'));
    expect(option('occurrence').getAttribute('aria-checked')).toBe('true');

    fireEvent.click(container.querySelector('[data-planner="detail-duplicate"]') as HTMLElement);
    const saved = readCoachPlanner(localStorage).items;
    expect(saved).toHaveLength(2);
    expect(saved[1].id).not.toBe('t1');
    expect(detail(container)?.getAttribute('data-task-id')).toBe(saved[1].id);
    expect(option('series').getAttribute('aria-checked')).toBe('true');
    expect(option('occurrence').getAttribute('aria-checked')).toBe('false');
  });

  it('Tab/Shift+Tab из корня диалога переводят фокус на первый/последний элемент', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    const dialog = detail(container) as HTMLElement;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]'),
    ).filter((el) => {
      if (el.hasAttribute('disabled') || el.tabIndex < 0) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      return !(el instanceof HTMLInputElement && el.type === 'hidden');
    });
    expect(focusables.length).toBeGreaterThan(2);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    dialog.focus();
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    dialog.focus();
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('после «Сохранить» фокус возвращается на кнопку открытия задачи', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const opener = container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    fireEvent.change(container.querySelector('[data-planner="detail-title"]') as HTMLInputElement, {
      target: { value: 'Созвон — сохранён' },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    expect(detail(container)).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('после «Дублировать» и закрытия копии фокус возвращается на кнопку открытия исходной задачи', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    const opener = container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(container.querySelector('[data-planner="detail-duplicate"]') as HTMLElement);
    expect(detail(container)?.getAttribute('data-task-id')).not.toBe('t1');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(detail(container)).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('ошибка записи при сохранении показывается в карточке, карточка остаётся открытой', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="detail-title"]') as HTMLInputElement, {
      target: { value: 'Не влезет' },
    });
    const spy = failPlannerWrites();
    try {
      fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
      expect(detail(container)).not.toBeNull();
      expect(container.querySelector('[data-planner="detail-error"]')?.textContent).toBe(STORAGE_FAIL);
      expect(readCoachPlanner(localStorage).items[0].title).toBe('Созвон');
    } finally {
      spy.mockRestore();
    }
  });

  it('ошибка записи при добавлении подзадачи показывается в карточке, карточка остаётся открытой', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    const input = container.querySelector('[data-planner="subtask-input"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Позвонить' } });
    const spy = failPlannerWrites();
    try {
      fireEvent.click(container.querySelector('[data-planner="subtask-add"]') as HTMLElement);
      expect(detail(container)).not.toBeNull();
      expect(container.querySelector('[data-planner="detail-error"]')?.textContent).toBe(STORAGE_FAIL);
      expect(container.querySelectorAll('[data-planner="subtask-toggle"]')).toHaveLength(0);
      expect(input.value).toBe('Позвонить');
    } finally {
      spy.mockRestore();
    }
  });

  it('ошибка записи при закреплении, отметке и удалении подзадачи остаётся в карточке', () => {
    const seeded = addCoachSubtask(
      addCoachTask(emptyCoachPlanner(), { title: 'Созвон', date: today }, { id: 't1' }).store,
      't1',
      'Позвонить',
      { id: 's1' },
    );
    writeCoachPlanner(localStorage, seeded);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    const spy = failPlannerWrites();
    try {
      fireEvent.click(container.querySelector('[data-planner="detail-pin"]') as HTMLElement);
      expect(detail(container)).not.toBeNull();
      expect(container.querySelector('[data-planner="detail-error"]')?.textContent).toBe(STORAGE_FAIL);
      expect(readCoachPlanner(localStorage).items[0].pinned).not.toBe(true);

      fireEvent.click(container.querySelector('[data-planner="subtask-toggle"]') as HTMLElement);
      expect(detail(container)).not.toBeNull();
      expect(container.querySelector('[data-planner="detail-error"]')?.textContent).toBe(STORAGE_FAIL);
      expect(readCoachPlanner(localStorage).items[0].subtasks?.[0]?.done).toBe(false);

      fireEvent.click(container.querySelector('[data-planner="subtask-remove"]') as HTMLElement);
      expect(detail(container)).not.toBeNull();
      expect(container.querySelector('[data-planner="detail-error"]')?.textContent).toBe(STORAGE_FAIL);
      expect(readCoachPlanner(localStorage).items[0].subtasks).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('после «Сохранить» с переносом на другой день фокус уходит на выбранную ячейку нового дня', () => {
    seed();
    const next = shiftIsoDate(today, 1);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="detail-date"]') as HTMLInputElement, {
      target: { value: next },
    });
    fireEvent.click(container.querySelector('[data-planner="detail-save"]') as HTMLElement);
    expect(detail(container)).toBeNull();
    const cell = container.querySelector(
      `[data-planner="cell"][data-date="${next}"][data-selected="true"]`,
    ) as HTMLElement;
    expect(cell).not.toBeNull();
    expect(document.activeElement).toBe(cell);
  });

  it('после «Следующее вхождение» фокус на выбранной ячейке нового дня', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Зарядка', date: today, repeat: 'daily' }, { id: 'r' }).store,
    );
    const next = shiftIsoDate(today, 1);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="r"] [data-planner="open"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="detail-skip"]') as HTMLElement);
    expect(detail(container)).toBeNull();
    const cell = container.querySelector(
      `[data-planner="cell"][data-date="${next}"][data-selected="true"]`,
    ) as HTMLElement;
    expect(cell).not.toBeNull();
    expect(document.activeElement).toBe(cell);
  });

  it('после «Дублировать» фокус остаётся в карточке и Tab-ловушка работает', () => {
    seed();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);
    const duplicate = container.querySelector('[data-planner="detail-duplicate"]') as HTMLElement;
    duplicate.focus();
    fireEvent.click(duplicate);
    const dialog = detail(container) as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('data-task-id')).not.toBe('t1');
    expect(dialog.contains(document.activeElement)).toBe(true);

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]'),
    ).filter((el) => {
      if (el.hasAttribute('disabled') || el.tabIndex < 0) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      return !(el instanceof HTMLInputElement && el.type === 'hidden');
    });
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    last.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});
