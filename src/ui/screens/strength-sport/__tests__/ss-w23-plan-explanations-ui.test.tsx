/**
 * ss-w23-plan-explanations-ui.test.tsx — W5A (E2-ui): UI пояснений L0–L5 в PlanView/Runner.
 *
 * Проверки:
 *  - PlanView рендерит триггеры plan-why-plan / plan-week-why / plan-day-why /
 *    ex-why-open / ex-weight-why и сохраняет существующие ex-why-short / ex-why;
 *  - клик открывает SsWhySheet (role=dialog, aria-modal=true) с узлом нужного уровня;
 *    Escape закрывает и возвращает фокус на триггер;
 *  - provenance плана (source → текст движка; legacy без source → «Происхождение не записано»);
 *  - ручная правка (handEdited) показывает бейдж «изменено вручную»;
 *  - кнопки type=button, ≥44px, aria-haspopup="dialog", aria-label; без select/checkbox/hostile-API;
 *  - Runner: inline runner-why (aria-expanded/aria-controls) → runner-why-body с L3 + L4;
 *  - SsWhySheet отдельно: focus-trap, Escape, возврат фокуса, why-sheet-close;
 *  - workMode quick/pro рендерятся без ошибок и не скрывают safety-блоки.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import { SsIcon, SsWhySheet } from '../StrengthUI';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { exerciseWhy } from '../../../../engines/strength-sport/strength-sport-exercise-why';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const copyTextMock = vi.hoisted(() => vi.fn());
vi.mock('../clipboard', () => ({ copyText: copyTextMock }));

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WORK_MAX = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
};

function makePlan(over: Record<string, any> = {}): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WORK_MAX },
    ...over,
  } as any) as StrengthSportPlan;
  return { ...built, id: 'p-w23-explain' };
}

function baseProps(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}): PlanViewProps {
  return {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 2,
    bodyweight: 82,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: 0,
    onToggleWeek: vi.fn(),
    onUpdateEx: vi.fn(),
    onUpdateSet: vi.fn(),
    onMoveEx: vi.fn(),
    onMedleyChange: vi.fn(),
    annual: null,
    onAnnualChange: vi.fn(),
    annualCycleSel: null,
    onAnnualCycleSel: vi.fn(),
    rankedCycles: [],
    msg: '',
    setMsg: vi.fn(),
    seasonGppWeeks: 4,
    setSeasonGppWeeks: vi.fn(),
    seasonTransWeeks: 2,
    setSeasonTransWeeks: vi.fn(),
    onExportProgram: vi.fn(),
    onBuildSeason: vi.fn(),
    onBuildAnnualFromCycles: vi.fn(),
    ...over,
  };
}

function renderView(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}) {
  return render(<StrengthSportPlanView {...baseProps(plan, over)} />);
}

function q<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null {
  return root.querySelector(sel) as T | null;
}

beforeEach(() => {
  localStorage.clear();
  copyTextMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('W5A PlanView: маркеры пояснений L0–L4', () => {
  it('рендерит plan-why-plan, plan-week-why, plan-day-why, ex-why-open, ex-weight-why и сохраняет ex-why-short/ex-why', () => {
    const plan = makePlan();
    const { container } = renderView(plan);
    expect(q(container, '[data-ss="plan-why-plan"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-ss="plan-week-why"]').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll('[data-ss="plan-day-why"]').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll('[data-ss="ex-why-open"]').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll('[data-ss="ex-weight-why"]').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll('[data-ss="ex-why-short"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-ss="ex-why"]').length).toBeGreaterThan(0);
  });

  it('plan-why-plan открывает диалог с L0 (mrvMult/бюджет/safety), Escape закрывает и возвращает фокус', () => {
    const plan = makePlan();
    const { container } = renderView(plan);
    const trigger = q<HTMLButtonElement>(container, '[data-ss="plan-why-plan"]')!;
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Почему такой план?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('data-ss')).toBe('why-sheet');
    expect(dialog.textContent || '').toContain('mrvMult = 1.00');
    expect(dialog.textContent || '').toMatch(/План:/);
    expect(dialog.textContent || '').toMatch(/safety|безопасн|травм/i);
    expect(q(dialog, '[data-ss="why-node"]')?.getAttribute('data-level')).toBe('plan');
    expect(q(dialog, '[data-ss="why-node-provenance"]')).toBeTruthy();
    expect(q(dialog, '[data-ss="why-sheet-level"]')?.textContent || '').toContain('L0');
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Почему такой план?' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('plan-week-why открывает L1 недели (фаза/объём/источник)', () => {
    const plan = makePlan();
    const { container } = renderView(plan);
    fireEvent.click(q<HTMLButtonElement>(container, '[data-ss="plan-week-why"]')!);
    const dialog = screen.getByRole('dialog');
    expect(q(dialog, '[data-ss="why-sheet-level"]')?.textContent || '').toContain('L1');
    expect(q(dialog, '[data-ss="why-node"]')?.getAttribute('data-level')).toBe('week');
    const text = dialog.textContent || '';
    expect(text).toMatch(/Неделя 1/);
    expect(text).toMatch(/Фаза|фаза/);
    expect(text).toContain('Источники');
  });

  it('plan-day-why открывает L2 дня (тег/характер/фокус)', () => {
    const plan = makePlan();
    const { container } = renderView(plan);
    fireEvent.click(q<HTMLButtonElement>(container, '[data-ss="plan-day-why"]')!);
    const dialog = screen.getByRole('dialog');
    expect(q(dialog, '[data-ss="why-sheet-level"]')?.textContent || '').toContain('L2');
    expect(q(dialog, '[data-ss="why-node"]')?.getAttribute('data-level')).toBe('day');
    const text = dialog.textContent || '';
    expect(text).toMatch(/День 1/);
    expect(text).toMatch(/snatch_day|толчок|присед/i);
    expect(text).toMatch(/характер/i);
  });

  it('ex-why-open открывает L3 упражнения с what/why и источником', () => {
    const plan = makePlan();
    const firstEx = plan.weeksData[0].sessions[0].exercises[0];
    const why = exerciseWhy(firstEx.id);
    const { container } = renderView(plan);
    fireEvent.click(q<HTMLButtonElement>(container, '[data-ss="ex-why-open"]')!);
    const dialog = screen.getByRole('dialog');
    expect(q(dialog, '[data-ss="why-sheet-level"]')?.textContent || '').toContain('L3');
    expect(q(dialog, '[data-ss="why-node"]')?.getAttribute('data-level')).toBe('exercise');
    const text = dialog.textContent || '';
    if (why) {
      expect(text).toContain('Факт (exerciseWhy.what)');
      expect(text).toContain('Факт (exerciseWhy.why)');
    } else {
      expect(text).toMatch(/exerciseWhy\('/);
    }
    expect(q(dialog, '[data-ss="why-node-sources"]')?.textContent || '').toContain('strength-sport');
    expect(text).toContain('Источники');
  });

  it('ex-weight-why открывает L4 по всем сетам: вес/RIR, источник, оговорка/пробелы', () => {
    const plan = makePlan();
    const firstEx = plan.weeksData[0].sessions[0].exercises[0];
    const setsCount = Math.max(1, firstEx.workSets.length);
    const { container } = renderView(plan);
    fireEvent.click(q<HTMLButtonElement>(container, '[data-ss="ex-weight-why"]')!);
    const dialog = screen.getByRole('dialog');
    expect(q(dialog, '[data-ss="why-sheet-level"]')?.textContent || '').toContain('L4');
    const nodes = Array.from(dialog.querySelectorAll('[data-ss="why-node"]'));
    expect(nodes.length).toBe(setsCount);
    for (const n of nodes) expect(n.getAttribute('data-level')).toBe('set');
    const text = dialog.textContent || '';
    expect(text).toContain(`${firstEx.workSets[0].weight}`);
    expect(text).toMatch(/RIR/);
    expect(text).toContain('Источники');
    expect(q(dialog, '[data-ss="why-node-sources"]')?.textContent || '').toContain('strength-sport');
    expect(q(dialog, '[data-ss="why-node-uncertainty"]')).toBeTruthy();
  });

  it('ручная правка веса (decisionTrace есть, факт ≠ расчёт): бейдж «изменено вручную»', () => {
    const plan = makePlan();
    const edited: StrengthSportPlan = JSON.parse(JSON.stringify(plan));
    (edited as any).decisionTrace = { v: 1, weeks: [] };
    edited.weeksData[0].sessions[0].exercises[0].workSets[0].weight += 5;
    const { container } = renderView(edited);
    fireEvent.click(q<HTMLButtonElement>(container, '[data-ss="ex-weight-why"]')!);
    const dialog = screen.getByRole('dialog');
    const badge = q(dialog, '[data-ss="why-hand-edited"]');
    expect(badge).toBeTruthy();
    expect(badge!.textContent || '').toContain('изменено вручную');
    expect(q(dialog, '[data-ss="why-node"]')?.getAttribute('data-provenance')).toBe('manual');
  });
});

describe('W5A PlanView: provenance, кнопки, запреты, режимы', () => {
  it('plan-provenance: с source — текст движка; legacy без source — «Происхождение не записано»', () => {
    const plan = makePlan();
    const withSource: StrengthSportPlan = {
      ...plan,
      source: { path: 'builder', origin: 'builder', inputSnapshotHash: 'abc' },
    };
    const first = renderView(withSource);
    const prov = q(first.container, '[data-ss="plan-provenance"]');
    expect(prov).toBeTruthy();
    expect(prov!.textContent || '').toContain('Происхождение');
    expect(prov!.textContent || '').toContain('вход abc');
    first.unmount();

    const legacy = makePlan();
    delete (legacy as any).source;
    const second = renderView(legacy);
    const legacyProv = q(second.container, '[data-ss="plan-provenance"]');
    expect(legacyProv).toBeTruthy();
    expect(legacyProv!.textContent || '').toContain('Происхождение не записано');
  });

  it('кнопки пояснений: type=button, minHeight ≥44, aria-haspopup=dialog, aria-label', () => {
    const plan = makePlan();
    const { container } = renderView(plan);
    for (const marker of ['plan-why-plan', 'plan-week-why', 'plan-day-why', 'ex-why-open', 'ex-weight-why']) {
      const btns = Array.from(container.querySelectorAll<HTMLButtonElement>(`[data-ss="${marker}"]`));
      expect(btns.length, marker).toBeGreaterThan(0);
      for (const b of btns) {
        expect(b.getAttribute('type'), marker).toBe('button');
        expect(parseFloat(b.style.minHeight || '0'), marker).toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-haspopup'), marker).toBe('dialog');
        expect((b.getAttribute('aria-label') || '').length, marker).toBeGreaterThan(0);
      }
    }
    const dialogHost = q<HTMLButtonElement>(container, '[data-ss="plan-why-plan"]')!;
    fireEvent.click(dialogHost);
    const closeBtn = q<HTMLButtonElement>(screen.getByRole('dialog'), '[data-ss="why-sheet-close"]')!;
    expect(closeBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(closeBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(closeBtn.getAttribute('aria-label')).toBe('Закрыть');
  });

  it('новые элементы без <select>, checkbox и hostile-API (source + DOM)', () => {
    const dir = resolve(__dirname, '..');
    const src = ['StrengthUI.tsx', 'StrengthSportPlanView.tsx', 'StrengthSessionRunner.tsx']
      .map((f) => readFileSync(resolve(dir, f), 'utf8'))
      .join('\n');
    expect(src).not.toMatch(/<select[\s>]/);
    expect(src).not.toMatch(/type="checkbox"/);
    expect(src).not.toMatch(/window\.(?:confirm|alert|prompt|open)\s*\(/);
    expect(src).not.toMatch(/navigator\s*\.\s*clipboard/);
    expect(src).not.toMatch(/\.download\b/);

    const { container } = renderView(makePlan());
    expect(q(container, '[data-ss="plan-explain"] select')).toBeNull();
    expect(q(container, '[data-ss="plan-explain"] input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('workMode="quick" / "pro": рендерятся без ошибок, лист открывается, safety-блоки не скрыты', () => {
    for (const wm of ['quick', 'pro'] as const) {
      const view = renderView(makePlan(), { workMode: wm });
      const { container } = view;
      expect(q(container, '[data-ss="plan-why-plan"]'), wm).toBeTruthy();
      expect(q(container, '[data-ss="closed-loop"]'), wm).toBeTruthy();
      fireEvent.click(q<HTMLButtonElement>(container, '[data-ss="plan-why-plan"]')!);
      const dialog = screen.getByRole('dialog');
      expect(dialog.textContent || '').toContain('mrvMult = 1.00');
      expect(q(dialog, '[data-ss="why-node"]'), wm).toBeTruthy();
      const detailsText = q(dialog, '[data-ss="why-node-details"]')?.textContent || '';
      expect(detailsText, wm).toMatch(/safety|безопасн|травм/i);
      view.unmount();
    }
  });
});

describe('W5A Runner и SsWhySheet', () => {
  it('Runner: runner-why меняет aria-expanded и показывает inline runner-why-body с L3 + L4', () => {
    const plan = makePlan();
    const { container } = render(<StrengthSessionRunner plan={plan} />);
    const btn = q<HTMLButtonElement>(container, '[data-ss="runner-why"]');
    expect(btn).toBeTruthy();
    expect(btn!.getAttribute('type')).toBe('button');
    expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(btn!.getAttribute('aria-expanded')).toBe('false');
    const controls = btn!.getAttribute('aria-controls') || '';
    expect(controls).toMatch(/^runner-why-body-/);
    expect(container.querySelector(`#${controls}`)).toBeNull();

    fireEvent.click(btn!);
    expect(btn!.getAttribute('aria-expanded')).toBe('true');
    const body = container.querySelector(`#${controls}[data-ss="runner-why-body"]`) as HTMLElement | null;
    expect(body).toBeTruthy();
    const text = body!.textContent || '';
    expect(text).toContain('Следующий вес / L4');
    expect(text).toMatch(/RIR/);
    expect(text).toMatch(/Источник:/);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(btn!);
    expect(btn!.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector(`#${controls}`)).toBeNull();
  });

  it('SsWhySheet: focus-trap (Tab не выходит), Escape закрывает, фокус возвращается на триггер', () => {
    const onCloseSpy = vi.fn();
    function SheetHarness() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Открыть лист
          </button>
          <SsWhySheet
            open={open}
            title="Тестовый лист"
            level="L0 · план"
            evidence="эвристика приложения"
            onClose={() => {
              setOpen(false);
              onCloseSpy();
            }}
          >
            <button type="button">Внутренняя кнопка</button>
          </SsWhySheet>
        </div>
      );
    }
    render(<SheetHarness />);
    const trigger = screen.getByRole('button', { name: 'Открыть лист' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Тестовый лист' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('data-ss')).toBe('why-sheet');
    expect(q(dialog, '[data-ss="why-sheet-title"]')?.textContent).toBe('Тестовый лист');
    expect(q(dialog, '[data-ss="why-sheet-level"]')?.textContent || '').toContain('L0');
    expect(q(dialog, '[data-ss="why-sheet-evidence"]')?.textContent).toBe('эвристика приложения');
    expect(dialog.contains(document.activeElement)).toBe(true);

    const closeBtn = q<HTMLButtonElement>(dialog, '[data-ss="why-sheet-close"]')!;
    const innerBtn = within(dialog).getByRole('button', { name: 'Внутренняя кнопка' }) as HTMLButtonElement;
    expect(closeBtn.getAttribute('type')).toBe('button');
    expect(parseFloat(closeBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(parseFloat(closeBtn.style.minWidth || '0')).toBeGreaterThanOrEqual(44);

    // Фокус на контейнере → Tab в первый фокусируемый (close), далее inner → снова close.
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(innerBtn);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(innerBtn);
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Тестовый лист' })).toBeNull();
    expect(onCloseSpy).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(trigger);
  });

  it('SsIcon: inline SVG, aria-hidden по умолчанию, currentColor', () => {
    const { container } = render(
      <span>
        <SsIcon name="info" size={20} />
      </span>,
    );
    const svg = container.querySelector('svg[data-ss-icon="info"]');
    expect(svg).toBeTruthy();
    expect(svg!.getAttribute('aria-hidden')).toBe('true');
    expect(svg!.getAttribute('stroke')).toBe('currentColor');
    expect(svg!.getAttribute('width')).toBe('20');
    expect(svg!.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });
});
