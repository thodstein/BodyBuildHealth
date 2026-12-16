/**
 * profile-fresh-install.test.ts — честная свежая установка и порядок undo-кэша:
 *  • getProfile() для чтения по-прежнему отдаёт seeded-дефолты;
 *  • первая запись (updateSection/updateProfile/setRole) не тащит демо-дефолты;
 *  • seed карточки тренера сохраняется;
 *  • undo инвалидирует кэш getSnapshotsCount до notifyAll.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  _resetProfileModuleStateForTests,
  hasStoredProfile,
  getProfile,
  getFreshInstallSettings,
  updateSection,
  updateProfile,
  setRole,
  pushSnapshot,
  undoLastSnapshot,
  getSnapshotsCount,
  clearSnapshots,
  onProfileChange,
} from '../profile-manager';
import { activateAthleteSpace, activateHomeSpace, _resetDataSpaceCache } from '../data-space';

describe('fresh install: демо-дефолты не утекают в хранилище', () => {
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

  it('getProfile() для чтения сохраняет seeded-дефолты, но hasStoredProfile() честный', () => {
    expect(hasStoredProfile()).toBe(false);
    const p = getProfile();
    expect(p.settings.personal.age).toBe(30);
    expect(p.settings.personal.weight).toBe(70);
    expect(hasStoredProfile()).toBe(false);
  });

  it('updateSection: первая запись сохраняет только введённые поля', () => {
    updateSection('personal', { weight: 82 });
    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.settings.personal).toEqual({ weight: 82 });
    expect(raw.settings.personal.age).toBeUndefined();
    expect(raw.settings.training).toBeUndefined();
    expect(raw.settings.nutrition).toBeUndefined();
    expect(getProfile().settings.personal.weight).toBe(82);
    expect(hasStoredProfile()).toBe(true);
  });

  it('updateProfile: сохранение имени не тащит настройки-дефолты', () => {
    updateProfile({ name: 'Иван' });
    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.name).toBe('Иван');
    expect(raw.settings).toEqual({});
    expect(raw.settings.personal).toBeUndefined();
  });

  it('setRole на свежей установке не пишет демо-дефолты', () => {
    setRole('admin');
    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.role).toBe('admin');
    expect(raw.settings).toEqual({});
  });

  it('seed карточки тренера сохраняется при первой записи', () => {
    activateAthleteSpace('a1', 'Иван', { name: 'Иван', sex: 'male', age: 27, height: 181, weight: 84.5 });
    _resetDataSpaceCache();
    expect(hasStoredProfile()).toBe(false);

    updateSection('personal', { weight: 80 });
    const raw = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
    expect(raw.name).toBe('Иван');
    expect(raw.settings.personal).toEqual({ sex: 'male', age: 27, height: 181, weight: 80 });
    expect(raw.settings.training).toBeUndefined();

    activateHomeSpace();
    _resetDataSpaceCache();
  });

  it('getFreshInstallSettings: пусто дома и реальные поля карточки тренера в пространстве атлета', () => {
    expect(getFreshInstallSettings()).toEqual({});
    activateAthleteSpace('a1', 'Иван', { name: 'Иван', sex: 'male', age: 27, height: 181, weight: 84.5 });
    _resetDataSpaceCache();
    expect(getFreshInstallSettings()).toEqual({
      personal: { sex: 'male', age: 27, height: 181, weight: 84.5 },
    });
    activateHomeSpace();
    _resetDataSpaceCache();
  });
});

describe('undo: кэш счётчика инвалидируется до notifyAll', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetProfileModuleStateForTests();
    clearSnapshots();
  });

  it('подписчик видит после-undo количество снапшотов на каждом шаге', () => {
    updateSection('personal', { age: 30 });
    pushSnapshot();
    updateSection('personal', { age: 40 });
    pushSnapshot();
    updateSection('personal', { age: 50 });

    // Прогреваем кэш: до фикса notifyAll отдавал бы это же значение.
    expect(getSnapshotsCount()).toBe(2);

    const seen: number[] = [];
    const unsub = onProfileChange(() => seen.push(getSnapshotsCount()));
    try {
      expect(undoLastSnapshot()).toBe(true);
      expect(seen).toEqual([1]);
      expect(getSnapshotsCount()).toBe(1);

      expect(undoLastSnapshot()).toBe(true);
      expect(seen).toEqual([1, 0]);
      expect(getSnapshotsCount()).toBe(0);
      expect(undoLastSnapshot()).toBe(false);
    } finally {
      unsub();
    }
  });
});
