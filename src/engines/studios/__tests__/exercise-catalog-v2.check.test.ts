/**
 * exercise-catalog-v2.check.test.ts — юнит-тесты verify-скрипта
 * scripts/check-exercise-catalog-v2.mjs (E-09): валидный каталог, реальный
 * JSON, нарушения полей, дубли id и превышение лимита 1.2 МБ.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

interface ValidateCatalogResult {
  ok: boolean;
  errors: string[];
  stats: {
    shape: string | null;
    count: number;
    sizeBytes: number | null;
    missing: Record<string, number>;
    duplicateIds: string[];
  };
}

interface CheckModule {
  validateCatalog: (
    data: unknown,
    options?: { sizeBytes?: number; minCount?: number; maxBytes?: number },
  ) => ValidateCatalogResult;
  MIN_EXERCISES: number;
  MAX_CATALOG_BYTES: number;
  CATALOG_FILE: string;
}

async function loadCheckModule(): Promise<CheckModule> {
  const file = path.resolve(process.cwd(), 'scripts', 'check-exercise-catalog-v2.mjs');
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as CheckModule;
}

function makeExercise(i: number) {
  return {
    id: `ex_${i}`,
    name: `Exercise ${i}`,
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'barbell',
    primary: ['chest'],
    secondary: ['triceps'],
    category: 'strength',
    instructions: ['Step 1', 'Step 2'],
  };
}

describe('check-exercise-catalog-v2 — validateCatalog', () => {
  it('валидный каталог из 800 упражнений проходит', async () => {
    const mod = await loadCheckModule();
    const catalog = Array.from({ length: mod.MIN_EXERCISES }, (_, i) => makeExercise(i));
    const res = mod.validateCatalog(catalog, { sizeBytes: 1000 });
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.stats.count).toBe(mod.MIN_EXERCISES);
    expect(res.stats.duplicateIds).toEqual([]);
    expect(res.stats.missing.id).toBe(0);
    expect(res.stats.missing.force).toBe(0);
  });

  it('реальный src/data/exercise-catalog-v2.json проходит проверку', async () => {
    const mod = await loadCheckModule();
    const raw = readFileSync(mod.CATALOG_FILE, 'utf8');
    const res = mod.validateCatalog(JSON.parse(raw), { sizeBytes: statSync(mod.CATALOG_FILE).size });
    expect(res.ok, res.errors.join('\n')).toBe(true);
    expect(res.stats.count).toBeGreaterThanOrEqual(800);
    expect(res.stats.sizeBytes).not.toBeNull();
    expect(res.stats.sizeBytes as number).toBeLessThanOrEqual(mod.MAX_CATALOG_BYTES);
  });

  it('нарушения полей: пустые name/id/primary/equipment/instructions и мало упражнений', async () => {
    const mod = await loadCheckModule();
    const items = [
      { ...makeExercise(1), name: '   ', id: '' },
      { ...makeExercise(2), primary: [], equipment: '' },
      { ...makeExercise(3), instructions: 'not-array' },
    ];
    const res = mod.validateCatalog(items, { sizeBytes: 100 });
    expect(res.ok).toBe(false);
    const text = res.errors.join('\n');
    expect(text).toMatch(/меньше минимума/);
    expect(text).toMatch(/поле name/);
    expect(text).toMatch(/поле id/);
    expect(text).toMatch(/пустой список primary/);
    expect(text).toMatch(/пустая строка в поле equipment/);
    expect(text).toMatch(/instructions/);
  });

  it('дубликаты id и превышение размера 1.2 МБ отклоняются', async () => {
    const mod = await loadCheckModule();
    const catalog = Array.from({ length: mod.MIN_EXERCISES }, (_, i) => makeExercise(i));
    const dupId = catalog[5].id;
    catalog[10] = { ...catalog[10], id: dupId };
    const res = mod.validateCatalog(catalog, { sizeBytes: mod.MAX_CATALOG_BYTES + 1 });
    expect(res.ok).toBe(false);
    expect(res.stats.duplicateIds).toEqual([dupId]);
    const text = res.errors.join('\n');
    expect(text).toMatch(/Дубликат id/);
    expect(text).toMatch(/больше лимита 1\.2 МБ/);
  });

  it('{ exercises: [...] } принимается, не-массив отклоняется', async () => {
    const mod = await loadCheckModule();
    const wrap = { exercises: [makeExercise(1)] };
    const res = mod.validateCatalog(wrap, { minCount: 1 });
    expect(res.ok).toBe(true);
    expect(res.stats.shape).toBe('object');
    const bad = mod.validateCatalog({ nope: true }, { minCount: 1 });
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]).toMatch(/Ожидался массив/);
  });
});
