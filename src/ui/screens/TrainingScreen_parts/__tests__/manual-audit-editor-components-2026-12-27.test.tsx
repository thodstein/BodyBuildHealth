/**
 * manual-audit-editor-components-2026-12-27.test.tsx — регрессы аудита ручного планировщика:
 *  1. «VBT→кг» передаёт в движок имя упражнения блока (bench/deadlift/fallback squat),
 *     а не мышечную группу;
 *  2. «Копировать RIR/темп/отдых/холд с 1-го» реально копирует RIR;
 *  3. ProgramStrengthScore не показывает NaN/100 на неделе без тренировок;
 *  4. «?» в ManualHeader, шаблоны ПЛ-дней, «Заполнить пустые» и кнопки ротации ≥44px.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PLEditor, SetEditor } from '../ProgramEditorComponents';
import { ProgramStrengthScore } from '../ProgramExtras';
import { ManualHeader } from '../ManualUI';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { suggestWeightFromVelocity } from '../../../../engines/manual-constructor/manual-progression.engine';
import { findRotationAlternatives } from '../../../../engines/exercise-substitution.engine';
import type { PLProgramBody, PLWeek, UserProgram, UserSet } from '../../../../engines/user-program/user-program.types';

function makeVelocitySets(): UserSet[] {
  return [{ reps: 8, rir: 2, weight: 100, weightMode: 'velocity', velocityMs: 0.7 }];
}

function renderVelocitySet(exerciseName: string | undefined, muscle: string): UserSet[] {
  const onChange = vi.fn();
  render(
    <SetEditor
      sets={makeVelocitySets()}
      onChange={onChange}
      muscle={muscle}
      exerciseName={exerciseName}
      workMax={{ chest: 120, back: 120 }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /VBT→кг/ }));
  return onChange.mock.calls.at(-1)?.[0] as UserSet[];
}

describe('SetEditor «VBT→кг»: профиль лифта по имени упражнения', () => {
  it('«Жим штанги лёжа» получает bench-профиль, а не squat (как было при muscle="chest")', () => {
    const bench = suggestWeightFromVelocity('Жим штанги лёжа', 0.7, 100, { reps: 8, rir: 2 });
    const byMuscle = suggestWeightFromVelocity('chest', 0.7, 100, { reps: 8, rir: 2 });
    expect(bench).toBeTruthy();
    expect(byMuscle).toBeTruthy();
    expect(bench!.suggested).not.toBe(byMuscle!.suggested);

    const next = renderVelocitySet('Жим штанги лёжа', 'chest');
    expect(next[0].weight).toBe(bench!.suggested);
    expect(next[0].weightMode).toBe('velocity');
  });

  it('«Становая тяга» получает deadlift-профиль', () => {
    const deadlift = suggestWeightFromVelocity('Становая тяга', 0.7, 100, { reps: 8, rir: 2 });
    const squat = suggestWeightFromVelocity('', 0.7, 100, { reps: 8, rir: 2 });
    expect(deadlift).toBeTruthy();
    expect(deadlift!.suggested).not.toBe(squat!.suggested);

    const next = renderVelocitySet('Становая тяга', 'back');
    expect(next[0].weight).toBe(deadlift!.suggested);
    expect(next[0].weightMode).toBe('velocity');
  });

  it('неизвестное имя сохраняет прежний squat-fallback', () => {
    const squat = suggestWeightFromVelocity('', 0.7, 100, { reps: 8, rir: 2 });
    const unknown = suggestWeightFromVelocity('Тяга верхнего блока', 0.7, 100, { reps: 8, rir: 2 });
    expect(squat).toBeTruthy();
    expect(unknown!.suggested).toBe(squat!.suggested);

    const next = renderVelocitySet('Тяга верхнего блока', 'back');
    expect(next[0].weight).toBe(squat!.suggested);
  });

  it('BlockList пробрасывает exerciseName блока в SetEditor, а SetEditor — в движок', () => {
    const src = readFileSync('src/ui/screens/TrainingScreen_parts/ProgramEditorComponents.tsx', 'utf8');
    const setEditorCall = src.match(/<SetEditor\b[\s\S]{0,400}?\/>/)?.[0] ?? '';
    expect(setEditorCall).toContain('exerciseName={b.exerciseName}');
    expect(src).toMatch(/suggestWeightFromVelocity\(\s*exerciseName/);
  });
});

describe('SetEditor: «Копировать RIR/темп/отдых/холд с 1-го»', () => {
  it('копирует RIR вместе с темпом, отдыхом и холдом (повторы → 1 при холде)', () => {
    const onChange = vi.fn();
    const sets: UserSet[] = [
      { reps: 5, rir: 3, weight: 80, tempo: '3-1-1', restSec: 120, holdSeconds: 30 },
      { reps: 8, rir: 1, weight: 70, tempo: '1-0-1', restSec: 60 },
    ];
    render(<SetEditor sets={sets} onChange={onChange} muscle="chest" workMax={{ chest: 120 }} />);
    fireEvent.click(screen.getByRole('button', { name: /Копировать RIR\/темп\/отдых\/холд с 1-го/ }));

    const next = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(next[1].rir).toBe(3);
    expect(next[1].tempo).toBe('3-1-1');
    expect(next[1].restSec).toBe(120);
    expect(next[1].holdSeconds).toBe(30);
    expect(next[1].reps).toBe(1);
    expect(next[0].rir).toBe(3);
  });

  it('без холда в первом сете копирует RIR/темп/отдых и не трогает повторы', () => {
    const onChange = vi.fn();
    const sets: UserSet[] = [
      { reps: 5, rir: 4, weight: 80, tempo: '2-0-1', restSec: 90 },
      { reps: 8, rir: 1, weight: 70, tempo: '3-0-1', restSec: 60, holdSeconds: 15 },
    ];
    render(<SetEditor sets={sets} onChange={onChange} muscle="chest" workMax={{ chest: 120 }} />);
    fireEvent.click(screen.getByRole('button', { name: /Копировать RIR\/темп\/отдых\/холд с 1-го/ }));

    const next = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(next[1].rir).toBe(4);
    expect(next[1].tempo).toBe('2-0-1');
    expect(next[1].restSec).toBe(90);
    expect(next[1].holdSeconds).toBeUndefined();
    expect(next[1].reps).toBe(8);
  });
});

function makeProgram(weeks: NonNullable<UserProgram['bb']>['weeks']): UserProgram {
  return {
    meta: {
      id: 'prog_audit',
      title: 'Тест',
      author: '',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 3,
      weeks: weeks.length,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      weeks,
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
    },
  } as UserProgram;
}

describe('ProgramStrengthScore: неделя без тренировок не даёт NaN/100', () => {
  it('пустая неделя (0 сессий) не рендерит score и не содержит NaN', () => {
    const program = makeProgram([{ week: 1, phase: 'accumulation', deload: false, sessions: [] }]);
    const { container } = render(<ProgramStrengthScore program={program} dir="bb" />);
    expect(container.textContent || '').not.toContain('NaN');
    expect(container.firstChild).toBeNull();
  });

  it('неделя с тренировкой показывает конечный score без NaN', () => {
    const program = makeProgram([
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 'ses_1',
            name: 'День A',
            dayOfWeek: 0,
            focus: '',
            blocks: [
              {
                id: 'blk_1',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 8, rir: 2, weight: 60 }],
              },
            ],
          },
        ],
      },
    ]);
    const { container } = render(<ProgramStrengthScore program={program} dir="bb" />);
    expect(container.textContent).toMatch(/\d+\/100/);
    expect(container.textContent || '').not.toContain('NaN');
  });
});

function expectMinHeight(el: HTMLElement | null, label: string, min = 44) {
  expect(el, `нет элемента: ${label}`).toBeTruthy();
  expect(Number.parseFloat(el!.style.minHeight || '0'), `${label}: minHeight`).toBeGreaterThanOrEqual(min);
}

function plBody(weeks: PLWeek[]): PLProgramBody {
  return {
    direction: 'pl',
    sourceCycleId: null,
    customWeeks: weeks,
    schedule: [],
    weakPoints: [],
    notes: '',
    workMax: {},
  };
}

describe('Тач-цели ≥44px: ManualHeader и ПЛ-редактор', () => {
  it('ManualHeader: «?» — 44×44 и по-прежнему раскрывает пояснение', () => {
    const { container } = render(<ManualHeader title="Тест" subtitle="Подпись" info="Полное пояснение" />);
    const more = container.querySelector('.manual-head-more') as HTMLElement | null;
    expect(more).toBeTruthy();
    expect(Number.parseFloat(more!.style.width)).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(more!.style.height)).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(more!.style.minWidth)).toBeGreaterThanOrEqual(44);
    expectMinHeight(more, 'manual-head-more');
    expect(more!.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more!);
    expect(more!.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-manual-head-info]')?.textContent).toContain('Полное пояснение');
  });

  it('PLEditor: шаблоны дней и «Заполнить пустые» — minHeight ≥44', () => {
    const weeks: PLWeek[] = [1, 2].map((week) => ({
      week,
      phase: 'accumulation',
      deload: false,
      days: [{ name: 'День 1', dayOfWeek: 0, exercises: [] }],
    }));
    const { container } = render(
      <ConfirmDialogProvider>
        <PLEditor body={plBody(weeks)} onChange={() => undefined} />
      </ConfirmDialogProvider>,
    );
    const templateButtons = Array.from(container.querySelectorAll<HTMLElement>('.editor-pl-day-tpl'));
    expect(templateButtons.length).toBeGreaterThan(0);
    for (const btn of templateButtons) expectMinHeight(btn, 'шаблон ПЛ-дня');
    expectMinHeight(container.querySelector('.editor-fill-empty') as HTMLElement | null, 'Заполнить пустые');
  });

  it('PLEditor: кнопки ротации устаревших упражнений — minHeight ≥44', () => {
    const weeks: PLWeek[] = [1, 2, 3, 4].map((week) => ({
      week,
      phase: 'accumulation',
      deload: false,
      days: [
        {
          name: 'День 1',
          dayOfWeek: 0,
          exercises: [
            {
              name: 'Жим штанги лёжа',
              lift: 'bench',
              muscle: 'chest',
              sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
            },
          ],
        },
      ],
    }));
    const expected = findRotationAlternatives('Жим штанги лёжа', 4);
    expect(expected.length).toBeGreaterThan(0);

    render(
      <ConfirmDialogProvider>
        <PLEditor body={plBody(weeks)} onChange={() => undefined} />
      </ConfirmDialogProvider>,
    );
    const title = screen.getByText(/Ротация ПЛ — устаревшие упражнения/);
    const card = title.parentElement as HTMLElement;
    const buttons = Array.from(card.querySelectorAll<HTMLElement>('button'));
    expect(buttons.length).toBe(expected.length);
    for (const btn of buttons) expectMinHeight(btn, 'кнопка ротации ПЛ');
  });
});
