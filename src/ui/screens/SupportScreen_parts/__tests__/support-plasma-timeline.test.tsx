/**
 * support-plasma-timeline.test.tsx — UI-блок «Плазма: таймлайн полувыведения»
 * в SupportTimingPlanner: выбор вещества, SVG-график, пересчёт при смене
 * интервала/доз, валидация, дисклеймер.
 */
import { describe, it, expect } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { SupportTimingPlanner } from '../SupportTimingPlanner';
import { PLASMA_DISCLAIMER, listPlasmaSubstances } from '../../../../engines/studios/plasma-timeline.engine';

function plasmaRoot(container: HTMLElement): HTMLElement {
  const root = container.querySelector('[data-plasma-timeline]');
  if (!root) throw new Error('Нет блока [data-plasma-timeline]');
  return root as HTMLElement;
}

function input(root: HTMLElement, name: 'search' | 'interval' | 'doses' | 'duration'): HTMLInputElement {
  const el = root.querySelector(`[data-plasma-input="${name}"]`);
  if (!el) throw new Error(`Нет поля ${name}`);
  return el as HTMLInputElement;
}

function pickSubstance(root: HTMLElement, id: string): void {
  const chip = root.querySelector(`[data-plasma-chip="${id}"]`);
  if (!chip) throw new Error(`Нет чипа ${id}`);
  fireEvent.click(chip);
}

describe('SupportTimingPlanner: блок плазмы/полувыведения', () => {
  it('рендерится, список веществ из данных проекта, чипы-кнопки 44px', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = plasmaRoot(container);
    expect(root.textContent || '').toContain('Плазма: таймлайн полувыведения');
    expect(root.textContent || '').toContain('Выберите вещество');
    expect(root.querySelector('[data-plasma-svg]')).toBeNull();

    const expectedCount = listPlasmaSubstances().length;
    expect(expectedCount).toBeGreaterThan(0);
    const chips = Array.from(root.querySelectorAll('[data-plasma-chip]')) as HTMLElement[];
    expect(chips.length).toBe(expectedCount);
    for (const chip of chips) {
      expect(chip.tagName).toBe('BUTTON');
      expect(chip.getAttribute('type')).toBe('button');
      expect(chip.style.minHeight).toBe('44px');
    }
    unmount();
  });

  it('поиск фильтрует чипы', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = plasmaRoot(container);
    const all = root.querySelectorAll('[data-plasma-chip]').length;
    fireEvent.change(input(root, 'search'), { target: { value: 'тестостерон' } });
    const filtered = root.querySelectorAll('[data-plasma-chip]');
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.length).toBeLessThan(all);
    expect(root.querySelector('[data-plasma-chip="test_prop"]')).toBeTruthy();
    for (const chip of Array.from(filtered)) {
      expect((chip.textContent || '').toLowerCase()).toContain('тестостерон');
    }
    fireEvent.change(input(root, 'search'), { target: { value: 'нет-такого-вещества-xyz' } });
    expect(root.querySelectorAll('[data-plasma-chip]').length).toBe(0);
    expect(root.textContent || '').toContain('Ничего не найдено');
    unmount();
  });

  it('выбор вещества строит SVG: роль img, aria-label, линия, пик/спад/дозы, 5·T½, дисклеймер', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = plasmaRoot(container);
    pickSubstance(root, 'test_prop');

    const selected = root.querySelector('[data-plasma-selected]');
    expect(selected?.textContent || '').toContain('Тестостерон пропионат');
    expect(selected?.textContent || '').toContain('48 ч');
    expect(selected?.textContent || '').toContain('PHARMA_DB');
    expect(input(root, 'interval').value).toBe('48');

    const svg = root.querySelector('[data-plasma-svg]');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label') || '').toContain('Тестостерон пропионат');
    const points = Number(svg?.getAttribute('data-points'));
    expect(points).toBeGreaterThan(1);
    expect(points).toBeLessThanOrEqual(400);

    const line = root.querySelector('[data-plasma-line]');
    expect(line?.getAttribute('d') || '').toMatch(/^M[0-9.]+ [0-9.]+ L/);
    expect(root.querySelector('[data-plasma-peak]')).toBeTruthy();
    expect(root.querySelector('[data-plasma-trough]')).toBeTruthy();
    expect(root.querySelectorAll('[data-plasma-dose]').length).toBe(1);
    expect(root.querySelector('[data-plasma-steady]')?.textContent || '').toBe('5·T½');

    const summary = root.querySelector('[data-plasma-summary]')?.textContent || '';
    expect(summary).toContain('Пик');
    expect(summary).toContain('Спад');
    expect(summary).toContain('Равновесие');
    expect(summary).toContain('не дозирование');
    // Одна доза T½=48: окно 240 ч, пик 1.00 через 0 ч, спад 1/32.
    expect(summary).toContain('Пик: 1.00 отн. ед. (через 0 ч)');
    expect(summary).toContain('Спад: 0.03 отн. ед.');

    const disclaimer = root.querySelector('[data-plasma-disclaimer]')?.textContent || '';
    expect(disclaimer).toBe(PLASMA_DISCLAIMER);
    expect(disclaimer).toContain('Не медицинская рекомендация и не схема дозирования');
    unmount();
  });

  it('смена интервала и числа доз пересчитывает график без перезагрузки', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = plasmaRoot(container);
    pickSubstance(root, 'test_prop');

    const line1 = root.querySelector('[data-plasma-line]')?.getAttribute('d') || '';
    const summary1 = root.querySelector('[data-plasma-summary]')?.textContent || '';
    expect(summary1).toContain('Пик: 1.00');

    fireEvent.change(input(root, 'interval'), { target: { value: '48' } });
    fireEvent.change(input(root, 'doses'), { target: { value: '2' } });
    const line2 = root.querySelector('[data-plasma-line]')?.getAttribute('d') || '';
    const summary2 = root.querySelector('[data-plasma-summary]')?.textContent || '';
    expect(summary2).not.toBe(summary1);
    expect(line2).not.toBe(line1);
    expect(summary2).toContain('Пик: 1.50 отн. ед. (через 48 ч)');
    expect(root.querySelectorAll('[data-plasma-dose]').length).toBe(2);
    expect(root.querySelector('[data-plasma-error]')).toBeNull();

    fireEvent.change(input(root, 'interval'), { target: { value: '24' } });
    fireEvent.change(input(root, 'doses'), { target: { value: '5' } });
    const summary3 = root.querySelector('[data-plasma-summary]')?.textContent || '';
    expect(summary3).toContain('Пик: 2.81');
    expect(summary3).toContain('(через 96 ч)');
    expect(root.querySelectorAll('[data-plasma-dose]').length).toBe(5);

    const statText = Array.from(root.querySelectorAll('[data-plasma-stat]'))
      .map((el) => el.textContent || '')
      .join(' | ');
    expect(statText).toContain('Пик: 2.81');
    expect(statText).toContain('Доз в окне: 5');
    unmount();
  });

  it('валидация полей: пустой/ноль/буквы → ошибка и скрытый график; исправление возвращает SVG', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = plasmaRoot(container);
    pickSubstance(root, 'test_prop');
    expect(root.querySelector('[data-plasma-svg]')).toBeTruthy();

    for (const bad of ['', '0', '-12', 'abc']) {
      fireEvent.change(input(root, 'interval'), { target: { value: bad } });
      const err = root.querySelector('[data-plasma-error]');
      expect(err, `interval="${bad}"`).toBeTruthy();
      expect(err?.getAttribute('role')).toBe('alert');
      expect(err?.textContent || '').toContain('Интервал');
      expect(root.querySelector('[data-plasma-svg]')).toBeNull();
    }

    fireEvent.change(input(root, 'interval'), { target: { value: '24' } });
    expect(root.querySelector('[data-plasma-error]')).toBeNull();
    expect(root.querySelector('[data-plasma-svg]')).toBeTruthy();

    fireEvent.change(input(root, 'doses'), { target: { value: '0' } });
    expect(root.querySelector('[data-plasma-error]')?.textContent || '').toContain('Число доз');
    expect(root.querySelector('[data-plasma-svg]')).toBeNull();

    fireEvent.change(input(root, 'doses'), { target: { value: '3' } });
    fireEvent.change(input(root, 'duration'), { target: { value: '-5' } });
    expect(root.querySelector('[data-plasma-error]')?.textContent || '').toContain('Длительность');
    expect(root.querySelector('[data-plasma-svg]')).toBeNull();

    fireEvent.change(input(root, 'duration'), { target: { value: '' } });
    expect(root.querySelector('[data-plasma-error]')).toBeNull();
    expect(root.querySelector('[data-plasma-svg]')).toBeTruthy();
    expect(root.querySelectorAll('[data-plasma-dose]').length).toBe(3);
    unmount();
  });

  it('клэмп интервала: 0.1 → 0.25 ч без ошибки, с пометкой о границах', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = plasmaRoot(container);
    pickSubstance(root, 'test_prop');
    fireEvent.change(input(root, 'interval'), { target: { value: '0.1' } });
    expect(root.querySelector('[data-plasma-error]')).toBeNull();
    expect(root.querySelector('[data-plasma-svg]')).toBeTruthy();
    expect(root.textContent || '').toContain('приведена к допустимым границам');
    unmount();
  });

  it('T½ > 720 (тестостерон ундеканоат, 1200 ч): предупреждение о клэмпе и расчёт по 720 ч', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = plasmaRoot(container);
    pickSubstance(root, 'test_undec');
    const selected = root.querySelector('[data-plasma-selected]')?.textContent || '';
    expect(selected).toContain('1200 ч');
    expect(selected).toContain('720 ч');
    expect(input(root, 'interval').value).toBe('720');
    expect(root.querySelector('[data-plasma-error]')).toBeNull();
    // Равновесие считается по клэмпнутому T½=720: 5·720 = 3600 ч.
    expect(root.querySelector('[data-plasma-summary]')?.textContent || '').toContain('3600 ч');
    expect(root.textContent || '').toContain('приведена к допустимым границам');
    unmount();
  });
});
