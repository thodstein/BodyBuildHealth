/**
 * native-app-lock.test.tsx — A-21: NativeAppLock вынесен из App.tsx на
 * v2-токены/Lumen Ledger kit (без inline-стилей, hex и эмодзи), работает в
 * dark / light / amoled, сохраняет прежние пропсы и поведение биометрии.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, screen, waitFor } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('../../../core/native-bridge', () => ({
  authenticateWithBiometrics: authMock,
}));

import { NativeAppLock } from '../NativeAppLock';

const root = () => document.documentElement;

afterEach(() => {
  cleanup();
  authMock.mockReset();
  root().classList.remove('app-native');
  root().removeAttribute('data-apk-theme');
});

describe('NativeAppLock (A-21)', () => {
  it('dark / light / amoled: alertdialog на v2-классах, без inline/hex/эмодзи', () => {
    for (const theme of ['', 'light', 'amoled'] as const) {
      root().classList.add('app-native');
      if (theme) root().setAttribute('data-apk-theme', theme);
      else root().removeAttribute('data-apk-theme');

      const { container, unmount } = render(<NativeAppLock onUnlocked={() => {}} />);
      const dialog = screen.getByRole('alertdialog', { name: 'Приложение заблокировано' });
      expect(dialog.className).toContain('native-app-lock');
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(container.querySelector('.native-app-lock__card')).not.toBeNull();
      expect(container.querySelectorAll('[style]').length, theme || 'dark').toBe(0);
      expect(container.innerHTML, theme || 'dark').not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(container.textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u);
      // Иконки — из kit (shield в шапке + scan в кнопке).
      expect(container.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
      expect(container.querySelector('[data-lx-icon="shield"]')).not.toBeNull();
      expect(container.textContent).toContain('Health Engine заблокирован');
      expect(screen.getByRole('button', { name: /Разблокировать/ })).toBeTruthy();
      unmount();
    }
  });

  it('успешная разблокировка: биометрия → onUnlocked', async () => {
    authMock.mockResolvedValue(true);
    const onUnlocked = vi.fn();
    render(<NativeAppLock onUnlocked={onUnlocked} />);
    fireEvent.click(screen.getByRole('button', { name: /Разблокировать/ }));
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
    expect(authMock).toHaveBeenCalledWith('Разблокировка Health Engine');
  });

  it('отказ и ошибка: честное сообщение, onUnlocked не вызывается', async () => {
    authMock.mockResolvedValue(false);
    const onUnlocked = vi.fn();
    render(<NativeAppLock onUnlocked={onUnlocked} />);
    fireEvent.click(screen.getByRole('button', { name: /Разблокировать/ }));
    await screen.findByText('Не распознано — попробуйте ещё раз');
    expect(onUnlocked).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Разблокировать/ })).toBeTruthy();

    authMock.mockRejectedValueOnce(new Error('cancelled'));
    fireEvent.click(screen.getByRole('button', { name: /Разблокировать/ }));
    await waitFor(() => expect(authMock).toHaveBeenCalledTimes(2));
    expect(onUnlocked).not.toHaveBeenCalled();
  });

  it('исходник и CSS: 0 inline/hex/эмодзи, токены v2 (--bg/--surface-1/--accent/--ink)', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/native/NativeAppLock.tsx'), 'utf8');
    expect(src).not.toMatch(/style=/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(src).toContain("from '../kit'");
    expect(src).toMatch(/export const NativeAppLock: React\.FC<NativeAppLockProps>/);

    const css = fs.readFileSync(path.join(process.cwd(), 'src/styles-native-pro.css'), 'utf8');
    const start = css.indexOf('html.app-native .native-app-lock {');
    expect(start).toBeGreaterThan(-1);
    const end = css.indexOf('/* Ландшафт', start);
    expect(end).toBeGreaterThan(start);
    const block = css.slice(start, end);
    const rule = (name: string) => {
      const i = block.indexOf(`html.app-native .native-app-lock${name} {`);
      expect(i, name).toBeGreaterThan(-1);
      return block.slice(i, block.indexOf('}', i));
    };
    expect(rule('')).toContain('background: var(--bg)');
    expect(rule('')).toContain('color: var(--ink)');
    const card = rule('__card');
    expect(card).toContain('background: var(--surface-1)');
    expect(card).toContain('color: var(--ink)');
    expect(rule('__icon')).toContain('color: var(--accent)');
    expect(rule('__btn')).toContain('width: 100%');
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
