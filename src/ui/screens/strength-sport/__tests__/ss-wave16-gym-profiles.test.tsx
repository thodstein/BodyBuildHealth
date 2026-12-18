/**
 * ss-wave16-gym-profiles.test.tsx — волна 16 (WS-W3): UI профилей зала/поездки в конструкторе ТА/стронг.
 *  - блок data-ss="gym-profiles" рендерится в карточке «Оборудование и здоровье»;
 *  - клик «Только штанга»/«Полный зал» применяет набор к чипам оборудования (и персисту визарда);
 *  - сохранение текущего набора пишет he_ss_gym_profiles_v1 и показывает профиль в списке;
 *  - квота setItem → честный warn без ложного успеха и без обновления списка;
 *  - пустое имя → ошибка валидации без записи;
 *  - удаление пользовательского профиля — inline-подтверждение («Удалить?» → «Да»/«Отмена»), без window.confirm;
 *  - у встроенных профилей кнопки удаления нет.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { EQUIP_RU } from '../StrengthUI';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { SS_GYM_PROFILES_KEY } from '../../../../engines/strength-sport/strength-sport-gym-profiles.engine';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const TEST_TIMEOUT = 30000;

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

function makePlan(mode: 'weightlifting' | 'strongman' | 'hybrid' = 'weightlifting') {
  return buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WM },
  } as any) as any;
}

function msgText(container: HTMLElement): string {
  return container.querySelector('[data-ss="msg"]')?.textContent || '';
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

/** Смонтировать конструктор сразу на шаге «Качество» с сохранённым планом. */
async function renderQuality(): Promise<{ container: HTMLElement; eqSection: HTMLElement; block: HTMLElement }> {
  localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan()));
  localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'quality', mode: 'weightlifting' }));
  const { container } = render(<StrengthSportConstructor />);
  await screen.findByText('Оборудование и здоровье', { selector: 'div' }, { timeout: 10000 });
  const eqSection = openSection(container, 'Оборудование и здоровье');
  const block = eqSection.querySelector('[data-ss="gym-profiles"]') as HTMLElement | null;
  expect(block).toBeTruthy();
  return { container, eqSection, block: block! };
}

function profileApply(block: HTMLElement, name: RegExp | string): HTMLButtonElement {
  return within(block).getByRole('button', { name }) as HTMLButtonElement;
}

function chip(eqSection: HTMLElement, eq: keyof typeof EQUIP_RU): HTMLButtonElement {
  return within(eqSection).getByRole('button', { name: EQUIP_RU[eq] }) as HTMLButtonElement;
}

function quotaError() {
  const e: any = new Error('QuotaExceededError');
  e.name = 'QuotaExceededError';
  return e;
}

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

describe('Волна 16: профили зала — применение оборудования', () => {
  it(
    'блок gym-profiles рендерит встроенные пресеты; клик «Только штанга»/«Полный зал» меняет активные чипы',
    async () => {
      const { container, eqSection, block } = await renderQuality();

      // Встроенные пресеты в списке, без кнопки удаления.
      const builtinItems = block.querySelectorAll('[data-ss="gym-profile-item"][data-builtin="true"]');
      expect(builtinItems.length).toBeGreaterThanOrEqual(3);
      for (const item of Array.from(builtinItems)) {
        expect(within(item as HTMLElement).queryByRole('button', { name: /Удалить/i })).toBeNull();
      }
      expect(block.textContent || '').toContain('Полный зал');
      expect(block.textContent || '').toContain('Только штанга');
      expect(block.textContent || '').toContain('В поездке / минимум');

      // Изначально оборудование не выбрано.
      expect(chip(eqSection, 'barbell').getAttribute('aria-pressed')).toBe('false');
      const barbellPreset = profileApply(block, /Только штанга/);
      expect(barbellPreset.getAttribute('aria-pressed')).toBe('false');

      fireEvent.click(barbellPreset);
      expect(barbellPreset.getAttribute('aria-pressed')).toBe('true');
      expect(chip(eqSection, 'barbell').getAttribute('aria-pressed')).toBe('true');
      expect(chip(eqSection, 'dumbbell').getAttribute('aria-pressed')).toBe('false');
      expect(msgText(container)).toContain('Профиль зала применён: Только штанга');
      await waitFor(() => {
        const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
        expect(st.equipment).toEqual(['barbell']);
      });

      // «Полный зал» включает все 5 значений чипов.
      fireEvent.click(profileApply(block, /Полный зал/));
      for (const eq of ['barbell', 'dumbbell', 'machine', 'cable', 'other'] as const) {
        expect(chip(eqSection, eq).getAttribute('aria-pressed'), eq).toBe('true');
      }
      expect(profileApply(block, /Полный зал/).getAttribute('aria-pressed')).toBe('true');
      expect(profileApply(block, /Только штанга/).getAttribute('aria-pressed')).toBe('false');
      expect(msgText(container)).toContain('Профиль зала применён: Полный зал');
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 16: профили зала — сохранение', () => {
  it(
    'сохранение текущего набора пишет he_ss_gym_profiles_v1, показывает профиль и применяет его по клику',
    async () => {
      const { container, eqSection, block } = await renderQuality();
      fireEvent.click(chip(eqSection, 'barbell'));
      fireEvent.click(chip(eqSection, 'dumbbell'));

      const input = within(block).getByLabelText('Название профиля зала') as HTMLInputElement;
      expect(input.getAttribute('maxlength')).toBe('40');
      fireEvent.change(input, { target: { value: '  Мой   зал ' } });
      fireEvent.click(within(block).getByRole('button', { name: /Сохранить профиль/ }));

      await waitFor(() => expect(msgText(container)).toContain('Профиль сохранён: Мой зал'));
      const raw = localStorage.getItem(SS_GYM_PROFILES_KEY);
      expect(raw).toBeTruthy();
      const saved = JSON.parse(raw!);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ name: 'Мой зал', equipment: ['barbell', 'dumbbell'] });
      expect(saved[0].id).toMatch(/^gp_[a-z0-9]+_1$/);
      expect(input.value).toBe('');

      const userItem = block.querySelector(
        `[data-ss="gym-profile-item"][data-profile-id="${saved[0].id}"]`,
      ) as HTMLElement | null;
      expect(userItem).toBeTruthy();
      expect(userItem!.getAttribute('data-builtin')).toBe('false');
      expect(userItem!.textContent || '').toContain('Мой зал');
      const userApply = within(userItem!).getByRole('button', { name: 'Мой зал' }) as HTMLButtonElement;
      // Текущий набор совпадает с сохранённым профилем — он активен.
      expect(userApply.getAttribute('aria-pressed')).toBe('true');

      // Переключаемся на «Только штанга» и обратно на пользовательский профиль.
      fireEvent.click(profileApply(block, /Только штанга/));
      expect(chip(eqSection, 'dumbbell').getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(userApply);
      expect(chip(eqSection, 'barbell').getAttribute('aria-pressed')).toBe('true');
      expect(chip(eqSection, 'dumbbell').getAttribute('aria-pressed')).toBe('true');
      expect(msgText(container)).toContain('Профиль зала применён: Мой зал');
    },
    TEST_TIMEOUT,
  );

  it(
    'пустое имя или пустой набор оборудования → ошибка валидации без записи',
    async () => {
      const { container, eqSection, block } = await renderQuality();
      const saveBtn = within(block).getByRole('button', { name: /Сохранить профиль/ });

      // Пустое имя (набор оборудования тоже пуст — срабатывает первая проверка имени).
      fireEvent.click(saveBtn);
      await waitFor(() => expect(msgText(container)).toMatch(/название/i));
      expect(msgText(container)).toContain('⚠');
      expect(localStorage.getItem(SS_GYM_PROFILES_KEY)).toBeNull();

      // Имя есть, но оборудование не выбрано → ошибка про снаряд.
      const input = within(block).getByLabelText('Название профиля зала') as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'Мой зал' } });
      fireEvent.click(saveBtn);
      await waitFor(() => expect(msgText(container)).toMatch(/снаряд/i));
      expect(msgText(container)).not.toContain('Профиль сохранён');
      expect(localStorage.getItem(SS_GYM_PROFILES_KEY)).toBeNull();

      // Дубль имени после успешного сохранения → ошибка, список не растёт.
      fireEvent.click(chip(eqSection, 'barbell'));
      fireEvent.click(saveBtn);
      await waitFor(() => expect(msgText(container)).toContain('Профиль сохранён: Мой зал'));
      fireEvent.change(input, { target: { value: 'мой зал' } });
      fireEvent.click(saveBtn);
      await waitFor(() => expect(msgText(container)).toMatch(/уже есть/i));
      expect(JSON.parse(localStorage.getItem(SS_GYM_PROFILES_KEY) || '[]')).toHaveLength(1);
    },
    TEST_TIMEOUT,
  );

  it(
    'квота хранилища: сохранение → warn «не сохранён (квота)», список не обновляется; после снятия квоты — успех',
    async () => {
      const { container, eqSection, block } = await renderQuality();
      fireEvent.click(chip(eqSection, 'barbell'));
      const input = within(block).getByLabelText('Название профиля зала') as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'Мой зал' } });
      const saveBtn = within(block).getByRole('button', { name: /Сохранить профиль/ });

      const orig = localStorage.setItem.bind(localStorage);
      const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
        if (k === SS_GYM_PROFILES_KEY) throw quotaError();
        orig(k, v);
      });

      fireEvent.click(saveBtn);
      await waitFor(() => expect(msgText(container)).toContain('Профиль не сохранён'));
      expect(msgText(container)).toMatch(/квот/i);
      expect(msgText(container)).not.toContain('Профиль сохранён');
      expect(localStorage.getItem(SS_GYM_PROFILES_KEY)).toBeNull();
      // Список не получил «сохранённый» пользовательский профиль.
      const userItems = block.querySelectorAll('[data-ss="gym-profile-item"][data-builtin="false"]');
      expect(userItems.length).toBe(0);
      expect(within(block).queryByRole('button', { name: 'Мой зал' })).toBeNull();

      spy.mockRestore();
      fireEvent.click(saveBtn);
      await waitFor(() => expect(msgText(container)).toContain('Профиль сохранён: Мой зал'));
      expect(JSON.parse(localStorage.getItem(SS_GYM_PROFILES_KEY) || '[]')).toHaveLength(1);
      expect(within(block).getByRole('button', { name: 'Мой зал' })).toBeTruthy();
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 16: профили зала — удаление с подтверждением', () => {
  it(
    'inline-подтверждение (без window.confirm): «Отмена» сохраняет, «Да» удаляет и пишет хранилище',
    async () => {
      localStorage.setItem(
        SS_GYM_PROFILES_KEY,
        JSON.stringify([{ id: 'gp_test_1', name: 'Мой зал', equipment: ['barbell'] }]),
      );
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
      const { container, block } = await renderQuality();

      const item = block.querySelector(
        '[data-ss="gym-profile-item"][data-profile-id="gp_test_1"]',
      ) as HTMLElement | null;
      expect(item).toBeTruthy();
      expect(within(item!).getByRole('button', { name: 'Мой зал' })).toBeTruthy();

      // 1-й клик по «Удалить» — только inline-подтверждение, профиль ещё на месте.
      fireEvent.click(within(item!).getByRole('button', { name: /Удалить/i }));
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(within(item!).getByText('Удалить?')).toBeTruthy();
      expect(within(item!).getByRole('button', { name: 'Да' })).toBeTruthy();
      expect(within(item!).getByRole('button', { name: 'Отмена' })).toBeTruthy();
      expect(JSON.parse(localStorage.getItem(SS_GYM_PROFILES_KEY) || '[]')).toHaveLength(1);

      // «Отмена» — подтверждение закрывается, профиль остаётся.
      fireEvent.click(within(item!).getByRole('button', { name: 'Отмена' }));
      expect(within(item!).queryByText('Удалить?')).toBeNull();
      expect(within(item!).getByRole('button', { name: /Удалить/i })).toBeTruthy();
      expect(JSON.parse(localStorage.getItem(SS_GYM_PROFILES_KEY) || '[]')).toHaveLength(1);

      // Повторный клик → «Да» — профиль удалён из DOM и хранилища.
      fireEvent.click(within(item!).getByRole('button', { name: /Удалить/i }));
      fireEvent.click(within(item!).getByRole('button', { name: 'Да' }));
      await waitFor(() => {
        expect(block.querySelector('[data-ss="gym-profile-item"][data-profile-id="gp_test_1"]')).toBeNull();
      });
      expect(msgText(container)).toContain('Профиль зала удалён');
      expect(JSON.parse(localStorage.getItem(SS_GYM_PROFILES_KEY) || '[]')).toEqual([]);
      expect(confirmSpy).not.toHaveBeenCalled();

      // Встроенные профили по-прежнему на месте.
      expect(block.querySelectorAll('[data-ss="gym-profile-item"][data-builtin="true"]').length).toBeGreaterThanOrEqual(
        3,
      );
    },
    TEST_TIMEOUT,
  );
});
