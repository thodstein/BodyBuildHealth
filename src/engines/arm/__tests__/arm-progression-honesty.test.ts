/**
 * arm-progression-honesty.test.ts — честность workMax (аудит 2026-11).
 *
 * `armWorkMaxFor` раньше возвращал `workMax.default || 50`: любой план без
 * явного максимума мышцы получал 50 кг на каждой мышце, включая массу тела,
 * резину и изометрию. Теперь отсутствие данных — это 0 («нет данных»), а
 * `default` из карты не подставляется. Точный ключ мышцы приоритетнее алиаса
 * (`wrist` для кисти, `grip` для хвата), регистр и разделители в имени мышцы
 * алиас не ломают.
 */
import { describe, expect, it } from 'vitest';
import { armWorkMaxFor } from '../arm-progression.engine';

describe('armWorkMaxFor: нет данных — ноль, а не выдуманные 50 кг', () => {
  it('пустая карта → 0', () => {
    expect(armWorkMaxFor('wrist_flexors', {})).toBe(0);
    expect(armWorkMaxFor('brachialis', {})).toBe(0);
    expect(armWorkMaxFor('', {})).toBe(0);
  });

  it('workMax.default больше не становится максимумом каждой мышцы', () => {
    expect(armWorkMaxFor('wrist_flexors', { default: 80 })).toBe(0);
    expect(armWorkMaxFor('brachialis', { default: 80 })).toBe(0);
    expect(armWorkMaxFor('grip_support', { default: 80 })).toBe(0);
  });

  it('точный ключ мышцы возвращается как есть', () => {
    expect(armWorkMaxFor('wrist_flexors', { wrist_flexors: 50 })).toBe(50);
    expect(armWorkMaxFor('grip_support', { grip_support: 70 })).toBe(70);
  });

  it('алиас wrist работает для кисти, grip — для хвата', () => {
    expect(armWorkMaxFor('wrist_flexors', { wrist: 40 })).toBe(40);
    expect(armWorkMaxFor('wrist_extensors', { wrist: 40 })).toBe(40);
    expect(armWorkMaxFor('grip_support', { grip: 60 })).toBe(60);
    expect(armWorkMaxFor('grip_pinch', { grip: 60 })).toBe(60);
  });

  it('алиас не протекает на мышцы вне своей группы', () => {
    expect(armWorkMaxFor('brachialis', { wrist: 40, grip: 60 })).toBe(0);
    expect(armWorkMaxFor('biceps_long', { wrist: 40, grip: 60 })).toBe(0);
  });

  it('точный ключ приоритетнее алиаса', () => {
    expect(armWorkMaxFor('wrist_flexors', { wrist: 40, wrist_flexors: 50 })).toBe(50);
    expect(armWorkMaxFor('grip_support', { grip: 60, grip_support: 70 })).toBe(70);
  });

  it('регистр и разделители в имени мышцы не ломают сопоставление', () => {
    expect(armWorkMaxFor('Wrist_Flexors', { wrist_flexors: 50 })).toBe(50);
    expect(armWorkMaxFor('GRIP_SUPPORT', { grip: 60 })).toBe(60);
    // Пробел/дефис вместо подчёркивания — тот же алиас (билдер и UI пишут по-разному).
    expect(armWorkMaxFor('wrist flexors', { wrist: 40 })).toBe(40);
    expect(armWorkMaxFor('grip-support', { grip: 60 })).toBe(60);
    expect(armWorkMaxFor('Grip Support', { grip: 60 })).toBe(60);
  });
});
