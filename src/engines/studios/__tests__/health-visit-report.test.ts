/**
 * health-visit-report.test.ts — V1 «Подготовка к визиту» (HS-волна 2):
 * структура отчёта из реальных данных, даты/единицы анализов вне нормы,
 * просроченная профилактика, риск-скоры без новых порогов, экранирование HTML,
 * автономность и печатные стили, текстовый фолбэк.
 */
import { describe, it, expect } from 'vitest';
import {
  buildVisitReport,
  renderVisitReportHtml,
  visitReportToText,
  VISIT_REPORT_DISCLAIMER,
  VISIT_REPORT_SCHEMA,
  VISIT_REPORT_WINDOW_DAYS,
} from '../health-visit-report';
import type { ClinicalRiskResult } from '../../clinical-risk-scores';
import type { LabPoint } from '../../../core/types';
import type { UnifiedHealthEntry } from '../../health-diary.engine';
import type { VisitQuestion } from '../visit-questions';

const NOW = new Date(2026, 0, 20, 12, 0, 0);

function pt(date: string, code: string, value: number, unit = 'u', name?: string): LabPoint {
  return { id: `${code}-${date}`, code, name: name || code, value, unit, date, phase: 'baseline' };
}

function entry(date: string, over: Partial<UnifiedHealthEntry> = {}): UnifiedHealthEntry {
  return {
    id: `e-${date}`,
    date,
    pain: null,
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...over,
  };
}

function interp(
  code: string,
  status: 'low' | 'normal' | 'high' | 'critical_high',
  value: number,
): { code: string; value: number; status: 'low' | 'normal' | 'high' | 'critical_high' } {
  return { code, value, status };
}

const RISK: ClinicalRiskResult = {
  blocks: [
    {
      id: 'cvd',
      title: 'Сердце и сосуды',
      status: 'unknown',
      summary: 'SCORE2/PREVENT не рассчитаны',
      details: [],
      evidence: [],
    },
    {
      id: 'hepatic',
      title: 'Печень (FIB-4)',
      status: 'high',
      value: 'FIB-4 3.10',
      summary: 'Высокий риск фиброза — к гепатологу',
      details: [],
      evidence: [],
    },
  ],
  disclaimer: 'Тестовый дисклеймер риск-скоров',
  sources: [],
};

const QUESTION: VisitQuestion = {
  id: 'labs:liver',
  text: 'В панели «Печень» отклонения: ALT 55. Что это значит?',
  reason: 'Панель «Печень»: 1 из 2 маркеров вне нормы; последний бланк 2026-01-10.',
  source: 'labs',
  priority: 2,
  status: 'asked',
};

describe('health-visit-report — сборка структуры', () => {
  it('собирает пациента, жалобы за 30 дней, препараты/БАД, анализы вне нормы, профилактику, риск и вопросы', () => {
    const diary = [
      entry('2026-01-18', {
        pain: { zones: { knee_l: 6, lower_back: 4 }, totalScore: 10 },
        symptoms: [{ id: 's1', name: 'Головная боль', severity: 4 }],
      }),
      entry('2026-01-12', {
        pain: { zones: { knee_l: 4 }, totalScore: 4 },
        symptoms: [{ id: 's2', name: 'Головная боль', severity: 2 }],
      }),
      // Вне окна 30 дней (2025-12-22 … 2026-01-20) — не должен попасть.
      entry('2025-12-01', {
        pain: { zones: { ankle_l: 9 }, totalScore: 9 },
        symptoms: [{ id: 's3', name: 'Старый симптом', severity: 5 }],
      }),
    ];
    const labs = [
      pt('2026-01-10', 'ALT', 55, 'Ед/л', 'АЛТ'),
      pt('2026-01-10', 'HGB', 120, 'г/л', 'Гемоглобин'),
      pt('2026-01-10', 'LDL', 2.1, 'ммоль/л', 'ЛПНП'),
      pt('2026-01-05', 'PLT', 90, '10^9/л', 'Тромбоциты'),
    ];
    const interpretations = [
      interp('ALT', 'high', 55),
      interp('HGB', 'low', 120),
      interp('PLT', 'critical_high', 90),
      interp('LDL', 'normal', 2.1),
    ];

    const report = buildVisitReport({
      now: NOW,
      patient: { age: 34, sex: 'male', heightCm: 180, weightKg: 82 },
      pharma: { phase: 'pct' },
      preparations: [
        { name: 'Тестостерон энантат', detail: 'доза в профиле: 250 mg' },
        { name: '  тестостерон энантат  ' },
      ],
      medications: [{ name: 'Аспирин', detail: '100 мг · ежедневно' }],
      supplements: [{ name: 'Витамин D3', detail: '2000 IU' }],
      diaryEntries: diary,
      labs,
      labInterpretations: interpretations,
      phase: 'pct',
      risk: RISK,
      questions: [QUESTION],
    });

    expect(report.schema).toBe(VISIT_REPORT_SCHEMA);
    expect(report.date).toBe('2026-01-20');
    expect(report.generatedAt).toBe(NOW.toISOString());
    expect(report.disclaimer).toBe(VISIT_REPORT_DISCLAIMER);

    // Пациент и линза ААС через health-lens (фаза ПКТ без активных веществ).
    expect(report.patient.age).toBe(34);
    expect(report.patient.sex).toBe('male');
    expect(report.patient.heightCm).toBe(180);
    expect(report.patient.weightKg).toBe(82);
    expect(report.patient.phase).toBe('pct');
    expect(report.patient.lens.id).toBe('pct');
    expect(report.patient.lens.label).toBe('ПКТ');

    // Жалобы: окно 30 дней, топ зон боли по средней, симптомы сгруппированы.
    expect(report.complaints.windowDays).toBe(VISIT_REPORT_WINDOW_DAYS);
    expect(report.complaints.daysWithPain).toBe(2);
    expect(report.complaints.zones.map((z) => z.id)).toEqual(['knee_l', 'lower_back']);
    expect(report.complaints.zones[0]).toMatchObject({ label: 'Колено слева', avg: 5, max: 6, days: 2 });
    expect(report.complaints.zones[1]).toMatchObject({ avg: 4, max: 4, days: 1 });
    expect(report.complaints.symptoms).toEqual([
      { name: 'Головная боль', count: 2, maxSeverity: 4, lastDate: '2026-01-18' },
    ]);

    // Препараты дедуплицируются без учёта регистра; категории не смешиваются.
    expect(report.medications.preparations).toEqual([
      { name: 'Тестостерон энантат', detail: 'доза в профиле: 250 mg' },
    ]);
    expect(report.medications.medications).toEqual([{ name: 'Аспирин', detail: '100 мг · ежедневно' }]);
    expect(report.medications.supplements).toEqual([{ name: 'Витамин D3', detail: '2000 IU' }]);

    // Анализы вне нормы: панели из labs-panels, даты/единицы из labs_log, критическое — первым.
    expect(report.labs.date).toBe('2026-01-10');
    expect(report.labs.totalMarkers).toBe(4);
    expect(report.labs.inRange).toBe(1);
    expect(report.labs.outOfRange).toBe(3);
    expect(report.labs.critical).toBe(1);
    expect(report.labs.items.map((i) => i.code)).toEqual(['PLT', 'ALT', 'HGB']);
    expect(report.labs.items[0]).toMatchObject({
      code: 'PLT',
      name: 'Тромбоциты',
      value: 90,
      unit: '10^9/л',
      date: '2026-01-05',
      status: 'critical_high',
      panelId: 'cbc',
      panelLabel: 'Общий анализ крови',
    });
    expect(report.labs.items[1]).toMatchObject({
      code: 'ALT',
      name: 'АЛТ',
      date: '2026-01-10',
      status: 'high',
      panelLabel: 'Печень',
    });
    expect(report.labs.items[2]).toMatchObject({ code: 'HGB', status: 'low', panelLabel: 'Общий анализ крови' });

    // Свежий бланк (10 дней назад) — просроченной профилактики нет.
    expect(report.prevention.overdue).toEqual([]);

    // Риск-скоры — сводка готовых блоков, без пересчёта порогов.
    expect(report.risk).not.toBeNull();
    expect(report.risk!.blocks).toHaveLength(2);
    expect(report.risk!.blocks[1]).toMatchObject({ id: 'hepatic', status: 'high', value: 'FIB-4 3.10' });
    expect(report.risk!.disclaimer).toBe('Тестовый дисклеймер риск-скоров');

    // Вопросы из V2 переносятся как есть.
    expect(report.questions).toHaveLength(1);
    expect(report.questions[0]).toMatchObject({ id: 'labs:liver', status: 'asked' });
  });

  it('просроченная профилактика: старый бланк и пустая история дают overdue из prevention-due', () => {
    const report = buildVisitReport({
      now: NOW,
      phase: 'baseline',
      labs: [pt('2025-11-01', 'ALT', 30, 'Ед/л', 'АЛТ')],
      labInterpretations: [interp('ALT', 'normal', 30)],
    });
    expect(report.labs.items).toEqual([]);
    expect(report.labs.totalMarkers).toBe(1);
    expect(report.labs.outOfRange).toBe(0);
    expect(report.prevention.overdue.length).toBeGreaterThanOrEqual(2);
    expect(report.prevention.overdue.every((p) => p.state === 'overdue')).toBe(true);
    expect(report.prevention.overdue.some((p) => p.id === 'retest:panel')).toBe(true);
    expect(report.prevention.overdue.some((p) => p.id.startsWith('labs:baseline:'))).toBe(true);
    // Без risk/questions — честные null/[].
    expect(report.risk).toBeNull();
    expect(report.questions).toEqual([]);
  });

  it('пустой ввод не падает: «нет данных» вместо выдуманных значений', () => {
    const report = buildVisitReport({ now: NOW });
    expect(report.patient.age).toBeNull();
    expect(report.patient.sex).toBeNull();
    expect(report.patient.lens.id).toBe('natural');
    expect(report.patient.phase).toBeNull();
    expect(report.complaints.zones).toEqual([]);
    expect(report.complaints.symptoms).toEqual([]);
    expect(report.complaints.daysWithPain).toBe(0);
    expect(report.medications.preparations).toEqual([]);
    expect(report.labs.totalMarkers).toBe(0);
    expect(report.labs.date).toBeNull();
    expect(report.labs.items).toEqual([]);
    expect(report.risk).toBeNull();
    // Профилактика при отсутствии анализов честно показывает несданные маркеры (как в разделе «Профилактика»).
    expect(report.prevention.overdue.every((p) => p.state === 'overdue')).toBe(true);

    const text = visitReportToText(report);
    expect(text).toContain('ПОДГОТОВКА К ВИЗИТУ — 2026-01-20');
    expect(text).toContain('Возраст: —');
    expect(text).toContain('Препараты: нет данных');
    expect(text).toContain('— анализов нет');
    expect(text).toContain('— клинические шкалы не рассчитаны');
    expect(text).toContain('— вопросы не добавлены');
  });
});

describe('health-visit-report — HTML для печати и текст', () => {
  it('HTML автономный, экранирует строки и задаёт печать белым фоном/чёрным текстом', () => {
    const malicious: VisitQuestion = {
      id: 'user:xss',
      text: '<script>alert("x")</script> & <b>жирный</b>',
      reason: 'причина <img src=x onerror=1>',
      source: 'user',
      priority: 2,
      status: 'open',
    };
    const report = buildVisitReport({
      now: NOW,
      patient: { age: 41, sex: 'female' },
      preparations: [{ name: '</td><img src=x onerror=1>', detail: 'доза <i>тест</i>' }],
      labs: [pt('2026-01-10', 'ALT', 55, 'Ед/л', 'АЛТ <b>')],
      labInterpretations: [interp('ALT', 'high', 55)],
      risk: RISK,
      questions: [malicious],
    });
    const html = renderVisitReportHtml(report);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('data-visit-report="he.health.visit.v1"');
    // XSS: сырых тегов из данных нет, экранированные — есть.
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>жирный</b>');
    expect(html).not.toContain('<i>тест</i>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &lt;b&gt;жирный&lt;/b&gt;');
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
    // Автономность: без внешних ресурсов и ссылок.
    expect(html).not.toContain('<link');
    expect(html).not.toContain('http://');
    expect(html).not.toContain('https://');
    // Печать: белый фон / чёрный текст, правило @media print и @page.
    expect(html).toContain('@media print');
    expect(html).toContain('background:#ffffff');
    expect(html).toContain('color:#000000');
    expect(html).toContain('@page');
    // Тёмная тема браузера не должна инвертировать отчёт.
    expect(html).toContain('@media (prefers-color-scheme:dark)');
    // Секции и данные.
    for (const section of ['patient', 'complaints', 'medications', 'labs', 'prevention', 'risk', 'questions']) {
      expect(html, section).toContain(`data-visit-section="${section}"`);
    }
    expect(html).toContain('Печень');
    expect(html).toContain('выше нормы');
    expect(html).toContain('Печень (FIB-4)');
    expect(html).toContain('FIB-4 3.10');
    expect(html).toContain('Открыт');
    expect(html).toContain(VISIT_REPORT_DISCLAIMER);
  });

  it('текстовая версия содержит разделы и данные, но не HTML-разметку', () => {
    const report = buildVisitReport({
      now: NOW,
      patient: { age: 34, sex: 'male' },
      pharma: { phase: 'pct' },
      diaryEntries: [
        entry('2026-01-18', {
          pain: { zones: { knee_l: 6 }, totalScore: 6 },
          symptoms: [{ id: 's1', name: 'Головная боль', severity: 4 }],
        }),
      ],
      labs: [pt('2026-01-10', 'ALT', 55, 'Ед/л', 'АЛТ')],
      labInterpretations: [interp('ALT', 'high', 55)],
      risk: RISK,
      questions: [{ ...QUESTION, status: 'asked' }],
    });
    const text = visitReportToText(report);
    expect(text).toContain('ПОДГОТОВКА К ВИЗИТУ — 2026-01-20');
    expect(text).toContain('Возраст: 34 года; пол: мужской');
    expect(text).toContain('линза ААС: ПКТ');
    expect(text).toContain('Колено слева — средняя 6/10, пик 6/10, 1 дн.');
    expect(text).toContain('Головная боль — 1 дн., макс. 4/5, последняя 2026-01-18');
    expect(text).toContain('АЛТ (ALT): 55 Ед/л · 2026-01-10 · выше нормы · Печень');
    expect(text).toContain('Печень (FIB-4): отклонение · FIB-4 3.10');
    expect(text).toContain('[Спросил · P2] В панели «Печень» отклонения: ALT 55. Что это значит?');
    expect(text).toContain(VISIT_REPORT_DISCLAIMER);
    expect(text).not.toContain('<html');
    expect(text).not.toContain('<table');
  });
});
