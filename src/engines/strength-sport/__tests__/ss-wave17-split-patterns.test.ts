/**
 * ss-wave17-split-patterns.test.ts — волна 17 (P3):
 *  - recommendStrengthSportPattern использует единую семантику спецснарядов
 *    (hasSpecialtyEquipment): legacy-алиасы sled/kettlebell/specialty/strongman/plate/band → как 'other';
 *  - без спецснарядов ('barbell'/'dumbbell') — прежний штраф стронг-паттернов (2×/нед вместо 3×);
 *  - пустой/отсутствующий список оборудования = ограничений нет (доступно всё, как спецснаряд).
 */
import { describe, it, expect } from 'vitest';
import { STRENGTH_SPORT_PATTERNS, recommendStrengthSportPattern } from '../strength-sport-split-patterns';
import { hasSpecialtyEquipment } from '../strength-sport-pool.engine';

describe('Волна 17: recommendStrengthSportPattern — legacy-оборудование как спецснаряд', () => {
  it("['barbell','sled']/['kettlebell'] ведут себя как ['barbell','other']", () => {
    const withOther = recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', ['barbell', 'other']);
    const withSpecialty = recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', [
      'barbell',
      'specialty',
    ]);
    const withSled = recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', ['barbell', 'sled']);
    const withKettlebell = recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', ['kettlebell']);
    expect(withOther.id).toBe('sm_3');
    expect(withSpecialty.id).toBe(withOther.id);
    expect(withSled.id).toBe(withOther.id);
    expect(withKettlebell.id).toBe(withOther.id);
    // Консистентность с pool: все legacy-алиасы — спецснаряды.
    for (const eq of [['barbell', 'sled'], ['kettlebell'], ['strongman'], ['plate'], ['band']]) {
      expect(hasSpecialtyEquipment(eq), eq.join(',')).toBe(true);
      expect(recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', eq).id).toBe(withOther.id);
    }
  });

  it('без спецснаряда — прежний штраф (3.5 дня: sm_2, не sm_3); legacy-алиасы штраф снимают', () => {
    // На целых днях (UI 2..6) штраф не меняет победителя, но на дробном — виден явно.
    const barbell = recommendStrengthSportPattern('strongman', 3.5, 'intermediate', 'strength', ['barbell']);
    const dumbbell = recommendStrengthSportPattern('strongman', 3.5, 'intermediate', 'strength', [
      'dumbbell',
      'machine',
    ]);
    const other = recommendStrengthSportPattern('strongman', 3.5, 'intermediate', 'strength', ['barbell', 'other']);
    const sled = recommendStrengthSportPattern('strongman', 3.5, 'intermediate', 'strength', ['barbell', 'sled']);
    const kettlebell = recommendStrengthSportPattern('strongman', 3.5, 'intermediate', 'strength', ['kettlebell']);
    expect(barbell.id).toBe('sm_2');
    expect(dumbbell.id).toBe('sm_2');
    expect(other.id).toBe('sm_3');
    expect(sled.id).toBe(other.id);
    expect(kettlebell.id).toBe(other.id);
    // UI-диапазон 2..6: рекомендация для 'barbell' — прежняя (sm_3), legacy = other.
    expect(recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', ['barbell']).id).toBe('sm_3');
    expect(recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', ['barbell', 'sled']).id).toBe(
      'sm_3',
    );
    // Для режимов ТА/гибрид оборудование не меняет выбор паттерна.
    expect(recommendStrengthSportPattern('weightlifting', 3, 'intermediate', 'strength', ['barbell']).id).toBe('wl_3');
    expect(recommendStrengthSportPattern('hybrid', 3, 'intermediate', 'strength', ['barbell']).id).toBe('hyb_3');
    expect(recommendStrengthSportPattern('hybrid', 2, 'intermediate').id).toBe('hyb_2');
  });

  it('пустой/отсутствующий список = доступно всё (как спецснаряд)', () => {
    expect(recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength', []).id).toBe('sm_3');
    expect(recommendStrengthSportPattern('strongman', 3, 'intermediate', 'strength').id).toBe('sm_3');
  });

  it('стронг-паттерны на 5/6 дней сохраняются при любом оборудовании', () => {
    for (const eq of [['barbell'], ['barbell', 'other'], ['barbell', 'sled']]) {
      expect(recommendStrengthSportPattern('strongman', 5, 'advanced', 'strength', eq).sessionsPerRotation).toBe(5);
      expect(recommendStrengthSportPattern('strongman', 6, 'enhanced', 'strength', eq).sessionsPerRotation).toBe(6);
    }
    expect(STRENGTH_SPORT_PATTERNS.some((p) => p.id === 'sm_5')).toBe(true);
  });
});
