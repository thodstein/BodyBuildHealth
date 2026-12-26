/**
 * combat-platform-2026-12-26.test.ts — P2-1/P2-2: платформенные возможности
 * без дублирования: облачная синхронизация ключей combat через cloud-kv,
 * чтение HRV из общих ключей и тренерский ростер поверх data-space.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { EXCLUDED_KEYS, isKvExcludedKey } from '../../../core/cloud-kv';
import { DATA_SPACE_KEY, HOME_SPACE_ID, writeRegistryToStorage } from '../../../core/data-space';
import { loadCombatCoachRoster } from '../combat-coach-roster';
import { loadHrvHistory } from '../combat-monitoring.engine';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
});

describe('P2-1: облачная синхронизация и Health/HRV', () => {
  it('все ключи планировщика единоборств синкаются облаком (не в EXCLUDED_KEYS и без исключённых префиксов)', () => {
    const keys = [
      'he_combat_plan_v1',
      'he_combat_plans_v1',
      'he_combat_plan_archive_v1',
      'he_combat_variants_v1',
      'he_combat_fight_journal_v1',
      'he_combat_readiness_v1',
      'he_combat_readiness_history_v1',
      'he_combat_mev_calibration_v1',
      'he_combat_inventory_v1',
      'he_combat_1rm_journal_v1',
      'he_combat_reminder_schedule_v1',
    ];
    for (const k of keys) {
      expect(EXCLUDED_KEYS.has(k), k).toBe(false);
      expect(isKvExcludedKey(k), k).toBe(false);
    }
    expect(isKvExcludedKey('he_session_v2')).toBe(true);
  });

  it('HRV-история читается из общего дневникового ключа he_hrv_log (Health/дневник → combat)', () => {
    localStorage.setItem('he_hrv_log', JSON.stringify([{ date: '2026-12-20', hrv: 58 }]));
    expect(loadHrvHistory()).toEqual([58]);
    localStorage.setItem('he_hrv_log', JSON.stringify([55, 61]));
    expect(loadHrvHistory()).toEqual([55, 61]);
  });
});

describe('P2-2: тренерский ростер поверх data-space', () => {
  it('читает пространства атлетов (последние открытые первыми) и помечает активного', () => {
    const a1 = {
      id: 'asp_ivan_abc123',
      athleteId: 'ivan',
      label: 'Иван',
      createdAt: '2026-12-01T10:00:00Z',
      lastOpenedAt: '2026-12-20T10:00:00Z',
    };
    const a2 = {
      id: 'asp_anna_def456',
      athleteId: 'anna',
      label: 'Анна',
      createdAt: '2026-12-02T10:00:00Z',
      lastOpenedAt: '2026-12-24T10:00:00Z',
    };
    localStorage.setItem(DATA_SPACE_KEY, JSON.stringify({ version: 1, active: HOME_SPACE_ID, spaces: [a1, a2] }));
    const roster = loadCombatCoachRoster();
    expect(roster.map((r) => r.label)).toEqual(['Анна', 'Иван']);
    expect(roster.every((r) => r.id && r.athleteId)).toBe(true);
    expect(roster.every((r) => r.active === false)).toBe(true);
    // home-пространство в ростер не попадает
    expect(roster.some((r) => r.id === HOME_SPACE_ID)).toBe(false);
    writeRegistryToStorage({ version: 1, active: a2.id, spaces: [a1, a2] });
    const withActive = loadCombatCoachRoster();
    expect(withActive.find((r) => r.id === a2.id)!.active).toBe(true);
  });

  it('битый/пустой реестр → пустой ростер без падения', () => {
    localStorage.setItem(DATA_SPACE_KEY, 'not-json');
    expect(loadCombatCoachRoster()).toEqual([]);
    localStorage.removeItem(DATA_SPACE_KEY);
    expect(loadCombatCoachRoster()).toEqual([]);
  });
});
