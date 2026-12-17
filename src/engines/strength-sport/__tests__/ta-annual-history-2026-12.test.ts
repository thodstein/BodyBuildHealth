/**
 * ta-annual-history-2026-12.test.ts — история правок годового плана (волна 9):
 * create/record/undo/redo/лимит, глубокий клон снимков, отсутствие мутации входа,
 * пустая история/невалидный вход → annual: null без изменения состояния.
 */
import { describe, it, expect } from 'vitest';
import {
  canRedoAnnualHistory,
  canUndoAnnualHistory,
  cloneAnnualSnapshot,
  createAnnualHistory,
  recordAnnualHistory,
  redoAnnualHistory,
  undoAnnualHistory,
  type AnnualSS,
} from '../strength-sport-annual';

function makeAnnual(over: Partial<AnnualSS> = {}): AnnualSS {
  return {
    id: 'ann-test',
    totalWeeks: 12,
    blocks: [
      { id: 'b1', startWeek: 1, weeks: 6, mode: 'weightlifting', status: 'planned' },
      { id: 'b2', startWeek: 7, weeks: 6, mode: 'strongman', status: 'planned' },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    rationale: ['тест'],
    ...over,
  };
}

describe('AnnualSSHistory: create/record/undo/redo', () => {
  it('пустая история: undo/redo недоступны и возвращают null без изменения состояния', () => {
    const h = createAnnualHistory();
    expect(h).toEqual({ past: [], future: [] });
    expect(canUndoAnnualHistory(h)).toBe(false);
    expect(canRedoAnnualHistory(h)).toBe(false);
    const a = makeAnnual();
    const u = undoAnnualHistory(h, a);
    expect(u.annual).toBeNull();
    expect(u.state).toEqual({ past: [], future: [] });
    const r = redoAnnualHistory(h, a);
    expect(r.annual).toBeNull();
    expect(r.state).toEqual({ past: [], future: [] });
  });

  it('record глубоко клонирует снимок и не мутирует вход; future очищается новой веткой', () => {
    const h0 = createAnnualHistory();
    const a0 = makeAnnual({ id: 'a0' });
    const h1 = recordAnnualHistory(h0, a0);
    a0.blocks[0].weeks = 99;
    expect(h0.past).toEqual([]);
    expect(h1.past[0].blocks[0].weeks).toBe(6);
    expect(h1.future).toEqual([]);

    const a1 = { ...a0, id: 'a1' };
    const undone = undoAnnualHistory(h1, a1);
    expect(undone.annual?.id).toBe('a0');
    expect(canRedoAnnualHistory(undone.state)).toBe(true);
    const h2 = recordAnnualHistory(undone.state, makeAnnual({ id: 'a2' }));
    expect(h2.future).toEqual([]);
  });

  it('undo/redo шагают по снимкам, возвращают клоны и не мутируют текущий annual', () => {
    const a0 = makeAnnual({ id: 'a0' });
    const a1 = makeAnnual({ id: 'a1' });
    const a2 = makeAnnual({ id: 'a2' });
    let h = recordAnnualHistory(createAnnualHistory(), a0);
    h = recordAnnualHistory(h, a1);
    const cur = a2;
    const curSnap = JSON.stringify(cur);

    const u1 = undoAnnualHistory(h, cur);
    expect(u1.annual?.id).toBe('a1');
    expect(u1.state.past).toHaveLength(1);
    expect(u1.state.future).toHaveLength(1);
    expect(JSON.stringify(cur)).toBe(curSnap);

    const u2 = undoAnnualHistory(u1.state, u1.annual!);
    expect(u2.annual?.id).toBe('a0');
    expect(canUndoAnnualHistory(u2.state)).toBe(false);

    const r1 = redoAnnualHistory(u2.state, u2.annual!);
    expect(r1.annual?.id).toBe('a1');
    const r2 = redoAnnualHistory(r1.state, r1.annual!);
    expect(r2.annual?.id).toBe('a2');
    expect(canRedoAnnualHistory(r2.state)).toBe(false);

    // Возвращаемый annual — клон: мутация не задевает историю.
    r2.annual!.blocks[0].weeks = 123;
    const again = undoAnnualHistory(r2.state, r2.annual!);
    expect(again.annual?.blocks[0].weeks).toBe(6);
  });

  it('лимит: прошлое и будущее обрезаются (по умолчанию 20)', () => {
    let h = createAnnualHistory();
    for (let i = 0; i < 25; i++) h = recordAnnualHistory(h, makeAnnual({ id: `a${i}` }));
    expect(h.past).toHaveLength(20);
    expect(h.past[0].id).toBe('a5');
    expect(h.past[19].id).toBe('a24');

    let h2 = createAnnualHistory();
    for (let i = 0; i < 5; i++) h2 = recordAnnualHistory(h2, makeAnnual({ id: `b${i}` }), 3);
    expect(h2.past.map((x) => x.id)).toEqual(['b2', 'b3', 'b4']);
  });

  it('невалидный вход безопасен: record(null) не падает, undo/redo с null-текущим → null', () => {
    const h = createAnnualHistory();
    expect(recordAnnualHistory(h, null as any)).toEqual({ past: [], future: [] });
    const a = makeAnnual();
    const h1 = recordAnnualHistory(h, a);
    expect(undoAnnualHistory(h1, null as any).annual).toBeNull();
    expect(redoAnnualHistory({ past: [], future: [a] }, null as any).annual).toBeNull();
    expect(canUndoAnnualHistory(null)).toBe(false);
    expect(canRedoAnnualHistory(undefined)).toBe(false);
  });

  it('cloneAnnualSnapshot: глубокая копия, независимая от исходника', () => {
    const a = makeAnnual();
    const c = cloneAnnualSnapshot(a);
    expect(c).toEqual(a);
    expect(c).not.toBe(a);
    expect(c.blocks[0]).not.toBe(a.blocks[0]);
    c.blocks[0].weeks = 1;
    expect(a.blocks[0].weeks).toBe(6);
  });
});
