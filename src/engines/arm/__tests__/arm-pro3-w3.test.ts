import { describe, it, expect } from 'vitest';
import { HUMERUS_CHECKS, checkHumerusChecklist } from '../arm-humerus-checklist.engine';

/** PRO-3 W3: наука — P8 чек-лист (движок). UI-строки P8–P11 покрыты UI-тестом. */
describe('PRO-3 W3 P8: humerus-чеклист', () => {
  it('5 чеков', () => {
    expect(HUMERUS_CHECKS.length).toBe(5);
    expect(HUMERUS_CHECKS.map((c) => c.id)).toEqual(['axis', 'wrist', 'shoulder', 'elbow', 'warmup']);
  });
  it('пусто — не оценено: ok=false, стопа нет, assessed=0', () => {
    const r = checkHumerusChecklist([]);
    expect(r.ok).toBe(false);
    expect(r.assessed).toBe(0);
    expect(r.total).toBe(5);
    expect(r.pendingIds).toEqual(['axis', 'wrist', 'shoulder', 'elbow', 'warmup']);
    expect(r.stopLine).toBeNull();
  });
  it('один «нет» — стоп с названием чека', () => {
    const r = checkHumerusChecklist(['axis']);
    expect(r.ok).toBe(false);
    expect(r.assessed).toBe(1);
    expect(r.failedLabels).toEqual(['Ось цела']);
    expect(r.stopLine).toContain('broken arm position');
    expect(r.stopLine).toContain('Ось цела');
  });
  it('неизвестные id игнорятся', () => {
    const r = checkHumerusChecklist(['nope' as never]);
    expect(r.ok).toBe(false);
    expect(r.assessed).toBe(0);
    expect(r.stopLine).toBeNull();
  });
  it('все 5 явно пройдены — ok=true, assessed=5', () => {
    const all = ['axis', 'wrist', 'shoulder', 'elbow', 'warmup'];
    const r = checkHumerusChecklist([], all);
    expect(r.ok).toBe(true);
    expect(r.assessed).toBe(5);
    expect(r.passedIds).toEqual(all);
    expect(r.pendingIds).toEqual([]);
    expect(r.stopLine).toBeNull();
    // частичный проход — ещё не ok
    const partial = checkHumerusChecklist([], all.slice(0, 4));
    expect(partial.ok).toBe(false);
    expect(partial.assessed).toBe(4);
    expect(partial.pendingIds).toEqual(['warmup']);
    // провал важнее прохода
    const conflict = checkHumerusChecklist(['warmup'], all);
    expect(conflict.ok).toBe(false);
    expect(conflict.failedIds).toEqual(['warmup']);
    expect(conflict.passedIds).toEqual(all.slice(0, 4));
  });
});
