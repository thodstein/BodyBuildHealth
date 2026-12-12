/**
 * combat-pro6-reds-meal.test.ts — PRO-6: чек-лист RED-S вместо «числа из головы»
 * и раскладка КБЖУ по приёмам (не меню продуктов).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  REDS_CHECK_ITEMS,
  REDS_CHECK_KEY,
  REDS_CHECK_SOURCE,
  REDS_CHECK_CAVEAT,
  loadRedsCheck,
  saveRedsCheck,
  redsCheckCount,
  resolveScreenInputs,
  writeScreenManual,
  clearScreenField,
  readScreenManual,
  leaScreen,
} from '../combat-measurements.engine';
import { buildMealSchedule, MEAL_SCHEDULE_NOTE } from '../combat-meal-schedule';

beforeEach(() => localStorage.clear());

const ids = () => REDS_CHECK_ITEMS.map((item) => item.id);

describe('PRO-6 RED-S: чек-лист из 8 доменов', () => {
  it('ровно 8 пунктов, id уникальны, домен у каждого свой', () => {
    expect(REDS_CHECK_ITEMS).toHaveLength(8);
    expect(new Set(ids()).size).toBe(8);
    const domains = REDS_CHECK_ITEMS.map((item) => item.domain);
    expect(new Set(domains).size).toBe(8);
    for (const item of REDS_CHECK_ITEMS) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.domain.length).toBeGreaterThan(0);
    }
  });

  it('источник и осторожная подпись не называют чек-лист баллом CAT2', () => {
    expect(REDS_CHECK_SOURCE).toContain('IOC RED-S 2018');
    expect(REDS_CHECK_SOURCE).toContain('PMID 29773536');
    expect(REDS_CHECK_SOURCE).toContain('PMID 37752002');
    expect(REDS_CHECK_CAVEAT).toContain('не диагностический балл CAT2');
    expect(REDS_CHECK_CAVEAT).toContain('делает врач');
  });

  it('save → load: отмеченные пункты сохраняются, счётчик считает только true', () => {
    const next = { [ids()[0]]: true, [ids()[2]]: true, [ids()[7]]: false };
    expect(saveRedsCheck(next)).toBe(true);
    expect(loadRedsCheck()).toEqual({ [ids()[0]]: true, [ids()[2]]: true, [ids()[7]]: false });
    expect(redsCheckCount(loadRedsCheck())).toBe(2);
  });

  it('неизвестные id и не-boolean не попадают в персист', () => {
    const saved = saveRedsCheck({
      [ids()[0]]: true,
      bogus_item: true,
      [ids()[1]]: 'true' as any,
    });
    expect(saved).toBe(true);
    const check = loadRedsCheck();
    expect(check).toEqual({ [ids()[0]]: true });
    expect('bogus_item' in check).toBe(false);
    expect(redsCheckCount(check)).toBe(1);
  });

  it('повторное сохранение перезаписывает чек-лист, а не дублирует записи', () => {
    saveRedsCheck({ [ids()[0]]: true });
    saveRedsCheck({ [ids()[1]]: true });
    const raw = JSON.parse(localStorage.getItem(REDS_CHECK_KEY) || '{}');
    expect(Object.keys(raw)).toEqual([ids()[1]]);
    expect(redsCheckCount(loadRedsCheck())).toBe(1);
  });

  it('битое хранилище и мусорные id при чтении отбрасываются', () => {
    localStorage.setItem(REDS_CHECK_KEY, '{oops');
    expect(loadRedsCheck()).toEqual({});
    localStorage.setItem(REDS_CHECK_KEY, JSON.stringify({ [ids()[0]]: true, hack: true, [ids()[1]]: 'yes' }));
    expect(loadRedsCheck()).toEqual({ [ids()[0]]: true });
  });

  it('resolveScreenInputs берёт checklist, пока нет ручного числа', () => {
    saveRedsCheck({ [ids()[0]]: true, [ids()[3]]: true });
    const r = resolveScreenInputs({ kcal: 3000, trainingKcal: 500, ffmKg: 70 }, {});
    expect(r.cat2Flags).toBe(2);
    expect(r.source.cat2Flags).toBe('checklist');
  });

  it('пустой чек-лист — это честный 0 из чек-листа, а не «нет данных»', () => {
    const r = resolveScreenInputs({ kcal: 3000, trainingKcal: 500, ffmKg: 70 }, {});
    expect(r.cat2Flags).toBe(0);
    expect(r.source.cat2Flags).toBe('checklist');
  });

  it('ручное число пунктов RED-S приоритетнее чек-листа, очистка возвращает чек-лист', () => {
    saveRedsCheck({ [ids()[0]]: true, [ids()[1]]: true });
    writeScreenManual({ cat2Flags: 1 });
    const manual = resolveScreenInputs({ kcal: 3000, trainingKcal: 500, ffmKg: 70 }, { cat2Flags: 1 });
    expect(manual.cat2Flags).toBe(1);
    expect(manual.source.cat2Flags).toBe('manual');

    const cleared = clearScreenField('cat2Flags');
    const after = resolveScreenInputs({ kcal: 3000, trainingKcal: 500, ffmKg: 70 }, cleared);
    expect(after.cat2Flags).toBe(2);
    expect(after.source.cat2Flags).toBe('checklist');
  });

  it('leaScreen не называет скрининг «CAT2-опросником», а говорит про пункты RED-S', () => {
    const r = leaScreen({ kcal: 3000, trainingKcal: 500, ffmKg: 70, cat2Flags: 5 });
    expect(r.level).toBe('cat2');
    expect(r.reason).toContain('Отмечено 5 пунктов скрининга RED-S');
    expect(r.reason).toContain('не балл CAT2');
    expect(r.reason).not.toContain('CAT2-опросник');
  });

  it('легаси-ручное число без ключа чек-листа остаётся manual и не теряется', () => {
    // старого пользователя не переселяем: ключа REDS_CHECK_KEY ещё нет
    expect(localStorage.getItem(REDS_CHECK_KEY)).toBeNull();
    writeScreenManual({ cat2Flags: 3 });
    const r = resolveScreenInputs({ kcal: 3000, trainingKcal: 500, ffmKg: 70 }, readScreenManual());
    expect(r.cat2Flags).toBe(3);
    expect(r.source.cat2Flags).toBe('manual');
    expect(readScreenManual().cat2Flags).toBe(3);
  });
});

describe('PRO-6 раскладка КБЖУ по приёмам', () => {
  type MacroKey = 'kcal' | 'proteinG' | 'carbsG' | 'fatG';
  const sum = (slots: { kcal: number; proteinG: number; carbsG: number; fatG: number }[], key: MacroKey) =>
    slots.reduce((acc, slot) => acc + slot[key], 0);

  it('4 приёма: суммы сходятся с днём, времена канонические', () => {
    const schedule = buildMealSchedule({ kcal: 3000, proteinG: 180, carbsG: 375, fatG: 80 });
    expect(schedule).not.toBeNull();
    const slots = schedule!.slots;
    expect(slots).toHaveLength(4);
    expect(slots.map((slot) => slot.time)).toEqual(['08:00', '13:00', '16:30', '20:00']);
    expect(sum(slots, 'kcal')).toBe(3000);
    expect(sum(slots, 'proteinG')).toBe(180);
    expect(sum(slots, 'carbsG')).toBe(375);
    expect(sum(slots, 'fatG')).toBe(80);
    expect(schedule!.kcal).toBe(3000);
    expect(schedule!.note).toBe(MEAL_SCHEDULE_NOTE);
    expect(schedule!.note).toContain('не меню продуктов');
  });

  it('5 приёмов добавляет послетренировочный до ужина, суммы не меняются', () => {
    const schedule = buildMealSchedule({ kcal: 2500, proteinG: 170, carbsG: 300, fatG: 70, meals: 5 });
    expect(schedule).not.toBeNull();
    const slots = schedule!.slots;
    expect(slots).toHaveLength(5);
    expect(slots.map((slot) => slot.time)).toEqual(['08:00', '13:00', '16:30', '18:30', '20:00']);
    expect(slots.some((slot) => slot.title === 'Послетренировочный')).toBe(true);
    expect(sum(slots, 'kcal')).toBe(2500);
    expect(sum(slots, 'proteinG')).toBe(170);
    expect(sum(slots, 'carbsG')).toBe(300);
    expect(sum(slots, 'fatG')).toBe(70);
  });

  it('остаток уходит в первый приём, чтобы сумма не теряла граммы', () => {
    const schedule = buildMealSchedule({ kcal: 3001, proteinG: 181, carbsG: 375, fatG: 80 });
    const slots = schedule!.slots;
    expect(slots[0].kcal).toBe(751);
    expect(slots.slice(1).every((slot) => slot.kcal === 750)).toBe(true);
    expect(sum(slots, 'kcal')).toBe(3001);
  });

  it('null, если хотя бы один макрос не конечен или ≤0', () => {
    expect(buildMealSchedule({ kcal: 0, proteinG: 180, carbsG: 375, fatG: 80 })).toBeNull();
    expect(buildMealSchedule({ kcal: null, proteinG: 180, carbsG: 375, fatG: 80 })).toBeNull();
    expect(buildMealSchedule({ kcal: 3000, proteinG: NaN, carbsG: 375, fatG: 80 })).toBeNull();
    expect(buildMealSchedule({ kcal: 3000, proteinG: 180, carbsG: -1, fatG: 80 })).toBeNull();
    expect(buildMealSchedule({ kcal: 3000, proteinG: 180, carbsG: 375, fatG: Infinity })).toBeNull();
  });
});
