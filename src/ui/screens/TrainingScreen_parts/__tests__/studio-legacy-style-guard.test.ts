/**
 * studio-legacy-style-guard.test.ts — статический guard дизайн-правила
 * «без градиентов, без glass (backdrop-filter), без glow» для legacy-виджетов,
 * достижимых из новых студий (TrainingScreen_parts).
 *
 * Проверяет исходники (комментарии вырезаются с сохранением номеров строк) на:
 *  - /gradient\(/i (linear-gradient / radial-gradient / conic-gradient);
 *  - /backdrop-filter|backdropFilter/i.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(process.cwd(), 'src/ui/screens/TrainingScreen_parts');

const EXPLICIT_FILES = [
  'PeriodizationDesignerTab.tsx',
  'TaperPlannerTab.tsx',
  'TrainingMixTab.tsx',
  'MixPresetsCard.tsx',
  'diary-tokens.ts',
  'BBFeedbackCard.tsx',
  'CompetitionPlansView.tsx',
  'library-zone.css',
  'CalcQualityTab.tsx',
  'quality-hub-parts.tsx',
  'ExerciseLabShared.tsx',
  'ExerciseLabPrescription.tsx',
  'ExerciseLabTechnique.tsx',
  'ExerciseLabCompare.tsx',
  'ExerciseLabProSubstitute.tsx',
  'TonnageCalcTab.tsx',
  'OneRmCalcTab.tsx',
  'VBTCalcTab.tsx',
  'PlNormsCalcTab.tsx',
  'StrengthAnalyticsCard.tsx',
  'RelStrengthTab.tsx',
  'JointJsiCalculatorCard.tsx',
  'ExerciseLabMerged.tsx',
  'TempoTab.tsx',
  'VolumeOptimizerTab.tsx',
  'volume-optimizer-parts.tsx',
  'PlateCalcTab.tsx',
  'PeriodizationPopups.tsx',
  'PeriodizationTaperSection.tsx',
  'TrainingStudio.css',
  'TrainingIntelligenceDashboard.tsx',
  'StudioKit.tsx',
  'DiagnosticStudio.css',
  'DiagnosticStudioStages.css',
];

const studioFiles = readdirSync(DIR).filter((f) => /^Studio.*\.(css|tsx)$/.test(f));
const FILES = Array.from(new Set([...EXPLICIT_FILES, ...studioFiles])).sort();

const RULES: Array<{ name: string; re: RegExp }> = [
  { name: 'gradient', re: /gradient\(/i },
  { name: 'backdrop-filter', re: /backdrop-filter|backdropFilter/i },
];

type Violation = { file: string; line: number; rule: string; text: string };

/** Вырезает комментарии, сохраняя переводы строк (номера строк не сдвигаются). */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[ \t])\/\/[^\n]*/gm, (m, p1: string) => p1 + ' '.repeat(m.length - p1.length));
}

function scan(file: string): Violation[] {
  const raw = readFileSync(resolve(DIR, file), 'utf8');
  const rawLines = raw.split(/\r?\n/);
  const lines = stripComments(raw).split(/\r?\n/);
  const out: Violation[] = [];
  lines.forEach((line, i) => {
    for (const rule of RULES) {
      if (rule.re.test(line)) {
        out.push({
          file,
          line: i + 1,
          rule: rule.name,
          text: (rawLines[i] || '').trim().slice(0, 160),
        });
      }
    }
  });
  return out;
}

const violations = (rule: string) =>
  FILES.flatMap(scan)
    .filter((v) => v.rule === rule)
    .map((v) => `${v.file}:${v.line}: ${v.text}`);

describe('studio legacy style guard: без gradient и backdrop (glass)', () => {
  it('все явно перечисленные legacy-файлы существуют', () => {
    for (const file of EXPLICIT_FILES) {
      expect(existsSync(resolve(DIR, file)), file).toBe(true);
    }
  });

  it('нет gradient(...) ни в одном legacy-файле', () => {
    expect(violations('gradient')).toEqual([]);
  });

  it('нет backdrop-filter/backdropFilter ни в одном legacy-файле', () => {
    expect(violations('backdrop-filter')).toEqual([]);
  });
});
