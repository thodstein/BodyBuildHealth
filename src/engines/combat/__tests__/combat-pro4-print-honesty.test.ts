/**
 * combat-pro4-print-honesty.test.ts — PRO-4: печать fight-week реально несёт
 * регидратацию из движка, а экспортные кнопки больше не врут об успехе.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildCombatPrintHtml, buildFightWeekTemplateHtml, downloadCombatCsv } from '../combat-print.engine';
import { downloadCombatXlsx } from '../combat-xlsx.engine';
import { weightCutPostWeighInPlan } from '../combat-weight-cut.engine';

const mkPlan = () =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline: 'mma',
      goal: 'weight_cut',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      fightDate: '2026-09-12',
      startDate: '2026-08-01',
      weightCutKg: 4,
      bodyweight: 80,
    } as any),
  );

describe('PRO-4 печать: регидратация из weightCutPostWeighInPlan', () => {
  it('план с весогонкой печатает строку регидратации и не содержит мусора', () => {
    const plan = mkPlan();
    const proto = (plan.inputSnapshot as any).weightCutProtocol;
    expect(proto).toBeTruthy();
    const stages = weightCutPostWeighInPlan(proto.targetLossKg, proto, (plan.inputSnapshot as any).bodyweight);
    expect(stages).toHaveLength(3);

    const html = buildCombatPrintHtml(plan);
    expect(html).toContain('Регидратация:');
    // 4кг × 125–150% = 5.0–6.0л — фактический диапазон движка, а не литерал печати
    expect(html).toContain(stages[2].fluids);
    expect(html).toContain('5.0-6.0');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('[object Object]');
  });

  it('2-аргументный вызов по-прежнему валиден и не бросает', () => {
    expect(() => buildFightWeekTemplateHtml('2026-09-12', 'day_before_24h')).not.toThrow();
    const html = buildFightWeekTemplateHtml('2026-09-12', 'day_before_24h');
    expect(html).toContain('🏁 Fight week');
    expect(html).not.toContain('undefined');
    expect(buildFightWeekTemplateHtml(null, null)).toBe('');
  });

  it('третий аргумент включает таблицу регидратации', () => {
    const html = buildFightWeekTemplateHtml('2026-09-12', 'day_before_24h', { lossKg: 4, bodyweightKg: 80 });
    expect(html).toContain('Регидратация:');
    expect(html).toContain('5.0-6.0');
  });
});

describe('PRO-4 экспорт: boolean вместо молчаливого void', () => {
  it('CSV и XLS возвращают boolean; при сбое создания файла — false', async () => {
    const plan = mkPlan();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      // успех: файл «создан» (клик по <a> заглушён, чтобы jsdom не ругался на navigation)
      expect(await downloadCombatCsv(plan)).toBe(true);
      expect(await downloadCombatXlsx(plan)).toBe(true);
    } finally {
      clickSpy.mockRestore();
    }

    const spy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('no blob');
    });
    try {
      expect(await downloadCombatCsv(plan)).toBe(false);
      expect(await downloadCombatXlsx(plan)).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('PRO-4 CombatPlanView: честные поверхности (source-guard)', () => {
  const src = readFileSync('src/ui/screens/combat/CombatPlanView.tsx', 'utf8');

  it('фальшивый мост в питание удалён, копирование идёт через APK-слой', () => {
    expect(src).not.toContain('he_combat_meal_preview');
    // PRO-5: clipboard заменён на copyOrShareText + shareOutcomeLabel (WebView-совместимо)
    expect(src).toContain('copyOrShareText(');
    expect(src).toContain('shareOutcomeLabel(');
    expect(src).not.toContain('navigator.clipboard');
  });

  it('карточки читают показанный план, а не живой', () => {
    const shown = src.match(/plan=\{shown\}/g) || [];
    expect(shown.length).toBeGreaterThanOrEqual(2);
  });

  it('тосты экспорта зависят от результата download-функций (async)', () => {
    expect(src).toMatch(/const ok = await downloadCombatCsv\(shown\)/);
    expect(src).toMatch(/const ok = await downloadCombatXlsx\(shown\)/);
    expect(src).toContain('Не удалось');
  });
});
