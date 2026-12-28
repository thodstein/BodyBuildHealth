/**
 * biomechanics-armlifting-en.ts — UI-side EN-словарь строк внешних ARM-данных панели «Армлифтинг».
 *
 * Движки/данные не меняются: ключ — точная русская строка, которую отдают
 * `ARMLIFT_DISCIPLINES` (nameRu/summaryRu/cuesRu/mistakesRu), `armliftCategoryRu`,
 * `armliftMuscleRu`, `ARMLIFT_GRIP_TYPES`, `ARMLIFT_SAFETY`, `ARMLIFT_LEVEL_RU`,
 * `ARMLIFT_DISCLAIMER`, `LMS_RULES_2026`, `platformRuleFor` (name/grip/timing/attempts),
 * `faultsFor` (label/cue/rule), `attemptTimelineFor` (label/good), `platformWrRef`,
 * `platformRefLabel`, `platformPctUnit`, `assessArmliftHand` (handNote), `assessArmliftConditions`
 * (conditionsNote) и `holdCurveFor` (note / `scorePlatform().note`).
 *
 * `armliftEn(locale, ru)` — точный словарь (RU → как есть, EN → запись или честный RU-fallback).
 * `armliftEnTemplate(locale, ru)` — то же + шаблоны с числами (score/curve/conditions) и
 * составные строки движка через « · ». Неизвестное → честный RU-fallback.
 * EN-значения не содержат кириллицы; RU-ветка байт-в-байт прежняя.
 */
import type { Locale } from './BiomechanicsI18n';

export const ARMLIFT_EN_DICT: Record<string, string> = {
  // ── Категории и семейства хватов (armliftCategoryRu / ARMLIFT_GRIP_TYPES.nameRu) ──
  'Support · поддержка': 'Support · support grip',
  'Pinch · щипок': 'Pinch · pinch grip',
  'Hub · хаб': 'Hub · hub',
  'Crush · дробление': 'Crush · crush grip',
  'Wrist · кисть и предплечье': 'Wrist · wrist and forearm',

  // ── Дисциплины (ARMLIFT_DISCIPLINES[].nameRu) ──
  'Rolling Thunder (60 мм)': 'Rolling Thunder (60 mm)',
  'Apollon Axle (2″ = 51 мм)': 'Apollon Axle (2″ = 51 mm)',
  'Толстый гриф / Fat Gripz DOH': 'Thick bar / Fat Gripz DOH',
  'Raptor 1.75″ (одной рукой)': 'Raptor 1.75″ (one hand)',
  'Excalibur 50 мм': 'Excalibur 50 mm',
  'Двуручный щипок (2HP / Euro Pinch)': 'Two-hand pinch (2HP / Euro Pinch)',
  'CoC Gripper (эспандер)': 'CoC Gripper (crusher)',
  'CoC Silver Bullet (холд)': 'CoC Silver Bullet (hold)',
  'Wrist Roller (ролик)': 'Wrist Roller (roller)',
  'Rim Lift (подъём за обод)': 'Rim Lift (lift by the rim)',
  'Stub (короткая ручка)': 'Stub (short handle)',

  // ── Дисциплины: описания (ARMLIFT_DISCIPLINES[].summaryRu) ──
  'Одноручная становая тяга за вращающуюся ручку 60 мм (2 3/8″): хват DOH, большой палец закрыт (thumbless запрещён), ручка ~параллельна земле.':
    'One-hand deadlift on a rotating 60 mm (2 3/8″) handle: DOH grip, thumb closed (thumbless is forbidden), handle roughly parallel to the ground.',
  'Двуручная становая тяга на толстом грифе 2″ (51 мм) двойным прямым хватом (DOH), костяшки вперёд; разнохват, hook и лямки запрещены, сумо разрешено.':
    'Two-hand deadlift on a 2″ (51 mm) thick bar with a double-overhand (DOH) grip, knuckles forward; mixed grip, hook and straps are forbidden, sumo is allowed.',
  'Толстобарная становая тяга (толстый гриф / Fat Gripz Blue) двойным прямым хватом без лямок — официальное событие Super Series Stage 2 (Two Hand DOH Blue Fat Gripz DL). Абсолютного WR/лидерборда нет — только кг (честно).':
    'Thick-bar deadlift (thick bar / Fat Gripz Blue) with a double-overhand grip and no straps — an official Super Series Stage 2 event (Two Hand DOH Blue Fat Gripz DL). There is no absolute WR/leaderboard — only kg (honest).',
  'Одноручная тяга за толстую ручку 1.75″ (Raptor): хват по центру, ~параллельно, thumbless и hook запрещены; свободная рука не касается тела/снаряда.':
    'One-hand pull on a 1.75″ thick handle (Raptor): grip centered, roughly parallel, thumbless and hook are forbidden; the free hand does not touch the body or implement.',
  'Вертикальная труба/ручка (Rogue Grandfather Clock / Grip Genie Hilt): хват DOH, thumbless запрещён, пальцы не под низ; вес может вращаться.':
    'Vertical pipe/handle (Rogue Grandfather Clock / Grip Genie Hilt): DOH grip, thumbless is forbidden, fingers not underneath; the weight may rotate.',
  'Вращающаяся ручка 50 мм (Excalibur): хват по центру, DOH; классовая таблица SAR к одному числу WR не сводится — в приложении числовой ориентир не задан.':
    'Rotating 50 mm handle (Excalibur): grip centered, DOH; the SAR class table does not reduce to a single WR number — the app has no numeric benchmark for it.',
  'Щипок за хаб (IronMind Hub): на старте все 5 подушечек пальцев касаются плиты у основания, хват «дверной ручкой» запрещён, Hub ~параллельно земле.':
    'Hub pinch (IronMind Hub): at the start all 5 fingertips touch the plate at the base, a doorknob grip is forbidden, the Hub is roughly parallel to the ground.',
  'Двуручный щипок на прямоугольном грифе 3″×4″ (80×100 мм) или 2″×5″: пальцы и большой на противоположных плоскостях, DOH, костяшки вперёд.':
    'Two-hand pinch on a 3″×4″ (80×100 mm) or 2″×5″ rectangular bar: fingers and thumb on opposite faces, DOH, knuckles forward.',
  'Двуручный щипок на блоке/блинах (Euro Pinch, Pinch Block 80 мм): большой палец давит в плоскость, пальцы — с другой стороны; запястье нейтрально.':
    'Two-hand pinch on a block/plates (Euro Pinch, Pinch Block 80 mm): the thumb presses into the face, fingers on the other side; the wrist is neutral.',
  'Щипок за блок IronMind (Blockbuster Pinch Grip Block): хват по центру, блок ~параллельно земле, thumbless запрещён; вес включает блок + pin + карабин.':
    'IronMind block pinch (Blockbuster Pinch Grip Block): grip centered, block roughly parallel to the ground, thumbless is forbidden; the weight includes block + pin + carabiner.',
  'Двуручный щипок на ручке Country Crush 2″: DOH, хват по центру, ~параллельно; thumbless запрещён, протяжка по ноге — No lift.':
    'Two-hand pinch on the Country Crush 2″ handle: DOH, grip centered, roughly parallel; thumbless is forbidden, dragging up the leg is a No lift.',
  'Щипок за наковальню SSE (Staniewicz Anvil, Worlds): Olympic pin ≤15″, thumbless запрещён, чрезмерно широкая сумо-стойка запрещена; SSE Anvil ≠ Rogue Anvil.':
    'SSE anvil pinch (Staniewicz Anvil, Worlds): Olympic pin ≤15″, thumbless is forbidden, an excessively wide sumo stance is forbidden; SSE Anvil ≠ Rogue Anvil.',
  'Сжатие эспандера Captains of Crush: сет не глубже кромки, 4 пальца на ручке, гриппер вертикально; No.3 = 280 lb — плоскость сертификации IronMind (оценка, не замер кг).':
    'Captains of Crush gripper squeeze: set no deeper than the rim, 4 fingers on the handle, gripper vertical; No.3 = 280 lb is the IronMind certification benchmark (an estimate, not a measured kg).',
  'Удержание патрона Silver Bullet эспандером CoC (No.2/No.3/No.4) на время: 4 пальца на ручке, гриппер вертикально, мизинец не касается; гриппер — новый из пакета.':
    'Timed Silver Bullet hold with a CoC gripper (No.2/No.3/No.4): 4 fingers on the handle, gripper vertical, little finger not touching; the gripper is new out of the package.',
  'Подъём груза на ролике вращением кистей (сгибание/разгибание): дисциплина на выносливость предплечья и кисти; нормативов/WR в приложении нет — нет данных.':
    'Lifting weight on a roller by rotating the wrists (flexion/extension): a forearm and wrist endurance event; the app has no standards/WR — no data.',
  'Подъём диска/блина за обод (rim) щипковым захватом: формат GripSport/армлифтинга; в приложении нет правил и числового норматива — нет данных.':
    'Lifting a plate by the rim with a pinch grip: a GripSport/armlifting format; the app has no rules or numeric standard — no data.',
  'Подъём груза за короткий толстый выступ/ручку (Stub) одной рукой: формат GripSport; правил и нормативов в приложении нет — нет данных.':
    'One-hand lift by a short thick stub/handle: a GripSport format; the app has no rules or standards — no data.',

  // ── Дисциплины без движка: кью/ошибки (cuesRu / mistakesRu) ──
  'Накручивай трос кистями, предплечья на опоре; вверх-вниз = 1 подход (каталог ARM: wrist_roller)':
    'Wind the cable with the wrists, forearms on a support; up-down = 1 set (ARM catalog: wrist_roller)',
  'Запястье нейтрально под нагрузкой, без рывков корпусом':
    'Keep the wrist neutral under load, no jerking with the torso',
  'Работа только сгибателями без разгибателей': 'Working only flexors without extensors',
  'Рывки плечом и корпусом вместо кисти': 'Jerking with the shoulder and torso instead of the wrist',
  'Слишком длинные подходы на старте': 'Sets that are too long at the start',
  'Хват за обод: большой палец давит в плоскость, пальцы — с другой стороны':
    'Rim grip: the thumb presses into the face, fingers on the other side',
  'Запястье нейтрально, тяга без протяжки по ноге': 'Wrist neutral, pull without dragging up the leg',
  'Хват по центру обода, без перекоса': 'Grip centered on the rim, no tilt',
  'Большой пассивный': 'Passive thumb',
  'Запястье ломается под весом': 'Wrist collapses under the weight',
  'Перекос и скольжение по ободу': 'Tilt and sliding along the rim',
  'Полный обхват короткой ручки, большой палец закрыт': 'Full wrap around the short handle, thumb closed',
  'Запястье нейтрально': 'Wrist neutral',
  'Хват по центру, без протяжки о тело': 'Grip centered, no dragging against the body',
  'Хват «за кончики»': 'Fingertip grip',
  'Локоть/плечо тянут вместо хвата': 'Elbow/shoulder pulling instead of the grip',
  'Спешка без настройки хвата': 'Rushing without setting the grip',

  // ── Мышцы (armliftMuscleRu: ARMLIFT_MUSCLE_RU / ARM_MUSCLE_RU) ──
  'Хват — поддержка': 'Support grip',
  'Сгибатели пальцев (FDS/FDP)': 'Finger flexors (FDS/FDP)',
  'Большой палец': 'Thumb',
  'Сгибатели кисти (cup)': 'Wrist flexors (cup)',
  'Разгибатели кисти': 'Wrist extensors',
  Брахиорадиалис: 'Brachioradialis',
  'Хват — щипок': 'Pinch grip',
  'Хват — дробление': 'Crush grip',
  Пронаторы: 'Pronators',
  Супинаторы: 'Supinators',

  // ── Семейства хватов: описания (ARMLIFT_GRIP_TYPES[].summaryRu) ──
  'Удержание толстого/вращающегося грифа или ручки: Rolling Thunder, Apollon Axle, Fat Gripz, Raptor, вертикальные ручки.':
    'Holding a thick/rotating bar or handle: Rolling Thunder, Apollon Axle, Fat Gripz, Raptor, vertical handles.',
  'Захват пальцами и большим противоположных плоскостей: Saxon Bar, блоки, IronMind Block, Country Crush, Anvil, Hub (канон hub → grip_pinch), Euro Pinch.':
    'Fingers and thumb on opposite faces: Saxon Bar, blocks, IronMind Block, Country Crush, Anvil, Hub (hub canon → grip_pinch), Euro Pinch.',
  'Сжатие эспандера и удержание патрона: Captains of Crush, Silver Bullet; прогрессия по ступеням CoC и RPE, а не по % 1ПМ.':
    'Gripper squeeze and bullet hold: Captains of Crush, Silver Bullet; progression by CoC steps and RPE, not by % 1RM.',
  'Сгибание/разгибание кисти и пронация/супинация: wrist roller, ролик, экстензоры и сгибатели; база для всех хватов.':
    'Wrist flexion/extension and pronation/supination: wrist roller, roller, extensors and flexors; the base for all grips.',

  // ── Семейства хватов: кью/ошибки (ARMLIFT_GRIP_TYPES[].cuesRu / mistakesRu) ──
  'DOH, костяшки вперёд, большой палец закрыт (thumbless запрещён)':
    'DOH, knuckles forward, thumb closed (thumbless is forbidden)',
  'Запястье нейтрально, кулак — продолжение предплечья': 'Wrist neutral, fist in line with the forearm',
  'Без лямок и разнохвата; ручка ~параллельна земле': 'No straps or mixed grip; handle roughly parallel to the ground',
  'Thumbless / hook / разнохват': 'Thumbless / hook / mixed grip',
  'Протяжка по ноге и опора о тело': 'Dragging up the leg and bracing against the body',
  'Полка на бёдра и движение вниз (Axle)': 'Shelf on the thighs and downward movement (Axle)',
  'Большой палец давит в плоскость, пальцы — с другой стороны (NSCA: fingers-to-thumb)':
    'Thumb presses into the face, fingers on the other side (NSCA: fingers-to-thumb)',
  'Хват по центру, снаряд ~параллелен земле': 'Grip centered, implement roughly parallel to the ground',
  'Запястье нейтрально; для Hub — все 5 подушечек на базе': 'Wrist neutral; for Hub — all 5 fingertips on the base',
  'Большой пассивен — вес уходит на пальцы': 'Thumb passive — weight shifts onto the fingers',
  'Перекос/не по центру; хват «дверной ручкой» (Hub)': 'Tilt/off-center; doorknob grip (Hub)',
  'Сет не глубже кромки, 4 пальца на ручке': 'Set no deeper than the rim, 4 fingers on the handle',
  'Гриппер вертикально, мизинец не касается пули (Silver/CoC)':
    'Gripper vertical, little finger not touching the bullet (Silver/CoC)',
  'Grip-RPE: объём RPE7 → интенсификация RPE8 → пик RPE9, максимум ≤1/нед в пике':
    'Grip-RPE: volume RPE7 → intensification RPE8 → peak RPE9, max ≤1/week at the peak',
  'Глубокий или кривой сет': 'Deep or crooked set',
  'Гриппер не вертикально': 'Gripper not vertical',
  'Притёртый/чужой гриппер (Silver) и максимумы каждую неделю': 'Worn/borrowed gripper (Silver) and maxes every week',
  'Нейтраль запястья под нагрузкой, без рывков': 'Neutral wrist under load, no jerking',
  'Разгибатели — обязательный блок: 3×15–20 RPE5 в плане хвата (buildGripRpe)':
    'Extensors are a required block: 3×15–20 RPE5 in the grip plan (buildGripRpe)',
  'Баланс flex/ext ≤1.5× (arm-injury-guard.checkWristBalance)':
    'Flex/ext balance ≤1.5× (arm-injury-guard.checkWristBalance)',
  'Только сгибатели, без разгибателей': 'Flexors only, no extensors',
  'Рывки кистью и корпусом': 'Jerking with the wrist and torso',
  'Долгие холды без восстановления и разминки': 'Long holds without recovery and warm-up',

  // ── Профилактика и формат (ARMLIFT_SAFETY[].titleRu / detailRu / cueRu) ──
  'Боль: мышца vs сустав/связка': 'Pain: muscle vs joint/ligament',
  'Мышечная крепатура 24–48 ч — норма адаптации; боль в суставе/связке, пульсация или щелчки — стоп движение, 3–5 дней отдыха, возврат на сниженной нагрузке. Дольше недели — к врачу (это не диагноз).':
    'Muscle soreness for 24–48 h is normal adaptation; joint/ligament pain, throbbing or clicking — stop the movement, 3–5 days of rest, return at reduced load. Longer than a week — see a doctor (this is not a diagnosis).',
  'Острая/стреляющая боль — немедленный стоп.': 'Sharp/shooting pain — stop immediately.',
  'Разгибатели запястья — обязательны': 'Wrist extensors are mandatory',
  'Grip-RPE план содержит экстензоры 3×15–20 RPE5 в каждой фазе (buildGripRpe); без них — перекос сгибатели/разгибатели.':
    'The Grip-RPE plan includes extensors 3×15–20 RPE5 in every phase (buildGripRpe); without them the flexors/extensors are unbalanced.',
  'Добавляй 3×15–20 открываний в каждую неделю хвата.': 'Add 3×15–20 extensor openings every grip week.',
  'Честность условий замера': 'Honesty of measurement conditions',
  'RT другой версии (V1/V2), некалиброванные диски, жидкий мел (запрещён IronMind), холодный зал и нестандартный диаметр → замер тренировочный, не %WR.':
    'A different RT version (V1/V2), uncalibrated plates, liquid chalk (forbidden by IronMind), a cold gym and a non-standard diameter → training-only measurement, not %WR.',
  'Проверь условия до попытки: калиброванные диски, обычный мел, ровная ручка.':
    'Check conditions before the attempt: calibrated plates, regular chalk, a level handle.',
  'Формат и фолы': 'Format and faults',
  'DOH без лямок/разнохвата, thumbless и hook запрещены на снарядах IronMind/AUSA; протяжка по ноге = No lift; сброс до down-сигнала или нет контроля 1 с (IronMind live) — No lift.':
    'DOH without straps/mixed grip; thumbless and hook are forbidden on IronMind/AUSA implements; dragging up the leg = No lift; dropping before the down signal or lacking 1 s of control (IronMind live) — No lift.',
  'Читай правила снаряда до зачёта — они отличаются от зальных.':
    'Read the implement rules before the competition — they differ from gym rules.',
  'Прогрессия хвата': 'Grip progression',
  'Grip-RPE: объём RPE7 → интенсификация RPE8 → пик RPE9; максимум ≤1 попытка/нед только в пике; делоад каждая 4-я неделя (−40–50% объёма, RPE ≤6).':
    'Grip-RPE: volume RPE7 → intensification RPE8 → peak RPE9; max ≤1 attempt/week only at the peak; deload every 4th week (−40–50% volume, RPE ≤6).',
  'Не делать максимумы каждую неделю; при суставной боли пик отменяется.':
    'Do not max out every week; with joint pain the peak is cancelled.',
  'Мобильность кисти': 'Wrist mobility',
  'Внутренние ориентиры гониометрии (не федеральные нормативы): разгибание ≥70°, сгибание ≥75°, оппозиция большого до основания мизинца; ретест через 2 недели.':
    'In-app goniometry benchmarks (not federation standards): extension ≥70°, flexion ≥75°, thumb opposition to the base of the little finger; retest after 2 weeks.',
  'Проверяй ROM кисти и большого пальца до тяжёлых блоков.': 'Check wrist and thumb ROM before heavy grip blocks.',
  'Кисть и антропометрия': 'Hand and anthropometry',
  'Цена толстого грифа зависит от руки: размах <20 см, короткий большой или короткие пальцы → RT 60 мм и Saxon дороже, щипок и Hub дешевле (текстовая поправка, не штраф к %WR).':
    'The cost of a thick bar depends on the hand: span <20 cm, a short thumb or short fingers → RT 60 mm and Saxon are harder, pinch and Hub are easier (a text note, not a penalty to %WR).',
  'Подбирай снаряд под руку, а не только по цифре.': 'Pick the implement for your hand, not just for the number.',

  // ── Дисклеймер и LMS ──
  'Учебная биомеханическая модель и практика хвата — не медицинский диагноз и не лечение. При боли или травме остановитесь и обратитесь к врачу.':
    'Educational biomechanical model and grip practice — not a medical diagnosis or treatment. If you feel pain or are injured, stop and see a doctor.',
  'LMS (General Rules, 2026): открывающий вес обязателен; 60с после вызова имени, попыток внутри минуты без лимита; промах = попыток больше нет. Шаг 2.5/5 кг — эвристика приложения: правила шаг не фиксируют (Super Series: минимального увеличения нет, хост обязан объявить лимиты). 1с контроль до down-сигнала — правило живых страниц IronMind (RT/Axle/Hub/Block), не общее правило LMS-формата AUSA; RT: только мел.':
    'LMS (General Rules, 2026): an opening weight is required; 60 s after the name call, unlimited attempts within the minute; a miss = no more attempts. The 2.5/5 kg step is an app heuristic: the rules do not fix a step (Super Series: no minimum increase, the host must announce limits). 1 s control before the down signal is a rule of the IronMind live pages (RT/Axle/Hub/Block), not a general AUSA LMS-format rule; RT: chalk only.',

  // ── Уровни удержания (ARMLIFT_LEVEL_RU) ──
  Начальный: 'Beginner',
  Средний: 'Intermediate',
  Продвинутый: 'Advanced',
  Элита: 'Elite',

  // ── Правила снарядов 2026 (platformRuleFor: name/grip/timing/attempts) ──
  'Rolling Thunder (60мм, 2 3/8")': 'Rolling Thunder (60 mm, 2 3/8")',
  'Saxon Bar 3"×4" (80×100 мм)': 'Saxon Bar 3"×4" (80×100 mm)',
  'Хват ~по центру вращающейся ручки (15" Olympic pin + карабин), ручка ~параллельна земле; thumbless запрещён; касание невращающейся части = No lift':
    'Grip roughly centered on the rotating handle (15" Olympic pin + carabiner), handle roughly parallel to the ground; thumbless is forbidden; touching the non-rotating part = No lift',
  'Только DOH, костяшки вперёд; thumbless и hook запрещены; сумо разрешено; лямки/разнохват нельзя':
    'DOH only, knuckles forward; thumbless and hook are forbidden; sumo allowed; straps/mixed grip are not allowed',
  'Genuine Blue Fat Gripz; гриф 20 кг или 45 lb; диаметр ≥27 мм; DOH костяшки вперёд; thumbless и hook запрещены; сумо разрешено':
    'Genuine Blue Fat Gripz; 20 kg or 45 lb bar; diameter ≥27 mm; DOH knuckles forward; thumbless and hook are forbidden; sumo allowed',
  '10–15" pin; хват по центру, ~параллельно; thumbless запрещён, hook запрещён; свободная рука не касается тела/снаряда; касание невращающейся части = No lift; протяжка вверх по ноге = No lift':
    '10–15" pin; grip centered, roughly parallel; thumbless is forbidden, hook is forbidden; the free hand does not touch the body/implement; touching the non-rotating part = No lift; dragging up the leg = No lift',
  'Аутентичный Rogue Grandfather Clock или Grip Genie Hilt; pin ≤15"; thumbless запрещён; пальцы не под низ; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'Authentic Rogue Grandfather Clock or Grip Genie Hilt; pin ≤15"; thumbless is forbidden; fingers not underneath; the free hand does not touch the body; the weight may rotate — if it rotates at lockout, no down signal is given',
  '15" pin; на старте все 5 подушечек пальцев рабочей руки касаются плиты у основания Hub; хват «дверная ручка» запрещён; Hub ~параллельно земле':
    '15" pin; at the start all 5 fingertips of the working hand touch the plate at the Hub base; a doorknob grip is forbidden; the Hub is roughly parallel to the ground',
  'DOH, костяшки вперёд; пальцы/ладони не могут заходить под гриф; thumbless-запрета в правилах Saxon нет':
    'DOH, knuckles forward; fingers/palms may not go under the bar; there is no thumbless ban in the Saxon rules',
  'Хват по центру блока; 15" Olympic pin IronMind + карабин; блок ~параллельно земле; thumbless запрещён; вес включает Block + pin + карабин = 7.5 lb / 3.4 кг':
    'Grip centered on the block; 15" IronMind Olympic pin + carabiner; block roughly parallel to the ground; thumbless is forbidden; the weight includes Block + pin + carabiner = 7.5 lb / 3.4 kg',
  'Аутентичная текущая ручка; 15" Olympic pin; хват по центру, ~параллельно; DOH; thumbless запрещён; контакт с телом запрещён, кроме случайного':
    'Authentic current handle; 15" Olympic pin; grip centered, roughly parallel; DOH; thumbless is forbidden; body contact is forbidden except accidental',
  'Официальная SSE Anvil; Olympic loading pin ≤15" + карабин; thumbless запрещён; чрезмерно широкая сумо-стойка запрещена; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'Official SSE Anvil; Olympic loading pin ≤15" + carabiner; thumbless is forbidden; an excessively wide sumo stance is forbidden; the free hand does not touch the body; the weight may rotate — if it rotates at lockout, no down signal is given',
  '1 минута после вызова имени; контроль 1с до down-сигнала; ручка/рука не касаются тела':
    '1 minute after the name call; 1 s control before the down signal; handle/arm do not touch the body',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала. AUSA-hosted PDF: время стартует, когда Axle загружен — 60с, чтобы начать подъём (пункта про 1с/лимит попыток в PDF нет)':
    'IronMind live (2026-12-19): 1 minute after the call, unlimited attempts within the minute, 1 s control before the down signal. AUSA-hosted PDF: time starts when the Axle is loaded — 60 s to start the lift (the PDF has no clause about 1 s/attempt limit)',
  'Super Series Stage 2: официальное событие «Two Hand DOH Blue Fat Gripz DL»; «all for max weight in one minute» — 1 минута после вызова имени':
    'Super Series Stage 2: official event "Two Hand DOH Blue Fat Gripz DL"; "all for max weight in one minute" — 1 minute after the name call',
  '60с на завершение подъёма после вызова имени (Google Doc Raptor)':
    '60 s to complete the lift after the name call (Google Doc Raptor)',
  '1 минута после вызова имени; блоки под ноги разрешены; без видео-апелляции':
    '1 minute after the name call; blocks under the feet are allowed; no video appeal',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала, встать прямо и ждать down-сигнал; AUSA-hosted PDF: 1 минута, без лимита попыток (1с явно не прописана, фразы «fail = no further» нет)':
    'IronMind live (2026-12-19): 1 minute after the call, unlimited attempts within the minute, 1 s control before the down signal, stand upright and wait for the down signal; AUSA-hosted PDF: 1 minute, unlimited attempts (1 s is not explicitly stated, there is no "fail = no further" phrase)',
  '60с: по PDF — начать подъём после загрузки грифа; по Google Doc — завершить подъём после вызова имени. Worlds 2026 (2"×5" DL Medley, 60с, обычно 3 пина): промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100':
    '60 s: per PDF — start the lift after loading the bar; per Google Doc — complete the lift after the name call. Worlds 2026 (2"×5" DL Medley, 60 s, usually 3 pins): a miss on the top pin does not eliminate — return to the previous pin; 1 rep on the 2nd pin > 100 reps on the 1st; points 50/70/80, all 3 → reps up to 100',
  'IronMind live (2026-12-19): 1 минута после вызова; контроль 1с до down-сигнала; ждать down-сигнал; только обычный мел (жидкий запрещён). AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ/событие: 1 минута после вызова, без лимита попыток, thumbless запрещён, pin 15" IronMind, ~параллель, ждать down-сигнал, только мел (явного «1с» в PDF нет)':
    'IronMind live (2026-12-19): 1 minute after the call; 1 s control before the down signal; wait for the down signal; regular chalk only (liquid is forbidden). AUSA-hosted Blockbuster Pinch Block PDF is a separate document/event: 1 minute after the call, unlimited attempts, thumbless is forbidden, 15" IronMind pin, roughly parallel, wait for the down signal, chalk only (no explicit "1 s" in the PDF)',
  '1 минута после вызова имени; попыток в минуту — без лимита; промах = попыток больше нет':
    '1 minute after the name call; unlimited attempts within the minute; a miss = no more attempts',
  '60с после вызова: без лимита попыток в эту минуту; промах = попыток больше нет (AUSA-hosted RT PDF; IronMind live — 1 мин после вызова, без лимита попыток, 1 с контроль до down-сигнала); «заявки только вверх» — не правило RT, а эвристика LMS-формата (зависит от регламента)':
    '60 s after the call: unlimited attempts within that minute; a miss = no more attempts (AUSA-hosted RT PDF; IronMind live — 1 min after the call, unlimited attempts, 1 s control before the down signal); "calls upward only" is not an RT rule but an LMS-format heuristic (depends on the regulations)',
  'IronMind live: 1 минута после вызова, без лимита попыток в минуту; AUSA-hosted PDF не задаёт лимит 4 попыток и шаг 5/10 кг; Rising Bar — до 4 успешных попыток (регламент формата), LMS — 60с/без лимита попыток':
    'IronMind live: 1 minute after the call, unlimited attempts within the minute; the AUSA-hosted PDF sets no 4-attempt limit and no 5/10 kg step; Rising Bar — up to 4 successful attempts (format regulations), LMS — 60 s/unlimited attempts',
  'Super Series: без лимита попыток (хост может ограничить), промах = закончил / ниже нельзя, минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'Super Series: unlimited attempts (the host may set a limit), a miss = done / no going lower, no minimum increase step (the host must announce a limit if there is one)',
  'Super Series Stage 1 (One Hand 1.75" Raptor DL): неограниченно попыток (хост может ограничить), промах = закончил / ниже идти нельзя, минимального шага нет; в самом Google Doc Raptor нет текста про LMS/unlimited/only-up':
    'Super Series Stage 1 (One Hand 1.75" Raptor DL): unlimited attempts (the host may set a limit), a miss = done / no going lower, no minimum step; the Google Doc Raptor itself has no text about LMS/unlimited/only-up',
  'В минуту после вызова — без лимита попыток; промах = попыток больше нет. Super Series Stage 1 (Rogue Grandfather Clock DL): промах = закончил / ниже нельзя; минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'Within a minute after the call — unlimited attempts; a miss = no more attempts. Super Series Stage 1 (Rogue Grandfather Clock DL): a miss = done / no going lower; no minimum increase step (the host must announce a limit if there is one)',
  '60с после вызова: без лимита попыток в минуту (лимита 4 попыток нет). Freestyle Hub (Super Series Stage 2, «Grip Genie/IronMind Hub (Freestyle) DL»): любая комбинация пальцев выше фланца / вокруг периметра (не внутрь круга), не все пальцы обязаны касаться на старте; pin 10–15", 1 минута, без лимита попыток':
    '60 s after the call: unlimited attempts within the minute (no 4-attempt limit). Freestyle Hub (Super Series Stage 2, "Grip Genie/IronMind Hub (Freestyle) DL"): any finger combination above the flange / around the perimeter (not inside the circle), not all fingers have to touch at the start; pin 10–15", 1 minute, unlimited attempts',
  'Super Series 2026 (Stage 1): без лимита попыток, но хост обязан объявить лимит, если он есть; промах = закончил, ниже идти нельзя; минимального шага увеличения нет (хост обязан объявить, если шаг ограничен)':
    'Super Series 2026 (Stage 1): unlimited attempts, but the host must announce a limit if there is one; a miss = done, no going lower; no minimum increase step (the host must announce if the step is limited)',
  '60с после вызова: неограниченное число попыток в эту минуту (без лимита попыток)':
    '60 s after the call: unlimited attempts within that minute (no attempt limit)',
  '60с после вызова: без лимита попыток; промах = попыток больше нет (COUNTRY CRUSH RULES v2024; шага 2.5/5 кг нет)':
    '60 s after the call: unlimited attempts; a miss = no more attempts (COUNTRY CRUSH RULES v2024; no 2.5/5 kg step)',
  '60с после вызова: без лимита попыток в минуту; промах = попыток больше нет (лимита 4 попыток нет)':
    '60 s after the call: unlimited attempts within the minute; a miss = no more attempts (no 4-attempt limit)',

  // ── Фолы снаряда (faultsFor: label / cue / rule) ──
  'Хват не по центру': 'Grip off-center',
  'Бесключевой/thumbless/hook': 'No thumb lock/thumbless/hook',
  'Снаряд не параллелен земле': 'Implement not parallel to the ground',
  'Без протирки / жидкий мел': 'No wipe-down / liquid chalk',
  'Некалиброванные диски': 'Uncalibrated plates',
  'Протяжка по ноге / касание тела': 'Dragging up the leg / body contact',
  'Спешка (нет 60-сек тактики)': 'Rushing (no 60-second tactics)',
  'Касание невращающейся части': 'Touching the non-rotating part',
  'Не DOH / разнохват': 'Not DOH / mixed grip',
  'Полка на бёдра / движение вниз': 'Shelf on the thighs / downward movement',
  'Запястье ломается': 'Wrist collapses',
  'Лямки на толстом грифе': 'Straps on a thick bar',
  'Не все 5 подушечек на базе': 'Not all 5 fingertips on the base',
  'Хват «дверной ручкой»': 'Doorknob grip',
  'Большой пассивен': 'Passive thumb',
  'Глубокий/кривой сет': 'Deep/crooked set',
  'Притёртый/чужой гриппер': 'Worn/borrowed gripper',
  'Бери строго центр ручки/блока': 'Take the exact center of the handle/block',
  'Полный замок большим — thumbless запрещён': 'Full thumb lock — thumbless is forbidden',
  'Держи плоскость — перекос открывает пальцы': 'Keep the plane — tilting opens the fingers',
  'Протри снаряд, только обычный мел': 'Wipe the implement, regular chalk only',
  'Взвесь диски на проверенных весах': 'Weigh the plates on a verified scale',
  'Веди без опоры о бедро, стойка прямо': 'Pull without bracing on the thigh, stand upright',
  'Одна чистая попытка в минуту, не дерись с весом': 'One clean attempt per minute, do not fight the weight',
  'Только вращающаяся ручка в ладони': 'Only the rotating handle in the palm',
  'Двойной пронированный, костяшки вперёд': 'Double pronated, knuckles forward',
  'Тяни в одно движение, без полки': 'Pull in one motion, no shelf',
  'Нейтраль запястья, кулак — продолжение предплечья': 'Wrist neutral, fist in line with the forearm',
  'DOH без лямок — иначе хват не работает': 'DOH without straps — otherwise the grip does not work',
  'Старт: 5 подушечек касаются плиты': 'Start: 5 fingertips touch the plate',
  'Щипок сверху, не обхват': 'Pinch from above, not a wrap',
  'Дави большим в плоскость, не пальцами': 'Press with the thumb into the face, not the fingers',
  'Держи вертикаль, мизинец не трогает пулю': 'Keep it vertical, little finger does not touch the bullet',
  'Тест на новом из пакета': 'Test on a new one out of the package',
  'IronMind: хват примерно по центру': 'IronMind: grip roughly centered',
  'IronMind: thumbless запрещён': 'IronMind: thumbless is forbidden',
  'IronMind: ~параллельно земле': 'IronMind: roughly parallel to the ground',
  'IronMind: протирка + только магнезия': 'IronMind: wipe-down + magnesium only',
  'AUSA: калиброванные или взвешенные': 'AUSA: calibrated or weighed',
  'Зависит от формата: LMS/Super Series — 60с, промах = закончил; Worlds Saxon 2"×5" medley — можно вернуться на предыдущий пин; Flights/Rounds — 3 раунда':
    'Depends on the format: LMS/Super Series — 60 s, a miss = done; Worlds Saxon 2"×5" medley — you may return to the previous pin; Flights/Rounds — 3 rounds',
  'IronMind RT: касание рамки = no lift': 'IronMind RT: touching the frame = no lift',
  'IronMind Axle: только DOH': 'IronMind Axle: DOH only',
  'Axle IPF-правила: полка/вниз = нет': 'Axle IPF rules: shelf/down = no lift',
  'SBS 2024: сгиб запястья укорачивает FDP/FDS': 'SBS 2024: wrist flexion shortens FDP/FDS',
  'AUSA Beginners: Fat Gripz DOH без лямок': 'AUSA Beginners: Fat Gripz DOH without straps',
  'IronMind Hub: doorknob запрещён': 'IronMind Hub: doorknob is forbidden',
  'NSCA: pinch = fingers-to-thumb, большой решает': 'NSCA: pinch = fingers-to-thumb, the thumb decides',
  'Silver/CoC: пуговица не глубже кромки': 'Silver/CoC: the button no deeper than the rim',
  'Silver: касание мизинцем = стоп': 'Silver: little finger touch = stop',
  'Silver: гриппер новый из пакета': 'Silver: gripper new out of the package',

  // ── Фазы попытки (attemptTimelineFor: label / good) ──
  Подход: 'Setup',
  Отрыв: 'Lift-off',
  Протяжка: 'Mid pull',
  'Стойка 1с': '1 s lockout',
  Опускание: 'Lowering',
  Тяга: 'Pull',
  Движение: 'Movement',
  'Под нагрузкой': 'Under load',
  Финиш: 'Finish',
  Стойка: 'Lockout',
  Удержание: 'Hold',
  Подъём: 'Lift',
  'Холд 0–3с': 'Hold 0–3 s',
  'Холд 3с+': 'Hold 3 s+',
  Закрытие: 'Close',
  Дожим: 'Final squeeze',
  'Старт холда': 'Hold start',
  'Холд на время': 'Timed hold',
  'Центр, мел, спокойная минута': 'Center, chalk, a calm minute',
  'Полный замок большим, ручка параллельна': 'Full thumb lock, handle parallel',
  'Ручка крутится свободно, без опоры о бедро': 'The handle rotates freely, no bracing on the thigh',
  'В рост, плоскость держится, down-сигнал': 'Upright, the plane holds, down signal',
  'Контроль до пола, хват держит до касания; вес на пол — потом отпустить':
    'Control to the floor, the grip holds until touch; weight on the floor — then release',
  'DOH, костяшки вперёд, полный замок': 'DOH, knuckles forward, full lock',
  'Одним движением, без полки на бёдра': 'One motion, no shelf on the thighs',
  'В рост, без движения вниз': 'Upright, no downward movement',
  'DOH без лямок': 'DOH without straps',
  'Без спешки': 'No rushing',
  'Полный замок, запястье нейтрально': 'Full lock, wrist neutral',
  'Кулак — продолжение предплечья': 'Fist in line with the forearm',
  'Без протяжки': 'No dragging',
  'Вертикальная труба, DOH': 'Vertical pipe, DOH',
  'Труба не кренится': 'The pipe does not tilt',
  'Центр ручки 50мм': '50 mm handle center',
  'Без опоры о бедро': 'No bracing on the thigh',
  'Контроль до пола': 'Control to the floor',
  'Щипок сверху, 5 подушечек на базе': 'Pinch from above, 5 fingertips on the base',
  'Хаб параллелен земле': 'Hub parallel to the ground',
  'Без протяжки по ноге': 'No dragging up the leg',
  'Большой давит в плоскость': 'Thumb presses into the face',
  'Запястье нейтрально до верха': 'Wrist neutral to the top',
  'Плоскость не раскрылась': 'The plane did not open',
  'Центр блока, полный замок': 'Block center, full lock',
  'Блок параллелен земле': 'Block parallel to the ground',
  'Дыхание ровное, без опоры о тело': 'Steady breathing, no bracing against the body',
  'Щипок 2″ блока двумя руками': 'Two-hand pinch on the 2″ block',
  'Запястье не ломается': 'Wrist does not collapse',
  'Щипок наковальни': 'Anvil pinch',
  'Нейтраль запястья': 'Neutral wrist',
  'Без опоры о тело': 'No bracing against the body',
  'Сет не глубже кромки, дожим': 'Set no deeper than the rim, final squeeze',
  'Вертикаль, мизинец не касается': 'Vertical, little finger not touching',
  'Вертикаль, 4 пальца на ручке': 'Vertical, 4 fingers on the handle',
  'Без спешки, патрон не плывёт': 'No rushing, the bullet does not slip',

  // ── WR / источники (platformWrRef / platformRefLabel / platformPctUnit) ──
  'IronMind WR: Тюкалов 130.5, 30.06.2013 · Ж Гайдученко 77.2, 22.09.2012 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR)':
    'IronMind WR: Tyukalov 130.5, 30.06.2013 · F Gayduchenko 77.2, 22.09.2012 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — class leaderboard, not the absolute WR)',
  'IronMind WR: Майерско 237.5, 16.12.2022 · Ж Гайдученко 137.9, 02.03.2019 (AUSA Axle W80+ top 132.5, M125+ 237.5); Worlds 2026 — отдельный 60мм Axle':
    'IronMind WR: Mayersko 237.5, 16.12.2022 · F Gayduchenko 137.9, 02.03.2019 (AUSA Axle W80+ top 132.5, M125+ 237.5); Worlds 2026 — a separate 60 mm Axle',
  'внутренний ориентир хаба, не WR · AUSA Rogue GFC leaderboard top 137.2/100.2 (классовый)':
    'in-app benchmark, not WR · AUSA Rogue GFC leaderboard top 137.2/100.2 (class-based)',
  'IronMind WR: Толонен 44.80, 10.02.2019 · Ж Кулагина 28.51, 20.12.2021; AUSA Traditional Hub leaderboard top 40.8/23.0':
    'IronMind WR: Tolonen 44.80, 10.02.2019 · F Kulagina 28.51, 20.12.2021; AUSA Traditional Hub leaderboard top 40.8/23.0',
  'внутренний ориентир хаба, не WR · AUSA 3"×4" leaderboard top 142.5/83; 2"×5" top 140.6/78 (классовые)':
    'in-app benchmark, not WR · AUSA 3"×4" leaderboard top 142.5/83; 2"×5" top 140.6/78 (class-based)',
  'внутренний ориентир хаба, не WR · WR IronMind Block 51.40/31.55 (Толонен 09.06.2018 / Робертс 13.05.2017; отдельный имплемент IronMind Block)':
    'in-app benchmark, not WR · WR IronMind Block 51.40/31.55 (Tolonen 09.06.2018 / Roberts 13.05.2017; a separate IronMind Block implement)',
  'IronMind WR: Толонен 51.40, 09.06.2018 · Ж Робертс 31.55, 13.05.2017 (live 2026-12-19; AUSA IronMind Block leaderboard top 46.49 Т. Меркл / 21.1 К. Пети — классовый, ниже WR; AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ)':
    'IronMind WR: Tolonen 51.40, 09.06.2018 · F Roberts 31.55, 13.05.2017 (live 2026-12-19; AUSA IronMind Block leaderboard top 46.49 T. Merkle / 21.1 K. Petit — class-based, below WR; AUSA-hosted Blockbuster Pinch Block PDF — a separate document)',
  'внутренний ориентир хаба, не WR · AUSA 2" Country Crush leaderboard top 220.4/132.5 (мастер; Myerscough 220.0; старое ~198 устарело)':
    'in-app benchmark, not WR · AUSA 2" Country Crush leaderboard top 220.4/132.5 (masters; Myerscough 220.0; the old ~198 is outdated)',
  'внутренний ориентир хаба, не WR · SSE (Staniewicz) Anvil ≠ Rogue Anvil; AUSA Rogue Anvil leaderboard top 117.9/90.7 (лидерборда SSE Anvil не найдено)':
    'in-app benchmark, not WR · SSE (Staniewicz) Anvil ≠ Rogue Anvil; AUSA Rogue Anvil leaderboard top 117.9/90.7 (no SSE Anvil leaderboard found)',
  'внутренний ориентир хаба, не WR · IronMind poundage No.3 = 280 lb ≈ 127.0 кг (оценка, не замер)':
    'in-app benchmark, not WR · IronMind poundage No.3 = 280 lb ≈ 127.0 kg (an estimate, not a measurement)',
  '% ориентира': '% of benchmark',
  ориентир: 'benchmark',

  // ── Кисть: handNote (assessArmliftHand) ──
  'Замерь размах кисти — цена толстого грифа зависит от руки':
    'Measure your hand span — the cost of a thick bar depends on the hand',
  'Размах <20 см — RT 60 мм / Saxon дорогие, щипок и Hub дешевле':
    'Span <20 cm — RT 60 mm / Saxon are costly, pinch and Hub are cheaper',
  'Размах >23 см — толстый гриф сидит, проверяй щипок и Hub': 'Span >23 cm — the thick bar fits, check pinch and Hub',
  'Рука средняя — скидок на антропометрию нет, бьём по силе':
    'Average hand — no anthropometry discounts, train strength',
  'Короткие пальцы относительно ладони — открытый хват дороже закрытого':
    'Short fingers relative to the palm — an open grip is harder than a closed one',
  'Hub малой рукой: следи за 5 подушечками на базе, не уходи в «ручку»':
    'Small hand on the Hub: watch all 5 fingertips on the base, do not slip into a "door handle"',
  'Короткий большой — широкий щипок дороже, сужай постановку': 'Short thumb — a wide pinch is harder, narrow the setup',

  // ── Условия замера (assessArmliftConditions) ──
  'Условия чистые — замер идёт в зачёт': 'Conditions are clean — the measurement counts',
  'Версия RT неизвестна — на рекордных весах вращение версий V1/V2 гуляет (замер тренировочный)':
    'RT version unknown — at record weights V1/V2 rotation varies (training-only measurement)',
  'RT V1 — на рекордах крутится иначе, чем V3 (замер тренировочный)':
    'RT V1 — spins differently at records than V3 (training-only measurement)',
  'RT V2 — на рекордах крутится иначе, чем V3 (замер тренировочный)':
    'RT V2 — spins differently at records than V3 (training-only measurement)',
  'Диски не калиброваны — вес спорный (AUSA: калиброванные или взвешенные)':
    'Plates are uncalibrated — the weight is disputable (AUSA: calibrated or weighed)',
  'Жидкий мел — запрещён IronMind, замер тренировочный':
    'Liquid chalk — forbidden by IronMind, training-only measurement',
  'Холодный зал/снаряд — хват плывёт раньше силы': 'Cold gym/implement — the grip fades before strength',

  // ── scorePlatform: фиксированная строка ──
  'Все попытки сорваны — занизить opener до 85%.': 'All attempts failed — lower the opener to 85%.',
};

const COND_PREFIX_RU = 'Замер тренировочный: ';
const COND_PREFIX_EN = 'Training-only measurement: ';
const INTERNAL_SUFFIX_RU = ' (внутренний ориентир, не WR)';
const INTERNAL_SUFFIX_EN = ' (in-app benchmark, not WR)';

/** Шаблоны движковых строк с числами: scorePlatform.note, holdCurveFor.note. */
const ARMLIFT_EN_TEMPLATES: ReadonlyArray<{ re: RegExp; en: (m: RegExpMatchArray) => string }> = [
  { re: /^Элита: (.+?)% WR\.$/, en: (m) => `Elite: ${m[1]}% WR.` },
  { re: /^Соревновательный уровень: (.+?)% WR\.$/, en: (m) => `Competitive level: ${m[1]}% WR.` },
  { re: /^База: (.+?)% WR — работать opener\.$/, en: (m) => `Base: ${m[1]}% WR — work on the opener.` },
  { re: /^Элита: (.+?)% ориентира\.$/, en: (m) => `Elite: ${m[1]}% of benchmark.` },
  { re: /^Соревновательный уровень: (.+?)% ориентира\.$/, en: (m) => `Competitive level: ${m[1]}% of benchmark.` },
  {
    re: /^База: (.+?)% ориентира — работать opener\.$/,
    en: (m) => `Base: ${m[1]}% of benchmark — work on the opener.`,
  },
  {
    re: /^Оба холда низкие \(макс (.+?)с, 70% (.+?)с\) — база хвата не набита, объём холдов$/,
    en: (m) => `Both holds are low (max ${m[1]} s, 70% ${m[2]} s) — grip base is underbuilt, add hold volume`,
  },
  {
    re: /^Пик плывёт \(макс (.+?)с\), база держит \((.+?)с\) — бей макс-серии и синглы$/,
    en: (m) => `Peak fades (max ${m[1]} s), base holds (${m[2]} s) — hit max sets and singles`,
  },
  {
    re: /^Пик есть \((.+?)с\), 70% сыплется \((.+?)с\) — длинные холды 30–60с и carries$/,
    en: (m) => `Peak is there (${m[1]} s), 70% crumbles (${m[2]} s) — long 30–60 s holds and carries`,
  },
  {
    re: /^Кривая целая \(макс (.+?)с, 70% (.+?)с\) — держи волну, рви пик$/,
    en: (m) => `Curve is intact (max ${m[1]} s, 70% ${m[2]} s) — hold the wave, sharpen the peak`,
  },
];

function templateOne(ru: string): string | null {
  for (const t of ARMLIFT_EN_TEMPLATES) {
    const m = t.re.exec(ru);
    if (m) return t.en(m);
  }
  return null;
}

function joinedEn(ru: string): string | null {
  const parts = ru.split(' · ');
  if (parts.length < 2) return null;
  const out: string[] = [];
  for (const p of parts) {
    const one = ARMLIFT_EN_DICT[p] ?? templateOne(p);
    if (one == null) return null;
    out.push(one);
  }
  return out.join(' · ');
}

/** Точный EN из словаря (fallback — исходный RU); для locale !== 'en' возвращается строка байт-в-байт. */
export function armliftEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return ARMLIFT_EN_DICT[ru] ?? ru;
}

/**
 * EN для строк с числами/составных строк движка: точный словарь, шаблоны score/curve,
 * префикс «Замер тренировочный: », суффикс «(внутренний ориентир, не WR)» и склейка через « · ».
 * Неизвестная строка → честный RU-fallback; RU-ветка байт-в-байт.
 */
export function armliftEnTemplate(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  const direct = ARMLIFT_EN_DICT[ru];
  if (direct !== undefined) return direct;

  if (ru.startsWith(COND_PREFIX_RU)) {
    const rest = ru.slice(COND_PREFIX_RU.length);
    const body = ARMLIFT_EN_DICT[rest] ?? joinedEn(rest) ?? templateOne(rest);
    if (body != null) return `${COND_PREFIX_EN}${body}`;
    return ru;
  }

  if (ru.endsWith(INTERNAL_SUFFIX_RU)) {
    const head = ru.slice(0, -INTERNAL_SUFFIX_RU.length);
    const body = ARMLIFT_EN_DICT[head] ?? templateOne(head);
    if (body != null) return `${body}${INTERNAL_SUFFIX_EN}`;
    return ru;
  }

  const joined = joinedEn(ru);
  if (joined != null) return joined;
  const templ = templateOne(ru);
  if (templ != null) return templ;
  return ru;
}
