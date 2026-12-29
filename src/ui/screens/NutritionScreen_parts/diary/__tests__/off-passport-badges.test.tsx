/**
 * off-passport-badges.test.tsx — «паспорт продукта» Open Food Facts (ODbL):
 * Nutri-Score, NOVA, nutrient_levels, аллергены/следы/метки, состав.
 * Показываем только реально пришедшие поля; пусто → блок скрыт (или «нет данных» с showEmpty).
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { OffPassportBadges } from '../OffPassportBadges';
import type { OffPassport } from '../../../../../engines/off-passport';

const full: OffPassport = {
  nutriScore: 'b',
  novaGroup: 4,
  nutrientLevels: { fat: 'medium', saturatedFat: 'high', sugars: 'high', salt: 'low' },
  allergens: ['milk', 'gluten'],
  traces: ['nuts'],
  labels: ['organic', 'vegan'],
  ingredientsText: 'Овсяные хлопья, молоко, сахар.',
};

const empty: OffPassport = {
  nutriScore: null,
  novaGroup: null,
  nutrientLevels: null,
  allergens: [],
  traces: [],
  labels: [],
  ingredientsText: null,
};

afterEach(() => cleanup());

describe('OffPassportBadges — паспорт продукта Open Food Facts', () => {
  it('полный паспорт: Nutri-Score, NOVA, уровни, аллергены/следы/метки, состав и источник', () => {
    const { container } = render(<OffPassportBadges passport={full} />);
    const root = container.querySelector('[data-testid="off-passport"]') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-off-passport')).toBe('true');

    const nutri = container.querySelector('[data-off="nutriscore"]') as HTMLElement;
    expect(nutri).toBeTruthy();
    expect(nutri.getAttribute('data-grade')).toBe('b');
    expect(nutri.textContent).toContain('Nutri-Score B');
    expect(nutri.getAttribute('aria-label')).toContain('Nutri-Score: B');

    const nova = container.querySelector('[data-off="nova"]') as HTMLElement;
    expect(nova).toBeTruthy();
    expect(nova.getAttribute('data-nova')).toBe('4');
    expect(nova.textContent).toContain('NOVA 4');
    expect(nova.textContent).toContain('UPF');
    expect(nova.getAttribute('title')).toContain('ультрапереработанные');

    const satFat = container.querySelector('[data-off="level-saturatedFat"]') as HTMLElement;
    expect(satFat).toBeTruthy();
    expect(satFat.getAttribute('data-level')).toBe('high');
    expect(satFat.textContent).toContain('насыщ. жиры: высокое');
    expect((container.querySelector('[data-off="level-salt"]') as HTMLElement).textContent).toContain('соль: низкое');

    expect((container.querySelector('[data-off="allergens"]') as HTMLElement).textContent).toContain(
      'Аллергены: milk, gluten',
    );
    expect((container.querySelector('[data-off="traces"]') as HTMLElement).textContent).toContain('Следы: nuts');
    expect((container.querySelector('[data-off="labels"]') as HTMLElement).textContent).toContain(
      'Метки: organic, vegan',
    );

    const details = container.querySelector('details[data-off="ingredients"]') as HTMLElement;
    expect(details).toBeTruthy();
    expect(details.textContent).toContain('Овсяные хлопья, молоко, сахар.');
    expect(root.textContent).toContain('Open Food Facts (ODbL)');
    expect(root.textContent).toContain('не медицинская оценка');
  });

  it('пустой/отсутствующий паспорт → блок не рисуется', () => {
    const { container: c1 } = render(<OffPassportBadges passport={empty} />);
    expect(c1.querySelector('[data-testid="off-passport"]')).toBeNull();
    cleanup();
    const { container: c2 } = render(<OffPassportBadges passport={null} />);
    expect(c2.querySelector('[data-testid="off-passport"]')).toBeNull();
    cleanup();
    const { container: c3 } = render(<OffPassportBadges passport={undefined} />);
    expect(c3.querySelector('[data-testid="off-passport"]')).toBeNull();
  });

  it('showEmpty: «нет данных» без выдуманных значений', () => {
    const { container } = render(<OffPassportBadges passport={empty} showEmpty />);
    const root = container.querySelector('[data-testid="off-passport"]') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-off-passport')).toBe('empty');
    expect(root.textContent).toContain('нет данных');
    expect(root.textContent).not.toContain('Nutri-Score');
    expect(root.textContent).not.toContain('NOVA');
  });

  it('частичный паспорт: только NOVA 2 — остальные поля не выдумываются', () => {
    const partial: OffPassport = {
      nutriScore: null,
      novaGroup: 2,
      nutrientLevels: null,
      allergens: [],
      traces: [],
      labels: [],
      ingredientsText: null,
    };
    const { container } = render(<OffPassportBadges passport={partial} />);
    expect(container.querySelector('[data-off="nova"]')?.textContent).toContain('NOVA 2');
    expect(container.querySelector('[data-off="nova"]')?.textContent).not.toContain('UPF');
    expect(container.querySelector('[data-off="nutriscore"]')).toBeNull();
    expect(container.querySelector('[data-off="allergens"]')).toBeNull();
    expect(container.querySelector('details[data-off="ingredients"]')).toBeNull();
  });

  it('невалидная группа NOVA (вне 1..4) игнорируется', () => {
    const bad = { ...empty, novaGroup: 9 as unknown as OffPassport['novaGroup'] };
    const { container } = render(<OffPassportBadges passport={bad} />);
    expect(container.querySelector('[data-testid="off-passport"]')).toBeNull();
  });

  it('невалидный Nutri-Score (вне a..e) и дробная NOVA игнорируются', () => {
    const bad = {
      ...empty,
      nutriScore: 'z' as unknown as OffPassport['nutriScore'],
      novaGroup: 2.5 as unknown as OffPassport['novaGroup'],
    };
    const { container } = render(<OffPassportBadges passport={bad} />);
    expect(container.querySelector('[data-testid="off-passport"]')).toBeNull();
  });
});
