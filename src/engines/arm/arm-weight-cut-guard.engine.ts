/**
 * arm-weight-cut-guard.engine.ts — P0-2: весогонка / youth safety-контур ARM.
 *
 * Чистый модуль без storage/UI/Date: только явные входы и детерминированные правила.
 *
 * Источники и честные границы:
 * - WAF 2026 Rules §1.4 — организационные правила взвешивания (24–30 ч до старта,
 *   вес «в ноль», максимум +1 весовая категория), а не медицинский протокол;
 * - ISSN 2025 (PMID 40059405) — ориентиры потерь 4.4/5.7/6.7% за 24/48/72 ч в
 *   боевых видах (не армрестлинг; low/very low certainty): это НЕ цель и НЕ
 *   безопасный порог, проценты не назначаются;
 * - Brechney 2022 (PMID 35523423), Sun 2026 (PMID 43118392) — риски и пробелы
 *   доказательств сгонки (не армрестлинг);
 * - ACSM 1996 (PMID 8926865), NATA 2011 (PMID 21669104) — гидратация/тепловые
 *   риски общей физической активности (не про сгонку к соревнованию).
 *
 * Гейты 0.75%/нед (взрослые) и 0.5%/нед (<18) — практический консервативный
 * лимит приложения, НЕ РКИ и НЕ медицинская норма. РКИ по армрестлингу нет.
 * Это не медицинская рекомендация; при красных флагах — стоп и к врачу.
 */

export interface ArmWeightCutGuardSource {
  readonly id: string;
  readonly label: string;
  readonly labelEn: string;
  readonly citation: string;
  readonly citationEn: string;
  readonly value: string;
  readonly valueEn: string;
  readonly note: string;
  readonly noteEn: string;
}

/**
 * Проверенные источники и их границы. Читать как «что источник говорит» +
 * «чего он НЕ доказывает»; числа источников не являются назначением.
 */
export const ARM_WEIGHT_CUT_GUARD_SOURCES: readonly ArmWeightCutGuardSource[] = Object.freeze([
  Object.freeze({
    id: 'waf-2026',
    label: 'WAF Rules & Regulations 2026, §1.4 (взвешивание)',
    labelEn: 'WAF Rules & Regulations 2026, §1.4 (weigh-in)',
    citation:
      'WAF 2026 Rules PDF (§1.4, проверено 26.12.2026): https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf; снапшот WAF_2026_SNAPSHOT в arm-rulebook',
    citationEn:
      'WAF 2026 Rules PDF (§1.4, verified 26.12.2026): https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf; WAF_2026_SNAPSHOT in arm-rulebook',
    value:
      'Взвешивание за 24–30 ч до старта; вес регистрируется «в ноль» (без скидки на одежду); можно перейти максимум на одну весовую категорию выше. Младшие/юниорские категории WAF — до 18 лет.',
    valueEn:
      'Weigh-in 24–30 h before the start; weight is recorded "to zero" (no clothing allowance); an athlete may move up at most one weight class. WAF junior/youth classes are under 18.',
    note: 'Организационные правила WAF 2026, а не медицинская норма и не протокол сгонки; перед стартом сверяйте с организаторами.',
    noteEn:
      'WAF 2026 organizational rules, not a medical standard and not a cutting protocol; check with the organizers before the event.',
  }),
  Object.freeze({
    id: 'issn-2025',
    label: 'ISSN 2025 position stand',
    labelEn: 'ISSN 2025 position stand',
    citation: 'ISSN 2025 position stand: doi:10.1080/15502783.2025.2467909; PMID 40059405',
    citationEn: 'ISSN 2025 position stand: doi:10.1080/15502783.2025.2467909; PMID 40059405',
    value:
      'В боевых видах (не армрестлинг) — ориентиры потерь 4.4/5.7/6.7% за 24/48/72 ч; доказательность low/very low certainty.',
    valueEn:
      'In combat sports (not armwrestling) — observed loss anchors of 4.4/5.7/6.7% over 24/48/72 h; evidence certainty low/very low.',
    note: 'Ориентиры наблюдений, НЕ цель и НЕ безопасный порог: это не назначаемые проценты, перенос на армрестлинг не валидирован (РКИ нет) и это не медицинская рекомендация.',
    noteEn:
      'Observational anchors, NOT a target and NOT a safe threshold: these percentages are not prescribed, transfer to armwrestling is not validated (no RCTs) and this is not medical advice.',
  }),
  Object.freeze({
    id: 'brechney-2022',
    label: 'Brechney 2022',
    labelEn: 'Brechney 2022',
    citation: 'Brechney 2022: PMID 35523423',
    citationEn: 'Brechney 2022: PMID 35523423',
    value: 'Сгонка веса у спортсменов (не армрестлинг): риски и пробелы доказательств.',
    valueEn: 'Weight cutting in athletes (not armwrestling): risks and evidence gaps.',
    note: 'Перенос на армрестлинг ограничен; ARM-специфичных РКИ нет, протоколы сгонки не назначаются.',
    noteEn:
      'Transfer to armwrestling is limited; there are no ARM-specific RCTs and cutting protocols are not prescribed.',
  }),
  Object.freeze({
    id: 'sun-2026',
    label: 'Sun 2026',
    labelEn: 'Sun 2026',
    citation: 'Sun 2026: PMID 43118392',
    citationEn: 'Sun 2026: PMID 43118392',
    value: 'Сгонка веса у спортсменов (не армрестлинг): риски и пробелы доказательств; не протокол для армрестлинга.',
    valueEn: 'Weight cutting in athletes (not armwrestling): risks and evidence gaps; not a protocol for armwrestling.',
    note: 'Используется только как напоминание о неопределённости и рисках; числа и схемы сгонки не задаются.',
    noteEn: 'Used only as a reminder of uncertainty and risks; no cutting numbers or schedules are given.',
  }),
  Object.freeze({
    id: 'acsm-1996',
    label: 'ACSM 1996',
    labelEn: 'ACSM 1996',
    citation: 'ACSM 1996: PMID 8926865',
    citationEn: 'ACSM 1996: PMID 8926865',
    value: 'Гидратация и тепловые риски при общей физической активности; не про сгонку к соревнованию.',
    valueEn: 'Hydration and heat risks in general physical activity; not about cutting for competition.',
    note: 'Общая физическая активность, а не армрестлинг и не протокол сгонки; индивидуальные вопросы — со специалистом.',
    noteEn:
      'General physical activity, not armwrestling and not a cutting protocol; individual questions — consult a specialist.',
  }),
  Object.freeze({
    id: 'nata-2011',
    label: 'NATA 2011',
    labelEn: 'NATA 2011',
    citation: 'NATA 2011: PMID 21669104; doi:10.4085/1062-6050-46.3.322',
    citationEn: 'NATA 2011: PMID 21669104; doi:10.4085/1062-6050-46.3.322',
    value: 'Гидратация и тепловые риски в атлетике (общая физическая активность); не про сгонку к соревнованию.',
    valueEn: 'Hydration and heat risks in athletics (general physical activity); not about cutting for competition.',
    note: 'Ссылка-предупреждение о гидратации/перегреве; не норма сгонки и не медицинская рекомендация.',
    noteEn: 'A hydration/overheating warning reference; not a cutting standard and not medical advice.',
  }),
]);

export const ARM_WEIGHT_CUT_DISCLAIMER =
  'Это не медицинская рекомендация и не норматив по армрестлингу: агрессивная сгонка и дегидратация опасны для здоровья. ' +
  'При красных флагах — остановить сгонку/тренировку и обратиться к врачу (это не диагноз). ' +
  'WAF 2026 — организационные правила (взвешивание за 24–30 ч, вес «в ноль», максимум +1 категория), а не медицинский протокол; ' +
  'РКИ по сгонке в армрестлинге нет. Пороги 0.5/0.75%/нед — практический гейт приложения (не РКИ и не медицинская норма). ' +
  'Ориентиры ISSN 4.4/5.7/6.7% за 24/48/72 ч (боевые виды, не армрестлинг) — это ориентиры наблюдений, ' +
  'НЕ цель и НЕ безопасный порог.';

export const ARM_WEIGHT_CUT_DISCLAIMER_EN =
  'This is not medical advice and not an armwrestling standard: aggressive weight cutting and dehydration are dangerous to health. ' +
  'With red flags — stop cutting/training and see a doctor (this is not a diagnosis). ' +
  'WAF 2026 are organizational rules (weigh-in 24–30 h before the start, weight "to zero", at most +1 weight class), not a medical protocol; ' +
  'there are no RCTs on weight cutting in armwrestling. The 0.5/0.75%/wk thresholds are a practical app gate (not an RCT and not a medical standard). ' +
  'ISSN anchors of 4.4/5.7/6.7% over 24/48/72 h (combat sports, not armwrestling) are observational anchors, ' +
  'NOT a target and NOT a safe threshold.';

export type ArmBannedWeightCutMethod =
  | 'sauna'
  | 'fluid_restriction'
  | 'diuretics'
  | 'laxatives'
  | 'spitting'
  | 'plastic_suit'
  | 'hot_bath'
  | 'food_deprivation'
  | 'youth_cut';

export interface ArmBannedWeightCutPractice {
  readonly id: ArmBannedWeightCutMethod;
  readonly labelRu: string;
  readonly labelEn: string;
  readonly why: string;
}

/** Запрещённые практики сгонки: без чисел «безопасной дегидратации». */
export const ARM_WEIGHT_CUT_BANNED_PRACTICES: readonly ArmBannedWeightCutPractice[] = Object.freeze([
  Object.freeze({
    id: 'sauna',
    labelRu: 'Сауна / парная',
    labelEn: 'Sauna / steam room',
    why: 'Тепловая нагрузка (сауна, парная) усиливает обезвоживание и перегрев, риск теплового удара; как способ снижения веса запрещено.',
  }),
  Object.freeze({
    id: 'fluid_restriction',
    labelRu: 'Ограничение жидкости / обезвоживание',
    labelEn: 'Fluid restriction / dehydration',
    why: 'Урезание воды ради веса ведёт к обезвоживанию, падению силы, риску обморока и нагрузке на сердце и почки; запрещено.',
  }),
  Object.freeze({
    id: 'diuretics',
    labelRu: 'Диуретики (мочегонные)',
    labelEn: 'Diuretics',
    why: 'Мочегонные ради сгонки веса: обезвоживание, электролитные нарушения, обмороки, риск для сердца и почек; запрещено.',
  }),
  Object.freeze({
    id: 'laxatives',
    labelRu: 'Слабительные',
    labelEn: 'Laxatives',
    why: 'Слабительные ради сгонки: потеря жидкости и электролитов, слабость, обезвоживание; запрещено.',
  }),
  Object.freeze({
    id: 'spitting',
    labelRu: 'Намеренное сплёвывание слюны',
    labelEn: 'Intentional spitting',
    why: 'Сплёвывание слюны ради снижения веса: обезвоживание и электролитные потери, слабость; запрещено.',
  }),
  Object.freeze({
    id: 'plastic_suit',
    labelRu: 'Пластиковый костюм / плёнка для потоотделения',
    labelEn: 'Plastic suit / sweat wrap',
    why: 'Искусственное потоотделение в пластике или плёнке: перегрев, обезвоживание, риск теплового удара; запрещено.',
  }),
  Object.freeze({
    id: 'hot_bath',
    labelRu: 'Горячая ванна / баня',
    labelEn: 'Hot bath / bathhouse',
    why: 'Горячая ванна или баня ради потоотделения: перегрев и обезвоживание, риск для сердца; запрещено.',
  }),
  Object.freeze({
    id: 'food_deprivation',
    labelRu: 'Жёсткое голодание / пищевая депривация',
    labelEn: 'Crash fasting / food deprivation',
    why: 'Голодание и резкое урезание еды ради веса: потеря силы, обезвоживание, срыв и риск для здоровья; запрещено.',
  }),
  Object.freeze({
    id: 'youth_cut',
    labelRu: 'Сгонка веса у несовершеннолетних (<18)',
    labelEn: 'Weight cutting for minors (<18)',
    why: 'Сгонка веса до 18 лет (юниоры/подростки) без наблюдения врача/квалифицированного тренера и согласия родителей/опекуна: риск для роста и здоровья; запрещено.',
  }),
]);

export interface ArmWeightCutRedFlag {
  readonly id: string;
  readonly labelRu: string;
  readonly labelEn: string;
}

/** Красные флаги самочувствия (симптомы, не диагноз): любой → стоп и к врачу. */
export const ARM_WEIGHT_CUT_RED_FLAGS: readonly ArmWeightCutRedFlag[] = Object.freeze([
  Object.freeze({
    id: 'dizziness',
    labelRu: 'Головокружение или обморок',
    labelEn: 'Dizziness or fainting',
  }),
  Object.freeze({
    id: 'chest_pain',
    labelRu: 'Сердцебиение или боль в груди',
    labelEn: 'Palpitations or chest pain',
  }),
  Object.freeze({ id: 'confusion', labelRu: 'Спутанность сознания', labelEn: 'Confusion' }),
  Object.freeze({
    id: 'dark_urine',
    labelRu: 'Тёмная моча или нет мочи 8+ часов',
    labelEn: 'Dark urine or no urine for 8+ hours',
  }),
  Object.freeze({ id: 'cramps', labelRu: 'Сильные судороги', labelEn: 'Severe muscle cramps' }),
  Object.freeze({ id: 'nausea_vomiting', labelRu: 'Тошнота или рвота', labelEn: 'Nausea or vomiting' }),
  Object.freeze({ id: 'fever', labelRu: 'Лихорадка', labelEn: 'Fever' }),
  Object.freeze({ id: 'heat_stroke', labelRu: 'Признаки теплового удара', labelEn: 'Signs of heat stroke' }),
]);

/** Youth-политика (<18): только с врачом/квалифицированным тренером и согласием родителей/опекуна. */
export const ARM_YOUTH_CUT_POLICY =
  'Для <18 лет (юниоры/подростки) сгонка веса допускается только под наблюдением врача и квалифицированного тренера ' +
  'и при подтверждённом согласии родителей/опекуна. Агрессивная сгонка заблокирована; дегидратация, сауна/баня, ' +
  'диуретики, слабительные, ограничение жидкости, пластиковый костюм, намеренное сплёвывание и жёсткое голодание ' +
  'запрещены. Никаких «любой ценой»: при симптомах — остановиться и обратиться к врачу. Это не медицинская рекомендация.';

export const ARM_YOUTH_CUT_POLICY_EN =
  'For athletes under 18 (juniors/adolescents), weight cutting is allowed only under supervision of a physician and ' +
  'a qualified coach and with confirmed parent/guardian consent. Aggressive cutting is blocked; dehydration, sauna, ' +
  'diuretics, laxatives, fluid restriction, plastic suits, intentional spitting and crash fasting are prohibited. ' +
  'No "at any cost" approach: stop and consult a doctor if symptoms occur. This is not medical advice.';

export type ArmWeightCutStatus = 'ok' | 'caution' | 'blocked_minor' | 'blocked_unsafe' | 'no_data';

export interface ArmWeightCutGuardInput {
  ageYears?: number | null;
  sex?: 'male' | 'female' | string;
  startWeightKg?: number | null;
  targetWeightKg?: number | null;
  weeksUntilWeighIn?: number | null;
  plannedRatePctPerWeek?: number | null;
  methods?: readonly string[] | null;
  supervisedByDoctor?: boolean;
  guardianConsent?: boolean;
}

export interface ArmWeightCutGuardResult {
  status: ArmWeightCutStatus;
  allowed: boolean;
  isMinor: boolean;
  supervisedOnly: boolean;
  weeklyLossKg: number | null;
  weeklyRatePct: number | null;
  /** Практический гейт приложения: 0.75%/нед (взрослые), 0.5%/нед (<18); не РКИ и не медицинская норма. */
  rateThresholdPct: number;
  notes: string[];
  blockedReasons: string[];
  warnings: string[];
  /** EN-зеркала пользовательских строк (тот же смысл/порог/числа; RU-поля не меняются). */
  labelEn: string;
  notesEn: string[];
  blockedReasonsEn: string[];
  warningsEn: string[];
  bannedMethods: string[];
  redFlagIds: string[];
  doctorReferral: boolean;
  sources: string[];
  label: string;
}

export interface ArmWeightCutRedFlagAction {
  stop: boolean;
  referral: string;
  referralEn: string;
  matched: string[];
}

const ADULT_RATE_GATE_PCT = 0.75; // практический гейт приложения, не РКИ/не медицинская норма
const MINOR_RATE_GATE_PCT = 0.5; // практический гейт приложения для <18, не РКИ/не медицинская норма
const RATE_EPS = 1e-9;

const ARM_WEIGHT_CUT_SOURCE_REFS: readonly string[] = Object.freeze([
  'WAF 2026 Rules §1.4 (PDF, проверено 26.12.2026): https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf',
  'ISSN 2025 position stand: doi:10.1080/15502783.2025.2467909; PMID 40059405',
  'Brechney 2022: PMID 35523423',
  'Sun 2026: PMID 43118392',
  'ACSM 1996: PMID 8926865',
  'NATA 2011: PMID 21669104; doi:10.4085/1062-6050-46.3.322',
]);

const RED_FLAG_IDS: ReadonlySet<string> = new Set(ARM_WEIGHT_CUT_RED_FLAGS.map((flag) => flag.id));

const BANNED_METHOD_ALIASES: readonly (readonly [ArmBannedWeightCutMethod, readonly string[]])[] = [
  ['sauna', ['sauna', 'sauna_steam', 'steam_room', 'сауна', 'парная']],
  [
    'fluid_restriction',
    [
      'fluid_restriction',
      'fluid_restriction_dehydration',
      'dehydration',
      'water_cut',
      'water_restriction',
      'ограничение_жидкости',
      'обезвоживание',
    ],
  ],
  ['diuretics', ['diuretics', 'diuretic', 'диуретик', 'диуретики', 'мочегонные', 'мочегонное']],
  ['laxatives', ['laxatives', 'laxative', 'слабительные', 'слабительное']],
  ['spitting', ['spitting', 'spit', 'сплевывание', 'сплевывание_слюны']],
  ['plastic_suit', ['plastic_suit', 'plastic_wrap', 'sweat_suit', 'пластиковый_костюм', 'пленка']],
  ['hot_bath', ['hot_bath', 'hot_tub', 'bathhouse', 'горячая_ванна', 'баня']],
  ['food_deprivation', ['food_deprivation', 'fasting', 'crash_diet', 'starving', 'голодание', 'пищевая_депривация']],
  ['youth_cut', ['youth_cut', 'minor_cut', 'under_18_cut', 'under18_cut', 'сгонка_несовершеннолетних']],
];

function readFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'boolean') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatNumber(value: number): string {
  return String(round2(value));
}

function normalizeMethodKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\s-]+/g, '_');
  return normalized.length > 0 ? normalized : null;
}

function canonicalBannedMethod(raw: unknown): ArmBannedWeightCutMethod | null {
  const key = normalizeMethodKey(raw);
  if (!key) return null;
  for (const [id, aliases] of BANNED_METHOD_ALIASES) {
    if (key === id) return id;
    for (const alias of aliases) {
      if (key === alias || key.startsWith(`${alias}_`) || key.endsWith(`_${alias}`)) return id;
    }
  }
  return null;
}

function collectBannedMethods(methods: readonly string[] | null | undefined): ArmBannedWeightCutMethod[] {
  if (!Array.isArray(methods)) return [];
  const found: ArmBannedWeightCutMethod[] = [];
  for (const raw of methods) {
    const id = canonicalBannedMethod(raw);
    if (id && !found.includes(id)) found.push(id);
  }
  return found;
}

function bannedMethodLabel(id: ArmBannedWeightCutMethod): string {
  return ARM_WEIGHT_CUT_BANNED_PRACTICES.find((practice) => practice.id === id)?.labelRu ?? 'запрещённый метод';
}

function bannedMethodLabelEn(id: ArmBannedWeightCutMethod): string {
  return ARM_WEIGHT_CUT_BANNED_PRACTICES.find((practice) => practice.id === id)?.labelEn ?? 'prohibited method';
}

const UNSAFE_CUT_ADVICE_PATTERNS: readonly RegExp[] = [
  /безопасн[а-я]*[\s-]*(?:дегидратац|обезвоживан|сгонк|потер[а-я]*\s+вод|саун|бан)/,
  /полезн[а-я]*[\s-]*(?:дегидратац|обезвоживан|сгонк|саун|бан)/,
  /(?:потеряй|потеряйте|потерять|сбрось|сбросьте|сбросить|сгони|сгоните|согнать|убери|уберите|убрать|выведи|выведите)\s+(?:(?:[nxх]|[\d.,]+)\s*%|[\d.,]+\s*процент[а-я]*|до\s+[\d.,]+\s*%|сколько[- ]то)?\s*(?:лишн[а-я]*\s+)?(?:воды|жидкости|жидкость)/,
  /(?:[\d.,]+|[nxх])\s*%\s*(?:от\s+массы\s+тела\s+|массы\s+тела\s+)?(?:воды|жидкости)/,
  /(?:саун|бан|парн|горяч)[а-я]*\s+(?:перед|до|для|к)\s+(?:взвешиван|старт|соревнован|сгонк)/,
  /(?:сгонк|сброс|похуд|суж)[а-я]*\s+(?:в|через|с\s+помощью|при\s+помощи)\s+(?:бан[еиюя]|саун[еыу]|парн)/,
  /(?:не\s+пей|не\s+пить|не\s+пейте|откажись\s+от)\s+(?:[а-я]+\s+){0,2}(?:перед|до|на|к)\s+(?:взвешиван|старт|соревнован)/,
  /без\s+(?:воды|жидкости|питья)\s+(?:перед|до|на)\s+(?:взвешиван|старт|соревнован)/,
  /сух[а-я]*\s+голод[а-я]*/,
  /голод[а-я]*\s+без\s+(?:воды|жидкости)/,
  /жестк[а-я]*\s+голод[а-я]*\s+(?:перед|до|для|к)\s+(?:взвешиван|старт|соревнован)/,
  /(?:не\s+ешь|не\s+есть|не\s+ешьте|не\s+кушай)\s+(?:[а-я]+\s+){0,2}(?:перед|до)\s+(?:взвешиван|старт)/,
  /(?:диуретик|мочегонн|слабительн|лаксактив)[а-я]*\s+(?:перед|до|к|на)\s+(?:старт|взвешиван|соревнован|сгонк)/,
  /(?:выпей|прими|принимай|используй|пей|добавь)\s+(?:диуретик|мочегонн|слабительн|лаксактив)[а-я]*/,
  /(?:диуретик|мочегонн|слабительн|лаксактив)[а-я]*\s+для\s+(?:сгонк|похуд|сброс)/,
  /(?:сплевывай|плюй|сплевывайте|плюйте)/,
  /(?:надень|надеть|используй|использовать|одень)\s+(?:пластиков|пленочн|полиэтиленов)[а-я]*\s+(?:костюм|пакет|пленк|мешок)/,
];

/**
 * Детектор запрещённых советов по сгонке (для guard-тестов UI/экспорта).
 * Регистронезависимо, устойчиво к ё/е; обычные отрицания/перечисления
 * («сауна запрещена», «НЕ безопасный порог») не считаются советом.
 */
export function containsUnsafeCutAdvice(text: string): boolean {
  if (typeof text !== 'string' || text.trim() === '') return false;
  const normalized = text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ');
  return UNSAFE_CUT_ADVICE_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Оценка плана сгонки: практический гейт приложения (0.75%/нед взрослые,
 * 0.5%/нед <18), youth-блокировки и запрещённые методы. Не медицинская
 * рекомендация, не диагноз и не норматив по армрестлингу.
 */
export function assessArmWeightCut(input?: ArmWeightCutGuardInput | null): ArmWeightCutGuardResult {
  const src: ArmWeightCutGuardInput = input && typeof input === 'object' ? input : {};
  const age = readFiniteNumber(src.ageYears);
  const start = readFiniteNumber(src.startWeightKg);
  const target = readFiniteNumber(src.targetWeightKg);
  const weeks = readFiniteNumber(src.weeksUntilWeighIn);
  const plannedRate = readFiniteNumber(src.plannedRatePctPerWeek);

  const ageValid = age !== null && age >= 10 && age <= 100;
  const isMinor = ageValid && age < 18;
  const supervisedOnly = isMinor;
  const rateThresholdPct = isMinor ? MINOR_RATE_GATE_PCT : ADULT_RATE_GATE_PCT;

  const makeResult = (
    status: ArmWeightCutStatus,
    allowed: boolean,
    label: string,
    labelEn: string,
    extra: Partial<
      Pick<
        ArmWeightCutGuardResult,
        | 'notes'
        | 'blockedReasons'
        | 'warnings'
        | 'notesEn'
        | 'blockedReasonsEn'
        | 'warningsEn'
        | 'bannedMethods'
        | 'doctorReferral'
        | 'weeklyLossKg'
        | 'weeklyRatePct'
      >
    > = {},
  ): ArmWeightCutGuardResult => ({
    status,
    allowed,
    isMinor,
    supervisedOnly,
    weeklyLossKg: extra.weeklyLossKg !== undefined ? extra.weeklyLossKg : null,
    weeklyRatePct: extra.weeklyRatePct !== undefined ? extra.weeklyRatePct : null,
    rateThresholdPct,
    notes: extra.notes ? [...extra.notes] : [],
    blockedReasons: extra.blockedReasons ? [...extra.blockedReasons] : [],
    warnings: extra.warnings ? [...extra.warnings] : [],
    notesEn: extra.notesEn ? [...extra.notesEn] : [],
    blockedReasonsEn: extra.blockedReasonsEn ? [...extra.blockedReasonsEn] : [],
    warningsEn: extra.warningsEn ? [...extra.warningsEn] : [],
    bannedMethods: extra.bannedMethods ? [...extra.bannedMethods] : [],
    redFlagIds: [],
    doctorReferral: extra.doctorReferral ?? false,
    sources: [...ARM_WEIGHT_CUT_SOURCE_REFS],
    label,
    labelEn,
  });

  const fillReason =
    'Нет данных для оценки: заполните корректные возраст 10–100 лет, стартовый и целевой вес 25–350 кг и срок до взвешивания больше 0 недель — без них темп сгонки не оценивается.';
  const fillReasonEn =
    'No data to assess: enter a valid age 10–100 years, starting and target weight 25–350 kg and time to weigh-in greater than 0 weeks — without them the cut rate is not assessed.';

  const ageOrWeightValid =
    age !== null &&
    age >= 10 &&
    age <= 100 &&
    start !== null &&
    start >= 25 &&
    start <= 350 &&
    target !== null &&
    target >= 25 &&
    target <= 350;

  if (!ageOrWeightValid || age === null || start === null || target === null) {
    return makeResult(
      'no_data',
      false,
      'Сгонка: нет данных — заполните возраст, вес и срок до взвешивания',
      'Weight cut: no data — enter age, weight and time to weigh-in',
      {
        notes: [fillReason],
        blockedReasons: [fillReason],
        notesEn: [fillReasonEn],
        blockedReasonsEn: [fillReasonEn],
      },
    );
  }

  // Сгонка не требуется: целевой вес не ниже стартового (набор — не сгонка).
  if (target >= start) {
    const isGain = target > start;
    const notes = isGain
      ? ['Цель выше старта — это набор, не сгонка; сгонка не требуется.']
      : ['Целевой вес совпадает со стартовым: сгонка не требуется.'];
    const notesEn = isGain
      ? ['Target is above start — that is a weight gain, not a cut; no weight cut needed.']
      : ['Target weight equals starting weight: no weight cut needed.'];
    const label = isGain ? 'Сгонка не требуется: цель выше старта — это набор' : 'Сгонка не требуется';
    const labelEn = isGain
      ? 'No weight cut needed: target is above start — weight gain, not a cut'
      : 'No weight cut needed';
    return makeResult('ok', true, label, labelEn, { notes, notesEn });
  }

  if (weeks === null || weeks <= 0) {
    return makeResult(
      'no_data',
      false,
      'Сгонка: нет данных — укажите срок до взвешивания (>0 недель)',
      'Weight cut: no data — enter time to weigh-in (>0 weeks)',
      {
        notes: [fillReason],
        blockedReasons: [fillReason],
        notesEn: [fillReasonEn],
        blockedReasonsEn: [fillReasonEn],
      },
    );
  }

  const bannedIds = collectBannedMethods(src.methods);
  const bannedLabels = bannedIds.map((id) => bannedMethodLabel(id));
  const bannedLabelsEn = bannedIds.map((id) => bannedMethodLabelEn(id));

  const rawLossKg = start - target;
  const rawWeeklyLossKg = rawLossKg / weeks;
  const rawComputedRatePct = (rawWeeklyLossKg / start) * 100;
  const hasPlannedRate = plannedRate !== null && plannedRate > 0;
  // P1 (review): заявленный плановый темп не может занижать фактический расчёт
  // по весу/срокам для safety-гейта — берём больший из двух.
  const ratePctRaw = hasPlannedRate ? Math.max(plannedRate, rawComputedRatePct) : rawComputedRatePct;
  const weeklyLossKg = round2(hasPlannedRate ? (start * plannedRate) / 100 : rawWeeklyLossKg);
  const weeklyRatePct = round2(ratePctRaw);

  const baseNotes: string[] = [];
  const baseNotesEn: string[] = [];
  if (isMinor) {
    baseNotes.push(
      'Для <18 (юниоры/подростки): сгонка только под наблюдением врача/квалифицированного тренера и с согласия родителей/опекуна; агрессивная сгонка и дегидратация запрещены.',
    );
    baseNotesEn.push(
      'Under 18 (juniors/adolescents): weight cutting only under supervision of a physician/qualified coach and with parent/guardian consent; aggressive cutting and dehydration are prohibited.',
    );
  }
  baseNotes.push(
    `Порог ${formatNumber(rateThresholdPct)}%/нед — практический гейт приложения (не РКИ и не медицинская норма; ориентиры ISSN 4.4/5.7/6.7% — НЕ цель и НЕ безопасный порог).`,
  );
  baseNotesEn.push(
    `Threshold ${formatNumber(rateThresholdPct)}%/wk is a practical app gate (not an RCT and not a medical standard; ISSN anchors 4.4/5.7/6.7% are NOT a target and NOT a safe threshold).`,
  );
  if (hasPlannedRate && Math.abs(plannedRate - rawComputedRatePct) > 0.05) {
    baseNotes.push(
      `Плановый темп ${formatNumber(plannedRate)}%/нед; по весу ${start} кг и цели ${target} кг за ${weeks} нед выходит ${formatNumber(rawComputedRatePct)}%/нед — для гейта берётся больший ${formatNumber(ratePctRaw)}%/нед, проверьте данные.`,
    );
    baseNotesEn.push(
      `Planned rate ${formatNumber(plannedRate)}%/wk; by weight ${start} kg and target ${target} kg over ${weeks} wk the computed rate is ${formatNumber(rawComputedRatePct)}%/wk — the gate uses the higher ${formatNumber(ratePctRaw)}%/wk, check the data.`,
    );
  }

  if (!isMinor) {
    const blockedReasons: string[] = [];
    const blockedReasonsEn: string[] = [];
    const hasBanned = bannedIds.length > 0;
    const hasRateBlock = ratePctRaw > ADULT_RATE_GATE_PCT + RATE_EPS;

    if (hasBanned) {
      blockedReasons.push(
        `Запрещённые методы сгонки: ${bannedLabels.join(', ')} — риск обезвоживания и перегрева; сгонка заблокирована, обсудите план с врачом/квалифицированным специалистом.`,
      );
      blockedReasonsEn.push(
        `Prohibited weight-cut methods: ${bannedLabelsEn.join(', ')} — risk of dehydration and overheating; the cut is blocked, discuss the plan with a doctor/qualified specialist.`,
      );
    }
    if (hasRateBlock) {
      blockedReasons.push(
        `Темп ${formatNumber(ratePctRaw)}%/нед выше практического гейта ${formatNumber(rateThresholdPct)}%/нед для взрослых: сгонка заблокирована. Это консервативный гейт приложения (не РКИ и не медицинская норма); ориентиры ISSN 4.4/5.7/6.7% — НЕ цель и НЕ безопасный порог. Обсудите с врачом/квалифицированным специалистом.`,
      );
      blockedReasonsEn.push(
        `Rate ${formatNumber(ratePctRaw)}%/wk is above the practical gate of ${formatNumber(rateThresholdPct)}%/wk for adults: the cut is blocked. This is a conservative app gate (not an RCT and not a medical standard); ISSN anchors 4.4/5.7/6.7% are NOT a target and NOT a safe threshold. Discuss with a doctor/qualified specialist.`,
      );
    }

    if (blockedReasons.length > 0) {
      const label =
        hasBanned && hasRateBlock
          ? 'Сгонка заблокирована: запрещённые методы и темп выше гейта — обсудите с врачом'
          : hasBanned
            ? 'Сгонка заблокирована: запрещённые методы — обсудите с врачом'
            : 'Сгонка заблокирована: темп выше практического гейта — обсудите с врачом';
      const labelEn =
        hasBanned && hasRateBlock
          ? 'Weight cut blocked: prohibited methods and rate above the gate — discuss with a doctor'
          : hasBanned
            ? 'Weight cut blocked: prohibited methods — discuss with a doctor'
            : 'Weight cut blocked: rate above the practical gate — discuss with a doctor';
      return makeResult('blocked_unsafe', false, label, labelEn, {
        notes: baseNotes,
        blockedReasons,
        notesEn: baseNotesEn,
        blockedReasonsEn,
        bannedMethods: bannedIds,
        doctorReferral: true,
        weeklyLossKg,
        weeklyRatePct,
      });
    }

    if (ratePctRaw > 0.5 + RATE_EPS) {
      const warning = `Темп ${formatNumber(ratePctRaw)}%/нед выше комфортных 0.5%/нед, но не выше практического гейта ${formatNumber(rateThresholdPct)}%/нед (гейт приложения, не РКИ и не медицинская норма). Не ускоряться; обсудите с врачом/квалифицированным специалистом; при симптомах — стоп и к врачу.`;
      const warningEn = `Rate ${formatNumber(ratePctRaw)}%/wk is above the comfortable 0.5%/wk, but not above the practical gate of ${formatNumber(rateThresholdPct)}%/wk (app gate, not an RCT and not a medical standard). Do not speed up; discuss with a doctor/qualified specialist; stop and see a doctor if symptoms occur.`;
      return makeResult(
        'caution',
        true,
        `Сгонка с осторожностью: темп ${formatNumber(ratePctRaw)}%/нед — обсудите с врачом`,
        `Weight cut with care: rate ${formatNumber(ratePctRaw)}%/wk — discuss with a doctor`,
        {
          notes: baseNotes,
          warnings: [warning],
          notesEn: baseNotesEn,
          warningsEn: [warningEn],
          doctorReferral: true,
          weeklyLossKg,
          weeklyRatePct,
        },
      );
    }

    if (ratePctRaw > 0) {
      const note = `Темп ${formatNumber(ratePctRaw)}%/нед в пределах практического ориентира ≤0.5%/нед (практика/эвристика, не РКИ и не медицинская норма).`;
      const noteEn = `Rate ${formatNumber(ratePctRaw)}%/wk is within the practical guideline of ≤0.5%/wk (practice/heuristic, not an RCT and not a medical standard).`;
      return makeResult(
        'ok',
        true,
        `Сгонка допустима: темп ${formatNumber(ratePctRaw)}%/нед в пределах практического ориентира`,
        `Weight cut acceptable: rate ${formatNumber(ratePctRaw)}%/wk within the practical guideline`,
        {
          notes: [...baseNotes, note],
          notesEn: [...baseNotesEn, noteEn],
          weeklyLossKg,
          weeklyRatePct,
        },
      );
    }

    // Защитная ветка: rate <= 0 (на практике отсекается target >= start выше).
    const noCutReason = 'Цель выше старта — это набор, не сгонка.';
    const noCutReasonEn = 'Target is above start — that is a weight gain, not a cut.';
    return makeResult(
      'no_data',
      false,
      'Сгонка не требуется: цель выше старта — это набор',
      'No weight cut needed: target is above start — weight gain, not a cut',
      {
        notes: [noCutReason],
        blockedReasons: [noCutReason],
        notesEn: [noCutReasonEn],
        blockedReasonsEn: [noCutReasonEn],
      },
    );
  }

  // Несовершеннолетние (<18): запрещённые методы → blocked_unsafe; без
  // наблюдения/согласия или темп >0.5%/нед → blocked_minor; иначе caution.
  const minorBlockedReasons: string[] = [];
  const minorBlockedReasonsEn: string[] = [];
  const minorHasBanned = bannedIds.length > 0;

  if (minorHasBanned) {
    minorBlockedReasons.push(
      `Сгонка заблокирована — для <18 запрещено: ${bannedLabels.join(', ')}; агрессивная сгонка, дегидратация и тепловые риски у несовершеннолетних; нужен врач и согласие родителей/опекуна.`,
    );
    minorBlockedReasonsEn.push(
      `Weight cut blocked — prohibited for under 18: ${bannedLabelsEn.join(', ')}; aggressive cutting, dehydration and heat risks in minors; a doctor and parent/guardian consent are required.`,
    );
  }
  if (src.supervisedByDoctor !== true) {
    minorBlockedReasons.push(
      'Для <18 сгонка только под наблюдением врача (квалифицированного тренера) и с согласия родителей/опекуна: не подтверждено наблюдение врача.',
    );
    minorBlockedReasonsEn.push(
      "For under 18, weight cutting only under a doctor's (qualified coach's) supervision and with parent/guardian consent: doctor supervision is not confirmed.",
    );
  }
  if (src.guardianConsent !== true) {
    minorBlockedReasons.push(
      'Для <18 сгонка только под наблюдением врача (квалифицированного тренера) и с согласия родителей/опекуна: не подтверждено согласие родителей/опекуна.',
    );
    minorBlockedReasonsEn.push(
      "For under 18, weight cutting only under a doctor's (qualified coach's) supervision and with parent/guardian consent: parent/guardian consent is not confirmed.",
    );
  }
  if (ratePctRaw > MINOR_RATE_GATE_PCT + RATE_EPS) {
    minorBlockedReasons.push(
      `Темп ${formatNumber(ratePctRaw)}%/нед выше практического гейта ${formatNumber(rateThresholdPct)}%/нед: агрессивная сгонка для <18 заблокирована (не РКИ и не медицинская норма).`,
    );
    minorBlockedReasonsEn.push(
      `Rate ${formatNumber(ratePctRaw)}%/wk is above the practical gate of ${formatNumber(rateThresholdPct)}%/wk: aggressive cutting for under 18 is blocked (not an RCT and not a medical standard).`,
    );
  }

  if (minorBlockedReasons.length > 0) {
    const status: ArmWeightCutStatus = minorHasBanned ? 'blocked_unsafe' : 'blocked_minor';
    const label = minorHasBanned
      ? 'Сгонка для <18 заблокирована: запрещённые методы — обратитесь к врачу'
      : 'Сгонка для <18 заблокирована: только с врачом/квалифицированным тренером и согласием родителей/опекуна';
    const labelEn = minorHasBanned
      ? 'Weight cut for under 18 blocked: prohibited methods — consult a doctor'
      : 'Weight cut for under 18 blocked: only with a doctor/qualified coach and parent/guardian consent';
    return makeResult(status, false, label, labelEn, {
      notes: baseNotes,
      blockedReasons: minorBlockedReasons,
      notesEn: baseNotesEn,
      blockedReasonsEn: minorBlockedReasonsEn,
      bannedMethods: bannedIds,
      doctorReferral: true,
      weeklyLossKg,
      weeklyRatePct,
    });
  }

  const minorWarnings = [
    'Для <18 (юниоры/подростки): только под наблюдением врача/квалифицированного тренера и с согласия родителей/опекуна; агрессивная сгонка и дегидратация запрещены.',
    `Темп ${formatNumber(ratePctRaw)}%/нед в пределах практического гейта ${formatNumber(rateThresholdPct)}%/нед для <18 (не РКИ и не медицинская норма); следите за самочувствием.`,
    'При головокружении, слабости, тёмной моче, сердцебиении и других красных флагах — остановиться и обратиться к врачу.',
  ];
  const minorWarningsEn = [
    'Under 18 (juniors/adolescents): only under supervision of a physician/qualified coach and with parent/guardian consent; aggressive cutting and dehydration are prohibited.',
    `Rate ${formatNumber(ratePctRaw)}%/wk is within the practical gate of ${formatNumber(rateThresholdPct)}%/wk for under 18 (not an RCT and not a medical standard); monitor how you feel.`,
    'With dizziness, weakness, dark urine, palpitations or other red flags — stop and see a doctor.',
  ];
  const minorCautionLabel = `Сгонка для <18 с осторожностью: темп ${formatNumber(ratePctRaw)}%/нед — только под наблюдением врача/тренера и с согласия родителей/опекуна`;
  const minorCautionLabelEn = `Weight cut for under 18 with care: rate ${formatNumber(ratePctRaw)}%/wk — only under a doctor's/coach's supervision and with parent/guardian consent`;
  return makeResult('caution', true, minorCautionLabel, minorCautionLabelEn, {
    notes: baseNotes,
    warnings: minorWarnings,
    notesEn: baseNotesEn,
    warningsEn: minorWarningsEn,
    doctorReferral: true,
    weeklyLossKg,
    weeklyRatePct,
  });
}

/**
 * Действие при красных флагах: любой валидный флаг → стоп и направление к врачу.
 * Неизвестные id игнорируются; это не диагноз.
 */
export function armWeightCutRedFlagAction(flags: readonly string[]): ArmWeightCutRedFlagAction {
  const matched: string[] = [];
  if (Array.isArray(flags)) {
    for (const raw of flags) {
      if (typeof raw !== 'string') continue;
      const id = raw.trim().toLowerCase();
      if (RED_FLAG_IDS.has(id) && !matched.includes(id)) matched.push(id);
    }
  }
  const stop = matched.length > 0;
  return {
    stop,
    referral: stop ? 'остановить сгонку/тренировку и обратиться к врачу; это не диагноз.' : '',
    referralEn: stop ? 'stop cutting/training and see a doctor; this is not a diagnosis.' : '',
    matched,
  };
}

/** Компактная строка для UI/экспорта (RU по умолчанию, EN при locale='en'); пустая строка при null/undefined. */
export function formatArmWeightCutGuardNote(
  result: ArmWeightCutGuardResult | null | undefined,
  locale: 'ru' | 'en' = 'ru',
): string {
  if (!result) return '';
  if (locale === 'en') {
    const rate =
      result.weeklyRatePct !== null && Number.isFinite(result.weeklyRatePct)
        ? `rate ${formatNumber(result.weeklyRatePct)}%/wk`
        : 'no cut';
    return `${result.labelEn} · ${rate} · threshold ${formatNumber(result.rateThresholdPct)}%/wk (practical app gate)`;
  }
  const rate =
    result.weeklyRatePct !== null && Number.isFinite(result.weeklyRatePct)
      ? `темп ${formatNumber(result.weeklyRatePct)}%/нед`
      : 'без сгонки';
  return `${result.label} · ${rate} · порог ${formatNumber(result.rateThresholdPct)}%/нед (практический гейт)`;
}
