/**
 * no-vertical-words.test.ts — запрет вертикальных и повёрнутых подписей в UI:
 * никаких `writingMode: vertical*` и повёрнутых на ±90° SVG `<text>` в src/ui.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

function collectTsx(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsx(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      files.push(full);
    }
  }
  return files;
}

const files = collectTsx('src/ui');

describe('no vertical words in UI', () => {
  it('обход src/ui *.tsx находит файлы', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('не использует writingMode: vertical* (object-literal или css-строка)', () => {
    const violations: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      const objectMatch = /writingMode:\s*['"`]?vertical/;
      const cssMatch = /writing-mode:\s*['"]?vertical/;
      src.split('\n').forEach((line, i) => {
        if (objectMatch.test(line) || cssMatch.test(line)) {
          violations.push(`${relative('.', file)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('не поворачивает SVG <text> на ±90°', () => {
    const violations: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      const rotated = /<text[^>]*rotate\(\s*-?90/gs;
      let match: RegExpExecArray | null;
      while ((match = rotated.exec(src)) !== null) {
        const line = src.slice(0, match.index).split('\n').length;
        violations.push(`${relative('.', file)}:${line}: ${match[0].replace(/\s+/g, ' ').slice(0, 120)}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
