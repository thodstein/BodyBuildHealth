/**
 * arm-i18n-cards-group.test.tsx — ARM-язык (RU/EN/ES) для группы карточек и
 * библиотечных экранов: проверка отсутствия кириллицы в EN/ES-рендере,
 * реактивность переключения ARM-языка и следование глобальному локалю.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { resetArmFeatureFlags, setArmFeatureFlag } from '../../../../engines/arm/arm-feature-flags';
import { ARM_CHECKIN_KEY } from '../../../../engines/arm/arm-weekly-checkin.engine';
import { saveArmForceProfileRecord } from '../../../../engines/arm/arm-force-profile.engine';
import { ArmCheckinCard } from '../arm-checkin-card';
import { ArmPedCard, ArmPedConsole } from '../arm-ped-ui';
import { ArmForceProfileCard } from '../arm-force-profile-card';
import { ArmExerciseLibraryV2 } from '../arm-exercise-library-v2';
import { ArmRecoveryEvidencePanel } from '../arm-recovery-card';
import { ArmWorkMaxEditor } from '../arm-workmax-editor';
import { ArmExSwapSheet } from '../arm-ex-swap-sheet';
import { ArmExerciseMedia } from '../arm-exercise-media';
import { ArmRuleZonesAndAdvisor, ArmTechniqueAdvisorCard } from '../arm-technique-advisor-card';
import { ArmHeatmap } from '../ArmHeatmap';
import { ArmProgramLibraryScreen } from '../ArmProgramLibraryScreen';
import { ArmProgramLibraryPicker } from '../ArmProgramLibraryPicker';
import { ArmPlannerEntry } from '../arm-planner-entry';

vi.mock('../ArmAutoConstructor', () => ({
  ArmAutoConstructor: () => React.createElement('div', { 'data-testid': 'legacy-mock' }),
}));

const CYR = /[\u0400-\u04FF]/;

function expectNoCyrillic(root: Element): void {
  expect(root.textContent || '').not.toMatch(CYR);
  for (const el of Array.from(root.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))) {
    for (const attr of ['aria-label', 'placeholder', 'title', 'alt']) {
      const val = el.getAttribute(attr);
      if (val) expect(val, `${el.tagName} ${attr}`).not.toMatch(CYR);
    }
  }
}

function heatmapPlan(): any {
  return {
    level: 'intermediate',
    weeks: [
      { week: 1, sessions: [{ exercises: [{ muscle: 'wrist_flexors', sets: 6 }] }] },
      { week: 2, sessions: [{ exercises: [{ muscle: 'pronators', sets: 2 }] }] },
    ],
  };
}

const PAIN_CHECKINS = [
  { id: 'g-ci-1', week: 1, dateIso: '2026-01-06', energy010: 7, elbowPain010: 6 },
  { id: 'g-ci-2', week: 2, dateIso: '2026-01-13', energy010: 7, elbowPain010: 7 },
];

beforeEach(() => {
  cleanup();
  localStorage.clear();
  resetArmFeatureFlags();
  clearArmLang();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  clearArmLang();
  resetArmFeatureFlags();
  setLocale('ru');
  localStorage.clear();
});

describe('ARM ES: карточки без кириллицы', () => {
  beforeEach(() => {
    setArmLang('es');
  });

  it('чек-ин и PED-карточка/консоль', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(ARM_CHECKIN_KEY, JSON.stringify(PAIN_CHECKINS));
    const checkin = render(<ArmCheckinCard week={3} />);
    expectNoCyrillic(checkin.container);
    checkin.unmount();

    const card = render(
      <ArmPedCard ageYears={28} sex="male" initial={{ pedStatus: 'declared', pharmaPhase: 'on_course' }} />,
    );
    expectNoCyrillic(card.container);
    card.unmount();

    const consoleView = render(
      <ArmPedConsole
        ageYears={26}
        sex="male"
        initial={{
          pedStatus: 'declared',
          pharmaPhase: 'on_course',
          linkedSubstances: [{ name: 'Testosterone', class: 'AAS', matched: true, id: 'test_enan' }],
        }}
      />,
    );
    expectNoCyrillic(consoleView.container);
  });

  it('профиль силы, восстановление, WorkMax и шит замены', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    saveArmForceProfileRecord({
      id: 'g-fp-l',
      dateIso: '2026-12-20',
      protocol: 'iso_3x3',
      grip: 'pron',
      side: 'left',
      valueKg: 24,
    });
    saveArmForceProfileRecord({
      id: 'g-fp-r',
      dateIso: '2026-12-20',
      protocol: 'iso_3x3',
      grip: 'pron',
      side: 'right',
      valueKg: 30,
    });
    const force = render(<ArmForceProfileCard />);
    expectNoCyrillic(force.container);
    force.unmount();

    const recovery = render(<ArmRecoveryEvidencePanel />);
    expectNoCyrillic(recovery.container);
    recovery.unmount();

    const workmax = render(
      <ArmWorkMaxEditor
        workMax={{ wrist_flexors: 30, pronators: 25 }}
        bench={{ rtKg: 60 }}
        onChangeWorkMax={() => {}}
        onChangeBench={() => {}}
        defaultOpen
      />,
    );
    expectNoCyrillic(workmax.container);
    workmax.unmount();

    const swap = render(
      <ArmExSwapSheet
        open
        title="Замена упражнения"
        currentExerciseId="wrist_curl_bb"
        equipment={['dumbbell']}
        onSelect={() => {}}
        onClose={() => {}}
      />,
    );
    expectNoCyrillic(swap.container);
  });

  it('медиа упражнения и подсказка техники', () => {
    const media = render(<ArmExerciseMedia exerciseId="rolling_thunder" />);
    expectNoCyrillic(media.container);
    media.unmount();

    const advisor = render(
      <ArmTechniqueAdvisorCard
        currentTechnique="balanced"
        weakPoints={['supinators']}
        strongPoints={['pronators', 'risers']}
        deadPoints={['cup_start']}
        onApply={() => {}}
      />,
    );
    expectNoCyrillic(advisor.container);
    advisor.unmount();

    const zones = render(<ArmRuleZonesAndAdvisor zonesOnly onChangeZones={() => {}} weakPoints={['supinators']} />);
    expectNoCyrillic(zones.container);
  });
});

describe('ARM ES: библиотечные экраны без кириллицы', () => {
  beforeEach(() => {
    setArmLang('es');
  });

  it('каталог упражнений и тепловая карта', () => {
    const library = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    expectNoCyrillic(library.container);
    library.unmount();

    const heatmap = render(<ArmHeatmap plan={heatmapPlan()} />);
    expectNoCyrillic(heatmap.container);
  });

  it('библиотека программ: пикер, полноэкранный экран и точка входа планировщика', async () => {
    const picker = render(<ArmProgramLibraryPicker onPick={() => {}} onPickBuild={() => {}} />);
    expectNoCyrillic(picker.container);
    picker.unmount();

    const screenView = render(<ArmProgramLibraryScreen open onClose={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expectNoCyrillic(dialog);
    screenView.unmount();

    setArmFeatureFlag('armPlannerV2', false);
    const entry = render(<ArmPlannerEntry />);
    await waitFor(() => expect(entry.container.querySelector('[data-testid="legacy-mock"]')).toBeTruthy());
    expectNoCyrillic(entry.container);
    expect(screen.getByRole('button', { name: '← Nuevo planificador ARM' })).toBeTruthy();
  });
});

describe('ARM EN: те же экраны без кириллицы', () => {
  beforeEach(() => {
    setArmLang('en');
  });

  it('ключевые карточки и библиотеки в EN', () => {
    const workmax = render(
      <ArmWorkMaxEditor
        workMax={{ wrist_flexors: 30 }}
        onChangeWorkMax={() => {}}
        onChangeBench={() => {}}
        defaultOpen
      />,
    );
    expect(workmax.container.textContent).toContain('Working maxes by muscle (kg)');
    expectNoCyrillic(workmax.container);
    workmax.unmount();

    const library = render(<ArmExerciseLibraryV2 onBack={() => {}} />);
    expectNoCyrillic(library.container);
    library.unmount();

    const picker = render(<ArmProgramLibraryPicker onPick={() => {}} />);
    expectNoCyrillic(picker.container);
  });
});

describe('ARM: реактивность языка и следование глобальному локалю', () => {
  it('setArmLang переключает RU → EN → ES → RU без перемонтирования', () => {
    const { container } = render(
      <ArmWorkMaxEditor
        workMax={{ wrist_flexors: 30 }}
        onChangeWorkMax={() => {}}
        onChangeBench={() => {}}
        defaultOpen
      />,
    );
    expect(container.textContent).toContain('Рабочие максимумы по мышцам (кг)');

    act(() => setArmLang('en'));
    expect(container.textContent).toContain('Working maxes by muscle (kg)');
    expect(container.textContent).not.toContain('Рабочие максимумы');
    expectNoCyrillic(container);

    act(() => setArmLang('es'));
    expect(container.textContent).toContain('Máximos de trabajo por músculo (kg)');
    expect(container.textContent).not.toContain('Working maxes by muscle');
    expectNoCyrillic(container);

    act(() => setArmLang('ru'));
    expect(container.textContent).toContain('Рабочие максимумы по мышцам (кг)');
  });

  it('без ARM-переопределения следует setLocale(en/ru)', () => {
    const { container } = render(<ArmHeatmap plan={heatmapPlan()} />);
    expect(container.textContent).toContain('Тепловая карта');

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Muscle volume heatmap — arm');
    expectNoCyrillic(container);

    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Тепловая карта');
    expect(container.textContent).not.toContain('Muscle volume heatmap');
  });
});
