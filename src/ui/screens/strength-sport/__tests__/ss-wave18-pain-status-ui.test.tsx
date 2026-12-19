/**
 * ss-wave18-pain-status-ui.test.tsx — волна 18 (P3): статус «Отметка сохранена»
 * в StrengthPainAdvisoryCard не должен оставаться после правки формы:
 * изменение слайдера/флага/сброса замера/0-кнопки/фиксации из null очищает
 * устаревший статус; повторное сохранение снова его показывает; ошибка квоты
 * показывает статус ошибки (не «сохранено»).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { StrengthPainAdvisoryCard } from '../StrengthPainAdvisoryCard';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';

const RED_LOG = {
  location: 'patellar',
  during010: 7,
  nextMorning010: 4,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
  morningStiffness: null,
  plyoTolerated: null,
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function statusText(container: HTMLElement): string {
  return container.querySelector('[data-ss="pain-save-status"]')?.textContent || '';
}

describe('Волна 18: P3 — saveStatus не залипает после правки/сброса формы', () => {
  it('сохранение → «Отметка сохранена»; слайдер/флаг/0-кнопка/сброс/событие из null сбрасывают статус; повторный save — снова сохранено', () => {
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_LOG));
    const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
    const saveBtn = () => screen.getByRole('button', { name: 'Сохранить отметку боли' });

    // Сохранение показывает статус.
    fireEvent.click(saveBtn());
    expect(statusText(container)).toContain('Отметка сохранена');

    // Правка слайдера → статус «сохранено» больше не актуален.
    fireEvent.change(screen.getByLabelText('Боль во время нагрузки, 0–10'), { target: { value: '5' } });
    expect(statusText(container)).not.toContain('Отметка сохранена');
    expect(statusText(container)).toBe('');

    // Повторное сохранение — снова сохранено.
    fireEvent.click(saveBtn());
    expect(statusText(container)).toContain('Отметка сохранена');

    // Флаг красного флага → статус сброшен.
    fireEvent.click(screen.getByRole('button', { name: 'Острая боль' }));
    expect(statusText(container)).not.toContain('Отметка сохранена');
    expect(statusText(container)).toBe('');

    // Повторное сохранение → «Сбросить замер» → статус сброшен, подсказка на месте.
    fireEvent.click(saveBtn());
    expect(statusText(container)).toContain('Отметка сохранена');
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли во время нагрузки' }));
    expect(statusText(container)).not.toContain('Отметка сохранена');
    expect(statusText(container)).toBe('');
    const note = container.querySelector('[data-ss="pain-reset-note"]') as HTMLElement | null;
    expect(note).toBeTruthy();
    expect(note!.textContent || '').toContain('Сброс применится к сохранённой отметке после «Сохранить отметку»');

    // Сохранение null → фиксация из «не заполнено» pointerDown'ом → статус сброшен.
    fireEvent.click(saveBtn());
    expect(statusText(container)).toContain('Отметка сохранена');
    const during = screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement;
    fireEvent.pointerDown(during);
    expect(statusText(container)).not.toContain('Отметка сохранена');
    expect(statusText(container)).toBe('');

    // Кнопка «0 — боли нет» тоже сбрасывает устаревший статус.
    fireEvent.click(saveBtn());
    expect(statusText(container)).toContain('Отметка сохранена');
    fireEvent.click(container.querySelector('[data-ss="pain-during-zero"]') as HTMLButtonElement);
    expect(statusText(container)).not.toContain('Отметка сохранена');
    expect(statusText(container)).toBe('');

    // Keydown-фиксация из null (утро) тоже сбрасывает статус.
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли на следующее утро' }));
    fireEvent.click(saveBtn());
    expect(statusText(container)).toContain('Отметка сохранена');
    fireEvent.keyDown(screen.getByLabelText('Боль на следующее утро, 0–10'), { key: 'Home' });
    expect(statusText(container)).not.toContain('Отметка сохранена');
    expect(statusText(container)).toBe('');
  });

  it('ошибка сохранения (квота): статус ошибки, не «сохранено»; событие не шлётся', () => {
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_LOG));
    const updated = vi.fn();
    window.addEventListener('he-ss-pain-updated', updated);
    const orig = localStorage.setItem;
    (localStorage as any).setItem = function patched(key: string, value: string) {
      if (key === SS_PAIN_LOG_KEY) throw new Error('quota');
      return orig.call(localStorage, key, value);
    };
    try {
      const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
      fireEvent.change(screen.getByLabelText('Боль во время нагрузки, 0–10'), { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
      const text = statusText(container);
      expect(text).toContain('Не удалось сохранить');
      expect(text).not.toContain('Отметка сохранена');
      expect(updated).not.toHaveBeenCalled();

      // Правка после ошибки убирает и статус ошибки (он относится к старой форме).
      fireEvent.click(screen.getByRole('button', { name: 'Острая боль' }));
      expect(statusText(container)).toBe('');
    } finally {
      (localStorage as any).setItem = orig;
      window.removeEventListener('he-ss-pain-updated', updated);
    }
  });
});
