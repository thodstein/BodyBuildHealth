import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { ArmPedCard, ArmPedConsole } from '../arm-ped-ui';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { attachArmExplanations } from '../../../../engines/arm/arm-rationale.engine';
import { ARM_READY_PROGRAMS } from '../../../../engines/arm/arm-ready-programs';

const DIR = resolve(__dirname, '..');
const NEW_FILES = [
  'arm-planner-v2.tsx',
  'arm-program-library-v2.tsx',
  'arm-plan-viewer-v2.tsx',
  'arm-ped-ui.tsx',
  'arm-annual-timeline-v2.tsx',
  'arm-ui-states.tsx',
  'arm-planner-entry.tsx',
  'arm-v3-tools.tsx',
];
const NEW_CSS = ['arm-design-v2.css'];

describe('ARM v2 UI guards', () => {
  it('new ARM v2 UI has no raw hex / banned APK APIs', () => {
    const banned =
      /<select\b|type\s*=\s*["']checkbox["']|window\.confirm|window\.open|navigator\.clipboard|a\.download/;
    for (const f of NEW_FILES) {
      const src = readFileSync(resolve(DIR, f), 'utf8');
      expect(src, `${f}: banned API`).not.toMatch(banned);
      const hex = (src.match(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g) || []).filter(
        (x) => x !== '#43082',
      );
      expect(hex, `${f}: raw hex`).toEqual([]);
    }
    for (const f of NEW_CSS) {
      const css = readFileSync(resolve(DIR, f), 'utf8');
      expect(css).toMatch(/\.arm-v2/);
      expect(css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).toEqual([]);
      expect(css).toMatch(/min-height:\s*44px/);
      expect(css).toMatch(/safe-area-inset/);
    }
    const allDir = readdirSync(DIR);
    expect(allDir).toContain('arm-planner-v2.tsx');
  });
});

describe('ArmPlannerV2 home / modes / library', () => {
  it('shows two paths, mode switch, glossary and opens library with 64 programs', () => {
    const { container } = render(<ArmPlannerV2 />);
    expect(container.querySelector('[data-arm="v2-home"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v2-path-ready"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v2-path-data"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v2-mode-switch"]')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-arm="v2-path-ready"]')!);
    expect(container.querySelector('[data-arm="v2-library"]')).toBeTruthy();
    expect(container.textContent).toContain(String(ARM_READY_PROGRAMS.length));
    // подробнее открывает деталь
    const detailBtn = screen.getAllByRole('button', { name: 'Подробнее' })[0];
    fireEvent.click(detailBtn);
    expect(container.querySelector('[data-arm="v2-program-detail"]')).toBeTruthy();
    expect(container.textContent).toContain('faithful');
  });

  it('mode switch changes Fast/Standard/Pro and glossary sheet opens', () => {
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]); // Pro
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /На главную/ }));
    expect(container.querySelector('[data-arm="v2-home"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Словарь и термины/ }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('fast mode shows compact form and builds to plan screen', async () => {
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[0]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-fast"]')).toBeTruthy();
    const buildBtn = screen.getByRole('button', { name: 'Собрать план' });
    fireEvent.click(buildBtn);
    await vi.waitFor(() => {
      expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
    });
    // якорь недели 1 пишется локальной датой (YYYY-MM-DD), а не epoch-ms; оба ключа плана синхронны
    expect(localStorage.getItem('he_arm_plan_built_at')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(localStorage.getItem('he_arm_last_plan')).toBeTruthy();
    expect(localStorage.getItem('he_arm_plan_saved')).toBeTruthy();
  });
});

describe('ArmPlanViewerV2 + explanations', () => {
  it('renders plan, opens why-sheet for exercise and switches tabs', () => {
    const input: any = {
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      daysPerWeek: 4,
      mode: 'standard',
      workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, grip_support: 45 },
      id: 'x',
    };
    const plan = attachArmExplanations(finalizeArmPlan(buildArmPlan(input as any), { level: 'intermediate' }), input);
    expect(plan.explanations?.length).toBeGreaterThan(5);
    const { container } = render(<ArmPlanViewerV2 plan={plan} />);
    expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy();
    expect(container.textContent).toContain('Почему такой план?');
    const why = container.querySelector('.av2-why-btn') as HTMLButtonElement;
    expect(why).toBeTruthy();
    fireEvent.click(why);
    expect(screen.getByRole('dialog')).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    fireEvent.click(tabs.find((t) => /Как делать/.test(t.textContent || ''))!);
    expect(screen.getByRole('dialog').textContent).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    // analysis tab
    const analysisTab = tabs.find((t) => /Объём и графики/.test(t.textContent || ''))!;
    fireEvent.click(analysisTab);
    expect(container.textContent).toContain('Heatmap v2');
  });
});

describe('ARM PED UI', () => {
  it('standard card has no dose fields, declares context and shows disclaimer', () => {
    const onChange = vi.fn();
    const { container } = render(<ArmPedCard ageYears={28} sex="male" onChange={onChange} />);
    expect(container.querySelector('[data-arm="v2-ped-card"]')).toBeTruthy();
    expect(screen.queryByText(/мг\/нед/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Принимаю/ }));
    expect(screen.getByRole('button', { name: 'Курс' })).toBeTruthy();
    expect(container.textContent).toContain('не медицинская рекомендация');
    fireEvent.click(screen.getByRole('button', { name: 'ПКТ' }));
    expect(container.textContent).toContain('ПКТ');
    expect(onChange).toHaveBeenCalled();
  });

  it('under 18 shows age gate and no substance controls', () => {
    const { container } = render(<ArmPedConsole ageYears={16} sex="male" />);
    expect(container.textContent).toContain('18');
    expect(screen.queryByRole('button', { name: /Принимаю/ })).toBeNull();
    expect(container.textContent).not.toContain('мг/нед');
  });
});
