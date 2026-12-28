/**
 * arm-i18n-parity.test.ts — паритет словарей ARM: RU → EN и RU → ES.
 *
 * Проверяет по манифесту `src/data/arm-i18n/partitions.json` (партиции ui-01…ui-07,
 * eng-01…eng-12, catalog-01):
 *  - каждая русская строка (литерал/шаблон/JSX-текст) из исходников партиции есть
 *    ключом и в EN-, и в ES-словаре;
 *  - значения непустые и без кириллицы;
 *  - ES-словарь не является копией EN (доля совпадений ограничена: бренды/аббревиатуры);
 *  - шаблонные ключи с `{0}` разрешаются (`armLocalize` подставляет аргумент);
 *  - все имена и целевые мышцы каталога ARM (167 упражнений) переведены в EN и ES.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { ARM_EN, ARM_ES, armLocalize } from '../../../data/arm-i18n';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';

const ROOT = resolve(__dirname, '../../../..');
const PARTITIONS = JSON.parse(readFileSync(resolve(ROOT, 'src/data/arm-i18n/partitions.json'), 'utf8')) as {
  ui: Record<string, string[]>;
  eng: Record<string, string[]>;
  catalog?: Record<string, string[]>;
};
const CYR = /[\u0400-\u04FF]/;

function cleanJsxText(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/\t/g, ' ');
    const isFirst = i === 0;
    const isLast = i === lines.length - 1;
    if (!isFirst) line = line.replace(/^ +/, '');
    if (!isLast) line = line.replace(/ +$/, '');
    if (line) {
      if (out) out += ' ';
      out += line;
    }
  }
  return out;
}

function extractKeys(relPath: string): string[] {
  const file = resolve(ROOT, relPath);
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(
    file,
    src,
    ts.ScriptTarget.Latest,
    true,
    relPath.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const keys = new Set<string>();
  const add = (s: string) => {
    const k = s.replace(/\s+/g, ' ').trim();
    if (k.length >= 2 && CYR.test(k)) keys.add(k);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      const raw = node.text || '';
      if (CYR.test(raw) && !raw.includes('&')) add(cleanJsxText(raw));
      return;
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      add(node.text);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      let out = node.head.text;
      node.templateSpans.forEach((span, i) => {
        out += `{${i}}` + span.literal.text;
      });
      add(out);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return [...keys];
}

const allParts: Array<{ part: string; files: string[] }> = [
  ...Object.entries(PARTITIONS.ui).map(([part, files]) => ({ part, files })),
  ...Object.entries(PARTITIONS.eng).map(([part, files]) => ({ part, files })),
  ...Object.entries(PARTITIONS.catalog || {}).map(([part, files]) => ({ part, files })),
];

const extracted = new Map<string, string[]>();
for (const { part, files } of allParts) {
  const keys = new Set<string>();
  for (const f of files) for (const k of extractKeys(f)) keys.add(k);
  extracted.set(part, [...keys]);
}

describe('ARM i18n: паритет RU → EN/ES по всем партициям', () => {
  it('каждая русская строка исходников есть в EN- и ES-словарях', () => {
    const missingEn: string[] = [];
    const missingEs: string[] = [];
    let total = 0;
    for (const { part } of allParts) {
      const keys = extracted.get(part) || [];
      total += keys.length;
      for (const k of keys) {
        if (!Object.prototype.hasOwnProperty.call(ARM_EN, k)) missingEn.push(`${part}: ${k.slice(0, 90)}`);
        if (!Object.prototype.hasOwnProperty.call(ARM_ES, k)) missingEs.push(`${part}: ${k.slice(0, 90)}`);
      }
    }
    expect(total).toBeGreaterThan(5000);
    expect(missingEn.slice(0, 15)).toEqual([]);
    expect(missingEs.slice(0, 15)).toEqual([]);
  });

  it('значения без кириллицы, непустые; ES не является копией EN', () => {
    let cyrEn = 0;
    let cyrEs = 0;
    let empty = 0;
    let same = 0;
    for (const [k, v] of Object.entries(ARM_EN)) {
      if (!String(v).trim()) empty++;
      if (CYR.test(String(v))) cyrEn++;
    }
    for (const [k, v] of Object.entries(ARM_ES)) {
      if (!String(v).trim()) empty++;
      if (CYR.test(String(v))) cyrEs++;
      if (Object.prototype.hasOwnProperty.call(ARM_EN, k) && ARM_EN[k] === v && /[A-Za-z]{3,}/.test(k)) same++;
    }
    expect(cyrEn).toBe(0);
    expect(cyrEs).toBe(0);
    expect(empty).toBe(0);
    const share = same / Math.max(1, Object.keys(ARM_EN).length);
    expect(share).toBeLessThan(0.25);
  });

  it('шаблонный ключ с {0} разрешается и подставляет аргумент (EN и ES)', () => {
    const key = Object.keys(ARM_EN)
      .sort()
      .find((k) => k.includes('{0}') && k.replace(/\{\d+\}/g, '').trim().length > 15);
    expect(key).toBeTruthy();
    const [head, tail] = key!.split('{0}');
    const sample = `${head}45${tail}`;
    const en = armLocalize('en', sample);
    const es = armLocalize('es', sample);
    expect(en).not.toBe(sample);
    expect(en).toContain('45');
    expect(es).not.toBe(sample);
    expect(es).toContain('45');
  });

  it('имена и целевые мышцы каталога ARM переведены в EN и ES (без кириллицы)', () => {
    const names = new Set<string>();
    const muscles = new Set<string>();
    for (const ex of ARM_EXERCISES) {
      names.add(ex.name);
      if (ex.targetMuscle) muscles.add(ex.targetMuscle);
    }
    const missing: string[] = [];
    for (const k of [...names, ...muscles]) {
      for (const [tag, dict] of [
        ['en', ARM_EN],
        ['es', ARM_ES],
      ] as const) {
        const v = Object.prototype.hasOwnProperty.call(dict, k) ? dict[k] : undefined;
        if (!v || !String(v).trim() || CYR.test(String(v))) missing.push(`${tag}: ${k.slice(0, 80)}`);
      }
    }
    expect(names.size).toBeGreaterThanOrEqual(150);
    expect(muscles.size).toBeGreaterThanOrEqual(40);
    expect(missing.slice(0, 15)).toEqual([]);
  });
});
