/**
 * program-share-ui.test.tsx — D-28: публичный шаринг программы (ссылка-код)
 * и импорт по ссылке/коду из PeriodizationHub и QualityHub.
 *
 * Проверяем: кнопка «Поделиться программой» строит ссылку-код и вызывает
 * copyOrShareText; честные сообщения copied/shared/failed и too_large; импорт
 * валидного кода добавляет программу (предпросмотр → «Добавить программу»),
 * конфликт имён даёт суффикс, повторный импорт того же кода не плодит дубль
 * (action replaced), невалидный/повреждённый код → role="alert" без записи;
 * deep-link #bb-program=... открывает предпросмотр; QualityHub тоже умеет
 * делиться программой.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const shareMocks = vi.hoisted(() => ({
  copyOrShareText: vi.fn(
    async (_text: string, _title?: string): Promise<'copied' | 'shared' | 'saved' | 'failed'> => 'copied',
  ),
  saveTextFileApk: vi.fn(async () => 'saved' as const),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    copyOrShareText: shareMocks.copyOrShareText,
    saveTextFileApk: shareMocks.saveTextFileApk,
  };
});

import { PeriodizationHub } from '../PeriodizationHub';
import { QualityHub } from '../QualityHub';
import { loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import { buildProgramShareLink, parseProgramShareInput } from '../../../../engines/studios/program-share.engine';
import { PROGRAM_EXPORT_MAX_BYTES } from '../../../../engines/studios/program-export.engine';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

const PROGRAMS_KEY = 'he_user_programs';
const copyMock = shareMocks.copyOrShareText;

type ToastWindow = Window & { showToast?: (message: string, kind?: string) => void };

function setToast(fn: (message: string, kind?: string) => void): void {
  (window as ToastWindow).showToast = fn;
}

function clearToast(): void {
  delete (window as ToastWindow).showToast;
}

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

function pasteShareAndParse(text: string): void {
  const area = screen.getByLabelText('Ссылка или код программы') as HTMLTextAreaElement;
  fireEvent.change(area, { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Разобрать ссылку или код' }));
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  window.location.hash = '';
  copyMock.mockReset();
  copyMock.mockResolvedValue('copied');
  shareMocks.saveTextFileApk.mockReset();
  shareMocks.saveTextFileApk.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  clearToast();
  window.location.hash = '';
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('PeriodizationHub — «Поделиться программой» (D-28)', () => {
  it('без сохранённой программы кнопка disabled', () => {
    render(<PeriodizationHub initialMode="designer" />);
    expect(screen.getByRole('button', { name: 'Поделиться программой' })).toBeDisabled();
  });

  it('строит ссылку-код, вызывает copyOrShareText и показывает текст для отправки', async () => {
    saveUserProgram(makeProgram('p-share', 'Гипертрофия Поделиться', 4, 2), 'seed');
    const toast = vi.fn();
    setToast(toast);
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    const btn = screen.getByRole('button', { name: 'Поделиться программой' });
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);

    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(1));
    const [text, title] = copyMock.mock.calls[0];
    expect(title).toBe('Программа тренировок');
    expect(text).toContain('Гипертрофия Поделиться');
    expect(text).toContain('2 нед · 1 дн/нед');
    expect(text).toContain('Жим штанги лёжа');
    expect(text).toContain('Открывается в BodyBuildHealth');
    expect(text).toMatch(/#bb-program=v1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}/);
    const parsed = parseProgramShareInput(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.meta.title).toBe('Гипертрофия Поделиться');
      expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    }

    await waitFor(() =>
      expect(container.querySelector('[data-program-share-status]')?.textContent).toContain(
        'скопированы в буфер обмена',
      ),
    );
    const textarea = container.querySelector('textarea[data-program-share-text]') as HTMLTextAreaElement | null;
    expect(textarea).toBeTruthy();
    expect(textarea!.value).toBe(text);
    expect(toast.mock.calls.some((call) => call[1] === 'success')).toBe(true);
    // существующий экспорт JSON не сломан
    expect(container.querySelector('[data-export="program-share"]')).toBeTruthy();
  });

  it('исход failed → честное сообщение, текст для ручного копирования остаётся', async () => {
    saveUserProgram(makeProgram('p-fail', 'Сбой Копирования', 3), 'seed');
    const toast = vi.fn();
    setToast(toast);
    copyMock.mockResolvedValueOnce('failed');
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    fireEvent.click(screen.getByRole('button', { name: 'Поделиться программой' }));

    await waitFor(() =>
      expect(container.querySelector('[data-program-share-status]')?.textContent).toContain('Не удалось скопировать'),
    );
    expect(container.querySelector('textarea[data-program-share-text]')).toBeTruthy();
    expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true);
  });

  it('слишком большая программа → too_large: copyOrShareText не вызван, честная ошибка', async () => {
    const huge = makeProgram('p-huge', 'Гигант Шаринг', 3);
    huge.meta.notes = 'x'.repeat(PROGRAM_EXPORT_MAX_BYTES + 256);
    saveUserProgram(huge, 'seed');
    const toast = vi.fn();
    setToast(toast);
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    fireEvent.click(screen.getByRole('button', { name: 'Поделиться программой' }));

    await waitFor(() => expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
    expect(copyMock).not.toHaveBeenCalled();
    const status = container.querySelector('[data-program-share-status]')?.textContent ?? '';
    expect(status).toContain('слишком большая для ссылки');
    expect(status).toContain('8 КБ');
    expect(container.querySelector('textarea[data-program-share-text]')).toBeNull();
  });
});

describe('PeriodizationHub — импорт по ссылке/коду (D-28)', () => {
  it('валидная ссылка: предпросмотр → «Добавить программу» добавляет копию с новым id', async () => {
    const toast = vi.fn();
    setToast(toast);
    const source = makeProgram('src-share', 'Импорт по ссылке', 5, 2);
    const link = buildProgramShareLink(source, { now: '2026-03-04T05:06:07.000Z' });
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    pasteShareAndParse(link);

    const preview = container.querySelector('[data-program-import-preview]');
    expect(preview).toBeTruthy();
    expect(preview?.textContent).toContain('Импорт по ссылке');
    expect(preview?.textContent).toContain('2 нед');
    expect(preview?.textContent).toContain('дн/нед');
    expect(container.querySelector('[data-program-import-error]')).toBeNull();
    expect(loadUserPrograms()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Добавить программу' }));

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(1));
    const stored = loadUserPrograms()[0];
    expect(stored.meta.id.startsWith('imp_')).toBe(true);
    expect(stored.meta.id).not.toBe('src-share');
    expect(stored.meta.title).toBe('Импорт по ссылке');
    expect(stored.bb!.weeks).toHaveLength(2);
    expect(stored.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(5);

    await waitFor(() =>
      expect(container.querySelector('[data-program-import-status]')?.textContent).toContain(
        'Программа добавлена: Импорт по ссылке',
      ),
    );
    expect(toast.mock.calls.some((call) => call[1] === 'success')).toBe(true);
    // после импорта поле и превью очищены, программа выбрана для экспорта
    expect(container.querySelector('[data-program-import-preview]')).toBeNull();
    expect((screen.getByLabelText('Ссылка или код программы') as HTMLTextAreaElement).value).toBe('');
  });

  it('конфликт имён: импорт другой программы с тем же названием получает суффикс « (2)»', async () => {
    saveUserProgram(makeProgram('p-existing', 'Общая программа', 3), 'seed');
    const incoming = makeProgram('p-other', 'Общая программа', 6);
    const code = buildProgramShareLink(incoming);
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    pasteShareAndParse(code);
    expect(container.querySelector('[data-program-import-preview]')?.textContent).toContain('Общая программа');

    fireEvent.click(screen.getByRole('button', { name: 'Добавить программу' }));

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(2));
    const stored = loadUserPrograms();
    const added = stored.find((p) => p.meta.id !== 'p-existing')!;
    expect(added.meta.id.startsWith('imp_')).toBe(true);
    expect(added.meta.title).toBe('Общая программа (2)');
    expect(added.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(6);
    await waitFor(() =>
      expect(container.querySelector('[data-program-import-status]')?.textContent).toContain(
        'Программа добавлена: Общая программа (2)',
      ),
    );
  });

  it('повторный импорт того же кода: дубль не плодится, action replaced → «Программа заменена»', async () => {
    const source = makeProgram('src-dup', 'Повторный импорт', 4, 2);
    const link = buildProgramShareLink(source);
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    pasteShareAndParse(link);
    fireEvent.click(screen.getByRole('button', { name: 'Добавить программу' }));
    await waitFor(() => expect(loadUserPrograms()).toHaveLength(1));
    const firstId = loadUserPrograms()[0].meta.id;

    pasteShareAndParse(link);
    fireEvent.click(screen.getByRole('button', { name: 'Добавить программу' }));

    await waitFor(() =>
      expect(container.querySelector('[data-program-import-status]')?.textContent).toContain(
        'Программа заменена: Повторный импорт',
      ),
    );
    expect(loadUserPrograms()).toHaveLength(1);
    expect(loadUserPrograms()[0].meta.id).toBe(firstId);
  });

  it('невалидный ввод → role="alert" с ошибкой, хранилище не изменено', async () => {
    const toast = vi.fn();
    setToast(toast);
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const beforeRaw = localStorage.getItem(PROGRAMS_KEY);

    pasteShareAndParse('это не ссылка и не код программы');

    const alert = container.querySelector('[data-program-import-error]');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain('не ссылка и не код программы BodyBuildHealth');
    expect(container.querySelector('[data-program-import-preview]')).toBeNull();
    expect(localStorage.getItem(PROGRAMS_KEY)).toBe(beforeRaw);
    expect(loadUserPrograms()).toHaveLength(0);
    expect(toast.mock.calls.some((call) => call[1] === 'error')).toBe(true);
  });

  it('повреждённый код (неверная контрольная сумма) → role="alert" про контрольную сумму', async () => {
    const link = buildProgramShareLink(makeProgram('src-corrupt', 'Повреждённая', 3));
    const code = link.slice('#bb-program='.length);
    const parts = code.split('.');
    const badSum = parts[2] === '00000000' ? '00000001' : '00000000';
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    pasteShareAndParse(`#bb-program=${parts[0]}.${parts[1]}.${badSum}`);

    const alert = container.querySelector('[data-program-import-error]');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain('контрольная сумма не совпадает');
    expect(loadUserPrograms()).toHaveLength(0);
  });

  it('deep-link #bb-program=... открывает предпросмотр и импортирует программу', async () => {
    const source = makeProgram('src-deeplink', 'Программа по ссылке', 7, 2);
    const code = buildProgramShareLink(source);
    window.location.hash = code;
    const { container } = render(<PeriodizationHub initialMode="designer" />);

    await waitFor(() => expect(container.querySelector('[data-program-import-preview]')).toBeTruthy());
    expect((screen.getByLabelText('Ссылка или код программы') as HTMLTextAreaElement).value).toBe(
      code.slice('#bb-program='.length),
    );
    expect(container.querySelector('[data-program-import-preview]')?.textContent).toContain('Программа по ссылке');

    fireEvent.click(
      within(container.querySelector('[data-program-import-preview]') as HTMLElement).getByRole('button', {
        name: 'Добавить программу',
      }),
    );

    await waitFor(() => expect(loadUserPrograms()).toHaveLength(1));
    expect(loadUserPrograms()[0].meta.title).toBe('Программа по ссылке');
    expect(loadUserPrograms()[0].bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(7);
    await waitFor(() => expect(window.location.hash).toBe(''));
  });
});

describe('QualityHub — «Поделиться программой» (D-28)', () => {
  it('без программы кнопка disabled', () => {
    render(<QualityHub onBuildPlan={() => {}} />);
    expect(screen.getByRole('button', { name: 'Поделиться программой' })).toBeDisabled();
  });

  it('копирует ссылку-код программы и показывает честный статус', async () => {
    saveUserProgram(makeProgram('q-share', 'Качество Шаринг', 5, 2), 'seed');
    const toast = vi.fn();
    setToast(toast);
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    const btn = screen.getByRole('button', { name: 'Поделиться программой' });
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);

    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(1));
    const [text, title] = copyMock.mock.calls[0];
    expect(title).toBe('Программа тренировок');
    expect(text).toContain('Качество Шаринг');
    expect(text).toContain('Открывается в BodyBuildHealth');
    expect(text).toMatch(/#bb-program=v1\./);
    expect(parseProgramShareInput(text).ok).toBe(true);

    await waitFor(() =>
      expect(container.querySelector('[data-q="program-share-status"]')?.textContent).toContain(
        'скопированы в буфер обмена',
      ),
    );
    expect(toast.mock.calls.some((call) => call[1] === 'success')).toBe(true);
  });

  it('failed → честный статус об ошибке копирования', async () => {
    saveUserProgram(makeProgram('q-share-fail', 'Качество Сбой', 3), 'seed');
    copyMock.mockResolvedValueOnce('failed');
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Поделиться программой' }));

    await waitFor(() =>
      expect(container.querySelector('[data-q="program-share-status"]')?.textContent).toContain(
        'Не удалось скопировать',
      ),
    );
  });
});
