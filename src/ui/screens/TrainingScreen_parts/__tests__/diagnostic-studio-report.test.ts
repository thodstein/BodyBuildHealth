import { describe, expect, it } from 'vitest';
import { createDiagCase, type DiagnosticCase } from '../diagnostic-studio-case';
import {
  buildDiagReportBundle,
  buildDiagReportCsv,
  buildDiagReportCsvRows,
  buildDiagReportHtml,
  escapeReportHtml,
} from '../diagnostic-studio-report';

const makeCase = (): DiagnosticCase => ({
  ...createDiagCase('bb', new Date('2026-12-28T10:00:00.000Z')),
  redFlags: [
    { id: 'rf1', at: '2026-12-28T10:00:00.000Z', action: 'stop', label: 'острая боль <script>alert(1)</script>' },
  ],
  facts: [
    {
      id: 'f1',
      kind: 'test',
      label: 'OHS "скрининг", тест',
      value: '4/6',
      at: '2026-12-28T10:00:00.000Z',
      sourceRef: 'key:x',
    },
    { id: 'f2', kind: 'measure', label: 'Вес', value: 81.5, unit: 'кг', at: '2026-12-28T10:00:00.000Z' },
  ],
  hypotheses: [
    {
      id: 'h1',
      label: 'Грудь: Не хватает объёма <b>гипотеза</b>',
      confidence: 'medium',
      supportingFactIds: ['f1'],
      contradictingFactIds: [],
      supportingNotes: ['сигнал 1', 'сигнал 2'],
      causeRef: 'bb:volume',
    },
  ],
  corrections: [
    {
      id: 'c1',
      priority: 1,
      title: 'Жим гантелей, наклон',
      goal: 'Закрыть грудь',
      dose: '3×10 @ 60%',
      cue: 'Локти ближе',
      regression: '2×10',
      progression: '4×10',
      targetTab: 'weak',
      exerciseId: 'incline_db',
      appliedAt: '2026-12-29T10:00:00.000Z',
    },
  ],
  exercises: [{ id: 'e1', title: 'Жим гантелей лёжа', target: 'грудь', dosage: '3×10', cue: 'пауза' }],
  technique: {
    error: 'Вальгус колен',
    cue: 'Развести колени',
    drill: 'Присед с паузой',
    recheck: 'Видео через 2 недели',
  },
  retests: [
    {
      id: 'r1',
      factId: 'OHS',
      dueAt: '2027-01-10',
      doneAt: '2027-01-11T09:00:00.000Z',
      delta: 1,
      unit: 'из 6',
      conditions: 'утро',
    },
    { id: 'r2', factId: 'e1RM', dueAt: '2027-01-20' },
  ],
  evidenceIds: ['acsm-preparticipation-2015', 'nope-unknown-id'],
});

describe('diagnostic-studio-report: единый офлайн-отчёт', () => {
  it('HTML экранирует пользовательские строки и не содержит внешних ресурсов/скриптов', () => {
    const html = buildDiagReportHtml(makeCase(), { locale: 'ru', now: new Date('2026-12-30T00:00:00.000Z') });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html lang="ru">');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<script ');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;b&gt;гипотеза&lt;/b&gt;');
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/\ssrc=/i);
    expect(html).not.toContain('http-equiv');
    expect(escapeReportHtml(`<img src=x onerror="a&b">`)).toBe('&lt;img src=x onerror=&quot;a&amp;b&quot;&gt;');
  });

  it('HTML содержит все 6 этапов, красные флаги, доказательность и дисклеймер', () => {
    const html = buildDiagReportHtml(makeCase(), { locale: 'ru' });
    for (const sec of ['diagnose', 'cause', 'correct', 'exercise', 'technique', 'retest', 'evidence']) {
      expect(html, `section ${sec}`).toContain(`data-report-section="${sec}"`);
    }
    expect(html).toContain('не диагноз');
    expect(html).toContain('острая боль &lt;script&gt;');
    expect(html).toContain('уверенность');
    expect(html).toContain('средняя');
    // сигналы гипотезы (supportingNotes) не теряются в отчёте
    expect(html).toContain('сигнал 1');
    expect(html).toContain('сигнал 2');
    expect(html).toContain('P1');
    expect(html).toContain('перенесено в план');
    expect(html).toContain('Вальгус колен');
    expect(html).toContain('Δ 1 из 6');
    expect(html).toContain('ACSM');
    // неизвестный id доказательности не даёт битого блока
    expect(html).not.toContain('nope-unknown-id');
  });

  it('EN-версия отчёта: lang=en, английские заголовки', () => {
    const html = buildDiagReportHtml(makeCase(), { locale: 'en' });
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Diagnostic report');
    expect(html).toContain('01 · Diagnostics — facts');
    expect(html).toContain('Evidence registry');
  });

  it('пустой кейс рендерится без падения: честные «нет данных»-блоки', () => {
    const empty = createDiagCase('wl');
    const html = buildDiagReportHtml(empty);
    expect(html).toContain('Фактов пока нет');
    expect(html).toContain('Данных для гипотез недостаточно');
    expect(html).toContain('Коррекции пока не выбраны');
    expect(html).toContain('Ретест не запланирован');
    expect(html).toContain('«нет данных»');
  });

  it('CSV: строки по секциям, экранирование кавычек/запятых, BOM только в bundle', () => {
    const c = makeCase();
    const rows = buildDiagReportCsvRows(c, 'ru');
    expect(rows[0][0]).toBe('секция');
    expect(
      rows.some((r) => r[0] === 'fact' && r[1] === 'f1' && r[2] === 'OHS "скрининг", тест' && r[3] === '4/6'),
    ).toBe(true);
    expect(rows.some((r) => r[0] === 'hypothesis' && r[7] === 'средняя')).toBe(true);
    expect(rows.some((r) => r[0] === 'hypothesis' && r[3].includes('сигнал 1'))).toBe(true);
    expect(rows.some((r) => r[0] === 'correction' && r[7] === 'P1' && r[8] === 'перенесено')).toBe(true);
    expect(rows.some((r) => r[0] === 'retest' && r[1] === 'r1' && r[3] === '1')).toBe(true);
    expect(rows.some((r) => r[0] === 'red-flag')).toBe(true);

    const csv = buildDiagReportCsv(c, 'ru');
    expect(csv.startsWith('\uFEFF')).toBe(false);
    expect(csv).toContain('"OHS ""скрининг"", тест"');
    expect(csv).toContain('\r\n');

    const bundle = buildDiagReportBundle(c, { locale: 'ru', now: new Date('2026-12-30T00:00:00.000Z') });
    expect(bundle.csv.startsWith('\uFEFF')).toBe(true);
    expect(bundle.html).toContain('<!DOCTYPE html>');
    expect(JSON.parse(bundle.json).schema).toBe('bodybuildhealth.diagcase.v1');
    expect(bundle.fileNameBase).toBe('diag-bb-2026-12-30-отчет');
  });
});
