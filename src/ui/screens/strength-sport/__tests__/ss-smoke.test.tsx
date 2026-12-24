import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { ChipToggle, StrengthPopupSelect } from '../StrengthUI';

/**
 * SSR-смок UI силовых видов (паритет с BB-Auto: bb-auto-smoke.test.tsx).
 * Быстрая проверка, что конструктор и kit-попапы собираются без исключений
 * (падают при сломанных хуках/контекстах/импортах).
 */
describe('ТА/стронг UI smoke', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('рендерит StrengthSportConstructor без исключений (шаг параметров)', () => {
    let html = '';
    expect(() => {
      html = renderToStaticMarkup(React.createElement(StrengthSportConstructor));
    }).not.toThrow();
    expect(html.length).toBeGreaterThan(1000);
    // Ключевые строки первого шага и пилюли шагов.
    expect(html).toContain('Режим и цель');
    expect(html).toContain('Параметры');
    expect(html).toContain('Далее → 2 Атлет');
    expect(html).toContain('data-ss="steps"');
  });

  it('повторный SSR не падает и даёт ту же разметку', () => {
    const a = renderToStaticMarkup(React.createElement(StrengthSportConstructor));
    const b = renderToStaticMarkup(React.createElement(StrengthSportConstructor));
    expect(a).toBe(b);
  });

  it('StrengthPopupSelect и ChipToggle рендерятся без исключений и с a11y-атрибутами', () => {
    const popupHtml = renderToStaticMarkup(
      React.createElement(StrengthPopupSelect, {
        label: 'Тест',
        value: 'a',
        options: [{ id: 'a', label: 'A' }],
        onChange: () => {},
      }),
    );
    expect(popupHtml).toContain('aria-label="Тест"');
    expect(popupHtml).toContain('aria-haspopup="dialog"');
    expect(popupHtml).toContain('A');

    const chipHtml = renderToStaticMarkup(
      React.createElement(ChipToggle, { active: true, onClick: () => {}, children: 'Чип' }, 'Чип'),
    );
    expect(chipHtml).toContain('aria-pressed="true"');
    expect(chipHtml).toContain('Чип');
  });
});
