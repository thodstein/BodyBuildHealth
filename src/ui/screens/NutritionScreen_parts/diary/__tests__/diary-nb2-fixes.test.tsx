import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  clearDiaryV2,
  importDiaryJSON,
  isValidMealItem,
  readDiaryV2,
  writeDiaryV2,
} from '../../diary-storage-v2';
import { LabelNutritionPanel } from '../LabelNutritionPanel';
import { FrequentFoodsPanel } from '../FrequentFoodsPanel';

describe('Wave NB2 diary storage, label scan & frequent foods fixes', () => {
  beforeEach(() => {
    localStorage.clear();
    cleanup();
  });

  it('dispatches he-diary-updated on writeDiaryV2 and clearDiaryV2', () => {
    const onUpdated = vi.fn();
    window.addEventListener('he-diary-updated', onUpdated);
    try {
      writeDiaryV2({
        '2026-12-16': {
          meals: {
            Завтрак: [{ name: 'Яйцо', kcal: 155, p: 13, f: 11, c: 1, qty: 100 }],
          },
        },
      });
      expect(onUpdated).toHaveBeenCalledTimes(1);

      clearDiaryV2();
      expect(onUpdated).toHaveBeenCalledTimes(2);
    } finally {
      window.removeEventListener('he-diary-updated', onUpdated);
    }
  });

  it('rejects negative macros in isValidMealItem and imports JSON containing __version', () => {
    expect(isValidMealItem({ name: 'Bad', kcal: -50, p: 10, f: 5, c: 2 })).toBe(false);
    expect(isValidMealItem({ name: 'Good', kcal: 120, p: 10, f: 3, c: 12, qty: 100 })).toBe(true);

    const payload = JSON.stringify({
      __version: 2,
      '2026-12-16': {
        meals: {
          Обед: [{ name: 'Гречка', kcal: 110, p: 4, f: 1, c: 21, qty: 100 }],
        },
      },
    });
    const res = importDiaryJSON(payload);
    expect(res.success).toBe(true);
    expect(Object.keys(readDiaryV2())).toHaveLength(1);
  });

  it('LabelNutritionPanel normalizes progress %, shows rawText without draft, and triggers onManualDraft', () => {
    const onManualDraft = vi.fn();
    const noop = () => {};
    const { container, rerender } = render(
      <LabelNutritionPanel
        open
        loading
        progress={0.45}
        hint="Читаем..."
        error=""
        draft={null}
        rawText=""
        barcodeLoading={false}
        onCamera={noop}
        onGallery={noop}
        onClose={noop}
        onFieldChange={noop}
        onSaveToBase={noop}
        onAddToDiary={noop}
        onScanBarcode={noop}
        onManualDraft={onManualDraft}
      />,
    );
    expect(container.innerHTML).toContain('width: 45%');

    rerender(
      <LabelNutritionPanel
        open
        loading={false}
        progress={75}
        hint=""
        error="Не удалось прочитать"
        draft={null}
        rawText="Белки 20г Жиры 5г"
        barcodeLoading={false}
        onCamera={noop}
        onGallery={noop}
        onClose={noop}
        onFieldChange={noop}
        onSaveToBase={noop}
        onAddToDiary={noop}
        onScanBarcode={noop}
        onManualDraft={onManualDraft}
      />,
    );
    expect(screen.getByText(/Белки 20г Жиры 5г/)).toBeTruthy();
    const manualBtn = screen.getByRole('button', { name: /Заполнить вручную/i });
    fireEvent.click(manualBtn);
    expect(onManualDraft).toHaveBeenCalledTimes(1);
  });

  it('FrequentFoodsPanel uses custom defaultMealType when provided', () => {
    const onAddFood = vi.fn();
    const diary = {
      '2026-12-16': {
        meals: {
          Ужин: [{ name: 'Творог 5%', kcal: 121, p: 17, f: 5, c: 2, qty: 150 }],
        },
      },
      '2026-12-15': {
        meals: {
          Ужин: [{ name: 'Творог 5%', kcal: 121, p: 17, f: 5, c: 2, qty: 150 }],
        },
      },
    };
    render(
      <FrequentFoodsPanel
        diary={diary}
        defaultMealType="Ужин"
        mealTypes={['Завтрак', 'Обед', 'Ужин', 'Перекус']}
        onAddFood={onAddFood}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Быстрое добавление/i }));
    fireEvent.click(screen.getByText(/Творог 5%/));
    expect(onAddFood).toHaveBeenCalledWith(expect.objectContaining({ name: 'Творог 5%' }), 'Ужин');
  });
});
