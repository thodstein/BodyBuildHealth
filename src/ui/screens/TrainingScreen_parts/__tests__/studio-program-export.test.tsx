/**
 * studio-program-export.test.tsx — L-Q4 / L-Pd5: офлайн-экспорт/импорт программы
 * и аудита из PeriodizationHub и QualityHub.
 *
 * Проверяем: disabled без программы + честная подсказка; экспорт программы даёт
 * JSON формата training-studios.program.v1 (файл program-<slug>.json); экспорт
 * аудита QualityHub — quality-audit.v1 с programId/summary; импорт валидного
 * экспорта добавляет копию с новым id (imp_…) и « (импорт)»; битый JSON даёт
 * ошибку и не меняет he_user_programs; QuotaExceededError — честная ошибка без
 * ложного успеха. P3-8/P3-10: удаление выбранной программы сводит exportId к
 * первой; слишком большой экспорт не сохраняется; paste-флоу; saveTextFileApk
 * failed; ошибка чтения файла; evictedIds чистят историю с warning; после
 * импорта программа выбрана в PeriodizationHub и видна в сравнении QualityHub.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, saveTextFileApk: vi.fn(async () => 'saved' as const) };
});

import { PeriodizationHub } from '../PeriodizationHub';
import { QualityHub } from '../QualityHub';
import { saveTextFileApk } from '../../../../core/apk-share';
import { deleteUserProgram, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import {
  PROGRAM_EXPORT_FORMAT,
  PROGRAM_EXPORT_MAX_BYTES,
  QUALITY_AUDIT_EXPORT_FORMAT,
  serializeProgramExport,
} from '../../../../engines/studios/program-export.engine';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { UNDO_HISTORY_KEY } from '../hooks/program-undo-history';

const PROGRAMS_KEY = 'he_user_programs';
const saveMock = vi.mocked(saveTextFileApk);

function makeProgram(id: string, title: string, chestSets = 3, weeks = 1): UserProgram {
  return {
    meta: {
      id,
      title,
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
      weeks: Array.from({ length: weeks }, (_, wi) => ({
        week: wi + 1,
        phase: 'accumulation' as const,
        deload: false,
        sessions: [
          {
            id: `s-${id}-${wi + 1}`,
            name: 'День 1 · Грудь',
            focus: 'chest',
            dayOfWeek: 0,
            blocks: [
              {
                id: `b-${id}-${wi + 1}`,
                type: 'compound' as const,
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary' as const,
                sets: Array.from({ length: chestSets }, () => ({ reps: 8, rir: 2, weight: 60, restSec: 120 })),
              },
            ],
          },
        ],
      })),
    },
  };
}

function makeHugeProgram(id: string, title: string): UserProgram {
  const p = makeProgram(id, title, 3);
  p.meta.notes = 'x'.repeat(PROGRAM_EXPORT_MAX_BYTES + 256);
  return p;
}

interface FakeFile {
  name: string;
  size: number;
  type: string;
  text: () => Promise<string>;
}

function fakeFile(name: string, text: string): FakeFile {
  return { name, size: text.length, type: 'application/json', text: async () => text };
}

function fakeUnreadableFile(name: string): FakeFile {
  return {
    name,
    size: 1,
    type: 'application/json',
    text: async () => {
      throw new Error('read failed');
    },
  };
}

function chooseFile(input: HTMLInputElement, file: FakeFile) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  saveMock.mockReset();
  saveMock.mockImplementation(async () => 'saved');
});

afterEach(() => {
  cleanup();
  delete (window as any).showToast;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('PeriodizationHub — экспорт/импорт программы (L-Pd5 / L-Q4)', () => {
  it('без программ: экспорт disabled с честной подсказкой, импорт доступен (скрытый input .json)', () => {
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    expect(screen.getByRole('button', { name: 'Экспорт программы (JSON)' })).toBeDisabled();
    expect(screen.getByText(/Нет сохранённой программы — создайте её в планировщике/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Импорт программы (JSON)' })).not.toBeDisabled();

    const input = container.querySelector('input[data-export="program-import-input"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(input!.type).toBe('file');
    expect(input!.accept).toBe('.json,application/json');
  });

  it('экспорт сохраняет pretty-JSON формата training-studios.program.v1 в program-<slug>.json', async () => {
    saveUserProgram(makeProgram('p-export', 'Экспорт Тест', 8), 'seed');
    render(<PeriodizationHub initialMode="designer" />);

    const exportBtn = screen.getByRole('button', { name: 'Экспорт программы (JSON)' });
    expect(exportBtn).not.toBeDisabled();
    fireEvent.click(exportBtn);
    await waitFor(() => expect(saveMock).toHaveBeenCalled());

    const [filename, text, mime] = saveMock.mock.calls[saveMock.mock.calls.length - 1];
    expect(filename).toBe('program-экспорт-тест.json');
    expect(mime).toBe('application/json;charset=utf-8');
    expect(String(text)).toContain('\n  "format"');
    const parsed = JSON.parse(String(text)) as {
      format: string;
      exportedAt: string;
      program: UserProgram;
    };
    expect(parsed.format).toBe(PROGRAM_EXPORT_FORMAT);
    expect(parsed.program.meta.id).toBe('p-export');
    expect(parsed.program.meta.title).toBe('Экспорт Тест');
    expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(8);
  });

  it('импорт валидного экспорта добавляет программу с новым id и « (импорт)», список и выбор обновляются', async () => {
    const source = makeProgram('p-src', 'Исходная', 7);
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify([source]));
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const input = container.querySelector('input[data-export="program-import-input"]') as HTMLInputElement;

    chooseFile(input, fakeFile('program.json', serializeProgramExport(source)));

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(2));
    const stored = loadUserPrograms();
    const imported = stored.find((p) => p.meta.id !== 'p-src')!;
    expect(imported.meta.id.startsWith('imp_')).toBe(true);
    expect(imported.meta.title).toBe('Исходная (импорт)');
    expect(imported.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(7);

    await waitFor(() =>
      expect(
        toast.mock.calls.some((call) => String(call[0]).includes('Программа импортирована: Исходная (импорт)')),
      ).toBe(true),
    );
    // две программы → в блоке экспорта появляется выбор программы, импорт выбран и попал в список
    expect(screen.getByText('Программа для экспорта')).toBeTruthy();
    expect(screen.getAllByText('Исходная (импорт)').length).toBeGreaterThan(0);
    await waitFor(() => {
      const selectorBtn = screen.getByText('Программа для экспорта').closest('button');
      expect(selectorBtn?.textContent).toContain('Исходная (импорт)');
    });
    // экспорт после импорта отдаёт именно импортированную копию (exportId синхронизирован)
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт программы (JSON)' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    const exportedAfterImport = JSON.parse(String(saveMock.mock.calls[saveMock.mock.calls.length - 1][1])) as {
      program: UserProgram;
    };
    expect(exportedAfterImport.program.meta.id).toBe(imported.meta.id);
    expect(exportedAfterImport.program.meta.title).toBe('Исходная (импорт)');
  });

  it('битый JSON при импорте: ошибка (toast + Note), he_user_programs не изменён', async () => {
    saveUserProgram(makeProgram('p-keep', 'Хранить', 3), 'seed');
    const beforeRaw = localStorage.getItem(PROGRAMS_KEY);
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const input = container.querySelector('input[data-export="program-import-input"]') as HTMLInputElement;

    chooseFile(input, fakeFile('garbage.json', 'это не JSON {{{'));

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('Файл повреждён');
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа импортирована'))).toBe(false);
    expect(localStorage.getItem(PROGRAMS_KEY)).toBe(beforeRaw);
    expect(loadUserPrograms()).toHaveLength(1);
    expect(container.querySelector('[data-export="program-transfer-status"]')?.textContent).toContain('Файл повреждён');
  });

  it('P3-8: удаление выбранной программы сводит выбор к первой и экспортирует именно её', async () => {
    const a = makeProgram('p-a', 'Альфа', 3);
    const b = makeProgram('p-b', 'Бета', 4);
    const c = makeProgram('p-c', 'Гамма', 5);
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify([a, b, c]));
    render(<PeriodizationHub initialMode="designer" />);

    // выбираем третью программу в пикере экспорта
    fireEvent.click(screen.getByText('Программа для экспорта').closest('button')!);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Гамма/ }));
    expect(screen.getByText('Программа для экспорта').closest('button')?.textContent).toContain('Гамма');
    expect(document.querySelector('[data-export="program-current"]')?.textContent).toContain('Гамма');

    // удаляем выбранную программу (как из планировщика) и сообщаем хабу
    act(() => {
      deleteUserProgram('p-c');
      window.dispatchEvent(new Event('he-intel-updated'));
    });

    await waitFor(() => {
      const selectorBtn = screen.getByText('Программа для экспорта').closest('button');
      expect(selectorBtn?.textContent).toContain('Альфа');
      expect(selectorBtn?.textContent).not.toContain('Гамма');
    });
    expect(document.querySelector('[data-export="program-current"]')?.textContent).toContain('Альфа');

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт программы (JSON)' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    const parsed = JSON.parse(String(saveMock.mock.calls[saveMock.mock.calls.length - 1][1])) as {
      program: UserProgram;
    };
    expect(parsed.program.meta.id).toBe('p-a');
    expect(parsed.program.meta.title).toBe('Альфа');
  });

  it('P3-8: слишком большая программа не сохраняется — ошибка про лимит 512 КБ, saveTextFileApk не вызван', async () => {
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify([makeHugeProgram('p-huge', 'Гигант')]));
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт программы (JSON)' }));

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('слишком большая для файла экспорта (лимит 512 КБ)');
    expect(String(errCall![0])).toContain('импорт такой файл отклонит');
    expect(saveMock).not.toHaveBeenCalled();
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа экспортирована'))).toBe(false);
    expect(container.querySelector('[data-export="program-transfer-status"]')?.textContent).toContain(
      'слишком большая для файла экспорта (лимит 512 КБ)',
    );
  });

  it('P3-10: saveTextFileApk → failed: честная ошибка без «экспортирована»', async () => {
    saveUserProgram(makeProgram('p-fail', 'Сбой', 3), 'seed');
    const toast = vi.fn();
    (window as any).showToast = toast;
    saveMock.mockImplementationOnce(async () => 'failed');
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт программы (JSON)' }));

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('Не удалось сохранить файл программы');
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа экспортирована'))).toBe(false);
    expect(container.querySelector('[data-export="program-transfer-status"]')?.textContent).toContain(
      'Не удалось сохранить файл программы',
    );
  });

  it('P3-10: вставка JSON текстом — валидный добавляет копию, битый JSON → ошибка и хранилище не тронуто', async () => {
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    fireEvent.click(screen.getByRole('button', { name: 'Вставить JSON текстом' }));
    const area = screen.getByLabelText('JSON экспорта программы') as HTMLTextAreaElement;
    const validExport = serializeProgramExport(makeProgram('paste-src', 'Вставка', 4));
    fireEvent.change(area, { target: { value: validExport } });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать программу из текста' }));

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(1));
    const imported = loadUserPrograms()[0];
    expect(imported.meta.id.startsWith('imp_')).toBe(true);
    expect(imported.meta.title).toBe('Вставка (импорт)');
    expect(imported.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(screen.queryByLabelText('JSON экспорта программы')).toBeNull();

    const rawAfterValid = localStorage.getItem(PROGRAMS_KEY);
    fireEvent.click(screen.getByRole('button', { name: 'Вставить JSON текстом' }));
    const area2 = screen.getByLabelText('JSON экспорта программы') as HTMLTextAreaElement;
    fireEvent.change(area2, { target: { value: '{"format":"training-studios.program.v1","program":{}}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать программу из текста' }));

    await waitFor(() =>
      expect(toast.mock.calls.some((call) => String(call[0]).includes('В программе нет обязательных полей'))).toBe(
        true,
      ),
    );
    expect(localStorage.getItem(PROGRAMS_KEY)).toBe(rawAfterValid);
    expect(loadUserPrograms()).toHaveLength(1);
    expect(container.querySelector('[data-export="program-transfer-status"]')?.textContent).toContain(
      'В программе нет обязательных полей',
    );
  });

  it('P3-10: evictedIds при импорте — история вытесненной программы очищена, warning-toast о лимите 30', async () => {
    const programs = Array.from({ length: 30 }, (_, i) => {
      const p = makeProgram(`evict-${i}`, `Программа ${i}`, 3);
      p.meta.updatedAt = `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`;
      return p;
    });
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify(programs));
    const historyKey = `${UNDO_HISTORY_KEY}:evict-0`;
    localStorage.setItem(historyKey, JSON.stringify({ past: ['{}'], future: [] }));
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const input = container.querySelector('input[data-export="program-import-input"]') as HTMLInputElement;

    chooseFile(input, fakeFile('new.json', serializeProgramExport(makeProgram('p-new', 'Новая', 3))));

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'warning')).toBe(true));
    const warningCall = toast.mock.calls.find((call) => call[1] === 'warning');
    expect(String(warningCall![0])).toContain('Лимит 30');
    expect(String(warningCall![0])).toContain('1');
    expect(localStorage.getItem(historyKey)).toBeNull();
    const storedIds = loadUserPrograms().map((p) => p.meta.id);
    expect(storedIds).toHaveLength(30);
    expect(storedIds).not.toContain('evict-0');
    expect(storedIds.some((id) => id.startsWith('imp_'))).toBe(true);
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа импортирована: Новая (импорт)'))).toBe(
      true,
    );
  });

  it('P3-10: QuotaExceededError при импорте в PeriodizationHub → ошибка, хранилище не изменено', async () => {
    saveUserProgram(makeProgram('p-quota', 'Квота ПД', 3), 'seed');
    const beforeRaw = localStorage.getItem(PROGRAMS_KEY);
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const input = container.querySelector('input[data-export="program-import-input"]') as HTMLInputElement;

    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROGRAMS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      chooseFile(input, fakeFile('quota.json', serializeProgramExport(makeProgram('p-new2', 'Новая', 3))));
      await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    } finally {
      spy.mockRestore();
    }

    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('нет места в хранилище');
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа импортирована'))).toBe(false);
    expect(loadUserPrograms().map((p) => p.meta.id)).toEqual(['p-quota']);
    expect(localStorage.getItem(PROGRAMS_KEY)).toBe(beforeRaw);
    expect(container.querySelector('[data-export="program-transfer-status"]')?.textContent).toContain(
      'нет места в хранилище',
    );
  });
});

describe('QualityHub — экспорт программы/аудита и импорт (L-Q4 / L-Pd5)', () => {
  it('без программы: экспорт программы и аудита disabled с честной подсказкой', () => {
    render(<QualityHub onBuildPlan={() => {}} />);
    expect(screen.getByRole('button', { name: 'Экспорт программы (JSON)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Экспорт аудита (JSON)' })).toBeDisabled();
    expect(screen.getByText(/Нет сохранённой программы — экспорт недоступен/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Импорт программы (JSON)' })).not.toBeDisabled();
  });

  it('экспорт программы и аудита: program v1 и quality-audit.v1 с programId и summary', async () => {
    saveUserProgram(makeProgram('q-1', 'Качество Тест', 10), 'seed');
    render(<QualityHub onBuildPlan={() => {}} />);

    const exportBtn = screen.getByRole('button', { name: 'Экспорт программы (JSON)' });
    expect(exportBtn).not.toBeDisabled();
    fireEvent.click(exportBtn);
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));

    let [filename, text, mime] = saveMock.mock.calls[0];
    expect(filename).toBe('program-качество-тест.json');
    expect(mime).toBe('application/json;charset=utf-8');
    let parsed = JSON.parse(String(text)) as { format: string; exportedAt: string; program: UserProgram };
    expect(parsed.format).toBe(PROGRAM_EXPORT_FORMAT);
    expect(parsed.program.meta.id).toBe('q-1');
    expect(parsed.program.meta.title).toBe('Качество Тест');
    expect(Number.isFinite(Date.parse(parsed.exportedAt))).toBe(true);

    saveMock.mockClear();
    const auditBtn = screen.getByRole('button', { name: 'Экспорт аудита (JSON)' });
    await waitFor(() => expect(auditBtn).not.toBeDisabled());
    fireEvent.click(auditBtn);
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));

    [filename, text] = saveMock.mock.calls[0];
    expect(filename).toBe('quality-audit-качество-тест.json');
    parsed = JSON.parse(String(text)) as any;
    expect(parsed.format).toBe(QUALITY_AUDIT_EXPORT_FORMAT);
    expect(parsed.programId).toBe('q-1');
    expect(typeof parsed.summary.score).toBe('number');
    expect(typeof parsed.summary.grade).toBe('string');
    expect(Array.isArray(parsed.summary.issues)).toBe(true);
    expect(Number.isFinite(Date.parse(parsed.exportedAt))).toBe(true);
  });

  it('импорт валидного экспорта в QualityHub добавляет копию, toast и виден в сравнении программ', async () => {
    saveUserProgram(makeProgram('q-src', 'Исходник', 3), 'seed');
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    const input = container.querySelector('input[data-q="import-program-input"]') as HTMLInputElement;

    chooseFile(input, fakeFile('other.json', serializeProgramExport(makeProgram('q-other', 'Чужая', 4))));

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(2));
    const imported = loadUserPrograms().find((p) => p.meta.id !== 'q-src')!;
    expect(imported.meta.id.startsWith('imp_')).toBe(true);
    expect(imported.meta.title).toBe('Чужая (импорт)');
    await waitFor(() =>
      expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа импортирована: Чужая (импорт)'))).toBe(
        true,
      ),
    );
    // после импорта 2 программы → появляется живое сравнение A/B, импорт в списке
    const table = await screen.findByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'B · Чужая (импорт)' })).toBeTruthy();
  });

  it('P3-8: слишком большая программа в QualityHub не экспортируется — ошибка про лимит 512 КБ', async () => {
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify([makeHugeProgram('q-huge', 'Гигант Q')]));
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт программы (JSON)' }));

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('слишком большая для файла экспорта (лимит 512 КБ)');
    expect(saveMock).not.toHaveBeenCalled();
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа экспортирована'))).toBe(false);
    expect(container.querySelector('[data-q="program-transfer-status"]')?.textContent).toContain(
      'слишком большая для файла экспорта (лимит 512 КБ)',
    );
  });

  it('P3-10: saveTextFileApk → failed на экспорте аудита: честная ошибка без успеха', async () => {
    saveUserProgram(makeProgram('q-fail', 'Сбой Q', 6), 'seed');
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    const auditBtn = screen.getByRole('button', { name: 'Экспорт аудита (JSON)' });
    await waitFor(() => expect(auditBtn).not.toBeDisabled());
    saveMock.mockImplementationOnce(async () => 'failed');

    fireEvent.click(auditBtn);

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('Не удалось сохранить аудит программы');
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Аудит экспортирован'))).toBe(false);
    expect(container.querySelector('[data-q="program-transfer-status"]')?.textContent).toContain(
      'Не удалось сохранить аудит программы',
    );
  });

  it('P3-10: вставка JSON текстом в QualityHub — валидный импорт, битый JSON → ошибка без записи', async () => {
    saveUserProgram(makeProgram('q-paste', 'База', 3), 'seed');
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Вставить JSON текстом' }));
    const area = screen.getByLabelText('JSON экспорта программы') as HTMLTextAreaElement;
    fireEvent.change(area, {
      target: { value: serializeProgramExport(makeProgram('q-paste-src', 'Вставка Q', 5)) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать программу из текста' }));

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(2));
    const imported = loadUserPrograms().find((p) => p.meta.id.startsWith('imp_'))!;
    expect(imported.meta.title).toBe('Вставка Q (импорт)');
    expect(imported.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(5);
    expect(screen.queryByLabelText('JSON экспорта программы')).toBeNull();

    const rawAfterValid = localStorage.getItem(PROGRAMS_KEY);
    fireEvent.click(screen.getByRole('button', { name: 'Вставить JSON текстом' }));
    const area2 = screen.getByLabelText('JSON экспорта программы') as HTMLTextAreaElement;
    fireEvent.change(area2, { target: { value: 'не json' } });
    fireEvent.click(screen.getByRole('button', { name: 'Импортировать программу из текста' }));

    await waitFor(() => expect(toast.mock.calls.some((call) => String(call[0]).includes('Файл повреждён'))).toBe(true));
    expect(localStorage.getItem(PROGRAMS_KEY)).toBe(rawAfterValid);
    expect(loadUserPrograms()).toHaveLength(2);
    expect(container.querySelector('[data-q="program-transfer-status"]')?.textContent).toContain('Файл повреждён');
  });

  it('P3-10: ошибка чтения файла → «Файл повреждён: не удалось прочитать файл», хранилище не изменено', async () => {
    saveUserProgram(makeProgram('q-read', 'Чтение', 3), 'seed');
    const beforeRaw = localStorage.getItem(PROGRAMS_KEY);
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    const input = container.querySelector('input[data-q="import-program-input"]') as HTMLInputElement;

    chooseFile(input, fakeUnreadableFile('broken.json'));

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('Файл повреждён: не удалось прочитать файл');
    expect(localStorage.getItem(PROGRAMS_KEY)).toBe(beforeRaw);
    expect(loadUserPrograms()).toHaveLength(1);
    expect(container.querySelector('[data-q="program-transfer-status"]')?.textContent).toContain(
      'Файл повреждён: не удалось прочитать файл',
    );
  });

  it('QuotaExceededError при импорте: честная ошибка, без ложного «импортирована», хранилище не изменено', async () => {
    saveUserProgram(makeProgram('q-quota', 'Квота', 3), 'seed');
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    const input = container.querySelector('input[data-q="import-program-input"]') as HTMLInputElement;

    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROGRAMS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      chooseFile(input, fakeFile('quota.json', serializeProgramExport(makeProgram('q-new', 'Новая', 3))));
      await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    } finally {
      spy.mockRestore();
    }

    const errCall = toast.mock.calls.find((call) => call[1] === 'error');
    expect(String(errCall![0])).toContain('нет места в хранилище');
    expect(toast.mock.calls.some((call) => String(call[0]).includes('Программа импортирована'))).toBe(false);
    expect(loadUserPrograms().map((p) => p.meta.id)).toEqual(['q-quota']);
    expect(container.querySelector('[data-q="program-transfer-status"]')?.textContent).toContain(
      'нет места в хранилище',
    );
  });
});
