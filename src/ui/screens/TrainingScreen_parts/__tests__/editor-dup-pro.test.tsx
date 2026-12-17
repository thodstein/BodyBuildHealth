/**
 * editor-dup-pro.test.tsx — PRO-инструменты ручного редактора:
 *  - DupOverlayCard в шаге «Параметры» (только ББ): выбор режима + «Применить DUP»,
 *    правка отменяема (Ctrl+Z), beginner disabled с честным текстом;
 *  - WeeklyProgressionCard в шаге «Недели»: тоннаж, средний RIR, лучший e1RM по неделям.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { WeeklyProgressionCard } from '../ProgramEditorPanels2';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

const weeklyMetricsSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../../engines/manual-constructor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/manual-constructor')>();
  return {
    ...actual,
    computeWeeklyProgressionMetrics: (program: UserProgram) => {
      weeklyMetricsSpy(program);
      return actual.computeWeeklyProgressionMetrics(program);
    },
  };
});

function makeBBProgram(
  id: string,
  opts: {
    level?: string;
    goal?: string;
    daysPerWeek?: number;
    weeks?: UserWeek[];
  } = {},
): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Программа DUP';
  p.meta.goal = opts.goal ?? 'mass';
  p.meta.level = opts.level ?? 'intermediate';
  p.meta.daysPerWeek = opts.daysPerWeek ?? 4;
  p.meta.weeks = opts.weeks ? opts.weeks.length : 2;
  p.bb!.weeks = opts.weeks ?? [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: `${id}-s1`,
          name: 'День 1',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: [
            {
              id: `${id}-b1`,
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 10, rir: 2, weight: 100, restSec: 90 },
                { reps: 10, rir: 2, weight: 100, restSec: 90 },
              ],
            },
          ],
        },
      ],
    },
    {
      week: 2,
      phase: 'deload',
      deload: true,
      sessions: [
        {
          id: `${id}-s2`,
          name: 'День 1 (делод)',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: [
            {
              id: `${id}-b2`,
              type: 'compound',
              exerciseName: 'Жим штанги лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 8, rir: 4, weight: 60, restSec: 120 },
                { reps: 8, rir: 4, weight: 60, restSec: 120 },
              ],
            },
          ],
        },
      ],
    },
  ];
  return p;
}

function makePlProgram(id: string): UserProgram {
  const p = createBlank('pl');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'ПЛ программа';
  p.meta.goal = 'pl_strength';
  p.meta.level = 'intermediate';
  p.meta.weeks = 2;
  return p;
}

function makeHybridProgram(id: string): UserProgram {
  return {
    meta: {
      id,
      title: 'Гибрид DUP',
      author: '',
      goal: 'pb_mass',
      level: 'intermediate',
      daysPerWeek: 4,
      weeks: 1,
      direction: 'hybrid',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    hybrid: {
      direction: 'hybrid',
      plRef: { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] },
      bbWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              id: `${id}-s1`,
              name: 'ББ: Жим',
              focus: 'chest',
              dayOfWeek: 0,
              blocks: [
                {
                  id: `${id}-b1`,
                  type: 'compound',
                  exerciseName: 'Жим штанги лёжа',
                  muscle: 'chest',
                  role: 'primary',
                  sets: [
                    { reps: 10, rir: 2, weight: 100, restSec: 90 },
                    { reps: 10, rir: 2, weight: 100, restSec: 90 },
                  ],
                },
              ],
            },
          ],
        },
      ],
      notes: '',
      workMax: { squat: 150, bench: 100, deadlift: 180 },
      level: 'intermediate',
      weeksOverride: 1,
      plInBbWeeks: false,
    },
  };
}

function setStep(program: UserProgram, step: 'profile' | 'params' | 'weeks') {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step }));
}

function renderEditor(initial: UserProgram, onChangeSpy?: () => void) {
  let current = initial;
  function Harness() {
    const [program, setProgram] = useState(initial);
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={(p) => {
            onChangeSpy?.();
            current = p;
            setProgram(p);
          }}
          onReplace={(p) => {
            current = p;
            setProgram(p);
          }}
          onSave={() => true}
          onBack={() => undefined}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  const utils = render(<Harness />);
  return { ...utils, getProgram: () => current };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  weeklyMetricsSpy.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('DupOverlayCard в шаге «Параметры»', () => {
  it('ББ-программа: карточка DUP видна, рекомендация и селект режима на месте', () => {
    const program = makeBBProgram('dup-card-bb');
    setStep(program, 'params');
    const { container } = renderEditor(program);

    const card = container.querySelector('[data-dup-card]');
    expect(card).toBeTruthy();
    expect(card!.textContent).toContain('DUP (волновая периодизация)');
    expect(card!.textContent).toContain('Рекомендуем:');
    // intermediate + mass(hypertrophy) + 4 дн/нед → heavy_light
    expect(card!.textContent).toContain('Тяжёлый/Лёгкий');
    expect(screen.getByLabelText('Режим DUP')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Применить DUP' })).toBeEnabled();
  });

  it('выбор full_dup + «Применить DUP» меняет reps/RIR/character/weight и показывает toast', async () => {
    const program = makeBBProgram('dup-apply');
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    fireEvent.click(screen.getByLabelText('Режим DUP'));
    fireEvent.click(screen.getByRole('option', { name: /Полный DUP/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить DUP' }));

    await waitFor(() => {
      const block = getProgram().bb!.weeks[0].sessions[0].blocks[0];
      expect(block.character).toBe('тяж');
    });

    const week1 = getProgram().bb!.weeks[0];
    const block = week1.sessions[0].blocks[0];
    expect(block.repsRange).toEqual([3, 5]);
    expect(block.comment).toContain('[DUP: Силовой день (5×5, RIR 1)]');
    expect(week1.sessions[0].character).toBe('тяж');

    const set = block.sets[0];
    expect(set.reps).toBe(5);
    expect(set.rir).toBe(1);
    // e1RM: 100*(1+(10+2)/30)=140 → 140/(1+(5+1)/30)=116.666… → 116.7
    expect(set.weight).toBe(116.7);
    expect(set.restSec).toBe(150);

    // deload-неделя не тронута
    expect(getProgram().bb!.weeks[1].sessions[0].blocks[0].character).toBeUndefined();
    expect(getProgram().bb!.weeks[1].sessions[0].blocks[0].sets[0].reps).toBe(8);

    expect(await screen.findByText(/DUP: обновлено блоков 1, сессий 1/)).toBeInTheDocument();
  });

  it('нет подходящих блоков (только deload) → onChange не вызывается, информационный тост', async () => {
    const program = makeBBProgram('dup-deload-only', {
      weeks: [
        {
          week: 1,
          phase: 'deload',
          deload: true,
          sessions: [
            {
              id: 'deload-s1',
              name: 'День 1 (делод)',
              focus: 'chest',
              dayOfWeek: 0,
              blocks: [
                {
                  id: 'deload-b1',
                  type: 'compound',
                  exerciseName: 'Жим штанги лёжа',
                  muscle: 'chest',
                  role: 'primary',
                  sets: [{ reps: 8, rir: 4, weight: 60, restSec: 120 }],
                },
              ],
            },
          ],
        },
      ],
    });
    setStep(program, 'params');
    const onChangeSpy = vi.fn();
    renderEditor(program, onChangeSpy);
    fireEvent.click(screen.getByRole('button', { name: 'Применить DUP' }));

    expect(
      await screen.findByText(/DUP: нечего менять — нет подходящих primary-блоков в рабочих неделях/),
    ).toBeInTheDocument();
    expect(onChangeSpy).not.toHaveBeenCalled();
  });

  it('beginner: кнопка disabled и честный текст «DUP не применяется новичкам»', () => {
    const program = makeBBProgram('dup-beginner', { level: 'beginner' });
    setStep(program, 'params');
    const { container } = renderEditor(program);

    const card = container.querySelector('[data-dup-card]');
    expect(card).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Применить DUP' })).toBeDisabled();
    expect(card!.textContent).toContain('DUP не применяется новичкам');
    expect(screen.getByLabelText('Режим DUP')).toBeDisabled();
  });

  it('PL-программа: DUP-карточки нет', () => {
    const program = makePlProgram('dup-pl');
    setStep(program, 'params');
    const { container } = renderEditor(program);
    expect(container.querySelector('[data-dup-card]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Применить DUP' })).toBeNull();
  });

  it('hybrid: карточка DUP с подсказкой про ББ-часть; применение меняет bbWeeks и не трогает plRef', async () => {
    const program = makeHybridProgram('dup-hybrid');
    const plRefBefore = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    setStep(program, 'params');
    const { container, getProgram } = renderEditor(program);

    const card = container.querySelector('[data-dup-card]');
    expect(card).toBeTruthy();
    expect(card!.textContent).toContain('DUP применяется к ББ-части (ПЛ-цикл не меняется)');

    fireEvent.click(screen.getByLabelText('Режим DUP'));
    fireEvent.click(screen.getByRole('option', { name: /Полный DUP/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить DUP' }));

    await waitFor(() => {
      expect(getProgram().hybrid!.bbWeeks[0].sessions[0].blocks[0].character).toBe('тяж');
    });

    const next = getProgram();
    expect(next.meta.direction).toBe('hybrid');
    expect(next.bb).toBeUndefined();
    expect(next.hybrid!.plRef).toEqual(plRefBefore);
    expect(next.hybrid!.plRef.sessionIndices).toEqual([0, 1, 2]);
    const block = next.hybrid!.bbWeeks[0].sessions[0].blocks[0];
    expect(block.repsRange).toEqual([3, 5]);
    expect(block.comment).toContain('[DUP: Силовой день (5×5, RIR 1)]');
    expect(next.hybrid!.bbWeeks[0].sessions[0].character).toBe('тяж');
    expect(block.sets[0].reps).toBe(5);
    expect(block.sets[0].rir).toBe(1);
    expect(block.sets[0].weight).toBe(116.7);
    expect(await screen.findByText(/DUP: обновлено блоков 1, сессий 1/)).toBeInTheDocument();
  });

  it('embedded-hybrid (plInBbWeeks: true): DUP не меняет тяжёлые ПЛ-сессии (focus squat)', async () => {
    const program = makeHybridProgram('dup-hybrid-embedded');
    program.hybrid!.plInBbWeeks = true;
    program.hybrid!.bbWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 'emb-heavy',
            name: 'Тяжёлый присед',
            focus: 'squat',
            dayOfWeek: 0,
            blocks: [
              {
                id: 'emb-b-heavy',
                type: 'compound',
                exerciseName: 'Приседания со штангой',
                muscle: 'quads',
                role: 'primary',
                sets: [{ reps: 5, rir: 2, weight: 120, restSec: 180 }],
              },
            ],
          },
          {
            id: 'emb-acc',
            name: 'ББ: Жим',
            focus: '',
            dayOfWeek: 2,
            blocks: [
              {
                id: 'emb-b-acc',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 10, rir: 2, weight: 100, restSec: 90 }],
              },
            ],
          },
        ],
      },
    ];
    const heavyBefore = JSON.parse(JSON.stringify(program.hybrid!.bbWeeks[0].sessions[0]));
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    fireEvent.click(screen.getByLabelText('Режим DUP'));
    fireEvent.click(screen.getByRole('option', { name: /Полный DUP/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить DUP' }));

    await waitFor(() => {
      expect(getProgram().hybrid!.bbWeeks[0].sessions[1].blocks[0].character).toBe('тяж');
    });
    expect(getProgram().hybrid!.bbWeeks[0].sessions[0]).toEqual(heavyBefore);
    expect(getProgram().hybrid!.bbWeeks[0].sessions[1].blocks[0].sets[0].reps).toBe(5);
    expect(await screen.findByText(/DUP: обновлено блоков 1, сессий 1/)).toBeInTheDocument();
  });

  it('отмена (Ctrl+Z) возвращает программу до DUP', async () => {
    const program = makeBBProgram('dup-undo');
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    fireEvent.click(screen.getByLabelText('Режим DUP'));
    fireEvent.click(screen.getByRole('option', { name: /Полный DUP/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить DUP' }));

    await waitFor(() => expect(getProgram().bb!.weeks[0].sessions[0].blocks[0].character).toBe('тяж'));
    expect(getProgram().bb!.weeks[0].sessions[0].blocks[0].sets[0].reps).toBe(5);

    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });

    await waitFor(() => {
      const block = getProgram().bb!.weeks[0].sessions[0].blocks[0];
      expect(block.character).toBeUndefined();
      expect(block.sets[0].reps).toBe(10);
      expect(block.sets[0].rir).toBe(2);
      expect(block.sets[0].weight).toBe(100);
      expect(block.comment).toBeUndefined();
    });
  });
});

describe('WeeklyProgressionCard в шаге «Недели»', () => {
  it('ББ-программа: недельная динамика показывает тоннаж, средний RIR, e1RM и итоги', () => {
    const program = makeBBProgram('weekly-bb');
    setStep(program, 'weeks');
    const { container } = renderEditor(program);

    const card = container.querySelector('[data-weekly-metrics]');
    expect(card).toBeTruthy();
    const text = card!.textContent ?? '';
    expect(text).toContain('Динамика по неделям');
    // Неделя 1: 2×100×10 = 2000 кг; Epley+RIR 100*(1+(10+2)/30)=140.0; RIR 2.0
    expect(text).toContain('Неделя 1');
    expect(text).toContain('тоннаж: 2000 кг');
    expect(text).toContain('средний RIR: 2.0');
    expect(text).toContain('лучший e1RM: 140.0 кг');
    // Неделя 2: deload-бейдж, 2×60×8 = 960 кг
    expect(text).toContain('Неделя 2');
    expect(text).toContain('делод');
    expect(text).toContain('тоннаж: 960 кг');
    // Итоги
    expect(text).toContain('Суммарный тоннаж: 2960 кг');
    expect(text).toContain('Лучший e1RM (Epley+RIR): 140.0 кг');
  });

  it('PL-программа: недельной карточки тоннажа/e1RM нет', () => {
    const program = makePlProgram('weekly-pl');
    setStep(program, 'weeks');
    const { container } = renderEditor(program);
    expect(container.querySelector('[data-weekly-metrics]')).toBeNull();
  });

  it('hybrid форма 2: пометка «ББ-часть…» и итоги по ББ-части; embedded — обычные итоги', () => {
    const hybrid = createBlank('hybrid');
    hybrid.meta.id = 'weekly-hybrid-partial';
    hybrid.meta.createdAt = '2026-01-01T00:00:00.000Z';
    hybrid.meta.direction = 'hybrid';
    hybrid.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    hybrid.hybrid!.plInBbWeeks = false;
    hybrid.hybrid!.bbWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 'h-s1',
            name: 'День 1',
            focus: 'chest',
            blocks: [
              {
                id: 'h-b1',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 10, rir: 2, weight: 100 }],
              },
            ],
          },
        ],
      },
    ];

    const partialView = render(<WeeklyProgressionCard program={hybrid} />);
    const partialText = partialView.container.querySelector('[data-weekly-metrics]')?.textContent ?? '';
    expect(partialText).toContain('ББ-часть (ПЛ-сила в цикле не входит)');
    expect(partialText).toContain('Итого по ББ-части');
    expect(partialText).not.toContain('Суммарный тоннаж');
    partialView.unmount();

    const embeddedProgram: UserProgram = {
      ...hybrid,
      hybrid: { ...hybrid.hybrid!, plInBbWeeks: true },
    };
    const embeddedView = render(<WeeklyProgressionCard program={embeddedProgram} />);
    const embeddedText = embeddedView.container.querySelector('[data-weekly-metrics]')?.textContent ?? '';
    expect(embeddedText).not.toContain('ББ-часть (ПЛ-сила в цикле не входит)');
    expect(embeddedText).toContain('Суммарный тоннаж');
    embeddedView.unmount();
  });

  it('дебаунс 250 мс: 52 недели не пересчитываются на каждую быструю правку, после паузы — обновляются', () => {
    vi.useFakeTimers();
    try {
      const weeks: UserWeek[] = Array.from({ length: 52 }, (_, wi) => ({
        week: wi + 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: `perf-s-${wi}`,
            name: 'День 1',
            focus: 'chest',
            dayOfWeek: 0,
            blocks: [
              {
                id: `perf-b-${wi}`,
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 10, rir: 2, weight: 100, restSec: 90 }],
              },
            ],
          },
        ],
      }));
      const base = makeBBProgram('weekly-perf-52', { weeks });
      weeklyMetricsSpy.mockClear();
      const view = render(<WeeklyProgressionCard program={base} />);
      // Первый рендер синхронный: таблица и метрики на месте сразу
      expect(screen.getByTestId('weekly-progression-card')).toBeInTheDocument();
      expect(weeklyMetricsSpy).toHaveBeenCalledTimes(1);

      let current = base;
      for (let i = 1; i <= 5; i += 1) {
        const nextWeeks = current.bb!.weeks.map((w, wi) =>
          wi === 0
            ? {
                ...w,
                sessions: w.sessions.map((s) => ({
                  ...s,
                  blocks: s.blocks.map((b) => ({
                    ...b,
                    sets: b.sets.map((st) => ({ ...st, reps: 10 + i })),
                  })),
                })),
              }
            : w,
        );
        current = { ...current, bb: { ...current.bb!, weeks: nextWeeks } };
        view.rerender(<WeeklyProgressionCard program={current} />);
        act(() => {
          vi.advanceTimersByTime(40);
        });
      }
      // 5 быстрых правок за 200 мс — полный пересчёт не запускался
      expect(weeklyMetricsSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('weekly-progression-card').textContent).toContain('лучший e1RM: 140.0 кг');

      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(weeklyMetricsSpy).toHaveBeenCalledTimes(2);
      // 15×RIR2×100: 100*(1+(15+2)/30)=156.7
      expect(screen.getByTestId('weekly-progression-card').textContent).toContain('лучший e1RM: 156.7 кг');
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
