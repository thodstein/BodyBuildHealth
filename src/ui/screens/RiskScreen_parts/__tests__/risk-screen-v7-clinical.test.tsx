/**
 * risk-screen-v7-clinical.test.tsx — guard интеграции на RiskScreen:
 * 1) «Клиническая оценка» (доказательные шкалы) показывается на вкладках
 *    «Индекс V7» и «Клиника» и на лендинге Монте-Карло (source + runtime);
 * 2) числа V7 на RiskScreen — в условных единицах эвристики (не %, не
 *    клиническая цветовая шкала getRiskColor), подписи — «индекс», не «риск»;
 * 3) справочник RiskInfo (разделы V7) и множители питания V7 в NutritionOverview
 *    не показывают псевдо-вероятности.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { RiskScreen } from '../../RiskScreen';

const readSrc = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');
const src = readSrc('src/ui/screens/RiskScreen.tsx');

describe('RiskScreen: доказательные шкалы + честный V7', () => {
  it('импортирует ClinicalRiskScores и рендерит его на вкладках V7, «Клиника» и Монте-Карло', () => {
    expect(src).toContain("import { ClinicalRiskScores } from './RiskScreen_parts/ClinicalRiskScores'");
    expect((src.match(/<ClinicalRiskScores \/>/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it('V7-индекс в усл. ед.: без % и без клинической цветовой шкалы getRiskColor', () => {
    expect(src).toContain('{Math.round(v7Result.globalRiskRaw)} <span');
    expect(src).toContain('{Math.round(v7Result.globalRiskNet)} <span');
    expect(src).not.toContain('getRiskColor(v7Result.globalRiskRaw)');
    expect(src).not.toContain('getRiskColor(v7Result.globalRiskNet)');
    expect(src).not.toContain('{Math.round(v7Result.globalRiskRaw)}%');
    expect(src).not.toContain('{Math.round(v7Result.globalRiskNet)}%');
  });

  it('вкладка и карточки называют V7 индексом/эвристикой, а не риском/Монте-Карло', () => {
    expect(src).toContain("v7: '🧪 Индекс V7'");
    expect(src).not.toContain('Монте Карло (V7)');
    expect(src).toContain('исследовательский индекс');
    expect(src).toContain('не вероятность');
  });

  it('RiskInfo: разделы V7 без «Net Risk»/«raw risk»/«P(события)»/формулы (Net−50)', () => {
    const info = readSrc('src/ui/screens/RiskScreen_parts/RiskInfo.tsx');
    expect(info).not.toContain('Net Risk');
    expect(info).not.toContain('raw risk');
    expect(info).not.toContain('P(события)');
    expect(info).not.toContain('Net−50');
    expect(info).not.toContain('Общий риск (raw/net) в процентах');
    expect(info).not.toContain('Детальный расчёт рисков: пошаговая методология');
    expect(info).not.toContain('для остальных записей таблицы режима нет');
    expect(info).toContain('Индекс V7: методология (эвристика, усл. ед.)');
    expect(info).toContain('усл. ед.');
  });

  it('NutritionOverview: множители питания V7 названы индексом/эвристикой, не «риском»', () => {
    const nut = readSrc('src/ui/screens/NutritionScreen_parts/NutritionOverview.tsx');
    expect(nut).not.toContain('Влияние питания на риски (V7)');
    expect(nut).not.toContain('усиление риска');
    expect(nut).not.toContain('кардиориск');
    expect(nut).not.toContain('почечных рисках');
    expect(nut).toContain('Влияние питания на индекс V7 (эвристика)');
  });
});

describe('RiskScreen (runtime): ClinicalRiskScores на вкладках «Клиника» и «Индекс V7»', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { personal: { sex: 'male', weight: 80, age: 40 } } }),
    );
  });

  afterEach(() => cleanup());

  it('«Клиника» → 5 карточек клинической оценки', async () => {
    const { container } = render(<RiskScreen />);
    await waitFor(() => expect(container.querySelector('[data-id="calculations"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-id="calculations"]') as HTMLElement);
    await waitFor(() => expect(screen.getByText('Средний риск курса')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Клиника'));
    await waitFor(() => expect(container.querySelector('.clinical-risk-scores')).toBeTruthy());
    expect(container.querySelectorAll('[data-clinical-score]').length).toBe(5);
  });

  it('«Клиническая оценка и индекс V7» → карточки над индексом V7', async () => {
    const { container } = render(<RiskScreen />);
    await waitFor(() => expect(container.querySelector('[data-id="calculations"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-id="calculations"]') as HTMLElement);
    await waitFor(() => expect(screen.getByText('Средний риск курса')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Клиническая оценка и индекс V7'));
    await waitFor(() => expect(container.querySelector('.clinical-risk-scores')).toBeTruthy());
    expect(container.querySelectorAll('[data-clinical-score]').length).toBe(5);
    expect(container.textContent).toContain('Индекс V7 (исследовательская эвристика)');
  });
});
