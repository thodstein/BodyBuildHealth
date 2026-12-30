import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QualityHub } from '../QualityHub';
import { CalcQualityTab, mapQualitySummaryIssues } from '../CalcQualityTab';
import { createBlank, loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { UNDO_HISTORY_KEY } from '../hooks/program-undo-history';

const PROGRAMS_KEY = 'he_user_programs';

function makeProgram(id: string, title: string, chestSets: number, weeks = 1): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.title = title;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.updatedAt = '2026-01-01T00:00:00.000Z';
  p.meta.weeks = weeks;
  p.meta.daysPerWeek = 1;
  p.meta.level = 'intermediate';
  p.meta.goal = 'hypertrophy';
  p.bb!.weeks = Array.from({ length: weeks }, (_, wi) => ({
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
  }));
  return p;
}

beforeEach(() => {
  localStorage.removeItem(PROGRAMS_KEY);
  localStorage.removeItem('he_quality_history_v1');
  localStorage.removeItem('he_bb_mev_calibration');
});

afterEach(() => {
  cleanup();
  delete (window as any).showToast;
  vi.restoreAllMocks();
  localStorage.removeItem(PROGRAMS_KEY);
  localStorage.removeItem('he_quality_history_v1');
  localStorage.removeItem('he_bb_mev_calibration');
});

describe('QualityHub — L-Q2 AutoFixQueue на реальной UserProgram', () => {
  it('низкий объём груди → фикс в очереди, diff, «Применить» сохраняет программу, «Отменить последнее» откатывает', async () => {
    saveUserProgram(makeProgram('bb-autofix', 'Авто-фикс ББ', 3, 2), 'seed');
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Авто-исправления' })).not.toBeNull();
    const fixItem = container.querySelector('[data-fix-id^="add_sets:"]') as HTMLElement | null;
    expect(fixItem).not.toBeNull();
    expect(fixItem!.textContent).toContain('Добавить подход');
    expect(fixItem!.textContent).toContain('Жим штанги лёжа');
    expect(fixItem!.textContent).toContain('Подходы: +1');
    // dayIndex из QualityFix 0-based → в UI «День 1», а не «День 0».
    expect(fixItem!.textContent).toContain('День 1');
    expect(fixItem!.textContent).not.toContain('День 0');
    // одна программа — блока сравнения нет
    expect(screen.queryByRole('table', { name: 'Сравнение программ A и B' })).toBeNull();

    fireEvent.click(within(fixItem!).getByRole('button', { name: 'Показать diff' }));
    const diffTable = screen.getByRole('table', { name: 'Diff исправления' });
    expect(diffTable.textContent).toContain('sets');
    expect(diffTable.textContent).toContain('3');
    expect(diffTable.textContent).toContain('4');

    fireEvent.click(within(fixItem!).getByRole('button', { name: 'Применить' }));
    const storedAfter = loadUserPrograms();
    expect(storedAfter).toHaveLength(1);
    expect(storedAfter[0].bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(storedAfter[0].bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(screen.getByText('Применено исправлений: 1')).not.toBeNull();

    const undoBtn = screen.getByRole('button', { name: 'Отменить последнее' });
    expect(undoBtn).not.toBeDisabled();
    fireEvent.click(undoBtn);
    const restored = loadUserPrograms();
    expect(restored[0].bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);
    expect(restored[0].bb!.weeks[1].sessions[0].blocks[0].sets).toHaveLength(3);
    expect(screen.getByText('Применено исправлений: 0')).not.toBeNull();
  });
});

describe('QualityHub — L-Q3 ProgramCompare на реальных UserProgram', () => {
  it('две программы: A = текущая, B = вторая; селектор и «Поменять A/B» переставляют стороны', async () => {
    saveUserProgram(makeProgram('cmp-alpha', 'Альфа', 3), 'seed');
    saveUserProgram(makeProgram('cmp-beta', 'Бета', 5), 'seed');
    render(<QualityHub onBuildPlan={() => {}} />);

    const table = await screen.findByRole('table', { name: 'Сравнение программ A и B' });
    expect(table.textContent).toContain('A · Бета');
    expect(table.textContent).toContain('B · Альфа');
    expect(screen.getByText('Программа A')).not.toBeNull();
    expect(screen.getByText('Программа B')).not.toBeNull();

    // селектор A: выбираем «Альфа» → A = Альфа, B = Бета (вторая программа)
    fireEvent.click(screen.getByText('Программа A').closest('button')!);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByText('Альфа'));
    const picked = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(picked.textContent).toContain('A · Альфа');
    expect(picked.textContent).toContain('B · Бета');

    fireEvent.click(screen.getByRole('button', { name: 'Поменять A/B' }));
    const swapped = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(swapped.textContent).toContain('A · Бета');
    expect(swapped.textContent).toContain('B · Альфа');
  });

  it('пикер A/B: выбор программы с другой стороны — своп, дублей нет, «Поменять A/B» работает', async () => {
    saveUserProgram(makeProgram('cmp2-alpha', 'Альфа', 3), 'seed');
    saveUserProgram(makeProgram('cmp2-beta', 'Бета', 5), 'seed');
    render(<QualityHub onBuildPlan={() => {}} />);

    await screen.findByRole('table', { name: 'Сравнение программ A и B' });
    const columns = () => {
      const table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
      const headers = within(table).getAllByRole('columnheader');
      return { a: headers[1].textContent, b: headers[2].textContent };
    };
    expect(columns()).toEqual({ a: 'A · Бета', b: 'B · Альфа' });

    // Пикер B: выбираем «Бета», которая сейчас в A → авто-своп, а не дубль.
    fireEvent.click(screen.getByText('Программа B').closest('button')!);
    let dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByText('Бета'));
    expect(columns()).toEqual({ a: 'A · Альфа', b: 'B · Бета' });

    // «Поменять A/B» — не no-op.
    fireEvent.click(screen.getByRole('button', { name: 'Поменять A/B' }));
    expect(columns()).toEqual({ a: 'A · Бета', b: 'B · Альфа' });

    // Пикер A: выбираем «Альфа» (сейчас в B) → своп, а не дубль.
    fireEvent.click(screen.getByText('Программа A').closest('button')!);
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByText('Альфа'));
    expect(columns()).toEqual({ a: 'A · Альфа', b: 'B · Бета' });

    // Повторный выбор того же значения на той же стороне — no-op.
    fireEvent.click(screen.getByText('Программа A').closest('button')!);
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByText('Альфа'));
    expect(columns()).toEqual({ a: 'A · Альфа', b: 'B · Бета' });
  });
});

describe('QualityHub — undo-стек привязан к выбранной программе', () => {
  it('фикс на A → переключение на B сбрасывает undo: отмена disabled, A не откатывается, B не тронута', async () => {
    saveUserProgram(makeProgram('bb-undo-b', 'Программа Бета', 25, 1), 'seed');
    saveUserProgram(makeProgram('bb-undo-a', 'Программа Альфа', 3, 1), 'seed');
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Авто-исправления' })).not.toBeNull();
    const fixItem = container.querySelector('[data-fix-id^="add_sets:"]') as HTMLElement | null;
    expect(fixItem).not.toBeNull();
    fireEvent.click(within(fixItem!).getByRole('button', { name: 'Применить' }));
    expect(screen.getByText('Применено исправлений: 1')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Отменить последнее' })).not.toBeDisabled();

    // Переключаем программу в селекторе CalcQualityTab на «Бета».
    fireEvent.click(screen.getByText('Программа').closest('button')!);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Программа Бета/ }));

    await waitFor(() => {
      expect(container.querySelector('[data-fix-id^="remove_sets:"]')).not.toBeNull();
    });
    expect(screen.queryByText('Применено исправлений: 1')).toBeNull();
    expect(screen.getByText('Применено исправлений: 0')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Отменить последнее' })).toBeDisabled();

    // A осталась с применённым фиксом (3 → 4 подхода), B не откатывалась и не менялась (25).
    const stored = loadUserPrograms();
    const a = stored.find((p) => p.meta.id === 'bb-undo-a')!;
    const b = stored.find((p) => p.meta.id === 'bb-undo-b')!;
    expect(a.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(b.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(25);
  });
});

describe('QualityHub — отказ trySaveUserProgram и лимит 30', () => {
  it('QuotaExceededError на he_user_programs: error-toast с причиной, очередь и счётчик без изменений', async () => {
    saveUserProgram(makeProgram('bb-quota', 'Квота', 3, 1), 'seed');
    const toastSpy = vi.fn();
    (window as any).showToast = toastSpy;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Авто-исправления' })).not.toBeNull();
    const fixItem = container.querySelector('[data-fix-id^="add_sets:"]') as HTMLElement | null;
    expect(fixItem).not.toBeNull();

    const realSetItem = localStorage.setItem.bind(localStorage);
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROGRAMS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      fireEvent.click(within(fixItem!).getByRole('button', { name: 'Применить' }));
    } finally {
      setItemSpy.mockRestore();
    }

    const errorCall = toastSpy.mock.calls.find((call) => call[1] === 'error');
    expect(errorCall).toBeTruthy();
    expect(String(errorCall![0])).toContain('Авто-исправление не сохранено');
    expect(String(errorCall![0])).toMatch(/хранилищ/);
    // Ложного «✅ сохранено» быть не должно.
    expect(toastSpy.mock.calls.some((call) => String(call[0]).includes('✅'))).toBe(false);

    expect(screen.getByText('Применено исправлений: 0')).not.toBeNull();
    expect(container.querySelector('[data-fix-id^="add_sets:"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Отменить последнее' })).toBeDisabled();
    expect(loadUserPrograms()[0].bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);
  });

  it('evictedIds: вытесненная при лимите 30 программа чистится, warning-toast сообщает число', async () => {
    const programs = Array.from({ length: 31 }, (_, i) => {
      const p = makeProgram(`evict-${i}`, `Программа ${i}`, 3, 1);
      p.meta.updatedAt = `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`;
      return p;
    });
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify(programs));
    const historyKey = `${UNDO_HISTORY_KEY}:evict-1`;
    localStorage.setItem(historyKey, JSON.stringify({ past: ['{}'], future: [] }));

    const toastSpy = vi.fn();
    (window as any).showToast = toastSpy;
    const { container } = render(<QualityHub onBuildPlan={() => {}} />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Авто-исправления' })).not.toBeNull();

    // Выбранной evict-0 уже нет в хранилище: сохранение фикса добавляет её как новую
    // и вытесняет самую старую (evict-1) из 30 оставшихся.
    const rows = JSON.parse(localStorage.getItem(PROGRAMS_KEY) || '[]');
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify(rows.filter((p: UserProgram) => p.meta.id !== 'evict-0')));

    const fixItem = container.querySelector('[data-fix-id^="add_sets:"]') as HTMLElement | null;
    expect(fixItem).not.toBeNull();
    fireEvent.click(within(fixItem!).getByRole('button', { name: 'Применить' }));

    const warningCall = toastSpy.mock.calls.find((call) => call[1] === 'warning');
    expect(warningCall).toBeTruthy();
    expect(String(warningCall![0])).toContain('Лимит 30');
    expect(String(warningCall![0])).toContain('1');
    expect(localStorage.getItem(historyKey)).toBeNull();
    const storedIds = loadUserPrograms().map((p) => p.meta.id);
    expect(storedIds).toHaveLength(30);
    expect(storedIds).toContain('evict-0');
    expect(storedIds).not.toContain('evict-1');
  });
});

describe('CalcQualityTab — onQualitySummary: строковые analysis.issues', () => {
  it('mapQualitySummaryIssues: строки → { message }, объекты V2 сохраняют поля', () => {
    const mapped = mapQualitySummaryIssues([
      '⚠ chest: пик 30 выше MRV (20)',
      {
        id: 'vol_low_chest',
        severity: 'warning',
        message: 'chest: 3 сета/нед < MEV (8)',
        muscle: 'chest',
        category: 'volume',
        fix: 'Добавить 5 сетов/нед',
      },
    ]);
    expect(mapped).toHaveLength(2);
    expect(mapped[0]).toEqual({ message: '⚠ chest: пик 30 выше MRV (20)' });
    expect(mapped[1]).toMatchObject({
      id: 'vol_low_chest',
      severity: 'warning',
      message: 'chest: 3 сета/нед < MEV (8)',
      muscle: 'chest',
      category: 'volume',
      fix: 'Добавить 5 сетов/нед',
    });
  });

  it('ARM-программа (V2 = null): onQualitySummary получает непустые message из analysis.issues', async () => {
    const arm = createBlank('arm');
    arm.meta.id = 'arm-summary-issues';
    arm.meta.title = 'Арм-программа';
    arm.meta.weeks = 1;
    arm.meta.daysPerWeek = 3;
    arm.arm!.weeks[0].sessions[0].blocks = [
      {
        id: 'arm-block-1',
        type: 'compound',
        exerciseName: 'Жим штанги лёжа',
        muscle: 'chest',
        role: 'primary',
        sets: Array.from({ length: 3 }, () => ({ reps: 8, rir: 2, weight: 60, restSec: 120 })),
      },
    ];
    saveUserProgram(arm, 'seed');
    const onQualitySummary = vi.fn();
    render(<CalcQualityTab onBuildPlan={() => {}} onQualitySummary={onQualitySummary} />);

    await waitFor(() => expect(onQualitySummary).toHaveBeenCalled());
    const last = onQualitySummary.mock.calls[onQualitySummary.mock.calls.length - 1][0] as {
      issues: { message: string }[];
    };
    expect(last.issues.length).toBeGreaterThan(0);
    expect(last.issues.every((i) => typeof i.message === 'string' && i.message.trim().length > 0)).toBe(true);
  });
});
