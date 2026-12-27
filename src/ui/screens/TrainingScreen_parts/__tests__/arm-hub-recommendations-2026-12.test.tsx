/**
 * arm-hub-recommendations-2026-12.test.tsx — wave 9:
 *  - карточка «📋 Рекомендации ARM» в хабе (buildArmRecommendations): свёрнута
 *    по умолчанию, пустой хаб → честные data-gap пункты, секции и сводка;
 *  - слабый план + дневник (behind) → plan-пункты и sets-behind;
 *  - красная готовность (P1 сон) → readiness-red первым (stop/recovery);
 *  - WAF-профиль (возраст/вес/пол) → заметки WAF;
 *  - без согласия red-flags/P1 не утекают в карточку; битый storage не роняет.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

const CONSENT_KEY = 'he_arm_consent_v1';
const REDFLAGS_KEY = 'he_arm_diag_redflags';
const P1_KEY = 'he_arm_diagnostics_hub_p1';

const weakPlan = {
  level: 'intermediate',
  discipline: 'armwrestling',
  goal: 'strength',
  weeks: [
    {
      week: 1,
      sessions: [
        {
          day: 1,
          sessionTag: 'TablePronation',
          exercises: [
            {
              exerciseId: 'pronation_cable',
              name: 'Пронация',
              muscle: 'pronators',
              sets: 1,
              repsRange: [8, 10],
              rir: 2,
            },
          ],
        },
      ],
    },
  ],
};

const multiWeekPlan = {
  level: 'intermediate',
  discipline: 'armwrestling',
  goal: 'strength',
  weeks: [
    {
      week: 1,
      sessions: [
        {
          day: 1,
          sessionTag: 'TablePronation',
          exercises: [
            {
              exerciseId: 'pronation_cable',
              name: 'Пронация',
              muscle: 'pronators',
              sets: 3,
              repsRange: [8, 10],
              rir: 2,
            },
            {
              exerciseId: 'wrist_curl',
              name: 'Сгибание кисти',
              muscle: 'wrist_flexors',
              sets: 3,
              repsRange: [8, 10],
              rir: 2,
            },
          ],
        },
      ],
    },
    {
      week: 2,
      sessions: [
        {
          day: 1,
          sessionTag: 'TablePronation',
          exercises: [
            {
              exerciseId: 'pronation_cable',
              name: 'Пронация',
              muscle: 'pronators',
              sets: 3,
              repsRange: [8, 10],
              rir: 2,
            },
          ],
        },
      ],
    },
  ],
};

const twoWeekSinglePlan = {
  ...multiWeekPlan,
  weeks: [
    {
      week: 1,
      sessions: [
        {
          day: 1,
          sessionTag: 'TablePronation',
          exercises: [
            {
              exerciseId: 'pronation_cable',
              name: 'Пронация',
              muscle: 'pronators',
              sets: 3,
              repsRange: [8, 10],
              rir: 2,
            },
          ],
        },
      ],
    },
    {
      week: 2,
      sessions: [
        {
          day: 1,
          sessionTag: 'TablePronation',
          exercises: [
            {
              exerciseId: 'pronation_cable',
              name: 'Пронация',
              muscle: 'pronators',
              sets: 3,
              repsRange: [8, 10],
              rir: 2,
            },
          ],
        },
      ],
    },
  ],
};

const card = (): HTMLElement | null => document.querySelector('[data-arm="recommendations"]') as HTMLElement | null;
const recItems = (): HTMLElement[] => Array.from(document.querySelectorAll('[data-arm="rec-item"]')) as HTMLElement[];
const recItem = (id: string): HTMLElement | null =>
  document.querySelector(`[data-rec-id="${id}"]`) as HTMLElement | null;

beforeEach(() => {
  localStorage.clear();
});

describe('ArmDiagnosticsHub: wave 9 — «📋 Рекомендации ARM»', () => {
  it('пустой хаб: карточка есть, свёрнута по умолчанию, честные data-gap пункты и сводка', () => {
    render(<ArmDiagnosticsHub />);
    const c = card();
    expect(c).not.toBeNull();
    expect(c!.textContent).toContain('📋 Рекомендации ARM');
    const head = c!.querySelector('.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(c!.querySelector('.ad-sec-sum')!.textContent).toMatch(/^\d+ пунктов/);

    const summary = document.querySelector('[data-arm="rec-summary"]') as HTMLElement;
    expect(summary).not.toBeNull();
    expect(summary.textContent).toContain('Рекомендаций ARM:');
    expect(summary.textContent).toContain('info');

    const ids = ['data-plan', 'data-set-feedback', 'data-readiness', 'data-acwr', 'data-waf', 'data-pain'];
    for (const id of ids) {
      const el = recItem(id);
      expect(el, id).not.toBeNull();
      expect(el!.getAttribute('data-section')).toBe('data');
      expect(el!.getAttribute('data-severity')).toBe('info');
      expect(el!.getAttribute('data-priority')).toBe('3');
    }
    expect(recItems()).toHaveLength(ids.length);
    expect(c!.textContent).toContain('заполните');
    // при наличии пунктов data-gap заглушка не показывается
    expect(document.querySelector('[data-arm="rec-empty"]')).toBeNull();
    const dataSection = document.querySelector('[data-arm="rec-section"][data-section="data"]') as HTMLElement;
    expect(dataSection).not.toBeNull();
    expect(dataSection.querySelectorAll('[data-arm="rec-item"]').length).toBe(ids.length);
  });

  it('слабый план + дневник (behind) → plan-пункты и sets-behind, секции сгруппированы', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const anchor = shiftIsoDate(localIsoDate(), -10);
    localStorage.setItem('he_arm_plan_built_at', anchor);
    localStorage.setItem('he_arm_plan_saved', JSON.stringify({ plan: weakPlan }));
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: anchor,
          exercises: [
            {
              exerciseName: 'Пронация',
              exerciseId: 'pronation_cable',
              muscleGroup: 'pronators',
              sets: [{ weightKg: 10, reps: 9, rir: 0, rpe: 10 }],
            },
          ],
        },
      ]),
    );
    render(<ArmDiagnosticsHub />);
    const c = card();
    expect(c).not.toBeNull();

    const band = recItem('plan-band');
    expect(band).not.toBeNull();
    expect(band!.getAttribute('data-section')).toBe('plan');
    expect(band!.getAttribute('data-severity')).toBe('warn');
    expect(band!.textContent).toContain('План ARM:');

    const behind = recItem('sets-behind');
    expect(behind).not.toBeNull();
    expect(behind!.getAttribute('data-section')).toBe('technique');
    expect(behind!.getAttribute('data-severity')).toBe('warn');
    expect(behind!.textContent).toContain('Пронация');
    expect(behind!.textContent).toContain('обратная связь по подходам');
    expect(behind!.textContent).not.toContain('arm-set-feedback');

    const techSection = document.querySelector('[data-arm="rec-section"][data-section="technique"]') as HTMLElement;
    expect(techSection).not.toBeNull();
    expect(techSection.querySelector('[data-rec-id="sets-behind"]')).not.toBeNull();
    const planSection = document.querySelector('[data-arm="rec-section"][data-section="plan"]') as HTMLElement;
    expect(planSection).not.toBeNull();
    expect(planSection.querySelector('[data-rec-id="plan-band"]')).not.toBeNull();

    // порядок пунктов: warn (priority 2) раньше info (priority 3)
    const priorities = recItems().map((el) => Number(el.getAttribute('data-priority')));
    expect(priorities).toContain(2);
    expect(priorities.indexOf(2)).toBeLessThan(priorities.indexOf(3));
    expect(c!.querySelector('.ad-sec-sum')!.textContent).toMatch(/\d+ пунктов/);
  });

  it('готовность red (сон из P1) → readiness-red первым, stop/recovery, без краша', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(P1_KEY, JSON.stringify({ sleepHours: '4' }));
    render(<ArmDiagnosticsHub />);
    const red = recItem('readiness-red');
    expect(red).not.toBeNull();
    expect(red!.getAttribute('data-section')).toBe('recovery');
    expect(red!.getAttribute('data-severity')).toBe('stop');
    expect(red!.getAttribute('data-priority')).toBe('1');
    expect(red!.textContent).toContain('Готовность красная');
    expect(red!.textContent).toContain('Сон 4');
    expect(red!.textContent).toContain('источник: готовность');
    expect(red!.textContent).not.toContain('arm-readiness');
    // stop-пункт первый по сортировке
    expect(recItems()[0].getAttribute('data-rec-id')).toBe('readiness-red');
    // остальные пробелы данных остаются честными info-пунктами
    expect(recItem('data-plan')).not.toBeNull();
    expect(card()!.querySelector('.ad-sec-sum')!.textContent).toContain('есть стоп');
  });

  it('WAF-профиль (возраст/вес/пол из he_profile_v2) → заметки WAF в карточке', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { personal: { age: 13, weight: 40, sex: 'male' } } }),
    );
    render(<ArmDiagnosticsHub />);
    const eligibility = recItem('waf-eligibility');
    expect(eligibility).not.toBeNull();
    expect(eligibility!.getAttribute('data-section')).toBe('plan');
    expect(eligibility!.getAttribute('data-severity')).toBe('warn');
    expect(eligibility!.textContent).toContain('WAF');
    expect(eligibility!.textContent).toContain('источник: WAF 2026');
    expect(eligibility!.textContent).not.toContain('arm-waf-2026');
    expect(recItem('waf-multi-entry')).not.toBeNull();
  });

  it('многонедельный план с he_arm_plan_built_at: факт недели 1 даёт sets-behind/sets-missed, не sets-no-data', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const today = localIsoDate();
    const anchor = shiftIsoDate(today, -10); // неделя 1 завершена, неделя 2 ещё идёт
    localStorage.setItem('he_arm_plan_built_at', anchor);
    localStorage.setItem('he_arm_plan_saved', JSON.stringify({ plan: multiWeekPlan }));
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: anchor,
          exercises: [
            {
              exerciseName: 'Пронация',
              exerciseId: 'pronation_cable',
              muscleGroup: 'pronators',
              sets: [
                { weightKg: 10, reps: 9, rir: 0, rpe: 10 },
                { weightKg: 10, reps: 9, rir: 0, rpe: 10 },
                { weightKg: 10, reps: 9, rir: 0, rpe: 10 },
              ],
            },
            {
              exerciseName: 'Сгибание кисти',
              exerciseId: 'wrist_curl',
              muscleGroup: 'wrist_flexors',
              sets: [{ weightKg: 10, reps: 9, rir: 2 }],
            },
          ],
        },
      ]),
    );
    render(<ArmDiagnosticsHub />);
    const behind = recItem('sets-behind');
    expect(behind).not.toBeNull();
    expect(behind!.textContent).toContain('Пронация');
    const missed = recItem('sets-missed');
    expect(missed).not.toBeNull();
    expect(missed!.textContent).toContain('Сгибание кисти');
    expect(recItem('sets-no-data')).toBeNull();
  });

  it('будущая неделя плана не считается пробелом данных, когда текущие недели on track', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const today = localIsoDate();
    const anchor = shiftIsoDate(today, -10); // неделя 1 завершена, неделя 2 ещё идёт
    localStorage.setItem('he_arm_plan_built_at', anchor);
    localStorage.setItem('he_arm_plan_saved', JSON.stringify({ plan: twoWeekSinglePlan }));
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: anchor,
          exercises: [
            {
              exerciseName: 'Пронация',
              exerciseId: 'pronation_cable',
              muscleGroup: 'pronators',
              sets: [
                { weightKg: 10, reps: 9, rir: 2 },
                { weightKg: 10, reps: 9, rir: 2 },
                { weightKg: 10, reps: 9, rir: 2 },
              ],
            },
          ],
        },
      ]),
    );
    render(<ArmDiagnosticsHub />);
    expect(recItem('sets-no-data')).toBeNull();
    expect(recItem('sets-behind')).toBeNull();
    expect(recItem('sets-missed')).toBeNull();
    expect(recItem('data-set-feedback')).toBeNull();
  });

  it('WAF-профиль без явного пола не строит WAF-заметки (честный data-gap)', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { personal: { age: 65, weight: 70 } } }));
    render(<ArmDiagnosticsHub />);
    expect(recItem('data-waf')).not.toBeNull();
    expect(recItem('waf-eligibility')).toBeNull();
    expect(recItem('waf-approx')).toBeNull();
    expect(recItem('waf-multi-entry')).toBeNull();
  });

  it('без согласия red-flags и P1-сон не утекают в карточку рекомендаций', () => {
    localStorage.setItem(REDFLAGS_KEY, JSON.stringify([{ date: '2026-12-01', ids: ['pain'] }]));
    localStorage.setItem(P1_KEY, JSON.stringify({ sleepHours: '4', painElbow: '8' }));
    render(<ArmDiagnosticsHub />);
    const c = card();
    expect(c).not.toBeNull();
    expect(c!.textContent).not.toContain('Острая боль');
    expect(c!.textContent).not.toContain('Сон 4');
    expect(recItem('readiness-red')).toBeNull();
    expect(recItem('pain-stop')).toBeNull();
    expect(recItem('pain-deload')).toBeNull();
    expect(recItem('data-readiness')).not.toBeNull();
    // без согласия health-ключи не перезаписаны/не удалены
    expect(localStorage.getItem(REDFLAGS_KEY)).toContain('pain');
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
  });

  it('битый storage (план/профиль/дневник) не роняет хаб: карточка и data-gap на месте', () => {
    localStorage.setItem('he_arm_plan_saved', '{bad json');
    localStorage.setItem('he_profile_v2', 'not json');
    localStorage.setItem('he_workout_log_v2', '{"not":"array"}');
    render(<ArmDiagnosticsHub />);
    expect(card()).not.toBeNull();
    expect(recItem('data-plan')).not.toBeNull();
    expect(recItem('data-waf')).not.toBeNull();
    expect(document.querySelector('[data-arm="rec-summary"]')).not.toBeNull();
    expect(recItems().length).toBeGreaterThan(0);
  });
});
