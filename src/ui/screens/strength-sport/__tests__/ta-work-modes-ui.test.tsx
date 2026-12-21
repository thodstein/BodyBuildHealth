/**
 * ta-work-modes-ui.test.tsx — W4A (P0/P1): режимы «Быстрый / Обычный / Про» в UI.
 *  - модель workMode (normalize/алиасы/мусор/видимые шаги/подписи/resolve);
 *  - legacy без workMode = normal (7 шагов, прежние подписи);
 *  - неблокирующий онбординг первого входа (только без выбора) и переключатель в шапке;
 *  - переключение режима не сбрасывает значения/шаг/черновик и не запускает сборку;
 *  - «Быстрый»: 3 шага Старт/Сборка/План, скрытые блоки/шаги/пресеты, обязательный
 *    мини-скрин из 3 подтверждений (disabled сборки без них, сброс при изменении полей);
 *  - «Обычный»/«Про»: заготовки base/pro с видимым дисклеймером и подтверждением;
 *  - «Про»: 8 шагов (+ «Инструменты») и переходы из них;
 *  - баннер «скрыто, но действует» при понижении режима + «Показать все настройки»;
 *  - PainCard forceOpen при сохранённых stop/caution и баннер безопасности в «Быстром»;
 *  - workMode уходит в inputSnapshot (и в PlanView), контент плана от режима не зависит;
 *  - кнопки type="button"/≥44px/aria, без hostile-API.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import {
  SS_WIZARD_DRAFT_KEY,
  SS_STEPS,
  normalizeSsWorkMode,
  isValidSsWorkMode,
  visibleStepsForWorkMode,
  resolveSsOpenStep,
  quickStepLabel,
  SS_WORK_MODE_LABELS_RU,
  SS_WORK_MODE_ONBOARDING,
  SS_QUICK_WORK_MODE_ONBOARDING,
  serializeSsWizardDraft,
  parseSsWizardDraft,
} from '../strength-sport-wizard-nav';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const TEST_TIMEOUT = 30000;

const FULL_WM = {
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  snatch: 80,
  cleanJerk: 100,
  overheadPress: 70,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

const PAIN_STOP_LOG = {
  location: 'patellar',
  during010: 8,
  nextMorning010: null,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
  morningStiffness: null,
  plyoTolerated: null,
};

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

function makePlan(): any {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    bodyweight: 80,
    sex: 'male',
    workMax: { ...FULL_WM },
  } as any) as any;
}

function setDraft(data: Record<string, any>): void {
  localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft(data));
}

function stepPills(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll('[data-ss="steps"] button[data-step]')) as HTMLButtonElement[];
}

function stepPill(container: HTMLElement, id: string): HTMLButtonElement | null {
  return container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
}

function draftNow(): Record<string, any> {
  return parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY))?.data || {};
}

function clickAck(container: HTMLElement, id: string): void {
  const el = container.querySelector(`[data-ss="${id}"]`) as HTMLElement | null;
  expect(el, `маркер ${id}`).toBeTruthy();
  fireEvent.click(el!);
}

describe('W4A: модель workMode (normalize / шаги / подписи / resolve)', () => {
  it('normalize: валидные значения, алиас standard → normal, мусор/регистр/пустые → normal', () => {
    expect(normalizeSsWorkMode('quick')).toBe('quick');
    expect(normalizeSsWorkMode('normal')).toBe('normal');
    expect(normalizeSsWorkMode('pro')).toBe('pro');
    expect(normalizeSsWorkMode(' QUICK ')).toBe('quick');
    expect(normalizeSsWorkMode('standard')).toBe('normal');
    expect(normalizeSsWorkMode('STANDARD')).toBe('normal');
    for (const bad of [undefined, null, '', 'fast', 42, {}, [], true]) {
      expect(normalizeSsWorkMode(bad)).toBe('normal');
    }
    expect(isValidSsWorkMode('pro')).toBe(true);
    expect(isValidSsWorkMode('standard')).toBe(true);
    expect(isValidSsWorkMode('fast')).toBe(false);
    expect(isValidSsWorkMode(null)).toBe(false);
  });

  it('подписи и карточки онбординга: Быстрый/Обычный/Про; тексты карточек честные', () => {
    expect(SS_WORK_MODE_LABELS_RU).toEqual({ quick: 'Быстрый', normal: 'Обычный', pro: 'Про' });
    expect(SS_WORK_MODE_ONBOARDING.map((c) => c.id)).toEqual(['quick', 'normal', 'pro']);
    expect(SS_QUICK_WORK_MODE_ONBOARDING).toBe(SS_WORK_MODE_ONBOARDING);
    const byId = Object.fromEntries(SS_WORK_MODE_ONBOARDING.map((c) => [c.id, c.desc]));
    expect(byId.quick).toMatch(/3 шага \+ мини-скрин/i);
    expect(byId.normal).toMatch(/полный мастер с подсказками/i);
    expect(byId.pro).toMatch(/все параметры, инструменты, источники/i);
  });

  it('видимые шаги: quick 3 (Старт/Сборка/План), normal 7, pro 8 (+ tools); подписи', () => {
    expect(SS_STEPS).toEqual(['params', 'athlete', 'outside', 'split', 'plan', 'quality', 'export', 'tools']);
    expect(visibleStepsForWorkMode('quick')).toEqual(['params', 'split', 'plan']);
    expect(visibleStepsForWorkMode('normal')).toEqual([
      'params',
      'athlete',
      'outside',
      'split',
      'plan',
      'quality',
      'export',
    ]);
    expect(visibleStepsForWorkMode('pro')).toEqual(SS_STEPS);
    expect(visibleStepsForWorkMode(undefined)).toEqual(visibleStepsForWorkMode('normal'));
    expect(quickStepLabel('params', 'quick')).toBe('Старт');
    expect(quickStepLabel('split', 'quick')).toBe('Сборка');
    expect(quickStepLabel('plan', 'quick')).toBe('План');
    expect(quickStepLabel('params', 'normal')).toBe('1 Параметры');
    expect(quickStepLabel('athlete', 'pro')).toBe('2 Атлет');
    expect(quickStepLabel('tools', 'pro')).toContain('Инструменты');
  });

  it('resolveSsOpenStep: legacy без workMode = normal; quick скрытые → split; tools в pro с планом → tools', () => {
    // legacy-поведение (normal) без третьего аргумента
    for (const s of ['params', 'athlete', 'outside', 'split'] as const) {
      expect(resolveSsOpenStep(s, false)).toBe(s);
    }
    for (const s of ['plan', 'quality', 'export'] as const) {
      expect(resolveSsOpenStep(s, false)).toBe('split');
    }
    expect(resolveSsOpenStep('plan', true)).toBe('plan');
    // normal: tools скрыт → export с планом / split без плана
    expect(resolveSsOpenStep('tools', true, 'normal')).toBe('export');
    expect(resolveSsOpenStep('tools', false, 'normal')).toBe('split');
    // pro: tools с планом остаётся tools; без плана plan/quality/export/tools → split
    expect(resolveSsOpenStep('tools', true, 'pro')).toBe('tools');
    expect(resolveSsOpenStep('tools', false, 'pro')).toBe('split');
    expect(resolveSsOpenStep('quality', true, 'pro')).toBe('quality');
    // quick: athlete/outside/quality/export/tools → split; plan без плана → split; params/split/plan валидны
    for (const s of ['athlete', 'outside', 'quality', 'export', 'tools'] as const) {
      expect(resolveSsOpenStep(s, true, 'quick')).toBe('split');
    }
    expect(resolveSsOpenStep('plan', true, 'quick')).toBe('plan');
    expect(resolveSsOpenStep('plan', false, 'quick')).toBe('split');
    expect(resolveSsOpenStep('params', false, 'quick')).toBe('params');
    expect(resolveSsOpenStep('split', false, 'quick')).toBe('split');
    // мусор → params
    for (const bad of [null, 'nope', 42, {}]) {
      expect(resolveSsOpenStep(bad, true, 'quick')).toBe('params');
    }
  });
});

describe('W4A: legacy normal, онбординг и переключатель', () => {
  it('legacy без workMode → normal: 7 шагов и прежние подписи; переключатель — role=group/aria-pressed/≥44', () => {
    const { container } = render(<StrengthSportConstructor />);
    const steps = container.querySelector('[data-ss="steps"]') as HTMLElement;
    const pills = stepPills(container);
    expect(pills).toHaveLength(7);
    expect(steps.textContent || '').toContain('1 Параметры');
    expect(steps.textContent || '').toContain('4 Сплит');
    expect(steps.textContent || '').toContain('📤 Экспорт');
    expect(container.textContent || '').toContain('1/7 · 1 Параметры');
    const group = container.querySelector('[data-ss="work-mode"]') as HTMLElement;
    expect(group).toBeTruthy();
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Режим работы');
    for (const id of ['quick', 'normal', 'pro'] as const) {
      const btn = container.querySelector(`[data-ss="work-mode-${id}"]`) as HTMLButtonElement;
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-pressed')).toBe(id === 'normal' ? 'true' : 'false');
      expect(btn.getAttribute('aria-label')).toBe(`Режим работы: ${SS_WORK_MODE_LABELS_RU[id]}`);
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('[data-ss="work-mode-note"]')?.textContent || '').toContain('Обычный');
  });

  it('онбординг виден только без выбора; клик «Быстрый» → quick (3 шага), онбординг исчезает', () => {
    const { container } = render(<StrengthSportConstructor />);
    const onboarding = container.querySelector('[data-ss="work-mode-onboarding"]') as HTMLElement;
    expect(onboarding).toBeTruthy();
    expect(onboarding.getAttribute('role')).toBe('group');
    expect(onboarding.getAttribute('aria-label')).toBe('Выберите режим работы мастера');
    for (const id of ['quick', 'normal', 'pro'] as const) {
      const btn = container.querySelector(`[data-ss="work-mode-onboarding-${id}"]`) as HTMLButtonElement;
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-label') || '').toContain('Режим «');
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
    fireEvent.click(container.querySelector('[data-ss="work-mode-onboarding-quick"]') as HTMLElement);
    expect(container.querySelector('[data-ss="work-mode-onboarding"]')).toBeNull();
    expect(container.querySelector('[data-ss="work-mode-quick"]')?.getAttribute('aria-pressed')).toBe('true');
    const pills = stepPills(container);
    expect(pills).toHaveLength(3);
    const stepsText = container.querySelector('[data-ss="steps"]')?.textContent || '';
    expect(stepsText).toContain('Старт');
    expect(stepsText).toContain('Сборка');
    expect(stepsText).toContain('План');
    expect(container.textContent || '').toContain('1/3 · Старт');
    const d = draftNow();
    expect(d.workMode).toBe('quick');
    expect(d.workModeChosen).toBe(true);
  });

  it('онбординг НЕ показывается, если workMode есть в черновике (legacy с полем) или workModeChosen=false', () => {
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'normal' });
    const first = render(<StrengthSportConstructor />);
    expect(first.container.querySelector('[data-ss="work-mode-onboarding"]')).toBeNull();
    expect(stepPills(first.container)).toHaveLength(7);
    first.unmount();

    cleanup();
    localStorage.clear();
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'normal', workModeChosen: false });
    const second = render(<StrengthSportConstructor />);
    expect(second.container.querySelector('[data-ss="work-mode-onboarding"]')).toBeTruthy();
    expect(second.container.querySelector('[data-ss="work-mode-normal"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('переключение режима не сбрасывает значения/шаг/черновик и не запускает сборку', () => {
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'normal', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    const weeks = container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement;
    fireEvent.change(weeks, { target: { value: '10' } });
    expect(weeks.value).toBe('10');
    fireEvent.click(stepPill(container, 'split') as HTMLElement);
    expect(stepPill(container, 'split')?.getAttribute('aria-current')).toBe('step');

    fireEvent.click(container.querySelector('[data-ss="work-mode-pro"]') as HTMLElement);
    expect(container.querySelector('[data-ss="work-mode-pro"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(stepPill(container, 'split')?.getAttribute('aria-current')).toBe('step');
    expect(draftNow().weeks).toBe(10);
    expect(localStorage.getItem(PLAN_KEY)).toBeNull();
    expect(stepPills(container)).toHaveLength(8);

    fireEvent.click(container.querySelector('[data-ss="work-mode-quick"]') as HTMLElement);
    expect(container.querySelector('[data-ss="work-mode-quick"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(stepPills(container)).toHaveLength(3);
    expect(stepPill(container, 'split')?.getAttribute('aria-current')).toBe('step');
    expect(draftNow().weeks).toBe(10);
    expect(localStorage.getItem(PLAN_KEY)).toBeNull();

    fireEvent.click(stepPill(container, 'params') as HTMLElement);
    expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('10');
  });
});

describe('W4A: «Быстрый» — 3 шага, мини-скрин, сброс подтверждений', () => {
  it('quick: 3 видимых шага; скрыты Спортсмен/Вне зала/Качество/Экспорт/Инструменты, «Методика и волны» и пресеты', () => {
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    expect(stepPills(container)).toHaveLength(3);
    for (const hidden of ['athlete', 'outside', 'quality', 'export', 'tools']) {
      expect(stepPill(container, hidden)).toBeNull();
    }
    expect(container.querySelector('[data-ss="quick-base"]')).toBeNull();
    expect(container.querySelector('[data-ss="quick-pro"]')).toBeNull();
    expect(container.querySelector('[data-ss="quick-starts-note"]')).toBeNull();
    expect(container.textContent || '').not.toContain('Методика и волны');
    // На «Старте» — мини-скрин из 3 подтверждений (type=button, aria-pressed, ≥44px).
    const screenEl = container.querySelector('[data-ss="quick-safety-screen"]') as HTMLElement;
    expect(screenEl).toBeTruthy();
    for (const id of ['quick-ack-equip', 'quick-ack-injuries', 'quick-ack-dates']) {
      const btn = container.querySelector(`[data-ss="${id}"]`) as HTMLButtonElement;
      expect(btn).toBeTruthy();
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      expect(btn.getAttribute('aria-label') || '').toBeTruthy();
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
    const hint = container.querySelector('[data-ss="quick-ack-hint"]') as HTMLElement;
    expect(hint.getAttribute('role')).toBe('status');
    expect(hint.getAttribute('aria-live')).toBe('polite');
    expect(hint.textContent || '').toContain('Отметьте все 3 подтверждения — без них сборка недоступна');
  });

  it(
    'quick: «Собрать план» disabled без 3 подтверждений (видимая причина); после всех — активна и собирает план с workMode=quick',
    async () => {
      setDraft({ step: 'params', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
      const { container } = render(<StrengthSportConstructor />);
      fireEvent.click(stepPill(container, 'split') as HTMLElement);
      const missing = container.querySelector('[data-ss="quick-safety-missing"]') as HTMLElement;
      expect(missing).toBeTruthy();
      expect(missing.textContent || '').toContain('Отметьте все 3 подтверждения — без них сборка недоступна');
      expect(container.querySelector('[data-ss="quick-ack-hint"]')?.textContent || '').toContain(
        'Отметьте все 3 подтверждения — без них сборка недоступна',
      );
      // readiness-чек-лист в «Быстром» остаётся видимым (не обход гейтов).
      expect(container.querySelector('[data-ss="readiness-card"]')).toBeTruthy();
      const buildBtn = container.querySelector('[data-ss="build"]') as HTMLButtonElement;
      expect(buildBtn.disabled).toBe(true);
      expect(buildBtn.getAttribute('title') || '').toContain('3 подтверждения');
      expect(buildBtn.getAttribute('aria-describedby')).toBe('quick-safety-missing');

      fireEvent.click(stepPill(container, 'params') as HTMLElement);
      clickAck(container, 'quick-ack-equip');
      fireEvent.click(stepPill(container, 'split') as HTMLElement);
      expect((container.querySelector('[data-ss="build"]') as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(stepPill(container, 'params') as HTMLElement);
      clickAck(container, 'quick-ack-injuries');
      fireEvent.click(stepPill(container, 'split') as HTMLElement);
      expect((container.querySelector('[data-ss="build"]') as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(stepPill(container, 'params') as HTMLElement);
      clickAck(container, 'quick-ack-dates');
      expect(container.querySelector('[data-ss="quick-ack-hint"]')?.textContent || '').toContain(
        'Мини-скрин пройден — можно собирать',
      );
      fireEvent.click(stepPill(container, 'split') as HTMLElement);
      const buildNow = container.querySelector('[data-ss="build"]') as HTMLButtonElement;
      expect(buildNow.disabled).toBe(false);
      expect(container.querySelector('[data-ss="quick-safety-missing"]')).toBeNull();
      expect(container.querySelector('[data-ss="quick-ack-hint"]')?.textContent || '').toContain(
        'Мини-скрин пройден — можно собирать',
      );

      fireEvent.click(buildNow);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.workMode).toBe('quick'), {
        timeout: 15000,
      });
      await waitFor(() => expect(container.querySelector('[data-ss="exports"]')).toBeTruthy(), { timeout: 10000 });
      expect(container.textContent || '').toContain('3/3 · План');
      expect(stepPills(container)).toHaveLength(3);
      expect(stepPill(container, 'plan')?.getAttribute('aria-current')).toBe('step');
    },
    TEST_TIMEOUT,
  );

  it('quick: подтверждение дат сбрасывается при изменении даты старта (остальные остаются)', async () => {
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    clickAck(container, 'quick-ack-equip');
    clickAck(container, 'quick-ack-injuries');
    clickAck(container, 'quick-ack-dates');
    expect(container.querySelector('[data-ss="quick-ack-dates"]')?.getAttribute('aria-pressed')).toBe('true');
    const dateInput = container.querySelector('[data-ss="start-date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2027-03-01' } });
    await waitFor(() =>
      expect(container.querySelector('[data-ss="quick-ack-dates"]')?.getAttribute('aria-pressed')).toBe('false'),
    );
    expect(container.querySelector('[data-ss="quick-ack-equip"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="quick-ack-injuries"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="quick-ack-hint"]')?.textContent || '').toContain(
      'Отметьте все 3 подтверждения',
    );
  });

  it('quick: подтверждение оборудования сбрасывается при изменении инвентаря (через «Качество» в Про)', () => {
    expect(saveStrengthSportPlan(makePlan())).toBe(true);
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    clickAck(container, 'quick-ack-equip');
    clickAck(container, 'quick-ack-injuries');
    clickAck(container, 'quick-ack-dates');
    fireEvent.click(container.querySelector('[data-ss="work-mode-pro"]') as HTMLElement);
    expect(stepPills(container)).toHaveLength(8);
    fireEvent.click(stepPill(container, 'quality') as HTMLElement);
    expect(stepPill(container, 'quality')?.getAttribute('aria-current')).toBe('step');
    const equipBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Гантели',
    ) as HTMLButtonElement | undefined;
    expect(equipBtn).toBeTruthy();
    fireEvent.click(equipBtn!);
    // Возврат в «Быстрый»: шаг «Качество» скрыт → перенаправление на «Сборку».
    fireEvent.click(container.querySelector('[data-ss="work-mode-quick"]') as HTMLElement);
    expect(stepPill(container, 'split')?.getAttribute('aria-current')).toBe('step');
    fireEvent.click(stepPill(container, 'params') as HTMLElement);
    expect(container.querySelector('[data-ss="quick-ack-equip"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-ss="quick-ack-injuries"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="quick-ack-dates"]')?.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('W4A: заготовки base/pro — видимый дисклеймер и подтверждение', () => {
  it(
    'normal: заготовки видны, дисклеймер в DOM; первый клик — подтверждение, отмена не меняет state, apply меняет',
    () => {
      setDraft({ step: 'params', mode: 'weightlifting', workMode: 'normal', workModeChosen: true });
      const { container } = render(<StrengthSportConstructor />);
      const baseBtn = container.querySelector('[data-ss="quick-base"]') as HTMLButtonElement;
      const proBtn = container.querySelector('[data-ss="quick-pro"]') as HTMLButtonElement;
      expect(baseBtn).toBeTruthy();
      expect(proBtn).toBeTruthy();
      const note = container.querySelector('[data-ss="quick-starts-note"]') as HTMLElement;
      expect(note).toBeTruthy();
      expect(note.textContent || '').toContain('Заготовка параметров (не рекомендация)');

      fireEvent.click(proBtn);
      const confirm = container.querySelector('[data-ss="quick-preset-confirm"]') as HTMLElement;
      expect(confirm).toBeTruthy();
      expect(confirm.textContent || '').toContain('Перезапишет выбранные недели/дни/цикл');
      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('8');
      expect(draftNow().weeks).toBe(8);
      const cancel = container.querySelector('[data-ss="quick-preset-cancel"]') as HTMLButtonElement;
      const apply = container.querySelector('[data-ss="quick-preset-apply"]') as HTMLButtonElement;
      for (const b of [cancel, apply]) {
        expect(b.getAttribute('type')).toBe('button');
        expect(parseFloat(b.style.minHeight)).toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label') || '').toBeTruthy();
      }
      fireEvent.click(cancel);
      expect(container.querySelector('[data-ss="quick-preset-confirm"]')).toBeNull();
      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('8');
      expect(draftNow().weeks).toBe(8);

      fireEvent.click(proBtn);
      fireEvent.click(container.querySelector('[data-ss="quick-preset-apply"]') as HTMLElement);
      expect(container.querySelector('[data-ss="quick-preset-confirm"]')).toBeNull();
      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('12');
      expect((container.querySelector('[data-ss="days-slider"]') as HTMLInputElement).value).toBe('4');
      expect(draftNow().weeks).toBe(12);
      expect(draftNow().days).toBe(4);
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('Пресет «Силовой PRO» применён');
    },
    TEST_TIMEOUT,
  );
});

describe('W4A: «Про» — 8 шагов и «Инструменты»', () => {
  it(
    'pro: 8 шагов; «Инструменты» открывается, кнопки ведут на Качество/Экспорт; type=button/≥44/aria',
    () => {
      expect(saveStrengthSportPlan(makePlan())).toBe(true);
      setDraft({ step: 'plan', mode: 'weightlifting', workMode: 'pro', workModeChosen: true });
      const { container } = render(<StrengthSportConstructor />);
      expect(stepPills(container)).toHaveLength(8);
      expect(container.querySelector('[data-ss="steps"]')?.textContent || '').toContain('Инструменты');
      expect(container.textContent || '').toContain('/8 ·');

      fireEvent.click(stepPill(container, 'tools') as HTMLElement);
      expect(stepPill(container, 'tools')?.getAttribute('aria-current')).toBe('step');
      const tools = container.querySelector('[data-ss="tools"]') as HTMLElement;
      expect(tools).toBeTruthy();
      expect(tools.textContent || '').toContain('Инструменты');
      expect(tools.textContent || '').toMatch(/Режим: Про/);
      for (const id of ['tools-open-methodology', 'tools-open-quality', 'tools-open-export']) {
        const btn = container.querySelector(`[data-ss="${id}"]`) as HTMLButtonElement;
        expect(btn, id).toBeTruthy();
        expect(btn.getAttribute('type')).toBe('button');
        expect(btn.getAttribute('aria-label') || '').toBeTruthy();
        expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
        expect(btn.disabled).toBe(false);
      }
      fireEvent.click(container.querySelector('[data-ss="tools-open-quality"]') as HTMLElement);
      expect(stepPill(container, 'quality')?.getAttribute('aria-current')).toBe('step');
      expect(container.textContent || '').toContain('/8 · 6 Качество');
      fireEvent.click(stepPill(container, 'tools') as HTMLElement);
      fireEvent.click(container.querySelector('[data-ss="tools-open-export"]') as HTMLElement);
      expect(stepPill(container, 'export')?.getAttribute('aria-current')).toBe('step');
    },
    TEST_TIMEOUT,
  );

  it('pro без плана: шаг «Инструменты» открывается, кнопки качества/экспорта disabled с причиной', () => {
    setDraft({ step: 'split', mode: 'weightlifting', workMode: 'pro', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    expect(stepPills(container)).toHaveLength(8);
    fireEvent.click(stepPill(container, 'tools') as HTMLElement);
    const tools = container.querySelector('[data-ss="tools"]') as HTMLElement;
    expect(tools).toBeTruthy();
    for (const id of ['tools-open-quality', 'tools-open-export', 'tools-open-methodology']) {
      const btn = container.querySelector(`[data-ss="${id}"]`) as HTMLButtonElement;
      expect(btn.disabled, id).toBe(true);
      expect(btn.getAttribute('title') || '').toContain('Сначала собери');
    }
  });
});

describe('W4A: понижение режима — баннер «скрыто, но действует»', () => {
  it(
    'pro → normal: перечисляет не-дефолтные скрытые поля, значения сохранены; «Показать все настройки» → pro',
    () => {
      localStorage.setItem(
        WIZARD_STATE_KEY,
        JSON.stringify({ workMode: 'pro', workModeChosen: true, volumeWavePct: 10 }),
      );
      setDraft({
        step: 'params',
        mode: 'weightlifting',
        workMode: 'pro',
        workModeChosen: true,
        dupMode: 'heavy_light',
        blockModel: 'toro4',
      });
      const { container } = render(<StrengthSportConstructor />);
      expect(container.querySelector('[data-ss="work-mode-pro"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(container.querySelector('[data-ss="hidden-settings-notice"]')).toBeNull();

      fireEvent.click(container.querySelector('[data-ss="work-mode-normal"]') as HTMLElement);
      const notice = container.querySelector('[data-ss="hidden-settings-notice"]') as HTMLElement;
      expect(notice).toBeTruthy();
      const txt = notice.textContent || '';
      expect(txt).toContain('Скрыто, но продолжает действовать');
      expect(txt).toContain('DUP');
      expect(txt).toContain('тяж/лёгк');
      expect(txt).toContain('волна ±10%');
      expect(txt).toContain('блочная модель: toro4');
      // Значения не сброшены (state/черновик).
      expect(draftNow().dupMode).toBe('heavy_light');
      expect(draftNow().blockModel).toBe('toro4');
      expect(JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}').volumeWavePct).toBe(10);
      expect(localStorage.getItem(PLAN_KEY)).toBeNull();

      const showAll = container.querySelector('[data-ss="work-mode-show-all"]') as HTMLButtonElement;
      expect(showAll.getAttribute('type')).toBe('button');
      expect(parseFloat(showAll.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(showAll.getAttribute('aria-label') || '').toBeTruthy();
      fireEvent.click(showAll);
      expect(container.querySelector('[data-ss="work-mode-pro"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(container.querySelector('[data-ss="hidden-settings-notice"]')).toBeNull();
      expect(stepPills(container)).toHaveLength(8);
    },
    TEST_TIMEOUT,
  );

  it('downgrade без не-дефолтных скрытых значений — короткая строка; «Понятно» закрывает', () => {
    setDraft({ step: 'params', mode: 'weightlifting', workMode: 'pro', workModeChosen: true });
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(container.querySelector('[data-ss="work-mode-quick"]') as HTMLElement);
    const notice = container.querySelector('[data-ss="hidden-settings-notice"]') as HTMLElement;
    expect(notice).toBeTruthy();
    expect(notice.textContent || '').toContain('не-дефолтных скрытых значений нет');
    const dismiss = container.querySelector('[data-ss="hidden-settings-dismiss"]') as HTMLButtonElement;
    expect(dismiss).toBeTruthy();
    fireEvent.click(dismiss);
    expect(container.querySelector('[data-ss="hidden-settings-notice"]')).toBeNull();
    expect(container.querySelector('[data-ss="work-mode-quick"]')?.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('W4A: безопасность — PainCard forceOpen и баннер «Быстрого»', () => {
  it(
    'сохранённый stop в логе боли → PainCard на «Качестве» раскрыта (forceOpen)',
    async () => {
      localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(PAIN_STOP_LOG));
      expect(saveStrengthSportPlan(makePlan())).toBe(true);
      setDraft({ step: 'quality', mode: 'weightlifting', workMode: 'normal', workModeChosen: true });
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(container.querySelector('[data-ss="pain-advisory-host"]')).toBeTruthy());
      const head = container.querySelector('[data-ss="pain-advisory-host"] .ss-sec-head') as HTMLElement;
      expect(head).toBeTruthy();
      expect(head.getAttribute('aria-expanded')).toBe('true');
    },
    TEST_TIMEOUT,
  );

  it('quick «Сборка»: при stop/caution — заметный баннер с кнопкой; без отметки — «не проводилась — не значит „всё хорошо“»', () => {
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(PAIN_STOP_LOG));
    setDraft({ step: 'split', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const first = render(<StrengthSportConstructor />);
    const banner = first.container.querySelector('[data-ss="quick-safety-banner"]') as HTMLElement;
    expect(banner).toBeTruthy();
    expect(banner.textContent || '').toContain('Боль/красные флаги отмечены: повышения ограничены');
    const openPain = banner.querySelector('[data-ss="quick-open-pain"]') as HTMLButtonElement;
    expect(openPain).toBeTruthy();
    expect(openPain.getAttribute('type')).toBe('button');
    expect(parseFloat(openPain.style.minHeight)).toBeGreaterThanOrEqual(44);
    first.unmount();

    cleanup();
    localStorage.clear();
    setDraft({ step: 'split', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
    const second = render(<StrengthSportConstructor />);
    const banner2 = second.container.querySelector('[data-ss="quick-safety-banner"]') as HTMLElement;
    expect(banner2).toBeTruthy();
    expect(banner2.textContent || '').toContain('Проверка боли/флагов не проводилась — это не значит „всё хорошо“');
  });
});

describe('W4A: workMode в inputSnapshot/PlanView и инварианты контента', () => {
  it(
    'одинаковый вход в quick и normal даёт одинаковый контент плана; различается только inputSnapshot.workMode',
    async () => {
      setDraft({ step: 'params', mode: 'weightlifting', workMode: 'quick', workModeChosen: true });
      const { container } = render(<StrengthSportConstructor />);
      clickAck(container, 'quick-ack-equip');
      clickAck(container, 'quick-ack-injuries');
      clickAck(container, 'quick-ack-dates');
      fireEvent.click(stepPill(container, 'split') as HTMLElement);
      fireEvent.click(container.querySelector('[data-ss="build"]') as HTMLElement);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.workMode).toBe('quick'), { timeout: 15000 });
      const quickPlan: any = loadStrengthSportPlan();
      const quickWeeks = JSON.stringify(quickPlan.weeksData);
      expect(quickPlan.id).toBeTruthy();

      // Переключаемся в «Обычный» (upgrade) и пересобираем тот же вход.
      fireEvent.click(container.querySelector('[data-ss="work-mode-normal"]') as HTMLElement);
      fireEvent.click(stepPill(container, 'split') as HTMLElement);
      const build2 = container.querySelector('[data-ss="build"]') as HTMLButtonElement;
      expect(build2.disabled).toBe(false);
      fireEvent.click(build2);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.workMode).toBe('normal'), {
        timeout: 15000,
      });
      const normalPlan: any = loadStrengthSportPlan();
      expect(JSON.stringify(normalPlan.weeksData)).toBe(quickWeeks);
      expect(normalPlan.id).toBe(quickPlan.id);
    },
    TEST_TIMEOUT,
  );

  it('source-guard: PlanView получает workMode; input содержит workMode; нет window.confirm/alert/prompt', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/strength-sport/StrengthSportConstructor.tsx'),
      'utf8',
    );
    expect(src).toMatch(/<StrengthSportPlanView[\s\S]{0,200}workMode=\{workMode\}/);
    expect(src).toMatch(/let input: StrengthSportInput = \{\s*mode,\s*workMode,/);
    expect(src).not.toMatch(/window\s*\.\s*(confirm|alert|prompt)\s*\(/);
  });
});
