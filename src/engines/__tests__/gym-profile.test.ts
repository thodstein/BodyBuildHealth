import { describe, it, expect, beforeEach } from 'vitest';
import {
  activeGymProfile,
  deleteGymProfile,
  formatPlateBreakdown,
  loadGymProfiles,
  plateBreakdown,
  saveGymProfile,
  setActiveGymProfile,
  weightStepForExercise,
} from '../gym-profile.engine';

describe('gym-profile.engine: профили зала', () => {
  beforeEach(() => localStorage.clear());

  it('по умолчанию есть Зал и Дом, активен Зал', () => {
    const list = loadGymProfiles();
    expect(list.map((p) => p.id)).toContain('gym');
    expect(list.map((p) => p.id)).toContain('home');
    expect(activeGymProfile(list).id).toBe('gym');
  });

  it('шаг веса различает штангу, гантели и тренажёр', () => {
    const p = saveGymProfile({
      name: 'Мой зал',
      barWeightKg: 20,
      platesKg: [25, 10, 1],
      dumbbellStepKg: 4,
      machineStepKg: 10,
    }).find((x) => x.name === 'Мой зал')!;
    expect(weightStepForExercise('Жим лёжа', p)).toBe(2); // 2 × минимальный блин 1 кг
    expect(weightStepForExercise('Жим гантелей на наклонной', p)).toBe(4);
    expect(weightStepForExercise('Тяга верхнего блока', p)).toBe(10);
  });

  it('переключение активного профиля и сохранение', () => {
    expect(setActiveGymProfile('home')).toBe(true);
    expect(activeGymProfile().id).toBe('home');
    expect(setActiveGymProfile('nope')).toBe(false);
  });

  it('нельзя удалить последний профиль', () => {
    const list = loadGymProfiles();
    const after = list.reduce((acc, p) => (acc.length > 1 ? deleteGymProfile(p.id) : acc), list);
    expect(after.length).toBeGreaterThanOrEqual(1);
    expect(loadGymProfiles().length).toBeGreaterThanOrEqual(1);
  });

  it('калькулятор блинов раскладывает вес и честно возвращает остаток', () => {
    const p = activeGymProfile([
      {
        id: 'g',
        name: 'Зал',
        barWeightKg: 20,
        platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
        dumbbellStepKg: 2.5,
        machineStepKg: 5,
      },
    ]);
    const exact = plateBreakdown(100, { ...p, platesKg: [25, 20, 15, 10, 5, 2.5, 1.25] });
    expect(exact.achievableKg).toBe(100);
    expect(exact.perSide).toEqual([25, 15]);
    expect(exact.remainderKg).toBe(0);
    const odd = plateBreakdown(101, { ...p, platesKg: [25, 20, 10, 5] });
    expect(odd.achievableKg).toBe(100);
    expect(odd.remainderKg).toBe(1);
    expect(formatPlateBreakdown(exact)).toContain('25 + 15');
  });

  it('formatPlateBreakdown: метрика прежняя, империал пересчитывает гриф и блины в lb', () => {
    const p = activeGymProfile([
      {
        id: 'g',
        name: 'Зал',
        barWeightKg: 20,
        platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
        dumbbellStepKg: 2.5,
        machineStepKg: 5,
      },
    ]);
    const exact = plateBreakdown(100, { ...p, platesKg: [25, 20, 15, 10, 5, 2.5, 1.25] });
    expect(formatPlateBreakdown(exact)).toBe('гриф 20 + 25 + 15 кг/сторона');
    expect(formatPlateBreakdown(exact, 'imperial')).toBe('гриф 44.1 lb + 55.1 + 33.1 lb/сторона');
  });
});
