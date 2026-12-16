/**
 * fresh-install-write-paths.test.ts — свежая установка: первые записи
 * saveTrainingProfile / migrateToUnified не должны утаскивать seeded-демо-дефолты
 * (30 лет / 70 кг / 15% жира / демо-ПМ и workMax) в сохранённый he_profile_v2.
 * Реальные legacy-ключи и activeSpaceSeed при этом сохраняются.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { _resetProfileModuleStateForTests, clearSnapshots } from '../../core/profile-manager';
import { activateAthleteSpace, activateHomeSpace, _resetDataSpaceCache } from '../../core/data-space';

describe('fresh install: первые записи не сохраняют seeded-демо-дефолты', () => {
  beforeEach(() => {
    localStorage.clear();
    try {
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    _resetProfileModuleStateForTests();
    _resetDataSpaceCache();
    clearSnapshots();
  });

  afterEach(() => {
    activateHomeSpace();
    _resetDataSpaceCache();
  });

  it('saveTrainingProfile: только реальные поля, без демо 30/70/15 и демо-ПМ; legacy-ключ пишется', async () => {
    const tpm = await import('../../ui/screens/TrainingScreen_parts/training-profile');
    tpm.saveTrainingProfile({ bodyWeight: 82, goal: 'cut', pmSquat: 150 } as any);

    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    const s = raw.settings || {};
    expect(s.personal).toEqual({ weight: 82 });
    expect(s.personal.age).toBeUndefined();
    expect(s.personal.bodyFat).toBeUndefined();
    expect(s.personal.height).toBeUndefined();
    expect(s.personal.sex).toBeUndefined();
    expect(s.training.primaryGoal).toBe('cut');
    expect(s.training.pmSquat).toBe(150);
    expect(s.training.pmBench).toBeUndefined();
    expect(s.training.pmDeadlift).toBeUndefined();
    expect(s.training.workMax).toBeUndefined();
    expect(s.training.daysPerWeek).toBeUndefined();
    expect(s.training.level).toBeUndefined();
    expect(s.training.equipment).toBeUndefined();
    expect(s.lifestyle.sleepHours).toBeUndefined();
    expect(s.lifestyle.stressLevel).toBeUndefined();
    // Старый плоский ключ по-прежнему пишется.
    expect(JSON.parse(localStorage.getItem('he_training_profile') || '{}').bodyWeight).toBe(82);
  });

  it('saveTrainingProfile: activeSpaceSeed сохраняется, демо-дефолты не добавляются', async () => {
    activateAthleteSpace('a1', 'Иван', { name: 'Иван', sex: 'male', age: 27, height: 181, weight: 84.5 });
    _resetDataSpaceCache();

    const tpm = await import('../../ui/screens/TrainingScreen_parts/training-profile');
    tpm.saveTrainingProfile({ bodyWeight: 82, goal: 'cut' } as any);

    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.name).toBe('Иван');
    expect(raw.settings.personal).toEqual({ sex: 'male', age: 27, height: 181, weight: 82 });
    expect(raw.settings.personal.age).not.toBe(30);
    expect(raw.settings.personal.bodyFat).toBeUndefined();
    expect(raw.settings.training.pmSquat).toBeUndefined();
    expect(raw.settings.training.workMax).toBeUndefined();
  });

  it('migrateToUnified: возвращает все секции, но без seeded-демо-значений и без записи в хранилище', async () => {
    const { migrateToUnified } = await import('../unified-profile');
    const s = migrateToUnified();
    for (const sec of [
      'personal',
      'training',
      'pharma',
      'health',
      'nutrition',
      'lifestyle',
      'system',
      'goals',
      'labs',
      'symptoms',
    ] as const) {
      expect(s[sec]).toBeTypeOf('object');
    }
    expect(s.personal).toEqual({});
    expect(s.training).toEqual({});
    expect(s.personal.age).toBeUndefined();
    expect(s.personal.weight).toBeUndefined();
    expect(s.personal.bodyFat).toBeUndefined();
    expect(s.training.primaryGoal).toBeUndefined();
    expect(s.training.pmSquat).toBeUndefined();
    expect(s.training.workMax).toBeUndefined();
    expect(s.lifestyle.sleepHours).toBeUndefined();
    expect(localStorage.getItem('he_profile_v2')).toBeNull();
  });

  it('getSettings на свежей установке: в he_profile_v2 нет демо 30/70/15 и демо-ПМ', async () => {
    const { getSettings } = await import('../unified-profile');
    const s = getSettings();
    expect(s.personal).toBeTypeOf('object');
    expect(s.training).toBeTypeOf('object');
    expect(s.personal.age).toBeUndefined();
    expect(s.personal.weight).toBeUndefined();
    expect(s.personal.bodyFat).toBeUndefined();
    expect(s.training.pmSquat).toBeUndefined();
    expect(s.training.pmBench).toBeUndefined();
    expect(s.training.pmDeadlift).toBeUndefined();
    expect(s.training.workMax).toBeUndefined();
    expect(s.lifestyle.sleepHours).toBeUndefined();
    expect(localStorage.getItem('he_profile_migrated_v2')).toBe('1');

    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.settings.personal?.age).toBeUndefined();
    expect(raw.settings.personal?.weight).toBeUndefined();
    expect(raw.settings.personal?.bodyFat).toBeUndefined();
    expect(raw.settings.training?.pmSquat).toBeUndefined();
    expect(raw.settings.training?.pmBench).toBeUndefined();
    expect(raw.settings.training?.pmDeadlift).toBeUndefined();
    expect(raw.settings.training?.workMax).toBeUndefined();
    expect(raw.settings.lifestyle?.sleepHours).toBeUndefined();
  });

  it('migrateToUnified: legacy-ключи переносятся, отсутствующие источники не добиваются демо-дефолтами', async () => {
    localStorage.setItem('he_training_profile', JSON.stringify({ bodyWeight: 88, goal: 'cut', daysPerWeek: 5 }));
    const { getSettings } = await import('../unified-profile');
    const s = getSettings();
    expect(s.personal.weight).toBe(88);
    expect(s.personal.age).toBeUndefined();
    expect(s.personal.bodyFat).toBeUndefined();
    expect(s.training.primaryGoal).toBe('cut');
    expect(s.training.daysPerWeek).toBe(5);
    expect(s.training.pmSquat).toBeUndefined();
    expect(s.training.workMax).toBeUndefined();
    expect(s.lifestyle.sleepHours).toBeUndefined();

    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.settings.personal.weight).toBe(88);
    expect(raw.settings.personal.age).toBeUndefined();
    expect(raw.settings.training.primaryGoal).toBe('cut');
    expect(raw.settings.training.pmSquat).toBeUndefined();
    expect(raw.settings.training.workMax).toBeUndefined();
    expect(raw.settings.lifestyle?.sleepHours).toBeUndefined();
  });

  it('migrateToUnified: activeSpaceSeed сохраняется в personal', async () => {
    activateAthleteSpace('a1', 'Иван', { name: 'Иван', sex: 'male', age: 27, height: 181, weight: 84.5 });
    _resetDataSpaceCache();

    const { getSettings } = await import('../unified-profile');
    const s = getSettings();
    expect(s.personal).toMatchObject({ sex: 'male', age: 27, height: 181, weight: 84.5 });
    expect(s.personal.bodyFat).toBeUndefined();
    expect(s.training.pmSquat).toBeUndefined();
    expect(s.training.workMax).toBeUndefined();

    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.name).toBe('Иван');
    expect(raw.settings.personal).toEqual({ sex: 'male', age: 27, height: 181, weight: 84.5 });
    expect(raw.settings.personal.age).not.toBe(30);
    expect(raw.settings.training?.pmSquat).toBeUndefined();
    expect(raw.settings.training?.workMax).toBeUndefined();
    expect(raw.settings.lifestyle?.sleepHours).toBeUndefined();
  });

  it('getSettings: флаг миграции есть, а профиль отсутствует/повреждён → честные пустые секции, не демо', async () => {
    localStorage.setItem('he_profile_migrated_v2', '1');
    const { getSettings } = await import('../unified-profile');
    const s = getSettings();
    expect(s.personal).toEqual({});
    expect(s.personal.age).toBeUndefined();
    expect(s.personal.weight).toBeUndefined();
    expect(s.training).toEqual({});
    expect(s.lifestyle).toEqual({});

    localStorage.setItem('he_profile_v2', '{broken json');
    const s2 = getSettings();
    expect(s2.personal.age).toBeUndefined();
    expect(s2.personal.weight).toBeUndefined();
    expect(s2.personal.bodyFat).toBeUndefined();
    expect(s2.training.pmSquat).toBeUndefined();
  });

  it('migrateToUnified: сырой he_profile_v2 сохраняется как есть, без добавления демо-дефолтов', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Анна',
        role: 'user',
        settings: {
          personal: { sex: 'female', age: 22, weight: 60 },
          training: { primaryGoal: 'cut' },
        },
      }),
    );
    const { migrateToUnified } = await import('../unified-profile');
    const s = migrateToUnified();
    expect(s.personal).toMatchObject({ sex: 'female', age: 22, weight: 60 });
    expect(s.personal.bodyFat).toBeUndefined();
    expect(s.training.primaryGoal).toBe('cut');
    expect(s.training.pmSquat).toBeUndefined();
    expect(s.training.workMax).toBeUndefined();
    expect(s.lifestyle.sleepHours).toBeUndefined();
  });
});
