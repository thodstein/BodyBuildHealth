import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { attachArmExplanations } from '../../../../engines/arm/arm-rationale.engine';
import { ARM_CHECKIN_KEY } from '../../../../engines/arm/arm-weekly-checkin.engine';
import { ARM_PAIN_DECISION_KEY } from '../../../../engines/arm/arm-pain-feedback.engine';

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

function seedTwoWeeksPain(extra: Record<string, unknown> = {}) {
  localStorage.setItem(
    ARM_CHECKIN_KEY,
    JSON.stringify([
      { id: 'c1', week: 1, dateIso: '2026-12-15', elbowPain010: 6, ...extra },
      { id: 'c2', week: 2, dateIso: '2026-12-22', elbowPain010: 7, ...extra },
    ]),
  );
}

describe('ArmPlanViewerV2: pain closed-loop причина/источник в плане (P1-2)', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
  });
  afterEach(() => cleanup());

  it('2 недели боли ≥4 показывают панель с источником и подсказкой о решении', () => {
    seedTwoWeeksPain();
    const { container } = render(<ArmPlanViewerV2 plan={makePlan()} />);
    const box = container.querySelector('[data-arm="v2-pain-feedback"]');
    expect(box).toBeTruthy();
    expect(box?.getAttribute('data-action')).toBe('reduce_volume');
    const text = box?.textContent || '';
    expect(text).toMatch(/боль/i);
    expect(text).toContain('42741895');
    expect(text).toMatch(/не диагноз/i);
    expect(text).toMatch(/Примите или отклоните/);
  });

  it('сохранённое решение decline показывается и не просит повторить в ту же неделю', () => {
    seedTwoWeeksPain();
    localStorage.setItem(
      ARM_PAIN_DECISION_KEY,
      JSON.stringify([
        {
          id: 'pd-1',
          week: 1,
          dateIso: '2026-12-26',
          action: 'decline',
          painAvgLast2: 6.5,
          redFlags: [],
        },
      ]),
    );
    const { container } = render(<ArmPlanViewerV2 plan={makePlan()} />);
    const saved = container.querySelector('[data-arm="v2-pain-decision-saved"]');
    expect(saved?.textContent || '').toContain('Отклонено');
    expect(container.querySelector('[data-arm="v2-pain-feedback"]')?.textContent || '').not.toContain(
      'Примите или отклоните',
    );
  });

  it('красный флаг в чек-ине переводит контур в «стоп, к врачу»', () => {
    seedTwoWeeksPain({ redFlags: ['night_pain'] });
    const { container } = render(<ArmPlanViewerV2 plan={makePlan()} />);
    const box = container.querySelector('[data-arm="v2-pain-feedback"]');
    expect(box?.getAttribute('data-action')).toBe('stop_and_doctor');
    expect(box?.textContent || '').toMatch(/стоп, к врачу/i);
    expect(box?.textContent || '').toMatch(/врач/i);
  });
});
