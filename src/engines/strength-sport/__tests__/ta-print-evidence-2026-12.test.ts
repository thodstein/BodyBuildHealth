import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthPrintHtml } from '../strength-sport-export';
import {
  evidenceTagText,
  EVIDENCE_TAPER,
  EVIDENCE_OPENER,
  EVIDENCE_POSE,
  EVIDENCE_BAR_PATH,
  EVIDENCE_WEIGHT_CUT,
} from '../strength-sport-evidence';

describe('P0-5: уровни доказательности выводятся в печати', () => {
  it('HTML печати содержит блок evidence и теги (taper/opener/weight-cut/barpath/pose) и evidence авторегуляции', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { snatch: 90, cleanJerk: 110, backSquat: 150, frontSquat: 130, deadlift: 170 },
    } as any);
    (plan as any).autoregulation = {
      ...(plan.autoregulation || { level: 'ok', flags: [], advice: [], note: '', source: '' }),
      evidence: {
        acwr: { source: 'PRINT-EVIDENCE-TEST', design: 'эвристика', level: 'heuristic', note: 'не автоправка' },
      },
    };
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('data-print="evidence"');
    expect(html).toContain('PRINT-EVIDENCE-TEST');
    expect(html).toContain('уровень: эвристика');
    for (const tag of [EVIDENCE_TAPER, EVIDENCE_OPENER, EVIDENCE_WEIGHT_CUT, EVIDENCE_BAR_PATH, EVIDENCE_POSE]) {
      const line = evidenceTagText(tag).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      expect(html).toContain(line.slice(0, 40));
    }
    expect(html).toContain('не автоправка веса');
    expect(html).toContain('IWF ЧМ 2011–2023'); // EVIDENCE_OPENER в блоке печати
  });

  it('P0-3: весогонка в печати сопровождается дисклеймером «не медицинская рекомендация; дозы не назначаются»', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { snatch: 90, cleanJerk: 110, backSquat: 150, frontSquat: 130, deadlift: 170 },
    } as any);
    plan.inputSnapshot = {
      ...(plan.inputSnapshot || {}),
      weightCutProtocolSS: {
        targetLossKg: 3,
        weeksOut: 2,
        waterMode: 'stable',
        sodiumMode: 'stable',
        carbMode: 'stable',
      },
    } as any;
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('Весогонка ТА:');
    expect(html).toContain(
      '⚠ Весогонка — образовательная информация, не медицинская рекомендация; дозы не назначаются.',
    );

    const noCut = buildStrengthPrintHtml(
      buildStrengthSportPlan({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 4,
        daysPerWeek: 3,
        workMax: { snatch: 90, cleanJerk: 110, backSquat: 150, frontSquat: 130, deadlift: 170 },
      } as any),
    );
    expect(noCut).not.toContain('⚠ Весогонка — образовательная информация');
  });
});
