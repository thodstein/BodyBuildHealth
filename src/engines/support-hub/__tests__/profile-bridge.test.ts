/**
 * profile-bridge.test.ts — мост «по параметрам».
 *
 * Главное, что держим: профиль читается из `settings.personal` (корневого
 * `profile.personal` не существует), вес не теряется при переименовании в
 * `weightKg`, а невалидное/отсутствующее поле не заменяется дефолтом.
 */
import { describe, it, expect } from 'vitest';
import { readProfilePerson } from '../profile-bridge';

describe('readProfilePerson', () => {
  it('читает антропометрию из settings.personal: 95 кг, female, 41 год, 170 см, 28 %', () => {
    const read = readProfilePerson({
      settings: { personal: { weight: 95, age: 41, sex: 'female', height: 170, bodyFat: 28 } },
    });

    expect(read.values).toEqual({
      weightKg: 95,
      heightCm: 170,
      age: 41,
      sex: 'female',
      bodyFat: 28,
    });
    expect(read.missing).toEqual([]);
    expect(read.source).toBe('profile');
  });

  it('пустой профиль — всё undefined, все поля в missing, source none', () => {
    const read = readProfilePerson({});

    expect(read.values).toEqual({});
    expect(read.missing).toEqual(['weight', 'height', 'age', 'sex', 'bodyFat']);
    expect(read.source).toBe('none');
  });

  it('битые значения отбрасываются и не подменяются 80 кг / male / 30 лет', () => {
    const read = readProfilePerson({
      settings: { personal: { weight: 'abc', age: -1, sex: 'x', height: 0, bodyFat: NaN } },
    });

    expect(read.values).toEqual({});
    expect(read.missing).toEqual(['weight', 'height', 'age', 'sex', 'bodyFat']);
    expect(read.source).toBe('none');
    // Явная проверка отсутствия дефолтов из калькулятора (resolvePersonDefaults).
    expect(read.values.weightKg).not.toBe(80);
    expect(read.values.sex).not.toBe('male');
    expect(read.values.age).not.toBe(30);
  });

  it('плоская форма settings.weight/age/sex тоже читается (fallback)', () => {
    const read = readProfilePerson({ settings: { weight: 70, age: 30, sex: 'male' } });

    expect(read.values).toEqual({ weightKg: 70, age: 30, sex: 'male' });
    expect(read.missing).toEqual(['height', 'bodyFat']);
    expect(read.source).toBe('profile');
  });

  it('вложенное поле главнее плоского алиаса', () => {
    const read = readProfilePerson({ settings: { personal: { weight: 95 }, weight: 80 } });

    expect(read.values.weightKg).toBe(95);
  });

  it('цель и фаза приходят из training.primaryGoal и pharma.phase', () => {
    const read = readProfilePerson({
      settings: {
        personal: { weight: 82, height: 180, age: 33, sex: 'male' },
        training: { primaryGoal: 'cut' },
        pharma: { phase: 'pct' },
      },
    });

    expect(read.values.goal).toBe('cut');
    expect(read.values.phase).toBe('pct');
  });
});
