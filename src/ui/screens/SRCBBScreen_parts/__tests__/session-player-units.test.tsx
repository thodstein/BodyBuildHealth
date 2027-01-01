/**
 * session-player-units.test.tsx — единицы профиля (metric/imperial) в плеере
 * тренировки: SessionPlayer, FocusSessionView, FocusAddExerciseSheet, подсказки
 * блинов/движков. Метрика остаётся байт-в-байт прежней, канон хранения — кг.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { FocusAddExerciseSheet } from '../session-player/FocusAddExerciseSheet';
import { formatPlates } from '../session-player/player-format';
import {
  inputWeightCanonical,
  inputWeightDisplay,
  localizeKgText,
  localizeSetCode,
  roundedWeightNumber,
  unitLessWeight,
  volumeLabel,
  volumeNumber,
  weightDeltaNumber,
  weightRangeNumber,
  withUnit,
} from '../session-player/player-units';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { loadActiveSession } from '../../../../engines/workout-logger.engine';
import {
  buildNextSessionPlan,
  buildWorkoutReportText,
  buildWorkoutSummary,
} from '../../../../engines/workout-summary.engine';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { getProfileUnits } from '../../../../core/profile-units';
import type { StrengthLogEntry, WorkoutLog } from '../../../../core/types';
import * as nativeBridge from '../../../../core/native-bridge';
import { toastStore } from '../../../../core/toast';
import type { NativeDictationHandlers } from '../../../../core/speech-native';

const speechMock = vi.hoisted(() => ({
  nativeSpeak: vi.fn(async () => true),
  nativeStartDictation: vi.fn(async (_lang: string, _handlers: NativeDictationHandlers) => true),
  nativeStopDictation: vi.fn(async () => {}),
}));

const platformMock = vi.hoisted(() => ({ capacitorNative: false }));

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

vi.mock('../../../../core/speech-native', () => ({ ...speechMock }));

vi.mock('../../../../core/app-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/app-platform')>();
  return { ...actual, isCapacitorNative: () => platformMock.capacitorNative };
});

vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return { ...actual, shareText: vi.fn(async () => true) };
});

const LOG_KEY = 'he_workout_log_v2';

function seedProfile(units: 'metric' | 'imperial'): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        system: { preferredUnits: units },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const mainDay = (weight = 100, reps = 5, rir = 2): PlayerDay => ({
  label: 'День 1 · присед',
  exercises: [
    {
      name: 'Приседания со штангой',
      muscleGroup: 'quads',
      restSec: 180,
      targetSets: [{ weight, reps, rir }],
    },
  ],
});

const focusDay = (): PlayerDay => ({
  label: 'День 1 · верх',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'Грудь',
      restSec: 90,
      notes: '3×8 @ 100 кг',
      targetSets: [
        { weight: 80, reps: 8, rir: 2 },
        { weight: 82.5, reps: 8, rir: 2 },
      ],
    },
    {
      name: 'Тяга штанги в наклоне',
      muscleGroup: 'Спина',
      restSec: 90,
      targetSets: [{ weight: 70, reps: 10, rir: 2 }],
    },
  ],
});

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

async function finishToDone(container: HTMLElement) {
  fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
  fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
  await act(async () => {});
  const toDone = container.querySelector('[data-act="cooldown-to-done"]') as HTMLElement | null;
  if (toDone) {
    fireEvent.click(toDone);
    await act(async () => {});
  }
}

function mkWorkoutLog(): WorkoutLog {
  return {
    id: 'w_2026-11-03',
    date: '2026-11-03',
    duration: 60,
    overallRPE: 7,
    recoveryBefore: 4,
    split: 'FullBody',
    exercises: [
      {
        id: 'w_squat',
        date: '2026-11-03',
        exerciseId: 'squat',
        exerciseName: 'Приседания со штангой',
        isCompound: true,
        weekNumber: 1,
        sets: [{ weight: 100, reps: 12, rir: 2, rpe: 8 }],
        totalVolume: 1200,
        estimated1RM: 140,
      },
    ] as StrengthLogEntry[],
  };
}

function seedHistory(weightKg = 100): void {
  localStorage.setItem(
    LOG_KEY,
    JSON.stringify([
      {
        sessionId: 'hist-1',
        date: '2026-11-01',
        focus: 'PL',
        weekNumber: 1,
        durationMin: 55,
        startTime: '18:00',
        endTime: '18:55',
        totalVolume: 3000,
        totalSets: 3,
        exercises: [
          {
            exerciseName: 'Приседания со штангой',
            pattern: 'legs',
            muscleGroup: 'quads',
            sets: [{ setNumber: 1, weightKg, reps: 5, rpe: 8, rir: 2 }],
          },
        ],
      },
    ]),
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  platformMock.capacitorNative = false;
  _resetProfileModuleStateForTests();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.mocked(nativeBridge.shareText).mockClear();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  platformMock.capacitorNative = false;
  _resetProfileModuleStateForTests();
});

describe('SessionPlayer: единицы профиля в основной части', () => {
  it('метрика: цель и ввод веса — прежние кг, запись в сессию каноническая', () => {
    seedProfile('metric');
    const { container, unmount } = render(<SessionPlayer days={[mainDay(100)]} weekNumber={1} focus="PL" />);
    startMain(container);
    expect(container.textContent).toContain('цель 100кг×5@RIR2');
    const w = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(w.value).toBe('100');
    fireEvent.change(w, { target: { value: '77' } });
    fireEvent.keyDown(window, { key: ' ' });
    expect(loadActiveSession()?.exercises[0].sets[0].weightKg).toBe(77);
    unmount();
  });

  it('империал: цель в lb, ввод 230 lb пишет канонические кг (≈104.3)', () => {
    seedProfile('imperial');
    expect(getProfileUnits()).toBe('imperial');
    const { container, unmount } = render(<SessionPlayer days={[mainDay(100)]} weekNumber={1} focus="PL" />);
    startMain(container);
    expect(container.textContent).toContain('цель 220.5lb×5@RIR2');
    const w = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(w.value).toBe('220.5');
    fireEvent.change(w, { target: { value: '230' } });
    fireEvent.keyDown(window, { key: ' ' });
    const active = loadActiveSession();
    expect(active?.exercises[0].sets).toHaveLength(1);
    expect(active?.exercises[0].sets[0].weightKg).toBeCloseTo(104.3, 1);
    unmount();
  });

  it('метрика: вес плана 103.75 не округляется (черновик и внешняя подсказка из истории)', () => {
    seedProfile('metric');
    const first = render(<SessionPlayer days={[mainDay(103.75)]} weekNumber={1} focus="PL" />);
    startMain(first.container);
    const w = first.container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(w.value).toBe('103.75');
    fireEvent.keyDown(window, { key: ' ' });
    expect(loadActiveSession()?.exercises[0].sets[0].weightKg).toBe(103.75);
    first.unmount();
    cleanup();
    localStorage.clear();

    seedHistory(103.75);
    seedProfile('metric');
    const second = render(<SessionPlayer days={[mainDay(80)]} weekNumber={1} focus="PL" />);
    startMain(second.container);
    const w2 = second.container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(w2.value).toBe('103.75');
    fireEvent.keyDown(window, { key: ' ' });
    expect(loadActiveSession()?.exercises[0].sets[0].weightKg).toBe(103.75);
    second.unmount();
  });

  it('метрика: коммит 2-знакового веса по Enter/OK не округляет кг', () => {
    seedProfile('metric');
    const { container, unmount } = render(<SessionPlayer days={[mainDay(103.75)]} weekNumber={1} focus="PL" />);
    startMain(container);
    const w = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    fireEvent.change(w, { target: { value: '105.25' } });
    fireEvent.keyDown(w, { key: 'Enter' });
    expect(w.value).toBe('105.25');
    fireEvent.click(btn(container, 'OK')!);
    expect(loadActiveSession()?.exercises[0].sets[0].weightKg).toBe(105.25);
    unmount();
  });

  it('тексты плана (разминка/заметка/техника/прогрессия): империал в lb, метрика без изменений', () => {
    const makeDay = (): PlayerDay => ({
      label: 'День 1 · план',
      warmup: '3×8 @ 100 кг',
      note: 'гантель 10-15 кг',
      fightSim: { line: 'раунд 3×3 @ 80 кг' },
      exercises: [
        {
          name: 'Жим штанги лёжа',
          muscleGroup: 'Грудь',
          restSec: 90,
          technique: 'локти 45°, 3×8 @ 100 кг',
          progressionRule: '+2.5 кг каждую неделю',
          notes: '3×8 @ 100 кг',
          targetSets: [{ weight: 100, reps: 5, rir: 2 }],
        },
      ],
    });
    seedProfile('imperial');
    const imp = render(<SessionPlayer days={[makeDay()]} weekNumber={1} focus="PL" />);
    expect(imp.container.querySelector('[data-pl="day-warmup"]')?.textContent || '').toContain('3×8 @ 220.5 lb');
    expect(imp.container.querySelector('[data-pl="day-note"]')?.textContent || '').toContain('гантель 22-33.1 lb');
    expect(imp.container.querySelector('[data-pl="day-fightsim"]')?.textContent || '').toContain(
      'раунд 3×3 @ 176.4 lb',
    );
    startMain(imp.container);
    expect(imp.container.querySelector('[data-pl="ex-technique"]')?.textContent || '').toContain('3×8 @ 220.5 lb');
    const impText = imp.container.textContent || '';
    expect(impText).toContain('+5.5 lb каждую неделю');
    expect(impText).toContain('3×8 @ 220.5 lb');
    expect(impText).not.toContain('100 кг');
    imp.unmount();
    cleanup();
    localStorage.clear();

    seedProfile('metric');
    const met = render(<SessionPlayer days={[makeDay()]} weekNumber={1} focus="PL" />);
    expect(met.container.querySelector('[data-pl="day-warmup"]')?.textContent || '').toContain('3×8 @ 100 кг');
    expect(met.container.querySelector('[data-pl="day-note"]')?.textContent || '').toContain('гантель 10-15 кг');
    expect(met.container.querySelector('[data-pl="day-fightsim"]')?.textContent || '').toContain('раунд 3×3 @ 80 кг');
    startMain(met.container);
    expect(met.container.querySelector('[data-pl="ex-technique"]')?.textContent || '').toContain('3×8 @ 100 кг');
    const metText = met.container.textContent || '';
    expect(metText).toContain('+2.5 кг каждую неделю');
    expect(metText).toContain('3×8 @ 100 кг');
    met.unmount();
  });

  it('итог imperial: nextPlan-коды/заметка и share-объём в lb', async () => {
    seedProfile('imperial');
    const { container, unmount } = render(<SessionPlayer days={[mainDay(100, 12)]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    expect(loadActiveSession()?.exercises[0].sets[0].weightKg).toBe(100);
    await finishToDone(container);
    const text = container.textContent || '';
    expect(text).toContain('220.5×12');
    expect(text).toContain('226×10');
    expect(text).toContain('+5.5 lb');
    const shareBtn = container.querySelector('[data-act="session-share"]') as HTMLElement;
    expect(shareBtn).toBeTruthy();
    fireEvent.click(shareBtn);
    expect(nativeBridge.shareText).toHaveBeenCalledTimes(1);
    const arg = vi.mocked(nativeBridge.shareText).mock.calls[0][0] as { text: string };
    expect(arg.text).toContain(volumeLabel(1200, 'imperial'));
    expect(arg.text).not.toContain('кг');
    unmount();
  });

  it('D-28: «Поделиться тренировкой» показывает тост о копировании и честную ошибку при отказе', async () => {
    const toasts: Array<{ message: string; type?: string }> = [];
    const off = toastStore.subscribe((t) => toasts.push({ message: t.message, type: t.type }));
    try {
      seedProfile('metric');
      const { container, unmount } = render(<SessionPlayer days={[mainDay(100, 12)]} weekNumber={1} focus="PL" />);
      startMain(container);
      fireEvent.click(btn(container, 'OK')!);
      await finishToDone(container);
      const shareBtn = container.querySelector('[data-act="session-share"]') as HTMLElement;
      expect(shareBtn).toBeTruthy();

      fireEvent.click(shareBtn);
      await waitFor(() =>
        expect(toasts.some((t) => t.message === 'Скопировано в буфер обмена' && t.type === 'success')).toBe(true),
      );

      // shareText вернул false (буфер недоступен) → тост об ошибке, не «скопировано».
      toasts.length = 0;
      vi.mocked(nativeBridge.shareText).mockResolvedValueOnce(false);
      fireEvent.click(shareBtn);
      await waitFor(() =>
        expect(toasts.some((t) => t.message === 'Не удалось скопировать тренировку' && t.type === 'error')).toBe(true),
      );
      unmount();
    } finally {
      off();
    }
  });

  it('история: «% от лучшего»/e1RM/prefill в lb для империала и прежние кг для метрики', () => {
    seedHistory();
    seedProfile('imperial');
    const imp = render(<SessionPlayer days={[mainDay(80)]} weekNumber={1} focus="PL" />);
    startMain(imp.container);
    const impBadge = document.querySelector('[data-pl-set-intensity]');
    expect(impBadge).toBeTruthy();
    expect(impBadge!.parentElement!.textContent || '').toContain('лучший 257.9 lb');
    expect(impBadge!.getAttribute('title') || '').toContain(
      'e1RM подхода 257.9 lb · лучший 257.9 lb (220.5×5, 2026-11-01)',
    );
    expect(imp.container.querySelector('[data-pl="set-prefill"]')?.textContent || '').toContain('220.5 lb × 5');
    imp.unmount();
    cleanup();
    localStorage.clear();
    seedHistory();
    seedProfile('metric');
    const met = render(<SessionPlayer days={[mainDay(80)]} weekNumber={1} focus="PL" />);
    startMain(met.container);
    const metBadge = document.querySelector('[data-pl-set-intensity]');
    expect(metBadge).toBeTruthy();
    expect(metBadge!.parentElement!.textContent || '').toContain('лучший 117 кг');
    expect(metBadge!.getAttribute('title') || '').toContain('e1RM подхода 117 кг · лучший 117 кг (100×5, 2026-11-01)');
    expect(met.container.querySelector('[data-pl="set-prefill"]')?.textContent || '').toContain('100 кг × 5');
    met.unmount();
  });

  it('VBT-контур: причина, кнопка применения и итог в lb; override остаётся в кг', () => {
    seedProfile('imperial');
    const day: PlayerDay = {
      label: 'День 1 · присед',
      exercises: [
        {
          name: 'Присед',
          muscleGroup: 'quads',
          restSec: 180,
          targetSets: [
            { weight: 100, reps: 5, rir: 2 },
            { weight: 100, reps: 5, rir: 2 },
            { weight: 100, reps: 5, rir: 2 },
          ],
        },
      ],
    };
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);
    const velocityInputs = screen.getAllByLabelText('скорость м/с') as HTMLInputElement[];
    fireEvent.change(velocityInputs[0], { target: { value: '0.5' } });
    fireEvent.blur(velocityInputs[0]);
    fireEvent.change(velocityInputs[1], { target: { value: '0.38' } });
    fireEvent.blur(velocityInputs[1]);

    const advice = document.querySelector('[data-pl="vbt-advice"]');
    expect(advice?.textContent || '').toContain('11 lb');
    expect(advice?.textContent || '').not.toContain(' кг');
    const apply = document.querySelector('[data-pl="vbt-apply"]') as HTMLButtonElement;
    expect(apply.textContent || '').toContain('Применить к сету 3: 209.4 lb (план 220.5)');
    fireEvent.click(apply);
    expect(document.querySelector('[data-pl="vbt-applied"]')?.textContent || '').toContain(
      'сету 3: 209.4 lb (план 220.5 lb)',
    );
    const weightInputs = screen.getAllByLabelText('вес') as HTMLInputElement[];
    expect(weightInputs[2].value).toBe('209.4');
    unmount();
  });
});

describe('FocusSessionView: единицы профиля в «Зал-фокусе»', () => {
  it('метрика: цель/поле/степпер — прежние 80/82.5 кг', () => {
    seedProfile('metric');
    localStorage.setItem('he_focus_mode_v1', '1');
    const { container, unmount } = render(<SessionPlayer days={[focusDay()]} weekNumber={1} focus="BB" />);
    startMain(container);
    expect(document.body.textContent || '').toContain('3×8 @ 100 кг');
    expect(document.body.textContent || '').toContain('гриф 20 + 25 + 5 кг/сторона');
    expect(document.querySelector('[data-session="focus-target-row"]')?.textContent || '').toContain(
      'Цель: 80 кг × 8 · RIR 2',
    );
    const wInput = document.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(wInput.value).toBe('80');
    fireEvent.click(document.querySelector('[data-act="focus-weight-plus"]') as HTMLElement);
    expect(wInput.value).toBe('82.5');
    fireEvent.click(document.querySelector('[data-act="focus-quick-plan"]') as HTMLElement);
    expect(wInput.value).toBe('80');
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    expect(loadActiveSession()?.exercises[0].sets[0].weightKg).toBe(80);
    unmount();
  });

  it('империал: цель/чипы/подсказка в lb, ввод 176.4 lb пишет канонические 80 кг', () => {
    seedProfile('imperial');
    localStorage.setItem('he_focus_mode_v1', '1');
    const { container, unmount } = render(<SessionPlayer days={[focusDay()]} weekNumber={1} focus="BB" />);
    startMain(container);

    expect(document.body.textContent || '').toContain('3×8 @ 220.5 lb');
    expect(document.body.textContent || '').toContain('гриф 44.1 lb + 55.1 + 11 lb/сторона');
    expect(document.querySelector('[data-session="focus-target-row"]')?.textContent || '').toContain(
      'Цель: 176.4 lb × 8 · RIR 2',
    );
    expect(document.querySelector('[data-act="focus-quick-plan"]')?.textContent || '').toContain('По плану 176.4×8');
    expect(document.body.textContent || '').toContain('Вес, lb');
    const wInput = document.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(wInput.value).toBe('176.4');

    // Степпер меняет канон на +2.5 кг → 82.5 кг = 181.9 lb.
    fireEvent.click(document.querySelector('[data-act="focus-weight-plus"]') as HTMLElement);
    expect(wInput.value).toBe('181.9');
    // Ввод 176.4 lb коммитится обратно в канонические 80 кг.
    fireEvent.change(wInput, { target: { value: '176.4' } });
    fireEvent.blur(wInput);
    expect((document.querySelector('input[aria-label="вес"]') as HTMLInputElement).value).toBe('176.4');
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    const active = loadActiveSession();
    expect(active?.exercises[0].sets).toHaveLength(1);
    expect(active?.exercises[0].sets[0].weightKg).toBe(80);

    // Второй подход: прошлый результат и рекомендация «следующий подход» тоже в lb.
    const targetRow = document.querySelector('[data-session="focus-target-row"]')?.textContent || '';
    expect(targetRow).toContain('Прошлый подход: 176.4×8');
    expect(document.querySelector('[data-act="focus-quick-repeat"]')?.textContent || '').toContain(
      'Как в прошлый раз 176.4×8',
    );
    const suggestion = document.querySelector('[data-session="focus-next-suggestion"]')?.textContent || '';
    expect(suggestion).toContain('Следующий подход: 176.4 lb × 8');
    expect(suggestion).toContain('Применить: 176.4 lb × 8');
    unmount();
  });

  it('метрика: цель 103.75 и коммит 105.25 не округляются до 0.1 кг', () => {
    seedProfile('metric');
    localStorage.setItem('he_focus_mode_v1', '1');
    const day: PlayerDay = {
      label: 'День 1 · жим',
      exercises: [
        {
          name: 'Жим штанги лёжа',
          muscleGroup: 'Грудь',
          restSec: 90,
          targetSets: [{ weight: 103.75, reps: 5, rir: 2 }],
        },
      ],
    };
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="BB" />);
    startMain(container);
    expect(document.querySelector('[data-session="focus-target-row"]')?.textContent || '').toContain(
      'Цель: 103.75 кг × 5 · RIR 2',
    );
    const wInput = document.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(wInput.value).toBe('103.75');
    fireEvent.change(wInput, { target: { value: '105.25' } });
    fireEvent.blur(wInput);
    expect((document.querySelector('input[aria-label="вес"]') as HTMLInputElement).value).toBe('105.25');
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    expect(loadActiveSession()?.exercises[0].sets[0].weightKg).toBe(105.25);
    unmount();
  });

  it('империал: голос «запиши 225 на 8» — 225 lb → 102.1 кг, подпись/TTS/подтверждение', async () => {
    seedProfile('imperial');
    platformMock.capacitorNative = true;
    localStorage.setItem('he_focus_mode_v1', '1');
    speechMock.nativeStartDictation.mockImplementationOnce(async (_lang, handlers) => {
      handlers.onText('запиши 225 на 8', true);
      handlers.onEnd();
      return true;
    });
    const { container, unmount } = render(<SessionPlayer days={[focusDay()]} weekNumber={1} focus="BB" />);
    startMain(container);
    await act(async () => {
      fireEvent.click(document.querySelector('[data-act="focus-voice"]') as HTMLElement);
      await Promise.resolve();
    });
    const msg = document.querySelector('[data-session="focus-voice-message"]')?.textContent || '';
    expect(msg).toContain('Записать 225.1 lb × 8');
    const confirm = document.querySelector('[data-act="voice-confirm"]')?.textContent || '';
    expect(confirm).toContain('225.1 lb×8');
    fireEvent.click(document.querySelector('[data-act="voice-confirm"]') as HTMLElement);
    const active = loadActiveSession();
    expect(active?.exercises[0].sets[0].weightKg).toBe(102.1);
    expect(active?.exercises[0].sets[0].reps).toBe(8);
    expect(speechMock.nativeSpeak).toHaveBeenCalledWith('Записано 225.1 lb на 8');
    unmount();
  });
});

describe('FocusAddExerciseSheet: единицы профиля при добавлении упражнения', () => {
  it('империал: подпись lb и ввод lb → канонические кг в onAdd', () => {
    seedProfile('imperial');
    const onAdd = vi.fn(() => true);
    const { container, unmount } = render(
      <FocusAddExerciseSheet open takenNames={[]} onClose={() => {}} onAdd={onAdd} />,
    );
    const search = container.querySelector('input[aria-label="Поиск упражнения"]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Планка' } });
    fireEvent.click(container.querySelector('[data-act="add-exercise-pick"]') as HTMLElement);
    expect(container.textContent).toContain('Вес, lb');
    const weightInput = container.querySelector('input[aria-label="Вес нового упражнения"]') as HTMLInputElement;
    expect(weightInput.value).toBe('44.1');
    for (const bad of ['abc', ',', '.']) {
      fireEvent.change(weightInput, { target: { value: bad } });
      fireEvent.click(container.querySelector('[data-act="add-exercise-confirm"]') as HTMLElement);
      expect(onAdd).not.toHaveBeenCalled();
      expect(container.querySelector('[role="alert"]')?.textContent || '').toContain(
        'Проверьте вес, повторы и число подходов',
      );
    }
    fireEvent.change(weightInput, { target: { value: '55' } });
    fireEvent.click(container.querySelector('[data-act="add-exercise-confirm"]') as HTMLElement);
    expect(onAdd).toHaveBeenCalledTimes(1);
    const arg = (onAdd.mock.calls[0] as unknown[])[0] as { weight: number };
    expect(arg.weight).toBeCloseTo(24.9, 1);
    unmount();
  });

  it('метрика: сырой ввод 103.75 не округляется; пустое поле — 0 кг (legacy)', () => {
    seedProfile('metric');
    const onAdd = vi.fn(() => true);
    const first = render(<FocusAddExerciseSheet open takenNames={[]} onClose={() => {}} onAdd={onAdd} />);
    fireEvent.change(first.container.querySelector('input[aria-label="Поиск упражнения"]') as HTMLInputElement, {
      target: { value: 'Планка' },
    });
    fireEvent.click(first.container.querySelector('[data-act="add-exercise-pick"]') as HTMLElement);
    expect(first.container.textContent).toContain('Вес, кг');
    const weightInput = first.container.querySelector('input[aria-label="Вес нового упражнения"]') as HTMLInputElement;
    expect(weightInput.value).toBe('20');
    fireEvent.change(weightInput, { target: { value: '103.75' } });
    fireEvent.click(first.container.querySelector('[data-act="add-exercise-confirm"]') as HTMLElement);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect((onAdd.mock.calls[0] as unknown[])[0]).toMatchObject({ weight: 103.75 });
    first.unmount();
    cleanup();

    const onAddEmpty = vi.fn(() => true);
    const second = render(<FocusAddExerciseSheet open takenNames={[]} onClose={() => {}} onAdd={onAddEmpty} />);
    fireEvent.change(second.container.querySelector('input[aria-label="Поиск упражнения"]') as HTMLInputElement, {
      target: { value: 'Планка' },
    });
    fireEvent.click(second.container.querySelector('[data-act="add-exercise-pick"]') as HTMLElement);
    const emptyInput = second.container.querySelector('input[aria-label="Вес нового упражнения"]') as HTMLInputElement;
    fireEvent.change(emptyInput, { target: { value: '' } });
    fireEvent.click(second.container.querySelector('[data-act="add-exercise-confirm"]') as HTMLElement);
    expect(onAddEmpty).toHaveBeenCalledTimes(1);
    expect((onAddEmpty.mock.calls[0] as unknown[])[0]).toMatchObject({ weight: 0 });
    second.unmount();
  });
});

describe('player-units: чистые форматтеры единиц', () => {
  it('localizeKgText: метрика без изменений, империал пересчитывает кг/кг/мин, диапазоны и запятые', () => {
    const metricText = 'e1RM 117 кг, +2,5 кг · держим 80 кг · 80–82.5 кг · −2.5 кг';
    expect(localizeKgText(metricText, 'metric')).toBe(metricText);
    expect(localizeKgText('e1RM 117 кг не растёт — разгрузка 90%', 'imperial')).toBe(
      'e1RM 257.9 lb не растёт — разгрузка 90%',
    );
    expect(localizeKgText('верх диапазона: +2.5 кг и −2 повтора', 'imperial')).toBe(
      'верх диапазона: +5.5 lb и −2 повтора',
    );
    expect(localizeKgText('держим 82,5 кг', 'imperial')).toBe('держим 181.9 lb');
    expect(localizeKgText('плотность 10 кг/мин · 20 кг', 'imperial')).toBe('плотность 22 lb/мин · 44.1 lb');
    // Диапазоны: оба конца конвертируются, разделитель сохраняется.
    expect(localizeKgText('80–82.5 кг', 'imperial')).toBe('176.4–181.9 lb');
    expect(localizeKgText('гантель 10-15 кг', 'imperial')).toBe('гантель 22-33.1 lb');
    expect(localizeKgText('10—15 кг', 'imperial')).toBe('22—33.1 lb');
    expect(localizeKgText('80–82,5 кг', 'imperial')).toBe('176.4–181.9 lb');
    // Знаки «+»/«−»/«-» сохраняются.
    expect(localizeKgText('−2.5 кг', 'imperial')).toBe('−5.5 lb');
    expect(localizeKgText('-2.5 кг', 'imperial')).toBe('-5.5 lb');
    expect(localizeKgText('+2.5 кг', 'imperial')).toBe('+5.5 lb');
  });

  it('localizeSetCode: метрика без изменений, империал конвертирует «80×8»/«82,5×5», «×8» не трогает', () => {
    expect(localizeSetCode('80×8', 'metric')).toBe('80×8');
    expect(localizeSetCode('×8', 'metric')).toBe('×8');
    expect(localizeSetCode('80×8', 'imperial')).toBe('176.4×8');
    expect(localizeSetCode('82,5×5', 'imperial')).toBe('181.9×5');
    expect(localizeSetCode('×8', 'imperial')).toBe('×8');
  });

  it('volumeLabel/volumeNumber: метрика — прежний toLocaleString + кг, империал — lb', () => {
    expect(volumeLabel(80, 'metric')).toBe('80 кг');
    expect(volumeNumber(1200, 'metric')).toBe((1200).toLocaleString());
    expect(volumeLabel(123.4, 'metric', { roundMetric: true })).toBe('123 кг');
    expect(volumeLabel(100, 'imperial')).toBe('220 lb');
    expect(volumeNumber(100, 'imperial')).toBe('220');
  });

  it('числовые помощники: метрика как прежде, империал в lb', () => {
    expect(unitLessWeight(82.5, 'metric')).toBe('82.5');
    expect(unitLessWeight(100, 'imperial')).toBe('220.5');
    expect(withUnit(80, 'metric')).toBe('80 кг');
    expect(withUnit(80, 'imperial')).toBe('176.4 lb');
    expect(weightRangeNumber(80, 82.5, 'metric')).toBe('80–82.5');
    expect(weightRangeNumber(80, 82.5, 'imperial')).toBe('176.4–181.9');
    expect(weightDeltaNumber(2.5, 'imperial')).toBe(5.5);
    expect(weightDeltaNumber(0, 'imperial')).toBe(0);
    expect(roundedWeightNumber(100, 'imperial')).toBe(220);
  });

  it('форматтеры ввода веса: метрика без округления, империал — lb ↔ кг', () => {
    expect(inputWeightDisplay(103.75, 'metric')).toBe(103.75);
    expect(inputWeightCanonical(105.25, 'metric')).toBe(105.25);
    expect(inputWeightDisplay(100, 'imperial')).toBe(220.5);
    expect(inputWeightCanonical(220.5, 'imperial')).toBe(100);
  });

  it('formatPlates: метрика байт-в-байт прежняя, империал — lb', () => {
    expect(formatPlates(100, 'Приседания со штангой')).toBe('2x25 + 2x15 на гриф 20 кг');
    expect(formatPlates(100, 'Приседания со штангой', 'imperial')).toBe('2x55.1 + 2x33.1 на гриф 44.1 lb');
  });

  it('nextPlan: показ в lb без мутации сырых строк, копия отчёта не двоит конверсию', () => {
    const summary = buildWorkoutSummary([mkWorkoutLog()]);
    const nextPlan = buildNextSessionPlan(summary);
    expect(nextPlan.length).toBeGreaterThan(0);
    const item = nextPlan[0];
    expect(item.from).toBe('100×12');
    expect(item.to).toBe('102.5×10');
    expect(item.note).toContain('+2.5 кг');
    const rawSnapshot = JSON.stringify(nextPlan);

    const shownFrom = localizeSetCode(item.from, 'imperial');
    const shownTo = localizeSetCode(item.to, 'imperial');
    const shownNote = localizeKgText(item.note, 'imperial');
    expect(shownFrom).toBe('220.5×12');
    expect(shownTo).toBe('226×10');
    expect(shownNote).toContain('+5.5 lb');
    expect(JSON.stringify(nextPlan)).toBe(rawSnapshot);

    const footer = ['📈 Следующая сессия:', `  ${item.name}: ${item.from} → ${item.to} (${item.note})`];
    const imperialText = buildWorkoutReportText(summary, { footer }, 'imperial');
    const imperialLine = imperialText.split('\n').find((l) => l.includes(item.name) && l.includes('→'));
    expect(imperialLine).toBeTruthy();
    expect(imperialLine).toContain('220.5×12');
    expect(imperialLine).toContain('226×10');
    expect(imperialLine).toContain('+5.5 lb');
    expect(imperialLine).not.toContain('кг');
    expect(imperialLine).not.toContain('lb lb');
    expect(JSON.stringify(nextPlan)).toBe(rawSnapshot);

    const metricText = buildWorkoutReportText(summary, { footer }, 'metric');
    const metricLine = metricText.split('\n').find((l) => l.includes(item.name) && l.includes('→'));
    expect(metricLine).toContain('100×12');
    expect(metricLine).toContain('102.5×10');
    expect(metricLine).toContain('+2.5 кг');
  });
});
