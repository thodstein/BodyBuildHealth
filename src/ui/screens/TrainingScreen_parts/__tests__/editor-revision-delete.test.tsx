/**
 * editor-revision-delete.test.tsx — удаление ревизии в редакторе:
 *  - revisions синхронизируются с хранилищем (`updated.meta.revisions`);
 *  - удаление ревизии на сохранённой программе не даёт ложного dirty;
 *  - другие несохранённые правки сохраняются и остаются dirty;
 *  - удаление уже изменённой ревизии → тост и состояние не портится.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function makeBBProgram(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Программа с ревизиями';
  p.meta.weeks = 1;
  p.meta.daysPerWeek = 1;
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: `${id}-s1`,
          name: 'День 1',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: [
            {
              id: `${id}-b1`,
              type: 'compound',
              exerciseName: 'Жим лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [{ reps: 8, rir: 2, weight: 60, restSec: 120 }],
            },
          ],
        },
      ],
    },
  ];
  return p;
}

function openWeeksStep(program: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
}

function renderEditor(initial: UserProgram, opts: { onDirtyChange?: (d: boolean) => void } = {}) {
  let current = initial;
  function Harness() {
    const [program, setProgram] = useState(initial);
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={(next) => {
            current = next;
            setProgram(next);
          }}
          onReplace={(next) => {
            current = next;
            setProgram(next);
          }}
          onSave={() => true}
          onBack={() => undefined}
          mode="standard"
          onMode={() => undefined}
          onDirtyChange={opts.onDirtyChange}
        />
      </ConfirmDialogProvider>
    );
  }
  const utils = render(<Harness />);
  return { ...utils, getProgram: () => current };
}

async function openRevisionsHistory() {
  fireEvent.click(screen.getByRole('button', { name: /🔧 Инструменты/ }));
  await screen.findAllByText('📜 История правок');
  return screen.getAllByTitle('Удалить запись');
}

function dirtyText(): string {
  return document.querySelector('.editor-compactbar__state-text')?.textContent ?? '';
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

describe('ProgramEditor: удаление ревизии', () => {
  it('на сохранённой программе revisions = хранилище и нет ложного dirty', async () => {
    const base = makeBBProgram('rev-del-clean');
    base.meta.revisions = [
      { ts: '2026-01-01T00:00:00.000Z', note: 'rev1' },
      { ts: '2026-01-02T00:00:00.000Z', note: 'rev2' },
    ];
    saveUserProgram(base, 'seed');
    const stored = loadUserPrograms().find((p) => p.meta.id === 'rev-del-clean')!;
    // Хранилище: rev1, rev2, seed.
    expect(stored.meta.revisions?.map((r) => r.note)).toEqual(['rev1', 'rev2', 'seed']);

    openWeeksStep(stored);
    const dirtyCalls: boolean[] = [];
    const { getProgram, unmount } = renderEditor(stored, { onDirtyChange: (d) => dirtyCalls.push(d) });
    await waitFor(() => expect(dirtyText()).toBe('сохранено'));
    dirtyCalls.length = 0;

    const delButtons = await openRevisionsHistory();
    fireEvent.click(delButtons[0]);

    await waitFor(() =>
      expect(
        loadUserPrograms()
          .find((p) => p.meta.id === 'rev-del-clean')
          ?.meta.revisions?.map((r) => r.note),
      ).toEqual(['rev1', 'rev2']),
    );
    const storedAfter = loadUserPrograms().find((p) => p.meta.id === 'rev-del-clean')!;
    await waitFor(() => expect(getProgram().meta.revisions).toEqual(storedAfter.meta.revisions));
    expect(getProgram().meta.revisions?.map((r) => r.note)).toEqual(['rev1', 'rev2']);
    expect(dirtyText()).toBe('сохранено');
    expect(dirtyCalls.at(-1)).toBe(false);
    unmount();
  });

  it('другие несохранённые правки сохраняются и остаются dirty', async () => {
    const base = makeBBProgram('rev-del-dirty');
    base.meta.revisions = [
      { ts: '2026-01-01T00:00:00.000Z', note: 'rev1' },
      { ts: '2026-01-02T00:00:00.000Z', note: 'rev2' },
    ];
    saveUserProgram(base, 'seed');
    const stored = loadUserPrograms().find((p) => p.meta.id === 'rev-del-dirty')!;

    openWeeksStep(stored);
    const { getProgram, unmount } = renderEditor(stored);
    fireEvent.click(screen.getByLabelText('Заметка недели 1'));
    const textarea = document.querySelector('textarea[placeholder^="Заметка к неделе"]') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    fireEvent.change(textarea, { target: { value: 'Несохранённая заметка' } });
    await waitFor(() => expect(dirtyText()).toBe('не сохранено'));

    const delButtons = await openRevisionsHistory();
    fireEvent.click(delButtons[0]);

    await waitFor(() =>
      expect(
        loadUserPrograms()
          .find((p) => p.meta.id === 'rev-del-dirty')
          ?.meta.revisions?.map((r) => r.note),
      ).toEqual(['rev1', 'rev2']),
    );
    const storedAfter = loadUserPrograms().find((p) => p.meta.id === 'rev-del-dirty')!;
    await waitFor(() => expect(getProgram().meta.revisions).toEqual(storedAfter.meta.revisions));
    expect(getProgram().bb?.weeks[0].note).toBe('Несохранённая заметка');
    expect(dirtyText()).toBe('не сохранено');
    unmount();
  });

  it('удаление ревизии — ровно один шаг undo; Ctrl+Z восстанавливает ревизию, dirty честный', async () => {
    const base = makeBBProgram('rev-del-undo');
    base.meta.revisions = [
      { ts: '2026-01-01T00:00:00.000Z', note: 'rev1' },
      { ts: '2026-01-02T00:00:00.000Z', note: 'rev2' },
    ];
    saveUserProgram(base, 'seed');
    const stored = loadUserPrograms().find((p) => p.meta.id === 'rev-del-undo')!;
    expect(stored.meta.revisions?.map((r) => r.note)).toEqual(['rev1', 'rev2', 'seed']);

    openWeeksStep(stored);
    const { getProgram, unmount } = renderEditor(stored);
    await waitFor(() => expect(dirtyText()).toBe('сохранено'));
    const histKey = 'he_editor_history:rev-del-undo';
    const readPast = () =>
      (JSON.parse(localStorage.getItem(histKey) || '{"past":[],"future":[]}') as { past: string[] }).past;
    expect(readPast()).toHaveLength(0);

    const delButtons = await openRevisionsHistory();
    fireEvent.click(delButtons[0]);

    await waitFor(() => expect(getProgram().meta.revisions?.map((r) => r.note)).toEqual(['rev1', 'rev2']));
    // Ровно один снапшот «до» (без дубля от второго слоя undo-хука).
    expect(readPast()).toHaveLength(1);
    expect(dirtyText()).toBe('сохранено');

    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    await waitFor(() => expect(getProgram().meta.revisions?.map((r) => r.note)).toEqual(['rev1', 'rev2', 'seed']));
    expect(readPast()).toHaveLength(0);
    // В хранилище ревизия удалена — после undo редактор честно «не сохранено».
    await waitFor(() => expect(dirtyText()).toBe('не сохранено'));
    unmount();
  });

  it('удаление уже изменённой ревизии — тост и без порчи состояния', async () => {
    const program = makeBBProgram('rev-del-stale');
    program.meta.revisions = [
      { ts: '2026-01-01T00:00:00.000Z', note: 'revA' },
      { ts: '2026-01-02T00:00:00.000Z', note: 'revB' },
    ];
    // В хранилище та же программа, но вместо revB уже другая ревизия.
    const storedRaw = {
      ...program,
      meta: {
        ...program.meta,
        revisions: [
          { ts: '2026-01-01T00:00:00.000Z', note: 'revA' },
          { ts: '2026-01-03T00:00:00.000Z', note: 'revC' },
        ],
      },
    };
    localStorage.setItem('he_user_programs', JSON.stringify([storedRaw]));

    openWeeksStep(program);
    const { getProgram, unmount } = renderEditor(program);
    const delButtons = await openRevisionsHistory();
    // Сверху — последняя in-memory ревизия revB (её в хранилище уже нет).
    fireEvent.click(delButtons[0]);

    expect(await screen.findByText(/Не удалось удалить ревизию/)).toBeInTheDocument();
    expect(getProgram().meta.revisions?.map((r) => r.note)).toEqual(['revA', 'revB']);
    expect(
      (loadUserPrograms().find((p) => p.meta.id === 'rev-del-stale')?.meta.revisions ?? []).map((r) => r.note),
    ).toEqual(['revA', 'revC']);
    expect(dirtyText()).toBe('сохранено');
    unmount();
  });
});
