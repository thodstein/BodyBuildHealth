/**
 * RiskDetails.test.tsx — Детали рисков: кнопки «Развернуть все / Свернуть».
 * Только подача (8 систем, 44px, белый текст), логика движков не тронута.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { RiskDetails } from '../RiskDetails';
import type { RiskResult } from '../../../../core/types';

const CORES = [
  'cardio',
  'hepatic',
  'renal',
  'neuro',
  'endocrine',
  'hematologic',
  'reproductive',
  'musculoskeletal',
];

function mockResult(): RiskResult {
  const systemBreakdown: Record<string, { raw: number; net: number }> = {};
  for (const s of CORES) systemBreakdown[s] = { raw: 30, net: 30 };
  return {
    overallRaw: 30,
    overallNet: 30,
    systemBreakdown,
  } as unknown as RiskResult;
}

afterEach(() => {
  cleanup();
});

describe('RiskDetails mechanism values from engine', () => {
  it('показывает реальный net механизма из mechanismDetail, а не 30% от системы', () => {
    const base = mockResult();
    (base as any).mechanismDetail = { cardio: { 1: { raw: 60, net: 55 } } };
    const { getByText } = render(
      <RiskDetails riskResult={base} labRiskContributions={null} isSyntheticLab={false} />,
    );
    expect(getByText('55%')).not.toBeNull();
    // 30% от system net (30) давали 9% — старое синтетическое значение
    expect(() => getByText('9%')).toThrow();
  });

  it('плоский ключ cardio_1 (risk.engine) тоже читается', () => {
    const base = mockResult();
    (base as any).mechanismDetail = { cardio_1: { raw: 50, net: 40 } };
    const { getByText } = render(
      <RiskDetails riskResult={base} labRiskContributions={null} isSyntheticLab={false} />,
    );
    expect(getByText('40%')).not.toBeNull();
  });

  it('без mechanismDetail показывает «—», а не выдуманный процент', () => {
    const base = mockResult();
    const { getAllByText } = render(
      <RiskDetails riskResult={base} labRiskContributions={null} isSyntheticLab={false} />,
    );
    expect(getAllByText('—').length).toBeGreaterThan(0);
  });
});

describe('RiskDetails expand-all', () => {
  it('1. по умолчанию раскрыта только первая система', () => {
    const { getAllByText } = render(
      <RiskDetails
        riskResult={mockResult()}
        labRiskContributions={null}
        isSyntheticLab={false}
      />,
    );
    // «⚙️ Механизмы» рендерится только внутри раскрытой системы (cardio)
    expect(getAllByText('⚙️ Механизмы').length).toBe(1);
  });

  it('2. «Развернуть все» раскрывает 8 систем, «Свернуть» закрывает', () => {
    const { getAllByText, queryAllByText, getByText } = render(
      <RiskDetails
        riskResult={mockResult()}
        labRiskContributions={null}
        isSyntheticLab={false}
      />,
    );
    fireEvent.click(getByText('▼ Развернуть все'));
    expect(getAllByText('⚙️ Механизмы').length).toBe(8);
    fireEvent.click(getByText(/▲ Свернуть/));
    expect(queryAllByText('⚙️ Механизмы').length).toBe(0);
  });

  it('3. лента якорей: 8 чипов, клик раскрывает систему', () => {
    const { getAllByText, getByLabelText } = render(
      <RiskDetails
        riskResult={mockResult()}
        labRiskContributions={null}
        isSyntheticLab={false}
      />,
    );
    // По умолчанию раскрыта только cardio.
    expect(getAllByText('⚙️ Механизмы').length).toBe(1);
    fireEvent.click(getByLabelText('Печень'));
    expect(getAllByText('⚙️ Механизмы').length).toBe(2);
  });
});

describe('RiskDetails: удалён мёртвый блок вкладчиков-препаратов', () => {
  it('не читает несуществующее поле systems у PHARMA_DB (ветка всегда была пустой)', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/RiskScreen_parts/RiskDetails.tsx'), 'utf8');
    expect(src).not.toContain('PHARMA_DB');
    expect(src).not.toContain('.systems?.includes');
  });
});
