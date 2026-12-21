/**
 * reports-en-w28.test.tsx — волна 28: EN/RU для ReportsScreen и его экспортов
 * (TSV/CSV/снимок архива).
 *
 * Обещания:
 *  • RU — дефолт: без opts и с { locale: 'ru' } TSV/CSV/снимок байт-в-байт равны,
 *    русские заголовки/подписи/статусы шаринга остаются прежними;
 *  • EN: английские заголовки/подписи/статусы/единицы (kg/cm/t, lb/in) и даты
 *    en-US, шаблоны и периоды, статусы экспорта без русского shareOutcomeLabel;
 *  • живое переключение RU→EN→RU в ReportsScreen без перегенерации отчёта.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsScreen, buildReportTSV, buildReportCSV, buildReportArchiveSnapshot } from '../../ReportsScreen';
import { setLocale } from '../../../../data/interactions-labels';
import { localIsoDate, localIsoDateOffset } from '../../../../core/local-date';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

const { generateMock, copyMock, printMock, saveMock, saveBlobMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
  copyMock: vi.fn(),
  printMock: vi.fn(),
  saveMock: vi.fn(),
  saveBlobMock: vi.fn(),
}));

vi.mock('../../../../engines/comprehensive-report.engine', () => ({
  generateComprehensiveReport: generateMock,
}));

vi.mock('../../../../core/apk-share', () => ({
  copyOrShareText: copyMock,
  printHtmlApk: printMock,
  saveTextFileApk: saveMock,
  saveBlobApk: saveBlobMock,
  shareOutcomeLabel: (o: string) =>
    o === 'shared'
      ? '📤 Отправлено'
      : o === 'saved'
        ? '💾 Сохранено'
        : o === 'copied'
          ? '📋 Скопировано'
          : '⚠ Не удалось',
}));

function seedProfile(preferredUnits: 'metric' | 'imperial') {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Test',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        training: {},
        pharma: {},
        health: {},
        nutrition: {},
        lifestyle: {},
        system: { preferredUnits },
        goals: {},
        labs: { summary: [] },
        symptoms: { recent: [] },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function readArchive(): any[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('he_profile_reports') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function makeReport(type: 'weekly' | 'monthly' = 'weekly') {
  return {
    meta: {
      type,
      dateFrom: '2026-07-31',
      dateTo: '2026-08-07',
      generatedAt: '2026-08-07T08:00:00.000Z',
      userName: 'Test',
      age: 30,
      sex: 'male' as const,
      period: 'maintenance' as const,
    },
    sections: [
      {
        id: 'anthropometry',
        title: 'Anthropometry',
        icon: '📐',
        metrics: [
          {
            label: 'Weight',
            unit: 'кг',
            prev: 80,
            current: 79,
            delta: -1,
            deltaPct: -1.25,
            status: 'normal' as const,
            note: 'morning',
          },
          {
            label: 'Waist',
            unit: 'см',
            prev: 82,
            current: 81,
            delta: -1,
            status: 'normal' as const,
          },
        ],
      },
      {
        id: 'training',
        title: 'Training',
        icon: '🏋️',
        metrics: [
          { label: 'Volume', unit: 'т', prev: 10, current: 12, delta: 2, deltaPct: 20, status: 'info' as const },
        ],
      },
    ],
    support: {
      course: {
        isActive: true,
        startDate: '2026-07-01',
        weekCurrent: 5,
        weekTotal: 12,
        phase: 'build',
        substances: [
          {
            name: 'Testosterone',
            className: 'Androgen',
            doseDisplay: '100 mg',
            route: 'inject' as const,
            frequency: 'E3D',
            startWeek: 1,
            endWeek: 12,
          },
        ],
      },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [{ id: 's1', name: 'Magnesium', doseMg: 400, unit: 'mg', source: 'diet' }],
      medications: [],
      monitoring: [{ marker: 'LDL', when: 'every 3 mo', targetRange: '< 3.0' }],
      pillBurden: {
        totalSubstances: 2,
        pillsPerDay: 3,
        morning: 1,
        afternoon: 1,
        evening: 1,
        feasibility: 'Low',
      },
      depletionWarnings: [{ depleter: 'Testosterone', depleted: 'Magnesium', recommendation: 'Add magnesium' }],
      conflicts: [{ a: 'Zinc', b: 'Copper', effect: 'Competition', severity: 'moderate', advice: 'Separate doses' }],
    },
    recommendations: [
      { section: 'Weight', priority: 'info' as const, text: 'Keep course' },
      { section: 'Liver', priority: 'warning' as const, text: 'Monitor ALT' },
    ],
    pedRisk: { riskBefore: 900, riskAfter: 500, supportScore: 50, subs: ['Magnesium'] },
    trends: {
      weightWeekly: [{ week: '2026-08-01', kg: 79.5 }],
      hrvWeekly: [{ week: '2026-08-01', avg: 60 }],
      volumeWeekly: [{ week: '2026-08-01', tonnes: 12.5 }],
      riskWeekly: [{ week: '2026-08-01', score: 500 }],
    },
    userNotes: 'Control ferritin in 4 weeks',
    photos: [],
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
  setLocale('ru');
  generateMock.mockReset();
  copyMock.mockReset();
  printMock.mockReset();
  saveMock.mockReset();
  saveBlobMock.mockReset();
  generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeReport(input.type));
  copyMock.mockResolvedValue('copied');
  printMock.mockResolvedValue('saved');
  saveMock.mockResolvedValue('saved');
  saveBlobMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('buildReportTSV/CSV/снимок — RU-дефолт (волна 28)', () => {
  it('без opts = явный ru; русские заголовки, подписи и статусы на месте', () => {
    const report = makeReport();
    const tsv = buildReportTSV(report as never);
    const csv = buildReportCSV(report as never);
    const snap = buildReportArchiveSnapshot(report as never, 'weekly', 'full');

    expect(tsv).toBe(buildReportTSV(report as never, { locale: 'ru' }));
    expect(csv).toBe(buildReportCSV(report as never, { locale: 'ru' }));
    expect(snap).toEqual(buildReportArchiveSnapshot(report as never, 'weekly', 'full', undefined, { locale: 'ru' }));

    expect(tsv.split('\n')[0]).toBe('Секция\tМетрика\tЕд.\tНачало\tТекущее\tΔ\tΔ%\tСтатус');
    expect(tsv).toContain('Anthropometry\tWeight\tкг\t80\t79\t-1\t-1.3%\tnormal');
    expect(tsv).toContain('Курс ААС');
    expect(tsv).toContain('Вещество\tКласс\tДоза\tПуть\tКратность\tНедели');
    expect(tsv).toContain('Инъекция');
    expect(tsv).toContain('БАДы');
    expect(tsv).toContain('ID\tНазвание\tДоза\tЕд.\tИсточник');
    expect(tsv).toContain('Мониторинг');
    expect(tsv).toContain('Маркер\tКогда\tЦель');
    expect(tsv).toContain('Рекомендации');
    expect(tsv).toContain('Приоритет\tСекция\tТекст');
    expect(tsv).toContain('⚠ Предупреждения по дефицитам');
    expect(tsv).toContain('Дефицит\tРекомендация');
    expect(tsv).toContain('⚠ Конфликты поддержки');
    expect(tsv).toContain('Конфликт\tЭффект\tТяжесть\tСовет');
    expect(tsv).toContain('🛡 PED риск');
    expect(tsv).toContain('Показатель\tЗначение');
    expect(tsv).toContain('Риск до поддержки\t900');
    expect(tsv).toContain('Дополнительные сведения');
    expect(tsv).toContain('Заметки');

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1).split('\r\n')[0]).toBe('Секция,Метрика,Ед.,Начало,Текущее,Δ,Δ%,Статус');
    expect(csv).toContain('Anthropometry,Weight,кг,80,79,-1,-1.3%,normal');
    expect(csv).toContain('Курс ААС');
    expect(csv).toContain('⚠ Предупреждения по дефицитам');
    expect(csv).toContain('⚠ Конфликты поддержки');
    expect(csv).toContain('🛡 PED риск');

    expect(snap.title).toBe('Комплексный отчёт');
    expect(snap.period).toBe('Неделя 7д · 2026-07-31 — 2026-08-07');
    for (const s of [
      'Шаблон: Полный',
      'Профиль: Test | 30 лет | мужской',
      'Сформирован: 2026-08-07T08:00:00.000Z',
      '• Weight: 80 → 79 кг | Δ -1 кг (-1.3%) | НОРМА | примечание: morning',
      '• Waist: 82 → 81 см | Δ -1 см | НОРМА',
      '💉 Курс ААС + Поддержка',
      'Курс: старт 2026-07-01 | неделя 5 из 12 | фаза: build',
      'Вещества:',
      '• Testosterone | Androgen | 100 mg | Инъекция | E3D | нед. 1-12',
      'БАДы (1):',
      '• Magnesium — 400 mg',
      'Мониторинг анализов:',
      '• LDL — every 3 mo (цель: < 3.0)',
      'Нагрузка: 2 веществ, ~3 таб/день, переносимость: Low',
      '⚠ Предупреждения по дефицитам',
      '⚠ Конфликты поддержки',
      '🛡 PED риск: до 900 → после 500 баллов; активные БАД: Magnesium',
      '📈 Тренды по неделям',
      '• 2026-08-01: вес 79.5 кг | HRV 60 мс | объём 12.5 т | риск 500',
      '📋 Рекомендации для врача (2)',
      '📝 Дополнительные сведения',
      'Control ferritin in 4 weeks',
    ]) {
      expect(snap.text, s).toContain(s);
    }
  });

  it('RU произвольный период остаётся в DD.MM.YYYY', () => {
    const report = makeReport('monthly');
    report.meta.dateFrom = '2026-06-01';
    report.meta.dateTo = '2026-07-15';
    (report.meta as { periodMode?: string }).periodMode = 'custom';
    const snap = buildReportArchiveSnapshot(report as never, 'monthly', 'full', 'custom');
    expect(snap.period).toBe('Произвольный период · 01.06.2026 — 15.07.2026');
  });
});

describe('buildReportTSV/CSV/снимок — EN (волна 28)', () => {
  it('TSV/CSV: английские заголовки, блоки, пути и единицы kg/cm/t, без кириллицы', () => {
    const report = makeReport();
    const tsv = buildReportTSV(report as never, { locale: 'en' });
    const csv = buildReportCSV(report as never, { locale: 'en' });

    expect(tsv.split('\n')[0]).toBe('Section\tMetric\tUnit\tStart\tCurrent\tΔ\tΔ%\tStatus');
    for (const s of [
      'Anthropometry\tWeight\tkg\t80\t79\t-1\t-1.3%\tnormal',
      'Anthropometry\tWaist\tcm\t82\t81\t-1\t\tnormal',
      'Training\tVolume\tt\t10\t12\t+2\t+20.0%\tinfo',
      'AAS cycle',
      'Substance\tClass\tDose\tRoute\tFrequency\tWeeks',
      'Testosterone\tAndrogen\t100 mg\tInjection\tE3D\t1-12',
      'Supplements',
      'ID\tName\tDose\tUnit\tSource',
      's1\tMagnesium\t400\tmg\tdiet',
      'Monitoring',
      'Marker\tWhen\tTarget',
      'LDL\tevery 3 mo\t< 3.0',
      'Recommendations',
      'Priority\tSection\tText',
      'warning\tLiver\tMonitor ALT',
      '⚠ Depletion warnings',
      'Depletion\tRecommendation',
      'Testosterone → Magnesium\tAdd magnesium',
      '⚠ Support conflicts',
      'Conflict\tEffect\tSeverity\tAdvice',
      'Zinc + Copper\tCompetition\tmoderate\tSeparate doses',
      '🛡 PED risk',
      'Metric\tValue',
      'Risk before support\t900',
      'Risk after support\t500',
      'Risk reduction\t44%',
      'Support score\t50',
      'Active supplements\tMagnesium',
      'Additional information',
      'Notes',
      'Control ferritin in 4 weeks',
    ]) {
      expect(tsv, s).toContain(s);
    }
    expect(tsv).not.toMatch(/[А-Яа-яЁё]/);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const csvBody = csv.slice(1);
    expect(csvBody.split('\r\n')[0]).toBe('Section,Metric,Unit,Start,Current,Δ,Δ%,Status');
    expect(csv).toContain('\r\n');
    for (const s of [
      'Anthropometry,Weight,kg,80,79,-1,-1.3%,normal',
      'Anthropometry,Waist,cm,82,81,-1,,normal',
      'Training,Volume,t,10,12,+2,+20.0%,info',
      'AAS cycle',
      'Substance,Class,Dose,Route,Frequency,Weeks',
      'Testosterone,Androgen,100 mg,Injection,E3D,1-12',
      'Supplements',
      'ID,Name,Dose,Unit,Source',
      's1,Magnesium,400,mg,diet',
      'Monitoring',
      'Marker,When,Target',
      'LDL,every 3 mo,< 3.0',
      'Recommendations',
      'Priority,Section,Text',
      'warning,Liver,Monitor ALT',
      '⚠ Depletion warnings',
      'Depletion,Recommendation',
      'Testosterone → Magnesium,Add magnesium',
      '⚠ Support conflicts',
      'Conflict,Effect,Severity,Advice',
      'Zinc + Copper,Competition,moderate,Separate doses',
      '🛡 PED risk',
      'Metric,Value',
      'Risk before support,900',
      'Risk after support,500',
      'Risk reduction,44%',
      'Additional information',
      'Notes',
      'Control ferritin in 4 weeks',
    ]) {
      expect(csv, s).toContain(s);
    }
    expect(csv).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('снимок EN: шапка, статусы, единицы kg/t, тренды, рекомендации, заметки', () => {
    const report = makeReport();
    const snap = buildReportArchiveSnapshot(report as never, 'weekly', 'full', undefined, { locale: 'en' });

    expect(snap.title).toBe('Comprehensive report');
    expect(snap.template).toBe('full');
    expect(snap.period).toBe('Week 7d · 07/31/2026 — 08/07/2026');
    for (const s of [
      'Comprehensive report',
      'Template: Full',
      'Profile: Test | 30 years | male',
      'Generated: 2026-08-07T08:00:00.000Z',
      '• Weight: 80 → 79 kg | Δ -1 kg (-1.3%) | NORMAL | note: morning',
      '• Waist: 82 → 81 cm | Δ -1 cm | NORMAL',
      '• Volume: 10 → 12 t | Δ +2 t (+20.0%) | INFO',
      '💉 AAS cycle + Support',
      'Cycle: start 2026-07-01 | week 5 of 12 | phase: build',
      'Substances:',
      '• Testosterone | Androgen | 100 mg | Injection | E3D | wk 1-12',
      'Supplements (1):',
      '• Magnesium — 400 mg',
      'Lab monitoring:',
      '• LDL — every 3 mo (target: < 3.0)',
      'Pill burden: 2 substances, ~3 pills/day, tolerability: Low',
      '⚠ Depletion warnings',
      '⚠ Support conflicts',
      '🛡 PED risk: up to 900 → after 500 points; active supplements: Magnesium',
      '📈 Weekly trends',
      '• 2026-08-01: weight 79.5 kg | HRV 60 ms | volume 12.5 t | risk 500',
      '📋 Recommendations for the doctor (2)',
      '[WARNING] (Liver) Monitor ALT',
      '📝 Additional information',
      'Control ferritin in 4 weeks',
    ]) {
      expect(snap.text, s).toContain(s);
    }
    expect(snap.text).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN шаблон coach и произвольный период: Safety recommendations, даты en-US', () => {
    const report = makeReport('monthly');
    report.meta.dateFrom = '2026-06-01';
    report.meta.dateTo = '2026-07-15';
    (report.meta as { periodMode?: string }).periodMode = 'custom';
    const snap = buildReportArchiveSnapshot(report as never, 'monthly', 'coach', 'custom', { locale: 'en' });
    expect(snap.period).toBe('Custom period · 06/01/2026 — 07/15/2026');
    expect(snap.text).toContain('Template: For coach');
    expect(snap.text).toContain('📋 Safety recommendations (1)');
    expect(snap.text).toContain('Monitor ALT');
    expect(snap.text).not.toContain('Keep course');
  });

  it('EN + imperial: честные lb/in в TSV/CSV/снимке, канон не мутируется', () => {
    seedProfile('imperial');
    const report = makeReport();
    const before = JSON.stringify(report);
    const tsv = buildReportTSV(report as never, { locale: 'en' });
    const csv = buildReportCSV(report as never, { locale: 'en' });
    const snap = buildReportArchiveSnapshot(report as never, 'weekly', 'full', undefined, { locale: 'en' });

    expect(tsv.split('\n')[0]).toBe('Section\tMetric\tUnit\tStart\tCurrent\tΔ\tΔ%\tStatus');
    expect(tsv).toContain('Anthropometry\tWeight\tlb\t176.4\t174.2\t-2.2\t-1.3%\tnormal');
    expect(tsv).toContain('Anthropometry\tWaist\tin\t32.3\t31.9\t-0.4\t\tnormal');
    expect(tsv).toContain('Training\tVolume\tlb\t22046.2\t26455.5\t+4409.2\t+20.0%\tinfo');
    expect(csv).toContain('Anthropometry,Weight,lb,176.4,174.2,-2.2,-1.3%,normal');
    expect(csv).toContain('Anthropometry,Waist,in,32.3,31.9,-0.4,,normal');

    expect(snap.text).toContain('• Weight: 176.4 → 174.2 lb | Δ -2.2 lb (-1.3%) | NORMAL | note: morning');
    expect(snap.text).toContain('• Waist: 32.3 → 31.9 in | Δ -0.4 in | NORMAL');
    expect(snap.text).toContain('• 2026-08-01: weight 175.3 lb | HRV 60 ms | volume 27557.8 lb | risk 500');
    expect(tsv).not.toMatch(/[А-Яа-яЁё]/);
    expect(snap.text).not.toMatch(/[А-Яа-яЁё]/);
    expect(JSON.stringify(report)).toBe(before);
  });
});

describe('ReportsScreen — живой EN/RU (волна 28)', () => {
  it('EN: заголовок, пресеты, шаблоны, кнопки, шапка, фото, поддержка, заметки и архив', async () => {
    setLocale('en');
    const { container } = render(<ReportsScreen />);
    await screen.findByRole('button', { name: '📋 Copy TSV (Excel)' });

    expect(screen.getByText('📊 Comprehensive report')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Report period' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Report template' })).toBeTruthy();
    for (const name of ['7d', '30d', '90d', 'Custom']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    for (const name of ['Full', 'For doctor', 'For coach']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    const csvBtn = screen.getByRole('button', { name: '💾 Download CSV (Excel)' });
    expect(csvBtn.style.minHeight).toBe('44px');
    expect(screen.getByRole('button', { name: '💾 Download XLSX' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '🖨 Print / HTML (PDF via print)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload progress photos' })).toBeTruthy();
    expect(screen.getByPlaceholderText(/Write down anything important for the doctor/)).toBeTruthy();

    const text = container.textContent || '';
    for (const s of [
      'Template:',
      'All sections, photos, trends and recommendations in original order.',
      '30 years',
      'Week 7d',
      '07/31/2026 — 08/07/2026',
      '📸 Progress photos',
      'No photos. Upload up to 4 photos.',
      '📷 Upload photo',
      'Up to 4 photos; compressed before saving',
      '💉 AAS cycle + Support',
      'Start: 2026-07-01 | Week 5 of 12 | Phase: build',
      'Substance',
      'Class',
      'Dose',
      'Route',
      'Frequency',
      'Weeks',
      'Injection',
      'Testosterone',
      '💊 Supplements (1)',
      'Magnesium',
      '🔬 Lab monitoring',
      'LDL',
      'every 3 mo',
      'Pill burden:',
      'substances',
      'pills/day',
      '⚠ Depletion warnings',
      '⚠ Support conflicts',
      '🛡 PED risk:',
      'up to 900 → after 500 points',
      '📋 Recommendations for the doctor (2)',
      'Keep course',
      'Monitor ALT',
      '📝 Additional information',
      'Generated automatically',
      'Template: Full',
    ]) {
      expect(text, s).toContain(s);
    }
    expect(text).not.toContain('📊 Комплексный отчёт');
    expect(text).not.toContain('Шаблон:');

    await waitFor(() => expect(readArchive()).toHaveLength(1));
    const entry = readArchive()[0];
    expect(entry.title).toBe('Comprehensive report');
    expect(entry.period).toBe('Week 7d · 07/31/2026 — 08/07/2026');
    expect(entry.snapshot.text).toContain('Comprehensive report');
    expect(entry.snapshot.text).toContain('Template: Full');
    expect(entry.snapshot.text).toContain('📈 Weekly trends');
    expect(screen.getByRole('status').textContent).toContain('Report saved to archive');
    expect(screen.getByRole('status').textContent).toContain('template: Full');
  });

  it('живое переключение RU→EN→RU без перегенерации отчёта', async () => {
    const { container } = render(<ReportsScreen />);
    await screen.findByRole('button', { name: /Копировать TSV/ });
    expect(container.textContent).toContain('📊 Комплексный отчёт');
    expect(container.textContent).toContain('Неделя 7д');
    expect(container.textContent).toContain('31.07.2026 — 07.08.2026');
    expect(container.textContent).toContain('30 лет');
    expect(screen.getByRole('status').textContent).toContain('Отчёт сохранён в архив');
    expect(generateMock).toHaveBeenCalledTimes(1);

    act(() => setLocale('en'));
    expect(container.textContent).toContain('📊 Comprehensive report');
    expect(container.textContent).toContain('Week 7d');
    expect(container.textContent).toContain('07/31/2026 — 08/07/2026');
    expect(container.textContent).toContain('30 years');
    expect(container.textContent).toContain('📸 Progress photos');
    expect(screen.getByRole('status').textContent).toContain('Report saved to archive');
    expect(generateMock).toHaveBeenCalledTimes(1);

    act(() => setLocale('ru'));
    expect(container.textContent).toContain('📊 Комплексный отчёт');
    expect(container.textContent).toContain('Неделя 7д');
    expect(container.textContent).toContain('31.07.2026 — 07.08.2026');
    expect(container.textContent).toContain('30 лет');
    expect(screen.getByRole('status').textContent).toContain('Отчёт сохранён в архив');
    expect(generateMock).toHaveBeenCalledTimes(1);
  });

  it('EN: статусы и подписи шаринга Copied/Sent/Failed/Saved, RU shareOutcomeLabel не используется', async () => {
    setLocale('en');
    const { container } = render(<ReportsScreen />);
    await screen.findByRole('button', { name: '📋 Copy TSV (Excel)' });

    fireEvent.click(screen.getByRole('button', { name: '📋 Copy TSV (Excel)' }));
    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(1));
    const [tsv, title] = copyMock.mock.calls[0];
    expect(String(tsv)).toContain('Section\tMetric\tUnit');
    expect(title).toBe('Comprehensive report');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Copied: TSV for Excel'));
    expect(screen.getByRole('status').textContent).toContain(`health-report-weekly-${localIsoDate()}.tsv`);
    expect(screen.getByRole('button', { name: /✓ Copied/ })).toBeTruthy();

    copyMock.mockResolvedValueOnce('shared');
    fireEvent.click(screen.getByRole('button', { name: /✓ Copied/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Sent: TSV for Excel'));
    expect(screen.getByRole('button', { name: /✓ Sent/ })).toBeTruthy();

    copyMock.mockResolvedValueOnce('failed');
    fireEvent.click(screen.getByRole('button', { name: /✓ Sent/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Could not copy TSV'));
    expect(screen.getByRole('button', { name: /⚠ Failed/ })).toBeTruthy();
    expect(container.textContent).not.toContain('Не удалось');
    expect(container.textContent).not.toContain('Отправлено');

    fireEvent.click(screen.getByRole('button', { name: '💾 Download CSV (Excel)' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    const [csvName, csv, mime] = saveMock.mock.calls[0] as [string, string, string];
    expect(csvName).toBe(`health-report-weekly-full-${localIsoDate()}.csv`);
    expect(mime).toBe('text/csv;charset=utf-8');
    expect(csv.slice(1).split('\r\n')[0]).toBe('Section,Metric,Unit,Start,Current,Δ,Δ%,Status');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Saved: CSV for Excel'));
    expect(screen.getByRole('button', { name: /✓ CSV saved/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '💾 Download XLSX' }));
    await waitFor(() => expect(saveBlobMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Saved: XLSX for Excel'));
    expect(screen.getByRole('button', { name: /✓ XLSX saved/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '🖨 Print / HTML (PDF via print)' }));
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = printMock.mock.calls[0] as [string, string, string];
    expect(html).toContain('<!DOCTYPE html>');
    expect(filename).toBe(`health-report-weekly-${localIsoDate()}.html`);
    expect(String(fallback)).toContain('Section\tMetric\tUnit');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('HTML ready to print'));
  });

  it('EN: ошибки CSV и резервный XLS с английскими статусами', async () => {
    setLocale('en');
    saveMock.mockResolvedValueOnce('failed');
    render(<ReportsScreen />);
    await screen.findByRole('button', { name: '💾 Download CSV (Excel)' });

    fireEvent.click(screen.getByRole('button', { name: '💾 Download CSV (Excel)' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Could not save CSV'));
    expect(screen.getByRole('status').textContent).toContain(`health-report-weekly-full-${localIsoDate()}.csv`);
    expect(screen.getByRole('button', { name: /⚠ Failed/ })).toBeTruthy();

    saveBlobMock.mockResolvedValueOnce('failed');
    fireEvent.click(screen.getByRole('button', { name: '💾 Download XLSX' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Saved: XLS for Excel'));
    expect(screen.getByRole('status').textContent).toContain('fallback HTML table');
    expect(screen.getByRole('button', { name: /XLS saved \(fallback\)/ })).toBeTruthy();
  });

  it('EN: произвольный период, валидация и шаблоны For doctor / For coach', async () => {
    setLocale('en');
    const { container } = render(<ReportsScreen />);
    await screen.findByRole('button', { name: 'Custom' });
    await waitFor(() => expect(generateMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));

    expect(screen.getByRole('group', { name: 'Custom period' })).toBeTruthy();
    const from = screen.getByLabelText('Start date') as HTMLInputElement;
    const to = screen.getByLabelText('End date') as HTMLInputElement;
    expect(from.style.minHeight).toBe('44px');
    expect(to.style.minHeight).toBe('44px');
    expect(screen.getByRole('button', { name: 'Generate' }).style.minHeight).toBe('44px');

    fireEvent.change(from, { target: { value: '2026-07-15' } });
    fireEvent.change(to, { target: { value: '2026-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Start date must not be later than end date');
    expect(generateMock).toHaveBeenCalledTimes(1);

    fireEvent.change(from, { target: { value: '2026-06-01' } });
    fireEvent.change(to, { target: { value: localIsoDateOffset(1) } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('The date cannot be later than today'));
    expect(generateMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'For doctor' }));
    await waitFor(() => expect(readArchive()[0]?.template).toBe('doctor'));
    expect(container.textContent).toContain('📸 Progress photos are not included in the “For doctor” template.');
    expect(screen.queryByRole('button', { name: 'Upload progress photos' })).toBeNull();
    expect(container.textContent).toContain('📋 Recommendations for the doctor (2)');
    expect(container.textContent).toContain('Keep course');

    fireEvent.click(screen.getByRole('button', { name: 'For coach' }));
    await waitFor(() => expect(readArchive()[0]?.template).toBe('coach'));
    expect(container.textContent).toContain('📋 Safety recommendations (1)');
    expect(container.textContent).not.toContain('Keep course');
    expect(container.textContent).toContain('Monitor ALT');
    expect(readArchive()[0].snapshot.text).toContain('📋 Safety recommendations (1)');
    expect(readArchive()[0].snapshot.text).toContain('Template: For coach');
  });

  it('EN: загрузка и ошибка с честным Retry', async () => {
    setLocale('en');
    let resolveGen: ((v: unknown) => void) | null = null;
    generateMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveGen = resolve;
        }),
    );
    const { container, unmount } = render(<ReportsScreen />);
    expect(container.textContent).toContain('Generating report...');
    await waitFor(() => expect(resolveGen).not.toBeNull());
    await act(async () => {
      resolveGen?.(makeReport());
    });
    await screen.findByRole('button', { name: '📋 Copy TSV (Excel)' });
    unmount();
    cleanup();

    generateMock.mockRejectedValueOnce(new Error(''));
    render(<ReportsScreen />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not generate the report');
    expect(screen.getByText('Check the data and try generating the report again.')).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry.style.minHeight).toBe('44px');
    fireEvent.click(retry);
    await screen.findByRole('button', { name: '📋 Copy TSV (Excel)' });
    expect(generateMock).toHaveBeenCalledTimes(3);
  });
});
