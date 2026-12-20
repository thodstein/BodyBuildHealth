/**
 * support-diary-i18n.test.ts — F-14: полнота EN-словаря (каждая строка L/LF
 * в трёх компонентах дневника имеет перевод), переключение локали.
 */
import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { setLocale } from '../../../../data/interactions-labels';
import { L, LF, SUPPORT_EN_DICT, tSupport } from '../support-diary-i18n';
import { buildSymptomsReportHtml } from '../support-report-html';

const FILES = ['SupportDiaryView.tsx', 'SupplementComplianceCard.tsx', 'ComplaintsTab.tsx'];

function parseJsonStringLit(raw: string, quote: string): string {
  if (quote === '"') return JSON.parse(`"${raw}"`);
  return raw.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
}

function collectKeys(): string[] {
  const keys: string[] = [];
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'SupportScreen_parts', f), 'utf-8');
    // L("...") / L('...') — строки после codemod + Prettier (кавычки могут меняться)
    for (const m of src.matchAll(/\bL\("((?:[^"\\]|\\.)*)"\)/g)) keys.push(JSON.parse(`"${m[1]}"`));
    for (const m of src.matchAll(/\bL\('((?:[^'\\]|\\.)*)'\)/g)) keys.push(parseJsonStringLit(m[1], "'"));
    // LF('...', ...) — шаблоны с плейсхолдерами
    for (const m of src.matchAll(/\bLF\('((?:[^'\\]|\\.)*)'/g)) keys.push(parseJsonStringLit(m[1], "'"));
    for (const m of src.matchAll(/\bLF\("((?:[^"\\]|\\.)*)"/g)) keys.push(JSON.parse(`"${m[1]}"`));
  }
  return keys;
}

describe('support-diary-i18n', () => {
  afterEach(() => {
    setLocale('ru');
  });

  it('каждая L/LF-строка компонентов имеет непустой EN-перевод', () => {
    const keys = collectKeys();
    expect(keys.length).toBeGreaterThan(100);
    const missing = Array.from(new Set(keys.filter((k) => !(k in SUPPORT_EN_DICT) || !SUPPORT_EN_DICT[k].trim())));
    expect(missing, `missing EN translations: ${missing.join(' | ')}`).toEqual([]);
  });

  it('L/LF: ru-дефолт байт-в-байт, en-перевод и подстановка переменных', () => {
    expect(tSupport('Отмена', 'ru')).toBe('Отмена');
    expect(tSupport('Отмена', 'en')).toBe('Cancel');
    expect(tSupport('Неизвестная строка', 'en')).toBe('Неизвестная строка');
    setLocale('en');
    expect(L('Отмена')).toBe('Cancel');
    expect(LF('добавлено {added}, обновлено {updated}', { added: 2, updated: 1 })).toBe('added 2, updated 1');
    expect(LF('последние {days} дн.', { days: 7 })).toBe('last 7 days');
    setLocale('ru');
    expect(L('Отмена')).toBe('Отмена');
  });

  it('buildSymptomsReportHtml: экранирование, имена симптомов, EN-дисклеймер', () => {
    const html = buildSymptomsReportHtml({
      days: [{ date: '2026-12-21', entries: [{ symptomId: 's1', severity: 8 }] }],
      resolveName: () => '<b>Боль</b>',
      todayLabel: '21.12.2026',
      locale: 'en',
    });
    expect(html).toContain('Symptom diary');
    expect(html).toContain('&lt;b&gt;Боль&lt;/b&gt;');
    expect(html).not.toContain('<b>Боль</b>');
    expect(html).toContain('not a medical conclusion');
  });
});
