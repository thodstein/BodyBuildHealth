/**
 * ss-w23-two-paths-ui.test.tsx — W3A-int (P1) + W6B UI: два пути («Что делаем?» →
 * каталог / мастер / «Мои планы»), провенанс UI-адаптаций и ПЭД-карточка.
 *
 * Покрытие:
 *  - home на params без плана (не блокирует мастер/шаги), path-builder/back-to-paths;
 *  - каталог: открытие/назад, скрытие шагов; адаптация ss-цикла → cycleId/шаг split/баннер;
 *  - внешние LMS только чтение; гейты профиля (жёсткая травма) передаются в каталог;
 *  - «Мои планы» (path-saved/open-saved) в любом режиме, saved-back, загрузка из библиотеки;
 *  - plan.source: adapt+weakPoints → ui_weakpoint + origin adapted; faithful — без UI-адаптаций;
 *  - ПЭД-карточка: quality (normal) с веществами профиля, фаза/антидопинг, без полей доз;
 *    quick «Сборка» — compact-блок; PlanView — plan-ped-card; Runner — runner-ped-note;
 *  - kit-контракт: type=button/≥44px, без select/checkbox/hostile-API.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import { SS_WIZARD_DRAFT_KEY, parseSsWizardDraft, serializeSsWizardDraft } from '../strength-sport-wizard-nav';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const TEST_TIMEOUT = 30000;

const FULL_WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

function q<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null {
  return root.querySelector(sel) as T | null;
}

function setDraft(data: Record<string, any>): void {
  localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft(data));
}

function draftNow(): Record<string, any> {
  return parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY))?.data || {};
}

function makePlan(over: Record<string, any> = {}): StrengthSportPlan {
  const { id, ...rest } = over;
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...FULL_WM },
    ...rest,
  } as any) as StrengthSportPlan;
  return { ...built, id: id || 'p-w23-two-paths' };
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

function findAdaptableSsCard(container: HTMLElement): HTMLElement | null {
  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="catalog-card"][data-runner="ss-cycle"]'));
  return (
    cards.find((card) => {
      const btn = card.querySelector<HTMLButtonElement>('[data-ss="catalog-adapt"]');
      return !!btn && !btn.disabled;
    }) ?? null
  );
}

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

describe('W3A-int: стартовый выбор пути в конструкторе', () => {
  it('home на params без плана не блокирует мастер; path-builder скрывает home, back-to-paths возвращает без сброса', () => {
    const { container } = render(<StrengthSportConstructor />);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();
    expect(q(container, '[data-ss="steps"]')).toBeTruthy();
    expect(q(container, '[data-ss="weeks-slider"]')).toBeTruthy();

    const weeks = q<HTMLInputElement>(container, '[data-ss="weeks-slider"]')!;
    fireEvent.change(weeks, { target: { value: '10' } });

    const builderBtn = q<HTMLButtonElement>(container, '[data-ss="path-builder"]')!;
    expect(builderBtn).toBeTruthy();
    expect(builderBtn.getAttribute('type')).toBe('button');
    expect(builderBtn.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(builderBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(builderBtn);

    expect(q(container, '[data-ss="two-paths-home"]')).toBeNull();
    expect(q(container, '[data-ss="steps"]')).toBeTruthy();
    const back = q<HTMLButtonElement>(container, '[data-ss="back-to-paths"]')!;
    expect(back).toBeTruthy();
    expect(back.getAttribute('type')).toBe('button');
    expect(back.getAttribute('aria-label')).toBe('Выбрать другой путь');
    expect(parseFloat(back.style.minHeight)).toBeGreaterThanOrEqual(44);

    fireEvent.click(back);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();
    expect(q<HTMLInputElement>(container, '[data-ss="weeks-slider"]')!.value).toBe('10');
  });

  it('path-catalog открывает каталог, скрывает шаги и home; catalog-back возвращает home', () => {
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(q(container, '[data-ss="path-catalog"]')!);
    expect(q(container, '[data-ss="catalog"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-ss="catalog-card"]').length).toBeGreaterThan(0);
    expect(q(container, '[data-ss="steps"]')).toBeNull();
    expect(q(container, '[data-ss="two-paths-home"]')).toBeNull();
    expect(q(container, '[data-ss="weeks-slider"]')).toBeNull();

    const back = q<HTMLButtonElement>(container, '[data-ss="catalog-back"]')!;
    expect(back.getAttribute('type')).toBe('button');
    expect(parseFloat(back.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(back);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();
    expect(q(container, '[data-ss="catalog"]')).toBeNull();
  });

  it('catalog-adapt у ss-цикла ставит cycleId, открывает шаг split (в quick — «Сборка») и показывает основу', () => {
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(q(container, '[data-ss="path-catalog"]')!);
    const card = findAdaptableSsCard(container);
    expect(card).toBeTruthy();
    const cardId = card!.getAttribute('data-id') || '';
    const cycleId = cardId.replace(/^ss:/, '');
    expect(cycleId).toBeTruthy();

    fireEvent.click(card!.querySelector('[data-ss="catalog-adapt"]')!);
    expect(q(container, '[data-ss="catalog"]')).toBeNull();
    expect(q(container, '[data-ss="steps"]')).toBeTruthy();
    expect(q(container, '[data-ss="steps"] button[data-step="split"]')?.getAttribute('aria-current')).toBe('step');

    const current = q(container, '[data-ss="cycle-current"]')!;
    expect(current).toBeTruthy();
    expect(current.getAttribute('data-cycle-id')).toBe(cycleId);
    expect(current.textContent || '').toContain(cycleId);
    expect(q(container, '[data-ss="catalog-basis-banner"]')).toBeTruthy();
    expect(localStorage.getItem('he_ss_cycle_v1')).toBe(cycleId);
    expect(q(container, '[data-ss="msg"]')?.textContent || '').toContain('Основа:');
  });

  it('quick: catalog-adapt открывает «Сборку» (split) с выбранным циклом и compact ПЭД-карточкой', () => {
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();
    fireEvent.click(q(container, '[data-ss="path-catalog"]')!);
    const card = findAdaptableSsCard(container);
    expect(card).toBeTruthy();
    fireEvent.click(card!.querySelector('[data-ss="catalog-adapt"]')!);
    const splitPill = q(container, '[data-ss="steps"] button[data-step="split"]')!;
    expect(splitPill).toBeTruthy();
    expect(splitPill.getAttribute('aria-current')).toBe('step');
    expect(splitPill.textContent || '').toContain('Сборка');
    expect(q(container, '[data-ss="cycle-current"]')).toBeTruthy();
    expect(q(container, '[data-ss="ped-context"]')).toBeTruthy();
    expect(q(container, '[data-ss="steps"] button[data-step="export"]')).toBeNull();
  });

  it('при сохранённом плане home не показывается (мастер доступен, шаги видны)', () => {
    expect(saveStrengthSportPlan(makePlan({ id: 'p-with-plan-home' }))).toBe(true);
    const { container } = render(<StrengthSportConstructor />);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeNull();
    expect(q(container, '[data-ss="steps"]')).toBeTruthy();
    expect(q(container, '[data-ss="weeks-slider"]')).toBeTruthy();
  });

  it('внешний LMS-шаблон в каталоге не адаптируется (нет catalog-adapt, только чтение)', () => {
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(q(container, '[data-ss="path-catalog"]')!);
    const ext = q(container, '[data-ss="catalog-card"][data-runner="external-lms"]');
    expect(ext).toBeTruthy();
    expect(ext!.querySelector('[data-ss="catalog-adapt"]')).toBeNull();
    expect(ext!.textContent || '').toMatch(/только чтение/i);
  });

  it('гейты профиля передаются в каталог: жёсткая травма из state → карточки blocked/requires с причиной', () => {
    localStorage.setItem(WIZARD_STATE_KEY, JSON.stringify({ injuries: [{ location: 'knee', exclude: true }] }));
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(q(container, '[data-ss="path-catalog"]')!);
    const fits = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="catalog-fit"]'));
    expect(fits.length).toBeGreaterThan(0);
    const nonOk = fits.filter((el) => el.getAttribute('data-fit') !== 'ok');
    expect(nonOk.length).toBeGreaterThan(0);
    expect(nonOk.some((el) => /травм/i.test(el.textContent || ''))).toBe(true);
    expect(nonOk.some((el) => /Недоступна|Требует адаптации/.test(el.textContent || ''))).toBe(true);
  });
});

describe('W3A-int: «Мои планы» и загрузка библиотеки', () => {
  it('path-saved из home открывает plans-library (defaultOpen) и saved-back возвращает home', () => {
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(q(container, '[data-ss="path-saved"]')!);
    expect(q(container, '[data-ss="plans-library"]')).toBeTruthy();
    expect(q(container, '[data-ss="library-empty"]')).toBeTruthy();
    expect(q(container, '[data-ss="steps"]')).toBeNull();

    const back = q<HTMLButtonElement>(container, '[data-ss="saved-back"]')!;
    expect(back).toBeTruthy();
    expect(back.getAttribute('type')).toBe('button');
    expect(back.getAttribute('aria-label')).toBe('Назад');
    expect(parseFloat(back.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(back);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();
    expect(q(container, '[data-ss="plans-library"]')).toBeNull();
  });

  it('quick: open-saved из шапки открывает «Мои планы» без шага export; saved-back возвращает quick-мастер', () => {
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    const open = q<HTMLButtonElement>(container, '[data-ss="open-saved"]')!;
    expect(open).toBeTruthy();
    expect(open.getAttribute('type')).toBe('button');
    expect(open.getAttribute('aria-label')).toBe('Открыть мои планы');
    expect(parseFloat(open.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(open);
    expect(q(container, '[data-ss="plans-library"]')).toBeTruthy();
    expect(q(container, '[data-ss="steps"]')).toBeNull();
    expect(container.querySelectorAll('[data-ss="steps"] button[data-step="export"]').length).toBe(0);

    fireEvent.click(q(container, '[data-ss="saved-back"]')!);
    expect(q(container, '[data-ss="steps"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-ss="steps"] button[data-step]').length).toBe(3);
    expect(q(container, '[data-ss="two-paths-home"]')).toBeTruthy();
  });

  it('«Мои планы»: «Загрузить» из библиотеки открывает план (шаг План, provenance)', () => {
    expect(saveStrengthSportPlan(makePlan({ id: 'p-saved-library' }))).toBe(true);
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(q(container, '[data-ss="open-saved"]')!);
    const items = container.querySelectorAll('[data-ss="library-item"]');
    expect(items.length).toBe(1);
    const loadBtn = Array.from(items[0].querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Загрузить',
    ) as HTMLButtonElement;
    expect(loadBtn).toBeTruthy();
    fireEvent.click(loadBtn);
    expect(q(container, '[data-ss="plans-library"]')).toBeNull();
    expect(q(container, '[data-ss="plan-provenance"]')).toBeTruthy();
  });
});

describe('W3A-int: provenance UI-адаптаций (adapt vs faithful)', () => {
  it(
    'adapt-цикл + weakPoints: plan.source.adaptations содержит ui_weakpoint, origin → adapted',
    async () => {
      localStorage.setItem('he_ss_cycle_v1', 'ss-ta-general-8');
      localStorage.setItem('he_ss_cycle_mode_v1', 'adapt');
      setDraft({
        step: 'split',
        mode: 'weightlifting',
        level: 'intermediate',
        workMode: 'normal',
        workModeChosen: true,
        weakPoints: ['jerk_drive'],
        weeks: 8,
        days: 5,
      });
      const { container } = render(<StrengthSportConstructor />);
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(() => expect(loadStrengthSportPlan()?.source).toBeTruthy(), { timeout: 15000 });
      const plan: any = loadStrengthSportPlan();
      expect(plan.patternId).toBe('cycle:ss-ta-general-8');
      const uiAd = (plan.source.adaptations || []).find((a: any) => a?.kind === 'ui_weakpoint');
      expect(uiAd).toBeTruthy();
      expect(plan.source.origin).toBe('adapted');
    },
    TEST_TIMEOUT,
  );

  it(
    'faithful-цикл + weakPoints: UI-адаптации не применяются и не пишутся в source',
    async () => {
      localStorage.setItem('he_ss_cycle_v1', 'ss-ta-general-8');
      localStorage.setItem('he_ss_cycle_mode_v1', 'faithful');
      setDraft({
        step: 'split',
        mode: 'weightlifting',
        level: 'intermediate',
        workMode: 'normal',
        workModeChosen: true,
        weakPoints: ['jerk_drive'],
        weeks: 8,
        days: 5,
      });
      const { container } = render(<StrengthSportConstructor />);
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(() => expect(loadStrengthSportPlan()?.source).toBeTruthy(), { timeout: 15000 });
      const plan: any = loadStrengthSportPlan();
      expect(plan.patternId).toBe('cycle:ss-ta-general-8');
      expect((plan.source.adaptations || []).some((a: any) => a?.kind === 'ui_weakpoint')).toBe(false);
    },
    TEST_TIMEOUT,
  );
});

describe('W6B: ПЭД-карточка в конструкторе, плане и раннере', () => {
  it('quality (normal): ped-honesty-note + ped-context; вещества профиля, фаза и антидопинг; без полей доз', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        pharma: { currentSubstances: [{ id: 'testosterone', name: 'Тестостерон', doseMg: 500 }] },
      }),
    );
    expect(saveStrengthSportPlan(makePlan())).toBe(true);
    setDraft({ step: 'quality', mode: 'weightlifting', workMode: 'normal', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    expect(q(container, '[data-ss="ped-honesty-note"]')).toBeTruthy();

    const root = q(container, '[data-ss="ped-context"]')!;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-phase')).toBe('unknown');
    const head = root.querySelector('.ss-sec-head') as HTMLElement | null;
    expect(head).toBeTruthy();
    expect(head!.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head!);
    expect(head!.getAttribute('aria-expanded')).toBe('true');

    const substances = q(root, '[data-ss="ped-substances"]')!;
    expect(substances).toBeTruthy();
    expect(substances.textContent || '').toContain('Тестостерон');
    expect(substances.textContent || '').not.toContain('500');
    expect(root.querySelectorAll('input').length).toBe(0);
    expect(root.querySelectorAll('select').length).toBe(0);

    fireEvent.click(q(root, '[data-ss="ped-phase-pct"]')!);
    expect(q(root, '[data-ss="ped-phase-pct"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(root.getAttribute('data-phase')).toBe('pct');
    expect(draftNow().pedPhase).toBe('pct');

    const contested = q(root, '[data-ss="ped-contested"]')!;
    expect(contested.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(contested);
    expect(contested.getAttribute('aria-pressed')).toBe('true');
    expect(root.getAttribute('data-contested')).toBe('true');
    expect(q(root, '[data-ss="ped-antidoping"]')?.textContent || '').toContain('WADA 2026');
    expect(q(root, '[data-ss="ped-disclaimer"]')).toBeTruthy();

    for (const btn of Array.from(root.querySelectorAll('button'))) {
      expect(btn.getAttribute('type')).toBe('button');
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
  });

  it('quick «Сборка»: compact ped-context, предупреждения/дисклеймер раскрываются, справочник добавок скрыт', () => {
    setDraft({ step: 'split', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    expect(q(container, '[data-ss="quick-safety-banner"]')).toBeTruthy();
    const root = q(container, '[data-ss="ped-context"]')!;
    expect(root).toBeTruthy();
    expect(root.textContent || '').toContain('mrvMult = 1.00');
    expect(root.textContent || '').toContain('дозы не назначаются');

    fireEvent.click(root.querySelector('.ss-sec-head')!);
    expect(q(root, '[data-ss="ped-status"]')).toBeTruthy();
    expect(root.querySelectorAll('[data-ss^="ped-notice-"]').length).toBeGreaterThan(0);
    expect(q(root, '[data-ss="ped-disclaimer"]')).toBeTruthy();
    expect(q(root, '[data-ss="ped-supplements-block"]')).toBeNull();
    expect(root.querySelectorAll('input').length).toBe(0);
  });

  it('PlanView: inputSnapshot.peds/pedContext → plan-ped-card с веществами, фазой и предупреждениями', () => {
    const base = makePlan({ weeks: 2, daysPerWeek: 2 });
    const plan: StrengthSportPlan = {
      ...base,
      inputSnapshot: {
        ...(base.inputSnapshot as any),
        peds: ['testosterone'],
        pedContext: { phase: 'pct', contested: true },
      },
    };
    const { container } = render(<StrengthSportPlanView {...baseViewProps(plan)} />);
    const host = q(container, '[data-ss="plan-ped-card"]')!;
    expect(host).toBeTruthy();
    const root = q(host, '[data-ss="ped-context"]')!;
    expect(root).toBeTruthy();
    expect(root.textContent || '').toContain('mrvMult = 1.00');
    fireEvent.click(root.querySelector('.ss-sec-head')!);
    expect(q(root, '[data-ss="ped-substances"]')?.textContent || '').toContain('testosterone');
    expect(q(root, '[data-ss="ped-phase-pct"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(q(root, '[data-ss="ped-contested"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelectorAll('[data-ss^="ped-notice-"]').length).toBeGreaterThan(0);
    expect(q(root, '[data-ss="ped-disclaimer"]')).toBeTruthy();
  });

  it('StrengthSessionRunner: строка runner-ped-note с mrvMult=1.00 и без доз', () => {
    const plan = makePlan({ weeks: 2, daysPerWeek: 2 });
    const { container } = render(<StrengthSessionRunner plan={plan} />);
    const note = q(container, '[data-ss="runner-ped-note"]')!;
    expect(note).toBeTruthy();
    const text = note.textContent || '';
    expect(text).toContain('ПЭД-контекст');
    expect(text).toContain('mrvMult = 1.00');
    expect(text).toContain('дозы не назначаются');
    expect(parseFloat(note.style.fontSize || '0')).toBeGreaterThanOrEqual(12);
  });
});

describe('W3A-int/W6B: kit-контракт и запреты', () => {
  it('новые кнопки — type=button/aria-label/≥44px; нет select/checkbox/hostile-API', () => {
    const { container } = render(<StrengthSportConstructor />);
    for (const marker of ['path-catalog', 'path-builder', 'path-saved', 'open-saved']) {
      const btn = q<HTMLButtonElement>(container, `[data-ss="${marker}"]`);
      expect(btn, marker).toBeTruthy();
      expect(btn!.getAttribute('type')).toBe('button');
      expect(btn!.getAttribute('aria-label')).toBeTruthy();
      expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelectorAll('select')).toHaveLength(0);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    fireEvent.click(q(container, '[data-ss="path-builder"]')!);
    const back = q<HTMLButtonElement>(container, '[data-ss="back-to-paths"]')!;
    expect(back.getAttribute('type')).toBe('button');
    expect(parseFloat(back.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(back.getAttribute('aria-label')).toBeTruthy();

    const src = [
      'StrengthSportConstructor.tsx',
      'StrengthSportExportStep.tsx',
      'StrengthSportQualityStep.tsx',
      'StrengthSportSeasonCard.tsx',
      'StrengthSportCheckinCard.tsx',
      'StrengthSportEquipmentHealthCard.tsx',
      'StrengthSportOutsideStep.tsx',
      'StrengthSportToolsStep.tsx',
      'StrengthSportGymProfilesBlock.tsx',
      'strength-sport-season-controller.ts',
      'strength-sport-planview-derived.ts',
      'useStrengthSportPlanHistory.ts',
      'useStrengthSportPlanAnnualHistory.ts',
      'useStrengthSportPlanLive.ts',
      'useStrengthSportPlanUi.ts',
      'useStrengthSportPlanActions.ts',
      'StrengthSportPlanView.tsx',
      'StrengthSessionRunner.tsx',
    ]
      .map((f) => readFileSync(resolve(__dirname, '..', f), 'utf8'))
      .join('\n');
    expect(src).not.toMatch(/window\.(?:confirm|alert|prompt|open)\s*\(/);
    expect(src).not.toMatch(/navigator\s*\.\s*clipboard/);
  });
});
