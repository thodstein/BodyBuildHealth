/**
 * combat-pro7-print-coverage.test.ts — PRO-7: данные PRO-6 (сводка ударной
 * нагрузки, режим «меньше ударной нагрузки», раскладка КБЖУ) раньше жили
 * только на экране. Печать и XLSX-фолбэк обязаны их нести — либо не печатать
 * ничего, если данных нет.
 */
import { describe, it, expect } from 'vitest';
import * as XLSXNS from 'xlsx';
import { buildCombatPlan } from '../combat-builder.engine';
import { buildCombatPrintHtml } from '../combat-print.engine';
import { buildCombatXlsxHtml, buildCombatXlsxBuffer } from '../combat-xlsx.engine';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

const mkPlan = (over: Record<string, any> = {}) =>
  buildCombatPlan({
    discipline: 'mma',
    goal: 'camp',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    fightStyle: 'striker',
    bodyweight: 80,
    ...over,
  } as any);

const SPARRING_2 = { hardSparSessions: 2, techSparSessions: 0, wrestlingSessions: 0 };

describe('PRO-7 печать: ударная нагрузка и режим', () => {
  it('lowImpactMode: режим напечатан, jumpSets = 0, hard spar из входа', () => {
    const plan = mkPlan({ lowImpactMode: true, sparringLoad: SPARRING_2 });
    expect(plan.impactLoad).toBeTruthy();
    expect(plan.impactLoad!.jumpSets).toBe(0);

    const html = buildCombatPrintHtml(plan);
    expect(html).toContain('Ударная нагрузка');
    expect(html).toContain('ударных');
    expect(html).toContain('hard spar 2/нед');
    expect(html).toContain('меньше ударной нагрузки');

    // XLSX-фолбэк несёт те же факты
    const xls = buildCombatXlsxHtml(plan);
    expect(xls).toContain('Ударная нагрузка');
    expect(xls).toContain('ударных');
    expect(xls).toContain('hard spar 2/нед');
    expect(xls).toContain('меньше ударной нагрузки');
  });

  it('без флага: строки режима нет, но сводка ударной нагрузки есть', () => {
    const plan = mkPlan({ sparringLoad: SPARRING_2 });
    expect((plan.inputSnapshot as any).lowImpactMode).toBeUndefined();
    expect(plan.impactLoad).toBeTruthy();

    const html = buildCombatPrintHtml(plan);
    expect(html).toContain('Ударная нагрузка');
    expect(html).not.toContain('меньше ударной нагрузки');
    expect(html).not.toContain('Режим: меньше ударной нагрузки');

    const xls = buildCombatXlsxHtml(plan);
    expect(xls).toContain('Ударная нагрузка');
    expect(xls).not.toContain('меньше ударной нагрузки');
  });
});

describe('PRO-7 печать/XLSX: раскладка КБЖУ недели 1', () => {
  it('план с весогонкой: таблица раскладки в печати и в XLSX, без мусора', () => {
    const plan = mkPlan({ goal: 'weight_cut', weightCutKg: 4, bodyweight: 80 });
    expect((plan.inputSnapshot as any).weightCutProtocol).toBeTruthy();

    const html = buildCombatPrintHtml(plan);
    expect(html).toContain('Раскладка КБЖУ');
    expect(html).toContain('Завтрак');
    expect(html).toContain('не меню продуктов');

    const xls = buildCombatXlsxHtml(plan);
    expect(xls).toContain('Раскладка КБЖУ');
    expect(xls).toContain('Завтрак');

    for (const out of [html, xls]) {
      expect(out).not.toContain('undefined');
      expect(out).not.toContain('NaN');
      expect(out).not.toContain('[object Object]');
    }
  });

  it('план без сгонки: блока раскладки нет ни в печати, ни в XLSX', () => {
    const plan = mkPlan();
    expect((plan.inputSnapshot as any).weightCutProtocol).toBeFalsy();
    expect(buildCombatPrintHtml(plan)).not.toContain('Раскладка КБЖУ');
    expect(buildCombatXlsxHtml(plan)).not.toContain('Раскладка КБЖУ');
  });
});

describe('PRO-7 бинарный XLSX: сводки в листе «Мета»', () => {
  const metaRows = (buf: Uint8Array): any[][] => {
    const wb = XLSX.read(buf, { type: 'array' });
    return XLSX.utils.sheet_to_json(wb.Sheets['Мета'], { header: 1 }) as any[][];
  };

  it('буфер не бросает, impact/режим/приёмы — в реальном файле, длина растёт', () => {
    const plan = mkPlan({ goal: 'weight_cut', weightCutKg: 4, lowImpactMode: true, sparringLoad: SPARRING_2 });
    const buf = buildCombatXlsxBuffer(plan);
    expect(buf.length).toBeGreaterThan(1000);

    const rows = metaRows(buf);
    expect(rows.some((r) => r[0] === 'Ударная нагрузка' && String(r[1]).includes('hard spar 2/нед'))).toBe(true);
    expect(rows.some((r) => r[0] === 'Режим' && r[1] === 'меньше ударной нагрузки')).toBe(true);
    const breakfast = rows.find((r) => r[0] === 'Завтрак (08:00)');
    expect(breakfast).toBeTruthy();
    expect(String(breakfast![1])).toMatch(/^\d+ ккал · Б \d+ · Ж \d+ · У \d+$/);

    // тот же план без сводок: строк меньше и буфер короче
    const stripped = {
      ...plan,
      impactLoad: null,
      inputSnapshot: { ...(plan.inputSnapshot as any), weightCutProtocol: null, lowImpactMode: undefined },
    } as any;
    const bareBuf = buildCombatXlsxBuffer(stripped);
    expect(buf.length).toBeGreaterThan(bareBuf.length);
    expect(rows.length).toBeGreaterThan(metaRows(bareBuf).length);
    const bareRows = metaRows(bareBuf);
    expect(bareRows.some((r) => r[0] === 'Ударная нагрузка')).toBe(false);
    expect(bareRows.some((r) => r[0] === 'Режим')).toBe(false);
    expect(bareRows.some((r) => String(r[0]).startsWith('Завтрак'))).toBe(false);
  });
});
