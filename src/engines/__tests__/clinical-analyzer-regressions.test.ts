import { describe, expect, it } from 'vitest';
import { analyzeClinicalRisks, type ClinicalAnalysisInput } from '../clinical-analyzer.engine';

const base: Pick<ClinicalAnalysisInput, 'compounds' | 'tWeeks' | 'weeksSinceLab' | 'genetics'> = {
  compounds: [],
  tWeeks: 1,
  weeksSinceLab: 0,
  genetics: [],
};

const run = (over: Partial<ClinicalAnalysisInput>) => analyzeClinicalRisks({ ...base, markers: [], ...over });

describe('clinical-analyzer: summary не говорит «в норме» при жёлтой зоне', () => {
  it('ALT 100 на 4 неделе (жёлтая зона 20–50%) — summary про мониторинг', () => {
    const out = run({ markers: [{ code: 'ALT', value: 100, unit: 'U/L' }], tWeeks: 4 });
    expect(out.results.some((r) => r.alertLevel === 1)).toBe(true);
    expect(out.summary).not.toContain('Все показатели в норме');
    expect(out.summary).toMatch(/Жёлтая зона|мониторинг/i);
  });

  it('жёлтая зона + непрочитанный маркер: summary не теряет счётчик непрочитанных', () => {
    const out = run({
      markers: [
        { code: 'ALT', value: 100, unit: 'U/L' },
        { code: 'DHT', value: 500, unit: '10⁹/л' },
      ],
      tWeeks: 4,
    });
    expect(out.results.some((r) => r.alertLevel === 1)).toBe(true);
    expect(out.markersUnread.map((u) => u.code)).toContain('DHT');
    expect(out.summary).toMatch(/Жёлтая зона|мониторинг/i);
    expect(out.summary).toContain('не прочитано');
    expect(out.summary).toMatch(/1\s+маркер/);
  });

  it('непрочитанные маркеры — не «в норме», а честное предупреждение', () => {
    const out = run({ markers: [{ code: 'DHT', value: 500, unit: '10⁹/л' }] });
    expect(out.markersUnread).toHaveLength(1);
    expect(out.summary).not.toContain('в норме');
    expect(out.summary).toContain('не прочитано');
  });

  it('нормальные прочитанные маркеры — прежний зелёный ответ', () => {
    const out = run({ markers: [{ code: 'ALT', value: 20, unit: 'U/L' }] });
    expect(out.results.length).toBeGreaterThan(0);
    expect(out.results.every((r) => r.alertLevel === 0)).toBe(true);
    expect(out.summary).toBe('✅ Все показатели в норме.');
  });
});

describe('clinical-analyzer: канонические профили препаратов', () => {
  it('trena (туринабол) — профиль dianabol, а не trenbolone', () => {
    const out = run({ compounds: ['trena'], tWeeks: 4 });
    const ids = out.results.map((r) => r.pathologyId);
    expect(out.results.length).toBeGreaterThan(0);
    expect(out.results.every((r) => r.contributingCompounds.includes('dianabol'))).toBe(true);
    expect(out.results.some((r) => r.contributingCompounds.includes('trenbolone'))).toBe(false);
    expect(ids).toContain('cytolysis');
    expect(ids).toContain('cholestasis');
    expect(ids).not.toContain('insomnia');
    expect(ids).not.toContain('neurotoxicity');
    expect(out.requiredLabPanel).toContain('ALP');
    expect(out.requiredLabPanel).not.toContain('Cortisol_saliva');
  });

  it('алиас turinabol даёт тот же профиль, что trena', () => {
    const a = run({ compounds: ['trena'], tWeeks: 4 });
    const b = run({ compounds: ['turinabol'], tWeeks: 4 });
    expect(b.results.map((r) => r.pathologyId)).toEqual(a.results.map((r) => r.pathologyId));
    expect(b.requiredLabPanel).toEqual(a.requiredLabPanel);
  });

  it('sustanon и test_susp — профиль testosterone', () => {
    for (const id of ['sustanon', 'sustanon250', 'test_susp']) {
      const out = run({ compounds: [id], tWeeks: 4 });
      expect(
        out.results.every((r) => r.contributingCompounds.includes('testosterone')),
        id,
      ).toBe(true);
      expect(
        out.results.some((r) => r.pathologyId === 'erythrocytosis'),
        id,
      ).toBe(true);
      expect(
        out.results.some((r) => r.pathologyId === 'cholestasis'),
        id,
      ).toBe(false);
      expect(out.requiredLabPanel, id).toContain('PSA_total');
    }
  });

  it('winny/winstrol → stanozolol; trenbolone остаётся trenbolone', () => {
    for (const id of ['winny', 'winstrol']) {
      const out = run({ compounds: [id], tWeeks: 4 });
      expect(
        out.results.some((r) => r.contributingCompounds.includes('stanozolol')),
        id,
      ).toBe(true);
      expect(
        out.results.some((r) => r.pathologyId === 'coagulopathy'),
        id,
      ).toBe(true);
    }
    const tren = run({ compounds: ['trenbolone'], tWeeks: 4 });
    expect(tren.results.some((r) => r.contributingCompounds.includes('trenbolone'))).toBe(true);
    expect(tren.results.some((r) => r.pathologyId === 'insomnia')).toBe(true);
  });
});
