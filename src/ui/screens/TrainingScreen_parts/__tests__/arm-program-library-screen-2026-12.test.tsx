/**
 * arm-program-library-screen-2026-12.test.tsx — wave 21 (P2 #11): отдельный
 * полноэкранный менеджер библиотеки ARM.
 *
 * Контракт:
 *  - dialog role="dialog" aria-modal="true" с заголовком, portal в body;
 *  - фокус при открытии на кнопке закрытия, Escape закрывает, Tab не выходит
 *    из диалога, фокус возвращается на открывший элемент;
 *  - «Выбрать»/«⚡ Выбрать и собрать» вызывают onPick/onPickBuild и закрывают;
 *  - нет raw hex в TSX (дизайн-токены/var).
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ArmProgramLibraryScreen } from '../ArmProgramLibraryScreen';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { ARM_PROGRAM_LIBRARY } from '../../../../engines/arm/arm-program-library';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmProgramLibraryScreen.tsx'), 'utf8');

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ArmProgramLibraryScreen — отдельный экран библиотеки ARM', () => {
  it('открывается как модальный dialog с заголовком и кнопкой закрытия', () => {
    render(<ArmProgramLibraryScreen open onClose={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(screen.getByText(/Библиотека программ ARM/)).toBeTruthy();
    const close = document.querySelector('[data-arm="program-library-screen-close"]') as HTMLButtonElement;
    expect(close).toBeTruthy();
    expect(close.getAttribute('aria-label')).toBe('Закрыть библиотеку программ');
    expect(document.querySelector('[data-arm="program-library"]')).toBeTruthy();
    // focus на кнопке закрытия при открытии
    expect(document.activeElement).toBe(close);
  });

  it('Escape закрывает, Tab остаётся внутри диалога', () => {
    const onClose = vi.fn();
    render(<ArmProgramLibraryScreen open onClose={onClose} />);
    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Tab-трап: на последнем фокусируемом уходит на первый
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => !el.hasAttribute('hidden'));
    expect(focusable.length).toBeGreaterThan(1);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    last.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    first.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('«Выбрать» отдаёт программу и закрывает экран; onPickBuild работает отдельно', () => {
    const entry = ARM_PROGRAM_LIBRARY[0];
    const onPick = vi.fn();
    const onClose = vi.fn();
    const firstRender = render(<ArmProgramLibraryScreen open onClose={onClose} onPick={onPick} />);
    const pickBtns = document.querySelectorAll('[data-arm="program-pick"]');
    expect(pickBtns.length).toBeGreaterThan(0);
    fireEvent.click(pickBtns[0]);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0].id).toBeTruthy();
    expect(onClose).toHaveBeenCalledTimes(1);
    firstRender.unmount();

    const onPickBuild = vi.fn();
    render(<ArmProgramLibraryScreen open onClose={() => {}} onPickBuild={onPickBuild} />);
    const buildBtns = document.querySelectorAll('[data-arm="program-pick-build"]');
    expect(buildBtns.length).toBeGreaterThan(0);
    fireEvent.click(buildBtns[0]);
    expect(onPickBuild).toHaveBeenCalledTimes(1);
    expect(entry).toBeTruthy();
  });

  it('конструктор открывает полноэкранную библиотеку кнопкой, закрытие возвращает к конструктору', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    const head = screen
      .getAllByRole('button', { name: /Библиотека программ/ })
      .find((b) => b.getAttribute('aria-expanded') != null);
    expect(head).toBeTruthy();
    if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
    const expand = document.querySelector('[data-arm="program-library-expand"]') as HTMLButtonElement | null;
    expect(expand, 'кнопка полноэкранной библиотеки').toBeTruthy();
    fireEvent.click(expand!);
    expect(screen.getByRole('dialog').getAttribute('data-arm')).toBe('program-library-screen');
    expect(screen.getByText(/Библиотека программ ARM/)).toBeTruthy();
    fireEvent.click(document.querySelector('[data-arm="program-library-screen-close"]') as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ре-рендер с новым onClose при open=true не переводит фокус на кнопку закрытия', () => {
    const { rerender } = render(<ArmProgramLibraryScreen open onClose={() => {}} />);
    const search = document.querySelector('[data-arm="program-search"]') as HTMLInputElement;
    expect(search).toBeTruthy();
    search.focus();
    expect(document.activeElement).toBe(search);
    rerender(<ArmProgramLibraryScreen open onClose={() => {}} />);
    expect(document.activeElement).toBe(search);
  });

  it('source-guard: portal/focus-trap/android-back, без raw-hex и нативных select/checkbox', () => {
    expect(SRC).toContain('ReactDOM.createPortal');
    expect(SRC).toContain('useAndroidBackHandler(open, closeStable)');
    expect(SRC).toContain('aria-modal="true"');
    expect(SRC).toContain('env(safe-area-inset-bottom)');
    expect(SRC).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/);
    expect(SRC).not.toMatch(/<select\b/);
    expect(SRC).not.toMatch(/type\s*=\s*["']checkbox/);
  });
});
