import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';

const sharedSignals = {
  acwrRatio: 1.42,
  acwrZone: 'caution',
  readinessRecovery: 64,
  strengthTotalKg: 480,
  strengthDots: 312,
  jointPainMax: 6,
  jointPhase: 'acute',
  jointName: 'колено',
  qualityScore: 78,
  volumeSets: 12,
  volumeTonnageKg: 4200,
  tempoLabel: '3-1-1-0',
  periodMode: 'Дизайнер',
  metabolicKcal: 2450,
  metabolicWaterMl: 2100,
  bbWeakCount: null,
  armWeakCount: null,
  armliftActiveCount: null,
  wlWeakCount: null,
  smWeakCount: null,
  labSelectedCount: 1,
  mixSavedCount: 2,
};

const sharedBadges = {
  intelligence_hub: { text: '64% · ACWR 1.42', color: '#fff' },
  strength_analysis: { text: '480 кг · 312 DOTS', color: '#fff' },
  volume_hub: { text: '12 сетов · 4 200 кг', color: '#fff' },
  quality_hub: { text: '78/100', color: '#fff' },
  periodization_taper_hub: { text: 'Дизайнер', color: '#fff' },
  exercise_lab: { text: '1 выбр.', color: '#fff' },
  tempo_hub: { text: '3-1-1-0', color: '#fff' },
  joints_ortho: { text: 'колено · боль 6/10', color: '#fff' },
  metabolic_hub: { text: '2450 ккал · 2.1 л', color: '#fff' },
  mix_hub: { text: '2 сохр.', color: '#fff' },
  video_lab_hub: { text: '82/100 · 3 разб.', color: '#fff' },
};

vi.mock('../../../../engines/pro/intel-signals.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/pro/intel-signals.engine')>();
  return {
    ...actual,
    collectIntelSignals: () => sharedSignals,
    readHubBadgeMap: () => sharedBadges,
    buildIntelDailyBrief: () => [],
  };
});

vi.mock('../UnifiedIntelligenceHub', () => ({
  UnifiedIntelligenceHub: () => <div data-testid="mock-intel">mock-intel</div>,
}));
vi.mock('../StrengthAnalysisHub', () => ({
  StrengthAnalysisHub: () => <div data-testid="mock-strength">mock-strength</div>,
}));
vi.mock('../VolumeHub', () => ({
  VolumeHub: () => <div data-testid="mock-volume">mock-volume</div>,
}));
vi.mock('../QualityHub', () => ({
  QualityHub: () => <div data-testid="mock-quality">mock-quality</div>,
}));
vi.mock('../PeriodizationHub', () => ({
  PeriodizationHub: () => <div data-testid="mock-period" />,
}));
vi.mock('../ExerciseLabMerged', () => ({
  default: () => <div data-testid="mock-exercise">mock-exercise</div>,
}));
vi.mock('../TempoTab', () => ({
  TempoTab: () => <div data-testid="mock-tempo">mock-tempo</div>,
}));
vi.mock('../JointMasterCard', () => ({
  JointMasterCard: () => <div data-testid="mock-joints">mock-joints</div>,
}));
vi.mock('../StudioRecoveryMetabolicSection', () => ({
  default: () => <div data-testid="mock-metabolic" />,
}));
vi.mock('../StudioProteinKidneySection', () => ({
  default: () => <div data-testid="mock-kidney" />,
}));
vi.mock('../StudioPeriMealSection', () => ({
  default: () => <div data-testid="mock-peri" />,
}));
vi.mock('../MixHub', () => ({
  MixHub: () => <div data-testid="mock-mix" />,
}));

import TrainingIntelligenceDashboard from '../TrainingIntelligenceDashboard';
import { TrainingStudioHub } from '../TrainingStudioHub';
import { ModulesSettingsCard } from '../../ProfileScreen_v2/ModulesSettingsCard';
import {
  MODULES_EVENT,
  MODULES_KEY,
  getDisabledModules,
  resetDisabledModules,
  setModuleDisabled,
} from '../../../../engines/studios/modules';
import { setLocale } from '../../../../data/interactions-labels';

const baseProps = {
  manualResult: null,
  level: 'intermediate',
  historyWorkouts: [],
  tprofile: null,
  readinessRecovery: 64,
  readinessFatigue: 32,
  mesoLength: 4,
  onBuildPlan: () => {},
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  act(() => setLocale('ru'));
  vi.clearAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

function renderDash(onOpenTool = vi.fn()) {
  render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={onOpenTool as any} />);
  return onOpenTool;
}

describe('X-06 — дашборд «Интеллект тренировки» уважает модули', () => {
  it('скрытая студия не рендерится, frozen остаются, футер сообщает число скрытых модулей', () => {
    setModuleDisabled('exercise', true);
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    expect(container.querySelector('[data-studio-row="exercise"]')).toBeNull();
    expect(container.querySelector('[data-studio-row="diagnostic"]')).not.toBeNull();
    expect(container.querySelector('[data-studio-row="biomechanics"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-studio-row]').length).toBe(6);
    const text = (container.textContent || '').replace(/\s+/g, ' ');
    expect(text).toContain('7 студий · 22 калькуляторов');
    expect(text).toContain('Скрыто модулей: 1 · изменить в Профиль → Настройки → Модули');
  });

  it('скрытый раздел исчезает из строки студии и из результатов поиска', () => {
    setModuleDisabled('exercise:tempo', true);
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    const exRow = container.querySelector('[data-studio-row="exercise"]');
    expect(exRow).not.toBeNull();
    expect(exRow?.textContent).toContain('Упражнение');
    expect(exRow?.textContent).not.toContain('Темп');

    const input = screen.getByLabelText('Поиск по студиям и калькуляторам');
    fireEvent.change(input, { target: { value: 'TUT' } });
    const results = container.querySelector('[aria-label="Результаты поиска"]');
    expect(results?.textContent).toContain('Найдено: 1');
    expect(results?.textContent).toContain('Упражнение');
    expect(results?.textContent).not.toContain('Темп');
    expect(container.textContent).not.toContain('Темп');

    fireEvent.change(input, { target: { value: 'метроном' } });
    expect(container.querySelector('[aria-label="Результаты поиска"]')?.textContent).toContain('Найдено: 0');

    fireEvent.change(input, { target: { value: '1RM' } });
    expect(container.querySelector('[aria-label="Результаты поиска"]')?.textContent).toContain('Сила');
  });

  it('студия, у которой скрыты все разделы, исчезает со строки реестра', () => {
    for (const id of ['load:intelligence', 'load:strength', 'load:volume', 'load:quality', 'load:periodization']) {
      setModuleDisabled(id, true);
    }
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    expect(container.querySelector('[data-studio-row="load"]')).toBeNull();
    expect(container.querySelectorAll('[data-studio-row]').length).toBe(6);
    expect(container.textContent).toContain('Скрыто модулей: 5');
    expect(container.querySelector('[data-studio-row="diagnostic"]')).not.toBeNull();
  });

  it('подписка: смена модуля во время открытого дашборда сразу скрывает строку', () => {
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    expect(container.querySelector('[data-studio-row="recovery"]')).not.toBeNull();
    act(() => {
      setModuleDisabled('recovery', true);
    });
    expect(container.querySelector('[data-studio-row="recovery"]')).toBeNull();
    expect(screen.getByTestId('intel-modules-note').textContent).toContain('Скрыто модулей: 1');
  });

  it('подписка: поиск на лету убирает скрытый раздел из выдачи и возвращает его при включении', () => {
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    const input = screen.getByLabelText('Поиск по студиям и калькуляторам') as HTMLInputElement;
    const results = () => container.querySelector('[aria-label="Результаты поиска"]');
    fireEvent.change(input, { target: { value: 'TUT' } });
    expect(results()?.textContent).toContain('Найдено: 2');
    expect(results()?.textContent).toContain('Студия упражнения › Темп');
    expect(results()?.textContent).toContain('Студия упражнения › Упражнение');

    act(() => {
      setModuleDisabled('exercise:tempo', true);
    });
    expect(input.value).toBe('TUT');
    expect(results()?.textContent).toContain('Найдено: 1');
    expect(results()?.textContent).toContain('Студия упражнения › Упражнение');
    expect(results()?.textContent).not.toContain('Темп');
    expect(container.textContent).not.toContain('Темп');

    act(() => {
      setModuleDisabled('exercise:tempo', false);
    });
    expect(results()?.textContent).toContain('Найдено: 2');
    expect(results()?.textContent).toContain('Студия упражнения › Темп');
  });

  it('подписка: скрытие студии по id на лету убирает её разделы из поиска, включение возвращает', () => {
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    const input = screen.getByLabelText('Поиск по студиям и калькуляторам') as HTMLInputElement;
    const results = () => container.querySelector('[aria-label="Результаты поиска"]');
    fireEvent.change(input, { target: { value: 'метаболика' } });
    expect(results()?.textContent).toContain('Найдено: 1');
    expect(results()?.textContent).toContain('Студия восстановления › Метаболика');

    act(() => {
      setModuleDisabled('recovery', true);
    });
    expect(input.value).toBe('метаболика');
    expect(results()?.textContent).toContain('Найдено: 0');
    expect(results()?.textContent).toContain('Ничего не найдено');
    expect(results()?.textContent).not.toContain('Метаболика');

    act(() => {
      setModuleDisabled('recovery', false);
    });
    expect(results()?.textContent).toContain('Найдено: 1');
    expect(results()?.textContent).toContain('Студия восстановления › Метаболика');
  });

  it('frozen-студии нельзя скрыть через хранилище', () => {
    localStorage.setItem(MODULES_KEY, JSON.stringify({ version: 1, disabled: ['diagnostic', 'biomechanics'] }));
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    expect(container.querySelector('[data-studio-row="diagnostic"]')).not.toBeNull();
    expect(container.querySelector('[data-studio-row="biomechanics"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-studio-row]').length).toBe(7);
  });

  it('избранное/недавние: скрытые раздел и студия исчезают, frozen остаются, storage не чистится', () => {
    localStorage.setItem(
      'he_intel_dash_favorites_v2',
      JSON.stringify(['load:strength', 'exercise:tempo', 'recovery:metabolic', 'diagnostic']),
    );
    localStorage.setItem(
      'he_intel_dash_recent_v2',
      JSON.stringify(['recovery', 'exercise:tempo', 'load:volume', 'biomechanics']),
    );
    setModuleDisabled('exercise:tempo', true);
    setModuleDisabled('recovery', true);
    const onOpen = vi.fn();
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={onOpen as any} />);
    const block = container.querySelector('[aria-label="Избранное и недавние"]');
    expect(block).not.toBeNull();
    const text = (block?.textContent || '').replace(/\s+/g, ' ');
    // Видимые: load:strength, load:volume (избранное/недавние), frozen diagnostic + biomechanics.
    expect(text).toContain('Студия нагрузки › Сила');
    expect(text).toContain('Студия нагрузки › Объём');
    expect(text).toContain('Студия диагностики');
    expect(text).toContain('Биомеханика · Видео-студия · пучки');
    // Скрытые: exercise:tempo, recovery:metabolic, студия recovery.
    expect(text).not.toContain('Темп');
    expect(text).not.toContain('Метаболика');
    expect(text).not.toContain('Студия восстановления');
    // Ключи пользователя в localStorage не удалены.
    expect(JSON.parse(localStorage.getItem('he_intel_dash_favorites_v2') || '[]')).toEqual([
      'load:strength',
      'exercise:tempo',
      'recovery:metabolic',
      'diagnostic',
    ]);
    expect(JSON.parse(localStorage.getItem('he_intel_dash_recent_v2') || '[]')).toEqual([
      'recovery',
      'exercise:tempo',
      'load:volume',
      'biomechanics',
    ]);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('клик по избранному со скрытой студией/разделом не открывает модуль (guard openKey)', () => {
    localStorage.setItem('he_intel_dash_favorites_v2', JSON.stringify(['load:strength', 'recovery']));
    const onOpen = renderDash();
    const block = screen.getByLabelText('Избранное и недавние');
    const strengthBtn = within(block).getByText('Студия нагрузки › Сила');
    const recoveryBtn = within(block).getByText('Студия восстановления');
    // Модули скрыты напрямую в storage (состояние рендера ещё старое) —
    // guard openKey/openSection читает свежий список disabled.
    localStorage.setItem(MODULES_KEY, JSON.stringify({ version: 1, disabled: ['load:strength', 'recovery'] }));
    fireEvent.click(strengthBtn);
    fireEvent.click(recoveryBtn);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('переключение модуля на лету скрывает избранное и возвращает его при включении', () => {
    localStorage.setItem('he_intel_dash_favorites_v2', JSON.stringify(['recovery', 'load:strength']));
    localStorage.setItem('he_intel_dash_recent_v2', JSON.stringify(['recovery:metabolic', 'diagnostic']));
    render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    const block = () => document.querySelector('[aria-label="Избранное и недавние"]');
    expect(block()?.textContent).toContain('Студия восстановления');
    expect(block()?.textContent).toContain('Студия восстановления › Метаболика');
    act(() => {
      setModuleDisabled('recovery', true);
    });
    expect(block()?.textContent).toContain('Студия нагрузки › Сила');
    expect(block()?.textContent).toContain('Студия диагностики');
    expect(block()?.textContent).not.toContain('Студия восстановления');
    expect(JSON.parse(localStorage.getItem('he_intel_dash_favorites_v2') || '[]')).toEqual([
      'recovery',
      'load:strength',
    ]);
    expect(JSON.parse(localStorage.getItem('he_intel_dash_recent_v2') || '[]')).toEqual([
      'recovery:metabolic',
      'diagnostic',
    ]);
    act(() => {
      setModuleDisabled('recovery', false);
    });
    expect(block()?.textContent).toContain('Студия восстановления');
    expect(block()?.textContent).toContain('Студия восстановления › Метаболика');
  });
});

describe('X-06 — хаб студии уважает модули', () => {
  it('скрытый раздел убран из оглавления; при одном оставшемся разделе нет таб-полосы', async () => {
    setModuleDisabled('exercise:tempo', true);
    const { container } = render(<TrainingStudioHub studioId="exercise" requestId={1} />);
    expect(container.querySelector('#tstudio-tab-exercise-tempo')).toBeNull();
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(0);
    expect(await screen.findByTestId('mock-exercise')).not.toBeNull();
  });

  it('скрытый initialSection → откат на первый видимый раздел', async () => {
    setModuleDisabled('load:strength', true);
    const { container } = render(<TrainingStudioHub studioId="load" initialSection="strength" requestId={1} />);
    expect(container.querySelector('#tstudio-tab-load-strength')).toBeNull();
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(5);
    expect(await screen.findByTestId('mock-intel')).not.toBeNull();
    expect(container.querySelector('#tstudio-tab-load-intelligence')?.getAttribute('aria-selected')).toBe('true');
  });

  it('активный раздел скрыли на лету → переходим на первый видимый', async () => {
    const { container } = render(<TrainingStudioHub studioId="load" initialSection="volume" requestId={1} />);
    expect(await screen.findByTestId('mock-volume')).not.toBeNull();
    act(() => {
      setModuleDisabled('load:volume', true);
    });
    expect(container.querySelector('#tstudio-tab-load-volume')).toBeNull();
    expect(await screen.findByTestId('mock-intel')).not.toBeNull();
    expect(container.querySelector('#tstudio-tab-load-intelligence')?.getAttribute('aria-selected')).toBe('true');
  });

  it('все разделы скрыты → пустое состояние, «← Все студии» работает', () => {
    setModuleDisabled('joints', true);
    const onExit = vi.fn();
    render(<TrainingStudioHub studioId="joints" requestId={1} onExit={onExit} />);
    const empty = screen.getByTestId('studio-all-sections-hidden');
    expect(empty.textContent).toContain('Все разделы этой студии скрыты в настройках модулей');
    expect(screen.queryByTestId('mock-joints')).toBeNull();
    fireEvent.click(screen.getByText(/← Все студии/));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('id студии скрыт (recovery), разделы не тронуты → пустое состояние, разделы не рендерятся', () => {
    setModuleDisabled('recovery', true);
    const { container } = render(
      <TrainingStudioHub studioId="recovery" initialSection="metabolic" requestId={1} onExit={vi.fn()} />,
    );
    const empty = screen.getByTestId('studio-all-sections-hidden');
    expect(empty.textContent).toContain('Все разделы этой студии скрыты в настройках модулей');
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(0);
    expect(container.querySelector('#tstudio-tab-recovery-metabolic')).toBeNull();
    expect(screen.queryByTestId('mock-metabolic')).toBeNull();
    expect(screen.queryByTestId('mock-kidney')).toBeNull();
    expect(screen.queryByTestId('mock-peri')).toBeNull();
    expect(screen.queryByTestId('mock-mix')).toBeNull();
    // скрыта именно студия: ключи разделов не переписываются
    expect(getDisabledModules()).toEqual(['recovery']);
  });

  it('студию скрыли на лету (id студии) → пустое состояние; включили → разделы и контент вернулись', async () => {
    const { container } = render(<TrainingStudioHub studioId="recovery" requestId={1} />);
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(4);
    expect(container.querySelector('#tstudio-tab-recovery-metabolic')).not.toBeNull();
    expect(await screen.findByTestId('mock-metabolic')).not.toBeNull();

    act(() => {
      setModuleDisabled('recovery', true);
    });
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(0);
    expect(container.querySelector('#tstudio-tab-recovery-metabolic')).toBeNull();
    expect(screen.queryByTestId('mock-metabolic')).toBeNull();
    expect(screen.getByTestId('studio-all-sections-hidden').textContent).toContain(
      'Все разделы этой студии скрыты в настройках модулей',
    );

    act(() => {
      setModuleDisabled('recovery', false);
    });
    expect(screen.queryByTestId('studio-all-sections-hidden')).toBeNull();
    expect(container.querySelectorAll('.tstudio-toc-btn').length).toBe(4);
    expect(await screen.findByTestId('mock-metabolic')).not.toBeNull();
  });

  it('все 5 разделов нагрузки скрыты → пустое состояние вместо обзора', () => {
    for (const id of ['load:intelligence', 'load:strength', 'load:volume', 'load:quality', 'load:periodization']) {
      setModuleDisabled(id, true);
    }
    render(<TrainingStudioHub studioId="load" requestId={1} />);
    expect(screen.getByTestId('studio-all-sections-hidden').textContent).toContain(
      'Все разделы этой студии скрыты в настройках модулей',
    );
  });
});

describe('X-06 — карточка «Модули» в настройках профиля', () => {
  it('показывает 5 не-frozen студий и их разделы, подсказка про данные на месте', () => {
    render(<ModulesSettingsCard />);
    expect(screen.getByText(/Скрытие не удаляет данные/)).toBeTruthy();
    const studios = document.querySelectorAll('[data-module-studio-row]');
    expect(Array.from(studios).map((el) => el.getAttribute('data-module-studio-row'))).toEqual([
      'load',
      'exercise',
      'joints',
      'recovery',
      'health',
    ]);
    expect(document.querySelector('[data-module-studio="diagnostic"]')).toBeNull();
    expect(document.querySelector('[data-module-studio="biomechanics"]')).toBeNull();
    expect(document.querySelectorAll('[data-module-section]').length).toBe(22);
    const tempoBtn = document.querySelector('[data-module-section="tempo"]') as HTMLButtonElement;
    expect(tempoBtn.getAttribute('aria-pressed')).toBe('true');
    expect(tempoBtn.textContent).toBe('Вкл');
    expect(tempoBtn.style.minHeight).toBe('44px');
  });

  it('переключатель раздела пишет storage и меняет aria-pressed/текст; сброс возвращает всё', () => {
    render(<ModulesSettingsCard />);
    const tempoBtn = document.querySelector('[data-module-section="tempo"]') as HTMLButtonElement;
    fireEvent.click(tempoBtn);
    expect(JSON.parse(localStorage.getItem(MODULES_KEY) || '{}')).toEqual({
      version: 1,
      disabled: ['exercise:tempo'],
    });
    expect(tempoBtn.getAttribute('aria-pressed')).toBe('false');
    expect(tempoBtn.textContent).toBe('Выкл');

    const resetBtn = document.querySelector('[data-module-reset]') as HTMLButtonElement;
    expect(resetBtn).not.toBeNull();
    expect(resetBtn.textContent).toContain('Вернуть все модули');
    fireEvent.click(resetBtn);
    expect(localStorage.getItem(MODULES_KEY)).toBeNull();
    expect(getDisabledModules()).toEqual([]);
    expect(document.querySelector('[data-module-reset]')).toBeNull();
    expect(tempoBtn.getAttribute('aria-pressed')).toBe('true');
    expect(tempoBtn.textContent).toBe('Вкл');
  });

  it('EN-локаль: названия студий и разделов на английском, возврат на RU — снова русские', () => {
    act(() => setLocale('en'));
    const { container } = render(<ModulesSettingsCard />);
    const text = (container.textContent || '').replace(/\s+/g, ' ');
    expect(text).toContain('Load studio');
    expect(text).toContain('Exercise studio');
    expect(text).toContain('Joints studio');
    expect(text).toContain('Recovery studio');
    expect(text).toContain('Health studio');
    expect(text).toContain('Load and adaptation kinetics: dose → response → plan');
    expect(text).toContain('Console');
    expect(text).toContain('Strength');
    expect(text).toContain('Periodization');
    expect(text).toContain('Tempo');
    expect(text).toContain('Joints & ortho');
    expect(text).toContain('Protein & kidneys');
    expect(text).toContain('Pre & post workout');
    expect(text).toContain('Mixes');
    expect(container.querySelector('[data-module-studio="recovery"]')?.getAttribute('aria-label')).toBe(
      'Studio "Recovery studio"',
    );
    expect(container.querySelector('[data-module-section="tempo"]')?.getAttribute('aria-label')).toBe(
      'Section "Tempo"',
    );
    expect(text).not.toMatch(/Студия нагрузки|Студия восстановления|До и после тренировки/);

    act(() => setLocale('ru'));
    const ru = (container.textContent || '').replace(/\s+/g, ' ');
    expect(ru).toContain('Студия нагрузки');
    expect(ru).toContain('Студия восстановления');
    expect(ru).toContain('Студия здоровья');
    expect(ru).toContain('Темп');
    expect(ru).toContain('До и после тренировки');
    expect(ru).not.toContain('Load studio');
    expect(ru).not.toContain('Pre & post workout');
  });

  it('переключатель студии скрывает её целиком; resetDisabledModules возвращает все', () => {
    render(<ModulesSettingsCard />);
    const studioBtn = document.querySelector('[data-module-studio="recovery"]') as HTMLButtonElement;
    fireEvent.click(studioBtn);
    expect(JSON.parse(localStorage.getItem(MODULES_KEY) || '{}').disabled).toEqual(['recovery']);
    expect(studioBtn.getAttribute('aria-pressed')).toBe('false');
    expect(studioBtn.textContent).toBe('Выкл');
    expect(getDisabledModules()).toEqual(['recovery']);

    act(() => {
      resetDisabledModules();
    });
    expect(studioBtn.getAttribute('aria-pressed')).toBe('true');
    expect(studioBtn.textContent).toBe('Вкл');
    expect(document.querySelector('[data-module-reset]')).toBeNull();
  });
});

describe('X-06 — карточка «Модули»: честность при сбое записи', () => {
  it('ошибка setItem: предупреждение, модуль остаётся включённым, событие не шлётся', () => {
    const events: Event[] = [];
    const listener = (e: Event) => events.push(e);
    window.addEventListener(MODULES_EVENT, listener);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      render(<ModulesSettingsCard />);
      const tempoBtn = document.querySelector('[data-module-section="tempo"]') as HTMLButtonElement;
      expect(tempoBtn.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(tempoBtn);
      expect(tempoBtn.getAttribute('aria-pressed')).toBe('true');
      expect(tempoBtn.textContent).toBe('Вкл');
      expect(localStorage.getItem(MODULES_KEY)).toBeNull();
      const warn = document.querySelector('[data-module-persist-warning]');
      expect(warn).not.toBeNull();
      expect(warn?.getAttribute('role')).toBe('alert');
      expect(warn?.textContent).toContain('Не удалось сохранить настройки модулей');
      expect(events).toHaveLength(0);
      spy.mockRestore();
      // после восстановления хранилища переключатель снова сохраняет и снимает предупреждение
      fireEvent.click(tempoBtn);
      expect(tempoBtn.getAttribute('aria-pressed')).toBe('false');
      expect(localStorage.getItem(MODULES_KEY)).toBeTruthy();
      expect(document.querySelector('[data-module-persist-warning]')).toBeNull();
      expect(events).toHaveLength(1);
    } finally {
      spy.mockRestore();
      window.removeEventListener(MODULES_EVENT, listener);
    }
  });

  it('ошибка removeItem при сбросе: предупреждение, список не сброшен', () => {
    setModuleDisabled('load', true);
    render(<ModulesSettingsCard />);
    const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      const resetBtn = document.querySelector('[data-module-reset]') as HTMLButtonElement;
      expect(resetBtn).not.toBeNull();
      fireEvent.click(resetBtn);
      expect(getDisabledModules()).toEqual(['load']);
      expect(document.querySelector('[data-module-reset]')).not.toBeNull();
      expect(document.querySelector('[data-module-persist-warning]')?.textContent).toContain(
        'Не удалось сохранить настройки модулей',
      );
    } finally {
      spy.mockRestore();
    }
  });

  it('EN-локаль: предупреждение о сбое записи на английском', () => {
    act(() => setLocale('en'));
    render(<ModulesSettingsCard />);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {});
    try {
      fireEvent.click(document.querySelector('[data-module-section="tempo"]') as HTMLButtonElement);
      const warn = document.querySelector('[data-module-persist-warning]');
      expect(warn?.textContent).toContain('Could not save module settings');
      expect(warn?.textContent).not.toContain('Не удалось');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('EN-локаль — студии и разделы в хабе и дашборде', () => {
  it('хаб: английские название/подзаголовок, вкладки разделов и aria-label; возврат на RU', () => {
    act(() => setLocale('en'));
    const { container } = render(<TrainingStudioHub studioId="load" requestId={1} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Load studio');
    expect(container.textContent).toContain('Load and adaptation kinetics: dose → response → plan');
    expect(container.querySelector('#tstudio-tab-load-overview')?.textContent).toContain('Overview');
    expect(container.querySelector('#tstudio-tab-load-intelligence')?.textContent).toContain('Console');
    expect(container.querySelector('#tstudio-tab-load-strength')?.textContent).toContain('Strength');
    expect(container.querySelector('#tstudio-tab-load-periodization')?.textContent).toContain('Periodization');
    expect(container.querySelector('#tstudio-tab-load-intelligence')?.textContent).not.toContain('Пульт');
    expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe(
      'Studio sections: Load studio',
    );
    expect(container.querySelector('.tstudio-toc')?.getAttribute('aria-label')).toBe('Studio contents: Load studio');
    expect(container.querySelector('.tstudio-toc-label')?.textContent).toBe('Sections');
    expect(container.querySelector('.tstudio-rail')?.getAttribute('aria-label')).toBe('Live studio readings');

    act(() => setLocale('ru'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Студия нагрузки');
    expect(container.querySelector('#tstudio-tab-load-overview')?.textContent).toContain('Обзор');
    expect(container.querySelector('#tstudio-tab-load-intelligence')?.textContent).toContain('Пульт');
    expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe(
      'Разделы студии: Студия нагрузки',
    );
  });

  it('дашборд: строки студий/разделов, поиск и aria-label на английском; возврат на RU', () => {
    act(() => setLocale('en'));
    const { container } = render(<TrainingIntelligenceDashboard {...baseProps} onOpenTool={vi.fn() as any} />);
    const loadRow = container.querySelector('[data-studio-row="load"]');
    expect(loadRow?.textContent).toContain('Load studio');
    expect(loadRow?.textContent).toContain('Load and adaptation kinetics: dose → response → plan');
    expect(loadRow?.textContent).toContain('Console');
    expect(loadRow?.textContent).toContain('Strength');
    expect(loadRow?.textContent).not.toContain('Студия нагрузки');
    expect(loadRow?.textContent).not.toContain('Пульт');
    const exRow = container.querySelector('[data-studio-row="exercise"]');
    expect(exRow?.textContent).toContain('Exercise studio');
    expect(exRow?.textContent).toContain('Tempo');
    expect(container.querySelector('[data-studio-row="diagnostic"]')?.textContent).toContain('Diagnostics studio');
    const searchInput = screen.getByLabelText('Search studios and calculators');
    expect(searchInput).toBeTruthy();
    expect(screen.getByLabelText('Pin Load studio')).toBeTruthy();

    // выдача поиска показывает EN-подписи студии и раздела (поиск при этом идёт по RU-индексу)
    fireEvent.change(searchInput, { target: { value: 'TUT' } });
    const results = container.querySelector('[aria-label="Search results"]');
    expect(results?.textContent).toContain('Exercise studio › Tempo');
    expect(results?.textContent).not.toContain('Студия упражнения');

    act(() => setLocale('ru'));
    expect(results?.textContent).toContain('Студия упражнения › Темп');
    fireEvent.change(screen.getByLabelText('Поиск по студиям и калькуляторам'), { target: { value: '' } });
    expect(container.querySelector('[data-studio-row="load"]')?.textContent).toContain('Студия нагрузки');
  });
});
