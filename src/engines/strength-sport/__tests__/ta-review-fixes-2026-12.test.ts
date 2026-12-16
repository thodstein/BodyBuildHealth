/**
 * ta-review-fixes-2026-12.test.ts — регрессионные проверки финальных фиксов ревью:
 * custom/CSV id не дают ложных «демо-весов», печать использует канонический wlMeetPlan,
 * импорт JSON отклоняет битые workSets, замена на custom-id не помечается placeholder.
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthCsv, buildStrengthPrintHtml } from '../strength-sport-export';
import { importPlanCsv, importPlanJson, exportPlanJson, PLAN_IO_FORMAT } from '../strength-sport-plan-io.engine';
import { usedPlaceholderKeysForPlan } from '../strength-sport-pool.engine';
import { replaceExerciseInPlan, suggestExerciseAlternatives } from '../strength-sport-exercise-replace.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

function fullPlan(): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 160, frontSquat: 140, deadlift: 180, overheadPress: 70 },
  } as any) as StrengthSportPlan;
}

describe('Review-фиксы: placeholder-детект и custom/CSV упражнения', () => {
  it('неизвестный/custom id не считается placeholder (не возвращает дефолтный backSquat)', () => {
    const weeks: any = [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            sessionTag: 'strength_day',
            character: 'тяж',
            exercises: [
              {
                id: 'рывок_классический',
                name: 'Рывок',
                sets: 1,
                reps: '3',
                rir: 2,
                weight: 80,
                workSets: [{ reps: 3, rir: 2, weight: 80 }],
              },
              {
                id: 'custom_exercise',
                name: 'Custom',
                sets: 1,
                reps: '5',
                rir: 2,
                weight: 40,
                workSets: [{ reps: 5, rir: 2, weight: 40 }],
              },
            ],
          },
        ],
      },
    ];
    expect(usedPlaceholderKeysForPlan(weeks, {})).toEqual([]);
    // Канонический id без ПМ по-прежнему ловится
    weeks[0].sessions[0].exercises.push({
      id: 'snatch',
      name: 'Рывок',
      sets: 1,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [{ reps: 3, rir: 2, weight: 80 }],
    });
    expect(usedPlaceholderKeysForPlan(weeks, {})).toEqual(['snatch']);
  });

  it('CSV-импорт: явные веса, workMax пуст — usedPlaceholderWorkMax не выставляется, печать без «Демо-веса»', () => {
    const src = fullPlan();
    const csv = buildStrengthCsv(src);
    const res = importPlanCsv(csv, { mode: 'weightlifting' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.workMax).toEqual({});
    expect(res.plan.usedPlaceholderWorkMax).toBeUndefined();
    const html = buildStrengthPrintHtml(res.plan);
    expect(html).not.toContain('Демо-веса');
    // exercises из CSV имеют не-канонические id (слаги имён) — helper не даёт ложных ключей
    expect(usedPlaceholderKeysForPlan(res.plan.weeksData, res.plan.workMax)).toEqual([]);
  });

  it('замена на custom-id: вес сохранён, а helper не помечает план как placeholder', () => {
    const plan = fullPlan();
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    expect(ex).toBeTruthy();
    const res = replaceExerciseInPlan(
      plan,
      { week: plan.weeksData[0].week, day: plan.weeksData[0].sessions[0].day, exerciseId: ex.id },
      { id: 'custom_belt_squat', name: 'Присед с поясом' },
    );
    expect(res.ok).toBe(true);
    if (!res.ok || !res.plan) return;
    expect(res.plan.usedPlaceholderWorkMax).toBeUndefined();
    expect(usedPlaceholderKeysForPlan(res.plan.weeksData, res.plan.workMax)).toEqual([]);
    expect(buildStrengthPrintHtml(res.plan)).not.toContain('Демо-веса');
  });

  it('альтернативы замены несут каталог group/pattern', () => {
    const plan = fullPlan();
    const ex = plan.weeksData[0].sessions[0].exercises[0];
    const alts = suggestExerciseAlternatives(ex);
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.every((a) => typeof a.id === 'string' && a.id !== ex.id)).toBe(true);
    expect(alts.some((a) => typeof a.pattern === 'string' && a.pattern.length > 0)).toBe(true);
  });
});

describe('Review-фиксы: печать берёт канонический wlMeetPlan (2ч/прогноз)', () => {
  it('строка «Попытки» в печати = plan.wlMeetPlan, а не пересчёт без weighInHours', () => {
    const plan = fullPlan() as any;
    plan.wlMeetPlan = {
      strategy: 'balanced',
      snatch: { opener: 77, second: 84, third: 91, target: 91, warmup: [] },
      cleanJerk: { opener: 97, second: 104, third: 111, target: 111, warmup: [] },
      total: 202,
    };
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('рывок 77/84/91');
    expect(html).toContain('толчок 97/104/111');
    expect(html).toContain('тотал 202кг');
  });
});

describe('Review-фиксы: импорт JSON отклоняет битые workSets', () => {
  const wrap = (planPatch: any) =>
    JSON.stringify({
      format: PLAN_IO_FORMAT,
      version: 1,
      unit: 'kg',
      exportedAt: '2026-12-16T00:00:00Z',
      plan: planPatch,
    });

  it('workSets:[null] → ok:false с понятной ошибкой', () => {
    const plan: any = JSON.parse(exportPlanJson(fullPlan()));
    const ex = plan.plan.weeksData[0].sessions[0].exercises[0];
    ex.workSets = [null];
    const res = importPlanJson(wrap(plan.plan));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/workSets\[0\]/);
  });

  it('workSet без числовых reps/weight → ошибка; числовые строки нормализуются', () => {
    const base: any = JSON.parse(exportPlanJson(fullPlan()));
    const broken = JSON.parse(JSON.stringify(base.plan));
    broken.weeksData[0].sessions[0].exercises[0].workSets[0].weight = 'abc';
    expect(importPlanJson(wrap(broken)).ok).toBe(false);

    const norm = JSON.parse(JSON.stringify(base.plan));
    const ws0 = norm.weeksData[0].sessions[0].exercises[0].workSets[0];
    ws0.reps = String(ws0.reps);
    ws0.weight = String(ws0.weight);
    const res = importPlanJson(wrap(norm));
    expect(res.ok).toBe(true);
    if (res.ok) {
      const ex = res.plan.weeksData[0].sessions[0].exercises[0];
      expect(typeof ex.workSets[0].reps).toBe('number');
      expect(typeof ex.workSets[0].weight).toBe('number');
      expect(ex.sets).toBe(ex.workSets.length);
    }
  });
});
