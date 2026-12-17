/**
 * manual-wave6-ui-fixes.test.tsx — UI-находки волны 6 (ручной планировщик):
 *  - ARM-программа в редакторе имеет лейбл «АРМ» и валидный цвет направления
 *    в compact bar/topbar (раньше DIR_COLOR/DIR_LABEL не содержали arm →
 *    inline-стили получали undefined).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('ARM-программа в ProgramEditor', () => {
  it('compact bar показывает «АРМ» и корректный цвет направления без undefined в inline-стилях', () => {
    const program = createBlank('arm');
    program.meta.id = 'arm-editor-dir';
    program.meta.title = 'Арм программа';
    program.meta.createdAt = '2026-01-01T00:00:00.000Z';
    const { container } = render(
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={vi.fn()}
          onReplace={vi.fn()}
          onSave={() => true}
          onBack={vi.fn()}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>,
    );
    const dirBadge = container.querySelector('.editor-compactbar__dir') as HTMLElement | null;
    expect(dirBadge).toBeTruthy();
    expect(dirBadge!.textContent).toContain('АРМ');
    expect(dirBadge!.getAttribute('style') ?? '').not.toContain('undefined');
    expect(dirBadge!.style.color).toMatch(/rgb\(|#/);
    expect(dirBadge!.style.background).toBeTruthy();
    expect(dirBadge!.style.border).toContain('1px solid');

    const topbar = container.querySelector('.editor-topbar-shell') as HTMLElement | null;
    expect(topbar).toBeTruthy();
    expect(topbar!.getAttribute('style') ?? '').not.toContain('undefined');
    expect(topbar!.style.borderLeft).toContain('3px solid');
  });
});
