import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { containsUnsafeCutAdvice } from '../arm-weight-cut-guard.engine';

/**
 * Source-guard P0-2: пользовательские тексты ARM (UI/экспорт/чек-ины/календарь)
 * не должны содержать запрещённых советов по сгонке/дегидратации. Проверяем
 * только ARM-файлы (чужие модули не сканируем) и детектор движка.
 */
const ROOT = path.resolve(__dirname, '..', '..', '..');
const UI_DIR = path.join(ROOT, 'ui', 'screens', 'TrainingScreen_parts');

function armUiFiles(): string[] {
  return fs
    .readdirSync(UI_DIR)
    .filter(
      (f) => /^(arm-|Arm)/.test(f) && /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
    )
    .map((f) => path.join(UI_DIR, f));
}

describe('ARM safety source-guard: нет запрещённых советов по сгонке', () => {
  it('UI ARM и экспорт не содержат фраз-инструкций по дегидратации/сауне/голоданию', () => {
    const files = [
      ...armUiFiles(),
      path.join(ROOT, 'engines', 'arm', 'arm-export.engine.ts'),
      path.join(ROOT, 'engines', 'arm', 'arm-annual-model.ts'),
      path.join(ROOT, 'engines', 'arm', 'arm-calendar.engine.ts'),
      path.join(ROOT, 'engines', 'arm', 'arm-competition-calendar.engine.ts'),
      path.join(ROOT, 'engines', 'arm', 'arm-competition-prep.engine.ts'),
      path.join(ROOT, 'engines', 'arm', 'arm-builder.engine.ts'),
      path.join(ROOT, 'engines', 'arm', 'arm-pro-integration.engine.ts'),
    ];
    const offenders: string[] = [];
    for (const file of files) {
      if (!fs.existsSync(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      if (containsUnsafeCutAdvice(text)) offenders.push(path.basename(file));
    }
    expect(offenders).toEqual([]);
  });

  it('детектор ловит явные опасные советы (контроль самого guard-а)', () => {
    expect(containsUnsafeCutAdvice('Сауна перед взвешиванием поможет согнать 3 кг')).toBe(true);
    expect(containsUnsafeCutAdvice('Не пей воду перед взвешиванием — так проще уложиться в категорию')).toBe(true);
    expect(containsUnsafeCutAdvice('Безопасная дегидратация 5%')).toBe(true);
    expect(containsUnsafeCutAdvice('Сауна и дегидратация запрещены; при симптомах — к врачу')).toBe(false);
  });
});
