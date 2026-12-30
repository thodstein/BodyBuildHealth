import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StudioExerciseV2 from '../StudioExerciseV2';
import ExerciseLabMerged from '../ExerciseLabMerged';
import { buildPrescriptionV2 } from '../../../../engines/studios/exercise-prescription-v2.engine';
import {
  getExerciseV2,
  getExerciseV2Enrichment,
  searchExerciseCatalogV2,
} from '../../../../engines/studios/exercise-catalog-v2.engine';
import { activeGymProfile } from '../../../../engines/gym-profile.engine';

const BENCH = 'Barbell Bench Press - Medium Grip';
const BENCH_ID = 'Barbell_Bench_Press_-_Medium_Grip';
const BENCH_RU = 'Жим штанги лёжа';
const SEARCH_LABEL = 'Поиск по каталогу упражнений v2';
const LOG_KEY = 'he_workout_log_v2';

interface DiarySet {
  weightKg?: number | string;
  weight?: number | string;
  reps?: number | string;
  rir?: number;
  rirMissing?: boolean;
  rpe?: number;
  setType?: string;
}

function makeWorkout(input: {
  date: string;
  sessionId?: string;
  exercises: Array<{ exerciseId?: string; exerciseName: string; sets: DiarySet[] }>;
}) {
  return {
    sessionId: input.sessionId ?? `session-${input.date}`,
    date: input.date,
    startTime: `${input.date}T10:00:00.000Z`,
    endTime: `${input.date}T11:05:00.000Z`,
    durationMin: 65,
    focus: 'full_body',
    exercises: input.exercises,
  };
}

function countText(container: HTMLElement): string {
  return container.querySelector('[data-exv2="count"]')?.textContent?.replace(/\s+/g, ' ').trim() || '';
}

function searchBench(container: HTMLElement) {
  fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: 'Bench Press' } });
  const item = container.querySelector(`[data-exv2-id="${BENCH_ID}"]`) as HTMLElement | null;
  expect(item).not.toBeNull();
  fireEvent.click(item as HTMLElement);
  return item as HTMLElement;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('StudioExerciseV2 — каталог упражнений v2 (E-01) и прескрипция (E-04)', () => {
  it('рендерит шапку, источник, счётчик «из 897» и первые упражнения без нативных select/checkbox', () => {
    const { container } = render(<StudioExerciseV2 />);

    expect(screen.getByRole('heading', { level: 2, name: 'Каталог упражнений v2' })).toBeInTheDocument();
    expect(screen.getAllByText(/free-exercise-db/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Unlicense/)).toBeInTheDocument();
    expect(countText(container)).toBe('Найдено 897 из 897');

    const items = container.querySelectorAll('[data-exv2="item"]');
    expect(items).toHaveLength(24);
    expect(items[0].textContent).toContain('3/4 Sit-Up');
    expect(within(items[0] as HTMLElement).getByText('Своё тело · Пресс')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Показать ещё' })).toBeInTheDocument();

    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('input[type="radio"]')).toBeNull();
  });

  it('поиск по запросу (Bench Press) уменьшает счётчик и находит упражнение', () => {
    const { container } = render(<StudioExerciseV2 />);
    const before = countText(container);

    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: 'Bench Press' } });
    const after = countText(container);
    expect(after).not.toBe(before);
    expect(after).toMatch(/^Найдено \d+ из 897$/);
    const found = Number(/^Найдено (\d+) из 897$/.exec(after)?.[1]);
    expect(found).toBeGreaterThan(0);
    expect(found).toBeLessThan(897);

    const item = container.querySelector(`[data-exv2-id="${BENCH_ID}"]`) as HTMLElement | null;
    expect(item).not.toBeNull();
    expect(item?.textContent).toContain(BENCH);
    expect(item?.textContent).toContain('Штанга');
    expect(item?.textContent).toContain('Грудь');
  });

  it('«Показать ещё» 24 → 48 и сброс видимой пагинации при смене поиска', () => {
    const { container } = render(<StudioExerciseV2 />);
    expect(container.querySelectorAll('[data-exv2="item"]')).toHaveLength(24);

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(container.querySelectorAll('[data-exv2="item"]')).toHaveLength(48);

    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: 'Bench Press' } });
    const filtered = container.querySelectorAll('[data-exv2="item"]');
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.length).toBeLessThanOrEqual(24);

    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: '' } });
    expect(container.querySelectorAll('[data-exv2="item"]')).toHaveLength(24);
  });

  it('пустое состояние поиска: запрос без совпадений → «Ничего не найдено»', () => {
    const { container } = render(<StudioExerciseV2 />);
    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), {
      target: { value: 'zzzz-нет-такого-упражнения-999' },
    });
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
    expect(container.querySelector('[data-exv2="item"]')).toBeNull();
    expect(countText(container)).toBe('Найдено 0 из 897');
  });

  it('фильтры по мышце и оборудованию через кнопки меняют счётчик', () => {
    const { container } = render(<StudioExerciseV2 />);
    const muscleGroup = container.querySelector('[data-exv2="filter-muscle"]') as HTMLElement;
    const equipmentGroup = container.querySelector('[data-exv2="filter-equipment"]') as HTMLElement;

    fireEvent.click(within(muscleGroup).getByRole('button', { name: 'Грудь' }));
    expect(countText(container)).toBe('Найдено 151 из 897');
    expect(within(muscleGroup).getByRole('button', { name: 'Грудь' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(within(equipmentGroup).getByRole('button', { name: 'Штанга' }));
    expect(countText(container)).toBe('Найдено 28 из 897');

    fireEvent.click(within(muscleGroup).getByRole('button', { name: 'Все' }));
    expect(countText(container)).toBe('Найдено 170 из 897');
    expect(within(muscleGroup).getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('выбор упражнения открывает карточку: характеристики, мышцы, инструкция и альтернативы', () => {
    const { container } = render(<StudioExerciseV2 />);
    const item = searchBench(container);
    expect(item).toHaveAttribute('aria-pressed', 'true');

    const card = container.querySelector('[data-exv2="card"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(within(card).getByRole('heading', { level: 3, name: BENCH })).toBeInTheDocument();
    expect(within(card).getByText('Оборудование: Штанга')).toBeInTheDocument();
    expect(within(card).getByText('Механика: многосуставное')).toBeInTheDocument();
    expect(within(card).getByText('Уровень: новичок')).toBeInTheDocument();
    expect(within(card).getByText('Категория: силовое')).toBeInTheDocument();
    expect(within(card).getByText('Усилие: толкающее')).toBeInTheDocument();
    expect(card.querySelector('[data-role="primary"]')?.textContent).toBe('Грудь');

    expect(within(card).getByText('Инструкция · free-exercise-db (EN)')).toBeInTheDocument();
    const instructions = card.querySelector('[data-exv2="instructions"]') as HTMLElement;
    expect(instructions.querySelectorAll('li').length).toBeGreaterThan(0);
    expect(instructions.textContent).toContain('Lie back on a flat bench');

    const alts = card.querySelectorAll('[data-exv2="alt"]');
    expect(alts.length).toBeGreaterThan(0);

    const altName = (alts[0] as HTMLElement).textContent || '';
    fireEvent.click(alts[0] as HTMLElement);
    const cardAfter = container.querySelector('[data-exv2="card"]') as HTMLElement;
    expect(within(cardAfter).getByRole('heading', { level: 3 }).textContent).toBe(altName);
    expect(cardAfter.querySelector('[data-exv2="card-title"]')?.textContent).toBe(altName);
  });

  it('прескрипция без истории: вес — прочерк, честные сообщения, без выдуманных кг и без RIR-контролов', () => {
    const { container } = render(<StudioExerciseV2 />);
    searchBench(container);

    const rx = container.querySelector('[data-exv2="prescription"]') as HTMLElement;
    expect(rx).not.toBeNull();
    const weight = container.querySelector('[data-exv2="rx-weight"]') as HTMLElement;
    expect(weight.getAttribute('data-state')).toBe('none');
    expect(weight.textContent).toContain('—');
    expect(weight.textContent).toContain('нет данных — нужна история или инвентарь зала');
    expect(weight.textContent).not.toMatch(/\d/);

    const source = container.querySelector('[data-exv2="rx-source"]') as HTMLElement;
    expect(source.getAttribute('data-source')).toBe('gym-step');
    expect(source.textContent).toContain('шаг из профиля зала, вес не выдуман');

    const warmup = container.querySelector('[data-exv2="rx-warmup"]') as HTMLElement;
    expect(warmup.querySelector('table')).toBeNull();
    expect(warmup.textContent).toContain('Разминочные подходы не рассчитаны');

    // Цель/уровень/RIR не влияют на движок — контролов и «RIR N» в UI нет.
    expect(within(rx).queryByRole('tablist', { name: 'Цель тренировки' })).toBeNull();
    expect(within(rx).queryByRole('tablist', { name: 'Уровень подготовки' })).toBeNull();
    expect(within(rx).queryByText(/RIR/i)).toBeNull();
    expect(rx.textContent || '').not.toMatch(/RIR/i);
    const volume = container.querySelector('[data-exv2="rx-volume"]') as HTMLElement;
    expect(volume.hasAttribute('data-rir')).toBe(false);
    expect(volume.textContent || '').not.toMatch(/RIR/i);
    expect(volume.querySelectorAll('.tstudio-metric-figure-l')).toHaveLength(1);
    expect(volume.textContent).toContain('Подходы × повторы');

    const historyCurrent = container.querySelector('[data-exv2="rx-history-current"]') as HTMLElement;
    expect(historyCurrent.getAttribute('data-mode')).toBe('auto-none');
    expect(historyCurrent.textContent).toContain('В дневнике пока нет записей подходов');
    expect(container.querySelector('[data-exv2="rx-history-list"]')).toBeNull();
  });

  it('прескрипция bodyweight: честные тексты про собственный вес и разминку', () => {
    const { container } = render(<StudioExerciseV2 />);
    const first = container.querySelector('[data-exv2="item"]') as HTMLElement;
    expect(first.textContent).toContain('3/4 Sit-Up');
    fireEvent.click(first);

    const source = container.querySelector('[data-exv2="rx-source"]') as HTMLElement;
    expect(source.getAttribute('data-source')).toBe('bodyweight');
    expect(source.textContent).toContain('своё тело, вес не выдуман');

    const rx = container.querySelector('[data-exv2="prescription"]') as HTMLElement;
    expect(rx.textContent).toContain(
      'Упражнение с собственным весом: добавочный вес не выдумывается — запишите подходы с добавленным весом.',
    );
    expect(rx.textContent).not.toContain('вес подтянется из истории');

    const warmup = container.querySelector('[data-exv2="rx-warmup"]') as HTMLElement;
    expect(warmup.textContent).toContain('Для упражнений с собственным весом разминочная лесенка не рассчитывается.');
  });

  it('прескрипция с EN-именем дневника (auto-matched): вес из double progression и разминка таблицей', () => {
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify([
        makeWorkout({
          date: '2026-12-20',
          exercises: [
            {
              exerciseId: 'bench',
              exerciseName: BENCH,
              sets: [
                { weightKg: 60, reps: 8, rir: 2, setType: 'work' },
                { weightKg: 60, reps: 8, rir: 2, setType: 'work' },
                { weightKg: 60, reps: 8, rir: 2, setType: 'work' },
              ],
            },
          ],
        }),
      ]),
    );

    const expected = buildPrescriptionV2({
      exerciseName: BENCH,
      goal: 'hypertrophy',
      level: 'intermediate',
      repsTarget: 8,
      setsTarget: 3,
      history: [
        { date: '2026-12-20', weightKg: 60, reps: 8, rir: 2 },
        { date: '2026-12-20', weightKg: 60, reps: 8, rir: 2 },
        { date: '2026-12-20', weightKg: 60, reps: 8, rir: 2 },
      ],
      gym: activeGymProfile(),
    });
    expect(expected.source).toBe('history');
    expect(expected.weightKg).toBe(62.5);
    expect(expected.warmup).toHaveLength(3);

    const { container } = render(<StudioExerciseV2 />);
    searchBench(container);

    const historyCurrent = container.querySelector('[data-exv2="rx-history-current"]') as HTMLElement;
    expect(historyCurrent.getAttribute('data-mode')).toBe('auto-matched');
    expect(historyCurrent.textContent).toContain(`История из дневника: «${BENCH}» · 3 подходов`);
    expect(within(historyCurrent).queryByRole('button', { name: 'Сбросить выбор (авто)' })).toBeNull();
    const opts = container.querySelectorAll('[data-exv2="rx-history-opt"]');
    expect(opts).toHaveLength(1);
    expect(opts[0].textContent).toBe(BENCH);
    expect(opts[0]).toHaveAttribute('aria-pressed', 'true');

    const weight = container.querySelector('[data-exv2="rx-weight"]') as HTMLElement;
    expect(weight.getAttribute('data-state')).toBe('value');
    expect(weight.textContent).toContain('62,5');
    expect(weight.textContent).toContain('кг');

    const source = container.querySelector('[data-exv2="rx-source"]') as HTMLElement;
    expect(source.getAttribute('data-source')).toBe('history');
    expect(source.textContent).toContain('из истории (double progression)');

    const volume = container.querySelector('[data-exv2="rx-volume"]') as HTMLElement;
    expect(volume.textContent).toContain('3 × 8');
    expect(volume.textContent).not.toMatch(/RIR/i);

    const rounding = container.querySelector('[data-exv2="rx-rounding"]') as HTMLElement;
    expect(rounding.textContent).toContain('2.5 кг');

    const warmup = container.querySelector('[data-exv2="rx-warmup"]') as HTMLElement;
    const table = within(warmup).getByRole('table', { name: `Разминочные подходы: ${BENCH}` });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(expected.warmup.length);
    expect(table.textContent).toContain('25');
    expect(table.textContent).toContain('37,5');
    expect(table.textContent).toContain('50');
  });

  it('русский дневник: имена по свежести, ручной выбор из rx-history-list даёт double progression', () => {
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify([
        makeWorkout({
          date: '2026-12-20',
          exercises: [
            {
              exerciseName: BENCH_RU,
              sets: [
                { weightKg: 60, reps: 8, rir: 2, setType: 'work' },
                { weightKg: 60, reps: 8, rir: 2, setType: 'work' },
                { weightKg: 60, reps: 8, rir: 2, setType: 'work' },
              ],
            },
          ],
        }),
        makeWorkout({
          date: '2026-12-22',
          exercises: [
            {
              exerciseName: 'Присед со штангой',
              sets: [{ weightKg: 100, reps: 5, rir: 1, setType: 'work' }],
            },
          ],
        }),
      ]),
    );

    const historySets = [
      { date: '2026-12-20', weightKg: 60, reps: 8, rir: 2 },
      { date: '2026-12-20', weightKg: 60, reps: 8, rir: 2 },
      { date: '2026-12-20', weightKg: 60, reps: 8, rir: 2 },
    ];
    const expected = buildPrescriptionV2({
      exerciseName: BENCH,
      goal: 'hypertrophy',
      level: 'intermediate',
      repsTarget: 8,
      setsTarget: 3,
      history: historySets,
      gym: activeGymProfile(),
    });
    expect(expected.source).toBe('history');
    expect(expected.weightKg).toBe(62.5);

    const { container } = render(<StudioExerciseV2 />);
    searchBench(container);

    const historyCurrent = container.querySelector('[data-exv2="rx-history-current"]') as HTMLElement;
    expect(historyCurrent.getAttribute('data-mode')).toBe('auto-none');
    expect(historyCurrent.textContent).toContain(
      'В дневнике нет упражнения с таким названием (дневник хранит русские названия). Выберите упражнение дневника вручную:',
    );

    const list = container.querySelector('[data-exv2="rx-history-list"]') as HTMLElement;
    expect(list).not.toBeNull();
    const opts = Array.from(list.querySelectorAll('[data-exv2="rx-history-opt"]')) as HTMLElement[];
    expect(opts.map((o) => o.textContent)).toEqual(['Присед со штангой', BENCH_RU]);
    expect(opts.every((o) => o.getAttribute('aria-pressed') === 'false')).toBe(true);

    // без выбора — вес не выдуман
    expect((container.querySelector('[data-exv2="rx-weight"]') as HTMLElement).getAttribute('data-state')).toBe('none');

    fireEvent.click(opts[1]);

    const manualCurrent = container.querySelector('[data-exv2="rx-history-current"]') as HTMLElement;
    expect(manualCurrent.getAttribute('data-mode')).toBe('manual');
    expect(manualCurrent.textContent).toContain(`История из дневника: «${BENCH_RU}» · 3 подходов`);
    const activeOpt = list.querySelector('[data-exv2="rx-history-opt"][aria-pressed="true"]') as HTMLElement;
    expect(activeOpt.textContent).toBe(BENCH_RU);

    const weight = container.querySelector('[data-exv2="rx-weight"]') as HTMLElement;
    expect(weight.getAttribute('data-state')).toBe('value');
    expect(weight.textContent).toContain('62,5');
    expect(weight.textContent).toContain('кг');

    const source = container.querySelector('[data-exv2="rx-source"]') as HTMLElement;
    expect(source.getAttribute('data-source')).toBe('history');
    expect(source.textContent).toContain('из истории (double progression)');

    const warmup = container.querySelector('[data-exv2="rx-warmup"]') as HTMLElement;
    expect(within(warmup).getByRole('table', { name: `Разминочные подходы: ${BENCH}` })).toBeInTheDocument();
    expect(warmup.querySelectorAll('tbody tr')).toHaveLength(expected.warmup.length);

    fireEvent.click(within(manualCurrent).getByRole('button', { name: 'Сбросить выбор (авто)' }));
    const resetCurrent = container.querySelector('[data-exv2="rx-history-current"]') as HTMLElement;
    expect(resetCurrent.getAttribute('data-mode')).toBe('auto-none');
    expect((container.querySelector('[data-exv2="rx-weight"]') as HTMLElement).getAttribute('data-state')).toBe('none');
  });

  it('старый формат weight и разминочные подходы (setType) не ломают и не попадают в историю', () => {
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify([
        makeWorkout({
          date: '2026-12-21',
          exercises: [
            {
              exerciseName: BENCH,
              sets: [
                { weight: 70, reps: 10, setType: 'warmup', rir: 4 },
                { weightKg: 75, reps: 5, setType: 'Разминка' },
                { weight: 60, reps: 8, rir: 2, setType: 'work' },
                { weight: 60, reps: 8, rir: 2 },
                { weightKg: 60, reps: 8, rir: 2, rpe: 8 },
                { weight: 0, reps: 8 },
                { weight: 60, reps: 0 },
                { weight: '60', reps: 8 },
              ],
            },
          ],
        }),
      ]),
    );

    const { container } = render(<StudioExerciseV2 />);
    searchBench(container);

    const historyCurrent = container.querySelector('[data-exv2="rx-history-current"]') as HTMLElement;
    expect(historyCurrent.getAttribute('data-mode')).toBe('auto-matched');
    expect(historyCurrent.textContent).toContain(`История из дневника: «${BENCH}» · 3 подходов`);

    const weight = container.querySelector('[data-exv2="rx-weight"]') as HTMLElement;
    expect(weight.getAttribute('data-state')).toBe('value');
    expect(weight.textContent).toContain('62,5');

    const source = container.querySelector('[data-exv2="rx-source"]') as HTMLElement;
    expect(source.getAttribute('data-source')).toBe('history');
  });

  it('битый JSON в he_workout_log_v2 → пустая история без падения', () => {
    localStorage.setItem(LOG_KEY, 'not-json{{{');
    const { container } = render(<StudioExerciseV2 />);
    searchBench(container);

    const historyCurrent = container.querySelector('[data-exv2="rx-history-current"]') as HTMLElement;
    expect(historyCurrent.getAttribute('data-mode')).toBe('auto-none');
    expect(historyCurrent.textContent).toContain('В дневнике пока нет записей подходов');
    expect(container.querySelector('[data-exv2="rx-history-list"]')).toBeNull();

    const weight = container.querySelector('[data-exv2="rx-weight"]') as HTMLElement;
    expect(weight.getAttribute('data-state')).toBe('none');
    const source = container.querySelector('[data-exv2="rx-source"]') as HTMLElement;
    expect(source.getAttribute('data-source')).toBe('gym-step');
  });

  it('controlled-степпер повторов пересчитывает прескрипцию', () => {
    const { container } = render(<StudioExerciseV2 />);
    searchBench(container);

    expect(container.querySelector('[data-exv2="rx-volume"]')?.getAttribute('data-reps')).toBe('8');
    fireEvent.click(screen.getByRole('button', { name: 'Повторы (цель): увеличить' }));
    const volume = container.querySelector('[data-exv2="rx-volume"]') as HTMLElement;
    expect(volume.getAttribute('data-reps')).toBe('9');
    expect(volume.textContent).toContain('3 × 9');
  });

  it('кнопка «← Назад к лаборатории» вызывает onClose', () => {
    const onClose = vi.fn();
    render(<StudioExerciseV2 onClose={onClose} />);
    expect(screen.getByRole('button', { name: /Назад к лаборатории/ })).toHaveTextContent('← Назад к лаборатории');
    fireEvent.click(screen.getByRole('button', { name: /Назад к лаборатории/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

function visibleIds(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('[data-exv2="item"]')).map(
    (el) => el.getAttribute('data-exv2-id') || '',
  );
}

describe('StudioExerciseV2 — фильтры R5 (вектор силы, тип, паттерн, тумблеры) и обогащение карточки', () => {
  it('фильтры «Вектор силы», «Тип» и «Паттерн» меняют счётчик и состав списка, aria-pressed и сброс пагинации', () => {
    const { container } = render(<StudioExerciseV2 />);
    const forceGroup = container.querySelector('[data-exv2="filter-force"]') as HTMLElement;
    const categoryGroup = container.querySelector('[data-exv2="filter-category"]') as HTMLElement;
    const patternGroup = container.querySelector('[data-exv2="filter-pattern"]') as HTMLElement;
    expect(forceGroup).not.toBeNull();
    expect(categoryGroup).not.toBeNull();
    expect(patternGroup).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(container.querySelectorAll('[data-exv2="item"]')).toHaveLength(48);

    // Вектор силы: Жим → 406 push, пагинация сброшена до 24
    const pushBtn = within(forceGroup).getByRole('button', { name: 'Жим' });
    expect(pushBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pushBtn);
    expect(pushBtn).toHaveAttribute('aria-pressed', 'true');
    expect(countText(container)).toBe('Найдено 406 из 897');
    expect(container.querySelectorAll('[data-exv2="item"]')).toHaveLength(24);
    expect(visibleIds(container)).toEqual(
      searchExerciseCatalogV2({ force: 'push', limit: 200 })
        .slice(0, 24)
        .map((e) => e.id),
    );
    // «Все» снимает фильтр
    fireEvent.click(within(forceGroup).getByRole('button', { name: 'Все' }));
    expect(countText(container)).toBe('Найдено 897 из 897');
    expect(pushBtn).toHaveAttribute('aria-pressed', 'false');

    // Тип: Растяжка → 121 stretching
    const stretchBtn = within(categoryGroup).getByRole('button', { name: 'Растяжка' });
    fireEvent.click(stretchBtn);
    expect(stretchBtn).toHaveAttribute('aria-pressed', 'true');
    expect(countText(container)).toBe('Найдено 121 из 897');
    expect(visibleIds(container)).toEqual(
      searchExerciseCatalogV2({ category: 'stretching', limit: 200 })
        .slice(0, 24)
        .map((e) => e.id),
    );
    fireEvent.click(stretchBtn);
    expect(countText(container)).toBe('Найдено 897 из 897');

    // Паттерн: Присед → 84 squat, жим лёжа отсутствует
    const squatBtn = within(patternGroup).getByRole('button', { name: 'Присед' });
    fireEvent.click(squatBtn);
    expect(squatBtn).toHaveAttribute('aria-pressed', 'true');
    expect(countText(container)).toBe('Найдено 84 из 897');
    expect(visibleIds(container)).toEqual(
      searchExerciseCatalogV2({ pattern: 'squat', limit: 200 })
        .slice(0, 24)
        .map((e) => e.id),
    );
    expect(visibleIds(container)).not.toContain(BENCH_ID);
    const hint = container.querySelector('[data-exv2="enrichment-hint"]') as HTMLElement;
    expect(hint).not.toBeNull();
    expect(hint.textContent).toContain('Паттерн/SFR/профиль — ориентир');
    fireEvent.click(squatBtn);
    expect(countText(container)).toBe('Найдено 897 из 897');
    expect(container.querySelector('[data-exv2="enrichment-hint"]')).toBeNull();
  });

  it('тумблеры SFR ≥ 4 / lengthened / унилатеральные / без осевой: aria-pressed, счётчики, снятие кликом, пустое состояние', () => {
    const { container } = render(<StudioExerciseV2 />);
    const sfr = container.querySelector('[data-exv2="toggle-sfr4"]') as HTMLElement;
    const lengthened = container.querySelector('[data-exv2="toggle-lengthened"]') as HTMLElement;
    const unilateral = container.querySelector('[data-exv2="toggle-unilateral"]') as HTMLElement;
    const axialFree = container.querySelector('[data-exv2="toggle-axial-free"]') as HTMLElement;

    fireEvent.click(sfr);
    expect(sfr).toHaveAttribute('aria-pressed', 'true');
    expect(countText(container)).toBe('Найдено 73 из 897');
    expect(visibleIds(container)).toEqual(
      searchExerciseCatalogV2({ sfrMin: 4, limit: 200 })
        .slice(0, 24)
        .map((e) => e.id),
    );
    expect(container.querySelector('[data-exv2="enrichment-hint"]')).not.toBeNull();
    fireEvent.click(sfr);
    expect(sfr).toHaveAttribute('aria-pressed', 'false');
    expect(countText(container)).toBe('Найдено 897 из 897');

    fireEvent.click(lengthened);
    expect(lengthened).toHaveAttribute('aria-pressed', 'true');
    expect(countText(container)).toBe('Найдено 114 из 897');
    expect(visibleIds(container)).toEqual(
      searchExerciseCatalogV2({ lengthened: true, limit: 200 })
        .slice(0, 24)
        .map((e) => e.id),
    );
    fireEvent.click(lengthened);
    expect(countText(container)).toBe('Найдено 897 из 897');

    fireEvent.click(unilateral);
    expect(unilateral).toHaveAttribute('aria-pressed', 'true');
    expect(countText(container)).toBe('Найдено 32 из 897');
    expect(visibleIds(container)).toEqual(
      searchExerciseCatalogV2({ unilateral: true, limit: 200 })
        .slice(0, 24)
        .map((e) => e.id),
    );
    fireEvent.click(unilateral);
    expect(countText(container)).toBe('Найдено 897 из 897');

    fireEvent.click(axialFree);
    expect(axialFree).toHaveAttribute('aria-pressed', 'true');
    expect(countText(container)).toBe('Найдено 801 из 897');
    expect(visibleIds(container)).toEqual(
      searchExerciseCatalogV2({ axialFree: true, limit: 200 })
        .slice(0, 24)
        .map((e) => e.id),
    );
    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: 'Barbell Squat' } });
    expect(container.querySelector(`[data-exv2-id="Barbell_Squat"]`)).toBeNull();

    // комбинация: без осевой + SFR ≥ 4 → пусто или только валидные; «Ничего не найдено» при несовместимом запросе
    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: 'zzzz-нет-такого-999' } });
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
    expect(countText(container)).toBe('Найдено 0 из 897');

    fireEvent.change(screen.getByLabelText(SEARCH_LABEL), { target: { value: '' } });
    fireEvent.click(axialFree);
    expect(axialFree).toHaveAttribute('aria-pressed', 'false');
    expect(countText(container)).toBe('Найдено 897 из 897');
  });

  it('карточка деталей показывает теги SFR/профиль/lengthened/осевая/legacy и примечание «ориентир»', () => {
    const { container } = render(<StudioExerciseV2 />);
    const search = screen.getByLabelText(SEARCH_LABEL);

    fireEvent.change(search, { target: { value: 'Flat Bench Cable Flyes' } });
    const flyItem = container.querySelector('[data-exv2-id="Flat_Bench_Cable_Flyes"]') as HTMLElement | null;
    expect(flyItem).not.toBeNull();
    fireEvent.click(flyItem as HTMLElement);
    let card = container.querySelector('[data-exv2="card"]') as HTMLElement;
    expect(within(card).getByText('Паттерн: Изоляция (ориентир)')).toBeInTheDocument();
    expect(within(card).getByText('SFR 5/5 (оценка)')).toBeInTheDocument();
    expect(within(card).getByText('растянутая позиция (lengthened)')).toBeInTheDocument();
    expect(within(card).getByText('Паттерн/профиль — ориентир, не норматив.')).toBeInTheDocument();
    expect(card.textContent || '').not.toMatch(/NaN|undefined/);
    expect(getExerciseV2Enrichment(getExerciseV2('Flat_Bench_Cable_Flyes')!).sfr).toBe(5);

    fireEvent.change(search, { target: { value: 'Barbell Squat' } });
    const squatItem = container.querySelector('[data-exv2-id="Barbell_Squat"]') as HTMLElement | null;
    expect(squatItem).not.toBeNull();
    fireEvent.click(squatItem as HTMLElement);
    card = container.querySelector('[data-exv2="card"]') as HTMLElement;
    expect(within(card).getByText('Паттерн: Присед (ориентир)')).toBeInTheDocument();
    expect(within(card).getByText('средняя (mid)')).toBeInTheDocument();
    expect(within(card).getByText('осевая нагрузка')).toBeInTheDocument();
    expect(within(card).queryByText(/^SFR /)).toBeNull();
    expect(card.textContent || '').not.toMatch(/NaN|undefined/);

    fireEvent.change(search, { target: { value: 'Face Pull' } });
    const faceItem = container.querySelector('[data-exv2-id="Face_Pull"]') as HTMLElement | null;
    expect(faceItem).not.toBeNull();
    fireEvent.click(faceItem as HTMLElement);
    card = container.querySelector('[data-exv2="card"]') as HTMLElement;
    expect(within(card).getByText('SFR 4/5 (оценка)')).toBeInTheDocument();
    expect(within(card).getByText('Есть в основном каталоге')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'Barbell Lunge' } });
    const lungeItem = container.querySelector('[data-exv2-id="Barbell_Lunge"]') as HTMLElement | null;
    expect(lungeItem).not.toBeNull();
    fireEvent.click(lungeItem as HTMLElement);
    card = container.querySelector('[data-exv2="card"]') as HTMLElement;
    expect(within(card).getByText('одностороннее')).toBeInTheDocument();
  });
});

describe('ExerciseLabMerged → Каталог v2', () => {
  it('кнопка «Каталог v2» открывает панель, «← Назад к лаборатории» возвращает лабораторию', async () => {
    const { container } = render(<ExerciseLabMerged />);
    expect(screen.getByRole('heading', { level: 2, name: /Лаборатория упражнений/ })).toBeInTheDocument();
    expect(screen.queryByText(/Каталог v2 ·/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Каталог v2' }));
    await screen.findByRole('heading', { level: 2, name: 'Каталог упражнений v2' });
    expect(container.querySelector('[data-exv2="root"]')).not.toBeNull();
    expect(container.textContent || '').toContain('Найдено 897 из 897');

    fireEvent.click(screen.getByRole('button', { name: /Назад к лаборатории/ }));
    await waitFor(() => {
      expect(container.querySelector('[data-exv2="root"]')).toBeNull();
    });
    expect(screen.getByRole('heading', { level: 2, name: /Лаборатория упражнений/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Каталог v2' })).toBeInTheDocument();
  });
});
