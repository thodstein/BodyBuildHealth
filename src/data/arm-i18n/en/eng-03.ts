/** ARM EN словарь — партиция eng-03. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'arm-rulebook.ts (снимки WAF 2026 / Armlifting USA General Rules)':
    'arm-rulebook.ts (WAF 2026 snapshots / Armlifting USA General Rules)',
  'arm-methodology.ts (практика/эвристика; уровни доказательности — в тексте принципов)':
    'arm-methodology.ts (practice/heuristic; evidence levels — in the text of the principles)',
  'методика ARM: arm-builder.engine.ts / arm-periodization.engine.ts':
    'ARM methodology: arm-builder.engine.ts / arm-periodization.engine.ts',
  'MEV — минимальный эффективный объём': 'MEV — minimum effective volume',
  'Нижняя граница недельных подходов, с которой начинается рост адаптации.':
    'The lower bound of weekly sets at which adaptation growth begins.',
  'MEV (minimum effective volume) — минимум рабочих подходов на мышцу в неделю, ниже которого стимул считают недостаточным.':
    'MEV (minimum effective volume) — minimum working sets per muscle per week, below which the stimulus is considered insufficient.',
  'В ARM-плане MEV двигает нижний клэмп цели и MEV-floor финализатора; значения — ориентир проекта (практика/эвристика),':
    "In the ARM plan, MEV moves the target lower clamp and the finalizer's MEV-floor; the values are a project guideline (practice/heuristic),",
  'а не измеренная норма для армрестлинга.': 'not a measured standard for armwrestling.',
  'MAV — максимальный адаптивный объём': 'MAV — maximum adaptive volume',
  'Зона объёма, где стимул ещё растёт без непомерной усталости.':
    'The volume zone where the stimulus still grows without excessive fatigue.',
  'MAV (maximum adaptive volume) — середина шкалы объёма между MEV и MRV: ориентир, вокруг которого план собирает':
    'MAV (maximum adaptive volume) — the middle of the volume scale between MEV and MRV: the guideline around which the plan assembles',
  'недельные подходы. В движке MAV — практический ориентир (эвристика), а не доказанная точка оптимума для каждого атлета.':
    'weekly sets. In the engine, MAV is a practical guideline (heuristic), not a proven optimum point for every athlete.',
  'MRV — максимальный восстановимый объём': 'MRV — maximum recoverable volume',
  'Верхняя граница недельного объёма, за которой восстановление не успевает.':
    'The upper bound of weekly volume beyond which recovery cannot keep up.',
  'MRV (maximum recoverable volume) — потолок недельных подходов на мышцу, который вы восстанавливаете при текущем сне,':
    'MRV (maximum recoverable volume) — the ceiling of weekly sets per muscle that you recover from with your current sleep,',
  'стрессе и питании. В плане MRV ограничивает финализатор и спецблоки; это ориентир и эвристика проекта, а не медицинский порог.':
    'stress and nutrition. In the plan, MRV constrains the finalizer and spec blocks; it is a project guideline and heuristic, not a medical threshold.',
  'Объём (рабочие сеты)': 'Volume (working sets)',
  'Сумма рабочих подходов на мышцу за неделю.': 'The sum of working sets per muscle per week.',
  'Недельный объём считают по рабочим (не разминочным) подходам: прямой объём мышцы плюс косвенный вклад смежных движений.':
    'Weekly volume is counted by working (not warm-up) sets: direct volume of the muscle plus the indirect contribution of adjacent movements.',
  'В плане это основа прогрессии; разминочные подходы и активация в объём не входят.':
    'In the plan this is the basis of progression; warm-up sets and activation are not included in volume.',
  'Эффективные сеты': 'Effective sets',
  'Подходы, реально дающие стимул мышце (прямые и косвенные с весом).':
    'Sets that actually give the muscle a stimulus (direct and weighted indirect).',
  'Эффективные подходы — рабочие сеты с достаточной близостью к отказу и релевантной нагрузкой; косвенные сеты учитываются':
    'Effective sets are working sets with sufficient proximity to failure and relevant load; indirect sets are counted',
  'с понижающим коэффициентом. Движок считает direct/effective/tendon/fatigue-weighted сеты отдельно, чтобы не путать объём с «тоннажем».':
    'with a reduction factor. The engine counts direct/effective/tendon/fatigue-weighted sets separately so volume is not confused with "tonnage".',
  'arm-volume.engine.ts — практика/эвристика проекта': 'arm-volume.engine.ts — project practice/heuristic',
  'RIR — повторы в запасе': 'RIR — reps in reserve',
  'Сколько повторов осталось до отказа: RIR 2 — «два в запасе».':
    'How many reps remain until failure: RIR 2 — "two in reserve".',
  'RIR (reps in reserve) — субъективный запас повторов до мышечного отказа; RIR 0 означает работу до отказа.':
    'RIR (reps in reserve) — subjective reserve of reps until muscular failure; RIR 0 means working to failure.',
  'В ARM-плане RIR — ориентир для подбора веса и авторегуляции: коридор 1–2 близок к практике гипертрофии/силы,':
    'In the ARM plan, RIR is a guideline for weight selection and autoregulation: the 1–2 corridor is close to hypertrophy/strength practice,',
  'а в опасных позициях (стол, боковое давление, hook) подходы с запасом — практика безопасности. Точность RIR не идеальна.':
    'and in dangerous positions (table, side pressure, hook) sets with reserve are a safety practice. RIR accuracy is not ideal.',
  'arm-methodology.ts (принцип rir-proximity; Zourdos 2016, Robinson 2024, Refalo 2024, Holmes 2026)':
    'arm-methodology.ts (rir-proximity principle; Zourdos 2016, Robinson 2024, Refalo 2024, Holmes 2026)',
  'RPE — воспринимаемое усилие': 'RPE — perceived exertion',
  'Шкала тяжести подхода от 1 до 10 (10 — отказ).': 'Set difficulty scale from 1 to 10 (10 — failure).',
  'RPE (rate of perceived exertion) — субъективная оценка тяжести: RPE 8 эквивалентен примерно RIR 2, RPE 10 — отказу.':
    'RPE (rate of perceived exertion) — subjective rating of difficulty: RPE 8 is roughly equivalent to RIR 2, RPE 10 to failure.',
  'В ARM-плане RPE/RIR используются как ориентир нагрузки и самоконтроля; это шкала самочувствия, а не лабораторная метрика.':
    'In the ARM plan, RPE/RIR are used as a load and self-control guideline; this is a self-rating scale, not a laboratory metric.',
  'arm-methodology.ts (принцип rir-proximity)': 'arm-methodology.ts (rir-proximity principle)',
  'e1RM — оценка одноповторного максимума': 'e1RM — estimated one-rep max',
  'Расчётный 1RM по весу и числу повторов (приблизительно).': 'Calculated 1RM from weight and reps (approximate).',
  'e1RM (estimated one-rep max) оценивают по подходу с весом и повторами (например, формулой Эпли).':
    'e1RM (estimated one-rep max) is estimated from a set with weight and reps (for example, with the Epley formula).',
  'В ARM это практическая оценка для процентов и прогрессии: точность зависит от упражнения, пола, стажа и числа повторов,':
    'In ARM this is a practical estimate for percentages and progression: accuracy depends on the exercise, sex, training age and number of reps,',
  'поэтому результат не считают точным измерением.': 'so the result is not considered an exact measurement.',
  'arm-methodology.ts (принцип monitoring-progression; García-Ramos 2021)':
    'arm-methodology.ts (monitoring-progression principle; García-Ramos 2021)',
  '1RM — одноповторный максимум': '1RM — one-rep max',
  'Максимальный вес, который можно поднять один раз с полной техникой.':
    'The maximum weight that can be lifted once with full technique.',
  '1RM — фактический максимум на один повтор. В ARM-плане 1RM не требуется постоянно: чаще используют workMax и рабочие':
    '1RM is the actual one-rep maximum. The ARM plan does not require 1RM constantly: workMax and working',
  'диапазоны RIR, а тестовые попытки на максимум — только когда это безопасно и уместно (например, тест-неделя или старт).':
    'RIR ranges are used more often, and test attempts to a maximum only when it is safe and appropriate (for example, test week or competition start).',
  'workMax — рабочий максимум': 'workMax — working max',
  'Опорный вес для расчёта процентов нагрузки в плане.':
    'Reference weight for calculating load percentages in the plan.',
  'workMax — рабочий максимум (кг) по мышце или упражнению, от которого билдер считает проценты веса в подходах.':
    'workMax — working max (kg) per muscle or exercise, from which the builder calculates weight percentages in sets.',
  'Он может прийти из введённых значений, бенчмарков, калибровки или прошлого плана; если workMax не задан,':
    'It can come from entered values, benchmarks, calibration or a previous plan; if workMax is not set,',
  'вес в плане — ориентир (оценка), и это честно помечается.':
    'the weight in the plan is a guideline (estimate), and this is labeled honestly.',
  Калибровка: 'Calibration',
  'Замер рабочих максимумов по тестовым подходам.': 'Measuring working maxes from test sets.',
  'Калибровка — протокол замеров (например, подходы на 5–8 повторов с RIR 2 или холды), по которым движок оценивает workMax':
    'Calibration is a measurement protocol (for example, sets of 5–8 reps at RIR 2 or holds) by which the engine estimates workMax',
  'для мышц и упражнений. Неделя 1 может быть калибровочной (`calibrationPending`): тестовый подход → ввод факта → пересбор плана.':
    'for muscles and exercises. Week 1 may be a calibration week (`calibrationPending`): test set → enter actual result → rebuild the plan.',
  'Числа калибровки — практические ориентиры, не медицинская норма.':
    'Calibration numbers are practical guidelines, not a medical standard.',
  'Тест-неделя': 'Test week',
  'Плановая неделя тестов/калибровки каждые N недель.': 'A scheduled week of tests/calibration every N weeks.',
  'Тест-неделя (`testWeekEvery`) вставляет в план блок тестовых упражнений для сверки прогресса и калибровки workMax.':
    'The test week (`testWeekEvery`) inserts a block of test exercises into the plan to check progress and calibrate workMax.',
  'Она не равна соревновательному пику: цель — собрать факт для следующего пересбора. Интервал и состав — практика проекта.':
    'It is not the same as competitive peaking: the goal is to collect actual data for the next rebuild. The interval and content are project practice.',
  'Прогрессия нагрузки': 'Load progression',
  'Правило, как растут вес, повторы или время холда от недели к неделе.':
    'The rule for how weight, reps or hold time increase from week to week.',
  'Прогрессия задаёт, что считать успехом и когда повышать нагрузку: double progression (повторы в блоке, затем вес),':
    'Progression defines what counts as success and when to increase load: double progression (reps within a block, then weight),',
  'линейная ставка %/нед, wave (тяжёлая/средняя/лёгкая недели) или авто-режим. В плане стиль прогрессии виден в `plan.progressionStyle`;':
    'a linear rate %/wk, wave (heavy/medium/light weeks) or auto mode. In the plan the progression style is shown in `plan.progressionStyle`;',
  'в делод и пик веса обычно не растут.': 'during deload and peak, weights usually do not increase.',
  'ACWR — острое/хроническое отношение нагрузки': 'ACWR — acute/chronic workload ratio',
  'Отношение нагрузки последних дней к средней за недели.':
    "The ratio of the last days' load to the average over the weeks.",
  'ACWR (acute:chronic workload ratio) сравнивает быструю нагрузку (обычно 7 дней) с хронической базой (обычно 28 дней).':
    'ACWR (acute:chronic workload ratio) compares recent load (usually 7 days) with the chronic base (usually 28 days).',
  'В ARM-плане высокий ACWR — сигнал снизить объём или сделать разгрузку; это правило практики и эвристика, а не диагноз':
    'In the ARM plan, high ACWR is a signal to reduce volume or deload; it is a practice rule and heuristic, not a diagnosis',
  'и не точный прогноз травмы.': 'and not an accurate injury forecast.',
  'sRPE — субъективная нагрузка сессии': 'sRPE — subjective session load',
  'RPE сессии, умноженный на её длительность (условные единицы нагрузки).':
    'Session RPE multiplied by its duration (arbitrary load units).',
  'sRPE (session RPE) — способ оценить нагрузку сессии: воспринимаемое усилие умножают на минуты работы.':
    'sRPE (session RPE) is a way to estimate session load: perceived exertion is multiplied by minutes of work.',
  'В ARM-дневнике высокий sRPE служит поводом для авторегуляции (снизить объём/добавить отдых) — это практика,':
    'In the ARM diary, high sRPE triggers autoregulation (reduce volume/add rest) — this is practice,',
  'а не лабораторная метрика.': 'not a laboratory metric.',
  'Готовность (readiness)': 'Readiness',
  'Светофор состояния: зелёный/жёлтый/красный по сну, HRV, стрессу и самочувствию.':
    'Status traffic light: green/yellow/red based on sleep, HRV, stress and how you feel.',
  'Готовность сводит сон, HRV, стресс и самочувствие в статус green/yellow/red. Красная готовность в плане — повод сделать':
    'Readiness combines sleep, HRV, stress and well-being into a green/yellow/red status. Red readiness in the plan is a reason to make',
  'первую неделю разгрузочной (практика авторегуляции); жёлтая может применяться только по явному opt-in и честно помечается.':
    'the first week a deload (autoregulation practice); yellow can only be applied with explicit opt-in and is labeled honestly.',
  'Это не медицинская оценка.': 'This is not a medical assessment.',
  'HRV — вариабельность сердечного ритма': 'HRV — heart rate variability',
  'Показатель восстановления по разбросу интервалов пульса (мс).':
    'A recovery indicator based on the spread of pulse intervals (ms).',
  'HRV (heart rate variability) вводится в миллисекундах (или z-отклонением от базы) и влияет на множитель восстановления.':
    'HRV (heart rate variability) is entered in milliseconds (or as a z-deviation from the baseline) and affects the recovery multiplier.',
  'Это вспомогательный сигнал, а не диагноз: один высокий или низкий замер не меняет план без контекста сна, стресса и самочувствия.':
    'This is an auxiliary signal, not a diagnosis: a single high or low reading does not change the plan without the context of sleep, stress and well-being.',
  'DOMS / мышечная боль': 'DOMS / muscle soreness',
  'Отложенная болезненность и боль, контролируемые боль-монитором.':
    'Delayed soreness and pain monitored by the pain monitor.',
  'DOMS — отложенная мышечная болезненность после непривычной нагрузки; в ARM отдельно следят за болью локтя, плеча и кисти.':
    'DOMS is delayed muscle soreness after unaccustomed load; in ARM, elbow, shoulder and wrist pain are tracked separately.',
  'Боль-монитор 24/48 ч и чек-ины оценивают динамику (вердикты stop/deload/caution/no_data) как правило прогрессии,':
    'The 24/48 h pain monitor and check-ins assess dynamics (verdicts stop/deload/caution/no_data) as a progression rule,',
  'а не диагноз. При острой или нарастающей боли — остановиться и обратиться к врачу.':
    'not a diagnosis. With acute or increasing pain, stop and see a doctor.',
  'Возврат к нагрузке': 'Return to load',
  'Фазы и потолки веса/RIR/холда после перерыва или травмы.':
    'Phases and caps for weight/RIR/hold after a break or injury.',
  'Возврат к нагрузке задаёт фазы (hold → изометрия → лёгкая нагрузка → набор → возврат → нагрузка) и верхние границы':
    'Return to load defines phases (hold → isometrics → light load → build-up → return → load) and upper bounds',
  'веса (% workMax), RIR и времени холда. Это практика/эвристика проекта, а не медицинское назначение: допуск после травмы —':
    'for weight (% workMax), RIR and hold time. This is project practice/heuristic, not a medical prescription: clearance after injury is',
  'решение врача, при острой боли план не тренировочный.':
    "a doctor's decision; with acute pain the plan is not for training.",
  'Делод (разгрузочная неделя)': 'Deload (unloading week)',
  'Неделя со сниженным объёмом/усилием для восстановления.': 'A week with reduced volume/effort for recovery.',
  'Делод снижает объём и близость к отказу (в плане — множитель недели около 0.6, без живого стола). Обычно такая неделя':
    'A deload reduces volume and proximity to failure (in the plan — a week multiplier of about 0.6, no live table). Usually such a week',
  'появляется каждые 4 недели (у 50+ — чаще) или после красной готовности/болей. Числа делода — консервативная практика':
    'appears every 4 weeks (more often for 50+) or after red readiness/pain. The deload numbers are conservative project',
  'проекта; в методологии к ним подан RCT Pancar 2026 с оговорками.':
    'practice; in the methodology, the Pancar 2026 RCT is cited for them with caveats.',
  '(принцип deload)': '(deload principle)',
  Тейпер: 'Taper',
  'Плавное снижение нагрузки перед стартом с сохранением интенсивности.':
    'A gradual reduction of load before the start while keeping intensity.',
  'Тейпер — окно перед соревнованием, когда объём снижают, а интенсивность и специфику стола сохраняют, чтобы подойти свежим.':
    'A taper is the window before a competition when volume is reduced while intensity and table specificity are kept so you arrive fresh.',
  'В ARM-плане есть окна под пики A/B/C; WAF-тейпер длиннее типичного пауэрлифтинг-тейпера, поэтому числа — ориентир, а не норматив.':
    'The ARM plan has windows for A/B/C peaks; the WAF taper is longer than a typical powerlifting taper, so the numbers are a guideline, not a standard.',
  '(принцип taper; Winwood 2026 SR)': '(taper principle; Winwood 2026 SR)',
  'Пик (старт)': 'Peak (contest)',
  'Стартовая точка плана (A/B/C) и фаза вывода на соревновательный максимум.':
    "The plan's starting point (A/B/C) and the phase of peaking for the competition maximum.",
  'Пик — и конкретный старт в календаре (приоритет A/B/C с окном тейпера), и фаза `peaking`, где объём снижен ради свежести':
    'A peak is both a specific contest in the calendar (A/B/C priority with a taper window) and the `peaking` phase where volume is reduced for freshness',
  'и специфики. Мульти-пиковость позволяет вести несколько стартов в одном плане; восстановительная неделя после старта планируется отдельно.':
    'and specificity. Multi-peaking allows several contests in one plan; the recovery week after a contest is planned separately.',
  Мезоцикл: 'Mesocycle',
  'Блок из нескольких недель с общей фазой и целью.': 'A block of several weeks with a shared phase and goal.',
  'Мезоцикл объединяет недели в смысловой блок: база (накопление), силовой блок (интенсификация), разгрузка или пик.':
    'A mesocycle groups weeks into a meaningful block: base (accumulation), strength block (intensification), deload or peak.',
  'В плане это `plan.blocks`/`week.block`; длина блока зависит от цели и календаря, а не является универсальной константой.':
    'In the plan this is `plan.blocks`/`week.block`; the block length depends on the goal and calendar and is not a universal constant.',
  Микроцикл: 'Microcycle',
  'Обычно одна неделя плана: фаза, сессии, объём и восстановление.':
    'Usually one week of the plan: phase, sessions, volume and recovery.',
  'Микроцикл — самый мелкий цикл плана, в ARM-планировщике это неделя (`ArmWeek`): её фаза, набор сессий, множитель объёма':
    'A microcycle is the smallest cycle of the plan; in the ARM planner it is a week (`ArmWeek`): its phase, set of sessions, volume multiplier',
  'и стол-режим. Изменения между микроциклами (объём, делод, авторегуляция) объясняются на уровне недели.':
    'and table mode. Changes between microcycles (volume, deload, autoregulation) are explained at the week level.',
  'Блок (мезо-блок)': 'Block (meso block)',
  'Именованный отрезок недель: База, Силовой блок, Разгрузка, Пик.':
    'A named span of weeks: Base, Strength block, Deload, Peak.',
  'Блок задаёт объектив отрезка плана (например, «объём, сухожилия, техника» или «интенсивность, дожим слабых точек»).':
    'A block sets the objective of a span of the plan (for example, "volume, tendons, technique" or "intensity, finishing weak points").',
  'Блоки строятся по фазам или берутся из именного цикла; сессия и неделя наследуют цель блока.':
    "Blocks are built by phases or taken from a named cycle; the session and week inherit the block's goal.",
  Накопление: 'Accumulation',
  'Фаза объёма, техники и адаптации сухожилий.': 'The phase of volume, technique and tendon adaptation.',
  'Фаза накопления строит базу: недельные подходы, техника, сухожильная адаптация, умеренная интенсивность.':
    'The accumulation phase builds the base: weekly sets, technique, tendon adaptation, moderate intensity.',
  'В плане это недели с фазой `accumulation`; конкретные объёмы — практика/эвристика движка, а не РКИ по армрестлингу.':
    'In the plan these are weeks with the `accumulation` phase; the specific volumes are engine practice/heuristic, not an RCT on armwrestling.',
  Интенсификация: 'Intensification',
  'Фаза роста интенсивности и силовой специфики.': 'The phase of increasing intensity and strength specificity.',
  'Фаза интенсификации поднимает долю тяжёлых подходов и специфичных углов/стола при более умеренном объёме.':
    'The intensification phase raises the share of heavy sets and specific angles/table work with more moderate volume.',
  'Цель — дожим слабых точек и силовая готовность перед пиком; переход не является обязательным для всех целей.':
    'The goal is to finish off weak points and build strength readiness before the peak; the transition is not mandatory for all goals.',
  Пикирование: 'Peaking',
  'Фаза вывода на пик: меньше объёма, больше свежести и специфики.':
    'The phase of peaking: less volume, more freshness and specificity.',
  'Пикирование (`peaking`) снижает объём и усталость, оставляя соревновательный вектор и технику.':
    'Peaking (`peaking`) reduces volume and fatigue while keeping the competitive vector and technique.',
  'В отличие от тейпера, это фаза плана; она обычно примыкает к старту и не сочетается с PR-работой.':
    'Unlike a taper, this is a plan phase; it usually adjoins the contest and does not combine with PR work.',
  'Сухожильный лимит': 'Tendon limit',
  'Недельный лимит кондиционирующих сетов для сухожилий (эвристика).':
    'The weekly limit of conditioning sets for tendons (heuristic).',
  'Лимит ограничивает недельный объём кондиционирующей работы на сухожилия/локоть (ориентир по уровню: 12/16/18/22 сета —':
    'The limit caps the weekly volume of conditioning work for tendons/elbow (level guideline: 12/16/18/22 sets —',
  'внутренняя эвристика репозитория, не число из статьи). Спортивная работа (стол, пронация, кисть) этим лимитом не капается;':
    'an internal repository heuristic, not a number from a paper). Sport-specific work (table, pronation, wrist) is not capped by this limit;',
  'при боли в локте объём снижают.': 'with elbow pain, volume is reduced.',
  '(принцип tendon-heuristic)': '(tendon-heuristic principle)',
  'Практический недельный кап объёма hook/пронации (по умолчанию 12 сетов).':
    'Practical weekly volume cap for hook/pronation (12 sets by default).',
  'Hook-cap ограничивает недельный объём упражнений hook-зоны (сгибатели-пронаторы, медиальный локоть), по умолчанию — 12 сетов':
    'The hook cap limits the weekly volume of hook-zone exercises (flexor-pronators, medial elbow), by default 12 sets',
  'в неделю. Это практика/эвристика клуба, а не число из статьи: в методологии hook связан с травмой локтя в exploratory-опросе':
    'per week. This is club practice/heuristic, not a number from a paper: in the methodology, hook is associated with elbow injury in an exploratory survey',
  '(OR 2.5, малая выборка), поэтому при боли в локте объём снижают.':
    '(OR 2.5, small sample), so with elbow pain volume is reduced.',
  '(принцип hook-elbow)': '(hook-elbow principle)',
  'SFR — стимул/усталость (эвристика)': 'SFR — stimulus/fatigue (heuristic)',
  'Оценка 1–5: сколько стимула даёт упражнение на единицу усталости.':
    'A 1–5 score: how much stimulus the exercise gives per unit of fatigue.',
  'SFR (stimulus-to-fatigue ratio) в каталоге ARM — детерминированная эвристика 1–5 из флагов упражнения (пик, растяжение, пауза,':
    'SFR (stimulus-to-fatigue ratio) in the ARM catalog is a deterministic 1–5 heuristic from the exercise flags (peak, stretch, pause,',
  'усталость, суставы). Вместе с ней показывают tier S/A/B/C, но это не медицинская норма и не доказательное число —':
    'fatigue, joints). Along with it, tier S/A/B/C is shown, but this is not a medical standard or an evidence-based number —',
  'просто ориентир для выбора и ротации.': 'just a guideline for selection and rotation.',
  'TUT / темп': 'TUT / tempo',
  'Время под нагрузкой и темп выполнения (например, 3-1-1-0).':
    'Time under load and execution tempo (for example, 3-1-1-0).',
  'TUT (time under tension) — время, которое мышца проводит под нагрузкой; в плане темп задают цифрами (эксцентрика-пауза-концентрика-пауза).':
    'TUT (time under tension) is the time a muscle spends under load; in the plan, tempo is set with digits (eccentric-pause-concentric-pause).',
  'В ARM темп используют для контроля техники, паузы в пике и статических акцентов; конкретные цифры — практика проекта, а не универсальная норма.':
    'In ARM, tempo is used to control technique, peak pauses and static accents; the specific digits are project practice, not a universal standard.',
  '/ arm-exercise-why.ts (темп/пауза)': '/ arm-exercise-why.ts (tempo/pause)',
  'Стол / table time': 'Table / table time',
  'Время и доля сессий за соревновательным столом.': 'Time and share of sessions at the competition table.',
  'Table time — работа непосредственно за столом (спарринг, старты, удержание, специфичные углы). В плане задаётся доля сессий':
    'Table time — work directly at the table (sparring, starts, holding, specific angles). In the plan, the share of sessions',
  'за столом (`tableRatio`) и недельный режим стола 3/2/1 (умеренный/тяжёлый/стрессовый); практика Кузнецова ориентирует на ≥50%':
    "at the table (`tableRatio`) and the weekly table mode 3/2/1 (moderate/heavy/stressful); Kuznetsov's practice targets ≥50%",
  'тренировок за столом, но это практика, а не доказанная норма.':
    'of training at the table, but this is practice, not a proven standard.',
  'Команды рефери: «Ready…» — постановка, «Go» — старт.': 'Referee commands: "Ready…" — set, "Go" — start.',
  'Ready…Go — процедура старта: после «Ready» движение запрещено, старт — только по «Go». На тренировках пауза между командами':
    'Ready…Go is the start procedure: after "Ready" movement is forbidden, the start is only on "Go". In training, the pause between commands',
  'варьируется 1–3 с (практика), чтобы отрабатывать реакцию без фальстарта; в плане есть дриллы реакции и замирания.':
    'varies 1–3 s (practice) to train reaction without a false start; the plan includes reaction and freeze drills.',
  'Старт / стартовая позиция': 'Start / starting position',
  'Исходное положение до старта: локоть на подушке, кисть и плечо в линии.':
    'Starting position before the start: elbow on the pad, wrist and shoulder in line.',
  'Старт — позиция до команды: локоть на подушке, плечо над кистью, корпус за рукой, захват закрыт.':
    'Start — the position before the command: elbow on the pad, shoulder over the wrist, torso behind the arm, grip closed.',
  'Правильная стартовая позиция и ось кисть–локоть–плечо — часть техники безопасности (наблюдательные данные связывают':
    'A correct starting position and the wrist–elbow–shoulder axis are part of safety technique (observational data link',
  'разбитую ось и защитную зону с переломами плеча).': 'a broken axis and the defensive zone with humerus fractures).',
  '(принцип specificity-technique)': '(specificity-technique principle)',
  'Ремень (strap)': 'Strap',
  'Судейский ремень, который надевают после срыва хвата.': "The referee's strap that is put on after a grip slip.",
  'Ремень — штатный элемент правил WAF: после срыва хвата рефери назначает судейский хват, при повторном срыве — ремень':
    "The strap is a standard element of the WAF rules: after a grip slip the referee assigns a referee's grip, on a repeated slip — the strap",
  '(см. §8.5 снимка WAF 2026). В плане ремень — отдельная техника: изометрия, containment, вектор как в борьбе; отказ вязаться — фол.':
    '(see §8.5 of the WAF 2026 snapshot). In the plan, the strap is a separate technique: isometrics, containment, wrestling-like vector; refusing to strap up is a foul.',
  Фол: 'Foul',
  'Нарушение правил (отрыв локтя, срыв хвата, неспортивное поведение).':
    'A rule violation (elbow lift, grip slip, unsportsmanlike conduct).',
  'Фол фиксирует рефери: отрыв локтя, движение до команды, провал плеча, срыв хвата, отказ от ремня, неспортивное поведение.':
    'The referee records a foul: elbow lift, movement before the command, shoulder drop, grip slip, refusing the strap, unsportsmanlike conduct.',
  'По снимку WAF 2026 (раздел 8) два фола — поражение в схватке, а два предупреждения считаются одним фолом; уточняйте у организаторов.':
    'According to the WAF 2026 snapshot (section 8), two fouls mean a loss in the match, and two warnings count as one foul; check with the organizers.',
  Фальстарт: 'False start',
  'Движение до команды «Go» после «Ready».': 'Movement before the "Go" command after "Ready".',
  'Фальстарт — начало движения до «Go». В WAF-процедуре это нарушение старта (предупреждение/фол по решению рефери);':
    'A false start is starting movement before "Go". In the WAF procedure this is a start violation (warning/foul at the referee\'s discretion);',
  'в плане фальстарты и реакция отслеживаются дриллами (реакция на команду, замирание по свистку).':
    'in the plan, false starts and reaction are tracked with drills (reaction to the command, freeze on the whistle).',
  'Формат армлифтинга: открывающий вес обязателен, попытки в отведённую минуту.':
    'Armlifting format: the opening weight is mandatory, attempts within the allotted minute.',
  'LMS (Last Man Standing) — формат Armlifting USA: открывающий вес обязателен, после вызова даётся 1 минута на попытки внутри неё':
    'LMS (Last Man Standing) is an Armlifting USA format: the opening weight is mandatory, after the call 1 minute is given for attempts within it',
  'без ограничения числа попыток, неудачная попытка — выбывание. Используется в прогнозе попыток/платформы; точные правила — в arm-rulebook.':
    'with no limit on the number of attempts; a failed attempt means elimination. Used in attempt/platform forecasting; exact rules are in arm-rulebook.',
  'Формат армлифтинга: 3 раунда, потоки (flights) по весу/категории.':
    'Armlifting format: 3 rounds, flights by weight/category.',
  'Flights & Rounds — формат Armlifting USA: три раунда, потоки примерно равного размера (до 14 атлетов), открывающие попытки':
    'Flights & Rounds is an Armlifting USA format: three rounds, flights of roughly equal size (up to 14 athletes), opening attempts',
  'объявляются на взвешивании, заявка подаётся в течение 60 с, пропуск заявки — шаг +2.5 кг (5 lb) к следующей попытке.':
    'are declared at weigh-in, the bid is submitted within 60 s, a missed bid means a +2.5 kg (5 lb) step to the next attempt.',
  'Порядок — по возрастанию веса в раунде; детали зашиты в arm-rulebook.':
    'Order is by ascending weight within the round; details are baked into arm-rulebook.',
  Попытка: 'Attempt',
  'Одно соревновательное поднятие/удержание заявленного веса.':
    'A single competition lift/hold of the declared weight.',
  'Попытка — одно выполнение упражнения на платформе с заявленным весом или временем. В армлифтинге попытки организуют раунды/форматы':
    'An attempt is one execution of the exercise on the platform with the declared weight or time. In armlifting, attempts are organized into rounds/formats',
  '(LMS, Rising Bar, Flights & Rounds); в ARM-плане попытки прогнозируются движком симуляции по нормативам.':
    '(LMS, Rising Bar, Flights & Rounds); in the ARM plan, attempts are forecast by the simulation engine using the standards.',
  'Opener — открывающая попытка': 'Opener — opening attempt',
  'Первый заявленный вес (или время) на соревновании.': 'The first declared weight (or time) at a competition.',
  'Opener — стартовая попытка, которую обычно берут надёжно, чтобы зафиксировать результат и войти в борьбу.':
    'Opener — the starting attempt, usually taken safely to lock in a result and get into the fight.',
  'В форматах Armlifting USA открывающий вес для трёх дисциплин объявляют на взвешивании (Flights & Rounds), а в LMS он обязателен.':
    'In Armlifting USA formats the opening weight for three disciplines is declared at weigh-in (Flights & Rounds), and in LMS it is mandatory.',
  'Платформа (помост)': 'Platform',
  'Соревновательная зона и снаряды армлифтинга; также «шкала платформы».':
    'The competition area and armlifting implements; also the "platform scale".',
  'Платформа — место выполнения соревновательных упражнений и совокупность стандартных снарядов (RT, Axle, Saxon, Hub и др.).':
    'The platform is the place where competition exercises are performed and the set of standard implements (RT, Axle, Saxon, Hub, etc.).',
  'В ARM-плане «шкала платформы» (`PLATFORM_WR`) задаёт ориентиры по весам/нормативам для расчёта процентов; уровни — ориентиры, не универсальные WR.':
    'In the ARM plan the "platform scale" (`PLATFORM_WR`) sets weight/standard guidelines for calculating percentages; the levels are guidelines, not universal WRs.',
  'Вращающаяся рукоять 60 мм для хвата-поддержки (Armlifting).': '60 mm rotating handle for support grip (Armlifting).',
  'Rolling Thunder — классический снаряд армлифтинга: гладкая вращающаяся рукоять диаметром 60 мм, развивает хват-поддержку (support).':
    'Rolling Thunder is a classic armlifting implement: a smooth rotating handle 60 mm in diameter, develops support grip.',
  'В лестнице имплементов RT стоит после Fat Gripz; в плане используется для тренировки и как соревновательное событие.':
    'In the implement ladder, RT comes after Fat Gripz; in the plan it is used for training and as a competition event.',
  'Толстый гриф 51 мм (2″) для становой/поддержки (Armlifting).':
    'Thick 51 mm (2″) bar for deadlift/support (Armlifting).',
  'Apollon Axle — толстогрифовая штанга диаметром 51 мм (2 дюйма), соревновательное упражнение армлифтинга на хват-поддержку.':
    'Apollon Axle is a thick bar 51 mm (2 inches) in diameter, a competition armlifting exercise for support grip.',
  'В плане — ступень лестницы имплементов и силовой вектор хвата; не путать с обычным грифом 28–29 мм.':
    'In the plan it is a step of the implement ladder and a grip strength vector; do not confuse it with a regular 28–29 mm bar.',
  'Pinch — щипок': 'Pinch',
  'Хват щипком (большой палец сбоку, блок/пластины).': 'Pinch grip (thumb on the side, block/plates).',
  'Pinch — щипковый хват: снаряд удерживают пальцами и большим пальцем сбоку (pinch block, пластины, Saxon Bar).':
    'Pinch is a pinch grip: the implement is held by the fingers and the thumb on the side (pinch block, plates, Saxon Bar).',
  'В ARM-мышцах это `grip_pinch`/`thumb`; в плане есть pinch-семьи и релевантные снаряды (Pinch Block, Hub, Saxon).':
    'In ARM muscles these are `grip_pinch`/`thumb`; the plan has pinch families and relevant implements (Pinch Block, Hub, Saxon).',
  'Снаряд-«хаб»: щипковое удержание за выступ ладонью/пальцами.':
    'The "hub" implement: pinch hold by a protrusion with the palm/fingers.',
  'IronMind Hub — металлический круг с центральным выступом, который поднимают щипком; развивает большой палец и pinch-хват.':
    'IronMind Hub is a metal disc with a central protrusion lifted by pinching; it develops the thumb and pinch grip.',
  'В лестнице имплементов Hub идёт перед CoC Silver Bullet; в плане — упражнения hub-семьи и шкала платформы.':
    'In the implement ladder, Hub comes before CoC Silver Bullet; in the plan — hub-family exercises and the platform scale.',
  'Щипковый блок IronMind (отдельный снаряд, не ступень лестницы).':
    'IronMind pinch block (a separate implement, not a ladder step).',
  'IronMind Block — щипковый блок IronMind (отдельный снаряд с проёмом под пальцы и упором для большого пальца);':
    'IronMind Block is an IronMind pinch block (a separate implement with a finger slot and a thumb rest);',
  'в каноне репозитория это отдельный имплемент `ironmind_block`, а не ступень лестницы имплементов (в отличие от Pinch Block). Развивает pinch/thumb.':
    'in the repository canon it is a separate implement `ironmind_block`, not a step of the implement ladder (unlike Pinch Block). It develops pinch/thumb.',
  'arm-types.ts / arm-implement-ladder.engine.ts (комментарий о каноне)':
    'arm-types.ts / arm-implement-ladder.engine.ts (comment on the canon)',
  'Толстогрифовый рычаг/гриф для щипкового хвата (Armlifting).': 'Thick-grip lever/bar for pinch grip (Armlifting).',
  'Saxon Bar — толстый гриф сечения 3″×4″ (76×102 мм), за который берутся щипком; одно из базовых соревновательных упражнений армлифтинга':
    'Saxon Bar is a thick bar with a 3″×4″ (76×102 mm) cross-section gripped by pinching; one of the basic armlifting competition exercises',
  'наряду с RT, Axle и Hub. В плане — ступень лестницы имплементов и pinch-семья; нормативы — ориентиры платформы.':
    'along with RT, Axle and Hub. In the plan it is a step of the implement ladder and the pinch family; the standards are platform guidelines.',
  'Удержание эспандера CoC через «серебряную пулю» на время.':
    'Holding a CoC gripper via the "silver bullet" for time.',
  'Silver Bullet — упражнение армлифтинга: эспандер CoC сжимают и удерживают на специальной пуле/палочке на время.':
    'Silver Bullet is an armlifting exercise: a CoC gripper is squeezed and held on a special bullet/rod for time.',
  'В плане относится к crush-семье и лестнице имплементов (ступень `coc_bullet`); единицы — секунды.':
    'In the plan it belongs to the crush family and the implement ladder (step `coc_bullet`); the units are seconds.',
  'Линейка кистевых эспандеров IronMind (от Trainer до No.4).':
    "IronMind's line of hand grippers (from Trainer to No.4).",
  'Captains of Crush (CoC) — эспандеры IronMind для хвата-дробления (crush): уровни от Trainer/0.5 до No.4.':
    'Captains of Crush (CoC) are IronMind grippers for crush grip: levels from Trainer/0.5 to No.4.',
  'В ARM-плане CoC-работа используется для crush-силы и Silver Bullet; число повторов/уровень подбираются по силе, а не по «норме».':
    'In the ARM plan, CoC work is used for crush strength and Silver Bullet; the rep count/level is chosen by strength, not by a "standard".',
  'Специализированный толстый снаряд/рукоять 50 мм (армлифтинг/медли).':
    'A specialized thick 50 mm implement/handle (armlifting/medley).',
  'Excalibur — снаряд диаметром 50 мм, встречающийся в медалях/платформенных событиях; в ARM-каталоге — отдельный имплемент `excalibur`.':
    'Excalibur is a 50 mm diameter implement found in medley/platform events; in the ARM catalog it is a separate implement `excalibur`.',
  'Тренирует хват-поддержку близко к толстому грифу; конкретные правила события — у организаторов.':
    'It trains support grip close to a thick bar; the specific event rules are with the organizers.',
  'Толстые накладки на гриф для утолщения хвата (стартер лестницы).':
    'Thick bar pads to thicken the grip (the ladder starter).',
  'FatGripz — силиконовые накладки, утолщающие обычный гриф/рукоять; в лестнице имплементов это стартовая ступень для адаптации хвата':
    'FatGripz are silicone pads that thicken a regular bar/handle; in the implement ladder it is the starting step to adapt the grip',
  'к толстому диаметру. В плане — инструмент/аксессуар поддержки, а не самостоятельный соревновательный лифт.':
    'to a thick diameter. In the plan it is a support tool/accessory, not a standalone competition lift.',
  'Толстая штанга/рукоять 2″ для становой и хвата (армлифтинг-снаряд).':
    'Thick 2″ bar/handle for deadlift and grip (armlifting implement).',
  'Country Crush — снаряд с толстым грифом/рукоятью 2 дюйма, применяемый в армлифтинг-событиях и медли; в каноне `ARM_IMPLEMENT_LABEL` —':
    'Country Crush is an implement with a thick 2-inch bar/handle, used in armlifting events and medleys; in the `ARM_IMPLEMENT_LABEL` canon it is',
  '`country_crush`. Развивает хват-поддержку; в лестницу имплементов не входит и используется как отдельный вариант.':
    '`country_crush`. It develops support grip; it is not part of the implement ladder and is used as a separate variant.',
  'Лестница имплементов': 'Implement ladder',
  'Порядок снарядов от простого к сложному: Fat Gripz → RT → Axle → Saxon/Pinch → Hub → Silver Bullet.':
    'Order of implements from simple to complex: Fat Gripz → RT → Axle → Saxon/Pinch → Hub → Silver Bullet.',
  'Лестница имплементов задаёт последовательность освоения снарядов и пороги перехода (доля от WR/ориентира, консервативно).':
    'The implement ladder sets the sequence for mastering implements and transition thresholds (share of WR/guideline, conservatively).',
  'Только RT опирается на WR IronMind, остальные ступени — пороговые ориентиры приложения; переход идёт по технике и проценту, а не по дате.':
    'Only RT relies on the IronMind WR; the other steps are app threshold guidelines; transition goes by technique and percentage, not by date.',
  'World Armwrestling Federation — международная федерация армрестлинга и её правила.':
    'World Armwrestling Federation — the international armwrestling federation and its rules.',
  'WAF — Международная федерация армрестлинга; её правила задают категории, взвешивание, стол, ремень, фолы и стартовую процедуру.':
    'WAF is the International Armwrestling Federation; its rules define categories, weigh-in, table, strap, fouls and the start procedure.',
  'В репозитории хранятся снимки WAF 2025/2026 (`arm-rulebook.ts`); план учитывает их как ориентир, но при старте сверяйтесь с актуальной версией у организаторов.':
    'The repository stores WAF 2025/2026 snapshots (`arm-rulebook.ts`); the plan uses them as a guideline, but at a contest check the current version with the organizers.',
  'Американская федерация армлифтинга: правила снарядов и форматов.':
    'The American armlifting federation: rules for implements and formats.',
  'Armlifting USA (AUSA) проводит армлифтинг-соревнования (RT, Axle, Saxon, Hub и др.) по общей книге правил и протоколам снарядов.':
    'Armlifting USA (AUSA) runs armlifting competitions (RT, Axle, Saxon, Hub, etc.) under a common rulebook and implement protocols.',
  'В репозитории — снимок General Rules (edited 12/7/25) и протоколы; форматы: LMS, Rising Bar, Flights & Rounds.':
    'The repository has a snapshot of General Rules (edited 12/7/25) and protocols; formats: LMS, Rising Bar, Flights & Rounds.',
  'Весовая категория': 'Weight class',
  'Группа по массе тела с верхней границей (или Open).': 'A body mass group with an upper bound (or Open).',
  'Весовая категория задаёт потолок массы на взвешивании; границы зависят от федерации, пола и возрастной/para-категории.':
    'A weight class sets the mass ceiling at weigh-in; the bounds depend on the federation, sex and age/para category.',
  'Точные списки хранятся в `arm-rulebook.ts`; планировщик может учитывать целевую категорию при сгонке/тейпере.':
    'Exact lists are stored in `arm-rulebook.ts`; the planner can take the target category into account when cutting weight/tapering.',
  Взвешивание: 'Weigh-in',
  'Официальное измерение массы перед соревнованием.': 'The official mass measurement before a competition.',
  'Взвешивание фиксирует массу атлета для допуска в категорию; по WAF в снимке: одежда без скидки, утверждённые весы, окно до соревнования,':
    "Weigh-in records the athlete's mass for category eligibility; per the WAF snapshot: no clothing allowance, approved scales, a pre-competition window,",
  'переход максимум на одну категорию выше. В Armlifting USA на взвешивании же объявляют открывающие попытки (Flights & Rounds).':
    'moving up at most one category. In Armlifting USA, opening attempts are also declared at weigh-in (Flights & Rounds).',
  'Возрастная группа': 'Age group',
  'Дивизион по возрасту: юниоры, adults, masters, grand masters и т.д.':
    'Age division: juniors, adults, masters, grand masters, etc.',
  'Возрастные группы определяют отдельные зачёты и иногда вес категории: у WAF это Sub-Junior 15 (14–15 лет), Junior 18, Youth 23,':
    'Age groups define separate standings and sometimes weight category: in WAF these are Sub-Junior 15 (14–15 years), Junior 18, Youth 23,',
  'Senior, Masters 40–49, Grand Masters 50–59 и старше; у AUSA — Open с 13, Teen 13–19, Master I–IV. Возраст исчисляют по календарным годам.':
    'Senior, Masters 40–49, Grand Masters 50–59 and older; in AUSA — Open from 13, Teen 13–19, Master I–IV. Age is counted by calendar years.',
  'Para-класс': 'Para class',
  'Класс para-армрестлинга (WAF): PID, PIU, PIDH, PIUH, VI, HI, CPD, CPU.':
    'Para-armwrestling class (WAF): PID, PIU, PIDH, PIUH, VI, HI, CPD, CPU.',
  'Para-классы WAF кодируют тип ограничения (например, sit-down PI/PID и др.) и стиль соревнования (sit_down/stand_up).':
    'WAF para classes encode the type of impairment (for example, sit-down PI/PID, etc.) and the competition style (sit_down/stand_up).',
  'В плане para-класс влияет на доступные категории и осторожность; точные правила — в снимке WAF, а медицинские вопросы — к специалистам.':
    'In the plan, the para class affects available categories and caution; exact rules are in the WAF snapshot, and medical questions go to specialists.',
  'ER:IR — баланс ротаторов плеча': 'ER:IR — shoulder rotator balance',
  'Отношение силы внешних ротаторов к внутренним.': 'The ratio of external rotator strength to internal.',
  'ER:IR — отношение внешней (external) к внутренней (internal) ротации плеча. В поперечном исследовании армрестлеров (Gonzaga/Pascoa 2026)':
    'ER:IR is the ratio of external to internal shoulder rotation. In a cross-sectional study of armwrestlers (Gonzaga/Pascoa 2026)',
  'ER:IR отставало (0.57–0.58 против ориентира 0.64–0.66), поэтому shoulder_stab получает приоритет объёма.':
    'ER:IR lagged (0.57–0.58 versus the 0.64–0.66 guideline), so shoulder_stab gets volume priority.',
  'При этом SR/MA (Ismaily 2026) не находит убедительных доказательств, что ER-упражнения меняют ER:IR — работа помечается как практика.':
    'At the same time, an SR/MA (Ismaily 2026) finds no convincing evidence that ER exercises change ER:IR — the work is labeled as practice.',
  '(принцип shoulder-erir)': '(shoulder-erir principle)',
  'Биомеханика ARM (12 точек / углы)': 'ARM biomechanics (12 points / angles)',
  'Разбор рычагов, углов кисти/локтя и слабых звеньев в армрестлинге.':
    'Analysis of levers, wrist/elbow angles and weak links in armwrestling.',
  'Биомеханика описывает работу вектора через углы кисти, локтя и плеча (в плане — рабочие углы `workingAngle`: локоть 90/110/120°,':
    "Biomechanics describes the vector's work through wrist, elbow and shoulder angles (in the plan — `workingAngle` working angles: elbow 90/110/120°,",
  'положение предплечья и направление). В репозитории — диагностика по 12 точкам/углам; это практическая модель для выбора упражнений,':
    'forearm position and direction). The repository has diagnostics by 12 points/angles; this is a practical model for exercise selection,',
  'а не строгая физиологическая норма.': 'not a strict physiological standard.',
  'Журнал схваток (фолы, срыв, ремень, центр, финиш) и разбор тактики.':
    'Match log (fouls, slip, strap, center, finish) and tactics review.',
  'Table-IQ — учёт эпизодов стола: фолы, срывы, ремень, удержание центра, победа и время финиша. Движок строит подсказки и инъекции':
    'Table-IQ tracks table episodes: fouls, slips, strap, holding center, win and finish time. The engine builds hints and injects',
  'коррекций (например, containment при частых срывах); логика — практика проекта, а не исследование.':
    'corrections (for example, containment with frequent slips); the logic is project practice, not research.',
  Спарринг: 'Sparring',
  'Тренировочная схватка с контролем интенсивности.': 'A training match with controlled intensity.',
  'Спарринг — практическая схватка в плане, где интенсивность задают (например, 70/90/100%) и учитывают разницу в весе/силе с партнёром.':
    'Sparring is a practical match in the plan where intensity is set (for example, 70/90/100%) and the weight/strength difference with the partner is taken into account.',
  '100% спарринг не ставят в каждую неделю и особенно в делод/пик; это практика безопасности, а не формальная норма.':
    '100% sparring is not scheduled every week, especially not in deload/peak; this is a safety practice, not a formal rule.',
  'PED-контекст': 'PED context',
  'Учёт фарма-статуса (off/on/cruise/TRT/PCT) без назначений и пропаганды.':
    'Accounting for pharma status (off/on/cruise/TRT/PCT) without prescriptions or promotion.',
  'PED-контекст — слой, который честно учитывает заявленный фарма-статус и препараты только как фактор восстановления/объёма,':
    'PED context is a layer that honestly considers the declared pharma status and drugs only as a recovery/volume factor,',
  'не выдавая протоколов и доз. Приложение не назначает запрещённые вещества и не заменяет врача; при декларировании статуса':
    'without providing protocols or doses. The app does not prescribe prohibited substances and does not replace a doctor; when status is declared',
  'показывается дисклеймер о рисках и вред-редукции.': 'a disclaimer about risks and harm reduction is shown.',
  'PCT — посткурсовая терапия': 'PCT — post-cycle therapy',
  'Период восстановления после курса; в плане — фаза `pct` с осторожной нагрузкой.':
    'The recovery period after a cycle; in the plan — the `pct` phase with cautious load.',
  'PCT (post-cycle therapy) — медицински контролируемый этап восстановления после курса; в ARM-контексте это фаза `pct`,':
    'PCT (post-cycle therapy) is a medically supervised recovery stage after a cycle; in the ARM context it is the `pct` phase,',
  'где план снижает нагрузку и не стимулирует гонку за объёмом. Приложение не назначает препараты PCT и не даёт схем:':
    'where the plan reduces load and does not encourage a race for volume. The app does not prescribe PCT drugs and does not give protocols:',
  'любые решения — только с врачом; см. дисклеймер.': 'any decisions only with a doctor; see the disclaimer.',
  'Cruise (поддержка)': 'Cruise (maintenance)',
  'Период между курсами на поддерживающем фарма-статусе (в контексте плана).':
    'The period between cycles on maintenance pharma status (in the plan context).',
  'Cruise — разговорное обозначение поддерживающего периода между курсами; в ARM-контексте статус `cruise` учитывается как фактор':
    'Cruise is the colloquial name for the maintenance period between cycles; in the ARM context the `cruise` status is considered a factor',
  'восстановления/планирования, без выдачи схем и доз. Приложение не пропагандирует употребление; решения — с врачом.':
    'of recovery/planning, without providing protocols or doses. The app does not promote use; decisions are with a doctor.',
  'Применение препарата вне одобренных показаний/инструкции.': 'Use of a drug outside the approved indications/label.',
  'Off-label — использование лекарства способом или по показанию, не указанному в официальной инструкции.':
    'Off-label is the use of a medicine in a way or for an indication not specified in the official label.',
  'В ARM-контексте это фактор риска и повод для дисклеймера; приложение не рекомендует off-label-применение и не заменяет врача.':
    'In the ARM context this is a risk factor and a reason for a disclaimer; the app does not recommend off-label use and does not replace a doctor.',
  'arm-ped-methodology.ts / медицинский дисклеймер': 'arm-ped-methodology.ts / medical disclaimer',
  'Вред-редукция': 'Harm reduction',
  'Снижение рисков без романтизации и без выдачи запрещённых схем.':
    'Risk reduction without romanticizing and without providing prohibited protocols.',
  'Вред-редукция (harm reduction) — подход, который информирует о рисках и безопасных границах тренировок, не поощряя опасное поведение.':
    'Harm reduction is an approach that informs about risks and safe training boundaries without encouraging dangerous behavior.',
  'В PED-контексте приложение говорит о рисках и враче, не даёт протоколов препаратов; в тренировках включает гейты боли/сухожилий.':
    'In the PED context the app talks about risks and a doctor and does not give drug protocols; in training it enables pain/tendon gates.',
  Дисклеймер: 'Disclaimer',
  'План и объяснения — не медицинское назначение и не диагноз.':
    'The plan and explanations are not a medical prescription or a diagnosis.',
  'Дисклеймер напоминает: материал носит образовательно-тренировочный характер, не является медицинской рекомендацией,':
    'The disclaimer reminds that the material is educational and training-related, is not a medical recommendation,',
  'диагнозом или назначением лечения/препаратов. При острой боли, травме, красных флагах или вопросах фармы — остановиться и обратиться к врачу;':
    'diagnosis or prescription of treatment/drugs. With acute pain, injury, red flags or pharma questions, stop and see a doctor;',
  'решения по допуску и лечению — только за специалистом.':
    'decisions on clearance and treatment are only for a specialist.',
  'методика ARM / медицинский дисклеймер проекта': 'ARM methodology / project medical disclaimer',
  'Фаза схватки': 'Match phase',
  'Этапы матча: setup → Ready…Go → старт → середина → пин.': 'Match stages: setup → Ready…Go → start → middle → pin.',
  'Фазовая карта схватки делит матч на установку хвата, ожидание Ready…Go, старт (0–1 с), середину и пин.':
    'The match phase map divides the match into grip setup, waiting for Ready…Go, the start (0–1 s), the middle and the pin.',
  'Каждая фаза имеет доминантные мышцы, типовые срывы и WAF-риски; в плане фазы связывают слабые точки с упражнениями и дриллами.':
    'Each phase has dominant muscles, typical slips and WAF risks; in the plan, phases link weak points to exercises and drills.',
  'Модель тейпера (WAF / short / adaptive)': 'Taper model (WAF / short / adaptive)',
  'Выбор длины и формы тейпера: WAF-окно, короткий или адаптивный.':
    'Choosing the taper length and shape: WAF window, short or adaptive.',
  'Модель тейпера определяет, сколько недель до старта снижать объём и как учитывать готовность/ACWR. WAF-окно в планировщике (3 недели) —':
    'The taper model determines how many weeks before the contest to reduce volume and how to account for readiness/ACWR. The WAF window in the planner (3 weeks) is',
  'спортивная практика; короткий/адаптивный тейпер короче и использует множители готовности. Выбор зависит от календаря и самочувствия,':
    'sport practice; the short/adaptive taper is shorter and uses readiness multipliers. The choice depends on the calendar and how you feel,',
  'а не является доказанной нормой.': 'and is not a proven standard.',
  'TRT / заместительная терапия': 'TRT / replacement therapy',
  'Тестостерон-заместительная терапия под контролем врача (контекст).':
    "Testosterone replacement therapy under a doctor's supervision (context).",
  'TRT — терапия заместительного уровня тестостерона, назначенная и контролируемая врачом. В ARM-плане статус может учитываться как':
    'TRT is replacement-level testosterone therapy prescribed and supervised by a doctor. In the ARM plan the status may be considered as',
  'фактор восстановления; приложение не назначает и не корректирует дозы, не заменяет эндокринолога и не поощряет самолечение.':
    'a recovery factor; the app does not prescribe or adjust doses, does not replace an endocrinologist and does not encourage self-medication.',
  'arm-types.ts (pharmaPhase: trt) / дисклеймер': 'arm-types.ts (pharmaPhase: trt) / disclaimer',
  'ped-контекст': 'ped-context',
  'тест-неделя': 'test-week',
  'возврат к нагрузке': 'return-to-load',
  'сухожильный лимит': 'tendon-limit',
  'весовая категория': 'weight class',
  'возрастная группа': 'age group',
  'para-класс': 'para-class',
  'вред-редукция': 'harm-reduction',
  'техника (learn)': 'technique (learn)',
  'изометрия (isometric)': 'isometrics (isometric)',
  'нагрузка (load)': 'load',
  'интеграция (integrate)': 'integration (integrate)',
  'техника/постановка движения — практика': 'technique/movement setup — practice',
  'изометрия/холд — практика': 'isometrics/hold — practice',
  'рабочая доза ARM_CORRECTIONS — практика': 'working dose from ARM_CORRECTIONS — practice',
  'перенос в основную работу/стол — практика': 'transfer to main work/table — practice',
  'учим движение без спешки: RIR/повторы из ARM_CORRECTIONS, затем изометрия':
    'learn the movement without rushing: RIR/reps from ARM_CORRECTIONS, then isometrics',
  'холд в рабочей позиции: holdSeconds из ARM_CORRECTIONS или 10 с (практика arm-rehab)':
    'hold in the working position: holdSeconds from ARM_CORRECTIONS or 10 s (arm-rehab practice)',
  'рабочая доза: +1 сет по волне waveSetsFor (ARM wave), кап perExerciseCap':
    'working dose: +1 set by the waveSetsFor wave (ARM wave), cap perExerciseCap',
  'возврат к базовой дозе и переносу в основную работу/стол': 'back to the base dose and transfer to main work/table',
  'weakPoints: мышца «{0}» ({1}) не привязана к мёртвой точке ARM_BIOMECH — отброшена.':
    'weakPoints: muscle "{0}" ({1}) is not mapped to an ARM_BIOMECH dead point — discarded.',
  'weakPoints: «{0}» не из ARM_WEAK_POINTS/ARM_MUSCLES — отброшено.':
    'weakPoints: "{0}" is not from ARM_WEAK_POINTS/ARM_MUSCLES — discarded.',
  'weakPoints: больше {0} точек — оставлены первые {1} ({2}); отброшены: {3}.':
    'weakPoints: more than {0} points — the first {1} kept ({2}); discarded: {3}.',
  'ARM_CORRECTIONS (база)': 'ARM_CORRECTIONS (base)',
  'Точка {0}{1}{2}.': 'Point {0}{1}{2}.',
  'Фаза {0} — {1} (эвристика).': 'Phase {0} — {1} (heuristic).',
  ', повторы ≤{0}': ', reps ≤{0}',
  'Травма: объём ×{0}{1} (armInjury*).': 'Injury: volume ×{0}{1} (armInjury*).',
  'каталог ARM / ARM_CORRECTIONS': 'ARM catalog / ARM_CORRECTIONS',
  'weeks {0} вне {1}..{2} — установлено {3}.': 'weeks {0} outside {1}..{2} — set to {3}.',
  'weeks «{0}» не число — установлено {1}.': 'weeks "{0}" is not a number — set to {1}.',
  'weakPoints не заданы — корректирующий блок не построен (weeks: []).':
    'weakPoints not set — corrective block not built (weeks: []).',
  'weakPoints не распознаны (ARM_WEAK_POINTS/ARM_MUSCLES) — корректирующий блок не построен (weeks: []).':
    'weakPoints not recognized (ARM_WEAK_POINTS/ARM_MUSCLES) — corrective block not built (weeks: []).',
  'Точка {0}: нет данных ARM_CORRECTIONS/ARM_BIOMECH — пропущена.':
    'Point {0}: no ARM_CORRECTIONS/ARM_BIOMECH data — skipped.',
  'Точка {0}: мышца {1} исключена травмой — точка пропущена.':
    'Point {0}: muscle {1} excluded by injury — point skipped.',
  'Точка {0}: травма ограничивает объём ×{1}{2} (armInjury*).': 'Point {0}: injury limits volume ×{1}{2} (armInjury*).',
  'Точка {0}: нет доступных упражнений{1} — точка пропущена.': 'Point {0}: no available exercises{1} — point skipped.',
  'Нет доступных корректирующих упражнений (оборудование/травмы/пулы) — блок пуст (weeks: []).':
    'No available corrective exercises (equipment/injuries/pools) — block is empty (weeks: []).',
  'Точки блока ({0} из {1}): {2}.': 'Block points ({0} of {1}): {2}.',
  '{0} нед: фазы {1} (консервативная практика/эвристика, не медицинское назначение).':
    '{0} wk: phases {1} (conservative practice/heuristic, not a medical prescription).',
  'Дозы: ARM_CORRECTIONS + doseForCauseV2 (сеты/повторы/RIR/%) и waveSetsFor (+1 сет в load); лимиты — perExerciseCap/sessionLimitsForArm; оборудование — armEquipmentAllows; травмы — armInjuryVolumeFactor/armInjuryRepsCap.':
    'Doses: ARM_CORRECTIONS + doseForCauseV2 (sets/reps/RIR/%) and waveSetsFor (+1 set in load); limits — perExerciseCap/sessionLimitsForArm; equipment — armEquipmentAllows; injuries — armInjuryVolumeFactor/armInjuryRepsCap.',
  'Кю: armExerciseWhy (если есть), иначе technique каталога ARM. Пулы — ARM_CORRECTIONS/poolWithTopup.':
    'Cue: armExerciseWhy (if present), otherwise the ARM catalog technique. Pools — ARM_CORRECTIONS/poolWithTopup.',
  'Оборудование: [{0}] — упражнения вне списка отфильтрованы.':
    'Equipment: [{0}] — exercises outside the list are filtered out.',
  'Нумерация недель с {0}.': 'Week numbering from {0}.',
  'Неделя {0} ({1}/{2}): фаза {3} — {4} (практика/эвристика).':
    'Week {0} ({1}/{2}): phase {3} — {4} (practice/heuristic).',
  'Упражнений урезано до лимита сессии {0} (sessionLimitsForArm; снято {1}).':
    'Exercises trimmed to the session limit {0} (sessionLimitsForArm; removed {1}).',
  'Сеты урезаны до лимита сессии {0} (sessionLimitsForArm).':
    'Sets trimmed to the session limit {0} (sessionLimitsForArm).',
  'Итого: упражнений {0}/{1}, сетов {2}/{3} (уровень {4}{5}).':
    'Total: exercises {0}/{1}, sets {2}/{3} (level {4}{5}).',
  'Холд: {0} с — holdSeconds из ARM_CORRECTIONS либо практика 10 с.':
    'Hold: {0} s — holdSeconds from ARM_CORRECTIONS or the 10 s practice.',
  'Переданный снапшот правил не относится к WAF.': 'The passed rules snapshot does not belong to WAF.',
  'Нужен непустой ID заявки.': 'A non-empty entry ID is required.',
  'Вес тела должен быть положительным конечным числом.': 'Body weight must be a positive finite number.',
  'В заявке нужно указать левую или правую руку.': 'The entry must specify the left or right hand.',
  'Возраст участника вне представленных возрастных категорий WAF.':
    "The participant's age is outside the WAF age categories provided.",
  'Запрошенной категории {0} нет в снапшоте.': 'The requested category {0} is not in the snapshot.',
  'Запрошенная категория {0} не соответствует полу, возрасту или Para-классу.':
    'The requested category {0} does not match the sex, age or Para class.',
  'Подходящая категория WAF в снапшоте не представлена.': 'A suitable WAF category is not present in the snapshot.',
  'Правило мульти-зачёта 1.4.7 разрешает выбранную категорию.':
    'The multi-standings rule 1.4.7 allows the selected category.',
  'Правило мульти-зачёта 1.4.7 не разрешает выбранную категорию.':
    'The multi-standings rule 1.4.7 does not allow the selected category.',
  'Время старта должно быть корректной ISO-датой.': 'The start time must be a valid ISO date.',
  'Записи взвешивания нет; для допуска нужно зафиксированное взвешивание.':
    'There is no weigh-in record; eligibility requires a recorded weigh-in.',
  'Статус одобренных весов неизвестен.': 'The approved-scales status is unknown.',
  'Статус поправки на одежду неизвестен.': 'The clothing allowance status is unknown.',
  'Статус учёта искусственных конечностей неизвестен.': 'The artificial limbs status is unknown.',
  'Время взвешивания должно быть корректной ISO-датой.': 'The weigh-in time must be a valid ISO date.',
  'Окно взвешивания нельзя проверить без корректного времени старта.':
    'The weigh-in window cannot be checked without a valid start time.',
  'Взвешивание должно быть за {0}–{1} ч до старта.': 'Weigh-in must be {0}–{1} h before the start.',
  'Взвешивание за {0} ч до старта.': 'Weigh-in {0} h before the start.',
  'Вес на взвешивании должен быть положительным конечным числом.':
    'The weigh-in weight must be a positive finite number.',
  'Весы на взвешивании отмечены как одобренные.': 'The scales at weigh-in are marked as approved.',
  'WAF требует одобренные весы.': 'WAF requires approved scales.',
  'Поправка на одежду нулевая, как требуется.': 'The clothing allowance is zero, as required.',
  'Поправка на одежду неизвестна.': 'The clothing allowance is unknown.',
  'WAF {0} не допускает поправку на одежду.': 'WAF {0} does not allow a clothing allowance.',
  'Учёт искусственных конечностей зафиксирован.': 'Artificial limbs status is recorded.',
  'Учёт искусственных конечностей неизвестен.': 'Artificial limbs status is unknown.',
  'Искусственные конечности должны быть отмечены как включённые.': 'Artificial limbs must be marked as included.',
  'Измеренный вес попадает в категорию {0}.': 'The measured weight falls into category {0}.',
  'Измеренный вес не попадает в категорию {0}.': 'The measured weight does not fall into category {0}.',
  'Весовую категорию нельзя выбрать без корректной категории.':
    'A weight class cannot be selected without a valid category.',
  'Слабые зоны не выявлены — баланс': 'No weak zones identified — balance',
  'VBT — стоп: потеря {0}%': 'VBT — stop: {0}% loss',
  'VBT — предупреждение: потеря {0}%': 'VBT — warning: {0}% loss',
  'VBT — норма: {0}%': 'VBT — normal: {0}%',
  'MRV бокового давления {0} — низкий (плечевой сустав), кап 3/нед первые 4 нед':
    'Side-pressure MRV {0} — low (shoulder joint), cap 3/wk for the first 4 wks',
  'Стол: план не подключён — доля столовых сессий не оценена (подключи план из Арм-конструктора)':
    'Table: no plan connected — share of table sessions not assessed (connect a plan from the Arm constructor)',
  'Сессии стола {0}% <30% — для армрестлинга мало стола (Кузнецов VIII ≥50%)':
    'Table sessions {0}% <30% — too little table work for armwrestling (Kuznetsov VIII ≥50%)',
  'Сессии стола {0}% ≥50% — норма': 'Table sessions {0}% ≥50% — normal',
  'Сессии стола {0}% — норма': 'Table sessions {0}% — normal',
  '; спортивная работа {0} — без капа': '; sport-specific work {0} — no cap',
  'Сухожилия: план не подключён — недельная нагрузка не оценена (подключи план из Арм-конструктора)':
    'Tendons: no plan connected — weekly load not assessed (connect a plan from the Arm constructor)',
  'Кондиционирование сухожилий {0} > {1} (эвристика уровня){2}': 'Tendon conditioning {0} > {1} (level heuristic){2}',
  'Кондиционирование сухожилий {0}/{1} — в допуске{2}': 'Tendon conditioning {0}/{1} — within the limit{2}',
  'Асимметрия L/R {0}% ≥12% — критично (кап 12.47% элита)': 'L/R asymmetry {0}% ≥12% — critical (elite cap 12.47%)',
  'Асимметрия L/R {0}% ≥7% — добавить слабую сторону (Bezkorovainyi)':
    'L/R asymmetry {0}% ≥7% — add the weak side (Bezkorovainyi)',
  'Асимметрия L/R {0}% — в допуске <7%': 'L/R asymmetry {0}% — within the limit <7%',
  'Точка бокового давления выбрана, но план не подключён — объём бокового давления не оценён, контроль плечевого сустава недоступен (подключи план из Арм-конструктора)':
    'The side-pressure point is selected, but no plan is connected — side-pressure volume not assessed, shoulder joint control unavailable (connect a plan from the Arm constructor)',
  'План не подключён — оценка side-объёма и humerus/баланса недоступна (подключи план из Арм-конструктора)':
    'No plan connected — side-volume and humerus/balance assessment unavailable (connect a plan from the Arm constructor)',
  'Механизм-ориентированная модель: сустав/сухожилие/баланс — с уровнями, без общего score':
    'Mechanism-oriented model: joint/tendon/balance — with levels, no overall score',
  '{0}: твой {1}° вне {2}-{3}° → {4}': '{0}: your {1}° is outside {2}-{3}° → {4}',
  '{0}: {1} кг (сингл{2})': '{0}: {1} kg (single{2})',
  '{0}: {1} кг ({2}+RIR{3} — вне окна Эпли, ориентир)':
    '{0}: {1} kg ({2}+RIR{3} — outside the Epley window, guideline)',
  '{0}: {1} кг × {2} @RIR{3} → e1RM {4} кг{5}': '{0}: {1} kg × {2} @RIR{3} → e1RM {4} kg{5}',
  '{0}: холд {1} кг × {2} с → максимум {3} кг': '{0}: hold {1} kg × {2} s → max {3} kg',
  'grip_crush: CoC {0} → {1} кг (оценка по ступени, не замер)':
    'grip_crush: CoC {0} → {1} kg (estimate by step, not a measurement)',
  'Калибровка: нет замеров — веса остаются «по RIR».': 'Calibration: no measurements — weights remain "by RIR".',
  'grip_support: min(RT {0}, Axle {1}) = {2} кг — один пул, безопасный минимум':
    'grip_support: min(RT {0}, Axle {1}) = {2} kg — one pool, safe minimum',
  'Калибровка: замеры не распознаны (нужны вес и повторы/холд).':
    'Calibration: measurements not recognized (weight and reps/hold required).',
  'Уровень по тестам: {0} (средний балл {1}).': 'Level by tests: {0} (average score {1}).',
  'Все замеры — оценочные (высокие повторы/ступени): перепроверьте на 5–8 повторах.':
    'All measurements are estimates (high reps/steps): recheck at 5–8 reps.',
  '{0}: CoC — нужен уровень эспандера, вес не калибрует':
    '{0}: CoC — the gripper level is required, weight does not calibrate',
  '{0}: холд ≠ сингл — вес не калибрует': '{0}: hold ≠ single — weight does not calibrate',
  '{0}: нет правила калибровки из теста': '{0}: no calibration rule from the test',
  'Из тестовой недели: замеров {0}, пропущено {1}.': 'From test week: measurements {0}, skipped {1}.',
  'Сгибание кисти (ремень/штанга)': 'Wrist curl (strap/bar)',
  '1 подход 5–8 повт @RIR 2': '1 set of 5–8 reps @RIR 2',
  'Пронация — холд на блоке': 'Pronation — hold on the block',
  'холд до отказа, 10–20 с': 'hold to failure, 10–20 s',
  'Кисть — cup-холд': 'Wrist — cup hold',
  'холд 10–20 с на рабочем весе': 'hold 10–20 s at working weight',
  '1 сингл (максимум)': '1 single (max)',
  'Щипок (plate pinch)': 'Pinch (plate pinch)',
  'Боковое давление': 'Side pressure',
  '1 сингл или 3–5 повт': '1 single or 3–5 reps',
  'Эспандер CoC': 'CoC gripper',
  'закрытый уровень (0…4)': 'closed level (0…4)',
  'Тяжёлых хвата уже 2/нед — третий запрещён (CNS). Только RPE≤7.':
    'There are already 2 heavy grip sessions/wk — a third is forbidden (CNS). Only RPE≤7.',
  'CNS-лимит: 2 тяжёлых хвата/нед исчерпан.': 'CNS limit: 2 heavy grip sessions/wk exhausted.',
  'С тяжёлых тяг прошло <24ч — хват перенести (минимум 24ч).':
    'Less than 24 h have passed since heavy pulls — move the grip session (minimum 24 h).',
  'Разнос grip ↔ тяги: минимум 24ч.': 'Space grip ↔ pulls: at least 24 h.',
  'Max-сингл + max-hold в один день при суставной боли — запретить одно, RPE→7.':
    'Max single + max hold on one day with joint pain — forbid one, RPE→7.',
  'High-intensity комбинация при боли запрещена.': 'High-intensity combination is forbidden with pain.',
  'Max-сингл + max-hold в один день — высокая CNS-цена, следить за суставами.':
    'Max single + max hold on one day — high CNS cost, watch the joints.',
  '3+ сессий спад подряд — делоад: −40% объёма, RPE≤6, без максимумов.':
    '3+ sessions of decline in a row — deload: −40% volume, RPE≤6, no maxes.',
  'Накопленная CNS-усталость — делоад.': 'Accumulated CNS fatigue — deload.',
  'Суставная боль: тяжёлый запрещён, только объём RPE7.': 'Joint pain: heavy is forbidden, only volume at RPE7.',
  'Боль — не тренировать сквозь (только объём).': 'Pain — do not train through it (volume only).',
  'CNS-допуск: тяжёлый хват разрешён.': 'CNS clearance: heavy grip is allowed.',
  'CNS-допуск: лимиты не превышены.': 'CNS clearance: limits not exceeded.',
  'CNS: в дневнике уже {0} тяжёлых (RPE≥8) за 7 дней — план облегчён ×0.8, максимумы запрещены.':
    'CNS: the diary already has {0} heavy sessions (RPE≥8) in 7 days — plan lightened ×0.8, maxes forbidden.',
  делод: 'deload',
  'тейпер/пик': 'taper/peak',
  '⊘ {0} — нед {1} {2}, пропуск': '⊘ {0} — wk {1} {2}, skipped',
  '⚠ {0} — нет в каталоге': '⚠ {0} — not in the catalog',
  '⚠ {0} — нет сессии (нед {1})': '⚠ {0} — no session (wk {1})',
  '⊘ {0} уже есть в {1} (нед {2})': '⊘ {0} is already in {1} (wk {2})',
  '⊘ {0} превысит budget {1} (нед {2}: {3}+{4})': '⊘ {0} will exceed budget {1} (wk {2}: {3}+{4})',
  '⊘ {0} — сессии переполнены ({1}, нед {2})': '⊘ {0} — sessions are full ({1}, wk {2})',
  '⊘ {0} уже есть в {1} (фолбэк, нед {2})': '⊘ {0} is already in {1} (fallback, wk {2})',
  техника: 'technique',
  'Армлифтинг-коррекция @{0}%{1}': 'Armlifting correction @{0}%{1}',
  'Коррекция слабого звена хвата: {0} {1}×{2} ({3})': 'Weak grip link correction: {0} {1}×{2} ({3})',
  '{0} · часть 2: {1} сета': '{0} · part 2: {1} sets',
  'Вторая часть коррекции: {0} сетов > капа {1}, остаток на {2}':
    'Second part of the correction: {0} sets > cap {1}, remainder to {2}',
  '↔ {0}: {1} сетов > капа {2} — {3} на {4}': '↔ {0}: {1} sets > cap {2} — {3} to {4}',
  '⚠ {0}: {1} сетов > капа {2} — урезано до {3} (нет места под второй гриппер)':
    '⚠ {0}: {1} sets > cap {2} — trimmed to {3} (no room for a second gripper)',
  '✓ {0} → {1} {2}×{3} @{4}кг (нед {5})': '✓ {0} → {1} {2}×{3} @{4}kg (wk {5})',
  'Армлифтинг-диагностика: инъецировано {0} коррекций хвата': 'Armlifting diagnostics: {0} grip corrections injected',
  'Порядок в дне: {0}': 'Order in the day: {0}',
  'Отрыв локтя': 'Elbow lift',
  'давление через подушку, локоть — якорь': 'pressure through the pad, elbow as anchor',
  'Плечо за центр': 'Shoulder past center',
  'кор-якорь + тяга на себя, не валиться': 'core anchor + pull toward yourself, do not fall over',
  'Потеря peg': 'Peg loss',
  'свободная рука на peg до Stop': 'free hand on the peg until Stop',
  'Срыв хвата': 'Grip slip',
  'containment + cup, strap-сессия заранее': 'containment + cup, strap session in advance',
  'Фальстарт-риск': 'False-start risk',
  'старт только по Go': 'start only on Go',
  '{0}: нет данных — оцени 0–3.': '{0}: no data — rate 0–3.',
  'Слипы чистые — готовь strap заранее (нейтральный слип → лямка).':
    'Slips are clean — prepare the strap in advance (neutral slip → strap).',
  'Слипы в проигрыше — фол-риск: не срываться уходя (>2/3 = фол+поражение), лучше ремень по процедуре.':
    'Slips while losing — foul risk: do not slip on the way out (>2/3 = foul+loss), take the strap by procedure instead.',
  'Слипы смешанные — раздели: чистые → strap-готовность, losing → дисциплина.':
    'Mixed slips — split them: clean → strap readiness, losing → discipline.',
  'Слипов в журнале нет.': 'No slips in the log.',
  'Фол-рейт {0}/схватку{1}': 'Foul rate {0}/match{1}',
  'Фол-профиль: {0} {1}{2}': 'Foul profile: {0} {1}{2}',
  'Палец (большой)': 'Finger (thumb)',
  Перепонка: 'Web space',
  Запястье: 'Wrist',
  'Локоть снаружи': 'Outer elbow',
  'Локоть внутри': 'Inner elbow',
  Плечо: 'Shoulder',
  'Большой болит: щипок стоп, support и crush можно': 'Thumb hurts: stop pinch, support and crush are OK',
  'Перепонка болит: широкий щипок стоп, Hub и support можно':
    'Web space hurts: stop wide pinch, Hub and support are OK',
  'Запястье болит: толстый гриф стоп, лёгкие экстензоры и crush можно':
    'Wrist hurts: stop thick bar, light extensors and crush are OK',
  'Локоть снаружи: пронация и crush под вопросом, лёгкий support можно':
    'Outer elbow: pronation and crush are in question, light support is OK',
  'Локоть внутри: сгибатели и щипок стоп, экстензоры можно': 'Inner elbow: stop flexors and pinch, extensors are OK',
  'Плечо болит: тяги сверху стоп, низкие carries можно': 'Shoulder hurts: stop overhead pulls, low carries are OK',
  онемение: 'numbness',
  отёк: 'swelling',
  'ночная боль': 'night pain',
  'Стоп: {0} — к врачу, хват не грузить': 'Stop: {0} — see a doctor, do not load the grip',
  'Зоны боли не отмечены': 'Pain zones not marked',
  'дисциплина совпадает': 'discipline matches',
  'гибрид подходит частично': 'hybrid fits partially',
  'чужая дисциплина': 'different discipline',
  'уровень подходит': 'level fits',
  'уровень выше требуемого': 'level above required',
  'уровень ниже требуемого': 'level below required',
  'длина 1-в-1 ({0} нед)': 'length 1-to-1 ({0} wk)',
  'длина рядом ({0} vs {1})': 'length close ({0} vs {1})',
  'длина далеко ({0} vs {1})': 'length far ({0} vs {1})',
  'частота совпадает': 'frequency matches',
  'есть тейпер под пик': 'has a taper for the peak',
  'объёмная база': 'volume base',
  кабель: 'cable',
  блок: 'pulley block',
  'нужен регулируемый блок': 'adjustable pulley block needed',
  эспандер: 'gripper',
  хват: 'grip',
  'желателен эспандер/хват': 'gripper/grip desirable',
  'crush-фокус': 'crush focus',
  'Цикл не найден.': 'Cycle not found.',
  '{0}: {1} нед, {2}×/нед, {3}. {4} Делоад: {5}': '{0}: {1} wk, {2}×/wk, {3}. {4} Deload: {5}',
  'Нет недель.': 'No weeks.',
  'Симуляция старта': 'Contest simulation',
  'Нет рабочей недели под протокол.': 'No working week for the protocol.',
  'Нет {0}-упражнения для протокола.': 'No {0} exercise for the protocol.',
  'Нет упражнения {0} в каталоге.': 'No exercise {0} in the catalog.',
  'Протокол пережима в пике: 3×3 удержание 8–12с, 1 макс-попытка главным событием.':
    'Overcrush protocol in the peak: 3×3 hold 8–12 s, 1 max attempt as the main event.',
  'Протокол негативов: 4×3, эксцентрик 5с.': 'Negatives protocol: 4×3, 5 s eccentric.',
  'Grip-протокол: пережим вместо «{0}» ({1}, нед {2}).': 'Grip protocol: overcrush instead of "{0}" ({1}, wk {2}).',
  'Grip-протокол: негативы вместо «{0}» ({1}, нед {2}).': 'Grip protocol: negatives instead of "{0}" ({1}, wk {2}).',
  'Потеря ≥{0}% — стоп, риск tendon, снизить вес': 'Loss ≥{0}% — stop, tendon risk, reduce the weight',
  'Потеря {0}–{1}% — на грани, +1 день отдыха': 'Loss {0}–{1}% — borderline, +1 rest day',
  'Потеря {0}% — в допуске (<{1}%)': 'Loss {0}% — within the limit (<{1}%)',
  'Введи скорость (м/с) для двух подходов — loss считается между 1-м и 2-м':
    'Enter velocity (m/s) for two sets — loss is calculated between the 1st and 2nd',
  'Замер 1 есть — сделай 2-й подход и введи скорость, loss посчитается между ними':
    'Measurement 1 is in — do the 2nd set and enter velocity, loss will be calculated between them',
  База: 'Base',
  Сила: 'Strength',
  Пик: 'Peak',
  Переход: 'Transition',
  'база (гипертрофия)': 'base (hypertrophy)',
  сила: 'strength',
  пик: 'peak',
  переход: 'transition',
  тяж: 'heavy',
  техник: 'technique',
  памп: 'pump',
  Тест: 'Test',
  лёг: 'light',
  'Арм-план': 'Arm plan',
  'Цикл: {0}': 'Cycle: {0}',
  'Фаза года «{0}»: {1}': 'Year phase "{0}": {1}',
  'Блок: {0} ({1} нед)': 'Block: {0} ({1} wk)',
  '{0} · приоритет {1}': '{0} · priority {1}',
  'Арм-макро {0} нед: {1}': 'Arm macro {0} wk: {1}',
  'Годовой блок «{0}» → цикл {1} ({2} нед, {3})': 'Annual block "{0}" → cycle {1} ({2} wk, {3})',
  'Годовой блок «{0}» → цикл {1}': 'Annual block "{0}" → cycle {1}',
  'Объём +{0} @65-70%': 'Volume +{0} @65-70%',
  'Стресс-контроль: {0}, изометрия': 'Stress control: {0}, isometric',
  'Техника 8-12 @60-65%': 'Technique 8-12 @60-65%',
  'Спец-блок {0} нед: {1} · дни {2}': 'Spec block {0} wk: {1} · days {2}',
  'Нет точек — спец-блок не нужен': 'No points — no spec block needed',
  'Делоад суперматча: {0}×{1}с, объём −40%.': 'Supermatch deload: {0}×{1} s, volume −40%.',
  'Суперматч: {0} раундов × {1}с / отдых {2}с. Пин-холды в слабом углу + скорость.':
    'Supermatch: {0} rounds × {1} s / rest {2} s. Pin holds in the weak angle + speed.',
  'Объём ×{0}': 'Volume ×{0}',
  'Side → изометрия': 'Side → isometric',
  'Дневник в норме — план без изменений.': 'Diary is fine — plan unchanged.',
  'точка срыва': 'failure point',
  'релевантный тест ({0})': 'relevant test ({0})',
  мобильность: 'mobility',
};

export default DICT;
