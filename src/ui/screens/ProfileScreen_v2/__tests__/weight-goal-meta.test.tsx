/**
 * weight-goal-meta.test.tsx — метаданные цели по весу (startWeight/createdAt):
 * 1) чистая семантика planWeightGoalMeta: первая установка/смена/та же цель/очистка/битые значения;
 * 2) applyWeightGoalMeta: запись в he_diary_goals + зеркало settings.goals, сохранение чужих ключей,
 *    неизменность метаданных при той же цели, перебазирование при смене, очистка, битое хранилище;
 * 3) UserGoalsSection: установка/смена/очистка цели через UI, использование метаданных TodayCheckinCard;
 * 4) WeightDiary: открытие с той же целью не перезаписывает метаданные, смена цели создаёт новые,
 *    очистка снимает их, битое хранилище не роняет дневник.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act, within } from '@testing-library/react';
import { UserGoalsSection } from '../sections/UserGoalsSection';
import { TodayCheckinCard } from '../TodayCheckinCard';
import { WeightDiary } from '../diaries/WeightDiary/WeightDiary';
import { applyWeightGoalMeta, planWeightGoalMeta } from '../weight-goal-meta';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { _resetSectionStateSnapshotThrottleForTests } from '../hooks/useSectionState';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { toastStore, type Toast } from '../../../../core/toast';

const noop = () => {};

const seedProfile = (goals: Record<string, unknown> = {}) => {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 85, bodyFat: 15 },
        training: {},
        goals,
      },
    }),
  );
  _resetProfileModuleStateForTests();
};

const readProfileGoals = (): Record<string, unknown> =>
  JSON.parse(localStorage.getItem('he_profile_v2') || '{}')?.settings?.goals ?? {};
const readDiaryGoals = (): Record<string, unknown> => JSON.parse(localStorage.getItem('he_diary_goals') || '{}');

const openGoalsAccordion = () => {
  fireEvent.click(screen.getAllByRole('button', { name: /1\.6 Цели/ })[0]);
};

const setTargetWeightViaGoals = (value: string) => {
  fireEvent.click(screen.getByRole('button', { name: /^Целевой вес:/ }));
  const dialog = screen.getByRole('dialog', { name: 'Целевой вес' });
  fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
  _resetSectionStateSnapshotThrottleForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  _resetProfileModuleStateForTests();
});

describe('planWeightGoalMeta — чистая семантика метаданных', () => {
  it('первая установка: set, startWeight из последнего веса, createdAt — локальный сегодня', () => {
    expect(
      planWeightGoalMeta({
        previousTarget: 0,
        existingStartWeight: undefined,
        existingCreatedAt: undefined,
        newTarget: 75,
        latestWeight: 79.5,
        todayIso: '2026-12-19',
      }),
    ).toEqual({
      action: 'set',
      target: 75,
      weightKg: 75,
      startWeight: 79.5,
      createdAt: '2026-12-19',
      changed: true,
    });
  });

  it('та же цель (в пределах 1e-6): unchanged, метаданные не перезаписываются', () => {
    expect(
      planWeightGoalMeta({
        previousTarget: 75,
        existingStartWeight: 90,
        existingCreatedAt: '2026-01-01',
        newTarget: 75.0000005,
        latestWeight: 79.5,
        todayIso: '2026-12-19',
      }),
    ).toEqual({
      action: 'unchanged',
      target: 75,
      weightKg: 75,
      startWeight: 90,
      createdAt: '2026-01-01',
      changed: false,
    });
  });

  it('смена цели: rebased с новым последним весом и сегодняшней датой', () => {
    expect(
      planWeightGoalMeta({
        previousTarget: 75,
        existingStartWeight: 90,
        existingCreatedAt: '2026-01-01',
        newTarget: 72,
        latestWeight: 79.5,
        todayIso: '2026-12-19',
      }),
    ).toEqual({
      action: 'rebased',
      target: 72,
      weightKg: 72,
      startWeight: 79.5,
      createdAt: '2026-12-19',
      changed: true,
    });
  });

  it('смена цели без валидного веса: startWeight не пишется, createdAt остаётся', () => {
    const plan = planWeightGoalMeta({
      previousTarget: 75,
      existingStartWeight: 90,
      existingCreatedAt: '2026-01-01',
      newTarget: 72,
      latestWeight: 0,
      todayIso: '2026-12-19',
    });
    expect(plan).toMatchObject({ action: 'rebased', target: 72, weightKg: 72, createdAt: '2026-12-19' });
    expect(plan.startWeight).toBeUndefined();
  });

  it('очистка: cleared, цель и метаданные снимаются', () => {
    expect(
      planWeightGoalMeta({
        previousTarget: 75,
        existingStartWeight: 90,
        existingCreatedAt: '2026-01-01',
        newTarget: undefined,
        latestWeight: 79.5,
        todayIso: '2026-12-19',
      }),
    ).toEqual({
      action: 'cleared',
      target: undefined,
      weightKg: undefined,
      startWeight: undefined,
      createdAt: undefined,
      changed: true,
    });
  });

  it('битые входные значения трактуются как отсутствующие', () => {
    expect(
      planWeightGoalMeta({
        previousTarget: 'abc',
        existingStartWeight: -5,
        existingCreatedAt: '   ',
        newTarget: 80,
        latestWeight: NaN,
        todayIso: '2026-12-19',
      }),
    ).toEqual({
      action: 'set',
      target: 80,
      weightKg: 80,
      startWeight: undefined,
      createdAt: '2026-12-19',
      changed: true,
    });
    expect(
      planWeightGoalMeta({
        previousTarget: 75,
        existingStartWeight: 'bad',
        existingCreatedAt: '',
        newTarget: 0,
        latestWeight: 80,
        todayIso: '2026-12-19',
      }).action,
    ).toBe('cleared');
  });
});

describe('applyWeightGoalMeta — he_diary_goals и зеркало settings.goals', () => {
  it('установка цели пишет weightKg/startWeight/createdAt, сохраняет чужие ключи и зеркалит в профиль', () => {
    seedProfile({ primaryGoal: 'cut' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 0, systolicTarget: 120, waterMl: 2000 }),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-11-01', weight: 90 },
        { date: '2026-12-10', weight: 79.5 },
      ]),
    );

    const res = applyWeightGoalMeta(75, { todayIso: '2026-12-19' });
    expect(res).toMatchObject({
      action: 'set',
      target: 75,
      startWeight: 79.5,
      createdAt: '2026-12-19',
      diaryWritten: true,
      profileWritten: true,
    });
    expect(readDiaryGoals()).toEqual({
      sleepHours: 8,
      weightKg: 75,
      systolicTarget: 120,
      waterMl: 2000,
      startWeight: 79.5,
      createdAt: '2026-12-19',
    });
    expect(readProfileGoals()).toMatchObject({
      primaryGoal: 'cut',
      targetWeight: 75,
      startWeight: 79.5,
      createdAt: '2026-12-19',
    });
  });

  it('повторное применение той же цели не перезаписывает существующие startWeight/createdAt', () => {
    seedProfile({ targetWeight: 75, startWeight: 88, createdAt: '2026-01-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ weightKg: 75, startWeight: 88, createdAt: '2026-01-01', sleepHours: 8 }),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-10', weight: 79.5 }]));
    const beforeDiary = localStorage.getItem('he_diary_goals');
    const beforeProfile = localStorage.getItem('he_profile_v2');

    const res = applyWeightGoalMeta(75, { todayIso: '2026-12-19' });
    expect(res).toMatchObject({
      action: 'unchanged',
      target: 75,
      startWeight: 88,
      createdAt: '2026-01-01',
      diaryWritten: false,
      profileWritten: false,
    });
    expect(localStorage.getItem('he_diary_goals')).toBe(beforeDiary);
    expect(localStorage.getItem('he_profile_v2')).toBe(beforeProfile);
  });

  it('смена цели пересчитывает базу от последнего веса и дату, старые записи не тянут startWeight', () => {
    seedProfile({ targetWeight: 75, startWeight: 90, createdAt: '2026-01-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ weightKg: 75, startWeight: 90, createdAt: '2026-01-01', sleepHours: 8 }),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-10-01', weight: 90 },
        { date: '2026-12-10', weight: 80 },
        { date: '2026-12-15', weight: 79.5 },
      ]),
    );

    const res = applyWeightGoalMeta(72, { todayIso: '2026-12-19' });
    expect(res).toMatchObject({
      action: 'rebased',
      target: 72,
      startWeight: 79.5,
      createdAt: '2026-12-19',
      diaryWritten: true,
      profileWritten: true,
    });
    expect(readDiaryGoals()).toMatchObject({
      sleepHours: 8,
      weightKg: 72,
      startWeight: 79.5,
      createdAt: '2026-12-19',
    });
    expect(readProfileGoals()).toMatchObject({
      targetWeight: 72,
      startWeight: 79.5,
      createdAt: '2026-12-19',
    });
  });

  it('очистка снимает цель и все метаданные из дневника и профиля, сохраняя остальные ключи', () => {
    seedProfile({ primaryGoal: 'cut', targetWeight: 72, startWeight: 79.5, createdAt: '2026-12-19' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({
        sleepHours: 8,
        weightKg: 72,
        startWeight: 79.5,
        createdAt: '2026-12-19',
        startedAt: '2026-12-01',
        systolicTarget: 120,
        waterMl: 2000,
      }),
    );

    const res = applyWeightGoalMeta(undefined, { todayIso: '2026-12-20' });
    expect(res.action).toBe('cleared');
    expect(res.target).toBeUndefined();
    expect(res.diaryWritten).toBe(true);
    expect(res.profileWritten).toBe(true);
    expect(readDiaryGoals()).toEqual({ sleepHours: 8, systolicTarget: 120, waterMl: 2000 });
    const goals = readProfileGoals();
    expect(goals).toEqual({ primaryGoal: 'cut' });
    expect('targetWeight' in goals).toBe(false);
    expect('startWeight' in goals).toBe(false);
    expect('createdAt' in goals).toBe(false);
  });

  it('битое хранилище не роняет вызов: пишет валидные цель/дату без startWeight', () => {
    localStorage.setItem('he_profile_v2', '{bad');
    localStorage.setItem('he_diary_goals', '{bad');
    localStorage.setItem('he_weight_log', 'not-json');
    _resetProfileModuleStateForTests();

    const res = applyWeightGoalMeta(80, { todayIso: '2026-12-19' });
    expect(res).toMatchObject({ action: 'set', target: 80, createdAt: '2026-12-19', diaryWritten: true });
    expect(res.startWeight).toBeUndefined();
    expect(readDiaryGoals()).toEqual({ weightKg: 80, createdAt: '2026-12-19' });
    const goals = readProfileGoals();
    expect(goals).toMatchObject({ targetWeight: 80, createdAt: '2026-12-19' });
    expect('startWeight' in goals).toBe(false);
  });

  it('невалидные записи веса (отрицательный/NaN/пустая дата) не становятся startWeight', () => {
    seedProfile({});
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8 }));
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-12-18', weight: -3 },
        { date: '2026-12-19', weight: 'abc' },
        { date: '', weight: 80 },
        null,
      ]),
    );

    const res = applyWeightGoalMeta(75, { todayIso: '2026-12-19' });
    expect(res.action).toBe('set');
    expect(res.startWeight).toBeUndefined();
    expect(readDiaryGoals()).toEqual({ sleepHours: 8, weightKg: 75, createdAt: '2026-12-19' });
  });
});

describe('UserGoalsSection — цель по весу и метаданные', () => {
  it('установка цели пишет weightKg/startWeight/createdAt, TodayCheckinCard использует их', async () => {
    seedProfile({});
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8, weightKg: 0, waterMl: 2000 }));
    const today = localIsoDate();
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -40), weight: 90 },
        { date: shiftIsoDate(today, -20), weight: 82 },
        { date: shiftIsoDate(today, -1), weight: 79.5 },
      ]),
    );

    const { unmount } = render(<UserGoalsSection />);
    openGoalsAccordion();
    setTargetWeightViaGoals('75');

    const diary = readDiaryGoals();
    expect(diary).toMatchObject({ sleepHours: 8, weightKg: 75, startWeight: 79.5, waterMl: 2000 });
    expect(diary.createdAt).toBe(today);
    expect(readProfileGoals()).toMatchObject({ targetWeight: 75, startWeight: 79.5, createdAt: today });
    unmount();
    // Флаш useSectionState на unmount не теряет метаданные, записанные helper'ом.
    expect(readProfileGoals()).toMatchObject({ targetWeight: 75, startWeight: 79.5, createdAt: today });

    render(<TodayCheckinCard />);
    const goalText = document.querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 75 кг · сейчас 79.5 кг');
    // Явный startWeight 79.5 даёт 0%, а не 70% по самому раннему весу 90.
    expect(goalText).toContain('0%');
    expect(goalText).not.toContain('70%');
  });

  it('смена цели перебазирует базу и дату — старые веса не искажают процент', async () => {
    seedProfile({ targetWeight: 75 });
    const today = localIsoDate();
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 75, startWeight: 90, createdAt: '2026-01-01' }),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -40), weight: 90 },
        { date: shiftIsoDate(today, -20), weight: 82 },
        { date: shiftIsoDate(today, -1), weight: 79.5 },
      ]),
    );

    const { unmount } = render(<UserGoalsSection />);
    openGoalsAccordion();
    expect(screen.getByRole('button', { name: /^Целевой вес: 75 кг$/ })).toBeTruthy();
    setTargetWeightViaGoals('72');

    const diary = readDiaryGoals();
    expect(diary).toMatchObject({ weightKg: 72, startWeight: 79.5, createdAt: today });
    expect(diary.startWeight).not.toBe(90);
    expect(readProfileGoals()).toMatchObject({ targetWeight: 72, startWeight: 79.5, createdAt: today });
    unmount();
    expect(readProfileGoals()).toMatchObject({ targetWeight: 72, startWeight: 79.5, createdAt: today });

    render(<TodayCheckinCard />);
    const goalText = document.querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 72 кг · сейчас 79.5 кг');
    // Новая база 79.5 → 0%, старая база 90 дала бы 58%.
    expect(goalText).toContain('0%');
    expect(goalText).not.toContain('58%');
  });

  it('очистка цели убирает метаданные из дневника и профиля, карточка показывает «не задана»', async () => {
    seedProfile({ primaryGoal: 'cut', targetWeight: 72, startWeight: 79.5, createdAt: '2026-12-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({
        sleepHours: 8,
        weightKg: 72,
        startWeight: 79.5,
        createdAt: '2026-12-01',
        waterMl: 2000,
      }),
    );

    const { unmount } = render(<UserGoalsSection />);
    openGoalsAccordion();
    setTargetWeightViaGoals('');

    const diary = readDiaryGoals();
    expect('weightKg' in diary).toBe(false);
    expect('startWeight' in diary).toBe(false);
    expect('createdAt' in diary).toBe(false);
    expect(diary.sleepHours).toBe(8);
    expect(diary.waterMl).toBe(2000);
    const goals = readProfileGoals();
    expect('targetWeight' in goals).toBe(false);
    expect('startWeight' in goals).toBe(false);
    expect('createdAt' in goals).toBe(false);
    expect(goals.primaryGoal).toBe('cut');
    unmount();

    render(<TodayCheckinCard />);
    expect(document.querySelector('.pf-checkin-goal')?.textContent).toContain('Цель по весу не задана');
  });
});

describe('WeightDiary — зеркальная цель и метаданные', () => {
  it('открытие с той же целью не перезаписывает существующие startWeight/createdAt', async () => {
    seedProfile({ targetWeight: 75, startWeight: 88, createdAt: '2026-01-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 75, startWeight: 88, createdAt: '2026-01-01', systolicTarget: 120 }),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-08-01', weight: 90 },
        { date: '2026-09-01', weight: 80 },
      ]),
    );
    const goals = { sleepHours: 8, weightKg: 75, systolicTarget: 120 };
    render(<WeightDiary open onClose={noop} goals={goals} onDataChange={noop} diaryKey="weight" />);

    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('75.0'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(readDiaryGoals()).toMatchObject({ weightKg: 75, startWeight: 88, createdAt: '2026-01-01' });
    expect(readProfileGoals()).toMatchObject({ targetWeight: 75, startWeight: 88, createdAt: '2026-01-01' });
  });

  it('смена цели создаёт startWeight/createdAt, при открытии с той же целью метаданные не появляются/не трутся', async () => {
    seedProfile({ targetWeight: 80 });
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8, weightKg: 80, systolicTarget: 120 }));
    const today = localIsoDate();
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -30), weight: 86 },
        { date: shiftIsoDate(today, -2), weight: 79.5 },
      ]),
    );
    const goals = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
    render(<WeightDiary open onClose={noop} goals={goals} onDataChange={noop} diaryKey="weight" />);

    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('80.0'));
    await act(async () => {
      await Promise.resolve();
    });
    const before = readDiaryGoals();
    expect(before.weightKg).toBe(80);
    expect('startWeight' in before).toBe(false);
    expect('createdAt' in before).toBe(false);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '77' } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(readDiaryGoals()).toMatchObject({ weightKg: 77, startWeight: 79.5, createdAt: today });
    });
    expect(readProfileGoals()).toMatchObject({ targetWeight: 77, startWeight: 79.5, createdAt: today });
  });

  it('очистка цели снимает метаданные из he_diary_goals и settings.goals', async () => {
    seedProfile({ primaryGoal: 'cut', targetWeight: 77, startWeight: 79.5, createdAt: '2026-12-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({
        sleepHours: 8,
        weightKg: 77,
        startWeight: 79.5,
        createdAt: '2026-12-01',
        waterMl: 2000,
      }),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-10', weight: 79.5 }]));
    render(
      <WeightDiary
        open
        onClose={noop}
        goals={{ sleepHours: 8, weightKg: 77, systolicTarget: 120 }}
        onDataChange={noop}
        diaryKey="weight"
      />,
    );

    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('77.0'));
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    await waitFor(() => {
      const diary = readDiaryGoals();
      expect(diary.weightKg).toBeUndefined();
      expect(diary.startWeight).toBeUndefined();
      expect(diary.createdAt).toBeUndefined();
      expect(diary.sleepHours).toBe(8);
      expect(diary.waterMl).toBe(2000);
    });
    const goals = readProfileGoals();
    expect(goals.targetWeight).toBeUndefined();
    expect('targetWeight' in goals).toBe(false);
    expect('startWeight' in goals).toBe(false);
    expect('createdAt' in goals).toBe(false);
    expect(goals.primaryGoal).toBe('cut');
    await waitFor(() => expect(input.value).toBe(''));
  });

  it('битые he_diary_goals/he_weight_log/he_profile_v2 не роняют дневник и пишут валидные метаданные', async () => {
    localStorage.setItem('he_profile_v2', '{bad');
    localStorage.setItem('he_diary_goals', '{bad');
    localStorage.setItem('he_weight_log', 'not-json');
    _resetProfileModuleStateForTests();
    render(
      <WeightDiary
        open
        onClose={noop}
        goals={{ sleepHours: 0, weightKg: 75, systolicTarget: 0 }}
        onDataChange={noop}
        diaryKey="weight"
      />,
    );

    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('75.0'));
    await waitFor(() => {
      const diary = readDiaryGoals();
      expect(diary.weightKg).toBe(75);
      expect(diary.createdAt).toBe(localIsoDate());
      expect('startWeight' in diary).toBe(false);
    });
    expect(readProfileGoals()).toMatchObject({ targetWeight: 75, createdAt: localIsoDate() });
  });
});

describe('weight-goal-meta — P2-3 seed из профиля, legacy-ключи и quota-честность', () => {
  it('WeightDiary: профильная цель без diary-цели сеет базу профиля (startWeight/createdAt), не latest/today', async () => {
    seedProfile({ targetWeight: 75, startWeight: 88, createdAt: '2026-01-01' });
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8 }));
    const today = localIsoDate();
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -40), weight: 90 },
        { date: shiftIsoDate(today, -1), weight: 79.5 },
      ]),
    );
    const beforeProfile = localStorage.getItem('he_profile_v2');
    const { unmount } = render(
      <WeightDiary
        open
        onClose={noop}
        goals={{ sleepHours: 8, weightKg: 0, systolicTarget: 120 }}
        onDataChange={noop}
        diaryKey="weight"
      />,
    );

    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('75.0'));
    await waitFor(() => {
      expect(readDiaryGoals()).toMatchObject({
        sleepHours: 8,
        weightKg: 75,
        startWeight: 88,
        createdAt: '2026-01-01',
      });
    });
    expect(readDiaryGoals().startWeight).not.toBe(79.5);
    expect(readDiaryGoals().createdAt).not.toBe(today);
    // Профиль-база сохранена без перезаписи (профиль уже был консистентен).
    expect(localStorage.getItem('he_profile_v2')).toBe(beforeProfile);
    expect(readProfileGoals()).toMatchObject({ targetWeight: 75, startWeight: 88, createdAt: '2026-01-01' });
    unmount();

    // TodayCheckin использует унаследованную базу 88, а не 79.5 (0%).
    render(<TodayCheckinCard />);
    const goalText = document.querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 75 кг · сейчас 79.5 кг');
    expect(goalText).toContain('65%');
    expect(goalText).not.toContain('0%');
  });

  it('очистка снимает legacy-плоские ключи (profile.goals.*, profile.targetWeight) — TodayCheckin не падает на старую цель', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Тест',
        id: 't1',
        role: 'user',
        goals: {
          targetWeight: 72,
          startWeight: 79.5,
          createdAt: '2026-01-01',
          startedAt: '2026-01-01',
          keep: 'x',
        },
        targetWeight: 72,
        startWeight: 79.5,
        settings: {
          personal: { age: 30, sex: 'male', height: 180, weight: 85, bodyFat: 15 },
          training: {},
          goals: {
            primaryGoal: 'cut',
            targetWeight: 72,
            startWeight: 79.5,
            createdAt: '2026-01-01',
            startedAt: '2026-01-01',
          },
        },
      }),
    );
    _resetProfileModuleStateForTests();
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 72, startWeight: 79.5, createdAt: '2026-01-01' }),
    );

    const res = applyWeightGoalMeta(undefined, { todayIso: '2026-12-20' });
    expect(res).toMatchObject({
      action: 'cleared',
      diaryWritten: true,
      profileWritten: true,
      ok: true,
    });
    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect('targetWeight' in raw).toBe(false);
    expect('startWeight' in raw).toBe(false);
    expect(raw.goals?.targetWeight).toBeUndefined();
    expect(raw.goals?.startWeight).toBeUndefined();
    expect(raw.goals?.createdAt).toBeUndefined();
    expect(raw.goals?.startedAt).toBeUndefined();
    expect(raw.goals?.keep).toBe('x');
    expect(raw.settings.goals).toEqual({ primaryGoal: 'cut' });

    render(<TodayCheckinCard />);
    expect(document.querySelector('.pf-checkin-goal')?.textContent).toContain('Цель по весу не задана');
  });

  it('установка цели мигрирует legacy-плоские ключи в settings.goals и чистит корень профиля', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Тест',
        id: 't1',
        role: 'user',
        goals: { targetWeight: 70, startWeight: 75, createdAt: '2025-01-01', keep: 'legacy' },
        targetWeight: 70,
        startWeight: 75,
        settings: {
          personal: { age: 30, sex: 'male', height: 180, weight: 85, bodyFat: 15 },
          training: {},
          goals: { primaryGoal: 'cut' },
        },
      }),
    );
    _resetProfileModuleStateForTests();
    localStorage.setItem('he_diary_goals', JSON.stringify({ sleepHours: 8 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-10', weight: 79.5 }]));

    const res = applyWeightGoalMeta(75, { todayIso: '2026-12-19' });
    expect(res).toMatchObject({
      action: 'set',
      target: 75,
      startWeight: 79.5,
      createdAt: '2026-12-19',
      diaryWritten: true,
      profileWritten: true,
      ok: true,
    });
    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect('targetWeight' in raw).toBe(false);
    expect('startWeight' in raw).toBe(false);
    expect(raw.goals).toEqual({ keep: 'legacy' });
    expect(raw.settings.goals).toEqual({
      primaryGoal: 'cut',
      targetWeight: 75,
      startWeight: 79.5,
      createdAt: '2026-12-19',
    });
  });

  it('quota he_diary_goals: зеркало профиля не пишется, ok=false/error, данные целы', () => {
    seedProfile({ primaryGoal: 'cut', targetWeight: 72, startWeight: 79.5, createdAt: '2026-12-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 72, startWeight: 79.5, createdAt: '2026-12-01' }),
    );
    const beforeProfile = localStorage.getItem('he_profile_v2');
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_diary_goals') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    const res = applyWeightGoalMeta(75, { todayIso: '2026-12-19' });
    spy.mockRestore();

    expect(res).toMatchObject({
      action: 'rebased',
      target: 75,
      diaryWritten: false,
      profileWritten: false,
      ok: false,
      error: 'diary_write_failed',
    });
    expect(localStorage.getItem('he_profile_v2')).toBe(beforeProfile);
    expect(readDiaryGoals()).toMatchObject({
      sleepHours: 8,
      weightKg: 72,
      startWeight: 79.5,
      createdAt: '2026-12-01',
    });
  });

  it('quota he_diary_goals при очистке: цель остаётся в дневнике и профиле', () => {
    seedProfile({ primaryGoal: 'cut', targetWeight: 72, startWeight: 79.5, createdAt: '2026-12-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 72, startWeight: 79.5, createdAt: '2026-12-01' }),
    );
    const beforeProfile = localStorage.getItem('he_profile_v2');
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_diary_goals') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    const res = applyWeightGoalMeta(undefined, { todayIso: '2026-12-20' });
    spy.mockRestore();

    expect(res).toMatchObject({
      action: 'cleared',
      diaryWritten: false,
      profileWritten: false,
      ok: false,
      error: 'diary_write_failed',
    });
    expect(localStorage.getItem('he_profile_v2')).toBe(beforeProfile);
    expect(readDiaryGoals()).toMatchObject({ weightKg: 72, startWeight: 79.5, createdAt: '2026-12-01' });
    expect(readProfileGoals()).toMatchObject({ targetWeight: 72, startWeight: 79.5, createdAt: '2026-12-01' });
  });

  it('UserGoalsSection: quota he_diary_goals — тост ошибки, профиль и цель не меняются', async () => {
    seedProfile({ primaryGoal: 'cut', targetWeight: 70, startWeight: 75, createdAt: '2026-12-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 70, startWeight: 75, createdAt: '2026-12-01' }),
    );
    const toasts: Toast[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push(t));
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_diary_goals') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    const { unmount } = render(<UserGoalsSection />);
    openGoalsAccordion();
    setTargetWeightViaGoals('75');
    spy.mockRestore();

    await waitFor(() => {
      expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить цель по весу/.test(t.message))).toBe(true);
    });
    expect(readDiaryGoals()).toMatchObject({ weightKg: 70, startWeight: 75 });
    expect(readProfileGoals()).toMatchObject({ targetWeight: 70, startWeight: 75 });
    expect(screen.getByRole('button', { name: /^Целевой вес: 70 кг$/ })).toBeTruthy();
    expect(toasts.some((t) => t.type === 'success')).toBe(false);
    unsub();
    unmount();
  });

  it('WeightDiary: quota he_diary_goals — тост ошибки, ввод откатывается к цели, профиль не тронут', async () => {
    seedProfile({ primaryGoal: 'cut', targetWeight: 70, startWeight: 75, createdAt: '2026-12-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 70, startWeight: 75, createdAt: '2026-12-01' }),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-10', weight: 74 }]));
    const beforeProfile = localStorage.getItem('he_profile_v2');
    const toasts: Toast[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push(t));
    render(
      <WeightDiary
        open
        onClose={noop}
        goals={{ sleepHours: 8, weightKg: 70, systolicTarget: 120 }}
        onDataChange={noop}
        diaryKey="weight"
      />,
    );
    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('70.0'));

    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_diary_goals') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '72' } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить цель по весу/.test(t.message))).toBe(true);
    });
    spy.mockRestore();
    await waitFor(() => expect(input.value).toBe('70.0'));
    expect(readDiaryGoals()).toMatchObject({ weightKg: 70, startWeight: 75, createdAt: '2026-12-01' });
    expect(localStorage.getItem('he_profile_v2')).toBe(beforeProfile);
    expect(toasts.some((t) => t.type === 'success')).toBe(false);
    unsub();
  });

  it('WeightDiary: onDataChange зовётся после реального изменения цели и не зовётся при unchanged-открытии', async () => {
    seedProfile({ targetWeight: 70, startWeight: 75, createdAt: '2026-12-01' });
    localStorage.setItem(
      'he_diary_goals',
      JSON.stringify({ sleepHours: 8, weightKg: 70, startWeight: 75, createdAt: '2026-12-01' }),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-10', weight: 74 }]));
    const onDataChange = vi.fn();
    render(
      <WeightDiary
        open
        onClose={noop}
        goals={{ sleepHours: 8, weightKg: 70, systolicTarget: 120 }}
        onDataChange={onDataChange}
        diaryKey="weight"
      />,
    );
    const input = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('70.0'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(onDataChange).not.toHaveBeenCalled();

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    await waitFor(() => expect(onDataChange).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(readDiaryGoals().weightKg).toBeUndefined());
  });
});
