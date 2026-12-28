/** ARM EN словарь — партиция eng-08. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'Сила сгибателей кисти (cup) с акцентом на хват пальцами через ремень':
    'Wrist flexor strength (cup) with emphasis on finger grip through a strap',
  'Cup-вектор: закрутка и удержание кисти в атаке и защите, специфика ремня на фалангу':
    'Cup vector: wrist wrap and hold in attack and defense, specific to a strap over the phalanx',
  'Кисть проваливается, ремень соскальзывает с фаланги, локоть разогнут':
    'Wrist collapses, strap slips off the phalanx, elbow is extended',
  'Сгибатели кисти и сила хвата в сгибании — база cup': 'Wrist flexors and curling grip strength — the cup base',
  'Основной объём cup-вектора для топролла и защиты кистью': 'Main cup-vector volume for the toproll and wrist defense',
  'Читинг корпусом и предплечьем, неполная амплитуда, провал кисти в разгибание':
    'Cheating with the torso and forearm, partial range, wrist collapsing into extension',
  'Односторонняя сила сгибателей кисти': 'One-sided wrist flexor strength',
  'Добить отстающую руку и убрать асимметрию cup-вектора': 'Bring up the lagging arm and remove cup-vector asymmetry',
  'Разворот корпуса, рывок, кисть уходит в сторону': 'Torso rotation, jerking, wrist drifting to the side',
  'Разгибатели кисти и предплечья': 'Wrist and forearm extensors',
  'Баланс flex/ext и профилактика локтя, высокоповторный объём для разгибателей':
    'Flex/ext balance and elbow injury prevention, high-rep volume for the extensors',
  'Слишком тяжёлый вес и отказ, локти в стороны, рывки': 'Too heavy and to failure, elbows flaring, jerking',
  'Rising: сила пальцев и разгибателей кисти на вертикальной ручке':
    'Rising: finger and wrist extensor strength on a vertical handle',
  'Rising-вектор: держать кисть над соперником и выигрывать старт':
    'Rising vector: keep the wrist above the opponent and win the start',
  'Тянуть рукой и корпусом вместо пальцев, кисть заваливается, ремень не той стороной':
    'Pulling with the arm and torso instead of the fingers, wrist collapsing, strap on the wrong side',
  'Выносливость сгибателей/разгибателей и вращателей предплечья': 'Flexor/extensor and forearm rotator endurance',
  'Насос предплечий и рабочая ёмкость кисти для длинных боёв': 'Forearm pump and wrist work capacity for long matches',
  'Работа одними плечами, вращение в пол-оборота, потеря контроля веса':
    'Working with the shoulders only, half-turn rotation, losing control of the weight',
  'Локтевые девиаторы кисти': 'Ulnar deviators of the wrist',
  'Удержание кисти в ulnar-позиции (cup и защита от разворота)':
    'Holding the wrist in the ulnar position (cup and defense against turning)',
  'Корпус раскачивается, амплитуда за счёт предплечья, нет паузы':
    'Torso swaying, range coming from the forearm, no pause',
  'Лучевые девиаторы кисти': 'Radial deviators of the wrist',
  'Radial-позиция кисти для старта, hook-зацепа и контроля угла':
    'Radial wrist position for the start, hook engagement and angle control',
  'Рывковое движение, слишком большой вес, разворот плеча': 'Jerky movement, too much weight, shoulder rotating',
  'Пронаторы предплечья (вращение внутрь)': 'Forearm pronators (inward rotation)',
  'Топролл: пронация забирает кисть соперника в атаке и держит линию':
    'Toproll: pronation takes the opponent’s wrist in attack and holds the line',
  'Движение плечом и корпусом вместо вращения предплечья, локоть отрывается, слишком резкий вес':
    'Moving with the shoulder and torso instead of forearm rotation, elbow lifting, weight too abrupt',
  'Пронаторы и плотность сухожилия на рычаге': 'Pronators and tendon density on a lever',
  'Микро-диапазон пронации под нагрузкой — запас прочности для топролла':
    'Micro-range pronation under load — a durability reserve for the toproll',
  'Маховое движение, большая амплитуда, расслабление хвата на рычаге':
    'Swinging, large range, relaxing the grip on the lever',
  'Пронаторы и сухожильная выносливость (пульсы)': 'Pronators and tendon endurance (pulses)',
  'Tendon conditioning: адаптация сухожилия к повторной пронационной нагрузке':
    'Tendon conditioning: adapting the tendon to repeated pronation load',
  'Слишком большой вес, быстрые рывки, работа через боль': 'Too much weight, fast jerks, training through pain',
  'Пронаторы в положении стола через сопротивление ремня': 'Pronators in table position against strap resistance',
  'Перенос пронации в стартовый вектор борьбы на столе':
    'Transferring pronation into the starting vector of table wrestling',
  'Локоть не на столе, тяга плечом, кисть выскальзывает из ремня':
    'Elbow not on the table, pulling with the shoulder, wrist slipping out of the strap',
  'Супинаторы предплечья и тяга локтя к бедру': 'Forearm supinators and elbow drag to the hip',
  'Hook: супинация с drag к бедру — зацеп и тяга соперника вниз-в сторону':
    'Hook: supination with a drag to the hip — hooking and pulling the opponent down and to the side',
  'Тяга рукой без супинации, локоть уходит от корпуса, старт из пронации':
    'Pulling with the arm without supination, elbow drifting from the torso, starting from pronation',
  'Супинаторы предплечья (молоток/рычаг)': 'Forearm supinators (hammer/lever)',
  'Hook support: сила супинации для удержания крюка на столе':
    'Hook support: supination strength to hold the hook at the table',
  'Вращение плечом, слишком быстрый темп, потеря контроля локтя':
    'Rotating with the shoulder, tempo too fast, losing elbow control',
  'Пронаторы/супинаторы и подвижность лучезапястного сустава': 'Pronators/supinators and wrist mobility',
  'Лёгкая высокоповторная работа: разогрев, баланс pron/sup и кровоток':
    'Light high-rep work: warm-up, pron/sup balance and blood flow',
  'Большие булавы, работа на усталости, потеря ритма': 'Heavy clubs, working while fatigued, losing rhythm',
  'Статическая сила пронаторов/супинаторов в удержании рычага':
    'Static strength of pronators/supinators holding a lever',
  'Удержание линии кисти в старте и в проигрышной позиции (static hold)':
    'Holding the wrist line at the start and in a losing position (static hold)',
  'Рычаг опускается до вертикали, нет фиксации, слишком тяжёлый рычаг':
    'Lever dropping to vertical, no lock, lever too heavy',
  'Брахиалис и сгибатели локтя на толстом грифе': 'Brachialis and elbow flexors on a thick bar',
  'Мощный сгибатель локтя как «подъём» в зацепе; хват толстого грифа':
    'Powerful elbow flexor as the “lift” in the hook; thick-bar grip',
  'Раскачка корпусом, разворот кисти, потеря нейтрального хвата':
    'Swinging the torso, rotating the wrist, losing the neutral grip',
  'Брахиалис и сила кисти через ремень на фалангу': 'Brachialis and wrist strength through a strap over the phalanx',
  'Специфичный молот в позиции стола: сгибание локтя и фиксация кисти':
    'Specific hammer in table position: elbow flexion and wrist lock',
  'Кисть не фиксирована, локоть разогнут, тяга корпусом вместо сгибателя':
    'Wrist not locked, elbow extended, pulling with the torso instead of the flexor',
  'Брахиорадиалис и разгибатели кисти': 'Brachioradialis and wrist extensors',
  'Пронированный хват: сила верхней руки в топролле и защита от сгибания':
    'Pronated grip: upper-arm strength in the toproll and defense against curling',
  'Читинг спиной, неполная амплитуда, кисть заваливается внутрь':
    'Cheating with the back, partial range, wrist collapsing inward',
  'Сгибатели локтя в растянутой позиции (акцент на длинную головку условный)':
    'Elbow flexors in a stretched position (long-head emphasis is conditional)',
  'Растянутая позиция бицепса и объём сгибателя локтя для hook и зацепа':
    'Stretched biceps position and elbow flexor volume for the hook and hook engagement',
  'Плечо поднимается от скамьи, рывок телом, чрезмерная амплитуда в плече':
    'Shoulder lifting off the bench, jerking with the body, excessive shoulder range',
  'Сгибатели локтя в укороченной позиции (акцент на короткую головку условный)':
    'Elbow flexors in a shortened position (short-head emphasis is conditional)',
  'Изоляция сгибателя без читинга: сила зацепа и контроль локтя':
    'Flexor isolation without cheating: hook strength and elbow control',
  'Подрыв тазом, отрыв локтей от подушки, неполное разгибание':
    'Hipping up, elbows lifting off the pad, incomplete extension',
  'Сгибатели локтя и предплечья: супинация вверх, пронация вниз':
    'Elbow flexors and forearms: supination up, pronation down',
  'Двойной вектор: бицепс и брахиорадиалис плюс контроль кисти':
    'Double vector: biceps and brachioradialis plus wrist control',
  'Вращение только кистью без локтя, махи, слишком быстрый эксцентрик':
    'Rotating with the wrist only without the elbow, swinging, eccentric too fast',
  'Брахиалис в строгой изоляции': 'Brachialis in strict isolation',
  'Строгая сила сгибателя локтя без помощи корпуса': 'Strict elbow flexor strength without help from the torso',
  'Оторванный локоть, читинг плечом, неполная амплитуда': 'Elbow lifting, cheating with the shoulder, partial range',
  'Брахиалис и сгибатель локтя в растянутой позиции': 'Brachialis and elbow flexor in a stretched position',
  'Растянутый молот: сила зацепа из проигрышной позиции руки':
    'Stretched hammer: hook strength from a losing arm position',
  'Плечо уходит вперёд, рывковый темп, потеря нейтрального хвата':
    'Shoulder drifting forward, jerky tempo, losing the neutral grip',
  'Боковое давление: плечо, сгибатель локтя и кисть в боковом векторе':
    'Side pressure: shoulder, elbow flexor and wrist in the side vector',
  'Спортивная специфика бокового давления — атака и защита в side-плане':
    'Sport-specific side pressure — attack and defense in the side plane',
  'Работа у отказа и резкая прогрессия нагрузки, разгибание кисти, локоть не на высоте стола — риск плеча':
    'Training to failure and sharp load progression, wrist extension, elbow below table height — shoulder risk',
  'Изометрическая сила бокового давления': 'Isometric side pressure strength',
  'Безопасная альтернатива блоку: статика бокового вектора без свободного веса':
    'A safe alternative to the cable: side-vector isometrics without free weight',
  'Срыв в динамику, задержка дыхания, слишком длинный подход':
    'Breaking into dynamic movement, holding the breath, set too long',
  'Широчайшие и back pressure через тягу ремнём к запястью': 'Lats and back pressure through a strap pull to the wrist',
  'Back pressure: затягивать соперника к себе и ломать его линию':
    'Back pressure: pulling the opponent toward yourself and breaking their line',
  'Тяга руками без спины, наклон корпуса, ремень сползает с запястья':
    'Pulling with the arms without the back, torso leaning, strap sliding off the wrist',
  'Широчайшие и тяга к бедру (drag)': 'Lats and row to the hip (drag)',
  'Hook drag: вектор тяги к карману/бедру в hook-технике': 'Hook drag: pull vector to the pocket/hip in hook technique',
  'Локоть уходит в сторону, тяга от поясницы, слишком быстрый темп':
    'Elbow drifting out, pulling from the lower back, tempo too fast',
  'Широчайшие и супинация в тяге лэндмайн': 'Lats and supination in the landmine row',
  'Rising back pressure: связка супинации и тяги для подъёма линии':
    'Rising back pressure: combining supination and pulling to raise the line',
  'Корпус разворачивается, хват пронируется, неполная амплитуда': 'Torso rotating, grip pronating, partial range',
  'Внутренние ротаторы плеча (резина)': 'Shoulder internal rotators (band)',
  'Баланс ротаторной манжеты: у армрестлеров внутренние ротаторы и так доминируют':
    'Rotator cuff balance: in armwrestlers the internal rotators already dominate',
  'Большой вес и отказ, разворот корпуса, резкий темп': 'Heavy weight and failure, torso rotation, abrupt tempo',
  'Наружные ротаторы плеча (резина)': 'Shoulder external rotators (band)',
  'ER:IR-баланс: внешняя ротация отстаёт у армрестлеров; работа низкого риска, но эффект на ER:IR не доказан':
    'ER:IR balance: external rotation lags behind in armwrestlers; low-risk work, but the effect on ER:IR is not proven',
  'Компенсация корпусом и лопаткой, тяжёлая резина, отказ':
    'Compensating with the torso and shoulder blade, heavy band, training to failure',
  'Изометрическое боковое давление и фиксация кисти': 'Isometric side pressure and wrist lock',
  'Статика в стартовом векторе стола — контроль оси без динамической перегрузки':
    'Isometric in the table starting vector — axis control without dynamic overload',
  'Работа на максимальном весе, локоть сползает, гаснет линия кисть-локоть-плечо':
    'Working at maximum weight, elbow creeping, wrist–elbow–shoulder line fading',
  'Брахиалис, кисть и супинация в тяге на себя': 'Brachialis, wrist and supination in a pull toward yourself',
  'Hook: супинация и тяга на себя, имитация hook-зацепа':
    'Hook: supination and pull toward yourself, mimicking hook engagement',
  'Тяга без супинации, локоть от корпуса, рывок корпусом':
    'Pulling without supination, elbow away from the torso, jerking with the body',
  'Антиротация кора и стабильность корпуса': 'Core anti-rotation and torso stability',
  'Кор-якорь: не давать корпусу разворачиваться и терять ось в борьбе':
    'Core anchor: preventing the torso from rotating and losing the axis in a match',
  'Корпус разворачивается за тросом, прогиб в пояснице, задержка дыхания':
    'Torso rotating with the cable, lower-back arch, holding the breath',
  'Хват поддержка (support grip) на толстой вращающейся ручке': 'Support grip on a thick rotating handle',
  'Классика армлифтинга Rolling Thunder: удержание толстой вращающейся ручки без лямок':
    'Armlifting classic Rolling Thunder: holding a thick rotating handle without straps',
  'Лямки или разнохват, срыв хвата из-за спешки, кисть раскрывается вместо обхвата':
    'Straps or a mixed grip, grip failing due to rushing, hand opening instead of wrapping',
  'Хват поддержка и тяга с толстого грифа 51 мм (Axle)': 'Support grip and pulling with a thick 51 mm bar (Axle)',
  'Apollon Axle — армлифтинг-снаряд и тренировка хвата без лямок; вес меньше обычной тяги':
    'Apollon Axle — an armlifting implement and strap-free grip training; weight is lower than a regular pull',
  'Разнохват или лямки, разгибание кисти, попытка тянуть обычный рабочий вес':
    'Mixed grip or straps, wrist extension, trying to pull a regular working weight',
  'Хват щипок (pinch) двумя руками на Saxon Bar': 'Two-hand pinch grip on the Saxon Bar',
  'Щипок — соревновательный навык армлифтинга и контроль большого пальца и ладоней':
    'Pinch is a competitive armlifting skill and control of the thumb and palms',
  'Хват «в горсть», большой палец поверх, срыв темпа': 'Scooping grip, thumb over the top, losing tempo',
  'Щипок за хаб (hub pinch) и сила большого пальца': 'Hub pinch and thumb strength',
  'Hub — армлифтинг-снаряд на щипок; укрепляет большой палец для захватов':
    'Hub — an armlifting pinch implement; strengthens the thumb for grips',
  'Захват всей ладонью, помощь второй рукой, рывок без фиксации':
    'Full-palm grab, help from the other hand, jerking without a lock',
  'Щипковая выносливость и статика большого пальца': 'Pinch endurance and thumb isometrics',
  'Pinch endurance: держать блины и снаряд в щипке длительное время':
    'Pinch endurance: holding plates and an implement in a pinch for a long time',
  'Блины скользят и расходятся, нет фиксации, слишком короткая пауза':
    'Plates sliding and separating, no lock, pause too short',
  'Хват дробление (crush) и сила сжатия': 'Crush grip and squeezing strength',
  'CoC — эталон прогрессии crush-хвата; сила зажима кисти в борьбе':
    'CoC is the reference crush-grip progression; hand squeeze strength in a match',
  'Неполное закрытие ручек, читинг запястьем, слишком частый максимум':
    'Not closing the handles fully, cheating with the wrist, maximum attempts too often',
  'Статический crush-хват на удержании эспандера с патроном': 'Static crush grip holding a gripper with a pin',
  'Crush hold: удержание сжатия CoC на время — выносливость зажима':
    'Crush hold: holding a CoC squeeze for time — squeeze endurance',
  'Пружина разжимается, кисть провисает, неправильная постановка патрона':
    'Spring opening, wrist sagging, pin placed incorrectly',
  'Хват поддержка на толстых ручках, кор и ноги': 'Support grip on thick handles, core and legs',
  'Функциональная переноска: support-хват и кор под нагрузкой': 'Functional carry: support grip and core under load',
  'Сутулость, семенящие шаги, потеря хвата из-за спешки': 'Slouching, shuffling steps, losing the grip due to rushing',
  'Сгибатели локтя и хват на толстых накладках': 'Elbow flexors and grip on thick sleeves',
  'Доступный старт армлифтинга: хват и бицепс без спецснаряда':
    'An accessible armlifting start: grip and biceps without special equipment',
  'Раскачка, тонкий хват накладок, неполная амплитуда': 'Swinging, thin grip on the sleeves, partial range',
  'Хват на полотенце, широчайшие и брахиорадиалис': 'Towel grip, lats and brachioradialis',
  'Bodyweight-тяга: support/crush-хват и back-сила без свободного веса':
    'Bodyweight pull: support/crush grip and back strength without free weight',
  'Лямки, раскачка, неполный вис и подъём': 'Straps, swinging, incomplete hang and pull-up',
  'Хват поддержка и тяга с толстого грифа 50 мм': 'Support grip and pull with a thick 50 mm bar',
  'Axle lite: готовит хват к толстому грифу, если нет акселя':
    'Axle lite: prepares the grip for a thick bar if there is no Axle',
  'Лямки или разнохват, округление спины, разгибание кисти': 'Straps or mixed grip, rounded back, wrist extension',
  'Двуручный щипок на блоке 80 мм': 'Two-hand pinch on an 80 mm block',
  'Замена Saxon Bar для щипка при отсутствии снаряда':
    'Saxon Bar substitute for pinch when the implement is unavailable',
  'Хват всей ладонью, перекос блока, нет паузы в верхней точке': 'Full-palm grab, block tilting, no pause at the top',
  'Support-хват на вращающейся ручке 50 мм': 'Support grip on a 50 mm rotating handle',
  'Вариант Rolling Thunder с ручкой 50 мм: контроль вращения и хвата':
    'Rolling Thunder variation with a 50 mm handle: rotation and grip control',
  'Слишком тяжёлый старт, потеря обхвата, рывок вместо тяги':
    'Start too heavy, losing the wrap, jerking instead of pulling',
  'Щипок на конусе 76-50 мм (horn pinch)': 'Pinch on a 76-50 mm cone (horn pinch)',
  'Конусный снаряд: щипок и удержание на сужающейся поверхности':
    'Cone implement: pinch and hold on a tapering surface',
  'Соскальзывание из-за слишком широкого хвата, нет фиксации, помощь второй рукой':
    'Slipping due to too wide a grip, no lock, help from the other hand',
  'Базовый crush-хват (CoC Trainer)': 'Basic crush grip (CoC Trainer)',
  'Первый уровень лестницы CoC: техника полного закрытия': 'First level of the CoC ladder: full-close technique',
  'Гонка за уровнями, неполное закрытие, читинг запястьем':
    'Racing through levels, incomplete close, cheating with the wrist',
  'Crush-хват среднего уровня (CoC No.1)': 'Intermediate crush grip (CoC No.1)',
  'Ступень лестницы CoC: база crush-силы для борьбы и армлифтинга':
    'A step on the CoC ladder: base crush strength for a match and armlifting',
  'Неполное закрытие, работа только одной рукой, пренебрежение восстановлением':
    'Incomplete close, training only one hand, neglecting recovery',
  'Crush-хват продвинутого уровня (CoC No.1.5)': 'Advanced crush grip (CoC No.1.5)',
  'Промежуточная ступень CoC для прогрессии crush-силы': 'Intermediate CoC step for crush-strength progression',
  'Работа через боль, рваный темп, неполное закрытие': 'Training through pain, erratic tempo, incomplete close',
  'Соревновательный crush-хват (CoC No.2)': 'Competitive crush grip (CoC No.2)',
  'Competitive-уровень crush-хвата: сильный зажим кисти': 'Competitive-level crush grip: strong hand squeeze',
  'Частые максимумы, неполное закрытие, потеря техники на усталости':
    'Frequent maximum attempts, incomplete close, losing technique under fatigue',
  'Контроль пальцев (containment) и сила разведения против резины':
    'Finger control (containment) and spreading strength against a band',
  'Containment: не дать сопернику распахнуть пальцы и сорвать захват':
    'Containment: preventing the opponent from opening your fingers and breaking the grip',
  'Пальцы распахиваются, резина слетает, корпус помогает движению':
    'Fingers opening, band slipping off, torso helping the movement',
  'Сгибатели кисти в положении стоя со штангой за спиной': 'Wrist flexors standing with a barbell behind the back',
  'Behind-back cup: вариант cup-объёма без скамьи, другой угол локтя':
    'Behind-back cup: a cup-volume variation without a bench, different elbow angle',
  'Прогиб корпуса, штанга далеко от тела, неполная амплитуда':
    'Lower-back arch, barbell far from the body, partial range',
  'Брахиалис и сгибатели локтя на канате': 'Brachialis and elbow flexors on a rope',
  'Молот на блоке: стабильная нагрузка на брахиалис без свободного веса':
    'Cable hammer: steady brachialis load without free weight',
  'Локти расходятся, корпус раскачивается, неполное сгибание': 'Elbows flaring, torso swinging, incomplete curl',
  'Брахиорадиалис и разгибатели кисти на блоке': 'Brachioradialis and wrist extensors on cable',
  'Пронированный вектор в блоке: контроль нагрузки и защита кисти':
    'Pronated vector on cable: load control and wrist protection',
  'Подъём плечом, рывок, разворот кисти в супинацию':
    'Lifting with the shoulder, jerking, wrist rotating into supination',
  'Боковое давление через ремень на столе': 'Side pressure through a strap at the table',
  'Safe side: вектор борьбы без блока — меньше риска для плеча':
    'Safe side: match vector without a cable — lower shoulder risk',
  'Срыв в динамику, потеря оси кисть-локоть-плечо, работа на максимуме':
    'Breaking into dynamic movement, losing the wrist–elbow–shoulder axis, working at maximum',
  'Сгибатели кисти с направлением к мизинцу (РН)': 'Wrist flexors with a bias toward the pinky (working direction)',
  'Вариант cup по Кузнецову (to_little) под свою технику':
    'Kuznetsov cup variation (toward the pinky) for your technique',
  'Кисть уходит в сторону, локоть не зафиксирован, рывковый темп':
    'Wrist drifting to the side, elbow not locked, jerky tempo',
  'Сгибатели кисти с направлением к большому пальцу (РН)':
    'Wrist flexors with a bias toward the thumb (working direction)',
  'Вариант cup по Кузнецову (to_thumb) под свою технику':
    'Kuznetsov cup variation (toward the thumb) for your technique',
  'Разворот предплечья, неполная амплитуда, потеря контроля кисти':
    'Forearm rotating, partial range, losing wrist control',
  'Пронаторы на предельном вращении через ремень (high-torque)':
    'Pronators at extreme rotation through a strap (high-torque)',
  'Высокий пронационный момент для топролла и старта': 'High pronation torque for the toproll and the start',
  'Рывок всем телом, локоть отрывается, прогрессия весом без контроля':
    'Jerking with the whole body, elbow lifting, weight progressed without control',
  'Супинаторы на предельном вращении через ремень (high-torque)':
    'Supinators at extreme rotation through a strap (high-torque)',
  'High-torque hook: сила супинации в зацепе': 'High-torque hook: supination strength in the hook',
  'Вращение плечом, потеря локтя-якоря, слишком резкий старт':
    'Rotating with the shoulder, losing the elbow anchor, start too abrupt',
  'Силовая выносливость локтевых девиаторов': 'Strength endurance of the ulnar deviators',
  'Тяжёлый ulnar-вектор для удержания кисти в борьбе': 'Heavy ulnar vector for holding the wrist in a match',
  'Читинг корпусом, короткая амплитуда, потеря паузы': 'Cheating with the torso, short range, losing the pause',
  'Силовая выносливость лучевых девиаторов': 'Strength endurance of the radial deviators',
  'Тяжёлый radial-вектор для hook-зацепа и контроля кисти': 'Heavy radial vector for hook engagement and wrist control',
  'Рывок, слишком большой вес, работа через плечо': 'Jerking, too much weight, working through the shoulder',
  'Двуручный щипок на блоке 2″ (Country Crush)': 'Two-hand pinch on a 2″ block (Country Crush)',
  'ArmliftingUSA-снаряд: щипок 2″ как соревновательная замена Saxon':
    'ArmliftingUSA implement: 2″ pinch as a competitive Saxon replacement',
  'Хват в горсть, блок перекашивается, нет фиксации': 'Scooping grip, block tilting, no lock',
  'Широкий щипок на блоке 3″ (Monster Crush)': 'Wide pinch on a 3″ block (Monster Crush)',
  'Широкий щипок — отдельный навык армлифтинга и сила большого пальца':
    'Wide pinch is a separate armlifting skill and thumb strength',
  'Слишком узкий хват, потеря большого пальца, рывок': 'Grip too narrow, losing the thumb, jerking',
  'Support-хват на вертикальной трубе без вращения': 'Support grip on a vertical pipe without rotation',
  'Армлифтинг-снаряд: удержание вертикальной трубы doh-хватом':
    'Armlifting implement: holding a vertical pipe with a double-overhand grip',
  'Проворот кисти, срыв хвата, наклон корпуса': 'Wrist rolling over, grip failing, torso leaning',
  'Support-хват на толстом 3″ снаряде Raptor': 'Support grip on a thick 3″ Raptor implement',
  'Толстый хват: цена ошибки в обхвате на соревновательном снаряде':
    'Thick grip: the cost of a wrap mistake on a competition implement',
  'Обхват не закрыт, потеря большого пальца, рывковый старт': 'Wrap not closed, losing the thumb, jerky start',
  'Support-хват и стабильность на классической гантели Inch': 'Support grip and stability on the classic Inch dumbbell',
  'Thomas Inch — историческая классика армлифтинга, толстая ручка и центр тяжести':
    'Thomas Inch — a historic armlifting classic, thick handle and center of gravity',
  'Лямки, слишком быстрый подъём, потеря контроля из-за вращения гантели':
    'Straps, lifting too fast, losing control due to dumbbell rotation',
  'Support-хват на вращающейся ручке 60 мм (Wrist Wrench)': 'Support grip on a 60 mm rotating handle (Wrist Wrench)',
  'Армлифтинг-снаряд, близкий к Rolling Thunder: контроль вращения и хвата':
    'Armlifting implement close to Rolling Thunder: rotation and grip control',
  'Потеря обхвата, рывок, неправильная ширина хвата': 'Losing the wrap, jerking, wrong grip width',
  'Двуручный щипок евро-пластин (Euro Pinch)': 'Two-hand pinch on Euro plates (Euro Pinch)',
  'Соревновательный формат щипка двумя руками в армлифтинге': 'Competitive two-hand pinch format in armlifting',
  'Перекос пластин, хват в горсть, отсутствие фиксации': 'Plates tilting, scooping grip, no lock',
  'Щипок на блоке 2 3/8″ (Blockbuster Pinch)': 'Pinch on a 2 3/8″ block (Blockbuster Pinch)',
  'GripSport-снаряд: щипок большого пальца и ладони': 'GripSport implement: thumb and palm pinch',
  'Соскальзывание блока, хват всей ладонью, нет паузы': 'Block slipping, full-palm grab, no pause',
  'Hub-щипок на наковальне Rogue Anvil': 'Hub pinch on the Rogue Anvil',
  'Вариант hub-снаряда для силы большого пальца и щипка': 'A hub implement variation for thumb and pinch strength',
  'Захват за края, помощь корпусом, рывок': 'Grabbing by the edges, torso assistance, jerking',
  'Односторонний support-хват на вращающемся снаряде Flask': 'One-hand support grip on the rotating Flask implement',
  'Армлифтинг-снаряд одной рукой: контроль вращения и выносливость хвата':
    'One-hand armlifting implement: rotation control and grip endurance',
  'Помощь второй рукой, потеря обхвата, слишком тяжёлый старт':
    'Help from the other hand, losing the wrap, start too heavy',
  'Support-хват на вращающейся ручке 60 мм (Napalm Nightmare)':
    'Support grip on a 60 mm rotating handle (Napalm Nightmare)',
  'Армлифтинг-снаряд: rolling-хват, опционально thumbless': 'Armlifting implement: rolling grip, optionally thumbless',
  'Нестабильный хват, рывок, потеря большого пальца при thumbless':
    'Unstable grip, jerking, losing the thumb in thumbless mode',
  'Статическая пронация кисти в удержании кувалды (choke)': 'Static wrist pronation holding a sledgehammer (choke)',
  'GripTopz-снаряд: удержание кувалды горизонтально, пронационный момент':
    'GripTopz implement: holding a sledgehammer horizontally, pronation torque',
  'Рычаг опускается, хват не у конца, помощь плечом': 'Lever dropping, grip not at the end, shoulder assistance',
  'Разгибатели кисти одной рукой': 'One-arm wrist extensors',
  'Баланс flex/ext и профилактика локтя, доступный объём для разгибателей':
    'Flex/ext balance and elbow injury prevention, accessible extensor volume',
  'Рывки, слишком тяжёлая гантель, неполная амплитуда': 'Jerking, dumbbell too heavy, partial range',
  'Разгибатели кисти с резиной': 'Wrist extensors with a band',
  'Домашний экстензорный минимум: ежедневная лёгкая работа без отказа':
    'Home extensor minimum: daily light work not to failure',
  'Работа в отказ, рывок, резина тянет кисть в сторону':
    'Training to failure, jerking, band pulling the wrist sideways',
  'Разгибатели кисти в kingsmove-стейте (кисть назад)': 'Wrist extensors in the kingsmove position (wrist back)',
  'Kingsmove: держать кисть в разгибании и не дать руке распахнуться':
    'Kingsmove: hold the wrist in extension and prevent the arm from opening up',
  'Кисть проваливается в сгибание, рука распахивается, нет фиксации':
    'Wrist collapsing into flexion, arm opening up, no lock',
  'Изометрическая сила разгибателей кисти в kingsmove-позиции':
    'Isometric wrist extensor strength in the kingsmove position',
  'Kingsmove-изометрия без блока — контроль позиции, безопаснее при боли локтя':
    'Kingsmove isometric without a cable — position control, safer with elbow pain',
  'Локоть не на подушке, рука распахивается, слишком долгий подход':
    'Elbow not on the pad, arm opening up, set too long',
  'Rising: сила пальцев и разгибателей кисти с гантелью': 'Rising: finger and wrist extensor strength with a dumbbell',
  'Доступный вариант riser без ремня — держать линию кисти над соперником':
    'Accessible riser variation without a strap — keep the wrist line above the opponent',
  'Захват всей ладонью, кисть заваливается, гантель уходит вперёд':
    'Full-palm grab, wrist collapsing, dumbbell drifting forward',
  'Изометрическое rising-удержание пальцами': 'Isometric rising hold with the fingers',
  'Rising-статика: держать линию кисти на старте и в обороне':
    'Rising isometric: hold the wrist line at the start and in defense',
  'Кисть уходит ниже линии локтя, пальцы раскрываются, корпус помогает':
    'Wrist dropping below the elbow line, fingers opening, torso assistance',
  'Изометрический containment пальцев': 'Isometric finger containment',
  'База обороны: не дать сопернику распахнуть пальцы и сорвать захват':
    'Defensive base: preventing the opponent from opening your fingers and breaking the grip',
  'Пальцы раскрываются, резина слетает, плечо поднимается': 'Fingers opening, band slipping off, shoulder rising',
  'Супинаторы и сгибатель локтя в хук-угле': 'Supinators and elbow flexor at the hook angle',
  'Hook-специфика: изоляция сгибателя и супинации как в крюке на столе':
    'Hook specificity: flexor and supination isolation as in a table hook',
  'Подрыв корпусом, неполная супинация, отрыв локтя от подушки':
    'Jerking with the torso, incomplete supination, elbow lifting off the pad',
  'Изометрия супинаторов и кисти в тяге к бедру': 'Isometric supinators and wrist in drag to the hip',
  'Hook drag-статика без напарника: удержание зацепа и тяги к бедру':
    'Hook drag isometric without a partner: holding the hook and drag to the hip',
  'Тяга плечом, кисть выскальзывает, нет супинации': 'Pulling with the shoulder, wrist slipping, no supination',
  'Боковое давление с гантелью на скамье': 'Dumbbell side pressure on a bench',
  'Безопаснее блока: свободный вес и скамья, ниже риск для плеча':
    'Safer than the cable: free weight and bench, lower shoulder risk',
  'Слишком тяжёлая гантель, отказ, локоть не на высоте стола': 'Dumbbell too heavy, failure, elbow below table height',
  'Изометрическое боковое удержание на блоке': 'Isometric side hold on cable',
  'Контроль оси в боковом векторе с меньшим риском, чем динамика на блоке':
    'Axis control in the side vector with lower risk than dynamic cable work',
  'Максимальный вес, потеря оси, срыв в динамику': 'Maximum weight, losing the axis, breaking into dynamic movement',
  'Широчайшие и back pressure в позиции стола': 'Lats and back pressure in table position',
  'Back pressure без напарника: вектор тяги как в топролл-старте':
    'Back pressure without a partner: pull vector as in a toproll start',
  'Тяга через поясницу, корпус разворачивается, ремень не на запястье':
    'Pulling through the lower back, torso rotating, strap not on the wrist',
  'Изометрическая тяга широчайших (back pressure)': 'Isometric lat pull (back pressure)',
  'Back-статика: держать локоть у корпуса и тянуть соперника к себе':
    'Back isometric: keep the elbow close to the torso and pull the opponent toward yourself',
  'Локоть уходит в сторону, корпус откидывается, нет фиксации': 'Elbow drifting out, torso leaning back, no lock',
  'Сгибатели кисти в тренажёре': 'Wrist flexors in a machine',
  'Зальный cup без свободного веса — старт для новичков': 'Gym cup without free weight — a start for beginners',
  'Неполная амплитуда, слишком быстрый темп, отрыв предплечья от упора':
    'Partial range, tempo too fast, forearm lifting off the support',
  'Брахиорадиалис и разгибатели кисти в тренажёре': 'Brachioradialis and wrist extensors in a machine',
  'Доступный объём для брахиорадиалиса и экстензоров в любом зале':
    'Accessible volume for the brachioradialis and extensors in any gym',
  'Рывок, разворот кисти, неполная амплитуда': 'Jerking, wrist rotating, partial range',
  'Трицепс и жимовая цепь в боковом векторе давления': 'Triceps and press chain in the side pressure vector',
  'Press-сила: трицепс и боковое давление (школа Акимова)': 'Press strength: triceps and side pressure (Akimov school)',
  'Локоть не фиксирован, корпус помогает, слишком быстрый темп': 'Elbow not fixed, torso helping, tempo too fast',
  'Support-хват и выносливость удержания гири': 'Support grip and kettlebell hold endurance',
  'Support-удержание без спецснаряда — гиря есть в любом зале':
    'Support hold without special equipment — a kettlebell is in any gym',
  'Плечо зажато, кисть раскрывается, задержка дыхания': 'Shoulder shrugged tight, hand opening, holding the breath',
  'Support-выносливость хвата в висе на полотенце': 'Support grip endurance hanging on a towel',
  'Bodyweight-вариант без инвентаря: хват и выносливость': 'Bodyweight variation without equipment: grip and endurance',
  'Соскальзывание, раскачка, неполный хват полотенца': 'Slipping, swinging, incomplete towel grip',
  'Оппозиция и отведение большого пальца, мобильность сустава': 'Thumb opposition and abduction, joint mobility',
  'Подготовка большого пальца к щипковым снарядам армлифтинга': 'Preparing the thumb for armlifting pinch implements',
  'Рывок, слишком тугая резина, неполная амплитуда': 'Jerking, band too tight, partial range',
  'сила сгибателей кисти и cup-вектор (закрутка кисти)': 'wrist flexor strength and the cup vector (wrist wrapping)',
  'Cup-вектор: держать кисть в согнутом положении в захвате и на старте, не давая ей провалиться в разгибание':
    'Cup vector: keep the wrist flexed in the grip and at the start, preventing it from collapsing into extension',
  'Кисть проваливается в разгибание, локоть уходит с опоры, рывок вместо контролируемого сгибания':
    'The wrist collapses into extension, the elbow comes off the support, jerking instead of a controlled curl',
  'сила разгибателей кисти и предплечья': 'wrist and forearm extensor strength',
  'Баланс flex/ext и профилактика перегрузки локтя: разгибатели добирают высокоповторный объём':
    'Flex/ext balance and elbow overload prevention: extensors take high-rep volume',
  'Слишком тяжёлый вес и отказ, рывки, локти в стороны, неполная амплитуда':
    'Too heavy and to failure, jerking, elbows flaring, partial range',
  'выносливость сгибателей, разгибателей и вращателей предплечья': 'flexor, extensor and forearm rotator endurance',
  'Работа одними плечами, неполное накручивание, потеря контроля веса':
    'Working with the shoulders only, incomplete winding, losing weight control',
  'сила пронаторов предплечья (вращение внутрь)': 'forearm pronator strength (inward rotation)',
  'Движение плечом и корпусом вместо вращения предплечья, отрыв локтя, рывковый вес':
    'Moving with the shoulder and torso instead of forearm rotation, elbow lifting, jerky weight',
  'сила супинаторов и сгибателя локтя в hook-векторе': 'supinator and elbow flexor strength in the hook vector',
  'Hook: супинация с тягой к бедру — зацеп и drag соперника вниз-в сторону':
    'Hook: supination with drag to the hip — hooking and dragging the opponent down and to the side',
  'баланс пронаторов и супинаторов, подвижность лучезапястного сустава': 'pronator/supinator balance, wrist mobility',
  'Большие веса, работа на усталости, потеря ритма и контроля кисти':
    'Heavy weights, working while fatigued, losing rhythm and wrist control',
  'сила пальцев и разгибателей кисти в rising-векторе': 'finger and wrist extensor strength in the rising vector',
  'Rising: держать кисть над соперником и выигрывать старт пальцами':
    'Rising: keep the wrist above the opponent and win the start with the fingers',
  'Тянуть рукой и корпусом вместо пальцев, кисть заваливается, плечо поднимается':
    'Pulling with the arm and torso instead of the fingers, wrist collapsing, shoulder rising',
  'брахиалис и сгибатель локтя на нейтральном хвате': 'brachialis and elbow flexor with a neutral grip',
  'Мощный сгибатель локтя как «подъём» в зацепе и hook-support':
    'Powerful elbow flexor as the “lift” in the hook and hook support',
  'брахиорадиалис и разгибатели кисти': 'brachioradialis and wrist extensors',
  'Читинг спиной, неполная амплитуда, разворот кисти в супинацию':
    'Cheating with the back, partial range, wrist rotating into supination',
  'сгибатели локтя (бицепс)': 'elbow flexors (biceps)',
  'Объём сгибателя локтя для зацепа и удержания линии руки':
    'Elbow flexor volume for the hook and holding the arm line',
  'Раскачка корпусом, локоть уходит вперёд, неполное сгибание':
    'Swinging the torso, elbow drifting forward, incomplete curl',
  'сгибатель локтя в растянутой позиции (акцент на длинную головку условный)':
    'elbow flexor in a stretched position (long-head emphasis conditional)',
  'Сила зацепа из растянутой позиции руки': 'Hook strength from a stretched arm position',
  'Плечо отрывается от опоры, рывковый темп, чрезмерная амплитуда в плече':
    'Shoulder lifting off the support, jerky tempo, excessive shoulder range',
  'сгибатель локтя в укороченной позиции (акцент на короткую головку условный)':
    'elbow flexor in a shortened position (short-head emphasis conditional)',
  'Подрыв корпусом, отрыв локтя от опоры, неполное разгибание':
    'Hipping up, elbow lifting off the support, incomplete extension',
  'боковое давление: плечо, сгибатель локтя и кисть в боковом векторе':
    'side pressure: shoulder, elbow flexor and wrist in the side vector',
  'Работа у отказа и резкая прогрессия, разгибание кисти, локоть не на высоте стола':
    'Training to failure and sharp progression, wrist extension, elbow below table height',
  'широчайшие и back pressure (тяга к себе и к бедру)': 'lats and back pressure (pull toward yourself and to the hip)',
  'Тяга руками без спины, наклон корпуса, локоть уходит в сторону':
    'Pulling with the arms without the back, torso leaning, elbow drifting out',
  'брахиалис, кисть и супинация в hook drag': 'brachialis, wrist and supination in a hook drag',
  'Hook: супинация и тяга к бедру, имитация hook-зацепа':
    'Hook: supination and pull to the hip, mimicking hook engagement',
  'внутренние ротаторы плеча': 'shoulder internal rotators',
  'Контроль IR-вектора и стабильность плечевого сустава; у армрестлеров IR обычно доминирует':
    'IR-vector control and shoulder joint stability; in armwrestlers IR usually dominates',
  'наружные ротаторы плеча': 'shoulder external rotators',
  'ER:IR-баланс: наружная ротация отстаёт у армрестлеров; низкий риск, но эффект на ER:IR не доказан':
    'ER:IR balance: external rotation lags behind in armwrestlers; low risk, but the effect on ER:IR is not proven',
  'Компенсация корпусом и лопаткой, тяжёлая резина, работа в отказ':
    'Compensating with the torso and shoulder blade, heavy band, training to failure',
  'антиротация кора и стабильность корпуса': 'core anti-rotation and torso stability',
  'Корпус разворачивается за сопротивлением, прогиб в пояснице, задержка дыхания':
    'Torso rotating with the resistance, lower-back arch, holding the breath',
  'силовая база ног и корпуса (ноги-якорь)': 'strength base of legs and torso (legs anchor)',
  'База-якорь: тяжёлые ноги и корпус дают side-устойчивость и общий тонус, не будучи специфичной арм-нагрузкой':
    'Anchor base: heavy legs and torso give side stability and general tone without being specific arm load',
  'Слишком тяжёлый вес в ущерб технике, округление спины, работа на отказе перед стартом':
    'Weight too heavy at the expense of technique, rounded back, training to failure before the start',
  'хват поддержка (support grip) на снаряде': 'support grip on the implement',
  'Support-сила: удерживать рукоять и вес без лямок в армлифтинге и захвате':
    'Support strength: holding the handle and weight without straps in armlifting and grip',
  'Лямки или разнохват, разгибание кисти, срыв хвата из-за спешки':
    'Straps or mixed grip, wrist extension, grip failing due to rushing',
  'хват щипок (pinch) большим пальцем и ладонью': 'pinch grip with thumb and palm',
  'Щипок — соревновательный навык армлифтинга и контроль большого пальца':
    'Pinch is a competitive armlifting skill and thumb control',
  'Хват «в горсть», большой палец поверх, срыв темпа без фиксации':
    'Scooping grip, thumb over the top, tempo failing without a lock',
  'хват дробление (crush) и сила сжатия кисти': 'crush grip and hand squeezing strength',
  'Crush-сила: зажим кисти в борьбе и прогрессия эспандеров':
    'Crush strength: hand squeeze in a match and gripper progression',
  'Неполное закрытие, читинг запястьем, слишком частые максимумы':
    'Incomplete close, cheating with the wrist, maximum attempts too often',
  'сила и контроль большого пальца': 'thumb strength and control',
  'Подготовка большого пальца к щипковым снарядам и захватам': 'Preparing the thumb for pinch implements and grips',
  'локтевые девиаторы кисти': 'ulnar deviators of the wrist',
  'лучевые девиаторы кисти': 'radial deviators of the wrist',
  'целевая сила и контроль движения в арм-векторе': 'target strength and movement control in the ARM vector',
  'Прикладной объём ARM-плана: контроль амплитуды и перенос в захват':
    'Applied ARM-plan volume: range control and transfer to the grip',
  'Рывковый темп, потеря локтя-опоры, работа через боль': 'Jerky tempo, losing the elbow anchor, training through pain',
  'целевая зона': 'target area',
  'каталог ARM / практика': 'ARM catalog / practice',
  'Zabaleta-Korta 2023 (PMID 37559762); каталог ARM / практика':
    'Zabaleta-Korta 2023 (PMID 37559762); ARM catalog / practice',
  'Gonzaga/Pascoa 2026 (PMID 41696553); Ismaily 2026 (PMID 43091336); каталог ARM / практика':
    'Gonzaga/Pascoa 2026 (PMID 41696553); Ismaily 2026 (PMID 43091336); ARM catalog / practice',
  'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); каталог ARM / практика':
    'Melkonyan 2026 (PMID 42741895); Marotta 2026 (doi:10.3390/app16020713); ARM catalog / practice',
  'Öğümsöğütlü 2026 (PMID 42204597); каталог ARM / практика':
    'Öğümsöğütlü 2026 (PMID 42204597); ARM catalog / practice',
  'Практика ArmProgress (Level 5): повышать вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.':
    'ArmProgress practice (Level 5): increase the weight when all sets at the top of the rep range with RIR 1–2 have been completed for two sessions in a row.',
  'Цель: {0}': 'Target: {0}',
  'Контроль амплитуды без рывка': 'Controlled range without jerking',
  'Держать технику под контролем': 'Keep technique under control',
  'пауза {0} с': 'pause {0} s',
  'пиковое сокращение': 'peak contraction',
  'растянутая фаза': 'stretched phase',
  'без паузы': 'no pause',
  'Техника: {0}.': 'Technique: {0}.',
  'Темп: {0}.': 'Tempo: {0}.',
  '{0}. Зачем: {1}. Ошибка: {2}.{3}{4}': '{0}. Why: {1}. Mistake: {2}.{3}{4}',
  'Срыв с пола': 'Off the floor',
  'Не оторвал / оторвал и сразу выронив': 'Did not break it off / broke it off and immediately dropped it',
  'Середина (протяжка)': 'Mid-range (drag)',
  'Пошло, но скользит / раскрывается по пути': 'It moved, but it slips / opens on the way up',
  Локаут: 'Lockout',
  'Дотянул, но не удержал лок-аут / нет down-сигнала': 'Locked out, but did not hold the lockout / no down signal',
  'Локаут 1 с': 'Lockout 1 s',
  'Дотянул, но не удержал стойку 1 с / нет down-сигнала': 'Locked out, but did not hold the 1 s hold / no down signal',
  'Холд 0–3 с': 'Hold 0–3 s',
  'Падает сразу — пиковая сила': 'Drops immediately — peak strength',
  'Холд 3–10+ с': 'Hold 3–10+ s',
  'Держит, но плывёт — выносливость': 'Holds, but drifts — endurance',
  'Не закрыл': 'Did not close',
  'Гриппер не сошёлся / Silver не удержан': 'Gripper did not close / Silver not held',
  'Хват не по центру': 'Grip not centered',
  'Бери строго центр ручки/блока': 'Take strictly the center of the handle/block',
  'IronMind: хват примерно по центру': 'IronMind: grip approximately centered',
  'Снаряд не параллелен земле': 'Implement not parallel to the ground',
  'Держи плоскость — перекос открывает пальцы': 'Keep it level — tilting opens the fingers',
  'IronMind: ~параллельно земле': 'IronMind: ~parallel to the ground',
  'Без протирки / жидкий мел': 'No wipe / liquid chalk',
  'Протри снаряд, только обычный мел': 'Wipe the implement, regular chalk only',
  'IronMind: протирка + только магнезия': 'IronMind: wipe + magnesium chalk only',
  'Некалиброванные диски': 'Uncalibrated plates',
  'Взвесь диски на проверенных весах': 'Weigh the plates on a verified scale',
  'AUSA: калиброванные или взвешенные': 'AUSA: calibrated or weighed',
  'Протяжка по ноге / касание тела': 'Dragging along the leg / touching the body',
  'Веди без опоры о бедро, стойка прямо': 'Pull without bracing on the thigh, stand upright',
  'Бесключевой/thumbless/hook': 'Keyless/thumbless/hook',
  'Полный замок большим — thumbless запрещён': 'Full thumb wrap — thumbless forbidden',
  'IronMind: thumbless запрещён': 'IronMind: thumbless forbidden',
  'Запястье ломается': 'Wrist breaks',
  'Нейтраль запястья, кулак — продолжение предплечья': 'Wrist neutral, fist in line with the forearm',
  'SBS 2024: сгиб запястья укорачивает FDP/FDS': 'SBS 2024: wrist flexion shortens FDP/FDS',
  'Спешка (нет 60-сек тактики)': 'Rushing (no 60-sec tactics)',
  'Одна чистая попытка в минуту, не дерись с весом': 'One clean attempt per minute, do not fight the weight',
  'Зависит от формата: LMS/Super Series — 60с, промах = закончил; Worlds Saxon 2"×5" medley — можно вернуться на предыдущий пин; Flights/Rounds — 3 раунда':
    'Depends on the format: LMS/Super Series — 60 s, a miss = finished; Worlds Saxon 2"×5" medley — you can return to the previous pin; Flights/Rounds — 3 rounds',
  'Касание невращающейся части': 'Touching the non-rotating part',
  'Только вращающаяся ручка в ладони': 'Only the rotating handle in the palm',
  'IronMind RT: касание рамки = no lift': 'IronMind RT: touching the frame = no lift',
  'Не DOH / разнохват': 'Not DOH / mixed grip',
  'Двойной пронированный, костяшки вперёд': 'Double pronated, knuckles forward',
  'IronMind Axle: только DOH': 'IronMind Axle: DOH only',
  'Полка на бёдра / движение вниз': 'Shelf on the thighs / downward movement',
  'Тяни в одно движение, без полки': 'Pull in one motion, no shelf',
  'Axle IPF-правила: полка/вниз = нет': 'Axle IPF rules: shelf/down = no lift',
  'Большой пассивен': 'Thumb passive',
  'Дави большим в плоскость, не пальцами': 'Press with the thumb into the plane, not the fingers',
  'NSCA: pinch = fingers-to-thumb, большой решает': 'NSCA: pinch = fingers-to-thumb, the thumb decides',
  'Не все 5 подушечек на базе': 'Not all 5 fingertips on the base',
  'Старт: 5 подушечек касаются плиты': 'Start: 5 fingertips touch the plate',
  'Хват «дверной ручкой»': 'Doorknob grip',
  'Щипок сверху, не обхват': 'Pinch from above, not a wrap',
  'IronMind Hub: doorknob запрещён': 'IronMind Hub: doorknob forbidden',
  'Глубокий/кривой сет': 'Deep/crooked set',
  'Сет не глубже кромки, 4 пальца на ручке': 'Set no deeper than the edge, 4 fingers on the handle',
  'Silver/CoC: пуговица не глубже кромки': 'Silver/CoC: the button no deeper than the edge',
  'Гриппер не вертикально': 'Gripper not vertical',
  'Держи вертикаль, мизинец не трогает пулю': 'Keep it vertical, the little finger does not touch the bullet',
  'Silver: касание мизинцем = стоп': 'Silver: little finger touches = stop',
  'Притёртый/чужой гриппер': "Broken-in/someone else's gripper",
  'Тест на новом из пакета': 'Test on a new one out of the package',
  'Silver: гриппер новый из пакета': 'Silver: gripper new out of the package',
  'Нет ротации support→pinch': 'No support→pinch rotation',
  'Чередуй толстый гриф и щипок по неделям': 'Alternate thick bar and pinch by weeks',
  'Практика AUSA: support/pinch/crush ротация': 'AUSA practice: support/pinch/crush rotation',
  'Лямки на толстом грифе': 'Straps on a thick bar',
  'DOH без лямок — иначе хват не работает': 'DOH without straps — otherwise the grip does not work',
  'AUSA Beginners: Fat Gripz DOH без лямок': 'AUSA Beginners: Fat Gripz DOH without straps',
  Подход: 'Setup',
  'Центр, мел, спокойная минута': 'Center, chalk, a calm minute',
  Отрыв: 'Lift-off',
  'Полный замок большим, ручка параллельна': 'Full thumb wrap, handle parallel',
  Протяжка: 'Drag',
  'Ручка крутится свободно, без опоры о бедро': 'The handle rotates freely, no bracing on the thigh',
  'Стойка 1с': 'Hold 1 s',
  'В рост, плоскость держится, down-сигнал': 'Standing tall, the plane is held, down signal',
  'DOH, костяшки вперёд, полный замок': 'DOH, knuckles forward, full wrap',
  Тяга: 'Pull',
  'Одним движением, без полки на бёдра': 'In one motion, no shelf on the thighs',
  'В рост, без движения вниз': 'Standing tall, no downward movement',
  'Большой давит в плоскость': 'The thumb presses into the plane',
  'Запястье нейтрально до верха': 'Wrist neutral to the top',
  Стойка: 'Lockout',
  'Плоскость не раскрылась': 'The plane has not opened',
  Подъём: 'Lift',
  'Щипок сверху, 5 подушечек на базе': 'Pinch from above, 5 fingertips on the base',
  Удержание: 'Hold',
  'Хаб параллелен земле': 'Hub parallel to the ground',
  'Без протяжки по ноге': 'No dragging along the leg',
  'Центр блока, полный замок': 'Center of the block, full wrap',
  'Холд 0–3с': 'Hold 0–3 s',
  'Блок параллелен земле': 'Block parallel to the ground',
  'Холд 3с+': 'Hold 3 s+',
  'Дыхание ровное, без опоры о тело': 'Breathing even, no bracing against the body',
  Закрытие: 'Close',
  'Сет не глубже кромки, дожим': 'Set no deeper than the edge, final squeeze',
  Дожим: 'Final squeeze',
  'Вертикаль, мизинец не касается': 'Vertical, the little finger does not touch',
  'Старт холда': 'Hold start',
  'Вертикаль, 4 пальца на ручке': 'Vertical, 4 fingers on the handle',
  'Холд на время': 'Timed hold',
  'Без спешки, патрон не плывёт': 'No rushing, the cartridge stays put',
  'Центр ручки 50мм': 'Center of the 50 mm handle',
  'Без опоры о бедро': 'No bracing on the thigh',
  'Контроль до пола': 'Control to the floor',
  'Полный замок, запястье нейтрально': 'Full wrap, wrist neutral',
  'Кулак — продолжение предплечья': 'Fist in line with the forearm',
  'Без протяжки': 'No dragging',
  'Щипок 2″ блока двумя руками': 'Two-hand pinch of the 2″ block',
  'Запястье не ломается': 'The wrist does not break',
  'Вертикальная труба, DOH': 'Vertical pipe, DOH',
  'Труба не кренится': 'The pipe does not tilt',
  'Щипок наковальни': 'Anvil pinch',
  'Нейтраль запястья': 'Wrist neutral',
  'Без опоры о тело': 'No bracing against the body',
  Серия: 'Series',
  'Ротация support→pinch по событиям': 'Support→pinch rotation by events',
  'Длинная серия': 'Long series',
  'Темп ровный, без спешки': 'Steady tempo, no rushing',
  Финиш: 'Finish',
  'Каждое событие со стойкой': 'Each event with a lockout',
  Движение: 'Movement',
  'DOH без лямок': 'DOH without straps',
  'Под нагрузкой': 'Under load',
  'Запястье нейтрально': 'Wrist neutral',
  'Без спешки': 'No rushing',
  'пропущенные тренировки': 'missed workouts',
  'боль/суставной сигнал': 'pain/joint signal',
  'нехватка времени': 'lack of time',
  'смена оборудования': 'equipment change',
  'дефолт цикла {0} +{1}%/нед': 'cycle default {0} +{1}%/week',
  'auto +{0}%/нед (дефолт arm-builder)': 'auto +{0}%/week (arm-builder default)',
  'linear +{0}%/нед (явная ставка)': 'linear +{0}%/week (explicit rate)',
  'ставка 0%/нед (явно отключена)': 'rate 0%/week (explicitly disabled)',
  'ставка 0%/нед (не задана)': 'rate 0%/week (not set)',
  'double +{0}% между блоками (повторы +1/нед в блоке не моделируются)':
    'double +{0}% between blocks (reps +1/week within a block are not modeled)',
  'wave +{0}%/нед (базовая ставка builder{1}; блочный шаг +1.5% не моделируется)':
    'wave +{0}%/week (builder base rate{1}; block step +1.5% is not modeled)',
  'wave: ставка 0%/нед (блочный шаг builder +1.5% не моделируется, база уже в весах)':
    'wave: rate 0%/week (builder block step +1.5% is not modeled, the base is already in the weights)',
  'ставка прогрессии недоступна': 'progression rate unavailable',
  '· причина: {0} ({1})': '· reason: {0} ({1})',
  'Пересчёт с недели 1 по факту: недель плана нет — изменений нет{0}.':
    'Recalculation from week 1 based on facts: no plan weeks — no changes{0}.',
  'фактов дневника нет — план не изменён': 'no diary facts — plan not changed',
  'остаток уже пройден/заморожен — план не изменён': 'the remainder is already completed/frozen — plan not changed',
  'неделя {0} — последняя в плане, остаток не пересчитывается — план не изменён':
    'week {0} is the last in the plan, the remainder is not recalculated — plan not changed',
  'Пересчёт с недели {0} по факту: {1}{2}.': 'Recalculation from week {0} based on facts: {1}{2}.',
  'Н{0}: {1} — вес {2}→{3} кг (опережение факта, шаг +{4}% «{5}», кап workMax {6} кг).':
    'W{0}: {1} — weight {2}→{3} kg (ahead of facts, step +{4}% "{5}", workMax cap {6} kg).',
  'Н{0}: {1} — RIR+1 (кап {2}; {3}, практика).': 'W{0}: {1} — RIR+1 (cap {2}; {3}, practice).',
  'Н{0}: {1} — sets {2}→{3} (синхронизация с workSets).': 'W{0}: {1} — sets {2}→{3} (sync with workSets).',
  'Н{0}–{1}: возврат к нагрузке ({2}) — вес ≤ {3}% workMax, RIR ≥ {4}, холд ≤ {5}с (практика/эвристика).':
    'W{0}–{1}: return to load ({2}) — weight ≤ {3}% workMax, RIR ≥ {4}, hold ≤ {5} s (practice/heuristic).',
  'Н{0}–{1}: остаток пересчитан по факту (недели {2}).':
    'W{0}–{1}: the remainder was recalculated from facts (weeks {2}).',
  'ahead {0} · behind {1} · missed {2} · on_track {3}; недели < {4} заморожены, пересчитаны {5}–{6}':
    'ahead {0} · behind {1} · missed {2} · on_track {3}; weeks < {4} frozen, {5}–{6} recalculated',
  '{0}; недели < {1} заморожены, пересчитаны {2}–{3}': '{0}; weeks < {1} frozen, {2}–{3} recalculated',
  'недели < {0} заморожены, пересчитаны {1}–{2}': 'weeks < {0} frozen, {1}–{2} recalculated',
  '⚠️ Причина pain: веса без накрутки; RIR+1 (кап {0}) на рабочие недели остатка{1} — практика/эвристика, не медицинское назначение.':
    '⚠️ Reason pain: no weight increase; RIR+1 (cap {0}) for the working weeks of the remainder{1} — practice/heuristic, not a medical prescription.',
  '📅 Причина missed: повышение веса по опережению отключено; недобранные упражнения — вес без изменений и RIR+1 (практика).':
    '📅 Reason missed: weight increase ahead of facts is disabled; underperformed exercises — weight unchanged and RIR+1 (practice).',
  '⏱ Причина time: учтено в пересчёте; сокращение дней/недель — вручную в Арм-конструкторе (движок не убирает сессии).':
    '⏱ Reason time: accounted for in the recalculation; reducing days/weeks — manually in the Arm constructor (the engine does not remove sessions).',
  '🧰 Причина equipment: пересчёт на исходном оборудовании из inputSnapshot; смена инвентаря — в Арм-конструкторе.':
    '🧰 Reason equipment: recalculation on the original equipment from inputSnapshot; changing inventory — in the Arm constructor.',
  '📈 Опережение факта: шаг +{0}% ({1}) к весам {2} упр./нед. остатка с капом workMax.':
    '📈 Ahead of facts: step +{0}% ({1}) to the weights of {2} exercises/week of the remainder with the workMax cap.',
  '🔁 Факт behind/missed: вес без накрутки, RIR+1 (кап {0}) — практика (arm-set-feedback).':
    '🔁 Fact behind/missed: weight without increase, RIR+1 (cap {0}) — practice (arm-set-feedback).',
  '⛔ Часть упражнений ({0} упр./нед.) уже на капе workMax или без известного workMax — вес не повышен.':
    '⛔ Some exercises ({0} exercises/week) are already at the workMax cap or have no known workMax — weight not increased.',
  '🧩 Синхронизировано sets = workSets.length ({0} упр./нед. остатка).':
    '🧩 Synchronized sets = workSets.length ({0} exercises/week of the remainder).',
  '🩹 Возврат к нагрузке ({0}): вес ≤ {1}% workMax, RIR ≥ {2}, холд ≤ {3}с — практика/эвристика, не медицинское назначение.':
    '🩹 Return to load ({0}): weight ≤ {1}% workMax, RIR ≥ {2}, hold ≤ {3} s — practice/heuristic, not a medical prescription.',
  'ℹ️ Ставка прогрессии 0%/нед — веса по опережению не повышались ({0}).':
    'ℹ️ Progression rate 0%/week — weights were not increased ahead of facts ({0}).',
  'Изменений нагрузки нет — план оставлен без изменений (только обоснование).':
    'No load changes — the plan is left unchanged (rationale only).',
  'Подсказки — практика/эвристика, не медицинское назначение.':
    'Hints are practice/heuristic, not a medical prescription.',
  'Set (закрыть ладонь, большой виден, запястье прямо)': 'Set (close the palm, thumb visible, wrist straight)',
  'Ready (замереть, локоть-якорь)': 'Ready (freeze, elbow-anchor)',
  'Go (старт без фальстарта)': 'Go (start without a false start)',
  'Stop → мгновенное замирание': 'Stop → instant freeze',
  'Фол: плечо за центрлайн между ручками': 'Foul: shoulder past the centerline between the handles',
  'Фол: касание тела (подбородок/плечо/голова)': 'Foul: touching the body (chin/shoulder/head)',
  'Опасная позиция: плечо внутрь/вперёд руки или ниже локтя в нейтральном положении (до 2/3) — выпрямиться по крику рефери':
    'Dangerous position: shoulder inside/forward of the arm or below the elbow in the neutral position (up to 2/3) — straighten up when the referee shouts',
  'Фол: локоть оторван от подушки (просвет любой); езда на трицепсе/предплечье за край — фол':
    'Foul: elbow off the pad (any gap); riding on the triceps/forearm past the edge — foul',
  'Срыв хвата: пальцы поднял/сжал в кулак/рваная кисть — фол виновнику; обоюдно/неясно — ремни без фола':
    'Grip slip: fingers lifted/clenched into a fist/torn wrist — foul on the offender; mutual/unclear — straps without a foul',
  'Ремни: локти в центр, ладони, большие вверх; пряжка ≥2.5см выше линии запястья; умышленный срыв в проигрыше (>2/3) — поражение':
    'Straps: elbows to center, palms, thumbs up; buckle ≥2.5 cm above the wrist line; intentional slip while losing (>2/3) — loss',
  'Фол в >2/3 пути к подушке — поражение; 2 предупреждения = 1 фол, 2 фола = поражение':
    'Foul past >2/3 of the way to the pad — loss; 2 warnings = 1 foul, 2 fouls = loss',
  'Акцент: локоть-якорь — давление через подушку, замирание 3×.':
    'Focus: elbow-anchor — pressure through the pad, freeze 3×.',
  'Акцент: кор-якорь + тяга на себя, грудь раскрыта.': 'Focus: core-anchor + pull toward yourself, chest open.',
  'Акцент: containment + cup, ремень-сессия уже пройдена.':
    'Focus: containment + cup, the strap session is already done.',
  'Акцент: 30% ready-go репетиция — старт только по Go.': 'Focus: 30% ready-go rehearsal — start only on Go.',
  'Процедура + 30% ready-go': 'Procedure + 30% ready-go',
  'Репетиция set-позиции 5×5с (рефери-хват)': 'Set-position rehearsal 5×5 s (referee grip)',
  'Лёгкие старты 30% 6×3с — только тайминг, без борьбы': 'Light starts 30% 6×3 s — timing only, no fighting',
  'Объём минимальный: техника, RIR≥3.': 'Minimal volume: technique, RIR≥3.',
  'Разминка помоста + опенер': 'Platform warm-up + opener',
  'Схватки 70% по процедуре': 'Matches 70% following the procedure',
  'Разминка 40%×5 → 60%×3 → 75%×1': 'Warm-up 40%×5 → 60%×3 → 75%×1',
  'Опенер {0} кг по команде (пауза перед стартом 3с)': 'Opener {0} kg on the command (3 s pause before the start)',
  'Опенер по ощущению RPE7': 'Opener by feel at RPE7',
  'Пауза между попытками 3+ мин': 'Rest between attempts 3+ min',
  '{0} схватки × 10–12с @70% строго по: {1}': '{0} matches × 10–12 s @70% strictly following: {1}',
  'Между схватками 75–90с': 'Between matches 75–90 s',
  'Стоп по свистку — замирание, локоть не отрывать': 'Stop on the whistle — freeze, do not lift the elbow',
  'Только разминка + опенер, без максимума.': 'Warm-up + opener only, no maximum.',
  'Не красная линия: короткие раунды с техническим намерением.':
    'Not the red line: short rounds with technical intent.',
  'Ремень + замирания': 'Straps + freezes',
  'Фолы + замирания': 'Fouls + freezes',
  'Старт в ремне 4×10с изометрия @90%': 'Start in straps 4×10 s isometry @90%',
  'Вектор к себе-вбок, не рвать': 'Vector toward yourself and sideways, do not jerk',
  'Работа без ремня, но ремень рядом (штатный сценарий)': 'Work without straps, but straps nearby (standard scenario)',
  'Замирание по свистку 3×': 'Freeze on the whistle 3×',
  'Изометрия 10с, RIR≥2; боковое — минимум.': 'Isometry 10 s, RIR≥2; side work — minimum.',
  'Магнезия/канифоль + проверка стола/ремня заранее': 'Magnesium/chalk + check the table/straps in advance',
  '60с на выход — тайминг выхода отрепетирован': '60 s to come out — the exit timing has been rehearsed',
  '2 предупреждения = 1 фол, 2 фола = поражение — игра чистая': '2 warnings = 1 foul, 2 fouls = loss — clean game',
  '3+ мин между попытками': '3+ min between attempts',
  'Заявки 90/96/102 записаны': 'Attempts 90/96/102 declared',
  'Готовность к ремню при срыве': 'Strap readiness on a grip slip',
  'План изматывания на поздние раунды': 'Wear-down plan for the late rounds',
  'Стоп при потере контроля кисти (GoldenGrip) — снятие, не героизм':
    'Stop on loss of wrist control (GoldenGrip) — withdrawal, not heroism',
  'Симуляция старта (помоста): процедура + опенер{0}, без максимума до дня старта.':
    'Start simulation (platform): procedure + opener{0}, no maximum until competition day.',
  'Симуляция старта (стола): {0} схватки 70% по процедуре + ремень/фолы, красная линия запрещена.':
    'Start simulation (table): {0} matches 70% following the procedure + straps/fouls, the red line is forbidden.',
  план: 'plan',
  вариант: 'variant',
  заметка: 'note',
  'чек-ин': 'check-in',
  'решение по боли': 'pain decision',
  'профиль силы': 'strength profile',
  'payload {0}: глубина > {1} — значение заменено на null.': 'payload {0}: depth > {1} — value replaced with null.',
  'payload {0}: циклическая ссылка — значение заменено на null.':
    'payload {0}: circular reference — value replaced with null.',
  'payload {0}: удалён небезопасный ключ «{1}».': 'payload {0}: unsafe key "{1}" removed.',
  'Запись {0}[{1}] отброшена: ожидался объект.': 'Record {0}[{1}] discarded: an object was expected.',
  'Запись {0}[{1}] отброшена: отсутствует id.': 'Record {0}[{1}] discarded: id is missing.',
  'Запись {0}[{1}] отброшена: небезопасный id «{2}».': 'Record {0}[{1}] discarded: unsafe id "{2}".',
  'Запись {0}[{1}] отброшена: id длиннее {2} символов.': 'Record {0}[{1}] discarded: id longer than {2} characters.',
  'Запись {0} «{1}»: некорректный updatedAtIso — по времени она не может выиграть у валидной записи.':
    'Record {0} "{1}": invalid updatedAtIso — by time it cannot win against a valid record.',
  'Запись {0} «{1}»: некорректный deletedAtIso — поле проигнорировано.':
    'Record {0} "{1}": invalid deletedAtIso — the field was ignored.',
  'Список {0} не является массивом — проигнорирован.': 'List {0} is not an array — ignored.',
  'Дубль id «{0}» в списке {1}: оставлена детерминированно выбранная запись.':
    'Duplicate id "{0}" in list {1}: the deterministically selected record was kept.',
  'Превышен лимит {0} сущностей на вид — отброшено старейших: {1}.':
    'The limit of {0} entities per kind was exceeded — oldest discarded: {1}.',
  локальная: 'local',
  удалённая: 'remote',
  'более новая версия по updatedAtIso ({0})': 'newer version by updatedAtIso ({0})',
  'у проигравшей стороны некорректный updatedAtIso ({0})': 'the losing side has an invalid updatedAtIso ({0})',
  'равное время: tie-break по deviceId ({0})': 'equal time: tie-break by deviceId ({0})',
  'равное время: tie-break по payload ({0})': 'equal time: tie-break by payload ({0})',
  'равное время: tie-break по строке timestamp ({0})': 'equal time: tie-break by timestamp string ({0})',
  'надгробие удалило живую версию: {0}': 'tombstone deleted a live version: {0}',
  'старое надгробие не удалило более новую запись: {0}': 'an older tombstone did not delete a newer record: {0}',
  'Health-вид «{0}» не объединён: нет ARM-согласия на health-данные; возвращены только локальные записи.':
    'Health kind "{0}" was not merged: no ARM consent for health data; only local records were returned.',
  'Слияние ARM: записей {0}, конфликтов {1}, предупреждений {2};':
    'ARM merge: records {0}, conflicts {1}, warnings {2};',
  'только локально {0}, только удалённо {1}, совпало {2},': 'local only {0}, remote only {1}, identical {2},',
  'побед локально {0}, побед удалённо {1},': 'local wins {0}, remote wins {1},',
  'надгробий {0}, разрешено ничьих {1}.': 'tombstones {0}, ties broken {1}.',
  'пронация (pron)': 'pronation (pron)',
  'cup (сгибание кисти)': 'cup (wrist flexion)',
  'rising (высота костяшек)': 'rising (knuckle height)',
  'side (боковое давление)': 'side (side pressure)',
  'back (тяга назад)': 'back (back pull)',
  'hammer (нейтральный хват)': 'hammer (neutral grip)',
  'Модель проекта: сопоставление требований техники (мышцы, мёртвые точки, векторы) с вашими слабыми/сильными зонами,':
    'Project model: matching technique demands (muscles, dead points, vectors) with your weak/strong points,',
  'профилем силы и травмами. Это не РКИ, не валидированный опросник и не медицинская рекомендация: техника — навык,':
    'force profile and injuries. This is not an RCT, not a validated questionnaire and not medical advice: technique is a skill',
  'который осваивают с тренером; решение принимает атлет.': 'learned with a coach; the athlete decides.',
  'Слабая зона «{0}» входит в требования техники {1}.': 'Weak point "{0}" is one of the demands of {1}.',
  'Сильная сторона «{0}» — ключевая мышца техники {1}.': 'Strong point "{0}" is a key muscle of {1}.',
  'Диагностирована мёртвая точка «{0}».': 'Diagnosed dead point: "{0}".',
  'Профиль силы: хват {0} выше медианы ваших замеров ({1}).':
    'Force profile: {0} is above the median of your measurements ({1}).',
  'Профиль силы: хват {0} ниже медианы ваших замеров ({1}).':
    'Force profile: {0} is below the median of your measurements ({1}).',
  'Травма/боль затрагивает мышцу техники «{0}» — нагрузка ограничена, согласуйте с врачом.':
    'Injury/pain affects the technique muscle "{0}" — loading is restricted, check with a doctor.',
  'Текущая техника {0}: привычный навык получает небольшой бонус.':
    'Current technique {0}: familiar skill gets a small bonus.',
  'Недостаточно данных для подсказки техники: отметьте слабые и сильные зоны, замеры профиля силы или пройдите диагностику.':
    'Not enough data to suggest a technique: mark weak and strong points, add force-profile measurements or run diagnostics.',
  'Оставьте текущую технику {0}: профиль не даёт явного преимущества другой ({1}/100).':
    'Keep your current technique {0}: the profile shows no clear advantage for another one ({1}/100).',
  'Рекомендуется техника {0}: лучшее соответствие профилю ({1}/100; данных: {2}).':
    'Recommended technique {0}: best fit to your profile ({1}/100; data points: {2}).',
  'Явного преимущества у техник нет (лучший кандидат — {0}, {1}/100): оставьте текущую и добирайте слабые зоны.':
    'No clear edge between techniques (best candidate — {0}, {1}/100): keep your current style and build up weak points.',
  'Применить: {0} — {1}/100': 'Apply: {0} — {1}/100',
  'Fat Gripz (стартер)': 'Fat Gripz (starter)',
  'Rolling Thunder 60мм': 'Rolling Thunder 60 mm',
  'Apollon Axle 2″ (51 мм)': 'Apollon Axle 2″ (51 mm)',
  'CoC Silver Bullet (сек)': 'CoC Silver Bullet (sec)',
  'Лестница: RT — IronMind WR M 130.5 / F 77.2 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR; в LADDER_WR F 77.2); остальные ступени — пороговые ориентиры приложения, а не WR (Apollon 210 — устаревший порог; действующий IronMind WR 237.5/137.9; Saxon и Hub — внутренние ориентиры).':
    'Ladder: RT — IronMind WR M 130.5 / F 77.2 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — class leaderboard, not the absolute WR; in LADDER_WR F 77.2); the other rungs are app threshold benchmarks, not WR (Apollon 210 — outdated threshold; current IronMind WR 237.5/137.9; Saxon and Hub — internal benchmarks).',
  ориентира: 'benchmark',
  'Старт лестницы: Two Hand DOH Blue Fat Gripz DL — официальное событие Super Series Stage 2 (в зале: тяги/шраги/сгибания DOH).':
    'Ladder start: Two Hand DOH Blue Fat Gripz DL — an official Super Series Stage 2 event (in the gym: DOH deadlifts/shrugs/curls).',
  'Техника DOH чистая 4 недели → Rolling Thunder (аренда/зал с имплементом).':
    'Clean DOH technique for 4 weeks → Rolling Thunder (rent/gym with the implement).',
  '{0}: держите базу, тест раз в мезоцикл.': '{0}: hold the base, test once per mesocycle.',
  '{0} {1}% {2} (порог {3}%) → готов к {4}.': '{0} {1}% {2} (threshold {3}%) → ready for {4}.',
  '{0} {1}% {2} — до порога {3}% оставайтесь, добор объёмом RPE7.':
    '{0} {1}% {2} — stay until the {3}% threshold, build up with RPE7 volume.',
  'CoC: разминка {0} 1–2×10–12 → рабочий {1} 1–3×5–7 в отказ → вызов {2} партиалы/негативы + эспандеры.':
    'CoC: warm-up {0} 1–2×10–12 → working {1} 1–3×5–7 to failure → challenge {2} partials/negatives + grippers.',
  'Лестница пройдена до CoC Silver Bullet — удержание + специализация.':
    'Ladder completed up to CoC Silver Bullet — maintenance + specialization.',
  'Лестница: {0}': 'Ladder: {0}',
  'Ось: ротация корпуса в сторону атаки — главный фактор перелома 2026 (p<0.001). Давить ногами/кором без скрута.':
    'Axis: trunk rotation toward the attack side — the main fracture factor in 2026 (p<0.001). Push with the legs/core without twisting.',
  'Ось: разрыв линии кисть–локоть–плечо (81% переломов) — вернуть локоть-якорь и плечо в линию.':
    'Axis: broken wrist–elbow–shoulder line (81% of fractures) — restore the elbow anchor and bring the shoulder into line.',
  'Ось: запястье позади плеча — торсия плечевой кости растёт; подтянуть кисть в створ плеча.':
    'Axis: wrist behind the shoulder — humeral torsion increases; bring the wrist back into the shoulder line.',
  'Кисть разогнута назад под нагрузкой — пик брахиорадиалиса/тремор → держать cup, не отдавать запястье.':
    'Wrist extended back under load — brachioradialis peak/tremor → hold the cup, do not give up the wrist.',
  'Холод без разминки — практика/наблюдения клуба (не РКИ): разминка кисти/локтя/плеча 10–15 мин обязательна.':
    'Cold without a warm-up — club practice/observations (not an RCT): a 10–15 min wrist/elbow/shoulder warm-up is mandatory.',
  'Защита (62% переломов) + макс бокового — не рвать: изометрия/ремень, стоп при потере cup.':
    'Defense (62% of fractures) + max side pressure — do not jerk: isometry/straps, stop on loss of cup.',
  'Защита: терпеть позицией (cup + pron), не скручиваться — ждать ошибки, не героить.':
    'Defense: endure with position (cup + pron), do not twist — wait for a mistake, do not play hero.',
  'База: локоть-якорь, плечо в линии, давление ногами — side только после cup/pron.':
    'Base: elbow anchor, shoulder in line, leg drive — side only after cup/pron.',
  'мало кадров ({0} < {1}) — нужно видео длиной ≥1с и статичной камерой':
    'too few frames ({0} < {1}) — need a video of ≥1 s with a static camera',
  'нет калибровки — отметьте в кадре известный размер (например ширину кисти ~9см)':
    'no calibration — mark a known size in the frame (e.g. wrist width ~9 cm)',
  'кадры без координат/времени — пригодны {0} из {1}': 'frames without coordinates/time — {0} of {1} usable',
  'есть кадры-выбросы (шум/освещение) — трек сглажен, метрики ориентир':
    'outlier frames present (noise/lighting) — track smoothed, metrics are an estimate',
  'после сглажения точек мало — видеопоток слишком короткий':
    'too few points after smoothing — video stream is too short',
  'движения кисти не найдено (<1см размаха) — проверьте ракурс, фон и освещение':
    'no wrist movement found (<1 cm span) — check the angle, background and lighting',
  'циклы не выделились — метрики посчитаны по всему треку (один проход)':
    'cycles were not separated — metrics calculated over the whole track (single pass)',
  'единицы — сантиметры по калибровке кадра; нуль — позиция первого кадра':
    'units are centimetres from frame calibration; zero is the first-frame position',
  'Трек не построен': 'Track not built',
  'Кадров {0} · циклы не выделились': 'Frames {0} · cycles not separated',
  'Кадров {0} · циклов {1} · лучший vMax {2} ед/с · xLoop {3}':
    'Frames {0} · cycles {1} · best vMax {2} units/s · xLoop {3}',
  '15-20 открываний': '15-20 openings',
  'Делоад хвата: −40–50% объёма, RPE≤6, без негативов и максимумов.':
    'Grip deload: −40–50% volume, RPE≤6, no negatives or maxes.',
  '3 повтора': '3 reps',
  'Объём: рабочие закрытия RPE7 + негативы 5с 2×/нед; максимумы запрещены.':
    'Volume: working closes RPE7 + 5 s negatives 2×/week; maxes forbidden.',
  '1–3 повтора': '1–3 reps',
  '8-12с': '8-12 s',
  '5-8с': '5-8 s',
  'Суставная боль: пик отменён — только объём RPE7, к врачу при >недели.':
    'Joint pain: peak cancelled — RPE7 volume only, see a doctor if it lasts >1 week.',
  'Пик: 1 макс-попытка/нед как главное событие + пережим + удержание в слабом угле ≤3 сетов.':
    'Peak: 1 max attempt/week as the main event + overcrush + hold at the weak angle ≤3 sets.',
  'Интенсификация: тот же эспандер на RPE8 — другой стимул тем же железом.':
    'Intensification: the same gripper at RPE8 — a different stimulus with the same hardware.',
  'Сустав/связка/пуль: стоп движение, 3–5 дней отдых, возврат на сниженной. >недели — к врачу.':
    'Joint/tendon/pulley: stop the movement, 3–5 days rest, return at reduced load. >1 week — see a doctor.',
  'Острая/стреляющая боль: немедленный стоп.': 'Sharp/shooting pain: stop immediately.',
  'Мышечная крепатура 24–48ч — норма адаптации.': 'Muscle soreness 24–48 h is a normal adaptation.',
  'быстрый старт': 'fast start',
  темп: 'tempo',
  'медленная сила': 'slow strength',
  '3 взрывных сингла': '3 explosive singles',
  '5 быстрых пронаций': '5 fast pronations',
  '6-сек удержание в слабом углу': '6 s hold at the weak angle',
  '8 пронаций в темпе': '8 tempo pronations',
  'Ускорение через весь диапазон максимально быстро — грайнд скорость не строит.':
    'Accelerate through the whole range as fast as possible — grinding does not build speed.',
  'Медленная сила: удержания + статика в позиции срыва (Mithril), не рвать.':
    'Slow strength: holds + statics in the break position (Mithril), do not jerk.',
  'Темп: ускорение без потери позиции кисти, 90с отдых между скоростными подходами.':
    'Tempo: acceleration without losing wrist position, 90 s rest between speed sets.',
  'RFD ({0}): скорость {1}×3 RPE{2} + пронация {3}×{4}.': 'RFD ({0}): speed {1}×3 RPE{2} + pronation {3}×{4}.',
  'RFD запрещён в делоде/пике (CNS-цена) — только техника+изометрия.':
    'RFD is forbidden in deload/peak (CNS cost) — technique + isometry only.',
  плечо: 'shoulder',
  локоть: 'elbow',
  предплечье: 'forearm',
  кисть: 'wrist',
  'кисть/пальцы': 'wrist/fingers',
  'Регион не определён': 'Region not determined',
  'Сначала уточнить регион нагрузки.': 'Clarify the load region first.',
  'Острый симптом: нагрузка остановлена до осмотра': 'Acute symptom: loading stopped until examination',
  'Боль {0} ≥ {1}': 'Pain {0} ≥ {1}',
  'Боль усиливается под нагрузкой': 'Pain increases under load',
  'Повторы {0} > {1}': 'Reps {0} > {1}',
  'RIR ≤ 0: работа в отказ запрещена': 'RIR ≤ 0: training to failure is forbidden',
  'Удержание {0} > {1} с': 'Hold {0} > {1} s',
  'Стоп нагрузки; только диагностика/осмотр.': 'Load stopped; diagnostics/examination only.',
  'Снизить объём, оставить RIR≥2 и проверить реакцию.': 'Reduce volume, keep RIR≥2 and check the response.',
  'Региональные ограничения не превышены.': 'Regional restrictions have not been exceeded.',
  кг: 'kg',
  'Новичок — Phase1 15-20 RPE5-6, 3с негатив, 48ч отдых, без 100% спарринга 3 мес':
    'Beginner — Phase1 15-20 RPE5-6, 3 s negative, 48 h rest, no 100% sparring for 3 months',
  'Средний — Phase2 8-12 RPE7-8, 2 стол/нед, humerus RIR≥2':
    'Intermediate — Phase2 8-12 RPE7-8, 2 table sessions/week, humerus RIR≥2',
  'Продвинутый — Phase3 5-6 RPE9 + speed pron, специализация 3-6н':
    'Advanced — Phase3 5-6 RPE9 + speed pron, specialization 3-6 weeks',
  'Соревн. — пиковая Phase3, тейпер A 3н 0.85/0.65/0.45, side×0.5/0.3':
    'Competitive — peak Phase3, taper A 3 weeks 0.85/0.65/0.45, side×0.5/0.3',
  'Элита — индивидуализация F100/F500, периодизация Off-season→Peaking, EMG (опц)':
    'Elite — individualization of F100/F500, Off-season→Peaking periodization, EMG (optional)',
  'volumeGoal={0} (×{1} к целевым сетам, эвристика)': 'volumeGoal={0} (×{1} to the target sets, heuristic)',
  'preloaded вход: недели 1–2 +6%/+3% (эвристика)': 'preloaded entry: weeks 1–2 +6%/+3% (heuristic)',
  'flat вход: ровный объём': 'flat entry: even volume',
  'volumeWave: недельная волна [1, 0.94, 1.04, 0.97] (эвристика)':
    'volumeWave: weekly wave [1, 0.94, 1.04, 0.97] (heuristic)',
  'soreness010={0}/10: неделя 1 ×0.8, RIR +1 (практика)': 'soreness010={0}/10: week 1 ×0.8, RIR +1 (practice)',
  'deloadType={0}: множитель делода {1} (эвристика)': 'deloadType={0}: deload multiplier {1} (heuristic)',
  'Симуляция старта пропущена: план короче 2 недель — нечего репетировать.':
    'Start simulation skipped: the plan is shorter than 2 weeks — nothing to rehearse.',
  '{0} Чеклист: {1} [arm-taper:sim]': '{0} Checklist: {1} [arm-taper:sim]',
  техника: 'technique',
  'Симуляция старта ({0}) · {1}': 'Start simulation ({0}) · {1}',
  'Симуляция старта: последняя неделя — генеральная репетиция ({0})':
    'Start simulation: the last week is the dress rehearsal ({0})',
  'Симуляция старта, попытки: {0} кг.': 'Start simulation, attempts: {0} kg.',
  '60 сек на попытку (IronMind: без лимита попыток в минуту; формат события — LMS / Super Series / Worlds medley — уточняйте у организатора); лесенка {0}% — opener обязан сесть, третья за рекордом':
    '60 sec per attempt (IronMind: no limit on attempts per minute; the event format — LMS / Super Series / Worlds medley — check with the organizer); ladder {0}% — the opener must go, the third is for the record',
  'Контроль до пола, хват держит до касания; вес на пол — потом отпустить':
    'Control to the floor, the grip holds until touch; weight on the floor — then release',
  Опускание: 'Lowering',
  'Острая боль': 'Acute pain',
  Отёк: 'Swelling',
  'Щелчки в локте': 'Clicking in the elbow',
  'Онемение пальцев': 'Numbness in the fingers',
  'Перелом <6 мес': 'Fracture <6 months',
  'Storage недоступен.': 'Storage unavailable.',
};

export default DICT;
