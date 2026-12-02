import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';

const IN = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 2,
  daysPerWeek: 3,
  patternId: 'wl_rolling_3_1',
  startDate: '2026-12-07', // Monday
  workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 110 },
  equipment: ['barbell', 'other'],
} as any;

describe('Rolling 3/1: абсолютный 4-дневный цикл, а не сброс по неделям', () => {
  it('неделя 1: 6 сессий, неделя 2: 5; даты продолжают 3+1 через границу', () => {
    const plan = buildStrengthSportPlan(IN);
    const w1 = plan.weeksData[0].sessions.map((s) => s.date);
    const w2 = plan.weeksData[1].sessions.map((s) => s.date);

    // Пн/Вт/Ср — тренировки, Чт — отдых, Пт/Сб/Вс — снова 3 тренировки.
    expect(w1).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-11', '2026-12-12', '2026-12-13']);
    // Следующий абсолютный день 14 (Пн) — отдых; 15/16/17 — тренировки, 18 — отдых, 19/20 — тренировки.
    expect(w2).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-19', '2026-12-20']);
    expect(w1.length).toBe(6);
    expect(w2.length).toBe(5);
    // Снапшот не занижает неделю слайдером 3: экспорт/частота видят фактический максимум.
    expect(plan.inputSnapshot?.daysPerWeek).toBe(6);
  });
});
