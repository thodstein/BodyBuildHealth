import { describe, expect, it } from 'vitest';
import { attemptCardLine, buildAttemptCardGuide, IWF_MAX_WEIGHT_CHANGES } from '../strength-sport-ta-card.engine';

describe('IWF card/timing rules (TCRR 2025 §6.6.7-6.6.12)', () => {
  it('обычный подход: 1 минута, один сигнал за 30 с, 2 изменения', () => {
    const g = buildAttemptCardGuide();
    expect(g.timeAllowanceSec).toBe(60);
    expect(g.warningSec).toEqual([30]);
    expect(g.finalCallSec).toBe(30);
    expect(g.maxChanges).toBe(IWF_MAX_WEIGHT_CHANGES);
    expect(g.changesLeft).toBe(2);
    expect(g.canChange).toBe(true);
    expect(g.canDecrease).toBe(true);
    expect(g.warnings).toEqual([]);
  });

  it('два подхода подряд: 2 минуты, сигналы на 30-й и 90-й секундах', () => {
    const g = buildAttemptCardGuide({ followingSelf: true, declaredWithin30s: true });
    expect(g.timeAllowanceSec).toBe(120);
    expect(g.warningSec).toEqual([30, 90]);
    expect(g.lostChanges).toBe(false);
    expect(g.canChange).toBe(true);
    expect(g.source).toContain('TCRR 2025');
  });

  it('2-минутная ситуация без декларации в первые 30 с — изменения потеряны', () => {
    const g = buildAttemptCardGuide({ followingSelf: true, declaredWithin30s: false });
    expect(g.lostChanges).toBe(true);
    expect(g.changesLeft).toBe(0);
    expect(g.canChange).toBe(false);
    expect(g.warnings.join(' ')).toContain('первые 30 с');
    expect(g.warnings.join(' ')).toContain('автопрогрессия');
  });

  it('два использованных изменения — дальше только автопрогрессия', () => {
    const g = buildAttemptCardGuide({ changesUsed: 2 });
    expect(g.changesLeft).toBe(0);
    expect(g.canChange).toBe(false);
    expect(g.warnings.join(' ')).toContain('оба изменения');
  });

  it('уменьшение после старта таймера запрещено', () => {
    const g = buildAttemptCardGuide({ requestedChange: 'decrease', timerStarted: true });
    expect(g.canDecrease).toBe(false);
    expect(g.warnings.join(' ')).toContain('таймер');
  });

  it('уменьшение до старта таймера разрешено', () => {
    const g = buildAttemptCardGuide({ requestedChange: 'decrease', timerStarted: false });
    expect(g.canDecrease).toBe(true);
    expect(g.warnings).toEqual([]);
  });

  it('changesUsed вне диапазона не ломает расчёт', () => {
    expect(buildAttemptCardGuide({ changesUsed: 99 }).changesLeft).toBe(0);
    expect(buildAttemptCardGuide({ changesUsed: -3 }).changesLeft).toBe(2);
    expect(buildAttemptCardGuide({ changesUsed: Number.NaN }).changesLeft).toBe(2);
  });

  it('строка для UI', () => {
    expect(attemptCardLine()).toBe('1:00 · 2 изменения · последний вызов 0:30');
    expect(attemptCardLine({ followingSelf: true })).toBe('2:00 · 2 изменения · последний вызов 0:30');
  });
});
