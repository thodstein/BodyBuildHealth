/**
 * ss-w23-plan-visuals.test.tsx — W8A (PAR-5/TP-C-08): визуальные карточки плана ТА/стронга.
 *
 * Проверки:
 *  - карточка свёрнута по умолчанию (data-ss="plan-visuals", aria-expanded=false, lazyBody),
 *    после клика по тогглу SectionCard виден список недель;
 *  - недели: число строк = plan.weeksData.length (cap 16), номера, фаза/phaseTitle,
 *    бейджи делод/тейпер/volumeTag, totalSets/totalTonnage как в плане (без пересчёта);
 *  - полоса объёма: ширина = totalSets / max(totalSets), 0/undefined не дают NaN;
 *  - readiness: level/flags/advice/note/source + теги доказательности через evidenceTagText;
 *    без autoregulation — честное «нет данных ... это не „всё хорошо“»;
 *  - data-mode и цвет полосы зависят от plan.mode (weightlifting/strongman/hybrid);
 *  - нет мутаций плана, рендер детерминирован;
 *  - a11y/kit: h3-заголовки, списки с aria-label, полосы aria-hidden, кнопка type=button,
 *    нет select/checkbox/input, нет hostile-API и raw hex;
 *  - монтаж в StrengthSportPlanView: карточка на месте и свёрнута.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthPlanVisualsCard, PLAN_VISUALS_DISCLAIMER } from '../StrengthPlanVisualsCard';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { EVIDENCE_ACWR } from '../../../../engines/strength-sport/strength-sport-evidence';
import type { StrengthSportPlan, StrengthSportWeek } from '../../../../engines/strength-sport/strength-sport.types';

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
    weeks: 3,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WORK_MAX },
    ...over,
  } as any) as StrengthSportPlan;
  return { ...built, id: 'p-w23-visuals' };
}

function withVisualWeeks(plan: StrengthSportPlan): StrengthSportPlan {
  const weeksData: StrengthSportWeek[] = plan.weeksData.slice(0, 3).map((w, i) => {
    if (i === 0) {
      return {
        ...w,
        week: 1,
        phase: 'accumulation',
        phaseTitle: undefined,
        deload: false,
        taper: false,
        volumeTag: 'high',
        totalSets: 40,
        totalTonnage: 12000,
      };
    }
    if (i === 1) {
      return {
        ...w,
        week: 2,
        phase: 'deload',
        phaseTitle: 'Разгрузочная',
        deload: true,
        taper: false,
        volumeTag: 'low',
        totalSets: 20,
        totalTonnage: 6000,
      };
    }
    return {
      ...w,
      week: 3,
      phase: 'peaking',
      phaseTitle: undefined,
      deload: false,
      taper: true,
      volumeTag: 'base',
      totalSets: 30,
      totalTonnage: 9000,
    };
  });
  return { ...plan, weeks: weeksData.length, weeksData };
}

function textOf(el: Element | null | undefined): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function cardRoot(container: HTMLElement): HTMLElement {
  const root = container.querySelector('[data-ss="plan-visuals"]') as HTMLElement | null;
  expect(root).toBeTruthy();
  return root as HTMLElement;
}

function toggleOf(root: HTMLElement): HTMLButtonElement {
  const btn = root.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
  expect(btn).toBeTruthy();
  return btn as HTMLButtonElement;
}

function openCard(container: HTMLElement): HTMLElement {
  const root = cardRoot(container);
  fireEvent.click(toggleOf(root));
  return root;
}

function baseViewProps(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}): PlanViewProps {
  return {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 2,
    bodyweight: 82,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: null,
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

beforeEach(() => {
  localStorage.clear();
  copyTextMock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('W8A: StrengthPlanVisualsCard — недели, полоса объёма, готовность', () => {
  it('свёрнута по умолчанию: маркер, aria-expanded=false, тело не смонтировано (lazyBody), summary с неделями', () => {
    const plan = withVisualWeeks(makePlan());
    const { container } = render(<StrengthPlanVisualsCard plan={plan} />);
    const root = cardRoot(container);
    expect(root.getAttribute('data-mode')).toBe('weightlifting');
    const btn = toggleOf(root);
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(textOf(btn)).toContain('Фазы и объём · готовность');
    expect(textOf(btn)).toContain('3 нед');
    expect(textOf(btn)).toContain('готовность: нет данных');
    expect(root.querySelector('[data-ss="plan-visuals-weeks"]')).toBeNull();
  });

  it('после клика раскрывается список недель: count, номера, фазы/phaseTitle, бейджи делод/тейпер/volumeTag, сеты/тоннаж', () => {
    const plan = withVisualWeeks(makePlan());
    const { container } = render(<StrengthPlanVisualsCard plan={plan} />);
    const root = openCard(container);
    expect(toggleOf(root).getAttribute('aria-expanded')).toBe('true');

    const list = root.querySelector('[data-ss="plan-visuals-weeks"]') as HTMLElement | null;
    expect(list).toBeTruthy();
    expect(list!.tagName).toBe('UL');
    expect(list!.getAttribute('aria-label')).toBeTruthy();

    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-ss="plan-visuals-week"]'));
    expect(rows).toHaveLength(plan.weeksData.length);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.getAttribute('data-week'))).toEqual(['1', '2', '3']);

    const [r1, r2, r3] = rows;
    const t1 = textOf(r1);
    expect(t1).toContain('Нед 1');
    expect(t1).toContain('Накопление');
    expect(t1).toContain('высокая');
    expect(t1).toContain('Сеты: 40');
    expect(t1).toContain('Тоннаж: 12000 кг');
    expect(t1).not.toContain('делод');
    expect(t1).not.toContain('тейпер');
    expect(r1.getAttribute('data-volume-tag')).toBe('high');

    const t2 = textOf(r2);
    expect(t2).toContain('Нед 2');
    expect(t2).toContain('Разгрузка');
    expect(t2).toContain('Разгрузочная');
    expect(t2).toContain('делод');
    expect(t2).not.toContain('тейпер');
    expect(t2).toContain('низкая');
    expect(t2).toContain('Сеты: 20');
    expect(t2).toContain('Тоннаж: 6000 кг');
    expect(r2.getAttribute('data-deload')).toBe('true');

    const t3 = textOf(r3);
    expect(t3).toContain('Нед 3');
    expect(t3).toContain('Пик');
    expect(t3).toContain('тейпер');
    expect(t3).toContain('базовая');
    expect(t3).toContain('Сеты: 30');
    expect(t3).toContain('Тоннаж: 9000 кг');
    expect(r3.getAttribute('data-taper')).toBe('true');
  });

  it('полоса объёма: ширина = totalSets / max(totalSets); 0 и undefined не падают и не дают NaN', () => {
    const plan = withVisualWeeks(makePlan());
    const first = render(<StrengthPlanVisualsCard plan={plan} defaultOpen />);
    const fills = Array.from(first.container.querySelectorAll<HTMLElement>('[data-ss="plan-visuals-week-bar-fill"]'));
    expect(fills.map((f) => f.style.width)).toEqual(['100%', '50%', '75%']);
    for (const bar of Array.from(first.container.querySelectorAll<HTMLElement>('[data-ss="plan-visuals-week-bar"]'))) {
      expect(bar.getAttribute('aria-hidden')).toBe('true');
      expect(parseFloat(bar.style.height || '0')).toBeGreaterThanOrEqual(8);
    }
    first.unmount();

    const edgePlan: StrengthSportPlan = {
      ...plan,
      weeks: 2,
      weeksData: plan.weeksData.slice(0, 2).map((w, i) => ({
        ...w,
        week: i + 1,
        phase: 'accumulation',
        phaseTitle: undefined,
        deload: false,
        taper: false,
        volumeTag: undefined,
        totalSets: i === 0 ? 0 : undefined,
        totalTonnage: i === 0 ? 0 : undefined,
      })),
    };
    const second = render(<StrengthPlanVisualsCard plan={edgePlan} defaultOpen />);
    const rows = Array.from(second.container.querySelectorAll<HTMLElement>('[data-ss="plan-visuals-week"]'));
    expect(rows).toHaveLength(2);
    expect(textOf(rows[0])).toContain('Сеты: 0');
    expect(textOf(rows[0])).toContain('Тоннаж: 0 кг');
    expect(textOf(rows[1])).toContain('Сеты: —');
    expect(textOf(rows[1])).toContain('Тоннаж: —');
    for (const row of rows) expect(textOf(row)).not.toContain('NaN');
    for (const f of Array.from(
      second.container.querySelectorAll<HTMLElement>('[data-ss="plan-visuals-week-bar-fill"]'),
    )) {
      expect(f.style.width).toBe('0%');
    }
  });

  it('cap 16 недель: при 17 неделях показываются первые 16 и честная пометка', () => {
    const base = withVisualWeeks(makePlan());
    const many: StrengthSportPlan = {
      ...base,
      weeks: 17,
      weeksData: Array.from({ length: 17 }, (_, i) => ({
        ...base.weeksData[0],
        week: i + 1,
        totalSets: i + 1,
      })),
    };
    const { container } = render(<StrengthPlanVisualsCard plan={many} defaultOpen />);
    const root = cardRoot(container);
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-ss="plan-visuals-week"]'));
    expect(rows).toHaveLength(16);
    expect(rows[rows.length - 1].getAttribute('data-week')).toBe('16');
    expect(textOf(root.querySelector('[data-ss="plan-visuals-truncated"]'))).toContain('16 из 17');
  });

  it('readiness: level=caution, flags, advice, note, source и теги доказательности (эвристика)', () => {
    const base = withVisualWeeks(makePlan());
    const plan: StrengthSportPlan = {
      ...base,
      autoregulation: {
        level: 'caution',
        flags: ['ACWR caution (1.4)'],
        advice: ['ACWR caution: объём ×0.85, RIR+1 — правило билдера.'],
        note: 'Слой только советует.',
        source: 'ACWR — правило билдера (эвристика)',
        evidence: { acwr: EVIDENCE_ACWR },
      },
    };
    const { container } = render(<StrengthPlanVisualsCard plan={plan} />);
    expect(textOf(toggleOf(cardRoot(container)))).toContain('готовность: внимание');
    const root = openCard(container);

    const readiness = root.querySelector('[data-ss="plan-visuals-readiness"]') as HTMLElement | null;
    expect(readiness).toBeTruthy();
    const level = readiness!.querySelector('[data-ss="plan-visuals-readiness-level"]') as HTMLElement | null;
    expect(level).toBeTruthy();
    expect(level!.getAttribute('data-level')).toBe('caution');
    expect(textOf(level)).toContain('внимание');

    expect(textOf(readiness!.querySelector('[data-ss="plan-visuals-readiness-flags"]'))).toContain(
      'ACWR caution (1.4)',
    );
    expect(textOf(readiness!.querySelector('[data-ss="plan-visuals-readiness-advice"]'))).toContain('объём ×0.85');
    expect(textOf(readiness!.querySelector('[data-ss="plan-visuals-readiness-note"]'))).toContain(
      'Слой только советует',
    );
    expect(textOf(readiness!.querySelector('[data-ss="plan-visuals-readiness-source"]'))).toContain('правило билдера');

    const evRow = readiness!.querySelector('[data-ss="plan-visuals-evidence-row"][data-evidence-key="acwr"]');
    expect(evRow).toBeTruthy();
    expect(textOf(evRow)).toContain('эвристика');
    expect(textOf(evRow)).toContain('PMID 33276325');
    expect(readiness!.querySelector('[data-ss="plan-visuals-readiness-empty"]')).toBeNull();
  });

  it('readiness: маппинг level ok/caution/high и без autoregulation — честное «нет данных»', () => {
    for (const [level, label] of [
      ['ok', 'ok'],
      ['caution', 'внимание'],
      ['high', 'высокая'],
    ] as const) {
      const plan: StrengthSportPlan = {
        ...withVisualWeeks(makePlan()),
        autoregulation: { level, flags: [], advice: [], note: '', source: '' },
      };
      const view = render(<StrengthPlanVisualsCard plan={plan} defaultOpen />);
      const el = view.container.querySelector('[data-ss="plan-visuals-readiness-level"]');
      expect(el, level).toBeTruthy();
      expect(el!.getAttribute('data-level')).toBe(level);
      expect(textOf(el), level).toContain(label);
      view.unmount();
    }

    const noAuto: StrengthSportPlan = { ...withVisualWeeks(makePlan()) };
    delete (noAuto as { autoregulation?: unknown }).autoregulation;
    const { container } = render(<StrengthPlanVisualsCard plan={noAuto} defaultOpen />);
    const empty = container.querySelector('[data-ss="plan-visuals-readiness-empty"]');
    expect(empty).toBeTruthy();
    const text = textOf(empty);
    expect(text).toContain('Готовность/авторегуляция: нет данных');
    expect(text).toContain('ACWR/HRV/VBT');
    expect(text).toContain('это не «всё хорошо»');
  });

  it('plan.mode меняет data-mode и цвет полосы (--ss-wl / --ss-strong / --ss-hybrid)', () => {
    const base = withVisualWeeks(makePlan());
    const modes: Array<[StrengthSportPlan['mode'], string]> = [
      ['weightlifting', '--ss-wl'],
      ['strongman', '--ss-strong'],
      ['hybrid', '--ss-hybrid'],
    ];
    for (const [mode, token] of modes) {
      const plan: StrengthSportPlan = { ...base, mode };
      const view = render(<StrengthPlanVisualsCard plan={plan} defaultOpen />);
      const root = cardRoot(view.container);
      expect(root.getAttribute('data-mode'), mode).toBe(mode);
      const fill = root.querySelector('[data-ss="plan-visuals-week-bar-fill"]') as HTMLElement | null;
      expect(fill, mode).toBeTruthy();
      expect(`${fill!.getAttribute('style') || ''} ${fill!.style.background || ''}`, mode).toContain(token);
      view.unmount();
    }
  });

  it('не мутирует план и детерминирован (JSON до/после, одинаковый текст двух рендеров)', () => {
    const plan = withVisualWeeks(makePlan());
    const before = JSON.stringify(plan);
    const first = render(<StrengthPlanVisualsCard plan={plan} defaultOpen />);
    const text1 = textOf(cardRoot(first.container));
    first.unmount();
    const second = render(<StrengthPlanVisualsCard plan={plan} defaultOpen />);
    const text2 = textOf(cardRoot(second.container));
    expect(JSON.stringify(plan)).toBe(before);
    expect(text2).toBe(text1);
  });

  it('kit/a11y и запреты: h3-заголовки, aria-label у списков, aria-hidden у полос, type=button, без select/checkbox/input/hostile/raw-hex', () => {
    const plan: StrengthSportPlan = {
      ...withVisualWeeks(makePlan()),
      autoregulation: {
        level: 'high',
        flags: ['ACWR dangerous (1.8)'],
        advice: ['ACWR dangerous: объём ×0.60, RIR+2 — правило билдера.'],
        note: 'Слой только советует.',
        source: 'ACWR',
        evidence: { acwr: EVIDENCE_ACWR },
      },
    };
    const { container } = render(<StrengthPlanVisualsCard plan={plan} defaultOpen />);
    const root = cardRoot(container);

    const buttons = Array.from(root.querySelectorAll('button'));
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute('type')).toBe('button');
    expect(root.querySelector('select')).toBeNull();
    expect(root.querySelector('input')).toBeNull();
    expect(root.querySelector('textarea')).toBeNull();

    const headings = Array.from(root.querySelectorAll('h3')).map((h) => textOf(h));
    expect(headings).toContain('Фазы и объём по неделям');
    expect(headings.some((h) => h.includes('Готовность и усталость'))).toBe(true);

    const lists = Array.from(root.querySelectorAll('ul'));
    expect(lists.length).toBeGreaterThanOrEqual(4);
    for (const list of lists) expect(list.getAttribute('aria-label'), list.getAttribute('data-ss') || '').toBeTruthy();

    for (const bar of Array.from(root.querySelectorAll('[data-ss="plan-visuals-week-bar"]'))) {
      expect(bar.getAttribute('aria-hidden')).toBe('true');
    }
    expect(textOf(root)).toContain(PLAN_VISUALS_DISCLAIMER);
    expect(textOf(root)).toContain('Сравнение планов — в библиотеке');

    const src = readFileSync(resolve(__dirname, '..', 'StrengthPlanVisualsCard.tsx'), 'utf8');
    expect(src).not.toMatch(/<select[\s>]/);
    expect(src).not.toMatch(/type="checkbox"/);
    expect(src).not.toMatch(/window\.(?:confirm|alert|prompt|open)\s*\(/);
    expect(src).not.toMatch(/navigator\s*\.\s*clipboard/);
    expect(src).not.toMatch(/\.download\b/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('смонтирована в StrengthSportPlanView: карточка на месте и свёрнута, клик раскрывает недели', () => {
    const plan = withVisualWeeks(makePlan());
    const { container } = render(<StrengthSportPlanView {...baseViewProps(plan)} />);
    const host = container.querySelector('[data-ss="plan-visuals"]') as HTMLElement | null;
    expect(host).toBeTruthy();
    const btn = toggleOf(host!);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(host!.querySelector('[data-ss="plan-visuals-week"]')).toBeNull();

    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const rows = host!.querySelectorAll('[data-ss="plan-visuals-week"]');
    expect(rows.length).toBe(plan.weeksData.length);
  });
});
