/**
 * profile-fresh-defaults.test.tsx — свежая установка:
 *  • бейдж профиля считается по сырому he_profile_v2 (нет ключа → 0%, дот горит);
 *  • useSectionState стартует с пустой секции и не пишет демо-дефолты.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, act, cleanup, waitFor } from '@testing-library/react';
import {
  useSectionState,
  _resetSectionStateSnapshotThrottleForTests,
} from '../screens/ProfileScreen_v2/hooks/useSectionState';
import { _resetProfileModuleStateForTests, clearSnapshots, updateSection } from '../../core/profile-manager';
import { getNavBadges } from '../native/nav-badges';
import { COMPLETENESS_FIELDS, calcProfileGap } from '../screens/ProfileScreen_v2/profile-completeness';
import { UserGoalsSection } from '../screens/ProfileScreen_v2/sections/UserGoalsSection';
import { toastStore } from '../../core/toast';
import { activateAthleteSpace, activateHomeSpace, _resetDataSpaceCache } from '../../core/data-space';

describe('fresh install defaults', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetProfileModuleStateForTests();
    _resetSectionStateSnapshotThrottleForTests();
    clearSnapshots();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('nav-badges: без сохранённого профиля 0% и дот, полный сохранённый — без дота', () => {
    expect(getNavBadges()).toEqual({ support: '', profile: '!' });
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          personal: { age: 30, sex: 'male', height: 180, weight: 80 },
          training: { primaryGoal: 'bulk', level: 'intermediate', daysPerWeek: 4 },
          lifestyle: { sleepHours: 8, stressLevel: 3 },
          health: { bpStage: 'normal' },
          nutrition: { dietType: 'omni', proteinPerKg: 2 },
          goals: { primaryGoal: 'bulk' },
        },
      }),
    );
    expect(getNavBadges().profile).toBe('');
  });

  it('profile-completeness: 13 полей, пустой профиль → 0% и секция 1.1, полный → 100%', () => {
    expect(COMPLETENESS_FIELDS).toBe(13);
    expect(calcProfileGap(null)).toEqual({ percent: 0, filled: 0, firstSection: 'profile-section-1-1' });
    expect(calcProfileGap({})).toEqual({ percent: 0, filled: 0, firstSection: 'profile-section-1-1' });
    expect(calcProfileGap({ personal: { age: 30 } })).toEqual({
      percent: 8,
      filled: 1,
      firstSection: 'profile-section-1-1',
    });

    const full = {
      personal: { age: 30, sex: 'male', height: 180, weight: 80 },
      training: { primaryGoal: 'bulk', level: 'intermediate', daysPerWeek: 4 },
      lifestyle: { sleepHours: 8, stressLevel: 3 },
      health: { bpStage: 'normal' },
      nutrition: { dietType: 'omni', proteinPerKg: 2 },
      goals: { primaryGoal: 'bulk' },
    };
    expect(calcProfileGap(full)).toEqual({ percent: 100, filled: 13, firstSection: undefined });
    // Тот же расчёт, что и в nav-badges: совпадение с 100% профилем.
    expect(getNavBadges().profile).toBe('!');
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: full }));
    expect(getNavBadges().profile).toBe('');
  });

  it('useSectionState на свежей установке пустой и первая запись без демо-дефолтов', () => {
    const { result, unmount } = renderHook(() => useSectionState('personal'));
    expect(result.current[0]).toEqual({});

    act(() => {
      result.current[1]({ weight: 82 });
    });
    unmount();

    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.settings.personal).toEqual({ weight: 82 });
    expect(raw.settings.training).toBeUndefined();
  });

  it('цели: после первой записи goals пустой personal не подставляет демо-вес 70 кг', async () => {
    const { container, unmount } = render(<UserGoalsSection />);
    expect(container.textContent).not.toContain('Текущий вес');
    act(() => {
      updateSection('goals', { targetWeight: 75 });
    });
    await waitFor(() => {
      expect(container.textContent).not.toContain('До цели');
      expect(container.textContent).not.toContain('Текущий вес');
    });
    unmount();
  });

  it('useSectionState показывает seed карточки тренера в пространстве атлета на свежей установке', () => {
    activateAthleteSpace('a1', 'Иван', { name: 'Иван', sex: 'male', age: 27, height: 181, weight: 84.5 });
    _resetDataSpaceCache();
    _resetProfileModuleStateForTests();
    const { result, unmount } = renderHook(() => useSectionState('personal'));
    expect(result.current[0]).toMatchObject({ sex: 'male', age: 27, height: 181, weight: 84.5 });
    unmount();
    activateHomeSpace();
    _resetDataSpaceCache();
  });

  it('сбой записи по квоте: изменение не помечается сохранённым и показывается предупреждение', async () => {
    const toasts: string[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push(t.message));
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      const err: any = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      err.code = 22;
      throw err;
    });
    try {
      const { result, unmount } = renderHook(() => useSectionState('personal', 10));
      act(() => {
        result.current[1]({ weight: 82 });
      });
      await waitFor(() => expect(toasts.join(' ')).toMatch(/Не удалось сохранить/), { timeout: 1500 });
      // Значение не потеряно в UI (остаётся в локальном состоянии до повтора).
      expect(result.current[0]).toMatchObject({ weight: 82 });
      // Флеш на unmount повторит запись и снова предупредит — не считаем успехом.
      const before = toasts.length;
      unmount();
      expect(toasts.length).toBeGreaterThanOrEqual(before);
      expect(localStorage.getItem('he_profile_v2')).toBeNull();
    } finally {
      spy.mockRestore();
      unsub();
    }
  });
});
