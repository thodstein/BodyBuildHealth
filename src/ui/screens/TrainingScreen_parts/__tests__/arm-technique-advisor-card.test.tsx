/**
 * arm-technique-advisor-card.test.tsx — карточка «Подсказка техники» ARM-планировщика:
 * RU/EN, рекомендация по сильным/слабым зонам, кнопка «Применить» → onApply, честное
 * «недостаточно данных» без профиля, границы модели.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ArmTechniqueAdvisorCard } from '../arm-technique-advisor-card';
import { setLocale } from '../../../../data/interactions-labels';

const CYRILLIC = /[А-Яа-яЁё]/;

afterEach(() => {
  setLocale('ru');
  cleanup();
});

describe('ArmTechniqueAdvisorCard: RU', () => {
  it('сильные pronators/risers → совет toproll, кнопка «Применить» вызывает onApply', () => {
    const onApply = vi.fn();
    const { container } = render(
      <ArmTechniqueAdvisorCard
        currentTechnique="balanced"
        weakPoints={[]}
        strongPoints={['pronators', 'risers']}
        onApply={onApply}
      />,
    );
    const root = container.querySelector('[data-arm="technique-advisor"]')!;
    expect(root.getAttribute('data-recommended')).toBe('toproll');
    expect(root.getAttribute('data-confidence')).toBe('medium');
    expect(container.querySelector('[data-arm="technique-advisor-summary"]')?.textContent).toContain(
      'Рекомендуется техника',
    );
    expect(container.textContent).toContain('Топролл (outside)');
    const rows = Array.from(container.querySelectorAll('[data-arm="technique-advisor-row"]'));
    expect(rows.map((r) => r.getAttribute('data-technique'))).toEqual(['toproll', 'hook', 'press']);
    expect(rows[0].textContent).toContain('совет');
    const apply = container.querySelector('[data-arm="technique-advisor-apply"]') as HTMLButtonElement;
    expect(apply.textContent).toContain('Применить');
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith('toproll');
  });

  it('выбранная техника уже совпадает с советом → кнопка disabled', () => {
    const { container } = render(
      <ArmTechniqueAdvisorCard currentTechnique="toproll" strongPoints={['pronators', 'risers']} onApply={() => {}} />,
    );
    const apply = container.querySelector('[data-arm="technique-advisor-apply"]') as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    expect(apply.textContent).toContain('Техника уже выбрана');
    expect(container.querySelector('[data-technique="toproll"]')?.textContent).toContain('текущая');
  });

  it('без данных: «Недостаточно данных», кнопки «Применить» нет', () => {
    const { container } = render(<ArmTechniqueAdvisorCard onApply={() => {}} />);
    expect(container.querySelector('[data-arm="technique-advisor"]')?.getAttribute('data-recommended')).toBe('');
    expect(container.querySelector('[data-arm="technique-advisor-summary"]')?.textContent).toContain(
      'Недостаточно данных',
    );
    expect(container.querySelector('[data-arm="technique-advisor-apply"]')).toBeNull();
    // границы модели доступны пользователю
    expect(container.textContent).toContain('Границы модели');
    expect(container.textContent).toMatch(/не РКИ/);
  });

  it('слабые зоны показываются как предупреждения (−) в строке техники', () => {
    const { container } = render(<ArmTechniqueAdvisorCard weakPoints={['supinators', 'brachialis']} />);
    const hookRow = container.querySelector('[data-technique="hook"]')!;
    expect(hookRow.textContent).toContain('Слабая зона');
    expect(hookRow.textContent).toMatch(/−/);
  });
});

describe('ArmTechniqueAdvisorCard: EN', () => {
  it('вся карточка на английском без кириллицы; кнопка Apply', () => {
    setLocale('en');
    const onApply = vi.fn();
    const { container } = render(
      <ArmTechniqueAdvisorCard
        currentTechnique="balanced"
        weakPoints={['supinators']}
        strongPoints={['pronators', 'risers']}
        deadPoints={['cup_start']}
        onApply={onApply}
      />,
    );
    expect(container.textContent).not.toMatch(CYRILLIC);
    const root = container.querySelector('[data-arm="technique-advisor"]')!;
    expect(root.getAttribute('data-recommended')).toBe('toproll');
    expect(screen.getByRole('button', { name: /Apply: Toproll/ })).toBeTruthy();
    expect(container.textContent).toContain('Model boundaries');
    fireEvent.click(container.querySelector('[data-arm="technique-advisor-apply"]')!);
    expect(onApply).toHaveBeenCalledWith('toproll');
  });
});
