/**
 * editor-audit-replace.test.tsx — загрузка из библиотеки/цикла: подтверждение при
 * несохранённых правках, сброс showTableView, работа undo после замены.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function makeBB(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-03-01T00:00:00.000Z';
  p.meta.title = 'ББ программа';
  p.meta.weeks = 4;
  p.meta.daysPerWeek = 1;
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [{ id: `${id}-s1`, name: 'День 1', focus: 'chest', blocks: [] }],
    },
  ];
  return p;
}

function renderEditor(initial: UserProgram) {
  let current = initial;
  let setExternal: ((p: UserProgram) => void) | null = null;
  function Harness() {
    const [program, setProgram] = useState(initial);
    setExternal = setProgram;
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
        />
      </ConfirmDialogProvider>
    );
  }
  render(<Harness />);
  return {
    getProgram: () => current,
    setProgram: (p: UserProgram) => {
      current = p;
      setExternal?.(p);
    },
  };
}

async function openLibraryAndPickPL() {
  fireEvent.click(screen.getByLabelText('Ещё действия'));
  const loadButtons = screen.getAllByRole('button', { name: /Загрузить/ });
  fireEvent.click(loadButtons[0]);
  const dialog = await screen.findByRole('dialog', { name: /Библиотека/ });
  fireEvent.click(within(dialog).getByRole('button', { name: /ПЛ Циклы/ }));
  const rows = dialog.querySelectorAll('.lib-row');
  expect(rows.length).toBeGreaterThan(0);
  fireEvent.click(rows[0] as HTMLElement);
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

describe('4. Загрузка другой программы', () => {
  it('чистая программа: Таблица → загрузка ПЛ-цикла сбрасывает showTableView, недели видны', async () => {
    const program = makeBB('bug4-clean');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
    const { getProgram } = renderEditor(program);
    const tableBtn = screen.getByTitle('Показать таблицу плана');
    fireEvent.click(tableBtn);
    expect(screen.getByTitle('Переключить в редактор')).toBeInTheDocument();

    await openLibraryAndPickPL();
    await waitFor(() => expect(getProgram().meta.direction).toBe('pl'));
    expect(getProgram().pl?.sourceCycleId).toBeTruthy();
    // showTableView сброшен → после перехода на «Недели» рендерится ПЛ-редактор,
    // а не таблица (иначе недели были бы скрыты).
    fireEvent.click(screen.getByRole('button', { name: /🗓 Недели/ }));
    expect(screen.queryByTitle('Переключить в редактор')).toBeNull();
    expect(await screen.findByText(/Проф\. ПЛ-цикл|Свой ПЛ-цикл|ПЛ-программа/i)).toBeInTheDocument();
  });

  it('несохранённые правки: confirm; отмена ничего не меняет, подтверждение — заменяет; undo возвращает', async () => {
    const program = makeBB('bug4-dirty');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
    const { getProgram } = renderEditor(program);
    fireEvent.change(screen.getByLabelText('Название программы'), {
      target: { value: 'Несохранённое имя' },
    });

    await openLibraryAndPickPL();
    expect(await screen.findByText(/Загрузить другую программу/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Загрузить другую программу/)).toBeNull());
    expect(getProgram().meta.direction).toBe('bb');
    expect(getProgram().meta.title).toBe('Несохранённое имя');

    // Повторно выбираем ПЛ-цикл и подтверждаем.
    const dialog = screen.getByRole('dialog', { name: /Библиотека/ });
    const rows = dialog.querySelectorAll('.lib-row');
    fireEvent.click(rows[0] as HTMLElement);
    await screen.findByText(/Загрузить другую программу/);
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }));
    await waitFor(() => expect(getProgram().meta.direction).toBe('pl'));

    // Undo после замены возвращает прошлую ББ-программу.
    fireEvent.click(screen.getByLabelText('Отменить последнее изменение'));
    await waitFor(() => expect(getProgram().meta.direction).toBe('bb'));
    expect(getProgram().meta.title).toBe('Несохранённое имя');
  });
});
