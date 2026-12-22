import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../../../..');
const TRAIN = readFileSync(resolve(ROOT, 'src/ui/screens/TrainingScreen.tsx'), 'utf8');
const CTOR = readFileSync(resolve(ROOT, 'src/ui/screens/strength-sport/StrengthSportConstructor.tsx'), 'utf8');
// Кнопки диагностики на шаге «Качество» вынесены в StrengthSportQualityStep.tsx.
const QUALITY = readFileSync(resolve(ROOT, 'src/ui/screens/strength-sport/StrengthSportQualityStep.tsx'), 'utf8');

describe('Волна 5: deep-links конструктора ТА/стронга в профильные хабы', () => {
  it('TrainingScreen обрабатывает training-open-tab для wl/strongman хаба и Exercise Lab', () => {
    expect(TRAIN).toContain("t === 'wl_diagnostics_hub' || t === 'wl_diagnostics'");
    expect(TRAIN).toContain("goTab('wl_diagnostics_hub' as TrainingTab)");
    expect(TRAIN).toContain("t === 'strongman_diagnostics_hub'");
    expect(TRAIN).toContain("goTab('strongman_diagnostics_hub' as TrainingTab)");
    expect(TRAIN).toContain("t === 'exercise_lab'");
    expect(TRAIN).toContain("goTab('exercise_lab' as TrainingTab)");
    expect(TRAIN).toContain('BB_DIAG_DEEP_LINKS');
  });

  it('конструктор отправляет события только из белого списка табов', () => {
    for (const id of ['wl_diagnostics_hub', 'strongman_diagnostics_hub', 'strength_analysis', 'exercise_lab']) {
      expect(QUALITY, `quality: ${id}`).toContain(`'${id}'`);
    }
    expect(QUALITY).toContain('openTrainingTab(');
    expect(CTOR).toContain('openTrainingTab={openTrainingTab}');
    expect(CTOR).toContain("new CustomEvent('training-open-tab'");
    // Никаких прямых переходов/попапов в обход навигации
    expect(CTOR + '\n' + QUALITY).not.toMatch(/window\.open\s*\(/);
  });
});
