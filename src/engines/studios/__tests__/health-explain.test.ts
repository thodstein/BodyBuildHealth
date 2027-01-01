/**
 * health-explain.test.ts — L8 «Спроси почему» студии «Здоровье» (волна 23 / HS-2).
 * Правила без LLM: находки (маркеры/панели/скоры/риск-блоки), объяснения с
 * источниками проекта, связанные маркеры, безопасные шаги, отсутствие правила.
 */
import { describe, it, expect } from 'vitest';
import {
  HEALTH_EXPLAIN_DISCLAIMER,
  explainFinding,
  listExplainableFindings,
  type ExplainableFinding,
} from '../health-explain.engine';
import type { ClinicalRiskResult } from '../../clinical-risk-scores';
import type { HealthScoreCard } from '../health-score-cards.engine';
import type { LabPoint } from '../../../core/types';

function lab(date: string, code: string, value: number, extra: Partial<LabPoint> = {}): LabPoint {
  return { id: `${code}-${date}`, code, name: code, value, unit: 'U/L', date, phase: 'baseline', ...extra };
}

const RISK: ClinicalRiskResult = {
  blocks: [
    {
      id: 'hpg',
      title: 'Гормоны (HPG-ось)',
      status: 'attention',
      value: 'TT 6 нмоль/л',
      summary: 'низкий тестостерон',
      details: [],
      evidence: [],
    },
    {
      id: 'renal',
      title: 'Почки (KDIGO 2024)',
      status: 'high',
      value: 'G3a · A1',
      summary: 'снижение фильтрации',
      details: [],
      evidence: [],
    },
    {
      id: 'cvd',
      title: 'Сердце и сосуды',
      status: 'ok',
      value: 'SCORE2 2%',
      summary: 'низкий риск',
      details: [],
      evidence: [],
    },
  ],
  disclaimer: 'тестовый дисклеймер',
  sources: [],
};

describe('health-explain — находки «Спроси почему»', () => {
  it('дисклеймер — точная безопасная формулировка', () => {
    expect(HEALTH_EXPLAIN_DISCLAIMER).toBe('Это справочная информация по вашим данным, не диагноз и не назначение.');
  });

  it('собирает маркеры вне нормы, панели с 2+ отклонениями и пограничные скоры L7', () => {
    const labs: LabPoint[] = [
      lab('2026-12-01', 'ALT', 70, { refLow: 7, refHigh: 40 }),
      lab('2026-12-01', 'AST', 60, { refLow: 10, refHigh: 40 }),
      lab('2026-12-01', 'GGT', 80, { refLow: 0, refHigh: 55 }),
      lab('2026-12-01', 'FERRITIN', 15, { refLow: 30, refHigh: 300, unit: 'ug/L' }),
      lab('2026-12-01', 'MCV', 70, { refLow: 80, refHigh: 100, unit: 'fL' }),
      lab('2026-12-01', 'LDL', 2.0, { unit: 'mmol/L' }),
      lab('2026-12-01', 'GLU', 5.5, { unit: 'mmol/L' }),
      lab('2026-12-01', 'INS', 8, { unit: 'mIU/L' }),
    ];
    const findings = listExplainableFindings(labs, { sex: 'male', age: 40 });
    const byId = new Map(findings.map((f) => [f.id, f]));

    const alt = byId.get('marker:ALT')!;
    expect(alt).toBeTruthy();
    expect(alt.flag).toBe('high');
    expect(alt.label).toBe('АЛТ');
    expect(alt.value).toBe(70);
    expect(alt.unit).toBe('U/L');
    expect(alt.date).toBe('2026-12-01');
    expect(alt.question).toBe('Почему АЛТ выше нормы?');

    const ferritin = byId.get('marker:FERRITIN')!;
    expect(ferritin.flag).toBe('low');
    expect(ferritin.question).toContain('ниже нормы');

    // MCV вне REFERENCE_RANGES — флаг по границам бланка.
    expect(byId.get('marker:MCV')?.flag).toBe('low');

    // Нормальные маркеры находками не становятся.
    expect(byId.has('marker:LDL')).toBe(false);
    expect(byId.has('marker:GLU')).toBe(false);
    expect(byId.has('marker:INS')).toBe(false);

    // Панель «Печень»: 3 из 3 вне нормы → отдельная находка.
    const liverPanel = byId.get('panel:liver')!;
    expect(liverPanel).toBeTruthy();
    expect(liverPanel.value).toBe('3 из 3');
    expect(liverPanel.flag).toBe('watch');
    expect(liverPanel.question).toBe('Почему в панели «Печень» 3 из 3 маркеров вне нормы?');

    // HOMA-IR 5.5 × 8 / 22.5 = 1.96 → карточка ok, находкой не становится.
    expect(byId.has('card:homa')).toBe(false);

    // Критические/отклонения идут раньше «внимания».
    expect(['high', 'low']).toContain(findings[0].flag);
  });

  it('учитывает переданные карточки L7 и клинические риск-скоры (attention/high)', () => {
    const cards: HealthScoreCard[] = [
      { id: 'fib4', label: 'FIB-4', value: '3.10', hint: 'Высокий риск фиброза', status: 'alert' },
      { id: 'bmi', label: 'ИМТ', value: '23.4', unit: 'кг/м²', hint: '18.5–24.9 — норма', status: 'ok' },
      {
        id: 'homa',
        label: 'HOMA-IR',
        value: '2.67',
        hint: '2.5–4.0 — инсулинорезистентность вероятна',
        status: 'watch',
      },
    ];
    const findings = listExplainableFindings([], { scoreCards: cards, risk: RISK });
    const byId = new Map(findings.map((f) => [f.id, f]));

    expect(byId.has('card:fib4')).toBe(true);
    expect(byId.get('card:fib4')!.flag).toBe('alert');
    expect(byId.get('card:fib4')!.question).toBe('Почему FIB-4 вне нормы?');
    expect(byId.has('card:bmi')).toBe(false);

    const homa = byId.get('card:homa')!;
    expect(homa).toBeTruthy();
    expect(homa.flag).toBe('watch');
    expect(homa.value).toBe('2.67');
    expect(homa.question).toBe('Почему HOMA-IR в зоне внимания?');

    expect(byId.get('risk:hpg')!.flag).toBe('watch');
    expect(byId.get('risk:hpg')!.question).toContain('HPG');
    expect(byId.get('risk:renal')!.flag).toBe('alert');
    expect(byId.get('risk:renal')!.value).toBe('G3a · A1');
    expect(byId.has('risk:cvd')).toBe(false);
  });
});

describe('health-explain — объяснение находки', () => {
  const altFinding: ExplainableFinding = {
    id: 'marker:ALT',
    code: 'ALT',
    label: 'АЛТ',
    value: 70,
    unit: 'U/L',
    flag: 'high',
    date: '2026-12-01',
    question: 'Почему АЛТ выше нормы?',
  };

  it('печень: возможные причины из BloodStackMacro, связанные ALT/AST/GGT/BIL/ЩФ, шаги и источники', () => {
    const labs: LabPoint[] = [
      lab('2026-12-01', 'ALT', 70, { refLow: 7, refHigh: 40 }),
      lab('2026-12-01', 'AST', 45, { refLow: 10, refHigh: 40 }),
      lab('2026-12-01', 'GGT', 80, { refLow: 0, refHigh: 55 }),
      lab('2026-12-01', 'BIL', 12, { refLow: 3, refHigh: 20, unit: 'umol/L' }),
    ];
    const exp = explainFinding(altFinding, { labs, sex: 'male' });
    expect(exp.title).toBe('Почему АЛТ выше нормы?');
    expect(exp.summary).toContain('Печень');
    expect(exp.summary).toContain('не диагноз');
    expect(exp.disclaimer).toBe(HEALTH_EXPLAIN_DISCLAIMER);

    expect(exp.possibleReasons.length).toBeGreaterThan(0);
    const oral = exp.possibleReasons.find((r) => r.text === 'Оральные ААС');
    expect(oral).toEqual({ text: 'Оральные ААС', source: 'BloodStackMacro: ALT' });
    expect(exp.possibleReasons.some((r) => r.text === 'Алкоголь')).toBe(true);

    const relCodes = exp.relatedMarkers.map((m) => m.code);
    expect(relCodes).not.toContain('ALT'); // сама находка не дублируется
    expect(relCodes).toEqual(expect.arrayContaining(['AST', 'GGT', 'BIL', 'ALP']));
    const astRel = exp.relatedMarkers.find((m) => m.code === 'AST')!;
    expect(astRel.value).toBe(45);
    expect(astRel.note).toBe('выше нормы');
    const ggtRel = exp.relatedMarkers.find((m) => m.code === 'GGT')!;
    expect(ggtRel.value).toBe(80);
    expect(ggtRel.note).toBe('выше нормы');
    const bilRel = exp.relatedMarkers.find((m) => m.code === 'BIL')!;
    expect(bilRel.value).toBe(12);
    expect(bilRel.note).toBe('в норме');
    const alpRel = exp.relatedMarkers.find((m) => m.code === 'ALP')!;
    expect(alpRel.value).toBeUndefined();
    expect(alpRel.note).toBe('нет данных');

    expect(exp.nextSteps.some((s) => s.includes('врач'))).toBe(true);
    expect(exp.nextSteps.some((s) => s.includes('4 недели'))).toBe(true);
    expect(exp.sources).toEqual(
      expect.arrayContaining(['LabsPanels: liver', 'BloodStackMacro: ALT', 'PreventionDue: retest 4 недели']),
    );
    // без дублей источников
    expect(new Set(exp.sources).size).toBe(exp.sources.length);
  });

  it('HPG: связанные TT/LH/FSH/E2/PRL и источник ClinicalRiskScores: HPG', () => {
    const labs: LabPoint[] = [
      lab('2026-12-01', 'TT', 5, { unit: 'ng/dL' }),
      lab('2026-12-01', 'LH', 2, { unit: 'mIU/mL' }),
      lab('2026-12-01', 'FSH', 2, { unit: 'mIU/mL' }),
      lab('2026-12-01', 'E2', 25, { unit: 'pg/mL' }),
      lab('2026-12-01', 'PRL', 10, { unit: 'ng/mL' }),
    ];
    const ttFinding: ExplainableFinding = {
      id: 'marker:TT',
      code: 'TT',
      label: 'Тестостерон общий',
      value: 5,
      unit: 'ng/dL',
      flag: 'low',
      date: '2026-12-01',
      question: 'Почему Тестостерон общий ниже нормы?',
    };
    const exp = explainFinding(ttFinding, { labs, sex: 'male' });
    expect(exp.possibleReasons.some((r) => r.source === 'BloodStackMacro: Testosterone_Total')).toBe(true);
    expect(exp.possibleReasons.some((r) => r.text.includes('ААС'))).toBe(true);
    const relCodes = exp.relatedMarkers.map((m) => m.code);
    expect(relCodes).toEqual(expect.arrayContaining(['LH', 'FSH', 'E2', 'PRL']));
    expect(relCodes).not.toContain('TT');
    expect(exp.relatedMarkers.find((m) => m.code === 'LH')!.note).toBe('в норме');
    expect(exp.sources).toEqual(expect.arrayContaining(['ClinicalRiskScores: HPG', 'LabsPanels: hormones']));

    const riskFinding: ExplainableFinding = {
      id: 'risk:hpg',
      code: 'risk.hpg',
      label: 'Гормоны (HPG-ось)',
      value: 'TT 6 нмоль/л',
      unit: '',
      flag: 'watch',
      date: '',
      question: 'Почему блок «Гормоны (HPG-ось)» — внимание?',
    };
    const riskExp = explainFinding(riskFinding, { labs, sex: 'male' });
    expect(riskExp.summary).toContain('HPG');
    expect(riskExp.possibleReasons.length).toBeGreaterThan(0);
    expect(riskExp.possibleReasons[0].source).toBe('ClinicalRiskScores: HPG');
    expect(riskExp.relatedMarkers.map((m) => m.code)).toEqual(expect.arrayContaining(['TT', 'LH', 'FSH', 'E2', 'PRL']));
  });

  it('HCT: гематокрит/гемоглобин/эритроциты + BloodStackMacro: Hematocrit', () => {
    const labs: LabPoint[] = [
      lab('2026-12-01', 'HCT', 56, { unit: '%' }),
      lab('2026-12-01', 'HGB', 180, { unit: 'g/L' }),
      lab('2026-12-01', 'RBC', 6.0, { unit: '10^12/L' }),
    ];
    const finding: ExplainableFinding = {
      id: 'marker:HCT',
      code: 'HCT',
      label: 'Гематокрит',
      value: 56,
      unit: '%',
      flag: 'critical_high',
      date: '2026-12-01',
      question: 'Почему Гематокрит критически высоко?',
    };
    const exp = explainFinding(finding, { labs, sex: 'male' });
    expect(exp.possibleReasons.some((r) => r.text === 'Болденон' && r.source === 'BloodStackMacro: Hematocrit')).toBe(
      true,
    );
    const rel = new Map(exp.relatedMarkers.map((m) => [m.code, m]));
    expect(rel.get('HGB')?.value).toBe(180);
    expect(rel.get('HGB')?.note).toBe('выше нормы');
    expect(rel.get('RBC')?.value).toBe(6);
    expect(rel.get('FERRITIN')?.note).toBe('нет данных');
    expect(exp.sources).toEqual(
      expect.arrayContaining(['ClinicalRiskScores: hematocrit', 'BloodStackMacro: Hematocrit']),
    );
  });

  it('липиды: LDL/HDL/TG и BloodStackMacro: LDL', () => {
    const labs: LabPoint[] = [
      lab('2026-12-01', 'LDL', 4.2, { unit: 'mmol/L' }),
      lab('2026-12-01', 'HDL', 0.8, { unit: 'mmol/L' }),
      lab('2026-12-01', 'TG', 2.0, { unit: 'mmol/L' }),
    ];
    const finding: ExplainableFinding = {
      id: 'marker:LDL',
      code: 'LDL',
      label: 'ЛПНП',
      value: 4.2,
      unit: 'mmol/L',
      flag: 'high',
      date: '2026-12-01',
      question: 'Почему ЛПНП выше нормы?',
    };
    const exp = explainFinding(finding, { labs, sex: 'male' });
    expect(exp.possibleReasons.some((r) => r.source === 'BloodStackMacro: LDL')).toBe(true);
    const rel = new Map(exp.relatedMarkers.map((m) => [m.code, m]));
    expect(rel.get('HDL')?.value).toBe(0.8);
    expect(rel.get('HDL')?.note).toBe('ниже нормы');
    expect(rel.get('TG')?.value).toBe(2);
    expect(rel.get('TG')?.note).toBe('выше нормы');
    expect(rel.get('LDL')).toBeUndefined();
    expect(exp.sources).toEqual(
      expect.arrayContaining(['LabsPanels: lipids', 'ClinicalRiskScores: cvd (SCORE2/PREVENT)']),
    );
  });

  it('железо: ферритин/HGB/MCV, общее правило панели (источник LabsPanels: iron)', () => {
    const labs: LabPoint[] = [
      lab('2026-12-01', 'FERRITIN', 12, { refLow: 30, refHigh: 300, unit: 'ug/L' }),
      lab('2026-12-01', 'HGB', 118, { refLow: 130, refHigh: 170, unit: 'g/L' }),
      lab('2026-12-01', 'MCV', 75, { refLow: 80, refHigh: 100, unit: 'fL' }),
    ];
    const finding: ExplainableFinding = {
      id: 'marker:FERRITIN',
      code: 'FERRITIN',
      label: 'Ферритин',
      value: 12,
      unit: 'ug/L',
      flag: 'low',
      date: '2026-12-01',
      question: 'Почему Ферритин ниже нормы?',
    };
    const exp = explainFinding(finding, { labs, sex: 'male' });
    expect(exp.possibleReasons.length).toBe(1);
    expect(exp.possibleReasons[0].source).toBe('LabsPanels: iron');
    expect(exp.possibleReasons[0].text).toContain('ферритином');
    const rel = new Map(exp.relatedMarkers.map((m) => [m.code, m]));
    expect(rel.has('FERRITIN')).toBe(false);
    expect(rel.get('HGB')?.value).toBe(118);
    expect(rel.get('HGB')?.note).toBe('ниже нормы');
    expect(rel.get('MCV')?.value).toBe(75);
    expect(rel.get('MCV')?.note).toBe('ниже нормы');
    expect(rel.get('IRON')?.note).toBe('нет данных');
    expect(exp.sources).toEqual(
      expect.arrayContaining(['LabsPanels: iron', 'LabsIndices: cns2 (ферритин — острофазовый белок)']),
    );
  });

  it('карточка FIB-4 и панель «Печень»: правило печени, связанные AST/ALT/PLT', () => {
    const labs: LabPoint[] = [
      lab('2026-12-01', 'AST', 60, { refLow: 10, refHigh: 40 }),
      lab('2026-12-01', 'ALT', 70, { refLow: 7, refHigh: 40 }),
      lab('2026-12-01', 'PLT', 90, { refLow: 150, refHigh: 400 }),
    ];
    const card: ExplainableFinding = {
      id: 'card:fib4',
      code: 'card.fib4',
      label: 'FIB-4',
      value: '3.10',
      unit: '',
      flag: 'alert',
      date: '',
      question: 'Почему FIB-4 вне нормы?',
    };
    const cardExp = explainFinding(card, { labs, sex: 'male' });
    expect(cardExp.relatedMarkers.map((m) => m.code)).toEqual(['AST', 'ALT', 'PLT']);
    expect(cardExp.relatedMarkers.find((m) => m.code === 'PLT')?.note).toBe('ниже нормы');
    expect(cardExp.possibleReasons[0].source).toBe('LabsPanels: liver');
    expect(cardExp.sources).toEqual(
      expect.arrayContaining(['HealthScoreCards: FIB-4', 'ClinicalRiskScores: hepatic (FIB-4)']),
    );

    const panel: ExplainableFinding = {
      id: 'panel:liver',
      code: 'panel.liver',
      label: 'Панель «Печень»',
      value: '3 из 3',
      unit: '',
      flag: 'watch',
      date: '2026-12-01',
      question: 'Почему в панели «Печень» 3 из 3 маркеров вне нормы?',
    };
    const panelExp = explainFinding(panel, { labs, sex: 'male' });
    expect(panelExp.summary).toContain('Печень');
    expect(panelExp.relatedMarkers.map((m) => m.code)).toEqual(expect.arrayContaining(['ALT', 'AST', 'GGT', 'BIL']));
    expect(panelExp.relatedMarkers.find((m) => m.code === 'ALT')?.value).toBe(70);
  });

  it('без ctx: связанные маркеры «нет данных», объяснение всё равно строится', () => {
    const exp = explainFinding(altFinding);
    expect(exp.disclaimer).toBe(HEALTH_EXPLAIN_DISCLAIMER);
    expect(exp.possibleReasons.length).toBeGreaterThan(0);
    expect(exp.relatedMarkers.length).toBeGreaterThan(0);
    for (const m of exp.relatedMarkers) {
      expect(m.value).toBeUndefined();
      expect(m.note).toBe('нет данных');
    }
  });

  it('нет правила → честный общий ответ «данных для правила нет» + дисклеймер', () => {
    const unknown: ExplainableFinding = {
      id: 'marker:ZZZ',
      code: 'ZZZ',
      label: 'ZZZ',
      value: 5,
      unit: '',
      flag: 'high',
      date: '2026-12-01',
      question: 'Почему ZZZ выше нормы?',
    };
    const exp = explainFinding(unknown);
    expect(exp.summary).toContain('данных для правила нет');
    expect(exp.summary).toContain('врачом');
    expect(exp.possibleReasons).toEqual([]);
    expect(exp.relatedMarkers).toEqual([]);
    expect(exp.nextSteps.some((s) => s.includes('врач'))).toBe(true);
    expect(exp.sources.some((s) => s.includes('нет данных об источнике'))).toBe(true);
    expect(exp.disclaimer).toBe(HEALTH_EXPLAIN_DISCLAIMER);
  });
});
