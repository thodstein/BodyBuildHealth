/**
 * desktop-shortcuts-dialog.test.tsx — диалог «Горячие клавиши» Windows-оболочки:
 * группы навигации/приложения, строки клавиш, закрытие по Esc/подложке/кнопке,
 * фокус на кнопке закрытия и удержание фокуса, EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DESKTOP_SHORTCUTS } from '../../core/desktop-shortcuts';
import { setLocale } from '../../data/interactions-labels';
import { DesktopShortcutsDialog } from '../desktop/DesktopShortcutsDialog';

function renderDialog(open = true) {
  const onClose = vi.fn();
  const view = render(<DesktopShortcutsDialog open={open} onClose={onClose} />);
  return { ...view, onClose };
}

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopShortcutsDialog', () => {
  it('1. закрытый диалог возвращает null и не слушает Esc', () => {
    const { container, onClose } = renderDialog(false);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('2. открытый диалог: заголовок, группы, все строки с клавишами, фокус на закрытии', () => {
    const { container } = renderDialog(true);
    const dialog = screen.getByRole('dialog');
    expect(dialog.classList.contains('d-dialog')).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('d-shortcuts-title');
    expect(screen.getByRole('heading', { level: 2, name: 'Горячие клавиши' })).not.toBeNull();
    expect(container.querySelector('#d-shortcuts-title')?.textContent).toBe('Горячие клавиши');

    const groupTitles = Array.from(container.querySelectorAll('.d-shortcut-group-title')).map((el) => el.textContent);
    expect(groupTitles).toEqual(['Навигация', 'Приложение']);

    const rows = Array.from(container.querySelectorAll('.d-shortcut-row')).map((row) => ({
      label: row.querySelector('.d-shortcut-label')?.textContent,
      keys: row.querySelector('.d-shortcut-keys')?.textContent,
    }));
    expect(rows.length).toBe(DESKTOP_SHORTCUTS.length);
    expect(rows).toContainEqual({ label: 'Палитра команд', keys: 'Ctrl+K' });
    expect(rows).toContainEqual({ label: 'Главная', keys: 'Ctrl+1' });
    expect(rows).toContainEqual({ label: 'Назад', keys: 'Alt+←' });
    expect(rows).toContainEqual({ label: 'Вперёд', keys: 'Alt+→' });
    expect(rows).toContainEqual({ label: 'Свернуть/развернуть навигацию', keys: 'Ctrl+B' });
    expect(rows).toContainEqual({ label: 'Горячие клавиши', keys: 'F1' });

    const navGroup = container.querySelectorAll('.d-shortcut-group')[0];
    expect(navGroup.querySelectorAll('.d-shortcut-row').length).toBe(
      DESKTOP_SHORTCUTS.filter((shortcut) => shortcut.group === 'navigation').length,
    );
    const foot = container.querySelector('.d-dialog-foot') as HTMLElement;
    expect(foot.textContent).toContain('Esc');
    expect(foot.textContent).toContain('закрыть');

    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    expect(closeBtn.classList.contains('d-dialog-close')).toBe(true);
    expect(document.activeElement).toBe(closeBtn);
  });

  it('3. кнопка закрытия вызывает onClose', () => {
    const { onClose } = renderDialog(true);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('4. Escape на document закрывает диалог', () => {
    const { onClose } = renderDialog(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('5. клик по подложке закрывает, клик внутри карточки — нет', () => {
    const { container, onClose } = renderDialog(true);
    const overlay = container.querySelector('.d-dialog-overlay') as HTMLElement;
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(overlay);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('6. Tab/Shift+Tab удерживают фокус внутри диалога', () => {
    renderDialog(true);
    const closeBtn = screen.getByRole('button', { name: 'Закрыть' });
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(closeBtn);

    const outside = document.createElement('button');
    outside.textContent = 'outside';
    document.body.appendChild(outside);
    try {
      outside.focus();
      expect(document.activeElement).toBe(outside);
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(closeBtn);
    } finally {
      outside.remove();
    }
  });

  it('7. после закрытия/размонтирования слушатель Esc снимается', () => {
    const { unmount, onClose } = renderDialog(true);
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('8. EN-локаль: английские заголовок, группы, подписи и футер', () => {
    setLocale('en');
    const { container } = renderDialog(true);
    expect(screen.getByRole('heading', { level: 2, name: 'Keyboard shortcuts' })).not.toBeNull();
    const groupTitles = Array.from(container.querySelectorAll('.d-shortcut-group-title')).map((el) => el.textContent);
    expect(groupTitles).toEqual(['Navigation', 'App']);
    expect(screen.getByText('Command palette')).not.toBeNull();
    expect(screen.getByText('Toggle navigation sidebar')).not.toBeNull();
    expect(screen.getByText('Back')).not.toBeNull();
    expect(screen.getByText('Forward')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).not.toBeNull();
    const foot = container.querySelector('.d-dialog-foot') as HTMLElement;
    expect(foot.textContent).toContain('Esc');
    expect(foot.textContent).toContain('close');
  });
});
