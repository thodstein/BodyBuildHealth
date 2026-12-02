/**
 * planner-performance.test.tsx — регресс-гейт больших программ (52 недели).
 *
 * Зачем: редактор ручной программы держит 52 недели × 7 дней. Сводка плана и
 * теплокарта мезоцикла пересчитывались на каждый рендер родителя. После
 * `React.memo` повторный рендер с теми же пропсами не должен выполнять работу
 * заново — это и проверяем: время повторного рендера в разы меньше первого.
 * Абсолютные пороги — только предохранитель (jsdom в CI медленнее WebView).
 */
import { describe, expect, it } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { MesoHeatmap } from '../MesoHeatmap';
import { PlanSummaryTable } from '../editor-panels/summary';

function bigProgram(weeksCount = 52): UserProgram {
  const program = createBlank('bb');
  const base = program.bb!.weeks[0];
  const weeks = [];
  for (let w = 1; w <= weeksCount; w += 1) {
    const week = structuredClone(base);
    week.week = w;
    week.phase = w % 5 === 0 ? 'deload' : w % 3 === 0 ? 'intensification' : 'accumulation';
    week.sessions = week.sessions.map((session, si) => ({
      ...session,
      id: `s-${w}-${si}`,
      blocks: session.blocks.map((block, bi) => ({
        ...block,
        id: `b-${w}-${si}-${bi}`,
        exerciseName: block.exerciseName || `Упражнение ${bi + 1}`,
        sets: Array.from({ length: 4 }, (_, k) => ({ reps: 8, rir: 2, weight: 100 + k * 2.5 })),
      })),
    }));
    weeks.push(week);
  }
  program.bb!.weeks = weeks;
  program.meta.weeks = weeksCount;
  return program;
}

/** memo-компонент помечен `Symbol.for('react.memo')`. */
function isMemoized(component: unknown): boolean {
  return (
    !!component &&
    typeof component === 'object' &&
    (component as { $$typeof?: symbol }).$$typeof === Symbol.for('react.memo')
  );
}

describe('большая программа (52 недели)', () => {
  it('сводка плана мемоизирована: повторный рендер с теми же пропсами дешёвый', () => {
    const program = bigProgram();
    const startedAt = performance.now();
    const view = render(<PlanSummaryTable program={program} showWeek={1} />);
    const firstMs = performance.now() - startedAt;

    const rerenderAt = performance.now();
    view.rerender(<PlanSummaryTable program={program} showWeek={1} />);
    const secondMs = performance.now() - rerenderAt;
    view.unmount();

    expect(isMemoized(PlanSummaryTable)).toBe(true);
    expect(firstMs).toBeLessThan(5000);
    // Без memo 52 недели пересобирались бы заново (~сотни мс в jsdom).
    expect(secondMs).toBeLessThan(Math.max(40, firstMs / 3));
  });

  it('теплокарта мезоцикла мемоизирована: повторный рендер не пересчитывает объём', () => {
    const program = bigProgram();
    const startedAt = performance.now();
    const view = render(<MesoHeatmap program={program} dir="bb" />);
    const firstMs = performance.now() - startedAt;

    const rerenderAt = performance.now();
    view.rerender(<MesoHeatmap program={program} dir="bb" />);
    const secondMs = performance.now() - rerenderAt;
    view.unmount();

    expect(isMemoized(MesoHeatmap)).toBe(true);
    expect(firstMs).toBeLessThan(5000);
    expect(secondMs).toBeLessThan(Math.max(40, firstMs / 3));
  });
});
