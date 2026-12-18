/**
 * arm-autocoach.engine.ts — wave 8: контент-движок «Автокоуч ARM».
 *
 * Библиотека подсказок по технике, делоду, столу, рискам, восстановлению и старту.
 * Чистый детерминированный модуль: без RNG/дат/storage/UI, безопасен на пустом
 * и битом входе.
 *
 * Источники (факты и числа не выдумываются):
 *  - техника/движения — контекст Wikipedia «Arm wrestling» (указатель практики,
 *    НЕ доказательство) + практика ARM-методики (`arm-technique-curriculum.engine.ts`,
 *    `arm-biomechanics.engine.ts`);
 *  - делод/стол/восстановление/старт — существующие ARM-движки (`arm-builder.engine.ts`,
 *    `arm-table.engine.ts`, `arm-readiness.engine.ts`, `arm-acwr.engine.ts`,
 *    `arm-pain-monitor.engine.ts`, `arm-return-to-load.engine.ts`, `arm-regimen.engine.ts`,
 *    `arm-warmup.engine.ts`) и WAF 2026 Rules (разд. 1.4/1.4.2/1.4.6; сверить с организаторами);
 *  - травмы и баланс ротаторов — PubMed-абстракты: PMID 33996446 (narrative review),
 *    PMID 35528993 (systematic review, LOE 4), PMID 29309719 (retrospective cohort),
 *    PMID 41696553 (cross-sectional, n=17). Уровни доказательности — в поле `level`.
 *  - wave 14 (2026-12-18), PubMed 2024–2026: PMID 42741895 (онлайн-опрос, n=46, самоотчёт,
 *    exploratory), PMID 42204597 (ретроспективный видео-анализ, 74 перелома vs 74 контроля),
 *    PMID 43114372 (case-control, 19 vs 19, подростки), PMID 40030076 (сравнительное
 *    поперечное, n=9 vs 9). Уровни — ближайшие из ArmAutocoachLevel + оговорки в тексте.
 *
 * Контент — практика/обзор, не медицинская рекомендация.
 */
import { armAcwrZoneFor, type ArmAcwrZone } from './arm-acwr.engine';

export type ArmAutocoachSectionId = 'technique' | 'deload' | 'table' | 'risk' | 'recovery' | 'meet';

export type ArmAutocoachLevel = 'practice' | 'review' | 'cohort' | 'systematic_review' | 'cross_sectional';

export interface ArmAutocoachSectionDef {
  id: ArmAutocoachSectionId;
  title: string;
}

export interface ArmAutocoachTip {
  id: string;
  section: ArmAutocoachSectionId;
  title: string;
  advice: string[];
  source: string;
  level?: ArmAutocoachLevel;
}

export interface ArmAutocoachBuiltSection {
  id: ArmAutocoachSectionId;
  title: string;
  tips: ArmAutocoachTip[];
}

export interface ArmAutocoachInput {
  discipline?: string;
  level?: string;
  weeks?: number;
  readiness?: string;
  acwr?: number | null;
  focus?: string | null;
}

export interface ArmAutocoachResult {
  tips: ArmAutocoachTip[];
  sections: ArmAutocoachBuiltSection[];
  rationale: string[];
}

export const ARM_AUTOCOACH_SECTIONS: ArmAutocoachSectionDef[] = [
  { id: 'technique', title: 'Техника' },
  { id: 'deload', title: 'Делод и разгрузка' },
  { id: 'table', title: 'Стол и силовая работа' },
  { id: 'risk', title: 'Риски и травмы' },
  { id: 'recovery', title: 'Восстановление' },
  { id: 'meet', title: 'Старт и взвешивание' },
];

const TECHNIQUE_SOURCE = 'контекст: Wikipedia Arm wrestling + практика ARM-методики';

export const ARM_AUTOCOACH_TIPS: ArmAutocoachTip[] = [
  /* ── Техника ───────────────────────────────────────────────────────────── */
  {
    id: 'technique-start',
    section: 'technique',
    title: 'Старт: до команды',
    advice: [
      'Плечо над кистью, локоть под столом, корпус за рукой — до Ready…Go.',
      'На старте не рвись рывком: сначала зацеп и постановка хвата, потом давление.',
      'Глубокий зацеп, большой палец закрыт, запястье нейтрально (arm-technique-curriculum.engine.ts).',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-hook',
    section: 'technique',
    title: 'Hook (внутренняя техника)',
    advice: [
      'Вход — супинацией и сгибанием кисти (cup), а не пронацией.',
      'Локоть близко, тяни корпусом и спиной (back pressure), не отпускай зацеп.',
      'Держи кисть закрытой: супинация + cup — база hook.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-toproll',
    section: 'technique',
    title: 'Toproll (наружная техника)',
    advice: [
      'Поднимай risers и разворачивай кисть (pronation), не теряя зацеп.',
      'Локоть на месте, тяни к себе-вниз; зацеп пальцами — часть давления.',
      'Toproll — рычаг кисти против более сильного соперника.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-press',
    section: 'technique',
    title: 'Press (дожим корпусом)',
    advice: [
      'Дави вбок/перпендикулярно с локтем на подушке, плавный налив вместо рывка.',
      'Корпус уходит за руку (за кисть) — не жми «через руку», когда плечо впереди кисти.',
      'Входи в press из выигранной позиции; в проигрыше лучше сдать, чем тянуть через боль.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-cupping',
    section: 'technique',
    title: 'Cupping (сгибание кисти к себе)',
    advice: [
      'Закрывай кисть пальцами к себе и удерживай cup под тягой соперника.',
      'Открытая кисть теряет рычаг: cup тренируй вместе с хватом и большим пальцем.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-pronation',
    section: 'technique',
    title: 'Pronation (вращение внутрь)',
    advice: [
      'Вращай кисть внутрь через предплечье — вход в toproll и удержание накрытия.',
      'Не разворачивайся корпусом раньше кисти: сначала pronation, потом тяга.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-supination',
    section: 'technique',
    title: 'Supination (вращение наружу)',
    advice: [
      'Супинируй кисть и одновременно закрывай cup — вход в hook.',
      'Слабая супинация разворачивает hook в toproll соперника; тренируй отдельно.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-rising',
    section: 'technique',
    title: 'Rising (подъём кисти и пальцев)',
    advice: [
      'Поднимай костяшки/пальцы выше — высота кисти решает рычаг в toproll.',
      'Rising держи вместе с pronation: разворот без подъёма теряет зацеп.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-side-back-pressure',
    section: 'technique',
    title: 'Side pressure и back pressure',
    advice: [
      'Side pressure — давление вбок; back pressure — тяга на себя корпусом и спиной.',
      'Сначала выиграй позицию кисти/корпуса, потом добавляй бок; в проигрыше не дожимай через боль.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },
  {
    id: 'technique-posting',
    section: 'technique',
    title: 'Posting (упор в стол)',
    advice: [
      'Держи posting-линию: кисть выше, дави в стол, локоть внутрь.',
      'Не теряй posting под нагрузкой — иначе кисть разворачивают, а плечо уходит вперёд.',
    ],
    source: TECHNIQUE_SOURCE,
    level: 'practice',
  },

  /* ── Делод ─────────────────────────────────────────────────────────────── */
  {
    id: 'deload-full',
    section: 'deload',
    title: 'Полный делод',
    advice: [
      'Неделя разгрузки по плану ARM: weekMult 0.6 → объём −40% к рабочей неделе (arm-builder.engine.ts).',
      'Частота сессий сохраняется, но стол лёгкий или без живого стола; техника и сухожилия важнее цифры.',
      'В базовом ARM-билдере делод — по расписанию фаз плана (обычно каждая 4-я неделя; для 50+ — каждая 3-я; в пиковых целях — своя карта; distributeArmPhases, arm-builder.engine.ts) — сверяйтесь с планом.',
    ],
    source:
      'практика ARM-методики (arm-builder.engine.ts: weekMult 0.6, distributeArmPhases deloadEvery 4/3; arm-methodology.ts: делод −40%)',
    level: 'practice',
  },
  {
    id: 'deload-mini',
    section: 'deload',
    title: 'Мини-делод: объём −40%',
    advice: [
      'Если полная разгрузочная неделя не вписывается: одна неделя с объёмом −40% (weekMult 0.6, arm-builder.engine.ts).',
      'Убери тяжёлый стол и отказные подходы, сохрани технику и лёгкий кровоток; затем возвращайся к плану.',
      'Практика ArmProgress (arm-methodology.ts): лёгкая неделя с −⅓ объёма и без живого стола — тоже допустимый вариант.',
    ],
    source: 'практика ARM-методики (arm-builder.engine.ts: weekMult 0.6; arm-methodology.ts: −⅓ ArmProgress)',
    level: 'practice',
  },
  {
    id: 'deload-hold',
    section: 'deload',
    title: 'Удержание без делода',
    advice: [
      'Если делод не нужен: одну неделю не повышай вес и объём, держи RIR с запасом.',
      'При жёлтой готовности — мягкий срез объёма (arm-adaptive-taper.engine.ts, arm-diary-autoreg.engine.ts), без героизма.',
      'Делод — инструмент управления усталостью, а не обязательный стимул (arm-methodology.ts).',
    ],
    source: 'практика ARM-методики (arm-builder.engine.ts, arm-adaptive-taper.engine.ts, arm-methodology.ts)',
    level: 'practice',
  },

  /* ── Стол ──────────────────────────────────────────────────────────────── */
  {
    id: 'table-balance',
    section: 'table',
    title: 'Стол + силовая работа',
    advice: [
      'Тренировка = table time + силовая работа; это две части подготовки, а не «или-или» (контекст Wikipedia).',
      'Ориентир ARM-методики: ≥50% тренировок — стол (Кузнецов VIII, arm-table.engine.ts, arm-diagnostics-hub.engine.ts), остальное — зал и восстановление.',
      'Эмпирических исследований именно армрестлинга мало — значительная часть рекомендаций остаётся практикой (Wikipedia «Arm wrestling»).',
    ],
    source:
      'практика ARM-методики (arm-table.engine.ts, arm-methodology.ts); эмпирических исследований спорта мало (Wikipedia «Arm wrestling»)',
    level: 'practice',
  },
  {
    id: 'table-wave',
    section: 'table',
    title: 'Волна стола 3/2/1',
    advice: [
      'Периодизация Кузнецова 3/2/1: 3 умеренные недели (50–75%), 2 тяжёлые (75–100%), 1 стрессовая (100–125%) — arm-table.engine.ts.',
      'В делод-неделю стол лёгкий или без живого стола — не копируй стрессовую неделю.',
    ],
    source: 'практика ARM-методики (arm-table.engine.ts: Кузнецов VIII, волна 3/2/1)',
    level: 'practice',
  },
  {
    id: 'table-partners',
    section: 'table',
    title: 'Партнёры и позиции',
    advice: [
      'Меняй партнёров и стили (hook / toproll / press), чтобы не выжигать одну позицию (arm-regimen.engine.ts).',
      'Спарринги — не на 100% каждую сессию; техническая работа и постановка важнее победы в зале (arm-table-iq.engine.ts).',
      'Новичку — сначала техника, разминка и лёгкий стол; тяжёлые спарринги и heavy singles не с первой недели (arm-regimen.engine.ts, arm-warmup.engine.ts).',
    ],
    source: 'практика ARM-методики (arm-regimen.engine.ts, arm-table-iq.engine.ts, arm-warmup.engine.ts)',
    level: 'practice',
  },
  {
    id: 'table-acwr-deload',
    section: 'table',
    title: 'ACWR высокий — разгрузить стол',
    advice: [
      'ACWR в зоне caution/danger (armAcwrZoneFor, пороги из arm-acwr.engine.ts / arm-readiness.engine.ts) — снизить объём стола или сделать делод-неделю.',
      'Не добавляй новые спарринги и тяжёлый стол, пока готовность и ACWR не вернутся в норму (arm-adaptive-taper.engine.ts).',
    ],
    source: 'практика ARM-методики (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-adaptive-taper.engine.ts)',
    level: 'practice',
  },
  {
    id: 'table-armlifting-implements',
    section: 'table',
    title: 'Армлифтинг: снаряды и хват',
    advice: [
      'Специфика армлифтинга — имплементы: Axle (аполлон), Saxon, Grandfather Clock (arm-rulebook.ts, Armlifting USA 2026).',
      'В армлифтинге доля стола ниже: tableTimeRatio по умолчанию 0.2 против 0.55 в армрестлинге (arm-builder.engine.ts); основной объём — хват, кисть, предплечья.',
      'Протокол попыток бери из конкретного события (arm-rulebook.ts); глобальные правила для всех событий не выдумываются.',
    ],
    source: 'практика ARM-методики (arm-rulebook.ts, arm-builder.engine.ts, arm-exercise-why.ts)',
    level: 'practice',
  },
  {
    id: 'perf_isometric_elbow_flexors',
    section: 'table',
    title: 'Изометрия сгибателей локтя: отличия армрестлера',
    advice: [
      'Сравнительное поперечное исследование (PMID 40030076, J Strength Cond Res 2025): 9 национальных/международных армрестлеров против 9 силовых атлетов — у армрестлеров больше гипертрофия предплечья (p=0.005, ES=1.54, большой эффект), без разницы в обхвате руки, мышце бицепса и нормированной толщине дистального сухожилия.',
      'Выше пиковый момент в изометрических тестах 3×3 с и 3×20 с (p<0.05, умеренно-большие ES), выше RFD в коротком тесте-1 (p<0.005); сильнее снижение оксигенации бицепса за 20-с тест (p=0.025, ES=0.277 — умеренный эффект).',
      'n=9 vs 9 — малая выборка, поперечное сравнение (не причинность): изометрия 3×3 с и 3×20 с и работа на предплечье — разумная часть силовой работы, но перенос на результат не доказан.',
    ],
    source:
      'PMID 40030076 — Coletta 2025, Comparative Analysis of Elbow Flexor Morphology, Physiology, and Performance Between Arm Wrestlers and Strength-Trained Athletes (J Strength Cond Res 2025; сравнительное поперечное, n=9 vs 9)',
    level: 'cross_sectional',
  },

  /* ── Риски ─────────────────────────────────────────────────────────────── */
  {
    id: 'risk-injury-spectrum',
    section: 'risk',
    title: 'Спектр травм армрестлинга',
    advice: [
      'Нарративный обзор Moloney 2021 (J Clin Orthop Trauma, PMID 33996446): распространённые травмы армрестлинга; это обзор, а не РКИ.',
      'Техника, разминка и управление нагрузкой — практические меры профилактики (практика ARM-методики).',
    ],
    source:
      'PMID 33996446 — Moloney 2021, Injuries associated with arm wrestling: A narrative review (J Clin Orthop Trauma 2021; нарративный обзор, низко-умеренный уровень)',
    level: 'review',
  },
  {
    id: 'risk-medial-epicondyle',
    section: 'risk',
    title: 'Перелом медиального надмыщелка (в т.ч. у детей)',
    advice: [
      'Систематический обзор (PMID 35528993, Orthop J Sports Med 2022, уровень доказательности 4) описывает fracture-separation медиального надмыщелка плеча при армрестлинге, включая детей.',
      'У подростков — консервативно: без отказов и максимумов в проигрышной позиции; при боли — медицинская оценка (практика ARM-методики).',
    ],
    source:
      'PMID 35528993 — Fracture-Separation of the Medial Humeral Epicondyle Caused by Arm Wrestling: A Systematic Review (Orthop J Sports Med 2022; LOE 4)',
    level: 'systematic_review',
  },
  {
    id: 'risk-humerus-fracture',
    section: 'risk',
    title: 'Перелом плеча',
    advice: [
      'Ретроспективная когорта (PMID 29309719, Orthopedics 2018): 9 из 93 закрытых переломов диафиза плеча при консервативном лечении получены на армрестлинге.',
      'Все 9 — спиральные переломы дистальной трети; среднее сращение 13.6 недели.',
      'Это ретроспективные данные, не РКИ; перелом плеча — остановить нагрузку и идти к врачу.',
    ],
    source:
      'PMID 29309719 — Humeral Fractures Sustained During Arm Wrestling: A Retrospective Cohort Analysis and Review of the Literature (Orthopedics 2018; ретроспективная когорта)',
    level: 'cohort',
  },
  {
    id: 'risk-shoulder-rotators',
    section: 'risk',
    title: 'Баланс ротаторов плеча',
    advice: [
      'Поперечное исследование (PMID 41696553, Acta Ortop Bras 2026): 17 атлетов международного уровня, изокинетическая динамометрия.',
      'Оценивали баланс агонист/антагонист ротаторов плеча против норматива 64% (сила) / 66% (мощность).',
      'Для практики: следи за балансом ротаторов и не игнорируй внешнюю ротацию в плане (arm-methodology.ts).',
    ],
    source:
      'PMID 41696553 — Analysis of Shoulder Rotator Training by Arm Wrestlers (Acta Ortop Bras 2026; поперечное, n=17; норматив 64% сила / 66% мощность)',
    level: 'cross_sectional',
  },
  {
    id: 'risk-break-arm-position',
    section: 'risk',
    title: 'Опасная «break arm» позиция',
    advice: [
      'Не дожимай, когда плечо уходит впереди кисти (press без ухода корпуса за руку): это опасная зона для плеча (контекст Wikipedia «Arm wrestling»; практика ARM-методики).',
      'Держи ось кисть–локоть–плечо; в проигрыше лучше сдать позицию, чем тянуть через боль.',
      'Резкая боль, ночная боль или отёк — стоп нагрузки и к врачу (arm-pain-monitor.engine.ts; это не диагноз).',
    ],
    source:
      'контекст: Wikipedia «Arm wrestling» (break arm position); практика ARM-методики (arm-biomechanics.engine.ts, arm-technique-curriculum.engine.ts, arm-pain-monitor.engine.ts)',
    level: 'practice',
  },
  {
    id: 'risk-beginner-warmup',
    section: 'risk',
    title: 'Новичкам: разминка и стол',
    advice: [
      'Разминка 8–12 минут: динамика плеч/локтей/кистей, пронация/супинация с резинкой, изометрия у стола 50%; без борьбы на разминке (arm-warmup.engine.ts).',
      'Новичкам — без heavy singles: заменить объёмом RPE 7 (arm-regimen.engine.ts); side_pressure ≤2 сета первые 4 недели и без 100% спарринга первые 3 месяца (arm-finalize.engine.ts, arm-builder.engine.ts).',
      'При острой боли — не тренировочный план, а врач (arm-methodology.ts).',
    ],
    source:
      'практика ARM-методики (arm-warmup.engine.ts, arm-regimen.engine.ts, arm-finalize.engine.ts, arm-methodology.ts)',
    level: 'practice',
  },
  {
    id: 'risk-pain-redflags',
    section: 'risk',
    title: 'Боль: когда к врачу',
    advice: [
      'Ночная, резкая или стойкая боль — не «терпеть» и не лечить планом: останови нагрузку и обратись к врачу (arm-pain-monitor.engine.ts).',
      'Правило 24/48 ч (arm-pain-monitor.engine.ts): утренняя боль хуже дневной — сигнал снизить нагрузку; это не диагноз и не лечение.',
    ],
    source: 'практика ARM-методики (arm-pain-monitor.engine.ts; Silbernagel pain-monitoring model как в BB)',
    level: 'practice',
  },
  {
    id: 'risk_elbow_hook_survey',
    section: 'risk',
    title: 'Опрос армрестлеров: локоть и hook (самоотчёт)',
    advice: [
      'Онлайн-опрос 46 соревнующихся армрестлеров (PMID 42741895, J Sports Med Phys Fitness 2026): чаще всего мышечно-связочные травмы 45.6%, переломы 34.8%, вывихи 19.6%; локоть — 54.3%, плечо — 23.9%, кисть — 13.0%.',
      'Hook чаще всего упоминался при травмах (52.2%) и в exploratory-анализе был связан с травмой локтя (Fisher p=0.041; OR 2.5, 95% CI 1.1–5.8, p=0.03); но это самоотчёт, n=46, exploratory — не доказанный фактор риска (независимой клинической/рентген-верификации не было, подгруппы неравномерны).',
      'Менее опытные чаще сообщали о переломах, опытные — о мягкотканных травмах; авторы поддерживают оптимизацию техники, нейромышечный контроль и постепенное управление нагрузкой (поперечное, самоотчёт).',
    ],
    source:
      'PMID 42741895 — Melkonyan 2026, Injury patterns and technique-specific determinants in competitive arm wrestling (J Sports Med Phys Fitness 2026; онлайн-опрос, n=46, самоотчёт, exploratory)',
    level: 'cross_sectional',
  },
  {
    id: 'risk_humerus_video_axis',
    section: 'risk',
    title: 'Перелом плеча: видео-анализ оси и корпуса',
    advice: [
      'Ретроспективный видео-анализ 74 переломов диафиза плеча при армрестлинге против 74 соперников без травмы (n=148; оценка двух ортопедов; PMID 42204597, BMC Sports Sci Med Rehabil 2026): 62.2% (46/74) переломов — в защитной зоне, 37.8% (28/74) — в атакующей.',
      'Перелом был связан с поворотом корпуса в сторону атаки (p<0.001); у 81.1% случаев — нарушение оси кисть–локоть–плечо и заднее положение кисти относительно плеча (p<0.001); угловая зона травмы p=0.032.',
      'Видео-анализ 74 переломов — наблюдательное исследование (не РКИ, причинность не доказана); практика: держи кисть–локоть–плечо в одной оси, не разворачивай корпус в сторону атаки и помни, что переломы чаще в защитной позиции.',
    ],
    source:
      'PMID 42204597 — Öğümsöğütlü 2026, Trunk rotation and hand-elbow-shoulder axis disruption increase the risk of humeral shaft fractures during arm wrestling: a video analysis study (BMC Sports Sci Med Rehabil 2026; ретроспективный видео-анализ, 74 перелома vs 74 контроля)',
    level: 'cohort',
  },
  {
    id: 'risk_adolescent_carrying_angle',
    section: 'risk',
    title: 'Подростки: carrying angle и ИМТ (case-control)',
    advice: [
      'Многоцентровое case-control (6 больниц, 2010–2024; PMID 43114372, J Orthop Surg Res 2026): 19 подростков с переломом медиального надмыщелка при армрестлинге против 19 сверстников (по возрасту/полу) с supracondylar-переломом плеча.',
      'У случаев больше carrying angle (18.78° ± 2.91° против 14.28° ± 2.55°; Cohen d=1.64) и выше ИМТ (21.01 ± 2.33 против 17.10 ± 2.42 кг/м²); скорректированные OR: carrying angle 1.593 (95% CI 1.060–2.393), ИМТ 1.858 (95% CI 1.081–3.196); возраст, рост и скелетная зрелость не различались.',
      'Case-control 19 случаев (всего n=38, наблюдательное исследование — не причинность и не порог скрининга): у подростков с большим carrying angle/ИМТ — щадящий старт, без отказов и максимумов в проигрышной позиции; при боли — медицинская оценка.',
    ],
    source:
      'PMID 43114372 — Park 2026, carrying angle и BMI при переломах медиального надмыщелка у подростков (J Orthop Surg Res 2026; case-control 19 vs 19, наблюдательное)',
    level: 'cohort',
  },

  /* ── Восстановление ────────────────────────────────────────────────────── */
  {
    id: 'recovery-readiness',
    section: 'recovery',
    title: 'Готовность: green / yellow / red',
    advice: [
      'Готовность — по assessArmReadiness (arm-readiness.engine.ts): green → proceed, yellow → modify (удержать/снизить), red → hold (остановить нагрузку и проверить симптомы).',
      'Если сигналов нет, readiness = unknown: решение не считается «зелёным» (arm-readiness.engine.ts).',
    ],
    source: 'практика ARM-методики (arm-readiness.engine.ts)',
    level: 'practice',
  },
  {
    id: 'recovery-sleep-hrv',
    section: 'recovery',
    title: 'Сон и HRV',
    advice: [
      'Сон и HRV — входы готовности; при плохом сне или низком HRV сначала восстановление, потом прогрессия (arm-readiness.engine.ts).',
      'Пороги сна/HRV/стресса уже заданы в ARM_READINESS_THRESHOLDS (arm-readiness.engine.ts) — не подменяй их новыми числами.',
    ],
    source: 'практика ARM-методики (arm-readiness.engine.ts: ARM_READINESS_THRESHOLDS)',
    level: 'practice',
  },
  {
    id: 'recovery-acwr-pain',
    section: 'recovery',
    title: 'ACWR и боль',
    advice: [
      'Высокий ACWR — сигнал разгрузить стол и объём (arm-acwr.engine.ts, arm-adaptive-taper.engine.ts); пороги — armAcwrZoneFor.',
      'Боль отслеживай 24/48 ч: до / во время / на следующее утро (arm-pain-monitor.engine.ts); при вердикте stop — стоп-нагрузка, к врачу.',
    ],
    source: 'практика ARM-методики (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-pain-monitor.engine.ts)',
    level: 'practice',
  },
  {
    id: 'recovery-return-to-load',
    section: 'recovery',
    title: 'Возврат к нагрузке после паузы',
    advice: [
      'После паузы/травмы — фазы resolveArmReturnToLoad (arm-return-to-load.engine.ts): hold → isometric → low_load → build → return → load.',
      'Без подтверждения врача — только контролируемый возврат (clinicianCleared=false ограничивает фазу); это не назначенный срок.',
    ],
    source: 'практика ARM-методики (arm-return-to-load.engine.ts)',
    level: 'practice',
  },

  /* ── Старт ─────────────────────────────────────────────────────────────── */
  {
    id: 'meet-weigh-in-window',
    section: 'meet',
    title: 'Взвешивание: окно 24–30 ч',
    advice: [
      'Взвешивание — в окне 24–30 часов до старта: не раньше чем за 30 и не позже чем за 24 часа (WAF 2026, разд. 1.4.2).',
      'Окно и место взвешивания уточняй у организаторов турнира: регламент события может уточнять правила WAF.',
    ],
    source: 'WAF 2026 Rules, разд. 1.4.2 (взвешивание); сверить с организаторами',
    level: 'practice',
  },
  {
    id: 'meet-weight-zero',
    section: 'meet',
    title: 'Весовая: строго в ноль',
    advice: [
      'WAF 2026 (разд. 1.4): без скидки на одежду; вес должен регистрироваться в ноль (например, 70 кг → 70.0 кг) — границу весовой нельзя превышать.',
      'Если не укладываешься в категорию — по WAF 2026 (1.4.6) можно перейти на одну весовую выше; решай до взвешивания и сверь с организаторами.',
    ],
    source:
      'WAF 2026 Rules, разд. 1.4 (взвешивание в ноль, без скидки на одежду; 1.4.6 — одна весовая выше); сверить с организаторами',
    level: 'practice',
  },
];

const ARMLIFTING_ONLY_TIP_IDS = new Set<string>(['table-armlifting-implements']);

const RECOVERY_TIP_IDS = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'recovery').map((t) => t.id);
const DELOAD_TIP_IDS = ARM_AUTOCOACH_TIPS.filter((t) => t.section === 'deload').map((t) => t.id);

const FOCUS_TIP_IDS: Record<string, string[]> = {
  hook: ['technique-hook', 'technique-supination', 'technique-cupping'],
  toproll: ['technique-toproll', 'technique-pronation', 'technique-rising'],
  press: ['technique-press', 'technique-side-back-pressure'],
  cupping: ['technique-cupping'],
  pronation: ['technique-pronation'],
  supination: ['technique-supination'],
  rising: ['technique-rising'],
  side: ['technique-side-back-pressure'],
  back: ['technique-side-back-pressure'],
  posting: ['technique-posting'],
  start: ['technique-start'],
  table: ['table-balance', 'table-wave', 'table-partners'],
  grip: ['table-armlifting-implements'],
  implement: ['table-armlifting-implements'],
  implements: ['table-armlifting-implements'],
  deload: ['deload-full', 'deload-mini', 'deload-hold'],
  risk: ['risk-break-arm-position', 'risk-beginner-warmup', 'risk-pain-redflags'],
  injury: ['risk-break-arm-position', 'risk-injury-spectrum'],
  recovery: ['recovery-readiness', 'recovery-sleep-hrv'],
  sleep: ['recovery-sleep-hrv'],
  hrv: ['recovery-sleep-hrv'],
  meet: ['meet-weigh-in-window', 'meet-weight-zero'],
  weighin: ['meet-weigh-in-window', 'meet-weight-zero'],
};

const READINESS_LEVELS = new Set(['green', 'yellow', 'red', 'unknown']);
const LEVELS = new Set(['beginner', 'intermediate', 'advanced']);
const DISCIPLINES = new Set(['armwrestling', 'armlifting', 'hybrid']);

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function normalizeNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000);
}

function focusIdsFor(focus: string): string[] {
  if (!focus) return [];
  if (Object.prototype.hasOwnProperty.call(FOCUS_TIP_IDS, focus)) return FOCUS_TIP_IDS[focus];
  if (focus === 'weigh-in') return FOCUS_TIP_IDS.weighin;
  for (const [key, ids] of Object.entries(FOCUS_TIP_IDS)) {
    if (focus.includes(key)) return ids;
  }
  return [];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Собрать подсказки автокоуча под реальный вход.
 *
 * Детерминированно и без побочных эффектов:
 *  - readiness yellow/red → сначала recovery + deload (arm-readiness: modify/hold);
 *  - ACWR caution/danger (armAcwrZoneFor) → сначала table-acwr-deload;
 *  - discipline armlifting/hybrid → добавляется имплемент-подсказка (и приоритет для armlifting);
 *  - level beginner → сначала risk-beginner-warmup;
 *  - focus → соответствующие подсказки выше;
 *  - пустой/неизвестный/битый вход → общий набор в каноническом порядке.
 */
export function buildArmAutocoach(input?: ArmAutocoachInput | null): ArmAutocoachResult {
  const raw: Record<string, unknown> = isPlainRecord(input) ? input : {};
  const hasInputObject = isPlainRecord(input);

  const discipline = normalizeText(raw.discipline);
  const level = normalizeText(raw.level);
  const readinessRaw = normalizeText(raw.readiness);
  const focusRaw = normalizeText(raw.focus);
  const weeks = normalizeNumber(raw.weeks);
  const acwr = normalizeNumber(raw.acwr);

  const knownDiscipline = DISCIPLINES.has(discipline) ? discipline : null;
  const knownLevel = LEVELS.has(level) ? level : null;
  const knownReadiness = READINESS_LEVELS.has(readinessRaw) ? readinessRaw : null;
  const includeArmliftingTips = knownDiscipline === 'armlifting' || knownDiscipline === 'hybrid';

  let acwrZone: ArmAcwrZone | null = null;
  let acwrZoneError = false;
  if (acwr !== null) {
    try {
      acwrZone = armAcwrZoneFor(acwr);
    } catch {
      acwrZone = null;
      acwrZoneError = true;
    }
  }
  const acwrHigh = acwrZone === 'caution' || acwrZone === 'danger';

  const focusIds = focusIdsFor(focusRaw).filter((id) => {
    const tip = ARM_AUTOCOACH_TIPS.find((t) => t.id === id);
    if (!tip) return false;
    return includeArmliftingTips || !ARMLIFTING_ONLY_TIP_IDS.has(id);
  });

  const selected = ARM_AUTOCOACH_TIPS.filter((tip) => includeArmliftingTips || !ARMLIFTING_ONLY_TIP_IDS.has(tip.id));

  const priority: string[] = [];
  const pushPriority = (ids: string[]) => {
    for (const id of ids) {
      if (!priority.includes(id)) priority.push(id);
    }
  };

  if (knownReadiness === 'red' || knownReadiness === 'yellow') {
    pushPriority(RECOVERY_TIP_IDS);
    pushPriority(DELOAD_TIP_IDS);
  }
  if (acwrHigh) pushPriority(['table-acwr-deload']);
  if (knownDiscipline === 'armlifting') pushPriority(['table-armlifting-implements']);
  if (knownLevel === 'beginner') {
    pushPriority(['risk-beginner-warmup', 'technique-start', 'table-partners']);
  }
  if (focusIds.length > 0) pushPriority(focusIds);

  const selectedIds = new Set(selected.map((tip) => tip.id));
  const orderedPriority = priority.filter((id) => selectedIds.has(id));
  const orderedTips: ArmAutocoachTip[] = [
    ...orderedPriority
      .map((id) => selected.find((tip) => tip.id === id))
      .filter((tip): tip is ArmAutocoachTip => !!tip),
    ...selected.filter((tip) => !orderedPriority.includes(tip.id)),
  ];

  const sectionTitleById = new Map(ARM_AUTOCOACH_SECTIONS.map((section) => [section.id, section.title]));
  const buckets = new Map<ArmAutocoachSectionId, ArmAutocoachTip[]>();
  for (const tip of orderedTips) {
    const bucket = buckets.get(tip.section);
    if (bucket) bucket.push(tip);
    else buckets.set(tip.section, [tip]);
  }
  const sections: ArmAutocoachBuiltSection[] = Array.from(buckets.entries()).map(([id, tips]) => ({
    id,
    title: sectionTitleById.get(id) ?? id,
    tips,
  }));

  const rationale: string[] = ['Честная пометка: контент — практика/обзор; не медицинская рекомендация.'];
  let driverCount = 0;

  if (knownDiscipline) {
    driverCount += 1;
    rationale.push(
      knownDiscipline === 'armlifting'
        ? 'Дисциплина armlifting → приоритет имплементам и хвату (arm-rulebook.ts).'
        : knownDiscipline === 'hybrid'
          ? 'Дисциплина hybrid → включены имплементы армлифтинга и стол армрестлинга.'
          : 'Дисциплина armwrestling → общий набор ARM-подсказок.',
    );
  }
  if (knownLevel) {
    driverCount += 1;
    rationale.push(
      knownLevel === 'beginner'
        ? 'Уровень beginner → сначала безопасность новичка: разминка/стол и старт.'
        : `Уровень ${knownLevel} → общий порядок подсказок.`,
    );
  }
  if (weeks !== null) {
    driverCount += 1;
    rationale.push(
      `Недель в плане: ${formatNumber(weeks)} — делод-недели смотри по фазам ARM (arm-builder.engine.ts).`,
    );
  }
  if (knownReadiness) {
    driverCount += 1;
    if (knownReadiness === 'red' || knownReadiness === 'yellow') {
      rationale.push(
        `Готовность ${knownReadiness} (arm-readiness: ${
          knownReadiness === 'red'
            ? 'hold — остановить нагрузку и проверить симптомы'
            : 'modify — удержать/снизить объём'
        }) → сначала восстановление и делод.`,
      );
    } else {
      rationale.push(`Готовность ${knownReadiness} (arm-readiness) → без приоритета восстановления/делода.`);
    }
  }
  if (acwr !== null) {
    driverCount += 1;
    if (acwrZone !== null) {
      rationale.push(
        acwrHigh
          ? `ACWR ${formatNumber(acwr)} — зона ${acwrZone} (armAcwrZoneFor) → сначала разгрузка стола (table-acwr-deload).`
          : `ACWR ${formatNumber(acwr)} — зона ${acwrZone} (armAcwrZoneFor) → без приоритета разгрузки стола.`,
      );
    } else {
      rationale.push(
        `ACWR ${formatNumber(acwr)} не удалось оценить${acwrZoneError ? ' (ошибка armAcwrZoneFor)' : ''} → без приоритета разгрузки стола.`,
      );
    }
  }
  if (focusRaw) {
    driverCount += 1;
    rationale.push(
      focusIds.length > 0
        ? `Фокус ${focusRaw} → сначала подсказки: ${focusIds.join(', ')}.`
        : `Фокус ${focusRaw} не распознан → общий порядок подсказок.`,
    );
  }

  if (!hasInputObject) {
    rationale.push('Вход не задан или некорректен — общий набор подсказок.');
  } else if (driverCount === 0) {
    rationale.push('Распознаваемых полей входа нет — общий набор подсказок.');
  }

  return {
    tips: orderedTips,
    sections,
    rationale,
  };
}
