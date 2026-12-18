/**
 * editor-integrity.test.tsx — регрессы ручного редактора после аудита 2026-12:
 *  - Delete удаляет только упражнение при раскрытом блоке и только неделю иначе;
 *    Delete в поле ввода не перехватывается;
 *  - deload-флаг и phase — один источник правды, копия в делод получает протокол;
 *  - superset-связки не оставляют orphans (пара и giant A→B, B↔C);
 *  - AMRAP/диапазоны повторов не превращаются в 0, шаблон не теряет %1RM;
 *  - пустые числовые поля не становятся 0;
 *  - 8-й тренировочный день не создаётся;
 *  - custom-ПЛ schedule пересобирается согласованно с днями (Пн/Ср/Пт).
 */
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BBEditor, PLEditor, SessionList, SetEditor } from '../ProgramEditorComponents';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { copySessionToWeek, detachSuperset } from '../program-block-ops';
import { createBlank } from '../../../../engines/user-program/program-store';
import type {
  BBProgramBody,
  PLProgramBody,
  UserBlock,
  UserSession,
  UserSet,
  UserWeek,
} from '../../../../engines/user-program/user-program.types';

function block(id: string, overrides: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: 'Жим',
    muscle: 'chest',
    role: 'primary',
    sets: [{ reps: 8, rir: 2, weight: 100 }],
    ...overrides,
  };
}

function session(id: string, name: string, blocks: UserBlock[] = []): UserSession {
  return { id, name, focus: '', dayOfWeek: 0, blocks };
}

function bbBody(): BBProgramBody {
  const base = createBlank('bb').bb!;
  const week1: UserWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      session('s1', 'День A', [
        block('a', { supersetWith: 'b', supersetKind: 'superset' }),
        block('b', {
          exerciseName: 'Тяга',
          muscle: 'back',
          role: 'accessory',
          supersetWith: 'a',
          supersetKind: 'superset',
        }),
      ]),
    ],
  };
  const week2: UserWeek = {
    week: 2,
    phase: 'accumulation',
    deload: false,
    sessions: [session('s2', 'День B')],
  };
  return { ...base, weeks: [week1, week2] };
}

function Harness({ initial, onBody }: { initial: BBProgramBody; onBody: (next: BBProgramBody) => void }) {
  const [body, setBody] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <BBEditor
        body={body}
        level="intermediate"
        onChange={(next) => {
          onBody(next);
          setBody(next);
        }}
      />
    </ConfirmDialogProvider>
  );
}

describe('Delete: упражнение, неделя, поле ввода', () => {
  it('при раскрытом упражнении Delete удаляет упражнение и чистит superset-партнёра, но не неделю', async () => {
    const onBody = vi.fn();
    render(<Harness initial={bbBody()} onBody={onBody} />);

    fireEvent.click(screen.getAllByText('▼ Детали')[0]);
    fireEvent.keyDown(document.body, { key: 'Delete' });

    await screen.findByText(/Удалить "Жим"/);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(onBody).toHaveBeenCalledTimes(1));
    const next = onBody.mock.calls[0][0] as BBProgramBody;
    expect(next.weeks).toHaveLength(2); // неделя не удалена
    expect(next.weeks[0].sessions[0].blocks.map((b) => b.id)).toEqual(['b']);
    expect(next.weeks[0].sessions[0].blocks[0].supersetWith).toBeUndefined();

    // Раскрытие сброшено: следующий Delete — уже удаление недели.
    fireEvent.keyDown(document.body, { key: 'Delete' });
    await screen.findByText(/Удалить неделю 1\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(onBody).toHaveBeenCalledTimes(2));
    const afterWeek = onBody.mock.calls[1][0] as BBProgramBody;
    expect(afterWeek.weeks).toHaveLength(1);
  });

  it('Delete в поле ввода не перехватывается даже при раскрытом блоке', () => {
    const onBody = vi.fn();
    const { container } = render(<Harness initial={bbBody()} onBody={onBody} />);

    fireEvent.click(screen.getAllByText('▼ Детали')[0]);
    const rir = screen.getAllByLabelText('RIR подхода 1')[0];
    fireEvent.keyDown(rir, { key: 'Delete' });

    expect(container.querySelector('.train-confirm')).toBeNull();
    expect(onBody).not.toHaveBeenCalled();
  });

  it('без раскрытого блока Delete в поле названия дня не удаляет неделю', () => {
    const onBody = vi.fn();
    const { container } = render(<Harness initial={bbBody()} onBody={onBody} />);

    const name = screen.getByLabelText('Название тренировки 1');
    fireEvent.keyDown(name, { key: 'Delete' });

    expect(container.querySelector('.train-confirm')).toBeNull();
    expect(onBody).not.toHaveBeenCalled();
  });
});

describe('делод: phase/flag и копия дня', () => {
  it('тумблер deload применяет протокол один раз; выключение только снимает флаги', () => {
    const onBody = vi.fn();
    render(<Harness initial={bbBody()} onBody={onBody} />);

    fireEvent.click(screen.getByLabelText('Deload недели 1'));
    let next = onBody.mock.calls.at(-1)?.[0] as BBProgramBody;
    expect(next.weeks[0]).toMatchObject({ phase: 'deload', deload: true });
    // 1 сет: объём не меняется, RIR 2 → 4 (протокол применён).
    expect(next.weeks[0].sessions[0].blocks[0].sets[0].rir).toBe(4);

    fireEvent.click(screen.getByLabelText('Deload недели 1'));
    next = onBody.mock.calls.at(-1)?.[0] as BBProgramBody;
    expect(next.weeks[0]).toMatchObject({ phase: 'accumulation', deload: false });
    // Объём/повторы не восстанавливаем — документированное поведение (откат через undo).
    expect(next.weeks[0].sessions[0].blocks[0].sets[0].rir).toBe(4);

    // Повторное включение не применяет протокол второй раз (RIR остался 4, а не 5).
    fireEvent.click(screen.getByLabelText('Deload недели 1'));
    next = onBody.mock.calls.at(-1)?.[0] as BBProgramBody;
    expect(next.weeks[0]).toMatchObject({ phase: 'deload', deload: true });
    expect(next.weeks[0].deloadApplied).toBe(true);
    expect(next.weeks[0].sessions[0].blocks[0].sets[0].rir).toBe(4);
  });

  it('PL: тумблер deload применяет протокол один раз; выключение только снимает флаги', () => {
    const body: PLProgramBody = {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          days: [
            {
              name: 'Присед',
              dayOfWeek: 0,
              exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 4, rir: 2 }] }],
            },
          ],
        },
      ],
    };
    const onBody = vi.fn();
    function PlHarness() {
      const [state, setState] = useState(body);
      return (
        <ConfirmDialogProvider>
          <PLEditor
            body={state}
            onChange={(next) => {
              onBody(next);
              setState(next);
            }}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<PlHarness />);

    fireEvent.click(screen.getByLabelText('Deload недели 1'));
    let next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0]).toMatchObject({ phase: 'deload', deload: true });
    expect(next.customWeeks![0].days[0].exercises[0].sets[0]).toMatchObject({ pct: 0.75, sets: 3, rir: 4 });

    fireEvent.click(screen.getByLabelText('Deload недели 1'));
    next = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks![0]).toMatchObject({ phase: 'accumulation', deload: false });
    expect(next.customWeeks![0].days[0].exercises[0].sets[0]).toMatchObject({ sets: 3, rir: 4 });
  });

  it('копия дня в делод-неделю: объём −30%, RIR +2, вес сохранён', () => {
    const source: UserWeek = {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        session('s1', 'День A', [
          block('a', {
            sets: [
              { reps: 8, rir: 2, weight: 100 },
              { reps: 8, rir: 2, weight: 100 },
              { reps: 8, rir: 2, weight: 100 },
              { reps: 8, rir: 2, weight: 100 },
            ],
          }),
        ]),
      ],
    };
    const deloadWeek: UserWeek = { week: 2, phase: 'deload', deload: true, sessions: [] };

    const out = copySessionToWeek([source, deloadWeek], 0, 0, 1);
    const copy = out[1].sessions[0];

    expect(copy.blocks[0].id).not.toBe('a');
    expect(copy.blocks[0].sets).toHaveLength(3);
    expect(copy.blocks[0].sets.every((set) => set.rir === 4 && set.weight === 100)).toBe(true);
  });

  it('копия делод→делод не режет объём второй раз (single owner)', () => {
    const source: UserWeek = {
      week: 1,
      phase: 'deload',
      deload: true,
      sessions: [
        session('s1', 'День A', [
          block('a', {
            sets: [
              { reps: 8, rir: 4, weight: 100 },
              { reps: 8, rir: 4, weight: 100 },
            ],
          }),
        ]),
      ],
    };
    const target: UserWeek = { week: 2, phase: 'deload', deload: true, sessions: [] };

    const out = copySessionToWeek([source, target], 0, 0, 1);
    const copy = out[1].sessions[0];

    expect(copy.blocks[0].sets).toHaveLength(2);
    expect(copy.blocks[0].sets.every((set) => set.rir === 4)).toBe(true);
  });
});

describe('superset-целостность', () => {
  it('detachSuperset рвёт пару: ни у удаляемого, ни у партнёра не остаётся ссылки', () => {
    const a = block('a', { supersetWith: 'b', supersetKind: 'superset' });
    const b = block('b', { supersetWith: 'a', supersetKind: 'superset' });
    const c = block('c');

    const out = detachSuperset([a, b, c], ['a']);

    expect(out[0].supersetWith).toBeUndefined();
    expect(out[1].supersetWith).toBeUndefined();
    expect(out[2]).toBe(c);
  });

  it('detachSuperset рвёт всю giant-связку A→B, B↔C без orphans', () => {
    const a = block('a', { supersetWith: 'b', supersetKind: 'giant' });
    const b = block('b', { supersetWith: 'c', supersetKind: 'giant' });
    const c = block('c', { supersetWith: 'b', supersetKind: 'giant' });

    const out = detachSuperset([a, b, c], ['b']);

    expect(out.map((item) => item.supersetWith)).toEqual([undefined, undefined, undefined]);
    expect(out.map((item) => item.supersetKind)).toEqual([undefined, undefined, undefined]);
  });

  it('bulk «Развязать» рвёт группу целиком, а не только выбранный блок', () => {
    const onChange = vi.fn();
    const linked = [
      block('a', { supersetWith: 'b', supersetKind: 'giant' }),
      block('b', { supersetWith: 'c', supersetKind: 'giant' }),
      block('c', { supersetWith: 'b', supersetKind: 'giant' }),
    ];
    render(<SessionList sessions={[session('s1', 'День A', linked)]} weekTargets={[]} onChange={onChange} />);

    fireEvent.click(screen.getByLabelText('Выбрать упражнение 1'));
    fireEvent.click(screen.getByText('✕ Развязать'));

    const next = onChange.mock.calls.at(-1)?.[0] as UserSession[];
    expect(next[0].blocks.every((item) => item.supersetWith == null)).toBe(true);
  });
});

describe('SetEditor: AMRAP, диапазоны, шаблон и пустые числа', () => {
  it('поле повторов показывает AMRAP как есть и сохраняет строку/диапазон', () => {
    const onChange = vi.fn();
    function SetEditorHarness() {
      const [sets, setSets] = useState<UserSet[]>([{ reps: 'AMRAP', rir: 2 }]);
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
    render(<SetEditorHarness />);

    const reps = screen.getByLabelText('Повторения подхода 1') as HTMLInputElement;
    expect(reps.value).toBe('AMRAP');

    fireEvent.change(reps, { target: { value: '8-10' } });
    expect(onChange).toHaveBeenLastCalledWith([{ reps: '8-10', rir: 2 }]);
    expect(reps.value).toBe('8-10');

    // Пустое поле не сохраняет '': остаётся прежнее значение (8-10).
    fireEvent.change(reps, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith([{ reps: '8-10', rir: 2 }]);
    // Во время набора поле показывает черновик; на blur возвращается к модели.
    fireEvent.blur(reps);
    expect(reps.value).toBe('8-10');

    fireEvent.change(reps, { target: { value: '12' } });
    expect(onChange).toHaveBeenLastCalledWith([{ reps: 12, rir: 2 }]);
  });

  it('шаблон сета переносит pctOf1RM/weightMode из первого сета', () => {
    const onChange = vi.fn();
    render(
      <SetEditor sets={[{ reps: 5, rir: 2, weight: 100, pctOf1RM: 0.75, weightMode: 'pct' }]} onChange={onChange} />,
    );

    fireEvent.click(screen.getByText('5×5'));

    const sets = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(sets).toHaveLength(5);
    expect(sets.every((set) => set.pctOf1RM === 0.75 && set.weightMode === 'pct' && set.weight === 100)).toBe(true);
  });

  it('пустой RIR/отдых не становится 0, верхние клампы RIR 5 и отдых 3600', () => {
    const onChange = vi.fn();
    const sets: UserSet[] = [{ reps: 8, rir: 2, restSec: 90 }];
    render(<SetEditor sets={sets} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('RIR подхода 1'), { target: { value: '' } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Отдых в секундах'), { target: { value: '' } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('RIR подхода 1'), { target: { value: '9' } });
    expect(onChange).toHaveBeenLastCalledWith([{ reps: 8, rir: 5, restSec: 90 }]);

    fireEvent.change(screen.getByLabelText('Отдых в секундах'), { target: { value: '9999' } });
    expect(onChange).toHaveBeenLastCalledWith([{ reps: 8, rir: 2, restSec: 3600 }]);
  });

  it('отрицательный вес на blur клампится к 0 (не сохраняется -5)', () => {
    const onChange = vi.fn();
    render(<SetEditor sets={[{ reps: 8, rir: 2, weight: 80 }]} onChange={onChange} />);
    const weightInput = screen.getByLabelText('Вес подхода 1 в килограммах');
    fireEvent.change(weightInput, { target: { value: '-5' } });
    fireEvent.blur(weightInput);
    const sets = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(sets[0].weight).toBe(0);
  });
});

describe('лимит 7 тренировочных дней', () => {
  it('SessionList: 7 дней — кнопка добавления disabled, шаблон ничего не создаёт', () => {
    const onChange = vi.fn();
    const sessions = Array.from({ length: 7 }, (_, i) => session('s' + i, 'День ' + (i + 1)));
    render(<SessionList sessions={sessions} weekTargets={[]} onChange={onChange} />);

    const add = screen.getByText('Добавить тренировочный день').closest('button') as HTMLButtonElement;
    expect(add.disabled).toBe(true);

    const template = screen.getByText('Верх (Upper)').closest('button') as HTMLButtonElement;
    expect(template.disabled).toBe(true);
    fireEvent.click(template);

    expect(onChange).not.toHaveBeenCalled();
  });

  it('PLEditor: 8-й день не добавляется, кнопка disabled', () => {
    const days = Array.from({ length: 7 }, (_, i) => ({
      name: 'День ' + (i + 1),
      dayOfWeek: i,
      exercises: [],
    }));
    const body: PLProgramBody = {
      direction: 'pl',
      sourceCycleId: null,
      schedule: days.map((d, i) => ({ sessionIdx: i, dayOfWeek: d.dayOfWeek })),
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [{ week: 1, phase: 'accumulation', deload: false, days }],
    };
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PLEditor body={body} onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    const addDay = screen.getByText('День', { exact: true }).closest('button') as HTMLButtonElement;
    expect(addDay.disabled).toBe(true);
    fireEvent.click(addDay);

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('custom-ПЛ schedule', () => {
  function bodyWithDays(): PLProgramBody {
    return {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          days: [
            { name: 'Присед', exercises: [] },
            { name: 'Жим', exercises: [] },
          ],
        },
      ],
    };
  }

  it('addDay пересобирает schedule с каноном Пн/Ср/Пт', () => {
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PLEditor body={bodyWithDays()} onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    fireEvent.click(screen.getByText('День', { exact: true }).closest('button') as HTMLButtonElement);

    const next = onChange.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks?.[0].days).toHaveLength(3);
    expect(next.schedule.map((s) => s.sessionIdx)).toEqual([0, 1, 2]);
    expect(next.schedule.map((s) => s.dayOfWeek)).toEqual([0, 2, 4]);
  });

  it('cloneWeek пересобирает schedule и сохраняет день каждого дня', () => {
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PLEditor body={bodyWithDays()} onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByLabelText('Копировать неделю 1'));

    const next = onChange.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.customWeeks).toHaveLength(2);
    expect(next.schedule.map((s) => s.sessionIdx)).toEqual([0, 1, 2, 3]);
    expect(next.schedule.map((s) => s.dayOfWeek)).toEqual([0, 2, 0, 2]);
  });

  it('переход с LMS-цикла на свой custom-цикл пересобирает schedule под новый день', async () => {
    const body: PLProgramBody = {
      direction: 'pl',
      sourceCycleId: 'cycle-01',
      schedule: [
        { sessionIdx: 0, dayOfWeek: 0 },
        { sessionIdx: 1, dayOfWeek: 2 },
        { sessionIdx: 2, dayOfWeek: 4 },
      ],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [],
    };
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PLEditor body={body} onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Переключить на свой цикл/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Переключить' }));

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const next = onChange.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.sourceCycleId).toBeNull();
    expect(next.customWeeks).toHaveLength(1);
    expect(next.customWeeks![0].days).toHaveLength(1);
    // Старое LMS-расписание из 3 сессий не остаётся у custom-цикла с одним днём.
    expect(next.schedule).toEqual([{ sessionIdx: 0, dayOfWeek: 0 }]);
  });

  it('PL с протухшим sourceCycleId и customWeeks открывается как свой цикл (не «пустая программа»)', () => {
    const body: PLProgramBody = {
      ...bodyWithDays(),
      sourceCycleId: 'no-such-cycle',
    };
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PLEditor body={body} onChange={onChange} />
      </ConfirmDialogProvider>,
    );
    expect(screen.getByText(/Свой ПЛ-цикл — полное редактирование/)).toBeInTheDocument();
    expect(screen.queryByText(/ПЛ-программа пустая/)).toBeNull();
  });

  it('невалидный legacy dayOfWeek (9) показывается по канону, а не «—»/пусто', () => {
    const body = bodyWithDays();
    (body.customWeeks![0].days[0] as { dayOfWeek?: number }).dayOfWeek = 9;
    render(
      <ConfirmDialogProvider>
        <PLEditor body={body} onChange={vi.fn()} />
      </ConfirmDialogProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    // День 0 с битым dayOfWeek=9 → канон индекса 0 = Пн; день 1 без дня → канон индекса 1 = Ср.
    expect(screen.getByText(/0 упр\. · Пн/)).toBeInTheDocument();
    expect(screen.getByText(/0 упр\. · Ср/)).toBeInTheDocument();
  });

  it('оверлей LMS-цикла с пустым schedule показывает селекторы дней и материализует расписание', () => {
    const body: PLProgramBody = {
      direction: 'pl',
      sourceCycleId: 'cycle-01',
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [],
    };
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PLEditor body={body} onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    const firstPicker = screen.getByLabelText('День недели сессии 1');
    expect(firstPicker).toBeInTheDocument();
    fireEvent.click(firstPicker);
    fireEvent.click(screen.getByRole('option', { name: /Ср/ }));

    const next = onChange.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(next.schedule.length).toBeGreaterThan(1);
    expect(next.schedule[0]).toEqual({ sessionIdx: 0, dayOfWeek: 2 });
    expect(next.schedule.map((s) => s.sessionIdx)).toEqual(next.schedule.map((_, i) => i));
  });
});

describe('поле повторов: набор строкой', () => {
  it('«8-10» набирается посимвольно и не склеивается в 81', () => {
    const onChange = vi.fn();
    function RepsHarness() {
      const [sets, setSets] = useState<UserSet[]>([{ reps: 8, rir: 2 }]);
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
    render(<RepsHarness />);

    const input = screen.getByLabelText('Повторения подхода 1') as HTMLInputElement;
    for (const value of ['8', '8-', '8-1', '8-10']) {
      fireEvent.change(input, { target: { value } });
    }

    expect(onChange).toHaveBeenLastCalledWith([{ reps: '8-10', rir: 2 }]);
    expect(input.value).toBe('8-10');

    // Неполный ввод не коммитится: после blur поле возвращается к модели.
    fireEvent.change(input, { target: { value: '8-' } });
    fireEvent.blur(input);
    expect(input.value).toBe('8-10');
  });
});
