import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthExerciseLibraryScreen } from '../StrengthExerciseLibraryScreen';
import { StrengthSportConstructor } from '../StrengthSportConstructor';

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null =>
  root.querySelector(sel) as T | null;

describe('StrengthExerciseLibraryScreen: библиотека 159 упражнений', () => {
  it('показывает все 159 упражнений, поиск «йок» находит yoke_walk и карточку с техникой/альтернативами', () => {
    const onBack = vi.fn();
    const { container } = render(<StrengthExerciseLibraryScreen onBack={onBack} />);
    expect(q(container, '[data-ss="exercise-library"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(159);
    expect(q(container, '[data-ss="library-status"]')?.textContent).toContain('Все упражнения: 159');
    expect(q(container, '[data-ss="library-detail-name"]')?.textContent).toBeTruthy();

    const search = q<HTMLInputElement>(container, '[data-ss="library-search"]')!;
    fireEvent.change(search, { target: { value: 'йок' } });
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(1);
    expect(q(container, '[data-ss="library-item"]')?.getAttribute('data-ex-id')).toBe('yoke_walk');
    expect(q(container, '[data-ss="library-status"]')?.textContent).toContain('Найдено: 1 из 159');
    expect(q(container, '[data-ss="library-detail-name"]')?.textContent).toContain('Йок');
    expect(q(container, '[data-ss="library-detail-steps"]')?.textContent?.length).toBeGreaterThan(10);
    expect(q(container, '[data-ss="library-detail-alts"]')?.textContent?.length).toBeGreaterThan(5);
    expect(q(container, '[data-ss="library-detail-source"]')?.textContent).toContain('Источник');

    fireEvent.click(q(container, '[data-ss="library-back"]')!);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('фильтры семейства/группы и пустой результат со сбросом', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    fireEvent.click(q(container, '[data-ss="library-family-strongman"] button')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(35);
    expect(q(container, '[data-ss="library-status"]')?.textContent).toContain('семейство: Силовые ивенты');

    fireEvent.click(q(container, '[data-ss="library-group-legs"] button')!);
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(18);

    const search = q<HTMLInputElement>(container, '[data-ss="library-search"]')!;
    fireEvent.change(search, { target: { value: 'zzzz-no-such' } });
    expect(q(container, '[data-ss="library-empty"]')).toBeTruthy();
    expect(q(container, '[data-ss="library-detail"]')).toBeNull();
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(0);

    fireEvent.click(q(container, '[data-ss="library-empty-reset"]')!);
    expect(search.value).toBe('');
    expect(container.querySelectorAll('[data-ss="library-item"]')).toHaveLength(159);
    expect(q(container, '[data-ss="library-status"]')?.textContent).toContain('Все упражнения: 159');
  });

  it('выбор упражнения из списка меняет карточку и aria-pressed', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    const target = container.querySelector<HTMLButtonElement>('[data-ss="library-item"][data-ex-id="front_squat"]')!;
    expect(target).toBeTruthy();
    fireEvent.click(target);
    expect(target.getAttribute('aria-pressed')).toBe('true');
    expect(q(container, '[data-ss="library-detail-name"]')?.textContent).toContain('Фронт');
    expect(q(container, '[data-ss="library-detail"]')?.textContent?.length).toBeGreaterThan(40);
  });

  it('APK-контракт: кнопки с маркерами — type=button/aria-label/≥44px, без select/checkbox', () => {
    const { container } = render(<StrengthExerciseLibraryScreen onBack={vi.fn()} />);
    expect(container.querySelectorAll('select')).toHaveLength(0);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    for (const b of Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ss^="library-"]'))) {
      if (b.tagName === 'BUTTON') {
        expect(b.getAttribute('type')).toBe('button');
        expect(b.getAttribute('aria-label')).toBeTruthy();
        expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      }
    }
    for (const b of Array.from(container.querySelectorAll<HTMLButtonElement>('button.kit-chiptoggle'))) {
      expect(b.getAttribute('type')).toBe('button');
      expect(b.getAttribute('aria-label')).toBeTruthy();
    }
    const search = q<HTMLInputElement>(container, '[data-ss="library-search"]')!;
    expect(search.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(search.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
  });
});

describe('StrengthSportConstructor: вход в библиотеку упражнений', () => {
  it('кнопка в шапке и карточка на home открывают библиотеку, «Назад» возвращает home', () => {
    const { container } = render(<StrengthSportConstructor />);
    expect(q(container, '[data-ss="open-library"]')).toBeTruthy();
    expect(q(container, '[data-ss="path-library"]')).toBeTruthy();
    expect(container.textContent).toContain('Библиотека упражнений');

    fireEvent.click(q(container, '[data-ss="path-library"]')!);
    expect(q(container, '[data-ss="exercise-library"]')).toBeTruthy();
    expect(q(container, '[data-ss="steps"]')).toBeNull();
    fireEvent.click(q(container, '[data-ss="library-back"]')!);
    expect(q(container, '[data-ss="steps"]')).toBeTruthy();
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();

    fireEvent.click(q(container, '[data-ss="open-library"]')!);
    expect(q(container, '[data-ss="exercise-library"]')).toBeTruthy();
    fireEvent.click(q(container, '[data-ss="library-back"]')!);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();
  });
});
