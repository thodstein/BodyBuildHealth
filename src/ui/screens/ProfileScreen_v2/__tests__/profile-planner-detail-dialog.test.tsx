/**
 * profile-planner-detail-dialog.test.tsx — карточка задачи как доступный
 * модальный диалог: role=dialog/aria-modal, перевод и возврат фокуса,
 * ловушка Tab, блокировка скролла body, Escape и Android Back (LIFO поверх
 * listbox и других слоёв).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, render, fireEvent, cleanup } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate } from '../../../../core/local-date';
import { runBackInterceptors } from '../../../../core/native-bridge';
import { addCoachTask, emptyCoachPlanner, writeCoachPlanner } from '../../../../engines/coach/coach-planner.engine';

const today = localIsoDate();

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
});
