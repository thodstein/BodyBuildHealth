/**
 * manual-manager-panel-final-checklist.test.tsx — шаг «Итог» менеджера программ:
 *  - счётчик упражнений видит combat (раньше падал в hybrid-fallback → 0);
 *  - чек-лист `hasWeeks/hasEmpty/hasDeload` учитывает arm/combat/hybrid/PL:
 *    делод-неделя у arm/combat не показывает «Рекомендуется».
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProgramManagerPanelWithProvider } from '../ProgramManagerPanel';
import { createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

function fillBlock(id: string, name: string): UserWeek['sessions'][number]['blocks'][number] {
  return {
    id: id + '-b1',
    type: 'compound',
    exerciseName: name,
    muscle: 'chest',
    role: 'primary',
    sets: [{ reps: 8, rir: 2, weight: 60, restSec: 120 }],
  };
}

function makeWeeks(count: number, opts: { deloadWeek?: number; blocksPerSession?: number } = {}): UserWeek[] {
  const blocksPerSession = opts.blocksPerSession ?? 1;
  return Array.from({ length: count }, (_, wi) => {
    const weekNo = wi + 1;
    const deload = weekNo === opts.deloadWeek;
    return {
      week: weekNo,
      phase: deload ? ('deload' as const) : ('accumulation' as const),
      deload,
      sessions: [
        {
          id: `s-${weekNo}`,
          name: 'День 1',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: Array.from({ length: blocksPerSession }, (_, bi) =>
            fillBlock(`b-${weekNo}-${bi}`, bi === 0 ? 'Жим лёжа' : 'Тяга верхнего блока'),
          ),
        },
      ],
    };
  });
}

function makeDirectionProgram(
  direction: 'arm' | 'combat',
  id: string,
  weeks: UserWeek[],
  metaWeeks: number,
): UserProgram {
  const p = createBlank(direction);
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = direction === 'arm' ? 'Арм программа' : 'Программа единоборств';
  p.meta.weeks = metaWeeks;
  p.meta.daysPerWeek = 1;
  if (direction === 'arm') p.arm = { ...p.arm!, weeks };
  else p.combat = { ...p.combat!, weeks };
  return p;
}

function findStepperButton(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('.manual-stepper button')).find((b) =>
    (b.textContent || '').includes(label),
  ) as HTMLButtonElement | undefined;
}

async function openFinal(program: UserProgram): Promise<HTMLElement> {
  saveUserProgram(program, 'seed');
  const { container } = render(<ProgramManagerPanelWithProvider />);
  fireEvent.click(screen.getByLabelText('Открыть программу'));
  await waitFor(() => expect(container.querySelector('.manual-constructor--editor')).toBeTruthy());
  const finalBtn = findStepperButton(container, 'Итог');
  expect(finalBtn, 'нет кнопки шага Итог').toBeTruthy();
  fireEvent.click(finalBtn!);
  await waitFor(() => expect(container.querySelector('.manual-final')).toBeTruthy());
  return container;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('ProgramManagerPanel «Итог»: направление arm/combat', () => {
  it('combat-программа с упражнениями: счётчик упражнений > 0', async () => {
    const program = makeDirectionProgram('combat', 'final-combat-count', makeWeeks(1, { blocksPerSession: 2 }), 1);
    await openFinal(program);

    const counter = screen.getByText(/📝 Упражнений:/);
    const match = counter.textContent?.match(/Упражнений:\s*(\d+)/);
    expect(match).toBeTruthy();
    expect(Number(match![1])).toBe(2);
    expect(counter.textContent).not.toMatch(/Упражнений:\s*0\b/);
  }, 30_000);

  it('arm с делод-неделей: «Делод: Есть», не «Рекомендуется»', async () => {
    const weeks = makeWeeks(6, { deloadWeek: 6 });
    const program = makeDirectionProgram('arm', 'final-arm-deload', weeks, 8);
    const container = await openFinal(program);

    const label = screen.getByText('Делод');
    expect(label.parentElement?.textContent).toContain('Есть');
    expect(container.textContent).not.toContain('Рекомендуется для 8 нед');
  }, 30_000);

  it('combat с делод-неделей: «Делод: Есть», не «Рекомендуется»', async () => {
    const weeks = makeWeeks(6, { deloadWeek: 6 });
    const program = makeDirectionProgram('combat', 'final-combat-deload', weeks, 8);
    const container = await openFinal(program);

    const label = screen.getByText('Делод');
    expect(label.parentElement?.textContent).toContain('Есть');
    expect(container.textContent).not.toContain('Рекомендуется для 8 нед');
  }, 30_000);
});
