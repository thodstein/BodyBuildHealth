/**
 * profile-pve-focus-w22c.test.tsx — W22-C: PopupValueEditor как модальный
 * диалог — начальный фокус (включая select-списки без строки поиска),
 * Tab-ловушка, возврат фокуса на триггер, нижний safe-area на web/TG;
 * DiaryModalShell — --tg-safe-top/--tg-safe-bottom в mobile-шапке/карточке.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { PopupValueEditor } from '../ui';
import { DiaryModalShell } from '../diary-modals';
import { runBackInterceptors } from '../../../../core/native-bridge';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.style.overflow = '';
});

const openSelect = (count: number) => {
  const options = Array.from({ length: count }, (_, i) => ({ id: `o${i}`, label: `Опция ${i}` }));
  const utils = render(
    <PopupValueEditor label="Выбор" value="o0" type="select" options={options} onChange={() => {}} />,
  );
  const trigger = utils.container.querySelector('.profile-pve-btn') as HTMLElement;
  trigger.focus();
  fireEvent.click(trigger);
  const overlay = document.body.querySelector('.pf-pve-overlay') as HTMLElement;
  const sheet = overlay.querySelector('.pf-pve-sheet') as HTMLElement;
  return { ...utils, trigger, overlay, sheet };
};

const focusablesOf = (root: HTMLElement): HTMLElement[] =>
  Array.from(
    root.querySelectorAll<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.getAttribute('aria-hidden') !== 'true' && !el.hasAttribute('disabled'));

describe('PopupValueEditor — focus trap / initial focus / return focus', () => {
  it('select без строки поиска (≤5 опций): начальный фокус на выбранной опции', async () => {
    const { overlay } = openSelect(3);
    expect(overlay.querySelector('.pf-pve-search')).toBeNull();
    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;
      expect(active?.classList.contains('pf-pve-opt')).toBe(true);
      expect(active?.getAttribute('data-sel')).toBe('true');
    });
  });

  it('select с поиском (>5 опций): начальный фокус на строке поиска', async () => {
    const { overlay } = openSelect(6);
    const search = overlay.querySelector('.pf-pve-search') as HTMLElement;
    expect(search).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(search));
  });

  it('числовой режим: фокус на input, Tab замыкается по кругу и не выходит из листа', async () => {
    const { container } = render(<PopupValueEditor label="Возраст" value={30} type="number" onChange={() => {}} />);
    const trigger = container.querySelector('.profile-pve-btn') as HTMLElement;
    trigger.focus();
    fireEvent.click(trigger);
    const overlay = document.body.querySelector('.pf-pve-overlay') as HTMLElement;
    const sheet = overlay.querySelector('.pf-pve-sheet') as HTMLElement;
    const numberInput = sheet.querySelector('input[type="number"]') as HTMLElement;
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));

    const focusables = focusablesOf(sheet);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    expect(first).toBeTruthy();
    expect(last).toBeTruthy();
    expect(focusables).toContain(numberInput);

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    // Фокус на самом листе (tabIndex=-1): Tab → первый, Shift+Tab → последний.
    sheet.focus();
    fireEvent.keyDown(sheet, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    sheet.focus();
    fireEvent.keyDown(sheet, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('Escape, выбор опции и Android Back возвращают фокус на триггер', async () => {
    // Escape
    let view = openSelect(3);
    await waitFor(() => expect(view.sheet.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.body.querySelector('.pf-pve-overlay')).toBeNull();
    expect(document.activeElement).toBe(view.trigger);
    view.unmount();

    // Клик по опции
    view = openSelect(3);
    await waitFor(() => expect(view.sheet.contains(document.activeElement)).toBe(true));
    fireEvent.click(document.body.querySelector('.pf-pve-opt') as HTMLElement);
    expect(document.body.querySelector('.pf-pve-overlay')).toBeNull();
    expect(document.activeElement).toBe(view.trigger);
    view.unmount();

    // Аппаратная «назад» (LIFO перехватчик)
    view = openSelect(3);
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    await waitFor(() => expect(document.body.querySelector('.pf-pve-overlay')).toBeNull());
    expect(document.activeElement).toBe(view.trigger);
  });

  it('нижний safe-area листа учитывает env() и Telegram-переменную на web/TG', () => {
    const { sheet } = openSelect(3);
    const style = sheet.getAttribute('style') ?? '';
    expect(style).toContain('padding-bottom');
    expect(style).toContain('env(safe-area-inset-bottom');
    expect(style).toContain('var(--tg-safe-bottom, 0px)');
    expect(style).toMatch(/max\(/);
    expect(sheet.getAttribute('tabindex')).toBe('-1');
  });
});

describe('DiaryModalShell — mobile safe-area с Telegram-переменными', () => {
  it('шапка учитывает --tg-safe-top, карточка — --tg-safe-bottom рядом с env/app', () => {
    const { container, unmount } = render(
      <DiaryModalShell open onClose={() => {}} title="Тест" icon={<span>i</span>} color="#a78bfa" onSubmit={() => {}}>
        x
      </DiaryModalShell>,
    );
    const css = container.querySelector('style')?.textContent ?? '';
    expect(css).toMatch(/\.dm-head \{[^}]*padding-top:[^}]*var\(--app-safe-top, 0px\)[^}]*var\(--tg-safe-top, 0px\)/);
    expect(css).toMatch(/\.dm-head \{[^}]*padding-top:[^}]*env\(safe-area-inset-top, 0px\)/);
    expect(css).toMatch(
      /\.dm-card \{[^}]*padding-bottom:[^}]*env\(safe-area-inset-bottom, 0px\)[^}]*var\(--tg-safe-bottom, 0px\)/,
    );
    unmount();
    document.body.style.overflow = '';
  });
});
