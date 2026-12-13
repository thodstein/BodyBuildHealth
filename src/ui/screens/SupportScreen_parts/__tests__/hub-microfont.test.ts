/**
 * hub-microfont.test.ts — APK-читаемость: в точечных расчётах нет подписей < 9px.
 *
 * До v1 в 6 файлах хаба было 209 из 395 inline-размеров 5–8px (7px — нечитаемо на
 * телефоне). Тест-гард сканирует и inline `fontSize: N`, и SVG `fontSize={N}`.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FILES = [
  'src/ui/screens/SupportScreen_parts/SupportCalcToolsHub.tsx',
  'src/ui/screens/SupportScreen_parts/SupportEffectiveDose.tsx',
  'src/ui/screens/SupportScreen_parts/SupportBioavailability.tsx',
  'src/ui/screens/SupportScreen_parts/UnifiedSynergyCalculator.tsx',
  'src/ui/screens/SupportScreen_parts/SupportTimingPlanner.tsx',
  'src/ui/screens/SupportScreen_parts/SupportAnalogCalculator.tsx',
  'src/ui/screens/SupportScreen_parts/SupportSubstancePassport.tsx',
  'src/ui/screens/SupportScreen_parts/SupplementComplianceCard.tsx',
  'src/ui/screens/SupportScreen_parts/SupportVerifiedPrices.tsx',
];

describe('точечные расчёты: нет микрошрифта < 9px', () => {
  it('inline fontSize: N и SVG fontSize={N} не меньше 9', () => {
    const bad: string[] = [];
    for (const file of FILES) {
      const text = readFileSync(resolve(process.cwd(), file), 'utf8');
      for (const m of text.matchAll(/fontSize:\s*([0-9.]+)/g)) {
        if (Number(m[1]) < 9) bad.push(`${file}: fontSize: ${m[1]}`);
      }
      for (const m of text.matchAll(/fontSize=\{([0-9.]+)\}/g)) {
        if (Number(m[1]) < 9) bad.push(`${file}: fontSize={${m[1]}}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
