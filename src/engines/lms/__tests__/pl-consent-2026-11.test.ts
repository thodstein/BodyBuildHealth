/**
 * pl-consent-2026-11.test.ts — аудит «согласие на изменение плана» (PL-авто).
 *
 * Контракт: длина авторского цикла меняется ТОЛЬКО по явному согласию, а не
 * «молча по умолчанию». Проверяем движок (buildLMSPlan) на явной многонедельной
 * раскладке: без согласия — ошибка, с согласием — запрошенная длина, а недели за
 * пределами исходной раскладки берутся циклически (индекс по модулю), не undefined.
 */
import { describe, expect, it } from 'vitest';
import { LMS_CYCLES, normalizeCycleDirection } from '../../../data/lms-cycles/lms-cycle-index';
import { buildLMSPlan, originalCycleWeeks } from '../lms-builder.engine';

const pmMap = { Присед: 180, 'Жим лежа': 130, 'Становая тяга': 210 };

const explicitCycle = LMS_CYCLES.filter(
  (c) => normalizeCycleDirection(c.meta.direction) !== 'bodybuilding' && (c.weeks?.length ?? 0) > 1,
).sort((a, b) => a.weeks!.length - b.weeks!.length)[0];

describe('согласие на изменение длины исходного цикла (движок)', () => {
  it('без sourceChangeConsent запрошенная длина авторского цикла отклоняется', () => {
    const orig = originalCycleWeeks(explicitCycle);
    expect(() =>
      buildLMSPlan({
        template: explicitCycle,
        pmMap,
        fallbackPm: 80,
        faithful: true,
        progressionEnabled: true,
        weeksOverride: orig + 1,
        requireSourceChangeConsent: true,
      }),
    ).toThrow(/согласи/i);
  });

  it('с согласием длина применяется, а лишние недели раскладываются циклом (без падения)', () => {
    const source = explicitCycle.weeks!;
    const orig = source.length;
    const plan = buildLMSPlan({
      template: explicitCycle,
      pmMap,
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: true,
      weeksOverride: orig + 1,
      requireSourceChangeConsent: true,
      sourceChangeConsent: true,
    });
    expect(plan.weeks).toHaveLength(orig + 1);
    // Неделя orig+1 = первая неделя источника (индекс по модулю), дни совпадают по числу.
    const cycledWeek = plan.weeks[orig];
    expect(cycledWeek.days).toHaveLength(source[0].length);
    expect(cycledWeek.days.map((d) => d.exercises.length)).toEqual(source[0].map((d) => d.exercises.length));
  });

  it('без weeksOverride авторская длина сохраняется и согласие не требуется', () => {
    const plan = buildLMSPlan({
      template: explicitCycle,
      pmMap,
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: true,
      requireSourceChangeConsent: true,
    });
    expect(plan.weeks).toHaveLength(originalCycleWeeks(explicitCycle));
  });
});
