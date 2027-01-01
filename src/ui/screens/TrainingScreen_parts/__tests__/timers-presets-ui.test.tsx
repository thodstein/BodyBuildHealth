/**
 * UI-тесты блока «Мои пресеты» таймера (D-08) в TimersTab:
 * сохранение текущих настроек, загрузка, удаление, звук/вибрация,
 * экспорт/импорт JSON и честные ошибки; без нативных select/checkbox.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TimersTab } from '../TimersTab';
import { TIMER_PRESETS_KEY, listTimerPresets } from '../../../../engines/studios/timer-presets.engine';

function numberInputs(container: HTMLElement): HTMLInputElement[] {
  return Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
}

describe('TimersTab — «Мои пресеты» (D-08)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
  });

  it('пустое состояние и отсутствие нативных select/checkbox в блоке пресетов', () => {
    const { container } = render(<TimersTab />);
    const block = container.querySelector('[data-presets="user"]') as HTMLElement;
    expect(block).not.toBeNull();
    expect(block.textContent).toContain('Мои пресеты');
    expect(block.textContent).toContain('Своих пресетов пока нет');
    expect(block.querySelectorAll('select, input[type="checkbox"]').length).toBe(0);
    expect(block.querySelectorAll('button').length).toBeGreaterThan(0);
    for (const btn of Array.from(block.querySelectorAll('button')) as HTMLButtonElement[]) {
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
  });

  it('сохранить текущий: имя обязательно, пресет пишется в he_timer_presets_v1', () => {
    const { container } = render(<TimersTab />);
    fireEvent.click(container.querySelector('[data-act="preset-save"]') as HTMLElement);
    expect(screen.getByRole('alert').textContent).toContain('Введите название пресета');
    expect(listTimerPresets()).toEqual([]);

    const nums = numberInputs(container);
    expect(nums).toHaveLength(3);
    fireEvent.change(nums[0], { target: { value: '45' } });
    fireEvent.change(nums[1], { target: { value: '15' } });
    fireEvent.change(nums[2], { target: { value: '4' } });
    fireEvent.change(container.querySelector('[data-preset-name-input]') as HTMLInputElement, {
      target: { value: 'Спринт-интервалы' },
    });
    fireEvent.click(container.querySelector('[data-act="preset-save"]') as HTMLElement);

    const stored = listTimerPresets();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      name: 'Спринт-интервалы',
      workSec: 45,
      restSec: 15,
      rounds: 4,
      sound: true,
      vibrate: true,
    });
    expect(stored[0].stages.map((s) => `${s.kind}:${s.durationSec}`)).toEqual(['work:45', 'rest:15']);
    expect(localStorage.getItem(TIMER_PRESETS_KEY)).toContain('Спринт-интервалы');

    const item = container.querySelector(`[data-preset-id="${stored[0].id}"]`) as HTMLElement;
    expect(item).not.toBeNull();
    expect(item.textContent).toContain('Спринт-интервалы');
    expect(item.textContent).toContain('45 с работа');
    expect(item.textContent).toContain('15 с отдых');
    expect(item.textContent).toContain('4 раунда');
    expect(item.querySelectorAll('[data-stage-kind]').length).toBeGreaterThanOrEqual(2);
    expect(item.querySelector('[data-stage-kind="work"]')?.textContent).toContain('Работа 45 с');
    expect(screen.getByRole('status').textContent).toContain('сохранён');
    // поле имени очищено после сохранения
    expect((container.querySelector('[data-preset-name-input]') as HTMLInputElement).value).toBe('');
  });

  it('загрузить пресет возвращает работу/отдых/раунды и флаги звука/вибрации', () => {
    const { container } = render(<TimersTab />);
    fireEvent.click(container.querySelector('[data-toggle="sound"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-toggle="vibrate"]') as HTMLElement);
    const soundBtn = container.querySelector('[data-toggle="sound"]') as HTMLElement;
    expect(soundBtn.getAttribute('aria-pressed')).toBe('false');
    expect(soundBtn.textContent).toContain('Звук: выкл');
    expect((container.querySelector('[data-toggle="vibrate"]') as HTMLElement).textContent).toContain('Вибрация: выкл');

    const nums = numberInputs(container);
    fireEvent.change(nums[0], { target: { value: '30' } });
    fireEvent.change(nums[1], { target: { value: '12' } });
    fireEvent.change(nums[2], { target: { value: '6' } });
    fireEvent.change(container.querySelector('[data-preset-name-input]') as HTMLInputElement, {
      target: { value: 'Без звука' },
    });
    fireEvent.click(container.querySelector('[data-act="preset-save"]') as HTMLElement);
    const saved = listTimerPresets()[0];
    expect(saved).toMatchObject({ workSec: 30, restSec: 12, rounds: 6, sound: false, vibrate: false });

    // меняем поля и включаем звук — пресет должен вернуть свои значения
    fireEvent.change(numberInputs(container)[0], { target: { value: '120' } });
    fireEvent.click(container.querySelector('[data-toggle="sound"]') as HTMLElement);
    expect((container.querySelector('[data-toggle="sound"]') as HTMLElement).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(container.querySelector('[data-act="preset-load"]') as HTMLElement);
    const after = numberInputs(container);
    expect(after[0].value).toBe('30');
    expect(after[1].value).toBe('12');
    expect(after[2].value).toBe('6');
    expect((container.querySelector('[data-toggle="sound"]') as HTMLElement).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect((container.querySelector('[data-toggle="vibrate"]') as HTMLElement).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(screen.getByRole('status').textContent).toContain('Загружен пресет «Без звука»');
  });

  it('удалить пресет убирает его из списка и хранилища', () => {
    const { container } = render(<TimersTab />);
    fireEvent.change(container.querySelector('[data-preset-name-input]') as HTMLInputElement, {
      target: { value: 'Удаляемый' },
    });
    fireEvent.click(container.querySelector('[data-act="preset-save"]') as HTMLElement);
    expect(listTimerPresets()).toHaveLength(1);
    fireEvent.click(container.querySelector('[data-act="preset-delete"]') as HTMLElement);
    expect(listTimerPresets()).toEqual([]);
    expect(container.querySelector('[data-preset-id]')).toBeNull();
    expect(container.querySelector('[data-presets="user"]')?.textContent).toContain('Своих пресетов пока нет');
  });

  it('экспорт JSON заполняет поле; импорт восстанавливает пресеты и показывает честные ошибки', () => {
    const { container } = render(<TimersTab />);
    fireEvent.change(container.querySelector('[data-preset-name-input]') as HTMLInputElement, {
      target: { value: 'Экспортный' },
    });
    fireEvent.click(container.querySelector('[data-act="preset-save"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="presets-export"]') as HTMLElement);
    const area = container.querySelector('[aria-label="JSON пресетов таймера"]') as HTMLTextAreaElement;
    expect(area.value).toContain('"format": "he_timer_presets"');
    expect(area.value).toContain('Экспортный');

    // чистим хранилище и список (как после переустановки)
    localStorage.removeItem(TIMER_PRESETS_KEY);
    fireEvent.click(container.querySelector('[data-act="preset-delete"]') as HTMLElement);
    expect(listTimerPresets()).toEqual([]);

    fireEvent.click(container.querySelector('[data-act="presets-import"]') as HTMLElement);
    expect(listTimerPresets()).toHaveLength(1);
    expect(listTimerPresets()[0].name).toBe('Экспортный');
    expect(container.querySelector('[data-preset-id]')?.textContent).toContain('Экспортный');

    // битый JSON — ошибка, список не меняется
    fireEvent.change(area, { target: { value: '{oops' } });
    fireEvent.click(container.querySelector('[data-act="presets-import"]') as HTMLElement);
    expect(screen.getByRole('alert').textContent).toContain('Некорректный JSON');
    expect(listTimerPresets()).toHaveLength(1);

    // чужой формат
    fireEvent.change(area, { target: { value: JSON.stringify({ format: 'other', version: 1, presets: [] }) } });
    fireEvent.click(container.querySelector('[data-act="presets-import"]') as HTMLElement);
    expect(screen.getByRole('alert').textContent).toContain('Чужой формат');
    expect(listTimerPresets()).toHaveLength(1);
  });
});
