/**
 * calc-v7-fallback-honesty.test.tsx — ветка системной модели V7 в AutoCalculator
 * и `MechanismView`: значения — индекс V7 в усл. ед. эвристики, без `%`,
 * без клинической цветовой шкалы и с полным `V7_MODEL_DISCLAIMER`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { MechanismView } from '../Calc.result';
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

afterEach(() => cleanup());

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

describe('AutoCalculator: честная ветка системной модели (source-guard)', () => {
  const auto = readFileSync(resolve(process.cwd(), 'src/ui/screens/Calculator/AutoCalculator.tsx'), 'utf8');
  const result = readFileSync(resolve(process.cwd(), 'src/ui/screens/Calculator/Calc.result.tsx'), 'utf8');

  it('ветка показывает системный индекс в усл. ед., MechanismView и дисклеймер без слова «риск» в заголовке', () => {
    expect(auto).toContain('📊 Системный индекс (усл. ед., эвристика):');
    expect(auto).toContain('<MechanismView sys={sys} />');
    expect(auto).toContain('data-system-disclaimer');
    expect(auto).toContain('не вероятность события, не диагноз');
    expect(auto).not.toContain('📊 Риск (V7):');
    expect(auto).not.toContain('Индекс V7 (усл. ед., эвристика)');
    expect(auto).not.toContain('V7_MODEL_DISCLAIMER');
  });

  it('MechanismView больше не печатает проценты', () => {
    expect(result).not.toContain('{sys.rawScore}% → {sys.afterSupport}%');
    expect(result).not.toContain('{m.contribution}%');
  });
});
