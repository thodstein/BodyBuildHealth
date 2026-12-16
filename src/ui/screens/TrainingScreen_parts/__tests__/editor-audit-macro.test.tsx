/**
 * editor-audit-macro.test.tsx — «Годовой план» → ПЛ-цикл применяется целиком
 * (direction pl, sourceCycleId, meta.weeks из блока), не откатывается stale updateMeta.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import { LMS_CYCLES } from '../../../../data/lms-cycles/lms-cycle-index';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

vi.mock('../../SRCBBScreen_parts/MacrocyclePanel', () => ({
  MacrocyclePanel: ({ onApplyCycle }: { onApplyCycle: (id: string, weeks: number) => void }) => (
    <button type="button" onClick={() => onApplyCycle('cycle-01', 10)}>
      mock-apply-cycle
    </button>
  ),
}));

function makePL(id: string): UserProgram {
  const p = createBlank('pl');
  p.meta.id = id;
  p.meta.createdAt = '2026-04-01T00:00:00.000Z';
  p.meta.title = 'ПЛ база';
  p.meta.weeks = 8;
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

describe('3. Годовой план → ПЛ-цикл', () => {
  it('загружает цикл и выставляет недели одним переходом', async () => {
    expect(LMS_CYCLES.some((c) => c.meta.id === 'cycle-01')).toBe(true);
    const program = makePL('bug3-macro');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
    let current = program;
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
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByLabelText('Ещё действия'));
    fireEvent.click(screen.getByRole('button', { name: /Годовой план/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'mock-apply-cycle' }));
    await waitFor(() => expect(current.meta.direction).toBe('pl'));
    expect(current.pl?.sourceCycleId).toBe('cycle-01');
    expect(current.meta.weeks).toBe(10);
  });
});
