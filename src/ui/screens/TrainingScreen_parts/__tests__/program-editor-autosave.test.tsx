/**
 * program-editor-autosave.test.tsx — регрессы редактора программы:
 *  - автосохранение не перевзводится, если родитель передаёт новый onSave на каждый рендер;
 *  - safeBack: «Выйти» — без сохранения, «Сохранить» — сохранить и выйти,
 *    закрытие диалога фоном (dismiss) — остаёмся в редакторе и ничего не сохраняем.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function makeProgram(): UserProgram {
  const program = createBlank('bb');
  program.meta.id = 'editor-autosave-test';
  program.meta.title = 'Исходная программа';
  return program;
}

function openParamsStep(program: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
}

/** onSave — новая функция на каждый рендер (как в ProgramManagerPanel после правки). */
function EditorHarness({
  initial,
  saveSpy,
  onBack,
}: {
  initial: UserProgram;
  saveSpy: (note?: string) => boolean;
  onBack: () => void;
}) {
  const [program, setProgram] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <ProgramEditor
        program={program}
        onChange={setProgram}
        onSave={(note) => saveSpy(note)}
        onBack={onBack}
        mode="standard"
        onMode={() => undefined}
      />
    </ConfirmDialogProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('ProgramEditor: автосохранение', () => {
  it('срабатывает через интервал, даже если onSave меняется на каждом рендере', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const program = makeProgram();
    openParamsStep(program);
    const saveSpy = vi.fn((_note?: string) => true);
    const onBack = vi.fn();
    render(<EditorHarness initial={program} saveSpy={saveSpy} onBack={onBack} />);

    const input = screen.getByLabelText('Название программы');

    act(() => {
      fireEvent.change(input, { target: { value: 'Правка 1' } });
    });
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    act(() => {
      fireEvent.change(input, { target: { value: 'Правка 2' } });
    });
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    act(() => {
      fireEvent.change(input, { target: { value: 'Правка 3' } });
    });
    expect(saveSpy).not.toHaveBeenCalled();

    // 30 секунд с момента монтирования: непрерывные правки не должны были перевзвести интервал.
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    // Автосохранение не добавляет заметку-ревизию («Автосохранение» вытесняло ручные).
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saveSpy.mock.calls[0][0]).toBeUndefined();
  });
});

describe('ProgramEditor: safeBack', () => {
  async function renderDirty(onSaveResult = true) {
    const program = makeProgram();
    openParamsStep(program);
    const onSave = vi.fn((_note?: string) => onSaveResult);
    const onBack = vi.fn();
    render(
      <ConfirmDialogProvider>
        <DirtyHarness program={program} onSave={onSave} onBack={onBack} />
      </ConfirmDialogProvider>,
    );
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Изменённая программа' } });
    await screen.findByText('не сохранено');
    fireEvent.click(screen.getByLabelText('К списку'));
    await screen.findByText(/Несохранённые изменения/);
    return { onSave, onBack };
  }

  it('правка + мгновенный «←» до дебаунса isDirty — диалог показывается, изменения не теряются', async () => {
    const program = makeProgram();
    openParamsStep(program);
    const onSave = vi.fn(() => true);
    const onBack = vi.fn();
    render(
      <ConfirmDialogProvider>
        <DirtyHarness program={program} onSave={onSave} onBack={onBack} />
      </ConfirmDialogProvider>,
    );
    fireEvent.change(screen.getByLabelText('Название программы'), { target: { value: 'Быстрая правка' } });
    // НЕ ждём индикатор «не сохранено» (он дебаунсится 300 мс): клик сразу после правки.
    fireEvent.click(screen.getByLabelText('К списку'));
    await screen.findByText(/Несохранённые изменения/);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('«Выйти без сохранения» — выходит без сохранения', async () => {
    const { onSave, onBack } = await renderDirty();
    fireEvent.click(screen.getByRole('button', { name: 'Выйти без сохранения' }));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('«Сохранить и выйти» — сохраняет и выходит', async () => {
    const { onSave, onBack } = await renderDirty();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить и выйти/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toBe('Ручная правка');
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
  });

  it('dismiss (клик по фону) — остаёмся в редакторе, не сохраняем и не выходим', async () => {
    const { onSave, onBack } = await renderDirty();
    fireEvent.click(document.querySelector('.train-confirm') as HTMLElement);
    await waitFor(() => expect(screen.queryByText(/Несохранённые изменения/)).toBeNull());
    expect(onSave).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('«Сохранить и выйти» при ошибке записи — диалог остаётся с ошибкой, не выходит', async () => {
    const { onSave, onBack } = await renderDirty(false);
    const saveBtn = screen.getByRole('button', { name: /Сохранить и выйти/ });
    saveBtn.focus();
    fireEvent.click(saveBtn);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onBack).not.toHaveBeenCalled();
    // Диалог не закрывается при ошибке: ошибка видна внутри (role=alert), фокус на кнопке.
    expect(screen.getByText(/Несохранённые изменения/)).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toMatch(/Не сохранено/);
    expect(document.activeElement).toBe(saveBtn);
  });
});

function DirtyHarness({
  program,
  onSave,
  onBack,
}: {
  program: UserProgram;
  onSave: (note?: string) => boolean;
  onBack: () => void;
}) {
  const [current, setCurrent] = useState(program);
  return (
    <ProgramEditor
      program={current}
      onChange={setCurrent}
      onSave={(note) => onSave(note)}
      onBack={onBack}
      mode="standard"
      onMode={() => undefined}
    />
  );
}
