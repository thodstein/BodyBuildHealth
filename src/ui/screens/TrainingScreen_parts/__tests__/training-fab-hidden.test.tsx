/**
 * training-fab-hidden.test.tsx — глобальный FAB «＋» не должен висеть над
 * контентом модуля тренировок.
 *
 * Замер на APK (эмулятор Pixel 6, 412×915 dp): FAB 56×56 в точке x 340–396,
 * y 737–793 перекрывал правые кнопки карточек — «📂» у импорта планировщика,
 * строки упражнений в хабе проведения. Поэтому экран сам сообщает родителю,
 * что FAB здесь лишний, и снимает флаг при уходе (в т.ч. при размонтировании).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { TrainingScreen } from '../../TrainingScreen';
import { NativeFab } from '../../../native/NativeFab';

const byText = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button,[role="button"]')).find((el) =>
    (el.textContent || '').replace(/\s+/g, ' ').includes(text),
  ) as HTMLElement | undefined;

describe('модуль тренировок и глобальный FAB', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('на hero FAB нужен, внутри зоны — скрыть', async () => {
    const onFabHiddenChange = vi.fn();
    const { container } = render(<TrainingScreen onFabHiddenChange={onFabHiddenChange} />);

    // Стартовый экран — список зон: «＋» не мешает.
    await waitFor(() => expect(onFabHiddenChange).toHaveBeenLastCalledWith(false));

    fireEvent.click(byText(container, 'Тренировка') as HTMLElement);
    await waitFor(() => expect(onFabHiddenChange).toHaveBeenLastCalledWith(true));
  });

  it('deep-link в подвкладку (initialSubTab) сразу скрывает FAB', async () => {
    // FAB сам ведёт в `go('training','diary')` — там панель вкладок открывается
    // до первого эффекта, поэтому флаг обязан прийти без «промежуточного» кадра
    // с видимой кнопкой.
    const onFabHiddenChange = vi.fn();
    render(<TrainingScreen initialSubTab="diary" onFabHiddenChange={onFabHiddenChange} />);
    await waitFor(() => expect(onFabHiddenChange).toHaveBeenLastCalledWith(true));
    expect(onFabHiddenChange.mock.calls.some(([value]) => value === true)).toBe(true);
  });

  it('размонтирование снимает флаг (иначе FAB пропадёт на других вкладках)', async () => {
    const onFabHiddenChange = vi.fn();
    const view = render(<TrainingScreen onFabHiddenChange={onFabHiddenChange} />);
    fireEvent.click(byText(view.container, 'Тренировка') as HTMLElement);
    await waitFor(() => expect(onFabHiddenChange).toHaveBeenCalledWith(true));

    view.unmount();
    expect(onFabHiddenChange).toHaveBeenLastCalledWith(false);
  });

  it('скрытие закрывает раскрытое меню speed-dial', async () => {
    // Иначе после возврата на экран меню остаётся открытым и мини-кнопки
    // накрывают карточку (баг из ревью).
    const { container, rerender } = render(<NativeFab />);
    fireEvent.click(container.querySelector('.native-fab') as HTMLElement);
    expect(container.querySelectorAll('.native-fab-mini')).toHaveLength(6);

    rerender(<NativeFab hidden />);
    rerender(<NativeFab />);
    expect(container.querySelectorAll('.native-fab-mini')).toHaveLength(0);
  });
});
