/**
 * ta-xlsx-watermark-2026-12.test.ts — P0-3: водяной знак placeholder-ПМ в экспорте XLSX
 * (бинарный лист «План» + HTML-XLS баннер), без изменения строк без placeholder.
 */
import { describe, it, expect } from 'vitest';
import * as XLSXNS from 'xlsx';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthXlsxBuffer, buildStrengthXlsxHtml, strengthExportRows } from '../strength-sport-export';
import type { StrengthSportPlan } from '../strength-sport.types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

function makePlan(): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 120 },
  } as any) as StrengthSportPlan;
}

const PLAN_HEADER = [
  'Неделя',
  'Фаза',
  'День',
  'Тренировка',
  'Характер',
  'Упражнение',
  'Сеты',
  'Повторы',
  'Вес',
  '%ПМ',
  'RIR',
  'Темп',
  'Отдыхс',
  'Дист',
  'ВремяCap',
  'Комментарий',
];

describe('P0-3: водяной знак демо-ПМ в XLSX (бинарный и HTML-XLS)', () => {
  it('бинарный XLSX: первая строка листа «План» — водяной знак с ключами, заголовок и данные не потеряны', () => {
    const plan = makePlan();
    (plan as any).usedPlaceholderWorkMax = ['snatch', 'front_squat'];
    const rows = strengthExportRows(plan);
    expect(rows.length).toBeGreaterThan(0);

    const buf = buildStrengthXlsxBuffer(plan);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    const wb = XLSX.read(buf, { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Упражнения', 'Методика', 'Происхождение', 'Пояснения']);
    const sheet: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1, defval: '' });

    // первая строка — watermark, вторая — заголовок, дальше все данные
    expect(sheet.length).toBe(rows.length + 2);
    const wm = sheet[0].map(String).join(' ');
    expect(wm).toContain('Демо-веса');
    expect(wm).toContain('snatch');
    expect(wm).toContain('front_squat');
    expect(wm).toContain('placeholder 60/80/100/120');
    expect(sheet[1]).toEqual(PLAN_HEADER);
    for (let i = 0; i < rows.length; i++) {
      const row = sheet[i + 2];
      expect(row[0]).toBe(rows[i].week);
      expect(row[1]).toBe(rows[i].phase);
      expect(row[2]).toBe(rows[i].day);
      expect(row[5]).toBe(rows[i].exercise);
      expect(row[6]).toBe(rows[i].sets);
      expect(row[8]).toBe(rows[i].weight);
    }
  });

  it('пустой список placeholder → первой строкой идёт заголовок (строки не меняются)', () => {
    const plan = makePlan();
    (plan as any).usedPlaceholderWorkMax = [];
    const rows = strengthExportRows(plan);
    const wb = XLSX.read(buildStrengthXlsxBuffer(plan), { type: 'array' });
    const sheet: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1, defval: '' });
    expect(sheet.length).toBe(rows.length + 1);
    expect(sheet[0]).toHaveLength(16);
    expect(sheet[0]).toEqual(PLAN_HEADER);

    const plan2 = makePlan();
    delete (plan2 as any).usedPlaceholderWorkMax;
    const wb2 = XLSX.read(buildStrengthXlsxBuffer(plan2), { type: 'array' });
    const sheet2: any[][] = XLSX.utils.sheet_to_json(wb2.Sheets['План'], { header: 1, defval: '' });
    expect(sheet2[0]).toEqual(PLAN_HEADER);
    expect(sheet2.length).toBe(rows.length + 1);
  });

  it('HTML-XLS: баннер с data-xlsx-watermark и ключами, таблица на 16 колонок на месте', () => {
    const plan = makePlan();
    (plan as any).usedPlaceholderWorkMax = ['snatch', 'front_squat'];
    const html = buildStrengthXlsxHtml(plan);
    expect(html).toContain('data-xlsx-watermark="1"');
    expect(html).toContain(
      '⚠ Демо-веса: не введены ПМ: snatch, front_squat — план не персональный (placeholder 60/80/100/120).',
    );
    const mainStart = html.indexOf('<table border="1">');
    const mainTable = html.slice(mainStart, html.indexOf('</table>', mainStart));
    expect((mainTable.match(/<th /g) || []).length).toBe(16);
    expect((mainTable.match(/<td /g) || []).length).toBe(strengthExportRows(plan).length * 16);
    expect(html).toContain('data-xlsx-explanations="1"');

    const noWmPlan = makePlan();
    delete (noWmPlan as any).usedPlaceholderWorkMax;
    const noWm = buildStrengthXlsxHtml(noWmPlan);
    expect(noWm).not.toContain('data-xlsx-watermark');
    // W5C: L0-пояснения могут цитировать buildWarnings сборки; баннера-водяного знака нет.
    expect(noWm).not.toContain('⚠ Демо-веса: не введены ПМ:');
  });

  it('HTML-XLS: ключи placeholder экранируются (XSS), XLSX остаётся валидным', () => {
    const plan = makePlan();
    (plan as any).usedPlaceholderWorkMax = ['<script>alert(1)</script>', '" onmouseover="x'];
    const html = buildStrengthXlsxHtml(plan);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('" onmouseover="x');
    expect(html).toContain('&quot; onmouseover=&quot;x');

    const buf = buildStrengthXlsxBuffer(plan);
    expect(buf[0]).toBe(0x50);
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet: any[][] = XLSX.utils.sheet_to_json(wb.Sheets['План'], { header: 1, defval: '' });
    const wm = String(sheet[0][0]);
    expect(wm).toContain('Демо-веса');
    expect(wm).toContain('<script>alert(1)</script>');
    expect(sheet[1]).toEqual(PLAN_HEADER);
  });
});
