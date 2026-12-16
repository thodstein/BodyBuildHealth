/**
 * arm-ui-parity-2026-12.test.tsx — паритет ARM-конструктора с BB-Auto (2026-12):
 *  - «что/зачем/почему» упражнений в план-вью (`ex-why-short` / `ex-why`);
 *  - кнопка XLSX-экспорта (`export-xlsx`) рядом с CSV/печатью;
 *  - гейт экспорта через движковый helper (MRV-overflow не блокирует, blocked[]/errors[] блокируют);
 *  - restore формы: workMax и бенчмарки (включая cup-холд и CoC) из inputSnapshot.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ArmAutoConstructor, applyArmEdits } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { armPlanExportBlockReasons, isArmPlanExportBlocked } from '../../../../engines/arm/arm-export.engine';

beforeEach(() => {
  localStorage.clear();
});

describe('ARM UI parity 2026-12: why в плане и XLSX-экспорт', () => {
  it('после сборки в план-вью есть why-short/why, а на экспорте — кнопка XLSX', () => {
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));

    const shorts = container.querySelectorAll('[data-arm="ex-why-short"]');
    expect(shorts.length).toBeGreaterThan(0);
    expect(shorts[0].textContent?.trim().length ?? 0).toBeGreaterThan(10);
    const details = container.querySelectorAll('[data-arm="ex-why"]');
    expect(details.length).toBeGreaterThan(0);
    expect(details[0].textContent).toContain('Ошибки');

    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    const xlsx = container.querySelector('[data-arm="export-xlsx"]') as HTMLButtonElement | null;
    expect(xlsx, 'кнопка XLSX').not.toBeNull();
    expect(xlsx!.textContent).toContain('XLSX');
    expect(xlsx!.disabled).toBe(false);
  });
});

describe('ARM UI parity 2026-12: гейт экспорта (движковый helper)', () => {
  const baseValidation = { valid: true, errors: [], warnings: [], status: 'blocked', blocked: [] };

  it('MRV-overflow при status=blocked НЕ блокирует экспорт', () => {
    const mrvOnly: any = {
      validation: {
        ...baseValidation,
        mrvOverflow: [{ muscle: 'supinators', sets: 9, mrv: 8 }],
      },
    };
    expect(isArmPlanExportBlocked(mrvOnly)).toBe(false);
    expect(armPlanExportBlockReasons(mrvOnly)).toEqual([]);
  });

  it('blocked[] и errors[] блокируют экспорт и возвращают причины', () => {
    const blockedPlan: any = { validation: { ...baseValidation, blocked: ['Ось humerus high', 'Ось humerus high'] } };
    expect(isArmPlanExportBlocked(blockedPlan)).toBe(true);
    expect(armPlanExportBlockReasons(blockedPlan)).toEqual(['Ось humerus high']);

    const broken: any = { validation: { ...baseValidation, errors: ['Н1: sets != workSets'] } };
    expect(isArmPlanExportBlocked(broken)).toBe(true);
    expect(armPlanExportBlockReasons(broken)).toEqual(['Н1: sets != workSets']);

    const both: any = {
      validation: { ...baseValidation, blocked: ['safety'], errors: ['struct'] },
    };
    expect(armPlanExportBlockReasons(both)).toEqual(['safety', 'struct']);
  });
});

describe('ARM UI parity 2026-12: restore workMax и бенчмарков из inputSnapshot', () => {
  it('после reload поля workMax и bench (включая cup-холд и CoC=0) восстановлены', () => {
    const plan: any = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        patternId: 'arm_4_upper_lower',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        weeks: 4,
      } as any),
      { level: 'intermediate' },
    );
    const saved = {
      ...plan,
      inputSnapshot: {
        ...plan.inputSnapshot,
        workMax: { wrist_flexors: 77, pronators: 61, chest: 100 },
        bench: {
          rtKg: 80,
          axleKg: 95,
          pinchKg: 40,
          wristCurlLb: 70,
          pronHoldSec: 25,
          sideKg: 45,
          cupHoldSec: 30,
          cocLevel: 0,
        },
      },
    };
    localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    const workHead = screen
      .getAllByRole('button', { name: /Рабочие максимумы/ })
      .find((b) => b.getAttribute('aria-expanded') != null);
    if (workHead && workHead.getAttribute('aria-expanded') === 'false') fireEvent.click(workHead);

    expect((screen.getByLabelText(/Кисть \(кг\)/) as HTMLInputElement).value).toBe('77');
    expect((screen.getByLabelText(/Пронация \(кг\)/) as HTMLInputElement).value).toBe('61');
    expect((screen.getByLabelText('RT бенч, кг') as HTMLInputElement).value).toBe('80');
    expect((screen.getByLabelText('Axle, кг') as HTMLInputElement).value).toBe('95');
    expect((screen.getByLabelText('Щипок, кг') as HTMLInputElement).value).toBe('40');
    expect((screen.getByLabelText('Сгибание кисти, фунт') as HTMLInputElement).value).toBe('70');
    expect((screen.getByLabelText('Пронация, с') as HTMLInputElement).value).toBe('25');
    expect((screen.getByLabelText('Боковое, кг') as HTMLInputElement).value).toBe('45');
    expect((screen.getByLabelText('Cup-холд, с') as HTMLInputElement).value).toBe('30');
    expect((screen.getByLabelText('CoC (уровень)') as HTMLInputElement).value).toBe('0');
  });
});

describe('applyArmEdits: изометрия сохраняет паритет с builder (loadMode/кг)', () => {
  const basePlan = () => ({
    weeks: [
      {
        week: 1,
        sessions: [
          {
            exercises: [
              {
                exerciseId: 'side_press_db_bench',
                name: 'Боковое давление с гантелью',
                muscle: 'side_pressure',
                character: 'тяж',
                sets: 3,
                repsRange: [8, 12],
                rir: 2,
                workSets: [{ weight: 30, reps: 10 }],
              },
            ],
          },
        ],
      },
    ],
  });
  const edit = { '1:0:0': { swapId: 'side_hold_iso_pulley' } } as any;
  const editBand = { '1:0:0': { swapId: 'table_pushdown_iso' } } as any;

  it('внешняя изометрия (cable/блок): loadMode isometric и кг как у tool', () => {
    const out = applyArmEdits(basePlan(), edit, { side_pressure: 40 });
    const ex = out.weeks[0].sessions[0].exercises[0];
    expect(ex.exerciseId).toBe('side_hold_iso_pulley');
    expect(ex.loadMode).toBe('isometric');
    expect(ex.isStatic).toBe(true);
    expect(Number(ex.workSets[0].weight)).toBeGreaterThan(0);
  });

  it('band-изометрия остаётся band и без кг (как в builder)', () => {
    const out = applyArmEdits(basePlan(), editBand, { side_pressure: 40 });
    const ex = out.weeks[0].sessions[0].exercises[0];
    expect(ex.exerciseId).toBe('table_pushdown_iso');
    expect(ex.loadMode).toBe('band');
    expect(ex.workSets.every((ws: any) => !(Number(ws.weight) > 0))).toBe(true);
  });
});
