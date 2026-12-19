/**
 * arm-data-wiring-bridge-2026-12.test.ts — wave 20:
 *  - 24/48ч болевой монитор хаба едет в конструктор (armPainMonitor в payload моста;
 *    ключ всегда присутствует, без вводов — null);
 *  - keyJoint в ARM_BIOMECH локализован (0 латинских токенов), резолвер углов не изменился;
 *  - печать: делод-неделя с фазой «делод» не дублирует «(делод)» в заголовке.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { buildArmBridgeData } from '../arm-bridge-payload.engine';
import {
  ARM_BIOMECH,
  ARM_WEAK_POINTS,
  angleJointForWeakPoint,
  armAngleValueForWeakPoint,
} from '../arm-biomechanics.engine';
import { buildArmPrintHtml } from '../arm-export.engine';
import { ArmDiagnosticsHub } from '../../../ui/screens/TrainingScreen_parts/ArmDiagnosticsHub';
import { applyToPlanner } from '../../../ui/screens/TrainingScreen_parts/planner-bridge';

vi.mock('../../../ui/screens/TrainingScreen_parts/planner-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../ui/screens/TrainingScreen_parts/planner-bridge')>();
  return { ...actual, applyToPlanner: vi.fn() };
});

function bridgeInput(over: Record<string, unknown> = {}): any {
  return {
    groups: ['wrist_flexors'],
    technique: 'toproll',
    weakPoints: [],
    biomechCards: [],
    corrections: [],
    scoring: {},
    diag: {},
    angles: {},
    force: {},
    vbt: {},
    dynamic: {},
    bench: {},
    tendon: null,
    findings: [],
    humerus: [],
    balance: [],
    asymmetry: null,
    info: [],
    weakCauses: {},
    topByPoint: {},
    spec: null,
    mobilityFails: [],
    acwrDanger: [],
    bilateral: null,
    attempts: [],
    ...over,
  };
}

function printHeading(html: string, weekNo: number): string {
  const headings = html.match(/<h3>[\s\S]*?<\/h3>/g) || [];
  const heading = headings.find((h) => h.includes(`Неделя ${weekNo}`));
  expect(heading, `заголовок Неделя ${weekNo}`).toBeTruthy();
  return heading!;
}

function exportPlan(weeks: any[]): any {
  return {
    pattern: { id: 'arm_test', name: 'Тест' },
    weeks,
    validation: { valid: true, errors: [], warnings: [], status: 'ok', blocked: [] },
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(applyToPlanner).mockReset();
});

describe('arm bridge payload: 24/48ч болевой монитор', () => {
  it('painMonitor передаётся в armPainMonitor как есть, armAcwrDanger сохранён', () => {
    const painMonitor = {
      painBefore: 2,
      painDuring: 7,
      painNextMorning: 3,
      day: 'training',
      nightPain: false,
      sharp: true,
    };
    const p = buildArmBridgeData(bridgeInput({ acwrDanger: ['pronators'], painMonitor })) as any;
    expect(p.armPainMonitor).toEqual(painMonitor);
    expect(p.armAcwrDanger).toEqual(['pronators']);
  });

  it('без painMonitor и с null — ключ присутствует, значение null', () => {
    for (const over of [{}, { painMonitor: null }]) {
      const p = buildArmBridgeData(bridgeInput(over)) as any;
      expect('armPainMonitor' in p).toBe(true);
      expect(p.armPainMonitor).toBeNull();
    }
  });
});

describe('arm-biomechanics keyJoint: локализация', () => {
  it('все 12 keyJoint — русский текст без латинских токенов', () => {
    expect(ARM_WEAK_POINTS.length).toBe(12);
    const values: string[] = [];
    for (const wp of ARM_WEAK_POINTS) {
      const keyJoint = ARM_BIOMECH[wp].keyJoint;
      expect(keyJoint, wp).toBeTruthy();
      expect(keyJoint, wp).not.toMatch(/[A-Za-z]/);
      expect(keyJoint, wp).not.toMatch(/[A-Za-z]{3,}/);
      expect(keyJoint, wp).toMatch(/[А-Яа-яЁё]/);
      values.push(keyJoint);
    }
    expect(new Set(values).size).toBe(12);
  });

  it('резолвер угла не изменил соответствие точка → сустав', () => {
    const joints = ARM_WEAK_POINTS.map((wp) => angleJointForWeakPoint(wp));
    expect(joints).toEqual([
      'wrist',
      'wrist',
      'wrist',
      'forearm',
      'forearm',
      'forearm',
      'elbow',
      'none',
      'none',
      'none',
      'none',
      'none',
    ]);
    const angles = { elbow: 111, wrist: 22, forearm: 95, shoulder: 33 };
    for (const wp of ARM_WEAK_POINTS) {
      const joint = angleJointForWeakPoint(wp);
      const expected = joint === 'none' ? null : (angles as any)[joint];
      expect(armAngleValueForWeakPoint(wp, angles), wp).toBe(expected);
    }
  });
});

describe('arm-export печать: делод без дубля', () => {
  it('неделя с фазой делод: заголовок содержит «Неделя 1», бейдж «делод» один, без «(делод)»', () => {
    const html = buildArmPrintHtml(exportPlan([{ week: 1, phase: 'deload', deload: true, sessions: [] }]));
    const heading = printHeading(html, 1);
    expect(heading).toContain('Неделя 1');
    expect(heading).toContain('делод');
    expect(heading).not.toContain('(делод)');
    expect((heading.match(/делод/g) || []).length).toBe(1);
  });

  it('делод-флаг на не-делод фазе сохраняет «(делод)», тейпер — «(тейпер)»', () => {
    const peak = buildArmPrintHtml(exportPlan([{ week: 2, phase: 'peaking', deload: true, sessions: [] }]));
    const peakHeading = printHeading(peak, 2);
    expect(peakHeading).toContain('пик');
    expect(peakHeading).toContain('Неделя 2 (делод)');

    const taper = buildArmPrintHtml(
      exportPlan([{ week: 3, phase: 'deload', deload: true, taper: true, sessions: [] }]),
    );
    const taperHeading = printHeading(taper, 3);
    expect(taperHeading).toContain('Неделя 3 (тейпер)');
    expect(taperHeading).not.toContain('(делод)');
  });
});

describe('ArmDiagnosticsHub.applyToConstructor → armPainMonitor', () => {
  it('передаёт сырые вводы болевого монитора (тот же parsePainScore), сохраняя armAcwrDanger', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    render(React.createElement(ArmDiagnosticsHub));
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    const pronBtn = screen.getAllByText(/Pron откр/).find((el) => el.tagName === 'BUTTON');
    expect(pronBtn).toBeTruthy();
    fireEvent.click(pronBtn!);

    fireEvent.change(document.querySelector('[data-arm="pain-monitor-before"]')!, { target: { value: '2' } });
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-during"]')!, { target: { value: '4' } });
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-morning"]')!, { target: { value: '3' } });
    fireEvent.click(document.querySelector('[data-arm="pain-monitor-day-rest"]')!);
    fireEvent.click(screen.getByRole('switch', { name: /ночная боль/i }));
    fireEvent.click(screen.getByRole('switch', { name: /резкая боль/i }));

    fireEvent.click(document.querySelector('[data-arm="hub-apply-top"]')!);
    expect(applyToPlanner).toHaveBeenCalledTimes(1);
    const call = vi.mocked(applyToPlanner).mock.calls[0]?.[0] as any;
    expect(call?.kind).toBe('weakpoints');
    expect(call?.data.armPainMonitor).toEqual({
      painBefore: 2,
      painDuring: 4,
      painNextMorning: 3,
      day: 'rest',
      nightPain: true,
      sharp: true,
    });
    expect(call?.data).toHaveProperty('armAcwrDanger');
  });

  it('невалидный ввод вне 0–10 не уходит числом (parsePainScore → undefined)', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    render(React.createElement(ArmDiagnosticsHub));
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    fireEvent.click(screen.getAllByText(/Pron откр/).find((el) => el.tagName === 'BUTTON')!);
    fireEvent.change(document.querySelector('[data-arm="pain-monitor-during"]')!, { target: { value: '15' } });
    fireEvent.click(document.querySelector('[data-arm="hub-apply-top"]')!);

    expect(applyToPlanner).toHaveBeenCalledTimes(1);
    const data = (vi.mocked(applyToPlanner).mock.calls[0]?.[0] as any)?.data;
    expect(data.armPainMonitor).toEqual({
      painBefore: undefined,
      painDuring: undefined,
      painNextMorning: undefined,
      day: 'training',
      nightPain: false,
      sharp: false,
    });
    expect('painDuring' in data.armPainMonitor).toBe(true);
    expect(data.armPainMonitor.painDuring).toBeUndefined();
  });
});
