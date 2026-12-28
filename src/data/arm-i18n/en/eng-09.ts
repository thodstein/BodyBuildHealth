/** ARM EN словарь — партиция eng-09. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'Дисциплина определяет профиль мышц/тегов/лимитов/тейпера и допустимые упражнения.':
    'Discipline defines the muscle/tag/limit/taper profile and the allowed exercises.',
  'Сплит/расписание: явный пресет или авто-подбор при autoSplit/пустом patternId.':
    'Split/schedule: an explicit preset or auto-selection with autoSplit/empty patternId.',
  'Уровень задаёт лимиты объёма, сложность упражнений, капы и тейпер.':
    'Level sets volume limits, exercise complexity, caps and taper.',
  'Цель определяет фазы, целевые множители объёма, RIR и допустимые методы.':
    'Goal determines phases, target volume multipliers, RIR and allowed methods.',
  'Стиль/техника меняет приоритет упражнений, рабочие углы, MRV-фактор и hook-cap.':
    'Style/technique changes exercise priority, working angles, the MRV factor and hook cap.',
  'Горизонт плана (1–52 нед): фазы, делоды, тест-недели и объём.':
    'Plan horizon (1–52 wk): phases, deloads, test weeks and volume.',
  'Дней/нед: при autoSplit/пустом patternId выбирает/генерирует сплит и расписание; иначе подсказка о несоответствии.':
    'Days/wk: with autoSplit/empty patternId selects/generates the split and schedule; otherwise a mismatch hint.',
  'Фокус хвата усиливает MRV/объём выбранного хвата.': 'Grip focus boosts MRV/volume for the selected grip.',
  'Приоритет имплемента (bias) в выборе упражнений хвата.': 'Implement priority (bias) in grip exercise selection.',
  'Базовые рабочие максимумы для расчёта кг; при отсутствии вес = 0/ориентир.':
    'Baseline working maxima for calculating kg; if absent, weight = 0/reference.',
  'Точные веса по exerciseId перекрывают мышцевую базу workMax.':
    'Exact weights by exerciseId override the muscle workMax base.',
  'Слабые точки повышают MRV/приоритет и корректируются упражнениями.':
    'Weak points raise MRV/priority and are addressed by exercise selection.',
  'Сильные стороны получают поддерживающий объём ×0.9 (если не слабая зона/фокус/спец-блок) — приоритет слабым зонам; учитываются в подсказке техники.':
    'Strong points get maintenance volume ×0.9 (unless a weak zone/focus/special block) — priority goes to weak zones; accounted for in the technique hint.',
  'Фокус-группа усиливает целевой акцент в объёме и выборе.':
    'Focus group amplifies the target emphasis in volume and selection.',
  'Специализация включает блоки приоритетного объёма.': 'Specialization enables priority-volume blocks.',
  'Явное расписание спец-блоков (недели/цели/доноры/tradeoff).':
    'Explicit special-block schedule (weeks/goals/donors/tradeoff).',
  'Доля стола: финализатор гарантирует минимум столовой/технической работы.':
    'Table share: the finalizer guarantees a minimum of table/technical work.',
  'Доступное оборудование фильтрует каталог; gymProfileId расширяет/сужает набор.':
    'Available equipment filters the catalog; gymProfileId widens/narrows the set.',
  'Травмы: volume/weight/reps-капы и исключение опасных упражнений.':
    'Injuries: volume/weight/reps caps and exclusion of risky exercises.',
  'Ограничения мобильности блокируют упражнения по паттерну/ROM.':
    'Mobility restrictions block exercises by pattern/ROM.',
  'Любимые упражнения получают приоритет в выборе (мягкое предпочтение).':
    'Favorite exercises get selection priority (soft preference).',
  'Исключённые упражнения не выбираются и не возвращаются финализатором.':
    'Excluded exercises are not selected and not restored by the finalizer.',
  'Дата старта плана: якорь фаз/пиков/тейпера; при отсутствии — local fallback только в UI-слое.':
    'Plan start date: anchor for phases/peaks/taper; if absent, a local fallback in the UI layer only.',
  'Пол влияет на весогонку/женскую безопасность/WAF-класс.': 'Sex affects weight cutting/female safety/WAF class.',
  'Целевая/стартовая весовая категория: авторасчёт WAF-класса и нормативные предупреждения.':
    'Target/start weight class: automatic WAF class calculation and regulatory warnings.',
  'Состав тела участвует в оценке восстановления/питания (с пометкой эвристики).':
    'Body composition feeds the recovery/nutrition estimate (flagged as a heuristic).',
  'HRV (мс) влияет на recoveryMult; при наличии baseline — относительно baseline.':
    'HRV (ms) affects recoveryMult; with a baseline present — relative to baseline.',
  'Сон (часы) влияет на recoveryMult (мягкий сигнал, эвристика).':
    'Sleep (hours) affects recoveryMult (soft signal, heuristic).',
  'Стресс (0–10) влияет на recoveryMult (мягкий сигнал).': 'Stress (0–10) affects recoveryMult (soft signal).',
  'Лабораторный множитель MRV (0.6–1.4) с честной пометкой.': 'Lab MRV multiplier (0.6–1.4) with an honest flag.',
  'Лабораторные предупреждения выводятся в rationale/экспорт без диагноза.':
    'Lab warnings are output in the rationale/export without a diagnosis.',
  'ПЭД-дозы legacy: передаются в существующие эвристики adaptForPEDs; без новых доз/порогов.':
    'Legacy PED doses: passed to the existing adaptForPEDs heuristics; no new doses/thresholds.',
  'Интенсивность курса (legacy) для существующих PED-эвристик; учитывается только при разрешённой фазе.':
    'Course intensity (legacy) for the existing PED heuristics; used only in an allowed phase.',
  'Профицит калорий — множитель питания в recovery/MRV (эвристика).':
    'Calorie surplus — nutrition multiplier in recovery/MRV (heuristic).',
  'Белок г/кг — множитель питания в recovery/MRV (эвристика).':
    'Protein g/kg — nutrition multiplier in recovery/MRV (heuristic).',
  'Предыдущий план: кросс-мезо база весов и факт-прогрессия.':
    'Previous plan: cross-meso weight base and actual progression.',
  'Включает/отключает humerus-кап для side_pressure.': 'Enables/disables the humerus cap for side_pressure.',
  'Возраст: WAF-группа, longevity-делоды (50+), teen/возрастные гейты.':
    'Age: WAF group, longevity deloads (50+), teen/age gates.',
  'Вес тела: весогонка/WAF-класс/тейпер-заметки.': 'Body weight: weight cut/WAF class/taper notes.',
  'Сторона/доминантная рука: WAF-карта и односторонний акцент.':
    'Side/dominant hand: WAF chart and unilateral emphasis.',
  'Сила левой/правой: асимметрия добавляет сеты слабой стороне.':
    'Left/right strength: asymmetry adds sets to the weak side.',
  'Пара-класс WAF: нормативная карта/eligibility, не диагноз.':
    'WAF para class: regulatory chart/eligibility, not a diagnosis.',
  'Дата соревнования: авто-пик, весогонка (предупреждения), адаптивный тейпер.':
    'Competition date: auto-peak, weight cut (warnings), adaptive taper.',
  'Формат суперматча: контест-сим (раунды) и подготовка выносливости.':
    'Supermatch format: contest sim (rounds) and endurance preparation.',
  'Спарринг (интенсивность/частота) влияет на лимит стола/объёма и восстановление.':
    'Sparring (intensity/frequency) affects the table/volume limit and recovery.',
  'Ожидаемый ремень: учитывается в стартовой подготовке/симуляции.':
    'Expected strap: accounted for in start preparation/simulation.',
  'Дневник (sRPE/боль/скорость): ACWR, готовность, авторегуляция, замены.':
    'Diary (sRPE/pain/velocity): ACWR, readiness, autoregulation, substitutions.',
  'Kinovea CSV: метрики траектории используются в коррекциях/выборе.':
    'Kinovea CSV: trajectory metrics are used in corrections/selection.',
  'Бенчмарки (RT/Axle/Pinch/Hub/CoC/wrist/pron/cup/side) → оценка workMax.':
    'Benchmarks (RT/Axle/Pinch/Hub/CoC/wrist/pron/cup/side) → workMax estimate.',
  'Матчап (стиль/рука/дельта веса оппонента) усиливает приоритетные мышцы.':
    'Matchup (style/hand/opponent weight delta) boosts priority muscles.',
  'RFD-флаг добавляет speed-блок (5×3 RPE8) в интенсификацию.':
    'RFD flag adds a speed block (5×3 RPE8) to intensification.',
  'Силовые/взрывные/скоростные метрики влияют на акценты и rationale.':
    'Strength/explosive/speed metrics affect emphases and rationale.',
  'Grip-RPE фаза/неделя/авто-волна задаёт фазу хвата (исправлено: авто-волна доходит до протокола).':
    'Grip-RPE phase/week/auto-wave sets the grip phase (fixed: the auto-wave reaches the protocol).',
  'Лестница имплементов: текущий/результат → следующий имплемент и rationale.':
    'Implement ladder: current/result → next implement and rationale.',
  'Контест-симуляция: последняя неделя -> техника/50% объёма/RIR+2.':
    'Contest simulation: last week -> technique/50% volume/RIR+2.',
  'Фолы из Table-IQ журнала: фокус симуляции и коррекций.':
    'Fouls from the Table-IQ log: focus of simulation and corrections.',
  'Флаг столовой сессии/топлива сухожилий: влияет на распределение стола/добавок.':
    'Table-session/tendon-fuel flag: affects the distribution of table work/additions.',
  'CNS-проверка (тяжёлый хват/план/часы с прошлой тяги) снижает объём при перегрузе.':
    'CNS check (heavy grip/plan/hours since last pull) reduces volume when overloaded.',
  'Table-IQ журнал (фолы/слипы/ремни/центр/победы): коррекции объёма и упражнений.':
    'Table-IQ log (fouls/slips/straps/center/wins): volume and exercise corrections.',
  'Дата старта календаря-алиас (если нет planStartWeek) и приоритет пика A/B/C.':
    'Alias calendar start date (if no planStartWeek) and peak priority A/B/C.',
  'Серия соревнований (WAF/EW/Super Series/local) влияет на шаблон подготовки/тейпер.':
    'Competition series (WAF/EW/Super Series/local) affects the prep/taper template.',
  'Именной цикл (фазы/тейпер) применяется при exact-fit или явном согласии.':
    'Named cycle (phases/taper) is applied on exact-fit or explicit consent.',
  'Темп прогрессии (%/нед и %/мезо) влияет на недельные множители нагрузки.':
    'Progression pace (%/wk and %/meso) affects weekly load multipliers.',
  'Рабочий CoC-грейдер: покрытие CoC и лестница гейтов.': 'Working CoC grader: CoC coverage and gate ladder.',
  'Flat pyramid: реально меняет схему подходов тяжёлого дня (или отключён, если не поддерживается).':
    'Flat pyramid: actually changes the heavy-day set scheme (or is disabled if unsupported).',
  'Режимы (bloodflow/pumpkin/akimov/compPeriod) влияют на выбранный протокол/предупреждения; без медицинских обещаний.':
    'Modes (bloodflow/pumpkin/akimov/compPeriod) affect the chosen protocol/warnings; no medical promises.',
  'Never-fail повышает RIR на 1; singles/brzenk/akimov — протокольные модификаторы.':
    'Never-fail raises RIR by 1; singles/brzenk/akimov are protocol modifiers.',
  'Medley: событие/попытки влияют на приоритет имплементов и расчёт попыток.':
    'Medley: event/attempts affect implement priority and attempt calculation.',
  'FOR-7 overreach-блок (только advanced/enhanced) и специализация.':
    'FOR-7 overreach block (advanced/enhanced only) and specialization.',
  'Проверка оси humerus / разминка / боль в локте / hook-cap — safety-гейты.':
    'Humerus axis check / warm-up / elbow pain / hook cap — safety gates.',
  'RIR-паритет StrengthLog и шаг лестницы singles.': 'StrengthLog RIR parity and singles ladder step.',
  'Стиль прогрессии (auto/linear/double/wave) и расширенный loadStrategy.':
    'Progression style (auto/linear/double/wave) and extended loadStrategy.',
  'Пики (неделя/приоритет/имя): фазы, объёмы, RIR, тейпер, восстановление.':
    'Peaks (week/priority/name): phases, volumes, RIR, taper, recovery.',
  'Legs anchor: добавляет сессию ног/кор-якоря (clamp MRV).':
    'Legs anchor: adds a legs/core-anchor session (MRV clamp).',
  'Факт дневника по сессиям: кросс-мезо прогрессия и перегруз-коррекция.':
    'Actual diary data by session: cross-meso progression and overload correction.',
  'Ротация упражнений (3-недельный цикл) при выборе.': 'Exercise rotation (3-week cycle) in selection.',
  'Готовность red/yellow: делод/снижение объёма (yellow — только opt-in).':
    'Readiness red/yellow: deload/volume reduction (yellow — opt-in only).',
  'Возврат к нагрузке: капы нагрузки/RIR/холдов на все недели.': 'Return to loading: load/RIR/hold caps for all weeks.',
  'MEV-floor для 0-сетовых мышц (opt-in список).': 'MEV floor for 0-set muscles (opt-in list).',
  'Интенсив-техники (drop-set +1 сет на pump-isolation при гипертрофии).':
    'Intensity techniques (drop-set +1 set on pump isolation for hypertrophy).',
  'Недельные чек-ины: тренд боли → делод недели 1 и rationale.':
    'Weekly check-ins: pain trend → week 1 deload and rationale.',
  'Приоритет плечевой стабильности (ER:IR): shoulder_stab +15% в пределах MRV.':
    'Shoulder stability priority (ER:IR): shoulder_stab +15% within MRV.',
  'Калибровка workMax (тест/повторы/RIR/холд) и флаг ожидания тест-блока.':
    'workMax calibration (test/reps/RIR/hold) and test-block waiting flag.',
  'Частота тест-недель (finalize вставляет тест-блок).': 'Test-week frequency (finalize inserts a test block).',
  'Приоритет покрытия: +упражнения/+сеты и донор-минимум.': 'Coverage priority: +exercises/+sets and donor minimum.',
  'Акцент на бицепс (чередование incline/preacher).': 'Biceps emphasis (alternating incline/preacher).',
  'Болевой монитор 24/48ч: stop/deload → делод недели 1.': '24/48h pain monitor: stop/deload → week 1 deload.',
  'ACWR-опасные мышцы: ×0.8 первые 2 недели.': 'ACWR-risky muscles: ×0.8 for the first 2 weeks.',
  'MEV-калибровка по факту меняет нижний клэмп цели/floor.':
    'Actual MEV calibration changes the lower target/floor clamp.',
  'Адаптивный тейпер по готовности/ACWR и явный acwrRatio.': 'Adaptive taper by readiness/ACWR and explicit acwrRatio.',
  'Режим Быстрый/Обычный/Про: видимые поля, дефолты, глубина объяснений; не меняет план при равных resolved-входах.':
    'Fast/Standard/Pro mode: visible fields, defaults, explanation depth; does not change the plan for equal resolved inputs.',
  'Путь ready/data: маршрут UI; после выбора работает соответствующий движок.':
    'ready/data path: UI route; after selection the corresponding engine runs.',
  'Авто-подбор/генерация сплита под daysPerWeek/время/оборудование, когда patternId пуст или auto.':
    'Auto-select/generate a split for daysPerWeek/time/equipment when patternId is empty or auto.',
  'Целевой объём MEV/MAV/MRV меняет целевые сеты и статус объёма (с границами MRV).':
    'Target volume MEV/MAV/MRV changes target sets and volume status (with MRV bounds).',
  'Вход в мезоцикл (preloaded/flat/standard) меняет ранние недельные множители объёма.':
    'Mesocycle entry (preloaded/flat/standard) changes early weekly volume multipliers.',
  'Волна объёма внутри фазы (детерминированный профиль недель).':
    'Volume wave within a phase (deterministic week profile).',
  'Лимит времени сессии: финализатор подрезает упражнения/сеты под бюджет минут.':
    'Session time limit: the finalizer trims exercises/sets to the minute budget.',
  'Стратегия прогрессии: auto/linear/double/wave/double_progression/rpe_based/top_set_backoff/mixed_weekly.':
    'Progression strategy: auto/linear/double/wave/double_progression/rpe_based/top_set_backoff/mixed_weekly.',
  'Авто-делоад при ACWR/готовности/факте (доп. триггер недельного делода).':
    'Auto-deload on ACWR/readiness/actual data (extra trigger for the weekly deload).',
  'Тип делоада (volume/neural/mini/full_rest) меняет глубину разгрузки и заметки.':
    'Deload type (volume/neural/mini/full_rest) changes the unloading depth and notes.',
  'Стаж (лет) влияет на интерпретацию объёма/уровня и предупреждения.':
    'Training age (years) affects volume/level interpretation and warnings.',
  'Ручной множитель восстановления 0.6–1.5 перекрывает расчётный recoveryMult.':
    'Manual recovery multiplier 0.6–1.5 overrides the computed recoveryMult.',
  'HRV baseline (мс) для расчёта относительного отклонения без скрытого чтения стора.':
    'HRV baseline (ms) for calculating relative deviation without hidden store reads.',
  'HRV z-оценка (если задана) — мягкая поправка восстановления.': 'HRV z-score (if set) — a soft recovery adjustment.',
  'Общая болезненность 0–10: ≥7 снижает объём недели 1 (эвристика, практика).':
    'Overall soreness 0–10: ≥7 reduces week 1 volume (heuristic, practice-based).',
  'VBT-потеря скорости (%%) по упражнению: авторегуляция/предупреждение.':
    'VBT velocity loss (%%) per exercise: autoregulation/warning.',
  'Профиль зала (full_gym/home_minimal/travel) задаёт набор доступного оборудования.':
    'Gym profile (full_gym/home_minimal/travel) sets the available equipment.',
  'Шаг округления нагрузки (кг) для расчёта весов.': 'Load rounding step (kg) for weight calculation.',
  'Ограничение осевой нагрузки: исключает осевые упражнения/якорь ног.':
    'Axial load restriction: excludes axial exercises/legs anchor.',
  'Меньше многосуставных: снижает приоритет compound-упражнений.':
    'Fewer multi-joint movements: lowers the priority of compound exercises.',
  'Серия прошлых планов: кросс-мезо прогрессия и ротация.':
    'Series of past plans: cross-meso progression and rotation.',
  'Недавняя история упражнений: ротация/снижение повторов.': 'Recent exercise history: rotation/reducing reps.',
  'ID готовой программы: компиляция через arm-ready-program.engine (faithful/adapt).':
    'Ready program ID: compiled via arm-ready-program.engine (faithful/adapt).',
  'Режим адаптации готовой программы: faithful или adapt с diff.':
    'Ready program adaptation mode: faithful or adapt with diff.',
  'Целевая длина адаптированной программы (недели).': 'Target length of the adapted program (weeks).',
  'ПЭД-контекст (ArmPedContext): фазы/классы/предупреждения; только существующие эвристики.':
    'PED context (ArmPedContext): phases/classes/warnings; existing heuristics only.',
  'Статус ПЭД-вопроса: none/declared/declined (declined = без буста).':
    'PED question status: none/declared/declined (declined = no boost).',
  'Фаза фарма-контекста: off/on_course/cruise/trt/pct/unknown.':
    'Pharma context phase: off/on_course/cruise/trt/pct/unknown.',
  'Связанные вещества из фарма-профиля/ручного контекста (read-only, без назначений).':
    'Related substances from the pharma profile/manual context (read-only, no prescriptions).',
  'Организация правил (WAF/AUSA/IronMind/local) для meet/eligibility/попыток.':
    'Rule organization (WAF/AUSA/IronMind/local) for meet/eligibility/attempts.',
  'Глубина объяснений (brief/standard/full); не меняет план.':
    'Explanation depth (brief/standard/full); does not change the plan.',
  'Версия контракта входа для миграций сохранённых данных.': 'Input contract version for migrations of saved data.',
  'Rolling Thunder (60мм, 2 3/8")': 'Rolling Thunder (60 mm, 2 3/8")',
  'Хват ~по центру вращающейся ручки (15" Olympic pin + карабин), ручка ~параллельна земле; thumbless запрещён; касание невращающейся части = No lift':
    'Grip approximately centered on the rotating handle (15" Olympic pin + carabiner), handle approximately parallel to the ground; thumbless forbidden; touching the non-rotating part = No lift',
  '1 минута после вызова имени; контроль 1с до down-сигнала; ручка/рука не касаются тела':
    '1 minute after the name call; 1 s control before the down signal; handle/arm do not touch the body',
  '60с после вызова: без лимита попыток в эту минуту; промах = попыток больше нет (AUSA-hosted RT PDF; IronMind live — 1 мин после вызова, без лимита попыток, 1 с контроль до down-сигнала); «заявки только вверх» — не правило RT, а эвристика LMS-формата (зависит от регламента)':
    '60 s after the call: no limit on attempts within that minute; miss = no more attempts (AUSA-hosted RT PDF; IronMind live — 1 min after the call, no attempt limit, 1 s control before the down signal); “upward-only attempts” is not an RT rule but a heuristic of the LMS format (depends on the ruleset)',
  'Протяжка рукой/ручкой вверх по ноге = немедленный No lift':
    'Pulling up the leg with the hand/handle = immediate No lift',
  'Касание невращающейся части': 'Touching the non-rotating part',
  'Касание тела / опора': 'Touching the body / bracing',
  'Сброс до down-сигнала / нет 1с контроля': 'Dropping before the down signal / no 1 s control',
  'Кроме мела — ничего': 'Nothing but chalk',
  'IronMind WR (live 2026-12-19): M 130.5 / F 77.2 (Гайдученко 22.09.2012); AUSA Rolling Thunder leaderboard: W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR (M125+ Тюкалов 130.5); шкала приложения — 77.2':
    'IronMind WR (live 2026-12-19): M 130.5 / F 77.2 (Gaiduchenko 22.09.2012); AUSA Rolling Thunder leaderboard: W80+ Hafsa Mason 80.0 — a class leaderboard, not the absolute WR (M125+ Tyukalov 130.5); app scale — 77.2',
  'Apollon Axle (2″ = 51 мм)': 'Apollon Axle (2″ = 51 mm)',
  'Только DOH, костяшки вперёд; thumbless и hook запрещены; сумо разрешено; лямки/разнохват нельзя':
    'DOH only, knuckles forward; thumbless and hook forbidden; sumo allowed; straps/mixed grip not allowed',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала. AUSA-hosted PDF: время стартует, когда Axle загружен — 60с, чтобы начать подъём (пункта про 1с/лимит попыток в PDF нет)':
    'IronMind live (2026-12-19): 1 minute after the call, unlimited attempts per minute, 1 s control before the down signal. AUSA-hosted PDF: time starts when the Axle is loaded — 60 s to begin the lift (the PDF has no clause on 1 s/attempt limit)',
  'IronMind live: 1 минута после вызова, без лимита попыток в минуту; AUSA-hosted PDF не задаёт лимит 4 попыток и шаг 5/10 кг; Rising Bar — до 4 успешных попыток (регламент формата), LMS — 60с/без лимита попыток':
    'IronMind live: 1 minute after the call, no limit on attempts per minute; AUSA-hosted PDF does not set a 4-attempt limit or a 5/10 kg step; Rising Bar — up to 4 successful attempts (format ruleset), LMS — 60 s/no attempt limit',
  'Отдых на бёдрах / движение вниз': 'Resting on the thighs / downward movement',
  'Сброс до down-сигнала / не возврат на платформу': 'Dropping before the down signal / not returning to the platform',
  'Колени не заблокированы / плечи не назад': 'Knees not locked / shoulders not back',
  'Thumbless или hook': 'Thumbless or hook',
  'Разнохват / лямки': 'Mixed grip / straps',
  'IronMind WR: M 237.5 / F 137.9; AUSA Axle leaderboard: W80+ top 132.5, M125+ 237.5 (классовый). Worlds 2026 — отдельный Axle 60мм (2 3/8"): 60с на завершение подъёма после вызова, без пункта «без лимита попыток»':
    'IronMind WR: M 237.5 / F 137.9; AUSA Axle leaderboard: W80+ top 132.5, M125+ 237.5 (class-based). Worlds 2026 — separate Axle 60 mm (2 3/8"): 60 s to complete the lift after the call, with no clause on “no attempt limit”',
  'Saxon Bar 3"×4" (80×100 мм)': 'Saxon Bar 3"×4" (80×100 mm)',
  'DOH, костяшки вперёд; пальцы/ладони не могут заходить под гриф; thumbless-запрета в правилах Saxon нет':
    'DOH, knuckles forward; fingers/palms may not go under the bar; Saxon rules have no thumbless ban',
  '60с: по PDF — начать подъём после загрузки грифа; по Google Doc — завершить подъём после вызова имени. Worlds 2026 (2"×5" DL Medley, 60с, обычно 3 пина): промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100':
    '60 s: per the PDF — begin the lift after loading the bar; per the Google Doc — complete the lift after the name call. Worlds 2026 (2"×5" DL Medley, 60 s, usually 3 pins): a miss on the upper pin does not eliminate — return to the previous pin; 1 rep on the 2nd pin > 100 reps on the 1st; points 50/70/80, all 3 → reps up to 100',
  'Super Series 2026 (Stage 1): без лимита попыток, но хост обязан объявить лимит, если он есть; промах = закончил, ниже идти нельзя; минимального шага увеличения нет (хост обязан объявить, если шаг ограничен)':
    'Super Series 2026 (Stage 1): no attempt limit, but the host must announce the limit if one exists; miss = finished, cannot go lower; no minimum increment step (the host must announce if the step is limited)',
  'Пальцы/ладони под грифом': 'Fingers/palms under the bar',
  'Пересгибание коленей (rebending knees)': 'Knee rebending (rebending knees)',
  'Захват не DOH / костяшки не вперёд': 'Grip not DOH / knuckles not forward',
  'Попытка на меньшем весе после промаха (Super Series: нельзя)':
    'Attempt with a lower weight after a miss (Super Series: not allowed)',
  'Единого абсолютного WR нет: AUSA 3"×4" leaderboard top M 142.5 / F 83; AUSA 2"×5" top M 140.6 / F 78 (классовые). Внутренний ориентир приложения 133 — не WR':
    'No single absolute WR: AUSA 3"×4" leaderboard top M 142.5 / F 83; AUSA 2"×5" top M 140.6 / F 78 (class-based). The app\'s internal reference of 133 is not a WR',
  '15" pin; на старте все 5 подушечек пальцев рабочей руки касаются плиты у основания Hub; хват «дверная ручка» запрещён; Hub ~параллельно земле':
    '15" pin; at the start all 5 fingertips of the working hand touch the plate at the base of the Hub; “doorknob” grip forbidden; Hub approximately parallel to the ground',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала, встать прямо и ждать down-сигнал; AUSA-hosted PDF: 1 минута, без лимита попыток (1с явно не прописана, фразы «fail = no further» нет)':
    'IronMind live (2026-12-19): 1 minute after the call, unlimited attempts per minute, 1 s control before the down signal, stand upright and wait for the down signal; AUSA-hosted PDF: 1 minute, no attempt limit (1 s is not explicitly stated, no “fail = no further” phrase)',
  '60с после вызова: без лимита попыток в минуту (лимита 4 попыток нет). Freestyle Hub (Super Series Stage 2, «Grip Genie/IronMind Hub (Freestyle) DL»): любая комбинация пальцев выше фланца / вокруг периметра (не внутрь круга), не все пальцы обязаны касаться на старте; pin 10–15", 1 минута, без лимита попыток':
    '60 s after the call: no limit on attempts per minute (no 4-attempt limit). Freestyle Hub (Super Series Stage 2, “Grip Genie/IronMind Hub (Freestyle) DL”): any finger combination above the flange / around the perimeter (not inside the circle), not all fingers must touch at the start; pin 10–15", 1 minute, no attempt limit',
  'Хват «дверной ручкой»': '“Doorknob” grip',
  'Не все 5 подушечек на базе Hub на старте (Traditional)':
    'Not all 5 fingertips on the Hub base at the start (Traditional)',
  'Касание тела': 'Touching the body',
  'Наклон Hub / не параллельно земле': 'Tilting the Hub / not parallel to the ground',
  'Нет стойки прямо / сброс до down-сигнала': 'Not standing upright / dropping before the down signal',
  'IronMind WR: M 44.80 / F 28.51; AUSA Traditional Hub leaderboard top: M 40.8 / F 23.0 (классовый лидерборд)':
    'IronMind WR: M 44.80 / F 28.51; AUSA Traditional Hub leaderboard top: M 40.8 / F 23.0 (class leaderboard)',
  'Хват по центру блока; 15" Olympic pin IronMind + карабин; блок ~параллельно земле; thumbless запрещён; вес включает Block + pin + карабин = 7.5 lb / 3.4 кг':
    'Grip centered on the block; 15" Olympic pin IronMind + carabiner; block approximately parallel to the ground; thumbless forbidden; weight includes Block + pin + carabiner = 7.5 lb / 3.4 kg',
  'IronMind live (2026-12-19): 1 минута после вызова; контроль 1с до down-сигнала; ждать down-сигнал; только обычный мел (жидкий запрещён). AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ/событие: 1 минута после вызова, без лимита попыток, thumbless запрещён, pin 15" IronMind, ~параллель, ждать down-сигнал, только мел (явного «1с» в PDF нет)':
    'IronMind live (2026-12-19): 1 minute after the call; 1 s control before the down signal; wait for the down signal; regular chalk only (liquid forbidden). AUSA-hosted Blockbuster Pinch Block PDF — a separate document/event: 1 minute after the call, no attempt limit, thumbless forbidden, 15" IronMind pin, approximately parallel, wait for the down signal, chalk only (no explicit “1 s” in the PDF)',
  '60с после вызова: неограниченное число попыток в эту минуту (без лимита попыток)':
    '60 s after the call: unlimited number of attempts within that minute (no attempt limit)',
  'Сброс/движение вниз до down-сигнала / нет 1с контроля (IronMind live)':
    'Drop/downward movement before the down signal / no 1 s control (IronMind live)',
  'Не по центру блока': 'Not centered on the block',
  'Блок не ~параллелен земле': 'Block not approximately parallel to the ground',
  'Кроме обычного мела — ничего (жидкий мел запрещён)': 'Nothing but regular chalk (liquid chalk forbidden)',
  'IronMind WR (live 2026-12-19): M 51.40 (Толонен 09.06.2018) / F 31.55 (Робертс 13.05.2017); AUSA IronMind Block leaderboard top M 46.49 / F 21.1 — классовый, ниже WR; AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ; обобщённый блок хаба 80/45 — не WR IronMind Block':
    "IronMind WR (live 2026-12-19): M 51.40 (Tolonen 09.06.2018) / F 31.55 (Roberts 13.05.2017); AUSA IronMind Block leaderboard top M 46.49 / F 21.1 — class-based, below the WR; AUSA-hosted Blockbuster Pinch Block PDF — a separate document; the hub's generic block 80/45 is not the IronMind Block WR",
  '10–15" pin; хват по центру, ~параллельно; thumbless запрещён, hook запрещён; свободная рука не касается тела/снаряда; касание невращающейся части = No lift; протяжка вверх по ноге = No lift':
    '10–15" pin; grip centered, approximately parallel; thumbless forbidden, hook forbidden; free hand does not touch the body/implement; touching the non-rotating part = No lift; dragging up the leg = No lift',
  '60с на завершение подъёма после вызова имени (Google Doc Raptor)':
    '60 s to complete the lift after the name call (Google Doc Raptor)',
  'Super Series Stage 1 (One Hand 1.75" Raptor DL): неограниченно попыток (хост может ограничить), промах = закончил / ниже идти нельзя, минимального шага нет; в самом Google Doc Raptor нет текста про LMS/unlimited/only-up':
    'Super Series Stage 1 (One Hand 1.75" Raptor DL): unlimited attempts (the host may limit), miss = finished / cannot go lower, no minimum step; the Google Doc Raptor itself has no text about LMS/unlimited/only-up',
  'Протяжка рукой/ручкой вверх по ноге = No lift': 'Pulling up the leg with the hand/handle = No lift',
  'Hook (замок)': 'Hook (locked grip)',
  'Свободная рука касается тела/снаряда': 'Free hand touches the body/implement',
  'AUSA 1.75" Raptor leaderboard: top M 127.5 / F 82.5 — классовый лидерборд, единого абсолютного WR нет':
    'AUSA 1.75" Raptor leaderboard: top M 127.5 / F 82.5 — class leaderboard, there is no single absolute WR',
  'Аутентичный Rogue Grandfather Clock или Grip Genie Hilt; pin ≤15"; thumbless запрещён; пальцы не под низ; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'Authentic Rogue Grandfather Clock or Grip Genie Hilt; pin ≤15"; thumbless forbidden; fingers not underneath; free hand does not touch the body; the weight may rotate — while rotating at lockout the down signal is not given',
  '1 минута после вызова имени; блоки под ноги разрешены; без видео-апелляции':
    '1 minute after the name call; blocks under the feet allowed; no video appeal',
  'В минуту после вызова — без лимита попыток; промах = попыток больше нет. Super Series Stage 1 (Rogue Grandfather Clock DL): промах = закончил / ниже нельзя; минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'Within the minute after the call — no attempt limit; miss = no more attempts. Super Series Stage 1 (Rogue Grandfather Clock DL): miss = finished / no going lower; no minimum increment step (the host must announce the limit if one exists)',
  'Пальцы под низ': 'Fingers underneath',
  'Свободная рука касается тела': 'Free hand touches the body',
  'Опора весом на ноги (случайное касание ноги/диска допустимо)':
    'Weight resting on the legs (accidental touch of leg/plate is allowed)',
  'Промах → ниже идти нельзя (Super Series)': 'Miss → cannot go lower (Super Series)',
  'Внутренний ориентир приложения, не WR; AUSA Rogue GFC leaderboard top: M 137.2 / F 100.2 (классовый лидерборд)':
    'In-app reference, not a WR; AUSA Rogue GFC leaderboard top: M 137.2 / F 100.2 (class leaderboard)',
  'Официальная SSE Anvil; Olympic loading pin ≤15" + карабин; thumbless запрещён; чрезмерно широкая сумо-стойка запрещена; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'Official SSE Anvil; Olympic loading pin ≤15" + carabiner; thumbless forbidden; excessively wide sumo stance forbidden; free hand does not touch the body; the weight may rotate — while rotating at lockout the down signal is not given',
  '60с после вызова: без лимита попыток в минуту; промах = попыток больше нет (лимита 4 попыток нет)':
    '60 s after the call: no limit on attempts per minute; miss = no more attempts (no 4-attempt limit)',
  'Чрезмерно широкая сумо-стойка': 'Excessively wide sumo stance',
  'Вращение на локауте — down-сигнала нет': 'Rotation at lockout — no down signal',
  'Внутренний ориентир приложения, не WR; SSE (Staniewicz) Anvil ≠ Rogue Anvil: AUSA Rogue Anvil leaderboard top M 117.9 / F 90.7; лидерборда SSE Anvil не найдено':
    'In-app reference, not a WR; SSE (Staniewicz) Anvil ≠ Rogue Anvil: AUSA Rogue Anvil leaderboard top M 117.9 / F 90.7; no SSE Anvil leaderboard found',
  'Аутентичная текущая ручка; 15" Olympic pin; хват по центру, ~параллельно; DOH; thumbless запрещён; контакт с телом запрещён, кроме случайного':
    'Authentic current handle; 15" Olympic pin; grip centered, approximately parallel; DOH; thumbless forbidden; body contact forbidden except accidental',
  '1 минута после вызова имени; попыток в минуту — без лимита; промах = попыток больше нет':
    '1 minute after the name call; attempts per minute — no limit; miss = no more attempts',
  '60с после вызова: без лимита попыток; промах = попыток больше нет (COUNTRY CRUSH RULES v2024; шага 2.5/5 кг нет)':
    '60 s after the call: no attempt limit; miss = no more attempts (COUNTRY CRUSH RULES v2024; no 2.5/5 kg step)',
  'Протяжка вверх по ноге = No lift': 'Dragging up the leg = No lift',
  'Контакт с телом (кроме случайного)': 'Body contact (except accidental)',
  'Разнохват / не DOH': 'Mixed grip / not DOH',
  'Внутренний ориентир приложения, не WR; AUSA 2" Country Crush leaderboard top: M 220.4 / F 132.5 (мастер; Carl Myerscough 220.0 в личной таблице) — «лучший известный ~198» устарел':
    'In-app reference, not a WR; AUSA 2" Country Crush leaderboard top: M 220.4 / F 132.5 (master; Carl Myerscough 220.0 in a personal table) — the “best known ~198” is outdated',
  'Genuine Blue Fat Gripz; гриф 20 кг или 45 lb; диаметр ≥27 мм; DOH костяшки вперёд; thumbless и hook запрещены; сумо разрешено':
    'Genuine Blue Fat Gripz; bar 20 kg or 45 lb; diameter ≥27 mm; DOH knuckles forward; thumbless and hook forbidden; sumo allowed',
  'Super Series Stage 2: официальное событие «Two Hand DOH Blue Fat Gripz DL»; «all for max weight in one minute» — 1 минута после вызова имени':
    'Super Series Stage 2: official event “Two Hand DOH Blue Fat Gripz DL”; “all for max weight in one minute” — 1 minute after the name call',
  'Super Series: без лимита попыток (хост может ограничить), промах = закончил / ниже нельзя, минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'Super Series: no attempt limit (the host may limit), miss = finished / cannot go lower, no minimum increment step (the host must announce the limit if one exists)',
  Лямки: 'Straps',
  'Не DOH / костяшки не вперёд': 'Not DOH / knuckles not forward',
  'Ориентира нет (лидерборда нет) — только кг (честно); официальное событие Super Series Stage 2, а не просто тренажёрный аксессуар':
    'No reference (no leaderboard) — kg only (honest); an official Super Series Stage 2 event, not just a gym accessory',
  'LMS (General Rules, 2026): открывающий вес обязателен; 60с после вызова имени, попыток внутри минуты без лимита; промах = попыток больше нет. Шаг 2.5/5 кг — эвристика приложения: правила шаг не фиксируют (Super Series: минимального увеличения нет, хост обязан объявить лимиты). 1с контроль до down-сигнала — правило живых страниц IronMind (RT/Axle/Hub/Block), не общее правило LMS-формата AUSA; RT: только мел.':
    'LMS (General Rules, 2026): the opening weight is mandatory; 60 s after the name call, unlimited attempts within the minute; miss = no more attempts. The 2.5/5 kg step is an app heuristic: the rules do not fix a step (Super Series: no minimum increment, the host must announce limits). 1 s control before the down signal is a rule of the IronMind live pages (RT/Axle/Hub/Block), not a general AUSA LMS format rule; RT: chalk only.',
  'WAF Anti-Doping — запрещённые субстанции (WAF ссылается на актуальный WADA Prohibited List)':
    'WAF Anti-Doping — prohibited substances (WAF refers to the current WADA Prohibited List)',
  'Harm reduction (нейтрально): препараты вне инструкции (off-label); не начинайте, не меняйте и не прекращайте приём без врача; проверяйте актуальный WADA Prohibited List и правила WAF/WADA (WAF Anti-Doping) перед стартом (приложение не проверяет статус вещества автоматически).':
    'Harm reduction (neutral): off-label drugs; do not start, change or stop use without a doctor; check the current WADA Prohibited List and WAF/WADA rules (WAF Anti-Doping) before starting (the app does not verify substance status automatically).',
  'ААС/ПЭД связаны с сердечно-сосудистыми рисками (гипертрофия миокарда, фиброз, аритмии, риск внезапной сердечной смерти; Baranov 2026, PMID 42881983). При одышке, боли в груди, перебоях — прекратить нагрузку и обратиться к врачу.':
    'AAS/PEDs are associated with cardiovascular risks (myocardial hypertrophy, fibrosis, arrhythmias, risk of sudden cardiac death; Baranov 2026, PMID 42881983). With shortness of breath, chest pain or palpitations — stop training and see a doctor.',
  'Фаза ПКТ (восстановление): тренировочный объём не повышаем; ориентир — самочувствие, сон, боль и рекомендации врача. Планировщик не назначает ПКТ-препараты и схемы.':
    "PCT phase (recovery): we do not increase training volume; the guide is how you feel, sleep, pain and your doctor's advice. The planner does not prescribe PCT drugs or protocols.",
  'Женский профиль и ПЭД: риск вирилизации и других побочных эффектов — обсудите с врачом; существующий модуль женской безопасности не даёт разрешения на препараты.':
    'Female profile and PEDs: risk of virilization and other side effects — discuss with a doctor; the existing female safety module does not authorize drugs.',
  'Возможное взаимодействие между веществами фарма-контекста (модуль pharma-interactions) — обсудите с врачом; это не фармацевтическая проверка и не назначение.':
    'A possible interaction between the substances in the pharma context (pharma-interactions module) — discuss with a doctor; this is not a pharmaceutical check or a prescription.',
  'Возраст до 18 лет: ПЭД-контекст недоступен; план строится без ПЭД-допущений. Обсудите с тренером/врачом.':
    'Under 18: PED context is unavailable; the plan is built without PED assumptions. Discuss with a coach/doctor.',
  'Оценка существующего модуля женской безопасности (female-aas-risk/bb-ped-adaptation); не медицинское заключение — обсудите с врачом.':
    'Assessment by the existing female safety module (female-aas-risk/bb-ped-adaptation); not a medical conclusion — discuss with a doctor.',
  'Женский профиль и ПЭД: модуль оценки недоступен — обсудите с врачом.':
    'Female profile and PEDs: the assessment module is unavailable — discuss with a doctor.',
  'Модуль женской безопасности недоступен; новых порогов не вводится.':
    'The female safety module is unavailable; no new thresholds are introduced.',
  'Доза «{0}» не число/отрицательная — не передана в PED-эвристику.':
    'Dose “{0}” is not a number/negative — not passed to the PED heuristic.',
  'Вещество не распознано в фарма-базе (pedDoses): {0} — PED-множитель отключён (×1.00); проверьте название/класс.':
    'Substance not recognized in the pharma database (pedDoses): {0} — PED multiplier disabled (×1.00); check the name/class.',
  'В pedDoses есть вещества вне PED-классов адаптации: {0} — PED-множитель отключён (×1.00).':
    'pedDoses contains substances outside the adaptation PED classes: {0} — PED multiplier disabled (×1.00).',
  'Возрастной гейт 18+: ПЭД-контекст не применяется, план без ПЭД-допущений; вещества не вводятся.':
    'Age gate 18+: PED context is not applied, the plan has no PED assumptions; substances are not entered.',
  'ПЭД-контекст: препараты не принимаются — план строится без ПЭД-допущений (множители ×1.00).':
    'PED context: no drugs are taken — the plan is built without PED assumptions (multipliers ×1.00).',
  'Контекст ПЭД не указан (отказ отвечать) — план построен без ПЭД-допущений; изменить ответ можно в профиле.':
    'PED context not specified (declined to answer) — the plan is built without PED assumptions; you can change the answer in the profile.',
  'Фаза ПКТ — восстановление после курса: PED-множители не применяются (×1.00), без «догоняющих» нагрузок; это тренировочная эвристика, не медицинская рекомендация.':
    'PCT phase — recovery after a course: PED multipliers are not applied (×1.00), no “catch-up” loads; this is a training heuristic, not medical advice.',
  'В контексте есть нераспознанные вещества — они не влияют на план и не дают множителей.':
    'The context contains unrecognized substances — they do not affect the plan and give no multipliers.',
  'Фаза off (вне курса): PED-множители не применяются (×1.00); план по общим правилам.':
    'off phase (off course): PED multipliers are not applied (×1.00); the plan follows general rules.',
  'Фаза ПЭД не указана или не распознана: PED-множители не применяются (×1.00); план по общим правилам.':
    'PED phase not specified or not recognized: PED multipliers are not applied (×1.00); the plan follows general rules.',
  'Вещество не распознано в фарма-базе: {0} — PED-множитель отключён (×1.00); проверьте название/класс.':
    'Substance not recognized in the pharma database: {0} — PED multiplier disabled (×1.00); check the name/class.',
  'В контексте отмечены нераспознанные вещества — PED-множитель отключён (×1.00); проверьте название/класс.':
    'Unrecognized substances are marked in the context — PED multiplier disabled (×1.00); check the name/class.',
  'Неизвестное вещество: множитель отключён (×1.00), класс по подстроке не угадывается; проверьте канон фарма-базы.':
    'Unknown substance: multiplier disabled (×1.00), class is not guessed from a substring; check the pharma database canon.',
  'В ПЭД-контексте нет распознанных веществ классов ААС/инсулин/MGF/IGF1/ГР — PED-множитель не применяется (×1.00).':
    'The PED context has no recognized substances of the AAS/insulin/MGF/IGF1/GH classes — the PED multiplier is not applied (×1.00).',
  'Вещества поддержки/ПКТ не дают PED-множителя; план по общим правилам.':
    'Support/PCT substances do not give a PED multiplier; the plan follows general rules.',
  'Нераспознанное/неподдерживаемое вещество в pedDoses отключает множитель (×1.00), как в текущей pedHonestyNote.':
    'An unrecognized/unsupported substance in pedDoses disables the multiplier (×1.00), as in the current pedHonestyNote.',
  'Числовые дозы PED не переданы из фарма-контекста — PED-множитель не рассчитывается (ARM не назначает дозы).':
    'Numeric PED doses were not passed from the pharma context — the PED multiplier is not calculated (ARM does not prescribe doses).',
  'Без переданной из фарма-модуля дозы множитель не выдумывается; план по общим правилам.':
    'Without a dose passed from the pharma module the multiplier is not invented; the plan follows general rules.',
  'ПЭД-контекст учтён как тренировочная эвристика (heuristic, не медицинская рекомендация): используются только существующие adaptForPEDs/капы ARM-билдера; ARM не рассчитывает и не назначает дозы.':
    'PED context is accounted for as a training heuristic (heuristic, not medical advice): only the existing adaptForPEDs/ARM builder caps are used; ARM does not calculate or prescribe doses.',
  'Потолки безопасности (травмы, боль, сухожилия, возврат к нагрузке, лимиты сессий, возраст) остаются жёсткими и не повышаются.':
    'Safety ceilings (injuries, pain, tendons, return to loading, session limits, age) remain hard and are not raised.',
  'Фаза on_course: PED-множители — существующая эвристика; травмы/боль/сухожильные лимиты не отменяются.':
    'on_course phase: PED multipliers are the existing heuristic; injury/pain/tendon limits are not waived.',
  'Фаза cruise/мост: PED-множители — существующая эвристика; объём не выше базовых капов.':
    'cruise/bridge phase: PED multipliers are the existing heuristic; volume does not exceed base caps.',
  'Фаза ТЗТ (trt): контекст учтён как эвристика; ТЗТ не отменяет медицинских ограничений и наблюдения врача.':
    'TRT phase (trt): the context is accounted for as a heuristic; TRT does not waive medical restrictions or doctor supervision.',
  'Сердечно-сосудистые риски отмечены предупреждением (Baranov 2026, PMID 42881983); индивидуальный риск не рассчитывается.':
    'Cardiovascular risks are flagged with a warning (Baranov 2026, PMID 42881983); individual risk is not calculated.',
  'Женская безопасность: использован существующий модуль оценки без новых порогов; обсудите с врачом.':
    'Female safety: the existing assessment module was used without new thresholds; discuss with a doctor.',
  'Возможное взаимодействие отмечено существующим модулем pharma-interactions; это не назначение и не фармацевтическая проверка.':
    'A possible interaction is flagged by the existing pharma-interactions module; this is not a prescription or a pharmaceutical check.',
  'Это информация и тренировочный контекст (эвристика), а не медицинская рекомендация: ARM-планировщик не назначает препараты и не рассчитывает дозировки; не начинайте, не меняйте и не прекращайте приём без врача; ААС и другие ПЭД — вне инструкции (off-label) и связаны с рисками, включая сердечно-сосудистые (Baranov 2026, PMID 42881983); проверяйте актуальный WADA Prohibited List и правила WAF/WADA (WAF Anti-Doping) перед стартом (harm reduction, off-label).':
    'This is information and training context (a heuristic), not medical advice: the ARM planner does not prescribe drugs or calculate dosages; do not start, change or stop use without a doctor; AAS and other PEDs are off-label and associated with risks, including cardiovascular ones (Baranov 2026, PMID 42881983); check the current WADA Prohibited List and WAF/WADA rules (WAF Anti-Doping) before starting (harm reduction, off-label).',
  'Возраст до 18 лет: ПЭД-контекст недоступен; обсудите со специалистом. {0}':
    'Under 18: PED context is unavailable; discuss with a specialist. {0}',
  'Есть нераспознанные/неподдерживаемые вещества — PED-множители не применяются (×1.00); проверьте название и класс в фарма-базе.':
    'There are unrecognized/unsupported substances — PED multipliers are not applied (×1.00); check the name and class in the pharma database.',
  'ПЭД-контекст не передан — план без ПЭД-допущений.': 'PED context not passed — plan without PED assumptions.',
  'Возраст до 18 лет — ПЭД-контекст недоступен; план без ПЭД-допущений.':
    'Under 18 — PED context unavailable; plan without PED assumptions.',
  'ПЭД-контекст: препараты не принимаются — план без ПЭД-допущений.':
    'PED context: no drugs are taken — plan without PED assumptions.',
  'ПЭД-контекст не указан (отказ отвечать) — план без ПЭД-допущений; изменить ответ можно в профиле.':
    'PED context not specified (declined to answer) — plan without PED assumptions; you can change the answer in the profile.',
  'вне курса': 'off course',
  курс: 'on course',
  'круиз/мост': 'cruise/bridge',
  ТЗТ: 'TRT',
  'ПКТ (восстановление)': 'PCT (recovery)',
  'не указана': 'not specified',
  'возраст 18+': 'age 18+',
  'неизвестное вещество': 'unknown substance',
  'восстановление ПКТ': 'PCT recovery',
  'кардио-риск': 'cardio risk',
  'женский риск': 'female risk',
  взаимодействия: 'interactions',
  '; флаги: {0}': '; flags: {0}',
  'ПЭД-контекст: фаза {0}; веществ: {1} (распознано {2}){3}.':
    'PED context: phase {0}; substances: {1} (recognized {2}){3}.',
  'Слабое звено: большой палец (pinch)': 'Weak link: thumb (pinch)',
  'Слабое звено: сгибатели пальцев (support)': 'Weak link: finger flexors (support)',
  'Слабое звено: разгибатели запястья': 'Weak link: wrist extensors',
  'Слабое звено: выносливость удержания': 'Weak link: hold endurance',
  'Слабое звено: дробление (crush)': 'Weak link: crush',
  'Слабое звено: техника (фолы правил)': 'Weak link: technique (rule fouls)',
  'Слабое звено: асимметрия рук': 'Weak link: hand asymmetry',
  'Стоп: боль — сначала к врачу, не грузить': 'Stop: pain — see a doctor first, do not load',
  'большой палец': 'thumb',
  'сгибатели пальцев': 'finger flexors',
  'разгибатели запястья': 'wrist extensors',
  'выносливость удержания': 'hold endurance',
  дробление: 'crush',
  техника: 'technique',
  'асимметрия рук': 'hand asymmetry',
  'боль (стоп)': 'pain (stop)',
  мобильность: 'mobility',
  сила: 'strength',
  выносливость: 'endurance',
  щадящая: 'gentle',
  'Хват не чиним через нагрузку при боли': 'We do not fix grip through loading when in pain',
  'Проверь: локоть (эпикондилит), запястье, большой палец': 'Check: elbow (epicondylitis), wrist, thumb',
  'Вернись к диагностике без боли': 'Return to diagnostics without pain',
  'Скрининг, не диагноз. Боль ≥4 или отёк/онемение — к врачу.':
    'Screening, not a diagnosis. Pain ≥4 or swelling/numbness — see a doctor.',
  'Убрать фол: {0}': 'Fix the foul: {0}',
  'Замер с фолами — тренировочный, не зачётный (IronMind/AUSA).':
    'A measurement with fouls is a training one, not a scored one (IronMind/AUSA).',
  'Слабая рука первой в неделе, +1 подход слабой': 'Weak hand first in the week, +1 set for the weak hand',
  'Симметрия — тот же снаряд, та же рука-позиция': 'Symmetry — same implement, same hand position',
  'Межручная разница {0}% — выше фона 5–10%, слабая рука лимитирует.':
    'Between-hand difference {0}% — above the 5–10% background, the weak hand is limiting.',
  'Раскрытие большого: мягкий мяч 2×20, без боли': 'Thumb opening: soft ball 2×20, pain-free',
  'Щипок широким хватом — только после свободного сведения': 'Wide-grip pinch — only after pain-free adduction',
  'Жёсткий большой палец режет pinch раньше силы (NSCA).': 'A stiff thumb cuts pinch before strength does (NSCA).',
  'Нейтраль запястья: экстензия с резинкой 2×15': 'Neutral wrist: band extension 2×15',
  'Кистевой роллер лёгкий, без провала в сгиб': 'Wrist roller light, without collapsing into flexion',
  'Позиция запястья меняет длину FDP/FDS (SBS 2024).': 'Wrist position changes FDP/FDS length (SBS 2024).',
  'Разгибатели: резинка 3×15–25 + роллер': 'Extensors: band 3×15–25 + roller',
  'На каждый сет сгибателей — сет экстензии (баланс 4:2)': 'For every flexor set — an extension set (4:2 balance)',
  'Слабые ECRL/ECRB/ECU → включается EDC и открывает пальцы (SBS 2024).':
    'Weak ECRL/ECRB/ECU → EDC turns on and opens the fingers (SBS 2024).',
  'Plate pinch 3×20–30с, 2–3×/нед, шаг +2.5–5%': 'Plate pinch 3×20–30 s, 2–3×/wk, step +2.5–5%',
  'Hub-подъёмы лёгкие 3×5 — аддуктор большого': 'Light Hub lifts 3×5 — thumb adductor',
  'Pinch-hold {0}с < {1}с — пиковая сила большого (ожидание +15–30% за 8–12 нед).':
    'Pinch-hold {0}s < {1}s — peak thumb strength (expect +15–30% over 8–12 wk).',
  'Farmer 3×20–40м + вис 3×30–45с': 'Farmer 3×20–40 m + hang 3×30–45 s',
  'Толстый гриф после тяг, не до (NSCA)': 'Thick bar after pulls, not before (NSCA)',
  'Farmer-hold {0}с < {1}с — support выносливость, не пик.': 'Farmer-hold {0}s < {1}s — support endurance, not peak.',
  'Pinch-серии 3×30с + flips лёгкие': 'Pinch sets 3×30 s + light flips',
  'Шаг объёма +5–10%/нед, сухожилия 8–12 нед': 'Volume step +5–10%/wk, tendons 8–12 wk',
  'Pinch-hold {0}с — середина: держит, но плывёт.': 'Pinch-hold {0}s — mid-range: holds, but drifts.',
  'CoC: разминка 10–12 → рабочий 5–7 до отказа 1–3 сета → негативы':
    'CoC: warm-up 10–12 → working 5–7 to failure 1–3 sets → negatives',
  'Не закрыл — пик crush (нужен уровень CoC для уверенности).':
    'Did not close — crush peak (a CoC level is needed for confidence).',
  'Макс-щипок: блок 5×3 тяж + холд 10с': 'Max pinch: block 5×3 heavy + 10 s hold',
  'Макс-support: RT/axle 5×3 + DOH-тяги без лямок до 85%':
    'Max support: RT/axle 5×3 + DOH pulls without straps up to 85%',
  'Срыв внизу — пик силы (нужна тест-батарея для уверенности).':
    'Slip at the bottom — strength peak (a test battery is needed for confidence).',
  'Silver-hold на время + work-подходы CoC': 'Timed Silver-hold + CoC work sets',
  'Срыв в удержании эспандера — crush-выносливость.': 'Slip while holding the gripper — crush endurance.',
  'Холды 30–60с + carries 20–50м': 'Holds 30–60 s + carries 20–50 m',
  'Отдых 90–120с между хватовыми сетами': 'Rest 90–120 s between grip sets',
  'Срыв в удержании — выносливость (подтверди farmer/pinch-hold).':
    'Slip during a hold — endurance (confirm with farmer/pinch-hold).',
  'Локаут: стойка прямо, 1 с контроль до down-сигнала': 'Lockout: stand upright, 1 s control before the down signal',
  'Локаут: стойка прямо, ждать down-сигнал (без счёта 1 с)':
    'Lockout: stand upright, wait for the down signal (no 1 s count)',
  'Hip hinge: таз дожимает, хват не тянет один': 'Hip hinge: the hips drive through, the grip does not pull alone',
  'Падает на стойке — связка хват + hinge (проверь hipHingePoor).':
    'Fails at the standing position — grip + hinge link (check hipHingePoor).',
  'Один фол — чинится кью за сессию.': 'One foul — fixed by a cue within a session.',
  'Данных мало: вбей точку срыва + 1 холд-тест': 'Not enough data: enter the slip point + 1 hold test',
  'Делод хвату 50% на неделю при застое': 'Grip deload 50% for a week on stagnation',
  'Без точки срыва и тестов — только общий support-объём.':
    'Without a slip point and tests — general support volume only.',
  'Стоп-нагрузка и к врачу': 'Stop loading and see a doctor',
  'Ночная боль': 'Night pain',
  'Резкая боль': 'Sharp pain',
  Онемение: 'Numbness',
  'Слабость в кисти': 'Hand weakness',
  Отёк: 'Swelling',
  'Блокировка / щелчки': 'Locking / clicking',
  Лихорадка: 'Fever',
  '46 соревнующихся (armwrestling): локоть 54.3%, плечо 23.9%, кисть 13.0%; hook–локоть OR 2.5 (95% CI 1.1–5.8), exploratory, опрос без клинической верификации — не диагноз.':
    '46 competitors (armwrestling): elbow 54.3%, shoulder 23.9%, hand 13.0%; hook–elbow OR 2.5 (95% CI 1.1–5.8), exploratory, survey without clinical verification — not a diagnosis.',
  '74 травмы vs 74 контроля; защитная зона/ось — видеоанализ, Level 4 (наблюдательное, не причинность).':
    '74 injuries vs 74 controls; protective zone/axis — video analysis, Level 4 (observational, not causation).',
  'Правило ≤5/10 во время и <5 на следующее утро; ночная/резкая боль — стоп-нагрузка (как в arm-pain-monitor).':
    'Rule ≤5/10 during and <5 the next morning; night/sharp pain — stop loading (as in arm-pain-monitor).',
  'Практика/эвристика проекта (не РКИ)': 'Project practice/heuristic (not an RCT)',
  'Порог «2 недели ≥4/10» — практика/эвристика проекта, не РКИ.':
    'The “2 weeks ≥4/10” threshold is project practice/heuristic, not an RCT.',
  'Это не диагноз и не лечение: при стойкой боли 2–3 недели или красных флагах остановите нагрузку и обратитесь к врачу.':
    'This is not a diagnosis and not treatment: with persistent pain for 2–3 weeks or red flags, stop loading and see a doctor.',
  'Melkonyan 2026 (PMID 42741895): наблюдение, hook и боль локтя OR 2.5 (95% CI 1.1–5.8), exploratory — не диагноз и не причинность.':
    'Melkonyan 2026 (PMID 42741895): observational, hook and elbow pain OR 2.5 (95% CI 1.1–5.8), exploratory — not a diagnosis and not causation.',
  'Öğümsöğütlü 2026 (PMID 42204597): 74 травмы vs 74 контроля, защитная зона/ось — видеоанализ, Level 4.':
    'Öğümsöğütlü 2026 (PMID 42204597): 74 injuries vs 74 controls, protective zone/axis — video analysis, Level 4.',
  'Красные флаги в последних чек-инах: {0} — стоп-нагрузка и к врачу; это не диагноз.':
    'Red flags in recent check-ins: {0} — stop loading and see a doctor; this is not a diagnosis.',
  'ночная/резкая боль': 'night/sharp pain',
  '24/48ч мониторинг (Silbernagel, PMC9528703): стоп-нагрузка — {0}; к врачу, это не диагноз.':
    '24/48h monitoring (Silbernagel, PMC9528703): stop loading — {0}; see a doctor, this is not a diagnosis.',
  'Боль в сессии {0}/10 ≥7 — красный флаг, стоп-нагрузка и к врачу; это не диагноз.':
    'In-session pain {0}/10 ≥7 — red flag, stop loading and see a doctor; this is not a diagnosis.',
  'Боль локтя ≥4/10 две разные недели (среднее за 2 недели: {0}/10) — сигнал разгрузки.':
    'Elbow pain ≥4/10 in two different weeks (2-week average: {0}/10) — unloading signal.',
  '24/48ч мониторинг (Silbernagel, PMC9528703): вердикт «разгрузка» — снизить объём; это не диагноз.':
    '24/48h monitoring (Silbernagel, PMC9528703): verdict “unload” — reduce volume; this is not a diagnosis.',
  'Одна неделя с болью локтя ≥4/10{0} — для сигнала разгрузки нужна вторая неделя.':
    'One week with elbow pain ≥4/10{0} — a second week is needed for the unloading signal.',
  '24/48ч мониторинг (Silbernagel, PMC9528703): «осторожно» — удержать нагрузку и перепроверить; это не диагноз.':
    '24/48h monitoring (Silbernagel, PMC9528703): “caution” — hold the load and re-check; this is not a diagnosis.',
  'Боль в сессии {0}/10 — зона наблюдения (красный флаг ≥7); это не диагноз.':
    'In-session pain {0}/10 — watch zone (red flag ≥7); this is not a diagnosis.',
  'Боль локтя ниже порога разгрузки (среднее за 2 недели: {0}/10) — сигнала нет; это не диагноз.':
    'Elbow pain below the unloading threshold (2-week average: {0}/10) — no signal; this is not a diagnosis.',
  'Данных боли недостаточно — правило разгрузки не применено; это не диагноз.':
    'Not enough pain data — the unloading rule was not applied; this is not a diagnosis.',
  'Стоп, к врачу': 'Stop, see a doctor',
  'Стоп-нагрузка: уберите провоцирующее движение и обратитесь к врачу; это не диагноз.':
    'Stop loading: remove the provoking movement and see a doctor; this is not a diagnosis.',
  'Понятно, к врачу': 'Understood, see a doctor',
  'Боль локтя: сигнал разгрузки': 'Elbow pain: unloading signal',
  'Сигнал разгрузки: снизьте объём на 1 сет или замените упражнение; это не диагноз.':
    'Unloading signal: reduce volume by 1 set or replace the exercise; this is not a diagnosis.',
  'Снизить объём (−1 сет)': 'Reduce volume (−1 set)',
  'Заменить упражнение': 'Replace the exercise',
  Отклонить: 'Dismiss',
  'Боль локтя: наблюдение': 'Elbow pain: watch',
  'Пока наблюдение, а не сигнал разгрузки: не повышайте нагрузку и следите за болью; это не диагноз.':
    'For now it is watch, not an unloading signal: do not increase the load and monitor pain; this is not a diagnosis.',
  'Боль локтя: сигнала нет': 'Elbow pain: no signal',
  'Правило разгрузки по боли локтя не сработало — данных мало или боль ниже порога; это не диагноз.':
    'The elbow-pain unloading rule did not trigger — not enough data or pain below the threshold; this is not a diagnosis.',
  Отклонено: 'Dismissed',
  'Реакция на Ready-Go': 'Reaction to Ready-Go',
  '3 старта': '3 starts',
  'Старт по команде, без фальстарта. Партнёр даёт Ready…Go с паузой 1-3с.':
    'Start on command, no false start. A partner gives Ready…Go with a 1-3 s pause.',
  'Рефери-хват (set grip)': 'Referee grip (set grip)',
  '5 удержаний × 5с': '5 holds × 5 s',
  'Ладонь закрыта, большой виден, запястье прямо. Держать set-позицию.':
    'Hand closed, thumb visible, wrist straight. Hold the set position.',
  'Старт в ремне': 'Start in the strap',
  '4×10с изометрия': '4×10 s isometric',
  'Ремень туго, вектор к себе-вбок как в борьбе. Не рвать — давить.':
    'Strap tight, vector toward yourself and sideways like in a bout. Do not yank — press.',
  'Стоп по фолу (замирание)': 'Stop on foul (freeze)',
  '3× замирание': '3× freeze',
  'По свистку — мгновенная остановка. Локоть не отрывать, плечо не ронять.':
    'On the whistle — instant stop. Do not lift the elbow, do not drop the shoulder.',
  'Старт в ремне (изометрия)': 'Start in the strap (isometric)',
  'Боковое ремнём на столе': 'Side pressure with strap on the table',
  'Пронация high-torque ремнём': 'High-torque strap pronation',
  'Ремень: вектор как в борьбе, containment, без рывка. Humerus-guard действует.':
    'Strap: vector as in a bout, containment, no yank. Humerus guard applies.',
  'Нет замера реакции — проведите 5 стартов по команде.': 'No reaction measurement — run 5 starts on command.',
  'Фальстарты: {0} — отрабатывать замирание (foul_freeze).': 'False starts: {0} — drill the freeze (foul_freeze).',
  'Реакция {0}мс — готов к старту.': 'Reaction {0}ms — ready to start.',
  'Реакция {0}мс >350мс — добавить reaction_go 2×/нед.': 'Reaction {0}ms >350ms — add reaction_go 2×/wk.',
  'Отрыв локтя': 'Elbow lift',
  'Локоть оторвался от подушки во время борьбы.': 'The elbow lifted off the pad during the bout.',
  'Давление через подушку, локоть — якорь. Изометрия у стола.':
    'Pressure through the pad, elbow as an anchor. Isometrics at the table.',
  Фальстарт: 'False start',
  'Движение до команды Go.': 'Movement before the Go command.',
  'Старт только по Go, пауза Ready…Go 1-3с на тренировках.': 'Start only on Go, Ready…Go pause 1-3 s in training.',
  'Провал плеча': 'Shoulder drop',
  'Плечо/корпус ушли ниже допустимого уровня, потеря позиции.':
    'Shoulder/torso dropped below the allowed level, loss of position.',
  'Кор-якорь + широчайшие, грудь раскрыта, тяга на себя.': 'Core anchor + lats, chest open, pull toward yourself.',
  'Срыв хвата': 'Grip slip',
  'Ладони разошлись — судейский хват, при повторе — ремень.': 'Hands slipped apart — referee grip, on repeat — strap.',
  'Containment пальцев + cup, ремень-сессии заранее.': 'Finger containment + cup, strap sessions planned ahead.',
  'Отказ от ремня': 'Refusal to strap',
  'Отказ вязаться после назначения ремня.': 'Refusing to strap after a strap has been called.',
  'Ремень — штатный сценарий: 1 strap-сессия в неделю.': 'The strap is a standard scenario: 1 strap session per week.',
  'Неспортивное поведение': 'Unsportsmanlike conduct',
  'Споры, затяжки, опасные действия по решению рефери.':
    "Arguments, stalling, dangerous actions per the referee's decision.",
  'Дисциплина процедуры: set → Ready → Go → Stop.': 'Procedure discipline: set → Ready → Go → Stop.',
  'Set grip: ладони закрыты, большие видны, запястья прямые.':
    'Set grip: hands closed, thumbs visible, wrists straight.',
  'Ready… (пауза) …Go — старт только по Go.': 'Ready… (pause) …Go — start only on Go.',
  'Срыв хвата → судейский хват; повторный срыв → ремень.': 'Grip slip → referee grip; repeated slip → strap.',
  'Stop — мгновенное замирание, локоть на подушке.': 'Stop — instant freeze, elbow on the pad.',
  'Два фола ({0}) — поражение в матче.': 'Two fouls ({0}) — loss in the match.',
  Новичок: 'Beginner',
  Средний: 'Intermediate',
  Продвинутый: 'Advanced',
  'На курсе': 'Enhanced',
  сбалансировано: 'balanced',
  хук: 'hook',
  топролл: 'toproll',
  пресс: 'press',
  поддержка: 'support',
  щипок: 'pinch',
  хаб: 'hub',
  '{0} ×{1}/нед': '{0} ×{1}/wk',
  'Частота: {0}': 'Frequency: {0}',
  'Ёмкость дня: {0} > вашей {1} (уровень {2}) — сессия может выйти давной, стимул размоется':
    'Day capacity: {0} > your {1} (level {2}) — the session may get crowded, the stimulus gets diluted',
  'Ёмкость дня: {0} ≤ вашей {1} (уровень {2}) — нагрузка распределится':
    'Day capacity: {0} ≤ your {1} (level {2}) — the load will be distributed',
  тренировка: 'workout',
  'уровень {0} подходит': 'level {0} fits',
  'уровень {0} вне {1}': 'level {0} outside {1}',
  'дней {0} ~ {1}': 'days {0} ~ {1}',
  'дней {0} близко к {1}': 'days {0} close to {1}',
  'дней {0} далеко от {1}': 'days {0} far from {1}',
  'дней {0} сильно мимо {1}': 'days {0} far off {1}',
  'день несёт {0} — при уровне {1} ёмкость ~{2}: сессия слишком плотная (расплывчатый стимул)':
    'the day carries {0} — at level {1} capacity is ~{2}: the session is too dense (diffuse stimulus)',
  'день несёт {0} при ёмкости ~{1} — плотновато для {2}': 'the day carries {0} at capacity ~{1} — a bit dense for {2}',
  'день {0} — с запасом для доборов': 'day {0} — with headroom for additions',
  'день {0} ~ ёмкость {1} ({2})': 'day {0} ~ capacity {1} ({2})',
  'тяж-дни для силы': 'heavy days for strength',
  'хват-сплит для армлифтинга': 'grip split for armlifting',
  'хват-сплит при армрестлинге': 'grip split for armwrestling',
  'армлифтинг-сплит для армлифтинга': 'armlifting split for armlifting',
  'армлифтинг-сплит при армрестлинге': 'armlifting split for armwrestling',
  'пик-сплит под цель «Пик к старту»': 'peak split for the “Meet peaking” goal',
  'объём для массы': 'volume for mass',
  памп: 'pump',
  'памп для выносливости': 'pump for endurance',
  'хук → молот/супинация есть': 'hook → hammer/supination present',
  'топролл → пронация/хват есть': 'toproll → pronation/grip present',
  'пресс → боковое есть': 'press → side pressure present',
  'акцент сплита {0} ≠ техника {1}': 'split emphasis {0} ≠ technique {1}',
  'grip-сплит не для армрестлинга': 'grip split is not for armwrestling',
  'армлифтинг/гибрид-сплит не для чистого армрестлинга': 'armlifting/hybrid split is not for pure armwrestling',
  'стол-сплит не для армлифтинга': 'table split is not for armlifting',
  'гибрид-сплит': 'hybrid split',
  'акцент хвата: {0}': 'grip emphasis: {0}',
  'стабилизаторы плеча в сплице — баланс ротаторов (ER:IR)':
    'shoulder stabilizers in the split — rotator balance (ER:IR)',
  'слабое место «{0}» часто в сплите': 'weak point “{0}” is frequent in the split',
  'донор «{0}» часто встречается — штраф': 'donor “{0}” appears often — penalty',
  'нет стола, но сплит требует стол': 'no table, but the split requires a table',
  'нет хвата-оборудования': 'no grip equipment',
  'травма «{0}» — сплит нагружает': 'injury “{0}” — the split loads it',
  'травма бокового давления + side-сплит': 'side-pressure injury + side split',
  'специализация → 2× недостаточно': 'specialization → 2× is not enough',
  'Женские категории 60+/70+ в правилах WAF 2026 не выделены (указаны только мужские) — показана открытая; уточните у организаторов':
    "Women's 60+/70+ categories are not specified in the WAF 2026 rules (only men's listed) — Open shown; ask the organizers",
  'Женские PIDH/CPD в правилах WAF 2026 не выделены (указаны только мужские) — показана открытая; уточните у организаторов':
    "Women's PIDH/CPD are not specified in the WAF 2026 rules (only men's listed) — Open shown; ask the organizers",
  'Junior 23 {0}: отдельная сетка в правилах WAF 2026 не указана — показана взрослая сетка; уточните у организаторов':
    'Junior 23 {0}: no separate bracket is specified in the WAF 2026 rules — the adult bracket is shown; ask the organizers',
  'Para-атлет: только Para-классы, в able-bodied нельзя.':
    'Para athlete: Para classes only, not allowed in able-bodied.',
  'Sub-Junior 15: только свой зачёт, другие классы недоступны.':
    'Sub-Junior 15: own class only, other classes unavailable.',
  'Junior 18: Youth 23 недоступен, Seniors — можно.': 'Junior 18: Youth 23 unavailable, Seniors allowed.',
  'Youth 23: можно в Seniors.': 'Youth 23: allowed in Seniors.',
  'Masters/Grand Masters/Senior Grand Masters/Super Senior Grand Masters: только свой возрастной зачёт или Seniors.':
    'Masters/Grand Masters/Senior Grand Masters/Super Senior Grand Masters: own age class only or Seniors.',
  'Вес {0} кг вне допустимого диапазона 25–250 кг — категория рассчитана для {1} кг; укажите фактический вес.':
    'Weight {0} kg is outside the allowed 25–250 kg range — the category was calculated for {1} kg; enter the actual weight.',
  'Ремень не ожидается — хват-упор на containment.': 'No strap expected — grip focus on containment.',
  'Судейский ремень при срыве хвата — добавить strap-сессии (эпик D).':
    'Referee strap on grip slip — add strap sessions (epic D).',
  'Взвешивание в открытой категории{0}, без потолка.': 'Weigh-in in the Open category{0}, no ceiling.',
  'Вес до {0} кг, запас {1} кг.{2}': 'Weight up to {0} kg, margin {1} kg.{2}',
  'Перевес {0} кг до целой категории (план H).': 'Overweight {0} kg to the whole category (plan H).',
  '⚠ WAF Sub-Junior — 14–15 лет: до 14 лет зачётной категории нет (тренировка/локальные старры).':
    '⚠ WAF Sub-Junior — 14–15 years: under 14 there is no competitive category (training/local starts).',
  'Протокол не подтверждён источником.': 'Protocol is not confirmed by a source.',
  'Все указанные веса должны быть положительными конечными числами.':
    'All specified weights must be positive finite numbers.',
  'Стратегии без лимита попыток нужны положительные веса или стартовый вес с целью либо числом попыток.':
    'Unlimited-attempt strategies need positive weights or an opening weight with a goal or attempt count.',
  'Стратегии медли нужны положительные веса или стартовый вес с целью либо числом попыток.':
    'Medley strategies need positive weights or an opening weight with a goal or attempt count.',
  'Порядок весов в этом примере события не задан.': 'The weight order in this event example is not set.',
  'Стратегия «1 попытка за 60 с» принимает ровно один вес.':
    'The “1 attempt in 60 s” strategy accepts exactly one weight.',
  'Для стратегии «1 попытка за 60 с» нужен один положительный вес (опенер или цель).':
    'The “1 attempt in 60 s” strategy needs one positive weight (opener or goal).',
  'Стратегии трёх попыток нужны три возрастающих положительных веса.':
    'Three-attempt strategies need three increasing positive weights.',
  'Стратегия трёх попыток должна содержать ровно три строго возрастающих веса.':
    'A three-attempt strategy must contain exactly three strictly increasing weights.',
  'Список попыток должен быть конечным.': 'The attempt list must be finite.',
  'Протокол допускает не более {0} {1}.': 'The protocol allows at most {0} {1}.',
  'Попытка {0}: некорректный вес.': 'Attempt {0}: invalid weight.',
  'Попытка {0}: превышен лимит {1} с или некорректная длительность.':
    'Attempt {0}: exceeds the {1} s limit or invalid duration.',
  'Попытка {0}: вес не увеличивается.': 'Attempt {0}: weight does not increase.',
  'Последствие промаха в этом примере события не задано; результат не выводит выбывание.':
    'The consequence of a miss in this event example is not set; the result does not infer elimination.',
  'Текст протокола пуст.': 'The protocol text is empty.',
  'Строка пропущена (не распознаны вес/результат): «{0}».': 'Line skipped (weight/result not recognized): “{0}”.',
  'Строка пропущена (не найдены вес/результат): «{0}».': 'Line skipped (weight/result not found): “{0}”.',
  'Не удалось выделить ни одной попытки из протокола.': 'Could not extract a single attempt from the protocol.',
  'Снаряд не распознан — выберите его вручную перед импортом.':
    'Implement not recognized — select it manually before import.',
  'JSON-протокол распознан; проверьте дату/снаряд/попытки.':
    'JSON protocol recognized; check the date/implement/attempts.',
  'Использован прямой CSV-разбор.': 'Direct CSV parsing was used.',
  'Протокол распознан как черновик — проверьте попытки перед сохранением.':
    'Protocol recognized as a draft — check the attempts before saving.',
  'Нет валидных попыток для сохранения.': 'No valid attempts to save.',
  'Не указан снаряд.': 'Implement not specified.',
  'Журнал не обновлён (Storage/согласие).': 'Log not updated (Storage/consent).',
  'Сохранено частично (сбой Storage).': 'Saved partially (Storage failure).',
  'Текст получен через OCR/PDF — обязательно сверьте цифры с оригиналом.':
    'Text obtained via OCR/PDF — be sure to verify the numbers against the original.',
  текст: 'text',
  'Источник: {0}; снаряд: {1}; дата: {2}.': 'Source: {0}; implement: {1}; date: {2}.',
  'Попытки: {0}.': 'Attempts: {0}.',
  'Лучший результат: {0} кг; сумма: {1} кг{2}.': 'Best result: {0} kg; total: {1} kg{2}.',
  левая: 'left',
  правая: 'right',
  'Асимметрия {0}% — в допуске <7% (Bezkorovainyi квалиф)': 'Asymmetry {0}% — within <7% (Bezkorovainyi qualifier)',
  'Асимметрия {0}% ≥7% — добавить слабую сторону 1×/нед, слабая {1} (сильнее {2})':
    'Asymmetry {0}% ≥7% — add the weak side 1×/week, weak {1} (stronger {2})',
  'Асимметрия {0}% ≥12% — CRITICAL (элита 12.47%), приоритет слабой 2×/нед, снизить нагрузку сильной':
    'Asymmetry {0}% ≥12% — CRITICAL (elite 12.47%), prioritize the weak side 2×/week, reduce load on the strong side',
  'Сбалансировано — проверять F100/F500': 'Balanced — check F100/F500',
  '⚠ F100 — оценка по «сила+время», не отсечка прибора': '⚠ F100 — an estimate from “force+time”, not a device cutoff',
  'Взрывной (F100 ≥38%) — тактика быстрый старт, топролл/рывок, F100 трен (Coletta 100-200мс)':
    'Explosive (F100 ≥38%) — fast-start tactic, toproll/burst, F100 training (Coletta 100-200ms)',
  'Силовой выносливый (медленная сила высокая) — суперматч, press/side, статика 1-3мин 40-60%':
    'Strength-endurance (high slow strength) — supermatch, press/side, 1-3min isometric 40-60%',
  'Быстрый (F500 высокий, F500/t500 ≥70) — темповая, hook с удержанием, 5-10с стресс 100-125%':
    'Fast (high F500, F500/t500 ≥70) — tempo, hook with hold, 5-10s stress 100-125%',
  'Table-IQ: фолы {0}/схватку — чинится процедурой (contest-sim/foul_freeze), лифт не добавлен; side уже ×0.8.':
    'Table-IQ: fouls {0}/bout — fixed by procedure (contest-sim/foul_freeze), no lift added; side is already ×0.8.',
  'Table-IQ: все недели делод — containment пропущен.': 'Table-IQ: all weeks are deload — containment skipped.',
  'Table-IQ: containment нет в каталоге — пропуск.': 'Table-IQ: containment is not in the catalog — skipped.',
  'Table-IQ: containment уже в неделе — дубль пропущен.':
    'Table-IQ: containment is already in the week — duplicate skipped.',
  'Table-IQ: сессии переполнены (8) — containment пропущен.': 'Table-IQ: sessions are full (8) — containment skipped.',
  'Table-IQ: risers {0} + 3 превысит MRV {1} — пропуск.': 'Table-IQ: risers {0} + 3 would exceed MRV {1} — skipped.',
  'Table-IQ: tendon {0} + 3 превысит hard-cap 26 — пропуск.':
    'Table-IQ: tendon {0} + 3 would exceed the hard cap 26 — skipped.',
  'Table-IQ: срывы {0}% — containment пальцев, не распахивать.':
    'Table-IQ: slips {0}% — finger containment, do not open up.',
  'Table-IQ: containment 3×15-20 в {0} (нед {1}) — срывы {2}%.':
    'Table-IQ: containment 3×15-20 in {0} (week {1}) — slips {2}%.',
  'Нет данных L/R — поровну. Введите силу обеих рук.': 'No L/R data — equal split. Enter both hands strength.',
  'Асимметрия {0}% ≥12% — слабая ({1}) +25%, сильная maintenance.':
    'Asymmetry {0}% ≥12% — weak ({1}) +25%, strong maintenance.',
  'Асимметрия {0}% — слабая ({1}) +15%.': 'Asymmetry {0}% — weak ({1}) +15%.',
  'Симметрия {0}% — норма: слабая база ({1}), сильная −15% технический акцент.':
    'Symmetry {0}% — normal: weak baseline ({1}), strong −15% technical emphasis.',
  'Общий MRV {0}: объём урезан с {1} до {2} сетов.': 'Total MRV {0}: volume cut from {1} to {2} sets.',
  'Общий MRV {0} меньше минимума 2+2 — план превышает MRV.':
    'Total MRV {0} is below the 2+2 minimum — the plan exceeds MRV.',
  'Асимметрия ↓ {0}% за {1} зам. — выравнивается': 'Asymmetry ↓ {0}% over {1} meas. — evening out',
  'Асимметрия ↑ {0}% — усилить слабую сторону': 'Asymmetry ↑ {0}% — strengthen the weak side',
  'ACWR {0}: хроника пустая (lowBase) — максимум caution, без делода (EWMA).':
    'ACWR {0}: chronic load empty (lowBase) — caution at most, no deload (EWMA).',
  'ACWR {0} danger — объём ×0.65, RIR+2, делоад (дневник sRPE, EWMA).':
    'ACWR {0} danger — volume ×0.65, RIR+2, deload (sRPE diary, EWMA).',
  'ACWR {0} caution — объём ×0.85, RIR+1 (EWMA).': 'ACWR {0} caution — volume ×0.85, RIR+1 (EWMA).',
  'PED: неизвестные id ({0}) — MRV boost отключён, фармакологическая оценка не применялась. Проверьте канон pharma-db.':
    'PED: unknown ids ({0}) — MRV boost disabled, pharmacological assessment was not applied. Check the pharma-db canon.',
  'Н{0} {1}: «{2}» вне своей группы — резерв из другого пула, проверьте замену.':
    'W{0} {1}: “{2}” is outside its group — backup from another pool, check the substitution.',
  'Боль {0}/10': 'Pain {0}/10',
  'Потеря скорости {0}%': 'Velocity loss {0}%',
  'Сон {0} ч': 'Sleep {0} h',
  'HRV {0} мс': 'HRV {0} ms',
  'Стресс {0}': 'Stress {0}',
  'Нет валидных сигналов': 'No valid signals',
  'Собрать сон, пульс/HRV, sRPE и боль перед нагрузкой.': 'Collect sleep, pulse/HRV, sRPE and pain before loading.',
  'Остановить нагрузку и проверить симптомы.': 'Stop loading and check symptoms.',
  'Сохранить осторожный объём без дополнительного множителя.': 'Keep a cautious volume without an extra multiplier.',
  'Сигналы в допуске.': 'Signals are within range.',
  'Rolling Thunder, кг': 'Rolling Thunder, kg',
  "Apollon's Axle, кг": "Apollon's Axle, kg",
  'Pinch block, кг': 'Pinch block, kg',
  'IronMind Hub, кг': 'IronMind Hub, kg',
  'IronMind Block, кг': 'IronMind Block, kg',
  'Saxon bar, кг': 'Saxon bar, kg',
  'Silver Bullet, сек': 'Silver Bullet, sec',
  'Excalibur, кг': 'Excalibur, kg',
  'Fat Gripz, кг': 'Fat Gripz, kg',
  'Country Crush, кг': 'Country Crush, kg',
  'Pronation hold, сек': 'Pronation hold, sec',
  'Cup hold, сек': 'Cup hold, sec',
  'CoC уровень (0–4)': 'CoC level (0–4)',
  'Side pressure, кг': 'Side pressure, kg',
  'Back pressure, кг': 'Back pressure, kg',
  кг: 'kg',
  'ур.': 'lvl',
  'Разгибание {0}° < 60° — жёстко': 'Extension {0}° < 60° — stiff',
  'Разгибание {0}° — погранично (норма 70°)': 'Extension {0}° — borderline (norm 70°)',
  'Сгибание {0}° < 65° — жёстко': 'Flexion {0}° < 65° — stiff',
  'Сгибание {0}° — погранично (норма 75°)': 'Flexion {0}° — borderline (norm 75°)',
  'Оппозиция большого не дотягивает до мизинца': 'Thumb opposition does not reach the little finger',
  'дисциплина {0}': 'discipline {0}',
  'уровень {0}': 'level {0}',
  'цель {0}': 'goal {0}',
  'стиль {0}': 'style {0}',
  'длина {0} нед': 'length {0} wk',
  '{0} дн/нед': '{0} days/wk',
  'оборудование {0}': 'equipment {0}',
  'возврат/травмы учтены': 'return/injuries accounted for',
  женский: 'female',
  'Армлифтинг спец: {0}': 'Armlifting special: {0}',
  'Армлифтинг: поддержание фаз': 'Armlifting: phase maintenance',
  тяж: 'heavy',
};

export default DICT;
