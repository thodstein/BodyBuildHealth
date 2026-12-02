/**
 * APK/a11y-минимум для touch-ручек ручного редактора (недели и дни).
 *
 * Регрессы, которые держит тест:
 *  - ручки были `<span aria-label>` без роли, без клавиатуры и с тач-целью ~20–24px;
 *  - теперь это `role="button"` + `tabIndex=0` + `minWidth/minHeight: 44`;
 *  - ↑/↓ вызывают существующие `moveWeek` / `moveSessionTo` на ±1 и не падают на краях;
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

    expect(weekCards(container)[0].textContent).toContain('День 1');
    expect(weekCards(container)[0].textContent).not.toContain('Неделя Б');

    // false = defaultPrevented, т.е. страница не проскроллится стрелкой.
    expect(fireEvent.keyDown(handle, { key: 'ArrowDown' })).toBe(false);

    expect(onBody).toHaveBeenCalledTimes(1);
    const next = onBody.mock.calls[0][0] as BBProgramBody;
    expect(next.weeks.map((w) => w.sessions[0]?.name)).toEqual(['Неделя Б', 'День 1']);
    // Видимый порядок: первая (раскрытая) карточка теперь содержит день второй недели.
    expect(weekCards(container)[0].textContent).toContain('Неделя Б');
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
