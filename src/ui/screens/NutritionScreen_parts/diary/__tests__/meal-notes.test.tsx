import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MealCard } from '../MealCard';
import { useDiaryDayOps } from '../hooks/useDiaryDayOps';
import {
  exportDiaryJSON,
  importDiaryJSON,
  readDiaryV2,
  writeDiaryV2,
  type DiaryMealItem,
} from '../../diary-storage-v2';

const item: DiaryMealItem = { name: 'Каша', kcal: 200, p: 6, f: 3, c: 35, qty: 150 };

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('DiaryDay.mealNotes: хранение и JSON', () => {
  it('пишется и читается вместе с днём', () => {
    writeDiaryV2({
      '2026-03-01': {
        meals: { Завтрак: [item] },
        mealNotes: { Завтрак: 'Кафе, без сахара' },
      },
    });
    const data = readDiaryV2();
    expect(data['2026-03-01'].mealNotes).toEqual({ Завтрак: 'Кафе, без сахара' });
    // JSON-экспорт включает заметки автоматически.
    expect(exportDiaryJSON()).toContain('Кафе, без сахара');
  });

  it('importDiaryJSON сливает заметки существующего дня, не теряя старые', () => {
    writeDiaryV2({ '2026-03-02': { meals: { Завтрак: [item] }, mealNotes: { Завтрак: 'дома' } } });
    const incoming = {
      '2026-03-02': {
        meals: {},
        mealNotes: { Завтрак: 'в кафе', Ужин: 'поздно' },
      },
    };
    const res = importDiaryJSON(JSON.stringify(incoming));
    expect(res.success).toBe(true);
    expect(readDiaryV2()['2026-03-02'].mealNotes).toEqual({ Завтрак: 'в кафе', Ужин: 'поздно' });
  });

  it('salvage сохраняет заметки дня даже если все позиции битые', () => {
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        __version: 2,
        '2026-03-03': {
          meals: { Обед: [{ name: 'bad', kcal: 'oops', p: 1, f: 1, c: 1 }] },
          mealNotes: { Обед: 'был в столовой' },
        },
      }),
    );
    const data = readDiaryV2();
    expect(data['2026-03-03'].mealNotes).toEqual({ Обед: 'был в столовой' });
    expect(data['2026-03-03'].meals).toEqual({});
  });
});

describe('useDiaryDayOps.saveMealNote', () => {
  const setup = (saveDiary = vi.fn(() => true)) => {
    const showToast = vi.fn();
    const diaryData = { '2026-03-04': { meals: { Завтрак: [{ ...item }] } } };
    const hook = renderHook(() =>
      useDiaryDayOps({
        diaryData,
        selectedDate: '2026-03-04',
        saveDiary,
        showToast,
        safeSet: vi.fn(),
      }),
    );
    return { hook, saveDiary, showToast };
  };

  it('сохраняет заметку с обрезкой пробелов через saveDiary', () => {
    const { hook, saveDiary, showToast } = setup();
    act(() => hook.result.current.saveMealNote('Завтрак', '  был в кафе  '));
    expect(saveDiary).toHaveBeenCalledTimes(1);
    const data = saveDiary.mock.calls[0][0] as any;
    expect(data['2026-03-04'].mealNotes).toEqual({ Завтрак: 'был в кафе' });
    expect(data['2026-03-04'].meals['Завтрак']).toHaveLength(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Заметка к «Завтрак» сохранена'));
  });

  it('пустая заметка удаляет ключ и поле mealNotes', () => {
    const saveDiary = vi.fn(() => true);
    const showToast = vi.fn();
    const hook = renderHook(() =>
      useDiaryDayOps({
        diaryData: { '2026-03-04': { meals: { Завтрак: [item] }, mealNotes: { Завтрак: 'старая' } } },
        selectedDate: '2026-03-04',
        saveDiary,
        showToast,
        safeSet: vi.fn(),
      }),
    );
    act(() => hook.result.current.saveMealNote('Завтрак', '   '));
    const data = saveDiary.mock.calls[0][0] as any;
    expect(data['2026-03-04'].mealNotes).toBeUndefined();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('удалена'));
  });

  it('провал записи (quota) не показывает «сохранено»', () => {
    const { hook, saveDiary, showToast } = setup(vi.fn(() => false));
    act(() => hook.result.current.saveMealNote('Завтрак', 'в кафе'));
    expect(saveDiary).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Не сохранилось'));
    expect(showToast).not.toHaveBeenCalledWith(expect.stringContaining('сохранена'));
  });
});

describe('MealCard: заметка к приёму', () => {
  const renderCard = (note = '') => {
    const onSaveNote = vi.fn();
    render(
      <MealCard
        mealName="Обед"
        items={[item]}
        onEditItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onCopyMeal={vi.fn()}
        onSavePreset={vi.fn()}
        note={note}
        onSaveNote={onSaveNote}
      />,
    );
    return { onSaveNote };
  };

  it('показывает существующую заметку и сохраняет отредактированную', () => {
    const { onSaveNote } = renderCard('был в кафе');
    expect(screen.getByText(/был в кафе/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Изменить заметку к приёму Обед'));
    const input = screen.getByLabelText('Заметка к приёму Обед') as HTMLInputElement;
    expect(input.value).toBe('был в кафе');
    fireEvent.change(input, { target: { value: '  новое место  ' } });
    fireEvent.click(screen.getByLabelText('Сохранить заметку'));
    expect(onSaveNote).toHaveBeenCalledWith('новое место');
  });

  it('добавляет заметку с нуля и умеет очистить её', () => {
    const { onSaveNote } = renderCard();
    fireEvent.click(screen.getByLabelText('Добавить заметку к приёму Обед'));
    fireEvent.change(screen.getByLabelText('Заметка к приёму Обед'), { target: { value: 'дома' } });
    fireEvent.click(screen.getByLabelText('Сохранить заметку'));
    expect(onSaveNote).toHaveBeenLastCalledWith('дома');

    cleanup();
    const second = renderCard();
    fireEvent.click(screen.getByLabelText('Добавить заметку к приёму Обед'));
    fireEvent.click(screen.getByLabelText('Сохранить заметку'));
    expect(second.onSaveNote).toHaveBeenCalledWith('');
  });
});
