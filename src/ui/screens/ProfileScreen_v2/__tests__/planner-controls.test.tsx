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
    trigger.focus();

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
