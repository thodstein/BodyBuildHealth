/**
 * program-store-cycle-clone.test.ts — клонирование циклов LMS:
 *  - ББ-цикл → редактируемая ББ-программа (cycleTemplateToFullProgram + cloneFromLibrary);
 *  - силовой цикл (cycle-01) → ПЛ-ссылка с sourceCycleId (immutable).
 */
import { describe, expect, it } from 'vitest';
import { cloneFromCycle, cloneFromLibrary } from '../program-store';
import { cycleTemplateToFullProgram } from '../../bb/cycle-to-plan';
import { getCycleById, LMS_CYCLES, normalizeCycleDirection } from '../../../data/lms-cycles/lms-cycle-index';

function firstBbCycle() {
  return (
    getCycleById('cycle-bb-m-fb-3') ??
    LMS_CYCLES.find(
      (c) => normalizeCycleDirection(c.meta.direction) === 'bodybuilding' && !c.meta.id.startsWith('embed-'),
    )
  );
}

describe('cloneFromCycle / cloneFromLibrary — ББ-циклы LMS', () => {
  it('cloneFromLibrary(cycleTemplateToFullProgram(bbCycle)) даёт редактируемую ББ-программу', () => {
    const bbCycle = firstBbCycle();
    expect(bbCycle).toBeTruthy();
    const source = cycleTemplateToFullProgram(bbCycle!);

    const program = cloneFromLibrary(source);
    expect(program.meta.direction).toBe('bb');
    expect(program.bb?.weeks.length).toBeGreaterThan(0);
    expect(program.bb?.weeks[0]?.sessions.length).toBeGreaterThan(0);
    expect(program.pl).toBeUndefined();
  });

  it('cloneFromCycle для bodybuilding-цикла возвращает direction bb и непустые недели', () => {
    const bbCycle = firstBbCycle();
    expect(bbCycle).toBeTruthy();

    const program = cloneFromCycle(bbCycle!.meta.id);
    expect(program).toBeTruthy();
    expect(program!.meta.direction).toBe('bb');
    expect(program!.bb?.weeks.length).toBeGreaterThan(0);
    expect(program!.pl).toBeUndefined();
  });

  it('cloneFromCycle для силового cycle-01 остаётся ПЛ-ссылкой на immutable-цикл', () => {
    const program = cloneFromCycle('cycle-01');
    expect(program).toBeTruthy();
    expect(program!.meta.direction).toBe('pl');
    expect(program!.pl?.sourceCycleId).toBe('cycle-01');
    expect(program!.bb).toBeUndefined();
  });

  it('неизвестный цикл → null', () => {
    expect(cloneFromCycle('cycle-does-not-exist')).toBeNull();
  });
});
