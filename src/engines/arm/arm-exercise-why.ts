/**
 * arm-exercise-why.ts — «что / зачем / почему» для упражнений ARM
 * (армрестлинг и армлифтинг): паритет с BB-Auto / strength-sport-exercise-why.
 *
 * Источники контента (техника и методика, не медицинские числа):
 * - каталог ARM (`src/core/exercise-catalog-arm.ts`: name / targetMuscle / technique / comments);
 * - практика армрестлинга и армлифтинга (без выдуманных нормативов и доз);
 * - где в каталоге/доках уже стоит проверенный PMID — он указан в `source` строки.
 *
 * Модуль отвечает на три вопроса для каждого упражнения:
 *   what — что развивает; why — зачем оно в плане ARM; mistakes — типовая ошибка.
 */
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { ARM_EXERCISE_EXPANSION } from './arm-exercise-expansion';
import { ARM_EXERCISES_EN, armExerciseLocale, type ArmLocale } from './arm-exercises-en';

export interface ArmExerciseWhy {
  id: string;
  /** Что развивает упражнение. */
  what: string;
  /** Зачем оно в плане армрестлинга/армлифтинга. */
  why: string;
  /** Типичная техническая ошибка. */
  mistakes: string;
  /** Источник методики/техники (каталог ARM, практика или проверенный PMID). */
  source?: string;
  /** 2–5 коротких технических подсказок (из technique/comments каталога ARM). */
  cues: string[];
  /** Темп/акценты из флагов каталога (пауза/пик/растянутая фаза). */
  tempo?: string;
  /** Практика прогрессии (ArmProgress, Level 5) из arm-methodology. */
  progression?: string;
  /** Короткая метка растянутой фазы (если stretchPhase в каталоге). */
  stretch?: string;
  /** Короткая метка пикового сокращения (если peakContraction в каталоге). */
  peak?: string;
}

type WhyRow = [what: string, why: string, mistakes: string];

const WHY: Record<string, WhyRow> = {
  // ——— кисть: cup и разгибание ———
  wrist_curl_belt: [
    'Сила сгибателей кисти (cup) с акцентом на хват пальцами через ремень',
    'Cup-вектор: закрутка и удержание кисти в атаке и защите, специфика ремня на фалангу',
    'Кисть проваливается, ремень соскальзывает с фаланги, локоть разогнут',
  ],
  wrist_curl_bb: [
    'Сгибатели кисти и сила хвата в сгибании — база cup',
    'Основной объём cup-вектора для топролла и защиты кистью',
    'Читинг корпусом и предплечьем, неполная амплитуда, провал кисти в разгибание',
  ],
  wrist_curl_db: [
    'Односторонняя сила сгибателей кисти',
    'Добить отстающую руку и убрать асимметрию cup-вектора',
    'Разворот корпуса, рывок, кисть уходит в сторону',
  ],
  wrist_ext_bb: [
    'Разгибатели кисти и предплечья',
    'Баланс flex/ext и профилактика локтя, высокоповторный объём для разгибателей',
    'Слишком тяжёлый вес и отказ, локти в стороны, рывки',
  ],
  riser_lift: [
    'Rising: сила пальцев и разгибателей кисти на вертикальной ручке',
    'Rising-вектор: держать кисть над соперником и выигрывать старт',
    'Тянуть рукой и корпусом вместо пальцев, кисть заваливается, ремень не той стороной',
  ],
  wrist_roller: [
    'Выносливость сгибателей/разгибателей и вращателей предплечья',
    'Насос предплечий и рабочая ёмкость кисти для длинных боёв',
    'Работа одними плечами, вращение в пол-оборота, потеря контроля веса',
  ],
  ulnar_dev: [
    'Локтевые девиаторы кисти',
    'Удержание кисти в ulnar-позиции (cup и защита от разворота)',
    'Корпус раскачивается, амплитуда за счёт предплечья, нет паузы',
  ],
  radial_dev: [
    'Лучевые девиаторы кисти',
    'Radial-позиция кисти для старта, hook-зацепа и контроля угла',
    'Рывковое движение, слишком большой вес, разворот плеча',
  ],
  // ——— пронация / супинация ———
  pronation_cable: [
    'Пронаторы предплечья (вращение внутрь)',
    'Топролл: пронация забирает кисть соперника в атаке и держит линию',
    'Движение плечом и корпусом вместо вращения предплечья, локоть отрывается, слишком резкий вес',
  ],
  pronation_sledge: [
    'Пронаторы и плотность сухожилия на рычаге',
    'Микро-диапазон пронации под нагрузкой — запас прочности для топролла',
    'Маховое движение, большая амплитуда, расслабление хвата на рычаге',
  ],
  pronation_pulses: [
    'Пронаторы и сухожильная выносливость (пульсы)',
    'Tendon conditioning: адаптация сухожилия к повторной пронационной нагрузке',
    'Слишком большой вес, быстрые рывки, работа через боль',
  ],
  pronation_strap: [
    'Пронаторы в положении стола через сопротивление ремня',
    'Перенос пронации в стартовый вектор борьбы на столе',
    'Локоть не на столе, тяга плечом, кисть выскальзывает из ремня',
  ],
  supination_cable: [
    'Супинаторы предплечья и тяга локтя к бедру',
    'Hook: супинация с drag к бедру — зацеп и тяга соперника вниз-в сторону',
    'Тяга рукой без супинации, локоть уходит от корпуса, старт из пронации',
  ],
  supination_hammer: [
    'Супинаторы предплечья (молоток/рычаг)',
    'Hook support: сила супинации для удержания крюка на столе',
    'Вращение плечом, слишком быстрый темп, потеря контроля локтя',
  ],
  indian_clubs: [
    'Пронаторы/супинаторы и подвижность лучезапястного сустава',
    'Лёгкая высокоповторная работа: разогрев, баланс pron/sup и кровоток',
    'Большие булавы, работа на усталости, потеря ритма',
  ],
  lever_top: [
    'Статическая сила пронаторов/супинаторов в удержании рычага',
    'Удержание линии кисти в старте и в проигрышной позиции (static hold)',
    'Рычаг опускается до вертикали, нет фиксации, слишком тяжёлый рычаг',
  ],
  // ——— сгибатели локтя ———
  hammer_curl_thick: [
    'Брахиалис и сгибатели локтя на толстом грифе',
    'Мощный сгибатель локтя как «подъём» в зацепе; хват толстого грифа',
    'Раскачка корпусом, разворот кисти, потеря нейтрального хвата',
  ],
  hammer_belt: [
    'Брахиалис и сила кисти через ремень на фалангу',
    'Специфичный молот в позиции стола: сгибание локтя и фиксация кисти',
    'Кисть не фиксирована, локоть разогнут, тяга корпусом вместо сгибателя',
  ],
  reverse_ez_curl: [
    'Брахиорадиалис и разгибатели кисти',
    'Пронированный хват: сила верхней руки в топролле и защита от сгибания',
    'Читинг спиной, неполная амплитуда, кисть заваливается внутрь',
  ],
  incline_curl_db: [
    'Сгибатели локтя в растянутой позиции (акцент на длинную головку условный)',
    'Растянутая позиция бицепса и объём сгибателя локтя для hook и зацепа',
    'Плечо поднимается от скамьи, рывок телом, чрезмерная амплитуда в плече',
  ],
  preacher_curl_db: [
    'Сгибатели локтя в укороченной позиции (акцент на короткую головку условный)',
    'Изоляция сгибателя без читинга: сила зацепа и контроль локтя',
    'Подрыв тазом, отрыв локтей от подушки, неполное разгибание',
  ],
  zottman_curl: [
    'Сгибатели локтя и предплечья: супинация вверх, пронация вниз',
    'Двойной вектор: бицепс и брахиорадиалис плюс контроль кисти',
    'Вращение только кистью без локтя, махи, слишком быстрый эксцентрик',
  ],
  preacher_hammer: [
    'Брахиалис в строгой изоляции',
    'Строгая сила сгибателя локтя без помощи корпуса',
    'Оторванный локоть, читинг плечом, неполная амплитуда',
  ],
  incline_hammer: [
    'Брахиалис и сгибатель локтя в растянутой позиции',
    'Растянутый молот: сила зацепа из проигрышной позиции руки',
    'Плечо уходит вперёд, рывковый темп, потеря нейтрального хвата',
  ],
  // ——— боковое давление ———
  side_press_cable: [
    'Боковое давление: плечо, сгибатель локтя и кисть в боковом векторе',
    'Спортивная специфика бокового давления — атака и защита в side-плане',
    'Работа у отказа и резкая прогрессия нагрузки, разгибание кисти, локоть не на высоте стола — риск плеча',
  ],
  side_press_table: [
    'Изометрическая сила бокового давления',
    'Безопасная альтернатива блоку: статика бокового вектора без свободного веса',
    'Срыв в динамику, задержка дыхания, слишком длинный подход',
  ],
  // ——— back pressure ———
  lat_drag_belt: [
    'Широчайшие и back pressure через тягу ремнём к запястью',
    'Back pressure: затягивать соперника к себе и ломать его линию',
    'Тяга руками без спины, наклон корпуса, ремень сползает с запястья',
  ],
  row_strap_hip: [
    'Широчайшие и тяга к бедру (drag)',
    'Hook drag: вектор тяги к карману/бедру в hook-технике',
    'Локоть уходит в сторону, тяга от поясницы, слишком быстрый темп',
  ],
  landmine_row_under: [
    'Широчайшие и супинация в тяге лэндмайн',
    'Rising back pressure: связка супинации и тяги для подъёма линии',
    'Корпус разворачивается, хват пронируется, неполная амплитуда',
  ],
  // ——— плечо ———
  internal_rotation_band: [
    'Внутренние ротаторы плеча (резина)',
    'Баланс ротаторной манжеты: у армрестлеров внутренние ротаторы и так доминируют',
    'Большой вес и отказ, разворот корпуса, резкий темп',
  ],
  external_rotation_band: [
    'Наружные ротаторы плеча (резина)',
    'ER:IR-баланс: внешняя ротация отстаёт у армрестлеров; работа низкого риска, но эффект на ER:IR не доказан',
    'Компенсация корпусом и лопаткой, тяжёлая резина, отказ',
  ],
  table_pushdown_iso: [
    'Изометрическое боковое давление и фиксация кисти',
    'Статика в стартовом векторе стола — контроль оси без динамической перегрузки',
    'Работа на максимальном весе, локоть сползает, гаснет линия кисть-локоть-плечо',
  ],
  hook_drag_cable: [
    'Брахиалис, кисть и супинация в тяге на себя',
    'Hook: супинация и тяга на себя, имитация hook-зацепа',
    'Тяга без супинации, локоть от корпуса, рывок корпусом',
  ],
  // ——— кор ———
  anti_rotation_hold: [
    'Антиротация кора и стабильность корпуса',
    'Кор-якорь: не давать корпусу разворачиваться и терять ось в борьбе',
    'Корпус разворачивается за тросом, прогиб в пояснице, задержка дыхания',
  ],
  // ——— армлифтинг: support / pinch / crush ———
  rolling_thunder: [
    'Хват поддержка (support grip) на толстой вращающейся ручке',
    'Классика армлифтинга Rolling Thunder: удержание толстой вращающейся ручки без лямок',
    'Лямки или разнохват, срыв хвата из-за спешки, кисть раскрывается вместо обхвата',
  ],
  apollon_axle: [
    'Хват поддержка и тяга с толстого грифа 51 мм (Axle)',
    'Apollon Axle — армлифтинг-снаряд и тренировка хвата без лямок; вес меньше обычной тяги',
    'Разнохват или лямки, разгибание кисти, попытка тянуть обычный рабочий вес',
  ],
  saxon_bar: [
    'Хват щипок (pinch) двумя руками на Saxon Bar',
    'Щипок — соревновательный навык армлифтинга и контроль большого пальца и ладоней',
    'Хват «в горсть», большой палец поверх, срыв темпа',
  ],
  hub_pinch: [
    'Щипок за хаб (hub pinch) и сила большого пальца',
    'Hub — армлифтинг-снаряд на щипок; укрепляет большой палец для захватов',
    'Захват всей ладонью, помощь второй рукой, рывок без фиксации',
  ],
  plate_pinch_hold: [
    'Щипковая выносливость и статика большого пальца',
    'Pinch endurance: держать блины и снаряд в щипке длительное время',
    'Блины скользят и расходятся, нет фиксации, слишком короткая пауза',
  ],
  coc_gripper: [
    'Хват дробление (crush) и сила сжатия',
    'CoC — эталон прогрессии crush-хвата; сила зажима кисти в борьбе',
    'Неполное закрытие ручек, читинг запястьем, слишком частый максимум',
  ],
  silver_bullet_hold: [
    'Статический crush-хват на удержании эспандера с патроном',
    'Crush hold: удержание сжатия CoC на время — выносливость зажима',
    'Пружина разжимается, кисть провисает, неправильная постановка патрона',
  ],
  farmer_walk_fat: [
    'Хват поддержка на толстых ручках, кор и ноги',
    'Функциональная переноска: support-хват и кор под нагрузкой',
    'Сутулость, семенящие шаги, потеря хвата из-за спешки',
  ],
  fat_gripz_curl: [
    'Сгибатели локтя и хват на толстых накладках',
    'Доступный старт армлифтинга: хват и бицепс без спецснаряда',
    'Раскачка, тонкий хват накладок, неполная амплитуда',
  ],
  towel_pullup: [
    'Хват на полотенце, широчайшие и брахиорадиалис',
    'Bodyweight-тяга: support/crush-хват и back-сила без свободного веса',
    'Лямки, раскачка, неполный вис и подъём',
  ],
  fat_bar_deadlift: [
    'Хват поддержка и тяга с толстого грифа 50 мм',
    'Axle lite: готовит хват к толстому грифу, если нет акселя',
    'Лямки или разнохват, округление спины, разгибание кисти',
  ],
  pinch_block_80: [
    'Двуручный щипок на блоке 80 мм',
    'Замена Saxon Bar для щипка при отсутствии снаряда',
    'Хват всей ладонью, перекос блока, нет паузы в верхней точке',
  ],
  excalibur_handle: [
    'Support-хват на вращающейся ручке 50 мм',
    'Вариант Rolling Thunder с ручкой 50 мм: контроль вращения и хвата',
    'Слишком тяжёлый старт, потеря обхвата, рывок вместо тяги',
  ],
  little_big_horn: [
    'Щипок на конусе 76-50 мм (horn pinch)',
    'Конусный снаряд: щипок и удержание на сужающейся поверхности',
    'Соскальзывание из-за слишком широкого хвата, нет фиксации, помощь второй рукой',
  ],
  coc_trainer: [
    'Базовый crush-хват (CoC Trainer)',
    'Первый уровень лестницы CoC: техника полного закрытия',
    'Гонка за уровнями, неполное закрытие, читинг запястьем',
  ],
  coc_no1: [
    'Crush-хват среднего уровня (CoC No.1)',
    'Ступень лестницы CoC: база crush-силы для борьбы и армлифтинга',
    'Неполное закрытие, работа только одной рукой, пренебрежение восстановлением',
  ],
  coc_no1_5: [
    'Crush-хват продвинутого уровня (CoC No.1.5)',
    'Промежуточная ступень CoC для прогрессии crush-силы',
    'Работа через боль, рваный темп, неполное закрытие',
  ],
  coc_no2: [
    'Соревновательный crush-хват (CoC No.2)',
    'Competitive-уровень crush-хвата: сильный зажим кисти',
    'Частые максимумы, неполное закрытие, потеря техники на усталости',
  ],
  finger_containment_band: [
    'Контроль пальцев (containment) и сила разведения против резины',
    'Containment: не дать сопернику распахнуть пальцы и сорвать захват',
    'Пальцы распахиваются, резина слетает, корпус помогает движению',
  ],
  wrist_curl_behind: [
    'Сгибатели кисти в положении стоя со штангой за спиной',
    'Behind-back cup: вариант cup-объёма без скамьи, другой угол локтя',
    'Прогиб корпуса, штанга далеко от тела, неполная амплитуда',
  ],
  hammer_rope_cable: [
    'Брахиалис и сгибатели локтя на канате',
    'Молот на блоке: стабильная нагрузка на брахиалис без свободного веса',
    'Локти расходятся, корпус раскачивается, неполное сгибание',
  ],
  reverse_curl_cable: [
    'Брахиорадиалис и разгибатели кисти на блоке',
    'Пронированный вектор в блоке: контроль нагрузки и защита кисти',
    'Подъём плечом, рывок, разворот кисти в супинацию',
  ],
  side_belt_table: [
    'Боковое давление через ремень на столе',
    'Safe side: вектор борьбы без блока — меньше риска для плеча',
    'Срыв в динамику, потеря оси кисть-локоть-плечо, работа на максимуме',
  ],
  cup_to_little: [
    'Сгибатели кисти с направлением к мизинцу (РН)',
    'Вариант cup по Кузнецову (to_little) под свою технику',
    'Кисть уходит в сторону, локоть не зафиксирован, рывковый темп',
  ],
  cup_to_thumb: [
    'Сгибатели кисти с направлением к большому пальцу (РН)',
    'Вариант cup по Кузнецову (to_thumb) под свою технику',
    'Разворот предплечья, неполная амплитуда, потеря контроля кисти',
  ],
  pron_high_strap: [
    'Пронаторы на предельном вращении через ремень (high-torque)',
    'Высокий пронационный момент для топролла и старта',
    'Рывок всем телом, локоть отрывается, прогрессия весом без контроля',
  ],
  sup_high_strap: [
    'Супинаторы на предельном вращении через ремень (high-torque)',
    'High-torque hook: сила супинации в зацепе',
    'Вращение плечом, потеря локтя-якоря, слишком резкий старт',
  ],
  ulnar_dev_heavy: [
    'Силовая выносливость локтевых девиаторов',
    'Тяжёлый ulnar-вектор для удержания кисти в борьбе',
    'Читинг корпусом, короткая амплитуда, потеря паузы',
  ],
  radial_dev_heavy: [
    'Силовая выносливость лучевых девиаторов',
    'Тяжёлый radial-вектор для hook-зацепа и контроля кисти',
    'Рывок, слишком большой вес, работа через плечо',
  ],
  country_crush_2: [
    'Двуручный щипок на блоке 2″ (Country Crush)',
    'ArmliftingUSA-снаряд: щипок 2″ как соревновательная замена Saxon',
    'Хват в горсть, блок перекашивается, нет фиксации',
  ],
  country_crush_3: [
    'Широкий щипок на блоке 3″ (Monster Crush)',
    'Широкий щипок — отдельный навык армлифтинга и сила большого пальца',
    'Слишком узкий хват, потеря большого пальца, рывок',
  ],
  grandfather_clock: [
    'Support-хват на вертикальной трубе без вращения',
    'Армлифтинг-снаряд: удержание вертикальной трубы doh-хватом',
    'Проворот кисти, срыв хвата, наклон корпуса',
  ],
  raptor_3: [
    'Support-хват на толстом 3″ снаряде Raptor',
    'Толстый хват: цена ошибки в обхвате на соревновательном снаряде',
    'Обхват не закрыт, потеря большого пальца, рывковый старт',
  ],
  inch_dumbbell: [
    'Support-хват и стабильность на классической гантели Inch',
    'Thomas Inch — историческая классика армлифтинга, толстая ручка и центр тяжести',
    'Лямки, слишком быстрый подъём, потеря контроля из-за вращения гантели',
  ],
  wrist_wrench_60: [
    'Support-хват на вращающейся ручке 60 мм (Wrist Wrench)',
    'Армлифтинг-снаряд, близкий к Rolling Thunder: контроль вращения и хвата',
    'Потеря обхвата, рывок, неправильная ширина хвата',
  ],
  euro_pinch_2h: [
    'Двуручный щипок евро-пластин (Euro Pinch)',
    'Соревновательный формат щипка двумя руками в армлифтинге',
    'Перекос пластин, хват в горсть, отсутствие фиксации',
  ],
  blockbuster_pinch: [
    'Щипок на блоке 2 3/8″ (Blockbuster Pinch)',
    'GripSport-снаряд: щипок большого пальца и ладони',
    'Соскальзывание блока, хват всей ладонью, нет паузы',
  ],
  anvil_hub: [
    'Hub-щипок на наковальне Rogue Anvil',
    'Вариант hub-снаряда для силы большого пальца и щипка',
    'Захват за края, помощь корпусом, рывок',
  ],
  flask_1h: [
    'Односторонний support-хват на вращающемся снаряде Flask',
    'Армлифтинг-снаряд одной рукой: контроль вращения и выносливость хвата',
    'Помощь второй рукой, потеря обхвата, слишком тяжёлый старт',
  ],
  napalm_handle_60: [
    'Support-хват на вращающейся ручке 60 мм (Napalm Nightmare)',
    'Армлифтинг-снаряд: rolling-хват, опционально thumbless',
    'Нестабильный хват, рывок, потеря большого пальца при thumbless',
  ],
  sledge_choke: [
    'Статическая пронация кисти в удержании кувалды (choke)',
    'GripTopz-снаряд: удержание кувалды горизонтально, пронационный момент',
    'Рычаг опускается, хват не у конца, помощь плечом',
  ],
  // ——— PRO-PLAN: разгибатели, kingsmove, rising, containment, hook, side/back ———
  wrist_ext_db: [
    'Разгибатели кисти одной рукой',
    'Баланс flex/ext и профилактика локтя, доступный объём для разгибателей',
    'Рывки, слишком тяжёлая гантель, неполная амплитуда',
  ],
  wrist_ext_band: [
    'Разгибатели кисти с резиной',
    'Домашний экстензорный минимум: ежедневная лёгкая работа без отказа',
    'Работа в отказ, рывок, резина тянет кисть в сторону',
  ],
  kingsmove_wrist_back: [
    'Разгибатели кисти в kingsmove-стейте (кисть назад)',
    'Kingsmove: держать кисть в разгибании и не дать руке распахнуться',
    'Кисть проваливается в сгибание, рука распахивается, нет фиксации',
  ],
  kingsmove_hold_iso: [
    'Изометрическая сила разгибателей кисти в kingsmove-позиции',
    'Kingsmove-изометрия без блока — контроль позиции, безопаснее при боли локтя',
    'Локоть не на подушке, рука распахивается, слишком долгий подход',
  ],
  riser_lift_db: [
    'Rising: сила пальцев и разгибателей кисти с гантелью',
    'Доступный вариант riser без ремня — держать линию кисти над соперником',
    'Захват всей ладонью, кисть заваливается, гантель уходит вперёд',
  ],
  rising_hold_iso: [
    'Изометрическое rising-удержание пальцами',
    'Rising-статика: держать линию кисти на старте и в обороне',
    'Кисть уходит ниже линии локтя, пальцы раскрываются, корпус помогает',
  ],
  finger_containment_hold: [
    'Изометрический containment пальцев',
    'База обороны: не дать сопернику распахнуть пальцы и сорвать захват',
    'Пальцы раскрываются, резина слетает, плечо поднимается',
  ],
  scott_hook_curl: [
    'Супинаторы и сгибатель локтя в хук-угле',
    'Hook-специфика: изоляция сгибателя и супинации как в крюке на столе',
    'Подрыв корпусом, неполная супинация, отрыв локтя от подушки',
  ],
  hook_hold_iso: [
    'Изометрия супинаторов и кисти в тяге к бедру',
    'Hook drag-статика без напарника: удержание зацепа и тяги к бедру',
    'Тяга плечом, кисть выскальзывает, нет супинации',
  ],
  side_press_db_bench: [
    'Боковое давление с гантелью на скамье',
    'Безопаснее блока: свободный вес и скамья, ниже риск для плеча',
    'Слишком тяжёлая гантель, отказ, локоть не на высоте стола',
  ],
  side_hold_iso_pulley: [
    'Изометрическое боковое удержание на блоке',
    'Контроль оси в боковом векторе с меньшим риском, чем динамика на блоке',
    'Максимальный вес, потеря оси, срыв в динамику',
  ],
  back_pressure_low_row: [
    'Широчайшие и back pressure в позиции стола',
    'Back pressure без напарника: вектор тяги как в топролл-старте',
    'Тяга через поясницу, корпус разворачивается, ремень не на запястье',
  ],
  back_hold_table_iso: [
    'Изометрическая тяга широчайших (back pressure)',
    'Back-статика: держать локоть у корпуса и тянуть соперника к себе',
    'Локоть уходит в сторону, корпус откидывается, нет фиксации',
  ],
  machine_wrist_curl: [
    'Сгибатели кисти в тренажёре',
    'Зальный cup без свободного веса — старт для новичков',
    'Неполная амплитуда, слишком быстрый темп, отрыв предплечья от упора',
  ],
  machine_reverse_curl: [
    'Брахиорадиалис и разгибатели кисти в тренажёре',
    'Доступный объём для брахиорадиалиса и экстензоров в любом зале',
    'Рывок, разворот кисти, неполная амплитуда',
  ],
  press_chain_pushdown: [
    'Трицепс и жимовая цепь в боковом векторе давления',
    'Press-сила: трицепс и боковое давление (школа Акимова)',
    'Локоть не фиксирован, корпус помогает, слишком быстрый темп',
  ],
  kettlebell_hold: [
    'Support-хват и выносливость удержания гири',
    'Support-удержание без спецснаряда — гиря есть в любом зале',
    'Плечо зажато, кисть раскрывается, задержка дыхания',
  ],
  bodyweight_dead_hang: [
    'Support-выносливость хвата в висе на полотенце',
    'Bodyweight-вариант без инвентаря: хват и выносливость',
    'Соскальзывание, раскачка, неполный хват полотенца',
  ],
  thumb_opposition_band: [
    'Оппозиция и отведение большого пальца, мобильность сустава',
    'Подготовка большого пальца к щипковым снарядам армлифтинга',
    'Рывок, слишком тугая резина, неполная амплитуда',
  ],
};

/** EN-перевод WHY-таблицы (94 базовых упражнения); expansion добирается шаблонами ниже. */
const WHY_EN: Record<string, WhyRow> = {
  // ——— wrist: cup and extension ———
  wrist_curl_belt: [
    'Wrist flexor strength (cup) with emphasis on finger grip through a strap',
    'Cup vector: wrist wrap and hold in attack and defense, specific to a strap over the phalanx',
    'Wrist collapses, strap slips off the phalanx, elbow is extended',
  ],
  wrist_curl_bb: [
    'Wrist flexors and curling grip strength — the cup base',
    'Main cup-vector volume for the toproll and wrist defense',
    'Cheating with the torso and forearm, partial range, wrist collapsing into extension',
  ],
  wrist_curl_db: [
    'One-sided wrist flexor strength',
    'Bring up the lagging arm and remove cup-vector asymmetry',
    'Torso rotation, jerking, wrist drifting to the side',
  ],
  wrist_ext_bb: [
    'Wrist and forearm extensors',
    'Flex/ext balance and elbow injury prevention, high-rep volume for the extensors',
    'Too heavy and to failure, elbows flaring, jerking',
  ],
  riser_lift: [
    'Rising: finger and wrist extensor strength on a vertical handle',
    'Rising vector: keep the wrist above the opponent and win the start',
    'Pulling with the arm and torso instead of the fingers, wrist collapsing, strap on the wrong side',
  ],
  wrist_roller: [
    'Flexor/extensor and forearm rotator endurance',
    'Forearm pump and wrist work capacity for long matches',
    'Working with the shoulders only, half-turn rotation, losing control of the weight',
  ],
  ulnar_dev: [
    'Ulnar deviators of the wrist',
    'Holding the wrist in the ulnar position (cup and defense against turning)',
    'Torso swaying, range coming from the forearm, no pause',
  ],
  radial_dev: [
    'Radial deviators of the wrist',
    'Radial wrist position for the start, hook engagement and angle control',
    'Jerky movement, too much weight, shoulder rotating',
  ],
  // ——— pronation / supination ———
  pronation_cable: [
    'Forearm pronators (inward rotation)',
    'Toproll: pronation takes the opponent’s wrist in attack and holds the line',
    'Moving with the shoulder and torso instead of forearm rotation, elbow lifting, weight too abrupt',
  ],
  pronation_sledge: [
    'Pronators and tendon density on a lever',
    'Micro-range pronation under load — a durability reserve for the toproll',
    'Swinging, large range, relaxing the grip on the lever',
  ],
  pronation_pulses: [
    'Pronators and tendon endurance (pulses)',
    'Tendon conditioning: adapting the tendon to repeated pronation load',
    'Too much weight, fast jerks, training through pain',
  ],
  pronation_strap: [
    'Pronators in table position against strap resistance',
    'Transferring pronation into the starting vector of table wrestling',
    'Elbow not on the table, pulling with the shoulder, wrist slipping out of the strap',
  ],
  supination_cable: [
    'Forearm supinators and elbow drag to the hip',
    'Hook: supination with a drag to the hip — hooking and pulling the opponent down and to the side',
    'Pulling with the arm without supination, elbow drifting from the torso, starting from pronation',
  ],
  supination_hammer: [
    'Forearm supinators (hammer/lever)',
    'Hook support: supination strength to hold the hook at the table',
    'Rotating with the shoulder, tempo too fast, losing elbow control',
  ],
  indian_clubs: [
    'Pronators/supinators and wrist mobility',
    'Light high-rep work: warm-up, pron/sup balance and blood flow',
    'Heavy clubs, working while fatigued, losing rhythm',
  ],
  lever_top: [
    'Static strength of pronators/supinators holding a lever',
    'Holding the wrist line at the start and in a losing position (static hold)',
    'Lever dropping to vertical, no lock, lever too heavy',
  ],
  // ——— elbow flexors ———
  hammer_curl_thick: [
    'Brachialis and elbow flexors on a thick bar',
    'Powerful elbow flexor as the “lift” in the hook; thick-bar grip',
    'Swinging the torso, rotating the wrist, losing the neutral grip',
  ],
  hammer_belt: [
    'Brachialis and wrist strength through a strap over the phalanx',
    'Specific hammer in table position: elbow flexion and wrist lock',
    'Wrist not locked, elbow extended, pulling with the torso instead of the flexor',
  ],
  reverse_ez_curl: [
    'Brachioradialis and wrist extensors',
    'Pronated grip: upper-arm strength in the toproll and defense against curling',
    'Cheating with the back, partial range, wrist collapsing inward',
  ],
  incline_curl_db: [
    'Elbow flexors in a stretched position (long-head emphasis is conditional)',
    'Stretched biceps position and elbow flexor volume for the hook and hook engagement',
    'Shoulder lifting off the bench, jerking with the body, excessive shoulder range',
  ],
  preacher_curl_db: [
    'Elbow flexors in a shortened position (short-head emphasis is conditional)',
    'Flexor isolation without cheating: hook strength and elbow control',
    'Hipping up, elbows lifting off the pad, incomplete extension',
  ],
  zottman_curl: [
    'Elbow flexors and forearms: supination up, pronation down',
    'Double vector: biceps and brachioradialis plus wrist control',
    'Rotating with the wrist only without the elbow, swinging, eccentric too fast',
  ],
  preacher_hammer: [
    'Brachialis in strict isolation',
    'Strict elbow flexor strength without help from the torso',
    'Elbow lifting, cheating with the shoulder, partial range',
  ],
  incline_hammer: [
    'Brachialis and elbow flexor in a stretched position',
    'Stretched hammer: hook strength from a losing arm position',
    'Shoulder drifting forward, jerky tempo, losing the neutral grip',
  ],
  // ——— side pressure ———
  side_press_cable: [
    'Side pressure: shoulder, elbow flexor and wrist in the side vector',
    'Sport-specific side pressure — attack and defense in the side plane',
    'Training to failure and sharp load progression, wrist extension, elbow below table height — shoulder risk',
  ],
  side_press_table: [
    'Isometric side pressure strength',
    'A safe alternative to the cable: side-vector isometrics without free weight',
    'Breaking into dynamic movement, holding the breath, set too long',
  ],
  // ——— back pressure ———
  lat_drag_belt: [
    'Lats and back pressure through a strap pull to the wrist',
    'Back pressure: pulling the opponent toward yourself and breaking their line',
    'Pulling with the arms without the back, torso leaning, strap sliding off the wrist',
  ],
  row_strap_hip: [
    'Lats and row to the hip (drag)',
    'Hook drag: pull vector to the pocket/hip in hook technique',
    'Elbow drifting out, pulling from the lower back, tempo too fast',
  ],
  landmine_row_under: [
    'Lats and supination in the landmine row',
    'Rising back pressure: combining supination and pulling to raise the line',
    'Torso rotating, grip pronating, partial range',
  ],
  // ——— shoulder ———
  internal_rotation_band: [
    'Shoulder internal rotators (band)',
    'Rotator cuff balance: in armwrestlers the internal rotators already dominate',
    'Heavy weight and failure, torso rotation, abrupt tempo',
  ],
  external_rotation_band: [
    'Shoulder external rotators (band)',
    'ER:IR balance: external rotation lags behind in armwrestlers; low-risk work, but the effect on ER:IR is not proven',
    'Compensating with the torso and shoulder blade, heavy band, training to failure',
  ],
  table_pushdown_iso: [
    'Isometric side pressure and wrist lock',
    'Isometric in the table starting vector — axis control without dynamic overload',
    'Working at maximum weight, elbow creeping, wrist–elbow–shoulder line fading',
  ],
  hook_drag_cable: [
    'Brachialis, wrist and supination in a pull toward yourself',
    'Hook: supination and pull toward yourself, mimicking hook engagement',
    'Pulling without supination, elbow away from the torso, jerking with the body',
  ],
  // ——— core ———
  anti_rotation_hold: [
    'Core anti-rotation and torso stability',
    'Core anchor: preventing the torso from rotating and losing the axis in a match',
    'Torso rotating with the cable, lower-back arch, holding the breath',
  ],
  // ——— armlifting: support / pinch / crush ———
  rolling_thunder: [
    'Support grip on a thick rotating handle',
    'Armlifting classic Rolling Thunder: holding a thick rotating handle without straps',
    'Straps or a mixed grip, grip failing due to rushing, hand opening instead of wrapping',
  ],
  apollon_axle: [
    'Support grip and pulling with a thick 51 mm bar (Axle)',
    'Apollon Axle — an armlifting implement and strap-free grip training; weight is lower than a regular pull',
    'Mixed grip or straps, wrist extension, trying to pull a regular working weight',
  ],
  saxon_bar: [
    'Two-hand pinch grip on the Saxon Bar',
    'Pinch is a competitive armlifting skill and control of the thumb and palms',
    'Scooping grip, thumb over the top, losing tempo',
  ],
  hub_pinch: [
    'Hub pinch and thumb strength',
    'Hub — an armlifting pinch implement; strengthens the thumb for grips',
    'Full-palm grab, help from the other hand, jerking without a lock',
  ],
  plate_pinch_hold: [
    'Pinch endurance and thumb isometrics',
    'Pinch endurance: holding plates and an implement in a pinch for a long time',
    'Plates sliding and separating, no lock, pause too short',
  ],
  coc_gripper: [
    'Crush grip and squeezing strength',
    'CoC is the reference crush-grip progression; hand squeeze strength in a match',
    'Not closing the handles fully, cheating with the wrist, maximum attempts too often',
  ],
  silver_bullet_hold: [
    'Static crush grip holding a gripper with a pin',
    'Crush hold: holding a CoC squeeze for time — squeeze endurance',
    'Spring opening, wrist sagging, pin placed incorrectly',
  ],
  farmer_walk_fat: [
    'Support grip on thick handles, core and legs',
    'Functional carry: support grip and core under load',
    'Slouching, shuffling steps, losing the grip due to rushing',
  ],
  fat_gripz_curl: [
    'Elbow flexors and grip on thick sleeves',
    'An accessible armlifting start: grip and biceps without special equipment',
    'Swinging, thin grip on the sleeves, partial range',
  ],
  towel_pullup: [
    'Towel grip, lats and brachioradialis',
    'Bodyweight pull: support/crush grip and back strength without free weight',
    'Straps, swinging, incomplete hang and pull-up',
  ],
  fat_bar_deadlift: [
    'Support grip and pull with a thick 50 mm bar',
    'Axle lite: prepares the grip for a thick bar if there is no Axle',
    'Straps or mixed grip, rounded back, wrist extension',
  ],
  pinch_block_80: [
    'Two-hand pinch on an 80 mm block',
    'Saxon Bar substitute for pinch when the implement is unavailable',
    'Full-palm grab, block tilting, no pause at the top',
  ],
  excalibur_handle: [
    'Support grip on a 50 mm rotating handle',
    'Rolling Thunder variation with a 50 mm handle: rotation and grip control',
    'Start too heavy, losing the wrap, jerking instead of pulling',
  ],
  little_big_horn: [
    'Pinch on a 76-50 mm cone (horn pinch)',
    'Cone implement: pinch and hold on a tapering surface',
    'Slipping due to too wide a grip, no lock, help from the other hand',
  ],
  coc_trainer: [
    'Basic crush grip (CoC Trainer)',
    'First level of the CoC ladder: full-close technique',
    'Racing through levels, incomplete close, cheating with the wrist',
  ],
  coc_no1: [
    'Intermediate crush grip (CoC No.1)',
    'A step on the CoC ladder: base crush strength for a match and armlifting',
    'Incomplete close, training only one hand, neglecting recovery',
  ],
  coc_no1_5: [
    'Advanced crush grip (CoC No.1.5)',
    'Intermediate CoC step for crush-strength progression',
    'Training through pain, erratic tempo, incomplete close',
  ],
  coc_no2: [
    'Competitive crush grip (CoC No.2)',
    'Competitive-level crush grip: strong hand squeeze',
    'Frequent maximum attempts, incomplete close, losing technique under fatigue',
  ],
  finger_containment_band: [
    'Finger control (containment) and spreading strength against a band',
    'Containment: preventing the opponent from opening your fingers and breaking the grip',
    'Fingers opening, band slipping off, torso helping the movement',
  ],
  wrist_curl_behind: [
    'Wrist flexors standing with a barbell behind the back',
    'Behind-back cup: a cup-volume variation without a bench, different elbow angle',
    'Lower-back arch, barbell far from the body, partial range',
  ],
  hammer_rope_cable: [
    'Brachialis and elbow flexors on a rope',
    'Cable hammer: steady brachialis load without free weight',
    'Elbows flaring, torso swinging, incomplete curl',
  ],
  reverse_curl_cable: [
    'Brachioradialis and wrist extensors on cable',
    'Pronated vector on cable: load control and wrist protection',
    'Lifting with the shoulder, jerking, wrist rotating into supination',
  ],
  side_belt_table: [
    'Side pressure through a strap at the table',
    'Safe side: match vector without a cable — lower shoulder risk',
    'Breaking into dynamic movement, losing the wrist–elbow–shoulder axis, working at maximum',
  ],
  cup_to_little: [
    'Wrist flexors with a bias toward the pinky (working direction)',
    'Kuznetsov cup variation (toward the pinky) for your technique',
    'Wrist drifting to the side, elbow not locked, jerky tempo',
  ],
  cup_to_thumb: [
    'Wrist flexors with a bias toward the thumb (working direction)',
    'Kuznetsov cup variation (toward the thumb) for your technique',
    'Forearm rotating, partial range, losing wrist control',
  ],
  pron_high_strap: [
    'Pronators at extreme rotation through a strap (high-torque)',
    'High pronation torque for the toproll and the start',
    'Jerking with the whole body, elbow lifting, weight progressed without control',
  ],
  sup_high_strap: [
    'Supinators at extreme rotation through a strap (high-torque)',
    'High-torque hook: supination strength in the hook',
    'Rotating with the shoulder, losing the elbow anchor, start too abrupt',
  ],
  ulnar_dev_heavy: [
    'Strength endurance of the ulnar deviators',
    'Heavy ulnar vector for holding the wrist in a match',
    'Cheating with the torso, short range, losing the pause',
  ],
  radial_dev_heavy: [
    'Strength endurance of the radial deviators',
    'Heavy radial vector for hook engagement and wrist control',
    'Jerking, too much weight, working through the shoulder',
  ],
  country_crush_2: [
    'Two-hand pinch on a 2″ block (Country Crush)',
    'ArmliftingUSA implement: 2″ pinch as a competitive Saxon replacement',
    'Scooping grip, block tilting, no lock',
  ],
  country_crush_3: [
    'Wide pinch on a 3″ block (Monster Crush)',
    'Wide pinch is a separate armlifting skill and thumb strength',
    'Grip too narrow, losing the thumb, jerking',
  ],
  grandfather_clock: [
    'Support grip on a vertical pipe without rotation',
    'Armlifting implement: holding a vertical pipe with a double-overhand grip',
    'Wrist rolling over, grip failing, torso leaning',
  ],
  raptor_3: [
    'Support grip on a thick 3″ Raptor implement',
    'Thick grip: the cost of a wrap mistake on a competition implement',
    'Wrap not closed, losing the thumb, jerky start',
  ],
  inch_dumbbell: [
    'Support grip and stability on the classic Inch dumbbell',
    'Thomas Inch — a historic armlifting classic, thick handle and center of gravity',
    'Straps, lifting too fast, losing control due to dumbbell rotation',
  ],
  wrist_wrench_60: [
    'Support grip on a 60 mm rotating handle (Wrist Wrench)',
    'Armlifting implement close to Rolling Thunder: rotation and grip control',
    'Losing the wrap, jerking, wrong grip width',
  ],
  euro_pinch_2h: [
    'Two-hand pinch on Euro plates (Euro Pinch)',
    'Competitive two-hand pinch format in armlifting',
    'Plates tilting, scooping grip, no lock',
  ],
  blockbuster_pinch: [
    'Pinch on a 2 3/8″ block (Blockbuster Pinch)',
    'GripSport implement: thumb and palm pinch',
    'Block slipping, full-palm grab, no pause',
  ],
  anvil_hub: [
    'Hub pinch on the Rogue Anvil',
    'A hub implement variation for thumb and pinch strength',
    'Grabbing by the edges, torso assistance, jerking',
  ],
  flask_1h: [
    'One-hand support grip on the rotating Flask implement',
    'One-hand armlifting implement: rotation control and grip endurance',
    'Help from the other hand, losing the wrap, start too heavy',
  ],
  napalm_handle_60: [
    'Support grip on a 60 mm rotating handle (Napalm Nightmare)',
    'Armlifting implement: rolling grip, optionally thumbless',
    'Unstable grip, jerking, losing the thumb in thumbless mode',
  ],
  sledge_choke: [
    'Static wrist pronation holding a sledgehammer (choke)',
    'GripTopz implement: holding a sledgehammer horizontally, pronation torque',
    'Lever dropping, grip not at the end, shoulder assistance',
  ],
  // ——— PRO-PLAN: extensors, kingsmove, rising, containment, hook, side/back ———
  wrist_ext_db: [
    'One-arm wrist extensors',
    'Flex/ext balance and elbow injury prevention, accessible extensor volume',
    'Jerking, dumbbell too heavy, partial range',
  ],
  wrist_ext_band: [
    'Wrist extensors with a band',
    'Home extensor minimum: daily light work not to failure',
    'Training to failure, jerking, band pulling the wrist sideways',
  ],
  kingsmove_wrist_back: [
    'Wrist extensors in the kingsmove position (wrist back)',
    'Kingsmove: hold the wrist in extension and prevent the arm from opening up',
    'Wrist collapsing into flexion, arm opening up, no lock',
  ],
  kingsmove_hold_iso: [
    'Isometric wrist extensor strength in the kingsmove position',
    'Kingsmove isometric without a cable — position control, safer with elbow pain',
    'Elbow not on the pad, arm opening up, set too long',
  ],
  riser_lift_db: [
    'Rising: finger and wrist extensor strength with a dumbbell',
    'Accessible riser variation without a strap — keep the wrist line above the opponent',
    'Full-palm grab, wrist collapsing, dumbbell drifting forward',
  ],
  rising_hold_iso: [
    'Isometric rising hold with the fingers',
    'Rising isometric: hold the wrist line at the start and in defense',
    'Wrist dropping below the elbow line, fingers opening, torso assistance',
  ],
  finger_containment_hold: [
    'Isometric finger containment',
    'Defensive base: preventing the opponent from opening your fingers and breaking the grip',
    'Fingers opening, band slipping off, shoulder rising',
  ],
  scott_hook_curl: [
    'Supinators and elbow flexor at the hook angle',
    'Hook specificity: flexor and supination isolation as in a table hook',
    'Jerking with the torso, incomplete supination, elbow lifting off the pad',
  ],
  hook_hold_iso: [
    'Isometric supinators and wrist in drag to the hip',
    'Hook drag isometric without a partner: holding the hook and drag to the hip',
    'Pulling with the shoulder, wrist slipping, no supination',
  ],
  side_press_db_bench: [
    'Dumbbell side pressure on a bench',
    'Safer than the cable: free weight and bench, lower shoulder risk',
    'Dumbbell too heavy, failure, elbow below table height',
  ],
  side_hold_iso_pulley: [
    'Isometric side hold on cable',
    'Axis control in the side vector with lower risk than dynamic cable work',
    'Maximum weight, losing the axis, breaking into dynamic movement',
  ],
  back_pressure_low_row: [
    'Lats and back pressure in table position',
    'Back pressure without a partner: pull vector as in a toproll start',
    'Pulling through the lower back, torso rotating, strap not on the wrist',
  ],
  back_hold_table_iso: [
    'Isometric lat pull (back pressure)',
    'Back isometric: keep the elbow close to the torso and pull the opponent toward yourself',
    'Elbow drifting out, torso leaning back, no lock',
  ],
  machine_wrist_curl: [
    'Wrist flexors in a machine',
    'Gym cup without free weight — a start for beginners',
    'Partial range, tempo too fast, forearm lifting off the support',
  ],
  machine_reverse_curl: [
    'Brachioradialis and wrist extensors in a machine',
    'Accessible volume for the brachioradialis and extensors in any gym',
    'Jerking, wrist rotating, partial range',
  ],
  press_chain_pushdown: [
    'Triceps and press chain in the side pressure vector',
    'Press strength: triceps and side pressure (Akimov school)',
    'Elbow not fixed, torso helping, tempo too fast',
  ],
  kettlebell_hold: [
    'Support grip and kettlebell hold endurance',
    'Support hold without special equipment — a kettlebell is in any gym',
    'Shoulder shrugged tight, hand opening, holding the breath',
  ],
  bodyweight_dead_hang: [
    'Support grip endurance hanging on a towel',
    'Bodyweight variation without equipment: grip and endurance',
    'Slipping, swinging, incomplete towel grip',
  ],
  thumb_opposition_band: [
    'Thumb opposition and abduction, joint mobility',
    'Preparing the thumb for armlifting pinch implements',
    'Jerking, band too tight, partial range',
  ],
};

// ——— ARM-R14 expansion: детерминированно заполняем «что / зачем / ошибка» для
// всех новых id из реальных полей записи каталога (targetMuscle / comments /
// technique / substitutionGroup). Существующие 94 строки выше не изменяются. ———

interface WhyRole {
  what: string;
  why: string;
  mistakes: string;
}

const SG_WHY_ROLES: Record<string, WhyRole> = {
  cup_iso: {
    what: 'сила сгибателей кисти и cup-вектор (закрутка кисти)',
    why: 'Cup-вектор: держать кисть в согнутом положении в захвате и на старте, не давая ей провалиться в разгибание',
    mistakes: 'Кисть проваливается в разгибание, локоть уходит с опоры, рывок вместо контролируемого сгибания',
  },
  wrist_ext: {
    what: 'сила разгибателей кисти и предплечья',
    why: 'Баланс flex/ext и профилактика перегрузки локтя: разгибатели добирают высокоповторный объём',
    mistakes: 'Слишком тяжёлый вес и отказ, рывки, локти в стороны, неполная амплитуда',
  },
  wrist_roll: {
    what: 'выносливость сгибателей, разгибателей и вращателей предплечья',
    why: 'Насос предплечий и рабочая ёмкость кисти для длинных боёв',
    mistakes: 'Работа одними плечами, неполное накручивание, потеря контроля веса',
  },
  pronation: {
    what: 'сила пронаторов предплечья (вращение внутрь)',
    why: 'Топролл: пронация забирает кисть соперника в атаке и держит линию',
    mistakes: 'Движение плечом и корпусом вместо вращения предплечья, отрыв локтя, рывковый вес',
  },
  supination: {
    what: 'сила супинаторов и сгибателя локтя в hook-векторе',
    why: 'Hook: супинация с тягой к бедру — зацеп и drag соперника вниз-в сторону',
    mistakes: 'Тяга рукой без супинации, локоть уходит от корпуса, старт из пронации',
  },
  pron_sup: {
    what: 'баланс пронаторов и супинаторов, подвижность лучезапястного сустава',
    why: 'Лёгкая высокоповторная работа: разогрев, баланс pron/sup и кровоток',
    mistakes: 'Большие веса, работа на усталости, потеря ритма и контроля кисти',
  },
  rising: {
    what: 'сила пальцев и разгибателей кисти в rising-векторе',
    why: 'Rising: держать кисть над соперником и выигрывать старт пальцами',
    mistakes: 'Тянуть рукой и корпусом вместо пальцев, кисть заваливается, плечо поднимается',
  },
  hammer: {
    what: 'брахиалис и сгибатель локтя на нейтральном хвате',
    why: 'Мощный сгибатель локтя как «подъём» в зацепе и hook-support',
    mistakes: 'Раскачка корпусом, разворот кисти, потеря нейтрального хвата',
  },
  reverse_curl: {
    what: 'брахиорадиалис и разгибатели кисти',
    why: 'Пронированный хват: сила верхней руки в топролле и защита от сгибания',
    mistakes: 'Читинг спиной, неполная амплитуда, разворот кисти в супинацию',
  },
  bicep_curl: {
    what: 'сгибатели локтя (бицепс)',
    why: 'Объём сгибателя локтя для зацепа и удержания линии руки',
    mistakes: 'Раскачка корпусом, локоть уходит вперёд, неполное сгибание',
  },
  bicep_curl_long: {
    what: 'сгибатель локтя в растянутой позиции (акцент на длинную головку условный)',
    why: 'Сила зацепа из растянутой позиции руки',
    mistakes: 'Плечо отрывается от опоры, рывковый темп, чрезмерная амплитуда в плече',
  },
  bicep_curl_short: {
    what: 'сгибатель локтя в укороченной позиции (акцент на короткую головку условный)',
    why: 'Изоляция сгибателя без читинга: сила зацепа и контроль локтя',
    mistakes: 'Подрыв корпусом, отрыв локтя от опоры, неполное разгибание',
  },
  side_press: {
    what: 'боковое давление: плечо, сгибатель локтя и кисть в боковом векторе',
    why: 'Спортивная специфика бокового давления — атака и защита в side-плане',
    mistakes: 'Работа у отказа и резкая прогрессия, разгибание кисти, локоть не на высоте стола',
  },
  back_drag: {
    what: 'широчайшие и back pressure (тяга к себе и к бедру)',
    why: 'Back pressure: затягивать соперника к себе и ломать его линию',
    mistakes: 'Тяга руками без спины, наклон корпуса, локоть уходит в сторону',
  },
  hook_drag: {
    what: 'брахиалис, кисть и супинация в hook drag',
    why: 'Hook: супинация и тяга к бедру, имитация hook-зацепа',
    mistakes: 'Тяга без супинации, локоть от корпуса, рывок корпусом',
  },
  shoulder_int: {
    what: 'внутренние ротаторы плеча',
    why: 'Контроль IR-вектора и стабильность плечевого сустава; у армрестлеров IR обычно доминирует',
    mistakes: 'Большой вес и отказ, разворот корпуса, резкий темп',
  },
  shoulder_ext: {
    what: 'наружные ротаторы плеча',
    why: 'ER:IR-баланс: наружная ротация отстаёт у армрестлеров; низкий риск, но эффект на ER:IR не доказан',
    mistakes: 'Компенсация корпусом и лопаткой, тяжёлая резина, работа в отказ',
  },
  core_anti: {
    what: 'антиротация кора и стабильность корпуса',
    why: 'Кор-якорь: не давать корпусу разворачиваться и терять ось в борьбе',
    mistakes: 'Корпус разворачивается за сопротивлением, прогиб в пояснице, задержка дыхания',
  },
  legs_anchor: {
    what: 'силовая база ног и корпуса (ноги-якорь)',
    why: 'База-якорь: тяжёлые ноги и корпус дают side-устойчивость и общий тонус, не будучи специфичной арм-нагрузкой',
    mistakes: 'Слишком тяжёлый вес в ущерб технике, округление спины, работа на отказе перед стартом',
  },
  grip_support: {
    what: 'хват поддержка (support grip) на снаряде',
    why: 'Support-сила: удерживать рукоять и вес без лямок в армлифтинге и захвате',
    mistakes: 'Лямки или разнохват, разгибание кисти, срыв хвата из-за спешки',
  },
  grip_pinch: {
    what: 'хват щипок (pinch) большим пальцем и ладонью',
    why: 'Щипок — соревновательный навык армлифтинга и контроль большого пальца',
    mistakes: 'Хват «в горсть», большой палец поверх, срыв темпа без фиксации',
  },
  grip_crush: {
    what: 'хват дробление (crush) и сила сжатия кисти',
    why: 'Crush-сила: зажим кисти в борьбе и прогрессия эспандеров',
    mistakes: 'Неполное закрытие, читинг запястьем, слишком частые максимумы',
  },
  thumb_iso: {
    what: 'сила и контроль большого пальца',
    why: 'Подготовка большого пальца к щипковым снарядам и захватам',
    mistakes: 'Рывок, слишком тугая резина, неполная амплитуда',
  },
  ulnar_iso: {
    what: 'локтевые девиаторы кисти',
    why: 'Удержание кисти в ulnar-позиции (cup и защита от разворота)',
    mistakes: 'Корпус раскачивается, амплитуда за счёт предплечья, нет паузы',
  },
  radial_iso: {
    what: 'лучевые девиаторы кисти',
    why: 'Radial-позиция кисти для старта, hook-зацепа и контроля угла',
    mistakes: 'Рывковое движение, слишком большой вес, разворот плеча',
  },
};

const FALLBACK_WHY_ROLE: WhyRole = {
  what: 'целевая сила и контроль движения в арм-векторе',
  why: 'Прикладной объём ARM-плана: контроль амплитуды и перенос в захват',
  mistakes: 'Рывковый темп, потеря локтя-опоры, работа через боль',
};

/** EN-роли для expansion-упражнений (по substitutionGroup), паритет с SG_WHY_ROLES. */
const SG_WHY_ROLES_EN: Record<string, WhyRole> = {
  cup_iso: {
    what: 'wrist flexor strength and the cup vector (wrist wrapping)',
    why: 'Cup vector: keep the wrist flexed in the grip and at the start, preventing it from collapsing into extension',
    mistakes:
      'The wrist collapses into extension, the elbow comes off the support, jerking instead of a controlled curl',
  },
  wrist_ext: {
    what: 'wrist and forearm extensor strength',
    why: 'Flex/ext balance and elbow overload prevention: extensors take high-rep volume',
    mistakes: 'Too heavy and to failure, jerking, elbows flaring, partial range',
  },
  wrist_roll: {
    what: 'flexor, extensor and forearm rotator endurance',
    why: 'Forearm pump and wrist work capacity for long matches',
    mistakes: 'Working with the shoulders only, incomplete winding, losing weight control',
  },
  pronation: {
    what: 'forearm pronator strength (inward rotation)',
    why: 'Toproll: pronation takes the opponent’s wrist in attack and holds the line',
    mistakes: 'Moving with the shoulder and torso instead of forearm rotation, elbow lifting, jerky weight',
  },
  supination: {
    what: 'supinator and elbow flexor strength in the hook vector',
    why: 'Hook: supination with drag to the hip — hooking and dragging the opponent down and to the side',
    mistakes: 'Pulling with the arm without supination, elbow drifting from the torso, starting from pronation',
  },
  pron_sup: {
    what: 'pronator/supinator balance, wrist mobility',
    why: 'Light high-rep work: warm-up, pron/sup balance and blood flow',
    mistakes: 'Heavy weights, working while fatigued, losing rhythm and wrist control',
  },
  rising: {
    what: 'finger and wrist extensor strength in the rising vector',
    why: 'Rising: keep the wrist above the opponent and win the start with the fingers',
    mistakes: 'Pulling with the arm and torso instead of the fingers, wrist collapsing, shoulder rising',
  },
  hammer: {
    what: 'brachialis and elbow flexor with a neutral grip',
    why: 'Powerful elbow flexor as the “lift” in the hook and hook support',
    mistakes: 'Swinging the torso, rotating the wrist, losing the neutral grip',
  },
  reverse_curl: {
    what: 'brachioradialis and wrist extensors',
    why: 'Pronated grip: upper-arm strength in the toproll and defense against curling',
    mistakes: 'Cheating with the back, partial range, wrist rotating into supination',
  },
  bicep_curl: {
    what: 'elbow flexors (biceps)',
    why: 'Elbow flexor volume for the hook and holding the arm line',
    mistakes: 'Swinging the torso, elbow drifting forward, incomplete curl',
  },
  bicep_curl_long: {
    what: 'elbow flexor in a stretched position (long-head emphasis conditional)',
    why: 'Hook strength from a stretched arm position',
    mistakes: 'Shoulder lifting off the support, jerky tempo, excessive shoulder range',
  },
  bicep_curl_short: {
    what: 'elbow flexor in a shortened position (short-head emphasis conditional)',
    why: 'Flexor isolation without cheating: hook strength and elbow control',
    mistakes: 'Hipping up, elbow lifting off the support, incomplete extension',
  },
  side_press: {
    what: 'side pressure: shoulder, elbow flexor and wrist in the side vector',
    why: 'Sport-specific side pressure — attack and defense in the side plane',
    mistakes: 'Training to failure and sharp progression, wrist extension, elbow below table height',
  },
  back_drag: {
    what: 'lats and back pressure (pull toward yourself and to the hip)',
    why: 'Back pressure: pulling the opponent toward yourself and breaking their line',
    mistakes: 'Pulling with the arms without the back, torso leaning, elbow drifting out',
  },
  hook_drag: {
    what: 'brachialis, wrist and supination in a hook drag',
    why: 'Hook: supination and pull to the hip, mimicking hook engagement',
    mistakes: 'Pulling without supination, elbow away from the torso, jerking with the body',
  },
  shoulder_int: {
    what: 'shoulder internal rotators',
    why: 'IR-vector control and shoulder joint stability; in armwrestlers IR usually dominates',
    mistakes: 'Heavy weight and failure, torso rotation, abrupt tempo',
  },
  shoulder_ext: {
    what: 'shoulder external rotators',
    why: 'ER:IR balance: external rotation lags behind in armwrestlers; low risk, but the effect on ER:IR is not proven',
    mistakes: 'Compensating with the torso and shoulder blade, heavy band, training to failure',
  },
  core_anti: {
    what: 'core anti-rotation and torso stability',
    why: 'Core anchor: preventing the torso from rotating and losing the axis in a match',
    mistakes: 'Torso rotating with the resistance, lower-back arch, holding the breath',
  },
  legs_anchor: {
    what: 'strength base of legs and torso (legs anchor)',
    why: 'Anchor base: heavy legs and torso give side stability and general tone without being specific arm load',
    mistakes: 'Weight too heavy at the expense of technique, rounded back, training to failure before the start',
  },
  grip_support: {
    what: 'support grip on the implement',
    why: 'Support strength: holding the handle and weight without straps in armlifting and grip',
    mistakes: 'Straps or mixed grip, wrist extension, grip failing due to rushing',
  },
  grip_pinch: {
    what: 'pinch grip with thumb and palm',
    why: 'Pinch is a competitive armlifting skill and thumb control',
    mistakes: 'Scooping grip, thumb over the top, tempo failing without a lock',
  },
  grip_crush: {
    what: 'crush grip and hand squeezing strength',
    why: 'Crush strength: hand squeeze in a match and gripper progression',
    mistakes: 'Incomplete close, cheating with the wrist, maximum attempts too often',
  },
  thumb_iso: {
    what: 'thumb strength and control',
    why: 'Preparing the thumb for pinch implements and grips',
    mistakes: 'Jerking, band too tight, partial range',
  },
  ulnar_iso: {
    what: 'ulnar deviators of the wrist',
    why: 'Holding the wrist in the ulnar position (cup and defense against turning)',
    mistakes: 'Torso swaying, range coming from the forearm, no pause',
  },
  radial_iso: {
    what: 'radial deviators of the wrist',
    why: 'Radial wrist position for the start, hook engagement and angle control',
    mistakes: 'Jerky movement, too much weight, shoulder rotating',
  },
};

const FALLBACK_WHY_ROLE_EN: WhyRole = {
  what: 'target strength and movement control in the ARM vector',
  why: 'Applied ARM-plan volume: range control and transfer to the grip',
  mistakes: 'Jerky tempo, losing the elbow anchor, training through pain',
};

function whySentence(raw: unknown): string {
  const text = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function fillExpansionWhy(): void {
  for (const ex of ARM_EXERCISE_EXPANSION) {
    if (!ex || typeof ex.id !== 'string' || !ex.id) continue;
    if (Object.prototype.hasOwnProperty.call(WHY, ex.id)) continue;
    const sg = String(ex.substitutionGroup || '').toLowerCase();
    const role = SG_WHY_ROLES[sg] || FALLBACK_WHY_ROLE;
    const target = String(ex.targetMuscle || '').trim() || 'целевая зона';
    const detail = whySentence(ex.comments) || whySentence(ex.technique);
    const what = `${target}: ${role.what}`;
    const why = detail ? `${role.why}. ${detail}` : role.why;
    WHY[ex.id] = [what, why, role.mistakes];
  }
}

function fillExpansionWhyEn(): void {
  for (const ex of ARM_EXERCISE_EXPANSION) {
    if (!ex || typeof ex.id !== 'string' || !ex.id) continue;
    if (Object.prototype.hasOwnProperty.call(WHY_EN, ex.id)) continue;
    const sg = String(ex.substitutionGroup || '').toLowerCase();
    const role = SG_WHY_ROLES_EN[sg] || FALLBACK_WHY_ROLE_EN;
    const en = ARM_EXERCISES_EN[ex.id];
    const target = String(en?.targetMuscle || '').trim() || 'target area';
    const detail = whySentence(en?.comments) || whySentence(en?.technique);
    const what = `${target}: ${role.what}`;
    const why = detail ? `${role.why}. ${detail}` : role.why;
    WHY_EN[ex.id] = [what, why, role.mistakes];
  }
}

fillExpansionWhy();
fillExpansionWhyEn();

const DEFAULT_SOURCE = 'каталог ARM / практика';
const DEFAULT_SOURCE_EN = 'ARM catalog / practice';

const SOURCE_OVERRIDES: Record<string, string> = {
  incline_curl_db: 'Zabaleta-Korta 2023 (PMID 37559762); каталог ARM / практика',
  preacher_curl_db: 'Zabaleta-Korta 2023 (PMID 37559762); каталог ARM / практика',
  internal_rotation_band: 'Gonzaga/Pascoa 2026 (PMID 41696553); Ismaily 2026 (PMID 43091336); каталог ARM / практика',
  external_rotation_band: 'Gonzaga/Pascoa 2026 (PMID 41696553); Ismaily 2026 (PMID 43091336); каталог ARM / практика',
  supination_cable: 'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); каталог ARM / практика',
  supination_hammer: 'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); каталог ARM / практика',
  hook_drag_cable: 'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); каталог ARM / практика',
  scott_hook_curl: 'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); каталог ARM / практика',
  hook_hold_iso: 'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); каталог ARM / практика',
  sup_high_strap: 'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); каталог ARM / практика',
  side_press_cable: 'Öğümsöğütlü 2026 (PMID 42204597); каталог ARM / практика',
  side_belt_table: 'Öğümsöğütlü 2026 (PMID 42204597); каталог ARM / практика',
};

const CATALOG_BY_ID = new Map(ARM_EXERCISES.map((e) => [e.id, e] as const));

/** Практика прогрессии из arm-methodology (ArmProgress, Level 5) — без выдуманных нормативов. */
const DEFAULT_PROGRESSION =
  'Практика ArmProgress (Level 5): повышать вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.';
const DEFAULT_PROGRESSION_EN =
  'ArmProgress practice (Level 5): increase the weight when all sets at the top of the rep range with RIR 1–2 have been completed for two sessions in a row.';

/** Точечные overrides, если авто-вывод из каталога нужно уточнить (пусто — всё выводится детерминированно). */
const DEPTH_OVERRIDES: Record<
  string,
  Partial<Pick<ArmExerciseWhy, 'cues' | 'tempo' | 'progression' | 'stretch' | 'peak'>>
> = {};

function cleanCue(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[.,;]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Короткие фразы техники из строк каталога: предложения, длинные — по запятым. */
function splitCues(text: unknown): string[] {
  const raw = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return [];
  const out: string[] = [];
  // Точка режет предложение только перед пробелом/концом: иначе десятичные
  // и версии (No.1.5 167.5lb, WR 130.5) рвутся на куски.
  for (const sentence of raw.split(/;\s*|\.(?:\s+|$)/)) {
    const s = sentence.trim();
    if (!s) continue;
    if (s.length > 34 && s.includes(',')) {
      for (const part of s.split(',')) {
        const c = cleanCue(part);
        if (c) out.push(c);
      }
    } else {
      const c = cleanCue(s);
      if (c) out.push(c);
    }
  }
  return out;
}

/** 2–5 подсказок: technique + comments каталога, при отсутствии текста — честные fallback-подсказки. */
function deriveCues(cat: (typeof ARM_EXERCISES)[number], locale: ArmLocale = 'ru'): string[] {
  const en = locale === 'en' ? ARM_EXERCISES_EN[cat.id] : undefined;
  const technique = en ? en.technique : cat.technique;
  const comments = en ? en.comments : cat.comments;
  const targetMuscle = en ? en.targetMuscle : cat.targetMuscle;
  const out: string[] = [];
  const push = (raw: string) => {
    const s = cleanCue(raw);
    if (!s) return;
    if (out.some((x) => x.toLowerCase() === s.toLowerCase())) return;
    out.push(s);
  };
  for (const phrase of [...splitCues(technique), ...splitCues(comments)]) push(phrase);
  if (out.length < 2) {
    const muscle = cleanCue(targetMuscle);
    if (muscle) push(locale === 'en' ? `Target: ${muscle}` : `Цель: ${muscle}`);
  }
  if (out.length < 2) push(locale === 'en' ? 'Controlled range without jerking' : 'Контроль амплитуды без рывка');
  if (out.length < 2) push(locale === 'en' ? 'Keep technique under control' : 'Держать технику под контролем');
  return out.slice(0, 5);
}

/** Темп/акценты только из флагов каталога (pauseSeconds / peakContraction / stretchPhase). */
function deriveTempo(
  cat: (typeof ARM_EXERCISES)[number],
  locale: ArmLocale = 'ru',
): {
  tempo: string;
  peak?: string;
  stretch?: string;
} {
  const en = locale === 'en';
  const parts: string[] = [];
  const pause = Number(cat.pauseSeconds);
  if (Number.isFinite(pause) && pause > 0) parts.push(en ? `pause ${pause} s` : `пауза ${pause} с`);
  const peak = cat.peakContraction === true ? (en ? 'peak contraction' : 'пиковое сокращение') : undefined;
  if (peak) parts.push(peak);
  const stretch = cat.stretchPhase === true ? (en ? 'stretched phase' : 'растянутая фаза') : undefined;
  if (stretch) parts.push(stretch);
  return {
    tempo: parts.length > 0 ? parts.join(' · ') : en ? 'no pause' : 'без паузы',
    peak,
    stretch,
  };
}

function sourceFor(id: string, locale: ArmLocale): string {
  const src = SOURCE_OVERRIDES[id] || DEFAULT_SOURCE;
  if (locale !== 'en') return src;
  return src.replace(/каталог ARM \/ практика/g, DEFAULT_SOURCE_EN);
}

/** «Что / зачем / почему» для упражнения ARM; null — если id неизвестен (честно, без шаблона). */
export function armExerciseWhy(id: string, locale?: ArmLocale): ArmExerciseWhy | null {
  const loc = armExerciseLocale(locale);
  const table = loc === 'en' ? WHY_EN : WHY;
  const row = table[id];
  const cat = CATALOG_BY_ID.get(id);
  if (!row || !cat) return null;
  const ov = loc === 'ru' ? DEPTH_OVERRIDES[id] || {} : {};
  const derived = deriveTempo(cat, loc);
  const overrideCues = Array.isArray(ov.cues)
    ? ov.cues
        .map(cleanCue)
        .filter((s) => s.length > 0)
        .slice(0, 5)
    : [];
  const cues = overrideCues.length >= 2 ? overrideCues : deriveCues(cat, loc);
  return {
    id,
    what: row[0],
    why: row[1],
    mistakes: row[2],
    source: sourceFor(id, loc),
    cues,
    tempo: ov.tempo ?? derived.tempo,
    progression: ov.progression ?? (loc === 'en' ? DEFAULT_PROGRESSION_EN : DEFAULT_PROGRESSION),
    stretch: ov.stretch ?? derived.stretch,
    peak: ov.peak ?? derived.peak,
  };
}

/** Все id, для которых есть «зачем» (для тестов полноты). */
export function armExerciseWhyIds(): string[] {
  return Object.keys(WHY);
}

/** Компактная строка для текста плана/печати. */
export function armExerciseWhyText(id: string, locale?: ArmLocale): string {
  const loc = armExerciseLocale(locale);
  const w = armExerciseWhy(id, loc);
  if (!w) return '';
  if (loc === 'en') {
    const cues = w.cues.length > 0 ? ` Technique: ${w.cues.join('; ')}.` : '';
    const tempo = w.tempo ? ` Tempo: ${w.tempo}.` : '';
    return `${w.what}. Why: ${w.why}. Mistake: ${w.mistakes}.${cues}${tempo}`;
  }
  const cues = w.cues.length > 0 ? ` Техника: ${w.cues.join('; ')}.` : '';
  const tempo = w.tempo ? ` Темп: ${w.tempo}.` : '';
  return `${w.what}. Зачем: ${w.why}. Ошибка: ${w.mistakes}.${cues}${tempo}`;
}
