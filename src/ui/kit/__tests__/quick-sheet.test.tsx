/**
 * quick-sheet.test.tsx — контракт kit/QuickSheet (волна UI-W1).
 *
 * Проверяет: рендер поверх GlassSheet (dialog с заголовком, портал в body),
 * секцию действий (data-quick, подписи, подсказки) и секцию переходов
 * (data-quick-link, chevronRight), клики по onSelect, Escape/кнопку закрытия/
 * подложку → onClose, отсутствие разметки в закрытом состоянии.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickSheet, type QuickSheetItem } from '../QuickSheet';

afterEach(cleanup);

function makeItems() {
  const calls: string[] = [];
  const actions: QuickSheetItem[] = [
    {
      id: 'meal',
      icon: 'bowl',
      label: 'Приём пищи',
      hint: 'Дневник → добавить еду',
      onSelect: () => calls.push('meal'),
    },
    {
      id: 'water',
      icon: 'droplet',
      label: 'Вода +250 мл',
      hint: 'Сразу в дневник воды',
      onSelect: () => calls.push('water'),
    },
    {
      id: 'workout',
      icon: 'dumbbell',
      label: 'Тренировка',
      onSelect: () => calls.push('workout'),
    },
  ];
  const links: QuickSheetItem[] = [
    { id: 'calendar', icon: 'calendar', label: 'Календарь', onSelect: () => calls.push('calendar') },
    { id: 'profile', icon: 'user', label: 'Профиль', onSelect: () => calls.push('profile') },
  ];
  return { calls, actions, links };
}

function renderSheet(open = true) {
  const onClose = vi.fn();
  const items = makeItems();
  const view = render(
    <QuickSheet
      open={open}
      onClose={onClose}
      title="Быстрое действие"
      actionsTitle="Действия"
      linksTitle="Переходы"
      actions={items.actions}
      links={items.links}
      closeLabel="Закрыть"
      testId="lx-quick-test"
    />,
  );
  return { onClose, ...items, view };
}

describe('QuickSheet — разметка', () => {
  it('закрыт — ничего не рендерит', () => {
    const { view } = renderSheet(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(view.container.innerHTML).toBe('');
  });

  it('открыт: портал, dialog с заголовком, действия и переходы с data-хуками', () => {
    const { view } = renderSheet(true);
    const dialog = screen.getByRole('dialog', { name: 'Быстрое действие' });
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.contains(dialog)).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('data-testid')).toBe('lx-quick-test');
    expect(dialog.className).toContain('lx-sheet');
    expect(dialog.className).toContain('lx-qsheet');

    // Заголовки секций.
    const h3 = Array.from(dialog.querySelectorAll('h3.lx-qsheet__section-title')).map((n) => n.textContent);
    expect(h3).toEqual(['Действия', 'Переходы']);

    const actionsGroup = screen.getByRole('group', { name: 'Действия' });
    expect(actionsGroup.className).toContain('lx-qsheet__grid');
    const actionButtons = actionsGroup.querySelectorAll<HTMLButtonElement>('button.lx-qsheet__action[data-quick]');
    expect(actionButtons).toHaveLength(3);
    expect(Array.from(actionButtons).map((b) => b.getAttribute('data-quick'))).toEqual(['meal', 'water', 'workout']);
    expect(actionButtons[0].getAttribute('type')).toBe('button');
    expect(actionButtons[0].querySelector('.lx-qsheet__action-icon [data-lx-icon="bowl"]')).not.toBeNull();
    expect(actionButtons[0].querySelector('.lx-qsheet__action-label')?.textContent).toBe('Приём пищи');
    expect(actionButtons[0].querySelector('.lx-qsheet__action-hint')?.textContent).toBe('Дневник → добавить еду');
    // Без hint подсказка не рендерится.
    expect(actionButtons[2].querySelector('.lx-qsheet__action-hint')).toBeNull();

    const linksGroup = screen.getByRole('group', { name: 'Переходы' });
    expect(linksGroup.className).toContain('lx-qsheet__links');
    const linkButtons = linksGroup.querySelectorAll<HTMLButtonElement>('button.lx-qsheet__link[data-quick-link]');
    expect(linkButtons).toHaveLength(2);
    expect(Array.from(linkButtons).map((b) => b.getAttribute('data-quick-link'))).toEqual(['calendar', 'profile']);
    expect(linkButtons[0].querySelector('.lx-qsheet__link-label')?.textContent).toBe('Календарь');
    expect(linkButtons[0].querySelector('[data-lx-icon="calendar"]')).not.toBeNull();
    expect(linkButtons[0].querySelector('[data-lx-icon="chevronRight"]')).not.toBeNull();
  });
});

describe('QuickSheet — клики и закрытие', () => {
  it('клик по действию и по ссылке вызывает onSelect своего пункта', () => {
    const { calls } = renderSheet(true);
    fireEvent.click(document.querySelector('[data-quick="water"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-quick="meal"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-quick-link="profile"]') as HTMLElement);
    expect(calls).toEqual(['water', 'meal', 'profile']);
  });

  it('Escape, кнопка закрытия и подложка вызывают onClose', () => {
    const { onClose } = renderSheet(true);
    const dialog = screen.getByRole('dialog', { name: 'Быстрое действие' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    const backdrop = document.querySelector('[data-lx-sheet-backdrop]') as HTMLElement;
    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('пустые списки: пустых заголовков секций нет', () => {
    render(
      <QuickSheet
        open
        onClose={() => {}}
        title="Лист"
        actionsTitle="Действия"
        linksTitle="Переходы"
        actions={[]}
        links={[]}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Лист' })).toBeTruthy();
    expect(document.querySelectorAll('.lx-qsheet__section-title')).toHaveLength(0);
    expect(screen.queryAllByRole('group')).toHaveLength(0);
  });

  it('открытие переводит фокус на кнопку закрытия (поведение GlassSheet)', async () => {
    renderSheet(true);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    await waitFor(() => {
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Закрыть');
    });
  });
});
