import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { ArmHeatmap, colorFor } from '../ArmHeatmap';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { getArmLandmarks } from '../../../../engines/arm/arm-volume-landmarks.engine';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../../engines/arm/arm-types';
import { ARM_MUSCLE_EN } from '../../../../data/arm-programs-en';
import { setLocale } from '../../../../data/interactions-labels';
import { ruCount, RU_SETS } from '../../../../engines/ru-plural';

describe('ArmHeatmap', () => {
  it('renders weeks and muscles', () => {
    let plan: any = buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 2,
    });
    plan = finalizeArmPlan(plan, { level: 'intermediate' });
    plan.level = 'intermediate';
    const { container } = render(<ArmHeatmap plan={plan} />);
    expect(container.textContent).toContain('Тепловая карта');
    expect(container.querySelector('svg')).toBeTruthy();
  });
  it('empty plan null', () => {
    const { container } = render(<ArmHeatmap plan={{ weeks: [] } as any} />);
    expect(container.innerHTML).toBe('');
  });
  it('ровно MAV — ещё зелёный, амбер только выше MAV (канон volumeStatusOf)', () => {
    const lm = { mev: 4, mav: 8, mrv: 14 };
    expect(colorFor(8, lm)).toBe('rgba(34,197,94,0.5)');
    expect(colorFor(8.1, lm)).toBe('rgba(245,158,11,0.7)');
    expect(colorFor(14, lm)).toBe('rgba(245,158,11,0.7)');
    expect(colorFor(14.1, lm)).toBe('rgba(239,68,68,0.7)');
    expect(colorFor(4, lm)).toBe('rgba(34,197,94,0.5)');
    expect(colorFor(3, lm)).toBe('rgba(96,165,250,0.4)');
  });
});

function heatmapPlan(): any {
  const lm = getArmLandmarks('intermediate', 'wrist_flexors');
  return {
    level: 'intermediate',
    weeks: [
      { week: 1, sessions: [{ exercises: [{ muscle: 'wrist_flexors', sets: lm.mev }] }] },
      { week: 2, sessions: [{ exercises: [{ muscle: 'pronators', sets: 2 }] }] },
    ],
  };
}

function cellOf(container: HTMLElement, mi: number, wi: number): SVGRectElement {
  return container.querySelector(`rect[data-arm-cell-m="${mi}"][data-arm-cell-w="${wi}"]`) as SVGRectElement;
}

function tabbableCells(container: HTMLElement): SVGRectElement[] {
  return Array.from(container.querySelectorAll('rect[role="button"][tabindex="0"]')) as SVGRectElement[];
}

describe('ArmHeatmap — клавиатура и a11y', () => {
  it('aria-label: мышца/неделя/значение/статус по-русски, без сырых id', () => {
    const { container } = render(<ArmHeatmap plan={heatmapPlan()} />);
    const cells = Array.from(container.querySelectorAll('rect[role="button"]'));
    // Тепловая карта покрывает все 18 мышц ARM_MUSCLES (раньше было 12 — сеты 6 мышц терялись).
    expect(cells).toHaveLength(ARM_MUSCLES.length * 2);
    expect(ARM_MUSCLES.length).toBe(18);
    const lm = getArmLandmarks('intermediate', 'wrist_flexors');
    const mevLabel = cellOf(container, 0, 0).getAttribute('aria-label') || '';
    expect(mevLabel).toContain(ARM_MUSCLE_RU.wrist_flexors);
    expect(mevLabel).toContain('нед 1');
    expect(mevLabel).toContain(ruCount(lm.mev, RU_SETS));
    expect(mevLabel).toContain('MEV→MAV');
    expect(mevLabel).toContain(`MEV ${lm.mev}`);
    expect(mevLabel).toContain(`MRV ${lm.mrv}`);
    const zeroLabel = cellOf(container, 0, 1).getAttribute('aria-label') || '';
    expect(zeroLabel).toContain('нед 2');
    expect(zeroLabel).toContain('0 сетов');
    expect(zeroLabel).toContain('нет объёма');
    for (const cell of cells) {
      const label = cell.getAttribute('aria-label') || '';
      expect(label).toContain('нед ');
      expect(label).not.toMatch(
        /\b(wrist_flexors|pronators|supinators|brachialis|risers|grip_support|grip_pinch|grip_crush|thumb|side_pressure|back_pressure|shoulder_stab)\b/,
      );
    }
    // Ячейка — momentary action (toast), не toggle: aria-pressed не выставляется.
    expect(cellOf(container, 0, 0).getAttribute('aria-pressed')).toBeNull();
  });

  it('статус в aria-label различает ниже MEV / выше MRV', () => {
    const lm = getArmLandmarks('intermediate', 'wrist_flexors');
    const plan: any = {
      level: 'intermediate',
      weeks: [
        { week: 1, sessions: [{ exercises: [{ muscle: 'wrist_flexors', sets: 1 }] }] },
        { week: 2, sessions: [{ exercises: [{ muscle: 'wrist_flexors', sets: lm.mrv + 1 }] }] },
      ],
    };
    const { container } = render(<ArmHeatmap plan={plan} />);
    expect(cellOf(container, 0, 0).getAttribute('aria-label')).toContain('ниже MEV');
    expect(cellOf(container, 0, 1).getAttribute('aria-label')).toContain('выше MRV');
  });

  it('roving tabindex: ровно одна ячейка tabIndex=0, стрелки/Home/End ведут полный цикл по сетке', () => {
    const { container } = render(<ArmHeatmap plan={heatmapPlan()} />);
    expect(tabbableCells(container)).toHaveLength(1);
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 0, 0));
    expect(cellOf(container, 1, 0).getAttribute('tabindex')).toBe('-1');

    // Вправо/влево: на границе строки переносимся на соседнюю строку (обёртка строк).
    act(() => {
      cellOf(container, 0, 0).focus();
    });
    fireEvent.keyDown(cellOf(container, 0, 0), { key: 'ArrowRight' });
    expect(tabbableCells(container)).toHaveLength(1);
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 0, 1));
    expect(document.activeElement).toBe(cellOf(container, 0, 1));
    expect(cellOf(container, 0, 0).getAttribute('tabindex')).toBe('-1');

    fireEvent.keyDown(cellOf(container, 0, 1), { key: 'ArrowRight' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 1, 0));

    fireEvent.keyDown(cellOf(container, 1, 0), { key: 'ArrowLeft' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 0, 1));

    // Первая ячейка + влево → последняя строка; последняя ячейка + вправо → первая строка.
    const lastRow = ARM_MUSCLES.length - 1;
    fireEvent.keyDown(cellOf(container, 0, 0), { key: 'ArrowLeft' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, lastRow, 1));
    fireEvent.keyDown(cellOf(container, lastRow, 1), { key: 'ArrowRight' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 0, 0));

    // Вниз/вверх: вертикальный цикл.
    fireEvent.keyDown(cellOf(container, lastRow, 0), { key: 'ArrowDown' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 0, 0));
    fireEvent.keyDown(cellOf(container, 0, 0), { key: 'ArrowUp' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, lastRow, 0));

    // Home/End — в пределах текущей строки; Ctrl+Home/End — края сетки.
    fireEvent.keyDown(cellOf(container, 5, 1), { key: 'Home' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 5, 0));
    fireEvent.keyDown(cellOf(container, 5, 0), { key: 'End' });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 5, 1));
    fireEvent.keyDown(cellOf(container, 5, 1), { key: 'Home', ctrlKey: true });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, 0, 0));
    fireEvent.keyDown(cellOf(container, 0, 0), { key: 'End', ctrlKey: true });
    expect(tabbableCells(container)[0]).toBe(cellOf(container, ARM_MUSCLES.length - 1, 1));
  });

  it('Enter/Space и клик активируют ячейку; фокус видим (stroke, не transparent)', () => {
    const onToast = vi.fn();
    const { container } = render(<ArmHeatmap plan={heatmapPlan()} onToast={onToast} />);
    const cell = cellOf(container, 0, 0);
    fireEvent.focus(cell);
    expect(cell.getAttribute('stroke')).not.toBe('transparent');
    expect(cell.getAttribute('stroke-width')).toBe('1.5');
    fireEvent.blur(cell);
    expect(cell.getAttribute('stroke')).toBe('transparent');

    fireEvent.keyDown(cell, { key: 'Enter' });
    fireEvent.keyDown(cell, { key: ' ' });
    fireEvent.click(cell);
    expect(onToast).toHaveBeenCalledTimes(3);
    expect(onToast.mock.calls[0][0]).toContain('нед 1');
    expect(onToast.mock.calls[0][0]).toContain('MEV→MAV');
  });
});

describe('ArmHeatmap — EN-локализация', () => {
  it('EN: заголовок, легенда, aria-label ячеек и onToast без кириллицы', () => {
    try {
      act(() => setLocale('en'));
      const onToast = vi.fn();
      const { container } = render(<ArmHeatmap plan={heatmapPlan()} onToast={onToast} />);
      const text = container.textContent || '';
      expect(text).not.toMatch(/[А-Яа-яЁё]/);
      expect(text).toContain('Muscle volume heatmap');
      expect(text).toContain('below MEV');
      expect(text).toContain('above MRV');
      expect(text).toContain('MEV→MAV');
      expect(text).toContain('MAV→MRV');
      const svg = container.querySelector('svg')!;
      expect(svg.getAttribute('aria-label') || '').toContain('Muscle volume heatmap');
      expect(svg.getAttribute('aria-label') || '').not.toMatch(/[А-Яа-яЁё]/);

      const lm = getArmLandmarks('intermediate', 'wrist_flexors');
      const mevLabel = cellOf(container, 0, 0).getAttribute('aria-label') || '';
      expect(mevLabel).toContain(ARM_MUSCLE_EN.wrist_flexors);
      expect(mevLabel).toContain('week 1');
      expect(mevLabel).toContain(`${lm.mev} sets`);
      expect(mevLabel).toContain('MEV→MAV');
      expect(mevLabel).toContain(`MEV ${lm.mev}`);
      expect(mevLabel).toContain(`MRV ${lm.mrv}`);
      expect(mevLabel).not.toMatch(/[А-Яа-яЁё]/);
      const zeroLabel = cellOf(container, 0, 1).getAttribute('aria-label') || '';
      expect(zeroLabel).toContain('week 2');
      expect(zeroLabel).toContain('0 sets');
      expect(zeroLabel).toContain('no volume');
      expect(zeroLabel).not.toMatch(/[А-Яа-яЁё]/);
      for (const cell of Array.from(container.querySelectorAll('rect[role="button"]'))) {
        expect(cell.getAttribute('aria-label') || '').not.toMatch(/[А-Яа-яЁё]/);
      }

      // Один подход — "1 set" (EN-плюрализация).
      const oneSetPlan: any = {
        level: 'intermediate',
        weeks: [{ week: 1, sessions: [{ exercises: [{ muscle: 'wrist_flexors', sets: 1 }] }] }],
      };
      const one = render(<ArmHeatmap plan={oneSetPlan} />);
      const oneLabel = cellOf(one.container, 0, 0).getAttribute('aria-label') || '';
      expect(oneLabel).toContain('1 set,');
      expect(oneLabel).toContain('below MEV');
      one.unmount();

      fireEvent.keyDown(cellOf(container, 0, 0), { key: 'Enter' });
      fireEvent.click(cellOf(container, 0, 0));
      expect(onToast).toHaveBeenCalledTimes(2);
      expect(String(onToast.mock.calls[0][0])).toContain('week 1');
      expect(String(onToast.mock.calls[0][0])).toMatch(/MEV→MAV/);
      expect(String(onToast.mock.calls[0][0])).not.toMatch(/[А-Яа-яЁё]/);
      expect(String(onToast.mock.calls[1][0])).not.toMatch(/[А-Яа-яЁё]/);
    } finally {
      act(() => setLocale('ru'));
    }
  });
});
