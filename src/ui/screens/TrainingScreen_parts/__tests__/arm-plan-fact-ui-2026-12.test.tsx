/**
 * arm-plan-fact-ui-2026-12.test.tsx — wave 5: глубина «план ↔ факт» в ARM-конструкторе:
 *  - `plan-fact-depth`: тоннаж, средний RIR, adherence, сессии вне плана;
 *  - `set-feedback`: per-exercise строки по сетам/RIR/RPE (behind → missed → ahead)
 *    с подсказками и честное пустое состояние без дневника.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';

beforeEach(() => {
  localStorage.clear();
});

function normName(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

function makePlan(): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      workMax,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

interface PlanGroup {
  name: string;
  plannedSets: number;
  minReps: number;
  rir: number | null;
}

/** Упражнения недели 1, сгруппированные по нормализованному имени (как в движке). */
function week1Groups(plan: any): PlanGroup[] {
  const map = new Map<string, PlanGroup & { occurrences: number }>();
  for (const sess of plan.weeks?.[0]?.sessions || []) {
    for (const ex of sess.exercises || []) {
      const key = normName(ex.name);
      const planned = Number(ex.sets) || 0;
      if (!key || planned <= 0) continue;
      const rr = Array.isArray(ex.repsRange) ? ex.repsRange : [];
      const lower = Number(rr[0]) > 0 ? Number(rr[0]) : 0;
      const rawRir = ex.rir;
      const rirNum =
        rawRir !== null && rawRir !== undefined && rawRir !== '' && Number.isFinite(Number(rawRir))
          ? Number(rawRir)
          : null;
      const g = map.get(key);
      if (!g) {
        map.set(key, {
          name: String(ex.name),
          plannedSets: planned,
          minReps: lower,
          rir: rirNum,
          occurrences: 1,
        });
      } else {
        g.plannedSets += planned;
        g.occurrences += 1;
        if (lower > 0 && (!g.minReps || lower < g.minReps)) g.minReps = lower;
      }
    }
  }
  return Array.from(map.values())
    .filter((g) => g.occurrences === 1)
    .map(({ name, plannedSets, minReps, rir }) => ({ name, plannedSets, minReps, rir }));
}

function seedSavedPlan(plan: any, week1Iso: string) {
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      planStartWeek: week1Iso,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  localStorage.setItem('he_arm_plan_built_at', week1Iso);
}

function openPlanFactCard() {
  fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
  const card = document.querySelector('[data-arm="plan-fact-card"]') as HTMLElement | null;
  expect(card, 'карточка план↔факт').not.toBeNull();
  const head = screen
    .getAllByRole('button', { name: /План vs факт/ })
    .find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, 'заголовок план↔факт').toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  return card!;
}

describe('ARM constructor wave 5: глубина план↔факт и set-feedback', () => {
  it('рендерит тоннаж/RIR/adherence/вне плана и строки behind → missed → ahead', () => {
    const plan = makePlan();
    const week1Iso = shiftIsoDate(localIsoDate(), -10);
    const day1 = shiftIsoDate(week1Iso, 1);
    const day2 = shiftIsoDate(week1Iso, 2);

    const groups = week1Groups(plan);
    const behindG = groups.find((g) => g.rir !== null && g.rir >= 1 && g.plannedSets >= 1);
    const missedG = groups.find((g) => g !== behindG && g.plannedSets >= 2);
    const aheadG = groups.find(
      (g) => g !== behindG && g !== missedG && g.rir !== null && g.rir <= 4 && g.plannedSets >= 1,
    );
    expect(behindG, 'упражнение для behind').toBeTruthy();
    expect(missedG, 'упражнение для missed').toBeTruthy();
    expect(aheadG, 'упражнение для ahead').toBeTruthy();

    const repsFor = (g: PlanGroup) => Math.max(1, g.minReps || 10);
    const behindRir = behindG!.rir! - 1;
    const missedRir = missedG!.rir ?? 2;
    const aheadRir = aheadG!.rir! + 1;
    const missedDone = missedG!.plannedSets - 1;

    const exercises: any[] = [
      {
        exerciseName: behindG!.name,
        sets: Array.from({ length: behindG!.plannedSets }, () => ({
          weightKg: 40,
          reps: repsFor(behindG!),
          rir: behindRir,
        })),
      },
      {
        exerciseName: missedG!.name,
        sets: Array.from({ length: missedDone }, () => ({
          weightKg: 30,
          reps: repsFor(missedG!),
          rir: missedRir,
        })),
      },
      {
        exerciseName: aheadG!.name,
        sets: Array.from({ length: aheadG!.plannedSets }, () => ({
          weightKg: 35,
          reps: repsFor(aheadG!),
          rir: aheadRir,
        })),
      },
    ];
    const sessions = [
      { date: day1, exercises },
      // Сессия с чужим упражнением в окне плана → unmatchedSessions = 1.
      { date: day2, exercises: [{ exerciseName: 'Упражнение вне плана', sets: [{ weightKg: 10, reps: 10, rir: 2 }] }] },
    ];
    // sanity: ровно один факт-сет на каждый запланированный сет, кроме missedDone
    const seededPlanSets = behindG!.plannedSets + missedDone + aheadG!.plannedSets;

    seedSavedPlan(plan, week1Iso);
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));

    render(<ArmAutoConstructor />);
    const card = openPlanFactCard();

    const depth = card.querySelector('[data-arm="plan-fact-depth"]') as HTMLElement | null;
    expect(depth, 'блок глубины план↔факт').not.toBeNull();

    const expectedTonnage =
      40 * repsFor(behindG!) * behindG!.plannedSets +
      30 * repsFor(missedG!) * missedDone +
      35 * repsFor(aheadG!) * aheadG!.plannedSets;
    const rirSum = behindRir * behindG!.plannedSets + missedRir * missedDone + aheadRir * aheadG!.plannedSets;
    const expectedAvgRir = Math.round((rirSum / seededPlanSets) * 100) / 100;

    const totalPlannedAll = (plan.weeks || []).reduce(
      (a: number, wk: any) =>
        a +
        (wk.sessions || []).reduce(
          (x: number, s: any) => x + (s.exercises || []).reduce((y: number, e: any) => y + (Number(e.sets) || 0), 0),
          0,
        ),
      0,
    );
    const week1Planned = (plan.weeks[0].sessions || []).reduce(
      (x: number, s: any) => x + (s.exercises || []).reduce((y: number, e: any) => y + (Number(e.sets) || 0), 0),
      0,
    );
    const expectedAdherence = Math.round((Math.min(week1Planned, seededPlanSets) / totalPlannedAll) * 100);

    expect(depth!.textContent).toContain(`Тоннаж: ${Math.round(expectedTonnage)} кг`);
    expect(depth!.textContent).toContain(`Ср. RIR: ${expectedAvgRir}`);
    expect(depth!.textContent).toContain(`Adherence: ${expectedAdherence}%`);
    expect(depth!.textContent).toContain('Вне плана: 1');

    const rows = Array.from(card.querySelectorAll('[data-arm="set-feedback"] .ad-finding')) as HTMLElement[];
    expect(rows.length).toBe(3);
    expect(rows.map((r) => r.getAttribute('data-status'))).toEqual(['behind', 'missed', 'ahead']);
    expect(rows[0].textContent).toContain(`Н1 · ${behindG!.name}:`);
    expect(rows[0].textContent).toContain('Факт тяжелее плана');
    expect(rows[1].textContent).toContain(`Н1 · ${missedG!.name}:`);
    expect(rows[1].textContent).toContain('Не все плановые сеты выполнены');
    expect(rows[2].textContent).toContain(`Н1 · ${aheadG!.name}:`);
    expect(rows[2].textContent).toContain('Запас больше плана');

    const summary = card.querySelector('[data-arm="set-feedback-summary"]');
    expect(summary?.textContent || '').toContain('Подходы: выполнено');
  }, 30000);

  it('без дневника: глубина нейтральна (0 / — / 0), set-feedback показывает честную пустую строку', () => {
    const plan = makePlan();
    const week1Iso = shiftIsoDate(localIsoDate(), -10);
    seedSavedPlan(plan, week1Iso);

    render(<ArmAutoConstructor />);
    const card = openPlanFactCard();

    const depth = card.querySelector('[data-arm="plan-fact-depth"]') as HTMLElement | null;
    expect(depth, 'блок глубины план↔факт').not.toBeNull();
    expect(depth!.textContent).toContain('Тоннаж: 0 кг');
    expect(depth!.textContent).toContain('Ср. RIR: —');
    expect(depth!.textContent).toContain('Вне плана: 0');

    expect(card.querySelectorAll('[data-arm="set-feedback"] .ad-finding').length).toBe(0);
    const empty = card.querySelector('[data-arm="set-feedback-empty"]') as HTMLElement | null;
    expect(empty, 'честное пустое состояние set-feedback').not.toBeNull();
    expect(empty!.textContent).toContain('Пока нет данных по сетам/RIR — заполните дневник');
  }, 30000);
});
