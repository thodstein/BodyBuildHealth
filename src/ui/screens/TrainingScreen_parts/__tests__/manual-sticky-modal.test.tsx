/**
 * manual-sticky-modal.test.tsx — закреплённая шапка ручного планировщика и
 * модальных окон (Библиотека/циклы), плюс поведение TrainingModal.
 *
 * Контракт (Athletic Precision: без плавающих шапок):
 *  1. CSS: .manual-sticky-top и .editor-compactbar в потоке (relative, не sticky).
 *  2. В обеих ветках хаба ручного планировщика (пусто / есть программы) шапка
 *     обёрнута в .manual-sticky-top (историческое имя класса, позиционирование в потоке).
 *  3. Шапка TrainingModal в потоке диалога; Escape,
 *     фон и системная «назад» закрывают окно; фокус не выбивается ререндером.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { TrainingModal } from '../TrainingModal';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { cloneFromLibrary, saveUserProgram } from '../../../../engines/user-program/program-store';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('шапка ручного планировщика в потоке (без плавающих шапок)', () => {
  it('styles.css: .manual-sticky-top и .editor-compactbar не sticky', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const stickyTop = css.match(/\.manual-sticky-top\s*\{([^}]*)\}/);
    expect(stickyTop, 'нет правила .manual-sticky-top').toBeTruthy();
    expect(stickyTop![1]).toMatch(/position:\s*relative/);
    expect(stickyTop![1]).not.toMatch(/position:\s*sticky/);

    const compact = css.match(/\.manual-constructor--editor \.editor-compactbar\s*\{([^}]*)\}/);
    expect(compact, 'нет правила .editor-compactbar').toBeTruthy();
    expect(compact![1]).toMatch(/position:\s*relative/);
    expect(compact![1]).not.toMatch(/position:\s*sticky/);
  });

  it('планировщик: шапка окна выбора конструктора (.training-planning .tp-head) в потоке', () => {
    const src = readFileSync('src/ui/screens/TrainingScreen.tsx', 'utf8');
    const idx = src.indexOf('className="tp-head"');
    expect(idx, 'нет .tp-head в TrainingScreen.tsx').toBeGreaterThan(0);
    const block = src.slice(idx, idx + 600);
    expect(block).not.toMatch(/position:\s*'sticky'/);
    expect(block).toMatch(/position:\s*'relative'/);
  });

  it('пустой хаб: шапка .manual-head внутри .manual-sticky-top', () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const sticky = container.querySelector('.manual-sticky-top');
    expect(sticky).not.toBeNull();
    expect(sticky!.querySelector('.manual-head')).not.toBeNull();
  });

  it('хаб со списком программ: шапка тоже в .manual-sticky-top', () => {
    saveUserProgram(cloneFromLibrary(getAllPrograms()[0]), 'seed');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const sticky = container.querySelector('.manual-sticky-top');
    expect(sticky).not.toBeNull();
    expect(sticky!.querySelector('.manual-head')).not.toBeNull();
  });
});

describe('TrainingModal: шапка в потоке и закрытие', () => {
  it('шапка в потоке диалога (без sticky)', () => {
    render(
      <TrainingModal title="Библиотека" onClose={() => undefined}>
        <div style={{ height: 1200 }}>контент</div>
      </TrainingModal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Библиотека' });
    const head = dialog.querySelector('[data-training-modal-head]') as HTMLElement;
    expect(head).not.toBeNull();
    expect(head.style.position).toBe('relative');
    expect(head.textContent).toContain('Библиотека');
  });

  it('Escape и клик по фону закрывают окно, клик внутри — нет', () => {
    const onClose = vi.fn();
    const { container } = render(
      <TrainingModal title="Циклы" onClose={onClose}>
        <div data-inside>контент</div>
      </TrainingModal>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(screen.getByText('контент'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(container.querySelector('.training-modal-backdrop') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('ререндер родителя с новым onClose не выбивает фокус из полей окна', () => {
    function Host() {
      const [q, setQ] = useState('');
      return (
        <TrainingModal title="Поиск" onClose={() => undefined}>
          <input aria-label="Поиск по шаблонам" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" onClick={() => setQ(q + 'x')}>
            ещё
          </button>
        </TrainingModal>
      );
    }
    render(<Host />);
    const input = screen.getByLabelText('Поиск по шаблонам');
    input.focus();
    fireEvent.change(input, { target: { value: 'жим' } });
    expect(document.activeElement).toBe(input);
  });
});
