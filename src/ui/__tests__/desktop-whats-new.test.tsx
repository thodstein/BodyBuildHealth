/**
 * desktop-whats-new.test.tsx — панель «Что нового»: версия, список изменений,
 * RU/EN, закрытие по кнопке/Esc/подложке, фокус-трап и возврат фокуса.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { WHATS_NEW_ITEMS, WHATS_NEW_VERSION } from '../../core/desktop-whats-new';
import { DesktopWhatsNew } from '../desktop/DesktopWhatsNew';

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

function renderWhatsNew(props: Partial<React.ComponentProps<typeof DesktopWhatsNew>> = {}) {
  const onClose = vi.fn();
  const view = render(<DesktopWhatsNew open onClose={onClose} {...props} />);
  return { ...view, onClose };
}

describe('DesktopWhatsNew', () => {
  it('1. закрытая панель ничего не рендерит', () => {
    const onClose = vi.fn();
    const { container } = render(<DesktopWhatsNew open={false} onClose={onClose} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('2. открытая: заголовок с версией, список изменений, фокус на «Понятно»', () => {
    const { container } = renderWhatsNew();
    const overlay = container.querySelector('.d-whatsnew') as HTMLElement;
    expect(overlay).not.toBeNull();
    const card = container.querySelector('.d-whatsnew-card') as HTMLElement;
    expect(card.getAttribute('role')).toBe('dialog');
    expect(card.getAttribute('aria-modal')).toBe('true');
    expect(card.getAttribute('aria-labelledby')).toBe('d-whatsnew-title');
    expect(container.querySelector('#d-whatsnew-title')?.textContent).toBe(`Что нового в версии ${WHATS_NEW_VERSION}`);
    expect(container.querySelector('.d-whatsnew-version')?.textContent).toBe(`v${WHATS_NEW_VERSION}`);

    const items = Array.from(container.querySelectorAll('.d-whatsnew-list li')).map((el) => el.textContent);
    expect(items).toEqual(WHATS_NEW_ITEMS.map((item) => item.textRu));

    const button = screen.getByRole('button', { name: 'Понятно' });
    expect(document.activeElement).toBe(button);
  });

  it('3. версия и список переопределяются через props', () => {
    const items = [
      { id: 'a', textRu: 'Пункт А', textEn: 'Item A' },
      { id: 'b', textRu: 'Пункт Б', textEn: 'Item B' },
    ];
    const { container } = renderWhatsNew({ version: '3.2', items });
    expect(container.querySelector('.d-whatsnew-title')?.textContent).toBe('Что нового в версии 3.2');
    expect(container.querySelector('.d-whatsnew-version')?.textContent).toBe('v3.2');
    expect(Array.from(container.querySelectorAll('.d-whatsnew-list li')).map((el) => el.textContent)).toEqual([
      'Пункт А',
      'Пункт Б',
    ]);
  });

  it('4. кнопка «Понятно» вызывает onClose', () => {
    const { onClose } = renderWhatsNew();
    fireEvent.click(screen.getByRole('button', { name: 'Понятно' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('5. Esc закрывает; после размонтирования слушатель снят', () => {
    const { onClose, unmount } = renderWhatsNew();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('6. клик по подложке закрывает, клик внутри карточки — нет', () => {
    const { container, onClose } = renderWhatsNew();
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(container.querySelector('.d-whatsnew') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('7. фокус-трап удерживает фокус в карточке и возвращает его после закрытия', () => {
    const onClose = vi.fn();
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    try {
      const { rerender, container } = render(<DesktopWhatsNew open={false} onClose={onClose} />);
      trigger.focus();
      rerender(<DesktopWhatsNew open onClose={onClose} />);
      const button = screen.getByRole('button', { name: 'Понятно' });
      expect(document.activeElement).toBe(button);

      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(button);
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(button);

      const outside = document.createElement('button');
      document.body.appendChild(outside);
      try {
        outside.focus();
        fireEvent.keyDown(document, { key: 'Tab' });
        expect(document.activeElement).toBe(button);
      } finally {
        outside.remove();
      }

      expect(container.querySelector('.d-whatsnew-card')?.contains(document.activeElement)).toBe(true);
      rerender(<DesktopWhatsNew open={false} onClose={onClose} />);
      expect(document.activeElement).toBe(trigger);
    } finally {
      trigger.remove();
    }
  });

  it('8. EN-локаль: английский заголовок, пункты и кнопка', () => {
    setLocale('en');
    const { container } = renderWhatsNew();
    expect(container.querySelector('.d-whatsnew-title')?.textContent).toBe(
      `What's new in version ${WHATS_NEW_VERSION}`,
    );
    const items = Array.from(container.querySelectorAll('.d-whatsnew-list li')).map((el) => el.textContent);
    expect(items).toEqual(WHATS_NEW_ITEMS.map((item) => item.textEn));
    expect(screen.getByRole('button', { name: 'Got it' })).not.toBeNull();
  });
});
