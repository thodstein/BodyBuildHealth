/**
 * hybrid-panel-sync.test.tsx — HybridPlanPanel синхронизирует внешние изменения
 * meta (недели/уровень), заполняет sessionIndices и клампит недели.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { HybridPlanPanel } from '../HybridPlanPanel';
import { createBlank } from '../../../../engines/user-program/program-store';
import { LMS_CYCLES } from '../../../../data/lms-cycles/lms-cycle-index';
import type { UserProgram, HybridProgramBody } from '../../../../engines/user-program/user-program.types';

const PL_CYCLES = LMS_CYCLES.filter((c) => c.meta.direction === 'powerlifting' || c.meta.period === 'strength');

function makeHybrid(cycle = PL_CYCLES[0]): UserProgram {
  const p = createBlank('hybrid');
  p.meta.id = 'hybrid-sync';
  p.meta.title = 'Hybrid';
  p.meta.weeks = cycle.meta.weeks;
  p.meta.level = 'intermediate';
  p.hybrid = {
    ...p.hybrid!,
    plRef: { sourceCycleId: cycle.meta.id, sessionIndices: [0, 1] },
    workMax: { squat: 120, bench: 100, deadlift: 140 },
    weeksOverride: cycle.meta.weeks,
    level: 'intermediate',
    notes: 'заметка',
    bbWeeks: [],
  };
  return p;
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('24. HybridPlanPanel', () => {
  it('внешние изменения недель/уровня подхватываются; apply даёт непустой sessionIndices', async () => {
    const cycle = PL_CYCLES[0];
    const initial = makeHybrid();
    const onChange = vi.fn();
    const onSave = vi.fn();
    let setP: ((p: UserProgram) => void) | null = null;
    function Harness() {
      const [program, setProgram] = useState(initial);
      setP = setProgram;
      return (
        <HybridPlanPanel
          program={program}
          onChange={(hybrid: HybridProgramBody) => {
            onChange(hybrid);
            setProgram((prev) => ({ ...prev, hybrid }));
          }}
          onSave={onSave}
        />
      );
    }
    render(<Harness />);
    const extWeeks = Math.min(16, cycle.meta.weeks + 2);
    const extLevel = 'advanced';
    setP!({ ...initial, meta: { ...initial.meta, weeks: extWeeks, level: extLevel } });

    await waitFor(() => {
      const input = screen.getByText('Недель').querySelector('input') as HTMLInputElement;
      expect(input.value).toBe(String(extWeeks));
    });
    // Уровень-select тоже синхронизирован.
    expect(screen.getByLabelText('Уровень подготовки').textContent).toMatch(/Опытный|advanced/i);

    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    if (extWeeks !== cycle.meta.weeks) {
      const consent = screen.queryByRole('button', { name: /Разрешить изменение длины/ });
      if (consent) {
        fireEvent.click(consent);
        fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
      }
    }
    const applyBtn = await screen.findByRole('button', { name: /Применить к программе/ });
    fireEvent.click(applyBtn);
    expect(onChange).toHaveBeenCalled();
    const hybrid = onChange.mock.calls.at(-1)?.[0] as HybridProgramBody;
    expect(hybrid.plRef.sessionIndices.length).toBeGreaterThan(0);
    expect(hybrid.level).toBe(extLevel);
    expect(hybrid.weeksOverride).toBe(extWeeks);
    expect(hybrid.notes).toBe('заметка');
    expect(hybrid.plInBbWeeks).toBe(true);
    expect(onSave).toHaveBeenCalled();
    const override = onSave.mock.calls.at(-1)?.[1] as UserProgram;
    expect(override.meta.level).toBe(extLevel);
    expect(override.meta.weeks).toBe(extWeeks);
  });

  it('поле недель клампится на blur (ввод 812 → 16)', async () => {
    const initial = makeHybrid();
    render(<HybridPlanPanel program={initial} onChange={() => undefined} onSave={() => true} />);
    const input = screen.getByText('Недель').querySelector('input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '812' } });
    fireEvent.blur(input);
    await waitFor(() => expect(input.value).toBe('16'));
  });

  it('неизвестный цикл: buildHybridPlan возвращает null → ошибка, apply не предлагается', () => {
    const initial = makeHybrid();
    initial.hybrid!.plRef = { sourceCycleId: 'no-such-cycle', sessionIndices: [0, 1] };
    const { container } = render(<HybridPlanPanel program={initial} onChange={() => undefined} onSave={() => true} />);

    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Не удалось собрать план: цикл не найден или параметры некорректны');
    expect(container.querySelector('.manual-hybrid-result')).toBeNull();
    expect(screen.queryByRole('button', { name: /Применить к программе/ })).toBeNull();
  });

  it('apply берёт фазу из heavyWeeks: deload-неделя цикла → phase deload/deload true, не всё accumulation', async () => {
    const deloadCycle = PL_CYCLES.find((c) => (c.meta.deloadWeeks?.length ?? 0) > 0);
    expect(deloadCycle, 'нет PL-цикла с deloadWeeks').toBeTruthy();
    const initial = makeHybrid(deloadCycle!);
    const onChange = vi.fn();
    const onSave = vi.fn(() => true);
    render(<HybridPlanPanel program={initial} onChange={onChange} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Применить к программе/ }));

    const hybrid = onChange.mock.calls.at(-1)?.[0] as HybridProgramBody;
    for (const weekNo of deloadCycle!.meta.deloadWeeks ?? []) {
      expect(hybrid.bbWeeks[weekNo - 1]?.phase, `неделя ${weekNo}`).toBe('deload');
      expect(hybrid.bbWeeks[weekNo - 1]?.deload, `неделя ${weekNo}`).toBe(true);
      expect(hybrid.bbWeeks[weekNo - 1]?.deloadApplied, `неделя ${weekNo}`).toBeUndefined();
    }
    expect(hybrid.bbWeeks.some((w) => w.phase !== 'accumulation')).toBe(true);
    expect(hybrid.plInBbWeeks).toBe(true);
  });

  it('apply: onSave=false не вызывает onChange (без фантомного undo) и показывает role=alert', async () => {
    const initial = makeHybrid();
    const onChange = vi.fn();
    const onSave = vi.fn(() => false);
    render(<HybridPlanPanel program={initial} onChange={onChange} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Применить к программе/ }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Не удалось сохранить план');
  });

  it('apply: onSave=true — сначала onSave, затем onChange с новым hybrid, ошибки нет', async () => {
    const initial = makeHybrid();
    const order: string[] = [];
    const onChange = vi.fn(() => {
      order.push('change');
    });
    const onSave = vi.fn(() => {
      order.push('save');
      return true;
    });
    render(<HybridPlanPanel program={initial} onChange={onChange} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Применить к программе/ }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['save', 'change']);
    const hybrid = onChange.mock.calls[0]?.[0] as HybridProgramBody;
    expect(hybrid.plInBbWeeks).toBe(true);
    expect(hybrid.plRef.sourceCycleId).toBe(PL_CYCLES[0].meta.id);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
