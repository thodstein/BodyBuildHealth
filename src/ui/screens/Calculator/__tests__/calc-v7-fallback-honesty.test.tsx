/**
 * calc-v7-fallback-honesty.test.tsx — fallback старой системной модели в
 * AutoCalculator и `MechanismView`: значения — усл. ед. эвристики, без `%`,
 * без клинической цветовой шкалы, с дисклеймером системного индекса; ветка не
 * показывает «0 → 0», когда у систем есть ненулевые оценки.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { MechanismView } from '../Calc.result';
import { AutoCalculator } from '../AutoCalculator';
import type { SystemRisk } from '../../../../engines/support-plan';

const SYS: SystemRisk = {
  id: 'cardio',
  label: 'Сердечно-сосудистая',
  icon: '❤️',
  rawScore: 45,
  afterSupport: 35,
  mechanisms: [
    {
      id: 1,
      name: 'Гипертрофия ЛЖ',
      contribution: 20,
      active: true,
      triggers: [],
      mechId: 'cv1',
    },
  ],
};

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('MechanismView: V7-индекс в усл. ед., не проценты', () => {
  it('система и механизм показываются в усл. ед., без % и клинических цветов', () => {
    const { container } = render(<MechanismView sys={SYS} />);
    const txt = container.textContent ?? '';
    expect(txt).toContain('45 → 35 усл. ед.');
    expect(txt).not.toContain('%');
    expect(container.innerHTML).not.toContain('#ef4444');
    expect(container.innerHTML).not.toContain('#fbbf24');
    expect(container.innerHTML).not.toContain('#22c55e');

    fireEvent.click(container.querySelector('.calc-mechview > div') as HTMLElement);
    const opened = container.textContent ?? '';
    expect(opened).toContain('Гипертрофия ЛЖ');
    expect(opened).toContain('20 усл. ед.');
    expect(opened).not.toContain('%');
  });
});

describe('AutoCalculator: fallback системной модели не печатает «0 → 0»', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('при оценках систем > 0 без сводного индекса показывает пометку, а не нули', () => {
    // Препаратов в фарме нет (buildTzInput → null, tzSpecResult.organs отсутствует),
    // но анкета сердца даёт системам ненулевые баллы старой модели.
    localStorage.setItem('he_autocalc_state', JSON.stringify({ cardio: { bpStage: 'hypertension2', heartRate: 95 } }));
    const { container } = render(<AutoCalculator embedded onApply={() => {}} />);

    expect(container.querySelector('[data-system-disclaimer]')).toBeTruthy();
    const headline = Array.from(container.querySelectorAll('div')).find((d) =>
      (d.textContent ?? '').startsWith('📊 Системный индекс (усл. ед., эвристика):'),
    );
    expect(headline).toBeTruthy();
    expect(headline?.textContent).toContain(
      '📊 Системный индекс (усл. ед., эвристика): сводный индекс не рассчитан (показаны оценки систем)',
    );
    expect(headline?.textContent).not.toMatch(/\d+\s*→\s*\d+/);
    expect(container.textContent).toContain('Механизм-модель недоступна');
    expect(container.querySelectorAll('.calc-mechview').length).toBeGreaterThan(0);
  });
});

describe('AutoCalculator: честная ветка системной модели (source-guard)', () => {
  const auto = readFileSync(resolve(process.cwd(), 'src/ui/screens/Calculator/AutoCalculator.tsx'), 'utf8');
  const result = readFileSync(resolve(process.cwd(), 'src/ui/screens/Calculator/Calc.result.tsx'), 'utf8');

  it('ветка показывает системный индекс в усл. ед., MechanismView и дисклеймер без слова «риск» в заголовке', () => {
    expect(auto).toContain('📊 Системный индекс (усл. ед., эвристика):');
    expect(auto).toContain('<MechanismView sys={sys} />');
    expect(auto).toContain('data-system-disclaimer');
    expect(auto).toContain('не вероятность события, не диагноз');
    expect(auto).toContain('result.overallRiskBefore > 0 || result.overallRiskAfter > 0');
    expect(auto).not.toContain('📊 Риск (V7):');
    expect(auto).not.toContain('Индекс V7 (усл. ед., эвристика)');
    expect(auto).not.toContain('V7_MODEL_DISCLAIMER');
  });

  it('MechanismView больше не печатает проценты', () => {
    expect(result).not.toContain('{sys.rawScore}% → {sys.afterSupport}%');
    expect(result).not.toContain('{m.contribution}%');
  });
});
