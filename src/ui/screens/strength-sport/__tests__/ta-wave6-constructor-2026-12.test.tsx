/**
 * ta-wave6-constructor-2026-12.test.tsx — Волна 6, верхний уровень конструктора ТА/стронга:
 *  - «Готовность к сборке»: autofix-кнопки (readiness-fix-clear_cycle / readiness-fix-clear_competition_date)
 *    честно снимают заблокированный цикл / дату пика, пересчитывают чек-лист;
 *  - quick-start пресеты в шапке (quick-base / quick-pro): применяют параметры, не трогают ПМ/даты/атлета.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft, parseSsWizardDraft } from '../strength-sport-wizard-nav';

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

function readinessCard(container: HTMLElement): HTMLElement {
  const card = container.querySelector('[data-ss="readiness-card"]') as HTMLElement;
  expect(card).toBeTruthy();
  return card;
}

describe('Волна 6: autofix «Готовности к сборке» в конструкторе', () => {
  it(
    'readiness-fix-clear_cycle: снимает заблокированный цикл, warn → ok, сообщение ✓, кнопка ≥44px',
    () => {
      localStorage.setItem('he_ss_cycle_v1', 'ss-ta-bulgarian');
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({ step: 'split', mode: 'weightlifting', level: 'intermediate' }),
      );
      const { container } = render(<StrengthSportConstructor />);
      const card = readinessCard(container);

      const row = card.querySelector('[data-ss="readiness-cycle"]') as HTMLElement;
      expect(row).toBeTruthy();
      expect(row.getAttribute('data-status')).toBe('warn');
      expect(row.textContent || '').toMatch(/заблокирован/i);
      // переход к параметрам остаётся рядом с autofix
      expect(row.querySelector('[data-ss="readiness-go-params"]')).toBeTruthy();

      const fix = row.querySelector('[data-ss="readiness-fix-clear_cycle"]') as HTMLButtonElement;
      expect(fix).toBeTruthy();
      expect(fix.getAttribute('type')).toBe('button');
      expect(fix.getAttribute('aria-label')).toBe('Сбросить цикл');
      expect(fix.textContent || '').toContain('Сбросить цикл');
      expect(parseFloat(fix.style.minHeight)).toBeGreaterThanOrEqual(44);

      fireEvent.click(fix);

      const cycleAfter = card.querySelector('[data-ss="readiness-cycle"]') as HTMLElement;
      expect(cycleAfter.getAttribute('data-status')).toBe('ok');
      expect(cycleAfter.textContent || '').toContain('Цикл не выбран');
      expect(cycleAfter.querySelector('[data-ss="readiness-fix-clear_cycle"]')).toBeNull();
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain(
        '✓ Цикл сброшен — будет параметрический план',
      );
      expect(localStorage.getItem('he_ss_cycle_v1')).toBeNull();
    },
    TEST_TIMEOUT,
  );

  it(
    'readiness-fix-clear_competition_date: убирает дату пика → «Дата конкурса не задана», meet2/meet3 не трогает',
    () => {
      localStorage.setItem(WIZARD_STATE_KEY, JSON.stringify({ startDate: '2027-02-08', workMax: FULL_WM }));
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({
          step: 'split',
          mode: 'weightlifting',
          competitionDate: '2027-02-01',
          meet2Date: '2027-03-01',
        }),
      );
      const { container } = render(<StrengthSportConstructor />);
      const card = readinessCard(container);

      const row = card.querySelector('[data-ss="readiness-dates"]') as HTMLElement;
      expect(row).toBeTruthy();
      expect(row.getAttribute('data-status')).toBe('warn');
      expect(row.textContent || '').toContain('позже даты соревнования');

      const fix = row.querySelector('[data-ss="readiness-fix-clear_competition_date"]') as HTMLButtonElement;
      expect(fix).toBeTruthy();
      expect(fix.getAttribute('type')).toBe('button');
      expect(fix.getAttribute('aria-label')).toBe('Убрать дату пика');
      expect(fix.textContent || '').toContain('Убрать дату пика');
      expect(parseFloat(fix.style.minHeight)).toBeGreaterThanOrEqual(44);

      fireEvent.click(fix);

      const datesAfter = card.querySelector('[data-ss="readiness-dates"]') as HTMLElement;
      expect(datesAfter.getAttribute('data-status')).toBe('ok');
      expect(datesAfter.textContent || '').toContain('Дата конкурса не задана');
      expect(datesAfter.querySelector('[data-ss="readiness-fix-clear_competition_date"]')).toBeNull();
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain(
        '✓ Дата пика убрана — план без привязки к старту',
      );

      const draft = parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY));
      expect(draft?.data.competitionDate).toBe('');
      // Второй/третий старты не сбрасываются.
      expect(draft?.data.meet2Date).toBe('2027-03-01');
    },
    TEST_TIMEOUT,
  );

  it(
    'у ПМ/контеста autofix-кнопок нет (не выдумываем ПМ/контест)',
    () => {
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'strongman' }));
      const { container } = render(<StrengthSportConstructor />);
      const card = readinessCard(container);
      expect(card.querySelector('[data-ss="readiness-workmax"] [data-ss^="readiness-fix-"]')).toBeNull();
      expect(card.querySelector('[data-ss="readiness-contest"] [data-ss^="readiness-fix-"]')).toBeNull();
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 6: quick-start пресеты в шапке конструктора', () => {
  it(
    'quick-base: кнопки видны без плана, ≥44px; применяет 8×3, Новичок, Сила, База первой; ПМ не тронуты',
    () => {
      const { container } = render(<StrengthSportConstructor />);
      const baseBtn = container.querySelector('[data-ss="quick-base"]') as HTMLButtonElement;
      const proBtn = container.querySelector('[data-ss="quick-pro"]') as HTMLButtonElement;
      for (const b of [baseBtn, proBtn]) {
        expect(b).toBeTruthy();
        expect(b.getAttribute('type')).toBe('button');
        expect(parseFloat(b.style.minHeight)).toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label') || '').toContain('не рекомендация');
      }
      expect(baseBtn.textContent || '').toContain('Базовый старт');
      expect(proBtn.textContent || '').toContain('Силовой PRO');

      const beforeState = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
      fireEvent.click(baseBtn);
      // W4A: первый клик — inline-подтверждение перезаписи; применяет только «Применить».
      const confirm = container.querySelector('[data-ss="quick-preset-confirm"]') as HTMLElement | null;
      expect(confirm).toBeTruthy();
      expect(confirm!.textContent || '').toContain('Перезапишет выбранные недели/дни/цикл');
      fireEvent.click(container.querySelector('[data-ss="quick-preset-apply"]') as HTMLElement);

      // Остаёмся на шаге params (он открыт на чистом рендере и показывает новые значения).
      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('8');
      expect((container.querySelector('[data-ss="days-slider"]') as HTMLInputElement).value).toBe('3');
      expect(screen.getByLabelText('Цель блока').textContent || '').toContain('Сила');
      expect(screen.getByLabelText('Уровень').textContent || '').toContain('Новичок');
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain(
        '⚡ Пресет «Базовый старт» применён — проверьте ПМ и дату',
      );

      fireEvent.click(screen.getByRole('button', { name: /Методика и волны/ }));
      expect(screen.getByLabelText('Порядок').textContent || '').toContain('База первой');
      expect(screen.getByLabelText('DUP').textContent || '').toContain('Выкл');

      // ПМ и параметры атлета не изменились.
      const afterState = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
      expect(afterState.workMax).toEqual(beforeState.workMax);
      expect(afterState.workMax).toMatchObject({ snatch: 70, cleanJerk: 90, backSquat: 120, deadlift: 160 });
      expect(afterState.sex).toBe(beforeState.sex);
      expect(afterState.bodyweight).toBe(beforeState.bodyweight);
      expect(afterState.age).toBe(beforeState.age);
      expect(afterState.startDate).toBe(beforeState.startDate);

      // Черновик автосохранён с новыми параметрами.
      const draft = parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY));
      expect(draft?.data).toMatchObject({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'beginner',
        weeks: 8,
        days: 3,
        methodology: 'compound_first',
        dupMode: 'off',
        intensityTech: 'none',
        waveMode: 'all',
      });
    },
    TEST_TIMEOUT,
  );

  it(
    'quick-pro: 12×4, DUP тяж/лёгк, база первой, волна по лифтам ±10%, сообщение «Пресет», ПМ не тронуты',
    () => {
      const { container } = render(<StrengthSportConstructor />);
      const beforeState = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
      const proBtn = container.querySelector('[data-ss="quick-pro"]') as HTMLButtonElement;
      fireEvent.click(proBtn);
      fireEvent.click(container.querySelector('[data-ss="quick-preset-apply"]') as HTMLElement);

      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('12');
      expect((container.querySelector('[data-ss="days-slider"]') as HTMLInputElement).value).toBe('4');
      expect(screen.getByLabelText('Уровень').textContent || '').toContain('Средний');
      expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain(
        '⚡ Пресет «Силовой PRO» применён — проверьте ПМ и дату',
      );

      fireEvent.click(screen.getByRole('button', { name: /Методика и волны/ }));
      expect(screen.getByLabelText('Порядок').textContent || '').toContain('База первой');
      expect(screen.getByLabelText('DUP').textContent || '').toContain('Тяж/лёг');
      expect((container.querySelector('input[aria-label="Волна объёма, %"]') as HTMLInputElement).value).toBe('10');
      expect(screen.getByLabelText('Режим волны').textContent || '').toContain('По лифтам');
      for (const lift of ['Рывок', 'Толчок', 'Присед', 'Тяги']) {
        const inp = container.querySelector(`input[aria-label="Волна ${lift}, %"]`) as HTMLInputElement;
        expect(inp).toBeTruthy();
        expect(inp.value).toBe('10');
      }

      const afterState = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
      expect(afterState.workMax).toEqual(beforeState.workMax);
      expect(afterState.workMax).toMatchObject({ snatch: 70, cleanJerk: 90, backSquat: 120, deadlift: 160 });

      const draft = parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY));
      expect(draft?.data).toMatchObject({
        weeks: 12,
        days: 4,
        level: 'intermediate',
        goal: 'strength',
        methodology: 'compound_first',
        dupMode: 'heavy_light',
        intensityTech: 'none',
        volumeWaveScope: 'all',
        waveMode: 'byLift',
      });
    },
    TEST_TIMEOUT,
  );

  it(
    'пресет не трогает засеянные ПМ, даты, пол/возраст и черновик дат; снимает выбранный цикл',
    () => {
      localStorage.setItem(
        WIZARD_STATE_KEY,
        JSON.stringify({
          workMax: { snatch: 55, backSquat: 95 },
          startDate: '2027-03-01',
          sex: 'female',
          bodyweight: 63,
          age: 27,
        }),
      );
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({
          step: 'params',
          mode: 'weightlifting',
          competitionDate: '2027-05-10',
          meet2Date: '2027-06-01',
        }),
      );
      localStorage.setItem('he_ss_cycle_v1', 'ss-ta-general-8');
      const { container } = render(<StrengthSportConstructor />);
      const beforeState = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');

      fireEvent.click(container.querySelector('[data-ss="quick-pro"]') as HTMLElement);
      fireEvent.click(container.querySelector('[data-ss="quick-preset-apply"]') as HTMLElement);

      const afterState = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
      expect(afterState.workMax).toEqual(beforeState.workMax);
      expect(afterState.workMax).toMatchObject({ snatch: 55, backSquat: 95 });
      expect(afterState.startDate).toBe('2027-03-01');
      expect(afterState.sex).toBe('female');
      expect(afterState.bodyweight).toBe(63);
      expect(afterState.age).toBe(27);

      const draft = parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY));
      expect(draft?.data.competitionDate).toBe('2027-05-10');
      expect(draft?.data.meet2Date).toBe('2027-06-01');

      // Цикл пресетом снят (cycleId: '') — параметрический план.
      expect(localStorage.getItem('he_ss_cycle_v1')).toBeNull();
      expect(draft?.data.level).toBe('intermediate');
      expect(draft?.data.weeks).toBe(12);
      expect(draft?.data.days).toBe(4);
    },
    TEST_TIMEOUT,
  );
});
