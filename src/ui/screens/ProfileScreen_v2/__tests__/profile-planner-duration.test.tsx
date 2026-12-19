/**
 * profile-planner-duration.test.tsx — длительность задачи-тайм-блока в планёре:
 *  • карточка: пресеты «Нет»/15/30/45/60/90/120, своя длительность 5..720,
 *    подсказка «Сначала укажите время» и блокировка без времени, превью
 *    «HH:MM–HH:MM» (через полночь — «+1д»), невалидный ввод → null без зажима;
 *  • сохранение: пресет/своя/«Нет»/очистка времени, серия и одно вхождение;
 *  • строка задачи: чип времени показывает диапазон и длительность в aria-label;
 *  • тап-цели ≥44px и шрифт поля ≥16px.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate } from '../../../../core/local-date';
import {
  COACH_TASK_DURATION_MAX,
  COACH_TASK_DURATION_MIN,
  COACH_TASK_DURATION_STEP,
  addCoachTask,
  completeCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  writeCoachPlanner,
  type CoachTask,
} from '../../../../engines/coach/coach-planner.engine';

const today = localIsoDate();

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

const seedTask = (over: { time?: string; durationMin?: number; reminder?: string; repeat?: 'none' | 'daily' } = {}) => {
  const store = addCoachTask(
    emptyCoachPlanner(),
    {
      title: 'Кардио',
      date: today,
      ...(over.time !== undefined ? { time: over.time } : {}),
      ...(over.durationMin !== undefined ? { durationMin: over.durationMin } : {}),
      ...(over.reminder !== undefined ? { reminder: over.reminder } : {}),
      ...(over.repeat !== undefined ? { repeat: over.repeat } : {}),
    },
    { id: 't1' },
  ).store;
  writeCoachPlanner(localStorage, store);
};

const openTask = (container: HTMLElement, id = 't1') => {
  const opener = container.querySelector(`[data-task-id="${id}"] [data-planner="open"]`) as HTMLElement;
  expect(opener, `open button for ${id}`).not.toBeNull();
  fireEvent.click(opener);
  const dialog = container.querySelector('[data-planner="detail"]') as HTMLElement;
  expect(dialog).not.toBeNull();
  return dialog;
};

const detail = (c: HTMLElement): HTMLElement | null => c.querySelector('[data-planner="detail"]');
const chips = (c: HTMLElement): HTMLButtonElement[] =>
  Array.from(c.querySelectorAll<HTMLButtonElement>('[data-planner="detail-duration-chip"]'));
const chipByMin = (c: HTMLElement, min: string): HTMLButtonElement =>
  c.querySelector(`[data-planner="detail-duration-chip"][data-min="${min}"]`) as HTMLButtonElement;
const customInput = (c: HTMLElement): HTMLInputElement =>
  c.querySelector('[data-planner="detail-duration-custom"]') as HTMLInputElement;
const preview = (c: HTMLElement): HTMLElement | null =>
  c.querySelector('[data-planner="detail-duration-preview"]') as HTMLElement | null;
const rowChip = (c: HTMLElement, id = 't1'): HTMLElement =>
  c.querySelector(`[data-task-id="${id}"] [data-planner="task-reminder"]`) as HTMLElement;
const storedById = (id: string): CoachTask | undefined => readCoachPlanner(localStorage).items.find((t) => t.id === id);

const save = (c: HTMLElement) => {
  fireEvent.click(c.querySelector('[data-planner="detail-save"]') as HTMLElement);
};

describe('карточка задачи: контрол «Длительность»', () => {
  it('пресеты, своя длительность и превью; все цели ≥44px, поле ≥16px', () => {
    seedTask({ time: '10:00', durationMin: 45 });
    const { container } = render(<ProfilePlannerTab />);
    const dialog = openTask(container);

    const group = dialog.querySelector('[data-planner="detail-duration"]') as HTMLElement;
    expect(group).not.toBeNull();
    expect(group.getAttribute('role')).toBe('group');
    expect(group.textContent).toContain('Длительность');

    const allChips = chips(container);
    expect(allChips.map((b) => b.getAttribute('data-min'))).toEqual(['none', '15', '30', '45', '60', '90', '120']);
    expect(chipByMin(container, '45').getAttribute('aria-pressed')).toBe('true');
    expect(chipByMin(container, '30').getAttribute('aria-pressed')).toBe('false');
    expect(chipByMin(container, 'none').textContent).toBe('Нет');
    expect(chipByMin(container, '120').textContent).toContain('120');
    for (const b of allChips) {
      expect(parseFloat(b.style.minHeight) || 0, b.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(b.style.minWidth) || 0, b.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
    }

    const input = customInput(container);
    expect(input.getAttribute('aria-label')).toBe('Своя длительность, мин');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.type).toBe('number');
    expect(input.min).toBe(String(COACH_TASK_DURATION_MIN));
    expect(input.max).toBe(String(COACH_TASK_DURATION_MAX));
    expect(input.step).toBe(String(COACH_TASK_DURATION_STEP));
    expect(input.value).toBe('45');
    expect(parseFloat(input.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    expect(parseFloat(input.style.fontSize) || 0).toBeGreaterThanOrEqual(16);
    expect(input.classList.contains('pf-input')).toBe(true);

    expect(preview(container)?.textContent).toBe('10:00–10:45');

    // Нет нативных select/checkbox в новом блоке.
    expect(group.querySelector('select')).toBeNull();
    expect(group.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
  });

  it('без времени: подсказка «Сначала укажите время», чипы и поле выключены; после ввода времени включаются', () => {
    seedTask();
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);

    const hint = container.querySelector('[data-planner="detail-duration-hint"]') as HTMLElement;
    expect(hint?.textContent).toBe('Сначала укажите время');
    expect(preview(container)).toBeNull();
    for (const b of chips(container)) expect(b.disabled).toBe(true);
    const input = customInput(container);
    expect(input.disabled).toBe(true);
    expect(input.value).toBe('');

    fireEvent.change(container.querySelector('[data-planner="detail-time"]') as HTMLInputElement, {
      target: { value: '09:00' },
    });
    expect(container.querySelector('[data-planner="detail-duration-hint"]')).toBeNull();
    for (const b of chips(container)) expect(b.disabled).toBe(false);
    expect(input.disabled).toBe(false);

    fireEvent.click(chipByMin(container, '30'));
    expect(preview(container)?.textContent).toBe('09:00–09:30');
    save(container);
    expect(detail(container)).toBeNull();
    expect(storedById('t1')).toMatchObject({ time: '09:00', durationMin: 30 });
  });

  it('превью через полночь добавляет «+1д»', () => {
    seedTask({ time: '23:30', durationMin: 60 });
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);
    expect(preview(container)?.textContent).toBe('23:30–00:30 +1д');
    // В строке — тот же диапазон с «+1д».
    const rowText = rowChip(container).textContent ?? '';
    expect(rowText).toContain('23:30–00:30 +1д');
  });
});

describe('сохранение длительности', () => {
  it('выбор пресета и сохранение пишут durationMin; «Нет» снимает поле', () => {
    seedTask({ time: '10:00' });
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);
    expect(chipByMin(container, 'none').getAttribute('aria-pressed')).toBe('true');
    expect(preview(container)).toBeNull();

    fireEvent.click(chipByMin(container, '30'));
    expect(chipByMin(container, '30').getAttribute('aria-pressed')).toBe('true');
    expect(preview(container)?.textContent).toBe('10:00–10:30');
    save(container);
    expect(storedById('t1')).toMatchObject({ time: '10:00', durationMin: 30 });

    const row = rowChip(container);
    expect(row.textContent).toBe('⏰ 10:00–10:30');
    expect(row.getAttribute('aria-label')).toContain('10:00–10:30');
    expect(row.getAttribute('aria-label')).toContain('длительность 30 мин');

    openTask(container);
    expect(chipByMin(container, '30').getAttribute('aria-pressed')).toBe('true');
    expect(customInput(container).value).toBe('30');
    fireEvent.click(chipByMin(container, 'none'));
    expect(chipByMin(container, 'none').getAttribute('aria-pressed')).toBe('true');
    expect(preview(container)).toBeNull();
    expect(customInput(container).value).toBe('');
    save(container);

    const cleared = storedById('t1')!;
    expect(cleared.time).toBe('10:00');
    expect(cleared.durationMin).toBeUndefined();
    expect('durationMin' in cleared).toBe(false);
    expect(rowChip(container).textContent).toBe('⏰ 10:00');
    expect(rowChip(container).getAttribute('aria-label')).not.toContain('длительность');
  });

  it('своя длительность: валидное целое сохраняется', () => {
    seedTask({ time: '09:15' });
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);
    const input = customInput(container);
    fireEvent.change(input, { target: { value: '75' } });
    expect(input.value).toBe('75');
    expect(container.querySelector('[data-planner="detail-duration-invalid"]')).toBeNull();
    expect(preview(container)?.textContent).toBe('09:15–10:30');
    // Значение не из пресетов: ни один чип не активен.
    for (const b of chips(container)) expect(b.getAttribute('aria-pressed')).toBe('false');
    save(container);
    expect(storedById('t1')).toMatchObject({ time: '09:15', durationMin: 75 });
    expect(rowChip(container).textContent).toBe('⏰ 09:15–10:30');
  });

  it('невалидный/пустой ввод → null без зажима и с inline-подсказкой (не ошибка хранилища)', () => {
    seedTask({ time: '09:00' });
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);
    const input = customInput(container);
    const invalidHint = () => container.querySelector('[data-planner="detail-duration-invalid"]') as HTMLElement | null;

    for (const bad of ['999', '4', '721', '12.5']) {
      fireEvent.change(input, { target: { value: bad } });
      expect(input.value, bad).toBe(bad); // без молчаливого округления/зажима
      expect(preview(container), bad).toBeNull();
      expect(invalidHint()?.textContent, bad).toContain(`от ${COACH_TASK_DURATION_MIN} до ${COACH_TASK_DURATION_MAX}`);
      // Это не ошибка сохранения в хранилище.
      expect(container.querySelector('[data-planner="detail-error"]')).toBeNull();
    }

    // Пустое поле — просто «без длительности», без подсказки об ошибке.
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(invalidHint()).toBeNull();
    expect(preview(container)).toBeNull();

    // Невалидный ввод сохраняется как отсутствие длительности (null), а не 720/5.
    fireEvent.change(input, { target: { value: '999' } });
    save(container);
    expect(detail(container)).toBeNull();
    const saved = storedById('t1')!;
    expect(saved.time).toBe('09:00');
    expect(saved.durationMin).toBeUndefined();
    expect('durationMin' in saved).toBe(false);

    // Валидный ввод после ошибки снова даёт превью и сохраняется.
    openTask(container);
    const input2 = customInput(container);
    fireEvent.change(input2, { target: { value: '999' } });
    expect(invalidHint()).not.toBeNull();
    fireEvent.change(input2, { target: { value: '90' } });
    expect(invalidHint()).toBeNull();
    expect(preview(container)?.textContent).toBe('09:00–10:30');
    save(container);
    expect(storedById('t1')).toMatchObject({ time: '09:00', durationMin: 90 });
  });

  it('очистка времени в черновике снимает длительность, и сохранение не хранит её', () => {
    seedTask({ time: '10:00', durationMin: 60 });
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);
    expect(preview(container)?.textContent).toBe('10:00–11:00');
    expect(customInput(container).value).toBe('60');

    fireEvent.change(container.querySelector('[data-planner="detail-time"]') as HTMLInputElement, {
      target: { value: '' },
    });
    expect(container.querySelector('[data-planner="detail-duration-hint"]')?.textContent).toBe('Сначала укажите время');
    expect(preview(container)).toBeNull();
    expect(customInput(container).value).toBe('');
    expect(customInput(container).disabled).toBe(true);
    for (const b of chips(container)) expect(b.disabled).toBe(true);

    save(container);
    const saved = storedById('t1')!;
    expect(saved.time).toBeNull();
    expect(saved.durationMin).toBeUndefined();
    expect('durationMin' in saved).toBe(false);
  });

  it('смена времени на другое валидное сохраняет длительность', () => {
    seedTask({ time: '10:00', durationMin: 45 });
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);
    fireEvent.change(container.querySelector('[data-planner="detail-time"]') as HTMLInputElement, {
      target: { value: '11:30' },
    });
    expect(preview(container)?.textContent).toBe('11:30–12:15');
    save(container);
    expect(storedById('t1')).toMatchObject({ time: '11:30', durationMin: 45 });
  });
});

describe('сброс черновика длительности', () => {
  it('дублирование переносит длительность в копию и её черновик; открытие другой задачи сбрасывает', () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: today, time: '10:00', durationMin: 45 },
      { id: 't1' },
    ).store;
    s = addCoachTask(s, { title: 'Без времени', date: today }, { id: 't2' }).store;
    writeCoachPlanner(localStorage, s);
    const { container } = render(<ProfilePlannerTab />);

    openTask(container, 't1');
    fireEvent.change(customInput(container), { target: { value: '60' } });
    fireEvent.click(container.querySelector('[data-planner="detail-duplicate"]') as HTMLElement);
    const dialog = detail(container) as HTMLElement;
    const copyId = dialog.getAttribute('data-task-id');
    expect(copyId).not.toBe('t1');
    expect(detail(container)).not.toBeNull();
    expect(customInput(container).value).toBe('60');
    expect(chipByMin(container, '60').getAttribute('aria-pressed')).toBe('true');
    expect(preview(container)?.textContent).toBe('10:00–11:00');
    expect(storedById(copyId as string)).toMatchObject({ time: '10:00', durationMin: 60 });

    // Другая задача без времени: черновик длительности пуст, подсказка о времени.
    openTask(container, 't2');
    expect(detail(container)?.getAttribute('data-task-id')).toBe('t2');
    expect(customInput(container).value).toBe('');
    expect(preview(container)).toBeNull();
    expect(container.querySelector('[data-planner="detail-duration-hint"]')?.textContent).toBe('Сначала укажите время');
    expect(chipByMin(container, 'none').getAttribute('aria-pressed')).toBe('true');
  });

  it('отмена не сохраняет выбранную в черновике длительность', () => {
    seedTask({ time: '10:00', durationMin: 45 });
    const { container } = render(<ProfilePlannerTab />);
    openTask(container);
    fireEvent.click(chipByMin(container, '90'));
    expect(preview(container)?.textContent).toBe('10:00–11:30');
    fireEvent.click(container.querySelector('[data-planner="detail-cancel"]') as HTMLElement);
    expect(detail(container)).toBeNull();
    expect(storedById('t1')).toMatchObject({ time: '10:00', durationMin: 45 });
    openTask(container);
    expect(chipByMin(container, '45').getAttribute('aria-pressed')).toBe('true');
    expect(preview(container)?.textContent).toBe('10:00–10:45');
  });
});

describe('строка задачи: чип времени с длительностью', () => {
  it('показывает диапазон, длительность в aria-label; чип компактный и без переполнения', () => {
    seedTask({ time: '10:00', durationMin: 45 });
    const { container } = render(<ProfilePlannerTab />);
    const chip = rowChip(container);
    expect(chip.textContent).toBe('⏰ 10:00–10:45');
    expect(chip.getAttribute('data-reminder-kind')).toBe('time');
    expect(chip.getAttribute('data-duration-min')).toBe('45');
    expect(chip.getAttribute('aria-label')).toContain('10:00–10:45');
    expect(chip.getAttribute('aria-label')).toContain('45');
    expect(chip.getAttribute('aria-label')).toContain('по времени задачи');
    const fontSize = parseFloat(chip.style.fontSize) || 0;
    expect(fontSize).toBeGreaterThanOrEqual(10);
    expect(fontSize).toBeLessThanOrEqual(11);
    expect(chip.style.maxWidth).toBe('100%');
  });

  it('через полночь показывает «+1д» и в строке, и подпись', () => {
    seedTask({ time: '23:30', durationMin: 60 });
    const { container } = render(<ProfilePlannerTab />);
    const chip = rowChip(container);
    expect(chip.textContent).toBe('⏰ 23:30–00:30 +1д');
    expect(chip.getAttribute('aria-label')).toContain('23:30–00:30 +1д');
    expect(chip.getAttribute('aria-label')).toContain('длительность 60 мин');
  });

  it('явное напоминание в другое время остаётся видно рядом с диапазоном', () => {
    seedTask({ time: '18:00', durationMin: 60, reminder: '09:15' });
    const { container } = render(<ProfilePlannerTab />);
    const chip = rowChip(container);
    expect(chip.getAttribute('data-reminder-kind')).toBe('explicit');
    expect(chip.textContent).toContain('09:15');
    expect(chip.textContent).toContain('18:00–19:00');
    expect(chip.getAttribute('aria-label')).toContain('09:15');
    expect(chip.getAttribute('aria-label')).toContain('18:00–19:00');
    expect(chip.getAttribute('aria-label')).toContain('длительность 60 мин');
  });

  it('без длительности чип остаётся прежним «⏰ HH:MM»', () => {
    seedTask({ time: '07:05' });
    const { container } = render(<ProfilePlannerTab />);
    const chip = rowChip(container);
    expect(chip.textContent).toBe('⏰ 07:05');
    expect(chip.getAttribute('data-duration-min')).toBeNull();
    expect(chip.getAttribute('aria-label')).toBe('Время задачи 07:05 — напоминание сработает по времени задачи');
  });
});

describe('серия и одно вхождение', () => {
  const seedSeries = () => {
    let s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Кардио', date: today, time: '18:00', durationMin: 45, repeat: 'daily' },
      { id: 't1' },
    ).store;
    s = completeCoachTask(s, 't1', { today });
    const t2 = s.items.find((t) => t.spawnedFrom === 't1');
    if (!t2) throw new Error('t2 not spawned');
    s = completeCoachTask(s, t2.id, { today });
    const t3 = s.items.find((t) => t.spawnedFrom === t2.id);
    if (!t3) throw new Error('t3 not spawned');
    writeCoachPlanner(localStorage, s);
    return { t2Id: t2.id, t3Id: t3.id };
  };

  it('сохранение «Вся серия» применяет длительность ко всем вхождениям', () => {
    const { t2Id, t3Id } = seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    openTask(container, 't1');
    expect(container.querySelector('[data-planner="detail-scope-option"][data-scope="series"]')).not.toBeNull();
    fireEvent.click(chipByMin(container, '60'));
    save(container);

    for (const id of ['t1', t2Id, t3Id]) {
      expect(storedById(id), id).toMatchObject({ time: '18:00', durationMin: 60 });
    }
  });

  it('сохранение «Только это вхождение» меняет длительность только выбранной задачи', () => {
    const { t2Id, t3Id } = seedSeries();
    const { container } = render(<ProfilePlannerTab />);
    // Уходим на завтра, где видно второе вхождение серии.
    fireEvent.click(container.querySelector('[data-planner="tomorrow"]') as HTMLElement);
    openTask(container, t2Id);
    fireEvent.click(
      container.querySelector('[data-planner="detail-scope-option"][data-scope="occurrence"]') as HTMLElement,
    );
    fireEvent.click(chipByMin(container, '30'));
    save(container);

    expect(storedById(t2Id)).toMatchObject({ durationMin: 30 });
    expect(storedById('t1')).toMatchObject({ durationMin: 45 });
    expect(storedById(t3Id)).toMatchObject({ durationMin: 45 });
  });

  it('«Вся серия» + «Нет» снимает durationMin у всех вхождений, сохраняя даты и done', () => {
    const { t2Id, t3Id } = seedSeries();
    const ids = ['t1', t2Id, t3Id];
    const before = new Map(ids.map((id) => [id, { date: storedById(id)!.date, done: storedById(id)!.done }]));
    // В серии есть и закрытые, и открытое вхождения с разными датами.
    expect(before.get('t1')!.done).toBe(true);
    expect(before.get(t3Id)!.done).toBe(false);
    expect(new Set(ids.map((id) => before.get(id)!.date)).size).toBe(3);

    const { container } = render(<ProfilePlannerTab />);
    openTask(container, 't1');
    expect(
      container
        .querySelector('[data-planner="detail-scope-option"][data-scope="series"]')
        ?.getAttribute('aria-checked'),
    ).toBe('true');
    expect(preview(container)?.textContent).toBe('18:00–18:45');
    fireEvent.click(chipByMin(container, 'none'));
    expect(preview(container)).toBeNull();
    save(container);
    expect(detail(container)).toBeNull();

    for (const id of ids) {
      const t = storedById(id)!;
      expect(t.time, id).toBe('18:00');
      expect(t.durationMin, id).toBeUndefined();
      expect('durationMin' in t, id).toBe(false);
      expect({ date: t.date, done: t.done }, id).toEqual(before.get(id));
    }
  });

  it('«Вся серия»: очистка времени в черновике снимает время и длительность у всей серии, даты сохраняются', () => {
    const { t2Id, t3Id } = seedSeries();
    const ids = ['t1', t2Id, t3Id];
    const before = new Map(ids.map((id) => [id, { date: storedById(id)!.date, done: storedById(id)!.done }]));

    const { container } = render(<ProfilePlannerTab />);
    openTask(container, 't1');
    fireEvent.change(container.querySelector('[data-planner="detail-time"]') as HTMLInputElement, {
      target: { value: '' },
    });
    // Черновик честно показывает, что без времени длительность недоступна.
    expect(container.querySelector('[data-planner="detail-duration-hint"]')?.textContent).toBe('Сначала укажите время');
    expect(preview(container)).toBeNull();
    expect(customInput(container).value).toBe('');
    for (const b of chips(container)) expect(b.disabled).toBe(true);
    save(container);
    expect(detail(container)).toBeNull();

    for (const id of ids) {
      const t = storedById(id)!;
      expect(t.time, id).toBeNull();
      expect(t.durationMin, id).toBeUndefined();
      expect('durationMin' in t, id).toBe(false);
      expect({ date: t.date, done: t.done }, id).toEqual(before.get(id));
    }
  });

  it('«Только это вхождение» + «Нет» снимает durationMin только у выбранной задачи', () => {
    const { t2Id, t3Id } = seedSeries();
    const before = new Map(
      ['t1', t2Id, t3Id].map((id) => [id, { date: storedById(id)!.date, done: storedById(id)!.done }]),
    );
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="tomorrow"]') as HTMLElement);
    openTask(container, t2Id);
    fireEvent.click(
      container.querySelector('[data-planner="detail-scope-option"][data-scope="occurrence"]') as HTMLElement,
    );
    fireEvent.click(chipByMin(container, 'none'));
    expect(preview(container)).toBeNull();
    save(container);
    expect(detail(container)).toBeNull();

    const edited = storedById(t2Id)!;
    expect(edited.time).toBe('18:00');
    expect(edited.durationMin).toBeUndefined();
    expect('durationMin' in edited).toBe(false);
    expect({ date: edited.date, done: edited.done }).toEqual(before.get(t2Id));

    for (const id of ['t1', t3Id]) {
      const other = storedById(id)!;
      expect(other.time, id).toBe('18:00');
      expect(other.durationMin, id).toBe(45);
      expect({ date: other.date, done: other.done }, id).toEqual(before.get(id));
    }
  });
});
