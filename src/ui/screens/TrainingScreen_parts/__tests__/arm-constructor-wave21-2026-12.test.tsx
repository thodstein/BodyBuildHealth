/**
 * arm-constructor-wave21-2026-12.test.tsx — остатки волны 20 (бэклог п.10/10a, P3 #19):
 *  - calibration из снапшота доходит до одиночной сборки, инъекций и ручной добивки
 *    (P1 10a);
 *  - calPriority UI default/reset = 'A' как у builder (P1 10a);
 *  - preview adaptiveTaper проверяет fit === 'exact' || cycleConsent, как builder,
 *    и legacy пустой cycleId в снапшоте → fallback на cycId формы (P1 10a);
 *  - карточки сплита/цикла — нативные <button type="button">, без role="button" (P1 10);
 *  - normalizeImportedArmPlan: repsRange не выдумывается, предел 200 с предупреждением
 *    (P3 #19).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor, normalizeImportedArmPlan } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { localIsoDate } from '../../../../core/local-date';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

async function buildPlan(weeks = 4) {
  fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
  fireEvent.change(screen.getByLabelText('Недель'), { target: { value: String(weeks) } });
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  fireEvent.click(screen.getByText('⚡ Собрать план'));
  await screen.findByText(/План собран/, {}, { timeout: 60000 });
}

function savedPlanFromStorage(): any {
  const raw = localStorage.getItem('he_arm_last_plan') || '{}';
  const stored = JSON.parse(raw);
  return stored.plan || stored;
}

function makePlan(weeks = 4): any {
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

function seedSavedPlan(plan: any, snapshotOverrides: Record<string, any> = {}): any {
  const baseSnap = plan?.inputSnapshot && typeof plan.inputSnapshot === 'object' ? plan.inputSnapshot : {};
  const saved = {
    ...plan,
    inputSnapshot: {
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: Array.isArray(plan?.weeks) ? plan.weeks.length : 4,
      planStartWeek: localIsoDate(),
      ...baseSnap,
      ...snapshotOverrides,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  localStorage.setItem('he_arm_plan_built_at', localIsoDate());
  return saved;
}

function allExercises(plan: any): any[] {
  return (plan?.weeks || []).flatMap((w: any) =>
    (w?.sessions || []).flatMap((s: any) => (Array.isArray(s?.exercises) ? s.exercises : [])),
  );
}

describe('ARM wave 21: calibration из снапшота в сборке/инъекциях (P1 10a)', () => {
  it('одиночная сборка сохраняет calibration снапшота и применяет патч при пустом workMax', async () => {
    const calibration = [{ exercise: 'wrist_curl', weightKg: 40, reps: 6, rir: 2 }];
    seedSavedPlan(makePlan(4), { calibration, workMax: {} });
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const plan = savedPlanFromStorage();
    expect(plan.inputSnapshot.calibration).toEqual(calibration);
    const wristWeights = allExercises(plan)
      .filter((e: any) => e.muscle === 'wrist_flexors')
      .flatMap((e: any) => (e.workSets || []).map((ws: any) => Number(ws.weight) || 0));
    expect(wristWeights.length).toBeGreaterThan(0);
    expect(wristWeights.some((w: number) => w > 0)).toBe(true);
  }, 120000);

  it('ручная добивка худшей точки видит calibration снапшота (пустой workMax → вес > 0)', async () => {
    const calibration = [{ exercise: 'wrist_curl', weightKg: 40, reps: 6, rir: 2 }];
    const base = makePlan(4);
    // Дамми-упражнение без exerciseId: аудит не считает его покрытием слабых
    // точек → худшая точка детерминирована (первая в ARM_WEAK_POINTS = cup_start),
    // а сессия не переполнена (лимит инъекции 8 упр.).
    for (const w of base.weeks) {
      w.sessions = [
        {
          sessionTag: 'A',
          character: 'тяж',
          exercises: [
            {
              name: 'Dummy',
              muscle: 'wrist_flexors',
              role: 'primary',
              character: 'тяж',
              sets: 1,
              repsRange: [8, 12],
              rir: 3,
              workSets: [{ weight: 0, reps: 10, rir: 3 }],
            },
          ],
        },
      ];
    }
    const baseIds = new Set(allExercises(base).map((e: any) => String(e.exerciseId || e.id || e.name)));
    seedSavedPlan(base, { calibration, workMax: {} });

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const btn = document.querySelector('[data-arm="plan-audit-worst"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка «Добить худшую точку»').toBeTruthy();
    expect(btn!.textContent || '').toContain('cup_start');
    fireEvent.click(btn!);
    await waitFor(() => expect(document.body.textContent || '').includes('Добито'), { timeout: 30000 });

    const plan = savedPlanFromStorage();
    const added = allExercises(plan).filter((e: any) => {
      const key = String(e.exerciseId || e.id || e.name);
      return !baseIds.has(key) && !String(key).startsWith('cover ');
    });
    expect(added.length).toBeGreaterThan(0);
    const weights = added.flatMap((e: any) => (e.workSets || []).map((ws: any) => Number(ws.weight) || 0));
    expect(weights.some((w: number) => w > 0)).toBe(true);
  }, 120000);
});

describe('ARM wave 21: calPriority UI default/reset = A (P1 10a)', () => {
  it('свежая сборка уходит с calPriority A (как default builder)', async () => {
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    expect(savedPlanFromStorage().inputSnapshot.calPriority).toBe('A');
  }, 120000);

  it('restore снапшота без calPriority сбрасывает к A, явный B сохраняется', async () => {
    seedSavedPlan(makePlan(4));
    const first = render(<ArmAutoConstructor />);
    await buildPlan(4);
    expect(savedPlanFromStorage().inputSnapshot.calPriority).toBe('A');
    first.unmount();
    cleanup();

    localStorage.clear();
    seedSavedPlan(makePlan(4), { calPriority: 'B' });
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    expect(savedPlanFromStorage().inputSnapshot.calPriority).toBe('B');
  }, 180000);
});

describe('ARM wave 21: preview adaptiveTaper — fit/consent цикла (P1 10a)', () => {
  it('non-exact non-classic цикл без согласия: превью показывает применённые множители, не 1/1', () => {
    seedSavedPlan(makePlan(4), { cycleId: 'tableready_12', cycleConsent: false, weeks: 4 });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const pain = document.querySelector("[aria-label='Боль локоть']") as HTMLInputElement | null;
    expect(pain, 'поле боли локтя').not.toBeNull();
    fireEvent.change(pain!, { target: { value: '5' } });
    const line = document.querySelector('[data-arm="adaptive-taper-line"]');
    expect(line, 'строка превью тейпера').toBeTruthy();
    expect(line!.textContent || '').toContain('×0.85');
    expect(line!.textContent || '').toContain('×0.95');
    expect(document.querySelector('[data-arm="adaptive-taper"]')?.textContent || '').not.toContain('не применены');
  });

  it('exact-fit non-classic цикла без согласия: 1/1 и «не применены» (как билдер)', () => {
    seedSavedPlan(makePlan(12), { cycleId: 'tableready_12', cycleConsent: false, weeks: 12 });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const pain = document.querySelector("[aria-label='Боль локоть']") as HTMLInputElement | null;
    expect(pain, 'поле боли локтя').not.toBeNull();
    fireEvent.change(pain!, { target: { value: '5' } });
    const line = document.querySelector('[data-arm="adaptive-taper-line"]');
    expect(line, 'строка превью тейпера').toBeTruthy();
    expect(line!.textContent || '').toContain('объём ×1');
    expect(line!.textContent || '').toContain('интенсивность ×1');
    expect(document.querySelector('[data-arm="adaptive-taper"]')?.textContent || '').toContain('не применены');
  });

  it('legacy пустой cycleId в снапшоте → fallback на cycId формы (exact по неделям формы)', () => {
    seedSavedPlan(makePlan(4), { cycleId: '', cycleConsent: false, weeks: 4 });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Именной цикл/);
    const picker = document.querySelector('[data-arm="cycle-picker"]') as HTMLElement | null;
    expect(picker, 'cycle-picker').toBeTruthy();
    const cycleBtn = picker!.querySelector<HTMLButtonElement>('button[aria-label^="Цикл Toproll 6-week"]');
    expect(cycleBtn, 'карточка цикла Toproll 6-week').toBeTruthy();
    fireEvent.click(cycleBtn!);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const pain = document.querySelector("[aria-label='Боль локоть']") as HTMLInputElement | null;
    expect(pain, 'поле боли локтя').not.toBeNull();
    fireEvent.change(pain!, { target: { value: '5' } });
    const line = document.querySelector('[data-arm="adaptive-taper-line"]');
    expect(line, 'строка превью тейпера').toBeTruthy();
    expect(line!.textContent || '').toContain('объём ×1');
    expect(line!.textContent || '').toContain('интенсивность ×1');
    expect(document.querySelector('[data-arm="adaptive-taper"]')?.textContent || '').toContain('не применены');
  });
});

describe('ARM wave 21: a11y — нативные кнопки списков сплита/цикла (P1 10)', () => {
  it('карточки сплита и цикла — <button type="button">, без role="button" и ручного onKeyDown', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    const splits = Array.from(document.querySelectorAll('[data-arm="split-list"] .ad-split')) as HTMLElement[];
    expect(splits.length).toBeGreaterThan(0);
    for (const el of splits) {
      expect(el.tagName).toBe('BUTTON');
      expect(el.getAttribute('type')).toBe('button');
      expect(el.getAttribute('role')).toBeNull();
      expect(el.getAttribute('aria-pressed')).toMatch(/^(true|false)$/);
    }
    openSec(/Именной цикл/);
    const cycles = Array.from(document.querySelectorAll('[data-arm="cycle-picker"] .ad-split')) as HTMLElement[];
    expect(cycles.length).toBeGreaterThan(7);
    for (const el of cycles) {
      expect(el.tagName).toBe('BUTTON');
      expect(el.getAttribute('type')).toBe('button');
      expect(el.getAttribute('role')).toBeNull();
      expect(el.getAttribute('aria-label')).toMatch(/^Цикл /);
      expect(el.getAttribute('aria-pressed')).toMatch(/^(true|false)$/);
    }
    // Клик по нативной карточке по-прежнему выбирает сплит.
    const first = splits[0] as HTMLButtonElement;
    expect(first.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(first);
    expect(first.getAttribute('aria-pressed')).toBe('true');

    expect(SRC).not.toContain('role="button"');
    const splitStart = SRC.indexOf('const SplitList');
    const cycleStart = SRC.indexOf('const CyclePickerList');
    expect(splitStart).toBeGreaterThan(0);
    expect(cycleStart).toBeGreaterThan(splitStart);
    const listsSrc = SRC.slice(splitStart, cycleStart);
    expect(listsSrc).not.toContain('onKeyDown');
    expect(listsSrc).toContain('<button');
    expect(listsSrc).toContain('type="button"');
  });
});

describe('ARM wave 21: review-фиксы локализации/платформы', () => {
  it('source-guard: ironmind_block в GRIP_GROUPS, без tendon-cap/humerus-guard, матчап и фаза по-русски', () => {
    expect(SRC).toContain("'ironmind_block'");
    expect(SRC).not.toContain('tendon-cap');
    expect(SRC).not.toContain('humerus-guard');
    expect(SRC).toContain('ARM_MUSCLE_RU[m as keyof typeof ARM_MUSCLE_RU] || m');
    expect(SRC).toContain('фаза ${matchPhaseRu(mv.matchPhase)}');
  });
});

describe('ARM wave 21: normalizeImportedArmPlan (P3 #19)', () => {
  it('не выдумывает repsRange, поднимает предел до 200 с предупреждением', () => {
    const r = normalizeImportedArmPlan({
      pattern: { name: 'Honest' },
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                { name: 'NoRange', sets: 2 },
                { name: 'Eighty', sets: 80, workSets: [] },
                { name: 'Huge', sets: 1_000_000_000, workSets: [] },
              ],
            },
          ],
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [noRange, eighty, huge] = r.plan.weeks[0].sessions[0].exercises;
    expect(noRange.repsRange).toBeUndefined();
    expect(eighty.sets).toBe(80);
    expect(eighty.workSets).toHaveLength(80);
    expect(huge.sets).toBe(200);
    expect(huge.workSets).toHaveLength(200);
    expect(r.plan.safetyWarnings.join(' ')).toMatch(/ограничено до 200/);
  });
});
