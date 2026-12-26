/**
 * arm-top-tier-residuals-2026-12-26.test.tsx — закрытие остатка ARM-планировщика:
 * импорт JSON плана/заметок, импорт/загрузка legacy-вариантов, календарь и drag&drop
 * с кнопочной альтернативой, PED-консоль без raw ID, заметки drag/↑↓, события restore.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { ArmPedConsole } from '../arm-ped-ui';
import { ArmAnnotationsPanel } from '../arm-annotations-panel';
import { ArmBackupRestoreCard } from '../arm-v3-tools';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { attachArmExplanations } from '../../../../engines/arm/arm-rationale.engine';
import { saveArmAnnotations, loadArmAnnotations } from '../../../../engines/arm/arm-annotations.engine';
import { ARM_VARIANTS_LEGACY_KEY, ARM_VARIANTS_V2_KEY } from '../../../../engines/arm/arm-variants';
import { setLocale } from '../../../../data/interactions-labels';
import { ARM_GOAL_RU, ARM_PHASE_RU, armExerciseLoadText, armRu, armSessionLabelRu } from '../arm-labels-ru';

const INPUT: any = {
  discipline: 'armwrestling',
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 2,
  daysPerWeek: 4,
  mode: 'standard',
  planStartWeek: '2027-01-04',
  workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, grip_support: 45 },
};

function makePlan() {
  return attachArmExplanations(finalizeArmPlan(buildArmPlan(INPUT), { level: 'intermediate' }), INPUT);
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});
afterEach(() => cleanup());

describe('ARM остаток 26.12: импорт плана/вариантов и общие ключи', () => {
  it('импортирует JSON плана с заметками через Export-вкладку', async () => {
    const current = makePlan();
    const imported = makePlan();
    imported.goal = 'peaking';
    const onUpdate = vi.fn();
    render(<ArmPlanViewerV2 plan={current} onUpdatePlan={onUpdate} initialTab="export" />);
    const area = screen.getByLabelText('Импорт JSON плана или варианта');
    fireEvent.change(area, {
      target: {
        value: JSON.stringify({
          version: 2,
          plan: imported,
          annotations: [{ id: 'ann-1', week: 1, sessionIndex: 0, exerciseName: 'Тест', kind: 'note', text: 'заметка' }],
        }),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const plan = onUpdate.mock.calls[0][0];
    expect(plan.goal).toBe('peaking');
    expect(plan.planSnapshotId).toBeTruthy();
    expect(plan.weeks.length).toBe(2);
    expect(loadArmAnnotations().some((a) => a.id === 'ann-1')).toBe(true);
  });

  it('legacy-варианты видны в v2-вьюере, загружаются с нормализацией, сохранение зеркалится', () => {
    const base = makePlan();
    localStorage.setItem(
      ARM_VARIANTS_LEGACY_KEY,
      JSON.stringify([{ id: 'old-1', name: 'Старый вариант', dateIso: '2026-12-20', plan: base }]),
    );
    const onUpdate = vi.fn();
    render(<ArmPlanViewerV2 plan={base} onUpdatePlan={onUpdate} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Правка' }));
    expect(screen.getByText(/Старый вариант/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Загрузить вариант: Старый вариант/ }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const loaded = onUpdate.mock.calls[0][0];
    expect(loaded.weeks.length).toBe(2);
    expect(loaded.goal).toBe(base.goal);
    // новое сохранение пишет оба ключа
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить вариант' }));
    const v2 = JSON.parse(String(localStorage.getItem(ARM_VARIANTS_V2_KEY)));
    expect(v2.length).toBeGreaterThanOrEqual(2);
    expect(JSON.parse(String(localStorage.getItem(ARM_VARIANTS_LEGACY_KEY))).length).toBeGreaterThanOrEqual(2);
  });
});

describe('ARM остаток 26.12: календарь drag&drop и кнопки', () => {
  it('сессии перетаскиваются/сдвигаются по дням с доступной кнопочной альтернативой', () => {
    const plan = makePlan();
    const onUpdate = vi.fn();
    const { container } = render(<ArmPlanViewerV2 plan={plan} onUpdatePlan={onUpdate} />);
    const calendar = container.querySelector('[data-arm="v2-week-calendar"]')!;
    expect(calendar).toBeTruthy();
    const calSessions = container.querySelectorAll('[data-arm="v2-cal-session"]');
    expect(calSessions.length).toBeGreaterThan(0);
    expect(calSessions[0].getAttribute('draggable')).toBe('true');
    const beforeDay = Number(plan.weeks[0].sessions[0].day) || 1;
    const btn = screen.queryByRole('button', { name: 'Сессия 1: на день позже' });
    if (beforeDay < 7 && btn) {
      fireEvent.click(btn);
      expect(onUpdate).toHaveBeenCalled();
      const next = onUpdate.mock.calls[onUpdate.mock.calls.length - 1][0];
      expect(next.weeks[0].sessions[0].day).toBe(beforeDay + 1);
    } else {
      const back = screen.getByRole('button', { name: 'Сессия 1: на день раньше' });
      fireEvent.click(back);
      expect(onUpdate).toHaveBeenCalled();
      const next = onUpdate.mock.calls[onUpdate.mock.calls.length - 1][0];
      expect(next.weeks[0].sessions[0].day).toBe(Math.max(1, beforeDay - 1));
    }
  });

  it('exercise drag&drop в Правке имеет draggable и кнопки ↑/↓', () => {
    const plan = makePlan();
    const onUpdate = vi.fn();
    const { container } = render(<ArmPlanViewerV2 plan={plan} onUpdatePlan={onUpdate} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Правка' }));
    const rows = container.querySelectorAll('[data-arm="v2-edit-exercise"]');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].getAttribute('draggable')).toBe('true');
    expect(screen.getAllByRole('button', { name: /^Ниже:/ }).length).toBeGreaterThan(0);
  });
});

describe('ARM остаток 26.12: PED-консоль и заметки', () => {
  it('PED-консоль не показывает raw arm_ped:* и enum фазы', () => {
    const { container } = render(
      <ArmPedConsole ageYears={25} initial={{ pedStatus: 'declared', pharmaPhase: 'on_course' } as any} />,
    );
    const text = container.querySelector('[data-arm="v2-ped-console"]')!.textContent || '';
    expect(text).not.toContain('arm_ped:');
    expect(text).not.toContain('on_course');
    expect(text).toContain('Влияние на план');
  });

  it('заметки переставляются кнопками ↑/↓ и сохраняются', () => {
    const plan = makePlan() as any;
    const exName = plan.weeks[0].sessions[0].exercises[0].name;
    saveArmAnnotations([
      {
        id: 'n1',
        week: 1,
        sessionIndex: 0,
        exerciseName: exName,
        kind: 'note',
        text: 'первая',
        createdAt: '2026-12-26T00:00:00.000Z',
      },
      {
        id: 'n2',
        week: 1,
        sessionIndex: 0,
        exerciseName: exName,
        kind: 'note',
        text: 'вторая',
        createdAt: '2026-12-26T00:00:00.000Z',
      },
    ]);
    render(<ArmAnnotationsPanel plan={plan} lines={[]} defaultOpen />);
    expect(document.querySelectorAll('[data-arm="annotation-row"]').length).toBe(2);
    expect(document.querySelector('[data-arm="annotation-row"]')?.getAttribute('draggable')).toBe('true');
    // обе заметки ссылаются на одно упражнение — берём кнопку в первой строке (верхняя ещё не опущена)
    const down = document.querySelector(
      '[data-arm="annotation-row"] button[aria-label^="Опустить заметку:"]',
    ) as HTMLButtonElement;
    expect(down).toBeTruthy();
    fireEvent.click(down);
    const saved = loadArmAnnotations();
    expect(saved.map((a) => a.text)).toEqual(['вторая', 'первая']);
  });
});

describe('ARM остаток 26.12: backup restore обновляет экраны', () => {
  it(' после восстановления рассылает he-arm-plan-saved и he-arm-storage-restored', async () => {
    const events: string[] = [];
    const onPlan = () => events.push('plan');
    const onRestored = () => events.push('restored');
    window.addEventListener('he-arm-plan-saved', onPlan);
    window.addEventListener('he-arm-storage-restored', onRestored);
    render(<ArmBackupRestoreCard />);
    const backup = JSON.stringify({
      format: 'arm-backup',
      version: 1,
      entries: { he_arm_last_plan: JSON.stringify({ weeks: [] }) },
    });
    fireEvent.change(screen.getByLabelText('JSON бэкапа ARM'), { target: { value: backup } });
    fireEvent.click(screen.getByRole('button', { name: /Восстановить \(объединить\)/ }));
    await waitFor(() => expect(events).toContain('restored'));
    expect(events).toContain('plan');
    window.removeEventListener('he-arm-plan-saved', onPlan);
    window.removeEventListener('he-arm-storage-restored', onRestored);
  });
});

describe('ARM EN-словарь подписей (i18n)', () => {
  it('переключает метки фаз/целей/сессий/нагрузки без raw enum', () => {
    try {
      setLocale('en');
      expect(armRu(ARM_PHASE_RU, 'accumulation')).toBe('Accumulation');
      expect(armRu(ARM_GOAL_RU, 'peaking')).toBe('Meet peaking');
      expect(armSessionLabelRu('TableHeavy')).toBe('Table · heavy');
      expect(armExerciseLoadText({ equipment: 'band', loadMode: 'band', workSets: [] })).toBe('resistance band');
    } finally {
      setLocale('ru');
    }
  });
});
