/**
 * profile-athlete-log-tab.test.tsx — журнал атлета (UI).
 *
 * Проверяем то, что видит тренер: записи подходов и веса тела сохраняются,
 * сводка считает только арифметику (без веса — не в тоннаже), «лучший подход»
 * подписан как максимум среди записей, удаление — через подтверждение.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { toastStore } from '../../../../core/toast';
import { localIsoDate } from '../../../../core/local-date';
import {
  addCoachAthlete,
  emptyCoachState,
  readCoachState,
  removeCoachAthlete,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import {
  COACH_LOG_DAMAGED_KEY,
  COACH_LOG_KEY,
  addCoachLogEntry,
  readCoachLog,
  writeCoachLog,
  emptyCoachLog,
} from '../../../../engines/coach/coach-athlete-log.engine';

const share = vi.hoisted(() => ({
  calls: [] as { name: string; text: string; mime: string }[],
  outcome: 'saved' as 'saved' | 'failed' | 'shared' | 'copied',
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    share.calls.push({ name, text, mime: mime ?? '' });
    return share.outcome;
  }),
  shareOutcomeLabel: (o: string) =>
    o === 'saved'
      ? '💾 Сохранено'
      : o === 'copied'
        ? '📋 Скопировано'
        : o === 'shared'
          ? '📤 Отправлено'
          : '⚠ Не удалось',
}));

import { ProfileAthleteLogTab } from '../ProfileAthleteLogTab';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  share.calls = [];
  share.outcome = 'saved';
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

const seedAthletes = () => {
  let s = setCoachEnabled(emptyCoachState(), true);
  s = addCoachAthlete(s, { name: 'Иван' }, { id: 'a1' }).state;
  s = addCoachAthlete(s, { name: 'Пётр' }, { id: 'a2' }).state;
  writeCoachState(localStorage, s);
};

const items = (c: HTMLElement): NodeListOf<HTMLElement> => c.querySelectorAll('[data-log="item"]');

const set = (c: HTMLElement, key: string, value: string) =>
  fireEvent.change(c.querySelector(`[data-log="${key}"]`) as HTMLInputElement, { target: { value } });

const addLift = (c: HTMLElement, exercise: string, sets: string, reps: string, weight: string, rpe = '') => {
  set(c, 'exercise', exercise);
  set(c, 'sets', sets);
  set(c, 'reps', reps);
  set(c, 'weight', weight);
  if (rpe) set(c, 'rpe', rpe);
  fireEvent.click(c.querySelector('[data-log="save"]') as HTMLElement);
};

describe('пустые состояния', () => {
  it('без атлетов журнал честно говорит, что вести его не по кому', () => {
    const { container } = render(<ProfileAthleteLogTab />);
    expect(container.querySelector('[data-log="no-athletes"]')).not.toBeNull();
    expect(container.querySelector('[data-log="form"]')).toBeNull();
    expect(container.querySelector('[data-log="no-athletes"]')?.textContent).toContain('Режим тренера');
    expect(container.querySelector('[data-log="no-athletes"]')?.textContent).not.toContain('во вкладке «Тренер»');
    expect(container.querySelector('[data-log="open-coach"]')).toBeNull();
  });

  it('без атлетов с onOpenCoach показывает кнопку «Открыть Режим тренера» 44px', () => {
    const open = vi.fn();
    const { container } = render(<ProfileAthleteLogTab onOpenCoach={open} />);
    const btn = container.querySelector('[data-log="open-coach"]') as HTMLElement;
    expect(btn).not.toBeNull();
    expect(btn.style.minHeight).toBe('44px');
    expect(btn.textContent).toContain('Открыть Режим тренера');
    fireEvent.click(btn);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('у атлета без записей — подсказка, а не пустой экран', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    expect(container.querySelector('[data-log="empty"]')?.textContent).toContain('Записей нет');
    expect(items(container)).toHaveLength(0);
  });
});

describe('запись подхода', () => {
  it('сохраняется, показывается и попадает в хранилище', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '3', '5', '120', '8');

    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Присед');
    expect(items(container)[0].textContent).toContain('3×5 × 120 кг');
    expect(items(container)[0].textContent).toContain('RPE 8');
    const saved = readCoachLog(localStorage);
    expect(saved.items[0]).toMatchObject({
      athleteId: 'a1',
      exercise: 'Присед',
      sets: 3,
      reps: 5,
      weightKg: 120,
      rpe: 8,
      date: localIsoDate(),
    });
  });

  it('пустое упражнение — ошибка, запись не создаётся', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    fireEvent.click(container.querySelector('[data-log="save"]') as HTMLElement);
    expect(container.querySelector('[data-log="error"]')?.textContent).toContain('Укажите упражнение');
    expect(items(container)).toHaveLength(0);
  });

  it('нечисловые подходы отклоняются с понятным текстом', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Жим', '0', '5', '80');
    expect(container.querySelector('[data-log="error"]')?.textContent).toContain('Подходов');
    expect(items(container)).toHaveLength(0);
  });

  it('некорректные RPE или вес — ошибка, а не тихая потеря значения', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Жим', '3', '5', '80', '11');
    expect(container.querySelector('[data-log="error"]')?.textContent).toContain('RPE');
    expect(items(container)).toHaveLength(0);

    addLift(container, 'Жим', '3', '5', 'abc', '8');
    expect(container.querySelector('[data-log="error"]')?.textContent).toContain('Вес');
    expect(items(container)).toHaveLength(0);
    expect(readCoachLog(localStorage).items).toHaveLength(0);
  });

  it('тоннаж = подходы × повторы × вес; запись без веса в тоннаж не входит', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    const summaryText = () =>
      (container.querySelector('[data-log="summary"]')?.textContent ?? '').replace(/\u00A0/g, ' ');
    addLift(container, 'Присед', '3', '5', '100'); // 1500
    expect(summaryText()).toContain('1 500 кг');

    addLift(container, 'Подтягивания', '3', '8', ''); // без веса
    expect(items(container)).toHaveLength(2);
    expect(summaryText()).toContain('1 500 кг');
  });

  it('«лучший подход» — максимум среди записей и подписан честно', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '5', '5', '100');
    addLift(container, 'Присед', '1', '1', '120');
    const best = container.querySelector('[data-log="best"]')?.textContent ?? '';
    expect(best).toContain('120 кг');
    expect(best).toContain('не расчётный максимум');
  });
});

describe('вес тела', () => {
  it('без веса — ошибка (нет бессмысленных записей)', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    fireEvent.click(container.querySelector('[data-log="kind"][data-kind="bodyweight"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-log="save"]') as HTMLElement);
    expect(container.querySelector('[data-log="error"]')?.textContent).toContain('Вес');
    expect(items(container)).toHaveLength(0);
  });

  it('две записи — тренд считается; одна — «мало данных»', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    fireEvent.click(container.querySelector('[data-log="kind"][data-kind="bodyweight"]') as HTMLElement);
    set(container, 'weight', '84');
    fireEvent.click(container.querySelector('[data-log="save"]') as HTMLElement);
    expect(container.querySelector('[data-log="summary"]')?.textContent).toContain('мало данных');

    set(container, 'weight', '82');
    fireEvent.click(container.querySelector('[data-log="save"]') as HTMLElement);
    const summary = container.querySelector('[data-log="summary"]')?.textContent ?? '';
    expect(summary).toContain('82 кг');
    expect(summary).toContain('-2 кг');
  });
});

describe('список и удаление', () => {
  it('удаление требует подтверждения', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '3', '5', '100');
    const del = container.querySelector('[data-log="delete"]') as HTMLElement;
    fireEvent.click(del);
    expect(readCoachLog(localStorage).items).toHaveLength(1);
    fireEvent.click(container.querySelector('[data-log="delete"]') as HTMLElement);
    expect(readCoachLog(localStorage).items).toHaveLength(0);
    expect(items(container)).toHaveLength(0);
  });

  it('переключение атлета показывает только его записи', () => {
    seedAthletes();
    let log = emptyCoachLog();
    log = {
      version: 1,
      items: [
        {
          id: 'l1',
          athleteId: 'a1',
          date: '2026-11-04',
          kind: 'lift',
          exercise: 'Присед',
          sets: 3,
          reps: 5,
          weightKg: 100,
          rpe: null,
          note: '',
          createdAt: 'x',
          updatedAt: 'x',
        },
        {
          id: 'l2',
          athleteId: 'a2',
          date: '2026-11-04',
          kind: 'lift',
          exercise: 'Жим',
          sets: 3,
          reps: 5,
          weightKg: 80,
          rpe: null,
          note: '',
          createdAt: 'x',
          updatedAt: 'x',
        },
      ],
    };
    writeCoachLog(localStorage, log);

    const { container } = render(<ProfileAthleteLogTab />);
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Присед');

    fireEvent.click(container.querySelector('[data-log="athlete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-log="athlete-option"][data-value="a2"]') as HTMLElement);
    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Жим');
  });

  it('пришли из карточки — атлет уже выбран; удалённый — не подставляем', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab initialAthleteId="a2" />);
    expect((container.querySelector('[data-log="athlete"]') as HTMLButtonElement).value).toBe('a2');
    cleanup();
    const { container: ghost } = render(<ProfileAthleteLogTab initialAthleteId="ghost" />);
    expect((ghost.querySelector('[data-log="athlete"]') as HTMLButtonElement).value).toBe('a1');
  });

  it('кнопка удаления — тап-таргет не меньше 44px', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '3', '5', '100');
    const del = container.querySelector('[data-log="delete"]') as HTMLElement;
    expect(del.style.minHeight).toBe('44px');
  });

  it('переключение атлета во время правки сбрасывает старый черновик', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '3', '5', '120', '8');
    fireEvent.click(container.querySelector('[data-log="edit"]') as HTMLElement);
    expect(container.querySelector('[data-log="form-title"]')?.textContent).toContain('Правка записи');
    set(container, 'note', 'старый черновик');

    fireEvent.click(container.querySelector('[data-log="athlete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-log="athlete-option"][data-value="a2"]') as HTMLElement);
    expect(container.querySelector('[data-log="form-title"]')?.textContent).toContain('Новая запись');
    expect((container.querySelector('[data-log="exercise"]') as HTMLInputElement).value).toBe('');
    expect((container.querySelector('[data-log="weight"]') as HTMLInputElement).value).toBe('');
    expect((container.querySelector('[data-log="note"]') as HTMLInputElement).value).toBe('');
    expect(items(container)).toHaveLength(0);

    addLift(container, 'Жим', '3', '5', '80');
    const saved = readCoachLog(localStorage).items;
    expect(saved).toHaveLength(2);
    expect(saved.find((e) => e.exercise === 'Присед')?.athleteId).toBe('a1');
    expect(saved.find((e) => e.exercise === 'Жим')?.athleteId).toBe('a2');
  });

  it('удалённый извне выбранный атлет: переключение сбрасывает черновик и правку', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '3', '5', '120', '8');
    fireEvent.click(container.querySelector('[data-log="edit"]') as HTMLElement);
    set(container, 'note', 'черновик Ивана');
    expect(container.querySelector('[data-log="form-title"]')?.textContent).toContain('Правка записи');

    let state = readCoachState(localStorage);
    state = removeCoachAthlete(state, 'a1');
    writeCoachState(localStorage, state);
    fireEvent(window, new Event('focus'));

    expect((container.querySelector('[data-log="athlete"]') as HTMLButtonElement).value).toBe('a2');
    expect(container.querySelector('[data-log="form-title"]')?.textContent).toContain('Новая запись');
    expect(container.querySelector('[data-log="cancel-edit"]')).toBeNull();
    expect((container.querySelector('[data-log="exercise"]') as HTMLInputElement).value).toBe('');
    expect((container.querySelector('[data-log="weight"]') as HTMLInputElement).value).toBe('');
    expect((container.querySelector('[data-log="note"]') as HTMLInputElement).value).toBe('');
    // Черновик исчезнувшего атлета не утекает: пустое сохранение за a2 не создаёт запись.
    fireEvent.click(container.querySelector('[data-log="save"]') as HTMLElement);
    expect(container.querySelector('[data-log="error"]')?.textContent).toContain('Укажите упражнение');
    expect(readCoachLog(localStorage).items.filter((e) => e.athleteId === 'a2')).toHaveLength(0);
  });

  it('поля формы — шрифт не меньше 16px, чтобы WebView не зумил при фокусе', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    for (const hook of ['date', 'exercise', 'sets', 'reps', 'weight', 'rpe', 'note']) {
      const el = container.querySelector(`[data-log="${hook}"]`) as HTMLElement;
      expect(el).not.toBeNull();
      expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(16);
    }
    fireEvent.click(container.querySelector('[data-log="kind"][data-kind="bodyweight"]') as HTMLElement);
    const bw = container.querySelector('[data-log="weight"]') as HTMLElement;
    expect(parseFloat(bw.style.fontSize)).toBeGreaterThanOrEqual(16);
  });

  it('новый атлет из другого экрана появляется в списке после возврата фокуса', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    const optionValues = () =>
      Array.from(container.querySelectorAll('[data-log="athlete-option"]')).map((el) => el.getAttribute('data-value'));
    fireEvent.click(container.querySelector('[data-log="athlete"]') as HTMLElement);
    expect(optionValues()).toEqual(['a1', 'a2']);

    let state = readCoachState(localStorage);
    state = addCoachAthlete(state, { name: 'Анна' }, { id: 'a3' }).state;
    writeCoachState(localStorage, state);
    fireEvent(window, new Event('focus'));
    expect(optionValues()).toContain('a3');
  });

  it('нет нативных select и datalist: атлет — кнопка со списком, подсказки упражнений — чипы', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('datalist')).toBeNull();

    const trigger = container.querySelector('[data-log="athlete"]') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('[data-log="athlete-option"]')).toHaveLength(2);
    fireEvent.click(container.querySelector('[data-log="athlete-option"][data-value="a2"]') as HTMLElement);
    expect(trigger.value).toBe('a2');

    addLift(container, 'Присед', '3', '5', '100');
    const suggestion = container.querySelector('[data-log="exercise-suggestion"]') as HTMLElement;
    expect(suggestion).not.toBeNull();
    expect(suggestion.textContent).toBe('Присед');
    expect(suggestion.style.minHeight).toBe('44px');
    fireEvent.click(suggestion);
    expect((container.querySelector('[data-log="exercise"]') as HTMLInputElement).value).toBe('Присед');
  });

  it('атлет выбирается с клавиатуры, Escape и клик снаружи закрывают список', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    const trigger = container.querySelector('[data-log="athlete"]') as HTMLButtonElement;
    trigger.focus();
    fireEvent.click(trigger);
    const options = container.querySelectorAll('[data-log="athlete-option"]');
    expect(options).toHaveLength(2);
    expect((options[0] as HTMLElement).style.minHeight).toBe('44px');

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const active = container.querySelector('[data-log="athlete-option"][data-value="a2"]') as HTMLElement;
    expect(active.getAttribute('data-active')).toBe('true');
    expect(document.activeElement).toBe(active);
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.value).toBe('a2');
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(trigger.value).toBe('a2');

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);
    fireEvent.click(document.body);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('старые записи доступны по «Показать ещё», а не обрезаны на 50 навсегда', () => {
    seedAthletes();
    const rows = Array.from({ length: 60 }, (_, i) => ({
      id: `l${i}`,
      athleteId: 'a1',
      date: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
      kind: 'lift' as const,
      exercise: `Упражнение ${i}`,
      sets: 3,
      reps: 5,
      weightKg: 100,
      rpe: null,
      note: '',
      createdAt: `2026-11-01T00:00:${String(i).padStart(2, '0')}.000Z`,
      updatedAt: '2026-11-01T00:00:00.000Z',
    }));
    writeCoachLog(localStorage, { version: 1, items: rows });
    const { container } = render(<ProfileAthleteLogTab />);
    expect(items(container)).toHaveLength(50);
    const more = container.querySelector('[data-log="more"]') as HTMLElement;
    expect(more.textContent).toContain('Показать ещё');
    fireEvent.click(more);
    expect(items(container)).toHaveLength(60);
    expect(container.querySelector('[data-log="more"]')).toBeNull();
  });

  it('правка записи заполняет форму и обновляет запись, а не добавляет вторую', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '3', '5', '120', '8');
    fireEvent.click(container.querySelector('[data-log="edit"]') as HTMLElement);
    expect(container.querySelector('[data-log="form-title"]')?.textContent).toContain('Правка записи');
    expect((container.querySelector('[data-log="exercise"]') as HTMLInputElement).value).toBe('Присед');
    expect((container.querySelector('[data-log="weight"]') as HTMLInputElement).value).toBe('120');
    set(container, 'reps', '3');
    set(container, 'weight', '130');
    set(container, 'note', 'полегче');
    fireEvent.click(container.querySelector('[data-log="save"]') as HTMLElement);

    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('3×3 × 130 кг');
    expect(items(container)[0].textContent).toContain('полегче');
    const saved = readCoachLog(localStorage);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toMatchObject({ reps: 3, weightKg: 130, note: 'полегче' });
    expect((container.querySelector('[data-log="form-title"]') as HTMLElement).textContent).toContain('Новая запись');
  });
});

describe('хранение и честные ошибки', () => {
  it('отказ квоты объясняется и не меняет список записей', () => {
    seedAthletes();
    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_LOG_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    try {
      const { container } = render(<ProfileAthleteLogTab />);
      addLift(container, 'Присед', '3', '5', '100');
      expect(container.querySelector('[data-log="error"]')?.textContent).toContain('не сохранено');
      expect(items(container)).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
    expect(readCoachLog(localStorage).items).toHaveLength(0);
  });

  it('повреждённый стор не затирается молча: сырое значение копируется перед записью', () => {
    seedAthletes();
    const corrupt = '{ это не json';
    localStorage.setItem(COACH_LOG_KEY, corrupt);
    const { container } = render(<ProfileAthleteLogTab />);
    addLift(container, 'Присед', '3', '5', '100');
    expect(localStorage.getItem(COACH_LOG_DAMAGED_KEY)).toBe(corrupt);
    expect(readCoachLog(localStorage).items).toHaveLength(1);
  });
});

const seedLog = () => {
  seedAthletes();
  writeCoachLog(localStorage, {
    version: 1,
    items: [
      {
        id: 'l1',
        athleteId: 'a1',
        date: '2026-11-01',
        kind: 'lift',
        exercise: 'Присед',
        sets: 3,
        reps: 5,
        weightKg: 100,
        rpe: 8,
        note: '',
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
      },
      {
        id: 'l2',
        athleteId: 'a1',
        date: '2026-11-08',
        kind: 'lift',
        exercise: 'Присед',
        sets: 3,
        reps: 5,
        weightKg: 110,
        rpe: 8.5,
        note: 'тяжело, "почти" отказ',
        createdAt: '2026-11-08T10:00:00.000Z',
        updatedAt: '2026-11-08T10:00:00.000Z',
      },
      {
        id: 'l3',
        athleteId: 'a1',
        date: '2026-11-15',
        kind: 'lift',
        exercise: 'Присед',
        sets: 1,
        reps: 1,
        weightKg: 120,
        rpe: null,
        note: '',
        createdAt: '2026-11-15T09:00:00.000Z',
        updatedAt: '2026-11-15T09:00:00.000Z',
      },
      {
        id: 'l4',
        athleteId: 'a1',
        date: '2026-11-15',
        kind: 'lift',
        exercise: 'Присед',
        sets: 3,
        reps: 5,
        weightKg: 115,
        rpe: null,
        note: '',
        createdAt: '2026-11-15T11:00:00.000Z',
        updatedAt: '2026-11-15T11:00:00.000Z',
      },
      {
        id: 'l5',
        athleteId: 'a1',
        date: '2026-11-02',
        kind: 'lift',
        exercise: 'Жим',
        sets: 3,
        reps: 5,
        weightKg: 80,
        rpe: null,
        note: '',
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      },
      {
        id: 'l6',
        athleteId: 'a1',
        date: '2026-11-03',
        kind: 'bodyweight',
        exercise: '',
        sets: 0,
        reps: 0,
        weightKg: 82,
        rpe: null,
        note: '',
        createdAt: '2026-11-03T10:00:00.000Z',
        updatedAt: '2026-11-03T10:00:00.000Z',
      },
    ],
  });
};

describe('обновление по focus/storage/visibilitychange', () => {
  it('перечитывает журнал по focus и не затирает активный черновик формы', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    set(container, 'exercise', 'Жим');
    set(container, 'weight', '77');
    set(container, 'note', 'черновик');
    expect(items(container)).toHaveLength(0);

    const next = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: 'a1', date: '2026-11-01', exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'ext' },
    ).store;
    writeCoachLog(localStorage, next);
    fireEvent(window, new Event('focus'));

    expect(items(container)).toHaveLength(1);
    expect(items(container)[0].textContent).toContain('Присед');
    // Черновик не сброшен перечитыванием.
    expect((container.querySelector('[data-log="exercise"]') as HTMLInputElement).value).toBe('Жим');
    expect((container.querySelector('[data-log="weight"]') as HTMLInputElement).value).toBe('77');
    expect((container.querySelector('[data-log="note"]') as HTMLInputElement).value).toBe('черновик');
  });

  it('перечитывает журнал по storage и visibilitychange', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    expect(items(container)).toHaveLength(0);

    let s = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: 'a1', date: '2026-11-01', exercise: 'Тяга', sets: 3, reps: 5, weightKg: 150 },
      { id: 'e1' },
    ).store;
    writeCoachLog(localStorage, s);
    fireEvent(window, new Event('storage'));
    expect(items(container)).toHaveLength(1);

    s = addCoachLogEntry(
      s,
      { athleteId: 'a1', date: '2026-11-02', exercise: 'Тяга', sets: 3, reps: 5, weightKg: 155 },
      { id: 'e2' },
    ).store;
    writeCoachLog(localStorage, s);
    fireEvent(document, new Event('visibilitychange'));
    expect(items(container)).toHaveLength(2);
  });
});

describe('прогресс и личные рекорды', () => {
  it('график по выбранному упражнению: лучший вес по датам, чипы 44px', () => {
    seedLog();
    const { container } = render(<ProfileAthleteLogTab />);
    const chips = container.querySelectorAll('[data-log="progress-exercise"]');
    expect(chips.length).toBe(2);
    for (const chip of Array.from(chips)) {
      expect((chip as HTMLElement).style.minHeight).toBe('44px');
    }
    // По умолчанию выбрано первое упражнение (Жим) — одна точка.
    expect(container.querySelectorAll('[data-log="progress-point"]')).toHaveLength(1);
    expect(container.querySelector('[data-log="progress-chart"]')?.getAttribute('aria-label')).toContain('Жим');

    fireEvent.click(container.querySelector('[data-log="progress-exercise"][data-exercise="Присед"]') as HTMLElement);
    const points = container.querySelectorAll('[data-log="progress-point"]');
    // Три даты; две записи за 15.11 свёрнуты в лучшую (120 кг).
    expect(points).toHaveLength(3);
    expect(Array.from(points).map((p) => p.getAttribute('data-weight'))).toEqual(['100', '110', '120']);
    expect(Array.from(points).map((p) => p.getAttribute('data-date'))).toEqual([
      '2026-11-01',
      '2026-11-08',
      '2026-11-15',
    ]);
    const labels = Array.from(container.querySelectorAll('[data-log="progress-point-label"]')).map(
      (el) => el.textContent ?? '',
    );
    expect(labels.some((t) => t.includes('120 кг × 1'))).toBe(true);
    // График — фактические веса, без расчётного 1ПМ.
    expect(container.querySelector('[data-log="progress"]')?.textContent).toContain('не расчётный 1ПМ');
  });

  it('честные пустые состояния: без упражнений и без веса', () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    expect(container.querySelector('[data-log="progress-empty"]')?.textContent).toContain(
      'Подходов с упражнениями пока нет',
    );
    expect(container.querySelector('[data-log="pr-empty"]')).toBeNull();

    addLift(container, 'Подтягивания', '3', '8', '');
    // Упражнение без веса: чип есть, но точек графика нет.
    expect(container.querySelector('[data-log="progress-empty"]')?.textContent).toContain('нет записей с весом');
    expect(container.querySelector('[data-log="pr-empty"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-log="progress-point"]')).toHaveLength(0);
  });

  it('список рекордов по всем упражнениям — максимум среди записанных весов', () => {
    seedLog();
    const { container } = render(<ProfileAthleteLogTab />);
    const rows = container.querySelectorAll('[data-log="pr-item"]');
    expect(rows).toHaveLength(2);
    const byEx = Object.fromEntries(
      Array.from(rows).map((r) => [r.getAttribute('data-exercise'), r.textContent ?? '']),
    );
    expect(byEx['Присед']).toContain('120 кг');
    expect(byEx['Присед']).toContain('× 1');
    expect(byEx['Жим']).toContain('80 кг');
    expect(byEx['Жим']).toContain('× 5');
  });
});

describe('CSV-экспорт журнала', () => {
  it('сохраняет CSV через apk-share: колонки, экранирование, вес тела, тост', async () => {
    seedLog();
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    try {
      const { container } = render(<ProfileAthleteLogTab />);
      const btn = container.querySelector('[data-log="export-csv"]') as HTMLElement;
      expect(btn).not.toBeNull();
      expect(btn.style.minHeight).toBe('44px');
      fireEvent.click(btn);
      await waitFor(() => expect(share.calls).toHaveLength(1));
      const call = share.calls[0];
      expect(call.name).toBe(`coach-log-${localIsoDate()}.csv`);
      expect(call.mime).toContain('text/csv');
      const lines = call.text.split('\r\n');
      expect(lines[0]).toBe('date,athlete,exercise,weight,reps,rpe,bodyweight,notes');
      // Записи по возрастанию даты; имя атлета и заметка с запятой/кавычками экранированы.
      expect(lines[1]).toBe('2026-11-01,Иван,Присед,100,5,8,,');
      expect(lines[2]).toBe('2026-11-02,Иван,Жим,80,5,,,');
      expect(lines[3]).toBe('2026-11-03,Иван,,,,,82,');
      expect(lines[4]).toBe('2026-11-08,Иван,Присед,110,5,8.5,,"тяжело, ""почти"" отказ"');
      await waitFor(() => expect(toasts.some((t) => t.type === 'success' && t.message.includes('CSV'))).toBe(true));
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('💾 Сохранено'))).toBe(true);
    } finally {
      unsub();
    }
  });

  it('ошибка сохранения CSV — честный error-тост; без записей кнопка недоступна', async () => {
    seedAthletes();
    const { container } = render(<ProfileAthleteLogTab />);
    const emptyBtn = container.querySelector('[data-log="export-csv"]') as HTMLButtonElement;
    expect(emptyBtn.disabled).toBe(true);

    cleanup();
    seedLog();
    share.outcome = 'failed';
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    try {
      const { container: c2 } = render(<ProfileAthleteLogTab />);
      fireEvent.click(c2.querySelector('[data-log="export-csv"]') as HTMLElement);
      await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
      expect(toasts.some((t) => t.type === 'success')).toBe(false);
    } finally {
      unsub();
    }
  });
});
