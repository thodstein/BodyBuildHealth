/**
 * profile-w2b-emoji-free.test.ts — гард UI-W2b (волна 18): в контенте вкладок Профиля
 * (Пользователь · Дневники · Отчёты · Настройки), встроенных дневниках, модалках,
 * i18n-словаре и ReportsScreen не остаётся эмодзи (только типографские стрелки,
 * знаки пола и ✓/★/✗). Файлы W2c (Заметки/Планер/Тренер) исключены — их чистка в следующих волнах.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.join(process.cwd(), 'src', 'ui', 'screens');
const PROFILE_DIR = path.join(ROOT, 'ProfileScreen_v2');
const W2C_FILES = new Set([
  'ProfileNotesTab.tsx',
  'ProfilePlannerTab.tsx',
  'ProfileCoachTab.tsx',
  'CoachReportSheet.tsx',
  'CoachWeekView.tsx',
]);
const ALLOWED = new Set([...'↔↕↗↘→←↑↓↩↪⬆⬇♂♀✓★✗•·']);
const EMOJI_RE = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      collectFiles(full, out);
    } else if (/\.(tsx?|ts)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('UI-W2b — эмодзи-фри контент вкладок Профиля', () => {
  it('в файлах вкладок и общих компонентов нет эмодзи (кроме разрешённой типографики)', () => {
    const files = [
      ...collectFiles(PROFILE_DIR).filter((f) => !W2C_FILES.has(path.basename(f))),
      path.join(ROOT, 'ReportsScreen.tsx'),
    ];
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
