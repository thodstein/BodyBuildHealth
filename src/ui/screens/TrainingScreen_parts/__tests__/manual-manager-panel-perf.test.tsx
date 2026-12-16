/**
 * manual-manager-panel-perf.test.tsx — регресс-гейт производительности
 * ProgramManagerPanel:
 *  - список программ: ввод в поиск/фильтр (перерисовка панели без изменения
 *    `programs`) не пересчитывает validateProgram/computePlanQualityFor по
 *    строкам — метрики строк замемоизированы по массиву programs;
 *  - шаг «Итог»: ввод в контролируемые поля («Час начала», «Мин») не
 *    пересчитывает весь план (валидация/качество/метрики BB), а качество на
 *    одном рендере «Итога» считается без лишнего дубля.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import type {
  UserProgram,
  UserWeek,
  UserSession,
  UserBlock,
} from '../../../../engines/user-program/user-program.types';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';

const counters = vi.hoisted(() => ({
  validate: 0,
  quality: 0,
}));

vi.mock('../../../../engines/user-program/program-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/user-program/program-store')>();
  return {
    ...actual,
    validateProgram: (p: UserProgram) => {
      counters.validate += 1;
      return actual.validateProgram(p);
    },
  };
});

vi.mock('../../../../engines/manual-constructor/manual-quality.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/manual-constructor/manual-quality.engine')>();
  return {
    ...actual,
    computePlanQualityFor: (...args: Parameters<typeof actual.computePlanQualityFor>) => {
      counters.quality += 1;
      return actual.computePlanQualityFor(...args);
    },
  };
});

const EXERCISES: Array<{ name: string; muscle: string; type: 'compound' | 'isolation' }> = [
  { name: 'Жим штанги лёжа', muscle: 'chest', type: 'compound' },
  { name: 'Тяга верхнего блока', muscle: 'back', type: 'compound' },
  { name: 'Приседания со штангой', muscle: 'quads', type: 'compound' },
  { name: 'Жим гантелей сидя', muscle: 'shoulders', type: 'compound' },
  { name: 'Подъём штанги на бицепс', muscle: 'biceps', type: 'isolation' },
];

function makeBigBBProgram(weeksCount = 52): UserProgram {
  const program = createBlank('bb');
  program.meta.id = 'perf-manager-big-bb';
  program.meta.createdAt = '2026-01-01T00:00:00.000Z';
  program.meta.title = 'Большая программа';
  program.meta.weeks = weeksCount;
  program.meta.daysPerWeek = 4;
  program.meta.level = 'intermediate';
  program.meta.goal = 'hypertrophy';
  const weeks: UserWeek[] = Array.from({ length: weeksCount }, (_, wi) => {
    const sessions: UserSession[] = Array.from({ length: 4 }, (_, si) => {
      const blocks: UserBlock[] = EXERCISES.map((ex, bi) => ({
        id: `b-${wi}-${si}-${bi}`,
        type: ex.type,
        exerciseName: ex.name,
        muscle: ex.muscle,
        role: bi === 0 ? 'primary' : 'accessory',
        sets: Array.from({ length: 4 }, () => ({ reps: 8, rir: 2, weight: 80, restSec: 120 })),
      }));
      return { id: `s-${wi}-${si}`, name: `День ${si + 1}`, focus: '', dayOfWeek: si, blocks };
    });
    return {
      week: wi + 1,
      phase: wi % 5 === 4 ? 'deload' : wi % 3 === 2 ? 'intensification' : 'accumulation',
      deload: wi % 5 === 4,
      sessions,
    };
  });
  program.bb = { ...program.bb!, weeks };
  return program;
}

function resetCounters() {
  counters.validate = 0;
  counters.quality = 0;
}

function findStepperButton(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
    (b.textContent || '').includes(label),
  ) as HTMLButtonElement | undefined;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetCounters();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('ProgramManagerPanel: метрики строк не пересчитываются на перерисовку', () => {
  it('ввод в поиск (52 недели) не вызывает validateProgram/computePlanQualityFor', async () => {
    const program = makeBigBBProgram(52);
    saveUserProgram(program, 'seed');

    resetCounters();
    const { container } = render(<ProgramManagerPanelWithProvider />);
    // Первичный расчёт строк был (по одному проходу метрик на программу).
    expect(counters.validate).toBeGreaterThan(0);

    // Даём разрешиться фоновым эффектам (загрузка original-программ) и обнуляем счётчики.
    await act(async () => {
      await Promise.resolve();
    });
    resetCounters();

    const searchInput = screen.getByLabelText('Поиск программ по названию') as HTMLInputElement;
    act(() => {
      for (const value of ['Б', 'Бо', 'Бол', 'Боль', 'Больш', 'Больша']) {
        fireEvent.change(searchInput, { target: { value } });
      }
    });
    expect(counters.validate).toBe(0);
    expect(counters.quality).toBe(0);

    // Поиск работает: совпадение оставляет строку, отсутствие — пустой результат.
    fireEvent.change(searchInput, { target: { value: 'Большая' } });
    expect(container.querySelectorAll('.manual-prog-row').length).toBe(1);
    expect(counters.validate).toBe(0);
    expect(counters.quality).toBe(0);

    fireEvent.change(searchInput, { target: { value: 'Нет такой программы' } });
    expect(container.querySelectorAll('.manual-prog-row').length).toBe(0);
    expect(screen.getByText(/Ничего не найдено по фильтру/)).toBeInTheDocument();
    expect(counters.validate).toBe(0);
    expect(counters.quality).toBe(0);
  }, 30_000);
});

describe('ProgramManagerPanel: шаг «Итог» не пересчитывает план на ввод в поля', () => {
  it('ввод в «Час начала» не вызывает validateProgram/computePlanQualityFor; качество без дубля', async () => {
    const program = makeBigBBProgram(12);
    saveUserProgram(program, 'seed');
    const { container } = render(<ProgramManagerPanelWithProvider />);

    fireEvent.click(screen.getByLabelText('Открыть программу'));
    await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());
    const finalBtn = findStepperButton(container, 'Итог');
    expect(finalBtn).toBeTruthy();

    resetCounters();
    fireEvent.click(finalBtn!);
    await waitFor(() => expect(container.querySelector('.manual-final')).toBeTruthy());

    // На «Итоге» качество считается один раз; validateProgram внутри тоже
    // вызывает computePlanQualityFor — допустимо не более двух quality на validate.
    expect(counters.validate).toBeGreaterThan(0);
    expect(counters.quality).toBeLessThanOrEqual(counters.validate * 2);

    resetCounters();
    const hourInput = screen.getByLabelText('Час начала тренировки') as HTMLInputElement;
    act(() => {
      for (const value of ['1', '10', '11', '12', '13', '14']) {
        fireEvent.change(hourInput, { target: { value } });
      }
    });
    expect(hourInput.value).toBe('14');
    expect(counters.validate).toBe(0);
    expect(counters.quality).toBe(0);
  }, 30_000);
});
