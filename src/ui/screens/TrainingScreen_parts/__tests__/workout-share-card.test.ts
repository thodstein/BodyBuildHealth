import { afterEach, describe, it, expect } from 'vitest';
import { buildWorkoutShareData, buildPeriodShareData, drawShareCard } from '../workout-share-card';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import type { WorkoutLog } from '../../../../core/types';

function seedProfile(units: 'metric' | 'imperial'): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        system: { preferredUnits: units },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

afterEach(() => {
  localStorage.removeItem('he_profile_v2');
  _resetProfileModuleStateForTests();
});

function mk(date: string, weight = 80, reps = 8, duration = 60): WorkoutLog {
  return {
    id: date,
    date,
    duration,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: `${date}_ex`,
        date,
        exerciseId: 'bench',
        exerciseName: 'Жим штанги лёжа',
        sets: [
          { weight, reps, rir: 2 },
          { weight, reps, rir: 2 },
        ],
        totalVolume: weight * reps * 2,
        estimated1RM: 100,
        isCompound: true,
      },
    ] as any,
  };
}

describe('workout-share-card', () => {
  it('карточка тренировки считает реальный тоннаж и не выдумывает время', () => {
    const data = buildWorkoutShareData(mk('2026-12-15', 80, 8, 0));
    expect(data.title).toBe('Верх');
    expect(data.subtitle).toContain('дек');
    expect(data.stats.find((s) => s.label === 'Тоннаж')?.value).toBe('1,3 т');
    expect(data.stats.find((s) => s.label === 'Время')?.value).toBe('—');
    expect(data.lines[0]).toContain('Жим штанги лёжа: 80 кг × 8');
    expect(JSON.stringify(data)).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('карточка периода содержит KPI, мышцы и топ-упражнения', () => {
    const data = buildPeriodShareData([mk('2026-12-15'), mk('2026-12-17')], '14.12–20.12', {
      title: 'Неделя в цифрах',
    });
    expect(data.title).toBe('Неделя в цифрах');
    expect(data.stats.find((s) => s.label === 'Тренировки')?.value).toBe('2');
    expect(data.stats.find((s) => s.label === 'Тоннаж')?.value).toBe('2,6 т');
    expect(data.lines.join(' ')).toContain('Мышцы:');
    expect(data.lines.join(' ')).toContain('Жим штанги лёжа');
    const empty = buildPeriodShareData([], 'пусто');
    expect(empty.lines[0]).toContain('Пока нет данных');
    expect(JSON.stringify(empty)).not.toMatch(/NaN|Infinity/);
  });

  it('drawShareCard рисует на 2D-контексте без исключений (упрощённый мок)', () => {
    const calls: string[] = [];
    const ctx: any = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: () => calls.push('fillRect'),
      beginPath: () => calls.push('beginPath'),
      moveTo: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => calls.push('fill'),
      stroke: () => calls.push('stroke'),
      fillText: (t: string) => calls.push(`text:${t}`),
      measureText: (t: string) => ({ width: t.length * 10 }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    drawShareCard(ctx, buildWorkoutShareData(mk('2026-12-15')), 1080, 1350);
    expect(calls).toContain('text:HEALTH ENGINE · ТРЕНИРОВКИ');
    expect(calls.some((c) => c.includes('Жим штанги лёжа'))).toBe(true);
  });

  it('империал: тоннаж, вес подхода и e1RM в lb, пустое состояние честное', () => {
    seedProfile('imperial');
    const data = buildWorkoutShareData(mk('2026-12-15', 80, 8, 0));
    expect(data.stats.find((s) => s.label === 'Тоннаж')?.value).toBe('2 822 lb');
    expect(data.lines[0]).toContain('Жим штанги лёжа: 176.4 lb × 8');
    expect(JSON.stringify(data)).not.toMatch(/NaN|Infinity|undefined|кг/);

    const period = buildPeriodShareData([mk('2026-12-15'), mk('2026-12-17')], '14.12–20.12', {
      title: 'Неделя в цифрах',
    });
    expect(period.stats.find((s) => s.label === 'Тоннаж')?.value).toBe('5 644 lb');
    const joined = period.lines.join(' ');
    expect(joined).toContain('176.4 lb × 8');
    expect(joined).toContain('e1RM 222.7 lb');
    expect(joined).not.toContain('кг');

    const empty = buildPeriodShareData([], 'пусто');
    expect(empty.lines[0]).toContain('Пока нет данных');
    expect(empty.stats.find((s) => s.label === 'Тоннаж')?.value).toBe('0 lb');
    expect(JSON.stringify(empty)).not.toMatch(/NaN|Infinity/);

    const calls: string[] = [];
    const ctx: any = {
      save: () => {},
      restore: () => {},
      fillRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillText: (t: string) => calls.push(`text:${t}`),
      measureText: (t: string) => ({ width: t.length * 10 }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    drawShareCard(ctx, data, 1080, 1350);
    expect(calls.some((c) => c.includes('176.4 lb × 8'))).toBe(true);
    expect(calls.some((c) => c.includes('2 822 lb'))).toBe(true);
  });
});
