/**
 * custom-exercise-export.test.tsx — E-03: экспорт/импорт своих упражнений
 * в листе «Своё упражнение» (JSON до 1 МБ, новые id, дубли по названию
 * пропускаются, честные статусы/ошибки, хранилище не портится).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CustomExerciseSheet } from '../CustomExerciseSheet';
import {
  MAX_CUSTOM_EXERCISES_EXPORT_BYTES,
  loadCustomExercises,
  saveCustomExercise,
} from '../../../../engines/studios/custom-exercise-store';

const saveTextFileApkMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]): Promise<'saved' | 'failed'> => 'saved'),
);
vi.mock('../../../../core/apk-share', () => ({ saveTextFileApk: saveTextFileApkMock }));

beforeEach(() => {
  localStorage.clear();
  saveTextFileApkMock.mockReset();
  saveTextFileApkMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function importInput(): HTMLInputElement {
  return screen.getByLabelText('Импорт своих упражнений (JSON)') as HTMLInputElement;
}

function pickImportFile(text: string, name = 'custom-exercises.json') {
  const file = new File([text], name, { type: 'application/json' });
  fireEvent.change(importInput(), { target: { files: [file] } });
}

describe('CustomExerciseSheet — экспорт своих упражнений (JSON)', () => {
  it('экспорт: saveTextFileApk получает JSON-конверт со всеми своими упражнениями', async () => {
    saveCustomExercise({ name: 'Моё 1', primaryMuscles: ['chest'], equipment: 'barbell' });
    saveCustomExercise({ name: 'Моё 2', primaryMuscles: ['lats'], equipment: 'cable' });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт своих упражнений (JSON)' }));
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));

    const [filename, json, mime] = saveTextFileApkMock.mock.calls[0];
    expect(String(filename)).toMatch(/^custom-exercises-\d{4}-\d{2}-\d{2}\.json$/);
    expect(mime).toBe('application/json;charset=utf-8');
    const parsed = JSON.parse(String(json)) as {
      format: string;
      version: number;
      exercises: Array<{ name: string }>;
    };
    expect(parsed.format).toBe('he_custom_exercises');
    expect(parsed.version).toBe(1);
    expect(parsed.exercises.map((e) => e.name)).toEqual(['Моё 1', 'Моё 2']);
    expect(await screen.findByRole('status')).toHaveTextContent(/Сохранено упражнений: 2/);
  });

  it('экспорт без упражнений: честный статус, файл не создаётся', async () => {
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт своих упражнений (JSON)' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Своих упражнений пока нет — экспортировать нечего');
    expect(saveTextFileApkMock).not.toHaveBeenCalled();
  });

  it('ошибка сохранения файла → alert с честным сообщением', async () => {
    saveCustomExercise({ name: 'X' });
    saveTextFileApkMock.mockResolvedValueOnce('failed');
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт своих упражнений (JSON)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Не удалось сохранить файл своих упражнений/);
  });

  it('экспорт больше 1 МБ (тяжёлое медиа) не отдаётся: импорт такой файл отклонит', async () => {
    const bigMedia = `data:image/png;base64,${'A'.repeat(1_100_000)}`;
    saveCustomExercise({
      name: 'Тяжёлое',
      media: { dataUrl: bigMedia, kind: 'image', addedAt: '2026-01-01T00:00:00.000Z' },
    });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт своих упражнений (JSON)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/больше 1 МБ/);
    expect(saveTextFileApkMock).not.toHaveBeenCalled();
  });
});

describe('CustomExerciseSheet — импорт своих упражнений (JSON)', () => {
  it('валидный файл: упражнения добавлены с новыми id, статус и onImported', async () => {
    const onImported = vi.fn();
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} onImported={onImported} />);
    const payload = {
      format: 'he_custom_exercises',
      version: 1,
      exercises: [
        { id: 'remote_1', name: 'Импорт 1', primaryMuscles: ['chest'], equipment: 'barbell' },
        { id: 'remote_2', name: 'Импорт 2', primaryMuscles: ['back'], equipment: 'cable' },
      ],
    };
    pickImportFile(JSON.stringify(payload));

    await waitFor(() => expect(loadCustomExercises()).toHaveLength(2));
    const stored = loadCustomExercises();
    expect(stored.map((e) => e.name)).toEqual(['Импорт 1', 'Импорт 2']);
    expect(stored[0].id).not.toBe('remote_1');
    expect(stored[1].id).not.toBe('remote_2');
    expect(stored[0].primaryMuscles).toEqual(['chest']);
    expect(await screen.findByRole('status')).toHaveTextContent('Добавлено своих упражнений: 2');
    expect(onImported).toHaveBeenCalledWith({ added: 2, skipped: 0 });
  });

  it('дубли по названию пропускаются; в статусе честно указано, сколько пропущено', async () => {
    saveCustomExercise({ name: 'Жим лёжа', primaryMuscles: ['chest'] });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    pickImportFile(JSON.stringify([{ name: 'жим лежа' }, { name: 'Новое', primaryMuscles: ['lats'] }]));

    await waitFor(() => expect(loadCustomExercises()).toHaveLength(2));
    expect(loadCustomExercises().map((e) => e.name)).toEqual(['Жим лёжа', 'Новое']);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Добавлено своих упражнений: 1, пропущено дублей по названию: 1',
    );
  });

  it('повторный импорт того же файла: новых нет, честный нейтральный статус', async () => {
    saveCustomExercise({ name: 'Уже есть' });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    pickImportFile(JSON.stringify([{ name: 'Уже есть' }]));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Новых упражнений нет — все уже есть в библиотеке (пропущено дублей: 1)',
    );
    expect(loadCustomExercises()).toHaveLength(1);
  });

  it('битый JSON → alert с русской ошибкой, хранилище не меняется', async () => {
    saveCustomExercise({ name: 'Keep' });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    pickImportFile('{broken', 'bad.json');
    expect(await screen.findByRole('alert')).toHaveTextContent('Некорректный JSON — импорт отменён');
    expect(loadCustomExercises()).toHaveLength(1);
    expect(loadCustomExercises()[0].name).toBe('Keep');
  });

  it('неверный формат/версия → alert, хранилище не меняется', async () => {
    saveCustomExercise({ name: 'Keep' });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    pickImportFile(JSON.stringify({ format: 'other', version: 9, exercises: [] }), 'bad-format.json');
    expect(await screen.findByRole('alert')).toHaveTextContent(/формат/);
    expect(loadCustomExercises()).toHaveLength(1);
  });

  it('ошибка записи в хранилище при импорте → alert «Не удалось сохранить: хранилище переполнено», данные не меняются', async () => {
    saveCustomExercise({ name: 'Keep' });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    pickImportFile(JSON.stringify([{ name: 'Новое', primaryMuscles: ['chest'] }]));

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось сохранить: хранилище переполнено');
    setItemSpy.mockRestore();
    expect(loadCustomExercises().map((e) => e.name)).toEqual(['Keep']);
  });

  it('файл больше 1 МБ отклоняется до чтения, хранилище не меняется', async () => {
    saveCustomExercise({ name: 'Keep' });
    render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);
    const big = new File(['x'], 'big.json', { type: 'application/json' });
    Object.defineProperty(big, 'size', { value: MAX_CUSTOM_EXERCISES_EXPORT_BYTES + 1 });
    fireEvent.change(importInput(), { target: { files: [big] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/Файл больше 1 МБ/);
    expect(loadCustomExercises()).toHaveLength(1);
  });
});
