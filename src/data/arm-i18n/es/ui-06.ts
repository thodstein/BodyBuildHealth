/** ARM ES словарь — партиция ui-06 (панели «Армрестлинг», «Армлифтинг», «3D-анатомия руки»; строки движков/данных этих панелей). Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'не знаю': 'no lo sé',
  'Замер тренировочный:': 'Medición solo de entrenamiento:',
  '(внутренний ориентир, не WR)': '(referencia interna, no WR)',
  ориентир: 'referencia',
  '% ориентира': '% de referencia',
  'Армлифтинг: хват, снаряды и метрики': 'Armlifting: agarre, implementos y métricas',
  'Дисциплины, хваты и метрики': 'Disciplinas, agarres y métricas',
  'Снаряды и форматы, мышцы предплечья, техника и фолы, оценка 1ПМ по удержанию, % WR/ориентира и честность условий замера. WR и внутренние ориентиры разделены; всё считается локально, офлайн.':
    'Implementos y formatos, músculos del antebrazo, técnica y faltas, estimación de 1RM por tiempo de sostén, % WR/referencia y honestidad de las condiciones de medición. WR y referencias internas están separados; todo se calcula localmente, sin conexión.',
  '17 дисциплин': '17 disciplinas',
  '1ПМ по удержанию': '1RM por sostén',
  'WR ≠ ориентир': 'WR ≠ referencia',
  '🏋️ Дисциплины и снаряды': '🏋️ Disciplinas e implementos',
  'Выбери снаряд/формат: для движковых дисциплин подтянутся WR/ориентир, правила 2026, фазы и чек-лист фолов; для форматов без движка честно показывается «нет данных».':
    'Elige el implemento/formato: las disciplinas con motor traen WR/referencia, reglas 2026, fases y lista de faltas; los formatos sin motor muestran honestamente «sin datos».',
  'Снаряд:': 'Implemento:',
  мм: 'mm',
  вращается: 'gira',
  'не вращается': 'no gira',
  хват: 'agarre',
  лямки: 'correas',
  разрешены: 'permitidas',
  запрещены: 'prohibidas',
  'Ориентир приложения': 'Referencia de la app',
  'Мировой рекорд (WR)': 'Récord mundial (WR)',
  кг: 'kg',
  'Внутренний ориентир приложения — не мировой рекорд.': 'Referencia interna de la app — no es un récord mundial.',
  'Мировой рекорд (WR) по канону приложения.': 'Récord mundial (WR) según el canon de la app.',
  'Норматив/рекорд: нет данных — в приложении числовой ориентир для этого формата не задан.':
    'Norma/récord: sin datos — la app no tiene referencia numérica para este formato.',
  'Правила 2026': 'Reglas 2026',
  'Хват:': 'Agarre:',
  'Тайминг:': 'Cronometraje:',
  'Попытки:': 'Intentos:',
  'Техника и фазы попытки': 'Técnica y fases del intento',
  'Техника (практика) — движковых фаз нет': 'Técnica (práctica) — sin fases del motor',
  'Фолы:': 'Faltas:',
  'Чек-лист фолов снаряда (IronMind / Armlifting USA 2026)':
    'Lista de faltas del implemento (IronMind / Armlifting USA 2026)',
  'Правило:': 'Regla:',
  'Мышцы и звенья (предплечье/кисть)': 'Músculos y segmentos (antebrazo/mano)',
  'Упражнения из ARM-каталога': 'Ejercicios del catálogo ARM',
  '✊ Хваты и мышцы предплечья': '✊ Agarre y músculos del antebrazo',
  'Четыре семейства хвата: support, pinch, crush и кисть/предплечье. Hub канонически тренирует пул grip_pinch; каждое семейство — отдельный бюджет, не заменяет другое.':
    'Cuatro familias de agarre: support, pinch, crush y muñeca/antebrazo. Hub entrena canónicamente el grupo grip_pinch; cada familia tiene su propio presupuesto y no sustituye a otra.',
  'Мышцы:': 'Músculos:',
  '🧮 Калькулятор силы и удержания': '🧮 Calculadora de fuerza y sostén',
  'Оценка 1ПМ по удержанию — практическая эвристика (10 с ≈ 100%, далее −1%/с, пол 0.7), не доказательный протокол. % WR/ориентира считается по канону помоста; лесенка попыток — 90/96/102% от цели.':
    'La estimación de 1RM por tiempo de sostén es una heurística práctica (10 s ≈ 100 %, luego −1 %/s, piso 0.7), no un protocolo probado. El % WR/referencia sigue el canon de la plataforma; la escalera de intentos es 90/96/102 % del objetivo.',
  'Вес снаряда, кг': 'Peso del implemento, kg',
  'напр. 60': 'p. ej. 60',
  'Удержание, с': 'Sostén, s',
  'напр. 10': 'p. ej. 10',
  'Холд 70%, с': 'Sostén 70 %, s',
  'Цель, кг': 'Objetivo, kg',
  'напр. 100': 'p. ej. 100',
  'Оценка 1ПМ ({0} с)': 'Estimación de 1RM ({0} s)',
  'Оценка 1ПМ': 'Estimación de 1RM',
  'Уровень удержания (внутренний бенчмарк)': 'Nivel de sostén (referencia interna)',
  'Ориентир/рекорд': 'Referencia/récord',
  'нет данных': 'sin datos',
  'План попыток (90/96/102%)': 'Plan de intentos (90/96/102 %)',
  '{0} / {1} / {2} кг': '{0} / {1} / {2} kg',
  'Шкала — внутренний ориентир приложения, не WR.': 'La escala es una referencia interna de la app, no WR.',
  'Уровень удержания — внутренний бенчмарк приложения (armlift-benchmarks), не норматив федерации.':
    'El nivel de sostén es una referencia interna de la app (armlift-benchmarks), no una norma federativa.',
  'Кривая удержания': 'Curva de sostén',
  '(соотношение 70%/макс = {0}):': '(relación 70 %/máx = {0}):',
  'Введи вес и время удержания — появится оценка 1ПМ; цель — план попыток; второй холд — кривая удержания.':
    'Introduce el peso y el tiempo de sostén — aparecerá la estimación de 1RM; el objetivo da el plan de intentos; el segundo sostén da la curva de sostén.',
  '🖐️ Кисть и антропометрия': '🖐️ Mano y antropometría',
  'Цена толстого грифа зависит от руки (размах, ладонь, большой палец) — это текстовая поправка к интерпретации, не штраф к %WR.':
    'El costo de la barra gruesa depende de la mano (envergadura, palma, pulgar) — es una nota textual para la interpretación, no una penalización al %WR.',
  'Размах кисти, см': 'Envergadura de mano, cm',
  'напр. 21': 'p. ej. 21',
  'Ладонь, см': 'Palma, cm',
  'напр. 19': 'p. ej. 19',
  'Большой палец, см': 'Pulgar, cm',
  'напр. 11': 'p. ej. 11',
  'Толстый гриф объективно дорог этой руке — подбирай снаряд (текст, не штраф к %WR).':
    'La barra gruesa es objetivamente costosa para esta mano — elige el implemento (texto, no penalización al %WR).',
  '🧾 Честность условий замера': '🧾 Honestidad de las condiciones de medición',
  'Срыв на помосте — не всегда слабость: версия RT, некалиброванные диски, жидкий мел и холодный зал делают замер тренировочным (armlift-conditions).':
    'Fallar en la plataforma no siempre es debilidad: la versión de RT, discos sin calibrar, magnesio líquido y un gimnasio frío hacen que la medición sea solo de entrenamiento (armlift-conditions).',
  'Версия Rolling Thunder': 'Versión de Rolling Thunder',
  'Условия замера': 'Condiciones de medición',
  'Диски не калиброваны': 'Discos sin calibrar',
  'Жидкий мел': 'Magnesio líquido',
  'Холодный зал': 'Gimnasio frío',
  '🛡️ Профилактика и формат (не диагноз)': '🛡️ Prevención y formato (no es diagnóstico)',
  'Источник:': 'Fuente:',
  кисть: 'muñeca',
  локоть: 'codo',
  предплечье: 'antebrazo',
  'без угла (техника/нагрузка)': 'sin ángulo (técnica/carga)',
  'Армрестлинг: биомеханика стола': 'Pulso: biomecánica de la mesa',
  'АРМРЕСТЛИНГ · БИОМЕХАНИКА СТОЛА': 'PULSO · BIOMECÁNICA DE LA MESA',
  'Векторы, рычаги и техника': 'Vectores, palancas y técnica',
  'Техники hook / toproll / press, 8 векторов и мышц, рабочие ориентиры углов, 12 слабых точек и профилактика. Числа и упражнения — из ARM-движков приложения; всё считается локально, офлайн.':
    'Técnicas hook / toproll / press, 8 vectores y músculos, referencias de ángulos de trabajo, 12 puntos débiles y prevención. Los números y ejercicios salen de los motores ARM de la app; todo se calcula localmente, sin conexión.',
  '8 векторов': '8 vectores',
  '12 слабых точек': '12 puntos débiles',
  'не диагноз': 'no es diagnóstico',
  'Режим раздела: справочник или 3D-анатомия': 'Modo de sección: guía o anatomía 3D',
  Справочник: 'Guía',
  '3D-анатомия': 'Anatomía 3D',
  'Борьба за столом': 'Combate de mesa',
  'Загрузка 3D-анатомии руки…': 'Cargando anatomía 3D del brazo…',
  'Загрузка симуляции борьбы за столом…': 'Cargando simulación del combate de mesa…',
  '🥊 Техника: выбери стиль': '🥊 Técnica: elige un estilo',
  'Техника армрестлинга': 'Técnica de pulso',
  Векторы: 'Vectores',
  Мышцы: 'Músculos',
  'Когда:': 'Cuándo:',
  'Дриллы техники (ARM_TECHNIQUE_DRILLS)': 'Ejercicios técnicos (ARM_TECHNIQUE_DRILLS)',
  'Подсказки:': 'Indicaciones:',
  'Ошибки:': 'Errores:',
  'Рабочие углы техники (ориентиры практики ARM_BIOMECH, не норматив)':
    'Ángulos de trabajo de la técnica (referencias de práctica ARM_BIOMECH, no norma)',
  '🧭 Векторы и мышцы: 8 ключевых качеств': '🧭 Vectores y músculos: 8 cualidades clave',
  'Вектор — направление усилия и рычаг, а не «отдельная мышца». Слабые точки ведут в ARM_BIOMECH (углы, кью, упражнения); мышцы — из ARM_MUSCLE_RU.':
    'Un vector es la dirección del esfuerzo y la palanca, no un «músculo suelto». Los puntos débiles llevan a ARM_BIOMECH (ángulos, indicaciones, ejercicios); los músculos vienen de ARM_MUSCLE_RU.',
  'Сустав/сегмент:': 'Articulación/segmento:',
  'Техники:': 'Técnicas:',
  'Слабые точки:': 'Puntos débiles:',
  '📐 Рычаги, ось и постановка': '📐 Palancas, eje y colocación',
  '📏 Углы: быстрый чек по ARM_BIOMECH': '📏 Ángulos: chequeo rápido según ARM_BIOMECH',
  'Введи текущие углы (градусы) — движок сверит их с диапазонами мёртвых точек и подскажет кью. Это ориентиры практики, не норматив и не диагноз.':
    'Introduce los ángulos actuales (grados) — el motor los compara con los rangos de los puntos muertos y sugiere una indicación. Son referencias de práctica, no una norma ni un diagnóstico.',
  'Кисть, °': 'Muñeca, °',
  'Локоть, °': 'Codo, °',
  'Предплечье, °': 'Antebrazo, °',
  'напр. 90': 'p. ej. 90',
  Сбросить: 'Restablecer',
  'Нет углов, к которым применим диапазон (или значение не число).':
    'No hay ángulos a los que aplique el rango (o el valor no es un número).',
  'Введи угол — появится сверка с диапазонами.': 'Introduce un ángulo — aparecerá la comparación con los rangos.',
  '🎯 12 слабых точек и упражнения': '🎯 12 puntos débiles y ejercicios',
  'Сустав:': 'Articulación:',
  'Диапазон:': 'Rango:',
  'Валидация:': 'Validación:',
  'Ключевой сустав:': 'Articulación clave:',
  'Слабые мышцы:': 'Músculos débiles:',
  'Кью:': 'Indicación:',
  'Целевая интенсивность (эвристика)': 'Intensidad objetivo (heurística)',
  'VBT внимание / стоп': 'VBT atención / stop',
  'Упражнения (ARM-каталог):': 'Ejercicios (catálogo ARM):',
  'Практика/источники движка:': 'Práctica/fuentes del motor:',
  '🛡️ Ошибки и профилактика (не диагноз)': '🛡️ Errores y prevención (no es diagnóstico)',
  'Чек-лист humerus перед тяжёлым столом: любой «проблема» — стоп тяжёлого стола сегодня (логика checkHumerusChecklist). Отмечай пункты кнопками.':
    'Lista de húmero antes de una mesa pesada: cualquier «problema» es stop de mesa pesada hoy (lógica de checkHumerusChecklist). Marca los puntos con botones.',
  '✓ Ок': '✓ Ok',
  '✕ Проблема': '✕ Problema',
  '✓ Чек-лист пройден: {0}/{1} — ось и позиция в порядке.': '✓ Lista superada: {0}/{1} — eje y posición correctos.',
  'Оценено {0}/{1} — отметь все {2} пунктов (Ок/Проблема).': 'Evaluado {0}/{1} — marca los {2} puntos (Ok/Problema).',
  Левая: 'Izquierda',
  Правая: 'Derecha',
  Муж: 'Hombre',
  Жен: 'Mujer',
  '3D-анатомия руки': 'Anatomía 3D del brazo',
  'АРМРЕСТЛИНГ · 3D-АНАТОМИЯ': 'PULSO · ANATOMÍA 3D',
  'Детальная локальная 3D-модель: отдельные мышцы выбранной стороны руки и плечевого пояса; техника подсвечивает конкретные мышцы. Модель статична — справочная анатомия, не диагноз.':
    'Modelo 3D local detallado: músculos individuales del lado elegido del brazo y del cinturón escapular; la técnica resalta músculos concretos. Modelo estático — anatomía de referencia, no diagnóstico.',
  'Локальная 3D-модель: выбранная сторона руки и плечевой пояс; техника подсвечивает группы мышц. Модель статична — справочная анатомия, не диагноз.':
    'Modelo 3D local: el lado elegido del brazo y el cinturón escapular; la técnica resalta grupos musculares. Modelo estático — anatomía de referencia, no diagnóstico.',
  'Режим 3D-модели': 'Modo del modelo 3D',
  Группы: 'Grupos',
  'Мышцы (детально)': 'Músculos (detallado)',
  Техника: 'Técnica',
  Сторона: 'Lado',
  'Пол модели': 'Sexo del modelo',
  '3D-МЫШЦЫ НЕДОСТУПНЫ': 'MÚSCULOS 3D NO DISPONIBLES',
  '3D-АНАТОМИЯ НЕДОСТУПНА': 'ANATOMÍA 3D NO DISPONIBLE',
  'Подсвеченные мышцы': 'Músculos resaltados',
  'Детальный мышечный набор — одна анатомическая модель (мужская); переключатель пола относится к режиму «Группы».':
    'El conjunto muscular detallado es un solo modelo anatómico (masculino); el selector de sexo aplica al modo «Grupos».',
  'Подсвеченные группы': 'Grupos resaltados',
  'Не сопоставлены с 3D-группами': 'No mapeados a grupos 3D',
  'Вне руки (торс)': 'Fuera del brazo (torso)',
  'Клик по мышце в 3D — здесь появится подпись мышцы.':
    'Haz clic en un músculo en 3D — aquí aparecerá la etiqueta del músculo.',
  'Клик по мышце в 3D — здесь появится подпись группы.':
    'Haz clic en un músculo en 3D — aquí aparecerá la etiqueta del grupo.',
  'Cup — старт (кисть открывается на ReadyGo)': 'Cup — inicio (la muñeca se abre en el ReadyGo)',
  'лучезапястный (flexion)': 'muñeca (flexión)',
  'сгибание лучезапястного сустава (сгибатели кисти)': 'flexión de la articulación de la muñeca (flexores de muñeca)',
  'Потеря флексии кисти на старте → leverage -30% (GoldenGrip chain). Wrist уходит в extension, рука открывается — соперник накрывает.':
    'Pérdida de flexión de muñeca en el inicio → leverage -30 % (cadena GoldenGrip). La muñeca se va a extensión, el brazo se abre — el rival cubre.',
  'Ремень через фалангу, локоть ≤120°, кисть к мизинцу (РН). Статика 10с + динамика 6-10.':
    'Correa sobre la falange, codo ≤120°, muñeca hacia el meñique (dirección de trabajo). Estática 10 s + dinámica 6-10.',
  'Кузнецов I/II РУ/РН': 'Kuznetsov I/II direcciones de trabajo',
  'Cup — удержание под тягой (mid)': 'Cup — sostén bajo tirón (mid)',
  'лучезапястный (flexion под нагрузкой)': 'muñeca (flexión bajo carga)',
  'лучезапястный сустав + пальцы (подъём кисти)': 'articulación de la muñeca + dedos (subida de muñeca)',
  'Удержание cup под внешней тягой соперника — изометрический провал в середине. Слабый rising + thumb → кисть разворачивают.':
    'Sostener el cup frente al tirón externo del rival — fallo isométrico en el medio. Rising + thumb débiles → giran la muñeca.',
  'Удержание 10-15с в РУ + тяга ремнём к себе. Не тянуть локтем.':
    'Sostén 10-15 s en la dirección de trabajo + tirón con correa hacia ti. No tirar con el codo.',
  'Rising — высота костяшек падает': 'Rising — cae la altura de los nudillos',
  'кисть (radial deviation + пальцы)': 'mano (desviación radial + dedos)',
  'разгибатели пальцев (лучевое отклонение кисти)': 'extensores de los dedos (desviación radial de la muñeca)',
  'Высота костяшек (knuckle height) определяет leverage toproll. Падение высоты → соперник уходит выше руки.':
    'La altura de los nudillos (knuckle height) determina el leverage del toproll. Cae la altura → el rival sube por encima del brazo.',
  'Вертикальная ручка, подъём за счёт пальцев (Devon Larratt), без читинга плечом.':
    'Mango vertical, subida con los dedos (Devon Larratt), sin hacer trampa con el hombro.',
  'Пронация — вход в toproll не открывается': 'Pronación — la entrada al toproll no se abre',
  'предплечье (pronator teres)': 'antebrazo (pronator teres)',
  'пронация (предплечье 0–30° от нейтрали)': 'pronación (antebrazo 0–30° desde neutro)',
  'Вход в toproll — вращение кисти внутрь через pronator teres. Слабая пронация → рука супинируется назад, теряется накрывание пальцев.':
    'La entrada al toproll es rotación interna de la muñeca vía pronator teres. Pronación débil → el brazo se supina hacia atrás, se pierde la cobertura de los dedos.',
  'Локоть 90° у корпуса, вращение к мизинцу (РН), 5×5 heavy.':
    'Codo 90° junto al torso, rotación hacia el meñique (dirección de trabajo), 5×5 heavy.',
  'Пронация — lock не держит под нагрузкой': 'Pronación — el lock no aguanta bajo carga',
  'предплечье (pronation lock)': 'antebrazo (pronation lock)',
  'пронация (фиксация, предплечье 140°+)': 'pronación (fijación, antebrazo 140°+)',
  'Lock — удержание pron под нагрузкой соперника (12.47% асимметрии элиты — Bezkorovainyi). Слабый endurance → срыв наружу.':
    'Lock — mantener pron bajo la carga del rival (12.47 % de asimetría élite — Bezkorovainyi). Resistencia débil → escape hacia fuera.',
  'High-torque ремень + удержание 10с в lock. Пульсы для tendon.':
    'Correa high-torque + sostén 10 s en el lock. Pulsos para el tendon.',
  'Супинация + cup — хук-старт (вход в крюк)': 'Supinación + cup — inicio de gancho (entrada al gancho)',
  'предплечье (supination 60-90°)': 'antebrazo (supinación 60-90°)',
  'супинация + сгибание кисти (супинатор + бицепс)': 'supinación + flexión de muñeca (supinador + bíceps)',
  'Хук — супинация + cup одновременно (hook cup). Слабый supinator → хук разворачивают в toproll соперника.':
    'Gancho — supinación + cup a la vez (hook cup). Supinador débil → el gancho se convierte en el toproll del rival.',
  'Тяга локтя к бедру + супинация (drag to hip). Фиксация кисти ремнём.':
    'Tirón del codo hacia el muslo + supinación (drag to hip). Fijación de la muñeca con correa.',
  'Супинация — drag середина (тяга хуком)': 'Supinación — drag medio (tirón de gancho)',
  'локоть (flexion 90° + supination)': 'codo (flexión 90° + supinación)',
  'локоть: сгибание 90° + супинация (удержание)': 'codo: flexión 90° + supinación (sostén)',
  'Середина хука — тяга на себя с супинацией (back pressure + brachialis). Слабая тяга → не затягивает соперника.':
    'Medio del gancho — tirón hacia ti con supinación (back pressure + brachialis). Tirón débil → no arrastra al rival.',
  'Супинация + тяга к бедру (Strap Grip). Молот через ремень — фиксация кисти (Кузнецов).':
    'Supinación + tirón al muslo (Strap Grip). Martillo con correa — fijación de la muñeca (Kuznetsov).',
  'Kuznetsov фиксация кисти': 'Kuznetsov fijación de muñeca',
  'Бок — середина стола (плечо 30°)': 'Lateral — medio de la mesa (hombro 30°)',
  'плечо (adduction 30°)': 'hombro (adducción 30°)',
  'плечо: приведение + внутренняя ротация': 'hombro: adducción + rotación interna',
  'Середина стола — боковое давление через pec major + передняя дельта + трицепс. Слабый side → застревание в центре.':
    'Medio de la mesa — presión lateral vía pec major + deltoides anterior + tríceps. Side débil → atasco en el centro.',
  'Локоть на подушке высота стола, давление перпендикулярно. Медленно! RIR≥2, прогрессия ≤10%/нед.':
    'Codo en la almohadilla a la altura de la mesa, presión perpendicular. ¡Despacio! RIR≥2, progresión ≤10 %/sem.',
  'Бок — дожимание к подушке (humerus риск)': 'Lateral — pin a la almohadilla (riesgo de húmero)',
  'плечо/локоть (pin)': 'hombro/codo (pin)',
  'плечо: внутренняя ротация + локоть 90°': 'hombro: rotación interna + codo 90°',
  'Финиш — максимальный torque + изгиб humerus (spiral fracture 90% травм, radial nerve 22% — PMC 10315927). Ранний side без кисти → перелом.':
    'Final — torque máximo + flexión del húmero (fractura espiral 90 % de las lesiones, nervio radial 22 % — PMC 10315927). Side temprano sin muñeca → fractura.',
  'Ремень на столе, вектор как в борьбе, не на блоке. Изометрия 10с макс.':
    'Correa en la mesa, vector como en el combate, no en polea. Isometría 10 s máx.',
  'Back pressure — старт (тяга на себя, ReadyGo)': 'Back pressure — inicio (tirón hacia ti, ReadyGo)',
  'локоть/спина (lat drag)': 'codo/espalda (lat drag)',
  'широчайшие + задняя дельта (тяга к себе)': 'dorsales + deltoides posterior (tirón hacia ti)',
  'Старт — тяга руки на себя (lat drag) чтобы сжать соперника. Слабая — не можешь навязать hook/toproll.':
    'Inicio — tirón del brazo hacia ti (lat drag) para comprimir al rival. Débil → no puedes imponer hook/toproll.',
  'Ремень вокруг запястья, тяга к себе как toproll старт. Локоть прижат.':
    'Correa alrededor de la muñeca, tirón hacia ti como inicio de toproll. Codo pegado.',
  'Back pressure — середина (drag + control)': 'Back pressure — medio (drag + control)',
  'плечо/локоть (drag)': 'hombro/codo (drag)',
  'широчайшие + брахиалис (тяга в середине)': 'dorsales + braquial (tirón en el medio)',
  'Середина — удержание центра + drag под нагрузкой. Слабый → соперник утягивает.':
    'Medio — mantener el centro + drag bajo carga. Débil → el rival te arrastra.',
  'Рука к карману/бедру, локоть прижат, корпус квадрат (антиротация).':
    'Brazo al bolsillo/muslo, codo pegado, torso cuadrado (antirrotación).',
  'Containment — пальцы/большой (пинч, thumb)': 'Containment — dedos/pulgar (pinch, thumb)',
  'пальцы (pinch) + большой': 'dedos (pinch) + pulgar',
  'пальцы + большой палец (щипковый хват)': 'dedos + pulgar (agarre de pinza)',
  'Пальцы открываются → теряется hand control. Thumb containment ключ для high hand vs low hand (Levan vs Denis). Support-провал (RT<60) — та же точка: не хватает удержания.':
    'Los dedos se abren → se pierde el hand control. Thumb containment es clave para high hand vs low hand (Levan vs Denis). Fallo de support (RT<60) — el mismo punto: falta sostén.',
  'Резина вокруг пальцев — не распахивать. Pinch удержание 10-20с. Support: RT/Axle DOH без лямок.':
    'Goma alrededor de los dedos — no dejarlos abrir. Pinch sostén 10-20 s. Support: RT/Axle DOH sin correas.',
  'Старт: хват и положение корпуса': 'Inicio: agarre y posición del cuerpo',
  'До команды: корпус за рукой, локоть под столом, кисть не провалена.':
    'Antes de la señal: cuerpo detrás del brazo, codo bajo la mesa, muñeca sin caer.',
  'Плечо над кистью': 'Hombro sobre la muñeca',
  'Локоть под столом': 'Codo bajo la mesa',
  'Вдох до команды': 'Inhalar antes de la señal',
  'Тяни корпусом, не кистью': 'Tira con el cuerpo, no con la muñeca',
  'Кисть разогнута на старте': 'Muñeca extendida en el inicio',
  'Локоть уходит назад': 'El codo se va hacia atrás',
  'Старт рывком без зацепа': 'Inicio a sacudida sin agarre',
  'Постановка хвата (ладонь/пальцы)': 'Colocación del agarre (palma/dedos)',
  'Набрать глубину хвата до нагрузки; большой палец закрыт.':
    'Tomar profundidad de agarre antes de la carga; pulgar cerrado.',
  'Глубокий зацеп': 'Gancho profundo',
  'Большой закрыт': 'Pulgar cerrado',
  'Запястье нейтрально': 'Muñeca neutra',
  'Давление ладонью в ладонь': 'Presión de palma a palma',
  'Хват за кончики': 'Agarre por las puntas',
  'Большой открыт': 'Pulgar abierto',
  'Кисть сложена в сторону': 'Muñeca doblada hacia un lado',
  'Posting (упор в стол)': 'Posting (apoyo en la mesa)',
  'Держать posting-линию: кисть выше плеча, давление в стол, не в соперника.':
    'Mantener la línea de posting: muñeca por encima del hombro, presión contra la mesa, no contra el rival.',
  'Кисть выше': 'Muñeca más alta',
  'Дави в стол': 'Presiona contra la mesa',
  'Локоть внутрь': 'Codo hacia dentro',
  'Дыши ровно': 'Respira uniforme',
  'Терять posting под нагрузкой': 'Perder posting bajo carga',
  'Локоть наружу': 'Codo hacia fuera',
  'Задержка дыхания': 'Aguantar la respiración',
  'Вход в hook': 'Entrada al hook',
  'Вход супинацией + сгибание кисти, локоть остаётся близко.':
    'Entrada con supinación + flexión de muñeca, el codo se queda cerca.',
  'Супинируй первым': 'Supina primero',
  'Кисть к себе': 'Muñeca hacia ti',
  'Локоть близко': 'Codo cerca',
  'Корпус за рукой': 'Cuerpo detrás del brazo',
  'Вход пронацией': 'Entrada con pronación',
  'Локоть уходит': 'El codo se va',
  'Тянут рукой без корпуса': 'Tiran con el brazo sin el cuerpo',
  'Toproll: подъём и разворот': 'Toproll: subida y giro',
  'Поднимать risers и разворачивать кисть, не теряя зацеп.': 'Subir los risers y girar la muñeca sin perder el agarre.',
  'Поднимай risers': 'Sube los risers',
  'Разворот кисти': 'Giro de muñeca',
  'Локоть на месте': 'Codo en su sitio',
  'Тяни к себе-вниз': 'Tira hacia ti-abajo',
  'Разворот без подъёма': 'Giro sin subida',
  'Зацеп уходит': 'El agarre se escapa',
  'Локоть отрывается': 'El codo se despega',
  'Press: боковое давление': 'Press: presión lateral',
  'Давить перпендикулярно, локоть на подушке, без рывка (humerus-risk).':
    'Presionar perpendicular, codo en la almohadilla, sin sacudida (humerus-risk).',
  'Дави вбок': 'Presiona hacia el lado',
  'Локоть на подушке': 'Codo en la almohadilla',
  'Плавный налив': 'Vertido suave',
  'Рывок в начале': 'Sacudida en el inicio',
  'Локоть в воздухе': 'Codo en el aire',
  'Вес выше готовности': 'Peso por encima de la preparación',
  "King's move: защита плечом": "King's move: defensa con hombro",
  'Уходить в закрытую позицию, не разгибая плечо под нагрузкой.':
    'Ir a una posición cerrada sin extender el hombro bajo carga.',
  'Плечо вперёд': 'Hombro adelante',
  'Локоть под корпусом': 'Codo bajo el cuerpo',
  'Не разгибай руку': 'No extiendas el brazo',
  'Терпи позицию': 'Aguanta la posición',
  'Разгиб плеча': 'Extensión de hombro',
  'Потеря локтя': 'Pérdida del codo',
  'Переход в боль': 'Paso al dolor',
  'Защита: возврат кисти': 'Defensa: recuperar la muñeca',
  'Тянуть обратно корпусом и спиной, а не сгибателями кисти.':
    'Tirar hacia atrás con el cuerpo y la espalda, no con los flexores de muñeca.',
  'Корпус назад': 'Cuerpo hacia atrás',
  'Кисть в нейтраль': 'Muñeca a neutro',
  'Не отпускай зацеп': 'No sueltes el agarre',
  'Тянут только кистью': 'Tiran solo con la muñeca',
  'Кисть разгибается': 'La muñeca se extiende',
  'Потеря корпуса': 'Pérdida del cuerpo',
  'Ось цела': 'Eje intacto',
  'кисть–локоть–плечо на одной линии': 'muñeca–codo–hombro en una línea',
  'Запястье впереди': 'Muñeca delante',
  'не позади плеча': 'no detrás del hombro',
  'Плечо не внутрь': 'Hombro no hacia dentro',
  'не ушло внутрь/назад (защита ≠ завал)': 'no se fue hacia dentro/atrás (defensa ≠ hundimiento)',
  'Локоть стоит': 'El codo aguanta',
  'не едет по подушке': 'no se corre por la almohadilla',
  'Разминка сделана': 'Calentamiento hecho',
  'кровь в локте/кисти, лёгкие подходы': 'sangre en codo/muñeca, series ligeras',
  Кисть: 'Mano',
  Ротация: 'Rotación',
  Давление: 'Presión',
  'Крюк (hook)': 'Gancho (hook)',
  'Верх (toproll)': 'Volteo (toproll)',
  'Пресс (press)': 'Presión (press)',
  'внутренний рычаг': 'palanca interna',
  'наружный рычаг': 'palanca externa',
  'боковое давление': 'presión lateral',
  'тяга на себя': 'tirón hacia ti',
  'зацеп/кисть': 'agarre/muñeca',
  'Cupping · сгибание кисти': 'Cupping · flexión de muñeca',
  'Сгибание кисти к себе («чашка») держит соперника ниже и не даёт раскрыть кисть под тягой.':
    'La flexión de muñeca hacia ti («taza») mantiene al rival más abajo y no deja abrir la muñeca bajo el tirón.',
  'Ремень через фалангу, локоть ≤120°, кисть к мизинцу (РН): статика 10 с + динамика 6–10 (ARM_BIOMECH.cup_start)':
    'Correa sobre la falange, codo ≤120°, muñeca hacia el meñique (dirección de trabajo): estática 10 s + dinámica 6–10 (ARM_BIOMECH.cup_start)',
  'Супинируй первым, кисть к себе, локоть близко (дрилл hook_entry)':
    'Supina primero, muñeca hacia ti, codo cerca (drill hook_entry)',
  'Кисть разогнута на старте — рука открывается': 'Muñeca extendida en el inicio — el brazo se abre',
  'Хват за кончики и большой открыт': 'Agarre por las puntas y pulgar abierto',
  'Кисть складывается в сторону под нагрузкой': 'La muñeca se dobla hacia un lado bajo carga',
  'Pronation · пронация': 'Pronation · pronación',
  'Вращение кисти внутрь (к мизинцу) открывает кисть соперника и выводит руку в верх (toproll).':
    'La rotación interna de la muñeca (hacia el meñique) abre la mano del rival y lleva el brazo arriba (toproll).',
  'Локоть 90° у корпуса, вращение к мизинцу (РН), 5×5 heavy (ARM_BIOMECH.pron_open)':
    'Codo 90° junto al torso, rotación hacia el meñique (dirección de trabajo), 5×5 heavy (ARM_BIOMECH.pron_open)',
  'Поднимай risers, разворот кисти, локоть на месте (дрилл toproll)':
    'Sube los risers, giro de muñeca, codo en su sitio (drill toproll)',
  'Разворот без подъёма risers': 'Giro sin subida de risers',
  'Зацеп уходит — кисть раскрывается': 'El agarre se escapa — la muñeca se abre',
  'Локоть отрывается от корпуса': 'El codo se despega del torso',
  'Supination · супинация': 'Supination · supinación',
  'Вращение кисти наружу (к большому пальцу) — вход в крюк и удержание внутреннего рычага.':
    'Rotación externa de la muñeca (hacia el pulgar) — entrada al gancho y sostén de la palanca interna.',
  'предплечье (supination)': 'antebrazo (supinación)',
  'Тяга локтя к бедру + супинация (drag to hip) (ARM_BIOMECH.sup_cup)':
    'Tirón del codo al muslo + supinación (drag to hip) (ARM_BIOMECH.sup_cup)',
  'Супинируй первым, кисть к себе, локоть близко, корпус за рукой (дрилл hook_entry)':
    'Supina primero, muñeca hacia ti, codo cerca, cuerpo detrás del brazo (drill hook_entry)',
  'Вход пронацией вместо супинации': 'Entrada con pronación en lugar de supinación',
  'Локоть уходит — тяга разваливается': 'El codo se va — el tirón se desarma',
  'Rising · высота костяшек': 'Rising · altura de nudillos',
  'Подъём кисти и костяшек (лучевое отведение + разгибатели пальцев) решает, кто окажется выше руки.':
    'La subida de muñeca y nudillos (desviación radial + extensores de dedos) decide quién queda por encima del brazo.',
  'Вертикальная ручка, подъём за счёт пальцев (Devon Larratt), без читинга плечом (ARM_BIOMECH.rising_top)':
    'Mango vertical, subida con los dedos (Devon Larratt), sin trampa de hombro (ARM_BIOMECH.rising_top)',
  'Резина вокруг пальцев — не распахивать (ARM_BIOMECH.contain_fingers)':
    'Goma alrededor de los dedos — no abrir (ARM_BIOMECH.contain_fingers)',
  'Высота костяшек падает — соперник уходит выше руки':
    'Cae la altura de los nudillos — el rival sube por encima del brazo',
  'Зацеп уходит под нагрузкой': 'El agarre se escapa bajo carga',
  'Wrist extension · разгибание кисти': 'Wrist extension · extensión de muñeca',
  'Тыльное разгибание возвращает кисть в нейтраль при защите и балансирует сгибатели; под нагрузкой разгибание «открывает» кисть.':
    'La extensión dorsal devuelve la muñeca a neutro en defensa y equilibra los flexores; bajo carga la extensión «abre» la muñeca.',
  'лучезапястный (extension)': 'muñeca (extensión)',
  'Ладони вниз, разгибание к себе; high-rep на жжение (каталог ARM: wrist_ext_bb)':
    'Palmas abajo, extensión hacia ti; high-rep al ardor (catálogo ARM: wrist_ext_bb)',
  'Держи баланс сгибатели/разгибатели ≤1.5× (arm-injury-guard.checkWristBalance)':
    'Mantén el balance flexores/extensores ≤1.5× (arm-injury-guard.checkWristBalance)',
  'Кисть разогнута назад под нагрузкой — отдаёшь запястье (arm-humerus-axis)':
    'Muñeca extendida hacia atrás bajo carga — entregas la muñeca (arm-humerus-axis)',
  'Перекос flex/ext >1.5× — только сгибатели, без разгибателей':
    'Desequilibrio flex/ext >1.5× — solo flexores, sin extensores',
  'Side pressure · боковое давление': 'Side pressure · presión lateral',
  'Давление вбок (приведение + внутренняя ротация плеча) дожимает к подушке; требует контроля кисти и уважения к плечевой кости.':
    'La presión hacia el lado (adducción + rotación interna del hombro) empuja hasta la almohadilla; exige control de muñeca y respeto al húmero.',
  'плечо (adduction + internal rotation)': 'hombro (adducción + rotación interna)',
  'Локоть на подушке, давление перпендикулярно, плавный налив, RIR ≥ 2 (дрилл press + ARM_BIOMECH)':
    'Codo en la almohadilla, presión perpendicular, vertido suave, RIR ≥ 2 (drill press + ARM_BIOMECH)',
  'Прогрессия ≤10%/нед, первые 4 недели side ≤6 сетов/нед (arm-injury-guard.checkHumerusGuard)':
    'Progresión ≤10 %/sem, primeras 4 semanas side ≤6 series/sem (arm-injury-guard.checkHumerusGuard)',
  'Рывок в начале и локоть в воздухе': 'Sacudida en el inicio y codo en el aire',
  'Вес выше готовности / ранний side без контроля кисти (humerus risk)':
    'Peso por encima de la preparación / side temprano sin control de muñeca (humerus risk)',
  'Дожим на максимуме в защите при разбитой оси (humerus-danger)':
    'Empuje final al máximo en defensa con eje roto (humerus-danger)',
  'Back pressure · тяга на себя': 'Back pressure · tirón hacia ti',
  'Тяга корпусом и широчайшими на себя (lat drag) сжимает соперника и даёт пространство для hook или toproll.':
    'El tirón con cuerpo y dorsales (lat drag) comprime al rival y da espacio para hook o toproll.',
  'Ремень вокруг запястья, тяга к себе как старт, локоть прижат (ARM_BIOMECH.back_start)':
    'Correa alrededor de la muñeca, tirón hacia ti como inicio, codo pegado (ARM_BIOMECH.back_start)',
  'Рука к карману/бедру, локоть прижат, корпус квадратом (антиротация) (ARM_BIOMECH.back_drag)':
    'Brazo al bolsillo/muslo, codo pegado, torso cuadrado (antirrotación) (ARM_BIOMECH.back_drag)',
  'Тянут только кистью вместо корпуса': 'Tiran solo con la muñeca en lugar del cuerpo',
  'Кисть разгибается — зацеп теряется': 'La muñeca se extiende — se pierde el agarre',
  'Потеря корпуса и скрут в сторону атаки': 'Pérdida del cuerpo y torsión hacia el ataque',
  'Containment · пальцы и большой': 'Containment · dedos y pulgar',
  'Закрытый зацеп пальцами и большим не даёт кисти раскрыться и удерживает high hand.':
    'El agarre cerrado con dedos y pulgar no deja abrir la muñeca y sostiene el high hand.',
  'Резина вокруг пальцев — не распахивать; pinch-удержание 10–20 с; support DOH без лямок (ARM_BIOMECH.contain_fingers)':
    'Goma alrededor de los dedos — no abrir; pinch sostén 10–20 s; support DOH sin correas (ARM_BIOMECH.contain_fingers)',
  'Глубокий зацеп, большой закрыт, запястье нейтрально (дрилл grip_set)':
    'Agarre profundo, pulgar cerrado, muñeca neutra (drill grip_set)',
  'Большой открыт — теряется hand control': 'Pulgar abierto — se pierde el hand control',
  'Пальцы раскрываются под тягой': 'Los dedos se abren bajo el tirón',
  'Внутренний рычаг · супинация + cup': 'Palanca interna · supinación + cup',
  'Затягивает соперника в плотный зацеп: супинация + сгибание кисти (cup), локоть идёт к бедру, тяга корпусом. Играет на терпении и плотном контроле кисти.':
    'Arrastra al rival a un agarre cerrado: supinación + flexión de muñeca (cup), codo hacia el muslo, tirón con el cuerpo. Juega con la paciencia y el control firme de la muñeca.',
  'Когда нужен плотный контроль и борьба «на себя»; не форсировать до постановки кисти и закрытого большого.':
    'Cuando se necesita control firme y lucha «hacia ti»; no forzar antes de colocar la muñeca y cerrar el pulgar.',
  'Наружный рычаг · пронация + rising': 'Palanca externa · pronación + rising',
  'Разворачивает кисть наружу и поднимает костяшки (rising): соперник теряет зацеп. Требует пронации, высоты кисти и контроля пальцев.':
    'Gira la muñeca hacia fuera y sube los nudillos (rising): el rival pierde el agarre. Exige pronación, altura de muñeca y control de dedos.',
  'Против hook-игроков, когда пронация и высота костяшек позволяют развернуть кисть и удержать зацеп.':
    'Contra jugadores de hook, cuando la pronación y la altura de nudillos permiten girar la muñeca y mantener el agarre.',
  'Боковое давление · плечо + кисть': 'Presión lateral · hombro + muñeca',
  'Давит вбок через приведение и внутреннюю ротацию плеча, локоть на подушке. Самый требовательный к оси кисть–локоть–плечо и контролю кисти.':
    'Presiona hacia el lado mediante adducción y rotación interna del hombro, codo en la almohadilla. La más exigente para el eje muñeca–codo–hombro y el control de muñeca.',
  'Когда есть контроль кисти и позиция на подушке; без раннего side «на голом плече» и рывка в начале.':
    'Cuando hay control de muñeca y posición en la almohadilla; sin side temprano «sobre hombro desnudo» ni sacudida en el inicio.',
  'Ось кисть–локоть–плечо': 'Eje muñeca–codo–hombro',
  'Разрыв линии кисть–локоть–плечо и запястье позади плеча — маркер риска перелома плечевой кости (81,1% разобранных переломов; Öğümsöğütlü & Özcan 2026, PMID 42204597).':
    'Romper la línea muñeca–codo–hombro y la muñeca detrás del hombro son marcadores de riesgo de fractura humeral (81,1 % de las fracturas analizadas; Öğümsöğütlü & Özcan 2026, PMID 42204597).',
  'Кисть впереди плеча, локоть-якорь, плечо в линии.': 'Muñeca delante del hombro, codo ancla, hombro en línea.',
  'Posting · упор в стол': 'Posting · apoyo en la mesa',
  'Кисть выше плеча, давление в стол, локоть внутрь — позиция, из которой сопернику труднее поднять твою руку.':
    'Muñeca por encima del hombro, presión contra la mesa, codo hacia dentro — una posición desde la que al rival le cuesta más levantar tu brazo.',
  'Кисть выше, дави в стол, локоть внутрь, дыши ровно.':
    'Muñeca más alta, presiona contra la mesa, codo hacia dentro, respira uniforme.',
  'Высота костяшек (knuckle height)': 'Altura de nudillos (knuckle height)',
  'Кто выше костяшками — тот выше руки: rising и закрытый зацеп решают, кому достанется позиция.':
    'Quien está más alto de nudillos está más alto de brazo: rising y agarre cerrado deciden quién se lleva la posición.',
  'Поднимай risers, разворот кисти, локоть на месте.': 'Sube los risers, giro de muñeca, codo en su sitio.',
  'Угол локтя': 'Ángulo del codo',
  'Рабочие ориентиры локтя в точках движка — 90–120° (см. диапазоны у слабых точек); острый угол <90° под нагрузкой — стоп-сигнал humerus-danger.':
    'Las referencias de trabajo del codo en los puntos del motor son 90–120° (ver rangos en los puntos débiles); un ángulo agudo <90° bajo carga es señal de stop humerus-danger.',
  'Не сгибай локоть <90° под нагрузкой; держи локоть-якорь.':
    'No dobles el codo <90° bajo carga; mantén el codo ancla.',
  'Корпус как якорь': 'Cuerpo como ancla',
  'Тяга корпусом и широчайшими (back pressure) включает ноги и кор; ротация корпуса в сторону атаки — фактор риска перелома (p<0,001).':
    'El tirón con cuerpo y dorsales (back pressure) activa piernas y core; la rotación del torso hacia el ataque es factor de riesgo de fractura (p<0,001).',
  'Тяни корпусом, не кистью; корпус квадратом.': 'Tira con el cuerpo, no con la muñeca; torso cuadrado.',
  'Локоть на подушке (press/side)': 'Codo en la almohadilla (press/side)',
  'Боковое давление идёт перпендикулярно через плечо, локоть на подушке; вес выше готовности и рывок в начале — типичные ошибки.':
    'La presión lateral va perpendicular a través del hombro, codo en la almohadilla; peso por encima de la preparación y sacudida en el inicio son errores típicos.',
  'Плавный налив, RIR ≥ 2, прогрессия ≤10%/нед.': 'Vertido suave, RIR ≥ 2, progresión ≤10 %/sem.',
  'Перелом плечевой кости: факторы риска': 'Fractura de húmero: factores de riesgo',
  'Видеоанализ 74 переломов диафиза плеча (Öğümsöğütlü & Özcan 2026, PMID 42204597): ротация корпуса в сторону атаки (p<0,001), разрыв оси кисть–локоть–плечо / запястье позади плеча (81,1%) и 62,2% — в защитной позиции.':
    'Análisis de vídeo de 74 fracturas de diáfisis humeral (Öğümsöğütlü & Özcan 2026, PMID 42204597): rotación del torso hacia el ataque (p<0,001), rotura del eje muñeca–codo–hombro / muñeca detrás del hombro (81,1 %) y 62,2 % en posición defensiva.',
  'Держи ось, не скручивай корпус в сторону атаки, не герой в защите на максимуме.':
    'Mantén el eje, no gires el torso hacia el ataque, no hagas el héroe en defensa al máximo.',
  'Защита + максимальное боковое': 'Defensa + lateral máximo',
  'Дожим на максимуме в проигрыше, острый локоть (<90°), усталость и разбитая ось — стоп-сигналы humerus-danger; в защитной позиции переломы случаются чаще (62,2%).':
    'Empuje final al máximo en desventaja, codo agudo (<90°), fatiga y eje roto — señales de stop humerus-danger; en posición defensiva las fracturas son más frecuentes (62,2 %).',
  'Уходи в ремень/изометрию, сдай позицию, не держи на кости.':
    'Pasa a la correa/isometría, cede la posición, no aguantes sobre el hueso.',
  'Новичкам — без раннего hook': 'Principiantes — sin hook temprano',
  'checkWristBalance: новичкам sup >6 сетов в первые 3 недели — риск связки локтя (UCL); hook на старте не форсировать.':
    'checkWristBalance: para principiantes sup >6 series en las primeras 3 semanas — riesgo de ligamento del codo (UCL); no forzar el hook en el inicio.',
  'Первые недели — toproll-база и постановка кисти, hook дозированно.':
    'Primeras semanas — base de toproll y colocación de muñeca, hook dosificado.',
  'Боковое давление: объём и прогрессия': 'Presión lateral: volumen y progresión',
  'Первые 4 недели side ≤6 сетов/нед, cap 9; прогрессия ≤10%/нед; RIR ≥ 2 на side (arm-injury-guard.checkHumerusGuard).':
    'Primeras 4 semanas side ≤6 series/sem, cap 9; progresión ≤10 %/sem; RIR ≥ 2 en side (arm-injury-guard.checkHumerusGuard).',
  'Медленно, с контролем кисти; сторона — не «на голом плече».':
    'Despacio, con control de muñeca; el lado — no «sobre hombro desnudo».',
  'Баланс кисти и предплечья': 'Equilibrio de muñeca y antebrazo',
  'Pron/sup и flex/ext — не более 1.5× перекоса, ulnar/radial — не более 2× (checkWristBalance).':
    'Pron/sup y flex/ext — no más de 1.5× de desequilibrio, ulnar/radial — no más de 2× (checkWristBalance).',
  'Добавляй антагонист, а не только рабочий вектор.': 'Añade el antagonista, no solo el vector de trabajo.',
  'Разминка и холод': 'Calentamiento y frío',
  'Холод и отсутствие разминки — практика/наблюдения клуба (не РКИ): разминка кисти, локтя и плеча 10–15 минут.':
    'El frío y la falta de calentamiento — práctica/observaciones del club (no ECA): calentamiento de muñeca, codo y hombro 10–15 minutos.',
  'Разомни кисть, локоть и плечо до тяжёлой работы; в холодном зале — длиннее.':
    'Calienta muñeca, codo y hombro antes del trabajo pesado; en gimnasio frío — más largo.',
  'Боль — стоп': 'Dolor — stop',
  'Острая или стреляющая боль, боль в суставе/связке — не тренировочная задача; это не диагноз, при сохранении боли обратитесь к врачу.':
    'Dolor agudo o punzante, dolor en articulación/ligamento — no es una tarea de entrenamiento; esto no es un diagnóstico, si el dolor persiste acude al médico.',
  'Остановись, не «терпи» через боль.': 'Detente, no «aguantes» a través del dolor.',
  'arm-grip-rpe.engine.ts (triageGripPain); общий safety-принцип':
    'arm-grip-rpe.engine.ts (triageGripPain); principio general de seguridad',
  'Учебная биомеханическая модель и практика стола — не медицинский диагноз и не лечение. При боли или травме остановитесь и обратитесь к врачу.':
    'Modelo biomecánico educativo y práctica de mesa — no es diagnóstico médico ni tratamiento. Si sientes dolor o te lesionas, detente y acude al médico.',
  'Сгибатели кисти (cup)': 'Flexores de muñeca (cup)',
  'Разгибатели кисти': 'Extensores de muñeca',
  Пронаторы: 'Pronadores',
  Супинаторы: 'Supinadores',
  'Разгибатели пальцев (rising)': 'Extensores de dedos (rising)',
  'Локтевые девиаторы': 'Desviadores cubitales',
  'Лучевые девиаторы': 'Desviadores radiales',
  Брахиалис: 'Braquial',
  'Бицепс / сгибатели локтя': 'Bíceps / flexores del codo',
  'Бицепс (короткая)': 'Bíceps (corto)',
  Брахиорадиалис: 'Brachioradialis',
  'Тяга на себя (back pressure)': 'Tirón hacia ti (back pressure)',
  'Боковое давление': 'Presión lateral',
  'Хват — поддержка': 'Agarre de sostén',
  'Хват — щипок': 'Agarre de pinza',
  'Хват — дробление': 'Agarre de trituración',
  'Большой палец': 'Pulgar',
  'Стабилизаторы плеча': 'Estabilizadores del hombro',
  'Кор / якорь': 'Core / ancla',
  'Сгибание кисти через ремень (пояс)': 'Flexión de muñeca con correa (cinturón)',
  'Cup к мизинцу (РН)': 'Cup hacia el meñique (dirección de trabajo)',
  'Сгибание кисти со штангой': 'Flexión de muñeca con barra',
  'Ролик для запястья': 'Rodillo de muñeca',
  'Сгибание кисти за спиной': 'Flexión de muñeca tras la espalda',
  'Cup к большому (РН)': 'Cup hacia el pulgar (dirección de trabajo)',
  'Finger containment (резина)': 'Finger containment (goma)',
  'Щипок блинов (удержание)': 'Pinza de discos (sostén)',
  'Radial heavy (гантель)': 'Radial heavy (mancuerna)',
  'Ulnar heavy (гантель)': 'Ulnar heavy (mancuerna)',
  'Пронация на блоке (90)': 'Pronación en polea (90°)',
  'Пронация кувалдой': 'Pronación con mazo',
  'Пронация ремнем на столе': 'Pronación con correa en la mesa',
  'Пронация high-torque ремнём': 'Pronación high-torque con correa',
  'Levertop — удержание': 'Levertop — sostén',
  'Супинация на блоке (drag к бедру)': 'Supinación en polea (drag al muslo)',
  'Супинация молотком': 'Supinación con martillo',
  'Молот с толстым грифом': 'Martillo con barra gruesa',
  'Супинация high-torque ремнём': 'Supinación high-torque con correa',
  'Hook drag на блоке': 'Hook drag en polea',
  'Молот через ремень (на фалангу)': 'Martillo con correa (sobre la falange)',
  'Боковое давление на блоке': 'Presión lateral en polea',
  'Боковое ремнём на столе (safe)': 'Lateral con correa en la mesa (safe)',
  'Боковое у стола (изометрия)': 'Lateral en la mesa (isometría)',
  'Изометрия у стола 10с': 'Isometría en la mesa 10 s',
  'Внутренняя ротация плеча (резина)': 'Rotación interna del hombro (goma)',
  'Тяга широчайших ремнём (к запястью)': 'Tirón de dorsales con correa (a la muñeca)',
  'Тяга к бедру с ремнём': 'Tirón al muslo con correa',
  'Тяга лэндмайн одной рукой (супинация)': 'Tirón landmine a una mano (supinación)',
  'Антиротация (split-stance)': 'Antirrotación (split-stance)',
  'Хаб щипок (IronMind Hub)': 'Pinza Hub (IronMind Hub)',
  'Rolling Thunder (вращающаяся ручка)': 'Rolling Thunder (mango giratorio)',
  'Apollon Axle тяга (2″ = 51 мм)': 'Tirón Apollon Axle (2″ = 51 mm)',
  'Эспандер CoC (дробление)': 'Agarre CoC (trituración)',
  'Тяга с Rolling Thunder (две руки)': 'Tirón con Rolling Thunder (dos manos)',
  'Wrist Wrench 60мм (2 3/8")': 'Wrist Wrench 60 mm (2 3/8")',
  'Napalm Nightmare 60мм rolling': 'Napalm Nightmare 60 mm rolling',
  'Apollon Axle: тяга с паузой вверху': 'Apollon Axle: tirón con pausa arriba',
  'Тяга штанги DOH без лямок': 'Tirón de barra DOH sin correas',
  'Тяга с Fat Gripz на грифе': 'Tirón con Fat Gripz en la barra',
  'Становая с Fat Bar 50мм': 'Peso muerto con Fat Bar 50 mm',
  'Сгибания с Fat Gripz': 'Curl con Fat Gripz',
  'Фермер с Fat Gripz': 'Paseo del granjero con Fat Gripz',
  'Raptor 3" (толстый хват)': 'Raptor 3" (agarre grueso)',
  'Raptor 3″ thumbless (без большого пальца)': 'Raptor 3″ thumbless (sin pulgar)',
  'Grandfather Clock (вертикальный)': 'Grandfather Clock (vertical)',
  'Excalibur 50мм вращающаяся': 'Excalibur 50 mm giratorio',
  'Excalibur 50 мм двумя руками': 'Excalibur 50 mm a dos manos',
  'Saxon Bar тяга (3 щипок)': 'Tirón Saxon Bar (pinza 3″)',
  'Saxon Bar одной рукой': 'Saxon Bar a una mano',
  'Pinch Block 80мм двуручный': 'Pinch Block 80 mm a dos manos',
  'Pinch Block 60 мм': 'Pinch Block 60 mm',
  'IronMind Block щипок': 'Pinza IronMind Block',
  'Country Crush 2″ одной рукой': 'Country Crush 2″ a una mano',
  'CoC No.2.5 — эспандер (237.5 lb)': 'CoC No.2.5 — agarrador (237.5 lb)',
  'CoC No.3 — эспандер (280 lb)': 'CoC No.3 — agarrador (280 lb)',
  'Silver Bullet с эспандером CoC No.2': 'Silver Bullet con agarrador CoC No.2',
  'Ролик для запястья с гантелью': 'Rodillo de muñeca con mancuerna',
  'Щипок блина одной рукой': 'Pinza de disco a una mano',
  'Little Big Horn конус': 'Little Big Horn cono',
  'Удержание гири за ручку': 'Sostén de kettlebell por el asa',
  '3D-анатомическая модель (локальный ассет)': 'Modelo anatómico 3D (activo local)',
  'Клик по группе мышц — выбор · перетаскивание — орбита · колесо — масштаб':
    'Clic en un grupo muscular — selección · arrastrar — órbita · rueda — zoom',
  '3D-анатомия руки недоступна: {reason}. 3D-сцена отключена; группы мышц и подписи остаются в списке ниже — модель не подменяется примитивами.':
    'Anatomía 3D del brazo no disponible: {reason}. Escena 3D desactivada; los grupos musculares y las etiquetas quedan en la lista de abajo — el modelo no se sustituye por primitivas.',
  '3D-модель различает группы: плечо (бицепс/трицепс/брахиалис вместе), предплечье (пронаторы/супинаторы/сгибатели/разгибатели вместе), кисть и плечевой пояс; отдельные мышцы вроде бицепса или пронатора не разделяются; это справочная анатомия, не диагноз.':
    'El modelo 3D distingue grupos: brazo (bíceps/tríceps/braquial juntos), antebrazo (pronadores/supinadores/flexores/extensores juntos), mano y cinturón escapular; músculos individuales como el bíceps o el pronador no se separan; es anatomía de referencia, no un diagnóstico.',
  'Кор / якорь (core_anchor) относится к торсу (мышцы живота) и в 3D-руке не подсвечивается — честная граница модели.':
    'Core / ancla (core_anchor) pertenece al torso (músculos abdominales) y no se resalta en el brazo 3D — frontera honesta del modelo.',
  '3D-мышцы руки (детально, локальный ассет)': 'Músculos del brazo 3D (detallado, activo local)',
  'Клик по мышце — подпись · перетаскивание — орбита · колесо — масштаб':
    'Clic en un músculo — etiqueta · arrastrar — órbita · rueda — zoom',
  'Детальная 3D-модель мышц руки недоступна: {reason}. Сцена отключена; список мышц и групп остаётся ниже — модель не подменяется примитивами.':
    'Modelo 3D detallado de músculos del brazo no disponible: {reason}. Escena desactivada; la lista de músculos y grupos queda abajo — el modelo no se sustituye por primitivas.',
  'Детальный режим: отдельные мышцы плеча, предплечья, кисти и плечевого пояса (бицепс — обе головки, брахиалис, плечелучевая, пронаторы, супинатор, сгибатели/разгибатели, тенар/гипотенар). Широчайшие и мышцы корпуса в этот ассет не входят — для них остаётся текстовая пометка; справочная анатомия, не диагноз.':
    'Modo detallado: músculos individuales del brazo, antebrazo, mano y cinturón escapular (bíceps — ambas cabezas, braquial, brachioradialis, pronadores, supinador, flexores/extensores, tenar/hipotenar). Dorsales y músculos del torso no forman parte de este activo — para ellos queda una nota textual; anatomía de referencia, no diagnóstico.',
  'Вне мышечного ассета (корпус): подсветка только текстом — в 3D-руке эти мышцы не показаны.':
    'Fuera del activo muscular (torso): resaltado solo en texto — en el brazo 3D estos músculos no se muestran.',
  'Хук (inside)': 'Gancho (inside)',
  'Топролл (outside)': 'Volteo (outside)',
  Сбалансировано: 'Equilibrado',
  'Мышцы предплечья (слева)': 'Músculos del antebrazo (izquierda)',
  'Мышцы плеча — бицепс/трицепс (слева)': 'Músculos del brazo — bíceps/tríceps (izquierda)',
  'Мышцы спины (слева)': 'Músculos de la espalda (izquierda)',
  'Мышцы предплечья (справа)': 'Músculos del antebrazo (derecha)',
  'Мышцы плеча — бицепс/трицепс (справа)': 'Músculos del brazo — bíceps/tríceps (derecha)',
  'Мышцы спины (справа)': 'Músculos de la espalda (derecha)',
  'Мышцы кисти (слева)': 'Músculos de la mano (izquierda)',
  'Мышцы кисти (справа)': 'Músculos de la mano (derecha)',
  'Дельтовидные (слева)': 'Deltoides (izquierda)',
  'Мышцы плечевого пояса (слева)': 'Músculos del cinturón escapular (izquierda)',
  'Ротаторная манжета (слева)': 'Manguito rotador (izquierda)',
  'Мышцы живота': 'Músculos abdominales',
  'Дельтовидные (справа)': 'Deltoides (derecha)',
  'Мышцы плечевого пояса (справа)': 'Músculos del cinturón escapular (derecha)',
  'Ротаторная манжета (справа)': 'Manguito rotador (derecha)',
  Супинатор: 'Supinador',
  'Плечевая мышца': 'Músculo braquial',
  'Двуглавая плеча — длинная головка': 'Bíceps braquial — cabeza larga',
  'Двуглавая плеча — короткая головка': 'Bíceps braquial — cabeza corta',
  'Лучевой сгибатель запястья': 'Flexor radial del carpo',
  'Локтевой сгибатель запястья — плечевая головка': 'Flexor cubital del carpo — cabeza humeral',
  'Локтевой сгибатель запястья — локтевая головка': 'Flexor cubital del carpo — cabeza cubital',
  'Длинная ладонная': 'Palmar largo',
  'Поверхностный сгибатель пальцев (часть 1)': 'Flexor superficial de los dedos (parte 1)',
  'Поверхностный сгибатель пальцев (часть 2)': 'Flexor superficial de los dedos (parte 2)',
  'Глубокий сгибатель пальцев': 'Flexor profundo de los dedos',
  'Длинный сгибатель большого пальца': 'Flexor largo del pulgar',
  'Круглый пронатор — плечевая головка': 'Pronador redondo — cabeza humeral',
  'Круглый пронатор — локтевая головка': 'Pronador redondo — cabeza cubital',
  'Квадратный пронатор': 'Pronador cuadrado',
  Плечелучевая: 'Brachioradialis',
  'Длинный лучевой разгибатель запястья': 'Extensor radial largo del carpo',
  'Короткий лучевой разгибатель запястья': 'Extensor radial corto del carpo',
  'Длинная мышца, отводящая большой палец': 'Abductor largo del pulgar',
  'Короткая мышца, отводящая большой палец': 'Abductor corto del pulgar',
  'Короткий сгибатель большого пальца': 'Flexor corto del pulgar',
  'Короткий сгибатель большого пальца — поверхностная головка': 'Flexor corto del pulgar — cabeza superficial',
  'Противопоставляющая большой палец': 'Oponente del pulgar',
  'Приводящая большой палец — косая головка': 'Aductor del pulgar — cabeza oblicua',
  'Приводящая большой палец — поперечная головка': 'Aductor del pulgar — cabeza transversa',
  'Короткий разгибатель большого пальца': 'Extensor corto del pulgar',
  'Длинный разгибатель большого пальца': 'Extensor largo del pulgar',
  'Локтевой разгибатель запястья (часть 1)': 'Extensor cubital del carpo (parte 1)',
  'Локтевой разгибатель запястья (часть 2)': 'Extensor cubital del carpo (parte 2)',
  'Дельтовидная — акромиальная часть': 'Deltoides — porción acromial',
  'Дельтовидная — ключичная часть': 'Deltoides — porción clavicular',
  'Дельтовидная — остистая часть': 'Deltoides — porción espinal',
  'Трёхглавая плеча — длинная головка': 'Tríceps braquial — cabeza larga',
  'Трёхглавая плеча — латеральная головка': 'Tríceps braquial — cabeza lateral',
  'Трёхглавая плеча — медиальная головка': 'Tríceps braquial — cabeza medial',
  'Локтевая мышца': 'Músculo ancóneo',
  Надостная: 'Supraespinoso',
  Подостная: 'Infraespinoso',
  'Малая круглая': 'Redondo menor',
  'Большая круглая': 'Redondo mayor',
  Подлопаточная: 'Subescapular',
  'Клювовидно-плечевая': 'Coracobraquial',
  'Передняя зубчатая': 'Serrato anterior',
  'Трапециевидная — восходящая часть': 'Trapecio — porción ascendente',
  'Трапециевидная — поперечная часть': 'Trapecio — porción transversa',
  'Трапециевидная — нисходящая часть': 'Trapecio — porción descendente',
  'Мышца, поднимающая лопатку': 'Elevador de la escápula',
  'Support · поддержка': 'Support · soporte',
  'Pinch · щипок': 'Pinch · pinza',
  'Hub · хаб': 'Hub · hub',
  'Crush · дробление': 'Crush · trituración',
  'Wrist · кисть и предплечье': 'Wrist · muñeca y antebrazo',
  'Rolling Thunder (60 мм)': 'Rolling Thunder (60 mm)',
  'Apollon Axle (2″ = 51 мм)': 'Apollon Axle (2″ = 51 mm)',
  'Толстый гриф / Fat Gripz DOH': 'Barra gruesa / Fat Gripz DOH',
  'Raptor 1.75″ (одной рукой)': 'Raptor 1.75″ (a una mano)',
  'Excalibur 50 мм': 'Excalibur 50 mm',
  'Двуручный щипок (2HP / Euro Pinch)': 'Pinza a dos manos (2HP / Euro Pinch)',
  'CoC Gripper (эспандер)': 'CoC Gripper (agarrador)',
  'CoC Silver Bullet (холд)': 'CoC Silver Bullet (sostén)',
  'Wrist Roller (ролик)': 'Wrist Roller (rodillo)',
  'Rim Lift (подъём за обод)': 'Rim Lift (levantamiento por el borde)',
  'Stub (короткая ручка)': 'Stub (mango corto)',
  'Одноручная становая тяга за вращающуюся ручку 60 мм (2 3/8″): хват DOH, большой палец закрыт (thumbless запрещён), ручка ~параллельна земле.':
    'Peso muerto a una mano con mango giratorio de 60 mm (2 3/8″): agarre DOH, pulgar cerrado (thumbless prohibido), mango aproximadamente paralelo al suelo.',
  'Двуручная становая тяга на толстом грифе 2″ (51 мм) двойным прямым хватом (DOH), костяшки вперёд; разнохват, hook и лямки запрещены, сумо разрешено.':
    'Peso muerto a dos manos en barra gruesa de 2″ (51 mm) con agarre doble pronado (DOH), nudillos al frente; agarre mixto, hook y correas prohibidos, sumo permitido.',
  'Толстобарная становая тяга (толстый гриф / Fat Gripz Blue) двойным прямым хватом без лямок — официальное событие Super Series Stage 2 (Two Hand DOH Blue Fat Gripz DL). Абсолютного WR/лидерборда нет — только кг (честно).':
    'Peso muerto con barra gruesa (barra gruesa / Fat Gripz Blue) con agarre doble pronado y sin correas — evento oficial Super Series Stage 2 (Two Hand DOH Blue Fat Gripz DL). No hay WR/clasificación absoluta — solo kg (con honestidad).',
  'Одноручная тяга за толстую ручку 1.75″ (Raptor): хват по центру, ~параллельно, thumbless и hook запрещены; свободная рука не касается тела/снаряда.':
    'Tirón a una mano con mango grueso de 1.75″ (Raptor): agarre centrado, aproximadamente paralelo, thumbless y hook prohibidos; la mano libre no toca el cuerpo ni el implemento.',
  'Вертикальная труба/ручка (Rogue Grandfather Clock / Grip Genie Hilt): хват DOH, thumbless запрещён, пальцы не под низ; вес может вращаться.':
    'Tubo/mango vertical (Rogue Grandfather Clock / Grip Genie Hilt): agarre DOH, thumbless prohibido, dedos no por debajo; el peso puede girar.',
  'Вращающаяся ручка 50 мм (Excalibur): хват по центру, DOH; классовая таблица SAR к одному числу WR не сводится — в приложении числовой ориентир не задан.':
    'Mango giratorio de 50 mm (Excalibur): agarre centrado, DOH; la tabla de clases SAR no se reduce a un solo número WR — la app no tiene referencia numérica.',
  'Щипок за хаб (IronMind Hub): на старте все 5 подушечек пальцев касаются плиты у основания, хват «дверной ручкой» запрещён, Hub ~параллельно земле.':
    'Pinza al hub (IronMind Hub): en la salida las 5 yemas tocan la placa en la base, agarre «de pomo de puerta» prohibido, Hub aproximadamente paralelo al suelo.',
  'Двуручный щипок на прямоугольном грифе 3″×4″ (80×100 мм) или 2″×5″: пальцы и большой на противоположных плоскостях, DOH, костяшки вперёд.':
    'Pinza a dos manos en barra rectangular de 3″×4″ (80×100 mm) o 2″×5″: dedos y pulgar en caras opuestas, DOH, nudillos al frente.',
  'Двуручный щипок на блоке/блинах (Euro Pinch, Pinch Block 80 мм): большой палец давит в плоскость, пальцы — с другой стороны; запястье нейтрально.':
    'Pinza a dos manos en bloque/discos (Euro Pinch, Pinch Block 80 mm): el pulgar presiona en la cara, los dedos al otro lado; muñeca neutra.',
  'Щипок за блок IronMind (Blockbuster Pinch Grip Block): хват по центру, блок ~параллельно земле, thumbless запрещён; вес включает блок + pin + карабин.':
    'Pinza al bloque IronMind (Blockbuster Pinch Grip Block): agarre centrado, bloque aproximadamente paralelo al suelo, thumbless prohibido; el peso incluye bloque + pin + mosquetón.',
  'Двуручный щипок на ручке Country Crush 2″: DOH, хват по центру, ~параллельно; thumbless запрещён, протяжка по ноге — No lift.':
    'Pinza a dos manos en el mango Country Crush 2″: DOH, agarre centrado, aproximadamente paralelo; thumbless prohibido, arrastrar por la pierna — No lift.',
  'Щипок за наковальню SSE (Staniewicz Anvil, Worlds): Olympic pin ≤15″, thumbless запрещён, чрезмерно широкая сумо-стойка запрещена; SSE Anvil ≠ Rogue Anvil.':
    'Pinza al yunque SSE (Staniewicz Anvil, Worlds): Olympic pin ≤15″, thumbless prohibido, postura sumo excesivamente ancha prohibida; SSE Anvil ≠ Rogue Anvil.',
  'Сжатие эспандера Captains of Crush: сет не глубже кромки, 4 пальца на ручке, гриппер вертикально; No.3 = 280 lb — плоскость сертификации IronMind (оценка, не замер кг).':
    'Cierre del agarrador Captains of Crush: set no más profundo que el borde, 4 dedos en el mango, agarrador vertical; No.3 = 280 lb — referencia de certificación IronMind (estimación, no medición en kg).',
  'Удержание патрона Silver Bullet эспандером CoC (No.2/No.3/No.4) на время: 4 пальца на ручке, гриппер вертикально, мизинец не касается; гриппер — новый из пакета.':
    'Sostén del cartucho Silver Bullet con agarrador CoC (No.2/No.3/No.4) por tiempo: 4 dedos en el mango, agarrador vertical, meñique sin tocar; agarrador nuevo de paquete.',
  'Подъём груза на ролике вращением кистей (сгибание/разгибание): дисциплина на выносливость предплечья и кисти; нормативов/WR в приложении нет — нет данных.':
    'Levantamiento de carga en rodillo girando las muñecas (flexión/extensión): disciplina de resistencia de antebrazo y muñeca; la app no tiene normas/WR — sin datos.',
  'Подъём диска/блина за обод (rim) щипковым захватом: формат GripSport/армлифтинга; в приложении нет правил и числового норматива — нет данных.':
    'Levantamiento de disco/plato por el borde (rim) con agarre de pinza: formato GripSport/armlifting; la app no tiene reglas ni norma numérica — sin datos.',
  'Подъём груза за короткий толстый выступ/ручку (Stub) одной рукой: формат GripSport; правил и нормативов в приложении нет — нет данных.':
    'Levantamiento de carga por un saliente/mango corto y grueso (Stub) a una mano: formato GripSport; la app no tiene reglas ni normas — sin datos.',
  'Накручивай трос кистями, предплечья на опоре; вверх-вниз = 1 подход (каталог ARM: wrist_roller)':
    'Enrolla el cable con las muñecas, antebrazos apoyados; arriba-abajo = 1 serie (catálogo ARM: wrist_roller)',
  'Запястье нейтрально под нагрузкой, без рывков корпусом': 'Muñeca neutra bajo carga, sin sacudidas de torso',
  'Работа только сгибателями без разгибателей': 'Trabajo solo de flexores sin extensores',
  'Рывки плечом и корпусом вместо кисти': 'Sacudidas de hombro y torso en lugar de muñeca',
  'Слишком длинные подходы на старте': 'Series demasiado largas al inicio',
  'Хват за обод: большой палец давит в плоскость, пальцы — с другой стороны':
    'Agarre por el borde: el pulgar presiona en la cara, los dedos al otro lado',
  'Запястье нейтрально, тяга без протяжки по ноге': 'Muñeca neutra, tirón sin arrastrar por la pierna',
  'Хват по центру обода, без перекоса': 'Agarre centrado en el borde, sin inclinación',
  'Большой пассивный': 'Pulgar pasivo',
  'Запястье ломается под весом': 'La muñeca se rompe bajo el peso',
  'Перекос и скольжение по ободу': 'Inclinación y deslizamiento por el borde',
  'Полный обхват короткой ручки, большой палец закрыт': 'Abrazo completo del mango corto, pulgar cerrado',
  'Хват по центру, без протяжки о тело': 'Agarre centrado, sin arrastrar contra el cuerpo',
  'Хват «за кончики»': 'Agarre «por las puntas»',
  'Локоть/плечо тянут вместо хвата': 'Codo/hombro tiran en lugar del agarre',
  'Спешка без настройки хвата': 'Prisa sin ajustar el agarre',
  'Сгибатели пальцев (FDS/FDP)': 'Flexores de los dedos (FDS/FDP)',
  'Удержание толстого/вращающегося грифа или ручки: Rolling Thunder, Apollon Axle, Fat Gripz, Raptor, вертикальные ручки.':
    'Sostén de barra o mango grueso/giratorio: Rolling Thunder, Apollon Axle, Fat Gripz, Raptor, mangos verticales.',
  'Захват пальцами и большим противоположных плоскостей: Saxon Bar, блоки, IronMind Block, Country Crush, Anvil, Hub (канон hub → grip_pinch), Euro Pinch.':
    'Pinza de dedos y pulgar en planos opuestos: Saxon Bar, bloques, IronMind Block, Country Crush, Anvil, Hub (canon hub → grip_pinch), Euro Pinch.',
  'Сжатие эспандера и удержание патрона: Captains of Crush, Silver Bullet; прогрессия по ступеням CoC и RPE, а не по % 1ПМ.':
    'Cierre de agarrador y sostén de cartucho: Captains of Crush, Silver Bullet; progresión por pasos CoC y RPE, no por % 1RM.',
  'Сгибание/разгибание кисти и пронация/супинация: wrist roller, ролик, экстензоры и сгибатели; база для всех хватов.':
    'Flexión/extensión de muñeca y pronación/supinación: wrist roller, rodillo, extensores y flexores; base para todos los agarres.',
  'DOH, костяшки вперёд, большой палец закрыт (thumbless запрещён)':
    'DOH, nudillos al frente, pulgar cerrado (thumbless prohibido)',
  'Запястье нейтрально, кулак — продолжение предплечья': 'Muñeca neutra, puño en línea con el antebrazo',
  'Без лямок и разнохвата; ручка ~параллельна земле':
    'Sin correas ni agarre mixto; mango aproximadamente paralelo al suelo',
  'Thumbless / hook / разнохват': 'Thumbless / hook / agarre mixto',
  'Протяжка по ноге и опора о тело': 'Arrastrar por la pierna y apoyarse en el cuerpo',
  'Полка на бёдра и движение вниз (Axle)': 'Estante en los muslos y movimiento hacia abajo (Axle)',
  'Большой палец давит в плоскость, пальцы — с другой стороны (NSCA: fingers-to-thumb)':
    'El pulgar presiona en la cara, los dedos al otro lado (NSCA: fingers-to-thumb)',
  'Хват по центру, снаряд ~параллелен земле': 'Agarre centrado, implemento aproximadamente paralelo al suelo',
  'Запястье нейтрально; для Hub — все 5 подушечек на базе': 'Muñeca neutra; para Hub — las 5 yemas en la base',
  'Большой пассивен — вес уходит на пальцы': 'Pulgar pasivo — el peso pasa a los dedos',
  'Перекос/не по центру; хват «дверной ручкой» (Hub)': 'Inclinación/descentrado; agarre «de pomo de puerta» (Hub)',
  'Сет не глубже кромки, 4 пальца на ручке': 'Set no más profundo que el borde, 4 dedos en el mango',
  'Гриппер вертикально, мизинец не касается пули (Silver/CoC)':
    'Agarrador vertical, el meñique no toca la bala (Silver/CoC)',
  'Grip-RPE: объём RPE7 → интенсификация RPE8 → пик RPE9, максимум ≤1/нед в пике':
    'Grip-RPE: volumen RPE7 → intensificación RPE8 → pico RPE9, máximo ≤1/sem en el pico',
  'Глубокий или кривой сет': 'Set profundo o torcido',
  'Гриппер не вертикально': 'Agarrador no vertical',
  'Притёртый/чужой гриппер (Silver) и максимумы каждую неделю':
    'Agarrador gastado/prestado (Silver) y máximos cada semana',
  'Нейтраль запястья под нагрузкой, без рывков': 'Neutro de muñeca bajo carga, sin sacudidas',
  'Разгибатели — обязательный блок: 3×15–20 RPE5 в плане хвата (buildGripRpe)':
    'Extensores — bloque obligatorio: 3×15–20 RPE5 en el plan de agarre (buildGripRpe)',
  'Баланс flex/ext ≤1.5× (arm-injury-guard.checkWristBalance)':
    'Balance flex/ext ≤1.5× (arm-injury-guard.checkWristBalance)',
  'Только сгибатели, без разгибателей': 'Solo flexores, sin extensores',
  'Рывки кистью и корпусом': 'Sacudidas de muñeca y torso',
  'Долгие холды без восстановления и разминки': 'Sostenes largos sin recuperación ni calentamiento',
  'Боль: мышца vs сустав/связка': 'Dolor: músculo vs articulación/ligamento',
  'Мышечная крепатура 24–48 ч — норма адаптации; боль в суставе/связке, пульсация или щелчки — стоп движение, 3–5 дней отдыха, возврат на сниженной нагрузке. Дольше недели — к врачу (это не диагноз).':
    'Agujetas musculares 24–48 h — norma de adaptación; dolor articular/ligamentoso, pulsación o chasquidos — para el movimiento, 3–5 días de descanso, vuelta con carga reducida. Más de una semana — al médico (esto no es un diagnóstico).',
  'Острая/стреляющая боль — немедленный стоп.': 'Dolor agudo/punzante — stop inmediato.',
  'Разгибатели запястья — обязательны': 'Extensores de muñeca — obligatorios',
  'Grip-RPE план содержит экстензоры 3×15–20 RPE5 в каждой фазе (buildGripRpe); без них — перекос сгибатели/разгибатели.':
    'El plan Grip-RPE incluye extensores 3×15–20 RPE5 en cada fase (buildGripRpe); sin ellos — desequilibrio flexores/extensores.',
  'Добавляй 3×15–20 открываний в каждую неделю хвата.': 'Añade 3×15–20 aperturas a cada semana de agarre.',
  'Честность условий замера': 'Honestidad de las condiciones de medición',
  'RT другой версии (V1/V2), некалиброванные диски, жидкий мел (запрещён IronMind), холодный зал и нестандартный диаметр → замер тренировочный, не %WR.':
    'RT de otra versión (V1/V2), discos sin calibrar, magnesio líquido (prohibido por IronMind), gimnasio frío y diámetro no estándar → medición de entrenamiento, no %WR.',
  'Проверь условия до попытки: калиброванные диски, обычный мел, ровная ручка.':
    'Comprueba las condiciones antes del intento: discos calibrados, magnesio normal, mango nivelado.',
  'Формат и фолы': 'Formato y faltas',
  'DOH без лямок/разнохвата, thumbless и hook запрещены на снарядах IronMind/AUSA; протяжка по ноге = No lift; сброс до down-сигнала или нет контроля 1 с (IronMind live) — No lift.':
    'DOH sin correas/agarre mixto, thumbless y hook prohibidos en implementos IronMind/AUSA; arrastrar por la pierna = No lift; soltar antes de la señal down o sin 1 s de control (IronMind live) — No lift.',
  'Читай правила снаряда до зачёта — они отличаются от зальных.':
    'Lee las reglas del implemento antes de competir — difieren de las de gimnasio.',
  'Прогрессия хвата': 'Progresión del agarre',
  'Grip-RPE: объём RPE7 → интенсификация RPE8 → пик RPE9; максимум ≤1 попытка/нед только в пике; делоад каждая 4-я неделя (−40–50% объёма, RPE ≤6).':
    'Grip-RPE: volumen RPE7 → intensificación RPE8 → pico RPE9; máximo ≤1 intento/sem solo en el pico; descarga cada 4.ª semana (−40–50 % de volumen, RPE ≤6).',
  'Не делать максимумы каждую неделю; при суставной боли пик отменяется.':
    'No hacer máximos cada semana; con dolor articular se cancela el pico.',
  'Мобильность кисти': 'Movilidad de muñeca',
  'Внутренние ориентиры гониометрии (не федеральные нормативы): разгибание ≥70°, сгибание ≥75°, оппозиция большого до основания мизинца; ретест через 2 недели.':
    'Referencias internas de goniómetro (no normas federativas): extensión ≥70°, flexión ≥75°, oposición del pulgar a la base del meñique; retest a las 2 semanas.',
  'Проверяй ROM кисти и большого пальца до тяжёлых блоков.':
    'Comprueba el ROM de muñeca y pulgar antes de bloques pesados.',
  'Кисть и антропометрия': 'Mano y antropometría',
  'Цена толстого грифа зависит от руки: размах <20 см, короткий большой или короткие пальцы → RT 60 мм и Saxon дороже, щипок и Hub дешевле (текстовая поправка, не штраф к %WR).':
    'El costo de la barra gruesa depende de la mano: envergadura <20 cm, pulgar corto o dedos cortos → RT 60 mm y Saxon más caros, pinza y Hub más baratos (nota textual, no penalización al %WR).',
  'Подбирай снаряд под руку, а не только по цифре.': 'Elige el implemento para tu mano, no solo por el número.',
  'Учебная биомеханическая модель и практика хвата — не медицинский диагноз и не лечение. При боли или травме остановитесь и обратитесь к врачу.':
    'Modelo biomecánico educativo y práctica de agarre — no es diagnóstico médico ni tratamiento. Si sientes dolor o te lesionas, detente y acude al médico.',
  'LMS (General Rules, 2026): открывающий вес обязателен; 60с после вызова имени, попыток внутри минуты без лимита; промах = попыток больше нет. Шаг 2.5/5 кг — эвристика приложения: правила шаг не фиксируют (Super Series: минимального увеличения нет, хост обязан объявить лимиты). 1с контроль до down-сигнала — правило живых страниц IronMind (RT/Axle/Hub/Block), не общее правило LMS-формата AUSA; RT: только мел.':
    'LMS (General Rules, 2026): el peso de apertura es obligatorio; 60 s tras el aviso del nombre, intentos dentro del minuto sin límite; fallo = no hay más intentos. El paso de 2.5/5 kg es heurística de la app: las reglas no fijan paso (Super Series: no hay aumento mínimo, el anfitrión debe anunciar los límites). 1 s de control antes de la señal down — regla de las páginas live de IronMind (RT/Axle/Hub/Block), no regla general del formato LMS de AUSA; RT: solo magnesio.',
  Начальный: 'Inicial',
  Средний: 'Intermedio',
  Продвинутый: 'Avanzado',
  Элита: 'Élite',
  'Rolling Thunder (60мм, 2 3/8")': 'Rolling Thunder (60 mm, 2 3/8")',
  'Saxon Bar 3"×4" (80×100 мм)': 'Saxon Bar 3"×4" (80×100 mm)',
  'Хват ~по центру вращающейся ручки (15" Olympic pin + карабин), ручка ~параллельна земле; thumbless запрещён; касание невращающейся части = No lift':
    'Agarre aproximadamente centrado en el mango giratorio (15" Olympic pin + mosquetón), mango aproximadamente paralelo al suelo; thumbless prohibido; tocar la parte no giratoria = No lift',
  'Только DOH, костяшки вперёд; thumbless и hook запрещены; сумо разрешено; лямки/разнохват нельзя':
    'Solo DOH, nudillos al frente; thumbless y hook prohibidos; sumo permitido; correas/agarre mixto no permitidos',
  'Genuine Blue Fat Gripz; гриф 20 кг или 45 lb; диаметр ≥27 мм; DOH костяшки вперёд; thumbless и hook запрещены; сумо разрешено':
    'Genuine Blue Fat Gripz; barra de 20 kg o 45 lb; diámetro ≥27 mm; DOH nudillos al frente; thumbless y hook prohibidos; sumo permitido',
  '10–15" pin; хват по центру, ~параллельно; thumbless запрещён, hook запрещён; свободная рука не касается тела/снаряда; касание невращающейся части = No lift; протяжка вверх по ноге = No lift':
    '10–15" pin; agarre centrado, aproximadamente paralelo; thumbless prohibido, hook prohibido; la mano libre no toca cuerpo/implemento; tocar la parte no giratoria = No lift; arrastrar hacia arriba por la pierna = No lift',
  'Аутентичный Rogue Grandfather Clock или Grip Genie Hilt; pin ≤15"; thumbless запрещён; пальцы не под низ; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'Auténtico Rogue Grandfather Clock o Grip Genie Hilt; pin ≤15"; thumbless prohibido; dedos no por debajo; la mano libre no toca el cuerpo; el peso puede girar — si gira en el lockout no se da señal down',
  '15" pin; на старте все 5 подушечек пальцев рабочей руки касаются плиты у основания Hub; хват «дверная ручка» запрещён; Hub ~параллельно земле':
    '15" pin; en la salida las 5 yemas de la mano de trabajo tocan la placa en la base del Hub; agarre «de pomo de puerta» prohibido; Hub aproximadamente paralelo al suelo',
  'DOH, костяшки вперёд; пальцы/ладони не могут заходить под гриф; thumbless-запрета в правилах Saxon нет':
    'DOH, nudillos al frente; dedos/palmas no pueden ir bajo la barra; no hay prohibición thumbless en las reglas Saxon',
  'Хват по центру блока; 15" Olympic pin IronMind + карабин; блок ~параллельно земле; thumbless запрещён; вес включает Block + pin + карабин = 7.5 lb / 3.4 кг':
    'Agarre centrado en el bloque; 15" Olympic pin IronMind + mosquetón; bloque aproximadamente paralelo al suelo; thumbless prohibido; el peso incluye Block + pin + mosquetón = 7.5 lb / 3.4 kg',
  'Аутентичная текущая ручка; 15" Olympic pin; хват по центру, ~параллельно; DOH; thumbless запрещён; контакт с телом запрещён, кроме случайного':
    'Mango actual auténtico; 15" Olympic pin; agarre centrado, aproximadamente paralelo; DOH; thumbless prohibido; contacto con el cuerpo prohibido salvo accidental',
  'Официальная SSE Anvil; Olympic loading pin ≤15" + карабин; thumbless запрещён; чрезмерно широкая сумо-стойка запрещена; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'SSE Anvil oficial; Olympic loading pin ≤15" + mosquetón; thumbless prohibido; postura sumo excesivamente ancha prohibida; la mano libre no toca el cuerpo; el peso puede girar — si gira en el lockout no se da señal down',
  '1 минута после вызова имени; контроль 1с до down-сигнала; ручка/рука не касаются тела':
    '1 minuto tras el aviso del nombre; control de 1 s antes de la señal down; mango/brazo no tocan el cuerpo',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала. AUSA-hosted PDF: время стартует, когда Axle загружен — 60с, чтобы начать подъём (пункта про 1с/лимит попыток в PDF нет)':
    'IronMind live (2026-12-19): 1 minuto tras el aviso, intentos en el minuto sin límite, control de 1 s antes de la señal down. PDF AUSA-hosted: el tiempo empieza cuando el Axle está cargado — 60 s para iniciar el levantamiento (el PDF no tiene punto sobre 1 s/límite de intentos)',
  'Super Series Stage 2: официальное событие «Two Hand DOH Blue Fat Gripz DL»; «all for max weight in one minute» — 1 минута после вызова имени':
    'Super Series Stage 2: evento oficial «Two Hand DOH Blue Fat Gripz DL»; «all for max weight in one minute» — 1 minuto tras el aviso del nombre',
  '60с на завершение подъёма после вызова имени (Google Doc Raptor)':
    '60 s para completar el levantamiento tras el aviso del nombre (Google Doc Raptor)',
  '1 минута после вызова имени; блоки под ноги разрешены; без видео-апелляции':
    '1 minuto tras el aviso del nombre; bloques bajo los pies permitidos; sin apelación en vídeo',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала, встать прямо и ждать down-сигнал; AUSA-hosted PDF: 1 минута, без лимита попыток (1с явно не прописана, фразы «fail = no further» нет)':
    'IronMind live (2026-12-19): 1 minuto tras el aviso, intentos en el minuto sin límite, control de 1 s antes de la señal down, ponerse recto y esperar la señal down; PDF AUSA-hosted: 1 minuto, sin límite de intentos (1 s no se indica explícitamente, no hay la frase «fail = no further»)',
  '60с: по PDF — начать подъём после загрузки грифа; по Google Doc — завершить подъём после вызова имени. Worlds 2026 (2"×5" DL Medley, 60с, обычно 3 пина): промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100':
    '60 s: según PDF — iniciar el levantamiento tras cargar la barra; según Google Doc — completar el levantamiento tras el aviso del nombre. Worlds 2026 (2"×5" DL Medley, 60 s, normalmente 3 pines): fallar en el superior no elimina — vuelta al pin anterior; 1 repetición en el 2.º pin > 100 repeticiones en el 1.º; puntos 50/70/80, los 3 → repeticiones hasta 100',
  'IronMind live (2026-12-19): 1 минута после вызова; контроль 1с до down-сигнала; ждать down-сигнал; только обычный мел (жидкий запрещён). AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ/событие: 1 минута после вызова, без лимита попыток, thumbless запрещён, pin 15" IronMind, ~параллель, ждать down-сигнал, только мел (явного «1с» в PDF нет)':
    'IronMind live (2026-12-19): 1 minuto tras el aviso; control de 1 s antes de la señal down; esperar la señal down; solo magnesio normal (líquido prohibido). PDF AUSA-hosted Blockbuster Pinch Block — documento/evento aparte: 1 minuto tras el aviso, sin límite de intentos, thumbless prohibido, pin 15" IronMind, aproximadamente paralelo, esperar la señal down, solo magnesio (no hay «1 s» explícito en el PDF)',
  '1 минута после вызова имени; попыток в минуту — без лимита; промах = попыток больше нет':
    '1 minuto tras el aviso del nombre; intentos en el minuto — sin límite; fallo = no hay más intentos',
  '60с после вызова: без лимита попыток в эту минуту; промах = попыток больше нет (AUSA-hosted RT PDF; IronMind live — 1 мин после вызова, без лимита попыток, 1 с контроль до down-сигнала); «заявки только вверх» — не правило RT, а эвристика LMS-формата (зависит от регламента)':
    '60 s tras el aviso: sin límite de intentos en ese minuto; fallo = no hay más intentos (PDF AUSA-hosted RT; IronMind live — 1 min tras el aviso, sin límite de intentos, 1 s de control antes de la señal down); «solicitudes solo hacia arriba» — no es regla de RT, sino heurística del formato LMS (depende del reglamento)',
  'IronMind live: 1 минута после вызова, без лимита попыток в минуту; AUSA-hosted PDF не задаёт лимит 4 попыток и шаг 5/10 кг; Rising Bar — до 4 успешных попыток (регламент формата), LMS — 60с/без лимита попыток':
    'IronMind live: 1 minuto tras el aviso, sin límite de intentos en el minuto; el PDF AUSA-hosted no fija límite de 4 intentos ni paso de 5/10 kg; Rising Bar — hasta 4 intentos válidos (reglamento del formato), LMS — 60 s/sin límite de intentos',
  'Super Series: без лимита попыток (хост может ограничить), промах = закончил / ниже нельзя, минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'Super Series: sin límite de intentos (el anfitrión puede limitarlo), fallo = terminado / no se puede bajar, no hay paso mínimo de aumento (el anfitrión debe anunciar el límite si existe)',
  'Super Series Stage 1 (One Hand 1.75" Raptor DL): неограниченно попыток (хост может ограничить), промах = закончил / ниже идти нельзя, минимального шага нет; в самом Google Doc Raptor нет текста про LMS/unlimited/only-up':
    'Super Series Stage 1 (One Hand 1.75" Raptor DL): intentos ilimitados (el anfitrión puede limitarlo), fallo = terminado / no se puede ir más abajo, no hay paso mínimo; el propio Google Doc Raptor no tiene texto sobre LMS/unlimited/only-up',
  'В минуту после вызова — без лимита попыток; промах = попыток больше нет. Super Series Stage 1 (Rogue Grandfather Clock DL): промах = закончил / ниже нельзя; минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'En el minuto tras el aviso — sin límite de intentos; fallo = no hay más intentos. Super Series Stage 1 (Rogue Grandfather Clock DL): fallo = terminado / no se puede bajar; no hay paso mínimo de aumento (el anfitrión debe anunciar el límite si existe)',
  '60с после вызова: без лимита попыток в минуту (лимита 4 попыток нет). Freestyle Hub (Super Series Stage 2, «Grip Genie/IronMind Hub (Freestyle) DL»): любая комбинация пальцев выше фланца / вокруг периметра (не внутрь круга), не все пальцы обязаны касаться на старте; pin 10–15", 1 минута, без лимита попыток':
    '60 s tras el aviso: sin límite de intentos en el minuto (no hay límite de 4 intentos). Freestyle Hub (Super Series Stage 2, «Grip Genie/IronMind Hub (Freestyle) DL»): cualquier combinación de dedos por encima de la brida / alrededor del perímetro (no hacia dentro del círculo), no todos los dedos tienen que tocar en la salida; pin 10–15", 1 minuto, sin límite de intentos',
  'Super Series 2026 (Stage 1): без лимита попыток, но хост обязан объявить лимит, если он есть; промах = закончил, ниже идти нельзя; минимального шага увеличения нет (хост обязан объявить, если шаг ограничен)':
    'Super Series 2026 (Stage 1): sin límite de intentos, pero el anfitrión debe anunciar el límite si existe; fallo = terminado, no se puede bajar; no hay paso mínimo de aumento (el anfitrión debe anunciar si el paso está limitado)',
  '60с после вызова: неограниченное число попыток в эту минуту (без лимита попыток)':
    '60 s tras el aviso: número ilimitado de intentos en ese minuto (sin límite de intentos)',
  '60с после вызова: без лимита попыток; промах = попыток больше нет (COUNTRY CRUSH RULES v2024; шага 2.5/5 кг нет)':
    '60 s tras el aviso: sin límite de intentos; fallo = no hay más intentos (COUNTRY CRUSH RULES v2024; no hay paso de 2.5/5 kg)',
  '60с после вызова: без лимита попыток в минуту; промах = попыток больше нет (лимита 4 попыток нет)':
    '60 s tras el aviso: sin límite de intentos en el minuto; fallo = no hay más intentos (no hay límite de 4 intentos)',
  'Хват не по центру': 'Agarre descentrado',
  'Бесключевой/thumbless/hook': 'Sin llave/thumbless/hook',
  'Снаряд не параллелен земле': 'Implemento no paralelo al suelo',
  'Без протирки / жидкий мел': 'Sin limpieza / magnesio líquido',
  'Некалиброванные диски': 'Discos sin calibrar',
  'Протяжка по ноге / касание тела': 'Arrastrar por la pierna / tocar el cuerpo',
  'Спешка (нет 60-сек тактики)': 'Prisa (sin táctica de 60 s)',
  'Касание невращающейся части': 'Tocar la parte no giratoria',
  'Не DOH / разнохват': 'No DOH / agarre mixto',
  'Полка на бёдра / движение вниз': 'Estante en muslos / movimiento hacia abajo',
  'Запястье ломается': 'La muñeca se rompe',
  'Лямки на толстом грифе': 'Correas en barra gruesa',
  'Не все 5 подушечек на базе': 'No todas las 5 yemas en la base',
  'Хват «дверной ручкой»': 'Agarre «de pomo de puerta»',
  'Большой пассивен': 'Pulgar pasivo',
  'Глубокий/кривой сет': 'Set profundo/torcido',
  'Притёртый/чужой гриппер': 'Agarrador gastado/prestado',
  'Бери строго центр ручки/блока': 'Toma estrictamente el centro del mango/bloque',
  'Полный замок большим — thumbless запрещён': 'Llave completa con el pulgar — thumbless prohibido',
  'Держи плоскость — перекос открывает пальцы': 'Mantén el plano — la inclinación abre los dedos',
  'Протри снаряд, только обычный мел': 'Limpia el implemento, solo magnesio normal',
  'Взвесь диски на проверенных весах': 'Pesa los discos en básculas verificadas',
  'Веди без опоры о бедро, стойка прямо': 'Tira sin apoyarte en el muslo, postura recta',
  'Одна чистая попытка в минуту, не дерись с весом': 'Un intento limpio por minuto, no pelees con el peso',
  'Только вращающаяся ручка в ладони': 'Solo el mango giratorio en la palma',
  'Двойной пронированный, костяшки вперёд': 'Doble pronado, nudillos al frente',
  'Тяни в одно движение, без полки': 'Tira en un solo movimiento, sin estante',
  'Нейтраль запястья, кулак — продолжение предплечья': 'Neutro de muñeca, puño en línea con el antebrazo',
  'DOH без лямок — иначе хват не работает': 'DOH sin correas — si no, el agarre no funciona',
  'Старт: 5 подушечек касаются плиты': 'Salida: 5 yemas tocan la placa',
  'Щипок сверху, не обхват': 'Pinza desde arriba, no abrazo',
  'Дави большим в плоскость, не пальцами': 'Presiona con el pulgar en la cara, no con los dedos',
  'Держи вертикаль, мизинец не трогает пулю': 'Mantén la vertical, el meñique no toca la bala',
  'Тест на новом из пакета': 'Prueba con uno nuevo de paquete',
  'IronMind: хват примерно по центру': 'IronMind: agarre aproximadamente centrado',
  'IronMind: thumbless запрещён': 'IronMind: thumbless prohibido',
  'IronMind: ~параллельно земле': 'IronMind: aproximadamente paralelo al suelo',
  'IronMind: протирка + только магнезия': 'IronMind: limpieza + solo magnesio',
  'AUSA: калиброванные или взвешенные': 'AUSA: calibrados o pesados',
  'Зависит от формата: LMS/Super Series — 60с, промах = закончил; Worlds Saxon 2"×5" medley — можно вернуться на предыдущий пин; Flights/Rounds — 3 раунда':
    'Depende del formato: LMS/Super Series — 60 s, fallo = terminado; Worlds Saxon 2"×5" medley — puedes volver al pin anterior; Flights/Rounds — 3 rondas',
  'IronMind RT: касание рамки = no lift': 'IronMind RT: tocar el marco = no lift',
  'IronMind Axle: только DOH': 'IronMind Axle: solo DOH',
  'Axle IPF-правила: полка/вниз = нет': 'Reglas IPF de Axle: estante/abajo = no',
  'SBS 2024: сгиб запястья укорачивает FDP/FDS': 'SBS 2024: la flexión de muñeca acorta FDP/FDS',
  'AUSA Beginners: Fat Gripz DOH без лямок': 'AUSA Beginners: Fat Gripz DOH sin correas',
  'IronMind Hub: doorknob запрещён': 'IronMind Hub: doorknob prohibido',
  'NSCA: pinch = fingers-to-thumb, большой решает': 'NSCA: pinch = fingers-to-thumb, el pulgar decide',
  'Silver/CoC: пуговица не глубже кромки': 'Silver/CoC: el botón no más profundo que el borde',
  'Silver: касание мизинцем = стоп': 'Silver: toque del meñique = stop',
  'Silver: гриппер новый из пакета': 'Silver: agarrador nuevo de paquete',
  Подход: 'Preparación',
  Отрыв: 'Despegue',
  Протяжка: 'Arrastre',
  'Стойка 1с': 'Bloqueo 1 s',
  Опускание: 'Descenso',
  Тяга: 'Tirón',
  Движение: 'Movimiento',
  'Под нагрузкой': 'Bajo carga',
  Финиш: 'Final',
  Стойка: 'Bloqueo',
  Удержание: 'Sostén',
  Подъём: 'Levantamiento',
  'Холд 0–3с': 'Sostén 0–3 s',
  'Холд 3с+': 'Sostén 3 s+',
  Закрытие: 'Cierre',
  Дожим: 'Apriete final',
  'Старт холда': 'Inicio del sostén',
  'Холд на время': 'Sostén por tiempo',
  'Центр, мел, спокойная минута': 'Centro, magnesio, minuto tranquilo',
  'Полный замок большим, ручка параллельна': 'Llave completa con el pulgar, mango paralelo',
  'Ручка крутится свободно, без опоры о бедро': 'El mango gira libre, sin apoyarse en el muslo',
  'В рост, плоскость держится, down-сигнал': 'Erguido, el plano aguanta, señal down',
  'Контроль до пола, хват держит до касания; вес на пол — потом отпустить':
    'Control hasta el suelo, el agarre aguanta hasta el toque; peso en el suelo — luego soltar',
  'DOH, костяшки вперёд, полный замок': 'DOH, nudillos al frente, llave completa',
  'Одним движением, без полки на бёдра': 'En un movimiento, sin estante en los muslos',
  'В рост, без движения вниз': 'Erguido, sin movimiento hacia abajo',
  'DOH без лямок': 'DOH sin correas',
  'Без спешки': 'Sin prisa',
  'Полный замок, запястье нейтрально': 'Llave completa, muñeca neutra',
  'Кулак — продолжение предплечья': 'Puño en línea con el antebrazo',
  'Без протяжки': 'Sin arrastre',
  'Вертикальная труба, DOH': 'Tubo vertical, DOH',
  'Труба не кренится': 'El tubo no se inclina',
  'Центр ручки 50мм': 'Centro del mango de 50 mm',
  'Без опоры о бедро': 'Sin apoyo en el muslo',
  'Контроль до пола': 'Control hasta el suelo',
  'Щипок сверху, 5 подушечек на базе': 'Pinza desde arriba, 5 yemas en la base',
  'Хаб параллелен земле': 'Hub paralelo al suelo',
  'Без протяжки по ноге': 'Sin arrastrar por la pierna',
  'Большой давит в плоскость': 'El pulgar presiona en la cara',
  'Запястье нейтрально до верха': 'Muñeca neutra hasta arriba',
  'Плоскость не раскрылась': 'El plano no se abrió',
  'Центр блока, полный замок': 'Centro del bloque, llave completa',
  'Блок параллелен земле': 'Bloque paralelo al suelo',
  'Дыхание ровное, без опоры о тело': 'Respiración uniforme, sin apoyarse en el cuerpo',
  'Щипок 2″ блока двумя руками': 'Pinza del bloque de 2″ a dos manos',
  'Запястье не ломается': 'La muñeca no se rompe',
  'Щипок наковальни': 'Pinza del yunque',
  'Нейтраль запястья': 'Neutro de muñeca',
  'Без опоры о тело': 'Sin apoyo en el cuerpo',
  'Сет не глубже кромки, дожим': 'Set no más profundo que el borde, apriete final',
  'Вертикаль, мизинец не касается': 'Vertical, el meñique no toca',
  'Вертикаль, 4 пальца на ручке': 'Vertical, 4 dedos en el mango',
  'Без спешки, патрон не плывёт': 'Sin prisa, el cartucho no se escurre',
  'IronMind WR: Тюкалов 130.5, 30.06.2013 · Ж Гайдученко 77.2, 22.09.2012 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR)':
    'IronMind WR: Tyukalov 130.5, 30.06.2013 · F Gayduchenko 77.2, 22.09.2012 (live 2026-12-19; AUSA RT leaderboard W80+ Hafsa Mason 80.0 — clasificación por clases, no WR absoluto)',
  'IronMind WR: Майерско 237.5, 16.12.2022 · Ж Гайдученко 137.9, 02.03.2019 (AUSA Axle W80+ top 132.5, M125+ 237.5); Worlds 2026 — отдельный 60мм Axle':
    'IronMind WR: Mayersko 237.5, 16.12.2022 · F Gayduchenko 137.9, 02.03.2019 (AUSA Axle W80+ top 132.5, M125+ 237.5); Worlds 2026 — Axle de 60 mm aparte',
  'внутренний ориентир хаба, не WR · AUSA Rogue GFC leaderboard top 137.2/100.2 (классовый)':
    'referencia interna del hub, no WR · AUSA Rogue GFC leaderboard top 137.2/100.2 (por clases)',
  'IronMind WR: Толонен 44.80, 10.02.2019 · Ж Кулагина 28.51, 20.12.2021; AUSA Traditional Hub leaderboard top 40.8/23.0':
    'IronMind WR: Tolonen 44.80, 10.02.2019 · F Kulagina 28.51, 20.12.2021; AUSA Traditional Hub leaderboard top 40.8/23.0',
  'внутренний ориентир хаба, не WR · AUSA 3"×4" leaderboard top 142.5/83; 2"×5" top 140.6/78 (классовые)':
    'referencia interna del hub, no WR · AUSA 3"×4" leaderboard top 142.5/83; 2"×5" top 140.6/78 (por clases)',
  'внутренний ориентир хаба, не WR · WR IronMind Block 51.40/31.55 (Толонен 09.06.2018 / Робертс 13.05.2017; отдельный имплемент IronMind Block)':
    'referencia interna del hub, no WR · WR IronMind Block 51.40/31.55 (Tolonen 09.06.2018 / Roberts 13.05.2017; implemento IronMind Block aparte)',
  'IronMind WR: Толонен 51.40, 09.06.2018 · Ж Робертс 31.55, 13.05.2017 (live 2026-12-19; AUSA IronMind Block leaderboard top 46.49 Т. Меркл / 21.1 К. Пети — классовый, ниже WR; AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ)':
    'IronMind WR: Tolonen 51.40, 09.06.2018 · F Roberts 31.55, 13.05.2017 (live 2026-12-19; AUSA IronMind Block leaderboard top 46.49 T. Merkle / 21.1 K. Petit — por clases, por debajo del WR; PDF AUSA-hosted Blockbuster Pinch Block — documento aparte)',
  'внутренний ориентир хаба, не WR · AUSA 2" Country Crush leaderboard top 220.4/132.5 (мастер; Myerscough 220.0; старое ~198 устарело)':
    'referencia interna del hub, no WR · AUSA 2" Country Crush leaderboard top 220.4/132.5 (máster; Myerscough 220.0; el viejo ~198 está desactualizado)',
  'внутренний ориентир хаба, не WR · SSE (Staniewicz) Anvil ≠ Rogue Anvil; AUSA Rogue Anvil leaderboard top 117.9/90.7 (лидерборда SSE Anvil не найдено)':
    'referencia interna del hub, no WR · SSE (Staniewicz) Anvil ≠ Rogue Anvil; AUSA Rogue Anvil leaderboard top 117.9/90.7 (no se encontró leaderboard de SSE Anvil)',
  'внутренний ориентир хаба, не WR · IronMind poundage No.3 = 280 lb ≈ 127.0 кг (оценка, не замер)':
    'referencia interna del hub, no WR · IronMind poundage No.3 = 280 lb ≈ 127.0 kg (estimación, no medición)',
  'Замерь размах кисти — цена толстого грифа зависит от руки':
    'Mide la envergadura de tu mano — el costo de la barra gruesa depende de la mano',
  'Размах <20 см — RT 60 мм / Saxon дорогие, щипок и Hub дешевле':
    'Envergadura <20 cm — RT 60 mm / Saxon caros, pinza y Hub más baratos',
  'Размах >23 см — толстый гриф сидит, проверяй щипок и Hub':
    'Envergadura >23 cm — la barra gruesa encaja, revisa pinza y Hub',
  'Рука средняя — скидок на антропометрию нет, бьём по силе':
    'Mano media — sin descuentos por antropometría, a entrenar fuerza',
  'Короткие пальцы относительно ладони — открытый хват дороже закрытого':
    'Dedos cortos respecto a la palma — el agarre abierto es más caro que el cerrado',
  'Hub малой рукой: следи за 5 подушечками на базе, не уходи в «ручку»':
    'Hub con mano pequeña: vigila las 5 yemas en la base, no te vayas al «pomo»',
  'Короткий большой — широкий щипок дороже, сужай постановку':
    'Pulgar corto — la pinza ancha es más cara, estrecha la colocación',
  'Условия чистые — замер идёт в зачёт': 'Condiciones limpias — la medición cuenta',
  'Версия RT неизвестна — на рекордных весах вращение версий V1/V2 гуляет (замер тренировочный)':
    'Versión de RT desconocida — con pesos récord el giro de las versiones V1/V2 varía (medición de entrenamiento)',
  'RT V1 — на рекордах крутится иначе, чем V3 (замер тренировочный)':
    'RT V1 — en récords gira distinto que V3 (medición de entrenamiento)',
  'RT V2 — на рекордах крутится иначе, чем V3 (замер тренировочный)':
    'RT V2 — en récords gira distinto que V3 (medición de entrenamiento)',
  'Диски не калиброваны — вес спорный (AUSA: калиброванные или взвешенные)':
    'Discos sin calibrar — el peso es discutible (AUSA: calibrados o pesados)',
  'Жидкий мел — запрещён IronMind, замер тренировочный':
    'Magnesio líquido — prohibido por IronMind, medición de entrenamiento',
  'Холодный зал/снаряд — хват плывёт раньше силы': 'Gimnasio/implemento frío — el agarre flota antes que la fuerza',
  'Все попытки сорваны — занизить opener до 85%.': 'Todos los intentos fallidos — baja el opener al 85 %.',
  'ХВАТ И СНАРЯДЫ': 'AGARRE E IMPLEMENTOS',
  'Дисциплины:': 'Disciplinas:',
  отметка: 'marca',
  ок: 'ok',
  проблема: 'problema',
  'Выбрано в 3D': 'Elegido en 3D',
  'Элита: {0}% WR.': 'Élite: {0}% WR.',
  'Соревновательный уровень: {0}% WR.': 'Nivel competitivo: {0}% WR.',
  'База: {0}% WR — работать opener.': 'Base: {0}% WR — trabaja el opener.',
  'Элита: {0}% ориентира.': 'Élite: {0}% de referencia.',
  'Соревновательный уровень: {0}% ориентира.': 'Nivel competitivo: {0}% de referencia.',
  'База: {0}% ориентира — работать opener.': 'Base: {0}% de referencia — trabaja el opener.',
  'Оба холда низкие (макс {0}с, 70% {1}с) — база хвата не набита, объём холдов':
    'Ambos sostenes son bajos (máx {0} s, 70 % {1} s) — la base de agarre está sin construir, añade volumen de sostenes',
  'Пик плывёт (макс {0}с), база держит ({1}с) — бей макс-серии и синглы':
    'El pico flota (máx {0} s), la base aguanta ({1} s) — golpea series máximas y singles',
  'Пик есть ({0}с), 70% сыплется ({1}с) — длинные холды 30–60с и carries':
    'El pico está ({0} s), el 70 % se cae ({1} s) — sostenes largos de 30–60 s y carries',
  'Кривая целая (макс {0}с, 70% {1}с) — держи волну, рви пик':
    'Curva entera (máx {0} s, 70 % {1} s) — mantén la ola, rompe el pico',
  'Особенности раздела': 'Características de la sección',
  "🧊 Скрыть 3D-мышцы хвата": "🧊 Ocultar músculos de agarre 3D",
  "🧊 3D-визуализатор мышц хвата": "🧊 Visualizador 3D de músculos de agarre",
  "🧬 3D-разбор упражнения": "🧬 Análisis 3D del ejercicio",
  "Загрузка 3D-визуализатора мышц хвата…": "Cargando visualizador 3D de músculos de agarre…",
  "АРМЛИФТИНГ · 3D-ХВАТ": "ARMLIFTING · AGARRE 3D",
};

export default DICT;
