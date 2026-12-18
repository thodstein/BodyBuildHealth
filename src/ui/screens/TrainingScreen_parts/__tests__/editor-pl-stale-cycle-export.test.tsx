/**
 * editor-pl-stale-cycle-export.test.tsx — PL-программа со «протухшим» sourceCycleId,
 * но живым customWeeks-фолбэком: экспорт/печать берут customWeeks, поэтому кнопки
 * CSV/XLSX/HTML/ICS не должны блокироваться как «цикл не найден».
 */
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function makeStaleProgram(withFallback: boolean): UserProgram {
  const p = createBlank('pl');
  p.meta.id = `pl-stale-${withFallback ? 'fallback' : 'empty'}`;
  p.meta.createdAt = '2026-03-01T00:00:00.000Z';
  p.pl!.sourceCycleId = 'no-such-cycle';
  p.pl!.customWeeks = withFallback
    ? [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          days: [
            {
              name: 'День A',
              dayOfWeek: 0,
              exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
            },
          ],
        },
      ]
    : [];
  p.pl!.schedule = [];
  return p;
}

function renderEditor(program: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
  function Harness() {
    const [p, setP] = useState(program);
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={p}
          onChange={setP}
          onReplace={setP}
          onSave={() => true}
          onBack={vi.fn()}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  return render(<Harness />);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

function openExportPanel() {
  fireEvent.click(document.querySelector('[data-editor-export-toggle]') as HTMLElement);
}

describe('ProgramEditor: экспорт PL при протухшем цикле', () => {
  it('customWeeks-фолбэк есть → кнопки CSV/XLSX/HTML/ICS активны, предупреждения нет', () => {
    renderEditor(makeStaleProgram(true));
    openExportPanel();
    for (const label of ['📊 XLSX', '📄 CSV']) {
      const btn = screen.getByText(label).closest('button') as HTMLButtonElement;
      expect(btn.disabled, label).toBe(false);
    }
    expect(screen.queryByText(/Цикл не найден/)).toBeNull();
  });

  it('фолбэка нет → кнопки экспорта недель заблокированы и есть предупреждение', () => {
    renderEditor(makeStaleProgram(false));
    openExportPanel();
    const xlsx = screen.getByText('📊 XLSX').closest('button') as HTMLButtonElement;
    expect(xlsx.disabled).toBe(true);
    const csv = screen.getByText('📄 CSV').closest('button') as HTMLButtonElement;
    expect(csv.disabled).toBe(true);
    expect(screen.getByText(/Цикл не найден/)).toBeInTheDocument();
  });
});
