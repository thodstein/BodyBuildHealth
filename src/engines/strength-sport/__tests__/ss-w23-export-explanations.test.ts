/**
 * ss-w23-export-explanations.test.ts — W5C (E2 / §3.5): пояснения L0–L3 и provenance
 * в экспорте ТА/стронга: печать (data-print="explanations"), лист/таблица XLSX
 * «Пояснения», дайджест/Telegram/share-hash; CSV остаётся 16 колонок.
 */
import { describe, it, expect } from 'vitest';
import * as XLSXNS from 'xlsx';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { formatPlanSourceText } from '../strength-sport-plan-source.engine';
import {
  buildStrengthCsv,
  buildStrengthDigestWithHash,
  buildStrengthPrintHtml,
  buildStrengthShareHash,
  buildStrengthTelegramUrl,
  buildStrengthXlsxBuffer,
  buildStrengthXlsxHtml,
  shareStrengthDigest,
} from '../strength-sport-export';
import type { StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';

const XLSX: any = (XLSXNS as any).default || XLSXNS;
const DOSE_RE = /\d+(?:[.,]\d+)?\s*(?:мг|mg|мкг|mcg|мЕ|IU|МЕ)\b/i;

function makeInput(over: Record<string, unknown> = {}): StrengthSportInput {
  return {
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 120 },
    ...over,
  } as StrengthSportInput;
}

function makePlan(over: Record<string, unknown> = {}): StrengthSportPlan {
  return buildStrengthSportPlan(makeInput(over)) as StrengthSportPlan;
}

function clonePlan(plan: StrengthSportPlan): StrengthSportPlan {
  return JSON.parse(JSON.stringify(plan)) as StrengthSportPlan;
}

function explanationsSection(html: string): string {
  const m = html.match(/<section data-print="explanations"[\s\S]*?<\/section>/);
  return m ? m[0] : '';
}

function explanationRows(plan: StrengthSportPlan): any[][] {
  const wb = XLSX.read(buildStrengthXlsxBuffer(plan), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets['Пояснения'], { header: 1, defval: '' });
}

function provenanceRows(plan: StrengthSportPlan): any[][] {
  const wb = XLSX.read(buildStrengthXlsxBuffer(plan), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets['Происхождение'], { header: 1, defval: '' });
}

function uniqueExerciseIds(plan: StrengthSportPlan): string[] {
  const seen = new Set<string>();
  for (const wk of plan.weeksData || []) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        const id = String(ex?.id || '').trim();
        if (id) seen.add(id);
      }
    }
  }
  return [...seen];
}

describe('W5C печать: секция «Пояснения и источники» (L0–L3)', () => {
  it('печать содержит data-print="explanations", L0 (mrvMult = 1.00 / дозы не назначаются), источник и уровень', () => {
    const plan = makePlan();
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('data-print="explanations"');
    const sec = explanationsSection(html);
    expect(sec.length).toBeGreaterThan(0);
    expect(sec).toContain('Пояснения и источники');
    expect(sec).toContain('data-explain-level="plan"');
    expect(sec).toContain('mrvMult = 1.00');
    expect(sec).toContain('дозы не назначаются');
    expect(sec).toContain('Источник:');
    expect(sec).toMatch(/экспертное\/правила|эвристика|нет данных/);
    expect(sec).toContain('уровень доказательности:');
    // L0: 2–3 details, не весь список
    expect(sec).toContain('• Факт:');
    // уровни L1/L2/L3 присутствуют
    expect(sec).toContain('data-explain-level="week"');
    expect(sec).toContain('data-explain-level="day"');
    expect(sec).toContain('data-explain-level="exercise"');
    // честные пробелы/ограничения
    expect(sec).toContain('Пробелы/ограничения:');
    // дозы мг/IU не выводятся
    expect(sec).not.toMatch(DOSE_RE);
    expect(sec).not.toContain('pedDoses');
    // существующие секции печати не сломаны
    expect(html).toContain('data-print="evidence"');
    expect(html).toContain('Методика тренинга');
    expect(html).toContain('Что / зачем / почему: упражнения плана');
    expect(html).toContain('data-print="provenance"');
  });

  it('L3 печати дедуплицирует упражнения по уникальному exerciseId (без повторов по неделям/дням)', () => {
    const plan = makePlan({ weeks: 3, daysPerWeek: 2 });
    const sec = explanationsSection(buildStrengthPrintHtml(plan));
    const ids = [...sec.matchAll(/data-explain-level="exercise" data-explain-id="([^"]+)"/g)].map((m) => m[1]);
    const unique = uniqueExerciseIds(plan);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBe(unique.length);
    expect(new Set(ids).size).toBe(ids.length);
    // всего вхождений упражнений в плане больше, чем уникальных id (3 нед × 2 дня)
    const totalOccurrences = plan.weeksData.reduce(
      (acc, w) => acc + w.sessions.reduce((sacc, s) => sacc + s.exercises.length, 0),
      0,
    );
    expect(totalOccurrences).toBeGreaterThan(unique.length);
  });

  it('печать: provenance + «Режим мастера» при workMode; legacy-план — legacy-подпись и секция пояснений остаётся', () => {
    const plan = makePlan({ workMode: 'pro' });
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain(formatPlanSourceText(plan.source));
    expect(html).toContain('Режим мастера:</b> Про');
    expect(html).toContain('data-print="explanations"');

    const legacy = clonePlan(plan);
    delete legacy.source;
    delete (legacy.inputSnapshot as any).workMode;
    const legacyHtml = buildStrengthPrintHtml(legacy);
    expect(legacyHtml).toContain('Происхождение не записано (старый план)');
    expect(legacyHtml).not.toContain('Режим мастера');
    expect(legacyHtml).toContain('data-print="explanations"');
    expect(explanationsSection(legacyHtml)).toContain('data-explain-level="plan"');
  });

  it('XSS: пользовательские имена/тексты в пояснениях печати экранируются', () => {
    const plan = clonePlan(makePlan());
    plan.weeksData[0].sessions[0].exercises[0].name = '<script>alert(1)</script>';
    plan.rationale = ['<img src=x onerror=alert(1)>'];
    const html = buildStrengthPrintHtml(plan);
    const sec = explanationsSection(html);
    expect(sec).not.toContain('<script>alert(1)</script>');
    expect(sec).not.toContain('<img src=x onerror=alert(1)>');
    expect(sec).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('W5C XLSX/HTML-XLS: лист и таблица «Пояснения»', () => {
  it('бинарный XLSX: 5-й лист «Пояснения» — 6 колонок, L0–L3, ≤150 строк, уровень доказательности', () => {
    const plan = makePlan();
    const buf = buildStrengthXlsxBuffer(plan);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
    const wb = XLSX.read(buf, { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Упражнения', 'Методика', 'Происхождение', 'Пояснения']);
    const rows = explanationRows(plan);
    expect(rows[0]).toEqual(['Уровень', 'Название', 'Кратко', 'Детали', 'Источник', 'Уровень доказательности']);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.length).toBeLessThanOrEqual(151);
    for (const row of rows) expect(row).toHaveLength(6);
    const levels = rows.slice(1).map((r) => String(r[0]));
    expect(levels[0]).toBe('L0 · план');
    expect(levels).toContain('L1 · неделя');
    expect(levels).toContain('L2 · день');
    expect(levels).toContain('L3 · упражнение');
    expect(levels.filter((l) => l === 'L3 · упражнение').length).toBe(uniqueExerciseIds(plan).length);
    const l0 = rows[1].join('\n');
    expect(l0).toContain('mrvMult = 1.00');
    expect(l0).toContain('дозы не назначаются');
    expect(String(rows[1][4])).toContain('strength-sport-builder.engine.ts');
    expect(String(rows[1][5])).toContain('экспертное/правила');
    // в листе нет сырых доз
    expect(rows.map((r) => r.join(' ')).join('\n')).not.toMatch(DOSE_RE);
  });

  it('XLSX/HTML-XLS: формульная защита и XSS в ячейках «Пояснения»', () => {
    const plan = clonePlan(makePlan());
    plan.weeksData[0].sessions[0].exercises[0].name = "=cmd|' /C calc'!A0";
    const rows = explanationRows(plan);
    const evilRow = rows.find((r) => r[0] === 'L3 · упражнение' && String(r[1]).includes('cmd'));
    expect(evilRow).toBeTruthy();
    expect(String(evilRow![1]).startsWith("'=")).toBe(true);
    expect(String(evilRow![1]).startsWith('=')).toBe(false);
    for (const row of rows) {
      for (const cell of row) {
        if (typeof cell === 'string') expect(cell.startsWith('=')).toBe(false);
      }
    }

    const xlsHtml = buildStrengthXlsxHtml(plan);
    expect(xlsHtml).toContain('data-xlsx-explanations="1"');
    const tableStart = xlsHtml.indexOf('data-xlsx-explanations="1"');
    const tableEnd = xlsHtml.indexOf('</table>', tableStart);
    const explHtml = xlsHtml.slice(tableStart, tableEnd);
    for (const h of ['Уровень', 'Название', 'Кратко', 'Детали', 'Источник', 'Уровень доказательности']) {
      expect(explHtml).toContain(h);
    }
    expect(explHtml).toContain("'=cmd");
    expect(explHtml).not.toMatch(/<td[^>]*>\s*=cmd/);
    expect(explHtml).toContain('L0 · план');
    expect(explHtml).toContain('mrvMult = 1.00');
    // XSS в имени упражнения не пробивается и в HTML-XLS
    const evil2 = clonePlan(makePlan());
    evil2.weeksData[0].sessions[0].exercises[0].name = '<script>alert(1)</script>';
    const html2 = buildStrengthXlsxHtml(evil2);
    expect(html2).not.toContain('<script>alert(1)</script>');
    expect(html2).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('HTML-XLS: основная таблица остаётся 16 колонок, таблица пояснений additive', () => {
    const plan = makePlan();
    const html = buildStrengthXlsxHtml(plan);
    const mainStart = html.indexOf('<table border="1">');
    expect(mainStart).toBeGreaterThan(-1);
    const mainEnd = html.indexOf('</table>', mainStart);
    const mainTable = html.slice(mainStart, mainEnd);
    expect((mainTable.match(/<th /g) || []).length).toBe(16);
    expect((html.match(/data-xlsx-explanations="1"/g) || []).length).toBe(1);
  });
});

describe('W5C дайджест/Telegram/CSV', () => {
  it('shareStrengthDigest = база + provenance (+ режим мастера), совпадает с buildStrengthDigestWithHash/Telegram', () => {
    const plan = makePlan({ workMode: 'quick' });
    const digest = shareStrengthDigest(plan);
    expect(digest).toContain('Стронг+ТА');
    expect(digest).toContain(formatPlanSourceText(plan.source));
    expect(digest).toContain('Режим мастера: Быстрый');

    const withHash = buildStrengthDigestWithHash(plan);
    expect(withHash.startsWith(digest)).toBe(true);
    expect(withHash).toContain('#strength-');
    const decodedUrl = decodeURIComponent(buildStrengthTelegramUrl(plan));
    expect(decodedUrl).toContain(digest);

    // legacy → честная подпись, режима мастера нет
    const legacy = clonePlan(plan);
    delete legacy.source;
    delete (legacy.inputSnapshot as any).workMode;
    const legacyDigest = shareStrengthDigest(legacy);
    expect(legacyDigest).toContain('Происхождение не записано (старый план)');
    expect(legacyDigest).not.toContain('Режим мастера');

    // share-hash не зависит от source/workMode (база дайджеста прежняя)
    expect(buildStrengthShareHash(legacy)).toBe(buildStrengthShareHash(plan));
  });

  it('CSV не тронут: ровно 16 колонок, без пояснений/provenance', () => {
    const plan = makePlan({ workMode: 'pro' });
    const csv = buildStrengthCsv(plan);
    expect(csv.split('\n')[0].split(';').length).toBe(16);
    expect(csv).not.toContain('Пояснения');
    expect(csv).not.toContain('Происхождение');
    expect(csv).not.toContain('mrvMult');
  });
});

describe('W5C устойчивость: минимальный план без weeksData/inputSnapshot', () => {
  it('печать/XLSX/дайджест не падают; секция пояснений остаётся с L0/«нет данных»', () => {
    const base: any = {
      id: 'ss-min-w5c',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 0,
      patternId: 'min',
      workMax: {},
      rationale: [],
    };
    const variants: any[] = [{ ...base, weeksData: [], inputSnapshot: {} }, { ...base }];
    for (const plan of variants) {
      expect(() => buildStrengthPrintHtml(plan)).not.toThrow();
      const html = buildStrengthPrintHtml(plan);
      expect(html).toContain('data-print="explanations"');
      expect(explanationsSection(html)).toContain('data-explain-level="plan"');
      expect(() => buildStrengthXlsxBuffer(plan)).not.toThrow();
      const rows = explanationRows(plan);
      expect(rows[0][0]).toBe('Уровень');
      expect(rows.length).toBeGreaterThanOrEqual(2);
      expect(() => buildStrengthXlsxHtml(plan)).not.toThrow();
      expect(() => shareStrengthDigest(plan)).not.toThrow();
      expect(shareStrengthDigest(plan)).toContain('Стронг+ТА');
    }
  });
});

describe('W6C: ПЭД-контекст с предупреждениями в печати/XLSX/дайджесте (additive)', () => {
  function makePedPlan(): StrengthSportPlan {
    return makePlan({ peds: ['trenbolone'], pedContext: { phase: 'on_cycle', contested: true } });
  }

  it('peds/pedContext: печать — data-print="ped-context" с PED-R без доз/имён; XLSX — строка «ПЭД-контекст»; дайджест/Telegram', () => {
    const plan = makePedPlan();
    const html = buildStrengthPrintHtml(plan);
    expect(html).toContain('data-print="ped-context"');
    const pedBlock = html.match(/<p data-print="ped-context"[^>]*>[\s\S]*?<\/p>/)?.[0] || '';
    expect(pedBlock).toContain('<b>ПЭД-контекст:</b>');
    expect(pedBlock).toMatch(/PED-R\d+/);
    expect(pedBlock).toContain('дозы не назначаются');
    expect(pedBlock).not.toContain('PED-R17');
    expect(pedBlock).not.toMatch(DOSE_RE);
    expect(pedBlock.toLowerCase()).not.toContain('trenbolone');
    expect(html).not.toMatch(DOSE_RE);
    expect(html.toLowerCase()).not.toContain('trenbolone');

    const wb = XLSX.read(buildStrengthXlsxBuffer(plan), { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Упражнения', 'Методика', 'Происхождение', 'Пояснения']);
    const rows = provenanceRows(plan);
    const pedRow = rows.find((r) => r[0] === 'ПЭД-контекст');
    expect(pedRow).toBeTruthy();
    expect(pedRow).toHaveLength(2);
    const pedValue = String(pedRow![1]);
    expect(pedValue).toMatch(/PED-R\d+/);
    expect(pedValue).not.toContain('PED-R17');
    expect(pedValue).not.toMatch(DOSE_RE);
    expect(pedValue.toLowerCase()).not.toContain('trenbolone');

    const digest = shareStrengthDigest(plan);
    expect(digest).toContain('ПЭД-контекст');
    expect(digest).toContain('дозы не назначаются');
    expect(digest).not.toMatch(DOSE_RE);
    expect(digest.toLowerCase()).not.toContain('trenbolone');
    const decodedUrl = decodeURIComponent(buildStrengthTelegramUrl(plan));
    expect(decodedUrl).toContain('ПЭД-контекст');
    expect(decodedUrl).not.toMatch(DOSE_RE);

    const xlsHtml = buildStrengthXlsxHtml(plan);
    expect(xlsHtml).toContain('data-xlsx-ped-context="1"');
    expect(xlsHtml).toContain('ПЭД-контекст:');
    expect(xlsHtml).not.toMatch(DOSE_RE);
    expect(xlsHtml.toLowerCase()).not.toContain('trenbolone');
  });

  it('только pedContext (без peds) тоже даёт блок; контроль без peds/pedContext — без блока/строки/строки дайджеста', () => {
    const ctxOnly = makePlan({ pedContext: { contested: true } });
    const ctxHtml = buildStrengthPrintHtml(ctxOnly);
    expect(ctxHtml).toContain('data-print="ped-context"');
    expect(ctxHtml).toMatch(/PED-R12/);

    const plan = makePlan();
    const html = buildStrengthPrintHtml(plan);
    expect(html).not.toContain('data-print="ped-context"');

    const wb = XLSX.read(buildStrengthXlsxBuffer(plan), { type: 'array' });
    expect(wb.SheetNames).toEqual(['План', 'Упражнения', 'Методика', 'Происхождение', 'Пояснения']);
    const rows = provenanceRows(plan);
    expect(rows.some((r) => r[0] === 'ПЭД-контекст')).toBe(false);
    expect(rows.flat().join('\n')).not.toContain('ПЭД-контекст');

    expect(shareStrengthDigest(plan)).not.toContain('ПЭД-контекст');
    expect(decodeURIComponent(buildStrengthTelegramUrl(plan))).not.toContain('ПЭД-контекст');
    expect(buildStrengthXlsxHtml(plan)).not.toContain('data-xlsx-ped-context');
  });
});
