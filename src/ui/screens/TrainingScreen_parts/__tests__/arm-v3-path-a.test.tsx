/**
 * arm-v3-path-a.test.tsx — WS3 ARM planner v2: Path A explanations, snapshot refresh
 * после правок, рекомендации библиотеки, фича-флаги и мелкий UI.
 *
 * Какие фича-флаги реально подключены в этих файлах:
 *  - armPlannerV2     — arm-planner-entry.tsx (false → legacy ArmAutoConstructor, есть переключатель на v2);
 *  - armReadyPrograms — arm-planner-v2.tsx (скрывает карточку «Готовые программы», экран/вкладку библиотеки);
 *  - armExplanations  — arm-program-library-v2.tsx / arm-planner-v2.tsx (не прикрепляет объяснения);
 *  - armPedContext    — arm-planner-v2.tsx (скрывает вкладку/консоль ПЭД и карточку ПЭД в мастере);
 *  - armModes         — arm-planner-v2.tsx (false → режим standard без переключателя);
 *  - armRuntimeBridge — arm-plan-viewer-v2.tsx / arm-planner-v2.tsx (кнопка «Начать неделю»);
 *  - armUnifiedMeasurements — arm-planner-v2.tsx (карточка единого профиля замеров в Pro).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ArmPlannerV2, setActivePlanAndPersist } from '../arm-planner-v2';
import { ArmProgramLibraryV2 } from '../arm-program-library-v2';
import { ArmPlannerEntry } from '../arm-planner-entry';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { ARM_READY_PROGRAMS } from '../../../../engines/arm/arm-ready-programs';
import { armCompatScore, recommendArmPrograms } from '../../../../engines/arm/arm-compat';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { armPlanSnapshotId, refreshArmPlanSnapshot } from '../../../../engines/arm/arm-plan-snapshot.engine';
import { attachArmExplanations } from '../../../../engines/arm/arm-rationale.engine';
import { resetArmFeatureFlags, setArmFeatureFlag } from '../../../../engines/arm/arm-feature-flags';

const LAST_PLAN_KEY = 'he_arm_last_plan';

function makeBaseInput(): any {
  return {
    discipline: 'armwrestling',
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks: 4,
    daysPerWeek: 4,
    mode: 'standard',
    path: 'data',
    inputVersion: 2,
  };
}

function makeEnrichedPlan(): any {
  const input = makeBaseInput();
  const built = buildArmPlan(input);
  const finalized = finalizeArmPlan(built, { level: 'intermediate' });
  const refreshed = refreshArmPlanSnapshot(finalized, 'intermediate') as any;
  return attachArmExplanations(refreshed, input);
}

function countExercises(plan: any): { total: number; withRefs: number } {
  let total = 0;
  let withRefs = 0;
  for (const wk of plan.weeks || []) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        total += 1;
        if (Array.isArray(ex.rationaleRefs) && ex.rationaleRefs.length > 0) withRefs += 1;
      }
    }
  }
  return { total, withRefs };
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  resetArmFeatureFlags();
});

afterEach(() => {
  resetArmFeatureFlags();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ARM v3 Path A — ready program explanations', () => {
  it('ArmProgramLibraryV2.compile() отдаёт план с explanations > 5 и rationaleRefs у упражнений; viewer показывает объяснения', () => {
    const onPick = vi.fn();
    const first = ARM_READY_PROGRAMS[0];
    const lib = render(<ArmProgramLibraryV2 onPickPlan={onPick} />);
    // Рекомендации/совместимость видны на карточках
    expect(lib.container.querySelectorAll('[data-arm="v2-compat-badge"]').length).toBeGreaterThan(0);
    expect(lib.container.querySelector('[data-arm="v2-library-sort-recommended"]')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Собрать план' }));

    expect(onPick).toHaveBeenCalledTimes(1);
    const plan = onPick.mock.calls[0][0] as any;
    expect(Array.isArray(plan.explanations)).toBe(true);
    expect(plan.explanations.length).toBeGreaterThan(5);
    expect(plan.explanations.some((e: any) => e.scope === 'plan')).toBe(true);
    expect(plan.explanations.some((e: any) => e.scope === 'session')).toBe(true);
    const { total, withRefs } = countExercises(plan);
    expect(total).toBeGreaterThan(0);
    expect(withRefs).toBe(total);

    // Недавние показываются человеческими названиями, а не id
    fireEvent.click(screen.getByRole('button', { name: '← К списку' }));
    expect(lib.container.textContent).toContain('недавние:');
    expect(lib.container.textContent).toContain(first.title);
    expect(lib.container.textContent).not.toContain(`недавние: ${first.id}`);
    lib.unmount();

    // Viewer открывает объяснения плана из прикреплённых explanations
    const viewer = render(<ArmPlanViewerV2 plan={plan} />);
    expect(viewer.container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Почему такой план?' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/Почему такой план|План на/);
    expect(viewer.container.querySelector('.av2-why-btn')).toBeTruthy();
  });

  it('ArmPlannerV2 применяет план из библиотеки с объяснениями и сохраняет его', () => {
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-ready"]')!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Собрать план' }));
    expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
    const saved = JSON.parse(localStorage.getItem(LAST_PLAN_KEY) || 'null');
    expect(saved).toBeTruthy();
    expect(Array.isArray(saved.explanations)).toBe(true);
    expect(saved.explanations.length).toBeGreaterThan(5);
    const { total, withRefs } = countExercises(saved);
    expect(total).toBeGreaterThan(0);
    expect(withRefs).toBe(total);
    expect(saved.validation).toBeTruthy();
    // planSnapshotId посчитан после attach explanations и совпадает с сохранённым планом
    expect(saved.planSnapshotId).toBe(armPlanSnapshotId(saved));
  });
});

describe('ARM v3 snapshot/validation refresh после правок', () => {
  it('setActivePlanAndPersist обновляет validation/snapshotId/report и сохраняет explanations', () => {
    const plan = makeEnrichedPlan();
    const beforeSnapshot = plan.planSnapshotId;
    const edited = JSON.parse(JSON.stringify(plan));
    const ex = edited.weeks[0].sessions[0].exercises[0];
    const beforeSets = ex.sets;
    ex.sets = beforeSets + 1;
    ex.workSets = [...ex.workSets, { ...ex.workSets[ex.workSets.length - 1] }];
    // Имитируем устаревший снимок после ручной правки
    delete edited.validation;
    edited.planSnapshotId = 'stale';

    const setPlan = vi.fn();
    let persisted: any = null;
    setActivePlanAndPersist(edited, setPlan, (p) => {
      persisted = p;
    });
    expect(setPlan).toHaveBeenCalledTimes(1);
    expect(persisted.validation).toBeTruthy();
    expect(persisted.validation.errors).toBeDefined();
    expect(persisted.report).toBeTruthy();
    expect(persisted.metrics).toBeTruthy();
    expect(persisted.planSnapshotId).toBeTruthy();
    expect(persisted.planSnapshotId).not.toBe('stale');
    expect(persisted.planSnapshotId).not.toBe(beforeSnapshot);
    expect(persisted.explanations.length).toBeGreaterThan(5);
    expect(persisted.weeks[0].sessions[0].exercises[0].sets).toBe(beforeSets + 1);
    expect(persisted.weeks[0].sessions[0].exercises[0].rationaleRefs.length).toBeGreaterThan(0);
    expect(persisted.planSnapshotId).toBe(armPlanSnapshotId(persisted));
  });

  it('ArmPlannerV2: правка ± сетов в viewer обновляет и сохраняет план с validation', async () => {
    const { container } = render(<ArmPlannerV2 />);
    // Fast mode → собрать план
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[0]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    fireEvent.click(screen.getByRole('button', { name: 'Собрать план' }));
    await vi.waitFor(
      () => {
        expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
      },
      { timeout: 5000 },
    );

    const before = JSON.parse(localStorage.getItem(LAST_PLAN_KEY) || 'null');
    expect(before).toBeTruthy();
    expect(Array.isArray(before.explanations)).toBe(true);

    // Вкладка «Правка»
    const editTab = screen.getAllByRole('tab').find((t) => /Правка/.test(t.textContent || ''));
    expect(editTab).toBeTruthy();
    fireEvent.click(editTab!);
    const plusButtons = screen.getAllByRole('button', { name: /Увеличить сеты:/ });
    expect(plusButtons.length).toBeGreaterThan(0);

    // Находим упражнение первой недели, у которого sets < 12, чтобы ± гарантированно изменил план
    let targetIdx = 0;
    let targetBefore = 0;
    outer: for (const wk of before.weeks ? [before.weeks[0]] : []) {
      for (const sess of wk?.sessions || []) {
        for (const ex of sess.exercises || []) {
          if ((Number(ex.sets) || 0) < 12) {
            targetBefore = Number(ex.sets);
            break outer;
          }
          targetIdx += 1;
        }
      }
    }
    fireEvent.click(plusButtons[targetIdx]);

    const after = JSON.parse(localStorage.getItem(LAST_PLAN_KEY) || 'null');
    expect(after).toBeTruthy();
    expect(after.validation).toBeTruthy();
    expect(after.planSnapshotId).toBeTruthy();
    expect(after.planSnapshotId).not.toBe(before.planSnapshotId);
    expect(Array.isArray(after.explanations)).toBe(true);
    expect(after.explanations.length).toBeGreaterThan(5);
    const flatAfter: any[] = [];
    for (const wk of after.weeks || [])
      for (const sess of wk.sessions || []) for (const ex of sess.exercises || []) flatAfter.push(ex);
    expect(flatAfter[targetIdx].sets).toBe(targetBefore + 1);
    expect(flatAfter[targetIdx].rationaleRefs.length).toBeGreaterThan(0);
  });
});

describe('ARM v3 библиотека — рекомендации и сортировка', () => {
  it('★ compat badge/score/reasons считаются по переданному профилю, сортировка по чипу убывает', () => {
    const { container } = render(
      <ArmProgramLibraryV2
        profile={{ discipline: 'armwrestling', goal: 'peaking', level: 'advanced', technique: 'hook', weeks: 4 }}
      />,
    );
    const badge = container.querySelector('[data-arm="v2-compat-badge"]');
    expect(badge).toBeTruthy();
    expect(badge!.textContent).toMatch(/★\s*\d+/);
    expect(container.querySelectorAll('[data-arm="v2-compat-reasons"]').length).toBeGreaterThan(0);

    const sortChip = container.querySelector('[data-arm="v2-library-sort-recommended"]') as HTMLButtonElement;
    expect(sortChip).toBeTruthy();
    expect(sortChip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(sortChip);
    expect(sortChip.getAttribute('aria-pressed')).toBe('true');
    const scores = Array.from(container.querySelectorAll('[data-arm="v2-compat-badge"]')).map((el) =>
      Number((el.textContent || '').replace(/[^\d]/g, '')),
    );
    expect(scores.length).toBe(ARM_READY_PROGRAMS.length);
    for (let i = 1; i < scores.length; i++) expect(scores[i - 1]).toBeGreaterThanOrEqual(scores[i]);
  });

  it('профиль female/40+/home_minimal поднимает релевантные программы и объясняет бонусы в reasons', () => {
    const profile = {
      discipline: 'armwrestling',
      goal: 'strength',
      level: 'intermediate',
      technique: 'balanced',
      weeks: 6,
      daysPerWeek: 3,
      gymProfileId: 'home_minimal' as const,
      sex: 'female' as const,
      ageYears: 45,
    };
    const base = { discipline: 'armwrestling', goal: 'strength', level: 'intermediate', technique: 'balanced' };
    const recs = recommendArmPrograms(profile, ARM_READY_PROGRAMS, ARM_READY_PROGRAMS.length);
    for (let i = 1; i < recs.length; i++) {
      expect(recs[i - 1].compatScore).toBeGreaterThanOrEqual(recs[i].compatScore);
    }
    const allReasons = new Set(recs.slice(0, 8).flatMap((r) => r.compatReasons));
    expect(allReasons.has('женский')).toBe(true);
    expect(allReasons.has('40+')).toBe(true);
    expect(allReasons.has('оборудование home_minimal')).toBe(true);

    const female = ARM_READY_PROGRAMS.find((p) => p.id === 'spec_female_strength_8w')!;
    const masters = ARM_READY_PROGRAMS.find((p) => p.id === 'spec_masters40_6w')!;
    const home = ARM_READY_PROGRAMS.find((p) => p.id === 'spec_home_minimal_6w')!;
    expect(armCompatScore(female as any, profile).score).toBeGreaterThan(armCompatScore(female as any, base).score);
    expect(armCompatScore(female as any, profile).reasons).toContain('женский');
    expect(armCompatScore(masters as any, profile).score).toBeGreaterThan(armCompatScore(masters as any, base).score);
    expect(armCompatScore(masters as any, profile).reasons).toContain('40+');
    expect(armCompatScore(home as any, profile).score).toBeGreaterThan(armCompatScore(home as any, base).score);
    expect(armCompatScore(home as any, profile).reasons).toContain('оборудование home_minimal');
  });
});

describe('ARM v3 библиотека — профиль из planner', () => {
  it('профиль из planner передаёт daysPerWeek/gymProfileId в ★-совместимость библиотеки', () => {
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-ready"]')!);
    expect(container.querySelector('[data-arm="v2-library"]')).toBeTruthy();
    expect(container.textContent).toContain('4 дн/нед');
    expect(container.textContent).toContain('оборудование: Полный зал');
  });
});

describe('ARM v3 фича-флаги и мелкий UI', () => {
  it('armPlannerV2=false: ArmPlannerEntry стартует с классического конструктора, переключатель ведёт на v2', () => {
    setArmFeatureFlag('armPlannerV2', false);
    const { container } = render(<ArmPlannerEntry />);
    expect(container.querySelector('[data-arm="legacy-constructor"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v2-app"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Новый ARM-планировщик/ }));
    expect(container.querySelector('[data-arm="v2-app"]')).toBeTruthy();
  });

  it('armReadyPrograms=false: скрывает путь «Готовые программы» и вкладку библиотеки в Pro', () => {
    setArmFeatureFlag('armReadyPrograms', false);
    const { container } = render(<ArmPlannerV2 />);
    expect(container.querySelector('[data-arm="v2-home"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v2-path-ready"]')).toBeNull();
    expect(container.querySelector('[data-arm="v2-path-data"]')).toBeTruthy();

    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')).map((t) => t.textContent);
    expect(tabs).not.toContain('Библиотека');
    expect(tabs).toContain('ПЭД');
  });

  it('armPedContext=false: скрывает вкладку ПЭД в Pro', () => {
    setArmFeatureFlag('armPedContext', false);
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')).map((t) => t.textContent);
    expect(tabs).not.toContain('ПЭД');
    expect(tabs).toContain('Данные');
  });

  it('armExplanations=false: библиотека не прикрепляет explanations', () => {
    setArmFeatureFlag('armExplanations', false);
    const onPick = vi.fn();
    render(<ArmProgramLibraryV2 onPickPlan={onPick} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Собрать план' }));
    expect(onPick).toHaveBeenCalledTimes(1);
    const plan = onPick.mock.calls[0][0] as any;
    expect((plan.explanations || []).length).toBe(0);
  });

  it('Home «Скрыть» очищает he_arm_last_plan и карточка не возвращается после ремаунта', () => {
    localStorage.setItem(LAST_PLAN_KEY, JSON.stringify({ weeks: [], level: 'intermediate' }));
    const first = render(<ArmPlannerV2 />);
    expect(first.container.querySelector('[data-arm="v2-continue"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть' }));
    expect(localStorage.getItem(LAST_PLAN_KEY)).toBeNull();
    expect(first.container.querySelector('[data-arm="v2-continue"]')).toBeNull();
    first.unmount();

    const second = render(<ArmPlannerV2 />);
    expect(second.container.querySelector('[data-arm="v2-continue"]')).toBeNull();
  });

  it('Pro «Экспорт» открывает ArmPlanViewerV2 сразу на вкладке export', () => {
    const plan = makeEnrichedPlan();
    localStorage.setItem(LAST_PLAN_KEY, JSON.stringify(plan));
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Экспорт' }));
    const viewer = container.querySelector('[data-arm="v2-plan-viewer"]');
    expect(viewer).toBeTruthy();
    const selected = Array.from(viewer!.querySelectorAll('[role="tab"]')).filter(
      (t) => t.getAttribute('aria-selected') === 'true',
    );
    expect(selected.map((t) => t.textContent).join(' ')).toContain('Экспорт');
  });

  it('armModes=false нормализует сохранённый режим pro → standard (нет Про-экрана)', () => {
    localStorage.setItem('he_arm_mode_v2', 'pro');
    setArmFeatureFlag('armModes', false);
    const { container } = render(<ArmPlannerV2 />);
    expect(container.querySelector('[data-arm="v2-mode-switch"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-standard"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeNull();
  });

  it('сбой Storage при сборке плана: план открыт, но тост честно предупреждает о несохранении', async () => {
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === LAST_PLAN_KEY) throw new Error('quota');
      original(key, value);
    });
    try {
      const { container } = render(<ArmPlannerV2 />);
      const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
      fireEvent.click(modeBtns[0]);
      fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
      fireEvent.click(screen.getByRole('button', { name: 'Собрать план' }));
      await vi.waitFor(() => {
        expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
      });
      expect(container.textContent).toContain('не удалось сохранить план в Storage');
      expect(localStorage.getItem(LAST_PLAN_KEY)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
