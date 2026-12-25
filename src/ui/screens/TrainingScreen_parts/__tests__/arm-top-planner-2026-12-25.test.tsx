/**
 * arm-top-planner-2026-12-25.test.tsx — топ-планировщик ARM 25.12.2026:
 *  - библиотека упражнений (167), методика/источники и глоссарий из Home;
 *  - человекочитаемые подписи нагрузки/оборудования/сессий без raw enum-токенов;
 *  - библиотека программ передаёт safety-профиль (травмы/дни) в компилятор;
 *  - план-вьюер: сводка, горизонтальные вкладки/недели, нет дубля характера, WhySheet сбрасывает вкладку;
 *  - годовой план без выдуманных пиков по умолчанию; чек-ин получает реальную неделю.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { ArmProgramLibraryV2 } from '../arm-program-library-v2';
import { ArmAnnualTimelineV2 } from '../arm-annual-timeline-v2';
import { armExerciseLoadText, armLoadKindRu, armReadyLoadText, armSessionLabelRu } from '../arm-labels-ru';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { attachArmExplanations } from '../../../../engines/arm/arm-rationale.engine';
import { ARM_READY_PROGRAMS } from '../../../../engines/arm/arm-ready-programs';
import { ARM_METHODOLOGY_PRINCIPLES } from '../../../../engines/arm/arm-methodology';
import { armPlanProgress } from '../../../../engines/arm/arm-plan-progress';
import { localIsoDate } from '../../../../core/local-date';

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

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});
afterEach(() => cleanup());

describe('ARM labels: человекочитаемые подписи без raw enum', () => {
  it('armLoadKindRu / armReadyLoadText / armExerciseLoadText / session labels', () => {
    expect(armLoadKindRu('pctWorkMax')).toBe('% от рабочего максимума');
    expect(armLoadKindRu('pct1rm')).toBe('% от 1ПМ');
    expect(armLoadKindRu('band')).toBe('резиновая лента');
    expect(armReadyLoadText({ kind: 'pctWorkMax', value: 80 })).toContain('80% от рабочего максимума');
    expect(armReadyLoadText({ kind: 'holdSec', value: 15 })).toBe('статика 15 с');
    expect(armReadyLoadText({ kind: 'band' })).toBe('резиновая лента');
    expect(armExerciseLoadText({ equipment: 'band', loadMode: 'band', workSets: [] })).toBe('резиновая лента');
    expect(armExerciseLoadText({ equipment: 'grip_tool', loadMode: 'tool', workSets: [] })).toContain('снаряд');
    expect(armExerciseLoadText({ workSets: [{ weight: 24 }] })).toBe('24 кг');
    expect(armSessionLabelRu('TableCup')).toBe('Стол · cup');
    expect(armSessionLabelRu('BackPress')).not.toBe('BackPress');
  });
});

describe('ARM Home: база знаний и библиотека упражнений', () => {
  it('Home показывает сводку, методику/источники, глоссарий и 167 упражнений', () => {
    const { container } = render(<ArmPlannerV2 />);
    expect(container.querySelector('[data-arm="v2-home-stats"]')?.textContent).toContain('64');
    expect(container.querySelector('[data-arm="v2-home-stats"]')?.textContent).toContain('167');
    expect(container.querySelector('[data-arm="v2-home-stats"]')?.textContent).toContain(
      String(ARM_METHODOLOGY_PRINCIPLES.length),
    );

    fireEvent.click(screen.getByRole('button', { name: /Методика и источники/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('принципов методики');
    expect(dialog.querySelectorAll('[data-arm="knowledge-principle"]').length).toBeGreaterThanOrEqual(10);
    fireEvent.click(screen.getByRole('tab', { name: /Глоссарий/ }));
    const search = screen.getByLabelText('Поиск по глоссарию');
    fireEvent.change(search, { target: { value: 'MEV' } });
    expect(dialog.querySelectorAll('[data-arm="knowledge-term"]').length).toBeGreaterThan(0);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(container.querySelector('[data-arm="v2-open-exercises"]')!);
    expect(container.querySelector('[data-arm="v2-exercise-library"]')).toBeTruthy();
    const exCount = container.querySelector('[data-arm="v2-exercise-count"]')!.textContent || '';
    expect(exCount).toContain('167');
    const exSearch = screen.getByLabelText('Поиск по упражнениям ARM');
    fireEvent.change(exSearch, { target: { value: 'rolling thunder' } });
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]').length).toBeLessThan(167);
    fireEvent.click(container.querySelector('[data-arm="v2-exercise-card"]')!);
    expect(screen.getByRole('dialog').querySelector('[data-arm="v2-exercise-detail"]')).toBeTruthy();
    expect(screen.getByRole('dialog').textContent).toContain('Техника выполнения');
  });
});

describe('ARM library: человекочитаемость и safety-профиль', () => {
  it('фильтры сворачиваемые, карточки показывают русские причины совпадения', () => {
    const { container } = render(
      <ArmProgramLibraryV2
        profile={{
          discipline: 'armwrestling',
          goal: 'strength',
          level: 'intermediate',
          gymProfileId: 'full_gym',
          daysPerWeek: 4,
        }}
      />,
    );
    expect(container.querySelector('[data-arm="v2-library"]')).toBeTruthy();
    const reasons = container.querySelector('[data-arm="v2-compat-reasons"]')?.textContent || '';
    expect(reasons).toContain('оборудование: Полный зал');
    expect(reasons).not.toContain('full_gym');
    // Можно свернуть/развернуть фильтры
    const toggle = screen.getByRole('button', { name: /Фильтры/ });
    expect(toggle.getAttribute('aria-expanded')).toBeTruthy();
    const before = toggle.getAttribute('aria-expanded');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).not.toBe(before);
  });

  it('деталь программы не содержит raw pctworkmax/band/full_gym и показывает нагрузку словами', () => {
    const { container } = render(<ArmProgramLibraryV2 />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]);
    const detail = container.querySelector('[data-arm="v2-program-detail"]')!;
    const text = detail.textContent || '';
    expect(text).not.toMatch(/pctworkmax|pctWorkMax|full_gym|home_minimal|\bacute_pain\b|\bTableHeavy\b/);
    expect(text).toContain('Оборудование');
    expect(text).toContain('Точно (faithful)');
    expect(text).not.toContain('pctworkmax');
  });

  it('адаптация учитывает травмы/дни из профиля и пишет safety-поля в inputSnapshot', async () => {
    const onPick = vi.fn();
    const { container } = render(
      <ArmProgramLibraryV2
        profile={{
          discipline: 'armwrestling',
          level: 'intermediate',
          goal: 'strength',
          technique: 'hook',
          weeks: 8,
          daysPerWeek: 3,
          injuries: ['elbow'],
        }}
        onPickPlan={onPick}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Адаптировать' }));
    fireEvent.click(screen.getByRole('button', { name: 'Собрать план' }));
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    const plan = onPick.mock.calls[0][0];
    expect(Array.isArray(plan.inputSnapshot?.injuries)).toBe(true);
    expect(plan.inputSnapshot.injuries.length).toBeGreaterThan(0);
    expect(plan.inputSnapshot.injuries[0].muscle).toBe('elbow');
    expect(plan.inputSnapshot.daysPerWeek || plan.weeks?.[0]?.sessions?.length).toBeTruthy();
  });
});

describe('ARM plan viewer: сводка, горизонтальные вкладки и WhySheet', () => {
  it('показывает статистику, активную неделю и не дублирует характер сессии', () => {
    const plan = makePlan();
    const { container, rerender } = render(<ArmPlanViewerV2 plan={plan} initialWeek={2} />);
    const stats = container.querySelector('[data-arm="v2-plan-stats"]')?.textContent || '';
    expect(stats).toContain('сессий');
    expect(stats).toContain('пик объёма');
    expect(container.querySelector('.av2-tabs.av2-scroll-row')).toBeTruthy();
    expect(container.querySelector('.av2-weeks.av2-scroll-row')).toBeTruthy();
    expect(container.querySelectorAll('.av2-week-btn[aria-pressed="true"]').length).toBe(1);
    expect(container.querySelector('.av2-week-btn[aria-pressed="true"]')?.textContent || '').toContain('Н2');

    // Неделя 1: сессия «Стол · тяжёлая» не должна печатать «· тяжёлая · тяжёлая»
    fireEvent.click(screen.getByRole('button', { name: /^Н1/ }));
    const sessionText = container.querySelector('.av2-session')?.textContent || '';
    expect(sessionText).toBeTruthy();
    expect(sessionText).not.toMatch(/(тяжёлая|техника|памп)(?:\s*·\s*)\1/i);

    rerender(<ArmPlanViewerV2 plan={plan} initialWeek={3} />);
    expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
  });

  it('WhySheet сбрасывает вкладку на «Почему» и скрывает упражненческие вкладки для плана', () => {
    const plan = makePlan();
    const { container } = render(<ArmPlanViewerV2 plan={plan} />);
    const firstWhyEx = container.querySelector('.av2-why-btn') as HTMLButtonElement;
    fireEvent.click(firstWhyEx);
    fireEvent.click(screen.getAllByRole('tab').find((t) => t.textContent === 'Как делать')!);
    expect(screen.getByRole('dialog').textContent).toContain('Исходное положение');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Почему такой план?' }));
    const dialog = screen.getByRole('dialog');
    // Сброшено на «Почему»: план-объяснения на месте, а не заглушка «Выберите упражнение»
    expect(dialog.textContent).not.toContain('Выберите упражнение');
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toContain('Почему');
    expect(tabs).toContain('Источник');
    expect(tabs).not.toContain('Как делать');
  });
});

describe('ARM annual + check-in: честность и реальная неделя', () => {
  it('годовой план по умолчанию без выдуманных стартов и предупреждает о мусорных строках', () => {
    const { container } = render(<ArmAnnualTimelineV2 initialWeeks={8} initialStartDate="2027-01-04" />);
    const ta = screen.getByLabelText('Пики года') as HTMLTextAreaElement;
    expect(ta.value).toBe('');
    expect(container.textContent).not.toContain('Главный старт');
    fireEvent.change(ta, { target: { value: 'плохая строка\n1:без приоритета' } });
    expect(container.textContent).toContain('Пропущено строк');
  });

  it('чек-ин получает неделю из плана; 2 недели боли дают тренд-предупреждение', () => {
    const plan: any = makePlan();
    plan.inputSnapshot = { ...(plan.inputSnapshot || {}), planStartWeek: '2026-12-14' };
    const expectedWeek = armPlanProgress(plan, localIsoDate()).currentWeek || 1;
    localStorage.setItem('he_arm_last_plan', JSON.stringify(plan));
    localStorage.setItem(
      'he_arm_checkins_v1',
      JSON.stringify([
        { id: 'c1', week: 1, dateIso: '2027-01-05', energy010: 6, elbowPain010: 5 },
        { id: 'c2', week: 2, dateIso: '2027-01-12', energy010: 6, elbowPain010: 6 },
      ]),
    );
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    const card = container.querySelector('[data-arm="v2-checkin-card"]')!;
    expect(card.textContent).toContain(`Чек-ин готовности · нед ${expectedWeek}`);
    expect(card.querySelector('[data-arm="checkin-trend"]')?.textContent || '').toMatch(
      /две недели|разгрузка|Боль локтя/i,
    );
    expect(card.textContent).toContain('Записей: 2');
  });
});
