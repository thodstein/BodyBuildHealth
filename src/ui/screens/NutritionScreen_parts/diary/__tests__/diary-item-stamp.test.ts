import { FOOD_DB } from '../../../../../core/nutrition-database';
import {
  diaryFoodStateLabel,
  diarySourceLabel,
  inferDiarySource,
  isValidItemTime,
  nowTimeHHMM,
  resolveFoodState,
  stampDiaryItem,
} from '../diary-item-stamp';

describe('diary-item-stamp: время', () => {
  it('nowTimeHHMM: формат HH:MM с ведущими нулями', () => {
    expect(nowTimeHHMM(new Date(2026, 11, 19, 9, 5))).toBe('09:05');
    expect(nowTimeHHMM(new Date(2026, 11, 19, 23, 59))).toBe('23:59');
  });

  it('isValidItemTime: валидное и битое время', () => {
    expect(isValidItemTime('00:00')).toBe(true);
    expect(isValidItemTime('23:59')).toBe(true);
    expect(isValidItemTime('24:00')).toBe(false);
    expect(isValidItemTime('12:60')).toBe(false);
    expect(isValidItemTime('9:05')).toBe(false);
    expect(isValidItemTime('')).toBe(false);
    expect(isValidItemTime(1200)).toBe(false);
    expect(isValidItemTime(undefined)).toBe(false);
  });
});

describe('diary-item-stamp: состояние продукта', () => {
  const dry = FOOD_DB.find((f) => f.foodState === 'dry');
  const cooked = FOOD_DB.find((f) => f.foodState === 'cooked');

  it('явное поле записи важнее каталога', () => {
    expect(resolveFoodState({ foodState: 'raw', name: dry?.name })).toBe('raw');
  });

  it('резолв из FOOD_DB по foodId и по точному имени', () => {
    expect(dry).toBeTruthy();
    expect(resolveFoodState({ foodId: dry!.id })).toBe('dry');
    expect(resolveFoodState({ name: dry!.name })).toBe('dry');
    expect(cooked).toBeTruthy();
    expect(resolveFoodState({ name: cooked!.name.toUpperCase() })).toBe('cooked');
  });

  it('неизвестный продукт — undefined, битое поле игнорируется', () => {
    expect(resolveFoodState({ name: 'Несуществующий продукт XYZ-123' })).toBeUndefined();
    expect(resolveFoodState({ foodState: 'bogus', name: 'Несуществующий продукт XYZ-123' })).toBeUndefined();
  });

  it('подписи состояний по-русски', () => {
    expect(diaryFoodStateLabel('dry')).toBe('сухое');
    expect(diaryFoodStateLabel('cooked')).toBe('готовое');
    expect(diaryFoodStateLabel('nope')).toBeUndefined();
    expect(diaryFoodStateLabel(undefined)).toBeUndefined();
  });
});

describe('diary-item-stamp: источник', () => {
  it('приоритеты inferDiarySource', () => {
    expect(inferDiarySource({ source: 'plan' })).toBe('plan');
    expect(inferDiarySource({ barcode: '460123' })).toBe('barcode');
    expect(inferDiarySource({ confidence: 0.8 })).toBe('ocr');
    expect(inferDiarySource({ foodId: 'x' })).toBe('db');
    expect(inferDiarySource({})).toBe('manual');
    // штрихкод важнее confidence, явный source важнее всего
    expect(inferDiarySource({ source: 'vision', barcode: '1', confidence: 0.5 })).toBe('vision');
    expect(inferDiarySource({ barcode: '1', confidence: 0.5 })).toBe('barcode');
  });

  it('подписи источников; неизвестный источник не теряем', () => {
    expect(diarySourceLabel('label_photo')).toBe('🏷 этикетка');
    expect(diarySourceLabel('off')).toBe('🔢 штрихкод');
    expect(diarySourceLabel('vision')).toBe('📷 фото');
    expect(diarySourceLabel('ai_estimate')).toBe('🤖 AI-оценка');
    expect(diarySourceLabel('card_text')).toBe('🏪 карточка');
    expect(diarySourceLabel('custom')).toBe('👤 свои');
    expect(diarySourceLabel('ru_retail')).toBe('🏪 сети РФ');
    expect(diarySourceLabel('unknown-xyz')).toBe('📦 unknown-xyz');
    expect(diarySourceLabel('   ')).toBeUndefined();
    expect(diarySourceLabel(undefined)).toBeUndefined();
  });
});

describe('diary-item-stamp: stampDiaryItem', () => {
  it('ставит время «сейчас», источник и состояние', () => {
    const now = new Date(2026, 11, 19, 13, 20);
    const out = stampDiaryItem({ name: 'Рис', foodState: 'dry' }, { source: 'manual', now });
    expect(out.time).toBe('13:20');
    expect(out.source).toBe('manual');
    expect(out.foodState).toBe('dry');
  });

  it('не затирает существующие валидные время/source (копии и повторы)', () => {
    const now = new Date(2026, 11, 19, 13, 20);
    const out = stampDiaryItem({ name: 'X', time: '08:10', source: 'db' }, { now });
    expect(out.time).toBe('08:10');
    expect(out.source).toBe('db');
  });

  it('opts.time применяется, когда у записи времени нет', () => {
    const out = stampDiaryItem({ name: 'X' }, { time: '19:45', source: 'plan' });
    expect(out.time).toBe('19:45');
    expect(out.source).toBe('plan');
  });

  it('битое время записи заменяется текущим', () => {
    const out = stampDiaryItem({ name: 'X', time: '25:99' }, { now: new Date(2026, 0, 1, 7, 3) });
    expect(out.time).toBe('07:03');
  });
});
