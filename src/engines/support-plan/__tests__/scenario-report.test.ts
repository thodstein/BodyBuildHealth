/**
 * scenario-report.test.ts — H6: экспорт Δ сценариев «Врачу» (текст) и PDF (HTML).
 */
import { describe, expect, it } from 'vitest';
import { compareSupportScenarios, type SupportScenarioSummary } from '../scenarios';
import {
  buildScenarioDiffCopyText,
  buildScenarioDiffDoctorText,
  buildScenarioDiffLines,
  buildScenarioDiffPrintHtml,
  SCENARIO_DIFF_DISCLAIMER,
} from '../scenario-report';

const base: SupportScenarioSummary = {
  phase: 'course',
  courseWeek: 12,
  weight: 80,
  age: 30,
  sex: 'male',
  riskBefore: 50,
  riskAfter: 40,
  riskStatus: 'ok',
  items: [
    { id: 'a', name: 'A', dose: '100 мг' },
    { id: 'b', name: 'B', dose: '200 мг' },
  ],
  labDate: null,
  protocolWarningsCount: 0,
};

const next: SupportScenarioSummary = {
  ...base,
  phase: 'pct',
  weight: 93,
  riskBefore: 44,
  riskAfter: 30,
  riskStatus: 'partial',
  items: [
    { id: 'a', name: 'A', dose: '200 мг' },
    { id: 'c', name: 'C', dose: '50 мг' },
  ],
};

const diff = compareSupportScenarios(base, next);

describe('scenario-report', () => {
  it('строки Δ содержат риск, статус, фазу, вес, состав и дозы', () => {
    const lines = buildScenarioDiffLines(diff).join('\n');
    expect(lines).toContain('Риск до поддержки: 50% → 44% (-6 п.п.)');
    expect(lines).toContain('Риск после поддержки: 40% → 30% (-10 п.п.)');
    expect(lines).toContain('Статус риска');
    expect(lines).toContain('Фаза: Курс → ПКТ');
    expect(lines).toContain('Вес: 80 → 93 кг');
    expect(lines).toContain('Добавлено (1): C (50 мг)');
    expect(lines).toContain('Убрано (1): B (200 мг)');
    expect(lines).toContain('Дозы: A 100 мг → 200 мг');
  });

  it('текст «Врачу» — шапка отчёта + Δ + оговорка', () => {
    const text = buildScenarioDiffDoctorText({
      baseName: 'Курс',
      nextName: 'ПКТ',
      diff,
      generatedAt: new Date('2026-12-21T10:00:00'),
    });
    expect(text.startsWith('ОТЧЁТ ДЛЯ ВРАЧА — СРАВНЕНИЕ СЦЕНАРИЕВ РАСЧЁТА ПОДДЕРЖКИ')).toBe(true);
    expect(text).toContain('Δ «Курс» → «ПКТ»');
    expect(text).toContain('Вес: 80 → 93 кг');
    expect(text).toContain('не медицинская рекомендация');
  });

  it('текст копирования Δ сохраняет прежний контракт H6', () => {
    const text = buildScenarioDiffCopyText({ baseName: 'Сценарий A', nextName: 'Сценарий B', diff });
    expect(text).toContain('Δ «Сценарий A» → «Сценарий B»');
    expect(text).toContain('не медицинская рекомендация');
  });

  it('PDF HTML экранирует пользовательские имена и содержит строки Δ + дисклеймер', () => {
    const html = buildScenarioDiffPrintHtml({
      baseName: '<script>alert(1)</script>',
      nextName: 'B & "C"',
      diff,
      generatedAt: new Date('2026-12-21T10:00:00'),
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('B &amp; &quot;C&quot;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('Риск после поддержки: 40% → 30%');
    expect(html).toContain(SCENARIO_DIFF_DISCLAIMER);
  });

  it('ошибка пересчёта попадает в оба экспорта', () => {
    const input = { baseName: 'A', nextName: 'B', error: 'Сломанный снимок' };
    expect(buildScenarioDiffDoctorText(input)).toContain('Сломанный снимок');
    expect(buildScenarioDiffPrintHtml(input)).toContain('Сломанный снимок');
  });
});
