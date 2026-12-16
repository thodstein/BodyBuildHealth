/**
 * editor-audit-components.test.tsx — регрессы компонентов ручного редактора:
 * SetEditor техники (singular+plural), PL %1RM черновик, PL confirm удаления,
 * desktop «Детали» и Delete, перестановка без stale-индекса, resize tail.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { BBEditor, PLEditor, SetEditor, resizeTrainingSessionsTail } from '../ProgramEditorComponents';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import type {
  BBProgramBody,
  PLProgramBody,
  PLWeek,
  UserBlock,
  UserSession,
  UserSet,
  UserWeek,
} from '../../../../engines/user-program/user-program.types';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('17. SetEditor: синхронизация technique/techniques', () => {
  function SetHarness({ initial, onChange }: { initial: UserSet[]; onChange: (s: UserSet[]) => void }) {
    const [sets, setSets] = useState(initial);
    return (
      <SetEditor
        sets={sets}
        onChange={(next) => {
          onChange(next);
          setSets(next);
        }}
      />
    );
  }

  it('клик по технике выставляет оба поля', () => {
    const onChange = vi.fn();
    render(<SetHarness initial={[{ reps: 8, rir: 2 }]} onChange={onChange} />);
    const btn = document.querySelector('[data-technique="drop_set"]') as HTMLElement;
    fireEvent.click(btn);
    const next = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(next[0].techniques).toEqual(['drop_set']);
    expect(next[0].technique).toBe('drop_set');
    expect((document.querySelector('[data-technique="drop_set"]') as HTMLElement).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('техника только в singular отображается активной и снимается кликом из обоих полей', () => {
    const onChange = vi.fn();
    render(<SetHarness initial={[{ reps: 8, rir: 2, technique: 'rest_pause' }]} onChange={onChange} />);
    const btn = document.querySelector('[data-technique="rest_pause"]') as HTMLElement;
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn);
    const next = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(next[0].techniques).toEqual([]);
    expect(next[0].technique).toBeUndefined();
    expect(next[0].technique).not.toBe('none');
  });
});

function makePLBody(): PLProgramBody {
  return {
    direction: 'pl',
    sourceCycleId: null,
    schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
    weakPoints: [],
    notes: '',
    workMax: { squat: 140 },
    customWeeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День 1',
            dayOfWeek: 0,
            exercises: [
              {
                name: 'Приседания со штангой',
                lift: 'squat',
                muscle: 'legs',
                sets: [{ pct: 0.7, reps: 5, sets: 3, rir: 2 }],
              },
            ],
          },
        ],
      },
    ],
  };
}

function PleHarness({ initial, onChange }: { initial: PLProgramBody; onChange: (b: PLProgramBody) => void }) {
  const [body, setBody] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <PLEditor
        body={body}
        onChange={(next) => {
          onChange(next);
          setBody(next);
        }}
      />
    </ConfirmDialogProvider>
  );
}

describe('13. PL %1RM: строковый черновик', () => {
  it('посимвольный ввод «7»→«75» даёт 0.75 только после blur', () => {
    const onChange = vi.fn();
    render(<PleHarness initial={makePLBody()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    const input = screen.getByLabelText('Процент от 1ПМ') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '7' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '75' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    const next = onChange.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises[0].sets[0].pct).toBeCloseTo(0.75, 5);
  });
});

describe('14. PL-редактор: подтверждение удаления', () => {
  it('удаление упражнения: отмена оставляет, подтверждение удаляет', async () => {
    const onChange = vi.fn();
    render(<PleHarness initial={makePLBody()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить упражнение 1' }));
    expect(await screen.findByText(/Удалить упражнение/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Удалить упражнение/)).toBeNull());
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить упражнение 1' }));
    await screen.findByText(/Удалить упражнение/);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const next = onChange.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks![0].days[0].exercises).toHaveLength(0);
  });

  it('удаление дня и недели спрашивает confirm', async () => {
    const onChange = vi.fn();
    render(<PleHarness initial={makePLBody()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    fireEvent.click(screen.getByRole('button', { name: /Удалить день/ }));
    await screen.findByText(/Будет потеряно/);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText(/Будет потеряно/)).toBeNull());
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Удалить неделю 1/ }));
    await screen.findByText(/Удалить неделю 1\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const next = onChange.mock.calls[0][0] as PLProgramBody;
    expect(next.customWeeks).toHaveLength(0);
  });
});

function block(id: string, name: string, sets = 1): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: name,
    muscle: 'chest',
    role: 'primary',
    sets: Array.from({ length: sets }, () => ({ reps: 8, rir: 2, weight: 60 })),
  };
}

function session(id: string, name: string, blocks: UserBlock[] = []): UserSession {
  return { id, name, focus: '', dayOfWeek: 0, blocks };
}

function makeBBBody(): BBProgramBody {
  const base = createBlank('bb').bb!;
  return {
    ...base,
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [session('s1', 'День 1', [block('a', 'Жим лёжа'), block('b', 'Тяга'), block('c', 'Присед')])],
      },
      { week: 2, phase: 'accumulation', deload: false, sessions: [session('s2', 'День 2')] },
    ],
  };
}

describe('20. Desktop «Детали» и безопасный Delete', () => {
  it('кнопка деталей видима (inline-flex) и Delete на блоке не удаляет неделю', async () => {
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <BBEditor body={makeBBBody()} level="intermediate" onChange={onChange} />
      </ConfirmDialogProvider>,
    );
    const detailsBtn = document.querySelector('.bb-block-expand') as HTMLElement;
    expect(detailsBtn).toBeTruthy();
    expect(document.body.innerHTML).toMatch(/\.bb-block-expand\s*\{[^}]*display:\s*inline-flex/);

    const row = document.querySelector('.bb-block-row') as HTMLElement;
    fireEvent.keyDown(row, { key: 'Delete' });
    expect(screen.queryByText(/Удалить неделю/)).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('22. Перестановка блока и индексные состояния', () => {
  it('после ▲/▼ раскрытие закрывается, выделение следует за блоком по id', async () => {
    const onChange = vi.fn();
    function BBHarness() {
      const [body, setBody] = useState(makeBBBody());
      return (
        <ConfirmDialogProvider>
          <BBEditor
            body={body}
            level="intermediate"
            onChange={(next) => {
              onChange(next);
              setBody(next);
            }}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<BBHarness />);
    // Выделяем упражнение 1 (Жим лёжа) и раскрываем детали блока 1.
    fireEvent.click(screen.getByLabelText('Выбрать упражнение 1'));
    fireEvent.click(document.querySelector('.bb-block-expand') as HTMLElement);
    expect(document.querySelector('.bb-block-row.is-expanded')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Переместить упражнение 1 ниже'));
    await waitFor(() => expect(document.querySelector('.bb-block-row.is-expanded')).toBeNull());
    // Выделенный id переехал вместе с блоком: теперь он во второй карточке.
    const sel1 = screen.getByLabelText('Выбрать упражнение 1');
    const sel2 = screen.getByLabelText('Выбрать упражнение 2');
    expect(sel1.getAttribute('aria-pressed')).toBe('false');
    expect(sel2.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('23. resizeTrainingSessionsTail удаляет с хвоста', () => {
  it('[пустой, с упражнениями] 2→1: удалён последний, пустой остался', () => {
    const empty = session('empty', 'День 1');
    const full = session('full', 'День 2', [block('x', 'Жим')]);
    const next = resizeTrainingSessionsTail([empty, full], 1);
    expect(next).toHaveLength(1);
    expect(next[0].id).toBe('empty');
  });
});
