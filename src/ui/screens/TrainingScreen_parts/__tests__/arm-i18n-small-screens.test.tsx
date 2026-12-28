/**
 * arm-i18n-small-screens.test.tsx — EN/ES-локализация группы небольших ARM-экранов/карточек
 * (правила, расширенные карточки, видео-трекер, техника/хват, live-лог, HUD-полоса,
 * дизайн-система, база знаний, ui-состояния).
 *
 * Строки, которые приходят из ARM-движков (методика, глоссарий, правила WAF, warm-up,
 * meet-day, автокоуч, замеры, MEV/плато, weak-point), переводятся словарями eng-*
 * партиций; до их заполнения они остаются русскими и допускаются явным allowlist
 * `ENGINE_RU`, собранным из тех же экспортов движков. Всё, что принадлежит UI-файлам
 * (ui-03), обязано быть без кириллицы.
 */
import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ARM_EN, ARM_ES, clearArmLang, setArmLang, type ArmLang } from '../../../../data/arm-i18n';
import { setLocale } from '../../../../data/interactions-labels';
import { ArmRulebookPanel } from '../arm-rulebook-panel';
import { ArmMeasurementsCard, ArmMevV2Card, ArmPlateauCard, ArmRecalibrateCard } from '../arm-advanced-cards';
import { ArmVideoTracker } from '../arm-video-tracker';
import { ArmTechniqueCard } from '../ArmTechniqueCard';
import { ArmGripCard } from '../ArmGripCard';
import { ArmLiveLogCard } from '../arm-live-log-card';
import { ArmExecutionBar } from '../arm-execution-bar';
import { AdSheetSelect, AdSteps } from '../arm-design-system';
import { ArmKnowledgeHub } from '../arm-knowledge-hub';
import { ArmErrorState, ArmLoading, ArmModeSwitch, ArmOfflinePill, ArmSheet } from '../arm-ui-states';

import { ARM_EVIDENCE_LEVEL_RU, ARM_METHODOLOGY_PRINCIPLES } from '../../../../engines/arm/arm-methodology';
import { ARM_GLOSSARY } from '../../../../engines/arm/arm-glossary';
import { buildArmAutocoach } from '../../../../engines/arm/arm-autocoach.engine';
import {
  ARM_CONTEST_PREP_EVIDENCE_NOTES,
  ARM_MEET_DAY_CHECKLIST,
  buildArmMeetDayPlan,
} from '../../../../engines/arm/arm-competition-prep.engine';
import {
  ARM_PRETABLE_ROUTINE,
  buildArmCooldown,
  buildArmMobilityFlow,
  buildArmWarmupRamp,
} from '../../../../engines/arm/arm-warmup.engine';
import {
  ARMLIFTING_USA_2026_SNAPSHOT,
  WAF_2026_FOULS,
  WAF_2026_GENERAL_RULES,
  WAF_2026_PARA_RULES,
  WAF_2026_SNAPSHOT,
  WAF_2026_UNIVERSAL_WORDS,
  WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE,
  WAF_2026_WARNINGS,
  getImplementProtocolFor,
  type ArmliftingUsaImplement,
} from '../../../../engines/arm/arm-rulebook';
import { evaluateWafEligibility } from '../../../../engines/arm/arm-rulebook-eligibility.engine';
import { buildAttemptStrategy } from '../../../../engines/arm/arm-rulebook-simulation.engine';
import { PLATFORM_RULES_2026 } from '../../../../engines/arm/arm-pro5-platform-rules.engine';
import { ARM_MEASUREMENT_LABEL, ARM_MEASUREMENT_UNIT } from '../../../../engines/arm/arm-measurements.engine';
import { ARM_MUSCLE_RU } from '../../../../engines/arm/arm-types';
import { gripVolumeFor } from '../../../../engines/arm/arm-grip.engine';
import { diagnoseArmWeakPoint } from '../../../../engines/arm/arm-weakpoint.engine';
import { calibrateArmMevV2 } from '../../../../engines/arm/arm-mev-calibration-v2.engine';
import { suggestArmPlateauReplacement } from '../../../../engines/arm/arm-plateau-replace.engine';
import { ARM_EXERCISES } from '../../../../core/exercise-catalog-arm';

const CYRILLIC = /[А-Яа-яЁё]/;

function collectRuStrings(value: unknown, out = new Set<string>(), seen = new Set<unknown>()): Set<string> {
  if (typeof value === 'string') {
    // Односимвольные строки (единицы «с», «М»/«Ж») не инжектируем: они бы
    // перекрыли точечные UI-ключи вроде «с»/«Ж» в тестовом словаре.
    if (value.length >= 2 && CYRILLIC.test(value)) out.add(value);
    return out;
  }
  if (!value || typeof value !== 'object' || seen.has(value)) return out;
  seen.add(value);
  if (Array.isArray(value)) value.forEach((v) => collectRuStrings(v, out, seen));
  else Object.values(value as Record<string, unknown>).forEach((v) => collectRuStrings(v, out, seen));
  return out;
}

/** Явный allowlist: русские строки, приходящие из движков (переводит eng-* партиции). */
function buildEngineRu(): string[] {
  const out = new Set<string>();
  collectRuStrings(ARM_METHODOLOGY_PRINCIPLES, out);
  collectRuStrings(ARM_EVIDENCE_LEVEL_RU, out);
  collectRuStrings(ARM_GLOSSARY, out);
  collectRuStrings(buildArmAutocoach({ discipline: 'armwrestling' }), out);
  collectRuStrings(buildArmAutocoach({ discipline: 'armlifting' }), out);
  collectRuStrings(ARM_CONTEST_PREP_EVIDENCE_NOTES, out);
  collectRuStrings(ARM_MEET_DAY_CHECKLIST, out);
  collectRuStrings(buildArmMeetDayPlan(null), out);
  collectRuStrings(buildArmMeetDayPlan({ ageYears: 28, sex: 'male', bodyWeightKg: 78, para: 'none' }), out);
  collectRuStrings(buildArmMeetDayPlan({ ageYears: 45, sex: 'male', bodyWeightKg: 82, para: 'none' }), out);
  collectRuStrings(ARM_PRETABLE_ROUTINE, out);
  collectRuStrings(buildArmWarmupRamp('heavy'), out);
  collectRuStrings(buildArmCooldown('heavy'), out);
  collectRuStrings(buildArmMobilityFlow('none'), out);
  collectRuStrings(WAF_2026_GENERAL_RULES, out);
  collectRuStrings(WAF_2026_UNIVERSAL_WORDS, out);
  collectRuStrings(WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE, out);
  collectRuStrings(WAF_2026_WARNINGS, out);
  collectRuStrings(WAF_2026_FOULS, out);
  collectRuStrings(WAF_2026_PARA_RULES, out);
  collectRuStrings(PLATFORM_RULES_2026, out);
  collectRuStrings(ARM_MEASUREMENT_LABEL, out);
  collectRuStrings(ARM_MEASUREMENT_UNIT, out);
  collectRuStrings(ARM_MUSCLE_RU, out);
  collectRuStrings(gripVolumeFor('rolling_thunder', 'intermediate'), out);
  collectRuStrings(gripVolumeFor('apollon_axle', 'intermediate'), out);
  collectRuStrings(diagnoseArmWeakPoint({}), out);
  collectRuStrings(
    calibrateArmMevV2({
      level: 'intermediate',
      signals: [{ muscle: 'wrist_flexors', pump: 3, soreness: 2, performance: 3 }],
    }),
    out,
  );
  collectRuStrings(
    suggestArmPlateauReplacement({ exerciseId: ARM_EXERCISES[0]?.id || 'wrist_curl_belt', stalledWeeks: 3 }),
    out,
  );
  for (const [sex, weightKg, ageYears] of [
    ['male', 78, 28],
    ['female', 45, 28],
  ] as const) {
    collectRuStrings(
      evaluateWafEligibility(
        { id: 'local', sex, ageYears, bodyWeightKg: weightKg, arm: 'right' },
        { competitionAtIso: new Date().toISOString() },
        WAF_2026_SNAPSHOT,
      ),
      out,
    );
  }
  const impls: ArmliftingUsaImplement[] = [
    'axle_60mm',
    'sse_anvil',
    'saxon_bar_2x5',
    'saxon_bar_3x4',
    'grandfather_clock',
    'raptor_175',
    'country_crush_2',
    'blue_fat_gripz',
    'hub_freestyle',
  ];
  for (const impl of impls) {
    const protocol = getImplementProtocolFor(ARMLIFTING_USA_2026_SNAPSHOT, impl);
    collectRuStrings(protocol, out);
    if (!protocol) continue;
    collectRuStrings(buildAttemptStrategy(protocol, { stepKg: 2.5 }), out);
    collectRuStrings(buildAttemptStrategy(protocol, { startWeightKg: 100, targetWeightKg: 107.5, stepKg: 2.5 }), out);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

// Строки движков переводит будущая eng-* партиция; здесь подставляем им латинские
// заглушки в тестовый словарь, чтобы строгая проверка «нет кириллицы» ловила только
// непереведённые UI-строки (ui-03), а не ожидаемые русские тексты движков.
const INJECTED_EN: string[] = [];
const INJECTED_ES: string[] = [];
beforeAll(() => {
  let n = 0;
  for (const s of buildEngineRu()) {
    n++;
    if (!(s in ARM_EN)) {
      ARM_EN[s] = `[en#${n}]`;
      INJECTED_EN.push(s);
    }
    if (!(s in ARM_ES)) {
      ARM_ES[s] = `[es#${n}]`;
      INJECTED_ES.push(s);
    }
  }
});
afterAll(() => {
  for (const k of INJECTED_EN) delete ARM_EN[k];
  for (const k of INJECTED_ES) delete ARM_ES[k];
});

function expectNoUiCyrillic(container: HTMLElement): void {
  const text = container.textContent || '';
  const idx = text.search(CYRILLIC);
  const around = idx >= 0 ? text.slice(Math.max(0, idx - 60), idx + 120) : '';
  expect(idx, around).toBe(-1);
}

const RUNTIME = { weekNumber: 3, days: [{ tableTime: '10:00', durationMin: 30 }] };
const LIVE_DAYS = [
  {
    label: 'Day 1',
    exercises: [{ name: 'Wrist Curl', muscleGroup: 'forearm', targetSets: [{ weight: 20, reps: 10, rir: 2 }] }],
  },
];

const VIEWS: Array<{ name: string; node: React.ReactElement }> = [
  { name: 'ArmExecutionBar', node: <ArmExecutionBar runtime={RUNTIME} dayIndex={0} /> },
  {
    name: 'ArmRulebookPanel (armwrestling)',
    node: <ArmRulebookPanel discipline="armwrestling" weightKg={78} ageYears={28} />,
  },
  { name: 'ArmRulebookPanel (armlifting)', node: <ArmRulebookPanel discipline="armlifting" /> },
  { name: 'ArmGripCard', node: <ArmGripCard /> },
  { name: 'ArmTechniqueCard', node: <ArmTechniqueCard /> },
  { name: 'ArmVideoTracker', node: <ArmVideoTracker /> },
  { name: 'ArmLiveLogCard', node: <ArmLiveLogCard days={LIVE_DAYS} dayIdx={0} weekNumber={2} focus="ARM" /> },
  { name: 'ArmMeasurementsCard', node: <ArmMeasurementsCard /> },
  { name: 'ArmRecalibrateCard', node: <ArmRecalibrateCard /> },
  { name: 'ArmMevV2Card', node: <ArmMevV2Card /> },
  { name: 'ArmPlateauCard', node: <ArmPlateauCard /> },
  { name: 'ArmKnowledgeHub', node: <ArmKnowledgeHub open onClose={() => {}} /> },
  {
    name: 'AdSteps',
    node: (
      <AdSteps
        steps={[
          { id: 'a', label: 'One' },
          { id: 'b', label: 'Two' },
        ]}
        active="a"
        onSelect={() => {}}
        hook="test-steps"
      />
    ),
  },
  {
    name: 'AdSheetSelect',
    node: (
      <AdSheetSelect
        label="Cycle"
        value="a"
        options={[
          { id: 'a', label: 'First', desc: 'Description' },
          { id: 'b', label: 'Second' },
        ]}
        onChange={() => {}}
      />
    ),
  },
  { name: 'ArmLoading', node: <ArmLoading /> },
  { name: 'ArmErrorState', node: <ArmErrorState message="Boom" details="Trace" onRetry={() => {}} /> },
  { name: 'ArmOfflinePill', node: <ArmOfflinePill /> },
  { name: 'ArmModeSwitch', node: <ArmModeSwitch value="fast" onChange={() => {}} /> },
  {
    name: 'ArmSheet',
    node: (
      <ArmSheet open title="Sheet" onClose={() => {}}>
        <div>body</div>
      </ArmSheet>
    ),
  },
];

beforeEach(() => {
  cleanup();
  localStorage.clear();
  clearArmLang();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

describe('ARM i18n small screens: EN/ES без кириллицы в UI-строках', () => {
  for (const lang of ['en', 'es'] as ArmLang[]) {
    it(`${lang}: все компоненты рендерятся без русских UI-строк`, () => {
      act(() => setArmLang(lang));
      for (const view of VIEWS) {
        const { container, unmount } = render(view.node);
        expectNoUiCyrillic(container);
        unmount();
      }
    });
  }

  it('AdSheetSelect: кнопка «Готово» переводится в EN/ES и меняется реактивно', () => {
    act(() => setArmLang('ru'));
    const { container } = render(
      <AdSheetSelect
        label="Cycle"
        value="a"
        options={[
          { id: 'a', label: 'First' },
          { id: 'b', label: 'Second' },
        ]}
        onChange={() => {}}
      />,
    );
    fireEvent.click(container.querySelector('.ad-sheet-trigger')!);
    expect(screen.getByRole('button', { name: 'Готово' })).toBeTruthy();
    act(() => setArmLang('en'));
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
    act(() => setArmLang('es'));
    expect(screen.getByRole('button', { name: 'Listo' })).toBeTruthy();
  });

  it('AdSteps: aria-label по умолчанию «Шаги»/«Вкладки» → Steps/Tabs → Pasos/Pestañas', () => {
    const { container } = render(
      <AdSteps steps={[{ id: 'a', label: 'One' }]} active="a" onSelect={() => {}} hook="test-steps" />,
    );
    const group = () => container.querySelector('[data-arm="test-steps"]') as HTMLElement;
    expect(group().getAttribute('aria-label')).toBe('Шаги');
    act(() => setArmLang('en'));
    expect(group().getAttribute('aria-label')).toBe('Steps');
    act(() => setArmLang('es'));
    expect(group().getAttribute('aria-label')).toBe('Pasos');
  });
});

describe('ARM i18n small screens: реактивность и совместимость с глобальным Locale', () => {
  it('setArmLang(en/es/ru) реактивно меняет текст компонентов', () => {
    act(() => setArmLang('ru'));
    const { container } = render(
      <div>
        <ArmExecutionBar runtime={RUNTIME} dayIndex={0} />
        <ArmGripCard />
        <ArmLoading />
        <ArmModeSwitch value="fast" onChange={() => {}} />
      </div>,
    );
    expect(container.textContent).toContain('АРМ · Неделя 3');
    expect(container.textContent).toContain('За столом');
    expect(container.textContent).toContain('✊ Хват — диагностика');
    expect(container.textContent).toContain('Сборка');
    expect(screen.getByRole('group', { name: 'Режим планировщика' })).toBeTruthy();

    act(() => setArmLang('en'));
    expect(container.textContent).toContain('ARM · Week 3');
    expect(container.textContent).toContain('At the table');
    expect(container.textContent).toContain('✊ Grip — diagnostics');
    expect(container.textContent).toContain('Building');
    expect(screen.getByRole('group', { name: 'Planner mode' })).toBeTruthy();

    act(() => setArmLang('es'));
    expect(container.textContent).toContain('ARM · Semana 3');
    expect(container.textContent).toContain('En la mesa');
    expect(container.textContent).toContain('✊ Agarre — diagnóstico');
    expect(container.textContent).toContain('Generando');
    expect(screen.getByRole('group', { name: 'Modo del planificador' })).toBeTruthy();
    expectNoUiCyrillic(container);

    act(() => setArmLang('ru'));
    expect(container.textContent).toContain('АРМ · Неделя 3');
    expect(screen.getByRole('group', { name: 'Режим планировщика' })).toBeTruthy();
  });

  it('setLocale(en) без ARM-переопределения → EN; setLocale(ru) → исходный RU', () => {
    clearArmLang();
    act(() => setLocale('en'));
    const { container, rerender } = render(<ArmLoading />);
    expect(container.textContent).toContain('Building');
    expect(container.textContent).toContain('Building the plan…');

    act(() => setLocale('ru'));
    rerender(<ArmLoading />);
    expect(container.textContent).toContain('Сборка');
    expect(container.textContent).toContain('Собираем план…');
  });

  it('EN и ES различаются (ES не дублирует EN)', () => {
    act(() => setArmLang('en'));
    const en = render(<ArmLoading />);
    const enText = en.container.textContent || '';
    en.unmount();
    act(() => setArmLang('es'));
    const es = render(<ArmLoading />);
    const esText = es.container.textContent || '';
    expect(enText).toContain('Building');
    expect(esText).toContain('Generando');
    expect(esText).not.toBe(enText);
  });
});
