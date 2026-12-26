/**
 * arm-competition-prep.engine.ts — весогонка + календарь + ноги-якорь (эпик H)
 * + день старта (wave 9: meet-day чек-лист/план).
 *
 * Весогонка: 0.5-0.75%/нед к потолку WAF-категории (пол-флор как contest-prep:
 * женский темп мягче). Календарь: дата старта → недели до пика → фаза.
 * Ноги-якорь: StrengthLog требует тяжёлые ноги для side-устойчивости —
 * мини-блок 1×/нед вместо заглушки LegsCore.
 *
 * Meet-day (wave 9): организационные напоминания по WAF 2026 (разд. 1.4 —
 * взвешивание в ноль без скидки на одежду, 1.4.2 — окно 24–30 ч до первого дня
 * старта, 1.4.6 — максимум одна весовая выше, 1.4.7 — мульти-зачёт, 1.5 — возраст
 * по календарному году) + существующие ARM-движки (arm-warmup, arm-contest-sim,
 * arm-pain-monitor). Это практика/организация, НЕ медицинская рекомендация:
 * никаких манипуляций водой/натрием, агрессивная сгонка — только под наблюдением
 * врача/диетолога.
 *
 * P2 #14 (2026-12): contest-prep вода/натрий/поза — по результату research-проверки
 * добавлены только предупреждения и проверенные ссылки (`ARM_CONTEST_PREP_NO_PROTOCOL_NOTE`,
 * `ARM_CONTEST_PREP_EVIDENCE_NOTES`): протоколов water loading / sodium loading or
 * restriction / сауны / диуретиков и новых числовых «норм» приложение НЕ даёт.
 */

import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../core/local-date';
import { WAF_WEIGH_IN_WINDOW_HOURS, wafAgeGroupFor, wafMultiEntryNote, type WafParaClass } from './arm-waf.engine';
import { buildArmWarmup } from './arm-warmup.engine';
import { assessArmWeightCut, type ArmWeightCutGuardResult } from './arm-weight-cut-guard.engine';

export interface WeightCutPlan {
  startKg: number;
  targetKg: number;
  lossKg: number;
  weeksOut: number;
  ratePctPerWeek: number; // факт
  targetRatePctPerWeek: number; // цель
  status: 'on_track' | 'too_fast' | 'too_slow' | 'no_data' | 'blocked_minor' | 'blocked_unsafe';
  weeklyLossKg: number;
  note: string;
  /** P0-2: safety-гейт весогонки (возраст <18, запрещённые методы), если передан возраст/методы. */
  guard?: ArmWeightCutGuardResult;
}

/**
 * Целевой темп сгонки приложения: 0.5%/нед (М) / 0.4%/нед (Ж) — практика
 * приложения, НЕ медицинская норма (ARM-специфичных РКИ нет; NATA 2011 —
 * >1.5% массы тела/нед чрезмерно, см. `ARM_CONTEST_PREP_EVIDENCE_NOTES`).
 */
export function targetCutRate(sex: string): number {
  return (sex || '').toLowerCase() === 'female' ? 0.4 : 0.5;
}

export function planWeightCut(input: {
  startKg?: number;
  targetKg?: number;
  weeksOut?: number | null;
  sex?: string;
  ageYears?: number;
  methods?: readonly string[];
  supervisedByDoctor?: boolean;
  guardianConsent?: boolean;
  plannedRatePctPerWeek?: number;
}): WeightCutPlan {
  const start = Number(input.startKg ?? 0);
  const target = Number(input.targetKg ?? 0);
  const rawWeeks: unknown = input.weeksOut;
  const parsedWeeks = rawWeeks === null || rawWeeks === undefined || rawWeeks === '' ? Number.NaN : Number(rawWeeks);
  const weeks = Number.isFinite(parsedWeeks) && parsedWeeks > 0 ? Math.max(1, Math.round(parsedWeeks)) : 0;
  const targetRate = targetCutRate(input.sex || 'male');
  const weightCutPossible = Number.isFinite(start) && Number.isFinite(target) && start > target;
  const wantsGuard =
    input.ageYears != null ||
    (Array.isArray(input.methods) && input.methods.length > 0) ||
    input.supervisedByDoctor != null ||
    input.guardianConsent != null ||
    input.plannedRatePctPerWeek != null;
  const guard = wantsGuard
    ? assessArmWeightCut({
        ageYears: input.ageYears,
        sex: input.sex || 'male',
        startWeightKg: start || null,
        targetWeightKg: target || null,
        weeksUntilWeighIn: weeks || null,
        plannedRatePctPerWeek: input.plannedRatePctPerWeek,
        methods: input.methods,
        supervisedByDoctor: input.supervisedByDoctor,
        guardianConsent: input.guardianConsent,
      })
    : undefined;
  const withGuard = (plan: WeightCutPlan): WeightCutPlan => {
    if (!guard) return plan;
    if (guard.status === 'blocked_minor' || guard.status === 'blocked_unsafe') {
      return {
        ...plan,
        status: guard.status,
        note: `${guard.label}${guard.blockedReasons.length ? ` — ${guard.blockedReasons[0]}` : ''}`,
        guard,
      };
    }
    return { ...plan, guard };
  };
  if (!weightCutPossible || weeks <= 0) {
    return withGuard({
      startKg: start || 0,
      targetKg: target || 0,
      lossKg: 0,
      weeksOut: weeks,
      ratePctPerWeek: 0,
      targetRatePctPerWeek: targetRate,
      status: 'no_data',
      weeklyLossKg: 0,
      note: !weightCutPossible
        ? 'Нет сгонки: вес уже в категории или некорректные данные.'
        : 'Сгонка не рассчитана: нет срока сгонки — дата старта не задана.',
    });
  }
  const lossKg = Math.round((start - target) * 10) / 10;
  const weeklyLossKg = Math.round((lossKg / weeks) * 100) / 100;
  const ratePctPerWeek = Math.round((weeklyLossKg / start) * 100 * 100) / 100;
  let status: WeightCutPlan['status'] = 'on_track';
  if (ratePctPerWeek > targetRate * 1.3) status = 'too_fast';
  else if (ratePctPerWeek < targetRate * 0.55) status = 'too_slow';
  const note =
    status === 'too_fast'
      ? `Темп ${ratePctPerWeek}%/нед выше цели ${targetRate}% — риск силы, добавить ккал.`
      : status === 'too_slow'
        ? `Темп ${ratePctPerWeek}%/нед ниже цели — не успеете, начать раньше.`
        : `Сгонка ${lossKg} кг за ${weeks} нед (−${weeklyLossKg} кг/нед, ${ratePctPerWeek}%/нед) — в плане.`;
  return withGuard({
    startKg: start,
    targetKg: target,
    lossKg,
    weeksOut: weeks,
    ratePctPerWeek,
    targetRatePctPerWeek: targetRate,
    status,
    weeklyLossKg,
    note,
  });
}

/**
 * Недель до старта по датам (ISO). `null` — дата старта не задана/некорректна
 * (или некорректна дата отсчёта) — честное «нет данных», без фейкового пика.
 *
 * 2026-12 (P3 #19): без молчаливого клампа к 1. Для валидной даты старта:
 *  - в будущем → ceil(разница / 7 дней), минимум 1;
 *  - сегодня или в прошлом (diff <= 0) → детерминированный 0 (не 1).
 * Потребители (arm-builder, arm-pro-integration, ArmAutoConstructor) сами
 * проверяют будущность даты/`> 0`, поэтому их контракт сохранён; `planWeightCut`
 * с `weeksOut: 0` честно отдаёт `no_data`.
 */
export function weeksUntilStart(fromIso?: string, startIso?: string): number | null {
  try {
    // 26.10.2026 было→стало: `new Date('YYYY-MM-DD')` = UTC-полночь, в UTC+X
    // недели округлялись на +1. Date-only — локальная дата (канон), таймстемп — как есть.
    // 2026-12: валидность календарной даты проверяется (parseMeetDayInstant), а
    // отсутствующая/битая дата старта даёт null, а не «1 неделя до старта».
    const fromRaw = fromIso !== undefined && fromIso !== null ? String(fromIso).trim() : '';
    const toRaw = startIso !== undefined && startIso !== null ? String(startIso).trim() : '';
    const from = fromRaw !== '' ? parseMeetDayInstant(fromRaw) : new Date();
    const to = toRaw !== '' ? parseMeetDayInstant(toRaw) : null;
    if (!from || !to || !Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) return null;
    // Волна 21 (review): date-only считаем календарными днями через UTC-компоненты,
    // чтобы переход на зимнее/летнее время не давал 169ч → ceil 2 вместо 1.
    // Если дата отсчёта не задана, а старт — date-only, берём локальную дату
    // (без времени), чтобы не ловить DST-сдвиг в миллисекундной разнице.
    const fromDateOnly = fromRaw !== '' ? fromRaw : localIsoDate();
    if (/^\d{4}-\d{2}-\d{2}$/.test(fromDateOnly) && /^\d{4}-\d{2}-\d{2}$/.test(toRaw)) {
      const [fy, fm, fd] = fromDateOnly.split('-').map(Number);
      const [ty, tm, td] = toRaw.split('-').map(Number);
      const dayDiff = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
      if (!(dayDiff > 0)) return 0;
      return Math.ceil(dayDiff / 7);
    }
    const diffMs = to.getTime() - from.getTime();
    if (!(diffMs > 0)) return 0;
    return Math.ceil(diffMs / (7 * 86400000));
  } catch {
    return null;
  }
}

/** Фаза подготовки по неделям до старта: >8 база, 4-8 сила, 2-3 тейпер, 1 пик. */
export function prepPhaseForWeeksOut(weeksOut: number): 'base' | 'strength' | 'taper' | 'peak' {
  if (weeksOut <= 1) return 'peak';
  if (weeksOut <= 3) return 'taper';
  if (weeksOut <= 8) return 'strength';
  return 'base';
}

export interface LegsAnchorExercise {
  id: string;
  name: string;
  sets: number;
  reps: string;
}

/** Ноги-якорь 1×/нед: присед + тяга + фермер (side-устойчивость, не быть «тряпкой»). */
export function legsAnchorBlock(level: string): LegsAnchorExercise[] {
  const lvl = (level || '').toLowerCase();
  const sets = lvl === 'beginner' ? 3 : lvl === 'intermediate' ? 4 : 5;
  return [
    { id: 'back_squat_anchor', name: 'Присед со штангой (якорь)', sets, reps: '5-8' },
    { id: 'deadlift_anchor', name: 'Становая (якорь)', sets: sets - 1, reps: '3-5' },
    { id: 'farmer_carry_anchor', name: 'Фермерская прогулка (якорь)', sets: 3, reps: '30-40м' },
  ];
}

/* ── День старта (meet-day, wave 9) ───────────────────────────────────────── */

export type ArmMeetDayPhase = 'week' | 'day_before' | 'weigh_in' | 'warmup' | 'table';

export interface ArmMeetDayChecklistItem {
  id: string;
  phase: ArmMeetDayPhase;
  text: string;
  source: string;
}

/**
 * Явная граница модели (P2 #14): приложение не даёт протоколов water loading /
 * sodium loading or restriction / сауны / диуретиков; манипуляции водой/натрием —
 * только под наблюдением врача/квалифицированного спортивного диетолога; для
 * армрестлинга их польза не доказана (ARM-специфичных РКИ нет).
 */
export const ARM_CONTEST_PREP_NO_PROTOCOL_NOTE =
  'Приложение не даёт протоколов water loading, sodium loading/restriction, сауны и диуретиков. Любые манипуляции водой/натрием — только под наблюдением врача/диетолога (квалифицированного спортивного диетолога); для армрестлинга их польза не доказана (ARM-специфичных РКИ нет).';

export type ArmContestPrepEvidenceTopic =
  'weight_cut' | 'hydration' | 'dehydration' | 'hyponatremia' | 'recovery' | 'pose';

export interface ArmContestPrepEvidenceNote {
  id: string;
  topic: ArmContestPrepEvidenceTopic;
  citation: string;
  pmid?: string;
  doi?: string;
  /** Проверенный тезис источника (факт/число с ссылкой), не протокол. */
  thesis: string;
  /** Что приложение делает/не делает на основании тезиса (без доз и протоколов). */
  appRule: string;
}

/**
 * Проверенные ссылки и краткие тезисы для contest-prep (P2 #14, research 2026-12-19).
 * Только предупреждения/практика: приложение НЕ выдаёт протоколов воды, натрия,
 * сауны или диуретиков и не задаёт новых числовых «норм» — числа ниже являются
 * фактами источников (пороги/эффекты), а не назначением.
 *
 * UI-подключение (вне этого движка): карточка meet-day / contest-prep в
 * `ArmRulebookPanel` / `ArmliftingDiagnosticsHub` / `ArmAutoConstructor` может
 * вывести `ARM_CONTEST_PREP_NO_PROTOCOL_NOTE` и список `ARM_CONTEST_PREP_EVIDENCE_NOTES`.
 */
export const ARM_CONTEST_PREP_EVIDENCE_NOTES: readonly ArmContestPrepEvidenceNote[] = [
  {
    id: 'helms-2014',
    topic: 'weight_cut',
    citation: 'Helms 2014 (контест-подготовка; не ARM-специфичный источник)',
    doi: '10.1186/1550-2783-11-20',
    pmid: '24864135',
    thesis:
      'Общая ссылка-предупреждение из дисклеймера; ARM-специфичных РКИ по манипуляциям водой/натрием нет, протоколы из источника не выводятся.',
    appRule:
      'Приложение не даёт протоколов воды/натрия/сауны/диуретиков; манипуляции — только под наблюдением врача/квалифицированного спортивного диетолога.',
  },
  {
    id: 'acsm-1996',
    topic: 'hydration',
    citation: 'ACSM 1996',
    pmid: '8926865',
    thesis: 'Общая ссылка-предупреждение из дисклеймера; конкретные протоколы воды/электролитов не переносятся.',
    appRule: 'Общая практика «пить как обычно/по жажде, небольшими порциями»; персональные схемы — не в приложении.',
  },
  {
    id: 'nata-2011',
    topic: 'weight_cut',
    citation: 'NATA 2011',
    doi: '10.4085/1062-6050-46.3.322',
    pmid: '21669104',
    thesis: 'Темп >1.5% массы тела/нед — чрезмерный/указывает на дегидратацию или небезопасные практики (NATA 2011).',
    appRule:
      'Целевой темп приложения 0.5%/нед (М) / 0.4%/нед (Ж) — практика, не медицинская норма (ARM-специфичных РКИ нет); более быстрый темп — предупреждение, а не повод ускорять.',
  },
  {
    id: 'issn-2025',
    topic: 'weight_cut',
    citation: 'ISSN 2025',
    doi: '10.1080/15502783.2025.2467909',
    pmid: '40059405',
    thesis: 'Общая ссылка-предупреждение из дисклеймера; ARM-специфичных протоколов воды/натрия не добавляет.',
    appRule: 'Не реализуются протоколы water loading / sodium loading/restriction / сауны / диуретиков.',
  },
  {
    id: 'acsm-2007',
    topic: 'hydration',
    citation: 'ACSM 2007',
    pmid: '17277604',
    thesis:
      'Во время нагрузки не допускать потери >2% массы тела от дефицита воды; индивидуальные потребности в жидкости варьируются, персональный план — со спортивным диетологом.',
    appRule:
      'Приложение не задаёт индивидуальный питьевой план и не рассчитывает потери жидкости; только общее предупреждение и направление к спортивному диетологу.',
  },
  {
    id: 'acsm-and-dc-2016',
    topic: 'hydration',
    citation: 'ACSM/AND/DC 2016',
    pmid: '26891166',
    thesis:
      'Индивидуальные потребности в жидкости варьируются; персональный план питания/гидратации — со спортивным диетологом.',
    appRule:
      'Персональные цифры не выдаются; общая практика «по жажде, небольшими порциями» и врач/диетолог при вопросах.',
  },
  {
    id: 'savoie-2015',
    topic: 'dehydration',
    citation: 'Savoie 2015',
    pmid: '26178327',
    thesis:
      'Гипогидратация снижает мышечную силу ~5.5%, выносливость ~8.3%, анаэробную мощность ~5.8%; активное обезвоживание хуже пассивного.',
    appRule: 'Приложение не поощряет активное обезвоживание/агрессивную сгонку; темп выше цели — предупреждение.',
  },
  {
    id: 'eah-consensus-2015',
    topic: 'hyponatremia',
    citation: 'EAH Consensus 2015',
    doi: '10.1097/JSM.0000000000000221',
    pmid: '26102445',
    thesis:
      'Избыток гипотоничной жидкости сверх потерь → дилюционная гипонатриемия (Na <135 ммоль/л; тошнота/головокружение/головная боль/спутанность/судороги); профилактика — пить по жажде, не перегружать водой; это не диагноз, при симптомах — к врачу.',
    appRule:
      'После взвешивания — пить как обычно/по жажде небольшими порциями, не перегружать водой; при симптомах остановиться и обратиться к врачу.',
  },
  {
    id: 'sun-2026',
    topic: 'recovery',
    citation: 'Sun 2026 SR/MA',
    pmid: '42827936',
    thesis:
      'Быстрый набор веса после взвешивания не равен полному восстановлению гидратации/готовности; универсального превосходного протокола восстановления нет.',
    appRule:
      'После взвешивания — привычная еда и питьё по жажде; набор веса ≠ полное восстановление гидратации/готовности.',
  },
  {
    id: 'pose-arm',
    topic: 'pose',
    citation: 'WAF 2026 §5.3.6, §7.1, §8.2; arm-contest-sim.engine.ts; arm-warmup.engine.ts; arm-rulebook.ts',
    thesis:
      '«Поза» в ARM = стойка/хват рефери (процедура старта/фолы, старт в ремне или referee grip по согласию); BB-позирование (минуты/удержания) к армрестлингу не применимо.',
    appRule:
      'Отдельные протоколы позирования/удержаний не добавляются; используются существующие arm-contest-sim / arm-warmup / arm-rulebook.',
  },
];

export const ARM_MEET_DAY_DISCLAIMER = `Практика/организационные напоминания, не медицинская рекомендация. ${ARM_CONTEST_PREP_NO_PROTOCOL_NOTE} Агрессивная сгонка — только под наблюдением врача/диетолога. При признаках обезвоживания/боли/травмы — остановиться и обратиться к врачу. Правила сверяйте с организаторами (WAF 2026). Источники: Helms 2014 (doi:10.1186/1550-2783-11-20, PMID 24864135); ACSM 1996 (PMID 8926865); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104); ISSN 2025 (doi:10.1080/15502783.2025.2467909, PMID 40059405).`;

/**
 * Чек-лист дня старта (WAF 2026 + существующие ARM-движки). Числа не выдуманы:
 * окно 24–30 ч (WAF_WEIGH_IN_WINDOW_HOURS), ноль без скидки на одежду (1.4),
 * одна весовая выше (1.4.6), мульти-зачёт (1.4.7), возраст по календарному году (1.5).
 * Восстановление/питьё — общая спортивная практика без манипуляций водой/натрием.
 */
export const ARM_MEET_DAY_CHECKLIST: ArmMeetDayChecklistItem[] = [
  // ── неделя до старта ────────────────────────────────────────────────────
  {
    id: 'week-weigh-in-window',
    phase: 'week',
    text: 'Сверить с организаторами весовую категорию и время взвешивания: окно 24–30 ч до первого дня старта (не раньше 30 ч и не позже 24 ч).',
    source: 'WAF 2026 Rules, разд. 1.4.2 (взвешивание); сверить с организаторами',
  },
  {
    id: 'week-age-group',
    phase: 'week',
    text: 'Уточнить возрастной зачёт: по WAF 2026 (1.5) возраст считается по календарному году.',
    source: 'WAF 2026 Rules, разд. 1.5 (возраст); сверить с организаторами',
  },
  {
    id: 'week-docs-multi-entry',
    phase: 'week',
    text: 'Проверить документы, заявку и мульти-заявки: по WAF 2026 (1.4.7) набор зачётов зависит от возрастной группы и Para-класса.',
    source: 'WAF 2026 Rules, разд. 1.4.7 (мульти-зачёт); сверить с организаторами',
  },
  {
    id: 'week-weight-plan',
    phase: 'week',
    text: 'Сверить сгонку к потолку категории (planWeightCut): темп приложения — практика, не медицинская норма (ARM-специфичных РКИ нет); оставить запас — вес должен регистрироваться в ноль, без скидки на одежду.',
    source:
      'WAF 2026 Rules, разд. 1.4; arm-competition-prep.engine.ts (planWeightCut); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104): >1.5% массы тела/нед — чрезмерно',
  },
  // ── день перед стартом ──────────────────────────────────────────────────
  {
    id: 'day-before-sleep-food',
    phase: 'day_before',
    text: 'Сон и еда привычные, без новых продуктов и экспериментов; питьё — как обычно, небольшими порциями.',
    source: 'общая спортивная практика (не медицинская рекомендация)',
  },
  {
    id: 'day-before-gear',
    phase: 'day_before',
    text: 'Собрать экипировку по правилам турнира (что разрешено — уточнить у организаторов); магнезию/канифоль и ремень проверить заранее.',
    source:
      'WAF 2026 Rules, разд. 2.1–2.3 (оборудование), сверить с организаторами; arm-contest-sim.engine.ts (checklist)',
  },
  {
    id: 'day-before-check-weight',
    phase: 'day_before',
    text: 'Проверить вес на своих весах: если не укладываетесь в категорию — решить вопрос о переходе максимум на одну весовую выше (1.4.6) до взвешивания.',
    source: 'WAF 2026 Rules, разд. 1.4, 1.4.6; сверить с организаторами',
  },
  {
    id: 'day-before-pain',
    phase: 'day_before',
    text: 'При боли или травме перед стартом — не терпеть: стоп-сигнал и обращение к врачу.',
    source: 'arm-pain-monitor.engine.ts; arm-return-to-load.engine.ts (это не диагноз и не лечение)',
  },
  // ── взвешивание ─────────────────────────────────────────────────────────
  {
    id: 'weigh-in-zero',
    phase: 'weigh_in',
    text: 'Взвешивание в ноль: без одежды и без скидки на одежду — вес регистрируется точно (например, 70 кг → 70.0 кг).',
    source: 'WAF 2026 Rules, разд. 1.4 (взвешивание); сверить с организаторами',
  },
  {
    id: 'weigh-in-jump',
    phase: 'weigh_in',
    text: 'Если не укладываетесь в категорию — по WAF 2026 (1.4.6) можно перейти максимум на одну весовую категорию выше; решить до взвешивания и сверить с организаторами.',
    source: 'WAF 2026 Rules, разд. 1.4.6; сверить с организаторами',
  },
  {
    id: 'weigh-in-refuel',
    phase: 'weigh_in',
    text: 'После взвешивания — пить как обычно/по жажде, небольшими порциями; привычная еда и электролиты; никаких манипуляций водой/натрием и никаких новых продуктов в день старта. Набор веса после взвешивания ≠ полное восстановление гидратации/готовности (Sun 2026, PMID 42827936).',
    source:
      'общая спортивная практика (не медицинская рекомендация); без манипуляций водой/натрием; EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445); Sun 2026 SR/MA (PMID 42827936)',
  },
  {
    id: 'weigh-in-dehydration-stop',
    phase: 'weigh_in',
    text: 'При признаках обезвоживания (головокружение, слабость, тошнота, судороги) или избытка воды/гипонатриемии (головная боль, спутанность) — остановиться и обратиться к врачу.',
    source:
      'общая пометка безопасности (ARM_MEET_DAY_DISCLAIMER); EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445) — не диагноз',
  },
  // ── разминка ────────────────────────────────────────────────────────────
  {
    id: 'warmup-protocol',
    phase: 'warmup',
    text: 'Разминка перед столом: плечи/локти/кисти, изометрия у стола и репетиция 30% ready-go.',
    source: "arm-warmup.engine.ts (buildArmWarmup, kind='table')",
  },
  {
    id: 'warmup-no-new',
    phase: 'warmup',
    text: 'Кисть и локоть — без новых упражнений и новых движений: только знакомая разминка (день старта — не время новинок).',
    source: 'общая спортивная практика (не медицинская рекомендация)',
  },
  {
    id: 'warmup-no-fight',
    phase: 'warmup',
    text: 'На разминке не бороться: только техника и тайминг.',
    source: "arm-warmup.engine.ts (buildArmWarmup, kind='table', note)",
  },
  // ── стол ────────────────────────────────────────────────────────────────
  {
    id: 'table-start-fouls',
    phase: 'table',
    text: 'Репетиция процедуры старта и фолов: set → Ready → Go → Stop, замирание по свистку.',
    source: 'arm-contest-sim.engine.ts (refereeFlow, waf2025FoulChecklist)',
  },
  {
    id: 'table-first-grips',
    phase: 'table',
    text: 'Партнёр и план на первые 2 хватки: вход в свою технику по готовности, без импровизации на столе.',
    source: 'общая спортивная практика; arm-contest-sim.engine.ts (refereeFlow)',
  },
  {
    id: 'table-stop-pain',
    phase: 'table',
    text: 'Стоп-сигнал при боли или травме: резкая или ночная боль — остановиться и обратиться к врачу.',
    source: 'arm-pain-monitor.engine.ts (ARM_PAIN_MONITOR_DISCLAIMER); не диагноз и не лечение',
  },
];

export interface ArmMeetDayInput {
  ageYears?: number;
  sex?: string;
  para?: string;
  weighInIso?: string;
  startIso?: string;
  weightClassKg?: number;
  bodyWeightKg?: number;
}

export interface ArmMeetDayStep {
  id: string;
  phase: ArmMeetDayPhase;
  title: string;
  lines: string[];
}

export interface ArmMeetDayPlanResult {
  steps: ArmMeetDayStep[];
  checklist: typeof ARM_MEET_DAY_CHECKLIST;
  multiEntryNote: string | null;
  weighInWindow: { minHours: number; maxHours: number; note: string };
  warnings: string[];
  disclaimer: string;
}

const MEET_DAY_PHASES: ArmMeetDayPhase[] = ['week', 'day_before', 'weigh_in', 'warmup', 'table'];

const MEET_DAY_PHASE_TITLES: Record<ArmMeetDayPhase, string> = {
  week: 'За неделю до старта',
  day_before: 'День перед стартом',
  weigh_in: 'Взвешивание',
  warmup: 'Разминка перед столом',
  table: 'Стол: старт и схватки',
};

/** Известные Para-классы WAF 2026 (как в arm-waf.engine.ts); неизвестное → 'none'. */
const WAF_PARA_CLASSES = new Set<string>(['none', 'PID', 'PIU', 'PIDH', 'PIUH', 'VI', 'HI', 'CPD', 'CPU']);

const MEET_DAY_DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Локальный разбор даты/таймстемпа; date-only — канон core/local-date (без UTC-сдвига).
 * Календарная часть таймстемпа проверяется отдельно: `new Date('2026-02-31T10:00:00')`
 * молча переносит день в март, поэтому префикс YYYY-MM-DD должен быть реальной датой.
 */
function parseMeetDayInstant(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const iso = value.trim();
  if (!iso) return null;
  if (MEET_DAY_DATE_ONLY.test(iso)) return isIsoDate(iso) ? parseLocalIsoDate(iso) : null;
  if (!isIsoDate(iso.slice(0, 10))) return null;
  const parsed = new Date(iso);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function meetDayPositiveNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

/** Округление часов до 0.1 только для показа; `-0` нормализуется в `0`. */
function formatMeetDayHours(hours: number): string {
  const rounded = Math.round(hours * 10) / 10;
  return String(rounded === 0 ? 0 : rounded);
}

/**
 * План дня старта: шаги по фазам (week → day_before → weigh_in → warmup → table),
 * чек-лист, окно взвешивания 24–30 ч, мульти-зачёт (1.4.7), предупреждения.
 * Детерминированно, безопасен на пустом/битом входе; даты — локальный ISO-канон.
 */
export function buildArmMeetDayPlan(input?: ArmMeetDayInput | null): ArmMeetDayPlanResult {
  const raw: Record<string, unknown> =
    input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const minHours = WAF_WEIGH_IN_WINDOW_HOURS.min;
  const maxHours = WAF_WEIGH_IN_WINDOW_HOURS.max;
  const windowRange = `${minHours}–${maxHours} ч`;
  const warnings: string[] = [];

  const startRaw = typeof raw.startIso === 'string' && raw.startIso.trim() !== '' ? raw.startIso.trim() : null;
  const weighInRaw = typeof raw.weighInIso === 'string' && raw.weighInIso.trim() !== '' ? raw.weighInIso.trim() : null;
  const startDate = startRaw ? parseMeetDayInstant(startRaw) : null;
  const weighInDate = weighInRaw ? parseMeetDayInstant(weighInRaw) : null;
  if (startRaw && !startDate) {
    warnings.push(
      `Дата старта «${startRaw}» некорректна — окно взвешивания ${windowRange} проверьте вручную и сверьте с организаторами.`,
    );
  }
  if (weighInRaw && !weighInDate) {
    warnings.push(
      `Дата взвешивания «${weighInRaw}» некорректна — окно ${windowRange} до старта проверьте вручную и сверьте с организаторами.`,
    );
  }

  let hoursUntilStart: number | null = null;
  if (startDate && weighInDate) {
    // Сырые часы (мс → ч): округляем только для показа. Иначе 23 ч 57 мин
    // проходили как 24.0, 30 ч 03 мин — как 30.0, а взвешивание через 2 мин
    // после старта становилось -0 (где `-0 < 0` ложно).
    hoursUntilStart = (startDate.getTime() - weighInDate.getTime()) / 3600000;
    const h = formatMeetDayHours(hoursUntilStart);
    if (hoursUntilStart < 0) {
      warnings.push(
        `Взвешивание позже старта (${h} ч до старта) — проверьте даты: по WAF 2026 (1.4.2) взвешивание в окне ${windowRange} до первого дня старта; сверьте с организаторами.`,
      );
    } else if (hoursUntilStart < minHours) {
      warnings.push(
        `Взвешивание позже окна: до старта ${h} ч при норме ${windowRange} (WAF 2026, 1.4.2) — уточните время у организаторов.`,
      );
    } else if (hoursUntilStart > maxHours) {
      warnings.push(
        `Взвешивание раньше окна: до старта ${h} ч при норме ${windowRange} (WAF 2026, 1.4.2) — уточните время у организаторов.`,
      );
    }
  } else if (weighInRaw && weighInDate && !startRaw) {
    warnings.push(`Дата старта не указана — окно взвешивания ${windowRange} не проверить; уточните у организаторов.`);
  }

  let windowNote: string;
  if (hoursUntilStart == null) {
    windowNote = `Взвешивание в окне ${windowRange} до первого дня старта (WAF 2026, 1.4.2): не раньше ${maxHours} ч и не позже ${minHours} ч; точное окно и место уточните у организаторов.`;
  } else {
    const h = formatMeetDayHours(hoursUntilStart);
    if (hoursUntilStart < 0) {
      windowNote = `Взвешивание после старта: ${h} ч до старта — проверьте даты; окно ${windowRange} до первого дня старта (WAF 2026, 1.4.2).`;
    } else if (hoursUntilStart < minHours) {
      windowNote = `Взвешивание позже окна ${windowRange}: от взвешивания до старта ${h} ч (по правилам WAF 2026 — не позже чем за ${minHours} ч). Точное окно и место уточните у организаторов.`;
    } else if (hoursUntilStart > maxHours) {
      windowNote = `Взвешивание раньше окна ${windowRange}: от взвешивания до старта ${h} ч (по правилам WAF 2026 — не раньше чем за ${maxHours} ч). Точное окно и место уточните у организаторов.`;
    } else {
      windowNote = `Взвешивание в окне ${windowRange} до старта: от взвешивания до старта ${h} ч (WAF 2026, 1.4.2). Точное окно и место уточните у организаторов.`;
    }
  }

  const weightClassKg = meetDayPositiveNumber(raw.weightClassKg);
  const bodyWeightKg = meetDayPositiveNumber(raw.bodyWeightKg);
  let weightLine: string | null = null;
  if (weightClassKg != null && bodyWeightKg != null) {
    const deltaKg = Math.round((weightClassKg - bodyWeightKg) * 10) / 10;
    if (deltaKg < 0) {
      const overKg = Math.abs(deltaKg);
      warnings.push(
        `Вес ${bodyWeightKg} кг выше потолка категории ${weightClassKg} кг на ${overKg} кг — нужна сгонка к потолку или переход максимум на одну весовую выше (WAF 2026, 1.4.6); сверить с организаторами.`,
      );
      weightLine = `Вес ${bodyWeightKg} кг выше потолка категории ${weightClassKg} кг на ${overKg} кг — сгонка к потолку или одна весовая выше (WAF 2026, 1.4.6); решить до взвешивания.`;
    } else {
      weightLine = `Вес ${bodyWeightKg} кг вписывается в категорию до ${weightClassKg} кг (запас ${deltaKg} кг); взвешивание — строго в ноль (WAF 2026, 1.4).`;
    }
  } else if (weightClassKg != null) {
    weightLine = `Цель — категория до ${weightClassKg} кг; вес регистрируется в ноль (WAF 2026, 1.4).`;
  } else if (bodyWeightKg != null) {
    weightLine = `Текущий вес ${bodyWeightKg} кг; потолок категории и время взвешивания сверьте с организаторами.`;
  }

  const ageYears = meetDayPositiveNumber(raw.ageYears) ?? 30;
  const paraRaw = typeof raw.para === 'string' ? raw.para.trim() : '';
  if (paraRaw && !WAF_PARA_CLASSES.has(paraRaw)) {
    warnings.push(
      `Para-класс «${paraRaw}» не распознан — правило мульти-зачёта показано как для able-bodied; уточните у организаторов.`,
    );
  }
  const para = (WAF_PARA_CLASSES.has(paraRaw) ? paraRaw : 'none') as WafParaClass;
  const multiEntryNote = wafMultiEntryNote(wafAgeGroupFor(ageYears), para);

  const warmup = buildArmWarmup('table');
  const steps: ArmMeetDayStep[] = MEET_DAY_PHASES.map((phase) => {
    const lines = ARM_MEET_DAY_CHECKLIST.filter((item) => item.phase === phase).map((item) => item.text);
    if (phase === 'weigh_in' && weightLine) lines.push(weightLine);
    if (phase === 'warmup') {
      lines.push(`Протокол разминки: ${warmup.minutes} мин — ${warmup.note}`);
    }
    return { id: phase, phase, title: MEET_DAY_PHASE_TITLES[phase], lines };
  });

  return {
    steps,
    checklist: ARM_MEET_DAY_CHECKLIST.map((item) => ({ ...item })),
    multiEntryNote,
    weighInWindow: { minHours, maxHours, note: windowNote },
    warnings,
    disclaimer: ARM_MEET_DAY_DISCLAIMER,
  };
}
