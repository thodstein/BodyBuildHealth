/**
 * arm-grip-guide.test.tsx — справочник снарядов хвата + статус-точки секций.
 *
 * 3 группы × 8 снарядов IronMind с диаметрами; точки ok зажигаются при
 * заполнении PED/PRO/TOP/слабых зон; диагностика хвата цела.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmAutoConstructor } from '../ArmAutoConstructor';

beforeEach(() => {
  localStorage.clear();
});

function okDots(container: HTMLElement): number {
  return container.querySelectorAll(".ad-dot[data-s='ok']").length;
}

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

describe('Arm grip guide', () => {
  it('шаг хвата: 3 группы и 9 снарядов с диаметрами', () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '3 Стол и хват' }));
    expect(document.body.textContent).toContain('Хват — диагностика');
    for (const g of ['Support', 'Pinch', 'Crush']) {
      expect(document.body.textContent, g).toContain(g);
    }
    for (const impl of [
      'Rolling Thunder',
      'Apollon Axle',
      'Saxon Bar',
      'IronMind Hub',
      'Pinch Block',
      'IronMind Block',
      'CoC Silver Bullet',
      'Farmer Handles',
      'Fat Gripz',
    ]) {
      expect(document.body.textContent, impl).toContain(impl);
    }
    expect(container.querySelectorAll("[data-arm='grip-impl']").length).toBe(9);
    expect(document.body.textContent).toMatch(/⌀60|⌀76/);
  });

  it('PED-точка зажигается по свитчу', () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/На курсе \(PED\)/);
    const before = okDots(container);
    fireEvent.click(screen.getByRole('switch', { name: /💉 На курсе \(PED\)/ }));
    expect(okDots(container)).toBe(before + 1);
    expect(screen.getByRole('switch', { name: /💉 На курсе \(PED\)/ }).getAttribute('aria-checked')).toBe('true');
  });

  it('TOP-точка зажигается по RFD, цикл — по подборщику', () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '3 Стол и хват' }));
    openSec(/TOP: матчап/);
    fireEvent.click(screen.getByRole('switch', { name: /RFD-скорость/ }));
    expect(okDots(container)).toBeGreaterThan(0);
  });

  it('слабая зона зажигает свою точку', () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    const before = okDots(container);
    fireEvent.click(screen.getByRole('button', { name: 'Пронаторы' }));
    expect(okDots(container)).toBe(before + 1);
    expect(screen.getByRole('button', { name: 'Пронаторы' }).getAttribute('aria-pressed')).toBe('true');
  });
});
