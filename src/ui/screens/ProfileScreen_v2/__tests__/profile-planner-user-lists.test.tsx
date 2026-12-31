/**
 * profile-planner-user-lists.test.tsx — UI своих списков/проектов в планёре:
 * создание, переименование, выбор в фильтре/канбане/карточке, удаление в два
 * шага с переносом задач во «Входящие», все кнопки 44px.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import {
  COACH_USER_LISTS_KEY,
  addCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  readCoachUserLists,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';
import { localIsoDate } from '../../../../core/local-date';

const today = localIsoDate();

beforeEach(() => {
  localStorage.clear();
  writeCoachPlanner(localStorage, emptyCoachPlanner());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('ProfilePlannerTab — пользовательские списки/проекты', () => {
  it('создание списка: появляется в реестре, чипах фильтра и канбане', async () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="lists-toggle"]') as HTMLElement);
    expect(container.querySelector('[data-planner="lists-manager"]')).not.toBeNull();

    const input = container.querySelector('[data-planner="list-new-name"]') as HTMLInputElement;
    // Поля ввода после Athletic Precision — 48px (общий inputBase), тач-минимум 44px соблюдён.
    expect(input.style.minHeight).toBe('48px');
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.change(input, { target: { value: 'Проект Альфа' } });
    fireEvent.click(container.querySelector('[data-planner="list-add"]') as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll('[data-planner="list-row"]').length).toBe(1));
    expect(container.querySelector('[data-planner="lists-status"]')?.textContent).toContain('создан');
    const saved = readCoachUserLists(localStorage).items;
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('Проект Альфа');
    expect(input.value).toBe('');

    // Чип фильтра с названием своего списка.
    const chip = container.querySelector(`[data-planner="list-chip"][data-list="${saved[0].id}"]`) as HTMLButtonElement;
    expect(chip).not.toBeNull();
    expect(chip.textContent).toContain('Проект Альфа');
    expect(chip.style.minHeight).toBe('44px');

    // Канбан: колонка своего списка.
    fireEvent.click(chip);
    fireEvent.click(container.querySelector('[data-planner="view"][data-view="kanban"]') as HTMLElement);
    expect(container.querySelector(`[data-planner="kanban-column"][data-list="${saved[0].id}"]`)).not.toBeNull();
  });

  it('дубль встроенного/своего названия и пустое имя показываются честно', async () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="lists-toggle"]') as HTMLElement);
    const input = container.querySelector('[data-planner="list-new-name"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Работа' } });
    fireEvent.click(container.querySelector('[data-planner="list-add"]') as HTMLElement);
    expect(container.querySelector('[data-planner="lists-status"]')?.textContent).toContain('уже есть');
    fireEvent.change(input, { target: { value: 'Проект' } });
    fireEvent.click(container.querySelector('[data-planner="list-add"]') as HTMLElement);
    await waitFor(() => expect(readCoachUserLists(localStorage).items).toHaveLength(1));
    fireEvent.change(input, { target: { value: 'проект' } });
    fireEvent.click(container.querySelector('[data-planner="list-add"]') as HTMLElement);
    expect(container.querySelector('[data-planner="lists-status"]')?.textContent).toContain('уже есть');
  });

  it('переименование списка сохраняется и обновляет чипы', async () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="lists-toggle"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="list-new-name"]') as HTMLInputElement, {
      target: { value: 'Старое имя' },
    });
    fireEvent.click(container.querySelector('[data-planner="list-add"]') as HTMLElement);
    await waitFor(() => expect(container.querySelectorAll('[data-planner="list-row"]').length).toBe(1));
    const id = readCoachUserLists(localStorage).items[0].id;

    fireEvent.click(container.querySelector('[data-planner="list-rename"]') as HTMLElement);
    const renameInput = container.querySelector('[data-planner="list-rename-input"]') as HTMLInputElement;
    expect(renameInput.value).toBe('Старое имя');
    fireEvent.change(renameInput, { target: { value: 'Новое имя' } });
    fireEvent.click(container.querySelector('[data-planner="list-rename-save"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-planner="lists-status"]')?.textContent).toContain('переименован'),
    );
    expect(readCoachUserLists(localStorage).items[0].name).toBe('Новое имя');
    expect(container.querySelector(`[data-planner="list-chip"][data-list="${id}"]`)?.textContent).toContain(
      'Новое имя',
    );
  });

  it('удаление в два шага: отмена сохраняет, подтверждение переносит задачи во «Входящие»', async () => {
    const listId = 'ul_temp';
    localStorage.setItem(
      COACH_USER_LISTS_KEY,
      JSON.stringify({
        version: 1,
        items: [
          {
            id: listId,
            name: 'Временный',
            createdAt: '2026-12-20T10:00:00.000Z',
            updatedAt: '2026-12-20T10:00:00.000Z',
          },
        ],
      }),
    );
    writeCoachPlanner(
      localStorage,
      addCoachTask(
        readCoachPlanner(localStorage),
        { title: 'Задача временного списка', date: today, list: listId },
        { id: 't_list' },
      ).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="lists-toggle"]') as HTMLElement);
    expect(container.querySelectorAll('[data-planner="list-row"]').length).toBe(1);

    fireEvent.click(container.querySelector('[data-planner="list-delete"]') as HTMLElement);
    expect(container.querySelector('[data-planner="list-delete-confirm"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-planner="list-delete-cancel"]') as HTMLElement);
    expect(readCoachUserLists(localStorage).items).toHaveLength(1);

    fireEvent.click(container.querySelector('[data-planner="list-delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-planner="list-delete-confirm"]') as HTMLElement);
    await waitFor(() => expect(readCoachUserLists(localStorage).items).toHaveLength(0));
    expect(localStorage.getItem(COACH_USER_LISTS_KEY)).toBeTruthy();
    const moved = readCoachPlanner(localStorage).items.find((t) => t.id === 't_list');
    expect(moved?.list).toBe('inbox');
    expect(container.querySelector('[data-planner="lists-status"]')?.textContent).toContain('перенесены во «Входящие»');
    expect(container.querySelector(`[data-planner="list-chip"][data-list="${listId}"]`)).toBeNull();
  });

  it('все кнопки менеджера списков — 44px и без нативных select/checkbox', () => {
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="lists-toggle"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-planner="list-new-name"]') as HTMLInputElement, {
      target: { value: 'Список' },
    });
    fireEvent.click(container.querySelector('[data-planner="list-add"]') as HTMLElement);
    const manager = container.querySelector('[data-planner="lists-manager"]') as HTMLElement;
    expect(manager.querySelector('select')).toBeNull();
    expect(manager.querySelector('input[type="checkbox"]')).toBeNull();
    for (const b of Array.from(manager.querySelectorAll('button'))) {
      expect(parseInt((b as HTMLElement).style.minHeight || '0', 10)).toBeGreaterThanOrEqual(44);
    }
  });
});
