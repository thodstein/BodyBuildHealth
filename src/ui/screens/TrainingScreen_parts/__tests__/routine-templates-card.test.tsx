import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { RoutineTemplatesCard } from '../RoutineTemplatesCard';
import {
  ROUTINE_TEMPLATES_KEY,
  createEmptyRoutineTemplate,
  routineTemplateFromWorkout,
  saveRoutineTemplates,
} from '../../../../engines/routine-templates.engine';
import type { WorkoutLog } from '../../../../core/types';
import { _resetProfileModuleStateForTests, updateSection } from '../../../../core/profile-manager';

function makeWorkout(date = '2026-12-15', split = 'Верх', id = 'w_top'): WorkoutLog {
  return {
    id,
    date,
    duration: 60,
    split,
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: `${id}_ex`,
        date,
        exerciseId: 'bench_bar',
        exerciseName: 'Жим штанги лёжа',
        sets: [
          { weight: 80, reps: 8, rir: 2 },
          { weight: 82.5, reps: 5, rirMissing: true, rir: 0 },
        ],
        totalVolume: 1000,
        estimated1RM: 100,
        isCompound: true,
      },
    ],
  } as WorkoutLog;
}

const readStored = () => JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]');

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('RoutineTemplatesCard — SSR', () => {
  it('пустая история: рендерит заголовок/пустые состояния без исключений', () => {
    localStorage.clear();
    let html = '';
    expect(() => {
      html = renderToStaticMarkup(React.createElement(RoutineTemplatesCard, { historyWorkouts: [] }));
    }).not.toThrow();
    expect(html).toContain('Мои рутины');
    expect(html).toContain('Рутина на сегодня');
    expect(html).toContain('Сохранённые рутины');
    expect(html).toContain('Пока нет тренировок для шаблона');
    expect(html).toContain('＋ Пустая рутина');
    expect(html).not.toMatch(/NaN|undefined/);
  });

  it('SSR с историей тренировок (и legacy без exercises): список «Создать из тренировки» рендерится', () => {
    localStorage.clear();
    const history = [
      makeWorkout(),
      { id: 'legacy', date: '2020-01-01', split: '', exercises: undefined } as unknown as WorkoutLog,
    ];
    let html = '';
    expect(() => {
      html = renderToStaticMarkup(React.createElement(RoutineTemplatesCard, { historyWorkouts: history }));
    }).not.toThrow();
    expect(html).toContain('Создать из тренировки');
    expect(html).toContain('Верх');
    expect(html).toContain('Создать шаблон');
    expect(html).not.toMatch(/NaN|undefined/);
  });

  it('SSR без localStorage (среда без window) не падает', () => {
    vi.stubGlobal('localStorage', undefined);
    try {
      expect(() =>
        renderToStaticMarkup(React.createElement(RoutineTemplatesCard, { historyWorkouts: [] })),
      ).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('RoutineTemplatesCard — jsdom', () => {
  it('создаёт шаблон из тренировки, сохраняет в localStorage и показывает статус', () => {
    const { getByTestId, getByRole, container } = render(
      <RoutineTemplatesCard historyWorkouts={[makeWorkout()]} todayIso="2026-12-21" />,
    );
    const row = getByTestId('routine-create-row');
    fireEvent.click(within(row).getByRole('button', { name: 'Создать шаблон' }));

    expect(getByRole('status').textContent).toContain('Шаблон создан: Верх');
    const stored = readStored();
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toBe('Верх');
    expect(stored[0].sourceWorkoutId).toBe('w_top');
    expect(stored[0].exercises).toHaveLength(1);
    expect(stored[0].exercises[0].sets).toEqual([
      { weight: 80, reps: 8, rir: 2 },
      { weight: 82.5, reps: 5, rir: null },
    ]);
    expect(within(getByTestId('routine-list')).getByText('Верх')).toBeTruthy();
    expect(container.textContent).not.toMatch(/NaN|undefined/);
  });

  it('переключает день недели чипом, сохраняет расписание и показывает «Рутина на сегодня»', () => {
    const w = makeWorkout();
    const tpl = routineTemplateFromWorkout(w, { id: 'rt_mon', now: '2026-12-20T10:00:00.000Z' });
    expect(saveRoutineTemplates([tpl]).ok).toBe(true);

    const { getByTestId } = render(<RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />);
    expect(getByTestId('routine-today').textContent).toContain('На сегодня рутина не назначена');

    const item = getByTestId('routine-item');
    const monChip = within(item).getByRole('button', { name: 'Пн' });
    expect(monChip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(monChip);
    expect(within(item).getByRole('button', { name: 'Пн' }).getAttribute('aria-pressed')).toBe('true');
    expect(readStored()[0].weekdays).toEqual([0]);

    const today = getByTestId('routine-today');
    expect(within(today).getByText('Верх')).toBeTruthy();
    expect(within(today).getByRole('button', { name: /Начать/ })).not.toBeDisabled();

    // Вс добавляется, но понедельник (2026-12-21) всё ещё показывает эту рутину.
    fireEvent.click(within(item).getByRole('button', { name: 'Вс' }));
    expect(readStored()[0].weekdays).toEqual([0, 6]);
    expect(within(getByTestId('routine-today')).getByText('Верх')).toBeTruthy();

    // Снимаем Пн → на понедельник рутины нет.
    fireEvent.click(within(item).getByRole('button', { name: 'Пн' }));
    expect(readStored()[0].weekdays).toEqual([6]);
    expect(getByTestId('routine-today').textContent).toContain('На сегодня рутина не назначена');
  });

  it('переименовывает рутину inline через input + «Сохранить»', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_1', now: '2026-12-20T10:00:00.000Z' })]);
    const { getByTestId } = render(<RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />);

    const item = getByTestId('routine-item');
    fireEvent.click(within(item).getByRole('button', { name: 'Переименовать' }));
    const input = within(item).getByLabelText('Название рутины') as HTMLInputElement;
    expect(input.value).toBe('Верх');
    fireEvent.change(input, { target: { value: '  Верх тела  ' } });
    fireEvent.click(within(item).getByRole('button', { name: 'Сохранить' }));

    expect(within(getByTestId('routine-list')).getByText('Верх тела')).toBeTruthy();
    expect(readStored()[0].name).toBe('Верх тела');
    expect(within(item).queryByLabelText('Название рутины')).toBeNull();
    expect(getByTestId('routine-templates-status').textContent).toContain('Название сохранено');
  });

  it('удаляет рутину через inline-подтверждение, не вызывая window.confirm/alert', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_del', now: '2026-12-20T10:00:00.000Z' })]);
    const { getByTestId, queryByTestId } = render(<RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />);

    fireEvent.click(within(getByTestId('routine-item')).getByRole('button', { name: 'Удалить' }));
    expect(getByTestId('routine-delete-confirm').textContent).toContain('Удалить рутину?');
    expect(confirmSpy).not.toHaveBeenCalled();

    fireEvent.click(within(getByTestId('routine-delete-confirm')).getByRole('button', { name: 'Отмена' }));
    expect(queryByTestId('routine-delete-confirm')).toBeNull();
    expect(getByTestId('routine-item')).toBeTruthy();

    fireEvent.click(within(getByTestId('routine-item')).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(within(getByTestId('routine-delete-confirm')).getByRole('button', { name: 'Удалить' }));
    expect(queryByTestId('routine-item')).toBeNull();
    expect(readStored()).toEqual([]);
    expect(getByTestId('routine-list').textContent).toContain('Сохранённых рутин пока нет');
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('исходник карточки не использует window.confirm/alert/prompt', () => {
    const src = readFileSync('src/ui/screens/TrainingScreen_parts/RoutineTemplatesCard.tsx', 'utf8');
    expect(src).not.toMatch(/window\s*\.\s*(?:confirm|alert|prompt)\s*\(/);
    expect(src).not.toMatch(/\b(?:confirm|alert|prompt)\s*\(/);
  });

  it('«Начать» вызывает onStartTemplate с шаблоном и payload', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_start', now: '2026-12-20T10:00:00.000Z' })]);
    const onStart = vi.fn();
    const { getByTestId } = render(
      <RoutineTemplatesCard historyWorkouts={[w]} onStartTemplate={onStart} todayIso="2026-12-21" />,
    );
    fireEvent.click(within(getByTestId('routine-item')).getByRole('button', { name: /Начать/ }));

    expect(onStart).toHaveBeenCalledTimes(1);
    const [calledTpl, payload] = onStart.mock.calls[0];
    expect(calledTpl.id).toBe('rt_start');
    expect(calledTpl.name).toBe('Верх');
    expect(payload.templateId).toBe('rt_start');
    expect(payload.split).toBe('Верх');
    expect(payload.exercises[0].exerciseName).toBe('Жим штанги лёжа');
    expect(payload.exercises[0].sets[0]).toMatchObject({
      weight: 80,
      reps: 8,
      rir: 2,
      rpe: 8,
      completed: false,
    });
    expect(payload.exercises[0].sets[1].rir).toBeNull();
    // Переходом владеет prop — he_diary_template не дублируем.
    expect(localStorage.getItem('he_diary_template')).toBeNull();
  });

  it('«Начать» без onStartTemplate пишет he_diary_template и шлёт diary-template-loaded', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_self', now: '2026-12-20T10:00:00.000Z' })]);
    let fired = 0;
    const handler = () => {
      fired += 1;
    };
    window.addEventListener('diary-template-loaded', handler);
    try {
      const { getByTestId } = render(<RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />);
      fireEvent.click(within(getByTestId('routine-item')).getByRole('button', { name: /Начать/ }));

      expect(fired).toBe(1);
      const raw = localStorage.getItem('he_diary_template');
      expect(raw).toBeTruthy();
      const payload = JSON.parse(raw || '{}');
      expect(payload.split).toBe('Верх');
      expect(typeof payload.notes).toBe('string');
      expect(payload.exercises[0].exerciseName).toBe('Жим штанги лёжа');
      expect(payload.exercises[0].exerciseId).toBe('bench_bar');
      expect(payload.exercises[0].sets[0].rir).toBe(2);
      expect(payload.exercises[0].sets[1].rir).toBeNull();
      expect(getByTestId('routine-templates-status').textContent).toContain('передана в форму записи');
    } finally {
      window.removeEventListener('diary-template-loaded', handler);
    }
  });

  it('«＋ Пустая рутина» создаёт шаблон, открывает переименование; пустую нельзя стартовать', () => {
    const { getByRole, getByTestId, getByLabelText } = render(
      <RoutineTemplatesCard historyWorkouts={[]} todayIso="2026-12-21" />,
    );
    fireEvent.click(getByRole('button', { name: '＋ Пустая рутина' }));

    const item = getByTestId('routine-item');
    const input = getByLabelText('Название рутины') as HTMLInputElement;
    expect(input.value).toBe('Моя рутина');
    fireEvent.change(input, { target: { value: 'Рутина зала' } });
    fireEvent.click(within(item).getByRole('button', { name: 'Сохранить' }));

    expect(within(getByTestId('routine-list')).getByText('Рутина зала')).toBeTruthy();
    expect(within(getByTestId('routine-item')).getByRole('button', { name: /Начать/ })).toBeDisabled();
    const stored = readStored();
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toBe('Рутина зала');
    expect(stored[0].exercises).toEqual([]);
  });

  it('редактор состава: удаляет упражнение, добавляет упражнение и подход, сохраняет без выдуманных чисел', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_edit', now: '2026-12-20T10:00:00.000Z' })]);
    const { getByTestId, getByLabelText } = render(
      <RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />,
    );
    const item = getByTestId('routine-item');
    fireEvent.click(within(item).getByRole('button', { name: 'Изменить состав' }));

    const compose = getByTestId('routine-compose');
    fireEvent.click(within(compose).getByRole('button', { name: 'Удалить упражнение Жим штанги лёжа' }));
    expect(compose.textContent).toContain('В рутине пока нет упражнений');

    fireEvent.change(getByLabelText('Название нового упражнения'), { target: { value: 'Планка' } });
    fireEvent.click(within(compose).getByRole('button', { name: '＋ Упражнение' }));
    expect(compose.textContent).toContain('Планка');

    const addSetButtons = within(compose).getAllByRole('button', { name: '＋ подход' });
    fireEvent.click(addSetButtons[addSetButtons.length - 1]);
    fireEvent.change(getByLabelText('Планка: повторы подхода 1'), { target: { value: '60' } });
    fireEvent.click(within(compose).getByRole('button', { name: 'Сохранить состав' }));

    expect(getByTestId('routine-templates-status').textContent).toContain('Состав сохранён');
    expect(readStored()[0].exercises).toEqual([{ name: 'Планка', sets: [{ reps: 60, rir: null }] }]);
    expect(getByTestId('routine-list').textContent).toContain('Планка (60 повт.)');
    expect(getByTestId('routine-list').textContent).not.toMatch(/NaN|undefined/);
  });

  it('империал: краткие подходы в lb, редактор вводит lb и хранит кг; метрика остаётся «80×8»', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_imp', now: '2026-12-20T10:00:00.000Z' })]);

    // Метрика (регресс): 80×8, 82.5×5 без изменений.
    const metric = render(<RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />);
    expect(metric.getByTestId('routine-list').textContent).toContain('80×8 · RIR 2');
    expect(metric.getByTestId('routine-list').textContent).toContain('82.5×5');
    cleanup();

    updateSection('system', { preferredUnits: 'imperial' });
    const { getByTestId, getAllByLabelText } = render(
      <RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />,
    );
    const list = getByTestId('routine-list');
    expect(list.textContent).toContain('176.4×8 · RIR 2');
    expect(list.textContent).toContain('181.9×5');

    const item = getByTestId('routine-item');
    fireEvent.click(within(item).getByRole('button', { name: 'Изменить состав' }));
    const weightInput = getAllByLabelText('Жим штанги лёжа: вес подхода 1')[0] as HTMLInputElement;
    expect(weightInput.placeholder).toBe('lb');
    expect(Number(weightInput.value)).toBeCloseTo(176.4, 1);
    fireEvent.change(weightInput, { target: { value: '220.5' } }); // ≈ 100 кг
    fireEvent.click(within(getByTestId('routine-compose')).getByRole('button', { name: 'Сохранить состав' }));

    expect(getByTestId('routine-templates-status').textContent).toContain('Состав сохранён');
    expect(readStored()[0].exercises[0].sets[0].weight).toBe(100);
    expect(readStored()[0].exercises[0].sets[0].reps).toBe(8);
  });

  it('империал: посимвольный ввод 176.4 lb в редакторе не искажается, blur resync, сохраняет ≈80 кг', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_type_imp', now: '2026-12-20T10:00:00.000Z' })]);
    updateSection('system', { preferredUnits: 'imperial' });
    const { getByTestId, getByLabelText } = render(
      <RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />,
    );
    fireEvent.click(within(getByTestId('routine-item')).getByRole('button', { name: 'Изменить состав' }));
    const weightInput = getByLabelText('Жим штанги лёжа: вес подхода 1') as HTMLInputElement;
    fireEvent.change(weightInput, { target: { value: '' } });
    expect(weightInput.value).toBe('');

    for (const typed of ['1', '17', '176', '176.', '176.4']) {
      fireEvent.change(weightInput, { target: { value: typed } });
      expect(weightInput.value).toBe(typed);
    }
    // blur resync: '176' lb → 79.8 кг → 175.9 lb.
    fireEvent.change(weightInput, { target: { value: '176' } });
    expect(weightInput.value).toBe('176');
    fireEvent.blur(weightInput);
    expect(weightInput.value).toBe('175.9');

    fireEvent.change(weightInput, { target: { value: '176.4' } });
    expect(weightInput.value).toBe('176.4');
    fireEvent.click(within(getByTestId('routine-compose')).getByRole('button', { name: 'Сохранить состав' }));
    expect(getByTestId('routine-templates-status').textContent).toContain('Состав сохранён');
    expect(readStored()[0].exercises[0].sets[0].weight).toBeCloseTo(80, 1);
  });

  it('метрика: посимвольный ввод 82.5 в редакторе сохраняет ввод и 82.5 кг', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_type_metric', now: '2026-12-20T10:00:00.000Z' })]);
    const { getByTestId, getByLabelText } = render(
      <RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />,
    );
    fireEvent.click(within(getByTestId('routine-item')).getByRole('button', { name: 'Изменить состав' }));
    const weightInput = getByLabelText('Жим штанги лёжа: вес подхода 1') as HTMLInputElement;
    fireEvent.change(weightInput, { target: { value: '' } });

    for (const typed of ['8', '82', '82.', '82.5']) {
      fireEvent.change(weightInput, { target: { value: typed } });
      expect(weightInput.value).toBe(typed);
    }
    fireEvent.blur(weightInput);
    expect(weightInput.value).toBe('82.5');
    fireEvent.click(within(getByTestId('routine-compose')).getByRole('button', { name: 'Сохранить состав' }));
    expect(readStored()[0].exercises[0].sets[0].weight).toBeCloseTo(82.5, 1);
  });

  it('запятая как десятичный разделитель: 82,5 → 82.5 кг; одиночные ","/"." не стирают вес', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_comma', now: '2026-12-20T10:00:00.000Z' })]);
    const { getByTestId, getByLabelText } = render(
      <RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />,
    );
    fireEvent.click(within(getByTestId('routine-item')).getByRole('button', { name: 'Изменить состав' }));
    const weightInput = getByLabelText('Жим штанги лёжа: вес подхода 1') as HTMLInputElement;
    expect(weightInput.value).toBe('80');

    for (const bad of [',', '.']) {
      fireEvent.change(weightInput, { target: { value: bad } });
      expect(weightInput.value).toBe(bad);
      fireEvent.blur(weightInput);
      expect(weightInput.value).toBe('80');
    }

    fireEvent.change(weightInput, { target: { value: '82,5' } });
    expect(weightInput.value).toBe('82,5');
    fireEvent.blur(weightInput);
    expect(weightInput.value).toBe('82.5');
    fireEvent.click(within(getByTestId('routine-compose')).getByRole('button', { name: 'Сохранить состав' }));
    expect(readStored()[0].exercises[0].sets[0].weight).toBeCloseTo(82.5, 1);
  });

  it('ошибка квоты при сохранении: честный статус, рутина и состояние не теряются', () => {
    const w = makeWorkout();
    saveRoutineTemplates([routineTemplateFromWorkout(w, { id: 'rt_q', now: '2026-12-20T10:00:00.000Z' })]);
    const { getByTestId } = render(<RoutineTemplatesCard historyWorkouts={[w]} todayIso="2026-12-21" />);
    const item = getByTestId('routine-item');
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      const err = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    });

    fireEvent.click(within(item).getByRole('button', { name: 'Пн' }));
    const status = getByTestId('routine-templates-status');
    expect(status.textContent).toMatch(/Не удалось сохранить рутины/);
    expect(status.textContent).toMatch(/недостаточно места/);
    expect(within(item).getByRole('button', { name: 'Пн' }).getAttribute('aria-pressed')).toBe('false');
    expect(readStored()[0].weekdays).toEqual([]);
    spy.mockRestore();
  });

  it('длинные тексты не дают NaN/undefined и фиксированных ширин > 390px', () => {
    const longName = 'Очень длинное название рутины '.repeat(5);
    const tpl = createEmptyRoutineTemplate({ id: 'rt_long', name: longName, now: '2026-12-20T10:00:00.000Z' });
    tpl.exercises = [
      {
        name: 'Очень длинное упражнение '.repeat(4),
        sets: [
          { weight: 82.5, reps: 8, rir: 2 },
          { reps: 12, rir: null },
        ],
      },
    ];
    expect(saveRoutineTemplates([tpl]).ok).toBe(true);
    const { getByTestId, container } = render(<RoutineTemplatesCard historyWorkouts={[]} todayIso="2026-12-21" />);
    expect(container.textContent).not.toMatch(/NaN|undefined/);
    const card = getByTestId('routine-templates-card');
    expect(card.style.maxWidth).toBe('100%');
    expect(card.outerHTML).not.toMatch(/width:\s*(?:[4-9]\d{2}|\d{4,})px/);
    expect(container.textContent).toContain('82.5×8 · RIR 2');
    expect(container.textContent).toContain('12 повт.');
  });

  it('onClose вызывает переданный обработчик', () => {
    const onClose = vi.fn();
    const { getByRole } = render(<RoutineTemplatesCard historyWorkouts={[]} onClose={onClose} todayIso="2026-12-21" />);
    fireEvent.click(getByRole('button', { name: 'Закрыть мои рутины' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
