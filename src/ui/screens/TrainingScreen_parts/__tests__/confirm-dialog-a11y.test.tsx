/**
 * confirm-dialog-a11y.test.tsx — семантика/фокус/Escape ConfirmDialog.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConfirmDialogProvider, useConfirmDialog, type ConfirmChoice } from '../ConfirmDialog';

function Harness({ onResult, danger }: { onResult: (v: ConfirmChoice) => void; danger?: boolean }) {
  const { confirmChoice } = useConfirmDialog();
  return (
    <button
      type="button"
      onClick={async () => {
        const result = await confirmChoice({
          title: 'Удалить?',
          message: 'Точно удалить?',
          confirmLabel: 'Удалить',
          cancelLabel: 'Отмена',
          danger,
        });
        onResult(result);
      }}
    >
      open
    </button>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ConfirmDialog: a11y и клавиатура', () => {
  it('role=dialog, aria-modal, labelledby/describedby, danger-фокус на Отмене, Tab остаётся внутри', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmDialogProvider>
        <Harness onResult={onResult} danger />
      </ConfirmDialogProvider>,
    );
    const trigger = screen.getByRole('button', { name: 'open' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toMatch(/Удалить/);
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toMatch(/Точно удалить/);

    const cancel = screen.getByRole('button', { name: 'Отмена' });
    const confirm = screen.getByRole('button', { name: 'Удалить' });
    expect(document.activeElement).toBe(cancel);

    // Tab с последней кнопки возвращается на первую; Shift+Tab с первой — на последнюю.
    confirm.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', bubbles: true });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true, bubbles: true });
    expect(document.activeElement).toBe(confirm);
  });

  it('Escape закрывает как dismiss и возвращает фокус на триггер', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmDialogProvider>
        <Harness onResult={onResult} danger />
      </ConfirmDialogProvider>,
    );
    const trigger = screen.getByRole('button', { name: 'open' });
    trigger.focus();
    fireEvent.click(trigger);
    await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('dismiss'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('не-danger: фокус на подтверждающей кнопке (как раньше)', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmDialogProvider>
        <Harness onResult={onResult} />
      </ConfirmDialogProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    await screen.findByRole('dialog');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Удалить' }));
  });
});
