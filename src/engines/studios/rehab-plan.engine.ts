/**
 * rehab-plan.engine.ts — D-15: 4-недельный шаблон ЛФК (без сети, детерминированно).
 *
 * Строит общий шаблон самостоятельных занятий на 28 календарных дней:
 *  - 4 недели × 7 дней; тренировки в дни 1/3/5, отдых — 2/4/6/7 (дни отдыха между
 *    силовыми днями);
 *  - плавная прогрессия объёма от недели 1 к неделе 4 (подходы, повторы, время
 *    удержания) — это шаблонная градуировка, а не медицинские нормы и не дозировка;
 *  - наборы упражнений по областям (колено, плечо, спина, голеностоп, таз/бедро,
 *    шея): изометрия, лёгкая амплитуда, растяжка; без названий лекарств и дозировок;
 *  - даты старта/конца и дата каждого дня считаются через `core/local-date`
 *    (локальный календарь, без UTC-сдвига);
 *  - `rehabPlanToText` и `rehabPlanToCsv` — текстовый/CSV-экспорт без сети.
 *
 * План — справочный ориентир, не диагноз и не лечение; при усилении боли нужно
 * прекратить занятия и обратиться к врачу.
 *
 * @module rehab-plan-engine
 */

import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';

export const REHAB_PLAN_WEEKS = 4;
export const REHAB_PLAN_DAYS_PER_WEEK = 7;
export const REHAB_PLAN_TOTAL_DAYS = REHAB_PLAN_WEEKS * REHAB_PLAN_DAYS_PER_WEEK;

export const REHAB_LEVELS = ['gentle', 'standard'] as const;
export type RehabLevel = (typeof REHAB_LEVELS)[number];

export const REHAB_REGIONS = ['knee', 'shoulder', 'back', 'ankle', 'hip', 'neck'] as const;
export type RehabRegion = (typeof REHAB_REGIONS)[number];

export const REHAB_LEVEL_LABEL_RU: Record<RehabLevel, string> = {
  gentle: 'Щадящий',
  standard: 'Стандартный',
};

export const REHAB_REGION_LABEL_RU: Record<RehabRegion, string> = {
  knee: 'Колено',
  shoulder: 'Плечо',
  back: 'Спина',
  ankle: 'Голеностоп',
  hip: 'Таз / бедро',
  neck: 'Шея',
};

export interface RehabPlanItem {
  name: string;
  sets?: number;
  reps?: string;
  holdSec?: number;
  note?: string;
}

export interface RehabPlanDay {
  /** День внутри недели: 1…7. */
  day: number;
  title: string;
  items: RehabPlanItem[];
  rest: boolean;
}

export interface RehabPlanWeek {
  week: number;
  focus: string;
  days: RehabPlanDay[];
  cautions: string[];
}

export interface RehabPlan {
  id: string;
  name: string;
  level: RehabLevel;
  region: RehabRegion;
  startDate: string;
  endDate: string;
  weeks: RehabPlanWeek[];
  disclaimer: string;
}

export interface BuildRehabPlanOpts {
  level: RehabLevel;
  region?: RehabRegion;
  startDate: string;
}

export const REHAB_PLAN_DISCLAIMER =
  'Шаблон ЛФК — справочный ориентир для самостоятельных занятий, не диагноз, не медицинское назначение и не лечение. При усилении боли, отёке, онемении или ухудшении самочувствия остановитесь и обратитесь к врачу.';

export const REHAB_PLAN_CSV_HEADER =
  'неделя,день,дата,заголовок,отдых,упражнение,подходы,повторы,удержание_сек,заметка';

type ExerciseKind = 'reps' | 'hold' | 'stretch';

interface ExerciseTemplate {
  name: string;
  kind: ExerciseKind;
  /** Базовое значение на неделе 1 (повторы или секунды удержания). */
  base: number;
  /** Прибавка за каждую следующую неделю. */
  step: number;
  note: string;
}

interface RegionTemplate {
  exercises: ExerciseTemplate[];
}

const SETS_BY_LEVEL: Record<RehabLevel, readonly number[]> = {
  gentle: [2, 2, 3, 3],
  standard: [2, 3, 3, 4],
};

const TRAINING_DAYS: readonly number[] = [1, 3, 5];

const WEEK_FOCUS: readonly string[] = [
  'Освоение техники и привыкание к нагрузке',
  'Плавное увеличение объёма',
  'Стабильный объём и контроль дыхания',
  'Закрепление привычки без форсирования',
];

const BASE_CAUTIONS: readonly string[] = [
  'При усилении боли прекратить и обратиться к врачу.',
  'Это не диагноз: план — общий ориентир для самостоятельных занятий, не лечение.',
  'Занимайтесь без резких рывков и не через боль; при отёке или ухудшении самочувствия остановитесь.',
];

const WEEK_CAUTIONS: readonly string[] = [
  'Первую неделю работайте в комфортной амплитуде и следите за самочувствием.',
  'Если упражнение даётся тяжело, останьтесь на объёме предыдущей недели.',
  'Не увеличивайте нагрузку, если пропустили тренировки — вернитесь к прошлому объёму.',
  'Прогресс оценивайте по самочувствию, а не по цифрам: при боли остановитесь.',
];

const REGION_TEMPLATES: Record<RehabRegion, RegionTemplate> = {
  knee: {
    exercises: [
      {
        name: 'Изометрия разгибания колена',
        kind: 'hold',
        base: 10,
        step: 2,
        note: 'Сидеть ровно, носок на себя; держать без боли',
      },
      {
        name: 'Подъём прямой ноги лёжа',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Медленно, без рывка, поясница прижата',
      },
      {
        name: 'Полуприсед у опоры',
        kind: 'reps',
        base: 6,
        step: 2,
        note: 'Держитесь за опору, колени по линии стоп, лёгкая амплитуда',
      },
      {
        name: 'Растяжка задней поверхности бедра',
        kind: 'stretch',
        base: 20,
        step: 5,
        note: 'Сидеть с ровной спиной, тянуться до натяжения, не до боли',
      },
    ],
  },
  shoulder: {
    exercises: [
      {
        name: 'Изометрия отведения плеча у стены',
        kind: 'hold',
        base: 8,
        step: 2,
        note: 'Локоть слегка согнут, давить на стену без боли',
      },
      {
        name: 'Маятник рукой в наклоне',
        kind: 'reps',
        base: 10,
        step: 2,
        note: 'Корпус с опорой, рука расслаблена, амплитуда лёгкая',
      },
      {
        name: 'Сведение лопаток у стены',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Стоя у стены, свести лопатки и вернуться без рывков',
      },
      {
        name: 'Растяжка плеча перед грудью',
        kind: 'stretch',
        base: 20,
        step: 5,
        note: 'Тянуть мягко до натяжения, не через боль',
      },
    ],
  },
  back: {
    exercises: [
      {
        name: 'Удержание нейтральной спины лёжа',
        kind: 'hold',
        base: 10,
        step: 2,
        note: 'Лёжа на спине, колени согнуты, поясница мягко прижата; дышать ровно',
      },
      {
        name: 'Подъём таза лёжа (лёгкий мост)',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Опора на стопы и лопатки, без прогиба в пояснице',
      },
      {
        name: '«Птица-собака» на четвереньках',
        kind: 'reps',
        base: 6,
        step: 2,
        note: 'Поднимать противоположные руку и ногу, не разворачивая таз',
      },
      {
        name: 'Растяжка поясницы лёжа',
        kind: 'stretch',
        base: 20,
        step: 5,
        note: 'Мягко подтянуть колени к груди, дышать ровно',
      },
    ],
  },
  ankle: {
    exercises: [
      {
        name: 'Изометрия подъёма стопы у стены',
        kind: 'hold',
        base: 8,
        step: 2,
        note: 'Стопа давит на стену без движения, без боли',
      },
      {
        name: 'Подъём на носки у опоры',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Медленно вверх и вниз, держитесь за опору',
      },
      {
        name: 'Сгибание и разгибание стопы сидя',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Плавно, в комфортной амплитуде, без резких движений',
      },
      {
        name: 'Растяжка голени у стены',
        kind: 'stretch',
        base: 20,
        step: 5,
        note: 'Пятка на полу, колено мягко вперёд, до натяжения',
      },
    ],
  },
  hip: {
    exercises: [
      {
        name: 'Изометрия отведения бедра лёжа',
        kind: 'hold',
        base: 8,
        step: 2,
        note: 'Лёжа на боку, давить бедром вверх без движения, таз ровно',
      },
      {
        name: 'Отведение бедра лёжа на боку',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Медленно, не разворачивая таз',
      },
      {
        name: 'Подъём таза лёжа (лёгкий мост)',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Стопы на ширине таза, без прогиба в пояснице',
      },
      {
        name: 'Растяжка сгибателей бедра у опоры',
        kind: 'stretch',
        base: 20,
        step: 5,
        note: 'Полувыпад у опоры, таз мягко вперёд, без прогиба',
      },
    ],
  },
  neck: {
    exercises: [
      {
        name: 'Изометрия поворота головы с лёгким сопротивлением',
        kind: 'hold',
        base: 8,
        step: 2,
        note: 'Давить головой на ладонь без движения, усилие небольшое',
      },
      {
        name: 'Втягивание подбородка сидя',
        kind: 'reps',
        base: 8,
        step: 2,
        note: 'Сидеть ровно, мягко втянуть подбородок и вернуться',
      },
      {
        name: 'Повороты головы в стороны',
        kind: 'reps',
        base: 6,
        step: 2,
        note: 'Медленно, в комфортном диапазоне, без боли',
      },
      {
        name: 'Растяжка боковой поверхности шеи',
        kind: 'stretch',
        base: 15,
        step: 5,
        note: 'Мягкий наклон в сторону, плечо опущено, без боли',
      },
    ],
  },
};

function normalizeLevel(value: unknown): RehabLevel {
  return value === 'standard' ? 'standard' : 'gentle';
}

function normalizeRegion(value: unknown): RehabRegion {
  return typeof value === 'string' && (REHAB_REGIONS as readonly string[]).includes(value)
    ? (value as RehabRegion)
    : 'back';
}

function levelOffset(level: RehabLevel, kind: ExerciseKind): number {
  if (level === 'gentle') return 0;
  return kind === 'reps' ? 2 : 5;
}

function buildItem(template: ExerciseTemplate, level: RehabLevel, weekIndex: number): RehabPlanItem {
  const value = template.base + levelOffset(level, template.kind) + template.step * weekIndex;
  const sets = template.kind === 'stretch' ? 1 : SETS_BY_LEVEL[level][weekIndex];
  if (template.kind === 'reps') {
    return { name: template.name, sets, reps: String(value), note: template.note };
  }
  return { name: template.name, sets, holdSec: value, note: template.note };
}

function cautionsForWeek(weekIndex: number): string[] {
  return [...BASE_CAUTIONS, WEEK_CAUTIONS[weekIndex]];
}

/** Дата конкретного дня плана (локальный календарь); невалидный старт → пустая строка. */
export function rehabPlanDayDate(startDate: string, week: number, day: number): string {
  if (!isIsoDate(startDate)) return '';
  const safeWeek = Number.isFinite(week) ? Math.max(1, Math.round(week)) : 1;
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.round(day)) : 1;
  return shiftIsoDate(startDate, (safeWeek - 1) * REHAB_PLAN_DAYS_PER_WEEK + (safeDay - 1));
}

/**
 * Собрать 4-недельный шаблон ЛФК. Детерминирован для валидной даты старта;
 * неизвестный уровень/область сводятся к «щадящий»/«спина», невалидная дата — к сегодняшней.
 */
export function buildRehabPlan4Week(opts: BuildRehabPlanOpts): RehabPlan {
  const level = normalizeLevel(opts?.level);
  const region = normalizeRegion(opts?.region);
  const startDate = typeof opts?.startDate === 'string' && isIsoDate(opts.startDate) ? opts.startDate : localIsoDate();
  const endDate = shiftIsoDate(startDate, REHAB_PLAN_TOTAL_DAYS - 1);
  const template = REGION_TEMPLATES[region];
  const trainingDaySet = new Set(TRAINING_DAYS);

  const weeks: RehabPlanWeek[] = [];
  for (let w = 0; w < REHAB_PLAN_WEEKS; w += 1) {
    const days: RehabPlanDay[] = [];
    for (let d = 1; d <= REHAB_PLAN_DAYS_PER_WEEK; d += 1) {
      if (!trainingDaySet.has(d)) {
        days.push({ day: d, title: `День ${d} · Отдых`, items: [], rest: true });
        continue;
      }
      days.push({
        day: d,
        title: `День ${d} · Основной блок`,
        items: template.exercises.map((ex) => buildItem(ex, level, w)),
        rest: false,
      });
    }
    weeks.push({ week: w + 1, focus: WEEK_FOCUS[w], days, cautions: cautionsForWeek(w) });
  }

  return {
    id: `rehab-${region}-${level}-${startDate}`,
    name: `ЛФК на 4 недели · ${REHAB_REGION_LABEL_RU[region]} · ${REHAB_LEVEL_LABEL_RU[level]}`,
    level,
    region,
    startDate,
    endDate,
    weeks,
    disclaimer: REHAB_PLAN_DISCLAIMER,
  };
}

function fmtDateRu(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function fmtItemAmount(item: RehabPlanItem): string {
  const sets = typeof item.sets === 'number' && Number.isFinite(item.sets) ? Math.max(0, Math.round(item.sets)) : 0;
  if (typeof item.holdSec === 'number' && Number.isFinite(item.holdSec) && item.holdSec > 0) {
    return `${sets} × ${item.holdSec} с`;
  }
  if (item.reps) return `${sets} × ${item.reps}`;
  return sets > 0 ? `${sets} подх.` : '';
}

function collectCautions(plan: RehabPlan): string[] {
  const out: string[] = [];
  for (const week of plan.weeks) {
    for (const caution of week.cautions) {
      if (!out.includes(caution)) out.push(caution);
    }
  }
  return out;
}

/** Текстовый экспорт плана (для копирования/печати), без сети. */
export function rehabPlanToText(plan: RehabPlan): string {
  const lines: string[] = [];
  lines.push(plan.name);
  lines.push(`Период: ${fmtDateRu(plan.startDate)} — ${fmtDateRu(plan.endDate)}`);
  lines.push(`Область: ${REHAB_REGION_LABEL_RU[plan.region]} · уровень: ${REHAB_LEVEL_LABEL_RU[plan.level]}`);
  lines.push('');
  for (const week of plan.weeks) {
    lines.push(`Неделя ${week.week} из ${REHAB_PLAN_WEEKS} · ${week.focus}`);
    for (const day of week.days) {
      const date = rehabPlanDayDate(plan.startDate, week.week, day.day);
      lines.push(`  ${day.title} (${fmtDateRu(date)})`);
      if (day.rest) {
        lines.push('    - Отдых: без силовых упражнений, восстановление.');
        continue;
      }
      for (const item of day.items) {
        const amount = fmtItemAmount(item);
        const suffix = item.note ? `. ${item.note}` : '';
        lines.push(`    - ${item.name}${amount ? ` — ${amount}` : ''}${suffix}`);
      }
    }
    lines.push('');
  }
  lines.push('Меры предосторожности:');
  for (const caution of collectCautions(plan)) lines.push(`  - ${caution}`);
  lines.push('');
  lines.push(`Важно: ${plan.disclaimer}`);
  return lines.join('\n');
}

function csvCell(value: string | number | undefined | null): string {
  const s = value == null ? '' : String(value);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV-экспорт плана (по строке на упражнение; день отдыха — одна строка), без сети. */
export function rehabPlanToCsv(plan: RehabPlan): string {
  const rows: string[] = [REHAB_PLAN_CSV_HEADER];
  for (const week of plan.weeks) {
    for (const day of week.days) {
      const date = rehabPlanDayDate(plan.startDate, week.week, day.day);
      if (day.rest || day.items.length === 0) {
        rows.push([week.week, day.day, date, day.title, 'да', '', '', '', '', ''].map(csvCell).join(','));
        continue;
      }
      for (const item of day.items) {
        rows.push(
          [
            week.week,
            day.day,
            date,
            day.title,
            'нет',
            item.name,
            item.sets ?? '',
            item.reps ?? '',
            item.holdSec ?? '',
            item.note ?? '',
          ]
            .map(csvCell)
            .join(','),
        );
      }
    }
  }
  return rows.join('\n');
}
