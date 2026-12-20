/**
 * focus-player.test.tsx — «Зал-фокус» и гибкий зал в живом SessionPlayer:
 *  - один подход на экран, быстрый чип и крупная кнопка записи;
 *  - undo последнего подхода;
 *  - +подход сверх плана, +упражнение из каталога (план не переписывается);
 *  - отдых 2.0: источник и ±15 с.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { loadActiveSession } from '../../../../engines/workout-logger.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const dayPlan = (): PlayerDay => ({
  label: 'День 1 · верх',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'Грудь',
      restSec: 90,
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

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('he_focus_mode_v1', '1');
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

describe('FocusSessionView — зал-фокус в живом плеере', () => {
  it('показывает один подход, пишет его, даёт отменить и меняет отдых ±15', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);

    // «Зал-фокус» — полноэкранный портал верхнего уровня, а не карточка внутри хаба.
    const shell = document.querySelector('[data-session="focus-shell"]') as HTMLElement | null;
    expect(shell).not.toBeNull();
    expect(shell?.parentElement).toBe(document.body);
    expect(shell?.style.position).toBe('fixed');
    expect(document.querySelector('[data-session="focus-player"]')).not.toBeNull();
    expect(document.querySelector('[data-session="focus-ex-name"]')?.textContent).toBe('Жим штанги лёжа');
    expect(document.querySelector('[data-session="focus-set-number"]')?.textContent).toContain('1');

    // Крупный степпер: +2.5 кг (шаг из профиля зала «Зал») → 82.5.
    fireEvent.click(document.querySelector('[data-act="focus-weight-plus"]') as HTMLElement);
    const wInput = document.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(wInput.value).toBe('82.5');
    // Чип «По плану» возвращает 80.
    fireEvent.click(document.querySelector('[data-act="focus-quick-plan"]') as HTMLElement);
    expect((document.querySelector('input[aria-label="вес"]') as HTMLInputElement).value).toBe('80');

    // Запись подхода → сессия, отдых, undo-снекбар.
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    const afterLog = loadActiveSession();
    expect(afterLog?.exercises[0].sets).toHaveLength(1);
    expect(afterLog?.exercises[0].sets[0].weightKg).toBe(80);
    expect(afterLog?.exercises[0].sets[0].reps).toBe(8);
    expect(document.querySelector('[data-session="undo-snackbar"]')).not.toBeNull();
    expect(document.querySelector('[data-session="focus-rest"]')?.textContent).toContain('План');
    expect(document.querySelector('[data-session="focus-rest"]')?.textContent).toContain('90 с');
    fireEvent.click(document.querySelector('[data-act="focus-rest-plus"]') as HTMLElement);
    expect(document.querySelector('[data-session="focus-rest"]')?.textContent).toContain('105 с');
    fireEvent.click(document.querySelector('[data-act="focus-rest-minus"]') as HTMLElement);
    expect(document.querySelector('[data-session="focus-rest"]')?.textContent).toContain('90 с');

    // Отмена возвращает сессию к состоянию до записи.
    fireEvent.click(document.querySelector('[data-act="undo-set"]') as HTMLElement);
    const afterUndo = loadActiveSession();
    expect(afterUndo?.exercises[0].sets || []).toHaveLength(0);
    expect(document.querySelector('[data-session="undo-snackbar"]')).toBeNull();
    unmount();
  });

  it('«＋ Подход» добавляет внеплановый подход, «＋ Упражнение» — упражнение из каталога', () => {
    const day = dayPlan();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="BB" />);
    startMain(container);

    // Добавляем третий подход к жиму (сверх двух плановых).
    fireEvent.click(document.querySelector('[data-act="focus-add-set"]') as HTMLElement);
    const chips = Array.from(document.querySelectorAll('[data-act="focus-set-chip"]')) as HTMLElement[];
    expect(chips).toHaveLength(3);
    // Выбираем третий подход и записываем его.
    fireEvent.click(chips[2]);
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    const live = loadActiveSession();
    expect(live?.exercises[0].sets).toHaveLength(1);
    expect(live?.exercises[0].sets[0].setNumber).toBe(3);
    // План, переданный в плеер, не мутирован.
    expect(day.exercises[0].targetSets).toHaveLength(2);

    // Добавляем упражнение из каталога.
    fireEvent.click(document.querySelector('[data-act="focus-add-exercise"]') as HTMLElement);
    const search = document.querySelector('input[aria-label="Поиск упражнения"]') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Планка' } });
    const pick = document.querySelector('[data-act="add-exercise-pick"]') as HTMLElement;
    expect(pick).not.toBeNull();
    fireEvent.click(pick);
    fireEvent.click(document.querySelector('[data-act="add-exercise-confirm"]') as HTMLElement);
    expect(document.querySelector('[data-session="focus-ex-name"]')?.textContent).toContain('Планка');
    expect((loadActiveSession()?.exercises || []).some((e) => e.exerciseName.includes('Планка'))).toBe(true);
    unmount();
  });

  it('отдых упражнения (60 с) и режим секундомера работают из «Ещё»', () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'timer' }));
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);

    // Задаём отдых упражнения 60 с через шит «Ещё».
    fireEvent.click(document.querySelector('[data-act="focus-more"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-ex-rest-60"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-more-done"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    expect(document.querySelector('[data-session="focus-rest"]')?.textContent).toContain('60 с');

    // Переключаем режим на секундомер и запускаем новый отдых (следующий подход).
    fireEvent.click(document.querySelector('[data-act="focus-rest-skip"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-more"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-rest-mode-stopwatch"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-more-done"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    const rest = document.querySelector('[data-session="focus-rest"]');
    expect(rest?.textContent).toContain('Секундомер');
    expect(rest?.querySelector('[data-act="focus-rest-minus"]')).toBeNull();
    expect(rest?.textContent).toContain('Стоп');
    expect(JSON.parse(localStorage.getItem('he_timer_settings') || '{}').mode).toBe('stopwatch');
    unmount();
  });

  it('пауза секундомера в первую секунду (0 с) не теряет отдых, resume продолжает его', () => {
    localStorage.setItem('he_timer_settings', JSON.stringify({ preset: 'plan', autoStart: true, mode: 'stopwatch' }));
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    const rest = () => document.querySelector('[data-session="focus-rest"]');
    expect(rest()?.textContent).toContain('Секундомер');

    // Пауза в первую секунду: elapsed = 0 — валидная пауза, карточка не исчезает.
    fireEvent.click(document.querySelector('[data-act="focus-pause"]') as HTMLElement);
    expect(document.querySelector('[data-session="focus-paused"]')).not.toBeNull();
    expect(rest()).not.toBeNull();
    expect(rest()?.textContent).toContain('Секундомер на паузе');
    expect(JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || '{}')).toMatchObject({
      timerMode: 'stopwatch',
      running: false,
      pausedSec: 0,
    });

    // «Продолжить»: секундомер снова считает вверх с того же места.
    fireEvent.click(document.querySelector('[data-act="focus-pause"]') as HTMLElement);
    expect(rest()?.textContent).toContain('Секундомер');
    expect(rest()?.textContent).not.toContain('на паузе');
    const rc = JSON.parse(localStorage.getItem('he_workout_rest_clock_v1') || '{}');
    expect(rc.timerMode).toBe('stopwatch');
    expect(rc.running).toBe(true);
    expect(rc.pausedSec).toBe(0);
    expect(rc.countUpStartedAt).toBeGreaterThan(0);
    unmount();
  });

  it('после записанного подхода замена честно предупреждает, что он останется за старым упражнением', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-rest-skip"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="focus-swap"]') as HTMLElement);
    const option = Array.from(document.querySelectorAll('[data-act="swap-option"]')).find((b) =>
      (b.textContent || '').includes('Жим гантелей лёжа'),
    ) as HTMLElement | undefined;
    expect(option).toBeTruthy();
    fireEvent.click(option!);
    const note = document.querySelector('[data-session="swap-logged-note"]');
    expect(note?.textContent).toContain('1 подх.');
    expect(note?.textContent).toContain('Жим штанги лёжа');
    unmount();
  });

  it('замена упражнения спрашивает «Только сегодня / Заменить в плане»', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);
    fireEvent.click(document.querySelector('[data-act="focus-swap"]') as HTMLElement);
    const option = Array.from(document.querySelectorAll('[data-act="swap-option"]')).find((b) =>
      (b.textContent || '').includes('Жим гантелей лёжа'),
    ) as HTMLElement | undefined;
    expect(option).toBeTruthy();
    fireEvent.click(option!);
    expect(document.querySelector('[data-session="swap-scope"]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-act="swap-scope-plan"]') as HTMLElement);
    expect(localStorage.getItem('he_pl_replace_pending_v1')).toBeTruthy();
    const live = loadActiveSession();
    expect(live?.swaps?.[0]?.to).toContain('Жим гантелей лёжа');
    unmount();
  });
});
