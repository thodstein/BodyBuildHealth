/**
 * arm-grip-tech-consent-2026-12.test.tsx — consent-гейт персиста карточек
 * хвата (ArmGripCard) и техники (ArmTechniqueCard): без согласия seeded
 * значения не читаются и правки не пишутся; с согласием — читаются, пишутся,
 * а очищенное поле хвата не воскресает после ремаунта.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmGripCard } from '../ArmGripCard';
import { ArmTechniqueCard } from '../ArmTechniqueCard';

const GRIP_KEY = 'he_arm_grip_card_v1';
const TECH_KEY = 'he_arm_technique_card_v1';
const CONSENT_KEY = 'he_arm_consent_v1';

const rtInput = () => screen.getByPlaceholderText('60') as HTMLInputElement;
const pinchInput = () => screen.getByPlaceholderText('15') as HTMLInputElement;

const flushGripDebounce = () => {
  act(() => {
    vi.advanceTimersByTime(450);
  });
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('ArmGripCard: consent gate', () => {
  it('без согласия seeded-значения не читаются, правки не пишутся', () => {
    const seed = JSON.stringify({ rt: '60', pinch: '15', side: '30', back: '50' });
    localStorage.setItem(GRIP_KEY, seed);
    render(<ArmGripCard />);
    expect(rtInput().value).toBe('');
    expect(pinchInput().value).toBe('');
    fireEvent.change(rtInput(), { target: { value: '75' } });
    flushGripDebounce();
    expect(localStorage.getItem(GRIP_KEY)).toBe(seed);
    // без согласия карточка продолжает работать в памяти
    expect(rtInput().value).toBe('75');
  });

  it('с согласием читает, пишет все поля; очищенное поле сохраняется и не воскресает', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(GRIP_KEY, JSON.stringify({ rt: '60', pinch: '15', side: '30', back: '50' }));
    const first = render(<ArmGripCard />);
    expect(rtInput().value).toBe('60');
    expect(pinchInput().value).toBe('15');

    fireEvent.change(rtInput(), { target: { value: '65' } });
    flushGripDebounce();
    expect(JSON.parse(localStorage.getItem(GRIP_KEY) || '{}')).toEqual({
      rt: '65',
      pinch: '15',
      side: '30',
      back: '50',
    });

    fireEvent.change(rtInput(), { target: { value: '' } });
    flushGripDebounce();
    expect(JSON.parse(localStorage.getItem(GRIP_KEY) || '{}').rt).toBe('');
    first.unmount();

    render(<ArmGripCard />);
    expect(rtInput().value).toBe('');
    expect(pinchInput().value).toBe('15');
  });

  it('уход со шага до истечения debounce сохраняет последнюю правку (flush на unmount)', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const first = render(<ArmGripCard />);
    fireEvent.change(rtInput(), { target: { value: '77' } });
    first.unmount(); // без advanceTimersByTime — таймер 400 мс ещё не сработал
    expect(JSON.parse(localStorage.getItem(GRIP_KEY) || '{}').rt).toBe('77');
    render(<ArmGripCard />);
    expect(rtInput().value).toBe('77');
  });

  it('сбой хранилища не роняет карточку: значение остаётся в памяти, сохранённое не подменяется', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(GRIP_KEY, JSON.stringify({ rt: '60', pinch: '15', side: '30', back: '50' }));
    const onSaveError = vi.fn();
    const view = render(<ArmGripCard onSaveError={onSaveError} />);
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === GRIP_KEY) throw new Error('QuotaExceededError');
      return realSetItem(key, value);
    });
    try {
      fireEvent.change(rtInput(), { target: { value: '65' } });
      expect(() => flushGripDebounce()).not.toThrow();
      expect(rtInput().value).toBe('65');
      expect(JSON.parse(localStorage.getItem(GRIP_KEY) || '{}').rt).toBe('60');
      expect(onSaveError).toHaveBeenCalled();
      expect(() => view.unmount()).not.toThrow();
      expect(JSON.parse(localStorage.getItem(GRIP_KEY) || '{}').rt).toBe('60');
    } finally {
      spy.mockRestore();
    }
  });

  it('без согласия сбой записи не вызывает onSaveError (записи нет)', () => {
    const onSaveError = vi.fn();
    render(<ArmGripCard onSaveError={onSaveError} />);
    fireEvent.change(rtInput(), { target: { value: '66' } });
    flushGripDebounce();
    expect(onSaveError).not.toHaveBeenCalled();
  });

  it('отзыв согласия останавливает запись, ввод остаётся в памяти', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmGripCard />);
    fireEvent.change(rtInput(), { target: { value: '70' } });
    flushGripDebounce();
    const before = localStorage.getItem(GRIP_KEY);
    expect(JSON.parse(before || '{}').rt).toBe('70');

    localStorage.setItem(CONSENT_KEY, '0');
    fireEvent.change(rtInput(), { target: { value: '80' } });
    flushGripDebounce();
    expect(localStorage.getItem(GRIP_KEY)).toBe(before);
    expect(rtInput().value).toBe('80');
  });
});

describe('ArmTechniqueCard: consent gate', () => {
  it('без согласия seeded-значения не читаются, клики не пишутся', () => {
    const seed = JSON.stringify({ cup: true });
    localStorage.setItem(TECH_KEY, seed);
    render(<ArmTechniqueCard />);
    const cup = screen.getByRole('button', { name: 'Кисть открывается (cup)' });
    expect(cup.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(cup);
    expect(cup.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem(TECH_KEY)).toBe(seed);
  });

  it('с согласием читает, пишет и снятие чипа сохраняется после ремаунта', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(TECH_KEY, JSON.stringify({ cup: true }));
    const first = render(<ArmTechniqueCard />);
    const cup = () => screen.getByRole('button', { name: 'Кисть открывается (cup)' });
    const rising = () => screen.getByRole('button', { name: 'Пальцы уходят (rising)' });
    expect(cup().getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(rising());
    expect(JSON.parse(localStorage.getItem(TECH_KEY) || '{}')).toEqual({ cup: true, rising: true });

    fireEvent.click(cup());
    expect(JSON.parse(localStorage.getItem(TECH_KEY) || '{}')).toEqual({ cup: false, rising: true });
    first.unmount();

    render(<ArmTechniqueCard />);
    expect(cup().getAttribute('aria-pressed')).toBe('false');
    expect(rising().getAttribute('aria-pressed')).toBe('true');
  });

  it('отзыв согласия останавливает запись, клики остаются в памяти', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    render(<ArmTechniqueCard />);
    const cup = () => screen.getByRole('button', { name: 'Кисть открывается (cup)' });
    fireEvent.click(cup());
    const before = localStorage.getItem(TECH_KEY);
    expect(JSON.parse(before || '{}')).toEqual({ cup: true });

    localStorage.setItem(CONSENT_KEY, '0');
    const rising = () => screen.getByRole('button', { name: 'Пальцы уходят (rising)' });
    fireEvent.click(rising());
    expect(localStorage.getItem(TECH_KEY)).toBe(before);
    expect(rising().getAttribute('aria-pressed')).toBe('true');
  });

  it('сбой хранилища с согласием: клик не роняет карточку, onSaveError вызван, состояние в памяти', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const onSaveError = vi.fn();
    render(<ArmTechniqueCard onSaveError={onSaveError} />);
    const cup = () => screen.getByRole('button', { name: 'Кисть открывается (cup)' });
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === TECH_KEY) throw new Error('QuotaExceededError');
      return realSetItem(key, value);
    });
    try {
      fireEvent.click(cup());
      expect(cup().getAttribute('aria-pressed')).toBe('true');
      expect(onSaveError).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('конструктор: карточки сообщают о сбое сохранения тостом', () => {
  it('обе карточки получают onSaveError с честным текстом', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');
    expect(src).toMatch(
      /<ArmTechniqueCard[\s\S]*?onSaveError=\{\(\) => flash\((?:armL\()?'⚠ Не сохранено: хранилище недоступно'(?:\))?\)\}/,
    );
    expect(src).toMatch(
      /<ArmGripCard[\s\S]*?onSaveError=\{\(\) => flash\((?:armL\()?'⚠ Не сохранено: хранилище недоступно'(?:\))?\)\}/,
    );
  });
});
