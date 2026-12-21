/**
 * calc-a11y-legacy-contrast.test.ts — H7-остаток: статический замок на
 * легаси-микрошрифты (<9px) и низкоконтрастный белый текст (<0.62 alpha) в
 * карточках главного калькулятора и расписании. Автоматизированный
 * DOM-аудит 390×844 — `e2e/support-a11y-audit.mjs`.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CALC_DIR = resolve(process.cwd(), 'src/ui/screens/Calculator');
const FILES = [
  ...readdirSync(CALC_DIR)
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => `src/ui/screens/Calculator/${f}`),
  'src/ui/screens/SupportScreen_parts/WeeklyPlanView.tsx',
];

describe('H7: легаси-микрошрифты и контраст карточек калькулятора', () => {
  it('нет fontSize < 9px в JSX-стилях карточек и расписания', () => {
    const bad: string[] = [];
    for (const rel of FILES) {
      const p = resolve(process.cwd(), rel);
      if (!existsSync(p)) continue;
      const lines = readFileSync(p, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        const re = /fontSize:\s*(?:[0-8](?:\.\d+)?)(?=[\s,}])/g;
        if (re.test(line)) bad.push(`${rel}:${i + 1} — ${line.trim().slice(0, 110)}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('нет color: rgba(255,255,255,<0.62) (нечитаемый текст на тёмном фоне)', () => {
    const bad: string[] = [];
    for (const rel of FILES) {
      const p = resolve(process.cwd(), rel);
      if (!existsSync(p)) continue;
      const lines = readFileSync(p, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        const re = /color:\s*['"]rgba\(255,255,255,(0\.\d+)\)['"]/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line))) {
          if (Number(m[1]) < 0.62) bad.push(`${rel}:${i + 1} — ${line.trim().slice(0, 110)}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });
});
