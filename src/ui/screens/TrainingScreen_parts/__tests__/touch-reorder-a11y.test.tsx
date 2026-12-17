/**
 * APK/a11y-минимум для touch-ручек ручного редактора (недели и дни).
 *
 * Регрессы, которые держит тест:
 *  - ручки были `<span aria-label>` без роли, без клавиатуры и с тач-целью ~20–24px;
 *  - теперь это `role="button"` + `tabIndex=0` + `minWidth/minHeight: 44`;
 *  - ↑/↓ вызывают существующие `moveWeek` / `moveSessionTo` на ±1 и не падают на краях;
 *  - после клавиатурной перестановки недели раскрытие и фокус следуют за перемещённой неделей;
 *  - ручка дня по-прежнему не рендерится в boardMode.
 */
import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BBEditor } from '../ProgramEditorComponents';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { BBProgramBody, UserWeek } from '../../../../engines/user-program/user-program.types';

/** `createBlank('bb')` — 1 неделя, 4 дня «День 1…4»; вторая неделя даёт различимый порядок. */
function makeBody(): BBProgramBody {
  const base = createBlank('bb').bb!;
  const extraWeek: UserWeek = {
    week: 2,
    phase: 'accumulation',
    deload: false,
    sessions: [{ id: 'ses-week-2', name: 'Неделя Б', focus: '', dayOfWeek: 0, blocks: [] }],
  };
  return { ...base, weeks: [base.weeks[0], extraWeek] };
}

/** Три недели — для проверок Home/End (перенос через весь список). */
function makeBody3(): BBProgramBody {
  const base = makeBody();
  const thirdWeek: UserWeek = {
    week: 3,
    phase: 'accumulation',
    deload: false,
    sessions: [{ id: 'ses-week-3', name: 'Неделя В', focus: '', dayOfWeek: 0, blocks: [] }],
  };
  return { ...base, weeks: [...base.weeks, thirdWeek] };
}

function Harness({ initial, onBody }: { initial: BBProgramBody; onBody?: (next: BBProgramBody) => void }) {
  const [body, setBody] = useState(initial);
  return (
    <BBEditor
      body={body}
      level="intermediate"
      onChange={(next) => {
        onBody?.(next);
        setBody(next);
      }}
    />
  );
}

function weekCards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.editor-week-card'));
}

/** aria-expanded у `.editor-week-toggle` карточки недели (строка 'true'/'false'). */
function weekExpanded(card: HTMLElement): string | null {
  return card.querySelector('.editor-week-toggle')?.getAttribute('aria-expanded') ?? null;
}

function sessionCards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.editor-session-card'));
}

/** Роль проверяется через getByRole, размеры/раскладка — по inline style (jsdom computed style тут пуст). */
function expectReorderHandle(handle: HTMLElement) {
  expect(handle.getAttribute('tabindex')).toBe('0');
  expect(handle.style.minWidth).toBe('44px');
  expect(handle.style.minHeight).toBe('44px');
  expect(handle.style.display).toBe('inline-flex');
  expect(handle.style.alignItems).toBe('center');
  expect(handle.style.justifyContent).toBe('center');
  expect(handle.getAttribute('title')).toContain('↑/↓');
}

beforeEach(() => {
  localStorage.clear();
});

describe('touch-ручки ручного редактора — роль, тач-цель и клавиатура', () => {
  it('ручка недели: role=button, 44×44, ArrowDown переставляет недели', () => {
    const onBody = vi.fn();
    const { container } = render(<Harness initial={makeBody()} onBody={onBody} />);

    const handle = screen.getByRole('button', { name: /Перетащить неделю 1/ });
    expectReorderHandle(handle);
    expect(handle.getAttribute('data-week-drag-index')).toBe('0');

    expect(weekCards(container)[0].textContent).toContain('День 1');
    expect(weekCards(container)[0].textContent).not.toContain('Неделя Б');
    expect(weekExpanded(weekCards(container)[0])).toBe('true');

    // Клавиатурный сценарий: фокус уже на ручке.
    handle.focus();
    expect(document.activeElement).toBe(handle);

    // false = defaultPrevented, т.е. страница не проскроллится стрелкой.
    expect(fireEvent.keyDown(handle, { key: 'ArrowDown' })).toBe(false);

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as BBProgramBody;
    expect(next.weeks.map((w) => w.sessions[0]?.name)).toEqual(['Неделя Б', 'День 1']);

    // Раскрытие следует за перемещённой неделей: карточка 0 (неделя Б) свёрнута…
    const cards = weekCards(container);
    expect(weekExpanded(cards[0])).toBe('false');
    expect(cards[0].textContent).not.toContain('Неделя Б');
    expect(cards[0].textContent).not.toContain('День 1');
    // …а карточка перемещённой недели (позиция 1, новая нумерация week=2) раскрыта и содержит её день.
    expect(weekExpanded(cards[1])).toBe('true');
    expect(cards[1].textContent).toContain('День 1');

    // Фокус остался на ручке ПЕРЕМЕЩЁННОЙ недели, а не на старом DOM-месте (key={wi}).
    const active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить неделю 2');
    expect(active.getAttribute('data-week-drag-index')).toBe('1');
    expect(cards[1].contains(active)).toBe(true);
  });

  it('ручка недели: ArrowUp — раскрытие и фокус следуют за перемещённой неделей', () => {
    const onBody = vi.fn();
    const { container } = render(<Harness initial={makeBody()} onBody={onBody} />);

    // Раскрываем перемещаемую неделю 2 (неделя 1 остаётся свёрнутой): раньше раскрытие
    // оставалось на старом индексе 1 и показывало уже чужую неделю.
    fireEvent.click(screen.getByRole('button', { name: 'Открыть неделю 2' }));
    expect(weekExpanded(weekCards(container)[1])).toBe('true');

    const handle = screen.getByRole('button', { name: /Перетащить неделю 2/ });
    handle.focus();
    expect(fireEvent.keyDown(handle, { key: 'ArrowUp' })).toBe(false);

    const next = onBody.mock.calls[0][0] as BBProgramBody;
    expect(next.weeks.map((w) => w.sessions[0]?.name)).toEqual(['Неделя Б', 'День 1']);

    // Перемещена неделя Б (была 2-й → стала 1-й): раскрыта карточка 0, раскрытие ушло с позиции 1.
    const cards = weekCards(container);
    expect(weekExpanded(cards[0])).toBe('true');
    expect(cards[0].textContent).toContain('Неделя Б');
    expect(cards[1].querySelector('.editor-session-card')).toBeNull();
    expect(cards[1].textContent).not.toContain('День 1');

    const active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить неделю 1');
    expect(active.getAttribute('data-week-drag-index')).toBe('0');
    expect(cards[0].contains(active)).toBe(true);
  });

  it('ручка недели: End/Home — раскрытие и фокус следуют за перемещённой неделей', () => {
    const onBody = vi.fn();
    const { container } = render(<Harness initial={makeBody3()} onBody={onBody} />);

    // Неделя 1 → в конец (End): раскрытие и фокус на новой последней карточке (week=3).
    const firstHandle = screen.getByRole('button', { name: /Перетащить неделю 1/ });
    firstHandle.focus();
    expect(fireEvent.keyDown(firstHandle, { key: 'End' })).toBe(false);

    expect(onBody).toHaveBeenCalledTimes(1);
    expect((onBody.mock.calls[0][0] as BBProgramBody).weeks.map((w) => w.sessions[0]?.name)).toEqual([
      'Неделя Б',
      'Неделя В',
      'День 1',
    ]);
    let cards = weekCards(container);
    expect(weekExpanded(cards[2])).toBe('true');
    expect(cards[2].textContent).toContain('День 1');
    expect(weekExpanded(cards[0])).toBe('false');
    expect(cards[0].textContent).not.toContain('День 1');
    let active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить неделю 3');
    expect(active.getAttribute('data-week-drag-index')).toBe('2');
    expect(cards[2].contains(active)).toBe(true);

    // Тот же фокус (уже на ручке) → Home: неделя возвращается в начало, фокус/раскрытие едут с ней.
    expect(fireEvent.keyDown(active, { key: 'Home' })).toBe(false);
    expect(onBody).toHaveBeenCalledTimes(2);
    expect((onBody.mock.calls[1][0] as BBProgramBody).weeks.map((w) => w.sessions[0]?.name)).toEqual([
      'День 1',
      'Неделя Б',
      'Неделя В',
    ]);
    cards = weekCards(container);
    expect(weekExpanded(cards[0])).toBe('true');
    expect(cards[0].textContent).toContain('День 1');
    expect(weekExpanded(cards[2])).toBe('false');
    expect(cards[2].textContent).not.toContain('День 1');
    active = document.activeElement as HTMLElement;
    expect(active.getAttribute('aria-label')).toBe('Перетащить неделю 1');
    expect(active.getAttribute('data-week-drag-index')).toBe('0');
    expect(cards[0].contains(active)).toBe(true);
  });

  it('обычная правка названия дня не перехватывает фокус', () => {
    const { container } = render(<Harness initial={makeBody()} />);

    const handle = screen.getByRole('button', { name: /Перетащить неделю 1/ });
    handle.focus();
    expect(document.activeElement).toBe(handle);

    const nameInput = screen.getByLabelText('Название тренировки 1');
    fireEvent.change(nameInput, { target: { value: 'Грудь / Трицепс' } });
    expect(weekCards(container)[0].textContent).toContain('Грудь / Трицепс');
    // Правка не структурная: фокус остаётся где был (на ручке), эффект рефокуса не срабатывает.
    expect(document.activeElement).toBe(handle);
  });

  it('ручка дня: role=button, 44×44, ArrowDown переставляет дни', () => {
    const onBody = vi.fn();
    const { container } = render(<Harness initial={makeBody()} onBody={onBody} />);

    const handle = screen.getByRole('button', { name: /Перетащить день 1/ });
    expectReorderHandle(handle);

    expect(sessionCards(container)[0].textContent).toContain('День 1');

    expect(fireEvent.keyDown(handle, { key: 'ArrowDown' })).toBe(false);

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as BBProgramBody;
    expect(next.weeks[0].sessions.map((s) => s.name)).toEqual(['День 2', 'День 1', 'День 3', 'День 4']);
    expect(sessionCards(container)[0].textContent).toContain('День 2');
  });

  it('на краях (первая вверх / последняя вниз) клавиши не двигают и не падают', () => {
    const onBody = vi.fn();
    render(<Harness initial={makeBody()} onBody={onBody} />);

    fireEvent.keyDown(screen.getByRole('button', { name: /Перетащить неделю 1/ }), { key: 'ArrowUp' });
    fireEvent.keyDown(screen.getByRole('button', { name: /Перетащить неделю 2/ }), { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('button', { name: /Перетащить день 1/ }), { key: 'ArrowUp' });
    fireEvent.keyDown(screen.getByRole('button', { name: /Перетащить день 4/ }), { key: 'ArrowDown' });

    expect(onBody).not.toHaveBeenCalled();
  });

  it('исходник: у обеих ручек touchAction none (jsdom выбрасывает touch-action из inline style)', () => {
    const src = readFileSync('src/ui/screens/TrainingScreen_parts/ProgramEditorComponents.tsx', 'utf8');
    for (const label of ['Перетащить неделю', 'Перетащить день']) {
      const at = src.indexOf(`aria-label={\`${label}`);
      expect(at).toBeGreaterThan(-1);
      // Конец блока ручки — её иконка «☰»; дальше начинается соседний JSX.
      const block = src.slice(at, src.indexOf('☰', at));
      // role/tabIndex проверяются в DOM-тестах; touch-action jsdom из inline style выбрасывает.
      expect(block).toContain('minWidth: 44');
      expect(block).toContain('minHeight: 44');
      expect(block).toContain("touchAction: 'none'");
    }
  });

  it('в boardMode ручка дня не рендерится (день листается вбок)', () => {
    localStorage.setItem(MANUAL_STORAGE_KEYS.BB_BOARD_MODE, '1');
    render(<Harness initial={makeBody()} />);

    expect(screen.getByRole('button', { name: /Перетащить неделю 1/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Перетащить день/ })).toBeNull();
  });
});
