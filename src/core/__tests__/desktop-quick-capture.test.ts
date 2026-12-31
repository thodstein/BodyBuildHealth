import { describe, expect, it } from 'vitest';
import { QUICK_CAPTURE_EXAMPLES, parseQuickCapture, quickCaptureKindLabel } from '../desktop-quick-capture';

describe('desktop-quick-capture — грамматика Spotlight', () => {
  it('1. вес: RU-десятичная запятая и EN-алиас, кг в диапазоне', () => {
    const ru = parseQuickCapture('вес 82,5');
    expect(ru).toMatchObject({ ok: true, kind: 'weight', payload: { kind: 'weight', kg: 82.5 } });
    const en = parseQuickCapture('weight 91.2 kg');
    expect(en).toMatchObject({ ok: true, kind: 'weight', payload: { kg: 91.2 } });
    expect(parseQuickCapture('вес 500')).toMatchObject({ ok: false, kind: 'weight', error: 'invalid' });
    expect(parseQuickCapture('вес 5')).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('2. давление: систола/диастола, опциональный пульс, диапазоны', () => {
    expect(parseQuickCapture('давление 120/80 пульс 64')).toMatchObject({
      ok: true,
      kind: 'bp',
      payload: { systolic: 120, diastolic: 80, pulse: 64 },
    });
    expect(parseQuickCapture('bp 135-85')).toMatchObject({
      ok: true,
      payload: { systolic: 135, diastolic: 85, pulse: null },
    });
    expect(parseQuickCapture('давление 400/80')).toMatchObject({ ok: false, error: 'invalid' });
    expect(parseQuickCapture('давление 120/80 пульс 900')).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('3. сон: часы с запятой/точкой и единицами', () => {
    expect(parseQuickCapture('сон 7,5')).toMatchObject({ ok: true, kind: 'sleep', payload: { hours: 7.5 } });
    expect(parseQuickCapture('sleep 6 h')).toMatchObject({ ok: true, payload: { hours: 6 } });
    expect(parseQuickCapture('сон 30')).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('4. вода: мл/л, без ключевого слова только с единицей', () => {
    expect(parseQuickCapture('вода 300')).toMatchObject({ ok: true, kind: 'water', payload: { ml: 300 } });
    expect(parseQuickCapture('0,5 л')).toMatchObject({ ok: true, payload: { ml: 500 } });
    expect(parseQuickCapture('water 250 ml')).toMatchObject({ ok: true, payload: { ml: 250 } });
    expect(parseQuickCapture('вода 99999')).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('5. приём пищи: ккал и БЖУ в любом порядке, название сохраняется', () => {
    expect(parseQuickCapture('еда 450 ккал 40 б 20 ж 55 у')).toMatchObject({
      ok: true,
      kind: 'meal',
      payload: { kcal: 450, protein: 40, fat: 20, carbs: 55, name: '' },
    });
    const named = parseQuickCapture('обед курица 520 kcal protein 45 fat 12 carbs 30');
    expect(named).toMatchObject({ ok: true, kind: 'meal', payload: { kcal: 520, protein: 45, fat: 12, carbs: 30 } });
    if (named.ok && named.payload?.kind === 'meal') expect(named.payload.name).toContain('обед');
    expect(parseQuickCapture('еда без чисел')).toMatchObject({ ok: false, kind: 'meal', error: 'invalid' });
    expect(parseQuickCapture('еда 99999 ккал')).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('6. заметка, тренировка, напоминание: свободный текст после ключевого слова', () => {
    expect(parseQuickCapture('заметка: идея для тренировки')).toMatchObject({
      ok: true,
      kind: 'note',
      payload: { text: 'идея для тренировки' },
    });
    expect(parseQuickCapture('note: buy protein')).toMatchObject({
      ok: true,
      kind: 'note',
      payload: { kind: 'note', text: 'buy protein' },
    });
    expect(parseQuickCapture('тренировка: жим лёжа 5x5')).toMatchObject({ ok: true, kind: 'workout' });
    expect(parseQuickCapture('напомнить позвонить тренеру')).toMatchObject({
      ok: true,
      kind: 'reminder',
      payload: { text: 'позвонить тренеру' },
    });
    expect(parseQuickCapture('заметка:')).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('7. пустой ввод и неизвестный формат не угадываются', () => {
    expect(parseQuickCapture('   ')).toMatchObject({ ok: false, error: 'empty' });
    expect(parseQuickCapture('просто текст без ключевого слова')).toMatchObject({
      ok: false,
      kind: 'unknown',
      error: 'unknown',
    });
    expect(parseQuickCapture('82.5')).toMatchObject({ ok: false, error: 'unknown' });
  });

  it('8. все примеры подсказки парсятся успешно (кроме неоднозначных) и подписи видов RU/EN', () => {
    for (const example of QUICK_CAPTURE_EXAMPLES) {
      const parsed = parseQuickCapture(example);
      expect(parsed.ok, `пример: ${example}`).toBe(true);
    }
    expect(quickCaptureKindLabel('weight', 'ru')).toBe('Вес');
    expect(quickCaptureKindLabel('weight', 'en')).toBe('Weight');
    expect(quickCaptureKindLabel('reminder', 'en')).toBe('Reminder');
  });
});
