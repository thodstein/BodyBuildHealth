/**
 * ta-technique-card-ui-2026-12.test.tsx — карточка техники упражнения ТА/стронга:
 * свёрнута по умолчанию, выбор упражнения из плана чипами, фиксированный exerciseId
 * без селектора, generic-пометка, копирование текста, без <select>/checkbox.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StrengthTechniqueCard } from '../StrengthTechniqueCard';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { getExerciseInstructions } from '../../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

let plan: StrengthSportPlan;

function makePlan(): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
  } as any);
}

function planExercises(p: StrengthSportPlan): Array<{ id: string; name: string }> {
  const out: Array<{ id: string; name: string }> = [];
  const seen = new Set<string>();
  for (const wk of p.weeksData || []) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        if (!ex?.id || seen.has(ex.id)) continue;
        seen.add(ex.id);
        out.push({ id: ex.id, name: ex.name || getExerciseInstructions(ex.id)?.name || ex.id });
      }
    }
  }
  return out;
}

beforeEach(() => {
  localStorage.clear();
  plan = makePlan();
});

afterEach(() => {
  try {
    delete (navigator as any).clipboard;
  } catch {
    /* no-op */
  }
  vi.restoreAllMocks();
});

describe('карточка техники упражнения ТА/стронга', () => {
  it('свёрнута по умолчанию; после клика показывает шаги/cue/ошибки первого упражнения', () => {
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    const card = container.querySelector('[data-ss="technique-card"]') as HTMLElement;
    expect(card).toBeTruthy();

    const exercises = planExercises(plan);
    expect(exercises.length).toBeGreaterThan(1);
    const first = exercises[0];
    const firstInstr = getExerciseInstructions(first.id)!;

    // summary свёрнутой карточки — имя выбранного упражнения
    expect(card.textContent).toContain(firstInstr.name);
    const head = screen.getByRole('button', { name: /Техника/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');

    expect(container.querySelector('[data-ss="technique-steps"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="technique-cues"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="technique-mistakes"]')).toBeTruthy();

    const text = card.textContent || '';
    expect(text).toContain(firstInstr.steps[0]);
    expect(text).toContain(firstInstr.cues[0]);
    expect(text).toContain(firstInstr.mistakes[0]);
    expect(text).toContain('Техника');
    expect(text).toContain('Cue');
    expect(text).toContain('Ошибки');
    expect(text).toContain('Источник');

    // чипы выбора упражнения — тап ≥44px
    const chips = Array.from(container.querySelectorAll('[data-ss-ex-id]')) as HTMLButtonElement[];
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(chip.style.minHeight).toBe('44px');
  });

  it('переключение на другое упражнение плана меняет контент', () => {
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    fireEvent.click(screen.getByRole('button', { name: /Техника/ }));

    const exercises = planExercises(plan);
    const first = exercises[0];
    const second = exercises[1];
    const firstInstr = getExerciseInstructions(first.id)!;
    const secondInstr = getExerciseInstructions(second.id)!;

    expect(container.textContent).toContain(firstInstr.steps[0]);

    const chip = container.querySelector(`[data-ss-ex-id="${second.id}"]`) as HTMLButtonElement;
    expect(chip).toBeTruthy();
    expect(chip.textContent).toBe(second.name);
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');

    const text = container.textContent || '';
    expect(text).toContain(secondInstr.name);
    expect(text).toContain(secondInstr.steps[0]);
    expect(text).toContain(secondInstr.cues[0]);
    expect(text).toContain(secondInstr.mistakes[0]);
    if (firstInstr.steps[0] !== secondInstr.steps[0]) {
      expect(text).not.toContain(firstInstr.steps[0]);
    }
  });

  it('exerciseId="back_squat" показывает присед со штангой без селектора', () => {
    const { container } = render(<StrengthTechniqueCard plan={plan} exerciseId="back_squat" />);
    expect(container.querySelector('[data-ss="technique-picker"]')).toBeNull();
    expect(container.querySelector('[data-ss-ex-id]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
    const instr = getExerciseInstructions('back_squat')!;
    const text = container.textContent || '';
    expect(text).toContain(instr.name);
    expect(text).toContain('Присед');
    expect(text.toLowerCase()).toContain('штанга');
    expect(text).toContain('Гриф на трапециях');
    expect(text).toContain(instr.steps[0]);
  });

  it('без <select>/checkbox; копирование передаёт текст инструкции и не падает', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const { container } = render(<StrengthTechniqueCard exerciseId="back_squat" />);
    fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();

    const copyBtn = screen.getByRole('button', { name: 'Копировать технику' });
    expect(copyBtn.style.minHeight).toBe('44px');
    fireEvent.click(copyBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const written = String(writeText.mock.calls[0][0]);
    expect(written).toContain('Техника');
    expect(written).toContain('Ошибки');
    expect(written).toContain('Источник');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Скопировано' })).toBeTruthy());
    expect(container.querySelector('[data-copy-status]')?.textContent).toBe('Скопировано');
  });

  it('неизвестный exerciseId показывает generic-пометку «нет данных каталога — общий ориентир»', () => {
    const { container } = render(<StrengthTechniqueCard exerciseId="custom_unknown_x" />);
    fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
    expect(container.querySelector('[data-ss="technique-picker"]')).toBeNull();
    const text = container.textContent || '';
    expect(text).toContain('custom_unknown_x');
    expect(text).toContain('нет данных каталога — общий ориентир');
  });

  it('без плана и exerciseId показывает ориентир по рывку', () => {
    const { container } = render(<StrengthTechniqueCard plan={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
    const snatch = getExerciseInstructions('snatch')!;
    const text = container.textContent || '';
    expect(text).toContain(snatch.name);
    expect(text).toContain(snatch.steps[0]);
    expect(container.querySelector('[data-ss="technique-picker"]')).toBeNull();
  });
});
