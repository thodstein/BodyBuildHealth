/**
 * arm-constructor-wearable-2026-12.test.tsx — wave 12:
 *  - свежие носимые (he_wearable_daily) при согласии ARM учитываются в готовности pro7
 *    конструктора (сон/HRV через mergeWearableIntoArmReadiness) и в адаптивном тейпере;
 *  - без согласия/устаревшие данные не попадают в DOM и не меняют готовность;
 *  - событие he-wearable-updated перечитывает носимые.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { WEARABLE_UPDATED_EVENT } from '../../../../core/health-telemetry-bridge';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');
const CONSENT_KEY = 'he_arm_consent_v1';
const WEARABLE_KEY = 'he_wearable_daily';

beforeEach(() => {
  localStorage.clear();
});

function makePlan(): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      workMax,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

function seedSavedPlanAt(plan: any, week1Iso: string): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      planStartWeek: week1Iso,
      workMax,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  localStorage.setItem('he_arm_plan_built_at', week1Iso);
  return saved;
}

function openQualityStep() {
  fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
}

/** Профиль с пустыми строками сна/HRV/стресса: без носимого готовность = unknown. */
function seedBlankProfile() {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({ id: 'test-user', settings: { lifestyle: { sleepHours: '', morningHRV: '', stressLevel: '' } } }),
  );
}

function pro7Card(): HTMLElement | null {
  return document.querySelector('[data-arm="pro7-card"]') as HTMLElement | null;
}

function pro7Wearable(): HTMLElement | null {
  return document.querySelector('[data-arm="pro7-wearable"]') as HTMLElement | null;
}

function pro7Signals(): HTMLElement | null {
  return document.querySelector('[data-arm="pro7-signals"]') as HTMLElement | null;
}

function taperCard(): HTMLElement | null {
  return document.querySelector('[data-arm="adaptive-taper"]') as HTMLElement | null;
}

describe('ARM constructor wave 12: носимые в готовности pro7 — source-guard', () => {
  it('подключены arm-wearable.engine, событие синхронизации, consent-гейт и очистка слушателя', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-wearable.engine'");
    expect(SRC).toContain('readArmWearableDaily(');
    expect(SRC).toContain('armWearableFreshness(');
    expect(SRC).toContain('mergeWearableIntoArmReadiness(');
    expect(SRC).toContain("from '../../../core/health-telemetry-bridge'");
    expect(SRC).toContain('WEARABLE_UPDATED_EVENT');
    expect(SRC).toContain('if (!armConsentGranted()) return null;');
    expect(SRC).toContain('window.addEventListener(WEARABLE_UPDATED_EVENT');
    expect(SRC).toContain('window.removeEventListener(WEARABLE_UPDATED_EVENT');
    expect(SRC).toContain('data-arm="pro7-wearable"');
  });
});

describe('ARM constructor wave 12: носимые в готовности pro7', () => {
  it('с согласием и свежими носимыми: маркер pro7-wearable, готовность red → тейпер hold', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({
        morningHRV: 50,
        sleepHours: 4,
        date: localIsoDate(),
        source: 'garmin_import',
      }),
    );
    seedSavedPlanAt(makePlan(), shiftIsoDate(localIsoDate(), -7));
    render(<ArmAutoConstructor />);
    openQualityStep();

    const card = pro7Card();
    expect(card, 'карточка готовности pro7').not.toBeNull();
    const marker = pro7Wearable();
    expect(marker, 'маркер носимых в pro7').not.toBeNull();
    expect(marker!.textContent || '').toContain('сон 4 ч');
    expect(marker!.textContent || '').toContain('HRV 50 мс');
    expect(marker!.textContent || '').toContain('учтены в готовности');
    expect(marker!.className).toContain('ad-muted');

    // Сон 4 ч < 5 ч (sleepBlockHours) + HRV 50 мс → красная готовность и hold-тейпер.
    const signals = pro7Signals();
    expect(signals, 'сигналы готовности pro7').not.toBeNull();
    expect(signals!.textContent || '').toContain('Готовность: красная');
    expect(signals!.textContent || '').toContain('Сон 4 ч');
    expect(signals!.textContent || '').toContain('HRV 50 мс');

    const taper = taperCard();
    expect(taper, 'карточка адаптивного тейпера').not.toBeNull();
    expect(taper!.textContent || '').toContain('удержание · 1 нед');
    expect(taper!.textContent || '').toContain('×0.5');
    expect(taper!.textContent || '').toContain('×0.6');
  }, 30000);

  it('без согласия носимое не читается: нет маркера и значений в DOM, готовность как без носимого', () => {
    seedBlankProfile();
    seedSavedPlanAt(makePlan(), shiftIsoDate(localIsoDate(), -7));
    const baseline = render(<ArmAutoConstructor />);
    openQualityStep();
    expect(pro7Wearable()).toBeNull();
    expect(pro7Card()!.textContent || '').not.toContain('Готовность:');
    expect(taperCard()!.textContent || '').toContain('стандартный · 1 нед');
    baseline.unmount();

    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({
        morningHRV: 50,
        sleepHours: 4,
        date: localIsoDate(),
        source: 'garmin_import',
      }),
    );
    render(<ArmAutoConstructor />);
    openQualityStep();

    expect(pro7Wearable()).toBeNull();
    const card = pro7Card();
    expect(card, 'карточка готовности pro7').not.toBeNull();
    expect(card!.textContent || '').not.toContain('HRV 50');
    expect(card!.textContent || '').not.toContain('Сон 4 ч');
    expect(card!.textContent || '').not.toContain('Готовность:');
    const taper = taperCard();
    expect(taper!.textContent || '').toContain('стандартный · 1 нед');
    expect(taper!.textContent || '').toContain('нет данных готовности/ACWR — стандартный тейпер');
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
  }, 30000);

  it('устаревшие носимые (вчера) при согласии не учитываются: маркера нет, готовность unknown', () => {
    seedBlankProfile();
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({
        morningHRV: 50,
        sleepHours: 4,
        date: shiftIsoDate(localIsoDate(), -1),
        source: 'garmin_import',
      }),
    );
    seedSavedPlanAt(makePlan(), shiftIsoDate(localIsoDate(), -7));
    render(<ArmAutoConstructor />);
    openQualityStep();

    expect(pro7Wearable()).toBeNull();
    const card = pro7Card();
    expect(card, 'карточка готовности pro7').not.toBeNull();
    expect(card!.textContent || '').not.toContain('HRV 50');
    expect(card!.textContent || '').not.toContain('Сон 4 ч');
    expect(card!.textContent || '').not.toContain('Готовность:');
    expect(taperCard()!.textContent || '').toContain('стандартный · 1 нед');
  }, 30000);

  it('только HRV без сна: маркер показывает лишь HRV, готовность жёлтая → deload', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({ morningHRV: 35, date: localIsoDate(), source: 'apple_health' }),
    );
    seedSavedPlanAt(makePlan(), shiftIsoDate(localIsoDate(), -7));
    render(<ArmAutoConstructor />);
    openQualityStep();

    const marker = pro7Wearable();
    expect(marker, 'маркер носимых в pro7').not.toBeNull();
    expect(marker!.textContent || '').toContain('HRV 35 мс');
    expect(marker!.textContent || '').not.toContain('сон');

    // HRV 35 < 40 (hrvCautionMs) → жёлтая готовность, действие modify.
    const signals = pro7Signals();
    expect(signals, 'сигналы готовности pro7').not.toBeNull();
    expect(signals!.textContent || '').toContain('Готовность: жёлтая');
    expect(signals!.textContent || '').toContain('снизить нагрузку');
    expect(taperCard()!.textContent || '').toContain('разгрузочный · 1 нед');
  }, 30000);

  it('событие he-wearable-updated перечитывает носимые и включает их в готовность', async () => {
    seedBlankProfile();
    localStorage.setItem(CONSENT_KEY, '1');
    seedSavedPlanAt(makePlan(), shiftIsoDate(localIsoDate(), -7));
    render(<ArmAutoConstructor />);
    openQualityStep();
    expect(pro7Wearable()).toBeNull();
    expect(pro7Card()!.textContent || '').not.toContain('Готовность:');

    localStorage.setItem(
      WEARABLE_KEY,
      JSON.stringify({
        morningHRV: 50,
        sleepHours: 4,
        date: localIsoDate(),
        source: 'garmin_import',
      }),
    );
    fireEvent(window, new Event(WEARABLE_UPDATED_EVENT));
    await waitFor(() => expect(pro7Wearable()).not.toBeNull());
    expect(pro7Wearable()!.textContent || '').toContain('сон 4 ч');
    expect(pro7Wearable()!.textContent || '').toContain('HRV 50 мс');
    expect(pro7Signals()!.textContent || '').toContain('Готовность: красная');
  }, 30000);
});
