import { describe, expect, it } from 'vitest';
import {
  DIAG_CORE_EVIDENCE_IDS,
  DIAG_EVIDENCE,
  DIAG_EVIDENCE_BY_ID,
  DIAG_NO_DATA,
  evidenceForStage,
  evidenceIdLine,
  evidenceOrNull,
} from '../diagnostic-studio-evidence';

describe('diagnostic-studio-evidence: реестр доказательности', () => {
  it('каждая запись имеет id, уровень, этапы, дату сверки и хотя бы один идентификатор источника', () => {
    expect(DIAG_EVIDENCE.length).toBeGreaterThanOrEqual(6);
    const ids = new Set<string>();
    for (const e of DIAG_EVIDENCE) {
      expect(e.id).toMatch(/^[a-z0-9-]+$/);
      expect(ids.has(e.id), `дубль id ${e.id}`).toBe(false);
      ids.add(e.id);
      expect(e.title.trim().length).toBeGreaterThan(4);
      expect(e.claim.trim().length).toBeGreaterThan(10);
      expect(e.level.trim().length).toBeGreaterThan(4);
      expect(e.stages.length).toBeGreaterThan(0);
      expect(e.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(!!(e.pmid || e.doi || e.url), `${e.id}: нет ссылки`).toBe(true);
      expect(DIAG_EVIDENCE_BY_ID[e.id]).toBe(e);
    }
  });

  it('ядро источников студии резолвится, неизвестный id → null и «нет данных»', () => {
    for (const id of DIAG_CORE_EVIDENCE_IDS) {
      expect(evidenceOrNull(id), id).toBeTruthy();
    }
    expect(evidenceOrNull('nope')).toBeNull();
    expect(evidenceOrNull(null)).toBeNull();
    expect(DIAG_NO_DATA).toBe('нет данных');
  });

  it('этапы получают релевантные источники, строка id содержит PMID/DOI/URL', () => {
    const retest = evidenceForStage('retest').map((e) => e.id);
    expect(retest).toContain('silbernagel-pain-monitor-2007');
    expect(retest).toContain('berned-return-to-sport-2016');
    expect(evidenceForStage('diagnose').some((e) => e.id === 'acsm-preparticipation-2015')).toBe(true);
    expect(evidenceForStage('exercise').some((e) => e.id === 'nasm-ces')).toBe(true);

    const acsm = evidenceOrNull('acsm-preparticipation-2015');
    expect(acsm && evidenceIdLine(acsm)).toContain('PMID 26473759');
    expect(acsm && evidenceIdLine(acsm)).toContain('10.1249/MSS.0000000000000664');
    const nasm = evidenceOrNull('nasm-ces');
    expect(nasm && evidenceIdLine(nasm)).toContain('nasm.org');
  });
});
