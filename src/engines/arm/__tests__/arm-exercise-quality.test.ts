/**
 * arm-exercise-quality.test.ts — wave 9: эвристический профиль качества упражнений ARM.
 *
 * Проверяет: покрытие ВСЕХ id каталога ARM, валидные диапазоны/энумы, детерминизм,
 * безопасность неизвестного id, fallback-строку, известные flag-driven оценки
 * (wrist_curl_bb / side_press_cable / hammer_curl_thick / rolling_thunder),
 * метку эвристики/источника, нетривиальное распределение tableTransfer,
 * отсутствие Date/Math.random в движке.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import {
  ARM_EXERCISE_QUALITY,
  ARM_EXERCISE_QUALITY_SOURCE,
  armExerciseQuality,
  armExerciseQualityLine,
  deriveArmExerciseQuality,
  type ArmExerciseQuality,
  type ArmExerciseTier,
} from '../arm-exercise-quality';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-exercise-quality.ts'), 'utf8');

const TIERS: ArmExerciseTier[] = ['S', 'A', 'B', 'C'];
const JOINT = ['low', 'medium', 'high'];
const TECH = ['low', 'medium', 'high'];
const TRANSFER = ['direct', 'partial', 'general'];

describe('arm-exercise-quality: source-guard', () => {
  it('чистый детерминированный модуль: без Date/Math.random/storage/UI', () => {
    expect(SRC).not.toMatch(/\bDate\b/);
    expect(SRC).not.toMatch(/Math\.random/);
    expect(SRC).not.toMatch(/localStorage|sessionStorage/);
    expect(SRC).not.toMatch(/document\.|window\./);
    expect(SRC).toContain('export const ARM_EXERCISE_QUALITY');
    expect(SRC).toContain('export function armExerciseQuality');
    expect(SRC).toContain('export function armExerciseQualityLine');
  });
});

describe('arm-exercise-quality: покрытие каталога ARM', () => {
  it('каждый id ARM_EXERCISES присутствует и проходит валидацию диапазонов/энумов', () => {
    expect(ARM_EXERCISES.length).toBeGreaterThan(0);
    expect(Object.keys(ARM_EXERCISE_QUALITY).length).toBe(ARM_EXERCISES.length);
    for (const ex of ARM_EXERCISES) {
      const q = ARM_EXERCISE_QUALITY[ex.id];
      expect(q, `нет профиля для ${ex.id}`).toBeTruthy();
      expect(q.id).toBe(ex.id);
      expect(q.name).toBe(ex.name);
      expect(q.muscle).toBe(ex.targetMuscle);
      expect(TIERS).toContain(q.tier);
      expect(Number.isInteger(q.sfr)).toBe(true);
      expect(q.sfr).toBeGreaterThanOrEqual(1);
      expect(q.sfr).toBeLessThanOrEqual(5);
      expect(JOINT).toContain(q.jointStress);
      expect(TECH).toContain(q.technicalDemand);
      expect(TRANSFER).toContain(q.tableTransfer);
      expect(typeof q.equipment).toBe('string');
      expect(q.equipment.length).toBeGreaterThan(0);
      expect(typeof q.rationale).toBe('string');
      expect(q.rationale.length).toBeGreaterThan(10);
      // SFR=5 всегда S; SFR≤2 всегда C.
      if (q.sfr === 5) expect(q.tier).toBe('S');
      if (q.sfr <= 2) expect(q.tier).toBe('C');
    }
  });

  it('метка эвристики и источник есть в каждой записи', () => {
    expect(ARM_EXERCISE_QUALITY_SOURCE).toContain('каталог ARM');
    expect(ARM_EXERCISE_QUALITY_SOURCE).toContain('эвристика');
    expect(ARM_EXERCISE_QUALITY_SOURCE).toContain('не медицинская норма');
    for (const q of Object.values(ARM_EXERCISE_QUALITY)) {
      expect(q.source).toBe(ARM_EXERCISE_QUALITY_SOURCE);
      expect(q.source).toContain('эвристика');
      expect(q.source).toContain('не медицинская норма');
      expect(q.rationale).toMatch(/эвристика|базовая оценка/i);
    }
  });

  it('tableTransfer распределён нетривиально (есть все три класса)', () => {
    const counts: Record<string, number> = { direct: 0, partial: 0, general: 0 };
    for (const q of Object.values(ARM_EXERCISE_QUALITY)) counts[q.tableTransfer] += 1;
    expect(counts.direct).toBeGreaterThanOrEqual(20);
    expect(counts.partial).toBeGreaterThanOrEqual(20);
    expect(counts.general).toBeGreaterThanOrEqual(5);
    expect(counts.direct + counts.partial + counts.general).toBe(ARM_EXERCISES.length);
  });
});

describe('arm-exercise-quality: детерминизм и безопасность', () => {
  it('повторный вывод и поиск по id глубоко равны', () => {
    for (const ex of ARM_EXERCISES) {
      const a = armExerciseQuality(ex.id);
      const b = armExerciseQuality(ex.id);
      expect(a).toEqual(b);
      expect(a).toEqual(ARM_EXERCISE_QUALITY[ex.id]);
      const d1 = deriveArmExerciseQuality(ex);
      const d2 = deriveArmExerciseQuality(ex);
      expect(d1).toEqual(d2);
      expect(d1).toEqual(a);
    }
    // Снимок JSON стабилен между вызовами.
    expect(JSON.stringify(ARM_EXERCISE_QUALITY)).toBe(JSON.stringify(ARM_EXERCISE_QUALITY));
  });

  it('неизвестный/пустой/прототипный id → null, строка → пустая строка (без исключений)', () => {
    expect(armExerciseQuality('__no_such_exercise__')).toBeNull();
    expect(armExerciseQuality('')).toBeNull();
    expect(armExerciseQuality('toString')).toBeNull();
    expect(armExerciseQuality('__proto__')).toBeNull();
    expect(armExerciseQuality('constructor')).toBeNull();
    expect(armExerciseQuality(null as unknown as string)).toBeNull();
    expect(armExerciseQuality(undefined as unknown as string)).toBeNull();
    expect(deriveArmExerciseQuality(null)).toBeNull();
    expect(deriveArmExerciseQuality(undefined)).toBeNull();
    expect(deriveArmExerciseQuality({} as never)).toBeNull();
    expect(deriveArmExerciseQuality({ id: '   ' } as never)).toBeNull();
    expect(armExerciseQualityLine(null)).toBe('');
    expect(armExerciseQualityLine(undefined)).toBe('');
  });

  it('строка без распознаваемых полей → fallback tier B / SFR 3 / medium / general', () => {
    const fb = deriveArmExerciseQuality({ id: 'unknown_row_1' });
    expect(fb).not.toBeNull();
    const q = fb as ArmExerciseQuality;
    expect(q.id).toBe('unknown_row_1');
    expect(q.tier).toBe('B');
    expect(q.sfr).toBe(3);
    expect(q.jointStress).toBe('medium');
    expect(q.technicalDemand).toBe('medium');
    expect(q.tableTransfer).toBe('general');
    expect(q.equipment).toBe('не указано');
    expect(q.rationale).toBe('базовая оценка по каталогу — нет специфичных флагов');
    expect(q.source).toBe(ARM_EXERCISE_QUALITY_SOURCE);
  });

  it('armExerciseQualityLine содержит SFR, Tier, суставы, стол и метку эвристики', () => {
    const q = armExerciseQuality('wrist_curl_bb') as ArmExerciseQuality;
    const line = armExerciseQualityLine(q);
    expect(line).toContain('SFR 4/5');
    expect(line).toContain('Tier S');
    expect(line).toContain('суставы: низкий');
    expect(line).toContain('стол: прямое');
    expect(line).toContain('эвристика');
  });
});

describe('arm-exercise-quality: оценки из флагов каталога', () => {
  it('wrist_curl_bb: peak+stretch, low joint, cup_iso → SFR 4, tier S, direct', () => {
    const q = armExerciseQuality('wrist_curl_bb') as ArmExerciseQuality;
    expect(q.sfr).toBe(4);
    expect(q.tier).toBe('S'); // SFR 4 + пик + растянутая фаза + прямое семейство + низкие суставы
    expect(q.jointStress).toBe('low');
    expect(q.technicalDemand).toBe('low'); // beginner
    expect(q.tableTransfer).toBe('direct');
    expect(q.equipment).toBe('barbell');
    expect(q.rationale).toContain('пик +1');
    expect(q.rationale).toContain('растянутая фаза +1');
    expect(q.rationale).toContain('tier S');
  });

  it('side_press_cable: high joint + fatigueCost 8 + пауза 2с → SFR 2, tier C, high', () => {
    const q = armExerciseQuality('side_press_cable') as ArmExerciseQuality;
    expect(q.sfr).toBe(2);
    expect(q.tier).toBe('C');
    expect(q.jointStress).toBe('high');
    expect(q.technicalDemand).toBe('high'); // advanced
    expect(q.tableTransfer).toBe('direct'); // side_press
    expect(q.equipment).toBe('cable');
    expect(q.rationale).toContain('высокая усталость 8 −1');
    expect(q.rationale).toContain('jointStress high −1');
  });

  it('hammer_curl_thick: peak+stretch, но смежная семья hammer → SFR 4, tier A, partial', () => {
    const q = armExerciseQuality('hammer_curl_thick') as ArmExerciseQuality;
    expect(q.sfr).toBe(4);
    expect(q.tier).toBe('A');
    expect(q.jointStress).toBe('low');
    expect(q.technicalDemand).toBe('medium'); // intermediate
    expect(q.tableTransfer).toBe('partial');
    expect(q.muscle).toBe('Брахиалис');
    expect(q.equipment).toBe('dumbbell');
  });

  it('rolling_thunder: advanced + fatigueCost 7 повышает суставы до medium, grip_support → general', () => {
    const q = armExerciseQuality('rolling_thunder') as ArmExerciseQuality;
    expect(q.sfr).toBe(3); // пик +1, пауза 2с +1, высокая усталость 7 −1
    expect(q.tier).toBe('B');
    expect(q.jointStress).toBe('medium');
    expect(q.technicalDemand).toBe('high');
    expect(q.tableTransfer).toBe('general');
  });
});
