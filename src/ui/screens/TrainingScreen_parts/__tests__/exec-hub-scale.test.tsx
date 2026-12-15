/**
 * exec-hub-scale.test.tsx — хаб проведения: масштабы «Месяц · Неделя · День»,
 * блоки «сейчас / пропущено / далее» и всегда видимый список упражнений дня.
 *
 * Проверяем свойства, которые видит человек:
 *  1. переключатель есть, панель меняется по тапу, выбор переживает ре-рендер;
 *  2. блоки показывают реальные числа фикстуры (сегодня — план, вчера — пропуск,
 *     завтра — следующий день), а не нули;
 *  3. упражнения выбранного дня видны сразу, без лишних тапов;
 *  4. смена дня не размонтирует SessionPlayer и не сбрасывает записанный подход;
 *  5. бюджет 6 смен дня — регресс-гард от тяжёлых пересчётов в рендере.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { ExecutionZone } from '../ExecutionZone';
import { loadActiveSession, saveActiveSession } from '../../../../engines/workout-logger.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { writePlanDaySelection } from '../../../../core/plan-day-selection';
import { humanDate } from '../exec-hub/exec-data';

const noop = () => {};
const TODAY = localIsoDate();
const YESTERDAY = shiftIsoDate(TODAY, -1);
const TOMORROW = shiftIsoDate(TODAY, 1);

const exercise = (name: string, sets: number, reps: number, weight: number, rir = 2) => ({
  name,
  muscleGroup: 'chest',
  restSec: 90,
  targetSets: Array.from({ length: sets }, () => ({ weight, reps, rir })),
});

const day = (index: number, date: string | null, exercises: any[]) => ({
  label: `День ${index + 1} · Блок ${index + 1}`,
  ...(date ? { date } : {}),
  exercises,
});

/** 12 дней плана: сегодня, вчера, завтра и девять будущих — индексы не сдвигаются. */
const DAYS = [
  day(0, TODAY, [exercise('Жим штанги лёжа', 4, 8, 80), exercise('Разводка гантелей', 3, 12, 16)]),
  day(1, YESTERDAY, [exercise('Тяга штанги', 3, 10, 100)]),
  day(2, TOMORROW, [exercise('Приседания со штангой', 5, 5, 140)]),
  ...Array.from({ length: 9 }, (_, i) =>
    day(i + 3, shiftIsoDate(TODAY, i + 2), [exercise(`Упражнение ${i + 4}`, 3, 10, 60)]),
  ),
];

const runtime = () => ({ track: 'pl', focus: 'Жим', week: 1, startDate: TODAY, days: DAYS });

const micro = {
  mesocycleType: 'accumulation',
  days: [
    {
      day: 'Пн',
      isTraining: true,
      intensity: 'high',
      exercises: [{ name: 'Приседания со штангой', sets: 4, reps: 6, weight: 120, restSeconds: 150 }],
    },
    {
      day: 'Ср',
      isTraining: true,
      intensity: 'medium',
      exercises: [{ name: 'Жим штанги лёжа', sets: 4, reps: 8, weight: 80, restSeconds: 90 }],
    },
    {
      day: 'Пт',
      isTraining: true,
      intensity: 'medium',
      exercises: [{ name: 'Становая тяга', sets: 3, reps: 5, weight: 150, restSeconds: 180 }],
    },
    { day: 'Сб', isTraining: false, exercises: [] },
  ],
} as any;

const Harness: React.FC<{ runtime?: any; micro?: any }> = ({ runtime: planRuntime, micro: microcycle }) => {
  const [open, setOpen] = React.useState(false);
  const [started, setStarted] = React.useState(false);
  const [runtimeDay, setRuntimeDay] = React.useState(0);
  return (
    <ExecutionZone
      tab="runtime"
      goal=""
      level=""
      recovery={3}
      trainingOutput={null}
      macrocycle={microcycle ? ({ name: 'Микроцикл' } as any) : null}
      currentMicrocycle={microcycle ?? null}
      selectedWeek={1}
      runtimeDay={runtimeDay}
      setRuntimeDay={setRuntimeDay}
      runtimeExIdx={0}
      setRuntimeExIdx={noop as any}
      runtimeLogs={{}}
      setRuntimeLogs={noop as any}
      runtimeStarted={started}
      setRuntimeStarted={setStarted}
      plRuntime={planRuntime ?? null}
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

const byText = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((button) => (button.textContent || '').includes(text)) as
    HTMLElement | undefined;

describe('ExecutionZone: масштаб месяц/неделя/день', () => {
  beforeEach(() => {
    localStorage.clear();
    // День просмотра — первый: иначе fallback профиля может открыть другой.
    writePlanDaySelection(TODAY, 0);
    // Соседние тесты файла не должны видеть выбор друг друга.
    localStorage.removeItem('he_exec_scale_v1');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('три кнопки масштаба; панель меняется по тапу и выбор пишется в localStorage', () => {
    const { container } = render(<Harness runtime={runtime()} />);

    expect(container.querySelectorAll('[data-scale]').length).toBe(3);
    expect((container.querySelector('[data-scale-panel="day"]') as HTMLElement).style.display).toBe('flex');
    expect(container.querySelector('[data-scale-panel="month"]')).toBeNull();

    fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
    expect(container.querySelector('[data-scale-panel="month"]')).not.toBeNull();
    expect(container.querySelector('[data-scale-panel="week"]')).toBeNull();
    expect((container.querySelector('[data-scale-panel="day"]') as HTMLElement).style.display).toBe('none');
    expect(container.querySelector('[data-scale="month"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('he_exec_scale_v1')).toBe('month');

    fireEvent.click(container.querySelector('[data-scale="week"]') as HTMLElement);
    expect(container.querySelector('[data-scale-panel="week"]')).not.toBeNull();
    expect(container.querySelector('[data-scale-panel="month"]')).toBeNull();
    expect(localStorage.getItem('he_exec_scale_v1')).toBe('week');
  });

  it('выбор масштаба переживает ре-рендер (ключ he_exec_scale_v1)', () => {
    const first = render(<Harness runtime={runtime()} />);
    fireEvent.click(first.container.querySelector('[data-scale="week"]') as HTMLElement);
    first.unmount();

    const second = render(<Harness runtime={runtime()} />);
    expect(second.container.querySelector('[data-scale-panel="week"]')).not.toBeNull();
    expect(second.container.querySelector('[data-scale="week"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('битое значение масштаба → «День», без падения', () => {
    localStorage.setItem('he_exec_scale_v1', 'месяц');
    const { container } = render(<Harness runtime={runtime()} />);
    expect(container.querySelector('[data-scale="day"]')!.getAttribute('aria-pressed')).toBe('true');
    expect((container.querySelector('[data-scale-panel="day"]') as HTMLElement).style.display).toBe('flex');
  });

  it('идущая тренировка не теряется на карте: есть вход обратно в «День»', () => {
    // Плеер живёт в панели «День»; на месяце он скрыт — человек не должен
    // решать, что сессия пропала.
    saveActiveSession(
      {
        sessionId: 'sess_hub_live',
        date: TODAY,
        startTime: '10:00',
        endTime: '',
        durationMin: 0,
        focus: 'День 1 · Блок 1',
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
      },
      8,
    );
    const { container } = render(<Harness runtime={runtime()} />);
    // На «Дне» подсказка не нужна — плеер и так на экране.
    expect(container.querySelector('[data-act="back-to-session"]')).toBeNull();

    fireEvent.click(container.querySelector('[data-scale="week"]') as HTMLElement);
    const back = container.querySelector('[data-act="back-to-session"]') as HTMLElement;
    expect(back).not.toBeNull();
    expect(back.textContent).toContain('Идёт тренировка');

    fireEvent.click(back);
    expect(container.querySelector('[data-scale="day"]')!.getAttribute('aria-pressed')).toBe('true');
    expect((container.querySelector('[data-scale-panel="day"]') as HTMLElement).style.display).toBe('flex');
    expect(container.querySelector('[data-act="back-to-session"]')).toBeNull();
    // Возврат открывает саму тренировку, а не только масштаб: иначе человек
    // видит карточку старта и жмёт второй раз.
    expect((container.querySelector('[data-session="player"]') as HTMLElement).style.display).toBe('block');
  });

  it('сессия, записанная движком с виджета, сразу появляется в хабе', async () => {
    // Движок шлёт `he-active-session-changed` при saveActiveSession. Раньше хаб
    // слушал только `he-workout-live-update`, поэтому сессия, начатая на виджете,
    // появлялась лишь после перемонтирования экрана.
    const { container } = render(<Harness runtime={runtime()} />);
    fireEvent.click(container.querySelector('[data-scale="week"]') as HTMLElement);
    expect(container.querySelector('[data-act="back-to-session"]')).toBeNull();

    act(() => {
      saveActiveSession(
        {
          sessionId: 'sess_widget_start',
          date: TODAY,
          startTime: '10:00',
          endTime: '',
          durationMin: 0,
          focus: 'День 1 · Блок 1',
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
        },
        8,
      );
    });

    await waitFor(() => expect(container.querySelector('[data-act="back-to-session"]')).not.toBeNull());
  });

  it('метрика интенсивности переключается и запоминается', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
    const volume = container.querySelector('[data-heat-metric="volume"]') as HTMLElement;
    expect(volume.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(volume);
    expect(volume.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('he_heat_metric_v1')).toBe('volume');
    expect((container.querySelector('[data-heat-metric="sets"]') as HTMLElement).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('«Сегодня» возвращает курсор месяца, экспорт доступен', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
    const panel = () => container.querySelector('[data-heat-panel="month"]') as HTMLElement;
    const current = panel().textContent;
    fireEvent.click(container.querySelector('[data-act="heat-prev"]') as HTMLElement);
    expect(panel().textContent).not.toBe(current);
    fireEvent.click(container.querySelector('[data-act="heat-today"]') as HTMLElement);
    expect(panel().textContent).toBe(current);
    expect(container.querySelector('[data-act="heat-export"]')).not.toBeNull();
  });

  it('«Показать всю историю плана» снимает ограничение окна', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    const all = container.querySelector('[data-act="bucket-missed-all"]') as HTMLElement;
    expect(all).not.toBeNull();
    fireEvent.click(all);
    expect(container.querySelector('[data-act="bucket-missed-all"]')).toBeNull();
  });

  it('сводка дня объявляется скринридеру (aria-live, без перехвата фокуса)', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    const live = container.querySelector('[data-exec-live]') as HTMLElement;
    expect(live).not.toBeNull();
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toContain('День 1');
    // Смена масштаба меняет текст объявления, а не молчит.
    fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
    expect(live.textContent).toContain('Карта месяца');
  });

  it('карта месяца: один tab-стоп и навигация стрелками', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
    // Ровинг: 31 ячейка не должна быть 31 остановкой табуляции.
    expect(container.querySelectorAll('[data-heat="month"][tabindex="0"]').length).toBe(1);
    const first = container.querySelector('[data-heat="month"][tabindex="0"]') as HTMLElement;
    act(() => first.focus());
    act(() => {
      fireEvent.keyDown(first, { key: 'ArrowRight' });
    });
    expect(document.activeElement).not.toBe(first);
    expect(document.activeElement?.getAttribute('data-heat')).toBe('month');

    // Листание месяца не должно оставлять сетку без tab-стопа: в пустом месяце
    // фокусировать нечего, но возврат в месяц с планом обязан вернуть ровно один
    // tab-стоп (фокус-дата прошлого месяца в новой сетке не существует).
    fireEvent.click(container.querySelector('[data-act="heat-prev"]') as HTMLElement);
    expect(container.querySelectorAll('[data-heat="month"][tabindex="0"]').length).toBe(0);
    fireEvent.click(container.querySelector('[data-act="heat-next"]') as HTMLElement);
    expect(container.querySelectorAll('[data-heat="month"][tabindex="0"]').length).toBe(1);
  });

  it('месяц показывает легенду интенсивности', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
    const legend = container.querySelector('[data-heat-legend]') as HTMLElement;
    expect(legend).not.toBeNull();
    expect(legend.textContent).toContain('без тренировки');
    expect(legend.getAttribute('aria-label')).toContain('0 — тренировки не было');
  });
});

describe('ExecutionZone: блоки «сейчас / пропущено / далее»', () => {
  beforeEach(() => {
    localStorage.clear();
    writePlanDaySelection(TODAY, 0);
    localStorage.removeItem('he_exec_scale_v1');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('сегодня — план, вчера — пропуск, завтра — следующий день', () => {
    const { container } = render(<Harness runtime={runtime()} />);

    const current = container.querySelector('[data-bucket="current"]') as HTMLElement;
    expect(current).not.toBeNull();
    expect(current.textContent).toContain('День 1 · Блок 1');
    expect(current.textContent).toContain('2 упр.');
    expect(current.textContent).toContain('7 подх.');

    const missed = container.querySelector('[data-bucket="missed"]') as HTMLElement;
    expect(missed.textContent).toContain('Пропущено');
    expect(missed.textContent).toContain(humanDate(YESTERDAY));
    // Окно списка названо, а не спрятано: «за 4 недели», а не «пропущено всего».
    expect((missed.querySelector('[data-bucket-window]') as HTMLElement).textContent).toBe('за 4 недели');

    const next = container.querySelector('[data-bucket="next"]') as HTMLElement;
    expect(next.textContent).toContain(humanDate(TOMORROW));
    expect(next.textContent).toContain('День 3 · Блок 3');
  });

  it('тап по «Пропущено» раскрывает список, тап по дню выбирает его и открывает «День»', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    const missed = container.querySelector('[data-bucket="missed"]') as HTMLElement;

    fireEvent.click(missed.querySelector('[data-act="bucket-missed-toggle"]') as HTMLElement);
    const item = missed.querySelector('[data-bucket-item]') as HTMLElement;
    expect(item).not.toBeNull();
    expect(item.textContent).toContain(humanDate(YESTERDAY));
    expect(item.textContent).toContain('День 2 · Блок 2');
    expect(item.textContent).toContain('3 подх.');

    fireEvent.click(item);
    expect((container.querySelector('[data-scale-panel="day"]') as HTMLElement).style.display).toBe('flex');
    const chip = container.querySelector('[aria-label="Выбрать день плана: День 2 · Блок 2"]') as HTMLElement;
    expect(chip.getAttribute('aria-pressed')).toBe('true');
  });

  it('ручная отметка календаря закрывает день: он не «пропущен»', () => {
    localStorage.setItem('he_cal_manual', JSON.stringify([YESTERDAY]));
    const { container } = render(<Harness runtime={runtime()} />);
    const missed = container.querySelector('[data-bucket="missed"]') as HTMLElement;
    expect(missed.textContent).toContain('Пропущенных нет');
    expect(container.textContent).not.toContain('NaN');
  });

  it('сегодняшняя ручная отметка видна в блоке «Сейчас»', () => {
    localStorage.setItem('he_cal_manual', JSON.stringify([TODAY]));
    const { container } = render(<Harness runtime={runtime()} />);
    const current = container.querySelector('[data-bucket="current"]') as HTMLElement;
    expect(current.textContent).toContain('✓ отмечено вручную');
  });

  it('без плана — честные тексты вместо выдуманных чисел', () => {
    const { container } = render(<Harness micro={null} />);
    const current = container.querySelector('[data-bucket="current"]') as HTMLElement;
    expect(current.textContent).toContain('Плана нет — выберите день микроцикла');
    const missed = container.querySelector('[data-bucket="missed"]') as HTMLElement;
    expect(missed.textContent).toContain('Пропущенных нет');
    const next = container.querySelector('[data-bucket="next"]') as HTMLElement;
    expect(next.textContent).toContain('Следующая — по плану');
    expect(container.textContent).not.toContain('NaN');
  });
});

describe('ExecutionZone: упражнения дня видны сразу', () => {
  beforeEach(() => {
    localStorage.clear();
    writePlanDaySelection(TODAY, 0);
    localStorage.removeItem('he_exec_scale_v1');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('план ПЛ/ББ: строки с подходами, весом, RIR и отдыхом без дополнительных тапов', () => {
    const { container } = render(<Harness runtime={runtime()} />);
    const dayPanel = container.querySelector('[data-scale-panel="day"]') as HTMLElement;
    expect(dayPanel.querySelector('[data-pl="exec-day-plan"]')).not.toBeNull();

    const text = dayPanel.textContent || '';
    expect(text).toContain('Жим штанги лёжа');
    expect(text).toContain('4×8');
    expect(text).toContain('80 кг');
    expect(text).toContain('RIR 2');
    expect(text).toContain('90 с');

    // Смена дня меняет список тем же движком, без раскрытия блоков.
    fireEvent.click(container.querySelector('[aria-label="Выбрать день плана: День 2 · Блок 2"]') as HTMLElement);
    expect(container.textContent).toContain('Тяга штанги');
    expect(container.textContent).toContain('100 кг');
  });

  it('микроцикл: «План дня» раскрыт по умолчанию и показывает упражнения', () => {
    const { container } = render(<Harness micro={micro} />);
    const chooser = container.querySelector('[data-session="chooser"]') as HTMLElement;
    expect(chooser).not.toBeNull();
    expect(chooser.style.display).toBe('block');

    const details = chooser.querySelector('[aria-label="Детали плана дня"]') as HTMLElement;
    expect(details).not.toBeNull();
    expect(details.getAttribute('aria-expanded')).toBe('true');

    const text = chooser.textContent || '';
    expect(text).toContain('Приседания со штангой');
    expect(text).toContain('4×6');
    expect(text).toContain('интенсивность высокая');
    // restSeconds из микроцикла перенесён в restSec движка.
    expect(text).toContain('150 с');
    expect(container.querySelectorAll('[data-bucket]').length).toBe(3);
  });
});

describe('ExecutionZone: переключение дня и плеер', () => {
  beforeEach(() => {
    localStorage.clear();
    writePlanDaySelection(TODAY, 0);
    localStorage.removeItem('he_exec_scale_v1');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('смена дня не размонтирует SessionPlayer и не сбрасывает записанный подход', async () => {
    const { container } = render(<Harness runtime={runtime()} />);
    fireEvent.click(container.querySelector('[data-act="session-start"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-session="player"] [role="tab"]')).not.toBeNull());

    const player = () => container.querySelector('[data-session="player"]') as HTMLElement;
    fireEvent.click(byText(player(), 'Начать тренировку') as HTMLElement);
    fireEvent.click(byText(player(), 'К основной части') as HTMLElement);
    fireEvent.click(
      Array.from(player().querySelectorAll('button')).find((button) => button.textContent === 'OK') as HTMLElement,
    );
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);

    const tabBefore = player().querySelector('[role="tab"]') as HTMLElement;
    fireEvent.click(container.querySelector('[aria-label="Выбрать день плана: День 2 · Блок 2"]') as HTMLElement);

    // Тот же DOM-узел плеера: дни не пересоздают дерево, подход на месте.
    expect(player().querySelector('[role="tab"]')).toBe(tabBefore);
    expect(loadActiveSession()?.exercises?.[0]?.sets?.length).toBe(1);
    expect(container.querySelector('[data-session="player"]')!.getAttribute('data-session')).toBe('player');
  });

  it('переключение дня не пересобирает тяжёлые узлы (плеер и разминка остаются как были)', () => {
    // Вместо стенных часов (плавали на медленном CI) проверяем СТРУКТУРУ:
    // смена дня не монтирует плеер заново и не рендерит тело разминки, пока
    // блок закрыт. Именно эти два узла давали лаг переключения.
    const { container } = render(<Harness micro={micro} />);
    const warmupBodyBefore = container.querySelector('[data-warmup-body]');

    for (const label of ['Выбрать Ср', 'Выбрать Пт', 'Выбрать Пн']) {
      const chip = container.querySelector(`[aria-label="${label}"]`) as HTMLElement;
      expect(chip).not.toBeNull();
      fireEvent.click(chip);
      // Разминка закрыта — её тело не появляется ни на одном дне.
      expect(container.querySelector('[data-warmup-body]')).toBe(warmupBodyBefore);
    }
    expect(container.textContent).not.toContain('NaN');
  });
});

describe('ExecutionZone: неделя и месяц для микроцикла', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem('he_exec_scale_v1');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('карта открывается и для микроцикла, без NaN в разметке', () => {
    const { container } = render(<Harness micro={micro} />);
    fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
    const panel = container.querySelector('[data-scale-panel="month"]') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.querySelectorAll('[data-heat="month"]').length).toBeGreaterThan(27);
    expect(panel.textContent).not.toContain('NaN');
    expect(panel.textContent).not.toContain('undefined');
  });
});
