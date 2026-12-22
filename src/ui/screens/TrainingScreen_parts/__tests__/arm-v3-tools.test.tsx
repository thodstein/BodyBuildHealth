import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from '../arm-v3-tools';
import { ArmLiveLogCard } from '../arm-live-log-card';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';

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
  return finalizeArmPlan(buildArmPlan(INPUT), { level: 'intermediate' });
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});

describe('ARM v3 tools: planner tabs', () => {
  it('Pro mode exposes coach / protocol / backup tabs', () => {
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Тренер' }));
    expect(container.querySelector('[data-arm="v3-coach-workspace"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Протокол' }));
    expect(container.querySelector('[data-arm="v3-protocol-import"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Бэкап' }));
    expect(container.querySelector('[data-arm="v3-backup"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v3-cloud-sync"]')).toBeTruthy();
  });
});

describe('ArmPlanViewerV2 v3 integration', () => {
  it('has notes/video tab, export actions and closed-loop card', () => {
    const plan = makePlan();
    const { container } = render(<ArmPlanViewerV2 plan={plan} />);
    const tabs = screen.getAllByRole('tab');
    fireEvent.click(tabs.find((t) => t.textContent === 'Заметки и видео')!);
    expect(container.querySelector('[data-arm="v3-plan-notes"]')).toBeTruthy();
    fireEvent.click(tabs.find((t) => /Объём и графики/.test(t.textContent || ''))!);
    expect(container.querySelector('[data-arm="v3-closed-loop"]')).toBeTruthy();
    fireEvent.click(tabs.find((t) => t.textContent === 'Экспорт')!);
    expect(screen.getByRole('button', { name: 'Сохранить MD' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Печать / PDF' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Календарь ICS' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Поделиться/копировать' })).toBeTruthy();
  });
});

describe('ARM v3 cards', () => {
  it('coach workspace adds athlete and attaches plan', () => {
    const plan = makePlan();
    const { container } = render(<ArmCoachWorkspaceCard plan={plan} />);
    const nameInput = container.querySelector('input[aria-label="Имя атлета"]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Иван' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить атлета' }));
    expect(container.querySelector('[data-arm="v3-coach-athlete"]')).toBeTruthy();
    expect(container.textContent).toContain('Иван');
    fireEvent.click(screen.getByRole('button', { name: 'Привязать текущий план' }));
    expect(container.textContent).toMatch(/План привязан/);
  });

  it('protocol importer parses pasted text and shows preview', () => {
    const { container } = render(<ArmProtocolImportCard />);
    const ta = container.querySelector('textarea[aria-label="Текст протокола"]') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'Снаряд: Rolling Thunder\n1; 60; взял\n2; 65; не взял' } });
    fireEvent.click(screen.getByRole('button', { name: 'Разобрать текст' }));
    expect(container.textContent).toContain('Предпросмотр');
    expect(container.textContent).toContain('60 кг');
    expect(screen.getByRole('button', { name: 'Сохранить в журнал платформы' })).toBeTruthy();
  });

  it('backup card creates backup and validates JSON', () => {
    localStorage.setItem('he_arm_last_plan', '{"weeks":[]}');
    const { container } = render(<ArmBackupRestoreCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Создать бэкап' }));
    const ta = container.querySelector('textarea[aria-label="JSON бэкапа ARM"]') as HTMLTextAreaElement;
    expect(ta.value).toContain('arm-backup');
    fireEvent.click(screen.getByRole('button', { name: 'Проверить JSON' }));
    expect(container.textContent).toMatch(/Бэкап корректен/);
  });

  it('live-log card opens and accepts a set + pain', () => {
    const { container } = render(
      <ArmLiveLogCard
        days={[
          {
            label: 'Тяга · ARM',
            exercises: [
              {
                name: 'Сгибание кисти',
                muscleGroup: 'wrist_flexors',
                targetSets: [{ weight: 30, reps: 8, rir: 2 }],
              },
            ],
          },
        ]}
        dayIdx={0}
        weekNumber={1}
        focus="ARM"
      />,
    );
    expect(container.querySelector('[data-arm="live-log"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть' }));
    fireEvent.change(container.querySelector('input[aria-label="Вес, кг"]')!, { target: { value: '30' } });
    fireEvent.change(container.querySelector('input[aria-label="Повторы"]')!, { target: { value: '8' } });
    fireEvent.change(container.querySelector('input[aria-label="RIR"]')!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '+ подход' }));
    expect(container.textContent).toContain('30×8');
    fireEvent.change(container.querySelector('input[aria-label="Боль локтя 0–10"]')!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить live-лог' }));
    expect(container.textContent).toMatch(/подходов в дневник: 1/);
    expect(container.textContent).toMatch(/боль сохранена/);
  });
});
