/**
 * training-profile-fresh-hook.test.tsx — mount `useTrainingProfile()` на свежей
 * установке не сохраняет DEFAULT_PROFILE (демо-вес/ПМ/сон) в he_training_profile
 * и he_profile_v2; правка одного поля пишет только реально изменённое.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup, waitFor } from '@testing-library/react';
import { _resetProfileModuleStateForTests, clearSnapshots } from '../../core/profile-manager';
import { _resetDataSpaceCache, activateHomeSpace } from '../../core/data-space';
import { useTrainingProfile } from '../screens/TrainingScreen_parts/training-profile';

describe('useTrainingProfile: свежая установка', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetProfileModuleStateForTests();
    clearSnapshots();
    activateHomeSpace();
    _resetDataSpaceCache();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('mount ничего не пишет; правка веса не утаскивает демо-ПМ/сон/оборудование', async () => {
    const { result, unmount } = renderHook(() => useTrainingProfile());
    expect(localStorage.getItem('he_training_profile')).toBeNull();
    expect(localStorage.getItem('he_profile_v2')).toBeNull();

    act(() => {
      result.current[1]({ bodyWeight: 83 });
    });
    await waitFor(() => expect(localStorage.getItem('he_profile_v2')).not.toBeNull());

    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.settings.personal.weight).toBe(83);
    expect(raw.settings.personal.age).toBeUndefined();
    expect(raw.settings.personal.bodyFat).toBeUndefined();
    expect(raw.settings.training?.pmSquat).toBeUndefined();
    expect(raw.settings.training?.pmBench).toBeUndefined();
    expect(raw.settings.training?.pmDeadlift).toBeUndefined();
    expect(raw.settings.training?.workMax).toBeUndefined();
    expect(raw.settings.training?.primaryGoal).toBeUndefined();
    expect(raw.settings.training?.equipment).toBeUndefined();
    expect(raw.settings.lifestyle?.sleepHours).toBeUndefined();
    expect(raw.settings.lifestyle?.stressLevel).toBeUndefined();

    const legacy = JSON.parse(localStorage.getItem('he_training_profile') || '{}');
    expect(legacy.bodyWeight).toBe(83);
    expect(legacy.pmSquat).toBeUndefined();
    expect(legacy.daysPerWeek).toBeUndefined();
    unmount();
  });
});
