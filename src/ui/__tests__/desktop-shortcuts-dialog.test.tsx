/**
 * desktop-shortcuts-dialog.test.tsx — диалог «Горячие клавиши» (F1) Windows-оболочки:
 * группы навигация/вкладки/вид/система/команды палитры, строки с эффективными
 * клавишами из keybindings (override без reload), новые команды из реестра,
 * закрытие по Esc/подложке/кнопке, фокус на закрытии, фокус-трап, возврат
 * фокуса, EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DESKTOP_COMMAND_REGISTRY } from '../../core/desktop-command-palette';
import { REBINDABLE_KEYBINDINGS, saveKeybindings } from '../../core/desktop-keybindings';
import { DESKTOP_SHORTCUTS } from '../../core/desktop-shortcuts';
import { setLocale } from '../../data/interactions-labels';
import { DesktopShortcutsDialog } from '../desktop/DesktopShortcutsDialog';

function renderDialog(open = true) {
  const onClose = vi.fn();
  const view = render(<DesktopShortcutsDialog open={open} onClose={onClose} />);
  return { ...view, onClose };
}

function readRows(container: HTMLElement) {
  return Array.from(container.querySelectorAll('.d-shortcut-row')).map((row) => ({
    label: row.querySelector('.d-shortcut-label')?.textContent,
    keys: row.querySelector('.d-shortcut-keys')?.textContent,
  }));
}

const FIXED_SHORTCUT_IDS = ['back', 'forward', 'toggle-sidebar'];
const PALETTE_COMMAND_IDS = ['action:onboarding', 'action:whats-new', 'action:workspace-save', 'action:ui-scale-reset'];
const EXPECTED_ROW_COUNT =
  REBINDABLE_KEYBINDINGS.length +
  DESKTOP_SHORTCUTS.filter((shortcut) => FIXED_SHORTCUT_IDS.includes(shortcut.id)).length +
  PALETTE_COMMAND_IDS.length;

beforeEach(() => {
  setLocale('ru');
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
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
    expect(groupTitles).toEqual(['Навигация', 'Вкладки', 'Вид', 'Система', 'Команды палитры']);

    const rows = readRows(container);
    expect(rows.length).toBe(EXPECTED_ROW_COUNT);
    expect(rows.length).toBeGreaterThanOrEqual(15);
    expect(rows).toContainEqual({ label: 'Палитра команд', keys: 'Ctrl+K' });
    expect(rows).toContainEqual({ label: 'Главная', keys: 'Ctrl+1' });
    expect(rows).toContainEqual({ label: 'Назад', keys: 'Alt+←' });
    expect(rows).toContainEqual({ label: 'Вперёд', keys: 'Alt+→' });
    expect(rows).toContainEqual({ label: 'Свернуть/развернуть навигацию', keys: 'Ctrl+B' });
    expect(rows).toContainEqual({ label: 'Горячие клавиши', keys: 'F1' });
    expect(rows).toContainEqual({ label: 'Быстрый ввод', keys: 'Ctrl+Shift+N' });
    expect(rows).toContainEqual({ label: 'Обучение', keys: 'Ctrl+K' });
    expect(rows).toContainEqual({ label: 'Что нового', keys: 'Ctrl+K' });

    const groups = Array.from(container.querySelectorAll('.d-shortcut-group'));
    const navGroup = groups[0];
    expect(navGroup.querySelectorAll('.d-shortcut-row').length).toBe(
      REBINDABLE_KEYBINDINGS.filter((def) => def.group === 'navigation').length + 2,
    );
    const tabsGroup = groups[1];
    expect(tabsGroup.querySelectorAll('.d-shortcut-row').length).toBe(
      REBINDABLE_KEYBINDINGS.filter((def) => def.group === 'tabs').length,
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

  it('7. после закрытия/размонтирования слушатель Esc снимается, фокус возвращается на источник', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'trigger';
    document.body.appendChild(trigger);
    trigger.focus();
    const { unmount, onClose } = renderDialog(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Закрыть' }));
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('7b. закрытие через rerender open=false возвращает фокус на элемент-источник', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'trigger';
    document.body.appendChild(trigger);
    trigger.focus();
    const onClose = vi.fn();
    const view = render(<DesktopShortcutsDialog open onClose={onClose} />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Закрыть' }));
    view.rerender(<DesktopShortcutsDialog open={false} onClose={onClose} />);
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('8. EN-локаль: английские заголовок, группы, подписи, новые команды и футер', () => {
    setLocale('en');
    const { container } = renderDialog(true);
    expect(screen.getByRole('heading', { level: 2, name: 'Keyboard shortcuts' })).not.toBeNull();
    const groupTitles = Array.from(container.querySelectorAll('.d-shortcut-group-title')).map((el) => el.textContent);
    expect(groupTitles).toEqual(['Navigation', 'Tabs', 'View', 'System', 'Palette commands']);
    expect(screen.getByText('Command palette')).not.toBeNull();
    expect(screen.getByText('Toggle navigation sidebar')).not.toBeNull();
    expect(screen.getByText('Quick capture')).not.toBeNull();
    expect(screen.getByText('Back')).not.toBeNull();
    expect(screen.getByText('Forward')).not.toBeNull();
    expect(screen.getByText('Onboarding')).not.toBeNull();
    expect(screen.getByText("What's new")).not.toBeNull();
    const rows = readRows(container);
    expect(rows).toContainEqual({ label: 'Quick capture', keys: 'Ctrl+Shift+N' });
    expect(rows).toContainEqual({ label: 'Keyboard shortcuts', keys: 'F1' });
    expect(screen.getByRole('button', { name: 'Close' })).not.toBeNull();
    const foot = container.querySelector('.d-dialog-foot') as HTMLElement;
    expect(foot.textContent).toContain('Esc');
    expect(foot.textContent).toContain('close');
  });

  it('9. override из keybindings показывается в F1 без reload и заменяет дефолт', () => {
    saveKeybindings({ palette: 'Alt+K', 'quick-add': 'Alt+Q', 'hub-1': 'Ctrl+Shift+1' });
    const { container } = renderDialog(true);
    const rows = readRows(container);
    expect(rows).toContainEqual({ label: 'Палитра команд', keys: 'Alt+K' });
    expect(rows).toContainEqual({ label: 'Быстрый ввод', keys: 'Alt+Q' });
    expect(rows).toContainEqual({ label: 'Главная', keys: 'Ctrl+Shift+1' });
    expect(rows).not.toContainEqual({ label: 'Палитра команд', keys: 'Ctrl+K' });
    expect(rows).not.toContainEqual({ label: 'Главная', keys: 'Ctrl+1' });
    // Команды палитры показывают действующую клавишу открытия палитры.
    expect(rows).toContainEqual({ label: 'Обучение', keys: 'Alt+K' });
    expect(rows).toContainEqual({ label: 'Что нового', keys: 'Alt+K' });
    // Фиксированные сочетания не меняются.
    expect(rows).toContainEqual({ label: 'Назад', keys: 'Alt+←' });
    expect(rows).toContainEqual({ label: 'Свернуть/развернуть навигацию', keys: 'Ctrl+B' });
  });

  it('10. новые команды реестра (quick-capture, onboarding, whats-new, workspace, ui-scale) попадают в список', () => {
    const { container } = renderDialog(true);
    const rows = readRows(container);
    const labels = rows.map((row) => row.label);
    for (const commandId of ['action:quick-capture', ...PALETTE_COMMAND_IDS]) {
      const command = DESKTOP_COMMAND_REGISTRY.flatMap((group) => group.commands).find((item) => item.id === commandId);
      expect(command).toBeTruthy();
    }
    expect(labels).toContain('Быстрый ввод');
    expect(labels).toContain('Обучение');
    expect(labels).toContain('Что нового');
    expect(labels).toContain('Сохранить раскладку');
    expect(labels).toContain('Сбросить масштаб');
    expect(rows.every((row) => typeof row.keys === 'string' && row.keys.length > 0)).toBe(true);
  });
});
