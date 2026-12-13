/**
 * hub-dose-point.test.tsx — точечный помощник «Расчёт дозы»: позиционирование §0.1.
 *
 * Проверяем то, что нельзя увидеть в движках:
 *  - ААС/рецептурные не попадают в пикер БАДов и не получают «усвоенную дозу»;
 *  - единица дозы берётся из окна (D3 — МЕ, не «мг»);
 *  - кнопка «Из профиля» читает settings.personal (95 кг), а не старый дефолт 80;
 *  - кнопка «По анализам» даёт титрации и стоп по ферритину/HCT;
 *  - дисклеймер и handoff в главный калькулятор видны.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { SupportEffectiveDose } from '../SupportEffectiveDose';

const PROFILE_95_FEMALE_41 = {
  id: 'u1',
  name: 'Test',
  role: 'user',
  settings: {
    personal: { weight: 95, height: 170, age: 41, sex: 'female', bodyFat: 28 },
    training: { primaryGoal: 'cut' },
    pharma: { phase: 'course' },
  },
};

const LABS = [
  { code: 'ALT', value: 95, unit: 'U/L', date: '2026-12-01' },
  { code: 'HCT', value: 54, unit: '%', date: '2026-12-01' },
  { code: 'FERRITIN', value: 500, unit: 'ng/mL', date: '2026-12-01' },
  { code: 'VITAMIN_D', value: 17, unit: 'ng/mL', date: '2026-12-01' },
  { code: 'B12', value: 180, unit: 'pg/mL', date: '2026-12-01' },
];

function setSearch(container: HTMLElement, placeholderPart: string, value: string) {
  const input = Array.from(container.querySelectorAll('input')).find((i) =>
    (i.getAttribute('placeholder') || '').includes(placeholderPart),
  );
  expect(input, placeholderPart).toBeTruthy();
  fireEvent.change(input!, { target: { value } });
}

function openSelectByLabel(container: HTMLElement, label: string) {
  const btn = Array.from(container.querySelectorAll('button')).find((b) => (b.textContent || '').includes(label));
  expect(btn, label).toBeTruthy();
  fireEvent.click(btn!);
}

function clickOption(container: HTMLElement, text: string) {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    (b.textContent || '').trim().startsWith(text),
  );
  expect(btn, text).toBeTruthy();
  fireEvent.click(btn!);
}

describe('SupportEffectiveDose: точечный помощник', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });
  afterEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });

  it('дисклеймер и handoff присутствуют', () => {
    const { container } = render(<SupportEffectiveDose onOpenMainCalculator={() => {}} />);
    expect(container.querySelector('[data-disclaimer="1"]')).toBeTruthy();
    expect(container.textContent || '').match(/не назначение/i);
    expect(container.textContent || '').match(/поддержки/i);
  });

  it('профиль 95/female/41 читается из settings.personal, а не 80/муж/30', () => {
    try {
      localStorage.setItem('he_profile_v2', JSON.stringify(PROFILE_95_FEMALE_41));
    } catch {
      /* noop */
    }
    const { container } = render(<SupportEffectiveDose />);
    fireEvent.click(container.querySelector('[data-profile-fill="1"]')!);
    expect(container.querySelector('[data-person-source="profile"]')).toBeTruthy();
    expect(container.textContent || '').match(/95\s*кг/);
    expect(container.textContent || '').not.toMatch(/80\s*кг/);
  });

  it('дефолт профиля не превращается в старый 80 кг', () => {
    const { container } = render(<SupportEffectiveDose />);
    fireEvent.click(container.querySelector('[data-profile-fill="1"]')!);
    expect(container.textContent || '').not.toMatch(/80\s*кг/);
  });

  it('D3 оценивается в МЕ, а не в мг', () => {
    const { container } = render(<SupportEffectiveDose />);
    setSearch(container, 'Поиск БАД', 'Витамин D3');
    openSelectByLabel(container, 'Вещество (БАД)');
    clickOption(container, 'Витамин D3');
    const input = container.querySelector('[data-dose-input="1"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: '5000' } });
    const result = container.querySelector('[data-dose-result="1"]');
    expect(result?.textContent || '').toMatch(/МЕ/);
    expect(result?.textContent || '').not.toMatch(/5000\s*мг/);
  });

  it('соль ↔ элемент: цитрат магния пересчитывается в элемент', () => {
    const { container } = render(<SupportEffectiveDose />);
    setSearch(container, 'Поиск БАД', 'Магний');
    openSelectByLabel(container, 'Вещество (БАД)');
    clickOption(container, 'Магний');
    const card = container.querySelector('[data-element-salt="1"]');
    expect(card).toBeTruthy();
    expect(card?.textContent || '').toMatch(/16\.2%/);
    expect(card?.textContent || '').toMatch(/100 мг элемента/);
  });

  it('в пикере БАДов нет ААС, а ААС-карточка не считает дозу', () => {
    const { container } = render(<SupportEffectiveDose onOpenMainCalculator={() => {}} />);
    setSearch(container, 'Поиск БАД', 'Тестостерон');
    openSelectByLabel(container, 'Вещество (БАД)');
    const sheet = container.textContent || '';
    expect(sheet).not.toMatch(/Тестостерон энантат/);
  });

  it('ААС-карточка: «это не БАД» и handoff, без «Эффективной дозы»', () => {
    const { container } = render(<SupportEffectiveDose onOpenMainCalculator={() => {}} />);
    fireEvent.click(container.querySelector('[data-others-toggle="1"]')!);
    setSearch(container, 'ААС/Rx', 'Тестостерон');
    openSelectByLabel(container, 'ААС / рецептурное / пептид');
    clickOption(container, 'Тестостерон энантат');
    const card = container.querySelector('[data-other-card="1"]');
    expect(card).toBeTruthy();
    expect(card?.textContent || '').match(/не БАД/i);
    expect(card?.textContent || '').not.toMatch(/Эффективная доза/);
    expect(card?.querySelector('[data-main-calc-handoff="1"]')).toBeTruthy();
  });

  it('«По анализам» даёт титрации и стоп по ферритину/HCT', () => {
    const { container } = render(<SupportEffectiveDose labs={LABS} />);
    fireEvent.click(container.querySelector('[data-lab-fill="1"]')!);
    const panel = container.querySelector('[data-lab-panel="1"]');
    expect(panel).toBeTruthy();
    expect(panel?.textContent || '').match(/tudca: ×2/);
    expect(panel?.textContent || '').match(/не добавлять.*iron/);
  });

  it('без анализов кнопка недоступна и говорит причину', () => {
    const { container } = render(<SupportEffectiveDose />);
    const btn = container.querySelector('[data-lab-fill="1"]') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(container.textContent || '').match(/нет загруженных анализов/i);
  });
});
