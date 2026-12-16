/**
 * SessionPlayer/plan-guards: AMRAP-цель не показывает 0 и пишется только с фактическими
 * повторами; силовые BW-движения (Мёртвый жук и т.п.) с весом 0 логируются без ошибки.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { SessionPlayer, targetRepsLabel, type PlayerDay } from '../SessionPlayer';
import { planIsBodyweight } from '../session-player/plan-guards';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { loadActiveSession } from '../../../../engines/workout-logger.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('planIsBodyweight — силовые BW-движения', () => {
  it('Мёртвый жук / Лодочка / Ягодичный мост при весе 0 — свой вес; штанга — нет', () => {
    expect(planIsBodyweight({ name: 'Мёртвый жук' }, 0)).toBe(true);
    expect(planIsBodyweight({ name: 'Лодочка' }, 0)).toBe(true);
    expect(planIsBodyweight({ name: 'Ягодичный мост' }, 0)).toBe(true);
    expect(planIsBodyweight({ name: 'Жим лёжа' }, 0)).toBe(false);
    expect(planIsBodyweight({ name: 'Ягодичный мост со штангой' }, 0)).toBe(false);
  });
});

describe('SessionPlayer — AMRAP-цель и фактические повторы', () => {
  const amrapDay = (): PlayerDay => ({
    label: 'День 1 · тяга',
    exercises: [
      {
        name: 'Подтягивания',
        muscleGroup: 'back',
        targetSets: [{ weight: 0, reps: 0, rir: 2, setKind: 'amrap', amrap: true }],
      },
    ],
  });

  it('цель показывает AMRAP (не 0), «Быстро» скрыт, OK без повторов даёт понятную ошибку', () => {
    const { container, unmount } = render(<SessionPlayer days={[amrapDay()]} weekNumber={1} focus="BB" />);
    startMain(container);

    expect(container.textContent).toContain('цель 0кг×AMRAP@RIR2');
    expect(btn(container, '⚡ Быстро')).toBeUndefined();
    expect(targetRepsLabel({ reps: 0, amrap: true })).toBe('AMRAP');

    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);
    expect(container.querySelector('[data-pl="log-error"]')?.textContent || '').toContain('AMRAP');
    expect(loadActiveSession()?.exercises?.[0]?.sets || []).toHaveLength(0);
    unmount();
  });

  it('ввод фактических повторов (12) пишет подход как bodyweight, не падая на reps<=0', async () => {
    const { container, unmount } = render(<SessionPlayer days={[amrapDay()]} weekNumber={1} focus="BB" />);
    startMain(container);

    const repsInput = container.querySelector('input[aria-label="повт"]') as HTMLInputElement;
    expect(repsInput).not.toBeNull();
    fireEvent.change(repsInput, { target: { value: '12' } });
    fireEvent.blur(repsInput);
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    await waitFor(() => {
      const active = loadActiveSession();
      expect(active?.exercises?.[0]?.sets || []).toHaveLength(1);
      expect(active?.exercises?.[0]?.sets?.[0]?.reps).toBe(12);
      expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(0);
      expect(active?.exercises?.[0]?.sets?.[0]?.bodyweight).toBe(true);
    });
    expect(container.querySelector('[data-pl="log-error"]')).toBeNull();
    unmount();
  });
});

describe('SessionPlayer — Мёртвый жук с весом 0 логируется', () => {
  it('OK пишет bodyweight-подход без ошибки «Вес и повторения должны быть больше 0»', async () => {
    const day: PlayerDay = {
      label: 'День 1 · кор',
      exercises: [
        {
          name: 'Мёртвый жук',
          muscleGroup: 'core',
          targetSets: [{ weight: 0, reps: 10, rir: 2 }],
        },
      ],
    };
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="BB" />);
    startMain(container);

    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);
    await waitFor(() => {
      const active = loadActiveSession();
      expect(active?.exercises?.[0]?.sets || []).toHaveLength(1);
      expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(0);
      expect(active?.exercises?.[0]?.sets?.[0]?.bodyweight).toBe(true);
    });
    expect(container.querySelector('[data-pl="log-error"]')).toBeNull();
    unmount();
  });
});
