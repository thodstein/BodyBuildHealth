/**
 * combat-progress-hub-i18n-2026-12-26.test.tsx — P1-1 (продолжение): RU/EN-слой
 * экрана «Прогресс» (cb-progress-hub.tsx).
 *
 * RU по умолчанию остаётся байт-в-байт (шапка, «Назад», заголовки карточек,
 * пустые состояния); при he_locale_v1=en до рендера появляются честные EN-строки
 * хрома, включая заполненные блоки (adherence, e1RM, вес, готовность/история,
 * HRV, ACWR). Заметки движка (combat-progress-hub.ts) намеренно остаются
 * RU-fallback — их мы не подменяем выдуманным английским.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { CbProgressHub } from '../cb-progress-hub';
import { setLocale } from '../combat-i18n';
import { COMBAT_1RM_KEY } from '../../../../engines/combat/combat-1rm-journal';
import { COMBAT_WIGHINS_KEY } from '../../../../engines/combat/combat-measurements.engine';
import {
  COMBAT_READINESS_KEY,
  COMBAT_READINESS_HISTORY_KEY,
  type CombatReadinessCheckin,
  type CombatReadinessHistoryEntry,
} from '../../../../engines/combat/combat-readiness.engine';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const TODAY = '2026-01-16';

// Локаль в combat-i18n читается при импорте модуля, поэтому (как в
// combat-p3-i18n) тест пишет he_locale_v1 в localStorage и переключает store.
const setTestLocale = (loc: 'ru' | 'en') => {
  if (loc === 'en') {
    try {
      localStorage.setItem('he_locale_v1', 'en');
    } catch {
      /* ignore */
    }
    setLocale('en');
  } else {
    setLocale('ru');
    try {
      localStorage.removeItem('he_locale_v1');
    } catch {
      /* ignore */
    }
  }
};

const entry = (
  date: string,
  score: number,
  level: CombatReadinessHistoryEntry['level'],
): CombatReadinessHistoryEntry => ({
  date,
  score,
  level,
});

const mkCheckin = (date: string, over: Partial<CombatReadinessCheckin> = {}): CombatReadinessCheckin => ({
  date,
  sleepHours: 8,
  soreness010: 0,
  energy010: 8,
  stress010: 0,
  ...over,
});

const isoDay = (offset: number): string => new Date(Date.UTC(2025, 11, 1 + offset)).toISOString().slice(0, 10);

const mkPlan = (): CombatPlan =>
  buildCombatPlan({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    startDate: '2026-01-05',
    bodyweight: 82,
    weightClassLimitKg: 77,
  } as any);

/** Заполненные журналы: план + чек-ин/история готовности + 1ПМ + вес + HRV + sRPE. */
function seedPopulated(): void {
  localStorage.setItem('he_combat_plans_v1', JSON.stringify([mkPlan()]));
  localStorage.setItem(COMBAT_READINESS_KEY, JSON.stringify(mkCheckin(TODAY)));
  localStorage.setItem(
    COMBAT_READINESS_HISTORY_KEY,
    JSON.stringify([entry('2026-01-10', 45, 'red'), entry('2026-01-13', 79, 'yellow'), entry(TODAY, 100, 'green')]),
  );
  localStorage.setItem(
    COMBAT_1RM_KEY,
    JSON.stringify([
      { date: '2026-01-05', exerciseId: 'bench_bar', weightKg: 100, reps: 1, source: 'test_week' },
      { date: '2026-01-12', exerciseId: 'bench_bar', weightKg: 102.5, reps: 3, source: 'test_week' },
    ]),
  );
  localStorage.setItem(
    COMBAT_WIGHINS_KEY,
    JSON.stringify([
      { date: '2026-01-05', weightKg: 82.0 },
      { date: '2026-01-08', weightKg: 81.6 },
      { date: '2026-01-12', weightKg: 81.2 },
      { date: '2026-01-15', weightKg: 80.8 },
    ]),
  );
  localStorage.setItem('he_hrv_log', JSON.stringify([60, 62, 61, 63, 62, 64, 63]));
  localStorage.setItem(
    'he_srpe_sessions',
    JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ date: isoDay(i), sRPE: i < 20 ? 5 : 8, durationMin: 60 }))),
  );
}

beforeEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
  setTestLocale('ru');
});

afterEach(() => {
  cleanup();
  setTestLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* приватный режим */
  }
});

describe('CbProgressHub i18n · RU по умолчанию', () => {
  it('пустой экран: шапка, «Назад», заголовки карточек и честные пустые состояния — как раньше', () => {
    const { container } = render(<CbProgressHub onBack={() => {}} />);
    const back = container.querySelector('[data-cb="progress-back"]') as HTMLButtonElement;
    expect(back.textContent).toBe('← Назад');
    expect(back.getAttribute('aria-label')).toBe('Назад к планировщику');

    const text = container.textContent || '';
    expect(container.querySelector('[data-cb="progress-head"]')!.textContent).toContain('📈 Прогресс');
    expect(text).toContain('e1RM · вес и весогонка · готовность и HRV · ACWR · план vs факт · сегодня');
    expect(text).toContain('План vs факт');
    expect(text).toContain('adherence: закрытые плановые дни по дневнику тренировок');
    expect(text).toContain('Сила · e1RM');
    expect(text).toContain('Вес и весогонка');
    expect(text).toContain('Готовность и HRV');
    expect(text).toContain('Нагрузка · ACWR');
    expect(text).toContain(
      'Пока нет данных для прогресса — выполните тренировку, запишите 1ПМ, вес или чек-ин готовности.',
    );
    expect(text).toContain('План не выбран — adherence появится после выбора программы или сборки плана.');
    expect(text).toContain(
      'Пока нет данных 1ПМ — запишите результат тестовой недели или добавьте вручную в журнал 1ПМ.',
    );
    expect(text).toContain('Пока нет замеров веса — добавьте вес в замерах лагеря, и здесь появится динамика.');
    expect(text).toContain('Пока нет HRV-замеров — утренний RMSSD появится здесь после записи.');
  });

  it('заполненные блоки: RU-подписи «Готовность», «среднее за 7 дн.», тренд и единицы', () => {
    seedPopulated();
    const { container } = render(<CbProgressHub todayIso={TODAY} />);
    const verdict = container.querySelector('[data-cb="progress-readiness-verdict"]')!;
    expect(verdict.querySelector('.cb-progress-row')!.textContent).toContain('Готовность 100/100 · зелёная');
    expect(verdict.querySelector('.cb-progress-row')!.textContent).toContain('сон 8 ч');
    expect(verdict.textContent).toContain('объём ×1 · RIR 0 · вес ×1');
    expect(container.querySelector('[data-cb="progress-readiness-avg7d"]')!.textContent).toBe('среднее за 7 дн.: 74.7');
    expect(container.querySelector('[data-cb="progress-readiness-trend"]')!.textContent).toBe('↑ растёт');
    expect(container.querySelector('[data-cb="progress-e1rm-best"]')!.textContent).toBe('113 кг');
    expect(container.querySelector('[data-cb="progress-weight-latest"]')!.textContent).toContain('80.8 кг');
    expect(container.querySelector('[data-cb="progress-weight-cut"]')!.textContent).toContain('Темп сгонки:');
    expect(container.querySelector('[data-cb="progress-weight-cut"]')!.textContent).toContain('кг/нед');
    expect(container.querySelector('[data-cb="progress-weight-deviation"]')!.textContent).toMatch(
      / · план [\d.]+ кг · факт [\d.]+ кг/,
    );
    expect(container.querySelector('[data-cb="progress-acwr-latest"]')!.textContent).toMatch(/ACWR \d\.\d\d · /);
  });
});

describe('CbProgressHub i18n · EN (he_locale_v1=en до рендера)', () => {
  it('пустой экран: EN-хром без RU-строк тех же поверхностей', () => {
    setTestLocale('en');
    const { container } = render(<CbProgressHub onBack={() => {}} />);
    const back = container.querySelector('[data-cb="progress-back"]') as HTMLButtonElement;
    expect(back.textContent).toBe('← Back');
    expect(back.getAttribute('aria-label')).toBe('Back to planner');

    const text = container.textContent || '';
    expect(container.querySelector('[data-cb="progress-head"]')!.textContent).toContain('📈 Progress');
    expect(text).toContain('e1RM · weight & weight cut · readiness & HRV · ACWR · plan vs fact · today');
    expect(text).toContain('Plan vs fact');
    expect(text).toContain('adherence: planned days closed by the workout log');
    expect(text).toContain('Strength · e1RM');
    expect(text).toContain('best estimated 1RM from the log (Epley) — no standards');
    expect(text).toContain('Weight & weight cut');
    expect(text).toContain('weigh-in log · cut rate · deviation from plan');
    expect(text).toContain('Readiness & HRV');
    expect(text).toContain('check-in for today · HRV is a guide, not a medical forecast');
    expect(text).toContain('Load · ACWR');
    expect(text).toContain('7/28 days by sRPE × minutes · a guide, not an injury forecast');
    expect(text).toContain('No progress data yet — log a workout, a 1RM, a weigh-in or a readiness check-in.');
    expect(text).toContain('No plan selected — adherence will appear after choosing a program or building a plan.');
    expect(text).toContain('No 1RM data yet — record a test-week result or add one manually to the 1RM log.');
    expect(text).toContain('No weigh-ins yet — add your weight in camp measurements and trends will appear here.');
    expect(text).toContain('No HRV readings yet — morning RMSSD will appear here after you log it.');

    expect(text).not.toContain('📈 Прогресс');
    expect(text).not.toContain('← Назад');
    expect(text).not.toContain('Назад к планировщику');
    expect(text).not.toContain('План vs факт');
    expect(text).not.toContain('Сила · e1RM');
    expect(text).not.toContain('Вес и весогонка');
    expect(text).not.toContain('Готовность и HRV');
    expect(text).not.toContain('Нагрузка · ACWR');
    expect(text).not.toContain('Пока нет данных для прогресса');
    expect(text).not.toContain('Пока нет данных 1ПМ');
    expect(text).not.toContain('Пока нет замеров веса');
  });

  it('заполненные блоки: adherence, e1RM, вес, готовность/история, HRV и ACWR — на EN', () => {
    setTestLocale('en');
    seedPopulated();
    const { container } = render(<CbProgressHub todayIso={TODAY} />);

    // 1. Adherence: план из storage, тренировок нет → EN-пустое состояние, чипы недель и прогресс плана.
    const adherence = container.querySelector('[data-cb="progress-adherence"]')!;
    expect(adherence.textContent).toContain(
      'No workouts in the log yet — adherence will appear after the first completed day.',
    );
    expect(adherence.textContent).not.toContain('Пока нет тренировок');
    const chips = Array.from(adherence.querySelectorAll('[data-cb-week]')) as HTMLElement[];
    expect(chips.length).toBe(4);
    expect(chips[0].textContent).toContain('W1');
    expect(chips[0].textContent).not.toContain('Н1');
    expect(chips.some((c) => /^Week \d+ · /.test(c.getAttribute('title') || ''))).toBe(true);
    expect(adherence.textContent).not.toMatch(/Неделя \d/);
    const week = container.querySelector('[data-cb="progress-adherence-week"]');
    expect(week).toBeTruthy();
    expect(week!.textContent).toMatch(/Current week 2 of 4/);
    expect(week!.textContent).not.toContain('Сейчас неделя');
    expect(week!.textContent).not.toMatch(/[А-Яа-яЁё]/);

    // 2. e1RM: единицы кг→kg, подпись лучший/последний и тренд.
    const e1rm = container.querySelector('[data-cb="progress-e1rm"]')!;
    expect(e1rm.querySelector('[data-cb="progress-e1rm-best"]')!.textContent).toBe('113 kg');
    const e1rmTrend = e1rm.querySelector('[data-cb="progress-e1rm-trend"]')!;
    expect(e1rmTrend.getAttribute('data-trend')).toBe('up');
    expect(e1rmTrend.textContent).toMatch(/^↑ \+[\d.]+ kg/);
    expect(e1rmTrend.textContent).not.toContain('кг');
    expect(e1rm.textContent).toContain('best: 102.5 kg × 3 (2026-01-12) · latest: 113 kg (2026-01-12)');
    expect(e1rm.textContent).not.toContain('лучший:');
    expect(e1rm.querySelector('svg[data-spark="e1rm"]')!.getAttribute('aria-label')).toMatch(
      /^e1RM .+: 2 measurements$/,
    );

    // 3. Вес и весогонка: цель, количество замеров, темп, отклонение (префикс-заметка движка остаётся RU).
    const weight = container.querySelector('[data-cb="progress-weight"]')!;
    expect(weight.querySelector('[data-cb="progress-weight-latest"]')!.textContent).toContain('80.8 kg');
    expect(weight.textContent).toContain('Target: 77.0 kg');
    expect(weight.textContent).toContain('4 weigh-ins');
    expect(weight.textContent).not.toContain('Цель: 77.0 кг');
    const cut = weight.querySelector('[data-cb="progress-weight-cut"]')!;
    expect(cut.textContent).toContain('Cut rate:');
    expect(cut.textContent).toContain('kg/week');
    expect(cut.textContent).not.toContain('Темп сгонки');
    expect(cut.textContent).not.toContain('кг/нед');
    const deviation = weight.querySelector('[data-cb="progress-weight-deviation"]')!;
    expect(deviation.textContent).toMatch(/ · plan [\d.]+ kg · actual [\d.]+ kg/);
    expect(deviation.textContent).not.toContain(' · план ');
    expect(deviation.textContent).not.toContain(' · факт ');
    expect(weight.querySelector('svg[data-spark="weight"]')!.getAttribute('aria-label')).toBe('Weight: 4 weigh-ins');

    // 4. Готовность и история: вердикт, множители, среднее и тренд.
    const verdict = container.querySelector('[data-cb="progress-readiness-verdict"]')!;
    const verdictRow = verdict.querySelector('.cb-progress-row')!.textContent || '';
    expect(verdictRow).toContain('Readiness 100/100 · green');
    expect(verdictRow).toContain('sleep 8 h');
    expect(verdictRow).not.toContain('Готовность');
    expect(verdictRow).not.toContain('зелёная');
    expect(verdictRow).not.toContain('сон 8 ч');
    expect(verdict.textContent).toContain('volume ×1 · RIR 0 · load ×1');
    expect(verdict.textContent).not.toContain('объём ×1');

    const history = container.querySelector('[data-cb="progress-readiness-history"]')!;
    expect(history.querySelector('[data-cb="progress-readiness-avg7d"]')!.textContent).toBe('7-day average: 74.7');
    const trend = history.querySelector('[data-cb="progress-readiness-trend"]')!;
    expect(trend.getAttribute('data-trend')).toBe('up');
    expect(trend.textContent).toBe('↑ rising');
    expect(trend.textContent).not.toContain('↑ растёт');
    expect(history.querySelector('svg[data-spark="readiness"]')!.getAttribute('aria-label')).toBe(
      'Readiness trend across check-ins',
    );
    expect(history.querySelector('[data-cb="progress-readiness-history-empty"]')).toBeNull();
    // Заметка движка остаётся RU-fallback (не выдумываем EN для чужих строк).
    expect(history.querySelector('[data-cb="progress-readiness-history-note"]')!.textContent).toContain(
      'ориентир, не медицинская оценка',
    );

    // 5. HRV: мс→ms, оценка и среднее; заметка движка остаётся RU.
    const hrv = container.querySelector('[data-cb="progress-hrv-summary"]')!;
    const hrvMain = hrv.querySelector('.cb-progress-row span')!.textContent || '';
    expect(hrvMain).toMatch(/^HRV 63 ms · (normal|reduced|below baseline)$/);
    expect(hrvMain).not.toContain(' мс');
    const hrvAvg = hrv.querySelectorAll('.cb-progress-row span')[1]!.textContent || '';
    expect(hrvAvg).toMatch(/^avg \d+ ± \d+ ms$/);
    expect(hrvAvg).not.toContain('ср ');
    expect(hrv.textContent).not.toContain(' мс');

    // 6. ACWR: EN-зона и подпись спарклайна; заметка движка остаётся RU.
    const acwr = container.querySelector('[data-cb="progress-acwr"]')!;
    const acwrLatest = acwr.querySelector('[data-cb="progress-acwr-latest"]')!;
    expect(acwrLatest.textContent).toMatch(
      /ACWR \d\.\d\d · (optimal 0\.8–1\.3|borderline 1\.3–1\.5|overload >1\.5|underload <0\.8)/,
    );
    expect(acwrLatest.textContent).not.toMatch(/оптимум|пограничная|перегруз|недогруз/);
    expect(acwr.querySelector('svg[data-spark="acwr"]')!.getAttribute('aria-label')).toMatch(
      /^ACWR 7\/28: \d+ points$/,
    );
    expect(acwr.querySelector('svg[data-spark="acwr"]')!.getAttribute('aria-label')).not.toContain('точек');
  });
});
