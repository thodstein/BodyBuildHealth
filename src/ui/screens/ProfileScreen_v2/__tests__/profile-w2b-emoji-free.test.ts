/**
 * profile-w2b-emoji-free.test.ts — гард волны 18 (UI-W2b/W2c): в контенте профиля
 * (вкладки Пользователь · Дневники · Отчёты · Настройки, Заметки, Планер, Тренер,
 * встроенные дневники, модалки, i18n-словарь и ReportsScreen) не остаётся эмодзи —
 * только типографские стрелки, знаки пола, ✓/★/✗ и текстовые чекбоксы ✓/□.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.join(process.cwd(), 'src', 'ui', 'screens');
const PROFILE_DIR = path.join(ROOT, 'ProfileScreen_v2');
const ALLOWED = new Set([...'↔↕↗↘→←↑↓↩↪⬆⬇♂♀✓★✗•·□']);
const EMOJI_RE = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      collectFiles(full, out);
    } else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('UI-W2b/W2c — эмодзи-фри контент профиля', () => {
  it('в файлах профиля и ReportsScreen нет эмодзи (кроме разрешённой типографики)', () => {
    const files = [...collectFiles(PROFILE_DIR), path.join(ROOT, 'ReportsScreen.tsx')];
    const violations: string[] = [];
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      const lines = src.split('\n');
      lines.forEach((line, idx) => {
        const bad = (line.match(EMOJI_RE) || []).filter((ch) => !ALLOWED.has(ch));
        if (bad.length) {
          violations.push(`${path.relative(ROOT, file)}:${idx + 1}: ${[...new Set(bad)].join('')}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });
});
