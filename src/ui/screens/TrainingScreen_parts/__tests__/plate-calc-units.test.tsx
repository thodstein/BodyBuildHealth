/**
 * plate-calc-units.test.tsx — E7: единицы внутри PlateCalcTab.
 *
 * Канонические значения на границе с плеером/хабом — килограммы
 * (initialWeight, exerciseOptions[].weight, аргумент onApply). Внутри таба
 * пользователь может переключиться на имперские (фн): описание упражнения,
 * «Вес из плана» и расчёт идут в фн, а onApply обязан вернуть кг.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import { PlateCalcTab } from '../PlateCalcTab';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function selectTrigger(label: string): HTMLElement {
  const trigger = Array.from(document.querySelectorAll('button.pl-popupselect')).find((b) =>
    (b.textContent || '').trim().startsWith(label),
  );
  if (!trigger) throw new Error(`нет селекта «${label}»`);
  return trigger as HTMLElement;
}

function openOverlay(label: string): HTMLElement {
  fireEvent.click(selectTrigger(label));
  const overlay = document.querySelector('.pl-popupoverlay');
  if (!overlay) throw new Error(`попап «${label}» не открылся`);
  return overlay as HTMLElement;
}

function chooseSelect(label: string, option: string | RegExp) {
  const overlay = openOverlay(label);
  const opt = Array.from(overlay.querySelectorAll('button')).find((b) => {
    const text = (b.textContent || '').trim();
    return typeof option === 'string' ? text.startsWith(option) : option.test(text);
  });
  if (!opt) throw new Error(`в селекте «${label}» нет варианта «${option}»`);
  fireEvent.click(opt);
}

function closeOverlay() {
  const overlay = document.querySelector('.pl-popupoverlay');
  if (!overlay) return;
  const btn = Array.from(overlay.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Закрыть');
  if (btn) fireEvent.click(btn);
}

function popupNumButton(label: string): HTMLElement {
  const btn = Array.from(document.querySelectorAll('button.pl-popupnum')).find((b) =>
    (b.textContent || '').trim().startsWith(label),
  );
  if (!btn) throw new Error(`нет поля «${label}»`);
  return btn as HTMLElement;
}

function popupNumValue(label: string): string {
  return (popupNumButton(label).children[1]?.textContent || '').trim();
}

function setPopupNumber(label: string, value: number) {
  fireEvent.click(popupNumButton(label));
  const overlay = document.querySelector('.pl-popupoverlay');
  if (!overlay) throw new Error(`попап «${label}» не открылся`);
  const input = overlay.querySelector('input[type="number"]') as HTMLInputElement | null;
  if (!input) throw new Error(`в попапе «${label}» нет input`);
  fireEvent.change(input, { target: { value: String(value) } });
  const ok = Array.from(overlay.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'OK');
  if (!ok) throw new Error(`в попапе «${label}» нет OK`);
  fireEvent.click(ok);
}

function clickButton(text: string) {
  const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === text);
  if (!btn) throw new Error(`нет кнопки «${text}»`);
  fireEvent.click(btn);
}

describe('PlateCalcTab: единицы на границе с каноном (кг)', () => {
  it('метрика: описание упражнения «рабочий вес 100 кг», apply получает 100 кг', () => {
    const onApply = vi.fn();
    render(
      <PlateCalcTab
        exerciseOptions={[
          { id: '0', label: 'Приседания', weight: 100 },
          { id: '1', label: 'Жим штанги лёжа', weight: 80 },
        ]}
        onApply={onApply}
      />,
    );

    expect(popupNumValue('Рабочий вес (кг)')).toBe('100 кг');
    const overlay = openOverlay('Упражнение текущей сессии');
    expect(overlay.textContent).toContain('рабочий вес 100 кг');
    expect(overlay.textContent).toContain('рабочий вес 80 кг');
    closeOverlay();

    clickButton('✅ Применить к плану');
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0]).toBe(100);
    expect(onApply.mock.calls[0][1]).toBe('0');
  });

  it('имперские: описание упражнения 100 кг → 220.5 фн, apply возвращает кг (225 фн → 102.1 кг, не 225)', () => {
    const onApply = vi.fn();
    render(<PlateCalcTab exerciseOptions={[{ id: '0', label: 'Приседания', weight: 100 }]} onApply={onApply} />);

    chooseSelect('Система единиц', 'Имперские (фн)');
    expect(popupNumValue('Рабочий вес (фн)')).toBe('220.5 фн');

    const overlay = openOverlay('Упражнение текущей сессии');
    expect(overlay.textContent).toContain('рабочий вес 220.5 фн');
    expect(overlay.textContent).not.toContain('рабочий вес 100 фн');
    closeOverlay();

    // Гриф 45 фн + цель 225 фн = фактический 225 фн → канон 102.1 кг.
    clickButton('Ол. 45');
    setPopupNumber('Рабочий вес (фн)', 225);
    expect(popupNumValue('Рабочий вес (фн)')).toBe('225 фн');

    clickButton('✅ Применить к плану');
    expect(onApply).toHaveBeenCalledTimes(1);
    const kg = onApply.mock.calls[0][0];
    expect(kg).toBeCloseTo(102.1, 1);
    expect(kg).not.toBe(225);
    expect(onApply.mock.calls[0][1]).toBe('0');
  });

  it('имперские: после переключения единиц выбор другого упражнения (80 кг) даёт 176.4 фн, а не 80', () => {
    render(
      <PlateCalcTab
        exerciseOptions={[
          { id: '0', label: 'Приседания', weight: 100 },
          { id: '1', label: 'Жим штанги лёжа', weight: 80 },
        ]}
        onApply={() => {}}
      />,
    );

    expect(popupNumValue('Рабочий вес (кг)')).toBe('100 кг');
    chooseSelect('Система единиц', 'Имперские (фн)');
    expect(popupNumValue('Рабочий вес (фн)')).toBe('220.5 фн');

    chooseSelect('Упражнение текущей сессии', 'Жим штанги лёжа');
    expect(popupNumValue('Рабочий вес (фн)')).toBe('176.4 фн');
    expect(popupNumValue('Рабочий вес (фн)')).not.toBe('80 фн');
  });

  it('имперские: переключение единиц не сбрасывает отредактированный target (120 кг → 264.6 фн, не 220.5)', () => {
    render(<PlateCalcTab exerciseOptions={[{ id: '0', label: 'Приседания', weight: 100 }]} onApply={() => {}} />);

    setPopupNumber('Рабочий вес (кг)', 120);
    expect(popupNumValue('Рабочий вес (кг)')).toBe('120 кг');

    chooseSelect('Система единиц', 'Имперские (фн)');
    expect(popupNumValue('Рабочий вес (фн)')).toBe('264.6 фн');
  });

  it('имперские: initialWeight (кг из плана) показывается в фн и синхронизируется при изменении', () => {
    const { rerender } = render(<PlateCalcTab initialWeight={100} onApply={() => {}} />);

    setPopupNumber('Рабочий вес (кг)', 120);
    chooseSelect('Система единиц', 'Имперские (фн)');
    // Целевой вес сконвертирован ончейнджем, а не сброшен к initialWeight.
    expect(popupNumValue('Рабочий вес (фн)')).toBe('264.6 фн');
    expect(document.body.textContent).toContain('Вес из плана: 220.5 фн');
    expect(document.body.textContent).not.toContain('Вес из плана: 100 фн');

    rerender(<PlateCalcTab initialWeight={80} onApply={() => {}} />);
    expect(popupNumValue('Рабочий вес (фн)')).toBe('176.4 фн');
    expect(document.body.textContent).toContain('Вес из плана: 176.4 фн');
  });
});
