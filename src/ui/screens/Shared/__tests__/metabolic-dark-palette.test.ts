/**
 * metabolic-dark-palette.test.ts — guard тёмной палитры «Метаболика» + «Белок/почки».
 *
 * Инварианты:
 *  - все `--mh-*`, используемые в TSX, объявлены в styles.css (скоуп экранов и порталов);
 *  - в TSX больше нет «голых» hex/rgba (только var(--mh-..., #fallback)), кроме печатных шаблонов;
 *  - значения токенов совпадают с прежней палитрой; ключевые пары проходят WCAG AA;
 *  - mhAlpha корректно превращает токен в rgba, а hex из движка — в прежний hex+alpha.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mhAlpha } from '../metabolic-palette';

const root = process.cwd();
const css = readFileSync(resolve(root, 'src/styles.css'), 'utf8');
const files = [
  'src/ui/screens/Shared/MetabolicHub.tsx',
  'src/ui/screens/Shared/metabolic-hub.parts.tsx',
  'src/ui/screens/NutritionScreen_parts/ProteinKidneyPanel.tsx',
];
const sources = files.map((f) => ({ f, src: readFileSync(resolve(root, f), 'utf8') }));

const paletteBlockMatch = css.match(/METABOLIC HUB \/ PROTEIN KIDNEY — DARK PALETTE([\s\S]*?)\n}/);
const paletteBlock = paletteBlockMatch?.[0] ?? '';
const defined = new Map(
  Array.from(paletteBlock.matchAll(/(--mh-[a-z0-9-]+)\s*:\s*([^;]+);/g)).map((m) => [m[1]!, m[2]!.trim()]),
);

const luminance = (hex: string): number => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0;
  const rgb = [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
};
const contrast = (a: string, b: string): number => {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

describe('тёмная палитра Метаболики / Белка-почек', () => {
  it('токены объявлены на корнях экранов и порталах попапов, все используемые --mh-* определены', () => {
    expect(paletteBlock, 'блок DARK PALETTE в styles.css').toBeTruthy();
    for (const sel of ['.nut-metabolic', '.pk-panel', '.mh-popupoverlay', '.pl-popupoverlay']) {
      expect(paletteBlock).toContain(sel);
    }
    const used = new Set<string>();
    for (const { src } of sources) for (const m of src.matchAll(/--mh-[a-z0-9-]+/g)) used.add(m[0]);
    expect(used.size).toBeGreaterThan(40);
    const missing = [...used].filter((t) => !defined.has(t));
    expect(missing, `не объявлены в styles.css: ${missing.join(', ')}`).toEqual([]);
  });

  it('значения токенов совпадают с прежней тёмной палитрой', () => {
    expect(defined.get('--mh-text')).toBe('#ffffff');
    expect(defined.get('--mh-on-accent')).toBe('#000000');
    expect(defined.get('--mh-popup')).toBe('#18181b');
    expect(defined.get('--mh-accent')).toBe('#00e68a');
    expect(defined.get('--mh-success')).toBe('#22c55e');
    expect(defined.get('--mh-warning')).toBe('#f59e0b');
    expect(defined.get('--mh-danger')).toBe('#ef4444');
    expect(defined.get('--mh-info')).toBe('#60a5fa');
    expect(defined.get('--mh-text-rgb')).toBe('255, 255, 255');
    expect(defined.get('--mh-card-rgb')).toBe('24, 24, 27');
  });

  it('в TSX не осталось «голых» hex/rgba цветов (кроме fallback внутри var и печатных шаблонов)', () => {
    for (const { f, src } of sources) {
      const offenders: string[] = [];
      src.split(/\r?\n/).forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
        if (line.includes('<!doctype') || line.includes('<style>')) return; // печать: там свой светлый HTML
        const stripped = line.replace(/var\(--mh-[a-z0-9-]+,\s*#[0-9a-fA-F]{3,8}\)/g, '');
        if (/#[0-9a-fA-F]{3,8}\b/.test(stripped) || /rgba?\(\s*\d/.test(stripped)) {
          offenders.push(`${f}:${i + 1}: ${trimmed.slice(0, 100)}`);
        }
      });
      expect(offenders, `сырые цвета в ${f}`).toEqual([]);
    }
  });

  it('ключевые пары тёмной палитры проходят WCAG AA', () => {
    const text = defined.get('--mh-text')!;
    const popup = defined.get('--mh-popup')!;
    const sticky = '#0a0a0c';
    expect(contrast(text, popup)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text, sticky)).toBeGreaterThanOrEqual(4.5);
    for (const token of ['--mh-accent', '--mh-success', '--mh-warning', '--mh-danger', '--mh-info']) {
      expect(contrast(defined.get(token)!, popup), token).toBeGreaterThanOrEqual(3);
    }
  });

  it('mhAlpha: токен с fallback и сырой hex движка → rgba() с той же альфой', () => {
    expect(mhAlpha('var(--mh-danger, #ef4444)', '33')).toBe('rgba(239, 68, 68, 0.2)');
    expect(mhAlpha('var(--mh-text, #fff)', '14')).toBe('rgba(255, 255, 255, 0.078)');
    expect(mhAlpha('var(--mh-success, #22c55e)', '18')).toBe('rgba(34, 197, 94, 0.094)');
    expect(mhAlpha('#22c55e', '18')).toBe('rgba(34, 197, 94, 0.094)');
    expect(mhAlpha('#ef4444', '33')).toBe('rgba(239, 68, 68, 0.2)');
    expect(mhAlpha('not-a-color', '18')).toBe('not-a-color18');
  });
});
