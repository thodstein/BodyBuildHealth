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
import { ENUMBERS } from '../../../../../data/enumbers';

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

  it('vegan/vegetarian/palm-oil-free, Eco-Score и добавки рисуются из новых полей', () => {
    const rich: OffPassport = {
      ...empty,
      vegan: true,
      vegetarian: true,
      palmOilFree: false,
      ecoScore: 'c',
      additives: { count: 2, tags: ['e330', 'e322'] },
    };
    const { container } = render(<OffPassportBadges passport={rich} />);
    const root = container.querySelector('[data-testid="off-passport"]') as HTMLElement;
    expect(root.getAttribute('data-off-passport')).toBe('true');

    const vegan = root.querySelector('[data-off="vegan"]') as HTMLElement;
    expect(vegan.getAttribute('data-value')).toBe('true');
    expect(vegan.textContent).toContain('Веган');

    const vegetarian = root.querySelector('[data-off="vegetarian"]') as HTMLElement;
    expect(vegetarian.getAttribute('data-value')).toBe('true');
    expect(vegetarian.textContent).toContain('Вегетарианское');

    const palm = root.querySelector('[data-off="palm-oil"]') as HTMLElement;
    expect(palm.getAttribute('data-value')).toBe('contains');
    expect(palm.textContent).toContain('Содержит пальмовое масло');

    const eco = root.querySelector('[data-off="ecoscore"]') as HTMLElement;
    expect(eco.getAttribute('data-grade')).toBe('c');
    expect(eco.textContent).toContain('Eco-Score C');

    const additives = root.querySelector('[data-off="additives"]') as HTMLElement;
    expect(additives.getAttribute('data-count')).toBe('2');
    expect(additives.textContent).toContain('Добавки: 2');
    expect(additives.textContent).toContain('e330');
    expect(additives.textContent).toContain('e322');
  });

  it('расшифровка добавок: известные «код — название», неизвестные — только кодом', () => {
    const p: OffPassport = {
      ...empty,
      additives: { count: 3, tags: ['en:e330', 'en:e322', 'en:e999'] },
    };
    const { container } = render(<OffPassportBadges passport={p} />);
    const decoded = container.querySelector('[data-off="additives-decoded"]') as HTMLElement;
    expect(decoded).toBeTruthy();
    expect(decoded.getAttribute('data-known')).toBe('2');
    expect(decoded.getAttribute('data-unknown')).toBe('1');
    expect(decoded.textContent).toContain('E330 — Лимонная кислота');
    expect(decoded.textContent).toContain('E322 — Лецитины');

    const items = Array.from(decoded.querySelectorAll('[data-enumber]')) as HTMLElement[];
    expect(items.map((el) => el.getAttribute('data-enumber'))).toEqual(['E330', 'E322', 'E999']);
    expect(items[0].getAttribute('data-known')).toBe('true');
    expect(items[1].getAttribute('data-known')).toBe('true');
    const unknown = items[2];
    expect(unknown.getAttribute('data-known')).toBe('false');
    expect(unknown.textContent).toBe('E999');
    expect(unknown.getAttribute('title')).toContain('Нет в справочнике');
  });

  it('расшифровка добавок: больше 8 известных → первые 8 и «ещё N»', () => {
    const knownCodes = Object.keys(ENUMBERS)
      .slice(0, 10)
      .map((c) => `en:${c.toLowerCase()}`);
    const p: OffPassport = { ...empty, additives: { count: 10, tags: knownCodes } };
    const { container } = render(<OffPassportBadges passport={p} />);
    const decoded = container.querySelector('[data-off="additives-decoded"]') as HTMLElement;
    expect(decoded).toBeTruthy();
    expect(decoded.querySelectorAll('[data-enumber]')).toHaveLength(8);
    expect(decoded.textContent).toContain('ещё 2');
    expect(decoded.querySelector('[data-enumber="E100"]')).toBeTruthy();
  });

  it('расшифровка добавок не рисуется без тегов (даже если count > 0)', () => {
    const p: OffPassport = { ...empty, additives: { count: 2, tags: [] } };
    const { container } = render(<OffPassportBadges passport={p} />);
    expect((container.querySelector('[data-off="additives"]') as HTMLElement).textContent).toContain('Добавки: 2');
    expect(container.querySelector('[data-off="additives-decoded"]')).toBeNull();
  });

  it('vegan=false / palmOilFree=true / additives=0 → бейджи «Не веган», «Без пальмового масла», «Без добавок»', () => {
    const p: OffPassport = {
      ...empty,
      vegan: false,
      palmOilFree: true,
      additives: { count: 0, tags: [] },
    };
    const { container } = render(<OffPassportBadges passport={p} />);
    expect((container.querySelector('[data-off="vegan"]') as HTMLElement).textContent).toContain('Не веган');
    expect((container.querySelector('[data-off="palm-oil"]') as HTMLElement).textContent).toContain(
      'Без пальмового масла',
    );
    expect((container.querySelector('[data-off="additives"]') as HTMLElement).textContent).toContain('Без добавок');
  });

  it('unknown и мусор в новых полях → бейджи не рисуются и пустой блок скрыт', () => {
    const unknownOnly: OffPassport = {
      ...empty,
      vegan: 'unknown',
      vegetarian: 'unknown',
      palmOilFree: 'unknown',
      ecoScore: 'unknown',
      additives: { count: null, tags: [] },
    };
    const { container: c1 } = render(<OffPassportBadges passport={unknownOnly} />);
    expect(c1.querySelector('[data-testid="off-passport"]')).toBeNull();
    cleanup();

    const garbage = {
      ...empty,
      vegan: 'maybe' as unknown as OffPassport['vegan'],
      vegetarian: 123 as unknown as OffPassport['vegetarian'],
      palmOilFree: null as unknown as OffPassport['palmOilFree'],
      ecoScore: 'z' as unknown as OffPassport['ecoScore'],
      additives: { count: 'x', tags: [1, '', 'en:'] } as unknown as OffPassport['additives'],
    };
    const { container: c2 } = render(<OffPassportBadges passport={garbage} />);
    expect(c2.querySelector('[data-testid="off-passport"]')).toBeNull();
  });

  it('мои аллергены: «Аллерген: …» (danger) и «Следы: …» (warn); unknown не рисуется', () => {
    const withAllergens: OffPassport = {
      ...empty,
      allergens: ['milk', 'gluten'],
      traces: ['nuts'],
      labels: ['organic'],
    };

    const { container: c1 } = render(<OffPassportBadges passport={withAllergens} myAllergens={['молоко']} />);
    const matchChip = c1.querySelector('[data-off="allergen-match"]') as HTMLElement;
    expect(matchChip).toBeTruthy();
    expect(matchChip.getAttribute('data-tone')).toBe('danger');
    expect(matchChip.getAttribute('data-matched')).toBe('milk');
    expect(matchChip.textContent).toContain('Аллерген: молоко');
    expect(matchChip.getAttribute('title')).toContain('упаковк');
    expect(c1.querySelector('[data-off="allergen-traces"]')).toBeNull();
    cleanup();

    const { container: c2 } = render(<OffPassportBadges passport={withAllergens} myAllergens={['орехи']} />);
    const traceChip = c2.querySelector('[data-off="allergen-traces"]') as HTMLElement;
    expect(traceChip).toBeTruthy();
    expect(traceChip.getAttribute('data-tone')).toBe('warn');
    expect(traceChip.textContent).toContain('Следы: орехи');
    expect(c2.querySelector('[data-off="allergen-match"]')).toBeNull();
    cleanup();

    const { container: c3 } = render(<OffPassportBadges passport={withAllergens} myAllergens={['соя']} />);
    expect(c3.querySelector('[data-off="allergen-match"]')).toBeNull();
    expect(c3.querySelector('[data-off="allergen-traces"]')).toBeNull();
    cleanup();

    const noTags: OffPassport = { ...empty, allergens: ['', 'unknown', '123'], labels: ['organic'], traces: [] };
    const { container: c4 } = render(<OffPassportBadges passport={noTags} myAllergens={['молоко']} />);
    expect(c4.querySelector('[data-off="allergen-match"]')).toBeNull();
    expect(c4.querySelector('[data-off="allergen-traces"]')).toBeNull();
    cleanup();

    const { container: c5 } = render(<OffPassportBadges passport={withAllergens} myAllergens={[]} />);
    expect(c5.querySelector('[data-off="allergen-match"]')).toBeNull();
    expect(c5.querySelector('[data-off="off-match"]')).toBeNull();
  });

  it('«подходит мне»: match / no-match / unknown и скрытие без предпочтений', () => {
    const milkPassport: OffPassport = { ...empty, allergens: ['milk'], labels: ['organic'] };

    const { container: c1 } = render(<OffPassportBadges passport={milkPassport} myAllergens={['молоко']} />);
    const noMatch = c1.querySelector('[data-off="off-match"]') as HTMLElement;
    expect(noMatch.getAttribute('data-status')).toBe('no-match');
    expect(noMatch.getAttribute('data-tone')).toBe('danger');
    expect(noMatch.textContent).toContain('Не подходит');
    expect(noMatch.textContent).toContain('молоко');
    expect(noMatch.getAttribute('title')).toContain('Содержит ваш аллерген');
    cleanup();

    const { container: c2 } = render(<OffPassportBadges passport={milkPassport} myAllergens={['соя']} />);
    const match = c2.querySelector('[data-off="off-match"]') as HTMLElement;
    expect(match.getAttribute('data-status')).toBe('match');
    expect(match.getAttribute('data-tone')).toBe('ok');
    expect(match.textContent).toContain('Подходит вам');
    cleanup();

    const soyPassport: OffPassport = { ...empty, allergens: ['soy'], labels: ['organic'] };
    const { container: c3 } = render(
      <OffPassportBadges passport={soyPassport} myAllergens={['молоко']} dietPrefs={['vegan']} />,
    );
    const unknown = c3.querySelector('[data-off="off-match"]') as HTMLElement;
    expect(unknown.getAttribute('data-status')).toBe('unknown');
    expect(unknown.getAttribute('data-tone')).toBe('muted');
    expect(unknown.textContent).toContain('Недостаточно данных');
    cleanup();

    const { container: c4 } = render(<OffPassportBadges passport={milkPassport} />);
    expect(c4.querySelector('[data-off="off-match"]')).toBeNull();
    cleanup();

    const { container: c5 } = render(<OffPassportBadges passport={milkPassport} myAllergens={[]} dietPrefs={[]} />);
    expect(c5.querySelector('[data-off="off-match"]')).toBeNull();
  });
});
