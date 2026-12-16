/**
 * popup-back.test.tsx — Android Back (LIFO-перехватчик) при открытом
 * PopupValueEditor закрывает сам попап, а не вкладку профиля.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { PopupValueEditor } from '../ui';
import { runBackInterceptors } from '../../../../core/native-bridge';

afterEach(() => cleanup());

describe('PopupValueEditor + Android Back', () => {
  it('Back закрывает попап первым перехватчиком', async () => {
    const { container } = render(<PopupValueEditor label="Возраст" value={30} type="number" onChange={() => {}} />);
    fireEvent.click(container.querySelector('.profile-pve-btn') as HTMLElement);
    expect(document.body.querySelector('.pf-pve-overlay')).not.toBeNull();

    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    await waitFor(() => expect(document.body.querySelector('.pf-pve-overlay')).toBeNull());
  });

  it('вне открытого попапа перехватчик не активен', () => {
    render(<PopupValueEditor label="Возраст" value={30} type="number" onChange={() => {}} />);
    expect(runBackInterceptors()).toBe(false);
  });
});
