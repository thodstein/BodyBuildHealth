/**
 * session-player-perf.test.tsx — «проведение тренировки» не тормозит:
 *  - числа подхода (вес/повторы) живут в локальном черновике SetNumberField и
 *    не перерисовывают SessionPlayer на каждый символ;
 *  - отдых/часы сессии тикают в листовых компонентах, а не state'ом родителя;
 *  - localStorage таймера отдыха пишется на переходах, не каждую секунду;
 *  - завершённая тренировка сразу пушит homescreen-виджеты;
 *  - оценка техники 3..5 ставится в плеере и переживает правку веса.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { SetNumberField } from '../session-player/SetNumberField';
import { ItemCountdownTimer } from '../session-player/ItemCountdownTimer';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import {
  addExerciseToSession,
  localIsoDate,
  loadActiveSession,
  logSet,
  saveActiveSession,
  startSession,
} from '../../../../engines/workout-logger.engine';
import { ACTIVE_PLAN_DAY_KEY, readActivePlanDay, writeActivePlanDay } from '../../../../core/active-plan-day';
import * as widgetSync from '../../../native/widget-sync';
import * as nativeBridge from '../../../../core/native-bridge';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

// Уведомление об отдыхе: тест проверяет только контракт вызова (id/тексты),
// системный планировщик в jsdom не нужен. Разрешения подменяются по тестам:
// по умолчанию — web (unsupported), чтобы баннер не появлялся.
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

const plannedDay = (): PlayerDay => ({
  label: 'День 1 · жим',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: [
        { weight: 80, reps: 8, rir: 2 },
        { weight: 82.5, reps: 8, rir: 2 },
      ],
    },
  ],
});

const singleSetDay = (): PlayerDay => ({
  label: 'День 1 · жим',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: [{ weight: 80, reps: 8, rir: 2 }],
    },
  ],
});

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

const restWrites = (keys: string[]) => keys.filter((k) => k === 'he_workout_rest_timer_v1');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
  // Разрешения уведомлений — web по умолчанию (баннера нет); тесты баннера
  // переопределяют статус явно.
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

describe('SetNumberField — черновик без setState родителя', () => {
  it('change не коммитит, blur коммитит один раз с числом', () => {
    const onCommit = vi.fn();
    const onDraft = vi.fn();
    const { container } = render(<SetNumberField value={80} onCommit={onCommit} onDraft={onDraft} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '85.5' } });
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe('85.5');

    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(85.5);
  });

  it('Enter коммитит один раз', () => {
    const onCommit = vi.fn();
    const { container } = render(<SetNumberField value={80} onCommit={onCommit} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(90);
  });

  it('пустое значение откатывается к внешнему и не коммитит', () => {
    const onCommit = vi.fn();
    const { container } = render(<SetNumberField value={80} onCommit={onCommit} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe('80');
  });

  it('внешнее значение обновляет черновик (степпер/пульт)', () => {
    const onCommit = vi.fn();
    const { container, rerender } = render(<SetNumberField value={80} onCommit={onCommit} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(input.value).toBe('80');

    rerender(<SetNumberField value={100} onCommit={onCommit} ariaLabel="вес" />);
    expect(input.value).toBe('100');
  });
});

describe('SessionPlayer — изолированные таймеры', () => {
  const player = readFileSync('src/ui/screens/SRCBBScreen_parts/SessionPlayer.tsx', 'utf8');

  it("секунды таймеров не живут state'ом родителя (иначе тик = рендер всего дерева)", () => {
    expect(player).not.toMatch(/const \[timerSec, setTimerSec\]/);
    expect(player).not.toMatch(/const \[sessionTimerSec, setSessionTimerSec\]/);
    expect(player).not.toMatch(/const \[interExTimerSec, setInterExTimerSec\]/);
    expect(player).toContain('InterExTimerCard');
    expect(player).not.toContain('remainingSec: timerSec');
    expect(player).not.toContain('}, [phase, timerSec,');
  });

  it('секунды разминки/заминки тикают в листе, а не state родителя', () => {
    // Секунды в state родителя означали ререндер всего плеера раз в секунду.
    expect(player).not.toMatch(/const \[warmupTimer, setWarmupTimer\] = useState<\{[^}]*remaining/);
    expect(player).not.toMatch(/const \[coolTimer, setCoolTimer\] = useState<\{[^}]*remaining/);
    expect(player).not.toMatch(/setWarmupTimer\(\(p\)/);
    expect(player).not.toMatch(/setCoolTimer\(\(p\)/);
    expect(player).not.toContain('warmupTimer!.remaining');
    expect(player).not.toContain('coolTimer!.remaining');
    expect(player).toContain('<ItemCountdownTimer');
  });

  it('отдых пишется в localStorage на переходах, а не каждый тик', async () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const keys: string[] = [];
    const original = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      keys.push(key);
      original(key, value);
    });

    // Первый подход стартует отдых (автостарт включён по умолчанию).
    fireEvent.click(btn(container, 'OK')!);
    await act(async () => {
      vi.advanceTimersByTime(10000);
    });

    expect(restWrites(keys).length).toBeGreaterThan(0);
    expect(restWrites(keys).length).toBeLessThanOrEqual(3);
    // Счётчик реально идёт: отдых из плана (`restSec: 90`) важнее пресета − 10с = 01:20.
    const strip = container.querySelector('[data-session="rest-strip"]');
    expect(strip?.textContent).toContain('01:20');
    unmount();
  });

  it('ввод веса не пишет активную сессию и таймер на каждый символ', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const keys: string[] = [];
    const original = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      keys.push(key);
      original(key, value);
    });

    const weight = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '8' } });
    fireEvent.change(weight, { target: { value: '85' } });
    fireEvent.change(weight, { target: { value: '85.5' } });

    expect(keys.filter((k) => k === 'he_workout_active_v1' || k === 'he_workout_rest_timer_v1')).toHaveLength(0);
    expect(weight.value).toBe('85.5');
    unmount();
  });

  it('ввод RIR/RPE/скорости не пишет активную сессию, а OK пишет видимое значение', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const keys: string[] = [];
    const original = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      keys.push(key);
      original(key, value);
    });

    const rir = container.querySelector('input[aria-label="RIR факт"]') as HTMLInputElement;
    const rpe = container.querySelector('input[aria-label="RPE"]') as HTMLInputElement;
    const velocity = container.querySelector('input[aria-label="скорость м/с"]') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '2' } });
    fireEvent.change(rpe, { target: { value: '8' } });
    fireEvent.change(velocity, { target: { value: '0.8' } });

    // Ни одного автосейва на символ: значения живут в локальном черновике.
    expect(keys.filter((k) => k === 'he_workout_active_v1')).toHaveLength(0);
    expect(rir.value).toBe('2');
    expect(rpe.value).toBe('8');
    expect(velocity.value).toBe('0.8');

    // OK до blur обязан записать ровно то, что видно в полях.
    fireEvent.click(btn(container, 'OK')!);
    const set = loadActiveSession()?.exercises?.[0]?.sets?.[0];
    expect(set?.rir).toBe(2);
    expect(set?.rpe).toBe(8);
    expect(set?.velocityMs).toBe(0.8);
    unmount();
  });
});

describe('ItemCountdownTimer — секунды тикают в листе', () => {
  it('по окончании один раз зовёт onComplete', async () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const { container, unmount } = render(
      <ItemCountdownTimer
        timer={{ i: 0, j: 0, endsAt: Date.now() + 3000, total: 3 }}
        variant="warmup"
        onComplete={onComplete}
      />,
    );
    expect(container.textContent).toContain('3с');

    await act(async () => {
      vi.advanceTimersByTime(3500);
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
    unmount();
  });
});

describe('SessionPlayer — завершение пушит виджеты', () => {
  it('после сохранённой тренировки оба виджета обновляются', async () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    // Автосейв подхода тоже пушит (троттлинг) — его вызовы не считаем.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    vi.clearAllMocks();

    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-session="exit-confirm"] [data-act="exit-save"]') as HTMLElement);

    expect(loadActiveSession()).toBeNull();
    await vi.waitFor(() => {
      expect(widgetSync.pushWorkoutWidget).toHaveBeenCalled();
      expect(widgetSync.pushTrainingWidget).toHaveBeenCalled();
    });
    unmount();
  });
});

describe('SessionPlayer — оценка техники 3..5', () => {
  it('оценка 4 переживает правку веса (не теряется в he_workout_active_v1)', () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    fireEvent.click(container.querySelector('[data-act="set-technique-4"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    let active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(4);

    // Правка уже записанного подхода: меняем вес и пишем снова.
    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    const weight = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '85' } });
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(85);
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(4);
    unmount();
  });

  it('оценка с нативного виджета не стирается правкой веса', () => {
    const day = singleSetDay();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);

    act(() => {
      window.dispatchEvent(
        new CustomEvent('he-workout-widget-set', {
          detail: { exerciseName: day.exercises[0].name, weight: 80, reps: 8, rir: 2, technique: 4, handled: false },
        }),
      );
    });
    expect(
      JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null')?.exercises?.[0]?.sets?.[0]?.techniqueScore,
    ).toBe(4);

    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    fireEvent.change(container.querySelector('input[aria-label="вес"]') as HTMLInputElement, {
      target: { value: '85' },
    });
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(85);
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(4);
    unmount();
  });

  it('тап «3» пишет techniqueScore 3, шкала 1/2 не предлагается, легенда на месте', () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    expect(container.textContent).toContain('Оценка техники: 5 — чисто · 4 — мелкие ошибки · 3 — заметные ошибки');
    expect(container.querySelectorAll('[data-pl="set-technique"] button')).toHaveLength(3);
    expect(container.querySelector('[data-act="set-technique-1"]')).toBeNull();
    expect(container.querySelector('[data-act="set-technique-2"]')).toBeNull();

    const three = container.querySelector('[data-act="set-technique-3"]') as HTMLElement;
    fireEvent.click(three);
    expect(three.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(btn(container, 'OK')!);
    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(3);
    // Дата живой сессии — сегодняшняя, ключ действительно тот.
    expect(active?.date).toBe(localIsoDate());
    unmount();
  });

  it('тап техники в правке уже записанного сета сохраняется без повторного OK', () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    expect(JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null')?.exercises?.[0]?.sets?.[0]).toBeTruthy();

    // Открываем правку записанного сета и ставим оценку 3 — она должна уйти
    // в живую сессию сразу, а не ждать следующего «✓».
    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="set-technique-3"]') as HTMLElement);

    let active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(3);

    // Повторный тап снимает оценку (0 = clear) и тоже сохраняется сразу.
    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="set-technique-3"]') as HTMLElement);
    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBeUndefined();
    unmount();
  });
});

describe('SessionPlayer — точный день живой сессии', () => {
  const twoDays = (): PlayerDay[] => [
    plannedDay(),
    {
      label: 'День 2 · присед',
      exercises: [
        {
          name: 'Приседания со штангой',
          muscleGroup: 'quads',
          restSec: 120,
          targetSets: [{ weight: 100, reps: 5, rir: 2 }],
        },
      ],
    },
  ];

  it('старт пишет dayIndex своей сессии, завершение снимает запись', () => {
    const { container, unmount } = render(
      <SessionPlayer days={twoDays()} weekNumber={1} focus="BB" initialDayIndex={1} />,
    );
    startMain(container);

    const started = loadActiveSession()!;
    expect(readActivePlanDay(started.sessionId)).toMatchObject({ dayIndex: 1, date: started.date });

    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-session="exit-confirm"] [data-act="exit-save"]') as HTMLElement);

    expect(readActivePlanDay(started.sessionId)).toBeNull();
    unmount();
  });

  it('продолжение сохраняет день САМОЙ сессии, а не текущий день плеера', () => {
    // Сохранённая сегодня сессия с подходом: карточка «Продолжить» активна.
    let saved = startSession('Сохранённая', 1);
    saved = addExerciseToSession(saved, {
      id: 'bench',
      name: 'Жим штанги лёжа',
      pattern: 'chest',
      muscleGroup: 'chest',
    });
    saved = logSet(saved, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
    expect(saveActiveSession(saved, 1)).toBe(true);
    // Сессию начали на дне 0 (жим), а плеер открыт на дне 1 (присед).
    writeActivePlanDay(saved.sessionId, 0, saved.date);

    const { container, unmount } = render(
      <SessionPlayer days={twoDays()} weekNumber={1} focus="BB" initialDayIndex={1} />,
    );
    fireEvent.click(container.querySelector('[data-act="resume-go"]') as HTMLElement);

    expect(loadActiveSession()?.sessionId).toBe(saved.sessionId);
    // День не переписан выбором вкладки; подход остался у своего упражнения.
    expect(readActivePlanDay(saved.sessionId)?.dayIndex).toBe(0);
    const active = loadActiveSession()!;
    expect(active.exercises[0].exerciseName).toBe('Жим штанги лёжа');
    expect(active.exercises[0].sets).toHaveLength(1);
    expect(active.exercises[0].sets[0].weightKg).toBe(80);
    unmount();
  });

  it('пустое завершение снимает только свой день и не трогает чужой', () => {
    const foreign = {
      sessionId: 'sess_foreign_day',
      date: localIsoDate(),
      dayIndex: 0,
      updatedAt: Date.now(),
    };
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    const own = loadActiveSession()!;
    expect(readActivePlanDay(own.sessionId)).not.toBeNull();
    // Чужая запись в ключе не должна пострадать от завершения своей пустой сессии.
    localStorage.setItem(ACTIVE_PLAN_DAY_KEY, JSON.stringify(foreign));
    fireEvent.click(btn(container, '⏹ Завершить')!);
    expect(readActivePlanDay(foreign.sessionId)).not.toBeNull();
    expect(readActivePlanDay(own.sessionId)).toBeNull();
    unmount();
  });
});

describe('SessionPlayer — фокус упражнения из нативного виджета', () => {
  // Один день с двумя упражнениями: фокус должен открыть именно второе.
  const focusDays = (): PlayerDay[] => [
    {
      label: 'День 1 · жим и присед',
      exercises: [
        {
          name: 'Жим штанги лёжа',
          muscleGroup: 'chest',
          restSec: 90,
          targetSets: [{ weight: 80, reps: 8, rir: 2 }],
        },
        {
          name: 'Приседания со штангой',
          muscleGroup: 'quads',
          restSec: 120,
          targetSets: [{ weight: 100, reps: 5, rir: 2 }],
        },
      ],
    },
  ];

  it('раскрывает упражнение из he:focus-exercise и съедает ключ', async () => {
    sessionStorage.setItem('he:focus-exercise', 'Приседания со штангой');
    const { container, unmount } = render(<SessionPlayer days={focusDays()} weekNumber={1} focus="BB" />);
    startMain(container);

    await vi.waitFor(() => {
      // Второе упражнение раскрыто: свёрнутой строки-цели у него больше нет.
      expect(container.querySelectorAll('[data-pl="ex-summary"]')).toHaveLength(0);
    });
    expect(container.textContent).toContain('цель 100кг×5@RIR2');
    expect(sessionStorage.getItem('he:focus-exercise')).toBeNull();
    unmount();
  });

  it('поздний фокус: ключ, пришедший после входа в main, открывается по событию', async () => {
    const { container, unmount } = render(<SessionPlayer days={focusDays()} weekNumber={1} focus="BB" />);
    startMain(container);
    // До события второе упражнение свёрнуто.
    expect(container.querySelectorAll('[data-pl="ex-summary"]').length).toBe(1);

    sessionStorage.setItem('he:focus-exercise', 'Приседания со штангой');
    await act(async () => {
      window.dispatchEvent(new Event('he-workout-focus-exercise'));
    });

    await vi.waitFor(() => {
      expect(container.querySelectorAll('[data-pl="ex-summary"]')).toHaveLength(0);
    });
    expect(container.textContent).toContain('цель 100кг×5@RIR2');
    expect(sessionStorage.getItem('he:focus-exercise')).toBeNull();
    unmount();
  });

  it('неизвестное упражнение просто съедает ключ, не раскрывая чужих', async () => {
    sessionStorage.setItem('he:focus-exercise', 'Упражнение вне плана');
    const { container, unmount } = render(<SessionPlayer days={focusDays()} weekNumber={1} focus="BB" />);
    startMain(container);

    await vi.waitFor(() => expect(sessionStorage.getItem('he:focus-exercise')).toBeNull());
    // Второе упражнение осталось свёрнутым — открыт только текущий первый сет.
    expect(container.querySelectorAll('[data-pl="ex-summary"]')).toHaveLength(1);
    unmount();
  });
});

describe('SessionPlayer — пауза тренировки', () => {
  it('кнопка паузы останавливает часы и показывает баннер, resume продолжает', async () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    await act(async () => {
      vi.advanceTimersByTime(65000);
    });
    expect(container.querySelector('[data-act="session-timer"]')?.textContent).toContain('01:05');

    const pause = container.querySelector('[data-act="session-pause"]') as HTMLElement;
    expect(pause).not.toBeNull();
    fireEvent.click(pause);
    expect(container.textContent).toContain('Тренировка на паузе');
    expect(pause.getAttribute('aria-pressed')).toBe('true');

    // Пауза не идёт в длительность: часы стоят, пока идёт время.
    await act(async () => {
      vi.advanceTimersByTime(30000);
    });
    expect(container.querySelector('[data-act="session-timer"]')?.textContent).toContain('01:05');

    fireEvent.click(container.querySelector('[data-act="session-pause"]') as HTMLElement);
    expect(container.textContent).not.toContain('Тренировка на паузе');

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(container.querySelector('[data-act="session-timer"]')?.textContent).toContain('01:10');
    unmount();
  });

  it('пауза пишется в часы сессии и переживает перезапуск', async () => {
    vi.useFakeTimers();
    const first = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(first.container);
    await act(async () => {
      vi.advanceTimersByTime(65000);
    });

    fireEvent.click(first.container.querySelector('[data-act="session-pause"]') as HTMLElement);
    const paused = JSON.parse(localStorage.getItem('he_workout_clock_v1') || 'null');
    expect(paused).toMatchObject({ paused: true, runningSince: null });
    // База — прожитые 65 с, а не 0: после reopen длительность не начинается заново.
    expect(paused.baseSec).toBeGreaterThanOrEqual(64);
    expect(paused.baseSec).toBeLessThanOrEqual(66);

    // «Android убил WebView»: экран размонтирован, живая сессия и часы остались.
    first.unmount();
    const second = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);
    // Восстановленная пауза: баннер и те же 01:05, а не wall-clock с паузой.
    expect(second.container.textContent).toContain('Тренировка на паузе');
    expect(second.container.querySelector('[data-act="session-timer"]')?.textContent).toContain('01:05');

    fireEvent.click(second.container.querySelector('[data-act="session-pause"]') as HTMLElement);
    const resumed = JSON.parse(localStorage.getItem('he_workout_clock_v1') || 'null');
    expect(resumed.paused).toBe(false);
    expect(resumed.runningSince).toBeTypeOf('number');
    second.unmount();
  });
});

describe('SessionPlayer — удаление подхода', () => {
  it('удаляет ровно выбранный подход, план дня не уменьшается', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(btn(container, 'OK')!);

    let active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.map((s: { setNumber: number }) => s.setNumber)).toEqual([1, 2]);
    const plannedBefore = active?.plannedSetsTotal;

    const deletes = container.querySelectorAll('[data-act="delete-set"]');
    expect(deletes).toHaveLength(2);
    expect((deletes[0] as HTMLElement).getAttribute('aria-label')).toBe('Удалить подход 1');

    fireEvent.click(deletes[0] as HTMLElement);
    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.map((s: { setNumber: number }) => s.setNumber)).toEqual([2]);
    expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(82.5);
    expect(active?.plannedSetsTotal).toBe(plannedBefore);
    // Агрегаты сессии пересчитаны, иначе дневник/виджет хранят удалённый объём.
    expect(active?.totalSets).toBe(1);
    expect(active?.totalVolume).toBe(82.5 * 8);
    // Агрегаты упражнения пересчитаны движком (Epley): 82.5×8 → e1RM 105.
    expect(active?.exercises?.[0]?.totalSets).toBe(1);
    expect(active?.exercises?.[0]?.totalReps).toBe(8);
    expect(active?.exercises?.[0]?.best1RM).toBe(105);
    expect(container.textContent).toContain('✓ 2');

    // Удалили и второй — в живой сессии не осталось ни одного подхода.
    fireEvent.click(container.querySelector('[data-act="delete-set"]') as HTMLElement);
    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets || []).toHaveLength(0);
    expect(active?.totalSets).toBe(0);
    expect(active?.totalVolume).toBe(0);
    unmount();
  });
});

describe('SessionPlayer — контент-видимость упражнений', () => {
  it('свёрнутые блоки отдают отрисовку браузеру (content-visibility:auto)', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    const block = container.querySelector('[data-pl="ex-block"]') as HTMLElement;
    expect(block).not.toBeNull();
    const value = block.style.getPropertyValue('content-visibility') || (block.style as any).contentVisibility;
    expect(value).toBe('auto');
    unmount();
  });
});

describe('SessionPlayer — замена упражнения', () => {
  const pickDumbbell = (container: HTMLElement) => {
    fireEvent.click(container.querySelector('[data-act="swap-exercise"]') as HTMLElement);
    const option = Array.from(container.querySelectorAll('[data-act="swap-option"]')).find((b) =>
      (b.textContent || '').includes('Жим гантелей лёжа'),
    ) as HTMLElement | undefined;
    expect(option).toBeTruthy();
    fireEvent.click(option!);
  };

  it('замена до первого подхода пишет подходы в новое имя, после подхода откат заблокирован', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    // «⇄» → лист замены → «Жим гантелей лёжа» (canReplace жима штанги).
    fireEvent.click(container.querySelector('[data-act="swap-exercise"]') as HTMLElement);
    expect(container.textContent).toContain('Заменить упражнение: Жим штанги лёжа');
    expect(container.querySelector('input[aria-label="Поиск замены"]')).not.toBeNull();
    const option = Array.from(container.querySelectorAll('[data-act="swap-option"]')).find((b) =>
      (b.textContent || '').includes('Жим гантелей лёжа'),
    ) as HTMLElement | undefined;
    expect(option).toBeTruthy();
    fireEvent.click(option!);

    let active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.exerciseName).toBe('Жим гантелей лёжа');
    expect(active?.exercises?.[0]?.sets).toHaveLength(0);
    expect(active?.swaps?.[0]).toMatchObject({ from: 'Жим штанги лёжа', to: 'Жим гантелей лёжа' });
    expect(container.textContent).toContain('⇄ заменено: Жим штанги лёжа');

    // Оба подхода — в переименованное упражнение.
    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(btn(container, 'OK')!);
    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.exerciseName).toBe('Жим гантелей лёжа');
    expect(active?.exercises?.[0]?.sets.map((s: { setNumber: number }) => s.setNumber)).toEqual([1, 2]);

    // После записанных подходов замена по-прежнему доступна (старые подходы
    // останутся под плановым именем), но откат уже нельзя: он переатрибутировал бы
    // e1RM/PR/объём другому движению.
    const swapBtn = container.querySelector('[data-act="swap-exercise"]') as HTMLButtonElement;
    expect(swapBtn.disabled).toBe(false);
    fireEvent.click(swapBtn);
    expect((container.querySelector('[data-act="swap-revert"]') as HTMLButtonElement).disabled).toBe(true);
    unmount();
  });

  it('замена после записанных подходов: старая работа остаётся под плановым именем', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(btn(container, 'OK')!);

    pickDumbbell(container);

    let active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    const bench = active?.exercises?.find((e: { exerciseName: string }) => e.exerciseName === 'Жим штанги лёжа');
    const db = active?.exercises?.find((e: { exerciseName: string }) => e.exerciseName === 'Жим гантелей лёжа');
    // 2 подхода остались у штанги, замена — отдельная запись без подходов.
    expect(bench?.sets).toHaveLength(2);
    expect(bench?.totalVolume).toBe(80 * 8 + 82.5 * 8);
    expect(db?.sets).toHaveLength(0);
    expect(active?.swaps?.[0]).toMatchObject({ from: 'Жим штанги лёжа', to: 'Жим гантелей лёжа' });
    expect(container.textContent).toContain('Ранее записано: 2 подх.');

    // Новый подход пишется уже в замену, старые не переезжают.
    fireEvent.click(btn(container, 'OK')!);
    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(
      active?.exercises?.find((e: { exerciseName: string }) => e.exerciseName === 'Жим штанги лёжа')?.sets,
    ).toHaveLength(2);
    expect(
      active?.exercises?.find((e: { exerciseName: string }) => e.exerciseName === 'Жим гантелей лёжа')?.sets,
    ).toHaveLength(1);
    // Откат заблокирован: на замене уже есть подход.
    fireEvent.click(container.querySelector('[data-act="swap-exercise"]') as HTMLElement);
    expect((container.querySelector('[data-act="swap-revert"]') as HTMLButtonElement).disabled).toBe(true);
    unmount();
  });

  it('«Вернуть исходное» до подхода возвращает плановое имя', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    pickDumbbell(container);

    expect(container.textContent).toContain('⇄ заменено: Жим штанги лёжа');
    fireEvent.click(container.querySelector('[data-act="swap-exercise"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="swap-revert"]') as HTMLElement);

    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.exerciseName).toBe('Жим штанги лёжа');
    expect(active?.exercises?.[0]?.sets).toHaveLength(0);
    expect(active?.swaps ?? []).toHaveLength(0);
    expect(container.textContent).not.toContain('⇄ заменено');
    unmount();
  });

  it('замена переживает перезапуск: продолжаем и пишем в новое имя', () => {
    const first = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(first.container);
    pickDumbbell(first.container);
    first.unmount();

    // «Android убил WebView»: живая сессия с заменой осталась в хранилище.
    const second = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);
    expect(second.container.textContent).toContain('⇄ заменено: Жим штанги лёжа');

    fireEvent.click(btn(second.container, 'OK')!);
    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.exerciseName).toBe('Жим гантелей лёжа');
    expect(active?.exercises?.[0]?.sets.map((s: { setNumber: number }) => s.setNumber)).toEqual([1]);
    second.unmount();
  });
});

describe('SessionPlayer — заметка к подходу', () => {
  it('заметка пишется в живой дневник и переживает правку веса', () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const note = container.querySelector('input[aria-label="заметка к подходу"]') as HTMLInputElement;
    expect(note).not.toBeNull();
    fireEvent.change(note, { target: { value: 'локти ближе к корпусу' } });
    fireEvent.click(btn(container, 'OK')!);

    let active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.notes).toBe('локти ближе к корпусу');
    expect(container.textContent).toContain('локти ближе к корпусу');

    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    fireEvent.change(container.querySelector('input[aria-label="вес"]') as HTMLInputElement, {
      target: { value: '85' },
    });
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(85);
    expect(active?.exercises?.[0]?.sets?.[0]?.notes).toBe('локти ближе к корпусу');
    unmount();
  });

  it('заметка из нативного виджета не стирается правкой веса', () => {
    const day = singleSetDay();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);

    act(() => {
      window.dispatchEvent(
        new CustomEvent('he-workout-widget-set', {
          detail: {
            exerciseName: day.exercises[0].name,
            weight: 80,
            reps: 8,
            rir: 2,
            notes: 'пояс потуже',
            queueId: 'relay-1',
            handled: false,
          },
        }),
      );
    });
    expect(JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null')?.exercises?.[0]?.sets?.[0]?.notes).toBe(
      'пояс потуже',
    );
    // queueId реле сохраняется: повторный drain после kill не задвоит сет.
    expect(JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null')?.exercises?.[0]?.sets?.[0]?.queueId).toBe(
      'relay-1',
    );

    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    fireEvent.change(container.querySelector('input[aria-label="вес"]') as HTMLInputElement, {
      target: { value: '85' },
    });
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(85);
    expect(active?.exercises?.[0]?.sets?.[0]?.notes).toBe('пояс потуже');
    // Правка веса не снимает идемпотентность виджет-очереди.
    expect(active?.exercises?.[0]?.sets?.[0]?.queueId).toBe('relay-1');
    unmount();
  });
});

describe('SessionPlayer — уведомление об окончании отдыха', () => {
  it('старт отдыха ставит уведомление 8801, пропуск отдыха его снимает', async () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);

    await vi.waitFor(() => {
      expect(nativeBridge.scheduleLocalNotificationAt).toHaveBeenCalledWith(
        8801,
        'Отдых закончен',
        'Можно приступать к следующему подходу',
        expect.any(Number),
      );
    });
    const firstAt = vi.mocked(nativeBridge.scheduleLocalNotificationAt).mock.calls.at(-1)?.[3] as number;

    // «+15» переставляет уведомление вперёд, а не оставляет прежний сигнал.
    fireEvent.click(container.querySelector('button[aria-label="Плюс 15 секунд отдыха"]') as HTMLElement);
    await vi.waitFor(() => {
      const last = vi.mocked(nativeBridge.scheduleLocalNotificationAt).mock.calls.at(-1);
      expect(last?.[0]).toBe(8801);
      expect(Number(last?.[3])).toBeGreaterThan(firstAt);
    });

    fireEvent.click(btn(container, 'Пропустить')!);
    await vi.waitFor(() => {
      expect(nativeBridge.cancelLocalNotification).toHaveBeenCalledWith(8801);
    });
    unmount();
  });

  it('пауза снимает уведомление отдыха, resume ставит его заново', async () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    await vi.waitFor(() => {
      expect(nativeBridge.scheduleLocalNotificationAt).toHaveBeenCalledWith(
        8801,
        'Отдых закончен',
        'Можно приступать к следующему подходу',
        expect.any(Number),
      );
    });

    vi.mocked(nativeBridge.cancelLocalNotification).mockClear();
    fireEvent.click(container.querySelector('[data-act="session-pause"]') as HTMLElement);
    await vi.waitFor(() => {
      expect(nativeBridge.cancelLocalNotification).toHaveBeenCalledWith(8801);
    });

    vi.mocked(nativeBridge.scheduleLocalNotificationAt).mockClear();
    fireEvent.click(container.querySelector('[data-act="session-pause"]') as HTMLElement);
    await vi.waitFor(() => {
      expect(nativeBridge.scheduleLocalNotificationAt).toHaveBeenCalledWith(
        8801,
        'Отдых закончен',
        'Можно приступать к следующему подходу',
        expect.any(Number),
      );
    });
    unmount();
  });
});

describe('SessionPlayer — баннер уведомлений об отдыхе', () => {
  it('denied: баннер виден, настройки открываются, dismiss скрывает', async () => {
    vi.mocked(nativeBridge.restAlarmStatus).mockResolvedValue({ permission: 'denied', exact: 'unknown' });
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    await vi.waitFor(() => {
      expect(container.querySelector('[data-session="rest-alarm-banner"]')).not.toBeNull();
    });
    expect(container.textContent).toContain('Уведомления об отдыхе выключены');

    fireEvent.click(container.querySelector('[data-act="rest-alarm-settings"]') as HTMLElement);
    expect(nativeBridge.openRestAlarmSettings).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector('[data-act="rest-alarm-dismiss"]') as HTMLElement);
    expect(container.querySelector('[data-session="rest-alarm-banner"]')).toBeNull();
    unmount();
  });

  it('granted + точные будильники: баннера нет', async () => {
    vi.mocked(nativeBridge.restAlarmStatus).mockResolvedValue({ permission: 'granted', exact: 'granted' });
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.querySelector('[data-session="rest-alarm-banner"]')).toBeNull();
    unmount();
  });

  it('web (unsupported): баннера нет', async () => {
    vi.mocked(nativeBridge.restAlarmStatus).mockResolvedValue({ permission: 'unsupported', exact: 'unknown' });
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.querySelector('[data-session="rest-alarm-banner"]')).toBeNull();
    unmount();
  });
});

describe('SessionPlayer — отдых после kill WebView', () => {
  it('резервные часы отдыха восстанавливают таймер и заново ставят уведомление 8801', async () => {
    const first = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);

    // Отдых идёт и записан в оба ключа: основной и сессионный резервный.
    const restClock = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(restClock?.running).toBe(true);
    expect(restClock?.endAt).toBeGreaterThan(Date.now());
    const sessionId = loadActiveSession()?.sessionId;
    expect(restClock?.sessionId).toBe(sessionId);

    // Очистка storage потеряла основной ключ, живая сессия и часы сессии остались.
    localStorage.removeItem('he_workout_rest_timer_v1');
    vi.mocked(nativeBridge.scheduleLocalNotificationAt).mockClear();
    first.unmount();

    const second = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);

    // Отдых не начался заново/не пропал: виден остаток и кнопка пропуска.
    expect(second.container.querySelector('[data-session="rest-strip"]')).not.toBeNull();
    expect(second.container.textContent).toContain('Пропустить');
    await vi.waitFor(() => {
      expect(nativeBridge.scheduleLocalNotificationAt).toHaveBeenCalledWith(
        8801,
        'Отдых закончен',
        'Можно приступать к следующему подходу',
        expect.any(Number),
      );
    });
    second.unmount();
  });

  it('резервные часы восстанавливают секундомер: full-mode без ±15, «Секундомер»/«Стоп»', () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'stopwatch' }));
    const first = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);

    const before = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(before?.timerMode).toBe('stopwatch');
    expect(before?.running).toBe(true);
    expect(before?.countUpStartedAt).toBeGreaterThan(0);
    // Основной ключ потерян (очистка storage), живая сессия и резервные часы остались.
    localStorage.removeItem('he_workout_rest_timer_v1');
    first.unmount();

    const second = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);

    const strip = second.container.querySelector('[data-session="rest-strip"]');
    expect(strip).not.toBeNull();
    expect(strip?.textContent).toContain('Секундомер');
    expect(strip?.textContent).toContain('Стоп');
    expect(strip?.textContent).not.toContain('Пропустить');
    // В секундомере нет ±15 и ложного «Отдых завершён».
    expect(second.container.querySelector('button[aria-label="Плюс 15 секунд отдыха"]')).toBeNull();
    expect(second.container.querySelector('button[aria-label="Минус 15 секунд отдыха"]')).toBeNull();
    expect(second.container.textContent).not.toContain('Отдых завершён');
    const restored = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(restored?.timerMode).toBe('stopwatch');
    expect(restored?.running).toBe(true);
    expect(restored?.totalSec).toBe(0);
    second.unmount();
  });

  it('пауза секундомера переживает kill WebView: totalSec=0, а resume продолжает секундомер', () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'stopwatch' }));
    const first = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);
    fireEvent.click(first.container.querySelector('[data-act="session-pause"]') as HTMLElement);
    const pausedKey = JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || 'null');
    expect(pausedKey?.timerMode).toBe('stopwatch');
    expect(pausedKey?.running).toBe(false);
    first.unmount();

    const second = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);
    const restoredKey = JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || 'null');
    expect(restoredKey?.timerMode).toBe('stopwatch');
    expect(restoredKey?.running).toBe(false);
    // Главный баг: paused-секундомер не превращался в таймер с фиктивным totalSec=1.
    expect(restoredKey?.totalSec).toBe(0);

    // Продолжаем тренировку — секундомер снова идёт (а не остаётся мёртвым).
    expect(JSON.parse(localStorage.getItem('he_workout_clock_v1') || '{}').paused).toBe(true);
    fireEvent.click(second.container.querySelector('[data-act="session-pause"]') as HTMLElement);
    const resumedKey = JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || 'null');
    expect(resumedKey?.timerMode).toBe('stopwatch');
    expect(resumedKey?.running).toBe(true);
    expect(resumedKey?.totalSec).toBe(0);
    second.unmount();
  });

  it('пауза секундомера в первую секунду в full-режиме: баннер видит «отдых 00:00», resume возвращает секундомер', () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'stopwatch' }));
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(container.querySelector('[data-act="session-pause"]') as HTMLElement);
    const banner = container.querySelector('[data-session="session-paused"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('отдых 00:00');

    fireEvent.click(container.querySelector('[data-act="session-resume"]') as HTMLElement);
    const strip = container.querySelector('[data-session="rest-strip"]');
    expect(strip).not.toBeNull();
    expect(strip?.textContent).toContain('Секундомер');
    expect(strip?.textContent).toContain('Стоп');
    unmount();
  });

  it('резервные часы восстанавливают паузу секундомера без основного ключа', () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'stopwatch' }));
    const first = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);
    fireEvent.click(first.container.querySelector('[data-act="session-pause"]') as HTMLElement);
    localStorage.removeItem('he_workout_rest_timer_v1');
    first.unmount();

    const second = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);
    const restored = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(restored?.timerMode).toBe('stopwatch');
    expect(restored?.running).toBe(false);
    expect(restored?.totalSec).toBe(0);

    fireEvent.click(second.container.querySelector('[data-act="session-pause"]') as HTMLElement);
    const resumed = JSON.parse(localStorage.getItem('he_workout_rest_timer_v1') || 'null');
    expect(resumed?.timerMode).toBe('stopwatch');
    expect(resumed?.running).toBe(true);
    expect(resumed?.totalSec).toBe(0);
    second.unmount();
  });
});
