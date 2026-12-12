/**
 * combat-pro5-ui-wiring.test.tsx — PRO-5: выдача плана единоборств идёт
 * только через АПК-слой (движок печати/CSV/ICS/XLSX + copyOrShareText),
 * а сборка блоков года получает методику/режимы/стиль из конструктора.
 *
 * Source-guard по CombatPlanView/CombatConstructor + один DOM-тест:
 * кнопка CSV вызывает downloadCombatCsv(shown), а не пишет Blob + <a download>.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { CombatPlanView } from '../CombatPlanView';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { downloadCombatCsv } from '../../../../engines/combat/combat-print.engine';

vi.mock('../../../../engines/combat/combat-print.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/combat/combat-print.engine')>();
  return { ...actual, downloadCombatCsv: vi.fn(async () => true) };
});

const ROOT = resolve(__dirname, '../../../../..');
const PLAN_VIEW = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatPlanView.tsx'), 'utf8');
const CONSTRUCTOR = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');

/** Нативные браузерные пути выгрузки, заблокированные в WebView. */
const HOSTILE: Array<[string, RegExp]> = [
  ['a.download', /a\.download\s*=/],
  ['window.open(', /window\.open\s*\(/],
  ['navigator.clipboard', /navigator\.clipboard/],
  ['window.print(', /window\.print\s*\(/],
];

describe('PRO-5 combat UI: APK-каналы выдачи', () => {
  it('ни в одном из двух файлов нет браузерных путей выгрузки', () => {
    for (const [file, src] of [
      ['CombatPlanView.tsx', PLAN_VIEW],
      ['CombatConstructor.tsx', CONSTRUCTOR],
    ] as const) {
      for (const [label, re] of HOSTILE) {
        expect(src, `${file}: ${label}`).not.toMatch(re);
      }
    }
  });

  it('PlanView экспортирует показанный план через движок и слой шаринга', () => {
    expect(PLAN_VIEW).toContain('downloadCombatCsv(shown)');
    expect(PLAN_VIEW).toContain('downloadCombatIcs(shown');
    expect(PLAN_VIEW).toContain('printCombatPlan(shown)');
    expect(PLAN_VIEW).toContain('copyOrShareText(');
    expect(PLAN_VIEW).toContain('shareOutcomeLabel(');
    // тосты — по результату, а не безусловные
    expect(PLAN_VIEW).toContain('Не удалось сохранить CSV');
    expect(PLAN_VIEW).toContain('ICS не сохранён');
  });

  it('handleBuildAnnualPlans прокидывает методику/режимы/стиль в блоки года', () => {
    const from = CONSTRUCTOR.indexOf('const handleBuildAnnualPlans');
    const body = from >= 0 ? CONSTRUCTOR.slice(from, CONSTRUCTOR.indexOf('const handlePrintAnnualBlock', from)) : '';
    expect(body).not.toBe('');
    for (const key of ['conditioningMode', 'avoidAxialLoad', 'fightStyle', 'methodology', 'dupMode', 'intensityTech']) {
      expect(body, key).toContain(key);
    }
    expect(CONSTRUCTOR).toContain('recordCombatCut(');
  });
});

describe('PRO-5 PlanView: кнопка CSV', () => {
  beforeEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    vi.mocked(downloadCombatCsv).mockClear();
  });

  it('вызывает downloadCombatCsv(shown) и сообщает результат', async () => {
    const plan = buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
    } as any);
    const setMsg = vi.fn();
    const noop = () => undefined;
    render(
      <CombatPlanView
        plan={plan}
        historyLen={0}
        onUndo={noop}
        onUpdateEx={noop}
        onMoveEx={noop}
        onSwapEx={noop}
        setMsg={setMsg}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '📊 CSV' }));
    await waitFor(() => expect(vi.mocked(downloadCombatCsv)).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadCombatCsv).mock.calls[0]![0]).toBe(plan);
    expect(setMsg).toHaveBeenCalledWith('CSV сохранён');
  });
});
