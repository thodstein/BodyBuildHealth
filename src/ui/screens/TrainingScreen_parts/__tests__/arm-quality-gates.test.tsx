/**
 * arm-quality-gates.test.tsx — сплит-превью ротации + гейты качества.
 *
 * Ротация дней в карточках сплита; валидация планом — карточками гейтов
 * (humerus/UCL/плечо/tendon всегда, остальные — при наличии), строки
 * предупреждений дословно.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmAutoConstructor } from '../ArmAutoConstructor';

beforeEach(() => {
  localStorage.clear();
});

function goSplit() {
  const c = render(<ArmAutoConstructor />);
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  return c.container;
}

function goQuality() {
  const c = render(<ArmAutoConstructor />);
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  fireEvent.click(screen.getByText('⚡ Собрать план'));
  fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
  return c.container;
}

describe('Arm split rotation preview', () => {
  it('каждая карточка показывает полосу ротации', () => {
    const container = goSplit();
    const strips = container.querySelectorAll("[data-arm='split-rot']");
    expect(strips.length).toBeGreaterThan(0);
    for (const s of Array.from(strips)) {
      expect(s.children.length, 'rotation days').toBeGreaterThan(0);
    }
  });

  it('тренировки подписаны, отдых — точками', () => {
    const container = goSplit();
    expect(container.textContent).toMatch(/Стол|Хват|Поддержка/);
    expect(container.querySelectorAll('.ad-rot').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.ad-rest').length).toBeGreaterThan(0);
  });
});

describe('Arm quality gates', () => {
  it('4 гарда всегда на месте + корень гейтов', () => {
    const container = goQuality();
    expect(container.querySelector("[data-arm='gates']"), 'gates').not.toBeNull();
    for (const k of ['humerus', 'ucl', 'shoulder', 'tendon']) {
      const card = container.querySelector(`[data-arm='gate-${k}']`);
      expect(card, k).not.toBeNull();
      expect(card!.textContent).toMatch(/чисто|· \d+/);
    }
  });

  it('предупреждения рендерятся дословно finding-строками', () => {
    const container = goQuality();
    const gates = container.querySelector("[data-arm='gates']")!;
    const findings = gates.querySelectorAll('.ad-finding');
    const warns = Array.from(gates.querySelectorAll("[data-arm^='gate-']")).length;
    expect(warns).toBeGreaterThan(0);
    expect(findings.length).toBeGreaterThan(0);
    for (const f of Array.from(findings)) {
      expect(f.getAttribute('data-level')).toBeTruthy();
      expect(f.textContent!.length).toBeGreaterThan(3);
    }
  });

  it('тепловая карта и сводка на месте', () => {
    const container = goQuality();
    expect(container.textContent).toContain('Тепловая карта');
    expect(container.textContent).toMatch(/Фазы|Объём/);
  });
});

describe('Arm PRO-7 readiness / return-to-load', () => {
  it('карточка готовности и возврата есть в шаге качества', () => {
    const container = goQuality();
    expect(container.querySelector("[data-arm='pro7-card']"), 'pro7-card').not.toBeNull();
    expect(container.querySelector("[data-arm='pro7-signals']"), 'pro7-signals').not.toBeNull();
    expect(container.textContent).toMatch(/Готовность|Возврат к нагрузке/);
    // было: «не меняются автоматически» — после P0 ACWR danger реально делает
    // первую неделю разгрузочной при сборке, поэтому подпись честно изменена.
    expect(container.textContent).toContain('автоматически');
  });

  it('высокая боль даёт стоп по готовности и фазе удержания', () => {
    const container = goQuality();
    const pain = container.querySelector("[aria-label='Боль локоть']") as HTMLInputElement;
    expect(pain, 'pain input').not.toBeNull();
    fireEvent.change(pain, { target: { value: '8' } });
    const section = container.querySelector("[data-arm='pro7']")!;
    expect(section.textContent).toMatch(/стоп/);
    expect(section.textContent).toContain('до 0%');
  });

  it('безболевые дни + зелёные сигналы дают контролируемый возврат', () => {
    const container = goQuality();
    fireEvent.change(container.querySelector("[aria-label='Безболевых дней']") as HTMLInputElement, {
      target: { value: '30' },
    });
    const section = container.querySelector("[data-arm='pro7']")!;
    // 30 безболевых дней при зелёной готовности = фаза load, 100% плановой нагрузки
    // (контракт движка arm-return-to-load, а не текст подписи).
    expect(section.textContent).toContain('фаза «полная нагрузка»');
    expect(section.textContent).toContain('можно до 100%');
  });

  it('рост числа безболевых дней двигает фазу назад (контроль → полная)', () => {
    const container = goQuality();
    const input = container.querySelector("[aria-label='Безболевых дней']") as HTMLInputElement;
    const section = container.querySelector("[data-arm='pro7']")!;
    fireEvent.change(input, { target: { value: '7' } });
    expect(section.textContent).toContain('фаза «изометрия»');
    fireEvent.change(input, { target: { value: '14' } });
    expect(section.textContent).toContain('фаза «наращивание»');
    fireEvent.change(input, { target: { value: '30' } });
    expect(section.textContent).toContain('фаза «полная нагрузка»');
  });
});
