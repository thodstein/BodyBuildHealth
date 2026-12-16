/**
 * session-player-set-rest.test.tsx — отдых подхода (restSeconds) и явный 0.
 *
 * 1) `targetSets[si].restSeconds` должен задавать таймер и историю отдыха
 *    именно этого подхода, а не первого.
 * 2) Явный 0 (у подхода или упражнения) — «без отдыха»: таймер не стартует,
 *    уведомление не ставится, история отдыха не пишется.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import * as nativeBridge from '../../../../core/native-bridge';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    scheduleLocalNotificationAt: vi.fn(async () => true),
    cancelLocalNotification: vi.fn(async () => true),
    restAlarmStatus: vi.fn(async () => ({ permission: 'unsupported', exact: 'unknown' })),
    openRestAlarmSettings: vi.fn(async () => true),
  };
});

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

const timerText = (container: HTMLElement): string | null =>
  container.querySelector('[data-session="rest-floating"]')?.textContent ?? null;

const perSetRestDay = (): PlayerDay => ({
  label: 'День 1 · жим',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: [
        { weight: 80, reps: 8, rir: 2, restSeconds: 60 },
        { weight: 82.5, reps: 8, rir: 2, restSeconds: 180 },
      ],
    },
  ],
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
  vi.mocked(nativeBridge.restAlarmStatus).mockResolvedValue({ permission: 'unsupported', exact: 'unknown' });
  vi.mocked(nativeBridge.openRestAlarmSettings).mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

describe('SessionPlayer — restSeconds конкретного подхода', () => {
  it('первый подход стартует 60с, второй — 180с; история пишет 60 и 180', async () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[perSetRestDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain('01:00');
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(container.querySelector('[data-session="rest-floating"]')).toBeNull();

    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain('03:00');
    await act(async () => {
      vi.advanceTimersByTime(180_000);
    });
    expect(container.querySelector('[data-session="rest-floating"]')).toBeNull();

    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-session="exit-confirm"] [data-act="exit-save"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="cooldown-to-done"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="done-more"]') as HTMLElement);

    expect(container.textContent).toContain('История отдыха');
    expect(container.textContent).toContain('Периодов: 2');
    // Средний 120 сек = (60 + 180) / 2: история записана по фактическому отдыху подхода.
    expect(container.textContent).toContain('Средний: 120 сек');
    expect(container.textContent).toMatch(/Жим штанги лёжа1:00/);
    expect(container.textContent).toMatch(/Жим штанги лёжа3:00/);
    unmount();
  });
});

describe('SessionPlayer — явный ноль отдыха', () => {
  const silentRestDay = (exRestSec: number | undefined, setRestSeconds: number | undefined): PlayerDay => ({
    label: 'День 1 · жим',
    exercises: [
      {
        name: 'Жим штанги лёжа',
        muscleGroup: 'chest',
        ...(exRestSec !== undefined ? { restSec: exRestSec } : {}),
        targetSets: [
          {
            weight: 80,
            reps: 8,
            rir: 2,
            ...(setRestSeconds !== undefined ? { restSeconds: setRestSeconds } : {}),
          },
        ],
      },
    ],
  });

  it.each([
    ['restSeconds подхода = 0', silentRestDay(90, 0)],
    ['restSec упражнения = 0', silentRestDay(0, undefined)],
  ])('%s: таймер не стартует, уведомление не ставится, истории нет', async (_label, day) => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);
    vi.mocked(nativeBridge.scheduleLocalNotificationAt).mockClear();

    fireEvent.click(btn(container, 'OK')!);
    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });

    expect(container.querySelector('[data-session="rest-floating"]')).toBeNull();
    expect(container.querySelector('[data-session="rest-card"]')).toBeNull();
    expect(nativeBridge.scheduleLocalNotificationAt).not.toHaveBeenCalled();
    const restKey = JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || '{}');
    expect(restKey.running).toBe(false);
    expect(restKey.timerExIdx).toBe(-1);
    expect(restKey.totalSec).toBe(0);

    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-session="exit-confirm"] [data-act="exit-save"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="cooldown-to-done"]') as HTMLElement);
    const more = container.querySelector('[data-act="done-more"]') as HTMLElement | null;
    if (more) fireEvent.click(more);
    expect(container.textContent).not.toContain('История отдыха');
    unmount();
  });

  it.each([
    [45, '00:45'],
    [60, '01:00'],
  ])('restSec упражнения %i работает как раньше (%s)', async (restSec, shown) => {
    vi.useFakeTimers();
    const day: PlayerDay = {
      label: 'День 1 · жим',
      exercises: [
        {
          name: 'Жим штанги лёжа',
          muscleGroup: 'chest',
          restSec,
          targetSets: [{ weight: 80, reps: 8, rir: 2 }],
        },
      ],
    };
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);
    vi.mocked(nativeBridge.scheduleLocalNotificationAt).mockClear();

    fireEvent.click(btn(container, 'OK')!);
    expect(timerText(container)).toContain(shown);
    expect(nativeBridge.scheduleLocalNotificationAt).toHaveBeenCalled();
    unmount();
  });
});
