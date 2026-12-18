/**
 * planner-controls.test.tsx — нативные безопасные контролы планёра:
 *  • в планёре нет нативных `<select>` и `<input type="checkbox">`;
 *  • все кнопки/поля — тап-цели ≥44px, шрифт полей ≥16px (iOS anti-zoom);
 *  • listbox: aria-haspopup/expanded, role=listbox/option, выбор, стрелки,
 *    Home/End, Enter, Escape (фокус возвращается на триггер), клик снаружи;
 *  • аппаратная «назад» (APK) закрывает сначала список, затем карточку задачи.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, render, fireEvent, cleanup } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { localIsoDate } from '../../../../core/local-date';
import {
  addCoachSubtask,
  addCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';

const today = localIsoDate();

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
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('планёр: без нативных select/checkbox и с тап-целями 44px', () => {
  it('нет <select> и checkbox; все кнопки и поля ≥44px, шрифт полей ≥16px', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Проверка', date: today, time: '10:00' }, { id: 't1' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    const root = container.querySelector('[data-planner="root"]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.querySelector('select')).toBeNull();
    expect(root.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    const buttons = Array.from(root.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(20);
    for (const btn of buttons) {
      const size = Math.max(parseFloat(btn.style.minHeight) || 0, parseFloat(btn.style.height) || 0);
      expect(size, btn.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
    }

    const inputs = Array.from(root.querySelectorAll('input')).filter((i) => i.type !== 'file');
    expect(inputs.length).toBeGreaterThan(3);
    for (const input of inputs) {
      expect(parseFloat(input.style.minHeight) || 0, input.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(input.style.fontSize) || 0, input.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(16);
    }
  });

  it('поля помечены pf-input и не глушат фокус inline outline:none; ячейки/строки — pf-focus', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Проверка', date: today, time: '10:00' }, { id: 't1' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);

    const fields = Array.from(
      container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="file"]), textarea'),
    );
    expect(fields.length).toBeGreaterThan(8);
    for (const field of fields) {
      expect(field.classList.contains('pf-input'), field.outerHTML.slice(0, 140)).toBe(true);
      expect(field.style.outline, field.outerHTML.slice(0, 140)).not.toBe('none');
    }
    for (const cell of Array.from(container.querySelectorAll('[data-planner="cell"]'))) {
      expect(cell.classList.contains('pf-focus'), cell.outerHTML.slice(0, 120)).toBe(true);
    }
    const rowButtons = Array.from(container.querySelectorAll('[data-planner="item"] button'));
    expect(rowButtons.length).toBeGreaterThan(0);
    for (const rowButton of rowButtons) {
      expect(rowButton.classList.contains('pf-focus'), rowButton.outerHTML.slice(0, 120)).toBe(true);
    }
  });

  it('узкие иконочные кнопки не меньше 44px по ширине', () => {
    const seeded = addCoachSubtask(
      addCoachTask(emptyCoachPlanner(), { title: 'Проверка', date: today, time: '10:00' }, { id: 't1' }).store,
      't1',
      'Шаг',
      { id: 's1' },
    );
    writeCoachPlanner(localStorage, seeded);
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.change(container.querySelector('[data-planner="filter-name"]') as HTMLInputElement, {
      target: { value: 'Ф' },
    });
    fireEvent.click(container.querySelector('[data-planner="filter-save"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="open"]') as HTMLElement);

    const hooks = [
      'prev',
      'next',
      'pin',
      'open',
      'move',
      'delete',
      'snooze',
      'toggle',
      'filter-remove',
      'subtask-add',
      'subtask-remove',
      'subtask-toggle',
    ];
    const isNarrow = (btn: HTMLElement): boolean => {
      if (hooks.includes(btn.getAttribute('data-planner') ?? '')) return true;
      const text = (btn.textContent ?? '').trim();
      return text.length > 0 && /^[^\p{L}\p{N}]+$/u.test(text);
    };
    const narrow = Array.from(container.querySelectorAll<HTMLElement>('button')).filter(isNarrow);
    expect(narrow.length).toBeGreaterThan(8);
    for (const btn of narrow) {
      const width = Math.max(parseFloat(btn.style.minWidth) || 0, parseFloat(btn.style.width) || 0);
      expect(width, btn.outerHTML.slice(0, 140)).toBeGreaterThanOrEqual(44);
    }

    // После удаления видна кнопка закрытия сообщения об удалении — тоже 44px.
    fireEvent.click(container.querySelector('[data-planner="detail-close"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-task-id="t1"] [data-planner="delete"]') as HTMLElement);
    const dismiss = container.querySelector('[data-planner="undo-dismiss"]') as HTMLElement;
    expect(dismiss).not.toBeNull();
    expect(
      Math.max(parseFloat(dismiss.style.minWidth) || 0, parseFloat(dismiss.style.width) || 0),
    ).toBeGreaterThanOrEqual(44);
  });

  it('listbox: aria-атрибуты, выбор опции, 44px опции', () => {
    const { container } = render(<ProfilePlannerTab />);
    const trigger = container.querySelector('[data-planner="priority"]') as HTMLButtonElement;
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.value).toBe('none');

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const list = container.querySelector(
      '[data-planner="priority-list"], [role="listbox"][aria-label="Приоритет задачи"]',
    );
    expect(list).not.toBeNull();
    const options = Array.from(container.querySelectorAll('[data-planner="priority-option"]')) as HTMLButtonElement[];
    expect(options.map((o) => o.getAttribute('data-value'))).toEqual(['none', 'low', 'medium', 'high']);
    for (const opt of options) {
      expect(opt.getAttribute('role')).toBe('option');
      expect(parseFloat(opt.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    }
    expect(options[0].getAttribute('aria-selected')).toBe('true');

    fireEvent.click(options[3]);
    expect(trigger.value).toBe('high');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-planner="priority-option"]')).toBeNull();
  });

  it('клавиатура: ArrowDown/End/Home/Enter выбирают, Escape и клик снаружи закрывают', () => {
    const { container } = render(<ProfilePlannerTab />);
    const trigger = container.querySelector('[data-planner="priority"]') as HTMLButtonElement;
    act(() => {
      trigger.focus();
    });

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('[data-planner="priority-option"]')).toHaveLength(4);

    fireEvent.keyDown(container.querySelector('[role="option"]') as HTMLElement, { key: 'End' });
    fireEvent.keyDown(container.querySelector('[role="option"]') as HTMLElement, { key: 'Enter' });
    expect(trigger.value).toBe('high');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    // Escape возвращает фокус на триггер и не меняет значение.
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(container.querySelector('[data-planner="priority-option"]') as HTMLElement, { key: 'Escape' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.value).toBe('high');
    expect(document.activeElement).toBe(trigger);

    // Клик снаружи закрывает список.
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('Home двигает активную опцию к началу списка', () => {
    const { container } = render(<ProfilePlannerTab />);
    const trigger = container.querySelector('[data-planner="repeat"]') as HTMLButtonElement;
    fireEvent.click(trigger);
    const option = container.querySelector('[data-planner="repeat-option"][data-value="custom"]') as HTMLElement;
    fireEvent.focus(option);
    fireEvent.keyDown(option, { key: 'Home' });
    fireEvent.keyDown(container.querySelector('[data-planner="repeat-option"]') as HTMLElement, { key: 'Enter' });
    expect(trigger.value).toBe('none');
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
  });
});

describe('фокус и клавиатура listbox: видимое кольцо и aria-activedescendant', () => {
  it('триггер фокусируем, без inline outline:none; фокус показывает outline/box-shadow', () => {
    const { container } = render(<ProfilePlannerTab />);
    const trigger = container.querySelector('[data-planner="priority"]') as HTMLButtonElement;
    expect(trigger.tabIndex).toBe(0);
    expect(trigger.style.outline).not.toBe('none');
    expect(trigger.style.outline).toBe('');
    act(() => {
      trigger.focus();
    });
    expect(trigger.getAttribute('data-focused')).toBe('true');
    expect(trigger.style.outline).toContain('2px solid');
    expect(trigger.style.boxShadow).not.toBe('');
    fireEvent.blur(trigger);
    expect(trigger.getAttribute('data-focused')).toBeNull();
    expect(trigger.style.outline).toBe('');
  });

  it('aria-activedescendant указывает на активную опцию, roving tabIndex и подсветка', () => {
    const { container } = render(<ProfilePlannerTab />);
    const trigger = container.querySelector('[data-planner="priority"]') as HTMLButtonElement;
    act(() => {
      trigger.focus();
    });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const list = container.querySelector('[role="listbox"][aria-label="Приоритет задачи"]') as HTMLElement;
    expect(list).not.toBeNull();
    const options = Array.from(container.querySelectorAll('[data-planner="priority-option"]')) as HTMLButtonElement[];
    expect(options).toHaveLength(4);
    // Открыли на текущем значении (none) — активна первая опция.
    expect(trigger.getAttribute('aria-activedescendant')).toBe(options[0].id);
    expect(list.getAttribute('aria-activedescendant')).toBe(options[0].id);
    expect(options[0].tabIndex).toBe(0);
    expect(options.slice(1).every((o) => o.tabIndex === -1)).toBe(true);
    expect(options[0].getAttribute('data-active')).toBe('true');

    // Стрелка вниз двигает активную опцию: id меняется, фокус на опции, видна подсветка.
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const after = Array.from(container.querySelectorAll('[data-planner="priority-option"]')) as HTMLButtonElement[];
    expect(trigger.getAttribute('aria-activedescendant')).toBe(after[1].id);
    expect(list.getAttribute('aria-activedescendant')).toBe(after[1].id);
    expect(after[1].tabIndex).toBe(0);
    expect(after[0].tabIndex).toBe(-1);
    expect(after[1].getAttribute('data-active')).toBe('true');
    expect(after[1].getAttribute('data-focused')).toBe('true');
    expect(document.activeElement).toBe(after[1]);
    expect(after[1].style.outline).toContain('2px solid');
    expect(after[1].style.boxShadow).not.toBe('');
  });
});

describe('аппаратная «назад»: список закрывается раньше карточки', () => {
  it('первый back закрывает открытый listbox, второй — карточку задачи', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Задача', date: today }, { id: 't1' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="open"]') as HTMLElement);
    expect(container.querySelector('[data-planner="detail"]')).not.toBeNull();

    const trigger = container.querySelector('[data-planner="detail-priority"]') as HTMLButtonElement;
    fireEvent.click(trigger);
    expect(container.querySelectorAll('[data-planner="detail-priority-option"]')).toHaveLength(4);

    // Escape из фокуса внутри listbox закрывает только список, карточка остаётся.
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(container.querySelectorAll('[data-planner="detail-priority-option"]')).toHaveLength(0);
    expect(container.querySelector('[data-planner="detail"]')).not.toBeNull();

    fireEvent.click(trigger);
    expect(container.querySelectorAll('[data-planner="detail-priority-option"]')).toHaveLength(4);
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(container.querySelectorAll('[data-planner="detail-priority-option"]')).toHaveLength(0);
    expect(container.querySelector('[data-planner="detail"]')).not.toBeNull();

    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(container.querySelector('[data-planner="detail"]')).toBeNull();
  });
});
