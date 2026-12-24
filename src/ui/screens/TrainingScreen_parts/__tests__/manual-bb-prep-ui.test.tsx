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
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PrepCycleCard } from '../PrepCycleCard';
import { createBlank } from '../../../../engines/user-program/program-store';
import { storeContestPrepPlan } from '../../../../engines/bb/bb-contest-prep-sync';
import { printHtmlApk, saveTextFileApk } from '../../../../core/apk-share';
import { getPosingCheckins, posingPlanForCategory } from '../../../../engines/bb/bb-prep-cycle.engine';
import { runBBTask } from '../../../../engines/bb/bb-build-worker-handler';
import { __resetBBWorkerClient } from '../../../../engines/bb/bb-build-async';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

vi.mock('../../../../engines/bb/bb-contest-prep-sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/bb/bb-contest-prep-sync')>();
  return {
    ...actual,
    storeContestPrepPlan: vi.fn(() => true),
  };
});

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    printHtmlApk: vi.fn(async () => 'saved'),
    saveTextFileApk: vi.fn(async () => 'saved'),
  };
});

const storeMock = vi.mocked(storeContestPrepPlan);
const printMock = vi.mocked(printHtmlApk);
const saveTextMock = vi.mocked(saveTextFileApk);

const POSING_KEY = 'he_prep_posing_v1';
const WEEK_KEY = 'he_prep_week_checkins_v1';
const VARIANTS_KEY = 'he_manual_prep_variants_v1';
const WEIGHT_KEY = 'he_weight_log';
const SLEEP_KEY = 'he_sleep_diary';

function todayIsoForUi(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function clearPrepStorage(): void {
  localStorage.removeItem(POSING_KEY);
  localStorage.removeItem(WEEK_KEY);
  localStorage.removeItem(VARIANTS_KEY);
  localStorage.removeItem(WEIGHT_KEY);
  localStorage.removeItem(SLEEP_KEY);
  localStorage.clear();
  sessionStorage.clear();
}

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
  clearPrepStorage();
  storeMock.mockReset();
  storeMock.mockReturnValue(true);
  printMock.mockReset();
  printMock.mockResolvedValue('saved');
  saveTextMock.mockReset();
  saveTextMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  clearPrepStorage();
  vi.restoreAllMocks();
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
    // Embedded-гибриду дельту не обещаем (только честное предупреждение выше).
    expect(container.querySelector('[data-manual-bb-prep-delta]')).toBeNull();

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
    // дельта пересчитана под выбранный цикл сезона
    expect(container.querySelector('[data-manual-bb-prep-delta]')?.textContent).toContain('станет 5 нед');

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

  it('новые контролы (пресеты/варианты/позирование/чек-ины/экспорт) ≥44px, без select/checkbox, 390px без overflow', () => {
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));
    fireEvent.click(container.querySelector('[data-manual-bb-prep-posing-toggle]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[data-manual-bb-prep-week-toggle]') as HTMLButtonElement);

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.length).toBeGreaterThan(20);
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

    const styled = Array.from(container.querySelectorAll<HTMLElement>('[style]'));
    for (const el of styled) {
      for (const prop of ['width', 'minWidth'] as const) {
        const raw = el.style[prop];
        if (/^\d+(\.\d+)?px$/.test(raw)) {
          expect(Number.parseFloat(raw), `${prop} слишком широкий: ${raw}`).toBeLessThanOrEqual(360);
        }
      }
    }
  });
});

function setPrepWeeks(container: HTMLElement, weeks: number): void {
  const input = container.querySelector('[data-manual-bb-prep-weeks]') as HTMLInputElement;
  expect(input).toBeTruthy();
  fireEvent.change(input, { target: { value: String(weeks) } });
}

function openBlock(container: HTMLElement, selector: string): HTMLButtonElement {
  const toggle = container.querySelector(selector) as HTMLButtonElement;
  expect(toggle).toBeTruthy();
  fireEvent.click(toggle);
  return toggle;
}

describe('PrepCycleCard — позирование и чек-ины', () => {
  it('свёрнута; на mount/build не пишет; пустой/битый ввод → alert; сохранение обновляет статистику и список', () => {
    const bb = makeBBProgram();
    const { container } = render(<PrepCycleCard program={bb} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));
    expect(localStorage.getItem(POSING_KEY)).toBeNull();

    const toggle = container.querySelector('[data-manual-bb-prep-posing-toggle]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(Number.parseFloat(toggle.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const prof = posingPlanForCategory('mens_physique');
    const section = container.querySelector('[data-manual-bb-prep-posing]') as HTMLElement;
    expect(section.textContent).toContain(prof.poses[0]);
    expect(section.textContent).toContain(String(prof.minutesPerDay));

    const save = container.querySelector('[data-manual-bb-prep-posing-save]') as HTMLButtonElement;
    expect(Number.parseFloat(save.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    // пустой ввод → alert без записи
    fireEvent.click(save);
    let st = container.querySelector('[data-manual-bb-prep-posing-status="error"]') as HTMLElement;
    expect(st).toBeTruthy();
    expect(st.getAttribute('role')).toBe('alert');
    expect(st.textContent).toContain('от 1 до 360');
    expect(localStorage.getItem(POSING_KEY)).toBeNull();

    // некорректный текст → alert без записи
    const minInput = container.querySelector('[data-manual-bb-prep-posing-minutes]') as HTMLInputElement;
    fireEvent.change(minInput, { target: { value: 'abc' } });
    fireEvent.click(save);
    expect(container.querySelector('[data-manual-bb-prep-posing-status="error"]')!.textContent).toContain(
      'от 1 до 360',
    );
    expect(localStorage.getItem(POSING_KEY)).toBeNull();

    // валидно → запись + статистика + список
    fireEvent.change(minInput, { target: { value: '25' } });
    fireEvent.change(container.querySelector('[data-manual-bb-prep-posing-note]') as HTMLInputElement, {
      target: { value: 'Передняя стойка' },
    });
    fireEvent.click(save);
    st = container.querySelector('[data-manual-bb-prep-posing-status="ok"]') as HTMLElement;
    expect(st).toBeTruthy();
    expect(st.getAttribute('role')).toBe('status');
    expect(st.textContent).toContain('25');
    const raw = JSON.parse(localStorage.getItem(POSING_KEY) || '[]');
    expect(raw).toHaveLength(1);
    expect(raw[0].minutes).toBe(25);
    expect(raw[0].note).toBe('Передняя стойка');
    expect(raw[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(getPosingCheckins()).toHaveLength(1);
    expect(container.querySelector('[data-manual-bb-prep-posing-stats]')!.textContent).toContain('25');
    expect(container.querySelector('[data-manual-bb-prep-posing-stats]')!.textContent).toContain('1 дн');
    expect(container.querySelector('[data-manual-bb-prep-posing-list]')!.textContent).toContain('25 мин');
    expect(container.querySelector('[data-manual-bb-prep-posing-list]')!.textContent).toContain('Передняя стойка');
  });

  it('ошибка storage (setItem бросает) → role=alert, состояние не притворяется сохранённым', () => {
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));
    fireEvent.click(container.querySelector('[data-manual-bb-prep-posing-toggle]') as HTMLButtonElement);
    fireEvent.change(container.querySelector('[data-manual-bb-prep-posing-minutes]') as HTMLInputElement, {
      target: { value: '20' },
    });
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(container.querySelector('[data-manual-bb-prep-posing-save]') as HTMLButtonElement);
    } finally {
      spy.mockRestore();
    }
    const err = container.querySelector('[data-manual-bb-prep-posing-status="error"]') as HTMLElement;
    expect(err).toBeTruthy();
    expect(err.getAttribute('role')).toBe('alert');
    expect(err.textContent).toContain('хранилище');
    expect(localStorage.getItem(POSING_KEY)).toBeNull();
    expect(getPosingCheckins()).toHaveLength(0);
    expect(container.querySelector('[data-manual-bb-prep-posing-stats]')!.textContent).toContain('0 дн');
  });
});

describe('PrepCycleCard — недельные чек-ины', () => {
  it('свёрнуты; на mount/build не пишут; пустой ввод → alert; выбор недели, сохранение, список/сводка, upsert', () => {
    const bb = makeBBProgram();
    const { container } = render(<PrepCycleCard program={bb} onChange={vi.fn()} />);
    expandCard(container);
    setPrepWeeks(container, 10);
    fireEvent.click(buildButton(container));
    expect(localStorage.getItem(WEEK_KEY)).toBeNull();

    const toggle = container.querySelector('[data-manual-bb-prep-week-toggle]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(Number.parseFloat(toggle.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    fireEvent.click(toggle);

    const chips = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-manual-bb-prep-week-chip]'));
    expect(chips.length).toBe(7); // 10 нед − тапер 2 − пик 1
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    for (const chip of chips) {
      expect(Number.parseFloat(chip.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    const save = container.querySelector('[data-manual-bb-prep-week-save]') as HTMLButtonElement;
    expect(Number.parseFloat(save.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    // пустой ввод при пустых дневниках → alert без записи
    fireEvent.click(save);
    let st = container.querySelector('[data-manual-bb-prep-week-status="error"]') as HTMLElement;
    expect(st).toBeTruthy();
    expect(st.getAttribute('role')).toBe('alert');
    expect(st.textContent).toContain('хотя бы один показатель');
    expect(localStorage.getItem(WEEK_KEY)).toBeNull();

    // выбор недели 3
    fireEvent.click(chips[2]);
    expect(chips[2].getAttribute('aria-pressed')).toBe('true');
    expect(chips[0].getAttribute('aria-pressed')).toBe('false');
    fireEvent.change(container.querySelector('[data-manual-bb-prep-week-weight]') as HTMLInputElement, {
      target: { value: '79,5' },
    });
    fireEvent.change(container.querySelector('[data-manual-bb-prep-week-sleep]') as HTMLInputElement, {
      target: { value: '7.5' },
    });
    fireEvent.change(container.querySelector('[data-manual-bb-prep-week-steps]') as HTMLInputElement, {
      target: { value: '8500' },
    });
    fireEvent.change(container.querySelector('[data-manual-bb-prep-week-note]') as HTMLInputElement, {
      target: { value: 'всё ок' },
    });
    fireEvent.click(save);
    st = container.querySelector('[data-manual-bb-prep-week-status="ok"]') as HTMLElement;
    expect(st).toBeTruthy();
    expect(st.getAttribute('role')).toBe('status');
    expect(st.textContent).toContain('недели 3');

    const stored = JSON.parse(localStorage.getItem(WEEK_KEY) || '{}');
    const list = stored['prep-ui-bb'] as any[];
    expect(list).toHaveLength(1);
    expect(list[0].week).toBe(3);
    expect(list[0].weightAvg).toBe(79.5);
    expect(list[0].sleepAvg).toBe(7.5);
    expect(list[0].stepsAvg).toBe(8500);
    expect(list[0].note).toBe('всё ок');
    expect(list[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(container.querySelector('[data-manual-bb-prep-week-list]')!.textContent).toContain('Нед 3');
    expect(container.querySelector('[data-manual-bb-prep-week-list]')!.textContent).toContain('79.5');
    expect(container.querySelector('[data-manual-bb-prep-week-summary]')!.textContent).toContain('79.5 кг');

    // upsert той же недели: заменяет, а не дублирует
    fireEvent.change(container.querySelector('[data-manual-bb-prep-week-weight]') as HTMLInputElement, {
      target: { value: '78.2' },
    });
    fireEvent.click(save);
    const list2 = JSON.parse(localStorage.getItem(WEEK_KEY) || '{}')['prep-ui-bb'];
    expect(list2).toHaveLength(1);
    expect(list2[0].weightAvg).toBe(78.2);
  });

  it('дневники веса/сна: avgWeight7d/avgSleep7d в сводке и fallback пустых полей; ошибка storage → alert', () => {
    const today = todayIsoForUi();
    localStorage.setItem(
      WEIGHT_KEY,
      JSON.stringify([
        { date: today, weight: 81.2 },
        { date: today, weight: 80.8 },
      ]),
    );
    localStorage.setItem(SLEEP_KEY, JSON.stringify([{ date: today, hours: 7.4 }]));

    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));
    fireEvent.click(container.querySelector('[data-manual-bb-prep-week-toggle]') as HTMLButtonElement);

    const summary = container.querySelector('[data-manual-bb-prep-week-summary]') as HTMLElement;
    expect(summary.textContent).toContain('81 кг');
    expect(summary.textContent).toContain('7.4 ч');

    // пустые вес/сон → fallback средних за 7 дней из дневников
    fireEvent.change(container.querySelector('[data-manual-bb-prep-week-steps]') as HTMLInputElement, {
      target: { value: '9000' },
    });
    fireEvent.click(container.querySelector('[data-manual-bb-prep-week-save]') as HTMLButtonElement);
    const stored = JSON.parse(localStorage.getItem(WEEK_KEY) || '{}');
    const entry = stored['prep-ui-bb'][0];
    expect(entry.weightAvg).toBe(81);
    expect(entry.sleepAvg).toBe(7.4);
    expect(entry.stepsAvg).toBe(9000);

    // ошибка записи: savePrepWeekCheckin глотает quota → карточка проверяет persist и честно ругается
    fireEvent.change(container.querySelector('[data-manual-bb-prep-week-steps]') as HTMLInputElement, {
      target: { value: '9100' },
    });
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(container.querySelector('[data-manual-bb-prep-week-save]') as HTMLButtonElement);
    } finally {
      spy.mockRestore();
    }
    const err = container.querySelector('[data-manual-bb-prep-week-status="error"]') as HTMLElement;
    expect(err).toBeTruthy();
    expect(err.getAttribute('role')).toBe('alert');
    expect(err.textContent).toContain('хранилище');
    // в хранилище остался предыдущий успешный чек-ин
    expect(JSON.parse(localStorage.getItem(WEEK_KEY) || '{}')['prep-ui-bb'][0].stepsAvg).toBe(9000);
  });

  it('редактирование существующей недели сохраняет дату и расширенные поля; новая неделя — с текущей датой', () => {
    localStorage.setItem(
      WEEK_KEY,
      JSON.stringify({
        'prep-ui-bb': [
          {
            week: 3,
            date: '2027-02-01',
            weightAvg: 82.5,
            sleepAvg: 6.5,
            waistCm: 80,
            sessionsDone: 4,
            psyche: 4,
            cycle: 'regular',
            advice: 'on_track',
            note: 'исходная заметка',
          },
        ],
      }),
    );
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    setPrepWeeks(container, 10);
    fireEvent.click(buildButton(container));
    fireEvent.click(container.querySelector('[data-manual-bb-prep-week-toggle]') as HTMLButtonElement);

    const dateInput = () => container.querySelector('[data-manual-bb-prep-week-date]') as HTMLInputElement;
    const weightInput = () => container.querySelector('[data-manual-bb-prep-week-weight]') as HTMLInputElement;
    const sleepInput = () => container.querySelector('[data-manual-bb-prep-week-sleep]') as HTMLInputElement;
    const stepsInput = () => container.querySelector('[data-manual-bb-prep-week-steps]') as HTMLInputElement;
    const noteInput = () => container.querySelector('[data-manual-bb-prep-week-note]') as HTMLInputElement;
    const saveBtn = () => container.querySelector('[data-manual-bb-prep-week-save]') as HTMLButtonElement;
    const storedList = () => JSON.parse(localStorage.getItem(WEEK_KEY) || '{}')['prep-ui-bb'] as any[];

    // выбираем существующую неделю 3: дата и поля подставляются из записи
    fireEvent.click(container.querySelector('[data-manual-bb-prep-week-chip="3"]') as HTMLButtonElement);
    expect(dateInput().value).toBe('2027-02-01');
    expect(weightInput().value).toBe('82.5');
    expect(sleepInput().value).toBe('6.5');
    expect(noteInput().value).toBe('исходная заметка');

    fireEvent.change(weightInput(), { target: { value: '79.5' } });
    fireEvent.change(sleepInput(), { target: { value: '7.5' } });
    fireEvent.click(saveBtn());

    let list = storedList();
    expect(list).toHaveLength(1);
    let entry = list[0];
    expect(entry.week).toBe(3);
    expect(entry.date).toBe('2027-02-01');
    expect(entry.weightAvg).toBe(79.5);
    expect(entry.sleepAvg).toBe(7.5);
    expect(entry.waistCm).toBe(80);
    expect(entry.sessionsDone).toBe(4);
    expect(entry.psyche).toBe(4);
    expect(entry.cycle).toBe('regular');
    expect(entry.advice).toBe('on_track');
    expect(entry.note).toBe('исходная заметка');
    const ok = container.querySelector('[data-manual-bb-prep-week-status="ok"]') as HTMLElement;
    expect(ok.textContent).toContain('2027-02-01');

    // очистка поля формы затирает поле в записи (а не оставляет старое значение)
    fireEvent.click(container.querySelector('[data-manual-bb-prep-week-chip="3"]') as HTMLButtonElement);
    expect(sleepInput().value).toBe('7.5');
    fireEvent.change(sleepInput(), { target: { value: '' } });
    fireEvent.click(saveBtn());
    list = storedList();
    expect(list).toHaveLength(1);
    entry = list[0];
    expect(entry.date).toBe('2027-02-01');
    expect(entry.weightAvg).toBe(79.5);
    expect(entry.sleepAvg).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(entry, 'sleepAvg')).toBe(false);
    expect(entry.waistCm).toBe(80);
    expect(entry.sessionsDone).toBe(4);

    // новая неделя без записи → текущая дата и введённые поля
    fireEvent.click(container.querySelector('[data-manual-bb-prep-week-chip="1"]') as HTMLButtonElement);
    expect(dateInput().value).toBe(todayIsoForUi());
    fireEvent.change(weightInput(), { target: { value: '80.5' } });
    fireEvent.change(stepsInput(), { target: { value: '9000' } });
    fireEvent.change(noteInput(), { target: { value: 'новая' } });
    fireEvent.click(saveBtn());
    list = storedList();
    expect(list).toHaveLength(2);
    const week1 = list.find((c) => c.week === 1);
    const week3 = list.find((c) => c.week === 3);
    expect(week1).toBeTruthy();
    expect(week3).toBeTruthy();
    expect(week1.date).toBe(todayIsoForUi());
    expect(week1.weightAvg).toBe(80.5);
    expect(week1.stepsAvg).toBe(9000);
    expect(week1.note).toBe('новая');
    expect(week3.date).toBe('2027-02-01');
    expect(week3.waistCm).toBe(80);
    expect(week3.sessionsDone).toBe(4);
  });
});

describe('PrepCycleCard — экспорт и печать', () => {
  it('3 кнопки 44px; печать/ICS/JSON → apk-share с валидными артефактами; failed → честный alert', async () => {
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));

    const printBtn = container.querySelector('[data-manual-bb-prep-print]') as HTMLButtonElement;
    const icsBtn = container.querySelector('[data-manual-bb-prep-ics]') as HTMLButtonElement;
    const jsonBtn = container.querySelector('[data-manual-bb-prep-json]') as HTMLButtonElement;
    for (const btn of [printBtn, icsBtn, jsonBtn]) {
      expect(btn).toBeTruthy();
      expect(Number.parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(printBtn.textContent).toContain('Печать Prep-сводки');

    fireEvent.click(printBtn);
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const [html, htmlName] = printMock.mock.calls[0];
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Prep-цикл');
    expect(html).toContain('Men&#39;s Physique');
    expect(htmlName).toMatch(/^manual-prep-\d{4}-\d{2}-\d{2}\.html$/);
    await waitFor(() => expect(container.querySelector('[data-manual-bb-prep-export-status="ok"]')).toBeTruthy());

    // failed → alert
    printMock.mockResolvedValueOnce('failed');
    fireEvent.click(printBtn);
    await waitFor(() => {
      const alert = container.querySelector('[data-manual-bb-prep-export-status="error"]') as HTMLElement;
      expect(alert).toBeTruthy();
      expect(alert.getAttribute('role')).toBe('alert');
      expect(alert.textContent).toContain('Не удалось');
    });

    // ICS
    fireEvent.click(icsBtn);
    await waitFor(() => expect(saveTextMock).toHaveBeenCalledTimes(1));
    const [icsName, icsText, icsMime] = saveTextMock.mock.calls[0];
    expect(icsName).toMatch(/^manual-prep-\d{4}-\d{2}-\d{2}\.ics$/);
    expect(icsMime).toBe('text/calendar;charset=utf-8');
    expect(icsText).toContain('BEGIN:VCALENDAR');
    expect(icsText).toContain('SUMMARY:🎬 День шоу');
    expect(icsText.replace(/\r\n/g, '')).not.toContain('\n');
    await waitFor(() => expect(container.querySelector('[data-manual-bb-prep-export-status="ok"]')).toBeTruthy());

    // JSON
    fireEvent.click(jsonBtn);
    await waitFor(() => expect(saveTextMock).toHaveBeenCalledTimes(2));
    const [jsonName, jsonText, jsonMime] = saveTextMock.mock.calls[1];
    expect(jsonName).toMatch(/^manual-prep-\d{4}-\d{2}-\d{2}\.json$/);
    expect(jsonMime).toBe('application/json;charset=utf-8');
    const parsed = JSON.parse(jsonText);
    expect(parsed.kind).toBe('manual-prep-plan');
    expect(parsed.version).toBe(1);
    expect(parsed.programId).toBe('prep-ui-bb');
    expect(parsed.result.config.category).toBe('mens_physique');
    expect(parsed.result.summary.totalWeeks).toBe(4);
    expect(parsed.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await waitFor(() => expect(container.querySelector('[data-manual-bb-prep-export-status="ok"]')).toBeTruthy());

    // failed сохранение → alert
    saveTextMock.mockResolvedValueOnce('failed');
    fireEvent.click(jsonBtn);
    await waitFor(() => {
      const alert = container.querySelector('[data-manual-bb-prep-export-status="error"]') as HTMLElement;
      expect(alert).toBeTruthy();
      expect(alert.textContent).toContain('Не удалось');
    });

    // исключение моста (try/catch) → честный alert, без падения карточки
    printMock.mockRejectedValueOnce(new Error('bridge boom'));
    fireEvent.click(printBtn);
    await waitFor(() => {
      const alert = container.querySelector('[data-manual-bb-prep-export-status="error"]') as HTMLElement;
      expect(alert).toBeTruthy();
      expect(alert.getAttribute('role')).toBe('alert');
      expect(alert.textContent).toContain('bridge boom');
    });
  });

  it('сезон: JSON/ICS экспортируют выбранный цикл (seasonLabel и дата выбранного старта)', async () => {
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(container.querySelector('[data-manual-bb-prep-season-toggle]') as HTMLButtonElement);
    addSeasonComp(container, 'Весна', '2027-03-01', 'B');
    addSeasonComp(container, 'Лето', '2027-04-05', 'A');
    fireEvent.click(buildButton(container));
    const cycleBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-manual-bb-prep-season-cycle]'));
    expect(cycleBtns.length).toBe(2);
    fireEvent.click(cycleBtns[1]);

    fireEvent.click(container.querySelector('[data-manual-bb-prep-json]') as HTMLButtonElement);
    await waitFor(() => expect(saveTextMock).toHaveBeenCalledTimes(1));
    const parsed = JSON.parse(saveTextMock.mock.calls[0][1]);
    expect(parsed.seasonLabel).toContain('Лето');
    expect(parsed.result.prepPlan.showDate).toBe('2027-04-05');
    expect(parsed.result.summary.showDate).toBe('2027-04-05');

    fireEvent.click(container.querySelector('[data-manual-bb-prep-ics]') as HTMLButtonElement);
    await waitFor(() => expect(saveTextMock).toHaveBeenCalledTimes(2));
    const icsText = saveTextMock.mock.calls[1][1];
    expect(icsText).toContain('DTSTART;VALUE=DATE:20270405');
    expect(icsText).toContain('BEGIN:VEVENT');
  });
});

describe('PrepCycleCard — варианты Prep-плана', () => {
  it('на mount не пишет; пустое имя → alert; сохранить/загрузить/удалить; загрузка сбрасывает превью', () => {
    const bb = makeBBProgram();
    const { container } = render(<PrepCycleCard program={bb} onChange={vi.fn()} />);
    expandCard(container);
    expect(localStorage.getItem(VARIANTS_KEY)).toBeNull();

    const nameInput = container.querySelector('[data-manual-bb-prep-variant-name]') as HTMLInputElement;
    const saveBtn = container.querySelector('[data-manual-bb-prep-variant-save]') as HTMLButtonElement;
    expect(Number.parseFloat(nameInput.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(saveBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    // пустое имя → alert, нет записи
    fireEvent.click(saveBtn);
    let st = container.querySelector('[data-manual-bb-prep-variant-status="error"]') as HTMLElement;
    expect(st).toBeTruthy();
    expect(st.getAttribute('role')).toBe('alert');
    expect(st.textContent).toContain('имя');
    expect(localStorage.getItem(VARIANTS_KEY)).toBeNull();

    // заполняем форму: недели 9, дата, сезон + старт
    setPrepWeeks(container, 9);
    fireEvent.change(container.querySelector('[data-manual-bb-prep-show-date]') as HTMLInputElement, {
      target: { value: '2027-06-01' },
    });
    fireEvent.click(container.querySelector('[data-manual-bb-prep-season-toggle]') as HTMLButtonElement);
    addSeasonComp(container, 'Весна', '2027-06-01', 'A');
    fireEvent.change(nameInput, { target: { value: 'Мой вариант' } });
    fireEvent.click(saveBtn);
    st = container.querySelector('[data-manual-bb-prep-variant-status="ok"]') as HTMLElement;
    expect(st).toBeTruthy();
    expect(st.getAttribute('role')).toBe('status');
    expect(st.textContent).toContain('Мой вариант');

    const stored = JSON.parse(localStorage.getItem(VARIANTS_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toBe('Мой вариант');
    expect(stored[0].form.weeks).toBe(9);
    expect(stored[0].form.showDate).toBe('2027-06-01');
    expect(stored[0].form.seasonMode).toBe(true);
    expect(stored[0].competitions).toHaveLength(1);
    expect(stored[0].competitions[0].name).toBe('Весна');

    const listEl = container.querySelector('[data-manual-bb-prep-variants-list]') as HTMLElement;
    expect(listEl.textContent).toContain('Мой вариант');
    const loadSelector = `[data-manual-bb-prep-variant-load="${stored[0].id}"]`;
    const delSelector = `[data-manual-bb-prep-variant-delete="${stored[0].id}"]`;
    const loadBtn = container.querySelector(loadSelector) as HTMLButtonElement;
    const delBtn = container.querySelector(delSelector) as HTMLButtonElement;
    expect(Number.parseFloat(loadBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(delBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    // собираем сезонное превью, меняем форму и загружаем вариант
    fireEvent.click(buildButton(container));
    expect(container.querySelector('[data-manual-bb-prep-result]')).toBeTruthy();
    setPrepWeeks(container, 5);
    fireEvent.click(container.querySelector(loadSelector) as HTMLButtonElement);

    expect(container.querySelector('[data-manual-bb-prep-result]')).toBeNull();
    expect((container.querySelector('[data-manual-bb-prep-weeks]') as HTMLInputElement).value).toBe('9');
    expect((container.querySelector('[data-manual-bb-prep-show-date]') as HTMLInputElement).value).toBe('2027-06-01');
    expect(
      (container.querySelector('[data-manual-bb-prep-season-toggle]') as HTMLButtonElement).getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(container.querySelector('[data-manual-bb-prep-comps]')!.textContent).toContain('Весна');
    st = container.querySelector('[data-manual-bb-prep-variant-status="ok"]') as HTMLElement;
    expect(st.textContent).toContain('загружен');

    // удаление
    fireEvent.click(container.querySelector(delSelector) as HTMLButtonElement);
    expect(JSON.parse(localStorage.getItem(VARIANTS_KEY) || '[]')).toEqual([]);
    expect(container.querySelector('[data-manual-bb-prep-variants-list]')).toBeNull();
    st = container.querySelector('[data-manual-bb-prep-variant-status="ok"]') as HTMLElement;
    expect(st.textContent).toContain('удалён');
  });

  it('загрузка варианта с comp_1 после ремоунта: новые старты уникальны, удаление убирает ровно один', () => {
    const r1 = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(r1.container);
    fireEvent.click(r1.container.querySelector('[data-manual-bb-prep-season-toggle]') as HTMLButtonElement);
    addSeasonComp(r1.container, 'Весна', '2027-03-01', 'A');
    fireEvent.change(r1.container.querySelector('[data-manual-bb-prep-variant-name]') as HTMLInputElement, {
      target: { value: 'С comp_1' },
    });
    fireEvent.click(r1.container.querySelector('[data-manual-bb-prep-variant-save]') as HTMLButtonElement);
    const saved1 = JSON.parse(localStorage.getItem(VARIANTS_KEY) || '[]');
    expect(saved1).toHaveLength(1);
    expect(saved1[0].competitions).toHaveLength(1);
    expect(saved1[0].competitions[0].id).toBe('comp_1');
    r1.unmount();

    // новый маунт: compSeqRef снова 0; загружаем вариант с comp_1 и добавляем ещё старт
    const r2 = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(r2.container);
    fireEvent.click(
      r2.container.querySelector(`[data-manual-bb-prep-variant-load="${saved1[0].id}"]`) as HTMLButtonElement,
    );
    const removeRows = () =>
      Array.from(
        r2.container.querySelectorAll<HTMLButtonElement>(
          '[data-manual-bb-prep-comps] button[aria-label^="Удалить старт"]',
        ),
      );
    expect(removeRows().length).toBe(1);
    addSeasonComp(r2.container, 'Лето', '2027-07-01', 'B');
    expect(removeRows().length).toBe(2);
    const compsText = () => r2.container.querySelector('[data-manual-bb-prep-comps]')!.textContent || '';
    expect(compsText()).toContain('Весна');
    expect(compsText()).toContain('Лето');

    // сохраняем вариант заново → id стартов уникальны (comp_1 и comp_2, а не два comp_1)
    fireEvent.change(r2.container.querySelector('[data-manual-bb-prep-variant-name]') as HTMLInputElement, {
      target: { value: 'После ремоунта' },
    });
    fireEvent.click(r2.container.querySelector('[data-manual-bb-prep-variant-save]') as HTMLButtonElement);
    const saved2 = JSON.parse(localStorage.getItem(VARIANTS_KEY) || '[]');
    const latest = saved2[saved2.length - 1];
    const ids = (latest.competitions as Array<{ id: string }>).map((c) => c.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(ids).toEqual(['comp_1', 'comp_2']);

    // удаление одного старта убирает ровно один (раньше removeComp('comp_1') удалял оба дубля)
    fireEvent.click(r2.container.querySelector('button[aria-label="Удалить старт Весна"]') as HTMLButtonElement);
    expect(removeRows().length).toBe(1);
    expect(compsText()).not.toContain('Весна');
    expect(compsText()).toContain('Лето');
  });

  it('лимит 5: шестой вариант вытесняет самый старый; кнопки списка 44px', () => {
    localStorage.setItem(
      VARIANTS_KEY,
      JSON.stringify(
        Array.from({ length: 5 }, (_, i) => ({
          id: `v${i}`,
          name: `Старый ${i}`,
          createdAt: '2026-01-01T00:00:00.000Z',
          form: { weeks: 8 },
          competitions: [],
        })),
      ),
    );
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    expect(container.querySelectorAll('[data-manual-bb-prep-variant-load]').length).toBe(5);
    const nameInput = container.querySelector('[data-manual-bb-prep-variant-name]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Шестой' } });
    fireEvent.click(container.querySelector('[data-manual-bb-prep-variant-save]') as HTMLButtonElement);
    const stored = JSON.parse(localStorage.getItem(VARIANTS_KEY) || '[]');
    expect(stored).toHaveLength(5);
    expect(stored.map((v: any) => v.name)).toEqual(['Старый 1', 'Старый 2', 'Старый 3', 'Старый 4', 'Шестой']);
    expect(container.querySelector('[data-manual-bb-prep-variant-status="ok"]')!.textContent).toContain('вытеснен');
    expect(container.querySelectorAll('[data-manual-bb-prep-variant-load]').length).toBe(5);
  });

  it('битый JSON вариантов не ломает карточку; ошибка записи → alert, хранилище не подменяется', () => {
    localStorage.setItem(VARIANTS_KEY, '{broken');
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    expect(container.querySelector('[data-manual-bb-prep-variants-list]')).toBeNull();
    fireEvent.change(container.querySelector('[data-manual-bb-prep-variant-name]') as HTMLInputElement, {
      target: { value: 'Вариант' },
    });
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(container.querySelector('[data-manual-bb-prep-variant-save]') as HTMLButtonElement);
    } finally {
      spy.mockRestore();
    }
    const st = container.querySelector('[data-manual-bb-prep-variant-status="error"]') as HTMLElement;
    expect(st).toBeTruthy();
    expect(st.getAttribute('role')).toBe('alert');
    expect(st.textContent).toContain('хранилище');
    expect(localStorage.getItem(VARIANTS_KEY)).toBe('{broken');
  });
});

describe('PrepCycleCard — пресеты формы', () => {
  it('чипы 44px; пресеты заполняют валидную форму и собираются; введённая дата сохраняется, пустая → будущая', () => {
    const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
    expandCard(container);
    for (const id of ['classic12', 'mens_physique10', 'bikini8']) {
      const btn = container.querySelector(`[data-manual-bb-prep-preset="${id}"]`) as HTMLButtonElement;
      expect(btn).toBeTruthy();
      expect(Number.parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    const dateInput = () => container.querySelector('[data-manual-bb-prep-show-date]') as HTMLInputElement;
    const weeksInput = () => container.querySelector('[data-manual-bb-prep-weeks]') as HTMLInputElement;
    const taperInput = () => container.querySelector('[data-manual-bb-prep-taper]') as HTMLInputElement;

    // введённая дата сохраняется
    fireEvent.change(dateInput(), { target: { value: '2027-06-15' } });
    fireEvent.click(container.querySelector('[data-manual-bb-prep-preset="classic12"]') as HTMLButtonElement);
    expect(dateInput().value).toBe('2027-06-15');
    expect(weeksInput().value).toBe('12');
    expect(taperInput().value).toBe('3');
    fireEvent.click(buildButton(container));
    expect(container.querySelector('[data-manual-bb-prep-result]')?.textContent).toContain('Classic Physique');

    // переключение на bikini8 — форма женская, превью сброшено, сборка ok
    fireEvent.click(container.querySelector('[data-manual-bb-prep-preset="bikini8"]') as HTMLButtonElement);
    expect(container.querySelector('[data-manual-bb-prep-result]')).toBeNull();
    expect(weeksInput().value).toBe('8');
    expect(taperInput().value).toBe('2');
    expect(dateInput().value).toBe('2027-06-15');
    const femaleBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Женский',
    )!;
    expect(femaleBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(buildButton(container));
    expect(container.querySelector('[data-manual-bb-prep-result]')?.textContent).toContain('Bikini');

    // пустая дата → пресет ставит будущую с запасом
    fireEvent.change(dateInput(), { target: { value: '' } });
    fireEvent.click(container.querySelector('[data-manual-bb-prep-preset="mens_physique10"]') as HTMLButtonElement);
    const future = dateInput().value;
    expect(future).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(future > todayIsoForUi()).toBe(true);
    expect(weeksInput().value).toBe('10');
    fireEvent.click(buildButton(container));
    expect(container.querySelector('[data-manual-bb-prep-result]')).toBeTruthy();
  });
});

describe('PrepCycleCard — дельта применения', () => {
  it('BB: дельта появляется до применения, счётчики соответствуют программе/результату, вход не мутирован', () => {
    const bb = makeBBProgram();
    const snap = JSON.stringify(bb);
    const { container } = render(<PrepCycleCard program={bb} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));
    const deltaEl = container.querySelector('[data-manual-bb-prep-delta]') as HTMLElement;
    expect(deltaEl).toBeTruthy();
    const text = deltaEl.textContent || '';
    expect(text).toContain('Было 4 нед → станет 4 нед');
    const m = text.match(/сессии (\d+)→(\d+) · упражнения (\d+)→(\d+) · подходы (\d+)→(\d+)/);
    expect(m).toBeTruthy();
    // makeBBProgram: 4 нед × 1 сессия × 1 блок × 1 сет
    expect(Number(m![1])).toBe(4);
    expect(Number(m![2])).toBeGreaterThan(0);
    expect(Number(m![3])).toBe(4);
    expect(Number(m![4])).toBeGreaterThan(4);
    expect(Number(m![5])).toBe(4);
    expect(Number(m![6])).toBeGreaterThan(4);
    expect(text).toContain('фазы:');
    expect(text).toContain('Taper');
    expect(text).toContain('Show day');
    const apply = applyButton(container);
    expect(deltaEl.compareDocumentPosition(apply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(JSON.stringify(bb)).toBe(snap);
  });

  it('hybrid: дельта подписана как BB-недели гибрида; счётчики считают только bbWeeks', () => {
    const h = makeHybridProgram();
    const snap = JSON.stringify(h);
    const { container } = render(<PrepCycleCard program={h} onChange={vi.fn()} />);
    expandCard(container);
    fireEvent.click(buildButton(container));
    const deltaEl = container.querySelector('[data-manual-bb-prep-delta]') as HTMLElement;
    expect(deltaEl).toBeTruthy();
    const text = deltaEl.textContent || '';
    expect(text).toContain('BB-недели гибрида');
    expect(text).toContain('Было 4 нед → станет 4 нед');
    expect(text).toMatch(/сессии 4→\d+/);
    expect(JSON.stringify(h)).toBe(snap);
  });
});

describe('PrepCycleCard — async-сборка через Worker', () => {
  it('с Worker: сборка уходит в воркер (kind=prep-cycle), результат приходит асинхронно', async () => {
    const hadWorker = 'Worker' in globalThis;
    const origWorker = (globalThis as any).Worker;
    const workers: any[] = [];
    class FakeWorker {
      onmessage: ((e: any) => void) | null = null;
      onerror: ((e: any) => void) | null = null;
      onmessageerror: ((e: any) => void) | null = null;
      sent: any[] = [];
      constructor(_url: URL, _opts?: any) {
        workers.push(this);
      }
      postMessage(msg: any) {
        this.sent.push(msg);
        if (msg.kind === 'warmup') return;
        const res = runBBTask(msg, { storage: msg.storage });
        setTimeout(() => this.onmessage?.({ data: { id: msg.id, ...res } }), 0);
      }
      terminate() {}
    }
    (globalThis as any).Worker = FakeWorker;
    __resetBBWorkerClient();
    try {
      const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
      expandCard(container);
      fireEvent.click(buildButton(container));
      await waitFor(() => expect(container.querySelector('[data-manual-bb-prep-result]')).toBeTruthy());
      expect(workers.length).toBeGreaterThan(0);
      expect(workers[0].sent.some((m: { kind?: string }) => m.kind === 'prep-cycle')).toBe(true);
      expect(container.querySelector('[data-manual-bb-prep-status="ok"]')).toBeTruthy();
      expect(localStorage.getItem(POSING_KEY)).toBeNull();
      expect(localStorage.getItem(WEEK_KEY)).toBeNull();
      expect(localStorage.getItem(VARIANTS_KEY)).toBeNull();
    } finally {
      __resetBBWorkerClient();
      if (hadWorker) (globalThis as any).Worker = origWorker;
      else delete (globalThis as any).Worker;
    }
  });

  it('Worker не создаётся (конструктор бросает) → fallback на синхронную сборку, результат тот же', async () => {
    const hadWorker = 'Worker' in globalThis;
    const origWorker = (globalThis as any).Worker;
    class BadWorker {
      constructor() {
        throw new Error('no worker');
      }
    }
    (globalThis as any).Worker = BadWorker;
    __resetBBWorkerClient();
    try {
      const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
      expandCard(container);
      fireEvent.click(buildButton(container));
      await waitFor(() => expect(container.querySelector('[data-manual-bb-prep-result]')).toBeTruthy());
      expect(container.querySelector('[data-manual-bb-prep-status="ok"]')).toBeTruthy();
    } finally {
      __resetBBWorkerClient();
      if (hadWorker) (globalThis as any).Worker = origWorker;
      else delete (globalThis as any).Worker;
    }
  });

  function setupDeferredWorker() {
    const hadWorker = 'Worker' in globalThis;
    const origWorker = (globalThis as any).Worker;
    const workers: any[] = [];
    class DeferredWorker {
      onmessage: ((e: any) => void) | null = null;
      onerror: ((e: any) => void) | null = null;
      onmessageerror: ((e: any) => void) | null = null;
      sent: any[] = [];
      constructor() {
        workers.push(this);
      }
      postMessage(msg: any) {
        this.sent.push(msg);
      }
      terminate() {}
    }
    (globalThis as any).Worker = DeferredWorker;
    __resetBBWorkerClient();
    const prepTasks = () => (workers[0]?.sent.filter((m: any) => m.kind === 'prep-cycle') ?? []) as any[];
    const resolveTask = async (msg: any) => {
      const res = runBBTask(msg, { storage: msg.storage });
      await act(async () => {
        workers[0]?.onmessage?.({ data: { id: msg.id, ...res } });
        await new Promise((r) => setTimeout(r, 0));
      });
    };
    const restore = () => {
      __resetBBWorkerClient();
      if (hadWorker) (globalThis as any).Worker = origWorker;
      else delete (globalThis as any).Worker;
    };
    return { workers, prepTasks, resolveTask, restore };
  }

  it('двойной клик во время pending не запускает вторую сборку (busy), результат один', async () => {
    const h = setupDeferredWorker();
    try {
      const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
      expandCard(container);
      fireEvent.click(buildButton(container));
      expect(buildButton(container).disabled).toBe(true);
      expect(buildButton(container).textContent).toContain('Собираю');
      expect(container.querySelector('[data-manual-bb-prep-status="busy"]')).toBeTruthy();
      const sent = h.prepTasks();
      expect(sent.length).toBe(1);
      expect(h.workers.length).toBe(1);

      // повторные клики во время pending (включая прямое событие на кнопке) не запускают новую сборку
      fireEvent.click(buildButton(container));
      buildButton(container).dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(h.prepTasks().length).toBe(1);

      await h.resolveTask(sent[0]);
      expect(container.querySelectorAll('[data-manual-bb-prep-result]').length).toBe(1);
      expect(h.prepTasks().length).toBe(1);
      expect(container.querySelector('[data-manual-bb-prep-status="ok"]')).toBeTruthy();
      expect(buildButton(container).disabled).toBe(false);
      expect(buildButton(container).textContent).toContain('Собрать Prep-цикл');
    } finally {
      h.restore();
    }
  });

  it('правка формы во время pending отменяет устаревшую сборку: результат не применяется', async () => {
    const h = setupDeferredWorker();
    try {
      const { container } = render(<PrepCycleCard program={makeBBProgram()} onChange={vi.fn()} />);
      expandCard(container);
      fireEvent.click(buildButton(container));
      const sent = h.prepTasks();
      expect(sent.length).toBe(1);
      expect(buildButton(container).disabled).toBe(true);

      // пока сборка в полёте, пользователь меняет форму (недели 4 → 10)
      setPrepWeeks(container, 10);
      expect(buildButton(container).disabled).toBe(false);

      await h.resolveTask(sent[0]);
      expect(container.querySelector('[data-manual-bb-prep-result]')).toBeNull();
      expect(container.querySelector('[data-manual-bb-prep-status="ok"]')).toBeNull();
      expect(container.querySelector('[data-manual-bb-prep-apply]')).toBeNull();
      expect((container.querySelector('[data-manual-bb-prep-weeks]') as HTMLInputElement).value).toBe('10');
      expect(buildButton(container).disabled).toBe(false);
    } finally {
      h.restore();
    }
  });

  it('смена программы (meta.id) во время pending: устаревший результат не применяется к новой программе', async () => {
    const h = setupDeferredWorker();
    try {
      const programA = makeBBProgram();
      const programB = makeBBProgram();
      programB.meta.id = 'prep-ui-bb-other';
      const { container, rerender } = render(<PrepCycleCard program={programA} onChange={vi.fn()} />);
      expandCard(container);
      fireEvent.click(buildButton(container));
      const sent = h.prepTasks();
      expect(sent.length).toBe(1);

      rerender(<PrepCycleCard program={programB} onChange={vi.fn()} />);
      expect(buildButton(container).disabled).toBe(false);
      await h.resolveTask(sent[0]);
      expect(container.querySelector('[data-manual-bb-prep-result]')).toBeNull();
      expect(container.querySelector('[data-manual-bb-prep-status="ok"]')).toBeNull();
      expect(container.querySelector('[data-manual-bb-prep-errors]')).toBeNull();
      expect(buildButton(container).disabled).toBe(false);

      // новая программа после отмены старой сборки собирается штатно
      fireEvent.click(buildButton(container));
      const sent2 = h.prepTasks();
      expect(sent2.length).toBe(2);
      await h.resolveTask(sent2[1]);
      expect(container.querySelector('[data-manual-bb-prep-result]')).toBeTruthy();
      expect(container.querySelector('[data-manual-bb-prep-status="ok"]')).toBeTruthy();
    } finally {
      h.restore();
    }
  });

  it('размонтирование во время pending: без ошибок/предупреждений React и без применения', async () => {
    const h = setupDeferredWorker();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const onChange = vi.fn();
      const { container, unmount } = render(<PrepCycleCard program={makeBBProgram()} onChange={onChange} />);
      expandCard(container);
      fireEvent.click(buildButton(container));
      const sent = h.prepTasks();
      expect(sent.length).toBe(1);

      unmount();
      await h.resolveTask(sent[0]);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });

      const logged = [...errorSpy.mock.calls, ...warnSpy.mock.calls]
        .flat()
        .map((x) => String(x))
        .join('\n');
      expect(logged).not.toContain('not wrapped in act');
      expect(logged).not.toContain('unmounted');
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
      expect(container.querySelector('[data-manual-bb-prep-result]')).toBeNull();
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
      h.restore();
    }
  });
});
