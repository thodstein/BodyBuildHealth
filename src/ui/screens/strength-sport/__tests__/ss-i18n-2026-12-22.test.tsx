/**
 * ss-i18n-2026-12-22.test.tsx — F-15: каркас RU/EN для ключевых строк силового
 * планировщика ТА/стронгмена.
 *
 * Дефолт RU (общий locale-store `he_locale_v1`), переключатель RU/EN меняет
 * ключевые строки меню/шапки; все ключевые строки имеют EN-перевод (гард против
 * «полу-EN»). Глубокие легаси-блоки остаются RU-only — это остаток, не полный EN.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { getLocale, setLocale } from '../../../../data/interactions-labels';
import { SS_EN_DICT, SS_I18N_KEY_STRINGS, ssT, useSsT } from '../strength-sport-i18n';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthSportLocaleToggle } from '../StrengthSportLocaleToggle';
import { StrengthSportOutsideStep } from '../StrengthSportOutsideStep';

beforeEach(() => {
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('F-15: словарь RU/EN', () => {
  it('каждая ключевая строка меню/кнопок имеет непустой EN-перевод, отличный от RU', () => {
    expect(SS_I18N_KEY_STRINGS.length).toBeGreaterThan(20);
    for (const key of SS_I18N_KEY_STRINGS) {
      const en = SS_EN_DICT[key];
      expect(en, `нет EN-перевода для «${key}»`).toBeTruthy();
      expect(en, `EN совпадает с RU для «${key}»`).not.toBe(key);
    }
  });

  it('ssT: RU по умолчанию, EN из словаря, неизвестная строка → честный RU-fallback', () => {
    expect(ssT('ru', 'План')).toBe('План');
    expect(ssT('en', 'План')).toBe('Plan');
    expect(ssT('en', 'неизвестная строка')).toBe('неизвестная строка');
    expect(ssT('ru', 'неизвестная строка')).toBe('неизвестная строка');
  });

  it('useSsT отдаёт L(ru, en?) и реагирует на смену locale', () => {
    let api: ReturnType<typeof useSsT> | null = null;
    const Probe: React.FC = () => {
      api = useSsT();
      return <span>{api.L('План')}</span>;
    };
    const { container } = render(<Probe />);
    expect(container.textContent).toBe('План');
    expect(api!.locale).toBe('ru');
    act(() => setLocale('en'));
    expect(container.textContent).toBe('Plan');
    expect(api!.locale).toBe('en');
  });
});

describe('F-15: переключатель RU/EN меняет ключевые строки UI', () => {
  it('StrengthSportLocaleToggle: aria-pressed и переключение locale', () => {
    const { container } = render(<StrengthSportLocaleToggle />);
    const ru = container.querySelector('[data-ss="ss-locale-ru"]') as HTMLButtonElement;
    const en = container.querySelector('[data-ss="ss-locale-en"]') as HTMLButtonElement;
    expect(ru).toBeTruthy();
    expect(en).toBeTruthy();
    expect(ru.type).toBe('button');
    expect(en.type).toBe('button');
    expect(ru.getAttribute('aria-label')).toBeTruthy();
    expect(en.getAttribute('aria-label')).toBeTruthy();
    expect(ru.getAttribute('aria-pressed')).toBe('true');
    expect(en.getAttribute('aria-pressed')).toBe('false');
    expect(ru.style.minHeight).toBe('44px');
    expect(en.style.minHeight).toBe('44px');
    fireEvent.click(en);
    expect(getLocale()).toBe('en');
    expect(en.getAttribute('aria-pressed')).toBe('true');
    expect(ru.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(ru);
    expect(getLocale()).toBe('ru');
  });

  it('Constructor: EN переводит заголовок PRO и кнопки шапки, RU возвращает исходный текст', () => {
    const { container } = render(<StrengthSportConstructor />);
    expect(container.textContent).toContain('Тяжёлая атлетика — PRO');
    expect(container.textContent).toContain('Мои планы');

    const en = container.querySelector('[data-ss="ss-locale-en"]') as HTMLButtonElement;
    expect(en, 'в шапке мастера должен быть переключатель RU/EN').toBeTruthy();
    fireEvent.click(en);

    expect(getLocale()).toBe('en');
    expect(container.textContent).toContain('Olympic Weightlifting — PRO');
    expect(container.textContent).not.toContain('Тяжёлая атлетика — PRO');
    expect(container.textContent).toContain('My plans');
    expect(container.textContent).toContain('Start over');
    // Переключение режима работы переводит подписи и описание.
    expect(container.textContent).toContain('Quick');
    expect(container.textContent).toContain('Normal');

    const ru = container.querySelector('[data-ss="ss-locale-ru"]') as HTMLButtonElement;
    fireEvent.click(ru);
    expect(getLocale()).toBe('ru');
    expect(container.textContent).toContain('Тяжёлая атлетика — PRO');
    expect(container.textContent).toContain('Мои планы');
  });

  it('StrengthSportOutsideStep: EN переводит заголовок, подписи и aria-label, RU возвращает исходный текст', () => {
    const { container } = render(
      <StrengthSportOutsideStep
        outsideEnabled
        setOutsideEnabled={() => {}}
        outside={{ sessionsPerWeek: 2, avgDurationMin: 60, avgSRPE: 7 }}
        setOutside={() => {}}
        outsideMetrics={null}
        diaryLoad={null}
        acwr={null}
        navRow={null}
      />,
    );
    expect(container.textContent).toContain('Вне зала — поле / кроссфит');
    expect(container.textContent).toContain('Нагрузка вне зала');
    expect(container.textContent).toContain('Сессий / нед');
    expect(container.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe(
      'Вне зала: сессий в неделю',
    );

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Outside the gym — field / crossfit');
    expect(container.textContent).toContain('Outside-gym load');
    expect(container.textContent).toContain('Sessions / wk');
    expect(container.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe(
      'Outside the gym: sessions per week',
    );
    expect(container.textContent).not.toContain('Вне зала — поле / кроссфит');
  });
});
