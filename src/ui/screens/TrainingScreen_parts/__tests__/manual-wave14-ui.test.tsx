/**
 * manual-wave14-ui.test.tsx — волна 14: UX/доступность ручного планировщика:
 *  - визард: цель направления PL/hybrid/ARM показывает RU-подпись (не «—» и не сырой id)
 *    в селекте шага 2, сводке и превью; id цели для meta.goal не меняются;
 *    при переключении на ББ прежние 6 целей и поведение сохраняются;
 *  - BulkApplyCard: чипы специализации (1-2 мышцы, aria-pressed), выбранная область
 *    в шапке, подсказка про Ctrl+Z, aria-label и minHeight 44 у кнопок-действий,
 *    пустой выбор → тост-предупреждение;
 *  - RirWaveChart: role="img" и aria-label по фактической волне RIR;
 *  - QualityScorePanel: мышцы в бейджах/подсказках по-русски (raw ключ только в data-muscle).
 */
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ManualProgramWizard, type WizardDirection, type WizardStep } from '../ManualProgramWizard';
import { BulkApplyCard } from '../BulkApplyCard';
import { QualityScorePanel, RirWaveChart } from '../ProgramEditorPanels2';
import { DEFAULT_PROFILE } from '../training-profile';
import { createBlank } from '../../../../engines/user-program/program-store';
import { getVolumeLandmarks } from '../../../../engines/volume-landmarks.engine';
import type { UserBlock, UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/* ─── Визард ─── */

function WizardHarness() {
  const [step, setStep] = useState<WizardStep>(1);
  const [direction, setDirection] = useState<WizardDirection>('bb');
  const [goal, setGoal] = useState('hypertrophy');
  const [level, setLevel] = useState('intermediate');
  const [days, setDays] = useState(4);
  const [weeks, setWeeks] = useState(8);
  return (
    <ManualProgramWizard
      open
      embedded
      step={step}
      direction={direction}
      goal={goal}
      level={level}
      days={days}
      weeks={weeks}
      pro={false}
      onClose={() => {}}
      onStep={setStep}
      onDirection={(d, defaultGoal) => {
        setDirection(d);
        setGoal(defaultGoal);
      }}
      onGoal={setGoal}
      onLevel={setLevel}
      onDays={setDays}
      onWeeks={setWeeks}
      onCreate={() => {}}
    />
  );
}

describe('ManualProgramWizard: цель направления — RU-подпись', () => {
  it('PL/hybrid/ARM показывают RU-подпись в селекте, сводке и превью; ББ сохраняет прежние цели', () => {
    render(<WizardHarness />);

    // ── PL: поле disabled, но показывает RU-подпись вместо «—» ──
    fireEvent.click(screen.getByRole('button', { name: /Пауэрлифтинг/ }));
    fireEvent.click(screen.getByText('Далее →'));
    let goalField = screen.getByLabelText('Цель программы');
    expect(goalField).toBeDisabled();
    expect(goalField.textContent).toContain('Пауэрлифтинг');
    expect(goalField.textContent).not.toContain('—');
    expect(goalField.textContent).not.toContain('powerlifting');
    let summary = document.querySelector('.manual-wiz-summary') as HTMLElement;
    expect(summary.querySelector('[data-goal-label]')?.textContent).toBe('🏆 Пауэрлифтинг');
    expect(summary.textContent).toContain('Пауэрлифтинг');
    expect(summary.textContent).not.toContain('powerlifting');
    // Превью ПЛ — тоже RU-подпись цели
    fireEvent.click(screen.getByText('Далее →'));
    expect(document.querySelector('.manual-wiz-preview')?.textContent).toContain('🎯 Цель: 🏆 Пауэрлифтинг');
    fireEvent.click(screen.getByText('← Назад'));
    fireEvent.click(screen.getByText('← Назад'));

    // ── hybrid (Powerbuilder) ──
    fireEvent.click(screen.getByRole('button', { name: /Powerbuilder/ }));
    fireEvent.click(screen.getByText('Далее →'));
    goalField = screen.getByLabelText('Цель программы');
    expect(goalField.textContent).toContain('Пауэрбилдинг');
    expect(goalField.textContent).not.toContain('—');
    expect(goalField.textContent).not.toContain('powerbuilding');
    summary = document.querySelector('.manual-wiz-summary') as HTMLElement;
    expect(summary.querySelector('[data-goal-label]')?.textContent).toBe('⚡ Пауэрбилдинг (сила + масса)');
    expect(summary.textContent).not.toContain('powerbuilding');
    fireEvent.click(screen.getByText('← Назад'));

    // ── ARM ──
    fireEvent.click(screen.getByRole('button', { name: /Арм-программа/ }));
    fireEvent.click(screen.getByText('Далее →'));
    goalField = screen.getByLabelText('Цель программы');
    expect(goalField.textContent).toContain('Сила');
    expect(goalField.textContent).not.toContain('—');
    expect(goalField.textContent).not.toContain('strength');
    summary = document.querySelector('.manual-wiz-summary') as HTMLElement;
    expect(summary.querySelector('[data-goal-label]')?.textContent).toBe('🏋️ Сила');
    expect(summary.textContent).not.toContain('strength');
    fireEvent.click(screen.getByText('Далее →'));
    expect(document.querySelector('.manual-wiz-preview')?.textContent).toContain('🎯 Цель: 🏋️ Сила');
    fireEvent.click(screen.getByText('← Назад'));
    fireEvent.click(screen.getByText('← Назад'));

    // ── ББ: прежние 6 целей и выбор работают как раньше ──
    fireEvent.click(screen.getByRole('button', { name: /Бодибилдинг/ }));
    fireEvent.click(screen.getByText('Далее →'));
    goalField = screen.getByLabelText('Цель программы');
    expect(goalField.textContent).toContain('Мышечная масса');
    fireEvent.click(goalField);
    const optionTexts = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(optionTexts.some((t) => t.includes('Сушка'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('Рекомпозиция'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('Поддержание'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('Сила + Масса'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('Атлетизм'))).toBe(true);
    expect(optionTexts.some((t) => t.includes('Пауэрлифтинг'))).toBe(false);
    fireEvent.click(screen.getByRole('option', { name: /Сушка/ }));
    expect(goalField.textContent).toContain('Сушка');
    expect(document.querySelector('.manual-wiz-summary [data-goal-label]')?.textContent).toBe('✂️ Сушка');
  });

  it('выбор направления отдаёт прежние id цели (powerlifting/powerbuilding/strength/hypertrophy)', () => {
    const onDirection = vi.fn();
    render(
      <ManualProgramWizard
        open
        embedded
        step={1}
        direction="bb"
        goal="hypertrophy"
        level="intermediate"
        days={4}
        weeks={8}
        pro={false}
        onClose={vi.fn()}
        onStep={vi.fn()}
        onDirection={onDirection}
        onGoal={vi.fn()}
        onLevel={vi.fn()}
        onDays={vi.fn()}
        onWeeks={vi.fn()}
        onCreate={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Пауэрлифтинг/ }));
    fireEvent.click(screen.getByRole('button', { name: /Powerbuilder/ }));
    fireEvent.click(screen.getByRole('button', { name: /Арм-программа/ }));
    fireEvent.click(screen.getByRole('button', { name: /Бодибилдинг/ }));
    expect(onDirection.mock.calls).toEqual([
      ['pl', 'powerlifting'],
      ['hybrid', 'powerbuilding'],
      ['arm', 'strength'],
      ['bb', 'hypertrophy'],
    ]);
  });
});

/* ─── BulkApplyCard ─── */

function makeSpecProgram(): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'wave14-bulk';
  p.meta.level = 'intermediate';
  p.meta.weeks = 5;
  p.meta.daysPerWeek = 2;
  const mkWeek = (week: number): UserWeek => ({
    week,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `w${week}-s1`,
        name: 'День 1',
        focus: 'chest',
        blocks: [
          {
            id: `w${week}-b-chest`,
            type: 'compound',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: Array.from({ length: 3 }, () => ({ reps: 8, rir: 2, weight: 80 })),
          } as UserBlock,
          {
            id: `w${week}-b-delt`,
            type: 'isolation',
            exerciseName: 'Махи гантелями в стороны',
            muscle: 'delt_mid',
            role: 'accessory',
            sets: Array.from({ length: 3 }, () => ({ reps: 12, rir: 2, weight: 12 })),
          } as UserBlock,
        ],
      },
      {
        id: `w${week}-s2`,
        name: 'День 2',
        focus: 'shoulders',
        blocks: [
          {
            id: `w${week}-b-shoulders`,
            type: 'compound',
            exerciseName: 'Жим штанги стоя',
            muscle: 'shoulders',
            role: 'primary',
            sets: Array.from({ length: 8 }, () => ({ reps: 8, rir: 2, weight: 40 })),
          } as UserBlock,
        ],
      },
    ],
  });
  p.bb!.weeks = Array.from({ length: 5 }, (_, i) => mkWeek(i + 1));
  return p;
}

describe('BulkApplyCard: чипы специализации, область и доступность', () => {
  it('пустой выбор → тост; 1-2 мышцы чипами; третий не выбирается; «Применить» растит цель и даёт тост с диапазоном', () => {
    const program = makeSpecProgram();
    const onChange = vi.fn();
    const showToast = vi.fn();
    const { container } = render(<BulkApplyCard program={program} onChange={onChange} showToast={showToast} />);

    // Область применения и подсказка про отмену видны сразу
    expect(container.querySelector('[data-bulk-scope]')?.textContent).toBe('Область: все недели');
    expect(container.querySelector('[data-bulk-undo-hint]')?.textContent).toContain('Ctrl+Z');

    // Чипы — только валидные для движка мышцы, с RU-подписями и aria-pressed
    const chips = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-spec-muscle]'));
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(getVolumeLandmarks(program.meta.level, chip.dataset.specMuscle ?? '')).not.toBeNull();
      expect(chip.getAttribute('aria-pressed')).toBe('false');
      expect(chip.getAttribute('aria-label')).toBeTruthy();
      expect(chip.style.minHeight).toBe('44px');
    }
    expect(chips.some((c) => c.textContent?.includes('Грудь'))).toBe(true);
    expect(chips.some((c) => c.textContent?.includes('Задняя дельта'))).toBe(true);

    // Пустой выбор — предупреждение, программа не меняется
    const apply = container.querySelector<HTMLButtonElement>('[data-bulk-action="spec-apply"]')!;
    expect(apply).toBeTruthy();
    expect(apply.textContent).toBe('Применить');
    fireEvent.click(apply);
    expect(showToast).toHaveBeenLastCalledWith('⚠ Укажите 1-2 мышцы');
    expect(onChange).not.toHaveBeenCalled();

    const chest = screen.getByRole('button', { name: 'Грудь' });
    const deltMid = screen.getByRole('button', { name: 'Средняя дельта' });
    const glutes = screen.getByRole('button', { name: 'Ягодицы' });
    fireEvent.click(chest);
    fireEvent.click(deltMid);
    expect(chest.getAttribute('aria-pressed')).toBe('true');
    expect(deltMid.getAttribute('aria-pressed')).toBe('true');

    // Третий чип не выбирается (максимум 2)
    fireEvent.click(glutes);
    expect(glutes.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('[data-spec-muscle][aria-pressed="true"]').length).toBe(2);
    expect(showToast).toHaveBeenLastCalledWith('⚠ Максимум 2 мышцы — снимите одну, чтобы выбрать другую');

    fireEvent.click(apply);
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as UserProgram;
    expect(next.meta.specialization).toEqual(['chest', 'delt_mid']);
    const chestBefore = program.bb!.weeks[0].sessions[0].blocks.find((b) => b.id === 'w1-b-chest')!;
    const chestAfter = next.bb!.weeks[0].sessions[0].blocks.find((b) => b.id === 'w1-b-chest')!;
    expect(chestAfter.sets.length).toBeGreaterThan(chestBefore.sets.length);
    const shouldersAfter = next.bb!.weeks[0].sessions[1].blocks.find((b) => b.id === 'w1-b-shoulders')!;
    expect(shouldersAfter.sets.length).toBeLessThan(8);
    const toast = String(showToast.mock.calls.at(-1)?.[0] ?? '');
    expect(toast).toContain('нед 1-5');
    expect(toast).toContain('Грудь');
    expect(toast).not.toContain('chest');
  });

  it('выбор диапазона недель: область в шапке и применение только к выбранным неделям', () => {
    const program = makeSpecProgram();
    const onChange = vi.fn();
    const showToast = vi.fn();
    const { container } = render(<BulkApplyCard program={program} onChange={onChange} showToast={showToast} />);

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    const start = screen.getByLabelText('Начало диапазона недель') as HTMLInputElement;
    const end = screen.getByLabelText('Конец диапазона недель') as HTMLInputElement;
    fireEvent.change(start, { target: { value: '2' } });
    fireEvent.change(end, { target: { value: '4' } });
    expect(start.value).toBe('2');
    expect(end.value).toBe('4');
    expect(container.querySelector('[data-bulk-scope]')?.textContent).toBe('Область: нед 2–4');

    fireEvent.click(screen.getByRole('button', { name: 'Грудь' }));
    fireEvent.click(container.querySelector('[data-bulk-action="spec-apply"]') as HTMLElement);
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as UserProgram;
    // Неделя 1 и 5 вне диапазона — без изменений
    expect(next.bb!.weeks[0].sessions[0].blocks.find((b) => b.id === 'w1-b-chest')!.sets).toHaveLength(3);
    expect(next.bb!.weeks[4].sessions[0].blocks.find((b) => b.id === 'w5-b-chest')!.sets).toHaveLength(3);
    // Недели 2–4 — цель получила объём
    for (const wi of [1, 2, 3]) {
      const chest = next.bb!.weeks[wi].sessions[0].blocks.find((b) => b.id === `w${wi + 1}-b-chest`)!;
      expect(chest.sets.length).toBeGreaterThan(3);
    }
    const toast = String(showToast.mock.calls.at(-1)?.[0] ?? '');
    expect(toast).toContain('нед 2-4');
  });

  it('taper: подпись, подсказка и тост честно про финальные недели программы, а не про выбранный диапазон', () => {
    const program = makeSpecProgram();
    const onChange = vi.fn();
    const showToast = vi.fn();
    const { container } = render(<BulkApplyCard program={program} onChange={onChange} showToast={showToast} />);

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    const end = screen.getByLabelText('Конец диапазона недель') as HTMLInputElement;
    fireEvent.change(end, { target: { value: '2' } });
    expect(container.querySelector('[data-bulk-scope]')?.textContent).toBe('Область: нед 1–2');

    const taperBtn = container.querySelector<HTMLButtonElement>('[data-bulk-action="taper-apply"]')!;
    expect(taperBtn.textContent).toBe('Применить taper');
    const label = taperBtn.getAttribute('aria-label') ?? '';
    expect(label).toContain('Применить taper');
    expect(label).toContain('финальные 2 нед');
    expect(label).toContain('вне выбранной области');
    expect(label).not.toContain('1–2');
    expect(label).not.toContain('нед 1');
    const hint = container.querySelector('[data-taper-hint]')?.textContent ?? '';
    expect(hint).toContain('финальные 2 нед');
    expect(hint).toContain('не выбранный диапазон');

    fireEvent.click(taperBtn);
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as UserProgram;
    // Taper режет финальные недели 4–5, а не выбранную область 1–2
    expect(next.bb!.weeks[0].taperApplied).toBeUndefined();
    expect(next.bb!.weeks[1].taperApplied).toBeUndefined();
    expect(next.bb!.weeks[3].taperApplied).toBe(true);
    expect(next.bb!.weeks[4].taperApplied).toBe(true);
    const toast = String(showToast.mock.calls.at(-1)?.[0] ?? '');
    expect(toast).toContain('финальные 2 нед программы');
    expect(toast).toContain('нед 4–5');
    expect(toast).toContain('вне выбранной области');
    expect(toast).not.toContain('нед 1-2');
  });

  it('кнопки-действия имеют aria-label и minHeight 44', () => {
    const { container } = render(<BulkApplyCard program={makeSpecProgram()} onChange={vi.fn()} showToast={vi.fn()} />);
    for (const action of ['progression-apply', 'dup-apply', 'spec-apply', 'taper-apply', 'inherit']) {
      const btn = container.querySelector<HTMLButtonElement>(`[data-bulk-action="${action}"]`);
      expect(btn, `нет кнопки ${action}`).toBeTruthy();
      expect(btn!.getAttribute('aria-label') ?? '').not.toBe('');
      expect(btn!.style.minHeight).toBe('44px');
    }
    const allButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
    for (const btn of allButtons) {
      expect(btn.getAttribute('aria-label') ?? '', `кнопка без aria-label: ${btn.textContent}`).not.toBe('');
    }
    const techBtn = container.querySelector<HTMLButtonElement>('[data-bulk-action^="tech-"]')!;
    expect(techBtn.style.minHeight).toBe('44px');
    const charBtn = container.querySelector<HTMLButtonElement>('[data-bulk-action="char-тяж"]')!;
    expect(charBtn.style.minHeight).toBe('44px');
    expect(charBtn.getAttribute('aria-label')).toContain('Тяж. день');
  });
});

/* ─── RirWaveChart ─── */

function makeRirProgram(): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'wave14-rir';
  p.meta.goal = 'hypertrophy';
  p.meta.level = 'intermediate';
  p.meta.weeks = 4;
  p.meta.daysPerWeek = 1;
  const rirs = [3, 2, 1, 2];
  p.bb!.weeks = rirs.map((rir, i) => ({
    week: i + 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `rir-s-${i}`,
        name: 'День 1',
        focus: '',
        blocks: [
          {
            id: `rir-b-${i}`,
            type: 'compound',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: [{ reps: 8, rir, weight: 70 }],
          },
        ],
      },
    ],
  }));
  return p;
}

function makeRirProgramWith(rirs: Array<number | undefined>): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'wave14-rir-mixed';
  p.meta.goal = 'hypertrophy';
  p.meta.level = 'intermediate';
  p.meta.weeks = rirs.length;
  p.meta.daysPerWeek = 1;
  p.bb!.weeks = rirs.map((rir, i) => ({
    week: i + 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `rir-m-s-${i}`,
        name: 'День 1',
        focus: '',
        blocks: [
          {
            id: `rir-m-b-${i}`,
            type: 'compound',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: [rir === undefined ? { reps: 8, weight: 70 } : { reps: 8, rir, weight: 70 }],
          },
        ],
      },
    ],
  }));
  return p;
}

describe('RirWaveChart: доступная подпись по фактическим данным', () => {
  it('role="img" и aria-label с числом недель и диапазоном RIR', () => {
    render(<RirWaveChart program={makeRirProgram()} />);
    const chart = screen.getByRole('img');
    const label = chart.getAttribute('aria-label') ?? '';
    expect(label).toBe('Волна RIR по неделям: 4 недели, диапазон 1–3');
  });

  it('без RIR у подходов: «нет данных RIR», диапазон не выдумывается, точек нет', () => {
    render(<RirWaveChart program={makeRirProgramWith([undefined, undefined, undefined, undefined])} />);
    const chart = screen.getByRole('img');
    const label = chart.getAttribute('aria-label') ?? '';
    expect(label).toBe('Волна RIR по неделям: нет данных RIR');
    expect(label).not.toContain('диапазон');
    expect(label).not.toContain('2');
    expect(chart.querySelectorAll('circle')).toHaveLength(0);
    expect(chart.querySelector('path[stroke="#00e68a"]')).toBeNull();
  });

  it('смешанные недели: диапазон только по реальным RIR, точка недели без RIR не рисуется', () => {
    render(<RirWaveChart program={makeRirProgramWith([3, undefined, undefined, undefined])} />);
    const chart = screen.getByRole('img');
    const label = chart.getAttribute('aria-label') ?? '';
    expect(label).toContain('диапазон 3–3');
    expect(label).not.toContain('2');
    expect(chart.querySelectorAll('circle')).toHaveLength(1);
    expect(chart.querySelector('[data-rir-point="0"]')).toBeTruthy();
    expect(chart.querySelector('[data-rir-point="1"]')).toBeNull();
  });
});

/* ─── QualityScorePanel ─── */

describe('QualityScorePanel: русские подписи мышц', () => {
  it('delt_rear показывается как «Задняя дельта» в тексте и title; raw ключ остаётся в data-muscle', () => {
    const program = createBlank('bb');
    program.meta.direction = 'bb';
    const { container } = render(
      <QualityScorePanel
        program={program}
        level="intermediate"
        tprofile={DEFAULT_PROFILE}
        labMrvMult={1}
        quality={
          {
            score: 80,
            grade: 'B',
            issues: [],
            perMuscle: [
              { muscle: 'delt_rear', peakSets: 8, mev: 4, mav: 8, mrv: 14, status: 'optimal' },
              { muscle: 'chest', peakSets: 12, mev: 8, mav: 14, mrv: 20, status: 'optimal' },
              { muscle: 'custom_unknown', peakSets: 3, mev: 4, mav: 6, mrv: 8, status: 'low' },
            ],
          } as any
        }
      />,
    );
    const badge = container.querySelector<HTMLElement>('[data-muscle="delt_rear"]');
    expect(badge).toBeTruthy();
    expect(badge!.textContent).toContain('Задняя дельта');
    expect(badge!.textContent).not.toContain('delt_rear');
    expect(badge!.getAttribute('title')).toContain('Задняя дельта');
    expect(badge!.getAttribute('title')).not.toContain('delt_rear');
    expect(container.textContent).toContain('Задняя дельта');
    expect(container.textContent).not.toContain('delt_rear');
    expect(container.textContent).toContain('80/100 B');
    // Известная мышца — по-русски, неизвестный ключ остаётся как есть
    expect(container.querySelector('[data-muscle="chest"]')?.textContent).toContain('Грудь');
    expect(container.querySelector('[data-muscle="custom_unknown"]')?.textContent).toContain('custom_unknown');
  });

  it('q.issues локализует ключи мышц по границам (delt_rear/chest_upper), неизвестные не трогает', () => {
    const program = createBlank('bb');
    program.meta.direction = 'bb';
    const { container } = render(
      <QualityScorePanel
        program={program}
        level="intermediate"
        tprofile={DEFAULT_PROFILE}
        labMrvMult={1}
        quality={
          {
            score: 68,
            grade: 'C',
            issues: [
              '⚠ delt_rear: пик 12 выше верхнего эвристического ориентира MRV (10) — проверьте восстановление',
              '⬇ chest_upper: средний 4 < MEV (6) — недогруз',
              '⚠ unknown_muscle: тестовая строка',
            ],
            perMuscle: [{ muscle: 'delt_rear', peakSets: 12, mev: 4, mav: 8, mrv: 10, status: 'over' }],
          } as any
        }
      />,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('Задняя дельта');
    expect(text).not.toContain('delt_rear');
    expect(text).toContain('Верх груди');
    expect(text).not.toContain('chest_upper');
    expect(text).toContain('unknown_muscle');
    expect(text).toContain('68/100 C');
    const badge = container.querySelector('[data-muscle="delt_rear"]');
    expect(badge?.textContent).toContain('Задняя дельта');
  });
});
