/**
 * execution-day-start — выбор дня плана ПЛ/ББ и старт именно этого дня.
 *
 * Контракт:
 *  1. Свёрнутая карточка плана даёт выбрать день (чипы 44px) и стартует его же.
 *  2. Индекс дня совпадает с homescreen-виджетом (`resolveWorkoutPlan`):
 *     тот же фильтр слотов, `startDate`, число сессий недели и выбор дня.
 *  3. Внешний `he-plan-day-selected` переключает открытый плеер в фазе ready,
 *     но не меняет день под уже идущей сессией.
 *  4. SessionPlayer монтируется при первом открытии и переживает «Свернуть».
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { ExecutionZone } from '../ExecutionZone';
import {
  PLAN_DAY_SELECTION_KEY,
  PLAN_DAY_SELECTED_EVENT,
  readPlanDaySelection,
  todayPlanDate,
  writePlanDaySelection,
} from '../../../../core/plan-day-selection';
import { resolveWorkoutPlan } from '../../../native/widget-sync';
import { loadActiveSession, saveActiveSession, type WorkoutSession } from '../../../../engines/workout-logger.engine';

const noop = () => {};

const mkRuntime = (days: any[]) => ({
  track: 'pl',
  focus: 'Жим',
  week: 1,
  // Якорь «сегодня»: первый слот плана приходится ровно на сегодняшнюю дату.
  startDate: todayPlanDate(),
  days,
});

const day = (label: string, exercise: string) => ({
  label,
  exercises: [
    {
      name: exercise,
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: [{ weight: 80, reps: 8, rir: 2 }],
    },
  ],
});

const RUNTIME = () =>
  mkRuntime([
    day('День 1 · Грудь', 'Жим штанги лёжа'),
    day('День 2 · Спина', 'Тяга штанги'),
    day('День 3 · Ноги', 'Приседания со штангами'),
  ]);

const micro = {
  mesocycleType: 'accumulation',
  days: [
    {
      day: 'День 1 · Грудь',
      isTraining: true,
      exercises: [{ name: 'Жим штанги лёжа', sets: 3, reps: 8, weight: 80, restSec: 90 }],
    },
  ],
} as any;

const chipIndex = (root: ParentNode): number =>
  Array.from(root.querySelectorAll('[aria-label^="Выбрать день плана:"]')).findIndex(
    (el) => el.getAttribute('aria-pressed') === 'true',
  );

const Harness: React.FC<{ runtime?: any }> = ({ runtime }) => {
  const [open, setOpen] = React.useState(false);
  const [started, setStarted] = React.useState(false);
  return (
    <ExecutionZone
      tab="runtime"
      goal=""
      level=""
      recovery={3}
      trainingOutput={null}
      macrocycle={{ name: 'Микроцикл' } as any}
      currentMicrocycle={runtime ? null : micro}
      selectedWeek={1}
      runtimeDay={0}
      setRuntimeDay={noop as any}
      runtimeExIdx={0}
      setRuntimeExIdx={noop as any}
      runtimeLogs={{}}
      setRuntimeLogs={noop as any}
      runtimeStarted={started}
      setRuntimeStarted={setStarted}
      plRuntime={runtime ?? null}
      plRunOpen={open}
      setPlRunOpen={setOpen}
      runtimeSetW={0}
      setRuntimeSetW={noop as any}
      runtimeSetR={0}
      setRuntimeSetR={noop as any}
      runtimeSetRP={0}
      setRuntimeSetRP={noop as any}
      runtimeSetRI={0}
      setRuntimeSetRI={noop as any}
      diary={{} as any}
      onRefresh={noop}
    />
  );
};

const mkLiveSession = (): WorkoutSession => ({
  sessionId: 'sess_live_day',
  date: todayPlanDate(),
  startTime: '10:00',
  endTime: '',
  durationMin: 0,
  focus: 'День 1 · Грудь',
  exercises: [
    {
      exerciseId: 'bench',
      exerciseName: 'Жим штанги лёжа',
      pattern: 'horizontal_push',
      muscleGroup: 'chest',
      order: 1,
      sets: [{ setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, isPR: false, notes: '' }],
      totalVolume: 640,
      best1RM: 100,
      avgRPE: 8,
    },
  ],
  totalVolume: 640,
  totalSets: 1,
  totalReps: 8,
  avgIntensity: 8,
  prCount: 0,
  notes: '',
  weekNumber: 1,
  mesocycleWeek: 1,
});

describe('ExecutionZone: выбор дня плана', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('чипы дней + явный CTA «Начать день N · label»; выбор пишется в общий ключ', () => {
    const runtime = RUNTIME();
    const { container } = render(<Harness runtime={runtime} />);

    expect(container.querySelectorAll('[aria-label^="Выбрать день плана:"]').length).toBe(3);
    const cta = container.querySelector('[data-act="session-start"]') as HTMLElement;
    expect(cta.textContent).toContain('Начать день 1');
    expect(cta.textContent).toContain('День 1 · Грудь');

    fireEvent.click(container.querySelector('[aria-label="Выбрать день плана: День 3 · Ноги"]') as HTMLElement);

    expect(readPlanDaySelection()).toMatchObject({ date: todayPlanDate(), dayIndex: 2 });
    const ctaAfter = container.querySelector('[data-act="session-start"]') as HTMLElement;
    expect(ctaAfter.textContent).toContain('Начать день 3');
    expect(ctaAfter.textContent).toContain('День 3 · Ноги');
    expect(chipIndex(container)).toBe(2);
  });

  it('CTA открывает плеер выбранным днём (активный чип), а один день — без полосы', async () => {
    const { container } = render(<Harness runtime={RUNTIME()} />);
    const holder = container.querySelector('[data-session="player"]') as HTMLElement;
    // До первого открытия плеер не смонтирован, но контейнер уже есть.
    expect(holder.querySelector('[role="tab"]')).toBeNull();

    fireEvent.click(container.querySelector('[aria-label="Выбрать день плана: День 3 · Ноги"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="session-start"]') as HTMLElement);

    await waitFor(() => expect(container.querySelector('[data-session="player"] [role="tab"]')).not.toBeNull());
    const player = container.querySelector('[data-session="player"]') as HTMLElement;
    expect(player.style.display).toBe('block');
    const active = player.querySelector('[aria-label="Выбрать День 3 · Ноги"]') as HTMLElement;
    expect(active).not.toBeNull();
    expect(active.getAttribute('aria-pressed')).toBe('true');

    // «Свернуть» прячет карточку, но не размонтирует плеер.
    fireEvent.click(container.querySelector('[aria-label="Свернуть проведение"]') as HTMLElement);
    const holderAfter = container.querySelector('[data-session="player"]') as HTMLElement;
    expect(holderAfter).toBe(player);
    expect(holderAfter.style.display).toBe('none');
    expect(holderAfter.querySelector('[role="tab"]')).not.toBeNull();

    cleanup();
    const oneDay = render(<Harness runtime={mkRuntime([day('День 1 · Грудь', 'Жим штанги лёжа')])} />);
    expect(oneDay.container.querySelectorAll('[aria-label^="Выбрать день плана:"]').length).toBe(0);
    expect(oneDay.container.querySelector('[data-act="session-start"]')!.textContent).toContain('Начать день 1');
  });

  it('внешний выбор дня переключает открытый плеер в фазе ready', async () => {
    const { container } = render(<Harness runtime={RUNTIME()} />);
    fireEvent.click(container.querySelector('[data-act="session-start"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-session="player"] [role="tab"]')).not.toBeNull());

    act(() => {
      localStorage.setItem(
        PLAN_DAY_SELECTION_KEY,
        JSON.stringify({ date: todayPlanDate(), dayIndex: 1, updatedAt: Date.now() }),
      );
      window.dispatchEvent(new Event(PLAN_DAY_SELECTED_EVENT));
    });

    await waitFor(() => {
      const day2 = container.querySelector('[aria-label="Выбрать День 2 · Спина"]');
      expect(day2?.getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('живая сессия не переключается под ней внешним выбором дня', async () => {
    saveActiveSession(mkLiveSession(), 3);
    const { container } = render(<Harness runtime={RUNTIME()} />);
    fireEvent.click(container.querySelector('[data-act="session-start"]') as HTMLElement);

    const resume = Array.from(container.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Продолжить тренировку'),
    ) as HTMLElement | undefined;
    expect(resume).toBeTruthy();
    fireEvent.click(resume!);
    expect(container.textContent).toContain('Завершить');

    act(() => {
      localStorage.setItem(
        PLAN_DAY_SELECTION_KEY,
        JSON.stringify({ date: todayPlanDate(), dayIndex: 2, updatedAt: Date.now() }),
      );
      window.dispatchEvent(new Event(PLAN_DAY_SELECTED_EVENT));
    });

    // Плеер в фазе main: день под идущей сессией не меняется.
    expect(container.querySelector('[aria-label="Выбрать День 1 · Грудь"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[aria-label="Выбрать День 3 · Ноги"]')?.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('паритет с виджетом: тот же день, что resolveWorkoutPlan', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('без сохранённого выбора активный чип = dayIndex виджета', () => {
    const runtime = RUNTIME();
    localStorage.setItem('he_pl_runtime', JSON.stringify(runtime));
    const plan = resolveWorkoutPlan(todayPlanDate());
    expect(plan).not.toBeNull();

    const { container } = render(<Harness runtime={runtime} />);
    expect(chipIndex(container)).toBe(plan!.dayIndex);
    expect(container.textContent).toContain(plan!.label);
  });

  it('с сохранённым выбором активный чип = dayIndex виджета', () => {
    const runtime = RUNTIME();
    localStorage.setItem('he_pl_runtime', JSON.stringify(runtime));
    expect(writePlanDaySelection(todayPlanDate(), 1)).toBe(1);
    const plan = resolveWorkoutPlan(todayPlanDate());
    expect(plan?.dayIndex).toBe(1);

    const { container } = render(<Harness runtime={runtime} />);
    expect(chipIndex(container)).toBe(plan!.dayIndex);
  });

  it('слот без массива exercises пропускают оба пути', () => {
    const validA = day('День 1 · Грудь', 'Жим штанги лёжа');
    const validB = day('День 2 · Спина', 'Тяга штанги');
    const runtime = mkRuntime([{ label: 'Пустой слот' }, validA, validB]);
    localStorage.setItem('he_pl_runtime', JSON.stringify(runtime));

    const plan = resolveWorkoutPlan(todayPlanDate())!;
    expect(plan.planDays).toBe(2);

    const { container } = render(<Harness runtime={runtime} />);
    expect(container.querySelectorAll('[aria-label^="Выбрать день плана:"]').length).toBe(2);
    expect(chipIndex(container)).toBe(plan.dayIndex);
    expect(container.textContent).not.toContain('Пустой слот');
  });
});

describe('ExecutionZone: план дня', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('G5/G14: до старта показывает разминку и формат боя дня (неинтерактивно)', () => {
    const runtime = mkRuntime([
      {
        ...day('День 1 · Грудь', 'Жим штанги лёжа'),
        warmup: '3 мин пульс + мобилити плеч',
        fightSim: { line: 'Раунды: 6×3 мин / 1 мин' },
      },
    ]);
    const { container } = render(<Harness runtime={runtime} />);

    expect(container.querySelector('[data-pl="exec-warmup"]')?.textContent || '').toContain(
      '3 мин пульс + мобилити плеч',
    );
    expect(container.querySelector('[data-pl="exec-fightsim"]')?.textContent || '').toContain(
      'Раунды: 6×3 мин / 1 мин',
    );
  });

  it('G5/G14: без разминки/боя в плане блок не рисуется (ничего не досочиняем)', () => {
    const { container } = render(<Harness runtime={RUNTIME()} />);

    expect(container.querySelector('[data-pl="exec-warmup"]')).toBeNull();
    expect(container.querySelector('[data-pl="exec-fightsim"]')).toBeNull();
  });
});

describe('PLPlanView: «Начать работу по циклу» открывает карточку проведения', () => {
  it('шлёт he-workout-open, который TrainingScreen превращает в plRunOpen', () => {
    const plPlan = readFileSync('src/ui/screens/SRCBBScreen_parts/PLPlanView.tsx', 'utf8');
    // Событие идёт после записи he_pl_runtime и до навигации-фолбэка.
    const write = plPlan.indexOf("'he_pl_runtime'");
    const open = plPlan.indexOf("new Event('he-workout-open')");
    expect(write).toBeGreaterThan(-1);
    expect(open).toBeGreaterThan(write);
    expect(plPlan).toContain("__navigateToTrainingTab('runtime')");

    const screen = readFileSync('src/ui/screens/TrainingScreen.tsx', 'utf8');
    expect(screen).toContain("window.addEventListener('he-workout-open', onOpen)");
    expect(screen).toContain('if (hasPl) setPlRunOpen(true);');
  });
});

describe('ExecutionZone: ленивое монтирование плеера', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('до первого открытия SessionPlayer не смонтирован, после «Свернуть» — остаётся с подходом', async () => {
    const { container } = render(<Harness runtime={null} />);
    const holder = container.querySelector('[data-session="player"]') as HTMLElement;
    expect(holder).not.toBeNull();
    // Контейнер есть (на нём держится display), но сам плеер ещё не смонтирован.
    expect(holder.querySelector('[role="tab"]')).toBeNull();

    fireEvent.click(container.querySelector('[data-act="start-session"]') as HTMLElement);
    await waitFor(() => expect(holder.querySelector('[role="tab"]')).not.toBeNull());

    fireEvent.click(
      Array.from(holder.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Начать тренировку'),
      ) as HTMLElement,
    );
    fireEvent.click(
      Array.from(holder.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('К основной части'),
      ) as HTMLElement,
    );
    fireEvent.click(Array.from(holder.querySelectorAll('button')).find((b) => b.textContent === 'OK') as HTMLElement);
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);

    const playerBefore = holder.querySelector('[role="tab"]') as HTMLElement;
    fireEvent.click(container.querySelector('[aria-label="Свернуть проведение"]') as HTMLElement);
    expect(holder.style.display).toBe('none');
    // Тот же DOM: плеер не размонтирован, записанный подход на месте.
    expect(holder.querySelector('[role="tab"]')).toBe(playerBefore);
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);
  });
});
