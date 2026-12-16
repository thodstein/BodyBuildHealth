/**
 * confirm-dialog-dismiss.test.tsx — ConfirmDialog различает выбор пользователя
 * ('confirm' / 'cancel') и закрытие без выбора ('dismiss' — фон / Android back).
 *
 * Раньше и «Отмена», и клик по фону резолвили false: редактор, трактующий
 * false как «Сохранить», сохранял программу и выходил при случайном тапе мимо.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConfirmDialogProvider, useConfirmDialog, type ConfirmChoice } from '../ConfirmDialog';

function Harness({ onResult }: { onResult: (value: ConfirmChoice | boolean) => void }) {
  const { confirm, confirmChoice } = useConfirmDialog();
  return (
    <div>
      <button
        onClick={async () => {
          const result = await confirmChoice({
            title: 'Вопрос',
            message: 'Подтвердить?',
            confirmLabel: 'Да',
            cancelLabel: 'Нет',
          });
          onResult(result);
        }}
      >
        choice
      </button>
      <button
        onClick={async () => {
          const result = await confirm({
            title: 'Вопрос',
            message: 'Подтвердить?',
            confirmLabel: 'Да',
            cancelLabel: 'Нет',
          });
          onResult(result);
        }}
      >
        bool
      </button>
    </div>
  );
}

function renderWithProvider() {
  const onResult = vi.fn<(value: ConfirmChoice | boolean) => void>();
  const utils = render(
    <ConfirmDialogProvider>
      <Harness onResult={onResult} />
    </ConfirmDialogProvider>,
  );
  return { ...utils, onResult };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ConfirmDialogProvider: confirmChoice', () => {
  it('кнопка подтверждения → confirm', async () => {
    const { getByText, onResult } = renderWithProvider();
    fireEvent.click(getByText('choice'));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('confirm'));
  });

  it('кнопка отмены → cancel', async () => {
    const { getByText, onResult } = renderWithProvider();
    fireEvent.click(getByText('choice'));
    fireEvent.click(await screen.findByRole('button', { name: 'Нет' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('cancel'));
  });

  it('клик по фону → dismiss (не cancel)', async () => {
    const { getByText, container, onResult } = renderWithProvider();
    fireEvent.click(getByText('choice'));
    await screen.findByText('Подтвердить?');
    const backdrop = container.querySelector('.train-confirm') as HTMLElement;
    fireEvent.click(backdrop);
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('dismiss'));
  });

  it('повторный вызов при открытом диалоге резолвит прежний промис как dismiss (не виснет)', async () => {
    const { getByText, onResult } = renderWithProvider();
    fireEvent.click(getByText('choice'));
    await screen.findByText('Подтвердить?');
    // Второй confirmChoice поверх открытого: первый ожидающий не должен зависнуть.
    fireEvent.click(getByText('choice'));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('dismiss'));
    fireEvent.click(screen.getByRole('button', { name: 'Да' }));
    await waitFor(() => expect(onResult).toHaveBeenLastCalledWith('confirm'));
  });

  it('boolean confirm: confirm → true, cancel и dismiss → false', async () => {
    const { getByText, container, onResult } = renderWithProvider();

    fireEvent.click(getByText('bool'));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));
    await waitFor(() => expect(onResult).toHaveBeenLastCalledWith(true));

    fireEvent.click(getByText('bool'));
    fireEvent.click(await screen.findByRole('button', { name: 'Нет' }));
    await waitFor(() => expect(onResult).toHaveBeenLastCalledWith(false));

    fireEvent.click(getByText('bool'));
    await screen.findByText('Подтвердить?');
    fireEvent.click(container.querySelector('.train-confirm') as HTMLElement);
    await waitFor(() => expect(onResult).toHaveBeenCalledTimes(3));
    expect(onResult).toHaveBeenLastCalledWith(false);
  });
});

describe('useConfirmDialog без провайдера (fallback window.confirm)', () => {
  it('confirmChoice возвращает confirm/cancel по ответу window.confirm', async () => {
    const spy = vi.spyOn(window, 'confirm').mockReturnValueOnce(true).mockReturnValueOnce(false);
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);

    fireEvent.click(screen.getByText('choice'));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('confirm'));

    fireEvent.click(screen.getByText('choice'));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('cancel'));
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
