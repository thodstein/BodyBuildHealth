/**
 * session-player-plan-rest.test.tsx — отдых из плана важнее пресета таймера.
 *
 * Раньше `getRestTime` сначала возвращал значение пресета (по умолчанию
 * `compound` → 180/90), поэтому `restSeconds` подхода / `restSec` упражнения
 * из ручного планировщика были недостижимы: таймер всегда шёл по пресету.
 */
import { describe, it, expect } from 'vitest';
import { resolveRestSeconds } from '../session-player/plan-guards';

describe('resolveRestSeconds: план главнее пресета', () => {
  it('отдых подхода важнее отдыха упражнения и пресета (включая явный 0)', () => {
    expect(
      resolveRestSeconds({
        preset: 'compound',
        customRestSec: 75,
        setRestSeconds: 60,
        exerciseRestSec: 120,
        isCompound: true,
      }),
    ).toBe(60);
    expect(
      resolveRestSeconds({
        preset: 'compound',
        customRestSec: 75,
        setRestSeconds: 0,
        exerciseRestSec: 120,
        isCompound: true,
      }),
    ).toBe(0);
  });

  it('отдых упражнения из плана важнее пресета', () => {
    expect(
      resolveRestSeconds({
        preset: 'compound',
        customRestSec: 75,
        setRestSeconds: undefined,
        exerciseRestSec: 45,
        isCompound: true,
      }),
    ).toBe(45);
  });

  it('без планового отдыха работает пресет (Силовой/Изоляция/Пампинг)', () => {
    expect(resolveRestSeconds({ preset: 'compound', customRestSec: 75, isCompound: true })).toBe(180);
    expect(resolveRestSeconds({ preset: 'compound', customRestSec: 75, isCompound: false })).toBe(90);
    expect(resolveRestSeconds({ preset: 'isolation', customRestSec: 75, isCompound: true })).toBe(120);
    expect(resolveRestSeconds({ preset: 'isolation', customRestSec: 75, isCompound: false })).toBe(60);
    expect(resolveRestSeconds({ preset: 'pump', customRestSec: 75, isCompound: true })).toBe(45);
  });

  it('явный ручной таймер (custom) перекрывает план', () => {
    expect(
      resolveRestSeconds({
        preset: 'custom',
        customRestSec: 75,
        setRestSeconds: 60,
        exerciseRestSec: 120,
        isCompound: true,
      }),
    ).toBe(75);
  });
});
