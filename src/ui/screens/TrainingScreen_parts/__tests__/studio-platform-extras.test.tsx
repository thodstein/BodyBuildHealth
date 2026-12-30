import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, saveCsvApk: vi.fn(async () => 'saved' as const) };
});

import { ImportWizard, NaturalLanguageSetInput, PlatformExtrasSection } from '../StudioPlatformExtras';
import { saveCsvApk } from '../../../../core/apk-share';
import { localIsoDate } from '../../../../core/local-date';

const saveCsvMock = vi.mocked(saveCsvApk);
const DIARY_KEY = 'he_workout_log_v2';

const CSV = `Date,Workout Name,Exercise Name,Set Order,Weight,Reps,RPE
2026-12-01,День A,Жим лёжа,1,100,8,8
2026-12-01,День A,Жим лёжа,2,100,7,9
2026-12-01,День A,Тяга,1,140,5,8
`;

const LIFTOSAUR_HEADER =
  'Workout DateTime,Program,Day Name,Exercise,Is Warmup Set?,Required Reps,Completed Reps,Is AMRAP?,Required RPE,Completed RPE,Log RPE?,Required Weight Value,Required Weight Unit,Completed Weight Value,Completed Weight Unit,Ask Weight?,Completed Reps Time,Target Muscles,Synergist Muscles,Notes';

const LIFTOSAUR_CSV = [
  LIFTOSAUR_HEADER,
  '2026-12-01T18:25:00.000Z,Demo Program,Day A,Bench Press,1,10,10,0,6,6,0,40,kg,40,kg,0,20,,',
  '2026-12-01T18:30:00.000Z,Demo Program,Day A,Bench Press,0,5,5,0,8,8.5,0,70,kg,70,kg,0,25,,',
  '2026-12-01T18:40:00.000Z,Demo Program,Day A,Triceps Pushdown,1,12,12,0,,,0,25,kg,25,kg,0,30,,',
  '2026-12-01T18:50:00.000Z,Demo Program,Day A,Triceps Pushdown,0,12,12,0,,,0,25,kg,25,kg,0,30,,',
].join('\n');

const WGER_JSON = JSON.stringify({
  sessions: [{ id: 1, date: '2026-12-02', notes: 'вечер' }],
  logs: [
    { id: 10, session: 1, exercise: { name: 'Присед' }, weight: 120, repetitions: 5, rir: 2 },
    { id: 11, session: 1, exercise: 'Присед', weight: 125, repetitions: 3, rpe: 9 },
  ],
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  saveCsvMock.mockReset();
  saveCsvMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
});

describe('ImportWizard — CSV Strong/Hevy/FitNotes + дедуп + undo', () => {
  it('разбирает CSV, импортирует в дневник, повторный импорт не дублирует, undo возвращает', () => {
    const onImported = vi.fn();
    render(<ImportWizard onImported={onImported} />);
    const ta = screen.getByLabelText('CSV / JSON тренировок');
    fireEvent.change(ta, { target: { value: CSV } });
    fireEvent.click(screen.getByText('Разобрать'));
    expect(document.body.textContent).toContain('Формат: Strong CSV');
    expect(document.body.textContent).toContain('Тренировок: 1');
    expect(document.body.textContent).toContain('Жим лёжа (2)');

    fireEvent.click(screen.getByText('Импортировать в дневник'));
    const diary1 = JSON.parse(localStorage.getItem(DIARY_KEY) || '[]');
    expect(diary1.length).toBe(1);
    expect(diary1[0].date).toBe('2026-12-01');
    expect(diary1[0].exercises.length).toBe(2);
    expect(onImported).toHaveBeenCalledWith(1);

    // Повторный импорт — дубль, длина не меняется.
    fireEvent.click(screen.getByText('Импортировать в дневник'));
    const diary2 = JSON.parse(localStorage.getItem(DIARY_KEY) || '[]');
    expect(diary2.length).toBe(1);
    expect(document.body.textContent).toContain('дублей пропущено: 1');

    // Отмена последнего импорта (повторный импорт ничего не добавил, поэтому
    // added пуст — кнопка отмены недоступна; проверяем отмену на чистом импорте).
    cleanup();
    localStorage.clear();
    render(<ImportWizard />);
    fireEvent.change(screen.getByLabelText('CSV / JSON тренировок'), { target: { value: CSV } });
    fireEvent.click(screen.getByText('Разобрать'));
    fireEvent.click(screen.getByText('Импортировать в дневник'));
    expect(JSON.parse(localStorage.getItem(DIARY_KEY) || '[]').length).toBe(1);
    fireEvent.click(screen.getByText('Отменить импорт'));
    expect(JSON.parse(localStorage.getItem(DIARY_KEY) || '[]').length).toBe(0);
    expect(document.body.textContent).toContain('Импорт отменён');
  });

  it('изменение текста после разбора блокирует импорт устаревшего разбора до повторного «Разобрать»', () => {
    const CSV_B = ['Date,Workout Name,Exercise Name,Set Order,Weight,Reps', '2026-12-03,День B,Присед,1,140,5'].join(
      '\n',
    );
    render(<ImportWizard />);
    const ta = screen.getByLabelText('CSV / JSON тренировок');
    const importBtn = () => screen.getByText('Импортировать в дневник') as HTMLButtonElement;

    fireEvent.change(ta, { target: { value: CSV } });
    fireEvent.click(screen.getByText('Разобрать'));
    expect(importBtn().disabled).toBe(false);
    expect(document.body.textContent).toContain('Жим лёжа (2)');

    // Текст изменился — предпросмотр устарел, импорт заблокирован с подсказкой.
    fireEvent.change(ta, { target: { value: CSV_B } });
    expect(importBtn().disabled).toBe(true);
    expect(document.body.textContent).toContain('Текст изменён — нажмите „Разобрать“ заново');
    fireEvent.click(importBtn());
    expect(JSON.parse(localStorage.getItem(DIARY_KEY) || '[]')).toEqual([]);

    // Повторный «Разобрать» разблокирует импорт уже нового текста B, а не A.
    fireEvent.click(screen.getByText('Разобрать'));
    expect(importBtn().disabled).toBe(false);
    expect(document.body.textContent).toContain('Присед (1)');
    fireEvent.click(importBtn());
    const diary = JSON.parse(localStorage.getItem(DIARY_KEY) || '[]');
    expect(diary).toHaveLength(1);
    expect(diary[0].date).toBe('2026-12-03');
    expect(diary[0].exercises).toEqual([{ exerciseName: 'Присед', sets: [{ weight: 140, reps: 5 }] }]);
  });

  it('пустой/битый CSV — без импорта, честное состояние', () => {
    render(<ImportWizard />);
    fireEvent.change(screen.getByLabelText('CSV / JSON тренировок'), { target: { value: 'a,b,c' } });
    fireEvent.click(screen.getByText('Разобрать'));
    expect(document.body.textContent).toContain('Нет тренировок для импорта');
    expect((screen.getByText('Импортировать в дневник') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('ImportWizard — Liftosaur CSV и wger JSON', () => {
  it('Liftosaur: формат, warmup-сеты пропущены, импорт в дневник, повторный — дубль', () => {
    const onImported = vi.fn();
    render(<ImportWizard onImported={onImported} />);
    fireEvent.change(screen.getByLabelText('CSV / JSON тренировок'), { target: { value: LIFTOSAUR_CSV } });
    fireEvent.click(screen.getByText('Разобрать'));
    expect(document.body.textContent).toContain('Формат: Liftosaur CSV');
    expect(document.body.textContent).toContain('Тренировок: 1');
    expect(document.body.textContent).toContain('warmup-сеты пропущены: 2');
    expect(document.body.textContent).toContain('Bench Press (1)');
    expect(document.body.textContent).toContain('Triceps Pushdown (1)');

    fireEvent.click(screen.getByText('Импортировать в дневник'));
    const diary1 = JSON.parse(localStorage.getItem(DIARY_KEY) || '[]');
    expect(diary1).toHaveLength(1);
    expect(diary1[0].date).toBe('2026-12-01');
    expect(diary1[0].name).toBe('Demo Program — Day A');
    expect(diary1[0].exercises[0]).toMatchObject({ exerciseName: 'Bench Press' });
    expect(diary1[0].exercises[0].sets).toEqual([{ weight: 70, reps: 5, rpe: 8.5 }]);
    expect(diary1[0].exercises[1].sets).toEqual([{ weight: 25, reps: 12 }]);
    expect(onImported).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByText('Импортировать в дневник'));
    const diary2 = JSON.parse(localStorage.getItem(DIARY_KEY) || '[]');
    expect(diary2).toHaveLength(1);
    expect(document.body.textContent).toContain('дублей пропущено: 1');
  });

  it('wger JSON: формат, тренировка, импорт в дневник, undo', () => {
    render(<ImportWizard />);
    fireEvent.change(screen.getByLabelText('CSV / JSON тренировок'), { target: { value: WGER_JSON } });
    fireEvent.click(screen.getByText('Разобрать'));
    expect(document.body.textContent).toContain('Формат: wger JSON');
    expect(document.body.textContent).toContain('Тренировок: 1');
    expect(document.body.textContent).toContain('Присед (2)');
    expect(document.body.textContent).toContain('wger · сессия #1 — вечер');

    fireEvent.click(screen.getByText('Импортировать в дневник'));
    const diary = JSON.parse(localStorage.getItem(DIARY_KEY) || '[]');
    expect(diary).toHaveLength(1);
    expect(diary[0].date).toBe('2026-12-02');
    expect(diary[0].exercises[0].sets[0]).toMatchObject({ weight: 120, reps: 5, rir: 2 });
    expect(diary[0].exercises[0].sets[1]).toMatchObject({ weight: 125, reps: 3, rpe: 9 });

    fireEvent.click(screen.getByText('Отменить импорт'));
    expect(JSON.parse(localStorage.getItem(DIARY_KEY) || '[]')).toEqual([]);
    expect(document.body.textContent).toContain('Импорт отменён');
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

describe('PlatformExtrasSection — экспорт дневника CSV', () => {
  const exportButton = (container: HTMLElement, px: string): HTMLButtonElement => {
    const el = container.querySelector<HTMLButtonElement>(`[data-px="${px}"]`);
    if (!el) throw new Error(`Кнопка ${px} не найдена`);
    return el;
  };

  it('пустой дневник: кнопки disabled, подпись и Note про Центр данных', () => {
    const { container } = render(<PlatformExtrasSection />);
    const strong = exportButton(container, 'export-csv-strong');
    const hevy = exportButton(container, 'export-csv-hevy');
    const extended = exportButton(container, 'export-csv-extended');
    expect(strong.disabled).toBe(true);
    expect(hevy.disabled).toBe(true);
    expect(extended.disabled).toBe(true);
    expect(document.body.textContent).toContain('Нет тренировок для экспорта');
    expect(document.body.textContent).toContain('CSV-экспорт также доступен в Дневнике тренировок → Центр данных');
  });

  it('Strong/Hevy/расширенный CSV: saveCsvApk с CSV и именем файла, статус в UI', async () => {
    localStorage.setItem(
      DIARY_KEY,
      JSON.stringify([
        {
          date: '2026-12-01',
          name: 'День A',
          exercises: [{ exerciseName: 'Жим лёжа', sets: [{ weight: 100, reps: 8, rpe: 8, rir: 2 }] }],
        },
        {
          date: '2026-12-02',
          split: 'День B',
          exercises: [{ exerciseName: 'Присед', sets: [{ weightKg: 120, reps: 5 }] }],
        },
      ]),
    );
    const { container } = render(<PlatformExtrasSection />);
    const strong = exportButton(container, 'export-csv-strong');
    const hevy = exportButton(container, 'export-csv-hevy');
    const extended = exportButton(container, 'export-csv-extended');
    expect(strong.disabled).toBe(false);
    expect(hevy.disabled).toBe(false);
    expect(extended.disabled).toBe(false);
    const date = localIsoDate();

    fireEvent.click(strong);
    await waitFor(() => expect(saveCsvMock).toHaveBeenCalledTimes(1));
    expect(saveCsvMock.mock.calls[0][0]).toBe(`diary_strong_${date}.csv`);
    const strongCsv = saveCsvMock.mock.calls[0][1];
    expect(strongCsv).toContain('Жим лёжа');
    expect(strongCsv).toContain('Присед');
    expect(strongCsv).toContain(',120,5,');
    await waitFor(() => expect(document.body.textContent).toContain(`diary_strong_${date}.csv`));

    fireEvent.click(hevy);
    await waitFor(() => expect(saveCsvMock).toHaveBeenCalledTimes(2));
    expect(saveCsvMock.mock.calls[1][0]).toBe(`diary_hevy_${date}.csv`);
    const hevyCsv = saveCsvMock.mock.calls[1][1];
    expect(hevyCsv).toContain('Жим лёжа');
    expect(hevyCsv).toContain('weight_kg');

    fireEvent.click(extended);
    await waitFor(() => expect(saveCsvMock).toHaveBeenCalledTimes(3));
    expect(saveCsvMock.mock.calls[2][0]).toBe(`diary_extended_${date}.csv`);
    const extendedCsv = saveCsvMock.mock.calls[2][1];
    expect(extendedCsv).toContain('weightKg');
    expect(extendedCsv).toContain('Жим лёжа');
  });

  it('failed от saveCsvApk — предупреждение, без ложного успеха', async () => {
    saveCsvMock.mockResolvedValueOnce('failed');
    localStorage.setItem(
      DIARY_KEY,
      JSON.stringify([
        { date: '2026-12-01', name: 'День A', exercises: [{ exerciseName: 'Жим', sets: [{ weight: 80, reps: 8 }] }] },
      ]),
    );
    const { container } = render(<PlatformExtrasSection />);
    fireEvent.click(exportButton(container, 'export-csv-strong'));
    await waitFor(() => expect(saveCsvMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.body.textContent).toContain('Не удалось'));
    expect(document.body.textContent).not.toContain('💾 Сохранено');
  });

  it('импорт из ImportWizard разблокирует экспорт дневника и выгружает импортированное', async () => {
    const { container } = render(<PlatformExtrasSection />);
    const strong = () => exportButton(container, 'export-csv-strong');
    expect(strong().disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('CSV / JSON тренировок'), { target: { value: LIFTOSAUR_CSV } });
    fireEvent.click(screen.getByText('Разобрать'));
    fireEvent.click(screen.getByText('Импортировать в дневник'));
    await waitFor(() => expect(strong().disabled).toBe(false));

    fireEvent.click(strong());
    await waitFor(() => expect(saveCsvMock).toHaveBeenCalledTimes(1));
    expect(saveCsvMock.mock.calls[0][1]).toContain('Bench Press');
    expect(saveCsvMock.mock.calls[0][1]).toContain('Triceps Pushdown');
  });
});
