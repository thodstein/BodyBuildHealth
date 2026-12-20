/**
 * manual-bb-pro-tools-ui.test.tsx — PRO-инструменты ручного ББ/hybrid:
 *  - ManualBbProToolsCard: три сворачиваемые секции (по умолчанию свёрнуты, 44px, aria-expanded),
 *    заглушка для не-BB/пустых недель;
 *  - командировка: неделя/инвентарь/профиль → превью → применение → onChange; повтор — no-op;
 *  - коррекции: упражнение/тип/значение → tempoSpec/сеты/comment; повтор не дублирует маркер;
 *    предупреждение «Все упражнения»; «Взять из ББ-диагностики»;
 *  - калибровка весов: ввод с запятой, «Из дневника», применение, повтор ratio 1, applied=0 → без onChange;
 *  - hybrid обновляет hybrid.bbWeeks, не трогая plRef/workMax;
 *  - кнопки ≥44px, нет select/checkbox, 390px-безопасная вёрстка (без фиксированных ширин > 320).
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ManualBbProToolsCard } from '../ManualBbProToolsCard';
import { createBlank } from '../../../../engines/user-program/program-store';
import { saveSessions } from '../../../../engines/workout-logger.engine';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

const KEYS = ['he_workout_log_v2', 'he_bb_execution_corrections', 'he_bb_gym_profiles_v1', 'he_training_profile'];

function makeWeeks(): UserWeek[] {
  return [1, 2].map((week) => ({
    week,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `s-${week}`,
        name: `День ${week}`,
        focus: 'Upper / Lower',
        blocks: [
          {
            id: `bench-${week}`,
            type: 'compound' as const,
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary' as const,
            sets: [
              { reps: 8, rir: 2, weight: week === 1 ? 80 : 90, weightMode: 'kg' as const, restSec: 120 },
              { reps: 8, rir: 2, weight: week === 1 ? 85 : 95, weightMode: 'kg' as const },
            ],
            warmupSets: [{ load: week === 1 ? 40 : 50, reps: 10 }],
          },
          {
            id: `squat-${week}`,
            type: 'compound' as const,
            exerciseName: 'Присед со штангой на спине',
            muscle: 'quads',
            role: 'primary' as const,
            sets: [{ reps: 6, rir: 2, weight: week === 1 ? 100 : 110, weightMode: 'kg' as const }],
          },
        ],
      },
    ],
  }));
}

function makeBBProgram(): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'bb-pro-tools';
  p.meta.title = 'BB PRO tools';
  p.meta.level = 'intermediate';
  p.meta.weeks = 2;
  p.bb!.weeks = makeWeeks();
  return p;
}

function makeHybridProgram(): UserProgram {
  const p = createBlank('hybrid');
  p.meta.id = 'hybrid-pro-tools';
  p.meta.level = 'intermediate';
  p.hybrid!.bbWeeks = makeWeeks();
  return p;
}

function makeBodyweightOnlyProgram(): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'bb-bodyweight-only';
  p.meta.weeks = 1;
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: 's-1',
          name: 'День 1',
          focus: 'Chest',
          blocks: [
            {
              id: 'pushup-1',
              type: 'compound',
              exerciseName: 'Отжимания от пола',
              muscle: 'chest',
              role: 'primary',
              isBodyweight: true,
              sets: [{ reps: 15, rir: 2, weight: 0, weightMode: 'kg' }],
            },
          ],
        },
      ],
    },
  ];
  return p;
}

function Harness({ initial, onChangeSpy }: { initial: UserProgram; onChangeSpy?: (p: UserProgram) => void }) {
  const [program, setProgram] = useState(initial);
  return (
    <ManualBbProToolsCard
      program={program}
      onChange={(next) => {
        onChangeSpy?.(next);
        setProgram(next);
      }}
      showToast={() => undefined}
    />
  );
}

beforeEach(() => {
  KEYS.forEach((k) => localStorage.removeItem(k));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  KEYS.forEach((k) => localStorage.removeItem(k));
});

describe('ManualBbProToolsCard — оболочка и доступность', () => {
  it('три секции по умолчанию свёрнуты, заголовки 44px с aria-expanded; клик раскрывает', () => {
    const { container } = render(<ManualBbProToolsCard program={makeBBProgram()} onChange={vi.fn()} />);
    expect(container.querySelector('[data-manual-bb-pro-tools]')).toBeTruthy();

    const toggles = [
      container.querySelector('[data-manual-bb-travel-toggle]') as HTMLButtonElement,
      container.querySelector('[data-manual-bb-correction-toggle]') as HTMLButtonElement,
      container.querySelector('[data-manual-bb-weights-toggle]') as HTMLButtonElement,
    ];
    toggles.forEach((btn) => {
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('aria-expanded')).toBe('false');
      expect(btn.style.minHeight).toBe('44px');
    });
    expect(container.querySelector('[data-manual-bb-travel-adapt]')).toBeNull();
    expect(container.querySelector('[data-manual-bb-correction-apply]')).toBeNull();
    expect(container.querySelector('[data-manual-bb-weights-apply]')).toBeNull();

    fireEvent.click(toggles[0]);
    expect(toggles[0].getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-adapt]')).toBeTruthy();
    fireEvent.click(toggles[0]);
    expect(toggles[0].getAttribute('aria-expanded')).toBe('false');
  });

  it('заглушка для не-BB программы и пустых недель', () => {
    const pl = createBlank('pl');
    const first = render(<ManualBbProToolsCard program={pl} onChange={vi.fn()} />);
    expect(first.container.textContent).toContain('Сначала создайте недели BB');
    expect(first.container.querySelector('[data-manual-bb-travel-toggle]')).toBeNull();
    first.unmount();

    const empty = createBlank('bb');
    empty.bb!.weeks = [];
    const second = render(<ManualBbProToolsCard program={empty} onChange={vi.fn()} />);
    expect(second.container.textContent).toContain('Сначала создайте недели BB');
    second.unmount();
  });

  it('все секции раскрыты: все кнопки ≥44px, нет select/checkbox, нет фиксированных ширин > 320', () => {
    const { container } = render(<ManualBbProToolsCard program={makeBBProgram()} onChange={vi.fn()} />);
    for (const key of ['travel', 'correction', 'weights']) {
      fireEvent.click(container.querySelector(`[data-manual-bb-${key}-toggle]`) as HTMLElement);
    }
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();

    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(10);
    for (const b of buttons) {
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }

    const root = container.querySelector('[data-manual-bb-pro-tools]') as HTMLElement;
    expect(root.style.minWidth).toBe('0');
    expect(root.style.maxWidth).toBe('100%');
    const all = Array.from(container.querySelectorAll<HTMLElement>('*'));
    for (const el of all) {
      const w = parseFloat(el.style.width || '');
      const minW = parseFloat(el.style.minWidth || '');
      if (Number.isFinite(w)) expect(w).toBeLessThanOrEqual(320);
      if (Number.isFinite(minW)) expect(minW).toBeLessThanOrEqual(320);
    }
  });
});

describe('TravelWeekCard — командировка', () => {
  it('выбор недели 2 + гантели → превью, применение меняет упражнение/вес, повтор — no-op', () => {
    const initial = makeBBProgram();
    const spy = vi.fn();
    const { container } = render(<Harness initial={initial} onChangeSpy={spy} />);

    fireEvent.click(container.querySelector('[data-manual-bb-travel-toggle]') as HTMLElement);
    expect(container.textContent).toContain('Полный зал');
    expect(container.querySelector('[data-manual-bb-travel-profile="travel_minimal"]')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-manual-bb-travel-week="2"]') as HTMLElement);
    expect(container.querySelector('[data-manual-bb-travel-week="2"]')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(container.querySelector('[data-manual-bb-travel-equip="dumbbell"]') as HTMLElement);
    expect(container.querySelector('[data-manual-bb-travel-equip="dumbbell"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    const preview = container.querySelector('[data-manual-bb-travel-preview]') as HTMLElement;
    expect(preview.getAttribute('data-manual-bb-travel-preview')).toBe('2');

    const adapt = container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement;
    expect(adapt.disabled).toBe(false);
    expect(adapt.textContent).toContain('Адаптировать неделю 2');
    fireEvent.click(adapt);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    // Исходная программа не мутирована.
    expect(initial.bb!.weeks[1].sessions[0].blocks[0].exerciseName).toBe('Жим штанги лёжа');
    // Неделя 1 не тронута.
    expect(next.bb!.weeks[0]).toEqual(initial.bb!.weeks[0]);
    // Неделя 2: жим заменён на гантельный, вес ×0.7.
    const bench = next.bb!.weeks[1].sessions[0].blocks[0];
    expect(bench.exerciseName).toBe('Жим гантелей лёжа');
    expect(bench.sets[0].weight).toBe(63);
    expect(bench.sets[1].weight).toBe(66.5);
    expect(bench.travelAdaptedWeek).toBe(2);
    expect(bench.travelAdaptedEquipment).toEqual(['dumbbell']);
    expect(bench.comment).toContain('✈️ Замена под инвентарь недели 2');

    const ok = container.querySelector('[data-manual-bb-travel-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Неделя 2 адаптирована');

    // Повторный клик с тем же инвентарём: replaced 0, onChange не повторяется.
    fireEvent.click(container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement);
    expect(spy).toHaveBeenCalledTimes(1);
    const info = container.querySelector('[data-manual-bb-travel-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');
    expect(info.textContent).toContain('уже совместима');
  });

  it('чип профиля инвентаря выставляет оборудование профиля (bodyweight + bands)', () => {
    const { container } = render(<ManualBbProToolsCard program={makeBBProgram()} onChange={vi.fn()} />);
    fireEvent.click(container.querySelector('[data-manual-bb-travel-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-travel-profile="travel_minimal"]') as HTMLElement);
    expect(
      container.querySelector('[data-manual-bb-travel-profile="travel_minimal"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-equip="bodyweight"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(container.querySelector('[data-manual-bb-travel-equip="bands"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-manual-bb-travel-equip="barbell"]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(
      (container.querySelector('[data-manual-bb-travel-preview]') as HTMLElement).getAttribute(
        'data-manual-bb-travel-preview',
      ),
    ).toBe('2');
    expect((container.querySelector('[data-manual-bb-travel-adapt]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('ExecutionCorrectionsCard — коррекции выполнения', () => {
  it('темп по упражнению: tempoSpec/сеты/comment; повтор не дублирует маркер; предупреждение «Все упражнения»', () => {
    const initial = makeBBProgram();
    const spy = vi.fn();
    const { container } = render(<Harness initial={initial} onChangeSpy={spy} />);

    fireEvent.click(container.querySelector('[data-manual-bb-correction-toggle]') as HTMLElement);
    expect(container.textContent).toContain('ROM');
    expect(container.textContent).toContain('без структурного флага');

    fireEvent.click(container.querySelector('[data-manual-bb-correction-ex="Жим штанги лёжа"]') as HTMLElement);
    expect(
      container.querySelector('[data-manual-bb-correction-ex="Жим штанги лёжа"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(container.querySelector('[data-manual-bb-correction-type="modifyTempo"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-manual-bb-correction-value]') as HTMLInputElement, {
      target: { value: '3-1-1-0' },
    });
    fireEvent.click(container.querySelector('[data-manual-bb-correction-apply]') as HTMLButtonElement);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    for (const wk of next.bb!.weeks) {
      const bench = wk.sessions[0].blocks[0];
      expect(bench.tempoSpec).toBe('3-1-1-0');
      expect(bench.sets.every((s) => s.tempo === '3-1-1-0')).toBe(true);
      expect(bench.comment).toContain('🧬 PROF темп 3-1-1-0');
      const squat = wk.sessions[0].blocks[1];
      expect(squat.tempoSpec).toBeUndefined();
      expect(squat.comment).toBeUndefined();
    }
    expect(initial.bb!.weeks[0].sessions[0].blocks[0].tempoSpec).toBeUndefined();

    const ok = container.querySelector('[data-manual-bb-correction-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Затронуто упражнений: 2');

    // Повторный клик: onChange не вызывается, маркер не дублируется.
    fireEvent.click(container.querySelector('[data-manual-bb-correction-apply]') as HTMLButtonElement);
    expect(spy).toHaveBeenCalledTimes(1);
    const info = container.querySelector('[data-manual-bb-correction-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');

    const updated = spy.mock.calls[0][0] as UserProgram;
    for (const wk of updated.bb!.weeks) {
      const bench = wk.sessions[0].blocks[0];
      expect((String(bench.comment).match(/🧬 PROF темп 3-1-1-0/g) || []).length).toBe(1);
    }

    // Цель «Все упражнения» — явное предупреждение role=alert.
    fireEvent.click(container.querySelector('[data-manual-bb-correction-ex="__all__"]') as HTMLElement);
    const warn = container.querySelector('[data-manual-bb-correction-allwarning]') as HTMLElement;
    expect(warn).toBeTruthy();
    expect(warn.getAttribute('role')).toBe('alert');
    expect(warn.textContent).toContain('ко ВСЕМ упражнениям');
  });

  it('«Взять из ББ-диагностики»: кнопка видна при сохранённых коррекциях, клик применяет технику только к цели', () => {
    localStorage.setItem(
      'he_bb_execution_corrections',
      JSON.stringify([
        {
          type: 'modifyExecution',
          execCues: ['локти под 45°', 'пауза внизу'],
          targetId: 'bench_bar',
          targetName: 'Жим штанги лёжа',
        },
      ]),
    );
    const spy = vi.fn();
    const { container } = render(<Harness initial={makeBBProgram()} onChangeSpy={spy} />);

    fireEvent.click(container.querySelector('[data-manual-bb-correction-toggle]') as HTMLElement);
    const importBtn = container.querySelector('[data-manual-bb-correction-import]') as HTMLButtonElement;
    expect(importBtn).toBeTruthy();
    expect(importBtn.textContent).toContain('Взять из ББ-диагностики (1)');
    fireEvent.click(importBtn);

    const storedBtn = container.querySelector('[data-manual-bb-correction-stored="0"]') as HTMLButtonElement;
    expect(storedBtn).toBeTruthy();
    fireEvent.click(storedBtn);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    for (const wk of next.bb!.weeks) {
      const bench = wk.sessions[0].blocks[0];
      expect(bench.technique).toContain('локти под 45° · пауза внизу');
      expect(bench.comment).toContain('🧬 PROF локти под 45° · пауза внизу');
      // Цель — только жим; присед не тронут.
      const squat = wk.sessions[0].blocks[1];
      expect(squat.technique).toBeUndefined();
      expect(squat.comment).toBeUndefined();
    }
  });

  it('legacy-коррекция без цели: первый клик — warning role=alert без onChange, повторный — применяет ко всем', () => {
    localStorage.setItem(
      'he_bb_execution_corrections',
      JSON.stringify([{ type: 'modifyExecution', execCues: ['локти под 45°'] }]),
    );
    const spy = vi.fn();
    const { container } = render(<Harness initial={makeBBProgram()} onChangeSpy={spy} />);

    fireEvent.click(container.querySelector('[data-manual-bb-correction-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-import]') as HTMLButtonElement);
    const storedBtn = container.querySelector('[data-manual-bb-correction-stored="0"]') as HTMLButtonElement;
    expect(storedBtn).toBeTruthy();
    fireEvent.click(storedBtn);

    expect(spy).not.toHaveBeenCalled();
    const warn = container.querySelector('[data-manual-bb-correction-status="warning"]') as HTMLElement;
    expect(warn).toBeTruthy();
    expect(warn.getAttribute('role')).toBe('alert');
    expect(warn.textContent).toContain('ко всем упражнениям');
    expect(warn.textContent).toContain('ещё раз');
    // Режим цели переключился на «Все упражнения» (явное предупреждение).
    expect(container.querySelector('[data-manual-bb-correction-ex="__all__"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(storedBtn);
    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    for (const wk of next.bb!.weeks) {
      for (const block of wk.sessions[0].blocks) {
        expect(block.technique).toContain('локти под 45°');
        expect(block.comment).toContain('🧬 PROF локти под 45°');
      }
    }
  });
});

describe('BbWeightCalibrationCard — калибровка весов', () => {
  it('пустые/нулевые поля → кнопка disabled; ввод с запятой и сброс полей', () => {
    const spy = vi.fn();
    const { container } = render(<Harness initial={makeBBProgram()} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);

    const apply = container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    const input = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    expect(input).toBeTruthy();

    fireEvent.change(input, { target: { value: '0' } });
    expect((container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement).disabled).toBe(true);
    expect(spy).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '82,5' } });
    expect(input.value).toBe('82.5');
    expect((container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement).disabled).toBe(false);

    const reset = container.querySelector('[data-manual-bb-weights-reset]') as HTMLButtonElement;
    expect(reset.disabled).toBe(false);
    fireEvent.click(reset);
    expect(input.value).toBe('');
    expect((container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement).disabled).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    const info = container.querySelector('[data-manual-bb-weights-status="info"]') as HTMLElement;
    expect(info.getAttribute('role')).toBe('status');
  });

  it('применение реального веса 100: веса пересчитаны, warmup масштабирован, повтор ratio 1 — no-op', () => {
    const initial = makeBBProgram();
    const spy = vi.fn();
    const { container } = render(<Harness initial={initial} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);

    const input = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '100' } });
    fireEvent.click(container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    expect(initial.bb!.weeks[1].sessions[0].blocks[0].sets[1].weight).toBe(95);
    const bench1 = next.bb!.weeks[0].sessions[0].blocks[0];
    const bench2 = next.bb!.weeks[1].sessions[0].blocks[0];
    expect(bench1.sets[0].weight).toBe(84.2);
    expect(bench1.sets[1].weight).toBe(89.5);
    expect(bench1.warmupSets![0].load).toBe(42.1);
    expect(bench2.sets[0].weight).toBe(94.7);
    expect(bench2.sets[1].weight).toBe(100);
    expect(bench2.warmupSets![0].load).toBe(52.6);
    // Присед не входил в заполненные — не масштабирован.
    expect(next.bb!.weeks[1].sessions[0].blocks[1].sets[0].weight).toBe(110);

    const ok = container.querySelector('[data-manual-bb-weights-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.getAttribute('role')).toBe('status');
    expect(ok.textContent).toContain('Применено');
    expect(ok.textContent).toContain('(1 заполнено)');

    // Повтор с тем же 100 после обновления prop: ratio 1, onChange не вызывается.
    fireEvent.click(container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement);
    expect(spy).toHaveBeenCalledTimes(1);
    const info = container.querySelector('[data-manual-bb-weights-status="info"]') as HTMLElement;
    expect(info).toBeTruthy();
    expect(info.getAttribute('role')).toBe('status');
    expect(info.textContent).toContain('ratio 1');
  });

  it('applied=0 (только bodyweight-упражнение) → warning role=alert и onChange НЕ вызывается', () => {
    const spy = vi.fn();
    const { container } = render(<Harness initial={makeBodyweightOnlyProgram()} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const input = container.querySelector('[data-manual-bb-weight-input="Отжимания от пола"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: '50' } });
    const apply = container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement;
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);

    expect(spy).not.toHaveBeenCalled();
    const warn = container.querySelector('[data-manual-bb-weights-status="warning"]') as HTMLElement;
    expect(warn).toBeTruthy();
    expect(warn.getAttribute('role')).toBe('alert');
    expect(warn.textContent).toContain('Веса не применены');
  });

  it('pct-only блок: ввод actual → клик «Применить» не вызывает onChange (warning applied<=0)', () => {
    const p = createBlank('bb');
    p.meta.id = 'bb-pct-only';
    p.meta.weeks = 1;
    p.bb!.weeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's-pct',
            name: 'День 1',
            focus: 'Upper',
            blocks: [
              {
                id: 'bench-pct',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 5, rir: 1, weight: 100, weightMode: 'pct', pctOf1RM: 0.8 }],
              },
            ],
          },
        ],
      },
    ];
    const spy = vi.fn();
    const { container } = render(<Harness initial={p} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const row = container.querySelector('[data-manual-bb-weight-row="Жим штанги лёжа"]') as HTMLElement;
    expect(row.textContent).toContain('план 0 кг');
    const input = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '120' } });
    const apply = container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement;
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);

    expect(spy).not.toHaveBeenCalled();
    const warn = container.querySelector('[data-manual-bb-weights-status="warning"]') as HTMLElement;
    expect(warn).toBeTruthy();
    expect(warn.getAttribute('role')).toBe('alert');
    expect(warn.textContent).toContain('Веса не применены');
  });

  it('смешанный блок: kg 80 + pct 100 → actual 110 масштабирует только kg-сет (110, не 88), pct не тронут', () => {
    const p = createBlank('bb');
    p.meta.id = 'bb-mixed-pct';
    p.meta.weeks = 1;
    p.bb!.weeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's-mixed',
            name: 'День 1',
            focus: 'Upper',
            blocks: [
              {
                id: 'bench-mixed',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [
                  { reps: 8, rir: 2, weight: 80, weightMode: 'kg' },
                  { reps: 5, rir: 1, weight: 100, weightMode: 'pct', pctOf1RM: 0.8 },
                  { reps: 5, rir: 1, weight: 120, pctOf1RM: 0.8 },
                ],
                warmupSets: [{ load: 40, reps: 10 }],
              },
            ],
          },
        ],
      },
    ];
    const spy = vi.fn();
    const { container } = render(<Harness initial={p} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);
    const row = container.querySelector('[data-manual-bb-weight-row="Жим штанги лёжа"]') as HTMLElement;
    expect(row.textContent).toContain('план 80 кг');

    const input = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '110' } });
    fireEvent.click(container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    const block = next.bb!.weeks[0].sessions[0].blocks[0];
    expect(block.sets[0].weight).toBe(110);
    expect(block.sets[1].weight).toBe(100);
    expect(block.sets[1].weightMode).toBe('pct');
    expect(block.sets[2].weight).toBe(120);
    expect(block.warmupSets![0].load).toBe(55);
    const ok = container.querySelector('[data-manual-bb-weights-status="ok"]') as HTMLElement;
    expect(ok).toBeTruthy();
    expect(ok.textContent).toContain('Применено');
  });

  it('«Из дневника»: оценка 80×8 → 81, подстановка в поле, применение меняет вес', () => {
    saveSessions([
      {
        sessionId: 'diary-ui-1',
        date: '2026-01-05',
        startTime: '10:00',
        endTime: '11:00',
        durationMin: 60,
        focus: 'Upper',
        exercises: [
          {
            exerciseId: 'bench_bar',
            exerciseName: 'Жим штанги лёжа',
            pattern: '',
            muscleGroup: 'chest',
            order: 0,
            sets: [{ setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, isPR: false, notes: '' }],
            totalVolume: 640,
            best1RM: 101,
            avgRPE: 8,
          },
        ],
        totalVolume: 640,
        totalSets: 1,
        totalReps: 8,
        avgIntensity: 8,
        prCount: 0,
        notes: '',
        mesocycleWeek: 1,
      } as never,
    ]);

    const spy = vi.fn();
    const { container } = render(<Harness initial={makeBBProgram()} onChangeSpy={spy} />);
    fireEvent.click(container.querySelector('[data-manual-bb-weights-toggle]') as HTMLElement);

    const diaryBtn = container.querySelector('[data-manual-bb-weights-diary]') as HTMLButtonElement;
    expect(diaryBtn).toBeTruthy();
    expect(diaryBtn.disabled).toBe(false);
    expect(diaryBtn.textContent).toContain('Из дневника (1)');
    fireEvent.click(diaryBtn);

    const input = container.querySelector('[data-manual-bb-weight-input="Жим штанги лёжа"]') as HTMLInputElement;
    expect(input.value).toBe('81');
    const seeded = container.querySelector('[data-manual-bb-weights-status="ok"]') as HTMLElement;
    expect(seeded.textContent).toContain('Из дневника подставлено весов: 1');

    fireEvent.click(container.querySelector('[data-manual-bb-weights-apply]') as HTMLButtonElement);
    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    expect(next.bb!.weeks[1].sessions[0].blocks[0].sets[1].weight).toBe(81);
  });
});

describe('ManualBbProToolsCard — hybrid', () => {
  it('обновляет hybrid.bbWeeks и сохраняет plRef/workMax/notes; исходный hybrid не мутирован', () => {
    const initial = makeHybridProgram();
    const spy = vi.fn();
    const { container } = render(<Harness initial={initial} onChangeSpy={spy} />);

    fireEvent.click(container.querySelector('[data-manual-bb-correction-toggle]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-ex="Жим штанги лёжа"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-manual-bb-correction-type="modifyTempo"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-manual-bb-correction-value]') as HTMLInputElement, {
      target: { value: '2-0-2-0' },
    });
    fireEvent.click(container.querySelector('[data-manual-bb-correction-apply]') as HTMLButtonElement);

    expect(spy).toHaveBeenCalledTimes(1);
    const next = spy.mock.calls[0][0] as UserProgram;
    expect(next.meta.direction).toBe('hybrid');
    expect(next.bb).toBeUndefined();
    expect(next.hybrid).not.toBe(initial.hybrid);
    expect(next.hybrid!.plRef).toBe(initial.hybrid!.plRef);
    expect(next.hybrid!.workMax).toEqual(initial.hybrid!.workMax);
    expect(next.hybrid!.notes).toBe(initial.hybrid!.notes);
    expect(next.hybrid!.bbWeeks[0].sessions[0].blocks[0].tempoSpec).toBe('2-0-2-0');
    expect(next.hybrid!.bbWeeks[1].sessions[0].blocks[0].tempoSpec).toBe('2-0-2-0');
    expect(initial.hybrid!.bbWeeks[0].sessions[0].blocks[0].tempoSpec).toBeUndefined();
  });
});
