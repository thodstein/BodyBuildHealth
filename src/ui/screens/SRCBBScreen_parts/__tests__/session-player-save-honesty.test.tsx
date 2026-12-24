/**
 * session-player-save-honesty.test.tsx — плеер не выдаёт «сохранено», если запись в
 * дневник не легла:
 *  1. провал finishSessionWithSave при завершении оставляет живую сессию единственной
 *     копией тренировки и показывает баннер, а не уводит в «Итог»;
 *  2. провал архива прошлой тренировки при старте блокирует новую сессию: иначе
 *     автосейв пустой/новой сессии затёр бы записанные подходы.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import {
  addExerciseToSession,
  clearActiveSession,
  loadActiveSession,
  loadSessions,
  localIsoDate,
  logSet,
  saveActiveSession,
  startSession,
} from '../../../../engines/workout-logger.engine';
import { applyWidgetQueue, setWorkoutPlayerActive } from '../../../native/widget-sync';
import { widgetTimerCommand } from '../../../../core/widget-bridge';

vi.mock('../../../../core/widget-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/widget-bridge')>();
  return {
    ...actual,
    widgetTimerCommand: vi.fn(async (action: string, seconds = 0) => ({
      running: action === 'preset' || action === 'start',
      remainingSec: seconds > 0 ? Math.min(3600, seconds) : 90,
      durationSec: seconds > 0 ? Math.min(3600, seconds) : 90,
    })),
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

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

/** Квота на журнал тренировок: запись `he_workout_log_v2` бросает, остальные ключи пишутся. */
function failWorkoutLogWrites() {
  // Подмена `Storage.prototype` в jsdom НЕ срабатывает: setup.ts подменяет сам
  // `window.localStorage` объектом с собственными методами. Спай ставим на инстанс.
  const realSetItem = localStorage.setItem.bind(localStorage);
  vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === 'he_workout_log_v2') {
      const err = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    }
    realSetItem(key, value);
  });
}

/** Квота на живую сессию: автосейв `he_workout_active_v1` бросает, остальные ключи пишутся. */
function failActiveSessionWrites() {
  const realSetItem = localStorage.setItem.bind(localStorage);
  vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === 'he_workout_active_v1') {
      const err = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    }
    realSetItem(key, value);
  });
}

/** Живая сессия другого дня с записанными подходами — как её оставляет автосейв. */
function liveSessionWithSets() {
  let s = startSession('Ноги · присед', 1);
  s = addExerciseToSession(s, {
    id: 'Приседания со штангой',
    name: 'Приседания со штангой',
    pattern: 'legs',
    muscleGroup: 'legs',
  });
  for (const setNumber of [1, 2]) {
    const logged = logSet(s, 0, { setNumber, weightKg: 100, reps: 5, rpe: 8, rir: 2, notes: '' });
    expect(logged.success).toBe(true);
    s = logged.session;
  }
  return s;
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  setWorkoutPlayerActive(false);
  localStorage.clear();
});

describe('SessionPlayer — провал записи при завершении', () => {
  it('баннер + живая сессия остаётся, в журнал ничего не пишется', async () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    await act(async () => {});

    // Плеер не соврал: ошибка видна, а единственная копия тренировки — живая сессия.
    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    const active = loadActiveSession();
    expect(active).not.toBeNull();
    expect(active?.exercises?.[0]?.sets?.length).toBe(1);
    expect(localStorage.getItem('he_workout_log_v2')).toBeNull();
    // Часы снова идут: иначе после неудачи длительность/sRPE навсегда обрежутся.
    const clock = JSON.parse(localStorage.getItem('he_workout_clock_v1') || 'null');
    expect(clock?.runningSince).toBeTypeOf('number');
    unmount();
  });

  it('провал записи возвращает идущий секундомер, а не превращает его в паузу 00:00', async () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'stopwatch' }));
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    expect(JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || '{}').running).toBe(true);

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    await act(async () => {});

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    const rc = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(rc?.timerMode).toBe('stopwatch');
    expect(rc?.running).toBe(true);
    expect(rc?.totalSec).toBe(0);
    expect(rc?.countUpStartedAt).toBeGreaterThan(0);
    // Живой рест остался, а не превратился в «паузу 00:00» из-за zero endAt.
    expect(rc?.pausedSec).toBe(0);
    unmount();
  });

  it('провал записи после паузы тренировки не снимает паузу и не запускает часы', async () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'stopwatch' }));
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    await act(async () => {});
    expect(JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || '{}').running).toBe(true);

    fireEvent.click(container.querySelector('[data-act="session-pause"]') as HTMLElement);
    await act(async () => {});
    expect(container.querySelector('[data-session="session-paused"]')).toBeTruthy();
    const pausedClock = JSON.parse(localStorage.getItem('he_workout_clock_v1') || 'null');
    expect(pausedClock?.paused).toBe(true);
    expect(pausedClock?.runningSince).toBeNull();
    const pausedRest = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(pausedRest?.running).toBe(false);
    expect(pausedRest?.timerMode).toBe('stopwatch');

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    await act(async () => {});

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    expect(container.querySelector('[data-session="session-paused"]')).toBeTruthy();
    // Часы остались на паузе: время простоя не должно пойти в длительность/sRPE.
    const clock = JSON.parse(localStorage.getItem('he_workout_clock_v1') || 'null');
    expect(clock?.paused).toBe(true);
    expect(clock?.runningSince).toBeNull();
    // Секундомер отдыха тоже остался на паузе с прежним остатком, а не пошёл заново.
    const rc = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(rc?.running).toBe(false);
    expect(rc?.timerMode).toBe('stopwatch');
    expect(rc?.pausedSec).toBe(pausedRest?.pausedSec);
    unmount();
  });

  it('провал записи не запускает часы, которые пользователь остановил вручную', async () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    await act(async () => {});
    // Пользователь сам остановил часы сессии (sessionPaused при этом false).
    fireEvent.click(container.querySelector('[data-act="session-timer"]') as HTMLElement);
    await act(async () => {});
    const stopped = JSON.parse(localStorage.getItem('he_workout_clock_v1') || 'null');
    expect(stopped?.runningSince).toBeNull();
    expect(stopped?.paused).toBe(false);

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    await act(async () => {});

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    const after = JSON.parse(localStorage.getItem('he_workout_clock_v1') || 'null');
    expect(after?.runningSince).toBeNull();
    expect(after?.paused).toBe(false);
    unmount();
  });

  it('провал записи на паузе с таймером отдыха возвращает паузу таймера на homescreen', async () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'timer' }));
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    await act(async () => {});
    fireEvent.click(container.querySelector('[data-act="session-pause"]') as HTMLElement);
    await act(async () => {});
    const pausedRest = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(pausedRest?.running).toBe(false);
    expect(pausedRest?.timerMode).toBe('timer');
    expect(Number(pausedRest?.pausedSec)).toBeGreaterThan(0);
    vi.mocked(widgetTimerCommand).mockClear();

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    expect(widgetTimerCommand).toHaveBeenCalledWith('reset', 0);
    expect(widgetTimerCommand).toHaveBeenCalledWith('preset', expect.any(Number));
    expect(widgetTimerCommand).toHaveBeenCalledWith('pause', 0);
    // Пресет — именно сохранённый остаток паузы, а не любое число/полная длительность.
    const pausedPresetCall = vi.mocked(widgetTimerCommand).mock.calls.find((c) => c[0] === 'preset');
    expect(Number(pausedPresetCall?.[1])).toBe(Math.max(1, Math.round(Number(pausedRest?.pausedSec))));
    const rc = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(rc?.running).toBe(false);
    expect(rc?.timerMode).toBe('timer');
    expect(rc?.pausedSec).toBe(pausedRest?.pausedSec);
    unmount();
  });

  it('провал записи в режиме таймера заново ставит пресет на виджет таймера', async () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'timer' }));
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    await act(async () => {});
    expect(JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || '{}').running).toBe(true);
    // Старт отдыха уже отправил пресет — проверяем только вызовы отката после отказа записи.
    vi.mocked(widgetTimerCommand).mockClear();
    const rcBefore = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(rcBefore?.running).toBe(true);
    expect(Number(rcBefore?.endAt)).toBeGreaterThan(Date.now());
    const remainingBeforeFail = Math.ceil((Number(rcBefore?.endAt) - Date.now()) / 1000);

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    await act(async () => {});

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    expect(widgetTimerCommand).toHaveBeenCalledWith('reset', 0);
    expect(widgetTimerCommand).toHaveBeenCalledWith('preset', expect.any(Number));
    const presetCall = vi.mocked(widgetTimerCommand).mock.calls.find((c) => c[0] === 'preset');
    const presetSec = Number(presetCall?.[1]);
    // Пресет — фактический остаток отдыха на момент отказа, а не заглушка/полная длительность.
    expect(presetSec).toBeGreaterThan(0);
    expect(presetSec).toBeLessThanOrEqual(remainingBeforeFail);
    expect(presetSec).toBeGreaterThanOrEqual(remainingBeforeFail - 2);
    const rc = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || 'null');
    expect(rc?.running).toBe(true);
    expect(rc?.timerMode).toBe('timer');
    unmount();
  });

  it('провал записи возвращает идущий таймер перехода между упражнениями', async () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    const interExBtn = btn(container, 'Отдых между упражнениями');
    expect(interExBtn).toBeTruthy();
    fireEvent.click(interExBtn!);
    expect(container.querySelector('[data-session="interex-card"]')).toBeTruthy();

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    await act(async () => {});

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    // Откат вернул идущий переход: карточка на месте и отсчёт не сброшен в 00:00.
    const card = container.querySelector('[data-session="interex-card"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain('Переход к следующему');
    expect(card?.textContent).toMatch(/0[12]:\d{2}/);
    unmount();
  });
});

describe('SessionPlayer — старт при провале архива прошлой тренировки', () => {
  it('новая сессия не стартует, живая сессия с подходами остаётся той же', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    // Живая сессия другого состава появилась уже после монтирования (виджет/другое окно):
    // поэтому кнопка старта — «Начать тренировку», а не «Продолжить тренировку».
    let stale = startSession('Ноги · присед', 1);
    stale = addExerciseToSession(stale, {
      id: 'Приседания со штангой',
      name: 'Приседания со штангой',
      pattern: 'legs',
      muscleGroup: 'legs',
    });
    const logged = logSet(stale, 0, { setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, notes: '' });
    expect(logged.success).toBe(true);
    stale = logged.session;
    expect(saveActiveSession(stale, 3)).toBe(true);

    failWorkoutLogWrites();
    startMain(container);

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    const active = loadActiveSession();
    expect(active?.sessionId).toBe(stale.sessionId);
    expect(active?.exercises?.[0]?.sets?.length).toBe(1);
    expect(localStorage.getItem('he_workout_log_v2')).toBeNull();
    unmount();
  });
});

describe('SessionPlayer — сессия с упражнением вне плана дня', () => {
  it('вход в основную часть продолжает её, а не рождает вторую запись за день', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    // Виджет записал подходы по плану дня и по упражнению, которого в плане уже нет
    // (план пересобрался): раньше такие подходы уходили в отдельную запись, а плеер
    // стартовал с нуля и показывал 0 подходов.
    let live = startSession('День 1 · жим', 1);
    live = addExerciseToSession(live, {
      id: 'Жим штанги лёжа',
      name: 'Жим штанги лёжа',
      pattern: 'chest',
      muscleGroup: 'chest',
    });
    live = addExerciseToSession(live, { id: 'Тяга блока', name: 'Тяга блока', pattern: 'back', muscleGroup: 'back' });
    const bench = logSet(live, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' });
    expect(bench.success).toBe(true);
    const extra = logSet(bench.session, 1, { setNumber: 1, weightKg: 60, reps: 12, rpe: 8, rir: 2, notes: '' });
    expect(extra.success).toBe(true);
    live = extra.session;
    expect(saveActiveSession(live, 3)).toBe(true);

    startMain(container);

    // Ни архива, ни второй записи: сессия та же, оба подхода в дневнике.
    expect(container.querySelector('[data-session="save-error"]')).toBeNull();
    expect(localStorage.getItem('he_workout_log_v2')).toBeNull();
    expect(loadSessions()).toHaveLength(0);
    const active = loadActiveSession();
    expect(active?.sessionId).toBe(live.sessionId);
    expect(active?.exercises.find((e) => e.exerciseName === 'Жим штанги лёжа')?.sets).toHaveLength(1);
    expect(active?.exercises.find((e) => e.exerciseName === 'Тяга блока')?.sets).toHaveLength(1);
    unmount();
  });
});

describe('SessionPlayer — отказ автосейва подхода', () => {
  it('баннер виден, а живая копия с прошлым подходом не стирается', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    // Первый подход лёг в автосейв обычным путём.
    fireEvent.click(btn(container, 'OK')!);
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);
    expect(container.querySelector('[data-session="autosave-error"]')).toBeNull();

    // Хранилище живой сессии отказало: второй подход (из виджета) в автосейв не попал.
    failActiveSessionWrites();
    const detail = { exerciseName: 'Жим штанги лёжа', weight: 85, reps: 5, rir: 1, handled: false };
    act(() => {
      window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail }));
    });

    // Отказ не проглатывается и не стирает уже сохранённый подход.
    const banner = container.querySelector('[data-session="autosave-error"]');
    expect(banner).toBeTruthy();
    expect(banner?.getAttribute('role')).toBe('alert');
    const active = loadActiveSession();
    expect(active).not.toBeNull();
    expect(active?.exercises?.[0]?.sets?.length).toBe(1);

    // Кнопка баннера только скрывает сообщение (повторной записи не делает).
    fireEvent.click(container.querySelector('[data-act="autosave-error-dismiss"]') as HTMLElement);
    expect(container.querySelector('[data-session="autosave-error"]')).toBeNull();
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);
    unmount();
  });
});

describe('SessionPlayer — провал архива незавершённой тренировки', () => {
  it('«В дневник»: отказ объяснён, карточка и живая сессия остаются', () => {
    const live = liveSessionWithSets();
    expect(saveActiveSession(live, 3)).toBe(true);
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    expect(container.querySelector('[data-session="resume"]')).toBeTruthy();

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="resume-drop"]') as HTMLElement);

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    // Карточка не исчезла: подходы остались лишь в живой сессии.
    expect(container.querySelector('[data-session="resume"]')).toBeTruthy();
    expect(loadActiveSession()?.sessionId).toBe(live.sessionId);
    expect(localStorage.getItem('he_workout_log_v2')).toBeNull();
    unmount();
  });

  it('«Начать заново»: отказ не закрывает панель и не стирает живую сессию', () => {
    const live = liveSessionWithSets();
    expect(saveActiveSession(live, 3)).toBe(true);
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(container.querySelector('[data-act="resume-restart"]') as HTMLElement);
    expect(container.querySelector('[data-session="restart-confirm"]')).toBeTruthy();

    failWorkoutLogWrites();
    fireEvent.click(container.querySelector('[data-act="restart-confirm-go"]') as HTMLElement);

    expect(container.querySelector('[data-session="save-error"]')).toBeTruthy();
    // Панель осталась открытой, новая сессия не начата.
    expect(container.querySelector('[data-session="restart-confirm"]')).toBeTruthy();
    expect(container.querySelector('[data-session="resume"]')).toBeTruthy();
    expect(loadActiveSession()?.sessionId).toBe(live.sessionId);
    expect(localStorage.getItem('he_workout_log_v2')).toBeNull();
    unmount();
  });
});

describe('SessionPlayer — завершение пустой сессии и живой ключ', () => {
  it('явный старт пишет живой черновик, пустое завершение его снимает', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    // Явный старт сохраняет живую копию сразу (с меткой «без подходов»): иначе
    // убитый WebView не оставил бы «Продолжить».
    const started = loadActiveSession();
    expect(started).not.toBeNull();
    expect(started?.startedWithoutSets).toBe(true);

    fireEvent.click(btn(container, '⏹ Завершить')!);

    // Пустое завершение снимает свою живую копию и не выдаёт «ошибку записи».
    expect(loadActiveSession()).toBeNull();
    expect(container.querySelector('[data-session="save-error"]')).toBeNull();
    // Итог без done не печатает «undefined» и не выдаёт закрытие за тренировку.
    expect(container.textContent).toContain('Тренировка закрыта');
    expect(container.textContent).not.toContain('фокус: undefined');
    unmount();
  });

  it('чужая живая копия, легшая в ключ между стартом и финишем, не стирается', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    // Вторая вкладка/виджет записали свою (пустую, явно начатую) живую сессию.
    const foreign = {
      ...startSession('Ноги · присед', 1),
      sessionId: 'sess_foreign_race',
      startedWithoutSets: true,
    };
    localStorage.setItem('he_workout_active_v1', JSON.stringify(foreign));

    fireEvent.click(btn(container, '⏹ Завершить')!);

    // Плеер снимает только свою запись: чужая сессия остаётся живой.
    expect(loadActiveSession()?.sessionId).toBe(foreign.sessionId);
    unmount();
  });

  it('clearActiveSession(id) удаляет только запись с этим sessionId (защита от гонки)', () => {
    const mine = { ...startSession('PL', 1), startedWithoutSets: true };
    localStorage.setItem('he_workout_active_v1', JSON.stringify(mine));
    clearActiveSession(mine.sessionId);
    expect(loadActiveSession()).toBeNull();

    localStorage.setItem('he_workout_active_v1', JSON.stringify(mine));
    clearActiveSession('sess_other');
    expect(loadActiveSession()?.sessionId).toBe(mine.sessionId);
  });
});

describe('SessionPlayer — подход из виджета без RIR', () => {
  it('сохраняется как «нет данных», а не «до отказа»', () => {
    const day = plannedDay();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);

    const detail: {
      exerciseName: string;
      weight: number;
      reps: number;
      rpe: number;
      rir: number;
      rirMissing: boolean;
      handled: boolean;
    } = {
      exerciseName: day.exercises[0].name,
      weight: 80,
      reps: 8,
      rpe: 0,
      rir: 0,
      rirMissing: true,
      handled: false,
    };
    act(() => {
      window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail }));
    });

    expect(detail.handled).toBe(true);
    const set = loadActiveSession()?.exercises?.[0]?.sets?.[0];
    expect(set?.rir).toBe(0);
    expect(set?.rirMissing).toBe(true);
    // Строка подхода не печатает ложное «RIR 0» («до отказа» не измеряли).
    expect(container.textContent).toContain('RIR —');
    expect(container.textContent).not.toContain('RIR 0');
    unmount();
  });
});

describe('SessionPlayer — пустой черновик прошлого дня', () => {
  it('не предлагается как «Продолжить» и не уводит сегодняшнюю работу во вчерашнюю дату', () => {
    let stale = startSession('Ноги · присед', 1);
    stale = addExerciseToSession(stale, {
      id: 'Приседания со штангой',
      name: 'Приседания со штангой',
      pattern: 'legs',
      muscleGroup: 'legs',
    });
    const yesterday = localIsoDate(new Date(Date.now() - 86_400_000));
    localStorage.setItem(
      'he_workout_active_v1',
      JSON.stringify({ ...stale, date: yesterday, startedWithoutSets: true }),
    );

    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    // Вчерашний пустой черновик снят с ключа и не продолжается: иначе вся сегодняшняя
    // работа ушла бы в дневник вчерашним числом.
    expect(loadActiveSession()).toBeNull();
    expect(container.querySelector('[data-session="resume"]')).toBeNull();
    expect(btn(container, 'Продолжить тренировку')).toBeFalsy();
    expect(btn(container, 'Начать тренировку')).toBeTruthy();

    startMain(container);
    const live = loadActiveSession();
    expect(live?.date).toBe(localIsoDate());
    expect(live?.date).not.toBe(yesterday);
    expect(live?.startedWithoutSets).toBe(true);
    unmount();
  });
});

describe('SessionPlayer — ручной «OK» без RIR', () => {
  it('без RIR и RPE пишет «нет данных», а не «до отказа»', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);

    const set = loadActiveSession()?.exercises?.[0]?.sets?.[0];
    expect(set?.rir).toBe(0);
    expect(set?.rpe).toBe(0);
    expect(set?.rirMissing).toBe(true);
    unmount();
  });

  it('с RPE 8 и пустым RIR выводит RIR 2, а не 0', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    const rpe = container.querySelector('input[aria-label="RPE"]') as HTMLInputElement;
    fireEvent.change(rpe, { target: { value: '8' } });
    fireEvent.click(btn(container, 'OK')!);

    const set = loadActiveSession()?.exercises?.[0]?.sets?.[0];
    expect(set?.rir).toBe(2);
    expect(set?.rpe).toBe(8);
    expect(set?.rirMissing).not.toBe(true);
    unmount();
  });

  it('ручной ввод RIR перебивает виджетовую метку «без оценки»', () => {
    const day = plannedDay();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);

    const detail = {
      exerciseName: day.exercises[0].name,
      weight: 80,
      reps: 8,
      rpe: 0,
      rir: 0,
      rirMissing: true,
      handled: false,
    };
    act(() => {
      window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail }));
    });
    expect(loadActiveSession()?.exercises?.[0]?.sets?.[0]?.rirMissing).toBe(true);

    // Редактор записанного сета: ручной RIR — измерение, метка больше не действует.
    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    const rir = container.querySelector('input[aria-label="RIR факт"]') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '2' } });
    const logBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === '✓',
    ) as HTMLButtonElement | undefined;
    fireEvent.click(logBtn!);

    const set = loadActiveSession()?.exercises?.[0]?.sets?.[0];
    expect(set?.rir).toBe(2);
    expect(set?.rpe).toBe(8);
    expect(set?.rirMissing).not.toBe(true);
    unmount();
  });
  it('стёртый RIR не превращается в «до отказа» с RPE 10', () => {
    // Прежний `+'' === 0` записывал очистку поля как измеренный отказ (rir 0, RPE 10):
    // это поднимало failureSets и включало разгрузку там, где оценки просто нет.
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const rir = container.querySelector('input[aria-label="RIR факт"]') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '2' } });
    fireEvent.change(rir, { target: { value: '' } });
    fireEvent.click(btn(container, 'OK')!);

    const set = loadActiveSession()?.exercises?.[0]?.sets?.[0];
    expect(set?.rirMissing).toBe(true);
    expect(set?.rpe).toBe(0);
    expect(set?.rir).toBe(0);
    unmount();
  });
});

describe('SessionPlayer — RPE из виджета и пустой явный старт', () => {
  it('RPE, введённый в виджете без RIR, остаётся измерением (RIR = 10 − RPE)', () => {
    // Android присылает rpe, когда RIR-поле не трогали: метка «не вводили» не должна
    // выбрасывать введённое измерение (иначе тот же подход с RPE 8 ложился как RPE 0).
    const day = plannedDay();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);

    const detail = {
      exerciseName: day.exercises[0].name,
      weight: 80,
      reps: 8,
      rpe: 8,
      rir: 0,
      rirMissing: true,
      handled: false,
    };
    act(() => {
      window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail }));
    });

    expect(detail.handled).toBe(true);
    const set = loadActiveSession()?.exercises?.[0]?.sets?.[0];
    expect(set?.rpe).toBe(8);
    expect(set?.rir).toBe(2);
    expect(set?.rirMissing).toBeUndefined();
    unmount();
  });

  it('выход из начатой тренировки без подходов снимает живой черновик', () => {
    // Иначе виджет навсегда показывал «идёт тренировка», а startTime переезжал
    // в следующую сессию (длительность → кламп 360 минут).
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    expect(loadActiveSession()?.startedWithoutSets).toBe(true);

    fireEvent.click(btn(container, 'Завершить тренировку')!);
    expect(loadActiveSession()).toBeNull();
    unmount();
  });

  it('подход из виджета не теряется, если «Завершить» нажали до ре-рендера', () => {
    // onWidgetSet пишет живую копию в ref синхронно, state обновится ре-рендером.
    // Пока exitSession смотрел только state, живой подход принимался за пустой
    // черновик, и ключ снимался вместе с записанным подходом.
    const day = plannedDay();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);
    const detail = {
      exerciseName: day.exercises[0].name,
      weight: 80,
      reps: 8,
      rpe: 8,
      rir: 2,
      handled: false,
    };
    // Событие — вне act: важно, что тап случается ДО перерисовки состояния сессии.
    window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail }));
    expect(detail.handled).toBe(true);

    const finishBtn = container.querySelector('[data-act="finish-session"]') as HTMLButtonElement;
    act(() => {
      finishBtn.click();
    });

    // Живая копия цела, плеер спрашивает подтверждение — а не уходит в «Итог»/пусто.
    expect(container.querySelector('[data-session="exit-confirm"]')).toBeTruthy();
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);
    act(() => unmount());
  });

  it('«В дневник» для явного старта без подходов снимает черновик без ложной ошибки', () => {
    // Пустую сессию архивировать нечего: archiveActiveSession вернул бы null, и карточка
    // с диалогом «Начать заново» застряла бы с сообщением о квоте.
    const draft = { ...startSession('День 1 · жим', 1), sessionId: 'sess_today_empty' };
    expect(saveActiveSession(draft, 6, { allowEmpty: true })).toBe(true);

    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    const drop = btn(container, 'В дневник');
    expect(drop).toBeTruthy();
    fireEvent.click(drop!);

    expect(loadActiveSession()).toBeNull();
    expect(container.querySelector('[data-session="save-error"]')).toBeNull();
    expect(container.querySelector('[data-session="resume"]')).toBeNull();
    unmount();
  });

  it('«В дневник» переносит подход, дописанный в черновик после рендера карточки', () => {
    // Виджет в фазе ready пишет подход сам, а снимок resumeFrom остаётся пустым.
    // Решение «архивировать нечего» по снимку стёрло бы этот подход без следа.
    let draft = addExerciseToSession(startSession('День 1 · жим', 1), {
      id: 'Жим штанги лёжа',
      name: 'Жим штанги лёжа',
      pattern: 'horizontal_push',
      muscleGroup: 'chest',
    });
    draft = { ...draft, sessionId: 'sess_today_late_set' };
    expect(saveActiveSession(draft, 6, { allowEmpty: true })).toBe(true);

    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    const stored = loadActiveSession()!;
    const logged = logSet(stored, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' });
    expect(logged.success).toBe(true);
    expect(saveActiveSession(logged.session, 6)).toBe(true);

    fireEvent.click(btn(container, 'В дневник')!);

    expect(container.querySelector('[data-session="save-error"]')).toBeNull();
    expect(loadActiveSession()).toBeNull();
    // Подход попал в журнал — «В дневник» архивировал живую копию, а не снял её.
    const journal = loadSessions();
    expect(journal).toHaveLength(1);
    expect(journal[0].exercises[0].sets).toHaveLength(1);
    // Заметка честная: это перенос в дневник, а не «сохранена при старте новой».
    expect(journal[0].notes).toContain('перенесена в дневник');
    expect(journal[0].notes).not.toContain('при старте новой');
    unmount();
  });

  it('«В дневник» без живой копии закрывает карточку без ложной ошибки', () => {
    // Вторая вкладка уже сняла/архивировала черновик: архивировать нечего, и
    // сообщение о квоте здесь было бы ложью.
    const draft = { ...startSession('День 1 · жим', 1), sessionId: 'sess_today_gone' };
    expect(saveActiveSession(draft, 6, { allowEmpty: true })).toBe(true);

    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    expect(container.querySelector('[data-session="resume"]')).toBeTruthy();
    clearActiveSession('sess_today_gone');

    fireEvent.click(btn(container, 'В дневник')!);

    expect(container.querySelector('[data-session="save-error"]')).toBeNull();
    expect(container.querySelector('[data-session="resume"]')).toBeNull();
    unmount();
  });

  it('«В дневник» не архивирует чужую сессию, появившуюся в ключе после рендера', () => {
    // Пока карточка висела со снимком, из виджета/второй вкладки стартовала другая
    // тренировка. Архив «того, что лежит в ключе» закрыл бы её на середине и разбил
    // на две записи, хотя пользователь просил сохранить показанную.
    const shown = { ...startSession('День 1 · жим', 1), sessionId: 'sess_today_shown' };
    expect(saveActiveSession(shown, 6, { allowEmpty: true })).toBe(true);

    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);

    let newer = addExerciseToSession(startSession('День 1 · жим', 1), {
      id: 'Жим штанги лёжа',
      name: 'Жим штанги лёжа',
      pattern: 'horizontal_push',
      muscleGroup: 'chest',
    });
    newer = { ...newer, sessionId: 'sess_today_newer' };
    const logged = logSet(newer, 0, { setNumber: 1, weightKg: 60, reps: 10, rpe: 8, rir: 2, notes: '' });
    expect(logged.success).toBe(true);
    expect(saveActiveSession(logged.session, 6)).toBe(true);

    fireEvent.click(btn(container, 'В дневник')!);

    // Идущая сессия жива целиком, в журнал ничего не ушло, ошибки хранилища нет.
    const active = loadActiveSession();
    expect(active?.sessionId).toBe('sess_today_newer');
    expect(active?.exercises[0].sets).toHaveLength(1);
    expect(loadSessions()).toHaveLength(0);
    expect(container.querySelector('[data-session="save-error"]')).toBeNull();
    // Карточка перечитала живой ключ, а не осталась со снимком.
    expect(container.textContent).toContain('1 подх. уже записано');
    unmount();
  });

  it('карточка «Незавершённая» показывает подход, дописанный в хранилище после рендера', () => {
    // Снимок resumeFrom остаётся пустым, живая копия — с подходом. Карточка и подпись
    // кнопки обязаны читать живой ключ: иначе пользователю пишут «0 подх. уже записано»
    // прямо перед подтверждением «Незавершённая сохранится в дневник».
    let draft = addExerciseToSession(startSession('День 1 · жим', 1), {
      id: 'Жим штанги лёжа',
      name: 'Жим штанги лёжа',
      pattern: 'horizontal_push',
      muscleGroup: 'chest',
    });
    draft = { ...draft, sessionId: 'sess_today_live_card' };
    expect(saveActiveSession(draft, 6, { allowEmpty: true })).toBe(true);

    const view = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    expect(view.container.textContent).toContain('0 подх. уже записано');

    const stored = loadActiveSession()!;
    const logged = logSet(stored, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' });
    expect(saveActiveSession(logged.session, 6)).toBe(true);

    // Перерисовка того же экрана — без ухода с него (виджет пишет мимо нашего state).
    view.rerender(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    expect(view.container.textContent).toContain('1 подх. уже записано');
    view.unmount();
  });

  it('«Начать заново» для явного старта без подходов не блокируется ложной ошибкой', () => {
    // Тот же тупик через вторую кнопку: архив пустой сессии вернул бы null, панель
    // осталась бы открытой с «ошибкой квоты» и новую тренировку начать было нельзя.
    const draft = { ...startSession('День 1 · жим', 1), sessionId: 'sess_today_empty2' };
    expect(saveActiveSession(draft, 6, { allowEmpty: true })).toBe(true);

    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    fireEvent.click(btn(container, 'Начать заново')!);
    const confirmGo = container.querySelector('[data-act="restart-confirm-go"]') as HTMLButtonElement;
    expect(confirmGo).toBeTruthy();
    fireEvent.click(confirmGo);

    expect(container.querySelector('[data-session="save-error"]')).toBeNull();
    expect(container.querySelector('[data-session="restart-confirm"]')).toBeNull();
    expect(container.querySelector('[data-session="resume"]')).toBeNull();
    // Новая тренировка реально стартовала: плеер ушёл в разминку, а не остался на карточке.
    expect(btn(container, 'К основной части')).toBeTruthy();
    fireEvent.click(btn(container, 'К основной части')!);
    // Живая копия — новой сессии, а не снятого черновика.
    const active = loadActiveSession();
    expect(active).not.toBeNull();
    expect(active?.sessionId).not.toBe('sess_today_empty2');
    unmount();
  });
});

describe('SessionPlayer — живая копия вне основной части', () => {
  it('карточка «Незавершённая» обновляется сразу после записи живой копии', () => {
    // Виджет в фазе ready пишет подход в ключ мимо state плеера. Карточка читала
    // хранилище только на рендере: «0 подх. уже записано» висело до следующего тапа.
    let draft = addExerciseToSession(startSession('День 1 · жим', 1), {
      id: 'Жим штанги лёжа',
      name: 'Жим штанги лёжа',
      pattern: 'horizontal_push',
      muscleGroup: 'chest',
    });
    draft = { ...draft, sessionId: 'sess_today_live_event' };
    expect(saveActiveSession(draft, 6, { allowEmpty: true })).toBe(true);

    const view = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    expect(view.container.textContent).toContain('0 подх. уже записано');

    const stored = loadActiveSession()!;
    const logged = logSet(stored, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' });
    expect(logged.success).toBe(true);
    act(() => {
      expect(saveActiveSession(logged.session, 6)).toBe(true);
    });

    // Без rerender: подписка на запись живой копии сама обновляет карточку.
    expect(view.container.textContent).toContain('1 подх. уже записано');
    view.unmount();
  });

  it('подход с виджета в разминке не теряется при входе в основную часть', () => {
    // Порядок упражнений плеера отличается от порядка плана (виджет строит живую
    // копию по плану). Сверка по индексу архивировала бы подход отдельной
    // тренировкой, а основная часть стартовала бы с нуля.
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: [
          {
            label: 'День A',
            exercises: [
              {
                name: 'Жим штанги лёжа',
                muscleGroup: 'chest',
                restSec: 120,
                targetSets: [{ weight: 80, reps: 8, rir: 2 }],
              },
              {
                name: 'Тяга штанги',
                muscleGroup: 'back',
                restSec: 90,
                targetSets: [{ weight: 60, reps: 10, rir: 2 }],
              },
            ],
          },
        ],
        focus: 'upper',
        week: 1,
        track: 'bb',
      }),
    );
    const day: PlayerDay = {
      label: 'День 1 · жим',
      exercises: [
        { name: 'Тяга штанги', muscleGroup: 'back', restSec: 90, targetSets: [{ weight: 60, reps: 10, rir: 2 }] },
        { name: 'Жим штанги лёжа', muscleGroup: 'chest', restSec: 120, targetSets: [{ weight: 80, reps: 8, rir: 2 }] },
      ],
    };
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    fireEvent.click(btn(container, 'Начать тренировку')!);
    expect(btn(container, 'К основной части')).toBeTruthy();

    applyWidgetQueue([
      { type: 'set_add', exerciseName: 'Жим штанги лёжа', weight: 80, reps: 8, rir: 2, ts: Date.now() },
    ]);
    fireEvent.click(btn(container, 'К основной части')!);

    const active = loadActiveSession();
    const ex = active?.exercises.find((e) => e.exerciseName === 'Жим штанги лёжа');
    expect(ex?.sets).toHaveLength(1);
    // Подход остался в живой сессии, а не превратился в отдельную запись дневника.
    expect(loadSessions()).toHaveLength(0);
    unmount();
  });

  it('подход с виджета после финиша дописывается в запись дня, а не создаёт черновик', () => {
    // После завершения плеер снял свою живую копию; подход, записанный виджетом
    // в заминке, дописывается в уже сохранённую запись дня.
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: [
          {
            label: 'День A',
            exercises: [
              {
                name: 'Жим штанги лёжа',
                muscleGroup: 'chest',
                restSec: 120,
                targetSets: [{ weight: 80, reps: 8, rir: 2 }],
              },
            ],
          },
        ],
        focus: 'upper',
        week: 1,
        track: 'bb',
      }),
    );
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="exit-save"]') as HTMLElement);
    expect(container.textContent).toContain('Заминка');
    expect(loadActiveSession()).toBeNull();
    expect(loadSessions()).toHaveLength(1);

    applyWidgetQueue([
      { type: 'set_add', exerciseName: 'Жим штанги лёжа', weight: 85, reps: 5, rir: 1, ts: Date.now() },
    ]);

    const active = loadActiveSession();
    expect(active).toBeNull();
    // Запись дня одна, поздний подход дописан в неё.
    expect(loadSessions()).toHaveLength(1);
    expect(loadSessions()[0].exercises[0].sets).toHaveLength(2);
    unmount();
  });
});
