/**
 * ss-section-summary-2026-12.test.tsx — SectionCard показывает summary и у
 * несворачиваемой карточки (раньше «Выбрано: 2/2» у «Слабых точек» и другие
 * summary молча терялись: summary рендерился только при collapsible && !open).
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SectionCard } from '../StrengthUI';
import { PlannerNestedCardContext } from '../../TrainingScreen_parts/training-ui';

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('SectionCard: summary у несворачиваемой карточки', () => {
  it('рендерит summary ровно один раз под заголовком вместе с subtitle', () => {
    const html = renderToStaticMarkup(
      <SectionCard title="Слабые точки" subtitle="Объём ×1.15" summary="Выбрано: 2/2">
        <div>контент</div>
      </SectionCard>,
    );
    expect(count(html, 'Выбрано: 2/2')).toBe(1);
    expect(count(html, 'Объём ×1.15')).toBe(1);
    expect(html).toContain('контент');
  });

  it('collapsible: summary в свёрнутой шапке, при open — не дублируется', () => {
    const closed = renderToStaticMarkup(
      <SectionCard title="X" subtitle="sub" summary="Сводка" collapsible defaultOpen={false}>
        <div>скрыто</div>
      </SectionCard>,
    );
    expect(count(closed, 'Сводка')).toBe(1);

    const open = renderToStaticMarkup(
      <SectionCard title="X" subtitle="sub" summary="Сводка" collapsible defaultOpen>
        <div>открыто</div>
      </SectionCard>,
    );
    expect(count(open, 'Сводка')).toBe(0);
    expect(open).toContain('открыто');
  });

  it('nested с тем же заголовком (hideDupTitle): subtitle и summary не теряются', () => {
    const html = renderToStaticMarkup(
      <PlannerNestedCardContext.Provider value="Родитель">
        <SectionCard title="Родитель" subtitle="sub-вложенной" summary="Сводка-вложенной">
          <div>внутри</div>
        </SectionCard>
      </PlannerNestedCardContext.Provider>,
    );
    expect(count(html, 'sub-вложенной')).toBe(1);
    expect(count(html, 'Сводка-вложенной')).toBe(1);
    // сам заголовок-дубль не печатается
    expect(count(html, '>Родитель<')).toBe(0);
  });
});
