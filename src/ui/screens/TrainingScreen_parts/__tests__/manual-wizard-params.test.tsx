/**
 * manual-wizard-params.test.tsx — расширенные ББ/гибрид-параметры визарда
 * (паритет с ББ-авто): сплит, фокус, стратегия прогрессии, цель объёма,
 * техника интенсивности. Пропсы опциональны — старые вызовы без них
 * рендерятся как раньше.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ManualProgramWizard } from '../ManualProgramWizard';
import { pickPlCycleForAutoFill } from '../manual-library-sources';
import { autoFillDraftDispatch } from '../auto-fill-draft';
import { intensityTechniqueOptions, isValidIntensityTechnique } from '../manual-plan-params';
import { INTENSITY_TECHNIQUES } from '../../../../engines/bb/bb-autocoach.engine';
import { createBlank } from '../../../../engines/user-program/program-store';
import { DEFAULT_PROFILE } from '../training-profile';

const buildMock = vi.hoisted(() => vi.fn());

vi.mock('../auto-fill-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auto-fill-draft')>();
  return { ...actual, buildBBUserProgramFromProfileAsync: buildMock };
});

const baseProps = {
  open: true,
  embedded: true,
  step: 2 as const,
  direction: 'bb' as const,
  goal: 'hypertrophy',
  level: 'intermediate',
  days: 3,
  weeks: 8,
  pro: false,
  onClose: vi.fn(),
  onStep: vi.fn(),
  onDirection: vi.fn(),
  onGoal: vi.fn(),
  onLevel: vi.fn(),
  onDays: vi.fn(),
  onWeeks: vi.fn(),
  onCreate: vi.fn(),
};

beforeEach(() => {
  buildMock.mockReset();
  buildMock.mockImplementation(async (opts: any) => {
    const p = createBlank('bb');
    p.meta.title = opts.title;
    p.meta.daysPerWeek = opts.days;
    p.meta.weeks = opts.weeks;
    return p;
  });
});

afterEach(() => {
  cleanup();
});

describe('manual-plan-params: список и whitelist техник интенсивности', () => {
  it('опции: Авто + все техники из INTENSITY_TECHNIQUES с подписями движка', () => {
    const opts = intensityTechniqueOptions();
    expect(opts[0]).toEqual({ id: '', label: '🤖 Авто' });
    expect(opts.map((o) => o.id)).toEqual(['', ...Object.keys(INTENSITY_TECHNIQUES)]);
    expect(opts.find((o) => o.id === 'rest_pause')?.label).toBe(INTENSITY_TECHNIQUES.rest_pause.label);
    expect(opts.find((o) => o.id === 'none')?.label).toBe(INTENSITY_TECHNIQUES.none.label);
  });

  it('isValidIntensityTechnique пропускает только id из реестра', () => {
    for (const id of Object.keys(INTENSITY_TECHNIQUES)) {
      expect(isValidIntensityTechnique(id)).toBe(true);
    }
    expect(isValidIntensityTechnique('')).toBe(false);
    expect(isValidIntensityTechnique('bogus')).toBe(false);
    expect(isValidIntensityTechnique('dropset')).toBe(false);
    expect(isValidIntensityTechnique(undefined)).toBe(false);
    expect(isValidIntensityTechnique(null)).toBe(false);
    expect(isValidIntensityTechnique(42)).toBe(false);
  });
});

describe('ManualProgramWizard: ББ-параметры на шаге 2', () => {
  it('direction=bb: селекты Сплит/Фокус/Интенсивность/Прогрессия/Объём видны, выбор зовёт колбэк', () => {
    const onSplitPattern = vi.fn();
    const onTrainingFocus = vi.fn();
    const onLoadStrategy = vi.fn();
    const onVolumeGoal = vi.fn();
    const onIntensityTechnique = vi.fn();
    render(
      <ManualProgramWizard
        {...baseProps}
        splitPattern=""
        onSplitPattern={onSplitPattern}
        trainingFocus=""
        onTrainingFocus={onTrainingFocus}
        loadStrategy=""
        onLoadStrategy={onLoadStrategy}
        volumeGoal=""
        onVolumeGoal={onVolumeGoal}
        intensityTechnique=""
        onIntensityTechnique={onIntensityTechnique}
      />,
    );
    expect(screen.getByLabelText('Сплит программы')).toBeInTheDocument();
    expect(screen.getByLabelText('Фокус тренировки')).toBeInTheDocument();
    expect(screen.getByLabelText('Интенсивность')).toBeInTheDocument();
    expect(screen.getByLabelText('Стратегия прогрессии')).toBeInTheDocument();
    expect(screen.getByLabelText('Цель объёма')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Сплит программы'));
    const opt = screen.getByRole('option', { name: /Фулбоди 3×\/нед/ });
    fireEvent.click(opt);
    expect(onSplitPattern).toHaveBeenCalledWith('fullbody_3');

    fireEvent.click(screen.getByLabelText('Фокус тренировки'));
    fireEvent.click(screen.getByRole('option', { name: /Сила/ }));
    expect(onTrainingFocus).toHaveBeenCalledWith('strength');

    fireEvent.click(screen.getByLabelText('Интенсивность'));
    fireEvent.click(screen.getByRole('option', { name: /Rest-pause/ }));
    expect(onIntensityTechnique).toHaveBeenCalledWith('rest_pause');

    fireEvent.click(screen.getByLabelText('Стратегия прогрессии'));
    fireEvent.click(screen.getByRole('option', { name: /Wave/ }));
    expect(onLoadStrategy).toHaveBeenCalledWith('wave');

    fireEvent.click(screen.getByLabelText('Цель объёма'));
    fireEvent.click(screen.getByRole('option', { name: /MRV/ }));
    expect(onVolumeGoal).toHaveBeenCalledWith('mrv');
  });

  it('direction=bb: специализация (focusGroup) и режим специализации видны, выбор зовёт колбэк', () => {
    const onFocusGroup = vi.fn();
    const onSpecializationMode = vi.fn();
    render(
      <ManualProgramWizard
        {...baseProps}
        focusGroup=""
        onFocusGroup={onFocusGroup}
        specializationMode={false}
        onSpecializationMode={onSpecializationMode}
      />,
    );
    expect(screen.getByLabelText('Специализация (мышца)')).toBeInTheDocument();
    expect(screen.getByLabelText('Режим специализации')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Специализация (мышца)'));
    const opts = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(opts.some((t) => t.includes('Ягодицы'))).toBe(true);
    expect(opts.some((t) => t.includes('Спина'))).toBe(true);
    fireEvent.click(screen.getByRole('option', { name: /Ягодицы/ }));
    expect(onFocusGroup).toHaveBeenCalledWith('glutes');
    fireEvent.click(screen.getByLabelText('Режим специализации'));
    fireEvent.click(screen.getByRole('option', { name: /вкл/ }));
    expect(onSpecializationMode).toHaveBeenCalledWith(true);
  });

  it('сводка показывает выбранные сплит/фокус/прогрессию/объём/интенсивность/специализацию', () => {
    render(
      <ManualProgramWizard
        {...baseProps}
        splitPattern="fullbody_3"
        onSplitPattern={vi.fn()}
        trainingFocus="strength"
        onTrainingFocus={vi.fn()}
        loadStrategy="linear"
        onLoadStrategy={vi.fn()}
        volumeGoal="mrv"
        onVolumeGoal={vi.fn()}
        intensityTechnique="drop_set"
        onIntensityTechnique={vi.fn()}
        focusGroup="glutes"
        onFocusGroup={vi.fn()}
        specializationMode
        onSpecializationMode={vi.fn()}
      />,
    );
    const summary = document.querySelector('.manual-wiz-bb-summary');
    expect(summary?.textContent).toContain('Фулбоди 3×/нед');
    expect(summary?.textContent).toContain('Сила');
    expect(summary?.textContent).toContain('Linear');
    expect(summary?.textContent).toContain('MRV');
    expect(summary?.textContent).toContain('Интенсивность');
    expect(summary?.textContent).toContain('Drop-set');
    expect(summary?.textContent).toContain('Специализация: Ягодицы');
    expect(summary?.textContent).toContain('Режим специализации');
  });

  it('без новых пропсов (старые вызовы) рендерится без ошибок, селекты в режиме Авто', () => {
    const { container } = render(<ManualProgramWizard {...baseProps} />);
    expect(container.querySelector('.manual-wiz-params')).toBeInTheDocument();
    expect(container.querySelector('.manual-wiz-bb-params')).toBeInTheDocument();
    expect(screen.getByLabelText('Сплит программы').textContent).toContain('Авто');
    expect(screen.getByLabelText('Фокус тренировки').textContent).toContain('Авто');
    expect(screen.getByLabelText('Интенсивность').textContent).toContain('Авто');
    // Клик по опции без колбэка не падает
    fireEvent.click(screen.getByLabelText('Сплит программы'));
    fireEvent.click(screen.getByRole('option', { name: /Фулбоди 3×\/нед/ }));
    expect(screen.queryByRole('option', { name: /Фулбоди 3×\/нед/ })).toBeNull();
    fireEvent.click(screen.getByLabelText('Интенсивность'));
    fireEvent.click(screen.getByRole('option', { name: /Myo-reps/ }));
    expect(screen.queryByRole('option', { name: /Myo-reps/ })).toBeNull();
  });

  it('direction=pl: селекты ББ-параметров не показываются', () => {
    render(<ManualProgramWizard {...baseProps} direction="pl" goal="pl_strength" />);
    expect(screen.queryByLabelText('Сплит программы')).toBeNull();
    expect(screen.queryByLabelText('Фокус тренировки')).toBeNull();
    expect(screen.queryByLabelText('Интенсивность')).toBeNull();
    expect(screen.queryByLabelText('Стратегия прогрессии')).toBeNull();
    expect(screen.queryByLabelText('Цель объёма')).toBeNull();
    expect(screen.queryByLabelText('Специализация (мышца)')).toBeNull();
    expect(screen.queryByLabelText('Режим специализации')).toBeNull();
  });

  it('direction=arm: селекты ББ-параметров не показываются', () => {
    render(<ManualProgramWizard {...baseProps} direction="arm" goal="strength" />);
    expect(screen.queryByLabelText('Сплит программы')).toBeNull();
    expect(screen.queryByLabelText('Фокус тренировки')).toBeNull();
    expect(screen.queryByLabelText('Интенсивность')).toBeNull();
    expect(screen.queryByLabelText('Стратегия прогрессии')).toBeNull();
    expect(screen.queryByLabelText('Цель объёма')).toBeNull();
    expect(screen.queryByLabelText('Специализация (мышца)')).toBeNull();
    expect(screen.queryByLabelText('Режим специализации')).toBeNull();
  });

  it('direction=hybrid: только сплит, фокус и интенсивность (без специализации/прогрессии/объёма)', () => {
    render(<ManualProgramWizard {...baseProps} direction="hybrid" goal="powerbuilding" />);
    expect(screen.getByLabelText('Сплит программы')).toBeInTheDocument();
    expect(screen.getByLabelText('Фокус тренировки')).toBeInTheDocument();
    expect(screen.getByLabelText('Интенсивность')).toBeInTheDocument();
    expect(screen.queryByLabelText('Стратегия прогрессии')).toBeNull();
    expect(screen.queryByLabelText('Цель объёма')).toBeNull();
    expect(screen.queryByLabelText('Специализация (мышца)')).toBeNull();
    expect(screen.queryByLabelText('Режим специализации')).toBeNull();
  });

  it('селект сплита показывает только паттерны под текущие дни (days=4: phul_4 есть, fullbody_3 нет)', () => {
    render(<ManualProgramWizard {...baseProps} days={4} />);
    fireEvent.click(screen.getByLabelText('Сплит программы'));
    expect(screen.getByRole('option', { name: /PHUL 4×\/нед/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Фулбоди 3×\/нед/ })).toBeNull();
  });

  it('при смене дней несовместимый сплит сбрасывается через onSplitPattern и не остаётся выбранным', async () => {
    const onSplitPattern = vi.fn();
    const { rerender } = render(
      <ManualProgramWizard {...baseProps} days={3} splitPattern="fullbody_3" onSplitPattern={onSplitPattern} />,
    );
    expect(screen.getByLabelText('Сплит программы').textContent).toContain('Фулбоди 3×/нед');
    expect(onSplitPattern).not.toHaveBeenCalled();

    rerender(<ManualProgramWizard {...baseProps} days={4} splitPattern="fullbody_3" onSplitPattern={onSplitPattern} />);
    await waitFor(() => expect(onSplitPattern).toHaveBeenCalledWith(''));
    expect(screen.getByLabelText('Сплит программы').textContent).toContain('Авто');
    expect(screen.getByLabelText('Сплит программы').textContent).not.toContain('Фулбоди');
    expect(document.querySelector('.manual-wiz-bb-summary')?.textContent ?? '').not.toContain('Фулбоди');

    // Повторный рендер с тем же несовместимым значением не зацикливает сброс.
    rerender(<ManualProgramWizard {...baseProps} days={4} splitPattern="fullbody_3" onSplitPattern={onSplitPattern} />);
    expect(onSplitPattern).toHaveBeenCalledTimes(1);
  });

  it('несовместимый splitPattern без onSplitPattern не показывается выбранным и не падает', () => {
    render(<ManualProgramWizard {...baseProps} days={4} splitPattern="fullbody_3" />);
    const trigger = screen.getByLabelText('Сплит программы');
    expect(trigger.textContent).toContain('Авто');
    expect(trigger.textContent).not.toContain('Фулбоди');
  });

  it('превью гибрида использует hybridDaySplit и передаёт совместимый splitPattern/параметры', async () => {
    render(
      <ManualProgramWizard
        {...baseProps}
        step={3}
        direction="hybrid"
        goal="powerbuilding"
        days={4}
        weeks={8}
        splitPattern="fullbody_2"
        trainingFocus="strength"
        loadStrategy="wave"
        volumeGoal="mrv"
        intensityTechnique="drop_set"
      />,
    );
    expect(await screen.findByText(/Powerbuilder · ПЛ 4д \+ ББ 2д/)).toBeInTheDocument();
    expect(buildMock).toHaveBeenCalledTimes(1);
    expect(buildMock.mock.calls[0][0]).toMatchObject({
      title: 'Превью hybrid',
      goal: 'hypertrophy',
      level: 'intermediate',
      days: 2,
      weeks: 8,
      splitPattern: 'fullbody_2',
      trainingFocus: 'strength',
      loadStrategy: 'wave',
      volumeGoal: 'mrv',
      intensityTechnique: 'drop_set',
    });
  });

  it('превью ББ передаёт валидную интенсивность в сборку и показывает пометку', async () => {
    render(
      <ManualProgramWizard
        {...baseProps}
        step={3}
        direction="bb"
        days={4}
        weeks={8}
        intensityTechnique="rest_pause"
        onIntensityTechnique={vi.fn()}
      />,
    );
    expect(await screen.findByText(/💪 ББ · 4д\/нед × 8 нед/)).toBeInTheDocument();
    expect(buildMock.mock.calls[0][0].intensityTechnique).toBe('rest_pause');
    const params = document.querySelector('.manual-wiz-preview-bb-params');
    expect(params?.textContent).toContain('Интенсивность');
    expect(params?.textContent).toContain('Rest-pause');
  });

  it('превью ББ передаёт focusGroup и specialization; невалидный focusGroup игнорируется', async () => {
    const { unmount } = render(
      <ManualProgramWizard
        {...baseProps}
        step={3}
        direction="bb"
        days={4}
        weeks={8}
        focusGroup="glutes"
        specializationMode
      />,
    );
    expect(await screen.findByText(/💪 ББ · 4д\/нед × 8 нед/)).toBeInTheDocument();
    expect(buildMock.mock.calls[0][0]).toMatchObject({ focusGroup: 'glutes', specialization: true });
    const previewParams = document.querySelector('.manual-wiz-preview-bb-params');
    expect(previewParams?.textContent).toContain('Специализация: Ягодицы');
    expect(previewParams?.textContent).toContain('Режим специализации');
    unmount();
    buildMock.mockClear();
    render(
      <ManualProgramWizard
        {...baseProps}
        step={3}
        direction="bb"
        days={4}
        weeks={8}
        focusGroup="bogus"
        specializationMode={false}
      />,
    );
    expect(await screen.findByText(/💪 ББ · 4д\/нед × 8 нед/)).toBeInTheDocument();
    expect(buildMock.mock.calls[0][0].focusGroup).toBeUndefined();
    expect(buildMock.mock.calls[0][0].specialization).toBeUndefined();
  });

  it('превью ББ передаёт PED/стратегию/травмы профиля как реальная авто-сборка', async () => {
    localStorage.setItem(
      'he_training_profile',
      JSON.stringify({
        bbPeds: ['AAS'],
        pedDoses: { AAS: 500 },
        courseIntensity: 'heavy',
        loadStrategy: 'linear',
        injuries: [{ muscle: 'chest', from: '2026-01-01' }],
      }),
    );
    render(<ManualProgramWizard {...baseProps} step={3} direction="bb" days={4} weeks={8} />);
    expect(await screen.findByText(/💪 ББ · 4д\/нед × 8 нед/)).toBeInTheDocument();
    await waitFor(() => expect(buildMock).toHaveBeenCalled());
    expect(buildMock.mock.calls[0][0]).toMatchObject({
      peds: ['AAS'],
      pedDoses: { AAS: 500 },
      courseIntensity: 'heavy',
      loadStrategy: 'linear',
    });
    expect(buildMock.mock.calls[0][0].planStartWeek).toBeTruthy();
  });

  it('превью ББ: мышцы в чипах качества подписаны по-русски (не сырой EN-ключ)', async () => {
    buildMock.mockImplementation(async (opts: any) => {
      const p = createBlank('bb');
      p.meta.title = opts.title;
      p.meta.daysPerWeek = opts.days;
      p.meta.weeks = opts.weeks;
      p.bb!.weeks = [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              id: 's1',
              name: 'День 1',
              focus: '',
              blocks: [
                {
                  id: 'b1',
                  type: 'compound',
                  exerciseName: 'Жим штанги лёжа',
                  muscle: 'chest',
                  role: 'primary',
                  sets: [{ reps: 8, rir: 2, weight: 60 }],
                },
              ],
            },
          ],
        },
      ];
      return p;
    });
    render(<ManualProgramWizard {...baseProps} step={3} direction="bb" days={3} weeks={8} />);
    expect(await screen.findByText(/💪 ББ · 3д\/нед × 8 нед/)).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('.manual-wiz-preview')?.textContent ?? '').toContain('Грудь'));
    expect(document.querySelector('.manual-wiz-preview')?.textContent ?? '').not.toContain('chest');
  });

  it('превью гибрида: селект сплита строится под ББ-дни (hybridDaySplit), а не под общее число дней', () => {
    // days=4 → ББ-дней 2: опции должны быть 2-дневными, без 4-дневного PHUL.
    render(<ManualProgramWizard {...baseProps} step={2} direction="hybrid" goal="powerbuilding" days={4} />);
    fireEvent.click(screen.getByLabelText('Сплит программы'));
    expect(screen.queryByRole('option', { name: /PHUL/ })).toBeNull();
    expect(screen.getByRole('option', { name: /Фулбоди 2×\/нед/ })).toBeInTheDocument();
  });

  it('превью гибрида не передаёт focusGroup/specialization (они только для ББ)', async () => {
    render(
      <ManualProgramWizard
        {...baseProps}
        step={3}
        direction="hybrid"
        goal="powerbuilding"
        days={4}
        weeks={8}
        focusGroup="glutes"
        specializationMode
      />,
    );
    expect(await screen.findByText(/Powerbuilder · ПЛ 4д \+ ББ 2д/)).toBeInTheDocument();
    expect(buildMock.mock.calls[0][0].focusGroup).toBeUndefined();
    expect(buildMock.mock.calls[0][0].specialization).toBeUndefined();
  });

  it('превью ББ игнорирует невалидную интенсивность', async () => {
    render(
      <ManualProgramWizard {...baseProps} step={3} direction="bb" days={4} weeks={8} intensityTechnique="bogus" />,
    );
    expect(await screen.findByText(/💪 ББ · 4д\/нед × 8 нед/)).toBeInTheDocument();
    expect(buildMock.mock.calls[0][0].intensityTechnique).toBeUndefined();
    expect(document.querySelector('.manual-wiz-preview-bb-params')).toBeNull();
  });

  it('превью гибрида не передаёт несовместимый с ББ-днями splitPattern', async () => {
    render(
      <ManualProgramWizard
        {...baseProps}
        step={3}
        direction="hybrid"
        goal="powerbuilding"
        days={4}
        weeks={8}
        splitPattern="fullbody_3"
      />,
    );
    expect(await screen.findByText(/Powerbuilder · ПЛ 4д \+ ББ 2д/)).toBeInTheDocument();
    const opts = buildMock.mock.calls[0][0];
    expect(opts.days).toBe(2);
    expect(opts.splitPattern).toBeUndefined();
  });

  it('превью ББ показывает фактические дни из собранного плана, если они разошлись с введёнными', async () => {
    buildMock.mockImplementation(async (opts: any) => {
      const p = createBlank('bb');
      p.meta.title = opts.title;
      p.meta.daysPerWeek = 3; // движок вернул 3 дня вместо введённых 4
      p.meta.weeks = opts.weeks;
      return p;
    });
    render(<ManualProgramWizard {...baseProps} step={3} days={4} weeks={8} />);
    expect(await screen.findByText(/💪 ББ · 3д\/нед × 8 нед/)).toBeInTheDocument();
  });

  it('превью ПЛ (step 3, embedded): показывает реальный силовой цикл, его недели/дни/период и подсказку', () => {
    const cycle = pickPlCycleForAutoFill({ goal: 'pl_strength', level: 'intermediate', days: 4, weeks: 12 })!;
    expect(cycle).toBeTruthy();
    expect(cycle.meta.id.startsWith('cycle-bb-')).toBe(false);
    expect(cycle.meta.direction).toBe('powerlifting');
    const { container } = render(
      <ManualProgramWizard
        {...baseProps}
        embedded
        step={3}
        direction="pl"
        goal="pl_strength"
        level="intermediate"
        days={4}
        weeks={12}
      />,
    );
    const card = container.querySelector('.manual-wiz-preview-pl') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.getAttribute('data-wiz-pl-cycle')).toBe(cycle.meta.id);
    expect(card.getAttribute('data-wiz-pl-cycle')).not.toMatch(/^cycle-bb-/);
    expect(card.textContent).toContain(cycle.meta.title);
    expect(card.textContent).toContain(`${cycle.meta.sessionsPerWeek} дн/нед`);
    expect(card.textContent).toContain(`${cycle.meta.weeks} нед`);
    expect(card.textContent).toContain(cycle.meta.level);
    expect(card.textContent).toContain('Процентки цикла неизменны');
    // ПЛ-превью синхронное: тяжёлая ББ-сборка не вызывается.
    expect(buildMock).not.toHaveBeenCalled();
  });

  it('превью ПЛ: смена уровня/дней меняет подобранный цикл', () => {
    const beginner3 = pickPlCycleForAutoFill({ goal: 'pl_strength', level: 'beginner', days: 3, weeks: 12 })!;
    const advanced4 = pickPlCycleForAutoFill({ goal: 'pl_strength', level: 'advanced', days: 4, weeks: 12 })!;
    expect(beginner3.meta.id).not.toBe(advanced4.meta.id);
    expect(beginner3.meta.direction).toBe('powerlifting');
    expect(advanced4.meta.direction).toBe('powerlifting');
    const { container, rerender } = render(
      <ManualProgramWizard
        {...baseProps}
        embedded
        step={3}
        direction="pl"
        goal="pl_strength"
        level="beginner"
        days={3}
        weeks={12}
      />,
    );
    const card1 = container.querySelector('.manual-wiz-preview-pl') as HTMLElement;
    expect(card1.getAttribute('data-wiz-pl-cycle')).toBe(beginner3.meta.id);
    expect(card1.textContent).toContain(beginner3.meta.title);
    expect(card1.textContent).toContain('3 дн/нед');

    rerender(
      <ManualProgramWizard
        {...baseProps}
        embedded
        step={3}
        direction="pl"
        goal="pl_strength"
        level="advanced"
        days={4}
        weeks={12}
      />,
    );
    const card2 = container.querySelector('.manual-wiz-preview-pl') as HTMLElement;
    expect(card2.getAttribute('data-wiz-pl-cycle')).toBe(advanced4.meta.id);
    expect(card2.textContent).toContain(advanced4.meta.title);
    expect(card2.textContent).toContain('4 дн/нед');
  });

  it('ПЛ-превью = autoFillDraftDispatch: тот же sourceCycleId, powerlifting-цикл, точные дни и недели', () => {
    for (const level of ['beginner', 'intermediate', 'advanced']) {
      for (const days of [3, 4, 5]) {
        const { container, unmount } = render(
          <ManualProgramWizard
            {...baseProps}
            embedded
            step={3}
            direction="pl"
            goal="powerlifting"
            level={level}
            days={days}
            weeks={12}
          />,
        );
        const card = container.querySelector('.manual-wiz-preview-pl') as HTMLElement;
        const previewId = card.getAttribute('data-wiz-pl-cycle');
        expect(previewId, `${level}/${days}: превью без цикла`).toBeTruthy();
        expect(previewId).not.toBe('none');
        unmount();

        const program = createBlank('pl');
        program.meta.goal = 'powerlifting';
        program.meta.level = level;
        program.meta.weeks = 12;
        let patch: any;
        autoFillDraftDispatch({
          program,
          prof: DEFAULT_PROFILE,
          days,
          labMrvMultiplier: 1,
          update: (p) => {
            patch = p;
          },
          showToast: () => undefined,
        });
        const autoId = patch?.pl?.sourceCycleId;
        expect(autoId, `${level}/${days}: auto-fill без цикла`).toBe(previewId);
        const cycle = pickPlCycleForAutoFill({ goal: 'powerlifting', level, days, weeks: 12 })!;
        expect(cycle.meta.direction, `${level}/${days}: не powerlifting`).toBe('powerlifting');
        expect(cycle.meta.sessionsPerWeek, `${level}/${days}: дни не совпали`).toBe(days);
        expect(cycle.meta.id).toBe(previewId);
        expect(patch?.meta?.daysPerWeek).toBe(cycle.meta.sessionsPerWeek);
        expect(patch?.meta?.weeks).toBe(cycle.meta.weeks);
      }
    }
  });

  it('превью ARM (step 3, embedded): дни/недели и каркас без падений', () => {
    const { container } = render(
      <ManualProgramWizard
        {...baseProps}
        embedded
        step={3}
        direction="arm"
        goal="strength"
        level="intermediate"
        days={3}
        weeks={8}
      />,
    );
    const card = container.querySelector('[data-wiz-arm-preview]') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Арм');
    expect(card.textContent).toContain('3 дн/нед');
    expect(card.textContent).toContain('8 нед');
    expect(card.textContent).toContain('ARM-каркас');
    expect(card.textContent).not.toContain('armMetadata');
    expect(buildMock).not.toHaveBeenCalled();
  });
});
