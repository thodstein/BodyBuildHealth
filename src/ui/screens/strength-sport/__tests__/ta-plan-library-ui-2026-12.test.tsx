/**
 * ta-plan-library-ui-2026-12.test.tsx — P2-6 UI: карточка сохранённых планов.
 * Список/загрузка/переименование/удаление/пустой стор; без <select>/checkbox.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { StrengthPlansLibraryCard } from '../StrengthPlansLibraryCard';
import { saveStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

const LIST_KEY = 'he_strength_sport_plans_v1';
const PLAN_KEY = 'he_strength_sport_plan_v1';

function mkPlan(id: string, over: any = {}): any {
  const mode = over.mode ?? 'weightlifting';
  const weeks = over.weeks ?? 4;
  const level = over.level ?? 'intermediate';
  const workMax = over.workMax ?? { snatch: 80, cleanJerk: 100 };
  return {
    id,
    mode,
    goal: 'strength',
    level,
    weeks,
    patternId: '',
    weeksData: over.weeksData ?? [],
    workMax,
    rationale: [],
    inputSnapshot: {
      mode,
      goal: 'strength',
      level,
      weeks,
      daysPerWeek: 3,
      workMax,
      ...(over.snapshot ?? {}),
    },
    ...(over.plan ?? {}),
  };
}

describe('P2-6 UI: StrengthPlansLibraryCard', () => {
  let store: Record<string, string> = {};
  let orig: any;

  beforeEach(() => {
    orig = (globalThis as any).localStorage;
    store = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = String(v);
      },
      removeItem: (k: string) => delete store[k],
    } as any;
  });

  afterEach(() => {
    (globalThis as any).localStorage = orig;
  });

  const seed = () => {
    expect(saveStrengthSportPlan(mkPlan('plan-a', { mode: 'weightlifting', weeks: 4 }))).toBe(true);
    expect(saveStrengthSportPlan(mkPlan('plan-b', { mode: 'strongman', weeks: 6, workMax: { yokeWalk: 220 } }))).toBe(
      true,
    );
  };

  const openCard = () => {
    fireEvent.click(screen.getByRole('button', { name: /Сохранённые планы/i }));
  };

  it('открывается, показывает 2 плана, «Загрузить» у первого отдаёт план этого id', () => {
    seed();
    const onLoad = vi.fn();
    const { container } = render(<StrengthPlansLibraryCard onLoad={onLoad} />);
    // lazyBody: до раскрытия тело карточки не смонтировано.
    expect(container.querySelectorAll('[data-ss="library-item"]').length).toBe(0);
    openCard();
    const items = container.querySelectorAll('[data-ss="library-item"]');
    expect(items.length).toBe(2);
    expect(items[0].textContent || '').toContain('Текущий');
    expect(items[0].textContent || '').toContain('ТА/стронг');
    expect(items[1].textContent || '').toContain('ТА/стронг');

    fireEvent.click(within(items[0] as HTMLElement).getByRole('button', { name: 'Загрузить' }));
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad.mock.calls[0][0].id).toBe('plan-b');
    expect(Array.isArray(onLoad.mock.calls[0][0].weeksData)).toBe(true);

    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('переименование: inline input + «Сохранить имя» обновляют localStorage и статус', () => {
    seed();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    const first = container.querySelector('[data-ss="library-item"]') as HTMLElement;
    fireEvent.click(within(first).getByRole('button', { name: 'Переименовать' }));

    const input = screen.getByLabelText('Название плана') as HTMLInputElement;
    expect(input.maxLength).toBe(80);
    fireEvent.change(input, { target: { value: 'Мой план' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить имя' }));

    const stored = JSON.parse(store[LIST_KEY]);
    expect(stored.find((p: any) => p.id === 'plan-b').name).toBe('Мой план');
    expect(JSON.parse(store[PLAN_KEY]).name).toBe('Мой план');
    const status = container.querySelector('[data-ss="library-status"]');
    expect(status?.textContent).toContain('Имя сохранено');
    const renamed = container.querySelector('[data-ss="library-item"]') as HTMLElement;
    expect(renamed.textContent || '').toContain('Мой план');

    // Пустое имя → «Имя не сохранено…», имя не меняется.
    fireEvent.click(within(renamed).getByRole('button', { name: 'Переименовать' }));
    const input2 = screen.getByLabelText('Название плана') as HTMLInputElement;
    fireEvent.change(input2, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить имя' }));
    expect(container.querySelector('[data-ss="library-status"]')?.textContent).toContain(
      'Имя не сохранено (пустое или хранилище недоступно)',
    );
    expect(JSON.parse(store[LIST_KEY]).find((p: any) => p.id === 'plan-b').name).toBe('Мой план');
  });

  it('удаление при недоступном хранилище → «Не удалось удалить план»', () => {
    seed();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    const first = container.querySelector('[data-ss="library-item"]') as HTMLElement;
    delete store[LIST_KEY];
    delete store[PLAN_KEY];
    fireEvent.click(within(first).getByRole('button', { name: 'Удалить' }));
    expect(container.querySelector('[data-ss="library-delete-confirm"]')).toBeTruthy();
    fireEvent.click(within(first).getByRole('button', { name: 'Подтвердить' }));
    expect(container.querySelector('[data-ss="library-status"]')?.textContent).toContain('Не удалось удалить план');
  });

  it('удаление текущего плана: inline-подтверждение (2 клика), список стал 1, честное сообщение', () => {
    seed();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    const first = container.querySelector('[data-ss="library-item"]') as HTMLElement;
    // Первый клик не удаляет: показываем «Подтвердить»/«Отмена».
    fireEvent.click(within(first).getByRole('button', { name: 'Удалить' }));
    expect(container.querySelectorAll('[data-ss="library-item"]').length).toBe(2);
    expect(container.querySelector('[data-ss="library-delete-confirm"]')).toBeTruthy();
    expect(
      JSON.parse(store[LIST_KEY])
        .map((p: any) => p.id)
        .sort(),
    ).toEqual(['plan-a', 'plan-b']);

    // «Отмена» закрывает подтверждение и ничего не удаляет.
    fireEvent.click(within(first).getByRole('button', { name: 'Отмена' }));
    expect(container.querySelector('[data-ss="library-delete-confirm"]')).toBeNull();
    expect(container.querySelectorAll('[data-ss="library-item"]').length).toBe(2);

    fireEvent.click(within(first).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(within(first).getByRole('button', { name: 'Подтвердить' }));

    const items = container.querySelectorAll('[data-ss="library-item"]');
    expect(items.length).toBe(1);
    expect(container.querySelector('[data-ss="library-status"]')?.textContent).toContain(
      'Текущий план удалён из списка',
    );
    expect(JSON.parse(store[LIST_KEY]).map((p: any) => p.id)).toEqual(['plan-a']);
    expect(store[PLAN_KEY]).toBeUndefined();
  });

  it('onDeleted: вызывается с id только после успешного удаления; при сбое удаления — не вызывается', () => {
    seed();
    const onDeleted = vi.fn();
    const { container } = render(<StrengthPlansLibraryCard onDeleted={onDeleted} />);
    openCard();
    const target = container.querySelector('[data-ss="library-item"][data-plan-id="plan-b"]') as HTMLElement;
    expect(target).toBeTruthy();
    fireEvent.click(within(target).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(within(target).getByRole('button', { name: 'Подтвердить' }));
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledWith('plan-b');

    // Сбой удаления (хранилище недоступно) → колбэк не зовётся.
    const first = container.querySelector('[data-ss="library-item"][data-plan-id="plan-a"]') as HTMLElement;
    delete store[LIST_KEY];
    delete store[PLAN_KEY];
    fireEvent.click(within(first).getByRole('button', { name: 'Удалить' }));
    fireEvent.click(within(first).getByRole('button', { name: 'Подтвердить' }));
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('переименование: Enter сохраняет имя, «Отмена» закрывает без изменений', () => {
    seed();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    const second = container.querySelector('[data-ss="library-item"][data-plan-id="plan-b"]') as HTMLElement;
    expect(second).toBeTruthy();

    // Отмена: имя в хранилище и UI не меняется, редактирование закрывается.
    fireEvent.click(within(second).getByRole('button', { name: 'Переименовать' }));
    const input = screen.getByLabelText('Название плана') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Черновик' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByLabelText('Название плана')).toBeNull();
    expect(second.textContent || '').not.toContain('Черновик');
    expect(JSON.parse(store[LIST_KEY]).find((p: any) => p.id === 'plan-b').name).toBeUndefined();

    // Enter сохраняет имя.
    fireEvent.click(within(second).getByRole('button', { name: 'Переименовать' }));
    const input2 = screen.getByLabelText('Название плана') as HTMLInputElement;
    fireEvent.change(input2, { target: { value: 'План по Enter' } });
    fireEvent.keyDown(input2, { key: 'Enter', code: 'Enter' });
    expect(screen.queryByLabelText('Название плана')).toBeNull();
    expect(JSON.parse(store[LIST_KEY]).find((p: any) => p.id === 'plan-b').name).toBe('План по Enter');
    expect(container.querySelector('[data-ss="library-status"]')?.textContent).toContain('Имя сохранено');
    const renamed = container.querySelector('[data-ss="library-item"][data-plan-id="plan-b"]') as HTMLElement;
    expect(renamed.textContent || '').toContain('План по Enter');
  });

  it('пустой стор: «Сохранённых планов нет — соберите план в конструкторе», без select/checkbox', () => {
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    expect(container.querySelectorAll('[data-ss="library-item"]').length).toBe(0);
    expect(container.textContent).toContain('Сохранённых планов нет — соберите план в конструкторе');
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('без onLoad «Загрузить» не падает и сообщает статус', () => {
    seed();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    const first = container.querySelector('[data-ss="library-item"]') as HTMLElement;
    fireEvent.click(within(first).getByRole('button', { name: 'Загрузить' }));
    expect(container.querySelector('[data-ss="library-status"]')?.textContent).toBeTruthy();
  });
});

// ───────────────────────── Волна 6: сравнение вариантов ─────────────────────────

function mkWeek(week: number, sets: Array<{ weight: number; reps: number }>): any {
  return {
    week,
    phase: 'accumulation',
    sessions: [
      {
        day: 1,
        week,
        sessionTag: 'strength_day',
        character: 'тяж',
        exercises: [
          {
            id: 'back_squat',
            name: 'Присед',
            group: 'legs',
            pattern: 'squat',
            role: 'primary',
            character: 'тяж',
            sets: sets.length,
            reps: '5',
            rir: 2,
            weight: sets[0]?.weight ?? 0,
            workSets: sets.map((s) => ({ ...s, rir: 2 })),
          },
        ],
      },
    ],
  };
}

function mkComparePlan(
  id: string,
  opts: {
    weeks: number;
    name?: string;
    workMax: Record<string, number>;
    setsPerWeek: Array<{ weight: number; reps: number }>;
  },
): any {
  const weeksData = Array.from({ length: opts.weeks }, (_, i) => mkWeek(i + 1, opts.setsPerWeek));
  const base = mkPlan(id, {
    weeks: opts.weeks,
    workMax: opts.workMax,
    weeksData,
    snapshot: { daysPerWeek: 3, weeks: opts.weeks, workMax: opts.workMax },
  });
  return opts.name ? { ...base, name: opts.name } : base;
}

describe('Волна 6 UI: сравнение сохранённых планов (StrengthPlansLibraryCard)', () => {
  let store: Record<string, string> = {};
  let orig: any;

  beforeEach(() => {
    orig = (globalThis as any).localStorage;
    store = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = String(v);
      },
      removeItem: (k: string) => delete store[k],
    } as any;
  });

  afterEach(() => {
    (globalThis as any).localStorage = orig;
  });

  // A: 4 нед, 2 сета × (100×5) в неделю → 8 сетов, тоннаж 4000, топ 100.
  const planA = () =>
    mkComparePlan('cmp-a', {
      weeks: 4,
      name: 'План A',
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
      setsPerWeek: [
        { weight: 100, reps: 5 },
        { weight: 100, reps: 5 },
      ],
    });
  // B: 6 нед, 3 сета × (120×5, 120×5, 120×3) в неделю → 18 сетов, тоннаж 9360, топ 120; без deadlift.
  const planB = () =>
    mkComparePlan('cmp-b', {
      weeks: 6,
      name: 'План B',
      workMax: { snatch: 90, cleanJerk: 110, backSquat: 150 },
      setsPerWeek: [
        { weight: 120, reps: 5 },
        { weight: 120, reps: 5 },
        { weight: 120, reps: 3 },
      ],
    });

  const seedCompare = () => {
    expect(saveStrengthSportPlan(planA())).toBe(true);
    expect(saveStrengthSportPlan(planB())).toBe(true);
  };

  const openCard = () => {
    fireEvent.click(screen.getByRole('button', { name: /Сохранённые планы/i }));
  };

  const itemOf = (container: HTMLElement, id: string) =>
    container.querySelector(`[data-ss="library-item"][data-plan-id="${id}"]`) as HTMLElement;

  const pickOf = (container: HTMLElement, id: string) =>
    itemOf(container, id).querySelector('[data-ss="library-pick"]') as HTMLButtonElement;

  it('выбор двух планов → результат A/B/Δ (B−A), подпись «не рекомендация», без select/checkbox', () => {
    seedCompare();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();

    for (const id of ['cmp-a', 'cmp-b']) {
      const btn = pickOf(container, id);
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      expect(btn.textContent || '').toContain('В сравнение');
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }

    fireEvent.click(pickOf(container, 'cmp-a'));
    expect(pickOf(container, 'cmp-a').getAttribute('aria-pressed')).toBe('true');
    expect(pickOf(container, 'cmp-a').textContent || '').toContain('Убрать из сравнения');
    expect(container.querySelector('[data-ss="library-compare-result"]')).toBeNull();
    expect(container.querySelector('[data-ss="library-compare-clear"]')).toBeTruthy();

    fireEvent.click(pickOf(container, 'cmp-b'));
    const result = container.querySelector('[data-ss="library-compare-result"]') as HTMLElement;
    expect(result).toBeTruthy();
    expect(result.textContent || '').toContain('Сравнение параметров, не рекомендация');
    expect(result.textContent || '').toContain('План A');
    expect(result.textContent || '').toContain('План B');

    const row = (m: string) => result.querySelector(`[data-ss="compare-row"][data-metric="${m}"]`) as HTMLElement;
    const cell = (m: string, which: 'a' | 'b' | 'delta') =>
      row(m).querySelector(`[data-ss="compare-${which}"]`)?.textContent || '';

    expect(result.textContent || '').toContain('Недели');
    expect(result.textContent || '').toContain('Сеты');
    expect(result.textContent || '').toContain('Тоннаж');
    expect(result.textContent || '').toContain('Топ вес');
    expect(result.textContent || '').toContain('ПМ');

    expect(cell('weeks', 'a')).toBe('4');
    expect(cell('weeks', 'b')).toBe('6');
    expect(cell('weeks', 'delta')).toBe('+2');
    expect(cell('sets', 'a')).toBe('8');
    expect(cell('sets', 'b')).toBe('18');
    expect(cell('sets', 'delta')).toBe('+10');
    expect(cell('tonnage', 'a')).toBe('4000');
    expect(cell('tonnage', 'b')).toBe('9360');
    expect(cell('tonnage', 'delta')).toBe('+5360');
    expect(cell('top', 'a')).toBe('100');
    expect(cell('top', 'b')).toBe('120');
    expect(cell('top', 'delta')).toBe('+20');

    expect(cell('snatch', 'a')).toBe('80');
    expect(cell('snatch', 'b')).toBe('90');
    expect(cell('snatch', 'delta')).toBe('+10');
    expect(cell('cleanJerk', 'delta')).toBe('+10');
    expect(cell('backSquat', 'delta')).toBe('+10');
    expect(cell('deadlift', 'a')).toBe('180');
    expect(cell('deadlift', 'b')).toBe('—');
    expect(cell('deadlift', 'delta')).toBe('—');

    const clear = container.querySelector('[data-ss="library-compare-clear"]') as HTMLButtonElement;
    expect(clear).toBeTruthy();
    expect(clear.getAttribute('type')).toBe('button');
    expect(parseFloat(clear.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(clear.textContent || '').toContain('Очистить выбор');
    fireEvent.click(clear);

    expect(container.querySelector('[data-ss="library-compare-result"]')).toBeNull();
    expect(container.querySelector('[data-ss="library-compare"]')).toBeNull();
    expect(pickOf(container, 'cmp-a').getAttribute('aria-pressed')).toBe('false');
    expect(pickOf(container, 'cmp-b').getAttribute('aria-pressed')).toBe('false');

    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('третий выбор заменяет старейший: сообщение в role=status, сравнение обновляется на B vs C', () => {
    seedCompare();
    expect(
      saveStrengthSportPlan(
        mkComparePlan('cmp-c', {
          weeks: 2,
          name: 'План C',
          workMax: { snatch: 85 },
          setsPerWeek: [{ weight: 90, reps: 5 }],
        }),
      ),
    ).toBe(true);
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();

    fireEvent.click(pickOf(container, 'cmp-a'));
    fireEvent.click(pickOf(container, 'cmp-b'));
    fireEvent.click(pickOf(container, 'cmp-c'));

    expect(pickOf(container, 'cmp-a').getAttribute('aria-pressed')).toBe('false');
    expect(pickOf(container, 'cmp-b').getAttribute('aria-pressed')).toBe('true');
    expect(pickOf(container, 'cmp-c').getAttribute('aria-pressed')).toBe('true');

    const msg = container.querySelector('[data-ss="library-compare-msg"]') as HTMLElement;
    expect(msg).toBeTruthy();
    expect(msg.getAttribute('role')).toBe('status');
    expect(msg.textContent || '').toContain('не больше 2 планов');
    expect(msg.textContent || '').toContain('План A');
    expect(msg.textContent || '').toContain('План C');

    const result = container.querySelector('[data-ss="library-compare-result"]') as HTMLElement;
    expect(result).toBeTruthy();
    expect(result.textContent || '').toContain('A: План B');
    expect(result.textContent || '').toContain('B: План C');
    const weeksRow = result.querySelector('[data-ss="compare-row"][data-metric="weeks"]') as HTMLElement;
    expect(weeksRow.querySelector('[data-ss="compare-a"]')?.textContent).toBe('6');
    expect(weeksRow.querySelector('[data-ss="compare-b"]')?.textContent).toBe('2');
    expect(weeksRow.querySelector('[data-ss="compare-delta"]')?.textContent).toBe('−4');
  });

  it('удаление выбранного плана убирает его из сравнения; «Очистить выбор» сбрасывает выбор', () => {
    seedCompare();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    fireEvent.click(pickOf(container, 'cmp-a'));
    fireEvent.click(pickOf(container, 'cmp-b'));
    expect(container.querySelector('[data-ss="library-compare-result"]')).toBeTruthy();

    fireEvent.click(within(itemOf(container, 'cmp-a')).getByRole('button', { name: 'Удалить' }));
    // Первый клик — только inline-подтверждение, сравнение и план на месте.
    expect(itemOf(container, 'cmp-a')).toBeTruthy();
    expect(container.querySelector('[data-ss="library-compare-result"]')).toBeTruthy();
    fireEvent.click(within(itemOf(container, 'cmp-a')).getByRole('button', { name: 'Подтвердить' }));
    expect(container.querySelector('[data-ss="library-compare-result"]')).toBeNull();
    expect(itemOf(container, 'cmp-a')).toBeNull();
    expect(pickOf(container, 'cmp-b').getAttribute('aria-pressed')).toBe('true');
    const compare = container.querySelector('[data-ss="library-compare"]') as HTMLElement;
    expect(compare.textContent || '').toContain('выбрано 1/2');

    fireEvent.click(container.querySelector('[data-ss="library-compare-clear"]') as HTMLElement);
    expect(container.querySelector('[data-ss="library-compare"]')).toBeNull();
    expect(pickOf(container, 'cmp-b').getAttribute('aria-pressed')).toBe('false');
  });

  it('план пропал из хранилища → честный статус «План не найден в хранилище», без падения', () => {
    seedCompare();
    const { container } = render(<StrengthPlansLibraryCard />);
    openCard();
    fireEvent.click(pickOf(container, 'cmp-a'));

    // Хранилище опустело между выборами (другая вкладка/очистка).
    store[LIST_KEY] = JSON.stringify([]);
    delete store[PLAN_KEY];

    fireEvent.click(pickOf(container, 'cmp-b'));
    const msg = container.querySelector('[data-ss="library-compare-msg"]') as HTMLElement;
    expect(msg).toBeTruthy();
    expect(msg.getAttribute('role')).toBe('status');
    expect(msg.textContent || '').toContain('План не найден в хранилище');
    expect(container.querySelector('[data-ss="library-compare-result"]')).toBeNull();
  });
});
