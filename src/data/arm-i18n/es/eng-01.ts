/** ARM ES словарь — партиция eng-01. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  новичок: 'principiante',
  средний: 'intermedio',
  продвинутый: 'avanzado',
  'на курсе': 'en ciclo',
  накопление: 'acumulación',
  интенсификация: 'intensificación',
  делод: 'descarga',
  пик: 'pico',
  умеренная: 'moderada',
  тяжёлая: 'pesada',
  стрессовая: 'estrés',
  тяжёлый: 'pesado',
  'памп/объёмный': 'bombeo/volumen',
  технический: 'técnica',
  'лёгкий/восстановительный': 'ligero/recuperación',
  основное: 'principal',
  аксессуар: 'accesorio',
  согнута: 'flexionada',
  нейтральна: 'neutra',
  разогнута: 'extendida',
  пронация: 'pronación',
  супинация: 'supinación',
  нейтрально: 'neutro',
  'к мизинцу': 'hacia el meñique',
  'к середине': 'hacia el centro',
  'к большому пальцу': 'hacia el pulgar',
  'свой вес': 'peso corporal',
  'снаряд/инструмент': 'implemento/herramienta',
  'резина/эспандер': 'goma/expansor',
  изометрия: 'isometría',
  'внешнее отягощение': 'carga externa',
  'авто (по ставке/блокам)': 'auto (por tasa/bloques)',
  'линейная (%/нед)': 'lineal (%/sem)',
  'double progression (повторы в блоке, вес между блоками)':
    'double progression (repeticiones en el bloque, peso entre bloques)',
  'wave (тяжёлая/средняя/лёгкая недели)': 'wave (semanas pesada/moderada/ligera)',
  'по RPE/RIR': 'por RPE/RIR',
  'смешанная по неделям': 'mixta por semanas',
  'объём, техника и адаптация сухожилий': 'volumen, técnica y adaptación de tendones',
  'интенсивность и дожим слабых точек': 'intensidad y cierre de puntos débiles',
  'восстановление и суперкомпенсация': 'recuperación y supercompensación',
  'свежесть и специфика перед стартом': 'frescura y especificidad antes del inicio',
  'тяжёлая работа за столом: старт, удержание, специфичные векторы':
    'trabajo pesado en la mesa: inicio, mantenimiento, vectores específicos',
  'техника за столом: постановка хвата, углы, старты без отказа':
    'técnica en la mesa: colocación del agarre, ángulos, inicios sin fallo',
  'стол с акцентом на cup: закрутка и удержание кисти': 'mesa con enfoque en cup: giro y mantenimiento de muñeca',
  'стол с акцентом на пронацию: топролл-вектор и линия кисти':
    'mesa con enfoque en pronación: vector de toproll y línea de muñeca',
  'стол с акцентом на супинацию: hook-зацеп и тяга': 'mesa con enfoque en supinación: enganche hook y tirón',
  'тяжёлый хват: поддержка, щипок, дробление': 'agarre pesado: soporte, pinza, aplastamiento',
  'хват-поддержка и выносливость удержания': 'agarre de soporte y resistencia de mantenimiento',
  'щипковый хват (pinch) и большой палец': 'agarre de pinza (pinch) y pulgar',
  'хват-дробление (crush) и эспандеры': 'agarre de aplastamiento (crush) y expansores',
  'хаб (Hub) и щипковая сила': 'hub (Hub) y fuerza de pinza',
  'сгибатели локтя и брахиалис (молот)': 'flexores del codo y braquial (martillo)',
  'поддержка: база и вспомогательный объём': 'soporte: base y volumen auxiliar',
  'боковое давление (side pressure)': 'presión lateral (side pressure)',
  'тяга на себя (back pressure)': 'tirón hacia sí (back pressure)',
  'полная рука: стол + хват + поддержка': 'brazo completo: mesa + agarre + soporte',
  'база армрестлинга': 'base de pulso',
  'база армлифтинга': 'base de armlifting',
  'гибридная сессия (армрестлинг + армлифтинг)': 'sesión híbrida (pulso + armlifting)',
  'восстановительная сессия': 'sesión de recuperación',
  'ноги/кор — якорь для плечевого пояса и ЦНС': 'piernas/core — ancla para la cintura escapular y el SNC',
  'Практика ArmProgress (Level 5): повышать вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.':
    'Práctica ArmProgress (Level 5): subir el peso cuando todas las series en el límite superior de repeticiones con RIR 1–2 se completan dos sesiones seguidas.',
  'мышца не указана': 'músculo no indicado',
  'не указана': 'no indicada',
  'не указан': 'no indicado',
  сессия: 'sesión',
  'методика ARM (arm-methodology.ts)': 'metodología ARM (arm-methodology.ts)',
  'практика/эвристика проекта; уровни доказательности — в принципах':
    'práctica/heurística del proyecto; niveles de evidencia — en los principios',
  авто: 'auto',
  'Double progression: повторы +1/нед в блоке (до +3), вес +2.5% между блоками; RIR держит цель.':
    'Double progression: repeticiones +1/sem en el bloque (hasta +3), peso +2.5% entre bloques; RIR mantiene el objetivo.',
  'Wave: тяжёлая/средняя/лёгкая недели внутри блока (+1.5% базы за блок); RIR держит цель.':
    'Wave: semanas pesada/moderada/ligera dentro del bloque (+1.5% de base por bloque); RIR mantiene el objetivo.',
  'Прогрессия по RPE/RIR: вес подбирается под целевой RIR, а не по фиксированной ставке.':
    'Progresión por RPE/RIR: el peso se elige para el RIR objetivo, no por una tasa fija.',
  'Top set + backoff: тяжёлый верхний подход и облегчённые подходы после него.':
    'Top set + backoff: una serie superior pesada y series más ligeras después.',
  'Смешанная прогрессия по неделям: волна объёма/интенсивности задаётся планом.':
    'Progresión mixta por semanas: la onda de volumen/intensidad la marca el plan.',
  'Линейная прогрессия: +{0}%/нед к весу (ставка из входа; кросс-мезо — по правилам плана).':
    'Progresión lineal: +{0}%/sem al peso (tasa de la entrada; cruce de mesos — según reglas del plan).',
  'Прогрессия авто: явная ставка %/нед не задана — вес не растёт автоматически, ориентир — RIR/блоки.':
    'Progresión auto: no se indicó tasa %/sem explícita — el peso no sube automáticamente; la referencia es RIR/bloques.',
  'Прогрессия: стиль «{0}»; вес и повторы меняются по правилам плана.':
    'Progresión: estilo «{0}»; peso y repeticiones cambian según las reglas del plan.',
  'Блок {0}': 'Bloque {0}',
  'рабочий вес {0} кг (от workMax/расчёта; ориентир — см. объяснения упражнений)':
    'peso de trabajo {0} kg (desde workMax/cálculo; referencia — ver explicaciones de ejercicios)',
  'положительные веса не заданы — нагрузка по RIR/времени либо вес-ориентир':
    'no hay pesos positivos definidos — carga por RIR/tiempo o peso de referencia',
  '{0}; на упражнение {1}': '{0}; por ejercicio {1}',
  'упражнения/подходы не заданы': 'ejercicios/series no indicados',
  'изометрия/холд по времени': 'isometría/sostén por tiempo',
  'повторы не заданы': 'repeticiones no indicadas',
  'RIR не задан': 'RIR no indicado',
  '{0} с': '{0} s',
  'отдых не задан (по самочувствию)': 'descanso no indicado (según sensaciones)',
  'темп {0}': 'tempo {0}',
  'без акцента на темп': 'sin énfasis en el tempo',
  'холд {0} с': 'isometría {0} s',
  'изометрия (холд по времени)': 'isometría (sostén por tiempo)',
  'без холдов': 'sin isometrías',
  '{0} кг': '{0} kg',
  '{0}–{1} кг': '{0}–{1} kg',
  'снаряд/свой вес': 'implemento/peso corporal',
  'без кг: {0} — нагрузка по RIR/времени (килограммы для этого снаряда не задаются)':
    'sin kg: {0} — carga por RIR/tiempo (no se definen kilogramos para este implemento)',
  'без кг ({0}, по RIR/времени)': 'sin kg ({0}, por RIR/tiempo)',
  'workMax упражнения': 'workMax del ejercicio',
  'workMax мышцы': 'workMax del músculo',
  'workMax/бенчмарк не передан': 'workMax/marcador no enviado',
  'workMax не указан в снимке, но калибровка есть — пересоберите после ввода':
    'workMax no indicado en la instantánea, pero hay calibración — reconstruye tras introducir datos',
  'workMax не указан в снимке, есть бенчмарк — проверьте расчёт':
    'workMax no indicado en la instantánea, hay marcador — revisa el cálculo',
  'workMax не указан в снимке, есть прошлый план — проверьте кросс-мезо':
    'workMax no indicado en la instantánea, hay plan anterior — revisa el cruce de mesos',
  'вес не задан (0 кг): {0} — ориентир по RIR (оценка/estimate)':
    'peso no definido (0 kg): {0} — referencia por RIR (estimación)',
  'вес-ориентир (оценка/estimate)': 'peso de referencia (estimación)',
  'вес {0} ≈ {1} {2} кг{3}': 'peso {0} ≈ {1} {2} kg{3}',
  '{0} — пометка «вес ориентир»: сверьте workMax (оценка/estimate)':
    '{0} — marca «peso de referencia»: verifica workMax (estimación)',
  '{0} (≈{1} workMax, ориентир)': '{0} (≈{1} workMax, referencia)',
  '{0} (расчёт от workMax, не замер 1RM)': '{0} (cálculo desde workMax, no una medición de 1RM)',
  'workMax не задан — ориентир по RIR': 'workMax no definido — referencia por RIR',
  'workMax в снимке не указан, калибровка есть — пересоберите план после ввода':
    'workMax no indicado en la instantánea, hay calibración — reconstruye el plan tras introducir datos',
  'workMax в снимке не указан, есть бенчмарк — проверьте расчёт':
    'workMax no indicado en la instantánea, hay marcador — revisa el cálculo',
  'workMax в снимке не указан, есть прошлый план — проверьте кросс-мезо':
    'workMax no indicado en la instantánea, hay plan anterior — revisa el cruce de mesos',
  'вес {0} — {1} (оценка/estimate, не калибровано)': 'peso {0} — {1} (estimación, sin calibrar)',
  '{0} (оценка/estimate)': '{0} (estimación)',
  'упражнения не заданы — вес не рассчитывается': 'ejercicios no indicados — el peso no se calcula',
  'нет положительных весов': 'no hay pesos positivos',
  '{0} — расчёт от workMax/бенчмарка': '{0} — cálculo desde workMax/marcador',
  '{0} — ориентир (оценка/estimate)': '{0} — referencia (estimación)',
  '{0} — без кг (по RIR/времени)': '{0} — sin kg (por RIR/tiempo)',
  'диапазон весов: {0}; {1}': 'rango de pesos: {0}; {1}',
  'Нет оборудования или упражнение недоступно': 'Sin equipamiento o ejercicio no disponible',
  'вариант той же мышцы/семьи из каталога ARM под доступный инвентарь':
    'variante del mismo músculo/familia del catálogo ARM para el equipamiento disponible',
  'снизить рабочий вес и работать по RIR без отказа': 'bajar el peso de trabajo y trabajar por RIR sin fallo',
  'подбор по доступному инвентарю; подробности — в объяснении упражнения':
    'selección por equipamiento disponible; detalles en la explicación del ejercicio',
  'Острая боль, красный флаг или травма': 'Dolor agudo, bandera roja o lesión',
  'остановить упражнение': 'detener el ejercicio',
  'обратиться к врачу; план не является медицинским назначением':
    'consultar al médico; el plan no es una prescripción médica',
  'правило практики, не диагноз': 'regla de práctica, no un diagnóstico',
  'Начинать тяжёлую работу без разминки 10–15 минут.': 'Empezar el trabajo pesado sin 10–15 minutos de calentamiento.',
  'Гнать вес раньше, чем закрыты верхние повторы с целевым RIR.':
    'Perseguir peso antes de completar las repeticiones superiores con el RIR objetivo.',
  'Игнорировать боль и красные флаги готовности.': 'Ignorar el dolor y las banderas rojas de preparación.',
  'Начинать с разминки/подготовки кисти и локтя.': 'Empezar con calentamiento/preparación de muñeca y codo.',
  'Держать целевой RIR и не превращать рабочие подходы в отказные.':
    'Mantener el RIR objetivo y no convertir las series de trabajo en series al fallo.',
  'Сверять боль и готовность с чек-инами; при красных флагах — врач.':
    'Contrastar dolor y preparación con los check-ins; con banderas rojas — médico.',
  'локоть {0}°': 'codo {0}°',
  'кисть {0}': 'muñeca {0}',
  'предплечье: {0}': 'antebrazo: {0}',
  'направление {0}': 'dirección {0}',
  'Рабочий угол: {0}.': 'Ángulo de trabajo: {0}.',
  'выбрано из каталога ARM под цель/паттерн': 'elegido del catálogo ARM para el objetivo/patrón',
  'добавлено финализатором для MEV-floor': 'añadido por el finalizador para el MEV floor',
  'добавлено финализатором для частоты 2×/нед': 'añadido por el finalizador para frecuencia 2×/sem',
  'добавлено для баланса пронация/супинация': 'añadido para el equilibrio pronación/supinación',
  'добавлено для баланса сгибатели/разгибатели': 'añadido para el equilibrio flexores/extensores',
  'добавлено для добора времени за столом': 'añadido para completar el tiempo en la mesa',
  'добавлено для покрытия хвата': 'añadido para cubrir el agarre',
  'добавлено для CoC-покрытия': 'añadido para cobertura CoC',
  'вставлено тест-неделей (калибровка/тест)': 'insertado por la semana de test (calibración/test)',
  'добавлено финализатором ({0})': 'añadido por el finalizador ({0})',
  'источник в плане: {0}': 'origen en el plan: {0}',
  упражнение: 'ejercicio',
  стол: 'mesa',
  диагностика: 'diagnóstico',
  'Стиль плана: {0}.': 'Estilo del plan: {0}.',
  'В делод-неделе вес не повышаем — держим технику и RIR.':
    'En la semana de descarga no subimos el peso — mantenemos técnica y RIR.',
  'В пик/тейпер вес не повышаем — свежесть и техника.': 'En pico/taper no subimos el peso — frescura y técnica.',
  техника: 'técnica',
  'День техники: вес ~60% (практика плана), фокус на координации.':
    'Día de técnica: peso ~60% (práctica del plan), enfoque en coordinación.',
  памп: 'bombeo',
  'Памп-день: умеренный вес и контроль повторов.': 'Día de bombeo: peso moderado y control de repeticiones.',
  'Для изометрии прогрессия — по времени холда/весу, а не по повторам (практика).':
    'En isometría la progresión es por tiempo de sostén/peso, no por repeticiones (práctica).',
  'сплит не указан': 'split no indicado',
  тейпер: 'taper',
  'Н{0}: {1}': 'S{0}: {1}',
  '{0} (нед. {1}–{2}{3})': '{0} (sem {1}–{2}{3})',
  'блоки не заданы': 'bloques no indicados',
  'режим faithful (точно по программе)': 'modo faithful (exactamente según el programa)',
  'режим adapt (адаптация под вход)': 'modo adapt (adaptación a la entrada)',
  'режим адаптации не указан': 'modo de adaptación no indicado',
  'Путь готовой программы{0}: {1}.': 'Ruta de programa listo{0}: {1}.',
  'Путь генерации по данным (Path B): структура собрана под цель, уровень, ограничения и доступное время.':
    'Ruta de generación por datos (Path B): la estructura se arma para el objetivo, nivel, restricciones y tiempo disponible.',
  'Режим объяснений/планировщика: {0}.': 'Modo de explicaciones/planificador: {0}.',
  'Целевые недельные сеты (ориентир/эвристика): {0}{1}.': 'Series semanales objetivo (referencia/heurística): {0}{1}.',
  'Целевые недельные сеты в plan.volumeTargets не заданы.':
    'Series semanales objetivo no definidas en plan.volumeTargets.',
  '{0} плана': '{0} del plan',
  'травмы/ограничения: {0}': 'lesiones/restricciones: {0}',
  'боль-монитор передан': 'monitor de dolor enviado',
  'готовность: {0}': 'preparación: {0}',
  'возврат к нагрузке': 'retorno a la carga',
  'PED-контекст (без назначений)': 'contexto PED (sin prescripciones)',
  'Безопасность: {0}.': 'Seguridad: {0}.',
  'Активных ограничений безопасности во входе нет — действуют общие правила контроля (боль, RIR, сухожилия).':
    'No hay restricciones de seguridad activas en la entrada — rigen las reglas generales de control (dolor, RIR, tendones).',
  'План на {0}: цель «{1}», уровень «{2}», техника «{3}».':
    'Plan para {0}: objetivo «{1}», nivel «{2}», técnica «{3}».',
  'Сплит: {0}{1}; стиль прогрессии: {2}.': 'Split: {0}{1}; estilo de progresión: {2}.',
  'Контекст: дисциплина «{0}», цель «{1}», уровень «{2}», техника «{3}», недель: {4}, дней/нед: {5}, сплит «{6}».':
    'Contexto: disciplina «{0}», objetivo «{1}», nivel «{2}», técnica «{3}», semanas: {4}, días/sem: {5}, split «{6}».',
  'Структура: фазы {0}; блоки: {1}. Мезоциклы и недели объясняются отдельными карточками.':
    'Estructura: fases {0}; bloques: {1}. Los mesociclos y las semanas se explican en tarjetas aparte.',
  'Объём/нагрузка: {0} упражнений, {1} в плане; {2}.': 'Volumen/carga: {0} ejercicios, {1} en el plan; {2}.',
  'Стиль/техника: {0}{1}{2}{3}{4}{5}.': 'Estilo/técnica: {0}{1}{2}{3}{4}{5}.',
  'Честность: числа объёмов/процентов и лимиты — практика и эвристика проекта, а не медицинская норма; источники и уровни — в объяснении «Источники».':
    'Honestidad: los números de volumen/porcentajes y los límites son práctica y heurística del proyecto, no una norma médica; fuentes y niveles — en la explicación «Fuentes».',
  'Дисциплина: {0}; цель: {1}; уровень: {2}; техника: {3}.':
    'Disciplina: {0}; objetivo: {1}; nivel: {2}; técnica: {3}.',
  'Формат: {0}; дней/нед: {1}; сплит: {2}.': 'Formato: {0}; días/sem: {1}; split: {2}.',
  'Фазы: {0}.': 'Fases: {0}.',
  'Прогрессия: {0} — {1}': 'Progresión: {0} — {1}',
  'Слабые точки: {0}{1}.': 'Puntos débiles: {0}{1}.',
  'Цель «{0}» задаёт фазы и объёмы: {1}.': 'El objetivo «{0}» marca las fases y volúmenes: {1}.',
  'Уровень «{0}» определяет лимиты объёма/сухожилий и допустимую сложность.':
    'El nivel «{0}» determina los límites de volumen/tendones y la complejidad permitida.',
  'Техника «{0}» влияет на подбор упражнений и углов.':
    'La técnica «{0}» influye en la selección de ejercicios y ángulos.',
  'Сплит «{0}» выбран под {1}.': 'El split «{0}» se eligió para {1}.',
  'Слабые точки ({0}) учитываются в приоритетах объёма.':
    'Los puntos débiles ({0}) se tienen en cuenta en las prioridades de volumen.',
  'Слабые точки не заданы — распределение по цели и уровню.':
    'Puntos débiles no indicados — distribución por objetivo y nivel.',
  'Почему такой план': 'Por qué este plan',
  'вес: {0}': 'peso: {0}',
  'Перегруз сухожилий/локтя при раннем добавлении веса — держите RIR-коридор и следите за болью.':
    'Sobrecarga de tendones/codo al añadir peso demasiado pronto — mantén el corredor de RIR y vigila el dolor.',
  'При острой боли план не заменяет врача — остановитесь и обратитесь к специалисту.':
    'Con dolor agudo el plan no sustituye al médico — detente y consulta a un especialista.',
  '{0}: цель {1} {2}/нед · MEV {3} · MAV {4} · MRV {5}{6} — ориентир/эвристика':
    '{0}: objetivo {1} {2}/sem · MEV {3} · MAV {4} · MRV {5}{6} — referencia/heurística',
  'недели не заданы': 'semanas no indicadas',
  'множитель восстановления ×{0}': 'multiplicador de recuperación ×{0}',
  'лаб-множитель MRV ×{0}': 'multiplicador de laboratorio MRV ×{0}',
  'лаб-предупреждения: {0}': 'avisos de laboratorio: {0}',
  'PED-контекст (множитель объёма, без назначений)': 'contexto PED (multiplicador de volumen, sin prescripciones)',
  'сон {0} ч': 'sueño {0} h',
  'HRV {0} мс': 'HRV {0} ms',
  'стресс {0}': 'estrés {0}',
  'MRV по мышцам пересчитан ({0} групп)': 'MRV por músculos recalculado ({0} grupos)',
  'лимит сессии {0} мин': 'límite de sesión {0} min',
  'недельный сухожильный бюджет учтён': 'presupuesto semanal de tendones tenido en cuenta',
  'явных ограничителей во входе нет — действуют базовые лимиты уровня, времени и сухожилий':
    'no hay limitadores explícitos en la entrada — rigen los límites base de nivel, tiempo y tendones',
  'Объём и интенсивность: {0}, всего {1} в плане; цифры — практика/эвристика, не медицинская норма.':
    'Volumen e intensidad: {0}, total {1} en el plan; las cifras son práctica/heurística, no una norma médica.',
  'Недельные целевые сеты (из plan.volumeTargets): {0}.': 'Series semanales objetivo (de plan.volumeTargets): {0}.',
  'Фактический объём плана: {0}; по неделям: {1}.': 'Volumen real del plan: {0}; por semanas: {1}.',
  'Что ограничило объём: {0}.': 'Qué limitó el volumen: {0}.',
  'Нагрузка: {0}; RIR-коридор: {1}.': 'Carga: {0}; corredor de RIR: {1}.',
  'MEV/MAV/MRV в движке — ориентиры (практика/эвристика). В методологии объём опирается на обзор/мета-регрессии, но конкретные числа для армрестлинга не являются РКИ-нормой.':
    'MEV/MAV/MRV en el motor son referencias (práctica/heurística). En la metodología el volumen se apoya en una revisión/meta-regresiones, pero las cifras concretas para pulso no son una norma de ECA.',
  'Объём и интенсивность: откуда цифры': 'Volumen e intensidad: de dónde salen las cifras',
  'Факт по неделям: {0}.': 'Reales por semanas: {0}.',
  'Ограничители: {0}.': 'Limitadores: {0}.',
  'RIR/RPE: {0} (ориентир, не норма).': 'RIR/RPE: {0} (referencia, no norma).',
  'Цель «{0}» задаёт стартовую цель объёма (MEV/MAV/MRV).':
    'El objetivo «{0}» marca el objetivo inicial de volumen (MEV/MAV/MRV).',
  'Уровень «{0}» определяет базовые MEV/MAV/MRV и сухожильный лимит.':
    'El nivel «{0}» determina los MEV/MAV/MRV base y el límite de tendones.',
  'Учтено: {0}.': 'Tenido en cuenta: {0}.',
  'Объём по неделям: {0}. Стиль: {1}': 'Volumen por semanas: {0}. Estilo: {1}',
  'Превышение MRV не даёт бонуса: рост объёма без восстановления повышает риск перегруза (практика).':
    'Superar el MRV no da bonus: crecer en volumen sin recuperación aumenta el riesgo de sobrecarga (práctica).',
  'Сухожилия адаптируются медленнее мышц — резкий рост объёма/веса рискован (практика/эвристика).':
    'Los tendones se adaptan más lento que los músculos — un aumento brusco de volumen/peso es riesgoso (práctica/heurística).',
  'Добавлять сеты «на всякий случай» сверх MRV.': 'Añadir series «por si acaso» por encima del MRV.',
  'Считать MEV/MAV/MRV медицинской нормой, а не ориентиром.':
    'Tomar MEV/MAV/MRV como norma médica y no como referencia.',
  'Игнорировать сон/готовность при росте объёма.': 'Ignorar sueño/preparación al subir el volumen.',
  'Сверяйте недельный объём по мышцам с целями MEV/MAV/MRV.':
    'Contrasta el volumen semanal por músculo con los objetivos MEV/MAV/MRV.',
  'Держите RIR-коридор и следите за болью в локте/плече.':
    'Mantén el corredor de RIR y vigila el dolor de codo/hombro.',
  'Меняйте объём по чек-инам и факту, а не по ощущению «мало».':
    'Cambia el volumen según check-ins y reales, no por la sensación de «poco».',
  исключено: 'excluido',
  'объём {0}%': 'volumen {0}%',
  'вес {0}%': 'peso {0}%',
  'повторы ≤ {0}': 'repeticiones ≤ {0}',
  'Травма/ограничение: {0}.': 'Lesión/restricción: {0}.',
  'Травмы/ограничения во входе не заданы.': 'Lesiones/restricciones no indicadas en la entrada.',
  'Боль-монитор 24/48 ч передан — вердикт учтён в плане и строках rationale (правило прогрессии, не диагноз).':
    'Monitor de dolor 24/48 h enviado — el veredicto se tiene en cuenta en el plan y las líneas de rationale (regla de progresión, no diagnóstico).',
  'Готовность: {0}{1}.': 'Preparación: {0}{1}.',
  'Авторегуляция готовности: статус {0}, объём ×{1}, RIR +{2}, применено: {3}.':
    'Autorregulación de preparación: estado {0}, volumen ×{1}, RIR +{2}, aplicado: {3}.',
  'Возврат к нагрузке ({0}): вес ≤ {1}% workMax, RIR ≥ {2}, холд ≤ {3} с (практика/эвристика, не назначение).':
    'Retorno a la carga ({0}): peso ≤ {1}% workMax, RIR ≥ {2}, isometría ≤ {3} s (práctica/heurística, no prescripción).',
  'Возраст {0}: подростковый режим — осторожность, без отказов/максимумов (практика).':
    'Edad {0}: modo adolescente — precaución, sin fallos/máximos (práctica).',
  'Возраст {0}: masters-контур — более частый делод/контроль сухожилий (практика).':
    'Edad {0}: circuito masters — descarga más frecuente/control de tendones (práctica).',
  'PED-контекст: фаза «{0}» — учитывается только как фактор восстановления/объёма, без доз и схем; см. дисклеймер.':
    'Contexto PED: fase «{0}» — se tiene en cuenta solo como factor de recuperación/volumen, sin dosis ni esquemas; ver descargo de responsabilidad.',
  'Чек-ины: {0} шт. (боль/вес/сон/энергия учитываются).':
    'Check-ins: {0} (dolor/peso/sueño/energía se tienen en cuenta).',
  'ACWR danger: {0} — объём снижен в первые недели (практика).':
    'ACWR danger: {0} — volumen reducido en las primeras semanas (práctica).',
  'Активных safety-overrides нет — план собран по базовой методике и общим гейтам.':
    'No hay safety-overrides activos — el plan se arma según la metodología base y las compuertas generales.',
  'Безопасность: применены гейты ({0}) — травмы, боль, готовность, возврат, сухожилия и PED-контекст учитываются как практика.':
    'Seguridad: compuertas aplicadas ({0}) — lesiones, dolor, preparación, retorno, tendones y contexto PED se tienen en cuenta como práctica.',
  'Безопасность: активных ограничений во входе нет; действуют общие правила контроля боли, RIR и сухожилий.':
    'Seguridad: no hay restricciones activas en la entrada; rigen las reglas generales de control de dolor, RIR y tendones.',
  'Гейты безопасности (все — правила практики/эвристики проекта, не медицинское назначение и не диагноз):':
    'Compuertas de seguridad (todas son reglas de práctica/heurística del proyecto, no una prescripción médica ni un diagnóstico):',
  'Что запрещено/заменено: при травме/боли упражнения и объём ограничиваются или заменяются; при острой боли и красных флагах тренировочный план не применяется — сначала врач.':
    'Qué está prohibido/reemplazado: con lesión/dolor los ejercicios y el volumen se limitan o reemplazan; con dolor agudo y banderas rojas el plan de entrenamiento no se aplica — primero el médico.',
  'Безопасность: какие гейты применены': 'Seguridad: qué compuertas se aplicaron',
  'Гейты применяются до/во время сборки плана и отражаются в упражнениях и неделях.':
    'Las compuertas se aplican antes/durante la construcción del plan y se reflejan en ejercicios y semanas.',
  'Во входе есть активные факторы безопасности — они перечислены в пунктах выше.':
    'Hay factores de seguridad activos en la entrada — están listados en los puntos de arriba.',
  'Во входе нет активных факторов — действуют общие правила.':
    'No hay factores activos en la entrada — rigen las reglas generales.',
  'При острой боли/травме план не является медицинским назначением: остановиться и обратиться к врачу.':
    'Con dolor agudo/lesión el plan no es una prescripción médica: detenerse y consultar al médico.',
  'При красной готовности/боли первая неделя может стать разгрузочной (практика авторегуляции). {0}':
    'Con preparación roja/dolor la primera semana puede ser de descarga (práctica de autorregulación). {0}',
  'Острая боль или красный флаг': 'Dolor agudo o bandera roja',
  'остановить тренировку': 'detener el entrenamiento',
  'обратиться к врачу; план не медицинское назначение': 'consultar al médico; el plan no es una prescripción médica',
  'red flag → сначала врач': 'red flag → primero el médico',
  'Возврат после перерыва/травмы': 'Retorno tras una pausa/lesión',
  'начать с фазы возврата к нагрузке (границы веса/RIR/холда)':
    'empezar con la fase de retorno a la carga (límites de peso/RIR/isometría)',
  'не возвращать прежние веса сразу': 'no volver a los pesos anteriores de inmediato',
  'верхние границы — практика/эвристика, допуск — врач':
    'los límites superiores son práctica/heurística, el alta — médico',
  'Игнорирование боли и красной готовности ведёт к перегрузу сухожилий/локтя (практика).':
    'Ignorar el dolor y la preparación roja lleva a sobrecarga de tendones/codo (práctica).',
  'Острая боль, травма или перелом — стоп и врач; план не заменяет диагностику и лечение.':
    'Dolor agudo, lesión o fractura — alto y médico; el plan no sustituye el diagnóstico y el tratamiento.',
  'Тренироваться «через боль» и игнорировать чек-ины.': 'Entrenar «a través del dolor» e ignorar los check-ins.',
  'Возвращаться к прежним весам сразу после перерыва.': 'Volver a los pesos anteriores justo después de una pausa.',
  'Считать PED-контекст поводом повышать объём без восстановления.':
    'Tomar el contexto PED como motivo para subir el volumen sin recuperación.',
  'Отслеживать боль локтя/плеча/кисти в чек-инах и боль-мониторе.':
    'Seguir el dolor de codo/hombro/muñeca en los check-ins y el monitor de dolor.',
  'При красной готовности — разгрузочная неделя по плану (практика).':
    'Con preparación roja — semana de descarga según el plan (práctica).',
  'При острой боли или красных флагах — стоп и врач.': 'Con dolor agudo o banderas rojas — alto y médico.',
  'Калибровка: во входе {0} — проверьте пересчитанные веса workMax после ввода факта.':
    'Calibración: {0} en la entrada — revisa los pesos workMax recalculados tras introducir los reales.',
  'Калибровка: неделя 1 калибровочная — выполните тестовые подходы, введите факт и пересоберите план.':
    'Calibración: la semana 1 es de calibración — realiza las series de test, introduce los reales y reconstruye el plan.',
  'Калибровка: если веса — ориентиры, пройдите калибровку (тестовые подходы/холды) и пересоберите план.':
    'Calibración: si los pesos son referencias, completa la calibración (series/isometrías de test) y reconstruye el plan.',
  'Тест-неделя: запланирована каждые {0} {1} — вводите факт для сверки workMax.':
    'Semana de test: programada cada {0} {1} — introduce los reales para verificar workMax.',
  'Тест-неделя: выключена (testWeekEvery не задан) — можно включить для планового замера раз в мезоцикл.':
    'Semana de test: desactivada (testWeekEvery no definido) — se puede activar para una medición programada una vez por mesociclo.',
  'Чек-ины: {0} шт. — следите за трендом веса/сна/боли; боль локтя две недели подряд → разгрузка (правило практики).':
    'Check-ins: {0} — vigila la tendencia de peso/sueño/dolor; dolor de codo dos semanas seguidas → descarga (regla de práctica).',
  'Чек-ины: заполняйте недельный чек-ин (сон, энергия, боль) — это вход авторегуляции.':
    'Check-ins: completa el check-in semanal (sueño, energía, dolor) — es la entrada de la autorregulación.',
  'Боль-монитор: продолжайте отмечать боль 24/48 ч; вердикт stop/deload → разгрузка, red flag → врач.':
    'Monitor de dolor: sigue marcando el dolor 24/48 h; veredicto stop/deload → descarga, red flag → médico.',
  'Боль-монитор: при появлении боли локтя/плеча/кисти — включите отметки 24/48 ч.':
    'Monitor de dolor: cuando aparezca dolor de codo/hombro/muñeca — activa las marcas 24/48 h.',
  'Готовность сейчас: {0}; при красной — первая неделя разгрузочная (практика авторегуляции).':
    'Preparación ahora: {0}; si es roja — la primera semana es de descarga (práctica de autorregulación).',
  'Готовность: оценивайте сон/HRV/стресс перед тяжёлыми неделями.':
    'Preparación: evalúa sueño/HRV/estrés antes de las semanas pesadas.',
  'Следующий пересбор: по факту дневника/чек-инов или через мезоцикл; план не статичен.':
    'Siguiente reconstrucción: según los reales del diario/check-ins o tras un mesociclo; el plan no es estático.',
  'Что делать дальше: {0}; {1}.': 'Qué hacer ahora: {0}; {1}.',
  'Что делать дальше': 'Qué hacer ahora',
  'План — живая инструкция: без обратной связи (факт, чек-ины, боль, готовность) он не адаптируется.':
    'El plan es una instrucción viva: sin retroalimentación (reales, check-ins, dolor, preparación) no se adapta.',
  'Калибровка/тест-неделя убирают неопределённость весов-ориентиров.':
    'La calibración/semana de test eliminan la incertidumbre de los pesos de referencia.',
  'Боль и готовность — входы правил практики; при красных флагах — врач.':
    'Dolor y preparación son entradas de reglas de práctica; con banderas rojas — médico.',
  'Следующий шаг прогрессии: {0} Плюс контроль RIR, боли и чек-инов.':
    'Siguiente paso de progresión: {0} Más control de RIR, dolor y check-ins.',
  'Плато дольше мезоцикла или нет прогресса веса': 'Estancamiento más largo que un mesociclo o sin progreso de peso',
  'пересобрать план по факту дневника': 'reconstruir el plan con los reales del diario',
  'снизить объём/добавить делод': 'reducir volumen/añadir descarga',
  'проверить сон и питание': 'revisar sueño y nutrición',
  'честная диагностика вместо автоматического добавления объёма':
    'diagnóstico honesto en lugar de añadir volumen automáticamente',
  'Боль/красная готовность': 'Dolor/preparación roja',
  'снизить объём и добавить RIR': 'reducir volumen y añadir RIR',
  'сделать разгрузочную неделю': 'hacer una semana de descarga',
  'при острой боли — врач': 'con dolor agudo — médico',
  'правило практики': 'regla de práctica',
  'Без обратной связи план не адаптируется под факт и восстановление.':
    'Sin retroalimentación el plan no se adapta a los reales y a la recuperación.',
  'Пропуск калибровки оставляет веса-ориентиры неточными (оценка/estimate).':
    'Omitir la calibración deja los pesos de referencia imprecisos (estimación).',
  'Игнорирование боли/красной готовности ведёт к перегрузу (практика).':
    'Ignorar el dolor/la preparación roja lleva a sobrecarga (práctica).',
  'Не вводить факт и ждать, что план «как-нибудь» сработает.':
    'No introducir los reales y esperar que el plan «funcione de algún modo».',
  'Пересобирать план каждую неделю без причины.': 'Reconstruir el plan cada semana sin motivo.',
  'Пропускать чек-ины и боль-монитор.': 'Omitir los check-ins y el monitor de dolor.',
  'Заполняйте чек-ин и вводите факт по сессиям.': 'Completa el check-in e introduce los reales por sesión.',
  'Сверяйте прогресс с тест-неделей/калибровкой.': 'Contrasta el progreso con la semana de test/calibración.',
  'При красной готовности или боли — разгрузка, при red flag — врач.':
    'Con preparación roja o dolor — descarga, con red flag — médico.',
  'Источники и уровни: обзоры/метаанализы, РКИ, наблюдательные данные и практика; числа объёмов/лимитов движка — практика/эвристика проекта.':
    'Fuentes y niveles: revisiones/metaanálisis, ECA, datos observacionales y práctica; las cifras de volumen/límites del motor son práctica/heurística del proyecto.',
  'Каждое правило и каждое объяснение ссылается на источник либо честно помечено «практика»/«эвристика»; PMID/DOI взяты только из существующих модулей (arm-methodology.ts, arm-exercise-why.ts).':
    'Cada regla y cada explicación referencia una fuente o está marcada honestamente como «práctica»/«heurística»; PMID/DOI se toman solo de módulos existentes (arm-methodology.ts, arm-exercise-why.ts).',
  'Уровни различаются по дизайну и применимости: SR/MA и РКИ чаще из общей силовой подготовки, а не конкретно по армрестлингу; наблюдательные данные — про травмы и биомеханику ARM; практика/эвристика — про объёмы, лимиты и структуру плана.':
    'Los niveles difieren en diseño y aplicabilidad: SR/MA y ECA suelen venir de entrenamiento de fuerza general, no específicamente de pulso; los datos observacionales — sobre lesiones y biomecánica ARM; práctica/heurística — sobre volúmenes, límites y estructura del plan.',
  'Правила, отмеченные движком: {0}.': 'Reglas marcadas por el motor: {0}.',
  'Список применённых правил в generationMeta не передан.':
    'La lista de reglas aplicadas no se envió en generationMeta.',
  'Источники, уровни и честность': 'Fuentes, niveles y honestidad',
  'Каждое объяснение плана/недели/сессии/упражнения содержит поле sources и evidence.':
    'Cada explicación de plan/semana/sesión/ejercicio contiene el campo sources y evidence.',
  'Эвристики проекта (MEV/MAV/MRV, проценты, hook-cap, лимиты) не маскируются под исследования.':
    'Las heurísticas del proyecto (MEV/MAV/MRV, porcentajes, hook-cap, límites) no se disfrazan de investigación.',
  'При отсутствии прямого источника ставится practice/heuristic, а не выдуманный PMID/DOI.':
    'Sin fuente directa se pone practice/heuristic, no un PMID/DOI inventado.',
  'Источники различаются по дизайну и переносимости на армрестлинг: SR/MA и РКИ — не обязательно по ARM-популяции.':
    'Las fuentes difieren en diseño y transferibilidad al pulso: SR/MA y ECA no necesariamente son de la población ARM.',
  'Эвристики проекта — ориентиры, а не медицинская норма; решение по травме/здоровью — за врачом.':
    'Las heurísticas del proyecto son referencias, no una norma médica; la decisión sobre lesión/salud es del médico.',
  'Принимать числа эвристик за доказанную «норму».': 'Tomar las cifras de las heurísticas como una «norma» probada.',
  'Ссылаться на исследование без учёта его дизайна/популяции.': 'Citar un estudio sin considerar su diseño/población.',
  'Смотрите на evidence и sources рядом с утверждением.': 'Mira evidence y sources junto a la afirmación.',
  'Для практических чисел ищите пометку «практика/эвристика».':
    'Para cifras prácticas busca la marca «práctica/heurística».',
  'каталог ARM / практика (arm-exercise-why.ts)': 'catálogo ARM / práctica (arm-exercise-why.ts)',
  'техника и методика упражнений; источники — в записях упражнений':
    'técnica y metodología de ejercicios; fuentes — en las fichas de ejercicios',
  'цель блока не указана': 'objetivo del bloque no indicado',
  '{0}: {1}, {2} ({3}–{4}); цель — {5}.': '{0}: {1}, {2} ({3}–{4}); objetivo — {5}.',
  'Цель плана «{0}» → фаза {1}.': 'Objetivo del plan «{0}» → fase {1}.',
  'Уровень «{0}» и {1} определяют длину блока.': 'El nivel «{0}» y {1} determinan la longitud del bloque.',
  'Старт «{0}» ({1}) попадает в блок: неделя {2}.': 'El inicio «{0}» ({1}) cae en el bloque: semana {2}.',
  'Специализация: {0}.': 'Especialización: {0}.',
  'Разгрузочные недели: {0}.': 'Semanas de descarga: {0}.',
  'Тейпер/пик: {0}.': 'Taper/pico: {0}.',
  'Блок «{0}» (недели {1}–{2}, {3}): фазы {4}. Цель: {5}.':
    'Bloque «{0}» (semanas {1}–{2}, {3}): fases {4}. Objetivo: {5}.',
  'Почему этот блок: следует из цели «{0}», уровня «{1}» и календаря/готовности; {2}{3}стиль прогрессии — {4}.':
    'Por qué este bloque: se deriva del objetivo «{0}», nivel «{1}» y calendario/preparación; {2}{3}estilo de progresión — {4}.',
  'Что меняется к концу блока: {0}{1}прогрессия идёт по стилю «{2}»; недельные множители: {3}.':
    'Qué cambia al final del bloque: {0}{1}la progresión sigue el estilo «{2}»; multiplicadores semanales: {3}.',
  'Объём/нагрузка блока: {0} в {1} упражнениях; {2}.': 'Volumen/carga del bloque: {0} en {1} ejercicios; {2}.',
  'Стол/риски: режим стола по неделям — {0}; при боли/красной готовности блок корректируется (практика авторегуляции).':
    'Mesa/riesgos: modo de mesa por semanas — {0}; con dolor/preparación roja el bloque se corrige (práctica de autorregulación).',
  '{0} (нед. {1}–{2}) — {3}': '{0} (sem {1}–{2}) — {3}',
  'Блок: {0}; недели {1}–{2} ({3}).': 'Bloque: {0}; semanas {1}–{2} ({3}).',
  'Фазы: {0}; цель: {1}.': 'Fases: {0}; objetivo: {1}.',
  'Прогрессия: {0}{1}.': 'Progresión: {0}{1}.',
  'Делод: {0}; тейпер/пик: {1}.': 'Descarga: {0}; taper/pico: {1}.',
  'Стол по неделям: {0}.': 'Mesa por semanas: {0}.',
  'Объём: {0}; {1}.': 'Volumen: {0}; {1}.',
  'К концу блока: {0}{1}{2}; вес в этих неделях не повышается (практика).':
    'Al final del bloque: {0}{1}{2}; el peso no sube en estas semanas (práctica).',
  'Внутри блока: {0}': 'Dentro del bloque: {0}',
  'Меняются даты старта или длина цикла': 'Cambian las fechas de inicio o la duración del ciclo',
  'сдвинуть/сократить блок по календарю': 'desplazar/acortar el bloque según el calendario',
  'выбрать короткий/адаптивный тейпер (taper-model)': 'elegir un taper corto/adaptativo (taper-model)',
  'целостность фаз важнее точного числа недель':
    'la integridad de las fases importa más que el número exacto de semanas',
  'Боль/красная готовность посреди блока': 'Dolor/preparación roja a mitad del bloque',
  'добавить разгрузочную неделю': 'añadir una semana de descarga',
  'снизить объём блока и вернуться к фазе': 'reducir el volumen del bloque y volver a la fase',
  'практика авторегуляции, не диагноз': 'práctica de autorregulación, no diagnóstico',
  'Делод — не повод добавлять отказные подходы и лишний объём.':
    'La descarga no es motivo para añadir series al fallo y volumen extra.',
  'Тейпер/пик: не добавлять новые упражнения и PR — риск перегруза перед стартом.':
    'Taper/pico: no añadir ejercicios nuevos ni PR — riesgo de sobrecarga antes del inicio.',
  'В блоке есть стрессовая неделя стола — высокий риск для локтя/сухожилий, следить за болью.':
    'El bloque tiene una semana de mesa de estrés — alto riesgo para codo/tendones, vigilar el dolor.',
  'Острая боль — остановиться и обратиться к врачу; план не медицинское назначение.':
    'Dolor agudo — detenerse y consultar al médico; el plan no es una prescripción médica.',
  'Превращать разгрузочный блок в дополнительный объём.': 'Convertir el bloque de descarga en volumen extra.',
  'Прыгать через фазу накопления сразу в пик без базы.': 'Saltar la fase de acumulación directo al pico sin base.',
  'Игнорировать чек-ины и боль на границе блоков.': 'Ignorar check-ins y dolor en el límite de bloques.',
  'Держите цель блока, а не только цифры весов.': 'Mantén el objetivo del bloque, no solo las cifras de pesos.',
  'Сверяйте недельный объём и RIR на чек-ине.': 'Contrasta el volumen semanal y el RIR en el check-in.',
  'На границе блоков проверьте готовность и боль.': 'En el límite de bloques revisa preparación y dolor.',
  'первая неделя плана': 'primera semana del plan',
  'к Н{0}: {1}': 'vs S{0}: {1}',
  'фаза {0} → {1}': 'fase {0} → {1}',
  'множитель ×{0}': 'multiplicador ×{0}',
  'Старт в неделе {0}: приоритет {1}{2}.': 'Inicio en la semana {0}: prioridad {1}{2}.',
  'сухожильный бюджет: кондиционирование {0}/{1}, спорт {2}, всего {3}{4}{5}':
    'presupuesto de tendones: acondicionamiento {0}/{1}, deporte {2}, total {3}{4}{5}',
  'сухожильный бюджет недели не рассчитан (действует эвристика лимита по уровню)':
    'presupuesto semanal de tendones no calculado (aplica la heurística del límite por nivel)',
  'д{0} {1}{2}': 'd{0} {1}{2}',
  'сессий нет': 'no hay sesiones',
  'Неделя {0}: {1}{2}{3}, {4} {5}, {6}; {7}.': 'Semana {0}: {1}{2}{3}, {4} {5}, {6}; {7}.',
  'Фаза недели — {0}: {1}.': 'Fase de la semana — {0}: {1}.',
  'Объём: {0} ({1}).': 'Volumen: {0} ({1}).',
  'Стол: режим {0} ({1}, холд {2}); сессий за столом: {3} из {4}.':
    'Mesa: modo {0} ({1}, isometría {2}); sesiones en mesa: {3} de {4}.',
  'Делод-неделя: объём снижен, без отказных подходов (практика).':
    'Semana de descarga: volumen reducido, sin series al fallo (práctica).',
  'Тейпер-неделя: объём снижен, интенсивность/специфика сохраняются.':
    'Semana de taper: volumen reducido, se mantienen intensidad/especificidad.',
  'Заметка плана: {0}': 'Nota del plan: {0}',
  'Сухожильный бюджет недели превышен по кондиционированию — снизить кондиционирующие сеты.':
    'Presupuesto semanal de tendones excedido en acondicionamiento — reducir las series de acondicionamiento.',
  'Неделя {0} из {1}: фаза {2}, блок {3}.': 'Semana {0} de {1}: fase {2}, bloque {3}.',
  'Сессии ({0}): {1}.': 'Sesiones ({0}): {1}.',
  'Объём и интенсивность: {0}; RIR {1}; {2}. {3}.': 'Volumen e intensidad: {0}; RIR {1}; {2}. {3}.',
  'Стол 3/2/1: режим {0} — интенсивность {1}, удержание {2} (практика проекта).':
    'Mesa 3/2/1: modo {0} — intensidad {1}, mantenimiento {2} (práctica del proyecto).',
  'Что изменилось против предыдущей недели: {0}.{1}': 'Qué cambió respecto a la semana anterior: {0}.{1}',
  'Прогрессия: {0}': 'Progresión: {0}',
  'Красные предупреждения: боль в локте/плече, превышение сухожильного лимита, красная готовность или скачок ACWR → снизить объём/сделать разгрузку; при острой боли — врач.':
    'Avisos rojos: dolor de codo/hombro, límite de tendones excedido, preparación roja o salto de ACWR → reducir volumen/hacer descarga; con dolor agudo — médico.',
  'Неделя {0}: {1}{2}{3}': 'Semana {0}: {1}{2}{3}',
  'Фаза: {0}{1}{2}; блок: {3}.': 'Fase: {0}{1}{2}; bloque: {3}.',
  'Объём: {0}{1}.': 'Volumen: {0}{1}.',
  'RIR: {0}; отдых: {1}.': 'RIR: {0}; descanso: {1}.',
  'Стол: {0} ({1}, холд {2}); сессий за столом {3}/{4}.': 'Mesa: {0} ({1}, isometría {2}); sesiones en mesa {3}/{4}.',
  'Сухожилия: {0}.': 'Tendones: {0}.',
  'Изменение: {0}.': 'Cambio: {0}.',
  'Заметка: {0}': 'Nota: {0}',
  'Множитель недели: ×{0}.': 'Multiplicador de la semana: ×{0}.',
  'Делод: множитель {0} — объём урезан, вес не растёт, без отказных подходов.':
    'Descarga: multiplicador {0} — volumen recortado, el peso no sube, sin series al fallo.',
  'Пик/тейпер: объём снижен, интенсивность и специфика сохраняются; не добавлять новые упражнения и PR.':
    'Pico/taper: volumen reducido, se mantienen intensidad y especificidad; no añadir ejercicios nuevos ni PR.',
  'Фаза {0}: {1}': 'Fase {0}: {1}',
  'Не хватает времени на неделю/сессию': 'Falta tiempo para la semana/sesión',
  'сократить аксессуары в конце сессии': 'recortar accesorios al final de la sesión',
  'оставить основные упражнения и стол': 'dejar los ejercicios principales y la mesa',
  'подробнее — в объяснении сессии': 'más detalles en la explicación de la sesión',
  'Боль, красная готовность, ACWR danger': 'Dolor, preparación roja, ACWR danger',
  'снизить объём недели и добавить RIR': 'reducir el volumen de la semana y añadir RIR',
  'Делод не повод добавлять отказные подходы и лишний объём.':
    'La descarga no es motivo para añadir series al fallo y volumen extra.',
  'Тейпер/пик: риск перегруза перед стартом при добавлении новых упражнений/PR.':
    'Taper/pico: riesgo de sobrecarga antes del inicio al añadir ejercicios nuevos/PR.',
  'Стрессовая неделя стола: высокий риск для локтя/сухожилий — следить за болью и техникой.':
    'Semana de mesa de estrés: alto riesgo para codo/tendones — vigilar dolor y técnica.',
  'Превышен сухожильный бюджет по кондиционированию — снизить кондиционирующие сеты.':
    'Presupuesto de tendones excedido en acondicionamiento — reducir las series de acondicionamiento.',
  'Острая боль/красный флаг — остановиться и обратиться к врачу; план не медицинское назначение.':
    'Dolor agudo/bandera roja — detenerse y consultar al médico; el plan no es una prescripción médica.',
  'Добавлять вес/сеты в делод или тейпер.': 'Añadir peso/series en descarga o taper.',
  'Игнорировать RIR и болевой сигнал в тяжёлую неделю.': 'Ignorar el RIR y la señal de dolor en la semana pesada.',
  'Менять состав упражнений без причины посреди недели.':
    'Cambiar la lista de ejercicios sin motivo a mitad de semana.',
  'Сверяйте фактический RIR и объём с планом недели.': 'Contrasta el RIR real y el volumen con el plan de la semana.',
  'Записывайте боль/сон/энергию в чек-ин.': 'Registra dolor/sueño/energía en el check-in.',
  'При красной готовности или скачке ACWR — разгрузка (практика).':
    'Con preparación roja o salto de ACWR — descarga (práctica).',
  'мышцы не указаны': 'músculos no indicados',
  'работа по тегу «{0}»: {1}{2}': 'trabajo por la etiqueta «{0}»: {1}{2}',
  'Порядок в плане: {0}. Принцип: основные движения раньше аксессуаров, конфликтующие паттерны разведены, при нехватке времени режутся хвостовые аксессуары.':
    'Orden en el plan: {0}. Principio: movimientos principales antes que accesorios, patrones en conflicto separados, con poco tiempo se recortan los accesorios del final.',
  'В сессии нет упражнений.': 'No hay ejercicios en la sesión.',
  '~{0} мин': '~{0} min',
  '(больше лимита {0} мин — сократите аксессуары)': '(supera el límite de {0} min — recorta accesorios)',
  '(лимит {0} мин)': '(límite {0} min)',
  'длительность не указана (лимит {0} мин)': 'duración no indicada (límite {0} min)',
  'длительность не указана': 'duración no indicada',
  'сессия за столом; режим недели {0} ({1}, холд {2})': 'sesión en mesa; modo de la semana {0} ({1}, isometría {2})',
  'без стола (в неделе режим стола {0})': 'sin mesa (en la semana modo de mesa {0})',
  'сухожильный бюджет недели: кондиционирование {0}/{1}, спорт {2}{3}':
    'presupuesto semanal de tendones: acondicionamiento {0}/{1}, deporte {2}{3}',
  'сухожильный бюджет недели не рассчитан (эвристика лимита по уровню)':
    'presupuesto semanal de tendones no calculado (heurística del límite por nivel)',
  'День {0}: {1} ({2}), {3} {4}, {5}, {6}{7}.': 'Día {0}: {1} ({2}), {3} {4}, {5}, {6}{7}.',
  'Цель дня: {0}.': 'Objetivo del día: {0}.',
  'Фокус-мышцы: {0}.': 'Músculos foco: {0}.',
  'Вклад в неделю {0} ({1}): {2} из {3} недельных.': 'Aporte a la semana {0} ({1}): {2} de {3} semanales.',
  'Стол: {0} ({1}, холд {2}).': 'Mesa: {0} ({1}, isometría {2}).',
  'День без стола: хват/поддержка/техника вне соревновательного стола.':
    'Día sin mesa: agarre/soporte/técnica fuera de la mesa de competición.',
  'Бюджет времени: {0}.': 'Presupuesto de tiempo: {0}.',
  'Заметка сессии: {0}': 'Nota de la sesión: {0}',
  'Цель дня: {0}. Фокус: {1}. Характер: {2}; неделя {3} ({4}).':
    'Objetivo del día: {0}. Foco: {1}. Carácter: {2}; semana {3} ({4}).',
  'Бюджет времени/сетов: {0}; {1}. При нехватке времени сокращайте аксессуары с конца, основные не убирайте.':
    'Presupuesto de tiempo/series: {0}; {1}. Si falta tiempo, recorta accesorios desde el final, no quites los principales.',
  'Стол и сухожилия: {0}; {1}.': 'Mesa y tendones: {0}; {1}.',
  'Нагрузка: {0}. RIR: {1}.': 'Carga: {0}. RIR: {1}.',
  'Если болит или не готов: снизить RIR/сеты, заменить упражнение на безболезненный вариант или перенести тяжёлую сессию; при острой боли — врач (правила практики).':
    'Si duele o no estás preparado: bajar RIR/series, cambiar el ejercicio por una variante sin dolor o trasladar la sesión pesada; con dolor agudo — médico (reglas de práctica).',
  'Начать с разминки 10–15 минут и подготовить кисть/локоть.':
    'Empezar con 10–15 minutos de calentamiento y preparar muñeca/codo.',
  'Держать RIR по плану и остановиться при боли.': 'Mantener el RIR según el plan y detenerse si hay dolor.',
  'Типовая ошибка «{0}»: {1}.': 'Error típico «{0}»: {1}.',
  'Делать аксессуары до основных и нарушать порядок сессии.':
    'Hacer accesorios antes de los principales y romper el orden de la sesión.',
  'Игнорировать целевой RIR и добивать отказ.': 'Ignorar el RIR objetivo y llegar al fallo.',
  'Стол: следить за осью кисть–локоть–плечо и не дожимать через боль (наблюдательные данные о травмах плеча/локтя).':
    'Mesa: vigilar el eje muñeca–codo–hombro y no forzar a través del dolor (datos observacionales sobre lesiones de hombro/codo).',
  'Боковое давление: не максимизировать в опасной позиции (риск плеча/плечевой кости) — гейт humerus.':
    'Presión lateral: no maximizar en posición peligrosa (riesgo de hombro/húmero) — compuerta humerus.',
  'Hook-зона (сгибатели/пронаторы): следить за медиальным локтем и лимитом hook-cap.':
    'Zona hook (flexores/pronadores): vigilar el codo medial y el límite hook-cap.',
  'Изометрия: не задерживать дыхание и следить за временем холда.':
    'Isometría: no aguantar la respiración y vigilar el tiempo de isometría.',
  'Делод: не превращать сессию в дополнительный объём и не делать отказные подходы.':
    'Descarga: no convertir la sesión en volumen extra ni hacer series al fallo.',
  'Острая боль — остановить упражнение и обратиться к врачу; план не медицинское назначение.':
    'Dolor agudo — detener el ejercicio y consultar al médico; el plan no es una prescripción médica.',
  'День {0} · {1} — {2}': 'Día {0} · {1} — {2}',
  'Состав: {0}.': 'Composición: {0}.',
  'Бюджет: {0}; {1}.': 'Presupuesto: {0}; {1}.',
  'Стол: {0}.': 'Mesa: {0}.',
  'Делод-сессия: объём снижен, вес не растёт, без отказных подходов.':
    'Sesión de descarga: volumen reducido, el peso no sube, sin series al fallo.',
  'Пик/тейпер: держим свежесть и специфику, не добавляем новые упражнения/PR.':
    'Pico/taper: mantenemos frescura y especificidad, no añadimos ejercicios nuevos/PR.',
  'Характер «{0}»: {1}': 'Carácter «{0}»: {1}',
  'Не хватает времени': 'Falta tiempo',
  'оставить основные упражнения и работу за столом': 'dejar los ejercicios principales y el trabajo en la mesa',
  'цель сессии важнее полного списка': 'el objetivo de la sesión importa más que la lista completa',
  'Боль или плохая готовность': 'Dolor o mala preparación',
  'снизить вес и добавить 1–2 RIR': 'bajar el peso y añadir 1–2 RIR',
  'перенести тяжёлую сессию на 24–48 ч': 'trasladar la sesión pesada 24–48 h',
  'методика сессий ARM (arm-builder / TAG_MUSCLES_ARM)': 'metodología de sesiones ARM (arm-builder / TAG_MUSCLES_ARM)',
  'состав и порядок сессии — практика проекта': 'composición y orden de la sesión — práctica del proyecto',
  Упражнение: 'Ejercicio',
  'эвристика качества недоступна (нет записи каталога — оценка по мышце и роли)':
    'heurística de calidad no disponible (sin ficha de catálogo — valoración por músculo y rol)',
  'RIR не задан (подбирайте по самочувствию)': 'RIR no indicado (elige según sensaciones)',
  'по самочувствию': 'según sensaciones',
  'без акцента': 'sin énfasis',
  'изометрия (время по подходу)': 'isometría (tiempo por serie)',
  '{0} × {1}, {2}, отдых {3}': '{0} × {1}, {2}, descanso {3}',
  'работа на {0}': 'trabajo para {0}',
  'включено в сессию «{0}» ({1}) под цель плана «{2}»':
    'incluido en la sesión «{0}» ({1}) para el objetivo del plan «{2}»',
  'каталог ARM / практика': 'catálogo ARM / práctica',
  'Роль: {0} — {1}. {2}': 'Rol: {0} — {1}. {2}',
  снаряд: 'implemento',
  'Нет оборудования ({0}) или упражнение недоступно': 'Sin equipamiento ({0}) o ejercicio no disponible',
  'варианты из каталога ARM (canReplace / та же семья или мышца)':
    'variantes del catálogo ARM (canReplace / misma familia o músculo)',
  'вариант той же мышцы из каталога ARM под доступный инвентарь':
    'variante del mismo músculo del catálogo ARM para el equipamiento disponible',
  'подбор по доступному инвентарю': 'selección por equipamiento disponible',
  'Боль, красный флаг или травма': 'Dolor, bandera roja o lesión',
  'снизить диапазон/вес или заменить на безболезненную изометрию':
    'reducir rango/peso o cambiar por una isometría sin dolor',
  'при острой боли — обратиться к врачу': 'con dolor agudo — consultar al médico',
  'Высокая нагрузка на суставы по эвристике каталога — следите за болью и техникой.':
    'Carga articular alta según la heurística del catálogo — vigila dolor y técnica.',
  'Средняя нагрузка на суставы по эвристике каталога — контроль техники и боли.':
    'Carga articular media según la heurística del catálogo — control de técnica y dolor.',
  'Технически требовательное упражнение — не гнать вес в ущерб технике.':
    'Ejercicio técnicamente exigente — no perseguir peso en detrimento de la técnica.',
  'Изометрия: не задерживать дыхание, следить за временем холда и болью.':
    'Isometría: no aguantar la respiración, vigilar el tiempo de isometría y el dolor.',
  'Делод-неделя: не добавлять отказные подходы и лишний вес.':
    'Semana de descarga: no añadir series al fallo ni peso extra.',
  'Пик/тейпер: не делать PR и не добавлять новые упражнения.': 'Pico/taper: no hacer PR ni añadir ejercicios nuevos.',
  'Торопиться с весом в технически сложном упражнении': 'Apresurarse con el peso en un ejercicio técnicamente complejo',
  'Нарушать дыхание/темп и добивать отказ вопреки RIR': 'Romper respiración/tempo y llegar al fallo contra el RIR',
  'Контроль амплитуды без рывка': 'Control de la amplitud sin tirones',
  'Держать технику под контролем': 'Mantener la técnica bajo control',
  'эвристика качества ARM (SFR/tier)': 'heurística de calidad ARM (SFR/tier)',
  'эвристика, не медицинская норма': 'heurística, no norma médica',
  'Почему здесь: {0} Роль — {1}; сессия «{2}» ({3}); неделя {4} ({5}); цель плана «{6}», техника «{7}».':
    'Por qué está aquí: {0} Rol — {1}; sesión «{2}» ({3}); semana {4} ({5}); objetivo del plan «{6}», técnica «{7}».',
  'Выбор: {0}. {1}. Оборудование: {2}.{3}': 'Selección: {0}. {1}. Equipamiento: {2}.{3}',
  'Дозировка: {0}; темп {1}; холд: {2}{3}.': 'Dosificación: {0}; tempo {1}; isometría: {2}{3}.',
  'Нагрузка: {0}.': 'Carga: {0}.',
  'Техника: {0}.{1}': 'Técnica: {0}.{1}',
  'Ошибки: {0}.': 'Errores: {0}.',
  'Роль: {0}; сессия «{1}» ({2}), неделя {3} ({4}).': 'Rol: {0}; sesión «{1}» ({2}), semana {3} ({4}).',
  'Закрывает {0}: {1}': 'Cubre {0}: {1}',
  'Слабая точка «{0}» — упражнение усиливает это направление.':
    'Punto débil «{0}» — el ejercicio refuerza esta dirección.',
  'Стиль «{0}»: упражнение соответствует характеру дня ({1}) и цели плана.':
    'Estilo «{0}»: el ejercicio corresponde al carácter del día ({1}) y al objetivo del plan.',
  'Дозировка: {0}; {1}.': 'Dosificación: {0}; {1}.',
  'Роль: {0}; мышца: {1}; характер дня: {2}.': 'Rol: {0}; músculo: {1}; carácter del día: {2}.',
  'Что развивает: {0}': 'Qué desarrolla: {0}',
  'Зачем: {0}': 'Para qué: {0}',
  'Эвристика качества: {0}': 'Heurística de calidad: {0}',
  'Дозировка: {0}.': 'Dosificación: {0}.',
  'Источник в плане: {0}.': 'Origen en el plan: {0}.',
  'Растянутая фаза: {0}.': 'Fase estirada: {0}.',
  'Пиковое сокращение: {0}.': 'Contracción máxima: {0}.',
  '{0} — {1} на {2}': '{0} — {1} en {2}',
  'Цель объёма (MEV / MAV / MRV)': 'Objetivo de volumen (MEV / MAV / MRV)',
  'Выбирает, к какой границе объёма стремится план: минимум эффективного, середина или потолок восстановления.':
    'Elige a qué límite de volumen aspira el plan: mínimo efectivo, medio o techo de recuperación.',
  'volumeGoal задаёт целевой объём недельных подходов: MEV — минимальный эффективный, MAV — середина/адаптивный оптимум, MRV — максимальный восстановимый.':
    'volumeGoal fija el volumen objetivo de series semanales: MEV — mínimo efectivo, MAV — medio/óptimo adaptativo, MRV — máximo recuperable.',
  'Числа MEV/MAV/MRV в движке — практика/эвристика проекта, не медицинская норма; при плохом восстановлении или боли выбирайте ниже.':
    'Las cifras MEV/MAV/MRV del motor son práctica/heurística del proyecto, no norma médica; con mala recuperación o dolor elige más bajo.',
  'MEV — нижняя граница, MAV — середина, MRV — верхний потолок.':
    'MEV — límite inferior, MAV — medio, MRV — techo superior.',
  'Объёмы — ориентиры/эвристика, не РКИ-норма по армрестлингу.':
    'Los volúmenes son referencias/heurística, no una norma de ECA para pulso.',
  'Поле входит в inputRefs объяснений плана по объёму и недель.':
    'El campo entra en los inputRefs de las explicaciones del plan sobre volumen y semanas.',
  'MRV без восстановления повышает риск перегруза.': 'MRV sin recuperación aumenta el riesgo de sobrecarga.',
  'При боли/красной готовности объём снижают (практика).':
    'Con dolor/preparación roja se reduce el volumen (práctica).',
  'Уровень подготовки': 'Nivel de preparación',
  'Определяет базовые MEV/MAV/MRV, лимиты сухожилий, сложность упражнений и длительность делода.':
    'Determina los MEV/MAV/MRV base, límites de tendones, complejidad de ejercicios y duración de la descarga.',
  'Уровень (beginner/intermediate/advanced/enhanced) меняет стартовые лендмарки объёма, сухожильный лимит и допустимую сложность упражнений.':
    'El nivel (beginner/intermediate/advanced/enhanced) cambia las marcas iniciales de volumen, el límite de tendones y la complejidad permitida de los ejercicios.',
  'Это классификация движка (практика/эвристика), а не медицинская оценка; при сомнениях выбирайте более консервативный уровень.':
    'Es una clasificación del motor (práctica/heurística), no una evaluación médica; ante dudas elige un nivel más conservador.',
  'Цель плана': 'Objetivo del plan',
  'Задаёт распределение фаз (накопление/интенсификация/пик/делод) и акценты объёма.':
    'Marca la distribución de fases (acumulación/intensificación/pico/descarga) y los énfasis de volumen.',
  'Цель (strength, peaking, hypertrophy, endurance, maintenance) определяет фазовую карту, долю объёма и близость к отказу.':
    'El objetivo (strength, peaking, hypertrophy, endurance, maintenance) determina el mapa de fases, la cuota de volumen y la cercanía al fallo.',
  'Например, peaking ведёт к фазе пика и тейперу, hypertrophy — к большему объёму; конкретные числа — практика проекта.':
    'Por ejemplo, peaking lleva a la fase de pico y taper, hypertrophy — a más volumen; las cifras concretas son práctica del proyecto.',
  'Техника / стиль (hook, toproll, press, balanced)': 'Técnica / estilo (hook, toproll, press, balanced)',
  'Влияет на подбор упражнений, углов и приоритет мышц под соревновательный вектор.':
    'Influye en la selección de ejercicios, ángulos y prioridad de músculos para el vector competitivo.',
  'Техника задаёт соревновательный вектор: hook (супинация + cup, медиальный локоть), toproll (пронация/risers), press (боковое давление/корпус) или balanced.':
    'La técnica marca el vector competitivo: hook (supinación + cup, codo medial), toproll (pronación/risers), press (presión lateral/tronco) o balanced.',
  'Движок использует стиль как фильтр/приоритет упражнений и углов; при hook растёт внимание к локтю (hook-cap), при press — к плечу/оси.':
    'El motor usa el estilo como filtro/prioridad de ejercicios y ángulos; con hook crece la atención al codo (hook-cap), con press — al hombro/eje.',
  'Фокус хвата': 'Enfoque de agarre',
  'Приоритет хвата: поддержка, щипок, дробление или хаб.': 'Prioridad de agarre: soporte, pinza, aplastamiento o hub.',
  'gripFocus выбирает приоритетную семью хвата (support/pinch/crush/hub) для упражнений и объёма. Это практическая настройка движка;':
    'gripFocus elige la familia de agarre prioritaria (support/pinch/crush/hub) para ejercicios y volumen. Es un ajuste práctico del motor;',
  'конкретные снаряды и лестница имплементов — в соответствующих терминах глоссария.':
    'los implementos concretos y la escalera de implementos están en los términos correspondientes del glosario.',
  'Снаряд хвата': 'Implemento de agarre',
  'Конкретный имплемент (RT, Axle, Saxon, Hub, CoC и др.) для приоритета в пулах хвата.':
    'Implemento concreto (RT, Axle, Saxon, Hub, CoC, etc.) para la prioridad en los pools de agarre.',
  'gripImplement задаёт снаряд, вокруг которого строится приоритет в упражнениях хвата (RT, Axle, Saxon, Hub, Pinch Block, CoC и др.).':
    'gripImplement fija el implemento alrededor del cual se construye la prioridad en los ejercicios de agarre (RT, Axle, Saxon, Hub, Pinch Block, CoC, etc.).',
  'В плане это отражается в rationale и подборе вариантов; веса и нормативы — ориентиры платформы, не универсальные WR.':
    'En el plan esto se refleja en el rationale y la selección de variantes; pesos y estándares son referencias de la plataforma, no WR universales.',
  'workMax — рабочие максимумы': 'workMax — máximos de trabajo',
  'Опорные веса (кг) по мышцам/упражнениям для расчёта процентов нагрузки.':
    'Pesos de referencia (kg) por músculo/ejercicio para calcular porcentajes de carga.',
  'workMax — рабочий максимум, от которого считаются проценты в подходах. Если он не задан, веса в плане становятся ориентирами (оценка/estimate)':
    'workMax es el máximo de trabajo desde el que se calculan los porcentajes en las series. Si no está definido, los pesos del plan pasan a ser referencias (estimación)',
  'и помечаются в комментариях; после калибровки/ввода факта план пересобирают.':
    'y se marcan en los comentarios; tras la calibración/introducir los reales el plan se reconstruye.',
  'Без workMax веса — только ориентир, а не точный расчёт.':
    'Sin workMax los pesos son solo una referencia, no un cálculo exacto.',
  'workMax по упражнению': 'workMax por ejercicio',
  'Индивидуальный рабочий максимум для конкретного exerciseId (перекрывает workMax мышцы).':
    'Máximo de trabajo individual para un exerciseId concreto (anula el workMax del músculo).',
  'workMaxByExercise задаёт максимум для конкретного упражнения по его id. Он приоритетнее мышцевого workMax и влияет на расчёт веса именно этого упражнения;':
    'workMaxByExercise fija el máximo para un ejercicio concreto por su id. Tiene prioridad sobre el workMax del músculo e influye en el cálculo del peso de ese ejercicio;',
  'если значение не задано, используется workMax мышцы или вес-ориентир.':
    'si el valor no está definido, se usa el workMax del músculo o un peso de referencia.',
  'Калибровка workMax': 'Calibración de workMax',
  'Замеры (подходы/холды) для оценки рабочих максимумов.':
    'Mediciones (series/isometrías) para estimar los máximos de trabajo.',
  'Калибровка — список замеров (упражнение, вес, повторы, RIR или холд), по которым движок оценивает workMax.':
    'La calibración es una lista de mediciones (ejercicio, peso, repeticiones, RIR o isometría) con las que el motor estima workMax.',
  'Оценка приблизительна (e1RM-подходы), поэтому после ввода факта план пересобирают; неделя 1 может быть калибровочной.':
    'La estimación es aproximada (series e1RM), por eso tras introducir los reales el plan se reconstruye; la semana 1 puede ser de calibración.',
  'Неделя 1 — калибровочная': 'La semana 1 es de calibración',
  'Включает тестовый блок в первую неделю: workMax ещё не задан, веса — ориентиры.':
    'Incluye un bloque de test en la primera semana: workMax aún no está definido, los pesos son referencias.',
  'calibrationPending делает неделю 1 калибровочной: в план вставляется тестовый блок, а веса до ввода факта остаются ориентирами.':
    'calibrationPending hace que la semana 1 sea de calibración: se inserta un bloque de test en el plan y los pesos siguen siendo referencias hasta introducir los reales.',
  'После выполнения тестов введите результат в калибровку и пересоберите план.':
    'Tras realizar los tests, introduce el resultado en la calibración y reconstruye el plan.',
  'Разгон объёма (load ramp / volumeRamp)': 'Rampa de volumen (load ramp / volumeRamp)',
  'Как быстро объём выходит на цель: стандартно, с предзагрузкой или ровно.':
    'Con qué rapidez el volumen llega al objetivo: estándar, con precarga o plano.',
  'loadRamp/volumeRamp задаёт форму выхода на целевой объём: standard — постепенный разгон, preloaded — старт с предзагрузкой, flat — ровно.':
    'loadRamp/volumeRamp marca la forma de llegar al volumen objetivo: standard — rampa gradual, preloaded — inicio con precarga, flat — plano.',
  'Правило практики: резкий скачок объёма повышает риск перегруза, поэтому разгон консервативнее.':
    'Regla de práctica: un salto brusco de volumen aumenta el riesgo de sobrecarga, por eso la rampa es más conservadora.',
  'Разгон объёма (volumeRamp)': 'Rampa de volumen (volumeRamp)',
  'Форма выхода на целевой объём по неделям (standard / preloaded / flat).':
    'Forma de llegar al volumen objetivo por semanas (standard / preloaded / flat).',
  'volumeRamp управляет тем, как недельный объём выходит на цель: постепенно, с предзагрузкой или ровно. Это настройка практики;':
    'volumeRamp controla cómo el volumen semanal llega al objetivo: gradualmente, con precarga o plano. Es un ajuste de práctica;',
  'при боли/плохой готовности разгон стоит делать консервативнее.':
    'con dolor/mala preparación la rampa debe ser más conservadora.',
  'ACWR — острое/хроническое отношение нагрузки': 'ACWR — relación de carga aguda/crónica',
  'Сигнал резкого скачка нагрузки; danger снижает объём первых недель.':
    'Señal de un salto brusco de carga; danger reduce el volumen de las primeras semanas.',
  'ACWR сравнивает последнюю нагрузку с хронической базой. В ARM-движке высокий ACWR (danger) снижает объём первых двух недель — это практика/эвристика,':
    'ACWR compara la carga reciente con la base crónica. En el motor ARM un ACWR alto (danger) reduce el volumen de las dos primeras semanas — es práctica/heurística,',
  'а не диагноз; пороги служат ориентиром для осторожности.':
    'no un diagnóstico; los umbrales sirven de referencia para la cautela.',
  'ACWR — эвристика, не прогноз травмы и не диагноз.':
    'ACWR es una heurística, no un pronóstico de lesión ni un diagnóstico.',
  'ACWR (число)': 'ACWR (número)',
  'Явное значение отношения нагрузки для адаптивного тейпера/готовности.':
    'Valor explícito de la relación de carga para el taper adaptativo/la preparación.',
  'acwrRatio — явное значение ACWR из UI/хаба; оно не пересчитывается из дневника и используется как вход адаптивного тейпера.':
    'acwrRatio es un valor explícito de ACWR de la UI/el hub; no se recalcula desde el diario y se usa como entrada del taper adaptativo.',
  'Высокое значение — повод снизить объём/удлинить разгрузку (практика).':
    'Un valor alto es motivo para reducir volumen/alargar la descarga (práctica).',
  'ACWR danger по мышцам': 'ACWR danger por músculos',
  'Список мышц с опасным ACWR: объём снижается в первые недели.':
    'Lista de músculos con ACWR peligroso: el volumen se reduce en las primeras semanas.',
  'acwrDangerMuscles перечисляет канонические ARM-мышцы, по которым из хаба пришёл опасный ACWR. Движок снижает их объём в первые две недели (практика),':
    'acwrDangerMuscles enumera los músculos ARM canónicos por los que llegó un ACWR peligroso desde el hub. El motor reduce su volumen en las dos primeras semanas (práctica),',
  'а в rationale появляется честная строка.': 'y en el rationale aparece una línea honesta.',
  'RIR — повторы в запасе': 'RIR — repeticiones en reserva',
  'Целевой запас до отказа: RIR 2 — два повтора в запасе.':
    'Reserva objetivo hasta el fallo: RIR 2 — dos repeticiones en reserva.',
  'RIR задаёт, насколько близко к отказу выполняются рабочие подходы. В ARM-плане RIR — ориентир для подбора веса и авторегуляции;':
    'RIR marca cuán cerca del fallo se realizan las series de trabajo. En el plan ARM el RIR es una referencia para elegir el peso y la autorregulación;',
  'в опасных позициях (стол, боковое давление, hook) подходы с запасом — практика безопасности.':
    'en posiciones peligrosas (mesa, presión lateral, hook) las series con reserva son práctica de seguridad.',
  'RIR по карте RPE': 'RIR según el mapa RPE',
  'Пересчёт RPE → RIR по шкале StrengthLog для недель блока.':
    'Conversión RPE → RIR según la escala StrengthLog para las semanas del bloque.',
  'rpeParity включает соответствие RPE/RIR по карте StrengthLog (практика проекта). Это упрощает перенос тренировок, но не делает RIR точным измерением:':
    'rpeParity activa la correspondencia RPE/RIR según el mapa StrengthLog (práctica del proyecto). Esto facilita trasladar entrenamientos, pero no convierte el RIR en una medición exacta:',
  'субъективная оценка смещена.': 'la valoración subjetiva está sesgada.',
  'Готовность (green / yellow / red)': 'Preparación (green / yellow / red)',
  'Светофор восстановления: red делает первую неделю разгрузочной.':
    'Semáforo de recuperación: red hace que la primera semana sea de descarga.',
  'readinessStatus — сводная оценка готовности. Red в движке включает разгрузочную первую неделю (практика авторегуляции); yellow применяется только по opt-in':
    'readinessStatus es una valoración resumen de la preparación. Red en el motor activa una primera semana de descarga (práctica de autorregulación); yellow se aplica solo con opt-in',
  'и честно помечается. Это правило практики, не медицинская оценка.':
    'y se marca honestamente. Es una regla de práctica, no una evaluación médica.',
  'HRV (мс)': 'HRV (ms)',
  'Вариабельность сердечного ритма как вход множителя восстановления.':
    'Variabilidad de la frecuencia cardíaca como entrada del multiplicador de recuperación.',
  'hrvMs — замер вариабельности сердечного ритма (мс), который вместе со сном и стрессом влияет на множитель восстановления.':
    'hrvMs es una medición de variabilidad de la frecuencia cardíaca (ms) que, junto con el sueño y el estrés, influye en el multiplicador de recuperación.',
  'Один замер — не диагноз; смотрите на тренд и контекст.':
    'Una sola medición no es un diagnóstico; mira la tendencia y el contexto.',
  'Сон (часы)': 'Sueño (horas)',
  'Длительность сна как фактор восстановления и объёма.': 'Duración del sueño como factor de recuperación y volumen.',
  'sleepHours влияет на множитель восстановления: недосып снижает переносимый объём. Правило практики — консервативно снижать нагрузку при плохом сне,':
    'sleepHours influye en el multiplicador de recuperación: dormir poco reduce el volumen tolerable. Regla de práctica — bajar la carga de forma conservadora con mal sueño,',
  'а не «догонять» объём; конкретные пороги — эвристика движка.':
    'y no «recuperar» volumen; los umbrales concretos son heurística del motor.',
  'Уровень стресса': 'Nivel de estrés',
  'Субъективный стресс как фактор восстановления.': 'Estrés subjetivo como factor de recuperación.',
  'stressLevel учитывается в множителе восстановления вместе со сном и HRV. Это практический вход, а не медицинская шкала;':
    'stressLevel se tiene en cuenta en el multiplicador de recuperación junto con sueño y HRV. Es una entrada práctica, no una escala médica;',
  'при высоком стрессе объём/интенсивность разумно снизить.':
    'con estrés alto es razonable reducir volumen/intensidad.',
  'Травмы и ограничения': 'Lesiones y restricciones',
  'Список травм: исключение, % объёма/веса, лимит повторов.':
    'Lista de lesiones: exclusión, % de volumen/peso, límite de repeticiones.',
  'injuries задаёт ограничения по мышце/зоне: упражнение можно исключить, урезать объём/вес или ограничить повторы.':
    'injuries fija restricciones por músculo/zona: el ejercicio se puede excluir, recortar volumen/peso o limitar repeticiones.',
  'Гейты — практика безопасности; при острой травме или переломе план не применяется до допуска врача.':
    'Las compuertas son práctica de seguridad; con lesión aguda o fractura el plan no se aplica hasta el alta médica.',
  'Травма — не повод тренироваться через боль: сначала врач/допуск.':
    'Una lesión no es motivo para entrenar a través del dolor: primero médico/alta.',
  'Боль-монитор 24/48 ч': 'Monitor de dolor 24/48 h',
  'Отметки боли после нагрузки; вердикт stop/deload → разгрузка.':
    'Marcas de dolor tras la carga; veredicto stop/deload → descarga.',
  'painMonitor оценивает динамику боли через 24 и 48 часов после нагрузки (правило прогрессии, не диагноз).':
    'painMonitor evalúa la dinámica del dolor 24 y 48 horas después de la carga (regla de progresión, no diagnóstico).',
  'Вердикт stop/deload делает первую неделю разгрузочной; caution добавляет честную строку без изменения плана; острая боль — врач.':
    'El veredicto stop/deload hace que la primera semana sea de descarga; caution añade una línea honesta sin cambiar el plan; dolor agudo — médico.',
  'Возврат к нагрузке': 'Retorno a la carga',
  'Фазы и верхние границы веса/RIR/холда после перерыва/травмы.':
    'Fases y límites superiores de peso/RIR/isometría tras una pausa/lesión.',
  'returnToLoad применяет верхние границы (вес % workMax, минимальный RIR, максимальный холд) на все недели.':
    'returnToLoad aplica límites superiores (peso % workMax, RIR mínimo, isometría máxima) a todas las semanas.',
  'Это практика/эвристика проекта, а не медицинское назначение; допуск после травмы — решение врача.':
    'Es práctica/heurística del proyecto, no una prescripción médica; el alta tras una lesión es decisión del médico.',
  'Границы возврата — не лечение и не допуск: при травме решает врач.':
    'Los límites de retorno no son tratamiento ni alta: con una lesión decide el médico.',
  'Длительность плана (недели)': 'Duración del plan (semanas)',
  'Число недель задаёт фазы, блоки, делоды и окна пиков.':
    'El número de semanas marca fases, bloques, descargas y ventanas de picos.',
  'weeks — длина мезоцикла в неделях. От неё зависят распределение фаз, число делодов и возможность мульти-пиков;':
    'weeks es la duración del mesociclo en semanas. De él dependen la distribución de fases, el número de descargas y la posibilidad de multi-picos;',
  'конкретная раскладка — правила периодизации проекта (практика).':
    'la distribución concreta son reglas de periodización del proyecto (práctica).',
  'Дней в неделю': 'Días por semana',
  'Желаемая частота тренировок; сверяется со сплитом.':
    'Frecuencia de entrenamiento deseada; se contrasta con el split.',
  'daysPerWeek задаёт желаемое число тренировочных дней; если оно сильно расходится со сплитом, движок добавляет честную строку в rationale.':
    'daysPerWeek fija el número deseado de días de entrenamiento; si difiere mucho del split, el motor añade una línea honesta en el rationale.',
  'Частота — практический выбор под время/восстановление, а не «обязательная норма 2×».':
    'La frecuencia es una elección práctica según tiempo/recuperación, no una «norma obligatoria 2×».',
  'Сплит (паттерн недели)': 'Split (patrón de la semana)',
  'Расписание сессий по дням: стол, хват, техника, поддержка.':
    'Horario de sesiones por día: mesa, agarre, técnica, soporte.',
  'patternId выбирает паттерн сплита ARM: сколько сессий в неделю и какие теги (TableHeavy, GripHeavy, Support и т.д.).':
    'patternId elige el patrón de split ARM: cuántas sesiones por semana y qué etiquetas (TableHeavy, GripHeavy, Support, etc.).',
  'Сессии и их порядок объясняются на уровне недели/сессии; сплит — практическая структура, а не доказанная норма.':
    'Las sesiones y su orden se explican a nivel de semana/sesión; el split es una estructura práctica, no una norma probada.',
  'Стиль прогрессии': 'Estilo de progresión',
  'Как растёт нагрузка: auto/linear/double/wave и др.': 'Cómo crece la carga: auto/linear/double/wave, etc.',
  'progressionStyle задаёт правило прогресса: линейная ставка %/нед, double progression (повторы в блоке, вес между блоками), wave (волна недель) или авто.':
    'progressionStyle fija la regla de progreso: tasa lineal %/sem, double progression (repeticiones en el bloque, peso entre bloques), wave (ola de semanas) o auto.',
  'В делод и пик веса не повышаются; конкретные шаги — практика проекта.':
    'En descarga y pico los pesos no suben; los pasos concretos son práctica del proyecto.',
  'Стратегия нагрузки': 'Estrategia de carga',
  'Способ дозирования: линейно, double, wave, по RPE и др.':
    'Modo de dosificación: lineal, double, wave, por RPE, etc.',
  'loadStrategy — вход v2, который сводится к стилю прогрессии/дозирования (linear, double_progression, wave, rpe_based, top_set_backoff, mixed_weekly).':
    'loadStrategy es una entrada v2 que se reduce al estilo de progresión/dosificación (linear, double_progression, wave, rpe_based, top_set_backoff, mixed_weekly).',
  'Правила остаются практикой проекта; при сомнениях выбирайте более консервативный вариант.':
    'Las reglas siguen siendo práctica del proyecto; ante dudas elige la opción más conservadora.',
  'Тест-неделя каждые N недель': 'Semana de test cada N semanas',
  'Периодичность тестовой недели; 0/пусто — выключено.': 'Periodicidad de la semana de test; 0/vacío — desactivado.',
  'testWeekEvery вставляет тестовую неделю каждые N недель (тестовые упражнения для сверки workMax/прогресса).':
    'testWeekEvery inserta una semana de test cada N semanas (ejercicios de test para verificar workMax/progreso).',
  'Тест-неделя — не соревновательный пик; её состав и интервал — практика проекта.':
    'La semana de test no es un pico competitivo; su composición e intervalo son práctica del proyecto.',
  'PED-дозы (контекст)': 'Dosis PED (contexto)',
  'Заявленные препараты/дозы учитываются только как контекст восстановления, без назначений.':
    'Los fármacos/dosis declarados se tienen en cuenta solo como contexto de recuperación, sin prescripciones.',
  'pedDoses — декларативные данные о препаратах и дозах. Приложение не назначает и не корректирует их: они могут влиять лишь на множитель восстановления/объёма':
    'pedDoses son datos declarativos sobre fármacos y dosis. La app no los prescribe ni los ajusta: solo pueden influir en el multiplicador de recuperación/volumen',
  'и честные предупреждения. Решения по препаратам — только с врачом; см. вред-редукцию и дисклеймер.':
    'y avisos honestos. Las decisiones sobre fármacos son solo con el médico; ver reducción de daños y descargo de responsabilidad.',
  'Приложение не выдаёт протоколы и дозы; самолечение опасно.':
    'La app no emite protocolos ni dosis; la automedicación es peligrosa.',
  'PED-контекст': 'Contexto PED',
  'Фарма-статус как фактор восстановления/планирования без пропаганды и схем.':
    'Estado farmacológico como factor de recuperación/planificación sin propaganda ni esquemas.',
  'pedContext агрегирует статус/препараты для честного учёта восстановления и рисков. Это не рекомендация и не пропаганда:':
    'pedContext agrega estado/fármacos para un recuento honesto de recuperación y riesgos. No es una recomendación ni propaganda:',
  'приложение не назначает запрещённые вещества и не заменяет врача; см. дисклеймер и вред-редукцию.':
    'la app no prescribe sustancias prohibidas y no sustituye al médico; ver descargo de responsabilidad y reducción de daños.',
  'Фаза фарма-статуса': 'Fase del estado farmacológico',
  'off / on_course / cruise / trt / pct / unknown — контекст восстановления.':
    'off / on_course / cruise / trt / pct / unknown — contexto de recuperación.',
  'pharmaPhase описывает фазу (вне курса, на курсе, cruise, TRT, PCT) для учёта восстановления и предупреждений.':
    'pharmaPhase describe la fase (fuera de ciclo, en ciclo, cruise, TRT, PCT) para el recuento de recuperación y los avisos.',
  'Приложение не назначает и не ведёт терапию; любые решения — с врачом. При острой боли/тревожных симптомах — медицинская помощь.':
    'La app no prescribe ni gestiona terapia; cualquier decisión es con el médico. Con dolor agudo/síntomas alarmantes — atención médica.',
  'Статус PED-декларации': 'Estado de la declaración PED',
  'none / declared / declined — спрашивали ли и что ответил атлет.':
    'none / declared / declined — si se preguntó y qué respondió el atleta.',
  'pedStatus фиксирует, декларировал ли пользователь фарма-контекст (declared), отказался (declined) или статус none.':
    'pedStatus registra si el usuario declaró el contexto farmacológico (declared), se negó (declined) o el estado es none.',
  'Отказ не блокирует план; при декларации показываются дисклеймер и осторожные поправки восстановления без назначений.':
    'Negarse no bloquea el plan; al declarar se muestran el descargo de responsabilidad y correcciones cautelosas de recuperación sin prescripciones.',
  Спарринг: 'Sparring',
  'Тренировочные схватки: интенсивность, разница в весе, число в неделю.':
    'Combates de práctica: intensidad, diferencia de peso, número por semana.',
  'sparring задаёт параметры практических схваток (интенсивность 70/90/100%, разница с партнёром, число сессий).':
    'sparring fija los parámetros de los combates de práctica (intensidad 70/90/100%, diferencia con el compañero, número de sesiones).',
  '100% спарринг не ставится каждую неделю и особенно в делод/пик — это практика безопасности.':
    'El sparring al 100% no se programa cada semana y menos en descarga/pico — es práctica de seguridad.',
  '100% спарринг в делод/пике и при плохой готовности — лишний риск.':
    'Sparring al 100% en descarga/pico y con mala preparación es riesgo extra.',
  'Contest-sim (симуляция старта)': 'Contest-sim (simulación de inicio)',
  'Перестраивает последнюю неделю в генеральную репетицию.': 'Reorganiza la última semana como ensayo general.',
  'contestSim включает симуляцию соревновательной недели: специфика старта, режим попыток, без лишнего объёма.':
    'contestSim activa la simulación de la semana competitiva: especificidad de inicio, modo de intentos, sin volumen extra.',
  'Это практика проекта; полные правила события (WAF/AUSA) — в глоссарии и arm-rulebook.':
    'Es práctica del proyecto; las reglas completas del evento (WAF/AUSA) están en el glosario y arm-rulebook.',
  'Формат серии схваток: больше выносливости и смен тактики.':
    'Formato de serie de combates: más resistencia y cambios de táctica.',
  'supermatch включает подготовку к серии из нескольких схваток (best-of-5/6): акцент на выносливость, восстановление между подходами и повторные старты.':
    'supermatch activa la preparación para una serie de varios combates (best-of-5/6): énfasis en resistencia, recuperación entre series e inicios repetidos.',
  'Правила формата уточняются у организаторов; движок учитывает режим как практику.':
    'Las reglas del formato se aclaran con los organizadores; el motor considera el modo como práctica.',
  'Ожидается судейский ремень': 'Se espera correa de árbitro',
  'Заранее готовит ремень-сессии и технику в ремне.': 'Prepara con antelación sesiones de correa y técnica en correa.',
  'strapExpected планирует работу в судейском ремне: изометрия, containment, вектор как в борьбе.':
    'strapExpected planifica el trabajo en la correa de árbitro: isometría, containment, vector como en combate.',
  'Ремень — штатный сценарий после срыва хвата (WAF §8.5), а отказ вязаться — фол; поэтому техника ремня тренируется заранее.':
    'La correa es un escenario habitual tras un resbalón de agarre (WAF §8.5), y negarse a atarse es falta; por eso la técnica de correa se entrena con antelación.',
  'Режим планировщика': 'Modo del planificador',
  'fast / standard / pro — глубина объяснений и детализация.':
    'fast / standard / pro — profundidad de explicaciones y detalle.',
  'mode задаёт глубину подачи: Fast — короткие объяснения (цель, путь, ключевое ограничение), Standard — основные пункты, PRO — полные объяснения, inputRefs и источники.':
    'mode fija la profundidad de presentación: Fast — explicaciones cortas (objetivo, ruta, limitación clave), Standard — puntos principales, PRO — explicaciones completas, inputRefs y fuentes.',
  'На состав плана режим не должен влиять скрытно: различия только в представлении.':
    'El modo no debe afectar ocultamente a la composición del plan: las diferencias son solo de presentación.',
  'Путь сборки плана': 'Ruta de construcción del plan',
  'ready (готовая программа) или data (генерация по данным).': 'ready (programa listo) o data (generación por datos).',
  'path выбирает путь: готовая программа (ready, с provenance/faithful/adapt) или генерация по данным (data).':
    'path elige la ruta: programa listo (ready, con provenance/faithful/adapt) o generación por datos (data).',
  'Оба пути дают объяснения; для ready указываются программа и режим адаптации.':
    'Ambas rutas dan explicaciones; para ready se indican el programa y el modo de adaptación.',
  'Уровень детализации объяснений': 'Nivel de detalle de las explicaciones',
  'brief / standard / full — сколько текста показывать.': 'brief / standard / full — cuánto texto mostrar.',
  'explanationLevel управляет глубиной показа: brief — короткие тезисы, standard — основные блоки, full — полные объяснения с источниками.':
    'explanationLevel controla la profundidad de visualización: brief — tesis cortas, standard — bloques principales, full — explicaciones completas con fuentes.',
  'Содержание и id объяснений не меняются от уровня.':
    'El contenido y los id de las explicaciones no cambian con el nivel.',
  'Лимит длительности сессии': 'Límite de duración de la sesión',
  'Верхняя граница времени сессии (мин) для бюджета упражнений.':
    'Límite superior de tiempo de sesión (min) para el presupuesto de ejercicios.',
  'maxSessionMinutes ограничивает время сессии: движок учитывает его при составе/подборе упражнений.':
    'maxSessionMinutes limita el tiempo de sesión: el motor lo tiene en cuenta al componer/seleccionar ejercicios.',
  'Если оценка длительности превышает лимит, в объяснении сессии появляется подсказка сократить аксессуары.':
    'Si la duración estimada supera el límite, en la explicación de la sesión aparece una sugerencia de recortar accesorios.',
  'Вход влияет на объяснения через inputRefs ({0}).':
    'La entrada influye en las explicaciones mediante inputRefs ({0}).',
  'Поле входит в inputRefs объяснений и влияет на сборку плана.':
    'El campo entra en los inputRefs de las explicaciones e influye en la construcción del plan.',
  'Значение по умолчанию — практика движка; при сомнениях выбирайте консервативно.':
    'El valor por defecto es práctica del motor; ante dudas elige de forma conservadora.',
  'Менять поле, не пересобрав план и не проверив объяснения.':
    'Cambiar el campo sin reconstruir el plan y sin revisar las explicaciones.',
  'После изменения поля пересоберите план.': 'Tras cambiar el campo, reconstruye el plan.',
  'влияет на подбор веса/процентов и границ нагрузки': 'influye en la selección de peso/porcentajes y límites de carga',
  'влияет на целевые сеты/лимиты, если поле про объём':
    'influye en las series/límites objetivo si el campo trata de volumen',
  'см. правило влияния в тексте поля': 'ver la regla de impacto en el texto del campo',
  'влияет на RIR-коридор, если поле про усилие/готовность':
    'influye en el corredor de RIR si el campo trata de esfuerzo/preparación',
  'влияет на холд/изометрию, если поле про время/возврат': 'influye en isometría si el campo trata de tiempo/retorno',
  'При изменении поля план пересобирается; объяснения и inputRefs пересчитываются.':
    'Al cambiar el campo el plan se reconstruye; las explicaciones y los inputRefs se recalculan.',
  'Нужно другое значение': 'Se necesita otro valor',
  'изменить поле и пересобрать план': 'cambiar el campo y reconstruir el plan',
  'проверить объяснения с этим inputRef': 'revisar las explicaciones con este inputRef',
  'объяснения обновятся детерминированно': 'las explicaciones se actualizan de forma determinista',
  'методика ARM (arm-methodology.ts) / подсказка поля': 'metodología ARM (arm-methodology.ts) / sugerencia del campo',
  'практика/эвристика проекта; источники — в объяснениях плана':
    'práctica/heurística del proyecto; fuentes — en las explicaciones del plan',
  'Поле «{0}»: {1}': 'Campo «{0}»: {1}',
  '{0} Поле «{1}» влияет на решения движка; значение по умолчанию — практика проекта.':
    '{0} El campo «{1}» influye en las decisiones del motor; el valor por defecto es práctica del proyecto.',
  'Термин: {0}': 'Término: {0}',
  'Поле входит во входы плана и объясняется через глоссарий.':
    'El campo forma parte de las entradas del plan y se explica mediante el glosario.',
  'см. определение термина': 'ver la definición del término',
  'При изменении поля план пересобирается; объяснения пересчитываются.':
    'Al cambiar el campo el plan se reconstruye; las explicaciones se recalculan.',
  'объяснения обновятся': 'las explicaciones se actualizarán',
  'Значение по умолчанию — практика проекта, не медицинская норма.':
    'El valor por defecto es práctica del proyecto, no una norma médica.',
  'Менять поле без пересбора и проверки объяснений.':
    'Cambiar el campo sin reconstruir y sin revisar las explicaciones.',
  'Сверяйтесь с определением термина в глоссарии.': 'Consulta la definición del término en el glosario.',
  'глоссарий ARM': 'glosario ARM',
  'Поле «{0}» — как оно влияет на план': 'Campo «{0}» — cómo influye en el plan',
  'Подсказка по полю «{0}»: значение входит во входы плана и меняет связанные объяснения.':
    'Sugerencia del campo «{0}»: el valor forma parte de las entradas del plan y cambia las explicaciones relacionadas.',
  'Поле «{0}» участвует в сборке плана ARM. Изменение значения пересчитывает объяснения, где оно указано в inputRefs;':
    'El campo «{0}» participa en la construcción del plan ARM. Cambiar el valor recalcula las explicaciones donde figura en inputRefs;',
  'конкретные числа и правила — в разделе «Объяснения и источники» (arm-methodology.ts).':
    'las cifras y reglas concretas están en la sección «Explicaciones y fuentes» (arm-methodology.ts).',
  'Поле: {0}.': 'Campo: {0}.',
  'Если значение не задано, действует дефолт движка/практика проекта.':
    'Si el valor no está definido, rige el valor por defecto del motor/la práctica del proyecto.',
  'Поле влияет на решения движка и отображается в inputRefs.':
    'El campo influye en las decisiones del motor y se muestra en inputRefs.',
  'см. объяснения плана/упражнений': 'ver explicaciones del plan/ejercicios',
  'см. объяснения плана/недель': 'ver explicaciones del plan/semanas',
  'см. объяснения упражнений': 'ver explicaciones de ejercicios',
  'Связанные: {0}': 'Relacionados: {0}',
  'Источник: {0}': 'Fuente: {0}',
  'Термин встречается в объяснениях ARM и доступен из глоссария.':
    'El término aparece en las explicaciones ARM y está disponible en el glosario.',
};

export default DICT;
