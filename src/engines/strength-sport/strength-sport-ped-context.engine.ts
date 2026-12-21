/**
 * strength-sport-ped-context.engine.ts — ПЭД-контекст силового планировщика (W6, PED-2/PED-5/PED-6/PED-10).
 *
 * Чистый детерминированный слой без DOM/storage/Date/random: входы не мутируются.
 * Планировщик не дозирует и не назначает: объём не меняется (`mrvMult = 1.00`),
 * профиль используется только для образовательных предупреждений, красных флагов,
 * антидопингового слоя WADA 2026 и дисклеймеров.
 *
 * Источники и тексты — docs/TA-PLANNER-PED-LAYER-2026-12-21.md (§3.5, §3.7, §4.2–§4.6, §5, §8).
 * Все PMID/документы взяты из §8 (проверено 21.12.2026); новых медицинских чисел и доз ААС/ПКТ нет.
 * Дозы есть только в справочных строках PED_SUPPLEMENTS (из источников, не персональная рекомендация).
 */

export type StrengthSportPedPhase = 'none' | 'on_cycle' | 'pct' | 'trt' | 'unknown';

export type StrengthSportPedSubstanceClass =
  | 'aas'
  | 'sarm'
  | 'peptide_gh'
  | 'insulin'
  | 'pct_serum'
  | 'pct_ai'
  | 'pct_hcg'
  | 'pct_dopamine'
  | 'supplement'
  | 'unknown';

export interface StrengthSportPedContextInput {
  /** Названия веществ из профиля/пользователя (без доз). */
  substances?: string[];
  /** Самооценка фазы; 'unknown' если не указано. */
  phase?: StrengthSportPedPhase;
  /** Соревнуется под антидопинговым контролем (WADA-тестируемый атлет). */
  contested?: boolean;
  /** WADA List year, для которого показан статус (константа кода, не ввод). */
  wadaListYear?: 2026;
}

export interface StrengthSportPedEvidenceRef {
  /** Строка-источник (PMID/DOI/URL/официальный документ) — только проверяемая. */
  source: string;
  level: 'high' | 'moderate' | 'low' | 'very_low' | 'none' | 'norm';
  note?: string;
}

export interface StrengthSportPedNotice {
  id: string;
  kind: 'info' | 'caution' | 'red_flag' | 'antidoping';
  title: string;
  body: string;
  evidence: StrengthSportPedEvidenceRef;
  where: Array<'entry' | 'plan' | 'quality' | 'runner' | 'export' | 'print'>;
  action?: { kind: 'open_pharma' | 'open_red_flags' | 'open_athlete' | 'disclaimer'; label: string };
}

export interface StrengthSportPedRedFlag {
  id: string;
  symptoms: string;
  action: 'emergency' | 'urgent' | 'planned';
  source: string;
  level: 'high' | 'moderate' | 'low' | 'very_low' | 'none';
}

export interface StrengthSportPedSupplementNote {
  id: string;
  name: string;
  level: 'high' | 'moderate' | 'low' | 'very_low' | 'none';
  effect: string;
  doseFromSource?: string;
  limits: string;
  wada: string;
  source: string;
}

export interface StrengthSportPedContextResult {
  classes: StrengthSportPedSubstanceClass[];
  classifiedSubstances: Array<{ name: string; cls: StrengthSportPedSubstanceClass }>;
  phase: StrengthSportPedPhase;
  notices: StrengthSportPedNotice[];
  redFlagIds: string[];
  redFlags: StrengthSportPedRedFlag[];
  supplements: StrengthSportPedSupplementNote[];
  loadPolicy: { mrvMult: 1; label: 'none' | 'heuristic_app'; reason: string };
  disclaimer: { short: string; full: string };
  wadaVersion: '2026';
  wadaCheckedAt: '2026-12-21';
}

export const WADA_LIST_VERSION = '2026' as const;
export const WADA_CHECKED_AT = '2026-12-21' as const;

const PED_LOAD_REASON = 'ПЭД-контекст не меняет объём: нет ААС-специфичных РКИ по нагрузке; дозы не применяются.';

export const PED_DISCLAIMER_SHORT =
  'Это информация, а не медицинская рекомендация и не назначение: ПЭД, ПКТ и ТЗТ — только с врачом; ААС и препараты ПКТ применяются вне инструкций и запрещены WADA; дозы не назначаются. При красных флагах — экстренная помощь.';

export const PED_DISCLAIMER_FULL =
  'BodyBuildHealth — образовательный инструмент. Это информация, а не медицинская рекомендация: сведения о препаратах, ПКТ, ТЗТ и добавках не являются медицинской консультацией, диагнозом, назначением лечения или схемой дозирования и не заменяют врача. Не начинайте, не меняйте и не прекращайте приём препаратов без врача. ААС и препараты, используемые для ПКТ, применяются вне одобренных показаний (off-label); их применение для повышения спортивных результатов запрещено WADA. Планировщик не подбирает курсы, дозы и схемы ПКТ и не гарантирует безопасность, восстановление или прирост результатов. Если вы принимаете ААС или препараты ПКТ, обсудите наблюдение с эндокринологом, урологом или терапевтом; при сердечно-сосудистых или тромботических симптомах обратитесь за экстренной медицинской помощью.';

const PED_LEVEL_RU = {
  high: 'высокий',
  moderate: 'средний',
  low: 'низкий',
  very_low: 'очень низкий',
  none: 'нет данных',
  norm: 'экспертное/правила',
} as const;

const PHASE_RU: Record<StrengthSportPedPhase, string> = {
  none: 'не принимаю',
  on_cycle: 'на курсе',
  pct: 'ПКТ',
  trt: 'ТЗТ (назначена врачом)',
  unknown: 'не указано',
};

const CLASS_RU: Record<Exclude<StrengthSportPedSubstanceClass, 'unknown'>, string> = {
  aas: 'ААС',
  sarm: 'SARMs',
  peptide_gh: 'GH/пептиды',
  insulin: 'инсулин',
  pct_serum: 'SERM',
  pct_ai: 'Ингибиторы ароматазы',
  pct_hcg: 'ХГЧ',
  pct_dopamine: 'Дофаминовые агонисты',
  supplement: 'Добавки',
};

// ─── Классификация веществ (только по названию/алиасам; без доз) ─────────────

const CLASS_ALIASES: Array<{
  cls: Exclude<StrengthSportPedSubstanceClass, 'unknown'>;
  aliases: string[];
}> = [
  {
    cls: 'aas',
    aliases: [
      'тестостерон',
      'testosterone',
      'test',
      'test_enan',
      'test_cyp',
      'cypionate',
      'enanthate',
      'propionate',
      'sustanon',
      'сустанон',
      'нандролон',
      'nandrolone',
      'deca',
      'decanoate',
      'npp',
      'дека',
      'тренболон',
      'trenbolone',
      'tren',
      'tren_acet',
      'tren_enan',
      'метандиенон',
      'метандростенолон',
      'methandienone',
      'methandrostenolone',
      'dianabol',
      'methand',
      'станозолол',
      'stanozolol',
      'winstrol',
      'stan',
      'туринабол',
      'turinabol',
      'trena',
      'chlorodehydromethyltestosterone',
      'хлородегидрометилтестостерон',
      'oral-17aa',
      'болденон',
      'boldenone',
      'equipoise',
      'оксандролон',
      'oxandrolone',
      'anavar',
      'oxan',
    ],
  },
  {
    cls: 'sarm',
    aliases: [
      'остарин',
      'ostarine',
      'enobosarm',
      'lgd-4033',
      'lgd4033',
      'ligandrol',
      'rad140',
      'rad-140',
      'andarine',
      's-23',
      's23',
      'yk-11',
      'yk11',
      'mk-2866',
      'mk2866',
    ],
  },
  {
    cls: 'peptide_gh',
    aliases: [
      'somatropin',
      'hgh',
      'gh',
      'ipamorelin',
      'cjc-1295',
      'cjc1295',
      'ghrp',
      'ghrp-2',
      'ghrp-6',
      'tb-500',
      'tb500',
      'bpc-157',
      'bpc157',
      'mk-677',
      'mk677',
      'igf-1',
      'igf1',
      'igf',
      'mgf',
      'соматропин',
      'ипаморелин',
      'гормон роста',
    ],
  },
  {
    cls: 'insulin',
    aliases: ['insulin', 'инсулин'],
  },
  {
    cls: 'pct_serum',
    aliases: [
      'tamoxifen',
      'тамоксифен',
      'clomiphene',
      'кломифен',
      'enclomiphene',
      'энкломифен',
      'raloxifene',
      'ралоксифен',
      'toremifene',
      'торемифен',
    ],
  },
  {
    cls: 'pct_ai',
    aliases: ['anastrozole', 'анастрозол', 'letrozole', 'летрозол', 'exemestane', 'экземестан'],
  },
  {
    cls: 'pct_hcg',
    aliases: ['hcg', 'хгч', 'chorionic gonadotropin', 'хорионический гонадотропин'],
  },
  {
    cls: 'pct_dopamine',
    aliases: ['cabergoline', 'каберголин', 'bromocriptine', 'бромокриптин'],
  },
  {
    cls: 'supplement',
    aliases: [
      'creatine',
      'креатин',
      'protein',
      'протеин',
      'whey',
      'caffeine',
      'кофеин',
      'beta-alanine',
      'beta alanine',
      'бета-аланин',
      'бета аланин',
      'bicarbonate',
      'бикарбонат',
      'citrulline',
      'цитруллин',
      'vitamin d',
      'витамин d',
      'витамин д',
      'iron',
      'железо',
    ],
  },
];

function normalizeText(raw: string): string {
  return raw.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function compactText(raw: string): string {
  return raw.replace(/[^a-zа-я0-9]+/gi, '');
}

function tokensOf(raw: string): string[] {
  return raw.split(/[^a-zа-я0-9]+/gi).filter(Boolean);
}

const COMPACT_ALIASES: Array<{
  cls: Exclude<StrengthSportPedSubstanceClass, 'unknown'>;
  alias: string;
  compact: string;
}> = CLASS_ALIASES.flatMap((group) =>
  group.aliases.map((alias) => {
    const norm = normalizeText(alias);
    return { cls: group.cls, alias: norm, compact: compactText(norm) };
  }),
);

function matchesAlias(compact: string, tokens: string[], alias: string, aliasCompact: string): boolean {
  if (!aliasCompact) return false;
  if (compact === aliasCompact) return true;
  // Короткие алиасы (test/deca/tren/stan/oxan/gh/…) матчим только как отдельный токен
  // или точное совпадение, иначе возможны ложные срабатывания (например, «stan» в exemestane).
  if (aliasCompact.length >= 5) return compact.includes(aliasCompact);
  return tokens.includes(alias) || tokens.includes(aliasCompact);
}

/** Класс вещества по названию/алиасу (регистр, кириллица/латиница); без доз. */
export function classifyPedSubstance(name: string): StrengthSportPedSubstanceClass {
  if (typeof name !== 'string') return 'unknown';
  const norm = normalizeText(name);
  if (!norm) return 'unknown';
  const compact = compactText(norm);
  if (!compact) return 'unknown';
  const tokens = tokensOf(norm);
  for (const entry of COMPACT_ALIASES) {
    if (matchesAlias(compact, tokens, entry.alias, entry.compact)) return entry.cls;
  }
  return 'unknown';
}

// ─── Сообщения PED-R1…PED-R17 (PED-LAYER §4.4) ───────────────────────────────

export const PED_NOTICES: StrengthSportPedNotice[] = [
  {
    id: 'PED-R1',
    kind: 'info',
    title: 'ПЭД-контекст: информация, не медицинская рекомендация',
    body: 'Планировщик не рассчитывает дозы, курсы и схемы ПКТ, не назначает и не отменяет препараты. Информация образовательная и не заменяет врача.',
    evidence: {
      source: 'Society for Endocrinology 2026 (PMID 42696286); Smit 2026 (PMID 42644333); WADA Prohibited List 2026',
      level: 'very_low',
    },
    where: ['entry', 'plan', 'quality', 'export', 'print'],
    action: { kind: 'disclaimer', label: 'Дисклеймер' },
  },
  {
    id: 'PED-R2',
    kind: 'caution',
    title: 'ПКТ: доказательств восстановления недостаточно',
    body: 'ХГЧ, SERM и ИА не имеют доказанного влияния на восстановление гормональной оси, силу или восстановление после ААС; рутинное назначение не рекомендуется. Симптомы отмены вариабельны, восстановление может занимать месяцы; не обещаем «восстановление за N недель».',
    evidence: {
      source:
        'Society for Endocrinology 2026 (PMID 42696286); Smit 2026 (PMID 42644333); Grant 2023 (PMID 37951896); Rahnema 2014 (PMID 24636400); Huijben 2022 (PMID 34933414); Hohl 2025 (PMID 41066380)',
      level: 'low',
    },
    where: ['plan', 'quality', 'export'],
    action: { kind: 'open_pharma', label: 'Фарма и ПКТ' },
  },
  {
    id: 'PED-R3',
    kind: 'caution',
    title: 'Сердце и сосуды',
    body: 'ААС связаны с повышенным риском артериальной гипертензии, дислипидемии, кардиомиопатии, инфаркта миокарда, сердечной недостаточности и аритмий. Не тренируйтесь «через» боль в груди, одышку, отёки или перебои в сердце — обратитесь к врачу.',
    evidence: {
      source:
        'Mingxing 2025 (PMID 39945139); Cavalcante 2026 (PMID 40945618); Endocrine Society 2014 (PMID 24423981); Windfeld-Mathiasen 2025 (PMID 39945117); Abdullah 2024 (PMID 37992194); Meagher 2025 (PMID 40401476)',
      level: 'moderate',
    },
    where: ['entry', 'plan', 'quality', 'runner', 'export'],
    action: { kind: 'open_pharma', label: 'Риски для сердца' },
  },
  {
    id: 'PED-R4',
    kind: 'caution',
    title: 'Кровь: эритроцитоз и тромбозы',
    body: 'ААС связаны с эритроцитозом и тромботическими событиями. При высоком гематокрите или гемоглобине — к врачу; самодельное кровопускание и сдача крови для снижения гематокрита запрещены WADA (M1).',
    evidence: {
      source:
        'Bhasin 2001 (PMID 11701431); Nieschlag 2015 (PMID 26373946); Liu 2025 (PMID 39913688); WADA Prohibited List 2026 (M1)',
      level: 'moderate',
      note: 'WADA M1 — официальное правило (норма), не клиническая шкала.',
    },
    where: ['plan', 'quality', 'export'],
    action: { kind: 'open_pharma', label: 'Кровь и анализы' },
  },
  {
    id: 'PED-R5',
    kind: 'caution',
    title: 'Сухожилия и связки',
    body: 'ААС связаны с разрывами сухожилий (особенно верх тела) и продромальной болью. Не форсируйте нагрузку через боль; при щелчке, боли или слабости — к ортопеду или в травмпункт.',
    evidence: {
      source: 'Kanayama 2015 (PMID 26362436); Damgaard 2025 (PMID 40407232)',
      level: 'low',
    },
    where: ['plan', 'quality', 'runner'],
    action: { kind: 'open_red_flags', label: 'Красные флаги' },
  },
  {
    id: 'PED-R6',
    kind: 'caution',
    title: 'Печень',
    body: '17α-алкилированные ААС связаны с лекарственным поражением печени (желтуха, зуд, тёмная моча, тяжесть в правом подреберье). При таких симптомах — к врачу или гепатологу.',
    evidence: {
      source: 'Abeles 2020 (PMID 33214235); Nieschlag 2015 (PMID 26373946)',
      level: 'low',
    },
    where: ['quality', 'export'],
    action: { kind: 'open_red_flags', label: 'Красные флаги' },
  },
  {
    id: 'PED-R7',
    kind: 'caution',
    title: 'Гормоны и фертильность',
    body: 'ААС подавляют гормональную ось: возможны атрофия яичек, бесплодие, гинекомастия. Восстановление вариабельно (месяцы–годы), гинекомастия часто необратима без операции; полное восстановление не гарантировано.',
    evidence: {
      source: 'Christou 2017 (PMID 28258581); Solanki 2023 (PMID 37855241); Beniwal 2023 (PMID 37705825)',
      level: 'moderate',
    },
    where: ['plan', 'quality', 'export'],
    action: { kind: 'open_pharma', label: 'Гормоны и фертильность' },
  },
  {
    id: 'PED-R8',
    kind: 'caution',
    title: 'Психика и настроение',
    body: 'Возможны агрессия, аффект, депрессия и суицидальные мысли, особенно при отмене. При тяжёлом снижении настроения или мыслях о самоповреждении — срочно к психиатру, врачу или в кризисную службу.',
    evidence: {
      source:
        'Chegeni 2021 (PMID 33745011); Nieschlag 2015 (PMID 26373946); Society for Endocrinology 2026 (PMID 42696286); Grant 2023 (PMID 37951896)',
      level: 'moderate',
    },
    where: ['entry', 'quality', 'runner', 'export'],
    action: { kind: 'open_red_flags', label: 'Красные флаги' },
  },
  {
    id: 'PED-R9',
    kind: 'caution',
    title: 'SERM (тамоксифен, кломифен)',
    body: 'SERM связаны с риском тромбоэмболий; кломифен — с зрительными нарушениями (при симптомах нужен офтальмолог). Это не «безопасная альтернатива».',
    evidence: {
      source: 'Cuzick 2013 (PMID 23639488); Viola 2011 (PMID 21160153)',
      level: 'moderate',
    },
    where: ['quality', 'export'],
    action: { kind: 'open_pharma', label: 'Фарма и ПКТ' },
  },
  {
    id: 'PED-R10',
    kind: 'caution',
    title: 'Ингибиторы ароматазы',
    body: 'Анастрозол и другие ИА снижают эстрадиол и могут вести к потере костной массы у мужчин; эстрогены критичны для костей. Это не «просто контроль эстрадиола».',
    evidence: {
      source: 'Burnett-Bowie 2009 (PMID 19820017); Finkelstein 2016 (PMID 26901812)',
      level: 'moderate',
    },
    where: ['quality', 'export'],
    action: { kind: 'open_pharma', label: 'Фарма и ПКТ' },
  },
  {
    id: 'PED-R11',
    kind: 'caution',
    title: 'Каберголин',
    body: 'При длительном приёме каберголина есть сигнал фиброза и клапанных изменений (данные противоречивы); РКИ при ПКТ после ААС нет.',
    evidence: {
      source: 'Elenkova 2012 (PMID 22511808); Kars 2008 (PMID 18559921); Auriemma 2013 (PMID 23824978)',
      level: 'low',
    },
    where: ['quality', 'export'],
    action: { kind: 'open_pharma', label: 'Фарма и ПКТ' },
  },
  {
    id: 'PED-R12',
    kind: 'antidoping',
    title: 'Антидопинг WADA 2026',
    body: 'ХГЧ у мужчин запрещён (S2.2.1), как тестостерон (S1.1), SERM (S4.2), ИА (S4.1), SARMs (S1.2), GH и пептиды (S2). Проверяйте статус каждого вещества и добавки по актуальному списку WADA и в своей антидопинговой организации; при медицинской необходимости запрещённого препарата требуется TUE.',
    evidence: {
      source: 'WADA Prohibited List 2026 (S1.1, S1.2, S2, S4.1, S4.2); https://www.wada-ama.org/en/prohibited-list',
      level: 'norm',
      note: 'Проверено 21.12.2026; WADA обновляет список ежегодно.',
    },
    where: ['entry', 'quality', 'export'],
    action: { kind: 'open_athlete', label: 'Антидопинг и TUE' },
  },
  {
    id: 'PED-R13',
    kind: 'caution',
    title: 'ТЗТ — только по назначению врача',
    body: 'ТЗТ рассматривается только врачом при подтверждённом симптомном гипогонадизме; не для эугональных. Нужны мониторинг (включая гематокрит, ПСА, артериальное давление) и оценка противопоказаний; в исследовании TRAVERSE MACE не вырос, но чаще встречались фибрилляция предсердий, острое повреждение почек и ТЭЛА.',
    evidence: {
      source: 'Bhasin 2018 (PMID 29562364); Mulhall 2018 (PMID 29601923); Lincoff 2023 (PMID 37326322)',
      level: 'high',
    },
    where: ['entry', 'quality', 'export'],
    action: { kind: 'open_pharma', label: 'ТЗТ и мониторинг' },
  },
  {
    id: 'PED-R14',
    kind: 'info',
    title: 'Нет ААС-специфичных РКИ по нагрузке',
    body: 'Специфических РКИ по объёму, интенсивности и восстановлению у пользователей ААС нет. Планировщик использует общие принципы тренировок и не меняет объём автоматически по препаратам.',
    evidence: {
      source: 'ACSM 2009 (PMID 19204579); Society for Endocrinology 2026 (PMID 42696286); Smit 2026 (PMID 42644333)',
      level: 'none',
    },
    where: ['entry', 'plan', 'quality'],
  },
  {
    id: 'PED-R15',
    kind: 'antidoping',
    title: 'Добавки и антидопинг',
    body: 'Кофеин не запрещён WADA 2026 (программа мониторинга), креатин в список не включён. Загрязнение добавки — ответственность атлета; соревнующимся проверять статус, TUE и ADAMS.',
    evidence: {
      source:
        'WADA Prohibited List 2026; WADA TUE; WADA ADAMS; Kreider 2017 (PMID 28615996); Guest 2021 (PMID 33388079)',
      level: 'norm',
    },
    where: ['quality', 'export'],
    action: { kind: 'open_athlete', label: 'Антидопинг и WADA' },
  },
  {
    id: 'PED-R16',
    kind: 'red_flag',
    title: 'Красные флаги — сигнал остановиться',
    body: 'Не работайте «через» боль в груди, одышку, отёки ног или лица, обморок, выраженные перебои в сердце. При этих симптомах нужна экстренная медицинская помощь, а не коррекция тренировки или препаратов; это не диагностика.',
    evidence: {
      source: 'Windfeld-Mathiasen 2025 (PMID 39945117); Abdullah 2024 (PMID 37992194); Meagher 2025 (PMID 40401476)',
      level: 'moderate',
    },
    where: ['entry', 'plan', 'runner'],
    action: { kind: 'open_red_flags', label: 'Красные флаги' },
  },
  {
    id: 'PED-R17',
    kind: 'info',
    title: 'Внутренняя заметка: неподтверждённые утверждения карточек',
    body: 'Утверждения вроде «нандролон укрепляет суставы/коллаген», «тренболон даёт экстремальный рост без побочек», «уровень A» у ПКТ-препаратов и фиксированные интервалы контроля PRL не подтверждены проверяемыми источниками — не использовать в планировщике; пометить в фарма-слое на ревизию.',
    evidence: {
      source:
        'Piatkowski 2024 (PMID 39486244); Bonenti 2026 (PMID 42037159); Patanè 2020 (PMID 33187340); Society for Endocrinology 2026 (PMID 42696286); Rahnema 2014 (PMID 24636400); внутренняя ревизия',
      level: 'none',
    },
    where: [],
  },
];

const PED_UNKNOWN_CLASS_NOTICE: StrengthSportPedNotice = {
  id: 'PED-UNK',
  kind: 'info',
  title: 'Нет данных о классе вещества',
  body: 'Вещество не распознано классификатором: данных о его классе и рисках нет. Показаны только общие предупреждения; уточните состав и статус у врача или в профиле.',
  evidence: {
    source: 'Нет данных: вещество отсутствует в классификаторе ПЭД-контекста планировщика',
    level: 'none',
  },
  where: ['entry', 'plan', 'quality'],
};

// ─── Красные флаги PED-RF1…PED-RF10 (PED-LAYER §3.7) ─────────────────────────

export const PED_RED_FLAGS: StrengthSportPedRedFlag[] = [
  {
    id: 'PED-RF1',
    symptoms:
      'Боль или тяжесть в груди, одышка в покое или при нагрузке, ортопноэ, отёки ног или лица, обморок, выраженные перебои в работе сердца.',
    action: 'emergency',
    source: 'Windfeld-Mathiasen 2025 (PMID 39945117); Abdullah 2024 (PMID 37992194); Meagher 2025 (PMID 40401476)',
    level: 'moderate',
  },
  {
    id: 'PED-RF2',
    symptoms:
      'Выраженное повышение артериального давления с головной болью, болью в груди, одышкой или неврологическими симптомами.',
    action: 'urgent',
    source:
      'Mingxing 2025 (PMID 39945139); Abdullah 2024 (PMID 37992194); Society for Endocrinology 2026 (PMID 42696286)',
    level: 'moderate',
  },
  {
    id: 'PED-RF3',
    symptoms: 'Односторонний отёк, боль или покраснение ноги, внезапная одышка, плевральная боль, кровохарканье.',
    action: 'emergency',
    source: 'Windfeld-Mathiasen 2025 (PMID 39945117); Liu 2025 (PMID 39913688); Cuzick 2013 (PMID 23639488)',
    level: 'moderate',
  },
  {
    id: 'PED-RF4',
    symptoms:
      'Очень высокий гематокрит или гемоглобин с головной болью, одышкой, визуальными симптомами или отёком ноги.',
    action: 'urgent',
    source: 'Liu 2025 (PMID 39913688); Bhasin 2001 (PMID 11701431); WADA Prohibited List 2026 (M1)',
    level: 'moderate',
  },
  {
    id: 'PED-RF5',
    symptoms: 'Желтуха, тёмная моча, зуд, боль или тяжесть в правом подреберье, тошнота или рвота.',
    action: 'urgent',
    source: 'Abeles 2020 (PMID 33214235); Nieschlag 2015 (PMID 26373946)',
    level: 'low',
  },
  {
    id: 'PED-RF6',
    symptoms:
      'Гинекомастия или болезненность груди, уменьшение яичек, снижение либидо, бесплодие. Не начинать SERM, ИА или ХГЧ самостоятельно.',
    action: 'planned',
    source: 'Christou 2017 (PMID 28258581); Solanki 2023 (PMID 37855241); Beniwal 2023 (PMID 37705825)',
    level: 'moderate',
  },
  {
    id: 'PED-RF7',
    symptoms: 'Тяжёлое снижение настроения, суицидальные мысли, агрессия, психоз или мания.',
    action: 'urgent',
    source:
      'Chegeni 2021 (PMID 33745011); Nieschlag 2015 (PMID 26373946); Grant 2023 (PMID 37951896); Society for Endocrinology 2026 (PMID 42696286)',
    level: 'moderate',
  },
  {
    id: 'PED-RF8',
    symptoms:
      'Внезапный щелчок, боль, слабость или утрата функции, продромальная боль в сухожилии. Не продолжать нагрузку.',
    action: 'urgent',
    source: 'Kanayama 2015 (PMID 26362436); Damgaard 2025 (PMID 40407232)',
    level: 'low',
  },
  {
    id: 'PED-RF9',
    symptoms: 'Зрительные нарушения на кломифене. Не продолжать без оценки офтальмолога.',
    action: 'urgent',
    source: 'Viola 2011 (PMID 21160153)',
    level: 'low',
  },
  {
    id: 'PED-RF10',
    symptoms: 'Стойкая тахикардия или аритмия, непереносимость нагрузок, быстрые отёки, ночная одышка.',
    action: 'urgent',
    source: 'Windfeld-Mathiasen 2025 (PMID 39945117); Lincoff 2023 (PMID 37326322)',
    level: 'moderate',
  },
];

// ─── БАД-образование (PED-LAYER §3.5; дозы — из источников, не назначение) ───

const DOSE_PREFIX = 'Из источника; не персональная рекомендация: ';

export const PED_SUPPLEMENTS: StrengthSportPedSupplementNote[] = [
  {
    id: 'supp_creatine',
    name: 'Креатин моногидрат',
    level: 'high',
    effect:
      'Повышает силу, мощность и мышечную массу в сочетании с тренировками; безопасность изучена до 30 г/сут × 5 лет.',
    doseFromSource:
      DOSE_PREFIX +
      'насыщение 5 г 4×/сут 5–7 дней (или ~0,3 г/кг/сут 5–7 дней); поддержка 3–5 г/сут; альтернатива 3 г/сут 28 дней.',
    limits: 'Дозы из источника; не персональная рекомендация; не заменяет питание.',
    wada: 'Не запрещён WADA 2026 (в списке не значится).',
    source: 'Kreider 2017 ISSN (PMID 28615996); WADA 2026',
  },
  {
    id: 'supp_beta_alanine',
    name: 'Бета-аланин',
    level: 'moderate',
    effect: 'Поддерживает задачи длительностью 1–4 мин; для силы и нагрузок дольше 25 мин данных недостаточно.',
    doseFromSource:
      DOSE_PREFIX + '4–6 г/сут не менее 2–4 нед; парестезия — дробить по 1,6 г или использовать sustained-release.',
    limits: 'Дозы из источника; не персональная рекомендация; возможна парестезия.',
    wada: 'Не запрещён WADA 2026.',
    source: 'Trexler 2015 ISSN (PMID 26175657)',
  },
  {
    id: 'supp_caffeine',
    name: 'Кофеин',
    level: 'moderate',
    effect: 'Выносливость — высокий уровень доказательности; сила, мощностная выносливость и скорость — средний.',
    doseFromSource:
      DOSE_PREFIX +
      '3–6 мг/кг (минимально эффективно возможно 2 мг/кг; 9 мг/кг — больше побочных эффектов), примерно за 60 мин до нагрузки.',
    limits: 'Дозы из источника; не персональная рекомендация; больше — не значит лучше.',
    wada: 'Не запрещён WADA 2026 (программа мониторинга).',
    source: 'Guest 2021 ISSN (PMID 33388079); WADA 2026',
  },
  {
    id: 'supp_bicarbonate',
    name: 'Бикарбонат натрия',
    level: 'moderate',
    effect: 'Поддерживает задачи 30 с – 12 мин; возможны ЖКТ-побочные эффекты.',
    doseFromSource:
      DOSE_PREFIX + '0,2–0,5 г/кг, оптимально 0,3 г/кг за 60–180 мин до нагрузки; многодневно 0,4–0,5 г/кг/сут дробно.',
    limits: 'Дозы из источника; не персональная рекомендация; ЖКТ-побочные эффекты.',
    wada: 'Не запрещён WADA 2026.',
    source: 'Grgic 2021 ISSN (PMID 34503527)',
  },
  {
    id: 'supp_protein',
    name: 'Белок и лейцин',
    level: 'high',
    effect: 'Поддерживает рост и сохранение мышечной массы с тренировками; не заменяет полноценное питание.',
    doseFromSource:
      DOSE_PREFIX +
      '1,4–2,0 г/кг/сут; при гипокалории 2,3–3,1 г/кг/сут; порция 0,25 г/кг или 20–40 г, лейцин 700–3000 мг; каждые 3–4 ч; перед сном 30–40 г казеина.',
    limits: 'Дозы из источника; не персональная рекомендация; не заменяет питание.',
    wada: 'Не запрещён WADA 2026.',
    source: 'Jäger 2017 ISSN (PMID 28642676)',
  },
  {
    id: 'supp_nitrate',
    name: 'Пищевой нитрат',
    level: 'low',
    effect:
      'Умеренный и гетерогенный эффект для нагрузок 2–10 мин; свёкла/диета эффективнее солей; качество обзоров низкое.',
    doseFromSource: DOSE_PREFIX + 'остро 5–14,9 ммоль за ≥150 мин до нагрузки; многодневно 5–9,9 ммоль/сут.',
    limits: 'Дозы из источника; не персональная рекомендация; эффект не гарантирован.',
    wada: 'Не запрещён WADA 2026.',
    source: 'Silva 2022 (PMID 35580578); Poon 2025 (PMID 40085422)',
  },
  {
    id: 'supp_citrulline',
    name: 'Цитруллина малат',
    level: 'low',
    effect: 'Небольшой прирост повторений в рабочих подходах; на максимальную силу эффекта нет — не средство для силы.',
    doseFromSource: DOSE_PREFIX + '6–8 г за 40–60 мин до нагрузки.',
    limits: 'Дозы из источника; не персональная рекомендация; не для максимальной силы.',
    wada: 'Не запрещён WADA 2026.',
    source: 'Vårvik 2021 (PMID 34010809); Aguiar 2022 (PMID 34176406)',
  },
  {
    id: 'supp_vitamin_d',
    name: 'Витамин D',
    level: 'low',
    effect:
      'Как эргогеник не улучшает силу и мощность у атлетов; без дефицита пользы для мышечного здоровья не показано.',
    doseFromSource:
      'Доз для эргогенного приёма в источниках нет; при дефиците — только через врача (не персональная рекомендация).',
    limits: 'Только при подтверждённом дефиците и через врача; не персональная рекомендация.',
    wada: 'Не запрещён WADA 2026.',
    source: 'Sist 2023 (PMID 37841405); Bislev 2021 (PMID 34405916)',
  },
  {
    id: 'supp_iron',
    name: 'Железо',
    level: 'moderate',
    effect:
      'У спортсменок с подтверждённым дефицитом (низкий ферритин) может улучшать выносливость; без дефицита пользы нет.',
    doseFromSource: 'Дозы и контроль — только через врача при подтверждённом дефиците (не персональная рекомендация).',
    limits: 'Только при подтверждённом дефиците и через врача; не персональная рекомендация.',
    wada: 'Не запрещён WADA 2026.',
    source: 'Pengelly 2025 (PMID 39536912); Clénin 2015 (PMID 26512429)',
  },
  {
    id: 'supp_sarms',
    name: 'SARMs',
    level: 'low',
    effect:
      'Нет одобренных FDA SARMs и доказанной безопасной пользы для силы; сообщения о подавлении тестостерона, повреждении печени, миокардите и разрывах сухожилий.',
    limits: 'Не рекомендуется: нет доказанной безопасной пользы; риск вреда и загрязнения.',
    wada: 'Запрещены WADA 2026 (S1.2).',
    source: 'Vasireddi 2025 (PMID 39755947); Leciejewska 2024 (PMID 38059982); WADA 2026',
  },
  {
    id: 'supp_prohormones',
    name: 'Прогормоны',
    level: 'low',
    effect: 'В небольшом РКИ прирост массы и силы сопровождался выраженным ухудшением липидов, АСТ и функции почек.',
    limits: 'Не рекомендуется: вред без оправданной пользы.',
    wada: 'Запрещены WADA 2026 (S1).',
    source: 'Granados 2014 (PMID 24381122); WADA 2026',
  },
  {
    id: 'supp_peptides_gh_epo',
    name: 'Пептиды / GH / EPO',
    level: 'moderate',
    effect:
      'Нет доказанной пользы для силы; GH меняет состав тела без прироста силы/работоспособности; риски (отёки, артралгии, карпальный туннель; для EPO — тяжёлые ССЗ-события).',
    limits: 'Не рекомендуется: нет доказанной безопасной пользы для силы; риски.',
    wada: 'Запрещены WADA 2026 (S2, M1).',
    source: 'Warrier 2024 (PMID 37688400); WADA 2026',
  },
];

// ─── Сборка контекста ────────────────────────────────────────────────────────

const VALID_PHASES: StrengthSportPedPhase[] = ['none', 'on_cycle', 'pct', 'trt', 'unknown'];

function normalizePhase(value: unknown): StrengthSportPedPhase {
  return typeof value === 'string' && (VALID_PHASES as string[]).includes(value)
    ? (value as StrengthSportPedPhase)
    : 'unknown';
}

function normalizeSubstances(raw: unknown): Array<{ name: string; key: string }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ name: string; key: string }> = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const name = item.trim();
    if (!name) continue;
    const key = normalizeText(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, key });
  }
  return out;
}

export function buildStrengthSportPedContext(
  input?: StrengthSportPedContextInput | null,
): StrengthSportPedContextResult {
  const src: StrengthSportPedContextInput = input && typeof input === 'object' ? input : {};
  const substances = normalizeSubstances(src.substances);
  const phase = normalizePhase(src.phase);
  const contested = src.contested === true;

  const classifiedSubstances = substances.map(({ name }) => ({
    name,
    cls: classifyPedSubstance(name),
  }));

  const classes: StrengthSportPedSubstanceClass[] = [];
  for (const entry of classifiedSubstances) {
    if (entry.cls === 'unknown') continue;
    if (!classes.includes(entry.cls)) classes.push(entry.cls);
  }

  const hasAas = classes.includes('aas');
  const hasSarm = classes.includes('sarm');
  const hasPeptide = classes.includes('peptide_gh');
  const hasInsulin = classes.includes('insulin');
  const hasPctSerum = classes.includes('pct_serum');
  const hasPctAi = classes.includes('pct_ai');
  const hasPctHcg = classes.includes('pct_hcg');
  const hasPctDopamine = classes.includes('pct_dopamine');
  const hasSupplement = classes.includes('supplement');
  const hasPctClass = hasPctSerum || hasPctAi || hasPctHcg || hasPctDopamine;
  const hasUnknown = classifiedSubstances.some((s) => s.cls === 'unknown');
  const anabolicClass = hasAas || hasSarm || hasPeptide || hasInsulin;

  const onCycle = phase === 'on_cycle';
  const pctPhase = phase === 'pct';
  const trtPhase = phase === 'trt';
  const activePhase = onCycle || pctPhase || trtPhase;

  const include = new Set<string>(['PED-R1', 'PED-R16']);
  if (anabolicClass || onCycle) {
    include.add('PED-R3');
    include.add('PED-R4');
    include.add('PED-R5');
    include.add('PED-R7');
    include.add('PED-R8');
    include.add('PED-R14');
  }
  if (hasAas || onCycle) include.add('PED-R6');
  if (pctPhase || hasPctClass) include.add('PED-R2');
  if (hasPctSerum) include.add('PED-R9');
  if (hasPctAi) include.add('PED-R10');
  if (hasPctDopamine) include.add('PED-R11');
  if (contested) include.add('PED-R12');
  if (trtPhase) include.add('PED-R13');
  if (hasSupplement || contested) include.add('PED-R15');
  // PED-R17 — внутренняя заметка, в notices результата не попадает.

  const notices = PED_NOTICES.filter((n) => n.id !== 'PED-R17' && include.has(n.id)).map((n) => ({
    ...n,
    where: [...n.where],
    evidence: { ...n.evidence },
    ...(n.action ? { action: { ...n.action } } : {}),
  }));
  if (hasUnknown) {
    notices.push({
      ...PED_UNKNOWN_CLASS_NOTICE,
      where: [...PED_UNKNOWN_CLASS_NOTICE.where],
      evidence: { ...PED_UNKNOWN_CLASS_NOTICE.evidence },
    });
  }

  // Красные флаги — образовательный чек-лист при любом реальном ПЭД-риске
  // (ААС/SARM/пептиды/инсулин, ПКТ, ТЗТ, активная фаза или нераспознанное вещество).
  // При пустом контексте и только добавках список пуст, но PED-R16 остаётся.
  const hasRiskContext = anabolicClass || hasPctClass || hasUnknown || activePhase;
  const redFlags = hasRiskContext ? PED_RED_FLAGS.map((r) => ({ ...r })) : [];

  return {
    classes,
    classifiedSubstances,
    phase,
    notices,
    redFlagIds: redFlags.map((r) => r.id),
    redFlags,
    supplements: PED_SUPPLEMENTS.map((s) => ({ ...s })),
    loadPolicy: { mrvMult: 1, label: 'none', reason: PED_LOAD_REASON },
    disclaimer: { short: PED_DISCLAIMER_SHORT, full: PED_DISCLAIMER_FULL },
    wadaVersion: WADA_LIST_VERSION,
    wadaCheckedAt: WADA_CHECKED_AT,
  };
}

// ─── Текстовый формат для плана/печати (без названий веществ и доз БАДов) ────

function formatCheckedDate(iso: string): string {
  const parts = iso.split('-');
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : iso;
}

export function formatPedContextText(ctx: StrengthSportPedContextResult, variant: 'short' | 'full' = 'full'): string {
  const statusLine = `ПЭД-контекст: объём не изменён (mrvMult = 1.00); дозы не назначаются; предупреждения: ${ctx.notices.length}; WADA ${ctx.wadaVersion}`;
  if (variant === 'short') {
    return `${ctx.disclaimer.short}\n${statusLine}`;
  }
  const lines: string[] = [];
  lines.push('ПЭД-контекст и предупреждения (образовательная информация, не медицинская рекомендация)');
  lines.push(`Фаза: ${PHASE_RU[ctx.phase]}`);
  const classLabels = ctx.classes.map(
    (c) => `${CLASS_RU[c as Exclude<StrengthSportPedSubstanceClass, 'unknown'>]} (${c})`,
  );
  lines.push(`Классы веществ: ${classLabels.length > 0 ? classLabels.join(', ') : 'не указаны'}`);
  lines.push(
    `WADA ${ctx.wadaVersion} (Запрещённый список, проверено ${formatCheckedDate(ctx.wadaCheckedAt)} · ${ctx.wadaCheckedAt})`,
  );
  const notices = ctx.notices.filter((n) => n.id !== 'PED-R17');
  lines.push(`Предупреждения: ${notices.length}`);
  for (const n of notices) {
    lines.push(`- ${n.id} · ${n.title}: ${n.body}`);
    lines.push(`  Источник: ${n.evidence.source} · уровень: ${PED_LEVEL_RU[n.evidence.level]}`);
  }
  lines.push(`Дисклеймер: ${ctx.disclaimer.full}`);
  return lines.join('\n');
}
