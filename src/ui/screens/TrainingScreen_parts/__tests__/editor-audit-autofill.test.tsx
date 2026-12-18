/**
 * editor-audit-autofill.test.tsx — авто-заполнение не перетирает свежий title/правки
 * из устаревшего замыкания; onAutoFillDone вызывается один раз.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

vi.mock('../auto-fill-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auto-fill-draft')>();
  return {
    ...actual,
    autoFillDraftDispatchAsync: vi.fn(async (ctx: any) => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      if (ctx.program?.meta?.direction === 'pl') {
        // PL-авто-сборка пишет выбранный цикл и синхронизирует meta (weeks/daysPerWeek).
        ctx.update({
          meta: { ...ctx.program.meta, daysPerWeek: 4, weeks: 12 },
          pl: {
            ...ctx.program.pl,
            sourceCycleId: 'mock-pl-cycle',
            schedule: Array.from({ length: 4 }, (_, i) => ({ sessionIdx: i, dayOfWeek: i })),
          },
        });
        return;
      }
      ctx.update({
        bb: {
          ...ctx.program.bb,
          weeks: [
            {
              week: 1,
              phase: 'accumulation',
              deload: false,
              sessions: [
                {
                  id: 'mock-s',
                  name: 'MOCK ДЕНЬ',
                  focus: 'chest',
                  blocks: [],
                },
              ],
            },
          ],
        },
      });
    }),
  };
});

function makeProgram(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-02-01T00:00:00.000Z';
  p.meta.title = 'Моя программа';
  p.bb!.weeks = [];
  return p;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('5. Авто-заполнение: актуальное состояние и onAutoFillDone', () => {
  it('применяет [Черновик] и данные воркера к последнему состоянию, onAutoFillDone один раз', async () => {
    const program = makeProgram('bug5-autofill');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
    let current = program;
    const onAutoFillDone = vi.fn();
    function Harness() {
      const [p, setP] = useState(program);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={p}
            onChange={(next) => {
              current = next;
              setP(next);
            }}
            onReplace={(next) => {
              current = next;
              setP(next);
            }}
            onSave={() => true}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
            autoFillOnMount
            onAutoFillDone={onAutoFillDone}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    await waitFor(() => expect(onAutoFillDone).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(current.meta.title).toBe('[Черновик] Моя программа');
    expect(current.bb?.weeks[0]?.sessions[0]?.name).toBe('MOCK ДЕНЬ');
    expect(onAutoFillDone).toHaveBeenCalledTimes(1);
  });

  it('правка во время ожидания воркера не затирается', async () => {
    const program = makeProgram('bug5-autofill-race');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
    let current = program;
    const onAutoFillDone = vi.fn();
    function Harness() {
      const [p, setP] = useState(program);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={p}
            onChange={(next) => {
              current = next;
              setP(next);
            }}
            onReplace={(next) => {
              current = next;
              setP(next);
            }}
            onSave={() => true}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
            autoFillOnMount
            onAutoFillDone={onAutoFillDone}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    // Даём авто-сборке стартовать (воркер спит 40 мс), затем правим название.
    await new Promise((r) => setTimeout(r, 15));
    const input = screen.getByLabelText('Название программы') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Правка во время сборки' } });
    await waitFor(() => expect(onAutoFillDone).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(current.meta.title).toBe('Правка во время сборки');
    expect(current.bb?.weeks[0]?.sessions[0]?.name).toBe('MOCK ДЕНЬ');
  });

  it('PL: мета-патч авто-сборки (weeks/daysPerWeek цикла) применяется, а не теряется', async () => {
    const program = createBlank('pl');
    program.meta.id = 'bug5-autofill-pl-meta';
    program.meta.weeks = 10;
    program.meta.daysPerWeek = 3;
    program.pl!.sourceCycleId = null;
    program.pl!.customWeeks = [];
    program.pl!.schedule = [];
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
    let current = program;
    const onAutoFillDone = vi.fn();
    function Harness() {
      const [p, setP] = useState(program);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={p}
            onChange={(next) => {
              current = next;
              setP(next);
            }}
            onReplace={(next) => {
              current = next;
              setP(next);
            }}
            onSave={() => true}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
            autoFillOnMount
            onAutoFillDone={onAutoFillDone}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    await waitFor(() => expect(onAutoFillDone).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(current.pl?.sourceCycleId).toBe('mock-pl-cycle');
    expect(current.meta.weeks).toBe(12);
    expect(current.meta.daysPerWeek).toBe(4);
  });
});
