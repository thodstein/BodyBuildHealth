/**
 * labs-unit-normalized-status.test.tsx — вердикт «Анализов» и подпись «было →
 * стало» учитывают единицу бланка и направление маркера.
 *
 * Было:
 *  - `LabsResults`/`LabsOverview` сравнивали сырое `lab.value` с коридором в
 *    единице нормы: прогестерон 10 нмоль/л в лютеиновую фазу (3.1 нг/мл) против
 *    лютеиновых 5–20 нг/мл читался нормой, HGB 15 г/дл против 130–170 г/л —
 *    низким, TT 20 нмоль/л против 300–1000 нг/дл — низким;
 *  - `LabCompareLabel` красил любую стрелку вверх красным, вниз зелёным:
 *    падение ЛПВП (плохо) было зелёным, рост ЛПВП — красным.
 *
 * Теперь число приводится к единице коридора (`readLabInUnit` /
 * `normalizeLabMeasurement`), несовместимая/нечитаемая единица — «без вывода»,
 * а направление цвета берётся из канонической карты маркеров.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { LabsResults } from '../LabsResults';
import { LabsOverview } from '../LabsOverview';
import { LabCompareLabel } from '../LabCompareLabel';
import { cycleState } from '../../../../engines/female-cycle-phase.engine';
import type { LabPoint } from '../../../../core/types';

const lab = (code: string, value: number, unit = '', extra: Partial<LabPoint> = {}): LabPoint => ({
  id: `${code}-${value}-${unit}`,
  code,
  name: code,
  value,
  unit,
  date: '2026-11-10',
  phase: 'baseline',
  ...extra,
});

const htmlResults = (labs: LabPoint[], sex?: 'male' | 'female', cycle?: ReturnType<typeof cycleState>) =>
  renderToStaticMarkup(React.createElement(LabsResults, { labs, sex, cycle }));

const LUTEAL = cycleState({ sex: 'female', lastPeriodStart: '2026-10-30', cycleLengthDays: 28 }, '2026-11-14');

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(cleanup);

describe('LabsResults: статус считает единицу бланка', () => {
  it('♀ PROGESTERONE 10 нмоль/л в лютеиновую — «ниже» 5–20 нг/мл, а не норма', () => {
    const h = htmlResults([lab('PROGESTERONE', 10, 'nmol/L')], 'female', LUTEAL);
    expect(h).toContain('5–20 нг/мл (лютеиновая)');
    expect(h).toContain('ниже');
    expect(h).not.toContain('норма');
  });

  it('♀ E2 110 пмоль/л в лютеиновую ≈ 30 пг/мл — «ниже» порога 30, а не норма', () => {
    const h = htmlResults([lab('E2', 110, 'pmol/L')], 'female', LUTEAL);
    expect(h).toContain('ниже');
    expect(h).not.toContain('норма');
  });

  it('HGB 15 г/дл = 150 г/л — норма, а не «ниже» (границы 130–170 г/л)', () => {
    const h = htmlResults([lab('HGB', 15, 'g/dL')], 'male');
    expect(h).toContain('130–170 g/L');
    expect(h).toContain('норма');
    expect(h).not.toContain('ниже');
  });

  it('TT 600 нг/дл — норма в своих единицах (300–1000 нг/дл)', () => {
    const h = htmlResults([lab('TT', 600, 'ng/dL')], 'male');
    expect(h).toContain('300–1000');
    expect(h).toContain('норма');
  });

  it('TT 20 нмоль/л = 576.8 нг/дл — норма, а не «ниже» 300 нг/дл', () => {
    const h = htmlResults([lab('TT', 20, 'nmol/L')], 'male');
    expect(h).toContain('норма');
    expect(h).not.toContain('ниже');
  });

  it('граница бланка после пересчёта: «HGB >15 г/дл» = >150 г/л — «без вывода»', () => {
    const h = htmlResults([lab('HGB', 15, 'g/dL', { bound: '>' })], 'male');
    expect(h).toContain('без вывода');
    expect(h).not.toContain('выше');
  });

  it('несовместимая единица (КФК-МВ нг/мл против нормы Е/л) — «нет нормы», без ложного вердикта', () => {
    const h = htmlResults([lab('CK_MB', 5, 'ng/mL')], 'male');
    expect(h).toContain('нет нормы');
    expect(h).not.toContain('норма');
    expect(h).not.toContain('выше');
    expect(h).not.toContain('ниже');
  });

  it('нечитаемая единица («балл») — «нет нормы», а не норма по сырому числу', () => {
    const h = htmlResults([lab('HGB', 150, 'балл')], 'male');
    expect(h).toContain('нет нормы');
    expect(h).not.toContain('норма');
  });
});

describe('LabsOverview: сводка считает единицу бланка', () => {
  const renderOv = (labs: LabPoint[]) =>
    render(<LabsOverview labs={labs} hasLabs forceNoLabs={false} setForceNoLabs={() => {}} />);

  it('HGB 15 г/дл = 150 г/л — «стабильно», а не 1 отклонение', () => {
    const { container } = renderOv([lab('HGB', 15, 'g/dL')]);
    expect(container.textContent).toContain('стабильно');
    expect(container.textContent).not.toContain('откл.');
  });

  it('HDL 45 мг/дл = 1.16 ммоль/л — норма, а не «выше» 1.5', () => {
    const { container } = renderOv([lab('HDL', 45, 'mg/dL')]);
    expect(container.textContent).toContain('стабильно');
    expect(container.textContent).not.toContain('выше');
  });

  it('TT 20 нмоль/л = 576.8 нг/дл — «стабильно», а не «ниже» 300 нг/дл', () => {
    const { container } = renderOv([lab('TT', 20, 'nmol/L')]);
    expect(container.textContent).toContain('стабильно');
    expect(container.textContent).not.toContain('ниже');
  });

  it('несовместимая единица КФК-МВ — «без вывода» и серый сегмент', () => {
    const { container } = renderOv([lab('CK_MB', 5, 'ng/mL')]);
    expect(container.textContent).toContain('без вывода');
    expect(container.querySelector('[data-labs-unknown-bar]')).not.toBeNull();
  });

  it('нечитаемая единица — «без вывода», а не норма', () => {
    const { container } = renderOv([lab('HGB', 150, 'балл')]);
    expect(container.textContent).toContain('без вывода');
    expect(container.textContent).not.toContain('стабильно');
  });
});

describe('LabCompareLabel: цвет по направлению маркера', () => {
  const markup = (existing: any, next: any) =>
    renderToStaticMarkup(React.createElement(LabCompareLabel, { existing, next }));

  it('HDL снижение — предупреждение, а не зелёный', () => {
    const h = markup({ code: 'HDL', value: 0.9 }, { code: 'HDL', value: 0.7 });
    expect(h).toContain('data-lab-compare="↓"');
    expect(h).toMatch(/color:(#f97316|rgb\(249,\s*115,\s*22\))/);
    expect(h).not.toMatch(/color:(#22c55e|rgb\(34,\s*197,\s*94\))/);
  });

  it('HDL повышение — не красный', () => {
    const h = markup({ code: 'HDL', value: 0.7 }, { code: 'HDL', value: 1.1 });
    expect(h).toContain('data-lab-compare="↑"');
    expect(h).toMatch(/color:(#22c55e|rgb\(34,\s*197,\s*94\))/);
    expect(h).not.toMatch(/color:(#ef4444|rgb\(239,\s*68,\s*68\))/);
  });

  it('eGFR (алиас к EGFR) снижение — предупреждение, а не зелёный', () => {
    const h = markup({ code: 'eGFR', value: 90 }, { code: 'eGFR', value: 70 });
    expect(h).toContain('data-lab-compare="↓"');
    expect(h).toMatch(/color:(#f97316|rgb\(249,\s*115,\s*22\))/);
    expect(h).not.toMatch(/color:(#22c55e|rgb\(34,\s*197,\s*94\))/);
  });

  it('HGB рост 140 → 170 — предупреждение (не зелёный), падение — зелёный', () => {
    const up = markup({ code: 'HGB', value: 140 }, { code: 'HGB', value: 170 });
    expect(up).toContain('data-lab-compare="↑"');
    expect(up).toMatch(/color:(#ef4444|rgb\(239,\s*68,\s*68\))/);
    expect(up).not.toMatch(/color:(#22c55e|rgb\(34,\s*197,\s*94\))/);
    const down = markup({ code: 'HGB', value: 170 }, { code: 'HGB', value: 140 });
    expect(down).toContain('data-lab-compare="↓"');
    expect(down).toMatch(/color:(#22c55e|rgb\(34,\s*197,\s*94\))/);
    expect(down).not.toMatch(/color:(#ef4444|rgb\(239,\s*68,\s*68\))/);
  });

  it('HGB по имени Hemoglobin — то же направление (рост не зелёный)', () => {
    const h = markup({ code: 'Hemoglobin', value: 140 }, { code: 'Hemoglobin', value: 170 });
    expect(h).toContain('data-lab-compare="↑"');
    expect(h).toMatch(/color:(#ef4444|rgb\(239,\s*68,\s*68\))/);
    expect(h).not.toMatch(/color:(#22c55e|rgb\(34,\s*197,\s*94\))/);
  });

  it('АЛТ: рост — красный, снижение — зелёный (направление высоко-плохого)', () => {
    const up = markup({ code: 'ALT', value: 30 }, { code: 'ALT', value: 80 });
    expect(up).toContain('data-lab-compare="↑"');
    expect(up).toMatch(/color:(#ef4444|rgb\(239,\s*68,\s*68\))/);
    const down = markup({ code: 'ALT', value: 80 }, { code: 'ALT', value: 30 });
    expect(down).toContain('data-lab-compare="↓"');
    expect(down).toMatch(/color:(#22c55e|rgb\(34,\s*197,\s*94\))/);
  });

  it('неизвестный маркер — нейтральный цвет, без выдуманного «плохо»', () => {
    const h = markup({ value: 10 }, { value: 20 });
    expect(h).toContain('data-lab-compare="↑"');
    expect(h).toContain('var(--text, #f8fafc)');
  });
});
