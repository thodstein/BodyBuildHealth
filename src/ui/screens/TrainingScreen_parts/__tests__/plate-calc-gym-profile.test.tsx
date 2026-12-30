/**
 * plate-calc-gym-profile.test.tsx — X-09: калькулятор блинов читает активный профиль зала
 * (gym-profile.engine): гриф, набор блинов, шаг штанги; смена зала в GymProfileSheet и по
 * storage-событию пересчитывает раскладку; битое/пустое хранилище → дефолтный «Зал».
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PlateCalcTab } from '../PlateCalcTab';
import { GYM_ACTIVE_PROFILE_KEY, GYM_PROFILES_KEY } from '../../../../engines/gym-profile.engine';

const CUSTOM_PROFILE = {
  id: 'my',
  name: 'Мой зал',
  barWeightKg: 15,
  platesKg: [20, 10, 5],
  dumbbellStepKg: 4,
  machineStepKg: 8,
  equipment: ['barbell', 'dumbbells'],
};

function activeLine(container: HTMLElement): string {
  return (container.querySelector('[data-gym="active-line"]')?.textContent || '').replace(/\s+/g, ' ').trim();
}

function selectTrigger(label: string): HTMLElement {
  const trigger = Array.from(document.querySelectorAll('button.pl-popupselect')).find((b) =>
    (b.textContent || '').trim().startsWith(label),
  );
  if (!trigger) throw new Error(`нет селекта «${label}»`);
  return trigger as HTMLElement;
}

function chooseSelect(label: string, option: string | RegExp) {
  fireEvent.click(selectTrigger(label));
  const overlay = document.querySelector('.pl-popupoverlay');
  if (!overlay) throw new Error(`попап «${label}» не открылся`);
  const opt = Array.from(overlay.querySelectorAll('button')).find((b) => {
    const text = (b.textContent || '').trim();
    return typeof option === 'string' ? text.startsWith(option) : option.test(text);
  });
  if (!opt) throw new Error(`в селекте «${label}» нет варианта «${option}»`);
  fireEvent.click(opt);
}

function popupNumButton(label: string): HTMLElement {
  const btn = Array.from(document.querySelectorAll('button.pl-popupnum')).find((b) =>
    (b.textContent || '').trim().startsWith(label),
  );
  if (!btn) throw new Error(`нет поля «${label}»`);
  return btn as HTMLElement;
}

function clickButton(text: string) {
  const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === text);
  if (!btn) throw new Error(`нет кнопки «${text}»`);
  fireEvent.click(btn);
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('PlateCalcTab — активный профиль зала (X-09)', () => {
  it('по умолчанию: строка активного зала и стандартные блины 25 + 15 на 100 кг', () => {
    const { container } = render(<PlateCalcTab />);

    expect(activeLine(container)).toBe('Расчёт по активному залу: Зал · гриф 20 кг · шаг 2.5 кг');
    expect(container.textContent).toContain('Блин 25 кг');
    expect(container.textContent).toContain('Блин 15 кг');
  });

  it('кастомный активный зал: гриф/блины/шаг из профиля меняют раскладку и формулу', () => {
    localStorage.setItem(GYM_PROFILES_KEY, JSON.stringify([CUSTOM_PROFILE]));
    localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'my');
    const { container } = render(<PlateCalcTab />);

    expect(activeLine(container)).toBe('Расчёт по активному залу: Мой зал · гриф 15 кг · шаг 10 кг');
    // Цель 100 кг, гриф 15 кг, блины [20, 10, 5]: (100−15)/2 = 42.5 → 20 + 20 = 40 на сторону.
    expect(container.textContent).toContain('100 кг = гриф 15 кг + 42.5 кг/сторона');
    expect(container.textContent).toContain('Блин 20 кг');
    expect(container.textContent).not.toContain('Блин 25 кг');

    // Шаг округления профиля (barbellStepKg = 2 × минимальный блин 5 кг = 10) в поле рабочего веса.
    fireEvent.click(popupNumButton('Рабочий вес (кг)'));
    const input = document.querySelector('.pl-popupoverlay input[type="number"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.getAttribute('step')).toBe('10');
  });

  it('дефолтный зал в имперских единицах: шаг 5 фн (2×2.5 фн), а не 5.5 фн', () => {
    const { container } = render(<PlateCalcTab />);
    chooseSelect('Система единиц', 'Имперские (фн)');

    expect(activeLine(container)).toBe('Расчёт по активному залу: Зал · гриф 20 кг · шаг 5 фн (2.5 кг)');
    fireEvent.click(popupNumButton('Рабочий вес (фн)'));
    const input = document.querySelector('.pl-popupoverlay input[type="number"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.getAttribute('step')).toBe('5');
    expect(input!.getAttribute('step')).not.toBe('5.5');
  });

  it('смена зала через GymProfileSheet пересчитывает блины без перемонтирования', () => {
    const { container } = render(<PlateCalcTab />);
    expect(container.textContent).toContain('Блин 25 кг');

    fireEvent.click(container.querySelector('[data-gym="open-profile"]') as HTMLElement);
    const dialog = screen.getByRole('dialog', { name: 'Профиль зала' });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Дом' }));

    expect(activeLine(container)).toBe('Расчёт по активному залу: Дом · гриф 20 кг · шаг 2.5 кг');
    // Дом: блины [20, 10, 5, 2.5, 1.25] → 100 кг = гриф 20 + 20 + 20 на сторону.
    expect(container.textContent).toContain('Блин 20 кг');
    expect(container.textContent).not.toContain('Блин 25 кг');
    expect(localStorage.getItem(GYM_ACTIVE_PROFILE_KEY)).toBe('home');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));
    expect(screen.queryByRole('dialog', { name: 'Профиль зала' })).toBeNull();
  });

  it('storage-событие (смена зала в другом окне) обновляет активный зал и блины', () => {
    const { container } = render(<PlateCalcTab />);
    expect(activeLine(container)).toContain('Зал');

    act(() => {
      localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'home');
      window.dispatchEvent(new StorageEvent('storage', { key: GYM_ACTIVE_PROFILE_KEY }));
    });
    expect(activeLine(container)).toBe('Расчёт по активному залу: Дом · гриф 20 кг · шаг 2.5 кг');
    expect(container.textContent).toContain('Блин 20 кг');

    act(() => {
      localStorage.setItem(GYM_PROFILES_KEY, JSON.stringify([CUSTOM_PROFILE]));
      localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'my');
      window.dispatchEvent(new StorageEvent('storage', { key: GYM_PROFILES_KEY }));
    });
    expect(activeLine(container)).toBe('Расчёт по активному залу: Мой зал · гриф 15 кг · шаг 10 кг');
  });

  it('битое хранилище профилей → дефолтный «Зал» (20 кг / стандартные блины)', () => {
    localStorage.setItem(GYM_PROFILES_KEY, 'not-json{{{');
    localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'nope');
    const { container } = render(<PlateCalcTab />);

    expect(activeLine(container)).toBe('Расчёт по активному залу: Зал · гриф 20 кг · шаг 2.5 кг');
    expect(container.textContent).toContain('Блин 25 кг');
    expect(container.textContent).toContain('Блин 15 кг');
  });

  it('пустой список профилей в хранилище → дефолтный «Зал»', () => {
    localStorage.setItem(GYM_PROFILES_KEY, '[]');
    const { container } = render(<PlateCalcTab />);
    expect(activeLine(container)).toBe('Расчёт по активному залу: Зал · гриф 20 кг · шаг 2.5 кг');
  });

  it('кастомный профиль в имперских единицах: блины конвертируются кг → lb', () => {
    localStorage.setItem(GYM_PROFILES_KEY, JSON.stringify([CUSTOM_PROFILE]));
    localStorage.setItem(GYM_ACTIVE_PROFILE_KEY, 'my');
    const { container } = render(<PlateCalcTab />);

    chooseSelect('Система единиц', 'Имперские (фн)');
    expect(activeLine(container)).toBe('Расчёт по активному залу: Мой зал · гриф 15 кг · шаг 22 фн (10 кг)');
    fireEvent.click(popupNumButton('Рабочий вес (фн)'));
    const input = document.querySelector('.pl-popupoverlay input[type="number"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.getAttribute('step')).toBe('22');
    const cancel = Array.from(document.querySelectorAll('.pl-popupoverlay button')).find(
      (b) => (b.textContent || '').trim() === 'Отмена',
    );
    if (cancel) fireEvent.click(cancel);

    clickButton('⇄ Обратный режим: что на штанге?');
    const chips = Array.from(container.querySelectorAll('button')).map((b) => (b.textContent || '').trim());
    expect(chips).toContain('44.1');
    expect(chips).toContain('22');
    expect(chips).toContain('11');
    expect(chips).not.toContain('45');
  });
});
