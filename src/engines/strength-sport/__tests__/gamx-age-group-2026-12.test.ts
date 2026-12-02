/**
 * gamx-age-group-2026-12.test.ts — возрастные варианты GAMX (GAMX-A / GAMX-U / GAMX-M).
 *
 * 8 reference-кейсов взяты из OWLCMS GAMX2ComparisonTest (GAMX2_SPEC.md), значения
 * сверены с reference-калькуляторами huebner.shinyapps.io/GAMX и /GAMX_teams 2026-11-12.
 * Таблицы читаются из реальных public/gamx через fake fetchImpl.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GAMX_AGE_GROUP_SOURCE,
  GAMX_SOURCE,
  GAMX_VARIANTS,
  calcGAMX,
  calcGAMXFromRows,
  calcGAMXVariant,
  loadGAMXTable,
  type GamxAgeRow,
  type GAMXVariantId,
} from '../strength-sport-gamx.engine';

const RAW_CACHE = new Map<string, number[][]>();

function publicRows(file: string): number[][] {
  const cached = RAW_CACHE.get(file);
  if (cached) return cached;
  const raw = JSON.parse(readFileSync(join(process.cwd(), 'public', 'gamx', file), 'utf8')) as number[][];
  RAW_CACHE.set(file, raw);
  return raw;
}

function fakeFetch(file: string): typeof fetch {
  const body = publicRows(file);
  return (async () => ({
    ok: true,
    status: 200,
    json: async () => body,
  })) as unknown as typeof fetch;
}

function toRows(file: string): GamxAgeRow[] {
  return publicRows(file).map(([age, bw, mu, sigma, nu]) => ({ age, bw, mu, sigma, nu }));
}

const TOL = 0.011;

const REFERENCE: Array<{
  variant: GAMXVariantId;
  file: string;
  age: number;
  bw: number;
  total: number;
  expected: number;
}> = [
  { variant: 'masters', file: 'params-total-mas-men.json', age: 40, bw: 60.15, total: 200, expected: 1090.44 },
  { variant: 'masters', file: 'params-total-mas-men.json', age: 40, bw: 60.35, total: 200, expected: 1083.28 },
  { variant: 'masters', file: 'params-total-mas-men.json', age: 40, bw: 60.45, total: 200, expected: 1080.94 },
  { variant: 'masters', file: 'params-total-mas-men.json', age: 40, bw: 60.75, total: 200, expected: 1074.05 },
  {
    variant: 'age_adjusted',
    file: 'params-total-age-men.json',
    age: 20,
    bw: 60.35,
    total: 200,
    expected: 784.28,
  },
  {
    variant: 'age_adjusted',
    file: 'params-total-age-men.json',
    age: 20,
    bw: 60.55,
    total: 200,
    expected: 783.57,
  },
  { variant: 'u17', file: 'params-total-u17-men.json', age: 15, bw: 60.25, total: 180, expected: 1126.26 },
  { variant: 'u17', file: 'params-total-u17-men.json', age: 15, bw: 60.75, total: 180, expected: 1120.38 },
];

describe('GAMX age tables: reference cases (OWLCMS GAMX2ComparisonTest)', () => {
  for (const c of REFERENCE) {
    it(`${c.variant} age ${c.age} bw ${c.bw} total ${c.total} -> ${c.expected}`, async () => {
      const score = await calcGAMXVariant(c.total, c.bw, 'male', c.variant, c.age, fakeFetch(c.file));
      expect(score).not.toBeNull();
      expect(Math.abs((score as number) - c.expected)).toBeLessThanOrEqual(TOL);
    });
  }
});

describe('GAMX age tables: clamp and rounding', () => {
  const ageRows = toRows('params-total-age-men.json');
  const masMenRows = toRows('params-total-mas-men.json');
  const masWomRows = toRows('params-total-mas-wom.json');

  it('clamps age 10 on GAMX-A to the 13-year row', () => {
    expect(calcGAMXFromRows(ageRows, 200, 60.35, 10)).toBe(calcGAMXFromRows(ageRows, 200, 60.35, 13));
  });

  it('clamps age 100 on GAMX-M to the 95-year row for men', () => {
    expect(calcGAMXFromRows(masMenRows, 200, 60.35, 100)).toBe(calcGAMXFromRows(masMenRows, 200, 60.35, 95));
  });

  it('clamps age 100 on GAMX-M to the 90-year row for women', () => {
    expect(calcGAMXFromRows(masWomRows, 200, 60.35, 100)).toBe(calcGAMXFromRows(masWomRows, 200, 60.35, 90));
  });

  it('clamps bodyweight to the table bounds (20 -> 30, 250 -> 190 for GAMX-A)', () => {
    expect(calcGAMXFromRows(ageRows, 200, 20, 20)).toBe(calcGAMXFromRows(ageRows, 200, 30, 20));
    expect(calcGAMXFromRows(ageRows, 200, 250, 20)).toBe(calcGAMXFromRows(ageRows, 200, 190, 20));
  });

  it('uses R round(x, 1) on body mass, not naive Math.round (60.35 -> 60.4, 85.35 -> 85.3)', () => {
    // 60.35 попадает в строку 60.4, поэтому совпадает с явной массой 60.4.
    expect(calcGAMXFromRows(masMenRows, 200, 60.35, 40)).toBe(calcGAMXFromRows(masMenRows, 200, 60.4, 40));
    // 85.35 уходит вниз, в строку 85.3.
    expect(calcGAMXFromRows(masMenRows, 200, 85.35, 40)).toBe(calcGAMXFromRows(masMenRows, 200, 85.3, 40));
    expect(calcGAMXFromRows(masMenRows, 200, 60.35, 40)).not.toBe(calcGAMXFromRows(masMenRows, 200, 60.3, 40));
  });

  it('returns null for invalid total, bodyweight or age', () => {
    expect(calcGAMXFromRows(ageRows, 0, 80, 20)).toBeNull();
    expect(calcGAMXFromRows(ageRows, -100, 80, 20)).toBeNull();
    expect(calcGAMXFromRows(ageRows, NaN, 80, 20)).toBeNull();
    expect(calcGAMXFromRows(ageRows, 200, 0, 20)).toBeNull();
    expect(calcGAMXFromRows(ageRows, 200, -5, 20)).toBeNull();
    expect(calcGAMXFromRows(ageRows, 200, NaN, 20)).toBeNull();
    expect(calcGAMXFromRows(ageRows, 200, 80, NaN)).toBeNull();
    expect(calcGAMXFromRows(ageRows, 200, 80, Infinity)).toBeNull();
  });
});

describe('GAMX age tables: loader and metadata', () => {
  it('loads and caches public/gamx table once per variant+sex', async () => {
    let calls = 0;
    const body = publicRows('params-total-age-wom.json');
    const fake = (async () => {
      calls++;
      return { ok: true, status: 200, json: async () => body };
    }) as unknown as typeof fetch;

    const rows = await loadGAMXTable('age_adjusted', 'female', fake);
    expect(rows.length).toBe(44828);
    expect(rows[0]).toMatchObject({ age: 13, bw: 30 });
    expect(rows[rows.length - 1].age).toBe(40);

    const again = await loadGAMXTable('age_adjusted', 'female', fake);
    expect(again).toBe(rows);
    expect(calls).toBe(1);
  });

  it('throws a clear error on HTTP failure and does not cache it', async () => {
    const bad = (async () => ({ ok: false, status: 404, json: async () => ({}) })) as unknown as typeof fetch;
    await expect(loadGAMXTable('u17', 'female', bad)).rejects.toThrow(/404/);
  });

  it('requires age for non-senior variants', async () => {
    await expect(calcGAMXVariant(200, 80, 'male', 'age_adjusted', null)).resolves.toBeNull();
    await expect(calcGAMXVariant(200, 80, 'male', 'u17', undefined)).resolves.toBeNull();
    await expect(calcGAMXVariant(200, 80, 'male', 'masters', 0)).resolves.toBeNull();
  });

  it('senior variant stays synchronous and unchanged (no fetch)', async () => {
    const senior = await calcGAMXVariant(310, 73, 'male', 'senior', undefined);
    expect(senior).toBe(calcGAMX(310, 73, 'male'));
    expect(Math.abs((senior as number) - 961.73)).toBeLessThanOrEqual(0.02);
  });

  it('exposes all four variants with official ranges and provenance', () => {
    expect(GAMX_VARIANTS.map((v) => v.id)).toEqual(['senior', 'age_adjusted', 'u17', 'masters']);
    expect(GAMX_VARIANTS.find((v) => v.id === 'senior')?.ages).toBeNull();
    expect(GAMX_VARIANTS.find((v) => v.id === 'age_adjusted')?.ages).toEqual([13, 40]);
    expect(GAMX_VARIANTS.find((v) => v.id === 'u17')?.ages).toEqual([7, 20]);
    expect(GAMX_VARIANTS.find((v) => v.id === 'masters')?.ages).toEqual([30, 95]);
    expect(GAMX_VARIANTS.find((v) => v.id === 'masters')?.note).toContain('30–90');
    expect(GAMX_AGE_GROUP_SOURCE).toContain('IWF');
    expect(GAMX_AGE_GROUP_SOURCE).toContain('OWLCMS');
    expect(GAMX_AGE_GROUP_SOURCE).toContain('NPOSL-3.0');
    expect(GAMX_AGE_GROUP_SOURCE).toContain('huebner');
    expect(GAMX_SOURCE).toContain('iwf.sport/2026/04/22');
  });
});
