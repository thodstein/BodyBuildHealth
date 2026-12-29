import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ImportWizard, NaturalLanguageSetInput } from '../StudioPlatformExtras';

const CSV = `Date,Workout Name,Exercise Name,Set Order,Weight,Reps,RPE
2026-12-01,День A,Жим лёжа,1,100,8,8
2026-12-01,День A,Жим лёжа,2,100,7,9
2026-12-01,День A,Тяга,1,140,5,8
`;

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
});

describe('ImportWizard — CSV Strong/Hevy/FitNotes + дедуп + undo', () => {
  it('разбирает CSV, импортирует в дневник, повторный импорт не дублирует, undo возвращает', () => {
    const onImported = vi.fn();
    render(<ImportWizard onImported={onImported} />);
    const ta = screen.getByLabelText('CSV тренировок');
    fireEvent.change(ta, { target: { value: CSV } });
    fireEvent.click(screen.getByText('Разобрать CSV'));
    expect(document.body.textContent).toContain('Формат: strong');
    expect(document.body.textContent).toContain('Тренировок: 1');
    expect(document.body.textContent).toContain('Жим лёжа (2)');

    fireEvent.click(screen.getByText('Импортировать в дневник'));
    const diary1 = JSON.parse(localStorage.getItem('he_workout_log_v2') || '[]');
    expect(diary1.length).toBe(1);
    expect(diary1[0].date).toBe('2026-12-01');
    expect(diary1[0].exercises.length).toBe(2);
    expect(onImported).toHaveBeenCalledWith(1);

    // Повторный импорт — дубль, длина не меняется.
    fireEvent.click(screen.getByText('Импортировать в дневник'));
    const diary2 = JSON.parse(localStorage.getItem('he_workout_log_v2') || '[]');
    expect(diary2.length).toBe(1);
    expect(document.body.textContent).toContain('дублей пропущено: 1');

    // Отмена последнего импорта (повторный импорт ничего не добавил, поэтому
    // added пуст — кнопка отмены недоступна; проверяем отмену на чистом импорте).
    cleanup();
    localStorage.clear();
    render(<ImportWizard />);
    fireEvent.change(screen.getByLabelText('CSV тренировок'), { target: { value: CSV } });
    fireEvent.click(screen.getByText('Разобрать CSV'));
    fireEvent.click(screen.getByText('Импортировать в дневник'));
    expect(JSON.parse(localStorage.getItem('he_workout_log_v2') || '[]').length).toBe(1);
    fireEvent.click(screen.getByText('Отменить импорт'));
    expect(JSON.parse(localStorage.getItem('he_workout_log_v2') || '[]').length).toBe(0);
    expect(document.body.textContent).toContain('Импорт отменён');
  });

  it('пустой/битый CSV — без импорта, честное состояние', () => {
    render(<ImportWizard />);
    fireEvent.change(screen.getByLabelText('CSV тренировок'), { target: { value: 'a,b,c' } });
    fireEvent.click(screen.getByText('Разобрать CSV'));
    expect(document.body.textContent).toContain('Нет тренировок для импорта');
    expect((screen.getByText('Импортировать в дневник') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('NaturalLanguageSetInput — shorthand подходов', () => {
  it('распознаёт строки и добавляет через onAdd', () => {
    const onAdd = vi.fn();
    render(<NaturalLanguageSetInput onAdd={onAdd} />);
    const ta = screen.getByLabelText('Быстрый ввод подходов');
    fireEvent.change(ta, { target: { value: 'Жим лёжа 100x8@9\nподтягивания x10@8' } });
    expect(document.body.textContent).toContain('Распознано: 2');
    fireEvent.click(screen.getByText('Добавить подходы'));
    expect(onAdd).toHaveBeenCalledTimes(1);
    const sets = onAdd.mock.calls[0][0];
    expect(sets).toHaveLength(2);
    expect(sets[0]).toMatchObject({ exerciseName: 'Жим лёжа', weightKg: 100, reps: 8, rpe: 9 });
    expect(sets[1]).toMatchObject({ exerciseName: 'подтягивания', weightKg: null, reps: 10, rpe: 8 });
    // после добавления поле очищается
    expect((ta as HTMLTextAreaElement).value).toBe('');
  });

  it('невалидный текст — кнопка отключена', () => {
    const onAdd = vi.fn();
    render(<NaturalLanguageSetInput onAdd={onAdd} />);
    fireEvent.change(screen.getByLabelText('Быстрый ввод подходов'), { target: { value: 'просто текст' } });
    expect(document.body.textContent).toContain('Распознано: 0');
    expect((screen.getByText('Добавить подходы') as HTMLButtonElement).disabled).toBe(true);
  });
});
