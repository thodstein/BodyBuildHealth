/**
 * manual-bb-prep-ui.test.tsx — карточка «🏁 Prep-цикл / Prep-сезон» в ручном редакторе:
 *  - скрыта для PL/ARM/COMBAT/пустых программ; свёрнута по умолчанию; mount/render не пишут в storage;
 *  - невалидная форма (weeks=2 / пустая дата) → role="alert", onChange не вызван, недели не тронуты;
 *  - валидная форма → превью фаз/предупреждений → «Заменить недели»: onChange 1 раз, meta.id тот же,
 *    bb.weeks заменены, повторный клик не вызывает onChange/запись;
 *  - флаг «Подключить к питанию»: ВЫКЛ — storeContestPrepPlan не вызван, профиль не тронут;
 *    ВКЛ — storeContestPrepPlan вызван 1 раз (plan/config/source);
 *  - hybrid: заменяются только hybrid.bbWeeks, plRef/pl не тронуты; embedded-гибрид
 *    (ПЛ-дни внутри BB-недель) получает alert и disabled-применение;
 *  - сезон: без стартов → alert; 2 старта → сводка, выбор цикла, применение выбранного цикла;
 *  - все кнопки/инпуты ≥44px, нет <select>/checkbox, 390px без фиксированных широких стилей.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PrepCycleCard } from '../PrepCycleCard';
import { createBlank } from '../../../../engines/user-program/program-store';
import { storeContestPrepPlan } from '../../../../engines/bb/bb-contest-prep-sync';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

vi.mock('../../../../engines/bb/bb-contest-prep-sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/bb/bb-contest-prep-sync')>();
  return {
    ...actual,
    storeContestPrepPlan: vi.fn(() => true),
  };
});

const storeMock = vi.mocked(storeContestPrepPlan);

function storageSnapshot(): string {
  const out: Array<[string, string | null]> = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i) as string;
    out.push([key, localStorage.getItem(key)]);
  }
  return JSON.stringify(out.sort((a, b) => a[0].localeCompare(b[0])));
}

function makeBBProgram(): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'prep-ui-bb';
  p.meta.title = 'Prep UI BB';
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.level = 'intermediate';
  p.meta.weeks = 4;
  p.meta.daysPerWeek = 1;
  const weeks = [1, 2, 3, 4].map((week) => ({
    week,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `s-${week}`,
        name: 'День 1',
        focus: 'chest',
        dayOfWeek: 0,
        blocks: [
          {
            id: `b-${week}`,
            type: 'compound' as const,
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary' as const,
            sets: [{ reps: 8, rir: 2, weight: 60 }],
          },
        ],
      },
    ],
  }));
  p.bb!.weeks = weeks;
  return p;
}

function makeHybridProgram(): UserProgram {
  const h = createBlank('hybrid');
  h.meta.id = 'prep-ui-hybrid';
  h.meta.title = 'Prep UI Hybrid';
  h.meta.createdAt = '2026-01-02T00:00:00.000Z';
  h.meta.level = 'intermediate';
  h.meta.weeks = 4;
  h.meta.daysPerWeek = 4;
  h.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
  h.hybrid!.bbWeeks = makeBBProgram().bb!.weeks.map((w) => ({ ...w, week: w.week }));
  h.hybrid!.notes = 'PL + BB';
  h.hybrid!.workMax = { squat: 140, bench: 100, deadlift: 170 };
  h.pl = {
    direction: 'pl',
    sourceCycleId: 'cycle-01',
    schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
    weakPoints: ['squat'],
    notes: 'PL memo',
    workMax: { squat: 140, bench: 100, dead: 170 },
  };
  return h;
}

function expandCard(container: HTMLElement): HTMLButtonElement {
  const toggle = container.querySelector('[data-manual-bb-prep-toggle]') as HTMLButtonElement;
  expect(toggle).toBeTruthy();
  fireEvent.click(toggle);
  return toggle;
}

function buildButton(container: HTMLElement): HTMLButtonElement {
  return container.querySelector('[data-manual-bb-prep-build]') as HTMLButtonElement;
}

function applyButton(container: HTMLElement): HTMLButtonElement {
  return container.querySelector('[data-manual-bb-prep-apply]') as HTMLButtonElement;
}

function addSeasonComp(container: HTMLElement, name: string, date: string, priority?: 'A' | 'B' | 'C'): void {
  const nameInput = container.querySelector('input[aria-label="Название старта сезона"]') as HTMLInputElement;
  const dateInput = container.querySelector('input[aria-label="Дата старта сезона"]') as HTMLInputElement;
  expect(nameInput).toBeTruthy();
  expect(dateInput).toBeTruthy();
  fireEvent.change(nameInput, { target: { value: name } });
  fireEvent.change(dateInput, { target: { value: date } });
  if (priority) {
    const prioBtn = container.querySelector(`button[aria-label="Приоритет старта ${priority}"]`) as HTMLButtonElement;
    expect(prioBtn).toBeTruthy();
    fireEvent.click(prioBtn);
  }
  const addBtn = container.querySelector('[data-manual-bb-prep-add-comp]') as HTMLButtonElement;
  expect(addBtn.disabled).toBe(false);
  fireEvent.click(addBtn);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  storeMock.mockReset();
  storeMock.mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe('PrepCycleCard — видимость, сворачивание, отсутствие записи', () => {
  it('скрыта для PL/ARM/COMBAT/пустого гибрида/BB без недель', () => {
    const hidden: UserProgram[] = [createBlank('pl'), createBlank('arm'), createBlank('combat'), createBlank('hybrid')];
    const emptyBb = createBlank('bb');
    emptyBb.bb!.weeks = [];
    hidden.push(emptyBb);

    for (const program of hidden) {
      const r = render(<PrepCycleCard program={program} onChange={vi.fn()} />);
      expect(r.container.querySelector('[data-manual-bb-prep]'), program.meta.direction).toBeNull();
      r.unmount();
    }
  });

  it('BB: по умолчанию свёрнута (aria-expanded=false), клик по заголовку 44px раскрывает; storage не пишется', () => {
    const onChange = vi.fn();
    const snap = storageSnapshot();
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={onChange} />);

    const card = container.querySelector('[data-manual-bb-prep]') as HTMLElement;
    expect(card).toBeTruthy();
    const toggle = container.querySelector('[data-manual-bb-prep-toggle]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(parseFloat(toggle.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(toggle.style.minWidth || '0')).toBeGreaterThanOrEqual(0);
    expect(container.querySelector('[data-manual-bb-prep-build]')).toBeNull();
    expect(container.querySelector('[data-manual-bb-prep-result]')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(buildButton(container)).toBeTruthy();
    expect(buildButton(container).style.minHeight).toBe('44px');
    expect(buildButton(container).textContent).toContain('Собрать Prep-цикл');
    expect(onChange).not.toHaveBeenCalled();
    expect(storeMock).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_profile_v2')).toBeNull();
    expect(storageSnapshot()).toBe(snap);
  });
});

describe('PrepCycleCard — валидация и сборка', () => {
  it('невалидная форма (weeks=2, пустая дата) → role="alert", onChange не вызван, результата нет', () => {
    const onChange = vi.fn();
    const bb = makeBBProgram();
    const { container } = render(<PrepCycleCard program={bb} onChange={onChange} />);
    expandCard(container);

    const weeksInput = container.querySelector('[data-manual-bb-prep-weeks]') as HTMLInputElement;
    fireEvent.change(weeksInput, { target: { value: '2' } });
    fireEvent.click(buildButton(container));

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('4-26');
    expect(onChange).not.toHaveBeenCalled();
    expect(container.querySelector('[data-manual-bb-prep-result]')).toBeNull();
    expect(container.querySelector('[data-manual-bb-prep-apply]')).toBeNull();

    // чиним недели, но очищаем дату шоу — снова ошибка валидации
    fireEvent.change(weeksInput, { target: { value: '4' } });
    const dateInput = container.querySelector('[data-manual-bb-prep-show-date]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '' } });
    fireEvent.click(buildButton(container));
    expect(screen.getByRole('alert').textContent).toContain('ISO');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('валидная форма → превью фаз/предупреждений → «Заменить недели»: onChange 1 раз, bb.weeks заменены, профиль не тронут', () => {
    const onChange = vi.fn();
    const showToast = vi.fn();
    const bb = makeBBProgram();
    const bbSnap = JSON.stringify(bb);
    const { container } = render(<PrepCycleCard program={bb} onChange={onChange} showToast={showToast} />);
    expandCard(container);
    fireEvent.click(buildButton(container));

    const resultEl = container.querySelector('[data-manual-bb-prep-result]') as HTMLElement;
    expect(resultEl).toBeTruthy();
    expect(resultEl.textContent).toContain('Подготовка');
    expect(resultEl.textContent).toContain('Taper');
    expect(resultEl.textContent).toContain('Peak week');
    expect(resultEl.textContent).toContain('коротк'); // предупреждение о коротком цикле

    const applyBtn = applyButton(container);
    expect(applyBtn).toBeTruthy();
    expect(applyBtn.textContent).toContain('Заменить недели программы');
    expect(applyBtn.textContent).toContain('4 нед');
    expect(applyBtn.disabled).toBe(false);
    expect(applyBtn.style.minHeight).toBe('44px');

    const nutritionChip = container.querySelector('[data-manual-bb-prep-nutrition]') as HTMLButtonElement;
    expect(nutritionChip.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('he_profile_v2')).toBeNull();
    expect(storeMock).not.toHaveBeenCalled();

    fireEvent.click(applyBtn);
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as UserProgram;
    expect(next).not.toBe(bb);
    expect(next.meta.id).toBe(bb.meta.id);
    expect(next.meta.title).toBe(bb.meta.title);
    expect(next.meta.createdAt).toBe(bb.meta.createdAt);
    expect(next.meta.direction).toBe('bb');
    expect(next.meta.level).toBe(bb.meta.level);
    expect(next.meta.weeks).toBe(4);
    expect(next.bb!.weeks.length).toBe(4);
    expect(next.bb!.weeks.every((w) => w.sessions.length > 0)).toBe(true);
    expect(next.bb!.weeks.some((w) => w.sessions.some((s) => s.blocks.length > 0))).toBe(true);
    expect(JSON.stringify(bb)).toBe(bbSnap); // исходная программа не мутирована

    // без флага профиль/питание не меняются
    expect(storeMock).not.toHaveBeenCalled();
    expect(localStorage.getItem('he_profile_v2')).toBeNull();

    const status = container.querySelector('[data-manual-bb-prep-status="ok"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('заменены');
    expect(status.textContent).toContain('не изменялись');
    expect(showToast).toHaveBeenCalledTimes(1);

    // повторный клик (кнопка disabled) не вызывает onChange/запись
    fireEvent.click(applyBtn);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(storeMock).not.toHaveBeenCalled();
  });

  it('флаг «Подключить к питанию» ВКЛ → при применении storeContestPrepPlan вызван 1 раз', () => {
    const onChange = vi.fn();
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={onChange} />);
    expandCard(container);
    fireEvent.click(buildButton(container));

    const chip = container.querySelector('[data-manual-bb-prep-nutrition]') as HTMLButtonElement;
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(applyButton(container));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(storeMock).toHaveBeenCalledTimes(1);

    const call = storeMock.mock.calls[0] as unknown as [any, any, any];
    const [plan, cfg, opts] = call;
    expect(plan).toBeTruthy();
    expect(typeof plan.showDate).toBe('string');
    expect(Array.isArray(plan.phases)).toBe(true);
    expect(cfg).toBeTruthy();
    expect(cfg.category).toBe('mens_physique');
    expect(cfg.sex).toBe('male');
    expect(cfg.showDate).toBe(plan.showDate);
    expect(opts?.source).toBeTruthy();

    const status = container.querySelector('[data-manual-bb-prep-status="ok"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.textContent).toContain('профиль');
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('PrepCycleCard — hybrid', () => {
  it('заменяет только hybrid.bbWeeks; plRef/pl/прочие поля не тронуты; подпись честная', () => {
    const onChange = vi.fn();
    const h = makeHybridProgram();
    const snap = JSON.stringify(h);
    const { container } = render(<PrepCycleCard program={h} onChange={onChange} />);
    expect(container.querySelector('[data-manual-bb-prep]')).toBeTruthy();
    expandCard(container);
    fireEvent.click(buildButton(container));

    const applyBtn = applyButton(container);
    expect(applyBtn.textContent).toContain('Заменить BB-недели гибрида');
    fireEvent.click(applyBtn);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as UserProgram;
    expect(JSON.stringify(h)).toBe(snap);
    expect(next).not.toBe(h);
    expect(next.meta.id).toBe('prep-ui-hybrid');
    expect(next.meta.title).toBe('Prep UI Hybrid');
    expect(next.meta.createdAt).toBe('2026-01-02T00:00:00.000Z');
    expect(next.meta.direction).toBe('hybrid');
    expect(next.meta.level).toBe('intermediate');
    expect(next.meta.weeks).toBe(4);
    expect(next.hybrid!.bbWeeks.length).toBe(4);
    expect(next.hybrid!.bbWeeks[0].sessions.length).toBeGreaterThan(0);
    expect(next.hybrid!.bbWeeks.some((w) => w.sessions.some((s) => s.blocks.length > 0))).toBe(true);
    expect(next.hybrid!.plRef).toEqual({ sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] });
    expect(next.hybrid!.notes).toBe('PL + BB');
    expect(next.hybrid!.workMax).toEqual({ squat: 140, bench: 100, deadlift: 170 });
    expect(next.pl).toEqual(h.pl);
    expect(next.bb).toBeUndefined();

    const status = container.querySelector('[data-manual-bb-prep-status="ok"]') as HTMLElement;
    expect(status.textContent).toContain('ПЛ-дни и plRef не изменены');
  });

  it('embedded-гибрид (plInBbWeeks): предупреждение role=alert, «Собрать» работает, применение disabled, onChange не вызван', () => {
    const onChange = vi.fn();
    const h = makeHybridProgram();
    h.meta.id = 'prep-ui-hybrid-embedded';
    h.hybrid!.plInBbWeeks = true;
    const snap = JSON.stringify(h);
    const { container } = render(<PrepCycleCard program={h} onChange={onChange} />);
    expect(container.querySelector('[data-manual-bb-prep]')).toBeTruthy();
    expandCard(container);

    const alert = container.querySelector('[data-manual-bb-prep-embedded-alert]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('ПЛ-дни внутри BB-недель');
    expect(alert.textContent).toContain('Prep-цикл недоступен');

    fireEvent.click(buildButton(container));
    expect(container.querySelector('[data-manual-bb-prep-result]')).toBeTruthy();

    const applyBtn = applyButton(container);
    expect(applyBtn).toBeTruthy();
    expect(applyBtn.disabled).toBe(true);
    expect(applyBtn.title).toContain('Prep-цикл недоступен');
    fireEvent.click(applyBtn);
    expect(onChange).not.toHaveBeenCalled();
    expect(JSON.stringify(h)).toBe(snap);

    // Подпись не обещает применение с сохранением ПЛ-дней.
    expect(container.textContent).not.toContain('ПЛ-дни и plRef не изменены');
    expect(container.textContent).not.toContain('заменяются только BB-недели');
  });
});

describe('PrepCycleCard — сезон', () => {
  it('без стартов → alert; 2 старта → сводка, выбор цикла и применение выбранного', () => {
    const onChange = vi.fn();
    const bb = makeBBProgram();
    const { container } = render(<PrepCycleCard program={bb} onChange={onChange} />);
    expandCard(container);

    const seasonToggle = container.querySelector('[data-manual-bb-prep-season-toggle]') as HTMLButtonElement;
    fireEvent.click(seasonToggle);
    expect(seasonToggle.getAttribute('aria-pressed')).toBe('true');
    expect(buildButton(container).textContent).toContain('Собрать сезон');

    fireEvent.click(buildButton(container));
    expect(screen.getByRole('alert').textContent).toContain('соревнование');
    expect(onChange).not.toHaveBeenCalled();

    addSeasonComp(container, 'Весна', '2027-03-01', 'B');
    addSeasonComp(container, 'Лето', '2027-04-05', 'A');
    expect(container.querySelector('[data-manual-bb-prep-comps]')!.textContent).toContain('Весна');
    expect(container.querySelector('[data-manual-bb-prep-comps]')!.textContent).toContain('Лето');

    fireEvent.click(buildButton(container));

    const seasonEl = container.querySelector('[data-manual-bb-prep-season]') as HTMLElement;
    expect(seasonEl).toBeTruthy();
    expect(seasonEl.textContent).toContain('Весна');
    expect(seasonEl.textContent).toContain('Лето');
    expect(seasonEl.textContent).toContain('7 нед');
    expect(seasonEl.textContent).toContain('5 нед');

    const cycleBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-manual-bb-prep-season-cycle]'));
    expect(cycleBtns.length).toBe(2);
    expect(cycleBtns[0].getAttribute('aria-pressed')).toBe('true');
    expect(applyButton(container).textContent).toContain('7 нед');

    // выбираем второй (близкий) старт → 5-недельный цикл
    fireEvent.click(cycleBtns[1]);
    expect(cycleBtns[1].getAttribute('aria-pressed')).toBe('true');
    expect(cycleBtns[0].getAttribute('aria-pressed')).toBe('false');
    expect(applyButton(container).textContent).toContain('5 нед');

    fireEvent.click(applyButton(container));
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as UserProgram;
    expect(next.meta.id).toBe(bb.meta.id);
    expect(next.meta.direction).toBe('bb');
    expect(next.meta.weeks).toBe(5);
    expect(next.bb!.weeks.length).toBe(5);
    expect(next.bb!.weeks.every((w) => w.sessions.length > 0)).toBe(true);
    expect(storeMock).not.toHaveBeenCalled();
  });
});

describe('PrepCycleCard — доступность и 390px', () => {
  it('все кнопки/инпуты ≥44px, нет select/checkbox, нет фиксированных широких стилей', () => {
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));
    // открываем сезон и добавляем старт, чтобы в DOM были и его контролы
    fireEvent.click(container.querySelector('[data-manual-bb-prep-season-toggle]') as HTMLButtonElement);
    // после переключения режима результат скрыт; добавляем старт для контролов списка
    addSeasonComp(container, 'Старт', '2027-03-01', 'A');

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.length).toBeGreaterThan(10);
    for (const btn of buttons) {
      const minH = Number.parseFloat(btn.style.minHeight || '0');
      expect(minH, `кнопка без 44px: ${btn.textContent || btn.getAttribute('aria-label')}`).toBeGreaterThanOrEqual(44);
    }
    const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input'));
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      const minH = Number.parseFloat(input.style.minHeight || '0');
      expect(minH, `инпут без 44px: ${input.getAttribute('aria-label') || input.type}`).toBeGreaterThanOrEqual(44);
    }

    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('input[type="radio"]')).toBeNull();

    // 390px: нет числовых width/height/minWidth > 360 в инлайн-стилях
    const styled = Array.from(container.querySelectorAll<HTMLElement>('[style]'));
    for (const el of styled) {
      for (const prop of ['width', 'minWidth'] as const) {
        const raw = el.style[prop];
        if (/^\d+(\.\d+)?px$/.test(raw)) {
          expect(Number.parseFloat(raw), `${prop} слишком широкий: ${raw}`).toBeLessThanOrEqual(360);
        }
      }
    }
    const card = container.querySelector('[data-manual-bb-prep]') as HTMLElement;
    expect(card.style.overflowWrap).toBe('anywhere');
    expect(Number.parseFloat(card.style.minWidth || '0')).toBe(0);
    expect(card.style.boxSizing).toBe('border-box');
  });
});
