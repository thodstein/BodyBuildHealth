/**
 * calc-protocol-warnings-mount.test.tsx — клинические предупреждения курса
 * (`rec.protocolWarnings`: болденон/E2, каберголин, мульти-орал и т.д.) и
 * вымывание нутриентов (`planResult.depletionWarnings`) реально видны в
 * главном калькуляторе поддержки, а не только считаются движком.
 *
 * Раньше `SafetyProtocolWarnings`/`SafetyDepletion` были удалены из живого
 * дерева как «мёртвый код»: движок предупреждения считал, но пользователь их
 * не видел (включая женские флаги риска из female-support-layer).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AutoCalculator } from '../AutoCalculator';
import { SafetyDepletion, SafetyProtocolWarnings } from '../CalcSafetyLayer';
import { buildDoctorReport } from '../Calc.mapper';

describe('предупреждения курса (protocolWarnings) в живом калькуляторе', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('болденоновый курс показывает предупреждение о снижении E2 и блок «Предупреждения о курсе»', async () => {
    render(
      React.createElement(AutoCalculator, {
        embedded: true,
        courseWeek: 6,
        onApply: () => {},
        courseLinked: [
          {
            id: '1',
            substanceId: 'bold_undec',
            doseValue: 400,
            doseUnit: 'mg',
            frequency: '2/wk',
            startWeek: 1,
            endWeek: 12,
          },
        ] as any,
      }),
    );
    expect(await screen.findByText(/БОЛДЕНОН СНИЖАЕТ ЭСТРАДИОЛ/)).toBeTruthy();
    expect(await screen.findByText('⚠️ Предупреждения о курсе')).toBeTruthy();
  });

  it('Calc.mapper монтирует SafetyProtocolWarnings и SafetyDepletion в живом дереве', () => {
    const src = readFileSync(join(process.cwd(), 'src/ui/screens/Calculator/Calc.mapper.tsx'), 'utf8');
    expect(src).toContain('<SafetyProtocolWarnings rec={finalRecWithResidual ?? finalRec} />');
    expect(src).toContain('<SafetyDepletion planResult={planResult} />');
  });

  it('SafetyProtocolWarnings рендерит список предупреждений, SafetyDepletion — вымывание', () => {
    const { container } = render(
      React.createElement(SafetyProtocolWarnings, {
        rec: { protocolWarnings: ['⚠ ТЕСТ-ПРЕДУПРЕЖДЕНИЕ КУРСА'] } as any,
      }),
    );
    expect(container.textContent).toContain('Фармакологические ограничения');
    expect(container.textContent).toContain('ТЕСТ-ПРЕДУПРЕЖДЕНИЕ КУРСА');

    const dep = render(
      React.createElement(SafetyDepletion, {
        planResult: {
          depletionWarnings: [
            {
              depleterName: 'Цинк',
              depletedName: 'Медь',
              severity: 'medium',
              mechanism: 'конкуренция за всасывание',
              recommendation: 'проверить медь',
            },
          ],
        } as any,
      }),
    );
    expect(dep.container.textContent).toContain('Вымывание нутриентов');
    expect(dep.container.textContent).toContain('Цинк → Медь');
  });

  it('отчёт «Врачу» содержит предупреждения курса', () => {
    const rec: any = {
      level: 'medium',
      phase: 'course',
      phaseLabel: 'Курс',
      subs: [],
      suppression: [],
      gaps: [],
      conflicts: [],
      boosters: [],
      supportRisks: [],
      monitoringSchedule: [],
      guardrails: [],
      procedures: [],
      assayWarnings: [],
      coverage: [],
      summary: 's',
      rationale: 'r',
      protocolWarnings: ['⚠ БОЛДЕНОН СНИЖАЕТ ЭСТРАДИОЛ'],
    };
    const state: any = {
      profile: { weight: 80, age: 30, sex: 'male' },
      pharma: { aas: [], phase: 'course', hasHCG: false, hasAI: false },
      labs: {},
      goals: {},
    };
    const text = buildDoctorReport(rec, state);
    expect(text).toContain('ПРЕДУПРЕЖДЕНИЯ КУРСА / ФАРМАКОЛОГИЧЕСКИЕ ОГРАНИЧЕНИЯ');
    expect(text).toContain('БОЛДЕНОН СНИЖАЕТ ЭСТРАДИОЛ');
  });
});
