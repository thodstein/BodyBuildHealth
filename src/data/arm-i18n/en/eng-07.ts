/** ARM EN словарь — партиция eng-07. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'Нет сгонки: вес уже в категории или некорректные данные.':
    'No weight cut: weight is already in the category or the data is invalid.',
  'Сгонка не рассчитана: нет срока сгонки — дата старта не задана.':
    'Weight cut not calculated: no cut timeline — contest date is not set.',
  'Темп {0}%/нед выше цели {1}% — риск силы, добавить ккал.':
    'Rate {0}%/week above target {1}% — strength risk, add kcal.',
  'Темп {0}%/нед ниже цели — не успеете, начать раньше.':
    'Rate {0}%/week below target — you will not make it, start earlier.',
  'Сгонка {0} кг за {1} нед (−{2} кг/нед, {3}%/нед) — в плане.':
    'Weight cut {0} kg over {1} weeks (−{2} kg/week, {3}%/week) — in the plan.',
  'Присед со штангой (якорь)': 'Barbell squat (anchor)',
  'Становая (якорь)': 'Deadlift (anchor)',
  'Фермерская прогулка (якорь)': "Farmer's walk (anchor)",
  '30-40м': '30-40m',
  'Приложение не даёт протоколов water loading, sodium loading/restriction, сауны и диуретиков. Любые манипуляции водой/натрием — только под наблюдением врача/диетолога (квалифицированного спортивного диетолога); для армрестлинга их польза не доказана (ARM-специфичных РКИ нет).':
    'The app does not provide protocols for water loading, sodium loading/restriction, sauna, or diuretics. Any water/sodium manipulation is only under the supervision of a physician/dietitian (qualified sports dietitian); for armwrestling their benefit is not proven (no ARM-specific RCTs).',
  'Helms 2014 (контест-подготовка; не ARM-специфичный источник)':
    'Helms 2014 (contest prep; not an ARM-specific source)',
  'Общая ссылка-предупреждение из дисклеймера; ARM-специфичных РКИ по манипуляциям водой/натрием нет, протоколы из источника не выводятся.':
    'General warning reference from the disclaimer; there are no ARM-specific RCTs on water/sodium manipulation, protocols are not derived from the source.',
  'Приложение не даёт протоколов воды/натрия/сауны/диуретиков; манипуляции — только под наблюдением врача/квалифицированного спортивного диетолога.':
    'The app does not provide water/sodium/sauna/diuretic protocols; manipulations only under the supervision of a physician/qualified sports dietitian.',
  'Общая ссылка-предупреждение из дисклеймера; конкретные протоколы воды/электролитов не переносятся.':
    'General warning reference from the disclaimer; specific water/electrolyte protocols are not transferred.',
  'Общая практика «пить как обычно/по жажде, небольшими порциями»; персональные схемы — не в приложении.':
    'General practice “drink as usual/by thirst, in small sips”; personal schemes are not in the app.',
  'Темп >1.5% массы тела/нед — чрезмерный/указывает на дегидратацию или небезопасные практики (NATA 2011).':
    'Rate >1.5% of body mass/week — excessive/indicates dehydration or unsafe practices (NATA 2011).',
  'Целевой темп приложения 0.5%/нед (М) / 0.4%/нед (Ж) — практика, не медицинская норма (ARM-специфичных РКИ нет); более быстрый темп — предупреждение, а не повод ускорять.':
    'App target rate 0.5%/week (M) / 0.4%/week (F) — practice, not a medical norm (no ARM-specific RCTs); a faster rate is a warning, not a reason to speed up.',
  'Общая ссылка-предупреждение из дисклеймера; ARM-специфичных протоколов воды/натрия не добавляет.':
    'General warning reference from the disclaimer; adds no ARM-specific water/sodium protocols.',
  'Не реализуются протоколы water loading / sodium loading/restriction / сауны / диуретиков.':
    'Protocols of water loading / sodium loading/restriction / sauna / diuretics are not implemented.',
  'Во время нагрузки не допускать потери >2% массы тела от дефицита воды; индивидуальные потребности в жидкости варьируются, персональный план — со спортивным диетологом.':
    'During loading, do not allow loss of >2% of body mass from water deficit; individual fluid needs vary, personal plan — with a sports dietitian.',
  'Приложение не задаёт индивидуальный питьевой план и не рассчитывает потери жидкости; только общее предупреждение и направление к спортивному диетологу.':
    'The app does not set an individual drinking plan and does not calculate fluid losses; only a general warning and referral to a sports dietitian.',
  'Индивидуальные потребности в жидкости варьируются; персональный план питания/гидратации — со спортивным диетологом.':
    'Individual fluid needs vary; personal nutrition/hydration plan — with a sports dietitian.',
  'Персональные цифры не выдаются; общая практика «по жажде, небольшими порциями» и врач/диетолог при вопросах.':
    'Personal numbers are not issued; general practice “by thirst, in small sips” and a physician/dietitian if questions arise.',
  'Гипогидратация снижает мышечную силу ~5.5%, выносливость ~8.3%, анаэробную мощность ~5.8%; активное обезвоживание хуже пассивного.':
    'Hypohydration reduces muscle strength ~5.5%, endurance ~8.3%, anaerobic power ~5.8%; active dehydration is worse than passive.',
  'Приложение не поощряет активное обезвоживание/агрессивную сгонку; темп выше цели — предупреждение.':
    'The app does not encourage active dehydration/aggressive weight cutting; a rate above target is a warning.',
  'Избыток гипотоничной жидкости сверх потерь → дилюционная гипонатриемия (Na <135 ммоль/л; тошнота/головокружение/головная боль/спутанность/судороги); профилактика — пить по жажде, не перегружать водой; это не диагноз, при симптомах — к врачу.':
    'Excess hypotonic fluid beyond losses → dilutional hyponatremia (Na <135 mmol/L; nausea/dizziness/headache/confusion/seizures); prevention — drink by thirst, do not overload with water; this is not a diagnosis, with symptoms — see a doctor.',
  'После взвешивания — пить как обычно/по жажде небольшими порциями, не перегружать водой; при симптомах остановиться и обратиться к врачу.':
    'After weigh-in — drink as usual/by thirst in small sips, do not overload with water; if symptoms occur, stop and consult a doctor.',
  'Быстрый набор веса после взвешивания не равен полному восстановлению гидратации/готовности; универсального превосходного протокола восстановления нет.':
    'Rapid weight regain after weigh-in does not equal full restoration of hydration/readiness; there is no universally superior recovery protocol.',
  'После взвешивания — привычная еда и питьё по жажде; набор веса ≠ полное восстановление гидратации/готовности.':
    'After weigh-in — familiar food and drinking by thirst; weight gain ≠ full restoration of hydration/readiness.',
  '«Поза» в ARM = стойка/хват рефери (процедура старта/фолы, старт в ремне или referee grip по согласию); BB-позирование (минуты/удержания) к армрестлингу не применимо.':
    '“Pose” in ARM = referee stance/grip (start procedure/fouls, start in a strap or referee grip by agreement); BB posing (minutes/holds) does not apply to armwrestling.',
  'Отдельные протоколы позирования/удержаний не добавляются; используются существующие arm-contest-sim / arm-warmup / arm-rulebook.':
    'Separate posing/hold protocols are not added; existing arm-contest-sim / arm-warmup / arm-rulebook are used.',
  'Практика/организационные напоминания, не медицинская рекомендация. {0} Агрессивная сгонка — только под наблюдением врача/диетолога. При признаках обезвоживания/боли/травмы — остановиться и обратиться к врачу. Правила сверяйте с организаторами (WAF 2026). Источники: Helms 2014 (doi:10.1186/1550-2783-11-20, PMID 24864135); ACSM 1996 (PMID 8926865); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104); ISSN 2025 (doi:10.1080/15502783.2025.2467909, PMID 40059405).':
    'Practice/organizational reminders, not a medical recommendation. {0} Aggressive weight cutting — only under the supervision of a physician/dietitian. With signs of dehydration/pain/injury — stop and consult a doctor. Verify the rules with the organizers (WAF 2026). Sources: Helms 2014 (doi:10.1186/1550-2783-11-20, PMID 24864135); ACSM 1996 (PMID 8926865); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104); ISSN 2025 (doi:10.1080/15502783.2025.2467909, PMID 40059405).',
  'Сверить с организаторами весовую категорию и время взвешивания: окно 24–30 ч до первого дня старта (не раньше 30 ч и не позже 24 ч).':
    'Verify with the organizers the weight category and weigh-in time: window 24–30 h before the first day of the contest (not earlier than 30 h and not later than 24 h).',
  'WAF 2026 Rules, разд. 1.4.2 (взвешивание); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4.2 (weigh-in); verify with the organizers',
  'Уточнить возрастной зачёт: по WAF 2026 (1.5) возраст считается по календарному году.':
    'Clarify age eligibility: per WAF 2026 (1.5) age is calculated by calendar year.',
  'WAF 2026 Rules, разд. 1.5 (возраст); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.5 (age); verify with the organizers',
  'Проверить документы, заявку и мульти-заявки: по WAF 2026 (1.4.7) набор зачётов зависит от возрастной группы и Para-класса.':
    'Check documents, application and multi-entries: per WAF 2026 (1.4.7) the set of classifications depends on the age group and Para class.',
  'WAF 2026 Rules, разд. 1.4.7 (мульти-зачёт); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4.7 (multi-classification); verify with the organizers',
  'Сверить сгонку к потолку категории (planWeightCut): темп приложения — практика, не медицинская норма (ARM-специфичных РКИ нет); оставить запас — вес должен регистрироваться в ноль, без скидки на одежду.':
    'Verify the weight cut to the category ceiling (planWeightCut): the app rate is practice, not a medical norm (no ARM-specific RCTs); leave a margin — weight must register at zero, with no clothing allowance.',
  'WAF 2026 Rules, разд. 1.4; arm-competition-prep.engine.ts (planWeightCut); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104): >1.5% массы тела/нед — чрезмерно':
    'WAF 2026 Rules, sec. 1.4; arm-competition-prep.engine.ts (planWeightCut); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104): >1.5% of body mass/week is excessive',
  'Сон и еда привычные, без новых продуктов и экспериментов; питьё — как обычно, небольшими порциями.':
    'Sleep and food as usual, no new products or experiments; fluids — as usual, in small sips.',
  'общая спортивная практика (не медицинская рекомендация)': 'general sports practice (not a medical recommendation)',
  'Собрать экипировку по правилам турнира (что разрешено — уточнить у организаторов); магнезию/канифоль и ремень проверить заранее.':
    'Assemble equipment per tournament rules (what is allowed — clarify with organizers); check chalk/rosin and strap in advance.',
  'WAF 2026 Rules, разд. 2.1–2.3 (оборудование), сверить с организаторами; arm-contest-sim.engine.ts (checklist)':
    'WAF 2026 Rules, sec. 2.1–2.3 (equipment), verify with the organizers; arm-contest-sim.engine.ts (checklist)',
  'Проверить вес на своих весах: если не укладываетесь в категорию — решить вопрос о переходе максимум на одну весовую выше (1.4.6) до взвешивания.':
    'Check weight on your own scale: if you do not fit the category — decide on moving up at most one weight class (1.4.6) before weigh-in.',
  'WAF 2026 Rules, разд. 1.4, 1.4.6; сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4, 1.4.6; verify with the organizers',
  'При боли или травме перед стартом — не терпеть: стоп-сигнал и обращение к врачу.':
    'With pain or injury before the contest — do not tolerate it: stop signal and consult a doctor.',
  'arm-pain-monitor.engine.ts; arm-return-to-load.engine.ts (это не диагноз и не лечение)':
    'arm-pain-monitor.engine.ts; arm-return-to-load.engine.ts (this is not a diagnosis or treatment)',
  'Взвешивание в ноль: без одежды и без скидки на одежду — вес регистрируется точно (например, 70 кг → 70.0 кг).':
    'Weigh-in at zero: without clothes and without a clothing allowance — weight is registered exactly (e.g., 70 kg → 70.0 kg).',
  'WAF 2026 Rules, разд. 1.4 (взвешивание); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4 (weigh-in); verify with the organizers',
  'Если не укладываетесь в категорию — по WAF 2026 (1.4.6) можно перейти максимум на одну весовую категорию выше; решить до взвешивания и сверить с организаторами.':
    'If you do not fit the category — per WAF 2026 (1.4.6) you can move up at most one weight category; decide before weigh-in and verify with the organizers.',
  'WAF 2026 Rules, разд. 1.4.6; сверить с организаторами': 'WAF 2026 Rules, sec. 1.4.6; verify with the organizers',
  'После взвешивания — пить как обычно/по жажде, небольшими порциями; привычная еда и электролиты; никаких манипуляций водой/натрием и никаких новых продуктов в день старта. Набор веса после взвешивания ≠ полное восстановление гидратации/готовности (Sun 2026, PMID 42827936).':
    'After weigh-in — drink as usual/by thirst, in small sips; familiar food and electrolytes; no water/sodium manipulation and no new products on contest day. Weight gain after weigh-in ≠ full restoration of hydration/readiness (Sun 2026, PMID 42827936).',
  'общая спортивная практика (не медицинская рекомендация); без манипуляций водой/натрием; EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445); Sun 2026 SR/MA (PMID 42827936)':
    'general sports practice (not a medical recommendation); no water/sodium manipulation; EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445); Sun 2026 SR/MA (PMID 42827936)',
  'При признаках обезвоживания (головокружение, слабость, тошнота, судороги) или избытка воды/гипонатриемии (головная боль, спутанность) — остановиться и обратиться к врачу.':
    'With signs of dehydration (dizziness, weakness, nausea, cramps) or excess water/hyponatremia (headache, confusion) — stop and consult a doctor.',
  'общая пометка безопасности (ARM_MEET_DAY_DISCLAIMER); EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445) — не диагноз':
    'general safety note (ARM_MEET_DAY_DISCLAIMER); EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445) — not a diagnosis',
  'Разминка перед столом: плечи/локти/кисти, изометрия у стола и репетиция 30% ready-go.':
    'Warm-up before the table: shoulders/elbows/wrists, isometrics at the table and 30% ready-go rehearsal.',
  'Кисть и локоть — без новых упражнений и новых движений: только знакомая разминка (день старта — не время новинок).':
    'Wrist and elbow — no new exercises and no new movements: only a familiar warm-up (contest day is not the time for novelties).',
  'На разминке не бороться: только техника и тайминг.': 'Do not wrestle during the warm-up: technique and timing only.',
  'Репетиция процедуры старта и фолов: set → Ready → Go → Stop, замирание по свистку.':
    'Rehearse the start and foul procedure: set → Ready → Go → Stop, freeze on the whistle.',
  'Партнёр и план на первые 2 хватки: вход в свою технику по готовности, без импровизации на столе.':
    'Partner and plan for the first 2 grips: enter your technique when ready, no improvisation at the table.',
  'общая спортивная практика; arm-contest-sim.engine.ts (refereeFlow)':
    'general sports practice; arm-contest-sim.engine.ts (refereeFlow)',
  'Стоп-сигнал при боли или травме: резкая или ночная боль — остановиться и обратиться к врачу.':
    'Stop signal for pain or injury: sharp or night pain — stop and consult a doctor.',
  'arm-pain-monitor.engine.ts (ARM_PAIN_MONITOR_DISCLAIMER); не диагноз и не лечение':
    'arm-pain-monitor.engine.ts (ARM_PAIN_MONITOR_DISCLAIMER); not a diagnosis or treatment',
  'За неделю до старта': 'A week before the contest',
  'День перед стартом': 'The day before the contest',
  Взвешивание: 'Weigh-in',
  'Разминка перед столом': 'Warm-up before the table',
  'Стол: старт и схватки': 'Table: start and matches',
  '{0}–{1} ч': '{0}–{1} h',
  'Дата старта «{0}» некорректна — окно взвешивания {1} проверьте вручную и сверьте с организаторами.':
    'Contest date “{0}” is invalid — check the weigh-in window {1} manually and verify with the organizers.',
  'Дата взвешивания «{0}» некорректна — окно {1} до старта проверьте вручную и сверьте с организаторами.':
    'Weigh-in date “{0}” is invalid — check the window {1} before the contest manually and verify with the organizers.',
  'Взвешивание позже старта ({0} ч до старта) — проверьте даты: по WAF 2026 (1.4.2) взвешивание в окне {1} до первого дня старта; сверьте с организаторами.':
    'Weigh-in after the contest start ({0} h before start) — check dates: per WAF 2026 (1.4.2) weigh-in is within the window {1} before the first day of the contest; verify with the organizers.',
  'Взвешивание позже окна: до старта {0} ч при норме {1} (WAF 2026, 1.4.2) — уточните время у организаторов.':
    'Weigh-in later than the window: {0} h before start vs norm {1} (WAF 2026, 1.4.2) — clarify the time with the organizers.',
  'Взвешивание раньше окна: до старта {0} ч при норме {1} (WAF 2026, 1.4.2) — уточните время у организаторов.':
    'Weigh-in earlier than the window: {0} h before start vs norm {1} (WAF 2026, 1.4.2) — clarify the time with the organizers.',
  'Дата старта не указана — окно взвешивания {0} не проверить; уточните у организаторов.':
    'Contest date not specified — cannot check the weigh-in window {0}; clarify with the organizers.',
  'Взвешивание в окне {0} до первого дня старта (WAF 2026, 1.4.2): не раньше {1} ч и не позже {2} ч; точное окно и место уточните у организаторов.':
    'Weigh-in within the window {0} before the first day of the contest (WAF 2026, 1.4.2): not earlier than {1} h and not later than {2} h; clarify the exact window and location with the organizers.',
  'Взвешивание после старта: {0} ч до старта — проверьте даты; окно {1} до первого дня старта (WAF 2026, 1.4.2).':
    'Weigh-in after the contest start: {0} h before start — check dates; window {1} before the first day of the contest (WAF 2026, 1.4.2).',
  'Взвешивание позже окна {0}: от взвешивания до старта {1} ч (по правилам WAF 2026 — не позже чем за {2} ч). Точное окно и место уточните у организаторов.':
    'Weigh-in later than the window {0}: {1} h from weigh-in to start (per WAF 2026 rules — not later than {2} h before). Clarify the exact window and location with the organizers.',
  'Взвешивание раньше окна {0}: от взвешивания до старта {1} ч (по правилам WAF 2026 — не раньше чем за {2} ч). Точное окно и место уточните у организаторов.':
    'Weigh-in earlier than the window {0}: {1} h from weigh-in to start (per WAF 2026 rules — not earlier than {2} h before). Clarify the exact window and location with the organizers.',
  'Взвешивание в окне {0} до старта: от взвешивания до старта {1} ч (WAF 2026, 1.4.2). Точное окно и место уточните у организаторов.':
    'Weigh-in within the window {0} before the start: {1} h from weigh-in to start (WAF 2026, 1.4.2). Clarify the exact window and location with the organizers.',
  'Вес {0} кг выше потолка категории {1} кг на {2} кг — нужна сгонка к потолку или переход максимум на одну весовую выше (WAF 2026, 1.4.6); сверить с организаторами.':
    'Weight {0} kg is above the category ceiling {1} kg by {2} kg — a cut to the ceiling or moving up at most one weight class is needed (WAF 2026, 1.4.6); verify with the organizers.',
  'Вес {0} кг выше потолка категории {1} кг на {2} кг — сгонка к потолку или одна весовая выше (WAF 2026, 1.4.6); решить до взвешивания.':
    'Weight {0} kg is above the category ceiling {1} kg by {2} kg — cut to the ceiling or one weight class up (WAF 2026, 1.4.6); decide before weigh-in.',
  'Вес {0} кг вписывается в категорию до {1} кг (запас {2} кг); взвешивание — строго в ноль (WAF 2026, 1.4).':
    'Weight {0} kg fits the category up to {1} kg (margin {2} kg); weigh-in strictly at zero (WAF 2026, 1.4).',
  'Цель — категория до {0} кг; вес регистрируется в ноль (WAF 2026, 1.4).':
    'Target — category up to {0} kg; weight registers at zero (WAF 2026, 1.4).',
  'Текущий вес {0} кг; потолок категории и время взвешивания сверьте с организаторами.':
    'Current weight {0} kg; verify the category ceiling and weigh-in time with the organizers.',
  'Para-класс «{0}» не распознан — правило мульти-зачёта показано как для able-bodied; уточните у организаторов.':
    'Para class “{0}” not recognized — multi-classification rule shown as for able-bodied; clarify with the organizers.',
  'Протокол разминки: {0} мин — {1}': 'Warm-up protocol: {0} min — {1}',
  тяж: 'heavy',
  техника: 'technique',
  памп: 'pump',
  лёг: 'light',
  норма: 'normal',
  осторожно: 'caution',
  разгрузка: 'deload',
  'стоп-нагрузка': 'stop-load',
  'нет данных': 'no data',
  стандартный: 'standard',
  разгрузочный: 'deload',
  удержание: 'hold',
  расширенный: 'extended',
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
  стресс: 'stress',
  'выбор упражнений: скоринг v2 (стиль/уровень/SFR/усталость; эвристика)':
    'exercise selection: scoring v2 (style/level/SFR/fatigue; heuristic)',
  'PED-контекст: фаза {0}, буст {1}': 'PED context: phase {0}, boost {1}',
  'PED-контекст недоступен — план без ПЭД-допущений.': 'PED context unavailable — plan without PED assumptions.',
  'PRO-5 safety недоступен — гейты пропущены': 'PRO-5 safety unavailable — gates skipped',
  '🧪 Калибровка ({0}): {1}.': '🧪 Calibration ({0}): {1}.',
  'калибровка недоступна — веса без патча': 'calibration unavailable — weights without patch',
  'матчап недоступен — объём без поправки на оппонента': 'matchup unavailable — volume without opponent adjustment',
  'RFD-блок недоступен — скоростной протокол пропущен': 'RFD block unavailable — speed protocol skipped',
  'L/R сплит: {0}': 'L/R split: {0}',
  'L/R-сплит недоступен — добивка пропущена': 'L/R split unavailable — finisher skipped',
  'Table-IQ недоступен — рычаги фолов/срывов не применены': 'Table-IQ unavailable — foul/slip levers not applied',
  'PED-адаптация недоступна — MRV boost отключён': 'PED adaptation unavailable — MRV boost disabled',
  'PED-пометка недоступна': 'PED note unavailable',
  'неизвестный PED: MRV boost отключён': 'unknown PED: MRV boost disabled',
  'HRV {0} vs baseline {1}: recovery ×{2} (эвристика)': 'HRV {0} vs baseline {1}: recovery ×{2} (heuristic)',
  'HRV z={0}: recovery ×{1} (эвристика)': 'HRV z={0}: recovery ×{1} (heuristic)',
  'recoveryMultOverride={0} (PRO-оверрайд)': 'recoveryMultOverride={0} (PRO override)',
  'стаж {0} лет (интерпретация объёма/предупреждений)': 'experience {0} years (interpretation of volume/warnings)',
  'прогрессия: ставки по умолчанию': 'progression: default rates',
  'ACWR недоступен — объём без поправки дневника': 'ACWR unavailable — volume without diary adjustment',
  'loadStrategy={0} → progressionStyle={1} (эвристика)': 'loadStrategy={0} → progressionStyle={1} (heuristic)',
  'обратная связь по дневнику недоступна — кросс-мезо по плановой ставке':
    'diary feedback unavailable — cross-meso by planned rate',
  'предыдущий план недоступен — кросс-мезо прогрессия пропущена':
    'previous plan unavailable — cross-meso progression skipped',
  тренировка: 'workout',
  '🩺 Баланс ротаторов плеча (ER:IR risk — диагностика): shoulder_stab {0}→{1}/нед (кап MRV {2}).':
    '🩺 Shoulder rotator balance (ER:IR risk — diagnostics): shoulder_stab {0}→{1}/week (MRV cap {2}).',
  'masters-профиль недоступен — делод-каденс по умолчанию': 'masters profile unavailable — default deload cadence',
  'Цикл {0} ({1}{2}): {3}.': 'Cycle {0} ({1}{2}): {3}.',
  'Тейпер-пресет: {0} (финализатор, делоад/пик не режутся заранее).':
    'Taper preset: {0} (finalizer, deload/peak are not cut in advance).',
  'Цикл {0}: {1} — без согласия построен базовый план (фазы по умолчанию).':
    'Cycle {0}: {1} — base plan built without consent (default phases).',
  'цикл недоступен — фазы по умолчанию': 'cycle unavailable — default phases',
  'Старт из даты': 'Contest from date',
  '🏁 Старт из даты {0}: авто-пик Н{1} ({2}, {3} нед от {4}) — тейпер-окно и восстановление построены.':
    '🏁 Contest from date {0}: auto-peak W{1} ({2}, {3} weeks from {4}) — taper window and recovery built.',
  '🏁 Дата старта {0} уже прошла или сегодня — авто-пик не строится, только гейты готовности.':
    '🏁 Contest date {0} has already passed or is today — auto-peak is not built, readiness gates only.',
  '🏁 Дата старта {0} вне окна плана ({1} нед) — авто-пик не строился, только гейты готовности.':
    '🏁 Contest date {0} is outside the plan window ({1} weeks) — auto-peak not built, readiness gates only.',
  'мульти-старты недоступны — единый хвост тейпера': 'multi-starts unavailable — single taper tail',
  'чек-ин недели недоступен': 'weekly check-in unavailable',
  'боль-монитор недоступен — вердикт боли не применён': 'pain monitor unavailable — pain verdict not applied',
  'per-muscle нагрузка недоступна': 'per-muscle load unavailable',
  'тейпер-стейт по умолчанию': 'taper state by default',
  'режим «{0}», {1} нед, объём ×{2}, интенсивность ×{3}': 'mode “{0}”, {1} weeks, volume ×{2}, intensity ×{3}',
  'Н{0}': 'W{0}',
  'Н{0}–Н{1}': 'W{0}–W{1}',
  'Движок рекомендует +1 нед, но окно в плане не расширяется (множители 1/1).':
    'Engine recommends +1 week, but the plan window is not extended (multipliers 1/1).',
  'Адаптивный тейпер (практика/эвристика, не медицинская норма): {0} — хвост управляется пресетом цикла, адаптивные множители не применялись ({1} нед).':
    'Adaptive taper (practice/heuristic, not a medical norm): {0} — the tail is controlled by the cycle preset, adaptive multipliers were not applied ({1} weeks).',
  'Адаптивный тейпер (практика/эвристика, не медицинская норма): {0} — объём к цели и интенсивность к весу хвоста {1} ({2} нед, поверх фазового среза).{3}':
    'Adaptive taper (practice/heuristic, not a medical norm): {0} — volume toward target and intensity toward tail weight {1} ({2} weeks, on top of the phase cut).{3}',
  'Адаптивный тейпер (практика/эвристика, не медицинская норма): хвостового окна тейпера в конце плана нет — множители не применялись ({0}).':
    'Adaptive taper (practice/heuristic, not a medical norm): there is no taper tail window at the end of the plan — multipliers were not applied ({0}).',
  'адаптивный тейпер недоступен — хвостовое окно без адаптации':
    'adaptive taper unavailable — tail window without adaptation',
  'PRO-оркестратор недоступен — базовый план': 'PRO orchestrator unavailable — base plan',
  'autoDeload week1: {0} (практика/эвристика)': 'autoDeload week1: {0} (practice/heuristic)',
  'Grip-RPE протокол недоступен — базовая нагрузка': 'Grip-RPE protocol unavailable — base load',
  'Н{0} {1}: упражнение исключено травмой; безопасная замена не найдена.':
    'W{0} {1}: exercise excluded due to injury; no safe replacement found.',
  'Н{0} {1}: нет безопасного упражнения для equipment/ограничений; произвольная замена не используется.':
    'W{0} {1}: no safe exercise for equipment/restrictions; arbitrary replacement is not used.',
  'проверка workMax недоступна — вес отмечен как ориентир': 'workMax check unavailable — weight marked as a reference',
  'RFD-скорость {0}×3 @RPE8: ускорение через весь диапазон, отдых 90с · {1}':
    'RFD speed {0}×3 @RPE8: acceleration through the full range, rest 90 s · {1}',
  '· пережим 8–12с (дожим)': '· overcrush 8–12 s (finish squeeze)',
  '· негативы 5с': '· negatives 5 s',
  '· 💧 drop-set: −30% вес, без отдыха': '· 💧 drop-set: −30% weight, no rest',
  '· нагрузка по RIR (кг для этого снаряда не задаются)': '· load by RIR (kg are not set for this implement)',
  '· вес ориентир — задайте workMax': '· weight is a reference — set workMax',
  'Н{0} {1}: канон {2} упражнений — сняты {3} (все оставшиеся primary, переносить некуда).':
    'W{0} {1}: canon of {2} exercises — removed {3} (all remaining are primary, nowhere to move them).',
  '🎯 Медли-фокус: {0}': '🎯 Medley focus: {0}',
  'медли-фокус недоступен — ротация не добавлена': 'medley focus unavailable — rotation not added',
  '{0}⚖️ вес ≤ {1} кг': '{0}⚖️ weight ≤ {1} kg',
  '(часть снята MRV-капом)': '(part removed by MRV cap)',
  'база-якорь недоступна — сессия LegsCore пропущена': 'base anchor unavailable — LegsCore session skipped',
  '🧪 Калибровочная неделя 1: тестовый блок вставлен — введите факт и пересоберите план.':
    '🧪 Calibration week 1: test block inserted — enter actuals and rebuild the plan.',
  'калибровочная неделя недоступна': 'calibration week unavailable',
  'симуляция старта недоступна — финальная неделя без симуляции':
    'contest simulation unavailable — final week without simulation',
  'Table-IQ инъекция недоступна — коррекции стола не добавлены':
    'Table-IQ injection unavailable — table corrections not added',
  '{0} + слабой ({1}): без запаса до MRV — 2 подх. из этих унилатерально':
    '{0} + weak ({1}): no margin to MRV — 2 sets of these unilaterally',
  '{0} + унилатерально слабой ({1}): +{2} сверху': '{0} + unilaterally weak ({1}): +{2} on top',
  'L/R добивка недоступна — унилатеральные сеты не добавлены': 'L/R finisher unavailable — unilateral sets not added',
  'Дисциплина: {0}, техника: {1}, цель: {2}, уровень: {3}': 'Discipline: {0}, technique: {1}, goal: {2}, level: {3}',
  'Сплит: {0} ({1}x/{2}дн)': 'Split: {0} ({1}x/{2}d)',
  'Сильные зоны ({0}) — поддерживающий объём ×0.9: приоритет слабым зонам.':
    'Strong zones ({0}) — maintenance volume ×0.9: priority to weak zones.',
  'Периодизация: {0}': 'Periodization: {0}',
  'Мезо-блоки: {0}.': 'Meso blocks: {0}.',
  'Прогрессия double: повторы +1/нед в блоке (до +3), вес +2.5% между блоками; RIR держит цель.':
    'Double progression: reps +1/week within the block (up to +3), weight +2.5% between blocks; RIR holds the target.',
  'Прогрессия wave: тяжёлая/средняя/лёгкая недели внутри блока (+1.5% базы за блок).':
    'Wave progression: heavy/moderate/light weeks within the block (+1.5% base per block).',
  '🖐️ Снаряд платформы: приоритет «{0}» в пулах хвата (ориентир — шкала платформы).':
    '🖐️ Platform implement: priority “{0}” in grip pools (reference — platform scale).',
  'Факт превысил план: {0} — ставка {1} на эти мышцы.': 'Actuals exceeded the plan: {0} — rate {1} for these muscles.',
  '⛔ Плато по факту: {0} — вес −2%, проверьте сон/питание.':
    '⛔ Plateau by actuals: {0} — weight −2%, check sleep/nutrition.',
  'Плато факта (дневник): {0} — ставка мезо снижена.': 'Actuals plateau (diary): {0} — meso rate lowered.',
  '🩺 Готовность красная: первая неделя — разгрузка (60%, RIR+2) до восстановления.':
    '🩺 Readiness red: first week — deload (60%, RIR+2) until recovery.',
  'Готовность жёлтая: неделя 1 — объём ×{0} (цель 0.85, округление по сетам), RIR+1 (практика авторегуляции, не мед. норма).':
    'Readiness yellow: week 1 — volume ×{0} (target 0.85, rounded by sets), RIR+1 (autoregulation practice, not a medical norm).',
  'Готовность жёлтая: неделя 1 — все упражнения по 1 сету, объём не снизить; RIR+1 не применён (практика).':
    'Readiness yellow: week 1 — all exercises 1 set each, cannot reduce volume; RIR+1 not applied (practice).',
  'Готовность жёлтая: неделя 1 уже делод/тейпер/пик — авторегуляция не применена (практика).':
    'Readiness yellow: week 1 is already deload/taper/peak — autoregulation not applied (practice).',
  'Неделя 1 — разгрузка (как при красной готовности).': 'Week 1 — deload (as with red readiness).',
  'План короче 3 нед — разгрузка недели 1 не применялась.':
    'Plan shorter than 3 weeks — week 1 deload was not applied.',
  '🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): вердикт «{0}»{1}. {2}':
    '🩹 Pain monitor (Silbernagel, progression rule, not a diagnosis): verdict “{0}”{1}. {2}',
  '🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): вердикт «{0}»{1}. Изменений в плане нет{2}':
    '🩹 Pain monitor (Silbernagel, progression rule, not a diagnosis): verdict “{0}”{1}. No changes in the plan{2}',
  '🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): нет данных — {0}.':
    '🩹 Pain monitor (Silbernagel, progression rule, not a diagnosis): no data — {0}.',
  'Возврат к нагрузке ({0}): вес ≤ {1}% workMax, RIR ≥ {2}, холд ≤ {3}с (практика/эвристика)':
    'Return to load ({0}): weight ≤ {1}% workMax, RIR ≥ {2}, hold ≤ {3} s (practice/heuristic)',
  '; фаза hold: нагрузка ограничена 0% — не медицинское назначение, при острой боли стоп/врач':
    '; hold phase: load limited to 0% — not a medical prescription, with acute pain stop/doctor',
  '⚠ Лаб-коррекция: {0}': '⚠ Lab correction: {0}',
  '🗓 Чек-ин недели: {0}': '🗓 Weekly check-in: {0}',
  'Чек-ин: боль локтя {0}/10 две недели — первая неделя разгрузочная.':
    'Check-in: elbow pain {0}/10 for two weeks — first week is a deload.',
  '{0} (7д {1} vs ср.{2}, ×{3})': '{0} (7d {1} vs avg {2}, ×{3})',
  '⚖️ Локальная перегрузка дневника: {0} — первые 2 недели объём ×0.8, контроль восстановления.':
    '⚖️ Local diary overload: {0} — first 2 weeks volume ×0.8, recovery monitoring.',
  'Локальная перегрузка дневника: {0}.': 'Local diary overload: {0}.',
  '⚖️ ACWR danger (хаб): {0} — первые 2 недели объём ×0.8 (тот же коэффициент, что перегрузка дневника), контроль восстановления.':
    '⚖️ ACWR danger (hub): {0} — first 2 weeks volume ×0.8 (same coefficient as diary overload), recovery monitoring.',
  'ACWR danger по мышцам: {0}.': 'ACWR danger by muscle: {0}.',
  '💧 Drop-set: +{0} мини-сетов на памп-изоляции (гипертрофия, без отдыха).':
    '💧 Drop-set: +{0} mini-sets on pump isolation (hypertrophy, no rest).',
  '⚖️ Сгонка к старту: {0}': '⚖️ Contest weight cut: {0}',
  '⛔ Безопасность весогонки: {0}': '⛔ Weight-cut safety: {0}',
  'Весогонка заблокирована гейтом безопасности: {0}.': 'Weight cut blocked by safety gate: {0}.',
  'Весогонка (осторожно): {0}': 'Weight cut (caution): {0}',
  '🔄 Дневник: ACWR danger — первая неделя построена как разгрузка (60%, RIR+2) до восстановления.':
    '🔄 Diary: ACWR danger — first week built as a deload (60%, RIR+2) until recovery.',
  '🏋️ База-якорь: LegsCore-сессия 1×/нед (присед/тяга/фермер) — side-цепь и общий тонус.':
    '🏋️ Base anchor: LegsCore session 1×/week (squat/deadlift/farmer) — side chain and general tone.',
  'PRO-PLAN: дней/нед {0} vs сплит ~{1} — выберите сплит под свою частоту.':
    'PRO-PLAN: days/week {0} vs split ~{1} — choose a split for your frequency.',
  'Прогрессия весов +{0}%/нед{1} + кросс-мезо ×{2}{3}.': 'Weight progression +{0}%/week{1} + cross-meso ×{2}{3}.',
  'пояснение прогрессии недоступно': 'progression explanation unavailable',
  'Masters 50+: делоад каждая 3-я неделя (longevity Devon-трек).':
    'Masters 50+: deload every 3rd week (longevity Devon track).',
  'Специализация: {0}': 'Specialization: {0}',
  'Стол 3/2/1: {0} (умеренная 50-75% 1-3 мин / тяжёлая 75-100% 10с-1мин / стресс 100-125% 5-10с)':
    'Table 3/2/1: {0} (moderate 50-75% 1-3 min / heavy 75-100% 10s-1min / stress 100-125% 5-10s)',
  'Сессии за столом: цель {0}%, факт {1}%; минуты {2}; цель применяется к доле сессий.':
    'Table sessions: target {0}%, actual {1}%; minutes {2}; the target applies to the share of sessions.',
  'Бюджет: recovery×{0} lab×{1} nutrition×{2} ped×{3} tendon×{4} (кап сухожилий 1.2×)':
    'Budget: recovery×{0} lab×{1} nutrition×{2} ped×{3} tendon×{4} (tendon cap 1.2×)',
  'Лимит сухожилий {0}/нед для сгибателей кисти, пронаторов и супинаторов':
    'Tendon limit {0}/week for wrist flexors, pronators and supinators',
  'Кросс-мезо: веса +2.5% от предыдущего мезоцикла ({0} групп)':
    'Cross-meso: weights +2.5% from the previous mesocycle ({0} groups)',
  'Лестница {0}: {1}{2}% за мезоцикл — {3}.': 'Ladder {0}: {1}{2}% per mesocycle — {3}.',
  'медли/лестница прогрессии недоступна — переход пропущен':
    'medley/ladder progression unavailable — transition skipped',
  'Матчап: {0}': 'Matchup: {0}',
  'L/R добивка: +{0} слабой ({1}) в клампе MRV.': 'L/R finisher: +{0} weak ({1}) within MRV clamp.',
  'PRO-5: RIR по карте StrengthLog (W1–4 RPE7–8 → RIR2–3; W5–8 RPE8–9 → RIR1–2).':
    'PRO-5: RIR per StrengthLog map (W1–4 RPE7–8 → RIR2–3; W5–8 RPE8–9 → RIR1–2).',
  'PRO-5: синглы Ларратта 5×1 @92% в {0} нед. (полная лесенка 17–18 — практика, микрошаг {1} кг).':
    'PRO-5: Larratt singles 5×1 @92% in {0} weeks (full ladder 17–18 — practice, micro-step {1} kg).',
  'Честная деградация: {0}.': 'Honest degradation: {0}.',
  'PRO-5: под цикл {0} подходит сплит «{1}» — переключите в 1 клик (сейчас ~{2}×/нед vs {3}×/нед).':
    'PRO-5: for cycle {0} the split “{1}” fits — switch in 1 click (now ~{2}×/week vs {3}×/week).',
  'подбор сплита под цикл недоступен': 'split selection for the cycle unavailable',
  'peak-протокол хвата недоступен — базовая методика': 'grip peak protocol unavailable — base methodology',
  'пул-чек недоступен': 'pool check unavailable',
  'hook-кап недоступен': 'hook cap unavailable',
  'CoC-гейты недоступны': 'CoC gates unavailable',
  '{0} 🧤 Блок разминки 10–15 мин обязателен (холод/без разминки).':
    '{0} 🧤 Warm-up block 10–15 min is mandatory (cold/no warm-up).',
  '⚙️ Генерация v2: {0}.': '⚙️ Generation v2: {0}.',
  'Расписание: {0} → сплит «{1}» (авто-подбор).': 'Schedule: {0} → split “{1}” (auto-selected).',
  'Класс (авто из веса/пола): {0} (WAF-сетка; нормативная справка).':
    'Class (auto from weight/sex): {0} (WAF table; reference info).',
  'Лимит времени сессии: {0} мин (бюджет упражнений/сетов — эвристика).':
    'Session time limit: {0} min (exercise/set budget — heuristic).',
  'Режим «меньше многосуставных»: приоритет изоляции/меньше усталости (эвристика).':
    '“Fewer compound” mode: isolation priority/less fatigue (heuristic).',
  'Ограничение осевой нагрузки: осевые упражнения исключаются (правило безопасности).':
    'Axial load restriction: axial exercises are excluded (safety rule).',
  'Авто-делоад: триггер «{0}» — первая неделя разгрузочная (практика).':
    'Auto-deload: trigger “{0}” — first week is a deload (practice).',
  'Ограничения выбора не применены — проверьте avoidAxialLoad/fewerCompound.':
    'Selection restrictions not applied — check avoidAxialLoad/fewerCompound.',
  'Лимит времени сессии не применён — проверьте maxSessionMinutes.':
    'Session time limit not applied — check maxSessionMinutes.',
  'Cup — старт (кисть открывается на ReadyGo)': 'Cup — start (wrist opens on ReadyGo)',
  'лучезапястный (flexion)': 'wrist (flexion)',
  'сгибание лучезапястного сустава (сгибатели кисти)': 'wrist flexion (wrist flexors)',
  'Потеря флексии кисти на старте → leverage -30% (GoldenGrip chain). Wrist уходит в extension, рука открывается — соперник накрывает.':
    'Loss of wrist flexion at the start → leverage -30% (GoldenGrip chain). The wrist drifts into extension, the arm opens — the opponent covers.',
  'Ремень через фалангу, локоть ≤120°, кисть к мизинцу (РН). Статика 10с + динамика 6-10.':
    'Strap over the phalanx, elbow ≤120°, wrist toward the pinky (working direction). Statics 10 s + dynamics 6-10.',
  'Перегрузка старта cup — ремень + РН.': 'Cup start overload — strap + working direction.',
  'Кузнецов I/II РУ/РН': 'Kuznetsov I/II working directions',
  'Cup — удержание под тягой (mid)': 'Cup — hold under pull (mid)',
  'лучезапястный (flexion под нагрузкой)': 'wrist (flexion under load)',
  'лучезапястный сустав + пальцы (подъём кисти)': 'wrist joint + fingers (wrist rise)',
  'Удержание cup под внешней тягой соперника — изометрический провал в середине. Слабый rising + thumb → кисть разворачивают.':
    "Holding the cup against the opponent's external pull — an isometric failure in the middle. Weak rising + thumb → the wrist gets turned.",
  'Удержание 10-15с в РУ + тяга ремнём к себе. Не тянуть локтем.':
    'Hold 10-15 s in the working direction + strap pull toward yourself. Do not pull with the elbow.',
  'Изометрия удержания cup.': 'Isometric cup hold.',
  'Rising — высота костяшек падает': 'Rising — knuckle height drops',
  'кисть (radial deviation + пальцы)': 'hand (radial deviation + fingers)',
  'разгибатели пальцев (лучевое отклонение кисти)': 'finger extensors (radial deviation of the wrist)',
  'Высота костяшек (knuckle height) определяет leverage toproll. Падение высоты → соперник уходит выше руки.':
    'Knuckle height determines toproll leverage. Height drops → the opponent rises above the arm.',
  'Вертикальная ручка, подъём за счёт пальцев (Devon Larratt), без читинга плечом.':
    'Vertical handle, lift with the fingers (Devon Larratt), no shoulder cheating.',
  'Пронация — вход в toproll не открывается': 'Pronation — toproll entry does not open',
  'предплечье (pronator teres)': 'forearm (pronator teres)',
  'пронация (предплечье 0–30° от нейтрали)': 'pronation (forearm 0–30° from neutral)',
  'Вход в toproll — вращение кисти внутрь через pronator teres. Слабая пронация → рука супинируется назад, теряется накрывание пальцев.':
    'Toproll entry is internal wrist rotation via pronator teres. Weak pronation → the arm supinates back, finger coverage is lost.',
  'Локоть 90° у корпуса, вращение к мизинцу (РН), 5×5 heavy.':
    'Elbow 90° at the torso, rotation toward the pinky (working direction), 5×5 heavy.',
  'Топролл — pronation 5×5 heavy.': 'Toproll — pronation 5×5 heavy.',
  'Пронация — lock не держит под нагрузкой': 'Pronation — lock does not hold under load',
  'предплечье (pronation lock)': 'forearm (pronation lock)',
  'пронация (фиксация, предплечье 140°+)': 'pronation (lock, forearm 140°+)',
  'Lock — удержание pron под нагрузкой соперника (12.47% асимметрии элиты — Bezkorovainyi). Слабый endurance → срыв наружу.':
    "Lock — holding pron under the opponent's load (12.47% elite asymmetry — Bezkorovainyi). Weak endurance → slip outward.",
  'High-torque ремень + удержание 10с в lock. Пульсы для tendon.':
    'High-torque strap + 10 s hold in the lock. Pulses for the tendon.',
  'Pron lock — статика + heavy.': 'Pron lock — statics + heavy.',
  'Супинация + cup — хук-старт (вход в крюк)': 'Supination + cup — hook start (hook entry)',
  'предплечье (supination 60-90°)': 'forearm (supination 60-90°)',
  'супинация + сгибание кисти (супинатор + бицепс)': 'supination + wrist flexion (supinator + biceps)',
  'Хук — супинация + cup одновременно (hook cup). Слабый supinator → хук разворачивают в toproll соперника.':
    "Hook — supination + cup at the same time (hook cup). Weak supinator → the hook is turned into the opponent's toproll.",
  'Тяга локтя к бедру + супинация (drag to hip). Фиксация кисти ремнём.':
    'Elbow pull to the hip + supination (drag to hip). Wrist fixation with a strap.',
  'Супинация — drag середина (тяга хуком)': 'Supination — drag middle (hook pull)',
  'локоть (flexion 90° + supination)': 'elbow (flexion 90° + supination)',
  'локоть: сгибание 90° + супинация (удержание)': 'elbow: flexion 90° + supination (hold)',
  'Середина хука — тяга на себя с супинацией (back pressure + brachialis). Слабая тяга → не затягивает соперника.':
    'Middle of the hook — pull toward yourself with supination (back pressure + brachialis). Weak pull → cannot drag the opponent in.',
  'Супинация + тяга к бедру (Strap Grip). Молот через ремень — фиксация кисти (Кузнецов).':
    'Supination + pull to the hip (Strap Grip). Hammer through a strap — wrist fixation (Kuznetsov).',
  'Kuznetsov фиксация кисти': 'Kuznetsov wrist fixation',
  'Бок — середина стола (плечо 30°)': 'Side — middle of the table (shoulder 30°)',
  'плечо (adduction 30°)': 'shoulder (adduction 30°)',
  'плечо: приведение + внутренняя ротация': 'shoulder: adduction + internal rotation',
  'Середина стола — боковое давление через pec major + передняя дельта + трицепс. Слабый side → застревание в центре.':
    'Middle of the table — side pressure via pec major + anterior deltoid + triceps. Weak side → stuck in the center.',
  'Локоть на подушке высота стола, давление перпендикулярно. Медленно! RIR≥2, прогрессия ≤10%/нед.':
    'Elbow on the pad at table height, pressure perpendicular. Slowly! RIR≥2, progression ≤10%/week.',
  'Side — gated, только с контролем кисти.': 'Side — gated, only with wrist control.',
  'Бок — дожимание к подушке (humerus риск)': 'Side — pin to the pad (humerus risk)',
  'плечо/локоть (pin)': 'shoulder/elbow (pin)',
  'плечо: внутренняя ротация + локоть 90°': 'shoulder: internal rotation + elbow 90°',
  'Финиш — максимальный torque + изгиб humerus (spiral fracture 90% травм, radial nerve 22% — PMC 10315927). Ранний side без кисти → перелом.':
    'Finish — maximum torque + humerus bending (spiral fracture 90% of injuries, radial nerve 22% — PMC 10315927). Early side without wrist control → fracture.',
  'Ремень на столе, вектор как в борьбе, не на блоке. Изометрия 10с макс.':
    'Strap on the table, vector as in a match, not on a cable. Isometric 10 s max.',
  'Pin — только ремнём, humerus guard.': 'Pin — strap only, humerus guard.',
  'Back pressure — старт (тяга на себя, ReadyGo)': 'Back pressure — start (pull toward yourself, ReadyGo)',
  'локоть/спина (lat drag)': 'elbow/back (lat drag)',
  'широчайшие + задняя дельта (тяга к себе)': 'lats + posterior deltoid (pull toward yourself)',
  'Старт — тяга руки на себя (lat drag) чтобы сжать соперника. Слабая — не можешь навязать hook/toproll.':
    'Start — pulling the arm toward yourself (lat drag) to squeeze the opponent. Weak → cannot impose hook/toproll.',
  'Ремень вокруг запястья, тяга к себе как toproll старт. Локоть прижат.':
    'Strap around the wrist, pull toward yourself like a toproll start. Elbow tucked.',
  'Back pressure — середина (drag + control)': 'Back pressure — middle (drag + control)',
  'плечо/локоть (drag)': 'shoulder/elbow (drag)',
  'широчайшие + брахиалис (тяга в середине)': 'lats + brachialis (mid pull)',
  'Середина — удержание центра + drag под нагрузкой. Слабый → соперник утягивает.':
    'Middle — holding the center + drag under load. Weak → the opponent drags you.',
  'Рука к карману/бедру, локоть прижат, корпус квадрат (антиротация).':
    'Arm to the pocket/hip, elbow tucked, torso square (anti-rotation).',
  'Containment — пальцы/большой (пинч, thumb)': 'Containment — fingers/thumb (pinch, thumb)',
  'пальцы (pinch) + большой': 'fingers (pinch) + thumb',
  'пальцы + большой палец (щипковый хват)': 'fingers + thumb (pinch grip)',
  'Пальцы открываются → теряется hand control. Thumb containment ключ для high hand vs low hand (Levan vs Denis). Support-провал (RT<60) — та же точка: не хватает удержания.':
    'Fingers open → hand control is lost. Thumb containment is key for high hand vs low hand (Levan vs Denis). Support failure (RT<60) — the same point: hold is lacking.',
  'Резина вокруг пальцев — не распахивать. Pinch удержание 10-20с. Support: RT/Axle DOH без лямок.':
    'Band around the fingers — do not let them open. Pinch hold 10-20 s. Support: RT/Axle DOH without straps.',
  локт: 'elbow',
  предплечье: 'forearm',
  прона: 'pronation',
  супи: 'supination',
  лучезапяст: 'wrist',
  кист: 'hand',
  запяст: 'wrist',
  плеч: 'should',
  привед: 'adduction',
  внутренн: 'internal',
  '{0}: угол {1}° в диапазоне {2}-{3}° ✅': '{0}: angle {1}° within range {2}-{3}° ✅',
  '{0}: {1}° вне {2}-{3}° → {4}': '{0}: {1}° outside {2}-{3}° → {4}',
  'Ж Гайдученко 77.2, 22.09.2012 (AUSA W80+ Hafsa Mason 80.0, 21.08.2024 — классовый лидерборд, не WR)':
    'W Gaiduchenko 77.2, 22.09.2012 (AUSA W80+ Hafsa Mason 80.0, 21.08.2024 — class leaderboard, not WR)',
  'Тюкалов 130.5, 30.06.2013': 'Tyukalov 130.5, 30.06.2013',
  'RT левая': 'RT left',
  'RT правая': 'RT right',
  'Pinch-блок кг': 'Pinch block kg',
  'Pinch левая': 'Pinch left',
  'Pinch правая': 'Pinch right',
  'Pinch-удержание': 'Pinch hold',
  'CoC гриппер': 'CoC gripper',
  'Excalibur 50мм': 'Excalibur 50mm',
  'Hub левая': 'Hub left',
  'Hub правая': 'Hub right',
  факт: 'fact',
  базовый: 'base',
  соревновательный: 'competitive',
  элита: 'elite',
  мужской: 'male',
  женский: 'female',
  'WR {0} кг ({1})': 'WR {0} kg ({1})',
  'внутренний ориентир {0} кг ({1})': 'internal reference {0} kg ({1})',
  'WR {0} кг': 'WR {0} kg',
  'WR М №4 30.98 с (Таннер Меркл, 27.01.2019) — ориентир, лидерборд IronMind':
    'WR M No.4 30.98 s (Tanner Merkle, 27.01.2019) — reference, IronMind leaderboard',
  'WR Ж №2 47.17 с (Людмила Гайдученко, 17.11.2026) — ориентир, лидерборд IronMind (прошлый WR — Эми Уоттлз 45.42, 26.01.2014; AUSA — 45.42)':
    'WR W No.2 47.17 s (Lyudmila Gaiduchenko, 17.11.2026) — reference, IronMind leaderboard (previous WR — Amy Wattles 45.42, 26.01.2014; AUSA — 45.42)',
  'WR М №3 58.53 с (Дмитрий Суховаров, 14.05.2016) — ориентир, лидерборд IronMind':
    'WR M No.3 58.53 s (Dmitriy Suhovarov, 14.05.2016) — reference, IronMind leaderboard',
  'Support отстаёт: толстый гриф/RT-объём первым в неделе, crush и pinch после (приоритет IronMind).':
    'Support lags: thick bar/RT volume first in the week, crush and pinch after (IronMind priority).',
  'Pinch отстаёт: plate pinch 3×20–30 с, 2–3×/нед, шаг +2.5–5% в 1–2 нед (ожидание +15–30% за 8–12 нед).':
    'Pinch lags: plate pinch 3×20–30 s, 2–3×/week, step +2.5–5% in 1–2 weeks (expectation +15–30% over 8–12 weeks).',
  'Crush отстаёт: warm 10–12 → work 5–7 до отказа 1–3 сета → challenge частички/негативы/холды, 2–3×/нед (CoC FAQ).':
    'Crush lags: warm 10–12 → work 5–7 to failure 1–3 sets → challenge partials/negatives/holds, 2–3×/week (CoC FAQ).',
  'Excalibur — факт без %: сверься с классовой таблицей SAR своей весовой, добивка support+pinch.':
    'Excalibur — fact without %: check the SAR class table for your weight class, finisher support+pinch.',
  'замер тренировочный, не зачётный (есть «нет» в чек-листе правил)':
    'measurement is training, not official (there is a “no” in the rules checklist)',
  'замер по правилам (оригинал, DOH, без лямок/hook, мел+протирка, калибровка)':
    'measurement by the rules (original, DOH, no straps/hook, chalk+wiping, calibration)',
  'чек-лист правил не заполнен — замер тренировочный': 'rules checklist not filled — measurement is training',
  '{0} кг': '{0} kg',
  '{0} (сверяется с Saxon 3"×4" лидербордом)': '{0} (checked against the Saxon 3"×4" leaderboard)',
  '{0} с': '{0} s',
  'норма 15 с (внутренний ориентир, в avgWR не входит)': 'norm 15 s (internal reference, not included in avgWR)',
  'ступени IronMind (0 = Trainer · No.3 = 280 lb ≈ 127 кг — плоскость сертификации); poundage-оценка, не замер':
    'IronMind steps (0 = Trainer · No.3 = 280 lb ≈ 127 kg — certification level); poundage estimate, not a measurement',
  '{0} с (№{1})': '{0} s (No.{1})',
  'открытый класс ЧМ APL 2017: М125/Ж83; норматив SAR по весовой (ред. 01.07.2025) — к % не сводится':
    'APL 2017 World Championship open class: M125/W83; SAR standard by weight class (ed. 01.07.2025) — does not reduce to %',
  'Raptor 1.75": лидерборд Armlifting USA — к % не сводим (факт)':
    'Raptor 1.75": Armlifting USA leaderboard — does not reduce to % (fact)',
  'Country Crush 2": лидерборд Armlifting USA — к % не сводим (факт)':
    'Country Crush 2": Armlifting USA leaderboard — does not reduce to % (fact)',
  'Grandfather Clock: лидерборд Armlifting USA — к % не сводим (факт)':
    'Grandfather Clock: Armlifting USA leaderboard — does not reduce to % (fact)',
  'Anvil SSE: лидерборд Armlifting USA — к % не сводим (факт)':
    'Anvil SSE: Armlifting USA leaderboard — does not reduce to % (fact)',
  'Saxon 2×5 medley: лидерборд Armlifting USA — к % не сводим (факт)':
    'Saxon 2×5 medley: Armlifting USA leaderboard — does not reduce to % (fact)',
  'Введи замеры снарядов — посчитаем %WR и слабейший снаряд':
    'Enter implement measurements — we will calculate %WR and the weakest implement',
  '· WR-среднее {0}% по {1} сн.': '· WR average {0}% across {1} impl.',
  '· ориентиры {0}%': '· references {0}%',
  '· RT-асимметрия {0}%': '· RT asymmetry {0}%',
  '· Pinch-асимметрия {0}%': '· Pinch asymmetry {0}%',
  'Отстаёт: {0} ({1}%) — бить его. Многоборье: среднее {2}% по {3} сн.{4}{5}{6}{7}':
    'Lagging: {0} ({1}%) — prioritize it. All-around: average {2}% across {3} impl.{4}{5}{6}{7}',
  'Только факты без % ({0}) — добавь RT/Hub/Pinch-кг для %WR':
    'Only facts without % ({0}) — add RT/Hub/Pinch kg for %WR',
  'Нормы: % от WR IronMind/Armlifting USA; уровни base/comp/elite по шкале (WR или ориентира); внутренние ориентиры — хаб':
    'Norms: % of IronMind/Armlifting USA WR; levels base/comp/elite by scale (WR or reference); internal references — hub',
  '<tr><td colspan="6">Замеров нет</td></tr>': '<tr><td colspan="6">No measurements</td></tr>',
  '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Армлифтинг-диагностика':
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Armlifting diagnostics',
  '· WR-среднее': '· WR average',
  '· ориентиры': '· references',
  '<h1>Армлифтинг-диагностика —': '<h1>Armlifting diagnostics —',
  '</h1><div class="meta">Пол:': '</h1><div class="meta">Sex:',
  '· снарядов:': '· implements:',
  '· среднее': '· average',
  '· тотал': '· total',
  'кг</div><div class="meta"><b>': 'kg</div><div class="meta"><b>',
  '<div class="meta">Рецепт:': '<div class="meta">Prescription:',
  '(эвристика приложения: шаг 2.5/5 кг; формат события — LMS / Super Series / Worlds medley — уточняйте у организатора)</div>':
    '(app heuristic: step 2.5/5 kg; event format — LMS / Super Series / Worlds medley — check with the organizer)</div>',
  '<div class="meta"><b>Диагноз движений:</b>': '<div class="meta"><b>Movement diagnosis:</b>',
  '<div class="meta">Коррекция:': '<div class="meta">Correction:',
  '<div class="meta">Спец-блок:': '<div class="meta">Special block:',
  '<div class="meta">Движение:': '<div class="meta">Movement:',
  '<p class="meta">Скрининг, не диагноз. WR-ориентиры: IronMind/Armlifting USA; pinch-сек/CoC/Silver — внутренние ориентиры хаба; несверенные снаряды — факт без %.</p></body></html>':
    '<p class="meta">Screening, not a diagnosis. WR references: IronMind/Armlifting USA; pinch-sec/CoC/Silver — internal hub references; unverified implements — fact without %.</p></body></html>',
  '<table><thead><tr><th>Снаряд</th><th>Замер</th><th>% WR/ориентира</th><th>Уровень</th><th>Попытки</th><th>Норма</th></tr></thead><tbody>':
    '<table><thead><tr><th>Implement</th><th>Measurement</th><th>% WR/reference</th><th>Level</th><th>Attempts</th><th>Norm</th></tr></thead><tbody>',
  'Методика проекта: гибридная структура собрана из фаз ARM-планировщика и упражнений каталога; не медицинская норма и не клиническое исследование.':
    'Project methodology: the hybrid structure is assembled from ARM planner phases and catalog exercises; not a medical norm and not a clinical study.',
  'Практика гибридной подготовки (стол + платформа/хват): тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.':
    'Hybrid training practice (table + platform/grip): training schemes on ARM catalog exercises; not a medical norm and not a clinical study.',
  'Стол — тяжёлая база': 'Table — heavy base',
  'Cup, пронация/супинация, тяга и молот в одном столе':
    'Cup, pronation/supination, pull and hammer in one table session',
  'Стол — соревновательный акцент': 'Table — competitive focus',
  'Тяжёлые cup/пронация/супинация и back pressure под старт':
    'Heavy cup/pronation/supination and back pressure for the start',
  'Стол — техника': 'Table — technique',
  'Cup, ротации, rising и radial в техническом режиме': 'Cup, rotations, rising and radial in technique mode',
  'Стол — хук-акцент': 'Table — hook focus',
  'Cup, супинация и hook drag + молот': 'Cup, supination and hook drag + hammer',
  'Стол — топролл-акцент': 'Table — toproll focus',
  'Пронация, rising, back pressure и брахиорадиалис': 'Pronation, rising, back pressure and brachioradialis',
  'Стол — пресс-акцент': 'Table — press focus',
  'Боковое ремнём и жимовая цепь + база кисти': 'Side with strap and pressing chain + wrist base',
  'Платформа — поддержка': 'Platform — support',
  'Fat bar, блины и предплечье без максимальных синглов': 'Fat bar, plates and forearm without maximal singles',
  'Платформа — Apollon Axle': 'Platform — Apollon Axle',
  'Толстый гриф 2″ и щипок как вспомогательный хват-день': 'Thick 2″ bar and pinch as an auxiliary grip day',
  'Платформа — щипок': 'Platform — pinch',
  'Saxon bar, блины, палец и разгибатели': 'Saxon bar, plates, thumb and extensors',
  'Платформа — дробление': 'Platform — crush',
  'CoC Gripper, CoC Trainer и предплечье': 'CoC Gripper, CoC Trainer and forearm',
  'Платформа — лёгкая поддержка': 'Platform — light support',
  'Fat Gripz, блины и предплечье в техническом объёме': 'Fat Gripz, plates and forearm in technique volume',
  'Поддержка — задняя цепь и плечо': 'Support — posterior chain and shoulder',
  'Тяга, разгибатели, бицепс, кор и немного бокового': 'Pull, extensors, biceps, core and some side',
  'База армрестлинга': 'Armwrestling base',
  'Cup, пронация, rising и тяга в базовом объёме': 'Cup, pronation, rising and pull in base volume',
  'База — выносливость': 'Base — endurance',
  'Высокоповторная ёмкость cup/ротаций/rising и тяги': 'High-rep capacity of cup/rotations/rising and pull',
  'Гибрид: стол + хват — база (6 нед)': 'Hybrid: table + grip — base (6 weeks)',
  'Стол и платформа 50/50': 'Table and platform 50/50',
  гибрид: 'hybrid',
  стол: 'table',
  хват: 'grip',
  армлифтинг: 'armlifting',
  сила: 'strength',
  '6 недель': '6 weeks',
  'Равная база: 2 столовых дня, 1 платформенный и 1 поддерживающий':
    'Equal base: 2 table days, 1 platform and 1 support',
  'Гибрид: хук + поддержка хвата (8 нед)': 'Hybrid: hook + grip support (8 weeks)',
  'Хук со страховкой хвата': 'Hook with grip insurance',
  хук: 'hook',
  '8 недель': '8 weeks',
  'Хук-стол + техника + платформенная поддержка и задняя цепь':
    'Hook table + technique + platform support and posterior chain',
  'Гибрид: топролл + платформа (8 нед)': 'Hybrid: toproll + platform (8 weeks)',
  'Топролл и хват': 'Toproll and grip',
  топролл: 'toproll',
  'Топролл-стол + техника + fat bar/блины + поддержка': 'Toproll table + technique + fat bar/plates + support',
  'Гибрид: пресс + щипок (6 нед)': 'Hybrid: press + pinch (6 weeks)',
  'Пресс и щипок': 'Press and pinch',
  пресс: 'press',
  щипок: 'pinch',
  масса: 'mass',
  'Боковое ремнём + Saxon-щипок + база стола; боковые сеты в пределах капа':
    'Side with strap + Saxon pinch + table base; side sets within the cap',
  'Гибрид: подводка к старту по армрестлингу (6 нед)': 'Hybrid: armwrestling contest peaking (6 weeks)',
  'Пик с поддержкой хвата': 'Peak with grip support',
  '3 дня: соревновательный стол, техника и лёгкая платформенная поддержка':
    '3 days: competitive table, technique and light platform support',
  'Гибрид: объём стола и хвата (8 нед, 5 дн)': 'Hybrid: table and grip volume (8 weeks, 5 days)',
  'Гипертрофия + хват': 'Hypertrophy + grip',
  '5 дней': '5 days',
  '5 дней: база стола, хук-акцент, техника, платформа и дробление':
    '5 days: table base, hook focus, technique, platform and crush',
  'Гибрид: выносливость стола и хвата (8 нед)': 'Hybrid: table and grip endurance (8 weeks)',
  'Длинные матчи + хват': 'Long matches + grip',
  выносливость: 'endurance',
  'Высокоповторная база стола + техника + лёгкая платформа + поддержка':
    'High-rep table base + technique + light platform + support',
  'Гибрид: 12-недельный блок повышенного объёма': 'Hybrid: 12-week higher-volume block',
  'Стол + Axle + CoC': 'Table + Axle + CoC',
  '12 недель': '12 weeks',
  '5 дней: 3 столовых + Axle и CoC, длинная периодизация на 12 недель':
    '5 days: 3 table + Axle and CoC, long 12-week periodization',
  'Кардио 3–5 мин': 'Cardio 3–5 min',
  'лёгкое, до тепла': 'light, until warm',
  'Плечи: махи + вращения + band traction': 'Shoulders: swings + rotations + band traction',
  'Локти: сгибания/разгибания лёгкие': 'Elbows: light flexion/extension',
  'Кисти: вращения + сгибания/разгибания': 'Wrists: rotations + flexion/extension',
  'Пронация/супинация с резинкой': 'Pronation/supination with a band',
  '2×15 каждая': '2×15 each',
  'Изометрия у стола 50%': 'Isometrics at the table 50%',
  '3×10с': '3×10s',
  'Ready-go репетиция 30%': '30% ready-go rehearsal',
  '6×3с (только тайминг)': '6×3s (timing only)',
  'Стол: 12 мин + iso + 30% ready-go. Без борьбы на разминке.':
    'Table: 12 min + iso + 30% ready-go. No wrestling in the warm-up.',
  '1 мин': '1 min',
  'Рабочий имплемент 50%': 'Working implement 50%',
  '2×8 легко': '2×8 easy',
  'Хват: rice-bucket + лёгкий имплемент, экстензоры в конце сессии.':
    'Grip: rice bucket + light implement, extensors at the end of the session.',
  'Техника: 8 мин, затем 3–4 спец-дрилла перед базой (StrengthLog).':
    'Technique: 8 min, then 3–4 special drills before the base (StrengthLog).',
  'Разминочные подходы первого упражнения': 'Warm-up sets of the first exercise',
  '2–5 подходов (wrist curl — до 5)': '2–5 sets (wrist curl — up to 5)',
  'Тяж/памп: 10 мин + 2–5 разминочных подходов.': 'Heavy/pump: 10 min + 2–5 warm-up sets.',
  'Пульс и суставы': 'Pulse and joints',
  'Локоть и кисть': 'Elbow and wrist',
  'Готовность: пронация/супинация': 'Readiness: pronation/supination',
  'Хват-активация: rice-bucket': 'Grip activation: rice bucket',
  'Готовность хвата: имплемент 50%': 'Grip readiness: implement 50%',
  'Подготовка к столу: изометрия': 'Table preparation: isometrics',
  'Готовность: ready-go 30%': 'Readiness: ready-go 30%',
  'Кисть и локоть': 'Wrist and elbow',
  'Разминочные подходы': 'Warm-up sets',
  '{0} Фазы — практика/эвристика по шагам протокола разминки; не медицинская рекомендация.':
    '{0} Phases — practice/heuristic following the warm-up protocol steps; not a medical recommendation.',
  'Лёгкое кардио 2–3 мин': 'Light cardio 2–3 min',
  'до снижения пульса': 'until pulse drops',
  'Статика: сгибатели предплечья': 'Statics: forearm flexors',
  '20–30 с (практика)': '20–30 s (practice)',
  'Статика: разгибатели предплечья': 'Statics: forearm extensors',
  'Мобильность кисти + пронация/супинация': 'Wrist mobility + pronation/supination',
  '2×10 плавно': '2×10 smooth',
  'Грудной отдел / широчайшие': 'Thoracic spine / lats',
  '2×20–30 с': '2×20–30 s',
  Дыхание: 'Breathing',
  '5–6 медленных циклов': '5–6 slow cycles',
  'Практика/эвристика (StrengthLog/GoldenGrip-линия arm-warmup): без боли, не медицинская рекомендация.':
    'Practice/heuristic (StrengthLog/GoldenGrip arm-warmup line): no pain, not a medical recommendation.',
  '{0} Экстензоры предплечья — в конце сессии (практика arm-warmup).':
    '{0} Forearm extensors — at the end of the session (arm-warmup practice).',
  'Кисть: сгибание/разгибание ROM (≥80°/≥70°)': 'Wrist: flexion/extension ROM (≥80°/≥70°)',
  '2×10 плавно, без боли': '2×10 smooth, no pain',
  'Cup/rising лёгкий объём': 'Cup/rising light volume',
  'Пронация/супинация ROM (≥80°/≥80°)': 'Pronation/supination ROM (≥80°/≥80°)',
  'Pron/sup баланс': 'Pron/sup balance',
  '2×15 легко, без боли': '2×15 easy, no pain',
  'Изометрия лёгкая': 'Light isometrics',
  '2×10 с, RPE≤6': '2×10 s, RPE≤6',
  'Локоть: полное разгибание ROM (без боли)': 'Elbow: full extension ROM (no pain)',
  'Общая мобилити-практика (критерии arm-mobility.engine.ts + разминка); без боли, не медицинская рекомендация.':
    'General mobility practice (arm-mobility.engine.ts criteria + warm-up); no pain, not a medical recommendation.',
  'Мобилити-практика по фокусу [{0}] (критерии arm-mobility.engine.ts + разминка); без боли, не медицинская рекомендация.':
    'Mobility practice by focus [{0}] (arm-mobility.engine.ts criteria + warm-up); no pain, not a medical recommendation.',
  'Стол-готовность 6 мин: band traction, кисть, пронация/супинация, изометрия у стола 50% и 30% ready-go — по протоколу разминки у стола; без борьбы, практика/эвристика, не медицинская рекомендация.':
    'Table readiness 6 min: band traction, wrist, pronation/supination, isometrics at the table 50% and 30% ready-go — per the table warm-up protocol; no wrestling, practice/heuristic, not a medical recommendation.',
  сжатие: 'crush',
  поддержка: 'support',
  'открытая кисть': 'open hand',
  кисть: 'wrist',
  'Объём сжатия: CoC рабочий 4×5–7 RPE8 + эспандеры': 'Crush volume: CoC work 4×5–7 RPE8 + grippers',
  'Поддержка: RT/Axle 5×3 тяжело + фермерская ходьба 3×40 фт': "Support: RT/Axle 5×3 heavy + farmer's walk 3×40 ft",
  'Щипок: Saxon/блок 4×5 + удержания на Hub': 'Pinch: Saxon/block 4×5 + Hub holds',
  'Открытая кисть: удержания на толстом грифе 4×20–30с + висы на полотенце':
    'Open hand: thick-bar holds 4×20–30s + towel hangs',
  'Кисть: пронация/супинация + локтевая/лучевая 3×12–15': 'Wrist: pronation/supination + ulnar/radial 3×12–15',
  'Повтор сжатия: пережим + негативы': 'Crush repeat: overcrush + negatives',
  'День медли: по одному топ-подходу на домен RPE9': 'Medley day: one top set per domain RPE9',
  'Щипок + восстановление: перенос блинов 3×40 фт + ведро с рисом 5 мин':
    'Pinch + recovery: plate carry 3×40 ft + rice bucket 5 min',
  'Объём поддержки + изометрическое сжатие: удержания на толстом грифе 4×30с + удержание RT 3×10–15с':
    'Support volume + isometric crush: thick-bar holds 4×30s + RT hold 3×10–15s',
  'Щипок + разгибание кисти: удержания на время 4×15–20с + обратные сгибания 3×15':
    'Pinch + wrist extension: timed holds 4×15–20s + reverse curls 3×15',
  'Кисть + массаж: вращения 3 круга + контраст/массаж': 'Wrist + massage: rotations 3 rounds + contrast/massage',
  'Поддержка легко + эспандеры 3×25': 'Light support + grippers 3×25',
  'Отдых вечером: только массаж/сон (пред-пик)': 'Evening rest: only massage/sleep (pre-peak)',
  'Отдых вечером: полный отдых перед откатом': 'Evening rest: full rest before the back-off',
  'Откат 7–10 дней: хват 1–2×/нед на базу/ниже, без частоты и негативов; сон/магний/массаж.':
    'Back-off 7–10 days: grip 1–2×/week at base or below, no frequency or negatives; sleep/magnesium/massage.',
  'Ретест тех же метрик (сведения/удержание/перенос) на 10–14 день — фиксирует, какой домен откликнулся.':
    'Retest the same metrics (adduction/hold/transfer) on day 10–14 — records which domain responded.',
  'ФОР-7 ({0} — специализация, остальное поддержка): 11 сессий утро/вечер, затем откат. Только продвинутый/на курсе с чистыми ЦНС/сухожилиями.':
    'FOR-7 ({0} — specialization, the rest support): 11 sessions morning/evening, then back-off. Only advanced/enhanced with clean CNS/tendons.',
  'ФОР только продвинутый/на курсе (нагрузка 11 сессий/нед).': 'FOR only advanced/enhanced (load 11 sessions/week).',
  'ЦНС: 2+ тяжёлых за 7 дней — сначала откат, потом ФОР.':
    'CNS: 2+ heavy sessions in 7 days — back-off first, then FOR.',
  'Сухожилия: перегруз (>18 сетов/нед) — ФОР запрещён до нормализации.':
    'Tendons: overload (>18 sets/week) — FOR is prohibited until normalized.',
  'Ось: высокий риск (флагов: {0}): боковое давление — только техника/изометрия, максимум запрещён.':
    'Axis: high risk (flags: {0}): side pressure — technique/isometrics only, maximum prohibited.',
  'PRO-5 безопасность: ось — высокий риск, боковое давление переведено в технику (процедура без лифта).':
    'PRO-5 safety: axis — high risk, side pressure converted to technique (procedure without a lift).',
  'Ось: риск осторожный (флагов: {0}): держать локоть-якорь, боковое без максимума.':
    'Axis: caution risk (flags: {0}): keep the elbow anchored, side without maximum.',
  'Холод без разминки: блок 10–15 мин (кисть/локоть/плечо) обязателен перед столом.':
    'Cold without warm-up: a 10–15 min block (wrist/elbow/shoulder) is mandatory before the table.',
  'PRO-5 безопасность: блок разминки назначен (холод/без разминки).':
    'PRO-5 safety: warm-up block assigned (cold/no warm-up).',
  'PRO-5 безопасность: боль локтя ≥3 — hook RIR+1 + эксцентрик сгибателей-пронаторов (практика; при острой боли — к врачу).':
    'PRO-5 safety: elbow pain ≥3 — hook RIR+1 + flexor-pronator eccentric (practice; with acute pain — see a doctor).',
  'Медиальный локоть: hook-объём урезан, добавить эксцентрик сгибателей-пронаторов 3×12 (практика).':
    'Medial elbow: hook volume cut, add flexor-pronator eccentric 3×12 (practice).',
  'PRO-5 безопасность: защита + старт ≤2 нед — стресс-синглы 100–125% запрещены (только тяжёлая неделя).':
    'PRO-5 safety: defense + contest ≤2 weeks — stress singles 100–125% prohibited (heavy week only).',
  'Н{0}: hook-объём {1} > капа {2} — перегруз сгибателей-пронаторов (Melkonyan 2026, PMID 42741895; кап 12 — практика/эвристика клуба), часть перенести в toproll.':
    'W{0}: hook volume {1} > cap {2} — flexor-pronator overload (Melkonyan 2026, PMID 42741895; cap 12 — club practice/heuristic), move part to toproll.',
  'Эксцентрик сгибателей-пронаторов (гантель/резина)': 'Flexor-pronator eccentric (dumbbell/band)',
  'Медленное опускание 4с + пауза; при острой боли — к врачу, не в план.':
    'Slow lowering 4s + pause; with acute pain — see a doctor, not in the plan.',
  '⚠ {0} — нед {1} делод/тейпер/пик, пропуск': '⚠ {0} — week {1} deload/taper/peak, skipped',
  '⚠ {0} — нет биомеханики': '⚠ {0} — no biomechanics',
  'база точки': 'point base',
  '⊘ {0} → {1} уже есть в {2} (нед {3})': '⊘ {0} → {1} already present in {2} (week {3})',
  '⚠ {0} — нет доступной коррекции (все дубли, нед {1})': '⚠ {0} — no available correction (all duplicates, week {1})',
  '⊘ {0} → {1}: мышца закрыта травмой ({2})': '⊘ {0} → {1}: muscle excluded due to injury ({2})',
  '⊘ {0} → {1}: ограничение мобильности {2}': '⊘ {0} → {1}: mobility restriction {2}',
  '⚠ {0} → {1}: объём ×{2} (травма) {3}→{4}': '⚠ {0} → {1}: volume ×{2} (injury) {3}→{4}',
  '⊘ {0} → {1} превысит Budget {2} (нед {3}: сейчас {4}+{5})':
    '⊘ {0} → {1} would exceed Budget {2} (week {3}: now {4}+{5})',
  '⊘ {0} → {1} humerus cap (нед {2}: side {3}, места нет)': '⊘ {0} → {1} humerus cap (week {2}: side {3}, no room)',
  '⚠ {0} → {1}: side-добавка урезана {2}→{3} (кап/остаток)': '⚠ {0} → {1}: side add-on cut {2}→{3} (cap/remainder)',
  '⊘ {0} → {1} conditioning cap {2} (нед {3}: {4}+{5})': '⊘ {0} → {1} conditioning cap {2} (week {3}: {4}+{5})',
  '⊘ {0} → {1} сессия {2} переполнена (8, нед {3})': '⊘ {0} → {1} session {2} is full (8, week {3})',
  '⊘ {0} переполнено (нед {1})': '⊘ {0} overflowed (week {1})',
  'Коррекция мёртвой точки: {0}…': 'Dead-point correction: {0}…',
  '⚠ {0}: сессия {1} нед {2} — {3} сетов > потолка {4} (коррекция добавлена осознанно)':
    '⚠ {0}: session {1} week {2} — {3} sets > ceiling {4} (correction added deliberately)',
  '✓ {0} → {1} в {2} {3}×{4} @{5}%{6} (нед {7})': '✓ {0} → {1} in {2} {3}×{4} @{5}%{6} (week {7})',
  'Арм-диагностика: инъецировано {0} коррекций ({1})': 'Arm diagnostics: injected {0} corrections ({1})',
  'Н{0}: {1}': 'W{0}: {1}',
  '⚠ нед {0}: после ребаланса остался effective-перегруз — {1} (эффективный объём/кап)':
    '⚠ week {0}: effective overload remained after rebalance — {1} (effective volume/cap)',
  '🧪 Тест: записать фактический вес/время — это калибровка workMax.':
    '🧪 Test: record actual weight/time — this is workMax calibration.',
  'Тест: Rolling Thunder — сингл': 'Test: Rolling Thunder — single',
  'Тест: Apollon Axle — сингл': 'Test: Apollon Axle — single',
  'Тест: щипок — холд': 'Test: pinch — hold',
  'Тест: CoC — сингл': 'Test: CoC — single',
  'Тест: боковое — холд': 'Test: side — hold',
  'Тест: пронация — холд': 'Test: pronation — hold',
  'Тест: сгибание кисти 5ПМ': 'Test: wrist flexion 5RM',
  'Тест: долгая схватка — 3×20 с изометрия': 'Test: long match — 3×20 s isometrics',
  '🧪 Энда-тест (практика, не валидирован): 3×20 с изометрия в рабочей позиции — записать вес/время.':
    '🧪 Endurance test (practice, not validated): 3×20 s isometrics in the working position — record weight/time.',
  '🧪 Тест Н{0}: рабочей недели рядом нет — тест не вставлен.':
    '🧪 Test W{0}: no working week nearby — test not inserted.',
  '🧪 Тест Н{0}: пропущено — {1}.': '🧪 Test W{0}: skipped — {1}.',
  '🧪 Тест: замеры для калибровки workMax (малый объём, не до отказа).':
    '🧪 Test: measurements for workMax calibration (low volume, not to failure).',
  '{0}🧪 Тестовая неделя: {1} — запишите факт для калибровки.':
    '{0}🧪 Test week: {1} — record actuals for calibration.',
  '🧪 Тест Н{0}: {1} замера (сессия Test).': '🧪 Test W{0}: {1} measurements (Test session).',
  '🧪 Тест Н{0}: MRV/лимит не позволяют — тест не вставлен.':
    '🧪 Test W{0}: MRV/limit do not allow it — test not inserted.',
  'Цикл лёг 1-в-1': 'Cycle fit 1-to-1',
  '{0}: {1} нед → {2} нед — без изменений.': '{0}: {1} weeks → {2} weeks — unchanged.',
  'Растянуть цикл?': 'Stretch the cycle?',
  'Было: {0} {1} нед.': 'Was: {0} {1} weeks.',
  'Станет: {0} нед (финал повторяется последними фазами, объём ×0.9).':
    'Will be: {0} weeks (the finale repeats with the last phases, volume ×0.9).',
  'Без согласия — generic-фазы, цикл не применяется.': 'Without consent — generic phases, the cycle is not applied.',
  'Сжать цикл?': 'Compress the cycle?',
  'Станет: {0} нед (середина вырезается, пик и делоад сохраняются).':
    'Will be: {0} weeks (the middle is cut out, peak and deload are preserved).',
  'Без согласия — пропущен': 'Without consent — skipped',
  '{0} не лёг на {1} нед без согласия — построен generic.':
    '{0} did not fit {1} weeks without consent — generic built.',
  'Н{0}: без делоада {1} нед подряд (каденс {2}) — вставить разгрузку.':
    'W{0}: {1} weeks in a row without a deload (cadence {2}) — insert a deload.',
  'Межсезонье: containment и целостность кисти, RIR+1, бережное отношение к сухожилиям.':
    'Off-season: containment and wrist integrity, RIR+1, take care of the tendons.',
  'Сила/мощность: интенсивность растёт, объём держится.': 'Strength/power: intensity rises, volume is maintained.',
  'Пик: −40% объёма, без максимума до старта.': 'Peak: −40% volume, no maximum until the contest.',
  'Table-Ready делоад: 60% объёма, RIR+1, без максимума': 'Table-Ready deload: 60% volume, RIR+1, no maximum',
  'Table-Ready пик: 60% объёма, RIR+2, только техника': 'Table-Ready peak: 60% volume, RIR+2, technique only',
  'CoC делоад: 60% объёма, RIR+2, без max/негативов (W4/W8)': 'CoC deload: 60% volume, RIR+2, no max/negatives (W4/W8)',
  'Toproll-тейпер: 70% объёма (−30% день 2), RIR+1': 'Toproll taper: 70% volume (−30% day 2), RIR+1',
  'Toproll-тейпер-2: 70% (−30% день 2)': 'Toproll taper 2: 70% (−30% day 2)',
  'Toproll-тейпер-1: 90% (−10% день 1)': 'Toproll taper 1: 90% (−10% day 1)',
  'Toproll-тейпер-0: 95%, ранняя разгрузка': 'Toproll taper 0: 95%, early deload',
  'Пик: 45% объёма, RIR+2, техника+изометрия': 'Peak: 45% volume, RIR+2, technique+isometrics',
  'Тейпер-1: 65% объёма, RIR+1, side −50%': 'Taper 1: 65% volume, RIR+1, side −50%',
  'Пик: 45% объёма, RIR+2, только техника': 'Peak: 45% volume, RIR+2, technique only',
  'Тейпер-1: 85% объёма': 'Taper 1: 85% volume',
  'Тейпер-2: 65% объёма, side −50%': 'Taper 2: 65% volume, side −50%',
  'Пик: 45% объёма, RIR+2': 'Peak: 45% volume, RIR+2',
  'Тейпер-0: 90%': 'Taper 0: 90%',
  'Тейпер-1: 85%': 'Taper 1: 85%',
  'Тейпер-2: 65%': 'Taper 2: 65%',
  'Пик: 45%': 'Peak: 45%',
  'Носимое влияет на оценку готовности/восстановления (эвристика BB-движка); данные локальны.':
    'Wearable affects readiness/recovery assessment (BB engine heuristic); data is local.',
  'Данные носимого устарели — в готовность не включены.': 'Wearable data is stale — not included in readiness.',
  'HRV {0} мс': 'HRV {0} ms',
  'пульс покоя {0}': 'resting pulse {0}',
  'сон {0} ч': 'sleep {0} h',
  'дата {0}': 'date {0}',
  'источник {0}': 'source {0}',
  'фактор восстановления {0}': 'recovery factor {0}',
  'Пустой текст: вставьте CSV или JSON с полями date, hrv, rhr, sleep.':
    'Empty text: paste CSV or JSON with fields date, hrv, rhr, sleep.',
  'Не удалось распознать метрики HRV / пульс покоя / сон — нужен CSV (date,hrv,rhr,sleep,steps) или JSON.':
    'Could not recognize HRV / resting pulse / sleep metrics — need CSV (date,hrv,rhr,sleep,steps) or JSON.',
  'Ошибка разбора импорта носимого.': 'Wearable import parse error.',
  '{0}: антагонисты — wrist_ext {1} <2 при flex {2} (нужно 2–3×12–15 лёгко, локоть).':
    '{0}: antagonists — wrist_ext {1} <2 vs flex {2} (need 2–3×12–15 easy, elbow).',
  '{0}: антагонисты — sup {1} <2 при pron {2} (баланс pron/sup, иначе UCL).':
    '{0}: antagonists — sup {1} <2 vs pron {2} (pron/sup balance, otherwise UCL).',
  '{0}: антагонисты — разгибатели пальцев {1} <2 при сгибателях {2} (резина-разведения 3×20–25).':
    '{0}: antagonists — finger extensors {1} <2 vs flexors {2} (band extensions 3×20–25).',
  '{0}: антагонисты закрыты (ext/sup/fingers).': '{0}: antagonists covered (ext/sup/fingers).',
  '{0}: добрать антагонист-блоки лёгко 12–20, RIR≥2 (пробелов: {1}).':
    '{0}: top up antagonist blocks easy 12–20, RIR≥2 (gaps: {1}).',
  'нет веса': 'no weight',
  '{0} кг × {1} с → {2} кг (оценка)': '{0} kg × {1} s → {2} kg (estimate)',
  '{0} кг × {1} повт. (RIR {2}) → {3} кг (Epley, оценка)': '{0} kg × {1} reps (RIR {2}) → {3} kg (Epley, estimate)',
  'не удалось оценить e1RM': 'could not estimate e1RM',
  'Реальные веса: перекалибровано упражнений — {0} (источник: факт, оценка e1RM; не замер 1ПМ).':
    'Real weights: exercises recalibrated — {0} (source: actuals, e1RM estimate; not a 1RM measurement).',
  'Реальные веса: подходящих фактов нет — workMax не изменён.':
    'Real weights: no suitable actuals — workMax unchanged.',
  'Нет L/R данных — симметричный план.': 'No L/R data — symmetric plan.',
  'Асимметрия {0}% <7% — допуск, симметрия.': 'Asymmetry {0}% <7% — tolerance, symmetry.',
  'Асимметрия {0}% ≥12% CRITICAL: слабая ({1}) +25% {2} 2×/нед, сильная maintenance {3} (сумма {4}{5} MRV {6}{7}).':
    'Asymmetry {0}% ≥12% CRITICAL: weak ({1}) +25% {2} 2×/week, strong maintenance {3} (sum {4}{5} MRV {6}{7}).',
  'Асимметрия {0}% ≥7%: слабая ({1}) +15% {2} 1×/нед добивка.':
    'Asymmetry {0}% ≥7%: weak ({1}) +15% {2} 1×/week finisher.',
  'Reverse-grip лучше — драйвер кисть: high-rep cup/rising 12-20, RIR≥2':
    'Reverse-grip better — driver is the wrist: high-rep cup/rising 12-20, RIR≥2',
  'Без изменений — драйвер предплечье/локоть: pron/sup баланс + изометрия':
    'Unchanged — driver is forearm/elbow: pron/sup balance + isometrics',
  'fatigue: −1 сет, RIR+1, −5п.п.': 'fatigue: −1 set, RIR+1, −5 p.p.',
  'mobility: high-rep, RIR≥2, −5п.п.': 'mobility: high-rep, RIR≥2, −5 p.p.',
  'strength: 5×5, +5п.п. (кап 85%)': 'strength: 5×5, +5 p.p. (cap 85%)',
  'холд {0}с': 'hold {0}s',
  'he_arm_plan_variants: не удалось синхронизировать v2/legacy варианты':
    'he_arm_plan_variants: failed to sync v2/legacy variants',
  'Н{0} {1}: sets={2}, workSets={3}': 'W{0} {1}: sets={2}, workSets={3}',
};

export default DICT;
