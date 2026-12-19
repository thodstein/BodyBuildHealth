/**
 * ss-wave17-pain-reset-equipment.test.tsx — волна 17 (P3, фикс-раунд):
 *  - сброс замера боли НЕ шлёт he-ss-pain-updated и НЕ меняет SS_PAIN_LOG_KEY до «Сохранить отметку»;
 *    рядом с формой — честная подсказка pain-reset-note; событие только после успешного сохранения;
 *  - legacy-оборудование из сохранённого плана (snapshot.equipment) и старого персиста хука
 *    нормализуется к каноническим чипам: ['barbell','sled'] → ['barbell','other'],
 *    ['kettlebell'] → ['other']; ['bodyweight'] (пустой канон) не затирается.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthPainAdvisoryCard } from '../StrengthPainAdvisoryCard';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { EQUIP_RU } from '../StrengthUI';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { hasSpecialtyEquipment } from '../../../../engines/strength-sport/strength-sport-pool.engine';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const TEST_TIMEOUT = 30000;

const RED_LOG = {
  location: 'patellar',
  during010: 7,
  nextMorning010: 4,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
  morningStiffness: null,
  plyoTolerated: null,
};

const WM = {
  backSquat: 150,
  frontSquat: 125,
  deadlift: 190,
  snatch: 85,
  cleanJerk: 105,
  overheadPress: 70,
  yokeWalk: 230,
  farmersWalk: 155,
  atlasStone: 115,
};

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

describe('Волна 17: P3 — сброс замера боли не трогает сохранённую отметку до save', () => {
  it('reset не шлёт he-ss-pain-updated и не меняет SS_PAIN_LOG_KEY; событие и запись — только после «Сохранить отметку»', () => {
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_LOG));
    const before = localStorage.getItem(SS_PAIN_LOG_KEY);
    const updated = vi.fn();
    window.addEventListener('he-ss-pain-updated', updated);
    try {
      const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
      // Загружена сохранённая красная отметка.
      expect((screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement).value).toBe('7');
      // Честная подсказка рядом с формой/кнопками «Сбросить замер».
      const note = container.querySelector('[data-ss="pain-reset-note"]') as HTMLElement | null;
      expect(note).toBeTruthy();
      expect(note!.textContent || '').toContain('Сброс применится к сохранённой отметке после «Сохранить отметку»');

      fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли во время нагрузки' }));
      expect((screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement).value).toBe('0');
      expect(container.textContent).toContain('не заполнено (0–10)');
      // Сохранённая запись и событие не изменились до сохранения.
      expect(localStorage.getItem(SS_PAIN_LOG_KEY)).toBe(before);
      expect(updated).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли на следующее утро' }));
      expect(container.textContent).toContain('Боль-мониторинг: не заполнен');
      expect(localStorage.getItem(SS_PAIN_LOG_KEY)).toBe(before);
      expect(updated).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
      const saved = JSON.parse(localStorage.getItem(SS_PAIN_LOG_KEY) || 'null');
      expect(saved.during010).toBeNull();
      expect(saved.nextMorning010).toBeNull();
      expect(saved.location).toBe('patellar');
      expect(updated).toHaveBeenCalledTimes(1);
      expect(container.querySelector('[data-ss="pain-save-status"]')?.textContent).toContain('Отметка сохранена');
    } finally {
      window.removeEventListener('he-ss-pain-updated', updated);
    }
  });

  it('ошибка сохранения (квота) не шлёт he-ss-pain-updated и не меняет сохранённую отметку', () => {
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(RED_LOG));
    const before = localStorage.getItem(SS_PAIN_LOG_KEY);
    const updated = vi.fn();
    window.addEventListener('he-ss-pain-updated', updated);
    const orig = localStorage.setItem;
    (localStorage as any).setItem = function patched(key: string, value: string) {
      if (key === SS_PAIN_LOG_KEY) throw new Error('quota');
      return orig.call(localStorage, key, value);
    };
    try {
      const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
      fireEvent.click(screen.getByRole('button', { name: 'Сбросить замер боли во время нагрузки' }));
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
      expect(container.querySelector('[data-ss="pain-save-status"]')?.textContent).toContain('Не удалось сохранить');
      expect(updated).not.toHaveBeenCalled();
      expect(localStorage.getItem(SS_PAIN_LOG_KEY)).toBe(before);
    } finally {
      (localStorage as any).setItem = orig;
      window.removeEventListener('he-ss-pain-updated', updated);
    }
  });
});

function makeLegacyPlan(equipment: string[]) {
  return buildStrengthSportPlan({
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WM },
    equipment,
  } as any) as any;
}

function sectionByTitle(container: HTMLElement, title: string) {
  const titleEl = within(container).getByText(title, { selector: 'div' });
  const section = titleEl.closest('section') as HTMLElement | null;
  if (!section) throw new Error(`не найдена секция «${title}»`);
  const head = section.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
  return { section, head };
}

function openSection(container: HTMLElement, title: string): HTMLElement {
  const { section, head } = sectionByTitle(container, title);
  if (!head) throw new Error(`секция «${title}» не collapsible`);
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
  expect(head.getAttribute('aria-expanded')).toBe('true');
  return section;
}

describe('Волна 17: P3 — legacy-оборудование нормализуется при гидратации конструктора', () => {
  it(
    "план со snapshot.equipment ['barbell','sled'] → активны чипы «Штанга» и «Прочее (спецснаряды…)», персист канонический",
    async () => {
      const plan = makeLegacyPlan(['barbell', 'sled']);
      // Снапшот старого плана хранит legacy-алиас как есть — нормализует конструктор.
      expect(plan.inputSnapshot?.equipment).toEqual(['barbell', 'sled']);
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'quality', mode: 'strongman' }));

      const { container } = render(<StrengthSportConstructor />);
      await screen.findByText('Оборудование и здоровье', { selector: 'div' }, { timeout: 10000 });
      const eqSection = openSection(container, 'Оборудование и здоровье');
      const chip = (eq: keyof typeof EQUIP_RU) =>
        within(eqSection).getByRole('button', { name: EQUIP_RU[eq] }) as HTMLButtonElement;

      expect(chip('barbell').getAttribute('aria-pressed')).toBe('true');
      expect(chip('other').getAttribute('aria-pressed')).toBe('true');
      expect(chip('machine').getAttribute('aria-pressed')).toBe('false');
      expect(chip('dumbbell').getAttribute('aria-pressed')).toBe('false');

      await waitFor(() => {
        const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
        expect(st.equipment).toEqual(['barbell', 'other']);
      });
    },
    TEST_TIMEOUT,
  );

  it(
    "старый персист хука equipment ['kettlebell'] → ['other']; ['bodyweight'] (пустой канон) не затирается",
    async () => {
      // Семантика, а не только персист: ['bodyweight'] — НЕ спецснаряд (pool/builder
      // трактуют его как «без спецснарядов»), а legacy 'kettlebell' — спецснаряд.
      expect(hasSpecialtyEquipment(['bodyweight'])).toBe(false);
      expect(hasSpecialtyEquipment(['kettlebell'])).toBe(true);
      const bodyweightPlan = makeLegacyPlan(['bodyweight']);
      expect(bodyweightPlan.buildWarnings || []).toContain(
        'Нет спец-снарядов (лог/йок/камни) — стронг-ивенты заменены на штангу/фермер.',
      );

      localStorage.setItem(WIZARD_STATE_KEY, JSON.stringify({ equipment: ['kettlebell'] }));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'strongman' }));
      const first = render(<StrengthSportConstructor />);
      await waitFor(() => {
        const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
        expect(st.equipment).toEqual(['other']);
      });
      first.unmount();

      localStorage.clear();
      localStorage.setItem(WIZARD_STATE_KEY, JSON.stringify({ equipment: ['bodyweight'] }));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'strongman' }));
      render(<StrengthSportConstructor />);
      await waitFor(() => {
        const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
        expect(st.equipment).toEqual(['bodyweight']);
      });
    },
    TEST_TIMEOUT,
  );
});
