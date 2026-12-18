/**
 * manual-wave15-pl-editor.test.tsx — волна 15, ручной редактор:
 *  - BBEditor: автоскролл к раскрытой неделе (scrollIntoView block:'nearest'),
 *    копия дня в другую неделю закрывает режим «все недели» и открывает целевую;
 *  - PLEditor: слабые точки добавляются в expandedWeek/выбранный день (а не всегда
 *    в Н1/Д1), дедуп по имени и честное сообщение при отсутствии недели/дня;
 *  - PLEditor: клонирование упражнения (копия после оригинала, лимит 10/день);
 *  - PLEditor: перестановка упражнений ↑/↓ и дней ↑/↓ (расписание пересобирается);
 *  - PLEditor: быстрое добавление упражнений из каталога в выбранный день
 *    (чип группы + поиск, порция 48 + «Показать ещё»);
 *  - тач-цель удаления упражнения ≥44×44.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BBEditor, PLEditor, plLiftForCatalogExercise } from '../ProgramEditorComponents';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { quickAddExercisesForGroup } from '../manual-quick-groups';
import { diagnoseWeakPoint } from '../../../../engines/lms/weakpoint-pl';
import type {
  BBProgramBody,
  PLDay,
  PLExercise,
  PLProgramBody,
  PLWeek,
  UserWeek,
} from '../../../../engines/user-program/user-program.types';

type ScrollCall = { el: Element; arg: unknown };
const scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
let scrollCalls: ScrollCall[] = [];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  scrollCalls = [];
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: function (this: Element, arg?: unknown) {
      scrollCalls.push({ el: this, arg });
    },
  });
});

afterEach(() => {
  if (scrollIntoViewDescriptor) {
    Object.defineProperty(Element.prototype, 'scrollIntoView', scrollIntoViewDescriptor);
  } else {
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  }
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

/* ─── BBEditor фикстуры и харнесс ─── */

function makeBBBody(weeksCount = 3): BBProgramBody {
  const base = createBlank('bb').bb!;
  const weeks: UserWeek[] = Array.from({ length: weeksCount }, (_, i) => ({
    week: i + 1,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `s-w${i + 1}`,
        name: `День Н${i + 1}`,
        focus: 'chest',
        dayOfWeek: 0,
        blocks: [
          {
            id: `b-w${i + 1}`,
            type: 'compound' as const,
            exerciseName: 'Жим лёжа',
            muscle: 'chest',
            role: 'primary' as const,
            sets: [{ reps: 8, rir: 2, weight: 60, restSec: 120 }],
          },
        ],
      },
    ],
  }));
  return { ...base, weeks };
}

function BBHarness({ initial }: { initial: BBProgramBody }) {
  const [body, setBody] = useState(initial);
  return <BBEditor body={body} level="intermediate" onChange={setBody} />;
}

const weekExpanded = (card: HTMLElement) =>
  card.querySelector('.editor-week-toggle')?.getAttribute('aria-expanded') ?? null;

describe('BBEditor: автоскролл к раскрытой неделе и копия дня в неделю', () => {
  it('клик по табу/кнопке перехода скроллит карточку выбранной недели; на маунте scrollIntoView не вызывается', () => {
    const { container } = render(<BBHarness initial={makeBBBody(3)} />);
    const cards = Array.from(container.querySelectorAll<HTMLElement>('.editor-week-card'));
    expect(cards).toHaveLength(3);
    // Маунт не скроллит: иначе конфликт со скроллом наверх при открытии шага «Недели».
    expect(scrollCalls).toHaveLength(0);

    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));

    expect(weekExpanded(cards[1])).toBe('true');
    expect(weekExpanded(cards[0])).toBe('false');
    const last = scrollCalls.at(-1);
    expect(last, 'scrollIntoView не вызван после выбора недели').toBeTruthy();
    expect(last!.el).toBe(cards[1]);
    expect(last!.arg).toEqual({ block: 'nearest' });

    // Кнопка перехода «Открыть первую» тоже скроллит к целевой карточке.
    const before = scrollCalls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Открыть первую' }));
    expect(scrollCalls.length).toBeGreaterThan(before);
    expect(scrollCalls.at(-1)!.el).toBe(cards[0]);
  });

  it('копия дня в другую неделю закрывает «все недели» и открывает целевую неделю', () => {
    const { container } = render(<BBHarness initial={makeBBBody(2)} />);
    expect(scrollCalls).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Развернуть все' }));
    expect(screen.getByRole('button', { name: 'Свернуть все' })).toBeInTheDocument();
    let cards = Array.from(container.querySelectorAll<HTMLElement>('.editor-week-card'));
    expect(cards.every((c) => weekExpanded(c) === 'true')).toBe(true);
    // В режиме «все недели» автоскролл не срабатывает (все карточки и так видны).
    expect(scrollCalls).toHaveLength(0);

    // В режиме «все недели» кнопка копии есть в каждой неделе — берём первую (Н1).
    fireEvent.click(screen.getAllByLabelText('Копировать тренировку 1 в другую неделю')[0]);
    fireEvent.click(screen.getByLabelText('Копировать тренировку 1 в неделю Н2'));

    // Режим «все недели» снят: кнопка снова «Развернуть все».
    expect(screen.getByRole('button', { name: 'Развернуть все' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Свернуть все' })).toBeNull();

    cards = Array.from(container.querySelectorAll<HTMLElement>('.editor-week-card'));
    expect(weekExpanded(cards[1])).toBe('true');
    expect(weekExpanded(cards[0])).toBe('false');
    // Копия реально добавилась в целевую неделю (2 дня) и не попала в исходную.
    expect(cards[1].querySelectorAll('.editor-session-card')).toHaveLength(2);
    expect(cards[0].querySelectorAll('.editor-session-card')).toHaveLength(0);

    const last = scrollCalls.at(-1);
    expect(last, 'scrollIntoView не вызван для целевой недели').toBeTruthy();
    expect(last!.el).toBe(cards[1]);
    expect(last!.arg).toEqual({ block: 'nearest' });
  });
});

/* ─── PLEditor фикстуры и харнесс ─── */

function plExercise(
  name: string,
  lift: PLExercise['lift'] = 'squat',
  muscle = 'legs',
  sets: PLExercise['sets'] = [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
): PLExercise {
  return { name, lift, muscle, sets };
}

function plWeek(week: number, days: PLDay[]): PLWeek {
  return { week, phase: 'accumulation', deload: false, days };
}

function plBody(weeks: PLWeek[]): PLProgramBody {
  return {
    direction: 'pl',
    sourceCycleId: null,
    schedule: weeks.flatMap((w) => w.days.map((d, di) => ({ sessionIdx: di, dayOfWeek: d.dayOfWeek ?? di * 2 }))),
    weakPoints: [],
    notes: '',
    workMax: { squat: 140, bench: 100, dead: 180 },
    customWeeks: weeks,
  };
}

function PlHarness({ initial, onBody }: { initial: PLProgramBody; onBody?: (b: PLProgramBody) => void }) {
  const [body, setBody] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <PLEditor
        body={body}
        onChange={(next) => {
          onBody?.(next);
          setBody(next);
        }}
      />
    </ConfirmDialogProvider>
  );
}

const expandWeek = (n: number) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`Неделя ${n}`) }));
};

describe('PLEditor: слабые точки → выбранная неделя и выбранный день', () => {
  it('expandedWeek=1 + выбранный день: добавление в weeks[1].days[1], а не в weeks[0].days[0]; дедуп по имени', () => {
    const body = plBody([
      plWeek(1, [
        {
          name: 'Тяжёлый',
          dayOfWeek: 0,
          exercises: [plExercise('Приседания со штангой', 'squat', 'legs')],
        },
      ]),
      plWeek(2, [
        { name: 'День 1', dayOfWeek: 0, exercises: [plExercise('Жим лёжа', 'bench', 'chest')] },
        { name: 'Лёгкий', dayOfWeek: 2, exercises: [] },
      ]),
    ]);
    const onBody = vi.fn();
    render(<PlHarness initial={body} onBody={onBody} />);

    expandWeek(2);
    // Выбираем второй день недели 2 в блоке «Слабые точки».
    fireEvent.click(screen.getByLabelText('День для слабых точек: День 2 · Лёгкий'));

    const diag = diagnoseWeakPoint('bench', 'off_chest');
    const expected = diag.assistance.slice(0, 2);
    expect(expected.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText(diag.label).closest('button') as HTMLButtonElement);

    const next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    const w1 = next.customWeeks![0].days[0].exercises;
    const w2d0 = next.customWeeks![1].days[0].exercises;
    const w2d1 = next.customWeeks![1].days[1].exercises;
    // Неделя 1 и день 1 недели 2 не тронуты.
    expect(w1.map((e) => e.name)).toEqual(['Приседания со штангой']);
    expect(w2d0.map((e) => e.name)).toEqual(['Жим лёжа']);
    // Ассистенты легли в выбранный день выбранной недели.
    expect(w2d1.map((e) => e.name)).toEqual(expected);
    expect(w2d1.every((e) => e.lift === 'accessory' && e.muscle === 'chest')).toBe(true);
    expect(w2d1[0].sets[0]).toEqual({ pct: diag.intensityPct, reps: 6, sets: 3, rir: 2 });

    // Повторный клик: упражнения уже есть в этом дне — по имени не дублируем.
    const callsBefore = onBody.mock.calls.length;
    fireEvent.click(screen.getByText(diag.label).closest('button') as HTMLButtonElement);
    expect(onBody.mock.calls.length).toBe(callsBefore);
    expect(screen.getByText(/уже есть/)).toBeInTheDocument();
  });

  it('нет недель/дней — честное сообщение, а не молчание', () => {
    const onBody = vi.fn();
    render(<PlHarness initial={plBody([])} onBody={onBody} />);
    const diag = diagnoseWeakPoint('squat', 'bottom');
    fireEvent.click(screen.getByText(diag.label).closest('button') as HTMLButtonElement);
    expect(onBody).not.toHaveBeenCalled();
    expect(screen.getByText(/Сначала добавьте неделю/)).toBeInTheDocument();
  });
});

describe('PLEditor: клонирование упражнения и лимит 10/день', () => {
  it('копия вставляется сразу после оригинала, подходы и характеристики совпадают', () => {
    const sets = [
      { pct: 0.75, reps: 5, sets: 3, rir: 2 },
      { pct: 0.85, reps: 3, sets: 1, rir: 1 },
    ];
    const body = plBody([
      plWeek(1, [
        {
          name: 'День 1',
          dayOfWeek: 0,
          exercises: [
            plExercise('Приседания со штангой', 'squat', 'legs', sets),
            plExercise('Жим лёжа', 'bench', 'chest'),
          ],
        },
      ]),
    ]);
    const onBody = vi.fn();
    render(<PlHarness initial={body} onBody={onBody} />);
    expandWeek(1);

    fireEvent.click(screen.getAllByLabelText('Клонировать упражнение')[0]);

    const next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    const list = next.customWeeks![0].days[0].exercises;
    expect(list).toHaveLength(3);
    expect(list.map((e) => e.name)).toEqual(['Приседания со штангой', 'Приседания со штангой', 'Жим лёжа']);
    expect(list[1].lift).toBe('squat');
    expect(list[1].muscle).toBe('legs');
    expect(list[1].sets).toEqual(list[0].sets);
    // Сеты копии — новые объекты, а не общие ссылки с оригиналом.
    expect(list[1].sets[0]).not.toBe(list[0].sets[0]);
  });

  it('лимит 10 упражнений в дне соблюдается: 9 → 10, дальше кнопка клонирования disabled', () => {
    const exercises = Array.from({ length: 9 }, (_, i) => plExercise(`Тест ${i + 1}`, 'accessory', 'back'));
    const body = plBody([plWeek(1, [{ name: 'День 1', dayOfWeek: 0, exercises }])]);
    const onBody = vi.fn();
    render(<PlHarness initial={body} onBody={onBody} />);
    expandWeek(1);

    const cloneButtons = screen.getAllByLabelText('Клонировать упражнение') as HTMLButtonElement[];
    expect(cloneButtons).toHaveLength(9);
    expect(cloneButtons.every((b) => !b.disabled)).toBe(true);

    fireEvent.click(cloneButtons[0]);
    const next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    const list = next.customWeeks![0].days[0].exercises;
    expect(list).toHaveLength(10);
    expect(list[0].name).toBe('Тест 1');
    expect(list[1].name).toBe('Тест 1');

    // На лимите 10 кнопки клонирования заблокированы и новых вызовов нет.
    const after = screen.getAllByLabelText('Клонировать упражнение') as HTMLButtonElement[];
    expect(after.every((b) => b.disabled)).toBe(true);
    const calls = onBody.mock.calls.length;
    fireEvent.click(after[0]);
    expect(onBody.mock.calls.length).toBe(calls);
  });
});

describe('PLEditor: перестановка упражнений и дней ↑/↓', () => {
  it('упражнение перемещается выше/ниже, кнопки на краях disabled', () => {
    const body = plBody([
      plWeek(1, [
        {
          name: 'День 1',
          dayOfWeek: 0,
          exercises: [
            plExercise('Приседания со штангой', 'squat', 'legs'),
            plExercise('Жим лёжа', 'bench', 'chest'),
            plExercise('Становая тяга', 'deadlift', 'back'),
          ],
        },
      ]),
    ]);
    const onBody = vi.fn();
    render(<PlHarness initial={body} onBody={onBody} />);
    expandWeek(1);

    expect((screen.getByLabelText('Переместить упражнение 1 выше') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Переместить упражнение 3 ниже') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByLabelText('Переместить упражнение 1 ниже'));
    let list = (onBody.mock.calls.at(-1)?.[0] as PLProgramBody).customWeeks![0].days[0].exercises;
    expect(list.map((e) => e.name)).toEqual(['Жим лёжа', 'Приседания со штангой', 'Становая тяга']);

    fireEvent.click(screen.getByLabelText('Переместить упражнение 3 выше'));
    list = (onBody.mock.calls.at(-1)?.[0] as PLProgramBody).customWeeks![0].days[0].exercises;
    expect(list.map((e) => e.name)).toEqual(['Жим лёжа', 'Становая тяга', 'Приседания со штангой']);
  });

  it('день перемещается выше/ниже, плоское расписание пересобирается', () => {
    const body = plBody([
      plWeek(1, [
        { name: 'День A', dayOfWeek: 0, exercises: [plExercise('Приседания со штангой')] },
        { name: 'День B', dayOfWeek: 2, exercises: [plExercise('Жим лёжа', 'bench', 'chest')] },
      ]),
      plWeek(2, [{ name: 'День C', dayOfWeek: 0, exercises: [] }]),
    ]);
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={body} onBody={onBody} />);
    expandWeek(1);

    expect((screen.getByLabelText('Переместить день 1 выше') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Переместить день 2 ниже') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByLabelText('Переместить день 1 ниже'));
    const next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days.map((d) => d.name)).toEqual(['День B', 'День A']);
    // buildPlSchedule зависит от порядка дней и dayOfWeek — расписание обновилось.
    expect(next.schedule.map((s) => s.dayOfWeek)).toEqual([2, 0, 0]);
    const cards = container.querySelectorAll('.editor-session-card');
    expect((cards[0].querySelector('input') as HTMLInputElement).value).toBe('День B');
    expect((cards[1].querySelector('input') as HTMLInputElement).value).toBe('День A');
  });
});

describe('PLEditor: быстрое добавление упражнений из каталога', () => {
  it('чип «Грудь» + выбранный день → упражнение из каталога в конце выбранного дня; порция 48 и «Показать ещё»', () => {
    const body = plBody([
      plWeek(1, [
        { name: 'День A', dayOfWeek: 0, exercises: [] },
        { name: 'День B', dayOfWeek: 2, exercises: [] },
      ]),
      plWeek(2, [{ name: 'День C', dayOfWeek: 0, exercises: [] }]),
    ]);
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={body} onBody={onBody} />);
    expandWeek(1);

    // Выбираем второй день недели 1.
    fireEvent.click(screen.getByLabelText('День для быстрого добавления: День 2 · День B'));
    fireEvent.click(screen.getByLabelText('Быстрое добавление ПЛ: Грудь'));

    const chestPool = quickAddExercisesForGroup('chest', null);
    // «Грудь» в FULL-каталоге заведомо больше порции 48 — пагинация проверяется безусловно.
    expect(chestPool.length).toBeGreaterThan(48);
    const list = container.querySelector('[data-pl-quick-list="chest"]') as HTMLElement | null;
    expect(list, 'список быстрого добавления не открылся').toBeTruthy();
    let items = Array.from(list!.querySelectorAll<HTMLButtonElement>('[data-quick-ex]'));
    expect(items).toHaveLength(48);
    const moreBtn = list!.querySelector<HTMLButtonElement>('[data-pl-quick-more="1"]');
    expect(moreBtn, 'нет кнопки «Показать ещё» при пуле > 48').toBeTruthy();
    expect(moreBtn!.textContent).toContain(String(chestPool.length - 48));
    fireEvent.click(moreBtn!);
    items = Array.from(list!.querySelectorAll<HTMLButtonElement>('[data-quick-ex]'));
    expect(items).toHaveLength(Math.min(96, chestPool.length));

    const first = items[0];
    const addedName = (first.querySelector('span')?.textContent ?? '').replace(/^\+\s*/, '');
    expect(addedName.length).toBeGreaterThan(0);
    fireEvent.click(first);

    let next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    let d0 = next.customWeeks![0].days[0].exercises;
    let d1 = next.customWeeks![0].days[1].exercises;
    expect(d0).toHaveLength(0);
    expect(d1).toHaveLength(1);
    expect(d1[0].name).toBe(addedName);
    const catRow = chestPool.find((r) => r.name === addedName);
    expect(catRow, 'имя не из каталога группы «Грудь»').toBeTruthy();
    expect(d1[0].muscle).toBe(catRow!.group);
    expect(d1[0].lift).toBe(plLiftForCatalogExercise({ name: catRow!.name, group: catRow!.group ?? '' }));
    expect(d1[0].sets).toEqual([{ pct: 0.7, reps: 5, sets: 3, rir: 2 }]);
    // Другие недели не тронуты.
    expect(next.customWeeks![1].days[0].exercises).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain(addedName);

    // Поиск без группы ищет по всему каталогу и добавляет в тот же выбранный день.
    fireEvent.click(screen.getByLabelText('Быстрое добавление ПЛ: Грудь')); // снять группу
    const search = screen.getByLabelText('Поиск упражнения для быстрого добавления') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'жим' } });
    const searchList = container.querySelector('[data-pl-quick-list="search"]') as HTMLElement | null;
    expect(searchList, 'результаты поиска не появились').toBeTruthy();
    const searchItem = searchList!.querySelector<HTMLButtonElement>('[data-quick-ex]');
    expect(searchItem).toBeTruthy();
    const searchName = (searchItem!.querySelector('span')?.textContent ?? '').replace(/^\+\s*/, '');
    expect(searchName.toLowerCase()).toContain('жим');
    fireEvent.click(searchItem!);

    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    d0 = next.customWeeks![0].days[0].exercises;
    d1 = next.customWeeks![0].days[1].exercises;
    expect(d0).toHaveLength(0);
    expect(d1).toHaveLength(2);
    expect(d1[1].name).toBe(searchName);
  });
});

describe('PLEditor: тач-цель удаления упражнения', () => {
  it('кнопка «Удалить упражнение 1» — 44×44 (minWidth/minHeight/width/height)', () => {
    const body = plBody([
      plWeek(1, [
        {
          name: 'День 1',
          dayOfWeek: 0,
          exercises: [plExercise('Приседания со штангой', 'squat', 'legs')],
        },
      ]),
    ]);
    render(<PlHarness initial={body} />);
    expandWeek(1);
    const del = screen.getByLabelText('Удалить упражнение 1') as HTMLButtonElement;
    expect(del.style.minHeight).toBe('44px');
    expect(del.style.minWidth).toBe('44px');
    expect(del.style.height).toBe('44px');
    expect(del.style.width).toBe('44px');
  });
});

describe('PLEditor: лимит 10 упражнений у «＋ Упражнение»', () => {
  it('день с 10 упражнениями: кнопка disabled, клик не добавляет 11-е, виден честный hint', () => {
    const exercises = Array.from({ length: 10 }, (_, i) => plExercise(`Тест ${i + 1}`, 'accessory', 'back'));
    const body = plBody([plWeek(1, [{ name: 'День 1', dayOfWeek: 0, exercises }])]);
    const onBody = vi.fn();
    render(<PlHarness initial={body} onBody={onBody} />);
    expandWeek(1);

    const addBtn = screen.getByText('Упражнение', { exact: true }).closest('button') as HTMLButtonElement;
    expect(addBtn, 'кнопка «＋ Упражнение» должна остаться в DOM').toBeTruthy();
    expect(addBtn.disabled).toBe(true);
    expect(screen.getByText(/Лимит 10 упражнений в дне/)).toBeInTheDocument();

    const calls = onBody.mock.calls.length;
    fireEvent.click(addBtn);
    expect(onBody.mock.calls.length).toBe(calls);
    expect(screen.getAllByLabelText('Клонировать упражнение')).toHaveLength(10);
  });

  it('9 упражнений → «＋ Упражнение» добавляет 10-е, после чего кнопка блокируется', () => {
    const exercises = Array.from({ length: 9 }, (_, i) => plExercise(`Тест ${i + 1}`, 'accessory', 'back'));
    const body = plBody([plWeek(1, [{ name: 'День 1', dayOfWeek: 0, exercises }])]);
    const onBody = vi.fn();
    render(<PlHarness initial={body} onBody={onBody} />);
    expandWeek(1);

    const addBtn = screen.getByText('Упражнение', { exact: true }).closest('button') as HTMLButtonElement;
    expect(addBtn.disabled).toBe(false);
    fireEvent.click(addBtn);

    const next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises).toHaveLength(10);
    expect(next.customWeeks![0].days[0].exercises[9].name).toBe('');
    const blocked = screen.getByText('Упражнение', { exact: true }).closest('button') as HTMLButtonElement;
    expect(blocked.disabled).toBe(true);
    expect(screen.getByText(/Лимит 10 упражнений в дне/)).toBeInTheDocument();
  });
});

describe('PLEditor: DecimalInput workMax — пустой blur не пишет 0', () => {
  function workMaxInputs(container: HTMLElement): HTMLInputElement[] {
    const heading = Array.from(container.querySelectorAll('div')).find(
      (el) => el.textContent === '🎯 Рабочие максимумы (кг)',
    );
    const card = heading?.parentElement ?? null;
    return Array.from(card?.querySelectorAll<HTMLInputElement>('input[type="number"]') ?? []);
  }

  it('value undefined (workMax: {}): пустой blur и «-5» не вызывают onChange, draft пустой', () => {
    const body = {
      ...plBody([plWeek(1, [{ name: 'День 1', dayOfWeek: 0, exercises: [] }])]),
      workMax: {},
    };
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={body} onBody={onBody} />);
    const inputs = workMaxInputs(container);
    expect(inputs).toHaveLength(3);
    const squat = inputs[0];
    expect(squat.value).toBe('');

    fireEvent.change(squat, { target: { value: '' } });
    fireEvent.blur(squat);
    expect(onBody).not.toHaveBeenCalled();
    expect(squat.value).toBe('');

    fireEvent.change(squat, { target: { value: '-5' } });
    fireEvent.blur(squat);
    expect(onBody).not.toHaveBeenCalled();
    expect(squat.value).toBe('');
  });

  it('value=100: пустой blur возвращает 100 без onChange, «-5» клампится в 0', () => {
    const body = {
      ...plBody([plWeek(1, [{ name: 'День 1', dayOfWeek: 0, exercises: [] }])]),
      workMax: { squat: 100 },
    };
    const onBody = vi.fn();
    const { container } = render(<PlHarness initial={body} onBody={onBody} />);
    const squat = workMaxInputs(container)[0];
    expect(squat.value).toBe('100');

    fireEvent.change(squat, { target: { value: '' } });
    fireEvent.blur(squat);
    expect(onBody).not.toHaveBeenCalled();
    expect(squat.value).toBe('100');

    fireEvent.change(squat, { target: { value: '-5' } });
    fireEvent.blur(squat);
    const next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.workMax.squat).toBe(0);
    expect(squat.value).toBe('0');
  });
});
