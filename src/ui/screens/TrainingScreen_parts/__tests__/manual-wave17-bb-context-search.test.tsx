/**
 * manual-wave17-bb-context-search.test.tsx — ручной ББ-редактор:
 *  - поиск упражнений по всем неделям (чистая функция + memo-UI над WeekStrip);
 *  - переход из результата поиска: открытие недели, раскрытие блока, скролл/фокус,
 *    Delete удаляет упражнение (blockExpanded=true), повторный переход работает;
 *  - сохранение UI-контекста BlockList (quick-add/выделение/раскрытый блок) при
 *    переключении недель и очистка кэша при структурных изменениях.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BBEditor, BlockList, SessionList } from '../ProgramEditorComponents';
import { searchExercisesAcrossWeeks } from '../program-editor-logic';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import type {
  BBProgramBody,
  UserBlock,
  UserSession,
  UserWeek,
} from '../../../../engines/user-program/user-program.types';

function block(id: string, exerciseName: string, muscle = 'chest', overrides: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName,
    muscle,
    role: 'primary',
    sets: [{ reps: 8, rir: 2, weight: 60 }],
    ...overrides,
  };
}

function session(id: string, name: string, blocks: UserBlock[] = []): UserSession {
  return { id, name, focus: '', dayOfWeek: 0, blocks };
}

function makeBBBody(weeks: UserWeek[]): BBProgramBody {
  const base = createBlank('bb').bb!;
  return { ...base, weeks };
}

function week(weekNumber: number, sessions: UserSession[]): UserWeek {
  return { week: weekNumber, phase: 'accumulation', deload: false, sessions };
}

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
  cleanup();
  if (scrollIntoViewDescriptor) Object.defineProperty(Element.prototype, 'scrollIntoView', scrollIntoViewDescriptor);
  else delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

/* ─── 1. Чистая функция поиска ─── */

describe('searchExercisesAcrossWeeks — чистая функция', () => {
  const weeks: UserWeek[] = [
    week(1, [
      session('s1', 'День A', [
        block('b1', 'Приседания со штангой', 'legs'),
        block('b2', '   '),
        block('b3', 'Жим лёжа', 'chest'),
      ]),
      session('s2', 'День B', [block('b4', 'Присед фронтальный', 'legs')]),
    ]),
    week(2, [session('s3', 'День C', [block('b5', 'Присед с паузой', 'legs')])]),
  ];

  it('регистр/подстрока/ё→е, порядок недель→дней→блоков и поля результата', () => {
    const res = searchExercisesAcrossWeeks(weeks, '  ПРИСЕД ');
    expect(res.total).toBe(3);
    expect(res.hits.map((h) => h.blockId)).toEqual(['b1', 'b4', 'b5']);
    expect(res.hits[0]).toEqual({
      weekIdx: 0,
      week: 1,
      sessionIdx: 0,
      sessionId: 's1',
      sessionName: 'День A',
      blockIdx: 0,
      blockId: 'b1',
      exerciseName: 'Приседания со штангой',
      muscle: 'legs',
    });
    expect(res.hits[1]).toMatchObject({ weekIdx: 0, sessionIdx: 1, sessionId: 's2', blockId: 'b4' });
    expect(res.hits[2]).toMatchObject({ weekIdx: 1, week: 2, sessionIdx: 0, sessionId: 's3', blockId: 'b5' });

    // Нормализация «ё → е» работает в обе стороны.
    expect(searchExercisesAcrossWeeks(weeks, 'лежа').hits.map((h) => h.blockId)).toEqual(['b3']);
    expect(searchExercisesAcrossWeeks(weeks, 'ЛЁЖА').hits.map((h) => h.blockId)).toEqual(['b3']);
  });

  it('пустой/пробельный/односимвольный запрос → пусто', () => {
    for (const q of ['', '   ', 'п', ' п ']) {
      expect(searchExercisesAcrossWeeks(weeks, q)).toEqual({ hits: [], total: 0 });
    }
  });

  it('пропускает пустые имена упражнений и не считает их в total', () => {
    const withEmpty = [...weeks, week(3, [session('s4', 'День D', [block('b6', ''), block('b7', '   ')])])];
    expect(searchExercisesAcrossWeeks(withEmpty, 'присед').total).toBe(3);
    expect(searchExercisesAcrossWeeks(withEmpty, '   ').total).toBe(0);
    expect(searchExercisesAcrossWeeks(withEmpty, 'присед').hits.every((h) => h.exerciseName.trim().length > 0)).toBe(
      true,
    );
  });

  it('лимит по умолчанию 12, total считает все совпадения; limit из opts', () => {
    const many: UserWeek[] = [
      week(1, [
        session(
          'ms1',
          'Д1',
          Array.from({ length: 7 }, (_, i) => block(`m${i}`, `Присед ${i + 1}`, 'legs')),
        ),
      ]),
      week(2, [
        session(
          'ms2',
          'Д2',
          Array.from({ length: 8 }, (_, i) => block(`m${i + 7}`, `Присед ${i + 8}`, 'legs')),
        ),
      ]),
    ];
    const full = searchExercisesAcrossWeeks(many, 'присед');
    expect(full.total).toBe(15);
    expect(full.hits).toHaveLength(12);
    expect(full.hits.map((h) => h.blockId)).toEqual(Array.from({ length: 12 }, (_, i) => `m${i}`));
    expect(full.hits[6]).toMatchObject({ weekIdx: 0, blockIdx: 6 });
    expect(full.hits[7]).toMatchObject({ weekIdx: 1, blockIdx: 0 });
    expect(full.hits[11]).toMatchObject({ weekIdx: 1, blockIdx: 4 });

    const five = searchExercisesAcrossWeeks(many, 'присед', { limit: 5 });
    expect(five.total).toBe(15);
    expect(five.hits).toHaveLength(5);
    expect(five.hits.map((h) => h.blockId)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
  });
});

/* ─── 2. UI поиска и jump ─── */

function searchBody(): BBProgramBody {
  return makeBBBody([
    week(1, [
      session('sea-w1-d1', 'День A', [
        block('blk-w1-1', 'Жим штанги лёжа', 'chest'),
        block('blk-w1-2', 'Тяга верхнего блока', 'back'),
      ]),
      session('sea-w1-d2', 'День B', [block('blk-w1-3', 'Присед со штангой', 'legs')]),
    ]),
    week(2, [
      session('sea-w2-d1', 'День C', [
        block('blk-w2-1', 'Приседания со штангой', 'legs'),
        block('blk-w2-2', 'Жим гантелей сидя', 'shoulders'),
      ]),
    ]),
    week(3, [session('sea-w3-d1', 'День D', [block('blk-w3-1', 'Присед фронтальный', 'legs')])]),
  ]);
}

function BBHarness({ initial, onBody }: { initial: BBProgramBody; onBody?: (next: BBProgramBody) => void }) {
  const [body, setBody] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <BBEditor
        body={body}
        level="intermediate"
        onChange={(next) => {
          onBody?.(next);
          setBody(next);
        }}
      />
    </ConfirmDialogProvider>
  );
}

function weekCards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.editor-week-card'));
}

describe('BBEditor: поиск упражнения по неделям и переход к результату', () => {
  it('ввод запроса показывает статус/результаты; контролы ≥44px; клик открывает неделю 2 и раскрывает блок', async () => {
    const onBody = vi.fn();
    const { container } = render(<BBHarness initial={searchBody()} onBody={onBody} />);
    expect(scrollCalls).toHaveLength(0);

    const input = container.querySelector('[data-week-ex-search]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.tagName).toBe('INPUT');
    expect(input.type).toBe('search');
    expect(input.getAttribute('aria-label')).toBe('Поиск упражнения по неделям');
    expect(input.style.minHeight).toBe('44px');
    expect(input.placeholder).toContain('Поиск упражнения по неделям');

    fireEvent.change(input, { target: { value: 'присед' } });
    const status = container.querySelector('[data-week-ex-status]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('Найдено');
    expect(status.textContent).toContain('3');

    const hits = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-week-ex-hit]'));
    expect(hits).toHaveLength(3);
    expect(hits.every((b) => parseFloat(b.style.minHeight) >= 44)).toBe(true);
    expect(hits.every((b) => parseFloat(b.style.minWidth) >= 44)).toBe(true);
    // Порядок выдачи — по неделям.
    expect(hits.map((b) => /Н(\d)/.exec(b.textContent ?? '')?.[1])).toEqual(['1', '2', '3']);

    const clear = screen.getByLabelText('Очистить поиск') as HTMLButtonElement;
    expect(parseFloat(clear.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(clear.style.minWidth)).toBeGreaterThanOrEqual(44);

    const hitW2 = hits.find((b) => (b.textContent ?? '').includes('Н2 · День C')) as HTMLButtonElement;
    expect(hitW2, 'нет результата из недели 2').toBeTruthy();
    expect(hitW2.textContent).toContain('Приседания со штангой');
    expect(hitW2.textContent).toContain('Ноги');

    fireEvent.click(hitW2);

    // Неделя 2 открыта, неделя 1 свёрнута.
    const cards = weekCards(container);
    expect(cards[1].querySelector('.editor-week-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(cards[0].querySelector('.editor-session-card')).toBeNull();
    expect(container.querySelector('[data-session-id="sea-w2-d1"]')).toBeTruthy();

    // Целевой блок раскрыт.
    const row = container.querySelector('[data-block-id="blk-w2-1"]') as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.classList.contains('is-expanded')).toBe(true);
    expect(row.querySelector('.bb-block-expand')?.getAttribute('aria-expanded')).toBe('true');

    // Скролл к строке (center) и фокус на раскрытом блоке.
    await waitFor(() => {
      expect(scrollCalls.some((c) => c.el === row && (c.arg as { block?: string })?.block === 'center')).toBe(true);
      expect(row.contains(document.activeElement)).toBe(true);
    });
    expect(scrollCalls.some((c) => c.el === row && (c.arg as { inline?: string })?.inline === 'nearest')).toBe(true);

    // Delete удаляет упражнение, а не неделю (blockExpanded=true после jump).
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await screen.findByText(/Удалить "Приседания со штангой"/);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(onBody).toHaveBeenCalled());
    const next = onBody.mock.calls.at(-1)![0] as BBProgramBody;
    expect(next.weeks).toHaveLength(3);
    expect(next.weeks[1].sessions[0].blocks.map((b) => b.id)).toEqual(['blk-w2-2']);
  });

  it('один блок раскрывается повторно после закрытия (новый nonce)', async () => {
    const { container } = render(<BBHarness initial={searchBody()} />);
    const input = container.querySelector('[data-week-ex-search]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'присед' } });
    const hitW2 = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-week-ex-hit]')).find((b) =>
      (b.textContent ?? '').includes('Н2 · День C'),
    ) as HTMLButtonElement;
    expect(hitW2).toBeTruthy();

    fireEvent.click(hitW2);
    let row = container.querySelector('[data-block-id="blk-w2-1"]') as HTMLElement;
    expect(row.classList.contains('is-expanded')).toBe(true);
    await waitFor(() => expect(scrollCalls.some((c) => c.el === row)).toBe(true));

    // Закрываем блок крестиком/кнопкой деталей.
    fireEvent.click(row.querySelector('.bb-block-expand') as HTMLElement);
    expect(row.classList.contains('is-expanded')).toBe(false);

    const before = scrollCalls.filter((c) => c.el === row).length;
    fireEvent.click(hitW2);
    row = container.querySelector('[data-block-id="blk-w2-1"]') as HTMLElement;
    expect(row.classList.contains('is-expanded')).toBe(true);
    await waitFor(() => expect(scrollCalls.filter((c) => c.el === row).length).toBeGreaterThan(before));
  });

  it('короткий/пустой результат и кнопка очистки', () => {
    const { container } = render(<BBHarness initial={searchBody()} />);
    const input = container.querySelector('[data-week-ex-search]') as HTMLInputElement;
    const status = container.querySelector('[data-week-ex-status]') as HTMLElement;

    fireEvent.change(input, { target: { value: 'п' } });
    expect(status.textContent).toContain('Введите минимум 2 символа');
    expect(container.querySelectorAll('[data-week-ex-hit]')).toHaveLength(0);

    fireEvent.change(input, { target: { value: 'нет-такого-упражнения' } });
    expect(status.textContent).toContain('Ничего не найдено');
    expect(container.querySelector('[data-week-ex-hit]')).toBeNull();
    expect(container.querySelector('[data-week-ex-results]')).toBeNull();

    fireEvent.change(input, { target: { value: 'присед' } });
    expect(container.querySelectorAll('[data-week-ex-hit]').length).toBeGreaterThan(0);
    const clear = screen.getByLabelText('Очистить поиск');
    fireEvent.click(clear);
    expect(input.value).toBe('');
    expect(screen.queryByLabelText('Очистить поиск')).toBeNull();
    expect(container.querySelectorAll('[data-week-ex-hit]')).toHaveLength(0);
    expect(container.querySelector('[data-week-ex-status]')?.textContent ?? '').not.toContain('Найдено');
  });

  it('«Показано 12 из 13» при переполнении списка результатов', () => {
    const blocksWeek1a = Array.from({ length: 5 }, (_, i) =>
      block(`many-${i}`, `Присед вариант ${i + 1}`, 'legs', { sets: [] }),
    );
    const blocksWeek1b = Array.from({ length: 5 }, (_, i) =>
      block(`many-${i + 5}`, `Присед вариант ${i + 6}`, 'legs', { sets: [] }),
    );
    const blocksWeek2 = Array.from({ length: 3 }, (_, i) =>
      block(`many-${i + 10}`, `Присед вариант ${i + 11}`, 'legs', { sets: [] }),
    );
    const body = makeBBBody([
      week(1, [session('many-s1', 'Д1', blocksWeek1a), session('many-s2', 'Д2', blocksWeek1b)]),
      week(2, [session('many-s3', 'Д3', blocksWeek2)]),
    ]);
    const { container } = render(<BBHarness initial={body} />);
    const input = container.querySelector('[data-week-ex-search]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'присед' } });
    const status = container.querySelector('[data-week-ex-status]') as HTMLElement;
    expect(status.textContent).toContain('Показано 12 из 13');
    expect(container.querySelectorAll('[data-week-ex-hit]')).toHaveLength(12);
  });

  it('jump: нет такого дня/блока — без падения, запрос очищается', () => {
    const onJumpHandledA = vi.fn();
    const onExpandA = vi.fn();
    render(
      <ConfirmDialogProvider>
        <SessionList
          sessions={[session('j-s1', 'День A', [block('j-b1', 'Жим', 'chest')])]}
          weekTargets={[]}
          onChange={() => undefined}
          onBlockExpandChange={onExpandA}
          jumpRequest={{ sessionId: 'j-s1', blockId: 'no-such-block', nonce: 1 }}
          onJumpHandled={onJumpHandledA}
        />
      </ConfirmDialogProvider>,
    );
    expect(onJumpHandledA).toHaveBeenCalled();
    expect(onExpandA).toHaveBeenCalledWith(false);
    expect(document.querySelector('.bb-block-row.is-expanded')).toBeNull();
    cleanup();

    const onJumpHandledB = vi.fn();
    const onExpandB = vi.fn();
    render(
      <ConfirmDialogProvider>
        <SessionList
          sessions={[session('j-s1', 'День A', [block('j-b1', 'Жим', 'chest')])]}
          weekTargets={[]}
          onChange={() => undefined}
          onBlockExpandChange={onExpandB}
          jumpRequest={{ sessionId: 'no-such-session', blockId: 'j-b1', nonce: 1 }}
          onJumpHandled={onJumpHandledB}
        />
      </ConfirmDialogProvider>,
    );
    expect(onJumpHandledB).toHaveBeenCalled();
    expect(onExpandB).toHaveBeenCalledWith(false);
    expect(document.querySelector('.bb-block-row.is-expanded')).toBeNull();
  });
});

/* ─── 3. Сохранение контекста BlockList при переключении недель ─── */

function contextBody(): BBProgramBody {
  return makeBBBody([
    week(1, [
      session('ctx-s1', 'День A', [
        block('ctx-b1', 'Жим штанги лёжа', 'chest'),
        block('ctx-b2', 'Тяга верхнего блока', 'back'),
      ]),
    ]),
    week(2, [session('ctx-s2', 'День B', [block('ctx-b3', 'Приседания со штангой', 'legs')])]),
  ]);
}

describe('BBEditor: контекст BlockList переживает переключение недель', () => {
  it('quickGroup/quickSearch/selected/expanded восстанавливаются на прежней неделе', () => {
    const { container } = render(<BBHarness initial={contextBody()} />);
    const s1 = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    expect(s1).toBeTruthy();

    // Быстрое добавление: группа + фильтр.
    fireEvent.click(s1.querySelector('[data-quick-group="chest"]') as HTMLElement);
    const list = s1.querySelector('[data-quick-list="chest"]') as HTMLElement;
    expect(list).toBeTruthy();
    const filter = list.parentElement!.querySelector('input') as HTMLInputElement;
    expect(filter).toBeTruthy();
    fireEvent.change(filter, { target: { value: 'жим' } });
    expect(filter.value).toBe('жим');

    // Выделение блока и раскрытие деталей.
    fireEvent.click(within(s1).getByLabelText('Выбрать упражнение 1'));
    expect(within(s1).getByLabelText('Выбрать упражнение 1').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(s1.querySelector('.bb-block-expand') as HTMLElement);
    expect(s1.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    // Неделя 2: контекст недели 1 размонтирован.
    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));
    expect(container.querySelector('[data-session-id="ctx-s1"]')).toBeNull();
    expect(container.querySelector('[data-session-id="ctx-s2"]')).toBeTruthy();
    expect(container.querySelector('.bb-block-row.is-expanded')).toBeNull();

    // Возврат на неделю 1: всё восстановлено.
    fireEvent.click(screen.getByRole('tab', { name: /Н1/ }));
    const back = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    expect(back).toBeTruthy();
    expect(back.querySelector('[data-quick-group="chest"]')?.getAttribute('aria-pressed')).toBe('true');
    const backList = back.querySelector('[data-quick-list="chest"]') as HTMLElement;
    expect(backList).toBeTruthy();
    const backFilter = backList.parentElement!.querySelector('input') as HTMLInputElement;
    expect(backFilter.value).toBe('жим');
    expect(within(back).getByLabelText('Выбрать упражнение 1').getAttribute('aria-pressed')).toBe('true');
    expect(back.querySelector('.bb-block-row.is-expanded')).toBeTruthy();
  });

  it('структурное изменение в другой неделе не стирает кэш нетронутой недели', () => {
    const { container } = render(<BBHarness initial={contextBody()} />);
    const s1 = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    fireEvent.click(s1.querySelector('[data-quick-group="chest"]') as HTMLElement);
    const filter = s1
      .querySelector('[data-quick-list="chest"]')!
      .parentElement!.querySelector('input') as HTMLInputElement;
    fireEvent.change(filter, { target: { value: 'жим' } });
    fireEvent.click(within(s1).getByLabelText('Выбрать упражнение 1'));
    fireEvent.click(s1.querySelector('.bb-block-expand') as HTMLElement);
    expect(s1.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    // Уходим на неделю 2 и структурно меняем её: добавляем день.
    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));
    expect(container.querySelector('[data-session-id="ctx-s2"]')).toBeTruthy();
    fireEvent.click(screen.getByText('Добавить тренировочный день').closest('button') as HTMLButtonElement);

    // Возврат на нетронутую неделю 1: контекст сохранён (точечная чистка по ключам).
    fireEvent.click(screen.getByRole('tab', { name: /Н1/ }));
    const back = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    expect(back).toBeTruthy();
    expect(back.querySelector('[data-quick-group="chest"]')?.getAttribute('aria-pressed')).toBe('true');
    const backList = back.querySelector('[data-quick-list="chest"]') as HTMLElement;
    expect(backList).toBeTruthy();
    expect((backList.parentElement!.querySelector('input') as HTMLInputElement).value).toBe('жим');
    expect(within(back).getByLabelText('Выбрать упражнение 1').getAttribute('aria-pressed')).toBe('true');
    expect(back.querySelector('.bb-block-row.is-expanded')).toBeTruthy();
  });

  it('удаление дня убирает его запись/флаг, но сохраняет контекст соседнего дня', async () => {
    const body = makeBBBody([
      week(1, [
        session('del-a', 'День A', [block('del-a1', 'Жим A', 'chest')]),
        session('del-b', 'День B', [block('del-b1', 'Присед B', 'legs')]),
      ]),
      week(2, [session('del-c', 'День C', [block('del-c1', 'Тяга C', 'back')])]),
    ]);
    const onBody = vi.fn();
    const { container } = render(<BBHarness initial={body} onBody={onBody} />);
    const dayA = container.querySelector('[data-session-id="del-a"]') as HTMLElement;
    const dayB = container.querySelector('[data-session-id="del-b"]') as HTMLElement;
    // Контекст A (без раскрытия) + раскрытый блок в B.
    fireEvent.click(dayA.querySelector('[data-quick-group="chest"]') as HTMLElement);
    fireEvent.click(within(dayA).getByLabelText('Выбрать упражнение 1'));
    fireEvent.click(dayB.querySelector('.bb-block-expand') as HTMLElement);
    expect(dayB.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    // Удаляем день B (кнопка удаления тренировки 2).
    fireEvent.click(within(dayB).getByLabelText('Удалить тренировку 2'));
    await screen.findByText(/Удалить "День B"\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(onBody).toHaveBeenCalled());
    const next = onBody.mock.calls.at(-1)![0] as BBProgramBody;
    expect(next.weeks[0].sessions.map((s) => s.id)).toEqual(['del-a']);

    // Флаг раскрытия удалённого дня снят: Delete (фокус вне строки) — уже удаление недели.
    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await screen.findByText(/Удалить неделю 1\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Удалить неделю 1\?/)).toBeNull());

    // Контекст оставшегося дня A пережил структурную чистку.
    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Н1/ }));
    const backA = container.querySelector('[data-session-id="del-a"]') as HTMLElement;
    expect(backA.querySelector('[data-quick-list="chest"]')).toBeTruthy();
    expect(within(backA).getByLabelText('Выбрать упражнение 1').getAttribute('aria-pressed')).toBe('true');
  });

  it('перестановка дней сохраняет кэш дней (ключи week:id не меняются)', () => {
    const body = makeBBBody([
      week(1, [
        session('ord-s1', 'День A', [block('ord-b1', 'Жим штанги лёжа', 'chest')]),
        session('ord-s2', 'День B', [block('ord-b2', 'Тяга верхнего блока', 'back')]),
      ]),
      week(2, [session('ord-s3', 'День C', [block('ord-b3', 'Приседания со штангой', 'legs')])]),
    ]);
    const { container } = render(<BBHarness initial={body} />);
    let s1 = container.querySelector('[data-session-id="ord-s1"]') as HTMLElement;
    fireEvent.click(s1.querySelector('[data-quick-group="legs"]') as HTMLElement);
    expect(s1.querySelector('[data-quick-list="legs"]')).toBeTruthy();
    fireEvent.click(within(s1).getByLabelText('Выбрать упражнение 1'));

    // Реордер дней (▲/▼) меняет порядок id сессий в weeksShapeSig, но ключи дней те же.
    fireEvent.click(screen.getByLabelText('Вниз тренировка 1'));

    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Н1/ }));
    s1 = container.querySelector('[data-session-id="ord-s1"]') as HTMLElement;
    expect(s1).toBeTruthy();
    expect(s1.querySelector('[data-quick-group="legs"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(s1.querySelector('[data-quick-list="legs"]')).toBeTruthy();
    expect(within(s1).getByLabelText('Выбрать упражнение 1').getAttribute('aria-pressed')).toBe('true');
  });
});

/* ─── 4. Keyed-флаги раскрытых дней и Delete ─── */

function twoDayBody(): BBProgramBody {
  return makeBBBody([
    week(1, [
      session('ab-a', 'День A', [block('ab-a1', 'Жим A1', 'chest'), block('ab-a2', 'Тяга A2', 'back')]),
      session('ab-b', 'День B', [block('ab-b1', 'Жим B1', 'chest'), block('ab-b2', 'Присед B2', 'legs')]),
    ]),
    week(2, [session('ab-c', 'День C', [block('ab-c1', 'Присед C', 'legs')])]),
  ]);
}

describe('BBEditor: keyed-флаги раскрытых дней и Delete', () => {
  it('раскрыт блок в неделе 1 → переход на неделю 2 без раскрытия → Delete удаляет неделю 2', async () => {
    const onBody = vi.fn();
    const { container } = render(<BBHarness initial={contextBody()} onBody={onBody} />);
    const s1 = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    fireEvent.click(s1.querySelector('.bb-block-expand') as HTMLElement);
    expect(s1.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));
    expect(container.querySelector('[data-session-id="ctx-s2"]')).toBeTruthy();
    expect(container.querySelector('.bb-block-row.is-expanded')).toBeNull();
    (document.activeElement as HTMLElement | null)?.blur?.();

    fireEvent.keyDown(document.body, { key: 'Delete' });
    await screen.findByText(/Удалить неделю 2\?/);
    expect(screen.queryByText(/^Удалить "/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(onBody).toHaveBeenCalled());
    const next = onBody.mock.calls.at(-1)![0] as BBProgramBody;
    expect(next.weeks).toHaveLength(1);
    expect(next.weeks[0].week).toBe(1);
  });

  it('изменение блоков в дне B не сбрасывает раскрытие дня A: Delete удаляет упражнение A, не неделю', async () => {
    const onBody = vi.fn();
    const { container } = render(<BBHarness initial={twoDayBody()} onBody={onBody} />);
    const dayA = container.querySelector('[data-session-id="ab-a"]') as HTMLElement;
    const dayB = container.querySelector('[data-session-id="ab-b"]') as HTMLElement;

    // Раскрыли A → закрыли A: ключей нет, Delete снова просит удалить неделю.
    fireEvent.click(dayA.querySelector('.bb-block-expand') as HTMLElement);
    expect(dayA.querySelector('.bb-block-row.is-expanded')).toBeTruthy();
    fireEvent.click(dayA.querySelector('.bb-block-expand') as HTMLElement);
    expect(dayA.querySelector('.bb-block-row.is-expanded')).toBeNull();

    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await screen.findByText(/Удалить неделю 1\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Удалить неделю 1\?/)).toBeNull());
    expect(onBody).not.toHaveBeenCalled();

    // Снова раскрываем блок в A.
    fireEvent.click(dayA.querySelector('.bb-block-expand') as HTMLElement);
    expect(dayA.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    // В B меняется blockIdsKey (перестановка блоков): день A остаётся раскрытым.
    fireEvent.click(within(dayB).getByLabelText('Переместить упражнение 1 ниже'));
    expect(Array.from(dayB.querySelectorAll('.bb-block-row')).map((el) => el.getAttribute('data-block-id'))).toEqual([
      'ab-b2',
      'ab-b1',
    ]);
    expect(dayA.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    // Delete с фокусом вне строки: удаляется упражнение A, не неделя.
    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await screen.findByText(/Удалить "Жим A1"/);
    expect(screen.queryByText(/Удалить неделю/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(onBody).toHaveBeenCalled());
    const next = onBody.mock.calls.at(-1)![0] as BBProgramBody;
    expect(next.weeks).toHaveLength(2);
    expect(next.weeks[0].sessions.find((s) => s.id === 'ab-a')!.blocks.map((b) => b.id)).toEqual(['ab-a2']);
    const callsAfterExerciseDelete = onBody.mock.calls.length;

    // После сброса раскрытия в A Delete снова удаляет неделю (диалог недели, не упражнения).
    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await screen.findByText(/Удалить неделю 1\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Удалить неделю 1\?/)).toBeNull());
    expect(onBody).toHaveBeenCalledTimes(callsAfterExerciseDelete);
  });
});

/* ─── 5. StrictMode-устойчивость восстановленного раскрытия ─── */

describe('StrictMode: восстановленный из кэша раскрытый блок', () => {
  it('BlockList: двойной setup не сбрасывает expandedBlock и не стирает expandedBlockId из кэша', () => {
    const onExpandedKey = vi.fn();
    const onChange = vi.fn();
    const cacheRef = {
      current: new Map<
        string,
        {
          expandedBlockId?: string | null;
          selectedIds?: string[];
          quickGroup?: string | null;
          quickSearch?: string;
          quickLimit?: number;
        }
      >([['1:sm-s1', { expandedBlockId: 'sm-b1' }]]),
    };
    const { container } = render(
      <React.StrictMode>
        <ConfirmDialogProvider>
          <BlockList
            blocks={[block('sm-b1', 'Жим', 'chest'), block('sm-b2', 'Тяга', 'back')]}
            onChange={onChange}
            uiCacheRef={cacheRef as never}
            uiKey="1:sm-s1"
            onExpandedChangeKey={onExpandedKey}
          />
        </ConfirmDialogProvider>
      </React.StrictMode>,
    );
    const row = container.querySelector('[data-block-id="sm-b1"]') as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.classList.contains('is-expanded')).toBe(true);
    expect(row.querySelector('.bb-block-expand')?.getAttribute('aria-expanded')).toBe('true');
    expect(cacheRef.current.get('1:sm-s1')?.expandedBlockId).toBe('sm-b1');
    expect(onExpandedKey.mock.calls.at(-1)).toEqual(['1:sm-s1', true]);
  });

  it('BBEditor: возврат на неделю восстанавливает раскрытый блок и переживает повторный remount', () => {
    const { container } = render(
      <React.StrictMode>
        <BBHarness initial={contextBody()} />
      </React.StrictMode>,
    );
    let s1 = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    fireEvent.click(s1.querySelector('.bb-block-expand') as HTMLElement);
    expect(s1.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Н1/ }));
    s1 = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    expect(s1.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Н2/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Н1/ }));
    s1 = container.querySelector('[data-session-id="ctx-s1"]') as HTMLElement;
    expect(s1.querySelector('.bb-block-row.is-expanded')).toBeTruthy();
  });
});
