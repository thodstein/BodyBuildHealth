/** ARM EN словарь — партиция eng-02. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  гантель: 'dumbbell',
  'блок / трос': 'cable',
  штанга: 'barbell',
  'резиновая лента': 'resistance band',
  'спец-снаряд хвата': 'grip-specific implement',
  'собственный вес': 'bodyweight',
  гиря: 'kettlebell',
  тренажёр: 'machine',
  'Levertop — рычаг для удержания': 'Levertop — horizontal lever',
  'Rolling Thunder — вращающаяся ручка 60 мм': 'Rolling Thunder — 60 mm rotating handle',
  'IronMind Hub — хаб для щипка': 'IronMind Hub — pinch hub',
  'эспандер Captains of Crush': 'Captains of Crush gripper',
  'Silver Bullet — патрон в эспандере': 'Silver Bullet — pin in a gripper',
  'Pinch Block 80 мм — деревянный блок': 'Pinch Block 80 mm — wooden block',
  'Excalibur — вращающаяся ручка 50 мм': 'Excalibur — 50 mm rotating handle',
  'Little Big Horn — конус 76→50 мм': 'Little Big Horn — 76→50 mm cone',
  'эспандер CoC Trainer (100 lb)': 'CoC Trainer gripper (100 lb)',
  'эспандер CoC No.1 (140 lb)': 'CoC No.1 gripper (140 lb)',
  'эспандер CoC No.1.5 (167.5 lb)': 'CoC No.1.5 gripper (167.5 lb)',
  'эспандер CoC No.2 (195 lb)': 'CoC No.2 gripper (195 lb)',
  'эспандер CoC No.2.5 (237.5 lb)': 'CoC No.2.5 gripper (237.5 lb)',
  'эспандер CoC No.3 (280 lb)': 'CoC No.3 gripper (280 lb)',
  'Country Crush 2″ — блок для щипка': 'Country Crush 2″ — pinch block',
  'Monster Crush 3″ — широкий блок': 'Monster Crush 3″ — wide pinch block',
  'Country Crush 2″ — одной рукой': 'Country Crush 2″ — one hand',
  'Grandfather Clock — вертикальная труба': 'Grandfather Clock — vertical pipe',
  'Raptor 3″ — толстая ручка': 'Raptor 3″ — thick handle',
  'Raptor 3″ — без большого пальца': 'Raptor 3″ — thumbless',
  'Wrist Wrench — вращающаяся ручка 60 мм': 'Wrist Wrench — 60 mm rotating handle',
  'Euro Pinch 2H — евро-пластины': 'Euro Pinch 2H — Euro plates',
  'Blockbuster Pinch — блок 2 3/8″': 'Blockbuster Pinch — 2 3/8″ block',
  'Anvil Hub — наковальня-хаб': 'Anvil Hub — anvil hub',
  'The Flask 1H — вращающаяся ручка': 'The Flask 1H — rotating handle',
  'Napalm Nightmare — вращающаяся ручка 60 мм': 'Napalm Nightmare — 60 mm rolling handle',
  'Rolling Thunder 60 мм — без большого пальца': 'Rolling Thunder 60 mm — thumbless',
  'две ручки Rolling Thunder 60 мм': 'two Rolling Thunder 60 mm handles',
  'две ручки Excalibur 50 мм': 'two Excalibur 50 mm handles',
  'IronMind Block — блок для щипка': 'IronMind Block — pinch block',
  'Saxon Bar — одной рукой': 'Saxon Bar — one hand',
  'Pinch Block 60 мм — деревянный блок': 'Pinch Block 60 mm — wooden block',
  'Silver Bullet + эспандер CoC No.2': 'Silver Bullet + CoC No.2 gripper',
  'Pinch Block — щипок большим пальцем': 'Pinch Block — thumb pinch',
  'Saxon Bar 3″ — щипковая штанга': 'Saxon Bar 3″ — pinch bar',
  'два блина гладкими наружу': 'two plates smooth side out',
  'блин за ребро одной рукой': 'plate by the edge, one hand',
  'блин за край': 'plate by the edge',
  'кувалда или рычаг': 'sledgehammer or lever',
  'кувалда, хват у конца рукояти': 'sledgehammer, end-of-handle grip',
  'Thomas Inch Dumbbell 2 3/8″ (78 кг)': 'Thomas Inch Dumbbell 2 3/8″ (78 kg)',
  'ролик для запястья': 'wrist roller',
  'ролик для запястья с гантелью': 'wrist roller with dumbbell',
  'гантель + толстые накладки Fat Gripz': 'dumbbell + Fat Gripz sleeves',
  'гантели + толстые накладки Fat Gripz': 'dumbbells + Fat Gripz sleeves',
  'свой вес + полотенце на перекладине': 'bodyweight + towel over the bar',
  'толстый гриф Fat Bar 50 мм': '50 mm Fat Bar',
  'толстый гриф Apollon Axle 51 мм (2″)': 'Apollon Axle 51 mm (2″) thick bar',
  'штанга + накладки Fat Gripz': 'barbell + Fat Gripz sleeves',
  'толстый гриф Apollon Axle 51 мм': 'Apollon Axle 51 mm thick bar',
  'штанга хватом сверху без лямок': 'barbell, double overhand, no straps',
  'свой вес + полотенце, одна рука': 'bodyweight + towel, one arm',
  'свой вес + перекладина': 'bodyweight + pull-up bar',
  'гиря у груди': 'kettlebell at the chest',
  'две гантели': 'two dumbbells',
  'гиря за ручку': 'kettlebell by the handle',
  'гиря дном вверх': 'kettlebell bottom-up',
  'гантель + Fat Gripz': 'dumbbell + Fat Gripz',
  новичок: 'beginner',
  средний: 'intermediate',
  продвинутый: 'advanced',
  'Сгибание кисти · cup-вектор': 'Wrist curl · cup vector',
  'Сгибатели запястья': 'Wrist flexors',
  'Сгибатели пальцев': 'Finger flexors',
  'Хват пальцами': 'Finger grip',
  'Предплечье лежит на скамье или колене, кисть свободно свисает за край, локоть зафиксирован.':
    'The forearm rests on the bench or knee, the wrist hangs off the edge, the elbow is locked in place.',
  'Уберите люфт: кисть в нейтральном стартовом угле, хват плотный, локоть не отрывается от опоры.':
    'Take up the slack: wrist at a neutral starting angle, grip firm, elbow stays on support.',
  'Сгибайте кисть к себе (ладонное сгибание) на контролируемую амплитуду, не проваливая кисть в разгибание.':
    'Curl the wrist toward yourself (palmar flexion) through a controlled range without letting it collapse into extension.',
  'Удерживайте согнутую кисть, не давая ей провалиться в разгибание; локоть остаётся на опоре.':
    'Hold the flexed wrist without letting it collapse into extension; the elbow stays on support.',
  'В верхней точке задержите согнутое положение кисти без расслабления хвата.':
    'At the top, hold the flexed wrist without relaxing the grip.',
  'Опускайте кисть обратно медленно, до растянутой фазы, сохраняя контроль над снарядом.':
    'Lower the wrist slowly into the stretched phase while keeping control of the implement.',
  'Предплечье на опоре неподвижно': 'Forearm stays still on support',
  'Кисть не проваливается в разгибание': 'The wrist does not collapse into extension',
  'Работает сгибание кисти, а не тяга корпусом': 'The wrist flexes — the torso does not pull',
  'Кисть проваливается в разгибание': 'The wrist collapses into extension',
  'Локоть отрывается от опоры': 'The elbow lifts off support',
  'Помощь корпусом и предплечьем': 'Torso and forearm cheat the movement',
  'Угол кисти в верхней точке — полное сгибание без завала в сторону':
    'Wrist angle at the top — full flexion without sideways collapse',
  'Положение предплечья и локтя на опоре': 'Forearm and elbow position on support',
  'Хват: кисть и пальцы держат снаряд без соскальзывания':
    'Grip: wrist and fingers hold the implement without slipping',
  'Нагрузка на кисть и локоть: разогрейте запястье перед рабочими подходами и не работайте через боль.':
    'Load on the wrist and elbow: warm up the wrist before working sets and do not train through pain.',
  'меньший вес или сопротивление, опора под предплечье и сокращённая амплитуда':
    'less weight or resistance, forearm support and a shorter range',
  'Следующий шаг — вес или сопротивление и пауза в верхней точке; темп без рывка.':
    'Next step — weight or resistance and a pause at the top; tempo without jerking.',
  'Разгибание кисти · тыльный вектор': 'Wrist extension · back-of-hand vector',
  'Разгибатели запястья': 'Wrist extensors',
  'Локтевой разгибатель запястья': 'Extensor carpi ulnaris',
  'Стабилизаторы локтя': 'Elbow stabilizers',
  'Предплечье на скамье, ладонь направлена вниз, кисть свисает за край, локоть неподвижен.':
    'Forearm on the bench, palm facing down, wrist hanging off the edge, elbow still.',
  'Зафиксируйте предплечье и локоть на опоре, кисть в нейтральном положении, хват плотный.':
    'Fix the forearm and elbow on support, wrist neutral, grip firm.',
  'Разгибайте кисть от себя (тыльное разгибание) в контролируемой амплитуде, не разворачивая плечо.':
    'Extend the wrist away from you (dorsiflexion) through a controlled range without rotating the shoulder.',
  'Удерживайте разогнутую кисть против нагрузки, не давая ей прогнуться в сгибание.':
    'Hold the extended wrist against the load without letting it collapse into flexion.',
  'В верхней точке задержите разогнутую кисть без рывка и без разворота предплечья.':
    'At the top, hold the extended wrist without jerking or rotating the forearm.',
  'Возвращайте кисть медленно, сохраняя контроль и не роняя снаряд.':
    'Return the wrist slowly, keeping control and never dropping the implement.',
  'Ладонь вниз, движение только в лучезапястном суставе': 'Palm down, movement only at the wrist joint',
  'Локоть и предплечье неподвижны': 'Elbow and forearm stay still',
  'Высокоповторный объём важнее большого веса': 'High-rep volume matters more than heavy weight',
  'Слишком тяжёлый вес и работа в отказ': 'Too heavy and training to failure',
  'Локти в стороны, рывки': 'Elbows flaring, jerking',
  'Разгибание за счёт предплечья': 'Extending with the forearm instead of the wrist',
  'Амплитуда разгибания кисти без рывка': 'Wrist extension range without jerking',
  'Локоть и предплечье на опоре без движения': 'Elbow and forearm still on support',
  'Хват: ладонь вниз, кисть ровно': 'Grip: palm down, wrist level',
  'Разгибатели устают от объёма: не идите в отказ и контролируйте локоть на всей амплитуде.':
    'Extensors fatigue from volume: do not go to failure and keep the elbow controlled through the range.',
  'меньший вес или сопротивление, подушка под предплечье и короткая амплитуда':
    'less weight or resistance, a pad under the forearm and a shorter range',
  'Следующий шаг — вес или сопротивление и высокий объём без отказа; пауза в верхней точке по самочувствию.':
    'Next step — weight or resistance and high volume short of failure; add a top pause as tolerated.',
  'Rising · подъём кисти пальцами': 'Rising · finger-driven lift',
  'Разгибатели пальцев': 'Finger extensors',
  'Короткий разгибатель большого пальца': 'Extensor pollicis brevis',
  'Лучезапястные стабилизаторы': 'Wrist stabilizers',
  'Кисть на опоре или у стола, пальцы захватывают ручку или ремень, локоть зафиксирован ниже кисти.':
    'Wrist on support or at the table, fingers gripping the handle or strap, elbow fixed below the wrist.',
  'Натяните снаряд пальцами, кисть в стартовом положении над линией локтя, плечо опущено.':
    'Take tension through the fingers, wrist at the starting position above the elbow line, shoulder down.',
  'Поднимайте кисть над линией локтя за счёт разгибателей пальцев и rising-вектора; плечо не поднимать.':
    'Lift the wrist above the elbow line using the finger extensors and the rising vector; do not lift the shoulder.',
  'Удерживайте кисть над линией локтя за счёт пальцев, плечо не поднимается.':
    'Hold the wrist above the elbow line with the fingers, without lifting the shoulder.',
  'В верхней точке задержите кисть над локтем, не разжимая пальцы.':
    'At the top, hold the wrist above the elbow without opening the fingers.',
  'Опускайте кисть медленно, сохраняя натяжение пальцев и не роняя снаряд.':
    'Lower the wrist slowly while keeping finger tension and not dropping the implement.',
  'Тянут пальцы, а не плечо': 'Fingers pull, not the shoulder',
  'Кисть выше линии локтя': 'Wrist above the elbow line',
  'Хват пальцами без провала': 'Finger grip does not collapse',
  'Тяга рукой и корпусом вместо пальцев': 'Pulling with the arm and torso instead of the fingers',
  'Кисть заваливается вниз': 'The wrist drops',
  'Плечо поднимается вместе с кистью': 'The shoulder rises with the wrist',
  'Линия кисти относительно локтя': 'Wrist line relative to the elbow',
  'Пальцы на ручке или ремне, хват не размыкается': 'Fingers on the handle or strap, grip stays closed',
  'Плечо остаётся опущенным': 'Shoulder stays down',
  'Rising нагружает пальцы и лучезапястный сустав: без рывка, умеренная прогрессия и без боли.':
    'Rising loads the fingers and wrist: no jerking, moderate progression and no training through pain.',
  'меньшее сопротивление, помощь второй рукой на старте и короткая амплитуда':
    'less resistance, help from the other hand at the start and a shorter range',
  'Сначала чистая линия кисти над локтем, затем вес или сопротивление и время удержания.':
    'First a clean wrist line above the elbow, then weight or resistance and hold time.',
  'Вращение кистей · ролик для запястья': 'Wrist rolling · forearm roller',
  'Мышцы предплечья': 'Forearm muscles',
  'Возьмите ролик обеими руками хватом сверху, предплечья перед собой, вес висит на ремне.':
    'Grip the roller with both hands overhand, forearms in front, the weight hangs on the strap.',
  'Выпрямите руки перед собой, ремень натянут, вес не раскачивается.':
    'Extend the arms in front, strap taut, the weight does not swing.',
  'Накручивайте вес вращением кистей вверх, затем раскручивайте вниз под контролем; вверх-вниз — один подход.':
    'Wind the weight up by rotating the wrists, then unwind it down under control; up and down is one set.',
  'В верхней точке не отпускайте ролик: короткая фиксация и контроль веса.':
    'At the top, do not let go of the roller: brief lock and control of the weight.',
  'Раскручивайте вес медленно, не давая ему падать и раскачивать корпус.':
    'Unwind the weight slowly without letting it drop or swing the torso.',
  'Работают кисти, а не плечи': 'The wrists work, not the shoulders',
  'Вращение полной амплитудой': 'Full-range rotation',
  'Снаряд не раскачивается': 'The implement does not swing',
  'Работа одними плечами': 'Working with the shoulders only',
  'Вращение в пол-оборота': 'Half-turn rotation',
  'Потеря контроля веса': 'Losing control of the weight',
  'Амплитуда вращения кистей': 'Wrist rotation range',
  'Плечи и локти неподвижны': 'Shoulders and elbows stay still',
  'Ровный темп накрутки и раскрутки': 'Even winding and unwinding tempo',
  'Длительная работа на предплечья: делайте паузы для хвата и не работайте через боль в локте.':
    'Long forearm work: pause for the grip and do not train through elbow pain.',
  'меньший вес на ролике, короткий отрезок накрутки и пауза для отдыха кисти':
    'less weight on the roller, a shorter winding segment and a rest pause for the wrist',
  'Сначала ровный темп и полная накрутка, затем вес или дополнительные отрезки накрутки.':
    'First an even tempo and full wind-up, then weight or extra winding segments.',
  'Локтевое отведение кисти (ulnar)': 'Ulnar deviation of the wrist',
  'Локтевой сгибатель запястья': 'Flexor carpi ulnaris',
  'Локтевые девиаторы': 'Ulnar deviators',
  'Гантель или ручка вдоль тела, предплечье на опоре, кисть в нейтральном положении.':
    'Dumbbell or handle along the body, forearm on support, wrist in a neutral position.',
  'Зафиксируйте предплечье на опоре, кисть в нейтральном стартовом положении, хват плотный.':
    'Fix the forearm on support, wrist in a neutral starting position, grip firm.',
  'Отводите кисть к мизинцу (локтевая девиация) на контролируемую амплитуду, предплечье неподвижно.':
    'Move the wrist toward the pinky (ulnar deviation) through a controlled range while the forearm stays still.',
  'В конечной точке задержите кисть у мизинца без раскачки корпуса.':
    'At the end point, hold the wrist toward the pinky without swaying the torso.',
  'Возвращайте кисть в нейтральное положение медленно, не разворачивая предплечье.':
    'Return the wrist to neutral slowly without rotating the forearm.',
  'Кисть идёт к мизинцу': 'Wrist moves toward the pinky',
  'Предплечье не разворачивается': 'Forearm does not rotate',
  'Пауза в конечной точке': 'Pause at the end point',
  'Корпус раскачивается': 'Torso sways',
  'Амплитуда за счёт предплечья': 'Range comes from the forearm',
  'Нет паузы в конечной точке': 'No pause at the end point',
  'Направление кисти к мизинцу': 'Wrist direction toward the pinky',
  'Пауза и контроль возврата': 'Pause and controlled return',
  'Лучезапястный сустав под боковой нагрузкой: умеренный вес, без рывка и без боли.':
    'Side load on the wrist joint: moderate weight, no jerking and no training through pain.',
  'меньший вес гантели, опора под предплечье и укороченная амплитуда':
    'less dumbbell weight, forearm support and a shorter range',
  'Сначала чистая локтевая девиация без раскачки, затем вес или пауза в конечной точке.':
    'First clean ulnar deviation without swaying, then weight or an end-point pause.',
  'Лучевое отведение кисти (radial)': 'Radial deviation of the wrist',
  'Лучевой сгибатель запястья': 'Flexor carpi radialis',
  'Длинный и короткий лучевые разгибатели': 'Long and short radial extensors',
  'Лучевые девиаторы': 'Radial deviators',
  'Гантель или ручка перед корпусом, предплечье на опоре, кисть в нейтральном положении.':
    'Dumbbell or handle in front of the body, forearm on support, wrist in a neutral position.',
  'Зафиксируйте предплечье и локоть, кисть в нейтральном стартовом положении, хват плотный.':
    'Fix the forearm and elbow, wrist in a neutral starting position, grip firm.',
  'Отводите кисть к большому пальцу (лучевая девиация), не разворачивая плечо и предплечье.':
    'Move the wrist toward the thumb (radial deviation) without rotating the shoulder or forearm.',
  'В конечной точке задержите кисть у большого пальца без рывка.':
    'At the end point, hold the wrist toward the thumb without jerking.',
  'Возвращайте кисть в нейтральное положение медленно и под контролем.':
    'Return the wrist to neutral slowly and under control.',
  'Кисть идёт к большому пальцу': 'Wrist moves toward the thumb',
  'Предплечье зафиксировано': 'Forearm stays fixed',
  'Без рывка и раскачки': 'No jerking or swinging',
  'Рывковое движение': 'Jerky movement',
  'Слишком большой вес': 'Too much weight',
  'Разворот плеча': 'Shoulder rotating',
  'Направление кисти к большому пальцу': 'Wrist direction toward the thumb',
  'Плечо и предплечье неподвижны': 'Shoulder and forearm stay still',
  'Контроль амплитуды без рывка': 'Controlled range without jerking',
  'Лучезапястный сустав под нагрузкой: умеренный вес, без рывка и без боли.':
    'Load on the wrist joint: moderate weight, no jerking and no training through pain.',
  'меньший вес, опора под предплечье и короткая амплитуда': 'less weight, forearm support and a shorter range',
  'Сначала чистая лучевая девиация без разворота плеча, затем вес или пауза.':
    'First clean radial deviation without shoulder rotation, then weight or a pause.',
  'Пронация · вращение внутрь': 'Pronation · inward rotation',
  'Квадратный пронатор': 'Pronator quadratus',
  'Круглый пронатор': 'Pronator teres',
  'Локоть согнут примерно до 90° и прижат к корпусу или лежит на подушке; предплечье — ось вращения.':
    'Elbow bent to about 90° and tucked by the torso or resting on a pad; the forearm is the rotation axis.',
  'Возьмите снаряд так, чтобы кисть была в нейтральном или слегка супинированном стартовом угле, локоть на опоре.':
    'Take the implement so the wrist starts neutral or slightly supinated, elbow on support.',
  'Вращайте предплечье внутрь (пронация) вокруг его оси; корпус и плечо не помогают, амплитуда рабочая.':
    'Rotate the forearm inward (pronation) around its axis; the torso and shoulder do not help, range stays working.',
  'Удерживайте пронацию под нагрузкой, локоть на опоре; корпус не помогает.':
    'Hold pronation under load, elbow on support; the torso does not help.',
  'В конечной точке пронации — короткая фиксация и пауза без расслабления хвата.':
    'At the end of pronation — a brief lock and pause without relaxing the grip.',
  'Возвращайте предплечье в стартовый угол медленно, не разворачивая плечо.':
    'Return the forearm to the starting angle slowly without rotating the shoulder.',
  'Вращает предплечье, а не плечо': 'The forearm rotates, not the shoulder',
  'Локоть 90° и не отрывается от опоры': 'Elbow at 90° stays on support',
  'Кисть держит снаряд без разворота': 'The wrist holds the implement without rolling',
  'Движение плечом и корпусом вместо вращения предплечья':
    'Moving with the shoulder and torso instead of forearm rotation',
  'Локоть отрывается': 'Elbow lifting off support',
  'Слишком резкий вес или большая амплитуда': 'Weight too abrupt or range too large',
  'Ось вращения — предплечье, а не плечо': 'Rotation axis is the forearm, not the shoulder',
  'Угол локтя и его положение на опоре': 'Elbow angle and position on support',
  'Амплитуда пронации и фиксация в конце': 'Pronation range and lock at the end',
  'Средняя суставная нагрузка: прогрессия умеренная, без рывка, при боли в локте — остановиться.':
    'Medium joint load: moderate progression, no jerking, and stop if elbow pain appears.',
  'меньший вес или сопротивление, локоть на опоре и укороченная амплитуда':
    'less weight or resistance, elbow on support and a shorter range',
  'Сначала чистая пронация без помощи плеча, затем вес, пауза или время удержания.':
    'First clean pronation without shoulder help, then weight, a pause or hold time.',
  'Супинация · вращение наружу': 'Supination · outward rotation',
  'Супинатор предплечья': 'Forearm supinator',
  'Двуглавая мышца плеча (супинация)': 'Biceps brachii (supination)',
  'Плечелучевая мышца': 'Brachioradialis',
  'Локоть согнут до 90° и зафиксирован у корпуса или на подушке, предплечье работает как ось вращения.':
    'Elbow bent to 90° and fixed by the torso or on a pad; the forearm works as the rotation axis.',
  'Возьмите снаряд пронированным или нейтральным хватом, локоть на опоре, предплечье готово к вращению наружу.':
    'Take the implement with a pronated or neutral grip, elbow on support, forearm ready to rotate outward.',
  'Вращайте предплечье наружу (супинация), сохраняя локоть на опоре; в hook-векторе добавляйте тягу локтя к бедру.':
    'Rotate the forearm outward (supination) while keeping the elbow on support; add a hip drag in the hook vector.',
  'Удерживайте супинацию и тягу локтя к бедру, не отпуская натяжение.':
    'Hold supination and the hip drag without releasing the tension.',
  'В конечной точке супинации — фиксация и пауза без расслабления хвата.':
    'At the end of supination — a lock and pause without relaxing the grip.',
  'Возвращайте предплечье медленно, не теряя контроля локтя.':
    'Return the forearm slowly without losing control of the elbow.',
  'Вращение наружу идёт из предплечья': 'Outward rotation comes from the forearm',
  'Локоть 90° и прижат к опоре': 'Elbow at 90° stays on support',
  'Хват плотный, кисть не выскальзывает': 'Grip firm, the wrist does not slip',
  'Тяга рукой без супинации': 'Pulling with the arm without supination',
  'Локоть уходит от корпуса': 'Elbow drifting from the torso',
  'Вращение плечом вместо предплечья': 'Rotating with the shoulder instead of the forearm',
  'Направление вращения — наружу': 'Rotation direction — outward',
  'Локоть на опоре, угол 90°': 'Elbow on support at 90°',
  'Тяга локтя к бедру в hook-варианте': 'Hip drag in the hook variation',
  'Средняя нагрузка на локоть и предплечье: без рывка, умеренная прогрессия, при боли — остановиться.':
    'Medium load on the elbow and forearm: no jerking, moderate progression, stop if pain appears.',
  'меньшее сопротивление, локоть на опоре и короткая амплитуда': 'less resistance, elbow on support and a short range',
  'Сначала чистая супинация без помощи плеча, затем вес или пауза в конечной точке.':
    'First clean supination without shoulder help, then weight or an end-point pause.',
  'Пронация / супинация · баланс вращений': 'Pronation / supination · rotation balance',
  'Круглый и квадратный пронаторы': 'Pronator teres and pronator quadratus',
  'Локоть согнут до 90° у корпуса или на опоре, кисть держит снаряд, предплечье — ось вращения.':
    'Elbow bent to 90° by the torso or on support, wrist holding the implement, forearm as the rotation axis.',
  'Зафиксируйте локоть, возьмите снаряд нейтральным хватом, снимите слабину.':
    'Fix the elbow, take the implement with a neutral grip and remove the slack.',
  'Попеременно вращайте предплечье внутрь и наружу под контролем, не разворачивая плечо.':
    'Alternate inward and outward forearm rotation under control without rotating the shoulder.',
  'Удерживайте рычаг или предплечье в заданном угле, не давая ему опуститься.':
    'Hold the lever or forearm at the target angle without letting it drop.',
  'В крайней точке вращения — короткая фиксация без рывка.':
    'At the end of the rotation — a brief lock without jerking.',
  'Возвращайте предплечье в нейтральное положение медленно, под контролем.':
    'Return the forearm to neutral slowly and under control.',
  'Ось вращения — предплечье': 'Rotation axis is the forearm',
  'Локоть у корпуса или на опоре': 'Elbow by the torso or on support',
  'Ровный темп без рывка': 'Even tempo without jerking',
  'Вращение плечом': 'Rotating with the shoulder',
  'Потеря контроля локтя': 'Losing control of the elbow',
  'Слишком тяжёлый снаряд ради амплитуды': 'Implement too heavy for the range',
  'Ровная ось вращения предплечья': 'Even forearm rotation axis',
  'Локоть неподвижен': 'Elbow stays still',
  'Симметрия пронации и супинации': 'Pronation and supination symmetry',
  'Умеренная нагрузка на предплечье: лёгкий снаряд, высокий объём и без боли в локте.':
    'Moderate forearm load: light implement, high volume and no elbow pain.',
  'более лёгкие булавы или резина, локоть на опоре и короткая амплитуда':
    'lighter clubs or band, elbow on support and a shorter range',
  'Сначала ровный ритм вращений без рывка, затем вес или больше повторов.':
    'First an even rotation rhythm without jerking, then weight or more reps.',
  'Молот · нейтральный хват': 'Hammer curl · neutral grip',
  'Плечевая мышца (брахиалис)': 'Brachialis',
  'Сгибатели локтя': 'Elbow flexors',
  Хват: 'Grip',
  'Стоя или сидя, локоть у корпуса, кисть в нейтральном положении (ладонь к ладони), спина нейтральна.':
    'Standing or seated, elbow by the torso, wrist neutral (palm to palm), spine neutral.',
  'Зафиксируйте локоть у корпуса, кисть нейтрально, плечи опущены, спина нейтральна.':
    'Fix the elbow by the torso, wrist neutral, shoulders down, spine neutral.',
  'Сгибайте руку в локте нейтральным хватом к плечу, не разворачивая кисть и не раскачивая корпус.':
    'Curl the elbow toward the shoulder with a neutral grip without rotating the wrist or swinging the torso.',
  'В верхней точке — пауза и пиковое сокращение без разворота кисти.':
    'At the top — a pause and peak contraction without rotating the wrist.',
  'Разгибайте локоть медленно, сохраняя нейтральный хват и контроль снаряда.':
    'Extend the elbow slowly, keeping the neutral grip and control of the implement.',
  'Нейтральный хват до конца подхода': 'Neutral grip throughout the set',
  'Локоть у корпуса': 'Elbow by the torso',
  'Без раскачки корпусом': 'No swinging the torso',
  'Раскачка корпусом': 'Swinging the torso',
  'Разворот кисти': 'Rotating the wrist',
  'Потеря нейтрального хвата': 'Losing the neutral grip',
  'Нейтральный хват и положение кисти': 'Neutral grip and wrist position',
  'Локоть у корпуса без выноса вперёд': 'Elbow by the torso without drifting forward',
  'Амплитуда сгибания и контроль возврата': 'Curl range and controlled return',
  'Локоть и поясница под нагрузкой: держите спину нейтральной и не читингуйте корпусом.':
    'Load on the elbow and lower back: keep the spine neutral and do not cheat with the torso.',
  'меньший вес, опора спины и укороченная амплитуда': 'less weight, back support and a shorter range',
  'Сначала строгий нейтральный хват, затем вес или пауза в пиковом сокращении.':
    'First a strict neutral grip, then weight or a pause at peak contraction.',
  'Обратное сгибание · пронированный хват': 'Reverse curl · pronated grip',
  'Плечелучевая мышца (брахиорадиалис)': 'Brachioradialis',
  'Локоть у корпуса, кисть развёрнута ладонью вниз (пронированный хват), спина нейтральна.':
    'Elbow by the torso, wrist turned palm down (pronated grip), spine neutral.',
  'Зафиксируйте локоть у корпуса, кисть ладонью вниз, снимите слабину снаряда.':
    'Fix the elbow by the torso, palm down, take up the slack on the implement.',
  'Сгибайте локоть пронированным хватом без разворота кисти и без рывка корпусом.':
    'Curl the elbow with a pronated grip without rotating the wrist or jerking the torso.',
  'В верхней точке — короткая фиксация без разворота кисти.': 'At the top — a brief lock without rotating the wrist.',
  'Разгибайте локоть медленно, сохраняя пронированный хват.':
    'Extend the elbow slowly while keeping the pronated grip.',
  'Пронированный хват не меняется': 'Pronated grip does not change',
  'Локти у корпуса': 'Elbows by the torso',
  'Строгая амплитуда без раскачки': 'Strict range without swinging',
  'Читинг спиной': 'Cheating with the lower back',
  'Неполная амплитуда': 'Partial range',
  'Кисть заваливается внутрь': 'The wrist collapses inward',
  'Хват ладонью вниз': 'Palm-down grip',
  'Кисть не разворачивается по ходу движения': 'The wrist does not rotate during the movement',
  'Лучезапястный сустав и локоть под нагрузкой: умеренный вес, без рывка и боли.':
    'Load on the wrist and elbow: moderate weight, no jerking and no pain.',
  'меньший вес или сопротивление, спина с опорой и короткая амплитуда':
    'less weight or resistance, back support and a short range',
  'Сначала чистая амплитуда без разворота кисти, затем вес или пауза в верхней точке.':
    'First a clean range without wrist rotation, then weight or a top pause.',
  'Сгибание локтя · бицепс': 'Elbow flexion · biceps',
  'Двуглавая мышца плеча (бицепс)': 'Biceps brachii',
  'Плечевая мышца': 'Brachialis',
  'Стоя или сидя, локти у корпуса, хват на ширине плеч, спина нейтральна.':
    'Standing or seated, elbows by the torso, shoulder-width grip, spine neutral.',
  'Выпрямите руки внизу, локти у корпуса, плечи опущены, хват плотный.':
    'Arms straight down, elbows by the torso, shoulders down, grip firm.',
  'Сгибайте локти с супинацией к плечу, не раскачивая корпус и не вынося локти вперёд.':
    'Curl the elbows with supination toward the shoulder without swinging the torso or letting the elbows drift forward.',
  'В верхней точке — пиковое сокращение и пауза без читинга корпусом.':
    'At the top — peak contraction and a pause without cheating with the torso.',
  'Разгибайте локти медленно до полной амплитуды, не роняя снаряд.':
    'Extend the elbows slowly through full range without dropping the implement.',
  'Полная амплитуда без читинга': 'Full range without cheating',
  'Корпус и поясница неподвижны': 'Torso and lower back stay still',
  'Читинг корпусом и поясницей': 'Cheating with the torso and lower back',
  'Локти уходят вперёд': 'Elbows drifting forward',
  'Положение локтей у корпуса': 'Elbow position by the torso',
  'Амплитуда сгибания и супинация кисти': 'Curl range and wrist supination',
  'Корпус без раскачки': 'Torso without swinging',
  'Нагрузка на локоть и поясницу: не читингуйте корпусом, контролируйте локоть на всей амплитуде.':
    'Load on the elbow and lower back: do not cheat with the torso and control the elbow through the range.',
  'меньший вес, опора спины и сокращённая амплитуда': 'less weight, back support and a shorter range',
  'Сначала строгая амплитуда, затем вес или пауза в пиковом сокращении.':
    'First a strict range, then weight or a pause at peak contraction.',
  'Сгибание локтя · бицепс (длинная головка)': 'Elbow flexion · biceps (long head)',
  'Длинная головка двуглавой мышцы плеча': 'Biceps brachii long head',
  'Плечо разогнуто назад на наклонной скамье, руки свисают вниз, локти неподвижны.':
    'Shoulder extended back on an incline bench, arms hanging down, elbows still.',
  'Ложитесь грудью на наклонную скамью, плечи разогнуты, руки внизу, хват плотный.':
    'Lie chest on the incline bench, shoulders extended, arms down, grip firm.',
  'Сгибайте локти с супинацией из растянутого положения, не поднимая плечи от скамьи.':
    'Curl the elbows with supination from the stretched position without lifting the shoulders off the bench.',
  'В верхней точке — супинация и пауза без помощи плечом.':
    'At the top — supination and a pause without shoulder help.',
  'Опускайте руки медленно в растянутую позицию, сохраняя контроль.':
    'Lower the arms slowly into the stretched position, keeping control.',
  'Плечо остаётся разогнутым': 'Shoulder stays extended back',
  'Супинация кисти на подъёме': 'Wrist supination on the way up',
  'Без рывка телом': 'No jerking with the body',
  'Плечо поднимается от скамьи': 'Shoulder lifting off the bench',
  'Рывок телом': 'Jerking with the body',
  'Чрезмерная амплитуда в плече': 'Excessive shoulder range',
  'Положение плеча на скамье': 'Shoulder position on the bench',
  'Растянутая позиция внизу': 'Stretched position at the bottom',
  'Растянутая позиция бицепса: умеренный вес, без рывка и без боли в локте или плече.':
    'Stretched biceps position: moderate weight, no jerking and no elbow or shoulder pain.',
  'меньший вес, меньший угол наклона и укороченная амплитуда':
    'less weight, a smaller incline angle and a shorter range',
  'Сначала контроль растянутой позиции, затем вес или пауза в верхней точке.':
    'First control the stretched position, then weight or a top pause.',
  'Сгибание локтя · бицепс (короткая головка)': 'Elbow flexion · biceps (short head)',
  'Короткая головка двуглавой мышцы плеча': 'Biceps brachii short head',
  'Плечо на подушке скамьи Скотта или локоть у внутренней стороны бедра, рука работает изолированно.':
    'Shoulder on the Scott bench pad or elbow against the inner thigh, the arm works in isolation.',
  'Зафиксируйте плечо на опоре, локоть неподвижен, кисть супинирована, хват плотный.':
    'Fix the shoulder on support, elbow still, wrist supinated, grip firm.',
  'Сгибайте локоть в укороченной позиции с супинацией, не отрывая плечо от опоры.':
    'Curl the elbow in the shortened position with supination without lifting the shoulder off support.',
  'В верхней точке — пиковое сокращение и пауза без читинга.':
    'At the top — peak contraction and a pause without cheating.',
  'Разгибайте локоть медленно, не до конца расслабляя бицепс.':
    'Extend the elbow slowly without fully relaxing the biceps.',
  'Плечо на опоре': 'Shoulder on support',
  'Пиковое сокращение без читинга': 'Peak contraction without cheating',
  'Подрыв тазом': 'Hipping the weight up',
  'Отрыв локтя от подушки': 'Elbow lifting off the pad',
  'Неполное разгибание': 'Incomplete extension',
  'Положение плеча на опоре': 'Shoulder position on support',
  'Пиковое сокращение вверху': 'Peak contraction at the top',
  'Контроль возврата': 'Controlled return',
  'Укороченная позиция под нагрузкой: умеренный вес и без рывка в нижней точке.':
    'Shortened position under load: moderate weight and no jerking at the bottom.',
  'меньший вес, подушка под плечо и сокращённая амплитуда': 'less weight, a pad under the shoulder and a shorter range',
  'Сначала чистое пиковое сокращение, затем вес или пауза в верхней точке.':
    'First a clean peak contraction, then weight or a top pause.',
  'Боковое давление · side pressure / press': 'Side pressure · side pressure / press',
  'Боковая группа плеча': 'Lateral shoulder group',
  Трицепс: 'Triceps',
  'Вращательная манжета плеча': 'Rotator cuff',
  'Кор-стабилизация': 'Core stabilization',
  'Локоть на подушке на высоте стола, плечо над локтем, предплечье по вектору давления.':
    'Elbow on the pad at table height, shoulder over the elbow, forearm along the pressure vector.',
  'Встаньте или сядьте устойчиво, локоть на подушке, кисть и предплечье зафиксированы, корпус квадратом.':
    'Stand or sit stably, elbow on the pad, wrist and forearm fixed, torso square.',
  'Давите в сторону перпендикулярно подушке или столу по вектору атаки; движение медленное, без рывка.':
    'Press sideways perpendicular to the pad or table along the attack vector; move slowly, without jerking.',
  'Удерживайте боковое давление по вектору, локоть на подушке, корпус квадратом.':
    'Hold the side pressure along the vector, elbow on the pad, torso square.',
  'В конечной точке — короткая фиксация без провала плеча; при изометрии удерживайте заданное время.':
    'At the end point — a brief lock without the shoulder collapsing; for isometrics hold for the target time.',
  'Возвращайте предплечье в стартовое положение медленно, не теряя ось давления.':
    'Return the forearm to the starting position slowly without losing the pressure axis.',
  'Локоть на подушке на высоте стола': 'Elbow on the pad at table height',
  'Давление перпендикулярно, медленно': 'Press perpendicular, slowly',
  'Корпус квадратом, без разворота': 'Torso square, no rotation',
  'Рывок и резкий старт': 'Jerking and a sudden start',
  'Локоть уходит с подушки': 'Elbow lifting off the pad',
  'Разворот корпуса и плеча': 'Torso and shoulder rotating',
  'Высота локтя и положение плеча над ним': 'Elbow height and shoulder position above it',
  'Вектор давления — перпендикулярно опоре': 'Pressure vector — perpendicular to support',
  'Скорость: медленно, без рывка': 'Speed: slow, without jerking',
  'Боковое давление нагружает плечо и локоть: работайте медленно, без рывка и с запасом сил.':
    'Side pressure loads the shoulder and elbow: work slowly, without jerking and with a reserve.',
  'меньший вес или сопротивление, изометрия у стола и медленный темп':
    'less weight or resistance, isometrics at the table and a slow tempo',
  'Прибавка веса или сопротивления умеренная (для плеча — около ≤10% в неделю по практике каталога), RIR не ниже 2.':
    'Weight or resistance increases moderately (for the shoulder about ≤10% per week per catalog practice), RIR no lower than 2.',
  'Тяга к бедру · back pressure (широчайшие)': 'Hip drag · back pressure (lats)',
  'Широчайшие мышцы спины': 'Latissimus dorsi',
  'Большая круглая мышца': 'Teres major',
  'Супинаторы (drag)': 'Supinators (drag)',
  'Локоть на опоре или у корпуса, ремень или рукоять у запястья, спина нейтральна, корпус квадратом.':
    'Elbow on support or by the torso, strap or handle at the wrist, spine neutral, torso square.',
  'Натяните трос или ремень, локоть у корпуса или на опоре, корпус квадратом, спина нейтральна.':
    'Take tension on the cable or band, elbow by the torso or on support, torso square, spine neutral.',
  'Тяните локоть к бедру или карману с супинацией, включая широчайшие; корпус не разворачивается.':
    'Pull the elbow to the hip or pocket with supination, engaging the lats; the torso does not rotate.',
  'Удерживайте тягу к бедру, локоть у корпуса, корпус квадратом.':
    'Hold the hip drag, elbow by the torso, torso square.',
  'В конечной точке — фиксация и пауза с локтем у бедра, без разворота корпуса.':
    'At the end point — a lock and pause with the elbow at the hip, without rotating the torso.',
  'Возвращайте руку вперёд медленно, сохраняя натяжение и нейтральную спину.':
    'Return the arm forward slowly while keeping tension and a neutral spine.',
  'Тяга локтем к бедру, а не кистью': 'Pull with the elbow to the hip, not the hand',
  'Локоть прижат к корпусу': 'Elbow stays close to the torso',
  'Корпус квадратом без перекоса': 'Torso square without leaning',
  'Тяга рукой без широчайших': 'Pulling with the arm without the lats',
  'Разворот корпуса': 'Rotating the torso',
  'Локоть отрывается от корпуса': 'Elbow drifting from the torso',
  'Локоть идёт к бедру или карману': 'Elbow moves to the hip or pocket',
  'Корпус и плечи квадратом': 'Torso and shoulders square',
  'Супинация кисти в финале тяги': 'Wrist supination at the end of the pull',
  'Нагрузка на широчайшие и поясницу: держите спину нейтральной и не тяните за счёт поясницы.':
    'Load on the lats and lower back: keep the spine neutral and do not pull with the lower back.',
  'меньший вес или сопротивление, опора локтя на скамью и короткая амплитуда':
    'less weight or resistance, elbow support on a bench and a shorter range',
  'Сначала тяга локтем без разворота корпуса, затем вес или пауза в конечной точке.':
    'First an elbow pull without torso rotation, then weight or an end-point pause.',
  'Внутренняя ротация плеча': 'Shoulder internal rotation',
  'Подлопаточная мышца': 'Subscapularis',
  'Широчайшая мышца': 'Latissimus dorsi',
  'Передняя дельта': 'Anterior deltoid',
  'Локоть согнут до 90° и прижат к корпусу, плечо на уровне тела; резина или трос идут от корпуса.':
    'Elbow bent to 90° and tucked by the torso, shoulder at body level; band or cable comes from the torso.',
  'Прижмите локоть к корпусу, плечо на уровне тела, слегка натяните резину или трос.':
    'Tuck the elbow by the torso, shoulder at body level, take light tension on the band or cable.',
  'Медленно вращайте плечо внутрь (кисть к животу), локоть остаётся прижатым к корпусу; не в отказ.':
    'Slowly rotate the shoulder inward (hand toward the belly), elbow stays tucked; do not train to failure.',
  'Удерживайте внутреннюю ротацию, локоть прижат к корпусу.':
    'Hold internal rotation with the elbow tucked by the torso.',
  'В конечной точке — короткая фиксация без разворота корпуса.':
    'At the end point — a brief lock without rotating the torso.',
  'Возвращайте кисть наружу медленно, сохраняя локоть у корпуса.':
    'Return the hand outward slowly while keeping the elbow by the torso.',
  'Локоть 90° и прижат к корпусу': 'Elbow at 90° tucked by the torso',
  'Вращение медленное, без рывка': 'Slow rotation without jerking',
  'Высокоповторный объём, не в отказ': 'High-rep volume, not to failure',
  'Работа через боль': 'Training through pain',
  'Слишком тяжёлое сопротивление': 'Resistance too heavy',
  'Амплитуда внутренней ротации': 'Internal rotation range',
  'Плечо не поднимается и не уходит вперёд': 'Shoulder does not rise or drift forward',
  'Манжетные мышцы: только умеренная нагрузка и высокое число повторов, без отказа и боли.':
    'Rotator cuff muscles: moderate load and high reps only, no failure and no pain.',
  'меньшее сопротивление, короткая амплитуда и лёгкая гантель или резина':
    'less resistance, a shorter range and a light dumbbell or band',
  'Сначала медленное вращение без отрыва локтя, затем сопротивление или повторы без отказа.':
    'First slow rotation without lifting the elbow, then resistance or reps short of failure.',
  'Наружная ротация плеча': 'Shoulder external rotation',
  'Подостная мышца': 'Infraspinatus',
  'Малая круглая мышца': 'Teres minor',
  'Задняя дельта': 'Posterior deltoid',
  'Локоть 90° у корпуса, плечо на уровне тела; резина, трос или гантель направлены к корпусу.':
    'Elbow at 90° by the torso, shoulder at body level; band, cable or dumbbell pulls toward the torso.',
  'Прижмите локоть к корпусу, плечо на уровне тела, слегка натяните снаряд.':
    'Tuck the elbow by the torso, shoulder at body level, take light tension on the implement.',
  'Вращайте плечо наружу, не отрывая локоть от корпуса; лопатки сведены, движение медленное.':
    'Rotate the shoulder outward without lifting the elbow from the torso; shoulder blades squeezed, movement slow.',
  'Удерживайте наружную ротацию, локоть 90° у корпуса, лопатки сведены.':
    'Hold external rotation, elbow at 90° by the torso, shoulder blades squeezed.',
  'В конечной точке — короткая фиксация с сведёнными лопатками.':
    'At the end point — a brief lock with the shoulder blades squeezed.',
  'Возвращайте кисть к корпусу медленно, не теряя контроля локтя.':
    'Return the hand toward the torso slowly without losing control of the elbow.',
  'Локоть 90° у корпуса': 'Elbow at 90° by the torso',
  'Кисть вращается наружу, локоть не уходит': 'Hand rotates outward, elbow stays tucked',
  'Лопатки сведены, без рывка': 'Shoulder blades squeezed, no jerking',
  'Отрыв локтя от корпуса': 'Elbow lifting from the torso',
  'Слишком тяжёлый вес': 'Too much weight',
  'Локоть 90° и прижат': 'Elbow at 90° and tucked',
  'Вращение наружу без разворота корпуса': 'Outward rotation without torso rotation',
  'Лопатки и плечо стабильны': 'Shoulder blades and shoulder stable',
  'Манжетные мышцы: умеренная нагрузка, без отказа; при боли в плече остановиться.':
    'Rotator cuff muscles: moderate load, no failure; stop if shoulder pain appears.',
  'меньшее сопротивление или лёгкая гантель, короткая амплитуда':
    'less resistance or a light dumbbell, a shorter range',
  'Сначала медленная наружная ротация без отрыва локтя, затем сопротивление или повторы.':
    'First slow external rotation without lifting the elbow, then resistance or reps.',
  'Hook drag · супинация + тяга': 'Hook drag · supination + pull',
  Супинаторы: 'Supinators',
  'Широчайшие мышцы': 'Latissimus dorsi',
  'Локоть на опоре или у корпуса, кисть в супинированном стартовом угле, трос или ремень натянуты.':
    'Elbow on support or by the torso, wrist at a supinated starting angle, cable or band taut.',
  'Возьмите рукоять супинированным хватом, локоть на опоре, корпус квадратом, натяните трос.':
    'Take the handle with a supinated grip, elbow on support, torso square, tighten the cable.',
  'Супинируйте предплечье и тяните локоть к бедру, как в hook drag; корпус квадратом, без рывка.':
    'Supinate the forearm and drag the elbow toward the hip as in a hook drag; torso square, no jerking.',
  'Удерживайте супинацию и тягу локтя к бедру, корпус квадратом.': 'Hold supination and the hip drag, torso square.',
  'В конечной точке — фиксация с локтем у бедра и супинированной кистью.':
    'At the end point — a lock with the elbow at the hip and the wrist supinated.',
  'Возвращайте предплечье в стартовое положение медленно, не отпуская корпус.':
    'Return the forearm to the starting position slowly without losing the torso position.',
  'Супинация + тяга локтя к бедру': 'Supination + elbow drag to the hip',
  'Локоть на опоре': 'Elbow on support',
  'Хват плотный': 'Grip firm',
  'Тяга плечом без супинации': 'Pulling with the shoulder without supination',
  'Рывок корпусом': 'Jerking the torso',
  'Кисть выскальзывает': 'The wrist slips',
  'Супинация кисти и тяга локтя к бедру': 'Wrist supination and elbow drag to the hip',
  'Корпус без разворота': 'Torso without rotation',
  'Средняя нагрузка на локоть и предплечье: умеренный вес и без рывка.':
    'Medium load on the elbow and forearm: moderate weight and no jerking.',
  'Сначала чистая супинация с тягой локтя, затем вес или пауза в конечной точке.':
    'First clean supination with the elbow drag, then weight or an end-point pause.',
  'Кор-якорь · антиротация': 'Core anchor · anti-rotation',
  'Косые мышцы живота': 'Obliques',
  'Поперечная мышца живота': 'Transverse abdominis',
  'Квадратная мышца поясницы': 'Quadratus lumborum',
  'Стойка устойчивая, как за столом, или вис на перекладине; таз и плечи в одной плоскости, корпус квадратом.':
    'Stable stance as at the table or hanging from a bar; pelvis and shoulders in one plane, torso square.',
  'Займите устойчивую стойку, стопы на ширине плеч, таз и плечи в одной плоскости, слегка натяните резину или трос.':
    'Take a stable stance, feet shoulder-width, pelvis and shoulders in one plane, take light tension on the band or cable.',
  'Удерживайте корпус квадратом, сопротивляясь развороту и наклону; движение ровное, без раскачки.':
    'Keep the torso square, resisting rotation and leaning; move evenly without swinging.',
  'Удерживайте корпус квадратом, сопротивляясь боковой тяге или развороту.':
    'Keep the torso square, resisting the side pull or rotation.',
  'В конечной точке — фиксация корпуса без разворота таза и плеч.':
    'At the end point — a torso lock without rotating the pelvis or shoulders.',
  'Возвращайтесь в исходное положение медленно, не теряя ось корпуса.':
    'Return to the starting position slowly without losing the torso axis.',
  'Корпус и таз квадратом': 'Torso and pelvis square',
  'Без разворота и раскачки': 'No rotation or swinging',
  'Дыхание ровное, не тужиться': 'Steady breathing, no straining',
  'Разворот таза и корпуса': 'Pelvis and torso rotating',
  Раскачка: 'Swinging',
  'Задержка дыхания и натуживание': 'Holding the breath and straining',
  'Корпус и таз в одной плоскости': 'Torso and pelvis in one plane',
  'Плечи не разворачиваются': 'Shoulders do not rotate',
  'Ровное дыхание без задержки': 'Even breathing without breath-holding',
  'Кор-стабилизация: без натуживания и задержки дыхания; при боли в спине или поясе остановиться.':
    'Core stabilization: no straining or breath-holding; stop if lower-back pain appears.',
  'меньшее сопротивление или амплитуда, устойчивее стойка и короче время удержания':
    'less resistance or range, a more stable stance and a shorter hold',
  'Сначала ровная ось корпуса без разворота, затем сопротивление или время удержания.':
    'First a level torso axis without rotation, then resistance or hold time.',
  'Ноги-якорь · базовая стойкость': 'Legs anchor · base stability',
  Квадрицепсы: 'Quadriceps',
  'Ягодичные мышцы': 'Glutes',
  'Задняя цепь бедра': 'Posterior thigh chain',
  'Стопы устойчиво на полу, спина нейтральна, снаряд у груди или в руках, взгляд вперёд.':
    'Feet firmly on the floor, spine neutral, implement at the chest or in the hands, eyes forward.',
  'Займите устойчивую стойку, стопы всей плоскостью на полу, спина нейтральна, хват или положение снаряда зафиксированы.':
    'Take a stable stance, feet flat on the floor, spine neutral, grip or implement position locked.',
  'Опускайтесь или тяните под контролем, сохраняя нейтральную спину и равновесие; корпус не заваливается в сторону.':
    'Lower or pull under control while keeping a neutral spine and balance; the torso does not lean sideways.',
  'Удерживайте устойчивую стойку с нейтральной спиной и снарядом под контролем.':
    'Hold a stable stance with a neutral spine and the implement under control.',
  'В конечной точке — короткая фиксация без потери равновесия.':
    'At the end point — a brief lock without losing balance.',
  'Возвращайтесь в исходное положение медленно, через стопы и корпус.':
    'Return to the starting position slowly through the feet and torso.',
  'Спина нейтральна': 'Spine neutral',
  'Колени по направлению носков': 'Knees follow the toes',
  'Стопы всей плоскостью на полу': 'Feet flat on the floor',
  'Округление спины': 'Rounding the back',
  'Завал коленей внутрь': 'Knees caving inward',
  'Потеря равновесия': 'Losing balance',
  'Нейтральная спина и положение таза': 'Neutral spine and pelvis position',
  'Колени по линии носков': 'Knees in line with the toes',
  'Равновесие и полная стопа на полу': 'Balance and full foot contact',
  'Ноги-якорь: сначала техника и равновесие, затем вес; при боли в спине или колене остановиться.':
    'Legs anchor: technique and balance first, then weight; stop if back or knee pain appears.',
  'меньший вес, дополнительная опора и сокращённая глубина': 'less weight, extra support and a shallower depth',
  'Сначала чистая техника и равновесие, затем вес или глубина амплитуды.':
    'First clean technique and balance, then weight or range depth.',
  'Хват-поддержка · удержание снаряда': 'Support grip · holding the implement',
  'Сгибатели пальцев (хват-поддержка)': 'Finger flexors (support grip)',
  'Стабилизаторы хвата': 'Grip stabilizers',
  'Широчайшие (в тягах)': 'Lats (in pulls)',
  'Возьмите снаряд хватом сверху без лямок, кисть обхватывает ручку, спина нейтральна, плечи над снарядом.':
    'Take the implement with an overhand grip and no straps, hand wraps the handle, spine neutral, shoulders over the implement.',
  'Поднимайте или удерживайте снаряд за счёт хвата-поддержки, не раскрывая пальцы; корпус и спина — жёсткая опора.':
    'Lift or hold the implement with the support grip without opening the fingers; the torso and spine stay rigid.',
  'Удерживайте снаряд за счёт хвата-поддержки, пальцы не раскрываются, спина нейтральна.':
    'Hold the implement with the support grip, fingers do not open, spine neutral.',
  'В верхней точке или в удержании — фиксация хвата без раскрытия пальцев.':
    'At the top or in the hold — a grip lock without opening the fingers.',
  'Опускайте снаряд под контролем, не роняя его и не раскрывая хват раньше времени.':
    'Lower the implement under control without dropping it or opening the grip early.',
  'Хват сверху без лямок': 'Overhand grip, no straps',
  'Пальцы обхватывают ручку, кисть не раскрывается': 'Fingers wrap the handle, the hand does not open',
  'Спина нейтральна, плечи над снарядом': 'Spine neutral, shoulders over the implement',
  'Лямки или разнохват вместо хвата-поддержки': 'Straps or mixed grip instead of support grip',
  'Раскрытие пальцев на подъёме': 'Fingers opening on the lift',
  'Хват: пальцы обхватывают снаряд, кисть не раскрывается': 'Grip: fingers wrap the implement, the hand does not open',
  'Положение спины и плеч над снарядом': 'Spine and shoulder position over the implement',
  'Снаряд не вращается бесконтрольно': 'The implement does not rotate out of control',
  'Хват-снаряды: проверьте состояние ручек и ремня, ладони сухие; без рывка и без работы через боль.':
    'Grip implements: check handles and strap, keep hands dry; no jerking and no training through pain.',
  'меньший вес или диаметр ручки, помощь второй рукой и сокращённое время удержания':
    'less weight or a thinner handle, help from the other hand and a shorter hold',
  'Сначала чистое удержание или подъём без лямок, затем вес или время удержания.':
    'First a clean hold or lift without straps, then weight or hold time.',
  'Хват-щипок · pinch grip': 'Pinch grip',
  'Большой палец (сгибатели и противопоставление)': 'Thumb (flexors and opposition)',
  'Межкостные мышцы': 'Interosseous muscles',
  'Ладонные мышцы': 'Palmar muscles',
  'Захватите снаряд щипком: большой палец с одной стороны, четыре пальца с другой, кисть ровно.':
    'Take the implement in a pinch: thumb on one side, four fingers on the other, wrist level.',
  'Поставьте большой палец против четырёх, кисть ровно, снимите слабину и проверьте, что снаряд не соскальзывает.':
    'Set the thumb against the four fingers, wrist level, remove the slack and check that the implement does not slip.',
  'Сжимайте и удерживайте снаряд щипком, не давая ему соскользнуть; поднимайте или тяните плавно, без рывка.':
    'Squeeze and hold the implement in a pinch without letting it slip; lift or pull smoothly without jerking.',
  'Удерживайте щипок, не давая снаряду соскользнуть; большой палец противостоит четырём.':
    'Hold the pinch without letting the implement slip; the thumb opposes the four fingers.',
  'В верхней точке — фиксация щипка без соскальзывания и без рывка.':
    'At the top — a pinch lock without slipping and without jerking.',
  'Опускайте снаряд медленно, сохраняя щипок до касания опоры.':
    'Lower the implement slowly, keeping the pinch until it touches support.',
  'Большой палец противостоит четырём пальцам': 'Thumb opposes the four fingers',
  'Кисть ровно, без разворота': 'Wrist level, no rotation',
  'Снаряд не соскальзывает': 'The implement does not slip',
  'Снаряд соскальзывает из щипка': 'The implement slips out of the pinch',
  'Кисть заваливается в сторону': 'The wrist collapses sideways',
  'Положение большого пальца и четырёх пальцев': 'Position of the thumb and four fingers',
  'Снаряд не соскальзывает и не вращается': 'The implement does not slip or rotate',
  'Плавность подъёма и удержания': 'Smooth lift and hold',
  'Щипок нагружает большой палец и ладонь: проверьте поверхность снаряда, без рывка и боли.':
    'Pinch loads the thumb and palm: check the implement surface, no jerking and no pain.',
  'меньший вес, более узкий или удобный блок и короткое время удержания':
    'less weight, a narrower or more comfortable block and a shorter hold',
  'Сначала чистое удержание без соскальзывания, затем вес или время удержания.':
    'First a clean hold without slipping, then weight or hold time.',
  'Хват-дробление · crush grip': 'Crush grip',
  'Сгибатели пальцев (дробление)': 'Finger flexors (crush)',
  'Сгибатели большого пальца': 'Thumb flexors',
  'Возьмите эспандер или ручку в ладонь, ручки у основания пальцев, предплечье на опоре или у корпуса.':
    'Take the gripper or handle in the palm, handles at the base of the fingers, forearm on support or by the torso.',
  'Посадите эспандер в ладонь ручками к основанию пальцев, предплечье зафиксируйте, хват готов.':
    'Seat the gripper in the palm with the handles at the base of the fingers, fix the forearm, grip ready.',
  'Сжимайте эспандер до касания ручек, затем контролируемо разжимайте; без рывка и без потери посадки в ладони.':
    'Squeeze the gripper until the handles touch, then open under control; no jerking and no losing the palm seat.',
  'Удерживайте сжатие эспандера или патрона, не разжимая ручки.':
    'Hold the gripper or pin squeeze without opening the handles.',
  'В сжатом положении — фиксация ручек без рывка и проскальзывания.':
    'In the closed position — a handle lock without jerking or slipping.',
  'Разжимайте эспандер медленно, до полной амплитуды, не роняя его.':
    'Open the gripper slowly through full range without dropping it.',
  'Ручки эспандера у основания пальцев': 'Gripper handles at the base of the fingers',
  'Сжатие до касания ручек': 'Squeeze until the handles touch',
  'Разжимание под контролем': 'Controlled opening',
  'Эспандер сползает с ладони': 'The gripper slips off the palm',
  'Рывковое сжатие': 'Jerky squeeze',
  'Работа через боль в пальцах': 'Training through finger pain',
  'Посадка эспандера в ладони': 'Gripper seat in the palm',
  'Полное сжатие до касания ручек': 'Full close until the handles touch',
  'Контролируемое разжимание': 'Controlled opening',
  'Дробящий хват: без частых максимумов и через боль; следите за кожей ладони и суставами пальцев.':
    'Crush grip: no frequent maxima and no training through pain; watch palm skin and finger joints.',
  'более лёгкий эспандер или неполное сжатие с короткой амплитудой':
    'an easier gripper or a partial squeeze with a short range',
  'Сначала полное закрытие с фиксацией, затем ступень эспандера или время удержания.':
    'First a full close with a lock, then a gripper step or hold time.',
  'Большой палец · оппозиция и щипок': 'Thumb · opposition and pinch',
  'Мышца, противопоставляющая большой палец': 'Opponens pollicis',
  'Короткий сгибатель большого пальца': 'Flexor pollicis brevis',
  'Короткая отводящая мышца большого пальца': 'Abductor pollicis brevis',
  Тенар: 'Thenar',
  'Кисть на опоре, большой палец свободно двигается; резина или блок фиксированы для изолированной работы пальца.':
    'Hand on support, thumb free to move; band or block fixed for isolated thumb work.',
  'Положите кисть на опору, зафиксируйте запястье, наденьте резину или поставьте блок под большой палец.':
    'Place the hand on support, fix the wrist, put the band on or set the block under the thumb.',
  'Отводите или противопоставляйте большой палец против сопротивления либо удерживайте блок щипком, не помогая кистью.':
    'Abduct or oppose the thumb against resistance or hold the block in a thumb pinch without help from the hand.',
  'Удерживайте блок щипком большого пальца, не помогая кистью.':
    'Hold the block in a thumb pinch without help from the hand.',
  'В конечной точке — короткая фиксация большого пальца без рывка.':
    'At the end point — a brief thumb lock without jerking.',
  'Возвращайте большой палец в исходное положение медленно, под контролем.':
    'Return the thumb to the starting position slowly and under control.',
  'Работает большой палец, а не кисть': 'The thumb works, not the hand',
  'Полная контролируемая амплитуда': 'Full controlled range',
  'Без рывка и боли в основании пальца': 'No jerking or pain at the thumb base',
  'Помощь кистью и запястьем': 'Help from the hand and wrist',
  'Слишком тугая резина': 'Band too tight',
  'Изолированное движение большого пальца': 'Isolated thumb movement',
  'Кисть и запястье неподвижны': 'Hand and wrist stay still',
  'Контроль амплитуды и возврата': 'Controlled range and return',
  'Большой палец чувствителен к перегрузке: умеренное сопротивление, без боли в основании пальца.':
    'The thumb is sensitive to overload: moderate resistance, no pain at the thumb base.',
  'более мягкая резина или меньший блок и короткая амплитуда': 'a softer band or a smaller block and a short range',
  'Сначала изолированное движение без помощи кисти, затем сопротивление или время удержания.':
    'First isolated movement without hand help, then resistance or hold time.',
  'Кор-якорь · подъём коленей в висе': 'Core anchor · hanging knee raise',
  'Прямая мышца живота': 'Rectus abdominis',
  'Подвздошно-поясничная мышца': 'Hip flexors',
  'Хват на перекладине': 'Bar grip',
  'Повисните на перекладине хватом сверху, плечи активны, корпус без раскачки.':
    'Hang from the bar with an overhand grip, shoulders active, torso without swinging.',
  'Поднимайте колени к груди без раскачки и разворота таза, затем контролируемо опускайте.':
    'Raise the knees toward the chest without swinging or rotating the pelvis, then lower under control.',
  'В верхней точке — короткая пауза с поднятыми коленями без раскачки.':
    'At the top — a brief pause with the knees raised and no swinging.',
  'Опускайте колени медленно, не раскачивая корпус.': 'Lower the knees slowly without swinging the torso.',
  'Хват сверху, плечи активны': 'Overhand grip, shoulders active',
  'Подъём коленей без раскачки': 'Knee raise without swinging',
  'Таз не разворачивается': 'Pelvis does not rotate',
  'Подъём за счёт маха ногами': 'Lifting with leg momentum',
  'Задержка дыхания': 'Holding the breath',
  'Подъём коленей к груди без раскачки': 'Knee raise toward the chest without swinging',
  'Хват на перекладине и активные плечи': 'Bar grip and active shoulders',
  'Таз и корпус без разворота': 'Pelvis and torso without rotation',
  'Вис и подъём коленей нагружают хват и кор: без раскачки и без натуживания.':
    'Hanging and knee raises load the grip and core: no swinging and no straining.',
  'Press-цепь · разгибание по вектору давления': 'Press chain · extension along the pressure vector',
  'Разгибайте локоть по вектору бокового давления, локоть зафиксирован на опоре или у корпуса; корпус квадратом.':
    'Extend the elbow along the side-pressure vector, elbow fixed on support or by the torso; torso square.',
  'Трицепс разгибает локоть по вектору давления': 'Triceps extends the elbow along the pressure vector',
  'Локоть зафиксирован': 'Elbow stays fixed',
  'Корпус квадратом, без рывка': 'Torso square, no jerking',
  'Рывок и разворот корпуса': 'Jerking and rotating the torso',
  'Локоть уходит с опоры': 'Elbow leaving support',
  'Давление не по вектору': 'Pressing off the vector',
  'Разгибание локтя по вектору давления': 'Elbow extension along the pressure vector',
  'Локоть на опоре или у корпуса': 'Elbow on support or by the torso',
  'Корпус квадратом без разворота': 'Torso square without rotation',
  'Разгибайте локоть по вектору бокового давления, локоть зафиксирован у корпуса; корпус квадратом.':
    'Extend the elbow along the side-pressure vector, elbow fixed by the torso; torso square.',
  'Локоть зафиксирован у корпуса': 'Elbow stays by the torso',
  'Локоть уходит вперёд': 'Elbow drifting forward',
  'Press-цепь · замок локтя по вектору давления': 'Press chain · short elbow lock along the pressure vector',
  'Разгибайте локоть по вектору бокового давления в коротком замке, локоть на подушке; корпус квадратом.':
    'Extend the elbow into a short lock along the side-pressure vector, elbow on the pad; torso square.',
  'Короткий замок локтя по вектору давления': 'Short elbow lock along the pressure vector',
  'Локоть на подушке': 'Elbow on the pad',
  'Замок локтя по вектору давления': 'Elbow lock along the pressure vector',
  'Rising · containment пальцев': 'Rising · finger containment',
  'Стабилизаторы пальцев': 'Finger stabilizers',
  'Наденьте резину на пальцы, кисть на опоре, локоть зафиксирован.':
    'Put the band over the fingers, wrist on support, elbow fixed.',
  'Разводите пальцы против резины, не давая пальцам распахнуться (containment).':
    'Spread the fingers against the band without letting them open (containment).',
  'В конечной точке — короткая фиксация пальцев без раскрытия.':
    'At the end point — a brief finger lock without opening.',
  'Возвращайте пальцы в исходное положение под контролем резины.':
    'Return the fingers to the start under band control.',
  'Пальцы не распахиваются': 'Fingers do not spread open',
  'Резина натянута ровно': 'Band tension is even',
  'Кисть и локоть на опоре': 'Wrist and elbow on support',
  'Пальцы раскрываются': 'Fingers opening',
  'Помощь кистью и плечом': 'Help from the hand and shoulder',
  'Рывок резиной': 'Jerking the band',
  'Containment: пальцы не распахиваются': 'Containment: fingers do not open',
  'Натяжение резины на пальцах': 'Band tension on the fingers',
  'Кисть на опоре неподвижна': 'Wrist still on support',
  'Пальцы и лучезапястный сустав: мягкая резина, без рывка и боли.':
    'Fingers and wrist: a light band, no jerking and no pain.',
  'Rising · containment пальцев (удержание)': 'Rising · finger containment (hold)',
  'Резина раскрывает пальцы, кисть на опоре, локоть зафиксирован.':
    'The band opens the fingers, wrist on support, elbow fixed.',
  'Удерживайте пальцы закрытыми против резины, не давая им распахнуться (containment).':
    'Hold the fingers closed against the band without letting them open (containment).',
  'Удерживайте пальцы закрытыми против резины, не давая им распахнуться.':
    'Hold the fingers closed against the band without letting them open.',
  'В удержании — фиксация пальцев без раскрытия.': 'In the hold — a finger lock without opening.',
  'Плавно отпустите резину и верните пальцы в исходное положение.':
    'Release the band smoothly and return the fingers to the start.',
  'Face pull · задняя дельта и ротаторы': 'Face pull · rear delt and rotators',
  'Ротаторная манжета плеча': 'Rotator cuff',
  'Мышцы лопаток': 'Scapular muscles',
  'Резина закреплена на уровне лица, кисти держат концы, корпус устойчив.':
    'Band anchored at face height, hands hold the ends, torso stable.',
  'Тяните резину к подбородку, разводя кисти и сводя лопатки; корпус не раскачивается.':
    'Pull the band toward the chin while spreading the wrists and squeezing the shoulder blades; torso stays still.',
  'В конечной точке сведите лопатки и задержите кисти у лица.':
    'At the end point, squeeze the shoulder blades and hold the hands by the face.',
  'Возвращайте руки вперёд медленно, сохраняя натяжение резины.':
    'Return the hands forward slowly while keeping band tension.',
  'Лопатки сведены': 'Shoulder blades squeezed',
  'Кисти расходятся у лица': 'Hands spread by the face',
  'Лёгкий высокоповторный объём': 'Light high-rep volume',
  'Слишком тяжёлая резина': 'Band too heavy',
  'Плечи поднимаются к ушам': 'Shoulders rising to the ears',
  'Лопатки сведены, плечи опущены': 'Shoulder blades squeezed, shoulders down',
  'Плечевой пояс: лёгкая резина и высокое число повторов, без рывка и боли.':
    'Shoulder girdle: light band and high reps, no jerking and no pain.',
  'Levertop · статическое удержание рычага': 'Levertop · static lever hold',
  'Пронаторы предплечья': 'Forearm pronators',
  'Супинаторы предплечья': 'Forearm supinators',
  'Стабилизаторы кисти': 'Wrist stabilizers',
  'Возьмите рычаг за рукоять, локоть на опоре, кисть в нейтральном положении, рычаг горизонтально.':
    'Grip the lever handle, elbow on support, wrist neutral, lever horizontal.',
  'Удерживайте рычаг горизонтально, не давая ему опуститься; кисть и предплечье в статическом напряжении, плечо не помогает.':
    'Hold the lever horizontal without letting it drop; wrist and forearm stay under static tension, the shoulder does not help.',
  'Удерживайте рычаг горизонтально, не давая ему опуститься; кисть и предплечье в статическом напряжении.':
    'Hold the lever horizontal without letting it drop; wrist and forearm stay under static tension.',
  'Держите линию рычага ровно, без качания и провала кисти.':
    'Keep the lever line steady without swaying or wrist collapse.',
  'Плавно опустите рычаг на опору, не роняя его.': 'Lower the lever onto the support smoothly without dropping it.',
  'Рычаг горизонтально': 'Lever horizontal',
  'Плечо не помогает': 'Shoulder does not help',
  'Кисть не проваливается': 'Wrist does not collapse',
  'Рычаг опускается до вертикали': 'Lever dropping toward vertical',
  'Нет фиксации кисти': 'No wrist lock',
  'Слишком тяжёлый рычаг': 'Lever too heavy',
  'Горизонталь рычага': 'Lever horizontal line',
  'Кисть и предплечье в статике': 'Wrist and forearm under static load',
  'Плечо и корпус не помогают': 'Shoulder and torso do not help',
  'Статическая нагрузка на предплечье: умеренный рычаг, без рывка и боли в локте.':
    'Static forearm load: moderate lever, no jerking and no elbow pain.',
  'Sledge Choke · удержание кувалды горизонтально': 'Sledge Choke · horizontal sledgehammer hold',
  'Возьмите кувалду за конец рукояти, локоть на опоре, кисть в пронированном положении.':
    'Grip the sledgehammer at the end of the handle, elbow on support, wrist pronated.',
  'Удерживайте кувалду горизонтально хватом у конца, не давая ей опуститься; пронаторы работают статически.':
    'Hold the sledgehammer horizontal with the end grip without letting it drop; the pronators work statically.',
  'Удерживайте кувалду горизонтально хватом у конца, не давая ей опуститься.':
    'Hold the sledgehammer horizontal with the end grip without letting it drop.',
  'Держите горизонталь без качания и проворота кисти.':
    'Keep the horizontal line steady without swaying or wrist rolling.',
  'Плавно опустите кувалду на опору.': 'Lower the sledgehammer onto the support smoothly.',
  'Хват у конца рукояти': 'Grip at the end of the handle',
  'Горизонталь без качания': 'Horizontal line without swaying',
  'Кувалда заваливается': 'The sledgehammer dropping',
  'Помощь плечом': 'Shoulder helping',
  'Слишком тяжёлая кувалда': 'Sledgehammer too heavy',
  'Горизонталь кувалды': 'Sledgehammer horizontal line',
  'Кисть не проворачивается': 'The wrist does not roll',
  'Рычаг давит на кисть и локоть: умеренный вес и без рывка.':
    'The lever loads the wrist and elbow: moderate weight and no jerking.',
  'Хук-сгибание · супинация + сгибатель локтя': 'Hook curl · supination + elbow flexor',
  'Двуглавая мышца плеча': 'Biceps brachii',
  'Локоть на скамье Скотта, хват супинированный, предплечье на подушке.':
    'Elbow on the Scott bench, supinated grip, forearm on the pad.',
  'Сгибайте локоть супинированным хватом к плечу, как в hook на столе; плечо не поднимается.':
    'Curl the elbow with a supinated grip toward the shoulder, as in a table hook; the shoulder stays down.',
  'В верхней точке — супинация и пиковое сокращение без отрыва локтя.':
    'At the top — supination and peak contraction without lifting the elbow.',
  'Разгибайте локоть медленно, сохраняя супинацию.': 'Extend the elbow slowly while keeping supination.',
  'Супинированный хват': 'Supinated grip',
  'Без читинга плечом': 'No shoulder cheating',
  'Оторванный локоть': 'Elbow lifting',
  'Читинг плечом': 'Shoulder cheating',
  'Локоть на скамье Скотта': 'Elbow on the Scott bench',
  'Плечо не поднимается': 'Shoulder stays down',
  'Локоть на подушке: без рывка и без читинга, умеренный вес.':
    'Elbow on the pad: no jerking and no cheating, moderate weight.',
  'Silver Bullet · удержание патрона': 'Silver Bullet · pin hold',
  'Зажмите ручки эспандера, патрон Silver Bullet удерживайте пальцами в сжатом эспандере.':
    'Squeeze the gripper handles, holding the Silver Bullet pin with the fingers inside the closed gripper.',
  'Сжимайте ручки эспандера с патроном Silver Bullet и удерживайте патрон, не давая ему выпасть.':
    'Squeeze the gripper handles with the Silver Bullet pin and hold the pin without letting it drop.',
  'Держите патрон на весу заданное время, не разжимая ручки.':
    'Hold the pin for the target time without opening the handles.',
  'Медленно разожмите эспандер и снимите патрон.': 'Slowly open the gripper and remove the pin.',
  'Патрон зажат в эспандере': 'Pin held inside the gripper',
  'Ручки сомкнуты': 'Handles closed',
  'Без рывка и проскальзывания': 'No jerking or slipping',
  'Патрон выпадает': 'The pin drops',
  'Неполное сжатие ручек': 'Incomplete handle close',
  'Рывковое удержание': 'Jerky hold',
  'Патрон удерживается в эспандере': 'Pin stays in the gripper',
  'Кисть и предплечье стабильны': 'Wrist and forearm stable',
  'Дробящее удержание: без частых максимумов и через боль; следите за кожей ладони.':
    'Crush hold: no frequent maxima and no training through pain; watch palm skin.',
  'Удержание гири дном вверх · стабилизация кисти': 'Bottom-up kettlebell hold · wrist stabilization',
  'Возьмите гирю за ручку дном вверх, локоть согнут у корпуса, кисть в нейтральном положении.':
    'Take the kettlebell by the handle bottom-up, elbow bent by the torso, wrist neutral.',
  'Удерживайте гирю дном вверх, не давая ей наклониться; кисть и предплечье стабилизируют вертикаль.':
    'Hold the kettlebell bottom-up without letting it tilt; the wrist and forearm stabilize the vertical.',
  'Держите вертикаль без качания, плечо расслаблено.': 'Keep the vertical steady without swaying, shoulder relaxed.',
  'Плавно опустите гирю на опору.': 'Lower the kettlebell onto the support smoothly.',
  'Гиря дном вверх': 'Kettlebell bottom-up',
  'Кисть держит вертикаль': 'Wrist holds the vertical',
  'Плечо расслаблено': 'Shoulder relaxed',
  'Гиря заваливается': 'The kettlebell tilts',
  'Кисть прогибается': 'The wrist bends back',
  'Слишком тяжёлая гиря': 'Kettlebell too heavy',
  'Вертикаль гири': 'Kettlebell vertical line',
  'Положение кисти и предплечья': 'Wrist and forearm position',
  'Стабилизация кисти: умеренный вес гири, без рывка и боли в запястье.':
    'Wrist stabilization: moderate kettlebell weight, no jerking and no wrist pain.',
  'Пронация · гиря дном вверх': 'Pronation · bottom-up kettlebell',
  'Возьмите гирю за ручку дном вверх, локоть у корпуса, кисть пронирована.':
    'Take the kettlebell by the handle bottom-up, elbow by the torso, wrist pronated.',
  'Удерживайте гирю дном вверх с пронированной кистью, не давая ей наклониться; локоть у корпуса.':
    'Hold the kettlebell bottom-up with a pronated wrist without letting it tilt; elbow stays by the torso.',
  'Удерживайте гирю дном вверх с пронированной кистью, не давая ей наклониться.':
    'Hold the kettlebell bottom-up with a pronated wrist without letting it tilt.',
  'Держите вертикаль без качания, корпус не помогает.':
    'Keep the vertical steady without swaying, torso does not help.',
  'Кисть пронирована': 'Wrist pronated',
  'Кисть разворачивается': 'The wrist rotates',
  'Помощь корпусом': 'Torso helping',
  'Пронация кисти': 'Wrist pronation',
  'Пронация под нагрузкой: умеренный вес гири и без рывка.':
    'Pronation under load: moderate kettlebell weight and no jerking.',
  'Возьмите гантели Fat Gripz хватом сверху без лямок, спина нейтральна, плечи над снарядом.':
    'Take the Fat Gripz dumbbells with an overhand grip and no straps, spine neutral, shoulders over the implements.',
  'Идите с гантелями Fat Gripz 20–30 м, не раскрывая пальцы; корпус и спина жёсткие, шаг ровный.':
    'Walk 20–30 m with the Fat Gripz dumbbells without opening the fingers; torso and spine stay rigid, steps even.',
  'Удерживайте гантели Fat Gripz хватом сверху, пальцы не раскрываются, спина нейтральна.':
    'Hold the Fat Gripz dumbbells with an overhand grip, fingers do not open, spine neutral.',
  'В конце отрезка — фиксация хвата без раскрытия пальцев и без наклона корпуса.':
    'At the end of the walk — a grip lock without opening the fingers or leaning the torso.',
  'Возьмитесь за полотенце на перекладине хватом сверху, плечи активны, ноги не раскачиваются.':
    'Grip the towel over the bar with an overhand grip, shoulders active, legs do not swing.',
  'Подтягивайтесь на полотенце хватом сверху без лямок, не раскрывая пальцы; корпус без раскачки.':
    'Pull up on the towel with an overhand grip and no straps, without opening the fingers; torso without swinging.',
  'Удерживайте хват на полотенце, пальцы не раскрываются, плечи активны.':
    'Hold the towel grip, fingers do not open, shoulders active.',
  'Повисните на полотенце, перекинутом через перекладину, хватом сверху; плечи активны, хват закрыт.':
    'Hang on the towel over the bar with an overhand grip; shoulders active, grip closed.',
  'Удерживайте вис на полотенце, не раскрывая пальцы и не соскальзывая; плечи активны.':
    'Hold the towel hang without opening the fingers or slipping; shoulders active.',
  'Повисните на полотенце одной рукой, плечо активно, хват закрыт, корпус без раскачки.':
    'Hang on the towel with one arm, shoulder active, grip closed, torso without swinging.',
  'Удерживайте вис на полотенце одной рукой, не раскрывая пальцы; плечо активно.':
    'Hold the one-arm towel hang without opening the fingers; shoulder active.',
  'Удерживайте хват на полотенце одной рукой, пальцы не раскрываются, плечо активно.':
    'Hold the one-arm towel grip, fingers do not open, shoulder active.',
  'Возьмите гирю за ручку, плечо расслаблено, кисть обхватывает ручку.':
    'Take the kettlebell by the handle, shoulder relaxed, hand wraps the handle.',
  'Удерживайте гирю за ручку 30–60 с, не раскрывая пальцы; плечо расслаблено, корпус ровный.':
    'Hold the kettlebell by the handle for 30–60 s without opening the fingers; shoulder relaxed, torso level.',
  'Удерживайте гирю за ручку, не раскрывая пальцы; плечо расслаблено.':
    'Hold the kettlebell by the handle without opening the fingers; shoulder relaxed.',
  'Выжмите рукоять блока вперёд и удерживайте корпус квадратом, сопротивляясь развороту; руки прямые.':
    'Press the cable handle forward and keep the torso square, resisting rotation; arms straight.',
  'Рукоять выжата вперёд': 'Handle pressed forward',
  'Руки прямые, дыхание ровное': 'Arms straight, steady breathing',
  'Сгибание рук': 'Bending the arms',
  'Раскачка и задержка дыхания': 'Swinging and holding the breath',
  'Корпус квадратом, плечи не разворачиваются': 'Torso square, shoulders do not rotate',
  'к мизинцу': 'toward the pinky',
  'к большому пальцу': 'toward the thumb',
  снаряд: 'implement',
  'Сила на зону «{0}»': 'Strength for {0}',
  'Поддержка армрестлинг-паттерна «{0}»': 'Supporting the armwrestling and armlifting pattern of {0}',
  '«{0}» развивает: {1} В армрестлинге и армлифтинге: {2} Вектор — {3}; снаряд — {4}; техника: {5}.':
    '"{0}" develops: {1} In armwrestling and armlifting: {2} Vector — {3}; implement — {4}; technique: {5}.',
  '{0} {1} Снаряд: {2}.': '{0} {1} Implement: {2}.',
  'Подготовка «{0}»: {1}. {2}': 'Setup for "{0}": {1}. {2}',
  'Старт: {0} Инвентарь — {1}.': 'Start: {0} Implement — {1}.',
  '{0} «{1}»: {2} Цель — {3}.': '{0} of "{1}": {2} Target — {3}.',
  'Поле каталога: пауза {0} с (ориентир, не норматив); время удержания — по технике выше.':
    'Catalog field: pause {0} s (reference, not a norm); hold time follows the technique above.',
  'Пауза в целевой точке — {0} с (ориентир каталога, не норматив).':
    'Pause at the target point — {0} s (catalog reference, not a norm).',
  'Акцент на пиковом сокращении.': 'Emphasis on the peak contraction.',
  'Растянутая фаза — под контролем.': 'Stretched phase — under control.',
  'Короткая фиксация без расслабления.': 'Brief lock without relaxing.',
  'Фиксация «{0}»: {1} {2}': 'Lock of "{0}": {1} {2}',
  'Возврат: плавно выйдите из удержания «{0}», не роняя снаряд, и вернитесь в исходное положение.':
    'Return: ease out of the "{0}" hold without dropping the implement and return to the starting position.',
  'Возврат: {0} Следующий повтор «{1}» начинайте из той же исходной точки.':
    'Return: {0} Start the next rep of "{1}" from the same starting point.',
  'Дыхание ровное, без натуживания и задержки: вдох на расслаблении, выдох на усилии в удержании «{0}».':
    'Keep breathing steady without straining or holding your breath: inhale on relaxation, exhale on effort in the "{0}" hold.',
  'Вдох на подготовке или опускании, выдох на рабочей фазе «{0}»; не задерживать дыхание на повторе.':
    'Inhale on the setup or lowering phase, exhale on the working phase of "{0}"; do not hold your breath on a rep.',
  'без паузы': 'no pause',
  'пауза {0} с в целевой точке': 'pause {0} s at the target point',
  'пиковое сокращение': 'peak contraction',
  'растянутая фаза под контролем': 'stretched phase under control',
  'без выраженных акцентов': 'no pronounced emphasis',
  'Темп «{0}»: {1}. Ориентир каталога: {2}; без рывка.': 'Tempo of "{0}": {1}. Catalog reference: {2}; no jerking.',
  '60–90 с': '60–90 s',
  '120–180 с': '120–180 s',
  '90–120 с': '90–120 s',
  '45–60 с': '45–60 s',
  '30–45 с': '30–45 s',
  'Отдых между подходами «{0}»: {1} (эвристика по усталости упражнения, не норматив).':
    'Rest between sets of "{0}": {1} (exercise-fatigue heuristic, not a norm).',
  'Контролируйте амплитуду «{0}» без рывка': 'Control the "{0}" range without jerking',
  'Держите технику «{0}» чистой': 'Keep the "{0}" technique clean',
  'Работа на рывке и потеря контроля техники': 'Jerky work and loss of technique control',
  'Погоня за весом в ущерб чистой технике': 'Chasing weight instead of clean technique',
  'Высокая нагрузка на сустав в «{0}»: умеренная прогрессия (около ≤10% в неделю по практике каталога) и RIR не ниже 2, без рывка.':
    'High joint load in "{0}": moderate progression (about ≤10% per week per catalog practice) and RIR no lower than 2, no jerking.',
  'Продвинутый уровень: сначала освойте облегчённый подготовительный вариант «{0}».':
    'Advanced level: first master a lighter preparatory version of "{0}".',
  'Без резкой боли и онемения: при острой или стойкой боли в локте, кисти или плече — остановить «{0}» и обратиться к врачу.':
    'No sharp pain or numbness: if sharp or persistent pain appears in the elbow, wrist or shoulder, stop "{0}" and consult a doctor.',
  'Юниоры и подростки — только под наблюдением тренера или взрослого.':
    'Juniors and teenagers — only under coach or adult supervision.',
  'Повышайте вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.':
    'Increase the weight when all sets at the top of the rep range with RIR 1–2 are completed for two sessions in a row.',
  'Прогрессия «{0}»: {1} {2}': 'Progression for "{0}": {1} {2}',
  'Регрессия «{0}»: {1}': 'Regression for "{0}": {1}',
  'практика с PMID/DOI + каталог ARM (не медицинская норма)':
    'practice with PMID/DOI + ARM catalog (not a medical norm)',
  'методика проекта и практика каталога ARM (эвристика, не медицинская норма)':
    'project method and ARM catalog practice (heuristic, not a medical norm)',
  'каталог ARM + практика/эвристика (не медицинская норма)': 'ARM catalog + practice/heuristic (not a medical norm)',
  '3D-анимация упражнения': '3D exercise animation',
  'Видео-демонстрация': 'Video demonstration',
  'Исходное положение': 'Starting position',
  'Рабочая фаза': 'Working phase',
  'Фиксация / пик': 'Lock / peak',
  Возврат: 'Return',
  'Вектор «{0}»: {1}': '"{0}" vector: {1}',
  '{0} показывает движение «{1}» на зону «{2}» со снарядом: {3}. Смотрите на ключевые точки: {4}. Ролик демонстрирует общую схему движения, а не индивидуальную амплитуду.':
    '{0} shows the movement of "{1}" for {2} with the implement: {3}. Watch the key points: {4}. This clip demonstrates the general movement pattern, not individual range of motion.',
  'Демонстрация движения: это не индивидуальная техника и не медицинская рекомендация.':
    'Movement demonstration: not individual coaching or medical advice.',
  'контролируемая техника': 'controlled technique',
  'Техническая анимация-схема: «{0}»': 'Technical animation scheme: "{0}"',
  'Локальная техническая анимация-схема (640×640, 24 fps, 3.0 с) для упражнения «{0}» ({1}), снаряд: {2}. В кадре — фазы «Исходное → Движение → Фиксация», стрелка направления, дуга угла сустава с градусами, подпись снаряда, RU/EN-имя и ключевая подсказка «{3}». Схема показывает вектор и рабочую амплитуду ({4}); это не видео-съёмка и не норматив.':
    'Local technical animation scheme (640×640, 24 fps, 3.0 s) for "{0}" ({1}), implement: {2}. The frame shows the phases "Start → Movement → Lock", a direction arrow, a joint-angle arc in degrees, the implement caption, the RU/EN exercise name and the key cue "{3}". It illustrates the movement vector and working range ({4}); this is a scheme, not video footage and not a norm.',
  'Техническая анимация-схема: это не видео-съёмка и не норматив; показаны направление движения и угол сустава, а не индивидуальная техника и не медицинская рекомендация.':
    'Technical animation scheme: this is not video footage and not a norm; it shows movement direction and joint angle, not individual coaching or medical advice.',
  'зона ARM': 'ARM zone',
  'Контролируемая техника «{0}» на зону «{1}».': 'Controlled technique for "{0}" targeting {1}.',
  'контролируемый вектор': 'controlled vector',
};

export default DICT;
