/**
 * planner-step-nav-row.test.tsx — контракт «шаги конструктора — одна строка
 * с горизонтальной прокруткой» для всех планировщиков (PL — эталон):
 * BB / SS / Combat / Arm (PlannerStepNav), Manual (ManualStepper +
 * .manual-wiz-steps), Cardio (.ck-wiznav / .ath-step-nav).
 *
 * Ключевой риск: старые мобильные правила .training-screen в styles.css
 * (flex-wrap: wrap !important на [style*='display: flex'][style*='gap:'])
 * переносили ленты шагов на 3–5 строк. Теперь у скроллеров inline overflow-x,
 * и правила переноса их не трогают, а styles-athletic.css фиксирует nowrap.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import React from 'react';
import { ManualStepper } from '../ManualUI';
import { PLANNER_STEP_NAV, PLANNER_STEP_NAV_WRAP, PlannerStepNav } from '../training-ui';

const stylesCss = readFileSync('src/styles.css', 'utf8');
const athleticCss = readFileSync('src/styles-athletic.css', 'utf8');
const manualWizardSrc = readFileSync('src/ui/screens/TrainingScreen_parts/ManualProgramWizard.tsx', 'utf8');
const cardioSrc = readFileSync('src/ui/screens/TrainingScreen_parts/CardioConstructor.tsx', 'utf8');

describe('шаги конструкторов — одна строка с горизонтальной прокруткой', () => {
  it('PlannerStepNav: nowrap + горизонтальный скролл, все шаги и aria на месте', () => {
    const steps = [
      { id: 'params', label: '1 Параметры' },
      { id: 'ped', label: '2 PED+Вес' },
      { id: 'split', label: '3 Сплит' },
      { id: 'plan', label: '4 План' },
      { id: 'tools', label: '🔧 Инструменты' },
    ];
    const onSelect = vi.fn();
    const { container } = render(
      <PlannerStepNav
        dataNav="bb"
        steps={steps}
        groups={[['params', 'ped', 'split'], ['plan'], ['tools']]}
        active="params"
        onSelect={onSelect}
        navAttrs={{ 'data-bb': 'step-nav' }}
      />,
    );
    const nav = container.querySelector('[data-planner-step-nav="bb"]') as HTMLElement;
    expect(nav).not.toBeNull();
    expect(nav.getAttribute('aria-label')).toBe('Шаги');
    expect(nav.style.flexWrap).toBe('nowrap');
    expect(nav.style.overflowX).toBe('auto');
    expect(nav.style.minWidth).toMatch(/^0(px)?$/);
    expect(nav.getAttribute('data-bb')).toBe('step-nav');
    const buttons = Array.from(nav.querySelectorAll('button'));
    expect(buttons).toHaveLength(5);
    expect(buttons[0].getAttribute('aria-current')).toBe('step');
    expect(buttons[1].getAttribute('aria-current')).toBeNull();
    fireEvent.click(buttons[3]);
    expect(onSelect).toHaveBeenCalledWith('plan');
  });

  it('PLANNER_STEP_NAV / WRAP — nowrap (без переноса на несколько строк)', () => {
    expect(PLANNER_STEP_NAV.flexWrap).toBe('nowrap');
    expect(PLANNER_STEP_NAV.overflowX).toBe('auto');
    expect(PLANNER_STEP_NAV.minWidth).toBe(0);
    expect(PLANNER_STEP_NAV_WRAP.flexWrap).toBe('nowrap');
    expect(PLANNER_STEP_NAV_WRAP.minWidth).toBe(0);
  });

  it('ManualStepper: одна строка со скроллом, активная пилюля и aria-pressed', () => {
    const onChange = vi.fn();
    const steps = [
      { id: 'choose', label: '1 Выбор' },
      { id: 'editor', label: '2 Редактор' },
      { id: 'final', label: '3 Итог' },
    ];
    const { container } = render(<ManualStepper steps={steps} active="choose" onChange={onChange} />);
    const row = container.querySelector('.manual-stepper') as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.style.flexWrap).toBe('nowrap');
    expect(row.style.overflowX).toBe('auto');
    const buttons = Array.from(row.querySelectorAll('button'));
    expect(buttons).toHaveLength(3);
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[2].getAttribute('aria-pressed')).toBe('false');
    expect(buttons[0].style.whiteSpace).toBe('nowrap');
    fireEvent.click(buttons[2]);
    expect(onChange).toHaveBeenCalledWith('final');
  });

  it('legacy mobile flex-wrap в styles.css не трогает горизонтальные скроллеры', () => {
    const exclusions = stylesCss.split(":not([style*='overflow-x'])").length - 1;
    // Prettier переносит длинные селекторы на две строки — сравниваем по схлопнутым пробелам.
    const flatStyles = stylesCss.replace(/\s+/g, ' ');
    expect(exclusions).toBe(10);
    expect(flatStyles).toContain(
      ".training-screen [style*='display: flex'][style*='gap:']:not([style*='flex-direction: column']):not([style*='overflow-x'])",
    );
    expect(flatStyles).toContain(
      ".training-screen [style*='display:flex'][style*='gap:6']:not([style*='flex-direction: column']):not([style*='overflow-x'])",
    );
  });

  it('styles-athletic.css: единый контракт одной строки для всех лент шагов', () => {
    expect(athleticCss).toContain('.training-screen [data-planner-step-nav],');
    expect(athleticCss).toContain('.training-screen .manual-stepper,');
    expect(athleticCss).toContain('.training-screen .manual-wiz-steps,');
    expect(athleticCss).toContain('.training-screen .ath-step-nav,');
    expect(athleticCss).toMatch(
      /\.training-screen \[data-planner-step-nav\][\s\S]{0,400}flex-wrap:\s*nowrap !important;[\s\S]{0,200}overflow-x:\s*auto !important;/,
    );
    // эталон PL не сломан: .ath-step-nav скроллится по X, пилюли не переносятся
    expect(athleticCss).toMatch(/\.ath-step-nav\s*\{[^}]*overflow-x:\s*auto/);
    expect(athleticCss).toMatch(/\.ath-step-pill\s*\{[^}]*white-space:\s*nowrap/);
  });

  it('кардио-лента и визард ручного конструктора объявляют nowrap/скролл в разметке', () => {
    expect(cardioSrc).toContain('className="ck-wiznav ath-step-nav"');
    expect(manualWizardSrc).toMatch(
      /className="manual-wiz-steps"[\s\S]{0,420}flexWrap:\s*'nowrap'[\s\S]{0,160}overflowX:\s*'auto'/,
    );
    expect(manualWizardSrc).toMatch(/className="manual-wiz-steps"[\s\S]{0,420}scrollbarWidth:\s*'none'/);
  });
});
