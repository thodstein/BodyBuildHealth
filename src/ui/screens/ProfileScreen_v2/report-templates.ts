/**
 * report-templates.ts — шаблоны комплексного отчёта (Отчёты 2.0).
 *
 * Шаблон детерминированно фильтрует/переупорядочивает КОПИЮ отчёта для
 * печати HTML, TSV/CSV и снимка архива:
 *  - `full`   — «Полный»: всё как сгенерировал движок;
 *  - `doctor` — «Для врача»: клинические разделы (анализы, риски, давление,
 *               симптомы, курс) впереди, рекомендации по приоритету, заметки;
 *               без фото прогресса и недельных трендов;
 *  - `coach`  — «Для тренера»: тренировки/антропометрия/восстановление/питание
 *               впереди, фото и тренды остаются, рекомендации — только
 *               критичные/предупреждения (без справочных info).
 *
 * Безопасность: `support.depletionWarnings`, `support.conflicts`, `pedRisk`,
 * раздел `ped_risk` и критичные/предупреждающие рекомендации НИКОГДА не
 * вырезаются ни одним шаблоном.
 */
import type {
  ComprehensiveReport,
  ReportRecommendation,
  ReportSection,
} from '../../../engines/comprehensive-report.engine';

export type ReportTemplate = 'full' | 'doctor' | 'coach';

export interface ReportTemplateOption {
  id: ReportTemplate;
  label: string;
  description: string;
}

export const REPORT_TEMPLATES: ReportTemplateOption[] = [
  {
    id: 'full',
    label: 'Полный',
    description: 'Все разделы, фото, тренды и рекомендации в исходном порядке.',
  },
  {
    id: 'doctor',
    label: 'Для врача',
    description: 'Анализы, риски, давление, симптомы и рекомендации с заметками; без фото и трендов.',
  },
  {
    id: 'coach',
    label: 'Для тренера',
    description: 'Тренировки, вес, восстановление, поддержка, фото и тренды; рекомендации — только по безопасности.',
  },
];

export const DEFAULT_REPORT_TEMPLATE: ReportTemplate = 'full';

export function isReportTemplate(value: unknown): value is ReportTemplate {
  return value === 'full' || value === 'doctor' || value === 'coach';
}

export function resolveReportTemplate(value: unknown): ReportTemplate | null {
  return isReportTemplate(value) ? value : null;
}

export function reportTemplateLabel(template: ReportTemplate): string {
  const found = REPORT_TEMPLATES.find((t) => t.id === template);
  return found ? found.label : 'Полный';
}

export function reportTemplateDescription(template: ReportTemplate): string {
  const found = REPORT_TEMPLATES.find((t) => t.id === template);
  return found ? found.description : '';
}

/** Приоритетный порядок разделов для шаблонов (неизвестные разделы идут в конец). */
const SECTION_ORDER: Record<Exclude<ReportTemplate, 'full'>, string[]> = {
  doctor: [
    'labs',
    'risks',
    'ped_risk',
    'blood_pressure',
    'symptoms',
    'course',
    'recovery',
    'nutrition',
    'anthropometry',
    'training',
  ],
  coach: [
    'training',
    'anthropometry',
    'recovery',
    'nutrition',
    'course',
    'risks',
    'ped_risk',
    'blood_pressure',
    'symptoms',
    'labs',
  ],
};

function cloneSection(section: ReportSection): ReportSection {
  return {
    ...section,
    metrics: Array.isArray(section.metrics) ? section.metrics.map((m) => ({ ...m })) : [],
  };
}

function orderSections(sections: ReportSection[] | undefined, template: ReportTemplate): ReportSection[] {
  const list = Array.isArray(sections) ? sections : [];
  if (template === 'full') return list.map(cloneSection);
  const order = SECTION_ORDER[template];
  const rank = new Map(order.map((id, i) => [id, i]));
  return list
    .map((section, index) => ({ section, index }))
    .sort((a, b) => {
      const ra = rank.has(a.section.id) ? (rank.get(a.section.id) as number) : order.length;
      const rb = rank.has(b.section.id) ? (rank.get(b.section.id) as number) : order.length;
      return ra - rb || a.index - b.index;
    })
    .map(({ section }) => cloneSection(section));
}

function priorityRank(priority: ReportRecommendation['priority'] | string | undefined): number {
  if (priority === 'critical') return 0;
  if (priority === 'warning') return 1;
  if (priority === 'info') return 2;
  return 3;
}

function filterAndOrderRecommendations(
  recommendations: ReportRecommendation[] | undefined,
  template: ReportTemplate,
): ReportRecommendation[] {
  const list = Array.isArray(recommendations) ? recommendations : [];
  if (template === 'full') return list.map((r) => ({ ...r }));
  if (template === 'coach') {
    // Справочные info-рекомендации скрываем, но критичные/предупреждения
    // (и записи с неизвестным приоритетом) остаются — безопасность важнее.
    return list
      .filter((r) => r.priority !== 'info')
      .map((r, index) => ({ r, index }))
      .sort((a, b) => priorityRank(a.r.priority) - priorityRank(b.r.priority) || a.index - b.index)
      .map(({ r }) => ({ ...r }));
  }
  return list
    .map((r, index) => ({ r, index }))
    .sort((a, b) => priorityRank(a.r.priority) - priorityRank(b.r.priority) || a.index - b.index)
    .map(({ r }) => ({ ...r }));
}

function cloneSupport(support: ComprehensiveReport['support']): ComprehensiveReport['support'] {
  if (!support) return support;
  const course = support.course;
  const schedule = support.schedule;
  return {
    ...support,
    course: course
      ? {
          ...course,
          substances: Array.isArray(course.substances) ? course.substances.map((s) => ({ ...s })) : [],
        }
      : course,
    schedule: schedule
      ? {
          morning: Array.isArray(schedule.morning) ? schedule.morning.map((x) => ({ ...x })) : [],
          afternoon: Array.isArray(schedule.afternoon) ? schedule.afternoon.map((x) => ({ ...x })) : [],
          evening: Array.isArray(schedule.evening) ? schedule.evening.map((x) => ({ ...x })) : [],
        }
      : schedule,
    supplements: Array.isArray(support.supplements) ? support.supplements.map((s) => ({ ...s })) : [],
    medications: Array.isArray(support.medications) ? support.medications.map((m) => ({ ...m })) : [],
    monitoring: Array.isArray(support.monitoring) ? support.monitoring.map((m) => ({ ...m })) : [],
    pillBurden: support.pillBurden ? { ...support.pillBurden } : support.pillBurden,
    // Предупреждения о дефицитах и конфликты — безопасность, копируем как есть.
    depletionWarnings: Array.isArray(support.depletionWarnings) ? support.depletionWarnings.map((w) => ({ ...w })) : [],
    conflicts: Array.isArray(support.conflicts) ? support.conflicts.map((c) => ({ ...c })) : [],
  };
}

function cloneTrends(trends: ComprehensiveReport['trends']): ComprehensiveReport['trends'] {
  if (!trends) return trends;
  return {
    weightWeekly: Array.isArray(trends.weightWeekly) ? trends.weightWeekly.map((x) => ({ ...x })) : [],
    hrvWeekly: Array.isArray(trends.hrvWeekly) ? trends.hrvWeekly.map((x) => ({ ...x })) : [],
    volumeWeekly: Array.isArray(trends.volumeWeekly) ? trends.volumeWeekly.map((x) => ({ ...x })) : [],
    riskWeekly: Array.isArray(trends.riskWeekly) ? trends.riskWeekly.map((x) => ({ ...x })) : [],
  };
}

/**
 * Собрать клон отчёта под выбранный шаблон. Исходный объект не мутируется.
 * Все разделы и предупреждения безопасности сохраняются; шаблон меняет
 * порядок/фильтр необязательных блоков (фото, тренды, info-рекомендации).
 */
export function applyReportTemplate(report: ComprehensiveReport, template: ReportTemplate): ComprehensiveReport {
  const t = isReportTemplate(template) ? template : DEFAULT_REPORT_TEMPLATE;
  const photos =
    t === 'doctor' ? [] : Array.isArray(report.photos) ? report.photos.map((p) => ({ ...p })) : report.photos;
  const trends = t === 'doctor' ? undefined : cloneTrends(report.trends);
  return {
    ...report,
    meta: report.meta
      ? {
          ...report.meta,
          cyclePhase: report.meta.cyclePhase ? { ...report.meta.cyclePhase } : report.meta.cyclePhase,
        }
      : report.meta,
    sections: orderSections(report.sections, t),
    support: cloneSupport(report.support),
    recommendations: filterAndOrderRecommendations(report.recommendations, t),
    pedRisk: report.pedRisk
      ? { ...report.pedRisk, subs: Array.isArray(report.pedRisk.subs) ? [...report.pedRisk.subs] : report.pedRisk.subs }
      : report.pedRisk,
    trends,
    photos,
  };
}
