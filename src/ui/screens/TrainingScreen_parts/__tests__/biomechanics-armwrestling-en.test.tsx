/**
 * biomechanics-armwrestling-en.test.tsx — вкладка «Армрестлинг» «Биомеханика-лаборатории»
 * (BiomechanicsArmwrestlingPanel) в ARM-слое i18n (RU/EN/ES):
 *  - RU-вывод остаётся прежним (строки не менялись);
 *  - EN и ES не содержат кириллицы ни в тексте, ни в aria-label/title/placeholder;
 *  - живая смена языка перерисовывает панель (подписка useArmLang).
 *
 * Ранее секция была RU-only в EN (QA итерации 18: 40 RU-слов); словари ARM-слоя
 * (`src/data/arm-i18n/*`) теперь покрывают весь контент панели и её данных.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { BiomechanicsArmwrestlingPanel } from '../BiomechanicsArmwrestlingPanel';

const CYR = /[\u0400-\u04FF]/;
const CYR_WORD = /[А-Яа-яЁё][А-Яа-яЁё-]*/g;

function cyrWords(text: string): string[] {
  return [...new Set(text.match(CYR_WORD) || [])];
}

beforeEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

describe('BiomechanicsArmwrestlingPanel — RU/EN/ES', () => {
  it('RU: прежний русский контент (без изменений)', () => {
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    const text = screen.getByTestId('biomech-armwrestling-panel').textContent || '';
    expect(text).toContain('АРМРЕСТЛИНГ · БИОМЕХАНИКА СТОЛА');
    expect(text).toContain('Векторы, рычаги и техника');
    expect(CYR.test(container.innerHTML)).toBe(true);
  });

  it('EN (глобальный локаль): ни одного кириллического символа в тексте и атрибутах', () => {
    setLocale('en');
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    const text = screen.getByTestId('biomech-armwrestling-panel').textContent || '';
    expect(text.length).toBeGreaterThan(1000);
    expect(cyrWords(text)).toEqual([]);
    expect(CYR.test(container.innerHTML)).toBe(false);
  });

  it('ES (явный язык ARM): ни одного кириллического символа в тексте и атрибутах', () => {
    setArmLang('es');
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    const text = screen.getByTestId('biomech-armwrestling-panel').textContent || '';
    expect(text.length).toBeGreaterThan(1000);
    expect(cyrWords(text)).toEqual([]);
    expect(CYR.test(container.innerHTML)).toBe(false);
  });

  it('живая смена языка RU → EN перерисовывает панель без кириллицы', () => {
    const { container } = render(<BiomechanicsArmwrestlingPanel />);
    expect(CYR.test(container.innerHTML)).toBe(true);
    act(() => setLocale('en'));
    expect(cyrWords(container.textContent || '')).toEqual([]);
    expect(CYR.test(container.innerHTML)).toBe(false);
    act(() => setLocale('ru'));
    expect(container.textContent || '').toContain('АРМРЕСТЛИНГ · БИОМЕХАНИКА СТОЛА');
  });

  it('кнопка 3D-разбора упражнения вызывает onOpen3D или training-open-tab, и EN/ES при частичном чек-листе без кириллицы', () => {
    const onOpen3D = vi.fn();
    const { unmount } = render(<BiomechanicsArmwrestlingPanel onOpen3D={onOpen3D} />);
    fireEvent.click(screen.getByTestId('armw-technique-toproll'));
    fireEvent.click(screen.getByTestId('armw-open-3d-btn'));
    expect(onOpen3D).toHaveBeenCalledWith('armwrestling_toproll');
    unmount();

    const received: unknown[] = [];
    const onTab = (e: Event) => received.push((e as CustomEvent).detail);
    window.addEventListener('training-open-tab', onTab);
    try {
      setLocale('en');
      const { container } = render(<BiomechanicsArmwrestlingPanel />);
      fireEvent.click(screen.getByTestId('armw-open-3d-btn'));
      expect(received).toContain('biomechanics_lab');
      // Частичный чек-лист (1/5) и невалидный угол — 0 кириллицы в EN и ES.
      fireEvent.click(screen.getByTestId('armw-humerus-axis-pass'));
      expect(cyrWords(container.textContent || '')).toEqual([]);
      act(() => setArmLang('es'));
      expect(cyrWords(container.textContent || '')).toEqual([]);
    } finally {
      window.removeEventListener('training-open-tab', onTab);
    }
  });
});
