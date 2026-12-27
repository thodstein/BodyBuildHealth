/**
 * V7UnmodeledBanner.test.tsx — баннер «Не учтено в модели V7» для препаратов,
 * которых нет в DRUG_THRESHOLDS_V7 (нельзя показывать их вклад как нулевой).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { V7RiskDisplay } from '../V7RiskDisplay';
import { PHARMA_DB } from '../../../../core/pharma-database';

afterEach(() => cleanup());

const resultWith = (unmodeledDrugs: string[]) =>
  ({
    matrix: { systems: {}, overallNet: 40, overallRaw: 45, drugContributions: {}, unmodeledDrugs },
    organSummary: {
      heart: { meanS: 0.5, acute: 0.1, chronic: 0.2, fibrosis: 0.1, mechanisms: [] },
    },
    globalRiskRaw: 45,
    globalRiskNet: 40,
    globalPEvent: 0.1,
    dataQuality: 0.8,
    organs: {},
    mcResult: null,
    pkTimeSeries: {},
    weeklyOrganData: { heart: [0.4] },
    weeklyGlobalData: [{ raw: 0.4, net: 40 }],
    dailyOrganStates: { heart: [0.4, 0.45] },
    unmodeledDrugs,
  }) as any;

describe('V7RiskDisplay: неучтённые вещества', () => {
  it('показывает role=alert с названием вещества и предупреждением «индекс не рассчитан»', () => {
    const { getByRole } = render(
      <V7RiskDisplay result={resultWith(['trest_acet'])} organWeek={0} onWeekChange={() => {}} />,
    );
    const alert = getByRole('alert');
    expect(alert.textContent).toContain('Не учтено в модели V7');
    expect(alert.textContent).toContain(PHARMA_DB.trest_acet.name);
    expect(alert.textContent).toContain('не рассчитан');
    expect(alert.textContent).toContain('в индекс V7');
    expect(alert.textContent).not.toMatch(/риск/i);
  });

  it('без unmodeledDrugs баннера нет', () => {
    const { queryByRole } = render(<V7RiskDisplay result={resultWith([])} organWeek={0} onWeekChange={() => {}} />);
    expect(queryByRole('alert')).toBeNull();
  });

  it('сводные экраны RiskScreen (лендинг МК и «Другие методы») тоже рендерят баннер', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/RiskScreen.tsx'), 'utf8');
    expect(src).toMatch(/import \{[^}]*\bV7RiskDisplay\b[^}]*\bV7UnmodeledBanner\b[^}]*\} from '\.\/RiskScreen_parts\/V7RiskDisplay'/);
    expect((src.match(/<V7UnmodeledBanner /g) || []).length).toBeGreaterThanOrEqual(2);
    expect(src).toContain('v7Result?.matrix');
  });
});
