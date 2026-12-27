/**
 * V7ModelHonesty.test.tsx — V7 — исследовательский механистический индекс
 * (эвристика, усл. ед. 0–100), а не вероятность/процент риска.
 * Проверяет дисклеймер, честные подписи сводки/органов/матрицы/МК,
 * отсутствие псевдовероятностных ярлыков и source-guard по V7RiskDisplay.tsx.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';

vi.mock('../../../../core/data-link', () => ({
  useDataLink: () => ({
    course: [{ id: '1', substanceId: 'test_enan', doseValue: 500, startWeek: 1, endWeek: 12 }],
    labs: [],
    profile: { settings: {} },
  }),
  notifyDataChange: () => {},
}));

import { V7RiskDisplay, V7_MODEL_DISCLAIMER } from '../V7RiskDisplay';

afterEach(() => cleanup());

const RESULT = {
  matrix: {
    systems: {
      cardio: {
        raw: 40,
        net: 35,
        mechanisms: { 1: { P_net: 0.2, P_raw: 0.3, geneticMult: 1 } },
      },
    },
    overallNet: 40,
    overallRaw: 45,
    unmodeledDrugs: [],
  },
  organSummary: {
    heart: {
      meanS: 0.5,
      acute: 0.1,
      chronic: 0.2,
      fibrosis: 0.1,
      mechanisms: [
        { P_net: 0.2, P_raw: 0.3, geneticMult: 1 },
        { P_net: 0.4, P_raw: 0.5, geneticMult: 1 },
      ],
    },
  },
  globalRiskRaw: 45,
  globalRiskNet: 40,
  globalPEvent: 0.1,
  dataQuality: 0.8,
  organs: {},
  mcResult: {
    meanGlobalRisk: 0.42,
    p5GlobalRisk: 0.3,
    p95GlobalRisk: 0.55,
    organSummary: { heart: { meanS: 0.45 } },
  },
  pkTimeSeries: {},
  weeklyOrganData: { heart: [0.4, 0.5] },
  weeklyGlobalData: [
    { raw: 0.4, net: 40 },
    { raw: 0.45, net: 45 },
  ],
  dailyOrganStates: { heart: [0.4, 0.45] },
} as any;

function cardByLabel(container: HTMLElement, label: string): HTMLElement | null {
  const labelEl = Array.from(container.querySelectorAll('div')).find((d) => d.textContent === label);
  return (labelEl?.parentElement as HTMLElement | null) ?? null;
}

describe('V7RiskDisplay — честность модели (индекс, не вероятность)', () => {
  it('1. дисклеймер V7 виден на всех вкладках', () => {
    const { container, getByText } = render(<V7RiskDisplay result={RESULT} organWeek={0} />);
    const note = container.querySelector('[data-v7-disclaimer]');
    expect(note).toBeTruthy();
    expect(note?.textContent?.trim()).toBe(V7_MODEL_DISCLAIMER);
    expect(V7_MODEL_DISCLAIMER).toContain('не вероятность события');
    expect(V7_MODEL_DISCLAIMER).toContain('усл. ед. 0–100');
    expect(V7_MODEL_DISCLAIMER).toContain('Не заменяет врача и анализы');
    for (const label of ['Матрица', 'Динамика', 'Чувствительность', 'PK']) {
      fireEvent.click(getByText(label));
      expect(container.querySelector('[data-v7-disclaimer]')?.textContent?.trim()).toBe(V7_MODEL_DISCLAIMER);
    }
  });

  it('2. сводные карточки: сырой/с поддержкой в усл. ед., без Raw Risk/Net Risk/P(событие) и % у индекса', () => {
    const { container } = render(<V7RiskDisplay result={RESULT} organWeek={0} />);
    const txt = container.textContent ?? '';
    expect(txt).not.toContain('Raw Risk');
    expect(txt).not.toContain('Net Risk');
    expect(txt).not.toContain('P(событие)');
    expect(txt).not.toContain('Качество данных');
    expect(txt).toContain('Полнота анализов');

    const rawCard = cardByLabel(container, 'Сырой индекс');
    expect(rawCard?.textContent).toContain('45 усл. ед.');
    expect(rawCard?.textContent).not.toContain('%');
    const netCard = cardByLabel(container, 'С поддержкой');
    expect(netCard?.textContent).toContain('40 усл. ед.');
    expect(netCard?.textContent).not.toContain('%');
    const qualityCard = cardByLabel(container, 'Полнота анализов');
    expect(qualityCard?.textContent).toContain('80%');
  });

  it('3. органы: карточка в усл. ед. без % и risk-low/medium/high; механизмы и acute/chronic/fibrosis', () => {
    const { container, getByText } = render(<V7RiskDisplay result={RESULT} organWeek={0} />);
    const txt = container.textContent ?? '';
    expect(txt).toContain('Состояние органов (усл. ед. модели)');
    expect(txt).toContain('Шкала 0–100 усл. ед. — эвристическая нагрузка, не риск и не диагноз');
    const organ = container.querySelector('[data-v7-organ="heart"]') as HTMLElement | null;
    expect(organ).toBeTruthy();
    expect(organ!.textContent).toContain('50 усл. ед.');
    expect(organ!.textContent).not.toContain('%');
    expect(organ!.querySelector('.risk-low, .risk-medium, .risk-high')).toBeNull();

    fireEvent.click(getByText(/Сердце/));
    expect(organ!.textContent).toContain('Вклад механизмов (усл. ед., эвристика)');
    expect(organ!.textContent).toContain('сырой 30 · с поддержкой 20 усл. ед.');
    expect(organ!.textContent).toContain('сырой 50 · с поддержкой 40 усл. ед.');
    expect(organ!.textContent).toContain('Острый');
    expect(organ!.textContent).toContain('Хронич.');
    expect(organ!.textContent).toContain('Фиброз');
    expect(organ!.textContent).toContain('10 усл. ед.');
    expect(organ!.textContent).toContain('20 усл. ед.');
    expect(organ!.textContent).not.toContain('%');
  });

  it('4. Монте-Карло: разброс индекса в усл. ед. и нейтральная подсказка, не вероятность', () => {
    const { container } = render(
      <V7RiskDisplay result={RESULT} organWeek={0} mcEnabled={true} onToggleMC={() => {}} />,
    );
    const txt = container.textContent ?? '';
    expect(txt).toContain('разброс индекса');
    expect(txt).toContain(
      'МК: 42.0 усл. ед. [P5–P95: 30.0–55.0 усл. ед.] — разброс индекса по сценариям, не вероятность',
    );
    expect(txt).not.toContain('MC:');
    // при МК на среднем срезе карточка органа берёт meanS из МК (0.45 → 45 усл. ед.)
    const organ = container.querySelector('[data-v7-organ="heart"]');
    expect(organ?.textContent).toContain('45 усл. ед.');
    cleanup();

    const off = render(<V7RiskDisplay result={RESULT} organWeek={0} mcEnabled={false} onToggleMC={() => {}} />);
    expect(off.container.textContent).toContain('Детерминированный режим (эвристика)');
    expect(off.container.textContent).toContain('🎲 Монте-Карло (разброс индекса): ВЫКЛ');
    cleanup();
    const on = render(<V7RiskDisplay result={RESULT} organWeek={0} mcEnabled={true} onToggleMC={() => {}} />);
    expect(on.container.textContent).toContain('🎲 Монте-Карло (разброс индекса): ВКЛ');
  });

  it('5. матрица механизмов: усл. ед. в строке системы и механизма, без риска/процентов', () => {
    const { container, getByText } = render(<V7RiskDisplay result={RESULT} organWeek={0} />);
    fireEvent.click(getByText('Матрица'));
    const txt = container.textContent ?? '';
    expect(txt).toContain('Матрица механизмов V7 (эвристика, усл. ед.)');
    expect(txt).toContain('1 систем · 1 механизмов; значения — усл. ед. эвристики');
    expect(txt).toContain('сырой 40 · с поддержкой 35 усл. ед.');
    expect(txt).toContain('20 усл. ед.');
    expect(txt).not.toMatch(/\d+\s*%/);
    expect(txt).not.toContain('Raw:');
    expect(txt).not.toContain('Net:');
  });

  it('6. динамика и чувствительность: индекс в усл. ед., без % и «риска» в подписях', () => {
    const { container, getByText } = render(<V7RiskDisplay result={RESULT} organWeek={0} />);
    fireEvent.click(getByText('Динамика'));
    const dyn = container.textContent ?? '';
    expect(dyn).toContain('Динамика индекса (усл. ед., эвристика)');
    expect(dyn).toContain('усл. ед.');
    expect(dyn).not.toContain('%');
    expect(dyn).not.toMatch(/риск/i);
    cleanup();

    const sens = render(<V7RiskDisplay result={RESULT} organWeek={0} />);
    fireEvent.click(sens.getByText('Чувствительность'));
    const st = sens.container.textContent ?? '';
    expect(st).toContain('Чувствительность индекса (эвристика)');
    expect(st).toContain('влияют на индекс');
    expect(st).not.toContain('общий риск');
    expect(st).not.toContain('Анализ чувствительности');
    expect(st).not.toContain('%');
  });

  it('7. вкладки названы нейтрально, включая PK', () => {
    const { container } = render(<V7RiskDisplay result={RESULT} organWeek={0} />);
    const tabs = Array.from(container.querySelectorAll('.risk-v7-tabs button')).map((b) => b.textContent);
    expect(tabs).toEqual(['Органы', 'Матрица', 'Динамика', 'Чувствительность', 'PK']);
  });

  it('8. source-guard: в V7RiskDisplay.tsx нет псевдовероятностных ярлыков и getRiskColor', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/RiskScreen_parts/V7RiskDisplay.tsx'), 'utf8');
    for (const forbidden of [
      'Raw Risk',
      'Net Risk',
      'P(событие)',
      'getRiskColor',
      'risk-low',
      'risk-medium',
      'risk-high',
      'Матрица рисков',
      'Эволюция рисков',
      'Общий риск (raw)',
    ]) {
      expect(src, `forbidden in V7RiskDisplay.tsx: ${forbidden}`).not.toContain(forbidden);
    }
    expect(src).toContain('V7_MODEL_DISCLAIMER');
    expect(src).toContain('data-v7-disclaimer');
    expect(src).toContain('усл. ед.');
    expect(src).toContain('разброс индекса');
  });
});
