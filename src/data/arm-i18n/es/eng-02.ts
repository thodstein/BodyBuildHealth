/** ARM ES словарь — партиция eng-02. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  гантель: 'mancuerna',
  'блок / трос': 'polea / cable',
  штанга: 'barra',
  'резиновая лента': 'banda elástica',
  'спец-снаряд хвата': 'implemento específico de agarre',
  'собственный вес': 'peso corporal',
  гиря: 'pesa rusa',
  тренажёр: 'máquina',
  'Levertop — рычаг для удержания': 'Levertop — palanca de retención',
  'Rolling Thunder — вращающаяся ручка 60 мм': 'Rolling Thunder — mango giratorio de 60 mm',
  'IronMind Hub — хаб для щипка': 'IronMind Hub — cubo para pinza',
  'эспандер Captains of Crush': 'gripper Captains of Crush',
  'Silver Bullet — патрон в эспандере': 'Silver Bullet — cartucho en el gripper',
  'Pinch Block 80 мм — деревянный блок': 'Pinch Block 80 mm — bloque de madera',
  'Excalibur — вращающаяся ручка 50 мм': 'Excalibur — mango giratorio de 50 mm',
  'Little Big Horn — конус 76→50 мм': 'Little Big Horn — cono 76→50 mm',
  'эспандер CoC Trainer (100 lb)': 'gripper CoC Trainer (100 lb)',
  'эспандер CoC No.1 (140 lb)': 'gripper CoC No.1 (140 lb)',
  'эспандер CoC No.1.5 (167.5 lb)': 'gripper CoC No.1.5 (167.5 lb)',
  'эспандер CoC No.2 (195 lb)': 'gripper CoC No.2 (195 lb)',
  'эспандер CoC No.2.5 (237.5 lb)': 'gripper CoC No.2.5 (237.5 lb)',
  'эспандер CoC No.3 (280 lb)': 'gripper CoC No.3 (280 lb)',
  'Country Crush 2″ — блок для щипка': 'Country Crush 2″ — bloque de pinza',
  'Monster Crush 3″ — широкий блок': 'Monster Crush 3″ — bloque ancho',
  'Country Crush 2″ — одной рукой': 'Country Crush 2″ — a una mano',
  'Grandfather Clock — вертикальная труба': 'Grandfather Clock — tubo vertical',
  'Raptor 3″ — толстая ручка': 'Raptor 3″ — mango grueso',
  'Raptor 3″ — без большого пальца': 'Raptor 3″ — sin pulgar',
  'Wrist Wrench — вращающаяся ручка 60 мм': 'Wrist Wrench — mango giratorio de 60 mm',
  'Euro Pinch 2H — евро-пластины': 'Euro Pinch 2H — discos europeos',
  'Blockbuster Pinch — блок 2 3/8″': 'Blockbuster Pinch — bloque de 2 3/8″',
  'Anvil Hub — наковальня-хаб': 'Anvil Hub — cubo de yunque',
  'The Flask 1H — вращающаяся ручка': 'The Flask 1H — mango giratorio',
  'Napalm Nightmare — вращающаяся ручка 60 мм': 'Napalm Nightmare — mango giratorio de 60 mm',
  'Rolling Thunder 60 мм — без большого пальца': 'Rolling Thunder 60 mm — sin pulgar',
  'две ручки Rolling Thunder 60 мм': 'dos mangos Rolling Thunder de 60 mm',
  'две ручки Excalibur 50 мм': 'dos mangos Excalibur de 50 mm',
  'IronMind Block — блок для щипка': 'IronMind Block — bloque de pinza',
  'Saxon Bar — одной рукой': 'Saxon Bar — a una mano',
  'Pinch Block 60 мм — деревянный блок': 'Pinch Block 60 mm — bloque de madera',
  'Silver Bullet + эспандер CoC No.2': 'Silver Bullet + gripper CoC No.2',
  'Pinch Block — щипок большим пальцем': 'Pinch Block — pinza con el pulgar',
  'Saxon Bar 3″ — щипковая штанга': 'Saxon Bar 3″ — barra de pinza',
  'два блина гладкими наружу': 'dos discos con la cara lisa hacia fuera',
  'блин за ребро одной рукой': 'disco por el canto con una mano',
  'блин за край': 'disco por el borde',
  'кувалда или рычаг': 'mazo o palanca',
  'кувалда, хват у конца рукояти': 'mazo, agarre en el extremo del mango',
  'Thomas Inch Dumbbell 2 3/8″ (78 кг)': 'Thomas Inch Dumbbell 2 3/8″ (78 kg)',
  'ролик для запястья': 'rodillo de muñeca',
  'ролик для запястья с гантелью': 'rodillo de muñeca con mancuerna',
  'гантель + толстые накладки Fat Gripz': 'mancuerna + fundas gruesas Fat Gripz',
  'гантели + толстые накладки Fat Gripz': 'mancuernas + fundas gruesas Fat Gripz',
  'свой вес + полотенце на перекладине': 'peso corporal + toalla sobre la barra',
  'толстый гриф Fat Bar 50 мм': 'barra gruesa Fat Bar de 50 mm',
  'толстый гриф Apollon Axle 51 мм (2″)': 'barra gruesa Apollon Axle de 51 mm (2″)',
  'штанга + накладки Fat Gripz': 'barra + fundas Fat Gripz',
  'толстый гриф Apollon Axle 51 мм': 'barra gruesa Apollon Axle de 51 mm',
  'штанга хватом сверху без лямок': 'barra con agarre prono sin correas',
  'свой вес + полотенце, одна рука': 'peso corporal + toalla, una mano',
  'свой вес + перекладина': 'peso corporal + barra fija',
  'гиря у груди': 'pesa rusa al pecho',
  'две гантели': 'dos mancuernas',
  'гиря за ручку': 'pesa rusa por el asa',
  'гиря дном вверх': 'pesa rusa con la base hacia arriba',
  'гантель + Fat Gripz': 'mancuerna + Fat Gripz',
  новичок: 'principiante',
  средний: 'intermedio',
  продвинутый: 'avanzado',
  'Сгибание кисти · cup-вектор': 'Flexión de muñeca · vector cup',
  'Сгибатели запястья': 'Flexores de la muñeca',
  'Сгибатели пальцев': 'Flexores de los dedos',
  'Хват пальцами': 'Agarre con los dedos',
  'Предплечье лежит на скамье или колене, кисть свободно свисает за край, локоть зафиксирован.':
    'El antebrazo descansa sobre el banco o la rodilla, la muñeca cuelga libre del borde y el codo queda fijado.',
  'Уберите люфт: кисть в нейтральном стартовом угле, хват плотный, локоть не отрывается от опоры.':
    'Elimina la holgura: muñeca en el ángulo inicial neutro, agarre firme y el codo no se separa del apoyo.',
  'Сгибайте кисть к себе (ладонное сгибание) на контролируемую амплитуду, не проваливая кисть в разгибание.':
    'Flexiona la muñeca hacia ti (flexión palmar) en un rango controlado, sin dejar que la muñeca caiga en extensión.',
  'Удерживайте согнутую кисть, не давая ей провалиться в разгибание; локоть остаётся на опоре.':
    'Mantén la muñeca flexionada sin permitir que caiga en extensión; el codo permanece en el apoyo.',
  'В верхней точке задержите согнутое положение кисти без расслабления хвата.':
    'En el punto superior, mantén la muñeca flexionada sin relajar el agarre.',
  'Опускайте кисть обратно медленно, до растянутой фазы, сохраняя контроль над снарядом.':
    'Baja la muñeca lentamente hasta la fase estirada, manteniendo el control del implemento.',
  'Предплечье на опоре неподвижно': 'El antebrazo permanece inmóvil en el apoyo',
  'Кисть не проваливается в разгибание': 'La muñeca no cae en extensión',
  'Работает сгибание кисти, а не тяга корпусом': 'Trabaja la flexión de la muñeca, no el tirón del tronco',
  'Кисть проваливается в разгибание': 'La muñeca cae en extensión',
  'Локоть отрывается от опоры': 'El codo se separa del apoyo',
  'Помощь корпусом и предплечьем': 'Ayuda con el tronco y el antebrazo',
  'Угол кисти в верхней точке — полное сгибание без завала в сторону':
    'Ángulo de la muñeca en el punto superior: flexión completa sin desviarse hacia un lado',
  'Положение предплечья и локтя на опоре': 'Posición del antebrazo y del codo en el apoyo',
  'Хват: кисть и пальцы держат снаряд без соскальзывания': 'Agarre: muñeca y dedos sujetan el implemento sin resbalar',
  'Нагрузка на кисть и локоть: разогрейте запястье перед рабочими подходами и не работайте через боль.':
    'Carga en muñeca y codo: calienta la muñeca antes de las series de trabajo y no entrenes con dolor.',
  'меньший вес или сопротивление, опора под предплечье и сокращённая амплитуда':
    'menos peso o resistencia, apoyo bajo el antebrazo y amplitud reducida',
  'Следующий шаг — вес или сопротивление и пауза в верхней точке; темп без рывка.':
    'Siguiente paso: peso o resistencia y pausa en el punto superior; tempo sin tirones.',
  'Разгибание кисти · тыльный вектор': 'Extensión de muñeca · vector dorsal',
  'Разгибатели запястья': 'Extensores de la muñeca',
  'Локтевой разгибатель запястья': 'Extensor cubital del carpo',
  'Стабилизаторы локтя': 'Estabilizadores del codo',
  'Предплечье на скамье, ладонь направлена вниз, кисть свисает за край, локоть неподвижен.':
    'Antebrazo sobre el banco, palma hacia abajo, muñeca colgando del borde y codo inmóvil.',
  'Зафиксируйте предплечье и локоть на опоре, кисть в нейтральном положении, хват плотный.':
    'Fija el antebrazo y el codo en el apoyo, muñeca en posición neutra y agarre firme.',
  'Разгибайте кисть от себя (тыльное разгибание) в контролируемой амплитуде, не разворачивая плечо.':
    'Extiende la muñeca hacia fuera (extensión dorsal) en una amplitud controlada, sin rotar el hombro.',
  'Удерживайте разогнутую кисть против нагрузки, не давая ей прогнуться в сгибание.':
    'Mantén la muñeca extendida contra la carga sin dejar que caiga en flexión.',
  'В верхней точке задержите разогнутую кисть без рывка и без разворота предплечья.':
    'En el punto superior, mantén la muñeca extendida sin tirones y sin rotar el antebrazo.',
  'Возвращайте кисть медленно, сохраняя контроль и не роняя снаряд.':
    'Baja la muñeca lentamente, manteniendo el control y sin soltar el implemento.',
  'Ладонь вниз, движение только в лучезапястном суставе':
    'Palma hacia abajo, movimiento solo en la articulación de la muñeca',
  'Локоть и предплечье неподвижны': 'Codo y antebrazo inmóviles',
  'Высокоповторный объём важнее большого веса': 'El volumen alto en repeticiones importa más que el peso elevado',
  'Слишком тяжёлый вес и работа в отказ': 'Peso demasiado alto y trabajo al fallo',
  'Локти в стороны, рывки': 'Codos hacia fuera, tirones',
  'Разгибание за счёт предплечья': 'Extensión a costa del antebrazo',
  'Амплитуда разгибания кисти без рывка': 'Amplitud de extensión de la muñeca sin tirones',
  'Локоть и предплечье на опоре без движения': 'Codo y antebrazo inmóviles en el apoyo',
  'Хват: ладонь вниз, кисть ровно': 'Agarre: palma hacia abajo, muñeca recta',
  'Разгибатели устают от объёма: не идите в отказ и контролируйте локоть на всей амплитуде.':
    'Los extensores se fatigan con el volumen: no llegues al fallo y controla el codo en toda la amplitud.',
  'меньший вес или сопротивление, подушка под предплечье и короткая амплитуда':
    'menos peso o resistencia, almohadilla bajo el antebrazo y amplitud corta',
  'Следующий шаг — вес или сопротивление и высокий объём без отказа; пауза в верхней точке по самочувствию.':
    'Siguiente paso: peso o resistencia y volumen alto sin llegar al fallo; pausa arriba según tolerancia.',
  'Rising · подъём кисти пальцами': 'Rising · elevación de la muñeca con los dedos',
  'Разгибатели пальцев': 'Extensores de los dedos',
  'Короткий разгибатель большого пальца': 'Extensor corto del pulgar',
  'Лучезапястные стабилизаторы': 'Estabilizadores de la muñeca',
  'Кисть на опоре или у стола, пальцы захватывают ручку или ремень, локоть зафиксирован ниже кисти.':
    'Muñeca en el apoyo o en la mesa, los dedos agarran el mango o la correa, el codo fijado por debajo de la muñeca.',
  'Натяните снаряд пальцами, кисть в стартовом положении над линией локтя, плечо опущено.':
    'Tensa el implemento con los dedos, muñeca en la posición inicial por encima de la línea del codo, hombro relajado.',
  'Поднимайте кисть над линией локтя за счёт разгибателей пальцев и rising-вектора; плечо не поднимать.':
    'Eleva la muñeca por encima de la línea del codo con los extensores de los dedos y el vector rising; no levantes el hombro.',
  'Удерживайте кисть над линией локтя за счёт пальцев, плечо не поднимается.':
    'Mantén la muñeca por encima de la línea del codo con los dedos, sin levantar el hombro.',
  'В верхней точке задержите кисть над локтем, не разжимая пальцы.':
    'En el punto superior, mantén la muñeca por encima del codo sin abrir los dedos.',
  'Опускайте кисть медленно, сохраняя натяжение пальцев и не роняя снаряд.':
    'Baja la muñeca lentamente, manteniendo la tensión en los dedos y sin soltar el implemento.',
  'Тянут пальцы, а не плечо': 'Tiran los dedos, no el hombro',
  'Кисть выше линии локтя': 'Muñeca por encima de la línea del codo',
  'Хват пальцами без провала': 'El agarre con los dedos no se pierde',
  'Тяга рукой и корпусом вместо пальцев': 'Tirar con el brazo y el tronco en vez de con los dedos',
  'Кисть заваливается вниз': 'La muñeca se cae hacia abajo',
  'Плечо поднимается вместе с кистью': 'El hombro sube junto con la muñeca',
  'Линия кисти относительно локтя': 'Línea de la muñeca respecto al codo',
  'Пальцы на ручке или ремне, хват не размыкается': 'Dedos en el mango o la correa, el agarre no se abre',
  'Плечо остаётся опущенным': 'El hombro permanece bajo',
  'Rising нагружает пальцы и лучезапястный сустав: без рывка, умеренная прогрессия и без боли.':
    'Rising carga los dedos y la articulación de la muñeca: sin tirones, progresión moderada y sin dolor.',
  'меньшее сопротивление, помощь второй рукой на старте и короткая амплитуда':
    'menos resistencia, ayuda de la otra mano en el inicio y amplitud corta',
  'Сначала чистая линия кисти над локтем, затем вес или сопротивление и время удержания.':
    'Primero una línea limpia de la muñeca por encima del codo, luego peso o resistencia y tiempo de mantenimiento.',
  'Вращение кистей · ролик для запястья': 'Rotación de muñecas · rodillo de muñeca',
  'Мышцы предплечья': 'Músculos del antebrazo',
  'Возьмите ролик обеими руками хватом сверху, предплечья перед собой, вес висит на ремне.':
    'Sujeta el rodillo con ambas manos en agarre prono, antebrazos al frente, el peso cuelga de la correa.',
  'Выпрямите руки перед собой, ремень натянут, вес не раскачивается.':
    'Extiende los brazos al frente, correa tensa, el peso no se balancea.',
  'Накручивайте вес вращением кистей вверх, затем раскручивайте вниз под контролем; вверх-вниз — один подход.':
    'Enrolla el peso girando las muñecas hacia arriba y luego desenróllalo hacia abajo con control; arriba y abajo es una serie.',
  'В верхней точке не отпускайте ролик: короткая фиксация и контроль веса.':
    'En el punto superior no sueltes el rodillo: fijación breve y control del peso.',
  'Раскручивайте вес медленно, не давая ему падать и раскачивать корпус.':
    'Desenrolla el peso lentamente, sin dejarlo caer ni balancear el tronco.',
  'Работают кисти, а не плечи': 'Trabajan las muñecas, no los hombros',
  'Вращение полной амплитудой': 'Rotación con amplitud completa',
  'Снаряд не раскачивается': 'El implemento no se balancea',
  'Работа одними плечами': 'Trabajar solo con los hombros',
  'Вращение в пол-оборота': 'Rotación de medio giro',
  'Потеря контроля веса': 'Pérdida de control del peso',
  'Амплитуда вращения кистей': 'Amplitud de rotación de las muñecas',
  'Плечи и локти неподвижны': 'Hombros y codos inmóviles',
  'Ровный темп накрутки и раскрутки': 'Tempo uniforme de enrollado y desenrollado',
  'Длительная работа на предплечья: делайте паузы для хвата и не работайте через боль в локте.':
    'Trabajo prolongado de antebrazos: haz pausas para el agarre y no entrenes con dolor de codo.',
  'меньший вес на ролике, короткий отрезок накрутки и пауза для отдыха кисти':
    'menos peso en el rodillo, tramo corto de enrollado y pausa de descanso para la muñeca',
  'Сначала ровный темп и полная накрутка, затем вес или дополнительные отрезки накрутки.':
    'Primero tempo uniforme y enrollado completo, luego peso o tramos extra de enrollado.',
  'Локтевое отведение кисти (ulnar)': 'Desviación cubital de la muñeca (ulnar)',
  'Локтевой сгибатель запястья': 'Flexor cubital del carpo',
  'Локтевые девиаторы': 'Desviadores cubitales',
  'Гантель или ручка вдоль тела, предплечье на опоре, кисть в нейтральном положении.':
    'Mancuerna o mango a lo largo del cuerpo, antebrazo en el apoyo, muñeca en posición neutra.',
  'Зафиксируйте предплечье на опоре, кисть в нейтральном стартовом положении, хват плотный.':
    'Fija el antebrazo en el apoyo, muñeca en posición inicial neutra, agarre firme.',
  'Отводите кисть к мизинцу (локтевая девиация) на контролируемую амплитуду, предплечье неподвижно.':
    'Lleva la muñeca hacia el meñique (desviación cubital) en una amplitud controlada, antebrazo inmóvil.',
  'В конечной точке задержите кисть у мизинца без раскачки корпуса.':
    'En el punto final, mantén la muñeca hacia el meñique sin balancear el tronco.',
  'Возвращайте кисть в нейтральное положение медленно, не разворачивая предплечье.':
    'Devuelve la muñeca a neutro lentamente, sin rotar el antebrazo.',
  'Кисть идёт к мизинцу': 'La muñeca va hacia el meñique',
  'Предплечье не разворачивается': 'El antebrazo no rota',
  'Пауза в конечной точке': 'Pausa en el punto final',
  'Корпус раскачивается': 'El tronco se balancea',
  'Амплитуда за счёт предплечья': 'Amplitud a costa del antebrazo',
  'Нет паузы в конечной точке': 'Sin pausa en el punto final',
  'Направление кисти к мизинцу': 'Dirección de la muñeca hacia el meñique',
  'Пауза и контроль возврата': 'Pausa y control del retorno',
  'Лучезапястный сустав под боковой нагрузкой: умеренный вес, без рывка и без боли.':
    'Articulación de la muñeca bajo carga lateral: peso moderado, sin tirones y sin dolor.',
  'меньший вес гантели, опора под предплечье и укороченная амплитуда':
    'menos peso en la mancuerna, apoyo bajo el antebrazo y amplitud acortada',
  'Сначала чистая локтевая девиация без раскачки, затем вес или пауза в конечной точке.':
    'Primero desviación cubital limpia sin balanceo, luego peso o pausa en el punto final.',
  'Лучевое отведение кисти (radial)': 'Desviación radial de la muñeca (radial)',
  'Лучевой сгибатель запястья': 'Flexor radial del carpo',
  'Длинный и короткий лучевые разгибатели': 'Extensores radiales largo y corto',
  'Лучевые девиаторы': 'Desviadores radiales',
  'Гантель или ручка перед корпусом, предплечье на опоре, кисть в нейтральном положении.':
    'Mancuerna o mango delante del tronco, antebrazo en el apoyo, muñeca en posición neutra.',
  'Зафиксируйте предплечье и локоть, кисть в нейтральном стартовом положении, хват плотный.':
    'Fija el antebrazo y el codo, muñeca en posición inicial neutra, agarre firme.',
  'Отводите кисть к большому пальцу (лучевая девиация), не разворачивая плечо и предплечье.':
    'Lleva la muñeca hacia el pulgar (desviación radial) sin rotar el hombro ni el antebrazo.',
  'В конечной точке задержите кисть у большого пальца без рывка.':
    'En el punto final, mantén la muñeca hacia el pulgar sin tirones.',
  'Возвращайте кисть в нейтральное положение медленно и под контролем.':
    'Devuelve la muñeca a neutro lentamente y con control.',
  'Кисть идёт к большому пальцу': 'La muñeca va hacia el pulgar',
  'Предплечье зафиксировано': 'Antebrazo fijado',
  'Без рывка и раскачки': 'Sin tirones ni balanceo',
  'Рывковое движение': 'Movimiento brusco',
  'Слишком большой вес': 'Peso demasiado grande',
  'Разворот плеча': 'Rotación del hombro',
  'Направление кисти к большому пальцу': 'Dirección de la muñeca hacia el pulgar',
  'Плечо и предплечье неподвижны': 'Hombro y antebrazo inmóviles',
  'Контроль амплитуды без рывка': 'Control de la amplitud sin tirones',
  'Лучезапястный сустав под нагрузкой: умеренный вес, без рывка и без боли.':
    'Articulación de la muñeca bajo carga: peso moderado, sin tirones y sin dolor.',
  'меньший вес, опора под предплечье и короткая амплитуда': 'menos peso, apoyo bajo el antebrazo y amplitud corta',
  'Сначала чистая лучевая девиация без разворота плеча, затем вес или пауза.':
    'Primero desviación radial limpia sin rotar el hombro, luego peso o pausa.',
  'Пронация · вращение внутрь': 'Pronación · rotación hacia dentro',
  'Квадратный пронатор': 'Pronador cuadrado',
  'Круглый пронатор': 'Pronador redondo',
  'Локоть согнут примерно до 90° и прижат к корпусу или лежит на подушке; предплечье — ось вращения.':
    'Codo flexionado unos 90° y pegado al tronco o apoyado en una almohadilla; el antebrazo es el eje de rotación.',
  'Возьмите снаряд так, чтобы кисть была в нейтральном или слегка супинированном стартовом угле, локоть на опоре.':
    'Toma el implemento con la muñeca en ángulo inicial neutro o ligeramente supinado, codo en el apoyo.',
  'Вращайте предплечье внутрь (пронация) вокруг его оси; корпус и плечо не помогают, амплитуда рабочая.':
    'Rota el antebrazo hacia dentro (pronación) alrededor de su eje; el tronco y el hombro no ayudan, la amplitud es de trabajo.',
  'Удерживайте пронацию под нагрузкой, локоть на опоре; корпус не помогает.':
    'Mantén la pronación bajo carga, codo en el apoyo; el tronco no ayuda.',
  'В конечной точке пронации — короткая фиксация и пауза без расслабления хвата.':
    'En el punto final de la pronación — fijación breve y pausa sin relajar el agarre.',
  'Возвращайте предплечье в стартовый угол медленно, не разворачивая плечо.':
    'Devuelve el antebrazo al ángulo inicial lentamente, sin rotar el hombro.',
  'Вращает предплечье, а не плечо': 'Rota el antebrazo, no el hombro',
  'Локоть 90° и не отрывается от опоры': 'Codo a 90° y sin separarse del apoyo',
  'Кисть держит снаряд без разворота': 'La muñeca sujeta el implemento sin girarlo',
  'Движение плечом и корпусом вместо вращения предплечья':
    'Movimiento con hombro y tronco en vez de rotación del antebrazo',
  'Локоть отрывается': 'El codo se separa',
  'Слишком резкий вес или большая амплитуда': 'Peso demasiado brusco o amplitud demasiado grande',
  'Ось вращения — предплечье, а не плечо': 'Eje de rotación: el antebrazo, no el hombro',
  'Угол локтя и его положение на опоре': 'Ángulo del codo y su posición en el apoyo',
  'Амплитуда пронации и фиксация в конце': 'Amplitud de pronación y fijación al final',
  'Средняя суставная нагрузка: прогрессия умеренная, без рывка, при боли в локте — остановиться.':
    'Carga articular media: progresión moderada, sin tirones; si hay dolor de codo, detenerse.',
  'меньший вес или сопротивление, локоть на опоре и укороченная амплитуда':
    'menos peso o resistencia, codo en el apoyo y amplitud acortada',
  'Сначала чистая пронация без помощи плеча, затем вес, пауза или время удержания.':
    'Primero pronación limpia sin ayuda del hombro, luego peso, pausa o tiempo de mantenimiento.',
  'Супинация · вращение наружу': 'Supinación · rotación hacia fuera',
  'Супинатор предплечья': 'Supinador del antebrazo',
  'Двуглавая мышца плеча (супинация)': 'Bíceps braquial (supinación)',
  'Плечелучевая мышца': 'Braquiorradial',
  'Локоть согнут до 90° и зафиксирован у корпуса или на подушке, предплечье работает как ось вращения.':
    'Codo flexionado a 90° y fijado junto al tronco o sobre una almohadilla, el antebrazo trabaja como eje de rotación.',
  'Возьмите снаряд пронированным или нейтральным хватом, локоть на опоре, предплечье готово к вращению наружу.':
    'Toma el implemento con agarre pronado o neutro, codo en el apoyo, antebrazo listo para rotar hacia fuera.',
  'Вращайте предплечье наружу (супинация), сохраняя локоть на опоре; в hook-векторе добавляйте тягу локтя к бедру.':
    'Rota el antebrazo hacia fuera (supinación), manteniendo el codo en el apoyo; en el vector hook añade un tirón del codo hacia el muslo.',
  'Удерживайте супинацию и тягу локтя к бедру, не отпуская натяжение.':
    'Mantén la supinación y el tirón del codo hacia el muslo sin soltar la tensión.',
  'В конечной точке супинации — фиксация и пауза без расслабления хвата.':
    'En el punto final de la supinación — fijación y pausa sin relajar el agarre.',
  'Возвращайте предплечье медленно, не теряя контроля локтя.':
    'Devuelve el antebrazo lentamente, sin perder el control del codo.',
  'Вращение наружу идёт из предплечья': 'La rotación hacia fuera sale del antebrazo',
  'Локоть 90° и прижат к опоре': 'Codo a 90° y pegado al apoyo',
  'Хват плотный, кисть не выскальзывает': 'Agarre firme, la muñeca no resbala',
  'Тяга рукой без супинации': 'Tirar con el brazo sin supinación',
  'Локоть уходит от корпуса': 'El codo se aleja del tronco',
  'Вращение плечом вместо предплечья': 'Rotar con el hombro en vez de con el antebrazo',
  'Направление вращения — наружу': 'Dirección de rotación: hacia fuera',
  'Локоть на опоре, угол 90°': 'Codo en el apoyo, ángulo 90°',
  'Тяга локтя к бедру в hook-варианте': 'Tirón del codo hacia el muslo en la variante hook',
  'Средняя нагрузка на локоть и предплечье: без рывка, умеренная прогрессия, при боли — остановиться.':
    'Carga media en codo y antebrazo: sin tirones, progresión moderada; si hay dolor, detenerse.',
  'меньшее сопротивление, локоть на опоре и короткая амплитуда': 'menos resistencia, codo en el apoyo y amplitud corta',
  'Сначала чистая супинация без помощи плеча, затем вес или пауза в конечной точке.':
    'Primero supinación limpia sin ayuda del hombro, luego peso o pausa en el punto final.',
  'Пронация / супинация · баланс вращений': 'Pronación / supinación · equilibrio de rotaciones',
  'Круглый и квадратный пронаторы': 'Pronador redondo y pronador cuadrado',
  'Локоть согнут до 90° у корпуса или на опоре, кисть держит снаряд, предплечье — ось вращения.':
    'Codo flexionado a 90° junto al tronco o en el apoyo, la muñeca sujeta el implemento, el antebrazo es el eje de rotación.',
  'Зафиксируйте локоть, возьмите снаряд нейтральным хватом, снимите слабину.':
    'Fija el codo, toma el implemento con agarre neutro y elimina la holgura.',
  'Попеременно вращайте предплечье внутрь и наружу под контролем, не разворачивая плечо.':
    'Rota el antebrazo alternativamente hacia dentro y hacia fuera con control, sin rotar el hombro.',
  'Удерживайте рычаг или предплечье в заданном угле, не давая ему опуститься.':
    'Mantén la palanca o el antebrazo en el ángulo indicado sin dejar que caiga.',
  'В крайней точке вращения — короткая фиксация без рывка.':
    'En el punto extremo de la rotación — fijación breve sin tirones.',
  'Возвращайте предплечье в нейтральное положение медленно, под контролем.':
    'Devuelve el antebrazo a la posición neutra lentamente, con control.',
  'Ось вращения — предплечье': 'Eje de rotación: el antebrazo',
  'Локоть у корпуса или на опоре': 'Codo junto al tronco o en el apoyo',
  'Ровный темп без рывка': 'Tempo uniforme sin tirones',
  'Вращение плечом': 'Rotar con el hombro',
  'Потеря контроля локтя': 'Pérdida de control del codo',
  'Слишком тяжёлый снаряд ради амплитуды': 'Implemento demasiado pesado para la amplitud',
  'Ровная ось вращения предплечья': 'Eje de rotación del antebrazo uniforme',
  'Локоть неподвижен': 'El codo permanece inmóvil',
  'Симметрия пронации и супинации': 'Simetría de pronación y supinación',
  'Умеренная нагрузка на предплечье: лёгкий снаряд, высокий объём и без боли в локте.':
    'Carga moderada en el antebrazo: implemento ligero, volumen alto y sin dolor de codo.',
  'более лёгкие булавы или резина, локоть на опоре и короткая амплитуда':
    'mazas más ligeras o goma, codo en el apoyo y amplitud corta',
  'Сначала ровный ритм вращений без рывка, затем вес или больше повторов.':
    'Primero un ritmo de rotación uniforme sin tirones, luego peso o más repeticiones.',
  'Молот · нейтральный хват': 'Martillo · agarre neutro',
  'Плечевая мышца (брахиалис)': 'Braquial (brachialis)',
  'Сгибатели локтя': 'Flexores del codo',
  Хват: 'Agarre',
  'Стоя или сидя, локоть у корпуса, кисть в нейтральном положении (ладонь к ладони), спина нейтральна.':
    'De pie o sentado, codo junto al tronco, muñeca en posición neutra (palma con palma), espalda neutra.',
  'Зафиксируйте локоть у корпуса, кисть нейтрально, плечи опущены, спина нейтральна.':
    'Fija el codo junto al tronco, muñeca neutra, hombros abajo, espalda neutra.',
  'Сгибайте руку в локте нейтральным хватом к плечу, не разворачивая кисть и не раскачивая корпус.':
    'Flexiona el codo con agarre neutro hacia el hombro sin rotar la muñeca ni balancear el tronco.',
  'В верхней точке — пауза и пиковое сокращение без разворота кисти.':
    'En el punto superior — pausa y contracción máxima sin rotar la muñeca.',
  'Разгибайте локоть медленно, сохраняя нейтральный хват и контроль снаряда.':
    'Extiende el codo lentamente, manteniendo el agarre neutro y el control del implemento.',
  'Нейтральный хват до конца подхода': 'Agarre neutro hasta el final de la serie',
  'Локоть у корпуса': 'Codo junto al tronco',
  'Без раскачки корпусом': 'Sin balancear el tronco',
  'Раскачка корпусом': 'Balanceo del tronco',
  'Разворот кисти': 'Rotación de la muñeca',
  'Потеря нейтрального хвата': 'Pérdida del agarre neutro',
  'Нейтральный хват и положение кисти': 'Agarre neutro y posición de la muñeca',
  'Локоть у корпуса без выноса вперёд': 'Codo junto al tronco sin adelantarse',
  'Амплитуда сгибания и контроль возврата': 'Amplitud de flexión y control del retorno',
  'Локоть и поясница под нагрузкой: держите спину нейтральной и не читингуйте корпусом.':
    'Carga en codo y zona lumbar: mantén la espalda neutra y no hagas trampa con el tronco.',
  'меньший вес, опора спины и укороченная амплитуда': 'menos peso, apoyo para la espalda y amplitud acortada',
  'Сначала строгий нейтральный хват, затем вес или пауза в пиковом сокращении.':
    'Primero agarre neutro estricto, luego peso o pausa en la contracción máxima.',
  'Обратное сгибание · пронированный хват': 'Curl inverso · agarre pronado',
  'Плечелучевая мышца (брахиорадиалис)': 'Braquiorradial (brachioradialis)',
  'Локоть у корпуса, кисть развёрнута ладонью вниз (пронированный хват), спина нейтральна.':
    'Codo junto al tronco, muñeca girada con la palma hacia abajo (agarre pronado), espalda neutra.',
  'Зафиксируйте локоть у корпуса, кисть ладонью вниз, снимите слабину снаряда.':
    'Fija el codo junto al tronco, palma hacia abajo, elimina la holgura del implemento.',
  'Сгибайте локоть пронированным хватом без разворота кисти и без рывка корпусом.':
    'Flexiona el codo con agarre pronado sin rotar la muñeca ni dar tirones con el tronco.',
  'В верхней точке — короткая фиксация без разворота кисти.':
    'En el punto superior — fijación breve sin rotar la muñeca.',
  'Разгибайте локоть медленно, сохраняя пронированный хват.':
    'Extiende el codo lentamente manteniendo el agarre pronado.',
  'Пронированный хват не меняется': 'El agarre pronado no cambia',
  'Локти у корпуса': 'Codos junto al tronco',
  'Строгая амплитуда без раскачки': 'Amplitud estricta sin balanceo',
  'Читинг спиной': 'Hacer trampa con la espalda',
  'Неполная амплитуда': 'Amplitud incompleta',
  'Кисть заваливается внутрь': 'La muñeca se cae hacia dentro',
  'Хват ладонью вниз': 'Agarre con la palma hacia abajo',
  'Кисть не разворачивается по ходу движения': 'La muñeca no rota durante el movimiento',
  'Лучезапястный сустав и локоть под нагрузкой: умеренный вес, без рывка и боли.':
    'Articulación de la muñeca y codo bajo carga: peso moderado, sin tirones ni dolor.',
  'меньший вес или сопротивление, спина с опорой и короткая амплитуда':
    'menos peso o resistencia, espalda con apoyo y amplitud corta',
  'Сначала чистая амплитуда без разворота кисти, затем вес или пауза в верхней точке.':
    'Primero amplitud limpia sin rotar la muñeca, luego peso o pausa en el punto superior.',
  'Сгибание локтя · бицепс': 'Flexión del codo · bíceps',
  'Двуглавая мышца плеча (бицепс)': 'Bíceps braquial (bíceps)',
  'Плечевая мышца': 'Músculo braquial',
  'Стоя или сидя, локти у корпуса, хват на ширине плеч, спина нейтральна.':
    'De pie o sentado, codos junto al tronco, agarre a la anchura de los hombros, espalda neutra.',
  'Выпрямите руки внизу, локти у корпуса, плечи опущены, хват плотный.':
    'Brazos rectos abajo, codos junto al tronco, hombros abajo, agarre firme.',
  'Сгибайте локти с супинацией к плечу, не раскачивая корпус и не вынося локти вперёд.':
    'Flexiona los codos con supinación hacia el hombro sin balancear el tronco ni adelantar los codos.',
  'В верхней точке — пиковое сокращение и пауза без читинга корпусом.':
    'En el punto superior — contracción máxima y pausa sin hacer trampa con el tronco.',
  'Разгибайте локти медленно до полной амплитуды, не роняя снаряд.':
    'Extiende los codos lentamente hasta la amplitud completa sin soltar el implemento.',
  'Полная амплитуда без читинга': 'Amplitud completa sin hacer trampa',
  'Корпус и поясница неподвижны': 'Tronco y zona lumbar inmóviles',
  'Читинг корпусом и поясницей': 'Hacer trampa con el tronco y la zona lumbar',
  'Локти уходят вперёд': 'Los codos se adelantan',
  'Положение локтей у корпуса': 'Posición de los codos junto al tronco',
  'Амплитуда сгибания и супинация кисти': 'Amplitud de flexión y supinación de la muñeca',
  'Корпус без раскачки': 'Tronco sin balanceo',
  'Нагрузка на локоть и поясницу: не читингуйте корпусом, контролируйте локоть на всей амплитуде.':
    'Carga en codo y zona lumbar: no hagas trampa con el tronco, controla el codo en toda la amplitud.',
  'меньший вес, опора спины и сокращённая амплитуда': 'menos peso, apoyo para la espalda y amplitud reducida',
  'Сначала строгая амплитуда, затем вес или пауза в пиковом сокращении.':
    'Primero amplitud estricta, luego peso o pausa en la contracción máxima.',
  'Сгибание локтя · бицепс (длинная головка)': 'Flexión del codo · bíceps (cabeza larga)',
  'Длинная головка двуглавой мышцы плеча': 'Cabeza larga del bíceps braquial',
  'Плечо разогнуто назад на наклонной скамье, руки свисают вниз, локти неподвижны.':
    'Hombro extendido hacia atrás en banco inclinado, brazos colgando hacia abajo, codos inmóviles.',
  'Ложитесь грудью на наклонную скамью, плечи разогнуты, руки внизу, хват плотный.':
    'Túmbate con el pecho sobre el banco inclinado, hombros extendidos, brazos abajo, agarre firme.',
  'Сгибайте локти с супинацией из растянутого положения, не поднимая плечи от скамьи.':
    'Flexiona los codos con supinación desde la posición estirada, sin levantar los hombros del banco.',
  'В верхней точке — супинация и пауза без помощи плечом.':
    'En el punto superior — supinación y pausa sin ayuda del hombro.',
  'Опускайте руки медленно в растянутую позицию, сохраняя контроль.':
    'Baja los brazos lentamente hasta la posición estirada, manteniendo el control.',
  'Плечо остаётся разогнутым': 'El hombro permanece extendido',
  'Супинация кисти на подъёме': 'Supinación de la muñeca al subir',
  'Без рывка телом': 'Sin tirones con el cuerpo',
  'Плечо поднимается от скамьи': 'El hombro se levanta del banco',
  'Рывок телом': 'Tirón con el cuerpo',
  'Чрезмерная амплитуда в плече': 'Amplitud excesiva en el hombro',
  'Положение плеча на скамье': 'Posición del hombro en el banco',
  'Растянутая позиция внизу': 'Posición estirada abajo',
  'Растянутая позиция бицепса: умеренный вес, без рывка и без боли в локте или плече.':
    'Posición estirada del bíceps: peso moderado, sin tirones y sin dolor en codo o hombro.',
  'меньший вес, меньший угол наклона и укороченная амплитуда':
    'menos peso, menor ángulo de inclinación y amplitud acortada',
  'Сначала контроль растянутой позиции, затем вес или пауза в верхней точке.':
    'Primero control de la posición estirada, luego peso o pausa en el punto superior.',
  'Сгибание локтя · бицепс (короткая головка)': 'Flexión del codo · bíceps (cabeza corta)',
  'Короткая головка двуглавой мышцы плеча': 'Cabeza corta del bíceps braquial',
  'Плечо на подушке скамьи Скотта или локоть у внутренней стороны бедра, рука работает изолированно.':
    'Hombro sobre la almohadilla del banco Scott o codo contra la cara interna del muslo, el brazo trabaja aislado.',
  'Зафиксируйте плечо на опоре, локоть неподвижен, кисть супинирована, хват плотный.':
    'Fija el hombro en el apoyo, codo inmóvil, muñeca supinada, agarre firme.',
  'Сгибайте локоть в укороченной позиции с супинацией, не отрывая плечо от опоры.':
    'Flexiona el codo en posición acortada con supinación sin separar el hombro del apoyo.',
  'В верхней точке — пиковое сокращение и пауза без читинга.':
    'En el punto superior — contracción máxima y pausa sin hacer trampa.',
  'Разгибайте локоть медленно, не до конца расслабляя бицепс.':
    'Extiende el codo lentamente, sin relajar del todo el bíceps.',
  'Плечо на опоре': 'Hombro en el apoyo',
  'Пиковое сокращение без читинга': 'Contracción máxima sin hacer trampa',
  'Подрыв тазом': 'Impulso con la pelvis',
  'Отрыв локтя от подушки': 'El codo se separa de la almohadilla',
  'Неполное разгибание': 'Extensión incompleta',
  'Положение плеча на опоре': 'Posición del hombro en el apoyo',
  'Пиковое сокращение вверху': 'Contracción máxima arriba',
  'Контроль возврата': 'Control del retorno',
  'Укороченная позиция под нагрузкой: умеренный вес и без рывка в нижней точке.':
    'Posición acortada bajo carga: peso moderado y sin tirones en el punto inferior.',
  'меньший вес, подушка под плечо и сокращённая амплитуда':
    'menos peso, almohadilla bajo el hombro y amplitud reducida',
  'Сначала чистое пиковое сокращение, затем вес или пауза в верхней точке.':
    'Primero contracción máxima limpia, luego peso o pausa en el punto superior.',
  'Боковое давление · side pressure / press': 'Presión lateral · side pressure / press',
  'Боковая группа плеча': 'Grupo lateral del hombro',
  Трицепс: 'Tríceps',
  'Вращательная манжета плеча': 'Manguito rotador',
  'Кор-стабилизация': 'Estabilización del core',
  'Локоть на подушке на высоте стола, плечо над локтем, предплечье по вектору давления.':
    'Codo sobre la almohadilla a la altura de la mesa, hombro sobre el codo, antebrazo según el vector de presión.',
  'Встаньте или сядьте устойчиво, локоть на подушке, кисть и предплечье зафиксированы, корпус квадратом.':
    'Ponte de pie o siéntate de forma estable, codo sobre la almohadilla, muñeca y antebrazo fijados, tronco cuadrado.',
  'Давите в сторону перпендикулярно подушке или столу по вектору атаки; движение медленное, без рывка.':
    'Presiona de lado perpendicular a la almohadilla o mesa según el vector de ataque; movimiento lento, sin tirones.',
  'Удерживайте боковое давление по вектору, локоть на подушке, корпус квадратом.':
    'Mantén la presión lateral según el vector, codo sobre la almohadilla, tronco cuadrado.',
  'В конечной точке — короткая фиксация без провала плеча; при изометрии удерживайте заданное время.':
    'En el punto final — fijación breve sin que el hombro ceda; en isometría mantén el tiempo indicado.',
  'Возвращайте предплечье в стартовое положение медленно, не теряя ось давления.':
    'Devuelve el antebrazo a la posición inicial lentamente sin perder el eje de presión.',
  'Локоть на подушке на высоте стола': 'Codo sobre la almohadilla a la altura de la mesa',
  'Давление перпендикулярно, медленно': 'Presión perpendicular, lenta',
  'Корпус квадратом, без разворота': 'Tronco cuadrado, sin rotación',
  'Рывок и резкий старт': 'Tirón y arranque brusco',
  'Локоть уходит с подушки': 'El codo se sale de la almohadilla',
  'Разворот корпуса и плеча': 'Rotación del tronco y del hombro',
  'Высота локтя и положение плеча над ним': 'Altura del codo y posición del hombro por encima de él',
  'Вектор давления — перпендикулярно опоре': 'Vector de presión — perpendicular al apoyo',
  'Скорость: медленно, без рывка': 'Velocidad: lenta, sin tirones',
  'Боковое давление нагружает плечо и локоть: работайте медленно, без рывка и с запасом сил.':
    'La presión lateral carga hombro y codo: trabaja despacio, sin tirones y con reserva de fuerzas.',
  'меньший вес или сопротивление, изометрия у стола и медленный темп':
    'menos peso o resistencia, isometría en la mesa y tempo lento',
  'Прибавка веса или сопротивления умеренная (для плеча — около ≤10% в неделю по практике каталога), RIR не ниже 2.':
    'El aumento de peso o resistencia es moderado (para el hombro, alrededor de ≤10% por semana según la práctica del catálogo), RIR no inferior a 2.',
  'Тяга к бедру · back pressure (широчайшие)': 'Tirón hacia el muslo · back pressure (dorsales)',
  'Широчайшие мышцы спины': 'Dorsal ancho',
  'Большая круглая мышца': 'Redondo mayor',
  'Супинаторы (drag)': 'Supinadores (drag)',
  'Локоть на опоре или у корпуса, ремень или рукоять у запястья, спина нейтральна, корпус квадратом.':
    'Codo en el apoyo o junto al tronco, correa o mango en la muñeca, espalda neutra, tronco cuadrado.',
  'Натяните трос или ремень, локоть у корпуса или на опоре, корпус квадратом, спина нейтральна.':
    'Tensa el cable o la correa, codo junto al tronco o en el apoyo, tronco cuadrado, espalda neutra.',
  'Тяните локоть к бедру или карману с супинацией, включая широчайшие; корпус не разворачивается.':
    'Tira del codo hacia el muslo o el bolsillo con supinación, activando el dorsal ancho; el tronco no rota.',
  'Удерживайте тягу к бедру, локоть у корпуса, корпус квадратом.':
    'Mantén el tirón hacia el muslo, codo junto al tronco, tronco cuadrado.',
  'В конечной точке — фиксация и пауза с локтем у бедра, без разворота корпуса.':
    'En el punto final — fijación y pausa con el codo en el muslo, sin rotar el tronco.',
  'Возвращайте руку вперёд медленно, сохраняя натяжение и нейтральную спину.':
    'Devuelve el brazo hacia delante lentamente, manteniendo la tensión y la espalda neutra.',
  'Тяга локтем к бедру, а не кистью': 'Tirar con el codo hacia el muslo, no con la muñeca',
  'Локоть прижат к корпусу': 'Codo pegado al tronco',
  'Корпус квадратом без перекоса': 'Tronco cuadrado sin inclinarse',
  'Тяга рукой без широчайших': 'Tirar con el brazo sin el dorsal ancho',
  'Разворот корпуса': 'Rotación del tronco',
  'Локоть отрывается от корпуса': 'El codo se separa del tronco',
  'Локоть идёт к бедру или карману': 'El codo va hacia el muslo o el bolsillo',
  'Корпус и плечи квадратом': 'Tronco y hombros cuadrados',
  'Супинация кисти в финале тяги': 'Supinación de la muñeca al final del tirón',
  'Нагрузка на широчайшие и поясницу: держите спину нейтральной и не тяните за счёт поясницы.':
    'Carga en dorsal ancho y zona lumbar: mantén la espalda neutra y no tires con la zona lumbar.',
  'меньший вес или сопротивление, опора локтя на скамью и короткая амплитуда':
    'menos peso o resistencia, apoyo del codo en el banco y amplitud corta',
  'Сначала тяга локтем без разворота корпуса, затем вес или пауза в конечной точке.':
    'Primero tirón con el codo sin rotar el tronco, luego peso o pausa en el punto final.',
  'Внутренняя ротация плеча': 'Rotación interna del hombro',
  'Подлопаточная мышца': 'Subescapular',
  'Широчайшая мышца': 'Dorsal ancho',
  'Передняя дельта': 'Deltoides anterior',
  'Локоть согнут до 90° и прижат к корпусу, плечо на уровне тела; резина или трос идут от корпуса.':
    'Codo flexionado a 90° y pegado al tronco, hombro a la altura del cuerpo; la goma o el cable vienen del tronco.',
  'Прижмите локоть к корпусу, плечо на уровне тела, слегка натяните резину или трос.':
    'Pega el codo al tronco, hombro a la altura del cuerpo, tensa ligeramente la goma o el cable.',
  'Медленно вращайте плечо внутрь (кисть к животу), локоть остаётся прижатым к корпусу; не в отказ.':
    'Rota el hombro lentamente hacia dentro (muñeca hacia el abdomen), el codo permanece pegado al tronco; no al fallo.',
  'Удерживайте внутреннюю ротацию, локоть прижат к корпусу.': 'Mantén la rotación interna, codo pegado al tronco.',
  'В конечной точке — короткая фиксация без разворота корпуса.':
    'En el punto final — fijación breve sin rotar el tronco.',
  'Возвращайте кисть наружу медленно, сохраняя локоть у корпуса.':
    'Devuelve la muñeca hacia fuera lentamente, manteniendo el codo junto al tronco.',
  'Локоть 90° и прижат к корпусу': 'Codo a 90° y pegado al tronco',
  'Вращение медленное, без рывка': 'Rotación lenta, sin tirones',
  'Высокоповторный объём, не в отказ': 'Volumen alto en repeticiones, no al fallo',
  'Работа через боль': 'Entrenar con dolor',
  'Слишком тяжёлое сопротивление': 'Resistencia demasiado pesada',
  'Амплитуда внутренней ротации': 'Amplitud de rotación interna',
  'Плечо не поднимается и не уходит вперёд': 'El hombro no sube ni se va hacia delante',
  'Манжетные мышцы: только умеренная нагрузка и высокое число повторов, без отказа и боли.':
    'Músculos del manguito: solo carga moderada y alto número de repeticiones, sin fallo ni dolor.',
  'меньшее сопротивление, короткая амплитуда и лёгкая гантель или резина':
    'menos resistencia, amplitud corta y mancuerna ligera o goma',
  'Сначала медленное вращение без отрыва локтя, затем сопротивление или повторы без отказа.':
    'Primero rotación lenta sin separar el codo, luego resistencia o repeticiones sin llegar al fallo.',
  'Наружная ротация плеча': 'Rotación externa del hombro',
  'Подостная мышца': 'Infraespinoso',
  'Малая круглая мышца': 'Redondo menor',
  'Задняя дельта': 'Deltoides posterior',
  'Локоть 90° у корпуса, плечо на уровне тела; резина, трос или гантель направлены к корпусу.':
    'Codo a 90° junto al tronco, hombro a la altura del cuerpo; goma, cable o mancuerna dirigidos hacia el tronco.',
  'Прижмите локоть к корпусу, плечо на уровне тела, слегка натяните снаряд.':
    'Pega el codo al tronco, hombro a la altura del cuerpo, tensa ligeramente el implemento.',
  'Вращайте плечо наружу, не отрывая локоть от корпуса; лопатки сведены, движение медленное.':
    'Rota el hombro hacia fuera sin separar el codo del tronco; escápulas juntas, movimiento lento.',
  'Удерживайте наружную ротацию, локоть 90° у корпуса, лопатки сведены.':
    'Mantén la rotación externa, codo a 90° junto al tronco, escápulas juntas.',
  'В конечной точке — короткая фиксация с сведёнными лопатками.':
    'En el punto final — fijación breve con las escápulas juntas.',
  'Возвращайте кисть к корпусу медленно, не теряя контроля локтя.':
    'Devuelve la muñeca hacia el tronco lentamente, sin perder el control del codo.',
  'Локоть 90° у корпуса': 'Codo a 90° junto al tronco',
  'Кисть вращается наружу, локоть не уходит': 'La muñeca rota hacia fuera, el codo no se separa',
  'Лопатки сведены, без рывка': 'Escápulas juntas, sin tirones',
  'Отрыв локтя от корпуса': 'El codo se separa del tronco',
  'Слишком тяжёлый вес': 'Peso demasiado pesado',
  'Локоть 90° и прижат': 'Codo a 90° y pegado',
  'Вращение наружу без разворота корпуса': 'Rotación hacia fuera sin rotar el tronco',
  'Лопатки и плечо стабильны': 'Escápulas y hombro estables',
  'Манжетные мышцы: умеренная нагрузка, без отказа; при боли в плече остановиться.':
    'Músculos del manguito: carga moderada, sin fallo; si hay dolor de hombro, detenerse.',
  'меньшее сопротивление или лёгкая гантель, короткая амплитуда':
    'menos resistencia o mancuerna ligera, amplitud corta',
  'Сначала медленная наружная ротация без отрыва локтя, затем сопротивление или повторы.':
    'Primero rotación externa lenta sin separar el codo, luego resistencia o repeticiones.',
  'Hook drag · супинация + тяга': 'Hook drag · supinación + tirón',
  Супинаторы: 'Supinadores',
  'Широчайшие мышцы': 'Dorsal ancho',
  'Локоть на опоре или у корпуса, кисть в супинированном стартовом угле, трос или ремень натянуты.':
    'Codo en el apoyo o junto al tronco, muñeca en ángulo inicial supinado, cable o correa tensos.',
  'Возьмите рукоять супинированным хватом, локоть на опоре, корпус квадратом, натяните трос.':
    'Toma el mango con agarre supinado, codo en el apoyo, tronco cuadrado, tensa el cable.',
  'Супинируйте предплечье и тяните локоть к бедру, как в hook drag; корпус квадратом, без рывка.':
    'Supina el antebrazo y tira del codo hacia el muslo, como en el hook drag; tronco cuadrado, sin tirones.',
  'Удерживайте супинацию и тягу локтя к бедру, корпус квадратом.':
    'Mantén la supinación y el tirón del codo hacia el muslo, tronco cuadrado.',
  'В конечной точке — фиксация с локтем у бедра и супинированной кистью.':
    'En el punto final — fijación con el codo en el muslo y la muñeca supinada.',
  'Возвращайте предплечье в стартовое положение медленно, не отпуская корпус.':
    'Devuelve el antebrazo a la posición inicial lentamente, sin soltar el tronco.',
  'Супинация + тяга локтя к бедру': 'Supinación + tirón del codo hacia el muslo',
  'Локоть на опоре': 'Codo en el apoyo',
  'Хват плотный': 'Agarre firme',
  'Тяга плечом без супинации': 'Tirar con el hombro sin supinación',
  'Рывок корпусом': 'Tirón con el tronco',
  'Кисть выскальзывает': 'La muñeca se resbala',
  'Супинация кисти и тяга локтя к бедру': 'Supinación de la muñeca y tirón del codo hacia el muslo',
  'Корпус без разворота': 'Tronco sin rotación',
  'Средняя нагрузка на локоть и предплечье: умеренный вес и без рывка.':
    'Carga media en codo y antebrazo: peso moderado y sin tirones.',
  'Сначала чистая супинация с тягой локтя, затем вес или пауза в конечной точке.':
    'Primero supinación limpia con tirón del codo, luego peso o pausa en el punto final.',
  'Кор-якорь · антиротация': 'Anclaje del core · antirrotación',
  'Косые мышцы живота': 'Oblicuos',
  'Поперечная мышца живота': 'Transverso del abdomen',
  'Квадратная мышца поясницы': 'Cuadrado lumbar',
  'Стойка устойчивая, как за столом, или вис на перекладине; таз и плечи в одной плоскости, корпус квадратом.':
    'Postura estable como en la mesa o colgado de una barra; pelvis y hombros en un mismo plano, tronco cuadrado.',
  'Займите устойчивую стойку, стопы на ширине плеч, таз и плечи в одной плоскости, слегка натяните резину или трос.':
    'Adopta una postura estable, pies a la anchura de los hombros, pelvis y hombros en un mismo plano, tensa ligeramente la goma o el cable.',
  'Удерживайте корпус квадратом, сопротивляясь развороту и наклону; движение ровное, без раскачки.':
    'Mantén el tronco cuadrado, resistiendo la rotación y la inclinación; movimiento regular, sin balanceo.',
  'Удерживайте корпус квадратом, сопротивляясь боковой тяге или развороту.':
    'Mantén el tronco cuadrado, resistiendo el tirón lateral o la rotación.',
  'В конечной точке — фиксация корпуса без разворота таза и плеч.':
    'En el punto final — fijación del tronco sin rotar pelvis ni hombros.',
  'Возвращайтесь в исходное положение медленно, не теряя ось корпуса.':
    'Vuelve a la posición inicial lentamente, sin perder el eje del tronco.',
  'Корпус и таз квадратом': 'Tronco y pelvis cuadrados',
  'Без разворота и раскачки': 'Sin rotación ni balanceo',
  'Дыхание ровное, не тужиться': 'Respiración regular, sin hacer fuerza',
  'Разворот таза и корпуса': 'Rotación de pelvis y tronco',
  Раскачка: 'Balanceo',
  'Задержка дыхания и натуживание': 'Retener la respiración y hacer fuerza',
  'Корпус и таз в одной плоскости': 'Tronco y pelvis en un mismo plano',
  'Плечи не разворачиваются': 'Los hombros no rotan',
  'Ровное дыхание без задержки': 'Respiración regular sin retenerla',
  'Кор-стабилизация: без натуживания и задержки дыхания; при боли в спине или поясе остановиться.':
    'Estabilización del core: sin hacer fuerza ni retener la respiración; si hay dolor de espalda o lumbar, detenerse.',
  'меньшее сопротивление или амплитуда, устойчивее стойка и короче время удержания':
    'menos resistencia o amplitud, postura más estable y tiempo de mantenimiento más corto',
  'Сначала ровная ось корпуса без разворота, затем сопротивление или время удержания.':
    'Primero un eje del tronco recto sin rotación, luego resistencia o tiempo de mantenimiento.',
  'Ноги-якорь · базовая стойкость': 'Piernas ancla · estabilidad base',
  Квадрицепсы: 'Cuádriceps',
  'Ягодичные мышцы': 'Glúteos',
  'Задняя цепь бедра': 'Cadena posterior del muslo',
  'Стопы устойчиво на полу, спина нейтральна, снаряд у груди или в руках, взгляд вперёд.':
    'Pies firmes en el suelo, espalda neutra, implemento al pecho o en las manos, mirada al frente.',
  'Займите устойчивую стойку, стопы всей плоскостью на полу, спина нейтральна, хват или положение снаряда зафиксированы.':
    'Adopta una postura estable, pies completamente apoyados en el suelo, espalda neutra, agarre o posición del implemento fijados.',
  'Опускайтесь или тяните под контролем, сохраняя нейтральную спину и равновесие; корпус не заваливается в сторону.':
    'Baja o tira con control, manteniendo la espalda neutra y el equilibrio; el tronco no se inclina hacia un lado.',
  'Удерживайте устойчивую стойку с нейтральной спиной и снарядом под контролем.':
    'Mantén una postura estable con la espalda neutra y el implemento bajo control.',
  'В конечной точке — короткая фиксация без потери равновесия.':
    'En el punto final — fijación breve sin perder el equilibrio.',
  'Возвращайтесь в исходное положение медленно, через стопы и корпус.':
    'Vuelve a la posición inicial lentamente, a través de los pies y el tronco.',
  'Спина нейтральна': 'Espalda neutra',
  'Колени по направлению носков': 'Rodillas en la dirección de los dedos de los pies',
  'Стопы всей плоскостью на полу': 'Pies completamente apoyados en el suelo',
  'Округление спины': 'Redondear la espalda',
  'Завал коленей внутрь': 'Rodillas cayendo hacia dentro',
  'Потеря равновесия': 'Pérdida de equilibrio',
  'Нейтральная спина и положение таза': 'Espalda neutra y posición de la pelvis',
  'Колени по линии носков': 'Rodillas en línea con los dedos de los pies',
  'Равновесие и полная стопа на полу': 'Equilibrio y pie totalmente apoyado en el suelo',
  'Ноги-якорь: сначала техника и равновесие, затем вес; при боли в спине или колене остановиться.':
    'Piernas ancla: primero técnica y equilibrio, luego peso; si hay dolor de espalda o rodilla, detenerse.',
  'меньший вес, дополнительная опора и сокращённая глубина': 'menos peso, apoyo adicional y profundidad acortada',
  'Сначала чистая техника и равновесие, затем вес или глубина амплитуды.':
    'Primero técnica limpia y equilibrio, luego peso o profundidad de la amplitud.',
  'Хват-поддержка · удержание снаряда': 'Agarre de soporte · sostener el implemento',
  'Сгибатели пальцев (хват-поддержка)': 'Flexores de los dedos (agarre de soporte)',
  'Стабилизаторы хвата': 'Estabilizadores del agarre',
  'Широчайшие (в тягах)': 'Dorsales (en tirones)',
  'Возьмите снаряд хватом сверху без лямок, кисть обхватывает ручку, спина нейтральна, плечи над снарядом.':
    'Toma el implemento con agarre prono sin correas, la mano envuelve el mango, espalda neutra, hombros sobre el implemento.',
  'Поднимайте или удерживайте снаряд за счёт хвата-поддержки, не раскрывая пальцы; корпус и спина — жёсткая опора.':
    'Levanta o sostén el implemento con el agarre de soporte sin abrir los dedos; tronco y espalda forman un apoyo rígido.',
  'Удерживайте снаряд за счёт хвата-поддержки, пальцы не раскрываются, спина нейтральна.':
    'Mantén el implemento con el agarre de soporte, los dedos no se abren, espalda neutra.',
  'В верхней точке или в удержании — фиксация хвата без раскрытия пальцев.':
    'En el punto superior o en el mantenimiento — fijación del agarre sin abrir los dedos.',
  'Опускайте снаряд под контролем, не роняя его и не раскрывая хват раньше времени.':
    'Baja el implemento con control, sin soltarlo ni abrir el agarre antes de tiempo.',
  'Хват сверху без лямок': 'Agarre prono sin correas',
  'Пальцы обхватывают ручку, кисть не раскрывается': 'Los dedos envuelven el mango, la mano no se abre',
  'Спина нейтральна, плечи над снарядом': 'Espalda neutra, hombros sobre el implemento',
  'Лямки или разнохват вместо хвата-поддержки': 'Correas o agarre mixto en vez de agarre de soporte',
  'Раскрытие пальцев на подъёме': 'Abrir los dedos al levantar',
  'Хват: пальцы обхватывают снаряд, кисть не раскрывается':
    'Agarre: los dedos envuelven el implemento, la mano no se abre',
  'Положение спины и плеч над снарядом': 'Posición de la espalda y los hombros sobre el implemento',
  'Снаряд не вращается бесконтрольно': 'El implemento no gira sin control',
  'Хват-снаряды: проверьте состояние ручек и ремня, ладони сухие; без рывка и без работы через боль.':
    'Implementos de agarre: revisa el estado de los mangos y la correa, palmas secas; sin tirones y sin entrenar con dolor.',
  'меньший вес или диаметр ручки, помощь второй рукой и сокращённое время удержания':
    'menos peso o menor diámetro del mango, ayuda de la otra mano y tiempo de mantenimiento más corto',
  'Сначала чистое удержание или подъём без лямок, затем вес или время удержания.':
    'Primero un mantenimiento o levantamiento limpio sin correas, luego peso o tiempo de mantenimiento.',
  'Хват-щипок · pinch grip': 'Agarre de pinza · pinch grip',
  'Большой палец (сгибатели и противопоставление)': 'Pulgar (flexores y oposición)',
  'Межкостные мышцы': 'Músculos interóseos',
  'Ладонные мышцы': 'Músculos palmares',
  'Захватите снаряд щипком: большой палец с одной стороны, четыре пальца с другой, кисть ровно.':
    'Sujeta el implemento en pinza: pulgar por un lado, cuatro dedos por el otro, muñeca recta.',
  'Поставьте большой палец против четырёх, кисть ровно, снимите слабину и проверьте, что снаряд не соскальзывает.':
    'Coloca el pulgar frente a los cuatro dedos, muñeca recta, elimina la holgura y comprueba que el implemento no resbale.',
  'Сжимайте и удерживайте снаряд щипком, не давая ему соскользнуть; поднимайте или тяните плавно, без рывка.':
    'Aprieta y sostén el implemento en pinza sin dejar que resbale; levanta o tira con suavidad, sin tirones.',
  'Удерживайте щипок, не давая снаряду соскользнуть; большой палец противостоит четырём.':
    'Mantén la pinza sin dejar que el implemento resbale; el pulgar se opone a los cuatro dedos.',
  'В верхней точке — фиксация щипка без соскальзывания и без рывка.':
    'En el punto superior — fijación de la pinza sin resbalar y sin tirones.',
  'Опускайте снаряд медленно, сохраняя щипок до касания опоры.':
    'Baja el implemento lentamente, manteniendo la pinza hasta tocar el apoyo.',
  'Большой палец противостоит четырём пальцам': 'El pulgar se opone a los cuatro dedos',
  'Кисть ровно, без разворота': 'Muñeca recta, sin rotación',
  'Снаряд не соскальзывает': 'El implemento no resbala',
  'Снаряд соскальзывает из щипка': 'El implemento se resbala de la pinza',
  'Кисть заваливается в сторону': 'La muñeca se cae hacia un lado',
  'Положение большого пальца и четырёх пальцев': 'Posición del pulgar y de los cuatro dedos',
  'Снаряд не соскальзывает и не вращается': 'El implemento no resbala ni gira',
  'Плавность подъёма и удержания': 'Suavidad del levantamiento y del mantenimiento',
  'Щипок нагружает большой палец и ладонь: проверьте поверхность снаряда, без рывка и боли.':
    'La pinza carga pulgar y palma: comprueba la superficie del implemento, sin tirones ni dolor.',
  'меньший вес, более узкий или удобный блок и короткое время удержания':
    'menos peso, un bloque más estrecho o cómodo y un tiempo de mantenimiento corto',
  'Сначала чистое удержание без соскальзывания, затем вес или время удержания.':
    'Primero un mantenimiento limpio sin resbalar, luego peso o tiempo de mantenimiento.',
  'Хват-дробление · crush grip': 'Agarre de trituración · crush grip',
  'Сгибатели пальцев (дробление)': 'Flexores de los dedos (trituración)',
  'Сгибатели большого пальца': 'Flexores del pulgar',
  'Возьмите эспандер или ручку в ладонь, ручки у основания пальцев, предплечье на опоре или у корпуса.':
    'Toma el gripper o el mango en la palma, mangos en la base de los dedos, antebrazo en el apoyo o junto al tronco.',
  'Посадите эспандер в ладонь ручками к основанию пальцев, предплечье зафиксируйте, хват готов.':
    'Coloca el gripper en la palma con los mangos en la base de los dedos, fija el antebrazo, agarre listo.',
  'Сжимайте эспандер до касания ручек, затем контролируемо разжимайте; без рывка и без потери посадки в ладони.':
    'Aprieta el gripper hasta que los mangos se toquen y luego ábrelo con control; sin tirones y sin perder el apoyo en la palma.',
  'Удерживайте сжатие эспандера или патрона, не разжимая ручки.':
    'Mantén el apretón del gripper o del cartucho sin abrir los mangos.',
  'В сжатом положении — фиксация ручек без рывка и проскальзывания.':
    'En la posición cerrada — fijación de los mangos sin tirones ni deslizamiento.',
  'Разжимайте эспандер медленно, до полной амплитуды, не роняя его.':
    'Abre el gripper lentamente hasta la amplitud completa, sin soltarlo.',
  'Ручки эспандера у основания пальцев': 'Mangos del gripper en la base de los dedos',
  'Сжатие до касания ручек': 'Apretón hasta tocar los mangos',
  'Разжимание под контролем': 'Apertura controlada',
  'Эспандер сползает с ладони': 'El gripper se resbala de la palma',
  'Рывковое сжатие': 'Apretón brusco',
  'Работа через боль в пальцах': 'Entrenar con dolor en los dedos',
  'Посадка эспандера в ладони': 'Apoyo del gripper en la palma',
  'Полное сжатие до касания ручек': 'Cierre completo hasta tocar los mangos',
  'Контролируемое разжимание': 'Apertura controlada',
  'Дробящий хват: без частых максимумов и через боль; следите за кожей ладони и суставами пальцев.':
    'Agarre de trituración: sin máximos frecuentes y sin entrenar con dolor; vigila la piel de la palma y las articulaciones de los dedos.',
  'более лёгкий эспандер или неполное сжатие с короткой амплитудой':
    'un gripper más fácil o un cierre parcial con amplitud corta',
  'Сначала полное закрытие с фиксацией, затем ступень эспандера или время удержания.':
    'Primero cierre completo con fijación, luego un nivel de gripper o tiempo de mantenimiento.',
  'Большой палец · оппозиция и щипок': 'Pulgar · oposición y pinza',
  'Мышца, противопоставляющая большой палец': 'Músculo oponente del pulgar',
  'Короткий сгибатель большого пальца': 'Flexor corto del pulgar',
  'Короткая отводящая мышца большого пальца': 'Abductor corto del pulgar',
  Тенар: 'Tenar',
  'Кисть на опоре, большой палец свободно двигается; резина или блок фиксированы для изолированной работы пальца.':
    'Mano en el apoyo, pulgar libre para moverse; goma o bloque fijados para el trabajo aislado del pulgar.',
  'Положите кисть на опору, зафиксируйте запястье, наденьте резину или поставьте блок под большой палец.':
    'Coloca la mano en el apoyo, fija la muñeca, pon la goma o coloca el bloque bajo el pulgar.',
  'Отводите или противопоставляйте большой палец против сопротивления либо удерживайте блок щипком, не помогая кистью.':
    'Separa u opón el pulgar contra resistencia o sostén el bloque en pinza sin ayuda de la mano.',
  'Удерживайте блок щипком большого пальца, не помогая кистью.':
    'Sostén el bloque en pinza con el pulgar, sin ayuda de la mano.',
  'В конечной точке — короткая фиксация большого пальца без рывка.':
    'En el punto final — fijación breve del pulgar sin tirones.',
  'Возвращайте большой палец в исходное положение медленно, под контролем.':
    'Devuelve el pulgar a la posición inicial lentamente, con control.',
  'Работает большой палец, а не кисть': 'Trabaja el pulgar, no la mano',
  'Полная контролируемая амплитуда': 'Amplitud completa controlada',
  'Без рывка и боли в основании пальца': 'Sin tirones ni dolor en la base del pulgar',
  'Помощь кистью и запястьем': 'Ayuda de la mano y la muñeca',
  'Слишком тугая резина': 'Goma demasiado tensa',
  'Изолированное движение большого пальца': 'Movimiento aislado del pulgar',
  'Кисть и запястье неподвижны': 'Mano y muñeca inmóviles',
  'Контроль амплитуды и возврата': 'Control de la amplitud y del retorno',
  'Большой палец чувствителен к перегрузке: умеренное сопротивление, без боли в основании пальца.':
    'El pulgar es sensible a la sobrecarga: resistencia moderada, sin dolor en la base del pulgar.',
  'более мягкая резина или меньший блок и короткая амплитуда':
    'goma más suave o un bloque más pequeño y amplitud corta',
  'Сначала изолированное движение без помощи кисти, затем сопротивление или время удержания.':
    'Primero movimiento aislado sin ayuda de la mano, luego resistencia o tiempo de mantenimiento.',
  'Кор-якорь · подъём коленей в висе': 'Anclaje del core · elevación de rodillas colgado',
  'Прямая мышца живота': 'Recto abdominal',
  'Подвздошно-поясничная мышца': 'Psoas ilíaco',
  'Хват на перекладине': 'Agarre en la barra',
  'Повисните на перекладине хватом сверху, плечи активны, корпус без раскачки.':
    'Cuélgate de la barra con agarre prono, hombros activos, tronco sin balanceo.',
  'Поднимайте колени к груди без раскачки и разворота таза, затем контролируемо опускайте.':
    'Sube las rodillas hacia el pecho sin balancear ni rotar la pelvis y luego baja con control.',
  'В верхней точке — короткая пауза с поднятыми коленями без раскачки.':
    'En el punto superior — pausa breve con las rodillas subidas y sin balanceo.',
  'Опускайте колени медленно, не раскачивая корпус.': 'Baja las rodillas lentamente, sin balancear el tronco.',
  'Хват сверху, плечи активны': 'Agarre prono, hombros activos',
  'Подъём коленей без раскачки': 'Elevación de rodillas sin balanceo',
  'Таз не разворачивается': 'La pelvis no rota',
  'Подъём за счёт маха ногами': 'Subir con impulso de las piernas',
  'Задержка дыхания': 'Retener la respiración',
  'Подъём коленей к груди без раскачки': 'Elevación de rodillas al pecho sin balanceo',
  'Хват на перекладине и активные плечи': 'Agarre en la barra y hombros activos',
  'Таз и корпус без разворота': 'Pelvis y tronco sin rotación',
  'Вис и подъём коленей нагружают хват и кор: без раскачки и без натуживания.':
    'Colgarse y elevar las rodillas carga el agarre y el core: sin balanceo y sin hacer fuerza.',
  'Press-цепь · разгибание по вектору давления': 'Cadena de press · extensión según el vector de presión',
  'Разгибайте локоть по вектору бокового давления, локоть зафиксирован на опоре или у корпуса; корпус квадратом.':
    'Extiende el codo según el vector de presión lateral, codo fijado en el apoyo o junto al tronco; tronco cuadrado.',
  'Трицепс разгибает локоть по вектору давления': 'El tríceps extiende el codo según el vector de presión',
  'Локоть зафиксирован': 'Codo fijado',
  'Корпус квадратом, без рывка': 'Tronco cuadrado, sin tirones',
  'Рывок и разворот корпуса': 'Tirón y rotación del tronco',
  'Локоть уходит с опоры': 'El codo se sale del apoyo',
  'Давление не по вектору': 'Presión fuera del vector',
  'Разгибание локтя по вектору давления': 'Extensión del codo según el vector de presión',
  'Локоть на опоре или у корпуса': 'Codo en el apoyo o junto al tronco',
  'Корпус квадратом без разворота': 'Tronco cuadrado sin rotación',
  'Разгибайте локоть по вектору бокового давления, локоть зафиксирован у корпуса; корпус квадратом.':
    'Extiende el codo según el vector de presión lateral, codo fijado junto al tronco; tronco cuadrado.',
  'Локоть зафиксирован у корпуса': 'Codo fijado junto al tronco',
  'Локоть уходит вперёд': 'El codo se adelanta',
  'Press-цепь · замок локтя по вектору давления': 'Cadena de press · bloqueo corto del codo según el vector de presión',
  'Разгибайте локоть по вектору бокового давления в коротком замке, локоть на подушке; корпус квадратом.':
    'Extiende el codo según el vector de presión lateral en un bloqueo corto, codo sobre la almohadilla; tronco cuadrado.',
  'Короткий замок локтя по вектору давления': 'Bloqueo corto del codo según el vector de presión',
  'Локоть на подушке': 'Codo sobre la almohadilla',
  'Замок локтя по вектору давления': 'Bloqueo del codo según el vector de presión',
  'Rising · containment пальцев': 'Rising · contención de los dedos',
  'Стабилизаторы пальцев': 'Estabilizadores de los dedos',
  'Наденьте резину на пальцы, кисть на опоре, локоть зафиксирован.':
    'Pon la goma sobre los dedos, muñeca en el apoyo, codo fijado.',
  'Разводите пальцы против резины, не давая пальцам распахнуться (containment).':
    'Separa los dedos contra la goma sin dejar que se abran (containment).',
  'В конечной точке — короткая фиксация пальцев без раскрытия.':
    'En el punto final — fijación breve de los dedos sin abrirse.',
  'Возвращайте пальцы в исходное положение под контролем резины.':
    'Devuelve los dedos a la posición inicial con control de la goma.',
  'Пальцы не распахиваются': 'Los dedos no se abren',
  'Резина натянута ровно': 'Goma tensada de forma uniforme',
  'Кисть и локоть на опоре': 'Muñeca y codo en el apoyo',
  'Пальцы раскрываются': 'Los dedos se abren',
  'Помощь кистью и плечом': 'Ayuda de la mano y el hombro',
  'Рывок резиной': 'Tirón con la goma',
  'Containment: пальцы не распахиваются': 'Containment: los dedos no se abren',
  'Натяжение резины на пальцах': 'Tensión de la goma en los dedos',
  'Кисть на опоре неподвижна': 'Muñeca inmóvil en el apoyo',
  'Пальцы и лучезапястный сустав: мягкая резина, без рывка и боли.':
    'Dedos y articulación de la muñeca: goma suave, sin tirones ni dolor.',
  'Rising · containment пальцев (удержание)': 'Rising · contención de los dedos (mantenimiento)',
  'Резина раскрывает пальцы, кисть на опоре, локоть зафиксирован.':
    'La goma abre los dedos, muñeca en el apoyo, codo fijado.',
  'Удерживайте пальцы закрытыми против резины, не давая им распахнуться (containment).':
    'Mantén los dedos cerrados contra la goma sin dejar que se abran (containment).',
  'Удерживайте пальцы закрытыми против резины, не давая им распахнуться.':
    'Mantén los dedos cerrados contra la goma sin dejar que se abran.',
  'В удержании — фиксация пальцев без раскрытия.': 'En el mantenimiento — fijación de los dedos sin abrirse.',
  'Плавно отпустите резину и верните пальцы в исходное положение.':
    'Suelta la goma con suavidad y devuelve los dedos a la posición inicial.',
  'Face pull · задняя дельта и ротаторы': 'Face pull · deltoides posterior y rotadores',
  'Ротаторная манжета плеча': 'Manguito rotador del hombro',
  'Мышцы лопаток': 'Músculos escapulares',
  'Резина закреплена на уровне лица, кисти держат концы, корпус устойчив.':
    'Goma fijada a la altura de la cara, manos sujetan los extremos, tronco estable.',
  'Тяните резину к подбородку, разводя кисти и сводя лопатки; корпус не раскачивается.':
    'Tira de la goma hacia el mentón abriendo las muñecas y juntando las escápulas; el tronco no se balancea.',
  'В конечной точке сведите лопатки и задержите кисти у лица.':
    'En el punto final junta las escápulas y mantén las manos junto a la cara.',
  'Возвращайте руки вперёд медленно, сохраняя натяжение резины.':
    'Devuelve las manos hacia delante lentamente, manteniendo la tensión de la goma.',
  'Лопатки сведены': 'Escápulas juntas',
  'Кисти расходятся у лица': 'Manos separadas junto a la cara',
  'Лёгкий высокоповторный объём': 'Volumen ligero y alto en repeticiones',
  'Слишком тяжёлая резина': 'Goma demasiado pesada',
  'Плечи поднимаются к ушам': 'Los hombros suben hacia las orejas',
  'Лопатки сведены, плечи опущены': 'Escápulas juntas, hombros abajo',
  'Плечевой пояс: лёгкая резина и высокое число повторов, без рывка и боли.':
    'Cintura escapular: goma ligera y alto número de repeticiones, sin tirones ni dolor.',
  'Levertop · статическое удержание рычага': 'Levertop · mantenimiento estático de la palanca',
  'Пронаторы предплечья': 'Pronadores del antebrazo',
  'Супинаторы предплечья': 'Supinadores del antebrazo',
  'Стабилизаторы кисти': 'Estabilizadores de la muñeca',
  'Возьмите рычаг за рукоять, локоть на опоре, кисть в нейтральном положении, рычаг горизонтально.':
    'Sujeta la palanca por el mango, codo en el apoyo, muñeca neutra, palanca horizontal.',
  'Удерживайте рычаг горизонтально, не давая ему опуститься; кисть и предплечье в статическом напряжении, плечо не помогает.':
    'Mantén la palanca horizontal sin dejar que caiga; muñeca y antebrazo en tensión estática, el hombro no ayuda.',
  'Удерживайте рычаг горизонтально, не давая ему опуститься; кисть и предплечье в статическом напряжении.':
    'Mantén la palanca horizontal sin dejar que caiga; muñeca y antebrazo en tensión estática.',
  'Держите линию рычага ровно, без качания и провала кисти.':
    'Mantén la línea de la palanca recta, sin balanceo ni caída de la muñeca.',
  'Плавно опустите рычаг на опору, не роняя его.': 'Baja la palanca sobre el apoyo con suavidad, sin soltarla.',
  'Рычаг горизонтально': 'Palanca horizontal',
  'Плечо не помогает': 'El hombro no ayuda',
  'Кисть не проваливается': 'La muñeca no cede',
  'Рычаг опускается до вертикали': 'La palanca cae hasta la vertical',
  'Нет фиксации кисти': 'Sin fijación de la muñeca',
  'Слишком тяжёлый рычаг': 'Palanca demasiado pesada',
  'Горизонталь рычага': 'Línea horizontal de la palanca',
  'Кисть и предплечье в статике': 'Muñeca y antebrazo en estático',
  'Плечо и корпус не помогают': 'El hombro y el tronco no ayudan',
  'Статическая нагрузка на предплечье: умеренный рычаг, без рывка и боли в локте.':
    'Carga estática en el antebrazo: palanca moderada, sin tirones ni dolor de codo.',
  'Sledge Choke · удержание кувалды горизонтально': 'Sledge Choke · mantener el mazo en horizontal',
  'Возьмите кувалду за конец рукояти, локоть на опоре, кисть в пронированном положении.':
    'Sujeta el mazo por el extremo del mango, codo en el apoyo, muñeca pronada.',
  'Удерживайте кувалду горизонтально хватом у конца, не давая ей опуститься; пронаторы работают статически.':
    'Mantén el mazo en horizontal con agarre en el extremo sin dejar que caiga; los pronadores trabajan de forma estática.',
  'Удерживайте кувалду горизонтально хватом у конца, не давая ей опуститься.':
    'Mantén el mazo en horizontal con agarre en el extremo sin dejar que caiga.',
  'Держите горизонталь без качания и проворота кисти.': 'Mantén la horizontal sin balanceo ni giro de la muñeca.',
  'Плавно опустите кувалду на опору.': 'Baja el mazo sobre el apoyo con suavidad.',
  'Хват у конца рукояти': 'Agarre en el extremo del mango',
  'Горизонталь без качания': 'Horizontal sin balanceo',
  'Кувалда заваливается': 'El mazo se inclina',
  'Помощь плечом': 'Ayuda del hombro',
  'Слишком тяжёлая кувалда': 'Mazo demasiado pesado',
  'Горизонталь кувалды': 'Horizontal del mazo',
  'Кисть не проворачивается': 'La muñeca no gira',
  'Рычаг давит на кисть и локоть: умеренный вес и без рывка.':
    'La palanca carga muñeca y codo: peso moderado y sin tirones.',
  'Хук-сгибание · супинация + сгибатель локтя': 'Curl hook · supinación + flexor del codo',
  'Двуглавая мышца плеча': 'Bíceps braquial',
  'Локоть на скамье Скотта, хват супинированный, предплечье на подушке.':
    'Codo en el banco Scott, agarre supinado, antebrazo sobre la almohadilla.',
  'Сгибайте локоть супинированным хватом к плечу, как в hook на столе; плечо не поднимается.':
    'Flexiona el codo con agarre supinado hacia el hombro, como en un hook en la mesa; el hombro no sube.',
  'В верхней точке — супинация и пиковое сокращение без отрыва локтя.':
    'En el punto superior — supinación y contracción máxima sin separar el codo.',
  'Разгибайте локоть медленно, сохраняя супинацию.': 'Extiende el codo lentamente manteniendo la supinación.',
  'Супинированный хват': 'Agarre supinado',
  'Без читинга плечом': 'Sin hacer trampa con el hombro',
  'Оторванный локоть': 'Codo separado',
  'Читинг плечом': 'Hacer trampa con el hombro',
  'Локоть на скамье Скотта': 'Codo en el banco Scott',
  'Плечо не поднимается': 'El hombro no sube',
  'Локоть на подушке: без рывка и без читинга, умеренный вес.':
    'Codo sobre la almohadilla: sin tirones ni trampa, peso moderado.',
  'Silver Bullet · удержание патрона': 'Silver Bullet · mantener el cartucho',
  'Зажмите ручки эспандера, патрон Silver Bullet удерживайте пальцами в сжатом эспандере.':
    'Aprieta los mangos del gripper, sostén el cartucho Silver Bullet con los dedos dentro del gripper cerrado.',
  'Сжимайте ручки эспандера с патроном Silver Bullet и удерживайте патрон, не давая ему выпасть.':
    'Aprieta los mangos del gripper con el cartucho Silver Bullet y sostén el cartucho sin dejar que se caiga.',
  'Держите патрон на весу заданное время, не разжимая ручки.':
    'Sostén el cartucho en el aire el tiempo indicado sin abrir los mangos.',
  'Медленно разожмите эспандер и снимите патрон.': 'Abre el gripper lentamente y retira el cartucho.',
  'Патрон зажат в эспандере': 'Cartucho sujeto en el gripper',
  'Ручки сомкнуты': 'Mangos cerrados',
  'Без рывка и проскальзывания': 'Sin tirones ni deslizamiento',
  'Патрон выпадает': 'El cartucho se cae',
  'Неполное сжатие ручек': 'Cierre incompleto de los mangos',
  'Рывковое удержание': 'Mantenimiento brusco',
  'Патрон удерживается в эспандере': 'El cartucho se mantiene en el gripper',
  'Кисть и предплечье стабильны': 'Muñeca y antebrazo estables',
  'Дробящее удержание: без частых максимумов и через боль; следите за кожей ладони.':
    'Mantenimiento de trituración: sin máximos frecuentes y sin entrenar con dolor; vigila la piel de la palma.',
  'Удержание гири дном вверх · стабилизация кисти':
    'Mantenimiento de pesa rusa con la base hacia arriba · estabilización de la muñeca',
  'Возьмите гирю за ручку дном вверх, локоть согнут у корпуса, кисть в нейтральном положении.':
    'Toma la pesa rusa por el asa con la base hacia arriba, codo flexionado junto al tronco, muñeca en posición neutra.',
  'Удерживайте гирю дном вверх, не давая ей наклониться; кисть и предплечье стабилизируют вертикаль.':
    'Mantén la pesa rusa con la base hacia arriba sin dejar que se incline; muñeca y antebrazo estabilizan la vertical.',
  'Держите вертикаль без качания, плечо расслаблено.': 'Mantén la vertical sin balanceo, hombro relajado.',
  'Плавно опустите гирю на опору.': 'Baja la pesa rusa sobre el apoyo con suavidad.',
  'Гиря дном вверх': 'Pesa rusa con la base hacia arriba',
  'Кисть держит вертикаль': 'La muñeca mantiene la vertical',
  'Плечо расслаблено': 'Hombro relajado',
  'Гиря заваливается': 'La pesa rusa se inclina',
  'Кисть прогибается': 'La muñeca se dobla',
  'Слишком тяжёлая гиря': 'Pesa rusa demasiado pesada',
  'Вертикаль гири': 'Vertical de la pesa rusa',
  'Положение кисти и предплечья': 'Posición de la muñeca y el antebrazo',
  'Стабилизация кисти: умеренный вес гири, без рывка и боли в запястье.':
    'Estabilización de la muñeca: peso moderado de la pesa rusa, sin tirones ni dolor en la muñeca.',
  'Пронация · гиря дном вверх': 'Pronación · pesa rusa con la base hacia arriba',
  'Возьмите гирю за ручку дном вверх, локоть у корпуса, кисть пронирована.':
    'Toma la pesa rusa por el asa con la base hacia arriba, codo junto al tronco, muñeca pronada.',
  'Удерживайте гирю дном вверх с пронированной кистью, не давая ей наклониться; локоть у корпуса.':
    'Mantén la pesa rusa con la base hacia arriba y la muñeca pronada sin dejar que se incline; el codo permanece junto al tronco.',
  'Удерживайте гирю дном вверх с пронированной кистью, не давая ей наклониться.':
    'Mantén la pesa rusa con la base hacia arriba y la muñeca pronada sin dejar que se incline.',
  'Держите вертикаль без качания, корпус не помогает.': 'Mantén la vertical sin balanceo, el tronco no ayuda.',
  'Кисть пронирована': 'Muñeca pronada',
  'Кисть разворачивается': 'La muñeca rota',
  'Помощь корпусом': 'Ayuda del tronco',
  'Пронация кисти': 'Pronación de la muñeca',
  'Пронация под нагрузкой: умеренный вес гири и без рывка.':
    'Pronación bajo carga: peso moderado de la pesa rusa y sin tirones.',
  'Возьмите гантели Fat Gripz хватом сверху без лямок, спина нейтральна, плечи над снарядом.':
    'Toma las mancuernas Fat Gripz con agarre prono sin correas, espalda neutra, hombros sobre los implementos.',
  'Идите с гантелями Fat Gripz 20–30 м, не раскрывая пальцы; корпус и спина жёсткие, шаг ровный.':
    'Camina 20–30 m con las mancuernas Fat Gripz sin abrir los dedos; tronco y espalda rígidos, paso regular.',
  'Удерживайте гантели Fat Gripz хватом сверху, пальцы не раскрываются, спина нейтральна.':
    'Mantén las mancuernas Fat Gripz con agarre prono, los dedos no se abren, espalda neutra.',
  'В конце отрезка — фиксация хвата без раскрытия пальцев и без наклона корпуса.':
    'Al final del tramo — fijación del agarre sin abrir los dedos ni inclinar el tronco.',
  'Возьмитесь за полотенце на перекладине хватом сверху, плечи активны, ноги не раскачиваются.':
    'Agarra la toalla sobre la barra con agarre prono, hombros activos, las piernas no se balancean.',
  'Подтягивайтесь на полотенце хватом сверху без лямок, не раскрывая пальцы; корпус без раскачки.':
    'Haz dominadas en la toalla con agarre prono sin correas, sin abrir los dedos; tronco sin balanceo.',
  'Удерживайте хват на полотенце, пальцы не раскрываются, плечи активны.':
    'Mantén el agarre en la toalla, los dedos no se abren, hombros activos.',
  'Повисните на полотенце, перекинутом через перекладину, хватом сверху; плечи активны, хват закрыт.':
    'Cuélgate de la toalla colocada sobre la barra con agarre prono; hombros activos, agarre cerrado.',
  'Удерживайте вис на полотенце, не раскрывая пальцы и не соскальзывая; плечи активны.':
    'Mantén el colgado de la toalla sin abrir los dedos ni resbalar; hombros activos.',
  'Повисните на полотенце одной рукой, плечо активно, хват закрыт, корпус без раскачки.':
    'Cuélgate de la toalla con una mano, hombro activo, agarre cerrado, tronco sin balanceo.',
  'Удерживайте вис на полотенце одной рукой, не раскрывая пальцы; плечо активно.':
    'Mantén el colgado de la toalla a una mano sin abrir los dedos; hombro activo.',
  'Удерживайте хват на полотенце одной рукой, пальцы не раскрываются, плечо активно.':
    'Mantén el agarre en la toalla a una mano, los dedos no se abren, hombro activo.',
  'Возьмите гирю за ручку, плечо расслаблено, кисть обхватывает ручку.':
    'Toma la pesa rusa por el asa, hombro relajado, la mano envuelve el asa.',
  'Удерживайте гирю за ручку 30–60 с, не раскрывая пальцы; плечо расслаблено, корпус ровный.':
    'Mantén la pesa rusa por el asa 30–60 s sin abrir los dedos; hombro relajado, tronco recto.',
  'Удерживайте гирю за ручку, не раскрывая пальцы; плечо расслаблено.':
    'Mantén la pesa rusa por el asa sin abrir los dedos; hombro relajado.',
  'Выжмите рукоять блока вперёд и удерживайте корпус квадратом, сопротивляясь развороту; руки прямые.':
    'Empuja el mango de la polea hacia delante y mantén el tronco cuadrado, resistiendo la rotación; brazos rectos.',
  'Рукоять выжата вперёд': 'Mango empujado hacia delante',
  'Руки прямые, дыхание ровное': 'Brazos rectos, respiración regular',
  'Сгибание рук': 'Flexión de los brazos',
  'Раскачка и задержка дыхания': 'Balanceo y retención de la respiración',
  'Корпус квадратом, плечи не разворачиваются': 'Tronco cuadrado, los hombros no rotan',
  'к мизинцу': 'hacia el meñique',
  'к большому пальцу': 'hacia el pulgar',
  снаряд: 'implemento',
  'Сила на зону «{0}»': 'Fuerza para la zona «{0}»',
  'Поддержка армрестлинг-паттерна «{0}»': 'Soporte del patrón de armwrestling «{0}»',
  '«{0}» развивает: {1} В армрестлинге и армлифтинге: {2} Вектор — {3}; снаряд — {4}; техника: {5}.':
    '«{0}» desarrolla: {1} En armwrestling y armlifting: {2} Vector — {3}; implemento — {4}; técnica: {5}.',
  '{0} {1} Снаряд: {2}.': '{0} {1} Implemento: {2}.',
  'Подготовка «{0}»: {1}. {2}': 'Preparación «{0}»: {1}. {2}',
  'Старт: {0} Инвентарь — {1}.': 'Inicio: {0} Material — {1}.',
  '{0} «{1}»: {2} Цель — {3}.': '{0} «{1}»: {2} Objetivo — {3}.',
  'Поле каталога: пауза {0} с (ориентир, не норматив); время удержания — по технике выше.':
    'Campo del catálogo: pausa {0} s (referencia, no normativa); tiempo de mantenimiento — según la técnica anterior.',
  'Пауза в целевой точке — {0} с (ориентир каталога, не норматив).':
    'Pausa en el punto objetivo — {0} s (referencia del catálogo, no normativa).',
  'Акцент на пиковом сокращении.': 'Énfasis en la contracción máxima.',
  'Растянутая фаза — под контролем.': 'Fase estirada — bajo control.',
  'Короткая фиксация без расслабления.': 'Fijación breve sin relajación.',
  'Фиксация «{0}»: {1} {2}': 'Fijación «{0}»: {1} {2}',
  'Возврат: плавно выйдите из удержания «{0}», не роняя снаряд, и вернитесь в исходное положение.':
    'Retorno: sal suavemente del mantenimiento «{0}» sin soltar el implemento y vuelve a la posición inicial.',
  'Возврат: {0} Следующий повтор «{1}» начинайте из той же исходной точки.':
    'Retorno: {0} Comienza la siguiente repetición «{1}» desde el mismo punto inicial.',
  'Дыхание ровное, без натуживания и задержки: вдох на расслаблении, выдох на усилии в удержании «{0}».':
    'Respiración regular, sin hacer fuerza ni retenerla: inspira al relajar, espira en el esfuerzo durante el mantenimiento «{0}».',
  'Вдох на подготовке или опускании, выдох на рабочей фазе «{0}»; не задерживать дыхание на повторе.':
    'Inspira en la preparación o el descenso, espira en la fase de trabajo «{0}»; no retengas la respiración en la repetición.',
  'без паузы': 'sin pausa',
  'пауза {0} с в целевой точке': 'pausa {0} s en el punto objetivo',
  'пиковое сокращение': 'contracción máxima',
  'растянутая фаза под контролем': 'fase estirada bajo control',
  'без выраженных акцентов': 'sin énfasis marcados',
  'Темп «{0}»: {1}. Ориентир каталога: {2}; без рывка.': 'Tempo «{0}»: {1}. Referencia del catálogo: {2}; sin tirones.',
  '60–90 с': '60–90 s',
  '120–180 с': '120–180 s',
  '90–120 с': '90–120 s',
  '45–60 с': '45–60 s',
  '30–45 с': '30–45 s',
  'Отдых между подходами «{0}»: {1} (эвристика по усталости упражнения, не норматив).':
    'Descanso entre series «{0}»: {1} (heurística por fatiga del ejercicio, no normativa).',
  'Контролируйте амплитуду «{0}» без рывка': 'Controla la amplitud «{0}» sin tirones',
  'Держите технику «{0}» чистой': 'Mantén la técnica «{0}» limpia',
  'Работа на рывке и потеря контроля техники': 'Trabajo a tirones y pérdida del control técnico',
  'Погоня за весом в ущерб чистой технике': 'Perseguir el peso en detrimento de una técnica limpia',
  'Высокая нагрузка на сустав в «{0}»: умеренная прогрессия (около ≤10% в неделю по практике каталога) и RIR не ниже 2, без рывка.':
    'Carga articular alta en «{0}»: progresión moderada (alrededor de ≤10% por semana según la práctica del catálogo) y RIR no inferior a 2, sin tirones.',
  'Продвинутый уровень: сначала освойте облегчённый подготовительный вариант «{0}».':
    'Nivel avanzado: primero domina una versión preparatoria más ligera «{0}».',
  'Без резкой боли и онемения: при острой или стойкой боли в локте, кисти или плече — остановить «{0}» и обратиться к врачу.':
    'Sin dolor agudo ni entumecimiento: si aparece dolor agudo o persistente en codo, muñeca u hombro — detén «{0}» y consulta a un médico.',
  'Юниоры и подростки — только под наблюдением тренера или взрослого.':
    'Júniores y adolescentes — solo bajo supervisión de un entrenador o un adulto.',
  'Повышайте вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.':
    'Aumenta el peso cuando todas las series en el límite superior de repeticiones con RIR 1–2 se completen dos sesiones seguidas.',
  'Прогрессия «{0}»: {1} {2}': 'Progresión «{0}»: {1} {2}',
  'Регрессия «{0}»: {1}': 'Regresión «{0}»: {1}',
  'практика с PMID/DOI + каталог ARM (не медицинская норма)':
    'práctica con PMID/DOI + catálogo ARM (no es norma médica)',
  'методика проекта и практика каталога ARM (эвристика, не медицинская норма)':
    'método del proyecto y práctica del catálogo ARM (heurística, no es norma médica)',
  'каталог ARM + практика/эвристика (не медицинская норма)': 'catálogo ARM + práctica/heurística (no es norma médica)',
  '3D-анимация упражнения': 'Animación 3D del ejercicio',
  'Видео-демонстрация': 'Demostración en vídeo',
  'Исходное положение': 'Posición inicial',
  'Рабочая фаза': 'Fase de trabajo',
  'Фиксация / пик': 'Fijación / pico',
  Возврат: 'Retorno',
  'Вектор «{0}»: {1}': 'Vector «{0}»: {1}',
  '{0} показывает движение «{1}» на зону «{2}» со снарядом: {3}. Смотрите на ключевые точки: {4}. Ролик демонстрирует общую схему движения, а не индивидуальную амплитуду.':
    '{0} muestra el movimiento «{1}» para la zona «{2}» con el implemento: {3}. Fíjate en los puntos clave: {4}. El vídeo muestra el esquema general del movimiento, no la amplitud individual.',
  'Демонстрация движения: это не индивидуальная техника и не медицинская рекомендация.':
    'Demostración del movimiento: no es técnica individual ni recomendación médica.',
  'контролируемая техника': 'técnica controlada',
  'Техническая анимация-схема: «{0}»': 'Animación técnica esquemática: «{0}»',
  'Локальная техническая анимация-схема (640×640, 24 fps, 3.0 с) для упражнения «{0}» ({1}), снаряд: {2}. В кадре — фазы «Исходное → Движение → Фиксация», стрелка направления, дуга угла сустава с градусами, подпись снаряда, RU/EN-имя и ключевая подсказка «{3}». Схема показывает вектор и рабочую амплитуду ({4}); это не видео-съёмка и не норматив.':
    'Animación técnica esquemática local (640×640, 24 fps, 3.0 s) para el ejercicio «{0}» ({1}), implemento: {2}. En el encuadre — fases «Inicio → Movimiento → Fijación», flecha de dirección, arco del ángulo articular en grados, rótulo del implemento, nombre RU/EN y pista clave «{3}». El esquema muestra el vector y la amplitud de trabajo ({4}); no es grabación de vídeo ni normativa.',
  'Техническая анимация-схема: это не видео-съёмка и не норматив; показаны направление движения и угол сустава, а не индивидуальная техника и не медицинская рекомендация.':
    'Animación técnica esquemática: no es grabación de vídeo ni normativa; se muestran la dirección del movimiento y el ángulo articular, no la técnica individual ni una recomendación médica.',
  'зона ARM': 'zona ARM',
  'Контролируемая техника «{0}» на зону «{1}».': 'Técnica controlada «{0}» para la zona «{1}».',
  'контролируемый вектор': 'vector controlado',
};

export default DICT;
