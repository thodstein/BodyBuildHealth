/**
 * desktop-onboarding.test.tsx — онбординг-тур: шаги/счётчик/точки, навигация
 * кнопками и клавиатурой, Esc-пропуск, «Готово» на последнем шаге, EN-тексты,
 * spotlight-подсветка целевого элемента и фокус-трап.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { ONBOARDING_STEPS } from '../../core/desktop-onboarding';
import { DesktopOnboarding } from '../desktop/DesktopOnboarding';

function makeTarget(selector: string, rect = { top: 10, left: 20, width: 300, height: 48 }): HTMLElement {
  const el = document.createElement('div');
  el.className = selector.replace(/^\./, '');
  el.getBoundingClientRect = () =>
    ({
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(el);
  return el;
}

function renderTour(props: Partial<React.ComponentProps<typeof DesktopOnboarding>> = {}) {
  const onClose = vi.fn();
  const onDone = vi.fn();
  const view = render(<DesktopOnboarding open onClose={onClose} onDone={onDone} {...props} />);
  return { ...view, onClose, onDone };
}

let created: HTMLElement[] = [];

beforeEach(() => {
  setLocale('ru');
  created = [];
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  for (const el of created) el.remove();
  created = [];
});

describe('DesktopOnboarding', () => {
  it('1. закрытый тур ничего не рендерит', () => {
    const onClose = vi.fn();
    const { container } = render(<DesktopOnboarding open={false} onClose={onClose} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('2. первый шаг: диалог, счётчик, заголовок, точки, кнопки, фокус на карточке', () => {
    const { container } = renderTour();
    const overlay = container.querySelector('.d-onboarding') as HTMLElement;
    expect(overlay.getAttribute('role')).toBe('dialog');
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    expect(overlay.getAttribute('data-step')).toBe(ONBOARDING_STEPS[0].id);

    const card = container.querySelector('.d-onboarding-card') as HTMLElement;
    expect(card).not.toBeNull();
    expect(document.activeElement).toBe(card);
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 1 из 6');
    expect(container.querySelector('.d-onboarding-title')?.textContent).toBe(ONBOARDING_STEPS[0].titleRu);
    expect(container.querySelector('.d-onboarding-text')?.textContent).toBe(ONBOARDING_STEPS[0].textRu);

    const dots = Array.from(container.querySelectorAll('.d-onboarding-dot'));
    expect(dots).toHaveLength(6);
    expect(dots[0].getAttribute('aria-current')).toBe('step');
    expect(dots[0].classList.contains('is-active')).toBe(true);
    expect(dots[1].getAttribute('aria-current')).toBeNull();

    expect((screen.getByRole('button', { name: 'Назад' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Пропустить' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Далее' })).not.toBeNull();
  });

  it('3. spotlight: класс is-onboarding-target и кольцо по getBoundingClientRect, смена шага снимает класс', () => {
    const titlebar = makeTarget('.d-titlebar', { top: 10, left: 20, width: 300, height: 48 });
    const rail = makeTarget('.d-tab-rail', { top: 60, left: 0, width: 900, height: 40 });
    created.push(titlebar, rail);
    const { container } = renderTour();

    expect(titlebar.classList.contains('is-onboarding-target')).toBe(true);
    expect(rail.classList.contains('is-onboarding-target')).toBe(false);
    const spot = container.querySelector('.d-onboarding-spot') as HTMLElement;
    expect(spot).not.toBeNull();
    expect(spot.getAttribute('aria-hidden')).toBe('true');
    expect(spot.style.top).toBe('10px');
    expect(spot.style.left).toBe('20px');
    expect(spot.style.width).toBe('300px');
    expect(spot.style.height).toBe('48px');

    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(titlebar.classList.contains('is-onboarding-target')).toBe(false);
    expect(rail.classList.contains('is-onboarding-target')).toBe(true);
    const nextSpot = container.querySelector('.d-onboarding-spot') as HTMLElement;
    expect(nextSpot.style.top).toBe('60px');
    expect(nextSpot.style.width).toBe('900px');
  });

  it('4. кнопки Назад/Далее: шаг, счётчик, активная точка, Back включается со 2-го шага', () => {
    const { container } = renderTour();
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 2 из 6');
    expect(container.querySelector('.d-onboarding-title')?.textContent).toBe(ONBOARDING_STEPS[1].titleRu);
    const dots = Array.from(container.querySelectorAll('.d-onboarding-dot'));
    expect(dots[1].getAttribute('aria-current')).toBe('step');
    expect(dots[0].getAttribute('aria-current')).toBeNull();
    const back = screen.getByRole('button', { name: 'Назад' }) as HTMLButtonElement;
    expect(back.disabled).toBe(false);

    fireEvent.click(back);
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 1 из 6');
  });

  it('5. клавиатура: →/←/Enter навигация, Esc → skip без onDone', () => {
    const { container, onClose, onDone } = renderTour();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 2 из 6');
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 3 из 6');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 2 из 6');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 1 из 6');

    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledWith('skip');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('6. последний шаг: кнопка Готово → onClose("done") + onDone', () => {
    const { container, onClose, onDone } = renderTour();
    for (let step = 1; step < ONBOARDING_STEPS.length; step += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    }
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 6 из 6');
    const done = screen.getByRole('button', { name: 'Готово' });
    expect(screen.queryByRole('button', { name: 'Далее' })).toBeNull();
    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledWith('done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('7. Enter на документе на последнем шаге завершает тур', () => {
    const { onClose, onDone } = renderTour({ steps: ONBOARDING_STEPS.slice(0, 2) });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledWith('done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('8. шаг без target/отсутствующая цель: кольца нет, классы не ставятся', () => {
    const { container } = renderTour();
    for (let i = 0; i < 4; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    }
    // шаг 5 (split) — target: null
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Шаг 5 из 6');
    expect(container.querySelector('.d-onboarding-spot')).toBeNull();
    // шаг 6 — цель .d-titlebar-add отсутствует в DOM
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(container.querySelector('.d-onboarding-spot')).toBeNull();
  });

  it('9. фокус-трап: Tab/Shift+Tab удерживают фокус в карточке', () => {
    const { container } = renderTour();
    const card = container.querySelector('.d-onboarding-card') as HTMLElement;
    const skip = screen.getByRole('button', { name: 'Пропустить' });
    const next = screen.getByRole('button', { name: 'Далее' });

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(skip);
    fireEvent.keyDown(document, { key: 'Tab' });
    // jsdom не двигает фокус сам — проверяем границу с последней кнопки
    next.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(skip);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(next);

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    try {
      outside.focus();
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(skip);
      expect(card.contains(document.activeElement)).toBe(true);
    } finally {
      outside.remove();
    }
  });

  it('10. EN-локаль: Step N of M, английские тексты и кнопки', () => {
    setLocale('en');
    const { container } = renderTour();
    expect(container.querySelector('.d-onboarding-count')?.textContent).toBe('Step 1 of 6');
    expect(container.querySelector('.d-onboarding-title')?.textContent).toBe(ONBOARDING_STEPS[0].titleEn);
    expect(container.querySelector('.d-onboarding-text')?.textContent).toBe(ONBOARDING_STEPS[0].textEn);
    expect(screen.getByRole('button', { name: 'Back' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Skip' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    for (let i = 2; i < 6; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: 'Done' })).not.toBeNull();
  });

  it('11. закрытие/размонтирование снимает класс цели и возвращает фокус', () => {
    const target = makeTarget('.d-titlebar');
    created.push(target);
    const onClose = vi.fn();
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    try {
      const { rerender, unmount } = render(<DesktopOnboarding open={false} onClose={onClose} />);
      trigger.focus();
      rerender(<DesktopOnboarding open onClose={onClose} />);
      expect(target.classList.contains('is-onboarding-target')).toBe(true);
      rerender(<DesktopOnboarding open={false} onClose={onClose} />);
      expect(target.classList.contains('is-onboarding-target')).toBe(false);
      expect(document.activeElement).toBe(trigger);

      rerender(<DesktopOnboarding open onClose={onClose} />);
      expect(target.classList.contains('is-onboarding-target')).toBe(true);
      unmount();
      expect(target.classList.contains('is-onboarding-target')).toBe(false);
    } finally {
      trigger.remove();
    }
  });
});
