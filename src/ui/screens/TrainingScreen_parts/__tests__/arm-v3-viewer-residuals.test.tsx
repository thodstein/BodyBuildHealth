/**
 * arm-v3-viewer-residuals.test.tsx — закрытие остаточных пробелов ARM viewer v2:
 *  - «Почему?» у сессии показывает объяснение сессии (refId wN-dN-tag-sIdx / explanationRefs);
 *  - «Почему такой план?» показывает все plan-объяснения, «Источник» агрегирует sources/inputRefs/evidence;
 *  - «Как делать» добавляет полную инструкцию упражнения (arm-exercise-instructions) с честной опорой;
 *  - «Варианты» хранят снимок плана и восстанавливаются/удаляются; старые записи без плана нормализуются;
 *  - initialTab открывает нужную вкладку сразу.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { attachArmExplanations } from '../../../../engines/arm/arm-rationale.engine';
import { armExerciseInstruction } from '../../../../engines/arm/arm-exercise-instructions';

const INPUT: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 4,
  daysPerWeek: 4,
  mode: 'standard',
  planStartWeek: '2027-01-04',
  workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, grip_support: 45 },
};

function makePlan() {
  return attachArmExplanations(finalizeArmPlan(buildArmPlan(INPUT), { level: 'intermediate' }), INPUT);
}

function week1Sets(plan: any): number {
  const wk = plan.weeks.find((w: any) => Number(w.week) === 1) || plan.weeks[0];
  let n = 0;
  for (const s of wk?.sessions || []) for (const ex of s.exercises || []) n += Number(ex.sets) || 0;
  return n;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});

afterEach(() => {
  cleanup();
});

describe('ArmPlanViewerV2 residuals: почему / источники / как делать', () => {
  it('«Почему?» у сессии показывает сгенерированное объяснение сессии, а не plan rationale', () => {
    const plan = makePlan();
    const planExps = plan.explanations as any[];
    const sessExp = planExps.find(
      (e) => e.scope === 'session' && new RegExp('^w1-d\\d+-.*-s0$').test(String(e.refId || '')),
    );
    expect(sessExp).toBeTruthy();
    expect((plan.weeks[0].sessions[0] as any).explanationRefs).toContain(sessExp.id);

    render(<ArmPlanViewerV2 plan={plan} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Почему?' })[0]);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Почему эта сессия');
    expect(dialog.textContent).toContain(sessExp.title);
    expect(dialog.textContent).toContain(sessExp.summary);
  });

  it('«Почему такой план?» показывает все plan-объяснения, «Источник» агрегирует источники/входы/уровни', () => {
    const plan = makePlan();
    const planExps = (plan.explanations as any[]).filter((e) => e.scope === 'plan');
    expect(planExps.length).toBeGreaterThanOrEqual(4);
    const titles = planExps.map((e) => String(e.title));
    expect(titles).toContain('Безопасность: какие гейты применены');
    expect(titles).toContain('Источники, уровни и честность');

    render(<ArmPlanViewerV2 plan={plan} />);
    fireEvent.click(screen.getByRole('button', { name: 'Почему такой план?' }));
    const dialog = screen.getByRole('dialog');
    for (const e of planExps) {
      expect(dialog.textContent, `title ${e.title}`).toContain(String(e.title));
      expect(dialog.textContent, `summary ${e.id}`).toContain(String(e.summary));
    }
    expect(dialog.querySelectorAll('[data-arm="v2-why-item"]').length).toBe(planExps.length);

    // Вкладка «Источник» агрегирует данные по всем scoped-объяснениям.
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Источник')!);
    const expectedRefs: string[] = [];
    const expectedEvidence: string[] = [];
    const sourceKeys = new Set<string>();
    for (const e of planExps) {
      for (const r of Array.isArray(e.inputRefs) ? e.inputRefs : []) {
        const v = String(r);
        if (v && !expectedRefs.includes(v)) expectedRefs.push(v);
      }
      if (e.evidence && !expectedEvidence.includes(String(e.evidence))) expectedEvidence.push(String(e.evidence));
      for (const s of Array.isArray(e.sources) ? e.sources : []) {
        sourceKeys.add([s.label || s.title || '', s.url || '', s.pmid || '', s.doi || ''].join('|'));
      }
    }
    expect(dialog.textContent).toContain(`Учитывались входы: ${expectedRefs.join(', ')}`);
    expect(dialog.textContent).toContain(`Уровни доказательности: ${expectedEvidence.join(', ')}`);
    expect(dialog.querySelectorAll('li').length).toBe(sourceKeys.size);
    const safetyExp = planExps.find((e) => e.refId === 'safety');
    const firstSafetySource = (safetyExp?.sources || [])[0];
    expect(firstSafetySource).toBeTruthy();
    expect(dialog.textContent).toContain(firstSafetySource.label);
  });

  it('«Как делать» показывает полную инструкцию упражнения и честную опору', () => {
    const plan = makePlan();
    const week1Exercises = plan.weeks[0].sessions.flatMap((s) => s.exercises);
    const idx = week1Exercises.findIndex((e) => armExerciseInstruction(e.exerciseId || ''));
    expect(idx).toBeGreaterThanOrEqual(0);
    const inst = armExerciseInstruction(week1Exercises[idx].exerciseId || '');
    expect(inst).toBeTruthy();

    render(<ArmPlanViewerV2 plan={plan} />);
    fireEvent.click(document.querySelectorAll('.av2-why-btn')[idx] as HTMLButtonElement);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Как делать')!);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Исходное положение');
    expect(dialog.textContent).toContain(inst!.setup);
    expect(dialog.textContent).toContain('Дыхание');
    expect(dialog.textContent).toContain(inst!.breathing);
    expect(dialog.textContent).toContain('Безопасность');
    expect(dialog.textContent).toContain(inst!.safety[0]);
    expect(dialog.textContent).toContain('Альтернативы');
    expect(dialog.textContent).toContain(inst!.alternatives[0]);
    expect(dialog.textContent).toContain('Отдых');
    expect(dialog.textContent).toContain(inst!.rest);
    expect(dialog.textContent).toContain(inst!.tempo);
    // Сырой ключ доказательности больше не показывается в скобках — только человекочитаемая подпись.
    const evidenceRu: Record<string, string> = {
      practice: 'практика (с PMID/DOI)',
      heuristic: 'эвристика',
      project_method: 'методика проекта',
    };
    expect(dialog.textContent).toContain(evidenceRu[inst!.evidence] || 'методика (без PMID/DOI)');
    expect(dialog.textContent).not.toContain(`(${inst!.evidence})`);
    expect(dialog.textContent).toContain(inst!.source);
  });
});

describe('ArmPlanViewerV2 residuals: варианты и initialTab', () => {
  it('варианты v2: сохранить снимок плана, загрузить и удалить', () => {
    const plan = makePlan();
    const onUpdatePlan = vi.fn();
    const onToast = vi.fn();
    render(<ArmPlanViewerV2 plan={plan} onUpdatePlan={onUpdatePlan} onToast={onToast} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Правка')!);

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить вариант' }));
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Вариант сохранён'));
    const stored = JSON.parse(String(localStorage.getItem('he_arm_plan_variants_v2')));
    expect(stored.length).toBe(1);
    expect(stored[0].plan?.weeks?.length).toBe(plan.weeks.length);
    expect(stored[0].savedAtIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Меняем план: +1 сет первому упражнению первой сессии.
    fireEvent.click(screen.getAllByRole('button', { name: /^Увеличить сеты:/ })[0]);
    expect(onUpdatePlan).toHaveBeenCalledTimes(1);
    const modified = onUpdatePlan.mock.calls[0][0];
    expect(Number(modified.weeks[0].sessions[0].exercises[0].sets)).toBe(
      Number(plan.weeks[0].sessions[0].exercises[0].sets) + 1,
    );
    expect(week1Sets(modified)).toBe(week1Sets(plan) + 1);

    // Загружаем сохранённый вариант — возвращается исходный снимок.
    fireEvent.click(screen.getByRole('button', { name: /^Загрузить вариант:/ }));
    expect(onUpdatePlan).toHaveBeenCalledTimes(2);
    const loaded = onUpdatePlan.mock.calls[1][0];
    expect(loaded).toEqual(plan);
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Вариант загружен'));

    // Удаляем вариант.
    fireEvent.click(screen.getByRole('button', { name: /^Удалить вариант:/ }));
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Вариант удалён'));
    expect(JSON.parse(String(localStorage.getItem('he_arm_plan_variants_v2')))).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Загрузить вариант:/ })).toBeNull();
  });

  it('старые варианты без плана нормализуются: без «Загрузить», с «Удалить»', () => {
    localStorage.setItem(
      'he_arm_plan_variants_v2',
      JSON.stringify([null, 5, { id: 'old-1', name: 'Старый вариант', sets: 12, week: 1 }]),
    );
    render(<ArmPlanViewerV2 plan={makePlan()} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Правка')!);
    expect(screen.getByText(/Старый вариант/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Загрузить вариант:/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Удалить вариант: Старый вариант/ }));
    expect(JSON.parse(String(localStorage.getItem('he_arm_plan_variants_v2')))).toEqual([]);
  });

  it('initialTab открывает нужную вкладку сразу (export для PRO)', () => {
    render(<ArmPlanViewerV2 plan={makePlan()} initialTab="export" />);
    expect(screen.getByRole('tab', { name: 'Экспорт' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: 'Сохранить MD' })).toBeTruthy();
  });

  it('сбой Storage при сохранении варианта: честный тост об ошибке, а не «сохранён»', () => {
    const onToast = vi.fn();
    render(<ArmPlanViewerV2 plan={makePlan()} onToast={onToast} />);
    fireEvent.click(screen.getAllByRole('tab').find((t) => /Правка/.test(t.textContent || ''))!);
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_arm_plan_variants_v2') throw new Error('quota');
      original(key, value);
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить вариант' }));
      expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Не удалось сохранить вариант'));
      expect(onToast).not.toHaveBeenCalledWith(expect.stringMatching(/^Вариант сохранён/));
      expect(document.body.textContent).toContain('Не удалось сохранить вариант');
    } finally {
      spy.mockRestore();
    }
  });

  it('упражнение без своего объяснения не показывает чужое объяснение (fallback на своё why)', () => {
    const plan = makePlan();
    const targetEx = plan.weeks[0].sessions[0].exercises[0];
    const exRefIds = new Set(Array.isArray(targetEx.rationaleRefs) ? targetEx.rationaleRefs : []);
    expect(exRefIds.size).toBeGreaterThan(0);
    const stripped: any = JSON.parse(JSON.stringify(plan));
    stripped.weeks[0].sessions[0].exercises[0].rationaleRefs = [];
    stripped.explanations = (stripped.explanations || []).filter(
      (e: any) => !(e.scope === 'exercise' && exRefIds.has(e.id)),
    );
    const otherTitle = String((stripped.explanations || []).find((e: any) => e.scope === 'exercise')?.title || '');
    expect(otherTitle).toBeTruthy();
    render(<ArmPlanViewerV2 plan={stripped} />);
    fireEvent.click(document.querySelectorAll('.av2-why-btn')[0] as HTMLButtonElement);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).not.toContain(otherTitle);
    expect(dialog.textContent).toContain(targetEx.name);
  });
});
