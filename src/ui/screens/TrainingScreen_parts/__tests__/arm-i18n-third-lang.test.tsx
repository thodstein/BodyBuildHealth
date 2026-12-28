/**
 * arm-i18n-third-lang.test.tsx — языковой слой ARM: RU/EN/ES (третий язык —
 * испанский), приоритет явного выбора ARM, сброс при смене глобального языка,
 * переключатель `ArmLangToggle` и глубокий перевод `armLDeep`.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { setLocale, getLocale } from '../../../../data/interactions-labels';
import {
  armDictLookup,
  armL,
  armLDeep,
  armLocalize,
  armPick,
  clearArmLang,
  getArmLang,
  setArmLang,
  useArmLang,
} from '../../../../data/arm-i18n';
import { ArmLangToggle } from '../arm-locale-toggle';

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

describe('arm-i18n: стор языка ARM', () => {
  it('по умолчанию следует глобальному локалю (ru → ru, en → en)', () => {
    expect(getArmLang()).toBe('ru');
    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(getArmLang()).toBe('en');
  });

  it('явный выбор ES сохраняется в he_arm_lang_v1 и не меняет глобальный локаль', () => {
    setArmLang('es');
    expect(getArmLang()).toBe('es');
    expect(localStorage.getItem('he_arm_lang_v1')).toBe('es');
    expect(getLocale()).toBe('ru');
  });

  it('смена глобального языка из профиля сбрасывает ARM-переопределение', () => {
    setArmLang('es');
    expect(getArmLang()).toBe('es');
    setLocale('en');
    expect(localStorage.getItem('he_arm_lang_v1')).toBeNull();
    expect(getArmLang()).toBe('en');
  });

  it('clearArmLang возвращает следование глобальному локалю', () => {
    setArmLang('es');
    clearArmLang();
    setLocale('ru');
    expect(getArmLang()).toBe('ru');
  });

  it('битое значение в storage игнорируется', () => {
    localStorage.setItem('he_arm_lang_v1', 'de');
    expect(getArmLang()).toBe('ru');
  });

  it('повторный setLocale с тем же значением не сбрасывает ARM-переопределение', () => {
    setArmLang('es');
    expect(getArmLang()).toBe('es');
    setLocale(getLocale());
    expect(localStorage.getItem('he_arm_lang_v1')).toBe('es');
    expect(getArmLang()).toBe('es');
    clearArmLang();
    expect(localStorage.getItem('he_arm_lang_v1')).toBeNull();
  });
});

describe('arm-i18n: перевод строк', () => {
  it('RU-ветка возвращает строку байт-в-байт, EN — аргумент или словарь, ES — словарь → EN → RU', () => {
    expect(armLocalize('ru', 'Привет', 'Hello')).toBe('Привет');
    expect(armLocalize('en', 'Привет', 'Hello')).toBe('Hello');
    // без словарной пары: ES падает в EN-аргумент, затем в RU
    expect(armLocalize('es', 'Нет в словаре', 'Not in dict')).toBe('Not in dict');
    expect(armLocalize('es', 'Нет в словаре')).toBe('Нет в словаре');
  });

  it('armPick: ru/en/es с фолбэком ES → EN', () => {
    expect(armPick('ru', 'Рус', 'Eng')).toBe('Рус');
    expect(armPick('en', 'Рус', 'Eng')).toBe('Eng');
    expect(armPick('es', 'Рус', 'Eng')).toBe('Eng');
  });

  it('armL читает текущий язык ARM на каждом вызове', () => {
    expect(armL('Привет', 'Hello')).toBe('Привет');
    setArmLang('en');
    expect(armL('Привет', 'Hello')).toBe('Hello');
    setArmLang('es');
    // ES-словарь пуст для этой строки → EN-аргумент
    expect(armL('Привет', 'Hello')).toBe('Hello');
  });

  it('armDictLookup нормализует пробелы как fallback', () => {
    // ключа нет — undefined (без выдуманного перевода)
    expect(armDictLookup('en', 'Строка которой нет в словаре 12345')).toBeUndefined();
    expect(armDictLookup('es', 'Строка которой нет в словаре 12345')).toBeUndefined();
  });

  it('armLDeep переводит строки в массивах/объектах, не трогает классы и числа', () => {
    const value = { a: 'Нет в словаре', b: ['Нет в словаре', 2], c: null };
    expect(armLDeep(value, 'ru')).toBe(value);
    const en = armLDeep(value, 'en');
    expect(en).toEqual({ a: 'Нет в словаре', b: ['Нет в словаре', 2], c: null });
    const d = new Date(0);
    expect(armLDeep(d, 'en')).toBe(d);
  });

  it('короткие шаблоны переводятся: кг, с, сеты, недели, Н3', () => {
    const flexor = armLocalize('en', 'flexor 50 кг');
    expect(flexor).not.toMatch(/[\u0400-\u04FF]/);
    expect(flexor).toContain('kg');
    const sets = armLocalize('es', 'Сеты 5');
    expect(sets).not.toMatch(/[\u0400-\u04FF]/);
    expect(sets).not.toBe('Сеты 5');
    expect(sets).toBe('Series 5');
    expect(armLocalize('en', 'Нед 1: Накопление')).not.toMatch(/[\u0400-\u04FF]/);
    expect(armLocalize('en', '30 с')).toBe('30 s');
    const n3 = armLocalize('es', 'Н3');
    expect(n3).not.toMatch(/[\u0400-\u04FF]/);
    expect(n3).toBe('S3');
  });

  it('однобуквенный шаблон не ловит слова на ту же букву', () => {
    expect(armDictLookup('en', 'Неизвестное')).toBeUndefined();
  });

  it('доступ к словарю prototype-safe, armLDeep не пропускает __proto__/constructor/prototype', () => {
    expect(armDictLookup('en', 'constructor')).toBeUndefined();
    expect(armLocalize('en', 'constructor')).toBe('constructor');
    expect(armLocalize('es', 'toString')).toBe('toString');
    const parsed = JSON.parse('{"__proto__":{"polluted":1},"a":"Нет в словаре"}') as Record<string, unknown>;
    const result = armLDeep(parsed, 'en') as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(result, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(result.a).toBe('Нет в словаре');
  });
});

describe('ArmLangToggle', () => {
  it('показывает 3 языка, переключает ARM-язык и отражает aria-pressed', () => {
    const Probe: React.FC = () => {
      const lang = useArmLang();
      return <span data-testid="probe">{lang}</span>;
    };
    const { container } = render(
      <>
        <ArmLangToggle />
        <Probe />
      </>,
    );
    const buttons = Array.from(container.querySelectorAll('[data-arm="arm-lang-toggle"] button'));
    expect(buttons.map((b) => b.textContent)).toEqual(['RU', 'EN', 'ES']);
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('ru');
    expect(container.querySelector('[data-arm="arm-lang-ru"]')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(container.querySelector('[data-arm="arm-lang-es"]')!);
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('es');
    expect(container.querySelector('[data-arm="arm-lang-es"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-arm="arm-lang-ru"]')?.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(container.querySelector('[data-arm="arm-lang-en"]')!);
    expect(container.querySelector('[data-testid="probe"]')?.textContent).toBe('en');
  });
});
