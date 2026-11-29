/**
 * session-player-activator.test.tsx — разминочный активатор не сдвигает упражнения.
 *
 * `startMain` не добавляет `warmupActivator` в живую сессию, а UI/логирование
 * работают по индексу дня. Если писать подход по индексу дня (`logSet(session, ei)`),
 * на дне [Активатор, Жим, Тяга] подход «Жима» уходил в «Тягу». Здесь проверяется
 * маппинг «день ↔ сессия» по имени на всех путях записи:
 *  - OK/лог подхода, счётчик дня;
 *  - «Пропустить упражнение»;
 *  - реле виджета `he-workout-widget-set`;
 *  - восстановление после kill (активатор не воскресает, порядок совпадает).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { loadActiveSession } from '../../../../engines/workout-logger.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

// Уведомление/таймер отдыха тесту не нужны: проверяется только запись подхода.
vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    scheduleLocalNotificationAt: vi.fn(async () => true),
    cancelLocalNotification: vi.fn(async () => true),
  };
});

const ACTIVATOR = 'Разминочная активация плеч';
const BENCH = 'Жим штанги лёжа';
const ROW = 'Тяга штанги в наклоне';

/** День плана: активатор первым — именно он сдвигал индексы сессии. */
const dayWithActivator = (): PlayerDay => ({
  label: 'День 1 · жим и тяга',
  exercises: [
    {
      name: ACTIVATOR,
      muscleGroup: 'shoulders',
      restSec: 45,
      warmupActivator: true,
      targetSets: [
        { weight: 5, reps: 15, rir: 5 },
        { weight: 5, reps: 15, rir: 5 },
      ],
    },
    {
      name: BENCH,
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: [
        { weight: 80, reps: 8, rir: 2 },
        { weight: 82.5, reps: 8, rir: 2 },
      ],
    },
    {
      name: ROW,
      muscleGroup: 'back',
      restSec: 90,
      targetSets: [{ weight: 60, reps: 10, rir: 2 }],
    },
  ],
});

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

const activeSession = () => loadActiveSession()!;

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

describe('SessionPlayer — разминочный активатор не сдвигает сессию', () => {
  it('у активатора нет редактора/OK, а подход «Жима» пишется в exercises[0]', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(container);

    // Активатор в основной части — только подпись, не рабочая строка.
    const activatorRow = container.querySelector('[data-pl="warmup-activator"]');
    expect(activatorRow).not.toBeNull();
    expect(activatorRow?.textContent).toContain(ACTIVATOR);
    expect(activatorRow?.textContent).toContain('Разминка · не входит в рабочий объём');
    expect(activatorRow?.querySelector('button')).toBeNull();
    expect(activatorRow?.querySelector('[data-act="log-set"]')).toBeNull();
    expect(activatorRow?.querySelector('[data-act="set-technique-4"]')).toBeNull();

    // Открыт редактор «Жима» (day-индекс 1), а не активатора: видимый OK один,
    // у скрытых (не текущих) подходов кнопки тоже в DOM, но под display:none.
    const hiddenByAncestor = (el: HTMLElement): boolean => {
      let node: HTMLElement | null = el;
      while (node && node !== container) {
        if (node.style?.display === 'none') return true;
        node = node.parentElement;
      }
      return false;
    };
    const visibleLogButtons = Array.from(container.querySelectorAll<HTMLElement>('[data-act="log-set"]')).filter(
      (el) => !hiddenByAncestor(el),
    );
    expect(visibleLogButtons).toHaveLength(1);
    expect(visibleLogButtons[0].closest('[data-pl="warmup-activator"]')).toBeNull();
    fireEvent.click(visibleLogButtons[0]);

    const active = activeSession();
    expect(active.exercises.map((e) => e.exerciseName)).toEqual([BENCH, ROW]);
    expect(active.exercises[0].exerciseName).toBe(BENCH);
    expect(active.exercises[0].sets).toHaveLength(1);
    expect(active.exercises[0].sets?.[0]?.weightKg).toBe(80);
    expect(active.exercises[0].sets?.[0]?.setNumber).toBe(1);
    expect(active.exercises[1].exerciseName).toBe(ROW);
    expect(active.exercises[1].sets || []).toHaveLength(0);
    expect(active.exercises.map((e) => e.exerciseName)).not.toContain(ACTIVATOR);
    unmount();
  });

  it('счётчик дня считает только рабочие подходы: «1/3», активатор не в total', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);

    // Жим 2 подхода + Тяга 1 = 3 рабочих; 2 подхода активатора в знаменатель не входят.
    expect(container.textContent).toContain('1/3 подходов');
    expect(container.textContent).not.toContain('1/5');
    unmount();
  });

  it('«Пропустить упражнение» на «Жиме» пишет планом в exercises[0], не в «Тягу»', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(container);

    const skips = Array.from(container.querySelectorAll('button')).filter((b) =>
      (b.textContent || '').includes('Пропустить упражнение'),
    );
    // У активатора кнопки пропуска нет: первая — в блоке «Жима».
    expect(skips.length).toBeGreaterThan(0);
    expect(container.querySelector('[data-pl="warmup-activator"]')?.querySelectorAll('button')).toHaveLength(0);
    fireEvent.click(skips[0]);

    const active = activeSession();
    expect(active.exercises[0].exerciseName).toBe(BENCH);
    expect(active.exercises[0].sets?.map((s) => s.setNumber)).toEqual([1, 2]);
    expect(active.exercises[0].sets?.every((s) => s.weightKg === 80 || s.weightKg === 82.5)).toBe(true);
    expect(active.exercises[1].exerciseName).toBe(ROW);
    expect(active.exercises[1].sets || []).toHaveLength(0);
    unmount();
  });

  it('реле виджета: «Тяга» → exercises[1], «Жим» → exercises[0]', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(container);

    const row: { exerciseName: string; weight: number; reps: number; rir: number; handled: boolean } = {
      exerciseName: ROW,
      weight: 60,
      reps: 10,
      rir: 2,
      handled: false,
    };
    act(() => {
      window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail: row }));
    });
    expect(row.handled).toBe(true);

    let active = activeSession();
    expect(active.exercises[0].exerciseName).toBe(BENCH);
    expect(active.exercises[0].sets || []).toHaveLength(0);
    expect(active.exercises[1].exerciseName).toBe(ROW);
    expect(active.exercises[1].sets).toHaveLength(1);
    expect(active.exercises[1].sets?.[0]?.weightKg).toBe(60);

    const bench: { exerciseName: string; weight: number; reps: number; rir: number; handled: boolean } = {
      exerciseName: BENCH,
      weight: 80,
      reps: 8,
      rir: 2,
      handled: false,
    };
    act(() => {
      window.dispatchEvent(new CustomEvent('he-workout-widget-set', { detail: bench }));
    });
    expect(bench.handled).toBe(true);

    active = activeSession();
    expect(active.exercises[0].exerciseName).toBe(BENCH);
    expect(active.exercises[0].sets).toHaveLength(1);
    expect(active.exercises[0].sets?.[0]?.weightKg).toBe(80);
    expect(active.exercises[1].sets).toHaveLength(1);
    unmount();
  });

  it('resume не воскрешает активатор: ses[0]=Жим, ses[1]=Тяга, подход у «Жима»', () => {
    const first = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);
    expect(activeSession().exercises[0].exerciseName).toBe(BENCH);
    // «Android убил WebView»: основной ключ отдыха потерян, живая сессия осталась.
    localStorage.removeItem('he_workout_rest_timer_v1');
    first.unmount();

    const second = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);

    const active = activeSession();
    expect(active.exercises.map((e) => e.exerciseName)).toEqual([BENCH, ROW]);
    expect(active.exercises[0].sets).toHaveLength(1);
    expect(active.exercises[0].sets?.[0]?.weightKg).toBe(80);
    expect(active.exercises[1].sets || []).toHaveLength(0);
    // В сессии активатора нет, но в UI он остаётся подписью разминки.
    expect(second.container.querySelectorAll('[data-pl="warmup-activator"]')).toHaveLength(1);
    second.unmount();
  });

  it('заметка реле показывается у «Жима», а не у соседнего упражнения', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(container);

    act(() => {
      window.dispatchEvent(
        new CustomEvent('he-workout-widget-set', {
          detail: {
            exerciseName: BENCH,
            weight: 80,
            reps: 8,
            rir: 2,
            notes: 'локти под грифом',
            queueId: 'relay-bench',
            handled: false,
          },
        }),
      );
    });

    const notes = Array.from(container.querySelectorAll('[data-pl="set-note"]')).map((el) => el.textContent || '');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('локти под грифом');
    // Заметка именно в строке «Жима»: активатор и «Тяга» её не показывают.
    const activator = container.querySelector('[data-pl="warmup-activator"]');
    expect(activator?.querySelector('[data-pl="set-note"]')).toBeNull();
    unmount();
  });

  it('карточка «Продолжить» не считает активатор и не врёт про изменённый план', () => {
    const first = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);
    first.unmount();

    const second = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    const resume = second.container.querySelector('[data-session="resume"]');
    expect(resume).not.toBeNull();
    // План тот же: предупреждения быть не должно (раньше его давал активатор).
    expect(resume?.textContent).not.toContain('План дня изменился');
    expect(resume?.textContent).toContain('1 подход');
    second.unmount();
  });

  it('rest-ключ ЧУЖОЙ сессии не запускает отдых после resume', () => {
    const first = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);
    first.unmount();

    // Ключ остался от завершённой виджетом другой сессии (без sessionId-проверки
    // он поднимал бы «фантомный» отдых в новой тренировке).
    localStorage.setItem(
      'he_workout_rest_timer_v1',
      JSON.stringify({
        sessionId: 'other-session',
        remainingSec: 60,
        running: true,
        timerExIdx: 0,
        restAddSec: 0,
        savedAt: Date.now(),
      }),
    );
    const second = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);
    expect(second.container.querySelector('[data-session="rest-strip"]')).toBeNull();
    second.unmount();
  });

  it('легаси rest-ключ без sessionId: свой восстанавливается, от прошлой сессии — нет', () => {
    const first = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(first.container);
    fireEvent.click(btn(first.container, 'OK')!);
    first.unmount();

    const legacy = (savedAt: number) =>
      localStorage.setItem(
        'he_workout_rest_timer_v1',
        JSON.stringify({ remainingSec: 60, running: true, timerExIdx: 0, restAddSec: 0, savedAt }),
      );

    // Свой старый формат: записан после старта сессии — остаток восстанавливаем.
    legacy(Date.now());
    const second = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    fireEvent.click(second.container.querySelector('[data-act="resume-go"]') as HTMLElement);
    expect(second.container.querySelector('[data-session="rest-strip"]')).not.toBeNull();
    second.unmount();

    // Ключ записан ДО старта сессии (остался от завершённой тренировки) — не поднимаем.
    legacy(Date.now() - 10 * 60_000);
    localStorage.removeItem('he_workout_rest_clock_v1');
    const third = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    fireEvent.click(third.container.querySelector('[data-act="resume-go"]') as HTMLElement);
    expect(third.container.querySelector('[data-session="rest-strip"]')).toBeNull();
    third.unmount();
  });

  it('после split-замены шапка считает и подходы под плановым именем', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayWithActivator()]} weekNumber={1} focus="BB" />);
    startMain(container);
    // Два подхода «Жима» (из трёх рабочих).
    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(btn(container, 'OK')!);
    fireEvent.click(container.querySelector('[data-act="swap-exercise"]') as HTMLElement);
    const option = Array.from(container.querySelectorAll('[data-act="swap-option"]')).find((b) =>
      (b.textContent || '').includes('Жим гантелей лёжа'),
    ) as HTMLElement | undefined;
    expect(option).toBeTruthy();
    fireEvent.click(option!);

    // 2 записанных + 1 оставшийся; старые подходы не теряются из прогресса.
    expect(container.textContent).toContain('2/3 подходов');
    unmount();
  });
});
