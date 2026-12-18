/**
 * manual-sticky-modal.test.tsx — закреплённая шапка ручного планировщика и
 * модальных окон (Библиотека/циклы), плюс поведение TrainingModal.
 *
 * Контракт:
 *  1. CSS: .manual-sticky-top и .editor-compactbar липкие (sticky + -webkit-sticky).
 *  2. В обеих ветках хаба ручного планировщика (пусто / есть программы) шапка
 *     обёрнута в .manual-sticky-top и остаётся на месте при прокрутке.
 *  3. Шапка TrainingModal закреплена внутри прокручиваемого диалога; Escape,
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

describe('закреплённая шапка ручного планировщика', () => {
  it('styles.css: .manual-sticky-top и .editor-compactbar липкие', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const stickyTop = css.match(/\.manual-sticky-top\s*\{([^}]*)\}/);
    expect(stickyTop, 'нет правила .manual-sticky-top').toBeTruthy();
    expect(stickyTop![1]).toMatch(/position:\s*-webkit-sticky/);
    expect(stickyTop![1]).toMatch(/position:\s*sticky/);
    expect(stickyTop![1]).toMatch(/top:\s*0/);

    const compact = css.match(/\.manual-constructor--editor \.editor-compactbar\s*\{([^}]*)\}/);
    expect(compact, 'нет правила .editor-compactbar').toBeTruthy();
    expect(compact![1]).toMatch(/position:\s*-webkit-sticky/);
    expect(compact![1]).toMatch(/position:\s*sticky/);
  });

  it('планировщик: шапка окна выбора конструктора (.training-planning .tp-head) липкая', () => {
    const src = readFileSync('src/ui/screens/TrainingScreen.tsx', 'utf8');
    const idx = src.indexOf('className="tp-head"');
    expect(idx, 'нет .tp-head в TrainingScreen.tsx').toBeGreaterThan(0);
    const block = src.slice(idx, idx + 600);
    expect(block).toMatch(/position:\s*'sticky'/);
    expect(block).toMatch(/top:\s*0/);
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

describe('TrainingModal: липкая шапка и закрытие', () => {
  it('шапка закреплена внутри диалога и не уезжает со скроллом', () => {
    render(
      <TrainingModal title="Библиотека" onClose={() => undefined}>
        <div style={{ height: 1200 }}>контент</div>
      </TrainingModal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Библиотека' });
    const head = dialog.querySelector('[data-training-modal-head]') as HTMLElement;
    expect(head).not.toBeNull();
    expect(head.style.position).toBe('sticky');
    expect(head.style.top).toBe('0px');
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
