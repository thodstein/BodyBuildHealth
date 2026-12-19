/**
 * arm-hub-labels-2026-12.test.ts — волна 19: полнота карт подписей хаба ARM
 * (группы подстановки каталога, фазы срыва движения) без сырых id в UI.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ARM_SUBGROUP_RU, MATCH_PHASE_RU, matchPhaseRu, subGroupRu } from '../arm-hub-shared';

describe('arm hub labels (wave 19)', () => {
  it('ARM_SUBGROUP_RU покрывает все substitutionGroup каталога ARM + test/endurance_iso', () => {
    const src = readFileSync(resolve(__dirname, '../../../../core/exercise-catalog-arm.ts'), 'utf8');
    const groups = [...new Set([...src.matchAll(/substitutionGroup:\s*'([^']+)'/g)].map((m) => m[1]))];
    expect(groups.length).toBeGreaterThan(10);
    for (const g of [...groups, 'test', 'endurance_iso']) {
      expect(ARM_SUBGROUP_RU[g], g).toBeTruthy();
      expect(ARM_SUBGROUP_RU[g], `${g} label != id`).not.toBe(g);
      expect(subGroupRu(g)).toBe(ARM_SUBGROUP_RU[g]);
    }
  });

  it('matchPhaseRu переводит фазы срыва движения; неизвестное — как есть', () => {
    expect(matchPhaseRu('setup')).toBe('постановка');
    expect(matchPhaseRu('mid')).toBe('середина');
    expect(matchPhaseRu('pin')).toBe('дожим');
    expect(matchPhaseRu('')).toBe('—');
    expect(matchPhaseRu('custom_phase')).toBe('custom_phase');
    expect(Object.keys(MATCH_PHASE_RU)).toEqual(expect.arrayContaining(['setup', 'readygo', 'start', 'mid', 'pin']));
  });
});
