/** ARM EN словарь — партиция eng-05. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  Техника: 'Technique',
  'Делод и разгрузка': 'Deload and unloading',
  'Стол и силовая работа': 'Table and strength work',
  'Риски и травмы': 'Risks and injuries',
  Восстановление: 'Recovery',
  'Старт и взвешивание': 'Meet and weigh-in',
  'контекст: Wikipedia Arm wrestling + практика ARM-методики':
    'context: Wikipedia Arm wrestling + ARM methodology practice',
  'Старт: до команды': 'Start: before the command',
  'Плечо над кистью, локоть под столом, корпус за рукой — до Ready…Go.':
    'Shoulder over the wrist, elbow under the table, torso behind the arm — before Ready…Go.',
  'На старте не рвись рывком: сначала зацеп и постановка хвата, потом давление.':
    "Don't jerk at the start: first the grip hook-up and hand placement, then pressure.",
  'Глубокий зацеп, большой палец закрыт, запястье нейтрально (arm-technique-curriculum.engine.ts).':
    'Deep hook-up, thumb closed, wrist neutral (arm-technique-curriculum.engine.ts).',
  'Hook (внутренняя техника)': 'Hook (inside technique)',
  'Вход — супинацией и сгибанием кисти (cup), а не пронацией.':
    'Entry — via supination and wrist flexion (cup), not pronation.',
  'Локоть близко, тяни корпусом и спиной (back pressure), не отпускай зацеп.':
    "Elbow close, pull with the torso and back (back pressure), don't release the hook-up.",
  'Держи кисть закрытой: супинация + cup — база hook.':
    'Keep the hand closed: supination + cup is the base of the hook.',
  'Toproll (наружная техника)': 'Toproll (outside technique)',
  'Поднимай risers и разворачивай кисть (pronation), не теряя зацеп.':
    'Raise the risers and turn the hand (pronation) without losing the hook-up.',
  'Локоть на месте, тяни к себе-вниз; зацеп пальцами — часть давления.':
    'Elbow in place, pull toward yourself and down; finger hook-up is part of the pressure.',
  'Toproll — рычаг кисти против более сильного соперника.': 'Toproll is a hand lever against a stronger opponent.',
  'Press (дожим корпусом)': 'Press (finishing with the torso)',
  'Дави вбок/перпендикулярно с локтем на подушке, плавный налив вместо рывка.':
    'Press sideways/perpendicularly with the elbow on the pad, a smooth pour instead of a jerk.',
  'Корпус уходит за руку (за кисть) — не жми «через руку», когда плечо впереди кисти.':
    "The torso moves behind the arm (behind the wrist) — don't press “through the arm” when the shoulder is ahead of the wrist.",
  'Входи в press из выигранной позиции; в проигрыше лучше сдать, чем тянуть через боль.':
    'Enter the press from a won position; when losing, better to concede than to pull through pain.',
  'Cupping (сгибание кисти к себе)': 'Cupping (wrist flexion toward yourself)',
  'Закрывай кисть пальцами к себе и удерживай cup под тягой соперника.':
    "Close the hand with the fingers toward yourself and hold the cup against the opponent's pull.",
  'Открытая кисть теряет рычаг: cup тренируй вместе с хватом и большим пальцем.':
    'An open hand loses the lever: train cup together with grip and thumb.',
  'Pronation (вращение внутрь)': 'Pronation (inward rotation)',
  'Вращай кисть внутрь через предплечье — вход в toproll и удержание накрытия.':
    'Rotate the hand inward through the forearm — entry into the toproll and holding the cover.',
  'Не разворачивайся корпусом раньше кисти: сначала pronation, потом тяга.':
    "Don't rotate the torso before the hand: pronation first, then the pull.",
  'Supination (вращение наружу)': 'Supination (outward rotation)',
  'Супинируй кисть и одновременно закрывай cup — вход в hook.':
    'Supinate the hand and close the cup at the same time — the hook entry.',
  'Слабая супинация разворачивает hook в toproll соперника; тренируй отдельно.':
    "Weak supination turns the hook into the opponent's toproll; train it separately.",
  'Rising (подъём кисти и пальцев)': 'Rising (raising the hand and fingers)',
  'Поднимай костяшки/пальцы выше — высота кисти решает рычаг в toproll.':
    'Raise the knuckles/fingers higher — hand height decides the lever in the toproll.',
  'Rising держи вместе с pronation: разворот без подъёма теряет зацеп.':
    'Keep rising together with pronation: rotation without lift loses the hook-up.',
  'Side pressure и back pressure': 'Side pressure and back pressure',
  'Side pressure — давление вбок; back pressure — тяга на себя корпусом и спиной.':
    'Side pressure is sideways pressure; back pressure is pulling toward yourself with the torso and back.',
  'Сначала выиграй позицию кисти/корпуса, потом добавляй бок; в проигрыше не дожимай через боль.':
    "First win the hand/torso position, then add side; when losing, don't grind through pain.",
  'Posting (упор в стол)': 'Posting (brace against the table)',
  'Держи posting-линию: кисть выше, дави в стол, локоть внутрь.':
    'Keep the posting line: hand higher, press into the table, elbow inward.',
  'Не теряй posting под нагрузкой — иначе кисть разворачивают, а плечо уходит вперёд.':
    "Don't lose the posting under load — otherwise the hand gets turned and the shoulder goes forward.",
  'Полный делод': 'Full deload',
  'Неделя разгрузки по плану ARM: weekMult 0.6 → объём −40% к рабочей неделе (arm-builder.engine.ts).':
    'ARM plan unloading week: weekMult 0.6 → volume −40% versus a working week (arm-builder.engine.ts).',
  'Частота сессий сохраняется, но стол лёгкий или без живого стола; техника и сухожилия важнее цифры.':
    'Session frequency stays, but the table is light or there is no live table; technique and tendons matter more than the number.',
  'В базовом ARM-билдере делод — по расписанию фаз плана (обычно каждая 4-я неделя; для 50+ — каждая 3-я; в пиковых целях — своя карта; distributeArmPhases, arm-builder.engine.ts) — сверяйтесь с планом.':
    'In the base ARM builder the deload follows the plan phase schedule (usually every 4th week; for 50+ every 3rd; peak goals have their own map; distributeArmPhases, arm-builder.engine.ts) — check your plan.',
  'практика ARM-методики (arm-builder.engine.ts: weekMult 0.6, distributeArmPhases deloadEvery 4/3; arm-methodology.ts: делод −40%)':
    'ARM methodology practice (arm-builder.engine.ts: weekMult 0.6, distributeArmPhases deloadEvery 4/3; arm-methodology.ts: deload −40%)',
  'Мини-делод: объём −40%': 'Mini-deload: volume −40%',
  'Если полная разгрузочная неделя не вписывается: одна неделя с объёмом −40% (weekMult 0.6, arm-builder.engine.ts).':
    "If a full unloading week doesn't fit: one week at −40% volume (weekMult 0.6, arm-builder.engine.ts).",
  'Убери тяжёлый стол и отказные подходы, сохрани технику и лёгкий кровоток; затем возвращайся к плану.':
    'Remove heavy table work and failure sets, keep technique and light blood flow; then return to the plan.',
  'Практика ArmProgress (arm-methodology.ts): лёгкая неделя с −⅓ объёма и без живого стола — тоже допустимый вариант.':
    'ArmProgress practice (arm-methodology.ts): a light week at −⅓ volume with no live table is also a valid option.',
  'практика ARM-методики (arm-builder.engine.ts: weekMult 0.6; arm-methodology.ts: −⅓ ArmProgress)':
    'ARM methodology practice (arm-builder.engine.ts: weekMult 0.6; arm-methodology.ts: −⅓ ArmProgress)',
  'Удержание без делода': 'Hold without deload',
  'Если делод не нужен: одну неделю не повышай вес и объём, держи RIR с запасом.':
    "If no deload is needed: for one week don't raise weight or volume, keep RIR with a margin.",
  'При жёлтой готовности — мягкий срез объёма (arm-adaptive-taper.engine.ts, arm-diary-autoreg.engine.ts), без героизма.':
    'With yellow readiness, a soft volume cut (arm-adaptive-taper.engine.ts, arm-diary-autoreg.engine.ts), no heroics.',
  'Делод — инструмент управления усталостью, а не обязательный стимул (arm-methodology.ts).':
    'A deload is a fatigue-management tool, not a mandatory stimulus (arm-methodology.ts).',
  'практика ARM-методики (arm-builder.engine.ts, arm-adaptive-taper.engine.ts, arm-methodology.ts)':
    'ARM methodology practice (arm-builder.engine.ts, arm-adaptive-taper.engine.ts, arm-methodology.ts)',
  'Стол + силовая работа': 'Table + strength work',
  'Тренировка = table time + силовая работа; это две части подготовки, а не «или-или» (контекст Wikipedia).':
    'Training = table time + strength work; these are two parts of preparation, not either/or (Wikipedia context).',
  'Ориентир ARM-методики: ≥50% тренировок — стол (Кузнецов VIII, arm-table.engine.ts, arm-diagnostics-hub.engine.ts), остальное — зал и восстановление.':
    'ARM methodology benchmark: ≥50% of sessions are table (Kuznetsov VIII, arm-table.engine.ts, arm-diagnostics-hub.engine.ts), the rest is gym and recovery.',
  'Эмпирических исследований именно армрестлинга мало — значительная часть рекомендаций остаётся практикой (Wikipedia «Arm wrestling»).':
    'There is little empirical research on armwrestling itself — a significant part of the recommendations remains practice (Wikipedia “Arm wrestling”).',
  'практика ARM-методики (arm-table.engine.ts, arm-methodology.ts); эмпирических исследований спорта мало (Wikipedia «Arm wrestling»)':
    'ARM methodology practice (arm-table.engine.ts, arm-methodology.ts); empirical research on the sport is scarce (Wikipedia “Arm wrestling”)',
  'Волна стола 3/2/1': 'Table wave 3/2/1',
  'Периодизация Кузнецова 3/2/1: 3 умеренные недели (50–75%), 2 тяжёлые (75–100%), 1 стрессовая (100–125%) — arm-table.engine.ts.':
    'Kuznetsov 3/2/1 periodization: 3 moderate weeks (50–75%), 2 heavy (75–100%), 1 stress (100–125%) — arm-table.engine.ts.',
  'В делод-неделю стол лёгкий или без живого стола — не копируй стрессовую неделю.':
    "In a deload week the table is light or there is no live table — don't copy the stress week.",
  'практика ARM-методики (arm-table.engine.ts: Кузнецов VIII, волна 3/2/1)':
    'ARM methodology practice (arm-table.engine.ts: Kuznetsov VIII, wave 3/2/1)',
  'Партнёры и позиции': 'Partners and positions',
  'Меняй партнёров и стили (hook / toproll / press), чтобы не выжигать одну позицию (arm-regimen.engine.ts).':
    "Vary partners and styles (hook / toproll / press) so you don't burn out one position (arm-regimen.engine.ts).",
  'Спарринги — не на 100% каждую сессию; техническая работа и постановка важнее победы в зале (arm-table-iq.engine.ts).':
    'Sparring is not at 100% every session; technical work and setup matter more than winning in the gym (arm-table-iq.engine.ts).',
  'Новичку — сначала техника, разминка и лёгкий стол; тяжёлые спарринги и heavy singles не с первой недели (arm-regimen.engine.ts, arm-warmup.engine.ts).':
    'For a beginner — technique, warm-up and a light table first; heavy sparring and heavy singles not from week one (arm-regimen.engine.ts, arm-warmup.engine.ts).',
  'практика ARM-методики (arm-regimen.engine.ts, arm-table-iq.engine.ts, arm-warmup.engine.ts)':
    'ARM methodology practice (arm-regimen.engine.ts, arm-table-iq.engine.ts, arm-warmup.engine.ts)',
  'ACWR высокий — разгрузить стол': 'ACWR high — unload the table',
  'ACWR в зоне caution/danger (armAcwrZoneFor, пороги из arm-acwr.engine.ts / arm-readiness.engine.ts) — снизить объём стола или сделать делод-неделю.':
    'ACWR in the caution/danger zone (armAcwrZoneFor, thresholds from arm-acwr.engine.ts / arm-readiness.engine.ts) — reduce table volume or take a deload week.',
  'Не добавляй новые спарринги и тяжёлый стол, пока готовность и ACWR не вернутся в норму (arm-adaptive-taper.engine.ts).':
    "Don't add new sparring or heavy table work until readiness and ACWR return to normal (arm-adaptive-taper.engine.ts).",
  'практика ARM-методики (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-adaptive-taper.engine.ts)':
    'ARM methodology practice (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-adaptive-taper.engine.ts)',
  'Армлифтинг: снаряды и хват': 'Armlifting: implements and grip',
  'Специфика армлифтинга — имплементы: Axle (аполлон), Saxon, Grandfather Clock (arm-rulebook.ts, Armlifting USA 2026).':
    'Armlifting specifics are the implements: Axle (Apollon), Saxon, Grandfather Clock (arm-rulebook.ts, Armlifting USA 2026).',
  'В армлифтинге доля стола ниже: tableTimeRatio по умолчанию 0.2 против 0.55 в армрестлинге (arm-builder.engine.ts); основной объём — хват, кисть, предплечья.':
    'In armlifting the table share is lower: tableTimeRatio defaults to 0.2 versus 0.55 in armwrestling (arm-builder.engine.ts); the main volume is grip, wrist and forearms.',
  'Протокол попыток бери из конкретного события (arm-rulebook.ts); глобальные правила для всех событий не выдумываются.':
    'Take the attempt protocol from the specific event (arm-rulebook.ts); global rules for all events are not invented.',
  'практика ARM-методики (arm-rulebook.ts, arm-builder.engine.ts, arm-exercise-why.ts)':
    'ARM methodology practice (arm-rulebook.ts, arm-builder.engine.ts, arm-exercise-why.ts)',
  'Изометрия сгибателей локтя: отличия армрестлера': 'Elbow flexor isometrics: armwrestler differences',
  'Сравнительное поперечное исследование (PMID 40030076, J Strength Cond Res 2025): 9 национальных/международных армрестлеров против 9 силовых атлетов — у армрестлеров больше гипертрофия предплечья (p=0.005, ES=1.54, большой эффект), без разницы в обхвате руки, мышце бицепса и нормированной толщине дистального сухожилия.':
    'Comparative cross-sectional study (PMID 40030076, J Strength Cond Res 2025): 9 national/international armwrestlers versus 9 strength athletes — armwrestlers had greater forearm hypertrophy (p=0.005, ES=1.54, large effect), with no difference in arm circumference, biceps muscle or normalised distal tendon thickness.',
  'Выше пиковый момент в изометрических тестах 3×3 с и 3×20 с (p<0.05, умеренно-большие ES), выше RFD в коротком тесте-1 (p<0.005); сильнее снижение оксигенации бицепса за 20-с тест (p=0.025, ES=0.277 — умеренный эффект).':
    'Higher peak torque in the 3×3 s and 3×20 s isometric tests (p<0.05, moderate-to-large ES), higher RFD in the short 1-test (p<0.005); a greater drop in biceps oxygenation over the 20-s test (p=0.025, ES=0.277 — moderate effect).',
  'n=9 vs 9 — малая выборка, поперечное сравнение (не причинность): изометрия 3×3 с и 3×20 с и работа на предплечье — разумная часть силовой работы, но перенос на результат не доказан.':
    'n=9 vs 9 — small sample, cross-sectional comparison (not causation): 3×3 s and 3×20 s isometrics and forearm work are a reasonable part of strength work, but transfer to performance is not proven.',
  'PMID 40030076 — Coletta 2025, Comparative Analysis of Elbow Flexor Morphology, Physiology, and Performance Between Arm Wrestlers and Strength-Trained Athletes (J Strength Cond Res 2025; сравнительное поперечное, n=9 vs 9)':
    'PMID 40030076 — Coletta 2025, Comparative Analysis of Elbow Flexor Morphology, Physiology, and Performance Between Arm Wrestlers and Strength-Trained Athletes (J Strength Cond Res 2025; comparative cross-sectional, n=9 vs 9)',
  'Спектр травм армрестлинга': 'Armwrestling injury spectrum',
  'Нарративный обзор Moloney 2021 (J Clin Orthop Trauma, PMID 33996446): распространённые травмы армрестлинга; это обзор, а не РКИ.':
    'Narrative review Moloney 2021 (J Clin Orthop Trauma, PMID 33996446): common armwrestling injuries; this is a review, not an RCT.',
  'Техника, разминка и управление нагрузкой — практические меры профилактики (практика ARM-методики).':
    'Technique, warm-up and load management are practical prevention measures (ARM methodology practice).',
  'PMID 33996446 — Moloney 2021, Injuries associated with arm wrestling: A narrative review (J Clin Orthop Trauma 2021; нарративный обзор, низко-умеренный уровень)':
    'PMID 33996446 — Moloney 2021, Injuries associated with arm wrestling: A narrative review (J Clin Orthop Trauma 2021; narrative review, low-to-moderate level)',
  'Перелом медиального надмыщелка (в т.ч. у детей)': 'Medial epicondyle fracture (incl. in children)',
  'Систематический обзор (PMID 35528993, Orthop J Sports Med 2022, уровень доказательности 4) описывает fracture-separation медиального надмыщелка плеча при армрестлинге, включая детей.':
    'A systematic review (PMID 35528993, Orthop J Sports Med 2022, level of evidence 4) describes medial humeral epicondyle fracture-separation in armwrestling, including in children.',
  'У подростков — консервативно: без отказов и максимумов в проигрышной позиции; при боли — медицинская оценка (практика ARM-методики).':
    'In adolescents — conservative: no failure or maxes in a losing position; with pain — medical evaluation (ARM methodology practice).',
  'Перелом плеча': 'Humerus fracture',
  'Ретроспективная когорта (PMID 29309719, Orthopedics 2018): 9 из 93 закрытых переломов диафиза плеча при консервативном лечении получены на армрестлинге.':
    'Retrospective cohort (PMID 29309719, Orthopedics 2018): 9 of 93 conservatively treated closed humeral shaft fractures were sustained in armwrestling.',
  'Все 9 — спиральные переломы дистальной трети; среднее сращение 13.6 недели.':
    'All 9 were spiral fractures of the distal third; mean union 13.6 weeks.',
  'Это ретроспективные данные, не РКИ; перелом плеча — остановить нагрузку и идти к врачу.':
    'These are retrospective data, not an RCT; a humerus fracture means stop loading and see a doctor.',
  'PMID 29309719 — Humeral Fractures Sustained During Arm Wrestling: A Retrospective Cohort Analysis and Review of the Literature (Orthopedics 2018; ретроспективная когорта)':
    'PMID 29309719 — Humeral Fractures Sustained During Arm Wrestling: A Retrospective Cohort Analysis and Review of the Literature (Orthopedics 2018; retrospective cohort)',
  'Баланс ротаторов плеча': 'Shoulder rotator balance',
  'Поперечное исследование (PMID 41696553, Acta Ortop Bras 2026): 17 атлетов международного уровня, изокинетическая динамометрия.':
    'Cross-sectional study (PMID 41696553, Acta Ortop Bras 2026): 17 international-level athletes, isokinetic dynamometry.',
  'Оценивали баланс агонист/антагонист ротаторов плеча против норматива 64% (сила) / 66% (мощность).':
    'Evaluated shoulder rotator agonist/antagonist balance against the 64% (strength) / 66% (power) benchmark.',
  'Для практики: следи за балансом ротаторов и не игнорируй внешнюю ротацию в плане (arm-methodology.ts).':
    "For practice: watch rotator balance and don't ignore external rotation in the plan (arm-methodology.ts).",
  'PMID 41696553 — Analysis of Shoulder Rotator Training by Arm Wrestlers (Acta Ortop Bras 2026; поперечное, n=17; норматив 64% сила / 66% мощность)':
    'PMID 41696553 — Analysis of Shoulder Rotator Training by Arm Wrestlers (Acta Ortop Bras 2026; cross-sectional, n=17; benchmark 64% strength / 66% power)',
  'Опасная «break arm» позиция': 'Dangerous “break arm” position',
  'Не дожимай, когда плечо уходит впереди кисти (press без ухода корпуса за руку): это опасная зона для плеча (контекст Wikipedia «Arm wrestling»; практика ARM-методики).':
    "Don't grind when the shoulder goes ahead of the wrist (press without the torso moving behind the arm): this is the danger zone for the shoulder (Wikipedia “Arm wrestling” context; ARM methodology practice).",
  'Держи ось кисть–локоть–плечо; в проигрыше лучше сдать позицию, чем тянуть через боль.':
    'Keep the wrist–elbow–shoulder axis; when losing, better to concede the position than to pull through pain.',
  'Резкая боль, ночная боль или отёк — стоп нагрузки и к врачу (arm-pain-monitor.engine.ts; это не диагноз).':
    'Sharp pain, night pain or swelling — stop loading and see a doctor (arm-pain-monitor.engine.ts; this is not a diagnosis).',
  'контекст: Wikipedia «Arm wrestling» (break arm position); практика ARM-методики (arm-biomechanics.engine.ts, arm-technique-curriculum.engine.ts, arm-pain-monitor.engine.ts)':
    'context: Wikipedia “Arm wrestling” (break arm position); ARM methodology practice (arm-biomechanics.engine.ts, arm-technique-curriculum.engine.ts, arm-pain-monitor.engine.ts)',
  'Новичкам: разминка и стол': 'For beginners: warm-up and table',
  'Разминка 8–12 минут: динамика плеч/локтей/кистей, пронация/супинация с резинкой, изометрия у стола 50%; без борьбы на разминке (arm-warmup.engine.ts).':
    'Warm-up 8–12 minutes: shoulder/elbow/wrist dynamics, band pronation/supination, isometrics at the table at 50%; no wrestling during the warm-up (arm-warmup.engine.ts).',
  'Новичкам — без heavy singles: заменить объёмом RPE 7 (arm-regimen.engine.ts); side_pressure ≤2 сета первые 4 недели и без 100% спарринга первые 3 месяца (arm-finalize.engine.ts, arm-builder.engine.ts).':
    'For beginners — no heavy singles: replace with RPE 7 volume (arm-regimen.engine.ts); side_pressure ≤2 sets for the first 4 weeks and no 100% sparring for the first 3 months (arm-finalize.engine.ts, arm-builder.engine.ts).',
  'При острой боли — не тренировочный план, а врач (arm-methodology.ts).':
    'With acute pain — not a training plan but a doctor (arm-methodology.ts).',
  'практика ARM-методики (arm-warmup.engine.ts, arm-regimen.engine.ts, arm-finalize.engine.ts, arm-methodology.ts)':
    'ARM methodology practice (arm-warmup.engine.ts, arm-regimen.engine.ts, arm-finalize.engine.ts, arm-methodology.ts)',
  'Боль: когда к врачу': 'Pain: when to see a doctor',
  'Ночная, резкая или стойкая боль — не «терпеть» и не лечить планом: останови нагрузку и обратись к врачу (arm-pain-monitor.engine.ts).':
    "Night, sharp or persistent pain — don't “tough it out” and don't treat it with a plan: stop loading and consult a doctor (arm-pain-monitor.engine.ts).",
  'Правило 24/48 ч (arm-pain-monitor.engine.ts): утренняя боль хуже дневной — сигнал снизить нагрузку; это не диагноз и не лечение.':
    '24/48 h rule (arm-pain-monitor.engine.ts): morning pain worse than daytime pain is a signal to reduce load; this is not a diagnosis or treatment.',
  'практика ARM-методики (arm-pain-monitor.engine.ts; Silbernagel pain-monitoring model как в BB)':
    'ARM methodology practice (arm-pain-monitor.engine.ts; Silbernagel pain-monitoring model as in BB)',
  'Опрос армрестлеров: локоть и hook (самоотчёт)': 'Armwrestler survey: elbow and hook (self-report)',
  'Онлайн-опрос 46 соревнующихся армрестлеров (PMID 42741895, J Sports Med Phys Fitness 2026): чаще всего мышечно-связочные травмы 45.6%, переломы 34.8%, вывихи 19.6%; локоть — 54.3%, плечо — 23.9%, кисть — 13.0%.':
    'Online survey of 46 competitive armwrestlers (PMID 42741895, J Sports Med Phys Fitness 2026): most commonly muscle-ligament injuries 45.6%, fractures 34.8%, dislocations 19.6%; elbow — 54.3%, shoulder — 23.9%, hand — 13.0%.',
  'Hook чаще всего упоминался при травмах (52.2%) и в exploratory-анализе был связан с травмой локтя (Fisher p=0.041; OR 2.5, 95% CI 1.1–5.8, p=0.03); но это самоотчёт, n=46, exploratory — не доказанный фактор риска (независимой клинической/рентген-верификации не было, подгруппы неравномерны).':
    'Hook was most often mentioned in injuries (52.2%) and in exploratory analysis was associated with elbow injury (Fisher p=0.041; OR 2.5, 95% CI 1.1–5.8, p=0.03); but this is self-report, n=46, exploratory — not a proven risk factor (no independent clinical/X-ray verification, subgroups uneven).',
  'Менее опытные чаще сообщали о переломах, опытные — о мягкотканных травмах; авторы поддерживают оптимизацию техники, нейромышечный контроль и постепенное управление нагрузкой (поперечное, самоотчёт).':
    'Less experienced wrestlers more often reported fractures, experienced ones soft-tissue injuries; the authors support technique optimisation, neuromuscular control and gradual load management (cross-sectional, self-report).',
  'PMID 42741895 — Melkonyan 2026, Injury patterns and technique-specific determinants in competitive arm wrestling (J Sports Med Phys Fitness 2026; онлайн-опрос, n=46, самоотчёт, exploratory)':
    'PMID 42741895 — Melkonyan 2026, Injury patterns and technique-specific determinants in competitive arm wrestling (J Sports Med Phys Fitness 2026; online survey, n=46, self-report, exploratory)',
  'Перелом плеча: видео-анализ оси и корпуса': 'Humerus fracture: video analysis of axis and torso',
  'Ретроспективный видео-анализ 74 переломов диафиза плеча при армрестлинге против 74 соперников без травмы (n=148; оценка двух ортопедов; PMID 42204597, BMC Sports Sci Med Rehabil 2026): 62.2% (46/74) переломов — в защитной зоне, 37.8% (28/74) — в атакующей.':
    'Retrospective video analysis of 74 humeral shaft fractures in armwrestling versus 74 uninjured opponents (n=148; assessed by two orthopedists; PMID 42204597, BMC Sports Sci Med Rehabil 2026): 62.2% (46/74) of fractures were in the defensive zone, 37.8% (28/74) in the attacking zone.',
  'Перелом был связан с поворотом корпуса в сторону атаки (p<0.001); у 81.1% случаев — нарушение оси кисть–локоть–плечо и заднее положение кисти относительно плеча (p<0.001); угловая зона травмы p=0.032.':
    'Fracture was associated with torso rotation toward the attack side (p<0.001); in 81.1% of cases there was wrist–elbow–shoulder axis disruption and the hand positioned behind the shoulder (p<0.001); injury angle zone p=0.032.',
  'Видео-анализ 74 переломов — наблюдательное исследование (не РКИ, причинность не доказана); практика: держи кисть–локоть–плечо в одной оси, не разворачивай корпус в сторону атаки и помни, что переломы чаще в защитной позиции.':
    "Video analysis of 74 fractures is an observational study (not an RCT, causation not proven); practice: keep wrist–elbow–shoulder in one axis, don't rotate the torso toward the attack side and remember that fractures occur more often in the defensive position.",
  'PMID 42204597 — Öğümsöğütlü 2026, Trunk rotation and hand-elbow-shoulder axis disruption increase the risk of humeral shaft fractures during arm wrestling: a video analysis study (BMC Sports Sci Med Rehabil 2026; ретроспективный видео-анализ, 74 перелома vs 74 контроля)':
    'PMID 42204597 — Öğümsöğütlü 2026, Trunk rotation and hand-elbow-shoulder axis disruption increase the risk of humeral shaft fractures during arm wrestling: a video analysis study (BMC Sports Sci Med Rehabil 2026; retrospective video analysis, 74 fractures vs 74 controls)',
  'Подростки: carrying angle и ИМТ (case-control)': 'Adolescents: carrying angle and BMI (case-control)',
  'Многоцентровое case-control (6 больниц, 2010–2024; PMID 43114372, J Orthop Surg Res 2026): 19 подростков с переломом медиального надмыщелка при армрестлинге против 19 сверстников (по возрасту/полу) с supracondylar-переломом плеча.':
    'Multicentre case-control (6 hospitals, 2010–2024; PMID 43114372, J Orthop Surg Res 2026): 19 adolescents with a medial epicondyle fracture in armwrestling versus 19 peers (age/sex-matched) with a supracondylar humerus fracture.',
  'У случаев больше carrying angle (18.78° ± 2.91° против 14.28° ± 2.55°; Cohen d=1.64) и выше ИМТ (21.01 ± 2.33 против 17.10 ± 2.42 кг/м²); скорректированные OR: carrying angle 1.593 (95% CI 1.060–2.393), ИМТ 1.858 (95% CI 1.081–3.196); возраст, рост и скелетная зрелость не различались.':
    'Cases had a larger carrying angle (18.78° ± 2.91° vs 14.28° ± 2.55°; Cohen d=1.64) and higher BMI (21.01 ± 2.33 vs 17.10 ± 2.42 kg/m²); adjusted OR: carrying angle 1.593 (95% CI 1.060–2.393), BMI 1.858 (95% CI 1.081–3.196); age, height and skeletal maturity did not differ.',
  'Case-control 19 случаев (всего n=38, наблюдательное исследование — не причинность и не порог скрининга): у подростков с большим carrying angle/ИМТ — щадящий старт, без отказов и максимумов в проигрышной позиции; при боли — медицинская оценка.':
    'Case-control of 19 cases (total n=38, observational study — not causation and not a screening threshold): for adolescents with a larger carrying angle/BMI — a gentle start, no failure or maxes in a losing position; with pain — medical evaluation.',
  'PMID 43114372 — Park 2026, carrying angle и BMI при переломах медиального надмыщелка у подростков (J Orthop Surg Res 2026; case-control 19 vs 19, наблюдательное)':
    'PMID 43114372 — Park 2026, carrying angle and BMI in medial epicondyle fractures in adolescents (J Orthop Surg Res 2026; case-control 19 vs 19, observational)',
  'Готовность: green / yellow / red': 'Readiness: green / yellow / red',
  'Готовность — по assessArmReadiness (arm-readiness.engine.ts): green → proceed, yellow → modify (удержать/снизить), red → hold (остановить нагрузку и проверить симптомы).':
    'Readiness — via assessArmReadiness (arm-readiness.engine.ts): green → proceed, yellow → modify (hold/reduce), red → hold (stop loading and check symptoms).',
  'Если сигналов нет, readiness = unknown: решение не считается «зелёным» (arm-readiness.engine.ts).':
    'With no signals, readiness = unknown: the decision is not considered “green” (arm-readiness.engine.ts).',
  'практика ARM-методики (arm-readiness.engine.ts)': 'ARM methodology practice (arm-readiness.engine.ts)',
  'Сон и HRV': 'Sleep and HRV',
  'Сон и HRV — входы готовности; при плохом сне или низком HRV сначала восстановление, потом прогрессия (arm-readiness.engine.ts).':
    'Sleep and HRV are readiness inputs; with poor sleep or low HRV, recovery first, then progression (arm-readiness.engine.ts).',
  'Пороги сна/HRV/стресса уже заданы в ARM_READINESS_THRESHOLDS (arm-readiness.engine.ts) — не подменяй их новыми числами.':
    "Sleep/HRV/stress thresholds are already set in ARM_READINESS_THRESHOLDS (arm-readiness.engine.ts) — don't replace them with new numbers.",
  'практика ARM-методики (arm-readiness.engine.ts: ARM_READINESS_THRESHOLDS)':
    'ARM methodology practice (arm-readiness.engine.ts: ARM_READINESS_THRESHOLDS)',
  'ACWR и боль': 'ACWR and pain',
  'Высокий ACWR — сигнал разгрузить стол и объём (arm-acwr.engine.ts, arm-adaptive-taper.engine.ts); пороги — armAcwrZoneFor.':
    'High ACWR is a signal to unload the table and volume (arm-acwr.engine.ts, arm-adaptive-taper.engine.ts); thresholds — armAcwrZoneFor.',
  'Боль отслеживай 24/48 ч: до / во время / на следующее утро (arm-pain-monitor.engine.ts); при вердикте stop — стоп-нагрузка, к врачу.':
    'Track pain over 24/48 h: before / during / next morning (arm-pain-monitor.engine.ts); if the verdict is stop — stop loading, see a doctor.',
  'практика ARM-методики (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-pain-monitor.engine.ts)':
    'ARM methodology practice (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-pain-monitor.engine.ts)',
  'Возврат к нагрузке после паузы': 'Return to load after a break',
  'После паузы/травмы — фазы resolveArmReturnToLoad (arm-return-to-load.engine.ts): hold → isometric → low_load → build → return → load.':
    'After a break/injury — resolveArmReturnToLoad phases (arm-return-to-load.engine.ts): hold → isometric → low_load → build → return → load.',
  'Без подтверждения врача — только контролируемый возврат (clinicianCleared=false ограничивает фазу); это не назначенный срок.':
    "Without a doctor's clearance — only controlled return (clinicianCleared=false limits the phase); this is not a prescribed timeline.",
  'практика ARM-методики (arm-return-to-load.engine.ts)': 'ARM methodology practice (arm-return-to-load.engine.ts)',
  'Взвешивание: окно 24–30 ч': 'Weigh-in: 24–30 h window',
  'Взвешивание — в окне 24–30 часов до старта: не раньше чем за 30 и не позже чем за 24 часа (WAF 2026, разд. 1.4.2).':
    'Weigh-in — within 24–30 hours before the start: not earlier than 30 and not later than 24 hours (WAF 2026, sec. 1.4.2).',
  'Окно и место взвешивания уточняй у организаторов турнира: регламент события может уточнять правила WAF.':
    'Confirm the weigh-in window and location with the tournament organisers: the event regulations may refine the WAF rules.',
  'WAF 2026 Rules, разд. 1.4.2 (взвешивание); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4.2 (weigh-in); verify with the organisers',
  'Весовая: строго в ноль': 'Weight class: strictly to zero',
  'WAF 2026 (разд. 1.4): без скидки на одежду; вес должен регистрироваться в ноль (например, 70 кг → 70.0 кг) — границу весовой нельзя превышать.':
    'WAF 2026 (sec. 1.4): no allowance for clothing; weight must be recorded to zero (e.g. 70 kg → 70.0 kg) — the weight-class limit must not be exceeded.',
  'Если не укладываешься в категорию — по WAF 2026 (1.4.6) можно перейти на одну весовую выше; решай до взвешивания и сверь с организаторами.':
    "If you can't make the class — under WAF 2026 (1.4.6) you may move up one weight class; decide before the weigh-in and confirm with the organisers.",
  'WAF 2026 Rules, разд. 1.4 (взвешивание в ноль, без скидки на одежду; 1.4.6 — одна весовая выше); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4 (weigh-in to zero, no allowance for clothing; 1.4.6 — one weight class up); verify with the organisers',
  'Честная пометка: контент — практика/обзор; не медицинская рекомендация.':
    'Honest note: the content is practice/review; not a medical recommendation.',
  'Дисциплина armlifting → приоритет имплементам и хвату (arm-rulebook.ts).':
    'Discipline armlifting → priority to implements and grip (arm-rulebook.ts).',
  'Дисциплина hybrid → включены имплементы армлифтинга и стол армрестлинга.':
    'Discipline hybrid → armlifting implements and the armwrestling table are included.',
  'Дисциплина armwrestling → общий набор ARM-подсказок.': 'Discipline armwrestling → the general set of ARM tips.',
  'Уровень beginner → сначала безопасность новичка: разминка/стол и старт.':
    'Level beginner → beginner safety first: warm-up/table and start.',
  'Уровень {0} → общий порядок подсказок.': 'Level {0} → the general order of tips.',
  'Недель в плане: {0} — делод-недели смотри по фазам ARM (arm-builder.engine.ts).':
    'Weeks in the plan: {0} — see deload weeks by ARM phases (arm-builder.engine.ts).',
  'Готовность {0} (arm-readiness: {1}) → сначала восстановление и делод.':
    'Readiness {0} (arm-readiness: {1}) → recovery and deload first.',
  'Готовность {0} (arm-readiness) → без приоритета восстановления/делода.':
    'Readiness {0} (arm-readiness) → no priority for recovery/deload.',
  'ACWR {0} — зона {1} (armAcwrZoneFor) → сначала разгрузка стола (table-acwr-deload).':
    'ACWR {0} — zone {1} (armAcwrZoneFor) → unload the table first (table-acwr-deload).',
  'ACWR {0} — зона {1} (armAcwrZoneFor) → без приоритета разгрузки стола.':
    'ACWR {0} — zone {1} (armAcwrZoneFor) → no priority for table unloading.',
  'ACWR {0} не удалось оценить{1} → без приоритета разгрузки стола.':
    'ACWR {0} could not be assessed{1} → no priority for table unloading.',
  'Фокус {0} → сначала подсказки: {1}.': 'Focus {0} → first tips: {1}.',
  'Фокус {0} не распознан → общий порядок подсказок.': 'Focus {0} not recognised → general order of tips.',
  'Вход не задан или некорректен — общий набор подсказок.': 'Input not set or invalid — the general set of tips.',
  'Распознаваемых полей входа нет — общий набор подсказок.': 'No recognisable input fields — the general set of tips.',
  'к мизинцу': 'toward pinky',
  'к середине': 'toward middle',
  'к большому': 'toward thumb',
  норма: 'normal',
  внимание: 'attention',
  критично: 'critical',
  новичок: 'beginner',
  средний: 'intermediate',
  продвинутый: 'advanced',
  соревновательный: 'competitive',
  элита: 'elite',
  умеренная: 'moderate',
  тяжёлая: 'heavy',
  стресс: 'stress',
  точно: 'exact',
  продлить: 'extend',
  ужать: 'shrink',
  пропустить: 'skip',
  классический: 'classic',
  'стол-делод': 'table-deload',
  'CoC-делод': 'CoC deload',
  'топролл-тейпер': 'toproll taper',
  нет: 'none',
  ок: 'ok',
  'есть предупреждения': 'warnings present',
  заблокирован: 'blocked',
  невалиден: 'invalid',
  СТОП: 'STOP',
  ВНИМАНИЕ: 'WARNING',
  ИНФО: 'INFO',
  'оценка плана': 'plan score',
  'обратная связь по сетам': 'set feedback',
  готовность: 'readiness',
  'болевой монитор': 'pain monitor',
  рекомендации: 'recommendations',
  левая: 'left',
  правая: 'right',
  'Экспорт арм-плана заблокирован: {0}': 'Arm plan export blocked: {0}',
  'WAF {0} · кат. {1} кг · зачётов {2} — {3}{4}': 'WAF {0} · class {1} kg · meets {2} — {3}{4}',
  'L/R: асимметрия {0}% (слабая {1} {2}/{3})': 'L/R: asymmetry {0}% (weak {1} {2}/{3})',
  'Сгонка: {0}': 'Weight cut: {0}',
  'Цикл: {0} ({1} нед, подгонка {2}, тейпер {3})': 'Cycle: {0} ({1} wks, adjustment {2}, taper {3})',
  'Медли: {0} — лучшие {1} = {2}': 'Medley: {0} — best {1} = {2}',
  'CoC: рабочая {0}{1}': 'CoC: working {0}{1}',
  'Режим: {0}': 'Mode: {0}',
  'Суперматч: {0} раундов, TUT {1}с': 'Supermatch: {0} rounds, TUT {1}s',
  'Спарринг {0}%: {1}': 'Sparring {0}%: {1}',
  'Помост {0}: {1} ({2}{3})': 'Platform {0}: {1} ({2}{3})',
  'Авторегуляция: объём ×{0}, RIR+{1}': 'Autoregulation: volume ×{0}, RIR+{1}',
  '<div class="pro"><h3>📋 PRO-сводка тренера</h3><div class="pro-rows">{0}</div></div>':
    '<div class="pro"><h3>📋 PRO coach summary</h3><div class="pro-rows">{0}</div></div>',
  накопление: 'accumulation',
  интенсификация: 'intensification',
  делод: 'deload',
  пик: 'peak',
  '<div class="gantt"><div style="display:flex;gap:3px">{0}</div><div class="legend"><span><i style="background:#22c55e"></i>накопление</span><span><i style="background:#f59e0b"></i>интенсификация</span><span><i style="background:#ef4444"></i>пик</span><span><i style="background:#60a5fa"></i>делод</span></div></div>':
    '<div class="gantt"><div style="display:flex;gap:3px">{0}</div><div class="legend"><span><i style="background:#22c55e"></i>accumulation</span><span><i style="background:#f59e0b"></i>intensification</span><span><i style="background:#ef4444"></i>peak</span><span><i style="background:#60a5fa"></i>deload</span></div></div>',
  '· свой вес': '· bodyweight',
  '· резина': '· band',
  '· изометрия': '· isometrics',
  '· инструмент': '· implement',
  '· внешняя нагрузка': '· external load',
  '≈{0} кг{1}': '≈{0} kg{1}',
  '· вес не задан': '· weight not set',
  'РУ {0}° {1}': 'WA {0}° {1}',
  'холд {0}с': 'hold {0}s',
  '<div class="ex-why"><b>Что/зачем:</b> {0} — {1}</div><div class="ex-c">⚠ Ошибка: {2}</div>{3}{4}{5}{6}':
    '<div class="ex-why"><b>What/why:</b> {0} — {1}</div><div class="ex-c">⚠ Mistake: {2}</div>{3}{4}{5}{6}',
  '<section class="sess"><h4>День {0} — {1} <span class="chip">{2}</span> {3} <span class="wtot">{4} сетов</span></h4>{5}<table class="t"><thead><tr><th>Упражнение</th><th>Мышца</th><th>Сеты×Повт</th><th>РУ</th><th>Темп</th></tr></thead><tbody>{6}</tbody></table></section>':
    '<section class="sess"><h4>Day {0} — {1} <span class="chip">{2}</span> {3} <span class="wtot">{4} sets</span></h4>{5}<table class="t"><thead><tr><th>Exercise</th><th>Muscle</th><th>Sets×Reps</th><th>WA</th><th>Tempo</th></tr></thead><tbody>{6}</tbody></table></section>',
  '· 🏁 старт {0}{1} (тейпер-окно)': '· 🏁 start {0}{1} (taper window)',
  '(делод)': '(deload)',
  '(тейпер)': '(taper)',
  '<section class="week"><h3><span class="ph" style="background:{0}">{1}</span> Неделя {2}{3}{4}{5} <span class="wtot">{6} сетов · {7} сесс.</span></h3>{8}{9}</section>':
    '<section class="week"><h3><span class="ph" style="background:{0}">{1}</span> Week {2}{3}{4}{5} <span class="wtot">{6} sets · {7} sess.</span></h3>{8}{9}</section>',
  '{0} · {1} нед · {2}': '{0} · {1} wks · {2}',
  '<div><b>Баланс:</b> {0}</div>': '<div><b>Balance:</b> {0}</div>',
  'Фаза: {0}': 'Phase: {0}',
  'Старт: {0}': 'Contest: {0}',
  'Векторы: {0}': 'Vectors: {0}',
  'Сила стола: {0}': 'Table strength: {0}',
  'Фолы: {0}': 'Fouls: {0}',
  '<div class="rows"><b>🥋 Движение схватки:</b> {0}</div>': '<div class="rows"><b>🥋 Bout movement:</b> {0}</div>',
  '<div class="rows"><b>🏋️ Движение армлифтинга:</b> {0}</div>':
    '<div class="rows"><b>🏋️ Armlifting movement:</b> {0}</div>',
  '<div class="card"><h3>🔬 Диагностика — сустав/сухожилие (механизм)</h3><div class="rows">{0}{1}{2}{3}{4}<div>Асимметрия {5}% · Bench {6}</div><div>{7} {8}</div></div><div class="meta">WR Rolling Thunder {9} · весовые WAF · каталог ARM · потолок сухожилий 1.2× против мышц 1.7×</div>{10}</div>':
    '<div class="card"><h3>🔬 Diagnostics — joint/tendon (mechanism)</h3><div class="rows">{0}{1}{2}{3}{4}<div>Asymmetry {5}% · Bench {6}</div><div>{7} {8}</div></div><div class="meta">WR Rolling Thunder {9} · WAF weight classes · ARM catalogue · tendon ceiling 1.2× vs muscles 1.7×</div>{10}</div>',
  '<span>🎯 12 точек: {0}/12 ({1}%)</span>': '<span>🎯 12 points: {0}/12 ({1}%)</span>',
  '<header class="head"><div style="display:flex;align-items:flex-start;gap:16px"><div style="flex:1"><h1>🤝 Арм-план — {0}</h1><div class="chips"><span>{1} нед</span><span>{2}</span><span>{3}</span><span>{4}</span>{5}<span>{6}</span></div><div class="rat">{7}</div></div><div class="qr"><div>План</div><div>{8}</div></div></div></header>':
    '<header class="head"><div style="display:flex;align-items:flex-start;gap:16px"><div style="flex:1"><h1>🤝 Arm plan — {0}</h1><div class="chips"><span>{1} wks</span><span>{2}</span><span>{3}</span><span>{4}</span>{5}<span>{6}</span></div><div class="rat">{7}</div></div><div class="qr"><div>Plan</div><div>{8}</div></div></div></header>',
  '<div class="card method"><h3>📚 Методика</h3><div class="rows">{0}</div></div>':
    '<div class="card method"><h3>📚 Methodology</h3><div class="rows">{0}</div></div>',
  '<div class="card method"><h3>🧠 Почему такой план</h3><div class="rows">{0}{1}</div><div class="meta">Объяснения — тренировочный контекст (практика/эвристика/источники), не медицинская рекомендация.</div></div>':
    '<div class="card method"><h3>🧠 Why this plan</h3><div class="rows">{0}{1}</div><div class="meta">Explanations are training context (practice/heuristic/sources), not a medical recommendation.</div></div>',
  '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Арм-план {0}</title><style>{1}</style></head><body>{2}{3}{4}{5}{6}{7}{8}<p class="foot">Профессиональный блок: РУ/РА/РН, потолок сухожилий 1.2× против мышц 1.7×, защита плечевой кости: боковая ≤3/упр первые 4 нед, >6/нед предупреждение, >9/нед блок, стол ≥50% — Кузнецов VIII, WR Rolling Thunder {9}, каталог ARM. Печать: откройте диалог печати и выберите «Сохранить как PDF».</p><script>window.onload=()=>window.print()</script></body></html>':
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Arm plan {0}</title><style>{1}</style></head><body>{2}{3}{4}{5}{6}{7}{8}<p class="foot">Professional block: WA/RA/WD, tendon ceiling 1.2× vs muscles 1.7×, humerus protection: side ≤3/ex first 4 wks, >6/wk warning, >9/wk block, table ≥50% — Kuznetsov VIII, WR Rolling Thunder {9}, ARM catalogue. Print: open the print dialog and choose “Save as PDF”.</p><script>window.onload=()=>window.print()</script></body></html>',
  '· 🏁 старт {0}': '· 🏁 start {0}',
  'Арм Н{0} {1} {2}{3}{4}': 'Arm W{0} {1} {2}{3}{4}',
  'Заметка сессии: {0}': 'Session note: {0}',
  'Неделя: {0}': 'Week: {0}',
  'Н{0} · сессия {1} ·': 'W{0} · session {1} ·',
  'Заметка: {0}': 'Note: {0}',
  Неделя: 'Week',
  Блок: 'Block',
  Фаза: 'Phase',
  Старт: 'Contest',
  Делод: 'Deload',
  День: 'Day',
  Сессия: 'Session',
  Характер: 'Character',
  Стол: 'Table',
  Упражнение: 'Exercise',
  Мышца: 'Muscle',
  Сеты: 'Sets',
  ПовтMin: 'RepsMin',
  ПовтMax: 'RepsMax',
  ВесМин: 'WeightMin',
  ВесМакс: 'WeightMax',
  ОтдыхС: 'RestS',
  Темп: 'Tempo',
  ХолдС: 'HoldS',
  Разминка: 'Warm-up',
  Комментарий: 'Comment',
  да: 'yes',
  'Отчёт сформирован ARM-планировщиком (локально). Оценки SFR/Tier и качества — практика/эвристика репозитория, не медицинская норма; при боли/травме — к врачу. WAF-правила — сверяйте с организаторами.':
    'Report generated by the ARM planner (locally). SFR/Tier and quality scores are repository practice/heuristic, not a medical standard; with pain/injury — see a doctor. Verify WAF rules with the organisers.',
  'на курсе': 'on cycle',
  отлично: 'excellent',
  хорошо: 'good',
  удовлетворительно: 'fair',
  слабо: 'weak',
  Тест: 'Test',
  '# ARM-план: {0}': '# ARM plan: {0}',
  'План не передан/не собран — нет недель для отчёта.': 'Plan not passed/not built — no weeks to report.',
  '**Дисциплина:** {0}': '**Discipline:** {0}',
  '**Уровень:** {0}': '**Level:** {0}',
  '**Недель:** {0}': '**Weeks:** {0}',
  '**Атлет:** {0}': '**Athlete:** {0}',
  '**Дата:** {0}': '**Date:** {0}',
  '## Сводка': '## Summary',
  '- Паттерн: {0}': '- Pattern: {0}',
  '- Недель: {0} · сессий всего: {1} · сессий/нед: {2} (первая неделя: {3})':
    '- Weeks: {0} · sessions total: {1} · sessions/wk: {2} (first week: {3})',
  '- Упражнений: {0} · сетов всего: {1}': '- Exercises: {0} · sets total: {1}',
  '- Рационал:': '- Rationale:',
  '- … ещё {0} строк': '- … {0} more lines',
  '- Рационал: — (нет данных)': '- Rationale: — (no data)',
  '## Качество и безопасность': '## Quality and safety',
  '- Оценка: **{0}/100** — {1}': '- Score: **{0}/100** — {1}',
  '- Показаны {0} из {1} слабейших подшкал.': '- Showing {0} of {1} weakest subscales.',
  '**Недели (сеты/флаги):**': '**Weeks (sets/flags):**',
  '- Н{0} · {1} сетов · {2}': '- W{0} · {1} sets · {2}',
  '_Оценка — эвристика репозитория, не медицинская норма._':
    '_Score is a repository heuristic, not a medical standard._',
  '- Оценка: нет данных (scoreArmPlan недоступен).': '- Score: no data (scoreArmPlan unavailable).',
  '**Валидация:**': '**Validation:**',
  '- Нет данных валидации.': '- No validation data.',
  '- Статус: {0} · ошибки: {1} · блокировки: {2} · предупреждения: {3}':
    '- Status: {0} · errors: {1} · blocks: {2} · warnings: {3}',
  '- ошибка: {0}': '- error: {0}',
  '- … ещё {0} ошибок': '- … {0} more errors',
  '- блокировка: {0}': '- block: {0}',
  '- … ещё {0} блокировок': '- … {0} more blocks',
  '- предупреждение: {0}': '- warning: {0}',
  '- … ещё {0} предупреждений': '- … {0} more warnings',
  '**Экспорт заблокирован:**': '**Export blocked:**',
  '- … ещё {0}': '- … {0} more',
  '## Аудит покрытия': '## Coverage audit',
  'Нет данных аудита — план не передан или аудит недоступен.': 'No audit data — plan not passed or audit unavailable.',
  '- Покрытие: {0}/{1} ({2}%)': '- Coverage: {0}/{1} ({2}%)',
  '- Не покрыты: {0}': '- Not covered: {0}',
  '- Дубли в неделе 1: {0}': '- Duplicates in week 1: {0}',
  '## Недели': '## Weeks',
  тейпер: 'taper',
  'старт {0}{1}': 'start {0}{1}',
  'блок: {0}': 'block: {0}',
  'стол: {0}': 'table: {0}',
  '### Неделя {0}{1}': '### Week {0}{1}',
  '_Заметка: {0}_': '_Note: {0}_',
  '- нет сессий': '- no sessions',
  'День {0}': 'Day {0}',
  '- {0}: — (упражнений нет)': '- {0}: — (no exercises)',
  '· ~{0} кг': '· ~{0} kg',
  '· Класс {0} · SFR {1}/5': '· Class {0} · SFR {1}/5',
  '## Что делать дальше': '## What to do next',
  '- … ещё {0} рекомендаций (движок рекомендаций ARM).': '- … {0} more recommendations (ARM recommendations engine).',
  'Нет данных рекомендаций — движок рекомендаций ARM не вернул пунктов.':
    'No recommendation data — the ARM recommendations engine returned no items.',
  '## Объяснения и источники': '## Explanations and sources',
  'Источники: {0}': 'Sources: {0}',
  '### Почему упражнения здесь': '### Why these exercises are here',
  '> Объяснения — тренировочный контекст (практика/эвристика/источники), не медицинская рекомендация.':
    '> Explanations are training context (practice/heuristic/sources), not a medical recommendation.',
  'Арм 2×/нед — Стол + Поддержка': 'Arm 2×/wk — Table + Support',
  тренировка: 'training',
  тяж: 'heavy',
  отдых: 'rest',
  памп: 'pump',
  'Новичок: стол тяж 1× + поддержка 1×. Tendon-адаптация, 3 мес без 100% спарринга.':
    'Beginner: heavy table 1× + support 1×. Tendon adaptation, 3 months without 100% sparring.',
  'Арм 3×/нед — Фулл-арм': 'Arm 3×/wk — Full arm',
  'Стол + хват + поддержка. 48ч между тяжёлыми.': 'Table + grip + support. 48 h between heavy sessions.',
  'Арм 4×/нед — Стол/Хват/Техника/Поддержка': 'Arm 4×/wk — Table/Grip/Technique/Support',
  'Классика StrengthLog: 2 стола (тяж+техника) + хват + поддержка. 1–2 дня отдых.':
    'StrengthLog classic: 2 table sessions (heavy+technique) + grip + support. 1–2 rest days.',
  'Арм 5×/нед — PRO специализация': 'Arm 5×/wk — PRO specialisation',
  'PRO: стол тяж + молот + хват тяж + стол техника + поддержка. Для advanced с хорошей рекавери.':
    'PRO: heavy table + hammer + heavy grip + technique table + support. For advanced with good recovery.',
  'Rolling 3/1 (4 дня)': 'Rolling 3/1 (4 days)',
  '3/1 rolling: стол/хват/поддержка/отдых. Не привязан к неделе, как bb rolling.':
    '3/1 rolling: table/grip/support/rest. Not tied to the week, like bb rolling.',
  'Хват 3× — Поддержка/Щипок/Дробление': 'Grip 3× — Support/Pinch/Crush',
  'Армлифтинг: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + дробление (CoC).':
    'Armlifting: support (Rolling Thunder/Axle) + pinch (Saxon/Hub) + crush (CoC).',
  'Хват 4× — Микс': 'Grip 4× — Mix',
  'Армлифтинг 4×: поддержка 2× + щипок + дробление. Для соревнований.':
    'Armlifting 4×: support 2× + pinch + crush. For competition.',
  'Гибрид 4× — Арм + Поддержка + Ноги': 'Hybrid 4× — Arm + Support + Legs',
  'Гибрид: стол + хват + поддержка + ноги/кор (якорь).': 'Hybrid: table + grip + support + legs/core (anchor).',
  'Арм 6×/нед — PRO стол + хват': 'Arm 6×/wk — PRO table + grip',
  'PRO 6×/нед: 2 стола тяж (TableHeavy/TablePronation) + техника стола (TableTech) + 2 хвата (GripHeavy/SupportGrip) + поддержка. Только advanced/enhanced с хорошей рекавери — практика, не медицинская норма.':
    'PRO 6×/wk: 2 heavy table sessions (TableHeavy/TablePronation) + table technique (TableTech) + 2 grip sessions (GripHeavy/SupportGrip) + support. Only advanced/enhanced with good recovery — practice, not a medical standard.',
  'Арм 2×/нед — Поддержание': 'Arm 2×/wk — Maintenance',
  'Поддержание 2×/нед: 1 стол тяж + 1 поддержка при нехватке времени. Объём ниже развивающего — практика поддержания, не медицинская норма.':
    'Maintenance 2×/wk: 1 heavy table + 1 support when time is short. Volume below developmental — maintenance practice, not a medical standard.',
  'Арм 1×/нед — Дорожный/высокая загрузка': 'Arm 1×/wk — Travel/high load',
  '1×/нед: фулл-арм на командировку или высокую загрузку по жизни. Поддержание, не развитие; при возможности вернитесь к 2–3 дням.':
    '1×/wk: full arm for a business trip or high life load. Maintenance, not development; when possible, return to 2–3 days.',
  'Арм 3×/нед — Дом/минимум оборудования': 'Arm 3×/wk — Home/minimum equipment',
  '3×/нед дома с минимумом оборудования (резинки/эспандер): база армрестлинга + поддержка + молот. Стол не требуется — практика, не медицинская норма.':
    '3×/wk at home with minimal equipment (bands/expander): armwrestling base + support + hammer. No table needed — practice, not a medical standard.',
  'Арм 4×/нед — Женский базовый (стол/хват/поддержка/техника)':
    "Arm 4×/wk — Women's base (table/grip/support/technique)",
  'Женский базовый 4×/нед: стол тяж + хват + поддержка + стол-техника. Объём и интенсивность — индивидуально по восстановлению; практика, не медицинская рекомендация.':
    "Women's base 4×/wk: heavy table + grip + support + table technique. Volume and intensity — individual by recovery; practice, not a medical recommendation.",
  'Арм 3×/нед — 40+ (2 тяжёлых максимум)': 'Arm 3×/wk — 40+ (2 heavy sessions max)',
  '40+: не больше 2 тяжёлых сессий (стол + хват) и поддержка, больше дней восстановления. Не медицинская рекомендация — при ограничениях согласуйте нагрузку с врачом.':
    '40+: no more than 2 heavy sessions (table + grip) and support, more recovery days. Not a medical recommendation — with limitations, agree the load with your doctor.',
  'Арм 4×/нед — Press-акцент (боковое/жим)': 'Arm 4×/wk — Press focus (side/press)',
  'Press-акцент 4×/нед: боковое давление/жим (SidePress + Support) + стол тяж + база армрестлинга. Трицепс работает в press-связке, отдельной мышцы в модели нет — практика, не медицинская норма.':
    'Press focus 4×/wk: side pressure/press (SidePress + Support) + heavy table + armwrestling base. The triceps works in the press chain, there is no separate muscle in the model — practice, not a medical standard.',
  'Арм 4×/нед — Toproll/rising/пронация': 'Arm 4×/wk — Toproll/rising/pronation',
  'Toproll-акцент 4×/нед: пронация/стол (TablePronation), хват (GripHeavy), база с rising (ArmWrestlingBase) и поддержка. Под выбранную технику toproll; практика, не медицинская норма.':
    'Toproll focus 4×/wk: pronation/table (TablePronation), grip (GripHeavy), base with rising (ArmWrestlingBase) and support. For the chosen toproll technique; practice, not a medical standard.',
  'Арм 4×/нед — Hook/cup/тяга на себя': 'Arm 4×/wk — Hook/cup/back pull',
  'Hook-акцент 4×/нед: cup/кисть (TableCup), тяга на себя (BackPress), супинация (TableSupination) и молот. Под выбранную технику hook; практика, не медицинская норма.':
    'Hook focus 4×/wk: cup/wrist (TableCup), pull toward yourself (BackPress), supination (TableSupination) and hammer. For the chosen hook technique; practice, not a medical standard.',
  'Арм 3×/нед — Армлифтинг': 'Arm 3×/wk — Armlifting',
  'Армлифтинг 3×/нед: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + общая база хвата. Практика, не медицинская норма.':
    'Armlifting 3×/wk: support (Rolling Thunder/Axle) + pinch (Saxon/Hub) + general grip base. Practice, not a medical standard.',
  'Арм 4×/нед — Армлифтинг + стол (гибрид)': 'Arm 4×/wk — Armlifting + table (hybrid)',
  'Гибрид 4×/нед: армлифтинг (поддержка + щипок) + стол тяж + гибридная сессия (стол/хват/боковое). Совмещение армлифтинга и армрестлинга; практика, не медицинская норма.':
    'Hybrid 4×/wk: armlifting (support + pinch) + heavy table + hybrid session (table/grip/side). Combining armlifting and armwrestling; practice, not a medical standard.',
  'Арм 3×/нед — Пик/контест-цикл': 'Arm 3×/wk — Peak/contest cycle',
  'Пик/контест-цикл 3×/нед: стол тяж + техника стола + лёгкая поддержка, меньше объёма. Для advanced/enhanced в подводке; практика, не медицинская гарантия результата.':
    'Peak/contest cycle 3×/wk: heavy table + table technique + light support, less volume. For advanced/enhanced in the taper; practice, not a medical guarantee of results.',
  '[arm-split-patterns] Инвариант нарушен:': '[arm-split-patterns] Invariant violated:',
  'Методика проекта: специальная структура собрана из фаз ARM-планировщика и упражнений каталога; не медицинская норма и не клиническое исследование.':
    'Project methodology: the special structure is built from ARM planner phases and catalogue exercises; not a medical standard and not a clinical study.',
  'Практика армрестлинга/армлифтинга: тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.':
    'Armwrestling/armlifting practice: training schemes on ARM catalogue exercises; not a medical standard and not a clinical study.',
  'Стол — база (женский)': "Table — base (women's)",
  'Cup, супинация/пронация и тяга в умеренном объёме': 'Cup, supination/pronation and pulling in moderate volume',
  'Стол — техника (женский)': "Table — technique (women's)",
  'Cup, ротации, rising, radial и containment': 'Cup, rotations, rising, radial and containment',
  'Поддержка (женский)': "Support (women's)",
  'Задняя цепь, плечо, бицепс, кор и большой палец': 'Posterior chain, shoulder, biceps, core and thumb',
  'Хват и предплечье (женский)': "Grip and forearm (women's)",
  'Fat Gripz, блины и предплечье без максимумов': 'Fat Gripz, plates and forearm without maxes',
  'Стол — 40+, умеренно': 'Table — 40+, moderate',
  'Cup, супинация/пронация и тяга без максимумов': 'Cup, supination/pronation and pulling without maxes',
  'Стол — техника 40+': 'Table — technique 40+',
  'Технические повторы и containment без тяжёлых весов': 'Technical reps and containment without heavy weights',
  'Поддержка 40+': 'Support 40+',
  'Задняя цепь, плечо, бицепс, кор и палец': 'Posterior chain, shoulder, biceps, core and finger',
  'Возврат — изометрия и контроль': 'Return — isometrics and control',
  'Мягкие изометрические холды и плечо без внешней нагрузки':
    'Gentle isometric holds and shoulder without external load',
  'Возврат — резинки и лёгкие гантели': 'Return — bands and light dumbbells',
  'Cup, пронация/супинация и containment в щадящем режиме':
    'Cup, pronation/supination and containment in a gentle mode',
  'Возврат — восстановительная': 'Return — recovery',
  'Разгибатели, ротаторы плеча, палец и back pressure': 'Extensors, shoulder rotators, finger and back pressure',
  'Дом — фулл-арм': 'Home — full arm',
  'Cup, пронация/супинация, rising и молот с гантелями и резинками':
    'Cup, pronation/supination, rising and hammer with dumbbells and bands',
  'Дом — тяга и кисть': 'Home — pull and wrist',
  'Back pressure резинкой, cup, молот, radial и палец': 'Back pressure with a band, cup, hammer, radial and finger',
  'Дом — поддержка': 'Home — support',
  'Тяга, бицепс, плечо, разгибатели и containment': 'Pull, biceps, shoulder, extensors and containment',
  'Поездка — фулл-арм на резинках': 'Travel — full arm with bands',
  'Пронация, супинация, rising, containment и плечо': 'Pronation, supination, rising, containment and shoulder',
  'Поездка — поддержка и восстановление': 'Travel — support and recovery',
  'Разгибатели, ротаторы плеча, палец и back pressure резинкой':
    'Extensors, shoulder rotators, finger and back pressure with a band',
  'Женский базовый блок (4 нед)': "Women's base block (4 wks)",
  'Женский — база армрестлинга': "Women's — armwrestling base",
  женский: "women's",
  сила: 'strength',
  армрестлинг: 'armwrestling',
  '4 недели': '4 weeks',
  'Мягкий вход: стол, техника и поддержка с акцентом на контроль и восстановление':
    'Gentle entry: table, technique and support with emphasis on control and recovery',
  'Женский силовой блок (8 нед)': "Women's strength block (8 wks)",
  'Женский — сила и объём': "Women's — strength and volume",
  '8 недель': '8 weeks',
  'Стол, техника, поддержка и хват: 4 дня без максимумов и с контролем RIR':
    'Table, technique, support and grip: 4 days without maxes and with RIR control',
  'Masters 40+: умеренный блок (6 нед)': 'Masters 40+: moderate block (6 wks)',
  '40+ — 2 тяжёлых максимум': '40+ — 2 heavy sessions max',
  поддержание: 'maintenance',
  '6 недель': '6 weeks',
  'Больше восстановления: 2–3 подхода, RIR 3, без максимальных усилий':
    'More recovery: 2–3 sets, RIR 3, no maximal efforts',
  'Возврат к нагрузке: щадящий вход (6 нед)': 'Return to load: gentle entry (6 wks)',
  'Return-to-load — низкий объём': 'Return-to-load — low volume',
  возврат: 'return',
  'Изометрия, резинки и лёгкие гантели: RIR 4, низкий объём, без максимальных усилий; при боли — стоп и к специалисту':
    'Isometrics, bands and light dumbbells: RIR 4, low volume, no maximal efforts; with pain — stop and see a specialist',
  'Дом/минимум: только гантели и резинки (6 нед)': 'Home/minimum: dumbbells and bands only (6 wks)',
  'Домашний минимум': 'Home minimum',
  дом: 'home',
  минимум: 'minimum',
  масса: 'mass',
  '6 недель дома: cup, ротации, тяга, молот и поддержка без зала и спецснарядов':
    '6 weeks at home: cup, rotations, pull, hammer and support without a gym or special equipment',
  'Поездка/отель: резинки и поддержание формы (4 нед, 2 дн)': 'Travel/hotel: bands and maintaining shape (4 wks, 2 d)',
  'Travel — 2 дня в неделю': 'Travel — 2 days per week',
  поездка: 'travel',
  отель: 'hotel',
  '2 дня': '2 days',
  'Только резинки: 2 сессии в неделю поддерживают векторы стола в командировке':
    'Bands only: 2 sessions per week maintain the table vectors on a business trip',
  '(левая)': '(left)',
  '(правая)': '(right)',
  'нет данных': 'no data',
  'предложено расширить': 'proposed extend',
  'предложено сузить': 'proposed shrink',
  'строго пропустить': 'strict skip',
  техника: 'technique',
  стол: 'table',
  хват: 'grip',
  низкий: 'low',
  осторожный: 'caution',
  высокий: 'high',
  'скорость нарастания усилия': 'rate of force development',
  'скоростные синглы': 'speed singles',
  синглы: 'singles',
  эспандеры: 'expanders',
  негативы: 'negatives',
  разминка: 'warm-up',
  рабочий: 'working',
  испытание: 'test',
  'пинч/толстый гриф': 'pinch/thick bar',
  'делод/пик': 'deload/peak',
  скорость: 'speed',
  пережим: 'overcrush',
  'удержание в слабом угле': 'hold in the weak angle',
  макс: 'max',
  'Симуляция старта (помоста):': 'Start simulation (platform):',
  'Симуляция старта (стола):': 'Start simulation (table):',
  'Симуляция старта пропущена:': 'Start simulation skipped:',
  'Симуляция старта:': 'Start simulation:',
  'Симуляция старта (': 'Start simulation (',
  'симуляция помоста:': 'platform simulation:',
  'симуляция стола:': 'table simulation:',
  'Симуляция старта': 'Start simulation',
  опенер: 'opener',
  'делоде/пике': 'deload/peak',
  делоде: 'deload',
  силовая: 'strength',
  техн: 'tech',
  'Сгонка: дата старта не задана — фаза не рассчитана.': 'Weight cut: contest date not set — phase not calculated.',
  'Сгонка: дата старта некорректна — фаза не рассчитана.':
    'Weight cut: contest date is invalid — phase not calculated.',
  'Сгонка: дата старта уже прошла или сегодня — фаза и весогонка не рассчитаны.':
    'Weight cut: contest date has passed or is today — phase and weight cut not calculated.',
  'До старта {0} нед ({1}) · {2}': 'Before the contest {0} wks ({1}) · {2}',
  'WAF {0} · кат. {1} кг · зачётов: {2} ({3}) · {4}': 'WAF {0} · class {1} kg · meets: {2} ({3}) · {4}',
  'WAF: перевес {0} кг — см. весогонку.': 'WAF: over by {0} kg — see the weight cut.',
  'WAF: запас всего {0} кг до {1} — контроль веса.': 'WAF: only {0} kg margin to {1} — weight control.',
  'L/R: {0} (слабая {1} {2} / сильная {3})': 'L/R: {0} (weak {1} {2} / strong {3})',
  'Асимметрия {0}% — добивка слабой руки.': 'Asymmetry {0}% — extra work on the weak arm.',
  'Бенчи → веса: {0}': 'Benchmarks → weights: {0}',
  Боковое: 'Side',
  'Тяжёлая пронация': 'Heavy pronation',
  пульсы: 'pulses',
  'Дневник: {0}': 'Diary: {0}',
  'Авторегуляция: объём ×{0}, RIR+{1}.': 'Autoregulation: volume ×{0}, RIR+{1}.',
  'CNS: {0} тяжёлых за 7 дней — план ×{1}.': 'CNS: {0} heavy sessions in 7 days — plan ×{1}.',
  'Суперматч: {0} раундов, TUT {1}с — {2}': 'Supermatch: {0} rounds, TUT {1}s — {2}',
  'Ремень: {0} удержаний — {1}': 'Strap: {0} holds — {1}',
  'Спарринг {0}%: {1}×{2}с, партнёр {3}{4} кг — {5}': 'Sparring {0}%: {1}×{2}s, partner {3}{4} kg — {5}',
  'Спарринг: {0}': 'Sparring: {0}',
  'Спарринг 100%: в плане есть делод/тейпер/пик (нед {0}) — в эти недели 100% запрещён, только 70% (arm-sparring).':
    'Sparring 100%: the plan has a deload/taper/peak (wk {0}) — on those weeks 100% is forbidden, only 70% (arm-sparring).',
  'Весогонка заблокирована гейтом безопасности: {0}': 'Weight cut blocked by a safety gate: {0}',
  'Весогонка (осторожно): {0}': 'Weight cut (caution): {0}',
  'Близкий старт — держите side минимум, только техника+изометрия.':
    'Contest is close — keep side at minimum, technique+isometrics only.',
  'Видео: {0}, петля X {1}, тип {2}': 'Video: {0}, loop X {1}, type {2}',
  'Помост {0}: попытки {1} кг (90/96/102% цели).': 'Platform {0}: attempts {1} kg (90/96/102% of the target).',
  'Матчап: {0}': 'Matchup: {0}',
  'L/R сплит: {0}': 'L/R split: {0}',
  'Table-IQ рычаг: {0}': 'Table-IQ lever: {0}',
  'Календарь: {0}': 'Calendar: {0}',
  'Цикл: {0} ({1}) — {2}. {3}': 'Cycle: {0} ({1}) — {2}. {3}',
  'Цикл: {0}': 'Cycle: {0}',
  'CoC-неделя: {0} — {1}': 'CoC week: {0} — {1}',
  'Плоская пирамида:': 'Flat pyramid:',
  'Плоская пирамида: {0}. {1}': 'Flat pyramid: {0}. {1}',
  'Ось: риск {0} ({1}). {2}': 'Axis: risk {0} ({1}). {2}',
  'Ось: {0}': 'Axis: {0}',
  'Медли: {0} Ротация недели → {1}.': 'Medley: {0} Weekly rotation → {1}.',
  'Факт: {0} = {1}.': 'Fact: {0} = {1}.',
  'Медли-факт: лучшие {0} = {1} ({2}).': 'Medley fact: best {0} = {1} ({2}).',
  'FOR-отскок: {0} {1}': 'FOR rebound: {0} {1}',
  'Разминка ({0}, {1} мин): {2} Чеклист: {3}.': 'Warm-up ({0}, {1} min): {2} Checklist: {3}.',
  'Нет сгонки: вес в категории или нет цели.': 'No weight cut: weight is in the class or there is no target.',
  'Темп {0}%/нед выше цели {1}% — риск силы, добавить ккал.':
    'Rate {0}%/wk above target {1}% — strength risk, add kcal.',
  'Темп {0}%/нед ниже цели — не успеете, начать раньше.':
    "Rate {0}%/wk below target — you won't make it, start earlier.",
  'Сгонка {0} кг за {1} нед (−{2} кг/нед) — в плане.': 'Weight cut {0} kg in {1} wks (−{2} kg/wk) — in the plan.',
  'Приоритет C: встроен в подготовку, отдельного тейпера нет.':
    'Priority C: built into preparation, no separate taper.',
  'Тейпер {0} нед ({1}): объём ×0.65→×0.45, RIR+1/+2, side минимум, contest-sim в конце.':
    'Taper {0} wks ({1}): volume ×0.65→×0.45, RIR+1/+2, side minimum, contest-sim at the end.',
  'WAF Worlds 2026 (26.10–07.11.2026, Нью-Дели): взвешивание за 24–30ч без допуска, L/R — разные дни.':
    'WAF Worlds 2026 (26.10–07.11.2026, New Delhi): weigh-in 24–30 h before with no allowance, L/R on different days.',
  'East-vs-West: supermatch best-of-5/6, drain-план на поздние раунды.':
    'East-vs-West: supermatch best-of-5/6, drain plan for late rounds.',
  'Super Series: этапы по имплементам — лестница + попытки 90/96/102 на каждый.':
    'Super Series: implement stages — ladder + attempts 90/96/102 for each.',
  'Локальный старт: обкатка процедуры + Table-IQ журнал.': 'Local contest: procedure rehearsal + Table-IQ journal.',
  'T-{0} нед: фаза {1} ({2})': 'T-{0} wks: phase {1} ({2})',
  'Тейпер последние {0} нед.': 'Taper the last {0} wks.',
  'Без отдельного тейпера (C).': 'No separate taper (C).',
  'Вес: {0}': 'Weight: {0}',
  'Вес: в категории.': 'Weight: in the class.',
  'Безопасность весогонки: {0}': 'Weight-cut safety: {0}',
  'Финал: contest-sim неделя + чеклист (магнезия/ремень/60с на выход).':
    'Final: contest-sim week + checklist (chalk/strap/60 s to go out).',
  'До старта {0} нед ({1}, {2}) · {3} {4}': 'Before the contest {0} wks ({1}, {2}) · {3} {4}',
  'Сила к Worlds': 'Strength toward Worlds',
  'пронация/rising/hook-дриллы RPE8–9': 'pronation/rising/hook drills RPE8–9',
  'Тейпер Worlds': 'Worlds taper',
  'объём ×0.65→×0.45, side минимум': 'volume ×0.65→×0.45, side minimum',
  'Пик Worlds': 'Worlds peak',
  'contest-sim + взвешивание за 24–30ч': 'contest-sim + weigh-in 24–30 h before',
  'Лагерь supermatch': 'Supermatch camp',
  'TUT-матчап + drain на поздние раунды': 'TUT matchup + drain for late rounds',
  Тейпер: 'Taper',
  'техника + изометрия 10с': 'technique + 10 s isometrics',
  'Пик supermatch': 'Supermatch peak',
  'best-of-5/6, процедура Ready→Go': 'best-of-5/6, Ready→Go procedure',
  'Этап RT': 'RT stage',
  'support-объём RPE7 + лестница': 'support volume RPE7 + ladder',
  'Этап Axle': 'Axle stage',
  'трансфер RT→Axle ×1.35': 'transfer RT→Axle ×1.35',
  'Этап Pinch/Hub': 'Pinch/Hub stage',
  'щипок + большой палец, встроен': 'pinch + thumb, built in',
  Финал: 'Final',
  'тейпер 2 + пик, попытки 90/96/102': 'taper 2 + peak, attempts 90/96/102',
  База: 'Base',
  'техника RPE7, стол 3/2/1, сухожилия': 'technique RPE7, table 3/2/1, tendons',
  Армрестлинг: 'Armwrestling',
  Сбалансировано: 'Balanced',
  Сила: 'Strength',
  'Арм-план: {0} · {1} · {2} — {3} нед, сплит {4}': 'Arm plan: {0} · {1} · {2} — {3} wks, split {4}',
  '{0}: {1} нед': '{0}: {1} wks',
  'Хук: акцент супинация + брахиалис + cup + back pressure. Супинация ставьте первой.':
    'Hook: focus supination + brachialis + cup + back pressure. Put supination first.',
  'Топролл: пронация + rising + brachioradialis + back pressure. Rising — каждый стол-день.':
    'Toproll: pronation + rising + brachioradialis + back pressure. Rising every table day.',
  'Пресс: боковое + грудь/трицепс + плечо. Контроль кисти обязателен, не на блоке.':
    'Press: side + chest/triceps + shoulder. Wrist control is mandatory, not on the block.',
  'Сбалансировано: пронация/супинация, cup/rising, side/back — равномерно.':
    'Balanced: pronation/supination, cup/rising, side/back — evenly.',
  'Армлифтинг: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + дробление (CoC) — не смешивать.':
    "Armlifting: support (Rolling Thunder/Axle) + pinch (Saxon/Hub) + crush (CoC) — don't mix.",
  'Имплемент: {0}': 'Implement: {0}',
  'Стол: сессии {0}% · минуты: {1} · объём: {2}%.': 'Table: sessions {0}% · minutes: {1} · volume: {2}%.',
  'Политика стола: цель задаёт долю сессий; минуты показываются только при наличии длительностей.':
    'Table policy: the goal sets the session share; minutes are shown only when durations are available.',
  'Кондиционирование сухожилий {0} > лимита {1} (внутренняя эвристика) — спортивная работа до {2}/нед без капа':
    'Tendon conditioning {0} > limit {1} (internal heuristic) — sport-specific work up to {2}/wk without a cap',
  'Боковое давление {0} сетов/нед (пиковая неделя) — проверить humerus guard':
    'Side pressure {0} sets/wk (peak week) — check the humerus guard',
  'Сессии стола <30% — для армрестлинга мало стола': 'Table sessions <30% — too little table work for armwrestling',
  '⚠ Пик «{0}»{1}: эффективно {2}/нед (прямые {3} · косвенные {4} = {5}% прямых) > MRV {6}×1.15 — перебор в основном {7}.':
    '⚠ Peak “{0}”{1}: effective {2}/wk (direct {3} · indirect {4} = {5}% of direct) > MRV {6}×1.15 — overflow mainly in {7}.',
  'Пик «{0}»: неделя {1} вне 1–{2} — приведена к {3}.': 'Peak “{0}”: week {1} outside 1–{2} — clamped to {3}.',
  'Пик «{0}»: приоритет «{1}» не A/B/C — принят B.': 'Peak “{0}”: priority “{1}” is not A/B/C — B assumed.',
  'Пик «{0}»: окно тейпера ({1} нед) выходит за старт плана — усечено.':
    'Peak “{0}”: taper window ({1} wks) extends beyond the plan start — truncated.',
  'Старт (нед {0})': 'Contest (week {0})',
  'Дата старта некорректна (нужен YYYY-MM-DD) — даты не рассчитаны.':
    'Start date is invalid (YYYY-MM-DD required) — dates not calculated.',
  'Пик/старт (тейпер)': 'Peak/contest (taper)',
  'Восстановление/делод': 'Recovery/deload',
  'База: объём и техника': 'Base: volume and technique',
  'Интенсификация: сила/стол': 'Intensification: strength/table',
  'Блок {0}–{1} нед': 'Block {0}–{1} wks',
  'Годовой таймлайн: {0} нед, {1}, блоков — {2}; делод каждые {3} нед (практика/эвристика).':
    'Annual timeline: {0} wks, {1}, blocks — {2}; deload every {3} wks (practice/heuristic).',
  'Пик «{0}» — неделя {1}, приоритет {2}, окно тейпера {3} нед (практика WAF-подхода).':
    'Peak “{0}” — week {1}, priority {2}, taper window {3} wks (WAF-approach practice).',
  база: 'base',
  'делод/тейпер': 'deload/taper',
  восстановление: 'recovery',
  'ARM старт {0}: {1}': 'ARM contest {0}: {1}',
  'Пик недели {0}, приоритет {1}. ARM годовой таймлайн (практика/эвристика).':
    'Peak week {0}, priority {1}. ARM annual timeline (practice/heuristic).',
  'ARM блок {0}–{1} нед: {2}': 'ARM block {0}–{1} wks: {2}',
  '{0}. Фокус блока; план — практика/эвристика приложения.': '{0}. Block focus; the plan is app practice/heuristic.',
  'ARM годовой план': 'ARM annual plan',
  'Даты не рассчитаны — укажите дату старта (YYYY-MM-DD).': 'Dates not calculated — enter the start date (YYYY-MM-DD).',
  'Только диагностика и безопасная изометрия без боли.': 'Diagnostics and safe isometrics without pain only.',
  'Изометрия и безболевая активность, без нагрузки на сустав.':
    'Isometrics and pain-free activity, without joint loading.',
  'Низкая нагрузка с контролем боли и достаточного отдыха.': 'Low load with pain control and sufficient rest.',
  'Субмаксимальная нагрузка, RIR≥2, без соревновательных попыток.': 'Submaximal load, RIR≥2, no competition attempts.',
  'Контролируемый возврат к основной нагрузке.': 'Controlled return to main load.',
  'Возврат к плановой нагрузке при зелёной готовности.': 'Return to planned load with green readiness.',
  'Острые симптомы': 'Acute symptoms',
  'Региональный стоп-гейт': 'Regional stop gate',
  'Боль {0} ≥ {1}': 'Pain {0} ≥ {1}',
  'Готовность красная': 'Readiness red',
  'Недостаточно безболевых дней или нет данных': 'Not enough pain-free days or no data',
  'Жёлтый сигнал: нагрузка ограничена': 'Yellow signal: load limited',
  'Готовность не подтверждена зелёной: возврат ограничен': 'Readiness not confirmed green: return limited',
  'Переход к изометрии': 'Transition to isometrics',
  'Переход к низкой нагрузке': 'Transition to low load',
  'Переход к субмаксимальной нагрузке': 'Transition to submaximal load',
  'Без подтверждения врача только контролируемый возврат': "Without a doctor's clearance, controlled return only",
  'Контролируемый возврат': 'Controlled return',
  'Зелёные сигналы и достаточный безболевой период': 'Green signals and a sufficient pain-free period',
  'каталог ARM + практика/эвристика (не медицинская норма)':
    'ARM catalogue + practice/heuristic (not a medical standard)',
  'каталог ARM + practice/heuristic (not a medical norm)': 'ARM catalogue + practice/heuristic (not a medical norm)',
  низкая: 'low',
  средняя: 'medium',
  высокая: 'high',
  прямое: 'direct',
  частичное: 'partial',
  общее: 'general',
  'базовая оценка по каталогу — нет специфичных флагов': 'catalogue baseline score — no specific flags',
  'семья {0}': 'family {0}',
  'движение {0}': 'movement {0}',
  'семья {0} — общая': 'family {0} — general',
  'нет table-семьи': 'no table family',
  'сложность не указана': 'complexity not specified',
  'нет поля jointStress → medium': 'no jointStress field → medium',
  'не указано': 'not specified',
  'пик +1': 'peak +1',
  'растянутая фаза +1': 'stretched phase +1',
  'пауза {0}с +1': 'pause {0}s +1',
  'низкая усталость {0} +1': 'low fatigue {0} +1',
  'высокая усталость {0} −1': 'high fatigue {0} −1',
  'базовые 2/5 — флагов нет': 'baseline 2/5 — no flags',
  'Эвристика каталога ARM: SFR {0}; tier {1}': 'ARM catalogue heuristic: SFR {0}; tier {1}',
  'перенос на стол: {0} ({1});': 'table transfer: {0} ({1});',
  'техника: {0} ({1});': 'technique: {0} ({1});',
  'суставы: {0} ({1}).': 'joints: {0} ({1}).',
  'SFR {0}/5 · Tier {1} · суставы: {2} · техника: {3} · стол: {4} · эвристика':
    'SFR {0}/5 · Tier {1} · joints: {2} · technique: {3} · table: {4} · heuristic',
  'объём, сухожилия, техника': 'volume, tendons, technique',
  'Силовой блок': 'Strength block',
  'интенсивность, дожим слабых точек': 'intensity, finishing weak points',
  Разгрузка: 'Unloading',
  'восстановление, суперкомпенсация': 'recovery, supercompensation',
  'Пик/стейт': 'Peak/state',
  'свежесть, специфика стола без отказа': 'freshness, table specificity without failure',
  'double: повторы +1/нед в блоке, вес +2.5% между блоками':
    'double: reps +1/wk within the block, weight +2.5% between blocks',
  'wave: тяжёлая/средняя/лёгкая недели внутри блока': 'wave: heavy/medium/light weeks within the block',
  'Старт {0}': 'Contest {0}',
  'Старт Н{0} («{1}») без полного тейпера: окно пересекается с предыдущим — C-шарпенинг 85% за неделю.':
    'Contest W{0} (“{1}”) without a full taper: the window overlaps the previous one — C-sharpening 85% over a week.',
  '🏁 Старт ({0}) Н{1} «{2}»: тейпер {3}%{4}.': '🏁 Contest ({0}) W{1} “{2}”: taper {3}%{4}.',
  '🏋️ База-якорь: {0}{1}': '🏋️ Anchor base: {0}{1}',
  '🏋️ База-якорь 1×/нед: присед/тяга/фермер — side-цепь, общий тонус и grip support.':
    '🏋️ Anchor base 1×/wk: squat/pull/farmer — side chain, general tone and grip support.',
  'сигналы: высокая болезненность/низкая работоспособность → MEV −1': 'signals: high soreness/low performance → MEV −1',
  'сигналы: низкий памп + хорошая работоспособность → MEV +1': 'signals: low pump + good performance → MEV +1',
  'дневник: {0} ({1}{2})': 'diary: {0} ({1}{2})',
  'сигналы в равновесии → MEV без изменений': 'signals balanced → MEV unchanged',
  'расхождение сигналов и дневника → консервативно MEV −1': 'signals and diary diverge → conservatively MEV −1',
  '3-сигнальная калибровка: изменений нет': '3-signal calibration: no changes',
  'MEV-калибровка v2 (3 сигнала: pump/soreness/performance) — эвристика/практика, не медицинская шкала.':
    'MEV calibration v2 (3 signals: pump/soreness/performance) — heuristic/practice, not a medical scale.',
  'Дневниковые строки объединены с сигналами (консервативное согласование).':
    'Diary rows merged with signals (conservative reconciliation).',
  блок: 'block',
  гантель: 'dumbbell',
  штанга: 'barbell',
  резина: 'band',
  эспандер: 'expander',
  'свой вес': 'bodyweight',
  'нет оборудования': 'no equipment',
  мобильность: 'mobility',
  'уже в плане': 'already in the plan',
  'щадящая при усталости': 'gentle when fatigued',
  мобильная: 'mobile',
  унилатеральная: 'unilateral',
  'специфика стола': 'table specificity',
  'чинит фазу срыва': 'fixes the slip phase',
  'угол вне диапазона — специфика': 'angle out of range — specific',
  'VBT-стоп — статика': 'VBT stop — statics',
  'VBT-предупреждение — удержание': 'VBT warning — hold',
  'мало стола — к столу': 'little table — add table',
  'новичку — мягкая': 'for a beginner — gentle',
  'уровень — тяжёлая': 'level — heavy',
  'точка слабой фазы': 'weak-phase point',
  'топ по точке': 'top by point',
  владелец: 'owner',
  тренер: 'coach',
  атлет: 'athlete',
  наблюдатель: 'observer',
  'Ростер и роли — локальные метки состава для экспорта/учёта; это НЕ контроль доступа.':
    'Roster and roles are local staff labels for export/accounting; this is NOT access control.',
  'Серверные таблицы/RLS/RPC не развёрнуты (нет доступа к Supabase), см. docs/ARM-SERVER-ROLES-RLS-PLAN — внешний блокер.':
    'Server tables/RLS/RPC are not deployed (no Supabase access), see docs/ARM-SERVER-ROLES-RLS-PLAN — external blocker.',
  'Любой с доступом к устройству/бэкапу видит данные.': 'Anyone with access to the device/backup sees the data.',
  'Storage недоступен.': 'Storage unavailable.',
  Начальный: 'Beginner',
  Средний: 'Intermediate',
  Продвинутый: 'Advanced',
  Элита: 'Elite',
  'Свежим, 3 попытки, лучший; гладкие стороны наружу, мел': 'Fresh, 3 attempts, best; smooth sides out, chalk',
  'Свежим, DOH без лямок, лучший из 3': 'Fresh, DOH without straps, best of 3',
  'Разминка легче, по 3 попытки каждой рукой, лучший': 'Warm-up lighter, 3 attempts each hand, best',
  'Новый гриппер, вертикаль, лучший из 3': 'New gripper, vertical, best of 3',
  'Свежим, лучший из 3 попыток': 'Fresh, best of 3 attempts',
  'Боль не сохранена (Storage).': 'Pain not saved (Storage).',
  'Боль не сохранена: нужно согласие ARM на health-данные.': 'Pain not saved: ARM consent for health data is required.',
  'Не удалось записать тренировку в дневник.': 'Failed to write the workout to the diary.',
  'авто-сплит по daysPerWeek={0},': 'auto-split by daysPerWeek={0},',
  'Лимит времени сессии ({0} мин): убрано упражнений — {1}, сетов — {2} (эвристика бюджета).':
    'Session time limit ({0} min): removed exercises — {1}, sets — {2} (budget heuristic).',
  'фаза {0}': 'phase {0}',
  старт: 'start',
  векторы: 'vectors',
  'сила стола': 'table strength',
  фолы: 'fouls',
  'мода журнала: {0}': 'diary mode: {0}',
  '🥋 Движение схватки: {0}': '🥋 Bout movement: {0}',
  'фаза срыва: {0}': 'slip phase: {0}',
  'попытки: {0}': 'attempts: {0}',
  'Стоп:': 'Stop:',
};

export default DICT;
