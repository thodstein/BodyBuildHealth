import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ARM_GLOSSARY, armGlossaryIds, armGlossaryTerm, armGlossaryTerms, type ArmGlossaryTerm } from '../arm-glossary';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-glossary.ts'), 'utf8');

/** Обязательные термины из ARM-R05 (термины/понятия, а не обязательно точный id). */
const REQUIRED_IDS = [
  'mev',
  'mav',
  'mrv',
  'rir',
  'rpe',
  'e1rm',
  'workmax',
  'calibration',
  'test-week',
  'acwr',
  'srpe',
  'readiness',
  'hrv',
  'doms',
  'return-to-load',
  'deload',
  'taper',
  'peak',
  'mesocycle',
  'microcycle',
  'block',
  'accumulation',
  'intensification',
  'peaking',
  'tendon-limit',
  'hook-cap',
  'sfr',
  'tut',
  'table-time',
  'ready-go',
  'start-position',
  'strap',
  'foul',
  'false-start',
  'lms',
  'flights-and-rounds',
  'attempt',
  'opener',
  'platform',
  'rt',
  'axle',
  'pinch',
  'hub',
  'ironmind-block',
  'saxon',
  'silver-bullet',
  'coc',
  'excalibur',
  'fatgripz',
  'country-crush',
  'implement-ladder',
  'waf',
  'ausa',
  'weight-class',
  'weigh-in',
  'age-group',
  'para-class',
  'er-ir',
  'biomechanics',
  'table-iq',
  'sparring',
  'ped-context',
  'pct',
  'off-label',
  'harm-reduction',
  'disclaimer',
];

describe('arm-glossary: источник и структура', () => {
  it('чистый детерминированный модуль: без Date/Math.random/storage/UI', () => {
    expect(SRC).not.toMatch(/\bDate\b/);
    expect(SRC).not.toMatch(/Math\.random/);
    expect(SRC).not.toMatch(/localStorage|sessionStorage/);
    expect(SRC).not.toMatch(/document\.|window\./);
    expect(SRC).toContain('export const ARM_GLOSSARY');
    expect(SRC).toContain('export function armGlossaryTerm');
    expect(SRC).toContain('export function armGlossaryTerms');
  });

  it('≥45 терминов: уникальные id, непустые title/shortDef/body', () => {
    expect(ARM_GLOSSARY.length).toBeGreaterThanOrEqual(45);
    const ids = ARM_GLOSSARY.map((t) => t.termId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of ARM_GLOSSARY) {
      expect(t.termId, 'пустой termId').toMatch(/^[a-z0-9-]+$/);
      expect(t.title.trim().length, `пустой title у ${t.termId}`).toBeGreaterThan(2);
      expect(t.shortDef.trim().length, `пустой shortDef у ${t.termId}`).toBeGreaterThan(8);
      expect(t.body.trim().length, `пустой body у ${t.termId}`).toBeGreaterThan(20);
      expect(t.body.length).toBeGreaterThan(t.shortDef.length);
      // Русскоязычный глоссарий: в title/shortDef есть кириллица.
      expect(/[А-Яа-яЁё]/.test(t.title + t.shortDef), `нет русской подписи у ${t.termId}`).toBe(true);
    }
  });

  it('покрыты все обязательные термины ARM-R05', () => {
    const ids = new Set(armGlossaryIds());
    for (const id of REQUIRED_IDS) {
      expect(ids.has(id), `нет термина ${id}`).toBe(true);
    }
  });

  it('relatedTerms ссылаются только на существующие termId (и не на себя)', () => {
    const ids = new Set(ARM_GLOSSARY.map((t) => t.termId));
    for (const t of ARM_GLOSSARY) {
      expect(Array.isArray(t.relatedTerms), `relatedTerms не массив у ${t.termId}`).toBe(true);
      for (const rel of t.relatedTerms) {
        expect(ids.has(rel), `${t.termId} → неизвестный relatedTerm ${rel}`).toBe(true);
        expect(rel).not.toBe(t.termId);
      }
      if (t.source != null) {
        expect(t.source.trim().length, `пустой source у ${t.termId}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('arm-glossary: API', () => {
  it('armGlossaryTerm находит термин и возвращает null для неизвестного/пустого', () => {
    const mev = armGlossaryTerm('mev');
    expect(mev).toBeTruthy();
    expect(mev!.termId).toBe('mev');
    expect(armGlossaryTerm('MEV')?.termId).toBe('mev');
    expect(armGlossaryTerm('nonexistent-term-xyz')).toBeNull();
    expect(armGlossaryTerm('')).toBeNull();
    expect(armGlossaryTerm('   ')).toBeNull();
  });

  it('алиасы ведут к каноническим терминам (table → table-time, start → start-position)', () => {
    expect(armGlossaryTerm('table')?.termId).toBe('table-time');
    expect(armGlossaryTerm('start')?.termId).toBe('start-position');
    expect(armGlossaryTerm('1rm')?.termId).toBe('one-rm');
  });

  it('armGlossaryTerms возвращает копию массива с тем же составом', () => {
    const a = armGlossaryTerms();
    const b = armGlossaryTerms();
    expect(a).not.toBe(b);
    expect(a.length).toBe(ARM_GLOSSARY.length);
    const copy: ArmGlossaryTerm[] = a.slice();
    copy.pop();
    expect(armGlossaryTerms().length).toBe(ARM_GLOSSARY.length);
  });

  it('определения не содержат выдуманных PMID/DOI (глоссарий ссылается на модули/правила)', () => {
    for (const t of ARM_GLOSSARY) {
      const text = `${t.shortDef} ${t.body} ${t.source || ''}`;
      expect(text).not.toMatch(/PMID\s*\d{6,9}/);
      expect(text).not.toMatch(/doi:\s*10\./i);
    }
  });
});
