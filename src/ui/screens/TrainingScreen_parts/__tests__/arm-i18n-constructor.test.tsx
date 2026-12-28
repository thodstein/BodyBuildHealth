/**
 * arm-i18n-constructor.test.tsx — RU/EN/ES-локализация экрана ArmAutoConstructor.
 *
 * Проверяет: EN/ES-рендер конструктора без кириллицы, ключевые заголовки/кнопки
 * на EN/ES, реактивную смену языка ARM (setArmLang / ArmLangToggle) без
 * перемонтирования, следование глобальному локалю (setLocale) и сохранность
 * исходного RU-вывода.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { getLocale, setLocale } from '../../../../data/interactions-labels';

// Контролируемые данные селектора (без кириллицы) — экран не зависит от
// незаполненных eng-партиций словаря в этом тесте.
vi.mock('../../../../engines/arm/arm-selector.engine', () => {
  const pattern = {
    id: 'test_split_4',
    name: 'Arm 4x/week — Table + Grip',
    description: 'Balanced test split.',
    sessionsPerRotation: 4,
    rotationDays: 7,
    level: ['intermediate'],
    direction: 'both',
    schedule: [
      { kind: 'workout', character: 'heavy', sessionTag: 'TableHeavy' },
      { kind: 'rest', character: null },
      { kind: 'workout', character: 'pump', sessionTag: 'Support' },
      { kind: 'rest', character: null },
    ],
  };
  const ranked = [
    {
      pattern,
      score: 88,
      rationale: ['Balanced test rationale'],
      warnings: [],
    },
  ];
  return {
    rankArmSplits: () => ranked,
    armSplitReport: () => ({ lines: ['Test report'] }),
  };
});

import { ArmAutoConstructor } from '../ArmAutoConstructor';

const CYR = /[\u0400-\u04FF]/;

beforeEach(() => {
  localStorage.clear();
  clearArmLang();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
  vi.clearAllTimers();
});

describe('ArmAutoConstructor: RU/EN/ES локализация', () => {
  it('RU: исходные заголовки и кнопки без изменений', () => {
    render(<ArmAutoConstructor />);
    expect(screen.getByText('🤝 Арм-конструктор')).toBeTruthy();
    expect(screen.getByRole('button', { name: '1 Параметры' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '5 План' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Далее: Атлет →' })).toBeTruthy();
    expect(screen.getByText('Техника (стол)')).toBeTruthy();
  });

  it('EN: нет кириллицы в textContent, заголовки/кнопки на английском', async () => {
    setArmLang('en');
    const { container } = render(<ArmAutoConstructor />);
    await waitFor(() => {
      expect(screen.getByText('🤝 Arm constructor')).toBeTruthy();
      expect(screen.getByRole('button', { name: '1 Parameters' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '5 Plan' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Next: Athlete →' })).toBeTruthy();
      expect(screen.getByText('Technique (table)')).toBeTruthy();
    });
    expect(CYR.test(container.textContent || '')).toBe(false);
  }, 30000);

  it('ES: нет кириллицы в textContent, заголовки/кнопки на испанском', async () => {
    setArmLang('es');
    const { container } = render(<ArmAutoConstructor />);
    await waitFor(() => {
      expect(screen.getByText('🤝 Constructor de pulso')).toBeTruthy();
      expect(screen.getByRole('button', { name: '1 Parámetros' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '5 Plan' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Siguiente: Atleta →' })).toBeTruthy();
      expect(screen.getByText('Técnica (mesa)')).toBeTruthy();
    });
    expect(CYR.test(container.textContent || '')).toBe(false);
  }, 30000);

  it('реактивная смена языка через setArmLang без перемонтирования', async () => {
    const { container } = render(<ArmAutoConstructor />);
    const rootBefore = container.querySelector('.train-arm');
    expect(rootBefore).toBeTruthy();
    expect(screen.getByText('🤝 Арм-конструктор')).toBeTruthy();

    act(() => setArmLang('en'));
    await waitFor(() => expect(screen.getByText('🤝 Arm constructor')).toBeTruthy());
    expect(container.querySelector('.train-arm')).toBe(rootBefore);
    expect(CYR.test(container.textContent || '')).toBe(false);

    act(() => setArmLang('es'));
    await waitFor(() => expect(screen.getByText('🤝 Constructor de pulso')).toBeTruthy());
    expect(container.querySelector('.train-arm')).toBe(rootBefore);
    expect(CYR.test(container.textContent || '')).toBe(false);

    act(() => setArmLang('ru'));
    await waitFor(() => expect(screen.getByText('🤝 Арм-конструктор')).toBeTruthy());
    expect(screen.getByRole('button', { name: '1 Параметры' })).toBeTruthy();
  }, 30000);

  it('переключение через ArmLangToggle меняет язык экрана', async () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(container.querySelector('[data-arm="arm-lang-en"]')!);
    await waitFor(() => expect(screen.getByText('🤝 Arm constructor')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Next: Athlete →' })).toBeTruthy();
    expect(CYR.test(container.textContent || '')).toBe(false);

    fireEvent.click(container.querySelector('[data-arm="arm-lang-es"]')!);
    await waitFor(() => expect(screen.getByText('🤝 Constructor de pulso')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Siguiente: Atleta →' })).toBeTruthy();
    expect(CYR.test(container.textContent || '')).toBe(false);
  }, 30000);

  it('глобальный setLocale("en") без ARM-переопределения даёт EN, setLocale("ru") — RU', async () => {
    setLocale('en');
    expect(getLocale()).toBe('en');
    const first = render(<ArmAutoConstructor />);
    await waitFor(() => expect(screen.getByText('🤝 Arm constructor')).toBeTruthy());
    expect(screen.getByRole('button', { name: '1 Parameters' })).toBeTruthy();
    expect(CYR.test(first.container.textContent || '')).toBe(false);
    first.unmount();

    setLocale('ru');
    expect(getLocale()).toBe('ru');
    render(<ArmAutoConstructor />);
    expect(screen.getByText('🤝 Арм-конструктор')).toBeTruthy();
    expect(screen.getByRole('button', { name: '1 Параметры' })).toBeTruthy();
  }, 30000);
});
