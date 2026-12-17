/**
 * strength-sport-glossary-pro.ts — расширенный образовательный глоссарий ТА/стронга (Волна 7):
 * правила IWF, форматы/ивенты стронга, группы атлетов и уровни доказательности.
 *
 * Только статический контент приложения: без медицинских рекомендаций, дозировок,
 * диагнозов и выдуманных нормативов. Численные параметры — правила федерации
 * (со ссылкой на источник в репозитории) либо настройки/эвристики методики.
 * Внешние библиографические ссылки и идентификаторы не добавляются: источник — существующий движок или документ репозитория.
 */

export const GLOSSARY_PRO_CATEGORIES = [
  { id: 'rules', label: 'Правила IWF' },
  { id: 'sm_events', label: 'Стронг: ивенты и форматы' },
  { id: 'athletes', label: 'Группы атлетов' },
  { id: 'evidence', label: 'Доказательность' },
] as const;

export type GlossaryProCategory = (typeof GLOSSARY_PRO_CATEGORIES)[number]['id'];

export interface GlossaryProTerm {
  id: string;
  term: string;
  category: GlossaryProCategory;
  categoryLabel: string;
  definition: string;
  note?: string;
  source?: string;
}

export interface GlossaryProFaq {
  id: string;
  question: string;
  category: GlossaryProCategory;
  categoryLabel: string;
  definition: string;
  note?: string;
  source?: string;
}

export interface GlossaryProSearchResult {
  terms: GlossaryProTerm[];
  faq: GlossaryProFaq[];
  totalTerms: number;
  totalFaq: number;
  isEmpty: boolean;
}

export const GLOSSARY_PRO_TERMS: GlossaryProTerm[] = [
  // ─── Правила IWF ───
  {
    id: 'rules_20kg',
    term: '20-кг правило (entry total)',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Правило IWF: сумма заявленных первых попыток (opener) рывка и толчка должна быть не меньше заявленного тотала (entry total) минус 20 кг. Если сумма ниже, приложение предупреждает поднять opener или заявить меньший тотал.',
    note: 'Это жёсткое правило федерации, а не эвристика; схема 92/97/102% — настройка методики приложения.',
    source:
      'strength-sport-attempts.engine.ts:19-20, 291-301 (IWF_ENTRY_TOTAL_MARGIN_KG); docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_attempts_opener',
    term: 'Попытки 3+3: opener, 2-я и 3-я',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'В рывке и в толчке спортсмену дают по три попытки (3 + 3). Opener — первая заявленная попытка, затем 2-я и 3-я; следующая попытка не может быть легче предыдущей, а вес штанги кратен 1 кг. В плане стратегии 90/95/100, 92/97/102 и 93/98/102% — эвристика приложения, а не норматив федерации.',
    note: 'Opener «не могу не сделать» — практический ориентир; третья попытка выше 105% заявленного максимума помечается риском нуля (эвристика приложения).',
    source: 'strength-sport-attempts.engine.ts:11-32, 189-197, 230-271; docs/TA-PLANNER-AUDIT-2026-11.md §6.6, §6.9',
  },
  {
    id: 'rules_min_increment',
    term: 'Шаг 1 кг и +1 кг после успеха',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Минимальный шаг веса штанги в соревнованиях IWF — 1 кг; после успешной попытки вес следующей автоматически увеличивается на 1 кг (+1 кг), если не заявлено изменение в карточке. Вес попыток должен быть кратен 1 кг; снижать вес следующей попытки относительно предыдущей нельзя.',
    source:
      'strength-sport-attempts.engine.ts:17-18, 199-202, 238-245 (IWF_MIN_INCREMENT_KG, nextAttemptAfterMake); docs/TA-PLANNER-AUDIT-2026-11.md §6.6, §6.9',
  },
  {
    id: 'rules_card_timers',
    term: 'Карточка и таймеры: 1/2 мин, последний вызов 30 с',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'На подход даётся 1 мин (60 с) от вызова до начала попытки; 2 мин (120 с), если спортсмен выполняет два подхода подряд. Предупреждающие сигналы — через 30 с после старта и за 30 с до конца; последний вызов — за 30 с до окончания времени.',
    note: 'Константы совпадают с OWLCMS (60 000 / 120 000 / 30 000 мс); движок только советует по карточке и не меняет веса.',
    source: 'strength-sport-ta-card.engine.ts:22-27, 57-100; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_weight_changes',
    term: '2 изменения веса и 30-с декларация',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Подпись карточки даёт 2 изменения заявленного веса: повышение — подписать до последнего вызова, понижение — только пока таймер спортсмена не запущен. Первая заявка после взвешивания входит в те же 2 изменения. В 2-минутной ситуации декларация должна быть дана в первые 30 с, иначе право на 2 изменения теряется и остаётся только автопрогрессия +1 кг.',
    source:
      'strength-sport-ta-card.engine.ts:22-27, 57-100 (IWF_MAX_WEIGHT_CHANGES); docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_weigh_in',
    term: 'Взвешивание: за 2 ч, длится 1 ч',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'В тяжёлой атлетике взвешивание начинается за 2 часа до соревнования и длится 1 час (IWF TCRR 2025). Для ТА протокол весогонки приложения помечает окно взвешивания как same-day 2 ч; 24-часовое окно — для других дисциплин.',
    source: 'strength-sport-weight-cut.engine.ts:32-55, 174-183; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_bar_plates',
    term: 'Гриф, замки и диски',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Соревновательная штанга IWF: мужской гриф 20 кг, женский 15 кг; замки по 2.5 кг каждый (пара — 5 кг); диски 25/20/15/10/5/2.5/1.5/1/0.5 кг. Калькулятор дисков раскладывает вес на одну сторону и честно сообщает остаток, если вес меньше грифа или не раскладывается точно.',
    note: 'Замки учитываются, когда на штанге есть диски; для веса меньше «гриф + замки» расчёт идёт без замков.',
    source:
      'strength-sport-plates.engine.ts:1-18, 45-104 (BAR_MALE_KG, BAR_FEMALE_KG, COLLAR_KG, IWF_PLATES_KG); docs/TA-SM-PLANNER-PRO-2026-12.md §9д',
  },
  {
    id: 'rules_min_bar',
    term: 'Минимальный вес штанги: M 26 / W 21 кг',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Минимальный вес штанги на соревнованиях IWF — 26 кг у мужчин и 21 кг у женщин (TCRR 2025). Это правило федерации; если цель меньше грифа или минимума, калькулятор дисков показывает фактическую загрузку и остаток.',
    note: 'Минимум штанги не равен весу пустого грифа: гриф 20 кг (М) / 15 кг (Ж) плюс замки и минимальные диски.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9; strength-sport-plates.engine.ts:15-18, 57-66',
  },
  {
    id: 'rules_total_break',
    term: 'Перерыв 10 мин после рывка и зачёт тотала',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'После рывка даётся 10-минутный перерыв перед толчком. В тотал идут только успешные попытки: нужно не менее одного успешного рывка и не менее одного успешного толчка; если в одном из упражнений нет зачёта, тотала нет.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_categories_2026',
    term: 'Весовые категории с 01.08.2026',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Действующие категории IWF с 01.08.2026: мужчины 60/65/70/75/85/95/110/+110 кг; женщины 49/53/57/61/69/77/86/+86 кг. Набор 01.06.2025–31.07.2026 устарел.',
    note: 'Взрослые и юниоры используют эту шкалу; для 13–17 лет — юношеский набор (см. «Youth 13–17 и юниоры»).',
    source: 'strength-sport-finalize.engine.ts:62-87; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_la28',
    term: 'Категории LA28',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Для Олимпиады-2028 (LA28) IWF определила 6 весовых категорий на пол: мужчины 65/75/85/95/110/+110 кг, женщины 53/61/69/77/86/+86 кг (бюллетень IWF от 03.11.2025). Квоты, условия отбора и полный регламент LA28 — нет данных в приложении.',
    source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.9; strength-sport-finalize.engine.ts:62-72',
  },
  {
    id: 'rules_sinclair',
    term: 'Sinclair 2025–2028',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Метрика сравнения результатов разных весовых категорий: Sinclair Total = тотал × 10^(A × (log10(масса тела / b))²); при массе выше b коэффициент равен 1. Цикл 2025–2028 (Poretti Rev 1.0): М A=0.700767819, b=201.159; Ж A=0.674107991, b=163.918. Коэффициенты 2021–2024 оставлены только для сравнения.',
    note: 'С 22.04.2026 IWF официально ведёт GAMX + Robi; Sinclair — привычная метрика сравнения, а не «текущий официальный» показатель.',
    source:
      'strength-sport-ta-progress.engine.ts:19-62; strength-sport-finalize.engine.ts:18-48; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_gamx',
    term: 'GAMX (официальная система IWF с 22.04.2026)',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Официальная система очков IWF, введённая 22.04.2026: 1000 — медиана, расчёт по BCCG-модели от массы тела и пола на таблицах senior total (OWLCMS GAMX2). Есть возрастные варианты GAMX-A (13–40 лет), GAMX-U (U17, 7–20 лет) и GAMX-M (masters 30–95 муж / 30–90 жен).',
    note: 'В отчёте приложения GAMX считается по ПМ плана, в карточке попыток — по тоталу заявок; таблицы — из OWLCMS GAMX2.',
    source:
      'strength-sport-gamx.engine.ts:2-33, 189-256; strength-sport-calc.engine.ts:46-53; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'rules_q_points',
    term: 'Q-Points',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Шкала сравнения (Huebner/Meltzer/Bjarnason/Perperoglou, MSSE 2023; USAW Best Lifter с 2025): квантильная регрессия 90-го перцентиля, не зависит от рекордов и категорий. Формулы для мужчин и женщин реализованы в движке; для массы тела ниже 50 кг (муж) и 41 кг (жен) результат — нет данных.',
    note: 'Q-Points — альтернативная метрика сравнения; отсутствие результата на флорах — честный null, а не ноль.',
    source: 'strength-sport-ta-progress.engine.ts:147-171; strength-sport-calc.engine.ts:62-67',
  },
  {
    id: 'rules_q_masters',
    term: 'Q-Masters',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Q-Masters = Q-Points × возрастной коэффициент; применяется с 30 лет (IMWA с 2025, USAW Best Lifter для мастеров). Таблицы: мужчины 30–95 лет (Meltzer–Faber), женщины 30–90 лет (Huebner–Meltzer–Faber); моложе 30 — не применяется, старше края таблицы — кламп к крайнему значению.',
    note: 'IMWA считает мастеров по Q-Masters, а не через Sinclair; для юниоров публичных коэффициентов Q-youth в приложении нет — используется база Q-Points с оговоркой.',
    source:
      'strength-sport-ta-progress.engine.ts:173-237; strength-sport-calc.engine.ts:69-74; strength-sport-ta-masters.engine.ts:78-82',
  },

  // ─── Стронг: ивенты и форматы ───
  {
    id: 'sm_event_classes',
    term: 'Классы стронг-ивентов (7 классов, 38 ивентов)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Классификация приложения для стронга: 7 классов формата — max, reps_60s, medley_distance, medley_time, loading_race, hold, carry; таксономия EVENT_META содержит 38 ивентов с шагом веса stepKg, дистанцией и time cap по умолчанию. Конкретный формат и параметры ивента на старте задаёт организатор контеста.',
    source:
      'strength-sport-event-types.ts:7-59 (EventClass, EVENT_META); strength-sport-contest.types.ts:6-39 (SMContestFormat, CONTEST_FORMAT_RU)',
  },
  {
    id: 'sm_format_max',
    term: 'Формат «Макс» (max)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Ивент на максимальный вес: спортсмен поднимает снаряд на один лучший подход (например, жим лога/акселя, циркум-гантель, становая). В таблице EVENT_META шаг веса stepKg зависит от снаряда (например, 2.5 кг для лог-пресса, 5 кг для становой); это параметр приложения, а не единый регламент стронга.',
    source: 'strength-sport-contest.types.ts:6, 29-39; strength-sport-event-types.ts:19-23, 51-53',
  },
  {
    id: 'sm_format_reps',
    term: 'Формат «Reps 60с / 75с» (повторы за время)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Ивент на число повторений за фиксированное время: в контест-пакете это reps_60s или reps_75s, в EVENT_META у reps-ивентов типичный лимит 60 с (например, покрышка, автодедлифт, викинг-пресс — до 75 с в пресетах). Целевое число повторов задаёт регламент контеста (repsTarget), а не приложение.',
    source: 'strength-sport-contest.types.ts:6, 29-39; strength-sport-event-types.ts:24, 47-50, 54-55',
  },
  {
    id: 'sm_format_medley',
    term: 'Медили (medley_distance / medley_time)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Медили — цепочка из нескольких снарядов/этапов, которую проходят на дистанцию (medley_distance) или на время (medley_time). Состав цепочки задаёт организатор (в контест-пакете — implements); приложение описывает её как цепь ивентов и не подменяет регламент конкретного старта.',
    note: 'В UI-превью EventCard цепь medley показывает суммарную дистанцию и time cap; это ориентир предпросмотра.',
    source: 'strength-sport-contest.types.ts:6-19, 29-39; strength-sport-event-types.ts:7; StrengthUI.tsx (EventCard)',
  },
  {
    id: 'sm_format_loading_race',
    term: 'Загрузка (loading_race)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Формат на скорость загрузки снарядов: мешки, камни, бочки поднимают на платформу, через планку или на плечо за ограниченное время (в EVENT_META у loading-ивентов типичный time cap 60–75 с). Побеждает время/число загруженных снарядов по правилам конкретного контеста.',
    source: 'strength-sport-contest.types.ts:6, 29-39; strength-sport-event-types.ts:36-45, 58, 90-94',
  },
  {
    id: 'sm_format_ladder',
    term: 'Лестница (ladder)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Формат с последовательностью возрастающих весов снаряда: в контест-пакете задаётся массивом ladderWeights (например, камни 100/110/120/130/140 кг в пресете uss_105), валидатор требует минимум 3 веса. Высота платформы/планки задаётся отдельно (heightCm).',
    source: 'strength-sport-contest.types.ts:6, 17-18, 41-51, 130-138 (validateContest)',
  },
  {
    id: 'sm_format_hold',
    term: 'Удержание (hold)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Статическое удержание снаряда/нагрузки: в таксономии приложения класс hold, например колесо Конана (conan_wheel) — удержание круга на груди на дистанцию/время с типичным time cap 90 с. Конкретные вес, дистанция и лимит времени задаёт организатор.',
    source: 'strength-sport-event-types.ts:7, 29; strength-sport-contest.types.ts:6, 29-39',
  },
  {
    id: 'sm_format_carry',
    term: 'Переноска (carry)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Переноска снаряда на дистанцию/время: класс carry в EVENT_META (например, хусафелл, щит Конана, утиная походка, зерчер, мешок) с типичными дистанциями 20–40 м и time cap 60–75 с. От medley отличается тем, что это один снаряд, а не цепочка этапов.',
    note: 'Классы medley_distance/medley_time в приложении тоже относятся к переноскам (isCarry), но в контест-пакете формат может быть задан отдельно.',
    source: 'strength-sport-event-types.ts:7, 25-32, 84-88; strength-sport-contest.types.ts:6, 29-39',
  },
  {
    id: 'sm_events_overhead',
    term: 'Жимовые ивенты: лог, аксель, циркум, викинг',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Группа ивентов над головой из EVENT_META: лог-пресс (log_press), аксель-пресс (axle_press), циркум-гантель (circus_db_press), циркум-подъём (circus_db_clean), викинг-пресс (viking_press). В контест-пакете они могут быть формата max или reps за 60–75 с; в биомеханике приложения для них выделены слабые точки дипа, драйва, локаута и заброса лога.',
    source:
      'strength-sport-event-types.ts:20-24; strength-sport-sm-biomechanics.engine.ts:305-310; strength-sport-contest.types.ts:41-128',
  },
  {
    id: 'sm_events_carries',
    term: 'Переноски и йок: йок, фермер, рама, хусафелл, щит, утиная, зерчер, мешок, колесо',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Ивенты переноски из EVENT_META: йок (yoke_walk, 20 м / cap 60 с), фермер (farmers_walk_heavy, 40 м / 60 с), рама (frame_carry, 20 м / 60 с), хусафелл (husafell_carry, 40 м / 75 с), щит Конана (shield_carry, 20 м / 60 с), утиная походка (duck_walk, 20 м / 60 с), зерчер (zercher_carry, 20 м / 60 с), мешок (sandbag_carry, 30 м / 60 с), колесо Конана (conan_wheel, hold). Шаг веса stepKg — 5–10 кг по снаряду.',
    note: 'Дистанции и time cap в EVENT_META — значения приложения по умолчанию; организатор контеста может задать свои.',
    source: 'strength-sport-event-types.ts:25-35, 84-88; strength-sport-sm-biomechanics.engine.ts:311-321',
  },
  {
    id: 'sm_events_stones',
    term: 'Камни, мешки и бочки',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Ивенты загрузки/подъёма: атлас-камень (atlas_stone_load, atlas_stone_over_bar), камень на платформу (stone_lift), натуральный камень (natural_stone_shoulder); мешок — загрузка (sandbag_load), через планку (sandbag_over_bar), лестница (sandbag_to_shoulder_ladder), на плечо (sandbag_shoulder), бросок (sandbag_toss); бочка — через планку (keg_over_bar), загрузка (keg_load), бросок (keg_toss). В EVENT_META это класс loading_race или reps_60s с шагом 2–5 кг и time cap 60–75 с.',
    note: 'Для камней и мешков в приложении есть отдельные слабые точки: отрыв от пола, lap 2 с, загрузка на 1.2–1.5 м.',
    source: 'strength-sport-event-types.ts:36-45, 54-55, 58; strength-sport-sm-biomechanics.engine.ts:192-233, 322-332',
  },
  {
    id: 'sm_events_pull_push',
    term: 'Тяга, толкание, сани, покрышка и автодедлифт',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Ивенты тяги/толкания/перемещения техники и снарядов: тяга грузовика (truck_pull), «к руке» (arm_over_arm), тяга/толкание саней (sled_drag, sled_push, sled_push_sprint), покрышка (tire_flip), автодедлифт 18″ и боковой (car_deadlift_18, car_deadlift_side), аксель-тяга и становая (axle_deadlift, deadlift, deadlift_max).',
    note: 'Для truck_pull, arm_over_arm, sled_drag, sled_push, sled_push_sprint и tire_flip вес из контеста — масса машины/снаряда (VEHICLE_WEIGHT_EVENTS), а не рабочий вес атлета: план не превращает её в назначенный вес, а симулятор честно не оценивает такие ивенты по весу.',
    source:
      'strength-sport-event-types.ts:34-35, 46-57, 67-78 (VEHICLE_WEIGHT_EVENTS); docs/TA-SM-PLANNER-PRO-2026-12.md §9в, §9д',
  },
  {
    id: 'sm_contest_presets',
    term: 'Пресеты контестов и валидация',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'В контест-пакете 8 примеров стартов: uss_105, novice_3, osg_light, arnold_uk, giants_light, siberian_open, europa_4, masters_105 — с разными наборами ивентов, форматами, весами и дистанциями. Валидатор контеста разрешает от 1 до 8 ивентов и требует для ladder минимум 3 веса; это настройки приложения, а не официальный календарь федераций.',
    source: 'strength-sport-contest.types.ts:41-138 (CONTEST_PRESETS, validateContest)',
  },
  {
    id: 'sm_rules_unified',
    term: 'Единый регламент стронга',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Единого официального свода правил стронгмена в приложении нет — нет данных о таком регламенте. Формат, набор ивентов, вес снаряда, дистанцию, time cap и правила зачёта задаёт организатор конкретного контеста; приложение описывает 9 форматов (SMContestFormat), 38 ивентов EVENT_META и 8 пресетов как примеры, а не как федеральный канон.',
    note: 'Если в контест-пакете не указаны параметры ивента, симулятор пишет «нет данных», а не подставляет чужие.',
    source:
      'strength-sport-contest.types.ts:6-39; strength-sport-event-types.ts:7-59; strength-sport-contest-simulator.engine.ts:24, 61, 220',
  },
  {
    id: 'sm_safety_axial',
    term: 'Осевая нагрузка и спина (методический ориентир)',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Для йока, переносок и камней движок безопасности считает отношение веса йока к массе тела, дистанцию/сеты переносок и момент камня: в методике приложения йок ≥3×BW или момент камня >350 Н·м помечаются high (McGill 3–4×BW; Harris), ≥2×BW или >250 Н·м — warn. Это методические флаги для планирования и разгрузки, а не диагноз и не медицинский допуск.',
    note: 'Высокий флаг — повод снизить нагрузку/проверить технику и при боли обратиться к специалисту; приложение не назначает лечение.',
    source: 'strength-sport-sm-safety.engine.ts:49-90; strength-sport-sm-biomechanics.engine.ts:248-261, 305-344',
  },
  {
    id: 'sm_safety_biceps_grip',
    term: 'Дистальный бицепс и хват',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Руки согнуты на камне/покрышке/мешке/тяге — зона риска отрыва дистального бицепса; смешанный хват (mixed) на тяге и акселе движок советует заменить на hook/straps; при нагрузке ≥90% ПМ с такими факторами — высокий флаг. В стронге выделяют три паттерна хвата: support (фермер), pinch (Hercules), crush (аксель); асимметрия >12% — стоп-сигнал по методике.',
    note: 'Коррекции из движка (hammer, вис, pinch block и т.п.) — тренировочные ориентиры, не медицинское назначение; при боли — к специалисту.',
    source:
      'strength-sport-sm-safety.engine.ts:25-47, 92-96; strength-sport-sm-biomechanics.engine.ts:178-190, 234-247',
  },

  // ─── Группы атлетов ───
  {
    id: 'athletes_female_screening',
    term: 'Женщины-атлеты: скрининг приложения',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Женский модуль ТА собирает флаги (тазовое дно, боль в колене/плече/кисти, менопауза) и выдаёт подсказки-скрининг, а не диагноз. В методике приложения: недержание у тяжелоатлеток встречается в 36.6–54.1% (Alves 2025), чаще при становой и приседе; это не норма — тазовое дно тренируется и лечится; после 5×5 у женщин больше утомления, чем у мужчин (McLellan 2018).',
    note: 'Формулировка движка: «Это подсказки-скрининг, не диагноз: лечебные решения — только врач».',
    source: 'strength-sport-ta-female.engine.ts:1-60, 147-174; docs/TA-PLANNER-AUDIT-2026-11.md §6.7',
  },
  {
    id: 'athletes_female_iron_reds',
    term: 'Ферритин, железо и RED-S',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Ориентир дефицита железа у спортсменок — ферритин <40 µg/L (дефицит встречается до 60%; Pengelly 2025); дозу и сроки приёма назначает врач. RED-S (IOC 2023): резкое снижение веса, отсутствие менструаций, постоянная усталость, частые переломы — повод к врачу, а не «ещё один блок».',
    note: 'Скрининг приложения — ориентир, не диагноз; приложение не назначает препараты и не подбирает дозировки.',
    source: 'strength-sport-ta-female.engine.ts:46-53, 147-174; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2',
  },
  {
    id: 'athletes_female_cycle',
    term: 'Фазы цикла и объём',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Фазовая коррекция объёма по умолчанию не применяется: мета-анализ 78 исследований не находит систематического влияния фазы на силу (ES −0.06), РКИ фазовой периодизации различий не дал. Режим «по самочувствию» снижает объём рабочих недель на выбранный пользователем процент (до 20%), только если чек-ин ≤2.5/5; это авторегуляция по жалобам, а не фазовая норма.',
    note: 'Календарный режим — ручной выбор пользователя по его датам; движок не назначает коррекцию автоматически.',
    source: 'strength-sport-ta-female.engine.ts:57-60, 98-145; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1',
  },
  {
    id: 'athletes_masters',
    term: 'Masters 35+ (группы и практика)',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'IWF Masters начинается с 35 лет: 5-летние группы M35-39 … M90+ и W35-39 … W90+, весовые категории — как у сеньоров; IMWA считает мастеров по Q-Masters, а не через Sinclair. Типичная практика в источниках: 3–4 сессии/нед по 1–2 ч (35–59 ≈ 6–10 ч/нед, 60+ 4–7 ч/нед), тейпер 5–9 дней с объёмом −40–45%; таблиц %1RM и сетов по возрастным группам в источниках нет.',
    note: 'Частотный кап приложения: 50+ — 3 сессии/нед у мужчин, 4 у женщин; 35–49 — 4. Числа практики — ориентиры, а не норматив.',
    source:
      'strength-sport-ta-masters.engine.ts:1-82; docs/TA-PLANNER-AUDIT-2026-11.md §6.7, §6.9; docs/TA-SM-PLANNER-PRO-2026-12.md §9б',
  },
  {
    id: 'athletes_masters_result',
    term: 'Ориентир результата Masters относительно 35 лет',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'В источниках приложения есть только две точки возрастного ориентира: к 40 годам ≈0.947 у мужчин и 0.952 у женщин от результата в 35 лет; к 60 годам — 0.723 и 0.604. Между точками — линейная интерполяция; после 60 лет данные не экстраполируются, показывается значение 60 лет как ориентир, а не потолок.',
    source: 'strength-sport-ta-masters.engine.ts:29-41, 55-76; docs/TA-PLANNER-AUDIT-2026-11.md §6.7',
  },
  {
    id: 'athletes_youth',
    term: 'Youth 13–17 и юниоры',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Для 13–17 лет действует отдельный юношеский набор категорий IWF: М 55/60/65/70/75/85/95/+95 кг, Ж 45/49/53/57/61/69/77/+77 кг. Групповые доли успеха попыток в приложении — взрослая таблица с оговоркой «ориентир, не норма»; GAMX-U — U17 (7–20 лет). Публичных коэффициентов Q-youth в приложении нет — используется база Q-Points с оговоркой о сравнении внутри возраста.',
    note: 'Юниорам — техника и профилактика, без «процентов по возрасту»; ранняя специализация в опросе связывалась с травмами до 21 года.',
    source:
      'strength-sport-finalize.engine.ts:74-87; strength-sport-attempts.engine.ts:127-133, 145-180; strength-sport-gamx.engine.ts:189-256; strength-sport-ta-progress.engine.ts:232-238',
  },
  {
    id: 'athletes_weight_cut',
    term: 'Весогонка: образовательно и с предупреждениями',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Весогонка в приложении — образовательный раздел с предупреждениями, а не медицинская рекомендация: конкретные дозы воды/соли/углеводов не назначаются, их согласуют с врачом/диетологом. Для ТА окно взвешивания — за 2 часа до старта; движок помечает риски: потеря >8 кг, темп >1.5 кг/нед, same-day >3 кг, у женщин >5% массы — консервативно, load-cut требует подтверждения.',
    note: 'Опрос ТА в обзоре: 84.6% остро снижают массу, средняя 3.8±1.7%; краткосрочно тест может не упасть, но восстановление и микронутриенты хуже. При боли, головокружении или сомнениях — к врачу.',
    source:
      'strength-sport-weight-cut.engine.ts:12-14, 32-55, 185-199; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'athletes_pelvic_floor',
    term: 'Тазовое дно и ПФМТ',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Тазовое дно — отдельный флаг женского скрининга: в источниках приложения недержание у тяжелоатлеток 36.6–54.1%, 59.1% сталкивались с ним на тренировке и 67.9% считали это нормой; это не норма — тазовое дно тренируется и лечится. РКИ ПФМТ в functional fitness показало улучшение симптомов; в ТА прямых исследований ПФМТ нет — нет данных.',
    note: 'Приложение даёт образовательный ориентир и флаг, а не диагноз и не программу лечения; при симптомах — к профильному специалисту.',
    source: 'strength-sport-ta-female.engine.ts:33-37; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2',
  },

  // ─── Доказательность ───
  {
    id: 'ev_high',
    term: 'Высокий уровень доказательности (high)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'Упрощённая шкала приложения: «высокий» — надёжные данные крупных исследований/мета-анализов или консенсусов для общей популяции или сопоставимых условий (например, общие якоря силовой тренировки). Перенос на элиту соревновательной ТА всё равно ограничен — это не персональная гарантия.',
    source: 'strength-sport-evidence.ts:13-20 (EVIDENCE_LEVEL_RU); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2',
  },
  {
    id: 'ev_moderate',
    term: 'Средний уровень доказательности (moderate)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      '«Средний» — согласованные данные исследований/наблюдений/мета-анализов, но без прямых РКИ именно в соревновательной ТА или с ограничениями выборок. Используется как ориентир и объяснение, а не как персональный прогноз.',
    source: 'strength-sport-evidence.ts:13-20; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2',
  },
  {
    id: 'ev_low',
    term: 'Низкий уровень доказательности (low)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      '«Низкий» — малые выборки, наблюдательные работы, опросы, валидации или аналогии из пауэрлифтинга; в ТА часто описательные данные. Такой тег получают, например, VBT 20%, HRV, тейпер и весогонка в реестре приложения — это ориентир, не гарантия.',
    source:
      'strength-sport-evidence.ts:28-93 (EVIDENCE_VBT20/HRV/TAPER/WEIGHT_CUT); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2',
  },
  {
    id: 'ev_very_low',
    term: 'Очень низкий уровень доказательности (very_low)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      '«Очень низкий» — отдельные серии случаев или единичные наблюдения с высокой неопределённостью. В приложении такие данные допустимы только как гипотеза или настройка с явной оговоркой, а не как норматив.',
    source: 'strength-sport-evidence.ts:13-20; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2',
  },
  {
    id: 'ev_expert',
    term: 'Экспертный уровень / правила (expert)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      '«Экспертное/правила» — официальные правила федерации (например, IWF TCRR 2025: 20-кг правило, 3+3, 1 кг, таймеры, взвешивание за 2 ч) или консенсус практиков/методистов. Это канон правил или методический ориентир, а не результат РКИ.',
    source:
      'strength-sport-evidence.ts:13-20; docs/TA-PLANNER-AUDIT-2026-11.md §6.9; strength-sport-attempts.engine.ts, strength-sport-ta-card.engine.ts',
  },
  {
    id: 'ev_heuristic',
    term: 'Эвристика приложения (heuristic)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      '«Эвристика» — порог или правило, введённое приложением для удобства планирования и подсказок: VBT 20%, ACWR, тренд e1RM, схема opener 92/97/102%, RPE-cap и т.п. Это не физиологический закон и не автоправка веса: приложение показывает ориентир и предупреждение, решение остаётся за спортсменом/тренером.',
    source:
      'strength-sport-evidence.ts:1-6, 13-20, 28-56 (EVIDENCE_ACWR/E1RM); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2',
  },
  {
    id: 'ev_vbt',
    term: 'VBT и порог 20% (velocity-based training)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'VBT — контроль и планирование по скорости штанги (скорость/потеря скорости подхода). В реестре приложения тег EVIDENCE_VBT20: дизайн — РКИ/SR-MA по силовой тренировке, но не по соревновательной ТА; уровень low. Порог потери скорости 20% помечен как эвристика приложения и не является автоправкой веса.',
    note: 'Исследования указывают на связь потери скорости с приростом 1RM и специфику низкой потери для прыжков/скорости, но перенос на рывок/толчок не доказан.',
    source: 'strength-sport-evidence.ts:28-34 (EVIDENCE_VBT20); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1',
  },
  {
    id: 'ev_acwr',
    term: 'ACWR (acute:chronic workload ratio)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'ACWR — отношение недавней (острой) нагрузки к накопленной (хронической). В приложении это правило-эвристика со сводкой нагрузки за 21 день; наблюдательное исследование элиты ТА и отсутствие РКИ в ТА дают уровень heuristic. Используется как предупреждение о резкости прироста, а не диагноз и не автоправка.',
    source: 'strength-sport-evidence.ts:36-41 (EVIDENCE_ACWR); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2',
  },
  {
    id: 'ev_hrv',
    term: 'HRV (вариабельность сердечного ритма)',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'HRV — показатель восстановления/вегетативной регуляции; в реестре приложения уровень low: SR/MA по выносливости и малые наблюдения, для ТА не валидирован. В приложении HRV — только совет (advisory), а не автоправка веса.',
    source: 'strength-sport-evidence.ts:43-48 (EVIDENCE_HRV); docs/TA-PLANNER-AUDIT-2026-11.md §6.8',
  },
  {
    id: 'ev_e1rm',
    term: 'e1RM (оценка 1ПМ) в реестре доказательности',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'e1RM — расчётная оценка разового максимума по подходу; в приложении тренд e1RM — эвристика дневника. Тег EVIDENCE_E1RM: уровень heuristic, VBT-прогноз 1RM рывка в малом исследовании подростков дал ошибку 2.6–4.1 кг; это не персональный прогноз.',
    source: 'strength-sport-evidence.ts:50-56 (EVIDENCE_E1RM); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1',
  },
  {
    id: 'ev_rct_gap',
    term: 'РКИ в соревновательной ТА: чего нет',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'По большинству тем соревновательной ТА прямых РКИ нет — нет данных: тейпер/пик, выбор попыток/opener/прыжки, стратегия старта, разминка/прайминг, VBT-пороги в рывке/толчке, HRV/readiness, фазовая периодизация у элиты, ПФМТ именно в ТА, нормы мастеров и юниоров, регидратация после 2-часового взвешивания, профилактика травм. Поэтому методические числа приложения — настройки и ориентиры, а не гарантия результата.',
    note: 'Есть отдельные описательные работы и PL-аналогии, но они помечены как низкий уровень/ориентир.',
    source: 'docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2; strength-sport-evidence.ts:1-6',
  },
  {
    id: 'ev_no_data',
    term: '«Нет данных» — честный статус',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      '«Нет данных» — честная пометка приложения, когда для утверждения, норматива, рекорда или расчёта нет проверяемого источника либо не введены данные пользователя. Отсутствие данных не считается нулём, не заменяется выдуманным числом и не маскируется «средним по умолчанию».',
    source:
      'strength-sport-calc.engine.ts:12-16, 46-96; strength-sport-contest-simulator.engine.ts:24, 61, 220; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2',
  },
  {
    id: 'ev_source_ref',
    term: 'Источник из шапки файла/репозитория',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'У каждого термина и FAQ этого глоссария поле «Источник» указывает на существующий движок, документ или константу репозитория (файл и раздел). Новые внешние библиографические ссылки и идентификаторы в глоссарий не добавляются; если факта нет в репозитории, честно пишется «нет данных».',
    source: 'docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2; strength-sport-glossary-pro.ts',
  },
  {
    id: 'ev_fed_unavailable',
    term: 'Robi, BVDG, рекорды и нормативы: нет данных',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'Официальная формула Robi points не опубликована/не подтверждена в репозитории — нет данных (упрощённая calcRobi помечена @deprecated и не используется). Официальных открытых таблиц/формулы BVDG в репозитории нет — нет данных. Справочника мировых рекордов и квалификационных нормативов с проверяемой датой нет — нет данных. Доступные калькуляторы: GAMX (IWF, 22.04.2026), Sinclair 2025–2028 (Poretti Rev 1.0), Q-Points (MSSE 2023), Q-Masters (IMWA 2025) — каждый со своим источником.',
    source:
      'strength-sport-calc.engine.ts:12-16, 46-96; strength-sport-finalize.engine.ts:36-61; TaReferencePanel.tsx:38-44',
  },
];

export const GLOSSARY_PRO_FAQ: GlossaryProFaq[] = [
  {
    id: 'faq_opener_20kg',
    question: 'Чем opener отличается от 2-й/3-й попытки и как работает 20-кг правило?',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'В рывке и толчке по 3 попытки (3 + 3): opener — первая, затем 2-я и 3-я; следующая не может быть легче предыдущей, шаг веса — 1 кг, после успеха автоматически +1 кг. 20-кг правило IWF: сумма первых попыток рывка и толчка ≥ заявленного тотала (entry total) минус 20 кг. Если сумма меньше, приложение предупреждает поднять opener или заявить меньший тотал; проценты 92/97/102 — эвристика, а не правило федерации.',
    note: '20-кг правило — жёсткий канон IWF; проценты стратегий — настройка приложения.',
    source: 'strength-sport-attempts.engine.ts:17-20, 189-202, 291-301; docs/TA-PLANNER-AUDIT-2026-11.md §6.6, §6.9',
  },
  {
    id: 'faq_weight_changes_timers',
    question: 'Что происходит при 2 изменениях веса и как работают таймеры?',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'На подход даётся 1 мин (2 мин, если спортсмен выполняет два подхода подряд); последний вызов — за 30 с до конца. Подпись карточки даёт 2 изменения веса: повышение — до последнего вызова, понижение — только пока таймер спортсмена не запущен; первая заявка после взвешивания входит в те же 2 изменения. В 2-минутной ситуации декларация должна быть в первые 30 с, иначе 2 изменения теряются и остаётся только автопрогрессия +1 кг.',
    note: 'Движок карточки только советует и предупреждает; веса плана он не меняет.',
    source: 'strength-sport-ta-card.engine.ts:22-27, 57-100; docs/TA-PLANNER-AUDIT-2026-11.md §6.9',
  },
  {
    id: 'faq_robi_bvdg_records',
    question: 'Почему Robi, BVDG и официальные рекорды — «нет данных»?',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'Потому что в репозитории нет проверяемого официального источника: формула Robi points не опубликована/не подтверждена (упрощённая calcRobi устарела и не используется), открытых официальных таблиц BVDG нет, справочника рекордов и квалификационных нормативов с датой нет. Приложение не выдумывает цифры и пишет «нет данных»; доступные калькуляторы — GAMX, Sinclair 2025–2028, Q-Points и Q-Masters — идут со своими источниками.',
    note: 'Sinclair — метрика сравнения, а не «текущий официальный» показатель; GAMX официально ведётся IWF с 22.04.2026.',
    source:
      'strength-sport-calc.engine.ts:12-16, 46-96; strength-sport-finalize.engine.ts:36-61; TaReferencePanel.tsx:38-44',
  },
  {
    id: 'faq_sm_unified_rules',
    question: 'Единый ли регламент у стронгмен-соревнований?',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Единого официального свода правил стронга в приложении нет — нет данных о таком регламенте. Формат, состав ивентов, вес снаряда, дистанцию, time cap и порядок зачёта задаёт организатор конкретного контеста; приложение описывает 9 форматов, 38 ивентов EVENT_META и 8 пресетов контестов как таксономию и примеры, а не как федеральный канон. Если параметр ивента не задан, симулятор пишет «нет данных».',
    source:
      'strength-sport-contest.types.ts:6-39; strength-sport-event-types.ts:7-59; strength-sport-contest-simulator.engine.ts:24, 61, 220',
  },
  {
    id: 'faq_medley_loading_ladder',
    question: 'Чем medley отличается от loading race и ladder?',
    category: 'sm_events',
    categoryLabel: 'Стронг: ивенты и форматы',
    definition:
      'Medley — цепочка из нескольких снарядов/этапов на дистанцию (medley_distance) или на время (medley_time). Loading race — загрузка снарядов (мешки, камни, бочки) на платформу/через планку/на плечо за ограниченное время. Ladder — последовательность возрастающих весов (ladderWeights, минимум 3 веса; например, камни 100–140 кг). Конкретные правила и параметры каждого формата задаёт организатор контеста.',
    source: 'strength-sport-contest.types.ts:6, 17-19, 41-51, 130-138; strength-sport-event-types.ts:36-45',
  },
  {
    id: 'faq_sinclair_gamx_q',
    question: 'Что такое Sinclair, GAMX, Q-Points и Q-Masters?',
    category: 'rules',
    categoryLabel: 'Правила IWF',
    definition:
      'Sinclair 2025–2028 (Poretti Rev 1.0) — метрика сравнения разных весовых категорий; с 22.04.2026 это не «текущий официальный» показатель IWF. GAMX — официальная система очков IWF с 22.04.2026 (1000 = медиана, BCCG-модель по массе тела и полу, таблицы senior total; есть GAMX-A/U/M). Q-Points (MSSE 2023, USAW Best Lifter с 2025) — квантильная регрессия 90-го перцентиля, не зависит от рекордов/категорий. Q-Masters = Q-Points × возрастной коэффициент (IMWA 2025; с 30 лет, моложе 30 не применяется).',
    source:
      'strength-sport-ta-progress.engine.ts:19-62, 147-238; strength-sport-gamx.engine.ts:2-33, 189-256; strength-sport-calc.engine.ts:46-74',
  },
  {
    id: 'faq_heuristic_expert',
    question: 'Что значит уровень доказательности heuristic и expert?',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'Expert (экспертное/правила) — официальные правила федерации или консенсус методистов: это канон правил (например, IWF TCRR 2025) либо методический ориентир, а не результат РКИ. Heuristic (эвристика) — порог или правило приложения (VBT 20%, ACWR, тренд e1RM, схема opener, RPE-cap), введённое для удобства: это не физиологический закон и не автоправка веса. Всего в шкале 6 уровней: high, moderate, low, very_low, expert, heuristic.',
    note: 'РКИ в соревновательной ТА по большинству тем отсутствуют — методические числа являются настройками, а не гарантией.',
    source:
      'strength-sport-evidence.ts:13-20 (EVIDENCE_LEVEL_RU); docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2',
  },
  {
    id: 'faq_no_medical_advice',
    question: 'Можно ли по глоссарию назначать лечение или дозы?',
    category: 'evidence',
    categoryLabel: 'Доказательность',
    definition:
      'Нет. Глоссарий — образовательный материал приложения, а не медицинская рекомендация, диагноз или назначение. Он не содержит лечебных схем и дозировок; подсказки про ферритин, RED-S, тазовое дно, весогонку и боль — скрининг-ориентиры, а не диагноз. При боли, травме, симптомах или вопросах по питанию/весогонке обратитесь к врачу или профильному специалисту; дозу и сроки назначает врач.',
    note: 'Формулировка движков: «подсказки-скрининг, не диагноз: лечебные решения — только врач».',
    source:
      'strength-sport-ta-female.engine.ts:147-174; strength-sport-weight-cut.engine.ts:12-14; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2',
  },
  {
    id: 'faq_youth_masters',
    question: 'Что известно про Masters и Youth 13–17?',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Masters (IWF) — с 35 лет, 5-летние группы M35-39…M90+/W35-39…W90+, весовые категории как у сеньоров; IMWA считает Q-Masters, а не Sinclair; практика 3–4 сессии/нед по 1–2 ч, тейпер 5–9 дней (−40–45% объёма), таблиц %1RM/сетов по возрастам нет. Youth 13–17 — свои категории (М 55…+95, Ж 45…+77), GAMX-U для 7–20 лет; доли успеха попыток — взрослая таблица с оговоркой «ориентир, не норма», коэффициентов Q-youth в приложении нет — используется база Q-Points.',
    note: 'Юниорам — техника и профилактика, без «процентов по возрасту»; по нормам мастеров/юниоров в источниках — нет данных.',
    source:
      'strength-sport-ta-masters.engine.ts:1-82; strength-sport-finalize.engine.ts:74-87; strength-sport-attempts.engine.ts:127-180; strength-sport-ta-progress.engine.ts:232-238',
  },
  {
    id: 'faq_weight_cut_2h',
    question: 'Как приложение относится к весогонке и взвешиванию за 2 часа?',
    category: 'athletes',
    categoryLabel: 'Группы атлетов',
    definition:
      'Для ТА взвешивание начинается за 2 ч до старта и длится 1 ч (IWF TCRR 2025). Весогонка в приложении — только образовательная информация и предупреждения, не медицинская рекомендация и не назначение граммов воды/соли/углеводов: их согласуют с врачом/диетологом. Движок флагует потерю >8 кг, темп >1.5 кг/нед, same-day >3 кг и у женщин >5% массы как риск; load-cut требует подтверждения.',
    note: 'После взвешивания регидратация — по протоколу соревнований и совету врача/диетолога; приложение не назначает дозы.',
    source:
      'strength-sport-weight-cut.engine.ts:12-14, 32-55, 174-183, 185-199; docs/TA-PLANNER-AUDIT-2026-11.md §6.9; docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1',
  },
];

export const GLOSSARY_PRO_COUNTS = {
  terms: GLOSSARY_PRO_TERMS.length,
  faq: GLOSSARY_PRO_FAQ.length,
} as const;

/**
 * Текст одного термина для копирования: только существующие поля
 * (term/categoryLabel/definition/note/source), без новых утверждений.
 * null/undefined → ''.
 */
export function glossaryProTermAsText(term: GlossaryProTerm | null | undefined): string {
  if (!term) return '';
  const lines: string[] = [];
  if (term.term) lines.push(String(term.term));
  if (term.categoryLabel) lines.push(String(term.categoryLabel));
  if (term.definition) lines.push(String(term.definition));
  if (term.note) lines.push(String(term.note));
  if (term.source) lines.push(`Источник: ${term.source}`);
  return lines.join('\n').trim();
}

/**
 * Текст одного FAQ для копирования: только существующие поля
 * (question/categoryLabel/definition/note/source), без новых утверждений.
 * null/undefined → ''.
 */
export function glossaryProFaqAsText(faq: GlossaryProFaq | null | undefined): string {
  if (!faq) return '';
  const lines: string[] = [];
  if (faq.question) lines.push(String(faq.question));
  if (faq.categoryLabel) lines.push(String(faq.categoryLabel));
  if (faq.definition) lines.push(String(faq.definition));
  if (faq.note) lines.push(String(faq.note));
  if (faq.source) lines.push(`Источник: ${faq.source}`);
  return lines.join('\n').trim();
}

function normalizeGlossaryProQuery(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesGlossaryProQuery(query: string, fields: Array<string | undefined>): boolean {
  if (!query) return true;
  const tokens = query.split(' ').filter(Boolean);
  const normalizedFields = fields
    .filter((field): field is string => typeof field === 'string')
    .map((field) => normalizeGlossaryProQuery(field));
  return tokens.every((token) => normalizedFields.some((field) => field.includes(token)));
}

/** Поиск по глоссарию PRO: без учёта регистра, ё→е; пустой запрос возвращает всё. */
export function searchGlossaryPro(query: string): GlossaryProSearchResult {
  const normalized = normalizeGlossaryProQuery(query);
  const terms = GLOSSARY_PRO_TERMS.filter((item) =>
    matchesGlossaryProQuery(normalized, [item.term, item.definition, item.note, item.categoryLabel]),
  );
  const faq = GLOSSARY_PRO_FAQ.filter((item) =>
    matchesGlossaryProQuery(normalized, [item.question, item.definition, item.note, item.categoryLabel]),
  );
  return {
    terms,
    faq,
    totalTerms: GLOSSARY_PRO_TERMS.length,
    totalFaq: GLOSSARY_PRO_FAQ.length,
    isEmpty: terms.length === 0 && faq.length === 0,
  };
}
