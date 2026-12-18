/**
 * strength-sport-safety-advisory.engine.ts — безопасность ТА/стронг-планировщика:
 * боль-мониторинг, красные флаги и возврат после стоп-флагов (паритет с BB, волна 15).
 *
 * Источники и пороги перенесены из BB без новых чисел:
 * - Silbernagel pain-monitoring model: продолжать при боли ≤5/10 во время нагрузки,
 *   на следующее утро <5; рост боли/скованности от недели к неделе — снизить нагрузку.
 * - Silbernagel KG et al. Am J Sports Med 2007;35(6):897-906 · PMID 17307888.
 * - JOSPT Silbernagel Program; критерии входа в плиометрику — PMC8364697 (боль <5/10 на 10 DL hops).
 *
 * Это скрининг/правило нагрузки, НЕ диагноз и не лечение; стойкая боль — к врачу.
 * Чистый движок: без хранилища, дат, случайности и UI; вход не мутируется.
 */

export const SS_PAIN_LOG_KEY = 'he_ss_pain_log_v1';

export type PainLocationSS = 'patellar' | 'achilles' | 'elbow' | 'shoulder' | 'lower_back' | 'other';

const PAIN_LOCATION_LABEL_SS: Record<PainLocationSS, string> = {
  patellar: 'Колено (связка надколенника)',
  achilles: 'Ахилл',
  elbow: 'Локоть (тендинопатия)',
  shoulder: 'Плечо',
  lower_back: 'Поясница',
  other: 'Другое',
};

function painLocationLabelSS(loc: unknown): string {
  if (typeof loc === 'string' && Object.prototype.hasOwnProperty.call(PAIN_LOCATION_LABEL_SS, loc)) {
    return PAIN_LOCATION_LABEL_SS[loc as PainLocationSS];
  }
  return 'Боль';
}

/** Пороги из bb-return-to.engine.ts (RETURN_PAIN_MAX_LOAD / RETURN_PAIN_MAX_MORNING, Silbernagel 2007 / JOSPT). */
const RETURN_PAIN_MAX_LOAD_SS = 5;
const RETURN_PAIN_MAX_MORNING_SS = 4; // «<5» на следующее утро → 4 как максимум целых

const SILBERNAGEL_PAIN_SOURCE = 'Silbernagel 2007, PMID 17307888 · JOSPT Silbernagel Program';
const SILBERNAGEL_PLYO_SOURCE = 'Silbernagel Program (критерии входа в плиометрику), PMC8364697';
const SILBERNAGEL_STIFF_SOURCE = 'Silbernagel 2007, PMID 17307888 (боль/скованность не растут от недели к неделе)';

const PAIN_DISCLAIMER_SS =
  'Правило прогрессии нагрузки (Silbernagel): ≤5/10 во время и <5 на следующее утро; это скрининг/правило нагрузки, не диагноз и не лечение — стойкая боль — к врачу';

const painNumSS = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : null;
};

export interface PainCheckInputSS {
  location?: PainLocationSS | '' | null;
  /** Боль во время/сразу после нагрузки, 0–10. */
  during010?: number | null;
  /** Боль на следующее утро, 0–10. */
  nextMorning010?: number | null;
  /** Боль растёт от недели к неделе (тренд). */
  weeksRising?: boolean;
  nightPain?: boolean;
  sharp?: boolean;
}

export type PainLevelSS = 'green' | 'yellow' | 'red' | 'not_tested';

export interface PainVerdictSS {
  tested: boolean;
  level: PainLevelSS;
  text: string;
  advice: string;
  disclaimer: string;
  source: string;
}

export function assessPainSS(input: PainCheckInputSS): PainVerdictSS {
  const s: PainCheckInputSS = input && typeof input === 'object' ? input : {};
  const d = painNumSS(s.during010);
  const m = painNumSS(s.nextMorning010);
  const nightPain = s.nightPain === true;
  const sharp = s.sharp === true;
  const weeksRising = s.weeksRising === true;
  const tested = d != null || m != null || nightPain || sharp || weeksRising;
  const base = { disclaimer: PAIN_DISCLAIMER_SS, source: SILBERNAGEL_PAIN_SOURCE };

  if (!tested) {
    return { tested: false, level: 'not_tested', text: 'Боль-мониторинг: не заполнен', advice: '', ...base };
  }

  const loc = painLocationLabelSS(s.location);
  if (nightPain || sharp) {
    return {
      tested: true,
      level: 'red',
      text: `${loc}: ночная/резкая боль — красный (стоп-нагрузка, не «терпеть»)`,
      advice: 'Убрать провоцирующее движение, оставить безболевые варианты; стойкая боль — к врачу, это не диагноз',
      ...base,
    };
  }
  if (d != null && d > 5) {
    return {
      tested: true,
      level: 'red',
      text: `${loc}: боль ${d}/10 во время (>5) — красный`,
      advice: 'Снизить объём до боли ≤3/10: меньше подходов/амплитуда/темп, без отказа; при >2 нед — врач',
      ...base,
    };
  }
  // Silbernagel: «на следующее утро должно быть <5». Значит m≥5 — уже нарушение правила.
  if (m != null && m >= 5) {
    return {
      tested: true,
      level: 'red',
      text: `${loc}: боль ${m}/10 на утро (≥5) — красный`,
      advice: 'Утро не восстанавливается — резать объём и вес, сон/питание; перепроверка 3–7 дней',
      ...base,
    };
  }
  if (weeksRising) {
    return {
      tested: true,
      level: 'yellow',
      text: `${loc}: боль растёт от недели к неделе — жёлтый`,
      advice: 'Удержать объём и вес 3–7 дней (не повышать), затем перепроверка по правилу',
      ...base,
    };
  }
  if (d == null) {
    return {
      tested: true,
      level: 'yellow',
      text: `${loc}: «во время» не замерено — правило неполное`,
      advice: 'Замерь боль во время и на утро (0–10) — без этого прогрессия вслепую',
      ...base,
    };
  }
  // Зелёный остаётся level='green' (UI/гейты), но при незамеренном утре нельзя делать
  // вид, что утро спокойное: прогрессия только с оговоркой «решай осторожно».
  if (m == null) {
    return {
      tested: true,
      level: 'green',
      text: `${loc}: зелёный (${d}/10 днём, —/10 утром) — утро не замерено, прогрессию решай осторожно`,
      advice:
        'Утро не замерено — замерь боль на следующее утро; при спокойном утре возможна прогрессия, при ≥5 утром — стоп-повышение',
      ...base,
    };
  }
  return {
    tested: true,
    level: 'green',
    text: `${loc}: зелёный (${d}/10 днём, ${m}/10 утром) — нагрузку можно`,
    advice: 'Прогрессия +1 подход или +2.5% при спокойном утре; боль >5 днём или ≥5 утром — стоп-повышение',
    ...base,
  };
}

export interface RedFlagsSS {
  /** Острая боль в суставе/мышце. */
  acutePain: boolean;
  /** Отёк. */
  swelling: boolean;
  /** Онемение/покалывание. */
  numbness: boolean;
  /** Щелчки С болью. */
  jointClickPain: boolean;
}

export interface RedFlagsResultSS {
  active: boolean;
  blocked: boolean;
  items: string[];
  text: string;
}

const RED_FLAG_LABELS_SS: Record<keyof RedFlagsSS, string> = {
  acutePain: 'острая боль',
  swelling: 'отёк',
  numbness: 'онемение/покалывание',
  jointClickPain: 'щелчки с болью',
};

export function assessRedFlagsSS(flags: RedFlagsSS): RedFlagsResultSS {
  const f: Partial<RedFlagsSS> = flags && typeof flags === 'object' ? flags : ({} as Partial<RedFlagsSS>);
  const items = (Object.keys(RED_FLAG_LABELS_SS) as Array<keyof RedFlagsSS>)
    .filter((k) => f[k] === true)
    .map((k) => RED_FLAG_LABELS_SS[k]);
  if (!items.length) {
    return {
      active: false,
      blocked: false,
      items,
      text: 'Красных флагов нет — можно тренироваться по плану (скрининг, не диагноз и не лечение; стойкая боль — к врачу)',
    };
  }
  const hard = f.acutePain === true || f.swelling === true || f.numbness === true;
  return {
    active: true,
    // Мягкий флаг («щелчки с болью») вставку/нагрузку НЕ блокирует — текст говорит то же.
    blocked: hard,
    items,
    text: hard
      ? `Стоп: ${items.join(', ')} — сначала врач, нагрузка заблокирована (скрининг, не диагноз и не лечение)`
      : `Осторожно: ${items.join(', ')} — щадящий режим; при боли в суставе нагрузку лучше отложить и показаться врачу (скрининг, не диагноз и не лечение)`,
  };
}

export interface ReturnStageSS {
  stage: 1 | 2 | 3;
  title: string;
  volume: string;
  rir: string;
  note: string;
  action: {
    /** 0 — без силового объёма (только техника), 0.5 — половина, 1 — полный. */
    volumeMult: number;
    /** Сдвиг RIR вставляемых/строящихся коррекций. */
    rirShift: number;
    /** Паттерны движений под запретом на ступени (подстроки имени, ru/en). */
    bannedPatterns: string[];
  };
}

export function buildReturnToPlanSS(reason?: string | null): {
  stages: ReturnStageSS[];
  text: string;
  disclaimer: string;
} {
  const what = typeof reason === 'string' && reason.trim() ? reason.trim() : 'флаги';
  const stages: ReturnStageSS[] = [
    {
      stage: 1,
      title: 'Неделя 1 — техника без нагрузки',
      volume: '0% силового объёма',
      rir: '—',
      note: `Причина: ${what}. Изометрия, резинки, суставная гимнастика. Боль = стоп и к врачу.`,
      action: {
        volumeMult: 0,
        rirShift: 0,
        bannedPatterns: ['жим', 'тяга', 'присед', 'press', 'row', 'pull', 'squat', 'deadlift'],
      },
    },
    {
      stage: 2,
      title: 'Недели 2–3 — половина объёма',
      volume: '50% объёма',
      rir: 'RIR+3',
      note: 'Только безболезненные движения, без отказа. Боль вернулась — назад на ступень 1.',
      action: { volumeMult: 0.5, rirShift: 3, bannedPatterns: [] },
    },
    {
      stage: 3,
      title: 'Неделя 4 — полный возврат',
      volume: '100% объёма',
      rir: 'по плану',
      note: 'При 2 неделях без боли. Первая тяжёлая — без отказа.',
      action: { volumeMult: 1, rirShift: 0, bannedPatterns: [] },
    },
  ];
  return {
    stages,
    text: `Возврат после «${what}»: техника → 50% → полный объём за ~4 недели без боли`,
    disclaimer:
      'Скрининг/правило нагрузки, не диагноз и не лечение. Переход между ступенями — только ручной: «боли нет N дней» отмечает пользователь, автоперехода по датам нет; стойкая боль — к врачу.',
  };
}

export interface ReturnCriteriaSSInput {
  /** Боль при нагрузке, 0–10 (NPRS/VAS). undefined/null = не введено. */
  painDuringLoad?: number | null;
  /** Боль на следующее утро после нагрузки, 0–10. */
  painNextMorning?: number | null;
  /** Утренняя скованность от недели к неделе. */
  morningStiffness?: 'better' | 'same' | 'worse' | null;
  /** Плиометрика терпится: боль <5/10 на 10 двойных прыжках (true) / нет (false). */
  plyoTolerated?: boolean | null;
}

export interface ReturnCriterionSS {
  id: string;
  label: string;
  rule: string;
  state: 'met' | 'not_met' | 'no_data';
  source: string;
}

const criteriaNumSS = (v: unknown): number | null => {
  // null/undefined/'' — это «не введено», а НЕ 0 (иначе пустой чек-лист врал бы «met»).
  if (v == null) return null;
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export function evaluateReturnCriteriaSS(input: ReturnCriteriaSSInput): {
  criteria: ReturnCriterionSS[];
  metCount: number;
  total: number;
  allMet: boolean;
  blocked: boolean;
  filled: number;
  text: string;
  note: string;
} {
  const raw: ReturnCriteriaSSInput = input && typeof input === 'object' ? input : {};
  const load = criteriaNumSS(raw.painDuringLoad);
  const morning = criteriaNumSS(raw.painNextMorning);
  const stiff = raw.morningStiffness;
  const plyo = raw.plyoTolerated;

  const stiffState: ReturnCriterionSS['state'] =
    stiff === 'worse' ? 'not_met' : stiff === 'better' || stiff === 'same' ? 'met' : 'no_data';
  const plyoState: ReturnCriterionSS['state'] = plyo === true ? 'met' : plyo === false ? 'not_met' : 'no_data';

  const criteria: ReturnCriterionSS[] = [
    {
      id: 'pain_load',
      label: 'Боль при нагрузке',
      rule: `≤${RETURN_PAIN_MAX_LOAD_SS}/10 во время работы с сухожилием`,
      state: load == null ? 'no_data' : load <= RETURN_PAIN_MAX_LOAD_SS ? 'met' : 'not_met',
      source: SILBERNAGEL_PAIN_SOURCE,
    },
    {
      id: 'pain_next_morning',
      label: 'Боль на следующее утро',
      rule: `<${RETURN_PAIN_MAX_MORNING_SS + 1}/10 к утру (то есть не вернулась к высокой)`,
      state: morning == null ? 'no_data' : morning < RETURN_PAIN_MAX_MORNING_SS + 1 ? 'met' : 'not_met',
      source: SILBERNAGEL_PAIN_SOURCE,
    },
    {
      id: 'morning_stiffness',
      label: 'Утренняя скованность',
      rule: 'не растёт от недели к неделе',
      state: stiffState,
      source: SILBERNAGEL_STIFF_SOURCE,
    },
    {
      id: 'plyo',
      label: 'Плиометрика',
      rule: 'боль <5/10 на 10 двойных прыжках',
      state: plyoState,
      source: SILBERNAGEL_PLYO_SOURCE,
    },
  ];

  const metCount = criteria.filter((c) => c.state === 'met').length;
  const filled = criteria.filter((c) => c.state !== 'no_data').length;
  const blocked = criteria.some((c) => c.state === 'not_met');
  const allMet = filled === criteria.length && !blocked;

  const bad = criteria.filter((c) => c.state === 'not_met').map((c) => c.label);
  const text = allMet
    ? 'Все 4 критерия закрыты — можно обсуждать следующую ступень (переход остаётся за вами).'
    : blocked
      ? `Провал: ${bad.join(', ')} — по pain-monitoring это повод СНИЗИТЬ нагрузку / вернуться на предыдущую ступень.`
      : `Заполнено ${filled} из ${criteria.length} критериев. Пустые — это «нет данных», а не «всё хорошо».`;

  return {
    criteria,
    metCount,
    total: criteria.length,
    allMet,
    blocked,
    filled,
    text,
    note: 'Критерии — из pain-monitoring модели Silbernagel (порог 5/10 — широко применяемая эвристика; точный отсечный пункт на большой выборке не валидировался). Это скрининг/правило нагрузки, НЕ диагноз и не лечение, НЕ автопереход: переход между ступенями — только вручную, решение о нагрузке — с вами и врачом; стойкая боль — к врачу.',
  };
}

export function scaleUpGateSS(input: {
  pain?: PainCheckInputSS | null;
  flags?: RedFlagsSS | null;
  returnCriteria?: ReturnCriteriaSSInput | null;
}): { allowed: boolean; level: 'ok' | 'caution' | 'stop'; reason: string } {
  const raw = (input && typeof input === 'object' ? input : {}) as {
    pain?: PainCheckInputSS | null;
    flags?: RedFlagsSS | null;
    returnCriteria?: ReturnCriteriaSSInput | null;
  };

  const pain = raw.pain && typeof raw.pain === 'object' ? assessPainSS(raw.pain) : null;
  const flags = raw.flags && typeof raw.flags === 'object' ? assessRedFlagsSS(raw.flags) : null;
  const criteria =
    raw.returnCriteria && typeof raw.returnCriteria === 'object' ? evaluateReturnCriteriaSS(raw.returnCriteria) : null;

  const stops: string[] = [];
  if (pain && pain.level === 'red') stops.push('красный уровень боли');
  if (flags && flags.blocked) stops.push(`красные флаги (${flags.items.join(', ')})`);
  if (criteria && criteria.blocked) stops.push('провалены критерии возврата');

  if (stops.length) {
    return {
      allowed: false,
      level: 'stop',
      reason: `Стоп: ${stops.join('; ')} — нагрузку не повышать; это скрининг/правило нагрузки, не диагноз и не лечение, стойкая боль или красные флаги — к врачу.`,
    };
  }

  const cautions: string[] = [];
  if (!pain) cautions.push('замер боли не заполнен');
  else if (pain.level === 'yellow') cautions.push('жёлтый уровень боли');
  else if (pain.level === 'not_tested') cautions.push('замер боли не заполнен');
  if (!flags) cautions.push('красные флаги не проверены');
  else if (flags.active) cautions.push(`активные флаги (${flags.items.join(', ')})`);
  if (!criteria) cautions.push('критерии возврата не проверены');
  else if (!criteria.allMet) cautions.push(`критерии возврата закрыты не все (${criteria.metCount}/${criteria.total})`);

  if (cautions.length) {
    return {
      allowed: true,
      level: 'caution',
      reason: `Осторожно: ${cautions.join('; ')} — повышение нагрузки не форсировать; при отсутствии данных сначала замер (скрининг, не диагноз и не лечение; стойкая боль — к врачу).`,
    };
  }

  return {
    allowed: true,
    level: 'ok',
    reason:
      'Ок: боль зелёная, красных флагов нет, критерии возврата закрыты — повышение нагрузки возможно по плану (скрининг, не диагноз и не лечение; при стойкой боли — к врачу).',
  };
}
