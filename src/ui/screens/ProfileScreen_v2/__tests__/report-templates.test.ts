/**
 * report-templates.test.ts — чистый помощник шаблонов отчёта:
 * клон без мутаций, порядок/фильтр разделов и рекомендаций, безопасность.
 */
import { describe, it, expect } from 'vitest';
import {
  applyReportTemplate,
  isReportTemplate,
  reportTemplateDescription,
  reportTemplateLabel,
  resolveReportTemplate,
} from '../report-templates';

function makeReport() {
  return {
    meta: {
      type: 'weekly' as const,
      dateFrom: '2026-07-31',
      dateTo: '2026-08-07',
      generatedAt: '2026-08-07T08:00:00.000Z',
      userName: 'Тест',
      age: 30,
      sex: 'male' as const,
      period: 'maintenance' as const,
    },
    sections: [
      {
        id: 'training',
        title: 'Тренировки',
        icon: '🏋️',
        metrics: [{ label: 'Объём', unit: 'т', prev: 10, current: 12 }],
      },
      {
        id: 'labs',
        title: 'Лаборатории',
        icon: '🧪',
        metrics: [{ label: 'ЛПНП', unit: 'ммоль/л', prev: 3, current: 2 }],
      },
      {
        id: 'anthropometry',
        title: 'Антропометрия',
        icon: '📐',
        metrics: [{ label: 'Вес', unit: 'кг', prev: 80, current: 79 }],
      },
      { id: 'custom_unknown', title: 'Прочее', icon: '•', metrics: [] },
    ],
    support: {
      course: {
        isActive: false,
        startDate: '',
        weekCurrent: 0,
        weekTotal: 0,
        phase: '',
        substances: [],
      },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [],
      medications: [],
      monitoring: [],
      pillBurden: { totalSubstances: 0, pillsPerDay: 0, morning: 0, afternoon: 0, evening: 0, feasibility: 'Низкая' },
      depletionWarnings: [{ depleter: 'A', depleted: 'B', recommendation: 'C' }],
      conflicts: [{ a: 'X', b: 'Y', effect: 'Z', severity: 'high', advice: 'W' }],
    },
    recommendations: [
      { section: 'Вес', priority: 'info' as const, text: 'Инфо' },
      { section: 'Печень', priority: 'warning' as const, text: 'Внимание' },
      { section: 'PED', priority: 'critical' as const, text: 'Критично' },
    ],
    userNotes: 'Заметка',
    pedRisk: {
      riskBefore: 900,
      riskAfter: 500,
      supportScore: 1,
      systemBreakdown: {},
      mechanismDetail: [],
      subs: ['Магний'],
      timestamp: 1,
    },
    trends: {
      weightWeekly: [{ week: '2026-08-01', kg: 79 }],
      hrvWeekly: [{ week: '2026-08-01', avg: 60 }],
      volumeWeekly: [{ week: '2026-08-01', tonnes: 10 }],
      riskWeekly: [{ week: '2026-08-01', score: 400 }],
    },
    photos: [{ date: '2026-08-01', dataUrl: 'data:image/png;base64,AAAA', angle: 'other' as const }],
  };
}

describe('report-templates — метаданные', () => {
  it('знает три шаблона и их русские подписи', () => {
    expect(isReportTemplate('full')).toBe(true);
    expect(isReportTemplate('doctor')).toBe(true);
    expect(isReportTemplate('coach')).toBe(true);
    expect(isReportTemplate('pdf')).toBe(false);
    expect(resolveReportTemplate('doctor')).toBe('doctor');
    expect(resolveReportTemplate('nope')).toBeNull();
    expect(reportTemplateLabel('full')).toBe('Полный');
    expect(reportTemplateLabel('doctor')).toBe('Для врача');
    expect(reportTemplateLabel('coach')).toBe('Для тренера');
    expect(reportTemplateDescription('doctor')).toContain('Анализы');
  });
});

describe('applyReportTemplate', () => {
  it('full сохраняет исходный порядок и все блоки, не мутируя оригинал', () => {
    const original = makeReport();
    const full = applyReportTemplate(original as never, 'full');
    expect(full.sections.map((s) => s.id)).toEqual(['training', 'labs', 'anthropometry', 'custom_unknown']);
    expect(full.recommendations.map((r) => r.text)).toEqual(['Инфо', 'Внимание', 'Критично']);
    expect(full.photos).toHaveLength(1);
    expect(full.trends?.weightWeekly).toHaveLength(1);

    // Клон: правка результата не меняет исходный отчёт.
    full.sections[0].metrics[0].current = 999;
    full.support.depletionWarnings[0].depleter = 'изменено';
    (full.photos as Array<{ dataUrl: string }>)[0].dataUrl = 'changed';
    expect(original.sections[0].metrics[0].current).toBe(12);
    expect(original.support.depletionWarnings[0].depleter).toBe('A');
    expect(original.photos[0].dataUrl).toBe('data:image/png;base64,AAAA');
  });

  it('doctor: клинические разделы впереди, рекомендации critical→warning→info, без фото/трендов', () => {
    const original = makeReport();
    const doctor = applyReportTemplate(original as never, 'doctor');
    expect(doctor.sections.map((s) => s.id)).toEqual(['labs', 'anthropometry', 'training', 'custom_unknown']);
    expect(doctor.recommendations.map((r) => r.priority)).toEqual(['critical', 'warning', 'info']);
    expect(doctor.photos).toEqual([]);
    expect(doctor.trends).toBeUndefined();
    // Безопасность не вырезается.
    expect(doctor.support.depletionWarnings).toEqual(original.support.depletionWarnings);
    expect(doctor.support.conflicts).toEqual(original.support.conflicts);
    expect(doctor.pedRisk).toEqual(original.pedRisk);
    expect(doctor.userNotes).toBe('Заметка');
    // Исходник не тронут.
    expect(original.photos).toHaveLength(1);
    expect(original.trends).toBeDefined();
  });

  it('coach: тренировки/вес впереди, info-рекомендации скрыты, безопасность и тренды на месте', () => {
    const original = makeReport();
    const coach = applyReportTemplate(original as never, 'coach');
    expect(coach.sections.map((s) => s.id)).toEqual(['training', 'anthropometry', 'labs', 'custom_unknown']);
    expect(coach.recommendations.map((r) => r.text)).toEqual(['Критично', 'Внимание']);
    expect(coach.photos).toHaveLength(1);
    expect(coach.trends?.weightWeekly).toHaveLength(1);
    expect(coach.support.depletionWarnings).toHaveLength(1);
    expect(coach.support.conflicts).toHaveLength(1);
    expect(coach.pedRisk).toEqual(original.pedRisk);
  });

  it('неизвестный шаблон трактуется как full', () => {
    const report = applyReportTemplate(makeReport() as never, 'unknown' as never);
    expect(report.sections.map((s) => s.id)).toEqual(['training', 'labs', 'anthropometry', 'custom_unknown']);
    expect(report.recommendations).toHaveLength(3);
    expect(report.photos).toHaveLength(1);
  });

  it('сохраняет periodMode в meta при клонировании для всех шаблонов', () => {
    const original = makeReport();
    (original.meta as { periodMode?: string }).periodMode = 'custom';
    for (const template of ['full', 'doctor', 'coach'] as const) {
      const templated = applyReportTemplate(original as never, template);
      expect((templated.meta as { periodMode?: string }).periodMode).toBe('custom');
    }
  });
});
