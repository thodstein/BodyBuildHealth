/**
 * arm-recovery-evidence.engine.ts — P2-4: доказательный слой ARM о восстановлении,
 * сне, энергодиступности (REDs), составе тела, белке и рисках плеча в армрестлинге.
 *
 * Чистый модуль без storage/UI/Date/сети: константы + поиск.
 *
 * Честные границы:
 * - это НЕ медицинская рекомендация и НЕ персональный план питания;
 * - приложение не рассчитывает и не назначает калории, граммы белка, добавки и
 *   препараты: числа в источниках приведены только как цитата того, что говорит
 *   источник (и помечены как не назначение);
 * - уровни доказательности: консенсус экспертов / обзор / позиция общества /
 *   наблюдательное исследование; ARM-специфичных РКИ по сну/питанию нет;
 * - источники проверены 27.12.2026 (PubMed/Europe PMC, PMID + DOI ниже).
 */

export type ArmRecoveryEvidenceLevel = 'consensus' | 'review' | 'position' | 'observational';

export const ARM_RECOVERY_LEVEL_RU: Record<ArmRecoveryEvidenceLevel, string> = {
  consensus: 'консенсус экспертов',
  review: 'обзор',
  position: 'позиция общества',
  observational: 'наблюдательное',
};

export const ARM_RECOVERY_LEVEL_EN: Record<ArmRecoveryEvidenceLevel, string> = {
  consensus: 'expert consensus',
  review: 'review',
  position: 'society position stand',
  observational: 'observational',
};

export type ArmRecoveryTopicId = 'sleep' | 'energy' | 'body_comp' | 'protein' | 'humerus_risk';

export interface ArmRecoverySource {
  readonly id: string;
  readonly label: string;
  readonly labelEn: string;
  /** Строгая ссылка: автор/год + журнал + PMID + DOI (где есть). */
  readonly citation: string;
  readonly citationEn: string;
  /** Что именно утверждает источник (без переноса на индивидуальные дозировки). */
  readonly value: string;
  readonly valueEn: string;
  /** Чего источник НЕ доказывает и какие у него ограничения. */
  readonly note: string;
  readonly noteEn: string;
}

export interface ArmRecoveryTopic {
  readonly id: ArmRecoveryTopicId;
  readonly title: string;
  readonly titleEn: string;
  readonly summary: string;
  readonly summaryEn: string;
  readonly actions: readonly string[];
  readonly actionsEn: readonly string[];
  readonly sourceIds: readonly string[];
  readonly level: ArmRecoveryEvidenceLevel;
}

export const ARM_RECOVERY_DISCLAIMER =
  'Это не медицинская рекомендация, не диагноз и не персональный план питания: приложение не рассчитывает и не назначает ' +
  'калории, граммы белка, добавки или препараты. Числа из исследований приведены как цитата источника, а не как ваша норма. ' +
  'При стойкой усталости, болях, травмах или расстройстве пищевого поведения — обратитесь к врачу/спортивному диетологу. ' +
  'ARM-специфичных РКИ по сну и питанию нет; перенос общих рекомендаций на армрестлинг ограничен.';

export const ARM_RECOVERY_DISCLAIMER_EN =
  'This is not medical advice, a diagnosis or a personal nutrition plan: the app does not calculate or prescribe ' +
  'calories, grams of protein, supplements or drugs. Numbers from studies are quoted as what the source states, not as your target. ' +
  'With persistent fatigue, pain, injury or disordered eating — see a doctor / sports dietitian. ' +
  'There are no ARM-specific RCTs on sleep or nutrition; transfer of general recommendations to armwrestling is limited.';

/** Проверенные источники (PMID/DOI сверены 27.12.2026 через PubMed/Europe PMC). */
export const ARM_RECOVERY_SOURCES: readonly ArmRecoverySource[] = Object.freeze([
  Object.freeze({
    id: 'walsh-2021',
    label: 'Walsh 2021 · консенсус экспертов по сну атлетов',
    labelEn: 'Walsh 2021 · expert consensus on athlete sleep',
    citation: 'Walsh 2021, Br J Sports Med: PMID 33144349; doi:10.1136/bjsports-2020-102025',
    citationEn: 'Walsh 2021, Br J Sports Med: PMID 33144349; doi:10.1136/bjsports-2020-102025',
    value:
      'Элитные атлеты часто спят <7 ч/ночь и с фрагментацией сна; одна ночь без сна снижает результативность, ' +
      'а влияние частичного ограничения сна 1–3 ночи изучено недостаточно. Универсальные «7–9 ч» для всех вряд ли оптимальны — ' +
      'рекомендуют индивидуальный подход с учётом ощущаемой потребности во сне.',
    valueEn:
      'Elite athletes often sleep <7 h/night with fragmentation; one night without sleep reduces performance, ' +
      'while the effect of partial sleep restriction over 1–3 nights is insufficiently studied. A one-size-fits-all "7–9 h" is unlikely ideal — ' +
      'an individualised approach based on perceived sleep need is recommended.',
    note: 'Консенсус экспертов (не РКИ): авторы отмечают нехватку контролируемых исследований и данных по женщинам; это не норма сна для конкретного человека.',
    noteEn:
      'Expert consensus (not an RCT): the authors note a lack of controlled studies and female data; this is not a sleep standard for an individual.',
  }),
  Object.freeze({
    id: 'milewski-2014',
    label: 'Milewski 2014 · сон и травмы у подростков-атлетов',
    labelEn: 'Milewski 2014 · sleep and injuries in adolescent athletes',
    citation: 'Milewski 2014, J Pediatr Orthop: PMID 25028798; doi:10.1097/bpo.0000000000000151',
    citationEn: 'Milewski 2014, J Pediatr Orthop: PMID 25028798; doi:10.1097/bpo.0000000000000151',
    value:
      'В выборке 112 подростков-атлетов (12–18 лет) спящие в среднем <8 ч/ночь в 1,7 раза чаще имели спортивную травму, ' +
      'чем спящие ≥8 ч (95% ДИ 1,0–3,0; P=0,04; многофакторный анализ); часы сна и класс школы — лучшие независимые предикторы травм.',
    valueEn:
      'In a sample of 112 adolescent athletes (12–18 y), those sleeping <8 h/night on average were 1.7 times more likely ' +
      'to have had a sports injury than those sleeping ≥8 h (95% CI 1.0–3.0; P=0.04; multivariate analysis); sleep hours and school grade were the best independent predictors.',
    note: 'Одношкольный опрос + ретроспективные записи травм (Level III): связь, а не причинность; сон по самоотчёту.',
    noteEn:
      'Single-school survey + retrospective injury records (Level III): association, not causation; self-reported sleep.',
  }),
  Object.freeze({
    id: 'charest-2020',
    label: 'Charest & Grandner 2020 · обзор «сон и результативность»',
    labelEn: 'Charest & Grandner 2020 · review "sleep and performance"',
    citation: 'Charest 2020, Sleep Med Clin: PMID 32005349; doi:10.1016/j.jsmc.2019.11.005',
    citationEn: 'Charest 2020, Sleep Med Clin: PMID 32005349; doi:10.1016/j.jsmc.2019.11.005',
    value:
      'Сон — часть оптимизации результативности: влияет на физическую и когнитивную работоспособность, риск травм, ' +
      'восстановление и психическое здоровье; плохой сон у элитных атлетов распространён.',
    valueEn:
      'Sleep is a component of performance optimisation: it affects physical and cognitive performance, injury risk, ' +
      'recovery and mental health; poor sleep is prevalent among elite athletes.',
    note: 'Нарративный обзор, не РКИ и не ARM-специфичное исследование.',
    noteEn: 'Narrative review, not an RCT and not armwrestling-specific.',
  }),
  Object.freeze({
    id: 'mountjoy-2023-reds',
    label: 'Mountjoy 2023 · IOC consensus on REDs',
    labelEn: 'Mountjoy 2023 · IOC consensus on REDs',
    citation: 'Mountjoy 2023, Br J Sports Med: PMID 37752011; doi:10.1136/bjsports-2023-106994',
    citationEn: 'Mountjoy 2023, Br J Sports Med: PMID 37752011; doi:10.1136/bjsports-2023-106994',
    value:
      'Относительный энергодефицит в спорте (REDs) — синдром неблагоприятных последствий для здоровья и результативности ' +
      'у женщин и мужчин при низкой энергодиступности (энергия рациона не покрывает энерготраты тренировок). В консенсусе — ' +
      'обновлённые модели REDs, рекомендации по безопасной оценке состава тела и клинический инструмент REDs CAT2.',
    valueEn:
      'Relative Energy Deficiency in Sport (REDs) is a syndrome of deleterious health and performance outcomes ' +
      'in female and male athletes exposed to low energy availability (energy intake inadequate relative to exercise energy expenditure). ' +
      'The consensus outlines updated REDs models, guidelines for safe body composition assessment and the REDs CAT2 clinical tool.',
    note: 'Консенсус IOC; REDs CAT2 — клинический инструмент (скрининг и врач), а не самодиагностика; приложение не ставит диагноз и не назначает лечение.',
    noteEn:
      'IOC consensus; REDs CAT2 is a clinical tool (screening and physician-led diagnosis), not self-diagnosis; the app does not diagnose or treat.',
  }),
  Object.freeze({
    id: 'torstveit-2023-reds-prevention',
    label: 'Torstveit 2023 · профилактика REDs (IOC)',
    labelEn: 'Torstveit 2023 · prevention of REDs (IOC)',
    citation: 'Torstveit 2023, Br J Sports Med: PMID 37752004; doi:10.1136/bjsports-2023-106932',
    citationEn: 'Torstveit 2023, Br J Sports Med: PMID 37752004; doi:10.1136/bjsports-2023-106932',
    value:
      'Профилактика REDs строится на снижении воздействия проблемной низкой энергодиступности: образование, отказ от ' +
      'переоценки веса и «сухости» (особенно у молодых и субэлитных атлетов) и раннее выявление признаков.',
    valueEn:
      'REDs prevention focuses on reducing exposure to problematic low energy availability: education, de-emphasising ' +
      'body weight and leanness (especially in young and sub-elite athletes) and early identification of signs.',
    note: 'Нарративный обзор подгруппы IOC; не персональный план питания и не диагностический чек-лист.',
    noteEn: 'Narrative review by an IOC subgroup; not a personal nutrition plan and not a diagnostic checklist.',
  }),
  Object.freeze({
    id: 'stellingwerff-2023-reds-cat2',
    label: 'Stellingwerff 2023 · IOC REDs CAT2',
    labelEn: 'Stellingwerff 2023 · IOC REDs CAT2',
    citation: 'Stellingwerff 2023, Br J Sports Med: PMID 37752002; doi:10.1136/bjsports-2023-106914',
    citationEn: 'Stellingwerff 2023, Br J Sports Med: PMID 37752002; doi:10.1136/bjsports-2023-106914',
    value:
      'Единого валидированного диагностического теста REDs нет. REDs CAT2 — трёхшаговый процесс: скрининг → ' +
      'стратификация тяжести/риска → диагноз и план лечения у врача вместе с атлетом, тренером и командой.',
    valueEn:
      'There is no single validated diagnostic test for REDs. REDs CAT2 is a three-step process: screening → ' +
      'severity/risk stratification → physician-led diagnosis and treatment plan with the athlete, coach and their team.',
    note: 'Клинический инструмент; без врача не используется для диагноза и не заменяет обследование.',
    noteEn: 'A clinical tool; not for self-diagnosis without a physician and does not replace medical evaluation.',
  }),
  Object.freeze({
    id: 'delany-2025',
    label: 'Delany 2025 · обзор консенсусов по массе/составу тела',
    labelEn: 'Delany 2025 · scoping review of body mass/composition consensus statements',
    citation: 'Delany 2025, Sports Med: PMID 40841871; doi:10.1007/s40279-025-02285-4',
    citationEn: 'Delany 2025, Sports Med: PMID 40841871; doi:10.1007/s40279-025-02285-4',
    value:
      'Обзор 73 документов экспертных групп: индивидуальные, реалистичные и здоровье-ориентированные цели; постепенные изменения ' +
      '(пример из источников — потеря жира 0,5–1,0 кг/нед); поддержание энергодиступности выше 30 ккал/кг тощей массы/сут; ' +
      'белок 1,6–2,4 г/кг/сут за 4–6 приёмов; углеводы 3–12 г/кг/сут под тренировочные задачи.',
    valueEn:
      'Review of 73 expert-group documents: individualised, realistic and health-focused targets; gradual changes ' +
      '(source example — 0.5–1.0 kg/week fat loss); maintaining energy availability above 30 kcal/kg fat-free mass/day; ' +
      'protein 1.6–2.4 g/kg/day across 4–6 feeds; carbohydrate 3–12 g/kg/day based on training demands.',
    note: 'Свод экспертных рекомендаций, а не индивидуальная прескрипция; числа приведены как в источнике и не являются назначением приложения.',
    noteEn:
      'A synthesis of expert recommendations, not an individual prescription; numbers are quoted as in the source and are not a prescription from the app.',
  }),
  Object.freeze({
    id: 'jager-2017',
    label: 'Jäger 2017 · ISSN protein and exercise',
    labelEn: 'Jäger 2017 · ISSN protein and exercise',
    citation: 'Jäger 2017, J Int Soc Sports Nutr: PMID 28642676; doi:10.1186/s12970-017-0177-8',
    citationEn: 'Jäger 2017, J Int Soc Sports Nutr: PMID 28642676; doi:10.1186/s12970-017-0177-8',
    value:
      'Для большинства тренирующихся достаточно 1,4–2,0 г белка/кг/сут; в гипокалорийных периодах силовым атлетам может ' +
      'требоваться 2,3–3,1 г/кг/сут для сохранения тощей массы; приёмы белка распределяют каждые 3–4 ч.',
    valueEn:
      'For most exercising individuals 1.4–2.0 g protein/kg/day is sufficient; during hypocaloric periods resistance-trained ' +
      'athletes may need 2.3–3.1 g/kg/day to retain lean mass; protein feeds are spread every 3–4 h.',
    note: 'Позиция ISSN (обзор литературы), не персональная дозировка; приложение не считает граммы и не назначает добавки.',
    noteEn:
      'ISSN position stand (literature review), not a personal dosage; the app does not calculate grams or prescribe supplements.',
  }),
  Object.freeze({
    id: 'thomas-2016',
    label: 'Thomas 2016 · ACSM/AND/DC Nutrition and Athletic Performance',
    labelEn: 'Thomas 2016 · ACSM/AND/DC Nutrition and Athletic Performance',
    citation: 'Thomas 2016, Med Sci Sports Exerc: PMID 26891166; doi:10.1249/MSS.0000000000000852',
    citationEn: 'Thomas 2016, Med Sci Sports Exerc: PMID 26891166; doi:10.1249/MSS.0000000000000852',
    value:
      'Вид, количество и время приёма еды, жидкости и добавок влияют на здоровье, результативность и восстановление; ' +
      'стратегии питания подбираются под спортсмена и вид спорта.',
    valueEn:
      'The type, amount and timing of food, fluids and supplements affect health, performance and recovery; ' +
      'nutrition strategies are individualised to the athlete and sport.',
    note: 'Общее спортивное питание (не армрестлинг-специфично); не персональный план и не дозирование добавок.',
    noteEn: 'General sports nutrition (not armwrestling-specific); not a personal plan and not supplement dosing.',
  }),
  Object.freeze({
    id: 'aragon-2026',
    label: 'Aragon 2026 · ISSN diets for body weight reduction',
    labelEn: 'Aragon 2026 · ISSN diets for body weight reduction',
    citation: 'Aragon 2026, J Int Soc Sports Nutr: PMID 42867412; doi:10.1080/15502783.2026.2740266',
    citationEn: 'Aragon 2026, J Int Soc Sports Nutr: PMID 42867412; doi:10.1080/15502783.2026.2740266',
    value:
      'Диеты для снижения массы различаются величиной и линейностью дефицита энергии и составом БЖУ; факторы подбирают ' +
      'индивидуально под предпочтения, переносимость и цели. Позиция не рассматривает острую дегидратационную сгонку, препараты и бариатрию.',
    valueEn:
      'Diets for body weight reduction differ by the magnitude and linearity of the energy deficit and macronutrient composition; ' +
      'factors are tailored to individual preferences, tolerance and goals. The position does not address acute dehydration-based weight cutting, drugs or bariatric surgery.',
    note: 'Позиция ISSN 2026; не протокол сгонки к взвешиванию и не персональная прескрипция.',
    noteEn: 'ISSN 2026 position stand; not a weight-cutting protocol and not an individual prescription.',
  }),
  Object.freeze({
    id: 'ogumsogutlu-2026',
    label: 'Öğümsöğütlü 2026 · переломы плеча в армрестлинге (видеоанализ)',
    labelEn: 'Öğümsöğütlü 2026 · humeral fractures in armwrestling (video analysis)',
    citation: 'Öğümsöğütlü 2026, BMC Sports Sci Med Rehabil: PMID 42204597; doi:10.1186/s13102-026-01763-0',
    citationEn: 'Öğümsöğütlü 2026, BMC Sports Sci Med Rehabil: PMID 42204597; doi:10.1186/s13102-026-01763-0',
    value:
      '74 видео переломов диафиза плеча в армрестлинге сравнили с 74 травмированными соперниками: переломы чаще возникали ' +
      'при повороте туловища в сторону атаки (p<0,001) и при нарушении оси «кисть–локоть–плечо»/заднем положении кисти ' +
      'относительно плеча (81,1% случаев; p<0,001); в защитной зоне — 62,2% переломов.',
    valueEn:
      '74 videos of humeral shaft fractures in armwrestling were compared with 74 non-injured opponents: fractures were more frequent ' +
      'with trunk rotation toward the attack direction (p<0.001) and with disruption of the hand–elbow–shoulder axis / posterior wrist ' +
      'position relative to the shoulder (81.1% of cases; p<0.001); defensive-zone fractures — 62.2%.',
    note: 'Наблюдательное видеоисследование (Level 4): связь, а не доказательство причинности; это не медицинская рекомендация и не «безопасная техника».',
    noteEn:
      'Observational video study (Level 4): association, not proof of causation; this is not medical advice and not a "safe technique".',
  }),
]);

export const ARM_RECOVERY_TOPICS: readonly ArmRecoveryTopic[] = Object.freeze([
  Object.freeze({
    id: 'sleep',
    title: 'Сон и восстановление',
    titleEn: 'Sleep and recovery',
    summary:
      'Сон — базовая часть восстановления и профилактики травм. Универсальной «нормы часов» нет: ориентир индивидуализируют ' +
      'под ощущаемую потребность во сне, а хронический недосып бьёт по результативности и риску травм.',
    summaryEn:
      'Sleep is a core part of recovery and injury prevention. There is no universal "hours standard": the target is individualised ' +
      'to perceived sleep need, while chronic short sleep hurts performance and raises injury risk.',
    actions: Object.freeze([
      'Держите стабильное время подъёма и отхода ко сну — особенно в недели пиковых нагрузок и перед стартом.',
      'Не жертвуйте сном ради лишней тренировки или «добивки» объёма: недосып снижает результативность и повышает риск травм.',
      'Подросткам (<18) высыпаться особенно важно: в исследовании сон <8 ч/ночь ассоциировался с травмами (связь, не причинность).',
      'Если сон хронически короткий или фрагментированный — наладьте гигиену сна и обсудите это с врачом, а не компенсируйте кофеином.',
    ]),
    actionsEn: Object.freeze([
      'Keep a stable bedtime and wake time — especially in peak weeks and before a competition.',
      'Do not trade sleep for an extra session or more volume: short sleep reduces performance and raises injury risk.',
      'Adolescents (<18) should particularly protect sleep: in one study sleeping <8 h/night was associated with injuries (association, not causation).',
      'If sleep is chronically short or fragmented — fix sleep hygiene and discuss it with a doctor rather than compensating with caffeine.',
    ]),
    sourceIds: Object.freeze(['walsh-2021', 'milewski-2014', 'charest-2020']),
    level: 'consensus',
  }),
  Object.freeze({
    id: 'energy',
    title: 'Энергодиступность и REDs',
    titleEn: 'Energy availability and REDs',
    summary:
      'Хроническая низкая энергодиступность (еда не покрывает тренировочные энерготраты) ухудшает здоровье и результативность ' +
      'у женщин и мужчин. Профилактика и раннее выявление — приоритет; приложение не диагностирует REDs.',
    summaryEn:
      'Chronic low energy availability (energy intake not covering exercise energy expenditure) harms health and performance ' +
      'in both female and male athletes. Prevention and early recognition are the priority; the app does not diagnose REDs.',
    actions: Object.freeze([
      'В фазе снижения веса следите за самочувствием: постоянная усталость, падение результатов, частые травмы, проблемы со сном или настроением — повод остановить дефицит и обратиться к врачу или спортивному диетологу.',
      'Не копируйте «сгонку» из соцсетей и не урезайте питание «до минимума»: это зона риска REDs.',
      'Оценку REDs и состава тела проводит специалист (REDs CAT2 — клинический инструмент); диагноз ставит врач, а не приложение.',
      'Не переоценивайте вес и «сухость»: экспертные группы советуют здоровье-ориентированные цели и постепенные изменения.',
    ]),
    actionsEn: Object.freeze([
      'During a weight-loss phase watch how you feel: persistent fatigue, falling results, frequent injuries, sleep or mood problems — stop the deficit and see a doctor or sports dietitian.',
      'Do not copy "weight cuts" from social media and do not cut food "to a minimum": that is the REDs risk zone.',
      'REDs and body composition assessment is done by a specialist (REDs CAT2 is a clinical tool); a physician makes the diagnosis, not the app.',
      'Do not overvalue weight and leanness: expert groups advise health-focused goals and gradual changes.',
    ]),
    sourceIds: Object.freeze(['mountjoy-2023-reds', 'torstveit-2023-reds-prevention', 'stellingwerff-2023-reds-cat2']),
    level: 'consensus',
  }),
  Object.freeze({
    id: 'body_comp',
    title: 'Состав тела: измерения без фанатизма',
    titleEn: 'Body composition: measure sensibly',
    summary:
      'Состав тела — инструмент контроля динамики, а не самоцель. Экспертные группы советуют постепенные, реалистичные и ' +
      'здоровье-ориентированные цели, а не гонку за цифрой на весах.',
    summaryEn:
      'Body composition is a tool to track trends, not a goal in itself. Expert groups advise gradual, realistic and ' +
      'health-focused targets instead of chasing a number on the scale.',
    actions: Object.freeze([
      'Меряйте в одинаковых условиях (одно устройство, время дня, режим воды и еды) и смотрите на тренд за недели, а не на один замер.',
      'Резкие изменения рациона и «сушки» без специалиста — риск для силы, сухожилий и здоровья; цели должны быть постепенными.',
      'Быстрые отвесы и «сгонка» воды не равны потере жира и не делают технику безопаснее.',
      'Для оценки состава тела и плана снижения веса используйте рекомендации спортивного диетолога/врача, а не приложение.',
    ]),
    actionsEn: Object.freeze([
      'Measure under the same conditions (same device, time of day, food and fluid routine) and look at the trend over weeks, not a single reading.',
      'Aggressive diets and "drying out" without a specialist risk strength, tendons and health; targets should be gradual.',
      'Quick drops and water cuts are not fat loss and do not make technique safer.',
      'For body composition assessment and a weight-loss plan, use a sports dietitian/doctor rather than the app.',
    ]),
    sourceIds: Object.freeze(['delany-2025', 'mountjoy-2023-reds', 'aragon-2026']),
    level: 'review',
  }),
  Object.freeze({
    id: 'protein',
    title: 'Белок и топливо для тренировок',
    titleEn: 'Protein and fuel for training',
    summary:
      'Экспертные позиции сходятся: важнее достаточный белок и энергия в течение дня, чем «волшебное окно» или конкретная диета. ' +
      'Числа из источников — ориентир специалистов, а не персональное назначение приложения.',
    summaryEn:
      'Expert position stands agree: sufficient protein and energy across the day matter more than a "magic window" or a specific diet. ' +
      'Numbers from the sources are guidance for professionals, not a personal prescription from the app.',
    actions: Object.freeze([
      'Распределяйте белок по нескольким приёмам пищи в течение дня, а не одной большой порцией вечером.',
      'В период снижения веса белок и энергия особенно важны для сохранения мышц — обсудите рацион со специалистом.',
      'Добавки — не магия: приложение не назначает дозы и препараты; любые добавки — с врачом/диетологом и проверкой состава.',
      'Нужны цифры под ваш вес и цель — к спортивному диетологу: приложение осознанно не считает калории и граммы белка.',
    ]),
    actionsEn: Object.freeze([
      'Spread protein across several meals during the day rather than one large evening portion.',
      'In a weight-loss phase protein and energy are especially important to preserve muscle — discuss your diet with a specialist.',
      'Supplements are not magic: the app does not prescribe doses or drugs; any supplement — with a doctor/dietitian and third-party testing.',
      'Need numbers for your body weight and goal — see a sports dietitian: the app deliberately does not calculate calories or protein grams.',
    ]),
    sourceIds: Object.freeze(['jager-2017', 'thomas-2016', 'delany-2025']),
    level: 'position',
  }),
  Object.freeze({
    id: 'humerus_risk',
    title: 'Плечо в армрестлинге: опасные положения',
    titleEn: 'Humerus in armwrestling: high-risk positions',
    summary:
      'Видеоанализ 74 переломов диафиза плеча в армрестлинге связывает травмы с поворотом туловища в сторону атаки и ' +
      'нарушением оси «кисть–локоть–плечо». Это фактор риска из наблюдений, а не «безопасная техника».',
    summaryEn:
      'Video analysis of 74 humeral shaft fractures in armwrestling links injuries to trunk rotation toward the attack direction and ' +
      'disruption of the hand–elbow–shoulder axis. This is an observational risk factor, not a "safe technique".',
    actions: Object.freeze([
      'Держите кисть, локоть и плечо в одной плоскости и не «скручивайте» корпус в сторону атаки через руку.',
      'При резкой боли или хрусте в плече во время борьбы — немедленно прекратите нагрузку и обратитесь за медицинской помощью.',
      'Разбирайте технику с тренером; это наблюдение о факторах риска, а не гарантия безопасности и не медицинская рекомендация.',
    ]),
    actionsEn: Object.freeze([
      'Keep hand, elbow and shoulder in one plane and do not rotate the trunk toward the attack direction through the arm.',
      'With sudden shoulder pain or a snap during a match — stop loading immediately and seek medical care.',
      'Review technique with a coach; this is an observation about risk factors, not a safety guarantee and not medical advice.',
    ]),
    sourceIds: Object.freeze(['ogumsogutlu-2026']),
    level: 'observational',
  }),
]);

const SOURCE_BY_ID = new Map<string, ArmRecoverySource>(ARM_RECOVERY_SOURCES.map((s) => [s.id, s]));

/** Тема по id (или undefined для неизвестного id; прототипные ключи игнорируются). */
export function armRecoveryTopic(id: string): ArmRecoveryTopic | undefined {
  return ARM_RECOVERY_TOPICS.find((t) => t.id === id);
}

/** Все проверенные источники темы в порядке `sourceIds` (неизвестные id отбрасываются). */
export function armRecoverySourcesFor(topicId: ArmRecoveryTopicId): ArmRecoverySource[] {
  const topic = armRecoveryTopic(topicId);
  if (!topic) return [];
  const out: ArmRecoverySource[] = [];
  for (const id of topic.sourceIds) {
    const s = SOURCE_BY_ID.get(id);
    if (s) out.push(s);
  }
  return out;
}

export interface ArmRecoverySearchHit {
  kind: 'topic' | 'source';
  id: string;
  topicId?: ArmRecoveryTopicId;
}

/**
 * Поиск по темам и источникам (RU и EN одновременно). Пустой запрос → все темы.
 * Возвращает детерминированный список: сначала темы, затем источники, без дублей.
 */
export function searchArmRecovery(query: string): ArmRecoverySearchHit[] {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  const hits: ArmRecoverySearchHit[] = [];
  const seen = new Set<string>();
  const matchesTopic = (t: ArmRecoveryTopic): boolean => {
    if (!q) return true;
    const hay = [t.title, t.titleEn, t.summary, t.summaryEn, ...t.actions, ...t.actionsEn]
      .concat(
        armRecoverySourcesFor(t.id).flatMap((s) => [
          s.label,
          s.labelEn,
          s.citation,
          s.value,
          s.valueEn,
          s.note,
          s.noteEn,
        ]),
      )
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  };
  for (const t of ARM_RECOVERY_TOPICS) {
    if (matchesTopic(t)) {
      hits.push({ kind: 'topic', id: t.id });
      seen.add('topic:' + t.id);
    }
  }
  for (const s of ARM_RECOVERY_SOURCES) {
    const hay = [s.label, s.labelEn, s.citation, s.citationEn, s.value, s.valueEn, s.note, s.noteEn]
      .join(' ')
      .toLowerCase();
    if (!q || hay.includes(q)) {
      const key = 'source:' + s.id;
      if (!seen.has(key)) {
        hits.push({ kind: 'source', id: s.id });
        seen.add(key);
      }
    }
  }
  return hits;
}

/** Число источников с PMID/DOI (для честной подписи «N из M с PMID/DOI»). */
export function countArmRecoverySourcesWithDoi(): number {
  return ARM_RECOVERY_SOURCES.filter((s) => /PMID/i.test(s.citation) && /doi:/i.test(s.citation)).length;
}
