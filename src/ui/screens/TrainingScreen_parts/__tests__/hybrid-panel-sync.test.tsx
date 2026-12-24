/**
 * hybrid-panel-sync.test.tsx — HybridPlanPanel: доступный-канон недель волны 17
 * (fallback ограничен раскладкой цикла, явный weeksOverride приоритетнее),
 * синхронизация с внешними изменениями meta (уровень/недели без override),
 * sessionIndices и кламп недель.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React, { useState } from 'react';
import { HybridPlanPanel } from '../HybridPlanPanel';
import { createBlank } from '../../../../engines/user-program/program-store';
import { LMS_CYCLES, getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import { cloneCycleTemplate } from '../../../../data/lms-cycles/lms-cycle-clone';
import type { SRCycleTemplate } from '../../../../data/lms-cycles/lms-types';
import type { UserProgram, HybridProgramBody } from '../../../../engines/user-program/user-program.types';

const cycleOverrides = vi.hoisted(() => new Map<string, SRCycleTemplate>());
vi.mock('../../../../data/lms-cycles/lms-cycle-index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../data/lms-cycles/lms-cycle-index')>();
  return {
    ...actual,
    getCycleById: (id: string) => cycleOverrides.get(id) ?? actual.getCycleById(id),
  };
});

const PL_CYCLES = LMS_CYCLES.filter((c) => c.meta.direction === 'powerlifting' || c.meta.period === 'strength');

/** Синтетический цикл: 4-недельная раскладка bulgarian с meta.weeks=8. */
function synthetic8x4Cycle(): SRCycleTemplate {
  const base = getCycleById('bulgarian');
  expect(base, 'нужен 4-недельный цикл bulgarian').toBeTruthy();
  expect(base!.weeks).toHaveLength(4);
  const cycle = cloneCycleTemplate(base!);
  cycle.meta.id = 'test-hybrid-panel-8x4';
  cycle.meta.weeks = 8;
  cycleOverrides.set(cycle.meta.id, cycle);
  return cycle;
}

function makeHybrid(cycle = PL_CYCLES[0], opts: { weeksOverride?: number | null } = {}): UserProgram {
  const p = createBlank('hybrid');
  p.meta.id = 'hybrid-sync';
  p.meta.title = 'Hybrid';
  p.meta.weeks = cycle.meta.weeks;
  p.meta.level = 'intermediate';
  p.hybrid = {
    ...p.hybrid!,
    plRef: { sourceCycleId: cycle.meta.id, sessionIndices: [0, 1] },
    workMax: { squat: 120, bench: 100, deadlift: 140 },
    level: 'intermediate',
    notes: 'заметка',
    bbWeeks: [],
  };
  if (opts.weeksOverride === null) delete (p.hybrid as { weeksOverride?: number }).weeksOverride;
  else if (opts.weeksOverride !== undefined) p.hybrid.weeksOverride = opts.weeksOverride;
  else p.hybrid.weeksOverride = cycle.meta.weeks;
  return p;
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cycleOverrides.clear();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('24. HybridPlanPanel', () => {
  it('внешний уровень подхватывается; явный weeksOverride приоритетнее внешнего meta.weeks; apply даёт непустой sessionIndices', async () => {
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
    const extMetaWeeks = Math.min(16, cycle.meta.weeks + 2);
    const extLevel = 'advanced';
    act(() => {
      setP!({ ...initial, meta: { ...initial.meta, weeks: extMetaWeeks, level: extLevel } });
    });

    // Уровень-select синхронизирован с внешним изменением meta.
    await waitFor(() => {
      expect(screen.getByLabelText('Уровень подготовки').textContent).toMatch(/Опытный|advanced/i);
    });
    // weeksOverride — явный выбор пользователя: внешний meta.weeks его не перебивает.
    const weeksInput = screen.getByText('Недель').querySelector('input') as HTMLInputElement;
    expect(weeksInput.value).toBe(String(cycle.meta.weeks));

    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    const applyBtn = await screen.findByRole('button', { name: /Применить к программе/ });
    fireEvent.click(applyBtn);
    expect(onChange).toHaveBeenCalled();
    const hybrid = onChange.mock.calls.at(-1)?.[0] as HybridProgramBody;
    expect(hybrid.plRef.sessionIndices.length).toBeGreaterThan(0);
    expect(hybrid.level).toBe(extLevel);
    expect(hybrid.weeksOverride).toBe(cycle.meta.weeks);
    expect(hybrid.notes).toBe('заметка');
    expect(hybrid.plInBbWeeks).toBe(true);
    expect(onSave).toHaveBeenCalled();
    const override = onSave.mock.calls.at(-1)?.[1] as UserProgram;
    expect(override.meta.level).toBe(extLevel);
    expect(override.meta.weeks).toBe(cycle.meta.weeks);
  });

  it('без weeksOverride внешняя смена meta.weeks подхватывается как fallback (в пределах available цикла)', async () => {
    const cycle = PL_CYCLES[0];
    const initial = makeHybrid(cycle, { weeksOverride: null });
    const onChange = vi.fn();
    const onSave = vi.fn();
    let setP: ((p: UserProgram) => void) | null = null;
    function Harness() {
      const [program, setProgram] = useState(initial);
      setP = setProgram;
      return <HybridPlanPanel program={program} onChange={onChange} onSave={onSave} />;
    }
    render(<Harness />);
    const weeksInput = () => screen.getByText('Недель').querySelector('input') as HTMLInputElement;
    await waitFor(() => expect(weeksInput().value).toBe(String(cycle.meta.weeks)));

    // Внешняя правка meta.weeks (без override) меняет fallback.
    const lowered = Math.max(1, cycle.meta.weeks - 2);
    act(() => {
      setP!({ ...initial, meta: { ...initial.meta, weeks: lowered } });
    });
    await waitFor(() => expect(weeksInput().value).toBe(String(lowered)));

    // Выше доступной раскладки цикла fallback не поднимается (available-канон).
    const raised = Math.min(52, cycle.meta.weeks + 2);
    act(() => {
      setP!({ ...initial, meta: { ...initial.meta, weeks: raised } });
    });
    await waitFor(() => expect(weeksInput().value).toBe(String(cycle.meta.weeks)));
  });

  it('синтетический цикл (meta.weeks=8, раскладка 4 нед): без override — 4 недели; build/apply пишет 4 без согласия', async () => {
    const cycle = synthetic8x4Cycle();
    const initial = makeHybrid(cycle, { weeksOverride: null });
    expect(initial.meta.weeks).toBe(8);
    const onChange = vi.fn();
    const onSave = vi.fn((_note?: string, _override?: UserProgram) => true);
    const { container } = render(<HybridPlanPanel program={initial} onChange={onChange} onSave={onSave} />);
    await waitFor(() => {
      const input = screen.getByText('Недель').querySelector('input') as HTMLInputElement;
      expect(input.value).toBe('4');
    });
    expect(container.textContent).not.toContain('Длина исходного цикла изменится');
    // 4 = available раскладки (origWeeks=4): сборка не просит согласие на смену длины.
    expect(screen.queryByRole('button', { name: /Разрешить изменение длины/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    const applyBtn = await screen.findByRole('button', { name: /Применить к программе/ });
    fireEvent.click(applyBtn);

    expect(onChange).toHaveBeenCalledTimes(1);
    const hybrid = onChange.mock.calls[0]?.[0] as HybridProgramBody;
    expect(hybrid.plRef.sourceCycleId).toBe(cycle.meta.id);
    expect(hybrid.weeksOverride).toBe(4);
    expect(hybrid.bbWeeks).toHaveLength(4);
    const savedOverride = onSave.mock.calls[0]?.[1] as UserProgram;
    expect(savedOverride.meta.weeks).toBe(4);
    expect(savedOverride.hybrid?.weeksOverride).toBe(4);
  });

  it('синтетический цикл с weeksOverride=6: override не клампится к 4 нед; согласие → 6 недель в hybrid/meta', async () => {
    const cycle = synthetic8x4Cycle();
    const initial = makeHybrid(cycle, { weeksOverride: 6 });
    const onChange = vi.fn();
    const onSave = vi.fn((_note?: string, _override?: UserProgram) => true);
    const { container } = render(<HybridPlanPanel program={initial} onChange={onChange} onSave={onSave} />);
    await waitFor(() => {
      const input = screen.getByText('Недель').querySelector('input') as HTMLInputElement;
      expect(input.value).toBe('6');
    });
    expect(container.textContent).toContain('Длина исходного цикла изменится: 4 → 6 нед');

    // 6 > available(4) и ≠ origWeeks(4): без согласия сборка отклоняется движком.
    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    expect(screen.getByRole('alert').textContent).toContain('согласие');
    expect(screen.queryByRole('button', { name: /Применить к программе/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Разрешить изменение длины/ }));
    expect(container.textContent).toContain('Согласие получено');
    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    const applyBtn = await screen.findByRole('button', { name: /Применить к программе/ });
    fireEvent.click(applyBtn);

    expect(onChange).toHaveBeenCalledTimes(1);
    const hybrid = onChange.mock.calls[0]?.[0] as HybridProgramBody;
    expect(hybrid.plRef.sourceCycleId).toBe(cycle.meta.id);
    expect(hybrid.weeksOverride).toBe(6);
    expect(hybrid.bbWeeks).toHaveLength(6);
    const savedOverride = onSave.mock.calls[0]?.[1] as UserProgram;
    expect(savedOverride.meta.weeks).toBe(6);
    expect(savedOverride.hybrid?.weeksOverride).toBe(6);
  });

  it('смена цикла в селекторе: fallback/sourceWeeks пересчитываются на available выбранного цикла (12 → GZCLP 4)', async () => {
    const start = PL_CYCLES[0];
    expect(start.meta.weeks).toBeGreaterThan(4);
    const initial = makeHybrid(start);
    const onChange = vi.fn();
    const onSave = vi.fn((_note?: string, _override?: UserProgram) => true);
    const { container } = render(<HybridPlanPanel program={initial} onChange={onChange} onSave={onSave} />);
    const weeksInput = () => screen.getByText('Недель').querySelector('input') as HTMLInputElement;
    await waitFor(() => expect(weeksInput().value).toBe(String(start.meta.weeks)));

    // Реальный 4-недельный цикл из каталога (meta.weeks=4, раскладка 4 нед).
    fireEvent.click(screen.getByLabelText('ПЛ-цикл (источник силы)'));
    const dialog = await screen.findByRole('dialog');
    const gzclpOption = within(dialog).getByRole('option', { name: /GZCLP/ });
    expect(gzclpOption.textContent).toContain('4нед');
    fireEvent.click(gzclpOption);

    // Выбор цикла: fallback = available(4), sourceWeeks = 4 → ложного предупреждения нет.
    await waitFor(() => expect(weeksInput().value).toBe('4'));
    expect(container.textContent).not.toContain('Длина исходного цикла изменится');
    const triggerText = screen.getByLabelText('ПЛ-цикл (источник силы)').textContent ?? '';
    expect(triggerText).toContain('GZCLP');
    expect(triggerText).toContain('4нед');

    fireEvent.click(screen.getByRole('button', { name: /Собрать powerbuilder-план/ }));
    const applyBtn = await screen.findByRole('button', { name: /Применить к программе/ });
    fireEvent.click(applyBtn);
    expect(onChange).toHaveBeenCalledTimes(1);
    const hybrid = onChange.mock.calls[0]?.[0] as HybridProgramBody;
    expect(hybrid.plRef.sourceCycleId).toBe('gzclp');
    expect(hybrid.weeksOverride).toBe(4);
    expect(hybrid.bbWeeks).toHaveLength(4);
    const savedOverride = onSave.mock.calls[0]?.[1] as UserProgram;
    expect(savedOverride.meta.weeks).toBe(4);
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
    const onSave = vi.fn((_note?: string, _override?: UserProgram) => true);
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
    const onChange = vi.fn((_hybrid: HybridProgramBody) => {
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
