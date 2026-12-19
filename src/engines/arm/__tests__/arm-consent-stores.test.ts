import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { loadArmCheckins, saveArmCheckin, removeArmCheckin } from '../arm-weekly-checkin.engine';
import { loadArmAnnotations, saveArmAnnotations, addArmAnnotation } from '../arm-annotations.engine';
import {
  DIAG_HISTORY_CLEARED_KEY,
  clearDiagHistory,
  isDiagHistoryCleared,
  loadDiagHistory,
  saveDiagSnapshot,
} from '../armlift-history.engine';

const CONSENT_KEY = 'he_arm_consent_v1';

describe('ARM consent: check-ins и аннотации требуют явное согласие', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('отказ «0»: чек-ины не пишутся и не читаются', () => {
    localStorage.setItem(CONSENT_KEY, '0');
    const saved = saveArmCheckin({
      id: 'c1',
      week: 1,
      dateIso: '2026-12-01',
      weightKg: 80,
      elbowPain010: 3,
    });
    expect(saved).toEqual([]);
    expect(loadArmCheckins()).toEqual([]);
    expect(localStorage.getItem('he_arm_checkins_v1')).toBeNull();
  });

  it('отказ «0»: аннотации не пишутся и не читаются', () => {
    localStorage.setItem(CONSENT_KEY, '0');
    const list = addArmAnnotation([], {
      week: 1,
      sessionIndex: 0,
      exerciseName: 'Wrist curl',
      kind: 'note',
      text: 'секрет',
    });
    expect(saveArmAnnotations(list)).toBeNull();
    expect(loadArmAnnotations()).toEqual([]);
    expect(localStorage.getItem('he_arm_annotations_v1')).toBeNull();
  });

  it('без marker согласия (новая установка) — тоже не пишется и не читается', () => {
    expect(saveArmCheckin({ id: 'c3', week: 1, dateIso: '2026-12-03', weightKg: 79 })).toEqual([]);
    expect(loadArmCheckins()).toEqual([]);
    expect(localStorage.getItem('he_arm_checkins_v1')).toBeNull();
    const list = addArmAnnotation([], {
      week: 1,
      sessionIndex: 0,
      exerciseName: 'Wrist curl',
      kind: 'note',
      text: 'x',
    });
    expect(saveArmAnnotations(list)).toBeNull();
    expect(localStorage.getItem('he_arm_annotations_v1')).toBeNull();
  });

  it('согласие «1»: чек-ины и аннотации сохраняются и читаются', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    saveArmCheckin({ id: 'c2', week: 1, dateIso: '2026-12-02', weightKg: 79 });
    expect(loadArmCheckins().length).toBe(1);
    const list = addArmAnnotation([], {
      week: 1,
      sessionIndex: 0,
      exerciseName: 'Rolling Thunder',
      kind: 'note',
      text: 'ок',
    });
    saveArmAnnotations(list);
    expect(loadArmAnnotations().length).toBe(1);
  });

  it('сбой хранилища (quota): save возвращает [] — UI не показывает «сохранён»', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(saveArmCheckin({ id: 'c4', week: 1, dateIso: '2026-12-04', weightKg: 79 })).toEqual([]);
    const list = addArmAnnotation([], {
      week: 1,
      sessionIndex: 0,
      exerciseName: 'Rolling Thunder',
      kind: 'note',
      text: 'ок',
    });
    expect(saveArmAnnotations(list)).toBeNull();
  });

  it('removeArmCheckin без согласия — null (сырые записи не отдаются), данные не удалены', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const saved = saveArmCheckin({ id: 'c5', week: 1, dateIso: '2026-12-05', weightKg: 78 });
    expect(saved.length).toBe(1);
    localStorage.setItem(CONSENT_KEY, '0');
    expect(removeArmCheckin('c5')).toBeNull();
    expect(localStorage.getItem('he_arm_checkins_v1')).not.toBeNull();
    localStorage.setItem(CONSENT_KEY, '1');
    expect(loadArmCheckins().length).toBe(1);
  });

  it('removeArmCheckin при сбое хранилища — null (не удалено)', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const saved = saveArmCheckin({ id: 'c6', week: 2, dateIso: '2026-12-08', weightKg: 78 });
    expect(saved.length).toBe(1);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(removeArmCheckin('c6')).toBeNull();
  });

  it('armlift-history: прямой вызов без согласия не читает и не пишет', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    saveDiagSnapshot({ date: '2026-12-10', implement: 'rolling_thunder', weakLink: 'fingers', cause: 'volume' });
    expect(loadDiagHistory().length).toBe(1);
    localStorage.setItem(CONSENT_KEY, '0');
    expect(loadDiagHistory()).toEqual([]);
    expect(saveDiagSnapshot({ date: '2026-12-11', implement: 'hub', weakLink: 'thumb', cause: 'volume' })).toEqual([]);
    localStorage.setItem(CONSENT_KEY, '1');
    expect(loadDiagHistory().length).toBe(1);
  });

  it('clearDiagHistory без согласия / при «0»: удаление — не утечка, маркер согласия не трогаем, маркер очистки ставится', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    saveDiagSnapshot({ date: '2026-12-10', implement: 'hub', weakLink: 'thumb', cause: 'volume' });
    expect(localStorage.getItem('he_armlifting_diag_history')).not.toBeNull();
    expect(isDiagHistoryCleared()).toBe(false);

    // Отказ «0»: история физически удаляется, маркер согласия остаётся «0».
    localStorage.setItem(CONSENT_KEY, '0');
    expect(() => clearDiagHistory()).not.toThrow();
    expect(localStorage.getItem('he_armlifting_diag_history')).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBe('0');
    expect(localStorage.getItem(DIAG_HISTORY_CLEARED_KEY)).toBe('1');
    expect(isDiagHistoryCleared()).toBe(true);

    // Маркера согласия нет вовсе: удаление тоже безопасно и новый consent-маркер не появляется.
    localStorage.removeItem(CONSENT_KEY);
    localStorage.setItem(
      'he_armlifting_diag_history',
      JSON.stringify([{ date: '2026-12-10', implement: 'hub', weakLink: 'thumb', cause: 'volume' }]),
    );
    expect(() => clearDiagHistory()).not.toThrow();
    expect(localStorage.getItem('he_armlifting_diag_history')).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(isDiagHistoryCleared()).toBe(true);
  });

  it('маркер очистки: «очищено» ≠ «никогда не было», stale-ключ не воскресает, новый save снимает маркер', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    // Никогда не было: пустая история и маркера очистки нет.
    expect(loadDiagHistory()).toEqual([]);
    expect(isDiagHistoryCleared()).toBe(false);

    saveDiagSnapshot({ date: '2026-12-10', implement: 'hub', weakLink: 'thumb', cause: 'volume' });
    clearDiagHistory();
    expect(isDiagHistoryCleared()).toBe(true);
    expect(loadDiagHistory()).toEqual([]);

    // Stale-запись по ключу истории после очистки не «воскресает» (tombstone).
    localStorage.setItem(
      'he_armlifting_diag_history',
      JSON.stringify([{ date: '2026-12-11', implement: 'hub', weakLink: 'thumb', cause: 'volume' }]),
    );
    expect(loadDiagHistory()).toEqual([]);

    // Новый явный снапшот после очистки начинает чистую историю и снимает маркер.
    const saved = saveDiagSnapshot({
      date: '2026-12-12',
      implement: 'rolling_thunder',
      weakLink: 'fingers',
      cause: 'volume',
    });
    expect(saved).toHaveLength(1);
    expect(saved[0].date).toBe('2026-12-12');
    expect(isDiagHistoryCleared()).toBe(false);
    expect(localStorage.getItem(DIAG_HISTORY_CLEARED_KEY)).toBeNull();
    expect(loadDiagHistory()).toEqual(saved);
  });
});
