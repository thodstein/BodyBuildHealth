/**
 * native-fab-water-fail.test.tsx — вода из FAB при отказе native-очереди.
 *
 * `queueWaterMl` возвращает -1, когда плагин ответил `ok:false` (полный диск/
 * ошибка записи). FAB не имеет права показывать «+250 мл — уйдёт на Главную».
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

vi.mock('../../core/widget-bridge', () => ({
  queueWaterMl: vi.fn(async () => -1),
}));

import { NativeFab } from '../native/NativeFab';
import { toastStore } from '../../core/toast';

describe('NativeFab: отказ очереди воды', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('ok:false (-1) — ошибка, а не «вода добавлена»', async () => {
    const success = vi.spyOn(toastStore, 'success').mockImplementation(() => {});
    const error = vi.spyOn(toastStore, 'error').mockImplementation(() => {});
    const { container } = render(<NativeFab />);

    fireEvent.click(container.querySelector('.native-fab')!);
    fireEvent.click(container.querySelectorAll('.native-fab-mini')[0]);

    await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    expect(success).not.toHaveBeenCalled();
  });
});
