/** ARM ES словарь — партиция eng-09. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'Дисциплина определяет профиль мышц/тегов/лимитов/тейпера и допустимые упражнения.':
    'La disciplina define el perfil de músculos/etiquetas/límites/taper y los ejercicios permitidos.',
  'Сплит/расписание: явный пресет или авто-подбор при autoSplit/пустом patternId.':
    'Split/horario: preajuste explícito o selección automática con autoSplit/patternId vacío.',
  'Уровень задаёт лимиты объёма, сложность упражнений, капы и тейпер.':
    'El nivel fija los límites de volumen, la complejidad de los ejercicios, los topes y el taper.',
  'Цель определяет фазы, целевые множители объёма, RIR и допустимые методы.':
    'El objetivo determina las fases, los multiplicadores objetivo de volumen, el RIR y los métodos permitidos.',
  'Стиль/техника меняет приоритет упражнений, рабочие углы, MRV-фактор и hook-cap.':
    'El estilo/técnica cambia la prioridad de los ejercicios, los ángulos de trabajo, el factor MRV y el tope de hook.',
  'Горизонт плана (1–52 нед): фазы, делоды, тест-недели и объём.':
    'Horizonte del plan (1–52 sem): fases, descargas, semanas de test y volumen.',
  'Дней/нед: при autoSplit/пустом patternId выбирает/генерирует сплит и расписание; иначе подсказка о несоответствии.':
    'Días/sem: con autoSplit/patternId vacío elige/genera el split y el horario; si no, un aviso de desajuste.',
  'Фокус хвата усиливает MRV/объём выбранного хвата.':
    'El enfoque de agarre refuerza el MRV/volumen del agarre seleccionado.',
  'Приоритет имплемента (bias) в выборе упражнений хвата.':
    'Prioridad de implemento (bias) en la selección de ejercicios de agarre.',
  'Базовые рабочие максимумы для расчёта кг; при отсутствии вес = 0/ориентир.':
    'Máximos de trabajo base para calcular kg; si faltan, peso = 0/referencia.',
  'Точные веса по exerciseId перекрывают мышцевую базу workMax.':
    'Los pesos exactos por exerciseId prevalecen sobre la base muscular workMax.',
  'Слабые точки повышают MRV/приоритет и корректируются упражнениями.':
    'Los puntos débiles aumentan el MRV/prioridad y se corrigen con ejercicios.',
  'Сильные стороны получают поддерживающий объём ×0.9 (если не слабая зона/фокус/спец-блок) — приоритет слабым зонам; учитываются в подсказке техники.':
    'Los puntos fuertes reciben volumen de mantenimiento ×0.9 (salvo zona débil/enfoque/bloque especial) — prioridad a las zonas débiles; se tienen en cuenta en la sugerencia de técnica.',
  'Фокус-группа усиливает целевой акцент в объёме и выборе.':
    'El grupo de enfoque amplifica el acento objetivo en volumen y selección.',
  'Специализация включает блоки приоритетного объёма.': 'La especialización activa bloques de volumen prioritario.',
  'Явное расписание спец-блоков (недели/цели/доноры/tradeoff).':
    'Horario explícito de bloques especiales (semanas/objetivos/donantes/tradeoff).',
  'Доля стола: финализатор гарантирует минимум столовой/технической работы.':
    'Cuota de mesa: el finalizador garantiza un mínimo de trabajo de mesa/técnico.',
  'Доступное оборудование фильтрует каталог; gymProfileId расширяет/сужает набор.':
    'El equipamiento disponible filtra el catálogo; gymProfileId amplía/reduce el conjunto.',
  'Травмы: volume/weight/reps-капы и исключение опасных упражнений.':
    'Lesiones: topes de volume/weight/reps y exclusión de ejercicios peligrosos.',
  'Ограничения мобильности блокируют упражнения по паттерну/ROM.':
    'Las restricciones de movilidad bloquean ejercicios por patrón/ROM.',
  'Любимые упражнения получают приоритет в выборе (мягкое предпочтение).':
    'Los ejercicios favoritos reciben prioridad en la selección (preferencia suave).',
  'Исключённые упражнения не выбираются и не возвращаются финализатором.':
    'Los ejercicios excluidos no se seleccionan ni los restaura el finalizador.',
  'Дата старта плана: якорь фаз/пиков/тейпера; при отсутствии — local fallback только в UI-слое.':
    'Fecha de inicio del plan: ancla de fases/picos/taper; si falta, un fallback local solo en la capa de UI.',
  'Пол влияет на весогонку/женскую безопасность/WAF-класс.':
    'El sexo influye en la bajada de peso/seguridad femenina/clase WAF.',
  'Целевая/стартовая весовая категория: авторасчёт WAF-класса и нормативные предупреждения.':
    'Categoría de peso objetivo/inicial: cálculo automático de la clase WAF y avisos normativos.',
  'Состав тела участвует в оценке восстановления/питания (с пометкой эвристики).':
    'La composición corporal participa en la estimación de recuperación/nutrición (marcada como heurística).',
  'HRV (мс) влияет на recoveryMult; при наличии baseline — относительно baseline.':
    'La HRV (ms) influye en recoveryMult; si hay baseline — en relación con el baseline.',
  'Сон (часы) влияет на recoveryMult (мягкий сигнал, эвристика).':
    'El sueño (horas) influye en recoveryMult (señal suave, heurística).',
  'Стресс (0–10) влияет на recoveryMult (мягкий сигнал).': 'El estrés (0–10) influye en recoveryMult (señal suave).',
  'Лабораторный множитель MRV (0.6–1.4) с честной пометкой.':
    'Multiplicador de laboratorio del MRV (0.6–1.4) con marca honesta.',
  'Лабораторные предупреждения выводятся в rationale/экспорт без диагноза.':
    'Los avisos de laboratorio se muestran en el rationale/exportación sin diagnóstico.',
  'ПЭД-дозы legacy: передаются в существующие эвристики adaptForPEDs; без новых доз/порогов.':
    'Dosis PED legacy: se pasan a las heurísticas existentes adaptForPEDs; sin nuevas dosis/umbrales.',
  'Интенсивность курса (legacy) для существующих PED-эвристик; учитывается только при разрешённой фазе.':
    'Intensidad del ciclo (legacy) para las heurísticas PED existentes; solo se usa en una fase permitida.',
  'Профицит калорий — множитель питания в recovery/MRV (эвристика).':
    'Superávit calórico — multiplicador de nutrición en recovery/MRV (heurística).',
  'Белок г/кг — множитель питания в recovery/MRV (эвристика).':
    'Proteína g/kg — multiplicador de nutrición en recovery/MRV (heurística).',
  'Предыдущий план: кросс-мезо база весов и факт-прогрессия.':
    'Plan anterior: base de pesos entre mesociclos y progresión real.',
  'Включает/отключает humerus-кап для side_pressure.': 'Activa/desactiva el tope de húmero para side_pressure.',
  'Возраст: WAF-группа, longevity-делоды (50+), teen/возрастные гейты.':
    'Edad: grupo WAF, descargas de longevidad (50+), controles de edad/teen.',
  'Вес тела: весогонка/WAF-класс/тейпер-заметки.': 'Peso corporal: bajada de peso/clase WAF/notas de taper.',
  'Сторона/доминантная рука: WAF-карта и односторонний акцент.': 'Lado/mano dominante: mapa WAF y acento unilateral.',
  'Сила левой/правой: асимметрия добавляет сеты слабой стороне.':
    'Fuerza izquierda/derecha: la asimetría añade series al lado débil.',
  'Пара-класс WAF: нормативная карта/eligibility, не диагноз.':
    'Clase WAF de para: mapa normativo/elegibilidad, no un diagnóstico.',
  'Дата соревнования: авто-пик, весогонка (предупреждения), адаптивный тейпер.':
    'Fecha de competición: pico automático, bajada de peso (avisos), taper adaptativo.',
  'Формат суперматча: контест-сим (раунды) и подготовка выносливости.':
    'Formato de supermatch: simulación de combate (rondas) y preparación de resistencia.',
  'Спарринг (интенсивность/частота) влияет на лимит стола/объёма и восстановление.':
    'El sparring (intensidad/frecuencia) influye en el límite de mesa/volumen y la recuperación.',
  'Ожидаемый ремень: учитывается в стартовой подготовке/симуляции.':
    'Correa esperada: se tiene en cuenta en la preparación de salida/simulación.',
  'Дневник (sRPE/боль/скорость): ACWR, готовность, авторегуляция, замены.':
    'Diario (sRPE/dolor/velocidad): ACWR, preparación, autorregulación, sustituciones.',
  'Kinovea CSV: метрики траектории используются в коррекциях/выборе.':
    'Kinovea CSV: las métricas de trayectoria se usan en correcciones/selección.',
  'Бенчмарки (RT/Axle/Pinch/Hub/CoC/wrist/pron/cup/side) → оценка workMax.':
    'Benchmarks (RT/Axle/Pinch/Hub/CoC/wrist/pron/cup/side) → estimación de workMax.',
  'Матчап (стиль/рука/дельта веса оппонента) усиливает приоритетные мышцы.':
    'Matchup (estilo/mano/delta de peso del rival) refuerza los músculos prioritarios.',
  'RFD-флаг добавляет speed-блок (5×3 RPE8) в интенсификацию.':
    'El flag RFD añade un bloque de velocidad (5×3 RPE8) a la intensificación.',
  'Силовые/взрывные/скоростные метрики влияют на акценты и rationale.':
    'Las métricas de fuerza/explosividad/velocidad influyen en acentos y rationale.',
  'Grip-RPE фаза/неделя/авто-волна задаёт фазу хвата (исправлено: авто-волна доходит до протокола).':
    'Fase/semana/auto-ola de Grip-RPE fija la fase de agarre (corregido: la auto-ola llega al protocolo).',
  'Лестница имплементов: текущий/результат → следующий имплемент и rationale.':
    'Escalera de implementos: actual/resultado → siguiente implemento y rationale.',
  'Контест-симуляция: последняя неделя -> техника/50% объёма/RIR+2.':
    'Simulación de combate: última semana -> técnica/50% de volumen/RIR+2.',
  'Фолы из Table-IQ журнала: фокус симуляции и коррекций.':
    'Faltas del registro Table-IQ: enfoque de la simulación y correcciones.',
  'Флаг столовой сессии/топлива сухожилий: влияет на распределение стола/добавок.':
    'Flag de sesión de mesa/combustible de tendón: influye en el reparto de mesa/añadidos.',
  'CNS-проверка (тяжёлый хват/план/часы с прошлой тяги) снижает объём при перегрузе.':
    'Control CNS (agarre pesado/plan/horas desde el último tirón) reduce el volumen en sobrecarga.',
  'Table-IQ журнал (фолы/слипы/ремни/центр/победы): коррекции объёма и упражнений.':
    'Registro Table-IQ (faltas/resbalones/correas/centro/victorias): correcciones de volumen y ejercicios.',
  'Дата старта календаря-алиас (если нет planStartWeek) и приоритет пика A/B/C.':
    'Fecha de inicio del calendario alias (si no hay planStartWeek) y prioridad de pico A/B/C.',
  'Серия соревнований (WAF/EW/Super Series/local) влияет на шаблон подготовки/тейпер.':
    'Serie de competiciones (WAF/EW/Super Series/local) influye en la plantilla de preparación/taper.',
  'Именной цикл (фазы/тейпер) применяется при exact-fit или явном согласии.':
    'El ciclo con nombre (fases/taper) se aplica con exact-fit o consentimiento explícito.',
  'Темп прогрессии (%/нед и %/мезо) влияет на недельные множители нагрузки.':
    'Ritmo de progresión (%/sem y %/meso) influye en los multiplicadores semanales de carga.',
  'Рабочий CoC-грейдер: покрытие CoC и лестница гейтов.':
    'Calibrador CoC de trabajo: cobertura CoC y escalera de controles.',
  'Flat pyramid: реально меняет схему подходов тяжёлого дня (или отключён, если не поддерживается).':
    'Pirámide plana: cambia de verdad el esquema de series del día pesado (o se desactiva si no está soportado).',
  'Режимы (bloodflow/pumpkin/akimov/compPeriod) влияют на выбранный протокол/предупреждения; без медицинских обещаний.':
    'Modos (bloodflow/pumpkin/akimov/compPeriod) influyen en el protocolo/avisos elegidos; sin promesas médicas.',
  'Never-fail повышает RIR на 1; singles/brzenk/akimov — протокольные модификаторы.':
    'Never-fail sube el RIR en 1; singles/brzenk/akimov son modificadores de protocolo.',
  'Medley: событие/попытки влияют на приоритет имплементов и расчёт попыток.':
    'Medley: evento/intentos influyen en la prioridad de implementos y el cálculo de intentos.',
  'FOR-7 overreach-блок (только advanced/enhanced) и специализация.':
    'Bloque FOR-7 overreach (solo advanced/enhanced) y especialización.',
  'Проверка оси humerus / разминка / боль в локте / hook-cap — safety-гейты.':
    'Control del eje de húmero / calentamiento / dolor de codo / tope de hook — controles de seguridad.',
  'RIR-паритет StrengthLog и шаг лестницы singles.': 'Paridad de RIR de StrengthLog y paso de la escalera de singles.',
  'Стиль прогрессии (auto/linear/double/wave) и расширенный loadStrategy.':
    'Estilo de progresión (auto/linear/double/wave) y loadStrategy ampliado.',
  'Пики (неделя/приоритет/имя): фазы, объёмы, RIR, тейпер, восстановление.':
    'Picos (semana/prioridad/nombre): fases, volúmenes, RIR, taper, recuperación.',
  'Legs anchor: добавляет сессию ног/кор-якоря (clamp MRV).':
    'Ancla de piernas: añade una sesión de piernas/núcleo-ancla (clamp de MRV).',
  'Факт дневника по сессиям: кросс-мезо прогрессия и перегруз-коррекция.':
    'Datos reales del diario por sesión: progresión entre mesociclos y corrección de sobrecarga.',
  'Ротация упражнений (3-недельный цикл) при выборе.': 'Rotación de ejercicios (ciclo de 3 semanas) en la selección.',
  'Готовность red/yellow: делод/снижение объёма (yellow — только opt-in).':
    'Preparación red/yellow: descarga/reducción de volumen (yellow — solo opt-in).',
  'Возврат к нагрузке: капы нагрузки/RIR/холдов на все недели.':
    'Vuelta a la carga: topes de carga/RIR/sostenes para todas las semanas.',
  'MEV-floor для 0-сетовых мышц (opt-in список).': 'MEV-floor para músculos con 0 series (lista opt-in).',
  'Интенсив-техники (drop-set +1 сет на pump-isolation при гипертрофии).':
    'Técnicas de intensidad (drop-set +1 serie en pump-isolation en hipertrofia).',
  'Недельные чек-ины: тренд боли → делод недели 1 и rationale.':
    'Revisiones semanales: tendencia de dolor → descarga de la semana 1 y rationale.',
  'Приоритет плечевой стабильности (ER:IR): shoulder_stab +15% в пределах MRV.':
    'Prioridad de estabilidad de hombro (ER:IR): shoulder_stab +15% dentro del MRV.',
  'Калибровка workMax (тест/повторы/RIR/холд) и флаг ожидания тест-блока.':
    'Calibración de workMax (test/reps/RIR/sostén) y flag de espera de bloque de test.',
  'Частота тест-недель (finalize вставляет тест-блок).':
    'Frecuencia de semanas de test (finalize inserta un bloque de test).',
  'Приоритет покрытия: +упражнения/+сеты и донор-минимум.':
    'Prioridad de cobertura: +ejercicios/+series y mínimo de donante.',
  'Акцент на бицепс (чередование incline/preacher).': 'Acento en bíceps (alternando incline/preacher).',
  'Болевой монитор 24/48ч: stop/deload → делод недели 1.':
    'Monitor de dolor 24/48 h: stop/deload → descarga de la semana 1.',
  'ACWR-опасные мышцы: ×0.8 первые 2 недели.': 'Músculos en riesgo ACWR: ×0.8 las 2 primeras semanas.',
  'MEV-калибровка по факту меняет нижний клэмп цели/floor.':
    'La calibración MEV real cambia el clamp inferior de objetivo/floor.',
  'Адаптивный тейпер по готовности/ACWR и явный acwrRatio.':
    'Taper adaptativo por preparación/ACWR y acwrRatio explícito.',
  'Режим Быстрый/Обычный/Про: видимые поля, дефолты, глубина объяснений; не меняет план при равных resolved-входах.':
    'Modo Rápido/Normal/Pro: campos visibles, valores por defecto, profundidad de explicaciones; no cambia el plan con entradas resueltas iguales.',
  'Путь ready/data: маршрут UI; после выбора работает соответствующий движок.':
    'Ruta ready/data: recorrido de UI; tras la selección funciona el motor correspondiente.',
  'Авто-подбор/генерация сплита под daysPerWeek/время/оборудование, когда patternId пуст или auto.':
    'Selección/generación automática de split según daysPerWeek/tiempo/equipamiento cuando patternId está vacío o es auto.',
  'Целевой объём MEV/MAV/MRV меняет целевые сеты и статус объёма (с границами MRV).':
    'El volumen objetivo MEV/MAV/MRV cambia las series objetivo y el estado del volumen (con límites MRV).',
  'Вход в мезоцикл (preloaded/flat/standard) меняет ранние недельные множители объёма.':
    'La entrada al mesociclo (preloaded/flat/standard) cambia los multiplicadores semanales tempranos de volumen.',
  'Волна объёма внутри фазы (детерминированный профиль недель).':
    'Ola de volumen dentro de la fase (perfil determinista de semanas).',
  'Лимит времени сессии: финализатор подрезает упражнения/сеты под бюджет минут.':
    'Límite de tiempo de la sesión: el finalizador recorta ejercicios/series al presupuesto de minutos.',
  'Стратегия прогрессии: auto/linear/double/wave/double_progression/rpe_based/top_set_backoff/mixed_weekly.':
    'Estrategia de progresión: auto/linear/double/wave/double_progression/rpe_based/top_set_backoff/mixed_weekly.',
  'Авто-делоад при ACWR/готовности/факте (доп. триггер недельного делода).':
    'Auto-descarga por ACWR/preparación/datos reales (disparador extra de la descarga semanal).',
  'Тип делоада (volume/neural/mini/full_rest) меняет глубину разгрузки и заметки.':
    'Tipo de descarga (volume/neural/mini/full_rest) cambia la profundidad de descarga y las notas.',
  'Стаж (лет) влияет на интерпретацию объёма/уровня и предупреждения.':
    'La antigüedad de entrenamiento (años) influye en la interpretación de volumen/nivel y los avisos.',
  'Ручной множитель восстановления 0.6–1.5 перекрывает расчётный recoveryMult.':
    'El multiplicador manual de recuperación 0.6–1.5 anula el recoveryMult calculado.',
  'HRV baseline (мс) для расчёта относительного отклонения без скрытого чтения стора.':
    'Baseline de HRV (ms) para calcular la desviación relativa sin leer el store oculto.',
  'HRV z-оценка (если задана) — мягкая поправка восстановления.':
    'Puntuación z de HRV (si se indica) — ajuste suave de recuperación.',
  'Общая болезненность 0–10: ≥7 снижает объём недели 1 (эвристика, практика).':
    'Dolor muscular general 0–10: ≥7 reduce el volumen de la semana 1 (heurística, práctica).',
  'VBT-потеря скорости (%%) по упражнению: авторегуляция/предупреждение.':
    'Pérdida de velocidad VBT (%%) por ejercicio: autorregulación/aviso.',
  'Профиль зала (full_gym/home_minimal/travel) задаёт набор доступного оборудования.':
    'Perfil de gimnasio (full_gym/home_minimal/travel) define el equipamiento disponible.',
  'Шаг округления нагрузки (кг) для расчёта весов.': 'Paso de redondeo de carga (kg) para calcular los pesos.',
  'Ограничение осевой нагрузки: исключает осевые упражнения/якорь ног.':
    'Restricción de carga axial: excluye ejercicios axiales/ancla de piernas.',
  'Меньше многосуставных: снижает приоритет compound-упражнений.':
    'Menos multiarticulares: reduce la prioridad de los ejercicios compound.',
  'Серия прошлых планов: кросс-мезо прогрессия и ротация.':
    'Serie de planes anteriores: progresión entre mesociclos y rotación.',
  'Недавняя история упражнений: ротация/снижение повторов.':
    'Historial reciente de ejercicios: rotación/reducción de repeticiones.',
  'ID готовой программы: компиляция через arm-ready-program.engine (faithful/adapt).':
    'ID del programa listo: compilación mediante arm-ready-program.engine (faithful/adapt).',
  'Режим адаптации готовой программы: faithful или adapt с diff.':
    'Modo de adaptación del programa listo: faithful o adapt con diff.',
  'Целевая длина адаптированной программы (недели).': 'Duración objetivo del programa adaptado (semanas).',
  'ПЭД-контекст (ArmPedContext): фазы/классы/предупреждения; только существующие эвристики.':
    'Contexto PED (ArmPedContext): fases/clases/avisos; solo heurísticas existentes.',
  'Статус ПЭД-вопроса: none/declared/declined (declined = без буста).':
    'Estado del tema PED: none/declared/declined (declined = sin refuerzo).',
  'Фаза фарма-контекста: off/on_course/cruise/trt/pct/unknown.':
    'Fase del contexto farmacológico: off/on_course/cruise/trt/pct/unknown.',
  'Связанные вещества из фарма-профиля/ручного контекста (read-only, без назначений).':
    'Sustancias relacionadas del perfil farmacológico/contexto manual (solo lectura, sin prescripciones).',
  'Организация правил (WAF/AUSA/IronMind/local) для meet/eligibility/попыток.':
    'Organización de reglas (WAF/AUSA/IronMind/local) para meet/elegibilidad/intentos.',
  'Глубина объяснений (brief/standard/full); не меняет план.':
    'Profundidad de explicaciones (brief/standard/full); no cambia el plan.',
  'Версия контракта входа для миграций сохранённых данных.':
    'Versión del contrato de entrada para migraciones de datos guardados.',
  'Rolling Thunder (60мм, 2 3/8")': 'Rolling Thunder (60 mm, 2 3/8")',
  'Хват ~по центру вращающейся ручки (15" Olympic pin + карабин), ручка ~параллельна земле; thumbless запрещён; касание невращающейся части = No lift':
    'Agarre aproximadamente centrado en el mango giratorio (15" Olympic pin + mosquetón), mango aproximadamente paralelo al suelo; thumbless prohibido; tocar la parte no giratoria = No lift',
  '1 минута после вызова имени; контроль 1с до down-сигнала; ручка/рука не касаются тела':
    '1 minuto tras el aviso del nombre; control de 1 s antes de la señal down; mango/brazo no tocan el cuerpo',
  '60с после вызова: без лимита попыток в эту минуту; промах = попыток больше нет (AUSA-hosted RT PDF; IronMind live — 1 мин после вызова, без лимита попыток, 1 с контроль до down-сигнала); «заявки только вверх» — не правило RT, а эвристика LMS-формата (зависит от регламента)':
    '60 s tras el aviso: sin límite de intentos en ese minuto; fallo = no hay más intentos (PDF AUSA-hosted RT; IronMind live — 1 min tras el aviso, sin límite de intentos, 1 s de control antes de la señal down); «solicitudes solo hacia arriba» — no es regla de RT, sino heurística del formato LMS (depende del reglamento)',
  'Протяжка рукой/ручкой вверх по ноге = немедленный No lift':
    'Arrastrar hacia arriba por la pierna con la mano/mango = No lift inmediato',
  'Касание невращающейся части': 'Tocar la parte no giratoria',
  'Касание тела / опора': 'Contacto con el cuerpo / apoyo',
  'Сброс до down-сигнала / нет 1с контроля': 'Soltar antes de la señal down / sin control de 1 s',
  'Кроме мела — ничего': 'Nada más que magnesio',
  'IronMind WR (live 2026-12-19): M 130.5 / F 77.2 (Гайдученко 22.09.2012); AUSA Rolling Thunder leaderboard: W80+ Hafsa Mason 80.0 — классовый лидерборд, не абсолютный WR (M125+ Тюкалов 130.5); шкала приложения — 77.2':
    'IronMind WR (live 2026-12-19): M 130.5 / F 77.2 (Gaiduchenko 22.09.2012); leaderboard AUSA Rolling Thunder: W80+ Hafsa Mason 80.0 — leaderboard de clase, no WR absoluto (M125+ Tyukalov 130.5); escala de la app — 77.2',
  'Apollon Axle (2″ = 51 мм)': 'Apollon Axle (2″ = 51 mm)',
  'Только DOH, костяшки вперёд; thumbless и hook запрещены; сумо разрешено; лямки/разнохват нельзя':
    'Solo DOH, nudillos al frente; thumbless y hook prohibidos; sumo permitido; correas/agarre mixto no permitidos',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала. AUSA-hosted PDF: время стартует, когда Axle загружен — 60с, чтобы начать подъём (пункта про 1с/лимит попыток в PDF нет)':
    'IronMind live (2026-12-19): 1 minuto tras el aviso, intentos en el minuto sin límite, control de 1 s antes de la señal down. PDF AUSA-hosted: el tiempo empieza cuando el Axle está cargado — 60 s para iniciar el levantamiento (el PDF no tiene punto sobre 1 s/límite de intentos)',
  'IronMind live: 1 минута после вызова, без лимита попыток в минуту; AUSA-hosted PDF не задаёт лимит 4 попыток и шаг 5/10 кг; Rising Bar — до 4 успешных попыток (регламент формата), LMS — 60с/без лимита попыток':
    'IronMind live: 1 minuto tras el aviso, sin límite de intentos en el minuto; el PDF AUSA-hosted no fija límite de 4 intentos ni paso de 5/10 kg; Rising Bar — hasta 4 intentos válidos (reglamento del formato), LMS — 60 s/sin límite de intentos',
  'Отдых на бёдрах / движение вниз': 'Apoyo en los muslos / movimiento hacia abajo',
  'Сброс до down-сигнала / не возврат на платформу': 'Soltar antes de la señal down / no volver a la plataforma',
  'Колени не заблокированы / плечи не назад': 'Rodillas no bloqueadas / hombros no hacia atrás',
  'Thumbless или hook': 'Thumbless o hook',
  'Разнохват / лямки': 'Agarre mixto / correas',
  'IronMind WR: M 237.5 / F 137.9; AUSA Axle leaderboard: W80+ top 132.5, M125+ 237.5 (классовый). Worlds 2026 — отдельный Axle 60мм (2 3/8"): 60с на завершение подъёма после вызова, без пункта «без лимита попыток»':
    'IronMind WR: M 237.5 / F 137.9; leaderboard AUSA Axle: W80+ top 132.5, M125+ 237.5 (por clase). Worlds 2026 — Axle 60 mm (2 3/8") aparte: 60 s para completar el levantamiento tras el aviso, sin el punto «sin límite de intentos»',
  'Saxon Bar 3"×4" (80×100 мм)': 'Saxon Bar 3"×4" (80×100 mm)',
  'DOH, костяшки вперёд; пальцы/ладони не могут заходить под гриф; thumbless-запрета в правилах Saxon нет':
    'DOH, nudillos al frente; dedos/palmas no pueden ir bajo la barra; no hay prohibición thumbless en las reglas Saxon',
  '60с: по PDF — начать подъём после загрузки грифа; по Google Doc — завершить подъём после вызова имени. Worlds 2026 (2"×5" DL Medley, 60с, обычно 3 пина): промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100':
    '60 s: según PDF — iniciar el levantamiento tras cargar la barra; según Google Doc — completar el levantamiento tras el aviso del nombre. Worlds 2026 (2"×5" DL Medley, 60 s, normalmente 3 pines): fallar en el superior no elimina — vuelta al pin anterior; 1 repetición en el 2.º pin > 100 repeticiones en el 1.º; puntos 50/70/80, los 3 → repeticiones hasta 100',
  'Super Series 2026 (Stage 1): без лимита попыток, но хост обязан объявить лимит, если он есть; промах = закончил, ниже идти нельзя; минимального шага увеличения нет (хост обязан объявить, если шаг ограничен)':
    'Super Series 2026 (Stage 1): sin límite de intentos, pero el anfitrión debe anunciar el límite si existe; fallo = terminado, no se puede bajar; no hay paso mínimo de aumento (el anfitrión debe anunciar si el paso está limitado)',
  'Пальцы/ладони под грифом': 'Dedos/palmas bajo la barra',
  'Пересгибание коленей (rebending knees)': 'Volver a doblar las rodillas (rebending knees)',
  'Захват не DOH / костяшки не вперёд': 'Agarre no DOH / nudillos no al frente',
  'Попытка на меньшем весе после промаха (Super Series: нельзя)':
    'Intento con menos peso tras un fallo (Super Series: no permitido)',
  'Единого абсолютного WR нет: AUSA 3"×4" leaderboard top M 142.5 / F 83; AUSA 2"×5" top M 140.6 / F 78 (классовые). Внутренний ориентир приложения 133 — не WR':
    'No hay un WR absoluto único: leaderboard AUSA 3"×4" top M 142.5 / F 83; AUSA 2"×5" top M 140.6 / F 78 (por clase). La referencia interna de la app, 133, no es un WR',
  '15" pin; на старте все 5 подушечек пальцев рабочей руки касаются плиты у основания Hub; хват «дверная ручка» запрещён; Hub ~параллельно земле':
    '15" pin; en la salida las 5 yemas de la mano de trabajo tocan la placa en la base del Hub; agarre «de pomo de puerta» prohibido; Hub aproximadamente paralelo al suelo',
  'IronMind live (2026-12-19): 1 минута после вызова, попыток в минуту без лимита, контроль 1с до down-сигнала, встать прямо и ждать down-сигнал; AUSA-hosted PDF: 1 минута, без лимита попыток (1с явно не прописана, фразы «fail = no further» нет)':
    'IronMind live (2026-12-19): 1 minuto tras el aviso, intentos en el minuto sin límite, control de 1 s antes de la señal down, ponerse recto y esperar la señal down; PDF AUSA-hosted: 1 minuto, sin límite de intentos (1 s no se indica explícitamente, no hay la frase «fail = no further»)',
  '60с после вызова: без лимита попыток в минуту (лимита 4 попыток нет). Freestyle Hub (Super Series Stage 2, «Grip Genie/IronMind Hub (Freestyle) DL»): любая комбинация пальцев выше фланца / вокруг периметра (не внутрь круга), не все пальцы обязаны касаться на старте; pin 10–15", 1 минута, без лимита попыток':
    '60 s tras el aviso: sin límite de intentos en el minuto (no hay límite de 4 intentos). Freestyle Hub (Super Series Stage 2, «Grip Genie/IronMind Hub (Freestyle) DL»): cualquier combinación de dedos por encima de la brida / alrededor del perímetro (no hacia dentro del círculo), no todos los dedos tienen que tocar en la salida; pin 10–15", 1 minuto, sin límite de intentos',
  'Хват «дверной ручкой»': 'Agarre «de pomo de puerta»',
  'Не все 5 подушечек на базе Hub на старте (Traditional)':
    'No las 5 yemas en la base del Hub en la salida (Traditional)',
  'Касание тела': 'Contacto con el cuerpo',
  'Наклон Hub / не параллельно земле': 'Inclinación del Hub / no paralelo al suelo',
  'Нет стойки прямо / сброс до down-сигнала': 'No estar recto / soltar antes de la señal down',
  'IronMind WR: M 44.80 / F 28.51; AUSA Traditional Hub leaderboard top: M 40.8 / F 23.0 (классовый лидерборд)':
    'IronMind WR: M 44.80 / F 28.51; top del leaderboard AUSA Traditional Hub: M 40.8 / F 23.0 (leaderboard de clase)',
  'Хват по центру блока; 15" Olympic pin IronMind + карабин; блок ~параллельно земле; thumbless запрещён; вес включает Block + pin + карабин = 7.5 lb / 3.4 кг':
    'Agarre centrado en el bloque; 15" Olympic pin IronMind + mosquetón; bloque aproximadamente paralelo al suelo; thumbless prohibido; el peso incluye Block + pin + mosquetón = 7.5 lb / 3.4 kg',
  'IronMind live (2026-12-19): 1 минута после вызова; контроль 1с до down-сигнала; ждать down-сигнал; только обычный мел (жидкий запрещён). AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ/событие: 1 минута после вызова, без лимита попыток, thumbless запрещён, pin 15" IronMind, ~параллель, ждать down-сигнал, только мел (явного «1с» в PDF нет)':
    'IronMind live (2026-12-19): 1 minuto tras el aviso; control de 1 s antes de la señal down; esperar la señal down; solo magnesio normal (líquido prohibido). PDF AUSA-hosted Blockbuster Pinch Block — documento/evento aparte: 1 minuto tras el aviso, sin límite de intentos, thumbless prohibido, pin 15" IronMind, aproximadamente paralelo, esperar la señal down, solo magnesio (no hay «1 s» explícito en el PDF)',
  '60с после вызова: неограниченное число попыток в эту минуту (без лимита попыток)':
    '60 s tras el aviso: número ilimitado de intentos en ese minuto (sin límite de intentos)',
  'Сброс/движение вниз до down-сигнала / нет 1с контроля (IronMind live)':
    'Soltar/movimiento hacia abajo antes de la señal down / sin control de 1 s (IronMind live)',
  'Не по центру блока': 'No centrado en el bloque',
  'Блок не ~параллелен земле': 'Bloque no aproximadamente paralelo al suelo',
  'Кроме обычного мела — ничего (жидкий мел запрещён)': 'Nada más que magnesio normal (magnesio líquido prohibido)',
  'IronMind WR (live 2026-12-19): M 51.40 (Толонен 09.06.2018) / F 31.55 (Робертс 13.05.2017); AUSA IronMind Block leaderboard top M 46.49 / F 21.1 — классовый, ниже WR; AUSA-hosted Blockbuster Pinch Block PDF — отдельный документ; обобщённый блок хаба 80/45 — не WR IronMind Block':
    'IronMind WR (live 2026-12-19): M 51.40 (Tolonen 09.06.2018) / F 31.55 (Roberts 13.05.2017); top del leaderboard AUSA IronMind Block M 46.49 / F 21.1 — por clase, por debajo del WR; PDF AUSA-hosted Blockbuster Pinch Block — documento aparte; el bloque genérico del hub 80/45 no es el WR de IronMind Block',
  '10–15" pin; хват по центру, ~параллельно; thumbless запрещён, hook запрещён; свободная рука не касается тела/снаряда; касание невращающейся части = No lift; протяжка вверх по ноге = No lift':
    '10–15" pin; agarre centrado, aproximadamente paralelo; thumbless prohibido, hook prohibido; la mano libre no toca cuerpo/implemento; tocar la parte no giratoria = No lift; arrastrar hacia arriba por la pierna = No lift',
  '60с на завершение подъёма после вызова имени (Google Doc Raptor)':
    '60 s para completar el levantamiento tras el aviso del nombre (Google Doc Raptor)',
  'Super Series Stage 1 (One Hand 1.75" Raptor DL): неограниченно попыток (хост может ограничить), промах = закончил / ниже идти нельзя, минимального шага нет; в самом Google Doc Raptor нет текста про LMS/unlimited/only-up':
    'Super Series Stage 1 (One Hand 1.75" Raptor DL): intentos ilimitados (el anfitrión puede limitarlo), fallo = terminado / no se puede ir más abajo, no hay paso mínimo; el propio Google Doc Raptor no tiene texto sobre LMS/unlimited/only-up',
  'Протяжка рукой/ручкой вверх по ноге = No lift': 'Arrastrar hacia arriba por la pierna con la mano/mango = No lift',
  'Hook (замок)': 'Hook (enganche)',
  'Свободная рука касается тела/снаряда': 'La mano libre toca el cuerpo/implemento',
  'AUSA 1.75" Raptor leaderboard: top M 127.5 / F 82.5 — классовый лидерборд, единого абсолютного WR нет':
    'Leaderboard AUSA 1.75" Raptor: top M 127.5 / F 82.5 — leaderboard de clase, no hay un WR absoluto único',
  'Аутентичный Rogue Grandfather Clock или Grip Genie Hilt; pin ≤15"; thumbless запрещён; пальцы не под низ; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'Auténtico Rogue Grandfather Clock o Grip Genie Hilt; pin ≤15"; thumbless prohibido; dedos no por debajo; la mano libre no toca el cuerpo; el peso puede girar — si gira en el lockout no se da señal down',
  '1 минута после вызова имени; блоки под ноги разрешены; без видео-апелляции':
    '1 minuto tras el aviso del nombre; bloques bajo los pies permitidos; sin apelación en vídeo',
  'В минуту после вызова — без лимита попыток; промах = попыток больше нет. Super Series Stage 1 (Rogue Grandfather Clock DL): промах = закончил / ниже нельзя; минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'En el minuto tras el aviso — sin límite de intentos; fallo = no hay más intentos. Super Series Stage 1 (Rogue Grandfather Clock DL): fallo = terminado / no se puede bajar; no hay paso mínimo de aumento (el anfitrión debe anunciar el límite si existe)',
  'Пальцы под низ': 'Dedos por debajo',
  'Свободная рука касается тела': 'La mano libre toca el cuerpo',
  'Опора весом на ноги (случайное касание ноги/диска допустимо)':
    'Peso apoyado en las piernas (contacto accidental con pierna/disco permitido)',
  'Промах → ниже идти нельзя (Super Series)': 'Fallo → no se puede bajar (Super Series)',
  'Внутренний ориентир приложения, не WR; AUSA Rogue GFC leaderboard top: M 137.2 / F 100.2 (классовый лидерборд)':
    'Referencia interna de la app, no WR; top del leaderboard AUSA Rogue GFC: M 137.2 / F 100.2 (leaderboard de clase)',
  'Официальная SSE Anvil; Olympic loading pin ≤15" + карабин; thumbless запрещён; чрезмерно широкая сумо-стойка запрещена; свободная рука не касается тела; вес может вращаться — при вращении на локауте down-сигнал не даётся':
    'SSE Anvil oficial; Olympic loading pin ≤15" + mosquetón; thumbless prohibido; postura sumo excesivamente ancha prohibida; la mano libre no toca el cuerpo; el peso puede girar — si gira en el lockout no se da señal down',
  '60с после вызова: без лимита попыток в минуту; промах = попыток больше нет (лимита 4 попыток нет)':
    '60 s tras el aviso: sin límite de intentos en el minuto; fallo = no hay más intentos (no hay límite de 4 intentos)',
  'Чрезмерно широкая сумо-стойка': 'Postura sumo excesivamente ancha',
  'Вращение на локауте — down-сигнала нет': 'Rotación en el lockout — sin señal down',
  'Внутренний ориентир приложения, не WR; SSE (Staniewicz) Anvil ≠ Rogue Anvil: AUSA Rogue Anvil leaderboard top M 117.9 / F 90.7; лидерборда SSE Anvil не найдено':
    'Referencia interna de la app, no WR; SSE (Staniewicz) Anvil ≠ Rogue Anvil: top del leaderboard AUSA Rogue Anvil M 117.9 / F 90.7; no se encontró leaderboard de SSE Anvil',
  'Аутентичная текущая ручка; 15" Olympic pin; хват по центру, ~параллельно; DOH; thumbless запрещён; контакт с телом запрещён, кроме случайного':
    'Mango actual auténtico; 15" Olympic pin; agarre centrado, aproximadamente paralelo; DOH; thumbless prohibido; contacto con el cuerpo prohibido salvo accidental',
  '1 минута после вызова имени; попыток в минуту — без лимита; промах = попыток больше нет':
    '1 minuto tras el aviso del nombre; intentos en el minuto — sin límite; fallo = no hay más intentos',
  '60с после вызова: без лимита попыток; промах = попыток больше нет (COUNTRY CRUSH RULES v2024; шага 2.5/5 кг нет)':
    '60 s tras el aviso: sin límite de intentos; fallo = no hay más intentos (COUNTRY CRUSH RULES v2024; no hay paso de 2.5/5 kg)',
  'Протяжка вверх по ноге = No lift': 'Arrastrar hacia arriba por la pierna = No lift',
  'Контакт с телом (кроме случайного)': 'Contacto con el cuerpo (salvo accidental)',
  'Разнохват / не DOH': 'Agarre mixto / no DOH',
  'Внутренний ориентир приложения, не WR; AUSA 2" Country Crush leaderboard top: M 220.4 / F 132.5 (мастер; Carl Myerscough 220.0 в личной таблице) — «лучший известный ~198» устарел':
    'Referencia interna de la app, no WR; top del leaderboard AUSA 2" Country Crush: M 220.4 / F 132.5 (máster; Carl Myerscough 220.0 en tabla personal) — el «mejor conocido ~198» está desactualizado',
  'Genuine Blue Fat Gripz; гриф 20 кг или 45 lb; диаметр ≥27 мм; DOH костяшки вперёд; thumbless и hook запрещены; сумо разрешено':
    'Genuine Blue Fat Gripz; barra de 20 kg o 45 lb; diámetro ≥27 mm; DOH nudillos al frente; thumbless y hook prohibidos; sumo permitido',
  'Super Series Stage 2: официальное событие «Two Hand DOH Blue Fat Gripz DL»; «all for max weight in one minute» — 1 минута после вызова имени':
    'Super Series Stage 2: evento oficial «Two Hand DOH Blue Fat Gripz DL»; «all for max weight in one minute» — 1 minuto tras el aviso del nombre',
  'Super Series: без лимита попыток (хост может ограничить), промах = закончил / ниже нельзя, минимального шага увеличения нет (хост обязан объявить лимит, если он есть)':
    'Super Series: sin límite de intentos (el anfitrión puede limitarlo), fallo = terminado / no se puede bajar, no hay paso mínimo de aumento (el anfitrión debe anunciar el límite si existe)',
  Лямки: 'Correas',
  'Не DOH / костяшки не вперёд': 'No DOH / nudillos no al frente',
  'Ориентира нет (лидерборда нет) — только кг (честно); официальное событие Super Series Stage 2, а не просто тренажёрный аксессуар':
    'Sin referencia (no hay leaderboard) — solo kg (honesto); evento oficial de Super Series Stage 2, no un simple accesorio de gimnasio',
  'LMS (General Rules, 2026): открывающий вес обязателен; 60с после вызова имени, попыток внутри минуты без лимита; промах = попыток больше нет. Шаг 2.5/5 кг — эвристика приложения: правила шаг не фиксируют (Super Series: минимального увеличения нет, хост обязан объявить лимиты). 1с контроль до down-сигнала — правило живых страниц IronMind (RT/Axle/Hub/Block), не общее правило LMS-формата AUSA; RT: только мел.':
    'LMS (General Rules, 2026): el peso de apertura es obligatorio; 60 s tras el aviso del nombre, intentos dentro del minuto sin límite; fallo = no hay más intentos. El paso de 2.5/5 kg es heurística de la app: las reglas no fijan paso (Super Series: no hay aumento mínimo, el anfitrión debe anunciar los límites). 1 s de control antes de la señal down — regla de las páginas live de IronMind (RT/Axle/Hub/Block), no regla general del formato LMS de AUSA; RT: solo magnesio.',
  'WAF Anti-Doping — запрещённые субстанции (WAF ссылается на актуальный WADA Prohibited List)':
    'WAF Anti-Doping — sustancias prohibidas (WAF remite a la lista actual WADA Prohibited List)',
  'Harm reduction (нейтрально): препараты вне инструкции (off-label); не начинайте, не меняйте и не прекращайте приём без врача; проверяйте актуальный WADA Prohibited List и правила WAF/WADA (WAF Anti-Doping) перед стартом (приложение не проверяет статус вещества автоматически).':
    'Harm reduction (neutral): fármacos fuera de indicación (off-label); no empieces, cambies ni dejes el uso sin un médico; consulta la WADA Prohibited List vigente y las reglas WAF/WADA (WAF Anti-Doping) antes de empezar (la app no verifica el estado de la sustancia automáticamente).',
  'ААС/ПЭД связаны с сердечно-сосудистыми рисками (гипертрофия миокарда, фиброз, аритмии, риск внезапной сердечной смерти; Baranov 2026, PMID 42881983). При одышке, боли в груди, перебоях — прекратить нагрузку и обратиться к врачу.':
    'AAS/PED se asocian con riesgos cardiovasculares (hipertrofia miocárdica, fibrosis, arritmias, riesgo de muerte súbita cardíaca; Baranov 2026, PMID 42881983). Con disnea, dolor en el pecho o palpitaciones — detén la carga y consulta a un médico.',
  'Фаза ПКТ (восстановление): тренировочный объём не повышаем; ориентир — самочувствие, сон, боль и рекомендации врача. Планировщик не назначает ПКТ-препараты и схемы.':
    'Fase PCT (recuperación): no aumentamos el volumen de entrenamiento; la referencia es cómo te sientes, el sueño, el dolor y las indicaciones del médico. El planificador no prescribe fármacos ni esquemas de PCT.',
  'Женский профиль и ПЭД: риск вирилизации и других побочных эффектов — обсудите с врачом; существующий модуль женской безопасности не даёт разрешения на препараты.':
    'Perfil femenino y PED: riesgo de virilización y otros efectos secundarios — consúltalo con un médico; el módulo existente de seguridad femenina no autoriza fármacos.',
  'Возможное взаимодействие между веществами фарма-контекста (модуль pharma-interactions) — обсудите с врачом; это не фармацевтическая проверка и не назначение.':
    'Posible interacción entre las sustancias del contexto farmacológico (módulo pharma-interactions) — consúltalo con un médico; no es una comprobación farmacéutica ni una prescripción.',
  'Возраст до 18 лет: ПЭД-контекст недоступен; план строится без ПЭД-допущений. Обсудите с тренером/врачом.':
    'Menores de 18 años: el contexto PED no está disponible; el plan se construye sin supuestos PED. Consúltalo con un entrenador/médico.',
  'Оценка существующего модуля женской безопасности (female-aas-risk/bb-ped-adaptation); не медицинское заключение — обсудите с врачом.':
    'Evaluación del módulo existente de seguridad femenina (female-aas-risk/bb-ped-adaptation); no es un informe médico — consúltalo con un médico.',
  'Женский профиль и ПЭД: модуль оценки недоступен — обсудите с врачом.':
    'Perfil femenino y PED: el módulo de evaluación no está disponible — consúltalo con un médico.',
  'Модуль женской безопасности недоступен; новых порогов не вводится.':
    'El módulo de seguridad femenina no está disponible; no se introducen nuevos umbrales.',
  'Доза «{0}» не число/отрицательная — не передана в PED-эвристику.':
    'La dosis «{0}» no es un número/negativa — no se pasó a la heurística PED.',
  'Вещество не распознано в фарма-базе (pedDoses): {0} — PED-множитель отключён (×1.00); проверьте название/класс.':
    'Sustancia no reconocida en la base farmacológica (pedDoses): {0} — multiplicador PED desactivado (×1.00); revisa el nombre/clase.',
  'В pedDoses есть вещества вне PED-классов адаптации: {0} — PED-множитель отключён (×1.00).':
    'pedDoses contiene sustancias fuera de las clases PED de adaptación: {0} — multiplicador PED desactivado (×1.00).',
  'Возрастной гейт 18+: ПЭД-контекст не применяется, план без ПЭД-допущений; вещества не вводятся.':
    'Control de edad 18+: no se aplica el contexto PED, el plan va sin supuestos PED; no se introducen sustancias.',
  'ПЭД-контекст: препараты не принимаются — план строится без ПЭД-допущений (множители ×1.00).':
    'Contexto PED: no se toman fármacos — el plan se construye sin supuestos PED (multiplicadores ×1.00).',
  'Контекст ПЭД не указан (отказ отвечать) — план построен без ПЭД-допущений; изменить ответ можно в профиле.':
    'Contexto PED no indicado (se negó a responder) — el plan se construye sin supuestos PED; puedes cambiar la respuesta en el perfil.',
  'Фаза ПКТ — восстановление после курса: PED-множители не применяются (×1.00), без «догоняющих» нагрузок; это тренировочная эвристика, не медицинская рекомендация.':
    'Fase PCT — recuperación tras el ciclo: no se aplican multiplicadores PED (×1.00), sin cargas «de recuperación»; es una heurística de entrenamiento, no una recomendación médica.',
  'В контексте есть нераспознанные вещества — они не влияют на план и не дают множителей.':
    'El contexto contiene sustancias no reconocidas — no influyen en el plan ni dan multiplicadores.',
  'Фаза off (вне курса): PED-множители не применяются (×1.00); план по общим правилам.':
    'Fase off (fuera de ciclo): no se aplican multiplicadores PED (×1.00); el plan sigue las reglas generales.',
  'Фаза ПЭД не указана или не распознана: PED-множители не применяются (×1.00); план по общим правилам.':
    'Fase PED no indicada o no reconocida: no se aplican multiplicadores PED (×1.00); el plan sigue las reglas generales.',
  'Вещество не распознано в фарма-базе: {0} — PED-множитель отключён (×1.00); проверьте название/класс.':
    'Sustancia no reconocida en la base farmacológica: {0} — multiplicador PED desactivado (×1.00); revisa el nombre/clase.',
  'В контексте отмечены нераспознанные вещества — PED-множитель отключён (×1.00); проверьте название/класс.':
    'En el contexto hay sustancias no reconocidas — multiplicador PED desactivado (×1.00); revisa el nombre/clase.',
  'Неизвестное вещество: множитель отключён (×1.00), класс по подстроке не угадывается; проверьте канон фарма-базы.':
    'Sustancia desconocida: multiplicador desactivado (×1.00), la clase no se adivina por subcadena; revisa el canon de la base farmacológica.',
  'В ПЭД-контексте нет распознанных веществ классов ААС/инсулин/MGF/IGF1/ГР — PED-множитель не применяется (×1.00).':
    'En el contexto PED no hay sustancias reconocidas de las clases AAS/insulina/MGF/IGF1/GH — no se aplica el multiplicador PED (×1.00).',
  'Вещества поддержки/ПКТ не дают PED-множителя; план по общим правилам.':
    'Las sustancias de soporte/PCT no dan multiplicador PED; el plan sigue las reglas generales.',
  'Нераспознанное/неподдерживаемое вещество в pedDoses отключает множитель (×1.00), как в текущей pedHonestyNote.':
    'Una sustancia no reconocida/no soportada en pedDoses desactiva el multiplicador (×1.00), como en el pedHonestyNote actual.',
  'Числовые дозы PED не переданы из фарма-контекста — PED-множитель не рассчитывается (ARM не назначает дозы).':
    'No se pasaron dosis numéricas PED del contexto farmacológico — no se calcula el multiplicador PED (ARM no prescribe dosis).',
  'Без переданной из фарма-модуля дозы множитель не выдумывается; план по общим правилам.':
    'Sin una dosis pasada desde el módulo farmacológico no se inventa el multiplicador; el plan sigue las reglas generales.',
  'ПЭД-контекст учтён как тренировочная эвристика (heuristic, не медицинская рекомендация): используются только существующие adaptForPEDs/капы ARM-билдера; ARM не рассчитывает и не назначает дозы.':
    'El contexto PED se tiene en cuenta como heurística de entrenamiento (heuristic, no recomendación médica): solo se usan los adaptForPEDs/topes existentes del constructor ARM; ARM no calcula ni prescribe dosis.',
  'Потолки безопасности (травмы, боль, сухожилия, возврат к нагрузке, лимиты сессий, возраст) остаются жёсткими и не повышаются.':
    'Los techos de seguridad (lesiones, dolor, tendones, vuelta a la carga, límites de sesión, edad) siguen siendo estrictos y no se elevan.',
  'Фаза on_course: PED-множители — существующая эвристика; травмы/боль/сухожильные лимиты не отменяются.':
    'Fase on_course: los multiplicadores PED son la heurística existente; los límites de lesión/dolor/tendón no se anulan.',
  'Фаза cruise/мост: PED-множители — существующая эвристика; объём не выше базовых капов.':
    'Fase cruise/puente: los multiplicadores PED son la heurística existente; el volumen no supera los topes base.',
  'Фаза ТЗТ (trt): контекст учтён как эвристика; ТЗТ не отменяет медицинских ограничений и наблюдения врача.':
    'Fase TRT (trt): el contexto se tiene en cuenta como heurística; la TRT no anula las restricciones médicas ni el seguimiento del médico.',
  'Сердечно-сосудистые риски отмечены предупреждением (Baranov 2026, PMID 42881983); индивидуальный риск не рассчитывается.':
    'Los riesgos cardiovasculares se marcan con un aviso (Baranov 2026, PMID 42881983); el riesgo individual no se calcula.',
  'Женская безопасность: использован существующий модуль оценки без новых порогов; обсудите с врачом.':
    'Seguridad femenina: se usó el módulo de evaluación existente sin nuevos umbrales; consúltalo con un médico.',
  'Возможное взаимодействие отмечено существующим модулем pharma-interactions; это не назначение и не фармацевтическая проверка.':
    'El módulo existente pharma-interactions marca una posible interacción; no es una prescripción ni una comprobación farmacéutica.',
  'Это информация и тренировочный контекст (эвристика), а не медицинская рекомендация: ARM-планировщик не назначает препараты и не рассчитывает дозировки; не начинайте, не меняйте и не прекращайте приём без врача; ААС и другие ПЭД — вне инструкции (off-label) и связаны с рисками, включая сердечно-сосудистые (Baranov 2026, PMID 42881983); проверяйте актуальный WADA Prohibited List и правила WAF/WADA (WAF Anti-Doping) перед стартом (harm reduction, off-label).':
    'Esta es información y contexto de entrenamiento (heurística), no una recomendación médica: el planificador ARM no prescribe fármacos ni calcula dosis; no empieces, cambies ni dejes el uso sin un médico; los AAS y otros PED son off-label y conllevan riesgos, incluidos los cardiovasculares (Baranov 2026, PMID 42881983); consulta la WADA Prohibited List vigente y las reglas WAF/WADA (WAF Anti-Doping) antes de empezar (harm reduction, off-label).',
  'Возраст до 18 лет: ПЭД-контекст недоступен; обсудите со специалистом. {0}':
    'Menores de 18 años: el contexto PED no está disponible; consúltalo con un especialista. {0}',
  'Есть нераспознанные/неподдерживаемые вещества — PED-множители не применяются (×1.00); проверьте название и класс в фарма-базе.':
    'Hay sustancias no reconocidas/no soportadas — no se aplican multiplicadores PED (×1.00); revisa el nombre y la clase en la base farmacológica.',
  'ПЭД-контекст не передан — план без ПЭД-допущений.': 'Contexto PED no transmitido — plan sin supuestos PED.',
  'Возраст до 18 лет — ПЭД-контекст недоступен; план без ПЭД-допущений.':
    'Menores de 18 años — contexto PED no disponible; plan sin supuestos PED.',
  'ПЭД-контекст: препараты не принимаются — план без ПЭД-допущений.':
    'Contexto PED: no se toman fármacos — plan sin supuestos PED.',
  'ПЭД-контекст не указан (отказ отвечать) — план без ПЭД-допущений; изменить ответ можно в профиле.':
    'Contexto PED no indicado (se negó a responder) — plan sin supuestos PED; puedes cambiar la respuesta en el perfil.',
  'вне курса': 'fuera de ciclo',
  курс: 'en ciclo',
  'круиз/мост': 'cruise/puente',
  ТЗТ: 'TRT',
  'ПКТ (восстановление)': 'PCT (recuperación)',
  'не указана': 'no indicada',
  'возраст 18+': 'edad 18+',
  'неизвестное вещество': 'sustancia desconocida',
  'восстановление ПКТ': 'recuperación PCT',
  'кардио-риск': 'riesgo cardio',
  'женский риск': 'riesgo femenino',
  взаимодействия: 'interacciones',
  '; флаги: {0}': '; indicadores: {0}',
  'ПЭД-контекст: фаза {0}; веществ: {1} (распознано {2}){3}.':
    'Contexto PED: fase {0}; sustancias: {1} (reconocidas {2}){3}.',
  'Слабое звено: большой палец (pinch)': 'Eslabón débil: pulgar (pinch)',
  'Слабое звено: сгибатели пальцев (support)': 'Eslabón débil: flexores de dedos (support)',
  'Слабое звено: разгибатели запястья': 'Eslabón débil: extensores de muñeca',
  'Слабое звено: выносливость удержания': 'Eslabón débil: resistencia de sostén',
  'Слабое звено: дробление (crush)': 'Eslabón débil: aplastamiento (crush)',
  'Слабое звено: техника (фолы правил)': 'Eslabón débil: técnica (faltas de reglas)',
  'Слабое звено: асимметрия рук': 'Eslabón débil: asimetría de manos',
  'Стоп: боль — сначала к врачу, не грузить': 'Alto: dolor — primero al médico, no cargar',
  'большой палец': 'pulgar',
  'сгибатели пальцев': 'flexores de dedos',
  'разгибатели запястья': 'extensores de muñeca',
  'выносливость удержания': 'resistencia de sostén',
  дробление: 'aplastamiento',
  техника: 'técnica',
  'асимметрия рук': 'asimetría de manos',
  'боль (стоп)': 'dolor (alto)',
  мобильность: 'movilidad',
  сила: 'fuerza',
  выносливость: 'resistencia',
  щадящая: 'suave',
  'Хват не чиним через нагрузку при боли': 'No arreglamos el agarre con carga si hay dolor',
  'Проверь: локоть (эпикондилит), запястье, большой палец': 'Revisa: codo (epicondilitis), muñeca, pulgar',
  'Вернись к диагностике без боли': 'Vuelve al diagnóstico sin dolor',
  'Скрининг, не диагноз. Боль ≥4 или отёк/онемение — к врачу.':
    'Cribado, no diagnóstico. Dolor ≥4 o hinchazón/entumecimiento — al médico.',
  'Убрать фол: {0}': 'Corregir la falta: {0}',
  'Замер с фолами — тренировочный, не зачётный (IronMind/AUSA).':
    'Una medición con faltas es de entrenamiento, no válida (IronMind/AUSA).',
  'Слабая рука первой в неделе, +1 подход слабой': 'Mano débil primero en la semana, +1 serie para la débil',
  'Симметрия — тот же снаряд, та же рука-позиция': 'Simetría — mismo implemento, misma posición de mano',
  'Межручная разница {0}% — выше фона 5–10%, слабая рука лимитирует.':
    'Diferencia entre manos {0}% — por encima del fondo 5–10%, la mano débil limita.',
  'Раскрытие большого: мягкий мяч 2×20, без боли': 'Apertura del pulgar: pelota blanda 2×20, sin dolor',
  'Щипок широким хватом — только после свободного сведения': 'Pinch con agarre amplio — solo tras aducción libre',
  'Жёсткий большой палец режет pinch раньше силы (NSCA).':
    'Un pulgar rígido recorta el pinch antes que la fuerza (NSCA).',
  'Нейтраль запястья: экстензия с резинкой 2×15': 'Neutralidad de muñeca: extensión con banda 2×15',
  'Кистевой роллер лёгкий, без провала в сгиб': 'Rodillo de muñeca suave, sin caer en flexión',
  'Позиция запястья меняет длину FDP/FDS (SBS 2024).':
    'La posición de la muñeca cambia la longitud de FDP/FDS (SBS 2024).',
  'Разгибатели: резинка 3×15–25 + роллер': 'Extensores: banda 3×15–25 + rodillo',
  'На каждый сет сгибателей — сет экстензии (баланс 4:2)':
    'Por cada serie de flexores — una serie de extensión (equilibrio 4:2)',
  'Слабые ECRL/ECRB/ECU → включается EDC и открывает пальцы (SBS 2024).':
    'ECRL/ECRB/ECU débiles → se activa el EDC y abre los dedos (SBS 2024).',
  'Plate pinch 3×20–30с, 2–3×/нед, шаг +2.5–5%': 'Plate pinch 3×20–30 s, 2–3×/sem, paso +2.5–5%',
  'Hub-подъёмы лёгкие 3×5 — аддуктор большого': 'Elevaciones ligeras de Hub 3×5 — aductor del pulgar',
  'Pinch-hold {0}с < {1}с — пиковая сила большого (ожидание +15–30% за 8–12 нед).':
    'Pinch-hold {0}s < {1}s — fuerza pico del pulgar (se espera +15–30% en 8–12 sem).',
  'Farmer 3×20–40м + вис 3×30–45с': 'Farmer 3×20–40 m + colgado 3×30–45 s',
  'Толстый гриф после тяг, не до (NSCA)': 'Barra gruesa después de los tirones, no antes (NSCA)',
  'Farmer-hold {0}с < {1}с — support выносливость, не пик.':
    'Farmer-hold {0}s < {1}s — resistencia de support, no pico.',
  'Pinch-серии 3×30с + flips лёгкие': 'Series de pinch 3×30 s + flips ligeros',
  'Шаг объёма +5–10%/нед, сухожилия 8–12 нед': 'Paso de volumen +5–10%/sem, tendones 8–12 sem',
  'Pinch-hold {0}с — середина: держит, но плывёт.': 'Pinch-hold {0}s — zona media: aguanta, pero baila.',
  'CoC: разминка 10–12 → рабочий 5–7 до отказа 1–3 сета → негативы':
    'CoC: calentamiento 10–12 → trabajo 5–7 al fallo 1–3 series → negativas',
  'Не закрыл — пик crush (нужен уровень CoC для уверенности).':
    'No cerró — pico de crush (se necesita nivel CoC para confirmar).',
  'Макс-щипок: блок 5×3 тяж + холд 10с': 'Pinch máx.: bloque 5×3 pesado + sostén 10 s',
  'Макс-support: RT/axle 5×3 + DOH-тяги без лямок до 85%':
    'Support máx.: RT/axle 5×3 + tirones DOH sin correas hasta 85%',
  'Срыв внизу — пик силы (нужна тест-батарея для уверенности).':
    'Fallo abajo — pico de fuerza (se necesita una batería de test para confirmar).',
  'Silver-hold на время + work-подходы CoC': 'Silver-hold cronometrado + series de trabajo CoC',
  'Срыв в удержании эспандера — crush-выносливость.': 'Fallo sosteniendo el gripper — resistencia de crush.',
  'Холды 30–60с + carries 20–50м': 'Sostenes 30–60 s + carries 20–50 m',
  'Отдых 90–120с между хватовыми сетами': 'Descanso 90–120 s entre series de agarre',
  'Срыв в удержании — выносливость (подтверди farmer/pinch-hold).':
    'Fallo en el sostén — resistencia (confirma con farmer/pinch-hold).',
  'Локаут: стойка прямо, 1 с контроль до down-сигнала': 'Lockout: de pie recto, control de 1 s antes de la señal down',
  'Локаут: стойка прямо, ждать down-сигнал (без счёта 1 с)':
    'Lockout: de pie recto, esperar la señal down (sin contar 1 s)',
  'Hip hinge: таз дожимает, хват не тянет один': 'Hip hinge: la cadera acompaña, el agarre no tira solo',
  'Падает на стойке — связка хват + hinge (проверь hipHingePoor).':
    'Cae en la posición de pie — enlace agarre + hinge (revisa hipHingePoor).',
  'Один фол — чинится кью за сессию.': 'Una falta — se corrige con una señal en la sesión.',
  'Данных мало: вбей точку срыва + 1 холд-тест': 'Faltan datos: introduce el punto de fallo + 1 test de sostén',
  'Делод хвату 50% на неделю при застое': 'Descarga de agarre 50% durante una semana si hay estancamiento',
  'Без точки срыва и тестов — только общий support-объём.':
    'Sin punto de fallo ni tests — solo volumen general de support.',
  'Стоп-нагрузка и к врачу': 'Alto a la carga y al médico',
  'Ночная боль': 'Dolor nocturno',
  'Резкая боль': 'Dolor agudo',
  Онемение: 'Entumecimiento',
  'Слабость в кисти': 'Debilidad en la mano',
  Отёк: 'Hinchazón',
  'Блокировка / щелчки': 'Bloqueo / chasquidos',
  Лихорадка: 'Fiebre',
  '46 соревнующихся (armwrestling): локоть 54.3%, плечо 23.9%, кисть 13.0%; hook–локоть OR 2.5 (95% CI 1.1–5.8), exploratory, опрос без клинической верификации — не диагноз.':
    '46 competidores (pulsos de brazo): codo 54.3%, hombro 23.9%, mano 13.0%; hook–codo OR 2.5 (IC 95% 1.1–5.8), exploratory, encuesta sin verificación clínica — no es un diagnóstico.',
  '74 травмы vs 74 контроля; защитная зона/ось — видеоанализ, Level 4 (наблюдательное, не причинность).':
    '74 lesiones vs 74 controles; zona/eje protector — análisis de vídeo, Level 4 (observacional, no causalidad).',
  'Правило ≤5/10 во время и <5 на следующее утро; ночная/резкая боль — стоп-нагрузка (как в arm-pain-monitor).':
    'Regla ≤5/10 durante y <5 a la mañana siguiente; dolor nocturno/agudo — alto a la carga (como en arm-pain-monitor).',
  'Практика/эвристика проекта (не РКИ)': 'Práctica/heurística del proyecto (no es un ECA)',
  'Порог «2 недели ≥4/10» — практика/эвристика проекта, не РКИ.':
    'El umbral «2 semanas ≥4/10» es práctica/heurística del proyecto, no un ECA.',
  'Это не диагноз и не лечение: при стойкой боли 2–3 недели или красных флагах остановите нагрузку и обратитесь к врачу.':
    'Esto no es un diagnóstico ni un tratamiento: con dolor persistente 2–3 semanas o banderas rojas, detén la carga y consulta a un médico.',
  'Melkonyan 2026 (PMID 42741895): наблюдение, hook и боль локтя OR 2.5 (95% CI 1.1–5.8), exploratory — не диагноз и не причинность.':
    'Melkonyan 2026 (PMID 42741895): observacional, hook y dolor de codo OR 2.5 (IC 95% 1.1–5.8), exploratory — no es diagnóstico ni causalidad.',
  'Öğümsöğütlü 2026 (PMID 42204597): 74 травмы vs 74 контроля, защитная зона/ось — видеоанализ, Level 4.':
    'Öğümsöğütlü 2026 (PMID 42204597): 74 lesiones vs 74 controles, zona/eje protector — análisis de vídeo, Level 4.',
  'Красные флаги в последних чек-инах: {0} — стоп-нагрузка и к врачу; это не диагноз.':
    'Banderas rojas en las últimas revisiones: {0} — alto a la carga y al médico; esto no es un diagnóstico.',
  'ночная/резкая боль': 'dolor nocturno/agudo',
  '24/48ч мониторинг (Silbernagel, PMC9528703): стоп-нагрузка — {0}; к врачу, это не диагноз.':
    'Monitorización 24/48 h (Silbernagel, PMC9528703): alto a la carga — {0}; al médico, esto no es un diagnóstico.',
  'Боль в сессии {0}/10 ≥7 — красный флаг, стоп-нагрузка и к врачу; это не диагноз.':
    'Dolor en la sesión {0}/10 ≥7 — bandera roja, alto a la carga y al médico; esto no es un diagnóstico.',
  'Боль локтя ≥4/10 две разные недели (среднее за 2 недели: {0}/10) — сигнал разгрузки.':
    'Dolor de codo ≥4/10 en dos semanas distintas (media de 2 semanas: {0}/10) — señal de descarga.',
  '24/48ч мониторинг (Silbernagel, PMC9528703): вердикт «разгрузка» — снизить объём; это не диагноз.':
    'Monitorización 24/48 h (Silbernagel, PMC9528703): veredicto «descarga» — reduce el volumen; esto no es un diagnóstico.',
  'Одна неделя с болью локтя ≥4/10{0} — для сигнала разгрузки нужна вторая неделя.':
    'Una semana con dolor de codo ≥4/10{0} — se necesita una segunda semana para la señal de descarga.',
  '24/48ч мониторинг (Silbernagel, PMC9528703): «осторожно» — удержать нагрузку и перепроверить; это не диагноз.':
    'Monitorización 24/48 h (Silbernagel, PMC9528703): «cuidado» — mantén la carga y vuelve a comprobar; esto no es un diagnóstico.',
  'Боль в сессии {0}/10 — зона наблюдения (красный флаг ≥7); это не диагноз.':
    'Dolor en la sesión {0}/10 — zona de observación (bandera roja ≥7); esto no es un diagnóstico.',
  'Боль локтя ниже порога разгрузки (среднее за 2 недели: {0}/10) — сигнала нет; это не диагноз.':
    'Dolor de codo por debajo del umbral de descarga (media de 2 semanas: {0}/10) — sin señal; esto no es un diagnóstico.',
  'Данных боли недостаточно — правило разгрузки не применено; это не диагноз.':
    'Datos de dolor insuficientes — no se aplicó la regla de descarga; esto no es un diagnóstico.',
  'Стоп, к врачу': 'Alto, al médico',
  'Стоп-нагрузка: уберите провоцирующее движение и обратитесь к врачу; это не диагноз.':
    'Deja de cargar: elimina el movimiento que provoca el dolor y consulta a un médico; esto no es un diagnóstico.',
  'Понятно, к врачу': 'Entendido, ver a un médico',
  'Боль локтя: сигнал разгрузки': 'Dolor de codo: señal de descarga',
  'Сигнал разгрузки: снизьте объём на 1 сет или замените упражнение; это не диагноз.':
    'Señal de descarga: reduce el volumen en 1 serie o sustituye el ejercicio; esto no es un diagnóstico.',
  'Снизить объём (−1 сет)': 'Reducir volumen (−1 serie)',
  'Заменить упражнение': 'Sustituir el ejercicio',
  Отклонить: 'Descartar',
  'Боль локтя: наблюдение': 'Dolor de codo: observación',
  'Пока наблюдение, а не сигнал разгрузки: не повышайте нагрузку и следите за болью; это не диагноз.':
    'Por ahora es observación, no señal de descarga: no aumentes la carga y vigila el dolor; esto no es un diagnóstico.',
  'Боль локтя: сигнала нет': 'Dolor de codo: sin señal',
  'Правило разгрузки по боли локтя не сработало — данных мало или боль ниже порога; это не диагноз.':
    'La regla de descarga por dolor de codo no se activó — faltan datos o el dolor está por debajo del umbral; esto no es un diagnóstico.',
  Отклонено: 'Descartado',
  'Реакция на Ready-Go': 'Reacción a Ready-Go',
  '3 старта': '3 salidas',
  'Старт по команде, без фальстарта. Партнёр даёт Ready…Go с паузой 1-3с.':
    'Salida a la orden, sin salida falsa. El compañero da Ready…Go con una pausa de 1-3 s.',
  'Рефери-хват (set grip)': 'Agarre de árbitro (set grip)',
  '5 удержаний × 5с': '5 sostenes × 5 s',
  'Ладонь закрыта, большой виден, запястье прямо. Держать set-позицию.':
    'Mano cerrada, pulgar visible, muñeca recta. Mantén la posición set.',
  'Старт в ремне': 'Salida con correa',
  '4×10с изометрия': '4×10 s isometría',
  'Ремень туго, вектор к себе-вбок как в борьбе. Не рвать — давить.':
    'Correa tensa, vector hacia ti y de lado como en el combate. No arranques — presiona.',
  'Стоп по фолу (замирание)': 'Alto por falta (congelamiento)',
  '3× замирание': '3× congelamiento',
  'По свистку — мгновенная остановка. Локоть не отрывать, плечо не ронять.':
    'Al silbato — parada instantánea. No despegar el codo, no bajar el hombro.',
  'Старт в ремне (изометрия)': 'Salida con correa (isometría)',
  'Боковое ремнём на столе': 'Lateral con correa en la mesa',
  'Пронация high-torque ремнём': 'Pronación high-torque con correa',
  'Ремень: вектор как в борьбе, containment, без рывка. Humerus-guard действует.':
    'Correa: vector como en el combate, containment, sin tirón brusco. El humerus-guard aplica.',
  'Нет замера реакции — проведите 5 стартов по команде.': 'Sin medición de reacción — haz 5 salidas a la orden.',
  'Фальстарты: {0} — отрабатывать замирание (foul_freeze).':
    'Salidas falsas: {0} — trabajar el congelamiento (foul_freeze).',
  'Реакция {0}мс — готов к старту.': 'Reacción {0}ms — listo para la salida.',
  'Реакция {0}мс >350мс — добавить reaction_go 2×/нед.': 'Reacción {0}ms >350ms — añadir reaction_go 2×/sem.',
  'Отрыв локтя': 'Despegue del codo',
  'Локоть оторвался от подушки во время борьбы.': 'El codo se despegó de la almohadilla durante el combate.',
  'Давление через подушку, локоть — якорь. Изометрия у стола.':
    'Presión a través de la almohadilla, codo como anclaje. Isometría en la mesa.',
  Фальстарт: 'Salida falsa',
  'Движение до команды Go.': 'Movimiento antes de la orden Go.',
  'Старт только по Go, пауза Ready…Go 1-3с на тренировках.':
    'Salida solo con Go, pausa Ready…Go de 1-3 s en entrenamiento.',
  'Провал плеча': 'Caída del hombro',
  'Плечо/корпус ушли ниже допустимого уровня, потеря позиции.':
    'Hombro/tronco cayeron por debajo del nivel permitido, pérdida de posición.',
  'Кор-якорь + широчайшие, грудь раскрыта, тяга на себя.': 'Ancla de núcleo + dorsales, pecho abierto, tirón hacia ti.',
  'Срыв хвата': 'Resbalón de agarre',
  'Ладони разошлись — судейский хват, при повторе — ремень.':
    'Las manos se separaron — agarre de árbitro, si se repite — correa.',
  'Containment пальцев + cup, ремень-сессии заранее.': 'Containment de dedos + cup, sesiones de correa con antelación.',
  'Отказ от ремня': 'Negativa a usar correa',
  'Отказ вязаться после назначения ремня.': 'Negarse a usar correa tras la indicación de correa.',
  'Ремень — штатный сценарий: 1 strap-сессия в неделю.':
    'La correa es un escenario habitual: 1 sesión de correa por semana.',
  'Неспортивное поведение': 'Conducta antideportiva',
  'Споры, затяжки, опасные действия по решению рефери.':
    'Discusiones, retrasos, acciones peligrosas según la decisión del árbitro.',
  'Дисциплина процедуры: set → Ready → Go → Stop.': 'Disciplina del procedimiento: set → Ready → Go → Stop.',
  'Set grip: ладони закрыты, большие видны, запястья прямые.':
    'Set grip: manos cerradas, pulgares visibles, muñecas rectas.',
  'Ready… (пауза) …Go — старт только по Go.': 'Ready… (pausa) …Go — salida solo con Go.',
  'Срыв хвата → судейский хват; повторный срыв → ремень.':
    'Resbalón de agarre → agarre de árbitro; resbalón repetido → correa.',
  'Stop — мгновенное замирание, локоть на подушке.': 'Stop — congelamiento instantáneo, codo en la almohadilla.',
  'Два фола ({0}) — поражение в матче.': 'Dos faltas ({0}) — derrota en el combate.',
  Новичок: 'Principiante',
  Средний: 'Intermedio',
  Продвинутый: 'Avanzado',
  'На курсе': 'En ciclo',
  сбалансировано: 'equilibrado',
  хук: 'gancho',
  топролл: 'toproll',
  пресс: 'press',
  поддержка: 'soporte',
  щипок: 'pinza',
  хаб: 'hub',
  '{0} ×{1}/нед': '{0} ×{1}/sem',
  'Частота: {0}': 'Frecuencia: {0}',
  'Ёмкость дня: {0} > вашей {1} (уровень {2}) — сессия может выйти давной, стимул размоется':
    'Capacidad del día: {0} > tu {1} (nivel {2}) — la sesión puede salir saturada, el estímulo se diluye',
  'Ёмкость дня: {0} ≤ вашей {1} (уровень {2}) — нагрузка распределится':
    'Capacidad del día: {0} ≤ tu {1} (nivel {2}) — la carga se repartirá',
  тренировка: 'entrenamiento',
  'уровень {0} подходит': 'el nivel {0} encaja',
  'уровень {0} вне {1}': 'el nivel {0} fuera de {1}',
  'дней {0} ~ {1}': 'días {0} ~ {1}',
  'дней {0} близко к {1}': 'días {0} cerca de {1}',
  'дней {0} далеко от {1}': 'días {0} lejos de {1}',
  'дней {0} сильно мимо {1}': 'días {0} muy lejos de {1}',
  'день несёт {0} — при уровне {1} ёмкость ~{2}: сессия слишком плотная (расплывчатый стимул)':
    'el día lleva {0} — con nivel {1} la capacidad es ~{2}: la sesión es demasiado densa (estímulo difuso)',
  'день несёт {0} при ёмкости ~{1} — плотновато для {2}': 'el día lleva {0} con capacidad ~{1} — algo denso para {2}',
  'день {0} — с запасом для доборов': 'día {0} — con margen para añadidos',
  'день {0} ~ ёмкость {1} ({2})': 'día {0} ~ capacidad {1} ({2})',
  'тяж-дни для силы': 'días pesados para fuerza',
  'хват-сплит для армлифтинга': 'split de agarre para armlifting',
  'хват-сплит при армрестлинге': 'split de agarre en pulsos de brazo',
  'армлифтинг-сплит для армлифтинга': 'split de armlifting para armlifting',
  'армлифтинг-сплит при армрестлинге': 'split de armlifting en pulsos de brazo',
  'пик-сплит под цель «Пик к старту»': 'split de pico para el objetivo «Pico para la competición»',
  'объём для массы': 'volumen para masa',
  памп: 'bombeo',
  'памп для выносливости': 'bombeo para resistencia',
  'хук → молот/супинация есть': 'gancho → martillo/supinación presentes',
  'топролл → пронация/хват есть': 'toproll → pronación/agarre presentes',
  'пресс → боковое есть': 'press → lateral presente',
  'акцент сплита {0} ≠ техника {1}': 'acento del split {0} ≠ técnica {1}',
  'grip-сплит не для армрестлинга': 'el split de agarre no es para pulsos de brazo',
  'армлифтинг/гибрид-сплит не для чистого армрестлинга':
    'el split de armlifting/híbrido no es para pulsos de brazo puros',
  'стол-сплит не для армлифтинга': 'el split de mesa no es para armlifting',
  'гибрид-сплит': 'split híbrido',
  'акцент хвата: {0}': 'acento de agarre: {0}',
  'стабилизаторы плеча в сплице — баланс ротаторов (ER:IR)':
    'estabilizadores de hombro en el split — equilibrio de rotadores (ER:IR)',
  'слабое место «{0}» часто в сплите': 'el punto débil «{0}» es frecuente en el split',
  'донор «{0}» часто встречается — штраф': 'el donante «{0}» aparece a menudo — penalización',
  'нет стола, но сплит требует стол': 'no hay mesa, pero el split requiere mesa',
  'нет хвата-оборудования': 'sin equipamiento de agarre',
  'травма «{0}» — сплит нагружает': 'lesión «{0}» — el split la carga',
  'травма бокового давления + side-сплит': 'lesión de presión lateral + split side',
  'специализация → 2× недостаточно': 'especialización → 2× no es suficiente',
  'Женские категории 60+/70+ в правилах WAF 2026 не выделены (указаны только мужские) — показана открытая; уточните у организаторов':
    'Las categorías femeninas 60+/70+ no están detalladas en las reglas WAF 2026 (solo se indican las masculinas) — se muestra Open; pregunta a los organizadores',
  'Женские PIDH/CPD в правилах WAF 2026 не выделены (указаны только мужские) — показана открытая; уточните у организаторов':
    'Las PIDH/CPD femeninas no están detalladas en las reglas WAF 2026 (solo se indican las masculinas) — se muestra Open; pregunta a los organizadores',
  'Junior 23 {0}: отдельная сетка в правилах WAF 2026 не указана — показана взрослая сетка; уточните у организаторов':
    'Junior 23 {0}: no se indica una parrilla aparte en las reglas WAF 2026 — se muestra la parrilla adulta; pregunta a los organizadores',
  'Para-атлет: только Para-классы, в able-bodied нельзя.':
    'Atleta Para: solo clases Para, no se permite en able-bodied.',
  'Sub-Junior 15: только свой зачёт, другие классы недоступны.':
    'Sub-Junior 15: solo su propia clase, otras clases no disponibles.',
  'Junior 18: Youth 23 недоступен, Seniors — можно.': 'Junior 18: Youth 23 no disponible, Seniors permitido.',
  'Youth 23: можно в Seniors.': 'Youth 23: permitido en Seniors.',
  'Masters/Grand Masters/Senior Grand Masters/Super Senior Grand Masters: только свой возрастной зачёт или Seniors.':
    'Masters/Grand Masters/Senior Grand Masters/Super Senior Grand Masters: solo su clase de edad o Seniors.',
  'Вес {0} кг вне допустимого диапазона 25–250 кг — категория рассчитана для {1} кг; укажите фактический вес.':
    'El peso {0} kg está fuera del rango permitido 25–250 kg — la categoría se calculó para {1} kg; indica el peso real.',
  'Ремень не ожидается — хват-упор на containment.': 'No se espera correa — enfoque de agarre en containment.',
  'Судейский ремень при срыве хвата — добавить strap-сессии (эпик D).':
    'Correa de árbitro si hay resbalón de agarre — añadir sesiones de correa (épica D).',
  'Взвешивание в открытой категории{0}, без потолка.': 'Pesaje en categoría Open{0}, sin techo.',
  'Вес до {0} кг, запас {1} кг.{2}': 'Peso hasta {0} kg, margen {1} kg.{2}',
  'Перевес {0} кг до целой категории (план H).': 'Exceso {0} kg hasta la categoría entera (plan H).',
  '⚠ WAF Sub-Junior — 14–15 лет: до 14 лет зачётной категории нет (тренировка/локальные старры).':
    '⚠ WAF Sub-Junior — 14–15 años: por debajo de 14 no hay categoría oficial (entrenamiento/salidas locales).',
  'Протокол не подтверждён источником.': 'Protocolo no confirmado por una fuente.',
  'Все указанные веса должны быть положительными конечными числами.':
    'Todos los pesos indicados deben ser números finitos positivos.',
  'Стратегии без лимита попыток нужны положительные веса или стартовый вес с целью либо числом попыток.':
    'Las estrategias sin límite de intentos necesitan pesos positivos o un peso inicial con objetivo o número de intentos.',
  'Стратегии медли нужны положительные веса или стартовый вес с целью либо числом попыток.':
    'Las estrategias de medley necesitan pesos positivos o un peso inicial con objetivo o número de intentos.',
  'Порядок весов в этом примере события не задан.': 'El orden de pesos en este ejemplo de evento no está definido.',
  'Стратегия «1 попытка за 60 с» принимает ровно один вес.':
    'La estrategia «1 intento en 60 s» acepta exactamente un peso.',
  'Для стратегии «1 попытка за 60 с» нужен один положительный вес (опенер или цель).':
    'La estrategia «1 intento en 60 s» necesita un peso positivo (opener u objetivo).',
  'Стратегии трёх попыток нужны три возрастающих положительных веса.':
    'Las estrategias de tres intentos necesitan tres pesos positivos crecientes.',
  'Стратегия трёх попыток должна содержать ровно три строго возрастающих веса.':
    'Una estrategia de tres intentos debe contener exactamente tres pesos estrictamente crecientes.',
  'Список попыток должен быть конечным.': 'La lista de intentos debe ser finita.',
  'Протокол допускает не более {0} {1}.': 'El protocolo permite como máximo {0} {1}.',
  'Попытка {0}: некорректный вес.': 'Intento {0}: peso no válido.',
  'Попытка {0}: превышен лимит {1} с или некорректная длительность.':
    'Intento {0}: se supera el límite de {1} s o duración no válida.',
  'Попытка {0}: вес не увеличивается.': 'Intento {0}: el peso no aumenta.',
  'Последствие промаха в этом примере события не задано; результат не выводит выбывание.':
    'La consecuencia de un fallo en este ejemplo de evento no está definida; el resultado no implica eliminación.',
  'Текст протокола пуст.': 'El texto del protocolo está vacío.',
  'Строка пропущена (не распознаны вес/результат): «{0}».': 'Línea omitida (peso/resultado no reconocidos): «{0}».',
  'Строка пропущена (не найдены вес/результат): «{0}».': 'Línea omitida (peso/resultado no encontrados): «{0}».',
  'Не удалось выделить ни одной попытки из протокола.': 'No se pudo extraer ningún intento del protocolo.',
  'Снаряд не распознан — выберите его вручную перед импортом.':
    'Implemento no reconocido — selecciónalo manualmente antes de importar.',
  'JSON-протокол распознан; проверьте дату/снаряд/попытки.':
    'Protocolo JSON reconocido; revisa fecha/implemento/intentos.',
  'Использован прямой CSV-разбор.': 'Se usó análisis CSV directo.',
  'Протокол распознан как черновик — проверьте попытки перед сохранением.':
    'Protocolo reconocido como borrador — revisa los intentos antes de guardar.',
  'Нет валидных попыток для сохранения.': 'No hay intentos válidos para guardar.',
  'Не указан снаряд.': 'Implemento no indicado.',
  'Журнал не обновлён (Storage/согласие).': 'Registro no actualizado (Storage/consentimiento).',
  'Сохранено частично (сбой Storage).': 'Guardado parcialmente (fallo de Storage).',
  'Текст получен через OCR/PDF — обязательно сверьте цифры с оригиналом.':
    'Texto obtenido por OCR/PDF — verifica obligatoriamente las cifras con el original.',
  текст: 'texto',
  'Источник: {0}; снаряд: {1}; дата: {2}.': 'Fuente: {0}; implemento: {1}; fecha: {2}.',
  'Попытки: {0}.': 'Intentos: {0}.',
  'Лучший результат: {0} кг; сумма: {1} кг{2}.': 'Mejor resultado: {0} kg; suma: {1} kg{2}.',
  левая: 'izquierda',
  правая: 'derecha',
  'Асимметрия {0}% — в допуске <7% (Bezkorovainyi квалиф)':
    'Asimetría {0}% — en rango <7% (clasificación Bezkorovainyi)',
  'Асимметрия {0}% ≥7% — добавить слабую сторону 1×/нед, слабая {1} (сильнее {2})':
    'Asimetría {0}% ≥7% — añadir el lado débil 1×/sem, débil {1} (más fuerte {2})',
  'Асимметрия {0}% ≥12% — CRITICAL (элита 12.47%), приоритет слабой 2×/нед, снизить нагрузку сильной':
    'Asimetría {0}% ≥12% — CRITICAL (élite 12.47%), prioridad al lado débil 2×/sem, bajar carga del fuerte',
  'Сбалансировано — проверять F100/F500': 'Equilibrado — revisar F100/F500',
  '⚠ F100 — оценка по «сила+время», не отсечка прибора':
    '⚠ F100 — estimación por «fuerza+tiempo», no un corte del dispositivo',
  'Взрывной (F100 ≥38%) — тактика быстрый старт, топролл/рывок, F100 трен (Coletta 100-200мс)':
    'Explosivo (F100 ≥38%) — táctica de inicio rápido, toproll/arranque, entrenar F100 (Coletta 100-200ms)',
  'Силовой выносливый (медленная сила высокая) — суперматч, press/side, статика 1-3мин 40-60%':
    'Fuerza-resistencia (fuerza lenta alta) — supermatch, press/side, estática 1-3min 40-60%',
  'Быстрый (F500 высокий, F500/t500 ≥70) — темповая, hook с удержанием, 5-10с стресс 100-125%':
    'Rápido (F500 alto, F500/t500 ≥70) — de ritmo, hook con sostén, 5-10s estrés 100-125%',
  'Table-IQ: фолы {0}/схватку — чинится процедурой (contest-sim/foul_freeze), лифт не добавлен; side уже ×0.8.':
    'Table-IQ: faltas {0}/combate — se corrige con procedimiento (contest-sim/foul_freeze), no se añadió lift; side ya está ×0.8.',
  'Table-IQ: все недели делод — containment пропущен.':
    'Table-IQ: todas las semanas son descarga — containment omitido.',
  'Table-IQ: containment нет в каталоге — пропуск.': 'Table-IQ: containment no está en el catálogo — omitido.',
  'Table-IQ: containment уже в неделе — дубль пропущен.':
    'Table-IQ: containment ya está en la semana — duplicado omitido.',
  'Table-IQ: сессии переполнены (8) — containment пропущен.': 'Table-IQ: sesiones llenas (8) — containment omitido.',
  'Table-IQ: risers {0} + 3 превысит MRV {1} — пропуск.': 'Table-IQ: risers {0} + 3 superaría el MRV {1} — omitido.',
  'Table-IQ: tendon {0} + 3 превысит hard-cap 26 — пропуск.':
    'Table-IQ: tendon {0} + 3 superaría el hard-cap 26 — omitido.',
  'Table-IQ: срывы {0}% — containment пальцев, не распахивать.':
    'Table-IQ: resbalones {0}% — containment de dedos, no abrir.',
  'Table-IQ: containment 3×15-20 в {0} (нед {1}) — срывы {2}%.':
    'Table-IQ: containment 3×15-20 en {0} (semana {1}) — resbalones {2}%.',
  'Нет данных L/R — поровну. Введите силу обеих рук.': 'Sin datos L/R — por igual. Introduce la fuerza de ambas manos.',
  'Асимметрия {0}% ≥12% — слабая ({1}) +25%, сильная maintenance.':
    'Asimetría {0}% ≥12% — débil ({1}) +25%, fuerte mantenimiento.',
  'Асимметрия {0}% — слабая ({1}) +15%.': 'Asimetría {0}% — débil ({1}) +15%.',
  'Симметрия {0}% — норма: слабая база ({1}), сильная −15% технический акцент.':
    'Simetría {0}% — normal: base débil ({1}), fuerte −15% enfoque técnico.',
  'Общий MRV {0}: объём урезан с {1} до {2} сетов.': 'MRV total {0}: volumen recortado de {1} a {2} series.',
  'Общий MRV {0} меньше минимума 2+2 — план превышает MRV.':
    'El MRV total {0} es inferior al mínimo 2+2 — el plan supera el MRV.',
  'Асимметрия ↓ {0}% за {1} зам. — выравнивается': 'Asimetría ↓ {0}% en {1} med. — se iguala',
  'Асимметрия ↑ {0}% — усилить слабую сторону': 'Asimetría ↑ {0}% — reforzar el lado débil',
  'ACWR {0}: хроника пустая (lowBase) — максимум caution, без делода (EWMA).':
    'ACWR {0}: crónica vacía (lowBase) — como máximo caution, sin descarga (EWMA).',
  'ACWR {0} danger — объём ×0.65, RIR+2, делоад (дневник sRPE, EWMA).':
    'ACWR {0} danger — volumen ×0.65, RIR+2, descarga (diario sRPE, EWMA).',
  'ACWR {0} caution — объём ×0.85, RIR+1 (EWMA).': 'ACWR {0} caution — volumen ×0.85, RIR+1 (EWMA).',
  'PED: неизвестные id ({0}) — MRV boost отключён, фармакологическая оценка не применялась. Проверьте канон pharma-db.':
    'PED: ids desconocidos ({0}) — MRV boost desactivado, no se aplicó la evaluación farmacológica. Revisa el canon de pharma-db.',
  'Н{0} {1}: «{2}» вне своей группы — резерв из другого пула, проверьте замену.':
    'S{0} {1}: «{2}» fuera de su grupo — reserva de otro pool, revisa la sustitución.',
  'Боль {0}/10': 'Dolor {0}/10',
  'Потеря скорости {0}%': 'Pérdida de velocidad {0}%',
  'Сон {0} ч': 'Sueño {0} h',
  'HRV {0} мс': 'HRV {0} ms',
  'Стресс {0}': 'Estrés {0}',
  'Нет валидных сигналов': 'Sin señales válidas',
  'Собрать сон, пульс/HRV, sRPE и боль перед нагрузкой.': 'Recoge sueño, pulso/HRV, sRPE y dolor antes de la carga.',
  'Остановить нагрузку и проверить симптомы.': 'Detener la carga y comprobar los síntomas.',
  'Сохранить осторожный объём без дополнительного множителя.':
    'Mantener un volumen cauteloso sin multiplicador adicional.',
  'Сигналы в допуске.': 'Señales dentro de rango.',
  'Rolling Thunder, кг': 'Rolling Thunder, kg',
  "Apollon's Axle, кг": "Apollon's Axle, kg",
  'Pinch block, кг': 'Pinch block, kg',
  'IronMind Hub, кг': 'IronMind Hub, kg',
  'IronMind Block, кг': 'IronMind Block, kg',
  'Saxon bar, кг': 'Saxon bar, kg',
  'Silver Bullet, сек': 'Silver Bullet, s',
  'Excalibur, кг': 'Excalibur, kg',
  'Fat Gripz, кг': 'Fat Gripz, kg',
  'Country Crush, кг': 'Country Crush, kg',
  'Pronation hold, сек': 'Pronation hold, s',
  'Cup hold, сек': 'Cup hold, s',
  'CoC уровень (0–4)': 'Nivel CoC (0–4)',
  'Side pressure, кг': 'Presión lateral, kg',
  'Back pressure, кг': 'Presión hacia atrás, kg',
  кг: 'kg',
  'ур.': 'niv.',
  'Разгибание {0}° < 60° — жёстко': 'Extensión {0}° < 60° — rígido',
  'Разгибание {0}° — погранично (норма 70°)': 'Extensión {0}° — limítrofe (norma 70°)',
  'Сгибание {0}° < 65° — жёстко': 'Flexión {0}° < 65° — rígido',
  'Сгибание {0}° — погранично (норма 75°)': 'Flexión {0}° — limítrofe (norma 75°)',
  'Оппозиция большого не дотягивает до мизинца': 'La oposición del pulgar no alcanza al meñique',
  'дисциплина {0}': 'disciplina {0}',
  'уровень {0}': 'nivel {0}',
  'цель {0}': 'objetivo {0}',
  'стиль {0}': 'estilo {0}',
  'длина {0} нед': 'duración {0} sem',
  '{0} дн/нед': '{0} días/sem',
  'оборудование {0}': 'equipamiento {0}',
  'возврат/травмы учтены': 'vuelta/lesiones tenidas en cuenta',
  женский: 'femenino',
  'Армлифтинг спец: {0}': 'Armlifting especial: {0}',
  'Армлифтинг: поддержание фаз': 'Armlifting: mantenimiento de fases',
  тяж: 'pesado',
};

export default DICT;
