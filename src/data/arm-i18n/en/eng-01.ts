/** ARM EN словарь — партиция eng-01. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  новичок: 'beginner',
  средний: 'intermediate',
  продвинутый: 'advanced',
  'на курсе': 'enhanced',
  накопление: 'accumulation',
  интенсификация: 'intensification',
  делод: 'deload',
  пик: 'peak',
  умеренная: 'moderate',
  тяжёлая: 'heavy',
  стрессовая: 'stress',
  тяжёлый: 'heavy',
  'памп/объёмный': 'pump/volume',
  технический: 'technique',
  'лёгкий/восстановительный': 'light/recovery',
  основное: 'primary',
  аксессуар: 'accessory',
  согнута: 'flexed',
  нейтральна: 'neutral',
  разогнута: 'extended',
  пронация: 'pronation',
  супинация: 'supination',
  нейтрально: 'neutral',
  'к мизинцу': 'toward the pinky',
  'к середине': 'toward the middle',
  'к большому пальцу': 'toward the thumb',
  'свой вес': 'bodyweight',
  'снаряд/инструмент': 'implement/tool',
  'резина/эспандер': 'band/expander',
  изометрия: 'isometric',
  'внешнее отягощение': 'external load',
  'авто (по ставке/блокам)': 'auto (by rate/blocks)',
  'линейная (%/нед)': 'linear (%/wk)',
  'double progression (повторы в блоке, вес между блоками)':
    'double progression (reps within block, weight between blocks)',
  'wave (тяжёлая/средняя/лёгкая недели)': 'wave (heavy/moderate/light weeks)',
  'по RPE/RIR': 'by RPE/RIR',
  'смешанная по неделям': 'mixed by weeks',
  'объём, техника и адаптация сухожилий': 'volume, technique and tendon adaptation',
  'интенсивность и дожим слабых точек': 'intensity and finishing weak points',
  'восстановление и суперкомпенсация': 'recovery and supercompensation',
  'свежесть и специфика перед стартом': 'freshness and specificity before the start',
  'тяжёлая работа за столом: старт, удержание, специфичные векторы': 'heavy table work: start, hold, specific vectors',
  'техника за столом: постановка хвата, углы, старты без отказа':
    'table technique: grip setup, angles, starts without failure',
  'стол с акцентом на cup: закрутка и удержание кисти': 'table with cup focus: wrist curl and hold',
  'стол с акцентом на пронацию: топролл-вектор и линия кисти':
    'table with pronation focus: toproll vector and wrist line',
  'стол с акцентом на супинацию: hook-зацеп и тяга': 'table with supination focus: hook catch and pull',
  'тяжёлый хват: поддержка, щипок, дробление': 'heavy grip: support, pinch, crush',
  'хват-поддержка и выносливость удержания': 'support grip and hold endurance',
  'щипковый хват (pinch) и большой палец': 'pinch grip and thumb',
  'хват-дробление (crush) и эспандеры': 'crush grip and grippers',
  'хаб (Hub) и щипковая сила': 'hub (Hub) and pinch strength',
  'сгибатели локтя и брахиалис (молот)': 'elbow flexors and brachialis (hammer)',
  'поддержка: база и вспомогательный объём': 'support: base and accessory volume',
  'боковое давление (side pressure)': 'side pressure',
  'тяга на себя (back pressure)': 'back pressure (pull toward yourself)',
  'полная рука: стол + хват + поддержка': 'full arm: table + grip + support',
  'база армрестлинга': 'armwrestling base',
  'база армлифтинга': 'armlifting base',
  'гибридная сессия (армрестлинг + армлифтинг)': 'hybrid session (armwrestling + armlifting)',
  'восстановительная сессия': 'recovery session',
  'ноги/кор — якорь для плечевого пояса и ЦНС': 'legs/core — anchor for the shoulder girdle and CNS',
  'Практика ArmProgress (Level 5): повышать вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.':
    'ArmProgress practice (Level 5): increase weight when all sets at the top of the rep range with RIR 1–2 are completed two sessions in a row.',
  'мышца не указана': 'muscle not specified',
  'не указана': 'not specified',
  'не указан': 'not specified',
  сессия: 'session',
  'методика ARM (arm-methodology.ts)': 'ARM methodology (arm-methodology.ts)',
  'практика/эвристика проекта; уровни доказательности — в принципах':
    'project practice/heuristic; evidence levels — in the principles',
  авто: 'auto',
  'Double progression: повторы +1/нед в блоке (до +3), вес +2.5% между блоками; RIR держит цель.':
    'Double progression: reps +1/wk within the block (up to +3), weight +2.5% between blocks; RIR holds the target.',
  'Wave: тяжёлая/средняя/лёгкая недели внутри блока (+1.5% базы за блок); RIR держит цель.':
    'Wave: heavy/moderate/light weeks within the block (+1.5% base per block); RIR holds the target.',
  'Прогрессия по RPE/RIR: вес подбирается под целевой RIR, а не по фиксированной ставке.':
    'RPE/RIR progression: weight is selected for the target RIR, not by a fixed rate.',
  'Top set + backoff: тяжёлый верхний подход и облегчённые подходы после него.':
    'Top set + backoff: a heavy top set followed by lighter backoff sets.',
  'Смешанная прогрессия по неделям: волна объёма/интенсивности задаётся планом.':
    'Mixed progression by weeks: the volume/intensity wave is set by the plan.',
  'Линейная прогрессия: +{0}%/нед к весу (ставка из входа; кросс-мезо — по правилам плана).':
    'Linear progression: +{0}%/wk to weight (rate from input; cross-meso — per plan rules).',
  'Прогрессия авто: явная ставка %/нед не задана — вес не растёт автоматически, ориентир — RIR/блоки.':
    'Auto progression: no explicit %/wk rate set — weight does not increase automatically; the guide is RIR/blocks.',
  'Прогрессия: стиль «{0}»; вес и повторы меняются по правилам плана.':
    'Progression: “{0}” style; weight and reps change per plan rules.',
  'Блок {0}': 'Block {0}',
  'рабочий вес {0} кг (от workMax/расчёта; ориентир — см. объяснения упражнений)':
    'working weight {0} kg (from workMax/calculation; guide — see exercise explanations)',
  'положительные веса не заданы — нагрузка по RIR/времени либо вес-ориентир':
    'no positive weights set — load by RIR/time or a guide weight',
  '{0}; на упражнение {1}': '{0}; per exercise {1}',
  'упражнения/подходы не заданы': 'exercises/sets not specified',
  'изометрия/холд по времени': 'isometric/hold by time',
  'повторы не заданы': 'reps not specified',
  'RIR не задан': 'RIR not set',
  '{0} с': '{0} s',
  'отдых не задан (по самочувствию)': 'rest not set (by feel)',
  'темп {0}': 'tempo {0}',
  'без акцента на темп': 'no tempo emphasis',
  'холд {0} с': 'hold {0} s',
  'изометрия (холд по времени)': 'isometric (hold by time)',
  'без холдов': 'no holds',
  '{0} кг': '{0} kg',
  '{0}–{1} кг': '{0}–{1} kg',
  'снаряд/свой вес': 'implement/bodyweight',
  'без кг: {0} — нагрузка по RIR/времени (килограммы для этого снаряда не задаются)':
    'no kg: {0} — load by RIR/time (kilograms are not set for this implement)',
  'без кг ({0}, по RIR/времени)': 'no kg ({0}, by RIR/time)',
  'workMax упражнения': 'exercise workMax',
  'workMax мышцы': 'muscle workMax',
  'workMax/бенчмарк не передан': 'workMax/benchmark not provided',
  'workMax не указан в снимке, но калибровка есть — пересоберите после ввода':
    'workMax not set in snapshot, but calibration exists — rebuild after entering data',
  'workMax не указан в снимке, есть бенчмарк — проверьте расчёт':
    'workMax not set in snapshot, benchmark exists — check the calculation',
  'workMax не указан в снимке, есть прошлый план — проверьте кросс-мезо':
    'workMax not set in snapshot, previous plan exists — check cross-meso',
  'вес не задан (0 кг): {0} — ориентир по RIR (оценка/estimate)':
    'weight not set (0 kg): {0} — guide by RIR (estimate)',
  'вес-ориентир (оценка/estimate)': 'guide weight (estimate)',
  'вес {0} ≈ {1} {2} кг{3}': 'weight {0} ≈ {1} {2} kg{3}',
  '{0} — пометка «вес ориентир»: сверьте workMax (оценка/estimate)':
    '{0} — “guide weight” flag: verify workMax (estimate)',
  '{0} (≈{1} workMax, ориентир)': '{0} (≈{1} workMax, guide)',
  '{0} (расчёт от workMax, не замер 1RM)': '{0} (calculated from workMax, not a 1RM measurement)',
  'workMax не задан — ориентир по RIR': 'workMax not set — guide by RIR',
  'workMax в снимке не указан, калибровка есть — пересоберите план после ввода':
    'workMax not set in snapshot, calibration exists — rebuild the plan after entering data',
  'workMax в снимке не указан, есть бенчмарк — проверьте расчёт':
    'workMax not set in snapshot, benchmark exists — check the calculation',
  'workMax в снимке не указан, есть прошлый план — проверьте кросс-мезо':
    'workMax not set in snapshot, previous plan exists — check cross-meso',
  'вес {0} — {1} (оценка/estimate, не калибровано)': 'weight {0} — {1} (estimate, not calibrated)',
  '{0} (оценка/estimate)': '{0} (estimate)',
  'упражнения не заданы — вес не рассчитывается': 'exercises not specified — weight is not calculated',
  'нет положительных весов': 'no positive weights',
  '{0} — расчёт от workMax/бенчмарка': '{0} — calculated from workMax/benchmark',
  '{0} — ориентир (оценка/estimate)': '{0} — guide (estimate)',
  '{0} — без кг (по RIR/времени)': '{0} — no kg (by RIR/time)',
  'диапазон весов: {0}; {1}': 'weight range: {0}; {1}',
  'Нет оборудования или упражнение недоступно': 'No equipment or exercise unavailable',
  'вариант той же мышцы/семьи из каталога ARM под доступный инвентарь':
    'alternative of the same muscle/family from the ARM catalog for available equipment',
  'снизить рабочий вес и работать по RIR без отказа': 'reduce working weight and train by RIR without failure',
  'подбор по доступному инвентарю; подробности — в объяснении упражнения':
    'selection by available equipment; details in the exercise explanation',
  'Острая боль, красный флаг или травма': 'Sharp pain, red flag or injury',
  'остановить упражнение': 'stop the exercise',
  'обратиться к врачу; план не является медицинским назначением':
    'see a doctor; the plan is not a medical prescription',
  'правило практики, не диагноз': 'practice rule, not a diagnosis',
  'Начинать тяжёлую работу без разминки 10–15 минут.': 'Start heavy work without a 10–15 minute warm-up.',
  'Гнать вес раньше, чем закрыты верхние повторы с целевым RIR.':
    'Chase weight before the top reps at the target RIR are completed.',
  'Игнорировать боль и красные флаги готовности.': 'Ignore pain and readiness red flags.',
  'Начинать с разминки/подготовки кисти и локтя.': 'Start with a warm-up/preparation of the wrist and elbow.',
  'Держать целевой RIR и не превращать рабочие подходы в отказные.':
    'Keep the target RIR and do not turn working sets into failure sets.',
  'Сверять боль и готовность с чек-инами; при красных флагах — врач.':
    'Check pain and readiness against check-ins; with red flags — see a doctor.',
  'локоть {0}°': 'elbow {0}°',
  'кисть {0}': 'wrist {0}',
  'предплечье: {0}': 'forearm: {0}',
  'направление {0}': 'direction {0}',
  'Рабочий угол: {0}.': 'Working angle: {0}.',
  'выбрано из каталога ARM под цель/паттерн': 'selected from the ARM catalog for the goal/pattern',
  'добавлено финализатором для MEV-floor': 'added by the finalizer for the MEV floor',
  'добавлено финализатором для частоты 2×/нед': 'added by the finalizer for 2×/wk frequency',
  'добавлено для баланса пронация/супинация': 'added for pronation/supination balance',
  'добавлено для баланса сгибатели/разгибатели': 'added for flexor/extensor balance',
  'добавлено для добора времени за столом': 'added to reach table time',
  'добавлено для покрытия хвата': 'added to cover grip',
  'добавлено для CoC-покрытия': 'added for CoC coverage',
  'вставлено тест-неделей (калибровка/тест)': 'inserted by the test week (calibration/test)',
  'добавлено финализатором ({0})': 'added by the finalizer ({0})',
  'источник в плане: {0}': 'source in the plan: {0}',
  упражнение: 'exercise',
  стол: 'table',
  диагностика: 'diagnostics',
  'Стиль плана: {0}.': 'Plan style: {0}.',
  'В делод-неделе вес не повышаем — держим технику и RIR.':
    'In a deload week we do not increase weight — we keep technique and RIR.',
  'В пик/тейпер вес не повышаем — свежесть и техника.':
    'In peak/taper we do not increase weight — freshness and technique.',
  техника: 'technique',
  'День техники: вес ~60% (практика плана), фокус на координации.':
    'Technique day: weight ~60% (plan practice), focus on coordination.',
  памп: 'pump',
  'Памп-день: умеренный вес и контроль повторов.': 'Pump day: moderate weight and rep control.',
  'Для изометрии прогрессия — по времени холда/весу, а не по повторам (практика).':
    'For isometrics, progression is by hold time/weight, not by reps (practice).',
  'сплит не указан': 'split not specified',
  тейпер: 'taper',
  'Н{0}: {1}': 'W{0}: {1}',
  '{0} (нед. {1}–{2}{3})': '{0} (wk {1}–{2}{3})',
  'блоки не заданы': 'blocks not specified',
  'режим faithful (точно по программе)': 'faithful mode (exactly per program)',
  'режим adapt (адаптация под вход)': 'adapt mode (adapted to input)',
  'режим адаптации не указан': 'adaptation mode not specified',
  'Путь готовой программы{0}: {1}.': 'Ready program path{0}: {1}.',
  'Путь генерации по данным (Path B): структура собрана под цель, уровень, ограничения и доступное время.':
    'Data-driven generation path (Path B): the structure is built for the goal, level, restrictions and available time.',
  'Режим объяснений/планировщика: {0}.': 'Explanation/planner mode: {0}.',
  'Целевые недельные сеты (ориентир/эвристика): {0}{1}.': 'Target weekly sets (guide/heuristic): {0}{1}.',
  'Целевые недельные сеты в plan.volumeTargets не заданы.': 'Target weekly sets are not set in plan.volumeTargets.',
  '{0} плана': '{0} of the plan',
  'травмы/ограничения: {0}': 'injuries/restrictions: {0}',
  'боль-монитор передан': 'pain monitor provided',
  'готовность: {0}': 'readiness: {0}',
  'возврат к нагрузке': 'return to load',
  'PED-контекст (без назначений)': 'PED context (no prescriptions)',
  'Безопасность: {0}.': 'Safety: {0}.',
  'Активных ограничений безопасности во входе нет — действуют общие правила контроля (боль, RIR, сухожилия).':
    'No active safety restrictions in the input — general control rules apply (pain, RIR, tendons).',
  'План на {0}: цель «{1}», уровень «{2}», техника «{3}».': 'Plan for {0}: goal “{1}”, level “{2}”, technique “{3}”.',
  'Сплит: {0}{1}; стиль прогрессии: {2}.': 'Split: {0}{1}; progression style: {2}.',
  'Контекст: дисциплина «{0}», цель «{1}», уровень «{2}», техника «{3}», недель: {4}, дней/нед: {5}, сплит «{6}».':
    'Context: discipline “{0}”, goal “{1}”, level “{2}”, technique “{3}”, weeks: {4}, days/wk: {5}, split “{6}”.',
  'Структура: фазы {0}; блоки: {1}. Мезоциклы и недели объясняются отдельными карточками.':
    'Structure: phases {0}; blocks: {1}. Mesocycles and weeks are explained in separate cards.',
  'Объём/нагрузка: {0} упражнений, {1} в плане; {2}.': 'Volume/load: {0} exercises, {1} in the plan; {2}.',
  'Стиль/техника: {0}{1}{2}{3}{4}{5}.': 'Style/technique: {0}{1}{2}{3}{4}{5}.',
  'Честность: числа объёмов/процентов и лимиты — практика и эвристика проекта, а не медицинская норма; источники и уровни — в объяснении «Источники».':
    'Honesty: volume/percentage numbers and limits are project practice and heuristics, not a medical norm; sources and levels are in the “Sources” explanation.',
  'Дисциплина: {0}; цель: {1}; уровень: {2}; техника: {3}.': 'Discipline: {0}; goal: {1}; level: {2}; technique: {3}.',
  'Формат: {0}; дней/нед: {1}; сплит: {2}.': 'Format: {0}; days/wk: {1}; split: {2}.',
  'Фазы: {0}.': 'Phases: {0}.',
  'Прогрессия: {0} — {1}': 'Progression: {0} — {1}',
  'Слабые точки: {0}{1}.': 'Weak points: {0}{1}.',
  'Цель «{0}» задаёт фазы и объёмы: {1}.': 'Goal “{0}” sets the phases and volumes: {1}.',
  'Уровень «{0}» определяет лимиты объёма/сухожилий и допустимую сложность.':
    'Level “{0}” determines volume/tendon limits and allowed complexity.',
  'Техника «{0}» влияет на подбор упражнений и углов.': 'Technique “{0}” affects exercise and angle selection.',
  'Сплит «{0}» выбран под {1}.': 'Split “{0}” was chosen for {1}.',
  'Слабые точки ({0}) учитываются в приоритетах объёма.':
    'Weak points ({0}) are taken into account in volume priorities.',
  'Слабые точки не заданы — распределение по цели и уровню.':
    'Weak points not specified — distribution by goal and level.',
  'Почему такой план': 'Why this plan',
  'вес: {0}': 'weight: {0}',
  'Перегруз сухожилий/локтя при раннем добавлении веса — держите RIR-коридор и следите за болью.':
    'Tendon/elbow overload when adding weight too early — keep the RIR corridor and monitor pain.',
  'При острой боли план не заменяет врача — остановитесь и обратитесь к специалисту.':
    'With sharp pain the plan does not replace a doctor — stop and consult a specialist.',
  '{0}: цель {1} {2}/нед · MEV {3} · MAV {4} · MRV {5}{6} — ориентир/эвристика':
    '{0}: goal {1} {2}/wk · MEV {3} · MAV {4} · MRV {5}{6} — guide/heuristic',
  'недели не заданы': 'weeks not specified',
  'множитель восстановления ×{0}': 'recovery multiplier ×{0}',
  'лаб-множитель MRV ×{0}': 'lab MRV multiplier ×{0}',
  'лаб-предупреждения: {0}': 'lab warnings: {0}',
  'PED-контекст (множитель объёма, без назначений)': 'PED context (volume multiplier, no prescriptions)',
  'сон {0} ч': 'sleep {0} h',
  'HRV {0} мс': 'HRV {0} ms',
  'стресс {0}': 'stress {0}',
  'MRV по мышцам пересчитан ({0} групп)': 'muscle MRV recalculated ({0} groups)',
  'лимит сессии {0} мин': 'session limit {0} min',
  'недельный сухожильный бюджет учтён': 'weekly tendon budget taken into account',
  'явных ограничителей во входе нет — действуют базовые лимиты уровня, времени и сухожилий':
    'no explicit limiters in the input — base limits of level, time and tendons apply',
  'Объём и интенсивность: {0}, всего {1} в плане; цифры — практика/эвристика, не медицинская норма.':
    'Volume and intensity: {0}, total {1} in the plan; numbers are practice/heuristic, not a medical norm.',
  'Недельные целевые сеты (из plan.volumeTargets): {0}.': 'Weekly target sets (from plan.volumeTargets): {0}.',
  'Фактический объём плана: {0}; по неделям: {1}.': 'Actual plan volume: {0}; by weeks: {1}.',
  'Что ограничило объём: {0}.': 'What limited the volume: {0}.',
  'Нагрузка: {0}; RIR-коридор: {1}.': 'Load: {0}; RIR corridor: {1}.',
  'MEV/MAV/MRV в движке — ориентиры (практика/эвристика). В методологии объём опирается на обзор/мета-регрессии, но конкретные числа для армрестлинга не являются РКИ-нормой.':
    'MEV/MAV/MRV in the engine are guides (practice/heuristic). In the methodology, volume relies on a review/meta-regressions, but the specific numbers for armwrestling are not an RCT norm.',
  'Объём и интенсивность: откуда цифры': 'Volume and intensity: where the numbers come from',
  'Факт по неделям: {0}.': 'Actuals by weeks: {0}.',
  'Ограничители: {0}.': 'Limiters: {0}.',
  'RIR/RPE: {0} (ориентир, не норма).': 'RIR/RPE: {0} (guide, not a norm).',
  'Цель «{0}» задаёт стартовую цель объёма (MEV/MAV/MRV).': 'Goal “{0}” sets the starting volume target (MEV/MAV/MRV).',
  'Уровень «{0}» определяет базовые MEV/MAV/MRV и сухожильный лимит.':
    'Level “{0}” determines the base MEV/MAV/MRV and the tendon limit.',
  'Учтено: {0}.': 'Taken into account: {0}.',
  'Объём по неделям: {0}. Стиль: {1}': 'Volume by weeks: {0}. Style: {1}',
  'Превышение MRV не даёт бонуса: рост объёма без восстановления повышает риск перегруза (практика).':
    'Exceeding MRV gives no bonus: volume growth without recovery increases the risk of overload (practice).',
  'Сухожилия адаптируются медленнее мышц — резкий рост объёма/веса рискован (практика/эвристика).':
    'Tendons adapt slower than muscles — a sharp increase in volume/weight is risky (practice/heuristic).',
  'Добавлять сеты «на всякий случай» сверх MRV.': 'Add sets “just in case” above MRV.',
  'Считать MEV/MAV/MRV медицинской нормой, а не ориентиром.':
    'Treat MEV/MAV/MRV as a medical norm rather than a guide.',
  'Игнорировать сон/готовность при росте объёма.': 'Ignore sleep/readiness when increasing volume.',
  'Сверяйте недельный объём по мышцам с целями MEV/MAV/MRV.':
    'Check weekly volume per muscle against the MEV/MAV/MRV targets.',
  'Держите RIR-коридор и следите за болью в локте/плече.': 'Keep the RIR corridor and monitor elbow/shoulder pain.',
  'Меняйте объём по чек-инам и факту, а не по ощущению «мало».':
    'Change volume based on check-ins and actuals, not on the feeling of “not enough”.',
  исключено: 'excluded',
  'объём {0}%': 'volume {0}%',
  'вес {0}%': 'weight {0}%',
  'повторы ≤ {0}': 'reps ≤ {0}',
  'Травма/ограничение: {0}.': 'Injury/restriction: {0}.',
  'Травмы/ограничения во входе не заданы.': 'Injuries/restrictions are not set in the input.',
  'Боль-монитор 24/48 ч передан — вердикт учтён в плане и строках rationale (правило прогрессии, не диагноз).':
    '24/48 h pain monitor provided — the verdict is taken into account in the plan and rationale lines (progression rule, not a diagnosis).',
  'Готовность: {0}{1}.': 'Readiness: {0}{1}.',
  'Авторегуляция готовности: статус {0}, объём ×{1}, RIR +{2}, применено: {3}.':
    'Readiness autoregulation: status {0}, volume ×{1}, RIR +{2}, applied: {3}.',
  'Возврат к нагрузке ({0}): вес ≤ {1}% workMax, RIR ≥ {2}, холд ≤ {3} с (практика/эвристика, не назначение).':
    'Return to load ({0}): weight ≤ {1}% workMax, RIR ≥ {2}, hold ≤ {3} s (practice/heuristic, not a prescription).',
  'Возраст {0}: подростковый режим — осторожность, без отказов/максимумов (практика).':
    'Age {0}: adolescent mode — caution, no failure/maximums (practice).',
  'Возраст {0}: masters-контур — более частый делод/контроль сухожилий (практика).':
    'Age {0}: masters track — more frequent deload/tendon control (practice).',
  'PED-контекст: фаза «{0}» — учитывается только как фактор восстановления/объёма, без доз и схем; см. дисклеймер.':
    'PED context: phase “{0}” — taken into account only as a recovery/volume factor, without doses or protocols; see disclaimer.',
  'Чек-ины: {0} шт. (боль/вес/сон/энергия учитываются).':
    'Check-ins: {0} (pain/weight/sleep/energy are taken into account).',
  'ACWR danger: {0} — объём снижен в первые недели (практика).':
    'ACWR danger: {0} — volume is reduced in the first weeks (practice).',
  'Активных safety-overrides нет — план собран по базовой методике и общим гейтам.':
    'No active safety overrides — the plan is built per the base methodology and general gates.',
  'Безопасность: применены гейты ({0}) — травмы, боль, готовность, возврат, сухожилия и PED-контекст учитываются как практика.':
    'Safety: gates applied ({0}) — injuries, pain, readiness, return, tendons and PED context are taken into account as practice.',
  'Безопасность: активных ограничений во входе нет; действуют общие правила контроля боли, RIR и сухожилий.':
    'Safety: no active restrictions in the input; general rules for pain, RIR and tendon control apply.',
  'Гейты безопасности (все — правила практики/эвристики проекта, не медицинское назначение и не диагноз):':
    'Safety gates (all are project practice/heuristic rules, not a medical prescription or diagnosis):',
  'Что запрещено/заменено: при травме/боли упражнения и объём ограничиваются или заменяются; при острой боли и красных флагах тренировочный план не применяется — сначала врач.':
    'What is prohibited/replaced: with injury/pain, exercises and volume are limited or replaced; with sharp pain and red flags the training plan is not applied — doctor first.',
  'Безопасность: какие гейты применены': 'Safety: which gates were applied',
  'Гейты применяются до/во время сборки плана и отражаются в упражнениях и неделях.':
    'Gates are applied before/during plan build and are reflected in exercises and weeks.',
  'Во входе есть активные факторы безопасности — они перечислены в пунктах выше.':
    'There are active safety factors in the input — they are listed in the items above.',
  'Во входе нет активных факторов — действуют общие правила.': 'No active factors in the input — general rules apply.',
  'При острой боли/травме план не является медицинским назначением: остановиться и обратиться к врачу.':
    'With sharp pain/injury the plan is not a medical prescription: stop and see a doctor.',
  'При красной готовности/боли первая неделя может стать разгрузочной (практика авторегуляции). {0}':
    'With red readiness/pain the first week may become a deload week (autoregulation practice). {0}',
  'Острая боль или красный флаг': 'Sharp pain or red flag',
  'остановить тренировку': 'stop the workout',
  'обратиться к врачу; план не медицинское назначение': 'see a doctor; the plan is not a medical prescription',
  'red flag → сначала врач': 'red flag → doctor first',
  'Возврат после перерыва/травмы': 'Return after a break/injury',
  'начать с фазы возврата к нагрузке (границы веса/RIR/холда)':
    'start with the return-to-load phase (weight/RIR/hold limits)',
  'не возвращать прежние веса сразу': 'do not return to previous weights immediately',
  'верхние границы — практика/эвристика, допуск — врач': 'upper limits are practice/heuristic, clearance — doctor',
  'Игнорирование боли и красной готовности ведёт к перегрузу сухожилий/локтя (практика).':
    'Ignoring pain and red readiness leads to tendon/elbow overload (practice).',
  'Острая боль, травма или перелом — стоп и врач; план не заменяет диагностику и лечение.':
    'Sharp pain, injury or fracture — stop and see a doctor; the plan does not replace diagnosis and treatment.',
  'Тренироваться «через боль» и игнорировать чек-ины.': 'Train “through pain” and ignore check-ins.',
  'Возвращаться к прежним весам сразу после перерыва.': 'Return to previous weights immediately after a break.',
  'Считать PED-контекст поводом повышать объём без восстановления.':
    'Treat PED context as a reason to increase volume without recovery.',
  'Отслеживать боль локтя/плеча/кисти в чек-инах и боль-мониторе.':
    'Track elbow/shoulder/wrist pain in check-ins and the pain monitor.',
  'При красной готовности — разгрузочная неделя по плану (практика).':
    'With red readiness — a deload week per plan (practice).',
  'При острой боли или красных флагах — стоп и врач.': 'With sharp pain or red flags — stop and see a doctor.',
  'Калибровка: во входе {0} — проверьте пересчитанные веса workMax после ввода факта.':
    'Calibration: {0} in the input — check the recalculated workMax weights after entering actuals.',
  'Калибровка: неделя 1 калибровочная — выполните тестовые подходы, введите факт и пересоберите план.':
    'Calibration: week 1 is calibration — perform the test sets, enter actuals and rebuild the plan.',
  'Калибровка: если веса — ориентиры, пройдите калибровку (тестовые подходы/холды) и пересоберите план.':
    'Calibration: if weights are guides, complete calibration (test sets/holds) and rebuild the plan.',
  'Тест-неделя: запланирована каждые {0} {1} — вводите факт для сверки workMax.':
    'Test week: scheduled every {0} {1} — enter actuals to verify workMax.',
  'Тест-неделя: выключена (testWeekEvery не задан) — можно включить для планового замера раз в мезоцикл.':
    'Test week: disabled (testWeekEvery not set) — can be enabled for a scheduled measurement once per mesocycle.',
  'Чек-ины: {0} шт. — следите за трендом веса/сна/боли; боль локтя две недели подряд → разгрузка (правило практики).':
    'Check-ins: {0} — monitor the weight/sleep/pain trend; elbow pain two weeks in a row → deload (practice rule).',
  'Чек-ины: заполняйте недельный чек-ин (сон, энергия, боль) — это вход авторегуляции.':
    'Check-ins: fill in the weekly check-in (sleep, energy, pain) — it is the autoregulation input.',
  'Боль-монитор: продолжайте отмечать боль 24/48 ч; вердикт stop/deload → разгрузка, red flag → врач.':
    'Pain monitor: keep logging pain at 24/48 h; verdict stop/deload → deload, red flag → doctor.',
  'Боль-монитор: при появлении боли локтя/плеча/кисти — включите отметки 24/48 ч.':
    'Pain monitor: when elbow/shoulder/wrist pain appears — enable 24/48 h logging.',
  'Готовность сейчас: {0}; при красной — первая неделя разгрузочная (практика авторегуляции).':
    'Readiness now: {0}; if red — the first week is a deload (autoregulation practice).',
  'Готовность: оценивайте сон/HRV/стресс перед тяжёлыми неделями.':
    'Readiness: assess sleep/HRV/stress before heavy weeks.',
  'Следующий пересбор: по факту дневника/чек-инов или через мезоцикл; план не статичен.':
    'Next rebuild: based on diary/check-in actuals or after a mesocycle; the plan is not static.',
  'Что делать дальше: {0}; {1}.': 'What to do next: {0}; {1}.',
  'Что делать дальше': 'What to do next',
  'План — живая инструкция: без обратной связи (факт, чек-ины, боль, готовность) он не адаптируется.':
    'The plan is a living instruction: without feedback (actuals, check-ins, pain, readiness) it does not adapt.',
  'Калибровка/тест-неделя убирают неопределённость весов-ориентиров.':
    'Calibration/test week removes the uncertainty of guide weights.',
  'Боль и готовность — входы правил практики; при красных флагах — врач.':
    'Pain and readiness are inputs of practice rules; with red flags — see a doctor.',
  'Следующий шаг прогрессии: {0} Плюс контроль RIR, боли и чек-инов.':
    'Next progression step: {0} Plus control of RIR, pain and check-ins.',
  'Плато дольше мезоцикла или нет прогресса веса': 'Plateau longer than a mesocycle or no weight progress',
  'пересобрать план по факту дневника': 'rebuild the plan from diary actuals',
  'снизить объём/добавить делод': 'reduce volume/add a deload',
  'проверить сон и питание': 'check sleep and nutrition',
  'честная диагностика вместо автоматического добавления объёма':
    'honest diagnostics instead of automatically adding volume',
  'Боль/красная готовность': 'Pain/red readiness',
  'снизить объём и добавить RIR': 'reduce volume and add RIR',
  'сделать разгрузочную неделю': 'make a deload week',
  'при острой боли — врач': 'with sharp pain — see a doctor',
  'правило практики': 'practice rule',
  'Без обратной связи план не адаптируется под факт и восстановление.':
    'Without feedback the plan does not adapt to actuals and recovery.',
  'Пропуск калибровки оставляет веса-ориентиры неточными (оценка/estimate).':
    'Skipping calibration leaves guide weights inaccurate (estimate).',
  'Игнорирование боли/красной готовности ведёт к перегрузу (практика).':
    'Ignoring pain/red readiness leads to overload (practice).',
  'Не вводить факт и ждать, что план «как-нибудь» сработает.':
    'Not entering actuals and hoping the plan “somehow” works.',
  'Пересобирать план каждую неделю без причины.': 'Rebuilding the plan every week for no reason.',
  'Пропускать чек-ины и боль-монитор.': 'Skipping check-ins and the pain monitor.',
  'Заполняйте чек-ин и вводите факт по сессиям.': 'Fill in the check-in and enter actuals for sessions.',
  'Сверяйте прогресс с тест-неделей/калибровкой.': 'Check progress against the test week/calibration.',
  'При красной готовности или боли — разгрузка, при red flag — врач.':
    'With red readiness or pain — deload, with red flag — see a doctor.',
  'Источники и уровни: обзоры/метаанализы, РКИ, наблюдательные данные и практика; числа объёмов/лимитов движка — практика/эвристика проекта.':
    'Sources and levels: reviews/meta-analyses, RCTs, observational data and practice; engine volume/limit numbers are project practice/heuristic.',
  'Каждое правило и каждое объяснение ссылается на источник либо честно помечено «практика»/«эвристика»; PMID/DOI взяты только из существующих модулей (arm-methodology.ts, arm-exercise-why.ts).':
    'Each rule and each explanation references a source or is honestly marked “practice”/“heuristic”; PMID/DOI come only from existing modules (arm-methodology.ts, arm-exercise-why.ts).',
  'Уровни различаются по дизайну и применимости: SR/MA и РКИ чаще из общей силовой подготовки, а не конкретно по армрестлингу; наблюдательные данные — про травмы и биомеханику ARM; практика/эвристика — про объёмы, лимиты и структуру плана.':
    'Levels differ in design and applicability: SR/MA and RCTs more often come from general strength training, not specifically armwrestling; observational data — about ARM injuries and biomechanics; practice/heuristic — about volumes, limits and plan structure.',
  'Правила, отмеченные движком: {0}.': 'Rules marked by the engine: {0}.',
  'Список применённых правил в generationMeta не передан.':
    'The list of applied rules is not provided in generationMeta.',
  'Источники, уровни и честность': 'Sources, levels and honesty',
  'Каждое объяснение плана/недели/сессии/упражнения содержит поле sources и evidence.':
    'Every plan/week/session/exercise explanation contains a sources and evidence field.',
  'Эвристики проекта (MEV/MAV/MRV, проценты, hook-cap, лимиты) не маскируются под исследования.':
    'Project heuristics (MEV/MAV/MRV, percentages, hook-cap, limits) are not disguised as research.',
  'При отсутствии прямого источника ставится practice/heuristic, а не выдуманный PMID/DOI.':
    'Without a direct source, practice/heuristic is set, not a made-up PMID/DOI.',
  'Источники различаются по дизайну и переносимости на армрестлинг: SR/MA и РКИ — не обязательно по ARM-популяции.':
    'Sources differ in design and transferability to armwrestling: SR/MA and RCTs are not necessarily from the ARM population.',
  'Эвристики проекта — ориентиры, а не медицинская норма; решение по травме/здоровью — за врачом.':
    'Project heuristics are guides, not a medical norm; decisions on injury/health are up to a doctor.',
  'Принимать числа эвристик за доказанную «норму».': 'Taking heuristic numbers as a proven “norm”.',
  'Ссылаться на исследование без учёта его дизайна/популяции.':
    'Citing a study without considering its design/population.',
  'Смотрите на evidence и sources рядом с утверждением.': 'Look at evidence and sources next to the statement.',
  'Для практических чисел ищите пометку «практика/эвристика».':
    'For practical numbers, look for the “practice/heuristic” label.',
  'каталог ARM / практика (arm-exercise-why.ts)': 'ARM catalog / practice (arm-exercise-why.ts)',
  'техника и методика упражнений; источники — в записях упражнений':
    'exercise technique and methodology; sources — in exercise records',
  'цель блока не указана': 'block goal not specified',
  '{0}: {1}, {2} ({3}–{4}); цель — {5}.': '{0}: {1}, {2} ({3}–{4}); goal — {5}.',
  'Цель плана «{0}» → фаза {1}.': 'Plan goal “{0}” → phase {1}.',
  'Уровень «{0}» и {1} определяют длину блока.': 'Level “{0}” and {1} determine the block length.',
  'Старт «{0}» ({1}) попадает в блок: неделя {2}.': 'Start “{0}” ({1}) falls into the block: week {2}.',
  'Специализация: {0}.': 'Specialization: {0}.',
  'Разгрузочные недели: {0}.': 'Deload weeks: {0}.',
  'Тейпер/пик: {0}.': 'Taper/peak: {0}.',
  'Блок «{0}» (недели {1}–{2}, {3}): фазы {4}. Цель: {5}.': 'Block “{0}” (weeks {1}–{2}, {3}): phases {4}. Goal: {5}.',
  'Почему этот блок: следует из цели «{0}», уровня «{1}» и календаря/готовности; {2}{3}стиль прогрессии — {4}.':
    'Why this block: follows from goal “{0}”, level “{1}” and the calendar/readiness; {2}{3}progression style — {4}.',
  'Что меняется к концу блока: {0}{1}прогрессия идёт по стилю «{2}»; недельные множители: {3}.':
    'What changes by the end of the block: {0}{1}progression follows the “{2}” style; weekly multipliers: {3}.',
  'Объём/нагрузка блока: {0} в {1} упражнениях; {2}.': 'Block volume/load: {0} in {1} exercises; {2}.',
  'Стол/риски: режим стола по неделям — {0}; при боли/красной готовности блок корректируется (практика авторегуляции).':
    'Table/risks: table mode by weeks — {0}; with pain/red readiness the block is adjusted (autoregulation practice).',
  '{0} (нед. {1}–{2}) — {3}': '{0} (wk {1}–{2}) — {3}',
  'Блок: {0}; недели {1}–{2} ({3}).': 'Block: {0}; weeks {1}–{2} ({3}).',
  'Фазы: {0}; цель: {1}.': 'Phases: {0}; goal: {1}.',
  'Прогрессия: {0}{1}.': 'Progression: {0}{1}.',
  'Делод: {0}; тейпер/пик: {1}.': 'Deload: {0}; taper/peak: {1}.',
  'Стол по неделям: {0}.': 'Table by weeks: {0}.',
  'Объём: {0}; {1}.': 'Volume: {0}; {1}.',
  'К концу блока: {0}{1}{2}; вес в этих неделях не повышается (практика).':
    'By the end of the block: {0}{1}{2}; weight is not increased in these weeks (practice).',
  'Внутри блока: {0}': 'Within the block: {0}',
  'Меняются даты старта или длина цикла': 'Start dates or cycle length change',
  'сдвинуть/сократить блок по календарю': 'shift/shorten the block per the calendar',
  'выбрать короткий/адаптивный тейпер (taper-model)': 'choose a short/adaptive taper (taper-model)',
  'целостность фаз важнее точного числа недель': 'phase integrity matters more than the exact number of weeks',
  'Боль/красная готовность посреди блока': 'Pain/red readiness in the middle of a block',
  'добавить разгрузочную неделю': 'add a deload week',
  'снизить объём блока и вернуться к фазе': 'reduce block volume and return to the phase',
  'практика авторегуляции, не диагноз': 'autoregulation practice, not a diagnosis',
  'Делод — не повод добавлять отказные подходы и лишний объём.':
    'A deload is not a reason to add failure sets and extra volume.',
  'Тейпер/пик: не добавлять новые упражнения и PR — риск перегруза перед стартом.':
    'Taper/peak: do not add new exercises and PRs — risk of overload before the start.',
  'В блоке есть стрессовая неделя стола — высокий риск для локтя/сухожилий, следить за болью.':
    'The block has a stress table week — high risk for the elbow/tendons, monitor pain.',
  'Острая боль — остановиться и обратиться к врачу; план не медицинское назначение.':
    'Sharp pain — stop and see a doctor; the plan is not a medical prescription.',
  'Превращать разгрузочный блок в дополнительный объём.': 'Turning a deload block into extra volume.',
  'Прыгать через фазу накопления сразу в пик без базы.':
    'Jumping over the accumulation phase straight into peak without a base.',
  'Игнорировать чек-ины и боль на границе блоков.': 'Ignoring check-ins and pain at block boundaries.',
  'Держите цель блока, а не только цифры весов.': 'Keep the block goal, not just the weight numbers.',
  'Сверяйте недельный объём и RIR на чек-ине.': 'Check weekly volume and RIR at the check-in.',
  'На границе блоков проверьте готовность и боль.': 'At block boundaries check readiness and pain.',
  'первая неделя плана': 'first week of the plan',
  'к Н{0}: {1}': 'vs W{0}: {1}',
  'фаза {0} → {1}': 'phase {0} → {1}',
  'множитель ×{0}': 'multiplier ×{0}',
  'Старт в неделе {0}: приоритет {1}{2}.': 'Start in week {0}: priority {1}{2}.',
  'сухожильный бюджет: кондиционирование {0}/{1}, спорт {2}, всего {3}{4}{5}':
    'tendon budget: conditioning {0}/{1}, sport {2}, total {3}{4}{5}',
  'сухожильный бюджет недели не рассчитан (действует эвристика лимита по уровню)':
    'weekly tendon budget not calculated (level limit heuristic applies)',
  'д{0} {1}{2}': 'd{0} {1}{2}',
  'сессий нет': 'no sessions',
  'Неделя {0}: {1}{2}{3}, {4} {5}, {6}; {7}.': 'Week {0}: {1}{2}{3}, {4} {5}, {6}; {7}.',
  'Фаза недели — {0}: {1}.': 'Week phase — {0}: {1}.',
  'Объём: {0} ({1}).': 'Volume: {0} ({1}).',
  'Стол: режим {0} ({1}, холд {2}); сессий за столом: {3} из {4}.':
    'Table: mode {0} ({1}, hold {2}); table sessions: {3} of {4}.',
  'Делод-неделя: объём снижен, без отказных подходов (практика).':
    'Deload week: volume reduced, no failure sets (practice).',
  'Тейпер-неделя: объём снижен, интенсивность/специфика сохраняются.':
    'Taper week: volume reduced, intensity/specificity are kept.',
  'Заметка плана: {0}': 'Plan note: {0}',
  'Сухожильный бюджет недели превышен по кондиционированию — снизить кондиционирующие сеты.':
    'Weekly tendon budget exceeded on conditioning — reduce conditioning sets.',
  'Неделя {0} из {1}: фаза {2}, блок {3}.': 'Week {0} of {1}: phase {2}, block {3}.',
  'Сессии ({0}): {1}.': 'Sessions ({0}): {1}.',
  'Объём и интенсивность: {0}; RIR {1}; {2}. {3}.': 'Volume and intensity: {0}; RIR {1}; {2}. {3}.',
  'Стол 3/2/1: режим {0} — интенсивность {1}, удержание {2} (практика проекта).':
    'Table 3/2/1: mode {0} — intensity {1}, hold {2} (project practice).',
  'Что изменилось против предыдущей недели: {0}.{1}': 'What changed vs the previous week: {0}.{1}',
  'Прогрессия: {0}': 'Progression: {0}',
  'Красные предупреждения: боль в локте/плече, превышение сухожильного лимита, красная готовность или скачок ACWR → снизить объём/сделать разгрузку; при острой боли — врач.':
    'Red warnings: elbow/shoulder pain, tendon limit exceeded, red readiness or an ACWR spike → reduce volume/take a deload; with sharp pain — see a doctor.',
  'Неделя {0}: {1}{2}{3}': 'Week {0}: {1}{2}{3}',
  'Фаза: {0}{1}{2}; блок: {3}.': 'Phase: {0}{1}{2}; block: {3}.',
  'Объём: {0}{1}.': 'Volume: {0}{1}.',
  'RIR: {0}; отдых: {1}.': 'RIR: {0}; rest: {1}.',
  'Стол: {0} ({1}, холд {2}); сессий за столом {3}/{4}.': 'Table: {0} ({1}, hold {2}); table sessions {3}/{4}.',
  'Сухожилия: {0}.': 'Tendons: {0}.',
  'Изменение: {0}.': 'Change: {0}.',
  'Заметка: {0}': 'Note: {0}',
  'Множитель недели: ×{0}.': 'Week multiplier: ×{0}.',
  'Делод: множитель {0} — объём урезан, вес не растёт, без отказных подходов.':
    'Deload: multiplier {0} — volume cut, weight does not increase, no failure sets.',
  'Пик/тейпер: объём снижен, интенсивность и специфика сохраняются; не добавлять новые упражнения и PR.':
    'Peak/taper: volume reduced, intensity and specificity are kept; do not add new exercises and PRs.',
  'Фаза {0}: {1}': 'Phase {0}: {1}',
  'Не хватает времени на неделю/сессию': 'Not enough time for the week/session',
  'сократить аксессуары в конце сессии': 'cut accessories at the end of the session',
  'оставить основные упражнения и стол': 'keep the main exercises and table',
  'подробнее — в объяснении сессии': 'details in the session explanation',
  'Боль, красная готовность, ACWR danger': 'Pain, red readiness, ACWR danger',
  'снизить объём недели и добавить RIR': 'reduce week volume and add RIR',
  'Делод не повод добавлять отказные подходы и лишний объём.':
    'A deload is not a reason to add failure sets and extra volume.',
  'Тейпер/пик: риск перегруза перед стартом при добавлении новых упражнений/PR.':
    'Taper/peak: risk of overload before the start when adding new exercises/PRs.',
  'Стрессовая неделя стола: высокий риск для локтя/сухожилий — следить за болью и техникой.':
    'Stress table week: high risk for the elbow/tendons — monitor pain and technique.',
  'Превышен сухожильный бюджет по кондиционированию — снизить кондиционирующие сеты.':
    'Tendon budget exceeded on conditioning — reduce conditioning sets.',
  'Острая боль/красный флаг — остановиться и обратиться к врачу; план не медицинское назначение.':
    'Sharp pain/red flag — stop and see a doctor; the plan is not a medical prescription.',
  'Добавлять вес/сеты в делод или тейпер.': 'Adding weight/sets in a deload or taper.',
  'Игнорировать RIR и болевой сигнал в тяжёлую неделю.': 'Ignoring RIR and the pain signal in a heavy week.',
  'Менять состав упражнений без причины посреди недели.':
    'Changing the exercise list for no reason in the middle of a week.',
  'Сверяйте фактический RIR и объём с планом недели.': 'Check actual RIR and volume against the week plan.',
  'Записывайте боль/сон/энергию в чек-ин.': 'Record pain/sleep/energy in the check-in.',
  'При красной готовности или скачке ACWR — разгрузка (практика).':
    'With red readiness or an ACWR spike — deload (practice).',
  'мышцы не указаны': 'muscles not specified',
  'работа по тегу «{0}»: {1}{2}': 'work on the “{0}” tag: {1}{2}',
  'Порядок в плане: {0}. Принцип: основные движения раньше аксессуаров, конфликтующие паттерны разведены, при нехватке времени режутся хвостовые аксессуары.':
    'Order in the plan: {0}. Principle: main movements before accessories, conflicting patterns separated, when time is short the trailing accessories are cut.',
  'В сессии нет упражнений.': 'No exercises in the session.',
  '~{0} мин': '~{0} min',
  '(больше лимита {0} мин — сократите аксессуары)': '(over the {0} min limit — cut accessories)',
  '(лимит {0} мин)': '({0} min limit)',
  'длительность не указана (лимит {0} мин)': 'duration not specified ({0} min limit)',
  'длительность не указана': 'duration not specified',
  'сессия за столом; режим недели {0} ({1}, холд {2})': 'table session; week mode {0} ({1}, hold {2})',
  'без стола (в неделе режим стола {0})': 'no table (table mode {0} in the week)',
  'сухожильный бюджет недели: кондиционирование {0}/{1}, спорт {2}{3}':
    'weekly tendon budget: conditioning {0}/{1}, sport {2}{3}',
  'сухожильный бюджет недели не рассчитан (эвристика лимита по уровню)':
    'weekly tendon budget not calculated (level limit heuristic)',
  'День {0}: {1} ({2}), {3} {4}, {5}, {6}{7}.': 'Day {0}: {1} ({2}), {3} {4}, {5}, {6}{7}.',
  'Цель дня: {0}.': 'Day goal: {0}.',
  'Фокус-мышцы: {0}.': 'Focus muscles: {0}.',
  'Вклад в неделю {0} ({1}): {2} из {3} недельных.': 'Contribution to week {0} ({1}): {2} of {3} weekly.',
  'Стол: {0} ({1}, холд {2}).': 'Table: {0} ({1}, hold {2}).',
  'День без стола: хват/поддержка/техника вне соревновательного стола.':
    'Day without table: grip/support/technique outside the competition table.',
  'Бюджет времени: {0}.': 'Time budget: {0}.',
  'Заметка сессии: {0}': 'Session note: {0}',
  'Цель дня: {0}. Фокус: {1}. Характер: {2}; неделя {3} ({4}).':
    'Day goal: {0}. Focus: {1}. Character: {2}; week {3} ({4}).',
  'Бюджет времени/сетов: {0}; {1}. При нехватке времени сокращайте аксессуары с конца, основные не убирайте.':
    'Time/set budget: {0}; {1}. When time is short, cut accessories from the end, do not remove the main ones.',
  'Стол и сухожилия: {0}; {1}.': 'Table and tendons: {0}; {1}.',
  'Нагрузка: {0}. RIR: {1}.': 'Load: {0}. RIR: {1}.',
  'Если болит или не готов: снизить RIR/сеты, заменить упражнение на безболезненный вариант или перенести тяжёлую сессию; при острой боли — врач (правила практики).':
    'If it hurts or you are not ready: reduce RIR/sets, swap the exercise for a pain-free option or move the heavy session; with sharp pain — see a doctor (practice rules).',
  'Начать с разминки 10–15 минут и подготовить кисть/локоть.':
    'Start with a 10–15 minute warm-up and prepare the wrist/elbow.',
  'Держать RIR по плану и остановиться при боли.': 'Keep RIR per plan and stop if pain occurs.',
  'Типовая ошибка «{0}»: {1}.': 'Typical mistake “{0}”: {1}.',
  'Делать аксессуары до основных и нарушать порядок сессии.':
    'Doing accessories before main lifts and breaking the session order.',
  'Игнорировать целевой RIR и добивать отказ.': 'Ignoring the target RIR and pushing to failure.',
  'Стол: следить за осью кисть–локоть–плечо и не дожимать через боль (наблюдательные данные о травмах плеча/локтя).':
    'Table: watch the wrist–elbow–shoulder axis and do not force through pain (observational data on shoulder/elbow injuries).',
  'Боковое давление: не максимизировать в опасной позиции (риск плеча/плечевой кости) — гейт humerus.':
    'Side pressure: do not maximize in a dangerous position (shoulder/humerus risk) — humerus gate.',
  'Hook-зона (сгибатели/пронаторы): следить за медиальным локтем и лимитом hook-cap.':
    'Hook zone (flexors/pronators): watch the medial elbow and the hook-cap limit.',
  'Изометрия: не задерживать дыхание и следить за временем холда.':
    'Isometrics: do not hold your breath and watch hold time.',
  'Делод: не превращать сессию в дополнительный объём и не делать отказные подходы.':
    'Deload: do not turn the session into extra volume and do not do failure sets.',
  'Острая боль — остановить упражнение и обратиться к врачу; план не медицинское назначение.':
    'Sharp pain — stop the exercise and see a doctor; the plan is not a medical prescription.',
  'День {0} · {1} — {2}': 'Day {0} · {1} — {2}',
  'Состав: {0}.': 'Content: {0}.',
  'Бюджет: {0}; {1}.': 'Budget: {0}; {1}.',
  'Стол: {0}.': 'Table: {0}.',
  'Делод-сессия: объём снижен, вес не растёт, без отказных подходов.':
    'Deload session: volume reduced, weight does not increase, no failure sets.',
  'Пик/тейпер: держим свежесть и специфику, не добавляем новые упражнения/PR.':
    'Peak/taper: we keep freshness and specificity, we do not add new exercises/PRs.',
  'Характер «{0}»: {1}': 'Character “{0}”: {1}',
  'Не хватает времени': 'Not enough time',
  'оставить основные упражнения и работу за столом': 'keep the main exercises and table work',
  'цель сессии важнее полного списка': 'the session goal matters more than the full list',
  'Боль или плохая готовность': 'Pain or poor readiness',
  'снизить вес и добавить 1–2 RIR': 'reduce weight and add 1–2 RIR',
  'перенести тяжёлую сессию на 24–48 ч': 'move the heavy session by 24–48 h',
  'методика сессий ARM (arm-builder / TAG_MUSCLES_ARM)': 'ARM session methodology (arm-builder / TAG_MUSCLES_ARM)',
  'состав и порядок сессии — практика проекта': 'session composition and order — project practice',
  Упражнение: 'Exercise',
  'эвристика качества недоступна (нет записи каталога — оценка по мышце и роли)':
    'quality heuristic unavailable (no catalog record — assessment by muscle and role)',
  'RIR не задан (подбирайте по самочувствию)': 'RIR not set (pick by feel)',
  'по самочувствию': 'by feel',
  'без акцента': 'no emphasis',
  'изометрия (время по подходу)': 'isometric (time per set)',
  '{0} × {1}, {2}, отдых {3}': '{0} × {1}, {2}, rest {3}',
  'работа на {0}': 'work for {0}',
  'включено в сессию «{0}» ({1}) под цель плана «{2}»': 'included in session “{0}” ({1}) for plan goal “{2}”',
  'каталог ARM / практика': 'ARM catalog / practice',
  'Роль: {0} — {1}. {2}': 'Role: {0} — {1}. {2}',
  снаряд: 'implement',
  'Нет оборудования ({0}) или упражнение недоступно': 'No equipment ({0}) or exercise unavailable',
  'варианты из каталога ARM (canReplace / та же семья или мышца)':
    'options from the ARM catalog (canReplace / same family or muscle)',
  'вариант той же мышцы из каталога ARM под доступный инвентарь':
    'alternative of the same muscle from the ARM catalog for available equipment',
  'подбор по доступному инвентарю': 'selection by available equipment',
  'Боль, красный флаг или травма': 'Pain, red flag or injury',
  'снизить диапазон/вес или заменить на безболезненную изометрию':
    'reduce range/weight or swap for a pain-free isometric',
  'при острой боли — обратиться к врачу': 'with sharp pain — see a doctor',
  'Высокая нагрузка на суставы по эвристике каталога — следите за болью и техникой.':
    'High joint load per catalog heuristic — monitor pain and technique.',
  'Средняя нагрузка на суставы по эвристике каталога — контроль техники и боли.':
    'Moderate joint load per catalog heuristic — control technique and pain.',
  'Технически требовательное упражнение — не гнать вес в ущерб технике.':
    'Technically demanding exercise — do not chase weight at the expense of technique.',
  'Изометрия: не задерживать дыхание, следить за временем холда и болью.':
    'Isometrics: do not hold your breath, watch hold time and pain.',
  'Делод-неделя: не добавлять отказные подходы и лишний вес.': 'Deload week: do not add failure sets and extra weight.',
  'Пик/тейпер: не делать PR и не добавлять новые упражнения.':
    'Peak/taper: do not attempt PRs and do not add new exercises.',
  'Торопиться с весом в технически сложном упражнении': 'Rushing weight in a technically difficult exercise',
  'Нарушать дыхание/темп и добивать отказ вопреки RIR': 'Breaking breathing/tempo and pushing to failure against RIR',
  'Контроль амплитуды без рывка': 'Range-of-motion control without jerking',
  'Держать технику под контролем': 'Keep technique under control',
  'эвристика качества ARM (SFR/tier)': 'ARM quality heuristic (SFR/tier)',
  'эвристика, не медицинская норма': 'heuristic, not a medical norm',
  'Почему здесь: {0} Роль — {1}; сессия «{2}» ({3}); неделя {4} ({5}); цель плана «{6}», техника «{7}».':
    'Why here: {0} Role — {1}; session “{2}” ({3}); week {4} ({5}); plan goal “{6}”, technique “{7}”.',
  'Выбор: {0}. {1}. Оборудование: {2}.{3}': 'Selection: {0}. {1}. Equipment: {2}.{3}',
  'Дозировка: {0}; темп {1}; холд: {2}{3}.': 'Dosage: {0}; tempo {1}; hold: {2}{3}.',
  'Нагрузка: {0}.': 'Load: {0}.',
  'Техника: {0}.{1}': 'Technique: {0}.{1}',
  'Ошибки: {0}.': 'Mistakes: {0}.',
  'Роль: {0}; сессия «{1}» ({2}), неделя {3} ({4}).': 'Role: {0}; session “{1}” ({2}), week {3} ({4}).',
  'Закрывает {0}: {1}': 'Covers {0}: {1}',
  'Слабая точка «{0}» — упражнение усиливает это направление.':
    'Weak point “{0}” — the exercise strengthens this direction.',
  'Стиль «{0}»: упражнение соответствует характеру дня ({1}) и цели плана.':
    'Style “{0}”: the exercise matches the day character ({1}) and the plan goal.',
  'Дозировка: {0}; {1}.': 'Dosage: {0}; {1}.',
  'Роль: {0}; мышца: {1}; характер дня: {2}.': 'Role: {0}; muscle: {1}; day character: {2}.',
  'Что развивает: {0}': 'What it develops: {0}',
  'Зачем: {0}': 'Why: {0}',
  'Эвристика качества: {0}': 'Quality heuristic: {0}',
  'Дозировка: {0}.': 'Dosage: {0}.',
  'Источник в плане: {0}.': 'Source in the plan: {0}.',
  'Растянутая фаза: {0}.': 'Stretched phase: {0}.',
  'Пиковое сокращение: {0}.': 'Peak contraction: {0}.',
  '{0} — {1} на {2}': '{0} — {1} on {2}',
  'Цель объёма (MEV / MAV / MRV)': 'Volume goal (MEV / MAV / MRV)',
  'Выбирает, к какой границе объёма стремится план: минимум эффективного, середина или потолок восстановления.':
    'Chooses which volume boundary the plan aims for: minimum effective, middle or recovery ceiling.',
  'volumeGoal задаёт целевой объём недельных подходов: MEV — минимальный эффективный, MAV — середина/адаптивный оптимум, MRV — максимальный восстановимый.':
    'volumeGoal sets the target weekly set volume: MEV — minimum effective, MAV — middle/adaptive optimum, MRV — maximum recoverable.',
  'Числа MEV/MAV/MRV в движке — практика/эвристика проекта, не медицинская норма; при плохом восстановлении или боли выбирайте ниже.':
    'MEV/MAV/MRV numbers in the engine are project practice/heuristic, not a medical norm; with poor recovery or pain choose lower.',
  'MEV — нижняя граница, MAV — середина, MRV — верхний потолок.':
    'MEV — lower boundary, MAV — middle, MRV — upper ceiling.',
  'Объёмы — ориентиры/эвристика, не РКИ-норма по армрестлингу.':
    'Volumes are guides/heuristic, not an RCT norm for armwrestling.',
  'Поле входит в inputRefs объяснений плана по объёму и недель.':
    'The field is included in the inputRefs of plan explanations for volume and weeks.',
  'MRV без восстановления повышает риск перегруза.': 'MRV without recovery increases the risk of overload.',
  'При боли/красной готовности объём снижают (практика).': 'With pain/red readiness volume is reduced (practice).',
  'Уровень подготовки': 'Training level',
  'Определяет базовые MEV/MAV/MRV, лимиты сухожилий, сложность упражнений и длительность делода.':
    'Determines the base MEV/MAV/MRV, tendon limits, exercise complexity and deload duration.',
  'Уровень (beginner/intermediate/advanced/enhanced) меняет стартовые лендмарки объёма, сухожильный лимит и допустимую сложность упражнений.':
    'Level (beginner/intermediate/advanced/enhanced) changes the starting volume landmarks, tendon limit and allowed exercise complexity.',
  'Это классификация движка (практика/эвристика), а не медицинская оценка; при сомнениях выбирайте более консервативный уровень.':
    'This is an engine classification (practice/heuristic), not a medical assessment; when in doubt choose a more conservative level.',
  'Цель плана': 'Plan goal',
  'Задаёт распределение фаз (накопление/интенсификация/пик/делод) и акценты объёма.':
    'Sets the phase distribution (accumulation/intensification/peak/deload) and volume emphasis.',
  'Цель (strength, peaking, hypertrophy, endurance, maintenance) определяет фазовую карту, долю объёма и близость к отказу.':
    'Goal (strength, peaking, hypertrophy, endurance, maintenance) determines the phase map, volume share and proximity to failure.',
  'Например, peaking ведёт к фазе пика и тейперу, hypertrophy — к большему объёму; конкретные числа — практика проекта.':
    'For example, peaking leads to the peak phase and taper, hypertrophy — to more volume; specific numbers are project practice.',
  'Техника / стиль (hook, toproll, press, balanced)': 'Technique / style (hook, toproll, press, balanced)',
  'Влияет на подбор упражнений, углов и приоритет мышц под соревновательный вектор.':
    'Affects exercise and angle selection and muscle priorities for the competition vector.',
  'Техника задаёт соревновательный вектор: hook (супинация + cup, медиальный локоть), toproll (пронация/risers), press (боковое давление/корпус) или balanced.':
    'Technique sets the competition vector: hook (supination + cup, medial elbow), toproll (pronation/risers), press (side pressure/torso) or balanced.',
  'Движок использует стиль как фильтр/приоритет упражнений и углов; при hook растёт внимание к локтю (hook-cap), при press — к плечу/оси.':
    'The engine uses the style as a filter/priority for exercises and angles; with hook, attention to the elbow grows (hook-cap), with press — to the shoulder/axis.',
  'Фокус хвата': 'Grip focus',
  'Приоритет хвата: поддержка, щипок, дробление или хаб.': 'Grip priority: support, pinch, crush or hub.',
  'gripFocus выбирает приоритетную семью хвата (support/pinch/crush/hub) для упражнений и объёма. Это практическая настройка движка;':
    'gripFocus selects the priority grip family (support/pinch/crush/hub) for exercises and volume. This is a practical engine setting;',
  'конкретные снаряды и лестница имплементов — в соответствующих терминах глоссария.':
    'specific implements and the implement ladder are in the corresponding glossary terms.',
  'Снаряд хвата': 'Grip implement',
  'Конкретный имплемент (RT, Axle, Saxon, Hub, CoC и др.) для приоритета в пулах хвата.':
    'A specific implement (RT, Axle, Saxon, Hub, CoC, etc.) for priority in grip pools.',
  'gripImplement задаёт снаряд, вокруг которого строится приоритет в упражнениях хвата (RT, Axle, Saxon, Hub, Pinch Block, CoC и др.).':
    'gripImplement sets the implement around which priority in grip exercises is built (RT, Axle, Saxon, Hub, Pinch Block, CoC, etc.).',
  'В плане это отражается в rationale и подборе вариантов; веса и нормативы — ориентиры платформы, не универсальные WR.':
    'In the plan this is reflected in the rationale and option selection; weights and standards are platform guides, not universal WRs.',
  'workMax — рабочие максимумы': 'workMax — working maxes',
  'Опорные веса (кг) по мышцам/упражнениям для расчёта процентов нагрузки.':
    'Reference weights (kg) by muscle/exercise for calculating load percentages.',
  'workMax — рабочий максимум, от которого считаются проценты в подходах. Если он не задан, веса в плане становятся ориентирами (оценка/estimate)':
    'workMax is the working maximum from which set percentages are calculated. If it is not set, plan weights become guides (estimate)',
  'и помечаются в комментариях; после калибровки/ввода факта план пересобирают.':
    'and are flagged in comments; after calibration/entering actuals the plan is rebuilt.',
  'Без workMax веса — только ориентир, а не точный расчёт.':
    'Without workMax weights are only a guide, not an exact calculation.',
  'workMax по упражнению': 'workMax per exercise',
  'Индивидуальный рабочий максимум для конкретного exerciseId (перекрывает workMax мышцы).':
    'Individual working maximum for a specific exerciseId (overrides the muscle workMax).',
  'workMaxByExercise задаёт максимум для конкретного упражнения по его id. Он приоритетнее мышцевого workMax и влияет на расчёт веса именно этого упражнения;':
    'workMaxByExercise sets the maximum for a specific exercise by its id. It takes priority over the muscle workMax and affects the weight calculation of that exact exercise;',
  'если значение не задано, используется workMax мышцы или вес-ориентир.':
    'if the value is not set, the muscle workMax or a guide weight is used.',
  'Калибровка workMax': 'workMax calibration',
  'Замеры (подходы/холды) для оценки рабочих максимумов.': 'Measurements (sets/holds) to estimate working maximums.',
  'Калибровка — список замеров (упражнение, вес, повторы, RIR или холд), по которым движок оценивает workMax.':
    'Calibration is a list of measurements (exercise, weight, reps, RIR or hold) from which the engine estimates workMax.',
  'Оценка приблизительна (e1RM-подходы), поэтому после ввода факта план пересобирают; неделя 1 может быть калибровочной.':
    'The estimate is approximate (e1RM sets), so after entering actuals the plan is rebuilt; week 1 may be calibration.',
  'Неделя 1 — калибровочная': 'Week 1 is calibration',
  'Включает тестовый блок в первую неделю: workMax ещё не задан, веса — ориентиры.':
    'Includes a test block in the first week: workMax is not set yet, weights are guides.',
  'calibrationPending делает неделю 1 калибровочной: в план вставляется тестовый блок, а веса до ввода факта остаются ориентирами.':
    'calibrationPending makes week 1 calibration: a test block is inserted into the plan, and weights remain guides until actuals are entered.',
  'После выполнения тестов введите результат в калибровку и пересоберите план.':
    'After completing the tests, enter the result into calibration and rebuild the plan.',
  'Разгон объёма (load ramp / volumeRamp)': 'Volume ramp (load ramp / volumeRamp)',
  'Как быстро объём выходит на цель: стандартно, с предзагрузкой или ровно.':
    'How quickly volume reaches the target: standard, preloaded or flat.',
  'loadRamp/volumeRamp задаёт форму выхода на целевой объём: standard — постепенный разгон, preloaded — старт с предзагрузкой, flat — ровно.':
    'loadRamp/volumeRamp sets the shape of reaching target volume: standard — gradual ramp, preloaded — start with preload, flat — flat.',
  'Правило практики: резкий скачок объёма повышает риск перегруза, поэтому разгон консервативнее.':
    'Practice rule: a sharp volume jump increases the risk of overload, so the ramp is more conservative.',
  'Разгон объёма (volumeRamp)': 'Volume ramp (volumeRamp)',
  'Форма выхода на целевой объём по неделям (standard / preloaded / flat).':
    'Shape of reaching target volume by weeks (standard / preloaded / flat).',
  'volumeRamp управляет тем, как недельный объём выходит на цель: постепенно, с предзагрузкой или ровно. Это настройка практики;':
    'volumeRamp controls how weekly volume reaches the target: gradually, with preload or flat. This is a practice setting;',
  'при боли/плохой готовности разгон стоит делать консервативнее.':
    'with pain/poor readiness the ramp should be more conservative.',
  'ACWR — острое/хроническое отношение нагрузки': 'ACWR — acute/chronic load ratio',
  'Сигнал резкого скачка нагрузки; danger снижает объём первых недель.':
    'A signal of a sharp load spike; danger reduces volume in the first weeks.',
  'ACWR сравнивает последнюю нагрузку с хронической базой. В ARM-движке высокий ACWR (danger) снижает объём первых двух недель — это практика/эвристика,':
    'ACWR compares recent load with the chronic base. In the ARM engine high ACWR (danger) reduces volume in the first two weeks — this is practice/heuristic,',
  'а не диагноз; пороги служат ориентиром для осторожности.':
    'not a diagnosis; thresholds serve as a guide for caution.',
  'ACWR — эвристика, не прогноз травмы и не диагноз.': 'ACWR is a heuristic, not an injury forecast or a diagnosis.',
  'ACWR (число)': 'ACWR (number)',
  'Явное значение отношения нагрузки для адаптивного тейпера/готовности.':
    'Explicit load ratio value for adaptive taper/readiness.',
  'acwrRatio — явное значение ACWR из UI/хаба; оно не пересчитывается из дневника и используется как вход адаптивного тейпера.':
    'acwrRatio is an explicit ACWR value from the UI/hub; it is not recalculated from the diary and is used as an adaptive taper input.',
  'Высокое значение — повод снизить объём/удлинить разгрузку (практика).':
    'A high value is a reason to reduce volume/extend the deload (practice).',
  'ACWR danger по мышцам': 'ACWR danger by muscle',
  'Список мышц с опасным ACWR: объём снижается в первые недели.':
    'List of muscles with dangerous ACWR: volume is reduced in the first weeks.',
  'acwrDangerMuscles перечисляет канонические ARM-мышцы, по которым из хаба пришёл опасный ACWR. Движок снижает их объём в первые две недели (практика),':
    'acwrDangerMuscles lists the canonical ARM muscles for which a dangerous ACWR came from the hub. The engine reduces their volume in the first two weeks (practice),',
  'а в rationale появляется честная строка.': 'and an honest line appears in the rationale.',
  'RIR — повторы в запасе': 'RIR — reps in reserve',
  'Целевой запас до отказа: RIR 2 — два повтора в запасе.':
    'Target reserve before failure: RIR 2 — two reps in reserve.',
  'RIR задаёт, насколько близко к отказу выполняются рабочие подходы. В ARM-плане RIR — ориентир для подбора веса и авторегуляции;':
    'RIR sets how close to failure working sets are performed. In the ARM plan RIR is a guide for weight selection and autoregulation;',
  'в опасных позициях (стол, боковое давление, hook) подходы с запасом — практика безопасности.':
    'in dangerous positions (table, side pressure, hook) sets with reserve are a safety practice.',
  'RIR по карте RPE': 'RIR per RPE map',
  'Пересчёт RPE → RIR по шкале StrengthLog для недель блока.':
    'RPE → RIR conversion per the StrengthLog scale for the block weeks.',
  'rpeParity включает соответствие RPE/RIR по карте StrengthLog (практика проекта). Это упрощает перенос тренировок, но не делает RIR точным измерением:':
    'rpeParity enables RPE/RIR mapping per the StrengthLog map (project practice). This simplifies transferring workouts, but does not make RIR an exact measurement:',
  'субъективная оценка смещена.': 'subjective assessment is biased.',
  'Готовность (green / yellow / red)': 'Readiness (green / yellow / red)',
  'Светофор восстановления: red делает первую неделю разгрузочной.':
    'Recovery traffic light: red makes the first week a deload.',
  'readinessStatus — сводная оценка готовности. Red в движке включает разгрузочную первую неделю (практика авторегуляции); yellow применяется только по opt-in':
    'readinessStatus is a summary readiness assessment. Red in the engine enables a deload first week (autoregulation practice); yellow is applied only by opt-in',
  'и честно помечается. Это правило практики, не медицинская оценка.':
    'and is honestly flagged. This is a practice rule, not a medical assessment.',
  'HRV (мс)': 'HRV (ms)',
  'Вариабельность сердечного ритма как вход множителя восстановления.':
    'Heart rate variability as a recovery multiplier input.',
  'hrvMs — замер вариабельности сердечного ритма (мс), который вместе со сном и стрессом влияет на множитель восстановления.':
    'hrvMs is a heart rate variability measurement (ms) that, together with sleep and stress, affects the recovery multiplier.',
  'Один замер — не диагноз; смотрите на тренд и контекст.':
    'A single measurement is not a diagnosis; look at the trend and context.',
  'Сон (часы)': 'Sleep (hours)',
  'Длительность сна как фактор восстановления и объёма.': 'Sleep duration as a recovery and volume factor.',
  'sleepHours влияет на множитель восстановления: недосып снижает переносимый объём. Правило практики — консервативно снижать нагрузку при плохом сне,':
    'sleepHours affects the recovery multiplier: sleep deficit reduces tolerable volume. The practice rule is to conservatively reduce load with poor sleep,',
  'а не «догонять» объём; конкретные пороги — эвристика движка.':
    'not to “catch up” on volume; specific thresholds are an engine heuristic.',
  'Уровень стресса': 'Stress level',
  'Субъективный стресс как фактор восстановления.': 'Subjective stress as a recovery factor.',
  'stressLevel учитывается в множителе восстановления вместе со сном и HRV. Это практический вход, а не медицинская шкала;':
    'stressLevel is taken into account in the recovery multiplier together with sleep and HRV. This is a practical input, not a medical scale;',
  'при высоком стрессе объём/интенсивность разумно снизить.':
    'with high stress it is reasonable to reduce volume/intensity.',
  'Травмы и ограничения': 'Injuries and restrictions',
  'Список травм: исключение, % объёма/веса, лимит повторов.':
    'List of injuries: exclusion, % of volume/weight, rep limit.',
  'injuries задаёт ограничения по мышце/зоне: упражнение можно исключить, урезать объём/вес или ограничить повторы.':
    'injuries sets restrictions by muscle/zone: an exercise can be excluded, volume/weight cut or reps limited.',
  'Гейты — практика безопасности; при острой травме или переломе план не применяется до допуска врача.':
    'Gates are a safety practice; with an acute injury or fracture the plan is not applied until a doctor clears it.',
  'Травма — не повод тренироваться через боль: сначала врач/допуск.':
    'Injury is not a reason to train through pain: doctor/clearance first.',
  'Боль-монитор 24/48 ч': '24/48 h pain monitor',
  'Отметки боли после нагрузки; вердикт stop/deload → разгрузка.':
    'Pain logs after load; verdict stop/deload → deload.',
  'painMonitor оценивает динамику боли через 24 и 48 часов после нагрузки (правило прогрессии, не диагноз).':
    'painMonitor evaluates pain dynamics 24 and 48 hours after load (progression rule, not a diagnosis).',
  'Вердикт stop/deload делает первую неделю разгрузочной; caution добавляет честную строку без изменения плана; острая боль — врач.':
    'Verdict stop/deload makes the first week a deload; caution adds an honest line without changing the plan; sharp pain — see a doctor.',
  'Возврат к нагрузке': 'Return to load',
  'Фазы и верхние границы веса/RIR/холда после перерыва/травмы.':
    'Phases and upper limits of weight/RIR/hold after a break/injury.',
  'returnToLoad применяет верхние границы (вес % workMax, минимальный RIR, максимальный холд) на все недели.':
    'returnToLoad applies upper limits (weight % workMax, minimum RIR, maximum hold) to all weeks.',
  'Это практика/эвристика проекта, а не медицинское назначение; допуск после травмы — решение врача.':
    "This is project practice/heuristic, not a medical prescription; clearance after injury is a doctor's decision.",
  'Границы возврата — не лечение и не допуск: при травме решает врач.':
    'Return limits are not treatment or clearance: with an injury the doctor decides.',
  'Длительность плана (недели)': 'Plan duration (weeks)',
  'Число недель задаёт фазы, блоки, делоды и окна пиков.':
    'The number of weeks sets the phases, blocks, deloads and peak windows.',
  'weeks — длина мезоцикла в неделях. От неё зависят распределение фаз, число делодов и возможность мульти-пиков;':
    'weeks is the mesocycle length in weeks. Phase distribution, number of deloads and the possibility of multi-peaks depend on it;',
  'конкретная раскладка — правила периодизации проекта (практика).':
    'the specific layout is project periodization rules (practice).',
  'Дней в неделю': 'Days per week',
  'Желаемая частота тренировок; сверяется со сплитом.': 'Desired training frequency; checked against the split.',
  'daysPerWeek задаёт желаемое число тренировочных дней; если оно сильно расходится со сплитом, движок добавляет честную строку в rationale.':
    'daysPerWeek sets the desired number of training days; if it differs greatly from the split, the engine adds an honest line to the rationale.',
  'Частота — практический выбор под время/восстановление, а не «обязательная норма 2×».':
    'Frequency is a practical choice for time/recovery, not a “mandatory 2× norm”.',
  'Сплит (паттерн недели)': 'Split (week pattern)',
  'Расписание сессий по дням: стол, хват, техника, поддержка.':
    'Schedule of sessions by day: table, grip, technique, support.',
  'patternId выбирает паттерн сплита ARM: сколько сессий в неделю и какие теги (TableHeavy, GripHeavy, Support и т.д.).':
    'patternId selects the ARM split pattern: how many sessions per week and which tags (TableHeavy, GripHeavy, Support, etc.).',
  'Сессии и их порядок объясняются на уровне недели/сессии; сплит — практическая структура, а не доказанная норма.':
    'Sessions and their order are explained at the week/session level; the split is a practical structure, not a proven norm.',
  'Стиль прогрессии': 'Progression style',
  'Как растёт нагрузка: auto/linear/double/wave и др.': 'How load grows: auto/linear/double/wave, etc.',
  'progressionStyle задаёт правило прогресса: линейная ставка %/нед, double progression (повторы в блоке, вес между блоками), wave (волна недель) или авто.':
    'progressionStyle sets the progress rule: linear rate %/wk, double progression (reps within block, weight between blocks), wave (wave of weeks) or auto.',
  'В делод и пик веса не повышаются; конкретные шаги — практика проекта.':
    'In deload and peak weights are not increased; specific steps are project practice.',
  'Стратегия нагрузки': 'Load strategy',
  'Способ дозирования: линейно, double, wave, по RPE и др.': 'Dosing method: linear, double, wave, by RPE, etc.',
  'loadStrategy — вход v2, который сводится к стилю прогрессии/дозирования (linear, double_progression, wave, rpe_based, top_set_backoff, mixed_weekly).':
    'loadStrategy is a v2 input that reduces to the progression/dosing style (linear, double_progression, wave, rpe_based, top_set_backoff, mixed_weekly).',
  'Правила остаются практикой проекта; при сомнениях выбирайте более консервативный вариант.':
    'The rules remain project practice; when in doubt choose the more conservative option.',
  'Тест-неделя каждые N недель': 'Test week every N weeks',
  'Периодичность тестовой недели; 0/пусто — выключено.': 'Frequency of the test week; 0/empty — disabled.',
  'testWeekEvery вставляет тестовую неделю каждые N недель (тестовые упражнения для сверки workMax/прогресса).':
    'testWeekEvery inserts a test week every N weeks (test exercises to verify workMax/progress).',
  'Тест-неделя — не соревновательный пик; её состав и интервал — практика проекта.':
    'A test week is not a competition peak; its content and interval are project practice.',
  'PED-дозы (контекст)': 'PED doses (context)',
  'Заявленные препараты/дозы учитываются только как контекст восстановления, без назначений.':
    'Declared drugs/doses are taken into account only as recovery context, without prescriptions.',
  'pedDoses — декларативные данные о препаратах и дозах. Приложение не назначает и не корректирует их: они могут влиять лишь на множитель восстановления/объёма':
    'pedDoses are declarative data about drugs and doses. The app does not prescribe or adjust them: they can only affect the recovery/volume multiplier',
  'и честные предупреждения. Решения по препаратам — только с врачом; см. вред-редукцию и дисклеймер.':
    'and honest warnings. Decisions about drugs are only with a doctor; see harm reduction and disclaimer.',
  'Приложение не выдаёт протоколы и дозы; самолечение опасно.':
    'The app does not issue protocols or doses; self-medication is dangerous.',
  'PED-контекст': 'PED context',
  'Фарма-статус как фактор восстановления/планирования без пропаганды и схем.':
    'Pharma status as a recovery/planning factor without promotion or protocols.',
  'pedContext агрегирует статус/препараты для честного учёта восстановления и рисков. Это не рекомендация и не пропаганда:':
    'pedContext aggregates status/drugs for honest accounting of recovery and risks. This is not a recommendation or promotion:',
  'приложение не назначает запрещённые вещества и не заменяет врача; см. дисклеймер и вред-редукцию.':
    'the app does not prescribe banned substances and does not replace a doctor; see disclaimer and harm reduction.',
  'Фаза фарма-статуса': 'Pharma status phase',
  'off / on_course / cruise / trt / pct / unknown — контекст восстановления.':
    'off / on_course / cruise / trt / pct / unknown — recovery context.',
  'pharmaPhase описывает фазу (вне курса, на курсе, cruise, TRT, PCT) для учёта восстановления и предупреждений.':
    'pharmaPhase describes the phase (off cycle, on cycle, cruise, TRT, PCT) for recovery accounting and warnings.',
  'Приложение не назначает и не ведёт терапию; любые решения — с врачом. При острой боли/тревожных симптомах — медицинская помощь.':
    'The app does not prescribe or manage therapy; any decisions are with a doctor. With sharp pain/alarming symptoms — seek medical care.',
  'Статус PED-декларации': 'PED declaration status',
  'none / declared / declined — спрашивали ли и что ответил атлет.':
    'none / declared / declined — whether the athlete was asked and what they answered.',
  'pedStatus фиксирует, декларировал ли пользователь фарма-контекст (declared), отказался (declined) или статус none.':
    'pedStatus records whether the user declared the pharma context (declared), declined (declined) or the status is none.',
  'Отказ не блокирует план; при декларации показываются дисклеймер и осторожные поправки восстановления без назначений.':
    'Declining does not block the plan; when declared, a disclaimer and cautious recovery adjustments without prescriptions are shown.',
  Спарринг: 'Sparring',
  'Тренировочные схватки: интенсивность, разница в весе, число в неделю.':
    'Practice bouts: intensity, weight difference, number per week.',
  'sparring задаёт параметры практических схваток (интенсивность 70/90/100%, разница с партнёром, число сессий).':
    'sparring sets the parameters of practice bouts (intensity 70/90/100%, difference with the partner, number of sessions).',
  '100% спарринг не ставится каждую неделю и особенно в делод/пик — это практика безопасности.':
    '100% sparring is not scheduled every week and especially not in deload/peak — this is a safety practice.',
  '100% спарринг в делод/пике и при плохой готовности — лишний риск.':
    '100% sparring in deload/peak and with poor readiness is extra risk.',
  'Contest-sim (симуляция старта)': 'Contest-sim (start simulation)',
  'Перестраивает последнюю неделю в генеральную репетицию.': 'Rebuilds the last week into a dress rehearsal.',
  'contestSim включает симуляцию соревновательной недели: специфика старта, режим попыток, без лишнего объёма.':
    'contestSim enables competition-week simulation: start specificity, attempt mode, without extra volume.',
  'Это практика проекта; полные правила события (WAF/AUSA) — в глоссарии и arm-rulebook.':
    'This is project practice; full event rules (WAF/AUSA) are in the glossary and arm-rulebook.',
  'Формат серии схваток: больше выносливости и смен тактики.':
    'Series-of-bouts format: more endurance and tactic switches.',
  'supermatch включает подготовку к серии из нескольких схваток (best-of-5/6): акцент на выносливость, восстановление между подходами и повторные старты.':
    'supermatch enables preparation for a series of several bouts (best-of-5/6): emphasis on endurance, recovery between sets and repeated starts.',
  'Правила формата уточняются у организаторов; движок учитывает режим как практику.':
    'Format rules are clarified with the organizers; the engine treats the mode as practice.',
  'Ожидается судейский ремень': 'Referee strap expected',
  'Заранее готовит ремень-сессии и технику в ремне.': 'Prepares strap sessions and strap technique in advance.',
  'strapExpected планирует работу в судейском ремне: изометрия, containment, вектор как в борьбе.':
    'strapExpected plans work in the referee strap: isometrics, containment, vector as in a bout.',
  'Ремень — штатный сценарий после срыва хвата (WAF §8.5), а отказ вязаться — фол; поэтому техника ремня тренируется заранее.':
    'The strap is a standard scenario after a grip slip (WAF §8.5), and refusing to strap is a foul; therefore strap technique is trained in advance.',
  'Режим планировщика': 'Planner mode',
  'fast / standard / pro — глубина объяснений и детализация.': 'fast / standard / pro — explanation depth and detail.',
  'mode задаёт глубину подачи: Fast — короткие объяснения (цель, путь, ключевое ограничение), Standard — основные пункты, PRO — полные объяснения, inputRefs и источники.':
    'mode sets the depth of presentation: Fast — short explanations (goal, path, key limitation), Standard — main points, PRO — full explanations, inputRefs and sources.',
  'На состав плана режим не должен влиять скрытно: различия только в представлении.':
    'The mode must not secretly affect plan composition: differences are only in presentation.',
  'Путь сборки плана': 'Plan build path',
  'ready (готовая программа) или data (генерация по данным).':
    'ready (ready-made program) or data (data-driven generation).',
  'path выбирает путь: готовая программа (ready, с provenance/faithful/adapt) или генерация по данным (data).':
    'path selects the path: ready-made program (ready, with provenance/faithful/adapt) or data-driven generation (data).',
  'Оба пути дают объяснения; для ready указываются программа и режим адаптации.':
    'Both paths give explanations; for ready the program and adaptation mode are specified.',
  'Уровень детализации объяснений': 'Explanation detail level',
  'brief / standard / full — сколько текста показывать.': 'brief / standard / full — how much text to show.',
  'explanationLevel управляет глубиной показа: brief — короткие тезисы, standard — основные блоки, full — полные объяснения с источниками.':
    'explanationLevel controls display depth: brief — short points, standard — main blocks, full — full explanations with sources.',
  'Содержание и id объяснений не меняются от уровня.':
    'The content and ids of explanations do not change with the level.',
  'Лимит длительности сессии': 'Session duration limit',
  'Верхняя граница времени сессии (мин) для бюджета упражнений.':
    'Upper bound of session time (min) for the exercise budget.',
  'maxSessionMinutes ограничивает время сессии: движок учитывает его при составе/подборе упражнений.':
    'maxSessionMinutes limits session time: the engine takes it into account when composing/selecting exercises.',
  'Если оценка длительности превышает лимит, в объяснении сессии появляется подсказка сократить аксессуары.':
    'If the estimated duration exceeds the limit, a hint to cut accessories appears in the session explanation.',
  'Вход влияет на объяснения через inputRefs ({0}).': 'The input affects explanations via inputRefs ({0}).',
  'Поле входит в inputRefs объяснений и влияет на сборку плана.':
    'The field is included in the explanation inputRefs and affects plan build.',
  'Значение по умолчанию — практика движка; при сомнениях выбирайте консервативно.':
    'The default value is engine practice; when in doubt choose conservatively.',
  'Менять поле, не пересобрав план и не проверив объяснения.':
    'Changing the field without rebuilding the plan and checking explanations.',
  'После изменения поля пересоберите план.': 'After changing the field, rebuild the plan.',
  'влияет на подбор веса/процентов и границ нагрузки': 'affects weight/percentage selection and load limits',
  'влияет на целевые сеты/лимиты, если поле про объём': 'affects target sets/limits if the field is about volume',
  'см. правило влияния в тексте поля': 'see the impact rule in the field text',
  'влияет на RIR-коридор, если поле про усилие/готовность':
    'affects the RIR corridor if the field is about effort/readiness',
  'влияет на холд/изометрию, если поле про время/возврат': 'affects hold/isometrics if the field is about time/return',
  'При изменении поля план пересобирается; объяснения и inputRefs пересчитываются.':
    'When the field changes, the plan is rebuilt; explanations and inputRefs are recalculated.',
  'Нужно другое значение': 'Need a different value',
  'изменить поле и пересобрать план': 'change the field and rebuild the plan',
  'проверить объяснения с этим inputRef': 'check explanations with this inputRef',
  'объяснения обновятся детерминированно': 'explanations update deterministically',
  'методика ARM (arm-methodology.ts) / подсказка поля': 'ARM methodology (arm-methodology.ts) / field hint',
  'практика/эвристика проекта; источники — в объяснениях плана':
    'project practice/heuristic; sources — in the plan explanations',
  'Поле «{0}»: {1}': 'Field “{0}”: {1}',
  '{0} Поле «{1}» влияет на решения движка; значение по умолчанию — практика проекта.':
    '{0} Field “{1}” affects engine decisions; the default value is project practice.',
  'Термин: {0}': 'Term: {0}',
  'Поле входит во входы плана и объясняется через глоссарий.':
    'The field is part of the plan inputs and is explained via the glossary.',
  'см. определение термина': 'see the term definition',
  'При изменении поля план пересобирается; объяснения пересчитываются.':
    'When the field changes, the plan is rebuilt; explanations are recalculated.',
  'объяснения обновятся': 'explanations will update',
  'Значение по умолчанию — практика проекта, не медицинская норма.':
    'The default value is project practice, not a medical norm.',
  'Менять поле без пересбора и проверки объяснений.':
    'Changing the field without rebuilding and checking explanations.',
  'Сверяйтесь с определением термина в глоссарии.': 'Check the term definition in the glossary.',
  'глоссарий ARM': 'ARM glossary',
  'Поле «{0}» — как оно влияет на план': 'Field “{0}” — how it affects the plan',
  'Подсказка по полю «{0}»: значение входит во входы плана и меняет связанные объяснения.':
    'Hint for field “{0}”: the value is part of the plan inputs and changes related explanations.',
  'Поле «{0}» участвует в сборке плана ARM. Изменение значения пересчитывает объяснения, где оно указано в inputRefs;':
    'Field “{0}” participates in ARM plan build. Changing the value recalculates explanations where it is listed in inputRefs;',
  'конкретные числа и правила — в разделе «Объяснения и источники» (arm-methodology.ts).':
    'specific numbers and rules are in the “Explanations and sources” section (arm-methodology.ts).',
  'Поле: {0}.': 'Field: {0}.',
  'Если значение не задано, действует дефолт движка/практика проекта.':
    'If the value is not set, the engine default/project practice applies.',
  'Поле влияет на решения движка и отображается в inputRefs.':
    'The field affects engine decisions and is shown in inputRefs.',
  'см. объяснения плана/упражнений': 'see plan/exercise explanations',
  'см. объяснения плана/недель': 'see plan/week explanations',
  'см. объяснения упражнений': 'see exercise explanations',
  'Связанные: {0}': 'Related: {0}',
  'Источник: {0}': 'Source: {0}',
  'Термин встречается в объяснениях ARM и доступен из глоссария.':
    'The term appears in ARM explanations and is available from the glossary.',
};

export default DICT;
