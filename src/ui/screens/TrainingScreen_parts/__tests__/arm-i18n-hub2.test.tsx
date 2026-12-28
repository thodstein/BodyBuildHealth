/**
 * arm-i18n-hub2.test.tsx — ARM i18n (RU/EN/ES) для табов хаба:
 * arm-hub-tabs2 (Давление/Сила/Сухожилие), arm-hub-correction-tab и arm-hub-pick.
 *
 * RU остаётся базой (байт-в-байт), EN/ES рендерятся без кириллицы и реактивно
 * переключаются через setArmLang; глобальный setLocale('en'|'ru') без
 * ARM-переопределения даёт прежний EN/RU.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { HubPressureTab, HubRecoveryTab, HubStrengthTab } from '../arm-hub-tabs2';
import { HubCorrectionTab } from '../arm-hub-correction-tab';
import { ArmPickBlock } from '../arm-hub-pick';
import { buildDynamicReport } from '../../../../engines/arm/arm-dynamic-force.engine';
import { resolveArmLevelByTests } from '../../../../engines/arm/arm-benchmarks.engine';
import { planBilateralVolume } from '../../../../engines/arm/arm-bilateral.engine';
import { diagnoseArmWeakCause } from '../../../../engines/arm/arm-weak-cause.engine';
import { buildRehabPlan } from '../../../../engines/arm/arm-rehab.engine';
import type { ArmWeakPoint } from '../../../../engines/arm/arm-biomechanics.engine';

const CYR = /[\u0400-\u04FF]/;

/** Текст + пользовательские атрибуты (title/aria-label/placeholder) из поддерева. */
function visibleText(root: HTMLElement, skipSelector?: string): string {
  const clone = root.cloneNode(true) as HTMLElement;
  if (skipSelector) clone.querySelectorAll(skipSelector).forEach((n) => n.remove());
  const attrs: string[] = [];
  clone.querySelectorAll('*').forEach((el) => {
    for (const a of ['title', 'aria-label', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v) attrs.push(v);
    }
  });
  return [clone.textContent || '', ...attrs].join('\n');
}

const noop = () => {};

function pressureH(over: Record<string, any> = {}): any {
  return {
    state: { sideKg: '', backKg: '', weakPoints: [], technique: 'balanced' },
    setState: noop,
    toggleWeakPoint: noop,
    toggleLegacy: noop,
    mockGuard: { mock: false, humerus: [], balance: [] },
    bwNum: 80,
    weightClassAuto: '80',
    tablePreview: [{ wk: 1, kind: 'moderate' }],
    muState: { opp: 'unknown', hand: 'unknown', wd: '' },
    setMuState: noop,
    saveMu: noop,
    tiq: [],
    tiqFouls: '',
    setTiqFouls: noop,
    tiqWin: false,
    setTiqWin: noop,
    tiqSlip: false,
    setTiqSlip: noop,
    tiqStrap: false,
    setTiqStrap: noop,
    tiqCenter: '',
    setTiqCenter: noop,
    tiqFinish: '',
    setTiqFinish: noop,
    addTiqBout: noop,
    undoTiqBout: noop,
    clearTiqBouts: noop,
    mvPhase: '',
    setMvPhase: noop,
    mvDetail: '',
    setMvDetail: noop,
    mvPhaseDiag: null,
    stReaction: '',
    setStReaction: noop,
    stFalse: '',
    setStFalse: noop,
    stCenter: '',
    setStCenter: noop,
    mvStart: null,
    vecSR: '',
    setVecSR: noop,
    vecSP: '',
    setVecSP: noop,
    vecSB: '',
    setVecSB: noop,
    vecSS: '',
    setVecSS: noop,
    vecMR: '',
    setVecMR: noop,
    vecMP: '',
    setVecMP: noop,
    vecMB: '',
    setVecMB: noop,
    vecMS: '',
    setVecMS: noop,
    vecPR: '',
    setVecPR: noop,
    vecPP: '',
    setVecPP: noop,
    vecPB: '',
    setVecPB: noop,
    vecPS: '',
    setVecPS: noop,
    mvVector: null,
    tsWrist: '',
    setTsWrist: noop,
    tsPron: '',
    setTsPron: noop,
    tsRising: '',
    setTsRising: noop,
    tsPin: '',
    setTsPin: noop,
    tsR1: '',
    setTsR1: noop,
    tsR3: '',
    setTsR3: noop,
    mvStrength: null,
    flElbow: '',
    setFlElbow: noop,
    flShoulder: '',
    setFlShoulder: noop,
    flPeg: '',
    setFlPeg: noop,
    flClean: '',
    setFlClean: noop,
    flLosing: '',
    setFlLosing: noop,
    mvFoul: null,
    dgLosing: false,
    setDgLosing: noop,
    dgSideMax: false,
    setDgSideMax: noop,
    dgFatigue: false,
    setDgFatigue: noop,
    dgPress: false,
    setDgPress: noop,
    dgElbow: '',
    setDgElbow: noop,
    mvDanger: null,
    armTop3P0: {},
    armPrefCorr: {},
    setArmPrefCorr: noop,
    consent: false,
    onHumerusChanged: noop,
    ...over,
  };
}

function strengthH(over: Record<string, any> = {}): any {
  return {
    state: { erKg: '', irKg: '', wristCurlLb: '', pronHoldSec: '', cupHoldSec: '', cocLevel: '', weakPoints: [] },
    setState: noop,
    dynamicReport: buildDynamicReport([]),
    forceVecPro: { asymmetryPct: null },
    bilatP0: planBilateralVolume({ leftKg: 60, rightKg: 50, baseSets: 8, mrvSets: 18 }),
    bilatTrendP0: null,
    bilatHistP0: [],
    onSaveBilat: noop,
    benchRes: resolveArmLevelByTests({}),
    handleAddTrialsToHistory: noop,
    onResetDynamic: noop,
    forceHistory: { trials: [], stats: [], fatigue: null, trend: null },
    toggleWeakPoint: noop,
    ...over,
  };
}

function recoveryH(over: Record<string, any> = {}): any {
  return {
    acwr: null,
    tendonAcwr: null,
    state: { technique: 'balanced', level: 'intermediate', direction: 'to_little' },
    report: { tendonLoad: null },
    tendonWeeklyLimit: () => 16,
    angles: { elbowDeg: 110, forearmDeg: 90, wristDeg: 10 },
    anglesVerified: true,
    perMuscleAcwrSumP0: { danger: [], caution: [] },
    armMobility: { fails: [], failedCount: 0, score: 100, retestHint: null, restrictions: [] },
    mob: {
      mobWristFlex: true,
      mobWristExt: true,
      mobPron: true,
      mobSup: true,
      mobElbow: true,
    },
    setMob: noop,
    mobRetest: '',
    setMobRetest: noop,
    onMobToProfile: noop,
    mobMsg: '',
    autoregP0: null,
    cnsHeavyP0: null,
    guardsP0: { ucl: [], shoulder: [], tendon: [], humerus: [] },
    armPlan: null,
    rh: { injury: 'none', weeks: '', pain: '', surg: false },
    setRh: noop,
    buildRehabPlanFn: buildRehabPlan,
    forceHistory: { trials: [], stats: [], fatigue: null, trend: null },
    landmarks: { side: { mrv: 16 } },
    painElbow: '',
    setPainElbow: noop,
    painWrist: '',
    setPainWrist: noop,
    sleepHours: '',
    setSleepHours: noop,
    ...over,
  };
}

function correctionH(over: Record<string, any> = {}): any {
  return {
    state: { weakPoints: [] as ArmWeakPoint[], level: 'intermediate', failurePoint: '', corrWave: '' },
    setState: noop,
    report: {},
    armCausesP0: {},
    armTop3P0: {},
    armSpecP0: null,
    handleInjectP0: noop,
    hasInjectPrev: false,
    handleRollbackP0: noop,
    injectMsg: '',
    toggleWeakPoint: noop,
    autoPoint: null,
    mvPhase: null,
    corrV2: { tendonOverload: false, waveWeek: null },
    armPrefCorr: {},
    setArmPrefCorr: noop,
    armPlan: null,
    ...over,
  };
}

function expectNoCyrillic(text: string, label: string) {
  const hits = Array.from(text.matchAll(/[\u0400-\u04FF]+/g)).map((m) =>
    text.slice(Math.max(0, (m.index || 0) - 20), (m.index || 0) + m[0].length + 20).replace(/\n/g, '⏎'),
  );
  expect(hits.length, `${label}: осталась кириллица → ${hits.slice(0, 8).join(' | ')}`).toBe(0);
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
  clearArmLang();
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

describe('ARM i18n: ArmPickBlock (выбор упражнения)', () => {
  it('RU → EN → ES → RU: без кириллицы в EN/ES, реактивно и обратимо', () => {
    const { container } = render(
      <ArmPickBlock
        wp={'side_pin' as ArmWeakPoint}
        top={[{ id: 'side_belt_table', score: 100 }]}
        pref="side_belt_table"
        onPick={vi.fn()}
      />,
    );
    expect(visibleText(container)).toContain('Методы с выбором упражнения');
    expect(visibleText(container)).toContain('Боковое ремнём на столе (safe)');
    expect(visibleText(container)).toContain('Выбрано');

    act(() => setArmLang('en'));
    const en = visibleText(container);
    expectNoCyrillic(en, 'pick EN');
    expect(en).toContain('Methods with exercise choice');
    expect(en).toContain('Selected:');
    expect(en).toContain('score');

    act(() => setArmLang('es'));
    const es = visibleText(container);
    expectNoCyrillic(es, 'pick ES');
    expect(es).toContain('Métodos con elección de ejercicio');
    expect(es).toContain('Seleccionado:');
    expect(es).not.toBe(en);

    act(() => setArmLang('ru'));
    expect(visibleText(container)).toContain('Методы с выбором упражнения');
    expect(visibleText(container)).toContain('Боковое ремнём на столе (safe)');
  });
});

describe('ARM i18n: HubPressureTab (Давление)', () => {
  it('RU → EN → ES: подписи, чек-лист плеча и summary без кириллицы в EN/ES', () => {
    const { container } = render(<HubPressureTab H={pressureH()} />);
    expect(visibleText(container)).toContain('Мёртвые точки давления (быстрый выбор)');

    act(() => setArmLang('en'));
    // VideoHubLinkCard — общий компонент вне этой партиции (его дефолты локализуются отдельно).
    const en = visibleText(container, '[data-video-hub-link]');
    expectNoCyrillic(en, 'pressure EN');
    expect(en).toContain('Pressure weak points (quick select)');
    expect(en).toContain('Shoulder checklist before the heavy table');
    expect(en).toContain('Axis intact');
    expect(en).toContain('moderate');
    expect(en).toContain('Checked 0 of 5 — not assessed');

    act(() => setArmLang('es'));
    const es = visibleText(container, '[data-video-hub-link]');
    expectNoCyrillic(es, 'pressure ES');
    expect(es).toContain('Puntos muertos de presión (selección rápida)');
    expect(es).toContain('Eje intacto');
    expect(es).toContain('moderada');
    expect(es).toContain('Comprobado 0 de 5 — sin evaluar');
    expect(es).not.toContain('Shoulder checklist');
  });
});

describe('ARM i18n: HubStrengthTab (Сила)', () => {
  it('RU → EN → ES: ER:IR, тактика, двусторонний тест и авто-уровень', () => {
    const { container } = render(<HubStrengthTab H={strengthH()} />);
    expect(visibleText(container)).toContain('ER:IR — нет замера (внешняя/внутренняя ротация)');
    expect(visibleText(container)).toContain('Сбалансировано — проверять F100/F500');

    act(() => setArmLang('en'));
    const en = visibleText(container);
    expectNoCyrillic(en, 'strength EN');
    expect(en).toContain('ER:IR — no measurement (external/internal rotation)');
    expect(en).toContain('Balanced — check F100/F500');
    expect(en).toContain('Auto level: Beginner · score 0');
    expect(en).toContain('Asymmetry 16.7% ≥12% — weak (right) +25%, strong maintenance.');
    expect(en).toContain('Bilateral test:');

    act(() => setArmLang('es'));
    const es = visibleText(container);
    expectNoCyrillic(es, 'strength ES');
    expect(es).toContain('ER:IR — sin medición (rotación externa/interna)');
    expect(es).toContain('Equilibrado — revisar F100/F500');
    expect(es).toContain('Auto-nivel: Principiante · puntaje 0');
    expect(es).toContain('Asimetría 16.7% ≥12% — débil (right) +25%, fuerte mantenimiento.');
    expect(es).not.toContain('Asymmetry');
  });
});

describe('ARM i18n: HubRecoveryTab (Сухожилие/Восстановление)', () => {
  it('RU → EN → ES: ACWR, мобильность, return-to-pull и итог', () => {
    const { container } = render(<HubRecoveryTab H={recoveryH()} />);
    expect(visibleText(container)).toContain('Return-to-pull (после травмы)');

    act(() => setArmLang('en'));
    const en = visibleText(container);
    expectNoCyrillic(en, 'recovery EN');
    expect(en).toContain('Load — ACWR and tendons');
    expect(en).toContain('Body — mobility, autoreg, return');
    expect(en).toContain('Screening');
    expect(en).toContain('Balanced');
    expect(en).toContain('to the pinky');

    act(() => setArmLang('es'));
    const es = visibleText(container);
    expectNoCyrillic(es, 'recovery ES');
    expect(es).toContain('Carga — ACWR y tendones');
    expect(es).toContain('Cuerpo — movilidad, autorreg, regreso');
    expect(es).toContain('Equilibrado');
    expect(es).toContain('hacia el meñique');
    expect(es).not.toBe(en);
  });
});

describe('ARM i18n: HubCorrectionTab (Коррекция)', () => {
  it('пустое состояние: RU → EN → ES без кириллицы', () => {
    const { container } = render(<HubCorrectionTab H={correctionH()} />);
    expect(visibleText(container)).toContain('Нет выбранных точек');

    act(() => setArmLang('en'));
    const en = visibleText(container);
    expectNoCyrillic(en, 'correction empty EN');
    expect(en).toContain('Movement correction');
    expect(en).toContain('No points selected');

    act(() => setArmLang('es'));
    const es = visibleText(container);
    expectNoCyrillic(es, 'correction empty ES');
    expect(es).toContain('Corrección de movimientos');
    expect(es).toContain('No hay puntos seleccionados');
    expect(es).not.toBe(en);
  });

  it('side_pin + причина strength (без топ-3): движковые подписи и доза по причине', () => {
    const cause = diagnoseArmWeakCause({ point: 'side_pin', factSetsWeek: 3, sideBackRefRatio: 0.5 });
    const { container } = render(
      <HubCorrectionTab
        H={correctionH({
          state: { weakPoints: ['side_pin'], level: 'intermediate', failurePoint: '', corrWave: '' },
          armCausesP0: { side_pin: cause },
          armTop3P0: { side_pin: [] },
          armSpecP0: { summary: 'Спец-блок 6 нед: side_pin · дни SidePress' },
        })}
      />,
    );
    expect(visibleText(container)).toContain('Коррекция движений (1)');

    act(() => setArmLang('en'));
    const en = visibleText(container);
    expectNoCyrillic(en, 'correction side_pin EN');
    expect(en).toContain('Movement correction (1)');
    expect(en).toContain('Side pin');
    expect(en).toContain('Base dose:');
    expect(en).toContain('Dose by cause (');
    expect(en).toContain('strength-side: strap isometric 3×6, no 5×5 (humerus)');
    expect(en).toContain('Antagonist: external rotation 2×15 (cuff)');
    expect(en).toContain('Top 3:');
    expect(en).toContain('Table-time:');
    expect(en).toContain('Spec block 6 wk: side_pin · days SidePress');

    act(() => setArmLang('es'));
    const es = visibleText(container);
    expectNoCyrillic(es, 'correction side_pin ES');
    expect(es).toContain('Corrección de movimientos (1)');
    expect(es).toContain('Dosis base:');
    expect(es).toContain('Dosis por causa (');
    expect(es).toContain('strength-side: estática con correa 3×6, sin 5×5 (humerus)');
    expect(es).toContain('Antagonista: rotación externa 2×15 (manguito)');
    expect(es).toContain('Los 3 mejores:');
    expect(es).toContain('Bloque spec 6 sem: side_pin · días SidePress');
  });

  it('side_pin + топ-3 (без причины): выбор, Δ-симуляция и коррекционная сессия', () => {
    const { container } = render(
      <HubCorrectionTab
        H={correctionH({
          state: { weakPoints: ['side_pin'], level: 'intermediate', failurePoint: '', corrWave: '' },
          armCausesP0: { side_pin: null },
          armTop3P0: { side_pin: [{ id: 'side_belt_table', score: 100 }] },
          armPrefCorr: { side_pin: 'side_belt_table' },
        })}
      />,
    );
    expect(visibleText(container)).toContain('Коррекционная сессия');

    act(() => setArmLang('en'));
    const en = visibleText(container);
    expectNoCyrillic(en, 'correction top3 EN');
    expect(en).toContain('Methods with exercise choice — pick what goes first into the plan:');
    expect(en).toContain('Correction session (1)');
    expect(en).toContain('3 sets');
    expect(en).toContain('coverage 0/12 → 1/12');
    expect(en).toContain('✓ Selected');

    act(() => setArmLang('es'));
    const es = visibleText(container);
    expectNoCyrillic(es, 'correction top3 ES');
    expect(es).toContain('Métodos con elección de ejercicio — elige qué va primero al plan:');
    expect(es).toContain('Sesión de corrección (1)');
    expect(es).toContain('cobertura 0/12 → 1/12');
    expect(es).not.toBe(en);
  });
});

describe('ARM i18n: совместимость с глобальным setLocale', () => {
  it('setLocale(en) без ARM-переопределения → EN; setLocale(ru) → исходный RU', () => {
    const { container } = render(
      <ArmPickBlock wp={'side_pin' as ArmWeakPoint} top={[{ id: 'side_belt_table', score: 100 }]} onPick={noop} />,
    );
    expect(visibleText(container)).toContain('Методы с выбором упражнения');

    act(() => setLocale('en'));
    const en = visibleText(container);
    expectNoCyrillic(en, 'pick global EN');
    expect(en).toContain('Methods with exercise choice');

    act(() => setLocale('ru'));
    expect(visibleText(container)).toContain('Методы с выбором упражнения');
    expect(visibleText(container)).toContain('Боковое ремнём на столе (safe)');
  });
});
